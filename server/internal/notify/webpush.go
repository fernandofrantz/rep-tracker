package notify

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Subscription é o JSON de PushSubscription.toJSON() do navegador.
type Subscription struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
}

func (s Subscription) validate() error {
	u, err := url.Parse(s.Endpoint)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return errInvalidSub
	}
	if k, err := b64(s.Keys.P256dh); err != nil || len(k) != 65 {
		return errInvalidSub
	}
	if a, err := b64(s.Keys.Auth); err != nil || len(a) != 16 {
		return errInvalidSub
	}
	return nil
}

// Pusher entrega um payload a uma inscrição. Devolve o status HTTP do serviço de push.
type Pusher interface {
	Send(ctx context.Context, sub Subscription, payload []byte, urgency string) (int, error)
}

// VAPIDKeys em base64url sem padding: Private = escalar d (32 bytes),
// Public = ponto P-256 não comprimido (65 bytes).
type VAPIDKeys struct {
	Private string `json:"private"`
	Public  string `json:"public"`
}

// LoadOrCreateVAPID lê dir/vapid.json ou gera um par novo (0600) na primeira subida.
func LoadOrCreateVAPID(dir string) (VAPIDKeys, error) {
	p := filepath.Join(dir, "vapid.json")
	if b, err := os.ReadFile(p); err == nil {
		var k VAPIDKeys
		if err := json.Unmarshal(b, &k); err != nil {
			return k, fmt.Errorf("vapid.json inválido: %w", err)
		}
		if _, err := k.signingKey(); err != nil {
			return k, err
		}
		return k, nil
	} else if !errors.Is(err, os.ErrNotExist) {
		return VAPIDKeys{}, err
	}
	priv, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return VAPIDKeys{}, err
	}
	k := VAPIDKeys{Private: enc(priv.Bytes()), Public: enc(priv.PublicKey().Bytes())}
	b, _ := json.MarshalIndent(k, "", "  ")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return k, err
	}
	return k, os.WriteFile(p, b, 0o600)
}

func (k VAPIDKeys) signingKey() (*ecdsa.PrivateKey, error) {
	d, err := b64(k.Private)
	if err != nil || len(d) != 32 {
		return nil, errors.New("chave VAPID privada inválida")
	}
	pub, err := b64(k.Public)
	if err != nil || len(pub) != 65 {
		return nil, errors.New("chave VAPID pública inválida")
	}
	return &ecdsa.PrivateKey{
		PublicKey: ecdsa.PublicKey{Curve: elliptic.P256(), X: new(big.Int).SetBytes(pub[1:33]), Y: new(big.Int).SetBytes(pub[33:])},
		D:         new(big.Int).SetBytes(d),
	}, nil
}

// WebPusher implementa Web Push (RFC 8030) com payload cifrado em aes128gcm
// (RFC 8291) e autenticação VAPID (RFC 8292), só com a stdlib.
type WebPusher struct {
	Keys    VAPIDKeys
	Contact string
	Client  *http.Client
	Now     func() time.Time
}

func (w *WebPusher) Send(ctx context.Context, sub Subscription, payload []byte, urgency string) (int, error) {
	body, err := encrypt(sub, payload)
	if err != nil {
		return 0, err
	}
	u, err := url.Parse(sub.Endpoint)
	if err != nil {
		return 0, err
	}
	jwt, err := w.vapidJWT(u.Scheme + "://" + u.Host)
	if err != nil {
		return 0, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, sub.Endpoint, bytes.NewReader(body))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Encoding", "aes128gcm")
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("TTL", "86400")
	req.Header.Set("Urgency", urgency)
	req.Header.Set("Authorization", "vapid t="+jwt+", k="+w.Keys.Public)
	res, err := w.Client.Do(req)
	if err != nil {
		return 0, err
	}
	res.Body.Close()
	return res.StatusCode, nil
}

func (w *WebPusher) vapidJWT(aud string) (string, error) {
	key, err := w.Keys.signingKey()
	if err != nil {
		return "", err
	}
	h := enc([]byte(`{"typ":"JWT","alg":"ES256"}`))
	claims, _ := json.Marshal(map[string]any{"aud": aud, "exp": w.Now().Add(12 * time.Hour).Unix(), "sub": w.Contact})
	signing := h + "." + enc(claims)
	digest := sha256.Sum256([]byte(signing))
	r, s, err := ecdsa.Sign(rand.Reader, key, digest[:])
	if err != nil {
		return "", err
	}
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	s.FillBytes(sig[32:])
	return signing + "." + enc(sig), nil
}

// encrypt monta o corpo aes128gcm: salt(16) | rs(4) | idlen(1) | chave pública efêmera(65) | cifra.
func encrypt(sub Subscription, payload []byte) ([]byte, error) {
	uaPub, err := b64(sub.Keys.P256dh)
	if err != nil {
		return nil, err
	}
	authSecret, err := b64(sub.Keys.Auth)
	if err != nil {
		return nil, err
	}
	peer, err := ecdh.P256().NewPublicKey(uaPub)
	if err != nil {
		return nil, err
	}
	eph, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	shared, err := eph.ECDH(peer)
	if err != nil {
		return nil, err
	}
	asPub := eph.PublicKey().Bytes()
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}
	keyInfo := "WebPush: info\x00" + string(uaPub) + string(asPub)
	ikm, err := hkdf.Key(sha256.New, shared, authSecret, keyInfo, 32)
	if err != nil {
		return nil, err
	}
	prk, err := hkdf.Extract(sha256.New, ikm, salt)
	if err != nil {
		return nil, err
	}
	cek, err := hkdf.Expand(sha256.New, prk, "Content-Encoding: aes128gcm\x00", 16)
	if err != nil {
		return nil, err
	}
	nonce, err := hkdf.Expand(sha256.New, prk, "Content-Encoding: nonce\x00", 12)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(cek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	plain := append(append([]byte{}, payload...), 0x02) // delimitador do último registro
	header := make([]byte, 0, 16+4+1+65)
	header = append(header, salt...)
	header = binary.BigEndian.AppendUint32(header, 4096)
	header = append(header, byte(len(asPub)))
	header = append(header, asPub...)
	return gcm.Seal(header, nonce, plain, nil), nil
}

func enc(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// b64 aceita base64url com ou sem padding (navegadores variam).
func b64(s string) ([]byte, error) {
	return base64.RawURLEncoding.DecodeString(strings.TrimRight(s, "="))
}
