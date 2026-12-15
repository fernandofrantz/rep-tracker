// Package checkin: o aluno conta como está ("essa semana tô meio mal") e o
// treinador recebe; humor baixo ou dor viram aviso de prioridade alta.
package checkin

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"

	"rep-tracker/server/internal/platform/kit"
)

// Input é o corpo de POST /student/checkin.
type Input struct {
	Humor   int    `json:"humor"`   // 1-5
	Energia *int   `json:"energia"` // 1-5, opcional
	Dor     bool   `json:"dor"`
	Nota    string `json:"nota"`
}

// Checkin como sai na API.
type Checkin struct {
	ID      int64  `json:"id"`
	At      string `json:"at"`
	Humor   int    `json:"humor"`
	Energia *int   `json:"energia"`
	Dor     bool   `json:"dor"`
	Nota    string `json:"nota"`
	Alerta  bool   `json:"alerta"` // humor <= 2 ou dor
}

type validationError string

func (v validationError) Error() string { return string(v) }

// Validate é a fronteira HTTP -> domínio.
func (in *Input) Validate() error {
	in.Nota = strings.TrimSpace(in.Nota)
	switch {
	case in.Humor < 1 || in.Humor > 5:
		return validationError("humor deve ser de 1 a 5")
	case in.Energia != nil && (*in.Energia < 1 || *in.Energia > 5):
		return validationError("energia deve ser de 1 a 5")
	case len([]rune(in.Nota)) > 500:
		return validationError("nota com no máximo 500 caracteres")
	}
	return nil
}

// NeedsAttention: humor 1-2 ou dor.
func NeedsAttention(humor int, dor bool) bool { return humor <= 2 || dor }

// Message monta o aviso ao treinador.
func Message(first string, in Input) (title string, p kit.Priority) {
	switch {
	case in.Dor && in.Humor <= 2:
		return first + " está com dor e não está bem (humor " + itoa(in.Humor) + "/5)", kit.PriorityHigh
	case in.Dor:
		return first + " relatou dor no check-in", kit.PriorityHigh
	case in.Humor <= 2:
		return first + " não está bem hoje (humor " + itoa(in.Humor) + "/5)", kit.PriorityHigh
	}
	return first + " fez check-in: humor " + itoa(in.Humor) + "/5", kit.PriorityNormal
}

func itoa(n int) string { return string(rune('0' + n)) }

// Deps do domínio.
type Deps struct {
	DB       kit.DB
	Auth     kit.Auth
	Notifier kit.Notifier
	Activity kit.ActivityRecorder
	Now      func() time.Time
}

// Service é a regra de negócio, sem HTTP.
type Service struct{ deps Deps }

const schema = `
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
`

// Migrate cria a tabela do domínio (idempotente).
func Migrate(ctx context.Context, db kit.DB) error {
	_, err := db.ExecContext(ctx, schema)
	return err
}

// New migra e monta o serviço.
func New(ctx context.Context, deps Deps) (*Service, error) {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	if err := Migrate(ctx, deps.DB); err != nil {
		return nil, err
	}
	return &Service{deps: deps}, nil
}

// Register monta o serviço e pendura as rotas.
func Register(ctx context.Context, mux *http.ServeMux, deps Deps) (*Service, error) {
	s, err := New(ctx, deps)
	if err != nil {
		return nil, err
	}
	a := deps.Auth
	mux.HandleFunc("POST /api/v1/student/checkin", kit.RequireStudent(a, s.post))
	mux.HandleFunc("GET /api/v1/student/checkin", kit.RequireStudent(a, s.latest))
	mux.HandleFunc("GET /api/v1/students/{id}/checkins", kit.RequireOwnedStudent(a, s.list))
	return s, nil
}

