package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// ---------- tipos flexíveis ----------

// FlexString aceita número ou texto no JSON ("8-12", 10, "20 kg", 22.5) e devolve texto.
type FlexString string

func (f *FlexString) UnmarshalJSON(b []byte) error {
	b = bytes.TrimSpace(b)
	if len(b) == 0 || string(b) == "null" {
		*f = ""
		return nil
	}
	if b[0] == '"' {
		var s string
		if err := json.Unmarshal(b, &s); err != nil {
			return err
		}
		*f = FlexString(strings.TrimSpace(s))
		return nil
	}
	var n json.Number
	if err := json.Unmarshal(b, &n); err != nil {
		return err
	}
	*f = FlexString(n.String())
	return nil
}

// FlexInt aceita número ou texto numérico ("3", 3); texto vazio vira 0.
type FlexInt int

func (f *FlexInt) UnmarshalJSON(b []byte) error {
	var s FlexString
	if err := s.UnmarshalJSON(b); err != nil {
		return err
	}
	if s == "" {
		*f = 0
		return nil
	}
	v, err := strconv.ParseFloat(string(s), 64)
	if err != nil {
		return errors.New("número inválido: " + string(s))
	}
	*f = FlexInt(int(v))
	return nil
}

type Exercise struct {
	Name  string     `json:"name"`
	Sets  FlexInt    `json:"sets"`
	Reps  FlexString `json:"reps"`
	Load  FlexString `json:"load"`
	RestS FlexInt    `json:"rest_s"`
	Notes string     `json:"notes"`
}

type PlanDay struct {
	Name      string     `json:"name"`
	Exercises []Exercise `json:"exercises"`
}

type Plan struct {
	ID        int64     `json:"id"`
	StudentID int64     `json:"student_id"`
	Title     string    `json:"title"`
	Notes     string    `json:"notes"`
	Days      []PlanDay `json:"days"`
	Active    bool      `json:"active"`
	CreatedAt string    `json:"created_at"`
	UpdatedAt string    `json:"updated_at"`
}

type planInput struct {
	Title  *string   `json:"title"`
	Notes  *string   `json:"notes"`
	Days   []PlanDay `json:"days"`
	Active *bool     `json:"active"`
}

func cleanDays(days []PlanDay) ([]PlanDay, string) {
	out := []PlanDay{}
	for i, d := range days {
		d.Name = strings.TrimSpace(d.Name)
		if d.Name == "" {
			d.Name = "Treino " + string(rune('A'+i%26))
		}
		ex := []Exercise{}
		for _, e := range d.Exercises {
			e.Name = strings.TrimSpace(e.Name)
			e.Notes = strings.TrimSpace(e.Notes)
			if e.Name == "" {
				continue
			}
			if e.Sets < 0 || e.RestS < 0 {
				return nil, "séries e descanso não podem ser negativos"
			}
			ex = append(ex, e)
		}
		d.Exercises = ex
		out = append(out, d)
	}
	return out, ""
}

const planCols = "id, student_id, title, notes, days_json, active, created_at, updated_at"

func scanPlan(sc interface{ Scan(...any) error }) (*Plan, error) {
	p := &Plan{}
	var raw, created, updated string
	if err := sc.Scan(&p.ID, &p.StudentID, &p.Title, &p.Notes, &raw, &p.Active, &created, &updated); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(raw), &p.Days); err != nil {
		return nil, err
	}
	if p.Days == nil {
		p.Days = []PlanDay{}
	}
	p.CreatedAt, p.UpdatedAt = outTS(created), outTS(updated)
	return p, nil
}

func (a *App) plansOf(studentID int64) ([]Plan, error) {
	rows, err := a.db.Query("SELECT "+planCols+" FROM plans WHERE student_id = ? ORDER BY active DESC, id DESC", studentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Plan{}
	for rows.Next() {
		p, err := scanPlan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *p)
	}
	return out, rows.Err()
}

