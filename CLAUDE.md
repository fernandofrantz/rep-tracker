# Instruções para agentes

- O contexto do produto fica em `docs/`. Comece por `docs/README.md` e leia só os arquivos que a tarefa pedir.
- Idioma do projeto: português do Brasil (textos da interface, documentos e mensagens de commit).
- Deploy: todo push na `main` publica na Vercel (https://rep-tracker-mu.vercel.app).
- Antes de alterar a detecção (`app.js`), leia `docs/prototipo/estado-atual.md`. Teste com `index.html?debug` no Playwright, usando vídeos em WebM.
- Qualquer chamada a modelo de IA no servidor passa por `api/_lib/ai.js` (ver `docs/tecnico/conector-ia.md`). Nunca chame um provedor direto.
- Novas decisões de produto vão para `docs/produto/`; bugs vão para `docs/prototipo/bugs-conhecidos.md`.

## HANDOFF — Postgres (branch personal-view-postgres, 15/12/2026, ~19:55; já inclui personal-view até b1bfff7)

**Objetivo:** rodar o backend em Postgres desde já (sem migração depois), mantendo o código limpo e pronto pra microsserviços.

**Feito:**
- `internal/platform/db`: `OpenWith(ctx, Options{Driver, DSN, MaxConns})` abre Postgres (pgx/v5 stdlib, driver `rep-pgx`) ou SQLite e roda as migrações. `Open(path)` continua (SQLite).
- Driver `rep-pgx` (pgx.go): troca `?` por `$n` e devolve TIMESTAMPTZ no texto do kit. Os domínios continuam escrevendo SQL portátil com `?`.
- Migrações versionadas em `server/migrations/{postgres,sqlite}/NNNN_*.sql` (embed), runner próprio com `schema_migrations` e `pg_advisory_lock`. Nenhum domínio cria tabela no boot. 0001 = base, 0002 = peso, check-in, sessões e vídeos.
- `INSERT ... RETURNING id` no lugar de LastInsertId, `ON CONFLICT` no lugar de `INSERT OR REPLACE/IGNORE`, `lower(name)` no lugar de `COLLATE NOCASE`, `active = TRUE`, `kit.IsUniqueViolation`.
- Config: `REP_DB_DRIVER` (sqlite padrão | postgres), `REP_DATABASE_URL`, `REP_DB_MAX_CONNS`, `-migrate-only`/`REP_MIGRATE_ONLY`.
- Testes: `dbtest.Open/Options` e `kittest.DB` usam SQLite temporário, ou um schema Postgres novo por teste com `REP_TEST_DATABASE_URL`.
- Docs: seção "Banco: Postgres desde já" e "Kubernetes com Postgres" em docs/arquitetura-backend.md. Script `server/scripts/pg-dev.sh` sobe o Postgres local (porta 5433, rep/rep).

**Verificado:** go build, go vet e go test ./... verdes em SQLite e em Postgres. `-seed-demo` + `demo.sh` inteiros contra Postgres na :8798 (a :8788 já estava ocupada por outro rep-server), mais peso, check-in, sessões, notificações e pedido de vídeo, sem nenhum ERROR no log.

**Regras pra quem mexer no banco daqui pra frente:**
- Tabela/coluna nova = arquivo novo em `migrations/postgres` E `migrations/sqlite` com o mesmo número. Nunca `CREATE TABLE`/`ALTER` no código. No SQLite, coluna nova em tabela existente vai em `sqliteLegacyFixups` (migrate.go), porque ele não tem `ADD COLUMN IF NOT EXISTS`.
- Nunca editar uma migração já aplicada em produção; crie a próxima.
- Use `?`, `RETURNING id`, `ON CONFLICT`, `TRUE/FALSE`, `lower()`. Não compare instante com `''`. Campo bool do Go = BOOLEAN no Postgres.

**Merge de volta em personal-view** (a partir do worktree principal `/workspace/repos/rep-tracker`, depois que os workers pararem e commitarem):
1. `git status` limpo em personal-view.
2. `git merge personal-view-postgres`. Conflitos prováveis: arquivos que ganharam SQL novo depois de ~19:40. Fique com a versão de personal-view e reaplique as regras acima.
3. `cd server && grep -rn 'CREATE TABLE\|ALTER TABLE\|LastInsertId\|COLLATE NOCASE\|INSERT OR\|active = 1\|pragma_' --include=*.go internal | grep -v _test`. Tudo que aparecer fora de platform/db e kittest precisa virar migração 0003 nas duas pastas e/ou SQL portátil.
4. `go build ./... && go vet ./... && go test ./...` e `REP_TEST_DATABASE_URL='postgres://rep:rep@localhost:5433/rep_test?sslmode=disable' go test -count=1 ./...` (antes, `server/scripts/pg-dev.sh`).
5. Servidor em Postgres: `REP_DB_DRIVER=postgres REP_DATABASE_URL='postgres://rep:rep@localhost:5433/rep?sslmode=disable' ./bin/rep-server -seed-demo`, depois `./demo.sh http://localhost:<porta>`.
6. Sem push. A :8787 pode continuar em SQLite (padrão) até decidirem trocar.

**Falta:**
- O seed dos domínios novos (`demodata/domains_seed.go`) ainda não está ligado em personal-view, então a demo não tem pesagens nem check-ins.
- Campos *_json ainda são TEXT (JSONB fica pra uma migração futura).
- `kit.DataDir` usa pragma do SQLite; no Postgres cai em "data" (VAPID em server/data). Em k8s, as chaves VAPID devem vir de um Secret.
- Imagem Docker não testada (sem docker na máquina).

## HANDOFF — backend Go (15/12/2026, ~19:18)

**Objetivo:** código Go limpo e escalável, sem ciclos de import, pronto para virar microsserviços no Kubernetes.

**Decisões:**
- server/ agora é cmd/server/main.go (config, slog JSON, SIGTERM com shutdown gracioso) + internal/app (raiz de composição) + um pacote por domínio: auth, invites (e-mails falsos/outbox), students, activity, plans, exercises, forms, insights, demodata (-seed-demo), e platform/{config,db,httpx,clock,ai}.
- Dependências entre domínios passam por interfaces pequenas declaradas em quem consome. O ciclo de construção students ↔ activity é fechado em app com SetEvents.
- Os domínios novos do outro worker (notify, bodymetrics, checkin, sessions, base kit) foram mantidos e ligados em internal/app/domains.go.
- Rotas e JSON não mudaram. Novos: /healthz, /readyz. Config por env REP_*.
- Dockerfile distroless (build a partir da raiz do repo) e .dockerignore. Detalhes em docs/arquitetura-backend.md.

**Estado:** go build, go vet, go test ./... e staticcheck verdes nos pacotes do refactor. :8787 roda server/bin/rep-server.

**Ainda falta / próximos passos:**
- Unificar platform/* e kit (duas bases compartilhadas hoje). **Não feito na rodada das 19:18**: o worker de bodymetrics/checkin/sessions/notify ainda não terminou (bodymetrics, checkin e sessions nunca foram commitados; há mudanças não commitadas em kit, notify e app/domains.go). Refazer a checagem antes de mesclar.
- (feito) StudentProfile agora fica em internal/students/profile.go; forms não importa mais plans.
- (feito) internal/progression (GET /api/v1/students/{id}/sugestoes-carga) e internal/reports (GET /api/v1/relatorio-semanal[?ia=1]). As rotas estão ligadas em internal/app/app.go, mas app.go e plans/plans.go também têm mudanças não commitadas do worker de vídeos; foram deixados sem commit para não incluir o trabalho dele.
- SQLite limita réplicas; migrar para Postgres antes de escalar.
- Build da imagem Docker não testado (sem docker na máquina).
