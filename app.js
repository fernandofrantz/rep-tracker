'use strict';
{
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const deg = r => r * 180 / Math.PI;
const raf = () => new Promise(r => requestAnimationFrame(r));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtKg = v => (v === '' || v == null || isNaN(+v)) ? '—' : String(+v).replace('.', ',');

/* ---------- armazenamento ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch (_) { return d } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (_) {} }
};
const cfg = Object.assign({ squat: 100, legpress: 90, bench: 90, curl: 60, voice: true }, store.get('rt_cfg', {}));
const saveCfg = () => store.set('rt_cfg', cfg);
for (const k of ['squat', 'legpress', 'bench', 'curl']) {
  const el = $('t_' + k); el.value = cfg[k];
  el.addEventListener('change', () => { const v = +el.value; if (v > 0) { cfg[k] = v; saveCfg() } });
}
$('voice').checked = !!cfg.voice;
$('voice').addEventListener('change', e => { cfg.voice = e.target.checked; saveCfg() });

/* ---------- exercícios ---------- */
const EX = {
  squat: {
    name: 'Agachamento livre', joint: 'knee', jl: 'Joelho', top: 155, enter: 140, phases: ['Descida', 'Subida'],
    start: 'Fique de pé, parado, com o corpo inteiro no quadro',
    ok: (f, auto) => f.legs > .5 && f.knee != null && (!auto || f.torso < 70),
    extra: { lab: 'Tronco', val: r => r.frontal ? null : r.torsoMax, warn: v => v > 55 }
  },
  legpress: {
    name: 'Leg press', joint: 'knee', jl: 'Joelho', top: 150, enter: 135, phases: ['Descida', 'Subida'],
    start: 'Sentado, pernas estendidas na plataforma, sem travar o joelho',
    ok: (f) => f.legs > .5 && f.knee != null,
    extra: { lab: 'Quadril', val: r => r.hipD * 100, warn: v => v > 12, unit: '%' }
  },
  bench: {
    name: 'Supino', joint: 'elbow', jl: 'Cotovelo', top: 150, enter: 130, phases: ['Descida', 'Subida'],
    start: 'Deitado, braços estendidos segurando a barra',
    ok: (f, auto) => f.arms > .5 && f.elbow != null && (!auto || f.torso > 50),
    extra: { lab: 'Dif. E/D', val: r => r.sym, warn: v => v > 15 }
  },
  curl: {
    name: 'Rosca direta', joint: 'elbow', jl: 'Cotovelo', top: 145, enter: 120, phases: ['Subida', 'Descida'],
    start: 'De pé, braços estendidos ao lado do corpo',
    ok: (f, auto) => f.arms > .5 && f.elbow != null && (!auto || (f.torso < 40 && (f.knee == null || f.knee > 145))),
    extra: { lab: 'Balanço', val: r => r.torsoMax - r.torsoMin, warn: v => v > 12 }
  }
};
const thr = ex => +cfg[ex] || 90;

/* ---------- características de cada quadro ---------- */
function a3(a, b, c) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z], v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const d = Math.hypot(...u) * Math.hypot(...v);
  return d ? deg(Math.acos(clamp((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / d, -1, 1))) : null;
}
const SIDES = [{ sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27 }, { sh: 12, el: 14, wr: 16, hip: 24, kn: 26, an: 28 }];
function feats(lm, wl, ar) {
  const vis = i => lm[i].visibility ?? 0;
  const P = i => ({ x: lm[i].x * ar, y: lm[i].y });
  const legV = SIDES.map(s => Math.min(vis(s.hip), vis(s.kn), vis(s.an)));
  const armV = SIDES.map(s => Math.min(vis(s.sh), vis(s.el), vis(s.wr)));
  const W = wl || null;
  const joint = (v, ia, ib, ic) => {
    if (!W || v[0] + v[1] < .6) return { a: null, d: null };
    const x = SIDES.map(s => a3(W[s[ia]], W[s[ib]], W[s[ic]]));
    const a = (x[0] * v[0] + x[1] * v[1]) / (v[0] + v[1]);
    return { a, d: v[0] > .5 && v[1] > .5 ? Math.abs(x[0] - x[1]) : null };
  };
  const kn = joint(legV, 'hip', 'kn', 'an'), el = joint(armV, 'sh', 'el', 'wr');
  const sh = { x: (P(11).x + P(12).x) / 2, y: (P(11).y + P(12).y) / 2 }, hp = { x: (P(23).x + P(24).x) / 2, y: (P(23).y + P(24).y) / 2 };
  const tl = Math.hypot(sh.x - hp.x, sh.y - hp.y) || .01;
  const torso = deg(Math.acos(clamp(-(sh.y - hp.y) / tl, -1, 1)));
  const s = legV[0] >= legV[1] ? SIDES[0] : SIDES[1];
  const hip = (P(s.an).y - P(s.hip).y) / tl;
  const frontal = torso < 45 && Math.abs(P(11).x - P(12).x) / Math.max(Math.abs(sh.y - hp.y), .01) > .55;
  const hipP = P(s.hip), ankP = P(s.an);
  return { hipP, ankP, tl, knee: kn.a, elbow: el.a, symK: kn.d, symE: el.d, legs: Math.max(...legV), arms: Math.max(...armV), torso, hip, frontal,
    body: Math.max(...legV) > .5 && Math.max(vis(11), vis(12)) > .5 };
}

