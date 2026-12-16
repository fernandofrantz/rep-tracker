package bodymetrics

import (
	"context"
	"testing"

	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/platform/kit/kittest"
)

func TestFromAnamnese(t *testing.T) {
	cases := []struct {
		name   string
		ans    []QA
		kg, cm float64 // 0 = ausente
	}{
		{"formulário real", []QA{{"Peso atual em kg", "68,4"}, {"Altura em centímetros", "164"}}, 68.4, 164},
		{"altura em metros", []QA{{"Qual sua altura?", "1,75 m"}, {"Qual seu peso?", "80kg"}}, 80, 175},
		{"ignora peso desejado", []QA{{"Peso desejado", "60"}, {"Peso atual", "72"}}, 72, 0},
		{"exercício com peso corporal", []QA{{"Treina com peso corporal?", "Sim, 3x"}}, 0, 0},
		{"sem número", []QA{{"Peso atual em kg", "não sei"}}, 0, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			kg, cm := FromAnamnese(c.ans)
			if v(kg) != c.kg || v(cm) != c.cm {
				t.Fatalf("FromAnamnese = %v, %v; quero %v, %v", v(kg), v(cm), c.kg, c.cm)
			}
		})
	}
}

func v(p *float64) float64 {
	if p == nil {
		return 0
	}
	return *p
}

func TestPesagemAvisaTreinador(t *testing.T) {
	db := kittest.DB(t)
	if _, err := db.Exec(`INSERT INTO anamneses VALUES (10, '[{"question":"Altura em centímetros","answer":"164"},{"question":"Peso atual em kg","answer":"70"}]', 'forms', '2026-01-01T00:00:00.000000000Z')`); err != nil {
		t.Fatal(err)
	}
	n, clk := &kittest.Notifier{}, kittest.NewClock()
	s, err := New(context.Background(), Deps{DB: db, Notifier: n, Activity: kit.SQLActivity{DB: db}, Anamnese: SQLAnamnese{DB: db}, Now: clk.Now})
	if err != nil {
		t.Fatal(err)
	}
	ctx, st := context.Background(), kit.Student{ID: 10, TrainerID: 1, Name: "Marina Tavares"}
	_, b, _ := s.History(ctx, st.ID)
	if v(b.WeightKg) != 70 || v(b.HeightCm) != 164 || b.WeightSource != "anamnese" {
		t.Fatalf("basics da anamnese: %+v", b)
	}
	if _, err := s.Log(ctx, st, Input{WeightKg: 69}); err != nil {
		t.Fatal(err)
	}
	clk.Add(7 * 24 * 3600e9)
	e, err := s.Log(ctx, st, Input{WeightKg: 68.4})
	if err != nil {
		t.Fatal(err)
	}
	if v(e.DeltaKg) != -0.6 || v(e.BMI) != 25.4 {
		t.Fatalf("entrada: %+v", e)
	}
	if got := n.Got[1].Title; got != "Marina se pesou: 68,4 kg (−0,6 kg)" {
		t.Fatalf("aviso: %q", got)
	}
	if n.Got[0].Title != "Marina se pesou: 69 kg" || n.Got[1].TrainerID != 1 {
		t.Fatalf("primeiro aviso: %+v", n.Got[0])
	}
	if _, err := s.Log(ctx, st, Input{WeightKg: 5}); err == nil {
		t.Fatal("peso 5 kg deveria falhar")
	}
}
