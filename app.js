'use strict';
{
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const deg = r => r * 180 / Math.PI;
const raf = () => new Promise(r => requestAnimationFrame(r));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtKg = v => (v === '' || v == null || isNaN(+v)) ? '—' : String(+v).replace('.', ',');
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') };
const clock = ms => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/* Regras de separação de séries */
const SET_GAP = 15;   // segundos sem repetição que fecham a série
const LOST_GAP = 4;   // ou: segundos fora do quadro depois da última repetição

/* ---------- armazenamento ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch (_) { return d } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (_) {} },
  del(k) { try { localStorage.removeItem(k) } catch (_) {} }
};
const cfg = Object.assign({ squat: 100, jump: 120, legpress: 90, bench: 90, curl: 60, flexao: 90, 'barra-fixa': 90, voice: true }, store.get('rt_cfg', {}));
const saveCfg = () => store.set('rt_cfg', cfg);
for (const k of ['squat', 'jump', 'legpress', 'bench', 'curl']) {
  const el = $('t_' + k); if (!el) continue; el.value = cfg[k];
  el.addEventListener('change', () => { const v = +el.value; if (v > 0) { cfg[k] = v; saveCfg() } });
}
if ($('voice')) { $('voice').checked = !!cfg.voice; $('voice').addEventListener('change', e => { cfg.voice = e.target.checked; saveCfg() }) }

/* ---------- exercícios ---------- */
// bar: ponto que representa a carga (sh = ombros/barra nas costas, wr = punhos, an = pés na plataforma)
const EX = {
  squat: {
    name: 'Agachamento livre', joint: 'knee', jl: 'Joelho', top: 155, enter: 140, phases: ['↓', '↑'], bar: 'sh',
    start: 'Fique de pé, parado, com o corpo inteiro no quadro',
    ok: (f, auto) => f.legs > .5 && f.knee != null && (!auto || f.torso < 70),
    extra: { lab: 'Tronco', val: r => r.frontal ? null : r.torsoMax, warn: v => v > 55 }
  },
  legpress: {
    name: 'Leg press', joint: 'knee', jl: 'Joelho', top: 150, enter: 135, phases: ['↓', '↑'], bar: 'an',
    start: 'Sentado, pernas estendidas na plataforma',
    ok: f => f.legsHK > .5 && f.knee != null,
    extra: { lab: 'Quadril', val: r => r.hipD * 100, warn: v => v > 12, unit: '%' }
  },
  bench: {
    name: 'Supino', joint: 'elbow', jl: 'Cotovelo', top: 150, enter: 130, phases: ['↓', '↑'], bar: 'wr',
    start: 'Deitado, braços estendidos segurando a barra',
    ok: (f, auto) => f.arms > .5 && f.elbow != null && (!auto || (f.torso > 50 && !f.wrBelow && !f.handsHigh)),
    extra: { lab: 'Dif. E/D', val: r => r.sym, warn: v => v > 15 }
  },
  // flexão: corpo deitado de bruços, mãos no chão ABAIXO dos ombros e pernas estendidas (no supino as mãos ficam acima)
  flexao: {
    name: 'Flexão de braço', joint: 'elbow', jl: 'Cotovelo', top: 145, enter: 125, phases: ['↓', '↑'], bar: 'sh',
    start: 'Em prancha, braços estendidos, de lado para a câmera',
    ok: (f, auto) => f.arms > .5 && f.elbow != null && f.torso > 55 && f.torso < 125 && f.wrBelow && (!auto || f.knee == null || f.knee > 140),
    extra: { lab: 'Dif. E/D', val: r => r.sym, warn: v => v > 15 }
  },
  // barra fixa: pendurado, mãos acima da cabeça; o trabalho é fechar o cotovelo subindo o corpo
  'barra-fixa': {
    name: 'Barra fixa', joint: 'elbow', jl: 'Cotovelo', top: 145, enter: 125, phases: ['↑', '↓'], bar: 'sh',
    start: 'Pendurado na barra, braços estendidos, corpo inteiro no quadro',
    ok: f => f.arms > .5 && f.elbow != null && f.handsHigh && f.torso < 45,
    extra: { lab: 'Subida', val: r => r.rom != null ? r.rom * 100 : null, warn: () => false, unit: ' cm' }
  },
  curl: {
    name: 'Rosca direta', joint: 'elbow', jl: 'Cotovelo', top: 145, enter: 120, phases: ['↑', '↓'], bar: 'wr',
    start: 'De pé, braços estendidos ao lado do corpo',
    ok: (f, auto) => f.arms > .5 && f.elbow != null && !f.handsHigh && (!auto || (f.torso < 40 && (f.knee == null || f.knee > 145))),
    extra: { lab: 'Balanço', val: r => r.torsoMax - r.torsoMin, warn: v => v > 12 }
  }
};
// o salto não tem motor próprio: é o motor do agachamento que percebe os pés saindo do chão
EX.jump = {
  name: 'Agachamento com salto', joint: 'knee', jl: 'Joelho', top: 155, enter: 140, phases: ['↓', '↑'], bar: 'sh',
  start: EX.squat.start, ok: EX.squat.ok,
  extra: { lab: 'Salto', val: r => r.jumpH, warn: () => false, unit: ' cm' }
};
const ENGINES = ['squat', 'legpress', 'bench', 'curl', 'flexao', 'barra-fixa'];
const EX_ORDER = ['squat', 'jump', 'legpress', 'bench', 'curl', 'flexao', 'barra-fixa'];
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
  const mid = (i, j) => ({ x: (lm[i].x + lm[j].x) / 2 * ar, y: (lm[i].y + lm[j].y) / 2 });
  const legV = SIDES.map(s => Math.min(vis(s.hip), vis(s.kn), vis(s.an)));
  const legHK = SIDES.map(s => Math.min(vis(s.hip), vis(s.kn)));   // quadril + joelho (máquinas escondem o tornozelo)
  const armV = SIDES.map(s => Math.min(vis(s.sh), vis(s.el), vis(s.wr)));
  const W = wl || null;
  const joint = (v, ia, ib, ic) => {
    if (!W || v[0] + v[1] < .6) return { a: null, d: null };
    const x = SIDES.map(s => a3(W[s[ia]], W[s[ib]], W[s[ic]]));
    return { a: (x[0] * v[0] + x[1] * v[1]) / (v[0] + v[1]), d: v[0] > .5 && v[1] > .5 ? Math.abs(x[0] - x[1]) : null };
  };
  const kn = joint(legV[0] + legV[1] >= .6 ? legV : legHK.map((v, i) => vis(SIDES[i].an) > .15 ? v : 0), 'hip', 'kn', 'an'), el = joint(armV, 'sh', 'el', 'wr');
  const sh = mid(11, 12), hp = mid(23, 24);
  const tl = Math.hypot(sh.x - hp.x, sh.y - hp.y) || .01;
  const torso = deg(Math.acos(clamp(-(sh.y - hp.y) / tl, -1, 1)));
  const s = legV[0] >= legV[1] ? SIDES[0] : SIDES[1];
  const hip = (P(s.an).y - P(s.hip).y) / tl;
  const frontal = torso < 45 && Math.abs(P(11).x - P(12).x) / Math.max(Math.abs(sh.y - hp.y), .01) > .55;
  // metros por unidade de imagem: tronco no mundo 3D (metros) / tronco na imagem
  let mpu = null;
  if (W) { const ws = { x: (W[11].x + W[12].x) / 2, y: (W[11].y + W[12].y) / 2, z: (W[11].z + W[12].z) / 2 }, wh = { x: (W[23].x + W[24].x) / 2, y: (W[23].y + W[24].y) / 2, z: (W[23].z + W[24].z) / 2 }; mpu = Math.hypot(ws.x - wh.x, ws.y - wh.y, ws.z - wh.z) / tl }
  // é uma pessoa de verdade? pontos centrais bem visíveis e tamanho razoável na imagem
  const core = (vis(11) + vis(12) + vis(23) + vis(24)) / 4;
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (const i of [0, 11, 12, 15, 16, 23, 24, 25, 26, 27, 28]) if (vis(i) > .5) { x0 = Math.min(x0, lm[i].x); x1 = Math.max(x1, lm[i].x); y0 = Math.min(y0, lm[i].y); y1 = Math.max(y1, lm[i].y) }
  const span = Math.max(x1 - x0, y1 - y0, 0);
  const person = core > .7 && Math.max(...legV, ...armV) > .6 && span > .22;
  const sk = legHK[0] >= legHK[1] ? SIDES[0] : SIDES[1];
  return { person, span, legsHK: Math.max(...legHK), knP: P(sk.kn), hipP: P(s.hip), ankP: P(s.an), tl, mpu, knee: kn.a, elbow: el.a, symK: kn.d, symE: el.d,
    legs: Math.max(...legV), arms: Math.max(...armV), torso, hip, frontal,
    bars: { sh, wr: mid(15, 16), an: mid(27, 28) }, ar,
    // mãos acima da cabeça (barra fixa, back lever) ou abaixo dos ombros (flexão)
    handsHigh: vis(15) > .4 && vis(16) > .4 && (lm[15].y + lm[16].y) / 2 < Math.min(lm[0].y, sh.y - .35 * tl),
    wrBelow: Math.max(vis(15), vis(16)) > .4 && (vis(15) >= vis(16) ? lm[15].y : lm[16].y) > sh.y + .25 * tl,
    body: Math.max(...legV) > .5 && Math.max(vis(11), vis(12)) > .5 };
}

