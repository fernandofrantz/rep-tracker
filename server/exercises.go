package main

import (
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

//go:embed exercises_lib.json
var exercisesLibJSON []byte

type LibExercise struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Grupo       string `json:"grupo"`
	Equipamento string `json:"equipamento"`
	Privado     bool   `json:"privado"`
}

var gruposOrdem = []string{"Peito", "Costas", "Ombros", "Bíceps", "Tríceps", "Pernas", "Glúteos", "Panturrilha", "Abdômen", "Cardio"}

// seedExercises carrega a biblioteca global na primeira subida (trainer_id NULL = global).
func seedExercises(db *sql.DB) error {
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS exercises (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		trainer_id INTEGER REFERENCES trainers(id) ON DELETE CASCADE,
		name TEXT NOT NULL,
		grupo TEXT NOT NULL,
		equipamento TEXT NOT NULL DEFAULT ''
	)`); err != nil {
		return err
	}
	var n int
	if err := db.QueryRow("SELECT COUNT(*) FROM exercises WHERE trainer_id IS NULL").Scan(&n); err != nil || n > 0 {
		return err
	}
	var lib []LibExercise
	if err := json.Unmarshal(exercisesLibJSON, &lib); err != nil {
		return err
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, e := range lib {
		if _, err := tx.Exec("INSERT INTO exercises(trainer_id, name, grupo, equipamento) VALUES (NULL,?,?,?)", e.Name, e.Grupo, e.Equipamento); err != nil {
			return err
		}
	}
	return tx.Commit()
}

var accents = strings.NewReplacer("á", "a", "à", "a", "â", "a", "ã", "a", "é", "e", "ê", "e", "í", "i", "ó", "o", "ô", "o", "õ", "o", "ú", "u", "ç", "c")

func flat(s string) string { return accents.Replace(strings.ToLower(strings.TrimSpace(s))) }

func (a *App) listExercises(w http.ResponseWriter, r *http.Request) {
	q, g := flat(r.URL.Query().Get("q")), flat(r.URL.Query().Get("grupo"))
	rows, err := a.db.Query("SELECT id, trainer_id IS NOT NULL, name, grupo, equipamento FROM exercises WHERE trainer_id IS NULL OR trainer_id = ? ORDER BY grupo, name COLLATE NOCASE", trainerID(r))
	if err != nil {
		internal(w, err)
		return
	}
	defer rows.Close()
	out := []LibExercise{}
	for rows.Next() {
		var e LibExercise
		if err := rows.Scan(&e.ID, &e.Privado, &e.Name, &e.Grupo, &e.Equipamento); err != nil {
			internal(w, err)
			return
		}
		if g != "" && flat(e.Grupo) != g {
			continue
		}
		if q != "" && !strings.Contains(flat(e.Name+" "+e.Grupo+" "+e.Equipamento), q) {
			continue
		}
		out = append(out, e)
	}
	// Grupos na ordem do produto; privados primeiro dentro do grupo.
	pos := map[string]int{}
	for i, g := range gruposOrdem {
		pos[g] = i + 1
	}
	sortStable(out, func(x, y LibExercise) bool {
		if pos[x.Grupo] != pos[y.Grupo] {
			return pos[x.Grupo] < pos[y.Grupo]
		}
		return x.Privado && !y.Privado
	})
	writeJSON(w, 200, out)
}

func sortStable[T any](s []T, less func(a, b T) bool) {
	for i := 1; i < len(s); i++ {
		for j := i; j > 0 && less(s[j], s[j-1]); j-- {
			s[j], s[j-1] = s[j-1], s[j]
		}
	}
}

func (a *App) listGrupos(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, gruposOrdem)
}

func (a *App) createExercise(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name        string `json:"name"`
		Grupo       string `json:"grupo"`
		Equipamento string `json:"equipamento"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		writeErr(w, 400, "informe o nome do exercício")
		return
	}
	grupo := ""
	for _, g := range gruposOrdem {
		if flat(g) == flat(in.Grupo) {
			grupo = g
		}
	}
	if grupo == "" {
		writeErr(w, 400, "grupo muscular inválido; use: "+strings.Join(gruposOrdem, ", "))
		return
	}
	var dup int
	_ = a.db.QueryRow("SELECT COUNT(*) FROM exercises WHERE (trainer_id IS NULL OR trainer_id = ?) AND lower(name) = lower(?)", trainerID(r), name).Scan(&dup)
	if dup > 0 {
		writeErr(w, 409, "já existe um exercício com esse nome na biblioteca")
		return
	}
	res, err := a.db.Exec("INSERT INTO exercises(trainer_id, name, grupo, equipamento) VALUES (?,?,?,?)", trainerID(r), name, grupo, strings.TrimSpace(in.Equipamento))
	if err != nil {
		internal(w, err)
		return
	}
	id, _ := res.LastInsertId()
	writeJSON(w, 201, LibExercise{ID: id, Name: name, Grupo: grupo, Equipamento: strings.TrimSpace(in.Equipamento), Privado: true})
}

