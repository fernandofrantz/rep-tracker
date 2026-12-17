# Features

Status: ✅ existe no protótipo · 🟡 parcial · ⬜ não começou

## A. Detecção de treino pela câmera (feature de vitrine)

| Item | Status | Notas |
|---|---|---|
| Monitoramento contínuo (abre a câmera uma vez e treina) | ✅ | séries abrem/fecham sozinhas |
| Achar e travar na pessoa (ignorar quem passa) | ✅ | assinatura de cor + proporções + recorte em volta |
| Identificar o exercício automaticamente | 🟡 | agachamento ok nos testes; leg press × supino corrigido em simulação (falta validar na academia) |
| Contar repetições, válidas × parciais | 🟡 | ver resultados em `../prototipo/estado-atual.md` |
| Separar séries e medir descanso | ✅ | 15 s sem repetição fecha a série |
| Câmera dentro do treino | ✅ | botão Câmera no exercício; as séries contadas entram no treino em andamento |
| Câmera no app do aluno (servidor) | ✅ | botão Câmera no exercício da ficha (ao vivo ou vídeo gravado); séries, reps e nota vão pro treino registrado |
| Trajetória e velocidade por repetição | 🟡 | estimativas; o ponto rastreado é o corpo, não a barra |
| Agachamento com salto separado | ✅ | séries emendadas |
| Ler a carga (anilhas) pela imagem | ⬜ | difícil; hoje a carga é digitada |
| Alerta de postura (lombar etc.) | ⬜ | |
| Exercícios: agachamento, salto, leg press, supino, rosca | 🟡 | só agachamento validado em vídeo |

Calistenia pela câmera: ✅ flexão de braço e barra fixa (repetições com análise), back lever e parada de mão (tempo, variação e análise da posição), progressão com melhores tempos em Treino › Calistenia. Cabeça/cervical avaliada em todos os exercícios.

Coach pela câmera (inspirado em apps que mostram nota por repetição): ✅ nota 0–100 por repetição, fases, tempos de subida/descida, velocidade de pico e queda, checagens por exercício com dica (falada em erro sério), contorno das costas com a câmera de lado, painel ao vivo e análise no resumo. Detalhes técnicos em `../prototipo/estado-atual.md`.

## A2. Outras modalidades

| Item | Status |
|---|---|
| CrossFit: cronômetro de WOD (For Time, AMRAP, EMOM, Tabata), rodadas, bipes e placar | ✅ registro manual |
| CrossFit: detecção dos movimentos pela câmera | ⬜ — ver `modalidades.md` |
| Calistenia (isometrias, progressões) | ⬜ — ver `modalidades.md` |

## B. Nutrição por foto (feature de vitrine)

| Item | Status | Notas |
|---|---|---|
| Foto do prato → alimentos + porções + kcal/macros | 🟡 | `api/food-photo.js` (Vercel) chama modelo de visão: via **conector de IA** (DeepSeek, Anthropic, OpenAI, Gemini, OpenRouter ou compatível; ver `../tecnico/conector-ia.md`) |
| Corrigir itens/porções manualmente | ✅ | marcar/desmarcar itens e ajustar gramas antes de salvar |
| Registro manual / busca de alimentos | ✅ | TACO (597 alimentos) + alimentos criados pelo usuário + recentes |
| Metas de calorias e macros | ✅ | manual ou "calcular pelo meu peso"; água |

## C. Tracker geral (base do produto)

| Item | Status |
|---|---|
| Registro manual de treino (exercícios, séries, reps, carga) | ✅ biblioteca de 43 exercícios, "última vez", descanso com cronômetro, rascunho salvo |
| Programas de treino (vários dias) | ✅ criados pela pessoa ou recebidos do coach |
| Frequência na academia (dias treinados, sequência) | ✅ semana, sequência de dias, mapa de 12 semanas |
| Peso | ✅ registro e gráfico com meta |
| Medidas corporais | ✅ cintura, quadril, peito, braço, coxa, % gordura, com variação desde a primeira |
| Fotos de progresso | ✅ galeria no aparelho (IndexedDB), comparação com a primeira foto |
| Equilíbrio muscular | ✅ mapa do corpo (frente e costas) com séries por músculo em 7 ou 30 dias; aponta grupos pouco treinados; no app do aluno, card "Meu corpo" junto com Recordes |
| Calendário de treinos com foto | ✅ estilo check-in: dias treinados marcados, foto do dia, foto ao concluir o treino |
| Tema claro e escuro | ✅ Automático, Claro ou Escuro (Perfil → Aparência) e atalho na tela Hoje |
| Rede social (grupos, feed, amigos) | ⬜ ver `social.md` (precisa de servidor) |
| Recordes pessoais | ✅ carga máxima e 1RM estimado (Epley); aviso "Novo recorde!" ao salvar |
| Funcionar offline | ✅ service worker (`sw.js`) guarda o app e o modelo de pose |
| Gráficos de evolução por exercício | ✅ carga máxima por treino |
| Água | ✅ |
| Sono, passos, humor | ⬜ |
| Perfis / login | 🟡 perfis locais com papel (pessoa/coach), sem conta na nuvem |
| Módulos configuráveis | ✅ ligar e desligar Treinos, Câmera, Nutrição, Água e Peso e corpo (ver `experiencia.md`) |
| Refeições extras e "pulei a refeição" | ✅ pré/pós-treino, ceia, lanche da manhã ou nome livre |
| Peso com histórico, IMC e meta | ✅ Evolução › Corpo |
| Criar programa ditando ou escrevendo | ✅ sem IA (reconhecimento por texto); modelos prontos; a partir do histórico |
| IA avaliando ou montando programa | ⬜ adiado junto com a IA |

## D. Coach

| Item | Status |
|---|---|
| Cadastro de coach | ✅ papel escolhido no cadastro |
| Convidar/vincular alunos | 🟡 por link: o coach envia o treino (`#p=`), o aluno devolve o progresso (`#r=`) — sem servidor |
| Montar treinos e programas, atribuir a alunos | ✅ montador com dias, séries, reps, carga e descanso |
| Painel do aluno (o que fez, cargas, frequência) | 🟡 a partir do último link de progresso enviado pelo aluno |
| Comentários / chat | ⬜ |

A lista completa do que copiar do Fitfolio fica em `../pesquisa/fitfolio.md`.
