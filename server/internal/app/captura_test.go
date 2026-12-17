package app

import "testing"

// As séries contadas pela câmera (app do aluno) chegam como "cam" no exercício e
// ficam no histórico, tanto no "Só registrar" quanto ao finalizar a sessão.
func TestTreinoContadoPelaCamera(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	c.token = c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "p@p.com", "password": "123456"}, 201)["token"].(string)
	st := c.do("POST", "/api/v1/students", map[string]string{"name": "Ana", "email": "a@x.com"}, 201)
	id := itoa(int(st["id"].(float64)))
	a := &client{t: t, srv: srv}
	a.token = a.do("POST", "/api/v1/student/login", map[string]string{"email": "a@x.com", "invite_code": st["invite_code"].(string)}, 200)["token"].(string)

	ex := map[string]any{"name": "Agachamento", "sets_done": "3", "reps": "8", "load": "40",
		"cam": map[string]any{"reps": []int{10, 9, 8}, "valid": 26, "score": 84}}
	w := a.do("POST", "/api/v1/student/workout", map[string]any{"plan_day": "Treino A", "exercises_done": []any{ex}}, 201)
	got := w["event"].(map[string]any)["detail"].(map[string]any)["exercises_done"].([]any)[0].(map[string]any)
	cam, ok := got["cam"].(map[string]any)
	if !ok || len(cam["reps"].([]any)) != 3 || cam["valid"].(float64) != 26 || cam["score"].(float64) != 84 {
		t.Fatalf("cam perdido no registro: %v", got)
	}
	// sem câmera, o exercício sai como antes (sem o campo)
	w = a.do("POST", "/api/v1/student/workout", map[string]any{"exercises_done": []any{map[string]any{"name": "Supino", "sets_done": 3}}}, 201)
	if _, has := w["event"].(map[string]any)["detail"].(map[string]any)["exercises_done"].([]any)[0].(map[string]any)["cam"]; has {
		t.Fatal("cam não deveria aparecer sem câmera")
	}
	// lixo vindo do cliente é recusado
	a.do("POST", "/api/v1/student/workout", map[string]any{"exercises_done": []any{map[string]any{"name": "X", "cam": map[string]any{"reps": "muitas"}}}}, 400)

	a.do("POST", "/api/v1/student/workout", map[string]any{"exercises_done": []any{map[string]any{"name": "X", "cam": map[string]any{"reps": []int{10}, "score": 150}}}}, 400)

	// o personal vê na linha do tempo
	evs := c.do("GET", "/api/v1/students/"+id+"/activity?days=7", nil, 200)["events"].([]any)
	found := false
	for _, e := range evs {
		d, _ := e.(map[string]any)["detail"].(map[string]any)
		if d == nil || d["plan_day"] != "Treino A" {
			continue
		}
		found = d["exercises_done"].([]any)[0].(map[string]any)["cam"] != nil
	}
	if !found {
		t.Fatalf("personal não vê a contagem da câmera: %v", evs)
	}
}
