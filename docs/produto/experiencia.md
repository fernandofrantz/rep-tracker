# Experiência e organização do app (decisões de 11/12/2026)

Origem: avaliação do Fernando de que as telas pareciam "misturadas e perdidas". Princípio adotado: **cada coisa tem um lugar só, e cada pessoa liga só o que usa.**

## Um botão de treinar só

- Não existe mais "Treino livre" separado de "Câmera". Existe **Treinar** (em Hoje e em Treino).
- Dentro do treino há o botão **Câmera** no topo: ao vivo ou analisar um vídeo. As séries detectadas entram no mesmo treino.
- Com programa ativo, o botão vira "Treinar Treino B" (o próximo dia). "Fazer outro treino" fica como opção secundária.
- O banner "sem treino programado → câmera" saiu da tela Hoje.

## Hoje = painel do dia

Botão de treinar, semana, sequência de dias, peso (atalho para Evolução › Corpo), alimentação e água. Cada bloco só aparece se o módulo dele estiver ligado.

## Programas: criar sem esforço

Ao criar um programa, a pessoa escolhe: **ditar ou escrever** ("Treino A: supino 4x10 60 kg, crucifixo 3x12…", reconhecido sem IA, com microfone do navegador ou do teclado), **usar um modelo** (corpo inteiro, ABC, empurrar/puxar/pernas, superior/inferior), **a partir de um treino do histórico** ou **montar do zero**.

Ideia para quando a IA for ligada (adiada): IA avaliando o programa (volume por músculo, equilíbrio, progressão) e montando o treino em conversa com a pessoa. Deve passar por `api/_lib/ai.js`.

## Nutrição

- Refeições extras por dia: lanche da manhã, pré-treino, pós-treino, ceia ou nome livre (`meals[dia].extra = [{k, name}]`).
- **Pulei esta refeição**: marca que a pessoa não comeu de propósito (jejum, por exemplo), diferente de esquecer de registrar (`meals[dia].skip = {almoco: true}`). Conta como dia registrado na sequência.

## Evolução em duas abas

- **Treinos**: treinos em 30 dias, média por semana, volume levantado; calendário (dias treinados em destaque, foto do dia, total do mês); frequência de 12 semanas; equilíbrio muscular (silhueta de frente e costas, grupos pouco treinados tracejados); carga por exercício; recordes. O número de séries saiu dos destaques: não dizia nada sozinho.
- **Corpo**: peso atual, variação em 7 e 30 dias, distância até a meta, gráfico com período, histórico com apagar, altura e IMC; medidas; fotos de progresso com comparação "Início × Agora".

## Perfil organizado

Conta → **Personalizar app** → Metas, Meu coach, Câmera (cada um abre uma folha) → Aparência → Seus dados (backup).

## Módulos que a pessoa liga e desliga

Perfil › Personalizar app, e também na primeira entrada de uma pessoa nova ("O que você quer acompanhar?").

| Módulo | Ao desligar |
|---|---|
| Treinos | some a aba Treino, o botão Treinar, a semana e os KPIs de treino; Evolução fica só com Corpo |
| Câmera (depende de Treinos) | some o botão Câmera do treino e o ajuste da câmera no Perfil |
| Nutrição | some a aba Nutrição e o bloco Alimentação do Hoje |
| Água | some o card de água do Hoje e o botão de água da Nutrição |
| Peso e corpo | some o KPI de peso e a aba Corpo; Evolução fica só com Treinos |

Regras: pelo menos uma área (Treinos, Nutrição, Água ou Peso e corpo) fica ligada. Desligar **não apaga** nada. Fica salvo por perfil em `users[id].mods` (`{treino: false, …}`; ausente = ligado). Perfis de coach não recebem a pergunta inicial, mas podem desligar "Meu treino".

Para adicionar um módulo novo: incluir em `MODS` no `shell.js` e usar `mod('chave')` onde a tela dele aparece.
