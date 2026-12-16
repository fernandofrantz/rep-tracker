// Package ai é o conector de IA do servidor: roda o DeepSeek grátis pelo OpenCode local.
// Toda chamada de IA do Go passa por Run.
package ai

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"strings"
	"time"
)

const model = "opencode/deepseek-v4.1-flash-free"

// O modelo grátis tem cauda longa: a maioria responde em 5-10 s, algumas passam de 60 s.
// Se a primeira tentativa não respondeu em hedgeAfter, sobe uma segunda em paralelo
// e fica com a que chegar primeiro (a outra é cancelada).
var hedgeAfter = 12 * time.Second

// Respostas iguais para o mesmo prompt (mesmos dados) saem do cache.
var answers = newCache(6*time.Hour, 256)

var errSlow = errors.New("a IA demorou demais para responder")

// Run devolve a resposta do modelo para o prompt, em até timeout.
func Run(ctx context.Context, prompt string, timeout time.Duration) (string, error) {
	if txt, ok := answers.get(prompt); ok {
		return txt, nil
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel() // derruba a tentativa que perdeu

	type result struct {
		txt string
		err error
	}
	results := make(chan result, 2)
	launched, pending := 0, 0
	launch := func() {
		launched++
		pending++
		go func() {
			txt, err := runOnce(ctx, prompt)
			results <- result{txt, err}
		}()
	}
	launch()
	hedge := time.NewTimer(hedgeAfter)
	defer hedge.Stop()
	var lastErr error
	for {
		select {
		case r := <-results:
			pending--
			if r.err == nil {
				answers.put(prompt, r.txt)
				return r.txt, nil
			}
			lastErr = r.err
			if launched < 2 && ctx.Err() == nil {
				launch() // falhou rápido: tenta de novo sem esperar o hedge
			} else if pending == 0 {
				if ctx.Err() != nil {
					return "", errSlow
				}
				return "", lastErr
			}
		case <-hedge.C:
			if launched < 2 {
				launch()
			}
		case <-ctx.Done():
			return "", errSlow
		}
	}
}

// runOnce roda "opencode run --format json" e devolve o texto assim que o passo do modelo
// termina, sem esperar o processo encerrar (o desligamento do opencode às vezes leva mais de um minuto).
func runOnce(ctx context.Context, prompt string) (string, error) {
	bin := os.Getenv("OPENCODE_BIN")
	if bin == "" {
		bin = os.Getenv("HOME") + "/.opencode/bin/opencode"
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	// --title evita a chamada extra que o opencode faz só para dar nome à sessão.
	cmd := exec.CommandContext(ctx, bin, "run", "--format", "json", "--title", "rep-tracker", "-m", model, prompt)
	cmd.Dir = os.TempDir()
	out, err := cmd.StdoutPipe()
	if err != nil {
		return "", err
	}
	if err := cmd.Start(); err != nil {
		return "", errors.New("opencode não iniciou: " + err.Error())
	}
	defer func() { cancel(); _ = cmd.Wait() }()

	var text strings.Builder
	sc := bufio.NewScanner(out)
	sc.Buffer(make([]byte, 64*1024), 4*1024*1024)
	for sc.Scan() {
		var ev struct {
			Type string `json:"type"`
			Part struct {
				Text string `json:"text"`
			} `json:"part"`
		}
		if json.Unmarshal(sc.Bytes(), &ev) != nil {
			continue
		}
		switch ev.Type {
		case "text":
			text.WriteString(ev.Part.Text)
		case "step_finish", "step-finish":
			if txt := strings.TrimSpace(text.String()); txt != "" {
				return txt, nil
			}
		}
	}
	if ctx.Err() != nil {
		return "", errSlow
	}
	if txt := strings.TrimSpace(text.String()); txt != "" {
		return txt, nil
	}
	return "", errors.New("a IA não respondeu nada")
}