/* ---------- motor de repetições ---------- */
class Engine {
  constructor(k, auto) { this.k = k; this.c = EX[k]; this.auto = auto; this.buf = []; this.state = 'idle'; this.okT = null; this.badT = null; this.reps = []; this.cur = null; this.series = []; this.hipReady = null; this.barTop = null; this.pend = null; this.q = []; this.ankBase = null }
  feed(t, f) { this.pendStep(t, f); this._feed(t, f); return this.q.shift() || null }
  flush(t) { this.pendStep(t, null); return this.q.shift() || null }
  flushAll() { if (this.pend) this.finalize(); return this.q.shift() || null }
  // salto: tornozelo E quadril acima da posição de pé, em proporção ao comprimento da perna
  rise(f) {
    if (!f || !f.ankP || this.ankBase == null || this.hipBase == null || !this.legLen) return 0;
    return Math.min((this.ankBase - f.ankP.y) / this.legLen, (this.hipBase - f.hipP.y) / this.legLen);
  }
  // depois de cada agachamento, espera 0,5 s para ver se os pés saíram do chão (salto)
  pendStep(t, f) {
    const p = this.pend; if (!p) return;
    const rs = this.rise(f);
    if (rs > p.rise) p.rise = rs;
    if (rs > .05) { if (p.airS == null) p.airS = t; p.airE = t }
    if (t - p.end >= .5) this.finalize();
  }
  finalize() {
    const p = this.pend; this.pend = null; const rep = p.rep;
    if (this.k === 'squat' && p.rise > .1) {
      rep.ex = 'jump';
      rep.jumpH = p.legM ? p.rise * p.legM * 100 : null;
      rep.air = p.airS != null ? p.airE - p.airS + 1 / 15 : null;
    }
    this.reps.push(rep); this.q.push(rep);
  }
  _feed(t, f) {
    const c = this.c, raw = f[c.joint];
    if (!c.ok(f, this.auto) || raw == null) {
      if (this.badT == null) this.badT = t;
      if (t - this.badT > .6) { this.state = 'idle'; this.cur = null; this.okT = null; this.buf = [] }
      return null;
    }
    this.badT = null;
    this.buf.push(raw); if (this.buf.length > 3) this.buf.shift();
    const a = this.buf.reduce((x, y) => x + y, 0) / this.buf.length;
    this.series.push({ t, a }); if (this.series.length > 6000) this.series.splice(0, 1000);
    const bar = f.bars[c.bar];
    if (this.state === 'idle') {
      if (a > c.top) { if (this.okT == null) this.okT = t; if (t - this.okT >= .3) { this.state = 'ready'; this.hipReady = f.hip; this.barTop = bar; this.aTop = a; this.ankBase = f.ankP.y; this.hipBase = f.hipP.y; this.legLen = Math.abs(f.ankP.y - f.hipP.y) } }
      else this.okT = null;
      return null;
    }
    if (this.state === 'ready') {
      if (a > c.top) {
        this.hipReady = f.hip; this.barTop = bar; this.aTop = a;
        // linha do chão: onde ficam os tornozelos com você parado de pé
        // só atualiza a linha do chão com os pés apoiados (sem estar no ar)
        if (this.ankBase == null) { this.ankBase = f.ankP.y; this.hipBase = f.hipP.y; this.legLen = Math.abs(f.ankP.y - f.hipP.y) }
        else if (this.rise(f) < .03) {
          this.ankBase = Math.max(this.ankBase * .9 + f.ankP.y * .1, f.ankP.y > this.ankBase ? f.ankP.y : -1);
          this.hipBase = this.hipBase * .9 + f.hipP.y * .1; this.legLen = this.legLen * .9 + Math.abs(f.ankP.y - f.hipP.y) * .1;
        }
        return null;
      }
      if (a < c.enter) {
        this.cur = { start: t, min: a, tmin: t, torsoMax: f.torso, torsoMin: f.torso, hipTop: this.hipReady, hipMin: f.hip, sym: null, front: 0, n: 0,
          h0: f.hipP, a0: f.ankP, k0: f.knP, knD: 0, kMin: f.knee ?? 180, kMax: f.knee ?? 0, hipD: 0, ankD: 0, tl: f.tl, hipY0: this.hipBase ?? f.hipP.y, hipYmax: f.hipP.y, path: this.barTop ? [this.barTop, bar] : [bar], barMin: bar, mpu: f.mpu ? [f.mpu] : [], rise: 0, airS: null, airE: null };
        this.state = 'rep';
      }
      return null;
    }
    const r = this.cur;
    if (a < r.min) { r.min = a; r.tmin = t; r.sym = c.joint === 'knee' ? f.symK : f.symE; r.barMin = bar }
    r.torsoMax = Math.max(r.torsoMax, f.torso); r.torsoMin = Math.min(r.torsoMin, f.torso);
    r.hipMin = Math.min(r.hipMin, f.hip); r.hipYmax = Math.max(r.hipYmax, f.hipP.y); r.n++; if (f.frontal) r.front++;
    r.hipD = Math.max(r.hipD, Math.hypot(f.hipP.x - r.h0.x, f.hipP.y - r.h0.y) / r.tl);
    r.ankD = Math.max(r.ankD, Math.hypot(f.ankP.x - r.a0.x, f.ankP.y - r.a0.y) / r.tl);
    r.knD = Math.max(r.knD, Math.hypot(f.knP.x - r.k0.x, f.knP.y - r.k0.y) / r.tl);
    if (f.knee != null) { r.kMin = Math.min(r.kMin, f.knee); r.kMax = Math.max(r.kMax, f.knee) }
    r.path.push(bar); if (f.mpu) r.mpu.push(f.mpu);
    const rs = this.rise(f); if (rs > .05 && a > c.top - 15) { if (rs > r.rise) r.rise = rs; if (r.airS == null) r.airS = t; r.airE = t }
    if (t - r.start > 15) { this.state = 'idle'; this.cur = null; this.okT = null; return null }
    if (a > c.top) {
      this.state = 'ready'; this.cur = null; this.hipReady = f.hip; this.barTop = bar;
      const dur = t - r.start;
      const why = dur < .35 ? 'dur' : (this.aTop || c.top) - r.min < 35 ? 'amp' : this.k === 'squat' && r.hipD < .1 ? 'hipD<.1' : this.k === 'squat' && r.hipD <= r.ankD ? 'hipD<=ankD' : this.k === 'squat' && this.legLen && (r.hipYmax - r.hipY0) / this.legLen < .05 ? 'hipDrop' : this.k === 'legpress' && (Math.max(r.ankD, r.knD) < .1 || Math.max(r.ankD, r.knD) <= r.hipD) ? 'lp' : null;
      if (why && typeof window !== 'undefined' && window.__rt) (window.__rt.rej = window.__rt.rej || []).push({ k: this.k, t: +r.start.toFixed(2), why, min: Math.round(r.min), hipD: +r.hipD.toFixed(3), ankD: +r.ankD.toFixed(3), hipTop: r.hipTop && +r.hipTop.toFixed(3), hipMin: +r.hipMin.toFixed(3) });
      if (dur < .35 || (this.aTop || c.top) - r.min < 35) return null;
      // agachamento: o quadril desce e os pés ficam parados; leg press: os pés se movem e o quadril fica no banco
      // o quadril tem que descer de verdade: pelo menos 5% do comprimento da perna em pé
      if (this.k === 'squat' && (r.hipD < .1 || r.hipD <= r.ankD || (this.legLen && (r.hipYmax - r.hipY0) / this.legLen < .05))) return null;
      // leg press: pés ou joelhos se movem mais que o quadril (o tornozelo pode estar escondido pela máquina)
      const legMove = Math.max(r.ankD, r.knD);
      if (this.k === 'legpress' && (legMove < .1 || legMove <= r.hipD)) return null;
      // supino: a barra (punhos) precisa percorrer um trajeto de verdade, e as pernas ficam paradas
      if (this.k === 'bench') {
        const ys = r.path.map(p => p.y), travel = (Math.max(...ys) - Math.min(...ys)) / r.tl;
        if (travel < .25 || r.kMax - r.kMin > 25) return null;
      }
      if (this.k === 'curl' && r.kMax - r.kMin > 25) return null;
      // flexão e barra: o corpo precisa se mover de verdade (ombros sobem e descem), não só o braço
      if (this.k === 'flexao' || this.k === 'barra-fixa') { const ys = r.path.map(p => p.y), tr = (Math.max(...ys) - Math.min(...ys)) / r.tl; if (window.__rt) (window.__rt.rej = window.__rt.rej || []).push({ k: this.k, t: +r.start.toFixed(2), why: 'travel', tr: +tr.toFixed(3), min: Math.round(r.min) }); if (tr < (this.k === 'flexao' ? .15 : .3)) return null }
      // velocidade média na fase concêntrica (do ponto mais baixo de volta ao topo; na rosca, a ida)
      const m = r.mpu.length ? r.mpu.slice().sort((x, y) => x - y)[r.mpu.length >> 1] : null;
      const disp = Math.hypot(bar.x - r.barMin.x, bar.y - r.barMin.y);
      const conc = this.k === 'curl' || this.k === 'barra-fixa' ? r.tmin - r.start : t - r.tmin;
      const rom = m ? disp * m : null;
      const vel = rom != null && conc > .05 ? rom / conc : null;
      const rep = { min: r.min, p1: r.tmin - r.start, p2: t - r.tmin, hipD: r.hipD, ankD: r.ankD, torsoMax: r.torsoMax, torsoMin: r.torsoMin,
        sym: r.sym, frontal: r.front > r.n / 2, start: r.start, end: t, rom, vel, path: r.path.filter((_, i) => i % 2 === 0).concat([bar]), ex: this.k };
      if (this.pend) this.finalize();
      this.pend = { rep, end: t, rise: r.rise, airS: r.airS, airE: r.airE, legM: m && this.legLen ? m * this.legLen : null };
      if (this.k !== 'squat') this.finalize();
      return null;
    }
    return null;
  }
}
class Tracker {
  constructor(mode) {
    this.mode = mode; this.auto = mode === 'auto' || !EX[mode === 'jump' ? 'squat' : mode]; const fixed = this.auto ? null : mode === 'jump' ? 'squat' : mode;
    this.ex = this.auto ? null : fixed; this.eng = {};
    for (const k of (this.auto ? ENGINES : [fixed])) this.eng[k] = new Engine(k, this.auto);
  }
  flush(t) { for (const k in this.eng) { const r = this.eng[k].flush(t); if (r) return r } return null }
  flushAll() { for (const k in this.eng) { const r = this.eng[k].flushAll(); if (r) return r } return null }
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

/* ---------- sessão contínua: abre e fecha séries sozinha ---------- */
class Session {
  constructor(mode) { this.mode = mode; this.tr = new Tracker(mode); this.sets = []; this.open = null; this.lastSeen = null; this.armed = false; this.presentT = null; this.stillT = null; this.status = 'absent' }
  setMode(m) { this.mode = m; if (!this.open) this.tr = new Tracker(m) }
  feed(t, f, moving = false) {
    let ev = null;
    // só vale uma pessoa de verdade, vista de forma estável por 1,5 s, com a câmera parada há 1,5 s
    if (moving) this.stillT = null; else if (this.stillT == null) this.stillT = t;
    const g = f && f.person && !moving ? f : null;
    // tolera falhas curtas (até 0,4 s) sem reiniciar a confirmação de presença
    if (g) { if (this.presentT == null) this.presentT = t; this.lastG = t } else if (this.lastG == null || t - this.lastG > .4) this.presentT = null;
    const ok = g && t - this.presentT >= .8 && this.stillT != null && t - this.stillT >= 1.5;
    this.status = moving ? 'moving' : !g ? 'absent' : ok ? 'ok' : 'locking';
    // só zera o rastreamento se a pessoa sumir por mais de 1 s (uma falha de um quadro no meio da repetição não pode apagar a repetição)
    if (!ok && !this.open && this.tr.ex == null && (this.lastG == null || t - this.lastG > 1) && !Object.values(this.tr.eng).some(e => e.pend || e.q.length) && Object.values(this.tr.eng).some(e => e.state !== 'idle')) this.tr = new Tracker(this.mode);
    f = ok ? g : null;
    let rep = null;
    if (f) { this.lastSeen = t; const o = this.tr.feed(t, f); this.armed = o.armed; rep = o.rep }
    else { this.armed = false; rep = this.tr.flush(t) }
    if (rep) ev = this.addRep(rep);
    if (this.open) {
      const lost = this.lastSeen != null && t - this.lastSeen > LOST_GAP && t - this.open.end > LOST_GAP;
      if (t - this.open.end > SET_GAP || lost) { this.close(); ev = 'close' }
    }
    return ev;
  }
  // troca de exercício no meio (ex.: agachamento → salto) fecha a série e abre outra emendada, sem descanso
  addRep(rep) {
    let ev = 'rep';
    if (this.open && this.open.ex !== rep.ex) { this.finish(); this.open = { ex: rep.ex, start: rep.start, end: rep.end, reps: [], series: null, auto: this.tr.auto, rest: 0, chained: true }; ev = 'start' }
    if (!this.open) {
      const prev = this.sets[this.sets.length - 1];
      this.open = { ex: rep.ex, start: rep.start, end: rep.end, reps: [], series: null, auto: this.tr.auto, rest: prev ? rep.start - prev.end : null };
      ev = 'start';
    }
    this.open.reps.push(rep); this.open.end = rep.end;
    return ev;
  }
  finish() {
    const s = this.open; if (!s) return;
    s.series = this.tr.series.filter(p => p.t >= s.start - 1.5 && p.t <= s.end + 1);
    this.sets.push(s); this.open = null;
  }
  close() {
    let r; while ((r = this.tr.flushAll())) this.addRep(r);
    this.finish(); this.tr = new Tracker(this.mode);
  }
  restNow(t) { const p = this.sets[this.sets.length - 1]; return !this.open && p ? t - p.end : null }
  all() { return this.open ? [...this.sets, this.open] : this.sets }
}

/* ---------- modelo de pose ---------- */
let pose = null, ready = false, handler = null;
try {
  pose = new Pose({ locateFile: f => f });
  pose.setOptions({ modelComplexity: 1, smoothLandmarks: true, enableSegmentation: true, smoothSegmentation: true, minDetectionConfidence: .5, minTrackingConfidence: .5 });
  pose.onResults(r => handler && handler(r));
  pose.initialize().then(() => { ready = true; $('mstat').textContent = 'câmera pronta' })
    .catch(e => { $('mstat').textContent = 'erro no modelo'; console.error(e) });
} catch (e) { $('mstat').textContent = 'erro no modelo'; console.error(e) }

/* ---------- desenho: esqueleto e trajetória ---------- */
const EDGES = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [11, 13], [13, 15], [12, 14], [14, 16], [27, 31], [28, 32]];
function drawPose(cv, video, lm, color, trail, tag, deco, flip = false) {
  const dpr = devicePixelRatio || 1, W = cv.clientWidth * dpr, H = cv.clientHeight * dpr;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
  const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, H);
  if (!video.videoWidth) return;
  const sc = Math.min(W / video.videoWidth, H / video.videoHeight), w = video.videoWidth * sc, h = video.videoHeight * sc, ox = (W - w) / 2, oy = (H - h) / 2;
  if (trail && trail.length > 1) {
    ctx.lineWidth = 4 * dpr; ctx.strokeStyle = '#ffd23f'; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
    trail.forEach((p, i) => { const x = ox + p.x * w, y = oy + p.y * h; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y) }); ctx.stroke();
  }
  if (tag) {
    // cantoneiras em volta da pessoa travada + etiqueta
    const pad = .06, x0 = ox + (tag.cx - tag.w / 2 - pad * tag.w) * w, x1 = ox + (tag.cx + tag.w / 2 + pad * tag.w) * w, y0 = oy + (tag.cy - tag.h / 2 - .05 * tag.h) * h, y1 = oy + (tag.cy + tag.h / 2 + .03 * tag.h) * h;
    const L = Math.min(x1 - x0, y1 - y0) * .18;
    ctx.strokeStyle = '#c6f432'; ctx.lineWidth = 4 * dpr; ctx.lineCap = 'round'; ctx.beginPath();
    for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) { ctx.moveTo(x, y + sy * L); ctx.lineTo(x, y); ctx.lineTo(x + sx * L, y) }
    ctx.stroke();
    const fs = 13 * dpr; ctx.font = `700 ${fs}px Inter, system-ui, sans-serif`;
    const label = 'VOCÊ', tw = ctx.measureText(label).width + 14 * dpr, ty = Math.max(y0 - fs - 12 * dpr, 2 * dpr);
    ctx.save(); if (getComputedStyle(cv.parentElement).transform.startsWith('matrix(-')) { ctx.translate(x0 + tw / 2, 0); ctx.scale(-1, 1); ctx.translate(-(x0 + tw / 2), 0) }
    ctx.fillStyle = '#c6f432'; ctx.fillRect(x0, ty, tw, fs + 10 * dpr); ctx.fillStyle = '#111'; ctx.fillText(label, x0 + 7 * dpr, ty + fs + 2 * dpr); ctx.restore();
  }
  if (!lm) return;
  const p = i => [ox + lm[i].x * w, oy + lm[i].y * h];
  if (deco) { ctx.lineCap = 'round'; ctx.lineWidth = 5 * dpr; ctx.strokeStyle = '#c6f432cc'; for (const [a, b] of EDGES) { if (lm[a].visibility < .45 || lm[b].visibility < .45) continue; ctx.beginPath(); ctx.moveTo(...p(a)); ctx.lineTo(...p(b)); ctx.stroke() }
    ctx.fillStyle = '#fff'; for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { if (lm[i].visibility < .45) continue; ctx.beginPath(); ctx.arc(...p(i), 4.5 * dpr, 0, 7); ctx.fill() }
    try { deco(ctx, (x, y) => [ox + x * w, oy + y * h], dpr, flip) } catch (e) { console.error(e) }
    return }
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

