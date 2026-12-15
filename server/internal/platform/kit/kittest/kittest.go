// Package kittest tem dublês para testar os domínios sem o servidor inteiro:
// banco SQLite temporário com as tabelas base, Auth fixo e Notifier que grava.
package kittest

import (
	"context"
	"database/sql"
	"net/http"
	"path/filepath"
	"sync"
	"testing"
	"time"

	_ "modernc.org/sqlite"

	"rep-tracker/server/internal/platform/kit"
)

const baseSchema = `
CREATE TABLE trainers (id INTEGER PRIMARY KEY, email TEXT, name TEXT);
CREATE TABLE students (id INTEGER PRIMARY KEY, trainer_id INTEGER REFERENCES trainers(id) ON DELETE CASCADE, name TEXT);
CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, kind TEXT, at TEXT, detail TEXT);
CREATE TABLE anamneses (student_id INTEGER PRIMARY KEY, answers_json TEXT, source TEXT, imported_at TEXT);
INSERT INTO trainers VALUES (1, 'p@p.com', 'Carla');
INSERT INTO students VALUES (10, 1, 'Marina Tavares'), (11, 1, 'Lucas Santos');
INSERT INTO trainers VALUES (2, 'outro@p.com', 'Outro');
INSERT INTO students VALUES (20, 2, 'Aluno de Outro');
`

// DB abre um SQLite temporário com treinador 1 (alunos 10 e 11) e treinador 2 (aluno 20).
func DB(t testing.TB) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", "file:"+filepath.Join(t.TempDir(), "t.db")+"?_pragma=foreign_keys(1)")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { db.Close() })
	if _, err := db.Exec(baseSchema); err != nil {
		t.Fatal(err)
	}
	return db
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