/* ---------- motor de repetições ---------- */
class Engine {
  constructor(k, auto) { this.k = k; this.c = EX[k]; this.auto = auto; this.buf = []; this.state = 'idle'; this.okT = null; this.badT = null; this.reps = []; this.cur = null; this.series = []; this.hipReady = null }
  feed(t, f) {
    const c = this.c, raw = f[c.joint];
    if (!c.ok(f, this.auto) || raw == null) {
      if (this.badT == null) this.badT = t;
      if (t - this.badT > .6) { this.state = 'idle'; this.cur = null; this.okT = null; this.buf = [] }
      return null;
    }
    this.badT = null;
    this.buf.push(raw); if (this.buf.length > 3) this.buf.shift();
    const a = this.buf.reduce((x, y) => x + y, 0) / this.buf.length;
    this.series.push({ t, a });
    if (this.state === 'idle') {
      if (a > c.top) { if (this.okT == null) this.okT = t; if (t - this.okT >= .5) { this.state = 'ready'; this.hipReady = f.hip } }
      else this.okT = null;
      return null;
    }
    if (this.state === 'ready') {
      if (a > c.top) { this.hipReady = f.hip; return null }
      if (a < c.enter) this.cur = { start: t, min: a, tmin: t, torsoMax: f.torso, torsoMin: f.torso, hipTop: this.hipReady, hipMin: f.hip, sym: null, front: 0, n: 0,
        h0: f.hipP, a0: f.ankP, hipD: 0, ankD: 0, tl: f.tl };
      if (this.cur) this.state = 'rep';
      return null;
    }
    const r = this.cur;
    if (a < r.min) { r.min = a; r.tmin = t; r.sym = c.joint === 'knee' ? f.symK : f.symE }
    r.torsoMax = Math.max(r.torsoMax, f.torso); r.torsoMin = Math.min(r.torsoMin, f.torso);
    r.hipMin = Math.min(r.hipMin, f.hip); r.n++; if (f.frontal) r.front++;
    r.hipD = Math.max(r.hipD, Math.hypot(f.hipP.x - r.h0.x, f.hipP.y - r.h0.y) / r.tl);
    r.ankD = Math.max(r.ankD, Math.hypot(f.ankP.x - r.a0.x, f.ankP.y - r.a0.y) / r.tl);
    if (t - r.start > 15) { this.state = 'idle'; this.cur = null; this.okT = null; return null }
    if (a > c.top) {
      this.state = 'ready'; this.cur = null; this.hipReady = f.hip;
      const dur = t - r.start;
      if (dur < .35) return null;
      // agachamento: o quadril desce e os pés ficam parados; leg press: os pés se movem e o quadril fica no banco
      if (this.k === 'squat' && (r.hipD <= r.ankD || (r.hipTop != null && !(r.hipMin < r.hipTop * .88)))) return null;
      if (this.k === 'legpress' && r.ankD <= r.hipD) return null;
      const rep = { min: r.min, p1: r.tmin - r.start, p2: t - r.tmin, hipD: r.hipD, ankD: r.ankD, torsoMax: r.torsoMax, torsoMin: r.torsoMin, sym: r.sym, frontal: r.front > r.n / 2, start: r.start, end: t };
      this.reps.push(rep);
      return rep;
    }
    return null;
  }
}
class Tracker {
  constructor(mode) { this.auto = mode === 'auto'; this.ex = this.auto ? null : mode; this.eng = {}; for (const k of (this.auto ? Object.keys(EX) : [mode])) this.eng[k] = new Engine(k, this.auto) }
  feed(t, f) {
    let rep = null;
    for (const k in this.eng) {
      if (this.ex && k !== this.ex) continue;
      const r = this.eng[k].feed(t, f);
      if (r && !rep) { this.ex = k; rep = r }
    }
    const armed = Object.entries(this.eng).some(([k, e]) => (!this.ex || k === this.ex) && e.state !== 'idle');
    return { rep, armed, ex: this.ex };
  }
  get reps() { return this.ex ? this.eng[this.ex].reps : [] }
  get series() { return this.ex ? this.eng[this.ex].series : [] }
}

