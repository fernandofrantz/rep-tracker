package notify

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"rep-tracker/server/internal/platform/kit"
)

const schema = `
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
`

// Migrate cria as tabelas do domínio (idempotente).
func Migrate(ctx context.Context, db kit.DB) error { return store{db: db}.migrate(ctx) }

type store struct{ db kit.DB }

func (s store) migrate(ctx context.Context) error {
	_, err := s.db.ExecContext(ctx, schema)
	return err
}

const cols = "id, student_id, kind, title, body, priority, data_json, created_at, read_at"

func (s store) insert(ctx context.Context, in kit.Notification, now time.Time) (Notification, error) {
	var data any
	if len(in.Data) > 0 {
		b, err := json.Marshal(in.Data)
		if err != nil {
			return Notification{}, err
		}
		data = string(b)
	}
	res, err := s.db.ExecContext(ctx, `INSERT INTO notifications(trainer_id, student_id, kind, title, body, priority, data_json, created_at)
		VALUES (?,?,?,?,?,?,?,?)`, in.TrainerID, nullInt(in.StudentID), in.Kind, in.Title, in.Body, string(in.Priority), data, kit.TS(now))
	if err != nil {
		return Notification{}, err
	}
	id, _ := res.LastInsertId()
	return scanNotification(s.db.QueryRowContext(ctx, "SELECT "+cols+" FROM notifications WHERE id = ?", id))
}

func (s store) list(ctx context.Context, trainerID int64, unreadOnly bool, limit int) ([]Notification, error) {
	q := "SELECT " + cols + " FROM notifications WHERE trainer_id = ?"
	if unreadOnly {
		q += " AND read_at IS NULL"
	}
	rows, err := s.db.QueryContext(ctx, q+" ORDER BY created_at DESC, id DESC LIMIT ?", trainerID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Notification{}
	for rows.Next() {
		n, err := scanNotification(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s store) unread(ctx context.Context, trainerID int64) (int, error) {
	var n int
	err := s.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM notifications WHERE trainer_id = ? AND read_at IS NULL", trainerID).Scan(&n)
	return n, err
}

// markRead marca uma (id > 0) ou todas (id == 0) como lidas. Devolve quantas mudaram.
func (s store) markRead(ctx context.Context, trainerID, id int64, now time.Time) (int64, error) {
	q := "UPDATE notifications SET read_at = ? WHERE trainer_id = ? AND read_at IS NULL"
	args := []any{kit.TS(now), trainerID}
	if id > 0 {
		var exists int
		err := s.db.QueryRowContext(ctx, "SELECT 1 FROM notifications WHERE id = ? AND trainer_id = ?", id, trainerID).Scan(&exists)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, kit.ErrNotFound
		} else if err != nil {
			return 0, err
		}
		q += " AND id = ?"
		args = append(args, id)
	}
	res, err := s.db.ExecContext(ctx, q, args...)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

func (s store) saveSubscription(ctx context.Context, trainerID int64, sub Subscription, now time.Time) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO push_subscriptions(trainer_id, endpoint, p256dh, auth, created_at) VALUES (?,?,?,?,?)
		ON CONFLICT(endpoint) DO UPDATE SET trainer_id = excluded.trainer_id, p256dh = excluded.p256dh, auth = excluded.auth`,
		trainerID, sub.Endpoint, sub.Keys.P256dh, sub.Keys.Auth, kit.TS(now))
	return err
}

func (s store) subscriptions(ctx context.Context, trainerID int64) ([]Subscription, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE trainer_id = ?", trainerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Subscription
	for rows.Next() {
		var sub Subscription
		if err := rows.Scan(&sub.Endpoint, &sub.Keys.P256dh, &sub.Keys.Auth); err != nil {
			return nil, err
		}
		out = append(out, sub)
	}
	return out, rows.Err()
}

func (s store) deleteSubscription(ctx context.Context, endpoint string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM push_subscriptions WHERE endpoint = ?", endpoint)
	return err
}
