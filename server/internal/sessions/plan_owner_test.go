package sessions

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"rep-tracker/server/internal/platform/kit"
	"strings"
	"testing"
)

func TestStartSoAceitaFichaDoProprioAluno(t *testing.T) {
	s, _, _, mux := setup(t)
	// kittest não cria plans: mesma definição do schema base.
	if _, err := s.deps.DB.ExecContext(context.Background(), `
		CREATE TABLE plans (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, trainer_id INTEGER NOT NULL, title TEXT NOT NULL);
		INSERT INTO plans VALUES (100, 10, 1, 'Ficha da Marina'), (101, 11, 1, 'Ficha do Lucas'), (200, 20, 2, 'Ficha de outro personal');
	`); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	st := kit.Student{ID: 10, TrainerID: 1, Name: "Marina Tavares"}

	pid := func(v int64) *int64 { return &v }
	if _, _, err := s.Start(ctx, st, StartInput{PlanID: pid(100), Tipo: Musculacao}); err != nil {
		t.Fatalf("ficha própria recusada: %v", err)
	}
	for _, bad := range []int64{101, 200, 9999} {
		if _, _, err := s.Start(ctx, st, StartInput{PlanID: pid(bad), Tipo: Musculacao}); !errors.Is(err, errPlanNotFound) {
			t.Fatalf("plan_id %d: err = %v, queria errPlanNotFound", bad, err)
		}
	}
	if _, _, err := s.Start(ctx, st, StartInput{Tipo: Cardio}); err != nil {
		t.Fatalf("sem plan_id deveria passar: %v", err)
	}

	// Pela rota HTTP, com o token do aluno 10.
	post := func(body string) int {
		req := httptest.NewRequest("POST", "/api/v1/student/sessions/start", strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer s10")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec.Code
	}
	if c := post(`{"plan_id":9999}`); c != http.StatusNotFound {
		t.Fatalf("plan_id 9999: status %d", c)
	}
	if c := post(`{"plan_id":200}`); c != http.StatusNotFound {
		t.Fatalf("plan_id de outro personal: status %d", c)
	}
	if c := post(`{"plan_id":100}`); c != http.StatusCreated {
		t.Fatalf("plan_id próprio: status %d", c)
	}
	var n int
	if err := s.deps.DB.QueryRowContext(ctx, "SELECT COUNT(*) FROM workout_sessions WHERE plan_id IN (101, 200, 9999)").Scan(&n); err != nil || n != 0 {
		t.Fatalf("sessões gravadas com ficha alheia: %d %v", n, err)
	}
}
