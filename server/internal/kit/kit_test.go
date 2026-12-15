package kit

import "testing"

func TestFormatos(t *testing.T) {
	cases := []struct {
		in   float64
		want string
	}{{-0.6, "−0,6 kg"}, {0.6, "+0,6 kg"}, {0.04, "0 kg"}, {-2, "−2 kg"}}
	for _, c := range cases {
		if got := SignedKg(c.in); got != c.want {
			t.Errorf("SignedKg(%v) = %q, quero %q", c.in, got, c.want)
		}
	}
	if Decimal(68.4) != "68,4" || Decimal(70) != "70" {
		t.Errorf("Decimal: %q %q", Decimal(68.4), Decimal(70))
	}
}

func TestParseNumber(t *testing.T) {
	cases := []struct {
		in   string
		want float64
		ok   bool
	}{
		{"68,4 kg", 68.4, true}, {"1.75m", 1.75, true}, {"uns 80 quilos", 80, true},
		{"175", 175, true}, {"não sei", 0, false}, {"72.", 72, true},
	}
	for _, c := range cases {
		got, ok := ParseNumber(c.in)
		if ok != c.ok || got != c.want {
			t.Errorf("ParseNumber(%q) = %v,%v quero %v,%v", c.in, got, ok, c.want, c.ok)
		}
	}
}
