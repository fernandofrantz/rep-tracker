// Package notify é a caixa de notificações do treinador: grava, transmite ao
// vivo por SSE e manda push no celular (Web Push com VAPID). Implementa
// kit.Notifier; os outros domínios só conhecem essa interface.
package notify

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/platform/navigation"
)

// Deps são as dependências do domínio.
type Deps struct {
	DB      kit.DB
	Auth    kit.Auth
	Now     func() time.Time
	DataDir string // onde mora vapid.json (gerado na primeira subida)
	Pusher  Pusher // nil = Web Push real via HTTP
	Contact string // "sub" do VAPID; padrão mailto:contato@rep-tracker.local
}

// Notification como sai na API.
type Notification struct {
	Alvo *navigation.Alvo `json:"alvo,omitempty"`

	ID        int64          `json:"id"`
	StudentID *int64         `json:"student_id"`
	Kind      string         `json:"kind"`
	Title     string         `json:"titulo"`
	Body      string         `json:"texto"`
	Priority  kit.Priority   `json:"prioridade"`
	Data      map[string]any `json:"dados,omitempty"`
	CreatedAt string         `json:"criada_em"`
	ReadAt    *string        `json:"lida_em"`
}

// Service guarda, transmite e empurra notificações.
type Service struct {
	deps  Deps
	store store
	hub   *hub
	push  Pusher
	keys  VAPIDKeys
}

// New migra o schema, carrega (ou cria) as chaves VAPID e monta o serviço.
func New(ctx context.Context, deps Deps) (*Service, error) {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	if deps.Contact == "" {
		deps.Contact = "mailto:contato@rep-tracker.local"
	}
	st := store{db: deps.DB}
	if err := st.migrate(ctx); err != nil {
		return nil, err
	}
	keys, err := LoadOrCreateVAPID(deps.DataDir)
	if err != nil {
		return nil, err
	}
	p := deps.Pusher
	if p == nil {
		p = &WebPusher{Keys: keys, Contact: deps.Contact, Client: &http.Client{Timeout: 10 * time.Second}, Now: deps.Now}
	}
	return &Service{deps: deps, store: st, hub: newHub(), push: p, keys: keys}, nil
}

// Notify implementa kit.Notifier: grava, avisa quem está com a caixa aberta
// (SSE) e manda push em segundo plano para os celulares inscritos.
func (s *Service) Notify(ctx context.Context, in kit.Notification) error {
	if in.Priority == "" {
		in.Priority = kit.PriorityNormal
	}
	n, err := s.store.insert(ctx, in, s.deps.Now())
	if err != nil {
		return err
	}
	s.hub.publish(in.TrainerID, n)
	subs, err := s.store.subscriptions(ctx, in.TrainerID)
	if err != nil || len(subs) == 0 {
		return err
	}
	payload, _ := json.Marshal(pushPayload(n))
	urgency := "normal"
	if in.Priority == kit.PriorityHigh {
		urgency = "high"
	}
	go s.fanOut(subs, payload, urgency)
	return nil
}

// pushPayload é o JSON que o service worker recebe (ver contrato).
func pushPayload(n Notification) map[string]any {
	alvo := n.Alvo
	if alvo == nil {
		alvo = n.destino()
	}
	url := "/personal/" + alvo.Hash
	return map[string]any{"id": n.ID, "title": n.Title, "body": n.Body, "kind": n.Kind,
		"prioridade": n.Priority, "student_id": n.StudentID, "url": url}
}

func (s *Service) fanOut(subs []Subscription, payload []byte, urgency string) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	for _, sub := range subs {
		status, err := s.push.Send(ctx, sub, payload, urgency)
		switch {
		case err != nil:
			log.Printf("push: %v", err)
		case status == http.StatusNotFound || status == http.StatusGone:
			// Inscrição morta (app desinstalado, permissão revogada): esquece.
			_ = s.store.deleteSubscription(ctx, sub.Endpoint)
		case status >= 300:
			log.Printf("push: serviço respondeu %d para %s", status, sub.Endpoint)
		}
	}
}

// PublicKey é a chave VAPID pública (base64url) para o PushManager.subscribe.
func (s *Service) PublicKey() string { return s.keys.Public }

var errInvalidSub = errors.New("inscrição inválida")

func nullInt(v int64) any {
	if v == 0 {
		return nil
	}
	return v
}

func scanNotification(sc interface{ Scan(...any) error }) (Notification, error) {
	var n Notification
	var sid sql.NullInt64
	var data sql.NullString
	var created string
	var read sql.NullString
	if err := sc.Scan(&n.ID, &sid, &n.Kind, &n.Title, &n.Body, &n.Priority, &data, &created, &read); err != nil {
		return n, err
	}
	if sid.Valid {
		n.StudentID = &sid.Int64
	}
	if data.Valid && data.String != "" {
		dec := json.NewDecoder(strings.NewReader(data.String))
		dec.UseNumber() // Preserva os identificadores inteiros dos exercícios.
		_ = dec.Decode(&n.Data)
	}
	if t, err := kit.ParseTS(created); err == nil {
		n.CreatedAt = kit.Out(t)
	}
	if read.Valid {
		if t, err := kit.ParseTS(read.String); err == nil {
			v := kit.Out(t)
			n.ReadAt = &v
		}
	}
	n.Alvo = n.destino()
	return n, nil
}
