package app

// Liga os domínios novos, que expõem Register(ctx, mux, deps).
// Nesta branch (personal-view-postgres) só o notify está commitado; bodymetrics, checkin e sessions
// ainda estavam sem commit em personal-view quando a branch saiu. No merge, fica a versão de personal-view
// deste arquivo (ver HANDOFF no CLAUDE.md).

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"rep-tracker/server/internal/kit"
	"rep-tracker/server/internal/notify"
)

// registerDomains registra os domínios novos. Um domínio que falha ao iniciar é logado e não derruba o servidor.
func (a *App) registerDomains(mux *http.ServeMux) {
	ctx := context.Background()
	auth := kit.TokenAuth{DB: a.DB}
	if _, err := notify.Register(ctx, mux, notify.Deps{DB: a.DB, Auth: auth, Now: time.Now, DataDir: "data"}); err != nil {
		slog.Error("notify não iniciou", "err", err)
	}
}
