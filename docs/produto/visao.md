# Visão do produto

> Registro das ideias dos fundadores (conversa de 10/12/2026). Fonte da verdade para "o que estamos construindo".

## Em uma frase

Um app de **acompanhamento geral de saúde e treino** — dieta, exercícios, peso, evolução e bem-estar — com dois públicos: **pessoa física** e **coach/personal trainer**. A detecção automática de treino pela câmera é **uma feature** (forte, de vitrine), não o produto inteiro.

## Como chegamos aqui

1. Começou como um protótipo que conta repetições pela câmera (o Rep Tracker, que está neste repositório).
2. Depois do primeiro teste real na academia (ver `../prototipo/bugs-conhecidos.md`), os fundadores decidiram ampliar: o produto é um tracker completo, e a câmera é um diferencial dentro dele.
3. Referência principal de produto: **Fitfolio**. A intenção declarada é replicar a maior parte do que ele oferece (ver `../pesquisa/fitfolio.md`) e somar os nossos diferenciais.

## Para quem

| Público | O que quer | Como paga (hipótese) |
|---|---|---|
| Pessoa física que treina | Ver quantos dias foi à academia, registrar treinos e cargas, acompanhar alimentação, peso e evolução | Assinatura individual |
| Coach / personal trainer | Criar treinos no app, mandar para os alunos, acompanhar a execução e a evolução deles | Assinatura de coach (provavelmente por número de alunos) |
| Aluno de um coach | Receber o treino do personal, executar, registrar, ser acompanhado | Pago pelo coach ou próprio |

Detalhes de papéis e vínculo: `usuarios-e-papeis.md`.

## Pilares

1. **Treino** — registrar treinos (manual ou pela câmera), cargas, séries, repetições, descanso, frequência.
2. **Nutrição** — registrar refeições; **foto do prato → estimativa de alimentos e calorias** (feature de vitrine, como a de treino).
3. **Corpo e evolução** — peso, medidas, fotos de progresso, gráficos.
4. **Bem-estar** — hábitos, sono, água, constância (a definir com base na pesquisa do Fitfolio).
5. **Coach ↔ aluno** — prescrição de treinos e acompanhamento.

## Modalidades

Começa na **musculação**. Depois vêm **CrossFit** e **calistenia**, sempre com o mesmo objetivo: apontar o celular e ter o treino registrado sozinho. Detalhes em `modalidades.md`.

## Diferenciais que queremos

- **Detecção de treino pela câmera**: identifica o exercício, conta repetições, separa séries, mede descanso, trajetória e velocidade, aponta repetições parciais. Tudo também pode ser lançado manualmente.
- **Detecção de nutrição por foto**: estima o que tem no prato e quantas calorias, aproximadamente.
- As duas são "features grandes e bonitas de mostrar" — peças centrais de marketing.

## Princípios

- Tudo que é automático também pode ser feito ou corrigido à mão.
- Processamento de vídeo no aparelho do usuário (privacidade e custo); servidor só para dados estruturados.
- Começar simples e testar na academia real o quanto antes.
