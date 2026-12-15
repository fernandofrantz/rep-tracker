# Build multi-stage: compila estático e roda em distroless.
# Contexto de build = raiz do repo:  docker build -f server/Dockerfile -t rep-tracker .
FROM golang:1.27 AS build
WORKDIR /src/server
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/rep-server ./cmd/server

FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=build /out/rep-server /app/rep-server
COPY personal/ /site/personal/
COPY aluno/ /site/aluno/
# Produção: REP_DB_DRIVER=postgres e REP_DATABASE_URL vindo de um Secret. Migrações: rode a imagem com -migrate-only num Job.
ENV REP_ADDR=:8787 REP_DB=/data/rep.db REP_ROOT=/site
VOLUME ["/data"]
EXPOSE 8787
USER nonroot
ENTRYPOINT ["/app/rep-server"]
