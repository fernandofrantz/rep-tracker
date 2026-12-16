package app

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

func TestRotasDevDesligadasPorPadrao(t *testing.T) {
	srv := newTestServer(t)
	anon := &client{t: t, srv: srv}
	anon.do("GET", "/api/v1/dev/outbox", nil, 404)
	anon.do("POST", "/api/v1/dev/seed/1", nil, 404)

	dev := newTestServerOpts(t, true)
	(&client{t: t, srv: dev}).do("GET", "/api/v1/dev/outbox", nil, 200)
}

func TestLoginDoTreinadorLimitaTentativas(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "lim@p.com", "password": "segredo1"}, 201)
	for i := 0; i < 10; i++ {
		c.do("POST", "/api/v1/auth/login", map[string]string{"email": "lim@p.com", "password": "errada"}, 401)
	}
	// Bloqueado: até a senha certa leva 429.
	r := c.do("POST", "/api/v1/auth/login", map[string]string{"email": "LIM@p.com", "password": "segredo1"}, 429)
	if r["error"] == "" || r["error"] == nil {
		t.Fatalf("429 sem mensagem: %v", r)
	}
	// 429 diz quando tentar de novo (janela de 10 min).
	res, err := http.Post(srv.URL+"/api/v1/auth/login", "application/json", strings.NewReader(`{"email":"lim@p.com","password":"x"}`))
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if s, _ := strconv.Atoi(res.Header.Get("Retry-After")); res.StatusCode != 429 || s < 1 || s > 600 {
		t.Fatalf("429 sem Retry-After válido: %d %q", res.StatusCode, res.Header.Get("Retry-After"))
	}
	// Outro e-mail do mesmo IP não é afetado.
	c.do("POST", "/api/v1/auth/login", map[string]string{"email": "outro@p.com", "password": "errada"}, 401)
}

func TestLoginDoAlunoLimitaTentativas(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	c.token = c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "p2@p.com", "password": "segredo1"}, 201)["token"].(string)
	st := c.do("POST", "/api/v1/students", map[string]string{"name": "Bia", "email": "bia@x.com"}, 201)
	code := st["invite_code"].(string)
	anon := &client{t: t, srv: srv}
	for i := 0; i < 40 && i < 10; i++ {
		anon.do("POST", "/api/v1/student/login", map[string]string{"email": "bia@x.com", "invite_code": fmt.Sprintf("ERR%03d", i)}, 401)
	}
	anon.do("POST", "/api/v1/student/login", map[string]string{"email": "bia@x.com", "invite_code": "ERRADO"}, 429)
	anon.do("POST", "/api/v1/student/login", map[string]string{"email": "bia@x.com", "invite_code": code}, 429)
}

func TestLoginCertoZeraContagem(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "ok@p.com", "password": "segredo1"}, 201)
	for i := 0; i < 9; i++ {
		c.do("POST", "/api/v1/auth/login", map[string]string{"email": "ok@p.com", "password": "errada"}, 401)
	}
	c.do("POST", "/api/v1/auth/login", map[string]string{"email": "ok@p.com", "password": "segredo1"}, 200)
	for i := 0; i < 9; i++ {
		c.do("POST", "/api/v1/auth/login", map[string]string{"email": "ok@p.com", "password": "errada"}, 401)
	}
	c.do("POST", "/api/v1/auth/login", map[string]string{"email": "ok@p.com", "password": "segredo1"}, 200)
}
