/* Equilíbrio muscular e recordes no app do aluno. O mapa do corpo (BODY, bodyMap) vem do protótipo (shell.js, aba Evolução);
   lá os exercícios eram ids da biblioteca local, aqui são nomes da ficha, então o músculo sai do nome. */
(() => {
'use strict';
const AL = window.AL, { esc } = AL;
const MUSCLES = [['peito', 'Peito'], ['costas', 'Costas'], ['ombros', 'Ombros'], ['biceps', 'Bíceps'], ['triceps', 'Tríceps'], ['abdomen', 'Abdômen'], ['quadriceps', 'Quadríceps'], ['posteriores', 'Posteriores'], ['gluteos', 'Glúteos'], ['panturrilhas', 'Panturrilhas']];
const BODY = {
  front: [['costas', 'M90 64 C80 66 70 70 62 76 L90 76 Z'], ['ombros', 'M62 76 C48 78 42 92 44 112 C50 104 58 98 68 96 C72 88 70 80 62 76 Z'],
    ['peito', 'M70 80 C80 76 94 76 99 80 L99 112 C90 118 76 117 67 108 C64 98 65 88 70 80 Z'], ['biceps', 'M44 114 C40 128 40 144 45 156 C51 154 56 148 57 138 C59 126 57 114 52 106 Z'],
    ['', 'M44 160 C40 176 38 192 40 208 L50 208 C55 192 58 176 57 160 Z'], ['', 'M40 211 C38 220 40 228 46 230 C51 228 52 220 50 211 Z'],
    ['abdomen', 'M86 117 h12 v20 h-12 Z'], ['abdomen', 'M86 140 h12 v20 h-12 Z'], ['abdomen', 'M86 163 h12 v22 h-12 Z'], ['abdomen', 'M67 112 C70 130 72 152 76 176 L83 188 L83 118 C77 118 72 116 67 112 Z'],
    ['', 'M76 190 L99 194 L99 214 C90 212 81 206 76 200 Z'], ['quadriceps', 'M75 204 C66 232 66 264 72 292 C78 298 88 298 95 291 C99 264 99 232 97 216 C90 213 82 209 75 204 Z'],
    ['', 'M75 304 C70 330 72 356 77 380 L89 380 C93 356 95 330 93 304 C88 308 80 308 75 304 Z'], ['', 'M77 383 C74 392 76 400 84 402 L92 402 C94 394 92 386 89 383 Z']],
  back: [['costas', 'M100 56 C92 62 78 70 64 76 C78 82 92 94 100 108 Z'], ['ombros', 'M62 76 C48 78 42 92 44 112 C50 104 58 98 68 96 C72 88 70 80 62 76 Z'],
    ['costas', 'M69 98 C66 122 72 148 86 170 L99 175 L99 112 C90 104 79 99 69 98 Z'], ['triceps', 'M44 114 C40 128 40 144 45 156 C51 154 56 148 57 138 C59 126 57 114 52 106 Z'],
    ['', 'M44 160 C40 176 38 192 40 208 L50 208 C55 192 58 176 57 160 Z'], ['', 'M40 211 C38 220 40 228 46 230 C51 228 52 220 50 211 Z'], ['costas', 'M86 176 L99 178 L99 190 L80 188 Z'],
    ['gluteos', 'M78 190 C70 204 72 222 85 228 C95 230 99 222 99 212 L99 192 Z'], ['posteriores', 'M75 230 C68 254 70 278 76 296 C82 300 90 300 95 294 C99 272 99 248 97 230 C90 232 82 232 75 230 Z'],
    ['panturrilhas', 'M75 304 C66 322 68 346 76 362 C82 366 90 364 93 356 C97 338 95 320 90 304 C85 308 80 308 75 304 Z'], ['', 'M77 364 L89 364 L89 381 L77 381 Z'], ['', 'M77 383 C74 392 76 400 84 402 L92 402 C94 394 92 386 89 383 Z']]
};
function bodyMap(ms, max) {
  const paint = m => {
    const ratio = (ms[m] || 0) / max;
    if (!ratio) return 'class="unlogged" fill="var(--cream)" stroke="var(--ink)" stroke-opacity=".25"';
    if (ratio < .3) return 'class="low" fill="var(--sun)" fill-opacity=".4" stroke="var(--coral)" stroke-dasharray="3 2"';
    if (ratio >= 1) return 'class="reached" fill="var(--mint)" stroke="var(--ink)"';
    return `class="training" fill="var(--blue)" fill-opacity="${ratio.toFixed(2)}" stroke="var(--blue)"`;
  };
  const shape = ([m, d]) => m
    ? `<path d="${d}" data-m="${m}" ${paint(m)}/>`
    : `<path d="${d}" class="structure"/>`;
  const fig = (list, ox) => { const half = list.map(shape).join(''); return `<g transform="translate(${ox} 0)"><ellipse cx="100" cy="33" rx="16" ry="20" class="structure"/><path d="M92 50 h16 l2 16 h-20 Z" class="structure"/>${half}<g transform="translate(200 0) scale(-1 1)">${half}</g></g>` };
  return `<svg viewBox="0 0 420 426" class="bodymap" role="img" aria-label="Mapa dos músculos treinados">${fig(BODY.front, 0)}${fig(BODY.back, 220)}
    <text x="100" y="422" text-anchor="middle" style="fill:var(--mut);font-size:13px;font-weight:650;letter-spacing:.08em">FRENTE</text><text x="320" y="422" text-anchor="middle" style="fill:var(--mut);font-size:13px;font-weight:650;letter-spacing:.08em">COSTAS</text></svg>`;
}

const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// nome do exercício → músculos (1 = principal, .5 = auxiliar), na ordem: o primeiro que casar vale (mesmos pesos do MUS do protótipo)
const MUS = [
  [/panturrilha|gemeos/, { panturrilhas: 1 }], [/triceps/, { triceps: 1 }], [/crucifixo inverso|remada alta|encolhimento/, { ombros: 1, costas: .5 }],
  [/leg ?press|hack/, { quadriceps: 1, gluteos: .5 }], [/extensora|adutora/, { quadriceps: 1 }], [/flexora/, { posteriores: 1 }],
  [/stiff|romeno/, { posteriores: 1, gluteos: .5, costas: .5 }], [/\bterra\b/, { costas: 1, posteriores: 1, gluteos: 1 }],
  [/salto/, { quadriceps: 1, gluteos: 1, panturrilhas: .5 }], [/agachamento|afundo|bulgaro|passada|avanco|squat/, { quadriceps: 1, gluteos: 1, posteriores: .5 }],
  [/pelvica|gluteo|abdutora|abducao|coice/, { gluteos: 1, posteriores: .5 }],
  [/back ?lever/, { costas: 1, ombros: 1, biceps: .5, abdomen: .5 }], [/parada de mao|handstand/, { ombros: 1, triceps: .5, abdomen: .5 }],
  [/crucifixo|crossover|peck|voador/, { peito: 1 }], [/supino|\bflexao\b|push ?up/, { peito: 1, triceps: .5, ombros: .5 }],
  [/puxada|remada|serrote|barra fixa|pulldown|pull ?up|pullover/, { costas: 1, biceps: .5 }],
  [/desenvolvimento|elevacao (lateral|frontal)|face ?pull|militar|arnold/, { ombros: 1 }],
  [/rosca|biceps/, { biceps: 1 }], [/paralela|mergulho|frances|testa/, { triceps: 1 }],
  [/prancha|abdominal|elevacao de pernas|crunch|canivete|dead ?bug/, { abdomen: 1 }]
];
const musFor = name => { const n = fold(name); const m = MUS.find(([re]) => re.test(n)); return m ? m[1] : null; };
const num = v => { const m = String(v ?? '').replace(',', '.').match(/\d+(\.\d+)?/); return m ? +m[0] : null; };
const workouts = me => (((me.activity || {}).events) || []).filter(e => e.kind === 'workout' && e.detail && Array.isArray(e.detail.exercises_done));

// séries por músculo nos últimos N dias (auxiliar conta meia)
function muscleSets(me, days) {
  const since = Date.now() - days * 864e5, out = {};
  for (const w of workouts(me)) {
    if (new Date(w.at).getTime() < since) continue;
    for (const x of w.detail.exercises_done) for (const [m, f] of Object.entries(musFor(x.name) || {})) out[m] = (out[m] || 0) + f * (num(x.sets_done) || 1);
  }
  return out;
}
// maior carga por exercício e 1RM estimado (Epley), como no protótipo
function records(me) {
  const r = {};
  for (const w of workouts(me)) for (const x of w.detail.exercises_done) {
    const kg = num(x.load), reps = num(x.reps); if (!kg) continue;
    const e1 = reps ? kg * (1 + reps / 30) : null, k = fold(x.name).trim(), cur = r[k];
    if (!cur || kg > cur.kg || (kg === cur.kg && (e1 || 0) > (cur.e1 || 0))) r[k] = { name: x.name, kg, reps, e1, at: w.at };
  }
  return Object.values(r).sort((a, b) => b.kg - a.kg);
}
AL.muscleSets = muscleSets; AL.records = records; AL.musFor = musFor;

let view = 'musc', days = 7;
const fmt = v => String(Math.round(v * 10) / 10).replace('.', ',');
AL.corpoCard = me => {
  if (!workouts(me).length) return '';
  const tab = (k, l) => '<button class="tab" role="tab" data-cv="' + k + '" aria-selected="' + (view === k) + '">' + l + '</button>';
  let body;
  if (view === 'musc') {
    const ms = muscleSets(me, days), tgt = days === 7 ? 10 : 40, mx = Math.max(tgt, ...Object.values(ms));
    const low = MUSCLES.filter(([m]) => (ms[m] || 0) < tgt * .3).map(x => x[0]);
    const lows = MUSCLES.filter(([m]) => low.includes(m)).map(x => x[1]);
    body = '<div class="tabs mini" role="tablist">' + [7, 30].map(d => '<button class="tab" data-cd="' + d + '" aria-selected="' + (days === d) + '">' + d + ' dias</button>').join('') + '</div>' +
      bodyMap(ms, tgt) +
      '<div class="lg"><span><i class="unlogged"></i>sem registro</span><span><i class="low"></i>abaixo de 30%</span><span><i class="fr"></i>em progresso</span><span><i class="met"></i>referência atingida</span></div>' +
      '<div class="musc-list">' + MUSCLES.map(([m, l]) => '<div class="musc"><span>' + l + '</span><b class="num">' + fmt(ms[m] || 0) + '</b><i class="' + (ms[m] >= tgt ? 'met' : ms[m] < tgt * .3 ? 'cd' : 'fr') + '" style="width:' + Math.min(100, (ms[m] || 0) / mx * 100).toFixed(0) + '%"></i></div>').join('') + '</div>' +
      '<p class="plan-notes">Séries por grupo (exercício auxiliar conta meia). Referência: umas ' + tgt + ' séries ' + (days === 7 ? 'por semana' : 'por mês') + ' pra cada grupo.' +
      (lows.length && lows.length < MUSCLES.length ? ' Pouco treinado: <b>' + esc(lows.join(', ')) + '</b>.' : '') + '</p>';
  } else {
    const r = records(me).slice(0, 8);
    body = r.length ? '<div class="recs">' + r.map(x => '<div class="rec"><div><b>' + esc(x.name) + '</b><span>' + (x.e1 ? '1RM estimado ' + fmt(x.e1) + ' kg' : '') + '</span></div><span class="num">' + fmt(x.kg) + '<small> kg</small></span></div>').join('') + '</div>'
      : '<p class="empty">Registra a carga dos exercícios e os recordes aparecem aqui.</p>';
  }
  return '<section class="card rise" style="--k:7" id="corpo"><div class="card-h"><div><span class="lbl">Meu corpo</span></div></div>' +
    '<div class="tabs" role="tablist">' + tab('musc', 'Equilíbrio muscular') + tab('rec', 'Recordes') + '</div>' + body + '</section>';
};
document.addEventListener('click', ev => {
  const b = ev.target.closest('#corpo [data-cv], #corpo [data-cd]'); if (!b) return;
  if (b.dataset.cv) view = b.dataset.cv; else days = +b.dataset.cd;
  const old = document.getElementById('corpo'), tmp = document.createElement('div');
  tmp.innerHTML = AL.corpoCard(AL.state.me); const nu = tmp.firstChild; nu.classList.remove('rise'); old.replaceWith(nu);
});
})();
