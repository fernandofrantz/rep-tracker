// Package insights calcula insights, resumo e CRM do personal e pede resumos à IA local.
package insights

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

	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/platform/ai"
	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/platform/navigation"
	"rep-tracker/server/internal/students"
)

// Owner diz se um aluno pertence ao treinador logado.
type Owner interface {
	OwnedStudent(w http.ResponseWriter, r *http.Request, param string) (int64, bool)
}

type Service struct {
	db    *sql.DB
	now   func() time.Time
	owner Owner

	checkins CheckinSource // opcional (SetCheckins)
}

func New(db *sql.DB, now func() time.Time, owner Owner) *Service {
	return &Service{db: db, now: now, owner: owner}
}

// Motor de insights da visão do personal: regras determinísticas sobre os
// eventos do aluno (entradas e treinos com cargas). Tudo em pt-BR.

type Insight struct {
	Alvo *navigation.Alvo `json:"alvo,omitempty"`

	StudentID   int64  `json:"student_id"`
	StudentName string `json:"student_name"`
	Kind        string `json:"kind"`
	Severity    string `json:"severity"`
	Title       string `json:"title"`
	Detail      string `json:"detail"`
	At          string `json:"at"`
}

// exLoad é uma carga registrada num treino.
type exLoad struct {
	Name string
	Kg   float64
}

// evt é a forma interna de um evento para as regras.
type evt struct {
	At    time.Time
	Kind  string
	Loads []exLoad
	Inc   bool // load_change com carga maior (ficha alterada pelo personal)
}

// StudentFacts junta o que as regras precisam saber de um aluno.
type StudentFacts struct {
	ID        int64
	Name      string
	CreatedAt time.Time
	Goal      int // treinos por semana esperados
	Events    []evt
	Answers   []students.Answer

	semAnamnese bool
}

type Summary struct {
	StudentID         int64   `json:"student_id"`
	Name              string  `json:"name"`
	AlunoDesde        string  `json:"aluno_desde"`
	UltimoAcesso      *string `json:"ultimo_acesso"`
	PrimeiroAcesso    *string `json:"primeiro_acesso"`
	TreinosRealizados int     `json:"treinos_realizados"`
	AderenciaPct      int     `json:"aderencia_mensal_pct"`
	TreinosPorSemana  float64 `json:"treinos_por_semana"`
	MetaSemanal       int     `json:"meta_semanal"`
	Status            string  `json:"status"`
}

const day = 24 * time.Hour

var numRe = regexp.MustCompile(`[0-9]+(?:[.,][0-9]+)?`)

// parseKg lê "40 kg", "42,5", 40 etc. Devolve 0 se não houver número.
func parseKg(raw json.RawMessage) float64 {
	s := strings.TrimSpace(string(raw))
	if s == "" || s == "null" {
		return 0
	}
	if strings.HasPrefix(s, "\"") {
		var v string
		if json.Unmarshal(raw, &v) != nil {
			return 0
		}
		s = v
	}
	m := numRe.FindString(s)
	if m == "" {
		return 0
	}
	f, _ := strconv.ParseFloat(strings.ReplaceAll(m, ",", "."), 64)
	return f
}

func parseLoads(detail string) []exLoad {
	if detail == "" {
		return nil
	}
	var d struct {
		Done []struct {
			Name string          `json:"name"`
			Load json.RawMessage `json:"load"`
		} `json:"exercises_done"`
	}
	if json.Unmarshal([]byte(detail), &d) != nil {
		return nil
	}
	var out []exLoad
	for _, e := range d.Done {
		kg := parseKg(e.Load)
		name := strings.TrimSpace(e.Name)
		if name != "" && kg > 0 {
			out = append(out, exLoad{Name: name, Kg: kg})
		}
	}
	return out
}

func (f *StudentFacts) Workouts() []time.Time {
	var out []time.Time
	for _, e := range f.Events {
		if e.Kind == "workout" {
			out = append(out, e.At)
		}
	}
	return out
}

func (f *StudentFacts) Logins() []time.Time {
	var out []time.Time
	for _, e := range f.Events {
		if e.Kind == "login" {
			out = append(out, e.At)
		}
	}
	return out
}

