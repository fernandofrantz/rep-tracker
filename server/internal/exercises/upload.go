package exercises

import (
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"rep-tracker/server/internal/platform/httpx"
)

const maxVideo = 60 << 20

var videoName = regexp.MustCompile(`^[a-f0-9]{32}\.(mp4|mov)$`)

// O tipo enviado pelo navegador e a extensão original não são confiáveis.
// DetectContentType nem sempre reconhece QuickTime ou MP4 com marca isom.
func videoExtension(header []byte, size int64) string {
	if len(header) < 16 || string(header[4:8]) != "ftyp" {
		return ""
	}
	box := binary.BigEndian.Uint32(header)
	if box < 16 || box%4 != 0 || int64(box) > size {
		return ""
	}
	marca := string(header[8:12])
	if marca == "qt  " {
		return ".mov"
	}
	if http.DetectContentType(header) == "video/mp4" {
		return ".mp4"
	}
	switch marca {
	case "isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ":
		return ".mp4"
	}
	return ""
}

func (s *Service) uploadVideo(w http.ResponseWriter, r *http.Request) (string, bool) {
	// Reserva espaço para os cabeçalhos do multipart e limita o uso de memória.
	r.Body = http.MaxBytesReader(w, r.Body, maxVideo+(1<<20))
	err := r.ParseMultipartForm(2 << 20)
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) || errors.Is(err, multipart.ErrMessageTooLarge) {
		httpx.WriteErr(w, 413, "O vídeo deve ter até 60 MB.")
		return "", false
	}
	if err != nil {
		httpx.WriteErr(w, 400, "Envie um vídeo em formato multipart/form-data.")
		return "", false
	}
	defer r.MultipartForm.RemoveAll()
	file, info, err := r.FormFile("video")
	if err != nil {
		httpx.WriteErr(w, 400, "Escolha um arquivo no campo video.")
		return "", false
	}
	defer file.Close()
	if info.Size > maxVideo {
		httpx.WriteErr(w, 413, "O vídeo deve ter até 60 MB.")
		return "", false
	}
	var header [512]byte
	n, err := file.ReadAt(header[:], 0)
	if err != nil && err != io.EOF {
		httpx.Internal(w, err)
		return "", false
	}
	ext := videoExtension(header[:n], info.Size)
	if ext == "" {
		httpx.WriteErr(w, 400, "Escolha um vídeo MP4 ou MOV.")
		return "", false
	}
	if err := os.MkdirAll(s.videoDir, 0700); err != nil {
		httpx.Internal(w, err)
		return "", false
	}
	var key [16]byte
	rand.Read(key[:])
	name := hex.EncodeToString(key[:]) + ext
	path := filepath.Join(s.videoDir, name)
	dst, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		httpx.Internal(w, err)
		return "", false
	}
	_, err = io.Copy(dst, file)
	if closeErr := dst.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(path)
		httpx.Internal(w, err)
		return "", false
	}
	return "/media/exercicios/" + name, true
}

// ServeVideo atende inclusive requisições parciais do player do aluno.
func (s *Service) ServeVideo(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("arquivo")
	if !videoName.MatchString(name) {
		http.NotFound(w, r)
		return
	}
	file, err := os.Open(filepath.Join(s.videoDir, name))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	typ := "video/mp4"
	if strings.HasSuffix(name, ".mov") {
		typ = "video/quicktime"
	}
	w.Header().Set("Content-Type", typ)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, name, info.ModTime(), file)
}
