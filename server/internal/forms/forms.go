// Package forms importa a anamnese pelo link do Google Forms, guarda o modelo do treinador e atende a anamnese do aluno.
package forms

import (
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"rep-tracker/server/internal/auth"
	"rep-tracker/server/internal/plans"
	"rep-tracker/server/internal/platform/ai"
	"rep-tracker/server/internal/platform/clock"
	"rep-tracker/server/internal/platform/httpx"
	"rep-tracker/server/internal/students"
)

// Profiles devolve o perfil do aluno (para a tela de anamnese do aluno).
type Profiles interface {
	StudentProfile(id int64) (*plans.StudentProfile, map[string]any, error)
}

// Events grava eventos.
type Events interface {
	AddEventDetail(studentID int64, kind string, at time.Time, detail map[string]any) error
}

type Service struct {
	db       *sql.DB
	now      func() time.Time
	profiles Profiles
	events   Events
}

func New(db *sql.DB, now func() time.Time, p Profiles, e Events) *Service {
	return &Service{db: db, now: now, profiles: p, events: e}
}

// Importa a anamnese pelo link público do Google Forms (FB_PUBLIC_LOAD_DATA_)
// e guarda como modelo de anamnese do treinador.

//go:embed forms_default.json
var defaultFormData []byte

const defaultFormURL = "https://docs.google.com/forms/d/e/1FAIpQLScchjMOEcJNCrPLZHrp7GSYxv-_qYVEtMBCdHqYufE5ddlecw/viewform"

type FormQuestion struct {
	Question string   `json:"question"`
	Type     string   `json:"type"`
	Options  []string `json:"options"`
	Required bool     `json:"required"`
}

type FormSection struct {
	Title     string         `json:"title"`
	Questions []FormQuestion `json:"questions"`
}

type FormTemplate struct {
	Title     string        `json:"title"`
	URL       string        `json:"url"`
	Source    string        `json:"source"`
	UpdatedAt string        `json:"updated_at,omitempty"`
	Sections  []FormSection `json:"sections"`
}

var formTypes = map[int]string{0: "texto curto", 1: "parágrafo", 2: "múltipla escolha", 3: "lista suspensa", 4: "caixas de seleção", 5: "escala linear", 7: "grade", 9: "data", 10: "hora", 13: "upload de arquivo", 18: "classificação"}

var fbRe = regexp.MustCompile(`(?s)FB_PUBLIC_LOAD_DATA_\s*=\s*(.*?);\s*<\/script>`)

// parseFormData lê o JSON do FB_PUBLIC_LOAD_DATA_. Tipo 8 = seção; tipo 6 =
// bloco de texto (vira a primeira seção se o formulário começar com ele).
func parseFormData(raw []byte) (*FormTemplate, error) {
	var d []any
	if err := json.Unmarshal(raw, &d); err != nil {
		return nil, fmt.Errorf("JSON do formulário inválido: %w", err)
	}
	if len(d) < 2 {
		return nil, errors.New("formulário sem conteúdo")
	}
	info, _ := d[1].([]any)
	if len(info) < 2 {
		return nil, errors.New("formulário sem perguntas")
	}
	items, _ := info[1].([]any)
	t := &FormTemplate{}
	if len(d) > 3 {
		t.Title, _ = d[3].(string)
	}
	if t.Title == "" && len(info) > 8 {
		t.Title, _ = info[8].(string)
	}
	cur := -1
	for _, it := range items {
		arr, _ := it.([]any)
		if len(arr) < 4 {
			continue
		}
		title, _ := arr[1].(string)
		typf, _ := arr[3].(float64)
		typ := int(typf)
		switch typ {
		case 8:
			t.Sections = append(t.Sections, FormSection{Title: title, Questions: []FormQuestion{}})
			cur = len(t.Sections) - 1
			continue
		case 6:
			if cur < 0 {
				t.Sections = append(t.Sections, FormSection{Title: title, Questions: []FormQuestion{}})
				cur = 0
			}
			continue
		case 11, 12:
			continue // imagem, vídeo
		}
		if cur < 0 {
			t.Sections = append(t.Sections, FormSection{Title: "Geral", Questions: []FormQuestion{}})
			cur = 0
		}
		q := FormQuestion{Question: strings.TrimSpace(title), Type: formTypes[typ], Options: []string{}}
		if q.Type == "" {
			q.Type = fmt.Sprintf("tipo %d", typ)
		}
		if len(arr) > 4 {
			if ans, ok := arr[4].([]any); ok && len(ans) > 0 {
				if a0, ok := ans[0].([]any); ok {
					if len(a0) > 1 {
						if opts, ok := a0[1].([]any); ok {
							for _, o := range opts {
								if oa, ok := o.([]any); ok && len(oa) > 0 {
									if s, ok := oa[0].(string); ok && s != "" {
										q.Options = append(q.Options, s)
									}
								}
							}
						}
					}
					if len(a0) > 2 {
						if v, ok := a0[2].(float64); ok && v == 1 {
							q.Required = true
						}
					}
				}
			}
		}
		t.Sections[cur].Questions = append(t.Sections[cur].Questions, q)
	}
	n := 0
	for _, s := range t.Sections {
		n += len(s.Questions)
	}
	if n == 0 {
		return nil, errors.New("nenhuma pergunta encontrada")
	}
	return t, nil
}

