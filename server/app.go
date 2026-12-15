package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
)

type App struct {
	db   *sql.DB
	root string
	now  func() time.Time
}

func NewApp(dbPath, root string) (*App, error) {
	db, err := openDB(dbPath)
	if err != nil {
		return nil, err
	}
	return &App{db: db, root: root, now: time.Now}, nil
}

func (a *App) Close() error { return a.db.Close() }

type ctxKey int

const trainerKey ctxKey = 1

func (a *App) Handler() http.Handler {
	mux := http.NewServeMux()
	// Treinador: conta
	mux.HandleFunc("POST /api/v1/auth/signup", a.signup)
	mux.HandleFunc("POST /api/v1/auth/login", a.login)
	mux.HandleFunc("GET /api/v1/me", a.auth(a.getMe))
	mux.HandleFunc("PUT /api/v1/me", a.auth(a.putMe))
	// Treinador: alunos
	mux.HandleFunc("GET /api/v1/students", a.auth(a.listStudents))
	mux.HandleFunc("POST /api/v1/students", a.auth(a.createStudent))
	mux.HandleFunc("GET /api/v1/students/{id}", a.auth(a.getStudent))
	mux.HandleFunc("GET /api/v1/students/{id}/activity", a.auth(a.activity))
	mux.HandleFunc("PUT /api/v1/students/{id}/anamnese", a.auth(a.putAnamnese))
	mux.HandleFunc("POST /api/v1/anamnese/import", a.auth(a.importAnamnese))
	// Lado do aluno (sem auth de treinador)
	mux.HandleFunc("POST /api/v1/student/login", a.studentLogin)
	mux.HandleFunc("POST /api/v1/student/workout", a.studentAuth(a.studentWorkout))
	mux.HandleFunc("GET /api/v1/student/me", a.studentAuth(a.studentMe))
	mux.HandleFunc("GET /api/v1/student/export", a.studentAuth(a.studentExport))
	mux.HandleFunc("GET /api/v1/student/anamnese", a.studentAuth(a.studentAnamneseGet))
	mux.HandleFunc("POST /api/v1/student/anamnese", a.studentAuth(a.studentAnamnesePost))
	// Fichas de treino
	mux.HandleFunc("GET /api/v1/students/{id}/plans", a.auth(a.listPlans))
	mux.HandleFunc("POST /api/v1/students/{id}/plans", a.auth(a.createPlan))
	mux.HandleFunc("GET /api/v1/plans/{id}", a.auth(a.getPlan))
	mux.HandleFunc("PUT /api/v1/plans/{id}", a.auth(a.putPlan))
	mux.HandleFunc("DELETE /api/v1/plans/{id}", a.auth(a.deletePlan))
	mux.HandleFunc("PATCH /api/v1/plans/{id}/exercises", a.auth(a.patchPlanExercise))
	mux.HandleFunc("PATCH /api/v1/plans/{id}/exercises/{idx}", a.auth(a.patchPlanExercise))
	// Biblioteca de exercícios
	mux.HandleFunc("GET /api/v1/exercises", a.auth(a.listExercises))
	mux.HandleFunc("GET /api/v1/exercises/grupos", a.auth(a.listGrupos))
	mux.HandleFunc("POST /api/v1/exercises", a.auth(a.createExercise))
	// Demo
	mux.HandleFunc("GET /api/v1/dev/outbox", a.optAuth(a.outbox))
	mux.HandleFunc("POST /api/v1/dev/seed/{studentId}", a.optAuth(a.seed))
	a.registerInsights(mux) // insights, CRM, IA e Forms (insights.go)
	mux.HandleFunc("GET /api/v1/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeErr(w, 404, "rota não encontrada")
	})
	// Site estático (raiz do repo). Esconde o próprio servidor e o .git.
	static := http.FileServer(http.Dir(a.root))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		p := path.Clean("/" + r.URL.Path)
		if p == "/server" || strings.HasPrefix(p, "/server/") || strings.HasPrefix(p, "/.git") || strings.HasPrefix(p, "/.env") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		static.ServeHTTP(w, r)
	})
	return logMW(cors(mux))
}

// ---------- middlewares e helpers ----------

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type statusWriter struct {
	http.ResponseWriter
	code int
}

func (s *statusWriter) WriteHeader(c int) { s.code = c; s.ResponseWriter.WriteHeader(c) }

