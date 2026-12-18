/* App do aluno — vídeos de "como fazer" dos exercícios.
   Com vídeo: botão ▶ "Ver vídeo" abre o player num bottom sheet.
   Sem vídeo: botão apagado com "?" abre "Ainda não tem vídeo desse exercício" + "Pedir vídeo ao personal". */
(() => {
'use strict';
const AL = window.AL;
const { $, esc, ic, api, toast } = AL;
const sid = () => (AL.state.me && AL.state.me.student && AL.state.me.student.id) || 0;
const asked = () => { try { return JSON.parse(localStorage.getItem('rt_' + sid() + '_video_req') || '{}'); } catch { return {}; } };
const markAsked = n => { try { const a = asked(); a[n.toLowerCase()] = 1; localStorage.setItem('rt_' + sid() + '_video_req', JSON.stringify(a)); } catch {} };
const wasAsked = e => !!e.video_requested || !!asked()[String(e.name).toLowerCase()];

const PLAY = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';

AL.videoBtn = e => {
  const name = esc(e.name);
  if (e.video_url) return `<button type="button" class="vid has" data-vid="${name}" aria-label="Ver vídeo de ${name}">${PLAY}<span>Ver vídeo</span></button>`;
  const done = wasAsked(e);
  return `<button type="button" class="vid none${done ? ' sent' : ''}" data-vid="${name}" aria-label="${name}: ainda sem vídeo${done ? ', pedido enviado' : ''}"><span class="vq">${done ? '✓' : '?'}</span><span>${done ? 'Pedido enviado' : 'Ver vídeo'}</span></button>`;
};

function sheet(html) {
  document.querySelectorAll('.vsheet').forEach(s => s.remove());
  const sh = document.createElement('div');
  sh.className = 'sheet vsheet';
  sh.innerHTML = '<div class="box vbox" role="dialog" aria-modal="true">' + html + '</div>';
  document.body.appendChild(sh);
  const close = () => { const v = sh.querySelector('video'); if (v) v.pause(); sh.classList.add('out'); setTimeout(() => sh.remove(), 280); document.removeEventListener('keydown', onKey); };
  const onKey = ev => { if (ev.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  sh.onclick = ev => { if (ev.target === sh) close(); };
  sh.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
  sh._close = close;
  return sh;
}

AL.openSwap = async (plan, day, index, e, onSwap) => {
  const sh = sheet('<div class="vh"><div><h2>Trocar exercício</h2><p>' + esc(e.name) + '</p></div><button class="iconbtn" data-close aria-label="Fechar">' + ic('x') + '</button></div>' +
    '<div class="swap-form"><label class="field"><span class="lbl">Alternativas do mesmo grupo</span><input type="search" placeholder="Buscar exercício" disabled></label>' +
    '<div class="swap-list" aria-live="polite">Buscando alternativas…</div>' +
    '<button class="btn pri full" data-confirm disabled>Confirmar troca ↗</button>' +
    '<label class="field"><span class="lbl">Motivo · opcional</span><input type="text" maxlength="500" placeholder="Conte ao personal"></label>' +
    '<button class="btn full" data-request>Pedir troca ao personal</button>' +
    '<small>Ao pedir, sua ficha continua igual.</small><div role="alert"></div></div>');
  const search = sh.querySelector('[type=search]'), list = sh.querySelector('.swap-list');
  const confirm = sh.querySelector('[data-confirm]'), request = sh.querySelector('[data-request]');
  const error = sh.querySelector('[role=alert]');
  let selected = '', saving = false;
  async function send(ask) {
    if (saving || (!ask && !selected)) return;
    saving = true;
    confirm.disabled = request.disabled = true;
    error.textContent = '';
    try {
      const body = { day, index, exercise: e.name, request: ask, reason: sh.querySelector('[type=text]').value.trim() };
      if (!ask) body.to = selected;
      const result = await api('/student/plans/' + plan + '/trocar', { method: 'POST', body });
      sh._close();
      if (!ask) onSwap(result.exercise);
      toast(ask ? 'Pedido enviado ao personal.' : 'Exercício trocado. Avisamos teu personal.');
    } catch (err) {
      error.textContent = err.message;
      saving = request.disabled = false;
      confirm.disabled = !selected;
    }
  }
  confirm.onclick = () => send(false);
  request.onclick = () => send(true);
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  try {
    const options = await api('/student/exercicios-alternativas?nome=' + encodeURIComponent(e.name));
    if (!options.length) {
      list.textContent = 'Sem alternativas disponíveis. Você pode pedir uma troca.';
      confirm.hidden = search.parentElement.hidden = true;
      return;
    }
    search.disabled = false;
    search.oninput = () => {
      const hits = options.filter(n => norm(n).includes(norm(search.value.trim())));
      selected = '';
      confirm.disabled = true;
      list.innerHTML = hits.map(n => '<label><input type="radio" name="alternative" value="' + esc(n) + '">' + esc(n) + '</label>').join('') || 'Nenhum exercício encontrado.';
    };
    list.onchange = ev => { selected = ev.target.value; confirm.disabled = saving; };
    search.oninput();
  } catch {
    list.textContent = 'Não consegui carregar as alternativas. Você ainda pode pedir uma troca.';
    confirm.hidden = search.parentElement.hidden = true;
  }
};

function findEx(name) {
  const c = AL.ctx && AL.ctx(); const d = c && c.day;
  return d && d.exercises.find(e => e.name === name);
}

function openVideo(e) {
  const sh = sheet('<div class="vh"><div><span class="lbl">Como fazer</span><h2>' + esc(e.name) + '</h2></div><button class="iconbtn" data-close aria-label="Fechar">' + ic('x') + '</button></div>' +
    '<div class="vplayer"><video controls playsinline preload="metadata"' + (e.video_thumb ? ' poster="' + esc(e.video_thumb) + '"' : '') + ' src="' + esc(e.video_url) + '"></video></div>' +
    (e.notes ? '<p class="vnote">' + esc(e.notes) + '</p>' : '') +
    '<button class="btn full" data-close>Fechar</button>');
  const v = sh.querySelector('video');
  v.onerror = () => { sh.querySelector('.vplayer').innerHTML = '<div class="vfail">Não consegui carregar o vídeo agora. Tenta de novo mais tarde.</div>'; };
}

function openAsk(e) {
  const done = wasAsked(e);
  const trainer = AL.state.me.trainer && AL.state.me.trainer.name ? AL.first(AL.state.me.trainer.name) : 'teu personal';
  const sh = sheet('<div class="vempty"><span class="vq big">?</span></div>' +
    '<h2 style="text-align:center">Ainda não tem vídeo desse exercício</h2>' +
    '<p style="text-align:center">' + esc(e.name) + '. ' + (done ? 'Teu pedido já foi para ' + esc(trainer) + '.' : 'Pede para ' + esc(trainer) + ' gravar ou mandar o vídeo de como fazer.') + '</p>' +
    (e.notes ? '<p class="vnote">' + esc(e.notes) + '</p>' : '') +
    (done ? '<button class="btn full sent" disabled>Pedido enviado ✓</button>' : '<button class="btn pri full" id="vAsk">Pedir vídeo ao personal</button>') +
    '<button class="btn full" data-close style="margin-top:10px">Fechar</button>');
  const b = sh.querySelector('#vAsk');
  if (b) b.onclick = async () => {
    b.disabled = true; b.textContent = 'Enviando…';
    try {
      try { await api('/student/exercises/' + (e.exercise_id || 0) + '/pedir-video', { method: 'POST', body: { name: e.name } }); }
      catch (err) { if (err.status !== 404 && err.status !== 405) throw err; }
      markAsked(e.name); e.video_requested = true;
      b.className = 'btn full sent'; b.textContent = 'Pedido enviado ✓';
      toast('Pedido enviado para ' + trainer + '.');
      document.querySelectorAll('.vid.none').forEach(x => {
        if (x.dataset.vid !== e.name) return;
        x.classList.add('sent');
        x.setAttribute('aria-label', e.name + ': ainda sem vídeo, pedido enviado');
        x.querySelector('.vq').textContent = '✓'; x.querySelector('span:last-child').textContent = 'Pedido enviado';
      });
    } catch (err) { toast(err.message); b.disabled = false; b.textContent = 'Pedir vídeo ao personal'; }
  };
};

AL.bindVideos = () => {
  document.querySelectorAll('[data-vid]').forEach(b => b.onclick = ev => {
    ev.stopPropagation();
    const e = AL.ctx()?.day?.exercises[b.closest('.ex')?.dataset.ex] || findEx(b.dataset.vid); if (!e) return;
    if (e.video_url) openVideo(e); else openAsk(e);
  });
};
})();
