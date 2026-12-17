// Package plans cuida das fichas de treino e da área do aluno (me, treino, exportação).
package plans

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"rep-tracker/server/internal/activity"
	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/students"
)

// Owner diz se um aluno pertence ao treinador logado.
type Owner interface {
	OwnedStudent(w http.ResponseWriter, r *http.Request, param string) (int64, bool)
}

// Activity é o que as fichas precisam do histórico de eventos.
type Activity interface {
	ActivityFor(studentID int64, days int) (*activity.Activity, error)
	EventsSince(studentID int64, since string) ([]activity.Event, error)
	AddEventDetail(studentID int64, kind string, at time.Time, detail map[string]any) error
}

type Service struct {
	db       *sql.DB
	now      func() time.Time
	owner    Owner
	activity Activity
	videos   VideoLookup
	library  Library
	notify   kit.Notifier
}

func New(db *sql.DB, now func() time.Time, owner Owner, act Activity) *Service {
	return &Service{db: db, now: now, owner: owner, activity: act}
}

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

	ExerciseID     *int64 `json:"exercise_id,omitempty"`     // só leitura
	VideoURL       string `json:"video_url,omitempty"`       // só leitura
	VideoThumb     string `json:"video_thumb,omitempty"`     // só leitura
	VideoRequested bool   `json:"video_requested,omitempty"` // só leitura (o aluno já pediu vídeo)
}

type PlanDay struct {
	Name      string     `json:"name"`
	Exercises []Exercise `json:"exercises"`
}

func (d *PlanDay) UnmarshalJSON(data []byte) error {
	return kit.DecodeDay(data, &d.Name, &d.Exercises, func(name string, sets int, reps string) Exercise {
		return Exercise{Name: name, Sets: FlexInt(sets), Reps: FlexString(reps)}
	})
}

type Plan struct {
	ID        int64     `json:"id"`
	StudentID int64     `json:"student_id"`
	Title     string    `json:"title"`
	Notes     string    `json:"notes"`
	Frequency int       `json:"frequency"` // treinos por semana (0 = não informado)
	Split     string    `json:"split"`     // divisão: ABC, PPL, Upper/Lower...
	Days      []PlanDay `json:"days"`
	Active    bool      `json:"active"`
	CreatedAt string    `json:"created_at"`
	UpdatedAt string    `json:"updated_at"`
}

type planInput struct {
	Title     *string   `json:"title"`
	Notes     *string   `json:"notes"`
	Days      []PlanDay `json:"days"`
	Active    *bool     `json:"active"`
	Frequency *int      `json:"frequency"`
	Split     *string   `json:"split"`
}

// schedule aplica frequência e divisão do corpo sobre os valores atuais.
func (in planInput) schedule(freq int, split string) (int, string, error) {
	if in.Frequency != nil {
		freq = *in.Frequency
	}
	if in.Split != nil {
		split = *in.Split
	}
	split, err := kit.CheckSchedule(freq, split)
	return freq, split, err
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
	stripVideos(out)
	return out, ""
}

const planCols = "id, student_id, title, notes, frequency, split, days_json, active, created_at, updated_at"

func scanPlan(sc interface{ Scan(...any) error }) (*Plan, error) {
	p := &Plan{}
	var raw, created, updated string
	if err := sc.Scan(&p.ID, &p.StudentID, &p.Title, &p.Notes, &p.Frequency, &p.Split, &raw, &p.Active, &created, &updated); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(raw), &p.Days); err != nil {
		return nil, err
	}
	if p.Days == nil {
		p.Days = []PlanDay{}
	}
	p.CreatedAt, p.UpdatedAt = clock.OutTS(created), clock.OutTS(updated)
	return p, nil
}

