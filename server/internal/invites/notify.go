// Package notify registra os e-mails falsos (convites) na outbox. Amanhã pode virar um serviço de envio real.
package invites

import (
	"database/sql"
	"log/slog"
	"net/http"
	"net/url"
	"time"

	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
)

type Service struct {
	db  *sql.DB
	now func() time.Time
}

func New(db *sql.DB, now func() time.Time) *Service { return &Service{db: db, now: now} }

// sendInvite finge o envio do e-mail de convite: loga no stdout e grava na outbox.
func (s *Service) SendInvite(t *auth.Trainer, name, email, code string, r *http.Request) {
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
	if _, err := s.db.Exec("INSERT INTO outbox(trainer_id, to_email, subject, body, created_at) VALUES (?,?,?,?,?)",
		t.ID, email, subject, body, clock.TS(s.now())); err != nil {
		slog.Error("outbox", "err", err)
	}
	slog.Info("e-mail falso", "para", email, "assunto", subject, "corpo", body)
}

func (s *Service) Outbox(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query("SELECT id, to_email, subject, body, created_at FROM outbox WHERE (? = 0 OR trainer_id = ?) ORDER BY id DESC", auth.TrainerID(r), auth.TrainerID(r))
	if err != nil {
		httpx.Internal(w, err)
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
			httpx.Internal(w, err)
			return
		}
		m.CreatedAt = clock.OutTS(m.CreatedAt)
		out = append(out, m)
	}
	httpx.WriteJSON(w, 200, out)
}
