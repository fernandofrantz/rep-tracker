package ratelimit

import (
	"math"
	"net"
	"net/http"
	"strconv"
	"time"

	"rep-tracker/server/internal/platform/httpx"
)

// Limites do login (treinador e aluno), numa janela fixa que começa na primeira falha.
const (
	PairMax    = 10 // erros por IP + e-mail: protege a conta de quem tenta senhas
	IPMax      = 30 // erros por IP, somando e-mails: freia quem testa muitas contas do mesmo lugar
	Window     = 10 * time.Minute
	tooManyMsg = "muitas tentativas de login, tente de novo em alguns minutos"
)

// Login junta os dois limites e responde 429 com Retry-After.
type Login struct {
	pair, ip *Limiter
	clientIP func(*http.Request) string
}

// NewLogin cria o guarda do login; clientIP diz de onde vem a requisição (ClientIP ou ClientIPFrom).
func NewLogin(now func() time.Time, clientIP func(*http.Request) string) *Login {
	if clientIP == nil {
		clientIP = ClientIP
	}
	return &Login{pair: New(PairMax, Window, now), ip: New(IPMax, Window, now), clientIP: clientIP}
}

// Allow responde 429 (com Retry-After em segundos) e devolve false se a tentativa está bloqueada.
func (l *Login) Allow(w http.ResponseWriter, r *http.Request, email string) bool {
	ip := l.clientIP(r)
	wait := l.pair.Wait(ip + "\x00" + email)
	if l.knownIP(ip) {
		wait = max(wait, l.ip.Wait(ip))
	}
	if wait <= 0 {
		return true
	}
	w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
	httpx.WriteErr(w, http.StatusTooManyRequests, tooManyMsg)
	return false
}

// Fail registra uma tentativa errada.
func (l *Login) Fail(r *http.Request, email string) {
	ip := l.clientIP(r)
	l.pair.Fail(ip + "\x00" + email)
	if l.knownIP(ip) {
		l.ip.Fail(ip)
	}
}

// Success zera a contagem do par IP + e-mail (a do IP continua: senha certa numa conta
// não libera quem está testando as outras).
func (l *Login) Success(r *http.Request, email string) {
	l.pair.Reset(l.clientIP(r) + "\x00" + email)
}

// knownIP: atrás de um proxy sem header confiável todo mundo chega como 127.0.0.1;
// nesse caso o limite só por IP travaria todos os usuários juntos, então não vale.
func (l *Login) knownIP(ip string) bool {
	p := net.ParseIP(ip)
	return p == nil || !p.IsLoopback()
}
