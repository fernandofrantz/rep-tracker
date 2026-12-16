// Package auth cuida de contas de treinador, tokens e middlewares de autenticação (treinador e aluno).
package auth

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"rep-tracker/server/internal/platform/kit"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/platform/ratelimit"
)

// Service guarda o acesso ao banco e o relógio.
type Service struct {
	db  *sql.DB
	now func() time.Time
	// loginLimit: 10 senhas erradas por IP+e-mail em 10 min.
	loginLimit *ratelimit.Limiter
}

func New(db *sql.DB, now func() time.Time) *Service {
	return &Service{db: db, now: now, loginLimit: ratelimit.New(LoginMaxFailures, LoginWindow, now)}
}

// Limites de tentativas de login (treinador e aluno).
const (
	LoginMaxFailures = 10
	LoginWindow      = 10 * time.Minute
	TooManyLogins    = "muitas tentativas de login, tente de novo em alguns minutos"
)

type ctxKey int

const trainerKey ctxKey = 1

// TrainerID devolve o treinador autenticado da requisição.
func TrainerID(r *http.Request) int64 { return r.Context().Value(trainerKey).(int64) }

type Trainer struct {
	ID        int64  `json:"id"`
	Email     string `json:"email"`
	Name      string `json:"name"`
	Cref      string `json:"cref"`
	Phone     string `json:"phone"`
	CreatedAt string `json:"created_at"`
}

func (s *Service) LoadTrainer(id int64) (*Trainer, error) {
	t := &Trainer{}
	err := s.db.QueryRow("SELECT id, email, name, cref, phone, created_at FROM trainers WHERE id = ?", id).
		Scan(&t.ID, &t.Email, &t.Name, &t.Cref, &t.Phone, &t.CreatedAt)
	if err != nil {
		return nil, err
	}
	t.CreatedAt = clock.OutTS(t.CreatedAt)
	return t, nil
}

func (s *Service) newTrainerToken(id int64) (string, error) {
	tok := randHex(32)
	_, err := s.db.Exec("INSERT INTO trainer_tokens(token, trainer_id, created_at) VALUES (?,?,?)", tok, id, clock.TS(s.now()))
	return tok, err
}

type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (s *Service) Signup(w http.ResponseWriter, r *http.Request) {
	var in credentials
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	email := NormEmail(in.Email)
	if !ValidEmail(email) {
		httpx.WriteErr(w, 400, "e-mail inválido")
		return
	}
	if len(in.Password) < 6 {
		httpx.WriteErr(w, 400, "a senha precisa ter pelo menos 6 caracteres")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	var id int64
	err = s.db.QueryRow("INSERT INTO trainers(email, password_hash, created_at) VALUES (?,?,?) RETURNING id", email, string(hash), clock.TS(s.now())).Scan(&id)
	if err != nil {
		if kit.IsUniqueViolation(err) {
			httpx.WriteErr(w, 409, "já existe uma conta com esse e-mail")
			return
		}
		httpx.Internal(w, err)
		return
	}
	tok, err := s.newTrainerToken(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	t, err := s.LoadTrainer(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 201, map[string]any{"token": tok, "trainer": t})
}

func (s *Service) Login(w http.ResponseWriter, r *http.Request) {
	var in credentials
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	email := NormEmail(in.Email)
	key := ratelimit.ClientIP(r) + "\x00" + email
	if s.loginLimit.Blocked(key) {
		httpx.WriteErr(w, http.StatusTooManyRequests, TooManyLogins)
		return
	}
	var id int64
	var hash string
	err := s.db.QueryRow("SELECT id, password_hash FROM trainers WHERE email = ?", email).Scan(&id, &hash)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		s.loginLimit.Fail(key)
		httpx.WriteErr(w, 401, "e-mail ou senha incorretos")
		return
	case err != nil:
		httpx.Internal(w, err)
		return
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password)) != nil {
		s.loginLimit.Fail(key)
		httpx.WriteErr(w, 401, "e-mail ou senha incorretos")
		return
	}
	s.loginLimit.Reset(key)
	tok, err := s.newTrainerToken(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	t, err := s.LoadTrainer(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, map[string]any{"token": tok, "trainer": t})
}

func (s *Service) GetMe(w http.ResponseWriter, r *http.Request) {
	t, err := s.LoadTrainer(TrainerID(r))
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, t)
}

func (s *Service) PutMe(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name  *string `json:"name"`
		Cref  *string `json:"cref"`
		Phone *string `json:"phone"`
	}
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	id := TrainerID(r)
	if in.Name != nil {
		name := strings.TrimSpace(*in.Name)
		if name == "" {
			httpx.WriteErr(w, 400, "o nome não pode ficar vazio")
			return
		}
		if _, err := s.db.Exec("UPDATE trainers SET name = ? WHERE id = ?", name, id); err != nil {
			httpx.Internal(w, err)
			return
		}
	}
	if in.Cref != nil {
		if _, err := s.db.Exec("UPDATE trainers SET cref = ? WHERE id = ?", strings.TrimSpace(*in.Cref), id); err != nil {
			httpx.Internal(w, err)
			return
		}
	}
	if in.Phone != nil {
		if _, err := s.db.Exec("UPDATE trainers SET phone = ? WHERE id = ?", strings.TrimSpace(*in.Phone), id); err != nil {
			httpx.Internal(w, err)
			return
		}
	}
	s.GetMe(w, r)
}

func (s *Service) Trainer(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		tok, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		tok = strings.TrimSpace(tok)
		if !ok || tok == "" {
			httpx.WriteErr(w, 401, "faça login: envie Authorization: Bearer <token>")
			return
		}
		var id int64
		err := s.db.QueryRow("SELECT trainer_id FROM trainer_tokens WHERE token = ?", tok).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			httpx.WriteErr(w, 401, "sessão inválida ou expirada, faça login de novo")
			return
		} else if err != nil {
			httpx.Internal(w, err)
			return
		}
		h(w, r.WithContext(context.WithValue(r.Context(), trainerKey, id)))
	}
}

const studentKey ctxKey = 2

func StudentID(r *http.Request) int64 { return r.Context().Value(studentKey).(int64) }

func (s *Service) Student(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		tok, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		var id int64
		err := s.db.QueryRow("SELECT student_id FROM student_tokens WHERE token = ?", strings.TrimSpace(tok)).Scan(&id)
		if err != nil {
			httpx.WriteErr(w, 401, "entre com seu e-mail e código de convite")
			return
		}
		h(w, r.WithContext(context.WithValue(r.Context(), studentKey, id)))
	}
}

func (s *Service) OptionalTrainer(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "" {
			s.Trainer(h)(w, r)
			return
		}
		h(w, r.WithContext(context.WithValue(r.Context(), trainerKey, int64(0))))
	}
}

func randHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}

// NormEmail normaliza e-mails (minúsculas, sem espaços nas pontas).
func NormEmail(s string) string { return strings.ToLower(strings.TrimSpace(s)) }

// ValidEmail faz uma checagem simples de formato.
func ValidEmail(s string) bool {
	at := strings.Index(s, "@")
	return at > 0 && at < len(s)-1 && !strings.ContainsAny(s, " \t")
}
