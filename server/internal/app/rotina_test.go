package app

import (
	"strconv"
	"testing"
)

// Frequência e divisão vivem na ficha do aluno: vêm do modelo aplicado e o personal edita na ficha.
func TestRotinaDaFicha(t *testing.T) {
	c := &client{t: t, srv: newTestServer(t)}
	c.token = c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "p@p.com", "password": "123456"}, 201)["token"].(string)
	sid := strconv.Itoa(int(c.do("POST", "/api/v1/students", map[string]string{"name": "Marina", "email": "m@x.com"}, 201)["id"].(float64)))

	// modelo 4x Upper/Lower aplicado no aluno vira ficha com a mesma rotina
	tpl := c.do("POST", "/api/v1/plan-templates", map[string]any{"title": "UL 4x", "frequency": 4, "split": "Upper/Lower",
		"days": []any{map[string]any{"name": "Superior A", "exercises": []any{map[string]any{"name": "Supino reto com barra", "sets": 4, "reps": "8"}}}, map[string]any{"name": "Inferior A"}}}, 201)
	tid := strconv.Itoa(int(tpl["id"].(float64)))
	applied := c.do("POST", "/api/v1/plan-templates/"+tid+"/apply", map[string]any{"student_id": sid}, 201)
	pid := strconv.Itoa(int(applied["plan_id"].(float64)))
	p := c.do("GET", "/api/v1/plans/"+pid, nil, 200)
	if p["frequency"].(float64) != 4 || p["split"] != "Upper/Lower" {
		t.Fatalf("ficha deveria herdar a rotina do modelo: %v %v", p["frequency"], p["split"])
	}
	if ex, ok := p["days"].([]any)[1].(map[string]any)["exercises"].([]any); !ok || len(ex) != 0 {
		t.Fatalf("dia vazio deveria sair como [] (a UI faz .map): %v", p["days"])
	}

	// editar na ficha muda só o que veio no corpo
	p = c.do("PUT", "/api/v1/plans/"+pid, map[string]any{"frequency": 3}, 200)
	if p["frequency"].(float64) != 3 || p["split"] != "Upper/Lower" || p["title"] != "UL 4x" {
		t.Fatalf("PUT parcial: %v", p)
	}
	p = c.do("PUT", "/api/v1/plans/"+pid, map[string]any{"split": " PPL "}, 200)
	if p["split"] != "PPL" || p["frequency"].(float64) != 3 {
		t.Fatalf("divisão: %v", p)
	}
	c.do("PUT", "/api/v1/plans/"+pid, map[string]any{"frequency": 7}, 400)
	c.do("POST", "/api/v1/students/"+sid+"/plans", map[string]any{"title": "x", "frequency": 1}, 400)

	// ficha criada à mão também guarda a rotina; o modelo não muda
	np := c.do("POST", "/api/v1/students/"+sid+"/plans", map[string]any{"title": "Manual", "frequency": 5, "split": "ABC"}, 201)
	if np["frequency"].(float64) != 5 || np["split"] != "ABC" {
		t.Fatalf("ficha manual: %v", np)
	}
	if got := c.do("GET", "/api/v1/plan-templates/"+tid, nil, 200); got["frequency"].(float64) != 4 || got["split"] != "Upper/Lower" {
		t.Fatalf("modelo mudou: %v", got)
	}
}
