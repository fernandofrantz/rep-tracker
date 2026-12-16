-- Frequência semanal e divisão na ficha do aluno (vêm do modelo ou o personal edita).
ALTER TABLE plans ADD COLUMN IF NOT EXISTS frequency INTEGER NOT NULL DEFAULT 0;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS split TEXT NOT NULL DEFAULT '';
