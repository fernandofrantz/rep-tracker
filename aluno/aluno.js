/* App do aluno — Open Health. Vanilla, sem build. Fala com /api/v1/student/*. */
(() => {
'use strict';
const TK = 'rt_aluno_token';
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = {
  upRight: '<path d="M7 17L17 7M8 7h9v9"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/>',
  down: '<path d="M12 4v11"/><path d="M7 10.5l5 5 5-5"/><path d="M5 20h14"/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l9-11.5h-6L13 3z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  arrow: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  clip: '<rect x="6" y="4" width="12" height="17" rx="2.5"/><path d="M9 4h6v3H9z"/><path d="M9 12h6M9 16h4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 3h5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3-6 7-6s7 2.4 7 6"/>'
};
const ic = n => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + P[n] + '</svg>';
const DIA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const first = n => String(n || '').trim().split(/\s+/)[0] || '';
const initials = n => String(n || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const plural = (n, s, p) => n + ' ' + (n === 1 ? s : p);

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
}

async function api(path, { method = 'GET', body } = {}) {
  const tok = localStorage.getItem(TK);
  let res;
  try {
    res = await fetch('/api/v1' + path, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new Error('Sem conexão. Tenta de novo em instantes.'); }
  let data = null; try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401 && path !== '/student/login') { localStorage.removeItem(TK); viewLogin(); }
    const err = new Error((data && data.error) || 'Algo deu errado (' + res.status + ').'); err.status = res.status; throw err;
  }
  return data;
}

function brandHtml() {
  return '<span class="brand" aria-label="Open Health">Open Health<span class="mark">' + ic('upRight') + '</span></span>';
}

function animateCounts(root = document) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !window.requestAnimationFrame) return;
  root.querySelectorAll('[data-count]').forEach(el => {
    const value = Number(el.dataset.count);
    if (!value || el.dataset.counted) return;
    el.dataset.counted = 'true';
    const start = performance.now();
    function frame(now) {
      if (!el.isConnected) return;
      const k = Math.max(0, Math.min(1, (now - start) / 700));
      el.textContent = Math.round(value * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

/* ---------- login ---------- */
function previewGrid() {
  // Prévia ilustrativa (não são dados reais): mostra como o histórico fica.
  const lv = ['', 'a', 'b', 'c2', 'd'];
  let cells = '';
  for (let c = 0; c < 18; c++) for (let r = 0; r < 4; r++) { const x = (c * 7 + r * 13 + c * r * 3) % 11; const k = x < 4 ? 0 : x < 6 ? 1 : x < 8 ? 2 : x < 10 ? 3 : 4; cells += '<i class="' + lv[Math.min(4, k + (c > 9 ? 1 : 0) * (k ? 1 : 0))] + '"></i>'; }
  return '<div class="prev" aria-hidden="true"><div class="prev-cap"><b>Teu histórico</b><span>cada quadrado é um dia</span></div>' + cells + '</div>';
}

function viewLogin(err) {
  document.title = 'Entrar · Open Health';
  const q = new URLSearchParams(location.search);
  app.innerHTML = '<section class="login"><header class="hero">' + brandHtml() +
    '<h1>Teu treino, pra cima.</h1>' +
    '<p class="lead">Entra com o e-mail e o código que teu personal te mandou.</p></header>' +
    '<form id="lf" class="card" novalidate>' +
    '<label class="field"><span class="lbl">E-mail</span><input id="em" type="email" inputmode="email" autocomplete="email" placeholder="voce@email.com" required></label>' +
    '<label class="field"><span class="lbl">Código de convite</span><input id="cd" class="code" maxlength="6" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="······" required></label>' +
    '<p class="err" id="le"' + (err ? '' : ' hidden') + '>' + esc(err || '') + '</p>' +
    '<button class="btn pri full" type="submit">Entrar ' + ic('upRight') + '</button></form>' +
    previewGrid() +
    '<div class="own">' + ic('lock') + '<span><b>O histórico é teu.</b> Se trocar de personal ou de academia, ele vai junto — e tu pode baixar tudo quando quiser.</span></div>' +
    '</section>';
  if (q.get('email')) $('#em').value = q.get('email');
  if (q.get('codigo')) $('#cd').value = q.get('codigo').toUpperCase();
  $('#cd').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  $('#lf').addEventListener('submit', async ev => {
    ev.preventDefault();
    const email = $('#em').value.trim(), invite_code = $('#cd').value.trim();
    const le = $('#le'), b = ev.target.querySelector('button');
    if (!email || invite_code.length < 4) { le.textContent = 'Preenche o e-mail e o código do convite.'; le.hidden = false; return; }
    b.disabled = true; b.textContent = 'Entrando…';
    try {
      const r = await api('/student/login', { method: 'POST', body: { email, invite_code } });
      localStorage.setItem(TK, r.token);
      history.replaceState(null, '', location.pathname);
      await viewHome();
    } catch (e) { le.textContent = e.message; le.hidden = false; b.disabled = false; b.innerHTML = 'Entrar ' + ic('upRight'); }
  });
}

/* ---------- home ---------- */
let state = { me: null, day: 0, done: {}, an: null };

function streak(days) {
  let i = days.length - 1, n = 0;
  if (i >= 0 && !days[i].count) i--; // hoje ainda pode estar vazio
  for (; i >= 0 && days[i].count > 0; i--) n++;
  return n;
}

function heatmap(days, since) {
  const span = days.slice(-20 * 7);
  if (!span.length) return '';
  const lastIdx = span.length - 1;
  const pad = new Date(span[0].date + 'T12:00:00').getDay();
  const total = pad + span.length, cols = Math.ceil(total / 7);
  let cells = '', months = '', lastM = -1, lastCol = -9, sum = 0;
  for (let k = 0; k < total; k++) {
    if (k < pad) { cells += '<i class="c x"></i>'; continue; }
    const d = span[k - pad], n = d.count || 0; sum += n;
    const lv = n === 0 ? '' : n === 1 ? ' l1' : n === 2 ? ' l2' : n === 3 ? ' l3' : ' l4';
    const col = Math.floor(k / 7), m = +d.date.slice(5, 7) - 1;
    if (k % 7 === 0 || k === pad) { if (m !== lastM && col < cols - 1 && col - lastCol >= 3) { lastCol = col; months += '<span style="left:calc(' + col + ' * (var(--cs) + var(--cg)))">' + MES[m] + '</span>'; } lastM = m; }
    const dt = new Date(d.date + 'T12:00:00');
    const label = DIA[dt.getDay()] + ', ' + dt.getDate() + ' ' + MES[m] + ' · ' + (n ? plural(n, 'registro', 'registros') : 'sem registro');
    const pre = since && d.date < since && !n ? ' pre' : '';
    cells += '<i class="c' + lv + pre + (k - pad === lastIdx ? ' today' : '') + '" style="--c:' + col + '" data-tip="' + esc(label) + '" role="img" aria-label="' + esc(label) + '"></i>';
  }
  return '<div class="heat-wrap"><div class="heat" role="group" aria-label="' + plural(sum, 'registro', 'registros') + ' nas últimas 20 semanas"><div class="heat-days" aria-hidden="true"><span></span><span>seg</span><span></span><span>qua</span><span></span><span>sex</span><span></span></div>' +
    '<div><div class="heat-months" aria-hidden="true">' + months + '</div><div class="heat-grid">' + cells + '</div></div></div></div>' +
    '<div class="legend" aria-hidden="true">menos <i class="c"></i><i class="c l1"></i><i class="c l2"></i><i class="c l3"></i><i class="c l4"></i> mais</div>';
}

function bindHeat() {
  const heat = $('.heat'); if (!heat) return;
  let tip = null, timer;
  heat.addEventListener('click', e => {
    const c = e.target.closest('.c[data-tip]'); if (!c) return;
    if (tip) tip.remove();
    tip = document.createElement('div'); tip.className = 'tip'; tip.textContent = c.dataset.tip; heat.appendChild(tip);
    const hb = heat.getBoundingClientRect(), cb = c.getBoundingClientRect();
    tip.style.left = Math.min(Math.max(cb.left - hb.left + cb.width / 2, 70), hb.width - 70) + 'px';
    tip.style.top = (cb.top - hb.top - 8) + 'px';
    clearTimeout(timer); timer = setTimeout(() => { tip && tip.remove(); tip = null; }, 1500);
  });
}

function exLine(e) {
  const bits = [];
  if (e.sets) bits.push(e.sets + ' × ' + (e.reps || '—'));
  else if (e.reps) bits.push(e.reps + ' reps');
  if (e.load) bits.push(/[a-z]/i.test(e.load) ? e.load : e.load + ' kg');
  if (e.rest_s) bits.push(e.rest_s + 's descanso');
  return bits.join(' · ');
}

function nextDayIndex(plan, events) {
  const last = events.find(e => e.kind === 'workout' && e.detail && e.detail.plan_day);
  if (!last) return 0;
  const i = plan.days.findIndex(d => d.name === last.detail.plan_day);
  return i < 0 ? 0 : (i + 1) % plan.days.length;
}

function planCard(plan, suggested) {
  if (!plan) return '<section class="void"><h2>Teu personal ainda não mandou treino</h2><p>Quando chegar, ele aparece aqui. Enquanto isso, dá pra registrar um treino livre.</p></section>';
  const day = plan.days[state.day] || { name: '', exercises: [] };
  const tabs = plan.days.length > 1 ? '<div class="tabs" role="tablist">' + plan.days.map((d, i) =>
    '<button class="tab" role="tab" data-day="' + i + '" aria-selected="' + (i === state.day) + '">' + esc(d.name) + (i === suggested ? '<span class="nx">hoje</span>' : '') + '</button>').join('') + '</div>' : '';
  const X = window.AL.ex;
  const exs = day.exercises.length ? day.exercises.map((e, i) => {
    const on = state.done[i], last = X ? window.AL.lastLine(e.name) : '';
    return '<div class="ex' + (on ? ' on' : '') + '" data-ex="' + i + '"><button class="ex-row" type="button" aria-pressed="' + !!on + '"><span class="tick">' + ic('check') + '</span><span class="ex-t"><b>' + esc(e.name) + '</b><span>' + esc(exLine(e)) + '</span>' + (e.notes ? '<i>' + esc(e.notes) + '</i>' : '') + (last ? '<i class="last">' + esc(last) + '</i>' : '') + '</span></button>' +
      (window.AL.openSwap ? '<button type="button" class="vid none swap" aria-label="Trocar ' + esc(e.name) + '">Trocar</button>' : '') +
      '<div class="vid-row">' + (window.AL.camBtn ? window.AL.camBtn(e, i) : '') + (window.AL.videoBtn ? window.AL.videoBtn(e) : '') + '</div>' +
      (on ? '<div class="ex-in"><label>Séries<input inputmode="numeric" data-f="sets_done" value="' + esc(on.sets_done) + '"></label><label>Reps<input inputmode="text" data-f="reps" value="' + esc(on.reps) + '"></label><label>Carga<input inputmode="decimal" data-f="load" value="' + esc(on.load) + '"></label></div><div class="ex-act">' + (e.rest_s ? '<button type="button" class="btn sm" data-rest="' + e.rest_s + '">' + ic('timer') + ' Descansar ' + e.rest_s + 's</button>' : '') + '<span class="chip acc pr" ' + (X && window.AL.isPR(e.name, on.load) ? '' : 'hidden') + '>' + ic('trophy') + ' Novo recorde</span></div>' : '') + '</div>';
  }).join('') : '<p class="empty">Esse dia ainda não tem exercícios.</p>';
  const total = day.exercises.length;
  const done = day.exercises.filter((_, i) => state.done[i]).length;
  const progress = total ? `<div class="progress${done === total ? ' complete' : ''}"><span>${done} de ${plural(total, 'exercício', 'exercícios')}</span>
    <progress max="${total}" value="${done}" aria-label="Exercícios concluídos"></progress></div>` : '';
  return '<section id="plan"><h3>' + esc(plan.title) + '</h3>' +
    (plan.notes ? '<p class="plan-notes">' + esc(plan.notes) + '</p>' : '') +
    tabs + progress + '<div class="exs">' + exs + '</div></section>';
}

function logCard(events) {
  const ws = events.filter(e => e.kind === 'workout').slice(0, 5);
  if (!ws.length) return '';
  const X = window.AL.ex;
  return '<section class="card"><div class="card-h"><div><span class="lbl">Últimos treinos</span></div></div><div class="log">' + ws.map(e => {
    const d = new Date(e.at), det = e.detail || {};
    const ex = (det.exercises_done || []), cardio = det.kind === 'cardio';
    const title = cardio ? 'Cardio' + (det.modality ? ' · ' + det.modality : '') : (det.plan_day || 'Treino livre');
    const dur = X ? X.humanDur(det.duration_s ?? (det.duracao_min != null ? det.duracao_min * 60 : null)) : null;
    let sub = cardio ? [det.minutes ? det.minutes + ' min' : '', det.distance_km ? String(det.distance_km).replace('.', ',') + ' km' : ''].filter(Boolean).join(' · ') : ex.length ? ex.slice(0, 2).map(x => x.name + (x.load ? ' ' + x.load + (/^[d.,]+$/.test(String(x.load)) ? ' kg' : '') : '')).join(' · ') + (ex.length > 2 ? ' +' + (ex.length - 2) : '') : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (dur && !cardio) sub += ' · ' + dur;
    const auto = det.auto_encerrada || det.auto_closed || det.closed_automatically;
    return '<div class="log-i"><div class="log-d"><span class="num">' + d.getDate() + '</span><small>' + MES[d.getMonth()] + '</small></div><div class="log-t"><b>' + esc(title) + '</b><span>' + esc(sub || '—') + '</span>' + (auto ? '<span class="chip" style="margin-top:6px">encerrado automaticamente</span>' : '') + '</div></div>';
  }).join('') + '</div></section>';
}

function msgCard() {
  const tr = state.me.trainer || {}, evs = ((state.me.activity || {}).events || []).filter(e => e.kind === 'load_change' && e.detail).slice(0, 3);
  if (!evs.length) return '';
  const nm = tr.name || 'Teu personal';
  return '<section class="card"><div class="card-h"><div><span class="lbl">Do teu personal</span></div></div><div class="msgs">' + evs.map(e => {
    const d = e.detail, dt = new Date(e.at);
    return '<div class="msg"><span class="ava">' + esc(initials(nm)) + '</span><div class="bub"><b>' + esc(first(nm)) + '</b> subiu a carga de <b>' + esc(d.exercise) + '</b>: ' + esc(d.old || '—') + ' → <span class="up">' + esc(d.new) + '</span><small>' + dt.getDate() + ' ' + MES[dt.getMonth()] + '</small></div></div>';
  }).join('') + '</div></section>';
}

function heroHtml(me, days) {
  const name = me.student.name;
  const n = Number(me.stats?.workouts_last_7d) || 0;
  const recent = days.slice(-7);
  const max = Math.max(1, ...recent.map(d => d.count));
  const bars = recent.map((d, i) => {
    const label = DIA[new Date(d.date + 'T12:00:00').getDay()];
    const count = Number(d.count) || 0;
    return `<div role="img" aria-label="${label}, ${plural(count, 'registro', 'registros')}">
      <i class="${count ? '' : 'zero'}" style="--i:${i};height:${10 + 42 * count / max}px"></i>${label}</div>`;
  }).join('');
  return `<header class="hero">
    <div class="top">${brandHtml()}<span class="ava" title="${esc(name)}">${esc(initials(name))}</span>
      <button class="iconbtn" id="out" aria-label="Sair">${ic('out')}</button></div>
    <h1>Bora, ${esc(first(name))}.</h1>
    <p>${me.trainer?.name ? 'com ' + esc(me.trainer.name) : 'Open Health'}</p>
    <div class="headline"><span class="sr">${n}</span><span aria-hidden="true" data-count="${n}">${n}</span>
      <span>${n === 1 ? 'treino' : 'treinos'} nos<br>últimos 7 dias</span></div>
    ${bars ? '<div class="sky">' + bars + '</div><small>Registros por dia</small>' : ''}
  </header>`;
}

function insightsHtml() {
  const auto = window.AL.ex?.autoClosed ? `<section class="note">
    <b>Treino encerrado automaticamente</b>
    <p>Teu último treino ficou aberto e foi fechado sem duração. Registra os exercícios abaixo pra não perder o treino.</p>
    <button class="btn sm" id="autoOk">Entendi</button></section>` : '';
  const deckCards = (window.AL.checkinCard?.() || '') + (window.AL.anamneseCard?.() || '');
  const msg = msgCard();
  return deckCards || msg || auto ? '<section><h2>Agora</h2>' + auto + (deckCards ? '<div class="deck">' + deckCards + '</div>' : '') + msg + '</section>' : '';
}

function activityHtml(days, events, student) {
  const active = days.slice(-30).filter(d => d.count > 0).length;
  const st = streak(days);
  return (window.AL.evolucaoCard?.(state.me) || '') +
    `<section class="kpis"><div><span class="lbl">Sequência</span><span class="num">${st}</span><p>${st === 1 ? 'dia seguido' : 'dias seguidos'}</p></div>
    <div><span class="lbl">30 dias</span><span class="num">${active}</span><p>${active === 1 ? 'dia ativo' : 'dias ativos'}</p></div></section>` +
    (window.AL.corpoCard?.(state.me) || '') + (window.AL.metricsCard?.() || '') +
    '<section class="card"><h3>Teu histórico</h3><p class="sub">' +
    plural(days.reduce((t, d) => t + d.count, 0), 'registro', 'registros') + ' no último ano</p>' +
    heatmap(days, (student.created_at || '').slice(0, 10)) + '</section>' + logCard(events);
}

function render() {
  const me = state.me, days = me.activity?.days || [], events = me.activity?.events || [];
  const plan = me.active_plan?.days?.length ? me.active_plan : null;
  const suggested = plan ? nextDayIndex(plan, events) : -1;
  document.title = 'Meu treino · Open Health';
  window.AL.ex?.hist?.();
  app.innerHTML = '<div class="wrap">' + heroHtml(me, days) + insightsHtml() +
    '<div id="train">' + trainHtml(plan, suggested) + '</div>' + activityHtml(days, events, me.student) +
    '<section class="card"><div class="export"><span class="ico-wrap">' + ic('down') + '</span><div style="flex:1"><b>Baixar meu histórico</b><p>Tudo em JSON: fichas, treinos, anamnese. É teu.</p></div></div><button class="btn full" id="exp" style="margin-top:14px">' + ic('down') + ' Baixar</button></section>' +
    '</div>' +
    dockHtml();
  const hw = $('.heat-wrap'); if (hw) hw.scrollLeft = hw.scrollWidth;
  animateCounts(app);
  bindHeat();
  if (window.AL.bindAnamnese) window.AL.bindAnamnese();
  bind(plan);
  syncDock(plan);
  bindExtras();
}

function trainHtml(plan, suggested) {
  const X = window.AL.ex;
  return '<h2>Treino de hoje</h2>' + (X ? window.AL.kindSwitch() : '') + (X && X.kind === 'cardio' ? window.AL.cardioCard() : planCard(plan, suggested));
}

function dockHtml() {
  const X = window.AL.ex, sess = X && X.session;
  if (sess) return '<div class="dock" id="dock"><div class="in"><div class="sess"><div><span class="lbl">Treino em andamento</span><span class="num sess-t" id="sessClock">0:00</span></div><button class="btn sm" id="discard">Descartar</button></div><p class="sess-w" id="sessWarn" hidden>Esse treino ficou aberto por muito tempo. Finaliza sem duração pra não registrar tempo errado.</p><button class="btn pri full" id="reg">Finalizar treino</button></div></div>';
  return '<div class="dock" id="dock"><div class="in dock-row"><button class="btn" id="quick">Só registrar</button><button class="btn pri" id="reg" style="flex:1">Iniciar treino</button></div></div>';
}

function syncDock(plan) {
  const X = window.AL.ex, n = Object.keys(state.done).length, b = $('#reg');
  if (!b || !X) return;
  const count = n && X.kind !== 'cardio' ? ' <span class="count">' + n + '</span>' : '';
  b.innerHTML = (X.session ? 'Finalizar treino' + count : 'Iniciar treino') + ic('upRight');
  const quick = $('#quick');
  if (quick) quick.innerHTML = 'Só registrar' + count;
}

function bindExtras() {
  const X = window.AL.ex; if (!X) return;
  if (window.AL.bindCheckin) window.AL.bindCheckin();
  if (window.AL.bindMetrics) window.AL.bindMetrics();
  window.AL.bindKind();
  const ok = $('#autoOk'); if (ok) ok.onclick = () => { if (X.autoClosed && X.autoClosed.id) { try { localStorage.setItem('rt_' + state.me.student.id + '_auto_seen_' + X.autoClosed.id, 'true'); } catch {} } X.autoClosed = null; ok.closest('.note').remove(); };
  X.startTick();
  if (window.AL.bindVideos) window.AL.bindVideos();
}

function rerenderTrain() {
  const X = window.AL.ex, plan = state.me.active_plan && state.me.active_plan.days && state.me.active_plan.days.length ? state.me.active_plan : null;
  const events = (state.me.activity && state.me.activity.events) || [];
  const t = $('#train'); if (!t) return;
  t.innerHTML = trainHtml(plan, plan ? nextDayIndex(plan, events) : -1);
  const dock = $('#dock'); if (dock) dock.outerHTML = dockHtml();
  bind(plan); syncDock(plan); bindExtras();
}
window.AL_rerenderTrain = rerenderTrain;

function bind(plan) {
  const selected = $('#plan .tab[aria-selected="true"]');
  if (selected) {
    const tabs = selected.parentElement;
    tabs.scrollLeft = selected.offsetLeft - (tabs.clientWidth - selected.offsetWidth) / 2;
  }
  $('#out').onclick = () => { localStorage.removeItem(TK); state = { me: null, day: 0, done: {} }; viewLogin(); };
  document.querySelectorAll('#plan .tab').forEach(t => t.onclick = () => { state.day = +t.dataset.day; state.done = {}; rerenderPlan(plan); });
  document.querySelectorAll('.ex').forEach(el => {
    const i = +el.dataset.ex, e = plan.days[state.day].exercises[i];
    const swap = el.querySelector('.swap'), day = state.day;
    if (swap) swap.onclick = () => window.AL.openSwap(plan.id, day, i, e, updated => {
      plan.days[day].exercises[i] = updated;
      if (state.me?.active_plan !== plan || state.day !== day) return;
      if (state.done[i]) state.done[i].name = updated.name;
      rerenderPlan(plan);
    });
    el.querySelector('.ex-row').onclick = () => {
      if (state.done[i]) delete state.done[i];
      else state.done[i] = { name: e.name, sets_done: e.sets || '', reps: /^\d+(\s*[-–]\s*\d+)?$/.test(String(e.reps || '').trim()) ? String(e.reps).split(/[-–]/).pop().trim() : '', load: e.load || '' };
      if (state.done[i] && window.AL.ex) window.AL.ex.ping();
      rerenderPlan(plan);
    };
    el.querySelectorAll('input').forEach(inp => inp.oninput = () => { state.done[i][inp.dataset.f] = inp.value; if (inp.dataset.f === 'load') { const pr = el.querySelector('.pr'); if (pr) pr.hidden = !window.AL.isPR(e.name, inp.value); } });
  });
  $('#reg').onclick = () => primary(plan);
  const q = $('#quick'); if (q) q.onclick = () => register(plan, false);
  const dc = $('#discard'); if (dc) dc.onclick = async () => { if (!confirm('Descartar esse treino sem registrar?')) return; dc.disabled = true; try { await window.AL.ex.cancel(); state.done = {}; rerenderTrain(); toast('Treino descartado.'); } catch (e) { toast(e.message); dc.disabled = false; } };
  document.querySelectorAll('[data-rest]').forEach(b => b.onclick = () => window.AL.ex.rest(+b.dataset.rest));
  $('#exp').onclick = exportJSON;
}

function rerenderPlan(plan) {
  const old = $('#plan'); if (!old) return;
  const events = (state.me.activity && state.me.activity.events) || [];
  const tmp = document.createElement('div'); tmp.innerHTML = planCard(plan, nextDayIndex(plan, events));
  old.replaceWith(tmp.firstChild);
  bind(plan); syncDock(plan);
  if (window.AL.bindVideos) window.AL.bindVideos();
}

async function primary(plan) {
  const X = window.AL.ex, b = $('#reg');
  if (X.session) return register(plan, true);
  b.disabled = true;
  try { await X.start(); rerenderTrain(); if (X.prevClosed) { X.prevClosed = false; toast('Teu treino anterior foi encerrado automaticamente'); } }
  catch (e) { toast(e.message); b.disabled = false; }
}

const workoutCount = () => ((state.me.activity && state.me.activity.events) || []).filter(e => e.kind === 'workout').length;

async function register(plan, timed) {
  const X = window.AL.ex, b = $('#reg'), q = $('#quick');
  const cardio = X.kind === 'cardio';
  const day = !cardio && plan ? plan.days[state.day] : null;
  const exercises_done = cardio ? [] : Object.keys(state.done).sort((a, b) => a - b).map(k => state.done[k]);
  let body;
  if (cardio) {
    const mins = parseInt(String(X.cardio.minutes).replace(/\D/g, ''), 10);
    if (!X.cardio.modality) return toast('Escolhe a modalidade do cardio.');
    if (!mins || mins < 1 || mins > 600) return toast('Quantos minutos? Entre 1 e 600.');
    body = { kind: 'cardio', modality: String(X.cardio.modality).trim().toLowerCase(), minutes: mins };
    const km = String(X.cardio.distance || '').replace(',', '.').trim(); if (km && isFinite(+km) && +km > 0) body.distance_km = km;
  } else body = day ? { plan_day: day.name, exercises_done } : {};
  const prs = exercises_done.filter(e => window.AL.isPR(e.name, e.load));
  b.disabled = true; if (q) q.disabled = true; b.textContent = 'Registrando…';
  try {
    let secs = null, auto = false, before = workoutCount();
    if (timed) {
      const r = await X.finish(body); secs = r.secs; auto = !!(r.data && (r.data.auto_closed || r.data.closed_automatically));
      state.me = await api('/student/me');
      if (workoutCount() === before) await api('/student/workout', { method: 'POST', body: secs ? { ...body, duration_s: secs } : body });
    } else await api('/student/workout', { method: 'POST', body });
    const n = exercises_done.length, dur = X.humanDur(secs);
    const sh = document.createElement('div'); sh.className = 'sheet';
    sh.innerHTML = '<div class="box" role="dialog" aria-modal="true" aria-label="Treino registrado"><div class="big-check">' + ic('check') + '</div><h2>Treino registrado</h2><p>' + (cardio ? 'Cardio · ' + esc(body.modality) + ' · ' + body.minutes + ' min' : day ? esc(day.name) + (n ? ' · ' + plural(n, 'exercício', 'exercícios') : '') : 'Treino livre') + (dur ? ' · ' + dur : '') + '. Já tá no teu histórico' + (state.me.trainer && state.me.trainer.name ? ' e ' + esc(first(state.me.trainer.name)) + ' vê também' : '') + '.</p>' +
      (auto ? '<p style="margin-top:-12px"><span class="chip">encerrado automaticamente</span></p>' : '') +
      (prs.length ? '<div class="prs">' + prs.map(p => '<span class="chip acc">' + ic('trophy') + ' ' + esc(p.name) + ' · ' + esc(/[a-z]/i.test(p.load) ? p.load : p.load + ' kg') + '</span>').join('') + '</div>' : '') + '<button class="btn pri full">Fechar</button></div>';
    document.body.appendChild(sh);
    const closeSheet = () => { sh.classList.add('out'); setTimeout(() => sh.remove(), 280); };
    const close = sh.querySelector('button');
    close.onclick = closeSheet;
    close.focus();
    sh.onclick = e => { if (e.target === sh) closeSheet(); };
    state.done = {}; X.cardio = { modality: '', minutes: '', distance: '' };
    state.me = await api('/student/me');
    if (plan) state.day = nextDayIndex(state.me.active_plan || plan, state.me.activity.events);
    render();
  } catch (e) { toast(e.message); b.disabled = false; if (q) q.disabled = false; syncDock(plan); }
}

async function exportJSON() {
  const b = $('#exp'); b.disabled = true;
  try {
    const data = await api('/student/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'meu-historico-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Histórico baixado · ' + plural((data.events || []).length, 'registro', 'registros'));
  } catch (e) { toast(e.message); }
  b.disabled = false;
}

async function viewHome() {
  app.innerHTML = '<div class="wrap"><div class="skel" style="height:44px;width:60%;border-radius:14px"></div><div class="skel"></div><div class="skel" style="height:170px"></div><div class="skel" style="height:260px"></div></div>';
  try {
    state.me = await api('/student/me');
    state.an = await api('/student/anamnese').catch(() => null);
    if (window.AL.ex) await window.AL.ex.loadAll();
    const plan = state.me.active_plan;
    if (plan && plan.days && plan.days.length) state.day = nextDayIndex(plan, (state.me.activity && state.me.activity.events) || []);
    render();
  } catch (e) { if (localStorage.getItem(TK)) { app.innerHTML = '<div class="wrap"><section class="void" style="margin-top:40px"><h2>Não deu pra carregar agora</h2><p>Confere a conexão e tenta de novo.</p><button class="btn pri" id="retry">Tentar de novo</button></section></div>'; $('#retry').onclick = viewHome; } }
}

window.AL = { animateCounts, $, esc, ic, api, toast, plural, first, initials, MES, state, reload: viewHome, ctx: () => { const p = state.me && state.me.active_plan; return { plan: p, day: p && p.days ? p.days[state.day] : null }; }, rerenderTrain: () => rerenderTrain(), rerenderTop: () => render() };
Object.defineProperty(window.AL, 'state', { get: () => state });

function boot() {
const q = new URLSearchParams(location.search);
if (q.get('codigo')) { localStorage.removeItem(TK); viewLogin(); }
else if (localStorage.getItem(TK)) viewHome();
else viewLogin();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
