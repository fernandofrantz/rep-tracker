# Servidor da visão do personal (Go)

Backend da visão do treinador (personal) do rep-tracker. Go puro (`net/http` com rotas do Go 1.22+), SQLite sem CGO (`modernc.org/sqlite`), senhas com bcrypt e tokens Bearer aleatórios.

## Como rodar

```bash
cd server && go run .
```

- Sobe em http://localhost:8787 e serve a raiz do repo como site estático (ex.: http://localhost:8787/personal/).
- Banco em `server/data/rep.db` (fora do git). Para começar do zero, apague `server/data/`.
- Flags: `-addr :8787`, `-db data/rep.db`, `-root ..`.
- Testes: `cd server && go test ./...`

Em segundo plano, com log:

```bash
cd server && mkdir -p data && nohup go run . > data/server.log 2>&1 &
```

## API (`/api/v1`)

Erros sempre como `{"error": "mensagem em pt-BR"}`. CORS liberado. Rotas do treinador exigem `Authorization: Bearer <token>` e só enxergam os alunos daquele treinador.

| Método e rota | O que faz |
|---|---|
| `POST /auth/signup` `{email,password}` | Cria conta (sem verificar e-mail). 201 `{token, trainer}` |
| `POST /auth/login` `{email,password}` | `{token, trainer}` |
| `GET /me` / `PUT /me` `{name,cref?,phone?}` | Perfil do treinador `{id,email,name,cref,phone,created_at}` |
| `GET /students` | Lista de alunos com `last_seen_at`, `total_logins`, `logins_last_7d`, `has_anamnese`, `invite_code` |
| `POST /students` `{name,email,phone?,goal?,birthdate?}` | Cria aluno e "envia" convite (log no stdout + tabela outbox). 201 |
| `GET /students/{id}` | `{student, anamnese: {answers:[{question,answer}], source, imported_at} \| null}` |
| `GET /students/{id}/activity?days=365` | Heatmap estilo GitHub `{days:[{date,count}], events:[{at,kind}]}`. `count` = entradas + treinos do dia (fuso de São Paulo) |
| `PUT /students/{id}/anamnese` `{answers}` | Grava anamnese manual (`source: "manual"`) |
| `POST /anamnese/import` `{csv}` | Importa CSV do Google Forms. Cabeçalho = perguntas; casa cada linha com um aluno pela coluna de e-mail (cabeçalho com "mail") ou pelo nome. `{imported, unmatched, matched}`. Aceita também `Content-Type: text/csv` com o CSV cru, e separador `;` |
| `POST /student/login` `{email, invite_code}` | Lado do aluno (sem token de treinador): registra uma entrada e devolve `{student:{id,name}, token}` |
| `POST /student/workout` | Extra: com o token do aluno, registra um treino |
| `GET /dev/outbox` | E-mails falsos enviados (com token: só os do treinador) |
| `POST /dev/seed/{studentId}?days=90` | Gera ~90 dias de entradas e treinos falsos para o heatmap |
| `GET /health` | `{ok:true}` |

O histórico (eventos e anamnese) fica ligado ao aluno, não ao treinador: o treinador é servido, o histórico é do indivíduo.
