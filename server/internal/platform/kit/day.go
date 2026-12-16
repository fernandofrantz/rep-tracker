package kit

import (
	"encoding/json"
	"regexp"
	"strconv"
	"strings"
)

var prescription = regexp.MustCompile(`^(.*?)\s+(\d+)\s*[x×]\s*(\S.*)$`)

func DecodeDay[T any](data []byte, name *string, exercises *[]T, fromLine func(string, int, string) T) error {
	var day struct {
		Name        string
		Exercises   json.RawMessage
		Text, Texto string
	}
	if err := json.Unmarshal(data, &day); err != nil {
		return err
	}
	*name = day.Name
	out := []T{}
	add := func(text string) error {
		for _, line := range strings.Split(text, "\n") {
			line = strings.TrimSpace(line)
			if line == "" {
				continue
			}
			if m := prescription.FindStringSubmatch(line); m != nil {
				sets, err := strconv.Atoi(m[2])
				if err != nil {
					return err
				}
				out = append(out, fromLine(strings.TrimSpace(m[1]), sets, m[3]))
			} else {
				out = append(out, fromLine(line, 0, ""))
			}
		}
		return nil
	}
	raw := day.Exercises
	if len(raw) == 0 || string(raw) == "null" {
		if strings.TrimSpace(day.Text) == "" {
			day.Text = day.Texto
		}
		if err := add(day.Text); err != nil {
			return err
		}
	} else {
		items := []json.RawMessage{raw}
		if raw[0] == '[' {
			if err := json.Unmarshal(raw, &items); err != nil {
				return err
			}
		}
		for _, item := range items {
			if item[0] == '"' {
				var lines string
				if err := json.Unmarshal(item, &lines); err != nil {
					return err
				}
				if err := add(lines); err != nil {
					return err
				}
			} else {
				var e T
				if err := json.Unmarshal(item, &e); err != nil {
					return err
				}
				out = append(out, e)
			}
		}
	}
	*exercises = out
	return nil
}
