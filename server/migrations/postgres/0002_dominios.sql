-- Domínios novos: peso/medidas, check-in, sessões de treino e vídeos dos exercícios.

CREATE TABLE IF NOT EXISTS body_metrics (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	at TIMESTAMPTZ NOT NULL,
	weight_kg DOUBLE PRECISION NOT NULL,
	height_cm DOUBLE PRECISION,
	body_fat_pct DOUBLE PRECISION,
	waist_cm DOUBLE PRECISION,
	nota TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS body_metrics_student_at ON body_metrics(student_id, at);

CREATE TABLE IF NOT EXISTS checkins (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	at TIMESTAMPTZ NOT NULL,
	humor INTEGER NOT NULL,
	energia INTEGER,
	dor BOOLEAN NOT NULL DEFAULT FALSE,
	nota TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS checkins_student_at ON checkins(student_id, at);

CREATE TABLE IF NOT EXISTS workout_sessions (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	plan_id BIGINT,
	day TEXT NOT NULL DEFAULT '',
	tipo TEXT NOT NULL,
	started_at TIMESTAMPTZ NOT NULL,
	last_activity_at TIMESTAMPTZ NOT NULL,
	ended_at TIMESTAMPTZ,
	auto_encerrada BOOLEAN NOT NULL DEFAULT FALSE,
	motivo TEXT NOT NULL DEFAULT '',
	modality TEXT NOT NULL DEFAULT '',
	minutes INTEGER,
	distance_km DOUBLE PRECISION,
	avg_hr_bpm INTEGER,
	exercises_json TEXT,
	nota TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS workout_sessions_student ON workout_sessions(student_id, started_at);
CREATE INDEX IF NOT EXISTS workout_sessions_open ON workout_sessions(ended_at) WHERE ended_at IS NULL;

ALTER TABLE exercises ADD COLUMN IF NOT EXISTS video_url TEXT NOT NULL DEFAULT '';
ALTER TABLE exercises ADD COLUMN IF NOT EXISTS video_thumb TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS exercise_video_overrides (
	trainer_id BIGINT NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	exercise_id BIGINT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
	video_url TEXT NOT NULL DEFAULT '',
	video_thumb TEXT NOT NULL DEFAULT '',
	PRIMARY KEY (trainer_id, exercise_id)
);

CREATE TABLE IF NOT EXISTS video_requests (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	exercise_key TEXT NOT NULL,
	exercise_id BIGINT,
	name TEXT NOT NULL,
	created_at TIMESTAMPTZ NOT NULL,
	UNIQUE (student_id, exercise_key)
);