func parseFormHTML(body string) (*FormTemplate, error) {
	m := fbRe.FindStringSubmatch(body)
	if m == nil {
		return nil, errors.New("não achei os dados do formulário na página")
	}
	return parseFormData([]byte(m[1]))
}

func validFormURL(raw string) (string, bool) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" {
		return "", false
	}
	if u.Host == "forms.gle" || (u.Host == "docs.google.com" && strings.HasPrefix(u.Path, "/forms/")) {
		return u.String(), true
	}
	return "", false
}

func (s *Service) EnsureTable() error {
	_, err := s.db.Exec(`CREATE TABLE IF NOT EXISTS form_templates (
			trainer_id INTEGER PRIMARY KEY REFERENCES trainers(id) ON DELETE CASCADE,
			template_json TEXT NOT NULL,
			updated_at TEXT NOT NULL)`)
	return err
}

func (s *Service) SaveTemplate(trainer int64, t *FormTemplate) error {
	if err := s.EnsureTable(); err != nil {
		return err
	}
	t.UpdatedAt = s.now().In(clock.Loc).Format(time.RFC3339)
	b, _ := json.Marshal(t)
	_, err := s.db.Exec(`INSERT INTO form_templates(trainer_id, template_json, updated_at) VALUES (?,?,?)
		ON CONFLICT(trainer_id) DO UPDATE SET template_json = excluded.template_json, updated_at = excluded.updated_at`, trainer, string(b), clock.TS(s.now()))
	return err
}

var tagRe = regexp.MustCompile(`(?s)<script.*?<\/script>|<style.*?</style>|<[^>]+>`)

// aiParseForm: plano B quando o parser falha; pede ao DeepSeek para montar o JSON.
func aiParseForm(r *http.Request, body string) (*FormTemplate, error) {
	text := html.UnescapeString(tagRe.ReplaceAllString(body, " "))
	text = strings.Join(strings.Fields(text), " ")
	if len(text) > 12000 {
		text = text[:12000]
	}
	prompt := `Extraia as perguntas deste formulário e responda SOMENTE com JSON no formato {"title":"","sections":[{"title":"","questions":[{"question":"","type":"texto curto|parágrafo|múltipla escolha|caixas de seleção|data","options":[],"required":false}]}]}. Não use ferramentas. Texto do formulário:\n` + text
	out, err := ai.Run(r.Context(), prompt, 60*time.Second)
	if err != nil {
		return nil, err
	}
	i, j := strings.Index(out, "{"), strings.LastIndex(out, "}")
	if i < 0 || j <= i {
		return nil, errors.New("a IA não devolveu JSON")
	}
	var t FormTemplate
	if err := json.Unmarshal([]byte(out[i:j+1]), &t); err != nil || len(t.Sections) == 0 {
		return nil, errors.New("a IA devolveu um JSON inválido")
	}
	for si := range t.Sections {
		for qi := range t.Sections[si].Questions {
			if t.Sections[si].Questions[qi].Options == nil {
				t.Sections[si].Questions[qi].Options = []string{}
			}
		}
	}
	return &t, nil
}

var formsClient = &http.Client{Timeout: 20 * time.Second}

func (s *Service) FormsImportLink(w http.ResponseWriter, r *http.Request) {
	var in struct {
		URL string `json:"url"`
	}
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	u, ok := validFormURL(in.URL)
	if !ok {
		httpx.WriteErr(w, 400, "envie um link público do Google Forms (https://docs.google.com/forms/... ou forms.gle)")
		return
	}
	req, _ := http.NewRequestWithContext(r.Context(), "GET", u, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (rep-tracker)")
	req.Header.Set("Accept-Language", "pt-BR,pt;q=0.9")
	resp, err := formsClient.Do(req)
	if err != nil {
		httpx.WriteErr(w, 502, "não consegui abrir o formulário: "+err.Error())
		return
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 5<<20))
	if resp.StatusCode != 200 {
		httpx.WriteErr(w, 502, fmt.Sprintf("o Google Forms respondeu %d (o formulário é público?)", resp.StatusCode))
		return
	}
	t, perr := parseFormHTML(string(b))
	source := "parser"
	if perr != nil {
		t, err = aiParseForm(r, string(b))
		if err != nil {
			httpx.WriteErr(w, 422, "não consegui ler as perguntas ("+perr.Error()+"; IA: "+err.Error()+")")
			return
		}
		source = "ia"
	}
	t.URL, t.Source = u, source
	if err := s.SaveTemplate(auth.TrainerID(r), t); err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, t)
}

