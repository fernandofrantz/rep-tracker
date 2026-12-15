# Arquitetura do backend (server/)

O servidor Go da visão do personal foi dividido por domínio. O objetivo é um código limpo, com dependências em um sentido só, que possa virar microsserviços no Kubernetes sem reescrever as regras.

## Layout

    server/
      cmd/server/main.go        # lê config, monta o app, sobe o HTTP e faz shutdown gracioso
      internal/
        app/                    # raiz de composição: abre o banco, cria serviços e liga rotas
        platform/
          config/               # flags + env (REP_ADDR, REP_DB_DRIVER, REP_DATABASE_URL, REP_DB, REP_ROOT, ...)
          db/                   # abre Postgres (pgx) ou SQLite e roda as migrações versionadas
          db/dbtest/            # banco isolado por teste (schema Postgres próprio ou SQLite temporário)
      migrations/               # SQL versionado (embed): postgres/NNNN_*.sql e sqlite/NNNN_*.sql
          httpx/                # JSON, erros pt-BR, CORS, log de requisições (slog)
          clock/                # fuso de São Paulo e formato de datas
          ai/                   # chamada ao DeepSeek via OpenCode local
        auth/                   # contas do treinador, tokens, middlewares (treinador, aluno, opcional)
        invites/                # e-mails falsos de convite (outbox)
        students/               # alunos, convite, login do aluno, anamnese
        activity/               # eventos e heatmap
        plans/                  # fichas e área do aluno (me, treino, export)
        exercises/              # biblioteca de exercícios
        forms/                  # modelo de anamnese por link do Forms e anamnese do aluno
        insights/               # insights, resumo, CRM, resumo por IA
        demodata/               # banco de demonstração (-seed-demo)
        kit/                    # base dos domínios novos (outro worker): contratos Auth, DB, Notifier
        notify/, bodymetrics/, checkin/ ...   # domínios novos, autocontidos, com Register

## Dependências

~~~mermaid
graph TD
  main[cmd/server] --> app
  app --> auth
  app --> students
  app --> activity
  app --> plans
  app --> exercises
  app --> forms
  app --> insights
  app --> invites
  app --> demodata
  students --> auth
  students -. interface Events .-> activity
  activity -. interface Owner .-> students
  plans --> activity
  plans --> students
  plans --> auth
  forms --> plans
  forms --> students
  forms --> ai[platform/ai]
  insights --> students
  insights --> ai
  demodata --> forms
  demodata --> students
  invites --> auth
  auth --> platform[platform/clock e httpx]
  novos[notify, bodymetrics, checkin] --> kit
~~~

