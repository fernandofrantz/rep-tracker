-- Schema base (SQLite, dev local e testes). IF NOT EXISTS porque bancos antigos
-- já têm essas tabelas criadas no boot (antes das migrações versionadas).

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
	at TEXT NOT NULL,
	detail TEXT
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
CREATE TABLE IF NOT EXISTS exercises (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	trainer_id INTEGER REFERENCES trainers(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	grupo TEXT NOT NULL,
	equipamento TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS form_templates (
	trainer_id INTEGER PRIMARY KEY REFERENCES trainers(id) ON DELETE CASCADE,
	template_json TEXT NOT NULL,
	updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	trainer_id INTEGER NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
	kind TEXT NOT NULL,
	title TEXT NOT NULL,
	body TEXT NOT NULL DEFAULT '',
	priority TEXT NOT NULL DEFAULT 'normal',
	data_json TEXT,
	created_at TEXT NOT NULL,
	read_at TEXT
);
CREATE INDEX IF NOT EXISTS notifications_trainer ON notifications(trainer_id, created_at);
CREATE TABLE IF NOT EXISTS push_subscriptions (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	trainer_id INTEGER NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	endpoint TEXT NOT NULL UNIQUE,
	p256dh TEXT NOT NULL,
	auth TEXT NOT NULL,
	created_at TEXT NOT NULL
);
