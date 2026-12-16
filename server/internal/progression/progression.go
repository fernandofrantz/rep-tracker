// Package progression sugere subir, manter ou baixar a carga de cada exercício da ficha ativa.
package progression

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
)

const day = 24 * time.Hour

// Owner diz se um aluno pertence ao treinador logado.
type Owner interface {
	OwnedStudent(w http.ResponseWriter, r *http.Request, param string) (int64, bool)
}

type Service struct {
	db    *sql.DB
	now   func() time.Time
	owner Owner
}

func New(db *sql.DB, now func() time.Time, owner Owner) *Service {
	return &Service{db: db, now: now, owner: owner}
}

// PlanExercise é um exercício da ficha ativa.
type PlanExercise struct {
	Day, DayIndex, Index int
	DayName              string
	Name                 string
	Sets                 int
	Reps                 string
	Load                 string
}

// Done é um exercício registrado num treino.
type Done struct {
	At       time.Time
	Name     string
	SetsDone int
	Reps     string
	Kg       float64
}

// Change é uma mudança de carga feita pelo personal na ficha.
type Change struct {
	At       time.Time
	Name     string
	Old, New float64
}

type Suggestion struct {
	Day             string   `json:"dia"`
	DayIndex        int      `json:"dia_index"`
	ExerciseIndex   int      `json:"exercicio_index"`
	Exercise        string   `json:"exercicio"`
	Action          string   `json:"acao"`        // subir | manter | baixar
	PlanLoad        string   `json:"carga_ficha"` // carga escrita na ficha hoje (carga_atual é a que ele usou por último)
	CurrentLoad     string   `json:"carga_atual"`
	CurrentKg       *float64 `json:"carga_atual_kg"`
	StepKg          float64  `json:"passo_kg"`
	SuggestedLoad   string   `json:"carga_sugerida"`
	SuggestedKg     *float64 `json:"carga_sugerida_kg"`
	Reason          string   `json:"motivo"`
	SessionsChecked int      `json:"sessoes_analisadas"`
}

var numRe = regexp.MustCompile(`[0-9]+(?:[.,][0-9]+)?`)

func parseNum(s string) (float64, bool) {
	m := numRe.FindString(s)
	if m == "" {
		return 0, false
	}
	f, err := strconv.ParseFloat(strings.ReplaceAll(m, ",", "."), 64)
	return f, err == nil
}

func fold(s string) string {
	r := strings.NewReplacer("á", "a", "à", "a", "â", "a", "ã", "a", "é", "e", "ê", "e", "í", "i", "ó", "o", "ô", "o", "õ", "o", "ú", "u", "ç", "c")
	return r.Replace(strings.ToLower(strings.TrimSpace(s)))
}

func fmtKg(f float64) string {
	if f == math.Trunc(f) {
		return strconv.Itoa(int(f))
	}
	return strings.ReplaceAll(strconv.FormatFloat(f, 'f', 1, 64), ".", ",")
}

// repRange lê "8-12" -> (8, 12), "10" -> (10, 10). ok=false para tempo ("30 s") ou vazio.
func repRange(s string) (lo, hi int, ok bool) {
	if strings.Contains(strings.ToLower(s), "s") && !strings.Contains(s, "-") {
		return 0, 0, false
	}
	nums := numRe.FindAllString(s, -1)
	if len(nums) == 0 {
		return 0, 0, false
	}
	a, _ := strconv.Atoi(nums[0])
	b := a
	if len(nums) > 1 {
		b, _ = strconv.Atoi(nums[1])
	}
	if b < a {
		a, b = b, a
	}
	return a, b, true
}

type session struct {
	At        time.Time
	Kg        float64
	Completed bool // todas as séries e o topo da faixa de reps
	Failed    bool // abaixo do mínimo de reps ou faltou série
}

