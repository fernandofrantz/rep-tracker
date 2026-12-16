-- Domínios novos: peso/medidas, check-in, sessões de treino e vídeos dos exercícios.
-- SQLite: bancos antigos podem já ter essas tabelas (criadas no boot); por isso IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS body_metrics (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	at TEXT NOT NULL,
	weight_kg REAL NOT NULL,
	height_cm REAL,
	body_fat_pct REAL,
	waist_cm REAL,
	nota TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS body_metrics_student_at ON body_metrics(student_id, at);

CREATE TABLE IF NOT EXISTS checkins (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	at TEXT NOT NULL,
	humor INTEGER NOT NULL,
	energia INTEGER,
	dor INTEGER NOT NULL DEFAULT 0,
	nota TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS checkins_student_at ON checkins(student_id, at);

CREATE TABLE IF NOT EXISTS workout_sessions (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	plan_id INTEGER,
	day TEXT NOT NULL DEFAULT '',
	tipo TEXT NOT NULL,
	started_at TEXT NOT NULL,
	last_activity_at TEXT NOT NULL,
	ended_at TEXT,
	auto_encerrada INTEGER NOT NULL DEFAULT 0,
	motivo TEXT NOT NULL DEFAULT '',
	modality TEXT NOT NULL DEFAULT '',
	minutes INTEGER,
	distance_km REAL,
	avg_hr_bpm INTEGER,
	exercises_json TEXT,
	nota TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS workout_sessions_student ON workout_sessions(student_id, started_at);
CREATE INDEX IF NOT EXISTS workout_sessions_open ON workout_sessions(ended_at) WHERE ended_at IS NULL;

CREATE TABLE IF NOT EXISTS exercise_video_overrides (
	trainer_id INTEGER NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
	video_url TEXT NOT NULL DEFAULT '',
	video_thumb TEXT NOT NULL DEFAULT '',
	PRIMARY KEY (trainer_id, exercise_id)
);

CREATE TABLE IF NOT EXISTS video_requests (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
	exercise_key TEXT NOT NULL,
	exercise_id INTEGER,
	name TEXT NOT NULL,
	created_at TEXT NOT NULL,
	UNIQUE (student_id, exercise_key)
);
