package templates

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"testing"

	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/platform/kit/kittest"
)

func newSvc(t *testing.T) (*Service, *sql.DB) {
	t.Helper()
	db := kittest.DB(t)
	if _, err := db.Exec(`CREATE TABLE plans (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, trainer_id INTEGER, title TEXT, notes TEXT, days_json TEXT, active INTEGER, created_at TEXT, updated_at TEXT)`); err != nil {
		t.Fatal(err)
	}
	s, err := New(context.Background(), Deps{DB: db, Auth: kittest.Auth{DB: db}, Now: kittest.NewClock().Now})
	if err != nil {
		t.Fatal(err)
	}
	return s, db
}

func TestPadroesPlantadosUmaVez(t *testing.T) {
	s, _ := newSvc(t)
	ctx := context.Background()
	ts, err := s.List(ctx, 1)
	if err != nil || len(ts) != 4 {
		t.Fatalf("esperava 4 modelos padrão: %d %v", len(ts), err)
	}
	for _, x := range ts {
		if len(x.Days) == 0 {
			t.Fatalf("%s sem dias", x.Title)
		}
	}
	for _, x := range ts {
		if err := s.Delete(ctx, 1, x.ID); err != nil {
			t.Fatal(err)
		}
	}
	if ts, _ = s.List(ctx, 1); len(ts) != 0 {
		t.Fatalf("apagou tudo, os padrão não podem voltar: %d", len(ts))
	}
	if _, err := s.Create(ctx, 2, Input{Title: ptr("Meu primeiro")}); err != nil {
		t.Fatal(err)
	}
	if ts, _ = s.List(ctx, 2); len(ts) != 5 {
		t.Fatalf("criar antes de listar não pode esconder os padrão: %d", len(ts))
	}
}

func TestPadroesUsamABibliotecaDeExercicios(t *testing.T) {
	raw, err := os.ReadFile("../exercises/exercises_lib.json")
	if err != nil {
		t.Fatal(err)
	}
	var lib []struct {
		Name string `json:"name"`
	}
	if err := json.Unmarshal(raw, &lib); err != nil {
		t.Fatal(err)
	}
	known := map[string]bool{}
	for _, e := range lib {
		known[e.Name] = true
	}
	for _, p := range defaults() {
		for _, d := range p.Days {
			for _, e := range d.Exercises {
				if !known[e.Name] {
					t.Errorf("%s / %s: %q não está na biblioteca", p.Title, d.Name, e.Name)
				}
			}
		}
	}
}

func TestAplicarCopiaEFichaNaoAcompanhaModelo(t *testing.T) {
	s, db := newSvc(t)
	ctx := context.Background()
	tpl, err := s.Create(ctx, 1, Input{Title: ptr("Meu A"), Days: &[]Day{{Name: "A", Exercises: []Exercise{{Name: "Supino reto com barra", Sets: 3, Reps: "10"}}}}})
	if err != nil {
		t.Fatal(err)
	}
	// aluno já tinha uma ficha ativa: a nova passa a ser a única ativa
	if _, err := db.Exec("INSERT INTO plans(student_id, trainer_id, title, notes, days_json, active, created_at, updated_at) VALUES (10,1,'antiga','','[]',1,'','')"); err != nil {
		t.Fatal(err)
	}
	got, err := s.Apply(ctx, 1, tpl.ID, 10)
	if err != nil {
		t.Fatal(err)
	}
	// editar o modelo depois não muda a ficha
	if _, err := s.Update(ctx, 1, tpl.ID, Input{Title: ptr("Mudou"), Days: &[]Day{{Name: "Z"}}}); err != nil {
		t.Fatal(err)
	}
	var title, days string
	var active int
	if err := db.QueryRow("SELECT title, days_json, active FROM plans WHERE id = ?", got.PlanID).Scan(&title, &days, &active); err != nil {
		t.Fatal(err)
	}
	var d []Day
	if err := json.Unmarshal([]byte(days), &d); err != nil {
		t.Fatal(err)
	}
	if title != "Meu A" || active != 1 || len(d) != 1 || d[0].Name != "A" || d[0].Exercises[0].Name != "Supino reto com barra" {
		t.Fatalf("ficha deveria ser a cópia original: %q %d %s", title, active, days)
	}
	// editar a ficha não muda o modelo
	if _, err := db.Exec("UPDATE plans SET title = 'editada', days_json = '[]' WHERE id = ?", got.PlanID); err != nil {
		t.Fatal(err)
	}
	if now, _ := s.Get(ctx, 1, tpl.ID); now.Title != "Mudou" || len(now.Days) != 1 || now.Days[0].Name != "Z" {
		t.Fatalf("modelo mudou por causa da ficha: %+v", now)
	}
	var otherActive int
	if err := db.QueryRow("SELECT active FROM plans WHERE title = 'antiga'").Scan(&otherActive); err != nil || otherActive != 0 {
		t.Fatalf("ficha antiga deveria ficar inativa: %d %v", otherActive, err)
	}
}

