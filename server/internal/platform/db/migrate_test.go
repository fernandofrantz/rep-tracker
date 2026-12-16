package db_test

import (
	"context"
	"testing"

	"rep-tracker/server/internal/platform/db"
	"rep-tracker/server/internal/platform/db/dbtest"
)

// Rodar as migrações de novo não muda nada e todas ficam registradas.
func TestMigrateIdempotente(t *testing.T) {
	o := dbtest.Options(t)
	d := dbtest.Open(t)
	if err := db.Migrate(context.Background(), d, o.Driver); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := d.QueryRow("SELECT COUNT(*) FROM schema_migrations").Scan(&n); err != nil || n == 0 {
		t.Fatalf("schema_migrations: n=%d err=%v", n, err)
	}
	// RETURNING id e placeholders "?" funcionam nos dois dialetos.
	var id int64
	if err := d.QueryRow("INSERT INTO trainers(email, password_hash, created_at) VALUES (?,?,?) RETURNING id", "m@x.com", "h", "2026-12-15T22:00:00.000000000Z").Scan(&id); err != nil || id == 0 {
		t.Fatalf("insert: id=%d err=%v", id, err)
	}
	var at string
	if err := d.QueryRow("SELECT created_at FROM trainers WHERE id = ?", id).Scan(&at); err != nil || at != "2026-12-15T22:00:00.000000000Z" {
		t.Fatalf("created_at volta no formato do kit: %q err=%v", at, err)
	}
}