func logMW(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			next.ServeHTTP(w, r)
			return
		}
		sw := &statusWriter{ResponseWriter: w, code: 200}
		start := time.Now()
		next.ServeHTTP(sw, r)
		log.Printf("%s %s -> %d (%s)", r.Method, r.URL.Path, sw.code, time.Since(start).Round(time.Millisecond))
	})
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

func internal(w http.ResponseWriter, err error) {
	log.Printf("erro interno: %v", err)
	writeErr(w, 500, "erro interno no servidor")
}

func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 5<<20)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeErr(w, 400, "JSON inválido no corpo da requisição")
		return false
	}
	return true
}

func randHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}

const inviteAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // sem 0/O/1/I

func inviteCode() string {
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	for i := range b {
		b[i] = inviteAlphabet[int(b[i])%len(inviteAlphabet)]
	}
	return string(b)
}

func normEmail(s string) string { return strings.ToLower(strings.TrimSpace(s)) }

func validEmail(s string) bool {
	at := strings.Index(s, "@")
	return at > 0 && at < len(s)-1 && !strings.ContainsAny(s, " \t")
}

func trainerID(r *http.Request) int64 { return r.Context().Value(trainerKey).(int64) }

func (a *App) auth(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		tok, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		tok = strings.TrimSpace(tok)
		if !ok || tok == "" {
			writeErr(w, 401, "faça login: envie Authorization: Bearer <token>")
			return
		}
		var id int64
		err := a.db.QueryRow("SELECT trainer_id FROM trainer_tokens WHERE token = ?", tok).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			writeErr(w, 401, "sessão inválida ou expirada, faça login de novo")
			return
		} else if err != nil {
			internal(w, err)
			return
		}
		h(w, r.WithContext(context.WithValue(r.Context(), trainerKey, id)))
	}
}

// ---------- treinador ----------

type Trainer struct {
	ID        int64  `json:"id"`
	Email     string `json:"email"`
	Name      string `json:"name"`
	Cref      string `json:"cref"`
	Phone     string `json:"phone"`
	CreatedAt string `json:"created_at"`
}

func (a *App) loadTrainer(id int64) (*Trainer, error) {
	t := &Trainer{}
	err := a.db.QueryRow("SELECT id, email, name, cref, phone, created_at FROM trainers WHERE id = ?", id).
		Scan(&t.ID, &t.Email, &t.Name, &t.Cref, &t.Phone, &t.CreatedAt)
	if err != nil {
		return nil, err
	}
	t.CreatedAt = outTS(t.CreatedAt)
	return t, nil
}

func (a *App) newTrainerToken(id int64) (string, error) {
	tok := randHex(32)
	_, err := a.db.Exec("INSERT INTO trainer_tokens(token, trainer_id, created_at) VALUES (?,?,?)", tok, id, ts(a.now()))
	return tok, err
}

type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (a *App) signup(w http.ResponseWriter, r *http.Request) {
	var in credentials
	if !readJSON(w, r, &in) {
		return
	}
	email := normEmail(in.Email)
	if !validEmail(email) {
		writeErr(w, 400, "e-mail inválido")
		return
	}
	if len(in.Password) < 6 {
		writeErr(w, 400, "a senha precisa ter pelo menos 6 caracteres")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		internal(w, err)
		return
	}
	res, err := a.db.Exec("INSERT INTO trainers(email, password_hash, created_at) VALUES (?,?,?)", email, string(hash), ts(a.now()))
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			writeErr(w, 409, "já existe uma conta com esse e-mail")
			return
		}
		internal(w, err)
		return
	}
	id, _ := res.LastInsertId()
	tok, err := a.newTrainerToken(id)
	if err != nil {
		internal(w, err)
		return
	}
	t, err := a.loadTrainer(id)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 201, map[string]any{"token": tok, "trainer": t})
}

func (a *App) login(w http.ResponseWriter, r *http.Request) {
	var in credentials
	if !readJSON(w, r, &in) {
		return
	}
	var id int64
	var hash string
	err := a.db.QueryRow("SELECT id, password_hash FROM trainers WHERE email = ?", normEmail(in.Email)).Scan(&id, &hash)
	if err == nil {
		err = bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password))
	}
	if err != nil {
		writeErr(w, 401, "e-mail ou senha incorretos")
		return
	}
	tok, err := a.newTrainerToken(id)
	if err != nil {
		internal(w, err)
		return
	}
	t, err := a.loadTrainer(id)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"token": tok, "trainer": t})
}

