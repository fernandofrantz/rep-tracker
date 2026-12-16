-- Frequência semanal e divisão na ficha do aluno (vêm do modelo ou o personal edita).
ALTER TABLE plans ADD COLUMN frequency INTEGER NOT NULL DEFAULT 0;
ALTER TABLE plans ADD COLUMN split TEXT NOT NULL DEFAULT '';
