package main

import (
	"context"
	"encoding/csv"
	"io"
	"math/rand/v2"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// optAuth: rotas de demo funcionam com ou sem token. Com token válido, ficam
// restritas ao treinador; sem token, enxergam tudo (só para demo local).
func (a *App) optAuth(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "" {
			a.auth(h)(w, r)
			return
		}
		h(w, r.WithContext(context.WithValue(r.Context(), trainerKey, int64(0))))
	}
}

// seed gera ~90 dias de entradas e treinos falsos para o heatmap ficar vivo.
func (a *App) seed(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("studentId"), 10, 64)
	if err != nil {
		writeErr(w, 400, "id de aluno inválido")
		return
	}
	q, args := "SELECT COUNT(*) FROM students WHERE id = ?", []any{id}
	if tid := trainerID(r); tid != 0 {
		q, args = q+" AND trainer_id = ?", append(args, tid)
	}
	var n int
	if err := a.db.QueryRow(q, args...).Scan(&n); err != nil {
		internal(w, err)
		return
	}
	if n == 0 {
		writeErr(w, 404, "aluno não encontrado")
		return
	}
	days := 90
	if v := r.URL.Query().Get("days"); v != "" {
		if d, err := strconv.Atoi(v); err == nil && d > 0 && d <= 400 {
			days = d
		}
	}
	now := a.now().In(loc)
	tx, err := a.db.Begin()
	if err != nil {
		internal(w, err)
		return
	}
	defer tx.Rollback()
	stmt, err := tx.Prepare("INSERT INTO events(student_id, kind, at) VALUES (?,?,?)")
	if err != nil {
		internal(w, err)
		return
	}
	defer stmt.Close()
	logins, workouts := 0, 0
	// Frequência que melhora com o tempo (aluno engajando), folga maior no domingo.
	for d := days; d >= 1; d-- {
		day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc).AddDate(0, 0, -d)
		p := 0.35 + 0.45*float64(days-d)/float64(days)
		if day.Weekday() == time.Sunday {
			p *= 0.4
		}
		if rand.Float64() > p {
			continue
		}
		k := 1 + rand.IntN(3)
		for i := 0; i < k; i++ {
			at := day.Add(time.Duration(6+rand.IntN(16))*time.Hour + time.Duration(rand.IntN(60))*time.Minute)
			if _, err := stmt.Exec(id, "login", ts(at)); err != nil {
				internal(w, err)
				return
			}
			logins++
		}
		if rand.Float64() < 0.7 {
			at := day.Add(time.Duration(7+rand.IntN(14))*time.Hour + time.Duration(rand.IntN(60))*time.Minute)
			if _, err := stmt.Exec(id, "workout", ts(at)); err != nil {
				internal(w, err)
				return
			}
			workouts++
		}
	}
	if err := tx.Commit(); err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 201, map[string]any{"ok": true, "days": days, "logins": logins, "workouts": workouts})
}

// ---------- importação de anamnese (CSV exportado do Google Forms) ----------

func fold(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(strings.TrimSpace(s))) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func isNameHeader(h string) bool {
	f := fold(h)
	return f == "nome" || f == "name" || strings.HasPrefix(f, "nome ") || strings.Contains(f, "nome completo") ||
		strings.Contains(f, "seu nome") || f == "full name" || f == "aluno"
}

func (a *App) importAnamnese(w http.ResponseWriter, r *http.Request) {
	var text string
	ct := r.Header.Get("Content-Type")
	if strings.HasPrefix(ct, "text/csv") || strings.HasPrefix(ct, "text/plain") {
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 5<<20))
		if err != nil {
			writeErr(w, 400, "não consegui ler o CSV")
			return
		}
		text = string(b)
	} else {
		var in struct {
			CSV string `json:"csv"`
		}
		if !readJSON(w, r, &in) {
			return
		}
		text = in.CSV
	}
	text = strings.TrimPrefix(text, "\ufeff")
	if strings.TrimSpace(text) == "" {
		writeErr(w, 400, "CSV vazio")
		return
	}
	cr := csv.NewReader(strings.NewReader(text))
	cr.FieldsPerRecord = -1
	cr.LazyQuotes = true
	// Google Forms em pt-BR às vezes exporta com ";" (Excel). Detecta pelo cabeçalho.
	if first, _, _ := strings.Cut(text, "\n"); strings.Count(first, ";") > strings.Count(first, ",") {
		cr.Comma = ';'
	}
	recs, err := cr.ReadAll()
	if err != nil {
		writeErr(w, 400, "CSV inválido: "+err.Error())
		return
	}
	if len(recs) < 2 {
		writeErr(w, 400, "o CSV precisa ter o cabeçalho e pelo menos uma resposta")
		return
	}
	header := recs[0]
	emailCol, nameCol := -1, -1
	for i, h := range header {
		if emailCol < 0 && strings.Contains(fold(h), "mail") {
			emailCol = i
		}
		if nameCol < 0 && isNameHeader(h) {
			nameCol = i
		}
	}
	if emailCol < 0 && nameCol < 0 {
		writeErr(w, 400, "não achei coluna de e-mail nem de nome no cabeçalho")
		return
	}
	tid := trainerID(r)
	students, err := a.queryStudents("WHERE s.trainer_id = ?", tid)
	if err != nil {
		internal(w, err)
		return
	}
	byEmail, byName := map[string]int64{}, map[string]int64{}
	for _, s := range students {
		byEmail[normEmail(s.Email)] = s.ID
		byName[fold(s.Name)] = s.ID
	}
	type matched struct {
		Row       int    `json:"row"`
		StudentID int64  `json:"student_id"`
		By        string `json:"matched_by"`
	}
	imported, unmatched, matches := 0, []string{}, []matched{}
	for ri, rec := range recs[1:] {
		cell := func(i int) string {
			if i >= 0 && i < len(rec) {
				return strings.TrimSpace(rec[i])
			}
			return ""
		}
		var sid int64
		by := ""
		if e := normEmail(cell(emailCol)); e != "" {
			if id, ok := byEmail[e]; ok {
				sid, by = id, "email"
			}
		}
		if sid == 0 && cell(nameCol) != "" {
			if id, ok := byName[fold(cell(nameCol))]; ok {
				sid, by = id, "nome"
			}
		}
		if sid == 0 {
			label := cell(emailCol)
			if label == "" {
				label = cell(nameCol)
			}
			if label == "" {
				label = "linha " + strconv.Itoa(ri+2)
			} else if n := cell(nameCol); n != "" && n != label {
				label = n + " <" + label + ">"
			}
			unmatched = append(unmatched, label)
			continue
		}
		answers := []Answer{}
		for i, h := range header {
			q := strings.TrimSpace(h)
			if q == "" {
				continue
			}
			answers = append(answers, Answer{Question: q, Answer: cell(i)})
		}
		if err := a.saveAnamnese(sid, answers, "google_forms_csv"); err != nil {
			internal(w, err)
			return
		}
		imported++
		matches = append(matches, matched{Row: ri + 2, StudentID: sid, By: by})
	}
	writeJSON(w, 200, map[string]any{"imported": imported, "unmatched": unmatched, "matched": matches})
}
