'use strict';
/* Shell do app: abas, Hoje, Treino (manual + programas), Nutrição, Evolução, Perfil e o lado do coach.
   A câmera e o banco local vêm do app.js através de window.RT. */
{
const $ = id => document.getElementById(id);
const RT = window.RT, esc = RT.esc, fmtKg = RT.fmtKg;
const me = () => RT.me;
const save = () => RT.saveDb();
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const keyDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x };
const ptDate = k => keyDate(k).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const num = (v, d = 0) => v == null || isNaN(v) ? '—' : (+v).toFixed(d).replace('.', ',');
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function ensure(u) {
  if (!u) return u;
  u.role = u.role || 'pessoa'; u.meals = u.meals || {}; u.body = u.body || []; u.programs = u.programs || []; u.alunos = u.alunos || {};
  u.customFoods = u.customFoods || []; u.recentFoods = u.recentFoods || []; u.workouts = u.workouts || []; u.kg = u.kg || {};
  u.goals = Object.assign({ kcal: 2200, p: 140, c: 250, f: 70, water: 2500, weight: null }, u.goals || {});
  return u;
}
function toast(t, ms = 2400) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), ms);
}

/* ---------- biblioteca de exercícios ---------- */
// tipo: carga (kg + reps), peso (peso do corpo: reps, carga extra opcional), tempo (segundos), cardio (minutos)
const L = [
  ['squat', 'Agachamento livre', 'Pernas'], ['jump', 'Agachamento com salto', 'Pernas', 'peso'], ['legpress', 'Leg press', 'Pernas'], ['hack', 'Agachamento hack', 'Pernas'],
  ['extensora', 'Cadeira extensora', 'Pernas'], ['flexora', 'Mesa flexora', 'Pernas'], ['stiff', 'Stiff', 'Pernas'], ['afundo', 'Avanço / afundo', 'Pernas'],
  ['bulgaro', 'Agachamento búlgaro', 'Pernas'], ['panturrilha', 'Panturrilha em pé', 'Pernas'], ['pelvica', 'Elevação pélvica', 'Pernas'], ['abdutora', 'Cadeira abdutora', 'Pernas'],
  ['bench', 'Supino reto', 'Peito'], ['supino-incl', 'Supino inclinado', 'Peito'], ['supino-halter', 'Supino com halteres', 'Peito'], ['crucifixo', 'Crucifixo', 'Peito'],
  ['crossover', 'Crossover', 'Peito'], ['flexao', 'Flexão de braço', 'Peito', 'peso'],
  ['puxada', 'Puxada frontal', 'Costas'], ['remada-curvada', 'Remada curvada', 'Costas'], ['remada-baixa', 'Remada baixa', 'Costas'], ['serrote', 'Remada unilateral (serrote)', 'Costas'],
  ['barra-fixa', 'Barra fixa', 'Costas', 'peso'], ['terra', 'Levantamento terra', 'Costas'],
  ['desenvolvimento', 'Desenvolvimento', 'Ombros'], ['elev-lateral', 'Elevação lateral', 'Ombros'], ['elev-frontal', 'Elevação frontal', 'Ombros'], ['face-pull', 'Face pull', 'Ombros'],
  ['curl', 'Rosca direta', 'Bíceps'], ['rosca-alt', 'Rosca alternada', 'Bíceps'], ['rosca-martelo', 'Rosca martelo', 'Bíceps'], ['rosca-scott', 'Rosca Scott', 'Bíceps'],
  ['triceps-pulley', 'Tríceps pulley', 'Tríceps'], ['triceps-testa', 'Tríceps testa', 'Tríceps'], ['triceps-frances', 'Tríceps francês', 'Tríceps'], ['paralelas', 'Paralelas (dips)', 'Tríceps', 'peso'],
  ['prancha', 'Prancha', 'Abdômen', 'tempo'], ['abdominal', 'Abdominal', 'Abdômen', 'peso'], ['elev-pernas', 'Elevação de pernas', 'Abdômen', 'peso'],
  ['esteira', 'Esteira', 'Cardio', 'cardio'], ['bike', 'Bicicleta', 'Cardio', 'cardio'], ['eliptico', 'Elíptico', 'Cardio', 'cardio'], ['remo-erg', 'Remo ergômetro', 'Cardio', 'cardio']
];
const LIB = {};
for (const [id, name, group, type = 'carga'] of L) LIB[id] = { id, name, group, type, cam: !!RT.EX[id] };
window.LIB = LIB;
const GROUPS = [...new Set(L.map(x => x[2]))];
const exName = id => (LIB[id] && LIB[id].name) || (RT.EX[id] && RT.EX[id].name) || String(id);

/* ---------- utilidades de treino ---------- */
const wDay = w => w.start ? dayKey(new Date(w.start)) : (() => { const m = String(w.date || '').match(/(\d+)\/(\d+)\/(\d+)/); return m ? m[3] + '-' + pad(m[2]) + '-' + pad(m[1]) : null })();
const workoutDays = u => new Set(u.workouts.map(wDay).filter(Boolean));
function lastTime(ex, skipId) {
  for (const w of me().workouts) {
    if (w.id === skipId) continue;
    const ss = w.sets.filter(s => s.ex === ex);
    if (!ss.length) continue;
    const best = Math.max(...ss.map(s => +s.kg || 0));
    const reps = ss.map(s => s.secs ? s.secs + 's' : s.reps).join('/');
    return { text: `${ss.length}× ${reps}${best ? ' · ' + fmtKg(best) + ' kg' : ''}`, kg: best || null, reps: ss[0].reps, secs: ss[0].secs, day: wDay(w) };
  }
  return null;
}
function dayActive(u, k) { return workoutDays(u).has(k) || ((u.meals[k] && (u.meals[k].items || []).length) > 0) }
function streak(u) {
  let n = 0, d = new Date();
  if (!dayActive(u, dayKey(d))) d = addDays(d, -1);
  while (dayActive(u, dayKey(d))) { n++; d = addDays(d, -1) }
  return n;
}

/* ---------- gráficos simples (SVG) ---------- */
function lineChart(pts, { goal = null, unit = '' } = {}) {
  if (pts.length < 2) return `<div class="empty-state small">Registre pelo menos dois valores para ver o gráfico.</div>`;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y).concat(goal != null ? [goal] : []);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pd = (y1 - y0) * .15 || 1;
  const X = x => (x - x0) / ((x1 - x0) || 1) * 600, Y = y => 160 - (y - (y0 - pd)) / ((y1 + pd) - (y0 - pd)) * 160;
  const d = pts.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('');
  return `<div class="chart"><svg viewBox="0 0 600 160" preserveAspectRatio="none">
    ${goal != null ? `<line x1="0" x2="600" y1="${Y(goal)}" y2="${Y(goal)}" stroke="#ff8a3d" stroke-dasharray="6 6" vector-effect="non-scaling-stroke"/>` : ''}
    <path d="${d}" fill="none" stroke="#c6f432" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
    ${pts.map(p => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="3" fill="#c6f432" vector-effect="non-scaling-stroke"/>`).join('')}</svg></div>
    <div class="row sp mut small"><span>mín. ${num(Math.min(...pts.map(p => p.y)), 1)}${unit}</span>${goal != null ? `<span style="color:var(--warn)">meta ${num(goal, 1)}${unit}</span>` : ''}<span>máx. ${num(Math.max(...pts.map(p => p.y)), 1)}${unit}</span></div>`;
}

/* ---------- folhas (bottom sheet e tela cheia) ---------- */
function sheet(html) { const s = $('sheet'), i = $('sheetIn'); i.innerHTML = html; s.hidden = false; return i }
function closeSheet() { $('sheet').hidden = true; $('sheetIn').innerHTML = '' }
function full(id, html) {
  let el = $(id);
  if (!el) { el = document.createElement('section'); el.id = id; el.className = 'full-sheet'; document.body.appendChild(el) }
  el.innerHTML = `<div class="inner">${html}</div>`; el.hidden = false; return el;
}
const closeFull = id => { const el = $(id); if (el) { el.hidden = true; el.innerHTML = '' } };

/* ---------- links de compartilhamento (coach ↔ aluno, sem servidor) ---------- */
const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = s => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
const baseUrl = () => location.origin + location.pathname;
async function shareLink(url, title, text) {
  try { if (navigator.share) { await navigator.share({ title, text, url }); return } } catch (e) { if (e && e.name === 'AbortError') return }
  try { await navigator.clipboard.writeText(url); toast('Link copiado. Cole no WhatsApp.'); return } catch (_) {}
  const i = sheet(`<h2 style="font-size:24px">Copie o link</h2><textarea class="inp" readonly>${esc(url)}</textarea><button class="btn pri full" id="shOk">Fechar</button>`);
  i.querySelector('textarea').select(); i.querySelector('#shOk').onclick = closeSheet;
}
function programLink(p) { return baseUrl() + '#p=' + enc({ v: 1, from: me().name, prog: { name: p.name, notes: p.notes || '', days: p.days } }) }
function reportLink() {
  const u = me();
  const rep = {
    v: 1, id: u.id, name: u.name, at: Date.now(), coach: u.coach || null,
    w: u.workouts.slice(0, 30).map(w => ({ d: wDay(w), t: w.duration || null, p: w.program ? w.program.name + ' · ' + w.program.day : w.wod ? 'WOD ' + (w.name || '') + ' · ' + (w.wod.score || '') : null, s: w.sets.map(s => [s.ex, s.kg ?? null, s.reps ?? 0, s.secs ?? null]) })),
    b: u.body.filter(b => b.kg).slice(-30).map(b => [b.d, b.kg]), m: (u.body.filter(b => b.m).slice(-1)[0] || {}).m || null,
    n: Object.keys(u.meals).sort().slice(-14).map(k => { const t = mealTotals(u.meals[k]); return [k, Math.round(t.kcal), Math.round(t.p)] }),
    g: u.goals
  };
  return baseUrl() + '#r=' + enc(rep);
}
let pendingHash = null;
function handleHash() {
  const h = pendingHash || location.hash;
  if (!/^#(p|r)=/.test(h)) return;
  if (!me()) { pendingHash = h; return }
  pendingHash = null;
  try { history.replaceState(null, '', location.pathname + location.search) } catch (_) {}
  let data; try { data = dec(h.slice(3)) } catch (_) { toast('Esse link está incompleto ou corrompido.'); return }
  const u = ensure(me());
  if (h[1] === 'p') {
    const p = data.prog; if (!p || !Array.isArray(p.days)) { toast('Link de treino inválido.'); return }
    const i = sheet(`<h2 style="font-size:26px">Treino recebido</h2>
      <p style="margin:0"><b>${esc(p.name)}</b>${data.from ? ' · de ' + esc(data.from) : ''}</p>
      <div class="list">${p.days.map(d => `<div class="item"><span><b>${esc(d.name)}</b><small>${d.items.map(x => esc(exName(x.ex))).join(', ')}</small></span></div>`).join('')}</div>
      <button class="btn pri full" id="acc">Adicionar aos meus treinos</button><button class="btn ghost full" id="rej">Agora não</button>`);
    i.querySelector('#acc').onclick = () => {
      u.programs.forEach(x => x.active = false);
      u.programs.unshift({ id: RT.uid(), name: String(p.name).slice(0, 60), notes: String(p.notes || ''), days: p.days, from: data.from || null, active: true, created: Date.now() });
      if (data.from) u.coach = String(data.from).slice(0, 40);
      save(); closeSheet(); go('treino'); toast('Treino adicionado. Ele aparece em "Treino de hoje".');
    };
    i.querySelector('#rej').onclick = closeSheet;
  } else {
    if (u.role !== 'coach') { toast('Esse link é o progresso de um aluno: abra com um perfil de coach.', 3500); return }
    if (!data.id || !data.name) { toast('Link de progresso inválido.'); return }
    u.alunos[data.id] = data; save(); go('alunos'); toast(`Progresso de ${data.name} atualizado.`);
  }
}
window.addEventListener('hashchange', handleHash);

/* ---------- navegação ---------- */
const ICONS = {
  hoje: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  treino: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>',
  nutri: '<path d="M7 3v8a3 3 0 0 0 3 3v7M10 3v8M4 3v8a3 3 0 0 0 3 3M17 21V3c-2 1-3 4-3 8h3"/>',
  evo: '<path d="M3 20h18M5 16l4-5 4 3 6-8"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  alunos: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c1-3.5 3.8-5 7-5s6 1.5 7 5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.5c2.4.2 4.2 1.6 5 4"/>',
  programas: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'
};
const TABS = {
  pessoa: [['hoje', 'Hoje'], ['treino', 'Treino'], ['nutri', 'Nutrição'], ['evo', 'Evolução'], ['perfil', 'Perfil']],
  coach: [['alunos', 'Alunos'], ['programas', 'Treinos'], ['treino', 'Meu treino'], ['perfil', 'Perfil']]
};
let tab = null;
function go(t) {
  tab = t;
  document.querySelectorAll('#home .view').forEach(v => v.hidden = v.id !== 'v-' + t);
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  render(); scrollTo(0, 0);
}
function buildTabs() {
  const u = me(); const list = TABS[u && u.role === 'coach' ? 'coach' : 'pessoa'];
  $('tabs').innerHTML = list.map(([k, l]) => `<button data-t="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>${l}</button>`).join('');
  $('tabs').querySelectorAll('button').forEach(b => b.onclick = () => go(b.dataset.t));
  if (!tab || !list.some(x => x[0] === tab)) tab = list[0][0];
}
function render() {
  const u = ensure(me()); if (!u) return;
  const r = { hoje: renderHoje, treino: renderTreino, nutri: renderNutri, evo: renderEvo, perfil: renderPerfil, alunos: renderAlunos, programas: renderProgramas }[tab];
  try { r && r() } catch (e) { console.error(e) }
}
let lastUserId = null;
window.onRtChange = () => {
  const u = ensure(me()); if (!u) return;
  // voltou da câmera aberta dentro de um treino: reabre o treino
  if (camT && !$('home').hidden && $('cam').hidden && $('vidv').hidden) { camT = null; const d = loadDraft(); if (d) setTimeout(() => openWorkout(d), 0) }
  if (u.id !== lastUserId) { lastUserId = u.id; tab = null; buildTabs(); go(tab) } else render();
  handleHash();
};