func (a *App) getMe(w http.ResponseWriter, r *http.Request) {
	t, err := a.loadTrainer(trainerID(r))
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, t)
}

func (a *App) putMe(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name  *string `json:"name"`
		Cref  *string `json:"cref"`
		Phone *string `json:"phone"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	id := trainerID(r)
	if in.Name != nil {
		name := strings.TrimSpace(*in.Name)
		if name == "" {
			writeErr(w, 400, "o nome não pode ficar vazio")
			return
		}
		if _, err := a.db.Exec("UPDATE trainers SET name = ? WHERE id = ?", name, id); err != nil {
			internal(w, err)
			return
		}
	}
	if in.Cref != nil {
		if _, err := a.db.Exec("UPDATE trainers SET cref = ? WHERE id = ?", strings.TrimSpace(*in.Cref), id); err != nil {
			internal(w, err)
			return
		}
	}
	if in.Phone != nil {
		if _, err := a.db.Exec("UPDATE trainers SET phone = ? WHERE id = ?", strings.TrimSpace(*in.Phone), id); err != nil {
			internal(w, err)
			return
		}
	}
	a.getMe(w, r)
}

// ---------- alunos ----------

type Student struct {
	ID          int64   `json:"id"`
	Name        string  `json:"name"`
	Email       string  `json:"email"`
	Phone       string  `json:"phone"`
	Goal        string  `json:"goal"`
	Birthdate   string  `json:"birthdate"`
	CreatedAt   string  `json:"created_at"`
	InviteCode  string  `json:"invite_code"`
	LastSeenAt  *string `json:"last_seen_at"`
	TotalLogins int     `json:"total_logins"`
	Logins7d    int     `json:"logins_last_7d"`
	HasAnamnese bool    `json:"has_anamnese"`
}

const studentSelect = `
SELECT s.id, s.name, s.email, s.phone, s.goal, s.birthdate, s.created_at, s.invite_code,
	(SELECT MAX(at) FROM events e WHERE e.student_id = s.id AND e.kind = 'login'),
	(SELECT COUNT(*) FROM events e WHERE e.student_id = s.id AND e.kind = 'login'),
	(SELECT COUNT(*) FROM events e WHERE e.student_id = s.id AND e.kind = 'login' AND e.at >= ?),
	EXISTS(SELECT 1 FROM anamneses an WHERE an.student_id = s.id)
FROM students s`

func (a *App) queryStudents(where string, args ...any) ([]Student, error) {
	weekAgo := ts(a.now().Add(-7 * 24 * time.Hour))
	rows, err := a.db.Query(studentSelect+" "+where, append([]any{weekAgo}, args...)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Student{}
	for rows.Next() {
		var s Student
		var last sql.NullString
		if err := rows.Scan(&s.ID, &s.Name, &s.Email, &s.Phone, &s.Goal, &s.Birthdate, &s.CreatedAt, &s.InviteCode,
			&last, &s.TotalLogins, &s.Logins7d, &s.HasAnamnese); err != nil {
			return nil, err
		}
		s.CreatedAt = outTS(s.CreatedAt)
		if last.Valid {
			v := outTS(last.String)
			s.LastSeenAt = &v
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// ownedStudent devolve o aluno se ele pertence ao treinador logado; senão responde 404.
func (a *App) ownedStudent(w http.ResponseWriter, r *http.Request, param string) (*Student, bool) {
	id, err := strconv.ParseInt(r.PathValue(param), 10, 64)
	if err != nil {
		writeErr(w, 400, "id de aluno inválido")
		return nil, false
	}
	list, err := a.queryStudents("WHERE s.id = ? AND s.trainer_id = ?", id, trainerID(r))
	if err != nil {
		internal(w, err)
		return nil, false
	}
	if len(list) == 0 {
		writeErr(w, 404, "aluno não encontrado")
		return nil, false
	}
	return &list[0], true
}

func (a *App) listStudents(w http.ResponseWriter, r *http.Request) {
	list, err := a.queryStudents("WHERE s.trainer_id = ? ORDER BY s.name COLLATE NOCASE", trainerID(r))
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, list)
}

func (a *App) addEvent(studentID int64, kind string, at time.Time) error {
	return a.addEventDetail(studentID, kind, at, nil)
}

// addEventDetail grava um evento com detalhe opcional em JSON (nil = sem detalhe).
func (a *App) addEventDetail(studentID int64, kind string, at time.Time, detail map[string]any) error {
	var d any
	if detail != nil {
		b, err := json.Marshal(detail)
		if err != nil {
			return err
		}
		d = string(b)
	}
	_, err := a.db.Exec("INSERT INTO events(student_id, kind, at, detail) VALUES (?,?,?,?)", studentID, kind, ts(at), d)
	return err
}

func (a *App) createStudent(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name      string `json:"name"`
		Email     string `json:"email"`
		Phone     string `json:"phone"`
		Goal      string `json:"goal"`
		Birthdate string `json:"birthdate"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	name, email := strings.TrimSpace(in.Name), normEmail(in.Email)
	if name == "" {
		writeErr(w, 400, "informe o nome do aluno")
		return
	}
	if !validEmail(email) {
		writeErr(w, 400, "e-mail do aluno inválido")
		return
	}
	if b := strings.TrimSpace(in.Birthdate); b != "" {
		if _, err := time.Parse("2006-01-02", b); err != nil {
			writeErr(w, 400, "data de nascimento deve estar no formato AAAA-MM-DD")
			return
		}
	}
	tid := trainerID(r)
	code := inviteCode()
	now := a.now()
	res, err := a.db.Exec(`INSERT INTO students(trainer_id, name, email, phone, goal, birthdate, invite_code, created_at)
		VALUES (?,?,?,?,?,?,?,?)`, tid, name, email, strings.TrimSpace(in.Phone), strings.TrimSpace(in.Goal),
		strings.TrimSpace(in.Birthdate), code, ts(now))
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			writeErr(w, 409, "você já tem um aluno com esse e-mail")
			return
		}
		internal(w, err)
		return
	}
	id, _ := res.LastInsertId()
	if err := a.addEvent(id, "created", now); err != nil {
		internal(w, err)
		return
	}
	t, err := a.loadTrainer(tid)
	if err != nil {
		internal(w, err)
		return
	}
	a.sendInvite(t, name, email, code, r)
	list, err := a.queryStudents("WHERE s.id = ?", id)
	if err != nil || len(list) == 0 {
		internal(w, err)
		return
	}
	writeJSON(w, 201, list[0])
}

