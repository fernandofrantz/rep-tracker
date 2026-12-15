package kit

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
)

// Student é quem está logado no app do aluno.
type Student struct {
	ID        int64
	TrainerID int64
	Name      string
}

// FirstName devolve o primeiro nome ("Marina Tavares" -> "Marina").
func (s Student) FirstName() string {
	if f := strings.Fields(s.Name); len(f) > 0 {
		return f[0]
	}
	return s.Name
}

var (
	ErrUnauthorized = errors.New("não autenticado")
	ErrNotFound     = errors.New("não encontrado")
)

// Auth resolve quem chama a partir do token. Os domínios só conhecem esta
// interface; quem implementa (tabela de tokens, JWT, gateway) é escolha do main.
type Auth interface {
	Trainer(r *http.Request) (trainerID int64, err error)
	Student(r *http.Request) (Student, error)
	// StudentOf confere que o aluno é do treinador e devolve os dados dele.
	StudentOf(ctx context.Context, trainerID, studentID int64) (Student, error)
}

// TrainerHandler e StudentHandler recebem a identidade já resolvida.
type TrainerHandler func(w http.ResponseWriter, r *http.Request, trainerID int64)
type StudentHandler func(w http.ResponseWriter, r *http.Request, s Student)

// RequireTrainer protege uma rota do treinador.
func RequireTrainer(a Auth, h TrainerHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := a.Trainer(r)
		if err != nil {
			WriteErr(w, http.StatusUnauthorized, "faça login: envie Authorization: Bearer <token>")
			return
		}
		h(w, r, id)
	}
}

// RequireStudent protege uma rota do app do aluno.
func RequireStudent(a Auth, h StudentHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s, err := a.Student(r)
		if err != nil {
			WriteErr(w, http.StatusUnauthorized, "entre com seu e-mail e código de convite")
			return
		}
		h(w, r, s)
	}
}

// RequireOwnedStudent protege /students/{id}/...: treinador logado e dono do aluno.
func RequireOwnedStudent(a Auth, h func(w http.ResponseWriter, r *http.Request, s Student)) http.HandlerFunc {
	return RequireTrainer(a, func(w http.ResponseWriter, r *http.Request, trainerID int64) {
		sid, ok := PathID(r, "id")
		if !ok {
			WriteErr(w, http.StatusBadRequest, "id de aluno inválido")
			return
		}
		s, err := a.StudentOf(r.Context(), trainerID, sid)
		if errors.Is(err, ErrNotFound) {
			WriteErr(w, http.StatusNotFound, "aluno não encontrado")
			return
		} else if err != nil {
			Internal(w, err)
			return
		}
		h(w, r, s)
	})
}

// BearerToken lê "Authorization: Bearer x" ou, para EventSource (que não
// manda cabeçalho), ?token=x.
func BearerToken(r *http.Request) string {
	if tok, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer "); ok {
		return strings.TrimSpace(tok)
	}
	return strings.TrimSpace(r.URL.Query().Get("token"))
}

// TokenAuth implementa Auth com as tabelas trainer_tokens e student_tokens.
type TokenAuth struct{ DB DB }

func (t TokenAuth) Trainer(r *http.Request) (int64, error) {
	tok := BearerToken(r)
	if tok == "" {
		return 0, ErrUnauthorized
	}
	var id int64
	err := t.DB.QueryRowContext(r.Context(), "SELECT trainer_id FROM trainer_tokens WHERE token = ?", tok).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrUnauthorized
	}
	return id, err
}

func (t TokenAuth) Student(r *http.Request) (Student, error) {
	tok := BearerToken(r)
	if tok == "" {
		return Student{}, ErrUnauthorized
	}
	var s Student
	err := t.DB.QueryRowContext(r.Context(), `SELECT s.id, s.trainer_id, s.name FROM student_tokens t
		JOIN students s ON s.id = t.student_id WHERE t.token = ?`, tok).Scan(&s.ID, &s.TrainerID, &s.Name)
	if errors.Is(err, sql.ErrNoRows) {
		return Student{}, ErrUnauthorized
	}
	return s, err
}

func (t TokenAuth) StudentOf(ctx context.Context, trainerID, studentID int64) (Student, error) {
	s := Student{ID: studentID, TrainerID: trainerID}
	err := t.DB.QueryRowContext(ctx, "SELECT name FROM students WHERE id = ? AND trainer_id = ?", studentID, trainerID).Scan(&s.Name)
	if errors.Is(err, sql.ErrNoRows) {
		return Student{}, ErrNotFound
	}
	return s, err
}
