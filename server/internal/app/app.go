// Package app é a raiz de composição: abre o banco, cria os serviços de cada domínio e liga as rotas.
package app

import (
	"context"
	"database/sql"
	"net/http"
	"path"
	"strings"
	"time"

	"rep-tracker/server/internal/activity"
	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/demodata"
	"rep-tracker/server/internal/exercises"
	"rep-tracker/server/internal/forms"
	"rep-tracker/server/internal/insights"
	"rep-tracker/server/internal/invites"
	"rep-tracker/server/internal/plans"
	"rep-tracker/server/internal/platform/db"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/platform/ratelimit"
	"rep-tracker/server/internal/progression"
	"rep-tracker/server/internal/reports"
	"rep-tracker/server/internal/students"
)

// App junta o banco e o handler HTTP.
type App struct {
	DB   *sql.DB
	root string
	Demo *demodata.Service

	videos *exercises.Service

	// DevRoutes registra /api/v1/dev/* (outbox e seed). Padrão: desligado.
	DevRoutes bool
	// ClientIPHeader: header com o IP real do cliente quando há proxy local (ex.: CF-Connecting-IP). Vazio = IP da conexão.
	ClientIPHeader string
}

// NewApp abre o SQLite em dbPath e serve root como site estático (atalho de dev).
func NewApp(dbPath, root string) (*App, error) {
	return Open(context.Background(), db.Options{Driver: db.SQLite, DSN: dbPath}, root)
}

// Open abre o banco descrito em o (Postgres ou SQLite), aplica as migrações e serve root como site estático.
func Open(ctx context.Context, o db.Options, root string) (*App, error) {
	d, err := db.OpenWith(ctx, o)
	if err != nil {
		return nil, err
	}
	if err := exercises.Seed(d); err != nil {
		d.Close()
		return nil, err
	}
	if err := exercises.MigrateVideos(d); err != nil {
		d.Close()
		return nil, err
	}
	fm := forms.New(d, time.Now, nil, nil)
	return &App{DB: d, root: root, Demo: demodata.New(d, time.Now, fm)}, nil
}

func (a *App) Close() error { return a.DB.Close() }

