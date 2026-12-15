package sessions

import (
	"context"
	"database/sql"
	"errors"
)

// errPlanNotFound: o plan_id enviado não é de uma ficha deste aluno.
var errPlanNotFound = errors.New("ficha não encontrada para este aluno")

// checkPlan garante que o plan_id (quando enviado) pertence ao aluno da sessão.
// Sem isso, um aluno poderia abrir sessão apontando para ficha inexistente ou de outro personal.
func (s *Service) checkPlan(ctx context.Context, studentID int64, planID *int64) error {
	if planID == nil {
		return nil
	}
	var one int
	err := s.deps.DB.QueryRowContext(ctx, "SELECT 1 FROM plans WHERE id = ? AND student_id = ?", *planID, studentID).Scan(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return errPlanNotFound
	}
	return err
}