func TestIsolamentoEntreTreinadores(t *testing.T) {
	s, db := newSvc(t)
	ctx := context.Background()
	mine, err := s.Create(ctx, 1, Input{Title: ptr("Só meu")})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Get(ctx, 2, mine.ID); !errors.Is(err, kit.ErrNotFound) {
		t.Fatalf("get de outro treinador: %v", err)
	}
	if _, err := s.Update(ctx, 2, mine.ID, Input{Title: ptr("roubado")}); !errors.Is(err, kit.ErrNotFound) {
		t.Fatalf("update de outro treinador: %v", err)
	}
	if err := s.Delete(ctx, 2, mine.ID); !errors.Is(err, kit.ErrNotFound) {
		t.Fatalf("delete de outro treinador: %v", err)
	}
	if _, err := s.Apply(ctx, 2, mine.ID, 20); !errors.Is(err, kit.ErrNotFound) {
		t.Fatalf("aplicar modelo alheio: %v", err)
	}
	if _, err := s.Apply(ctx, 1, mine.ID, 20); !errors.Is(err, kit.ErrNotFound) {
		t.Fatalf("aplicar em aluno alheio: %v", err)
	}
	var n int
	if err := db.QueryRow("SELECT COUNT(*) FROM plans").Scan(&n); err != nil || n != 0 {
		t.Fatalf("nenhuma ficha deveria ter sido criada: %d %v", n, err)
	}
	if now, _ := s.Get(ctx, 1, mine.ID); now.Title != "Só meu" {
		t.Fatalf("modelo alterado por outro treinador: %+v", now)
	}
}

func TestFrequenciaEDivisao(t *testing.T) {
	s, _ := newSvc(t)
	ctx := context.Background()
	var ve validationError
	if _, err := s.Create(ctx, 1, Input{Title: ptr("x"), Frequency: ptr(7)}); !errors.As(err, &ve) {
		t.Fatalf("7x por semana: %v", err)
	}
	got, err := s.Create(ctx, 1, Input{Title: ptr("PPL"), Frequency: ptr(6), Split: ptr(" PPL ")})
	if err != nil || got.Frequency != 6 || got.Split != "PPL" {
		t.Fatalf("frequência/divisão: %+v %v", got, err)
	}
	up, err := s.Update(ctx, 1, got.ID, Input{Frequency: ptr(5)})
	if err != nil || up.Frequency != 5 || up.Split != "PPL" {
		t.Fatalf("update parcial: %+v %v", up, err)
	}
}

func TestValidacao(t *testing.T) {
	s, _ := newSvc(t)
	ctx := context.Background()
	var ve validationError
	if _, err := s.Create(ctx, 1, Input{Title: ptr("  ")}); !errors.As(err, &ve) {
		t.Fatalf("título vazio: %v", err)
	}
	if _, err := s.Create(ctx, 1, Input{Title: ptr("x"), Days: &[]Day{{Exercises: []Exercise{{Name: "a", Sets: -1}}}}}); !errors.As(err, &ve) {
		t.Fatalf("séries negativas: %v", err)
	}
	got, err := s.Create(ctx, 1, Input{Title: ptr(" ok "), Days: &[]Day{{Exercises: []Exercise{{Name: " "}, {Name: " Esteira "}}}}})
	if err != nil || got.Title != "ok" || got.Days[0].Name != "Treino A" || len(got.Days[0].Exercises) != 1 || got.Days[0].Exercises[0].Name != "Esteira" {
		t.Fatalf("normalização: %+v %v", got, err)
	}
}

func ptr[T any](v T) *T { return &v }
