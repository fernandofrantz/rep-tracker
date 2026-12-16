-- Modelos de treino do personal ("Meus treinos").

CREATE TABLE IF NOT EXISTS plan_templates (
	id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	trainer_id BIGINT NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	title TEXT NOT NULL,
	notes TEXT NOT NULL DEFAULT '',
	frequency INTEGER NOT NULL DEFAULT 0,
	split TEXT NOT NULL DEFAULT '',
	days_json TEXT NOT NULL DEFAULT '[]',
	created_at TIMESTAMPTZ NOT NULL,
	updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS plan_templates_trainer ON plan_templates(trainer_id);

CREATE TABLE IF NOT EXISTS plan_template_seeds (
	trainer_id BIGINT PRIMARY KEY REFERENCES trainers(id) ON DELETE CASCADE
);
