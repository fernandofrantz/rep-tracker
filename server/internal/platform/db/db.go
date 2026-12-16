// Package db abre o banco (Postgres em produção, SQLite em dev/testes) e roda as migrações versionadas.
//
// Os domínios recebem um *sql.DB comum e escrevem SQL portátil com "?" como placeholder.
// No Postgres, o driver "rep-pgx" (pgx.go) reescreve "?" para "$n" e devolve TIMESTAMPTZ
// no mesmo texto que o kit grava, então o código dos domínios não muda de dialeto pra dialeto.
package db

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	_ "modernc.org/sqlite"
)

// Driver é o dialeto do banco.
type Driver string

const (
	Postgres Driver = "postgres"
	SQLite   Driver = "sqlite"
)

// Options diz qual banco abrir.
type Options struct {
	Driver   Driver // postgres ou sqlite
	DSN      string // URL do Postgres (postgres://...) ou caminho do arquivo SQLite
	MaxConns int    // só Postgres; 0 = 10
}

// Open abre o banco e aplica as migrações pendentes.
func Open(path string) (*sql.DB, error) {
	return OpenWith(context.Background(), Options{Driver: SQLite, DSN: path})
}

// OpenWith abre o banco descrito em o e aplica as migrações pendentes.
func OpenWith(ctx context.Context, o Options) (*sql.DB, error) {
	d, err := Connect(o)
	if err != nil {
		return nil, err
	}
	if err := Migrate(ctx, d, o.Driver); err != nil {
		d.Close()
		return nil, fmt.Errorf("migrações: %w", err)
	}
	return d, nil
}

// Connect só abre a conexão (sem migrar).
func Connect(o Options) (*sql.DB, error) {
	switch o.Driver {
	case Postgres:
		d, err := sql.Open(pgDriverName, o.DSN)
		if err != nil {
			return nil, err
		}
		n := o.MaxConns
		if n <= 0 {
			n = 10
		}
		d.SetMaxOpenConns(n)
		d.SetMaxIdleConns(n)
		d.SetConnMaxIdleTime(5 * time.Minute)
		d.SetConnMaxLifetime(30 * time.Minute)
		return d, nil
	case SQLite, "":
		d, err := sql.Open("sqlite", "file:"+o.DSN+"?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)")
		if err != nil {
			return nil, err
		}
		d.SetMaxOpenConns(1)
		return d, nil
	default:
		return nil, fmt.Errorf("driver de banco desconhecido %q (use postgres ou sqlite)", o.Driver)
	}
}
