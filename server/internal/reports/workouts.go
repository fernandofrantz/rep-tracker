package reports

import (
	"encoding/json"
	"strings"
	"time"

	"rep-tracker/server/internal/platform/clock"
)

// workoutLog diz quando cada treino de verdade de um aluno aconteceu.
type workoutLog map[int64][]time.Time

// loadWorkouts lê os treinos de verdade dos alunos do treinador em duas consultas
// (eventos e sessões), sem uma consulta por aluno.
//
// Regra: um evento "workout" conta como treino, exceto quando veio de uma sessão
// (detail.session_id) que foi substituída por outra, descartada, ou de musculação
// encerrada sozinha sem nenhum exercício registrado. Eventos antigos, sem sessão,
// contam sempre.
func (s *Service) loadWorkouts(trainerID int64) (workoutLog, error) {
	type sess struct {
		motivo, tipo string
		auto         bool
		exercises    int
	}
	sessions := map[int64]sess{}
	rows, err := s.db.Query(`SELECT w.id, w.motivo, w.tipo, w.auto_encerrada, COALESCE(w.exercises_json, '')
		FROM workout_sessions w JOIN students st ON st.id = w.student_id WHERE st.trainer_id = ?`, trainerID)
	switch {
	case isMissingTable(err):
		rows = nil // domínio de sessões ainda não migrado: só eventos antigos
	case err != nil:
		return nil, err
	}
	for rows != nil && rows.Next() {
		var id int64
		var x sess
		var ex string
		if err := rows.Scan(&id, &x.motivo, &x.tipo, &x.auto, &ex); err != nil { // BOOLEAN no Postgres, 0/1 no SQLite
			rows.Close()
			return nil, err
		}
		var list []json.RawMessage
		if ex != "" && json.Unmarshal([]byte(ex), &list) == nil {
			x.exercises = len(list)
		}
		sessions[id] = x
	}
	if rows != nil {
		err := rows.Err()
		rows.Close()
		if err != nil {
			return nil, err
		}
	}

	out := workoutLog{}
	er, err := s.db.Query(`SELECT e.student_id, e.at, COALESCE(e.detail, '')
		FROM events e JOIN students st ON st.id = e.student_id
		WHERE st.trainer_id = ? AND e.kind = 'workout' ORDER BY e.at`, trainerID)
	if err != nil {
		return nil, err
	}
	defer er.Close()
	for er.Next() {
		var sid int64
		var at, detail string
		if err := er.Scan(&sid, &at, &detail); err != nil {
			return nil, err
		}
		var d struct {
			SessionID *int64 `json:"session_id"`
		}
		if detail != "" && json.Unmarshal([]byte(detail), &d) == nil && d.SessionID != nil {
			if x, ok := sessions[*d.SessionID]; ok {
				switch {
				case x.motivo == "nova_sessao" || x.motivo == "descartada":
					continue
				case x.tipo == "musculacao" && x.auto && x.exercises == 0:
					continue
				}
			}
		}
		out[sid] = append(out[sid], clock.ParseTS(at))
	}
	return out, er.Err()
}

// isMissingTable reconhece "tabela não existe" no SQLite e no Postgres.
func isMissingTable(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	return strings.Contains(msg, "no such table") || strings.Contains(msg, "does not exist")
}