// sendInvite finge o envio do e-mail de convite: loga no stdout e grava na outbox.
func (a *App) sendInvite(t *Trainer, name, email, code string, r *http.Request) {
	who := t.Name
	if who == "" {
		who = t.Email
	}
	host := r.Host
	if host == "" {
		host = "localhost:8787"
	}
	subject := who + " te convidou para o rep-tracker"
	body := "Oi, " + name + "!\n\n" + who + " te cadastrou como aluno no rep-tracker.\n" +
		"Seu histórico de treinos é seu: ele fica com você mesmo se trocar de personal.\n\n" +
		"Para entrar, use este e-mail (" + email + ") e o código de convite: " + code + "\n" +
		"Acesse: http://" + host + "/aluno/?codigo=" + code + "&email=" + url.QueryEscape(email) + "\n"
	if _, err := a.db.Exec("INSERT INTO outbox(trainer_id, to_email, subject, body, created_at) VALUES (?,?,?,?,?)",
		t.ID, email, subject, body, ts(a.now())); err != nil {
		log.Printf("outbox: %v", err)
	}
	log.Printf("[e-mail falso] para=%s assunto=%q\n%s", email, subject, body)
}

type Answer struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

type Anamnese struct {
	Answers    []Answer `json:"answers"`
	Source     string   `json:"source"`
	ImportedAt string   `json:"imported_at"`
}

func (a *App) getStudent(w http.ResponseWriter, r *http.Request) {
	s, ok := a.ownedStudent(w, r, "id")
	if !ok {
		return
	}
	var raw, src, at string
	err := a.db.QueryRow("SELECT answers_json, source, imported_at FROM anamneses WHERE student_id = ?", s.ID).Scan(&raw, &src, &at)
	var an *Anamnese
	if err == nil {
		an = &Anamnese{Source: src, ImportedAt: outTS(at)}
		if err := json.Unmarshal([]byte(raw), &an.Answers); err != nil {
			internal(w, err)
			return
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"student": s, "anamnese": an})
}

func (a *App) saveAnamnese(studentID int64, answers []Answer, source string) error {
	raw, _ := json.Marshal(answers)
	now := a.now()
	_, err := a.db.Exec(`INSERT INTO anamneses(student_id, answers_json, source, imported_at) VALUES (?,?,?,?)
		ON CONFLICT(student_id) DO UPDATE SET answers_json = excluded.answers_json, source = excluded.source, imported_at = excluded.imported_at`,
		studentID, string(raw), source, ts(now))
	if err != nil {
		return err
	}
	return a.addEvent(studentID, "anamnese", now)
}

