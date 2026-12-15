package app

// Liga os domínios autocontidos (notify, bodymetrics, checkin, sessions). Cada
// um expõe Register(ctx, mux, deps) com Deps feito de interfaces de kit; nenhum
// importa outro. Daqui sai o grafo: app -> domínio -> kit.

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"rep-tracker/server/internal/activity"
	"rep-tracker/server/internal/bodymetrics"
	"rep-tracker/server/internal/checkin"
	"rep-tracker/server/internal/insights"
	"rep-tracker/server/internal/notify"
	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/sessions"
	"rep-tracker/server/internal/templates"
)

// workoutLogger reaproveita a mesma gravação de POST /student/workout
// (activity.AddEventDetail, kind "workout"), então heatmap e insights contam a sessão.
type workoutLogger struct{ ac *activity.Service }

func (w workoutLogger) LogWorkout(_ context.Context, studentID int64, at time.Time, detail map[string]any) error {
	return w.ac.AddEventDetail(studentID, "workout", at, detail)
}

// registerDomains registra os domínios novos. Um domínio que falha ao iniciar é logado e não derruba o servidor.
// VideoNotifier é quem precisa avisar o treinador ao vivo (pedido de vídeo em exercises).
type VideoNotifier interface{ SetNotifier(kit.Notifier) }

// checkinSource adapta checkin.Service para insights.CheckinSource (sem import entre os domínios).
type checkinSource struct{ ck *checkin.Service }

func (c checkinSource) Checkins(ctx context.Context, ids []int64, since time.Time) (map[int64][]insights.Checkin, error) {
	got, err := c.ck.Since(ctx, ids, since)
	if err != nil {
		return nil, err
	}
	out := make(map[int64][]insights.Checkin, len(got))
	for id, rs := range got {
		for _, r := range rs {
			out[id] = append(out[id], insights.Checkin{At: r.At, Humor: r.Humor, Dor: r.Dor, Nota: r.Nota})
		}
	}
	return out, nil
}

func (a *App) registerDomains(mux *http.ServeMux, videos VideoNotifier, in *insights.Service) {
	ctx := context.Background()
	auth := kit.TokenAuth{DB: a.DB}
	now := time.Now
	events := kit.SQLActivity{DB: a.DB}
	var notifier kit.Notifier = kit.NopNotifier{}
	if n, err := notify.Register(ctx, mux, notify.Deps{DB: a.DB, Auth: auth, Now: now, DataDir: kit.DataDir(ctx, a.DB)}); err != nil {
		slog.Error("notify não iniciou", "err", err)
	} else {
		notifier = n
	}
	videos.SetNotifier(notifier) // pedido de vídeo vai pela caixa, SSE e push
	if _, err := bodymetrics.Register(ctx, mux, bodymetrics.Deps{DB: a.DB, Auth: auth, Notifier: notifier, Activity: events, Anamnese: bodymetrics.SQLAnamnese{DB: a.DB}, Now: now}); err != nil {
		slog.Error("bodymetrics não iniciou", "err", err)
	}
	if ck, err := checkin.Register(ctx, mux, checkin.Deps{DB: a.DB, Auth: auth, Notifier: notifier, Activity: events, Now: now}); err != nil {
		slog.Error("checkin não iniciou", "err", err)
	} else {
		a.WireCheckinInsights(in, ck) // humor baixo e dor relatada viram insights
	}
	if _, err := templates.Register(ctx, mux, templates.Deps{DB: a.DB, Auth: auth, Now: now}); err != nil {
		slog.Error("templates não iniciou", "err", err)
	}
	if s, err := sessions.Register(ctx, mux, sessions.Deps{DB: a.DB, Auth: auth, Workout: workoutLogger{activity.New(a.DB, now, nil)}, Now: now}); err != nil {
		slog.Error("sessions não iniciou", "err", err)
	} else {
		go s.Run(ctx, time.Minute) // zelador: fecha treino esquecido mesmo sem ninguém abrir o app
	}
}

// WireCheckinInsights liga os check-ins aos insights.
func (a *App) WireCheckinInsights(in *insights.Service, ck *checkin.Service) {
	if in != nil && ck != nil {
		in.SetCheckins(checkinSource{ck})
	}
}