func (s *Service) plansOf(studentID int64) ([]Plan, error) {
	rows, err := s.db.Query("SELECT "+planCols+" FROM plans WHERE student_id = ? ORDER BY active DESC, id DESC", studentID)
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

func (s *Service) ActivePlan(studentID int64) (*Plan, error) {
	p, err := scanPlan(s.db.QueryRow("SELECT "+planCols+" FROM plans WHERE student_id = ? AND active = TRUE ORDER BY id DESC LIMIT 1", studentID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return p, err
}

// Uma ficha ativa por aluno: ativar uma desativa as outras.
func (s *Service) setOnlyActive(studentID, planID int64) error {
	_, err := s.db.Exec("UPDATE plans SET active = (id = ?) WHERE student_id = ?", planID, studentID)
	return err
}

func (s *Service) ListPlans(w http.ResponseWriter, r *http.Request) {
	sid, ok := s.owner.OwnedStudent(w, r, "id")
	if !ok {
		return
	}
	list, err := s.plansOf(sid)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, s.withVideosList(list))
}

func (s *Service) CreatePlan(w http.ResponseWriter, r *http.Request) {
	sid, ok := s.owner.OwnedStudent(w, r, "id")
	if !ok {
		return
	}
	var in planInput
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	if in.Title == nil || strings.TrimSpace(*in.Title) == "" {
		httpx.WriteErr(w, 400, "dê um título para a ficha")
		return
	}
	days, msg := cleanDays(in.Days)
	if msg != "" {
		httpx.WriteErr(w, 400, msg)
		return
	}
	notes := ""
	if in.Notes != nil {
		notes = strings.TrimSpace(*in.Notes)
	}
	freq, split, err := in.schedule(0, "")
	if err != nil {
		httpx.WriteErr(w, 400, err.Error())
		return
	}
	active := in.Active == nil || *in.Active
	raw, _ := json.Marshal(days)
	now := clock.TS(s.now())
	var id int64
	err = s.db.QueryRow("INSERT INTO plans(student_id, trainer_id, title, notes, frequency, split, days_json, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id",
		sid, auth.TrainerID(r), strings.TrimSpace(*in.Title), notes, freq, split, string(raw), active, now, now).Scan(&id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	if active {
		if err := s.setOnlyActive(sid, id); err != nil {
			httpx.Internal(w, err)
			return
		}
	}
	p, err := scanPlan(s.db.QueryRow("SELECT "+planCols+" FROM plans WHERE id = ?", id))
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 201, s.withVideos(p, false))
}

// ownedPlan devolve a ficha se o aluno dela pertence ao treinador logado.
func (s *Service) OwnedPlan(w http.ResponseWriter, r *http.Request) (*Plan, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpx.WriteErr(w, 400, "id de ficha inválido")
		return nil, false
	}
	p, err := scanPlan(s.db.QueryRow("SELECT p.id, p.student_id, p.title, p.notes, p.frequency, p.split, p.days_json, p.active, p.created_at, p.updated_at FROM plans p JOIN students s ON s.id = p.student_id WHERE p.id = ? AND s.trainer_id = ?", id, auth.TrainerID(r)))
	if errors.Is(err, sql.ErrNoRows) {
		httpx.WriteErr(w, 404, "ficha não encontrada")
		return nil, false
	} else if err != nil {
		httpx.Internal(w, err)
		return nil, false
	}
	return p, true
}

func (s *Service) GetPlan(w http.ResponseWriter, r *http.Request) {
	if p, ok := s.OwnedPlan(w, r); ok {
		httpx.WriteJSON(w, 200, s.withVideos(p, false))
	}
}

func (s *Service) PutPlan(w http.ResponseWriter, r *http.Request) {
	p, ok := s.OwnedPlan(w, r)
	if !ok {
		return
	}
	var in planInput
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	if in.Title != nil {
		if strings.TrimSpace(*in.Title) == "" {
			httpx.WriteErr(w, 400, "o título da ficha não pode ficar vazio")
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
			httpx.WriteErr(w, 400, msg)
			return
		}
		p.Days = days
	}
	if in.Active != nil {
		p.Active = *in.Active
	}
	var err error
	if p.Frequency, p.Split, err = in.schedule(p.Frequency, p.Split); err != nil {
		httpx.WriteErr(w, 400, err.Error())
		return
	}
	raw, _ := json.Marshal(p.Days)
	if _, err := s.db.Exec("UPDATE plans SET title = ?, notes = ?, frequency = ?, split = ?, days_json = ?, active = ?, updated_at = ? WHERE id = ?",
		p.Title, p.Notes, p.Frequency, p.Split, string(raw), p.Active, clock.TS(s.now()), p.ID); err != nil {
		httpx.Internal(w, err)
		return
	}
	if p.Active {
		if err := s.setOnlyActive(p.StudentID, p.ID); err != nil {
			httpx.Internal(w, err)
			return
		}
	}
	np, err := scanPlan(s.db.QueryRow("SELECT "+planCols+" FROM plans WHERE id = ?", p.ID))
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, s.withVideos(np, false))
}

func (s *Service) DeletePlan(w http.ResponseWriter, r *http.Request) {
	p, ok := s.OwnedPlan(w, r)
	if !ok {
		return
	}
	if _, err := s.db.Exec("DELETE FROM plans WHERE id = ?", p.ID); err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, map[string]any{"ok": true, "deleted": p.ID})
}

// ---------- lado do aluno (token do aluno) ----------

func (svc *Service) StudentProfile(id int64) (*students.StudentProfile, map[string]any, error) {
	prof := &students.StudentProfile{}
	var tName, tEmail, tCref string
	err := svc.db.QueryRow(`SELECT s.id, s.name, s.email, s.phone, s.goal, s.birthdate, s.created_at, t.name, t.email, t.cref
		FROM students s JOIN trainers t ON t.id = s.trainer_id WHERE s.id = ?`, id).
		Scan(&prof.ID, &prof.Name, &prof.Email, &prof.Phone, &prof.Goal, &prof.Birthdate, &prof.CreatedAt, &tName, &tEmail, &tCref)
	if err != nil {
		return nil, nil, err
	}
	prof.CreatedAt = clock.OutTS(prof.CreatedAt)
	if tName == "" {
		tName = tEmail
	}
	return prof, map[string]any{"name": tName, "cref": tCref}, nil
}