func countBetween(ts []time.Time, from, to time.Time) int {
	n := 0
	for _, t := range ts {
		if !t.Before(from) && t.Before(to) {
			n++
		}
	}
	return n
}

func weekStart(t time.Time) time.Time {
	t = t.In(clock.Loc)
	wd := (int(t.Weekday()) + 6) % 7 // segunda = 0
	d := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, clock.Loc)
	return d.AddDate(0, 0, -wd)
}

func fmtKg(f float64) string {
	if f == math.Trunc(f) {
		return strconv.Itoa(int(f))
	}
	return strings.ReplaceAll(strconv.FormatFloat(f, 'f', 1, 64), ".", ",")
}

func fmtOut(t time.Time) string { return t.In(clock.Loc).Format(time.RFC3339) }

// adherence: treinos nos últimos 30 dias sobre a meta do período, de 0 a 100.
func adherence(w []time.Time, goal int, now time.Time) int {
	if goal <= 0 {
		goal = 4
	}
	n := countBetween(w, now.Add(-30*day), now.Add(time.Minute))
	pct := int(math.Round(float64(n) / (float64(goal) * 30 / 7) * 100))
	return min(pct, 100)
}

func ComputeSummary(f *StudentFacts, now time.Time) Summary {
	w, l := f.Workouts(), f.Logins()
	s := Summary{StudentID: f.ID, Name: f.Name, AlunoDesde: fmtOut(f.CreatedAt), TreinosRealizados: len(w), MetaSemanal: f.Goal}
	if s.MetaSemanal <= 0 {
		s.MetaSemanal = 4
	}
	var last, first time.Time
	for _, e := range f.Events {
		if e.Kind != "login" && e.Kind != "workout" {
			continue
		}
		if e.At.After(last) {
			last = e.At
		}
	}
	for _, t := range l {
		if first.IsZero() || t.Before(first) {
			first = t
		}
	}
	if !last.IsZero() {
		v := fmtOut(last)
		s.UltimoAcesso = &v
	}
	if !first.IsZero() {
		v := fmtOut(first)
		s.PrimeiroAcesso = &v
	}
	s.AderenciaPct = adherence(w, s.MetaSemanal, now)
	s.TreinosPorSemana = math.Round(float64(countBetween(w, now.Add(-28*day), now.Add(time.Minute)))/4*10) / 10
	s.Status = statusOf(f, w, l, s.AderenciaPct, now)
	return s
}

func statusOf(f *StudentFacts, w, l []time.Time, adh int, now time.Time) string {
	if len(l) == 0 && len(w) == 0 {
		return "pendente"
	}
	var lastW time.Time
	for _, t := range w {
		if t.After(lastW) {
			lastW = t
		}
	}
	if lastW.IsZero() {
		if now.Sub(f.CreatedAt) >= 14*day {
			return "inativo"
		}
		return "atencao"
	}
	since := now.Sub(lastW)
	switch {
	case since >= 14*day:
		return "inativo"
	case since >= 7*day || adh < 60:
		return "atencao"
	}
	return "em_dia"
}

// red flags: "Sim" em perguntas de saúde ou dor da anamnese.
var flagWords = []string{"condicao de saude", "acompanhamento medico", "medicamento", "cirurgia", "lesao", "restricao", "dor", "desconforto", "doenca", "cardiac", "pressao"}

func anamneseFlags(ans []students.Answer) []students.Answer {
	var out []students.Answer
	for _, a := range ans {
		v := students.Fold(a.Answer)
		if !strings.HasPrefix(v, "sim") {
			continue
		}
		q := students.Fold(a.Question)
		for _, k := range flagWords {
			if strings.Contains(q, k) {
				out = append(out, a)
				break
			}
		}
	}
	return out
}

