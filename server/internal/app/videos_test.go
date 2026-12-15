package app

import (
	"net/url"
	"strconv"
	"strings"
	"testing"
)

func libID(t *testing.T, c *client, q string) string {
	t.Helper()
	for _, e := range c.do("GET", "/api/v1/exercises?q="+url.QueryEscape(q), nil, 200)["_"].([]any) {
		m := e.(map[string]any)
		if !strings.EqualFold(m["name"].(string), q) {
			continue
		}
		return strconv.Itoa(int(m["id"].(float64)))
	}
	t.Fatalf("exercício %q não achado", q)
	return ""
}

func planItems(p map[string]any) []map[string]any {
	var out []map[string]any
	for _, d := range p["days"].([]any) {
		for _, e := range d.(map[string]any)["exercises"].([]any) {
			out = append(out, e.(map[string]any))
		}
	}
	return out
}

func TestVideosDeExercicio(t *testing.T) {
	srv := newTestServer(t)
	c := &client{t: t, srv: srv}
	c.token = c.do("POST", "/api/v1/auth/signup", map[string]string{"email": "v@p.com", "password": "123456"}, 201)["token"].(string)

	// só o Leg press 45° vem com vídeo de teste
	withVideo := 0
	for _, e := range c.do("GET", "/api/v1/exercises", nil, 200)["_"].([]any) {
		m := e.(map[string]any)
		if m["video_url"] != "" {
			withVideo++
			if m["name"] != "Leg press 45°" || m["video_url"] != "/aluno/assets/leg-press-45-teste.mp4" {
				t.Fatalf("vídeo inesperado: %v", m)
			}
		}
	}
	if withVideo != 1 {
		t.Fatalf("esperava 1 exercício com vídeo, veio %d", withVideo)
	}

	st := c.do("POST", "/api/v1/students", map[string]string{"name": "Marina Teste", "email": "mv@x.com"}, 201)
	id := strconv.Itoa(int(st["id"].(float64)))
	code, _ := st["invite_code"].(string)
	c.do("POST", "/api/v1/students/"+id+"/plans", map[string]any{"title": "F", "days": []any{
		map[string]any{"name": "A", "exercises": []any{
			map[string]any{"name": "Leg press 45°", "sets": 3},
			map[string]any{"name": "Supino reto com barra", "sets": 3},
			map[string]any{"name": "Exercício inventado", "sets": 3},
		}},
	}}, 201)

	a := &client{t: t, srv: srv}
	a.token = a.do("POST", "/api/v1/student/login", map[string]string{"email": "mv@x.com", "invite_code": code}, 200)["token"].(string)
	items := planItems(a.do("GET", "/api/v1/student/me", nil, 200)["active_plan"].(map[string]any))
	if items[0]["video_url"] != "/aluno/assets/leg-press-45-teste.mp4" || items[0]["exercise_id"] == nil {
		t.Fatalf("item com vídeo: %v", items[0])
	}
	if _, ok := items[1]["video_url"]; ok {
		t.Fatalf("supino não devia ter vídeo: %v", items[1])
	}
	supinoID := strconv.Itoa(int(items[1]["exercise_id"].(float64)))

	// pedido de vídeo: primeira vez 201, repetido 200 already, um evento só
	r := a.do("POST", "/api/v1/student/exercises/"+supinoID+"/pedir-video", nil, 201)
	if r["already"] != false {
		t.Fatalf("primeiro pedido: %v", r)
	}
	r = a.do("POST", "/api/v1/student/exercises/"+supinoID+"/pedir-video", nil, 200)
	if r["already"] != true {
		t.Fatalf("pedido repetido: %v", r)
	}
	a.do("POST", "/api/v1/student/exercises/0/pedir-video", map[string]string{"name": "Exercício inventado"}, 201)
	a.do("POST", "/api/v1/student/exercises/0/pedir-video", map[string]string{"name": "exercício inventado"}, 200)
	a.do("POST", "/api/v1/student/exercises/999999/pedir-video", nil, 404)
	a.do("POST", "/api/v1/student/exercises/0/pedir-video", map[string]string{}, 400)
	n := 0
	for _, e := range c.do("GET", "/api/v1/students/"+id+"/activity", nil, 200)["events"].([]any) {
		if e.(map[string]any)["kind"] == "video_request" {
			n++
		}
	}
	if n != 2 {
		t.Fatalf("eventos video_request: %d", n)
	}
	items = planItems(a.do("GET", "/api/v1/student/me", nil, 200)["active_plan"].(map[string]any))
	if items[1]["video_requested"] != true || items[2]["video_requested"] != true || items[0]["video_requested"] == true {
		t.Fatalf("video_requested: %v", items)
	}

	// treinador põe vídeo num global: vira override só dele
	sup := libID(t, c, "Supino reto com barra")
	c.do("PATCH", "/api/v1/exercises/"+sup, map[string]string{"video_url": "javascript:alert(1)"}, 400)
	p := c.do("PATCH", "/api/v1/exercises/"+sup, map[string]string{"video_url": "https://exemplo.com/supino.mp4"}, 200)
	if p["override"] != true || p["video_url"] != "https://exemplo.com/supino.mp4" {
		t.Fatalf("override: %v", p)
	}
	items = planItems(a.do("GET", "/api/v1/student/me", nil, 200)["active_plan"].(map[string]any))
	if items[1]["video_url"] != "https://exemplo.com/supino.mp4" {
		t.Fatalf("aluno não vê o vídeo do override: %v", items[1])
	}
	other := &client{t: t, srv: srv}
	other.token = other.do("POST", "/api/v1/auth/signup", map[string]string{"email": "v2@p.com", "password": "123456"}, 201)["token"].(string)
	for _, e := range other.do("GET", "/api/v1/exercises?q=supino%20reto%20com%20barra", nil, 200)["_"].([]any) {
		if e.(map[string]any)["video_url"] != "" {
			t.Fatal("override vazou para outro treinador")
		}
	}

	// exercício privado: grava direto
	priv := c.do("POST", "/api/v1/exercises", map[string]string{"name": "Meu exercício", "grupo": "Costas"}, 201)
	pid := strconv.Itoa(int(priv["id"].(float64)))
	p = c.do("PATCH", "/api/v1/exercises/"+pid, map[string]any{"video_url": "/aluno/assets/x.mp4", "video_thumb": "/aluno/assets/x.jpg"}, 200)
	if p["override"] != false || p["video_thumb"] != "/aluno/assets/x.jpg" {
		t.Fatalf("privado: %v", p)
	}
	other.do("PATCH", "/api/v1/exercises/"+pid, map[string]string{"video_url": "https://a.b/c.mp4"}, 404)
	c.do("PATCH", "/api/v1/exercises/"+pid, map[string]string{}, 400)

	// salvar a ficha de volta não grava os campos de vídeo
	pl := c.do("GET", "/api/v1/students/"+id+"/plans", nil, 200)["_"].([]any)[0].(map[string]any)
	planID := strconv.Itoa(int(pl["id"].(float64)))
	c.do("PUT", "/api/v1/plans/"+planID, map[string]any{"title": "F", "days": pl["days"]}, 200)
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (func() bool {
		for i := 0; i+len(sub) <= len(s); i++ {
			if s[i:i+len(sub)] == sub {
				return true
			}
		}
		return false
	})()
}