/* ---------- HOJE ---------- */
function nextDay(p) {
  const done = me().workouts.filter(w => w.program && w.program.id === p.id);
  if (!done.length) return 0;
  const last = p.days.findIndex(d => d.name === done[0].program.day);
  return (last + 1) % p.days.length;
}
const activeProgram = () => me().programs.find(p => p.active) || null;
function renderHoje() {
  const u = me(), k = dayKey(), days = workoutDays(u);
  const monday = addDays(new Date(), -((new Date().getDay() + 6) % 7));
  const wk = [...Array(7)].map((_, i) => addDays(monday, i));
  const nWeek = wk.filter(d => days.has(dayKey(d))).length;
  const t = mealTotals(u.meals[k]), g = u.goals, water = (u.meals[k] && u.meals[k].water) || 0;
  const bw = u.body.filter(b => b.kg).slice(-1)[0] || null;
  const ap = activeProgram(), draft = loadDraft();
  const hi = new Date().getHours(), greet = hi < 12 ? 'Bom dia' : hi < 18 ? 'Boa tarde' : 'Boa noite';
  let trainCard;
  if (draft) trainCard = `<div class="row sp"><span><b>Treino em andamento</b><small class="mut" style="display:block">${esc(draft.name)} · ${draft.items.length} exercícios</small></span><button class="btn pri" data-a="resume">Continuar</button></div>`;
  else if (ap && ap.days.length) { const di = nextDay(ap), d = ap.days[di]; trainCard = `<div class="row sp"><span><b>${esc(d.name)}</b><small class="mut" style="display:block">${esc(ap.name)}${ap.from ? ' · de ' + esc(ap.from) : ''} · ${d.items.length} exercícios</small></span><button class="btn pri" data-a="prog" data-d="${di}">Começar</button></div>` }
  else trainCard = `<p class="mut" style="margin:0">Sem treino programado. Comece um treino livre ou use a câmera.</p>`;
  $('v-hoje').innerHTML = `
    <div class="vh"><h1>${greet}, ${esc(u.name.split(' ')[0])}</h1><span class="mut small">${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
    <div class="kpis">
      <div class="kpi"><div class="num" style="color:var(--acc)">${streak(u)}</div><div class="mut">dias seguidos</div></div>
      <div class="kpi"><div class="num">${nWeek}</div><div class="mut">treinos na semana</div></div>
      <div class="kpi"><div class="num">${bw ? num(bw.kg, 1) : '—'}</div><div class="mut">peso (kg)</div></div>
    </div>
    <div class="week" style="margin-top:12px">${wk.map(d => `<div class="${days.has(dayKey(d)) ? 'done' : ''} ${dayKey(d) === k ? 'today' : ''}">${'DSTQQSS'[d.getDay()]}<b>${d.getDate()}</b></div>`).join('')}</div>
    <section class="sec"><h2>Treino de hoje</h2><div class="card stack">${trainCard}
      <div class="row" style="flex-wrap:nowrap"><button class="btn" style="flex:1" data-a="free">Treino livre</button><button class="btn" style="flex:1" data-a="cam">Câmera</button></div></div></section>
    <section class="sec"><h2>Alimentação</h2><div class="card stack">
      <div class="row sp"><span><span class="num" style="font-size:34px">${Math.round(t.kcal)}</span> <span class="mut">/ ${g.kcal} kcal</span></span><span class="mut small">${Math.max(0, Math.round(g.kcal - t.kcal))} restantes</span></div>
      <div class="bar2"><i style="width:${Math.min(100, t.kcal / g.kcal * 100)}%"></i></div>
      ${macroRows(t, g)}
      <div class="row" style="flex-wrap:nowrap"><button class="btn pri" style="flex:1" data-a="photo">Foto do prato</button><button class="btn" style="flex:1" data-a="food">Adicionar alimento</button></div>
    </div></section>
    <section class="sec"><h2>Água</h2><div class="card row sp"><span><span class="num" style="font-size:30px">${(water / 1000).toFixed(2).replace('.', ',')}</span> <span class="mut">/ ${(g.water / 1000).toFixed(1).replace('.', ',')} L</span></span>
      <span class="row"><button class="btn" data-a="w-">−</button><button class="btn pri" data-a="w+">+ 250 ml</button></span></div></section>
    ${u.coach ? `<section class="sec"><div class="card row sp"><span><b>Coach: ${esc(u.coach)}</b><small class="mut" style="display:block">Mande seu progresso para ele acompanhar</small></span><button class="btn" data-a="report">Enviar</button></div></section>` : ''}`;
  const on = (a, f) => $('v-hoje').querySelectorAll(`[data-a="${a}"]`).forEach(b => b.onclick = f);
  on('resume', () => openWorkout(loadDraft()));
  on('prog', e => startProgramDay(ap, +e.currentTarget.dataset.d));
  on('free', () => openWorkout(newWorkout('Treino livre')));
  on('cam', () => RT.startCamera('auto'));
  on('photo', () => pickPhoto(defaultMeal()));
  on('food', () => foodSearch(defaultMeal(), dayKey()));
  on('w+', () => addWater(250)); on('w-', () => addWater(-250));
  on('report', () => shareLink(reportLink(), 'Meu progresso', 'Meu progresso de treino e dieta'));
}

/* ---------- TREINO ---------- */
function renderTreino() {
  const u = me(), draft = loadDraft();
  const progs = u.programs;
  $('treinoTop').innerHTML = `
    ${draft ? `<div class="card row sp"><span><b>Treino em andamento</b><small class="mut" style="display:block">${esc(draft.name)}</small></span><button class="btn pri" id="tResume">Continuar</button></div>` : ''}
    <div class="row" style="flex-wrap:nowrap"><button class="btn pri" style="flex:1" id="tFree">Treino livre</button><button class="btn" style="flex:1" id="tNew">Novo programa</button></div>
    <button class="btn full" id="tWod">WOD / cronômetro (CrossFit)</button>
    ${progs.length ? `<div class="stack">${progs.map(p => programCard(p, true)).join('')}</div>` : ''}`;
  bindProgramCards($('treinoTop'));
  if (draft) $('tResume').onclick = () => openWorkout(loadDraft());
  $('tFree').onclick = () => openWorkout(newWorkout('Treino livre'));
  $('tNew').onclick = () => editProgram(null);
  $('tWod').onclick = wodSetup;
}

