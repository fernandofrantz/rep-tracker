# Conector de IA (`api/_lib/ai.js`)

Ponto único do servidor para falar com modelos de IA. Para **trocar o provedor**, mude as variáveis de ambiente na Vercel (Settings → Environment Variables) e faça um novo deploy. Nenhum código do app muda.

## Como escolher o provedor

| Variável | Para quê |
|---|---|
| `AI_PROVIDER` | Ordem de uso, separada por vírgula. Ex.: `deepseek` ou `deepseek,anthropic`. Os seguintes servem de **reserva**: se o primeiro falhar, o próximo é tentado. Se ficar vazia, vale o primeiro provedor com chave, na ordem deepseek → anthropic → openai → gemini → openrouter → compat |
| `AI_MODEL` | Troca o modelo do provedor principal (opcional) |

## Provedores

| Nome | Chave | Modelo (variável · padrão) |
|---|---|---|
| `deepseek` | `DEEPSEEK_API_KEY` | `DEEPSEEK_MODEL` · `deepseek-flash` |
| `anthropic` | `ANTHROPIC_API_KEY` | `ANTHROPIC_MODEL` · `claude-sonnet-5-5` |
| `openai` | `OPENAI_API_KEY` | `OPENAI_MODEL` · **obrigatório** |
| `gemini` | `GEMINI_API_KEY` | `GEMINI_MODEL` · **obrigatório** |
| `openrouter` | `OPENROUTER_API_KEY` | `OPENROUTER_MODEL` · `deepseek/deepseek-v4.1-flash` |
| `compat` | `AI_BASE_URL` + `AI_API_KEY` | `AI_COMPAT_MODEL` — qualquer API no formato da OpenAI (Groq, Together, servidor próprio…) |

O nome da chave também pode terminar em `_API` ou `_KEY` (ex.: `DEEPSEEK_API`), além de `_API_KEY`. Na Vercel deste projeto a chave está como `DEEPSEEK_API`.

Os nomes de modelo mudam com o tempo: confira o atual na documentação de cada provedor.

## Uso no código

```js
const ai = require('./_lib/ai');
const r = await ai.ask({ prompt: '...', image: dataUrlOpcional, maxTokens: 1200 });
// r = { text, provider, model }
const obj = ai.json(r.text);   // extrai o JSON da resposta
ai.status();                   // { configurado, provedor, modelo, reservas } — nunca expõe chaves
```

## Endpoints que usam o conector

- `POST /api/food-photo` — foto do prato → `{ itens, observacao, provedor, modelo }`
- `GET /api/ai-status` — provedor ativo (aparece em Perfil → "IA da foto do prato")

## Adicionar um provedor novo

Em `PROVIDERS`, crie uma entrada com `key()`, `model()`, `vision` e `call({ key, model, prompt, image, maxTokens })` devolvendo o texto. Se a API for no formato da OpenAI, basta usar `openaiStyle` com a URL. Coloque o nome em `ORDER` e na tabela acima.

## Testes

`/tmp/ai_test.js` (feito na criação) simula todos os provedores com `fetch` falso: formato de cada chamada, envio da imagem, leitura do JSON, reserva quando um cai, erros de configuração e status sem chaves. Os 14 casos passaram.

## Respostas em JSON (ex.: foto do prato)

`ai.ask({ prompt, image, json: true })` devolve `data` já lido. No DeepSeek o conector desliga o modo de raciocínio (`thinking: {type: 'disabled'}`, ele vem ligado por padrão e gastava o limite de tokens antes do JSON) e pede `response_format: json_object`; na OpenAI também pede `json_object`. Se a resposta vier vazia ou quebrada, tenta mais uma vez e depois passa para o próximo provedor. O erro mostra o motivo (vazia, cortada, não veio JSON) e o log da Vercel mostra o começo da resposta.
