package notify

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"rep-tracker/server/internal/platform/kit"
)

// Register monta o serviço e pendura as rotas. Devolve o serviço para o main
// usar como kit.Notifier dos outros domínios.
func Register(ctx context.Context, mux *http.ServeMux, deps Deps) (*Service, error) {
	s, err := New(ctx, deps)
	if err != nil {
		return nil, err
	}
	s.Routes(mux)
	return s, nil
}

// Routes pendura as rotas HTTP do domínio.
func (s *Service) Routes(mux *http.ServeMux) {
	a := s.deps.Auth
	mux.HandleFunc("GET /api/v1/notificacoes", kit.RequireTrainer(a, s.list))
	mux.HandleFunc("POST /api/v1/notificacoes/{id}/lida", kit.RequireTrainer(a, s.markRead))
	mux.HandleFunc("POST /api/v1/notificacoes/lidas", kit.RequireTrainer(a, s.markAllRead))
	mux.HandleFunc("GET /api/v1/notificacoes/stream", kit.RequireTrainer(a, s.stream))
	mux.HandleFunc("GET /api/v1/push/vapid-public-key", func(w http.ResponseWriter, r *http.Request) {
		kit.WriteJSON(w, 200, map[string]string{"key": s.keys.Public})
	})
	mux.HandleFunc("POST /api/v1/push/subscribe", kit.RequireTrainer(a, s.subscribe))
	mux.HandleFunc("POST /api/v1/push/unsubscribe", kit.RequireTrainer(a, s.unsubscribe))
}

func (s *Service) list(w http.ResponseWriter, r *http.Request, tid int64) {
	limit := kit.QueryInt(r, "limit", 50, 1, 200)
	items, err := s.store.list(r.Context(), tid, r.URL.Query().Get("nao_lidas") == "1", limit)
	if err != nil {
		kit.Internal(w, err)
		return
	}
	unread, err := s.store.unread(r.Context(), tid)
	if err != nil {
		kit.Internal(w, err)
		return
	}
	kit.WriteJSON(w, 200, map[string]any{"notificacoes": items, "nao_lidas": unread})
}

func (s *Service) markRead(w http.ResponseWriter, r *http.Request, tid int64) {
	id, ok := kit.PathID(r, "id")
	if !ok {
		kit.WriteErr(w, 400, "id inválido")
		return
	}
	if _, err := s.store.markRead(r.Context(), tid, id, s.deps.Now()); errors.Is(err, kit.ErrNotFound) {
		kit.WriteErr(w, 404, "notificação não encontrada")
		return
	} else if err != nil {
		kit.Internal(w, err)
		return
	}
	unread, _ := s.store.unread(r.Context(), tid)
	kit.WriteJSON(w, 200, map[string]any{"ok": true, "nao_lidas": unread})
}

func (s *Service) markAllRead(w http.ResponseWriter, r *http.Request, tid int64) {
	n, err := s.store.markRead(r.Context(), tid, 0, s.deps.Now())
	if err != nil {
		kit.Internal(w, err)
		return
	}
	kit.WriteJSON(w, 200, map[string]any{"ok": true, "marcadas": n, "nao_lidas": 0})
}

// stream é Server-Sent Events: "event: notificacao" a cada nova, "event: ping" a cada 25 s.
// EventSource não manda cabeçalho, então o token vai em ?token=.
func (s *Service) stream(w http.ResponseWriter, r *http.Request, tid int64) {
	fl := http.NewResponseController(w) // atravessa middlewares com Unwrap
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache")
	h.Set("X-Accel-Buffering", "no")
	ch, cancel := s.hub.subscribe(tid)
	defer cancel()
	unread, _ := s.store.unread(r.Context(), tid)
	fmt.Fprintf(w, "retry: 5000\nevent: ola\ndata: {\"nao_lidas\":%d}\n\n", unread)
	if err := fl.Flush(); err != nil {
		kit.WriteErr(w, 500, "streaming não suportado")
		return
	}
	tick := time.NewTicker(25 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-tick.C:
			fmt.Fprint(w, "event: ping\ndata: {}\n\n")
			_ = fl.Flush()
		case n := <-ch:
			b, _ := json.Marshal(n)
			fmt.Fprintf(w, "id: %d\nevent: notificacao\ndata: %s\n\n", n.ID, b)
			_ = fl.Flush()
		}
	}
}

func (s *Service) subscribe(w http.ResponseWriter, r *http.Request, tid int64) {
	var sub Subscription
	if !kit.ReadJSON(w, r, &sub) {
		return
	}
	if err := sub.validate(); err != nil {
		kit.WriteErr(w, 400, "inscrição de push inválida: envie PushSubscription.toJSON() (endpoint https, keys.p256dh, keys.auth)")
		return
	}
	if err := s.store.saveSubscription(r.Context(), tid, sub, s.deps.Now()); err != nil {
		kit.Internal(w, err)
		return
	}
	kit.WriteJSON(w, 201, map[string]any{"ok": true})
}

func (s *Service) unsubscribe(w http.ResponseWriter, r *http.Request, tid int64) {
	var in struct {
		Endpoint string `json:"endpoint"`
	}
	if !kit.ReadJSON(w, r, &in) {
		return
	}
	if err := s.store.deleteSubscription(r.Context(), in.Endpoint); err != nil {
		kit.Internal(w, err)
		return
	}
	kit.WriteJSON(w, 200, map[string]any{"ok": true})
}
