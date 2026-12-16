-- Schema base da visão do personal (Postgres).
-- IDs: BIGINT GENERATED ALWAYS AS IDENTITY. Instantes: TIMESTAMPTZ (o driver devolve no formato texto do kit).
-- Campos *_json ficam TEXT por enquanto (o código lê como string); dá pra virar JSONB numa migração futura.

CREATE TABLE trainers (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	email TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	name TEXT NOT NULL DEFAULT '',
	cref TEXT NOT NULL DEFAULT '',
	phone TEXT NOT NULL DEFAULT '',
	created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE trainer_tokens (
	token TEXT PRIMARY KEY,
	trainer_id BIGINT NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX trainer_tokens_trainer ON trainer_tokens(trainer_id);

CREATE TABLE students (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	trainer_id BIGINT NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	email TEXT NOT NULL,
	phone TEXT NOT NULL DEFAULT '',
	goal TEXT NOT NULL DEFAULT '',
	birthdate TEXT NOT NULL DEFAULT '',
	invite_code TEXT NOT NULL,
	created_at TIMESTAMPTZ NOT NULL,
	UNIQUE (trainer_id, email)
);

CREATE TABLE student_tokens (
	token TEXT PRIMARY KEY,
	student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX student_tokens_student ON student_tokens(student_id);

CREATE TABLE events (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	kind TEXT NOT NULL,
	at TIMESTAMPTZ NOT NULL,
	detail TEXT
);
CREATE INDEX events_student_at ON events(student_id, at);

CREATE TABLE anamneses (
	student_id BIGINT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
	answers_json TEXT NOT NULL,
	source TEXT NOT NULL,
	imported_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE plans (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	trainer_id BIGINT NOT NULL,
	title TEXT NOT NULL,
	notes TEXT NOT NULL DEFAULT '',
	days_json TEXT NOT NULL DEFAULT '[]',
	active BOOLEAN NOT NULL DEFAULT TRUE,
	created_at TIMESTAMPTZ NOT NULL,
	updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX plans_student ON plans(student_id);

CREATE TABLE outbox (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	trainer_id BIGINT,
	to_email TEXT NOT NULL,
	subject TEXT NOT NULL,
	body TEXT NOT NULL,
	created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE exercises (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	trainer_id BIGINT REFERENCES trainers(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	grupo TEXT NOT NULL,
	equipamento TEXT NOT NULL DEFAULT ''
);
CREATE INDEX exercises_trainer ON exercises(trainer_id);

CREATE TABLE form_templates (
	trainer_id BIGINT PRIMARY KEY REFERENCES trainers(id) ON DELETE CASCADE,
	template_json TEXT NOT NULL,
	updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE notifications (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	trainer_id BIGINT NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	student_id BIGINT REFERENCES students(id) ON DELETE CASCADE,
	kind TEXT NOT NULL,
	title TEXT NOT NULL,
	body TEXT NOT NULL DEFAULT '',
	priority TEXT NOT NULL DEFAULT 'normal',
	data_json TEXT,
	created_at TIMESTAMPTZ NOT NULL,
	read_at TIMESTAMPTZ
);
CREATE INDEX notifications_trainer ON notifications(trainer_id, created_at);

CREATE TABLE push_subscriptions (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	trainer_id BIGINT NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	endpoint TEXT NOT NULL UNIQUE,
	p256dh TEXT NOT NULL,
	auth TEXT NOT NULL,
	created_at TIMESTAMPTZ NOT NULL
);
