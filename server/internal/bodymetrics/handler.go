package bodymetrics

import (
	"errors"
	"net/http"

	"rep-tracker/server/internal/platform/kit"
)

// Routes pendura as rotas HTTP do domínio.
func (s *Service) Routes(mux *http.ServeMux) {
	a := s.deps.Auth
	mux.HandleFunc("POST /api/v1/student/metrics", kit.RequireStudent(a, s.post))
	mux.HandleFunc("GET /api/v1/student/metrics", kit.RequireStudent(a, func(w http.ResponseWriter, r *http.Request, st kit.Student) { s.list(w, r, st) }))
	mux.HandleFunc("GET /api/v1/student/profile-basics", kit.RequireStudent(a, s.basics))
	mux.HandleFunc("GET /api/v1/students/{id}/metrics", kit.RequireOwnedStudent(a, s.list))
}

func (s *Service) post(w http.ResponseWriter, r *http.Request, st kit.Student) {
	var in Input
	if !kit.ReadJSON(w, r, &in) {
		return
	}
	e, err := s.Log(r.Context(), st, in)
	var ve validationError
	if errors.As(err, &ve) {
		kit.WriteErr(w, 400, ve.Error())
		return
	} else if err != nil {
		kit.Internal(w, err)
		return
	}
	kit.WriteJSON(w, 201, map[string]any{"ok": true, "entry": e})
}

func (s *Service) list(w http.ResponseWriter, r *http.Request, st kit.Student) {
	entries, b, err := s.History(r.Context(), st.ID)
	if err != nil {
		kit.Internal(w, err)
		return
	}
	kit.WriteJSON(w, 200, map[string]any{"entries": entries, "basics": b})
}

func (s *Service) basics(w http.ResponseWriter, r *http.Request, st kit.Student) {
	_, b, err := s.History(r.Context(), st.ID)
	if err != nil {
		kit.Internal(w, err)
		return
	}
	kit.WriteJSON(w, 200, b)
}
