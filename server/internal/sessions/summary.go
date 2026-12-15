package sessions

import (
	"time"

	"rep-tracker/server/internal/platform/kit"
)

// Week é o total de uma semana (segunda a domingo, fuso de São Paulo).
type Week struct {
	Semana            string  `json:"semana"` // segunda-feira, AAAA-MM-DD
	CardioMin         int     `json:"cardio_min"`
	MusculacaoMin     int     `json:"musculacao_min"`
	CardioSessoes     int     `json:"cardio_sessoes"`
	MusculacaoSessoes int     `json:"musculacao_sessoes"`
	DistanciaKm       float64 `json:"distancia_km"`
	AutoEncerradas    int     `json:"auto_encerradas"`
}

// Totals soma o período.
type Totals struct {
	CardioMin         int     `json:"cardio_min"`
	MusculacaoMin     int     `json:"musculacao_min"`
	CardioSessoes     int     `json:"cardio_sessoes"`
	MusculacaoSessoes int     `json:"musculacao_sessoes"`
	DistanciaKm       float64 `json:"distancia_km"`
	CardioPct         int     `json:"cardio_pct"` // % do tempo em cardio
}

// WeekStart devolve a segunda-feira 00:00 (São Paulo) da semana de t.
func WeekStart(t time.Time) time.Time {
	t = t.In(kit.Loc())
	d := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, kit.Loc())
	off := (int(d.Weekday()) + 6) % 7 // segunda = 0
	return d.AddDate(0, 0, -off)
}

// countsInSummary aplica ao resumo semanal a mesma regra da linha do tempo:
// não contam a sessão substituída quando o aluno começou outra (nova_sessao)
// nem a musculação encerrada sozinha sem nenhum exercício registrado.
func countsInSummary(s Session) bool {
	if s.Motivo == MotivoNovaSessao {
		return false
	}
	return !(s.Tipo == Musculacao && s.AutoEncerrada && !hasExercises(s.ExercisesDone))
}

// minutes de uma sessão encerrada: cardio usa os minutos informados se houver.
func minutes(s Session) int {
	if s.Tipo == Cardio && s.Minutes != nil {
		return *s.Minutes
	}
	if s.DurationMin != nil {
		return *s.DurationMin
	}
	return 0
}

// Summarize agrupa por semana as últimas n semanas até now (pura).
func Summarize(list []Session, now time.Time, n int) ([]Week, Totals) {
	first := WeekStart(now).AddDate(0, 0, -7*(n-1))
	weeks := make([]Week, n)
	for i := range weeks {
		weeks[i].Semana = first.AddDate(0, 0, 7*i).Format("2006-01-02")
	}
	var tot Totals
	for _, s := range list {
		t, err := time.Parse(time.RFC3339, s.StartedAt)
		if err != nil || t.Before(first) {
			continue
		}
		i := int(WeekStart(t).Sub(first).Hours()+12) / (24 * 7)
		if i < 0 || i >= n {
			continue
		}
		if !countsInSummary(s) {
			continue // substituída por outra sessão ou esquecida sem nada registrado
		}
		w, m := &weeks[i], minutes(s)
		if s.AutoEncerrada {
			w.AutoEncerradas++
		}
		if s.Tipo == Cardio {
			w.CardioMin += m
			w.CardioSessoes++
			tot.CardioMin += m
			tot.CardioSessoes++
			if s.DistanceKm != nil {
				w.DistanciaKm = kit.Round(w.DistanciaKm+*s.DistanceKm, 1)
				tot.DistanciaKm = kit.Round(tot.DistanciaKm+*s.DistanceKm, 1)
			}
			continue
		}
		w.MusculacaoMin += m
		w.MusculacaoSessoes++
		tot.MusculacaoMin += m
		tot.MusculacaoSessoes++
	}
	if all := tot.CardioMin + tot.MusculacaoMin; all > 0 {
		tot.CardioPct = int(kit.Round(float64(tot.CardioMin)*100/float64(all), 0))
	}
	return weeks, tot
}
