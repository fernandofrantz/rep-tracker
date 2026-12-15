package sessions

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"strconv"
	"strings"
	"time"

	"rep-tracker/server/internal/platform/kit"
)

// Tipo da sessão.
type Tipo string

const (
	Musculacao Tipo = "musculacao"
	Cardio     Tipo = "cardio"
)

// StartInput é o corpo de POST /student/sessions/start.
type StartInput struct {
	PlanID *int64 `json:"plan_id"`
	Day    string `json:"day"`
	Tipo   Tipo   `json:"tipo"`
}

// FinishInput é o corpo (opcional) de POST /student/sessions/{id}/finish.
type FinishInput struct {
	ExercisesDone json.RawMessage `json:"exercises_done"`
	Modality      string          `json:"modality"`
	Minutes       *int            `json:"minutes"`
	DistanceKm    *float64        `json:"distance_km"`
	AvgHR         *int            `json:"avg_hr_bpm"`
	Nota          string          `json:"nota"`
}

// Session como sai na API.
type Session struct {
	ID            int64           `json:"id"`
	PlanID        *int64          `json:"plan_id"`
	Day           string          `json:"day"`
	Tipo          Tipo            `json:"tipo"`
	StartedAt     string          `json:"started_at"`
	LastActivity  string          `json:"last_activity_at"`
	EndedAt       *string         `json:"ended_at"`
	DurationMin   *int            `json:"duracao_min"`
	AutoEncerrada bool            `json:"auto_encerrada"`
	Motivo        string          `json:"motivo,omitempty"`
	Modality      string          `json:"modality,omitempty"`
	Minutes       *int            `json:"minutes,omitempty"`
	DistanceKm    *float64        `json:"distance_km,omitempty"`
	AvgHR         *int            `json:"avg_hr_bpm,omitempty"`
	ExercisesDone json.RawMessage `json:"exercises_done,omitempty"`
	Nota          string          `json:"nota,omitempty"`
}

type validationError string

func (v validationError) Error() string { return string(v) }

var errNotFound = errors.New("sessão não encontrada")

func (in *StartInput) Validate() error {
	in.Day = strings.TrimSpace(in.Day)
	if in.Tipo == "" {
		in.Tipo = Musculacao
	}
	if in.Tipo != Musculacao && in.Tipo != Cardio {
		return validationError("tipo deve ser \"musculacao\" ou \"cardio\"")
	}
	if len([]rune(in.Day)) > 80 {
		return validationError("day com no máximo 80 caracteres")
	}
	return nil
}

func (in *FinishInput) Validate() error {
	in.Modality, in.Nota = strings.TrimSpace(in.Modality), strings.TrimSpace(in.Nota)
	switch {
	case in.Minutes != nil && (*in.Minutes < 1 || *in.Minutes > 600):
		return validationError("minutes entre 1 e 600")
	case in.DistanceKm != nil && (*in.DistanceKm <= 0 || *in.DistanceKm > 300):
		return validationError("distance_km entre 0 e 300")
	case in.AvgHR != nil && (*in.AvgHR < 30 || *in.AvgHR > 240):
		return validationError("avg_hr_bpm entre 30 e 240")
	case len([]rune(in.Nota)) > 500:
		return validationError("nota com no máximo 500 caracteres")
	}
	return nil
}

// WorkoutLogger grava o treino concluído na linha do tempo (heatmap/insights),
// no mesmo formato de POST /student/workout. Implementado no main.
type WorkoutLogger interface {
	LogWorkout(ctx context.Context, studentID int64, at time.Time, detail map[string]any) error
}

// Deps do domínio.
type Deps struct {
	DB      kit.DB
	Auth    kit.Auth
	Workout WorkoutLogger
	Now     func() time.Time
	Policy  Policy // zero = DefaultPolicy
}

// Service é a regra de negócio, sem HTTP.
type Service struct {
	deps Deps
	p    Policy
}

