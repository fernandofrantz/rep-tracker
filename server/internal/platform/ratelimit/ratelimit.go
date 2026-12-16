// Package ratelimit limita tentativas de login que falharam, por chave (IP + identificador).
package ratelimit

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Limiter conta falhas por chave numa janela fixa que começa na primeira falha.
//
// O estado fica só na memória deste processo: com várias réplicas no Kubernetes
// cada uma teria a sua contagem, então lá o ideal é trocar por um store compartilhado (Redis).
type Limiter struct {
	max    int
	window time.Duration
	now    func() time.Time

	mu      sync.Mutex
	entries map[string]*entry
	swept   time.Time
}

type entry struct {
	fails int
	start time.Time
}

// New cria um limitador que bloqueia a chave depois de max falhas dentro de window.
func New(max int, window time.Duration, now func() time.Time) *Limiter {
	if now == nil {
		now = time.Now
	}
	return &Limiter{max: max, window: window, now: now, entries: map[string]*entry{}}
}

// Wait devolve quanto falta para a chave sair do bloqueio (0 = não está bloqueada).
func (l *Limiter) Wait(key string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	e := l.current(key)
	if e == nil || e.fails < l.max {
		return 0
	}
	return e.start.Add(l.window).Sub(l.now())
}

// Fail registra uma tentativa malsucedida.
func (l *Limiter) Fail(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	l.sweep(now)
	if e := l.current(key); e != nil {
		e.fails++
		return
	}
	l.entries[key] = &entry{fails: 1, start: now}
}

// Reset zera a contagem da chave (login bem-sucedido).
func (l *Limiter) Reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.entries, key)
}

// current devolve a entrada da chave se a janela dela ainda vale. Chamar com l.mu travado.
func (l *Limiter) current(key string) *entry {
	e, ok := l.entries[key]
	if !ok {
		return nil
	}
	if l.now().Sub(e.start) >= l.window {
		delete(l.entries, key)
		return nil
	}
	return e
}

// sweep descarta janelas vencidas no máximo uma vez por janela, para o mapa não crescer sem limite.
func (l *Limiter) sweep(now time.Time) {
	if now.Sub(l.swept) < l.window {
		return
	}
	for k, e := range l.entries {
		if now.Sub(e.start) >= l.window {
			delete(l.entries, k)
		}
	}
	l.swept = now
}

// ClientIP devolve o IP de origem da conexão. Não confia em X-Forwarded-For,
// que o cliente pode forjar.
func ClientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// ClientIPFrom lê o IP do cliente do header de um proxy local (ex.: CF-Connecting-IP do cloudflared),
// só quando a conexão vem de loopback: de fora, o header é ignorado porque o cliente pode forjar.
// header vazio = ClientIP.
func ClientIPFrom(header string) func(*http.Request) string {
	if header == "" {
		return ClientIP
	}
	return func(r *http.Request) string {
		ip := ClientIP(r)
		if p := net.ParseIP(ip); p == nil || !p.IsLoopback() {
			return ip
		}
		if v := net.ParseIP(strings.TrimSpace(strings.Split(r.Header.Get(header), ",")[0])); v != nil {
			return v.String()
		}
		return ip
	}
}