func (s *Service) StudentMe(w http.ResponseWriter, r *http.Request) {
	id := auth.StudentID(r)
	prof, trainer, err := s.StudentProfile(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	plan, err := s.ActivePlan(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	days := 365
	if v, err := strconv.Atoi(r.URL.Query().Get("days")); err == nil && v > 0 {
		days = min(v, 1000)
	}
	act, err := s.activity.ActivityFor(id, days)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	var total, last7 int
	weekAgo := clock.TS(s.now().Add(-7 * 24 * time.Hour))
	_ = s.db.QueryRow("SELECT COUNT(*), COUNT(CASE WHEN at >= ? THEN 1 END) FROM events WHERE student_id = ? AND kind = 'workout'", weekAgo, id).Scan(&total, &last7)
	httpx.WriteJSON(w, 200, map[string]any{
		"student":     prof,
		"trainer":     trainer,
		"active_plan": s.withVideos(plan, true),
		"activity":    act,
		"stats":       map[string]int{"workouts_total": total, "workouts_last_7d": last7},
	})
}

type exerciseDone struct {
	Name     string     `json:"name"`
	SetsDone FlexInt    `json:"sets_done"`
	Reps     FlexString `json:"reps"`
	Load     FlexString `json:"load"`
	Cam      *camCount  `json:"cam,omitempty"`
}

// camCount é o que a câmera do app do aluno contou num exercício: reps (ou segundos,
// nas posições seguradas) por série, repetições válidas e a nota média da execução.
type camCount struct {
	Reps  []int `json:"reps"`
	Secs  []int `json:"secs,omitempty"`
	Valid int   `json:"valid"`
	Score *int  `json:"score,omitempty"`
}

func (c *camCount) valid() bool {
	ok := func(xs []int) bool {
		if len(xs) > 50 {
			return false
		}
		for _, x := range xs {
			if x < 0 || x > 1000 {
				return false
			}
		}
		return true
	}
	return ok(c.Reps) && ok(c.Secs) && c.Valid >= 0 && (c.Score == nil || (*c.Score >= 0 && *c.Score <= 100))
}

// O aluno registra um treino. Corpo opcional: {plan_day, exercises_done:[{name, sets_done, reps, load}]}.
func (s *Service) StudentWorkout(w http.ResponseWriter, r *http.Request) {
	id := auth.StudentID(r)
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
			httpx.WriteErr(w, 400, "JSON inválido no corpo da requisição")
			return
		}
	}
	var detail map[string]any
	done := []exerciseDone{}
	for _, e := range in.ExercisesDone {
		e.Name = strings.TrimSpace(e.Name)
		if e.Cam != nil && !e.Cam.valid() {
			httpx.WriteErr(w, 400, "contagem da câmera inválida")
			return
		}
		if e.Name != "" {
			done = append(done, e)
		}
	}
	if k := strings.ToLower(strings.TrimSpace(in.Kind)); k == "cardio" {
		if in.Minutes < 0 || in.Minutes > 600 {
			httpx.WriteErr(w, 400, "duração do cardio inválida (use minutos entre 1 e 600)")
			return
		}
		detail = map[string]any{"kind": "cardio", "modality": strings.TrimSpace(in.Modality), "minutes": int(in.Minutes)}
		if d := strings.TrimSpace(string(in.DistanceKm)); d != "" {
			detail["distance_km"] = d
		}
	} else if strings.TrimSpace(in.PlanDay) != "" || len(done) > 0 {
		detail = map[string]any{"plan_day": strings.TrimSpace(in.PlanDay), "exercises_done": done}
		if p, _ := s.ActivePlan(id); p != nil {
			detail["plan_id"] = p.ID
			detail["plan_title"] = p.Title
		}
	}
	now := s.now()
	if err := s.activity.AddEventDetail(id, "workout", now, detail); err != nil {
		httpx.Internal(w, err)
		return
	}
	ev := activity.Event{At: now.In(clock.Loc).Format(time.RFC3339), Kind: "workout"}
	if detail != nil {
		ev.Detail, _ = json.Marshal(detail)
	}
	httpx.WriteJSON(w, 201, map[string]any{"ok": true, "event": ev})
}

