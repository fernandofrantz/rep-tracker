// Package demodata cria o banco de demonstração (-seed-demo): treinador demo@personal.com com alunos de histórias diferentes.
package demodata

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"math/rand/v2"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"rep-tracker/server/internal/forms"
	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/students"
)

const day = 24 * time.Hour

// Templates grava o modelo de anamnese do treinador.
type Templates interface {
	SaveTemplate(trainer int64, t *forms.FormTemplate) error
	EnsureTable() error
}

type Service struct {
	db        *sql.DB
	now       func() time.Time
	templates Templates
}

func New(db *sql.DB, now func() time.Time, t Templates) *Service {
	return &Service{db: db, now: now, templates: t}
}

const demoEmail, demoPassword = "demo@personal.com", "segredo1"

type demoEx struct {
	name      string
	base, inc float64
	stepDays  int
}

type demoStory struct {
	name, email, goal string
	startAgo          int     // dias atrás do primeiro treino
	stopAgo           int     // último dia de treino (dias atrás); 0 = até hoje
	weekdays          []int   // 0 = domingo
	skip              float64 // chance de faltar
	hour              int
	gap               [2]int // pausa (dias atrás de, até); zero = sem pausa
	dropAfterInc      bool   // depois de cada aumento de carga, some ~10 dias
	incEvery          int    // dias entre aumentos de carga
	never             bool   // nunca entrou
	flags             bool   // anamnese com alertas
	createdAgo        int
	planDays          int // dias da ficha (meta); 0 = dias de treino
}

var demoDays = []struct {
	name string
	ex   []demoEx
}{
	{"A - Peito e tríceps", []demoEx{{"Supino reto", 40, 5, 0}, {"Supino inclinado com halteres", 14, 2, 0}, {"Tríceps na polia", 20, 2.5, 0}}},
	{"B - Pernas", []demoEx{{"Agachamento livre", 50, 5, 0}, {"Leg press", 120, 10, 0}, {"Cadeira extensora", 35, 5, 0}}},
	{"C - Costas e bíceps", []demoEx{{"Puxada frontal", 40, 2.5, 0}, {"Remada baixa", 40, 2.5, 0}, {"Rosca direta", 14, 1, 0}}},
	{"D - Ombros e core", []demoEx{{"Desenvolvimento com halteres", 12, 2, 0}, {"Elevação lateral", 6, 1, 0}, {"Prancha", 0, 0, 0}}},
}

func demoStories() []demoStory {
	return []demoStory{
		{name: "Pedro Silva", email: "pedro.silva@exemplo.com", goal: "Hipertrofia", startAgo: 180, weekdays: []int{1, 2, 4, 5}, skip: 0.06, hour: 7, incEvery: 14},
		{name: "Maria Souza", email: "maria.souza@exemplo.com", goal: "Emagrecimento", startAgo: 150, weekdays: []int{1, 3, 5}, skip: 0.1, hour: 18, incEvery: 21},
		{name: "Lucas Santos", email: "lucas.santos@exemplo.com", goal: "Ganho de força", startAgo: 177, weekdays: []int{1, 2, 4, 5}, skip: 0.05, hour: 19, incEvery: 28, dropAfterInc: true},
		{name: "Ana Costa", email: "ana.costa@exemplo.com", goal: "Qualidade de vida", never: true, createdAgo: 5},
		{name: "Rafael Lima", email: "rafael.lima@exemplo.com", goal: "Hipertrofia", startAgo: 140, stopAgo: 15, weekdays: []int{1, 2, 4, 5}, skip: 0.08, hour: 6, incEvery: 21},
		{name: "Juliana Rocha", email: "juliana.rocha@exemplo.com", goal: "Melhora de dores", startAgo: 60, weekdays: []int{2, 4, 6}, skip: 0.12, hour: 8, incEvery: 28, flags: true},
		{name: "Bruno Almeida", email: "bruno.almeida@exemplo.com", goal: "Condicionamento", startAgo: 125, weekdays: []int{1, 3, 5}, skip: 0.1, hour: 12, incEvery: 21, gap: [2]int{58, 17}},
		{name: "Camila Ferreira", email: "camila.ferreira@exemplo.com", goal: "Emagrecimento", startAgo: 120, weekdays: []int{2, 4}, skip: 0.35, hour: 20, incEvery: 35, planDays: 4},
	}
}

