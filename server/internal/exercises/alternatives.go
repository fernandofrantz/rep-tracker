package exercises

import (
	"context"
	"strings"

	"rep-tracker/server/internal/platform/kit"
)

func (s *Service) Alternatives(ctx context.Context, db kit.DB, tid int64, name string) ([]string, error) {
	rows, err := db.QueryContext(ctx, `SELECT name, grupo FROM exercises WHERE trainer_id IS NULL OR trainer_id = ?
		ORDER BY trainer_id IS NULL, lower(name), id`, tid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	groups := map[string]string{}
	var names []string
	for rows.Next() {
		var n, g string
		if err := rows.Scan(&n, &g); err != nil {
			return nil, err
		}
		k := flat(n)
		if _, seen := groups[k]; !seen {
			groups[k] = g
			names = append(names, n)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	key := flat(name)
	group := matchGroup(key, groups)
	out := []string{}
	for _, n := range names {
		if k := flat(n); group != "" && k != key && groups[k] == group {
			out = append(out, n)
		}
	}
	return out, nil
}

// matchGroup acha o grupo muscular do exercício da ficha. Fichas antigas usam
// nomes curtos ("Puxada frontal", "Supino reto") que não batem exatamente com a
// biblioteca: nesse caso vale o nome da biblioteca que começa igual, ou, se não
// houver, os nomes que começam com as mesmas palavras. Só decide quando todos os
// candidatos são do mesmo grupo.
func matchGroup(key string, groups map[string]string) string {
	if g := groups[key]; g != "" {
		return g
	}
	words := strings.Fields(key)
	if len(words) == 0 {
		return ""
	}
	pick := func(match func(k string) bool) (string, bool) {
		g := ""
		found := false
		for k, kg := range groups {
			if !match(k) {
				continue
			}
			if found && g != kg {
				return "", true
			}
			g, found = kg, true
		}
		return g, found
	}
	if g, found := pick(func(k string) bool { return strings.HasPrefix(k, key+" ") }); found {
		return g
	}
	for n := len(words); n >= 1; n-- {
		prefix := strings.Join(words[:n], " ")
		g, found := pick(func(k string) bool {
			kw := strings.Fields(k)
			return len(kw) >= n && strings.Join(kw[:n], " ") == prefix
		})
		if found {
			return g
		}
	}
	return ""
}
