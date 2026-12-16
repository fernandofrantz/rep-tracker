// Package activity guarda os eventos do aluno (entradas, treinos, mudanças de carga) e monta o heatmap estilo GitHub.
package activity

import (
	"database/sql"
	"encoding/json"
	"math/rand/v2"
	"net/http"
	"strconv"
	"time"

	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
)

// Owner diz se um aluno pertence ao treinador; responde o erro HTTP sozinho quando não.
type Owner interface {
	OwnedStudent(w http.ResponseWriter, r *http.Request, param string) (int64, bool)
}

type Service struct {
	db    *sql.DB
	now   func() time.Time
	owner Owner
}

func New(db *sql.DB, now func() time.Time, owner Owner) *Service {
	return &Service{db: db, now: now, owner: owner}
}

func (s *Service) AddEvent(studentID int64, kind string, at time.Time) error {
	return s.AddEventDetail(studentID, kind, at, nil)
}

// addEventDetail grava um evento com detalhe opcional em JSON (nil = sem detalhe).
func (s *Service) AddEventDetail(studentID int64, kind string, at time.Time, detail map[string]any) error {
	var d any
	if detail != nil {
		b, err := json.Marshal(detail)
		if err != nil {
			return err
		}
		d = string(b)
	}
	_, err := s.db.Exec("INSERT INTO events(student_id, kind, at, detail) VALUES (?,?,?,?)", studentID, kind, clock.TS(at), d)
	return err
}

// ---------- atividade (heatmap tipo GitHub + linha do tempo) ----------

type Day struct {
	Date  string `json:"date"`
	Count int    `json:"count"`
}

type Event struct {
	At     string          `json:"at"`
	Kind   string          `json:"kind"`
	Detail json.RawMessage `json:"detail,omitempty"`
}

func (s *Service) Activity(w http.ResponseWriter, r *http.Request) {
	sid, ok := s.owner.OwnedStudent(w, r, "id")
	if !ok {
		return
	}
	days := 365
	if v := r.URL.Query().Get("days"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			httpx.WriteErr(w, 400, "parâmetro days inválido")
			return
		}
		days = min(n, 1000)
	}
	act, err := s.ActivityFor(sid, days)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, act)
}

type Activity struct {
	Days   []Day   `json:"days"`
	Events []Event `json:"events"`
}

// eventsSince lista eventos (mais novos primeiro) a partir de um instante UTC (vazio = tudo).
func (s *Service) EventsSince(studentID int64, since string) ([]Event, error) {
	q, args := "SELECT at, kind, detail FROM events WHERE student_id = ?", []any{studentID}
	if since != "" { // "" = desde sempre (no Postgres "" não é um timestamptz válido)
		q, args = q+" AND at >= ?", append(args, since)
	}
	rows, err := s.db.Query(q+" ORDER BY at DESC, id DESC", args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	events := []Event{}
	for rows.Next() {
		var at, kind string
		var detail sql.NullString
		if err := rows.Scan(&at, &kind, &detail); err != nil {
			return nil, err
		}
		ev := Event{At: clock.ParseTS(at).In(clock.Loc).Format(time.RFC3339), Kind: kind}
		if detail.Valid && detail.String != "" {
			ev.Detail = json.RawMessage(detail.String)
		}
		events = append(events, ev)
	}
	return events, rows.Err()
}

// activityFor monta o heatmap (dias no fuso de São Paulo) e a linha do tempo.
func (s *Service) ActivityFor(studentID int64, days int) (*Activity, error) {
	today := s.now().In(clock.Loc)
	start := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, clock.Loc).AddDate(0, 0, -(days - 1))
	events, err := s.EventsSince(studentID, clock.TS(start))
	if err != nil {
		return nil, err
	}
	counts := map[string]int{}
	for _, ev := range events {
		// O quadradinho do dia conta entradas no app e treinos.
		if ev.Kind == "login" || ev.Kind == "workout" {
			counts[ev.At[:10]]++
		}
	}
	out := make([]Day, 0, days)
	for d := start; len(out) < days; d = d.AddDate(0, 0, 1) {
		k := d.Format("2006-01-02")
		out = append(out, Day{Date: k, Count: counts[k]})
	}
	return &Activity{Days: out, Events: events}, nil
}

// seed gera ~90 dias de entradas e treinos falsos para o heatmap ficar vivo.
func (s *Service) Seed(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("studentId"), 10, 64)
	if err != nil {
		httpx.WriteErr(w, 400, "id de aluno inválido")
		return
	}
	q, args := "SELECT COUNT(*) FROM students WHERE id = ?", []any{id}
	if tid := auth.TrainerID(r); tid != 0 {
		q, args = q+" AND trainer_id = ?", append(args, tid)
	}
	var n int
	if err := s.db.QueryRow(q, args...).Scan(&n); err != nil {
		httpx.Internal(w, err)
		return
	}
	if n == 0 {
		httpx.WriteErr(w, 404, "aluno não encontrado")
		return
	}
	days := 90
	if v := r.URL.Query().Get("days"); v != "" {
		if d, err := strconv.Atoi(v); err == nil && d > 0 && d <= 400 {
			days = d
		}
	}
	now := s.now().In(clock.Loc)
	tx, err := s.db.Begin()
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	defer tx.Rollback()
	stmt, err := tx.Prepare("INSERT INTO events(student_id, kind, at) VALUES (?,?,?)")
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	defer stmt.Close()
	logins, workouts := 0, 0
	// Frequência que melhora com o tempo (aluno engajando), folga maior no domingo.
	for d := days; d >= 1; d-- {
		day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, clock.Loc).AddDate(0, 0, -d)
		p := 0.35 + 0.45*float64(days-d)/float64(days)
		if day.Weekday() == time.Sunday {
			p *= 0.4
		}
		if rand.Float64() > p {
			continue
		}
		k := 1 + rand.IntN(3)
		for i := 0; i < k; i++ {
			at := day.Add(time.Duration(6+rand.IntN(16))*time.Hour + time.Duration(rand.IntN(60))*time.Minute)
			if _, err := stmt.Exec(id, "login", clock.TS(at)); err != nil {
				httpx.Internal(w, err)
				return
			}
			logins++
		}
		if rand.Float64() < 0.7 {
			at := day.Add(time.Duration(7+rand.IntN(14))*time.Hour + time.Duration(rand.IntN(60))*time.Minute)
			if _, err := stmt.Exec(id, "workout", clock.TS(at)); err != nil {
				httpx.Internal(w, err)
				return
			}
			workouts++
		}
	}
	if err := tx.Commit(); err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 201, map[string]any{"ok": true, "days": days, "logins": logins, "workouts": workouts})
}

// ---------- importação de anamnese (CSV exportado do Google Forms) ----------