// computeInsights aplica todas as regras. Pura: só depende de f e now.
func ComputeInsights(f *StudentFacts, now time.Time) []Insight {
	var out []Insight
	add := func(kind, sev, title, detail string, at time.Time) {
		out = append(out, Insight{StudentID: f.ID, StudentName: f.Name, Kind: kind, Severity: sev, Title: title, Detail: detail, At: fmtOut(at)})
	}
	sort.Slice(f.Events, func(i, j int) bool { return f.Events[i].At.Before(f.Events[j].At) })
	w, l := f.Workouts(), f.Logins()
	goal := f.Goal
	if goal <= 0 {
		goal = 4
	}

	// Nunca entrou desde o convite.
	if len(l) == 0 && len(w) == 0 {
		d := int(now.Sub(f.CreatedAt) / day)
		add("never_logged", "warn", "Pendente: nunca entrou no app", fmt.Sprintf("Convite enviado há %d dia(s) e ainda sem nenhum acesso. Vale chamar no WhatsApp.", d), f.CreatedAt)
	}

	// Anamnese.
	if fl := anamneseFlags(f.Answers); len(fl) > 0 {
		var qs []string
		for _, a := range fl {
			qs = append(qs, a.Question+" → "+a.Answer)
		}
		add("anamnese_flag", "bad", fmt.Sprintf("Anamnese com %d alerta(s) de saúde/dor", len(fl)), strings.Join(qs, "; "), now)
	}

	// Sequência de semanas com atividade (entrada ou treino).
	active := map[time.Time]bool{}
	for _, e := range f.Events {
		if e.Kind == "login" || e.Kind == "workout" {
			active[weekStart(e.At)] = true
		}
	}
	wk := weekStart(now)
	if !active[wk] {
		wk = wk.AddDate(0, 0, -7)
	}
	streak := 0
	for active[wk] {
		streak++
		wk = wk.AddDate(0, 0, -7)
	}
	if streak >= 3 {
		add("streak", "good", fmt.Sprintf("Entrou %d semanas seguidas", streak), fmt.Sprintf("Acessou o app em todas as últimas %d semanas, sem furar nenhuma.", streak), now)
	}

	// Média de treinos por semana (últimas 4 semanas).
	n28 := countBetween(w, now.Add(-28*day), now.Add(time.Minute))
	avg := float64(n28) / 4
	if len(w) > 0 && now.Sub(f.CreatedAt) >= 14*day {
		switch {
		case avg >= float64(goal)-0.5:
			add("frequency", "good", fmt.Sprintf("Treinou %sx por semana", fmtKg(math.Round(avg*10)/10)), fmt.Sprintf("%d treinos nas últimas 4 semanas (meta: %dx por semana).", n28, goal), now)
		case avg > 0 && avg < float64(goal)/2:
			add("frequency", "warn", fmt.Sprintf("Só %sx por semana", fmtKg(math.Round(avg*10)/10)), fmt.Sprintf("%d treinos nas últimas 4 semanas, abaixo da meta de %dx por semana.", n28, goal), now)
		}
	}

	// Aderência mensal.
	if len(w) > 0 {
		adh := adherence(w, goal, now)
		n30 := countBetween(w, now.Add(-30*day), now.Add(time.Minute))
		det := fmt.Sprintf("%d treinos nos últimos 30 dias para uma meta de %dx por semana.", n30, goal)
		if adh >= 80 {
			add("adherence", "good", fmt.Sprintf("Aderência mensal de %d%%", adh), det, now)
		} else if adh < 60 {
			add("adherence", "warn", fmt.Sprintf("Aderência mensal de só %d%%", adh), det, now)
		}
	}

	// Parou de treinar depois de estar regular.
	if len(w) > 0 {
		lastW := w[len(w)-1]
		gap := now.Sub(lastW)
		before := countBetween(w, lastW.Add(-28*day), lastW.Add(time.Second))
		if gap >= 7*day && before >= 6 {
			add("stopped", "bad", fmt.Sprintf("Parou de treinar há %d dias", int(gap/day)), fmt.Sprintf("Vinha regular (%d treinos nas 4 semanas antes) e não registra treino desde %s.", before, lastW.In(clock.Loc).Format("02/01")), lastW)
		}
	}

	// Voltou depois de uma pausa.
	for i := len(w) - 1; i > 0; i-- {
		g := w[i].Sub(w[i-1])
		if g >= 14*day {
			if now.Sub(w[i]) <= 30*day && len(w)-i >= 2 && now.Sub(w[len(w)-1]) < 7*day {
				add("returning", "good", fmt.Sprintf("Voltou a treinar depois de %d dias parado", int(g/day)), fmt.Sprintf("Retomou em %s e já são %d treinos desde a volta.", w[i].In(clock.Loc).Format("02/01"), len(w)-i), w[i])
			}
			break
		}
	}

	// Cargas: progressão e "toda vez que aumenta a carga ele para".
	type pt struct {
		At time.Time
		Kg float64
	}
	series := map[string][]pt{}
	var increases []time.Time
	lastKg := map[string]float64{}
	for _, e := range f.Events {
		if e.Kind == "load_change" && e.Inc && (len(increases) == 0 || e.At.Sub(increases[len(increases)-1]) >= 10*day) {
			increases = append(increases, e.At)
		}
		if e.Kind != "workout" {
			continue
		}
		inc := false
		for _, x := range e.Loads {
			key := students.Fold(x.Name)
			series[x.Name] = append(series[x.Name], pt{e.At, x.Kg})
			if p, ok := lastKg[key]; ok && x.Kg > p {
				inc = true
			}
			lastKg[key] = x.Kg
		}
		if inc && (len(increases) == 0 || e.At.Sub(increases[len(increases)-1]) >= 10*day) {
			increases = append(increases, e.At)
		}
	}
	type gain struct {
		name  string
		delta float64
		pct   float64
		weeks int
		at    time.Time
	}
	var gains []gain
	for name, s := range series {
		lastP := s[len(s)-1]
		if now.Sub(lastP.At) > 14*day {
			continue
		}
		var ref *pt
		for i := range s {
			if !s[i].At.After(lastP.At.Add(-28 * day)) {
				ref = &s[i]
			}
		}
		if ref == nil && lastP.At.Sub(s[0].At) >= 14*day {
			ref = &s[0]
		}
		if ref == nil {
			continue
		}
		d := lastP.Kg - ref.Kg
		if d >= 2.5 {
			wks := int(math.Round(float64(lastP.At.Sub(ref.At)) / float64(7*day)))
			gains = append(gains, gain{name, d, d / ref.Kg, max(wks, 1), lastP.At})
		}
	}
	sort.Slice(gains, func(i, j int) bool {
		if gains[i].pct != gains[j].pct {
			return gains[i].pct > gains[j].pct
		}
		return gains[i].name < gains[j].name
	})
	for i, g := range gains {
		if i == 2 {
			break
		}
		add("load_progress", "good", fmt.Sprintf("+%s kg %s %s em %d semanas", fmtKg(g.delta), noNa(g.name), strings.ToLower(g.name), g.weeks), fmt.Sprintf("Carga de %s subiu %s kg no período.", g.name, fmtKg(g.delta)), g.at)
	}

	drops, judged := 0, 0
	var lastDrop time.Time
	for _, t := range increases {
		if now.Sub(t) < 10*day {
			continue
		}
		before := countBetween(w, t.Add(-10*day), t)
		after := countBetween(w, t.Add(time.Second), t.Add(10*day))
		if before < 2 {
			continue
		}
		judged++
		if float64(after) <= float64(before)*0.5 {
			drops++
			lastDrop = t
		}
	}
	if drops >= 2 && float64(drops)/float64(judged) >= 0.6 {
		add("drop_after_load", "warn", "Toda vez que aumenta a carga, ele treina menos", fmt.Sprintf("Em %d de %d aumentos de carga, a frequência caiu pela metade ou mais nos 10 dias seguintes. Talvez subir a carga mais devagar ou conversar sobre o esforço.", drops, judged), lastDrop)
	}

	sortInsights(out)
	return out
}

