package main

import (
	"database/sql"
	"time"

	_ "modernc.org/sqlite"
)

const schema = `
CREATE TABLE IF NOT EXISTS trainers (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	email TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	name TEXT NOT NULL DEFAULT '',
	cref TEXT NOT NULL DEFAULT '',
	phone TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS trainer_tokens (
	token TEXT PRIMARY KEY,
	trainer_id INTEGER NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS students (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	trainer_id INTEGER NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	email TEXT NOT NULL,
	phone TEXT NOT NULL DEFAULT '',
	goal TEXT NOT NULL DEFAULT '',
	birthdate TEXT NOT NULL DEFAULT '',
	invite_code TEXT NOT NULL,
	created_at TEXT NOT NULL,
	UNIQUE(trainer_id, email)
);
CREATE TABLE IF NOT EXISTS student_tokens (
	token TEXT PRIMARY KEY,
	student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	kind TEXT NOT NULL,
	at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_student_at ON events(student_id, at);
CREATE TABLE IF NOT EXISTS anamneses (
	student_id INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
	answers_json TEXT NOT NULL,
	source TEXT NOT NULL,
	imported_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plans (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	trainer_id INTEGER NOT NULL,
	title TEXT NOT NULL,
	notes TEXT NOT NULL DEFAULT '',
	days_json TEXT NOT NULL DEFAULT '[]',
	active INTEGER NOT NULL DEFAULT 1,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS plans_student ON plans(student_id);
CREATE TABLE IF NOT EXISTS outbox (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	trainer_id INTEGER,
	to_email TEXT NOT NULL,
	subject TEXT NOT NULL,
	body TEXT NOT NULL,
	created_at TEXT NOT NULL
);
`

// Horário de exibição: o produto é brasileiro; os dias do heatmap seguem São Paulo.
var loc = func() *time.Location {
	l, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		return time.FixedZone("BRT", -3*3600)
	}
	return l
}()

// Tudo é gravado em UTC, RFC3339 com nanos fixos para ordenar como texto.
const tsLayout = "2006-01-02T15:04:05.000000000Z"

func ts(t time.Time) string { return t.UTC().Format(tsLayout) }

func parseTS(s string) time.Time {
	t, err := time.Parse(tsLayout, s)
	if err != nil {
		t, _ = time.Parse(time.RFC3339Nano, s)
	}
	return t
}

// Formato de saída da API: RFC3339 no fuso de São Paulo.
func outTS(s string) string { return parseTS(s).In(loc).Format(time.RFC3339) }

func openDB(path string) (*sql.DB, error) {
	db, err := sql.Open("sqlite", "file:"+path+"?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, err
	}
	// Migração aditiva: detalhe opcional (JSON) nos eventos, ex.: treino registrado.
	var n int
	if err := db.QueryRow("SELECT COUNT(*) FROM pragma_table_info('events') WHERE name = 'detail'").Scan(&n); err != nil {
		db.Close()
		return nil, err
	}
	if n == 0 {
		if _, err := db.Exec("ALTER TABLE events ADD COLUMN detail TEXT"); err != nil {
			db.Close()
			return nil, err
		}
	}
	if err := seedExercises(db); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}
