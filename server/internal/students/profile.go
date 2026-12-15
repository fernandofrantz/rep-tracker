package students

// StudentProfile é o perfil básico do aluno, usado pela área do aluno e pela anamnese.
type StudentProfile struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Email     string `json:"email"`
	Phone     string `json:"phone"`
	Goal      string `json:"goal"`
	Birthdate string `json:"birthdate"`
	CreatedAt string `json:"created_at"`
}