/* ---------- modelo de pose ---------- */
let pose = null, ready = false, handler = null;
try {
  pose = new Pose({ locateFile: f => f });
  pose.setOptions({ modelComplexity: 1, smoothLandmarks: true, minDetectionConfidence: .5, minTrackingConfidence: .5 });
  pose.onResults(r => handler && handler(r));
  pose.initialize().then(() => { ready = true; $('mstat').textContent = 'modelo pronto'; $('goBtn').disabled = false; if (phase === 'pos') posMsg(null) })
    .catch(e => { $('mstat').textContent = 'erro no modelo' ; console.error(e) });
} catch (e) { $('mstat').textContent = 'erro no modelo'; console.error(e) }

/* ---------- desenho do esqueleto ---------- */
const EDGES = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [11, 13], [13, 15], [12, 14], [14, 16], [27, 31], [28, 32]];
function drawPose(cv, video, lm, color) {
  const dpr = devicePixelRatio || 1, W = cv.clientWidth * dpr, H = cv.clientHeight * dpr;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
  const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, H);
  if (!lm || !video.videoWidth) return;
  const sc = Math.min(W / video.videoWidth, H / video.videoHeight), w = video.videoWidth * sc, h = video.videoHeight * sc, ox = (W - w) / 2, oy = (H - h) / 2;
  const p = i => [ox + lm[i].x * w, oy + lm[i].y * h];
  ctx.lineCap = 'round'; ctx.lineWidth = 5 * dpr; ctx.strokeStyle = color;
  for (const [a, b] of EDGES) { if (lm[a].visibility < .45 || lm[b].visibility < .45) continue; ctx.beginPath(); ctx.moveTo(...p(a)); ctx.lineTo(...p(b)); ctx.stroke() }
  ctx.fillStyle = '#fff';
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { if (lm[i].visibility < .45) continue; ctx.beginPath(); ctx.arc(...p(i), 5 * dpr, 0, 7); ctx.fill() }
}

/* ---------- voz ---------- */
function say(t) {
  if (!cfg.voice || !('speechSynthesis' in window)) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'pt-BR'; u.rate = 1.15; speechSynthesis.speak(u) } catch (_) {}
}

