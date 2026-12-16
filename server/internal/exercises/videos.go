// Vídeos de "como fazer" dos exercícios: video_url/video_thumb na biblioteca e nos itens da ficha,
// override do treinador e pedido de vídeo pelo aluno.
package exercises

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/platform/kit"
)

// Vídeo de teste (placeholder gerado com ffmpeg, servido localmente) só no Leg press 45°.
const (
	TestVideo = "/aluno/assets/leg-press-45-teste.mp4"
	TestThumb = "/aluno/assets/leg-press-45-teste.jpg"
)

// Video são os dados de vídeo de um exercício, já com o override do treinador aplicado.
type Video struct {
	ExerciseID int64
	URL        string
	Thumb      string
	Requested  bool
}

func hasColumn(db *sql.DB, table, col string) bool {
	var n int
	_ = db.QueryRow("SELECT COUNT(*) FROM pragma_table_info(?) WHERE name = ?", table, col).Scan(&n)
	return n > 0
}

// MigrateVideos cria as colunas e tabelas de vídeo e põe o vídeo de teste no Leg press 45°.
func MigrateVideos(db *sql.DB) error {
	for _, c := range []string{"video_url", "video_thumb"} {
		if !hasColumn(db, "exercises", c) {
			if _, err := db.Exec("ALTER TABLE exercises ADD COLUMN " + c + " TEXT NOT NULL DEFAULT ''"); err != nil {
				return err
			}
		}
	}
	if _, err := db.Exec("CREATE TABLE IF NOT EXISTS exercise_video_overrides (" +
		"trainer_id INTEGER NOT NULL REFERENCES trainers(id) ON DELETE CASCADE," +
		"exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE," +
		"video_url TEXT NOT NULL DEFAULT '', video_thumb TEXT NOT NULL DEFAULT ''," +
		"PRIMARY KEY (trainer_id, exercise_id))"); err != nil {
		return err
	}
	if _, err := db.Exec("CREATE TABLE IF NOT EXISTS video_requests (" +
		"id INTEGER PRIMARY KEY AUTOINCREMENT," +
		"student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE," +
		"exercise_key TEXT NOT NULL, exercise_id INTEGER, name TEXT NOT NULL, created_at TEXT NOT NULL," +
		"UNIQUE (student_id, exercise_key))"); err != nil {
		return err
	}
	_, err := db.Exec("UPDATE exercises SET video_url = ?, video_thumb = ? WHERE trainer_id IS NULL AND name = 'Leg press 45°' AND video_url = ''", TestVideo, TestThumb)
	return err
}

