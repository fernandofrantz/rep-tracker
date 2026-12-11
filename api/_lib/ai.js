// Conector de IA: um só ponto para falar com qualquer provedor.
// Trocar de provedor = mudar variáveis de ambiente na Vercel. Nenhum código do app muda.
//
// Variáveis:
//   AI_PROVIDER   ordem de uso, separada por vírgula. Ex.: "deepseek" ou "deepseek,anthropic" (o 2º é reserva se o 1º falhar).
//                 Se vazio, usa o primeiro provedor que tiver chave configurada, nesta ordem: deepseek, anthropic, openai, gemini, openrouter, compat.
//   AI_MODEL      modelo para o provedor principal (opcional; cada provedor também aceita a sua própria variável, abaixo).
//
// Provedores e suas chaves:
//   deepseek    DEEPSEEK_API_KEY    (modelo: DEEPSEEK_MODEL, padrão deepseek-flash)
//   anthropic   ANTHROPIC_API_KEY   (modelo: ANTHROPIC_MODEL, padrão claude-sonnet-5-5)
//   openai      OPENAI_API_KEY      (modelo: OPENAI_MODEL, obrigatório)
//   gemini      GEMINI_API_KEY      (modelo: GEMINI_MODEL, obrigatório)
//   openrouter  OPENROUTER_API_KEY  (modelo: OPENROUTER_MODEL, padrão deepseek/deepseek-v4.1-flash)
//   compat      AI_BASE_URL + AI_API_KEY (+ AI_COMPAT_MODEL): qualquer API compatível com a da OpenAI (Groq, Together, servidor próprio…)

const env = k => (process.env[k] || '').trim();
// aceita também nomes parecidos para a chave (ex.: DEEPSEEK_API ou DEEPSEEK_KEY no lugar de DEEPSEEK_API_KEY)
const keyOf = n => env(n + '_API_KEY') || env(n + '_API') || env(n + '_KEY');

// formato OpenAI (chat completions) — usado por DeepSeek, OpenAI, OpenRouter e compatíveis
async function openaiStyle({ url, key, model, prompt, image, maxTokens, extraHeaders = {}, extraBody = {} }) {
  const content = [{ type: 'text', text: prompt }];
  if (image) content.push({ type: 'image_url', image_url: { url: image.dataUrl } });
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key, ...extraHeaders },
    body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: 'user', content }], ...extraBody })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d.error && (d.error.message || d.error)) || 'HTTP ' + r.status);
  const c = d.choices?.[0];
  return { text: c?.message?.content || '', finish: c?.finish_reason || null };
}

const PROVIDERS = {
  deepseek: {
    key: () => keyOf('DEEPSEEK'), model: () => env('DEEPSEEK_MODEL') || 'deepseek-flash', vision: true,
    call: (o) => openaiStyle({ ...o, url: 'https://api.deepseek.com/chat/completions', extraBody: { thinking: { type: 'disabled' }, ...(o.json ? { response_format: { type: 'json_object' } } : {}) } })
  },
  anthropic: {
    key: () => keyOf('ANTHROPIC'), model: () => env('ANTHROPIC_MODEL') || 'claude-sonnet-5-5', vision: true,
    async call({ key, model, prompt, image, maxTokens }) {
      const content = [];
      if (image) content.push({ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.b64 } });
      content.push({ type: 'text', text: prompt });
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: 'user', content }] })
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d.error && d.error.message) || 'HTTP ' + r.status);
      return { text: (d.content || []).filter(c => c.type === 'text').map(c => c.text).join(''), finish: d.stop_reason || null };
    }
  },
  openai: {
    key: () => keyOf('OPENAI'), model: () => env('OPENAI_MODEL'), vision: true,
    call: (o) => openaiStyle({ ...o, url: 'https://api.openai.com/v1/chat/completions', extraBody: o.json ? { response_format: { type: 'json_object' } } : {} })
  },
  gemini: {
    key: () => keyOf('GEMINI'), model: () => env('GEMINI_MODEL'), vision: true,
    async call({ key, model, prompt, image, maxTokens }) {
      const parts = [{ text: prompt }];
      if (image) parts.push({ inline_data: { mime_type: image.mediaType, data: image.b64 } });
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: maxTokens } })
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d.error && d.error.message) || 'HTTP ' + r.status);
      return { text: (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''), finish: d.candidates?.[0]?.finishReason || null };
    }
  },
  openrouter: {
    key: () => keyOf('OPENROUTER'), model: () => env('OPENROUTER_MODEL') || 'deepseek/deepseek-v4.1-flash', vision: true,
    call: (o) => openaiStyle({ ...o, url: 'https://openrouter.ai/api/v1/chat/completions', extraHeaders: { 'X-Title': 'Rep Tracker' } })
  },
  compat: {
    key: () => env('AI_API_KEY') && env('AI_BASE_URL') ? env('AI_API_KEY') : '', model: () => env('AI_COMPAT_MODEL'), vision: true,
    call: (o) => openaiStyle({ ...o, url: env('AI_BASE_URL').replace(/\/+$/, '') + '/chat/completions' })
  }
};
const ORDER = ['deepseek', 'anthropic', 'openai', 'gemini', 'openrouter', 'compat'];

