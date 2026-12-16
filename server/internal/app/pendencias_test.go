package app

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http/httptest"
	"testing"

	"rep-tracker/server/internal/platform/db/dbtest"
)

// O cartão "Pendências" da home conta convites ainda não usados e anamneses pendentes,
// cada aluno uma vez só.
func TestCRMPendenciasContaAnamnesePendente(t *testing.T) {
	app, err := Open(context.Background(), dbtest.Options(t), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	handler := app.Handler()
	type obj = map[string]any
	call := func(token, method, path string, body any, status int) obj {
		t.Helper()
		var buf bytes.Buffer
		if body != nil {
			if err := json.NewEncoder(&buf).Encode(body); err != nil {
				t.Fatal(err)
			}
		}
		req := httptest.NewRequest(method, "/api/v1/"+path, &buf)
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != status {
			t.Fatalf("%s %s: %d %s", method, path, res.Code, res.Body)
		}
		var value any
		if err := json.Unmarshal(res.Body.Bytes(), &value); err != nil {
			t.Fatal(err)
		}
		if o, ok := value.(obj); ok {
			return o
		}
		return obj{"items": value}
	}
	trainer := call("", "POST", "auth/signup", obj{"email": "p@teste.com", "password": "123456"}, 201)["token"].(string)
	add := func(name, email string) obj {
		return call(trainer, "POST", "students", obj{"name": name, "email": email}, 201)
	}
	login := func(s obj) {
		call("", "POST", "student/login", obj{"email": s["email"], "invite_code": s["invite_code"]}, 200)
	}
	semNada := add("Convite Parado", "convite@teste.com") // nunca entrou e sem anamnese: conta uma vez
	ativo := add("Sem Anamnese", "sem@teste.com")         // entrou, mas o personal ainda não tem a anamnese
	completo := add("Com Anamnese", "com@teste.com")
	login(ativo)
	login(completo)
	if _, err := app.DB.Exec("INSERT INTO anamneses(student_id, answers_json, source, imported_at) VALUES (?, '{}', 'manual', '2026-12-01T00:00:00Z')", completo["id"]); err != nil {
		t.Fatal(err)
	}

	crm := call(trainer, "GET", "crm", nil, 200)
	counts := crm["counts"].(obj)
	if counts["pendencias"] != float64(2) {
		t.Fatalf("pendencias = %v, queria 2 (convite parado + anamnese pendente)", counts["pendencias"])
	}
	want := map[string]bool{"Convite Parado": true, "Sem Anamnese": true, "Com Anamnese": false}
	for _, it := range crm["students"].([]any) {
		s := it.(obj)
		if s["pendencia"] != want[s["name"].(string)] {
			t.Errorf("%v: pendencia = %v", s["name"], s["pendencia"])
		}
	}
	_ = semNada
}
