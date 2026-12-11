# Features

Status: ✅ existe no protótipo · 🟡 parcial · ⬜ não começou

## A. Detecção de treino pela câmera (feature de vitrine)

| Item | Status | Notas |
|---|---|---|
| Monitoramento contínuo (abre a câmera uma vez e treina) | ✅ | séries abrem/fecham sozinhas |
| Achar e travar na pessoa (ignorar quem passa) | ✅ | assinatura de cor + proporções + recorte em volta |
| Identificar o exercício automaticamente | 🟡 | agachamento ok nos testes; **leg press falhou na academia** (virou supino) |
| Contar repetições, válidas × parciais | 🟡 | ver resultados em `../prototipo/estado-atual.md` |
| Separar séries e medir descanso | ✅ | 15 s sem repetição fecha a série |
| Trajetória e velocidade por repetição | 🟡 | estimativas; o ponto rastreado é o corpo, não a barra |
| Agachamento com salto separado | ✅ | séries emendadas |
| Ler a carga (anilhas) pela imagem | ⬜ | difícil; hoje a carga é digitada |
| Alerta de postura (lombar etc.) | ⬜ | |
| Exercícios: agachamento, salto, leg press, supino, rosca | 🟡 | só agachamento validado em vídeo |

## A2. Outras modalidades

| Item | Status |
|---|---|
| CrossFit (WOD, rodadas, movimentos) | ⬜ — ver `modalidades.md` |
| Calistenia (isometrias, progressões) | ⬜ — ver `modalidades.md` |

## B. Nutrição por foto (feature de vitrine)

| Item | Status | Notas |
|---|---|---|
| Foto do prato → alimentos + porções + kcal/macros | ⬜ | provavelmente modelo de visão via API (custo por foto) |
| Corrigir itens/porções manualmente | ⬜ | obrigatório: estimativa é aproximada |
| Registro manual / busca de alimentos | ⬜ | base de alimentos (ex.: TACO para o Brasil) |
| Metas de calorias e macros | ⬜ | |

## C. Tracker geral (base do produto)

| Item | Status |
|---|---|
| Registro manual de treino (exercícios, séries, reps, carga) | ⬜ (hoje só via câmera) |
| Frequência na academia (dias treinados, sequência) | 🟡 (histórico existe) |
| Peso, medidas, fotos de progresso | ⬜ |
| Gráficos de evolução por exercício | 🟡 (recorde e volume simples) |
| Hábitos / bem-estar (água, sono, passos…) | ⬜ — definir com base no Fitfolio |
| Perfis / login | 🟡 (perfis locais por nome, sem conta) |

## D. Coach

| Item | Status |
|---|---|
| Cadastro de coach | ⬜ |
| Convidar/vincular alunos | ⬜ |
| Montar treinos e programas, atribuir a alunos | ⬜ |
| Painel do aluno (o que fez, cargas, frequência) | ⬜ |
| Comentários / chat | ⬜ |

A lista completa do que copiar do Fitfolio fica em `../pesquisa/fitfolio.md`.
