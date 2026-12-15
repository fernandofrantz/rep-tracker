package main

import (
	"net/http"
	"strconv"
	"testing"
)

func TestBibliotecaECarga(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	anon := &client{t: t, srv: srv}
	anon.do("GET", "/api/v1/exercises", nil, 401)
	c.token = c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "p@p.com", "password": "123456"}, 201)["token"].(string)

	all := c.do("GET", "/api/v1/exercises", nil, 200)["_"].([]any)
	if len(all) < 60 {
		t.Fatalf("biblioteca pequena: %d", len(all))
	}
	if first := all[0].(map[string]any); first["grupo"] != "Peito" || first["privado"] != false {
		t.Fatalf("ordem: %v", first)
	}
	if n := len(c.do("GET", "/api/v1/exercises?q=PUXADA", nil, 200)["_"].([]any)); n < 2 {
		t.Fatalf("busca: %d", n)
	}
	if n := len(c.do("GET", "/api/v1/exercises?q=gluteo", nil, 200)["_"].([]any)); n < 4 {
		t.Fatalf("busca sem acento: %d", n)
	}
	for _, e := range c.do("GET", "/api/v1/exercises?grupo=bíceps", nil, 200)["_"].([]any) {
		if e.(map[string]any)["grupo"] != "Bíceps" {
			t.Fatalf("grupo: %v", e)
		}
	}
	c.do("POST", "/api/v1/exercises", map[string]string{"name": "Meu remo", "grupo": "Marte"}, 400)
	c.do("POST", "/api/v1/exercises", map[string]string{"name": "supino reto com barra", "grupo": "Peito"}, 409)
	ex := c.do("POST", "/api/v1/exercises", map[string]string{"name": "Remo cavalinho", "grupo": "costas", "equipamento": "Barra T"}, 201)
	if ex["privado"] != true || ex["grupo"] != "Costas" {
		t.Fatalf("privado: %v", ex)
	}
	other := &client{t: t, srv: srv}
	other.token = other.do("POST", "/api/v1/auth/signup", map[string]string{"email": "o@p.com", "password": "123456"}, 201)["token"].(string)
	if n := len(other.do("GET", "/api/v1/exercises?q=cavalinho", nil, 200)["_"].([]any)); n != 0 {
		t.Fatal("exercício privado vazou")
	}
	if n := len(c.do("GET", "/api/v1/exercises?q=cavalinho", nil, 200)["_"].([]any)); n != 1 {
		t.Fatal("dono não vê o privado")
	}
	if len(c.do("GET", "/api/v1/exercises/grupos", nil, 200)["_"].([]any)) != 10 {
		t.Fatal("grupos")
	}

	st := c.do("POST", "/api/v1/students", map[string]string{"name": "Ana", "email": "a@x.com"}, 201)
	id := strconv.Itoa(int(st["id"].(float64)))
	plan := c.do("POST", "/api/v1/students/"+id+"/plans", map[string]any{"title": "F1", "days": []any{
		map[string]any{"name": "A", "exercises": []any{map[string]any{"name": "Supino", "sets": 3, "reps": "10", "load": "40 kg"}}},
		map[string]any{"name": "B", "exercises": []any{map[string]any{"name": "Remada", "sets": 3, "reps": "10", "load": "30"}, map[string]any{"name": "Rosca", "sets": 3, "reps": "10", "load": "12"}}},
	}}, 201)
	pid := strconv.Itoa(int(plan["id"].(float64)))

	up := c.do("PATCH", "/api/v1/plans/"+pid+"/exercises", map[string]any{"day": 0, "idx": 0, "load": 45}, 200)
	if up["days"].([]any)[0].(map[string]any)["exercises"].([]any)[0].(map[string]any)["load"] != "45 kg" {
		t.Fatalf("carga: %v", up)
	}
	c.do("PATCH", "/api/v1/plans/"+pid+"/exercises/1", map[string]any{"day": 1, "load": "14"}, 200)
	c.do("PATCH", "/api/v1/plans/"+pid+"/exercises", map[string]any{"day": 1, "idx": 5, "load": "9"}, 400)
	c.do("PATCH", "/api/v1/plans/"+pid+"/exercises", map[string]any{"day": 3, "idx": 0, "load": "9"}, 400)
	c.do("PATCH", "/api/v1/plans/"+pid+"/exercises", map[string]any{"day": 0, "idx": 0}, 400)
	other.do("PATCH", "/api/v1/plans/"+pid+"/exercises", map[string]any{"day": 0, "idx": 0, "load": "50"}, 404)

	evs := c.do("GET", "/api/v1/students/"+id+"/activity?days=3", nil, 200)["events"].([]any)
	var changes []map[string]any
	for _, e := range evs {
		if m := e.(map[string]any); m["kind"] == "load_change" {
			changes = append(changes, m["detail"].(map[string]any))
		}
	}
	if len(changes) != 2 {
		t.Fatalf("eventos: %v", evs)
	}
	d := changes[1] // mais antigo (primeiro PATCH)
	if d["exercise"] != "Supino" || d["old"] != "40 kg" || d["new"] != "45 kg" || d["old_kg"].(float64) != 40 || d["new_kg"].(float64) != 45 || d["day"].(float64) != 0 || d["plan_title"] != "F1" {
		t.Fatalf("detail: %v", d)
	}
	_ = http.StatusOK
}
