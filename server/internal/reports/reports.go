// Package reports monta o relatório semanal do personal: esta semana contra a anterior.
package reports

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/insights"
	"rep-tracker/server/internal/platform/ai"
	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/platform/navigation"
)

type Service struct {
	db  *sql.DB
	now func() time.Time
	ins *insights.Service
}

func New(db *sql.DB, now func() time.Time, ins *insights.Service) *Service {
	return &Service{db: db, now: now, ins: ins}
}

type Period struct {
	Inicio string `json:"inicio"`
	Fim    string `json:"fim"`
}

type StudentWeek struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	ThisWeek int    `json:"treinos_esta_semana"`
	LastWeek int    `json:"treinos_semana_passada"`
	Trend    string `json:"tendencia"` // melhorou | caiu | estavel
	Status   string `json:"status"`
}

type Action struct {
	Alvo *navigation.Alvo `json:"alvo,omitempty"`

	Prioridade  int    `json:"prioridade"`
	StudentID   int64  `json:"student_id"`
	StudentName string `json:"student_name"`
	Texto       string `json:"texto"`
}

type Report struct {
	Semana         Period             `json:"semana"`
	SemanaAnterior Period             `json:"semana_anterior"`
	Treinos        map[string]int     `json:"treinos"`
	Alunos         []StudentWeek      `json:"alunos"`
	Melhoraram     []StudentWeek      `json:"melhoraram"`
	Cairam         []StudentWeek      `json:"cairam"`
	NovosAlertas   []insights.Insight `json:"novos_alertas"`
	Acoes          []Action           `json:"acoes"`
	Texto          string             `json:"texto"`
	Fonte          string             `json:"fonte"`
	Erro           string             `json:"erro,omitempty"`
}

func weekStart(t time.Time) time.Time {
	t = t.In(clock.Loc)
	wd := (int(t.Weekday()) + 6) % 7
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, clock.Loc).AddDate(0, 0, -wd)
}

func (s *Service) build(trainerID int64) (*Report, error) {
	now := s.now()
	thisStart := weekStart(now)
	lastStart := thisStart.AddDate(0, 0, -7)
	nextStart := thisStart.AddDate(0, 0, 7)
	// Semana em andamento: a semana passada é cortada no mesmo ponto (mesmo dia e hora).
	lastCut := lastStart.Add(now.Sub(thisStart))
	if now.In(clock.Loc).Weekday() == time.Sunday {
		lastCut = thisStart // domingo: semana completa, compara com a semana passada inteira
	}
	facts, err := s.ins.LoadFacts("WHERE trainer_id = ? ORDER BY lower(name)", trainerID)
	if err != nil {
		return nil, err
	}
	rep := &Report{
		Semana:         Period{thisStart.Format("2006-01-02"), now.In(clock.Loc).Format("2006-01-02")},
		SemanaAnterior: Period{lastStart.Format("2006-01-02"), lastCut.Add(-time.Second).In(clock.Loc).Format("2006-01-02")},
		Alunos:         []StudentWeek{}, Melhoraram: []StudentWeek{}, Cairam: []StudentWeek{},
		NovosAlertas: []insights.Insight{}, Acoes: []Action{}, Fonte: "regras",
	}
	totalThis, totalLast := 0, 0
	type cand struct {
		score int
		a     Action
	}
	var cands []cand
	workouts, err := s.loadWorkouts(trainerID)
	if err != nil {
		return nil, err
	}
	for _, f := range facts {
		tw, lw := 0, 0
		for _, t := range workouts[f.ID] {
			switch {
			case !t.Before(thisStart) && t.Before(nextStart):
				tw++
			case !t.Before(lastStart) && t.Before(lastCut):
				lw++
			}
		}
		totalThis += tw
		totalLast += lw
		sum := insights.ComputeSummary(f, now)
		sw := StudentWeek{ID: f.ID, Name: f.Name, ThisWeek: tw, LastWeek: lw, Trend: "estavel", Status: sum.Status}
		if tw > lw {
			sw.Trend = "melhorou"
		} else if tw < lw {
			sw.Trend = "caiu"
		}
		rep.Alunos = append(rep.Alunos, sw)
		if sw.Trend == "melhorou" {
			rep.Melhoraram = append(rep.Melhoraram, sw)
		} else if sw.Trend == "caiu" {
			rep.Cairam = append(rep.Cairam, sw)
		}

		// Alertas novos: warn/bad agora que não existiam no fim da semana passada.
		prev := f.Until(thisStart)
		before := map[string]bool{}
		for _, in := range insights.ComputeInsights(prev, thisStart.Add(-time.Second)) {
			if in.Severity != "good" {
				before[in.Kind] = true
			}
		}
		cur := insights.ComputeInsights(f, now)
		for _, in := range cur {
			if in.Severity != "good" && !before[in.Kind] {
				in.Alvo = in.Destino()
				rep.NovosAlertas = append(rep.NovosAlertas, in)
			}
		}
		// Ações candidatas
		first := strings.Fields(f.Name + " x")[0]
		for _, in := range cur {
			score := 0
			text := ""
			switch in.Kind {
			case "stopped":
				score, text = 100, fmt.Sprintf("Chamar %s: %s. Entender o motivo e combinar a volta.", first, strings.ToLower(in.Title))
			case "never_logged":
				score, text = 90, fmt.Sprintf("Reenviar o convite para %s, que ainda não entrou no app.", first)
			case "drop_after_load":
				score, text = 80, fmt.Sprintf("Conversar com %s: ele treina menos depois que a carga sobe. Subir mais devagar.", first)
			case "anamnese_flag":
				score, text = 70, fmt.Sprintf("Revisar a anamnese de %s (%s) e ajustar a ficha se precisar.", first, strings.ToLower(in.Title))
			case "adherence":
				if in.Severity == "warn" {
					score, text = 60, fmt.Sprintf("Combinar com %s uma meta de treinos realista: %s.", first, strings.ToLower(in.Title))
				}
			case "frequency":
				if in.Severity == "warn" {
					score, text = 50, fmt.Sprintf("Ver com %s o que está atrapalhando a frequência (%s).", first, strings.ToLower(in.Title))
				}
			}
			if score > 0 {
				if sw.Trend == "caiu" {
					score += 5
				}
				cands = append(cands, cand{score, Action{Alvo: in.Destino(), StudentID: f.ID, StudentName: f.Name, Texto: text}})
			}
		}
	}
	rep.Treinos = map[string]int{"esta_semana": totalThis, "semana_passada": totalLast, "variacao": totalThis - totalLast}
	sort.SliceStable(cands, func(i, j int) bool { return cands[i].score > cands[j].score })
	seen := map[int64]bool{}
	for _, c := range cands {
		if len(rep.Acoes) == 3 {
			break
		}
		if seen[c.a.StudentID] {
			continue // uma ação por aluno
		}
		seen[c.a.StudentID] = true
		c.a.Prioridade = len(rep.Acoes) + 1
		rep.Acoes = append(rep.Acoes, c.a)
	}
	rep.Texto = rulesText(rep)
	return rep, nil
}