// lista de provedores que serão tentados, na ordem
function plan() {
  const wanted = env('AI_PROVIDER').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  const list = (wanted.length ? wanted : ORDER).filter(n => PROVIDERS[n] && PROVIDERS[n].key());
  return list.map((name, i) => ({ name, model: (i === 0 && env('AI_MODEL')) || PROVIDERS[name].model() }));
}

// status para a interface (nunca expõe chaves)
function status() {
  const p = plan();
  return { configurado: p.length > 0, provedor: p[0]?.name || null, modelo: p[0]?.model || null, reservas: p.slice(1).map(x => x.name) };
}

// pergunta com texto e, opcionalmente, uma imagem (data URL). Tenta cada provedor do plano até um responder.
async function ask({ prompt, image = null, maxTokens = 1200, json: wantJson = false }) {
  const p = plan();
  if (!p.length) { const e = new Error('Nenhum provedor de IA configurado (defina a chave de um provedor na Vercel, ex.: DEEPSEEK_API_KEY).'); e.code = 'NO_PROVIDER'; throw e }
  let img = null;
  if (image) {
    const m = String(image).match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
    if (!m) throw new Error('Imagem inválida: envie como data URL em base64.');
    img = { dataUrl: image, mediaType: m[1], b64: m[2] };
  }
  const errors = [];
  for (const { name, model } of p) {
    const prov = PROVIDERS[name];
    if (!model) { errors.push(`${name}: defina o modelo (${name.toUpperCase()}_MODEL)`); continue }
    if (img && !prov.vision) { errors.push(`${name}: não aceita imagens`); continue }
    for (let tent = 1; tent <= (wantJson ? 2 : 1); tent++) {
      try {
        const { text, finish } = await prov.call({ key: prov.key(), model, prompt, image: img, maxTokens, json: wantJson });
        if (!wantJson) return { text, provider: name, model };
        try { return { text, data: json(text), provider: name, model } }
        catch (_) {
          const why = !String(text).trim() ? 'resposta vazia' : finish === 'length' ? 'resposta cortada (limite de tokens)' : 'não veio JSON';
          errors.push(`${name}: ${why}${finish ? ' [' + finish + ']' : ''}${String(text).trim() ? ' · início: ' + String(text).trim().slice(0, 80) : ''}`);
          console.error('[ai] JSON inválido', name, model, finish, String(text).slice(0, 300));
        }
      } catch (e) { errors.push(`${name}: ${e.message || e}`); break }
    }
  }
  throw new Error('Todos os provedores falharam: ' + errors.join(' | '));
}

// extrai o primeiro objeto JSON de uma resposta de texto
function json(text) {
  const s = String(text).replace(/```(?:json)?/g, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('A IA não devolveu JSON.');
  return JSON.parse(s.slice(a, b + 1));
}

module.exports = { ask, json, status, plan, PROVIDERS };
