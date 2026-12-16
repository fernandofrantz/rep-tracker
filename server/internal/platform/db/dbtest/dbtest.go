// Package dbtest abre um banco isolado por teste: Postgres se REP_TEST_DATABASE_URL estiver setada
// (um schema novo por teste, apagado no fim), SQLite num arquivo temporário caso contrário.
package dbtest

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"net/url"
	"os"
	"path/filepath"
	"testing"

	"rep-tracker/server/internal/platform/db"
)

// Options devolve as opções de um banco novo e vazio para o teste t.
func Options(t testing.TB) db.Options {
	t.Helper()
	base := os.Getenv("REP_TEST_DATABASE_URL")
	if base == "" {
		return db.Options{Driver: db.SQLite, DSN: filepath.Join(t.TempDir(), "t.db")}
	}
	b := make([]byte, 6)
	rand.Read(b)
	schema := "t_" + hex.EncodeToString(b)
	admin, err := db.Connect(db.Options{Driver: db.Postgres, DSN: base, MaxConns: 1})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec("CREATE SCHEMA " + schema); err != nil {
		admin.Close()
		t.Fatal(err)
	}
	t.Cleanup(func() {
		admin.Exec("DROP SCHEMA " + schema + " CASCADE")
		admin.Close()
	})
	u, err := url.Parse(base)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	return db.Options{Driver: db.Postgres, DSN: u.String(), MaxConns: 4}
}

// Open abre (e migra) um banco novo para o teste t e fecha no fim.
func Open(t testing.TB) *sql.DB {
	t.Helper()
	d, err := db.OpenWith(context.Background(), Options(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	return d
}
