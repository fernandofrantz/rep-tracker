package bodymetrics

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"rep-tracker/server/internal/platform/kit"
)

const schema = `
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
`

// Migrate cria a tabela do domínio (idempotente).
func Migrate(ctx context.Context, db kit.DB) error {
	_, err := db.ExecContext(ctx, schema)
	return err
}

type store struct{ db kit.DB }

func (s store) insert(ctx context.Context, studentID int64, in Input, at time.Time) (int64, error) {
	res, err := s.db.ExecContext(ctx, `INSERT INTO body_metrics(student_id, at, weight_kg, height_cm, body_fat_pct, waist_cm, nota)
		VALUES (?,?,?,?,?,?,?)`, studentID, kit.TS(at), in.WeightKg, in.HeightCm, in.BodyFat, in.WaistCm, in.Nota)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// all devolve as pesagens em ordem cronológica.
func (s store) all(ctx context.Context, studentID int64) ([]Entry, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, at, weight_kg, height_cm, body_fat_pct, waist_cm, nota
		FROM body_metrics WHERE student_id = ? ORDER BY at, id`, studentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Entry{}
	for rows.Next() {
		var e Entry
		var at string
		var h, bf, w sql.NullFloat64
		if err := rows.Scan(&e.ID, &at, &e.WeightKg, &h, &bf, &w, &e.Nota); err != nil {
			return nil, err
		}
		if t, err := kit.ParseTS(at); err == nil {
			e.At = outTime(t)
		}
		e.HeightCm, e.BodyFat, e.WaistCm = ptr(h), ptr(bf), ptr(w)
		out = append(out, e)
	}
	return out, rows.Err()
}

func ptr(v sql.NullFloat64) *float64 {
	if !v.Valid {
		return nil
	}
	f := v.Float64
	return &f
}

// AnamneseSource lê as respostas da anamnese do aluno.
type AnamneseSource interface {
	Answers(ctx context.Context, studentID int64) ([]QA, error)
}

// SQLAnamnese lê a tabela anamneses do servidor (answers_json = [{question, answer}]).
type SQLAnamnese struct{ DB kit.DB }

func (s SQLAnamnese) Answers(ctx context.Context, studentID int64) ([]QA, error) {
	var raw string
	err := s.DB.QueryRowContext(ctx, "SELECT answers_json FROM anamneses WHERE student_id = ?", studentID).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	} else if err != nil {
		return nil, err
	}
	var in []struct {
		Question string `json:"question"`
		Answer   string `json:"answer"`
	}
	if err := json.Unmarshal([]byte(raw), &in); err != nil {
		return nil, nil // anamnese malformada não derruba a pesagem
	}
	out := make([]QA, len(in))
	for i, a := range in {
		out[i] = QA{a.Question, a.Answer}
	}
	return out, nil
}
