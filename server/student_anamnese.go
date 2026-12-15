package main

// Anamnese preenchida pelo próprio aluno, por seções, no app do aluno.
// Guarda no mesmo lugar do PUT /students/{id}/anamnese, então o treinador vê igual.

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
)

// templateForStudent: modelo do treinador do aluno; sem modelo, o padrão embutido.
func (a *App) templateForStudent(studentID int64) (*FormTemplate, error) {
	if err := a.ensureFormsTable(); err != nil {
		return nil, err
	}
	var raw string
	err := a.db.QueryRow(`SELECT ft.template_json FROM form_templates ft
		JOIN students s ON s.trainer_id = ft.trainer_id WHERE s.id = ?`, studentID).Scan(&raw)
	if err == nil {
		var t FormTemplate
		if json.Unmarshal([]byte(raw), &t) == nil && len(t.Sections) > 0 {
			return &t, nil
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	return defaultTemplate()
}

func (a *App) studentAnamneseGet(w http.ResponseWriter, r *http.Request) {
	id := studentID(r)
	t, err := a.templateForStudent(id)
	if err != nil {
		internal(w, err)
		return
	}
	s, _, err := a.studentProfile(id)
	if err != nil {
		internal(w, err)
		return
	}
	out := map[string]any{"template": t, "answers": []Answer{}, "done": false, "source": nil, "answered_at": nil,
		"prefill": map[string]string{"name": s.Name, "birthdate": s.Birthdate, "phone": s.Phone, "email": s.Email}}
	var raw, src, at string
	err = a.db.QueryRow("SELECT answers_json, source, imported_at FROM anamneses WHERE student_id = ?", id).Scan(&raw, &src, &at)
	if err == nil {
		var ans []Answer
		_ = json.Unmarshal([]byte(raw), &ans)
		out["answers"], out["done"], out["source"], out["answered_at"] = ans, true, src, outTS(at)
	} else if !errors.Is(err, sql.ErrNoRows) {
		internal(w, err)
		return
	}
	writeJSON(w, 200, out)
}

func (a *App) studentAnamnesePost(w http.ResponseWriter, r *http.Request) {
	id := studentID(r)
	var in struct {
		Answers []Answer `json:"answers"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	t, err := a.templateForStudent(id)
	if err != nil {
		internal(w, err)
		return
	}
	byQ := map[string]string{}
	for _, an := range in.Answers {
		if q := strings.TrimSpace(an.Question); q != "" {
			byQ[q] = strings.TrimSpace(an.Answer)
		}
	}
	// Guarda na ordem do modelo (só perguntas conhecidas); cobra as obrigatórias.
	clean, missing := []Answer{}, []string{}
	for _, sec := range t.Sections {
		for _, q := range sec.Questions {
			q.Question = strings.TrimSpace(q.Question)
			ans, has := byQ[q.Question]
			if q.Required && ans == "" {
				missing = append(missing, q.Question)
			}
			if has {
				clean = append(clean, Answer{Question: q.Question, Answer: ans})
			}
		}
	}
	if len(missing) > 0 {
		writeJSON(w, 400, map[string]any{"error": "faltam respostas obrigatórias: " + strings.Join(missing, "; "), "missing": missing})
		return
	}
	if len(clean) == 0 {
		writeErr(w, 400, "envie as respostas da anamnese")
		return
	}
	raw, _ := json.Marshal(clean)
	now := a.now()
	if _, err := a.db.Exec(`INSERT INTO anamneses(student_id, answers_json, source, imported_at) VALUES (?,?,?,?)
		ON CONFLICT(student_id) DO UPDATE SET answers_json = excluded.answers_json, source = excluded.source, imported_at = excluded.imported_at`,
		id, string(raw), "aluno", ts(now)); err != nil {
		internal(w, err)
		return
	}
	if err := a.addEventDetail(id, "anamnese", now, map[string]any{"source": "aluno", "answered": len(clean)}); err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 201, map[string]any{"ok": true, "answered": len(clean), "source": "aluno", "answered_at": now.In(loc).Format("2006-01-02T15:04:05-07:00")})
}
