// Package config lê a configuração de flags e variáveis de ambiente (a flag ganha da env).
package config

import (
	"flag"
	"fmt"
	"os"
	"strconv"

	"rep-tracker/server/internal/platform/db"
)

type Config struct {
	Addr        string // endereço HTTP
	DBDriver    string // postgres ou sqlite
	DatabaseURL string // URL do Postgres (postgres://user:pass@host:5432/db?sslmode=disable)
	DBPath      string // arquivo SQLite (quando DBDriver = sqlite)
	DBMaxConns  int    // tamanho do pool no Postgres
	Root        string // pasta servida como site estático
	SeedDemo    bool   // recria o treinador de demonstração ao subir
	MigrateOnly bool   // aplica as migrações e sai (Job de migração no Kubernetes)
	LogLevel    string // debug, info, warn, error
	// DevRoutes liga GET /dev/outbox e POST /dev/seed/{id}, que expõem e-mails e códigos de convite.
	// Desligado por padrão; só para desenvolvimento/demo.
	DevRoutes bool
	// ClientIPHeader: header de onde ler o IP do cliente quando um proxy local (cloudflared, nginx) repassa a conexão.
	ClientIPHeader string
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func envBool(key string) bool { v := os.Getenv(key); return v == "1" || v == "true" }

// Load lê os argumentos (normalmente os.Args[1:]) e as env vars REP_ADDR, REP_DB_DRIVER, REP_DATABASE_URL,
// REP_DB, REP_DB_MAX_CONNS, REP_ROOT, REP_SEED_DEMO, REP_MIGRATE_ONLY, REP_LOG_LEVEL, REP_DEV_ROUTES, REP_CLIENT_IP_HEADER.
func Load(args []string) (*Config, error) {
	fs := flag.NewFlagSet("rep-server", flag.ContinueOnError)
	c := &Config{}
	maxConns, _ := strconv.Atoi(env("REP_DB_MAX_CONNS", "10"))
	fs.StringVar(&c.Addr, "addr", env("REP_ADDR", ":8787"), "endereço HTTP")
	fs.StringVar(&c.DBDriver, "db-driver", env("REP_DB_DRIVER", "sqlite"), "banco: postgres ou sqlite")
	fs.StringVar(&c.DatabaseURL, "database-url", env("REP_DATABASE_URL", ""), "URL do Postgres (com -db-driver postgres)")
	fs.StringVar(&c.DBPath, "db", env("REP_DB", "data/rep.db"), "arquivo SQLite (com -db-driver sqlite)")
	fs.IntVar(&c.DBMaxConns, "db-max-conns", maxConns, "conexões máximas no pool do Postgres")
	fs.StringVar(&c.Root, "root", env("REP_ROOT", ".."), "pasta servida como site estático (raiz do repo)")
	fs.BoolVar(&c.SeedDemo, "seed-demo", envBool("REP_SEED_DEMO"), "recria o treinador demo@personal.com (senha segredo1) com alunos de exemplo")
	fs.BoolVar(&c.MigrateOnly, "migrate-only", envBool("REP_MIGRATE_ONLY"), "aplica as migrações e sai")
	fs.StringVar(&c.LogLevel, "log-level", env("REP_LOG_LEVEL", "info"), "nível de log")
	fs.StringVar(&c.ClientIPHeader, "client-ip-header", env("REP_CLIENT_IP_HEADER", ""), "header com o IP real do cliente, lido só de conexões locais (ex.: CF-Connecting-IP atrás do cloudflared)")
	fs.BoolVar(&c.DevRoutes, "dev-routes", envBool("REP_DEV_ROUTES"), "liga as rotas /dev/outbox e /dev/seed (só desenvolvimento; desligadas por padrão)")
	if err := fs.Parse(args); err != nil {
		return nil, err
	}
	switch db.Driver(c.DBDriver) {
	case db.Postgres:
		if c.DatabaseURL == "" {
			return nil, fmt.Errorf("REP_DATABASE_URL (ou -database-url) é obrigatória com o driver postgres")
		}
	case db.SQLite:
	default:
		return nil, fmt.Errorf("REP_DB_DRIVER inválido %q (use postgres ou sqlite)", c.DBDriver)
	}
	return c, nil
}

// DB devolve as opções de abertura do banco.
func (c *Config) DB() db.Options {
	if db.Driver(c.DBDriver) == db.Postgres {
		return db.Options{Driver: db.Postgres, DSN: c.DatabaseURL, MaxConns: c.DBMaxConns}
	}
	return db.Options{Driver: db.SQLite, DSN: c.DBPath}
}
