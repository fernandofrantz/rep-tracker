package ai

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// fakeOpencode instala um "opencode" falso: cada chamada grava uma linha em calls e roda body.
func fakeOpencode(t *testing.T, body string) (calls string) {
	t.Helper()
	dir := t.TempDir()
	calls = filepath.Join(dir, "calls")
	script := "#!/bin/bash\necho x >> " + calls + "\nn=$(wc -l < " + calls + ")\n" + body + "\n"
	bin := filepath.Join(dir, "opencode")
	if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("OPENCODE_BIN", bin)
	answers = newCache(time.Hour, 10)
	return calls
}

func countCalls(t *testing.T, calls string) int {
	b, _ := os.ReadFile(calls)
	return strings.Count(string(b), "x")
}

const answer = `echo '{"type":"step_start","part":{}}'; echo '{"type":"text","part":{"type":"text","text":"Semana boa."}}'; echo '{"type":"step_finish","part":{"reason":"stop"}}'`

func TestDevolveAoTerminarOPassoSemEsperarOProcesso(t *testing.T) {
	fakeOpencode(t, answer+"; sleep 30")
	start := time.Now()
	txt, err := Run(context.Background(), "p", 20*time.Second)
	if err != nil || txt != "Semana boa." {
		t.Fatalf("%q %v", txt, err)
	}
	if d := time.Since(start); d > 3*time.Second {
		t.Fatalf("esperou o processo encerrar: %v", d)
	}
}

func TestSegundaTentativaQuandoAPrimeiraDemora(t *testing.T) {
	calls := fakeOpencode(t, "if [ $n = 1 ]; then sleep 30; fi; "+answer)
	hedgeAfter = 200 * time.Millisecond
	t.Cleanup(func() { hedgeAfter = 12 * time.Second })
	start := time.Now()
	txt, err := Run(context.Background(), "p", 10*time.Second)
	if err != nil || txt != "Semana boa." || time.Since(start) > 3*time.Second {
		t.Fatalf("%q %v em %v", txt, err, time.Since(start))
	}
	if n := countCalls(t, calls); n != 2 {
		t.Fatalf("queria 2 tentativas, teve %d", n)
	}
}

func TestCacheEvitaChamarDeNovo(t *testing.T) {
	calls := fakeOpencode(t, answer)
	for i := 0; i < 3; i++ {
		if txt, err := Run(context.Background(), "mesmo prompt", 10*time.Second); err != nil || txt != "Semana boa." {
			t.Fatalf("%q %v", txt, err)
		}
	}
	if n := countCalls(t, calls); n != 1 {
		t.Fatalf("queria 1 chamada, teve %d", n)
	}
}

func TestTimeoutEFalhaViramErro(t *testing.T) {
	fakeOpencode(t, "sleep 30")
	start := time.Now()
	if _, err := Run(context.Background(), "p", 500*time.Millisecond); err != errSlow || time.Since(start) > 3*time.Second {
		t.Fatalf("timeout: %v em %v", err, time.Since(start))
	}
	calls := fakeOpencode(t, "exit 1")
	if _, err := Run(context.Background(), "p", 5*time.Second); err == nil {
		t.Fatal("falha do opencode deveria virar erro")
	}
	if n := countCalls(t, calls); n != 2 {
		t.Fatalf("falha rápida deveria tentar de novo uma vez, teve %d", n)
	}
}
