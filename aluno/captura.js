/* Captura pela câmera no app do aluno. Reaproveita o motor do protótipo (index.html + app.js + coach.js)
   num iframe com ?embed=aluno: as séries contadas voltam pro exercício da ficha. */
(() => {
'use strict';
const AL = window.AL, { $, esc, toast } = AL;
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// nome do exercício da ficha → motor do app.js (os mesmos valores do seletor da câmera)
const ENGINES = [[/back ?lever/, 'backlever'], [/parada de mao|handstand/, 'parada-mao'], [/barra fixa|pull ?up|chin ?up/, 'barra-fixa'],
  [/\bflexao\b|push ?up/, 'flexao'], [/leg ?press/, 'legpress'], [/supino|bench/, 'bench'], [/rosca|curl\b/, 'curl'],
  [/agachamento.*salto|salto/, 'jump'], [/agachamento|squat/, 'squat']];
const engineFor = name => { const n = fold(name); const m = ENGINES.find(([re]) => re.test(n)); return m ? m[1] : null; };
const DEBUG = /[?&]debug/.test(location.search); // lido no carregamento: o login limpa a URL
const CAM = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';

AL.camBtn = (e, i) => engineFor(e.name) ? '<button type="button" class="vid none" data-cam="' + i + '" aria-label="Contar ' + esc(e.name) + ' pela câmera">' + CAM + '<span>Câmera</span></button>' : '';

// Séries da câmera → linha do exercício: séries feitas, menor nº de reps (o servidor lê o 1º número) e carga.
function entryFrom(e, sets, thr, prev = {}) {
  const reps = sets.filter(s => !s.hold).map(s => s.reps.length), secs = sets.filter(s => s.hold).map(s => Math.round(s.hold.dur));
  const scores = sets.map(s => s.hold ? s.hold.score : (q => q.length ? Math.round(q.reduce((a, b) => a + b, 0) / q.length) : null)(s.reps.map(r => r.qa && r.qa.score).filter(v => v != null))).filter(v => v != null);
  const kg = sets.map(s => s.kg).filter(v => v !== '' && v != null).pop();
  const cam = { reps, valid: sets.filter(s => !s.hold).reduce((t, s) => t + s.reps.filter(r => r.min <= thr(s.ex)).length, 0) };
  if (secs.length) cam.secs = secs;
  if (scores.length) cam.score = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  return { name: e.name, sets_done: String(sets.length), reps: reps.length ? String(Math.min(...reps)) : secs.length ? Math.min(...secs) + 's' : '', load: kg != null ? String(kg) : (prev.load || e.load || ''), cam };
}
AL.camEntry = entryFrom; AL.camEngine = engineFor;

function open(i, file) {
  const { day } = AL.ctx(), e = day && day.exercises[i], key = e && engineFor(e.name);
  if (!key) return;
  const ifr = document.createElement('iframe');
  ifr.className = 'camf'; ifr.title = 'Câmera · ' + e.name; ifr.allow = 'camera; microphone; screen-wake-lock';
  ifr.src = '/index.html?embed=aluno' + (DEBUG ? '&debug' : '');
  const close = () => { ifr.remove(); document.body.classList.remove('cam-on'); };
  ifr.onload = () => {
    const w = ifr.contentWindow;
    const theme = w.document.createElement('link');
    theme.rel = 'stylesheet';
    theme.href = '/aluno/captura-embed.css';
    w.document.head.appendChild(theme);
    w.camTarget = () => ({ ex: key });
    w.onCameraClosed = close;
    w.onCameraSets = sets => {
      const keep = sets.filter(s => !s.skip);
      if (!keep.length) { close(); return true; }
      const st = AL.state;
      st.done[i] = entryFrom(e, keep, w.RT.thr, st.done[i]);
      close(); AL.rerenderTrain();
      toast(keep.length + (keep.length === 1 ? ' série contada' : ' séries contadas') + ' · ' + e.name);
      return true;
    };
    if (file) {
      const inp = w.document.getElementById('file'), dt = new w.DataTransfer();
      dt.items.add(file); inp.files = dt.files; inp.dispatchEvent(new w.Event('change'));
    } else w.RT.startCamera(key);
  };
  document.body.classList.add('cam-on');
  document.body.appendChild(ifr);
}

function sheet(i) {
  const { day } = AL.ctx(), e = day && day.exercises[i]; if (!e) return;
  const sh = document.createElement('div'); sh.className = 'sheet'; sh.id = 'camSheet';
  sh.innerHTML = '<div class="box" role="dialog" aria-modal="true"><h2>' + esc(e.name) + '</h2>' +
    '<p>Apoia o celular e deixa o corpo inteiro no quadro.</p>' +
    '<p class="mut">A câmera conta as repetições. No fim, tu confere as séries e a carga.</p>' +
    '<div class="cam-acts"><button type="button" class="btn pri full" id="camLive">Abrir câmera ↗</button>' +
    '<label class="btn full" id="camVidL">Analisar um vídeo<input type="file" accept="video/*" id="camFile" hidden></label></div></div>';
  document.body.appendChild(sh);
  const onKey = ev => { if (ev.key === 'Escape') shut(); };
  const shut = () => { document.removeEventListener('keydown', onKey); sh.classList.add('out'); setTimeout(() => sh.remove(), 280); };
  document.addEventListener('keydown', onKey);
  sh.onclick = ev => { if (ev.target === sh) shut(); };
  $('#camLive', sh).onclick = () => { sh.remove(); open(i); };
  $('#camFile', sh).onchange = ev => { const f = ev.target.files[0]; if (!f) return; sh.remove(); open(i, f); };
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-cam]'); if (!b) return;
  ev.stopPropagation(); sheet(+b.dataset.cam);
});
})();
