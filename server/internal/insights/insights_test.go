package insights

import (
	"strings"
	"testing"
	"time"

	"rep-tracker/server/internal/students"

	"rep-tracker/server/internal/demodata"
	"rep-tracker/server/internal/forms"
	"rep-tracker/server/internal/platform/clock"
	pdb "rep-tracker/server/internal/platform/db"
)

var tNow = time.Date(2026, 12, 15, 18, 0, 0, 0, clock.Loc)

func dayAt(ago int) time.Time { return tNow.AddDate(0, 0, -ago).Add(-8 * time.Hour) }

func kinds(ins []Insight) map[string]Insight {
	m := map[string]Insight{}
	for _, i := range ins {
		m[i.Kind] = i
	}
	return m
}

// regular gera treinos 4x por semana entre from e to dias atrás, com carga
// do supino subindo kgPerWeek por semana.
func regular(from, to int, kgPerWeek float64) []evt {
	var ev []evt
	for ago := from; ago >= to; ago-- {
		wd := tNow.AddDate(0, 0, -ago).Weekday()
		if wd == time.Monday || wd == time.Tuesday || wd == time.Thursday || wd == time.Friday {
			kg := 40 + kgPerWeek*float64(from-ago)/7
			ev = append(ev, evt{At: dayAt(ago).Add(-time.Minute), Kind: "login"}, evt{At: dayAt(ago), Kind: "workout", Loads: []exLoad{{"Supino reto", kg}}})
		}
	}
	return ev
}

func TestConsistentStudent(t *testing.T) {
	f := &studentFacts{ID: 1, Name: "Pedro", CreatedAt: dayAt(120), Goal: 4, Events: regular(120, 0, 2.5)}
	m := kinds(computeInsights(f, tNow))
	for _, k := range []string{"streak", "frequency", "adherence", "load_progress"} {
		if m[k].Severity != "good" {
			t.Fatalf("esperava %s good, veio %+v", k, m[k])
		}
	}
	if !strings.Contains(m["load_progress"].Title, "supino reto") {
		t.Fatalf("título de carga: %q", m["load_progress"].Title)
	}
	if _, bad := m["stopped"]; bad {
		t.Fatal("não devia marcar parou")
	}
	if s := computeSummary(f, tNow); s.Status != "em_dia" || s.AderenciaPct < 80 {
		t.Fatalf("resumo: %+v", s)
	}
}

func TestStoppedStudent(t *testing.T) {
	f := &studentFacts{ID: 2, Name: "Rafael", CreatedAt: dayAt(100), Goal: 4, Events: regular(100, 15, 0)}
	m := kinds(computeInsights(f, tNow))
	if m["stopped"].Severity != "bad" {
		t.Fatalf("esperava stopped bad: %+v", m)
	}
	if s := computeSummary(f, tNow); s.Status != "inativo" {
		t.Fatalf("status %s", s.Status)
	}
}

func TestNeverLogged(t *testing.T) {
	f := &studentFacts{ID: 3, Name: "Ana", CreatedAt: dayAt(5)}
	m := kinds(computeInsights(f, tNow))
	if m["never_logged"].Severity != "warn" {
		t.Fatalf("%+v", m)
	}
	if s := computeSummary(f, tNow); s.Status != "pendente" || s.UltimoAcesso != nil {
		t.Fatalf("%+v", s)
	}
}

func TestDropAfterLoadIncrease(t *testing.T) {
	var ev []evt
	kg := 40.0
	for ago := 120; ago >= 0; ago-- {
		cyc := (120 - ago) % 28
		if cyc == 0 && ago != 120 {
			kg += 5
		}
		wd := tNow.AddDate(0, 0, -ago).Weekday()
		train := wd == time.Monday || wd == time.Tuesday || wd == time.Thursday || wd == time.Friday
		if cyc > 0 && cyc < 10 {
			train = false
		}
		if cyc == 0 {
			train = true
		}
		if train {
			ev = append(ev, evt{At: dayAt(ago), Kind: "workout", Loads: []exLoad{{"Agachamento", kg}}})
		}
	}
	f := &studentFacts{ID: 4, Name: "Lucas", CreatedAt: dayAt(125), Goal: 4, Events: ev}
	m := kinds(computeInsights(f, tNow))
	if m["drop_after_load"].Severity != "warn" {
		t.Fatalf("esperava drop_after_load: %+v", m)
	}
	// Quem sobe carga e continua treinando não leva o alerta.
	g := &studentFacts{ID: 1, Name: "Pedro", CreatedAt: dayAt(120), Goal: 4, Events: regular(120, 0, 2.5)}
	if _, ok := kinds(computeInsights(g, tNow))["drop_after_load"]; ok {
		t.Fatal("falso positivo de drop_after_load")
	}
}

