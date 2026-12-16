package insights

import "rep-tracker/server/internal/platform/navigation"

// Destino também orienta as ações do relatório semanal.
func (in Insight) Destino() *navigation.Alvo {
	var aba, foco string
	switch in.Kind {
	case "never_logged":
		aba, foco = "resumo", "convite"
	case "anamnese_flag":
		aba, foco = "anamnese", "alertas"
	case "anamnese_missing":
		aba, foco = "anamnese", "pendencias"
	case "frequency", "streak":
		aba, foco = "resumo", "frequencia"
	case "adherence":
		aba, foco = "resumo", "aderencia"
	case "stopped":
		aba, foco = "historico", "ultimo-treino"
	case "returning":
		aba = "historico"
	case "drop_after_load", "load_then_absent", "load_progress":
		aba, foco = "treino", "carga"
	case "humor_baixo":
		aba, foco = "checkins", "humor"
	case "dor_relatada":
		aba, foco = "checkins", "dor"
	}
	return navigation.Aluno(in.Kind, in.StudentID, aba, foco)
}
