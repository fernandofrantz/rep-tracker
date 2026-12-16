package app

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

func TestEnvioVideoExercicio(t *testing.T) {
	app, err := NewApp(filepath.Join(t.TempDir(), "teste.db"), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	handler := app.Handler()
	enviar := func(req *http.Request, token string, status int) *httptest.ResponseRecorder {
		t.Helper()
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != status {
			t.Fatalf("%s %s: esperava %d, recebi %d: %s", req.Method, req.URL, status, res.Code, res.Body)
		}
		return res
	}
	cadastrar := func(email string) string {
		t.Helper()
		req := httptest.NewRequest("POST", "/api/v1/auth/signup", strings.NewReader(fmt.Sprintf(`{"email":%q,"password":"123456"}`, email)))
		var conta struct{ Token string }
		if err := json.Unmarshal(enviar(req, "", 201).Body.Bytes(), &conta); err != nil {
			t.Fatal(err)
		}
		return conta.Token
	}
	token, outro := cadastrar("um@teste.com"), cadastrar("dois@teste.com")
	req := httptest.NewRequest("POST", "/api/v1/exercises", strings.NewReader(`{"name":"Remada especial","grupo":"Costas"}`))
	var privado struct{ ID int64 }
	if err := json.Unmarshal(enviar(req, token, 201).Body.Bytes(), &privado); err != nil {
		t.Fatal(err)
	}

	// Separa o multipart em três partes para testar o limite sem alocar 60 MB.
	upload := func(id int64, auth string, dados io.Reader, status int) string {
		t.Helper()
		var buf bytes.Buffer
		writer := multipart.NewWriter(&buf)
		if _, err := writer.CreateFormFile("video", "arquivo.mp4"); err != nil {
			t.Fatal(err)
		}
		inicio := buf.Len()
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		body := io.MultiReader(bytes.NewReader(buf.Bytes()[:inicio]), dados, bytes.NewReader(buf.Bytes()[inicio:]))
		req := httptest.NewRequest("POST", fmt.Sprintf("/api/v1/exercises/%d/video", id), body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		res := enviar(req, auth, status)
		var v struct {
			URL string `json:"video_url"`
		}
		if err := json.Unmarshal(res.Body.Bytes(), &v); err != nil {
			t.Fatal(err)
		}
		return v.URL
	}
	const mp4 = "\x00\x00\x00\x14ftypisom\x00\x00\x00\x00mp42"
	const mov = "\x00\x00\x00\x14ftypqt  \x00\x00\x00\x00qt  "
	upload(privado.ID, "", strings.NewReader(mp4), 401)
	upload(privado.ID, outro, strings.NewReader(mp4), 404)
	upload(privado.ID, token, strings.NewReader("isto não é um vídeo"), 400)
	upload(privado.ID, token, strings.NewReader("\x00\x00\x00\x10ftypavif\x00\x00\x00\x00"), 400)
	upload(privado.ID, token, io.MultiReader(strings.NewReader(mp4), io.LimitReader(zerosVideo{}, (60<<20)+1-int64(len(mp4)))), 413)
	verificar := func(url, ext, tipo, marca string) {
		t.Helper()
		if !regexp.MustCompile(`^/media/exercicios/[0-9a-f]{32}\.` + ext + `$`).MatchString(url) {
			t.Fatalf("URL inválida: %q", url)
		}
		req := httptest.NewRequest("GET", url, nil)
		req.Header.Set("Range", "bytes=8-11")
		res := enviar(req, "", 206)
		if res.Header().Get("Content-Type") != tipo || res.Header().Get("Content-Range") != "bytes 8-11/20" || res.Body.String() != marca {
			t.Fatalf("resposta parcial incorreta: %v %q", res.Header(), res.Body)
		}
	}
	url := upload(privado.ID, token, strings.NewReader(mp4), 200)
	verificar(url, "mp4", "video/mp4", "isom")
	enviar(httptest.NewRequest("GET", "/media/exercicios/invalido.mp4", nil), "", 404)
	var global int64
	if err := app.DB.QueryRow("SELECT id FROM exercises WHERE trainer_id IS NULL AND name = 'Leg press 45°'").Scan(&global); err != nil {
		t.Fatal(err)
	}
	movURL := upload(global, token, strings.NewReader(mov), 200)
	verificar(movURL, "mov", "video/quicktime", "qt  ")
	req = httptest.NewRequest("POST", "/api/v1/students", strings.NewReader(`{"name":"Ana","email":"ana@teste.com"}`))
	var aluno struct{ ID int64 }
	if err := json.Unmarshal(enviar(req, token, 201).Body.Bytes(), &aluno); err != nil {
		t.Fatal(err)
	}
	nomes := []string{"Remada especial", "Leg press 45°"}
	videos := app.videos.PlanVideos(aluno.ID, nomes)
	if videos[nomes[0]].URL != url || videos[nomes[1]].URL != movURL || videos[nomes[1]].Thumb != "" {
		t.Fatalf("vídeos do aluno: %v", videos)
	}
	if app.videos.TrainerVideos(0, nomes)[nomes[1]].URL != "/aluno/assets/leg-press-45-teste.mp4" {
		t.Fatal("vídeo global alterado")
	}
}

type zerosVideo struct{}

func (zerosVideo) Read(p []byte) (int, error) { clear(p); return len(p), nil }