// noNa escolhe "no" ou "na" pelo gênero provável da primeira palavra do exercício.
func noNa(name string) string {
	w := strings.ToLower(strings.Fields(name + " x")[0])
	if strings.HasSuffix(w, "a") || strings.HasSuffix(w, "ção") || strings.HasSuffix(w, "ões") {
		return "na"
	}
	return "no"
}

func sortInsights(out []Insight) {
	rank := map[string]int{"bad": 0, "warn": 1, "good": 2}
	sort.SliceStable(out, func(i, j int) bool {
		if rank[out[i].Severity] != rank[out[j].Severity] {
			return rank[out[i].Severity] < rank[out[j].Severity]
		}
		return out[i].At > out[j].At
	})
}

// ---------- carregar dados ----------

func (s *Service) LoadFacts(where string, args ...any) ([]*StudentFacts, error) {
	rows, err := s.db.Query("SELECT id, name, created_at FROM students "+where, args...)
	if err != nil {
		return nil, err
	}
	var list []*StudentFacts
	for rows.Next() {
		f := &StudentFacts{}
		var c string
		if err := rows.Scan(&f.ID, &f.Name, &c); err != nil {
			rows.Close()
			return nil, err
		}
		f.CreatedAt = clock.ParseTS(c)
		list = append(list, f)
	}
	rows.Close()
	for _, f := range list {
		er, err := s.db.Query("SELECT at, kind, COALESCE(detail,'') FROM events WHERE student_id = ? ORDER BY at", f.ID)
		if err != nil {
			return nil, err
		}
		for er.Next() {
			var at, kind, det string
			if err := er.Scan(&at, &kind, &det); err != nil {
				er.Close()
				return nil, err
			}
			e := evt{At: clock.ParseTS(at), Kind: kind}
			if kind == "workout" {
				e.Loads = parseLoads(det)
			}
			if kind == "load_change" {
				var d struct {
					Old json.RawMessage "json:\"old\""
					New json.RawMessage "json:\"new\""
				}
				if json.Unmarshal([]byte(det), &d) == nil {
					e.Inc = parseKg(d.New) > parseKg(d.Old) && parseKg(d.Old) > 0
				}
			}
			f.Events = append(f.Events, e)
		}
		er.Close()
		if err := s.carregarAnamnese(f); err != nil {
			return nil, err
		}
		// Meta semanal: dias da ficha ativa (2 a 6), senão 4.
		f.Goal = 4
		var days string
		if s.db.QueryRow("SELECT days_json FROM plans WHERE student_id = ? AND active = TRUE ORDER BY id DESC LIMIT 1", f.ID).Scan(&days) == nil {
			var d []json.RawMessage
			if json.Unmarshal([]byte(days), &d) == nil && len(d) >= 2 && len(d) <= 6 {
				f.Goal = len(d)
			}
		}
	}
	return list, nil
}