/* ---------- WOD (CrossFit): For Time, AMRAP, EMOM, Tabata ---------- */
const WODF = { fortime: 'For Time', amrap: 'AMRAP', emom: 'EMOM', tabata: 'Tabata' };
let actx = null;
function beep(f = 880, ms = 180, n = 1) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < n; i++) { const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * (ms / 1000 + .08); o.frequency.value = f; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + ms / 1000); o.connect(g).connect(actx.destination); o.start(t); o.stop(t + ms / 1000) }
  } catch (_) {}
  try { navigator.vibrate && navigator.vibrate(n > 1 ? [150, 80, 150] : 120) } catch (_) {}
}
function wodSetup() {
  const W = { format: 'amrap', minutes: 12, cap: 20, name: '', moves: '' };
  const draw = () => {
    const el = full('wodSheet', `
      <div class="row sp" style="margin-bottom:10px"><button class="btn ghost" id="wdX" style="min-height:40px">Cancelar</button><b>WOD</b><span style="width:80px"></span></div>
      <div class="seg">${Object.entries(WODF).map(([k, l]) => `<button data-f="${k}" class="${k === W.format ? 'on' : ''}">${l}</button>`).join('')}</div>
      <p class="mut small">${{ fortime: 'Faça tudo o mais rápido possível. Toque em Terminei no fim.', amrap: 'Máximo de rodadas no tempo. Toque em +1 rodada a cada volta.', emom: 'A cada minuto, faça o bloco e descanse o resto do minuto.', tabata: '8 rodadas de 20 s de esforço e 10 s de descanso (4 minutos).' }[W.format]}</p>
      <input class="inp" id="wdName" placeholder="Nome do WOD (ex.: Cindy)" value="${esc(W.name)}">
      ${W.format === 'tabata' ? '' : `<label class="row sp" style="margin-top:10px"><span>${W.format === 'fortime' ? 'Tempo limite (min)' : 'Duração (min)'}</span><input class="inp" id="wdMin" inputmode="numeric" value="${W.format === 'fortime' ? W.cap : W.minutes}" style="width:100px;text-align:center"></label>`}
      <textarea class="inp" id="wdMoves" placeholder="Movimentos, um por linha (ex.: 5 pull-ups / 10 push-ups / 15 air squats)" style="margin-top:10px;min-height:120px">${esc(W.moves)}</textarea>
      <div class="dock"><div class="inner"><button class="btn pri" style="flex:1;min-height:58px;font-size:18px" id="wdGo">Começar</button></div></div>`);
    el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { W.format = b.dataset.f; draw() });
    $('wdName').oninput = e => W.name = e.target.value;
    $('wdMoves').oninput = e => W.moves = e.target.value;
    const m = $('wdMin'); if (m) m.oninput = e => { const v = +e.target.value || 0; if (W.format === 'fortime') W.cap = v; else W.minutes = v };
    $('wdX').onclick = () => closeFull('wodSheet');
    $('wdGo').onclick = () => { beep(660, 60); wodRun(W) };
  };
  draw();
}
async function wodRun(W) {
  let wake = null; try { wake = await navigator.wakeLock.request('screen') } catch (_) {}
  const total = W.format === 'tabata' ? 240 : W.format === 'fortime' ? (W.cap || 0) * 60 : (W.minutes || 1) * 60;
  let t0 = null, rounds = 0, done = false, lastMin = -1, lastPhase = null, timer = null;
  const el = full('wodSheet', `<div style="text-align:center;padding-top:6vh">
    <div class="mut" id="wdFmt">${WODF[W.format]}${W.name ? ' · ' + esc(W.name) : ''}</div>
    <div class="num" id="wdClock" style="font-size:min(30vw,150px);color:var(--acc);margin:10px 0">3</div>
    <div id="wdSub" class="mut" style="font-size:18px;min-height:26px"></div>
    <div class="num" id="wdRounds" style="font-size:56px;margin-top:16px">${W.format === 'amrap' || W.format === 'fortime' ? '0 rodadas' : ''}</div>
    ${W.moves ? `<pre style="text-align:left;white-space:pre-wrap;font:16px/1.5 Inter,sans-serif;background:var(--panel);border-radius:14px;padding:12px;margin-top:16px">${esc(W.moves)}</pre>` : ''}</div>
    <div class="dock"><div class="inner">${W.format === 'amrap' || W.format === 'fortime' ? '<button class="btn" style="flex:1;min-height:64px;font-size:18px" id="wdR">+1 rodada</button>' : ''}<button class="btn pri" style="flex:1;min-height:64px;font-size:18px" id="wdEnd">${W.format === 'fortime' ? 'Terminei' : 'Encerrar'}</button></div></div>`);
  const rEl = $('wdRounds'), cEl = $('wdClock'), sEl = $('wdSub');
  const rb = $('wdR'); if (rb) rb.onclick = () => { if (!t0) return; rounds++; rEl.textContent = rounds + (rounds === 1 ? ' rodada' : ' rodadas'); beep(1200, 60) };
  const finish = () => {
    if (done) return; done = true; clearInterval(timer); try { wake && wake.release() } catch (_) {}
    const el2 = (t0 ? (Date.now() - t0) / 1000 : 0), secs = Math.min(el2, total || el2);
    beep(520, 400, 2); wodSave(W, secs, rounds);
  };
  $('wdEnd').onclick = finish;
  for (const n of [3, 2, 1]) { cEl.textContent = n; beep(660, 120); await new Promise(r => setTimeout(r, 1000)); if (done) return }
  t0 = Date.now(); beep(1000, 400);
  timer = setInterval(() => {
    const e = (Date.now() - t0) / 1000;
    if (W.format === 'fortime') { cEl.textContent = mmss(e); sEl.textContent = W.cap ? 'limite ' + W.cap + ' min' : ''; if (W.cap && e >= total) finish(); return }
    const left = Math.max(0, total - e);
    if (W.format === 'amrap') { cEl.textContent = mmss(left); if (left <= 10 && left > 0 && Math.ceil(left) !== lastMin) { lastMin = Math.ceil(left); beep(880, 80) } }
    if (W.format === 'emom') { const m = Math.floor(e / 60); cEl.textContent = mmss(60 - (e % 60)); sEl.textContent = `minuto ${Math.min(m + 1, W.minutes)} de ${W.minutes}`; if (m !== lastMin) { if (lastMin >= 0) beep(1000, 300); lastMin = m; rounds = m } }
    if (W.format === 'tabata') { const r = Math.floor(e / 30), inR = e % 30, work = inR < 20; cEl.textContent = Math.ceil(work ? 20 - inR : 30 - inR); cEl.style.color = work ? 'var(--acc)' : 'var(--warn)'; sEl.textContent = `${work ? 'ESFORÇO' : 'DESCANSO'} · rodada ${Math.min(r + 1, 8)} de 8`; const ph = r + (work ? 'w' : 'r'); if (ph !== lastPhase) { if (lastPhase) beep(work ? 1000 : 600, 250); lastPhase = ph; rounds = Math.min(r + (work ? 0 : 1), 8) } }
    if (left <= 0) { if (W.format === 'emom') rounds = W.minutes; if (W.format === 'tabata') rounds = 8; finish() }
  }, 200);
}
function wodSave(W, secs, rounds) {
  const i = sheet(`<h2 style="font-size:26px">Resultado do WOD</h2>
    <div class="num" style="font-size:44px;color:var(--acc)">${W.format === 'fortime' ? mmss(secs) : W.format === 'amrap' ? rounds + ' rodadas' : rounds + ' rodadas'}</div>
    ${W.format === 'amrap' ? '<label class="row sp"><span>Repetições extras na última rodada</span><input class="inp" id="wsExtra" inputmode="numeric" value="0" style="width:90px;text-align:center"></label>' : ''}
    ${W.format === 'fortime' ? '<label class="row" style="gap:8px"><input type="checkbox" id="wsCap" style="width:20px;height:20px;accent-color:var(--acc)"> Não terminou no tempo limite</label>' : ''}
    <label class="row sp"><span>Carga usada (kg, opcional)</span><input class="inp" id="wsKg" inputmode="decimal" style="width:90px;text-align:center"></label>
    <textarea class="inp" id="wsNote" placeholder="Anotações (escalas, como foi)"></textarea>
    <button class="btn pri full" id="wsOk">Salvar WOD</button><button class="btn ghost full" id="wsNo">Descartar</button>`);
  i.querySelector('#wsNo').onclick = () => { closeSheet(); closeFull('wodSheet'); render() };
  i.querySelector('#wsOk').onclick = () => {
    const extra = +((i.querySelector('#wsExtra') || {}).value || 0), cap = !!(i.querySelector('#wsCap') || {}).checked, kg = +(i.querySelector('#wsKg').value || '').replace(',', '.') || null;
    const score = W.format === 'fortime' ? (cap ? 'não terminou (' + mmss(secs) + ')' : mmss(secs)) : W.format === 'amrap' ? `${rounds} rodadas${extra ? ' + ' + extra : ''}` : W.format === 'emom' ? `${W.minutes} min · ${rounds}/${W.minutes}` : `${rounds}/8 rodadas`;
    const start = Date.now() - secs * 1000;
    me().workouts.unshift({ id: RT.uid(), date: new Date().toLocaleDateString('pt-BR'), start, end: Date.now(), duration: Math.round(secs), source: 'wod', name: W.name || WODF[W.format], sets: [],
      wod: { format: W.format, minutes: W.format === 'fortime' ? W.cap : W.format === 'tabata' ? 4 : W.minutes, rounds, extra, capped: cap, kg, moves: W.moves, note: i.querySelector('#wsNote').value, score } });
    save(); closeSheet(); closeFull('wodSheet'); RT.renderHome(); toast('WOD salvo: ' + score);
  };
}
function programCard(p, canStart) {
  return `<div class="card stack" data-pid="${esc(p.id)}">
    <div class="row sp"><span><b>${esc(p.name)}</b>${p.active ? ' <span class="mut small">· ativo</span>' : ''}<small class="mut" style="display:block">${p.from ? 'de ' + esc(p.from) + ' · ' : ''}${p.days.length} ${p.days.length === 1 ? 'dia' : 'dias'}</small></span>
      <span class="row"><button class="btn ghost" data-pa="edit" style="min-height:40px">Editar</button>${me().role === 'coach' ? '<button class="btn" data-pa="send" style="min-height:40px">Enviar</button>' : ''}</span></div>
    ${canStart ? `<div class="seg">${p.days.map((d, i) => `<button data-pa="start" data-d="${i}">${esc(d.name)}</button>`).join('')}</div>` : `<div class="mut small">${p.days.map(d => esc(d.name) + ': ' + d.items.length + ' exercícios').join(' · ')}</div>`}
  </div>`;
}
function bindProgramCards(root) {
  root.querySelectorAll('[data-pid]').forEach(c => {
    const p = me().programs.find(x => x.id === c.dataset.pid); if (!p) return;
    c.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => {
      const a = b.dataset.pa;
      if (a === 'edit') editProgram(p);
      else if (a === 'send') shareLink(programLink(p), p.name, `Seu treino: ${p.name}`);
      else if (a === 'start') { me().programs.forEach(x => x.active = x === p); save(); startProgramDay(p, +b.dataset.d) }
    });
  });
}

