// Package ai chama o DeepSeek grátis pelo OpenCode local.
package ai

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"time"
)

var ocAnsiRe = regexp.MustCompile("\x1b\\[[0-9;?]*[ -/]*[@-~]")

// runOpencode roda o DeepSeek local; devolve o texto limpo.
func Run(ctx context.Context, prompt string, timeout time.Duration) (string, error) {
	bin := os.Getenv("OPENCODE_BIN")
	if bin == "" {
		bin = os.Getenv("HOME") + "/.opencode/bin/opencode"
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, "run", "-m", "opencode/deepseek-v4.1-flash-free", prompt)
	cmd.Dir = os.TempDir()
	out, err := cmd.Output()
	if ctx.Err() != nil {
		return "", errors.New("a IA demorou demais para responder")
	}
	if err != nil {
		return "", fmt.Errorf("opencode falhou: %v", err)
	}
	txt := strings.TrimSpace(ocAnsiRe.ReplaceAllString(string(out), ""))
	if txt == "" {
		return "", errors.New("a IA não respondeu nada")
	}
	return txt, nil
}
