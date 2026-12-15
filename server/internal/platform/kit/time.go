package kit

import "time"

// TSLayout é o formato gravado no banco (UTC, nanos fixos, ordena como texto).
// É o mesmo do resto do servidor, então os domínios dividem a tabela events.
const TSLayout = "2006-01-02T15:04:05.000000000Z"

// TS formata um instante para gravar.
func TS(t time.Time) string { return t.UTC().Format(TSLayout) }

// ParseTS lê um instante gravado (aceita RFC3339 como plano B).
func ParseTS(s string) (time.Time, error) {
	t, err := time.Parse(TSLayout, s)
	if err != nil {
		return time.Parse(time.RFC3339Nano, s)
	}
	return t, nil
}

// Loc é o fuso de exibição. O Brasil não tem horário de verão desde 2019,
// então um fuso fixo evita depender do tzdata do container.
func Loc() *time.Location { return time.FixedZone("America/Sao_Paulo", -3*3600) }

// Out formata para a API: RFC3339 no fuso de São Paulo.
func Out(t time.Time) string { return t.In(Loc()).Format(time.RFC3339) }
