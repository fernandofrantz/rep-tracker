#!/usr/bin/env bash
# Exercita a API inteira com curl contra um servidor rodando (padrão: localhost:8787).
# Uso: ./demo.sh [http://localhost:8787]
set -euo pipefail
B="${1:-http://localhost:8787}/api/v1"
J() { python3 -c "import sys,json; d=json.load(sys.stdin); print(eval(sys.argv[1]))" "$1"; }
EMAIL="personal$RANDOM@teste.com"
echo "== signup"; R=$(curl -s -X POST $B/auth/signup -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"segredo1\"}"); echo "$R"
TOKEN=$(echo "$R" | J 'd["token"]'); H="Authorization: Bearer $TOKEN"
echo "== login"; curl -s -X POST $B/auth/login -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"segredo1\"}" | J 'd["trainer"]'
echo "== login errado"; curl -s -X POST $B/auth/login -d "{\"email\":\"$EMAIL\",\"password\":\"x\"}"
echo "== PUT /me"; curl -s -X PUT $B/me -H "$H" -d '{"name":"Carla Personal","cref":"012345-G/RS","phone":"(51) 99999-0000"}'
echo "== GET /me"; curl -s $B/me -H "$H"
for s in "Marina Tavares Duarte|marina.tavares.teste@exemplo.com|Emagrecimento" "Rafael Guedes Pinheiro|rafael.guedes.teste@exemplo.com|Hipertrofia" "Luciana Prado Mendes|outro-email@exemplo.com|Saúde" "Pedro Sem Anamnese|pedro@exemplo.com|Força"; do
  IFS='|' read -r N E G <<<"$s"
  echo "== POST /students $N"; curl -s -X POST $B/students -H "$H" -d "{\"name\":\"$N\",\"email\":\"$E\",\"goal\":\"$G\",\"birthdate\":\"1990-01-01\"}"
done
SID=$(curl -s $B/students -H "$H" | J '[s["id"] for s in d if s["name"].startswith("Marina")][0]')
CODE=$(curl -s $B/students -H "$H" | J '[s["invite_code"] for s in d if s["name"].startswith("Marina")][0]')
echo "== aluno login (Marina, código $CODE)"; ST=$(curl -s -X POST $B/student/login -d "{\"email\":\"marina.tavares.teste@exemplo.com\",\"invite_code\":\"$CODE\"}"); echo "$ST"
STOK=$(echo "$ST" | J 'd["token"]')
echo "== aluno registra treino (extra)"; curl -s -X POST $B/student/workout -H "Authorization: Bearer $STOK"
echo "== seed 90 dias"; curl -s -X POST $B/dev/seed/$SID -H "$H"
echo "== import CSV do Google Forms (docs/produto/exemplo-anamnese-forms.csv)"
CSV=$(python3 -c "import json,sys; print(json.dumps({'csv': open(sys.argv[1]).read()}))" "$(dirname "$0")/../docs/produto/exemplo-anamnese-forms.csv")
curl -s -X POST $B/anamnese/import -H "$H" -d "$CSV"
echo "== PUT anamnese manual (Pedro)"
PID=$(curl -s $B/students -H "$H" | J '[s["id"] for s in d if s["name"].startswith("Pedro")][0]')
curl -s -X PUT $B/students/$PID/anamnese -H "$H" -d '{"answers":[{"question":"Tem lesão?","answer":"Não"},{"question":"Objetivo","answer":"Força"}]}' | J '(d["anamnese"]["source"], len(d["anamnese"]["answers"]))'
echo "== GET /students"; curl -s $B/students -H "$H" | J '"\n".join("%s %s: logins=%s 7d=%s anamnese=%s last=%s" % (s["id"], s["name"], s["total_logins"], s["logins_last_7d"], s["has_anamnese"], s["last_seen_at"]) for s in d)'
echo "== GET /students/$SID"; curl -s $B/students/$SID -H "$H" | J '(d["student"]["name"], d["anamnese"]["source"], len(d["anamnese"]["answers"]), d["anamnese"]["answers"][8])'
echo "== activity 365"; curl -s "$B/students/$SID/activity?days=365" -H "$H" | J '(len(d["days"]), d["days"][0], d["days"][-1], sum(x["count"] for x in d["days"]), len(d["events"]), d["events"][:3])'
echo "== outbox"; curl -s $B/dev/outbox -H "$H" | J 'd[-1]["subject"] + "\n" + d[-1]["body"]'
echo "== sem token"; curl -s $B/students
echo "== aluno inexistente/de outro treinador"; curl -s $B/students/999999 -H "$H"
