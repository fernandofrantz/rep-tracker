# Protótipo atual (Rep Tracker)

Web app estático, sem backend. Publicado na Vercel a cada push na `main`: https://rep-tracker-mu.vercel.app

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html` | Telas e CSS: início, câmera ao vivo, resumo/vídeo, folhas, entrada (perfil) |
| `coach.js` | Análise da execução: métricas por quadro, costas pela silhueta, nota e dica por repetição, desenho e painéis (ver seção Coach) |
| `app.js` | Câmera, motor de detecção, revisão de séries, banco local e perfis (ver mapa abaixo). Expõe `window.RT` |
| `shell.js` | App em abas: Hoje, Treino (treino com câmera opcional + programas), Nutrição, Evolução (Treinos e Corpo), Perfil; módulos (`MODS`, `mod()`); coach (Alunos, Treinos); links; foto do prato |
| `foods.js` | Tabela TACO compacta (597 alimentos, por 100 g) |
| `sw.js` | Service worker: cache do app e do modelo para funcionar offline (só em HTTPS) |
| `api/_lib/ai.js` | Conector de IA: vários provedores, troca por variável de ambiente, reserva automática (ver `docs/tecnico/conector-ia.md`) |
| `api/food-photo.js` | Função serverless: foto → alimentos estimados, via conector |
| `api/ai-status.js` | Mostra o provedor de IA ativo, sem expor chaves |
| `loader.js` + `models.js` | Modelo MediaPipe Pose embutido em base64 e servido da memória (era necessário no visualizador do Claude; na Vercel daria para carregar direto) |
| `pose*.js/.wasm` | MediaPipe Pose (versão "legacy" `@mediapipe/pose`, 1 pessoa por vez) |
| `manifest.webmanifest`, ícones | Instalação na Tela de Início (PWA, modo standalone) |

## Mapa do `app.js`

1. **EX** — definição dos exercícios (articulação medida, limites, ponto da "barra", regra de validade, coluna extra).
2. **feats()** — transforma os 33 pontos do corpo em medidas: ângulos 3D de joelho e cotovelo, inclinação do tronco, posição de quadril/tornozelo, "é uma pessoa de verdade?", escala em metros.
3. **Engine** — máquina de estados por exercício: `idle → ready (parado na posição inicial) → rep → ready`. Valida amplitude, descida do quadril, deslocamento dos pés; espera 0,5 s depois de cada agachamento para ver se foi salto.
4. **Tracker** — roda os motores em paralelo no modo automático; o primeiro que conta define o exercício.
5. **Session** — monitoramento contínuo: trava presença (0,8 s) e câmera parada (1,5 s), abre/fecha séries (15 s sem rep ou 4 s fora do quadro), descanso, séries emendadas quando o exercício muda.
6. **MotionMeter** — detecta o celular se mexendo (miniaturas 32×24).
7. **Locker** — trava na pessoa: assinatura (cor da roupa, proporções 3D, posição), recorte em volta dela, reencontro depois do descanso, toque para escolher.
8. Câmera (frontal/traseira, lente 0,5×, zoom 1–5×), resumo com juntar/dividir séries, banco JSON local por perfil, exportar/importar.

## Links coach ↔ aluno (sem servidor)

- `#p=<base64>`: programa de treino enviado pelo coach. Ao abrir, o aluno aceita e o programa fica ativo; `coach` é gravado no perfil.
- `#r=<base64>`: resumo do aluno (30 treinos, peso, nutrição de 14 dias, metas). O coach abre e o painel do aluno é atualizado.

## Dados

Fotos de progresso ficam no IndexedDB (`rt_fotos`), fora do JSON, porque o localStorage não aguenta imagens. O treino em andamento fica em `localStorage['rt_wk_draft']`.


`localStorage['rt_db']` = `{ version, lastUser, users: { id: { name, kg, workouts: [Session] } } }`. Detalhes no `README.md` da raiz.

## Resultados de teste com vídeos reais (10/12/2026)

Vídeos públicos de agachamento sem carga (repositório `twixupmysleeve/posture`), analisados no navegador headless:

| Vídeo | Ângulo | Feitos | Contados |
|---|---|---|---|
| correct | diagonal | 3 | 3 |
| back_bent | diagonal | 6 | 5 |
| knee | diagonal | 7 | 6 |
| knee_squat | lado | 4 | 3 |
| correct-squat | lado | 4 | 3 |
| série de 64 s | diagonal | ~23 | 22 |

A única perda é a repetição feita no 1º segundo do vídeo, antes de o app armar.

## Teste da interface

`tests/e2e.py` percorre os fluxos (pessoa nova e módulos, peso, refeições extras, treino com câmera, programa ditado, Perfil) com os dados de `tests/seed.js` e tira capturas: `python3 -m http.server 8766` na raiz e depois `python3 tests/e2e.py /tmp/shots dark` (ou `light`).

## Como testar sem celular

`python3 -m http.server` na raiz e abrir `index.html?debug` no Playwright/Chromium. Com `?debug`, `window.__rt` expõe `showReview`, `Locker`, o último resultado (`last`), o rastro por quadro (`trace`) e o motivo de cada repetição rejeitada (`rej`). O Chromium do Playwright não lê H.264: converter vídeos para WebM/VP9.

## Coach (análise da execução) — `coach.js`

Fica entre o motor e a tela. O `app.js` passa cada quadro (`Coach.Live.frame`) e cada repetição detectada (`rep`). O coach não decide se a repetição conta, só avalia.