/* ---------- treino do dia e histórico ---------- */
const today0 = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate() };
let today = store.get('rt_today', null);
if (!today || today.day !== today0()) {
  if (today && today.sets && today.sets.length) { const h = store.get('rt_hist2', []); h.unshift(today); store.set('rt_hist2', h) }
  today = { day: today0(), date: new Date().toLocaleDateString('pt-BR'), sets: [] }; store.set('rt_today', today);
}
const lastKg = ex => { for (let i = today.sets.length - 1; i >= 0; i--) if (today.sets[i].ex === ex && today.sets[i].kg !== '') return today.sets[i].kg; return store.get('rt_kg_' + ex, '') };
function addSet(s) {
  today.sets.push({ ex: s.ex, kg: s.kg, reps: s.reps.length, valid: s.reps.filter(r => r.min <= thr(s.ex)).length, t: Date.now() });
  store.set('rt_today', today); store.set('rt_kg_' + s.ex, s.kg); renderHome();
}
function setLines(sets) {
  return sets.map((s, i) => `<div class="set-line"><span><b>${EX[s.ex] ? EX[s.ex].name : 'Exercício'}</b> · série ${i + 1}</span><span>${+s.reps} reps <span class="mut">(${+s.valid} válidas)</span> · ${fmtKg(s.kg)} kg</span></div>`).join('');
}
function renderHome() {
  $('todaySec').hidden = !today.sets.length;
  $('today').innerHTML = setLines(today.sets);
  $('wkCount').textContent = today.sets.length;
  const h = store.get('rt_hist2', []);
  $('hist').innerHTML = h.length ? h.slice(0, 30).map(w => {
    const by = {};
    for (const s of w.sets) { (by[s.ex] = by[s.ex] || { n: 0, reps: 0, kg: 0 }); by[s.ex].n++; by[s.ex].reps += +s.reps; by[s.ex].kg = Math.max(by[s.ex].kg, +s.kg || 0) }
    return `<div class="card wk"><b>${String(w.date).replace(/[<>&]/g, '')}</b>${Object.entries(by).map(([k, v]) => `<div class="set-line"><span>${EX[k] ? EX[k].name : k}</span><span>${v.n} séries · ${v.reps} reps · até ${fmtKg(v.kg)} kg</span></div>`).join('')}</div>`;
  }).join('') : '<p class="mut">Nenhum treino salvo ainda.</p>';
}
$('finishWk').addEventListener('click', () => {
  if (!today.sets.length) return;
  const h = store.get('rt_hist2', []); h.unshift(today); store.set('rt_hist2', h);
  today = { day: today0(), date: new Date().toLocaleDateString('pt-BR'), sets: [] }; store.set('rt_today', today); renderHome();
});
renderHome();

/* ---------- editor de série (ao vivo e vídeo) ---------- */
function chart(series, ex) {
  if (!series || series.length < 2) return '';
  const W = 600, H = 110, t0 = series[0].t, t1 = series[series.length - 1].t || 1, x = t => (t - t0) / ((t1 - t0) || 1) * W, y = a => H - (a - 30) / (185 - 30) * H;
  const d = series.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.a).toFixed(1)).join('');
  return `<div class="fig"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${y(thr(ex))}" y2="${y(thr(ex))}" stroke="#ff8a3d" stroke-dasharray="6 6" vector-effect="non-scaling-stroke"/><path d="${d}" fill="none" stroke="#c6f432" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div>`;
}
function setEditor(el, set, { onSave, onDiscard, saveLabel = 'Salvar série' }) {
  set.kg = set.kg ?? lastKg(set.ex);
  const draw = () => {
    const c = EX[set.ex], t = thr(set.ex), v = set.reps.filter(r => r.min <= t).length;
    el.innerHTML = `
      <div class="row sp"><div><div class="num big">${set.reps.length}<span style="font-size:24px;color:var(--ink)"> reps</span></div>
        <div class="mut">${v} válidas · ${set.reps.length - v} parciais</div></div>
        <div class="kg"><button data-k="-">−</button><input type="number" inputmode="decimal" step="0.5" value="${set.kg === '' ? '' : +set.kg}" placeholder="kg" aria-label="Carga em kg"><button data-k="+">+</button></div></div>
      <div><div class="mut small" style="margin-bottom:6px">Exercício${set.auto ? ' (detectado, toque para corrigir)' : ''}</div>
        <div class="chips">${Object.keys(EX).map(k => `<button class="chip ${k === set.ex ? 'on' : ''}" data-ex="${k}">${EX[k].name}</button>`).join('')}</div></div>
      ${chart(set.series, set.ex)}
      <table><thead><tr><th>Rep</th><th>${c.jl}</th><th>${c.phases[0]}</th><th>${c.phases[1]}</th><th>${c.extra.lab}</th></tr></thead><tbody>
      ${set.reps.map((r, i) => { const ev = c.extra.val(r); return `<tr><td>${i + 1}</td><td class="${r.min <= t ? 'ok' : 'wr'}">${r.min.toFixed(0)}°${r.min <= t ? '' : ' parcial'}</td><td>${r.p1.toFixed(1)} s</td><td>${r.p2.toFixed(1)} s</td><td class="${ev != null && c.extra.warn(ev) ? 'wr' : ''}">${ev == null ? '—' : ev.toFixed(0) + (c.extra.unit || '°')}</td></tr>` }).join('')}
      </tbody></table>
      <div class="row" style="flex-wrap:nowrap">${onDiscard ? '<button class="btn" data-a="discard" style="flex:1">Descartar</button>' : ''}<button class="btn pri" data-a="save" style="flex:2">${saveLabel}</button></div>`;
    const inp = el.querySelector('input');
    inp.addEventListener('input', () => { set.kg = inp.value });
    el.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { const v = (+inp.value || 0) + (b.dataset.k === '+' ? 2.5 : -2.5); inp.value = Math.max(0, v); set.kg = inp.value }));
    el.querySelectorAll('[data-ex]').forEach(b => b.addEventListener('click', () => { set.ex = b.dataset.ex; if (set.kg === '' || set.kg == null) set.kg = lastKg(set.ex); draw() }));
    el.querySelector('[data-a=save]').addEventListener('click', () => onSave(set));
    const d = el.querySelector('[data-a=discard]'); if (d) d.addEventListener('click', () => onDiscard(set));
  };
  draw();
}
function openSheet(html) { $('sheetIn').innerHTML = html; $('sheet').hidden = false; return $('sheetIn') }
function closeSheet() { $('sheet').hidden = true; $('sheetIn').innerHTML = '' }

