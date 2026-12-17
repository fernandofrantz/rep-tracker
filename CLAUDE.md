# Instruções para agentes

- O contexto do produto fica em `docs/`. Comece por `docs/README.md` e leia só os arquivos que a tarefa pedir.
- Idioma do projeto: português do Brasil (textos da interface, documentos e mensagens de commit).
- Deploy: todo push na `main` publica na Vercel (https://rep-tracker-mu.vercel.app).
- Antes de alterar a detecção (`app.js`), leia `docs/prototipo/estado-atual.md`. Teste com `index.html?debug` no Playwright, usando vídeos em WebM.
- Qualquer chamada a modelo de IA no servidor passa por `api/_lib/ai.js` (ver `docs/tecnico/conector-ia.md`). Nunca chame um provedor direto.
- Novas decisões de produto vão para `docs/produto/`; bugs vão para `docs/prototipo/bugs-conhecidos.md`.

## HANDOFF — features da main no app do aluno (branch aluno-features-main, 17/12/2026; a partir de feedback-plinio 279299b)

**Objetivo:** trazer pro aluno/ o que a linha main (protótipo na raiz) tinha e o aluno/ não tinha, reaproveitando o protótipo em vez de reescrever.

**Inventário (main → aluno/):**
- Câmera ao vivo (contagem, séries, coach, posições seguradas) → **trazido**: botão "Câmera" no exercício da ficha (aluno/captura.js).
- Análise de vídeo gravado (mesmo motor) → **trazido**: "Analisar um vídeo" na mesma folha.
- Equilíbrio muscular (mapa do corpo, 7/30 dias) e Recordes (maior carga, 1RM Epley) → **trazidos**: card "Meu corpo" com duas abas (aluno/musculos.js).
- Iniciar/finalizar treino com cronômetro, descanso, "última vez", recorde ao salvar, carga por exercício, frequência, peso e medidas → **já existiam** no aluno/ (sessões, extras.js, evolucao.js).
- **Fora:** nutrição (TACO, foto do prato, metas, água): precisa de domínio novo no servidor e de levar o `api/food-photo.js` (Vercel) pro conector de IA do Go. Fotos de progresso e calendário com foto: guardam imagem no aparelho (IndexedDB); no aluno teria que ir pro servidor. Cronômetro de WOD e progressão de calistenia: telas inteiras próprias, sem lugar na ficha do personal ainda. Tema claro, módulos, perfis locais, programas próprios e links #p/#r: substituídos pela conta e pelo personal. Ajustes da câmera (ângulo por exercício, voz): ficam com o padrão; dentro do aluno não tem tela pra eles.

**Como a câmera entra (decisão):** o aluno abre `/index.html?embed=aluno` num iframe de tela cheia (mesma origem) e liga nos ganchos que o protótipo já tinha: `camTarget` / `onCameraSets` (as séries do resumo voltam) e um novo `onCameraClosed` (fechar sem séries). Nada do motor foi copiado. As séries viram a linha do exercício: `sets_done` = nº de séries, `reps` = menor série (o servidor lê o 1º número pra sugestão de carga), `load` = carga do resumo, senão a já digitada, senão a da ficha, e `cam: {reps:[...], secs?, valid, score?}`.

**Arquivos compartilhados que mudaram (mínimo):**
- `app.js`: `EMBED` → perfil local próprio (`rt_db_aluno`, criado sozinho) e `toHome()` chama `onCameraClosed` se existir.
- `shell.js`: no embed não registra o service worker da raiz (senão ele passaria a servir /aluno/ do cache) e o tema é sempre escuro.
- `index.html`: tema escuro no embed já no primeiro desenho.
- `server/Dockerfile`: copia o protótipo (index.html, js, wasm, manifest) pra /site. Efeito colateral: `/` da imagem passa a abrir o protótipo em vez da listagem de pastas.
- `server/internal/plans/plans.go`: `POST /student/workout` guarda `cam` (tipado e validado: até 50 séries, 0–1000, nota 0–100). O fim de sessão já guardava o JSON inteiro.

**Verificado:** gofmt, go build, go vet, go test ./... (SQLite e Postgres), node --test tests/aluno.test.js personal/personal.test.js, tests/e2e.py (protótipo), tests/e2e_modelos.py, tests/e2e_carga.py, personal/e2e_personal.py e o novo tests/e2e_captura.py, contra uma cópia do rep.db numa porta própria, sem REP_DEV_ROUTES. O e2e_captura usa `correct.webm` (agachamento, repositório twixupmysleeve/posture convertido pra VP9): conta 3 de 3 dentro do aluno, registra o treino com a contagem e abre a câmera ao vivo com câmera falsa (.y4m). O mesmo e2e rodou contra uma pasta montada exatamente como os COPY do Dockerfile, sem 404.

**Falta:**
- Testar num celular de verdade (permissão de câmera dentro do iframe no iOS Safari, lente 0,5×).
- O personal ainda não mostra `cam` (reps por série, nota) na linha do tempo; personal/ ficou intocado nesta rodada.
- `docker build` de verdade (sem Docker na máquina).

## HANDOFF — rodada final (branch personal-view-final, 16/12/2026, ~07:34; empilhado sobre personal-view)

**Branches (empilhadas, cada uma sobre a anterior, todas no GitHub, nenhuma em personal-view ainda):** personal-view-pg-merge → personal-view-issue1 → personal-view-ia-rapida → personal-view-carga → personal-view-login-limite → personal-view-docker → personal-view-final. Pra levar tudo: `git merge --ff-only personal-view-final` em personal-view (é fast-forward; personal-view-postgres já está dentro).

**Feito:**
- Postgres mesclado (HANDOFF abaixo, que vale). templates virou migração 0003_plan_templates. 0004_plans_rotina: `frequency` e `split` em plans (`kit.CheckSchedule`).
- Issue #1: editor de dias da ficha/modelo pela biblioteca de exercícios, "Editar ficha", dashboard sem filtro duplicado. Dia vazio volta `[]`, nunca `null`.
- IA: `platform/ai` lê `opencode --format json` e retorna no `step_finish` (não espera o processo sair, que às vezes levava ~90 s). Segunda tentativa em paralelo depois de 12 s e cache em memória por prompt (6 h, 256). O prompt do relatório não inclui mais a hora dos alertas, então o cache acerta. Timeout do relatório: 25 s. A cauda de latência que sobra vem do provedor.
- Carga: `PATCH /plans/{id}/exercises/{idx}` aceita `exercise` e `from` (409 se a ficha mudou). sugestoes-carga traz `carga_ficha`. O card de sugestão tem "Subir/Baixar pra X".
- Login: `ratelimit.Login` por IP+e-mail (10) e por IP (30) numa janela de 10 min, 429 com Retry-After. `REP_CLIENT_IP_HEADER` (ex.: CF-Connecting-IP) só vale pra conexão vinda de loopback (túnel). Sem ele, todo mundo do túnel cai no mesmo IP 127.0.0.1, e o limite por IP é ignorado pra loopback.
- Docker: /data já sai com dono nonroot (antes o SQLite falhava com "unable to open database file"). A imagem copia fonts/ e os ícones. .dockerignore exclui server/bin/.
- reports: `auto_encerrada` agora é lido como bool. No Postgres, o relatório semanal dava 500. O teste agora roda nos dois bancos.

**Verificado:** gofmt, go build, go vet e go test ./... verdes em SQLite e Postgres. tests/e2e.py, tests/e2e_modelos.py, personal/e2e_personal.py e tests/e2e_carga.py verdes contra uma cópia do rep.db numa porta alternativa. e2e_modelos e e2e_carga também passaram contra o Postgres. `-seed-demo` + demo.sh no Postgres sem ERROR. A imagem foi checada sem daemon (crane export do distroless + chroot como uid 65532): sobe, cria o banco em /data, signup e login funcionam, e `-migrate-only` no Postgres aplica 0001–0004.

**Pra subir na :8787** (mesmo SQLite, sem REP_DEV_ROUTES porque o link é público). O binário aplica 0003/0004 no rep.db ao iniciar; isso foi testado numa cópia.
`cd server && go build -o bin/rep-server ./cmd/server && REP_CLIENT_IP_HEADER=CF-Connecting-IP ./bin/rep-server -addr :8787 -db /workspace/repos/rep-tracker/server/data/rep.db -root ..`

**Falta:**
- `docker build` de verdade: não há Docker na máquina, e instalar mexeria em rede/iptables.
- Mesclar personal-view-final em personal-view e trocar o binário da :8787 (hoje /workspace/tunnel/rep-server).
- Alertas/notificações (payload), roteador por hash e sw.js ficaram de fora desta rodada.

## HANDOFF — Postgres (branch personal-view-postgres, 15/12/2026, ~19:55; já inclui personal-view até 566cf86)

**Objetivo:** rodar o backend em Postgres desde já (sem migração depois), mantendo o código limpo e pronto pra microsserviços.

**Feito:**
- `internal/platform/db`: `OpenWith(ctx, Options{Driver, DSN, MaxConns})` abre Postgres (pgx/v5 stdlib, driver `rep-pgx`) ou SQLite e roda as migrações. `Open(path)` continua (SQLite).
- Driver `rep-pgx` (pgx.go): troca `?` por `$n` e devolve TIMESTAMPTZ no texto do kit. Os domínios continuam escrevendo SQL portátil com `?`.
- Migrações versionadas em `server/migrations/{postgres,sqlite}/NNNN_*.sql` (embed), runner próprio com `schema_migrations` e `pg_advisory_lock`. Nenhum domínio cria tabela no boot. 0001 = base, 0002 = peso, check-in, sessões e vídeos.
- `INSERT ... RETURNING id` no lugar de LastInsertId, `ON CONFLICT` no lugar de `INSERT OR REPLACE/IGNORE`, `lower(name)` no lugar de `COLLATE NOCASE`, `active = TRUE`, `kit.IsUniqueViolation`.
- Config: `REP_DB_DRIVER` (sqlite padrão | postgres), `REP_DATABASE_URL`, `REP_DB_MAX_CONNS`, `-migrate-only`/`REP_MIGRATE_ONLY`.
- Testes: `dbtest.Open/Options` e `kittest.DB` usam SQLite temporário, ou um schema Postgres novo por teste com `REP_TEST_DATABASE_URL`.
- Docs: seção "Banco: Postgres desde já" e "Kubernetes com Postgres" em docs/arquitetura-backend.md. Script `server/scripts/pg-dev.sh` sobe o Postgres local (porta 5433, rep/rep).

**Verificado:** go build, go vet e go test ./... verdes em SQLite e em Postgres. `-seed-demo` + `demo.sh` inteiros contra Postgres na :8798 (a :8788 já estava ocupada por outro rep-server), mais peso, check-in, sessões, notificações e pedido de vídeo, sem nenhum ERROR no log. Depois do último merge, o seed da demo no Postgres cria 12 alunos, 4 check-ins e 24 pesagens.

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