func rulesText(r *Report) string {
	var b strings.Builder
	diff := r.Treinos["variacao"]
	switch {
	case diff > 0:
		fmt.Fprintf(&b, "Esta semana foram %d treinos, %d a mais que na semana passada (%d). ", r.Treinos["esta_semana"], diff, r.Treinos["semana_passada"])
	case diff < 0:
		fmt.Fprintf(&b, "Esta semana foram %d treinos, %d a menos que na semana passada (%d). ", r.Treinos["esta_semana"], -diff, r.Treinos["semana_passada"])
	default:
		fmt.Fprintf(&b, "Esta semana foram %d treinos, igual à semana passada. ", r.Treinos["esta_semana"])
	}
	names := func(l []StudentWeek) string {
		var n []string
		for _, s := range l {
			n = append(n, strings.Fields(s.Name)[0])
		}
		return strings.Join(n, ", ")
	}
	if len(r.Melhoraram) > 0 {
		fmt.Fprintf(&b, "Melhoraram: %s. ", names(r.Melhoraram))
	}
	if len(r.Cairam) > 0 {
		fmt.Fprintf(&b, "Caíram: %s. ", names(r.Cairam))
	}
	if len(r.NovosAlertas) > 0 {
		fmt.Fprintf(&b, "%d alerta(s) novo(s). ", len(r.NovosAlertas))
	}
	if len(r.Acoes) > 0 {
		b.WriteString("Prioridades: ")
		for i, a := range r.Acoes {
			fmt.Fprintf(&b, "%d) %s ", i+1, a.Texto)
		}
	}
	return strings.TrimSpace(b.String())
}

// promptData é o relatório sem o que muda a cada chamada (hora em que o alerta foi calculado),
// para o mesmo relatório gerar o mesmo prompt e a resposta da IA sair do cache.
func promptData(rep *Report) Report {
	c := *rep
	c.NovosAlertas = append([]insights.Insight(nil), rep.NovosAlertas...)
	for i := range c.NovosAlertas {
		c.NovosAlertas[i].At = ""
	}
	return c
}

// Weekly atende GET /api/v1/relatorio-semanal[?ia=1].
func (s *Service) Weekly(w http.ResponseWriter, r *http.Request) {
	rep, err := s.build(auth.TrainerID(r))
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	if r.URL.Query().Get("ia") == "1" {
		b, _ := json.Marshal(promptData(rep))
		prompt := "Você é assistente de um personal trainer brasileiro. Com base neste relatório semanal em JSON, escreva em português do Brasil um resumo de até 6 linhas: como foi a semana comparada com a anterior, quem melhorou ou caiu, alertas novos e as 3 ações prioritárias. Sem markdown, sem inventar dados. Não use ferramentas, só responda.\n\n" + string(b)
		// 25 s no máximo: depois disso a tela fica com o texto das regras.
		if txt, err := ai.Run(r.Context(), prompt, 25*time.Second); err == nil {
			rep.Texto, rep.Fonte = txt, "deepseek"
		} else {
			rep.Erro = err.Error()
		}
	}
	httpx.WriteJSON(w, 200, rep)
}