// Portabilidade: o histórico é do aluno; ele baixa tudo em JSON.
func (s *Service) StudentExport(w http.ResponseWriter, r *http.Request) {
	id := auth.StudentID(r)
	prof, trainer, err := s.StudentProfile(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	plans, err := s.plansOf(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	var an *students.Anamnese
	var raw, src, at string
	if err := s.db.QueryRow("SELECT answers_json, source, imported_at FROM anamneses WHERE student_id = ?", id).Scan(&raw, &src, &at); err == nil {
		an = &students.Anamnese{Source: src, ImportedAt: clock.OutTS(at)}
		_ = json.Unmarshal([]byte(raw), &an.Answers)
	}
	events, err := s.activity.EventsSince(id, "")
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="meu-historico-rep-tracker.json"`)
	httpx.WriteJSON(w, 200, map[string]any{
		"format":      "rep-tracker-export/v1",
		"exported_at": s.now().In(clock.Loc).Format(time.RFC3339),
		"student":     prof,
		"trainer":     trainer,
		"anamnese":    an,
		"plans": func() []Plan {
			o := make([]Plan, len(plans))
			for i := range plans {
				o[i] = *s.withVideos(&plans[i], true)
			}
			return o
		}(),
		"events": events,
	})
}

var kgRe = regexp.MustCompile(`^\s*(\d+(?:[.,]\d+)?)`)

func kgOf(s string) (float64, bool) {
	m := kgRe.FindStringSubmatch(s)
	if m == nil {
		return 0, false
	}
	v, err := strconv.ParseFloat(strings.Replace(m[1], ",", ".", 1), 64)
	return v, err == nil
}

// PATCH /plans/{id}/exercises            {day, idx, load}   (corpo)
// PATCH /plans/{id}/exercises/{idx}      {load, day?}       (idx na rota)
func (s *Service) PatchPlanExercise(w http.ResponseWriter, r *http.Request) {
	p, ok := s.OwnedPlan(w, r)
	if !ok {
		return
	}
	var in struct {
		Day  *int       `json:"day"`
		Idx  *int       `json:"idx"`
		Load FlexString `json:"load"`
		// Opcionais: o que a tela viu (ex.: a sugestão de carga). Se a ficha mudou desde então, 409.
		Exercise *string     `json:"exercise"`
		From     *FlexString `json:"from"`
	}
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	day := 0
	if in.Day != nil {
		day = *in.Day
	}
	idx := -1
	if v := r.PathValue("idx"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil {
			httpx.WriteErr(w, 400, "índice do exercício inválido")
			return
		}
		idx = n
	} else if in.Idx != nil {
		idx = *in.Idx
	}
	if strings.TrimSpace(string(in.Load)) == "" {
		httpx.WriteErr(w, 400, "informe a nova carga")
		return
	}
	if day < 0 || day >= len(p.Days) {
		httpx.WriteErr(w, 400, "dia da ficha inexistente")
		return
	}
	if idx < 0 || idx >= len(p.Days[day].Exercises) {
		httpx.WriteErr(w, 400, "exercício inexistente nesse dia")
		return
	}
	ex := &p.Days[day].Exercises[idx]
	if (in.Exercise != nil && strings.TrimSpace(*in.Exercise) != ex.Name) ||
		(in.From != nil && strings.TrimSpace(string(*in.From)) != strings.TrimSpace(string(ex.Load))) {
		httpx.WriteErr(w, http.StatusConflict, "a ficha mudou desde que a tela abriu; atualize e confira a carga")
		return
	}
	newLoad := string(in.Load)
	// Número puro herda a unidade da carga anterior ("40 kg" -> "45 kg").
	if _, err := strconv.ParseFloat(strings.Replace(newLoad, ",", ".", 1), 64); err == nil {
		if strings.HasSuffix(strings.ToLower(strings.TrimSpace(string(ex.Load))), "kg") {
			newLoad += " kg"
		}
	}
	old := string(ex.Load)
	ex.Load = FlexString(newLoad)
	raw, _ := json.Marshal(p.Days)
	if _, err := s.db.Exec("UPDATE plans SET days_json = ?, updated_at = ? WHERE id = ?", string(raw), clock.TS(s.now()), p.ID); err != nil {
		httpx.Internal(w, err)
		return
	}
	detail := map[string]any{"plan_id": p.ID, "plan_title": p.Title, "day": day, "idx": idx, "exercise": ex.Name, "old": old, "new": newLoad}
	if v, ok := kgOf(old); ok {
		detail["old_kg"] = v
	}
	if v, ok := kgOf(newLoad); ok {
		detail["new_kg"] = v
	}
	if err := s.activity.AddEventDetail(p.StudentID, "load_change", s.now(), detail); err != nil {
		httpx.Internal(w, err)
		return
	}
	np, err := scanPlan(s.db.QueryRow("SELECT "+planCols+" FROM plans WHERE id = ?", p.ID))
	if errors.Is(err, sql.ErrNoRows) || err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, s.withVideos(np, false))
}
