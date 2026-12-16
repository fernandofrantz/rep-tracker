package exercises

import (
	"testing"
)

func TestMatchGroupNomesCurtos(t *testing.T) {
	raw := map[string]string{
		"puxada frente": "Costas", "puxada atrás da nuca": "Costas", "remada baixa": "Costas",
		"supino reto com barra": "Peito", "supino reto com halteres": "Peito", "supino inclinado com halteres": "Peito",
		"rosca direta com barra": "Bíceps", "rosca martelo": "Bíceps",
		"tríceps pulley": "Tríceps", "tríceps corda": "Tríceps",
		"leg press 45°": "Pernas", "agachamento livre": "Pernas",
		"elevação lateral": "Ombros", "elevação pélvica": "Glúteos", "elevação de pernas": "Abdômen",
	}
	groups := map[string]string{}
	for k, v := range raw {
		groups[flat(k)] = v
	}
	for _, c := range []struct{ name, group string }{
		{"Remada baixa", "Costas"},
		{"Puxada frontal", "Costas"},
		{"Supino reto", "Peito"},
		{"Rosca direta", "Bíceps"},
		{"Tríceps na polia", "Tríceps"},
		{"Leg press", "Pernas"},
		{"Elevação", ""},
		{"Exercício inventado", ""},
	} {
		if g := matchGroup(flat(c.name), groups); g != c.group {
			t.Errorf("%s: grupo %q, queria %q", c.name, g, c.group)
		}
	}
}
