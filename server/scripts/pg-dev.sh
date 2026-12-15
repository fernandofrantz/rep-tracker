#!/usr/bin/env bash
# Sobe um Postgres local de dev (sem docker) na porta 5433, com usuário/senha rep/rep e bancos rep e rep_test.
# Uso: server/scripts/pg-dev.sh [pasta-de-dados]   (precisa do pacote postgresql: sudo apt-get install -y postgresql)
set -euo pipefail
DATA="${1:-/workspace/pgdata-rep}"
PORT="${PGPORT_DEV:-5433}"
BIN=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
id postgres >/dev/null 2>&1 || sudo useradd -r -M -s /bin/bash postgres
sudo mkdir -p "$DATA" && sudo chown postgres:postgres "$DATA" && sudo chmod 700 "$DATA"
sudo test -f "$DATA/PG_VERSION" || sudo -u postgres "$BIN/initdb" -D "$DATA" -E UTF8 --locale=C.UTF-8 -A trust >/dev/null
sudo -u postgres "$BIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1 || sudo -u postgres "$BIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp" -l "$DATA/server.log" start -w
psql -h /tmp -p "$PORT" -U postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='rep'" | grep -q 1 || psql -h /tmp -p "$PORT" -U postgres -c "CREATE ROLE rep LOGIN PASSWORD 'rep'"
for db in rep rep_test; do
  psql -h /tmp -p "$PORT" -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1 || psql -h /tmp -p "$PORT" -U postgres -c "CREATE DATABASE $db OWNER rep"
done
echo "REP_DB_DRIVER=postgres REP_DATABASE_URL='postgres://rep:rep@localhost:$PORT/rep?sslmode=disable'"
echo "REP_TEST_DATABASE_URL='postgres://rep:rep@localhost:$PORT/rep_test?sslmode=disable'"
