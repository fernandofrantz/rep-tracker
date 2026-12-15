package kit

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"
)

// WriteJSON responde JSON sem escapar HTML (acentos e "→" saem legíveis).
func WriteJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}

// WriteErr responde {"error": msg}, o formato de erro de toda a API.
func WriteErr(w http.ResponseWriter, code int, msg string) {
	WriteJSON(w, code, map[string]string{"error": msg})
}

// Internal loga o erro real e devolve 500 genérico.
func Internal(w http.ResponseWriter, err error) {
	log.Printf("erro interno: %v", err)
	WriteErr(w, http.StatusInternalServerError, "erro interno")
}

// ReadJSON decodifica o corpo (até 64 KiB). Corpo vazio vira o valor zero.
// Responde 400 e devolve false se o JSON for inválido.
func ReadJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	if err := dec.Decode(v); err != nil && !errors.Is(err, io.EOF) {
		WriteErr(w, http.StatusBadRequest, "JSON inválido no corpo da requisição")
		return false
	}
	return true
}

// PathID lê um id numérico positivo da rota ({name}).
func PathID(r *http.Request, name string) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue(name), 10, 64)
	return id, err == nil && id > 0
}

// QueryInt lê um inteiro opcional da query, limitado a [lo, hi].
func QueryInt(r *http.Request, name string, def, lo, hi int) int {
	n, err := strconv.Atoi(r.URL.Query().Get(name))
	if err != nil {
		return def
	}
	return max(lo, min(n, hi))
}
