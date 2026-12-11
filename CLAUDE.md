# Instruções para agentes

- O contexto do produto fica em `docs/`. Comece por `docs/README.md` e leia só os arquivos que a tarefa pedir.
- Idioma do projeto: português do Brasil (textos da interface, documentos e mensagens de commit).
- Deploy: todo push na `main` publica na Vercel (https://rep-tracker-mu.vercel.app).
- Antes de alterar a detecção (`app.js`), leia `docs/prototipo/estado-atual.md`. Teste com `index.html?debug` no Playwright, usando vídeos em WebM.
- Qualquer chamada a modelo de IA no servidor passa por `api/_lib/ai.js` (ver `docs/tecnico/conector-ia.md`). Nunca chame um provedor direto.
- Novas decisões de produto vão para `docs/produto/`; bugs vão para `docs/prototipo/bugs-conhecidos.md`.