func (a *App) putAnamnese(w http.ResponseWriter, r *http.Request) {
	s, ok := a.ownedStudent(w, r, "id")
	if !ok {
		return
	}
	var in struct {
		Answers []Answer `json:"answers"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	clean := []Answer{}
	for _, an := range in.Answers {
		q := strings.TrimSpace(an.Question)
		if q == "" {
			continue
		}
		clean = append(clean, Answer{Question: q, Answer: strings.TrimSpace(an.Answer)})
	}
	if len(clean) == 0 {
		writeErr(w, 400, "envie pelo menos uma pergunta com resposta")
		return
	}
	if err := a.saveAnamnese(s.ID, clean, "manual"); err != nil {
		internal(w, err)
		return
	}
	a.getStudent(w, r)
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

func (a *App) activity(w http.ResponseWriter, r *http.Request) {
	s, ok := a.ownedStudent(w, r, "id")
	if !ok {
		return
	}
	days := 365
	if v := r.URL.Query().Get("days"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			writeErr(w, 400, "parâmetro days inválido")
			return
		}
		days = min(n, 1000)
	}
	act, err := a.activityFor(s.ID, days)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, act)
}

type Activity struct {
	Days   []Day   `json:"days"`
	Events []Event `json:"events"`
}

// eventsSince lista eventos (mais novos primeiro) a partir de um instante UTC (vazio = tudo).
func (a *App) eventsSince(studentID int64, since string) ([]Event, error) {
	rows, err := a.db.Query("SELECT at, kind, detail FROM events WHERE student_id = ? AND at >= ? ORDER BY at DESC, id DESC", studentID, since)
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
		ev := Event{At: parseTS(at).In(loc).Format(time.RFC3339), Kind: kind}
		if detail.Valid && detail.String != "" {
			ev.Detail = json.RawMessage(detail.String)
		}
		events = append(events, ev)
	}
	return events, rows.Err()
}

// activityFor monta o heatmap (dias no fuso de São Paulo) e a linha do tempo.
func (a *App) activityFor(studentID int64, days int) (*Activity, error) {
	today := a.now().In(loc)
	start := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, loc).AddDate(0, 0, -(days - 1))
	events, err := a.eventsSince(studentID, ts(start))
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

// ---------- lado do aluno ----------

func (a *App) studentLogin(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email      string `json:"email"`
		InviteCode string `json:"invite_code"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	var id int64
	var name string
	err := a.db.QueryRow("SELECT id, name FROM students WHERE email = ? AND invite_code = ?",
		normEmail(in.Email), strings.ToUpper(strings.TrimSpace(in.InviteCode))).Scan(&id, &name)
	if errors.Is(err, sql.ErrNoRows) {
		writeErr(w, 401, "e-mail ou código de convite incorretos")
		return
	} else if err != nil {
		internal(w, err)
		return
	}
	now := a.now()
	if err := a.addEvent(id, "login", now); err != nil {
		internal(w, err)
		return
	}
	tok := randHex(32)
	if _, err := a.db.Exec("INSERT INTO student_tokens(token, student_id, created_at) VALUES (?,?,?)", tok, id, ts(now)); err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"student": map[string]any{"id": id, "name": name}, "token": tok})
}

// ---------- demo ----------

func (a *App) outbox(w http.ResponseWriter, r *http.Request) {
	rows, err := a.db.Query("SELECT id, to_email, subject, body, created_at FROM outbox WHERE (? = 0 OR trainer_id = ?) ORDER BY id DESC", trainerID(r), trainerID(r))
	if err != nil {
		internal(w, err)
		return
	}
	defer rows.Close()
	type mail struct {
		ID        int64  `json:"id"`
		To        string `json:"to"`
		Subject   string `json:"subject"`
		Body      string `json:"body"`
		CreatedAt string `json:"created_at"`
	}
	out := []mail{}
	for rows.Next() {
		var m mail
		if err := rows.Scan(&m.ID, &m.To, &m.Subject, &m.Body, &m.CreatedAt); err != nil {
			internal(w, err)
			return
		}
		m.CreatedAt = outTS(m.CreatedAt)
		out = append(out, m)
	}
	writeJSON(w, 200, out)
}