/* ---------- banco de dados local (JSON no navegador) ---------- */
// Um único documento JSON guardado no navegador. Estrutura pronta para ir para um servidor depois:
// { version, lastUser, users: { [id]: { id, name, created, kg: {exercício: carga}, workouts: [ ... ] } } }
// ?embed=aluno: aberto num iframe pelo app do aluno (aluno/captura.js), com perfil local próprio
const EMBED = new URLSearchParams(location.search).get('embed') === 'aluno';
const DB_KEY = EMBED ? 'rt_db_aluno' : 'rt_db';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
let db = store.get(DB_KEY, null);
if (!db || !db.users) db = { version: 1, lastUser: null, users: {} };
const saveDb = () => store.set(DB_KEY, db);
let me = db.lastUser && db.users[db.lastUser] ? db.users[db.lastUser] : null;
if (EMBED && !me) { me = createUser('Aluno'); me.mods = {}; db.lastUser = me.id; saveDb() }
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// dados da versão anterior (sem perfis) vão para a primeira pessoa criada
function migrateOld(u) {
  const old = [].concat(store.get('rt_today', null) || [], store.get('rt_hist2', []) || []).filter(w => w && w.sets && w.sets.length);
  if (!old.length) return;
  for (const w of old) u.workouts.push({ id: uid(), date: w.date, start: w.sets[0].t || null, end: null, duration: null, source: 'antigo', sets: w.sets.map(x => ({ ex: x.ex, kg: x.kg, reps: x.reps, valid: x.valid, rest: x.rest ?? null })) });
  store.del('rt_today'); store.del('rt_hist2');
}
function createUser(name, role = 'pessoa') {
  name = name.trim().slice(0, 40); if (!name) return null;
  const ex = Object.values(db.users).find(u => u.name.toLowerCase() === name.toLowerCase());
  if (ex) return ex;
  const u = { id: uid(), name, role, created: Date.now(), kg: {}, workouts: [] };
  if (!Object.keys(db.users).length) migrateOld(u);
  db.users[u.id] = u; saveDb(); return u;
}
function login(u) { me = u; db.lastUser = u.id; saveDb(); $('login').hidden = true; renderHome() }
function showLogin() {
  const users = Object.values(db.users).sort((x, y) => x.name.localeCompare(y.name));
  const has = users.length > 0;
  $('loginSel').innerHTML = users.map(u => `<option value="${esc(u.id)}" ${me && me.id === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('') + '<option value="__new">+ Nova pessoa</option>';
  $('loginPick').hidden = !has;
  const syncNew = () => { const n = !has || $('loginSel').value === '__new'; $('loginNew').hidden = !n; if (n) setTimeout(() => $('loginName').focus(), 50) };
  $('loginSel').onchange = syncNew; syncNew();
  $('loginTitle').textContent = has ? 'Quem vai treinar?' : 'Como você se chama?';
  $('login').hidden = false;
}
$('loginForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('loginSel').value;
  if ($('loginPick').hidden || v === '__new') {
    const role = (document.querySelector('input[name=role]:checked') || {}).value || 'pessoa';
    const u = createUser($('loginName').value, role); if (!u) { $('loginName').focus(); return } $('loginName').value = ''; login(u);
  }
  else login(db.users[v]);
});
$('switchUser').addEventListener('click', showLogin);

const lastKg = ex => (me && me.kg[ex] != null) ? me.kg[ex] : '';
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const r2 = v => v == null ? null : Math.round(v * 100) / 100;
function saveWorkout(sets, meta) {
  if (!me) return;
  const keep = sets.filter(x => !x.skip);
  if (!keep.length) return;
  const w = {
    id: uid(), date: new Date(meta.startMs || Date.now()).toLocaleDateString('pt-BR'), start: meta.startMs || null, end: meta.endMs || null,
    duration: meta.duration != null ? Math.round(meta.duration) : null, source: meta.source,
    sets: keep.map(x => x.hold ? ({ ex: x.ex, kg: null, reps: 0, valid: 0, secs: Math.round(x.hold.dur), variant: x.hold.variant, score: x.hold.score, rest: x.rest == null ? null : Math.round(x.rest), chained: false, cam: true, detail: [] }) : ({
      ex: x.ex, kg: x.kg === '' || x.kg == null ? null : +x.kg, reps: x.reps.length, valid: x.reps.filter(r => r.min <= thr(x.ex)).length,
      rest: x.rest == null ? null : Math.round(x.rest), chained: !!x.chained,
      vel: r2(avg(x.reps.map(r => r.vel).filter(v => v != null))),
      jumpH: r2(avg(x.reps.map(r => r.jumpH).filter(v => v != null))),
      score: (() => { const q = x.reps.map(r => r.qa && r.qa.score).filter(v => v != null); return q.length ? Math.round(avg(q)) : null })(),
      detail: x.reps.map(r => ({ angle: Math.round(r.min), down: r2(r.p1), up: r2(r.p2), vel: r2(r.vel), score: r.qa ? r.qa.score : null, cue: r.qa && r.qa.cueSt !== 'ok' ? r.qa.cue : null, extra: (() => { const v = EX[x.ex].extra.val(r); return v == null ? null : Math.round(v) })() }))
    }))
  };
  me.workouts.unshift(w);
  for (const x of w.sets) if (x.kg != null && !x.secs) me.kg[x.ex] = x.kg;
  saveDb();
}
const fmtDur = s => s == null ? '' : s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.round(s % 3600 / 60) + ' min' : Math.max(1, Math.round(s / 60)) + ' min';
const exNm = k => (window.LIB && window.LIB[k] && window.LIB[k].name) || (EX[k] ? EX[k].name : String(k));
function renderHome() {
  if (window.onRtChange) try { window.onRtChange() } catch (e) { console.error(e) }
  if (!me) { $('who').textContent = ''; return }
  $('who').textContent = me.name;
  const W = me.workouts;
  // progresso por exercício
  const prog = {};
  for (const w of W) for (const x of w.sets) {
    const p = prog[x.ex] = prog[x.ex] || { sets: 0, reps: 0, best: 0, last: null, vol: 0, days: new Set() };
    p.sets++; p.reps += +x.reps || 0; p.best = Math.max(p.best, +x.kg || 0); if (p.last == null && x.kg != null) p.last = x.kg; p.vol += (+x.kg || 0) * (+x.valid || 0); p.days.add(w.date);
  }
  const pk = Object.keys(prog).sort((a, b) => prog[b].days.size - prog[a].days.size);
  $('prog').innerHTML = pk.length ? pk.slice(0, 8).map(k => { const p = prog[k]; return `<div class="li flat"><span><b>${esc(exNm(k))}</b><small>${p.days.size} ${p.days.size > 1 ? 'treinos' : 'treino'} · ${p.reps} reps</small></span><span class="v">${p.best ? fmtKg(p.best) + ' kg' : '—'}<small class="mut" style="display:block">recorde</small></span></div>` }).join('') : '<p class="mut" style="margin:0">Seu progresso aparece aqui depois do primeiro treino salvo.</p>';
  const dateLbl = w => { const d = w.start ? new Date(w.start) : null; return d ? d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }) + ' · ' + clock(w.start) : esc(w.date) };
  const srcLbl = w => w.wod ? 'WOD' : w.source === 'vídeo' ? 'vídeo' : w.source === 'manual' ? 'manual' : w.source === 'ao vivo' ? 'câmera' : '';
  $('hist').innerHTML = W.length ? W.slice(0, 40).map(w => {
    const by = {};
    for (const x of w.sets) { const b = by[x.ex] = by[x.ex] || { n: 0, reps: 0, kg: 0, secs: 0 }; b.n++; b.reps += +x.reps || 0; b.kg = Math.max(b.kg, +x.kg || 0); b.secs += +x.secs || 0 }
    const head = `<div class="row sp nowrap" style="margin-bottom:6px"><span><b>${w.name ? esc(w.name) : 'Treino'}</b><span class="sub">${dateLbl(w)}</span></span><span class="pill-tag">${srcLbl(w)}${w.duration != null ? ' · ' + fmtDur(w.duration) : ''}</span></div>`;
    if (w.wod) return `<div class="card">${head}<div class="li flat"><span>${esc(w.wod.moves ? w.wod.moves.split('\n')[0] : 'WOD')}</span><span class="v">${esc(w.wod.score || '')}</span></div></div>`;
    return `<div class="card">${head}${Object.entries(by).map(([k, v]) => `<div class="li flat"><span class="ell">${esc(exNm(k))}</span><span class="v">${v.n}× ${v.secs && !v.reps ? Math.round(v.secs / 60) + ' min' : Math.round(v.reps / v.n)}${v.kg ? ` <small class="mut">· ${fmtKg(v.kg)} kg</small>` : ''}</span></div>`).join('')}</div>`;
  }).join('') : '<div class="empty-state">Nenhum treino salvo ainda.</div>';
}
// exportar / importar o banco como arquivo JSON
$('exportDb').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'rep-tracker-dados-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$('importDb').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (!d || !d.users) throw 0;
    let n = 0;
    for (const u of Object.values(d.users)) {
      const cur = db.users[u.id] || Object.values(db.users).find(x => x.name.toLowerCase() === String(u.name).toLowerCase());
      if (!cur) { db.users[u.id] = { id: u.id, name: String(u.name), created: u.created || Date.now(), kg: u.kg || {}, workouts: u.workouts || [] }; n += (u.workouts || []).length; continue }
      const ids = new Set(cur.workouts.map(w => w.id));
      for (const w of u.workouts || []) if (!ids.has(w.id)) { cur.workouts.push(w); n++ }
      cur.workouts.sort((x, y) => (y.start || 0) - (x.start || 0)); Object.assign(cur.kg, u.kg || {});
    }
    saveDb(); $('dbMsg').textContent = `Importado: ${n} ${n === 1 ? 'treino' : 'treinos'}.`; renderHome();
  } catch (_) { $('dbMsg').textContent = 'Esse arquivo não é um backup do Rep Tracker.' }
});
if (me) renderHome(); else showLogin();

/* ---------- cartão de série (revisão) ---------- */
function chart(series, ex) {
  if (!series || series.length < 2) return '';
  const W = 600, H = 110, t0 = series[0].t, t1 = series[series.length - 1].t, x = t => (t - t0) / ((t1 - t0) || 1) * W, y = a => H - (a - 30) / (185 - 30) * H;
  const d = series.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.a).toFixed(1)).join('');
  return `<div class="fig"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${y(thr(ex))}" y2="${y(thr(ex))}" style="stroke:var(--warn)" stroke-dasharray="6 6" vector-effect="non-scaling-stroke"/><path d="${d}" fill="none" style="stroke:var(--chart)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div>`;
}
function pathSvg(reps) {
  const pts = reps.flatMap(r => r.path || []);
  if (pts.length < 3) return '';
  const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  const span = Math.max(x1 - x0, (y1 - y0) / 1.5, .02), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, S = 100 / (span * 1.3);
  const X = x => 50 + (x - cx) * S, Y = y => 75 + (y - cy) * S;
  const cols = ['#c6f432', '#7fd1ff', '#ffd23f', '#ff8a3d', '#e59bff'];
  return `<div class="path"><svg viewBox="0 0 100 150"><line x1="50" x2="50" y1="0" y2="150" style="stroke:var(--line)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>${reps.map((r, i) => r.path && r.path.length > 1 ? `<polyline fill="none" stroke="${cols[i % cols.length]}" stroke-width="1.6" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity=".9" points="${r.path.map(p => X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}"/>` : '').join('')}</svg></div>`;
}
function holdCard(el, set, idx, timeLabel) {
  const h = set.hold;
  el.innerHTML = `<div class="row sp"><div><div class="mut small">Série ${idx + 1}${timeLabel ? ' · ' + timeLabel : ''}</div>
      <div class="num big">${h.dur.toFixed(1).replace('.', ',')}<span style="font-size:24px;color:var(--ink)"> s</span></div>
      <div class="mut">${Coach.holdName(set.ex)} · ${Coach.holdName(set.ex, h.variant)}</div></div></div>
    <div class="coachrev"></div>
    <div class="row"><button class="btn ghost" data-a="del" style="min-height:40px">${set.skip ? 'Incluir esta série' : 'Descartar esta série'}</button></div>`;
  el.style.opacity = set.skip ? .45 : 1;
  Coach.holdReview(el.querySelector('.coachrev'), set);
  el.querySelector('[data-a=del]').addEventListener('click', () => { set.skip = !set.skip; holdCard(el, set, idx, timeLabel) });
}
function setCard(el, set, idx, timeLabel, act = {}) {
  if (set.hold) return holdCard(el, set, idx, timeLabel);
  if (set.kg == null) set.kg = lastKg(set.ex);
  const draw = () => {
    const c = EX[set.ex], t = thr(set.ex), v = set.reps.filter(r => r.min <= t).length;
    const vels = set.reps.map(r => r.vel).filter(x => x != null), vm = vels.length ? vels.reduce((a, b) => a + b, 0) / vels.length : null;
    // perda de velocidade: média das 2 primeiras repetições contra a média das 2 últimas
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    const loss = vels.length >= 4 ? (1 - avg(vels.slice(-2)) / avg(vels.slice(0, 2))) * 100 : null;
    const jh = set.reps.map(r => r.jumpH).filter(x => x != null), air = set.reps.map(r => r.air).filter(x => x != null);
    const jtxt = set.ex === 'jump' && jh.length ? ' · salto médio ' + avg(jh).toFixed(0) + ' cm' + (air.length ? ' · ' + avg(air).toFixed(2).replace('.', ',') + ' s no ar' : '') : '';
    el.innerHTML = `
      <div class="row sp"><div><div class="mut small">Série ${idx + 1}${timeLabel ? ' · ' + timeLabel : ''}</div>
        <div class="num big">${set.reps.length}<span style="font-size:24px;color:var(--ink)"> reps</span></div>
        <div class="mut">${v} ${v === 1 ? 'válida' : 'válidas'} · ${set.reps.length - v} ${set.reps.length - v === 1 ? 'parcial' : 'parciais'}${vm != null ? ' · ' + vm.toFixed(2).replace('.', ',') + ' m/s' : ''}${loss != null && loss > 0 ? ' · perda ' + loss.toFixed(0) + '%' : ''}${jtxt}</div></div>
        <div class="kg"><button data-k="-" aria-label="Menos 2,5 kg">−</button><input type="number" inputmode="decimal" step="0.5" value="${set.kg === '' ? '' : +set.kg}" placeholder="kg" aria-label="Carga em kg"><button data-k="+" aria-label="Mais 2,5 kg">+</button></div></div>
      <div class="chips">${EX_ORDER.map(k => `<button class="chip ${k === set.ex ? 'on' : ''}" data-ex="${k}">${EX[k].name}</button>`).join('')}</div>
      <div class="coachrev"></div>
      <div class="duo"><div>${chart(set.series, set.ex)}<div class="mut small">${c.jl} ao longo da série · tracejado = amplitude válida</div></div>
        <div>${pathSvg(set.reps)}<div class="mut small" style="text-align:center">trajetória</div></div></div>
      <table><thead><tr><th>Rep</th><th>${c.jl}</th><th>${c.phases[0]} / ${c.phases[1]}</th><th>Vel. m/s</th><th>${c.extra.lab}</th>${act.onSplit ? '<th></th>' : ''}</tr></thead><tbody>
      ${set.reps.map((r, i) => { const ev = c.extra.val(r); return `<tr><td>${i + 1}</td><td class="${r.min <= t ? 'ok' : 'wr'}">${r.min.toFixed(0)}°${r.min <= t ? '' : ' parcial'}</td><td>${r.p1.toFixed(1)} / ${r.p2.toFixed(1)} s</td><td>${r.vel == null ? '—' : r.vel.toFixed(2).replace('.', ',')}</td><td class="${ev != null && c.extra.warn(ev) ? 'wr' : ''}">${ev == null ? '—' : ev.toFixed(0) + (c.extra.unit || '°')}</td>${act.onSplit ? `<td>${i ? `<button class="chip" data-split="${i}" aria-label="Dividir a série antes da repetição ${i + 1}" style="min-height:32px;padding:0 10px">✂</button>` : ''}</td>` : ''}</tr>` }).join('')}
      </tbody></table>
      <div class="row">${act.onMerge ? '<button class="btn" data-a="merge" style="min-height:40px">Juntar com a anterior</button>' : ''}<button class="btn ghost" data-a="del" style="min-height:40px">${set.skip ? 'Incluir esta série' : 'Descartar esta série'}</button></div>
      ${act.onSplit && set.reps.length > 1 ? '<div class="mut small">✂ divide a série antes daquela repetição.</div>' : ''}`;
    el.style.opacity = set.skip ? .45 : 1;
    const cr = el.querySelector('.coachrev'); if (cr && window.Coach) { if (set.reps.some(r => r.qa && r.qa.ex !== set.ex)) cr.innerHTML = '<p class="mut small" style="margin:0">Você trocou o exercício: a análise do coach vale para o exercício detectado.</p>'; else Coach.review(cr, set) }
    const inp = el.querySelector('input');
    inp.addEventListener('input', () => { set.kg = inp.value });
    el.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { inp.value = Math.max(0, (+inp.value || 0) + (b.dataset.k === '+' ? 2.5 : -2.5)); set.kg = inp.value }));
    el.querySelectorAll('[data-ex]').forEach(b => b.addEventListener('click', () => { set.ex = b.dataset.ex; if (set.kg === '' || set.kg == null) set.kg = lastKg(set.ex); draw() }));
    el.querySelector('[data-a=del]').addEventListener('click', () => { set.skip = !set.skip; draw() });
    const mg = el.querySelector('[data-a=merge]'); if (mg) mg.addEventListener('click', () => act.onMerge());
    el.querySelectorAll('[data-split]').forEach(b => b.addEventListener('click', () => act.onSplit(+b.dataset.split)));
  };
  draw();
}
let vRun = 0;
function showReview(sets, { title, video, timeOf, meta = {} }) {
  $('home').hidden = true; $('cam').hidden = true; $('vidv').hidden = false; scrollTo(0, 0);
  $('revTitle').textContent = title; $('vbox').hidden = !video;
  if (window.__rt) window.__rt.last = sets;
  const out = $('vout');
  const merge = i => {
    const p = sets[i - 1], s = sets[i];
    p.reps = p.reps.concat(s.reps); p.series = (p.series || []).concat(s.series || []); p.end = s.end;
    sets.splice(i, 1); render();
  };
  const split = (i, k) => {
    const s = sets[i], cut = s.reps[k].start;
    const ns = { ex: s.ex, start: cut, end: s.end, reps: s.reps.slice(k), series: (s.series || []).filter(p => p.t >= cut - .5), auto: s.auto, rest: 0, chained: true, kg: s.kg };
    s.reps = s.reps.slice(0, k); s.end = s.reps[k - 1].end; s.series = (s.series || []).filter(p => p.t <= s.end + .5);
    sets.splice(i + 1, 0, ns); render();
  };
  const render = () => {
    out.innerHTML = '';
    sets.forEach((s, i) => {
      if (i > 0 && (s.chained || s.rest != null)) { const r = document.createElement('div'); r.className = 'rest'; r.textContent = s.chained ? 'Emendada na anterior, sem descanso' : 'Descanso ' + mmss(s.rest); out.appendChild(r) }
      const card = document.createElement('div'); card.className = 'card stack'; out.appendChild(card);
      setCard(card, s, i, timeOf ? timeOf(s) : '', { onMerge: i > 0 && !s.hold && !sets[i - 1].hold ? () => merge(i) : null, onSplit: k => split(i, k) });
    });
  };
  render();
  $('vstat').textContent = sets.length ? `${sets.length} ${sets.length > 1 ? 'séries' : 'série'}. Confira o exercício e coloque a carga de cada uma.` : 'Nenhuma série encontrada. O corpo inteiro precisa aparecer e cada série começa com você parado na posição inicial.';
  const sv = $('saveAll'); sv.hidden = !sets.length; sv.disabled = false;
  const toDraft = window.camTarget && window.camTarget();
  sv.textContent = toDraft ? 'Adicionar ao treino em andamento' : 'Salvar treino';
  sv.onclick = () => {
    const keep = sets.filter(x => !x.skip);
    if (toDraft && window.onCameraSets && window.onCameraSets(keep, meta)) { sv.textContent = 'Séries adicionadas ✓'; sv.disabled = true; store.del('rt_session'); return }
    saveWorkout(sets, meta);
    store.del('rt_session'); sv.textContent = 'Treino salvo ✓'; sv.disabled = true; renderHome();
    if (window.onWorkoutSaved) try { window.onWorkoutSaved(me.workouts[0]) } catch (_) {}
  };
}
// de volta pra tela inicial; no app do aluno, quem abriu a câmera fecha o iframe
const toHome = () => { if (window.onCameraClosed) return window.onCameraClosed(); $('home').hidden = false; renderHome() };
$('closeVid').addEventListener('click', () => { vRun++; $('vidv').hidden = true; toHome() });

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
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...base, width: { ideal: 1280 }, height: { ideal: 720 } } }) }
  catch (e) { msg('Não consegui abrir a câmera. Confira a permissão da câmera para este site nas configurações do navegador.', 'warn'); return false }
  video.srcObject = stream; try { await video.play() } catch (_) {}
  const tr = stream.getVideoTracks()[0], st = tr.getSettings ? tr.getSettings() : {};
  mirror = (st.facingMode || '') === 'user' || /front|frontal|facetime/i.test(tr.label || '') || (!devId && facing === 'user' && !st.facingMode);
  const caps = tr.getCapabilities ? tr.getCapabilities() : {};
  hwZoom = caps.zoom && caps.zoom.max > 1 ? caps.zoom : null;
  try { devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput') } catch (_) { devices = [] }
  await applyZoom(1); buildZooms(); lockScreen();
  return true;
}
const ultraDev = () => devices.filter(d => !/front|frontal|facetime/i.test(d.label)).find(d => /ultra/i.test(d.label));
async function applyZoom(z) {
  zoom = z; digital = 1;
  const tr = stream && stream.getVideoTracks()[0];
  if (hwZoom && z >= hwZoom.min && z <= hwZoom.max) { try { await tr.applyConstraints({ advanced: [{ zoom: z }] }) } catch (_) { digital = z } }
  else digital = z;
  view.style.transform = `scale(${mirror ? -digital : digital}, ${digital})`;
}
function buildZooms() {
  const z = $('zooms'), u = !mirror && ultraDev(), onUltra = !!(u && devId === u.deviceId);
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
$('flip').addEventListener('click', async () => { facing = mirror ? 'environment' : 'user'; devId = null; locker.reset(); await openCam() });
// tocar em alguém na imagem trava o rastreamento nessa pessoa
$('stage').addEventListener('click', e => {
  if (!camOn || e.target.closest('button,select,.pill')) return;
  const st = $('stage').getBoundingClientRect(), cx = st.width / 2, cy = st.height / 2;
  let x = e.clientX - st.left, y = e.clientY - st.top;
  x = cx + (x - cx) / (mirror ? -digital : digital); y = cy + (y - cy) / digital;   // desfaz o zoom e o espelho da tela
  const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return;
  const sc = Math.min(st.width / vw, st.height / vh), ox = (st.width - vw * sc) / 2, oy = (st.height - vh * sc) / 2;
  const nx = (x - ox) / (vw * sc), ny = (y - oy) / (vh * sc);
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
  locker.reset({ x: nx, y: ny }); msg('Procurando quem você tocou…'); flashT = now() + 1;
});
$('lockPill').addEventListener('click', e => { e.stopPropagation(); locker.reset(); msg('Travamento liberado. Toque em você na tela, ou espere eu te achar.'); flashT = now() + 2 });
/* recorte da imagem que vai para o modelo (zoom digital e/ou área em volta da pessoa travada), em coordenadas 0..1 do quadro inteiro */
const FULL = { x: 0, y: 0, w: 1, h: 1 };
const zoomRect = () => digital <= 1 ? FULL : { x: (1 - 1 / digital) / 2, y: (1 - 1 / digital) / 2, w: 1 / digital, h: 1 / digital };
function cropSrc(src, r, canvas = off, ctx = offCtx) {
  if (r.w >= .999 && r.h >= .999) return src;
  const vw = src.videoWidth, vh = src.videoHeight, cw = r.w * vw, ch = r.h * vh, ow = Math.min(cw, 720), oh = ow * ch / cw;
  if (canvas.width !== Math.round(ow) || canvas.height !== Math.round(oh)) { canvas.width = Math.round(ow); canvas.height = Math.round(oh) }
  ctx.drawImage(src, r.x * vw, r.y * vh, cw, ch, 0, 0, canvas.width, canvas.height);
  return canvas;
}
const unmap = (lm, r) => r === FULL ? lm : lm.map(p => ({ x: r.x + p.x * r.w, y: r.y + p.y * r.h, z: p.z, visibility: p.visibility }));

/* ---------- travamento na pessoa que treina ---------- */
// Assinatura: cores da roupa (tronco e coxas), proporções do corpo em 3D e posição. Com a pessoa travada,
// o modelo só recebe um recorte em volta dela; quem passa ao lado fica fora da imagem analisada.
// Se ela some (descanso), a busca volta para o quadro inteiro e só aceita quem tiver a mesma assinatura.
const sampCv = document.createElement('canvas'), sampCtx = sampCv.getContext('2d', { willReadFrequently: true });
function colors(src, lm) {
  try {
    const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height, W = 48, H = Math.max(16, Math.round(48 * sh / sw));
    sampCv.width = W; sampCv.height = H; sampCtx.drawImage(src, 0, 0, W, H);
    const d = sampCtx.getImageData(0, 0, W, H).data;
    const px = (x, y) => { let r = 0, g = 0, b = 0, n = 0; const X = Math.round(x * W), Y = Math.round(y * H);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const xx = X + i, yy = Y + j; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const k = (yy * W + xx) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; n++ }
      return n ? [r / n, g / n, b / n] : null };
    const lerp = (a, b, t) => ({ x: lm[a].x + (lm[b].x - lm[a].x) * t, y: lm[a].y + (lm[b].y - lm[a].y) * t });
    const mean = arr => { arr = arr.filter(Boolean); if (!arr.length) return null; return [0, 1, 2].map(i => arr.reduce((s, c) => s + c[i], 0) / arr.length) };
    const top = mean([[11, 24, .4], [12, 23, .4], [11, 24, .6], [12, 23, .6]].map(([a, b, t]) => { const p = lerp(a, b, t); return px(p.x, p.y) }));
    const legs = lm[25].visibility > .5 || lm[26].visibility > .5;
    const bot = legs ? mean([[23, 25, .4], [23, 25, .6], [24, 26, .4], [24, 26, .6]].map(([a, b, t]) => { const p = lerp(a, b, t); return px(p.x, p.y) })) : null;
    return { top, bot };
  } catch (_) { return null }
}
function colDist(a, b) {
  if (!a || !b) return .15;
  const dd = (x, y) => x && y ? Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 441 : null;
  const v = [dd(a.top, b.top), dd(a.bot, b.bot)].filter(x => x != null);
  return v.length ? Math.max(...v) : .15;
}
function props(W) {
  if (!W) return null;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), mid = (a, b) => ({ x: (W[a].x + W[b].x) / 2, y: (W[a].y + W[b].y) / 2, z: (W[a].z + W[b].z) / 2 });
  const tor = dist(mid(11, 12), mid(23, 24)) || .01;
  const r = [dist(W[11], W[12]) / tor, (dist(W[23], W[25]) + dist(W[24], W[26])) / 2 / tor, (dist(W[25], W[27]) + dist(W[26], W[28])) / 2 / tor];
  // estimativa 3D degenerada (fora da faixa de um corpo humano) não serve de referência
  return r[0] > .3 && r[0] < 2 && r[1] > .4 && r[1] < 2.5 && r[2] > .4 && r[2] < 2.5 ? r : null;
}
const propDist = (a, b) => a && b ? Math.max(...a.map((v, i) => Math.abs(v - b[i]) / Math.max(b[i], .05))) : 0;
function bbox(lm) {
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0, n = 0;
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) if (lm[i].visibility > .5) { n++; x0 = Math.min(x0, lm[i].x); x1 = Math.max(x1, lm[i].x); y0 = Math.min(y0, lm[i].y); y1 = Math.max(y1, lm[i].y) }
  return n < 4 ? null : { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}
