package sessions

import (
	"context"
	"errors"
	"net/http"

	"rep-tracker/server/internal/platform/kit"
)

// Register monta o serviço e pendura as rotas. O zelador (Run) é ligado pelo main.
func Register(ctx context.Context, mux *http.ServeMux, deps Deps) (*Service, error) {
	s, err := New(ctx, deps)
	if err != nil {
		return nil, err
	}
	a := deps.Auth
	mux.HandleFunc("POST /api/v1/student/sessions/start", kit.RequireStudent(a, s.start))
	mux.HandleFunc("GET /api/v1/student/sessions/active", kit.RequireStudent(a, s.active))
	mux.HandleFunc("GET /api/v1/student/sessions", kit.RequireStudent(a, s.history))
	mux.HandleFunc("POST /api/v1/student/sessions/{id}/ping", kit.RequireStudent(a, s.ping))
	mux.HandleFunc("POST /api/v1/student/sessions/{id}/finish", kit.RequireStudent(a, s.finish))
	mux.HandleFunc("POST /api/v1/student/sessions/{id}/cancel", kit.RequireStudent(a, s.cancel))
	mux.HandleFunc("GET /api/v1/students/{id}/sessions/resumo", kit.RequireOwnedStudent(a, s.resumo))
	return s, nil
}

func fail(w http.ResponseWriter, err error) {
	var ve validationError
	switch {
	case errors.As(err, &ve):
		kit.WriteErr(w, 400, ve.Error())
	case errors.Is(err, errNotFound):
		kit.WriteErr(w, 404, "sessão não encontrada")
	case errors.Is(err, errPlanNotFound):
		kit.WriteErr(w, 404, "ficha não encontrada para este aluno")
	default:
		kit.Internal(w, err)
	}
}

func (s *Service) start(w http.ResponseWriter, r *http.Request, st kit.Student) {
	var in StartInput
	if !kit.ReadJSON(w, r, &in) {
		return
	}
	sess, closed, err := s.Start(r.Context(), st, in)
	if err != nil {
		fail(w, err)
		return
	}
	kit.WriteJSON(w, 201, map[string]any{"session": sess, "encerrada_anterior": closed})
}

func (s *Service) active(w http.ResponseWriter, r *http.Request, st kit.Student) {
	sess, err := s.Active(r.Context(), st.ID)
	if err != nil {
		fail(w, err)
		return
	}
	kit.WriteJSON(w, 200, map[string]any{"session": sess})
}

func (s *Service) history(w http.ResponseWriter, r *http.Request, st kit.Student) {
	days := kit.QueryInt(r, "days", 30, 1, 400)
	list, err := s.History(r.Context(), st.ID, s.deps.Now().AddDate(0, 0, -days), 200)
	if err != nil {
		fail(w, err)
		return
	}
	kit.WriteJSON(w, 200, map[string]any{"sessions": list})
}

func (s *Service) ping(w http.ResponseWriter, r *http.Request, st kit.Student) {
	id, ok := kit.PathID(r, "id")
	if !ok {
		kit.WriteErr(w, 400, "id inválido")
		return
	}
	sess, err := s.Ping(r.Context(), st, id)
	if err != nil {
		fail(w, err)
		return
	}
	kit.WriteJSON(w, 200, map[string]any{"session": sess})
}

func (s *Service) finish(w http.ResponseWriter, r *http.Request, st kit.Student) {
	id, ok := kit.PathID(r, "id")
	if !ok {
		kit.WriteErr(w, 400, "id inválido")
		return
	}
	var in FinishInput
	if !kit.ReadJSON(w, r, &in) {
		return
	}
	sess, err := s.Finish(r.Context(), st, id, in)
	if err != nil {
		fail(w, err)
		return
	}
	kit.WriteJSON(w, 200, map[string]any{"session": sess})
}

func (s *Service) resumo(w http.ResponseWriter, r *http.Request, st kit.Student) {
	n := kit.QueryInt(r, "semanas", 8, 1, 52)
	now := s.deps.Now()
	list, err := s.History(r.Context(), st.ID, WeekStart(now).AddDate(0, 0, -7*(n-1)), 5000)
	if err != nil {
		fail(w, err)
		return
	}
	weeks, tot := Summarize(list, now, n)
	kit.WriteJSON(w, 200, map[string]any{"semanas": weeks, "totais": tot, "recentes": list[:min(len(list), 10)], "gerado_em": kit.Out(now)})
}

func (s *Service) cancel(w http.ResponseWriter, r *http.Request, st kit.Student) {
	id, ok := kit.PathID(r, "id")
	if !ok {
		kit.WriteErr(w, 400, "id inválido")
		return
	}
	sess, err := s.Cancel(r.Context(), st, id)
	if err != nil {
		fail(w, err)
		return
	}
	kit.WriteJSON(w, 200, map[string]any{"ok": true, "session": sess})
}
