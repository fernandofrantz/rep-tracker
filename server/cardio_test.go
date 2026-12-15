package main

import "testing"

func TestTreinoCardio(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	c.token = c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "p@p.com", "password": "123456"}, 201)["token"].(string)
	st := c.do("POST", "/api/v1/students", map[string]string{"name": "Ana", "email": "a@x.com"}, 201)
	a := &client{t: t, srv: srv}
	a.token = a.do("POST", "/api/v1/student/login", map[string]string{"email": "a@x.com", "invite_code": st["invite_code"].(string)}, 200)["token"].(string)
	a.do("POST", "/api/v1/student/workout", map[string]any{"kind": "cardio", "minutes": 9999}, 400)
	w := a.do("POST", "/api/v1/student/workout", map[string]any{"kind": "cardio", "modality": "Esteira", "minutes": "35", "distance_km": 4.2}, 201)
	d := w["event"].(map[string]any)["detail"].(map[string]any)
	if d["kind"] != "cardio" || d["modality"] != "Esteira" || d["minutes"].(float64) != 35 || d["distance_km"] != "4.2" {
		t.Fatalf("cardio: %v", d)
	}
}
