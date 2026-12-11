// Diz qual provedor de IA está ativo (sem expor chaves). Usado pela tela de Perfil.
const ai = require('./_lib/ai');
module.exports = (req, res) => { res.setHeader('cache-control', 'no-store'); res.status(200).json(ai.status()) };