class Locker {
  constructor() { this.reset() }
  reset(pick = null) { this.T = null; this.pick = pick; this.roi = null; this.seen = null; this.cnt = 0; this.other = 0 }
  get locked() { return !!this.T }
  lost(t) { return this.T && t - this.T.okT > 1.2 }
  // área da imagem a analisar
  rect(base, t) {
    let want = null;
    if (this.pick) want = { cx: this.pick.x, cy: this.pick.y, w: .5, h: .9 };
    else if (this.T && !this.lost(t)) { const b = this.T.box; want = { cx: b.cx, cy: b.cy, w: Math.max(b.w * 1.9, .4), h: Math.max(b.h * 1.5, .55) } }
    if (!want) { this.roi = null; return base }
    // histerese: só move o recorte quando a pessoa chega perto da borda
    const r = this.roi, b = this.T && this.T.box;
    const inside = r && b && b.cx - b.w / 2 > r.x + r.w * .08 && b.cx + b.w / 2 < r.x + r.w * .92 && b.cy - b.h / 2 > r.y + r.h * .05 && b.cy + b.h / 2 < r.y + r.h * .95;
    if (!r || !inside || this.pick) {
      const x0 = Math.max(base.x, want.cx - want.w / 2), y0 = Math.max(base.y, want.cy - want.h / 2);
      const x1 = Math.min(base.x + base.w, want.cx + want.w / 2), y1 = Math.min(base.y + base.h, want.cy + want.h / 2);
      if (x1 - x0 < .1 || y1 - y0 < .1) return base;
      this.roi = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      try { pose.reset && pose.reset() } catch (_) {}
    }
    return this.roi;
  }
  // devolve true se o esqueleto encontrado é a pessoa travada
  check(t, lm, wl, src, person) {
    const box = lm && bbox(lm);
    if (!box || !person) { if (!this.T) this.seen = null; return false }
    if (!this.T) {
      if (this.pick && Math.hypot(box.cx - this.pick.x, box.cy - this.pick.y) > Math.max(box.w, box.h) * .9) return false;
      if (this.seen == null) this.seen = t;
      if (t - this.seen < .5 && !this.pick) return true;
      this.T = { box, sig: colors(src, lm), prop: props(wl), okT: t }; this.pick = null;
      return true;
    }
    const T = this.T, lost = this.lost(t);
    const dc = Math.hypot(box.cx - T.box.cx, box.cy - T.box.cy) / Math.max(T.box.w, T.box.h, .1);
    const col = (++this.cnt % 3 === 0 || lost) ? colors(src, lm) : null;
    const cd = col ? colDist(col, T.sig) : (T.cd ?? 0), pd = propDist(props(wl), T.prop);
    // mesma posição e mesma roupa = mesma pessoa, mesmo que a proporção 3D oscile (acontece em posições como a barra fixa)
    const ok = lost ? (cd < .2 && (pd < .35 || (cd < .1 && dc < .3))) : (dc < .7 && cd < .3 && (pd < .5 || (dc < .3 && cd < .15)));
    this.dbg = { dc: +dc.toFixed(2), cd: +cd.toFixed(2), pd: +pd.toFixed(2), lost };
    if (ok) {
      T.okT = t; T.cd = cd; this.other = 0;
      T.box = { cx: T.box.cx * .5 + box.cx * .5, cy: T.box.cy * .5 + box.cy * .5, w: T.box.w * .7 + box.w * .3, h: T.box.h * .7 + box.h * .3 };
      if (col && cd < .12 && T.sig && col.top) T.sig = { top: T.sig.top.map((v, i) => v * .9 + col.top[i] * .1), bot: T.sig.bot && col.bot ? T.sig.bot.map((v, i) => v * .9 + col.bot[i] * .1) : (T.sig.bot || col.bot) };
      if (!T.prop) T.prop = props(wl);
    } else this.other = t;
    return ok;
  }
}
const locker = new Locker();
let lastRect = FULL;
function frameSrc() { lastRect = locker.rect(zoomRect(), now()); return cropSrc(video, lastRect) }

