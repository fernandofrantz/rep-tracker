-- Modelos de treino do personal ("Meus treinos"). IF NOT EXISTS porque bancos
-- antigos já criaram essas tabelas no boot (antes das migrações versionadas).

CREATE TABLE IF NOT EXISTS plan_templates (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	trainer_id INTEGER NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
	title TEXT NOT NULL,
	notes TEXT NOT NULL DEFAULT '',
	frequency INTEGER NOT NULL DEFAULT 0,
	split TEXT NOT NULL DEFAULT '',
	days_json TEXT NOT NULL DEFAULT '[]',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS plan_templates_trainer ON plan_templates(trainer_id);

CREATE TABLE IF NOT EXISTS plan_template_seeds (
	trainer_id INTEGER PRIMARY KEY REFERENCES trainers(id) ON DELETE CASCADE
);
