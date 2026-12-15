package progression

import (
	"strings"
	"testing"
	"time"
)

var now = time.Date(2026, 12, 15, 18, 0, 0, 0, time.UTC)

func ago(d int) time.Time { return now.Add(-time.Duration(d) * day) }

// hist gera registros de um exercício a cada 3 dias, do mais antigo ao mais novo, com reps dadas.
func hist(name string, kg float64, reps ...string) []Done {
	var out []Done
	n := len(reps)
	for i, rp := range reps {
		out = append(out, Done{At: ago((n - i) * 3), Name: name, SetsDone: 3, Reps: rp, Kg: kg})
	}
	return out
}

func workoutsOf(done []Done) []time.Time {
	seen := map[time.Time]bool{}
	var out []time.Time
	for _, d := range done {
		if !seen[d.At] {
			seen[d.At] = true
			out = append(out, d.At)
		}
	}
	return out
}

func TestSuggestTable(t *testing.T) {
	plan := []PlanExercise{{DayName: "A", Name: "Supino reto", Sets: 3, Reps: "8-12", Load: "40 kg"}}
	cases := []struct {
		name       string
		done       []Done
		changes    []Change
		workouts   []time.Time
		wantAction string
		wantStep   float64
		wantIn     string
	}{
		{name: "3 treinos no topo sobe 2,5", done: hist("Supino reto", 40, "10", "12", "12", "12"), wantAction: "subir", wantStep: 2.5, wantIn: "3 treinos seguidos completando todas as reps"},
		{name: "dentro da faixa mantém", done: hist("Supino reto", 40, "10", "11", "10"), wantAction: "manter", wantStep: 2.5, wantIn: "faixa 8-12"},
		{name: "2 falhas seguidas baixa", done: hist("Supino reto", 40, "10", "7", "6"), wantAction: "baixar", wantStep: 2.5, wantIn: "abaixo do mínimo"},
		{name: "sem registros mantém", wantAction: "manter", wantIn: "Sem registros"},
		{name: "carga pequena passo 1", done: hist("Supino reto", 12, "12", "12", "12"), wantAction: "subir", wantStep: 1},
		{name: "aumento recente segura", done: append(hist("Supino reto", 40, "12", "12"), Done{At: ago(2), Name: "Supino reto", SetsDone: 3, Reps: "12", Kg: 42.5}), wantAction: "manter", wantIn: "menos de 7 dias"},
		{name: "load_change recente segura", done: hist("Supino reto", 40, "12", "12", "12"), changes: []Change{{At: ago(3), Name: "Supino reto", Old: 37.5, New: 40}}, wantAction: "manter", wantIn: "menos de 7 dias"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			w := c.workouts
			if w == nil {
				w = workoutsOf(c.done)
			}
			got, _ := Suggest(plan, w, c.done, c.changes, now)
			if len(got) != 1 {
				t.Fatalf("sugestões: %d", len(got))
			}
			g := got[0]
			if g.Action != c.wantAction || (c.wantStep != 0 && g.StepKg != c.wantStep) {
				t.Fatalf("ação %s passo %v, queria %s %v (%s)", g.Action, g.StepKg, c.wantAction, c.wantStep, g.Reason)
			}
			if c.wantIn != "" && !strings.Contains(g.Reason, c.wantIn) {
				t.Fatalf("motivo %q não contém %q", g.Reason, c.wantIn)
			}
		})
	}
}

func TestSensitiveSmallerStep(t *testing.T) {
	// Aluno que some depois de cada aumento: treina 4x, aumenta a cada 28 dias e some 10 dias.
	var done []Done
	var workouts []time.Time
	kg := 40.0
	for d := 120; d >= 0; d-- {
		cyc := (120 - d) % 28
		if cyc == 0 && d != 120 {
			kg += 5
		}
		wd := ago(d).Weekday()
		train := wd == time.Monday || wd == time.Tuesday || wd == time.Thursday || wd == time.Friday
		if cyc == 0 {
			train = true
		} else if cyc < 10 {
			train = false
		}
		if train {
			workouts = append(workouts, ago(d))
			done = append(done, Done{At: ago(d), Name: "Supino reto", SetsDone: 3, Reps: "12", Kg: kg})
		}
	}
	plan := []PlanExercise{{Name: "Supino reto", Sets: 3, Reps: "8-12", Load: "40 kg"}}
	got, sensitive := Suggest(plan, workouts, done, nil, now)
	if !sensitive {
		t.Fatal("devia detectar o padrão de treinar menos após aumento")
	}
	if got[0].Action == "subir" && (got[0].StepKg != 1 || !strings.Contains(got[0].Reason, "passo menor")) {
		t.Fatalf("passo menor esperado: %+v", got[0])
	}
	if got[0].StepKg >= 2.5 {
		t.Fatalf("passo não reduzido: %+v", got[0])
	}
}

func TestRepRange(t *testing.T) {
	if lo, hi, ok := repRange("8-12"); !ok || lo != 8 || hi != 12 {
		t.Fatal("8-12")
	}
	if lo, hi, ok := repRange("10"); !ok || lo != 10 || hi != 10 {
		t.Fatal("10")
	}
	if _, _, ok := repRange("30 s"); ok {
		t.Fatal("30 s não é faixa de reps")
	}
}
