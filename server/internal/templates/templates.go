// Package templates guarda os modelos de treino do personal ("Meus treinos") e
// copia um modelo para a ficha de um aluno. A ficha é uma cópia: editar o modelo
// depois não mexe na ficha, e editar a ficha não mexe no modelo.
package templates

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"rep-tracker/server/internal/platform/kit"
)

// Deps do domínio: só interfaces e um relógio.
type Deps struct {
	DB   kit.DB
	Auth kit.Auth
	Now  func() time.Time
}

// Service é a regra de negócio dos modelos.
type Service struct {
	deps  Deps
	store store
}

// New monta o serviço (o schema vem das migrações em server/migrations).
func New(ctx context.Context, deps Deps) (*Service, error) {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Service{deps: deps, store: store{db: deps.DB}}, nil
}

// Register monta o serviço e pendura as rotas.
func Register(ctx context.Context, mux *http.ServeMux, deps Deps) (*Service, error) {
	s, err := New(ctx, deps)
	if err != nil {
		return nil, err
	}
	s.Routes(mux)
	return s, nil
}

// Limites de validação.
const (
	maxTitle     = 80
	maxDays      = 14
	maxExercises = 30
)

// Exercise tem o mesmo formato JSON de um exercício da ficha (plans.days_json).
type Exercise struct {
	Name  string `json:"name"`
	Sets  int    `json:"sets"`
	Reps  string `json:"reps"`
	Load  string `json:"load"`
	RestS int    `json:"rest_s"`
	Notes string `json:"notes"`
}

// Day é um dia de treino (Treino A, Superior...).
type Day struct {
	Name      string     `json:"name"`
	Exercises []Exercise `json:"exercises"`
}

func (d *Day) UnmarshalJSON(data []byte) error {
	return kit.DecodeDay(data, &d.Name, &d.Exercises, func(name string, sets int, reps string) Exercise {
		return Exercise{Name: name, Sets: sets, Reps: reps}
	})
}

