package notify

import (
	"fmt"
	"net/url"
	"strconv"
	"strings"

	"rep-tracker/server/internal/platform/navigation"
)

func (n Notification) destino() *navigation.Alvo {
	var sid int64
	if n.StudentID != nil {
		sid = *n.StudentID
	}
	switch n.Kind {
	case "video_request":
		a := &navigation.Alvo{Tipo: n.Kind, StudentID: sid, Hash: "#/biblioteca"}
		// O JSON gravado pode trazer o identificador como número ou texto.
		id, err := strconv.ParseInt(fmt.Sprint(n.Data["exercise_id"]), 10, 64)
		nome, _ := n.Data["exercise"].(string)
		if err == nil && id > 0 {
			a.EntidadeID = id
			a.Hash += "/" + strconv.FormatInt(id, 10)
		} else if nome = strings.TrimSpace(nome); nome != "" {
			a.Hash += "/" + url.PathEscape(nome)
		}
		return a
	case "checkin":
		return navigation.Aluno(n.Kind, sid, "checkins", "")
	case "peso":
		return navigation.Aluno(n.Kind, sid, "corpo", "")
	default:
		return navigation.Aluno(n.Kind, sid, "", "")
	}
}
