# Contexto do projeto — leia isto primeiro

Pasta de contexto para quem for trabalhar no projeto (pessoas ou IA). Leia **só o que a tarefa precisar**.

| Arquivo | Quando ler |
|---|---|
| `produto/visao.md` | Sempre que for decidir algo de produto. O que é o app, para quem e quais os pilares |
| `produto/experiencia.md` | Organização das telas, botão único de treinar, módulos que a pessoa liga e desliga |
| `produto/usuarios-e-papeis.md` | Contas, coach ↔ aluno, permissões, modelo de dados |
| `produto/visao-personal.md` | MVP da visão do personal (cadastro, alunos, heatmap, anamnese por CSV): fluxo, dados, o que é falso e próximos passos |
| `produto/modalidades.md` | Musculação agora, depois CrossFit (WODs, rodadas) e calistenia (isometrias, progressões) |
| `produto/social.md` | Ideia de rede social estilo GymRats (grupos, feed, treinar com amigos) |
| `produto/features.md` | O que existe, o que é parcial e o que falta (status por feature) |
| `roadmap.md` | Ordem proposta das próximas fases |
| `prototipo/estado-atual.md` | Antes de mexer no código: mapa do `app.js`, dados e como testar |
| `prototipo/bugs-conhecidos.md` | Bugs abertos, com hipóteses e correções propostas |
| `tecnico/conector-ia.md` | Como trocar o provedor de IA (DeepSeek, Anthropic, OpenAI, Gemini, OpenRouter…) e usar o conector no código |
| `pesquisa/fitfolio.md` | Referência principal de produto: tudo o que o Fitfolio faz |
| `pesquisa/concorrentes-coach.md` | Referências para o lado do personal (TrueCoach, Everfit, Trainerize, MFIT) |
| `pesquisa/nutricao-por-foto.md` | Referências para calorias por foto |

## Resumo em 6 linhas

1. Produto: tracker geral de treino, dieta, corpo e bem-estar, inspirado no Fitfolio (brasileiro).
2. Dois papéis: **pessoa física** e **coach/personal**; a pessoa pode se vincular a um coach.
3. Diferenciais: **treino pela câmera** (contar repetições, separar séries) e **calorias por foto**.
4. O Fitfolio não tem lado coach nem câmera de treino: esse é o nosso espaço.
5. Modalidades: musculação agora, CrossFit depois e calistenia em seguida.
6. Hoje: web app (PWA) na Vercel com abas, treino com câmera opcional, nutrição (TACO + foto), evolução (treinos e corpo), módulos configuráveis e coach por links; dados no aparelho, sem contas na nuvem.