/* treino em andamento (registro manual) */
const DRAFT = 'rt_wk_draft';
const loadDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT)); return d && me() && d.user === me().id ? d : null } catch (_) { return null } };
const saveDraft = w => { try { localStorage.setItem(DRAFT, JSON.stringify(w)) } catch (_) {} };
const dropDraft = () => { try { localStorage.removeItem(DRAFT) } catch (_) {} };
function newWorkout(name, items = [], program = null) { return { user: me().id, name, start: Date.now(), items, program } }
function itemFor(ex, target = {}) {
  const lt = lastTime(ex), type = (LIB[ex] || {}).type || 'carga';
  const n = +target.sets || 3;
  const kg = target.kg ?? lt?.kg ?? '', reps = target.reps ?? lt?.reps ?? (type === 'cardio' ? '' : 10);
  return { ex, target, sets: [...Array(n)].map(() => ({ kg: type === 'tempo' || type === 'cardio' ? '' : kg, reps: type === 'tempo' || type === 'cardio' ? '' : reps, secs: type === 'tempo' ? (target.secs || lt?.secs || 30) : type === 'cardio' ? (target.secs ? Math.round(target.secs / 60) : lt?.secs ? Math.round(lt.secs / 60) : 20) : '', done: false })) };
}
function startProgramDay(p, di) {
  const d = p.days[di]; if (!d) return;
  if (loadDraft() && !confirmReplace()) return;
  openWorkout(newWorkout(d.name, d.items.map(x => itemFor(x.ex, x)), { id: p.id, name: p.name, day: d.name }));
}
const confirmReplace = () => { dropDraft(); return true };
let wk = null, restT = null, restEnd = 0, clockT = null, camT = null;
// a câmera aberta de dentro de um treino devolve as séries para ele
window.camTarget = () => camT && loadDraft() ? camT : null;
window.onCameraSets = (sets, meta) => {
  const d = loadDraft(); if (!d || !camT) return false;
  for (const s of sets) {
    let it = d.items.find(x => x.ex === s.ex);
    if (!it) { it = { ex: s.ex, target: {}, sets: [] }; d.items.push(it) }
    const vels = s.reps.map(r => r.vel).filter(v => v != null);
    const cs = { kg: s.kg ?? '', reps: s.reps.length, secs: '', done: true, cam: { valid: s.reps.filter(r => r.min <= RT.thr(s.ex)).length, vel: vels.length ? round(vels.reduce((a, b) => a + b, 0) / vels.length, 2) : null } };
    const k = it.sets.findIndex(x => !x.done);
    if (k >= 0 && it.sets.slice(k).every(x => !x.done)) it.sets.splice(k, 1, cs); else it.sets.push(cs);
  }
  saveDraft(d); toast('Séries da câmera adicionadas ao treino.');
  return true;
};
function openWorkout(w) {
  if (!w) return; wk = w; saveDraft(wk);
  drawWorkout();
  clearInterval(clockT); clockT = setInterval(() => { const el = $('wkClock'); if (el && wk) el.textContent = mmss((Date.now() - wk.start) / 1000) }, 1000);
}
const mmss = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60) };
function drawWorkout() {
  const el = full('wkSheet', `
    <div class="row sp" style="margin-bottom:6px"><button class="btn ghost" id="wkMin" style="min-height:40px">‹ Minimizar</button><span class="num" id="wkClock" style="font-size:26px;color:var(--acc)">${mmss((Date.now() - wk.start) / 1000)}</span></div>
    <input class="inp" id="wkName" value="${esc(wk.name)}" aria-label="Nome do treino" style="font-size:22px;font-weight:700;margin-bottom:6px">
    ${wk.program ? `<p class="mut small" style="margin:0 0 12px">${esc(wk.program.name)}</p>` : ''}
    <div class="stack" id="wkItems">${wk.items.map((it, i) => itemHtml(it, i)).join('') || '<div class="empty-state">Adicione o primeiro exercício.</div>'}</div>
    <div class="dock"><div class="inner"><button class="btn" style="flex:1" id="wkAdd">+ Exercício</button><button class="btn pri" style="flex:1" id="wkDone">Concluir</button></div></div>`);
  $('wkName').oninput = e => { wk.name = e.target.value; saveDraft(wk) };
  $('wkMin').onclick = () => { closeFull('wkSheet'); render() };
  $('wkAdd').onclick = () => pickExercise(ex => { wk.items.push(itemFor(ex)); saveDraft(wk); drawWorkout(); setTimeout(() => { const c = el.querySelectorAll('.wk-item'); c[c.length - 1]?.scrollIntoView({ behavior: 'smooth' }) }, 50) });
  $('wkDone').onclick = finishWorkout;
  el.querySelectorAll('.wk-item').forEach(card => {
    const it = wk.items[+card.dataset.i], type = (LIB[it.ex] || {}).type || 'carga';
    card.querySelectorAll('.setrow[data-s]').forEach(row => {
      const s = it.sets[+row.dataset.s];
      row.querySelectorAll('input').forEach(inp => inp.oninput = () => { s[inp.dataset.f] = inp.value; saveDraft(wk) });
      row.querySelector('.ck').onclick = () => {
        s.done = !s.done;
        if (s.done) { const nx = it.sets[+row.dataset.s + 1]; if (nx && !nx.done) { if (nx.kg === '' || nx.kg == null) nx.kg = s.kg; if (nx.reps === '' || nx.reps == null) nx.reps = s.reps } startRest(+it.target.rest || 90) }
        saveDraft(wk); drawWorkout();
      };
    });
    card.querySelector('[data-w=add]').onclick = () => { const l = it.sets[it.sets.length - 1] || {}; it.sets.push({ kg: l.kg ?? '', reps: l.reps ?? '', secs: l.secs ?? '', done: false }); saveDraft(wk); drawWorkout() };
    card.querySelector('[data-w=del]').onclick = () => { wk.items.splice(+card.dataset.i, 1); saveDraft(wk); drawWorkout() };
    const cam = card.querySelector('[data-w=cam]'); if (cam) cam.onclick = () => { camT = { ex: it.ex }; closeFull('wkSheet'); RT.startCamera(it.ex) };
  });
}
function itemHtml(it, i) {
  const L0 = LIB[it.ex] || { type: 'carga' }, type = L0.type, lt = lastTime(it.ex);
  const tg = it.target && (it.target.sets || it.target.reps) ? `Meta: ${it.target.sets || it.sets.length}× ${it.target.reps || '—'}${it.target.kg ? ' · ' + fmtKg(it.target.kg) + ' kg' : ''}${it.target.rest ? ' · descanso ' + it.target.rest + 's' : ''}` : '';
  const head = type === 'tempo' ? ['Seg.', ''] : type === 'cardio' ? ['Min.', ''] : [type === 'peso' ? 'Extra kg' : 'kg', 'Reps'];
  return `<div class="card stack wk-item" data-i="${i}">
    <div class="row sp"><span><b>${esc(exName(it.ex))}</b><small class="mut" style="display:block">${lt ? 'Última vez: ' + esc(lt.text) : 'Primeira vez'}${tg ? ' · ' + esc(tg) : ''}</small></span>
      <span class="row">${L0.cam ? '<button class="chip" data-w="cam" style="min-height:36px">Câmera</button>' : ''}<button class="chip" data-w="del" aria-label="Remover exercício" style="min-height:36px">✕</button></span></div>
    <div class="setrow mut small"><span>Série</span><span style="text-align:center">${head[0]}</span><span style="text-align:center">${head[1]}</span><span></span></div>
    ${it.sets.map((s, j) => `<div class="setrow ${s.done ? 'done' : ''}" data-s="${j}"><span class="mut">${j + 1}</span>
      ${type === 'tempo' ? `<input data-f="secs" inputmode="numeric" value="${esc(s.secs)}" aria-label="Segundos"><span></span>`
        : type === 'cardio' ? `<input data-f="secs" inputmode="numeric" value="${esc(s.secs)}" aria-label="Minutos"><span></span>`
        : `<input data-f="kg" inputmode="decimal" value="${esc(s.kg)}" aria-label="Carga em kg"><input data-f="reps" inputmode="numeric" value="${esc(s.reps)}" aria-label="Repetições">`}
      <button class="ck ${s.done ? 'on' : ''}" aria-label="Série feita">✓</button></div>`).join('')}
    <button class="btn ghost" data-w="add" style="min-height:40px">+ Série</button>
  </div>`;
}
function startRest(sec) {
  restEnd = Date.now() + sec * 1000; clearInterval(restT);
  let bar = $('restBar'); if (!bar) { bar = document.createElement('div'); bar.id = 'restBar'; bar.className = 'restbar'; document.body.appendChild(bar) }
  const tick = () => {
    const left = Math.ceil((restEnd - Date.now()) / 1000);
    if (left <= 0) { clearInterval(restT); bar.remove(); try { navigator.vibrate && navigator.vibrate([200, 100, 200]) } catch (_) {} toast('Descanso acabou. Próxima série!'); return }
    bar.innerHTML = `<span>Descanso ${mmss(left)}</span><span class="row"><button class="chip" id="r30" style="min-height:34px">+30s</button><button class="chip" id="rSkip" style="min-height:34px">Pular</button></span>`;
    bar.querySelector('#r30').onclick = () => { restEnd += 30000; tick() };
    bar.querySelector('#rSkip').onclick = () => { restEnd = 0; tick() };
  };
  tick(); restT = setInterval(tick, 500);
}
function finishWorkout() {
  const sets = [];
  for (const it of wk.items) {
    const type = (LIB[it.ex] || {}).type || 'carga';
    for (const s of it.sets) {
      const filled = type === 'tempo' || type === 'cardio' ? +s.secs > 0 : +s.reps > 0;
      if (!s.done && !filled) continue;
      if (!s.done) continue;
      const secs = type === 'cardio' ? Math.round((+s.secs || 0) * 60) : type === 'tempo' ? +s.secs || 0 : null;
      sets.push({ ex: it.ex, kg: s.kg === '' || s.kg == null ? null : +String(s.kg).replace(',', '.'), reps: secs ? 0 : +s.reps || 0, valid: secs ? 0 : s.cam ? s.cam.valid : +s.reps || 0, secs, rest: null, chained: false, vel: s.cam ? s.cam.vel : null, cam: !!s.cam, detail: [] });
    }
  }
  if (!sets.length) {
    const i = sheet(`<h2 style="font-size:24px">Nenhuma série marcada</h2><p class="mut" style="margin:0">Marque ✓ nas séries que você fez. Quer descartar este treino?</p>
      <button class="btn full" id="dKeep">Continuar treinando</button><button class="btn ghost full" id="dDrop" style="color:var(--bad)">Descartar treino</button>`);
    i.querySelector('#dKeep').onclick = closeSheet;
    i.querySelector('#dDrop').onclick = () => { closeSheet(); dropDraft(); wk = null; clearInterval(clockT); closeFull('wkSheet'); render() };
    return;
  }
  const u = me(), end = Date.now(), before = records(u.workouts);
  const w = { id: RT.uid(), date: new Date(wk.start).toLocaleDateString('pt-BR'), start: wk.start, end, duration: Math.round((end - wk.start) / 1000), source: 'manual', name: wk.name, program: wk.program, sets };
  u.workouts.unshift(w);
  for (const s of sets) if (s.kg != null) u.kg[s.ex] = s.kg;
  save(); dropDraft(); wk = null; clearInterval(clockT); closeFull('wkSheet');
  const vol = sets.reduce((a, s) => a + (s.kg || 0) * (s.reps || 0), 0);
  RT.renderHome();
  const i = sheet(`<h2 style="font-size:28px">Treino salvo</h2>
    <div class="kpis"><div class="kpi"><div class="num">${RT.fmtDur(w.duration)}</div><div class="mut">duração</div></div><div class="kpi"><div class="num">${sets.length}</div><div class="mut">séries</div></div><div class="kpi"><div class="num">${Math.round(vol).toLocaleString('pt-BR')}</div><div class="mut">kg de volume</div></div></div>
    ${prHtml(newRecords(before, w))}
    ${u.coach ? '<button class="btn full" id="fRep">Enviar progresso ao coach</button>' : ''}
    <button class="btn pri full" id="fOk">Fechar</button>`);
  i.querySelector('#fOk').onclick = closeSheet;
  const fr = i.querySelector('#fRep'); if (fr) fr.onclick = () => { closeSheet(); shareLink(reportLink(), 'Meu progresso', 'Meu progresso de treino') };
}
function pickExercise(cb) {
  let grp = null, q = '';
  const i = sheet(`<h2 style="font-size:24px">Adicionar exercício</h2><input class="inp" id="exQ" placeholder="Buscar exercício" autocomplete="off">
    <div class="seg" id="exG"><button data-g="" class="on">Todos</button>${GROUPS.map(g => `<button data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div><div class="list" id="exL" style="max-height:48vh;overflow:auto"></div>`);
  const draw = () => {
    const list = Object.values(LIB).filter(e => (!grp || e.group === grp) && (!q || norm(e.name).includes(norm(q))));
    i.querySelector('#exL').innerHTML = list.map(e => `<button class="item" data-ex="${esc(e.id)}" style="border:0;text-align:left;width:100%"><span><b>${esc(e.name)}</b><small>${esc(e.group)}${e.cam ? ' · funciona com a câmera' : ''}</small></span><span>＋</span></button>`).join('') || '<p class="mut">Nenhum exercício encontrado.</p>';
    i.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { closeSheet(); cb(b.dataset.ex) });
  };
  i.querySelector('#exQ').oninput = e => { q = e.target.value; draw() };
  i.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { grp = b.dataset.g || null; i.querySelectorAll('[data-g]').forEach(x => x.classList.toggle('on', x === b)); draw() });
  draw();
}

/* ---------- recordes pessoais ---------- */
const e1rm = (kg, reps) => kg && reps ? kg * (1 + Math.min(reps, 12) / 30) : 0;   // fórmula de Epley (até 12 reps)
function records(workouts) {
  const r = {};
  for (const w of workouts) for (const s of w.sets || []) {
    if (!s.kg) continue;
    const x = r[s.ex] = r[s.ex] || { kg: 0, kgDay: null, e1: 0, e1Day: null, reps: 0 };
    if (s.kg > x.kg) { x.kg = s.kg; x.kgDay = wDay(w); x.reps = s.reps }
    const e = e1rm(s.kg, s.reps); if (e > x.e1) { x.e1 = e; x.e1Day = wDay(w) }
  }
  return r;
}
function newRecords(before, w) {
  const out = [], seen = new Set();
  for (const s of w.sets) {
    if (!s.kg || seen.has(s.ex)) continue;
    const b = before[s.ex]; if (!b) continue;   // primeira vez não conta como recorde
    const best = Math.max(...w.sets.filter(x => x.ex === s.ex).map(x => +x.kg || 0));
    const bestE = Math.max(...w.sets.filter(x => x.ex === s.ex).map(x => e1rm(+x.kg, +x.reps)));
    if (best > b.kg) { out.push(`${exName(s.ex)}: ${fmtKg(best)} kg (antes ${fmtKg(b.kg)} kg)`); seen.add(s.ex) }
    else if (bestE > b.e1 + .5) { out.push(`${exName(s.ex)}: 1RM estimado ${num(bestE, 1)} kg`); seen.add(s.ex) }
  }
  return out;
}
const prHtml = list => list.length ? `<div class="card stack" style="border-color:var(--acc)"><b style="color:var(--acc)">Novo recorde${list.length > 1 ? 's' : ''}!</b>${list.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '';
window.onWorkoutSaved = w => {
  const prev = records(me().workouts.filter(x => x.id !== w.id)), list = newRecords(prev, w);
  if (list.length) toast('Novo recorde! ' + list[0], 4000);
};

/* ---------- PROGRAMAS (montador; usado pelo coach e pela pessoa) ---------- */
function editProgram(p) {
  const isNew = !p;
  const P = p ? JSON.parse(JSON.stringify(p)) : { id: RT.uid(), name: '', notes: '', days: [{ name: 'Treino A', items: [] }], created: Date.now() };
  let di = 0;
  const draw = () => {
    const d = P.days[di];
    const el = full('progSheet', `
      <div class="row sp" style="margin-bottom:10px"><button class="btn ghost" id="pgX" style="min-height:40px">Cancelar</button><b>${isNew ? 'Novo programa' : 'Editar programa'}</b><button class="btn pri" id="pgSave" style="min-height:40px">Salvar</button></div>
      <input class="inp" id="pgName" placeholder="Nome (ex.: Hipertrofia 4x por semana)" value="${esc(P.name)}" style="font-size:18px;font-weight:600">
      <textarea class="inp" id="pgNotes" placeholder="Observações para o aluno (opcional)" style="margin-top:8px">${esc(P.notes || '')}</textarea>
      <div class="seg" style="margin:14px 0 10px">${P.days.map((x, i) => `<button data-d="${i}" class="${i === di ? 'on' : ''}">${esc(x.name)}</button>`).join('')}<button data-d="new">+ Dia</button></div>
      <div class="row sp"><input class="inp" id="pgDay" value="${esc(d.name)}" aria-label="Nome do dia" style="flex:1">${P.days.length > 1 ? '<button class="btn ghost" id="pgDelDay" style="min-height:46px;color:var(--bad)">Excluir dia</button>' : ''}</div>
      <div class="stack" style="margin-top:12px">${d.items.map((x, i) => `<div class="card stack" data-i="${i}">
        <div class="row sp"><b>${esc(exName(x.ex))}</b><span class="row"><button class="chip" data-m="up" style="min-height:34px" aria-label="Subir">↑</button><button class="chip" data-m="del" style="min-height:34px" aria-label="Remover">✕</button></span></div>
        <div class="setrow" style="grid-template-columns:repeat(4,minmax(0,1fr))">
          <label class="mut small">Séries<input data-f="sets" inputmode="numeric" value="${esc(x.sets ?? 3)}"></label>
          <label class="mut small">Reps<input data-f="reps" value="${esc(x.reps ?? 10)}"></label>
          <label class="mut small">kg<input data-f="kg" inputmode="decimal" value="${esc(x.kg ?? '')}"></label>
          <label class="mut small">Desc. (s)<input data-f="rest" inputmode="numeric" value="${esc(x.rest ?? 90)}"></label>
        </div></div>`).join('') || '<div class="empty-state">Nenhum exercício neste dia ainda.</div>'}</div>
      <button class="btn full" id="pgAdd" style="margin-top:12px">+ Exercício</button>
      ${!isNew ? '<button class="btn ghost full" id="pgDel" style="margin-top:8px;color:var(--bad)">Excluir programa</button>' : ''}`);
    $('pgName').oninput = e => P.name = e.target.value;
    $('pgNotes').oninput = e => P.notes = e.target.value;
    $('pgDay').oninput = e => d.name = e.target.value;
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { if (b.dataset.d === 'new') { P.days.push({ name: 'Treino ' + String.fromCharCode(65 + P.days.length), items: [] }); di = P.days.length - 1 } else di = +b.dataset.d; draw() });
    const dd = $('pgDelDay'); if (dd) dd.onclick = () => { P.days.splice(di, 1); di = 0; draw() };
    el.querySelectorAll('[data-i]').forEach(c => {
      const x = d.items[+c.dataset.i];
      c.querySelectorAll('input').forEach(inp => inp.oninput = () => { const f = inp.dataset.f, v = inp.value.trim(); x[f] = f === 'reps' ? v : v === '' ? null : +v.replace(',', '.') });
      c.querySelector('[data-m=del]').onclick = () => { d.items.splice(+c.dataset.i, 1); draw() };
      c.querySelector('[data-m=up]').onclick = () => { const i = +c.dataset.i; if (i > 0) { [d.items[i - 1], d.items[i]] = [d.items[i], d.items[i - 1]]; draw() } };
    });
    $('pgAdd').onclick = () => pickExercise(ex => { d.items.push({ ex, sets: 3, reps: '10', kg: null, rest: 90 }); draw() });
    $('pgX').onclick = () => closeFull('progSheet');
    $('pgSave').onclick = () => {
      if (!P.name.trim()) { $('pgName').focus(); toast('Dê um nome ao programa.'); return }
      if (!P.days.some(x => x.items.length)) { toast('Adicione pelo menos um exercício.'); return }
      P.days = P.days.filter(x => x.items.length);
      const list = me().programs, idx = list.findIndex(x => x.id === P.id);
      if (idx >= 0) list[idx] = P; else { if (me().role !== 'coach') list.forEach(x => x.active = false), P.active = true; list.unshift(P) }
      save(); closeFull('progSheet'); render(); toast('Programa salvo.');
    };
    const del = $('pgDel'); if (del) del.onclick = () => { const list = me().programs, idx = list.findIndex(x => x.id === P.id); if (idx >= 0) list.splice(idx, 1); save(); closeFull('progSheet'); render() };
  };
  draw();
}
function renderProgramas() {
  const progs = me().programs;
  $('v-programas').innerHTML = `<div class="vh"><h1>Treinos</h1></div>
    <button class="btn pri full" id="cpNew">Montar novo treino</button>
    <p class="mut small">Monte o programa e toque em <b>Enviar</b>: o aluno recebe um link (pelo WhatsApp, por exemplo), abre no app e o treino aparece pronto para ele.</p>
    <div class="stack">${progs.map(p => programCard(p, false)).join('') || '<div class="empty-state">Nenhum programa ainda.</div>'}</div>`;
  $('cpNew').onclick = () => editProgram(null);
  bindProgramCards($('v-programas'));
}

/* ---------- ALUNOS (coach) ---------- */
function renderAlunos() {
  const al = Object.values(me().alunos).sort((a, b) => b.at - a.at);
  const since = dayKey(addDays(new Date(), -30));
  $('v-alunos').innerHTML = `<div class="vh"><h1>Alunos</h1><span class="mut small">${al.length} ${al.length === 1 ? 'aluno' : 'alunos'}</span></div>
    ${al.length ? '' : `<div class="empty-state stack" style="text-align:left"><b style="color:var(--ink)">Como adicionar alunos</b>
      <span>1. Em <b>Treinos</b>, monte um programa e toque em <b>Enviar</b>. Mande o link para o aluno.</span>
      <span>2. O aluno abre o link, o treino entra no app dele e você vira o coach dele.</span>
      <span>3. Quando ele tocar em <b>Enviar progresso ao coach</b>, o link que ele mandar atualiza o painel dele aqui.</span></div>`}
    <div class="stack">${al.map(a => { const n30 = new Set((a.w || []).filter(w => w.d >= since).map(w => w.d)).size, lw = (a.w || [])[0], b = a.b || [];
      return `<button class="card stack" data-al="${esc(a.id)}" style="text-align:left;width:100%">
        <div class="row sp"><b style="font-size:18px">${esc(a.name)}</b><span class="mut small">atualizado ${new Date(a.at).toLocaleDateString('pt-BR')}</span></div>
        <div class="kpis"><div class="kpi"><div class="num">${n30}</div><div class="mut">treinos em 30 dias</div></div><div class="kpi"><div class="num" style="font-size:20px">${lw ? ptDate(lw.d) : '—'}</div><div class="mut">último treino</div></div><div class="kpi"><div class="num">${b.length ? num(b[b.length - 1][1], 1) : '—'}</div><div class="mut">peso (kg)</div></div></div></button>` }).join('')}</div>`;
  $('v-alunos').querySelectorAll('[data-al]').forEach(c => c.onclick = () => alunoDetail(me().alunos[c.dataset.al]));
}
function alunoDetail(a) {
  const b = (a.b || []).map(x => ({ x: keyDate(x[0]).getTime(), y: x[1] }));
  const el = full('alSheet', `<div class="row sp" style="margin-bottom:10px"><button class="btn ghost" id="alX" style="min-height:40px">‹ Voltar</button><b>${esc(a.name)}</b><button class="btn ghost" id="alDel" style="min-height:40px;color:var(--bad)">Remover</button></div>
    <section class="sec" style="margin-top:6px"><h2>Treinos recentes</h2><div class="list">${(a.w || []).slice(0, 15).map(w => `<div class="item"><span><b>${ptDate(w.d)}</b>${w.p ? ' · ' + esc(w.p) : ''}<small>${summarize(w.s.map(s => ({ ex: s[0], kg: s[1], reps: s[2], secs: s[3] })))}</small></span><span class="mut small">${w.t ? RT.fmtDur(w.t) : ''}</span></div>`).join('') || '<p class="mut">Nenhum treino enviado.</p>'}</div></section>
    <section class="sec"><h2>Peso</h2>${lineChart(b, { goal: a.g && a.g.weight, unit: ' kg' })}</section>
    ${a.m ? `<section class="sec"><h2>Medidas</h2><div class="list">${MEAS.filter(([k]) => a.m[k] != null).map(([k, l]) => `<div class="item"><span>${l}</span><b>${num(a.m[k], 1)} ${k === 'gordura' ? '%' : 'cm'}</b></div>`).join('')}</div></section>` : ''}
    <section class="sec"><h2>Alimentação (últimos dias)</h2><div class="list">${(a.n || []).slice().reverse().map(n => `<div class="item"><span>${ptDate(n[0])}</span><span>${n[1]} kcal · ${n[2]} g prot.${a.g ? ` <span class="mut">/ ${a.g.kcal}</span>` : ''}</span></div>`).join('') || '<p class="mut">Sem registros.</p>'}</div></section>`);
  $('alX').onclick = () => closeFull('alSheet');
  $('alDel').onclick = () => { delete me().alunos[a.id]; save(); closeFull('alSheet'); render() };
}
function summarize(sets) {
  const by = {};
  for (const s of sets) { const b = by[s.ex] = by[s.ex] || { n: 0, kg: 0 }; b.n++; b.kg = Math.max(b.kg, +s.kg || 0) }
  return Object.entries(by).map(([k, v]) => `${esc(exName(k))} ${v.n}×${v.kg ? ' ' + fmtKg(v.kg) + 'kg' : ''}`).join(' · ');
}

/* ---------- NUTRIÇÃO ---------- */
const MEALS = [['cafe', 'Café da manhã'], ['almoco', 'Almoço'], ['lanche', 'Lanche'], ['jantar', 'Jantar']];
const defaultMeal = () => { const h = new Date().getHours(); return h < 10 ? 'cafe' : h < 15 ? 'almoco' : h < 19 ? 'lanche' : 'jantar' };
function mealTotals(day) {
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const it of (day && day.items) || []) { t.kcal += it.kcal || 0; t.p += it.p || 0; t.c += it.c || 0; t.f += it.f || 0 }
  return t;
}
function macroRows(t, g) {
  return [['Proteína', t.p, g.p, '#7fd1ff'], ['Carboidrato', t.c, g.c, '#ffd23f'], ['Gordura', t.f, g.f, '#ff8a3d']].map(([l, v, m, c]) =>
    `<div class="macro"><span>${l}</span><div class="bar2"><i style="width:${Math.min(100, v / m * 100)}%;background:${c}"></i></div><span class="mut" style="text-align:right">${Math.round(v)} / ${m} g</span></div>`).join('');
}
const dayRec = (u, k) => (u.meals[k] = u.meals[k] || { items: [], water: 0 });
function addWater(ml) { const d = dayRec(me(), dayKey()); d.water = Math.max(0, (d.water || 0) + ml); save(); render() }
let nDay = null;
function renderNutri() {
  const u = me(); nDay = nDay || dayKey();
  const d = u.meals[nDay] || { items: [], water: 0 }, t = mealTotals(d), g = u.goals, isToday = nDay === dayKey();
  $('v-nutri').innerHTML = `<div class="vh"><h1>Nutrição</h1></div>
    <div class="row sp" style="margin-bottom:12px"><button class="btn ghost" id="nPrev" aria-label="Dia anterior">‹</button><b>${isToday ? 'Hoje' : ptDate(nDay)}</b><button class="btn ghost" id="nNext" aria-label="Próximo dia" ${isToday ? 'disabled' : ''}>›</button></div>
    <div class="card stack">
      <div class="row sp"><span><span class="num" style="font-size:38px">${Math.round(t.kcal)}</span> <span class="mut">/ ${g.kcal} kcal</span></span><span class="mut small">${Math.max(0, Math.round(g.kcal - t.kcal))} restantes</span></div>
      <div class="bar2"><i style="width:${Math.min(100, t.kcal / g.kcal * 100)}%"></i></div>${macroRows(t, g)}</div>
    <div class="row" style="flex-wrap:nowrap;margin-top:12px"><button class="btn pri" style="flex:1" id="nPhoto">Foto do prato</button><button class="btn" style="flex:1" id="nWater">Água: ${((d.water || 0) / 1000).toFixed(2).replace('.', ',')} L ＋</button></div>
    ${MEALS.map(([k, l]) => { const its = d.items.filter(x => x.meal === k), mt = mealTotals({ items: its });
      return `<section class="sec"><div class="row sp"><h2 style="margin:0">${l}</h2><span class="mut small">${Math.round(mt.kcal)} kcal</span></div>
      <div class="list" style="margin-top:8px">${its.map(x => `<div class="item"><span><b>${esc(x.name)}</b><small>${Math.round(x.g)} g · P ${num(x.p)} · C ${num(x.c)} · G ${num(x.f)}${x.src === 'foto' ? ' · pela foto' : ''}</small></span><span class="row"><b>${Math.round(x.kcal)}</b><button class="x" data-del="${esc(x.id)}" aria-label="Remover">✕</button></span></div>`).join('')}
      <button class="btn ghost" data-add="${k}" style="min-height:42px">+ Adicionar</button></div></section>` }).join('')}`;
  $('nPrev').onclick = () => { nDay = dayKey(addDays(keyDate(nDay), -1)); renderNutri() };
  $('nNext').onclick = () => { if (!isToday) { nDay = dayKey(addDays(keyDate(nDay), 1)); renderNutri() } };
  $('nPhoto').onclick = () => pickPhoto(defaultMeal(), nDay);
  $('nWater').onclick = () => { const r = dayRec(u, nDay); r.water = (r.water || 0) + 250; save(); renderNutri() };
  $('v-nutri').querySelectorAll('[data-add]').forEach(b => b.onclick = () => foodSearch(b.dataset.add, nDay));
  $('v-nutri').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const r = dayRec(u, nDay); r.items = r.items.filter(x => x.id !== b.dataset.del); save(); renderNutri() });
}
// sinônimos do dia a dia → termos da TACO
const SYN = { branco: 'tipo 1', file: 'peito', frango: 'frango', carne: 'carne', patinho: 'patinho', ovo: 'ovo', leite: 'leite', pao: 'pao', aveia: 'aveia', batata: 'batata', feijao: 'feijao' };
const STOP = new Set(['de', 'do', 'da', 'com', 'e']);
function allFoods() {
  const u = me();
  return u.customFoods.map(f => ({ ...f, custom: true })).concat((window.TACO || []).map(r => ({ name: r[0], cat: (window.TACO_CATS || [])[r[1]], kcal: r[2], p: r[3], c: r[4], f: r[5] })));
}
function addFood(meal, k, food, grams, src = 'manual') {
  const u = me(), r = dayRec(u, k), m = grams / 100;
  r.items.push({ id: RT.uid(), meal, name: food.name, g: grams, kcal: round(food.kcal * m), p: round(food.p * m), c: round(food.c * m), f: round(food.f * m), src });
  u.recentFoods = [food.name].concat(u.recentFoods.filter(n => n !== food.name)).slice(0, 15);
  save();
}
function foodSearch(meal, k) {
  const foods = allFoods();
  const i = sheet(`<h2 style="font-size:24px">Adicionar alimento</h2>
    <div class="seg">${MEALS.map(([m, l]) => `<button data-m="${m}" class="${m === meal ? 'on' : ''}">${l}</button>`).join('')}</div>
    <input class="inp" id="fQ" placeholder="Buscar (ex.: arroz, frango, banana)" autocomplete="off">
    <div class="list" id="fL" style="max-height:44vh;overflow:auto"></div>
    <button class="btn ghost" id="fNew" style="min-height:40px">Criar alimento</button>
    <p class="mut small" style="margin:0">Valores por 100 g da Tabela Brasileira de Composição de Alimentos (TACO/UNICAMP).</p>`);
  i.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { meal = b.dataset.m; i.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)) });
  const draw = q => {
    let list;
    if (!q) { const rec = me().recentFoods; list = rec.map(n => foods.find(f => f.name === n)).filter(Boolean) }
    else { const words = norm(q).split(/\s+/).filter(w => w && !STOP.has(w)).map(w => SYN[w] || w); list = foods.filter(f => { const n = norm(f.name); return words.every(w => n.includes(w)) }).sort((a, b) => norm(a.name).indexOf(words[0]) - norm(b.name).indexOf(words[0])).slice(0, 50) }
    i.querySelector('#fL').innerHTML = (!q && list.length ? '<div class="mut small">Recentes</div>' : '') + (list.map((f, j) => `<button class="item" data-j="${j}" style="border:0;text-align:left;width:100%"><span><b>${esc(f.name)}</b><small>${f.kcal} kcal · P ${num(f.p, 1)} · C ${num(f.c, 1)} · G ${num(f.f, 1)} (100 g)</small></span><span>＋</span></button>`).join('') || (q ? '<p class="mut">Nada encontrado. Tente outra palavra ou crie o alimento.</p>' : '<p class="mut">Digite para buscar.</p>'));
    i.querySelectorAll('[data-j]').forEach(b => b.onclick = () => grams(list[+b.dataset.j]));
  };
  const grams = f => {
    const i2 = sheet(`<h2 style="font-size:22px">${esc(f.name)}</h2>
      <div class="row"><input class="inp" id="gIn" inputmode="decimal" value="100" style="width:120px;font-size:22px;font-weight:700;text-align:center"> <span>gramas</span></div>
      <div class="seg">${[30, 50, 100, 150, 200, 300].map(v => `<button data-g="${v}">${v} g</button>`).join('')}</div>
      <div class="card" id="gOut"></div><button class="btn pri full" id="gAdd">Adicionar</button><button class="btn ghost full" id="gBack">Voltar</button>`);
    const upd = () => { const g = +i2.querySelector('#gIn').value.replace(',', '.') || 0, m = g / 100; i2.querySelector('#gOut').innerHTML = `<b class="num" style="font-size:30px">${Math.round(f.kcal * m)} kcal</b><div class="mut">Proteína ${num(f.p * m, 1)} g · Carbo ${num(f.c * m, 1)} g · Gordura ${num(f.f * m, 1)} g</div>` };
    i2.querySelector('#gIn').oninput = upd;
    i2.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { i2.querySelector('#gIn').value = b.dataset.g; upd() });
    i2.querySelector('#gAdd').onclick = () => { const g = +i2.querySelector('#gIn').value.replace(',', '.'); if (!(g > 0)) return; addFood(meal, k, f, g); closeSheet(); render(); toast(`${f.name} adicionado.`) };
    i2.querySelector('#gBack').onclick = () => foodSearch(meal, k);
    upd();
  };
  i.querySelector('#fQ').oninput = e => draw(e.target.value.trim());
  i.querySelector('#fNew').onclick = () => {
    const i3 = sheet(`<h2 style="font-size:22px">Criar alimento</h2><input class="inp" id="cN" placeholder="Nome (ex.: Whey protein)"><p class="mut small" style="margin:0">Valores por 100 g (veja a embalagem)</p>
      <div class="setrow" style="grid-template-columns:repeat(4,minmax(0,1fr))">${[['kcal', 'kcal'], ['p', 'Prot.'], ['c', 'Carbo'], ['f', 'Gord.']].map(([k2, l]) => `<label class="mut small">${l}<input data-k="${k2}" inputmode="decimal"></label>`).join('')}</div>
      <button class="btn pri full" id="cOk">Salvar</button>`);
    i3.querySelector('#cOk').onclick = () => {
      const name = i3.querySelector('#cN').value.trim(); if (!name) return;
      const f = { name }; i3.querySelectorAll('[data-k]').forEach(x => f[x.dataset.k] = +x.value.replace(',', '.') || 0);
      me().customFoods.unshift(f); save(); foodSearch(meal, k);
    };
  };
  draw(''); setTimeout(() => i.querySelector('#fQ').focus(), 60);
}

