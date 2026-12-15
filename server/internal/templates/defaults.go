package templates

type preset struct {
	Title, Notes, Split string
	Frequency           int
	Days                []Day
}

func ex(name string, sets int, reps string, rest int) Exercise {
	return Exercise{Name: name, Sets: sets, Reps: reps, RestS: rest}
}

// defaults são os modelos que todo treinador recebe na primeira vez.
// Os nomes são os da biblioteca de exercícios (internal/exercises).
func defaults() []preset {
	return []preset{
		{
			Title: "Iniciante full body 3x", Frequency: 3, Split: "Full body",
			Notes: "3 dias por semana, com um dia de descanso entre eles. Cargas leves, foco na execução.",
			Days: []Day{
				{Name: "Full body A", Exercises: []Exercise{
					ex("Agachamento livre", 3, "10-12", 60), ex("Supino reto com halteres", 3, "10-12", 60),
					ex("Puxada frente", 3, "10-12", 60), ex("Desenvolvimento com halteres", 2, "12", 60), ex("Prancha", 3, "30s", 45),
				}},
				{Name: "Full body B", Exercises: []Exercise{
					ex("Leg press 45°", 3, "12", 60), ex("Remada baixa", 3, "10-12", 60),
					ex("Flexão de braço", 3, "8-12", 60), ex("Stiff", 2, "12", 60), ex("Abdominal supra", 3, "15", 45),
				}},
				{Name: "Full body C", Exercises: []Exercise{
					ex("Afundo", 3, "10", 60), ex("Supino inclinado com halteres", 3, "10-12", 60),
					ex("Remada unilateral com halter", 3, "10-12", 60), ex("Elevação lateral", 2, "12-15", 45), ex("Dead bug", 3, "10", 45),
				}},
			},
		},
		{
			Title: "Hipertrofia ABC", Frequency: 3, Split: "ABC",
			Notes: "Três treinos que se repetem na semana (ex.: seg/qua/sex, A-B-C). Carga que chegue perto da falha nas últimas séries.",
			Days: []Day{
				{Name: "A — Peito e tríceps", Exercises: []Exercise{
					ex("Supino reto com barra", 4, "8-10", 90), ex("Supino inclinado com halteres", 3, "10-12", 90),
					ex("Crucifixo reto", 3, "12", 60), ex("Tríceps pulley", 3, "10-12", 60), ex("Tríceps testa", 3, "10-12", 60),
				}},
				{Name: "B — Costas e bíceps", Exercises: []Exercise{
					ex("Puxada frente", 4, "8-10", 90), ex("Remada curvada com barra", 4, "8-10", 90),
					ex("Remada baixa", 3, "10-12", 60), ex("Rosca direta com barra", 3, "10-12", 60), ex("Rosca martelo", 3, "10-12", 60),
				}},
				{Name: "C — Pernas e ombros", Exercises: []Exercise{
					ex("Agachamento livre", 4, "8-10", 120), ex("Leg press 45°", 3, "10-12", 90), ex("Cadeira flexora", 3, "12", 60),
					ex("Desenvolvimento com halteres", 3, "10", 90), ex("Elevação lateral", 3, "12-15", 45), ex("Panturrilha em pé", 4, "15", 45),
				}},
			},
		},
		{
			Title: "Superior/Inferior 4x", Frequency: 4, Split: "Upper/Lower",
			Notes: "4 dias por semana, alternando superior e inferior (ex.: seg/ter/qui/sex).",
			Days: []Day{
				{Name: "Superior A", Exercises: []Exercise{
					ex("Supino reto com barra", 4, "6-8", 120), ex("Remada curvada com barra", 4, "6-8", 120),
					ex("Desenvolvimento com halteres", 3, "8-10", 90), ex("Rosca alternada com halteres", 3, "10-12", 60), ex("Tríceps corda", 3, "10-12", 60),
				}},
				{Name: "Inferior A", Exercises: []Exercise{
					ex("Agachamento livre", 4, "6-8", 120), ex("Stiff", 3, "8-10", 90), ex("Cadeira extensora", 3, "12", 60),
					ex("Panturrilha em pé", 4, "15", 45), ex("Prancha", 3, "40s", 45),
				}},
				{Name: "Superior B", Exercises: []Exercise{
					ex("Supino inclinado com halteres", 4, "8-10", 90), ex("Puxada frente", 4, "8-10", 90),
					ex("Elevação lateral", 3, "12-15", 45), ex("Rosca direta com barra", 3, "10", 60), ex("Tríceps testa", 3, "10", 60),
				}},
				{Name: "Inferior B", Exercises: []Exercise{
					ex("Leg press 45°", 4, "10-12", 90), ex("Elevação pélvica", 4, "10", 90), ex("Cadeira flexora", 3, "12", 60),
					ex("Afundo", 3, "10", 60), ex("Abdominal infra", 3, "15", 45),
				}},
			},
		},
		{
			Title: "Cardio + core", Frequency: 2, Split: "Livre",
			Notes: "Bom como complemento ou para quem está começando a criar o hábito. Mantenha o ritmo em que dá para conversar.",
			Days: []Day{
				{Name: "Cardio + core A", Exercises: []Exercise{
					{Name: "Esteira", Sets: 1, Reps: "25 min", Notes: "Ritmo moderado"},
					ex("Prancha", 3, "30-40s", 45), ex("Prancha lateral", 3, "20-30s", 45), ex("Dead bug", 3, "10", 45),
				}},
				{Name: "Cardio + core B", Exercises: []Exercise{
					{Name: "Bike intervalada", Sets: 8, Reps: "30s forte / 60s leve", Notes: "Aquecer 5 min antes"},
					ex("Abdominal supra", 3, "15", 45), ex("Elevação de pernas", 3, "12", 45), ex("Abdominal na polia", 3, "12", 45),
				}},
			},
		},
	}
}
