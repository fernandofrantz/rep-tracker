# Roadmap (proposta inicial — a validar com os fundadores)

## Fase 0 — Protótipo de câmera (feito)
Web app estático com contagem de repetições, séries, descanso, travamento na pessoa, perfis locais. Ver `prototipo/`.

## Fase 1 — Corrigir a câmera nos exercícios de máquina (em andamento: leg press × supino corrigido em simulação)
- Bug do leg press contado como supino (`prototipo/bugs-conhecidos.md`).
- Gravar clipes da sessão (opcional, local) para depurar.
- Bateria de vídeos reais da academia: leg press, supino, rosca, agachamento com barra.

## Fase 2 — Fundação do produto
- Decidir a stack: manter web/PWA ou ir para app nativo (React Native ou Expo). Precisa de backend com contas (ex.: Supabase).
- Contas reais com e-mail, papéis **pessoa** e **coach**, vínculo por convite.
- Migrar o JSON local para o banco, usando o mesmo formato de `Session`/`Set`.

## Fase 3 — Tracker base (paridade com o Fitfolio) — primeira versão feita sem servidor (treino manual, programas, nutrição com TACO e foto, peso, frequência)
- Registro manual de treino: biblioteca de exercícios, mostrar a carga da última vez, descanso, bi-séries, RIR.
- Tela de Evolução: carga e volume por exercício, peso, medidas, fotos.
- Frequência e constância: calendário, streak, check-in com foto.
- Nutrição manual: busca de alimentos (TACO), código de barras, metas de macros, água.

## Fase 4 — Coach — primeira versão por links (montador, envio, painel do aluno)
- Montador de treino e programas de várias semanas; atribuir a alunos.
- Painel por aluno (aderência, cargas, evolução) e chat.
- Anamnese e avaliação física.

## Fase 5 — Features de vitrine
- Nutrição por foto (sugerir → confirmar → salvar).
- Câmera integrada ao treino prescrito pelo coach: o app já sabe qual exercício esperar, o que resolve boa parte da identificação automática.

## Fase 6 — CrossFit
Formatos AMRAP/EMOM/For Time, separação por blocos e rodadas, movimentos de CrossFit, placar do WOD. Exige um classificador de movimentos treinado (ver `produto/modalidades.md`).

## Fase 7 — Calistenia
Isometrias medidas por tempo, progressões por nível, qualidade da forma.

## Depois
Comunidade (clubes, desafios, ranking), integrações (Apple Health, Health Connect, Strava, Garmin), cobrança para coaches, IA para gerar treinos e dietas.

> Observação: na Fase 5, quando o aluno executa um treino prescrito, o app sabe qual exercício vem. A detecção automática vira só confirmação, e isso reduz muito erros como o do leg press.