// sessionsOf junta os registros de um exercício, um por dia (o último do dia vale).
func sessionsOf(name string, done []Done, sets int, reps string) []session {
	key := fold(name)
	lo, hi, hasRange := repRange(reps)
	byDay := map[string]session{}
	var order []string
	for _, d := range done {
		if fold(d.Name) != key {
			continue
		}
		k := d.At.In(clock.Loc).Format("2006-01-02")
		s := session{At: d.At, Kg: d.Kg}
		repsDone, hasReps := parseNum(d.Reps)
		if hasRange && hasReps {
			s.Completed = int(repsDone) >= hi && (sets <= 0 || d.SetsDone <= 0 || d.SetsDone >= sets)
			s.Failed = int(repsDone) < lo || (sets > 0 && d.SetsDone > 0 && d.SetsDone < sets)
		}
		if _, ok := byDay[k]; !ok {
			order = append(order, k)
		}
		byDay[k] = s
	}
	sort.Strings(order)
	out := make([]session, 0, len(order))
	for _, k := range order {
		out = append(out, byDay[k])
	}
	return out
}

// dropAfterLoad detecta o padrão "treina menos depois de aumento": aumentos de carga
// (pela carga registrada ou por load_change) seguidos de queda de frequência nos 10 dias seguintes.
func dropAfterLoad(workouts []time.Time, done []Done, changes []Change, now time.Time) (drops, judged int) {
	var incs []time.Time
	addInc := func(t time.Time) {
		if len(incs) == 0 || t.Sub(incs[len(incs)-1]) >= 10*day {
			incs = append(incs, t)
		}
	}
	type ev struct {
		at  time.Time
		inc bool
	}
	var evs []ev
	last := map[string]float64{}
	for _, d := range done {
		if d.Kg <= 0 {
			continue
		}
		k := fold(d.Name)
		p, ok := last[k]
		last[k] = d.Kg
		evs = append(evs, ev{d.At, ok && d.Kg > p})
	}
	for _, c := range changes {
		evs = append(evs, ev{c.At, c.Old > 0 && c.New > c.Old})
	}
	sort.SliceStable(evs, func(i, j int) bool { return evs[i].at.Before(evs[j].at) })
	for _, e := range evs {
		if e.inc {
			addInc(e.at)
		}
	}
	sort.Slice(workouts, func(i, j int) bool { return workouts[i].Before(workouts[j]) })
	count := func(from, to time.Time) int {
		n := 0
		for _, t := range workouts {
			if !t.Before(from) && t.Before(to) {
				n++
			}
		}
		return n
	}
	for _, t := range incs {
		if now.Sub(t) < 10*day {
			continue
		}
		before := count(t.Add(-10*day), t)
		after := count(t.Add(time.Second), t.Add(10*day))
		if before < 2 {
			continue
		}
		judged++
		if float64(after) <= float64(before)*0.5 {
			drops++
		}
	}
	return drops, judged
}

