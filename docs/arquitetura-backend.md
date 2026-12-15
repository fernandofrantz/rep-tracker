# Arquitetura do backend (server/)

O servidor Go da visão do personal foi dividido por domínio. O objetivo é um código limpo, com dependências em um sentido só, que possa virar microsserviços no Kubernetes sem reescrever as regras.

## Layout

    server/
      cmd/server/main.go        # lê config, monta o app, sobe o HTTP e faz shutdown gracioso
      internal/
        app/                    # raiz de composição: abre o banco, cria serviços e liga rotas
        platform/
          config/               # flags + env (REP_ADDR, REP_DB, REP_ROOT, REP_SEED_DEMO, REP_LOG_LEVEL)
          db/                   # abre o SQLite e aplica o schema base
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

- Config por env: REP_ADDR (padrão :8787), REP_DB (data/rep.db), REP_ROOT (..), REP_SEED_DEMO (1), REP_LOG_LEVEL. Flags com o mesmo nome ganham da env.
- GET /healthz (vivo) e GET /readyz (faz ping no banco; 503 se falhar). GET /api/v1/health continua igual.
- SIGTERM/SIGINT: Shutdown com até 15 s para terminar requisições em andamento.
- Logs JSON com log/slog.
- Imagem: docker build -f server/Dockerfile -t rep-tracker . (contexto = raiz do repo, distroless, usuário nonroot). Não foi possível testar o build: não há docker na máquina.
- Atenção: SQLite é um arquivo local. Com mais de uma réplica, use um volume por instância ou migre para Postgres antes de escalar horizontalmente.

## Como dividir em microsserviços depois

1. Cada domínio já tem serviço + rotas próprias; extraia um por vez para cmd/<domínio>.
2. Troque as interfaces entre domínios por chamadas HTTP/gRPC ou eventos (ex.: students.Events vira publicação de evento "treino registrado").
3. Autenticação: o gateway valida o token e repassa a identidade, ou cada serviço consulta o serviço de auth (hoje kit.Auth já é uma interface).
4. Banco: separar por domínio (schema próprio) e migrar de SQLite para Postgres.
5. Observabilidade: logs JSON já existem; adicionar métricas e tracing.