func (s *Service) SeedDemo() error {
	now := s.now()
	if _, err := s.db.Exec("DELETE FROM trainers WHERE email = ?", demoEmail); err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(demoPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	var tid int64
	err = s.db.QueryRow("INSERT INTO trainers(email, password_hash, name, cref, phone, created_at) VALUES (?,?,?,?,?,?) RETURNING id",
		demoEmail, string(hash), "Personal Demo", "000000-G/RS", "(51) 90000-0000", clock.TS(now.AddDate(0, -7, 0))).Scan(&tid)
	if err != nil {
		return err
	}
	tmpl, err := forms.DefaultTemplate()
	if err != nil {
		return err
	}
	if err := s.templates.SaveTemplate(tid, tmpl); err != nil {
		return err
	}
	today := time.Date(now.In(clock.Loc).Year(), now.In(clock.Loc).Month(), now.In(clock.Loc).Day(), 0, 0, 0, 0, clock.Loc)
	for i, st := range demoStories() {
		rng := rand.New(rand.NewPCG(42, uint64(i+1)))
		created := today.AddDate(0, 0, -(st.startAgo + 2)).Add(10 * time.Hour)
		if st.never {
			created = today.AddDate(0, 0, -st.createdAgo).Add(15 * time.Hour)
		}
		var sid int64
		err := s.db.QueryRow("INSERT INTO students(trainer_id, name, email, phone, goal, invite_code, created_at) VALUES (?,?,?,?,?,?,?) RETURNING id",
			tid, st.name, st.email, "(51) 9"+fmt.Sprintf("%04d-%04d", 8000+i*37, 1000+i*111), st.goal, students.InviteCode(), clock.TS(created)).Scan(&sid)
		if err != nil {
			return err
		}
		s.db.Exec("INSERT INTO outbox(trainer_id, to_email, subject, body, created_at) VALUES (?,?,?,?,?)",
			tid, st.email, "Seu personal te convidou para o rep-tracker", "Convite de demonstração para "+st.name, clock.TS(created))
		// Ficha ativa com tantos dias quanto a meta semanal.
		nd := len(st.weekdays)
		if st.planDays > 0 {
			nd = st.planDays
		}
		if nd == 0 {
			nd = 3
		}
		var days []map[string]any
		for d := 0; d < nd && d < len(demoDays); d++ {
			var exs []map[string]any
			for _, e := range demoDays[d].ex {
				load := fmtKg(e.base) + " kg"
				if e.base == 0 {
					load = "peso corporal"
				}
				exs = append(exs, map[string]any{"name": e.name, "sets": 3, "reps": "8-12", "load": load, "rest_s": 90, "notes": ""})
			}
			days = append(days, map[string]any{"name": demoDays[d].name, "exercises": exs})
		}
		dj, _ := json.Marshal(days)
		s.db.Exec("INSERT INTO plans(student_id, trainer_id, title, notes, days_json, active, created_at, updated_at) VALUES (?,?,?,?,?,TRUE,?,?)",
			sid, tid, "Ficha "+st.goal, "Gerada para a demonstração", string(dj), clock.TS(created), clock.TS(created))
		if st.never {
			continue
		}
		if err := s.saveDemoAnamnese(sid, st, tmpl, created.Add(26*time.Hour)); err != nil {
			return err
		}
		if err := s.seedDemoEvents(sid, st, today, now, rng, nd); err != nil {
			return err
		}
	}
	return s.seedDomains(tid) // peso, check-ins, sessões e notificações (domains_seed.go)
}

func (s *Service) seedDemoEvents(sid int64, st demoStory, today, now time.Time, rng *rand.Rand, nd int) error {
	isDay := map[int]bool{}
	for _, w := range st.weekdays {
		isDay[w] = true
	}
	start := today.AddDate(0, 0, -st.startAgo)
	count := 0
	incIdx := func(d time.Time) int {
		if st.incEvery <= 0 {
			return 0
		}
		return int(d.Sub(start) / (time.Duration(st.incEvery) * day))
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	ins := func(kind string, at time.Time, detail any) error {
		var d any
		if detail != nil {
			b, _ := json.Marshal(detail)
			d = string(b)
		}
		_, err := tx.Exec("INSERT INTO events(student_id, kind, at, detail) VALUES (?,?,?,?)", sid, kind, clock.TS(at), d)
		return err
	}
	for ago := st.startAgo; ago >= 0; ago-- {
		d := today.AddDate(0, 0, -ago)
		if st.stopAgo > 0 && ago < st.stopAgo {
			// Parou: só uma entrada perdida no app de vez em quando.
			if ago == st.stopAgo-3 {
				if err := ins("login", d.Add(21*time.Hour+10*time.Minute), nil); err != nil {
					return err
				}
			}
			continue
		}
		if st.gap != [2]int{} && ago <= st.gap[0] && ago > st.gap[1] {
			continue
		}
		train := isDay[int(d.Weekday())] && rng.Float64() >= st.skip
		k := incIdx(d)
		if st.dropAfterInc && k > 0 {
			sinceInc := d.Sub(start.Add(time.Duration(k*st.incEvery) * day))
			if sinceInc < day {
				train = true // treina no dia do aumento de carga...
			} else if sinceInc < 10*day {
				train = false // ...e some nos 10 dias seguintes
			}
		}
		at := d.Add(time.Duration(st.hour)*time.Hour + time.Duration(rng.IntN(40))*time.Minute)
		if ago == 0 && at.After(now) {
			train = false
		}
		if st.name == "Pedro Silva" && ago == 0 {
			train, at = true, d.Add(14*time.Hour+32*time.Minute)
			if at.After(now) {
				at = now.Add(-30 * time.Minute)
			}
		}
		if train {
			if err := ins("login", at.Add(-3*time.Minute), nil); err != nil {
				return err
			}
			day := demoDays[count%nd]
			var done []map[string]any
			for _, e := range day.ex {
				load := "peso corporal"
				if e.base > 0 {
					load = fmtKg(e.base+e.inc*float64(k)) + " kg"
				}
				done = append(done, map[string]any{"name": e.name, "sets_done": 3, "reps": demoReps(st, e.name, k, ago, rng), "load": load})
			}
			if err := ins("workout", at, map[string]any{"plan_day": day.name, "exercises_done": done}); err != nil {
				return err
			}
			count++
		} else if rng.Float64() < 0.18 && !(ago == 0 && d.Add(13*time.Hour).After(now)) {
			if err := ins("login", d.Add(13*time.Hour+time.Duration(rng.IntN(300))*time.Minute), nil); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}

// saveDemoAnamnese responde o formulário real com respostas plausíveis.
func (s *Service) saveDemoAnamnese(sid int64, st demoStory, t *forms.FormTemplate, at time.Time) error {
	var ans []students.Answer
	for si, sec := range t.Sections {
		health := strings.Contains(students.Fold(sec.Title), "saude") || strings.Contains(students.Fold(sec.Title), "dor")
		for _, q := range sec.Questions {
			fq := students.Fold(q.Question)
			v := ""
			switch {
			case strings.Contains(fq, "nome"):
				v = st.name
			case strings.Contains(fq, "nascimento"):
				v = fmt.Sprintf("%02d/%02d/%d", 3+si, 5, 1988+len(st.name)%10)
			case strings.Contains(fq, "telefone"):
				v = "(51) 99999-0000"
			case strings.Contains(fq, "altura"):
				v = fmt.Sprint(160 + len(st.name)%25)
			case strings.Contains(fq, "peso"):
				v = fmt.Sprint(60 + len(st.email)%30)
			case len(q.Options) == 2 && q.Options[0] == "Sim":
				v = "Não"
				if strings.Contains(fq, "musculacao atualmente") {
					v = "Sim"
				}
				if st.flags && health {
					v = "Sim"
				}
			case strings.Contains(fq, "regiao") && st.flags:
				v = "Lombar, Joelho direito"
				for _, o := range q.Options {
					if strings.Contains(students.Fold(o), "lombar") {
						v = o
					}
				}
			case q.Type == "caixas de seleção" && len(q.Options) > 0:
				v = q.Options[0]
			case len(q.Options) > 0:
				v = q.Options[min(2, len(q.Options)-1)]
			case st.flags && health:
				v = "Hipertensão controlada com losartana; dor lombar ao agachar e no joelho direito"
			default:
				v = "Sem observações"
			}
			ans = append(ans, students.Answer{Question: q.Question, Answer: v})
		}
	}
	raw, _ := json.Marshal(ans)
	if _, err := s.db.Exec("INSERT INTO anamneses(student_id, answers_json, source, imported_at) VALUES (?,?,?,?) ON CONFLICT(student_id) DO UPDATE SET answers_json = excluded.answers_json, source = excluded.source, imported_at = excluded.imported_at", sid, string(raw), "google_forms", clock.TS(at)); err != nil {
		return err
	}
	_, err := s.db.Exec("INSERT INTO events(student_id, kind, at) VALUES (?,?,?)", sid, "anamnese", clock.TS(at))
	return err
}

func fmtKg(f float64) string {
	if f == math.Trunc(f) {
		return strconv.Itoa(int(f))
	}
	return strings.ReplaceAll(strconv.FormatFloat(f, 'f', 1, 64), ".", ",")
}

// demoReps varia as reps registradas para as sugestões de carga terem casos diferentes.
func demoReps(st demoStory, ex string, k, ago int, rng *rand.Rand) string {
	switch st.name {
	case "Pedro Silva":
		// fecha o ciclo de carga no topo da faixa (8-12) antes de subir
		if ago <= 28 {
			return "12"
		}
		return strconv.Itoa(8 + (ago/4)%4)
	case "Lucas Santos":
		return "12"
	case "Camila Ferreira":
		if ex == "Supino reto" && 12 <= ago && ago <= 55 {
			return "6" // não completa o mínimo: sugestão de baixar
		}
	}
	return strconv.Itoa(9 + rng.IntN(3))
}
