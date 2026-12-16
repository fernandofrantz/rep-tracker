// Package navigation descreve destinos da visão do personal.
package navigation

import "strconv"

type Alvo struct {
	Tipo       string `json:"tipo,omitempty"`
	StudentID  int64  `json:"student_id,omitempty"`
	Aba        string `json:"aba,omitempty"`
	EntidadeID int64  `json:"entidade_id,omitempty"`
	Foco       string `json:"foco,omitempty"`
	Hash       string `json:"hash,omitempty"`
}

// Aluno monta o destino com os nomes de aba e foco definidos pelo servidor.
func Aluno(tipo string, id int64, aba, foco string) *Alvo {
	if id <= 0 {
		return &Alvo{Tipo: tipo, Hash: "#/"}
	}
	h := "#/aluno/" + strconv.FormatInt(id, 10)
	if aba != "" {
		h += "/" + aba
	}
	if foco != "" {
		h += "?foco=" + foco
	}
	return &Alvo{Tipo: tipo, StudentID: id, Aba: aba, Foco: foco, Hash: h}
}