const schema = `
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
	p := deps.Policy
	if p == (Policy{}) {
		p = DefaultPolicy()
	}
	if err := Migrate(ctx, deps.DB); err != nil {
		return nil, err
	}
	return &Service{deps: deps, p: p}, nil
}

// row é o estado interno (tempos como time.Time).
type row struct {
	id, studentID    int64
	planID           *int64
	day              string
	tipo             Tipo
	started, last    time.Time
	ended            *time.Time
	auto             bool
	motivo, modality string
	minutes, avgHR   *int
	distance         *float64
	exercises        json.RawMessage
	nota             string
}

const cols = "id, student_id, plan_id, day, tipo, started_at, last_activity_at, ended_at, auto_encerrada, motivo, modality, minutes, distance_km, avg_hr_bpm, exercises_json, nota"

func scan(sc interface{ Scan(...any) error }) (row, error) {
	var r row
	var plan, minutes, hr sql.NullInt64
	var dist sql.NullFloat64
	var started, last string
	var ended, ex sql.NullString
	if err := sc.Scan(&r.id, &r.studentID, &plan, &r.day, &r.tipo, &started, &last, &ended, &r.auto, &r.motivo, &r.modality, &minutes, &dist, &hr, &ex, &r.nota); err != nil {
		return r, err
	}
	r.started, _ = kit.ParseTS(started)
	r.last, _ = kit.ParseTS(last)
	if ended.Valid {
		t, _ := kit.ParseTS(ended.String)
		r.ended = &t
	}
	if plan.Valid {
		r.planID = &plan.Int64
	}
	if minutes.Valid {
		v := int(minutes.Int64)
		r.minutes = &v
	}
	if hr.Valid {
		v := int(hr.Int64)
		r.avgHR = &v
	}
	if dist.Valid {
		r.distance = &dist.Float64
	}
	if ex.Valid && ex.String != "" {
		r.exercises = json.RawMessage(ex.String)
	}
	return r, nil
}

func (r row) out() Session {
	s := Session{ID: r.id, PlanID: r.planID, Day: r.day, Tipo: r.tipo, StartedAt: kit.Out(r.started), LastActivity: kit.Out(r.last),
		AutoEncerrada: r.auto, Motivo: r.motivo, Modality: r.modality, Minutes: r.minutes, DistanceKm: r.distance, AvgHR: r.avgHR,
		ExercisesDone: r.exercises, Nota: r.nota}
	if r.ended != nil {
		e := kit.Out(*r.ended)
		s.EndedAt = &e
		m := r.durationMin()
		s.DurationMin = &m
	}
	return s
}

// durationMin é a duração em minutos de uma sessão encerrada.
// Regra: se o aluno informou minutes (cardio), vale o que ele informou;
// senão, o tempo entre início e fim.
func (r row) durationMin() int {
	if r.minutes != nil {
		return *r.minutes
	}
	if r.ended == nil {
		return 0
	}
	return int(r.ended.Sub(r.started).Round(time.Minute) / time.Minute)
}

func (s *Service) open(ctx context.Context, studentID int64) ([]row, error) {
	q := "SELECT " + cols + " FROM workout_sessions WHERE ended_at IS NULL"
	args := []any{}
	if studentID > 0 {
		q += " AND student_id = ?"
		args = append(args, studentID)
	}
	rows, err := s.deps.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []row
	for rows.Next() {
		r, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Service) get(ctx context.Context, studentID, id int64) (row, error) {
	r, err := scan(s.deps.DB.QueryRowContext(ctx, "SELECT "+cols+" FROM workout_sessions WHERE id = ? AND student_id = ?", id, studentID))
	if errors.Is(err, sql.ErrNoRows) {
		return r, errNotFound
	}
	return r, err
}

// countsAsWorkout diz se a sessão encerrada entra na linha do tempo (heatmap,
// insights, relatório semanal) como treino.
//
// Não contam: a substituída quando o aluno começou outra sessão (nova_sessao) e
// a musculação encerrada sozinha sem nenhum exercício registrado. Cardio
// esquecido conta, porque o próprio tempo aberto já é a atividade.
func (r row) countsAsWorkout() bool {
	if r.motivo == MotivoNovaSessao || r.motivo == MotivoDescartada {
		return false
	}
	if r.tipo == Musculacao && r.auto && !hasExercises(r.exercises) {
		return false
	}
	return true
}

func hasExercises(raw json.RawMessage) bool {
	var list []json.RawMessage
	return len(raw) > 0 && json.Unmarshal(raw, &list) == nil && len(list) > 0
}

// close grava o fim e, se foi treino de verdade, loga na linha do tempo.
func (s *Service) close(ctx context.Context, r row, end time.Time, motivo string, auto bool, in FinishInput) (row, error) {
	r.ended, r.motivo, r.auto = &end, motivo, auto
	if in.Modality != "" {
		r.modality = in.Modality
	}
	if in.Minutes != nil {
		r.minutes = in.Minutes
	}
	if in.DistanceKm != nil {
		r.distance = in.DistanceKm
	}
	if in.AvgHR != nil {
		r.avgHR = in.AvgHR
	}
	if len(in.ExercisesDone) > 0 && string(in.ExercisesDone) != "null" {
		r.exercises = in.ExercisesDone
	}
	if in.Nota != "" {
		r.nota = in.Nota
	}
	var ex any
	if len(r.exercises) > 0 {
		ex = string(r.exercises)
	}
	res, err := s.deps.DB.ExecContext(ctx, `UPDATE workout_sessions SET ended_at = ?, auto_encerrada = ?, motivo = ?, modality = ?,
		minutes = ?, distance_km = ?, avg_hr_bpm = ?, exercises_json = ?, nota = ? WHERE id = ? AND ended_at IS NULL`,
		kit.TS(end), r.auto, motivo, r.modality, r.minutes, r.distance, r.avgHR, ex, r.nota, r.id)
	if err != nil {
		return r, err
	}
	if n, err := res.RowsAffected(); err != nil {
		return r, err
	} else if n == 0 {
		return s.get(ctx, r.studentID, r.id) // outro caminho já fechou: não loga duas vezes
	}
	if !r.countsAsWorkout() {
		return r, nil
	}
	return r, s.deps.Workout.LogWorkout(ctx, r.studentID, end, WorkoutDetail(r))
}

// WorkoutDetail é o detalhe do evento "workout" no formato de POST /student/workout
// (cardio: kind/modality/minutes/distance_km; musculação: plan_day/exercises_done/plan_id),
// mais os campos da sessão.
func WorkoutDetail(r row) map[string]any {
	d := map[string]any{"session_id": r.id, "tipo": string(r.tipo), "duracao_min": r.durationMin(), "auto_encerrada": r.auto}
	if r.tipo == Cardio {
		d["kind"] = "cardio"
		d["modality"] = r.modality
		d["minutes"] = r.durationMin()
		if r.distance != nil {
			d["distance_km"] = strconv.FormatFloat(kit.Round(*r.distance, 2), 'f', -1, 64)
		}
		if r.avgHR != nil {
			d["avg_hr_bpm"] = *r.avgHR
		}
		return d
	}
	d["plan_day"] = r.day
	if r.planID != nil {
		d["plan_id"] = *r.planID
	}
	if len(r.exercises) > 0 {
		d["exercises_done"] = r.exercises
	} else {
		d["exercises_done"] = []any{}
	}
	return d
}

// CloseStale fecha as sessões abertas que estouraram a política (studentID 0 = todos).
func (s *Service) CloseStale(ctx context.Context, studentID int64) (int, error) {
	open, err := s.open(ctx, studentID)
	if err != nil {
		return 0, err
	}
	now, n := s.deps.Now(), 0
	for _, r := range open {
		if end, motivo, ok := s.p.AutoClose(r.started, r.last, now); ok {
			if _, err := s.close(ctx, r, end, motivo, true, FinishInput{}); err != nil {
				return n, err
			}
			n++
		}
	}
	return n, nil
}

// Run é o zelador: fecha sessões esquecidas a cada intervalo até o ctx acabar.
func (s *Service) Run(ctx context.Context, every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if n, err := s.CloseStale(ctx, 0); err != nil {
				log.Printf("sessions: zelador: %v", err)
			} else if n > 0 {
				log.Printf("sessions: %d sessão(ões) encerrada(s) automaticamente", n)
			}
		}
	}
}

// Start abre uma sessão; a que estiver aberta fecha como "nova_sessao".
func (s *Service) Start(ctx context.Context, st kit.Student, in StartInput) (Session, *Session, error) {
	if err := in.Validate(); err != nil {
		return Session{}, nil, err
	}
	if err := s.checkPlan(ctx, st.ID, in.PlanID); err != nil {
		return Session{}, nil, err
	}
	if _, err := s.CloseStale(ctx, st.ID); err != nil {
		return Session{}, nil, err
	}
	now := s.deps.Now()
	open, err := s.open(ctx, st.ID)
	if err != nil {
		return Session{}, nil, err
	}
	var closed *Session
	for _, r := range open {
		c, err := s.close(ctx, r, s.p.CapEnd(r.started, r.last, now), MotivoNovaSessao, true, FinishInput{})
		if err != nil {
			return Session{}, nil, err
		}
		o := c.out()
		closed = &o
	}
	res, err := s.deps.DB.ExecContext(ctx, "INSERT INTO workout_sessions(student_id, plan_id, day, tipo, started_at, last_activity_at) VALUES (?,?,?,?,?,?)",
		st.ID, in.PlanID, in.Day, string(in.Tipo), kit.TS(now), kit.TS(now))
	if err != nil {
		return Session{}, nil, err
	}
	id, _ := res.LastInsertId()
	r, err := s.get(ctx, st.ID, id)
	return r.out(), closed, err
}

// Ping marca atividade (série concluída, tela aberta) e adia o encerramento.
func (s *Service) Ping(ctx context.Context, st kit.Student, id int64) (Session, error) {
	if _, err := s.CloseStale(ctx, st.ID); err != nil {
		return Session{}, err
	}
	r, err := s.get(ctx, st.ID, id)
	if err != nil {
		return Session{}, err
	}
	if r.ended == nil {
		now := s.deps.Now()
		if _, err := s.deps.DB.ExecContext(ctx, "UPDATE workout_sessions SET last_activity_at = ? WHERE id = ?", kit.TS(now), id); err != nil {
			return Session{}, err
		}
		r.last = now
	}
	return r.out(), nil
}

// Finish encerra; se já tinha estourado a política, vale o fim automático.
func (s *Service) Finish(ctx context.Context, st kit.Student, id int64, in FinishInput) (Session, error) {
	if err := in.Validate(); err != nil {
		return Session{}, err
	}
	r, err := s.get(ctx, st.ID, id)
	if err != nil {
		return Session{}, err
	}
	if r.ended != nil {
		return Session{}, validationError("essa sessão já foi encerrada")
	}
	end, motivo, auto := s.p.Finish(r.started, r.last, s.deps.Now())
	c, err := s.close(ctx, r, end, motivo, auto, in)
	return c.out(), err
}

// Cancel descarta a sessão aberta ("Descartar" no app): fecha sem gravar
// treino na linha do tempo e some do histórico e do resumo.
func (s *Service) Cancel(ctx context.Context, st kit.Student, id int64) (Session, error) {
	r, err := s.get(ctx, st.ID, id)
	if err != nil {
		return Session{}, err
	}
	if r.ended != nil {
		return Session{}, validationError("essa sessão já foi encerrada")
	}
	end := s.p.CapEnd(r.started, r.last, s.deps.Now())
	if _, err := s.deps.DB.ExecContext(ctx, "UPDATE workout_sessions SET ended_at = ?, motivo = ? WHERE id = ? AND ended_at IS NULL",
		kit.TS(end), MotivoDescartada, id); err != nil {
		return Session{}, err
	}
	r.ended, r.motivo = &end, MotivoDescartada
	return r.out(), nil
}

// Active devolve a sessão aberta (depois de fechar as esquecidas) ou nil.
func (s *Service) Active(ctx context.Context, studentID int64) (*Session, error) {
	if _, err := s.CloseStale(ctx, studentID); err != nil {
		return nil, err
	}
	open, err := s.open(ctx, studentID)
	if err != nil || len(open) == 0 {
		return nil, err
	}
	o := open[0].out()
	return &o, nil
}

// History devolve sessões encerradas desde "since", mais novas primeiro.
func (s *Service) History(ctx context.Context, studentID int64, since time.Time, limit int) ([]Session, error) {
	if _, err := s.CloseStale(ctx, studentID); err != nil {
		return nil, err
	}
	rows, err := s.deps.DB.QueryContext(ctx, "SELECT "+cols+` FROM workout_sessions
		WHERE student_id = ? AND ended_at IS NOT NULL AND motivo != 'descartada' AND started_at >= ? ORDER BY started_at DESC LIMIT ?`, studentID, kit.TS(since), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Session{}
	for rows.Next() {
		r, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, r.out())
	}
	return out, rows.Err()
}
