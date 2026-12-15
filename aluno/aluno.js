/* App do aluno — rep-tracker. Vanilla, sem build. Fala com /api/v1/student/*. */
(() => {
'use strict';
const TK = 'rt_aluno_token';
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = {
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/>',
  down: '<path d="M12 4v11"/><path d="M7 10.5l5 5 5-5"/><path d="M5 20h14"/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l9-11.5h-6L13 3z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  arrow: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  clip: '<rect x="6" y="4" width="12" height="17" rx="2.5"/><path d="M9 4h6v3H9z"/><path d="M9 12h6M9 16h4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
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
    throw new Error((data && data.error) || 'Algo deu errado (' + res.status + ').');
  }
  return data;
}

/* ---------- login ---------- */
function previewGrid() {
  // Prévia ilustrativa (não são dados reais): mostra como o histórico fica.
  const lv = ['', 'a', 'b', 'c2', 'd'];
  let cells = '';
  for (let c = 0; c < 18; c++) for (let r = 0; r < 4; r++) { const x = (c * 7 + r * 13 + c * r * 3) % 11; const k = x < 4 ? 0 : x < 6 ? 1 : x < 8 ? 2 : x < 10 ? 3 : 4; cells += '<i class="' + lv[Math.min(4, k + (c > 9 ? 1 : 0) * (k ? 1 : 0))] + '"></i>'; }
  return '<div class="prev rise" style="--k:3" aria-hidden="true"><div class="prev-cap"><b>Teu histórico</b><span>cada quadrado é um dia</span></div>' + cells + '</div>';
}

function viewLogin(err) {
  document.title = 'Entrar · rep-tracker';
  const q = new URLSearchParams(location.search);
  app.innerHTML = '<div class="hero-glow"></div><section class="login">' +
    '<div><div class="brand rise"><span class="mark">' + ic('bolt') + '</span>rep-tracker</div>' +
    '<h1 class="rise" style="--k:1">Teu treino.<br><em>Teu histórico.</em></h1>' +
    '<p class="lead rise" style="--k:2">Entra com o e-mail e o código de convite que teu personal te mandou.</p>' +
    previewGrid() +
    '<div class="perks rise" style="--k:4"><div class="perk"><span class="ico-wrap">' + ic('clip') + '</span><span><b>Ficha por dia</b> e registro de treino em 2 toques</span></div>' +
    '<div class="perk"><span class="ico-wrap">' + ic('chart') + '</span><span><b>Tua evolução</b> de carga e frequência, semana a semana</span></div></div></div>' +
    '<form id="lf" class="rise" style="--k:3" novalidate>' +
    '<label class="field"><span class="lbl">E-mail</span><input id="em" type="email" inputmode="email" autocomplete="email" placeholder="voce@email.com" required></label>' +
    '<label class="field"><span class="lbl">Código de convite</span><input id="cd" class="code" maxlength="6" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="······" required></label>' +
    '<p class="err" id="le"' + (err ? '' : ' hidden') + '>' + esc(err || '') + '</p>' +
    '<button class="btn pri full" type="submit">Entrar ' + ic('arrow') + '</button></form>' +
    '<div class="own rise" style="--k:4">' + ic('lock') + '<span>O histórico é teu. Se trocar de personal ou de academia, ele vai junto — e tu pode baixar tudo quando quiser.</span></div>' +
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
    } catch (e) { le.textContent = e.message; le.hidden = false; b.disabled = false; b.innerHTML = 'Entrar ' + ic('arrow'); }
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
  if (!plan) return '<section class="void rise" style="--k:5;margin-bottom:10px"><h2>Teu personal ainda não mandou treino</h2><p>Quando chegar, ele aparece aqui. Enquanto isso, dá pra registrar um treino livre.</p></section>';
  const day = plan.days[state.day] || { name: '', exercises: [] };
  const tabs = plan.days.length > 1 ? '<div class="tabs" role="tablist">' + plan.days.map((d, i) =>
    '<button class="tab" role="tab" data-day="' + i + '" aria-selected="' + (i === state.day) + '">' + esc(d.name) + (i === suggested ? '<span class="nx">hoje</span>' : '') + '</button>').join('') + '</div>' : '';
  const exs = day.exercises.length ? day.exercises.map((e, i) => {
    const on = state.done[i];
    return '<div class="ex' + (on ? ' on' : '') + '" data-ex="' + i + '"><button class="ex-row" type="button" aria-pressed="' + !!on + '"><span class="tick">' + ic('check') + '</span><span class="ex-t"><b>' + esc(e.name) + '</b><span>' + esc(exLine(e)) + '</span>' + (e.notes ? '<i>' + esc(e.notes) + '</i>' : '') + '</span></button>' +
      (on ? '<div class="ex-in"><label>Séries<input inputmode="numeric" data-f="sets_done" value="' + esc(on.sets_done) + '"></label><label>Reps<input inputmode="text" data-f="reps" value="' + esc(on.reps) + '"></label><label>Carga<input inputmode="decimal" data-f="load" value="' + esc(on.load) + '"></label></div>' : '') + '</div>';
  }).join('') : '<p class="empty">Esse dia ainda não tem exercícios.</p>';
  return '<section class="card feat rise" style="--k:5" id="plan"><div class="card-h"><div><span class="lbl">Ficha ativa</span><h3 style="margin-top:6px;font-size:20px">' + esc(plan.title) + '</h3></div></div>' +
    (plan.notes ? '<p class="plan-notes">' + esc(plan.notes) + '</p>' : '') + tabs + '<div class="exs">' + exs + '</div></section>';
}

