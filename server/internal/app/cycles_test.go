package app

import (
	"os/exec"
	"strings"
	"testing"
)

// TestSemCiclosDeImport garante que nenhum pacote do servidor depende de si mesmo
// (direta ou indiretamente). O próprio go list falha quando há ciclo.
func TestSemCiclosDeImport(t *testing.T) {
	if _, err := exec.LookPath("go"); err != nil {
		t.Skip("go não está no PATH")
	}
	out, err := exec.Command("go", "list", "-e", "-deps", "rep-tracker/server/...").CombinedOutput()
	if err != nil || strings.Contains(string(out), "import cycle") {
		t.Fatalf("ciclo de import ou erro no go list: %v\n%s", err, out)
	}
}
