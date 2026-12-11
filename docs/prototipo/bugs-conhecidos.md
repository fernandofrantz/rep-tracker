# Bugs conhecidos

## 1. Leg press contado como supino (teste na academia, 10/12/2026) — CORRIGIDO EM SIMULAÇÃO, falta validar na academia

**Correção aplicada:** supino só conta se os punhos percorrem ≥ 25% do tronco e o joelho fica parado (variação < 25°); leg press aceita tornozelo escondido (usa quadril + joelho) e o movimento do joelho. Na simulação (sentado reclinado, cotovelos dobrando a cada repetição, tornozelo coberto) conta 12/12 de leg press e zero de supino.

**O que aconteceu:** um parceiro fez 12 repetições de leg press. O app não reconheceu o leg press e contou **3 repetições de supino**. Gravado ao vivo pelo app, então não há vídeo para reproduzir.

**Hipóteses (não confirmadas):**
- No modo automático, o supino aceita qualquer pessoa com o tronco inclinado mais de 50° — sentado no leg press, o tronco fica reclinado assim. Os braços segurando as pegas dobram um pouco a cada empurrada e o cotovelo cruzou os limites do supino.
- O leg press exige pernas bem visíveis (`legs > .5`). A máquina (plataforma, trilhos) pode esconder tornozelos/joelhos, e aí o motor do leg press nunca arma.
- A regra "os pés se movem mais que o quadril" pode falhar se o enquadramento corta os pés.
- O travamento na pessoa e a checagem de "pessoa de verdade" (tamanho, pontos do quadril visíveis) podem falhar com o corpo parcialmente coberto pela máquina.

**Correções propostas:**
1. Supino só conta se os **punhos sobem e descem de verdade** em relação aos ombros (deslocamento mínimo) e se as pernas estão paradas.
2. Leg press: aceitar visibilidade parcial das pernas (joelho + quadril bastam) e usar o movimento do joelho, não do tornozelo.
3. Desempate por contexto: tronco reclinado + joelho dobrando muito + cotovelo quase parado ⇒ leg press, nunca supino.
4. **Gravar um vídeo curto da sessão** (opcional, local) para depurar casos como este. Sem vídeo não dá para reproduzir.
5. Pedir aos fundadores vídeos reais de leg press, supino e rosca, com máquina e academia cheia, para montar uma bateria de testes como a do agachamento.

## 2. Carga não é detectada — conhecida, por design
A carga é digitada no resumo. Ler anilhas pela imagem fica para depois.

## 3. Primeira repetição nos 1–2 s iniciais é perdida — baixa
O app precisa te ver parado antes de armar. No uso real não deve acontecer.
