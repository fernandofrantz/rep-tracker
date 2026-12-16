# Servidor da visão do personal (Go)

Backend da visão do treinador (personal) do rep-tracker. Go puro (`net/http` com rotas do Go 1.22+), Postgres via `pgx/v5` (produção) e SQLite sem CGO (`modernc.org/sqlite`, dev e testes), senhas com bcrypt e tokens Bearer aleatórios.

## Como rodar

```bash
cd server && go run ./cmd/server
# ou: go build -o bin/rep-server ./cmd/server && ./bin/rep-server
```

- Sobe em http://localhost:8787 e serve a raiz do repo como site estático (ex.: http://localhost:8787/personal/).
- Banco padrão: SQLite em `server/data/rep.db` (fora do git). Para começar do zero, apague `server/data/`.
- Postgres: `REP_DB_DRIVER=postgres REP_DATABASE_URL='postgres://rep:rep@localhost:5433/rep?sslmode=disable' ./bin/rep-server -seed-demo`. Migrações em `server/migrations/` rodam sozinhas ao subir (ou só elas com `-migrate-only`). Detalhes em docs/arquitetura-backend.md.
- Testes contra Postgres: `REP_TEST_DATABASE_URL='postgres://rep:rep@localhost:5433/rep_test?sslmode=disable' go test ./...`
- Flags: `-addr :8787`, `-db-driver sqlite|postgres`, `-database-url`, `-db data/rep.db`, `-db-max-conns 10`, `-root ..`, `-seed-demo`, `-migrate-only`, `-dev-routes`. Também por env: `REP_ADDR`, `REP_DB_DRIVER`, `REP_DATABASE_URL`, `REP_DB`, `REP_DB_MAX_CONNS`, `REP_ROOT`, `REP_SEED_DEMO`, `REP_MIGRATE_ONLY`, `REP_LOG_LEVEL`, `REP_DEV_ROUTES`.
- Rotas de dev: `GET /dev/outbox` e `POST /dev/seed/{studentId}` só são registradas com `REP_DEV_ROUTES=1` (ou `-dev-routes`); por padrão respondem 404, porque expõem e-mails e códigos de convite. Não ligue em produção.
- Login (treinador e aluno): 10 erros do mesmo IP para o mesmo e-mail, ou 30 erros do mesmo IP somando e-mails, em 10 min → 429 com `Retry-After` (segundos). A contagem é em memória, por processo. Atrás de proxy local (cloudflared), passe `REP_CLIENT_IP_HEADER=CF-Connecting-IP` (ou `-client-ip-header`): o header só vale para conexões de 127.0.0.1. Sem ele, todo mundo chega como 127.0.0.1 e o limite por IP fica desligado (só o por e-mail vale).
- Saúde: `/healthz` e `/readyz`. Arquitetura: docs/arquitetura-backend.md.
- Testes: `cd server && go test ./...`
- Demonstração da API inteira com curl (servidor rodando): `./demo.sh`
- App do aluno: http://localhost:8787/aluno/ (entra com e-mail + código de convite)

Em segundo plano, com log:

```bash
cd server && mkdir -p data && nohup ./bin/rep-server > data/server.log 2>&1 &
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
| `GET /students/{id}/activity?days=365` | Heatmap estilo GitHub `{days:[{date,count}], events:[{at,kind,detail?}]}` (`detail` só em treinos registrados com detalhe). `count` = entradas + treinos do dia (fuso de São Paulo) |
| `PUT /students/{id}/anamnese` `{answers}` | Grava anamnese manual (`source: "manual"`) |
| `POST /anamnese/import` `{csv}` | Importa CSV do Google Forms. Cabeçalho = perguntas; casa cada linha com um aluno pela coluna de e-mail (cabeçalho com "mail") ou pelo nome. `{imported, unmatched, matched}`. Aceita também `Content-Type: text/csv` com o CSV cru, e separador `;` |
| `POST /student/login` `{email, invite_code}` | Lado do aluno (sem token de treinador): registra uma entrada e devolve `{student:{id,name}, token}` |
| `GET /students/{id}/plans` / `POST /students/{id}/plans` | Fichas de treino do aluno. Corpo: `{title, notes, days:[{name, exercises:[{name, sets, reps, load, rest_s, notes}]}], active}`. Criar ou ativar uma ficha desativa as outras (uma ativa por aluno). `reps` e `load` aceitam número ou texto ("8-12", "40 kg") e voltam como texto |
| `GET /plans/{id}` / `PUT /plans/{id}` / `DELETE /plans/{id}` | Lê, altera (só os campos enviados) ou apaga uma ficha |
| `GET /student/me` | Token do aluno: `{student, trainer:{name,cref}, active_plan, activity:{days,events}, stats:{workouts_total, workouts_last_7d}}` |
| `GET /student/exercicios-alternativas?nome=Supino%20reto` | Lista nomes do mesmo grupo na biblioteca global e na do personal. Para nomes abreviados com duas ou mais palavras, todas as variantes precisam indicar o mesmo grupo. Sem grupo identificado, retorna `[]` e o aluno pode pedir a troca. |
| `POST /student/plans/{plan_id}/trocar` | Token do aluno e ficha ativa. Envie `day` e `index` a partir de zero, com `to` (nome da alternativa) ou `request: true` (apenas pedido). Aceita `reason` opcional e `exercise` para conferir o nome original. A troca atualiza apenas a cópia do aluno, mantém séries, reps, carga e descanso e limpa a observação do item. |
| `POST /student/workout` | Token do aluno: registra treino. Corpo opcional `{plan_day, exercises_done:[{name, sets_done, reps, load}]}`; o detalhe aparece como `detail` no evento |
| `GET /student/anamnese` | Token do aluno: `{template, answers, done, source, answered_at, prefill}`. O `template` é o modelo do treinador (`/forms/template`) ou, sem modelo, o padrão embutido (11 seções, 49 perguntas) |
| `POST /student/anamnese` `{answers:[{question,answer}]}` | Aluno envia a anamnese. Valida as obrigatórias (400 com `missing`), ignora perguntas que não estão no modelo e grava como o `PUT /students/{id}/anamnese` (`source: "aluno"`). Evento `anamnese` com `detail {source:"aluno", answered}` |
| `GET /student/export` | Token do aluno: baixa todo o histórico dele em JSON (`rep-tracker-export/v1`: perfil, anamnese, fichas, eventos). Portabilidade: o histórico é do aluno |
| `GET /dev/outbox` | Só com `REP_DEV_ROUTES=1`. E-mails falsos enviados (com token: só os do treinador) |
| `POST /dev/seed/{studentId}?days=90` | Só com `REP_DEV_ROUTES=1`. Gera ~90 dias de entradas e treinos falsos para o heatmap |
| `GET /health` | `{ok:true}` |

A troca (`exercise_swap`) e o pedido (`swap_request`) geram um evento no histórico e acrescentam uma linha a `workout_sessions.nota` se houver sessão aberta. A transação preserva `exercises_json` para os exercícios realizados. Ao encerrar a sessão, a nota final é acrescentada às anteriores. O personal recebe a notificação após a confirmação da transação.

O histórico (eventos e anamnese) fica ligado ao aluno, não ao treinador: o treinador é servido, o histórico é do indivíduo.
