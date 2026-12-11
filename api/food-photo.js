// Foto do prato → alimentos estimados. O provedor de IA é escolhido pelo conector (api/_lib/ai.js).
const ai = require('./_lib/ai');

const PROMPT = `Você é um nutricionista brasileiro. Olhe a foto e identifique cada alimento do prato.
Para cada um, estime a porção em gramas e os valores nutricionais dessa porção, usando como referência a Tabela Brasileira de Composição de Alimentos (TACO) quando possível.
Responda APENAS com JSON válido, sem texto antes ou depois, neste formato:
{"itens":[{"nome":"Arroz branco cozido","gramas":150,"kcal":192,"proteina":3.8,"carboidrato":42,"gordura":0.3}],"observacao":"frase curta sobre a incerteza, se houver"}
Se não houver comida na foto, responda {"itens":[],"observacao":"Não encontrei comida na foto."}.`;

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Use POST' }); return }
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const image = String(body.image || '');
  if (!/^data:image\/(jpeg|png|webp|gif);base64,/.test(image)) { res.status(400).json({ error: 'Envie a foto como data URL (JPEG, PNG ou WebP).' }); return }
  if (image.length > 6_000_000) { res.status(413).json({ error: 'Foto grande demais.' }); return }
  try {
    const r = await ai.ask({ prompt: PROMPT, image });
    let out; try { out = ai.json(r.text) } catch (_) { res.status(502).json({ error: 'Resposta da IA veio em formato inesperado.' }); return }
    res.status(200).json({ itens: Array.isArray(out.itens) ? out.itens.slice(0, 15) : [], observacao: String(out.observacao || '').slice(0, 300), provedor: r.provider, modelo: r.model });
  } catch (e) {
    res.status(e.code === 'NO_PROVIDER' ? 503 : 502).json({ error: String(e.message || e) });
  }
};
