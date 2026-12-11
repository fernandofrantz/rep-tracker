# Modalidades de treino

> Ideia dos fundadores (10/12/2026): a detecção pela câmera começa na musculação, mas o produto deve crescer para outras modalidades. A meta é a mesma em todas: **apontar o celular, treinar e ter tudo registrado sozinho**.

## Ordem planejada

| # | Modalidade | Status |
|---|---|---|
| 1 | **Musculação / academia** | Em andamento (protótipo) |
| 2 | **CrossFit** | Próxima |
| 3 | **Calistenia** | Depois |

## 1. Musculação
Exercícios com barra, halter e máquina, em séries com descanso. O detalhamento está em `features.md`.

## 2. CrossFit
O app deve registrar **quais movimentos**, **quantas repetições** e **o tempo de cada parte do treino (WOD)**, como na academia.

O que muda em relação à musculação:
- **Formatos de treino**: AMRAP (máximo de rodadas num tempo), EMOM (um bloco a cada minuto), For Time (contra o relógio), Tabata, chipper. O app precisa de cronômetros desses formatos e deve contar rodadas.
- **Muitos movimentos trocando rápido, sem descanso**: burpee, box jump, wall ball, kettlebell swing, thruster, clean, snatch, pull-up, toes-to-bar, double-under, remo e air bike. A troca de exercício acontece em segundos, e a separação de "séries" vira separação de **blocos e rodadas**.
- **Corpo saindo do chão e mudando de posição** (burpee, box jump, barra fixa): o travamento na pessoa e a regra de "câmera parada" precisam funcionar com o corpo inteiro em movimento.
- **Ergômetros** (remo, bike, ski): contar remadas e pedaladas é diferente; talvez integrar com o monitor da máquina ou registrar à mão.
- **Score do WOD**: tempo total, rodadas mais repetições, carga. Também ranking e comparação com o próprio histórico (a comunidade do Fitfolio dá ideias aqui).
- **Treino prescrito ajuda muito**: se o WOD foi lançado antes (pelo coach ou pela pessoa), o app já sabe a sequência de movimentos esperada e só confirma e conta.

## 3. Calistenia
Movimentos com o peso do corpo e progressões: barra fixa, paralelas (dips), flexão, muscle-up, pistol squat, parada de mão, front/back lever, L-sit, prancha.

O que muda:
- **Exercícios isométricos**: o que importa é o **tempo segurando** a posição com a forma correta (prancha, L-sit, parada de mão, lever), e não contar repetições.
- **Qualidade da forma** pesa mais: corpo alinhado, amplitude completa (queixo acima da barra, braço estendido em baixo).
- **Progressões e níveis** (ex.: flexão inclinada → normal → arqueiro → em um braço), registrando a evolução por variação.
- Posições invertidas e de cabeça para baixo exigem um modelo de pose que lide bem com elas.

## Foto do quadro → treino preenchido (CrossFit e calistenia)

Ideia dos fundadores (10/12/2026): em boxes de CrossFit e grupos de calistenia, o treino do dia costuma estar escrito num quadro. O usuário tira uma foto, e o app preenche o treino sozinho: formato (For Time, AMRAP, EMOM, Tabata, séries de calistenia), tempo, rodadas, movimentos e repetições. Depois ele confirma e começa o cronômetro.
- Depende de IA de visão. Usa o conector `api/_lib/ai.js` (adiado: "IA fica para depois").
- O fluxo é igual ao da foto do prato: sugerir, o usuário confirma, salvar.

## Impacto técnico (para planejar desde já)

- Hoje cada exercício é uma **regra escrita à mão** (ângulo, limites, validações). Isso funciona para uns 5 exercícios, mas não para 50. Para CrossFit e calistenia vamos precisar de um **classificador de movimentos treinado** sobre sequências de pontos do corpo, com dados rotulados, e manter as regras só para validar amplitude e forma.
- O modelo de dados de `Session` deve aceitar, além de séries: **blocos, rodadas, intervalos de tempo e isometrias (duração)**.
- Os formatos de treino (AMRAP, EMOM, For Time) também servem para o coach prescrever.
- Coletar vídeos reais de cada modalidade desde cedo, já que eles viram a base de treino e de teste.
