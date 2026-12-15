# Instruções para agentes

- O contexto do produto fica em `docs/`. Comece por `docs/README.md` e leia só os arquivos que a tarefa pedir.
- Idioma do projeto: português do Brasil (textos da interface, documentos e mensagens de commit).
- Deploy: todo push na `main` publica na Vercel (https://rep-tracker-mu.vercel.app).
- Antes de alterar a detecção (`app.js`), leia `docs/prototipo/estado-atual.md`. Teste com `index.html?debug` no Playwright, usando vídeos em WebM.
- Qualquer chamada a modelo de IA no servidor passa por `api/_lib/ai.js` (ver `docs/tecnico/conector-ia.md`). Nunca chame um provedor direto.
- Novas decisões de produto vão para `docs/produto/`; bugs vão para `docs/prototipo/bugs-conhecidos.md`.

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
