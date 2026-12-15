package app

// Liga os domínios novos (notify, bodymetrics, checkin, sessions), que expõem Register(ctx, mux, deps).

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"rep-tracker/server/internal/bodymetrics"
	"rep-tracker/server/internal/checkin"
	"rep-tracker/server/internal/kit"
	"rep-tracker/server/internal/notify"
	"rep-tracker/server/internal/sessions"
)

// workoutLogger grava o treino concluído de uma sessão na linha do tempo.
type workoutLogger struct{ db kit.DB }

func (w workoutLogger) LogWorkout(ctx context.Context, studentID int64, at time.Time, detail map[string]any) error {
	return kit.SQLActivity{DB: w.db}.Record(ctx, studentID, "workout", at, detail)
}

// registerDomains registra os domínios novos. Um domínio que falha ao iniciar é logado e não derruba o servidor.
func (a *App) registerDomains(mux *http.ServeMux) {
	ctx := context.Background()
	auth := kit.TokenAuth{DB: a.DB}
	now := time.Now
	var notifier kit.Notifier
	if n, err := notify.Register(ctx, mux, notify.Deps{DB: a.DB, Auth: auth, Now: now, DataDir: "data"}); err != nil {
		slog.Error("notify não iniciou", "err", err)
	} else {
		notifier = n
	}
	if _, err := bodymetrics.Register(ctx, mux, bodymetrics.Deps{DB: a.DB, Auth: auth, Notifier: notifier, Activity: kit.SQLActivity{DB: a.DB}, Anamnese: bodymetrics.SQLAnamnese{DB: a.DB}, Now: now}); err != nil {
		slog.Error("bodymetrics não iniciou", "err", err)
	}
	if _, err := checkin.Register(ctx, mux, checkin.Deps{DB: a.DB, Auth: auth, Notifier: notifier, Activity: kit.SQLActivity{DB: a.DB}, Now: now}); err != nil {
		slog.Error("checkin não iniciou", "err", err)
	}
	if _, err := sessions.Register(ctx, mux, sessions.Deps{DB: a.DB, Auth: auth, Workout: workoutLogger{a.DB}, Now: now}); err != nil {
		slog.Error("sessions não iniciou", "err", err)
	}
}
