// Package students cuida do cadastro de alunos, convites, login do aluno e anamnese.
package students

import (
	"crypto/rand"
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"rep-tracker/server/internal/platform/kit"
	"strconv"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"

	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/platform/ratelimit"
)

// Events grava eventos do aluno.
type Events interface {
	AddEvent(studentID int64, kind string, at time.Time) error
}

// Trainers carrega o treinador (para o convite).
type Trainers interface {
	LoadTrainer(id int64) (*auth.Trainer, error)
}

// Invites "envia" o convite ao aluno.
type Invites interface {
	SendInvite(t *auth.Trainer, name, email, code string, r *http.Request)
}

type Service struct {
	db       *sql.DB
	now      func() time.Time
	events   Events
	trainers Trainers
	invites  Invites
	// loginLimit: 10 códigos errados por IP+e-mail em 10 min.
	loginLimit *ratelimit.Limiter
}

func New(db *sql.DB, now func() time.Time, events Events, trainers Trainers, invites Invites) *Service {
	return &Service{db: db, now: now, events: events, trainers: trainers, invites: invites,
		loginLimit: ratelimit.New(auth.LoginMaxFailures, auth.LoginWindow, now)}
}

// OwnedStudent implementa activity.Owner (e outros): devolve o id do aluno do treinador logado.
func (s *Service) OwnedStudent(w http.ResponseWriter, r *http.Request, param string) (int64, bool) {
	st, ok := s.ownedStudent(w, r, param)
	if !ok {
		return 0, false
	}
	return st.ID, true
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

func (s *Service) QueryStudents(where string, args ...any) ([]Student, error) {
	weekAgo := clock.TS(s.now().Add(-7 * 24 * time.Hour))
	rows, err := s.db.Query(studentSelect+" "+where, append([]any{weekAgo}, args...)...)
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
		s.CreatedAt = clock.OutTS(s.CreatedAt)
		if last.Valid {
			v := clock.OutTS(last.String)
			s.LastSeenAt = &v
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// ownedStudent devolve o aluno se ele pertence ao treinador logado; senão responde 404.
func (s *Service) ownedStudent(w http.ResponseWriter, r *http.Request, param string) (*Student, bool) {
	id, err := strconv.ParseInt(r.PathValue(param), 10, 64)
	if err != nil {
		httpx.WriteErr(w, 400, "id de aluno inválido")
		return nil, false
	}
	list, err := s.QueryStudents("WHERE s.id = ? AND s.trainer_id = ?", id, auth.TrainerID(r))
	if err != nil {
		httpx.Internal(w, err)
		return nil, false
	}
	if len(list) == 0 {
		httpx.WriteErr(w, 404, "aluno não encontrado")
		return nil, false
	}
	return &list[0], true
}

func (s *Service) ListStudents(w http.ResponseWriter, r *http.Request) {
	list, err := s.QueryStudents("WHERE s.trainer_id = ? ORDER BY lower(s.name)", auth.TrainerID(r))
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, list)
}

func (s *Service) CreateStudent(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name      string `json:"name"`
		Email     string `json:"email"`
		Phone     string `json:"phone"`
		Goal      string `json:"goal"`
		Birthdate string `json:"birthdate"`
	}
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	name, email := strings.TrimSpace(in.Name), auth.NormEmail(in.Email)
	if name == "" {
		httpx.WriteErr(w, 400, "informe o nome do aluno")
		return
	}
	if !auth.ValidEmail(email) {
		httpx.WriteErr(w, 400, "e-mail do aluno inválido")
		return
	}
	if b := strings.TrimSpace(in.Birthdate); b != "" {
		if _, err := time.Parse("2006-01-02", b); err != nil {
			httpx.WriteErr(w, 400, "data de nascimento deve estar no formato AAAA-MM-DD")
			return
		}
	}
	tid := auth.TrainerID(r)
	code := InviteCode()
	now := s.now()
	var id int64
	err := s.db.QueryRow(`INSERT INTO students(trainer_id, name, email, phone, goal, birthdate, invite_code, created_at)
		VALUES (?,?,?,?,?,?,?,?) RETURNING id`, tid, name, email, strings.TrimSpace(in.Phone), strings.TrimSpace(in.Goal),
		strings.TrimSpace(in.Birthdate), code, clock.TS(now)).Scan(&id)
	if err != nil {
		if kit.IsUniqueViolation(err) {
			httpx.WriteErr(w, 409, "você já tem um aluno com esse e-mail")
			return
		}
		httpx.Internal(w, err)
		return
	}
	if err := s.events.AddEvent(id, "created", now); err != nil {
		httpx.Internal(w, err)
		return
	}
	t, err := s.trainers.LoadTrainer(tid)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	s.invites.SendInvite(t, name, email, code, r)
	list, err := s.QueryStudents("WHERE s.id = ?", id)
	if err != nil || len(list) == 0 {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 201, list[0])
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

func (s *Service) GetStudent(w http.ResponseWriter, r *http.Request) {
	st, ok := s.ownedStudent(w, r, "id")
	if !ok {
		return
	}
	var raw, src, at string
	err := s.db.QueryRow("SELECT answers_json, source, imported_at FROM anamneses WHERE student_id = ?", st.ID).Scan(&raw, &src, &at)
	var an *Anamnese
	if err == nil {
		an = &Anamnese{Source: src, ImportedAt: clock.OutTS(at)}
		if err := json.Unmarshal([]byte(raw), &an.Answers); err != nil {
			httpx.Internal(w, err)
			return
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, map[string]any{"student": st, "anamnese": an})
}

func (s *Service) SaveAnamnese(studentID int64, answers []Answer, source string) error {
	raw, _ := json.Marshal(answers)
	now := s.now()
	_, err := s.db.Exec(`INSERT INTO anamneses(student_id, answers_json, source, imported_at) VALUES (?,?,?,?)
		ON CONFLICT(student_id) DO UPDATE SET answers_json = excluded.answers_json, source = excluded.source, imported_at = excluded.imported_at`,
		studentID, string(raw), source, clock.TS(now))
	if err != nil {
		return err
	}
	return s.events.AddEvent(studentID, "anamnese", now)
}

func (s *Service) PutAnamnese(w http.ResponseWriter, r *http.Request) {
	st, ok := s.ownedStudent(w, r, "id")
	if !ok {
		return
	}
	var in struct {
		Answers []Answer `json:"answers"`
	}
	if !httpx.ReadJSON(w, r, &in) {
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
		httpx.WriteErr(w, 400, "envie pelo menos uma pergunta com resposta")
		return
	}
	if err := s.SaveAnamnese(st.ID, clean, "manual"); err != nil {
		httpx.Internal(w, err)
		return
	}
	s.GetStudent(w, r)
}

// ---------- lado do aluno ----------

func (s *Service) StudentLogin(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email      string `json:"email"`
		InviteCode string `json:"invite_code"`
	}
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	email := auth.NormEmail(in.Email)
	key := ratelimit.ClientIP(r) + "\x00" + email
	if s.loginLimit.Blocked(key) {
		httpx.WriteErr(w, http.StatusTooManyRequests, auth.TooManyLogins)
		return
	}
	var id int64
	var name string
	err := s.db.QueryRow("SELECT id, name FROM students WHERE email = ? AND invite_code = ?",
		email, strings.ToUpper(strings.TrimSpace(in.InviteCode))).Scan(&id, &name)
	if errors.Is(err, sql.ErrNoRows) {
		s.loginLimit.Fail(key)
		httpx.WriteErr(w, 401, "e-mail ou código de convite incorretos")
		return
	} else if err != nil {
		httpx.Internal(w, err)
		return
	}
	s.loginLimit.Reset(key)
	now := s.now()
	if err := s.events.AddEvent(id, "login", now); err != nil {
		httpx.Internal(w, err)
		return
	}
	tok := randHex(32)
	if _, err := s.db.Exec("INSERT INTO student_tokens(token, student_id, created_at) VALUES (?,?,?)", tok, id, clock.TS(now)); err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, map[string]any{"student": map[string]any{"id": id, "name": name}, "token": tok})
}

// ---------- demo ----------

func Fold(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(strings.TrimSpace(s))) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func isNameHeader(h string) bool {
	f := Fold(h)
	return f == "nome" || f == "name" || strings.HasPrefix(f, "nome ") || strings.Contains(f, "nome completo") ||
		strings.Contains(f, "seu nome") || f == "full name" || f == "aluno"
}

func (s *Service) ImportAnamnese(w http.ResponseWriter, r *http.Request) {
	var text string
	ct := r.Header.Get("Content-Type")
	if strings.HasPrefix(ct, "text/csv") || strings.HasPrefix(ct, "text/plain") {
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 5<<20))
		if err != nil {
			httpx.WriteErr(w, 400, "não consegui ler o CSV")
			return
		}
		text = string(b)
	} else {
		var in struct {
			CSV string `json:"csv"`
		}
		if !httpx.ReadJSON(w, r, &in) {
			return
		}
		text = in.CSV
	}
	text = strings.TrimPrefix(text, "\ufeff")
	if strings.TrimSpace(text) == "" {
		httpx.WriteErr(w, 400, "CSV vazio")
		return
	}
	cr := csv.NewReader(strings.NewReader(text))
	cr.FieldsPerRecord = -1
	cr.LazyQuotes = true
	// Google Forms em pt-BR às vezes exporta com ";" (Excel). Detecta pelo cabeçalho.
	if first, _, _ := strings.Cut(text, "\n"); strings.Count(first, ";") > strings.Count(first, ",") {
		cr.Comma = ';'
	}
	recs, err := cr.ReadAll()
	if err != nil {
		httpx.WriteErr(w, 400, "CSV inválido: "+err.Error())
		return
	}
	if len(recs) < 2 {
		httpx.WriteErr(w, 400, "o CSV precisa ter o cabeçalho e pelo menos uma resposta")
		return
	}
	header := recs[0]
	emailCol, nameCol := -1, -1
	for i, h := range header {
		if emailCol < 0 && strings.Contains(Fold(h), "mail") {
			emailCol = i
		}
		if nameCol < 0 && isNameHeader(h) {
			nameCol = i
		}
	}
	if emailCol < 0 && nameCol < 0 {
		httpx.WriteErr(w, 400, "não achei coluna de e-mail nem de nome no cabeçalho")
		return
	}
	tid := auth.TrainerID(r)
	students, err := s.QueryStudents("WHERE s.trainer_id = ?", tid)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	byEmail, byName := map[string]int64{}, map[string]int64{}
	for _, s := range students {
		byEmail[auth.NormEmail(s.Email)] = s.ID
		byName[Fold(s.Name)] = s.ID
	}
	type matched struct {
		Row       int    `json:"row"`
		StudentID int64  `json:"student_id"`
		By        string `json:"matched_by"`
	}
	imported, unmatched, matches := 0, []string{}, []matched{}
	for ri, rec := range recs[1:] {
		cell := func(i int) string {
			if i >= 0 && i < len(rec) {
				return strings.TrimSpace(rec[i])
			}
			return ""
		}
		var sid int64
		by := ""
		if e := auth.NormEmail(cell(emailCol)); e != "" {
			if id, ok := byEmail[e]; ok {
				sid, by = id, "email"
			}
		}
		if sid == 0 && cell(nameCol) != "" {
			if id, ok := byName[Fold(cell(nameCol))]; ok {
				sid, by = id, "nome"
			}
		}
		if sid == 0 {
			label := cell(emailCol)
			if label == "" {
				label = cell(nameCol)
			}
			if label == "" {
				label = "linha " + strconv.Itoa(ri+2)
			} else if n := cell(nameCol); n != "" && n != label {
				label = n + " <" + label + ">"
			}
			unmatched = append(unmatched, label)
			continue
		}
		answers := []Answer{}
		for i, h := range header {
			q := strings.TrimSpace(h)
			if q == "" {
				continue
			}
			answers = append(answers, Answer{Question: q, Answer: cell(i)})
		}
		if err := s.SaveAnamnese(sid, answers, "google_forms_csv"); err != nil {
			httpx.Internal(w, err)
			return
		}
		imported++
		matches = append(matches, matched{Row: ri + 2, StudentID: sid, By: by})
	}
	httpx.WriteJSON(w, 200, map[string]any{"imported": imported, "unmatched": unmatched, "matched": matches})
}

const inviteAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // sem 0/O/1/I

func InviteCode() string {
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	for i := range b {
		b[i] = inviteAlphabet[int(b[i])%len(inviteAlphabet)]
	}
	return string(b)
}

// SetEvents liga o gravador de eventos depois da construção (evita ciclo students <-> activity).
func (s *Service) SetEvents(e Events) { s.events = e }
