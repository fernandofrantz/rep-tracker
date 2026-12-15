// Package bodymetrics: o aluno registra peso e medidas, o treinador acompanha
// e recebe aviso a cada pesagem. Altura e peso da anamnese servem de ponto de
// partida para o app não perguntar de novo.
package bodymetrics

import (
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"

	"rep-tracker/server/internal/platform/kit"
)

// Input é o corpo de POST /student/metrics.
type Input struct {
	WeightKg float64  `json:"weight_kg"`
	HeightCm *float64 `json:"height_cm"`
	BodyFat  *float64 `json:"body_fat_pct"`
	WaistCm  *float64 `json:"waist_cm"`
	Nota     string   `json:"nota"`
}

// Entry é uma pesagem como sai na API.
type Entry struct {
	ID       int64    `json:"id"`
	At       string   `json:"at"`
	WeightKg float64  `json:"weight_kg"`
	HeightCm *float64 `json:"height_cm"`
	BodyFat  *float64 `json:"body_fat_pct"`
	WaistCm  *float64 `json:"waist_cm"`
	Nota     string   `json:"nota"`
	BMI      *float64 `json:"imc"`
	DeltaKg  *float64 `json:"variacao_kg"` // vs. pesagem anterior
}

// Basics é o que já se sabe do aluno (última pesagem, senão anamnese).
type Basics struct {
	WeightKg     *float64 `json:"weight_kg"`
	HeightCm     *float64 `json:"height_cm"`
	BMI          *float64 `json:"imc"`
	WeightSource string   `json:"weight_source"` // "pesagem" | "anamnese" | ""
	HeightSource string   `json:"height_source"`
	MeasuredAt   *string  `json:"measured_at"`
}

type validationError string

func (v validationError) Error() string { return string(v) }

// Validate checa faixas plausíveis (fronteira HTTP -> domínio).
func (in *Input) Validate() error {
	in.Nota = strings.TrimSpace(in.Nota)
	switch {
	case in.WeightKg < 20 || in.WeightKg > 400:
		return validationError("weight_kg deve estar entre 20 e 400")
	case in.HeightCm != nil && (*in.HeightCm < 90 || *in.HeightCm > 250):
		return validationError("height_cm deve estar entre 90 e 250")
	case in.BodyFat != nil && (*in.BodyFat < 2 || *in.BodyFat > 75):
		return validationError("body_fat_pct deve estar entre 2 e 75")
	case in.WaistCm != nil && (*in.WaistCm < 40 || *in.WaistCm > 250):
		return validationError("waist_cm deve estar entre 40 e 250")
	case len([]rune(in.Nota)) > 500:
		return validationError("nota com no máximo 500 caracteres")
	}
	return nil
}

// BMI = kg / m², 1 casa.
func BMI(weightKg, heightCm float64) float64 {
	m := heightCm / 100
	return kit.Round(weightKg/(m*m), 1)
}

// WeighInMessage monta o aviso ao treinador: "Marina se pesou: 68,4 kg (−0,6 kg)".
func WeighInMessage(firstName string, kg float64, delta *float64) string {
	msg := firstName + " se pesou: " + kit.Decimal(kg) + " kg"
	if delta != nil {
		msg += " (" + kit.SignedKg(*delta) + ")"
	}
	return msg
}

// QA é uma resposta da anamnese.
type QA struct{ Question, Answer string }

// FromAnamnese acha peso (kg) e altura (cm) nas respostas. Casa "Peso atual
// em kg", "Qual seu peso?", "Altura em centímetros", "Altura (m)"; ignora peso
// desejado/meta/ideal. Altura em metros (1,75) vira 175.
func FromAnamnese(ans []QA) (weightKg, heightCm *float64) {
	for _, a := range ans {
		q := fold(a.Question)
		v, ok := kit.ParseNumber(a.Answer)
		if !ok {
			continue
		}
		switch {
		case weightKg == nil && strings.Contains(q, "peso") && !containsAny(q, "desej", "meta", "ideal", "objetivo", "gostaria", "perder", "ganhar", "corporal"):
			if v >= 20 && v <= 400 {
				weightKg = &v
			}
		case heightCm == nil && strings.Contains(q, "altura"):
			if v > 0.9 && v < 2.5 {
				v = kit.Round(v*100, 0)
			}
			if v >= 90 && v <= 250 {
				heightCm = &v
			}
		}
	}
	return weightKg, heightCm
}

func containsAny(s string, subs ...string) bool {
	for _, x := range subs {
		if strings.Contains(s, x) {
			return true
		}
	}
	return false
}

// fold: minúsculas e sem acento.
func fold(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(s)) {
		if !unicode.Is(unicode.Mn, r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// withDerived preenche IMC e variação de uma lista em ordem cronológica,
// levando a última altura conhecida adiante.
func withDerived(entries []Entry, baseHeight *float64) {
	h := baseHeight
	var prev *float64
	for i := range entries {
		e := &entries[i]
		if e.HeightCm != nil {
			h = e.HeightCm
		}
		if h != nil {
			b := BMI(e.WeightKg, *h)
			e.BMI = &b
		}
		if prev != nil {
			d := kit.Round(e.WeightKg-*prev, 1)
			e.DeltaKg = &d
		}
		w := e.WeightKg
		prev = &w
	}
}

func outTime(t time.Time) string { return kit.Out(t) }
