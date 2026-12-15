package reports

import (
	"path/filepath"
	"testing"
	"time"

	"rep-tracker/server/internal/demodata"
	"rep-tracker/server/internal/forms"
	"rep-tracker/server/internal/insights"
	"rep-tracker/server/internal/platform/db"
)

func TestWeeklyDemo(t *testing.T) {
	dir := t.TempDir()
	d, err := db.Open(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if err := demodata.New(d, time.Now, forms.New(d, time.Now, nil, nil)).SeedDemo(); err != nil {
		t.Fatal(err)
	}
	var tid int64
	if err := d.QueryRow("SELECT id FROM trainers WHERE email = 'demo@personal.com'").Scan(&tid); err != nil {
		t.Fatal(err)
	}
	rep, err := New(d, time.Now, insights.New(d, time.Now, nil)).build(tid)
	if err != nil {
		t.Fatal(err)
	}
	if len(rep.Alunos) != 8 || len(rep.Acoes) != 3 {
		t.Fatalf("alunos %d ações %d", len(rep.Alunos), len(rep.Acoes))
	}
	if rep.Treinos["esta_semana"]+rep.Treinos["semana_passada"] == 0 || rep.Texto == "" || rep.Fonte != "regras" {
		t.Fatalf("relatório vazio: %+v", rep)
	}
	if rep.Acoes[0].Prioridade != 1 || rep.Acoes[2].Prioridade != 3 {
		t.Fatal("prioridades")
	}
	seen := map[int64]bool{}
	for _, a := range rep.Acoes {
		if seen[a.StudentID] {
			t.Fatal("ação repetida para o mesmo aluno")
		}
		seen[a.StudentID] = true
	}
}

func TestWeekStart(t *testing.T) {
	// 15/12/2026 é terça; a semana começa na segunda 14/12.
	if got := weekStart(time.Date(2026, 12, 15, 18, 0, 0, 0, time.UTC)).Format("2006-01-02"); got != "2026-12-14" {
		t.Fatal(got)
	}
}
