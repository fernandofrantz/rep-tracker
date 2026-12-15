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

AL.videoBtn = e => e.video_url
  ? '<button type="button" class="vid has" data-vid="' + esc(e.name) + '" aria-label="Ver vídeo de ' + esc(e.name) + '">' + PLAY + '<span>Ver vídeo</span></button>'
  : '<button type="button" class="vid none" data-vid="' + esc(e.name) + '" aria-label="' + esc(e.name) + ': ainda sem vídeo' + (wasAsked(e) ? ', pedido enviado' : '') + '"><span class="vq">' + (wasAsked(e) ? '✓' : '?') + '</span><span>' + (wasAsked(e) ? 'Pedido enviado' : 'Ver vídeo') + '</span></button>';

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
      document.querySelectorAll('.vid.none').forEach(x => { if (x.dataset.vid === e.name) { x.querySelector('.vq').textContent = '✓'; x.querySelector('span:last-child').textContent = 'Pedido enviado'; } });
    } catch (err) { toast(err.message); b.disabled = false; b.textContent = 'Pedir vídeo ao personal'; }
  };
};

AL.bindVideos = () => {
  document.querySelectorAll('[data-vid]').forEach(b => b.onclick = ev => {
    ev.stopPropagation();
    const e = findEx(b.dataset.vid); if (!e) return;
    if (e.video_url) openVideo(e); else openAsk(e);
  });
};
})();
