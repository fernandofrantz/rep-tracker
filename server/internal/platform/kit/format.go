package kit

import (
	"math"
	"strconv"
	"strings"
)

// Round arredonda para d casas.
func Round(v float64, d int) float64 {
	p := math.Pow(10, float64(d))
	return math.Round(v*p) / p
}

// Decimal formata em pt-BR com 1 casa sem zero inútil: 68.4 -> "68,4", 70 -> "70".
func Decimal(v float64) string {
	s := strconv.FormatFloat(Round(v, 1), 'f', -1, 64)
	return strings.Replace(s, ".", ",", 1)
}

// SignedKg formata uma variação: "+0,6 kg", "−0,6 kg" (sinal de menos de verdade), "0 kg".
func SignedKg(d float64) string {
	d = Round(d, 1)
	switch {
	case d > 0:
		return "+" + Decimal(d) + " kg"
	case d < 0:
		return "−" + Decimal(-d) + " kg"
	}
	return "0 kg"
}

// ParseNumber lê o primeiro número de um texto livre ("68,4 kg", "1.75m", "uns 80").
func ParseNumber(s string) (float64, bool) {
	start := -1
	for i, r := range s {
		if r >= '0' && r <= '9' {
			start = i
			break
		}
	}
	if start < 0 {
		return 0, false
	}
	end := start
	sep := false
	for end < len(s) {
		c := s[end]
		if c >= '0' && c <= '9' {
			end++
			continue
		}
		if (c == ',' || c == '.') && !sep && end+1 < len(s) && s[end+1] >= '0' && s[end+1] <= '9' {
			sep = true
			end++
			continue
		}
		break
	}
	v, err := strconv.ParseFloat(strings.Replace(s[start:end], ",", ".", 1), 64)
	return v, err == nil
}
