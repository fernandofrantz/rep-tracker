// Comando rep-server: sobe a API da visão do personal e serve o site estático.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"rep-tracker/server/internal/app"
	"rep-tracker/server/internal/platform/config"
	"rep-tracker/server/internal/platform/db"
)

func main() {
	cfg, err := config.Load(os.Args[1:])
	if err != nil {
		slog.Error("config", "err", err)
		os.Exit(2)
	}
	lvl := slog.LevelInfo
	_ = lvl.UnmarshalText([]byte(cfg.LogLevel))
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: lvl})))

	opts := cfg.DB()
	if opts.Driver == db.SQLite {
		if err := os.MkdirAll(filepath.Dir(cfg.DBPath), 0o755); err != nil {
			slog.Error("criar pasta do banco", "err", err)
			os.Exit(1)
		}
	}
	if cfg.MigrateOnly {
		d, err := db.OpenWith(context.Background(), opts)
		if err != nil {
			slog.Error("migrações falharam", "err", err, "driver", opts.Driver)
			os.Exit(1)
		}
		d.Close()
		slog.Info("migrações aplicadas", "driver", opts.Driver)
		return
	}
	a, err := app.Open(context.Background(), opts, cfg.Root)
	if err != nil {
		slog.Error("abrir banco", "err", err, "driver", opts.Driver)
		os.Exit(1)
	}
	defer a.Close()
	a.DevRoutes = cfg.DevRoutes
	a.ClientIPHeader = cfg.ClientIPHeader
	if cfg.DevRoutes {
		slog.Warn("rotas /api/v1/dev/* ligadas (REP_DEV_ROUTES): não use em produção")
	}
	if cfg.SeedDemo {
		if err := a.Demo.SeedDemo(); err != nil {
			slog.Error("seed-demo falhou", "err", err)
		} else {
			slog.Info("seed-demo: treinador demo@personal.com / segredo1 recriado com alunos de exemplo")
		}
	}

	srv := &http.Server{Addr: cfg.Addr, Handler: a.Handler(), ReadHeaderTimeout: 10 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	go func() {
		slog.Info("rep-tracker server ouvindo", "addr", cfg.Addr, "root", cfg.Root, "db_driver", opts.Driver)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("servidor parou", "err", err)
			os.Exit(1)
		}
	}()
	<-ctx.Done()
	slog.Info("desligando (SIGTERM/SIGINT)")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		slog.Error("shutdown", "err", err)
	}
}