func validVideoURL(s string) bool {
	if s == "" {
		return true
	}
	if strings.HasPrefix(s, "/") && !strings.HasPrefix(s, "//") {
		return true
	}
	u, err := url.Parse(s)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

type libRow struct {
	id      int64
	name    string
	private bool
	url     string
	thumb   string
}

// libRows lista a biblioteca visível ao treinador com o vídeo efetivo (override do treinador > exercício).
func libRows(db *sql.DB, trainerID int64) ([]libRow, error) {
	rows, err := db.Query("SELECT e.id, e.name, e.trainer_id IS NOT NULL, COALESCE(o.video_url, e.video_url), COALESCE(o.video_thumb, e.video_thumb) "+
		"FROM exercises e LEFT JOIN exercise_video_overrides o ON o.exercise_id = e.id AND o.trainer_id = ? "+
		"WHERE e.trainer_id IS NULL OR e.trainer_id = ?", trainerID, trainerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []libRow
	for rows.Next() {
		var l libRow
		if err := rows.Scan(&l.id, &l.name, &l.private, &l.url, &l.thumb); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// lookup acha o exercício pelo nome (o privado do treinador tem prioridade sobre o global).
func lookup(db *sql.DB, trainerID int64, name string) (Video, bool) {
	all, err := libRows(db, trainerID)
	if err != nil {
		return Video{}, false
	}
	k := flat(name)
	var best Video
	found, bestPriv := false, false
	for _, l := range all {
		if flat(l.name) != k {
			continue
		}
		if !found || (l.private && !bestPriv) {
			best, found, bestPriv = Video{ExerciseID: l.id, URL: l.url, Thumb: l.thumb}, true, l.private
		}
	}
	return best, found
}

func trainerOf(db *sql.DB, studentID int64) int64 {
	var t int64
	_ = db.QueryRow("SELECT trainer_id FROM students WHERE id = ?", studentID).Scan(&t)
	return t
}

func requested(db *sql.DB, studentID int64, name string) bool {
	var n int
	_ = db.QueryRow("SELECT COUNT(*) FROM video_requests WHERE student_id = ? AND exercise_key = ?", studentID, flat(name)).Scan(&n)
	return n > 0
}

// PlanVideos resolve o vídeo de cada exercício da ficha de um aluno, e se ele já pediu.
func (s *Service) PlanVideos(studentID int64, names []string) map[string]Video {
	tid := trainerOf(s.db, studentID)
	out := map[string]Video{}
	for _, n := range names {
		if _, ok := out[n]; ok {
			continue
		}
		v, _ := lookup(s.db, tid, n)
		v.Requested = requested(s.db, studentID, n)
		out[n] = v
	}
	return out
}

// TrainerVideos resolve os vídeos das fichas vistas pelo treinador.
func (s *Service) TrainerVideos(trainerID int64, names []string) map[string]Video {
	out := map[string]Video{}
	for _, n := range names {
		if _, ok := out[n]; !ok {
			v, _ := lookup(s.db, trainerID, n)
			out[n] = v
		}
	}
	return out
}

// ---------- Vídeo da biblioteca ----------

// SetNotifier liga a caixa de notificações do treinador (internal/notify via kit.Notifier).
func (s *Service) SetNotifier(n kit.Notifier) { s.notify = n }

type patchIn struct {
	VideoURL   *string `json:"video_url"`
	VideoThumb *string `json:"video_thumb"`
}

// SaveVideo recebe um link (PATCH) ou arquivo (POST): o treinador define video_url/video_thumb. No exercício privado dele grava direto;
// no global grava um override só dele (os outros treinadores continuam vendo o global).
func (s *Service) SaveVideo(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteErr(w, 400, "id inválido")
		return
	}
	tid := auth.TrainerID(r)
	var owner sql.NullInt64
	var name, grupo, eq, curURL, curThumb string
	err = s.db.QueryRow("SELECT trainer_id, name, grupo, equipamento, video_url, video_thumb FROM exercises WHERE id = ? AND (trainer_id IS NULL OR trainer_id = ?)", id, tid).
		Scan(&owner, &name, &grupo, &eq, &curURL, &curThumb)
	if err == sql.ErrNoRows {
		httpx.WriteErr(w, 404, "exercício não encontrado")
		return
	} else if err != nil {
		httpx.Internal(w, err)
		return
	}
	var in patchIn
	if r.Method == http.MethodPost {
		url, ok := s.uploadVideo(w, r)
		if !ok {
			return
		}
		// A miniatura anterior pode ser de outro vídeo.
		in.VideoURL, in.VideoThumb = &url, new(string)
	} else {
		if !httpx.ReadJSON(w, r, &in) {
			return
		}
		if in.VideoURL == nil && in.VideoThumb == nil {
			httpx.WriteErr(w, 400, "informe video_url e/ou video_thumb")
			return
		}
	}
	override := !owner.Valid
	if override {
		_ = s.db.QueryRow("SELECT video_url, video_thumb FROM exercise_video_overrides WHERE trainer_id = ? AND exercise_id = ?", tid, id).Scan(&curURL, &curThumb)
	}
	if in.VideoURL != nil {
		curURL = strings.TrimSpace(*in.VideoURL)
	}
	if in.VideoThumb != nil {
		curThumb = strings.TrimSpace(*in.VideoThumb)
	}
	if !validVideoURL(curURL) || !validVideoURL(curThumb) {
		httpx.WriteErr(w, 400, "video_url deve ser http(s):// ou um caminho começando com /")
		return
	}
	if override {
		_, err = s.db.Exec("INSERT INTO exercise_video_overrides(trainer_id, exercise_id, video_url, video_thumb) VALUES (?,?,?,?) "+
			"ON CONFLICT(trainer_id, exercise_id) DO UPDATE SET video_url = excluded.video_url, video_thumb = excluded.video_thumb", tid, id, curURL, curThumb)
	} else {
		_, err = s.db.Exec("UPDATE exercises SET video_url = ?, video_thumb = ? WHERE id = ?", curURL, curThumb, id)
	}
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, map[string]any{"id": id, "name": name, "grupo": grupo, "equipamento": eq, "privado": !override, "video_url": curURL, "video_thumb": curThumb, "override": override})
}

// PedirVideo: POST /api/v1/student/exercises/{id}/pedir-video.
// {id} é o id da biblioteca; se o exercício da ficha não está nela, use id 0 e mande {"name": "..."}.
// Idempotente por aluno e exercício: o segundo pedido responde 200 com already=true e não avisa de novo.
func (s *Service) PedirVideo(w http.ResponseWriter, r *http.Request) {
	sid := auth.StudentID(r)
	var in struct {
		Name string `json:"name"`
	}
	if r.ContentLength != 0 {
		if !httpx.ReadJSON(w, r, &in) {
			return
		}
	}
	tid := trainerOf(s.db, sid)
	name := strings.TrimSpace(in.Name)
	var exID any
	if id, err := strconv.ParseInt(r.PathValue("id"), 10, 64); err == nil && id > 0 {
		var n string
		err := s.db.QueryRow("SELECT name FROM exercises WHERE id = ? AND (trainer_id IS NULL OR trainer_id = ?)", id, tid).Scan(&n)
		if err == sql.ErrNoRows {
			httpx.WriteErr(w, 404, "exercício não encontrado")
			return
		} else if err != nil {
			httpx.Internal(w, err)
			return
		}
		name, exID = n, id
	}
	if name == "" || len([]rune(name)) > 120 {
		httpx.WriteErr(w, 400, "informe o exercício")
		return
	}
	if exID == nil {
		if v, ok := lookup(s.db, tid, name); ok {
			exID = v.ExerciseID
		}
	}
	now := time.Now().UTC().Format("2006-01-02T15:04:05.000000000Z")
	res, err := s.db.Exec("INSERT OR IGNORE INTO video_requests(student_id, exercise_key, exercise_id, name, created_at) VALUES (?,?,?,?,?)", sid, flat(name), exID, name, now)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	added, _ := res.RowsAffected()
	first := added > 0
	if first {
		detail := map[string]any{"exercise": name}
		if exID != nil {
			detail["exercise_id"] = exID
		}
		b, _ := json.Marshal(detail)
		if _, err = s.db.Exec("INSERT INTO events(student_id, kind, at, detail) VALUES (?, 'video_request', ?, ?)", sid, now, string(b)); err != nil {
			httpx.Internal(w, err)
			return
		}
		if s.notify == nil {
			s.notify = dbNotifier{s.db}
		}
		if s.notify != nil {
			var full string
			_ = s.db.QueryRow("SELECT name FROM students WHERE id = ?", sid).Scan(&full)
			who := "Aluno"
			if f := strings.Fields(full); len(f) > 0 {
				who = f[0]
			}
			_ = s.notify.Notify(r.Context(), kit.Notification{TrainerID: tid, StudentID: sid, Kind: "video_request",
				Title: who + " pediu vídeo de " + name, Body: "Adicione o vídeo desse exercício para o aluno ver.",
				Data: map[string]any{"exercise": name, "exercise_id": exID}})
		}
	}
	code := 200
	if first {
		code = 201
	}
	httpx.WriteJSON(w, code, map[string]any{"ok": true, "requested": true, "already": !first, "exercise": name, "exercise_id": exID})
}

// dbNotifier grava direto na caixa de notificações quando o notify não foi ligado.
// Sem SSE/push nesse caso; a caixa mostra na próxima leitura.
type dbNotifier struct{ db *sql.DB }

func (d dbNotifier) Notify(_ context.Context, n kit.Notification) error {
	var has int
	_ = d.db.QueryRow("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'notifications'").Scan(&has)
	if has == 0 {
		return nil
	}
	b, _ := json.Marshal(n.Data)
	_, err := d.db.Exec("INSERT INTO notifications(trainer_id, student_id, kind, title, body, priority, data_json, created_at) VALUES (?,?,?,?,?,'normal',?,?)",
		n.TrainerID, n.StudentID, n.Kind, n.Title, n.Body, string(b), time.Now().UTC().Format("2006-01-02T15:04:05.000000000Z"))
	return err
}
