package checkin

import (
	"context"
	"strings"
	"time"

	"rep-tracker/server/internal/platform/kit"
)

// Record é um check-in como outras partes do sistema o leem (insights).
type Record struct {
	At    time.Time
	Humor int
	Dor   bool
	Nota  string
}

// Since devolve os check-ins dos alunos desde "since", mais novos primeiro.
// A assinatura não cita insights: é o app que adapta para insights.CheckinSource.
func (s *Service) Since(ctx context.Context, studentIDs []int64, since time.Time) (map[int64][]Record, error) {
	out := map[int64][]Record{}
	if len(studentIDs) == 0 {
		return out, nil
	}
	args := make([]any, 0, len(studentIDs)+1)
	for _, id := range studentIDs {
		args = append(args, id)
	}
	args = append(args, kit.TS(since))
	q := "SELECT student_id, at, humor, dor, nota FROM checkins WHERE student_id IN (?" + strings.Repeat(",?", len(studentIDs)-1) + ") AND at >= ? ORDER BY at DESC, id DESC"
	rows, err := s.deps.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var at string
		var rec Record
		if err := rows.Scan(&id, &at, &rec.Humor, &rec.Dor, &rec.Nota); err != nil {
			return nil, err
		}
		rec.At, _ = kit.ParseTS(at)
		out[id] = append(out[id], rec)
	}
	return out, rows.Err()
}
