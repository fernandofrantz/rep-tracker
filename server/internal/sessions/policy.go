// Package sessions: treino com início e fim. Corrige o bug do MFit em que um
// treino aberto e esquecido virava "50 mil minutos": sessão aberta fecha
// sozinha por inatividade, por teto de duração ou quando outra começa.
package sessions

import "time"

// Policy define quando uma sessão aberta é encerrada sozinha.
type Policy struct {
	Idle    time.Duration // sem atividade por esse tempo -> encerra (2h)
	HardCap time.Duration // duração máxima absoluta (3h)
	Grace   time.Duration // fim = última atividade + Grace (10 min)
}

// DefaultPolicy: 2h sem atividade, teto de 3h, fim na última atividade + 10 min.
func DefaultPolicy() Policy {
	return Policy{Idle: 2 * time.Hour, HardCap: 3 * time.Hour, Grace: 10 * time.Minute}
}

// Motivos de encerramento automático.
const (
	MotivoInatividade = "inatividade"
	MotivoLimite      = "limite_3h"
	MotivoNovaSessao  = "nova_sessao"
	MotivoManual      = "manual"
	MotivoDescartada  = "descartada" // aluno tocou em Descartar: não conta como treino
)

// CapEnd limita um fim proposto: nunca passa da última atividade + Grace nem
// do início + HardCap, e nunca fica antes do início.
func (p Policy) CapEnd(started, last, proposed time.Time) time.Time {
	end := proposed
	if t := last.Add(p.Grace); t.Before(end) {
		end = t
	}
	if t := started.Add(p.HardCap); t.Before(end) {
		end = t
	}
	if end.Before(started) {
		end = started
	}
	return end
}

// AutoClose diz se uma sessão aberta já deveria ter sido encerrada em "now"
// e, se sim, quando ela terminou de fato e por quê.
func (p Policy) AutoClose(started, last, now time.Time) (end time.Time, motivo string, ok bool) {
	idleAt, capAt := last.Add(p.Idle), started.Add(p.HardCap)
	if now.Before(idleAt) && now.Before(capAt) {
		return time.Time{}, "", false
	}
	// O motivo é o limite que estourou primeiro.
	motivo = MotivoInatividade
	if capAt.Before(idleAt) {
		motivo = MotivoLimite
	}
	return p.CapEnd(started, last, now), motivo, true
}

// Finish decide o fim quando o aluno toca em "terminar": se a sessão já tinha
// estourado a política, vale o encerramento automático (duração honesta).
func (p Policy) Finish(started, last, now time.Time) (end time.Time, motivo string, auto bool) {
	if end, motivo, ok := p.AutoClose(started, last, now); ok {
		return end, motivo, true
	}
	return now, MotivoManual, false
}