/* ---------- detector de câmera se mexendo ---------- */
// compara miniaturas 32x24 de quadros seguidos: se quase a imagem toda muda, é o celular que está se mexendo, não a pessoa
function MotionMeter() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 24;
  const x = c.getContext('2d', { willReadFrequently: true }); let prev = null, ema = 0;
  return src => {
    try {
      x.drawImage(src, 0, 0, 32, 24); const d = x.getImageData(0, 0, 32, 24).data, L = new Float32Array(768); let ch = 0;
      for (let i = 0; i < 768; i++) { L[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11; if (prev && Math.abs(L[i] - prev[i]) > 22) ch++ }
      const fr = prev ? ch / 768 : 0; prev = L; ema = ema * .6 + fr * .4; return ema > .3;
    } catch (_) { return false }
  };
}
const camMotion = MotionMeter();
let camMoving = false;

/* ---------- monitoramento ao vivo ---------- */
let holds = null, holdSay = 0;
// posições seguradas (back lever, parada de mão): viram uma "série" de tempo, sem repetições
function holdSet(S, h) {
  const prev = S.sets[S.sets.length - 1], start = h.end - h.dur;
  const set = { ex: h.kind, start, end: h.end, reps: [], series: [], auto: true, hold: h, rest: prev ? start - prev.end : null };
  S.sets.push(set); return set;
}
const HOLD_KINDS = ['backlever', 'parada-mao'];
const holdOn = (m, k) => m === 'auto' || m === k;
const newHolds = () => window.Coach ? Object.fromEntries(HOLD_KINDS.map(k => [k, new Coach.Hold(k)])) : null;
const activeHold = H => H ? Object.values(H).find(h => h.active) || null : null;
// alimenta os detectores de posição; devolve o evento de fim, se houver
function feedHolds(H, mode, t, snap) {
  if (!H) return [];
  const out = [];
  for (const k of HOLD_KINDS) { if (!holdOn(mode, k)) continue; const h = H[k], e = h.feed(t, snap ? snap[Coach.HOLDS[k].key] : null, snap ? snap.head : null); if (e) out.push({ ...e, h, kind: k }) }
  return out;
}
const holdLabel = h => Coach.holdName(h.kind) + ' · ' + Coach.holdName(h.kind, h.variant);
let sess = null, trail = [], flashT = 0, sessStart = 0, coach = null, coachOpen = cfg.coachPanel !== false, lastSaid = { cue: null, n: 0 };
// costas: contorno pela máscara de silhueta, nos pontos do recorte que foi para o modelo, depois levado ao quadro inteiro
function backOf(r, rect) { try { const b = window.Coach && Coach.back(r.poseLandmarks, r.segmentationMask); if (b) b.pts = unmap(b.pts, rect); return b } catch (_) { return null } }
// avalia repetições que entraram sem passar pelo coach (as que fecham junto com a série) e guarda o traçado de cada série
function coachFill(C, sets) {
  if (!C) return;
  for (const s of sets) { C.setStart = s.start; for (const r of s.reps) if (!r.qa) C.rep(r, thr(r.ex)); if (!s.trace) s.trace = C.trace(s.start - 1, s.end + 1) }
}
function coachRep(C, s, ev) {
  if (!C || !s) return null;
  if (ev === 'start') C.newSet(s.start);
  const r = s.reps[s.reps.length - 1]; return r.qa || C.rep(r, thr(r.ex));
}
const now = () => Date.now() / 1000;
function msg(t, cls = '') { const m = $('msg'); m.textContent = t; m.className = cls }
function hud(big, small) { $('cnt').textContent = big; $('hudlab').textContent = small }
async function camLoop() {
  while (camOn) {
    if (ready && video.readyState >= 2 && video.videoWidth) { try { camMoving = camMotion(video); const src = frameSrc(); await pose.send({ image: src }) } catch (e) { console.error(e); await sleep(200) } }
    else { if (sess) liveTick(null); await sleep(100) }
    await raf();
  }
}
function liveResults(r) {
  if (!camOn || !sess) return;
  const lm = r.poseLandmarks ? unmap(r.poseLandmarks, lastRect) : null;
  let f = lm ? feats(lm, r.poseWorldLandmarks, video.videoWidth / video.videoHeight) : null;
  if (f && !camMoving && !locker.check(now(), lm, r.poseWorldLandmarks, video, f.person)) f = { ...f, person: false, other: f.person };
  if (coach) {
    const mine = f && f.person && !camMoving, ah = activeHold(holds), ex = ah ? ah.kind : sess.open ? sess.open.ex : sess.tr.ex;
    coach.frame(now(), mine ? f : null, lm, r.poseWorldLandmarks, ex, mine ? backOf(r, lastRect) : null, thr(ex || 'squat'));
    for (const he of feedHolds(holds, sess.mode, now(), mine ? coach.snap : null)) {
      if (he.ev === 'start') { holdSay = 0; say(Coach.holdName(he.kind) + '. ' + Coach.holdName(he.kind, he.h.variant)) }
      if (he.ev === 'tick') { const k = Math.floor(he.h.secs / 5); if (k > holdSay) { holdSay = k; say(String(k * 5)) } }
      if (he.ev === 'end') { const st = holdSet(sess, he.hold); say(Coach.holdName(he.kind, st.hold.variant) + ', ' + Math.round(st.hold.dur) + ' segundos'); msg(Coach.holdName(he.kind, st.hold.variant) + ': ' + st.hold.dur.toFixed(1).replace('.', ',') + ' s · nota ' + (st.hold.score ?? '—'), 'go'); flashT = now() + 2.5; $('wkCount').textContent = sess.sets.length; store.set('rt_session', { start: sessStart, sets: sess.sets.map(x => ({ ...x, trace: undefined })) }) }
    }
  }
  liveTick(f, lm);
}
function liveTick(f, lm) {
  const t = now(), ev = sess.feed(t, f, camMoving), s = sess.open;
  const qa = ev === 'start' || ev === 'rep' ? coachRep(coach, s, ev) : null;
  // dica falada só quando a repetição teve um erro sério, e sem repetir a mesma dica toda hora
  const tip = qa && qa.say && (qa.say !== lastSaid.cue || s.reps.length - lastSaid.n >= 3) ? qa.say : null;
  if (tip) lastSaid = { cue: tip, n: s.reps.length };
  if (ev === 'start') { say(EX[s.ex].name + '. 1' + (tip ? '. ' + tip : '')); }
  else if (ev === 'rep') say(String(s.reps.length) + (tip ? '. ' + tip : ''));
  if (ev === 'start' || ev === 'rep') {
    const n = s.reps.length, ok = s.reps[n - 1].min <= thr(s.ex);
    msg(ok ? 'Repetição ' + n : 'Repetição ' + n + ' parcial: faltou amplitude', ok ? 'go' : 'warn'); flashT = t + 1.4;
  }
  if (ev === 'close') {
    const c = sess.sets[sess.sets.length - 1];
    say('Série encerrada. ' + c.reps.length + ' repetições');
    coachFill(coach, [c]);
    store.set('rt_session', { start: sessStart, sets: sess.sets.map(x => ({ ...x, trace: undefined })) }); $('wkCount').textContent = sess.sets.length; trail = [];
  }
  // trajetória ao vivo da carga (últimos 3 s)
  const ex = s ? s.ex : sess.tr.ex;
  if (f && f.person && ex && sess.status === 'ok') { const b = f.bars[EX[ex].bar]; trail.push({ x: b.x / f.ar, y: b.y, t }) }
  trail = trail.filter(p => t - p.t < 3);
  // painel
  const ahold = activeHold(holds);
  if (ahold) { hud(Math.floor(ahold.secs) + 's', holdLabel(ahold)); if (t > flashT) { msg('Segurando', 'go'); flashT = t + .3 } }
  else if (s) hud(s.reps.length, EX[s.ex].name + ' · série ' + (sess.sets.length + 1));
  else { const rest = sess.restNow(t); if (rest != null) hud(mmss(rest), 'descanso · ' + sess.sets.length + (sess.sets.length > 1 ? ' séries feitas' : ' série feita')); else hud('', '') }
  if (t > flashT) {
    if (!ready) msg('Carregando o modelo de pose…');
    else if (sess.status === 'moving') msg('Câmera se mexendo. Começo a contar quando ela ficar parada.', 'warn');
    else if (sess.status === 'absent' && f && f.other && locker.locked) msg('Tem outra pessoa no quadro. Ignorando e procurando você…', 'warn');
    else if (sess.status === 'absent') msg(s ? 'Te perdi de vista. Volte para o quadro.' : locker.pick ? 'Procurando quem você tocou…' : 'Procurando você… Deixe o corpo inteiro aparecer.', 'warn');
    else if (sess.status === 'locking') msg('Te achei. Só um instante…');
    else if (s) msg('Contando', 'go');
    else if (sess.armed) msg('Pronto. Pode começar.', 'go');
    else msg(sess.mode === 'backlever' ? 'Câmera de lado, com você e a barra no quadro. Entre no back lever.' : sess.mode === 'parada-mao' ? 'Câmera de lado, corpo inteiro no quadro (com espaço acima). Suba na parada de mão.' : EX[sess.mode] ? EX[sess.mode].start : 'Te vejo. Fique na posição inicial do exercício e comece.');
  }
  if (lm !== undefined) {
    const mine = f && f.person && !camMoving, cs = coach && mine && coach.snap && t - coach.snap.t < .4 ? coach.snap : null;
    drawPose(ov, video, mine ? lm : null, s || sess.armed ? '#c6f432' : '#ffffff', cs ? null : trail, mine && locker.locked ? bbox(lm) : null, cs ? (ctx, P, dpr, fl) => Coach.draw(ctx, P, dpr, cs, fl) : null, mirror);
  }
  if (coach) Coach.panel($('coachPanel'), coach.snap && t - coach.snap.t < 1 ? coach.snap : null, s || (sess.restNow(t) != null && sess.restNow(t) < 60 ? sess.sets[sess.sets.length - 1] : null), coachOpen, sess.mode === 'auto', false, (() => { const a = activeHold(holds); if (a) return a; const L = sess.sets[sess.sets.length - 1]; return L && L.hold && holds && sess.restNow(t) < 60 ? holds[L.ex] : null })());
  $('lockPill').hidden = !locker.locked;
}
$('startBtn').addEventListener('click', async () => {
  if (!me) { showLogin(); return }
  say(' ');
  $('home').hidden = true; $('cam').hidden = false; camOn = true; handler = liveResults;
  locker.reset(); sess = new Session($('exSel').value); sessStart = Date.now(); trail = []; coach = window.Coach ? new Coach.Live() : null; holds = newHolds(); lastSaid = { cue: null, n: 0 }; if (window.__rt) window.__rt.coach = coach;
  $('coachPanel').innerHTML = ''; $('stage').classList.toggle('coach-open', coachOpen); $('wkCount').textContent = '0'; hud('', '');
  msg('Abrindo a câmera…');
  if (await openCam()) camLoop();
});
$('exSel').addEventListener('change', () => { if (sess) sess.setMode($('exSel').value) });
$('coachBtn').addEventListener('click', () => { coachOpen = !coachOpen; cfg.coachPanel = coachOpen; saveCfg(); $('stage').classList.toggle('coach-open', coachOpen); $('coachBtn').classList.toggle('on', coachOpen) });
$('coachBtn').classList.toggle('on', coachOpen);
function endLive() {
  camOn = false; stopStream(); try { wake && wake.release() } catch (_) {} wake = null; closeSheet();
  if (!sess) { $('cam').hidden = true; toHome(); return }
  for (const h of Object.values(holds || {})) if (h.active) { const r = h.result(); if (r && r.dur >= 1) holdSet(sess, r) }
  sess.close(); sess.sets.sort((a, b) => a.start - b.start);
  const sets = sess.sets.slice(); sess = null; coachFill(coach, sets);
  if (!sets.length) { $('cam').hidden = true; toHome(); return }
  store.set('rt_session', { start: sessStart, sets: sets.map(x => ({ ...x, trace: undefined })) });
  const endMs = Date.now();
  showReview(sets, { title: 'Resumo do treino', timeOf: s => 'às ' + clock(s.start * 1000), meta: { startMs: sessStart, endMs, duration: (endMs - sessStart) / 1000, source: 'ao vivo' } });
}
$('goBtn').addEventListener('click', endLive);
$('closeCam').addEventListener('click', endLive);
$('wkBtn').addEventListener('click', () => {
  const sets = sess ? sess.all() : [];
  const el = openSheet(`<div class="row sp"><h2 style="font-size:26px">Até agora</h2><span class="mut">${sets.length} ${sets.length === 1 ? 'série' : 'séries'}</span></div>
    <div class="wk">${sets.length ? sets.map((s, i) => `${s.rest != null && i ? `<div class="rest">Descanso ${mmss(s.rest)}</div>` : ''}<div class="set-line"><span><b>${s.hold ? Coach.holdName(s.ex) : EX[s.ex].name}</b> · série ${i + 1}</span><span>${s.hold ? Coach.holdName(s.ex, s.hold.variant) + ' · ' + s.hold.dur.toFixed(1).replace('.', ',') + ' s' : `${s.reps.length} reps <span class="mut">(${s.reps.filter(r => r.min <= thr(s.ex)).length} válidas)</span>`}</span></div>`).join('') : '<p class="mut">Nenhuma série ainda. Comece o exercício que o app detecta sozinho.</p>'}</div>
    <p class="mut small" style="margin:0">A série fecha sozinha depois de ${SET_GAP} s sem repetição ou quando você sai do quadro. A carga você coloca no resumo, no fim.</p>
    <button class="btn pri full" id="shClose">Voltar</button>`);
  el.querySelector('#shClose').addEventListener('click', closeSheet);
});
function openSheet(html) { $('sheetIn').innerHTML = html; $('sheet').hidden = false; return $('sheetIn') }
function closeSheet() { $('sheet').hidden = true; $('sheetIn').innerHTML = '' }
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet() });

