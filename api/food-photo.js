// Função serverless da Vercel: recebe a foto de um prato e devolve os alimentos estimados.
// Precisa da variável de ambiente ANTHROPIC_API_KEY no projeto da Vercel.
// Opcional: ANTHROPIC_MODEL (padrão: claude-sonnet-5-5).
const PROMPT = `Você é um nutricionista brasileiro. Olhe a foto e identifique cada alimento do prato.
Para cada um, estime a porção em gramas e os valores nutricionais dessa porção, usando como referência a Tabela Brasileira de Composição de Alimentos (TACO) quando possível.
Responda APENAS com JSON válido, sem texto antes ou depois, neste formato:
{"itens":[{"nome":"Arroz branco cozido","gramas":150,"kcal":192,"proteina":3.8,"carboidrato":42,"gordura":0.3}],"observacao":"frase curta sobre a incerteza, se houver"}
Se não houver comida na foto, responda {"itens":[],"observacao":"Não encontrei comida na foto."}.`;

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Use POST' }); return }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) { res.status(503).json({ error: 'Análise por foto não configurada: falta a chave ANTHROPIC_API_KEY na Vercel.' }); return }
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const m = String(body.image || '').match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
  if (!m) { res.status(400).json({ error: 'Envie a foto como data URL (JPEG, PNG ou WebP).' }); return }
  if (m[2].length > 6_000_000) { res.status(413).json({ error: 'Foto grande demais.' }); return }
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
        max_tokens: 1200,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
          { type: 'text', text: PROMPT }
        ] }]
      })
    });
    const data = await r.json();
    if (!r.ok) { res.status(502).json({ error: 'Falha no modelo de visão: ' + ((data.error && data.error.message) || r.status) }); return }
    const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    const j = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    let out; try { out = JSON.parse(j) } catch (_) { res.status(502).json({ error: 'Resposta do modelo veio em formato inesperado.' }); return }
    res.status(200).json({ itens: Array.isArray(out.itens) ? out.itens.slice(0, 15) : [], observacao: String(out.observacao || '').slice(0, 300) });
  } catch (e) {
    res.status(500).json({ error: 'Erro ao analisar a foto: ' + String(e.message || e) });
  }
};