// Send grava, registra o evento e avisa o treinador.
func (s *Service) Send(ctx context.Context, st kit.Student, in Input) (Checkin, error) {
	if err := in.Validate(); err != nil {
		return Checkin{}, err
	}
	now := s.deps.Now()
	res, err := s.deps.DB.ExecContext(ctx, "INSERT INTO checkins(student_id, at, humor, energia, dor, nota) VALUES (?,?,?,?,?,?)",
		st.ID, kit.TS(now), in.Humor, in.Energia, in.Dor, in.Nota)
	if err != nil {
		return Checkin{}, err
	}
	id, _ := res.LastInsertId()
	c := Checkin{ID: id, At: kit.Out(now), Humor: in.Humor, Energia: in.Energia, Dor: in.Dor, Nota: in.Nota, Alerta: NeedsAttention(in.Humor, in.Dor)}
	detail := map[string]any{"humor": in.Humor, "energia": in.Energia, "dor": in.Dor, "alerta": c.Alerta}
	if err := s.deps.Activity.Record(ctx, st.ID, "checkin", now, detail); err != nil {
		return Checkin{}, err
	}
	title, p := Message(st.FirstName(), in)
	err = s.deps.Notifier.Notify(ctx, kit.Notification{TrainerID: st.TrainerID, StudentID: st.ID, Kind: "checkin",
		Title: title, Body: in.Nota, Priority: p, Data: detail})
	return c, err
}

// List devolve os check-ins mais novos primeiro.
func (s *Service) List(ctx context.Context, studentID int64, limit int) ([]Checkin, error) {
	rows, err := s.deps.DB.QueryContext(ctx, `SELECT id, at, humor, energia, dor, nota FROM checkins
		WHERE student_id = ? ORDER BY at DESC, id DESC LIMIT ?`, studentID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Checkin{}
	for rows.Next() {
		var c Checkin
		var at string
		var en sql.NullInt64
		if err := rows.Scan(&c.ID, &at, &c.Humor, &en, &c.Dor, &c.Nota); err != nil {
			return nil, err
		}
		if t, err := kit.ParseTS(at); err == nil {
			c.At = kit.Out(t)
		}
		if en.Valid {
			v := int(en.Int64)
			c.Energia = &v
		}
		c.Alerta = NeedsAttention(c.Humor, c.Dor)
		out = append(out, c)
	}
	return out, rows.Err()
}

// Summary resume os últimos 7 dias para o treinador.
type Summary struct {
	MediaHumor7d *float64 `json:"media_humor_7d"`
	Alertas7d    int      `json:"alertas_7d"`
}

// Summarize é pura: média de humor e alertas desde "since".
func Summarize(cs []Checkin, since time.Time) Summary {
	var sum, n int
	var out Summary
	for _, c := range cs {
		t, err := time.Parse(time.RFC3339, c.At)
		if err != nil || t.Before(since) {
			continue
		}
		sum += c.Humor
		n++
		if c.Alerta {
			out.Alertas7d++
		}
	}
	if n > 0 {
		m := kit.Round(float64(sum)/float64(n), 1)
		out.MediaHumor7d = &m
	}
	return out
}

func (s *Service) post(w http.ResponseWriter, r *http.Request, st kit.Student) {
	var in Input
	if !kit.ReadJSON(w, r, &in) {
		return
	}
	c, err := s.Send(r.Context(), st, in)
	var ve validationError
	if errors.As(err, &ve) {
		kit.WriteErr(w, 400, ve.Error())
		return
	} else if err != nil {
		kit.Internal(w, err)
		return
	}
	kit.WriteJSON(w, 201, map[string]any{"ok": true, "checkin": c})
}

func (s *Service) latest(w http.ResponseWriter, r *http.Request, st kit.Student) {
	cs, err := s.List(r.Context(), st.ID, kit.QueryInt(r, "limit", 10, 1, 100))
	if err != nil {
		kit.Internal(w, err)
		return
	}
	var last *Checkin
	if len(cs) > 0 {
		last = &cs[0]
	}
	kit.WriteJSON(w, 200, map[string]any{"checkin": last, "checkins": cs})
}

func (s *Service) list(w http.ResponseWriter, r *http.Request, st kit.Student) {
	cs, err := s.List(r.Context(), st.ID, kit.QueryInt(r, "limit", 30, 1, 200))
	if err != nil {
		kit.Internal(w, err)
		return
	}
	sum := Summarize(cs, s.deps.Now().Add(-7*24*time.Hour))
	kit.WriteJSON(w, 200, map[string]any{"checkins": cs, "media_humor_7d": sum.MediaHumor7d, "alertas_7d": sum.Alertas7d})
}
