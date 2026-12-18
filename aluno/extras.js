/* App do aluno — peso e medidas, check-in, treino com início/fim, cardio, descanso e recordes.
   Fala com /student/metrics, /student/profile-basics, /student/checkin e /student/sessions/*.
   Se a rota ainda não existe no servidor (404/405), usa um mock local (localStorage) sem quebrar a tela. */
(() => {
'use strict';
const AL = window.AL;
const { $, esc, ic, api, toast, plural, MES } = AL;
const sid = () => (AL.state.me && AL.state.me.student && AL.state.me.student.id) || 0;
const lsGet = (k, d) => { try { const v = localStorage.getItem('rt_' + sid() + '_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem('rt_' + sid() + '_' + k, JSON.stringify(v)); } catch {} };
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toString().replace('.', ',');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const x = AL.ex = {};

/* ---------- camada de serviço (API real, senão mock local) ---------- */
async function call(path, opts) {
  try { return { data: await api(path, opts), live: true }; }
  catch (e) { if (e.status === 404 || e.status === 405) return { data: null, live: false }; throw e; }
}
x.live = {};

/* ===== peso e medidas ===== */
x.metrics = { entries: [], basics: {} };
const normEntries = d => {
  const arr = Array.isArray(d) ? d : (d && (d.entries || d.metrics || d.items || d.history)) || [];
  return arr.map(e => ({ at: e.at || e.date || e.created_at || e.measured_at, kg: num(e.weight_kg ?? e.weight ?? e.peso), cm: num(e.height_cm ?? e.height ?? e.altura) }))
    .filter(e => e.at && (e.kg != null || e.cm != null)).sort((a, b) => new Date(a.at) - new Date(b.at));
};
x.loadMetrics = async () => {
  const [m, b] = await Promise.all([call('/student/metrics').catch(() => ({ live: false })), call('/student/profile-basics').catch(() => ({ live: false }))]);
  x.live.metrics = m.live; x.live.basics = b.live;
  let entries = m.live ? normEntries(m.data) : lsGet('metrics', []);
  const bd = (b.live && b.data) || {};
  let kg = num(bd.weight_kg ?? bd.weight ?? bd.peso ?? (bd.basics && bd.basics.weight_kg)), cm = num(bd.height_cm ?? bd.height ?? bd.altura ?? (bd.basics && bd.basics.height_cm));
  const lastKg = [...entries].reverse().find(e => e.kg != null), lastCm = [...entries].reverse().find(e => e.cm != null);
  if (kg == null && lastKg) kg = lastKg.kg;
  if (cm == null && lastCm) cm = lastCm.cm;
  // do outro lado: se ainda não tem, usa o que o aluno respondeu na anamnese
  const an = (AL.state.an && AL.state.an.answers) || [];
  const ans = re => { const a = an.find(q => re.test(q.question)); return a ? num(a.answer) : null; };
  const anKg = ans(/^peso atual/i), anCm = ans(/^altura/i);
  x.metrics = { entries, basics: { weight_kg: kg ?? anKg, height_cm: cm ?? anCm }, fromAnamnese: { weight: kg == null && anKg != null, height: cm == null && anCm != null } };
  if (!entries.length && anKg != null) x.metrics.seed = { at: (AL.state.an && AL.state.an.answered_at) || null, kg: anKg };
};
x.saveMetrics = async (kg, cm) => {
  const body = { weight_kg: kg }; if (cm) body.height_cm = cm;
  const r = await call('/student/metrics', { method: 'POST', body });
  const e = { at: new Date().toISOString(), kg, cm: cm || null };
  if (!r.live) lsSet('metrics', [...lsGet('metrics', []), e]);
  await x.loadMetrics();
};

function spark(vals, w = 120, h = 36) {
  if (vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), rg = hi - lo || 1, p = 4;
  const pts = vals.map((v, i) => [p + i / (vals.length - 1) * (w - p * 2), h - p - (v - lo) / rg * (h - p * 2)]);
  const d = pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
  const e = pts[pts.length - 1];
  return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + e[0].toFixed(1) + '" cy="' + e[1].toFixed(1) + '" r="3.2" fill="currentColor"/></svg>';
}

AL.metricsCard = () => {
  const m = x.metrics, ws = m.entries.filter(e => e.kg != null);
  const last = ws.length ? ws[ws.length - 1].kg : m.basics.weight_kg, prev = ws.length > 1 ? ws[ws.length - 2].kg : null;
  const delta = last != null && prev != null ? last - prev : null;
  const series = ws.slice(-12).map(e => e.kg);
  const needH = !m.basics.height_cm;
  const imc = last && m.basics.height_cm ? last / Math.pow(m.basics.height_cm / 100, 2) : null;
  const when = ws.length ? new Date(ws[ws.length - 1].at) : null;
  return '<section class="card" id="metricsCard"><div class="card-h"><div><span class="lbl">Peso e medidas</span><div class="sub">' + (when ? 'Última pesagem: ' + when.getDate() + ' ' + MES[when.getMonth()] : 'Ainda sem pesagens') + '</div></div></div>' +
    '<div class="mt-top"><div><span class="num mt-n">' + (last != null ? fmt(last) : '—') + '</span><span class="mt-u">kg</span>' +
    (delta != null ? '<span class="chip ' + (Math.abs(delta) < 0.05 ? '' : 'acc') + '" style="margin-left:10px">' + (delta > 0 ? '+' : delta < 0 ? '−' : '') + fmt(Math.abs(delta)) + ' kg</span>' : '') +
    (imc ? '<p class="mut" style="font-size:13px;margin-top:6px">IMC ' + fmt(imc) + ' · ' + fmt(m.basics.height_cm, 0) + ' cm</p>' : '') + '</div>' + spark(series) + '</div>' +
    '<form class="mt-form" id="mtForm" novalidate><label class="field"><span class="lbl">Me pesei hoje</span><div class="mt-in"><input id="mtKg" inputmode="decimal" placeholder="' + (last != null ? fmt(last) : '70,0') + '" aria-label="Peso em kg" autocomplete="off"><span>kg</span></div></label>' +
    (needH ? '<label class="field"><span class="lbl">Altura (opcional)</span><div class="mt-in"><input id="mtCm" inputmode="numeric" placeholder="170" aria-label="Altura em cm" autocomplete="off"><span>cm</span></div></label>' : '') +
    '<button class="btn pri" id="mtSave" type="submit">Salvar peso</button></form></section>';
};
AL.bindMetrics = () => {
  const f = $('#mtForm'); if (!f) return;
  f.onsubmit = async ev => {
    ev.preventDefault();
    const kg = num($('#mtKg').value), cm = $('#mtCm') ? num($('#mtCm').value) : null;
    if (kg == null || kg < 20 || kg > 400) return toast('Põe um peso entre 20 e 400 kg.');
    if (cm != null && (cm < 90 || cm > 250)) return toast('Altura em cm, tipo 170.');
    const b = $('#mtSave'); b.disabled = true;
    try { await x.saveMetrics(kg, cm); toast('Peso salvo · ' + fmt(kg) + ' kg'); rerender('#metricsCard', AL.metricsCard, AL.bindMetrics); }
    catch (e) { toast(e.message); b.disabled = false; }
  };
};

/* ===== como tô hoje ===== */
const MOOD = ['Péssimo', 'Ruim', 'Ok', 'Bom', 'Ótimo'], ENERGY = ['Zerado', 'Baixa', 'Média', 'Boa', 'Cheio'];
x.checkin = null;
// A API usa humor/energia/dor/nota; o card usa mood/energy/pain/note. Aceita os dois.
const normCheckin = c => { const at = c.at || c.created_at || c.date; return { mood: c.humor ?? c.mood ?? 0, energy: c.energia ?? c.energy ?? c.humor ?? c.mood ?? 0, pain: !!(c.dor ?? c.pain), note: c.nota ?? c.note ?? '', at }; };
x.loadCheckin = async () => {
  const r = await call('/student/checkin').catch(() => ({ live: false }));
  x.live.checkin = r.live;
  let c = null;
  if (r.live && r.data) { const d = Array.isArray(r.data) ? r.data[0] : (r.data.checkin || r.data.latest || (r.data.mood != null || r.data.humor != null ? r.data : null)); if (d) c = d; }
  if (!c) c = lsGet('checkin', null);
  if (c) { c = normCheckin(c); const at = c.at; if (!at || String(at).slice(0, 10) !== today()) { if (!(at && new Date(at).toDateString() === new Date().toDateString())) c = null; } }
  x.checkin = c;
};
let draft = { mood: 0, energy: 0, pain: false, note: '' };
AL.checkinCard = () => {
  const c = x.checkin;
  if (c && !x.editCheckin) {
    return '<section class="card" id="ciDone"><div class="export"><span class="ico-wrap">' + ic('heart') + '</span><div style="flex:1"><b>Check-in de hoje feito</b><p>Humor ' + (MOOD[c.mood - 1] || '—') + ' · energia ' + (ENERGY[c.energy - 1] || '—').toLowerCase() + (c.pain ? ' · com dor' : '') + '</p></div><button class="btn sm" id="ciEdit">Mudar</button></div></section>';
  }
  if (c) draft = { mood: c.mood, energy: c.energy, pain: c.pain, note: c.note };
  const scale = (key, labels) => '<div class="scale few" role="radiogroup" aria-label="' + (key === 'mood' ? 'Humor' : 'Energia') + '">' + labels.map((l, i) => '<button type="button" class="sc' + (draft[key] === i + 1 ? ' on' : '') + '" role="radio" aria-checked="' + (draft[key] === i + 1) + '" data-k="' + key + '" data-v="' + (i + 1) + '" title="' + l + '">' + (i + 1) + '</button>').join('') + '</div>';
  return '<details class="card" id="ciCard"' + (x.editCheckin ? ' open' : '') + '>' +
    '<summary><span class="lbl">' + ic('heart') + ' Check-in de hoje</span><strong>Como tu tá hoje?</strong><span class="ci-action">' + ic('upRight') + '</span></summary>' +
    '<div class="ci"><div class="ci-r"><span class="ci-l">Humor</span>' + scale('mood', MOOD) + '<span class="ci-h" id="ciMoodL">' + (draft.mood ? MOOD[draft.mood - 1] : '1 péssimo · 5 ótimo') + '</span></div>' +
    '<div class="ci-r"><span class="ci-l">Energia</span>' + scale('energy', ENERGY) + '<span class="ci-h" id="ciEnL">' + (draft.energy ? ENERGY[draft.energy - 1] : '1 zerado · 5 cheio') + '</span></div>' +
    '<button type="button" class="tog' + (draft.pain ? ' on' : '') + '" id="ciPain" role="switch" aria-checked="' + draft.pain + '"><span class="knob"></span><span>Tô sentindo alguma dor</span></button>' +
    '<label class="field"><span class="lbl">Quer contar mais? (opcional)</span><textarea class="in" id="ciNote" rows="2" placeholder="Ex.: essa semana tô meio mal, treinei menos">' + esc(draft.note) + '</textarea></label>' +
    '<button class="btn pri" id="ciSave" type="button">Salvar check-in</button></div></details>';
};
AL.bindCheckin = () => {
  const e = $('#ciEdit'); if (e) e.onclick = () => { x.editCheckin = true; rerender(null); };
  const card = $('#ciCard'); if (!card) return;
  card.ontoggle = () => { if (card.open) card.parentElement.scrollLeft = 0; };
  card.querySelectorAll('.sc').forEach(b => b.onclick = () => {
    draft[b.dataset.k] = +b.dataset.v;
    b.parentElement.querySelectorAll('.sc').forEach(s => { s.classList.toggle('on', s === b); s.setAttribute('aria-checked', s === b); });
    $(b.dataset.k === 'mood' ? '#ciMoodL' : '#ciEnL').textContent = (b.dataset.k === 'mood' ? MOOD : ENERGY)[draft[b.dataset.k] - 1];
  });
  $('#ciPain').onclick = ev => { draft.pain = !draft.pain; ev.currentTarget.classList.toggle('on', draft.pain); ev.currentTarget.setAttribute('aria-checked', draft.pain); };
  $('#ciNote').oninput = ev => { draft.note = ev.target.value; };
  $('#ciSave').onclick = async ev => {
    if (!draft.mood || !draft.energy) return toast('Marca o humor e a energia de 1 a 5.');
    const b = ev.currentTarget; b.disabled = true;
    const body = { humor: draft.mood, energia: draft.energy, dor: draft.pain, nota: draft.note.trim() };
    try {
      const r = await call('/student/checkin', { method: 'POST', body });
      const saved = (r.live && r.data && r.data.checkin) || { ...body, at: new Date().toISOString() };
      if (!r.live) lsSet('checkin', saved);
      x.checkin = normCheckin(saved); x.editCheckin = false;
      toast('Check-in salvo. Teu personal vê.'); rerender(null);
    } catch (e2) { toast(e2.message); b.disabled = false; }
  };
};

/* ===== sessões (iniciar / finalizar) ===== */
const MAX_OK_S = 6 * 3600;
x.session = null; x.kind = 'strength'; x.prevClosed = false;
const normSession = d => {
  if (!d) return null; d = d.session || d; if (d.active === false || (!d.id && !d.started_at)) return null;
  const started = d.started_at || d.start || d.start_at;
  return { id: d.id, started_at: started, ended_at: d.ended_at || d.finished_at || null, kind: d.tipo || d.kind || d.type || 'strength', auto: !!(d.auto_encerrada || d.auto_closed || d.closed_automatically || d.status === 'auto_closed' || /auto/i.test(d.closed_reason || d.end_reason || '')), duracao_min: d.duracao_min ?? null, duration_s: d.duration_s ?? (d.duration_min != null ? d.duration_min * 60 : d.duration_minutes != null ? d.duration_minutes * 60 : null), status: d.status };
};
x.loadSession = async () => {
  const r = await call('/student/sessions/active').catch(() => ({ live: false }));
  x.live.sessions = r.live;
  x.session = r.live ? normSession(r.data) : lsGet('session', null);
  x.autoClosed = null;
  if (x.session && x.session.ended_at) { if (x.session.auto && Date.now() - new Date(x.session.ended_at) < 36e5 * 36) x.autoClosed = x.session; x.session = null; }
  if (x.session) x.kind = /cardio/i.test(x.session.kind) ? 'cardio' : 'strength';
  // Sem sessão aberta: se a última terminou sozinha há pouco, avisa "encerrado automaticamente".
  if (r.live && !x.session) {
    const h = await call('/student/sessions?days=3').catch(() => ({ live: false }));
    const list = (h.live && h.data && h.data.sessions) || [];
    const last = list[0];
    if (last && last.auto_encerrada && last.ended_at && Date.now() - new Date(last.ended_at) < 36e5 * 36 && !lsGet('auto_seen_' + last.id, false)) x.autoClosed = { id: last.id };
  }
};
x.start = async () => {
  const ctx = AL.ctx(), body = { tipo: x.kind === 'cardio' ? 'cardio' : 'musculacao' };
  if (x.kind === 'strength' && ctx.day) { body.day = ctx.day.name; if (ctx.plan && ctx.plan.id) body.plan_id = ctx.plan.id; }
  const r = await call('/student/sessions/start', { method: 'POST', body });
  x.session = r.live ? normSession(r.data) || { id: null, started_at: new Date().toISOString(), kind: x.kind } : { id: 'local', started_at: new Date().toISOString(), kind: x.kind };
  if (!r.live) lsSet('session', x.session);
  // start devolve {session, encerrada_anterior}: a anterior aberta foi fechada sozinha.
  x.prevClosed = !!(r.live && r.data && r.data.encerrada_anterior);
};
x.finish = async payload => {
  const s = x.session, secs = s ? (Date.now() - new Date(s.started_at)) / 1000 : 0;
  const ok = s && secs > 0 && secs <= MAX_OK_S;
  if (x.live.sessions && s && s.id && s.id !== 'local') {
    const body = {};
    if (payload.kind === 'cardio') { body.modality = String(payload.modality || '').trim().toLowerCase(); body.minutes = payload.minutes; if (payload.distance_km) body.distance_km = +payload.distance_km; }
    else if (payload.exercises_done) body.exercises_done = payload.exercises_done;
    let data = null;
    try { data = await api('/student/sessions/' + s.id + '/finish', { method: 'POST', body }); }
    catch (e) { if (!(e.status === 400 && /encerrada/.test(e.message))) throw e; }
    x.session = null;
    const sess = data && data.session;
    const dm = sess && sess.duracao_min;
    return { live: true, data: sess ? { auto_closed: !!sess.auto_encerrada } : null, secs: ok && dm != null ? dm * 60 : (ok ? Math.round(secs) : null) };
  }
  const r = { live: false };
  x.session = null; lsSet('session', null);
  return { live: r.live, data: null, secs: ok ? Math.round(secs) : null };
};
x.cancel = async () => {
  const se = x.session;
  if (x.live.sessions && se && se.id && se.id !== 'local') {
    try { await api('/student/sessions/' + se.id + '/cancel', { method: 'POST', body: {} }); }
    catch (e) { if (!(e.status === 400 && /encerrada/.test(e.message)) && e.status !== 404) throw e; }
  }
  x.session = null; lsSet('session', null);
};
let lastPing = 0;
x.ping = () => {
  const se = x.session;
  if (!x.live.sessions || !se || !se.id || se.id === 'local' || Date.now() - lastPing < 15000) return;
  lastPing = Date.now();
  api('/student/sessions/' + se.id + '/ping', { method: 'POST', body: {} }).catch(() => {});
};
const clock = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(s % 60).padStart(2, '0'); };
x.clock = clock;
x.humanDur = s => s == null || s < 60 || s > MAX_OK_S ? null : (s >= 3600 ? Math.floor(s / 3600) + ' h ' + String(Math.round(s % 3600 / 60)).padStart(2, '0') + ' min' : Math.round(s / 60) + ' min');
let tick;
x.startTick = () => {
  clearInterval(tick);
  const el = $('#sessClock'); if (!el || !x.session) return;
  const upd = () => {
    if (!x.session || !el.isConnected) return clearInterval(tick);
    const s = (Date.now() - new Date(x.session.started_at)) / 1000;
    if (s > MAX_OK_S) { el.textContent = 'aberto há muito tempo'; el.classList.add('stale'); const w = $('#sessWarn'); if (w) w.hidden = false; }
    else {
      el.textContent = clock(s);
      const mi = $('#cMin');
      if (mi && !x.cardio.manual && x.kind === 'cardio') {
        mi.value = Math.max(1, Math.round(s / 60));
        x.cardio.minutes = mi.value;
      }
    }
  };
  upd(); tick = setInterval(upd, 1000);
};

/* ===== tipo de treino (musculação x cardio) ===== */
const MODS = ['Esteira', 'Bike', 'Elíptico', 'Corrida', 'Caminhada', 'Natação', 'Remo', 'Outro'];
x.cardio = { modality: '', minutes: '', distance: '' };
AL.kindSwitch = () => '<div class="seg" role="tablist" aria-label="Tipo de treino"><button role="tab" class="' + (x.kind === 'strength' ? 'on' : '') + '" data-kind="strength" aria-selected="' + (x.kind === 'strength') + '">Musculação</button><button role="tab" class="' + (x.kind === 'cardio' ? 'on' : '') + '" data-kind="cardio" aria-selected="' + (x.kind === 'cardio') + '">Cardio</button></div>';
AL.cardioCard = () => {
  const c = x.cardio;
  return '<section class="card feat" id="cardioCard"><div class="card-h"><div><span class="lbl">Cardio</span><h3 style="margin-top:6px;font-size:20px">Qual foi o cardio de hoje?</h3></div></div>' +
    '<div class="opts" role="radiogroup" aria-label="Modalidade">' + MODS.map(m => '<button type="button" class="opt' + (c.modality === m ? ' on' : '') + '" role="radio" aria-checked="' + (c.modality === m) + '" data-m="' + m + '">' + m + '</button>').join('') + '</div>' +
    '<div class="two"><label class="field"><span class="lbl">Minutos</span><input class="in" id="cMin" inputmode="numeric" placeholder="30" value="' + esc(c.minutes) + '"></label><label class="field"><span class="lbl">Distância (opcional)</span><div class="mt-in"><input id="cKm" inputmode="decimal" placeholder="5,0" value="' + esc(c.distance) + '"><span>km</span></div></label></div></section>';
};
AL.bindKind = () => {
  document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { if (x.session) return toast('Finaliza o treino atual antes de trocar o tipo.'); x.kind = b.dataset.kind; AL.rerenderTrain(); });
  document.querySelectorAll('#cardioCard .opt').forEach(b => b.onclick = () => { x.cardio.modality = b.dataset.m; document.querySelectorAll('#cardioCard .opt').forEach(o => { o.classList.toggle('on', o === b); o.setAttribute('aria-checked', o === b); }); });
  const mi = $('#cMin');
  if (mi) mi.oninput = () => { x.cardio.minutes = mi.value; x.cardio.manual = true; mi.dataset.touched = '1'; };
  const km = $('#cKm'); if (km) km.oninput = () => { x.cardio.distance = km.value; };
};

/* ===== histórico de cargas, recordes e descanso ===== */
function history() {
  const by = new Map(), evs = ((AL.state.me.activity || {}).events || []).filter(e => e.kind === 'workout' && e.detail && e.detail.exercises_done).slice().sort((a, b) => new Date(a.at) - new Date(b.at));
  evs.forEach(e => e.detail.exercises_done.forEach(d => {
    const kg = num(d.load); if (kg == null) return;
    const h = by.get(d.name) || { last: null, max: 0, n: 0 }; h.last = { kg, reps: d.reps, at: e.at }; h.max = Math.max(h.max, kg); h.n++; by.set(d.name, h);
  }));
  return by;
}
x.hist = () => (x._h = history());
AL.lastUsed = name => { const h = (x._h || x.hist()).get(name); return h && h.last ? h : null; };
AL.isPR = (name, load) => { const h = (x._h || x.hist()).get(name), kg = num(load); return !!(h && kg != null && kg > h.max); };
AL.lastLine = name => { const h = AL.lastUsed(name); return h ? 'Última vez · ' + fmt(h.last.kg) + ' kg' + (h.last.reps ? ' × ' + h.last.reps : '') + (h.n > 1 ? ' · Recorde ' + fmt(h.max) + ' kg' : '') : ''; };

let restT, dismissRest;
x.rest = sec => {
  clearInterval(restT);
  clearTimeout(dismissRest);
  $('#rest')?.remove();
  const end = Date.now() + sec * 1000;
  const el = document.createElement('div');
  el.id = 'rest';
  el.className = 'rest';
  el.innerHTML = '<span class="lbl">Descanso</span><span class="num rest-n" role="timer"></span>' +
    '<button class="rest-x" aria-label="Cancelar descanso">' + ic('x') + '</button>';
  document.body.appendChild(el);
  const close = $('button', el), time = $('.rest-n', el);
  close.onclick = () => { clearInterval(restT); clearTimeout(dismissRest); el.remove(); };
  function draw() {
    const left = Math.ceil((end - Date.now()) / 1000);
    if (left > 0) { time.textContent = clock(left); return; }
    clearInterval(restT);
    el.classList.add('done');
    $('.lbl', el).textContent = 'Descanso acabou';
    time.remove();
    close.setAttribute('aria-label', 'Fechar');
    try { navigator.vibrate?.([180, 80, 180]); } catch {}
    dismissRest = setTimeout(() => el.remove(), 6000);
  }
  restT = setInterval(draw, 250);
  draw();
};

function rerender(sel, fn, bind) {
  if (sel) { const old = $(sel); if (old) { const t = document.createElement('div'); t.innerHTML = fn(); const nu = t.firstChild; nu.classList.remove('rise'); old.replaceWith(nu); bind && bind(); return; } }
  AL.rerenderTop && AL.rerenderTop();
}

x.loadAll = async () => { await Promise.all([x.loadMetrics(), x.loadCheckin(), x.loadSession()]); };
})();
