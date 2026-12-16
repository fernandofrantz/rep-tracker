package notify

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"rep-tracker/server/internal/platform/kit"
	"rep-tracker/server/internal/platform/kit/kittest"
)

func TestCaixaELeitura(t *testing.T) {
	db := kittest.DB(t)
	mux := http.NewServeMux()
	s, err := Register(context.Background(), mux, Deps{DB: db, Auth: kittest.Auth{DB: db}, DataDir: t.TempDir(), Pusher: NopPusher{}})
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	ch, cancelar := s.hub.subscribe(1)
	defer cancelar()
	if err := s.Notify(ctx, kit.Notification{TrainerID: 1, StudentID: 10, Kind: "peso", Title: "Marina se pesou: 68,4 kg (−0,6 kg)"}); err != nil {
		t.Fatal(err)
	}
	select {
	case n := <-ch:
		if n.Alvo == nil || n.Alvo.Hash != "#/aluno/10/corpo" {
			t.Fatalf("destino incorreto no SSE: %+v", n.Alvo)
		}
	default:
		t.Fatal("notificação não publicada")
	}
	s.Notify(ctx, kit.Notification{TrainerID: 2, Kind: "x", Title: "de outro treinador"})
	cases := []struct {
		method, path, tok string
		code              int
		want              string
	}{
		{"GET", "/api/v1/notificacoes", "t1", 200, `"nao_lidas":1`},
		{"GET", "/api/v1/notificacoes", "t1", 200, "Marina se pesou"},
		{"GET", "/api/v1/notificacoes", "t1", 200, `"hash":"#/aluno/10/corpo"`},
		{"POST", "/api/v1/notificacoes/2/lida", "t1", 404, "não encontrada"},
		{"POST", "/api/v1/notificacoes/1/lida", "t1", 200, `"nao_lidas":0`},
		{"GET", "/api/v1/push/vapid-public-key", "", 200, `"key":"B`},
		{"GET", "/api/v1/notificacoes", "", 401, "login"},
		{"POST", "/api/v1/push/subscribe", "t1", 400, "inválida"},
	}
	for _, c := range cases {
		req := httptest.NewRequest(c.method, c.path, strings.NewReader(`{"endpoint":"http://x"}`))
		req.Header.Set("Authorization", "Bearer "+c.tok)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != c.code || !strings.Contains(rec.Body.String(), c.want) {
			t.Errorf("%s %s = %d %s", c.method, c.path, rec.Code, rec.Body.String())
		}
	}
}

// O navegador decifra o que mandamos: refaz o lado do user agent (RFC 8291).
func TestWebPushCifraDecifra(t *testing.T) {
	ua, _ := ecdh.P256().GenerateKey(rand.Reader)
	authSecret := make([]byte, 16)
	rand.Read(authSecret)
	var sub Subscription
	sub.Endpoint = "https://push.exemplo.com/x"
	sub.Keys.P256dh, sub.Keys.Auth = enc(ua.PublicKey().Bytes()), enc(authSecret)
	if err := sub.validate(); err != nil {
		t.Fatal(err)
	}
	body, err := encrypt(sub, []byte(`{"title":"oi"}`))
	if err != nil {
		t.Fatal(err)
	}
	salt, rs, idlen := body[:16], binary.BigEndian.Uint32(body[16:20]), int(body[20])
	asPub := body[21 : 21+idlen]
	if rs != 4096 || idlen != 65 {
		t.Fatalf("cabeçalho rs=%d idlen=%d", rs, idlen)
	}
	peer, _ := ecdh.P256().NewPublicKey(asPub)
	shared, _ := ua.ECDH(peer)
	ikm, _ := hkdf.Key(sha256.New, shared, authSecret, "WebPush: info\x00"+string(ua.PublicKey().Bytes())+string(asPub), 32)
	prk, _ := hkdf.Extract(sha256.New, ikm, salt)
	cek, _ := hkdf.Expand(sha256.New, prk, "Content-Encoding: aes128gcm\x00", 16)
	nonce, _ := hkdf.Expand(sha256.New, prk, "Content-Encoding: nonce\x00", 12)
	blk, _ := aes.NewCipher(cek)
	gcm, _ := cipher.NewGCM(blk)
	plain, err := gcm.Open(nil, nonce, body[21+idlen:], nil)
	if err != nil || string(plain) != `{"title":"oi"}`+"\x02" {
		t.Fatalf("decifrar: %q %v", plain, err)
	}
	k, err := LoadOrCreateVAPID(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	w := &WebPusher{Keys: k, Contact: "mailto:a@b.c", Now: kittest.NewClock().Now}
	if jwt, err := w.vapidJWT("https://push.exemplo.com"); err != nil || strings.Count(jwt, ".") != 2 {
		t.Fatalf("jwt: %q %v", jwt, err)
	}
}
