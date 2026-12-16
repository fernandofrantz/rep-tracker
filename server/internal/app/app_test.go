package app

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"rep-tracker/server/internal/platform/db/dbtest"
)

type client struct {
	t     *testing.T
	srv   *httptest.Server
	token string
}

func (c *client) do(method, path string, body any, wantCode int) map[string]any {
	c.t.Helper()
	var buf bytes.Buffer
	if body != nil {
		json.NewEncoder(&buf).Encode(body)
	}
	req, _ := http.NewRequest(method, c.srv.URL+path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	var raw any
	json.NewDecoder(res.Body).Decode(&raw)
	if res.StatusCode != wantCode {
		c.t.Fatalf("%s %s: status %d, queria %d: %v", method, path, res.StatusCode, wantCode, raw)
	}
	switch v := raw.(type) {
	case map[string]any:
		return v
	default:
		return map[string]any{"_": v}
	}
}

func newTestServer(t *testing.T) *httptest.Server {
	return newTestServerOpts(t, false)
}

// newTestServerOpts sobe o app; devRoutes liga /api/v1/dev/* como REP_DEV_ROUTES=1 faria.
func newTestServerOpts(t *testing.T, devRoutes bool) *httptest.Server {
	app, err := Open(context.Background(), dbtest.Options(t), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	app.DevRoutes = devRoutes
	t.Cleanup(func() { app.Close() })
	srv := httptest.NewServer(app.Handler())
	t.Cleanup(srv.Close)
	return srv
}

func TestFluxoCompleto(t *testing.T) {
	srv := newTestServerOpts(t, true)
	c := &client{t: t, srv: srv}

	r := c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "Ana@Personal.com", "password": "segredo1"}, 201)
	c.token = r["token"].(string)
	if r["trainer"].(map[string]any)["email"] != "ana@personal.com" {
		t.Fatalf("trainer: %v", r["trainer"])
	}
	c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "ana@personal.com", "password": "segredo1"}, 409)
	anon := &client{t: t, srv: srv}
	anon.do("POST", "/api/v1/auth/login", map[string]string{"email": "ana@personal.com", "password": "errada"}, 401)
	anon.do("POST", "/api/v1/auth/login", map[string]string{"email": "ana@personal.com", "password": "segredo1"}, 200)
	anon.do("GET", "/api/v1/students", nil, 401)

	me := c.do("PUT", "/api/v1/me", map[string]string{"name": "Ana Souza", "cref": "012345-G/RS"}, 200)
	if me["name"] != "Ana Souza" || me["cref"] != "012345-G/RS" {
		t.Fatalf("me: %v", me)
	}

	st := c.do("POST", "/api/v1/students", map[string]string{"name": "João Silva", "email": "joao@x.com", "goal": "hipertrofia", "birthdate": "1995-04-02"}, 201)
	id := int(st["id"].(float64))
	code := st["invite_code"].(string)
	if len(code) != 6 || st["has_anamnese"] != false || st["total_logins"].(float64) != 0 {
		t.Fatalf("student: %v", st)
	}
	c.do("POST", "/api/v1/students", map[string]string{"name": "Maria", "email": "maria@x.com"}, 201)

	out := c.do("GET", "/api/v1/dev/outbox", nil, 200)["_"].([]any)
	if len(out) != 2 || !strings.Contains(out[1].(map[string]any)["body"].(string), code) {
		t.Fatalf("outbox: %v", out)
	}

	anon.do("POST", "/api/v1/student/login", map[string]string{"email": "joao@x.com", "invite_code": "ERRADO"}, 401)
	sl := anon.do("POST", "/api/v1/student/login", map[string]string{"email": "JOAO@x.com", "invite_code": strings.ToLower(code)}, 200)
	if sl["token"] == "" || sl["student"].(map[string]any)["name"] != "João Silva" {
		t.Fatalf("student login: %v", sl)
	}

	list := c.do("GET", "/api/v1/students", nil, 200)["_"].([]any)
	joao := list[0].(map[string]any)
	if joao["name"] != "João Silva" || joao["total_logins"].(float64) != 1 || joao["logins_last_7d"].(float64) != 1 || joao["last_seen_at"] == nil {
		t.Fatalf("list: %v", list)
	}

	c.do("POST", "/api/v1/dev/seed/"+itoa(id), nil, 201)
	act := c.do("GET", "/api/v1/students/"+itoa(id)+"/activity?days=120", nil, 200)
	days := act["days"].([]any)
	if len(days) != 120 {
		t.Fatalf("days: %d", len(days))
	}
	total := 0.0
	for _, d := range days {
		total += d.(map[string]any)["count"].(float64)
	}
	if total < 10 || len(act["events"].([]any)) < 10 {
		t.Fatalf("seed fraco: total=%v", total)
	}

	csv := "Carimbo de data/hora,Nome completo,Endereço de e-mail,Tem alguma lesão?,\"Objetivo, em detalhes\"\n" +
		"2026/12/15 10:00:00,Joao Silva,joao@x.com,Joelho esquerdo,\"Ganhar massa, perder barriga\"\n" +
		"2026/12/15 11:00:00,MARIA ,,Não,Saúde\n" +
		"2026/12/15 12:00:00,Fulano,fulano@y.com,Não,Correr\n"
	imp := c.do("POST", "/api/v1/anamnese/import", map[string]string{"csv": csv}, 200)
	if imp["imported"].(float64) != 2 || len(imp["unmatched"].([]any)) != 1 {
		t.Fatalf("import: %v", imp)
	}
	det := c.do("GET", "/api/v1/students/"+itoa(id), nil, 200)
	an := det["anamnese"].(map[string]any)
	ans := an["answers"].([]any)
	if an["source"] != "google_forms_csv" || len(ans) != 5 || ans[4].(map[string]any)["answer"] != "Ganhar massa, perder barriga" {
		t.Fatalf("anamnese: %v", an)
	}
	c.do("PUT", "/api/v1/students/"+itoa(id)+"/anamnese", map[string]any{"answers": []map[string]string{{"question": "Lesão?", "answer": "Não"}}}, 200)

	// Outro treinador não enxerga os alunos da Ana.
	other := &client{t: t, srv: srv}
	other.token = other.do("POST", "/api/v1/auth/signup", map[string]string{"email": "bruno@p.com", "password": "123456"}, 201)["token"].(string)
	other.do("GET", "/api/v1/students/"+itoa(id), nil, 404)
	other.do("POST", "/api/v1/dev/seed/"+itoa(id), nil, 404)
	if l := other.do("GET", "/api/v1/students", nil, 200)["_"].([]any); len(l) != 0 {
		t.Fatalf("vazou: %v", l)
	}
}

func TestCORSePreflight(t *testing.T) {
	srv := newTestServer(t)
	req, _ := http.NewRequest("OPTIONS", srv.URL+"/api/v1/students", nil)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != 204 || res.Header.Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("preflight: %d %v", res.StatusCode, res.Header)
	}
	res, _ = http.Get(srv.URL + "/server/data/rep.db")
	if res.StatusCode != 404 {
		t.Fatalf("banco exposto: %d", res.StatusCode)
	}
}

func itoa(i int) string { return strconv.Itoa(i) }