/* foto do prato → estimativa → o usuário confirma */
function pickPhoto(meal, k = dayKey()) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
  inp.onchange = async () => { const f = inp.files[0]; if (f) analyzePhoto(f, meal, k) };
  inp.click();
}
async function shrink(file, max = 1024) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url });
  const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url); return c.toDataURL('image/jpeg', .82);
}
async function analyzePhoto(file, meal, k) {
  let dataUrl; try { dataUrl = await shrink(file) } catch (_) { toast('Não consegui abrir essa foto.'); return }
  const i = sheet(`<h2 style="font-size:24px">Analisando o prato…</h2><img src="${dataUrl}" alt="Foto do prato" style="width:100%;max-height:34vh;object-fit:cover;border-radius:14px"><div class="bar"><i style="width:60%;transition:width 6s" id="phBar"></i></div><p class="mut small" style="margin:0">Identificando os alimentos e estimando as porções.</p>`);
  setTimeout(() => { const b = i.querySelector('#phBar'); if (b) b.style.width = '95%' }, 50);
  let data;
  try {
    const r = await fetch('/api/food-photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: dataUrl }) });
    data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
  } catch (e) {
    const msg = String(e.message || e);
    const i2 = sheet(`<h2 style="font-size:24px">Não deu para analisar a foto</h2><p class="mut" style="margin:0">${/chave|key|config|provedor/i.test(msg) ? 'A análise por foto ainda não está ligada no servidor (falta configurar a chave de um provedor de IA na Vercel, ex.: DEEPSEEK_API_KEY).' : 'Erro: ' + esc(msg)}</p><p class="mut small" style="margin:0">Você pode adicionar os alimentos pela busca.</p><button class="btn pri full" id="phS">Buscar alimento</button><button class="btn ghost full" id="phC">Fechar</button>`);
    i2.querySelector('#phS').onclick = () => foodSearch(meal, k); i2.querySelector('#phC').onclick = closeSheet; return;
  }
  const items = (data.itens || []).map(x => ({ name: String(x.nome || 'Alimento').slice(0, 60), g: +x.gramas || 100, kcal: +x.kcal || 0, p: +x.proteina || 0, c: +x.carboidrato || 0, f: +x.gordura || 0, on: true }));
  if (!items.length) { sheet(`<h2 style="font-size:24px">Não encontrei comida na foto</h2><button class="btn pri full" onclick="document.getElementById('sheet').hidden=true">Fechar</button>`); return }
  const base = items.map(x => ({ ...x }));
  const draw = () => {
    const tot = items.filter(x => x.on).reduce((a, x) => a + x.kcal, 0);
    const i3 = sheet(`<h2 style="font-size:24px">Confira o prato</h2>
      <img src="${dataUrl}" alt="Foto do prato" style="width:100%;max-height:22vh;object-fit:cover;border-radius:14px">
      <div class="seg">${MEALS.map(([m, l]) => `<button data-m="${m}" class="${m === meal ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="list">${items.map((x, j) => `<div class="item" style="flex-wrap:wrap"><label class="row" style="flex:1;min-width:60%"><input type="checkbox" data-on="${j}" ${x.on ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--acc)"><span><b>${esc(x.name)}</b><small>${Math.round(x.kcal)} kcal · P ${num(x.p)} · C ${num(x.c)} · G ${num(x.f)}</small></span></label>
        <span class="row"><input data-g="${j}" inputmode="decimal" value="${Math.round(x.g)}" aria-label="Gramas" style="width:70px;min-height:40px;text-align:center;border-radius:10px;border:1px solid var(--line);background:var(--panel)"> g</span></div>`).join('')}</div>
      ${data.observacao ? `<p class="mut small" style="margin:0">${esc(data.observacao)}</p>` : ''}${data.provedor ? `<p class="mut small" style="margin:0">Analisado por ${esc(data.provedor)} · ${esc(data.modelo || '')}</p>` : ''}
      <p class="mut small" style="margin:0">Estimativa aproximada. Ajuste as gramas se precisar.</p>
      <button class="btn pri full" id="phAdd">Adicionar ${Math.round(tot)} kcal</button><button class="btn ghost full" id="phX">Cancelar</button>`);
    i3.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { meal = b.dataset.m; draw() });
    i3.querySelectorAll('[data-on]').forEach(c => c.onchange = () => { items[+c.dataset.on].on = c.checked; draw() });
    i3.querySelectorAll('[data-g]').forEach(inp => inp.onchange = () => { const j = +inp.dataset.g, g = +inp.value.replace(',', '.') || 0, b = base[j], m = b.g ? g / b.g : 0; Object.assign(items[j], { g, kcal: b.kcal * m, p: b.p * m, c: b.c * m, f: b.f * m }); draw() });
    i3.querySelector('#phAdd').onclick = () => {
      const r = dayRec(me(), k);
      for (const x of items.filter(x => x.on)) r.items.push({ id: RT.uid(), meal, name: x.name, g: x.g, kcal: round(x.kcal), p: round(x.p), c: round(x.c), f: round(x.f), src: 'foto' });
      save(); closeSheet(); render(); toast('Refeição registrada.');
    };
    i3.querySelector('#phX').onclick = closeSheet;
  };
  draw();
}

