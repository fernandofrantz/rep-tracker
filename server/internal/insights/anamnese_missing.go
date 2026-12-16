package insights

import (
	"database/sql"
	"encoding/json"
	"errors"
)

// Uma anamnese salva sem respostas ainda conta como cadastrada.
func (s *Service) carregarAnamnese(f *StudentFacts) error {
	var raw string
	err := s.db.QueryRow("SELECT answers_json FROM anamneses WHERE student_id = ?", f.ID).Scan(&raw)
	f.semAnamnese = errors.Is(err, sql.ErrNoRows)
	if f.semAnamnese {
		return nil
	}
	if err != nil {
		return err
	}
	_ = json.Unmarshal([]byte(raw), &f.Answers)
	return nil
}

func (s *Service) completarInsights(f *StudentFacts, lista []Insight) []Insight {
	if f.semAnamnese {
		lista = append(lista, Insight{
			StudentID: f.ID, StudentName: f.Name,
			Kind: "anamnese_missing", Severity: "warn",
			Title:  "Anamnese pendente",
			Detail: "Ainda não há anamnese. Importe o CSV ou preencha o formulário.",
			At:     fmtOut(s.now()),
		})
		sortInsights(lista)
	}
	for i := range lista {
		lista[i].Alvo = lista[i].Destino()
	}
	return lista
}
