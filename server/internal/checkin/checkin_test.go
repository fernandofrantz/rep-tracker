package checkin

import (
	"context"
	"testing"

	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/platform/kit/kittest"
)

func TestMessage(t *testing.T) {
	cases := []struct {
		in    Input
		title string
		p     kit.Priority
	}{
		{Input{Humor: 4}, "Lucas fez check-in: humor 4/5", kit.PriorityNormal},
		{Input{Humor: 2}, "Lucas não está bem hoje (humor 2/5)", kit.PriorityHigh},
		{Input{Humor: 4, Dor: true}, "Lucas relatou dor no check-in", kit.PriorityHigh},
		{Input{Humor: 1, Dor: true}, "Lucas está com dor e não está bem (humor 1/5)", kit.PriorityHigh},
	}
	for _, c := range cases {
		if title, p := Message("Lucas", c.in); title != c.title || p != c.p {
			t.Errorf("%+v: %q %s", c.in, title, p)
		}
	}
}

func TestValidate(t *testing.T) {
	five, six := 5, 6
	cases := []struct {
		in Input
		ok bool
	}{{Input{Humor: 3}, true}, {Input{Humor: 0}, false}, {Input{Humor: 6}, false}, {Input{Humor: 3, Energia: &five}, true}, {Input{Humor: 3, Energia: &six}, false}}
	for _, c := range cases {
		if err := c.in.Validate(); (err == nil) != c.ok {
			t.Errorf("%+v: %v", c.in, err)
		}
	}
}

func TestSendERelatorio(t *testing.T) {
	db := kittest.DB(t)
	n, clk := &kittest.Notifier{}, kittest.NewClock()
	s, err := New(context.Background(), Deps{DB: db, Notifier: n, Activity: kit.SQLActivity{DB: db}, Now: clk.Now})
	if err != nil {
		t.Fatal(err)
	}
	st := kit.Student{ID: 11, TrainerID: 1, Name: "Lucas Santos"}
	c, err := s.Send(context.Background(), st, Input{Humor: 2, Nota: " semana puxada no trampo, treinei menos "})
	if err != nil || !c.Alerta || c.Nota != "semana puxada no trampo, treinei menos" {
		t.Fatalf("%+v %v", c, err)
	}
	if n.Got[0].Priority != kit.PriorityHigh || n.Got[0].Body != c.Nota {
		t.Fatalf("aviso: %+v", n.Got[0])
	}
	list, _ := s.List(context.Background(), 11, 10)
	sum := Summarize(list, clk.Now().Add(-1e9))
	if len(list) != 1 || sum.Alertas7d != 1 || *sum.MediaHumor7d != 2 {
		t.Fatalf("lista %v resumo %+v", list, sum)
	}
}