func (s *Service) factsOne(w http.ResponseWriter, r *http.Request) (*StudentFacts, bool) {
	sid, ok := s.owner.OwnedStudent(w, r, "id")
	if !ok {
		return nil, false
	}
	list, err := s.LoadFacts("WHERE id = ?", sid)
	if err != nil || len(list) == 0 {
		httpx.Internal(w, fmt.Errorf("carregar aluno: %v", err))
		return nil, false
	}
	return list[0], true
}

// ---------- rotas ----------

func (s *Service) StudentInsights(w http.ResponseWriter, r *http.Request) {
	f, ok := s.factsOne(w, r)
	if !ok {
		return
	}
	per := map[int64][]Insight{f.ID: ComputeInsights(f, s.now())}
	s.withCheckins([]*StudentFacts{f}, per)
	ins := s.completarInsights(f, per[f.ID])
	if ins == nil {
		ins = []Insight{}
	}
	httpx.WriteJSON(w, 200, map[string]any{"insights": ins})
}

func (s *Service) AllInsights(w http.ResponseWriter, r *http.Request) {
	list, err := s.LoadFacts("WHERE trainer_id = ? ORDER BY lower(name)", auth.TrainerID(r))
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	per := map[int64][]Insight{}
	for _, f := range list {
		per[f.ID] = ComputeInsights(f, s.now())
	}
	s.withCheckins(list, per)
	all := []Insight{}
	for _, f := range list {
		all = append(all, s.completarInsights(f, per[f.ID])...)
	}
	sortInsights(all)
	httpx.WriteJSON(w, 200, map[string]any{"insights": all})
}

func (s *Service) StudentSummary(w http.ResponseWriter, r *http.Request) {
	f, ok := s.factsOne(w, r)
	if !ok {
		return
	}
	httpx.WriteJSON(w, 200, ComputeSummary(f, s.now()))
}

func initials(name string) string {
	parts := strings.Fields(name)
	out := ""
	for i, p := range parts {
		if i == 0 || i == len(parts)-1 {
			out += strings.ToUpper(string([]rune(p)[:1]))
		}
	}
	return out
}

