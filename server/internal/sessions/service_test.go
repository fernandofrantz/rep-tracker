package sessions

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/platform/kit/kittest"
)

type logCall struct {
	student int64
	at      time.Time
	detail  map[string]any
}

type fakeLogger struct{ calls []logCall }

func (f *fakeLogger) LogWorkout(_ context.Context, sid int64, at time.Time, d map[string]any) error {
	f.calls = append(f.calls, logCall{sid, at, d})
	return nil
}

func setup(t *testing.T) (*Service, *kittest.Clock, *fakeLogger, *http.ServeMux) {
	db := kittest.DB(t)
	clk, lg, mux := kittest.NewClock(), &fakeLogger{}, http.NewServeMux()
	s, err := Register(context.Background(), mux, Deps{DB: db, Auth: kittest.Auth{DB: db}, Workout: lg, Now: clk.Now})
	if err != nil {
		t.Fatal(err)
	}
	return s, clk, lg, mux
}

func TestEsquecidoAbertoFechaSozinho(t *testing.T) {
	s, clk, lg, _ := setup(t)
	ctx, st := context.Background(), kit.Student{ID: 10, TrainerID: 1, Name: "Marina"}
	sess, _, err := s.Start(ctx, st, StartInput{Day: "A - Peito", Tipo: Musculacao})
	if err != nil {
		t.Fatal(err)
	}
	clk.Add(40 * time.Minute)
	if _, err := s.Ping(ctx, st, sess.ID); err != nil {
		t.Fatal(err)
	}
	clk.Add(5 * 24 * time.Hour) // esqueceu o app aberto
	act, err := s.Active(ctx, st.ID)
	if err != nil || act != nil {
		t.Fatalf("sessão deveria ter fechado: %+v %v", act, err)
	}
	if len(lg.calls) != 1 {
		t.Fatalf("treino logado %d vezes", len(lg.calls))
	}
	d := lg.calls[0].detail
	if d["duracao_min"] != 50 || d["auto_encerrada"] != true || d["plan_day"] != "A - Peito" {
		t.Fatalf("detalhe: %v", d)
	}
	// Terminar depois não loga de novo.
	if _, err := s.Finish(ctx, st, sess.ID, FinishInput{}); err == nil {
		t.Fatal("finish de sessão encerrada deveria falhar")
	}
	if len(lg.calls) != 1 {
		t.Fatal("logou duas vezes")
	}
}

func TestNovaSessaoFechaAnterior(t *testing.T) {
	s, clk, lg, _ := setup(t)
	ctx, st := context.Background(), kit.Student{ID: 10, TrainerID: 1}
	a, _, _ := s.Start(ctx, st, StartInput{Tipo: Musculacao})
	clk.Add(30 * time.Minute)
	b, closed, err := s.Start(ctx, st, StartInput{Tipo: Cardio})
	if err != nil || closed == nil || closed.ID != a.ID || closed.Motivo != MotivoNovaSessao || *closed.DurationMin != 10 {
		t.Fatalf("anterior: %+v %v", closed, err)
	}
	clk.Add(25 * time.Minute)
	km := 4.2
	f, err := s.Finish(ctx, st, b.ID, FinishInput{Modality: "Esteira", DistanceKm: &km})
	if err != nil || f.AutoEncerrada || *f.DurationMin != 25 {
		t.Fatalf("cardio: %+v %v", f, err)
	}
	d := lg.calls[1].detail
	if d["kind"] != "cardio" || d["modality"] != "Esteira" || d["minutes"] != 25 || d["distance_km"] != "4.2" {
		t.Fatalf("detalhe cardio fora do formato de /student/workout: %v", d)
	}
}

func TestResumoSemanalHTTP(t *testing.T) {
	s, clk, _, mux := setup(t)
	ctx, st := context.Background(), kit.Student{ID: 10, TrainerID: 1}
	x, _, _ := s.Start(ctx, st, StartInput{Tipo: Musculacao})
	clk.Add(50 * time.Minute)
	s.Finish(ctx, st, x.ID, FinishInput{})
	y, _, _ := s.Start(ctx, st, StartInput{Tipo: Cardio})
	clk.Add(20 * time.Minute)
	s.Finish(ctx, st, y.ID, FinishInput{})
	cases := []struct {
		tok, path string
		code      int
		want      string
	}{
		{"t1", "/api/v1/students/10/sessions/resumo", 200, `"cardio_min":20,"musculacao_min":50`},
		{"t2", "/api/v1/students/10/sessions/resumo", 404, "não encontrado"},
		{"", "/api/v1/students/10/sessions/resumo", 401, "login"},
		{"s10", "/api/v1/student/sessions/active", 200, `"session":null`},
	}
	for _, c := range cases {
		req := httptest.NewRequest("GET", c.path, nil)
		req.Header.Set("Authorization", "Bearer "+c.tok)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != c.code || !strings.Contains(rec.Body.String(), c.want) {
			t.Errorf("%s %s = %d %s", c.tok, c.path, rec.Code, rec.Body.String())
		}
	}
}

func TestStartValida(t *testing.T) {
	for _, c := range []struct {
		in StartInput
		ok bool
	}{{StartInput{}, true}, {StartInput{Tipo: "cardio"}, true}, {StartInput{Tipo: "yoga"}, false}} {
		if err := c.in.Validate(); (err == nil) != c.ok {
			t.Errorf("%+v: %v", c.in, err)
		}
	}
}

func TestDescartarNaoContaTreino(t *testing.T) {
	s, clk, lg, _ := setup(t)
	ctx, st := context.Background(), kit.Student{ID: 10, TrainerID: 1}
	a, _, _ := s.Start(ctx, st, StartInput{Tipo: Musculacao})
	clk.Add(3 * time.Minute)
	c, err := s.Cancel(ctx, st, a.ID)
	if err != nil || c.Motivo != MotivoDescartada || len(lg.calls) != 0 {
		t.Fatalf("%+v %v %d", c, err, len(lg.calls))
	}
	if act, _ := s.Active(ctx, st.ID); act != nil {
		t.Fatal("ainda ativa")
	}
	if h, _ := s.History(ctx, st.ID, clk.Now().Add(-time.Hour), 10); len(h) != 0 {
		t.Fatal("descartada no histórico")
	}
	if _, err := s.Cancel(ctx, kit.Student{ID: 11}, a.ID); err == nil {
		t.Fatal("aluno errado cancelou")
	}
}
