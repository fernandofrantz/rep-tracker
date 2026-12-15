package kit

import (
	"context"
	"encoding/json"
	"time"
)

// Priority da notificação: alta vira push urgente e destaque na caixa.
type Priority string

const (
	PriorityNormal Priority = "normal"
	PriorityHigh   Priority = "alta"
)

// Notification é o que um domínio pede para avisar o treinador.
type Notification struct {
	TrainerID int64
	StudentID int64
	Kind      string // ex.: "peso", "checkin", "sessao"
	Title     string
	Body      string
	Priority  Priority
	Data      map[string]any
}

// Notifier entrega avisos ao treinador (caixa, SSE, push). Implementado por internal/notify.
type Notifier interface {
	Notify(ctx context.Context, n Notification) error
}

// ActivityRecorder grava um evento na linha do tempo do aluno (a mesma que
// alimenta o heatmap e os insights).
type ActivityRecorder interface {
	Record(ctx context.Context, studentID int64, kind string, at time.Time, detail map[string]any) error
}

// SQLActivity grava na tabela events do servidor.
type SQLActivity struct{ DB DB }

func (s SQLActivity) Record(ctx context.Context, studentID int64, kind string, at time.Time, detail map[string]any) error {
	var d any
	if detail != nil {
		b, err := json.Marshal(detail)
		if err != nil {
			return err
		}
		d = string(b)
	}
	_, err := s.DB.ExecContext(ctx, "INSERT INTO events(student_id, kind, at, detail) VALUES (?,?,?,?)", studentID, kind, TS(at), d)
	return err
}

// NotifierFunc adapta uma função (útil em testes).
type NotifierFunc func(ctx context.Context, n Notification) error

func (f NotifierFunc) Notify(ctx context.Context, n Notification) error { return f(ctx, n) }