// Suggest aplica as regras a cada exercício da ficha. Função pura.
func Suggest(plan []PlanExercise, workouts []time.Time, done []Done, changes []Change, now time.Time) ([]Suggestion, bool) {
	drops, judged := dropAfterLoad(workouts, done, changes, now)
	sensitive := drops >= 2 && float64(drops)/float64(judged) >= 0.6
	var lastW time.Time
	for _, t := range workouts {
		if t.After(lastW) {
			lastW = t
		}
	}
	out := []Suggestion{}
	for _, ex := range plan {
		sg := Suggestion{Day: ex.DayName, DayIndex: ex.Day, ExerciseIndex: ex.Index, Exercise: ex.Name, PlanLoad: ex.Load, CurrentLoad: ex.Load, Action: "manter"}
		planKg, hasKg := parseNum(ex.Load)
		ss := sessionsOf(ex.Name, done, ex.Sets, ex.Reps)
		sg.SessionsChecked = len(ss)
		cur := planKg
		if len(ss) > 0 && ss[len(ss)-1].Kg > 0 && ss[len(ss)-1].At.After(now.Add(-60*day)) {
			cur = ss[len(ss)-1].Kg // a carga que o aluno realmente usou por último
		}
		if !hasKg && cur == 0 {
			sg.Reason = "Exercício sem carga em kg (peso corporal ou tempo): mantenha como está."
			sg.SuggestedLoad = ex.Load
			out = append(out, sg)
			continue
		}
		c := cur
		sg.CurrentKg = &c
		sg.CurrentLoad = fmtKg(cur) + " kg"
		step := 2.5
		if cur < 20 {
			step = 1
		}
		if sensitive {
			step = math.Floor(step/2*2) / 2 // metade do passo, em múltiplos de 0,5 kg
			if step < 1 {
				step = 1 // menor passo prático: 1 kg
			}
		}
		sg.StepKg = step
		lo, hi, hasRange := repRange(ex.Reps)

		// sequências a partir do fim
		completed, failed := 0, 0
		for i := len(ss) - 1; i >= 0 && ss[i].Completed; i-- {
			completed++
		}
		for i := len(ss) - 1; i >= 0 && ss[i].Failed; i-- {
			failed++
		}
		// aumento recente (últimos 7 dias) na carga registrada ou por load_change
		recentInc := false
		for i := 1; i < len(ss); i++ {
			if ss[i].Kg > ss[i-1].Kg && ss[i-1].Kg > 0 && now.Sub(ss[i].At) < 7*day {
				recentInc = true
			}
		}
		for _, ch := range changes {
			if fold(ch.Name) == fold(ex.Name) && ch.New > ch.Old && now.Sub(ch.At) < 7*day {
				recentInc = true
			}
		}
		target := ""
		if hasRange {
			target = strconv.Itoa(hi)
		}
		switch {
		case len(ss) == 0:
			sg.Reason = "Sem registros desse exercício ainda: mantenha a carga da ficha."
		case !lastW.IsZero() && now.Sub(lastW) >= 14*day:
			sg.Reason = fmt.Sprintf("Parado há %d dias: mantenha a carga na volta e veja como ele responde.", int(now.Sub(lastW)/day))
		case failed >= 2:
			sg.Action = "baixar"
			sg.Reason = fmt.Sprintf("%d treinos seguidos abaixo do mínimo de %d reps → -%s kg", failed, lo, fmtKg(step))
		case completed >= 3 && recentInc:
			sg.Reason = fmt.Sprintf("%d treinos seguidos completando todas as reps, mas a carga subiu há menos de 7 dias: mantenha mais um pouco.", completed)
		case completed >= 3:
			sg.Action = "subir"
			sg.Reason = fmt.Sprintf("%d treinos seguidos completando todas as reps (%s) → +%s kg", completed, target, fmtKg(step))
			if sensitive {
				sg.Reason += fmt.Sprintf(" (passo menor: ele costuma treinar menos depois de aumento de carga, %d de %d vezes)", drops, judged)
			}
		case completed >= 1:
			sg.Reason = fmt.Sprintf("Completou todas as reps em %d treino(s) seguido(s); espere 3 para subir.", completed)
		case hasRange && len(ss) > 0:
			sg.Reason = fmt.Sprintf("Ainda dentro da faixa %d-%d reps: mantenha a carga e busque o topo.", lo, hi)
			if lo == hi {
				sg.Reason = fmt.Sprintf("Ainda não completou as %d reps: mantenha a carga.", lo)
			}
		default:
			sg.Reason = "Sem dados de reps suficientes: mantenha a carga."
		}
		next := cur
		switch sg.Action {
		case "subir":
			next = cur + step
		case "baixar":
			next = math.Max(cur-step, 0)
		}
		n := next
		sg.SuggestedKg = &n
		sg.SuggestedLoad = fmtKg(next) + " kg"
		out = append(out, sg)
	}
	return out, sensitive
}

// ---------- HTTP ----------

