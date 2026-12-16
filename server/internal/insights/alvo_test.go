package insights

import (
	"database/sql"
	"testing"
	"time"

	_ "modernc.org/sqlite"
)

func TestAlvoInsight(t *testing.T) {
	for tipo, caminho := range map[string]string{
		"never_logged":     "/resumo?foco=convite",
		"anamnese_flag":    "/anamnese?foco=alertas",
		"anamnese_missing": "/anamnese?foco=pendencias",
		"frequency":        "/resumo?foco=frequencia",
		"streak":           "/resumo?foco=frequencia",
		"adherence":        "/resumo?foco=aderencia",
		"stopped":          "/historico?foco=ultimo-treino",
		"returning":        "/historico",
		"drop_after_load":  "/treino?foco=carga",
		"load_then_absent": "/treino?foco=carga",
		"load_progress":    "/treino?foco=carga",
		"humor_baixo":      "/checkins?foco=humor",
		"dor_relatada":     "/checkins?foco=dor",
		"outro":            "",
	} {
		t.Run(tipo, func(t *testing.T) {
			alvo := Insight{Kind: tipo, StudentID: 12}.Destino()
			if alvo.Tipo != tipo || alvo.StudentID != 12 || alvo.Hash != "#/aluno/12"+caminho {
				t.Fatalf("alvo inesperado: %+v", alvo)
			}
		})
	}
}

func TestAnamnesePendente(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec("CREATE TABLE anamneses(student_id INTEGER, answers_json TEXT); INSERT INTO anamneses VALUES (2,'[]')"); err != nil {
		t.Fatal(err)
	}
	s := New(db, time.Now, nil)
	for _, id := range []int64{1, 2} {
		f := &StudentFacts{ID: id}
		if err := s.carregarAnamnese(f); err != nil {
			t.Fatal(err)
		}
		lista := s.completarInsights(f, nil)
		if id == 2 {
			if len(lista) != 0 {
				t.Fatal("anamnese já cadastrada")
			}
		} else if len(lista) != 1 || lista[0].Kind != "anamnese_missing" || lista[0].Severity != "warn" || lista[0].Title != "Anamnese pendente" || lista[0].Alvo.Hash != "#/aluno/1/anamnese?foco=pendencias" {
			t.Fatalf("pendência inesperada: %+v", lista)
		}
	}
}