Regras:
- main → app → domínios → auth/platform. Nenhum domínio importa app.
- Handlers dependem de serviços; serviços acessam o banco. Dependências entre domínios entram por interfaces pequenas declaradas em quem consome (activity.Owner, students.Events, plans.Activity, forms.Profiles).
- O ciclo de construção students ↔ activity é fechado em app com students.SetEvents.
- Sem estado global mutável: relógio (time.Now) e banco são injetados.
- Hoje há duas bases compartilhadas: platform/* (domínios antigos) e kit (domínios novos). Unificar as duas é um próximo passo.

## Checagens

    cd server
    go build ./... && go vet ./... && go test ./...
    go list -deps ./...            # falha se houver ciclo de import
    go test ./internal/app -run TestSemCiclosDeImport
    staticcheck ./...              # se instalado: go install honnef.co/go/tools/cmd/staticcheck@latest

## Kubernetes

- Config por env: REP_ADDR (padrão :8787), REP_DB_DRIVER (sqlite|postgres), REP_DATABASE_URL, REP_DB (data/rep.db, só SQLite), REP_DB_MAX_CONNS (10), REP_ROOT (..), REP_SEED_DEMO (1), REP_MIGRATE_ONLY (1), REP_LOG_LEVEL. Flags com o mesmo nome ganham da env.
- GET /healthz (vivo) e GET /readyz (faz ping no banco; 503 se falhar). GET /api/v1/health continua igual.
- SIGTERM/SIGINT: Shutdown com até 15 s para terminar requisições em andamento.
- Logs JSON com log/slog.
- Imagem: docker build -f server/Dockerfile -t rep-tracker . (contexto = raiz do repo, distroless, usuário nonroot). Não foi possível testar o build: não há docker na máquina.
- Em produção use REP_DB_DRIVER=postgres. SQLite é só dev local e testes (arquivo local, uma réplica).

## Como dividir em microsserviços depois

1. Cada domínio já tem serviço + rotas próprias; extraia um por vez para cmd/<domínio>.
2. Troque as interfaces entre domínios por chamadas HTTP/gRPC ou eventos (ex.: students.Events vira publicação de evento "treino registrado").
3. Autenticação: o gateway valida o token e repassa a identidade, ou cada serviço consulta o serviço de auth (hoje kit.Auth já é uma interface).
4. Banco: já é Postgres. Separar por domínio com um schema (ou banco) por serviço e uma pasta de migrações por serviço.
5. Observabilidade: logs JSON já existem; adicionar métricas e tracing.

## Banco: Postgres desde já

**Decisão:** Postgres é o banco de produção. SQLite continua para dev local sem nada instalado e para `go test` sem configuração. O dialeto vem de `REP_DB_DRIVER` (`sqlite` padrão, `postgres`) e a conexão de `REP_DATABASE_URL`. Manter os dois custou pouco porque os domínios escrevem SQL portátil:

- Placeholders: os domínios usam `?`. No Postgres, o driver `rep-pgx` (internal/platform/db/pgx.go, em cima do `pgx/v5/stdlib`) troca por `$1, $2...`, ignorando strings e comentários.
- IDs: `BIGINT GENERATED ALWAYS AS IDENTITY` no Postgres, `INTEGER PRIMARY KEY AUTOINCREMENT` no SQLite. Todo insert que precisa do id usa `INSERT ... RETURNING id` (nada de LastInsertId, que o pgx não tem).
- Instantes: `TIMESTAMPTZ` no Postgres e TEXT no SQLite. O código grava o texto do kit (`2006-01-02T15:04:05.000000000Z`) e o driver `rep-pgx` devolve TIMESTAMPTZ nesse mesmo texto, então os domínios não mudam. Não compare instante com `''`: no Postgres isso dá erro (omita o filtro).
- Booleanos: `plans.active` é BOOLEAN no Postgres e INTEGER no SQLite. Nas queries use `TRUE`/`FALSE` (o SQLite aceita) e parâmetros `bool` do Go.
- Upsert: `INSERT ... ON CONFLICT(...) DO UPDATE SET x = excluded.x` (funciona nos dois). Nada de `INSERT OR REPLACE`.
- Ordenar sem caixa: `ORDER BY lower(name)` (não `COLLATE NOCASE`).
- Violação de UNIQUE: `kit.IsUniqueViolation(err)` (SQLSTATE 23505 ou "UNIQUE" do SQLite).
- Campos JSON ficam TEXT por ora; virar JSONB é uma migração futura.

**Migrações:** `server/migrations/<dialeto>/NNNN_nome.sql`, embutidas no binário (embed.FS). O runner em internal/platform/db/migrate.go aplica as pendentes em ordem, cada arquivo numa transação, e registra em `schema_migrations`. No Postgres ele pega um `pg_advisory_lock`, então várias réplicas subindo juntas não migram em dobro. Domínio novo = arquivo novo nas duas pastas (mesmo número), nunca `CREATE TABLE` no boot.

**Testes:** `go test ./...` usa SQLite temporário. Com `REP_TEST_DATABASE_URL=postgres://...` cada teste ganha um schema Postgres próprio (`dbtest.Options`), apagado no fim.

**Rodar local com Postgres:**

    REP_DB_DRIVER=postgres REP_DATABASE_URL='postgres://rep:rep@localhost:5433/rep?sslmode=disable' ./bin/rep-server -seed-demo
    REP_TEST_DATABASE_URL='postgres://rep:rep@localhost:5433/rep_test?sslmode=disable' go test ./...

## Kubernetes com Postgres

- **Postgres gerenciado** (Cloud SQL, RDS, Neon, Crunchy etc.), fora do cluster. A URL entra por Secret em `REP_DATABASE_URL`, com `sslmode=require`. Backups e réplicas de leitura ficam com o provedor.
- **Migração como Job:** um `Job` (ou hook `pre-upgrade` do Helm / `initContainer`) roda a mesma imagem com `-migrate-only` (ou `REP_MIGRATE_ONLY=1`) antes do rollout. O servidor também migra ao subir, de forma idempotente e protegida pelo advisory lock, então um deploy sem o Job não quebra. Migrações devem ser compatíveis com a versão anterior do app (expandir, depois contrair) para o rolling update.
- **Pool de conexões:** cada réplica abre no máximo `REP_DB_MAX_CONNS` (padrão 10), com conexões ociosas fechando em 5 min e renovadas a cada 30 min. Some réplicas × MAX_CONNS e respeite o `max_connections` do Postgres. Passando de algumas dezenas de réplicas, coloque PgBouncer em modo transaction na frente. O driver usa statement cache do pgx; com PgBouncer em transaction mode, ou use PgBouncer ≥ 1.21 com `max_prepared_statements`, ou acrescente `default_query_exec_mode=simple_protocol` (ou `exec`) na URL.
- **Readiness:** `/readyz` faz ping no banco; o pod sai do Service se o Postgres cair.
- **Microsserviços:** um schema (ou banco) por serviço, com a pasta de migrações dele; nada de JOIN entre domínios de serviços diferentes.
