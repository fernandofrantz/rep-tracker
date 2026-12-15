// Package config lê a configuração de flags e variáveis de ambiente (a flag ganha da env).
package config

import (
	"flag"
	"os"
)

type Config struct {
	Addr     string // endereço HTTP
	DBPath   string // arquivo SQLite
	Root     string // pasta servida como site estático
	SeedDemo bool   // recria o treinador de demonstração ao subir
	LogLevel string // debug, info, warn, error
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

// Load lê os argumentos (normalmente os.Args[1:]) e as env vars REP_ADDR, REP_DB, REP_ROOT, REP_SEED_DEMO, REP_LOG_LEVEL.
func Load(args []string) (*Config, error) {
	fs := flag.NewFlagSet("rep-server", flag.ContinueOnError)
	c := &Config{}
	fs.StringVar(&c.Addr, "addr", env("REP_ADDR", ":8787"), "endereço HTTP")
	fs.StringVar(&c.DBPath, "db", env("REP_DB", "data/rep.db"), "arquivo SQLite")
	fs.StringVar(&c.Root, "root", env("REP_ROOT", ".."), "pasta servida como site estático (raiz do repo)")
	fs.BoolVar(&c.SeedDemo, "seed-demo", env("REP_SEED_DEMO", "") == "1" || env("REP_SEED_DEMO", "") == "true", "recria o treinador demo@personal.com (senha segredo1) com alunos de exemplo")
	fs.StringVar(&c.LogLevel, "log-level", env("REP_LOG_LEVEL", "info"), "nível de log")
	if err := fs.Parse(args); err != nil {
		return nil, err
	}
	return c, nil
}
