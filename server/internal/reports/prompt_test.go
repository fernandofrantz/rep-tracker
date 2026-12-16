package reports

import (
	"encoding/json"
	"testing"

	"rep-tracker/server/internal/insights"
)

// O mesmo relatório pedido duas vezes gera o mesmo prompt (senão o cache da IA nunca acerta).
func TestPromptNaoMudaComAHoraDoAlerta(t *testing.T) {
	a := &Report{NovosAlertas: []insights.Insight{{StudentID: 1, Title: "Sumiu", At: "2026-12-16T07:07:42-03:00"}}}
	b := &Report{NovosAlertas: []insights.Insight{{StudentID: 1, Title: "Sumiu", At: "2026-12-16T07:07:44-03:00"}}}
	ja, _ := json.Marshal(promptData(a))
	jb, _ := json.Marshal(promptData(b))
	if string(ja) != string(jb) {
		t.Fatalf("prompts diferentes:\n%s\n%s", ja, jb)
	}
	if a.NovosAlertas[0].At == "" {
		t.Fatal("promptData não pode mexer no relatório que vai pra tela")
	}
}