func (s *Service) FormsTemplate(w http.ResponseWriter, r *http.Request) {
	if err := s.EnsureTable(); err != nil {
		httpx.Internal(w, err)
		return
	}
	var raw string
	err := s.db.QueryRow("SELECT template_json FROM form_templates WHERE trainer_id = ?", auth.TrainerID(r)).Scan(&raw)
	if err != nil {
		httpx.WriteErr(w, 404, "nenhum modelo de anamnese configurado")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	io.WriteString(w, raw)
}

func DefaultTemplate() (*FormTemplate, error) {
	t, err := parseFormData(defaultFormData)
	if err != nil {
		return nil, err
	}
	t.URL, t.Source = defaultFormURL, "modelo"
	return t, nil
}

func (s *Service) FormsDefault(w http.ResponseWriter, r *http.Request) {
	t, err := DefaultTemplate()
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	if err := s.SaveTemplate(auth.TrainerID(r), t); err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, t)
}

// Anamnese preenchida pelo próprio aluno, por seções, no app do aluno.
// Guarda no mesmo lugar do PUT /students/{id}/anamnese, então o treinador vê igual.

// templateForStudent: modelo do treinador do aluno; sem modelo, o padrão embutido.
func (s *Service) templateForStudent(studentID int64) (*FormTemplate, error) {
	if err := s.EnsureTable(); err != nil {
		return nil, err
	}
	var raw string
	err := s.db.QueryRow(`SELECT ft.template_json FROM form_templates ft
		JOIN students s ON s.trainer_id = ft.trainer_id WHERE s.id = ?`, studentID).Scan(&raw)
	if err == nil {
		var t FormTemplate
		if json.Unmarshal([]byte(raw), &t) == nil && len(t.Sections) > 0 {
			return &t, nil
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	return DefaultTemplate()
}

func (s *Service) StudentAnamneseGet(w http.ResponseWriter, r *http.Request) {
	id := auth.StudentID(r)
	t, err := s.templateForStudent(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	prof, _, err := s.profiles.StudentProfile(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	out := map[string]any{"template": t, "answers": []students.Answer{}, "done": false, "source": nil, "answered_at": nil,
		"prefill": map[string]string{"name": prof.Name, "birthdate": prof.Birthdate, "phone": prof.Phone, "email": prof.Email}}
	var raw, src, at string
	err = s.db.QueryRow("SELECT answers_json, source, imported_at FROM anamneses WHERE student_id = ?", id).Scan(&raw, &src, &at)
	if err == nil {
		var ans []students.Answer
		_ = json.Unmarshal([]byte(raw), &ans)
		out["answers"], out["done"], out["source"], out["answered_at"] = ans, true, src, clock.OutTS(at)
	} else if !errors.Is(err, sql.ErrNoRows) {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 200, out)
}

func (s *Service) StudentAnamnesePost(w http.ResponseWriter, r *http.Request) {
	id := auth.StudentID(r)
	var in struct {
		Answers []students.Answer `json:"answers"`
	}
	if !httpx.ReadJSON(w, r, &in) {
		return
	}
	t, err := s.templateForStudent(id)
	if err != nil {
		httpx.Internal(w, err)
		return
	}
	byQ := map[string]string{}
	for _, an := range in.Answers {
		if q := strings.TrimSpace(an.Question); q != "" {
			byQ[q] = strings.TrimSpace(an.Answer)
		}
	}
	// Guarda na ordem do modelo (só perguntas conhecidas); cobra as obrigatórias.
	clean, missing := []students.Answer{}, []string{}
	for _, sec := range t.Sections {
		for _, q := range sec.Questions {
			q.Question = strings.TrimSpace(q.Question)
			ans, has := byQ[q.Question]
			if q.Required && ans == "" {
				missing = append(missing, q.Question)
			}
			if has {
				clean = append(clean, students.Answer{Question: q.Question, Answer: ans})
			}
		}
	}
	if len(missing) > 0 {
		httpx.WriteJSON(w, 400, map[string]any{"error": "faltam respostas obrigatórias: " + strings.Join(missing, "; "), "missing": missing})
		return
	}
	if len(clean) == 0 {
		httpx.WriteErr(w, 400, "envie as respostas da anamnese")
		return
	}
	raw, _ := json.Marshal(clean)
	now := s.now()
	if _, err := s.db.Exec(`INSERT INTO anamneses(student_id, answers_json, source, imported_at) VALUES (?,?,?,?)
		ON CONFLICT(student_id) DO UPDATE SET answers_json = excluded.answers_json, source = excluded.source, imported_at = excluded.imported_at`,
		id, string(raw), "aluno", clock.TS(now)); err != nil {
		httpx.Internal(w, err)
		return
	}
	if err := s.events.AddEventDetail(id, "anamnese", now, map[string]any{"source": "aluno", "answered": len(clean)}); err != nil {
		httpx.Internal(w, err)
		return
	}
	httpx.WriteJSON(w, 201, map[string]any{"ok": true, "answered": len(clean), "source": "aluno", "answered_at": now.In(clock.Loc).Format("2006-01-02T15:04:05-07:00")})
}
