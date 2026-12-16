package templates

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"rep-tracker/server/internal/platform/kit"
)

type store struct{ db kit.DB }

// markSeeded devolve true só para quem marcou primeiro (planta os padrão uma única vez).
func (s store) markSeeded(ctx context.Context, trainerID int64) (bool, error) {
	res, err := s.db.ExecContext(ctx, "INSERT INTO plan_template_seeds(trainer_id) VALUES (?) ON CONFLICT DO NOTHING", trainerID)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

// row é o que se grava de um modelo novo.
type row struct {
	title, notes string
	frequency    int
	split        string
	days         []Day
}

func (s store) insert(ctx context.Context, trainerID int64, r row, at time.Time) (int64, error) {
	raw, err := json.Marshal(r.days)
	if err != nil {
		return 0, err
	}
	var id int64
	err = s.db.QueryRowContext(ctx, "INSERT INTO plan_templates(trainer_id, title, notes, frequency, split, days_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?) RETURNING id",
		trainerID, r.title, r.notes, r.frequency, r.split, string(raw), kit.TS(at), kit.TS(at)).Scan(&id)
	return id, err
}

const cols = "id, title, notes, frequency, split, days_json, created_at, updated_at"

func scan(sc interface{ Scan(...any) error }) (*Template, error) {
	t := &Template{}
	var raw, created, updated string
	if err := sc.Scan(&t.ID, &t.Title, &t.Notes, &t.Frequency, &t.Split, &raw, &created, &updated); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(raw), &t.Days); err != nil {
		return nil, err
	}
	if t.Days == nil {
		t.Days = []Day{}
	}
	t.CreatedAt, t.UpdatedAt = created, updated
	if c, err := kit.ParseTS(created); err == nil {
		t.CreatedAt = kit.Out(c)
	}
	if u, err := kit.ParseTS(updated); err == nil {
		t.UpdatedAt = kit.Out(u)
	}
	return t, nil
}

func (s store) list(ctx context.Context, trainerID int64) ([]Template, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT "+cols+" FROM plan_templates WHERE trainer_id = ? ORDER BY id", trainerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Template{}
	for rows.Next() {
		t, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *t)
	}
	return out, rows.Err()
}

func (s store) get(ctx context.Context, trainerID, id int64) (*Template, error) {
	t, err := scan(s.db.QueryRowContext(ctx, "SELECT "+cols+" FROM plan_templates WHERE id = ? AND trainer_id = ?", id, trainerID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, kit.ErrNotFound
	}
	return t, err
}

func (s store) update(ctx context.Context, trainerID int64, t *Template, at time.Time) error {
	raw, err := json.Marshal(t.Days)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, "UPDATE plan_templates SET title = ?, notes = ?, frequency = ?, split = ?, days_json = ?, updated_at = ? WHERE id = ? AND trainer_id = ?",
		t.Title, t.Notes, t.Frequency, t.Split, string(raw), kit.TS(at), t.ID, trainerID)
	return err
}

func (s store) delete(ctx context.Context, trainerID, id int64) error {
	res, err := s.db.ExecContext(ctx, "DELETE FROM plan_templates WHERE id = ? AND trainer_id = ?", id, trainerID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return kit.ErrNotFound
	}
	return nil
}

// insertPlan cria a ficha ativa do aluno e desativa as outras (mesma regra de plans).
func (s store) insertPlan(ctx context.Context, trainerID, studentID int64, t *Template, daysJSON string, at time.Time) (int64, error) {
	var id int64
	err := s.db.QueryRowContext(ctx, "INSERT INTO plans(student_id, trainer_id, title, notes, frequency, split, days_json, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,TRUE,?,?) RETURNING id",
		studentID, trainerID, t.Title, t.Notes, t.Frequency, t.Split, daysJSON, kit.TS(at), kit.TS(at)).Scan(&id)
	if err != nil {
		return 0, err
	}
	_, err = s.db.ExecContext(ctx, "UPDATE plans SET active = FALSE WHERE student_id = ? AND id <> ?", studentID, id)
	return id, err
}
