package kit

import (
	"errors"
	"strings"
)

// CheckSchedule valida a rotina semanal de uma ficha ou modelo: frequência
// (0 = não informada, senão 2 a 6 treinos por semana) e o rótulo da divisão
// (A/B/C, Push/Pull/Legs...). Devolve a divisão sem espaços nas pontas.
// A mensagem do erro vai direto pro usuário.
func CheckSchedule(freq int, split string) (string, error) {
	if freq != 0 && (freq < 2 || freq > 6) {
		return "", errors.New("treinos por semana: de 2 a 6")
	}
	split = strings.TrimSpace(split)
	if len([]rune(split)) > 30 {
		return "", errors.New("divisão com no máximo 30 caracteres")
	}
	return split, nil
}