- **Por quadro:** ângulo principal (joelho ou cotovelo), tronco em 3D (pontos do mundo, pega a inclinação em direção à câmera), braço × vertical, ombro subindo, linha do centro, inclinação da barra, velocidade da carga (m/s) e fase (ex.: em pé → descida → fundo → subida).
- **Costas:** contorno tirado da máscara de silhueta (`enableSegmentation`), na linha ombro → quadril, do lado oposto à barriga. Só com a câmera de lado. A "dobra" é comparada com a postura em pé e medida no fundo da repetição (mediana dos quadros).
- **Escala (metros):** tronco 3D ÷ tronco na imagem, só com a pessoa em pé e ereta (inclinar para a câmera encurta o tronco na imagem e inflava a velocidade).
- **Por repetição** (`rep.qa`): tempo de subida e descida, pausa, velocidade de pico, percurso, comparação com a 1ª repetição, checagens por exercício (ok / atenção / erro, com peso), nota 0–100 e uma dica. A dica é falada só em erro sério, sem repetir a mesma a cada repetição.
- **Tela:** marcadores numerados no corpo iguais aos do painel, arco do ângulo, linha de referência pontilhada, trajetória colorida (azul subindo, rosa descendo), painel ao vivo (botão "Coach" esconde) e, no resumo, cards por repetição, gráfico de altura + velocidade, números e checagens. Na análise de vídeo o painel aparece abaixo do vídeo.

Calibração com os vídeos de teste (agachamento sem carga):

| Vídeo | Vista | Notas | Por quê |
|---|---|---|---|
| correct-squat | lateral | 95, 95, 95 | só "descida rápida" (0,6 s) |
| correct | diagonal | 75–80 | tronco 46–47°, descida rápida |
| knee | frente/diagonal | 75–95 | descida rápida; última com joelhos fechando |
| back_bent | frente/diagonal | 45–70 | tronco 62–78° em 3D |

Limites conhecidos: simetria só de frente ou na diagonal (de lado uma perna esconde a outra); "joelhos alinhados" depende da perspectiva; costas só de lado; números são estimativas da câmera. Supino, leg press e rosca têm checagens, mas ainda não foram calibrados com vídeo real.

Testes: `tests/videos.py` (bateria com notas) e `tests/live.py` (câmera falsa a partir de um vídeo).

### Cabeça (cervical)

Em 3D, quanto a orelha está à frente da linha do tronco, na direção para onde o rosto aponta (`Coach.head`). Positivo = cabeça projetada para a frente; negativo = pescoço estendido. É relativo ao próprio tronco, então vale em pé, deitado (flexão), na horizontal (back lever) e de cabeça para baixo (parada de mão). Poses sintéticas: neutra 0°, orelha 8 cm à frente 24°, 14 cm 38°. Limites: ok até 22°, atenção até 35°, erro acima (estendido: atenção abaixo de −18°, erro abaixo de −30°). Entra como checagem "Cabeça neutra" (peso 2) em todo exercício, como métrica ao vivo e como linha ombro → orelha colorida no desenho. Na parada de mão a tolerância é maior (olhar para o chão é normal).

### Calistenia

- **Flexão de braço** (`flexao`): mãos abaixo dos ombros e pernas estendidas (no supino as mãos ficam acima). Checagens: amplitude, braços estendidos em cima, corpo alinhado (quadril caindo ou alto, medido na imagem), descida, simetria, cabeça.
- **Barra fixa** (`barra-fixa`): mãos acima da cabeça (a rosca passou a exigir o contrário). O corpo precisa subir (ombros ≥ 30% do tronco). Checagens: braço estendido embaixo, queixo acima da barra (de costas vira amplitude do cotovelo), sem impulso, descida, simetria (não de costas), cabeça.
- **Back lever** e **parada de mão** são posições seguradas (`Coach.Hold`): começam depois de 0,4 s na posição, terminam após 0,6 s fora, valem a partir de 1 s. Viram uma série de tempo (`set.hold`) com variação principal, tempo em cada variação, nota e dica.
  - Back lever: corpo horizontal, de bruços (nariz abaixo das orelhas), mãos acima do corpo. Variações: tuck, tuck avançado, uma perna, straddle, full (joelho e dobra do quadril de cada perna; abertura das pernas em 3D). Checagens: horizontal, quadril alinhado, braços, pernas, cabeça, estabilidade.
  - Parada de mão: de cabeça para baixo, mãos abaixo dos ombros, pés acima dos ombros. Variações: tuck, uma perna (stag), straddle, reta. Checagens: vertical, ombros abertos (braço × tronco), linha do corpo (banana), braços, pernas, cabeça, estabilidade.
- A dobra do quadril e a linha do corpo são medidas na imagem (de lado): a abertura das pernas vai para a profundidade e a profundidade 3D é a parte mais ruidosa do modelo.
- Treino › Calistenia mostra a progressão de cada habilidade com o melhor tempo por variação (meta: 10 s com boa forma para passar à próxima).

A trava de pessoa passou a aceitar a mesma posição + mesma roupa mesmo quando a proporção 3D oscila (na barra fixa a estimativa 3D variava 10×), e descarta proporções fora da faixa humana como referência.

Calibração da parada de mão com um vídeo real enviado pelo Fernando (demonstração "problema × solução", de lado):

| Trecho | Vertical | Ombros | Linha do corpo | Cabeça |
|---|---|---|---|---|
| Problema (banana, ombros fechados) | 14° | 160° | 62° | −50° |
| Solução (corpo empilhado) | 3–4° | 175° | 3° | −27 a −30° |

Daí: ombros ok a partir de 170°, braços ok a partir de 155° (o cotovelo travado mede 155–160° em 3D), variação da parada de mão decidida só pelos joelhos (a banana curva o quadril com as pernas esticadas). Como uma posição pode melhorar ou piorar enquanto é segurada, o resumo mostra a qualidade a cada 0,5 s e a nota do melhor trecho de 3 s.