function logCard(events) {
  const ws = events.filter(e => e.kind === 'workout').slice(0, 5);
  if (!ws.length) return '';
  return '<section class="card rise" style="--k:7"><div class="card-h"><div><span class="lbl">Últimos treinos</span></div></div><div class="log">' + ws.map(e => {
    const d = new Date(e.at), det = e.detail || {};
    const ex = (det.exercises_done || []);
    const title = det.plan_day || 'Treino livre';
    const sub = ex.length ? ex.slice(0, 2).map(x => x.name + (x.load ? ' ' + x.load : '')).join(' · ') + (ex.length > 2 ? ' +' + (ex.length - 2) : '') : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return '<div class="log-i"><div class="log-d"><span class="num">' + d.getDate() + '</span><small>' + MES[d.getMonth()] + '</small></div><div class="log-t"><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></div></div>';
  }).join('') + '</div></section>';
}

function msgCard() {
  const tr = state.me.trainer || {}, evs = ((state.me.activity || {}).events || []).filter(e => e.kind === 'load_change' && e.detail).slice(0, 3);
  if (!evs.length) return '';
  const nm = tr.name || 'Teu personal';
  return '<section class="card rise" style="--k:6"><div class="card-h"><div><span class="lbl">Do teu personal</span></div></div><div class="msgs">' + evs.map(e => {
    const d = e.detail, dt = new Date(e.at);
    return '<div class="msg"><span class="ava">' + esc(initials(nm)) + '</span><div class="bub"><b>' + esc(first(nm)) + '</b> subiu a carga de <b>' + esc(d.exercise) + '</b>: ' + esc(d.old || '—') + ' → <span class="up">' + esc(d.new) + '</span><small>' + dt.getDate() + ' ' + MES[dt.getMonth()] + '</small></div></div>';
  }).join('') + '</div></section>';
}

function render() {
  const me = state.me, s = me.student, act = me.activity || { days: [], events: [] };
  const plan = me.active_plan && me.active_plan.days && me.active_plan.days.length ? me.active_plan : null;
  const days = act.days || [], events = act.events || [];
  const active = days.slice(-30).filter(d => d.count > 0).length;
  const st = streak(days);
  const w7 = (me.stats && me.stats.workouts_last_7d) || 0;
  const suggested = plan ? nextDayIndex(plan, events) : -1;
  document.title = 'Meu treino · rep-tracker';
  app.innerHTML = '<div class="wrap">' +
    '<header class="top rise"><span class="ava">' + esc(initials(s.name)) + '</span><div class="who"><b>' + esc(s.name) + '</b><span>' + (me.trainer && me.trainer.name ? 'com ' + esc(me.trainer.name) : 'rep-tracker') + '</span></div>' +
    '<button class="iconbtn" id="out" aria-label="Sair">' + ic('out') + '</button></header>' +
    '<h1 class="hello rise" style="--k:1">Bora, <em>' + esc(first(s.name)) + '</em>.</h1>' +
    '<section class="kpis"><div class="kpi hero rise" style="--k:2"><span class="lbl">Treinos em 7 dias</span><span class="num">' + w7 + '</span><p>' + (w7 >= 3 ? 'Semana forte. Segue assim.' : w7 ? 'Bom ritmo, dá pra mais um.' : 'Bora começar a semana.') + '</p></div>' +
    '<div class="kpi rise" style="--k:3"><span class="lbl">Sequência</span><span class="num">' + st + '</span><p>' + (st === 1 ? 'dia seguido' : 'dias seguidos') + '</p></div>' +
    '<div class="kpi rise" style="--k:4"><span class="lbl">30 dias</span><span class="num">' + active + '</span><p>' + (active === 1 ? 'dia ativo' : 'dias ativos') + '</p></div></section>' +
    (window.AL.anamneseCard ? window.AL.anamneseCard() : '') +
    '<section class="card rise" style="--k:4"><div class="card-h"><div><span class="lbl">Teu histórico</span><div class="sub">' + plural(days.reduce((t, d) => t + d.count, 0), 'registro', 'registros') + ' no último ano</div></div></div>' + heatmap(days, (s.created_at || '').slice(0, 10)) + '</section>' +
    planCard(plan, suggested) + msgCard() + (window.AL.evolucaoCard ? window.AL.evolucaoCard(me) : '') + logCard(events) +
    '<section class="card rise" style="--k:8"><div class="export"><span class="ico-wrap">' + ic('down') + '</span><div style="flex:1"><b>Baixar meu histórico</b><p>Tudo em JSON: fichas, treinos, anamnese. É teu.</p></div></div><button class="btn full" id="exp" style="margin-top:14px">' + ic('down') + ' Baixar</button></section>' +
    '</div>' +
    '<div class="dock" id="dock"><div class="in"><button class="btn pri full" id="reg">Registrar treino</button></div></div>';
  const hw = $('.heat-wrap'); if (hw) hw.scrollLeft = hw.scrollWidth;
  bindHeat();
  if (window.AL.bindAnamnese) window.AL.bindAnamnese();
  bind(plan);
  syncDock(plan);
}