func (a *App) activePlan(studentID int64) (*Plan, error) {
	p, err := scanPlan(a.db.QueryRow("SELECT "+planCols+" FROM plans WHERE student_id = ? AND active = 1 ORDER BY id DESC LIMIT 1", studentID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return p, err
}

// Uma ficha ativa por aluno: ativar uma desativa as outras.
func (a *App) setOnlyActive(studentID, planID int64) error {
	_, err := a.db.Exec("UPDATE plans SET active = (id = ?) WHERE student_id = ?", planID, studentID)
	return err
}

func (a *App) listPlans(w http.ResponseWriter, r *http.Request) {
	s, ok := a.ownedStudent(w, r, "id")
	if !ok {
		return
	}
	list, err := a.plansOf(s.ID)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, list)
}

func (a *App) createPlan(w http.ResponseWriter, r *http.Request) {
	s, ok := a.ownedStudent(w, r, "id")
	if !ok {
		return
	}
	var in planInput
	if !readJSON(w, r, &in) {
		return
	}
	if in.Title == nil || strings.TrimSpace(*in.Title) == "" {
		writeErr(w, 400, "dê um título para a ficha")
		return
	}
	days, msg := cleanDays(in.Days)
	if msg != "" {
		writeErr(w, 400, msg)
		return
	}
	notes := ""
	if in.Notes != nil {
		notes = strings.TrimSpace(*in.Notes)
	}
	active := in.Active == nil || *in.Active
	raw, _ := json.Marshal(days)
	now := ts(a.now())
	res, err := a.db.Exec("INSERT INTO plans(student_id, trainer_id, title, notes, days_json, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
		s.ID, trainerID(r), strings.TrimSpace(*in.Title), notes, string(raw), active, now, now)
	if err != nil {
		internal(w, err)
		return
	}
	id, _ := res.LastInsertId()
	if active {
		if err := a.setOnlyActive(s.ID, id); err != nil {
			internal(w, err)
			return
		}
	}
	p, err := scanPlan(a.db.QueryRow("SELECT "+planCols+" FROM plans WHERE id = ?", id))
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 201, p)
}

// ownedPlan devolve a ficha se o aluno dela pertence ao treinador logado.
func (a *App) ownedPlan(w http.ResponseWriter, r *http.Request) (*Plan, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeErr(w, 400, "id de ficha inválido")
		return nil, false
	}
	p, err := scanPlan(a.db.QueryRow("SELECT p.id, p.student_id, p.title, p.notes, p.days_json, p.active, p.created_at, p.updated_at FROM plans p JOIN students s ON s.id = p.student_id WHERE p.id = ? AND s.trainer_id = ?", id, trainerID(r)))
	if errors.Is(err, sql.ErrNoRows) {
		writeErr(w, 404, "ficha não encontrada")
		return nil, false
	} else if err != nil {
		internal(w, err)
		return nil, false
	}
	return p, true
}

func (a *App) getPlan(w http.ResponseWriter, r *http.Request) {
	if p, ok := a.ownedPlan(w, r); ok {
		writeJSON(w, 200, p)
	}
}

func (a *App) putPlan(w http.ResponseWriter, r *http.Request) {
	p, ok := a.ownedPlan(w, r)
	if !ok {
		return
	}
	var in planInput
	if !readJSON(w, r, &in) {
		return
	}
	if in.Title != nil {
		if strings.TrimSpace(*in.Title) == "" {
			writeErr(w, 400, "o título da ficha não pode ficar vazio")
			return
		}
		p.Title = strings.TrimSpace(*in.Title)
	}
	if in.Notes != nil {
		p.Notes = strings.TrimSpace(*in.Notes)
	}
	if in.Days != nil {
		days, msg := cleanDays(in.Days)
		if msg != "" {
			writeErr(w, 400, msg)
			return
		}
		p.Days = days
	}
	if in.Active != nil {
		p.Active = *in.Active
	}
	raw, _ := json.Marshal(p.Days)
	if _, err := a.db.Exec("UPDATE plans SET title = ?, notes = ?, days_json = ?, active = ?, updated_at = ? WHERE id = ?",
		p.Title, p.Notes, string(raw), p.Active, ts(a.now()), p.ID); err != nil {
		internal(w, err)
		return
	}
	if p.Active {
		if err := a.setOnlyActive(p.StudentID, p.ID); err != nil {
			internal(w, err)
			return
		}
	}
	np, err := scanPlan(a.db.QueryRow("SELECT "+planCols+" FROM plans WHERE id = ?", p.ID))
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, np)
}

