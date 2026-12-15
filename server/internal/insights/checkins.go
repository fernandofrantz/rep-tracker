package insights

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"
)

// Checkin é o que os insights precisam saber de um check-in do aluno.
type Checkin struct {
	At    time.Time
	Humor int // 1-5
	Dor   bool
	Nota  string
}

// CheckinSource entrega os check-ins de vários alunos desde um instante,
// do mais novo para o mais antigo por aluno. Declarada aqui; quem implementa
// (checkin, um serviço remoto, um fake em teste) é escolha da raiz (app).
type CheckinSource interface {
	Checkins(ctx context.Context, studentIDs []int64, since time.Time) (map[int64][]Checkin, error)
}

// JanelaCheckins: só check-ins dos últimos 7 dias viram insight.
const JanelaCheckins = 7 * 24 * time.Hour

// SetCheckins liga a fonte. Sem ela, os insights seguem como antes.
func (s *Service) SetCheckins(src CheckinSource) { s.checkins = src }

// checkinInsights gera humor_baixo e dor_relatada (pura).
// humor_baixo: último check-in com humor 1 é bad; humor 2, ou média <= 2,5 em 2+ check-ins, é warn.
// dor_relatada: bad se o último check-in com dor tem humor <= 2, senão warn.
func checkinInsights(f *StudentFacts, cs []Checkin, now time.Time) []Insight {
	var recent []Checkin
	for _, c := range cs {
		if !c.At.Before(now.Add(-JanelaCheckins)) && !c.At.After(now) {
			recent = append(recent, c)
		}
	}
	if len(recent) == 0 {
		return nil
	}
	sort.Slice(recent, func(i, j int) bool { return recent[i].At.After(recent[j].At) })
	var out []Insight
	add := func(kind, sev, title, detail string, at time.Time) {
		out = append(out, Insight{StudentID: f.ID, StudentName: f.Name, Kind: kind, Severity: sev, Title: title, Detail: detail, At: fmtOut(at)})
	}
	first := strings.Fields(f.Name + " x")[0]

	var lows []Checkin
	sum := 0
	for _, c := range recent {
		if c.Humor <= 2 {
			lows = append(lows, c)
		}
		sum += c.Humor
	}
	last := recent[0]
	switch {
	case last.Humor == 1:
		add("humor_baixo", "bad", first+" marcou humor "+fmt.Sprint(last.Humor)+"/5 no último check-in", detailNota(last.Nota, "Vale mandar mensagem para saber como está."), last.At)
	case last.Humor == 2 || len(lows) >= 2:
		at, title := last.At, first+" marcou humor "+fmt.Sprint(last.Humor)+"/5 no último check-in"
		if last.Humor > 2 {
			at, title = lows[0].At, fmt.Sprintf("%s marcou humor baixo em %d check-ins nos últimos 7 dias", first, len(lows))
		}
		add("humor_baixo", "warn", title, detailNota(lows[0].Nota, "Confira se o treino ou a rotina está pesando."), at)
	}

	for _, c := range recent {
		if c.Dor {
			sev := "warn"
			if c.Humor <= 2 {
				sev = "bad"
			}
			add("dor_relatada", sev, first+" relatou dor no check-in", detailNota(c.Nota, "Pergunte onde dói e ajuste a ficha se precisar."), c.At)
			break
		}
	}
	return out
}

func detailNota(nota, fallback string) string {
	if nota = strings.TrimSpace(nota); nota != "" {
		return "“" + nota + "”"
	}
	return fallback
}

// withCheckins junta os insights de check-in do aluno e reordena.
func (s *Service) withCheckins(list []*StudentFacts, per map[int64][]Insight) {
	if s.checkins == nil || len(list) == 0 {
		return
	}
	ids := make([]int64, len(list))
	for i, f := range list {
		ids[i] = f.ID
	}
	now := s.now()
	got, err := s.checkins.Checkins(context.Background(), ids, now.Add(-JanelaCheckins))
	if err != nil {
		return // check-in indisponível não derruba os insights
	}
	for _, f := range list {
		per[f.ID] = append(per[f.ID], checkinInsights(f, got[f.ID], now)...)
		sortInsights(per[f.ID])
	}
}
