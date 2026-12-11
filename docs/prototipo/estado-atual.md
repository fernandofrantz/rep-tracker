# Protótipo atual (Rep Tracker)

Web app estático, sem backend. Publicado na Vercel a cada push na `main`: https://rep-tracker-mu.vercel.app

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html` | Telas e CSS: início, câmera ao vivo, resumo/vídeo, folhas, entrada (perfil) |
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