func TestReturningAndAnamnese(t *testing.T) {
	ev := append(regular(100, 50, 0), regular(12, 0, 0)...)
	f := &studentFacts{ID: 5, Name: "Bruno", CreatedAt: dayAt(100), Goal: 4, Events: ev, Answers: []students.Answer{
		{Question: "Possui alguma condição de saúde diagnosticada?", Answer: "Sim"},
		{Question: "Você sente alguma dor ou desconforto atualmente?", Answer: "Sim, lombar"},
		{Question: "Você pratica musculação atualmente?", Answer: "Sim"},
		{Question: "Já realizou alguma cirurgia?", Answer: "Não"},
	}}
	m := kinds(computeInsights(f, tNow))
	if m["returning"].Severity != "good" {
		t.Fatalf("esperava returning: %+v", m)
	}
	if !strings.Contains(m["anamnese_flag"].Title, "2 alerta") {
		t.Fatalf("anamnese: %+v", m["anamnese_flag"])
	}
	ins := computeInsights(f, tNow)
	if ins[0].Severity != "bad" {
		t.Fatal("bad deve vir primeiro")
	}
}

func TestParseKgAndLoads(t *testing.T) {
	l := parseLoads(`{"exercises_done":[{"name":"Supino","load":"42,5 kg"},{"name":"Prancha","load":"peso corporal"},{"name":"Leg","load":120}]}`)
	if len(l) != 2 || l[0].Kg != 42.5 || l[1].Kg != 120 {
		t.Fatalf("%+v", l)
	}
}

func TestSeedDemoAndCRM(t *testing.T) {
	dir := t.TempDir()
	db, err := pdb.Open(dir + "/t.db")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	fm := forms.New(db, time.Now, nil, nil)
	demo := demodata.New(db, time.Now, fm)
	if err := demo.SeedDemo(); err != nil {
		t.Fatal(err)
	}
	if err := demo.SeedDemo(); err != nil { // idempotente
		t.Fatal(err)
	}
	in := New(db, time.Now, nil)
	list, err := in.LoadFacts("")
	if err != nil || len(list) != 8 {
		t.Fatalf("alunos: %d %v", len(list), err)
	}
	st := map[string]string{}
	all := map[string]map[string]Insight{}
	for _, f := range list {
		st[f.Name] = computeSummary(f, time.Now()).Status
		all[f.Name] = kinds(computeInsights(f, time.Now()))
	}
	want := map[string]string{"Pedro Silva": "em_dia", "Ana Costa": "pendente", "Rafael Lima": "inativo"}
	for n, s := range want {
		if st[n] != s {
			t.Errorf("%s: status %s, esperava %s", n, st[n], s)
		}
	}
	if _, ok := all["Lucas Santos"]["drop_after_load"]; !ok {
		t.Errorf("Lucas sem drop_after_load: %v", all["Lucas Santos"])
	}
	if _, ok := all["Juliana Rocha"]["anamnese_flag"]; !ok {
		t.Error("Juliana sem alerta de anamnese")
	}
	if _, ok := all["Bruno Almeida"]["returning"]; !ok {
		t.Errorf("Bruno sem returning: %v", all["Bruno Almeida"])
	}
}

func TestLoadChangeCountsAsIncrease(t *testing.T) {
	var ev []evt
	for ago := 120; ago >= 0; ago-- {
		cyc := (120 - ago) % 28
		if cyc == 0 && ago != 120 {
			ev = append(ev, evt{At: dayAt(ago).Add(-time.Hour), Kind: "load_change", Inc: true})
		}
		wd := tNow.AddDate(0, 0, -ago).Weekday()
		train := (wd == time.Monday || wd == time.Tuesday || wd == time.Thursday || wd == time.Friday) && !(cyc > 0 && cyc < 10)
		if train {
			ev = append(ev, evt{At: dayAt(ago), Kind: "workout"})
		}
	}
	f := &studentFacts{ID: 9, Name: "Leo", CreatedAt: dayAt(125), Goal: 4, Events: ev}
	if _, ok := kinds(computeInsights(f, tNow))["drop_after_load"]; !ok {
		t.Fatal("load_change devia contar como aumento de carga")
	}
}
