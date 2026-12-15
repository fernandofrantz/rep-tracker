package main

// Importa a anamnese pelo link público do Google Forms (FB_PUBLIC_LOAD_DATA_)
// e guarda como modelo de anamnese do treinador.

import (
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
)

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

func (a *App) ensureFormsTable() error {
	_, err := a.db.Exec(`CREATE TABLE IF NOT EXISTS form_templates (
			trainer_id INTEGER PRIMARY KEY REFERENCES trainers(id) ON DELETE CASCADE,
			template_json TEXT NOT NULL,
			updated_at TEXT NOT NULL)`)
	return err
}

func (a *App) saveTemplate(trainer int64, t *FormTemplate) error {
	if err := a.ensureFormsTable(); err != nil {
		return err
	}
	t.UpdatedAt = a.now().In(loc).Format(time.RFC3339)
	b, _ := json.Marshal(t)
	_, err := a.db.Exec(`INSERT INTO form_templates(trainer_id, template_json, updated_at) VALUES (?,?,?)
		ON CONFLICT(trainer_id) DO UPDATE SET template_json = excluded.template_json, updated_at = excluded.updated_at`, trainer, string(b), ts(a.now()))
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
	out, err := runOpencode(r.Context(), prompt, 60*time.Second)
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

func (a *App) formsImportLink(w http.ResponseWriter, r *http.Request) {
	var in struct {
		URL string `json:"url"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	u, ok := validFormURL(in.URL)
	if !ok {
		writeErr(w, 400, "envie um link público do Google Forms (https://docs.google.com/forms/... ou forms.gle)")
		return
	}
	req, _ := http.NewRequestWithContext(r.Context(), "GET", u, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (rep-tracker)")
	req.Header.Set("Accept-Language", "pt-BR,pt;q=0.9")
	resp, err := formsClient.Do(req)
	if err != nil {
		writeErr(w, 502, "não consegui abrir o formulário: "+err.Error())
		return
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 5<<20))
	if resp.StatusCode != 200 {
		writeErr(w, 502, fmt.Sprintf("o Google Forms respondeu %d (o formulário é público?)", resp.StatusCode))
		return
	}
	t, perr := parseFormHTML(string(b))
	source := "parser"
	if perr != nil {
		t, err = aiParseForm(r, string(b))
		if err != nil {
			writeErr(w, 422, "não consegui ler as perguntas ("+perr.Error()+"; IA: "+err.Error()+")")
			return
		}
		source = "ia"
	}
	t.URL, t.Source = u, source
	if err := a.saveTemplate(trainerID(r), t); err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, t)
}

func (a *App) formsTemplate(w http.ResponseWriter, r *http.Request) {
	if err := a.ensureFormsTable(); err != nil {
		internal(w, err)
		return
	}
	var raw string
	err := a.db.QueryRow("SELECT template_json FROM form_templates WHERE trainer_id = ?", trainerID(r)).Scan(&raw)
	if err != nil {
		writeErr(w, 404, "nenhum modelo de anamnese configurado")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	io.WriteString(w, raw)
}

func defaultTemplate() (*FormTemplate, error) {
	t, err := parseFormData(defaultFormData)
	if err != nil {
		return nil, err
	}
	t.URL, t.Source = defaultFormURL, "modelo"
	return t, nil
}

func (a *App) formsDefault(w http.ResponseWriter, r *http.Request) {
	t, err := defaultTemplate()
	if err != nil {
		internal(w, err)
		return
	}
	if err := a.saveTemplate(trainerID(r), t); err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, t)
}