func lastAccessLabel(last *string, now time.Time) string {
	if last == nil {
		return "Nunca acessou"
	}
	t, err := time.Parse(time.RFC3339, *last)
	if err != nil {
		return ""
	}
	y1, m1, d1 := t.In(clock.Loc).Date()
	y2, m2, d2 := now.In(clock.Loc).Date()
	days := int(time.Date(y2, m2, d2, 0, 0, 0, 0, time.UTC).Sub(time.Date(y1, m1, d1, 0, 0, 0, 0, time.UTC)) / day)
	switch days {
	case 0:
		return "Hoje"
	case 1:
		return "Ontem"
	}
	return fmt.Sprintf("Há %d dias", days)
}

func (s *Service) CRM(w http.ResponseWriter, r *http.Request) {
	list, err := s.LoadFacts("WHERE trainer_id = ? ORDER BY lower(name)", auth.TrainerID(r))
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	now := s.now()
	counts := map[string]int{"ativos": 0, "em_risco": 0, "pendencias": 0, "inativos": 0}
	rows := []map[string]any{}
	order := map[string]int{"atencao": 0, "inativo": 1, "pendente": 2, "em_dia": 3}
	type row struct {
		s       Summary
		alerts  int
		pending bool
	}
	var rs []row
	for _, f := range list {
		s := ComputeSummary(f, now)
		alerts := 0
		for _, in := range ComputeInsights(f, now) {
			if in.Severity != "good" {
				alerts++
			}
		}
		pend := s.Status == "pendente" || f.semAnamnese
		rs = append(rs, row{s, alerts, pend})
		if pend {
			counts["pendencias"]++
		}
		switch s.Status {
		case "em_dia":
			counts["ativos"]++
		case "atencao":
			counts["ativos"]++
			counts["em_risco"]++
		case "inativo":
			counts["em_risco"]++
			counts["inativos"]++
		}
	}
	sort.SliceStable(rs, func(i, j int) bool { return order[rs[i].s.Status] < order[rs[j].s.Status] })
	for _, x := range rs {
		rows = append(rows, map[string]any{
			"id": x.s.StudentID, "name": x.s.Name, "initials": initials(x.s.Name),
			"ultimo_acesso": x.s.UltimoAcesso, "ultimo_acesso_label": lastAccessLabel(x.s.UltimoAcesso, now),
			"aderencia_pct": x.s.AderenciaPct, "status": x.s.Status, "alertas": x.alerts,
			"pendencia": x.pending, // convite ainda não usado ou anamnese pendente
		})
	}
	httpx.WriteJSON(w, 200, map[string]any{"counts": counts, "students": rows})
}

// ---------- IA local (DeepSeek grátis via opencode) ----------

func (s *Service) AiInsights(w http.ResponseWriter, r *http.Request) {
	f, ok := s.factsOne(w, r)
	if !ok {
		return
	}
	now := s.now()
	stats := map[string]any{"resumo": ComputeSummary(f, now), "insights": ComputeInsights(f, now)}
	b, _ := json.Marshal(stats)
	prompt := "Você é assistente de um personal trainer brasileiro. Com base nestes dados do aluno (JSON), escreva em português do Brasil, em até 6 linhas curtas, uma análise prática: como ele está, riscos e 2 ações concretas para o personal. Sem markdown pesado, sem inventar dados. Não use ferramentas, só responda.\n\n" + string(b)
	txt, err := ai.Run(r.Context(), prompt, 60*time.Second)
	if err != nil {
		// Plano B: texto montado com as regras, para a tela nunca ficar vazia.
		ins, _ := stats["insights"].([]Insight)
		parts := []string{}
		for i, x := range ins {
			if i == 5 {
				break
			}
			parts = append(parts, x.Title)
		}
		txt = f.Name + ": sem dados suficientes ainda."
		if len(parts) > 0 {
			txt = f.Name + ": " + strings.Join(parts, "; ") + "."
		}
		httpx.WriteJSON(w, 200, map[string]any{"ok": false, "fonte": "regras", "texto": txt, "error": err.Error(), "erro": err.Error()})
		return
	}
	httpx.WriteJSON(w, 200, map[string]any{"ok": true, "fonte": "deepseek", "texto": txt})
}

// Until devolve uma cópia dos fatos só com os eventos anteriores a t.
func (f *StudentFacts) Until(t time.Time) *StudentFacts {
	c := *f
	c.Events = nil
	for _, e := range f.Events {
		if e.At.Before(t) {
			c.Events = append(c.Events, e)
		}
	}
	return &c
}