// ---------- mudança de carga na ficha ----------

var kgRe = regexp.MustCompile(`^\s*(\d+(?:[.,]\d+)?)`)

func kgOf(s string) (float64, bool) {
	m := kgRe.FindStringSubmatch(s)
	if m == nil {
		return 0, false
	}
	v, err := strconv.ParseFloat(strings.Replace(m[1], ",", ".", 1), 64)
	return v, err == nil
}

// PATCH /plans/{id}/exercises            {day, idx, load}   (corpo)
// PATCH /plans/{id}/exercises/{idx}      {load, day?}       (idx na rota)
func (a *App) patchPlanExercise(w http.ResponseWriter, r *http.Request) {
	p, ok := a.ownedPlan(w, r)
	if !ok {
		return
	}
	var in struct {
		Day  *int       `json:"day"`
		Idx  *int       `json:"idx"`
		Load FlexString `json:"load"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	day := 0
	if in.Day != nil {
		day = *in.Day
	}
	idx := -1
	if v := r.PathValue("idx"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil {
			writeErr(w, 400, "índice do exercício inválido")
			return
		}
		idx = n
	} else if in.Idx != nil {
		idx = *in.Idx
	}
	if strings.TrimSpace(string(in.Load)) == "" {
		writeErr(w, 400, "informe a nova carga")
		return
	}
	if day < 0 || day >= len(p.Days) {
		writeErr(w, 400, "dia da ficha inexistente")
		return
	}
	if idx < 0 || idx >= len(p.Days[day].Exercises) {
		writeErr(w, 400, "exercício inexistente nesse dia")
		return
	}
	ex := &p.Days[day].Exercises[idx]
	newLoad := string(in.Load)
	// Número puro herda a unidade da carga anterior ("40 kg" -> "45 kg").
	if _, err := strconv.ParseFloat(strings.Replace(newLoad, ",", ".", 1), 64); err == nil {
		if strings.HasSuffix(strings.ToLower(strings.TrimSpace(string(ex.Load))), "kg") {
			newLoad += " kg"
		}
	}
	old := string(ex.Load)
	ex.Load = FlexString(newLoad)
	raw, _ := json.Marshal(p.Days)
	if _, err := a.db.Exec("UPDATE plans SET days_json = ?, updated_at = ? WHERE id = ?", string(raw), ts(a.now()), p.ID); err != nil {
		internal(w, err)
		return
	}
	detail := map[string]any{"plan_id": p.ID, "plan_title": p.Title, "day": day, "idx": idx, "exercise": ex.Name, "old": old, "new": newLoad}
	if v, ok := kgOf(old); ok {
		detail["old_kg"] = v
	}
	if v, ok := kgOf(newLoad); ok {
		detail["new_kg"] = v
	}
	if err := a.addEventDetail(p.StudentID, "load_change", a.now(), detail); err != nil {
		internal(w, err)
		return
	}
	np, err := scanPlan(a.db.QueryRow("SELECT "+planCols+" FROM plans WHERE id = ?", p.ID))
	if errors.Is(err, sql.ErrNoRows) || err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, np)
}
