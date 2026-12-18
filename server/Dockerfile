# Build multi-stage: compila estático e roda em distroless.
# Contexto de build = raiz do repo:  docker build -f server/Dockerfile -t rep-tracker .
FROM golang:1.27 AS build
WORKDIR /src/server
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/rep-server ./cmd/server && mkdir -p /out/data

FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=build /out/rep-server /app/rep-server
# /data já nasce do usuário nonroot: volume novo herda o dono, e o SQLite consegue criar o banco.
COPY --from=build --chown=nonroot:nonroot /out/data /data
COPY personal/ /site/personal/
COPY aluno/ /site/aluno/
# fontes e ícones que personal/ e aluno/ pedem na raiz do site
COPY fonts/ /site/fonts/
COPY icon.svg icon-192.png icon-512.png apple-touch-icon.png /site/
# protótipo (câmera): o app do aluno abre /index.html?embed=aluno num iframe pra contar repetições
COPY index.html app.js coach.js shell.js foods.js loader.js models.js pose.js pose_solution_packed_assets_loader.js \
     pose_solution_simd_wasm_bin.js pose_solution_simd_wasm_bin.wasm pose_solution_wasm_bin.js pose_solution_wasm_bin.wasm manifest.webmanifest /site/
# Produção: REP_DB_DRIVER=postgres e REP_DATABASE_URL vindo de um Secret. Migrações: rode a imagem com -migrate-only num Job.
ENV REP_ADDR=:8787 REP_DB=/data/rep.db REP_ROOT=/site
VOLUME ["/data"]
EXPOSE 8787
USER nonroot
ENTRYPOINT ["/app/rep-server"]