/* ---------- câmera ---------- */
const video = $('video'), ov = $('ov'), view = $('view');
let stream = null, camOn = false, facing = 'environment', devId = null, mirror = false, hwZoom = null, zoom = 1, digital = 1, devices = [], wake = null;
const off = document.createElement('canvas'), offCtx = off.getContext('2d');
async function lockScreen() { try { if ('wakeLock' in navigator) wake = await navigator.wakeLock.request('screen') } catch (_) {} }
document.addEventListener('visibilitychange', () => { if (camOn && document.visibilityState === 'visible') lockScreen() });
function stopStream() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null } }
async function openCam() {
  stopStream();
  const base = devId ? { deviceId: { exact: devId } } : { facingMode: facing };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...base, width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) {
    msg('Não consegui abrir a câmera. Confira a permissão da câmera para este site nas configurações do navegador.', 'warn'); return false;
  }
  video.srcObject = stream; try { await video.play() } catch (_) {}
  const tr = stream.getVideoTracks()[0], st = tr.getSettings ? tr.getSettings() : {};
  const lab = (tr.label || '').toLowerCase();
  mirror = (st.facingMode || '') === 'user' || /front|frontal|user|facetime/.test(lab) || (!devId && facing === 'user');
  const caps = tr.getCapabilities ? tr.getCapabilities() : {};
  hwZoom = caps.zoom && caps.zoom.max > 1 ? caps.zoom : null;
  try { devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput') } catch (_) { devices = [] }
  zoom = 1; await applyZoom(1); buildZooms(); lockScreen();
  return true;
}
const backDevs = () => devices.filter(d => !/front|frontal|facetime|user/i.test(d.label));
const ultraDev = () => backDevs().find(d => /ultra/i.test(d.label));
async function applyZoom(z) {
  zoom = z; digital = 1;
  const tr = stream && stream.getVideoTracks()[0];
  if (hwZoom && z >= hwZoom.min && z <= hwZoom.max) { try { await tr.applyConstraints({ advanced: [{ zoom: z }] }) } catch (_) { digital = z } }
  else digital = z;
  view.style.transform = `scale(${mirror ? -digital : digital}, ${digital})`;
}
function buildZooms() {
  const z = $('zooms'), u = !mirror && ultraDev(), onUltra = u && devId === u.deviceId;
  const opts = [];
  if (u) opts.push({ l: '0,5×', ultra: true });
  for (const v of [1, 2, 3, 5]) opts.push({ l: v + '×', z: v });
  z.innerHTML = opts.map((o, i) => `<button data-i="${i}" class="${(o.ultra && onUltra) || (!o.ultra && !onUltra && o.z === zoom) ? 'on' : ''}">${o.l}</button>`).join('');
  z.querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
    const o = opts[+b.dataset.i];
    if (o.ultra) { devId = u.deviceId; await openCam(); return }
    if (onUltra) { devId = null; facing = 'environment'; await openCam() }
    await applyZoom(o.z); buildZooms();
  }));
}
$('flip').addEventListener('click', async () => { facing = mirror ? 'environment' : 'user'; devId = null; await openCam() });

