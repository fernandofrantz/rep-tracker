package app

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"

	"rep-tracker/server/internal/platform/db/dbtest"
)

func TestTrocaDeExercicio(t *testing.T) {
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
	signup := func(email string) string {
		return call("", "POST", "auth/signup", obj{"email": email, "password": "123456"}, 201)["token"].(string)
	}
	trainer, other := signup("a@teste.com"), signup("b@teste.com")
	const original = "Supino reto com barra"
	const alt = "Supino do personal"
	for token, name := range map[string]string{trainer: alt, other: "Privado alheio"} {
		call(token, "POST", "exercises", obj{"name": name, "grupo": "Peito"}, 201)
	}
	student := call(trainer, "POST", "students", obj{"name": "Maria Silva", "email": "m@teste.com"}, 201)
	sid := fmt.Sprint(student["id"])
	token := call("", "POST", "student/login", obj{"email": student["email"], "invite_code": student["invite_code"]}, 200)["token"].(string)
	const get = "student/exercicios-alternativas?nome=Supino+reto"
	call("", "GET", get, nil, 401)
	for _, path := range []string{get, get + "+com+barra"} {
		options := call(token, "GET", path, nil, 200)["items"].([]any)
		if !slices.Contains(options, alt) || !slices.Contains(options, "Supino reto com halteres") || slices.Contains(options, "Privado alheio") || slices.Contains(options, "Leg press 45°") || (path != get && slices.Contains(options, original)) {
			t.Fatal(options)
		}
	}
	days := []any{obj{"name": "A", "exercises": []any{"Livre", obj{"name": original, "sets": 4, "reps": "8-10", "rest_s": 90, "load": "20 kg", "notes": "Avisar"}}}, obj{"exercises": "Supino reto 4x8-10\nPrancha"}, obj{"texto": "Remada 3 × 12"}, obj{"text": "Agachamento"}, obj{}}
	input := obj{"title": "Ficha", "days": days, "frequency": 5}
	plans := "students/" + sid + "/plans"
	old := call(trainer, "POST", plans, input, 201)
	p := call(trainer, "POST", plans, input, 201)
	id := fmt.Sprint(p["id"])
	model := call(trainer, "POST", "plan-templates", input, 201)
	for path, v := range map[string]obj{"plans/" + id: p, "plan-templates/" + fmt.Sprint(model["id"]): model} {
		saved := call(trainer, "PUT", path, obj{"days": v["days"]}, 200)
		items := planItems(saved)
		if len(items) != 6 || items[1]["notes"] != "Avisar" || items[2]["name"] != "Supino reto" || items[2]["sets"] != float64(4) || items[2]["reps"] != "8-10" || items[4]["sets"] != float64(3) || items[5]["name"] != "Agachamento" {
			t.Fatal(saved)
		}
	}
	second := call(trainer, "POST", "students", obj{"name": "José", "email": "j@teste.com"}, 201)
	foreign := call(trainer, "POST", fmt.Sprintf("students/%v/plans", second["id"]), input, 201)
	url := "student/plans/" + id + "/trocar"
	ask := obj{"day": 0, "index": 1, "request": true, "reason": "Ombro"}
	for _, bad := range []obj{old, foreign} {
		call(token, "POST", fmt.Sprintf("student/plans/%v/trocar", bad["id"]), ask, 404)
	}
	for _, bad := range []obj{{"day": -1, "index": 1, "request": true}, {"day": 0, "index": 2, "request": true}, {"index": 1, "request": true}, {"day": 0, "index": 0, "to": alt}, {"day": 0, "index": 1, "to": original}, {"day": 0, "index": 1, "to": "Privado alheio"}, {"day": 0, "index": 1, "to": "Leg press 45°"}} {
		call(token, "POST", url, bad, 400)
	}
	session := call(token, "POST", "student/sessions/start", obj{"plan_id": p["id"], "day": "A"}, 201)["session"].(obj)
	const done = `[{"name":"Remada"}]`
	if _, err := app.DB.Exec("UPDATE workout_sessions SET exercises_json=?, nota='Antes' WHERE id=?", done, session["id"]); err != nil {
		t.Fatal(err)
	}
	call(token, "POST", url, ask, 200)
	active := func() obj { return call(token, "GET", "student/me", nil, 200)["active_plan"].(obj) }
	if !reflect.DeepEqual(active()["days"], p["days"]) {
		t.Fatal("pedido alterou a ficha")
	}
	swap := obj{"day": 0, "index": 1, "to": alt, "exercise": original}
	call(token, "POST", url, swap, 200)
	call(token, "POST", url, swap, 409)
	e := planItems(active())[1]
	if e["name"] != alt || e["notes"] != "Avisar" || e["sets"] != float64(4) || e["reps"] != "8-10" || e["rest_s"] != float64(90) || e["load"] != "20 kg" {
		t.Fatal(e)
	}
	call(token, "POST", fmt.Sprintf("student/sessions/%v/finish", session["id"]), obj{"nota": "Depois"}, 200)
	var raw, note string
	if err := app.DB.QueryRow("SELECT exercises_json,nota FROM workout_sessions WHERE id=?", session["id"]).Scan(&raw, &note); err != nil || raw != done || !strings.Contains(note, "Antes") || !strings.Contains(note, "pediu troca") || !strings.Contains(note, "trocou") || !strings.Contains(note, "Depois") {
		t.Fatal(err, raw, note)
	}
	alerts := call(trainer, "GET", "notificacoes", nil, 200)["notificacoes"].([]any)
	events := call(trainer, "GET", "students/"+sid+"/activity", nil, 200)["events"].([]any)
	for _, kind := range []string{"exercise_swap", "swap_request"} {
		var messages, records []obj
		for _, x := range alerts {
			if x.(obj)["kind"] == kind {
				messages = append(messages, x.(obj))
			}
		}
		for _, x := range events {
			if x.(obj)["kind"] == kind {
				records = append(records, x.(obj))
			}
		}
		if len(messages) != 1 || len(records) != 1 {
			t.Fatal(alerts, events)
		}
		n := messages[0]
		data := n["dados"].(obj)
		if n["alvo"].(obj)["hash"] != "#/aluno/"+sid+"/treino?foco=troca&item=0-1&plan="+id || !reflect.DeepEqual(data, records[0]["detail"]) || data["exercise"] != original || data["day_name"] != "A" || (kind == "exercise_swap" && data["to"] != alt) || (kind == "swap_request" && data["reason"] != "Ombro") {
			t.Fatal(n, records)
		}
	}
}