/* ---------- fotos de progresso (IndexedDB: aguenta imagens, ao contrário do localStorage) ---------- */
const photos = (() => {
  let p = null;
  const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('rt_fotos', 1); r.onupgradeneeded = () => r.result.createObjectStore('f', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('f', mode), st = t.objectStore('f'); const out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error) }) };
  return {
    put: o => tx('readwrite', st => st.put(o)),
    del: id => tx('readwrite', st => st.delete(id)),
    all: async user => { const r = await tx('readonly', st => st.getAll()); return (r || []).filter(x => x.user === user).sort((a, b) => a.d < b.d ? 1 : -1) }
  };
})();
const MEAS = [['cintura', 'Cintura'], ['quadril', 'Quadril'], ['peito', 'Peito'], ['braco', 'Braço'], ['coxa', 'Coxa'], ['gordura', '% gordura']];

/* ---------- EVOLUÇÃO ---------- */
let evoEx = null;
function renderEvo() {
  const u = me(), body = u.body.slice().sort((a, b) => a.d < b.d ? -1 : 1);
  const days = workoutDays(u);
  const exs = [...new Set(u.workouts.flatMap(w => w.sets.filter(s => s.kg).map(s => s.ex)))];
  if (!evoEx || !exs.includes(evoEx)) evoEx = exs[0] || null;
  const exPts = evoEx ? u.workouts.slice().reverse().map(w => { const ss = w.sets.filter(s => s.ex === evoEx && s.kg); return ss.length ? { x: w.start || keyDate(wDay(w)).getTime(), y: Math.max(...ss.map(s => +s.kg)) } : null }).filter(Boolean) : [];
  const start = addDays(new Date(), -83), heat = [...Array(84)].map((_, i) => days.has(dayKey(addDays(start, i))));
  const month = dayKey(addDays(new Date(), -30)), wm = u.workouts.filter(w => wDay(w) >= month);
  const vol = wm.reduce((a, w) => a + w.sets.reduce((b, s) => b + (+s.kg || 0) * (+s.reps || 0), 0), 0);
  $('v-evo').innerHTML = `<div class="vh"><h1>Evolução</h1></div>
    <div class="kpis"><div class="kpi"><div class="num">${new Set(wm.map(wDay)).size}</div><div class="mut">treinos em 30 dias</div></div><div class="kpi"><div class="num">${wm.reduce((a, w) => a + w.sets.length, 0)}</div><div class="mut">séries em 30 dias</div></div><div class="kpi"><div class="num" style="font-size:24px">${Math.round(vol / 1000).toLocaleString('pt-BR')} t</div><div class="mut">volume em 30 dias</div></div></div>
    <section class="sec"><h2>Peso</h2><div class="card stack">
      <div class="row" style="flex-wrap:nowrap"><input class="inp" id="bwIn" inputmode="decimal" placeholder="Seu peso hoje (kg)" style="flex:1"><button class="btn pri" id="bwOk">Registrar</button></div>
      ${lineChart(body.filter(b => b.kg).map(b => ({ x: keyDate(b.d).getTime(), y: b.kg })), { goal: u.goals.weight, unit: ' kg' })}</div></section>
    <section class="sec"><h2>Medidas</h2><div class="card stack">
      ${(() => { const withM = body.filter(b => b.m), last = withM[withM.length - 1], first = withM[0];
        return last ? `<div class="list">${MEAS.filter(([k]) => last.m[k] != null).map(([k, l]) => { const d = first && first !== last && first.m[k] != null ? last.m[k] - first.m[k] : null; return `<div class="item"><span>${l}</span><span><b>${num(last.m[k], 1)}</b> ${k === 'gordura' ? '%' : 'cm'}${d != null ? ` <span class="mut small">(${d > 0 ? '+' : ''}${num(d, 1)} desde ${ptDate(first.d)})</span>` : ''}</span></div>` }).join('')}</div><p class="mut small" style="margin:0">Última medição: ${ptDate(last.d)}</p>` : '<p class="mut small" style="margin:0">Registre suas medidas a cada 2 a 4 semanas para acompanhar a composição do corpo.</p>' })()}
      <button class="btn" id="measOk">Registrar medidas</button></div></section>
    <section class="sec"><h2>Fotos de progresso</h2><div class="card stack">
      <div id="phGrid" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px"><span class="mut small">Carregando…</span></div>
      <button class="btn" id="phAddP">Adicionar foto</button><p class="mut small" style="margin:0">As fotos ficam só neste aparelho.</p></div></section>
    <section class="sec"><h2>Recordes</h2><div class="card">${(() => { const r = records(u.workouts), ks = Object.keys(r).sort((a, b) => r[b].kg - r[a].kg);
      return ks.length ? `<div class="list">${ks.map(k => `<div class="item"><span><b>${esc(exName(k))}</b><small>${r[k].kgDay ? ptDate(r[k].kgDay) : ''}${r[k].e1 ? ' · 1RM estimado ' + num(r[k].e1, 1) + ' kg' : ''}</small></span><b>${fmtKg(r[k].kg)} kg × ${r[k].reps}</b></div>`).join('')}</div>` : '<div class="empty-state">Seus recordes aparecem aqui.</div>' })()}</div></section>
    <section class="sec"><h2>Frequência (12 semanas)</h2><div class="card"><div class="heat" style="grid-template-rows:repeat(7,auto);grid-auto-flow:column">${heat.map(v => `<i class="${v ? 'on' : ''}"></i>`).join('')}</div></div></section>
    <section class="sec"><h2>Carga por exercício</h2><div class="card stack">
      ${exs.length ? `<select id="evoSel" style="width:100%">${exs.map(e => `<option value="${esc(e)}" ${e === evoEx ? 'selected' : ''}>${esc(exName(e))}</option>`).join('')}</select>${lineChart(exPts, { unit: ' kg' })}` : '<div class="empty-state">Registre treinos com carga para ver a evolução.</div>'}</div></section>`;
  $('bwOk').onclick = () => {
    const v = +$('bwIn').value.replace(',', '.'); if (!(v > 20 && v < 400)) { toast('Digite um peso válido.'); return }
    const k = dayKey(), i = u.body.findIndex(b => b.d === k);
    if (i >= 0) u.body[i].kg = v; else u.body.push({ d: k, kg: v });
    save(); renderEvo(); toast('Peso registrado.');
  };
  const s = $('evoSel'); if (s) s.onchange = () => { evoEx = s.value; renderEvo() };
  $('measOk').onclick = () => {
    const k = dayKey(), cur = (u.body.find(b => b.d === k) || {}).m || {};
    const i = sheet(`<h2 style="font-size:24px">Medidas de hoje</h2><div class="setrow" style="grid-template-columns:repeat(2,minmax(0,1fr))">${MEAS.map(([mk, l]) => `<label class="mut small">${l} (${mk === 'gordura' ? '%' : 'cm'})<input data-m="${mk}" inputmode="decimal" value="${cur[mk] ?? ''}"></label>`).join('')}</div>
      <p class="mut small" style="margin:0">Meça sempre no mesmo horário, de preferência em jejum. Fita na altura do umbigo para a cintura.</p><button class="btn pri full" id="mSave">Salvar</button>`);
    i.querySelector('#mSave').onclick = () => {
      const m = {}; i.querySelectorAll('[data-m]').forEach(x => { const v = x.value.trim(); if (v) m[x.dataset.m] = +v.replace(',', '.') });
      if (!Object.keys(m).length) { closeSheet(); return }
      let e = u.body.find(b => b.d === k); if (!e) { e = { d: k }; u.body.push(e) } e.m = m;
      save(); closeSheet(); renderEvo(); toast('Medidas salvas.');
    };
  };
  $('phAddP').onclick = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { const img = await shrink(f, 900); const bwl = u.body.filter(b => b.kg).slice(-1)[0]; await photos.put({ id: RT.uid(), user: u.id, d: dayKey(), img, kg: bwl ? bwl.kg : null }); toast('Foto salva.'); renderEvo() } catch (_) { toast('Não consegui salvar a foto.') } };
    inp.click();
  };
  photos.all(u.id).then(list => {
    const g = $('phGrid'); if (!g) return;
    g.innerHTML = list.length ? list.slice(0, 30).map((p, j) => `<button data-ph="${j}" style="padding:0;border:0;background:none;position:relative"><img src="${p.img}" alt="Foto de ${ptDate(p.d)}" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:10px"><span style="position:absolute;left:4px;bottom:4px;font-size:11px;background:#000a;color:#fff;padding:2px 6px;border-radius:6px">${keyDate(p.d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span></button>`).join('') : '<span class="mut small" style="grid-column:1/-1">Nenhuma foto ainda.</span>';
    g.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => {
      const p = list[+b.dataset.ph], first = list[list.length - 1];
      const i = sheet(`<h2 style="font-size:22px">${ptDate(p.d)}${p.kg ? ' · ' + num(p.kg, 1) + ' kg' : ''}</h2>
        ${first !== p ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><figure style="margin:0"><img src="${first.img}" alt="Primeira foto" style="width:100%;border-radius:10px"><figcaption class="mut small">${ptDate(first.d)}${first.kg ? ' · ' + num(first.kg, 1) + ' kg' : ''}</figcaption></figure><figure style="margin:0"><img src="${p.img}" alt="Foto selecionada" style="width:100%;border-radius:10px"><figcaption class="mut small">${ptDate(p.d)}</figcaption></figure></div>` : `<img src="${p.img}" alt="Foto" style="width:100%;border-radius:12px">`}
        <button class="btn ghost full" id="phDel" style="color:var(--bad)">Apagar foto</button><button class="btn pri full" id="phClose">Fechar</button>`);
      i.querySelector('#phClose').onclick = closeSheet;
      i.querySelector('#phDel').onclick = async () => { await photos.del(p.id); closeSheet(); renderEvo() };
    });
  }).catch(() => { const g = $('phGrid'); if (g) g.innerHTML = '<span class="mut small">Fotos indisponíveis neste navegador.</span>' });
}

/* ---------- PERFIL ---------- */
function renderPerfil() {
  const u = me(), g = u.goals;
  $('who').textContent = u.name; $('roleLbl').textContent = u.role === 'coach' ? '· coach' : '';
  $('perfilExtra').innerHTML = `
    ${u.role !== 'coach' ? `<div class="card stack"><b>Meu coach</b>
      ${u.coach ? `<div class="row sp"><span>${esc(u.coach)}</span><button class="btn pri" id="pfRep">Enviar progresso</button></div>` : '<p class="mut small" style="margin:0">Quando seu personal te mandar um link de treino, é só abrir: o treino entra aqui e ele vira seu coach.</p>'}
      <div class="row" style="flex-wrap:nowrap"><input class="inp" id="pfLink" placeholder="Ou cole aqui o link que ele mandou" style="flex:1"><button class="btn" id="pfOpen">Abrir</button></div></div>` :
      `<div class="card stack"><b>Receber progresso de aluno</b><div class="row" style="flex-wrap:nowrap"><input class="inp" id="pfLink" placeholder="Cole o link que o aluno mandou" style="flex:1"><button class="btn" id="pfOpen">Abrir</button></div></div>`}
    <div class="card stack"><b>Metas diárias</b>
      <div class="setrow" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        ${[['kcal', 'Calorias'], ['p', 'Proteína (g)'], ['c', 'Carbo (g)'], ['f', 'Gordura (g)'], ['water', 'Água (ml)'], ['weight', 'Peso meta (kg)']].map(([k, l]) => `<label class="mut small">${l}<input data-goal="${k}" inputmode="decimal" value="${g[k] ?? ''}"></label>`).join('')}
      </div><button class="btn ghost" id="pfCalc" style="min-height:40px">Calcular pelo meu peso</button></div>
    <div class="card row sp"><span><b>IA da foto do prato</b><small class="mut" style="display:block" id="pfAi">verificando…</small></span></div>`;
  fetch('/api/ai-status').then(r => r.ok ? r.json() : null).then(st => {
    const el = $('pfAi'); if (!el) return;
    const NM = { deepseek: 'DeepSeek', anthropic: 'Anthropic (Claude)', openai: 'OpenAI', gemini: 'Google Gemini', openrouter: 'OpenRouter', compat: 'API compatível' };
    el.textContent = !st ? 'indisponível neste endereço' : st.configurado ? `${NM[st.provedor] || st.provedor} · ${st.modelo}${st.reservas.length ? ' · reserva: ' + st.reservas.map(x => NM[x] || x).join(', ') : ''}` : 'não configurada (falta a chave na Vercel)';
  }).catch(() => { const el = $('pfAi'); if (el) el.textContent = 'indisponível (offline?)' });
  $('perfilExtra').querySelectorAll('[data-goal]').forEach(inp => inp.onchange = () => { const v = inp.value.trim(); g[inp.dataset.goal] = v === '' ? null : +v.replace(',', '.'); save() });
  const rep = $('pfRep'); if (rep) rep.onclick = () => shareLink(reportLink(), 'Meu progresso', 'Meu progresso de treino e dieta');
  $('pfOpen').onclick = () => { const v = $('pfLink').value.trim(), m = v.match(/#(p|r)=[\w-]+/); if (!m) { toast('Esse não parece um link do app.'); return } pendingHash = m[0]; handleHash() };
  $('pfCalc').onclick = () => {
    const bw = (u.body.filter(b => b.kg).slice(-1)[0] || {}).kg || null;
    if (!bw) { toast('Registre seu peso em Evolução primeiro.'); return }
    // estimativa simples: ~33 kcal/kg, proteína 2 g/kg, gordura 0,9 g/kg, resto carboidrato
    g.kcal = Math.round(bw * 33 / 50) * 50; g.p = Math.round(bw * 2); g.f = Math.round(bw * .9); g.c = Math.max(0, Math.round((g.kcal - g.p * 4 - g.f * 9) / 4)); g.water = Math.round(bw * 35 / 250) * 250;
    save(); renderPerfil(); toast('Metas calculadas. Ajuste se quiser.');
  };
}

/* ---------- início ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
if (location.hash) pendingHash = location.hash;
if (me()) window.onRtChange();
}
