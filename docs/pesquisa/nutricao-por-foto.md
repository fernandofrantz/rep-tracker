# Pesquisa: calorias por foto

> Referências para a nossa feature de nutrição por foto. Os dados de precisão são escassos e, em parte, vêm de concorrentes.

| App | Como funciona | Preço (aprox.) | Observações |
|---|---|---|---|
| **Fitfolio** | Foto → alimentos, kcal e macros; o usuário ajusta as porções | Dentro do PRO | Sem dados de precisão |
| **Cal AI** | Questionário inicial; foto → detalhamento; o scan exige assinatura | ~US$ 8 a 15 por mês (não confirmado) | Relatos de erro em torno de 20% nas porções; atenção a clones com o mesmo nome na loja |
| **SnapCalorie** | Identifica o prato e estima a porção; nos iPhones Pro usa o **LiDAR** para medir o volume; dados nutricionais do USDA; o usuário corrige | US$ 19,99 por mês ou US$ 149 por ano | 4,7 com 7,2 mil avaliações; erra em pratos complexos de restaurante |
| **MyFitnessPal Meal Scan** | Aponta a câmera e escolhe o item em uma lista sugerida | Premium | Pratos misturados confundem; escanear cada ingrediente melhora |
| **Foodvisor** | Reconhecimento instantâneo por foto | ~US$ 15 por mês ou ~US$ 84 por ano | 4,6 com 19 mil avaliações |

## Lições para o nosso produto

- **A correção manual é obrigatória**: todos deixam o usuário ajustar itens e porções. A porção é o ponto mais fraco; a identificação do alimento costuma ir bem.
- O fluxo que funciona é **sugerir, o usuário confirma, salvar**. Fica rápido e honesto sobre a incerteza.
- Base de dados local importa: para o Brasil, usar a **TACO** (tabela brasileira) em vez de só a USDA.
- Custo: provavelmente é um modelo de visão chamado por API a cada foto. É preciso estimar o custo por foto e limitar no plano grátis.
- Pode ser diferencial: medir o volume com LiDAR em iPhones Pro, e um "prato de referência" ou a mão na foto como escala.
