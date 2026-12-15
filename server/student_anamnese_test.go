package main

import (
	"strconv"
	"testing"
)

func TestAnamneseDoAluno(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	c.token = c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "p@p.com", "password": "123456"}, 201)["token"].(string)
	st := c.do("POST", "/api/v1/students", map[string]string{"name": "Ana Souza", "email": "a@x.com", "phone": "(51) 9"}, 201)
	id := strconv.Itoa(int(st["id"].(float64)))
	a := &client{t: t, srv: srv}
	a.do("GET", "/api/v1/student/anamnese", nil, 401)
	a.token = a.do("POST", "/api/v1/student/login", map[string]string{"email": "a@x.com", "invite_code": st["invite_code"].(string)}, 200)["token"].(string)

	g := a.do("GET", "/api/v1/student/anamnese", nil, 200)
	tpl := g["template"].(map[string]any)
	secs := tpl["sections"].([]any)
	if g["done"] != false || len(secs) < 8 || g["prefill"].(map[string]any)["name"] != "Ana Souza" {
		t.Fatalf("get: %v", g)
	}
	// Obrigatórias faltando -> 400 com a lista.
	m := a.do("POST", "/api/v1/student/anamnese", map[string]any{"answers": []any{map[string]string{"question": "Nome completo", "answer": "Ana"}}}, 400)
	if len(m["missing"].([]any)) < 3 {
		t.Fatalf("missing: %v", m)
	}
	// Responde tudo que é obrigatório (mais uma pergunta fora do modelo, que é ignorada).
	answers := []map[string]string{{"question": "pergunta inventada", "answer": "x"}}
	n := 0
	for _, s := range secs {
		for _, q := range s.(map[string]any)["questions"].([]any) {
			qm := q.(map[string]any)
			if qm["required"] == true {
				answers = append(answers, map[string]string{"question": qm["question"].(string), "answer": "resposta"})
				n++
			}
		}
	}
	ok := a.do("POST", "/api/v1/student/anamnese", map[string]any{"answers": answers}, 201)
	if int(ok["answered"].(float64)) != n {
		t.Fatalf("answered %v != %d", ok["answered"], n)
	}
	// O treinador enxerga igual ao fluxo do treinador.
	d := c.do("GET", "/api/v1/students/"+id, nil, 200)
	an := d["anamnese"].(map[string]any)
	if an["source"] != "aluno" || len(an["answers"].([]any)) != n || !d["student"].(map[string]any)["has_anamnese"].(bool) {
		t.Fatalf("trainer view: %v", d)
	}
	evs := c.do("GET", "/api/v1/students/"+id+"/activity?days=2", nil, 200)["events"].([]any)
	found := false
	for _, e := range evs {
		if m := e.(map[string]any); m["kind"] == "anamnese" && m["detail"] != nil {
			found = true
		}
	}
	if !found {
		t.Fatalf("evento: %v", evs)
	}
	g2 := a.do("GET", "/api/v1/student/anamnese", nil, 200)
	if g2["done"] != true || len(g2["answers"].([]any)) != n || g2["answered_at"] == nil {
		t.Fatalf("get2: %v", g2)
	}
}
