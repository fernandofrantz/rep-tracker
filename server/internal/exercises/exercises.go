// Package exercises é a biblioteca de exercícios (global + privados do treinador).
package exercises

import (
	"database/sql"
	_ "embed"
	"encoding/json"
	"net/http"
	"path/filepath"
	"strings"

	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/platform/kit"
)

type Service struct {
	db       *sql.DB
	notify   kit.Notifier
	videoDir string
}

func New(db *sql.DB, dataDir string) *Service {
	return &Service{db: db, videoDir: filepath.Join(dataDir, "exercise-videos")}
}

//go:embed exercises_lib.json
var exercisesLibJSON []byte

type LibExercise struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Grupo       string `json:"grupo"`
	Equipamento string `json:"equipamento"`
	Privado     bool   `json:"privado"`
	VideoURL    string `json:"video_url"`
	VideoThumb  string `json:"video_thumb"`
}

var gruposOrdem = []string{"Peito", "Costas", "Ombros", "Bíceps", "Tríceps", "Pernas", "Glúteos", "Panturrilha", "Abdômen", "Cardio"}

// seedExercises carrega a biblioteca global na primeira subida (trainer_id NULL = global).
func Seed(db *sql.DB) error {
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

func (s *Service) ListExercises(w http.ResponseWriter, r *http.Request) {
	q, g := flat(r.URL.Query().Get("q")), flat(r.URL.Query().Get("grupo"))
	rows, err := s.db.Query("SELECT e.id, e.trainer_id IS NOT NULL, e.name, e.grupo, e.equipamento, COALESCE(o.video_url, e.video_url), COALESCE(o.video_thumb, e.video_thumb) FROM exercises e LEFT JOIN exercise_video_overrides o ON o.exercise_id = e.id AND o.trainer_id = ? WHERE e.trainer_id IS NULL OR e.trainer_id = ? ORDER BY e.grupo, e.name COLLATE NOCASE", auth.TrainerID(r), auth.TrainerID(r))
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	defer rows.Close()
	out := []LibExercise{}
	for rows.Next() {
		var e LibExercise
		if err := rows.Scan(&e.ID, &e.Privado, &e.Name, &e.Grupo, &e.Equipamento, &e.VideoURL, &e.VideoThumb); err != nil {
			httpx.Internal(w, err)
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
	httpx.WriteJSON(w, 200, out)
}

func sortStable[T any](s []T, less func(a, b T) bool) {
	for i := 1; i < len(s); i++ {
		for j := i; j > 0 && less(s[j], s[j-1]); j-- {
			s[j], s[j-1] = s[j-1], s[j]
		}
	}
}

func (s *Service) ListGrupos(w http.ResponseWriter, r *http.Request) {
	httpx.WriteJSON(w, 200, gruposOrdem)
}

func (s *Service) CreateExercise(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name        string `json:"name"`
		Grupo       string `json:"grupo"`
		Equipamento string `json:"equipamento"`
	}
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		httpx.WriteErr(w, 400, "informe o nome do exercício")
		return
	}
	grupo := ""
	for _, g := range gruposOrdem {
		if flat(g) == flat(in.Grupo) {
			grupo = g
		}
	}
	if grupo == "" {
		httpx.WriteErr(w, 400, "grupo muscular inválido; use: "+strings.Join(gruposOrdem, ", "))
		return
	}
	var dup int
	_ = s.db.QueryRow("SELECT COUNT(*) FROM exercises WHERE (trainer_id IS NULL OR trainer_id = ?) AND lower(name) = lower(?)", auth.TrainerID(r), name).Scan(&dup)
	if dup > 0 {
		httpx.WriteErr(w, 409, "já existe um exercício com esse nome na biblioteca")
		return
	}
	res, err := s.db.Exec("INSERT INTO exercises(trainer_id, name, grupo, equipamento) VALUES (?,?,?,?)", auth.TrainerID(r), name, grupo, strings.TrimSpace(in.Equipamento))
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	id, _ := res.LastInsertId()
	httpx.WriteJSON(w, 201, LibExercise{ID: id, Name: name, Grupo: grupo, Equipamento: strings.TrimSpace(in.Equipamento), Privado: true})
}

// ---------- mudança de carga na ficha ----------
