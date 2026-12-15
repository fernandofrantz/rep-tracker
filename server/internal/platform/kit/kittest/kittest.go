// Package kittest tem dublês para testar os domínios sem o servidor inteiro:
// banco de teste migrado (SQLite temporário ou Postgres), Auth fixo e Notifier que grava.
package kittest

import (
	"context"
	"database/sql"
	"net/http"
	"sync"
	"testing"
	"time"

	"rep-tracker/server/internal/platform/db"
	"rep-tracker/server/internal/platform/db/dbtest"
	"rep-tracker/server/internal/platform/kit"
)

// fixtures usa ids fixos; no Postgres isso pede OVERRIDING SYSTEM VALUE (colunas GENERATED ALWAYS).
func fixtures(pg bool) []string {
	ov := ""
	if pg {
		ov = " OVERRIDING SYSTEM VALUE"
	}
	const ts = "'2026-01-01T00:00:00.000000000Z'"
	return []string{
		"INSERT INTO trainers(id, email, password_hash, name, created_at)" + ov + " VALUES (1, 'p@p.com', 'x', 'Carla', " + ts + "), (2, 'outro@p.com', 'x', 'Outro', " + ts + ")",
		"INSERT INTO students(id, trainer_id, name, email, invite_code, created_at)" + ov + " VALUES (10, 1, 'Marina Tavares', 'm@x.com', 'A', " + ts + "), (11, 1, 'Lucas Santos', 'l@x.com', 'B', " + ts + "), (20, 2, 'Aluno de Outro', 'o@x.com', 'C', " + ts + ")",
	}
}

// DB abre um banco de teste migrado (SQLite temporário, ou Postgres com REP_TEST_DATABASE_URL)
// com treinador 1 (alunos 10 e 11) e treinador 2 (aluno 20).
func DB(t testing.TB) *sql.DB {
	t.Helper()
	o := dbtest.Options(t)
	d, err := db.OpenWith(context.Background(), o)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	for _, q := range fixtures(o.Driver == db.Postgres) {
		if _, err := d.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	return d
}

// Auth: header "Authorization: Bearer t1" = treinador 1; "Bearer s10" = aluno 10.
type Auth struct{ DB *sql.DB }

func (a Auth) Trainer(r *http.Request) (int64, error) {
	switch kit.BearerToken(r) {
	case "t1":
		return 1, nil
	case "t2":
		return 2, nil
	}
	return 0, kit.ErrUnauthorized
}

func (a Auth) Student(r *http.Request) (kit.Student, error) {
	tok := kit.BearerToken(r)
	if len(tok) < 2 || tok[0] != 's' {
		return kit.Student{}, kit.ErrUnauthorized
	}
	var s kit.Student
	err := a.DB.QueryRow("SELECT id, trainer_id, name FROM students WHERE id = ?", tok[1:]).Scan(&s.ID, &s.TrainerID, &s.Name)
	if err != nil {
		return s, kit.ErrUnauthorized
	}
	return s, nil
}

func (a Auth) StudentOf(ctx context.Context, trainerID, studentID int64) (kit.Student, error) {
	return kit.TokenAuth{DB: a.DB}.StudentOf(ctx, trainerID, studentID)
}

// Notifier grava o que recebeu.
type Notifier struct {
	mu  sync.Mutex
	Got []kit.Notification
}

func (n *Notifier) Notify(_ context.Context, x kit.Notification) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	n.Got = append(n.Got, x)
	return nil
}

// Clock é um relógio controlável.
type Clock struct{ T time.Time }

func (c *Clock) Now() time.Time      { return c.T }
func (c *Clock) Add(d time.Duration) { c.T = c.T.Add(d) }
func NewClock() *Clock               { return &Clock{T: time.Date(2026, 12, 15, 18, 0, 0, 0, kit.Loc())} }
