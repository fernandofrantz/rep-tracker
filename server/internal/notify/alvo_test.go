package notify

import "testing"

func TestAlvoNotificacao(t *testing.T) {
	sid := int64(12)
	for _, tc := range []struct {
		tipo  string
		aluno *int64
		dados map[string]any
		hash  string
	}{
		{"video_request", &sid, map[string]any{"exercise_id": float64(47), "exercise": "Outro"}, "#/biblioteca/47"},
		{"video_request", &sid, map[string]any{"exercise_id": nil, "exercise": "Flexão A/B?"}, "#/biblioteca/Flex%C3%A3o%20A%2FB%3F"},
		{"video_request", nil, nil, "#/biblioteca"},
		{"checkin", &sid, nil, "#/aluno/12/checkins"},
		{"peso", &sid, nil, "#/aluno/12/corpo"},
		{"outro", &sid, nil, "#/aluno/12"},
		{"outro", nil, nil, "#/"},
	} {
		t.Run(tc.hash, func(t *testing.T) {
			n := Notification{Kind: tc.tipo, StudentID: tc.aluno, Data: tc.dados}
			alvo := n.destino()
			if alvo.Tipo != tc.tipo || alvo.Hash != tc.hash {
				t.Fatalf("alvo inesperado: %+v", alvo)
			}
		})
	}
}

func TestPushPayloadAlvo(t *testing.T) {
	n := Notification{Kind: "video_request", Data: map[string]any{"exercise_id": 47}}
	n.Alvo = n.destino()
	if url := pushPayload(n)["url"]; url != "/personal/#/biblioteca/47" {
		t.Fatalf("URL inesperada: %v", url)
	}
}