func (a *App) deletePlan(w http.ResponseWriter, r *http.Request) {
	p, ok := a.ownedPlan(w, r)
	if !ok {
		return
	}
	if _, err := a.db.Exec("DELETE FROM plans WHERE id = ?", p.ID); err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "deleted": p.ID})
}

// ---------- lado do aluno (token do aluno) ----------

const studentKey ctxKey = 2

func studentID(r *http.Request) int64 { return r.Context().Value(studentKey).(int64) }

func (a *App) studentAuth(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		tok, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		var id int64
		err := a.db.QueryRow("SELECT student_id FROM student_tokens WHERE token = ?", strings.TrimSpace(tok)).Scan(&id)
		if err != nil {
			writeErr(w, 401, "entre com seu e-mail e código de convite")
			return
		}
		h(w, r.WithContext(context.WithValue(r.Context(), studentKey, id)))
	}
}

type StudentProfile struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Email     string `json:"email"`
	Phone     string `json:"phone"`
	Goal      string `json:"goal"`
	Birthdate string `json:"birthdate"`
	CreatedAt string `json:"created_at"`
}

func (a *App) studentProfile(id int64) (*StudentProfile, map[string]any, error) {
	s := &StudentProfile{}
	var tName, tEmail, tCref string
	err := a.db.QueryRow(`SELECT s.id, s.name, s.email, s.phone, s.goal, s.birthdate, s.created_at, t.name, t.email, t.cref
		FROM students s JOIN trainers t ON t.id = s.trainer_id WHERE s.id = ?`, id).
		Scan(&s.ID, &s.Name, &s.Email, &s.Phone, &s.Goal, &s.Birthdate, &s.CreatedAt, &tName, &tEmail, &tCref)
	if err != nil {
		return nil, nil, err
	}
	s.CreatedAt = outTS(s.CreatedAt)
	if tName == "" {
		tName = tEmail
	}
	return s, map[string]any{"name": tName, "cref": tCref}, nil
}

func (a *App) studentMe(w http.ResponseWriter, r *http.Request) {
	id := studentID(r)
	s, trainer, err := a.studentProfile(id)
	if err != nil {
		internal(w, err)
		return
	}
	plan, err := a.activePlan(id)
	if err != nil {
		internal(w, err)
		return
	}
	days := 365
	if v, err := strconv.Atoi(r.URL.Query().Get("days")); err == nil && v > 0 {
		days = min(v, 1000)
	}
	act, err := a.activityFor(id, days)
	if err != nil {
		internal(w, err)
		return
	}
	var total, last7 int
	weekAgo := ts(a.now().Add(-7 * 24 * time.Hour))
	_ = a.db.QueryRow("SELECT COUNT(*), COUNT(CASE WHEN at >= ? THEN 1 END) FROM events WHERE student_id = ? AND kind = 'workout'", weekAgo, id).Scan(&total, &last7)
	writeJSON(w, 200, map[string]any{
		"student":     s,
		"trainer":     trainer,
		"active_plan": plan,
		"activity":    act,
		"stats":       map[string]int{"workouts_total": total, "workouts_last_7d": last7},
	})
}

