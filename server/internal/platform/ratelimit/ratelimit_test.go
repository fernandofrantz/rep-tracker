package ratelimit

import (
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"
)

func TestBloqueiaDepoisDoLimiteELiberaDepoisDaJanela(t *testing.T) {
	now := time.Date(2026, 12, 15, 20, 0, 0, 0, time.UTC)
	l := New(10, 10*time.Minute, func() time.Time { return now })
	for i := 0; i < 9; i++ {
		l.Fail("ip|a")
	}
	if l.Wait("ip|a") > 0 {
		t.Fatal("bloqueou com 9 falhas")
	}
	l.Fail("ip|a")
	if l.Wait("ip|a") == 0 {
		t.Fatal("não bloqueou com 10 falhas")
	}
	if l.Wait("ip|b") > 0 {
		t.Fatal("bloqueou outra chave")
	}
	now = now.Add(10 * time.Minute)
	if l.Wait("ip|a") > 0 {
		t.Fatal("continuou bloqueado depois da janela")
	}
}

func TestResetLibera(t *testing.T) {
	l := New(2, time.Minute, nil)
	l.Fail("k")
	l.Fail("k")
	if l.Wait("k") == 0 {
		t.Fatal("não bloqueou")
	}
	l.Reset("k")
	if l.Wait("k") > 0 {
		t.Fatal("reset não liberou")
	}
}

func TestConcorrente(t *testing.T) {
	l := New(200, time.Minute, nil)
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			for j := 0; j < 50; j++ {
				k := fmt.Sprint(i % 4)
				l.Fail(k)
				_ = l.Wait(k)
			}
		}(i)
	}
	wg.Wait()
	if l.Wait("0") == 0 {
		t.Fatal("250 falhas deveriam bloquear")
	}
}

func TestClientIP(t *testing.T) {
	r := &http.Request{RemoteAddr: "192.0.2.7:5555", Header: http.Header{"X-Forwarded-For": {"1.1.1.1"}}}
	if got := ClientIP(r); got != "192.0.2.7" {
		t.Fatalf("ClientIP = %q", got)
	}
}
