#!/usr/bin/env bash
# Exercita a API inteira com curl contra um servidor rodando (padrão: localhost:8787).
# Uso: ./demo.sh [http://localhost:8787]
# Servidor: cd server && go build -o bin/rep-server ./cmd/server && REP_DEV_ROUTES=1 ./bin/rep-server [-seed-demo]
# As rotas /dev/* (seed e outbox) só existem com REP_DEV_ROUTES=1 (ou -dev-routes); sem isso respondem 404.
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

echo "== POST ficha de treino (Marina)"
PLAN=$(curl -s -X POST $B/students/$SID/plans -H "$H" -d '{"title":"Hipertrofia — fase 1","notes":"Aquecer 10 min na esteira. Cadência 2-0-2.","days":[{"name":"Treino A · Inferiores","exercises":[{"name":"Agachamento livre","sets":4,"reps":"8-10","load":"40 kg","rest_s":90},{"name":"Leg press 45°","sets":3,"reps":"12","load":"120 kg","rest_s":75},{"name":"Cadeira extensora","sets":3,"reps":"15","load":"35 kg","rest_s":60,"notes":"Segurar 1 s no topo"}]},{"name":"Treino B · Superiores","exercises":[{"name":"Supino reto com halteres","sets":4,"reps":"10","load":"14 kg","rest_s":90},{"name":"Puxada frente","sets":4,"reps":"10","load":"45 kg","rest_s":75},{"name":"Desenvolvimento","sets":3,"reps":"12","load":"10 kg","rest_s":60}]}]}')
echo "$PLAN" | J '(d["id"], d["title"], [x["name"] for x in d["days"]], d["active"])'
PLANID=$(echo "$PLAN" | J 'd["id"]')
echo "== GET /students/$SID/plans"; curl -s $B/students/$SID/plans -H "$H" | J '[(p["id"], p["title"], p["active"]) for p in d]'
echo "== PUT /plans/$PLANID"; curl -s -X PUT $B/plans/$PLANID -H "$H" -d '{"notes":"Aquecer 10 min. Progredir carga quando fizer todas as reps."}' | J 'd["notes"]'
echo "== aluno: registra treino com detalhe"
curl -s -X POST $B/student/workout -H "Authorization: Bearer $STOK" -d '{"plan_day":"Treino A · Inferiores","exercises_done":[{"name":"Agachamento livre","sets_done":4,"reps":"10","load":"42.5 kg"},{"name":"Leg press 45°","sets_done":3,"reps":"12","load":"120 kg"}]}'
echo "== aluno: /student/me"; curl -s $B/student/me -H "Authorization: Bearer $STOK" | J '(d["student"]["name"], d["trainer"], d["active_plan"]["title"], d["stats"], len(d["activity"]["days"]))'
echo "== treinador vê o detalhe na linha do tempo"; curl -s "$B/students/$SID/activity?days=1" -H "$H" | J 'd["events"][0]'
echo "== aluno: export"; curl -s -D - -o /tmp/export.json $B/student/export -H "Authorization: Bearer $STOK" | grep -i disposition; python3 -c "import json; d=json.load(open('/tmp/export.json')); print(d['format'], len(d['events']), 'eventos', len(d['plans']), 'ficha(s)', 'anamnese' if d['anamnese'] else 'sem anamnese')"


echo "== biblioteca: busca 'puxada'"; curl -s "$B/exercises?q=puxada" -H "$H" | J '[(e["name"], e["grupo"]) for e in d]'
echo "== biblioteca: grupo Bíceps"; curl -s -G "$B/exercises" --data-urlencode "grupo=Bíceps" -H "$H" | J 'len(d)'
echo "== exercício privado"; curl -s -X POST $B/exercises -H "$H" -d '{"name":"Remo cavalinho","grupo":"Costas","equipamento":"Barra T"}'
echo "== treinador sobe a carga do 1º exercício do Treino A"; curl -s -X PATCH $B/plans/$PLANID/exercises -H "$H" -d '{"day":0,"idx":0,"load":"45 kg"}' | J 'd["days"][0]["exercises"][0]'
curl -s "$B/students/$SID/activity?days=1" -H "$H" | J '[e for e in d["events"] if e["kind"]=="load_change"][0]'


echo "== aluno: modelo de anamnese (seções) e envio"
curl -s $B/student/anamnese -H "Authorization: Bearer $STOK" | J '(d["done"], len(d["template"]["sections"]), sum(len(s["questions"]) for s in d["template"]["sections"]), d["prefill"]["name"])'
echo "-- envio incompleto (400 com as obrigatórias que faltam)"; curl -s -X POST $B/student/anamnese -H "Authorization: Bearer $STOK" -d '{"answers":[{"question":"Nome completo","answer":"Marina"}]}' | J 'd["error"][:90]'
