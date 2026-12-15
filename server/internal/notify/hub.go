package notify

import "sync"

// hub entrega notificações novas a quem está com o stream SSE aberto.
// Vive dentro do Service (sem global). Em vários pods, troque por Redis/NATS
// atrás da mesma interface publish/subscribe.
type hub struct {
	mu   sync.Mutex
	subs map[int64]map[chan Notification]struct{}
}

func newHub() *hub { return &hub{subs: map[int64]map[chan Notification]struct{}{}} }

func (h *hub) subscribe(trainerID int64) (chan Notification, func()) {
	ch := make(chan Notification, 16)
	h.mu.Lock()
	if h.subs[trainerID] == nil {
		h.subs[trainerID] = map[chan Notification]struct{}{}
	}
	h.subs[trainerID][ch] = struct{}{}
	h.mu.Unlock()
	return ch, func() {
		h.mu.Lock()
		delete(h.subs[trainerID], ch)
		if len(h.subs[trainerID]) == 0 {
			delete(h.subs, trainerID)
		}
		h.mu.Unlock()
	}
}

// publish nunca bloqueia: cliente lento perde o evento ao vivo (a caixa
// continua no banco e ele recarrega).
func (h *hub) publish(trainerID int64, n Notification) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch := range h.subs[trainerID] {
		select {
		case ch <- n:
		default:
		}
	}
}
