package bodymetrics

import (
	"context"
	"net/http"
	"time"

	"rep-tracker/server/internal/platform/kit"
)

// Deps do domínio: só interfaces e um relógio.
type Deps struct {
	DB       kit.DB
	Auth     kit.Auth
	Notifier kit.Notifier
	Activity kit.ActivityRecorder
	Anamnese AnamneseSource
	Now      func() time.Time
}

// Service é a regra de negócio, sem HTTP.
type Service struct {
	deps  Deps
	store store
}

// New migra e monta o serviço.
func New(ctx context.Context, deps Deps) (*Service, error) {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	if err := Migrate(ctx, deps.DB); err != nil {
		return nil, err
	}
	return &Service{deps: deps, store: store{db: deps.DB}}, nil
}

// Register monta o serviço e pendura as rotas.
func Register(ctx context.Context, mux *http.ServeMux, deps Deps) (*Service, error) {
	s, err := New(ctx, deps)
	if err != nil {
		return nil, err
	}
	s.Routes(mux)
	return s, nil
}

// History devolve as pesagens (mais nova primeiro) com IMC e variação.
func (s *Service) History(ctx context.Context, studentID int64) ([]Entry, Basics, error) {
	entries, err := s.store.all(ctx, studentID)
	if err != nil {
		return nil, Basics{}, err
	}
	aw, ah := s.fromAnamnese(ctx, studentID)
	withDerived(entries, ah)
	b := basics(entries, aw, ah)
	for i, j := 0, len(entries)-1; i < j; i, j = i+1, j-1 {
		entries[i], entries[j] = entries[j], entries[i]
	}
	return entries, b, nil
}

func (s *Service) fromAnamnese(ctx context.Context, studentID int64) (*float64, *float64) {
	if s.deps.Anamnese == nil {
		return nil, nil
	}
	ans, err := s.deps.Anamnese.Answers(ctx, studentID)
	if err != nil {
		return nil, nil
	}
	return FromAnamnese(ans)
}

// basics: pesagem mais recente ganha da anamnese; altura é a última informada.
func basics(chrono []Entry, aw, ah *float64) Basics {
	b := Basics{WeightKg: aw, HeightCm: ah}
	if aw != nil {
		b.WeightSource = "anamnese"
	}
	if ah != nil {
		b.HeightSource = "anamnese"
	}
	for _, e := range chrono {
		w := e.WeightKg
		b.WeightKg, b.WeightSource = &w, "pesagem"
		at := e.At
		b.MeasuredAt = &at
		if e.HeightCm != nil {
			b.HeightCm, b.HeightSource = e.HeightCm, "pesagem"
		}
	}
	if b.WeightKg != nil && b.HeightCm != nil {
		v := BMI(*b.WeightKg, *b.HeightCm)
		b.BMI = &v
	}
	return b
}

// Log grava a pesagem, registra o evento e avisa o treinador.
func (s *Service) Log(ctx context.Context, st kit.Student, in Input) (Entry, error) {
	if err := in.Validate(); err != nil {
		return Entry{}, err
	}
	now := s.deps.Now()
	if _, err := s.store.insert(ctx, st.ID, in, now); err != nil {
		return Entry{}, err
	}
	hist, _, err := s.History(ctx, st.ID)
	if err != nil {
		return Entry{}, err
	}
	e := hist[0]
	detail := map[string]any{"weight_kg": e.WeightKg, "variacao_kg": e.DeltaKg, "imc": e.BMI}
	if err := s.deps.Activity.Record(ctx, st.ID, "body_metrics", now, detail); err != nil {
		return Entry{}, err
	}
	err = s.deps.Notifier.Notify(ctx, kit.Notification{
		TrainerID: st.TrainerID, StudentID: st.ID, Kind: "peso",
		Title: WeighInMessage(st.FirstName(), e.WeightKg, e.DeltaKg), Body: in.Nota,
		Priority: kit.PriorityNormal, Data: detail,
	})
	return e, err
}