func (s *Service) load(studentID int64) (planID int64, title string, plan []PlanExercise, workouts []time.Time, done []Done, changes []Change, err error) {
	var daysJSON string
	err = s.db.QueryRow("SELECT id, title, days_json FROM plans WHERE student_id = ? AND active = TRUE ORDER BY id DESC LIMIT 1", studentID).Scan(&planID, &title, &daysJSON)
	if err == sql.ErrNoRows {
		err = nil
	} else if err != nil {
		return
	}
	var days []struct {
		Name      string `json:"name"`
		Exercises []struct {
			Name string          `json:"name"`
			Sets json.RawMessage `json:"sets"`
			Reps json.RawMessage `json:"reps"`
			Load json.RawMessage `json:"load"`
		} `json:"exercises"`
	}
	_ = json.Unmarshal([]byte(daysJSON), &days)
	for di, d := range days {
		for ei, e := range d.Exercises {
			sets, _ := parseNum(rawStr(e.Sets))
			plan = append(plan, PlanExercise{Day: di, DayIndex: di, Index: ei, DayName: d.Name, Name: e.Name, Sets: int(sets), Reps: rawStr(e.Reps), Load: rawStr(e.Load)})
		}
	}
	rows, err := s.db.Query("SELECT at, kind, COALESCE(detail,'') FROM events WHERE student_id = ? AND kind IN ('workout','load_change') ORDER BY at", studentID)
	if err != nil {
		return
	}
	defer rows.Close()
	for rows.Next() {
		var at, kind, det string
		if err = rows.Scan(&at, &kind, &det); err != nil {
			return
		}
		t := clock.ParseTS(at)
		if kind == "workout" {
			workouts = append(workouts, t)
			var d struct {
				Done []struct {
					Name     string          `json:"name"`
					SetsDone json.RawMessage `json:"sets_done"`
					Reps     json.RawMessage `json:"reps"`
					Kg       json.RawMessage `json:"load"`
				} `json:"exercises_done"`
			}
			if json.Unmarshal([]byte(det), &d) == nil {
				for _, e := range d.Done {
					kg, _ := parseNum(rawStr(e.Kg))
					sets, _ := parseNum(rawStr(e.SetsDone))
					done = append(done, Done{At: t, Name: e.Name, SetsDone: int(sets), Reps: rawStr(e.Reps), Kg: kg})
				}
			}
			continue
		}
		var c struct {
			Exercise string          `json:"exercise"`
			Old      json.RawMessage `json:"old"`
			New      json.RawMessage `json:"new"`
		}
		if json.Unmarshal([]byte(det), &c) == nil {
			o, _ := parseNum(rawStr(c.Old))
			n, _ := parseNum(rawStr(c.New))
			changes = append(changes, Change{At: t, Name: c.Exercise, Old: o, New: n})
		}
	}
	err = rows.Err()
	return
}

func rawStr(r json.RawMessage) string {
	s := strings.TrimSpace(string(r))
	if s == "" || s == "null" {
		return ""
	}
	if strings.HasPrefix(s, "\"") {
		var v string
		if json.Unmarshal(r, &v) == nil {
			return v
		}
	}
	return s
}

// Suggestions atende GET /api/v1/students/{id}/sugestoes-carga.
func (s *Service) Suggestions(w http.ResponseWriter, r *http.Request) {
	sid, ok := s.owner.OwnedStudent(w, r, "id")
	if !ok {
		return
	}
	var name string
	_ = s.db.QueryRow("SELECT name FROM students WHERE id = ?", sid).Scan(&name)
	planID, title, plan, workouts, done, changes, err := s.load(sid)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	sugs, sensitive := Suggest(plan, workouts, done, changes, s.now())
	var pid any
	if planID != 0 {
		pid = planID
	}
	httpx.WriteJSON(w, 200, map[string]any{
		"student_id": sid, "student_name": name, "plan_id": pid, "plan_title": title,
		"passo_reduzido": sensitive, "sugestoes": sugs,
	})
}
