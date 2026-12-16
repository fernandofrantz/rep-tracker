package plans

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"

	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/platform/kit"
)

type Library interface {
	Alternatives(context.Context, kit.DB, int64, string) ([]string, error)
}

func (s *Service) SetLibrary(lib Library)     { s.library = lib }
func (s *Service) SetNotifier(n kit.Notifier) { s.notify = n }

func (s *Service) StudentAlternatives(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimSpace(r.URL.Query().Get("nome"))
	if name == "" {
		httpx.WriteErr(w, 400, "informe o exercício")
		return
	}
	var tid int64
	if err := s.db.QueryRowContext(r.Context(), "SELECT trainer_id FROM students WHERE id = ?", auth.StudentID(r)).Scan(&tid); err != nil {
		httpx.Internal(w, err)
		return
	}
	options, err := s.library.Alternatives(r.Context(), s.db, tid, name)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, options)
}

func (s *Service) StudentSwap(w http.ResponseWriter, r *http.Request) {
	id, ok := kit.PathID(r, "plan_id")
	if !ok {
		httpx.WriteErr(w, 400, "ficha inválida")
		return
	}
	var in struct {
		Day, Index           *int
		Exercise, To, Reason string
		Request              bool
	}
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	in.To = strings.TrimSpace(in.To)
	in.Reason = strings.TrimSpace(in.Reason)
	if in.Day == nil || in.Index == nil || in.Request != (in.To == "") {
		httpx.WriteErr(w, 400, "confira o dia, o exercício e a alternativa da troca")
		return
	}
	if len([]rune(in.Reason)) > 500 {
		httpx.WriteErr(w, 400, "use até 500 caracteres no motivo")
		return
	}
	ctx := r.Context()
	sid := auth.StudentID(r)
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	defer tx.Rollback()
	var tid int64
	var full, raw string
	err = tx.QueryRowContext(ctx, `SELECT s.trainer_id,s.name,p.days_json FROM plans p JOIN students s ON s.id=p.student_id
		WHERE p.id=? AND p.student_id=? AND p.active=TRUE`, id, sid).Scan(&tid, &full, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		httpx.WriteErr(w, 404, "ficha ativa não encontrada")
		return
	}
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	var days []PlanDay
	if err = json.Unmarshal([]byte(raw), &days); err != nil {
		httpx.Internal(w, err)
		return
	}
	d, i := *in.Day, *in.Index
	if d < 0 || d >= len(days) || i < 0 || i >= len(days[d].Exercises) {
		httpx.WriteErr(w, 400, "dia ou exercício inexistente")
		return
	}
	e := &days[d].Exercises[i]
	original := e.Name
	if in.Exercise != "" && in.Exercise != original {
		httpx.WriteErr(w, 409, "a ficha mudou, atualize antes de trocar")
		return
	}
	now := clock.TS(s.now())
	kind, action := "swap_request", "pediu troca de "+original
	if !in.Request {
		options, err := s.library.Alternatives(ctx, tx, tid, original)
		if err != nil {
			httpx.Internal(w, err)
			return
		}
		if !slices.Contains(options, in.To) {
			httpx.WriteErr(w, 400, "escolha uma alternativa do mesmo grupo muscular")
			return
		}
		e.Name = in.To // a observação do personal continua no exercício trocado
		stripVideos(days)
		updated, err := json.Marshal(days)
		if err != nil {
			httpx.Internal(w, err)
			return
		}
		res, err := tx.ExecContext(ctx, "UPDATE plans SET days_json=?, updated_at=? WHERE id=? AND student_id=? AND active=TRUE AND days_json=?", string(updated), now, id, sid, raw)
		if err != nil {
			httpx.Internal(w, err)
			return
		}
		count, err := res.RowsAffected()
		if err != nil {
			httpx.Internal(w, err)
			return
		}
		if count != 1 {
			httpx.WriteErr(w, 409, "a ficha mudou, atualize antes de trocar")
			return
		}
		kind, action = "exercise_swap", "trocou "+original+" por "+in.To
	}
	detail := map[string]any{"plan_id": id, "day": d, "day_name": days[d].Name, "exercise": original, "exercise_index": i, "reason": in.Reason}
	if !in.Request {
		detail["to"] = in.To
	}
	data, _ := json.Marshal(detail)
	if _, err = tx.ExecContext(ctx, "INSERT INTO events(student_id,kind,at,detail) VALUES (?,?,?,?)", sid, kind, now, string(data)); err != nil {
		httpx.Internal(w, err)
		return
	}
	note := days[d].Name + " · " + action
	if _, err = tx.ExecContext(ctx, `UPDATE workout_sessions SET nota=CASE WHEN nota='' THEN ? ELSE nota || ? END WHERE student_id=? AND ended_at IS NULL`, note, "\n"+note, sid); err != nil {
		httpx.Internal(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		httpx.Internal(w, err)
		return
	}
	who := "Aluno"
	if fields := strings.Fields(full); len(fields) > 0 {
		who = fields[0]
	}
	notification := kit.Notification{
		TrainerID: tid, StudentID: sid, Kind: kind,
		Title: who + " " + action, Body: in.Reason, Data: detail,
	}
	if err = s.notify.Notify(context.WithoutCancel(ctx), notification); err != nil {
		slog.Error("falha ao notificar troca", "err", err)
	}
	if !in.Request && s.videos != nil {
		apply(days, s.videos(sid, true, []string{e.Name}))
	}
	httpx.WriteJSON(w, 200, map[string]any{"ok": true, "exercise": e})
}
