package insights

import (
	"context"
	"testing"
	"time"

	"rep-tracker/server/internal/platform/clock"
)

func TestCheckinInsights(t *testing.T) {
	now := time.Date(2026, 12, 15, 18, 0, 0, 0, clock.Loc)
	d := func(days int) time.Time { return now.Add(-time.Duration(days) * 24 * time.Hour) }
	f := &StudentFacts{ID: 1, Name: "Lucas Santos"}
	cases := []struct {
		name string
		cs   []Checkin
		want []string // kind/severity
	}{
		{"sem check-ins", nil, nil},
		{"humor bom", []Checkin{{At: d(1), Humor: 4}}, nil},
		{"humor 2 warn", []Checkin{{At: d(1), Humor: 2, Nota: "semana puxada"}}, []string{"humor_baixo/warn"}},
		{"humor 1 bad", []Checkin{{At: d(0), Humor: 1}}, []string{"humor_baixo/bad"}},
		{"recuperou depois de baixo", []Checkin{{At: d(0), Humor: 4}, {At: d(3), Humor: 1}}, nil},
		{"dois baixos e último ok", []Checkin{{At: d(0), Humor: 3}, {At: d(2), Humor: 2}, {At: d(4), Humor: 2}}, []string{"humor_baixo/warn"}},
		{"dor warn", []Checkin{{At: d(1), Humor: 3, Dor: true}}, []string{"dor_relatada/warn"}},
		{"dor com humor baixo bad", []Checkin{{At: d(1), Humor: 2, Dor: true}}, []string{"humor_baixo/warn", "dor_relatada/bad"}},
		{"check-in antigo não conta", []Checkin{{At: d(9), Humor: 1, Dor: true}}, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var got []string
			for _, in := range checkinInsights(f, c.cs, now) {
				got = append(got, in.Kind+"/"+in.Severity)
			}
			if len(got) != len(c.want) {
				t.Fatalf("got %v, quero %v", got, c.want)
			}
			for i := range got {
				if got[i] != c.want[i] {
					t.Fatalf("got %v, quero %v", got, c.want)
				}
			}
		})
	}
	ins := checkinInsights(f, []Checkin{{At: d(1), Humor: 2, Nota: "semana puxada no trampo, treinei menos"}}, now)
	if ins[0].Detail != "“semana puxada no trampo, treinei menos”" || ins[0].Title != "Lucas marcou humor 2/5 no último check-in" {
		t.Fatalf("%+v", ins[0])
	}
}

type fakeCheckins map[int64][]Checkin

func (f fakeCheckins) Checkins(context.Context, []int64, time.Time) (map[int64][]Checkin, error) {
	return f, nil
}

func TestWithCheckins(t *testing.T) {
	now := time.Now()
	s := &Service{now: func() time.Time { return now }}
	list := []*StudentFacts{{ID: 1, Name: "Lucas"}, {ID: 2, Name: "Maria"}}
	per := map[int64][]Insight{1: {{Kind: "streak", Severity: "good"}}, 2: nil}
	s.withCheckins(list, per) // sem fonte: nada muda
	if len(per[1]) != 1 {
		t.Fatal("sem fonte não deveria mudar")
	}
	s.SetCheckins(fakeCheckins{1: {{At: now.Add(-time.Hour), Humor: 1}}})
	s.withCheckins(list, per)
	if len(per[1]) != 2 || per[1][0].Kind != "humor_baixo" || len(per[2]) != 0 {
		t.Fatalf("%+v", per)
	}
}