/* ---------- análise de vídeo gravado (mesmo motor) ---------- */
const vv = $('vvideo'), vov = $('vov');
$('file').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  const run = ++vRun;
  $('home').hidden = true; $('vidv').hidden = false; $('vbox').hidden = false; $('revTitle').textContent = 'Analisando o vídeo'; $('vCoachPanel').innerHTML = ''; $('vout').innerHTML = ''; $('saveAll').hidden = true; $('vprog').style.width = '0';
  if (!ready) { $('vstat').textContent = 'Carregando o modelo…'; while (!ready) { await sleep(300); if (run !== vRun) return } }
  vv.src = URL.createObjectURL(file);
  await new Promise(r => { vv.onloadedmetadata = r; vv.onerror = r });
  if (!vv.duration) { $('vstat').textContent = 'Não consegui abrir esse vídeo.'; return }
  try { await vv.play(); vv.pause() } catch (_) {}
  const ar = vv.videoWidth / vv.videoHeight, dur = vv.duration, step = 1 / 12, S = new Session('auto'), vMotion = MotionMeter(), vLock = new Locker(), vC = window.Coach ? new Coach.Live() : null, vH = newHolds();
  if (window.__rt) window.__rt.coach = vC;
  if (window.__rt) window.__rt.trace = [];
  const vOff = document.createElement('canvas'), vOffCtx = vOff.getContext('2d');
  try { pose.reset && pose.reset() } catch (_) {}
  let res = null, vtrail = [];
  handler = r => { res = r };
  for (let t = 0; t < dur; t += step) {
    if (run !== vRun) return;
    vv.currentTime = t; await new Promise(r => { vv.onseeked = r; setTimeout(r, 800) });
    const mv = vMotion(vv), vr = vLock.rect(FULL, t); res = null; await pose.send({ image: cropSrc(vv, vr, vOff, vOffCtx) });
    const lm = res && res.poseLandmarks ? unmap(res.poseLandmarks, vr) : null;
    let f = lm ? feats(lm, res.poseWorldLandmarks, ar) : null;
    if (f && !mv && !vLock.check(t, lm, res.poseWorldLandmarks, vv, f.person)) f = { ...f, person: false };
    const vex = S.open ? S.open.ex : S.tr.ex, vmine = f && f.person && !mv;
    if (vC) {
      const vah = activeHold(vH);
      vC.frame(t, vmine ? f : null, lm, res && res.poseWorldLandmarks, vah ? vah.kind : vex, vmine ? backOf(res, vr) : null, thr(vex || 'squat'));
      for (const he of feedHolds(vH, 'auto', t, vmine ? vC.snap : null)) if (he.ev === 'end') holdSet(S, he.hold);
    }
    const vev = S.feed(t, f, mv);
    if (vev === 'start' || vev === 'rep') coachRep(vC, S.open, vev); else if (vev === 'close') coachFill(vC, [S.sets[S.sets.length - 1]]);
    if (window.__rt) { const e = S.tr.eng.squat; (window.__rt.trace = window.__rt.trace || []).push({ t: +t.toFixed(2), mv, det: !!lm, person: !!(f && f.person), raw: lm ? feats(lm, res.poseWorldLandmarks, ar).person : null, knee: f && f.knee != null ? Math.round(f.knee) : null, torso: f ? Math.round(f.torso) : null, st: S.status, lock: vLock.locked, eng: e ? e.state : '-', el: f && f.elbow != null ? Math.round(f.elbow) : null, hh: f ? f.handsHigh : null, wb: f ? f.wrBelow : null, arms: f ? +f.arms.toFixed(2) : null, st2: Object.fromEntries(Object.entries(S.tr.eng).map(([k, x]) => [k, x.state])), lk: vLock.dbg }) }
    const ex = S.open ? S.open.ex : S.tr.ex;
    if (f && f.person && ex && S.status === 'ok') { const b = f.bars[EX[ex].bar]; vtrail.push({ x: b.x / ar, y: b.y, t }) }
    vtrail = vtrail.filter(p => t - p.t < 3);
    const vcs = vC && vmine && vC.snap && vC.snap.t === t ? vC.snap : null;
    if (vC) Coach.panel($('vCoachPanel'), vC.snap && t - vC.snap.t < 1 ? vC.snap : null, S.open || S.sets[S.sets.length - 1] || null, true, true, true, vH ? activeHold(vH) || Object.values(vH).filter(h => h.last).sort((a, b) => b.last.end - a.last.end)[0] || null : null);
    drawPose(vov, vv, vmine ? lm : null, '#c6f432', vcs ? null : vtrail, f && f.person && vLock.locked ? bbox(lm) : null, vcs ? (ctx, P, dpr, fl) => Coach.draw(ctx, P, dpr, vcs, fl) : null);
    $('vprog').style.width = (t / dur * 100) + '%';
    $('vstat').textContent = `Analisando… ${Math.round(t / dur * 100)}% · ${S.all().length} ${S.all().length === 1 ? 'série' : 'séries'} até agora`;
  }
  for (const h of Object.values(vH || {})) if (h.active) { const r = h.result(); if (r && r.dur >= 1) holdSet(S, r) }
  S.close(); S.sets.sort((a, b) => a.start - b.start); $('vprog').style.width = '100%'; $('vCoachPanel').innerHTML = '';
  const vs = S.sets; coachFill(vC, vs);
  showReview(vs, { title: 'Resumo do vídeo', video: true, timeOf: s => 'aos ' + mmss(s.start) + ' do vídeo',
    meta: { startMs: file.lastModified ? file.lastModified - dur * 1000 : Date.now(), endMs: file.lastModified || Date.now(), duration: vs.length ? vs[vs.length - 1].end - vs[0].start : 0, source: 'vídeo' } });
});
if (/[?&]debug/.test(location.search)) window.__rt = { showReview, Locker };
// interface para o resto do app (shell.js)
window.RT = {
  get db() { return db }, get me() { return me }, saveDb, cfg, saveCfg, EX, thr, uid, esc, fmtKg, fmtDur, clock, showLogin, renderHome,
  startCamera(mode = 'auto') { if (!me) { showLogin(); return } const sel = $('exSel'); sel.value = [...sel.options].some(o => o.value === mode) ? mode : 'auto'; $('startBtn').click() },
  get modelReady() { return ready }
};
}
