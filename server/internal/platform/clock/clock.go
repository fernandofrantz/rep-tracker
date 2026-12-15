// Package clock concentra o fuso de exibição (São Paulo) e o formato de datas do banco.
package clock

import "time"

// Horário de exibição: o produto é brasileiro; os dias do heatmap seguem São Paulo.
var Loc = func() *time.Location {
	l, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		return time.FixedZone("BRT", -3*3600)
	}
	return l
}()

// Tudo é gravado em UTC, RFC3339 com nanos fixos para ordenar como texto.
const tsLayout = "2006-01-02T15:04:05.000000000Z"

func TS(t time.Time) string { return t.UTC().Format(tsLayout) }

func ParseTS(s string) time.Time {
	t, err := time.Parse(tsLayout, s)
	if err != nil {
		t, _ = time.Parse(time.RFC3339Nano, s)
	}
	return t
}

// Formato de saída da API: RFC3339 no fuso de São Paulo.
func OutTS(s string) string { return ParseTS(s).In(Loc).Format(time.RFC3339) }
