# Usuários e papéis

## Tipos de cadastro (por enquanto, dois)

### 1. Pessoa física (atleta / aluno)
- Qualquer pessoa que treina e quer se acompanhar.
- Usa o app sozinha **ou** vinculada a um coach.
- Registra: treinos, frequência na academia, alimentação, peso, medidas, evolução.

### 2. Coach / personal trainer
- Profissional que cria treinos (e, futuramente, planos alimentares) e envia para seus alunos.
- Acompanha a execução: o que o aluno fez, cargas, frequência, evolução.

## Vínculo

- Uma pessoa física **pode se vincular** a um coach (convite por link/código ou busca — a definir).
- Um coach tem **N alunos**. Hipótese inicial: um aluno tem **no máximo 1 coach ativo** por vez.
- O vínculo pode ser desfeito por qualquer um dos dois; o histórico do aluno continua sendo do aluno.
- O coach vê os dados do aluno enquanto o vínculo existe (permissões finas: a definir).

## Fluxos principais

| Fluxo | Pessoa física | Coach |
|---|---|---|
| Cadastro | Escolhe "Treino por conta própria" ou "Tenho um personal" | Escolhe "Sou personal trainer" |
| Treino do dia | Cria o próprio ou recebe do coach | Monta e atribui a 1 ou vários alunos |
| Execução | Registra manual ou pela câmera | Vê o registro, comenta |
| Evolução | Gráficos próprios | Painel por aluno e visão geral da carteira |
| Nutrição | Foto do prato / registro manual | (futuro) plano alimentar, ver o que o aluno comeu |

## Modelo de dados (rascunho)

```
User { id, nome, email, papel: 'pessoa' | 'coach', criadoEm }
CoachLink { coachId, alunoId, status: 'convidado' | 'ativo' | 'encerrado', desde }
Program { id, autorId, nome, semanas, dias: [Workout] }          // criado pelo coach ou pela pessoa
Workout { id, nome, exercicios: [{ exercicio, series, reps, carga, descanso }] }
Assignment { programId, alunoId, inicio }
Session { id, userId, data, inicio, fim, duracao, origem: 'manual' | 'camera' | 'video', sets: [Set] }
Set { exercicio, carga, reps, validas, descanso, emendada, velocidade, detalhes: [Rep] }
Meal { id, userId, data, foto?, itens: [{ alimento, gramas, kcal, prot, carb, gord }], origem: 'manual' | 'foto' }
BodyLog { userId, data, peso, medidas?, foto? }
```

O protótipo atual já grava `Session`/`Set` nesse formato em JSON local (ver `../prototipo/estado-atual.md`).

## Em aberto

- Coach paga e oferece o app ao aluno, ou o aluno paga separado?
- Nutricionista como terceiro papel? (mencionado só como possibilidade futura)
- Academias (B2B) como cliente? Não discutido ainda.