// Handler monta o roteador. Domínios novos entram aqui com o seu Register(mux, deps).
func (a *App) Handler() http.Handler {
	now := time.Now
	logins := ratelimit.NewLogin(now, ratelimit.ClientIPFrom(a.ClientIPHeader))
	au := auth.New(a.DB, now, logins)
	inv := invites.New(a.DB, now)
	st := students.New(a.DB, now, nil, au, inv, logins)
	ac := activity.New(a.DB, now, st)
	// students precisa de activity, que precisa de students: fecha o ciclo aqui.
	st.SetEvents(ac)
	pl := plans.New(a.DB, now, st, ac)
	ex := exercises.New(a.DB, kit.DataDir(context.Background(), a.DB))
	pl.SetLibrary(ex)
	fm := forms.New(a.DB, now, pl, ac)
	in := insights.New(a.DB, now, st)

	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/v1/auth/signup", au.Signup)
	mux.HandleFunc("POST /api/v1/auth/login", au.Login)
	mux.HandleFunc("GET /api/v1/me", au.Trainer(au.GetMe))
	mux.HandleFunc("PUT /api/v1/me", au.Trainer(au.PutMe))

	mux.HandleFunc("GET /api/v1/students", au.Trainer(st.ListStudents))
	mux.HandleFunc("POST /api/v1/students", au.Trainer(st.CreateStudent))
	mux.HandleFunc("GET /api/v1/students/{id}", au.Trainer(st.GetStudent))
	mux.HandleFunc("GET /api/v1/students/{id}/activity", au.Trainer(ac.Activity))
	mux.HandleFunc("PUT /api/v1/students/{id}/anamnese", au.Trainer(st.PutAnamnese))
	mux.HandleFunc("POST /api/v1/anamnese/import", au.Trainer(st.ImportAnamnese))

	mux.HandleFunc("POST /api/v1/student/login", st.StudentLogin)
	mux.HandleFunc("POST /api/v1/student/workout", au.Student(pl.StudentWorkout))
	mux.HandleFunc("GET /api/v1/student/me", au.Student(pl.StudentMe))
	mux.HandleFunc("GET /api/v1/student/exercicios-alternativas", au.Student(pl.StudentAlternatives))
	mux.HandleFunc("POST /api/v1/student/plans/{plan_id}/trocar", au.Student(pl.StudentSwap))
	mux.HandleFunc("GET /api/v1/student/export", au.Student(pl.StudentExport))
	mux.HandleFunc("GET /api/v1/student/anamnese", au.Student(fm.StudentAnamneseGet))
	mux.HandleFunc("POST /api/v1/student/anamnese", au.Student(fm.StudentAnamnesePost))

	mux.HandleFunc("GET /api/v1/students/{id}/plans", au.Trainer(pl.ListPlans))
	mux.HandleFunc("POST /api/v1/students/{id}/plans", au.Trainer(pl.CreatePlan))
	mux.HandleFunc("GET /api/v1/plans/{id}", au.Trainer(pl.GetPlan))
	mux.HandleFunc("PUT /api/v1/plans/{id}", au.Trainer(pl.PutPlan))
	mux.HandleFunc("DELETE /api/v1/plans/{id}", au.Trainer(pl.DeletePlan))
	mux.HandleFunc("PATCH /api/v1/plans/{id}/exercises", au.Trainer(pl.PatchPlanExercise))
	mux.HandleFunc("PATCH /api/v1/plans/{id}/exercises/{idx}", au.Trainer(pl.PatchPlanExercise))

	mux.HandleFunc("GET /api/v1/exercises", au.Trainer(ex.ListExercises))
	mux.HandleFunc("GET /api/v1/exercises/grupos", au.Trainer(ex.ListGrupos))
	mux.HandleFunc("POST /api/v1/exercises", au.Trainer(ex.CreateExercise))
	mux.HandleFunc("PATCH /api/v1/exercises/{id}", au.Trainer(ex.SaveVideo))
	mux.HandleFunc("POST /api/v1/exercises/{id}/video", au.Trainer(ex.SaveVideo))
	mux.HandleFunc("GET /media/exercicios/{arquivo}", ex.ServeVideo)
	mux.HandleFunc("POST /api/v1/student/exercises/{id}/pedir-video", au.Student(ex.PedirVideo))
	a.videos = ex
	pl.SetVideos(func(id int64, forStudent bool, names []string) map[string]plans.VideoInfo {
		src := ex.TrainerVideos(id, names)
		if forStudent {
			src = ex.PlanVideos(id, names)
		}
		out := make(map[string]plans.VideoInfo, len(src))
		for n, v := range src {
			out[n] = plans.VideoInfo{ExerciseID: v.ExerciseID, URL: v.URL, Thumb: v.Thumb, Requested: v.Requested}
		}
		return out
	})

	if a.DevRoutes {
		mux.HandleFunc("GET /api/v1/dev/outbox", au.OptionalTrainer(inv.Outbox))
		mux.HandleFunc("POST /api/v1/dev/seed/{studentId}", au.OptionalTrainer(ac.Seed))
	}

	mux.HandleFunc("GET /api/v1/students/{id}/insights", au.Trainer(in.StudentInsights))
	mux.HandleFunc("GET /api/v1/insights", au.Trainer(in.AllInsights))
	mux.HandleFunc("GET /api/v1/students/{id}/summary", au.Trainer(in.StudentSummary))
	mux.HandleFunc("GET /api/v1/crm", au.Trainer(in.CRM))
	mux.HandleFunc("POST /api/v1/students/{id}/insights/ai", au.Trainer(in.AiInsights))
	mux.HandleFunc("POST /api/v1/forms/import-link", au.Trainer(fm.FormsImportLink))
	mux.HandleFunc("GET /api/v1/forms/template", au.Trainer(fm.FormsTemplate))
	mux.HandleFunc("POST /api/v1/forms/template/default", au.Trainer(fm.FormsDefault))

	pr := progression.New(a.DB, time.Now, st)
	rp := reports.New(a.DB, time.Now, in)
	mux.HandleFunc("GET /api/v1/students/{id}/sugestoes-carga", au.Trainer(pr.Suggestions))
	mux.HandleFunc("GET /api/v1/relatorio-semanal", au.Trainer(rp.Weekly))

	a.registerDomains(mux, in, ex, pl) // domínios novos (domains.go)

	mux.HandleFunc("GET /api/v1/health", func(w http.ResponseWriter, r *http.Request) {
		httpx.WriteJSON(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		httpx.WriteJSON(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := a.DB.PingContext(r.Context()); err != nil {
			httpx.WriteJSON(w, 503, map[string]any{"ok": false, "error": "banco indisponível"})
			return
		}
		httpx.WriteJSON(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		httpx.WriteErr(w, 404, "rota não encontrada")
	})
	static := http.FileServer(http.Dir(a.root))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		p := path.Clean("/" + r.URL.Path)
		if p == "/server" || strings.HasPrefix(p, "/server/") || strings.HasPrefix(p, "/.git") || strings.HasPrefix(p, "/.env") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		static.ServeHTTP(w, r)
	})
	return httpx.Log(httpx.CORS(mux))
}
