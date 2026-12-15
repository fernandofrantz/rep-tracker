package sessions

import (
	"testing"
	"time"
)

func TestResumoIgnoraSessaoSubstituidaEVazia(t *testing.T) {
	now := time.Date(2026, 12, 15, 20, 0, 0, 0, time.UTC)
	at := func(h int) string { return now.Add(time.Duration(h) * time.Hour).Format(time.RFC3339) }
	dur := func(m int) *int { return &m }
	list := []Session{
		{Tipo: Musculacao, StartedAt: at(-3), DurationMin: dur(40), Motivo: MotivoManual, ExercisesDone: []byte(`[{"name":"Supino"}]`)},
		{Tipo: Musculacao, StartedAt: at(-4), DurationMin: dur(0), Motivo: MotivoNovaSessao, AutoEncerrada: true},
		{Tipo: Musculacao, StartedAt: at(-5), DurationMin: dur(130), Motivo: MotivoInatividade, AutoEncerrada: true},
		{Tipo: Musculacao, StartedAt: at(-6), DurationMin: dur(50), Motivo: MotivoInatividade, AutoEncerrada: true, ExercisesDone: []byte(`[{"name":"Remada"}]`)},
		{Tipo: Cardio, StartedAt: at(-7), DurationMin: dur(30), Motivo: MotivoInatividade, AutoEncerrada: true},
	}
	weeks, tot := Summarize(list, now, 2)
	if tot.MusculacaoSessoes != 2 || tot.MusculacaoMin != 90 {
		t.Errorf("musculação: %d sessões, %d min; esperava 2 e 90", tot.MusculacaoSessoes, tot.MusculacaoMin)
	}
	if tot.CardioSessoes != 1 || tot.CardioMin != 30 {
		t.Errorf("cardio: %d sessões, %d min; esperava 1 e 30", tot.CardioSessoes, tot.CardioMin)
	}
	auto := 0
	for _, w := range weeks {
		auto += w.AutoEncerradas
	}
	if auto != 2 {
		t.Errorf("auto encerradas = %d, esperava 2", auto)
	}
}