function syncDock(plan) {
  const n = Object.keys(state.done).length, b = $('#reg');
  if (!b) return;
  b.innerHTML = n ? 'Registrar treino <span class="count">' + n + '</span>' : (plan ? 'Registrar treino' : 'Registrar treino livre');
}

function bind(plan) {
  $('#out').onclick = () => { localStorage.removeItem(TK); state = { me: null, day: 0, done: {} }; viewLogin(); };
  document.querySelectorAll('.tab').forEach(t => t.onclick = () => { state.day = +t.dataset.day; state.done = {}; rerenderPlan(plan); });
  document.querySelectorAll('.ex').forEach(el => {
    const i = +el.dataset.ex, e = plan.days[state.day].exercises[i];
    el.querySelector('.ex-row').onclick = () => {
      if (state.done[i]) delete state.done[i];
      else state.done[i] = { name: e.name, sets_done: e.sets || '', reps: /^\d+(\s*[-–]\s*\d+)?$/.test(String(e.reps || '').trim()) ? String(e.reps).split(/[-–]/).pop().trim() : '', load: e.load || '' };
      rerenderPlan(plan);
    };
    el.querySelectorAll('input').forEach(inp => inp.oninput = () => { state.done[i][inp.dataset.f] = inp.value; });
  });
  $('#reg').onclick = () => register(plan);
  $('#exp').onclick = exportJSON;
}

function rerenderPlan(plan) {
  const old = $('#plan'); if (!old) return;
  const events = (state.me.activity && state.me.activity.events) || [];
  const tmp = document.createElement('div'); tmp.innerHTML = planCard(plan, nextDayIndex(plan, events));
  const nu = tmp.firstChild; nu.classList.remove('rise'); old.replaceWith(nu);
  bind(plan); syncDock(plan);
}

async function register(plan) {
  const b = $('#reg'); b.disabled = true; b.textContent = 'Registrando…';
  const day = plan ? plan.days[state.day] : null;
  const exercises_done = Object.keys(state.done).sort((a, b) => a - b).map(k => state.done[k]);
  try {
    await api('/student/workout', { method: 'POST', body: day ? { plan_day: day.name, exercises_done } : {} });
    const n = exercises_done.length;
    const sh = document.createElement('div'); sh.className = 'sheet';
    sh.innerHTML = '<div class="box"><div class="big-check">' + ic('check') + '</div><h2>Treino registrado</h2><p>' + (day ? esc(day.name) + (n ? ' · ' + plural(n, 'exercício', 'exercícios') : '') : 'Treino livre') + '. Já tá no teu histórico' + (state.me.trainer && state.me.trainer.name ? ' e ' + esc(first(state.me.trainer.name)) + ' vê também' : '') + '.</p><button class="btn full">Fechar</button></div>';
    document.body.appendChild(sh);
    const closeSheet = () => { sh.classList.add('out'); setTimeout(() => sh.remove(), 280); };
    sh.querySelector('button').onclick = closeSheet;
    sh.onclick = e => { if (e.target === sh) closeSheet(); };
    state.done = {};
    state.me = await api('/student/me');
    if (plan) state.day = nextDayIndex(state.me.active_plan || plan, state.me.activity.events) ;
    render();
  } catch (e) { toast(e.message); b.disabled = false; syncDock(plan); }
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
    const plan = state.me.active_plan;
    if (plan && plan.days && plan.days.length) state.day = nextDayIndex(plan, (state.me.activity && state.me.activity.events) || []);
    render();
  } catch (e) { if (localStorage.getItem(TK)) { app.innerHTML = '<div class="wrap"><section class="void" style="margin-top:40px"><h2>Não deu pra carregar agora</h2><p>Confere a conexão e tenta de novo.</p><button class="btn pri" id="retry">Tentar de novo</button></section></div>'; $('#retry').onclick = viewHome; } }
}

window.AL = { $, esc, ic, api, toast, plural, first, initials, MES, state, reload: viewHome };
Object.defineProperty(window.AL, 'state', { get: () => state });

function boot() {
const q = new URLSearchParams(location.search);
if (q.get('codigo')) { localStorage.removeItem(TK); viewLogin(); }
else if (localStorage.getItem(TK)) viewHome();
else viewLogin();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