type exerciseDone struct {
	Name     string     `json:"name"`
	SetsDone FlexInt    `json:"sets_done"`
	Reps     FlexString `json:"reps"`
	Load     FlexString `json:"load"`
}

// O aluno registra um treino. Corpo opcional: {plan_day, exercises_done:[{name, sets_done, reps, load}]}.
func (a *App) studentWorkout(w http.ResponseWriter, r *http.Request) {
	id := studentID(r)
	var in struct {
		PlanDay       string         `json:"plan_day"`
		ExercisesDone []exerciseDone `json:"exercises_done"`
		Kind          string         `json:"kind"`     // "forca" (padrão) ou "cardio"
		Modality      string         `json:"modality"` // cardio: esteira, bike, corrida...
		Minutes       FlexInt        `json:"minutes"`
		DistanceKm    FlexString     `json:"distance_km"`
	}
	if r.ContentLength != 0 {
		body := http.MaxBytesReader(w, r.Body, 1<<20)
		dec := json.NewDecoder(body)
		if err := dec.Decode(&in); err != nil && err.Error() != "EOF" {
			writeErr(w, 400, "JSON inválido no corpo da requisição")
			return
		}
	}
	var detail map[string]any
	done := []exerciseDone{}
	for _, e := range in.ExercisesDone {
		e.Name = strings.TrimSpace(e.Name)
		if e.Name != "" {
			done = append(done, e)
		}
	}
	if k := strings.ToLower(strings.TrimSpace(in.Kind)); k == "cardio" {
		if in.Minutes < 0 || in.Minutes > 600 {
			writeErr(w, 400, "duração do cardio inválida (use minutos entre 1 e 600)")
			return
		}
		detail = map[string]any{"kind": "cardio", "modality": strings.TrimSpace(in.Modality), "minutes": int(in.Minutes)}
		if d := strings.TrimSpace(string(in.DistanceKm)); d != "" {
			detail["distance_km"] = d
		}
	} else if strings.TrimSpace(in.PlanDay) != "" || len(done) > 0 {
		detail = map[string]any{"plan_day": strings.TrimSpace(in.PlanDay), "exercises_done": done}
		if p, _ := a.activePlan(id); p != nil {
			detail["plan_id"] = p.ID
			detail["plan_title"] = p.Title
		}
	}
	now := a.now()
	if err := a.addEventDetail(id, "workout", now, detail); err != nil {
		internal(w, err)
		return
	}
	ev := Event{At: now.In(loc).Format(time.RFC3339), Kind: "workout"}
	if detail != nil {
		ev.Detail, _ = json.Marshal(detail)
	}
	writeJSON(w, 201, map[string]any{"ok": true, "event": ev})
}

// Portabilidade: o histórico é do aluno; ele baixa tudo em JSON.
func (a *App) studentExport(w http.ResponseWriter, r *http.Request) {
	id := studentID(r)
	s, trainer, err := a.studentProfile(id)
	if err != nil {
		internal(w, err)
		return
	}
	plans, err := a.plansOf(id)
	if err != nil {
		internal(w, err)
		return
	}
	var an *Anamnese
	var raw, src, at string
	if err := a.db.QueryRow("SELECT answers_json, source, imported_at FROM anamneses WHERE student_id = ?", id).Scan(&raw, &src, &at); err == nil {
		an = &Anamnese{Source: src, ImportedAt: outTS(at)}
		_ = json.Unmarshal([]byte(raw), &an.Answers)
	}
	events, err := a.eventsSince(id, "")
	if err != nil {
		internal(w, err)
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="meu-historico-rep-tracker.json"`)
	writeJSON(w, 200, map[string]any{
		"format":      "rep-tracker-export/v1",
		"exported_at": a.now().In(loc).Format(time.RFC3339),
		"student":     s,
		"trainer":     trainer,
		"anamnese":    an,
		"plans":       plans,
		"events":      events,
	})
}
