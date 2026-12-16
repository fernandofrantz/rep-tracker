// Vídeos de "como fazer" nos itens da ficha: preenchidos na leitura, nunca gravados em days_json.
package plans

import "strings"

// VideoInfo é o que o app do aluno precisa para o botão "Ver vídeo".
type VideoInfo struct {
	ExerciseID int64
	URL        string
	Thumb      string
	Requested  bool
}

// VideoLookup resolve, por nome de exercício, o vídeo visto por um aluno (forStudent) ou por um treinador.
type VideoLookup func(id int64, forStudent bool, names []string) map[string]VideoInfo

// SetVideos liga a resolução de vídeos (chamado pela composição em app).
func (s *Service) SetVideos(fn VideoLookup) { s.videos = fn }

func names(days []PlanDay) []string {
	var out []string
	for _, d := range days {
		for _, e := range d.Exercises {
			out = append(out, e.Name)
		}
	}
	return out
}

func keyOf(n string) string { return strings.ToLower(strings.TrimSpace(n)) }

func apply(days []PlanDay, m map[string]VideoInfo) {
	idx := map[string]VideoInfo{}
	for n, v := range m {
		idx[keyOf(n)] = v
	}
	for di := range days {
		for ei := range days[di].Exercises {
			e := &days[di].Exercises[ei]
			v, ok := idx[keyOf(e.Name)]
			if !ok {
				continue
			}
			if v.ExerciseID > 0 {
				id := v.ExerciseID
				e.ExerciseID = &id
			}
			if e.VideoURL == "" {
				e.VideoURL, e.VideoThumb = v.URL, v.Thumb
			}
			e.VideoRequested = v.Requested
		}
	}
}

// withVideos devolve o plano com exercise_id/video_url/video_thumb/video_requested nos itens.
func (s *Service) withVideos(p *Plan, forStudent bool) *Plan {
	if p == nil || s.videos == nil {
		return p
	}
	id := p.StudentID
	if !forStudent {
		_ = s.db.QueryRow("SELECT trainer_id FROM students WHERE id = ?", p.StudentID).Scan(&id)
	}
	c := *p
	c.Days = make([]PlanDay, len(p.Days))
	for i, d := range p.Days {
		c.Days[i] = d
		c.Days[i].Exercises = append([]Exercise{}, d.Exercises...) // dia vazio sai [] e não null
	}
	apply(c.Days, s.videos(id, forStudent, names(c.Days)))
	return &c
}

func (s *Service) withVideosList(ps []Plan) []Plan {
	out := make([]Plan, len(ps))
	for i := range ps {
		out[i] = *s.withVideos(&ps[i], false)
	}
	return out
}

// stripVideos tira dos itens o que é só de leitura, antes de gravar days_json.
func stripVideos(days []PlanDay) {
	for di := range days {
		for ei := range days[di].Exercises {
			e := &days[di].Exercises[ei]
			e.ExerciseID, e.VideoURL, e.VideoThumb, e.VideoRequested = nil, "", "", false
		}
	}
}