function frameSrc() {
  if (digital <= 1) return video;
  const vw = video.videoWidth, vh = video.videoHeight, cw = vw / digital, ch = vh / digital, ow = Math.min(cw, 720), oh = ow * ch / cw;
  if (off.width !== Math.round(ow)) { off.width = Math.round(ow); off.height = Math.round(oh) }
  offCtx.drawImage(video, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, off.width, off.height);
  return off;
}
const unzoom = lm => digital <= 1 ? lm : lm.map(p => ({ x: .5 + (p.x - .5) / digital, y: .5 + (p.y - .5) / digital, z: p.z, visibility: p.visibility }));

/* ---------- fluxo ao vivo ---------- */
let phase = 'off', tracker = null, restT = null, msgHold = 0;
function msg(t, cls = '') { const m = $('msg'); m.textContent = t; m.className = cls }
function posMsg(f) {
  if (!ready) return msg('Carregando o modelo de pose…');
  if (!f) return msg('Não estou te vendo. Afaste o celular até aparecer o corpo inteiro.', 'warn');
  const ex = $('exSel').value;
  if ((ex === 'squat' || ex === 'auto') && !f.body) return msg('Enquadre o corpo inteiro, da cabeça aos pés.', 'warn');
  msg('Tudo certo. Toque em Iniciar série quando estiver pronto.');
}
async function camLoop() {
  while (camOn) {
    if (ready && video.readyState >= 2 && video.videoWidth) { try { await pose.send({ image: frameSrc() }) } catch (e) { console.error(e); await sleep(200) } }
    await raf();
  }
}
function liveResults(r) {
  if (!camOn) return;
  const lm = r.poseLandmarks ? unzoom(r.poseLandmarks) : null;
  const f = lm ? feats(lm, r.poseWorldLandmarks, video.videoWidth / video.videoHeight) : null;
  let armed = false;
  if (phase === 'act' && f) {
    const o = tracker.feed(performance.now() / 1000, f); armed = o.armed;
    if (o.rep) {
      const n = tracker.reps.length, okr = o.rep.min <= thr(o.ex);
      $('cnt').textContent = n; $('hudlab').textContent = EX[o.ex].name;
      say(String(n));
      msg(okr ? 'Boa! Repetição ' + n : 'Repetição ' + n + ' parcial: faltou amplitude', okr ? 'go' : 'warn'); msgHold = performance.now() + 1400;
    } else if (performance.now() > msgHold) {
      if (armed) msg('Valendo!', 'go');
      else msg(tracker.ex ? EX[tracker.ex].start : ($('exSel').value === 'auto' ? 'Fique na posição inicial e comece' : EX[$('exSel').value].start), 'warn');
    }
  } else if (phase === 'act' && performance.now() > msgHold) msg('Não estou te vendo. Volte para o quadro.', 'warn');
  if (phase === 'pos') posMsg(f);
  drawPose(ov, video, lm, phase === 'act' ? (armed ? '#c6f432' : '#ff8a3d') : '#ffffff');
}
function restTick() {
  if (!camOn) return;
  const el = $('rest');
  if (restT && phase === 'pos') { const s = Math.floor((Date.now() - restT) / 1000); el.hidden = false; el.textContent = 'Descanso ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') }
  else el.hidden = true;
  setTimeout(restTick, 500);
}
function setPhase(p) {
  phase = p;
  const g = $('goBtn');
  g.classList.toggle('stop', p === 'act');
  g.textContent = p === 'act' ? 'Terminar série' : 'Iniciar série';
  $('hud').hidden = p !== 'act';
  $('exSel').disabled = p === 'act' || p === 'cd';
}
$('startBtn').addEventListener('click', async () => {
  $('home').hidden = true; $('cam').hidden = false; camOn = true; handler = liveResults; setPhase('pos');
  msg('Abrindo a câmera…');
  if (await openCam()) { camLoop(); restTick() }
});
$('closeCam').addEventListener('click', () => {
  camOn = false; stopStream(); try { wake && wake.release() } catch (_) {} wake = null;
  $('cam').hidden = true; $('home').hidden = false; closeSheet(); setPhase('off'); renderHome();
});
$('goBtn').addEventListener('click', async () => {
  if (phase === 'pos') {
    say(' ');
    setPhase('cd'); const cd = $('countdown'); cd.hidden = false;
    for (const n of [3, 2, 1]) { cd.textContent = n; say(String(n)); await sleep(900); if (!camOn) return }
    cd.hidden = true; tracker = new Tracker($('exSel').value); $('cnt').textContent = '0';
    $('hudlab').textContent = tracker.ex ? EX[tracker.ex].name : 'detectando exercício';
    setPhase('act'); say('Valendo');
  } else if (phase === 'act') {
    setPhase('sheetp');
    if (!tracker.reps.length) { setPhase('pos'); msg('Nenhuma repetição contada nessa série.', 'warn'); msgHold = performance.now() + 2500; return }
    const set = { ex: tracker.ex, reps: tracker.reps.slice(), series: tracker.series.slice(-900), auto: tracker.auto };
    const el = openSheet('');
    setEditor(el, set, {
      onSave: s => { addSet(s); closeSheet(); restT = Date.now(); setPhase('pos'); say('Série salva') },
      onDiscard: () => { closeSheet(); setPhase('pos') }
    });
  }
});
$('wkBtn').addEventListener('click', () => {
  const el = openSheet(`<div class="row sp"><h2 style="font-size:26px">Treino de hoje</h2><span class="mut">${today.sets.length} séries</span></div>
    <div class="wk">${today.sets.length ? setLines(today.sets) : '<p class="mut">Nenhuma série ainda.</p>'}</div>
    <button class="btn pri full" id="shClose">Continuar treinando</button>`);
  el.querySelector('#shClose').addEventListener('click', closeSheet);
});
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet' && phase !== 'sheetp') closeSheet() });
$('exSel').addEventListener('change', () => { if (phase === 'pos') posMsg(null) });

