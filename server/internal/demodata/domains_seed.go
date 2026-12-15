package demodata

// Seed dos domínios novos para a conta demo: pesagens de 8 semanas, check-ins,
// sessões de cardio e musculação (uma encerrada sozinha) e notificações não
// lidas. Usa os próprios serviços dos domínios com um relógio de mentira, então
// os textos e cálculos são os mesmos da API.

import (
	"context"
	"time"

	"rep-tracker/server/internal/bodymetrics"
	"rep-tracker/server/internal/checkin"
	"rep-tracker/server/internal/notify"
	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/sessions"
)

type fakeClock struct{ t time.Time }

func (c *fakeClock) now() time.Time { return c.t }

type nopWorkout struct{}

// Os treinos da demo já estão na linha do tempo (seedDemoEvents); a sessão não duplica o heatmap.
func (nopWorkout) LogWorkout(context.Context, int64, time.Time, map[string]any) error { return nil }

func (s *Service) seedDomains(trainerID int64) error {
	ctx := context.Background()
	clk := &fakeClock{}
	ntf, err := notify.New(ctx, notify.Deps{DB: s.db, Now: clk.now, DataDir: kit.DataDir(ctx, s.db), Pusher: notify.NopPusher{}})
	if err != nil {
		return err
	}
	ev := kit.SQLActivity{DB: s.db}
	bm, err := bodymetrics.New(ctx, bodymetrics.Deps{DB: s.db, Notifier: ntf, Activity: ev, Anamnese: bodymetrics.SQLAnamnese{DB: s.db}, Now: clk.now})
	if err != nil {
		return err
	}
	ck, err := checkin.New(ctx, checkin.Deps{DB: s.db, Notifier: ntf, Activity: ev, Now: clk.now})
	if err != nil {
		return err
	}
	ss, err := sessions.New(ctx, sessions.Deps{DB: s.db, Workout: nopWorkout{}, Now: clk.now})
	if err != nil {
		return err
	}
	st := func(name string) (kit.Student, error) {
		k := kit.Student{TrainerID: trainerID, Name: name}
		err := s.db.QueryRow("SELECT id FROM students WHERE trainer_id = ? AND name = ?", trainerID, name).Scan(&k.ID)
		return k, err
	}
	now := s.now().In(kit.Loc())
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, kit.Loc())
	at := func(daysAgo, hour, min int) time.Time {
		return today.AddDate(0, 0, -daysAgo).Add(time.Duration(hour)*time.Hour + time.Duration(min)*time.Minute)
	}
	f := func(v float64) *float64 { return &v }

	// Pesagens semanais (8 semanas), da mais antiga para a mais nova.
	weights := []struct {
		name   string
		kg     []float64
		height float64
		hour   int
	}{
		{"Maria Souza", []float64{78.2, 77.6, 77.1, 76.9, 76.0, 75.4, 75.1, 74.5}, 164, 7},
		{"Pedro Silva", []float64{74.0, 74.3, 74.9, 75.0, 75.6, 75.9, 76.4, 76.8}, 178, 6},
		{"Lucas Santos", []float64{82.0, 82.4, 81.9, 82.6, 83.1, 82.8, 83.4, 83.0}, 181, 8},
	}
	for _, w := range weights {
		k, err := st(w.name)
		if err != nil {
			return err
		}
		for i, kg := range w.kg {
			clk.t = at(7*(len(w.kg)-1-i)+1, w.hour, 12)
			in := bodymetrics.Input{WeightKg: kg}
			if i == 0 {
				in.HeightCm = f(w.height)
			}
			if i == len(w.kg)-1 && w.name == "Maria Souza" {
				in.WaistCm, in.Nota = f(79), "Calça entrou de novo!"
			}
			if _, err := bm.Log(ctx, k, in); err != nil {
				return err
			}
		}
	}

	// Sessões das últimas 4 semanas: musculação + cardio; uma esquecida aberta.
	type sess struct {
		name          string
		daysAgo, h, m int
		tipo          sessions.Tipo
		dur           time.Duration
		day, modality string
		km            float64
	}
	var list []sess
	for wk := 0; wk < 4; wk++ {
		b := wk * 7
		list = append(list,
			sess{"Pedro Silva", b + 1, 7, 0, sessions.Musculacao, 62 * time.Minute, "A - Peito e tríceps", "", 0},
			sess{"Pedro Silva", b + 2, 7, 5, sessions.Musculacao, 58 * time.Minute, "B - Pernas", "", 0},
			sess{"Pedro Silva", b + 3, 18, 30, sessions.Cardio, 25 * time.Minute, "", "Bike", 9.5},
			sess{"Maria Souza", b + 1, 18, 0, sessions.Musculacao, 50 * time.Minute, "A - Peito e tríceps", "", 0},
			sess{"Maria Souza", b + 2, 7, 0, sessions.Cardio, 40 * time.Minute, "", "Corrida", 5.2},
			sess{"Maria Souza", b + 4, 7, 0, sessions.Cardio, 35 * time.Minute, "", "Esteira", 4.1},
			sess{"Maria Souza", b + 5, 18, 10, sessions.Musculacao, 47 * time.Minute, "B - Pernas", "", 0},
			sess{"Lucas Santos", b + 2, 19, 0, sessions.Musculacao, 55 * time.Minute, "A - Peito e tríceps", "", 0},
		)
	}
	for _, x := range list {
		k, err := st(x.name)
		if err != nil {
			return err
		}
		clk.t = at(x.daysAgo, x.h, x.m)
		o, _, err := ss.Start(ctx, k, sessions.StartInput{Day: x.day, Tipo: x.tipo})
		if err != nil {
			return err
		}
		clk.t = clk.t.Add(x.dur - 5*time.Minute)
		if _, err := ss.Ping(ctx, k, o.ID); err != nil {
			return err
		}
		clk.t = clk.t.Add(5 * time.Minute)
		in := sessions.FinishInput{Modality: x.modality}
		if x.km > 0 {
			in.DistanceKm = f(x.km)
		}
		if _, err := ss.Finish(ctx, k, o.ID, in); err != nil {
			return err
		}
	}
	// Lucas abriu o treino anteontem e esqueceu o app aberto: o zelador fecha
	// em última atividade + 10 min (o MFit mostraria ~2.900 minutos).
	lucas, err := st("Lucas Santos")
	if err != nil {
		return err
	}
	clk.t = at(2, 19, 20)
	o, _, err := ss.Start(ctx, lucas, sessions.StartInput{Day: "B - Pernas", Tipo: sessions.Musculacao})
	if err != nil {
		return err
	}
	clk.t = clk.t.Add(35 * time.Minute)
	if _, err := ss.Ping(ctx, lucas, o.ID); err != nil {
		return err
	}
	clk.t = now
	if _, err := ss.CloseStale(ctx, lucas.ID); err != nil {
		return err
	}

	// Check-ins.
	cks := []struct {
		name       string
		daysAgo, h int
		in         checkin.Input
	}{
		{"Maria Souza", 6, 8, checkin.Input{Humor: 5, Energia: ip(5), Nota: "Bati 3 kg a menos, tô feliz demais"}},
		{"Pedro Silva", 3, 7, checkin.Input{Humor: 4, Energia: ip(4), Nota: "Dormi pouco mas treinei bem"}},
		{"Lucas Santos", 1, 21, checkin.Input{Humor: 2, Energia: ip(2), Nota: "semana puxada no trampo, treinei menos"}},
		{"Juliana Rocha", 0, 9, checkin.Input{Humor: 3, Energia: ip(3), Dor: true, Nota: "Joelho direito incomodando no agachamento"}},
	}
	for _, c := range cks {
		k, err := st(c.name)
		if err != nil {
			return err
		}
		clk.t = at(c.daysAgo, c.h, 0)
		if _, err := ck.Send(ctx, k, c.in); err != nil {
			return err
		}
	}

	// Avisos com mais de 2 dias já foram vistos; os recentes ficam não lidos.
	_, err = s.db.Exec("UPDATE notifications SET read_at = created_at WHERE trainer_id = ? AND created_at < ?", trainerID, kit.TS(now.Add(-48*time.Hour)))
	return err
}

func ip(v int) *int { return &v }
