/* Visão do personal — front-end em JS puro. Fala com o servidor Go em /api/v1. */
(() => {
'use strict';
const TK = 'pv_token', ME = 'pv_me';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
if (typeof document === 'undefined') {
  module.exports = { separarHash, destinoNotificacao, pendenciasAnamnese, dayExercises, dxMove, bindDays, trainedCount, adherence, metricTile, statusSentence, homeActions, anamnesePendingText, storyText, anamneseSource, alunoLink, tplList, planSaveTarget, libPreview, exSummary, intercalateExercises, removeIntercalated, isIntercalated };
  return;
}
const IS_ALUNO = document.body.classList.contains('aluno');

/* ---------- ícones (traço único) ---------- */
const P = {
  plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 18l-6-6 6-6"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5M15 12H3"/>',
  workout: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  anamnese: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
  created: '<circle cx="10" cy="8" r="4"/><path d="M3 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
  chev: '<path d="M9 6l6 6-6 6"/>', dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>', note: '<path d="M5 3h10l4 4v14H5z"/><path d="M9 12h6M9 16h4"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', template: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 9h6M9 13h6M9 17h3"/>', newform: '<path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M18 2v6M15 5h6"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>', scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9.5a4 4 0 0 1 6 0L12.5 12"/>', heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
};
const ic = n => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + (P[n] || '') + '</svg>';

/* ---------- API ---------- */
const MOCK = new URLSearchParams(location.search).has('mock') || localStorage.getItem('pv_mock') === '1';
async function api(path, { method = 'GET', body } = {}) {
  const tok = localStorage.getItem(TK);
  if (MOCK && window.pvMock) return window.pvMock(path, method, body, tok);
  let res;
  try {
    res = await fetch('/api/v1' + path, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new Error('Sem conexão com o servidor. Tente de novo em instantes.'); }
  let data = null; try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth') && !path.startsWith('/student/')) { logout(true); }
    throw new Error((data && data.error) || 'Algo não saiu como esperado (' + res.status + ').');
  }
  return data;
}
function logout(expired) {
  localStorage.removeItem(TK); localStorage.removeItem(ME);
  if (IS_ALUNO) return;
  notif.es?.close();
  Object.assign(notif, { es: null, list: [], unread: 0, loaded: false });
  me = introData = null; introPlayed = false; query = ''; crmFilter = 'todos';
  formTpl = undefined; libAll = libCache = tplCache = null;
  location.hash = '#/entrar';
  if (expired) toast('Sua sessão expirou. Entre de novo.');
}

/* ---------- utilidades ---------- */
let toastT;
function toast(msg) { const t = $('#toast'); if (!t) return; t.textContent = msg; t.hidden = false; t.style.animation = 'none'; t.offsetHeight; t.style.animation = ''; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); }
const initials = n => (String(n || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();

function firstName(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
const parseD = v => { if (!v) return null; const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T12:00:00' : v); return isNaN(d) ? null : d; };
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const fmtDate = d => d ? d.getDate() + ' ' + MES[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '') : '';
const fmtTime = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
function ago(v) {
  const d = parseD(v); if (!d) return 'nunca entrou';
  const s = (Date.now() - d) / 1000;
  if (s < 60) return 'agora mesmo'; if (s < 3600) return 'há ' + Math.floor(s / 60) + ' min';
  if (s < 86400) return 'há ' + Math.floor(s / 3600) + ' h';
  const days = Math.floor(s / 86400); if (days === 1) return 'ontem'; if (days < 30) return 'há ' + days + ' dias';
  return 'em ' + fmtDate(d);
}

const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
function busy(btn, on, label) { if (!btn) return; if (on) { btn.dataset.l = btn.innerHTML; btn.disabled = true; btn.textContent = label || 'Salvando…'; } else { btn.disabled = false; if (btn.dataset.l) btn.innerHTML = btn.dataset.l; } }
function showErr(el, e) { if (!el) return; el.textContent = e.message || String(e); el.hidden = false; }

/* ---------- área do aluno (aluno.html) ---------- */
if (IS_ALUNO) {
  const f = $('#alunoForm');
  const q = new URLSearchParams(location.search);
  if (q.get('email')) $('#aEmail').value = q.get('email');
  if (q.get('codigo')) $('#aCode').value = q.get('codigo');
  f.addEventListener('submit', async ev => {
    ev.preventDefault(); const b = f.querySelector('button'); $('#aErr').hidden = true;
    const email = $('#aEmail').value.trim(), invite_code = $('#aCode').value.trim().toUpperCase();
    if (!email || !invite_code) return showErr($('#aErr'), new Error('Preencha o e-mail e o código do convite.'));
    busy(b, true, 'Entrando…');
    try {
      const r = await api('/student/login', { method: 'POST', body: { email, invite_code } });
      const st = (r && (r.student || r)) || {};
      $('#alunoBox').innerHTML = '<div class="done" style="padding:6px 0 0"><div class="check">' + ic('check') + '</div><h1 class="auth-title">Pronto, <em>' + esc(firstName(st.name) || 'aluno') + '</em>!</h1><p class="mut lead" style="margin:0">Seu acesso foi registrado. Seu personal já consegue ver que você entrou hoje.</p><button class="btn pri full" id="wkBtn">' + ic('workout') + 'Registrar treino de hoje</button><button class="btn ghost full" id="again">Sair</button></div>';
      $('#again').onclick = () => location.reload();
      $('#wkBtn').onclick = async e => {
        const wb = e.currentTarget; busy(wb, true, 'Registrando…');
        try {
          const res = await fetch('/api/v1/student/workout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (r.token || '') }, body: '{}' });
          if (!res.ok) throw new Error(((await res.json().catch(() => null)) || {}).error || 'Não deu pra registrar agora.');
          wb.innerHTML = ic('check') + 'Treino registrado'; wb.disabled = true;
        } catch (x) { busy(wb, false); toast(x.message); }
      };
    } catch (e) { busy(b, false); showErr($('#aErr'), e); }
  });
  return;
}

/* ---------- sheet ---------- */
let sheetRet = null;
function openSheet(html, onMount) { sheetRet = document.activeElement; const s = $('#sheet'); $('#sheetBody').innerHTML = html; s.hidden = false; document.body.style.overflow = 'hidden'; onMount && onMount($('#sheetBody')); const f = $('#sheetBody input, #sheetBody textarea, #sheetBody button'); f && f.focus({ preventScroll: true }); }
function closeSheet() { const s = $('#sheet'); if (!s || s.hidden) return; s.hidden = true; document.body.style.overflow = ''; if (sheetRet && document.contains(sheetRet)) sheetRet.focus({ preventScroll: true }); sheetRet = null; }
document.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); if (!e.target.closest('.menu')) $$('.menu-pop').forEach(m => m.remove()); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeSheet(); $$('.menu-pop').forEach(m => m.remove()); }
  if (e.key === 'Tab' && $('#sheet') && !$('#sheet').hidden) { // mantém o foco dentro do sheet
    const f = $$('#sheetBody a[href], #sheetBody button:not([disabled]), #sheetBody input, #sheetBody textarea, #sheetBody select').filter(x => x.offsetParent !== null);
    if (!f.length) return; const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

/* ---------- roteador ---------- */
const app = $('#app');
let me = JSON.parse(localStorage.getItem(ME) || 'null');
function separarHash(hash) {
  const i = hash.indexOf('?');
  const params = new URLSearchParams(i < 0 ? '' : hash.slice(i + 1));
  const rota = { caminho: i < 0 ? hash : hash.slice(0, i), foco: params.get('foco'), item: params.get('item') };
  if (params.has('plan')) rota.plan = params.get('plan');
  return rota;
}

function destinoNotificacao(n) {
  if (n.alvo?.hash) return n.alvo.hash;
  if (n.kind === 'video_request') {
    const ex = n.dados?.exercise_id || n.dados?.exercise?.trim();
    return '#/biblioteca' + (ex ? '/' + encodeURIComponent(ex) : '');
  }
  if (!n.student_id) return '#/';
  const aba = n.kind === 'checkin' ? '/checkins' : n.kind === 'peso' ? '/corpo' : '';
  return '#/aluno/' + encodeURIComponent(n.student_id) + aba;
}

function destinoInsight(x) {
  return esc(x.alvo?.hash || '#/aluno/' + encodeURIComponent(x.student_id));
}

let tituloAlerta = '';
function abrirAlerta(hash, titulo) {
  tituloAlerta = titulo;
  if (location.hash === hash) route();
  else location.hash = hash;
}
document.addEventListener('click', e => {
  const link = e.target.closest('a.achip, a.ins');
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  abrirAlerta(link.hash, $('.dot + div b', link)?.textContent || $('span:last-child', link)?.textContent);
});
const routes = [
  [/^#\/entrar$/, () => vAuth('login')], [/^#\/criar$/, () => vAuth('signup')],
  [/^#\/bem-vindo$/, () => vOnboarding(true)], [/^#\/perfil$/, () => vOnboarding(false)],
  [/^#\/novo$/, vNew], [/^#\/treinos$/, vTemplates], [/^#\/biblioteca$/, (_, r) => vLib(r.item, r)], [/^#\/biblioteca\/([^/]+)$/, (m, r) => vLib(decodeURIComponent(m[1]), r)], [/^#\/anamnese$/, vForms], [/^#\/aluno\/([^/]+)(?:\/([a-z]+))?$/, (m, r) => vStudent(decodeURIComponent(m[1]), m[2], r)], [/^(#\/?)?$/, vDash],
];
let navId = 0;
async function route() {
  const my = ++navId;
  closeSheet();
  window.SobeIntro.cancel();
  const rota = separarHash(location.hash);
  rota.titulo = tituloAlerta; tituloAlerta = '';
  const h = rota.caminho; const pub = /^#\/(entrar|criar)$/.test(h);
  if (!/^#\/aluno\//.test(h)) leaveHome();
  if (!$('#sobeHome') && !($('.s-detail') && /^(#\/?)?$/.test(h))) window.scrollTo(0, 0);
  if (!localStorage.getItem(TK) && !pub) { if (/^#\/(aluno|biblioteca)\b/.test(h)) { try { sessionStorage.setItem('pv_depois', location.hash); } catch {} } location.replace('#/entrar'); return; }
  if (localStorage.getItem(TK) && pub) { location.replace('#/'); return; }
  for (const [re, fn] of routes) { const m = h.match(re); if (m) { try { await fn(m, rota); } catch (e) { if (my === navId) { leaveHome(); vError(e); } } return; } }
  location.replace('#/');
}
window.addEventListener('hashchange', route);
function vError(e) {
  app.innerHTML = '<div class="shell">' + topbar() + '<div class="empty rise" style="margin-top:30px"><h3>Não deu pra carregar agora</h3><p>Confere a conexão e tenta de novo.</p><p class="small faint">' + esc(e.message) + '</p><button class="btn pri" id="retry">Tentar de novo</button></div></div>';
  bindTop(); $('#retry').onclick = route;
}

/* ---------- topo ---------- */
function topbar(left) {
  return '<header class="top">' + (left || '<a href="#/" class="brand" style="color:inherit;text-decoration:none">Open Health<span class="brand-mark" aria-hidden="true">↗</span></a>') +
    '<nav class="topnav"><a href="#/"' + (/^#\/?$|^#\/aluno|^$/.test(location.hash) ? ' aria-current="page"' : '') + '>Alunos</a><a href="#/treinos"' + (location.hash === '#/treinos' ? ' aria-current="page"' : '') + '>Meus treinos</a><a href="#/biblioteca"' + (location.hash === '#/biblioteca' ? ' aria-current="page"' : '') + '>Biblioteca</a><a href="#/anamnese"' + (location.hash === '#/anamnese' ? ' aria-current="page"' : '') + '>Anamnese</a></nav><button class="iconbtn bell" id="bellBtn" aria-label="Notificações">' + ic('bell') + '<span class="badge" id="bellBadge"' + (notif.unread ? '' : ' hidden') + '>' + (notif.unread > 9 ? '9+' : notif.unread) + '</span></button><div class="menu"><button class="ava" id="meBtn" aria-label="Sua conta" style="--c:var(--cream);color:var(--ink)">' + esc(initials(me && (me.name || me.email))) + '</button></div></header>';
}
function bindTop() {
  const bb = $('#bellBtn'); if (bb) bb.onclick = openNotif; notifStart();
  const b = $('#meBtn'); if (!b) return;
  b.onclick = e => {
    e.stopPropagation(); const box = b.parentElement; const open = $('.menu-pop', box); if (open) return open.remove();
    box.insertAdjacentHTML('beforeend', '<div class="menu-pop"><div class="who"><b>' + esc(me && me.name || 'Personal') + '</b><div class="small mut">' + esc(me && me.email || '') + '</div></div><button data-go="#/perfil">Editar meu perfil</button><button data-go="#/novo">Novo aluno</button><button data-go="#/treinos">Meus treinos</button><button data-go="#/biblioteca">Biblioteca de exercícios</button><button data-go="#/anamnese">Configure sua anamnese</button><button id="replayIntro">Rever apresentação</button><button id="outBtn">Sair</button></div>');
    $$('[data-go]', box).forEach(x => x.onclick = () => location.hash = x.dataset.go);
    $('#replayIntro').onclick = () => { $('.menu-pop', box).remove(); playIntro(true).catch(e => toast(e.message)); };
    $('#outBtn').onclick = () => logout();
  };
}

/* ---------- entrar / criar conta ---------- */
function vAuth(mode) {
  const sign = mode === 'signup';
  app.innerHTML = '<section class="auth"><div class="auth-card">' +
    '<div class="brand rise">Open Health<span class="brand-mark" aria-hidden="true">↗</span></div>' +
    '<div class="rise" style="--k:1"><h1 class="auth-title">' + (sign ? 'Tua turma, <em>pra cima.</em>' : 'Bom te ver <em>de novo.</em>') + '</h1>' +
    '<p class="mut lead" style="margin-top:12px">' + (sign ? 'Treinos, check-ins e anamnese num lugar só.' : 'Veja quem treinou esta semana e quem precisa de você.') + '</p></div>' +
    '<div class="seg rise" style="--k:2;--i:' + (sign ? 1 : 0) + '" role="group" aria-label="Modo"><button type="button" data-m="login" aria-pressed="' + !sign + '">Entrar</button><button type="button" data-m="signup" aria-pressed="' + sign + '">Criar conta</button></div>' +
    '<form id="authForm" class="form rise" style="--k:3" novalidate>' +
    '<label class="field"><span class="lbl">E-mail</span><input id="email" type="email" autocomplete="email" required placeholder="voce@email.com"></label>' +
    '<label class="field"><span class="lbl">Senha</span><input id="pass" type="password" autocomplete="' + (sign ? 'new-password' : 'current-password') + '" required minlength="6" placeholder="' + (sign ? 'Mínimo de 6 caracteres' : 'Sua senha') + '"></label>' +
    '<p class="err" id="authErr" hidden></p>' +
    '<button class="btn pri full" type="submit">' + (sign ? 'Criar conta grátis' : 'Entrar') + '</button>' +
    (sign ? '<p class="small faint" style="margin:0;text-align:center">Sem confirmação de e-mail: você já entra direto.</p>' : '') +
    '</form></div><p class="auth-foot mut small">É aluno? <a href="aluno.html">Entre com seu código de convite</a></p></section>';
  $$('.seg button').forEach(b => b.onclick = () => location.hash = b.dataset.m === 'signup' ? '#/criar' : '#/entrar');
  $('#authForm').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = ev.target.querySelector('[type=submit]'); const err = $('#authErr'); err.hidden = true;
    const email = $('#email').value.trim(), password = $('#pass').value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return showErr(err, new Error('Confira o e-mail.'));
    if (password.length < 6) return showErr(err, new Error('A senha precisa de pelo menos 6 caracteres.'));
    busy(b, true, sign ? 'Criando conta…' : 'Entrando…');
    try {
      const r = await api(sign ? '/auth/signup' : '/auth/login', { method: 'POST', body: { email, password } });
      localStorage.setItem(TK, r.token); me = r.trainer || { email }; localStorage.setItem(ME, JSON.stringify(me));
      let depois = ''; try { depois = sessionStorage.getItem('pv_depois') || ''; sessionStorage.removeItem('pv_depois'); } catch {}
      location.hash = (sign || !me.name) ? '#/bem-vindo' : /^#\/(aluno|biblioteca)\b/.test(depois) ? depois : '#/';
    } catch (e) { busy(b, false); showErr(err, e); }
  });
}

/* ---------- onboarding / perfil do personal ---------- */
async function vOnboarding(first) {
  const my = navId;
  try { me = { ...me, ...(await api('/me')) }; localStorage.setItem(ME, JSON.stringify(me)); } catch {}
  if (my !== navId) return;
  app.innerHTML = '<div class="shell">' + (first ? '' : topbar()) + '<div class="narrow">' +
    (first ? '<div class="top" style="border:0"><span class="brand">Open Health<span class="brand-mark" aria-hidden="true">↗</span></span></div><div class="page-h rise"><div class="steps"><i class="on"></i><i class="on"></i></div><span class="lbl">Passo 2 de 2 · seu perfil</span><h1 style="margin-top:10px">Como você quer <em>aparecer?</em></h1><p>É assim que seus alunos vão ver você no convite.</p></div>'
      : '<a class="back" href="#/">' + ic('back') + 'Alunos</a><div class="page-h rise"><h1>Seu perfil</h1><p>É assim que a turma vê você no convite.</p></div>') +
    '<form id="meForm" class="form rise" style="--k:1" novalidate>' +
    '<label class="field"><span class="lbl">Nome</span><input id="mName" required autocomplete="name" placeholder="Como você quer ser chamado" value="' + esc(me && me.name) + '"></label>' +
    '<div class="row2"><label class="field"><span class="lbl">CREF <span class="opt">· opcional</span></span><input id="mCref" placeholder="000000-G/RS" value="' + esc(me && me.cref) + '"></label>' +
    '<label class="field"><span class="lbl">Telefone <span class="opt">· opcional</span></span><input id="mPhone" type="tel" autocomplete="tel" placeholder="(51) 90000-0000" value="' + esc(me && me.phone) + '"></label></div>' +
    '<p class="err" id="meErr" hidden></p><button class="btn pri full" type="submit">' + (first ? 'Continuar' : 'Salvar') + '</button></form></div></div>';
  bindTop();
  $('#mName').focus();
  $('#meForm').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = ev.target.querySelector('[type=submit]'); const err = $('#meErr'); err.hidden = true;
    const body = { name: $('#mName').value.trim(), cref: $('#mCref').value.trim(), phone: $('#mPhone').value.trim() };
    if (!body.name) return showErr(err, new Error('Diz pra gente o seu nome.'));
    busy(b, true);
    try { const r = await api('/me', { method: 'PUT', body }); me = { ...me, ...body, ...(r || {}) }; localStorage.setItem(ME, JSON.stringify(me)); toast(first ? 'Tudo certo, ' + firstName(me.name) + '!' : 'Perfil salvo'); location.hash = '#/'; }
    catch (e) { busy(b, false); showErr(err, e); }
  });
}

/* ---------- painel (CRM de alunos) ---------- */
const optional = p => api(p).catch(() => null);
const arr = (x, k) => Array.isArray(x) ? x : (x && Array.isArray(x[k]) ? x[k] : null);
function trainedCount(rows) {
  if (rows.some(r => r.week == null)) return null;
  return new Set(rows.filter(r => r.week > 0).map(r => String(r.id))).size;
}

function adherence(total, pct) {
  return total > 0 && Number.isFinite(pct) ? Math.round(pct) : null;
}

function metricTile(label, n, unit = '') {
  const value = n == null ? '—' : esc(String(n).replace('.', ',')) + (unit ? '<em>' + esc(unit) + '</em>' : '');
  return '<div class="s-tile"><small>' + esc(label) + '</small><b>' + value + '</b></div>';
}

function statusSentence({ state, days, week, goal }) {
  if (state === 'novo') return 'Ainda não fez o primeiro treino';
  if (state === 'sumiu') return days ? 'Sumiu há ' + days + (days === 1 ? ' dia' : ' dias') : 'Sem treino recente';
  if (week == null) return 'Sem dados desta semana';
  if (state === 'baixa' && goal) return week + ' de ' + goal + (goal === 1 ? ' treino' : ' treinos') + ' nesta semana';
  return week ? 'Treinou ' + week + 'x nesta semana' : 'Ainda não treinou nesta semana';
}

function studentStats(sum, crm, insights, reported, activity) {
  const dates = activity?.events?.filter(e => e.kind === 'workout').map(e => parseD(e.at)).filter(Boolean);
  const monday = new Date();
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  monday.setHours(0, 0, 0, 0);
  const total = sum?.treinos_realizados ?? dates?.length ?? null;
  const week = reported ?? dates?.filter(d => d >= monday && d <= Date.now()).length ?? (total === 0 ? 0 : null);
  const adh = adherence(total, sum?.aderencia_mensal_pct ?? crm?.aderencia_pct);
  const stopped = insights.find(x => x.kind === 'stopped');
  const last = dates?.reduce((a, b) => a > b ? a : b, null);
  const days = Number(stopped?.title?.match(/\d+/)?.[0]) || (last ? Math.floor((Date.now() - last) / 864e5) : null);
  const status = sum?.status ?? crm?.status;
  const state = total === 0 ? 'novo'
    : stopped || status === 'inativo' || (!status && days >= 14) ? 'sumiu'
    : adh != null ? (adh < 50 ? 'baixa' : 'ok')
    : week > 0 || status === 'em_dia' ? 'ok' : 'unknown';
  return { state, total, adh, days, week, goal: sum?.meta_semanal ?? null, pace: sum?.treinos_por_semana ?? null };
}

// Uma ação por motivo e destino, mesmo quando mais de uma fonte relata o mesmo problema.
function homeActions(students, notices) {
  const actions = new Map();
  function add(rank, key, label, title, sub, cta, hash, notificationId = null) {
    if (actions.has(key) || !hash.startsWith('#/')) return;
    const tone = rank < 2 ? 'hot' : rank === 2 ? 'warm' : 'plain';
    actions.set(key, { rank, key, tone, label, title, sub, cta, hash, notificationId });
  }
  for (const s of [...students].sort((a, b) => b.days - a.days)) {
    const base = '#/aluno/' + encodeURIComponent(s.id);
    const name = firstName(s.name);
    const pain = s.ins.find(x => x.kind === 'dor_relatada');
    const flag = s.ins.find(x => x.kind === 'anamnese_flag');
    if (pain || flag) add(0, 'saude:' + s.id, 'Saúde', name + (pain ? ' relatou dor no check-in' : ' tem alerta de saúde'),
      flag?.title || 'Confira o último check-in', 'Revisar', (pain || flag).alvo?.hash || base + (pain ? '/checkins?foco=dor' : '/anamnese?foco=alertas'));
    if (s.state === 'sumiu') add(1, 'sumiu:' + s.id, 'Sumiu', name + (s.days ? ' sumiu há ' + s.days + (s.days === 1 ? ' dia' : ' dias') : ' está sem treinar'),
      'Veja como ajudar na volta', 'Chamar', base);
    if (s.state === 'novo') add(2, 'novo:' + s.id, 'Não começou', name + ' ainda não começou',
      s.has_anamnese ? 'Combine o primeiro treino' : 'Falta a anamnese', 'Dar um toque', base);
    if (s.state === 'baixa') add(4, 'baixa:' + s.id, 'Treinando pouco', name + ' tá treinando pouco',
      s.adh + '% no mês' + (s.goal ? ' · meta de ' + s.goal + 'x por semana' : ''), 'Ajustar', base + '/treino');
    for (const x of s.ins) {
      if (x.severity === 'good' || ['dor_relatada', 'anamnese_flag', 'stopped'].includes(x.kind)) continue;
      if (s.state === 'novo' && x.kind === 'never_logged') continue;
      if (['novo', 'sumiu', 'baixa'].includes(s.state) && ['frequency', 'adherence'].includes(x.kind)) continue;
      const hash = x.alvo?.hash || base;
      add(x.severity === 'bad' ? 1 : 2, 'alerta:' + hash, 'Atenção', name + ' · ' + x.title, 'Confira os detalhes', 'Ver', hash);
    }
  }
  for (const n of notices) {
    if (nRead(n) || !['video_request', 'swap_request'].includes(n.kind)) continue;
    const hash = destinoNotificacao(n);
    const video = n.kind === 'video_request';
    const exercise = n.dados?.exercise?.trim();
    const name = firstName(students.find(s => String(s.id) === String(n.student_id))?.name);
    add(3, n.kind + ':' + (video && exercise ? exercise.toLowerCase() : hash), video ? 'Pedido de vídeo' : 'Troca de exercício',
      video && exercise && name ? name + ' pediu vídeo de ' + exercise.toLowerCase() : n.titulo || n.title || 'Novo pedido',
      video ? 'Abra o exercício na biblioteca' : 'Confira a ficha', video ? 'Gravar' : 'Revisar', hash, n.id == null ? null : String(n.id));
  }
  return [...actions.values()].sort((a, b) => a.rank - b.rank).map(({ rank, ...action }) => action);
}

let crmFilter = 'todos', query = '', updateActions, introData, introPlayed = false;
async function playIntro(force) {
  const my = navId;
  if (!introData) {
    const [list, report] = await Promise.all([api('/students'), optional('/relatorio-semanal')]);
    if (my !== navId) return;
    const weeks = new Map((report?.alunos || []).map(x => [String(x.id), x.treinos_esta_semana]));
    const students = arr(list, 'students') || [];
    introData = { total: students.length, trained: trainedCount(students.map(s => ({ id: s.id, week: weeks.get(String(s.id)) }))) };
  }
  if (!me?.id && !me?.email) me = await api('/me');
  if (my !== navId) return;
  return window.SobeIntro.play(document.getElementById('sobeIntro'), { trainerId: String(me.id ?? me.email), ...introData, force });
}

function leaveHome() {
  updateActions = null;
  const root = $('#sobeHome');
  if (root) window.SobeHome.unmount(root);
}

async function vDash() {
  const my = navId;
  const back = $('.s-detail')?.dataset.open;
  if (!back) app.innerHTML = '<div class="shell"><div class="skel" style="height:320px"></div></div>';
  const [m, list, all, crm, report] = await Promise.all([api('/me').catch(() => me), api('/students'), optional('/insights'), optional('/crm'), optional('/relatorio-semanal'), notifStart()]);
  if (my !== navId) return;
  me = { ...me, ...m }; localStorage.setItem(ME, JSON.stringify(me));
  if (!me.name) { location.replace('#/bem-vindo'); return; }
  const students = arr(list, 'students') || [];
  const crmRows = new Map((crm?.students || []).map(c => [String(c.id), c]));
  const weeks = new Map((report?.alunos || []).map(x => [String(x.id), x.treinos_esta_semana]));
  const insights = arr(all, 'insights') || [];
  const data = [];
  // Limita a concorrência sem excluir alunos de turmas grandes.
  for (let i = 0; i < students.length; i += 8) {
    data.push(...await Promise.all(students.slice(i, i + 8).map(async s => {
      const id = String(s.id), url = '/students/' + encodeURIComponent(id);
      const c = crmRows.get(id), week = weeks.get(id);
      const ins = insights.filter(x => String(x.student_id) === id);
      const sum = await optional(url + '/summary');
      const act = !sum || week == null || (sum.status === 'inativo' && !ins.some(x => x.kind === 'stopped')) ? await optional(url + '/activity?days=365') : null;
      return { ...s, goalLabel: s.goal, id, ins, crm: c, ...studentStats(sum, c, ins, week, act) };
    })));
    if (my !== navId) return;
  }
  const order = { sumiu: 0, baixa: 1, novo: 2, ok: 3, unknown: 4 };
  data.sort((a, b) => order[a.state] - order[b.state] || (parseD(b.last_seen_at) || 0) - (parseD(a.last_seen_at) || 0));
  const groups = {
    todos: data,
    ativos: data.filter(s => s.crm ? ['em_dia','atencao'].includes(s.crm.status) : s.state === 'ok'),
    risco: data.filter(s => s.crm ? ['atencao','inativo'].includes(s.crm.status) : ['sumiu','baixa'].includes(s.state)),
    pend: data.filter(s => s.crm?.pendencia ?? (s.state === 'novo' || !s.has_anamnese))
  };
  const rows = data.map(s => ({ id: s.id, name: s.name, initials: initials(s.name), say: statusSentence(s),
    meta: [s.goalLabel, s.has_anamnese ? '' : 'Sem anamnese'].filter(Boolean), state: s.state, adh: s.adh, week: s.week, goal: s.goal }));
  const valid = rows.filter(r => r.adh != null);
  const hour = new Date().getHours();
  const base = {
    greeting: (hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite') + ', ' + firstName(me.name),
    total: rows.length, trained: trainedCount(rows), rows,
    avg: valid.length ? Math.round(valid.reduce((n, r) => n + r.adh, 0) / valid.length) : null,
    counts: Object.fromEntries(Object.entries(groups).map(([k, l]) => [k, l.length])),
    actions: homeActions(data, notif.list)
  };
  const urgent = data.filter(s => s.state === 'sumiu' && s.days).sort((a, b) => b.days - a.days)[0];
  introData = { total: base.total, trained: base.trained, urgentSample: urgent ? { name: firstName(urgent.name), days: urgent.days } : null };
  if (rows.length <= 4) query = '';
  const vm = () => ({ ...base, filter: crmFilter, query, visibleIds: groups[crmFilter]
    .filter(s => [s.name, s.email, s.invite_code].join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(s => s.id) });
  const commit = () => {
    if (my !== navId) return;
    app.innerHTML = '<div class="shell">' + topbar() + '<div id="sobeHome"></div></div>';
    bindTop();
    const root = $('#sobeHome');
    const update = () => window.SobeHome.update(root, vm());
    updateActions = () => { base.actions = homeActions(data, notif.list); update(); };
    window.SobeHome.mount(root, vm(), {
      filter(f) { crmFilter = f; update(); },
      search(q) { query = q; update(); },
      action(key) {
        const a = base.actions.find(x => x.key === key);
        if (!a) return;
        if (a.notificationId) markRead(notif.list.find(n => String(n.id) === a.notificationId));
        abrirAlerta(a.hash, a.hash.includes('?') ? a.title : '');
      }
    });
    drawWeek(my, report);
    if (back) $$('.crm-row').find(el => el.dataset.open === back)?.scrollIntoView({ block: 'nearest' });
  };
  if (back) await window.SobeHome.transition('back', back, commit);
  else commit();
  if (my === navId && !introPlayed) { introPlayed = true; playIntro(false).catch(e => toast(e.message)); }
}


/* ---------- registrar aluno ---------- */
function vNew() {
  app.innerHTML = '<div class="shell">' + topbar() + '<div class="narrow"><a class="back" href="#/">' + ic('back') + 'Alunos</a>' +
    '<div class="page-h rise"><h1>Novo <em>aluno</em></h1><p>Ele recebe um convite por e-mail com um código pra entrar.</p></div>' +
    '<form id="stForm" class="form rise" style="--k:1" novalidate>' +
    '<label class="field"><span class="lbl">Nome completo</span><input id="sName" required autocomplete="off" placeholder="Ex.: Marina Souza"></label>' +
    '<label class="field"><span class="lbl">E-mail</span><input id="sEmail" type="email" required autocomplete="off" placeholder="aluno@email.com"></label>' +
    '<div class="row2"><label class="field"><span class="lbl">Telefone <span class="opt">· opcional</span></span><input id="sPhone" type="tel" placeholder="(51) 90000-0000"></label>' +
    '<label class="field"><span class="lbl">Nascimento <span class="opt">· opcional</span></span><input id="sBirth" type="date"></label></div>' +
    '<label class="field"><span class="lbl">Objetivo <span class="opt">· opcional</span></span><input id="sGoal" list="goals" placeholder="Ex.: Hipertrofia"><datalist id="goals"><option>Hipertrofia</option><option>Emagrecimento</option><option>Condicionamento</option><option>Saúde e qualidade de vida</option><option>Performance esportiva</option><option>Reabilitação</option></datalist></label>' +
    '<div class="field" id="tplPick"></div><p class="err" id="stErr" hidden></p><button class="btn pri full" type="submit">' + ic('mail') + 'Registrar e enviar convite</button></form></div></div>';
  bindTop(); $('#sName').focus(); tplPicker($('#tplPick'));
  $('#stForm').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = ev.target.querySelector('[type=submit]'); const err = $('#stErr'); err.hidden = true;
    const body = { name: $('#sName').value.trim(), email: $('#sEmail').value.trim(), phone: $('#sPhone').value.trim(), goal: $('#sGoal').value.trim(), birthdate: $('#sBirth').value };
    if (!body.name) return showErr(err, new Error('Coloque o nome do aluno.'));
    if (!/^\S+@\S+\.\S+$/.test(body.email)) return showErr(err, new Error('Confira o e-mail do aluno: o convite vai pra ele.'));
    busy(b, true, 'Registrando…');
    try {
      const r = await api('/students', { method: 'POST', body }); const stu = (r && (r.student || r)) || body; const tid = tplPicked();
      if (tid && stu.id) { try { await api('/plan-templates/' + tid + '/apply', { method: 'POST', body: { student_id: stu.id } }); toast('Ficha criada a partir do modelo'); } catch (e2) { toast('Aluno registrado, mas a ficha não foi criada: ' + e2.message); } }
      vInvited(stu);
    }
    catch (e) { busy(b, false); showErr(err, e); }
  });
}
async function vInvited(s) {
  const link = new URL('aluno.html?email=' + encodeURIComponent(s.email || '') + (s.invite_code ? '&codigo=' + encodeURIComponent(s.invite_code) : ''), location.href).href;
  app.innerHTML = '<div class="shell">' + topbar() + '<div class="narrow"><div class="done">' +
    '<div class="check">' + ic('check') + '</div><div class="rise" style="--k:1"><h1 style="font-size:clamp(28px,7.6vw,40px)">Convite enviado <em>por e‑mail</em></h1><p class="mut" style="margin:10px 0 0">' + esc(firstName(s.name)) + ' recebeu em <b style="color:var(--ink)">' + esc(s.email) + '</b> o código pra entrar.</p></div>' +
    (s.invite_code ? '<div class="invite rise" style="--k:2"><span class="lbl">Código de convite</span><span class="num code" id="code">' + esc(s.invite_code) + '</span><div class="btnrow"><button class="btn sm" id="copyBtn">' + ic('copy') + 'Copiar link do aluno</button></div></div>' : '') +
    '<div id="mailBox" class="mail rise" style="--k:3" hidden></div>' +
    '<div class="actions rise" style="--k:4">' + (s.id ? '<a class="btn pri" href="#/aluno/' + encodeURIComponent(s.id) + '">Ver perfil</a>' : '') + '<a class="btn" href="#/novo" id="again">Registrar outro</a></div></div></div></div>';
  bindTop();
  $('#again').onclick = e => { e.preventDefault(); vNew(); };
  const cb = $('#copyBtn'); if (cb) cb.onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Link copiado'); } catch { prompt('Copie o link:', link); } };
  try { // prévia do e-mail simulado (endpoint de desenvolvimento)
    const ob = await api('/dev/outbox'); const arr = Array.isArray(ob) ? ob : (ob && (ob.emails || ob.outbox || ob.messages)) || [];
    const m = arr.filter(x => JSON.stringify(x).toLowerCase().includes(String(s.email).toLowerCase())).pop();
    if (m) {
      const box = $('#mailBox'); box.hidden = false;
      box.innerHTML = '<div class="mail-h"><span class="lbl" style="margin-bottom:4px">' + ic('mail') + ' Prévia do e-mail · simulado</span><span>Para: ' + esc(m.to || s.email) + '</span>' + (m.subject ? '<b style="color:var(--ink)">' + esc(m.subject) + '</b>' : '') + '</div><div class="mail-b">' + esc(m.body || m.text || m.html || '') + '</div>';
    }
  } catch {}
}

/* ---------- status da anamnese do aluno ---------- */
// A anamnese do treinador (ou o modelo padrão) já aparece sozinha no app do aluno; sem respostas, ela está aguardando.
function anamnesePendingText(name, tpl) {
  const first = firstName(name) || 'o aluno';
  const title = tpl && String(tpl.title || '').trim();
  return title ? 'Anamnese enviada para ' + first + ' (' + title + ') · aguardando resposta no app.'
    : 'Anamnese pronta para ' + first + ' responder no app · aguardando resposta.';
}
function storyText(note, an, name, tpl, stats) {
  if (!an && (!note || note.kind === 'anamnese_missing')) return anamnesePendingText(name, tpl);
  return note?.detail || note?.title || statusSentence(stats);
}
function anamneseSource(an) {
  const src = String(an?.source || '');
  if (src === 'aluno') return { label: 'Respondida pelo aluno', icon: 'check', cls: 'good' };
  if (/form|csv|google/i.test(src)) return { label: 'Importada do Google Forms', icon: 'upload', cls: 'acc' };
  return { label: 'Preenchida por você', icon: 'edit', cls: '' };
}
function alunoLink(s, origin) {
  return origin + '/aluno/' + (s && s.invite_code ? '?codigo=' + encodeURIComponent(s.invite_code) + '&email=' + encodeURIComponent(s.email || '') : '');
}
function tplList(r) { return Array.isArray(r) ? r : (r && Array.isArray(r.templates) ? r.templates : []); }
function planSaveTarget(ficha, t, studentId) {
  if (ficha) return t ? { path: '/plans/' + t.id, method: 'PUT' } : { path: '/students/' + encodeURIComponent(studentId) + '/plans', method: 'POST' };
  return t ? { path: '/plan-templates/' + t.id, method: 'PUT' } : { path: '/plan-templates', method: 'POST' };
}

/* ---------- perfil do aluno ---------- */
const KIND_IC = { body_metrics: 'scale', checkin: 'heart', weight: 'scale' };
const KIND = { exercise_swap: 'Trocou exercício', swap_request: 'Pediu troca', login: 'Entrou no app', workout: 'Registrou um treino', anamnese: 'Anamnese atualizada', created: 'Cadastrado por você', load_change: 'Carga alterada', body_metrics: 'Pesagem', checkin: 'Check-in', video_request: 'Pediu um vídeo', session: 'Fez uma sessão', weight: 'Pesagem' };
let formTpl; // template do Forms importado pelo treinador (cache)
async function loadSchema() {
  if (formTpl === undefined) { const t = await optional('/forms/template'); formTpl = t && Array.isArray(t.sections) && t.sections.length ? t : null; }
  SCHEMA = formTpl ? { secoes: formTpl.sections.map(s => ({ titulo: s.title, perguntas: (s.questions || []).map(q => ({ pergunta: q.question, tipo: q.type, opcoes: q.options || [], obrigatoria: !!q.required })) })) } : (window.ANAMNESE_SCHEMA || { secoes: [] });
}

function realcar(el) {
  if (!el) return;
  el.classList.add('realce');
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => el.classList.remove('realce'), 3200);
}

function faixa(painel, texto) {
  painel.insertAdjacentHTML('afterbegin', '<div class="faixa small mut"><span>Você veio ver: ' + esc(texto) + '</span><button class="btn sm ghost" aria-label="Dispensar aviso">×</button></div>');
  const aviso = painel.firstElementChild;
  $('button', aviso).onclick = () => aviso.remove();
}

function focarAluno(tab, foco, titulo, s, my, item, plan) {
  const painel = $('.tabpane[data-pane="' + tab + '"]');
  if (my !== navId || !painel || painel.hidden) return;
  const motivos = { troca: 'troca de exercício', convite: 'código de convite', frequencia: 'frequência de treino', aderencia: 'aderência mensal',
    'ultimo-treino': 'último treino', carga: 'carga dos exercícios', humor: 'humor no check-in', dor: 'dor relatada',
    pendencias: 'anamnese pendente', alertas: 'alertas da anamnese', checkins: 'check-ins', corpo: 'peso e medidas', historico: 'histórico de atividades' };
  const motivo = titulo || motivos[foco] || motivos[tab];
  if (!motivo) return;
  let alvo;
  if (tab === 'resumo' && foco === 'convite') {
    painel.insertAdjacentHTML('afterbegin', '<section class="card invite"><span class="lbl">Código de convite</span><span class="num code">' + esc(s.invite_code || 'Indisponível') + '</span>' +
      (s.invite_code ? '<button class="btn sm">Copiar código</button>' : '') + '</section>');
    alvo = $('.invite', painel);
    const copiar = $('button', alvo);
    if (copiar) copiar.onclick = async () => {
      try { await navigator.clipboard.writeText(s.invite_code); toast('Código copiado'); }
      catch { toast('Código: ' + s.invite_code); }
    };
  } else if (tab === 'treino' && foco === 'troca') {
    alvo = $$('.fex', painel).find(el => el.dataset.item === item && (!plan || el.dataset.plan === plan)) || $('#plansCard');
  } else if (tab === 'treino') alvo = $('#sgCard') || $('#plansCard');
  else if (tab === 'anamnese') alvo = foco === 'alertas' && $('#flags .alert') ? $('#flags') : $('#anCard');
  else alvo = $('.card', painel);
  faixa(painel, motivo);
  realcar(alvo);
}

async function vStudent(id, wantTab, { foco, titulo, item, plan } = {}) {
  const forward = !!$('#sobeHome');
  const my = navId; const enc = encodeURIComponent(id);
  if (!forward) app.innerHTML = '<div class="shell">' + topbar() + '<div class="skel" style="height:320px;margin-top:20px"></div><div class="skel" style="height:160px;margin-top:12px"></div></div>';
  let [d, act, sum, ins, plans] = await Promise.all([api('/students/' + enc), optional('/students/' + enc + '/activity?days=365'), optional('/students/' + enc + '/summary'), optional('/students/' + enc + '/insights'), optional('/students/' + enc + '/plans'), loadSchema()]);
  if (my !== navId) return;
  ins = arr(ins, 'insights');
  const s = d.student || d, an = d.anamnese;
  const days = act?.days || [], events = (act?.events || []).slice().sort((a, b) => parseD(b.at) - parseD(a.at));
  const total = days.reduce((t, x) => t + (x.count || 0), 0);
  const stats = studentStats(sum, null, ins || [], null, act);
  const { state, week, days: idle, adh, pace, goal } = stats;
  const missing = state === 'sumiu' && idle;
  const value = missing ? idle : state === 'novo' ? 0 : week;
  const caption = missing ? (idle === 1 ? 'dia' : 'dias') + ' sem<br>treinar'
    : state === 'novo' ? 'treinos<br>até agora' : (week === 1 ? 'treino' : 'treinos') + '<br>nesta semana';
  const notes = (ins || []).filter(x => x.kind !== 'anamnese_flag');
  const note = notes.find(x => x.severity === 'bad') || notes.find(x => x.severity === 'warn') || notes[0];
  const lastWorkout = events.find(e => e.kind === 'workout')?.at;
  const praise = note ? note.severity === 'good' : state === 'ok' && week > 0;
  const first = firstName(s.name);
  const message = 'Oi, ' + first + '! ' + (praise ? 'Parabéns pelo ritmo nos treinos! Como você está se sentindo?'
    : state === 'novo' ? 'Vamos combinar o primeiro treino? Posso te ajudar a começar.'
    : 'Como você está? Quer conversar sobre os treinos desta semana?');
  const digits = String(s.phone || '').replace(/\D/g, '');
  const phone = digits.length === 10 || digits.length === 11 ? '55' + digits : digits;
  const contact = /^\d{12,15}$/.test(phone)
    ? '<a href="https://wa.me/' + phone + '?text=' + encodeURIComponent(message) + '" target="_blank" rel="noopener noreferrer">Chamar ' + esc(first) + ' no WhatsApp ↗</a>'
    : '<button id="copyMessage">Copiar mensagem pra ' + esc(first) + ' ↗</button>';
  const pl = arr(plans, 'plans') || [];
  const TABS = [['resumo', 'Resumo'], ['historico', 'Histórico'], ['treino', 'Treino'], ['corpo', 'Corpo'], ['checkins', 'Check-ins'], ['anamnese', 'Anamnese']];
  const tab = TABS.some(t => t[0] === wantTab) ? wantTab : 'resumo';
  const since = fmtDate(parseD(s.created_at || sum?.aluno_desde));
  const html = '<div class="shell prof">' + topbar() +
    '<section class="s-detail" data-open="' + esc(id) + '" data-state="' + state + '">' +
    '<a class="back" href="#/" aria-label="Voltar à turma">' + ic('back') + '</a>' +
    '<div class="menu"><button class="iconbtn" id="moreBtn" aria-label="Mais ações">' + ic('dots') + '</button></div>' +
    '<div class="s-who"><span class="av">' + esc(initials(s.name)) + '</span><div><h1>' + esc(s.name) + '</h1><p>' +
    esc([s.goal, since && 'desde ' + since].filter(Boolean).join(' · ')) + '</p></div></div>' +
    '<div class="s-metric"><b class="' + (value >= 100 ? 'long' : '') + '">' + esc(value ?? '—') + '</b><span>' + caption + '</span></div></section>' +
    '<div class="s-tiles">' + metricTile('Aderência', adh, '%') + metricTile('Ritmo', pace, 'x/sem') + metricTile('Meta', goal, 'x/sem') + metricTile('Treinos', stats.total) + '</div>' +
    '<div class="s-story"><b>' + (praise ? 'Mandou bem' : 'O que aconteceu') + '</b>' + esc(storyText(note, an, s.name, formTpl, stats)) + '</div>' +
    '<div class="s-dock">' + contact + '</div>' +

    '<div class="tabs-bar" role="tablist" aria-label="Seções do aluno">' + TABS.map(t => '<button role="tab" class="tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + '<i class="tdot" hidden></i></button>').join('') + '</div>' +
    '<div class="tabpanes">' +
    '<section class="tabpane" data-pane="resumo"><div class="card"><div class="pc-mini">Último treino · ' + esc(lastWorkout ? ago(lastWorkout) : '—') + ' · Acessos em 7 dias · ' + esc(s.logins_last_7d ?? '—') + '</div><div class="panel-h"><div><h2>Frequência de treino</h2><div class="sub">' + (total ? plural(total, 'registro', 'registros') + ' no último ano' : 'Último ano') + '</div></div></div>' +
      (total ? heatmap(days) + '<p class="small faint" style="margin:8px 0 0">Cada quadrado mostra os registros de um dia.</p>' : '<div class="empty slim"><h3>Ainda sem treinos registrados</h3><p>Assim que ele treinar, os dias aparecem aqui.</p></div>') + '</div>' +
      pcHighlights(ins, s.name) + '<section class="card" id="insCard"></section></section>' +
    '<section class="tabpane" data-pane="treino"><section class="card" id="plansCard"><div class="panel-h"><h2>Ficha de treino</h2>' + (pl.length ? '<div class="btnrow plan-acts"><button class="btn sm pri" type="button" id="applyTpl">' + ic('plus') + 'Aplicar modelo</button><button class="btn sm ghost" type="button" id="newPlan">' + ic('edit') + 'Criar ficha</button></div>' : '') + '</div>' + (pl.length ? '<div class="plist">' + pl.map(p => '<details class="an-sec ficha" open><summary><span><span class="tl-ic" style="display:inline-grid;vertical-align:middle;margin-right:10px">' + ic('workout') + '</span>' + esc(p.title || p.name || 'Ficha') + '</span><span class="small faint">' + esc([tplMeta(p), Array.isArray(p.days) ? plural(p.days.length, 'dia', 'dias') : ''].filter(Boolean).join(' · ')) + '</span></summary>' + (p.days || []).map((d, i) => '<div class="fday"><span class="lbl">' + esc(d.name || '') + '</span>' + dayExercises(d).map((e, j) => '<div class="fex" data-plan="' + esc(p.id) + '" data-item="' + i + '-' + j + '" data-ex="' + esc(e.name) + '"><b>' + esc(e.name) + '<span class="vslot">' + (e.video_url ? ' <span class="vbadge">▶</span>' : '') + '</span>' + (e.notes ? '<small class="mut">' + esc(e.notes) + '</small>' : '') + '</b><span>' + esc([e.sets && e.reps ? e.sets + '×' + e.reps : '', e.load].filter(Boolean).join(' · ')) + '</span></div>').join('') + '</div>').join('') + '<button class="btn ghost sm fedit" type="button" data-plan="' + esc(p.id) + '">Editar ficha</button></details>').join('') + '</div>' : '<div class="empty plan-empty"><h3>Nenhuma ficha montada pra ' + esc(firstName(s.name)) + ' ainda.</h3><p>Aplique um dos seus modelos ou monte a ficha do zero.</p><div class="btnrow plan-acts"><button class="btn pri" type="button" id="applyTpl">' + ic('plus') + 'Aplicar modelo</button><button class="btn" type="button" id="newPlan">' + ic('edit') + 'Criar ficha</button></div></div>') + '</section><div id="treinoExtra" class="tabstack"></div></section>' +
    '<section class="tabpane" data-pane="corpo"><div id="corpoBox" class="tabstack"><div class="skel" style="height:180px"></div></div></section>' +
    '<section class="tabpane" data-pane="checkins"><div id="ckBox" class="tabstack"><div class="skel" style="height:160px"></div></div></section>' +
    '<section class="tabpane" data-pane="anamnese"><div id="flags"></div><section class="card" id="anCard"></section></section>' +
    '<section class="tabpane" data-pane="historico"><section class="card" id="tlCard"><div class="panel-h"><h2>Histórico de atividades</h2></div><div id="tl"></div></section></section>' +
    '</div></div>';
  const commit = () => {
    if (my !== navId) return;
    leaveHome();
    app.innerHTML = html;
    window.scrollTo(0, 0);
    bindTop();
    showTab(tab);
    const copy = $('#copyMessage');
    if (copy) copy.onclick = async () => {
      try { await navigator.clipboard.writeText(message); toast('Mensagem copiada'); }
      catch { prompt('Copie a mensagem', message); }
    };
    $$('.fedit').forEach(b => b.onclick = () => tplForm(pl.find(p => String(p.id) === b.dataset.plan), route, true));
    const backToTreino = () => vStudent(id, 'treino');
    const applyBtn = $('#applyTpl'); if (applyBtn) applyBtn.onclick = () => applyTemplateSheet(s, backToTreino);
    const newPlanBtn = $('#newPlan'); if (newPlanBtn) newPlanBtn.onclick = () => tplForm(null, () => { toast('Ficha criada pra ' + firstName(s.name)); backToTreino(); }, true, s.id);
    $$('.tab').forEach(b => b.onclick = () => { history.replaceState(null, '', '#/aluno/' + enc + (b.dataset.tab === 'resumo' ? '' : '/' + b.dataset.tab)); $('.tabpane .faixa')?.remove(); showTab(b.dataset.tab); });
    drawTimeline(events, 12);
    drawAnamnese(s, an, foco); drawFlags(an);
    if (foco === 'alertas' && !$('#flags .alert')) {
      const alerta = ins?.find(x => x.kind === 'anamnese_flag');
      if (alerta) $('#flags').innerHTML = '<section class="alert bad"><b>Atenção antes de prescrever</b><p>' + esc(alerta.detail) + '</p></section>';
    }
    drawInsights(s, ins);
    const extras = drawExtras(s, my, an, ins);
    const hashInicial = location.hash;
    const focar = () => {
      if (location.hash === hashInicial) focarAluno(tab, foco, titulo, s, my, item, plan);
    };
    if (['treino', 'checkins', 'corpo'].includes(tab)) extras.then(focar);
    else focar();
    markVideos();
    $('#moreBtn').onclick = e => {
      e.stopPropagation(); const box = e.currentTarget.parentElement; const open = $('.menu-pop', box); if (open) return open.remove();
      box.insertAdjacentHTML('beforeend', '<div class="menu-pop"><button id="seedBtn">Gerar atividade de demo</button><button id="cpBtn">Copiar código do convite (' + esc(s.invite_code || '') + ')</button></div>');
      $('#cpBtn').onclick = async () => { try { await navigator.clipboard.writeText(s.invite_code || ''); toast('Código copiado'); } catch { toast('Código: ' + s.invite_code); } };
      $('#seedBtn').onclick = async () => { toast('Gerando atividade…'); try { await api('/dev/seed/' + enc + '?days=365', { method: 'POST', body: {} }); toast('Atividade de demo gerada'); await vStudent(id, tab); } catch (err) { toast(err.message); } };
    };
  };
  if (forward) await window.SobeHome.transition('fwd', String(id), commit);
  else commit();
}

function showTab(t) {
  $$('.tab').forEach(b => { const on = b.dataset.tab === t; b.setAttribute('aria-selected', on); if (on) { const d = $('.tdot', b); if (d) d.hidden = true; b.parentElement.scrollLeft = Math.max(0, b.offsetLeft - 14); } });
  $$('.tabpane').forEach(p => p.hidden = p.dataset.pane !== t);
  const hw = $('.tabpane[data-pane="resumo"] .heat-wrap'); if (hw && t === 'resumo') hw.scrollLeft = hw.scrollWidth;
}
function tabDot(t, lvl) { const d = $('.tab[data-tab="' + t + '"] .tdot'); if (d) { d.hidden = false; d.className = 'tdot ' + (lvl || ''); } }
const KPRIO = { drop_after_load: 0, stopped: 1, anamnese_flag: 2, load_then_absent: 0, streak: 3, load_progress: 4, returning: 4 };
function pcHighlights(ins, name) {
  const l = (Array.isArray(ins) ? ins : []).filter(x => x.kind !== 'anamnese_flag').slice().sort((a, b) => ({ bad: 0, warn: 1, good: 2 }[a.severity] - { bad: 0, warn: 1, good: 2 }[b.severity]) || ((KPRIO[a.kind] ?? 5) - (KPRIO[b.kind] ?? 5))).slice(0, 2);
  if (!l.length) return '';
  return '<div class="hl">' + l.map(x => '<a href="' + destinoInsight(x) + '" class="ins ' + esc(x.severity) + '"><span class="dot"></span><div><b>' + esc(x.title) + '</b>' + (x.kind === 'anamnese_missing' ? '<span>' + esc(anamnesePendingText(name, formTpl)) + '</span>' : x.detail ? '<span>' + esc(x.detail) + '</span>' : '') + '</div></a>').join('') + '</div>';
}
function drawInsights(s, ins) {
  const box = $('#insCard'); const list = (Array.isArray(ins) ? ins : []).filter(x => !(x.kind === 'anamnese_flag' && $('#flags .alert')));
  const sevOrder = { bad: 0, warn: 1, good: 2 };
  box.innerHTML = '<div class="panel-h"><div><h2>Insights</h2><div class="sub">' + (ins ? 'O que os dados dizem sobre ' + esc(firstName(s.name)) : 'Aparecem quando o servidor de insights estiver ligado') + '</div></div><button class="btn sm" id="aiBtn">' + ic('spark') + 'Resumo com IA</button></div>' +
    '<div id="aiOut"></div>' +
    (list.length ? '<div class="ins-list">' + list.slice().sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]).map(x => '<a href="' + destinoInsight(x) + '" class="ins ' + esc(x.severity) + '"><span class="dot"></span><div><b>' + esc(x.title) + '</b><span>' + esc(x.kind === 'anamnese_missing' ? anamnesePendingText(s.name, formTpl) : (x.detail || '')) + '</span></div></a>').join('') + '</div>'
      : '<p class="mut" style="margin:0">Nada pra destacar ainda. Com alguns treinos registrados, aparecem sequências, quedas de frequência e progressão de carga.</p>');
  $('#aiBtn').onclick = async e => {
    const b = e.currentTarget; busy(b, true, 'Lendo o histórico…');
    $('#aiOut').innerHTML = '<div class="ai loading"><span class="lbl"><span class="dot live"></span> A IA está lendo treinos, cargas e anamnese · ~10 s</span><div class="skel" style="height:14px;margin-top:12px;border-radius:7px"></div><div class="skel" style="height:14px;margin-top:8px;width:80%;border-radius:7px"></div><div class="skel" style="height:14px;margin-top:8px;width:60%;border-radius:7px"></div></div>';
    try { const r = await api('/students/' + encodeURIComponent(s.id) + '/insights/ai', { method: 'POST', body: {} }); $('#aiOut').innerHTML = '<div class="ai"><span class="lbl">' + (r.fonte === 'deepseek' ? 'Resumo com IA · fonte: DeepSeek' : 'Resumo automático · fonte: regras (a IA não respondeu)') + '</span><p>' + esc(r.texto || '') + '</p></div>'; }
    catch (x) { $('#aiOut').innerHTML = '<p class="err" style="margin-bottom:12px">Não deu pra gerar o resumo agora. ' + esc(x.message) + '</p>'; }
    busy(b, false);
  };
}

function heatmap(days) {
  const map = new Map(days.map(x => [String(x.date).slice(0, 10), x.count || 0]));
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const start = new Date(today); start.setDate(start.getDate() - 364); start.setDate(start.getDate() - start.getDay());
  const cells = [], months = []; let col = 0, lastM = -1;
  for (let d = new Date(start); d <= today || d.getDay() !== 0; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0 && d > start) col++;
    if (d.getDay() === 0 && d.getMonth() !== lastM && d.getDate() <= 7) { lastM = d.getMonth(); months.push([col, MES[d.getMonth()]]); }
    const k = ymd(d), c = map.get(k) || 0, fut = d > today;
    const l = c === 0 ? '' : c === 1 ? 'l1' : c === 2 ? 'l2' : c <= 4 ? 'l3' : 'l4';
    cells.push('<i class="hc ' + l + (fut ? ' out' : '') + (k === ymd(today) ? ' today' : '') + '" style="--c:' + col + '" title="' + (c ? plural(c, 'registro', 'registros') : 'Nada') + ' em ' + fmtDate(d) + '"></i>');
  }
  const cw = 'calc(var(--cs) + var(--cg))';
  return '<div class="heat-wrap"><div class="heat" role="img" aria-label="Mapa de atividade do último ano"><div class="heat-days"><span></span><span>seg</span><span></span><span>qua</span><span></span><span>sex</span><span></span></div><div>' +
    '<div class="heat-months">' + months.filter((m, i) => i === 0 ? m[0] < 50 : true).map(m => '<span style="left:calc(' + m[0] + ' * ' + cw + ')">' + m[1] + '</span>').join('') + '</div>' +
    '<div class="heat-grid">' + cells.join('') + '</div></div></div></div>' +
    '<div class="heat-leg">Menos<i class="hc"></i><i class="hc l1"></i><i class="hc l2"></i><i class="hc l3"></i><i class="hc l4"></i>Mais</div>';
}
function drawTimeline(events, limit) {
  const box = $('#tl');
  if (!events.length) { box.innerHTML = '<p class="mut" style="margin:0">Nada por aqui ainda. Quando o aluno entrar ou treinar, aparece aqui.</p>'; return; }
  let html = '', last = '';
  const today = ymd(new Date()), yest = ymd(new Date(Date.now() - 864e5));
  for (const ev of events.slice(0, limit)) {
    const d = parseD(ev.at); if (!d) continue; const k = ymd(d);
    if (k !== last) { last = k; html += '<div class="tl-day">' + (k === today ? 'Hoje' : k === yest ? 'Ontem' : esc(d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }))) + '</div>'; }
    const swap = ['exercise_swap', 'swap_request'].includes(ev.kind) && ev.detail;
    const extra = swap ? [swap.exercise, swap.to && '→ ' + swap.to, swap.reason && '· ' + swap.reason].filter(Boolean).join(' ') : '';
    html += '<div class="tl-ev"><span class="tl-ic ' + esc(ev.kind) + '">' + ic(P[ev.kind] ? ev.kind : KIND_IC[ev.kind] || 'spark') + '</span><span class="tl-t">' + esc(KIND[ev.kind] || String(ev.kind).replace(/_/g, ' ')) + (extra ? ' · ' + esc(extra) : '') + '</span><span class="tl-at">' + fmtTime(d) + '</span></div>';
  }
  if (events.length > limit) html += '<button class="btn sm full more" id="timelineMore">Ver mais ' + (events.length - limit) + '</button>';
  box.innerHTML = '<div class="tl">' + html + '</div>';
  const mb = $('#timelineMore'); if (mb) mb.onclick = () => drawTimeline(events, limit + 40);
}
const META = /^(carimbo|timestamp|endere[cç]o de e-?mail|e-?mail|name)\b/i;
let SCHEMA = window.ANAMNESE_SCHEMA || { secoes: [] };
const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const HEALTH = /hist[oó]rico de sa[uú]de|dores e limita/i;
function findAnswer(answers, q, used) {
  const n = norm(q);
  let i = answers.findIndex((a, k) => !used.has(k) && norm(a.question) === n);
  if (i < 0) i = answers.findIndex((a, k) => !used.has(k) && n.length > 12 && (norm(a.question).startsWith(n) || n.startsWith(norm(a.question))) && norm(a.question).length > 12);
  if (i >= 0) used.add(i);
  return i >= 0 ? String(answers[i].answer ?? '').trim() : '';
}
/* agrupa as respostas pelas seções do formulário; o que não casa vai pra "Outras respostas" */
function groupAnamnese(answers) {
  const used = new Set();
  const secs = SCHEMA.secoes.map(sec => ({ titulo: sec.titulo, itens: sec.perguntas.map(q => ({ ...q, resposta: findAnswer(answers, q.pergunta, used) })) }));
  const outras = answers.map((a, k) => ({ a, k })).filter(x => !used.has(x.k) && !META.test(String(x.a.question).trim())).map(x => ({ pergunta: x.a.question, tipo: 'parágrafo', opcoes: [], resposta: String(x.a.answer ?? '').trim() }));
  return { secs, outras };
}
const picked = (q, ans) => { if (!ans) return []; const s = q.opcoes.filter(o => ans.includes(o)); let rest = ans; s.forEach(o => rest = rest.split(o).join('')); rest = rest.replace(/[;,]/g, ' ').trim(); return rest ? s.concat(rest) : s; };
/* sinais de atenção: qualquer "Sim" em saúde/dores, regiões e intensidade da dor */
function redFlags(g) {
  const out = [];
  g.secs.filter(s => HEALTH.test(s.titulo)).forEach(s => s.itens.forEach((q, i) => {
    if ((q.tipo === 'múltipla escolha' || q.tipo === 'lista suspensa') && /^sim\b/i.test(q.resposta)) {
      const nx = s.itens[i + 1]; const det = nx && nx.tipo === 'parágrafo' && nx.resposta ? nx.resposta : '';
      out.push({ lvl: 'bad', t: q.pergunta.replace(/\?$/, ''), d: det });
    }
    if (/^escala/.test(q.tipo) && /dor/i.test(q.pergunta) && Number(q.resposta) > 0) { const v = Number(q.resposta); out.push({ lvl: v >= 7 ? 'bad' : 'warn', t: 'Intensidade da dor: ' + v + '/10', d: '', v }); }
    if (q.tipo === 'caixas de seleção' && /regi[aã]o/i.test(q.pergunta) && q.resposta) out.push({ lvl: 'warn', t: 'Onde dói: ' + picked(q, q.resposta).join(', '), d: '' });
  }));
  return out;
}
function drawFlags(an) {
  const box = $('#flags'); if (!box) return;
  const fl = an ? redFlags(groupAnamnese(an.answers || [])) : [];
  if (!fl.length) { box.innerHTML = ''; return; }
  const seenD = new Set(); fl.forEach(f => { if (f.d && seenD.has(f.d)) f.d = ''; else if (f.d) seenD.add(f.d); });
  const bad = fl.some(f => f.lvl === 'bad');
  box.innerHTML = '<section class="alert ' + (bad ? 'bad' : 'warn') + ' rise"><div class="alert-h"><span class="alert-ic">!</span><div><b>Atenção antes de prescrever</b><div class="small">' + plural(fl.length, 'ponto', 'pontos') + ' da anamnese pedem cuidado</div></div></div><ul>' +
    fl.map(f => '<li class="' + f.lvl + '"><span class="dot"></span><div><b>' + esc(f.t) + '</b>' + (f.d ? '<span>' + esc(f.d) + '</span>' : '') + '</div></li>').join('') + '</ul></section>';
}
function ansHtml(q, health) {
  const a = q.resposta;
  if (q.tipo === 'caixas de seleção') return '<div class="qa-chips">' + picked(q, a).map(o => '<span class="chip">' + esc(o) + '</span>').join('') + '</div>';
  if (/^escala/.test(q.tipo)) { const max = Number(q.opcoes[q.opcoes.length - 1]) || 10, v = Number(a); const pain = /dor/i.test(q.pergunta); return '<div class="scale"><span class="num">' + esc(a) + '<small>/' + max + '</small></span><span class="bar"><i class="' + (pain ? (v >= 7 ? 'bad' : v >= 4 ? 'warn' : '') : '') + '" style="width:' + Math.max(4, v / max * 100) + '%"></i></span></div>'; }
  if (health && q.tipo === 'múltipla escolha' && /^sim$/i.test(a)) return '<span class="qa-a yes">Sim</span>';
  return '<span class="qa-a">' + esc(a) + '</span>';
}
function pendenciasAnamnese(secoes, n) {
  if (!n) return '<h3>Anamnese completa</h3>';
  return '<h3>' + (n === 1 ? 'Falta responder 1 pergunta' : 'Faltam responder ' + n + ' perguntas') + '</h3>' + secoes.map(sec => {
    const faltam = sec.itens.filter(q => !q.resposta);
    return faltam.length ? '<h4>' + esc(sec.titulo) + '</h4><ul class="small">' + faltam.map(q => '<li>' + esc(q.pergunta) + '</li>').join('') + '</ul>' : '';
  }).join('');
}
function drawAnamnese(s, an, foco) {
  const box = $('#anCard'); const answers = (an && an.answers) || [];
  const stampQ = answers.find(x => /^(carimbo|timestamp)/i.test(x.question));
  const g = groupAnamnese(answers);
  const total = g.secs.reduce((t, x) => t + x.itens.length, 0), done = g.secs.reduce((t, x) => t + x.itens.filter(q => q.resposta).length, 0);
  const src = anamneseSource(an);
  box.innerHTML = '<div class="panel-h"><div><h2>Anamnese</h2>' + (an ? '<div class="sub">' + done + ' de ' + total + ' perguntas respondidas' + (stampQ && stampQ.answer ? ' · em ' + esc(String(stampQ.answer).split(' ')[0]) : '') + '</div>' : '') + '</div><div class="btnrow"><button class="btn sm" id="impBtn">' + ic('upload') + 'Importar CSV</button><button class="btn sm ghost" id="edBtn">' + ic('edit') + (an ? 'Editar' : 'Preencher') + '</button></div></div>' +
    (an && foco === 'pendencias' ? pendenciasAnamnese(g.secs, total - done) : '') +
    (an ? '<div class="src"><span class="chip ' + src.cls + '">' + ic(src.icon) + src.label + '</span>' + (an.imported_at ? '<span class="small faint">atualizada em ' + esc(fmtDate(parseD(an.imported_at))) + '</span>' : '') + '</div>' +
      g.secs.concat(g.outras.length ? [{ titulo: 'Outras respostas', itens: g.outras }] : []).map(sec => {
        const it = sec.itens.filter(q => q.resposta); if (!it.length) return '';
        const health = HEALTH.test(sec.titulo);
        return '<details class="an-sec' + (health ? ' health' : '') + '"' + (health || /^1\./.test(sec.titulo) ? ' open' : '') + '><summary><span>' + esc(sec.titulo.replace(/^(\d+)\.\s*/, '')) + '</span><span class="small faint">' + (sec.titulo.match(/^\d+/) ? sec.titulo.match(/^\d+/)[0].padStart(2, '0') : '··') + '</span></summary><div class="qa">' +
          it.map(q => '<div class="qa-i"><span class="qa-q">' + esc(q.pergunta) + '</span>' + ansHtml(q, health) + '</div>').join('') + '</div></details>';
      }).join('')
      : anamneseWaiting(s));
  $('#impBtn').onclick = () => importSheet(s);
  $('#edBtn').onclick = () => editSheet(s, answers);
  const cp = $('#copyAlunoLink');
  if (cp) cp.onclick = async () => {
    const link = alunoLink(s, location.origin);
    try { await navigator.clipboard.writeText(link); toast('Link pro aluno copiado'); } catch { prompt('Copie o link pro aluno', link); }
  };
}

function anamneseWaiting(s) {
  const first = firstName(s.name) || 'o aluno';
  const nq = (SCHEMA?.secoes || []).reduce((t, x) => t + (x.perguntas || []).length, 0);
  const title = (formTpl && String(formTpl.title || '').trim()) || 'Anamnese padrão';
  return '<div class="an-wait"><span class="chip warn an-wait-pill">' + ic('history') + 'Anamnese enviada pro aluno · aguardando resposta</span>' +
    '<h3>' + esc(title) + '</h3><p class="small mut">' + plural(nq, 'pergunta', 'perguntas') + ' · aparece automaticamente quando ' + esc(first) + ' entra no app do aluno. Assim que ' + esc(first) + ' responder, as respostas aparecem aqui.</p>' +
    '<div class="btnrow"><button class="btn sm pri" type="button" id="copyAlunoLink">Copiar link pro aluno</button><a class="btn sm ghost" href="#/anamnese">Trocar formulário</a></div>' +
    '<p class="small faint">Ou use <b>Importar CSV</b> / <b>Preencher</b> acima pra registrar as respostas você mesmo.</p></div>';
}

/* aplicar um modelo de treino na ficha de um aluno já cadastrado */
async function applyTemplateSheet(s, done) {
  const first = firstName(s.name) || 'o aluno';
  let list = [];
  try { list = tplList(await loadTemplates(true)); } catch (e) { toast(e.message); return; }
  const body = list.length
    ? '<p class="hint">' + esc(first) + ' recebe uma cópia do modelo, que você pode ajustar depois.</p><div class="tpl-pick" id="applyList">' +
      list.map(t => '<button type="button" class="tpl-opt apply-opt" data-id="' + esc(t.id) + '"><span><b>' + esc(t.title) + '</b><span class="small mut">' + esc([tplMeta(t), Array.isArray(t.days) ? plural(t.days.length, 'dia', 'dias') : ''].filter(Boolean).join(' · ')) + '</span></span>' + ic('chev') + '</button>').join('') + '</div>'
    : '<div class="empty"><h3>Você ainda não tem modelos</h3><p>Crie o primeiro modelo pra aplicar nos seus alunos, ou monte a ficha do zero.</p><div class="btnrow" style="justify-content:center"><a class="btn pri" href="#/treinos" data-close>Criar primeiro modelo</a><button class="btn" type="button" id="applyScratch">Criar ficha do zero</button></div></div>';
  openSheet('<h2>Aplicar modelo pra ' + esc(first) + '</h2>' + body + '<p class="err" id="applyErr" hidden></p><div class="actions"><button class="btn ghost" data-close>Cancelar</button></div>', root => {
    const scratch = $('#applyScratch', root);
    if (scratch) scratch.onclick = () => { closeSheet(); tplForm(null, () => { toast('Ficha criada pra ' + first); done && done(); }, true, s.id); };
    $$('.apply-opt', root).forEach(b => b.onclick = async () => {
      const err = $('#applyErr', root); err.hidden = true; busy(b, true, 'Aplicando…');
      try {
        await api('/plan-templates/' + encodeURIComponent(b.dataset.id) + '/apply', { method: 'POST', body: { student_id: s.id } });
        closeSheet(); toast('Ficha aplicada pra ' + first); done && done();
      } catch (e) { busy(b, false); showErr(err, e); }
    });
  });
}

/* ---------- importar CSV ---------- */
function importSheet(s) {
  openSheet('<h2>Importar anamnese</h2><p class="hint">No Google Forms: <b>Respostas → ⋮ → Baixar respostas (.csv)</b>. Cada linha vira a anamnese do aluno com o mesmo e-mail. Dá pra importar vários alunos de uma vez.</p>' +
    '<div class="form"><label class="drop" id="drop">' + ic('upload') + '<span><b>Escolher arquivo .csv</b> ou arrastar aqui</span><input type="file" id="csvFile" accept=".csv,text/csv"></label>' +
    '<div class="or">ou cole o conteúdo</div><label class="field"><span class="lbl">CSV</span><textarea id="csvText" placeholder="Carimbo de data/hora,Endereço de e-mail,Nome completo,…"></textarea></label>' +
    '<div class="preview" id="csvPrev" hidden></div><p class="err" id="impErr" hidden></p><div id="impRes"></div>' +
    '<div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn pri" id="doImp">Importar</button></div></div>', root => {
    const ta = $('#csvText', root), prev = $('#csvPrev', root), drop = $('#drop', root);
    const upd = () => { const rows = parseCSV(ta.value); if (rows.length > 1) { prev.hidden = false; const hasMail = rows[0].some(h => /e-?mail/i.test(h)); prev.innerHTML = '<b style="color:var(--ink)">' + plural(rows.length - 1, 'resposta', 'respostas') + '</b> · ' + plural(rows[0].length, 'pergunta', 'perguntas') + (hasMail ? '' : ' · <span style="background:var(--sun);color:var(--ink)">não achei a coluna de e-mail</span>'); } else prev.hidden = true; };
    ta.oninput = upd;
    const load = f => { if (!f) return; const r = new FileReader(); r.onload = () => { ta.value = String(r.result).replace(/^\uFEFF/, ''); upd(); drop.querySelector('span').innerHTML = '<b>' + esc(f.name) + '</b>'; }; r.readAsText(f); };
    $('#csvFile', root).onchange = e => load(e.target.files[0]);
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); load(e.dataTransfer.files[0]); };
    $('#doImp', root).onclick = async e => {
      const b = e.currentTarget, err = $('#impErr', root); err.hidden = true;
      if (parseCSV(ta.value).length < 2) return showErr(err, new Error('O CSV precisa do cabeçalho e de pelo menos uma resposta.'));
      busy(b, true, 'Importando…');
      try {
        const r = await api('/anamnese/import', { method: 'POST', body: { csv: ta.value } });
        const imp = Number(r.imported || 0), un = Array.isArray(r.unmatched) ? r.unmatched : [];
        $('#impRes', root).innerHTML = '<div class="result"><div><span class="num">' + imp + '</span> <b>' + (imp === 1 ? 'anamnese importada' : 'anamneses importadas') + '</b></div>' + (un.length ? '<div class="small" style="background:var(--sun);color:var(--ink)">' + plural(un.length, 'linha ficou', 'linhas ficaram') + ' sem aluno com esse e-mail: ' + esc(un.slice(0, 5).map(u => typeof u === 'string' ? u : (u.email || JSON.stringify(u))).join(', ')) + '</div>' : (typeof r.unmatched === 'number' && r.unmatched ? '<div class="small" style="background:var(--sun);color:var(--ink)">' + plural(r.unmatched, 'linha ficou', 'linhas ficaram') + ' sem aluno correspondente</div>' : '')) + '</div>';
        b.textContent = 'Concluir'; b.disabled = false; b.onclick = () => { closeSheet(); route(); };
      } catch (x) { busy(b, false); showErr(err, x); }
    };
  });
}
function parseCSV(t) {
  t = String(t || '').replace(/^\uFEFF/, '').trim(); if (!t) return [];
  const sep = (t.split('\n')[0].match(/;/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  row.push(f); rows.push(row); return rows.filter(r => r.some(x => x.trim()));
}

/* ---------- editar à mão (usa as seções e tipos do formulário) ---------- */
const toISO = v => { const m = String(v || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''); };
const fromISO = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '/' + m[2] + '/' + m[1] : v; };
function fieldHtml(q, id) {
  const a = q.resposta || '', req = q.obrigatoria ? ' <span class="req">*</span>' : '';
  const lab = '<span class="eq-l">' + esc(q.pergunta) + req + '</span>';
  if (q.tipo === 'parágrafo') return '<label class="ef">' + lab + '<textarea data-q="' + id + '" rows="1">' + esc(a) + '</textarea></label>';
  if (q.tipo === 'data') return '<label class="ef">' + lab + '<input type="date" data-q="' + id + '" value="' + esc(toISO(a)) + '"></label>';
  if (q.tipo === 'múltipla escolha' || q.tipo === 'lista suspensa' || /^escala/.test(q.tipo) || q.tipo === 'caixas de seleção') {
    const multi = q.tipo === 'caixas de seleção'; const sel = multi ? picked(q, a) : [a];
    return '<fieldset class="ef" data-q="' + id + '" data-t="' + (multi ? 'multi' : 'one') + '"><legend class="eq-l">' + esc(q.pergunta) + req + '</legend><div class="opts' + (/^escala/.test(q.tipo) ? ' scale-opts' : '') + '">' +
      q.opcoes.map(o => '<label class="opt"><input type="' + (multi ? 'checkbox' : 'radio') + '" name="q' + id + '" value="' + esc(o) + '"' + (sel.includes(o) ? ' checked' : '') + '><span>' + esc(o) + '</span></label>').join('') + '</div></fieldset>';
  }
  return '<label class="ef">' + lab + '<input data-q="' + id + '" value="' + esc(a) + '"></label>';
}
function editSheet(s, answers) {
  const g = groupAnamnese(answers); const flat = [];
  const meta = answers.filter(a => META.test(String(a.question).trim()));
  const html = g.secs.map(sec => '<section class="ed-sec"><h3>' + esc(sec.titulo) + '</h3>' + sec.itens.map(q => { flat.push(q); return fieldHtml(q, flat.length - 1); }).join('') + '</section>').join('');
  const item = x => '<div class="edit-i"><div class="edit-q"><input class="eq" value="' + esc(x.pergunta) + '" placeholder="Pergunta" aria-label="Pergunta"><button type="button" class="x" aria-label="Remover pergunta" title="Remover">×</button></div><textarea class="ea" rows="1" placeholder="Resposta" aria-label="Resposta">' + esc(x.resposta) + '</textarea></div>';
  openSheet('<h2>' + (answers.length ? 'Editar' : 'Preencher') + ' anamnese</h2><p class="hint">' + esc(firstName(s.name)) + ' · mesmas perguntas do seu Google Forms. Deixe em branco o que não se aplica.</p><div id="edForm">' + html +
    '<section class="ed-sec"><h3>Outras respostas</h3><div class="edit-list" id="edList">' + g.outras.map(item).join('') + '</div><button class="btn sm ghost" id="addQ" type="button">' + ic('plus') + 'Adicionar pergunta</button></section></div>' +
    '<p class="err" id="edErr" hidden></p><div class="actions sheet-foot"><button class="btn ghost" data-close>Cancelar</button><button class="btn pri" id="saveAn">Salvar anamnese</button></div>', root => {
    const list = $('#edList', root);
    list.onclick = e => { const x = e.target.closest('.x'); if (x) x.parentElement.parentElement.remove(); };
    $('#addQ', root).onclick = () => { list.insertAdjacentHTML('beforeend', item({ pergunta: '', resposta: '' })); list.lastElementChild.querySelector('input').focus(); };
    $('#saveAn', root).onclick = async e => {
      const b = e.currentTarget; const ans = meta.map(m => ({ question: m.question, answer: m.answer }));
      flat.forEach((q, i) => {
        let v = '';
        const fs = $('fieldset[data-q="' + i + '"]', root);
        if (fs) v = $$('input:checked', fs).map(x => x.value).join(';');
        else { const el = $('[data-q="' + i + '"]', root); v = el ? el.value.trim() : ''; if (q.tipo === 'data') v = fromISO(v); }
        if (v) ans.push({ question: q.pergunta, answer: v });
      });
      $$('.edit-i', list).forEach(el => { const qq = $('.eq', el).value.trim(); if (qq) ans.push({ question: qq, answer: $('.ea', el).value.trim() }); });
      if (ans.length <= meta.length) return showErr($('#edErr', root), new Error('Responda pelo menos uma pergunta.'));
      busy(b, true);
      try { await api('/students/' + encodeURIComponent(s.id) + '/anamnese', { method: 'PUT', body: { answers: ans } }); closeSheet(); toast('Anamnese salva'); route(); }
      catch (x) { busy(b, false); showErr($('#edErr', root), x); }
    };
  });
}


/* ---------- configure sua anamnese ---------- */
async function vForms() {
  const my = navId;
  app.innerHTML = '<div class="shell">' + topbar() + '<div class="narrow"><div class="skel" style="height:300px;margin-top:20px"></div></div></div>'; bindTop();
  formTpl = undefined; await loadSchema(); if (my !== navId) return;
  const nq = SCHEMA.secoes.reduce((t, s) => t + s.perguntas.length, 0);
  const OPTS = [['newform', 'Criar do zero', 'Monte seu próprio formulário.', 'soon'], ['link', 'Importar formulário existente', 'Google Forms ou outra plataforma compatível.', 'link'], ['upload', 'Importar PDF ou imagem', 'IA identifica as perguntas e monta o formulário para revisão.', 'soon'], ['template', 'Usar modelo pronto', 'Comece com uma anamnese padrão editável.', 'tpl']];
  app.innerHTML = '<div class="shell">' + topbar() + '<div class="narrow"><a class="back" href="#/">' + ic('back') + 'Turma</a>' +
    '<div class="page-h rise"><h1>Configure sua <em>anamnese</em></h1><p>Use o formulário que você já tem. A gente se adapta a você, não o contrário.</p></div>' +
    '<section class="card hero-card rise" style="--k:1"><span class="lbl">Em uso agora</span><h2 style="margin:8px 0 4px;font-size:20px">' + esc(formTpl ? formTpl.title || 'Formulário importado' : 'Nenhum formulário configurado') + '</h2><p class="mut small" style="margin:0">' + plural(SCHEMA.secoes.length, 'seção', 'seções') + ' · ' + plural(nq, 'pergunta', 'perguntas') + (formTpl ? ' · ' + ({ ia: 'lido com IA', parser: 'importado do link', modelo: 'modelo pronto' }[formTpl.source || formTpl.fonte] || 'importado') + ((formTpl.updated_at || formTpl.imported_at) ? ' em ' + esc(fmtDate(parseD(formTpl.updated_at || formTpl.imported_at))) : '') : ' · ainda não configurado') + '</p>' +
    '<div class="sec-chips">' + SCHEMA.secoes.map(s => '<span class="chip">' + esc(s.titulo) + '</span>').join('') + '</div></section>' +
    '<div class="opts-list">' + OPTS.map((o, i) => '<button class="opt-row rise" style="--k:' + (i + 2) + '" data-o="' + o[3] + '"><span class="pm-ic">' + ic(o[0]) + '</span><span class="or-t"><b>' + o[1] + (o[3] === 'soon' ? ' <span class="chip dash">em breve</span>' : '') + '</b><span>' + o[2] + '</span></span>' + ic('chev') + '</button>').join('') + '</div>' +
    '<p class="small faint rise" style="--k:7;margin-top:16px">As respostas dos alunos entram pelo CSV do Google Forms, no perfil de cada aluno (Importar CSV).</p></div></div>';
  bindTop();
  $$('.opt-row').forEach(b => b.onclick = () => {
    const o = b.dataset.o;
    if (o === 'soon') return toast('Em breve');
    if (o === 'tpl') return useDefaultTpl(b);
    if (o === 'tplOld') return openSheet('<h2>Modelo pronto</h2><p class="hint">Anamnese padrão com ' + plural((window.ANAMNESE_SCHEMA || { secoes: [] }).secoes.reduce((t, s) => t + s.perguntas.length, 0), 'pergunta', 'perguntas') + '. É usada sempre que você não importou um formulário próprio, e dá pra editar as respostas de cada aluno.</p>' + (window.ANAMNESE_SCHEMA || { secoes: [] }).secoes.map(s => '<div class="tpl-sec"><b>' + esc(s.titulo) + '</b><span>' + esc(s.perguntas.slice(0, 3).map(q => q.pergunta).join(' · ')) + (s.perguntas.length > 3 ? ' · +' + (s.perguntas.length - 3) : '') + '</span></div>').join('') + '<div class="actions sheet-foot"><button class="btn pri" data-close>Fechar</button></div>');
    openSheet('<h2>Importar do Google Forms</h2><p class="hint">Cola o link do formulário (docs.google.com/forms ou forms.gle). A gente lê só as perguntas; as respostas vêm depois pelo CSV.</p><div class="form"><label class="field"><span class="lbl">Link do formulário</span><input id="fUrl" type="url" inputmode="url" placeholder="https://forms.gle/…"></label><p class="err" id="fErr" hidden></p><div id="fRes"></div><div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn pri" id="fGo">Importar perguntas</button></div></div>', root => {
      $('#fGo', root).onclick = async e => {
        const btn = e.currentTarget, url = $('#fUrl', root).value.trim(), err = $('#fErr', root); err.hidden = true;
        if (!/^https?:\/\/(docs\.google\.com\/forms|forms\.gle)\//.test(url)) return showErr(err, new Error('Esse link não parece do Google Forms.'));
        busy(btn, true, 'Lendo o formulário…');
        try {
          const t = await api('/forms/import-link', { method: 'POST', body: { url } });
          const n = (t.sections || []).reduce((a, s) => a + (s.questions || []).length, 0);
          $('#fRes', root).innerHTML = '<div class="result"><div><span class="num">' + n + '</span> <b>perguntas importadas</b></div><div class="small">' + esc(t.title || '') + ' · ' + plural((t.sections || []).length, 'seção', 'seções') + '</div></div>';
          btn.textContent = 'Concluir'; btn.disabled = false; btn.onclick = () => { closeSheet(); route(); };
        } catch (x) { busy(btn, false); showErr(err, x); }
      };
    });
  });
}

async function useDefaultTpl(b) {
  b.disabled = true; toast('Aplicando o modelo pronto…');
  try { await api('/forms/template/default', { method: 'POST', body: {} }); toast('Modelo pronto em uso'); route(); }
  catch (x) { b.disabled = false; toast(x.message); }
}
function campoVideo(url = '') {
  return '<div class="field"><span class="lbl">Vídeo de demonstração <span class="opt">· opcional</span></span>' +
    '<input id="vFile" type="file" accept="video/mp4,video/quicktime,.mp4,.mov" hidden>' +
    '<button type="button" class="btn ghost" id="vPick">' + ic('upload') + 'Enviar vídeo (mp4 ou mov)</button>' +
    '<span class="small faint" id="vNome" aria-live="polite" style="overflow-wrap:anywhere">Até 60 MB</span>' +
    '<label class="field"><span class="lbl">Ou cole o link do vídeo</span><input id="vUrl" type="url" inputmode="url" placeholder="https://youtu.be/…" value="' + esc(url.startsWith('/') ? '' : url) + '"></label></div>';
}

function prepararVideo(root) {
  const arquivo = $('#vFile', root), link = $('#vUrl', root), nome = $('#vNome', root);
  $('#vPick', root).onclick = () => arquivo.click();
  arquivo.onchange = () => {
    const video = arquivo.files[0];
    if (video) link.value = '';
    nome.textContent = video ? video.name : 'Até 60 MB';
  };
  link.oninput = () => { arquivo.value = ''; nome.textContent = 'Até 60 MB'; };
  return () => {
    const video = arquivo.files[0], url = link.value.trim();
    if (url && !/^https?:\/\/\S+$/.test(url)) throw new Error('Cole um link que começa com https://');
    return { video, url };
  };
}

async function salvarVideo(id, { video, url }) {
  const path = '/exercises/' + encodeURIComponent(id);
  if (!video) return api(path, { method: 'PATCH', body: { video_url: url, video_thumb: '' } });
  if (video.size > 60 * 1024 * 1024) throw new Error('O vídeo deve ter até 60 MB.');
  const body = new FormData();
  body.append('video', video);
  let res;
  try {
    res = await fetch('/api/v1' + path + '/video', { method: 'POST', headers: { Authorization: 'Bearer ' + localStorage.getItem(TK) }, body });
  } catch { throw new Error('Sem conexão. Tente enviar o vídeo de novo.'); }
  const data = await res.json().catch(() => null);
  if (res.status === 401) logout(true);
  if (!res.ok || !data) throw new Error(data?.error || 'Não foi possível enviar o vídeo.');
  return data;
}

function exSheet(x, reload) {
  if (!x) return;
  openSheet('<h2>' + esc(x.name) + '</h2><p class="hint">' + esc([x.grupo, x.equipamento].filter(Boolean).join(' · ')) + (x.privado ? ' · exercício particular' : ' · biblioteca global') + '</p>' +
    (x.video_url ? '<a class="vlink" href="' + esc(x.video_url) + '" target="_blank" rel="noopener"><span class="vplay">▶</span><span class="or-t"><b>Ver vídeo</b><span>' + esc(x.video_url.replace(/^https?:\/\//, '').slice(0, 48)) + '</span></span></a>' : '') +
    '<form class="form" id="vForm">' + campoVideo(x.video_url) + '<p class="err" id="vErr" hidden></p><div class="actions">' + (x.video_url ? '<button type="button" class="btn ghost" id="vDel">Remover vídeo</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>') + '<button class="btn pri" type="submit">Salvar vídeo</button></div></form>', root => {
    const lerVideo = prepararVideo(root);
    const form = $('#vForm', root), remover = $('#vDel', root), salvar = $('[type=submit]', form);
    const save = async excluir => {
      const b = excluir ? remover : salvar;
      try {
        const dados = excluir ? { url: '' } : lerVideo();
        if (!excluir && !dados.video && !dados.url && x.video_url?.startsWith('/')) return closeSheet();
        busy(b, true);
        if (remover) remover.disabled = salvar.disabled = true;
        const atualizado = await salvarVideo(x.id, dados);
        x.video_url = atualizado.video_url;
        if (form.isConnected) closeSheet();
        toast(x.video_url ? 'Vídeo salvo' : 'Vídeo removido');
        reload && reload();
      } catch (e) {
        busy(b, false);
        if (remover) remover.disabled = salvar.disabled = false;
        showErr($('#vErr', form), e);
      }
    };
    form.onsubmit = ev => { ev.preventDefault(); save(false); };
    if (remover) remover.onclick = () => save(true);
  });
}
/* ---------- biblioteca de exercícios ---------- */
let libGroup = '';
let libCache = null;
async function vLib(focusId, { foco, titulo } = {}) {
  if (focusId || titulo) libGroup = '';
  const my = navId;
  app.innerHTML = '<div class="shell">' + topbar() + '<div class="narrow"><div class="skel" style="margin-top:20px"></div><div class="skel" style="margin-top:10px"></div></div></div>'; bindTop();
  const grupos = await optional('/exercises/grupos'); if (my !== navId) return;
  app.innerHTML = '<div class="shell">' + topbar() + '<div class="narrow"><a class="back" href="#/">' + ic('back') + 'Turma</a>' +
    '<div class="page-h rise"><h1>Biblioteca de <em>exercícios</em></h1><p>A biblioteca global e os exercícios que só você usa.</p></div>' +
    '<label class="search rise" style="--k:1">' + ic('search') + '<input id="lq" type="search" placeholder="Buscar exercício…" aria-label="Buscar exercício"></label>' +
    '<div class="filters rise" style="--k:2" role="group" aria-label="Grupo muscular">' + [''].concat(Array.isArray(grupos) ? grupos : []).map(g => '<button class="fchip" data-g="' + esc(g) + '" aria-pressed="' + (libGroup === g) + '">' + esc(g || 'Todos') + '</button>').join('') + '</div>' +
    '<div class="card lib rise" style="--k:3"><div id="libList"></div><div class="pc-sep"></div><button class="lib-new" id="newEx">' + ic('plus') + 'Criar exercício personalizado</button></div></div></div>';
  bindTop();
  let t;
  const load = async () => {
    if (my !== navId) return;
    const q = $('#lq').value.trim(); const box = $('#libList');
    const r = await optional('/exercises?q=' + encodeURIComponent(q) + '&grupo=' + encodeURIComponent(libGroup));
    if (my !== navId || !$('#libList')) return;
    const list = Array.isArray(r) ? r : (r && r.exercises) || [];
    box.innerHTML = r === null ? '<div class="empty slim"><h3>Não deu pra carregar agora</h3><p>Confere a conexão e tenta de novo.</p></div>'
      : !list.length ? (q || libGroup ? '<div class="empty slim"><h3>Nada com "' + esc(q || libGroup) + '"</h3><p>Tenta outro nome ou cria o exercício.</p></div>' : '<div class="empty slim"><h3>Tua biblioteca tá vazia</h3><p>Adiciona os exercícios que tu passa pros alunos.</p></div>')
      : list.map(x => '<button class="ex-row" data-id="' + esc(x.id) + '"><span class="pm-ic">' + ic('workout') + '</span><span class="or-t"><b>' + esc(x.name) + (x.video_url ? ' <span class="vbadge" title="Tem vídeo">▶</span>' : '') + '</b><span>' + (x.privado ? 'Exercício particular · ' : '') + esc([x.grupo, x.equipamento].filter(Boolean).join(' · ')) + '</span></span>' + (x.privado ? '<span class="chip acc">Seu</span>' : ic('chev')) + '</button>').join('');
    libCache = list.length ? list : libCache;
    $$('.ex-row[data-id]', box).forEach(b => b.onclick = () => exSheet(list.find(x => String(x.id) === b.dataset.id), load));
    if (focusId && r) {
      const pedido = focusId; focusId = null;
      const x = list.find(e => String(e.id) === pedido) || list.find(e => e.name === pedido) || list.find(e => norm(e.name) === norm(pedido));
      if (x) {
        exSheet(x, load);
        faixa($('#sheetBody'), titulo || (foco === 'video' ? 'vídeo solicitado' : 'vídeo do exercício'));
        realcar($('#vUrl'));
      } else if (/^\d+$/.test(pedido)) toast('Exercício não encontrado.');
      else novoExercicio(pedido);
    }
  };
  $('#lq').oninput = () => { clearTimeout(t); t = setTimeout(load, 200); };
  $$('.fchip[data-g]').forEach(b => b.onclick = () => { libGroup = b.dataset.g; $$('.fchip[data-g]').forEach(x => x.setAttribute('aria-pressed', x.dataset.g === libGroup)); load(); });
  $('#newEx').onclick = () => novoExercicio();
  const equipamentos = ['Barra', 'Halteres', 'Polia/Cabo', 'Máquina', 'Kettlebell', 'Elástico', 'Peso do corpo', 'Outro'];
  const novoExercicio = pedido => openSheet('<h2>Novo exercício</h2><p class="hint">Fica só na sua biblioteca.</p><form class="form" id="exForm"><label class="field"><span class="lbl">Nome</span><input id="exName" required placeholder="Ex.: Remada adaptada"></label><label class="field"><span class="lbl">Grupo muscular</span><select id="exG">' + (Array.isArray(grupos) ? grupos : ['Peito', 'Costas', 'Pernas']).map(g => '<option>' + esc(g) + '</option>').join('') + '</select></label>' +
    '<div class="field"><span class="lbl">Equipamento <span class="opt">· opcional</span></span>' +
    '<div role="group" aria-label="Equipamento" style="display:flex;flex-wrap:wrap;gap:6px">' +
    equipamentos.map(eq => '<button type="button" class="fchip" data-eq="' + eq + '" aria-pressed="false">' + eq + '</button>').join('') +
    '</div><input id="exEq" aria-label="Outro equipamento" placeholder="Qual equipamento?" hidden></div>' +
    campoVideo() + '<p class="err" id="exErr" hidden></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn pri" type="submit">Salvar exercício</button></div></form>', root => {
    const lerVideo = prepararVideo(root);
    const outro = $('#exEq', root), chips = $$('[data-eq]', root);
    let escolhido = '';
    chips.forEach(chip => chip.onclick = () => {
      escolhido = escolhido === chip.dataset.eq ? '' : chip.dataset.eq;
      chips.forEach(c => c.setAttribute('aria-pressed', c.dataset.eq === escolhido));
      outro.hidden = escolhido !== 'Outro';
      if (!outro.hidden) outro.focus();
    });
    if (pedido) {
      $('#exName', root).value = pedido;
      faixa(root, titulo || 'exercício ainda sem cadastro');
    }
    $('#exForm', root).onsubmit = async ev => {
      ev.preventDefault(); const b = ev.target.querySelector('[type=submit]'); const name = $('#exName', root).value.trim();
      if (!name) return showErr($('#exErr', root), new Error('Dá um nome pro exercício.'));
      const form = ev.target;
      try {
        const dados = lerVideo();
        const equipamento = escolhido === 'Outro' ? outro.value.trim() : escolhido;
        busy(b, true);
        const criado = await api('/exercises', { method: 'POST', body: { name, grupo: $('#exG', root).value, equipamento } });
        let mensagem = 'Exercício criado';
        if (dados.video || dados.url) {
          b.textContent = 'Salvando vídeo…';
          try { await salvarVideo(criado.id, dados); }
          catch (e) { mensagem = 'Exercício criado sem vídeo. ' + e.message; }
        }
        if (form.isConnected) closeSheet();
        toast(mensagem);
        if (my !== navId) return;
        if (pedido) location.hash = '#/biblioteca/' + criado.id;
        else load();
      } catch (x) { busy(b, false); showErr($('#exErr', root), x); }
    };
  });
  load();
}

/* ---------- notificações ---------- */
const notif = { list: [], unread: 0, loaded: false, es: null, ok: true };
const nArr = x => arr(x, 'notificacoes') || arr(x, 'notifications') || arr(x, 'items') || [];
const nTitle = n => n.titulo || n.title || n.texto || n.body || 'Notificação';
const nBody = n => (n.titulo || n.title) ? (n.texto || n.body || n.mensagem || '') : '';
function nRead(n) { return !!(n.lida || n.read || n.lida_em || n.read_at); }
const isVideoReq = n => /v[ií]deo/i.test((n.kind || n.tipo || n.type || '') + ' ' + (n.titulo || n.title || ''));
const nAt = n => n.created_at || n.criada_em || n.at || n.em;
function notifBadge() { updateActions?.(); notif.unread = notif.list.filter(n => !nRead(n)).length; const b = $('#bellBadge'); if (b) { b.hidden = !notif.unread; b.textContent = notif.unread > 9 ? '9+' : notif.unread; } }
async function notifStart() {
  if (!localStorage.getItem(TK)) return;
  if (!notif.loaded) {
    const token = localStorage.getItem(TK);
    notif.loaded = true;
    const r = await optional('/notificacoes');
    if (token !== localStorage.getItem(TK)) return;
    notif.ok = r !== null; notif.list = nArr(r); notifBadge();
  }
  if (!MOCK && !notif.es && notif.ok && window.EventSource) {
    try {
      notif.es = new EventSource('/api/v1/notificacoes/stream?token=' + encodeURIComponent(localStorage.getItem(TK)));
      const on = ev => { let n; try { n = JSON.parse(ev.data); } catch { return; } if (!n || (!n.id && !nTitle(n))) return; if (n.id && notif.list.some(x => x.id === n.id)) return; notif.list.unshift(n); notifBadge(); toast(nTitle(n) + (nBody(n) ? ': ' + nBody(n) : '')); const p = $('#nList'); if (p) drawNotifs(); };
      notif.es.onmessage = on; notif.es.addEventListener('notificacao', on);
      notif.es.onerror = () => { if (notif.es && notif.es.readyState === 2) notif.es = null; };
    } catch {}
  }
}
function markRead(n) {
  if (!n || nRead(n)) return;
  n.lida = true;
  notifBadge();
  api('/notificacoes/' + encodeURIComponent(n.id) + '/lida', { method: 'POST', body: {} }).catch(() => {});
}
function drawNotifs() {
  const box = $('#nList'); if (!box) return;
  box.innerHTML = !notif.ok ? '<div class="empty slim"><h3>Notificações ainda não estão ligadas</h3><p>Quando o servidor liberar, os avisos dos alunos aparecem aqui.</p></div>'
    : !notif.list.length ? '<div class="empty slim"><h3>Tudo em dia por aqui</h3><p>Quando um aluno treinar, se pesar ou fizer check-in, você fica sabendo aqui.</p></div>'
    : notif.list.slice(0, 40).map(n => '<button class="nrow' + (nRead(n) ? '' : ' unread') + (n.prioridade === 'alta' ? ' alta' : '') + '" data-id="' + esc(n.id) + '"><span class="dot"></span><span class="or-t"><b>' + esc(nTitle(n)) + '</b>' + (nBody(n) ? '<span>' + esc(nBody(n)) + '</span>' : '') + '</span><span class="tl-at">' + esc(nAt(n) ? ago(nAt(n)) : '') + '</span>' + (isVideoReq(n) ? '<span class="nvid">▶ Abrir exercício</span>' : '') + '</button>').join('');
  $$('.nrow', box).forEach(b => b.onclick = async () => {
    const n = notif.list.find(x => String(x.id) === b.dataset.id);
    markRead(n); b.classList.remove('unread');
    if (n) abrirAlerta(destinoNotificacao(n), nTitle(n));
  });
}
function openNotif() {
  const pushOk = 'serviceWorker' in navigator && 'PushManager' in window;
  openSheet('<div class="panel-h"><h2>Notificações</h2>' + (notif.unread ? '<button class="btn sm ghost" id="nAll">Marcar tudo como lido</button>' : '') + '</div><div id="nList" class="nlist"></div>' +
    '<div class="push-box"><span class="pm-ic">' + ic('bell') + '</span><span class="or-t"><b>Notificações no celular</b><span id="pushTxt">' + (!pushOk ? 'Este navegador não aceita push. No iPhone, adicione à Tela de Início antes.' : Notification.permission === 'granted' && localStorage.getItem('pv_push') ? 'Ativadas neste aparelho.' : 'Receba "Marina se pesou: 68,4 kg" mesmo com o app fechado.') + '</span></span>' +
    (pushOk && !(Notification.permission === 'granted' && localStorage.getItem('pv_push')) ? '<button class="btn sm pri" id="pushBtn">Ativar notificações no celular</button>' : '') + '</div>', () => {
    drawNotifs();
    const all = $('#nAll'); if (all) all.onclick = () => { notif.list.forEach(n => { n.lida = true; }); api('/notificacoes/lidas', { method: 'POST', body: {} }).catch(() => {}); notifBadge(); drawNotifs(); all.remove(); };
    const pb = $('#pushBtn'); if (pb) pb.onclick = () => enablePush(pb);
  });
}
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4); const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
async function enablePush(btn) {
  busy(btn, true, 'Ativando…');
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Permissão negada. Libere as notificações nas configurações do navegador.');
    const reg = await navigator.serviceWorker.register('/personal/sw.js', { scope: '/personal/' });
    await navigator.serviceWorker.ready;
    const k = await api('/push/vapid-public-key');
    const key = typeof k === 'string' ? k : (k && (k.key || k.public_key || k.publicKey || k.vapid_public_key));
    if (!key) throw new Error('O servidor ainda não tem chave de push.');
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
    await api('/push/subscribe', { method: 'POST', body: sub.toJSON() });
    localStorage.setItem('pv_push', '1'); btn.remove(); $('#pushTxt').textContent = 'Ativadas neste aparelho.'; toast('Notificações ativadas');
  } catch (x) { busy(btn, false); toast(x.message || 'Não deu pra ativar agora.'); }
}

/* ---------- peso, check-ins, cardio x força, sugestões e relatório ---------- */
const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : null; };
const fmtN = (n, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace('.', ',');
function firstArr(x, keys) { if (Array.isArray(x)) return x; if (!x || typeof x !== 'object') return []; for (const k of keys) if (Array.isArray(x[k])) return x[k]; const a = Object.values(x).find(Array.isArray); return a || []; }
function weightPoints(m) {
  let a = firstArr(m, ['entries', 'peso', 'pesos', 'weight', 'metrics', 'metricas', 'items']);
  if (a.some(p => p && (p.kind || p.tipo || p.metric))) a = a.filter(p => /peso|weight/i.test(p.kind || p.tipo || p.metric || ''));
  return a.map(p => ({ at: parseD(p.date || p.data || p.at || p.em || p.created_at), v: num(p.weight_kg ?? p.value ?? p.valor ?? p.peso ?? p.kg ?? p.weight) })).filter(p => p.at && p.v != null).sort((a, b) => a.at - b.at);
}
function weightCard(pts, bs) {
  const imc = bs && num(bs.imc) != null ? '<span class="chip">IMC ' + fmtN(num(bs.imc)) + '</span>' : '';
  if (!pts.length) return '<section class="card rise"><div class="panel-h"><div><h2>Peso</h2>' + (bs && bs.weight_kg ? '<div class="sub">' + (bs.weight_source === 'anamnese' ? 'Informado na anamnese' : 'Última medida') + '</div>' : '') + '</div>' + (bs && bs.weight_kg ? '<div class="wt"><span class="num">' + fmtN(num(bs.weight_kg)) + '</span><small>kg</small></div>' : '') + '</div>' + (imc ? '<div class="wk-chips" style="margin-bottom:12px">' + imc + (bs.height_cm ? '<span class="chip">' + bs.height_cm + ' cm</span>' : '') + '</div>' : '') + '<div class="empty slim"><h3>Sem pesagens ainda</h3><p>Quando o aluno se pesar pelo app, a curva aparece aqui.</p></div></section>';
  const W = 320, H = 110, pad = 6, vs = pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1, t0 = +pts[0].at, t1 = +pts[pts.length - 1].at || t0 + 1;
  const xy = pts.map(p => [pad + (pts.length === 1 ? (W - 2 * pad) : (p.at - t0) / ((t1 - t0) || 1) * (W - 2 * pad)), pad + (1 - (p.v - lo) / span) * (H - 2 * pad)]);
  const line = xy.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
  const last = pts[pts.length - 1].v, d = last - pts[0].v;
  return '<section class="card rise"><div class="panel-h"><div><h2>Peso</h2><div class="sub">' + plural(pts.length, 'pesagem', 'pesagens') + ' · desde ' + esc(fmtDate(pts[0].at)) + '</div></div><div class="wt"><span class="num">' + fmtN(last) + '</span><small>kg</small>' + (pts.length > 1 ? '<span class="delta">' + (d > 0 ? '+' : d < 0 ? '−' : '') + fmtN(Math.abs(d)) + ' kg</span>' : '') + '</div></div>' +
    (imc ? '<div class="wk-chips" style="margin-bottom:8px">' + imc + '</div>' : '') + '<svg class="wchart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Curva de peso"><defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2B2EFF" stop-opacity=".28"/><stop offset="1" stop-color="#2B2EFF" stop-opacity="0"/></linearGradient></defs>' +
    '<path d="' + line + ' L' + xy[xy.length - 1][0].toFixed(1) + ' ' + H + ' L' + xy[0][0].toFixed(1) + ' ' + H + ' Z" fill="url(#wg)"/><path class="wl" d="' + line + '" fill="none" stroke="#2B2EFF" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' +
    '<circle cx="' + xy[xy.length - 1][0].toFixed(1) + '" cy="' + xy[xy.length - 1][1].toFixed(1) + '" r="4" fill="#2B2EFF" stroke="#FFFFFF" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>' +
    '<div class="wscale"><span>' + fmtN(hi) + ' kg</span><span>' + fmtN(lo) + ' kg</span></div></section>';
}
function checkinsCard(c) {
  const a = firstArr(c, ['checkins', 'items']).slice().sort((x, y) => parseD(y.at || y.created_at || y.data || y.date) - parseD(x.at || x.created_at || x.data || x.date));
  if (!a.length) return '<section class="card rise"><div class="panel-h"><h2>Check-ins</h2></div><div class="empty slim"><h3>Nenhum check-in ainda</h3><p>Humor, energia e dor que o aluno registra aparecem aqui.</p></div></section>';
  const row = k => {
    const mood = num(k.humor ?? k.mood), painB = k.dor === true, pain = painB ? null : num(k.dor ?? k.pain ?? k.dor_nivel), en = num(k.energia ?? k.energy), sleep = num(k.sono ?? k.sleep);
    const low = !!k.alerta || painB || (mood != null && mood <= 2) || (pain != null && pain >= 5);
    const at = parseD(k.at || k.created_at || k.data || k.date);
    const pill = (lbl, v, max, bad) => v == null ? '' : '<span class="ck ' + (bad ? 'bad' : '') + '">' + lbl + ' <b>' + fmtN(v, 0) + '</b>/' + max + '</span>';
    return '<div class="ckrow' + (low ? ' low' : '') + '"><div class="ck-h"><b>' + esc(at ? (ymd(at) === ymd(new Date()) ? 'Hoje' : fmtDate(at)) : '') + '</b>' + (low ? '<span class="status risk"><span class="dot"></span>' + (painB ? 'Com dor' : pain != null && pain >= 5 ? 'Dor alta' : 'Humor baixo') + '</span>' : '') + '</div>' +
      '<div class="ck-p">' + pill('Humor', mood, 5, mood != null && mood <= 2) + pill('Energia', en, 5, false) + pill('Sono', sleep, 5, false) + pill('Dor', pain, 10, pain != null && pain >= 5) + (painB ? '<span class="ck bad">Com dor</span>' : '') + '</div>' +
      ((k.nota || k.texto || k.comentario || k.note) ? '<p class="ck-n">“' + esc(k.nota || k.texto || k.comentario || k.note) + '”</p>' : '') + '</div>';
  };
  const lows = a.filter(k => { const m = num(k.humor ?? k.mood), p = k.dor === true ? 10 : num(k.dor ?? k.pain ?? k.dor_nivel); return !!k.alerta || (m != null && m <= 2) || (p != null && p >= 5); }).length;
  return '<section class="card rise"><div class="panel-h"><div><h2>Check-ins</h2><div class="sub">' + plural(a.length, 'registro', 'registros') + (lows ? ' · <span class="bad-t">' + plural(lows, 'pede atenção', 'pedem atenção') + '</span>' : '') + '</div></div></div><div class="cklist">' + a.slice(0, 6).map(row).join('') + '</div></section>';
}
function splitCard(r) {
  const a = firstArr(r, ['semanas', 'weeks', 'resumo', 'items']);
  const get = (o, re) => { for (const [k, v] of Object.entries(o || {})) if (re.test(k) && num(v) != null) return num(v); return 0; };
  const wk = a.map(o => ({ l: o.semana || o.week || o.inicio || o.start || '', c: get(o, /cardio/i), f: get(o, /for[cç]a|strength|muscul/i) })).slice(-8);
  if (!wk.length || !wk.some(w => w.c || w.f)) return '<section class="card rise"><div class="panel-h"><h2>Cardio x força</h2></div><div class="empty slim"><h3>Sem sessões nas últimas semanas</h3><p>Quando ele registrar treinos, a divisão por semana aparece aqui.</p></div></section>';
  const max = Math.max(...wk.map(w => w.c + w.f)) || 1, unit = a.some(o => Object.keys(o).some(k => /min/i.test(k))) ? 'min' : '';
  const tc = wk.reduce((t, w) => t + w.c, 0), tf = wk.reduce((t, w) => t + w.f, 0), pf = Math.round(tf / ((tc + tf) || 1) * 100);
  return '<section class="card rise"><div class="panel-h"><div><h2>Cardio x força</h2><div class="sub">Últimas ' + wk.length + ' semanas · ' + pf + '% força</div></div><div class="legend"><span><i class="f"></i>Força</span><span><i class="c"></i>Cardio</span></div></div>' +
    '<div class="split">' + wk.map((w, i) => { const l = parseD(w.l); return '<div class="sw" title="' + esc((l ? fmtDate(l) : w.l) + ': força ' + fmtN(w.f, 0) + unit + ', cardio ' + fmtN(w.c, 0) + unit) + '"><div class="sb" style="--h:' + ((w.c + w.f) / max * 100).toFixed(1) + '%;--k:' + i + '"><i class="c" style="flex:' + w.c + '"></i><i class="f" style="flex:' + w.f + '"></i></div><span>' + esc(l ? l.getDate() + '/' + (l.getMonth() + 1) : String(w.l).slice(-5)) + '</span></div>'; }).join('') + '</div></section>';
}
function suggestCard(x) {
  const a = firstArr(x, ['sugestoes', 'suggestions', 'items']); if (!a.length) return '';
  const ord = { baixar: 0, subir: 1, manter: 2 };
  const l = a.slice().sort((p, q) => (ord[p.acao] ?? 3) - (ord[q.acao] ?? 3));
  const n = k => a.filter(s => s.acao === k).length;
  const IC = { subir: '↑', manter: '=', baixar: '↓' }, LB = { subir: 'Subir', manter: 'Manter', baixar: 'Baixar' };
  const row = s => '<div class="sg ' + esc(s.acao || '') + '"><span class="sg-ic" aria-hidden="true">' + (IC[s.acao] || '·') + '</span><div class="sg-m"><div class="sg-t"><b>' + esc(s.exercicio || s.exercise || '') + '</b><span class="sg-l">' + (LB[s.acao] || esc(s.acao || '')) + '</span></div>' +
    '<div class="sg-k">' + esc(s.carga_atual || '—') + (s.acao !== 'manter' && s.carga_sugerida ? ' <span class="arr">→</span> <b>' + esc(s.carga_sugerida) + '</b>' : '') + (s.dia ? '<span class="faint"> · ' + esc(String(s.dia).split(' - ')[0]) + '</span>' : '') + '</div>' +
    (s.motivo ? '<p>' + esc(s.motivo) + '</p>' : '') + (x.plan_id && s.acao !== 'manter' && s.carga_sugerida ? '<button type="button" class="btn sm sg-ap" data-i="' + a.indexOf(s) + '">' + (s.acao === 'subir' ? 'Subir' : 'Baixar') + ' pra ' + esc(s.carga_sugerida) + '</button>' : '') + '</div></div>';
  return '<section class="card rise" id="sgCard"><div class="panel-h"><div><h2>Sugestão de carga</h2><div class="sub">' + esc(x.plan_title || 'Ficha ativa') + ' · ' + [n('subir') && n('subir') + ' subir', n('manter') && n('manter') + ' manter', n('baixar') && n('baixar') + ' baixar'].filter(Boolean).join(' · ') + '</div></div></div>' +
    (x.passo_reduzido ? '<div class="sg-note"><span class="dot"></span><span><b>Passo reduzido.</b> Ele costuma treinar menos depois de um aumento de carga, então as subidas aqui são menores.</span></div>' : '') +
    '<div class="sg-list">' + l.slice(0, 4).map(row).join('') + (l.length > 4 ? '<details class="sg-more"><summary>Ver os outros ' + (l.length - 4) + ' exercícios</summary>' + l.slice(4).map(row).join('') + '</details>' : '') + '</div></section>';
}
function reportCard(x) {
  if (!x) return ''; const t = x.texto || x.text || x.resumo || x.markdown; if (!t && !x.titulo) return '';
  return '<section class="card rise"><div class="panel-h"><div><h2>Relatório da semana</h2>' + (x.semana || x.periodo ? '<div class="sub">' + esc(x.semana || x.periodo) + '</div>' : '') + '</div></div><p class="report">' + esc(t || x.titulo) + '</p></section>';
}
async function markVideos() {
  const fx = $$('.fex[data-ex]'); if (!fx.length) return;
  if (!libCache) { const r = await optional('/exercises'); libCache = Array.isArray(r) ? r : (r && r.exercises) || []; }
  const byName = new Map(libCache.map(e => [norm(e.name), e]));
  fx.forEach(el => {
    const n = norm(el.dataset.ex); const e = byName.get(n) || libCache.find(x => norm(x.name).startsWith(n) || n.startsWith(norm(x.name)));
    if (e && e.video_url) { const s = $('.vslot', el); if (s && !s.textContent.trim()) s.innerHTML = ' <span class="vbadge" title="Tem vídeo">▶</span>'; }
    el.tabIndex = 0; el.title = 'Abrir na biblioteca'; el.onclick = () => location.hash = '#/biblioteca/' + encodeURIComponent(e ? e.id : el.dataset.ex);
    el.onkeydown = ev => { if (ev.key === 'Enter') el.click(); };
  });
}
async function drawExtras(s, my, an, ins) {
  if (!$('#treinoExtra')) return; const enc = encodeURIComponent(s.id);
  const [m, ck, ss, sg, rp] = await Promise.all([optional('/students/' + enc + '/metrics'), optional('/students/' + enc + '/checkins'), optional('/students/' + enc + '/sessions/resumo'), optional('/students/' + enc + '/sugestoes-carga'), Promise.resolve(null)]);
  if (my !== navId || !$('#treinoExtra')) return;
  $('#treinoExtra').innerHTML = suggestCard(sg) + (ss ? splitCard(ss) : '');
  $$('.sg-ap').forEach(b => b.onclick = async () => { // aplica a sugestão na ficha; 409 = a ficha mudou desde que a tela abriu
    const x = firstArr(sg, ['sugestoes'])[+b.dataset.i]; busy(b, true, 'Aplicando…');
    try { await api('/plans/' + sg.plan_id + '/exercises/' + x.exercicio_index, { method: 'PATCH', body: { day: x.dia_index, load: x.carga_sugerida, exercise: x.exercicio, from: x.carga_ficha } }); toast('Carga de ' + x.exercicio + ': ' + x.carga_sugerida); route(); }
    catch (e) { busy(b, false); toast(e.message || 'Não deu pra aplicar agora'); }
  });
  $('#corpoBox').innerHTML = m ? weightCard(weightPoints(m), m.basics) : '<section class="card"><div class="panel-h"><h2>Peso e medidas</h2></div><div class="empty slim"><h3>Sem pesagens ainda</h3><p>Quando o aluno se pesar pelo app, a curva aparece aqui.</p></div></section>';
  const cks = ck ? firstArr(ck, ['checkins', 'items']) : [];
  $('#ckBox').innerHTML = ck ? checkinsCard(ck) : '<section class="card"><div class="panel-h"><h2>Check-ins</h2></div><div class="empty slim"><h3>Nenhum check-in ainda</h3><p>Humor, energia e dor que o aluno registra aparecem aqui.</p></div></section>';
  // pontos de atenção nas abas
  const sel = t => $('.tab[data-tab="' + t + '"]').getAttribute('aria-selected') === 'true';
  const recent = cks.filter(k => Date.now() - parseD(k.at || k.created_at) < 7 * 864e5);
  if (!sel('checkins') && recent.some(k => k.alerta || k.dor === true || (num(k.humor ?? k.mood) != null && num(k.humor ?? k.mood) <= 2))) tabDot('checkins', 'bad');
  if (!sel('anamnese') && $('#flags .alert')) tabDot('anamnese', 'bad');
  if (!sel('treino') && Array.isArray(ins) && ins.some(x => x.kind === 'drop_after_load' || x.kind === 'load_then_absent' || x.kind === 'stopped')) tabDot('treino', 'bad');
}

/* ---------- relatório da semana (home) ---------- */
function weekHtml(w, loadingAi) {
  const t = w.treinos || {}; const v = t.variacao;
  const vv = typeof v === 'number' ? (v > 0 ? '+' + v : String(v)) : '';
  const acts = (w.acoes || []).slice(0, 3);
  const up = (w.melhoraram || []).length, down = (w.cairam || []).length;
  return '<section class="card week rise" style="--k:4"><div class="panel-h"><div><span class="lbl">Semana · ' + esc(w.semana ? fmtDate(parseD(w.semana.inicio)) + ' a ' + fmtDate(parseD(w.semana.fim)) : '') + '</span><h2 style="margin-top:6px">O que fazer esta semana</h2></div>' +
    '<div class="wk-n"><span class="num">' + (t.esta_semana ?? '—') + '</span><span><b>treinos</b>' + (vv ? '<span class="' + (v > 0 ? 'ok-t' : v < 0 ? 'bad-t' : 'faint') + '">' + vv + ' vs. semana passada</span>' : '') + '</span></div></div>' +
    (up || down ? '<div class="wk-chips">' + (up ? '<span class="chip acc">' + plural(up, 'aluno melhorou', 'alunos melhoraram') + '</span>' : '') + (down ? '<span class="chip bad"><span class="dot"></span>' + plural(down, 'aluno caiu', 'alunos caíram') + '</span>' : '') + '</div>' : '') +
    (acts.length ? '<ol class="wk-acts">' + acts.map((a, i) => '<li><a href="' + destinoInsight(a) + '"><span class="wk-i num">' + (i + 1) + '</span><span>' + esc(a.texto) + '</span>' + ic('chev') + '</a></li>').join('') + '</ol>' : '<p class="mut" style="margin:0">Nada urgente essa semana. Bom sinal.</p>') +
    '<div class="wk-txt" id="wkTxt">' + (loadingAi ? '<div class="ai loading"><span class="lbl"><span class="dot live"></span> A IA está escrevendo o resumo da semana · pode levar até 1 min</span><div class="skel" style="height:14px;margin-top:12px;border-radius:7px"></div><div class="skel" style="height:14px;margin-top:8px;width:75%;border-radius:7px"></div></div>'
      : w.texto && (w._ia || w.fonte === 'deepseek') ? '<div class="ai' + (w.fonte === 'deepseek' ? '' : ' plain') + '"><span class="lbl">' + (w.fonte === 'deepseek' ? 'Resumo com IA · fonte: DeepSeek' : w.erro && w._ia ? 'Resumo automático · fonte: regras (' + esc(w.erro) + ')' : 'Resumo da semana') + '</span><p>' + esc(w.texto) + '</p></div>' : '') + '</div>' +
    (w.fonte === 'deepseek' || loadingAi ? '' : '<button class="btn sm" id="wkAi">' + ic('spark') + 'Resumo com IA</button>') + '</section>';
}
function drawWeek(my, w) {
  const box = $('#weekBox'); if (!box) return;
  box.innerHTML = '<div class="skel" style="height:200px;margin-bottom:22px"></div>';
  if (my !== navId || !$('#weekBox')) return;
  if (!w) { box.innerHTML = ''; return; }
  const bind = () => { const b = $('#wkAi'); if (b) b.onclick = async () => {
    box.innerHTML = weekHtml(w, true);
    const r = await optional('/relatorio-semanal?ia=1');
    if (my !== navId || !$('#weekBox')) return;
    box.innerHTML = weekHtml(r ? { ...r, _ia: true } : { ...w, _ia: true, erro: 'sem resposta do servidor' }); bind();
  }; };
  box.innerHTML = weekHtml(w); bind();
}

/* ---------- Meus treinos: modelos de treino do personal ---------- */
/* Carregado depois de personal.js: usa app, api, ic, esc, openSheet, closeSheet, toast, busy, showErr, topbar, bindTop. */
const SPLITS = [['ABC', 'A/B/C'], ['Upper/Lower', 'Superior/Inferior'], ['PPL', 'Push/Pull/Legs'], ['Full body', 'Full body'], ['Livre', 'Livre (eu digito)']];
const LETTERS = 'ABCDEF';
function splitDayName(split, i) {
  if (split === 'ABC') return 'Treino ' + LETTERS[i % 6];
  if (split === 'Upper/Lower') return (i % 2 ? 'Inferior' : 'Superior') + (i >= 2 ? ' ' + LETTERS[Math.floor(i / 2)] : ' A');
  if (split === 'PPL') return ['Push', 'Pull', 'Legs'][i % 3];
  if (split === 'Full body') return 'Full body ' + LETTERS[i % 6];
  return '';
}
const tplMeta = t => [t.frequency ? t.frequency + 'x por semana' : '', t.split && t.split !== 'Livre' ? t.split : ''].filter(Boolean).join(' · ');
let tplCache = null;
async function loadTemplates(force) { if (!tplCache || force) tplCache = await api('/plan-templates'); return tplCache; }

async function vTemplates() {
  app.innerHTML = '<div class="shell">' + topbar() + '<div class="narrow"><a class="back" href="#/">' + ic('back') + 'Alunos</a><div class="page-h rise"><h1>Meus <em>treinos</em></h1><p>Modelos prontos pra começar um aluno. Cada aluno recebe uma cópia que você pode ajustar.</p></div><div class="list" id="tplList"><div class="skel"></div><div class="skel"></div></div></div></div>';
  bindTop();
  const my = navId; const list = await loadTemplates(true); if (my !== navId) return;
  const draw = () => {
    $('#tplList').innerHTML = '<button class="btn pri full" id="tplNew">' + ic('plus') + 'Novo modelo</button>' + list.map(t =>
      '<button class="tpl-card rise" data-id="' + t.id + '"><b>' + esc(t.title) + '</b><span class="small mut">' + esc(tplMeta(t)) + '</span>' +
      '<span class="tpl-days">' + t.days.map(d => '<span class="chip">' + esc(d.name) + ' · ' + dayExercises(d).length + '</span>').join('') + '</span></button>').join('') +
      (list.length ? '' : '<div class="empty"><h3>Nenhum modelo</h3><p>Crie o primeiro e use ao registrar alunos.</p></div>');
    $('#tplNew').onclick = () => tplForm(null, redraw);
    $$('.tpl-card').forEach(b => b.onclick = () => tplForm(list.find(t => String(t.id) === b.dataset.id), redraw));
  };
  const redraw = async () => { list.splice(0, list.length, ...(await loadTemplates(true))); draw(); };
  draw();
}

/* editor de dias com a biblioteca: busca, séries, reps e carga por exercício */
let libAll = null;
async function libList() { if (!libAll) { const r = await optional('/exercises'); const l = Array.isArray(r) ? r : (r && r.exercises) || []; if (l.length) libAll = l; return l; } return libAll; }
function dayExercises(day) {
  const source = day.exercises ?? (day.text || day.texto || '');
  return (Array.isArray(source) ? source : [source]).flatMap(x => {
    if (typeof x !== 'string') return x && x.name ? [{ ...x }] : [];
    return x.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
      const m = line.match(/^(.*?)\s+(\d+)\s*[x×]\s*(\S.*)$/);
      return m ? { name: m[1].trim(), sets: +m[2], reps: m[3] } : { name: line, sets: 0, reps: '' };
    });
  });
}
function dxMove(e, i, j, step, disabled) {
  return '<button type="button" class="dx-move" data-d="' + i + '" data-x="' + j + '" data-step="' + step + '" aria-label="' +
    (step < 0 ? 'Subir ' : 'Descer ') + esc(e.name) + '"' + (disabled ? ' disabled' : '') + '>' + (step < 0 ? '↑' : '↓') + '</button>';
}
const dxIn = (e, i, j, k, ph, w) => '<input class="dx-' + k + '" data-k="' + k + '" data-d="' + i + '" data-x="' + j + '"' + (k === 'sets' ? ' type="number" min="0" max="20" inputmode="numeric"' : ' maxlength="20"') + ' value="' + esc(e[k] || '') + '" placeholder="' + ph + '" aria-label="' + w + ' de ' + esc(e.name) + '">';
/* prévia da biblioteca: sem busca mostra os primeiros; com busca filtra por nome/grupo */
function libPreview(list, query, limit = 10) {
  const n = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const raw = String(query || '').trim(), v = n(raw);
  const all = Array.isArray(list) ? list : [];
  const hits = (v ? all.filter(x => n(x.name + ' ' + (x.grupo || '')).includes(v)) : all).slice(0, v ? 6 : limit);
  return { raw, hits, custom: !!v && !hits.some(x => n(x.name) === v) };
}
function libHitsHtml(pv) {
  return (pv.raw ? '' : '<p class="small faint dx-res-h" style="margin:0">Sugestões da biblioteca · digite pra filtrar</p>') +
    pv.hits.map(x => '<button type="button" class="dx-hit" data-n="' + esc(x.name) + '"><b>' + esc(x.name) + '</b><span class="small mut">' + esc(x.grupo || '') + '</span></button>').join('') +
    (pv.custom ? '<button type="button" class="dx-hit" data-n="' + esc(pv.raw) + '"><b>Adicionar “' + esc(pv.raw) + '”</b><span class="small mut">fora da biblioteca</span></button>' : '') +
    (!pv.hits.length && !pv.custom ? '<p class="small faint" style="margin:0">Nenhum exercício na biblioteca.</p>' : '');
}
/* resumo compacto do cartão recolhido: "3×10 · 20 kg" */
function exSummary(e) {
  const sr = e.sets && e.reps ? e.sets + '×' + e.reps : e.sets ? e.sets + ' séries' : e.reps ? String(e.reps) : '';
  return [sr, e.load].filter(Boolean).join(' · ');
}
function sameEx(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }
/* intercala: [A, B, C] + X => [A, X, B, X, C, X]; não duplica se já estiver intercalado */
function isIntercalated(list, name) {
  if (!name || list.length < 2 || list.length % 2) return false;
  return list.every((e, i) => i % 2 ? sameEx(e.name, name) : !sameEx(e.name, name));
}
function intercalateExercises(list, x) {
  if (!list.length || isIntercalated(list, x.name) || list.some(e => e._inter && sameEx(e.name, x.name))) return { list, added: 0 };
  const out = [];
  for (const e of list) { out.push(e); out.push({ name: x.name, sets: +x.sets || 0, reps: x.reps || '', load: x.load || '', notes: x.notes || '', _inter: true }); }
  return { list: out, added: list.length };
}
function removeIntercalated(list, name) {
  if (list.some(e => e._inter)) return list.filter(e => !(e._inter && (!name || sameEx(e.name, name))));
  if (isIntercalated(list, name)) return list.filter((_, i) => i % 2 === 0);
  return list;
}
function daysHtml(days) {
  return days.map((d, i) => '<div class="tpl-day"><label class="field"><span class="lbl">Dia ' + (i + 1) + '</span><input id="dn' + i + '" value="' + esc(d.name) + '" placeholder="Nome do dia (ex.: Push)" maxlength="40"></label>' +
    '<div class="dx-list">' + (d.exercises.length ? d.exercises.map((e, j) => {
      const open = !!e._open, sum = exSummary(e);
      const tools = dxMove(e, i, j, -1, j === 0) + dxMove(e, i, j, 1, j === d.exercises.length - 1) +
        '<button type="button" class="dx-del" data-d="' + i + '" data-x="' + j + '" aria-label="Tirar ' + esc(e.name) + '">×</button>' +
        '<button type="button" class="dx-toggle" data-d="' + i + '" data-x="' + j + '" aria-expanded="' + open + '" aria-label="' + (open ? 'Recolher ' : 'Expandir ') + esc(e.name) + '">' + ic('chev') + '</button>';
      const head = '<div class="dx-head"><button type="button" class="dx-sum" data-d="' + i + '" data-x="' + j + '" aria-expanded="' + open + '"><b>' + esc(e.name) + '</b>' +
        (e._inter ? '<span class="chip acc dx-inter">intercalado</span>' : '') + (sum ? '<span class="chip dx-pill">' + esc(sum) + '</span>' : '') +
        (e.notes ? '<span class="dx-note-ic" title="Tem observação" aria-label="Tem observação">' + ic('note') + '</span>' : '') + '</button>' + tools + '</div>';
      const body = open ? '<div class="dx-body"><span class="dx-f">' + dxIn(e, i, j, 'sets', 'séries', 'Séries') + '<span class="faint">×</span>' + dxIn(e, i, j, 'reps', 'reps', 'Repetições') + dxIn(e, i, j, 'load', 'carga', 'Carga') +
        '</span><label class="field"><span class="lbl">Observação · opcional</span><textarea class="dx-notes" rows="2" data-k="notes" data-d="' + i + '" data-x="' + j + '" placeholder="Ex.: Se doer o ombro, me avisa que eu troco">' + esc(e.notes || '') + '</textarea></label>' +
        '<button type="button" class="btn sm ghost dx-collapse" data-d="' + i + '" data-x="' + j + '">Recolher</button></div>' : '';
      return '<div class="dx-row' + (open ? ' open' : ' collapsed') + (e._inter ? ' inter' : '') + '" data-d="' + i + '" data-x="' + j + '">' + head + body + '</div>';
    }).join('') : '<p class="small faint" style="margin:0">Nenhum exercício ainda.</p>') + '</div>' +
    '<label class="search">' + ic('search') + '<input class="dx-q" data-d="' + i + '" type="search" autocomplete="off" placeholder="Adicionar da biblioteca…" aria-label="Adicionar exercício no dia ' + (i + 1) + '"></label><div class="dx-res" data-d="' + i + '" hidden></div></div>').join('');
}
function syncDays(root, days) {
  days.forEach((d, i) => { const n = $('#dn' + i, root); if (n) { if (n.value !== d.name) d.touched = true; d.name = n.value; } });
  $$('.dx-row [data-k]', root).forEach(x => { const e = days[+x.dataset.d]?.exercises[+x.dataset.x]; if (e) e[x.dataset.k] = x.dataset.k === 'sets' ? (+x.value || 0) : x.value.trim(); });
}
function bindDays(root, days, rerender) {
  $$('.dx-move', root).forEach(b => b.onclick = () => {
    syncDays(root, days);
    const list = days[+b.dataset.d].exercises, from = +b.dataset.x, to = from + +b.dataset.step;
    [list[from], list[to]] = [list[to], list[from]];
    rerender();
    const moves = $$('.dx-move[data-d="' + b.dataset.d + '"][data-x="' + to + '"]:enabled', root);
    (moves.find(m => m.dataset.step === b.dataset.step) || moves[0])?.focus();
  });
  $$('.dx-del', root).forEach(b => b.onclick = () => { syncDays(root, days); days[+b.dataset.d].exercises.splice(+b.dataset.x, 1); rerender(); });
  const setOpen = (d, x, open) => { days.forEach(dd => dd.exercises.forEach(e => { e._open = false; })); if (open) days[d].exercises[x]._open = true; };
  const toggle = b => { syncDays(root, days); const d = +b.dataset.d, x = +b.dataset.x; setOpen(d, x, !days[d].exercises[x]._open); rerender(); };
  $$('.dx-sum, .dx-toggle', root).forEach(b => b.onclick = () => toggle(b));
  $$('.dx-collapse', root).forEach(b => b.onclick = () => { syncDays(root, days); days[+b.dataset.d].exercises[+b.dataset.x]._open = false; rerender(); });
  // clicar fora do cartão aberto recolhe (sem perder o que foi digitado)
  if (typeof root.addEventListener === 'function') {
  if (root._dxOutside) root.removeEventListener('pointerdown', root._dxOutside);
  root._dxOutside = ev => {
    const openRow = $('.dx-row.open', root); if (!openRow || openRow.contains(ev.target)) return;
    if (ev.target.closest('.dx-sum, .dx-toggle, .dx-move, .dx-del')) return;
    syncDays(root, days); days.forEach(dd => dd.exercises.forEach(e => { e._open = false; }));
    setTimeout(() => rerender(), 0);
  };
  root.addEventListener('pointerdown', root._dxOutside);
  $$('.dx-q', root).forEach(q => {
    const i = +q.dataset.d, res = $('.dx-res[data-d="' + i + '"]', root);
    const show = async () => {
      const pv = libPreview(await libList(), q.value);
      if (document.activeElement !== q && q.value.trim() !== pv.raw) return;
      res.innerHTML = libHitsHtml(pv);
      res.hidden = false;
      $$('.dx-hit', res).forEach(h => h.onclick = () => {
        syncDays(root, days); res.hidden = true; q.value = '';
        setOpen(i, 0, false);
        days[i].exercises.push({ name: h.dataset.n, sets: 3, reps: '10', load: '', notes: '', _open: true });
        rerender(i);
      });
    };
    q.onfocus = show; q.onclick = show;
    q.oninput = show;
    q.onkeydown = ev => { if (ev.key === 'Escape') res.hidden = true; };
  });
  if (root._dxCloseRes) root.removeEventListener('pointerdown', root._dxCloseRes);
  root._dxCloseRes = ev => { if (!ev.target.closest('.dx-q, .dx-res')) $$('.dx-res', root).forEach(r => { r.hidden = true; }); };
  root.addEventListener('pointerdown', root._dxCloseRes);
  }
}

/* intercalar exercício (ex.: Bicicleta entre todos os exercícios) */
function interHtml(days) {
  return '<details class="inter-box" id="interBox"><summary>' + ic('history') + '<span>Intercalar exercício entre os treinos</span>' + ic('chev') + '</summary>' +
    '<div class="inter-body"><p class="small mut" style="margin:0">Ex.: Bicicleta entre todos os exercícios. Entra depois de cada exercício do dia.</p>' +
    '<label class="field inter-name"><span class="lbl">Exercício</span><input id="interName" autocomplete="off" maxlength="80" placeholder="Ex.: Bicicleta" value="Bicicleta"></label><div class="dx-res" id="interRes" hidden></div>' +
    '<div class="row2"><label class="field"><span class="lbl">Séries</span><input id="interSets" type="number" min="0" max="20" inputmode="numeric" value="1"></label>' +
    '<label class="field"><span class="lbl">Reps / tempo</span><input id="interReps" maxlength="20" value="2 min"></label></div>' +
    '<label class="field"><span class="lbl">Aplicar em</span><select id="interDay"><option value="all">Todos os dias</option>' + days.map((d, i) => '<option value="' + i + '">Dia ' + (i + 1) + (d.name ? ' · ' + esc(d.name) + '</option>' : '</option>')).join('') + '</select></label>' +
    '<div class="btnrow"><button type="button" class="btn sm pri" id="interApply">Aplicar intercalado</button><button type="button" class="btn sm ghost" id="interRemove">Remover intercalados</button></div>' +
    '<p class="small" id="interMsg" role="status" hidden></p></div></details>';
}
function bindInter(root, days, rerender) {
  const name = $('#interName', root), res = $('#interRes', root); if (!name) return;
  const show = async () => {
    const pv = libPreview(await libList(), name.value, 8);
    res.innerHTML = pv.hits.map(x => '<button type="button" class="dx-hit" data-n="' + esc(x.name) + '"><b>' + esc(x.name) + '</b><span class="small mut">' + esc(x.grupo || '') + '</span></button>').join('');
    res.hidden = !pv.hits.length;
    $$('.dx-hit', res).forEach(h => h.onclick = () => { name.value = h.dataset.n; res.hidden = true; });
  };
  name.onfocus = show; name.onclick = show; name.oninput = show;
  name.onblur = () => setTimeout(() => { res.hidden = true; }, 150);
  const targets = () => { const v = $('#interDay', root).value; return v === 'all' ? days : [days[+v]].filter(Boolean); };
  const msg = t => { const m = $('#interMsg', root); m.textContent = t; m.hidden = false; };
  $('#interApply', root).onclick = () => {
    syncDays(root, days);
    const x = { name: name.value.trim(), sets: +$('#interSets', root).value || 0, reps: $('#interReps', root).value.trim() };
    if (!x.name) return msg('Escolha o exercício pra intercalar.');
    let added = 0, skipped = 0;
    for (const d of targets()) { const r = intercalateExercises(d.exercises, x); d.exercises = r.list; added += r.added; if (!r.added) skipped++; }
    rerender();
    msg(added ? '“' + x.name + '” intercalado em ' + plural(added, 'exercício', 'exercícios') + '.' : skipped ? '“' + x.name + '” já está intercalado (ou o dia está vazio).' : 'Nenhum dia pra aplicar.');
  };
  $('#interRemove', root).onclick = () => {
    syncDays(root, days);
    const nm = name.value.trim();
    let removed = 0;
    for (const d of targets()) { const before = d.exercises.length; d.exercises = removeIntercalated(d.exercises, nm); removed += before - d.exercises.length; }
    rerender();
    msg(removed ? plural(removed, 'exercício intercalado removido', 'exercícios intercalados removidos') + '.' : 'Nenhum intercalado encontrado' + (nm ? ' de “' + nm + '”' : '') + '.');
  };
}

/* mesmo formulário para o modelo (Meus treinos) e para a ficha do aluno (ficha = true) */
function tplForm(t, done, ficha, studentId) {
  const isNew = !t, what = ficha ? 'ficha' : 'modelo';
  const st = { freq: t ? t.frequency : 3, split: t ? t.split : 'ABC', days: t ? (t.days || []).map(d => ({ name: d.name || '', exercises: dayExercises(d) })) : [] };
  const fit = () => { // ajusta o número de dias à frequência e ao nome da divisão; nunca joga fora dia com exercício
    const n = st.freq || st.days.length || 3;
    while (st.days.length < n) st.days.push({ name: '', exercises: [] });
    while (st.days.length > Math.max(n, 1) && !st.days[st.days.length - 1].exercises.length) st.days.pop();
    st.days.forEach((d, i) => { const nm = splitDayName(st.split, i); if (nm && (!d.touched)) d.name = nm; });
  };
  if (isNew) fit();
  const render = (root, focus) => {
    $('#tplDays', root).innerHTML = daysHtml(st.days); bindDays(root, st.days, i => render(root, i));
    const sel = $('#interDay', root);
    if (sel) { const cur = sel.value; sel.innerHTML = '<option value="all">Todos os dias</option>' + st.days.map((d, i) => '<option value="' + i + '">Dia ' + (i + 1) + (d.name ? ' · ' + esc(d.name) : '') + '</option>').join(''); if ([...sel.options].some(o => o.value === cur)) sel.value = cur; }
    bindInter(root, st.days, () => render(root));
    if (focus != null) { const q = $('.dx-q[data-d="' + focus + '"]', root); if (q) q.focus(); }
  };
  const freqs = (ficha ? [0] : []).concat([2, 3, 4, 5, 6]), splits = (ficha ? [['', 'Sem divisão']] : []).concat(SPLITS);
  if (st.split && !splits.some(s => s[0] === st.split)) splits.push([st.split, st.split]);
  openSheet('<h2>' + (isNew ? (ficha ? 'Nova ficha' : 'Novo modelo') : 'Editar ' + what) + '</h2><form class="form" id="tplF" novalidate>' +
    '<label class="field"><span class="lbl">Nome</span><input id="tTitle" maxlength="80" placeholder="Ex.: Hipertrofia ABC" value="' + esc(t ? t.title : '') + '"></label>' +
    '<div class="row2"><label class="field"><span class="lbl">Treinos por semana</span><select id="tFreq">' + freqs.map(n => '<option value="' + n + '"' + (n === st.freq ? ' selected' : '') + '>' + (n ? n + 'x' : 'Sem definir') + '</option>').join('') + '</select></label>' +
    '<label class="field"><span class="lbl">Divisão</span><select id="tSplit">' + splits.map(s => '<option value="' + esc(s[0]) + '"' + (s[0] === st.split ? ' selected' : '') + '>' + esc(s[1]) + '</option>').join('') + '</select></label></div>' +
    interHtml(st.days) + '<div id="tplDays" class="tpl-days-edit"></div>' +
    '<label class="field"><span class="lbl">Observações <span class="opt">· opcional</span></span><textarea id="tNotes" rows="2">' + esc(t ? t.notes : '') + '</textarea></label>' +
    '<p class="err" id="tErr" hidden></p><button class="btn pri full" type="submit">Salvar ' + what + '</button>' + (isNew || ficha ? '' : '<button class="btn ghost full" type="button" id="tDel">Apagar modelo</button>') + '</form>',
    root => {
      render(root);
      const refit = () => { syncDays(root, st.days); st.freq = +$('#tFreq', root).value; st.split = $('#tSplit', root).value; st.days.forEach(d => { d.touched = false; }); fit(); render(root); };
      $('#tFreq', root).onchange = refit; $('#tSplit', root).onchange = refit;
      $('#tplF', root).onsubmit = async ev => {
        ev.preventDefault(); syncDays(root, st.days); const err = $('#tErr', root); err.hidden = true; const b = ev.target.querySelector('[type=submit]');
        const title = $('#tTitle', root).value.trim(); if (!title) return showErr(err, new Error('Dê um nome ao ' + what + '.'));
        const body = { title, notes: $('#tNotes', root).value, frequency: +$('#tFreq', root).value, split: $('#tSplit', root).value,
          days: st.days.map(d => ({ name: d.name.trim(), exercises: d.exercises.map(({ _open, _inter, ...e }) => e) })) };
        busy(b, true);
        const target = planSaveTarget(ficha, t, studentId);
        try { await api(target.path, { method: target.method, body }); tplCache = null; closeSheet(); if (!(ficha && isNew)) toast(ficha ? 'Ficha salva' : 'Modelo salvo'); done && done(); }
        catch (e) { busy(b, false); showErr(err, e); }
      };
      const del = $('#tDel', root);
      if (del) del.onclick = async () => { if (!confirm('Apagar este modelo? As fichas dos alunos não mudam.')) return; try { await api('/plan-templates/' + t.id, { method: 'DELETE' }); tplCache = null; closeSheet(); toast('Modelo apagado'); done && done(); } catch (e) { showErr($('#tErr', root), e); } };
    });
}

/* seletor "Começar com qual treino?" do registrar aluno */
async function tplPicker(box) {
  let list = []; try { list = await loadTemplates(); } catch (e) { return; }
  if (!list.length) return;
  box.innerHTML = '<span class="lbl">Começar com qual treino? <span class="opt">· opcional</span></span><div class="tpl-pick" role="radiogroup">' +
    '<label class="tpl-opt"><input type="radio" name="tplPick" value="" checked><span><b>Nenhum por agora</b><span class="small mut">Monto a ficha depois</span></span></label>' +
    list.map(t => '<label class="tpl-opt"><input type="radio" name="tplPick" value="' + t.id + '"><span><b>' + esc(t.title) + '</b><span class="small mut">' + esc(tplMeta(t)) + ' · ' + t.days.length + ' dias</span></span></label>').join('') + '</div>' +
    '<a class="small" href="#/treinos">Ver ou criar meus treinos</a>';
}
const tplPicked = () => { const r = document.querySelector('input[name=tplPick]:checked'); return r && r.value ? r.value : ''; };

route();
})();