/* ---------- análise de vídeo gravado ---------- */
const vv = $('vvideo'), vov = $('vov');
let vRun = 0;
$('closeVid').addEventListener('click', () => { vRun++; $('vidv').hidden = true; $('home').hidden = false; renderHome() });
$('file').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  $('home').hidden = true; $('vidv').hidden = false; $('vout').innerHTML = ''; $('vprog').style.width = '0';
  const run = ++vRun;
  if (!ready) { $('vstat').textContent = 'Carregando o modelo…'; while (!ready) { await sleep(300); if (run !== vRun) return } }
  vv.src = URL.createObjectURL(file);
  await new Promise(r => { vv.onloadedmetadata = r; vv.onerror = r });
  if (!vv.duration) { $('vstat').textContent = 'Não consegui abrir esse vídeo.'; return }
  try { await vv.play(); vv.pause() } catch (_) {}
  const ar = vv.videoWidth / vv.videoHeight, dur = vv.duration, step = 1 / 12, sets = [];
  let tr = new Tracker('auto'), lastEnd = null, res = null;
  handler = r => { res = r };
  for (let t = 0; t < dur; t += step) {
    if (run !== vRun) return;
    vv.currentTime = t; await new Promise(r => { vv.onseeked = r; setTimeout(r, 800) });
    res = null; await pose.send({ image: vv });
    const lm = res && res.poseLandmarks;
    drawPose(vov, vv, lm, '#c6f432');
    if (lm) {
      const o = tr.feed(t, feats(lm, res.poseWorldLandmarks, ar));
      if (o.rep) lastEnd = t;
    }
    if (tr.ex && lastEnd != null && t - lastEnd > 8) { sets.push({ ex: tr.ex, reps: tr.reps.slice(), series: tr.series.slice(), auto: true }); tr = new Tracker('auto'); lastEnd = null }
    $('vprog').style.width = (t / dur * 100) + '%'; $('vstat').textContent = 'Analisando… ' + Math.round(t / dur * 100) + '%';
  }
  if (tr.reps.length) sets.push({ ex: tr.ex, reps: tr.reps.slice(), series: tr.series.slice(), auto: true });
  $('vprog').style.width = '100%';
  $('vstat').textContent = sets.length ? `Encontrei ${sets.length} ${sets.length > 1 ? 'séries' : 'série'}. Confira o exercício, coloque a carga e adicione ao treino.` : 'Nenhuma repetição encontrada. O corpo inteiro precisa aparecer e você precisa começar parado na posição inicial.';
  for (const s of sets) {
    const card = document.createElement('div'); card.className = 'card stack'; $('vout').appendChild(card);
    setEditor(card, s, { saveLabel: 'Adicionar ao treino de hoje', onSave: x => { addSet(x); card.innerHTML = `<p class="ok" style="margin:0">Adicionada: ${EX[x.ex].name}, ${x.reps.length} reps, ${fmtKg(x.kg)} kg.</p>` } });
  }
});
}