// Template é um modelo como sai na API.
type Template struct {
	ID        int64  `json:"id"`
	Title     string `json:"title"`
	Notes     string `json:"notes"`
	Frequency int    `json:"frequency"` // treinos por semana (2 a 6); 0 = não informado
	Split     string `json:"split"`     // rótulo da divisão: ABC, Upper/Lower, PPL...
	Days      []Day  `json:"days"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

// Input é o corpo de POST/PUT. Campos ausentes no PUT ficam como estão.
type Input struct {
	Title     *string `json:"title"`
	Notes     *string `json:"notes"`
	Frequency *int    `json:"frequency"`
	Split     *string `json:"split"`
	Days      *[]Day  `json:"days"`
}

// Applied é o resultado de aplicar um modelo.
type Applied struct {
	PlanID    int64  `json:"plan_id"`
	StudentID int64  `json:"student_id"`
	Title     string `json:"title"`
}

type validationError string

func (v validationError) Error() string { return string(v) }

// clean valida e normaliza os dias (nomes sem espaço, exercícios sem nome descartados).
func clean(days []Day) ([]Day, error) {
	if len(days) > maxDays {
		return nil, validationError("no máximo 14 dias por modelo")
	}
	out := make([]Day, 0, len(days))
	for i, d := range days {
		d.Name = strings.TrimSpace(d.Name)
		if d.Name == "" {
			d.Name = "Treino " + string(rune('A'+i%26))
		}
		ex := make([]Exercise, 0, len(d.Exercises))
		for _, e := range d.Exercises {
			e.Name = strings.TrimSpace(e.Name)
			if e.Name == "" {
				continue
			}
			if e.Sets < 0 || e.RestS < 0 {
				return nil, validationError("séries e descanso não podem ser negativos")
			}
			e.Reps, e.Load, e.Notes = strings.TrimSpace(e.Reps), strings.TrimSpace(e.Load), strings.TrimSpace(e.Notes)
			ex = append(ex, e)
		}
		if len(ex) > maxExercises {
			return nil, validationError("no máximo 30 exercícios por dia")
		}
		d.Exercises = ex
		out = append(out, d)
	}
	return out, nil
}

// checkSplit aplica a regra de rotina da ficha (kit.CheckSchedule) com erro de validação.
func checkSplit(freq int, split string) (string, error) {
	split, err := kit.CheckSchedule(freq, split)
	if err != nil {
		return "", validationError(err.Error())
	}
	return split, nil
}

func checkTitle(t string) (string, error) {
	t = strings.TrimSpace(t)
	if t == "" {
		return "", validationError("dê um nome ao modelo")
	}
	if len([]rune(t)) > maxTitle {
		return "", validationError("nome com no máximo 80 caracteres")
	}
	return t, nil
}

// List devolve os modelos do treinador (mais antigo primeiro). Na primeira vez
// planta os modelos padrão; se o treinador apagar todos, não voltam.
func (s *Service) List(ctx context.Context, trainerID int64) ([]Template, error) {
	if err := s.seedOnce(ctx, trainerID); err != nil {
		return nil, err
	}
	return s.store.list(ctx, trainerID)
}

func (s *Service) seedOnce(ctx context.Context, trainerID int64) error {
	first, err := s.store.markSeeded(ctx, trainerID)
	if err != nil || !first {
		return err
	}
	at := s.deps.Now()
	for _, d := range defaults() {
		if _, err := s.store.insert(ctx, trainerID, row{d.Title, d.Notes, d.Frequency, d.Split, d.Days}, at); err != nil {
			return err
		}
	}
	return nil
}

// Create cria um modelo novo.
func (s *Service) Create(ctx context.Context, trainerID int64, in Input) (*Template, error) {
	if in.Title == nil {
		return nil, validationError("dê um nome ao modelo")
	}
	title, err := checkTitle(*in.Title)
	if err != nil {
		return nil, err
	}
	var days []Day
	if in.Days != nil {
		days = *in.Days
	}
	days, err = clean(days)
	if err != nil {
		return nil, err
	}
	notes := ""
	if in.Notes != nil {
		notes = strings.TrimSpace(*in.Notes)
	}
	freq, split := 0, ""
	if in.Frequency != nil {
		freq = *in.Frequency
	}
	if in.Split != nil {
		split = *in.Split
	}
	if split, err = checkSplit(freq, split); err != nil {
		return nil, err
	}
	if err := s.seedOnce(ctx, trainerID); err != nil { // o primeiro modelo próprio não pode impedir os padrão
		return nil, err
	}
	id, err := s.store.insert(ctx, trainerID, row{title, notes, freq, split, days}, s.deps.Now())
	if err != nil {
		return nil, err
	}
	return s.store.get(ctx, trainerID, id)
}

// Get devolve um modelo do treinador (kit.ErrNotFound se não for dele).
func (s *Service) Get(ctx context.Context, trainerID, id int64) (*Template, error) {
	return s.store.get(ctx, trainerID, id)
}

// Update altera só o que veio no corpo.
func (s *Service) Update(ctx context.Context, trainerID, id int64, in Input) (*Template, error) {
	t, err := s.store.get(ctx, trainerID, id)
	if err != nil {
		return nil, err
	}
	if in.Title != nil {
		if t.Title, err = checkTitle(*in.Title); err != nil {
			return nil, err
		}
	}
	if in.Notes != nil {
		t.Notes = strings.TrimSpace(*in.Notes)
	}
	if in.Frequency != nil || in.Split != nil {
		freq, split := t.Frequency, t.Split
		if in.Frequency != nil {
			freq = *in.Frequency
		}
		if in.Split != nil {
			split = *in.Split
		}
		if t.Split, err = checkSplit(freq, split); err != nil {
			return nil, err
		}
		t.Frequency = freq
	}
	if in.Days != nil {
		if t.Days, err = clean(*in.Days); err != nil {
			return nil, err
		}
	}
	if err := s.store.update(ctx, trainerID, t, s.deps.Now()); err != nil {
		return nil, err
	}
	return s.store.get(ctx, trainerID, id)
}

// Delete apaga um modelo. Fichas já copiadas não mudam.
func (s *Service) Delete(ctx context.Context, trainerID, id int64) error {
	return s.store.delete(ctx, trainerID, id)
}

// Apply copia o modelo para uma ficha nova e ativa do aluno (as outras ficam inativas).
func (s *Service) Apply(ctx context.Context, trainerID, id, studentID int64) (*Applied, error) {
	t, err := s.store.get(ctx, trainerID, id)
	if err != nil {
		return nil, err
	}
	if _, err := s.deps.Auth.StudentOf(ctx, trainerID, studentID); err != nil {
		return nil, err
	}
	raw, err := json.Marshal(t.Days) // serializar é a cópia: a ficha não compartilha nada com o modelo
	if err != nil {
		return nil, err
	}
	planID, err := s.store.insertPlan(ctx, trainerID, studentID, t, string(raw), s.deps.Now())
	if err != nil {
		return nil, err
	}
	return &Applied{PlanID: planID, StudentID: studentID, Title: t.Title}, nil
}

// ---------- HTTP ----------

// Routes pendura as rotas HTTP do domínio.
func (s *Service) Routes(mux *http.ServeMux) {
	a := s.deps.Auth
	mux.HandleFunc("GET /api/v1/plan-templates", kit.RequireTrainer(a, s.list))
	mux.HandleFunc("POST /api/v1/plan-templates", kit.RequireTrainer(a, s.create))
	mux.HandleFunc("GET /api/v1/plan-templates/{id}", kit.RequireTrainer(a, s.get))
	mux.HandleFunc("PUT /api/v1/plan-templates/{id}", kit.RequireTrainer(a, s.update))
	mux.HandleFunc("DELETE /api/v1/plan-templates/{id}", kit.RequireTrainer(a, s.remove))
	mux.HandleFunc("POST /api/v1/plan-templates/{id}/apply", kit.RequireTrainer(a, s.apply))
}

func (s *Service) fail(w http.ResponseWriter, err error) {
	var ve validationError
	switch {
	case errors.As(err, &ve):
		kit.WriteErr(w, http.StatusBadRequest, ve.Error())
	case errors.Is(err, kit.ErrNotFound):
		kit.WriteErr(w, http.StatusNotFound, "não encontrado")
	default:
		kit.Internal(w, err)
	}
}

func (s *Service) list(w http.ResponseWriter, r *http.Request, trainerID int64) {
	ts, err := s.List(r.Context(), trainerID)
	if err != nil {
		s.fail(w, err)
		return
	}
	kit.WriteJSON(w, http.StatusOK, ts)
}

func (s *Service) create(w http.ResponseWriter, r *http.Request, trainerID int64) {
	var in Input
	if !kit.ReadJSON(w, r, &in) {
		return
	}
	t, err := s.Create(r.Context(), trainerID, in)
	if err != nil {
		s.fail(w, err)
		return
	}
	kit.WriteJSON(w, http.StatusCreated, t)
}

func (s *Service) get(w http.ResponseWriter, r *http.Request, trainerID int64) {
	id, ok := kit.PathID(r, "id")
	if !ok {
		kit.WriteErr(w, http.StatusBadRequest, "id inválido")
		return
	}
	t, err := s.Get(r.Context(), trainerID, id)
	if err != nil {
		s.fail(w, err)
		return
	}
	kit.WriteJSON(w, http.StatusOK, t)
}

func (s *Service) update(w http.ResponseWriter, r *http.Request, trainerID int64) {
	id, ok := kit.PathID(r, "id")
	if !ok {
		kit.WriteErr(w, http.StatusBadRequest, "id inválido")
		return
	}
	var in Input
	if !kit.ReadJSON(w, r, &in) {
		return
	}
	t, err := s.Update(r.Context(), trainerID, id, in)
	if err != nil {
		s.fail(w, err)
		return
	}
	kit.WriteJSON(w, http.StatusOK, t)
}

func (s *Service) remove(w http.ResponseWriter, r *http.Request, trainerID int64) {
	id, ok := kit.PathID(r, "id")
	if !ok {
		kit.WriteErr(w, http.StatusBadRequest, "id inválido")
		return
	}
	if err := s.Delete(r.Context(), trainerID, id); err != nil {
		s.fail(w, err)
		return
	}
	kit.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Service) apply(w http.ResponseWriter, r *http.Request, trainerID int64) {
	id, ok := kit.PathID(r, "id")
	if !ok {
		kit.WriteErr(w, http.StatusBadRequest, "id inválido")
		return
	}
	var in struct {
		StudentID json.Number `json:"student_id"`
	}
	if !kit.ReadJSON(w, r, &in) {
		return
	}
	sid, err := strconv.ParseInt(in.StudentID.String(), 10, 64)
	if err != nil || sid <= 0 {
		kit.WriteErr(w, http.StatusBadRequest, "informe student_id")
		return
	}
	got, err := s.Apply(r.Context(), trainerID, id, sid)
	if err != nil {
		s.fail(w, err)
		return
	}
	kit.WriteJSON(w, http.StatusCreated, got)
}
