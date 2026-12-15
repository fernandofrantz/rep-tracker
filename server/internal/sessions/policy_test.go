package sessions

import (
	"math/rand/v2"
	"testing"
	"time"
)

func TestAutoClose(t *testing.T) {
	p := DefaultPolicy()
	t0 := time.Date(2026, 12, 15, 18, 0, 0, 0, time.UTC)
	m := func(n int) time.Time { return t0.Add(time.Duration(n) * time.Minute) }
	cases := []struct {
		name      string
		last, now time.Time
		ok        bool
		end       time.Time
		motivo    string
	}{
		{"treinando ainda", m(50), m(60), false, time.Time{}, ""},
		{"1h59 parado não fecha", m(30), m(149), false, time.Time{}, ""},
		{"2h parado fecha na última atividade +10", m(30), m(150), true, m(40), MotivoInatividade},
		{"esqueceu aberto 1 semana (bug do MFit)", m(45), m(7 * 24 * 60), true, m(55), MotivoInatividade},
		{"ativo até 2h50, esquecido depois", m(170), m(7 * 24 * 60), true, m(180), MotivoLimite},
		{"ativo mas bateu 3h", m(175), m(180), true, m(180), MotivoLimite},
		{"nunca mexeu", m(0), m(121), true, m(10), MotivoInatividade},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			end, motivo, ok := p.AutoClose(t0, c.last, c.now)
			if ok != c.ok || !end.Equal(c.end) || motivo != c.motivo {
				t.Fatalf("AutoClose = %v %q %v, quero %v %q %v", end.Sub(t0), motivo, ok, c.end.Sub(t0), c.motivo, c.ok)
			}
		})
	}
}

// Propriedade: para qualquer início, última atividade e agora, uma sessão
// encerrada nunca dura mais que o teto, nunca termina depois da última
// atividade + 10 min, nem antes do início; e só fica aberta se ainda está
// dentro dos limites.
func TestAutoCloseProperty(t *testing.T) {
	p := DefaultPolicy()
	rng := rand.New(rand.NewPCG(1, 2))
	t0 := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for i := 0; i < 20000; i++ {
		started := t0.Add(time.Duration(rng.Int64N(int64(365 * 24 * time.Hour))))
		last := started.Add(time.Duration(rng.Int64N(int64(6 * time.Hour))))
		now := last.Add(time.Duration(rng.Int64N(int64(30 * 24 * time.Hour))))
		end, _, ok := p.AutoClose(started, last, now)
		if !ok {
			if now.Sub(started) >= p.HardCap || now.Sub(last) >= p.Idle {
				t.Fatalf("deveria fechar: início %v última %v agora %v", started, last, now)
			}
			continue
		}
		if d := end.Sub(started); d > p.HardCap || d < 0 {
			t.Fatalf("duração %v fora de [0, %v]", d, p.HardCap)
		}
		if end.After(last.Add(p.Grace)) || end.After(now) {
			t.Fatalf("fim %v depois de última+10min %v ou agora %v", end, last.Add(p.Grace), now)
		}
		fe, _, auto := p.Finish(started, last, now)
		if !auto || !fe.Equal(end) {
			t.Fatalf("Finish deveria seguir o fim automático")
		}
	}
}
