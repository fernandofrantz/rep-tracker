package reports

import (
	"context"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"rep-tracker/server/internal/demodata"
	"rep-tracker/server/internal/forms"
	"rep-tracker/server/internal/insights"
	"rep-tracker/server/internal/platform/db"
	"rep-tracker/server/internal/sessions"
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
		if a.Alvo == nil || a.Alvo.StudentID != a.StudentID || a.Alvo.Aba == "" {
			t.Fatalf("ação sem destino específico: %+v", a)
		}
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

func TestWeeklyCountsOnlyRealWorkouts(t *testing.T) {
	d, err := db.Open(filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	ctx := context.Background()
	if err := sessions.Migrate(ctx, d); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 15, 20, 0, 0, 0, time.UTC) // terça
	ts := func(h int) string { return now.Add(time.Duration(h) * time.Hour).Format(time.RFC3339Nano) }
	must := func(q string, args ...any) int64 {
		t.Helper()
		res, err := d.Exec(q, args...)
		if err != nil {
			t.Fatal(err)
		}
		id, _ := res.LastInsertId()
		return id
	}
	tid := must(`INSERT INTO trainers(email, password_hash, created_at) VALUES ('p@x', 'h', ?)`, ts(-100))
	sid := must(`INSERT INTO students(trainer_id, name, email, invite_code, created_at) VALUES (?, 'Lucas', 'l@x', 'c1', ?)`, tid, ts(-500))

	session := func(tipo, motivo string, auto bool, exercises string) int64 {
		return must(`INSERT INTO workout_sessions(student_id, tipo, started_at, last_activity_at, ended_at, auto_encerrada, motivo, exercises_json)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, sid, tipo, ts(-3), ts(-3), ts(-2), auto, motivo, exercises)
	}
	event := func(detail string) {
		must(`INSERT INTO events(student_id, kind, at, detail) VALUES (?, 'workout', ?, ?)`, sid, ts(-2), detail)
	}
	fromSession := func(id int64, extra string) {
		event(`{"session_id":` + itoa(id) + extra + `}`)
	}

	// 1 treino de verdade.
	fromSession(session("musculacao", "manual", false, `[{"name":"Supino"}]`), `,"tipo":"musculacao","auto_encerrada":false`)
	// Abriu e começou outra: encerrada como nova_sessao, sem exercício.
	fromSession(session("musculacao", "nova_sessao", true, ""), `,"tipo":"musculacao","auto_encerrada":true,"exercises_done":[]`)
	// Esqueceu aberta e fechou sozinha sem registrar nada.
	fromSession(session("musculacao", "inatividade", true, "[]"), `,"tipo":"musculacao","auto_encerrada":true,"exercises_done":[]`)
	// Descartada não deveria ter evento, mas se tiver, não conta.
	fromSession(session("musculacao", "descartada", false, ""), `,"tipo":"musculacao"`)
	// Contam: cardio da sessão, musculação esquecida mas com exercícios, evento antigo sem sessão.
	fromSession(session("cardio", "manual", false, ""), `,"tipo":"cardio","kind":"cardio","minutes":45`)
	fromSession(session("musculacao", "inatividade", true, `[{"name":"Remada"}]`), `,"tipo":"musculacao","auto_encerrada":true`)
	event("")
	// Semana passada: um evento antigo.
	must(`INSERT INTO events(student_id, kind, at, detail) VALUES (?, 'workout', ?, '')`, sid, now.AddDate(0, 0, -7).Format(time.RFC3339Nano))

	rep, err := New(d, func() time.Time { return now }, insights.New(d, func() time.Time { return now }, nil)).build(tid)
	if err != nil {
		t.Fatal(err)
	}
	if got := rep.Treinos["esta_semana"]; got != 4 {
		t.Errorf("treinos esta semana = %d, esperava 4 (1 real + cardio + esquecida com exercícios + antigo)", got)
	}
	if len(rep.Alunos) != 1 || rep.Alunos[0].ThisWeek != 4 {
		t.Errorf("aluno: %+v", rep.Alunos)
	}
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }
