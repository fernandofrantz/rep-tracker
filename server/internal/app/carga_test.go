package app

import (
	"strconv"
	"testing"
)

// Personal aplica uma carga nova a partir da sugestão (a regra de subir/manter é testada em progression); se a ficha mudou desde a sugestão, 409 e nada muda.
func TestAplicarSugestaoDeCarga(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	c.token = c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "p@p.com", "password": "123456"}, 201)["token"].(string)
	st := c.do("POST", "/api/v1/students", map[string]string{"name": "Bia", "email": "bia@x.com"}, 201)
	sid := strconv.Itoa(int(st["id"].(float64)))
	plan := c.do("POST", "/api/v1/students/"+sid+"/plans", map[string]any{"title": "A", "days": []any{
		map[string]any{"name": "Treino A", "exercises": []any{map[string]any{"name": "Agachamento", "sets": 3, "reps": "10", "load": "40 kg"}}}}}, 201)
	pid := strconv.Itoa(int(plan["id"].(float64)))

	a := &client{t: t, srv: srv}
	a.token = a.do("POST", "/api/v1/student/login", map[string]string{"email": "bia@x.com", "invite_code": st["invite_code"].(string)}, 200)["token"].(string)
	for i := 0; i < 1; i++ {
		a.do("POST", "/api/v1/student/workout", map[string]any{"plan_day": "Treino A", "exercises_done": []any{
			map[string]any{"name": "Agachamento", "sets_done": 3, "reps": "10", "load": "40 kg"}}}, 201)
	}

	sg := c.do("GET", "/api/v1/students/"+sid+"/sugestoes-carga", nil, 200)
	s := sg["sugestoes"].([]any)[0].(map[string]any)
	if s["exercicio"] != "Agachamento" || s["carga_ficha"] != "40 kg" || sg["plan_id"].(float64) != plan["id"].(float64) {
		t.Fatalf("sugestão: %v", sg)
	}
	s["carga_sugerida"] = "42.5 kg" // o que o botão "Subir" mandaria
	body := map[string]any{"day": s["dia_index"], "load": s["carga_sugerida"], "exercise": s["exercicio"], "from": s["carga_ficha"]}
	path := "/api/v1/plans/" + pid + "/exercises/" + strconv.Itoa(int(s["exercicio_index"].(float64)))
	c.do("PATCH", path, body, 200)
	ex := c.do("GET", "/api/v1/plans/"+pid, nil, 200)["days"].([]any)[0].(map[string]any)["exercises"].([]any)[0].(map[string]any)
	if ex["load"] != s["carga_sugerida"] || ex["load"] == "40 kg" {
		t.Fatalf("carga não subiu: %v (sugestão %v)", ex["load"], s["carga_sugerida"])
	}

	// segundo toque com a mesma sugestão (tela velha): conflito, carga fica como está
	c.do("PATCH", path, body, 409)
	body["from"], body["exercise"] = ex["load"], "Supino"
	c.do("PATCH", path, body, 409)
	again := c.do("GET", "/api/v1/plans/"+pid, nil, 200)["days"].([]any)[0].(map[string]any)["exercises"].([]any)[0].(map[string]any)
	if again["load"] != ex["load"] {
		t.Fatalf("conflito mudou a carga: %v", again["load"])
	}
	// sem os campos opcionais continua como antes
	c.do("PATCH", path, map[string]any{"day": 0, "load": "50"}, 200)
}
