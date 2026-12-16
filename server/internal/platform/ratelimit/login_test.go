package ratelimit

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"
)

func req(remote, cf string) *http.Request {
	r := httptest.NewRequest("POST", "/api/v1/auth/login", nil)
	r.RemoteAddr = remote
	if cf != "" {
		r.Header.Set("CF-Connecting-IP", cf)
	}
	return r
}

func TestRespondeRetryAfterComOTempoQueFalta(t *testing.T) {
	now := time.Date(2026, 12, 16, 7, 0, 0, 0, time.UTC)
	l := NewLogin(func() time.Time { return now }, nil)
	r := req("203.0.113.5:1000", "")
	for i := 0; i < PairMax; i++ {
		l.Fail(r, "a@x.com")
	}
	now = now.Add(4 * time.Minute)
	w := httptest.NewRecorder()
	if l.Allow(w, r, "a@x.com") || w.Code != 429 {
		t.Fatalf("deveria bloquear: %d", w.Code)
	}
	if got, _ := strconv.Atoi(w.Header().Get("Retry-After")); got != 360 {
		t.Fatalf("Retry-After = %q, queria 360", w.Header().Get("Retry-After"))
	}
	if !l.Allow(httptest.NewRecorder(), r, "b@x.com") {
		t.Fatal("outro e-mail do mesmo IP (abaixo do limite por IP) deveria passar")
	}
	now = now.Add(6 * time.Minute)
	if !l.Allow(httptest.NewRecorder(), r, "a@x.com") {
		t.Fatal("deveria liberar quando a janela acaba")
	}
}

func TestLimitePorIPSomaEmails(t *testing.T) {
	l := NewLogin(nil, nil)
	r := req("203.0.113.9:1000", "")
	for i := 0; i < IPMax; i++ {
		l.Fail(r, "conta"+strconv.Itoa(i)+"@x.com") // um erro por conta: nenhum par chega a 10
	}
	if l.Allow(httptest.NewRecorder(), r, "nova@x.com") {
		t.Fatal("30 erros do mesmo IP em contas diferentes deveriam bloquear o IP")
	}
	l.Success(r, "nova@x.com")
	if l.Allow(httptest.NewRecorder(), r, "outra@x.com") {
		t.Fatal("acerto numa conta não libera o IP")
	}
	if !l.Allow(httptest.NewRecorder(), req("198.51.100.1:1", ""), "nova@x.com") {
		t.Fatal("outro IP não pode ser afetado")
	}
}

func TestSemIPRealNaoTravaTodoMundo(t *testing.T) {
	l := NewLogin(nil, nil) // atrás de proxy sem header: todos chegam de 127.0.0.1
	r := req("127.0.0.1:1000", "")
	for i := 0; i < IPMax*2; i++ {
		l.Fail(r, "conta"+strconv.Itoa(i)+"@x.com")
	}
	if !l.Allow(httptest.NewRecorder(), r, "inocente@x.com") {
		t.Fatal("sem IP real, o limite só por IP não pode bloquear todos os usuários")
	}
}

func TestHeaderDoProxySoVaiDeConexaoLocal(t *testing.T) {
	ip := ClientIPFrom("CF-Connecting-IP")
	if got := ip(req("127.0.0.1:5000", "203.0.113.7")); got != "203.0.113.7" {
		t.Fatalf("via cloudflared local: %q", got)
	}
	if got := ip(req("192.0.2.1:5000", "203.0.113.7")); got != "192.0.2.1" {
		t.Fatalf("header vindo de fora não pode valer: %q", got)
	}
	if got := ip(req("127.0.0.1:5000", "lixo")); got != "127.0.0.1" {
		t.Fatalf("header inválido: %q", got)
	}
	if got := ClientIPFrom("")(req("127.0.0.1:5000", "203.0.113.7")); got != "127.0.0.1" {
		t.Fatalf("sem header configurado: %q", got)
	}

	// pelo túnel cada cliente tem o seu limite
	l := NewLogin(nil, ip)
	for i := 0; i < IPMax; i++ {
		l.Fail(req("127.0.0.1:1", "203.0.113.7"), "c"+strconv.Itoa(i)+"@x.com")
	}
	if l.Allow(httptest.NewRecorder(), req("127.0.0.1:1", "203.0.113.7"), "x@x.com") {
		t.Fatal("cliente do túnel que errou 30 vezes deveria ser bloqueado")
	}
	if !l.Allow(httptest.NewRecorder(), req("127.0.0.1:1", "203.0.113.8"), "x@x.com") {
		t.Fatal("outro cliente do túnel não pode ser afetado")
	}
}
