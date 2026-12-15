package main

import (
	"encoding/json"
	"net/http"
	"strconv"
	"testing"
)

func TestFichasEAluno(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	c.token = c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "p@p.com", "password": "123456"}, 201)["token"].(string)
	st := c.do("POST", "/api/v1/students", map[string]string{"name": "Marina", "email": "m@x.com"}, 201)
	id := strconv.Itoa(int(st["id"].(float64)))
	code := st["invite_code"].(string)

	c.do("POST", "/api/v1/students/"+id+"/plans", map[string]any{"title": " "}, 400)
	plan := map[string]any{
		"title": "Hipertrofia — fase 1", "notes": "Aquecer 10 min",
		"days": []any{
			map[string]any{"name": "Treino A", "exercises": []any{
				map[string]any{"name": "Agachamento", "sets": 4, "reps": "8-10", "load": 40, "rest_s": 90},
				map[string]any{"name": "Leg press", "sets": "3", "reps": 12, "load": "120 kg"},
				map[string]any{"name": ""},
			}},
			map[string]any{"name": "", "exercises": []any{map[string]any{"name": "Supino", "sets": 4, "reps": 8}}},
		},
	}
	p1 := c.do("POST", "/api/v1/students/"+id+"/plans", plan, 201)
	days := p1["days"].([]any)
	ex := days[0].(map[string]any)["exercises"].([]any)
	if len(ex) != 2 || ex[0].(map[string]any)["load"] != "40" || ex[1].(map[string]any)["sets"].(float64) != 3 || days[1].(map[string]any)["name"] != "Treino B" || p1["active"] != true {
		t.Fatalf("plano: %v", p1)
	}
	p1id := strconv.Itoa(int(p1["id"].(float64)))
	p2 := c.do("POST", "/api/v1/students/"+id+"/plans", map[string]any{"title": "Ficha 2"}, 201)
	p2id := strconv.Itoa(int(p2["id"].(float64)))
	if c.do("GET", "/api/v1/plans/"+p1id, nil, 200)["active"] != false {
		t.Fatal("criar ficha ativa deveria desativar a anterior")
	}
	c.do("PUT", "/api/v1/plans/"+p1id, map[string]any{"active": true, "notes": "nova"}, 200)
	list := c.do("GET", "/api/v1/students/"+id+"/plans", nil, 200)["_"].([]any)
	if len(list) != 2 || list[0].(map[string]any)["id"].(float64) != p1["id"].(float64) || list[1].(map[string]any)["active"] != false {
		t.Fatalf("lista: %v", list)
	}
	c.do("DELETE", "/api/v1/plans/"+p2id, nil, 200)
	c.do("GET", "/api/v1/plans/"+p2id, nil, 404)

	// outro treinador
	o := &client{t: t, srv: srv}
	o.token = o.do("POST", "/api/v1/auth/signup", map[string]string{"email": "o@p.com", "password": "123456"}, 201)["token"].(string)
	o.do("GET", "/api/v1/plans/"+p1id, nil, 404)
	o.do("PUT", "/api/v1/plans/"+p1id, map[string]any{"title": "x"}, 404)
	o.do("GET", "/api/v1/students/"+id+"/plans", nil, 404)

	// aluno
	a := &client{t: t, srv: srv}
	a.do("GET", "/api/v1/student/me", nil, 401)
	a.token = a.do("POST", "/api/v1/student/login", map[string]string{"email": "m@x.com", "invite_code": code}, 200)["token"].(string)
	a.do("POST", "/api/v1/student/workout", nil, 201)
	w := a.do("POST", "/api/v1/student/workout", map[string]any{"plan_day": "Treino A", "exercises_done": []any{
		map[string]any{"name": "Agachamento", "sets_done": 4, "reps": 10, "load": "42.5"},
	}}, 201)
	det := w["event"].(map[string]any)["detail"].(map[string]any)
	if det["plan_day"] != "Treino A" || det["plan_title"] != "Hipertrofia — fase 1" {
		t.Fatalf("treino: %v", w)
	}
	me := a.do("GET", "/api/v1/student/me", nil, 200)
	if me["active_plan"].(map[string]any)["title"] != "Hipertrofia — fase 1" || me["stats"].(map[string]any)["workouts_total"].(float64) != 2 {
		t.Fatalf("me: %v", me)
	}
	if len(me["activity"].(map[string]any)["days"].([]any)) != 365 {
		t.Fatal("heatmap do aluno")
	}

	// treinador vê o detalhe na linha do tempo; eventos sem detalhe não trazem o campo
	act := c.do("GET", "/api/v1/students/"+id+"/activity?days=7", nil, 200)
	evs := act["events"].([]any)
	first := evs[0].(map[string]any)
	if first["kind"] != "workout" || first["detail"] == nil {
		t.Fatalf("activity: %v", evs)
	}
	for _, e := range evs[1:] {
		if _, has := e.(map[string]any)["detail"]; has {
			t.Fatalf("detail inesperado: %v", e)
		}
	}

	// exportação
	req, _ := http.NewRequest("GET", srv.URL+"/api/v1/student/export", nil)
	req.Header.Set("Authorization", "Bearer "+a.token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var exp map[string]any
	json.NewDecoder(res.Body).Decode(&exp)
	if res.Header.Get("Content-Disposition") == "" || exp["format"] != "rep-tracker-export/v1" || len(exp["events"].([]any)) != 4 || len(exp["plans"].([]any)) != 1 {
		t.Fatalf("export: %v", exp)
	}
}
