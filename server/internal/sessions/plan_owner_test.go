package sessions

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"rep-tracker/server/internal/platform/kit"
	"strings"
	"testing"
	"time"
)

func TestStartSoAceitaFichaDoProprioAluno(t *testing.T) {
	s, _, _, mux := setup(t)
	ctx := context.Background()
	// Ficha da Marina (aluno 10), do Lucas (11) e de um aluno de outro personal (20).
	ids := map[int64]int64{}
	for _, p := range []struct{ student, trainer int64 }{{10, 1}, {11, 1}, {20, 2}} {
		var id int64
		if err := s.deps.DB.QueryRowContext(ctx, "INSERT INTO plans(student_id, trainer_id, title, created_at, updated_at) VALUES (?,?,'Ficha',?,?) RETURNING id",
			p.student, p.trainer, kit.TS(time.Now()), kit.TS(time.Now())).Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids[p.student] = id
	}
	own, lucas, other := ids[10], ids[11], ids[20]
	st := kit.Student{ID: 10, TrainerID: 1, Name: "Marina Tavares"}

	pid := func(v int64) *int64 { return &v }
	if _, _, err := s.Start(ctx, st, StartInput{PlanID: pid(own), Tipo: Musculacao}); err != nil {
		t.Fatalf("ficha própria recusada: %v", err)
	}
	for _, bad := range []int64{lucas, other, 9999} {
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
	if c := post(fmt.Sprintf(`{"plan_id":%d}`, other)); c != http.StatusNotFound {
		t.Fatalf("plan_id de outro personal: status %d", c)
	}
	if c := post(fmt.Sprintf(`{"plan_id":%d}`, own)); c != http.StatusCreated {
		t.Fatalf("plan_id próprio: status %d", c)
	}
	var n int
	if err := s.deps.DB.QueryRowContext(ctx, "SELECT COUNT(*) FROM workout_sessions WHERE plan_id IN (?, ?, 9999)", lucas, other).Scan(&n); err != nil || n != 0 {
		t.Fatalf("sessões gravadas com ficha alheia: %d %v", n, err)
	}
}
