'use strict';
/* Coach: análise da execução, como um personal olhando.
   - por quadro: ângulos, tronco em 3D, braço, ombro, linha da carga, velocidade, fase da repetição
   - costas: contorno tirado da máscara de silhueta do MediaPipe (só com a câmera de lado)
   - por repetição: tempos, pausa, velocidade de pico, percurso, checagens, nota de 0 a 100 e uma dica
   - desenho sobre o vídeo, painel ao vivo e análise no resumo da série
   Não depende de nada do app.js além dos dados que ele passa (feats, landmarks, rep). */
window.Coach = (() => {
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const deg = r => r * 180 / Math.PI;
const num = (v, d = 0) => v == null || !isFinite(v) ? '—' : (+v).toFixed(d).replace('.', ',').replace(/^-0(,0*)?$/, '0$1');
const sgn = (v, d = 0) => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + num(v, d);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1] };
const COL = { ok: '#c6f432', warn: '#ffb020', bad: '#ff4d6d', info: '#7fd1ff', up: '#38d6ff', down: '#ff5c8a' };

/* ---------- costas: contorno pela máscara de silhueta ---------- */
const mc = document.createElement('canvas'), mx = mc.getContext('2d', { willReadFrequently: true });
// lm: pontos normalizados da MESMA imagem que gerou a máscara. Devolve pontos normalizados e a "dobra" da coluna em graus
// (positivo = costas arredondando para fora, negativo = arqueando).
function back(lm, mask) {
  if (!lm || !mask || !mask.width) return null;
  const vis = i => lm[i].visibility ?? 0;
  const side = vis(11) + vis(23) >= vis(12) + vis(24) ? { sh: 11, hip: 23, kn: 25, he: 29, to: 31 } : { sh: 12, hip: 24, kn: 26, he: 30, to: 32 };
  if (vis(side.sh) < .5 || vis(side.hip) < .5) return null;
  const W = 192, H = Math.max(8, Math.round(W * mask.height / mask.width));
  // só de lado: ombros e quadris quase sobrepostos na imagem
  const tl = Math.hypot((lm[11].x + lm[12].x - lm[23].x - lm[24].x) / 2 * W, (lm[11].y + lm[12].y - lm[23].y - lm[24].y) / 2 * H) || 1;
  if (Math.hypot((lm[11].x - lm[12].x) * W, (lm[11].y - lm[12].y) * H) / tl > .4 || Math.hypot((lm[23].x - lm[24].x) * W, (lm[23].y - lm[24].y) * H) / tl > .4) return null;
  if (mc.width !== W || mc.height !== H) { mc.width = W; mc.height = H }
  mx.clearRect(0, 0, W, H); mx.drawImage(mask, 0, 0, W, H);
  const d = mx.getImageData(0, 0, W, H).data;
  const inside = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return false; const i = (y * W + x) * 4; return Math.max(d[i], d[i + 3]) > 127 };
  const P = i => ({ x: lm[i].x * W, y: lm[i].y * H });
  const S = P(side.sh), Hp = P(side.hip), L = Math.hypot(Hp.x - S.x, Hp.y - S.y); if (L < 10) return null;
  const u = { x: (Hp.x - S.x) / L, y: (Hp.y - S.y) / L }, n = { x: -u.y, y: u.x };
  // lado da barriga: para onde apontam os joelhos e os pés
  const K = P(side.kn), he = P(side.he), to = P(side.to), F = { x: K.x + (to.x - he.x) * 1.5, y: K.y + (to.y - he.y) * 1.5 };
  const s = Math.sign((F.x - Hp.x) * n.x + (F.y - Hp.y) * n.y) || 1, b = { x: -s * n.x, y: -s * n.y };
  const pts = [];
  for (let k = 0; k <= 12; k++) {
    const t = .08 + k / 12 * .84, B = { x: S.x + u.x * L * t, y: S.y + u.y * L * t };
    if (!inside(B.x, B.y)) continue;
    let r = 0; while (r < L * .7 && inside(B.x + b.x * r, B.y + b.y * r)) r += .5;
    if (r >= L * .7) continue;
    pts.push({ x: B.x + b.x * r, y: B.y + b.y * r });
  }
  if (pts.length < 9) return null;
  // suaviza (mediana de 3) para tirar dentes da máscara
  const sm = pts.map((p, i) => i && i < pts.length - 1 ? { x: median([pts[i - 1].x, p.x, pts[i + 1].x]), y: median([pts[i - 1].y, p.y, pts[i + 1].y]) } : p);
  const A = sm[0], Z = sm[sm.length - 1], i1 = Math.round(sm.length * .4), i2 = Math.round(sm.length * .6);
  const v1 = { x: sm[i1].x - A.x, y: sm[i1].y - A.y }, v2 = { x: Z.x - sm[i2].x, y: Z.y - sm[i2].y };
  const ang = Math.abs(deg(Math.atan2(v1.x * v2.y - v1.y * v2.x, v1.x * v2.x + v1.y * v2.y)));
  // para que lado o meio do contorno sai da corda: para fora (costas) = arredondando
  const cx = Z.x - A.x, cy = Z.y - A.y, cl = Math.hypot(cx, cy) || 1; let nb = { x: -cy / cl, y: cx / cl }; if (nb.x * b.x + nb.y * b.y < 0) nb = { x: -nb.x, y: -nb.y };
  let dev = 0; for (const p of sm) { const dv = (p.x - A.x) * nb.x + (p.y - A.y) * nb.y; if (Math.abs(dv) > Math.abs(dev)) dev = dv }
  return { pts: sm.map(p => ({ x: p.x / W, y: p.y / H })), bend: Math.sign(dev || 1) * ang, dev: dev / L };
}

/* ---------- o que olhar em cada exercício ---------- */
const PH = {
  flexao: ['Em cima', 'Descida', 'Embaixo', 'Sobe'], 'barra-fixa': ['Pendurado', 'Puxa', 'Topo', 'Desce'],
  squat: ['Em pé', 'Descida', 'Fundo', 'Subida'], jump: ['Em pé', 'Descida', 'Fundo', 'Salto'],
  legpress: ['Estendido', 'Descida', 'Fundo', 'Empurra'], bench: ['Estendido', 'Descida', 'Peito', 'Empurra'],
  curl: ['Embaixo', 'Sobe', 'Contração', 'Desce']
};
const concIsClose = ex => ex === 'curl' || ex === 'barra-fixa';
const ELBOW_EX = ['bench', 'curl', 'flexao', 'barra-fixa'];
const a3 = (a, b, c) => { const u = [a.x - b.x, a.y - b.y, a.z - b.z], v = [c.x - b.x, c.y - b.y, c.z - b.z], d = Math.hypot(...u) * Math.hypot(...v); return d ? deg(Math.acos(clamp((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / d, -1, 1))) : null };

/* ---------- cabeça: posição em relação ao tronco ---------- */
// Em 3D: quanto a orelha está à frente da linha do tronco, na direção para onde o rosto aponta.
// Positivo = cabeça projetada para a frente (sobrecarrega a cervical); negativo = pescoço estendido (olhando para cima/trás).
// Como é medido em relação ao próprio tronco, vale em pé, deitado, na horizontal ou de cabeça para baixo.
function head(lm, wl) {
  const vis = i => lm[i].visibility ?? 0;
  const E = [7, 8].filter(i => vis(i) > .35); if (!E.length || vis(0) < .35) return null;
  const mid = ids => { const n = ids.length; return { x: ids.reduce((a, i) => a + wl[i].x, 0) / n, y: ids.reduce((a, i) => a + wl[i].y, 0) / n, z: ids.reduce((a, i) => a + wl[i].z, 0) / n } };
  const sh = mid([11, 12]), hp = mid([23, 24]), ear = mid(E), nose = wl[0];
  const T = { x: sh.x - hp.x, y: sh.y - hp.y, z: sh.z - hp.z }, tl = Math.hypot(T.x, T.y, T.z); if (tl < .05) return null;
  const Tn = { x: T.x / tl, y: T.y / tl, z: T.z / tl };
  const F = { x: nose.x - ear.x, y: nose.y - ear.y, z: nose.z - ear.z }, ft = F.x * Tn.x + F.y * Tn.y + F.z * Tn.z;
  const Fp = { x: F.x - ft * Tn.x, y: F.y - ft * Tn.y, z: F.z - ft * Tn.z }, fl = Math.hypot(Fp.x, Fp.y, Fp.z); if (fl < 1e-3) return null;
  const N = { x: ear.x - sh.x, y: ear.y - sh.y, z: ear.z - sh.z };
  const fwd = (N.x * Fp.x + N.y * Fp.y + N.z * Fp.z) / fl, up = N.x * Tn.x + N.y * Tn.y + N.z * Tn.z;
  return deg(Math.atan2(fwd, up));
}
// calibrado com vídeos: no agachamento bom o pescoço fica entre −14° e −30° (tronco inclinado, olhando para a frente); com as costas curvando a cabeça foi a +17°…+29°
const headSt = v => v == null ? null : v > 35 || v < -45 ? 'bad' : v > 22 || v < -32 ? 'warn' : 'ok';
const headCue = v => v > 0 ? `Cabeça ${num(v)}° à frente do tronco: recolha o queixo e alinhe a cabeça com a coluna` : `Pescoço estendido ${num(-v)}°: olhe um pouco à frente, sem jogar a cabeça para trás`;
// valor representativo da cabeça num trecho: o mais afastado do neutro entre 80% dos quadros (ignora picos de um quadro)
function headOf(F) { const v = F.map(x => x.head).filter(x => x != null).sort((a, b) => a - b); if (v.length < 3) return null; const hi = v[Math.floor(v.length * .9)], lo = v[Math.floor(v.length * .1)]; return Math.abs(hi) >= Math.abs(lo) ? hi : lo }

/* ---------- back lever: posição e variação ---------- */
const LEVER = [['tuck', 'Tuck'], ['tuckav', 'Tuck avançado'], ['uma', 'Uma perna'], ['straddle', 'Straddle'], ['full', 'Full']];
const leverName = v => (LEVER.find(x => x[0] === v) || [0, 'Back lever'])[1];
// corpo na horizontal, de bruços (nariz abaixo das orelhas), mãos na barra acima do corpo, braços quase retos
function lever(lm, wl, f) {
  if (!lm || !wl || !f) return null;
  const vis = i => lm[i].visibility ?? 0;
  if (Math.max(vis(11), vis(12)) < .5 || Math.max(vis(23), vis(24)) < .5) return null;
  const shy = (lm[11].y + lm[12].y) / 2, hy = (lm[23].y + lm[24].y) / 2, wy = (lm[15].y + lm[16].y) / 2;
  const ears = [7, 8].filter(i => vis(i) > .4), ey = ears.length ? ears.reduce((a, i) => a + lm[i].y, 0) / ears.length : null;
  const horiz = f.torso > 45 && f.torso < 135;
  const handsAbove = Math.max(vis(15), vis(16)) > .35 && wy < Math.min(shy, hy);
  const faceDown = ey == null || vis(0) < .3 || lm[0].y > ey;
  const el = f.elbow;
  const ok = horiz && handsAbove && faceDown && el != null && el > 110;
  // pernas em 3D: joelho e quadril de cada lado
  // alinhamento do quadril medido na imagem (de lado): a abertura das pernas no straddle vai para a profundidade e não conta como quadril dobrado
  const I = i => ({ x: lm[i].x * f.ar, y: lm[i].y, z: 0 });
  const S = [[11, 23, 25, 27], [12, 24, 26, 28]].map(([sh, hp, kn, an]) => ({ knee: a3(wl[hp], wl[kn], wl[an]), hip: a3(I(sh), I(hp), I(kn)), line: a3(I(sh), I(hp), I(an)), len: Math.hypot(wl[an].x - wl[hp].x, wl[an].y - wl[hp].y, wl[an].z - wl[hp].z) }));
  const straight = S.map(x => x.knee > 150 && x.hip > 140), bent = S.map(x => x.knee < 125);
  const spread = Math.hypot(wl[27].x - wl[28].x, wl[27].y - wl[28].y, wl[27].z - wl[28].z) / (((S[0].len + S[1].len) / 2) || 1);
  let variant;
  if (straight[0] && straight[1]) variant = spread > .55 ? 'straddle' : 'full';
  else if (straight[0] !== straight[1] && (bent[0] || bent[1])) variant = 'uma';
  else if (bent[0] && bent[1]) variant = (S[0].hip + S[1].hip) / 2 < 115 ? 'tuck' : 'tuckav';
  else variant = straight[0] || straight[1] ? 'uma' : 'tuckav';
  const ar = f.ar, dx = Math.abs((lm[23].x + lm[24].x - lm[11].x - lm[12].x) / 2) * ar, dy = hy - shy;
  const ang = deg(Math.atan2(dy, dx || 1e-3));   // + = quadril abaixo dos ombros
  const legs = variant === 'full' || variant === 'straddle' ? [0, 1] : variant === 'uma' ? [straight[0] ? 0 : 1] : [];
  return { ok, variant, rank: LEVER.findIndex(x => x[0] === variant), ang, elbow: el, spread,
    line: legs.length ? 180 - Math.min(...legs.map(i => S[i].line)) : null, knee: legs.length ? Math.min(...legs.map(i => S[i].knee)) : null };
}
/* ---------- parada de mão ---------- */
const HAND = [['tuck', 'Grupada (tuck)'], ['uma', 'Uma perna flexionada'], ['straddle', 'Afastada (straddle)'], ['reta', 'Reta']];
// de cabeça para baixo (ombros abaixo do quadril), mãos no chão abaixo dos ombros, pés para cima
function handstand(lm, wl, f) {
  if (!lm || !wl || !f) return null;
  const vis = i => lm[i].visibility ?? 0;
  if (Math.max(vis(11), vis(12)) < .5 || Math.max(vis(23), vis(24)) < .5) return null;
  const I = i => ({ x: lm[i].x * f.ar, y: lm[i].y, z: 0 }), m2 = (a, b) => ({ x: (lm[a].x + lm[b].x) / 2 * f.ar, y: (lm[a].y + lm[b].y) / 2, z: 0 });
  const sh = m2(11, 12), hp = m2(23, 24), wr = m2(15, 16), an = m2(27, 28);
  const legsVis = Math.max(vis(27), vis(28)) > .4;
  const ok = f.torso > 140 && Math.max(vis(15), vis(16)) > .35 && wr.y > sh.y && f.elbow != null && f.elbow > 120 && (!legsVis || an.y < sh.y);
  const S = [[11, 23, 25, 27], [12, 24, 26, 28]].map(([s1, h, k, a]) => ({ knee: a3(wl[h], wl[k], wl[a]), hip: a3(I(s1), I(h), I(k)), line: a3(I(s1), I(h), I(a)), len: Math.hypot(wl[a].x - wl[h].x, wl[a].y - wl[h].y, wl[a].z - wl[h].z) }));
  const straight = S.map(x => x.knee > 150 && x.hip > 140), bent = S.map(x => x.knee < 125);
  const spread = Math.hypot(wl[27].x - wl[28].x, wl[27].y - wl[28].y, wl[27].z - wl[28].z) / (((S[0].len + S[1].len) / 2) || 1);
  const kS = S.map(x => x.knee > 140), kB = S.map(x => x.knee < 115);
  const variant = kB[0] && kB[1] ? 'tuck' : kB[0] !== kB[1] && (kS[0] || kS[1]) ? 'uma' : spread > .55 ? 'straddle' : 'reta';
  // inclinação da linha mão → pé (ou quadril) em relação à vertical
  const top = legsVis ? an : hp, vang = deg(Math.atan2(top.x - wr.x, wr.y - top.y));
  // abertura dos ombros: ângulo braço × tronco (180° = ombro totalmente aberto)
  const shA = a3(wr, sh, hp);
  const legs = variant === 'reta' || variant === 'straddle' ? [0, 1] : variant === 'uma' ? [kS[0] ? 0 : 1] : [];
  return { ok, variant, rank: HAND.findIndex(x => x[0] === variant), ang: vang, shoulder: shA, elbow: f.elbow, spread,
    line: legs.length && legsVis ? 180 - Math.min(...legs.map(i => S[i].line)) : null, knee: legs.length ? Math.min(...legs.map(i => S[i].knee)) : null };
}

/* ---------- posições seguradas (back lever, parada de mão) ---------- */
const HOLDS = {
  backlever: { name: 'Back lever', ladder: LEVER, key: 'lever' },
  'parada-mao': { name: 'Parada de mão', ladder: HAND, key: 'hs' }
};
const holdName = (kind, v) => { const H = HOLDS[kind]; if (!v) return H ? H.name : ''; return ((H ? H.ladder : LEVER).find(x => x[0] === v) || [0, v])[1] };
// v = { ang, shoulder, line, elbow, knee, head, sd }: medianas da posição inteira ou valores de um quadro (sd = null)
function holdEval(kind, v) {
  const C = [], ck = (label, value, st, w, cue) => C.push({ label, value, st, w, cue: st && st !== 'ok' ? cue : null });
  const { ang, shoulder: sha, line, elbow, knee, head: hd, sd } = v;
  if (kind === 'parada-mao') {
    ck('Corpo na vertical', sgn(ang) + '°', st3(Math.abs(ang), 8, 15), 3, `O corpo inclinou ${num(Math.abs(ang))}°: empilhe quadril e pés sobre as mãos`);
    ck('Ombros abertos', num(sha) + '°', st3(sha, 170, 158, true), 3, `Ombros fechados (${num(sha)}°): empurre o chão e leve as orelhas para entre os braços`);
    ck('Linha do corpo', line == null ? 'só com perna estendida' : num(line) + '°', line == null ? null : st3(line, 10, 22), 3, `Corpo em banana (${num(line)}°): contraia abdômen e glúteos e encaixe o quadril (retroversão)`);
    ck('Braços estendidos', num(elbow) + '°', st3(elbow, 155, 140, true), 2, `Cotovelos dobrados (${num(elbow)}°): trave os braços`);
    ck('Pernas estendidas', knee == null ? 'grupada' : num(knee) + '°', knee == null ? null : st3(knee, 160, 145, true), 1, `Joelho dobrado (${num(knee)}°): estique as pernas e aponte os pés`);
    ck('Cabeça neutra', hd == null ? '—' : sgn(hd) + '°', hd == null ? null : Math.abs(hd) <= 35 ? 'ok' : Math.abs(hd) <= 45 ? 'warn' : 'bad', 1, 'Você está olhando longe à frente: olhe para o chão entre as mãos, com a cabeça entre os braços');
    ck('Estabilidade', sd == null ? '—' : '±' + num(sd, 1) + '°', sd == null ? null : st3(sd, 3, 6), 1, 'O corpo oscilou: corrija o equilíbrio com os dedos das mãos');
    return C;
  }
  ck('Corpo na horizontal', sgn(ang) + '°', st3(Math.abs(ang), 10, 20), 3, ang > 0 ? `O quadril ficou ${num(ang)}° abaixo dos ombros: suba o quadril até a horizontal` : `O quadril ficou ${num(-ang)}° acima dos ombros: desça até a horizontal`);
  ck('Quadril alinhado', line == null ? 'só com perna estendida' : num(line) + '°', line == null ? null : st3(line, 12, 22), 2, `Quadril dobrado ${num(line)}°: estenda o quadril e contraia os glúteos`);
  ck('Braços estendidos', num(elbow) + '°', st3(elbow, 155, 140, true), 2, `Cotovelos dobrados (${num(elbow)}°): trave os braços`);
  ck('Pernas estendidas', knee == null ? 'tuck' : num(knee) + '°', knee == null ? null : st3(knee, 160, 145, true), 1, `Joelho dobrado (${num(knee)}°): estique as pernas e aponte os pés`);
  ck('Cabeça neutra', hd == null ? '—' : sgn(hd) + '°', headSt(hd), 1, hd != null && headCue(hd));
  ck('Estabilidade', sd == null ? '—' : '±' + num(sd, 1) + '°', sd == null ? null : st3(sd, 4, 8), 1, 'O corpo oscilou: segure firme e respire curto');
  return C;
}
const scoreOf = C => { let got = 0, tot = 0; for (const c of C) if (c.st) { tot += c.w; got += c.st === 'ok' ? c.w : c.st === 'warn' ? c.w / 2 : 0 } return tot ? Math.round(got / tot * 100) : null };
function holdChecks(kind, F, M, sd) {
  const v = { ang: M('ang'), shoulder: M('shoulder'), line: M('line'), elbow: M('elbow'), knee: M('knee'), head: headOf(F), sd };
  return { C: holdEval(kind, v), nums: v };
}
// cronometra a posição segurada e avalia no fim
class Hold {
  constructor(kind = 'backlever') { this.kind = kind; this.reset(); this.last = null }
  reset() { this.cand = null; this.active = false; this.fr = []; this.lastOk = null }
  get secs() { return this.active ? this.lastOk - this.cand : 0 }
  get variant() { const F = this.fr.slice(-12); if (!F.length) return null; const c = {}; for (const x of F) c[x.variant] = (c[x.variant] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] }
  feed(t, lv, hd = null) {
    if (lv && lv.ok) {
      if (this.cand == null) { this.cand = t; this.fr = [] }
      this.fr.push({ t, ...lv, head: hd }); this.lastOk = t;
      if (!this.active && t - this.cand >= .4) { this.active = true; return { ev: 'start' } }
      return this.active ? { ev: 'tick' } : null;
    }
    if (this.active && t - this.lastOk > .6) { const r = this.result(); this.reset(); if (r && r.dur >= 1) { this.last = r; return { ev: 'end', hold: r } } return { ev: 'drop' } }
    if (!this.active && this.cand != null && t - this.lastOk > .3) this.reset();
    return null;
  }
  result() {
    const F = this.fr; if (F.length < 3) return null;
    const dur = F[F.length - 1].t - F[0].t, by = {};
    for (let i = 1; i < F.length; i++) by[F[i].variant] = (by[F[i].variant] || 0) + (F[i].t - F[i - 1].t);
    const variant = Object.entries(by).sort((a, b) => b[1] - a[1])[0][0];
    const M = k => median(F.map(x => x[k]).filter(v => v != null && isFinite(v)));
    const angs = F.map(x => x.ang), am = angs.reduce((a, b) => a + b, 0) / angs.length, sd = Math.sqrt(angs.reduce((a, b) => a + (b - am) ** 2, 0) / angs.length);
    const { C, nums } = holdChecks(this.kind, F, M, sd);
    const score = scoreOf(C);
    // qualidade ao longo do tempo (blocos de 0,5 s) e o melhor trecho de 3 s
    const t0 = F[0].t, fs = F.map(x => ({ t: x.t - t0, s: scoreOf(holdEval(this.kind, { ...x, sd: null })) })).filter(x => x.s != null);
    const nb = Math.max(1, Math.ceil(dur / .5)), tl = [...Array(nb)].map((_, i) => { const b = fs.filter(x => x.t >= i * .5 && x.t < (i + 1) * .5); return b.length ? Math.round(b.reduce((a, x) => a + x.s, 0) / b.length) : null });
    const W = Math.min(6, nb); let best = null;
    for (let i = 0; i + W <= nb; i++) { const w = tl.slice(i, i + W).filter(v => v != null); if (w.length < W / 2) continue; const m = Math.round(w.reduce((a, b) => a + b, 0) / w.length); if (!best || m > best.score) best = { from: i * .5, to: (i + W) * .5, score: m } }
    const worst = C.filter(c => c.st === 'bad').sort((a, b) => b.w - a.w)[0] || C.filter(c => c.st === 'warn').sort((a, b) => b.w - a.w)[0];
    const LD = HOLDS[this.kind].ladder, nextV = LD[LD.findIndex(x => x[0] === variant) + 1];
    const cue = worst ? worst.cue : dur >= 10 && nextV ? `Posição limpa e ${num(dur)} s: já dá para treinar a variação ${nextV[1].toLowerCase()}` : 'Posição limpa. Segure mais tempo para progredir.';
    const better = best && score != null && best.score - score >= 20 ? ` Seu melhor trecho (do segundo ${num(best.from, 1)} ao ${num(best.to, 1)} da posição) teve nota ${best.score}: é essa posição que você quer repetir.` : '';
    return { kind: this.kind, variant, by, dur, end: F[F.length - 1].t, score, checks: C, cue: (better ? cue.replace(/\.?$/, '.') : cue) + better, cueSt: worst ? worst.st : 'ok', nums, tl, best };
  }
}   // na rosca o trabalho é fechar o cotovelo; nos outros, abrir
const st3 = (v, ok, warn, hi = false) => v == null || !isFinite(v) ? null : hi ? (v >= ok ? 'ok' : v >= warn ? 'warn' : 'bad') : (v <= ok ? 'ok' : v <= warn ? 'warn' : 'bad');

// métricas ao vivo, numeradas como no desenho
function liveMetrics(ex, s, thr) {
  const M = [];
  const add = (label, val, unit, st, at, dig = 0) => M.push({ n: M.length + 1, label, val, txt: val == null ? '—' : (unit === 'cm' || unit === '°Δ' ? sgn(val, dig) : num(val, dig)) + (unit === '°Δ' ? '°' : unit === 'cm' ? ' cm' : unit), st, at });
  if (ex === 'squat' || ex === 'jump' || !ex) {
    add('Joelho', s.a, '°', s.a == null ? null : s.a <= thr ? 'ok' : 'info', 'kn');
    add('Tronco', s.t3, '°', st3(s.t3, 55, 65), 'torso');
    if (s.back != null) add('Costas', s.backD, '°Δ', st3(Math.max(0, s.backD ?? 0), 10, 18), 'back');
    else add('Joelhos', s.valg != null ? s.valg * 100 : null, '%', st3(s.valg, .85, .7, true), 'knees');
    add('Linha do centro', s.barDx, 'cm', st3(Math.abs(s.barDx ?? 0), 15, 25), 'bar');
  } else if (ex === 'legpress') {
    add('Joelho', s.a, '°', s.a == null ? null : s.a <= thr ? 'ok' : 'info', 'kn');
    add('Quadril', s.hipA, '°', 'info', 'hip');
    add('Quadril saiu', s.hipMove, 'cm', st3(Math.abs(s.hipMove ?? 0), 3, 6), 'hip');
  } else if (ex === 'bench') {
    add('Cotovelo', s.a, '°', s.a == null ? null : s.a <= thr ? 'ok' : 'info', 'el');
    add('Barra inclinada', s.tilt, ' cm', st3(s.tilt, 3, 6), 'bar', 1);
    add('Dif. E/D', s.sym, '°', st3(s.sym, 10, 18), 'el');
  } else if (ex === 'flexao') {
    add('Cotovelo', s.a, '°', s.a == null ? null : s.a <= thr ? 'ok' : 'info', 'el');
    add(s.line != null && s.line > 6 ? (s.sag ? 'Quadril caindo' : 'Quadril alto') : 'Linha do corpo', s.line, '°', st3(s.line, 12, 22), 'hip');
    add('Dif. E/D', s.sym, '°', st3(s.sym, 10, 18), 'el');
  } else if (ex === 'barra-fixa') {
    add('Cotovelo', s.a, '°', s.a == null ? null : s.a <= thr ? 'ok' : 'info', 'el');
    add('Queixo × barra', s.chin, 'cm', s.chin == null ? null : s.chin > 0 ? 'ok' : 'info', 'sh');
    add('Balanço', s.sway, 'cm', st3(Math.abs(s.sway ?? 0), 8, 15), 'hip');
    add('Quadril', s.hipA, '°', st3(s.hipA, 150, 130, true), 'hip');
  } else if (ex === 'parada-mao' && s.hs) {
    const H = s.hs;
    add('Vertical', H.ang, '°Δ', st3(Math.abs(H.ang), 8, 15), 'hip');
    add('Ombros', H.shoulder, '°', st3(H.shoulder, 170, 158, true), 'sh');
    add('Linha do corpo', H.line, '°', H.line == null ? null : st3(H.line, 10, 22), 'torso');
    add('Braços', H.elbow, '°', st3(H.elbow, 155, 140, true), 'el');
  } else if (ex === 'backlever' && s.lever) {
    const L = s.lever;
    add('Horizontal', L.ang, '°Δ', st3(Math.abs(L.ang), 10, 20), 'torso');
    add('Quadril', L.line, '°', L.line == null ? null : st3(L.line, 12, 22), 'hip');
    add('Braços', L.elbow, '°', st3(L.elbow, 155, 140, true), 'el');
    add('Pernas', L.knee, '°', L.knee == null ? null : st3(L.knee, 160, 145, true), 'kn');
  } else if (ex === 'curl') {
    add('Cotovelo', s.a, '°', s.a == null ? null : s.a <= thr ? 'ok' : 'info', 'el');
    add('Braço × vertical', s.uArmD, '°Δ', st3(Math.abs(s.uArmD ?? 0), 15, 25), 'uarm');
    add('Tronco × início', s.torsoD, '°Δ', st3(Math.abs(s.torsoD ?? 0), 6, 12), 'torso');
    add('Ombro subiu', s.shRise, 'cm', st3(s.shRise, 3, 6), 'sh');
  }
  if (s.head != null && M.length) add('Cabeça', s.head, '°Δ', ex === 'parada-mao' ? (Math.abs(s.head) <= 35 ? 'ok' : Math.abs(s.head) <= 45 ? 'warn' : 'bad') : headSt(s.head), 'head');
  return M;
}

/* ---------- acompanhamento ao vivo ---------- */
class Live {
  constructor() { this.buf = []; this.all = { t: [], h: [], v: [] }; this.base = null; this.prevH = null; this.prevT = null; this.v = 0; this.da = 0; this.prevA = null; this.mpu = []; this.evals = []; this.snap = null; this.trail = []; this.minA = null }
  // t em segundos; f = feats do app.js; lm = pontos normalizados no quadro inteiro; wl = pontos 3D em metros; bk = back() já no quadro inteiro
  frame(t, f, lm, wl, ex, bk, thr) {
    if (!f || !lm) { this.snap = this.snap && t - this.snap.t < .5 ? this.snap : null; return this.snap }
    const vis = i => lm[i].visibility ?? 0, ar = f.ar;
    if (f.mpu && (this.mpu.length < 8 || (this.lastPhase === 0 && f.torso < 25))) { this.mpu.push(f.mpu); if (this.mpu.length > 45) this.mpu.shift() }
    const m = median(this.mpu) || null;
    const E = ex ? ({ squat: 'sh', jump: 'sh', legpress: 'an', bench: 'wr', curl: 'wr' }[ex] || 'sh') : 'sh';
    const joint = ELBOW_EX.includes(ex) || ex === 'backlever' ? 'elbow' : 'knee';
    const a = f[joint];
    // lado mais visível (braço e perna)
    const L = vis(11) + vis(13) + vis(15) >= vis(12) + vis(14) + vis(16) ? 0 : 1, sh = [11, 12][L], el = [13, 14][L], wr = [15, 16][L];
    const Lg = vis(23) + vis(25) >= vis(24) + vis(26) ? 0 : 1, hip = [23, 24][Lg], kn = [25, 26][Lg];
    let t3 = null, uArm = null, hipA = null;
    if (wl) {
      const ms = { x: (wl[11].x + wl[12].x) / 2, y: (wl[11].y + wl[12].y) / 2, z: (wl[11].z + wl[12].z) / 2 }, mh = { x: (wl[23].x + wl[24].x) / 2, y: (wl[23].y + wl[24].y) / 2, z: (wl[23].z + wl[24].z) / 2 };
      const dx = ms.x - mh.x, dy = ms.y - mh.y, dz = ms.z - mh.z; t3 = deg(Math.acos(clamp(-dy / (Math.hypot(dx, dy, dz) || 1), -1, 1)));
      const ux = wl[el].x - wl[sh].x, uy = wl[el].y - wl[sh].y, uz = wl[el].z - wl[sh].z; uArm = deg(Math.acos(clamp(uy / (Math.hypot(ux, uy, uz) || 1), -1, 1)));
      const A = wl[sh], B = wl[hip], C = wl[kn], p = [A.x - B.x, A.y - B.y, A.z - B.z], q = [C.x - B.x, C.y - B.y, C.z - B.z];
      hipA = deg(Math.acos(clamp((p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / ((Math.hypot(...p) * Math.hypot(...q)) || 1), -1, 1)));
    }
    const bar = f.bars[E], h = m ? -bar.y * m : null;   // altura da carga em metros (para cima = positivo)
    // velocidade da carga (m/s), suavizada
    if (h != null && this.prevH != null && t > this.prevT) { const dt = Math.max(t - this.prevT, 1 / 60), vv = (h - this.prevH) / dt; this.v = this.v * .55 + clamp(vv, -4, 4) * .45 }
    if (h != null) { this.prevH = h; this.prevT = t }
    // fase pela velocidade angular da articulação principal
    if (a != null && this.prevA != null && this.prevAT != null && t > this.prevAT) this.da = this.da * .6 + (a - this.prevA) / Math.max(t - this.prevAT, 1 / 60) * .4;
    if (a != null) { this.prevA = a; this.prevAT = t }
    const top = ex ? (ex === 'curl' || ex === 'barra-fixa' ? 145 : ex === 'legpress' || ex === 'bench' || ex === 'flexao' ? 150 : 155) : 155;
    let phase = 0;
    if (a != null) {
      if (a > top - 8 && Math.abs(this.da) < 40) { phase = 0; this.minA = null }
      else { this.minA = this.minA == null ? a : Math.min(this.minA, a); phase = Math.abs(this.da) < 35 && a < this.minA + 8 ? 2 : this.da < 0 ? 1 : 3 }
    }
    this.lastPhase = phase;
    // referência da posição inicial (parado em cima): tudo é medido contra ela
    const cur = { shY: (lm[11].y + lm[12].y) / 2, hipX: (lm[23].x + lm[24].x) / 2 * ar, barX: bar.x, ankX: (lm[27].x + lm[28].x) / 2 * ar, bend: bk ? bk.bend : null, uArm, torso: f.torso, hipP: { x: f.hipP.x, y: f.hipP.y } };
    if (phase === 0 || !this.base) { const B = this.base; this.base = B ? { ...B } : { ...cur }; for (const k of ['shY', 'hipX', 'barX', 'ankX', 'uArm', 'torso']) if (cur[k] != null) this.base[k] = B && B[k] != null ? B[k] * .8 + cur[k] * .2 : cur[k]; if (cur.bend != null) this.base.bend = B && B.bend != null ? B.bend * .8 + cur.bend * .2 : cur.bend; this.base.hipP = cur.hipP }
    const B = this.base, cm = v => v == null || !m ? null : v * m * 100;
    const kw = Math.abs(lm[25].x - lm[26].x), aw = Math.abs(lm[27].x - lm[28].x);
    const s = {
      t, ex, a, phase, v: this.v, h, t3, uArm, hipA, torso: f.torso, frontal: f.frontal, sym: joint === 'knee' ? f.symK : f.symE,
      back: bk ? bk.bend : null, backD: bk && B.bend != null ? bk.bend - B.bend : null, backPts: bk ? bk.pts : null,
      valg: f.frontal && aw > .03 && vis(25) > .5 && vis(26) > .5 ? clamp(kw / aw, 0, 2) : null,
      barDx: cm(bar.x - B.barX),
      shRise: cm(B.shY - cur.shY), uArmD: uArm != null && B.uArm != null ? uArm - B.uArm : null, torsoD: f.torso - B.torso,
      hipMove: B.hipP ? cm(Math.hypot(f.hipP.x - B.hipP.x, f.hipP.y - B.hipP.y)) : null,
      tilt: vis(15) > .5 && vis(16) > .5 ? cm(Math.abs(lm[15].y - lm[16].y)) : null,
      sway: cm(cur.hipX - B.hipX), facing: f.frontal ? lm[11].x > lm[12].x : null,
      chin: vis(9) + vis(10) > .8 && vis(15) + vis(16) > .8 ? cm((lm[15].y + lm[16].y) / 2 - ((lm[9].y + lm[10].y) / 2 * 2 - lm[0].y)) : null,
      // de costas o rosto não aparece e o modelo chuta o nariz: sem medida da cabeça
      lever: wl ? lever(lm, wl, f) : null, hs: wl ? handstand(lm, wl, f) : null, head: wl && !(f.frontal && lm[11].x < lm[12].x) ? head(lm, wl) : null,
      ref: { ex, ankX: B.ankX / ar, barX: B.barX / ar, elX: lm[el].x, elY: lm[el].y },
      idx: { sh, el, wr, hip, kn }
    };
    // linha do corpo (ombro-quadril-tornozelo) e para que lado o quadril sai: caindo (abaixo da linha) ou alto
    if (wl) { const I2 = i => ({ x: lm[i].x * ar, y: lm[i].y, z: 0 }), an2 = [27, 28][Lg], ln = (lm[an2].visibility ?? 0) > .4 ? a3(I2(sh), I2(hip), I2(an2)) : null; s.line = ln == null ? null : 180 - ln;
      const A = lm[sh], Z = lm[[27, 28][Lg]], Hh = lm[hip], dx2 = (Z.x - A.x) * ar, dy2 = Z.y - A.y, ll = Math.hypot(dx2, dy2) || 1; let nx = -dy2 / ll, ny = dx2 / ll; if (ny < 0) { nx = -nx; ny = -ny }
      s.sag = ((Hh.x - A.x) * ar * nx + (Hh.y - A.y) * ny) > 0 }
    s.metrics = liveMetrics(ex, s, thr || 90);
    this.buf.push(s); while (this.buf.length && t - this.buf[0].t > 40) this.buf.shift();
    if (h != null) { this.all.t.push(t); this.all.h.push(h); this.all.v.push(this.v); if (this.all.t.length > 60000) for (const k in this.all) this.all[k].splice(0, 10000) }
    // trajetória da carga, colorida pela velocidade
    this.trail.push({ x: bar.x / ar, y: bar.y, v: this.v, t }); this.trail = this.trail.filter(p => t - p.t < 2.5);
    s.lm = lm; this.snap = s; return s;
  }
  // nova repetição detectada pelo motor: avalia e guarda em rep.qa
  rep(rep, thr) {
    const ex = rep.ex, F = this.buf.filter(s => s.t >= rep.start - .25 && s.t <= rep.end + .3);
    const qa = evaluate(rep, F, thr, this.evals.filter(e => e.ex === ex && e.setStart === this.setStart));
    qa.setStart = this.setStart; rep.qa = qa; this.evals.push(qa); if (this.evals.length > 60) this.evals.shift();
    return qa;
  }
  newSet(t) { this.setStart = t }
  trace(t0, t1) {
    const A = this.all, idx = []; for (let i = 0; i < A.t.length; i++) if (A.t[i] >= t0 && A.t[i] <= t1) idx.push(i);
    if (idx.length < 3) return null;
    const step = Math.max(1, Math.ceil(idx.length / 360)), pick = idx.filter((_, j) => j % step === 0);
    return { t: pick.map(i => +A.t[i].toFixed(2)), h: pick.map(i => +A.h[i].toFixed(3)), v: pick.map(i => +A.v[i].toFixed(2)) };
  }
}

/* ---------- avaliação de uma repetição ---------- */
function evaluate(rep, F, thr, prev) {
  const ex = rep.ex, close = rep.p1, open = rep.p2, conc = concIsClose(ex) ? close : open, ecc = concIsClose(ex) ? open : close;
  const tmin = rep.start + rep.p1, val = k => F.map(s => s[k]).filter(v => v != null && isFinite(v));
  const mx = k => { const v = val(k); return v.length ? Math.max(...v) : null }, mn = k => { const v = val(k); return v.length ? Math.min(...v) : null };
  const near = F.filter(s => s.a != null && s.a <= rep.min + 6), pause = near.length > 1 ? near[near.length - 1].t - near[0].t : 0;
  const hs = val('h'), travel = hs.length ? (Math.max(...hs) - Math.min(...hs)) * 100 : null;
  const cw = F.filter(s => concIsClose(ex) ? s.t >= rep.start && s.t <= tmin : s.t >= tmin && s.t <= rep.end);
  const peak = cw.length ? Math.max(...cw.map(s => Math.abs(s.v || 0))) : null;
  const first = prev.find(p => p.nums.peak != null);
  const nums = { conc, ecc, pause, peak, travel, vel: rep.vel, vs1: first && peak != null ? (peak / first.nums.peak - 1) * 100 : null, jumpH: rep.jumpH };
  const C = [];
  const ck = (label, value, st, w, cue, say) => C.push({ label, value, st, w, cue: st && st !== 'ok' ? cue : null, say: st === 'bad' ? say : null });
  const lateral = F.some(s => s.back != null), sym = lateral ? null : rep.sym;
  const bottom = F.filter(s => s.a != null && s.a <= rep.min + 15);
  const ecSt = st3(ecc, .9, .5, true), ecTxt = num(ecc, 1) + ' s';
  const ecCue = `Desça mais devagar: ${num(ecc, 1)} s. Controle a descida em 1 a 2 s`;
  if (ex === 'squat' || ex === 'jump') {
    ck('Profundidade', num(rep.min) + '°', rep.min <= thr ? 'ok' : rep.min <= thr + 15 ? 'warn' : 'bad', 3, `Desça mais: o joelho chegou a ${num(rep.min)}°, a meta é ${thr}°`, 'Desça mais');
    const t3 = mx('t3'); ck('Tronco inclinado', num(t3) + '°', st3(t3, 55, 65), 2, `Tronco inclinou ${num(t3)}°: peito mais para cima`, 'Peito para cima');
    const bv = bottom.map(s => s.backD).filter(v => v != null), bd = bv.length >= 2 ? median(bv) : null;
    ck('Costas neutras', bd == null ? 'só de lado' : sgn(bd) + '°', bd == null ? null : st3(Math.max(0, bd), 15, 25), 3, `As costas arredondaram ${num(bd)}° no fundo: mantenha a coluna neutra`, 'Costas retas');
    const vg = mn('valg'); ck('Joelhos alinhados', vg == null ? 'só de frente' : num(vg * 100) + '%', st3(vg, .85, .7, true), 2, 'Os joelhos fecharam para dentro: empurre-os para fora, na linha dos pés', 'Joelhos para fora');
    const bx = val('barDx'), bdx = bx.length ? Math.max(...bx.map(Math.abs)) : null;
    ck('Equilíbrio', bdx == null ? '—' : num(bdx) + ' cm', st3(bdx, 15, 25), 1, `Os ombros andaram ${num(bdx)} cm para a frente: mantenha o peso no meio do pé`, null);
    ck('Descida controlada', ecTxt, ecSt, 1, ecCue, 'Mais devagar');
    ck('Simetria', sym == null ? (lateral ? 'só de frente' : '—') : num(sym) + '°', st3(sym, 10, 18), 1, `Um joelho dobrou ${num(rep.sym)}° a mais que o outro`, null);
  } else if (ex === 'legpress') {
    ck('Amplitude', num(rep.min) + '°', rep.min <= thr ? 'ok' : rep.min <= thr + 15 ? 'warn' : 'bad', 3, `Desça mais a plataforma: joelho em ${num(rep.min)}°, a meta é ${thr}°`, 'Desça mais');
    const hm = mx('hipMove'); ck('Quadril no banco', hm == null ? '—' : num(hm) + ' cm', st3(hm, 3, 6), 3, `O quadril saiu ${num(hm)} cm do banco no fundo: desça só até onde ele fica apoiado`, 'Quadril no banco');
    ck('Descida controlada', ecTxt, ecSt, 1, ecCue, 'Mais devagar');
    ck('Simetria', sym == null ? (lateral ? 'só de frente' : '—') : num(sym) + '°', st3(sym, 10, 18), 1, `Uma perna dobrou ${num(rep.sym)}° a mais que a outra`, null);
  } else if (ex === 'bench') {
    ck('Amplitude', num(rep.min) + '°', rep.min <= thr ? 'ok' : rep.min <= thr + 15 ? 'warn' : 'bad', 3, `Desça a barra até o peito: cotovelo em ${num(rep.min)}°`, 'Até o peito');
    const top = mx('a'); ck('Extensão no topo', num(top) + '°', st3(top, 155, 145, true), 1, 'Estenda os braços por completo em cima', null);
    const tl = mx('tilt'); ck('Barra reta', tl == null ? '—' : num(tl, 1) + ' cm', st3(tl, 3, 6), 2, `A barra inclinou ${num(tl, 1)} cm: um braço subiu antes do outro`, 'Barra reta');
    ck('Descida controlada', ecTxt, ecSt, 1, ecCue, 'Mais devagar');
    ck('Simetria', sym == null ? (lateral ? 'só de frente' : '—') : num(sym) + '°', st3(sym, 10, 18), 1, `Um cotovelo dobrou ${num(rep.sym)}° a mais que o outro`, null);
  } else if (ex === 'flexao') {
    ck('Amplitude', num(rep.min) + '°', rep.min <= thr ? 'ok' : rep.min <= thr + 15 ? 'warn' : 'bad', 3, `Desça mais: cotovelo em ${num(rep.min)}°, a meta é ${thr}° (peito perto do chão)`, 'Desça mais');
    const top = mx('a'); ck('Braços estendidos em cima', num(top) + '°', st3(top, 155, 145, true), 1, 'Estenda os braços por completo em cima', null);
    const lns = F.filter(s => s.line != null), worstL = lns.sort((a, b) => b.line - a.line)[0];
    ck('Corpo alinhado', worstL ? num(worstL.line) + '°' : '—', worstL ? st3(worstL.line, 12, 22) : null, 3, worstL && worstL.sag ? `Quadril caindo ${num(worstL.line)}°: contraia abdômen e glúteos` : `Quadril alto ${num(worstL && worstL.line)}°: alinhe ombro, quadril e tornozelo`, worstL && worstL.sag ? 'Quadril para cima' : 'Alinhe o corpo');
    ck('Descida controlada', ecTxt, st3(ecc, .8, .4, true), 1, `Desça mais devagar: ${num(ecc, 1)} s`, null);
    ck('Simetria', sym == null ? (lateral ? 'só de frente' : '—') : num(sym) + '°', st3(sym, 10, 18), 1, `Um braço dobrou ${num(sym)}° a mais que o outro`, null);
  } else if (ex === 'barra-fixa') {
    const top = mx('a'); ck('Braço estendido embaixo', num(top) + '°', st3(top, 150, 135, true), 2, 'Desça até estender os braços antes da próxima', 'Estenda embaixo');
    const backView = F.filter(s => s.facing === false).length > F.length / 2;
    if (backView) ck('Amplitude', num(rep.min) + '°', rep.min <= thr ? 'ok' : rep.min <= thr + 30 ? 'warn' : 'bad', 3, `Suba mais: cotovelo em ${num(rep.min)}°, puxe até o queixo passar da barra`, 'Suba mais');
    else { const ch = mx('chin'); ck('Queixo acima da barra', ch == null ? '—' : sgn(ch) + ' cm', ch == null ? null : ch > 0 ? 'ok' : ch > -6 ? 'warn' : 'bad', 3, `Suba mais: o queixo ficou ${num(-ch)} cm abaixo da barra`, 'Queixo na barra') }
    const sw = val('sway'), swm = sw.length ? Math.max(...sw) - Math.min(...sw) : null, hk = lateral ? mn('hipA') : null;
    ck('Sem impulso', swm == null ? '—' : num(swm) + ' cm', swm == null ? null : swm <= 8 && (hk == null || hk >= 150) ? 'ok' : swm <= 15 && (hk == null || hk >= 130) ? 'warn' : 'bad', 2, `O corpo balançou ${num(swm)} cm${hk != null && hk < 150 ? ' e as pernas subiram' : ''}: suba sem usar impulso`, 'Sem balanço');
    ck('Descida controlada', ecTxt, ecSt, 1, ecCue, null);
    const sy = backView ? null : sym; ck('Simetria', sy == null ? (lateral ? 'só de frente' : backView ? 'de costas' : '—') : num(sy) + '°', st3(sy, 10, 18), 1, `Um braço dobrou ${num(sy)}° a mais que o outro`, null);
  } else if (ex === 'curl') {
    const top = mx('a'); ck('Braço estendido embaixo', num(top) + '°', st3(top, 150, 135, true), 2, 'Estique o braço todo embaixo antes de subir', 'Estique embaixo');
    ck('Contração completa', num(rep.min) + '°', rep.min <= thr ? 'ok' : rep.min <= thr + 15 ? 'warn' : 'bad', 2, `Suba mais: cotovelo em ${num(rep.min)}°, a meta é ${thr}°`, 'Suba mais');
    const ua = val('uArmD'), uam = ua.length ? Math.max(...ua.map(Math.abs)) : null;
    ck('Cotovelo parado', uam == null ? '—' : num(uam) + '°', st3(uam, 15, 25), 2, `O cotovelo andou ${num(uam)}°: deixe o braço colado ao corpo`, 'Cotovelo parado');
    const td = val('torsoD'), tdm = td.length ? Math.max(...td.map(Math.abs)) : null;
    ck('Sem balanço', tdm == null ? '—' : num(tdm) + '°', st3(tdm, 6, 12), 2, `O tronco balançou ${num(tdm)}°: mantenha o corpo parado`, 'Sem balanço');
    const sr = mx('shRise'); ck('Ombro parado', sr == null ? '—' : num(sr) + ' cm', st3(sr, 3, 6), 1, `O ombro subiu ${num(sr)} cm: relaxe os ombros`, null);
    ck('Descida controlada', ecTxt, ecSt, 1, ecCue, 'Mais devagar');
    ck('Contração no topo', num(pause, 1) + ' s', pause >= .2 ? 'ok' : 'warn', 1, 'Segure um instante lá em cima', null);
  }
  const hd = headOf(F); ck('Cabeça neutra', hd == null ? '—' : sgn(hd) + '°', headSt(hd), 2, hd != null && headCue(hd), hd != null && hd > 0 ? 'Queixo para dentro' : 'Olhe à frente');
  nums.head = hd;
  let got = 0, tot = 0; for (const c of C) if (c.st) { tot += c.w; got += c.st === 'ok' ? c.w : c.st === 'warn' ? c.w / 2 : 0 }
  const score = tot ? Math.round(got / tot * 100) : null;
  const worst = C.filter(c => c.st === 'bad').sort((a, b) => b.w - a.w)[0] || C.filter(c => c.st === 'warn').sort((a, b) => b.w - a.w)[0] || null;
  let cue = worst ? worst.cue : null, cueSt = worst ? worst.st : 'ok';
  if (!cue && nums.vs1 != null && nums.vs1 < -25) { cue = `Velocidade caiu ${num(-nums.vs1)}% desde a 1ª: você está perto da falha`; cueSt = 'warn' }
  if (!cue) cue = score >= 90 ? 'Repetição limpa. Continue assim.' : 'Boa repetição.';
  return { ex, n: prev.length + 1, score, checks: C, nums, cue, cueSt, say: worst && worst.say, view: F.some(s => s.back != null) ? 'lateral' : F.some(s => s.frontal) ? 'frontal' : 'diagonal' };
}

/* ---------- desenho sobre o vídeo ---------- */
// P(x, y) converte coordenadas normalizadas do quadro para pixels; flip = câmera frontal espelhada
function draw(ctx, P, dpr, s, flip) {
  if (!s || !s.lm) return;
  const lm = s.lm, k = dpr;
  const text = (t, x, y, col, size = 13, bg = null) => {
    ctx.save(); ctx.font = `700 ${size * k}px Inter, system-ui, sans-serif`; ctx.textBaseline = 'middle';
    if (flip) { ctx.translate(x, 0); ctx.scale(-1, 1); ctx.translate(-x, 0) }
    if (bg) { const w = ctx.measureText(t).width + 10 * k; ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - 5 * k, y - (size * .75) * k, w, size * 1.5 * k, 6 * k) : ctx.rect(x - 5 * k, y - (size * .75) * k, w, size * 1.5 * k); ctx.fill() }
    ctx.fillStyle = col; ctx.fillText(t, x, y); ctx.restore();
  };
  // linha de referência pontilhada
  const r = s.ref; let rx = null, lab = '';
  const L2 = i => P(lm[i].x, lm[i].y), dash = (a, b, lb) => { ctx.save(); ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = 2 * k; ctx.setLineDash([2 * k, 6 * k]); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.restore(); if (lb) text(lb, b[0] + 6 * k, b[1] - 12 * k, '#fff', 12, '#000000aa') };
  if (s.ex === 'parada-mao') { const [, y0] = P(0, 0), [, y1] = P(0, 1), wx = (lm[15].x + lm[16].x) / 2, [x] = P(wx, 0); dash([x, y1 - 10 * k], [x, y0 + 40 * k], null); text('vertical', x + 6 * k, y0 + 56 * k, '#fff', 12, '#000000aa') }
  if (s.ex === 'flexao' || s.ex === 'backlever') { const an = s.idx.hip === 23 ? 27 : 28; if ((lm[an].visibility ?? 0) > .3) dash(L2(s.idx.sh), L2(an), 'linha do corpo') }
  if (s.ex === 'backlever') { const [x, y] = L2(s.idx.sh), [x0] = P(0, 0), [x1] = P(1, 0); dash([x0 + 8 * k, y], [x1 - 8 * k, y], null); text('horizontal', x0 + 12 * k, y - 14 * k, '#fff', 12, '#000000aa') }
  if (s.ex === 'barra-fixa' && (lm[15].visibility ?? 0) > .4) { const [, y] = P(0, (lm[15].y + lm[16].y) / 2), [x0] = P(0, 0), [x1] = P(1, 0); dash([x0 + 8 * k, y], [x1 - 8 * k, y], null); text('barra', x0 + 12 * k, y - 14 * k, '#fff', 12, '#000000aa') }
  if (s.ex === 'squat' || s.ex === 'jump') { rx = r.barX; lab = 'linha do centro' } else if (s.ex === 'curl') { rx = r.elX; lab = 'linha do cotovelo' } else if (s.ex === 'bench') { rx = r.barX; lab = 'linha da barra' }
  if (rx != null && isFinite(rx)) {
    const [x] = P(rx, 0); const [, y0] = P(0, 0), [, y1] = P(0, 1);
    ctx.save(); ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = 2 * k; ctx.setLineDash([2 * k, 6 * k]); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y0 + 40 * k); ctx.lineTo(x, y1 - 10 * k); ctx.stroke(); ctx.restore();
    text(lab, x + 6 * k, y1 - 24 * k, '#fff', 12, '#000000aa');
  }
  // contorno das costas
  if (s.backPts && s.backPts.length > 2) {
    const st = s.metrics.find(m => m.at === 'back');
    ctx.save(); ctx.strokeStyle = COL[st && st.st] || COL.ok; ctx.lineWidth = 3.5 * k; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.shadowColor = '#000a'; ctx.shadowBlur = 4 * k;
    ctx.beginPath(); s.backPts.forEach((p, i) => { const [x, y] = P(p.x, p.y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y) }); ctx.stroke(); ctx.restore();
  }
  // trajetória da carga: pontos coloridos pela velocidade (azul subindo, rosa descendo)
  if (s.trail && s.trail.length > 1) {
    const n = s.trail.length;
    s.trail.forEach((p, i) => { const [x, y] = P(p.x, p.y); ctx.globalAlpha = .25 + .75 * i / n; ctx.fillStyle = Math.abs(p.v) < .05 ? '#ffd23f' : p.v > 0 ? COL.up : COL.down; ctx.beginPath(); ctx.arc(x, y, (2.2 + 1.6 * i / n) * k, 0, 7); ctx.fill() });
    ctx.globalAlpha = 1;
    const last = s.trail[n - 1], [x, y] = P(last.x, last.y);
    ctx.strokeStyle = COL.up; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(x, y, 11 * k, 0, 7); ctx.stroke();
  }
  // arco do ângulo da articulação principal
  const j = ELBOW_EX.includes(s.ex) || s.ex === 'backlever' || s.ex === 'parada-mao' ? [s.idx.sh, s.idx.el, s.idx.wr] : [s.idx.hip, s.idx.kn, [27, 28][s.idx.kn - 25]];
  if (s.a != null && j.every(i => (lm[i].visibility ?? 0) > .45)) {
    const [ax, ay] = P(lm[j[0]].x, lm[j[0]].y), [bx, by] = P(lm[j[1]].x, lm[j[1]].y), [cx, cy] = P(lm[j[2]].x, lm[j[2]].y);
    let a0 = Math.atan2(ay - by, ax - bx), a1 = Math.atan2(cy - by, cx - bx); let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const R = 26 * k; ctx.save(); ctx.fillStyle = '#ffffff22'; ctx.strokeStyle = '#ffffffdd'; ctx.lineWidth = 2 * k;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.arc(bx, by, R, a0, a0 + d, d < 0); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(bx, by, R, a0, a0 + d, d < 0); ctx.stroke(); ctx.restore();
  }
  // pescoço: ombro → orelha, na cor da avaliação da cabeça
  const hm = s.metrics.find(m => m.at === 'head');
  if (hm && hm.st) { const E = [7, 8].filter(i => (lm[i].visibility ?? 0) > .35); if (E.length) { const ex2 = E.reduce((a, i) => a + lm[i].x, 0) / E.length, ey2 = E.reduce((a, i) => a + lm[i].y, 0) / E.length, sx = (lm[11].x + lm[12].x) / 2, sy = (lm[11].y + lm[12].y) / 2;
    ctx.save(); ctx.strokeStyle = COL[hm.st] || COL.info; ctx.lineWidth = 4 * k; ctx.lineCap = 'round'; ctx.shadowColor = '#000a'; ctx.shadowBlur = 4 * k; ctx.beginPath(); ctx.moveTo(...P(sx, sy)); ctx.lineTo(...P(ex2, ey2)); ctx.stroke();
    ctx.fillStyle = COL[hm.st] || COL.info; ctx.beginPath(); ctx.arc(...P(ex2, ey2), 5 * k, 0, 7); ctx.fill(); ctx.restore() } }
  // marcadores numerados
  const anchor = at => {
    const L = i => [lm[i].x, lm[i].y];
    if (at === 'kn') return L(s.idx.kn); if (at === 'knees') return L(s.idx.kn === 25 ? 26 : 25); if (at === 'el') return L(s.idx.el); if (at === 'sh' || at === 'bar') return at === 'bar' && s.trail && s.trail.length ? [s.trail[s.trail.length - 1].x, s.trail[s.trail.length - 1].y] : L(s.idx.sh);
    if (at === 'hip') return L(s.idx.hip); if (at === 'uarm') return [(lm[s.idx.sh].x + lm[s.idx.el].x) / 2, (lm[s.idx.sh].y + lm[s.idx.el].y) / 2];
    if (at === 'torso') return [(lm[11].x + lm[12].x + lm[23].x + lm[24].x) / 4, (lm[11].y + lm[12].y + lm[23].y + lm[24].y) / 4];
    if (at === 'back' && s.backPts) { const p = s.backPts[s.backPts.length >> 1]; return [p.x, p.y] }
    if (at === 'head') { const E = [7, 8].filter(i => (lm[i].visibility ?? 0) > .35); return E.length ? [E.reduce((a, i) => a + lm[i].x, 0) / E.length, E.reduce((a, i) => a + lm[i].y, 0) / E.length] : null }
    return null;
  };
  const used = [];
  for (const m of s.metrics) {
    const a = anchor(m.at); if (!a) continue;
    let [x, y] = P(a[0], a[1]); x += 22 * k; y -= 16 * k;
    for (const u of used) if (Math.hypot(u[0] - x, u[1] - y) < 26 * k) y += 28 * k;
    used.push([x, y]);
    const col = COL[m.st] || COL.info;
    ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = '#000a'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.arc(x, y, 11 * k, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.font = `800 ${13 * k}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; if (flip) { ctx.translate(x, 0); ctx.scale(-1, 1); ctx.translate(-x, 0) } ctx.fillStyle = '#111'; ctx.fillText(String(m.n), x, y + .5 * k); ctx.restore();
  }
}

/* ---------- painel ao vivo ---------- */
let lastPanel = 0;
function leverPanel(s, hold, kind = 'backlever') {
  const H = HOLDS[kind] || HOLDS.backlever, LD = H.ladder, L = s && s[H.key], cur = hold && hold.active ? hold.variant : L && L.ok ? L.variant : null, last = hold && hold.last;
  const short = { tuckav: 'Tuck av.', uma: kind === 'parada-mao' ? 'Stag' : '1 perna', tuck: 'Tuck', straddle: 'Straddle', full: 'Full', reta: 'Reta' };
  return `<div class="cp-h"><b>${H.name}</b>${last ? `<span class="cp-score ${scoreCls(last.score)}">${last.score ?? '—'}<small>/100</small></span>` : ''}</div>
    <div class="cp-sub">${cur ? holdName(kind, cur) : 'entre na posição'}${s ? (s.backPts ? ' · vista lateral' : '') : ''}</div>
    <div class="cp-ph" style="grid-template-columns:repeat(${LD.length},1fr)">${LD.map(([k, l]) => `<i class="${cur === k ? 'on' : ''}" title="${l}">${short[k] || l}</i>`).join('')}</div>
    <div class="cp-v"><span class="num">${hold && hold.active ? num(hold.secs, 1) : last ? num(last.dur, 1) : '0'}</span><span><b>s</b><small>${hold && hold.active ? 'segurando' : last ? 'última posição' : 'parado'}</small></span></div>
    ${s && s.metrics ? `<div class="cp-m">${s.metrics.map(m => `<div><i class="${m.st || 'info'}">${m.n}</i><span>${m.label}</span><b class="${m.st || ''}">${m.txt}</b></div>`).join('')}</div>` : ''}
    ${last ? `<div class="cp-cue ${last.cueSt}">${esc(last.cue)}</div>` : ''}`;
}
function panel(el, s, set, open, auto, force = false, hold = null) {
  if (!el) return;
  const t = performance.now(); if (!force && t - lastPanel < 120) return; lastPanel = t;
  const ex = (s && s.ex) || (set && set.ex) || null; if (!open && hold && hold.last && (!set || set.hold)) { el.innerHTML = `<div class="cp-mini"><span class="cp-score ${scoreCls(hold.last.score)}">${hold.last.score ?? '—'}</span><span class="cp-cue ${hold.last.cueSt}">${esc(hold.last.cue)}</span></div>`; return }
  const reps = set ? set.reps.filter(r => r.qa) : [], last = reps[reps.length - 1], qa = last && last.qa;
  const name = ex ? ({ squat: 'Agachamento', jump: 'Agach. com salto', legpress: 'Leg press', bench: 'Supino', curl: 'Rosca direta' }[ex]) : (auto ? 'Automático' : '');
  if (!open) {
    el.innerHTML = qa ? `<div class="cp-mini"><span class="cp-score ${scoreCls(qa.score)}">${qa.score ?? '—'}</span><span class="cp-cue ${qa.cueSt}">${esc(qa.cue)}</span></div>` : '';
    return;
  }
  if (HOLDS[ex] || (hold && hold.active)) { el.innerHTML = leverPanel(s, hold, hold ? hold.kind : ex); return }
  const ph = ex ? PH[ex] : null, v = s ? s.v : 0;
  el.innerHTML = `
    <div class="cp-h"><b>${esc(name || 'Coach')}</b>${qa ? `<span class="cp-score ${scoreCls(qa.score)}">${qa.score ?? '—'}<small>/100</small></span>` : ''}</div>
    <div class="cp-sub">${s ? (s.backPts ? 'vista lateral' : s.frontal ? 'vista de frente' : 'vista diagonal') : 'procurando você'}${set ? ' · rep ' + set.reps.length : ''}</div>
    ${ph ? `<div class="cp-ph">${ph.map((p, i) => `<i class="${s && s.phase === i ? 'on' : ''}">${p}</i>`).join('')}</div>` : ''}
    ${reps.length ? `<div class="cp-reps">${reps.slice(-4).map(r => `<span class="${r === last ? 'on' : ''}"><small>rep ${r.qa.n}</small><b class="${scoreCls(r.qa.score)}">${r.qa.score ?? '—'}</b><em>${r.qa.checks.filter(c => c.st).map(c => `<u class="${c.st}"></u>`).join('')}</em></span>`).join('')}</div>` : ''}
    <div class="cp-v"><span class="num">${num(Math.abs(v), 2)}</span><span><b style="color:${v > .05 ? COL.up : v < -.05 ? COL.down : '#fff'}">${v > .05 ? '▲' : v < -.05 ? '▼' : '•'}</b> m/s<small>${v > .05 ? 'subindo' : v < -.05 ? 'descendo' : 'parado'}</small></span></div>
    ${s && s.metrics ? `<div class="cp-m">${s.metrics.map(m => `<div><i class="${m.st || 'info'}">${m.n}</i><span>${m.label}</span><b class="${m.st || ''}">${m.txt}</b></div>`).join('')}</div>` : ''}
    ${qa ? `<div class="cp-n"><span><small>${concIsClose(qa.ex) ? 'Subida' : 'Subida'}</small>${num(qa.nums.conc, 1)} s</span><span><small>Descida</small>${num(qa.nums.ecc, 1)} s</span><span><small>Pico</small>${num(qa.nums.peak, 2)} m/s</span>${qa.nums.vs1 != null ? `<span><small>vs rep 1</small>${sgn(qa.nums.vs1)}%</span>` : ''}</div>
      <div class="cp-cue ${qa.cueSt}">${esc(qa.cue)}</div>` : ''}`;
}
const scoreCls = v => v == null ? '' : v >= 85 ? 'ok' : v >= 65 ? 'warn' : 'bad';

/* ---------- análise no resumo da série ---------- */
function review(el, set) {
  const reps = set.reps.filter(r => r.qa);
  if (!reps.length) { el.innerHTML = ''; return }
  let sel = el._sel != null && el._sel < reps.length ? el._sel : reps.reduce((w, r, i) => r.qa.score != null && (w < 0 || r.qa.score < reps[w].qa.score) ? i : w, -1);
  if (sel < 0) sel = 0;
  const sc = reps.map(r => r.qa.score).filter(v => v != null), avg = sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null;
  const q = reps[sel].qa;
  el.innerHTML = `<div class="cr">
    <div class="row sp nowrap"><b style="font-size:17px">Análise do coach</b><span class="cr-avg ${scoreCls(avg)}">${avg ?? '—'}<small>/100 média</small></span></div>
    <div class="cr-reps">${reps.map((r, i) => `<button data-q="${i}" class="${i === sel ? 'on' : ''}"><small>rep ${i + 1}</small><b class="${scoreCls(r.qa.score)}">${r.qa.score ?? '—'}</b><em>${r.qa.checks.filter(c => c.st).map(c => `<u class="${c.st}"></u>`).join('')}</em></button>`).join('')}</div>
    ${chartSvg(set, reps, sel)}
    <div class="cr-n">${[[concIsClose(q.ex) ? 'Tempo de subida' : 'Tempo de subida', num(q.nums.conc, 1) + ' s'], ['Tempo de descida', num(q.nums.ecc, 1) + ' s'], [q.ex === 'curl' ? 'Pausa no topo' : 'Pausa no fundo', num(q.nums.pause, 1) + ' s'], ['Velocidade de pico', num(q.nums.peak, 2) + ' m/s'], ['Percurso da carga', num(q.nums.travel) + ' cm'], ['Pico vs rep 1', q.nums.vs1 == null ? '—' : sgn(q.nums.vs1) + '%'], ['Cabeça × tronco', q.nums.head == null ? '—' : sgn(q.nums.head) + '°']].concat(q.nums.jumpH != null ? [['Altura do salto', num(q.nums.jumpH) + ' cm']] : []).map(([l, v]) => `<span><small>${l}</small><b>${v}</b></span>`).join('')}</div>
    <div class="cr-c">${q.checks.map(c => `<div class="${c.st ? '' : 'na'}"><u class="${c.st || 'na'}"></u><span>${c.label}</span><b>${esc(c.value)}</b></div>`).join('')}</div>
    <div class="cp-cue ${q.cueSt}" style="margin-top:2px">${esc(q.cue)}</div>
    <p class="mut small" style="margin:0">Câmera ${q.view}. ${q.view === 'lateral' ? 'De lado dá para ver as costas.' : 'Grave de lado para o coach avaliar também as costas.'} Medidas estimadas pela câmera.</p></div>`;
  el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { el._sel = +b.dataset.q; review(el, set) });
}
function holdReview(el, set) {
  const h = set.hold; if (!h) { el.innerHTML = ''; return }
  const kind = h.kind || set.ex || 'backlever', LD = (HOLDS[kind] || HOLDS.backlever).ladder;
  const cols = { tuck: '#7fd1ff', tuckav: '#38d6ff', uma: '#ffb020', straddle: '#c6f432', full: '#a3e635', reta: '#a3e635' };
  el.innerHTML = `<div class="cr">
    <div class="row sp nowrap"><b style="font-size:17px">Análise do coach</b><span class="cr-avg ${scoreCls(h.score)}">${h.score ?? '—'}<small>/100</small></span></div>
    <div><div style="display:flex;height:12px;border-radius:6px;overflow:hidden">${LD.filter(([k]) => h.by[k]).map(([k]) => `<i style="flex:${h.by[k]};background:${cols[k]}"></i>`).join('')}</div>
      <div class="row mut small" style="gap:10px;margin-top:6px;flex-wrap:wrap">${LD.filter(([k]) => h.by[k]).map(([k, l]) => `<span><b style="color:${cols[k]}">■</b> ${l} ${num(h.by[k], 1)} s</span>`).join('')}</div></div>
    ${h.tl && h.tl.length > 1 ? `<div><div class="mut small" style="margin-bottom:5px">Qualidade ao longo do tempo${h.best ? ` · melhor trecho: <b style="color:var(--ink)">${h.best.score}</b> (${num(h.best.from, 1)}–${num(h.best.to, 1)} s)` : ''}</div>
      <div style="display:flex;gap:2px;height:16px">${h.tl.map(v => `<i style="flex:1;border-radius:3px;background:${v == null ? 'var(--line)' : v >= 85 ? COL.ok : v >= 65 ? COL.warn : COL.bad}" title="${v ?? '—'}"></i>`).join('')}</div>
      <div class="row sp mut small" style="margin-top:3px"><span>0 s</span><span>${num(h.dur, 1)} s</span></div></div>` : ''}
    <div class="cr-n">${[['Tempo', num(h.dur, 1) + ' s'], kind === 'parada-mao' ? ['Corpo × vertical', sgn(h.nums.ang) + '°'] : ['Corpo × horizontal', sgn(h.nums.ang) + '°'], kind === 'parada-mao' ? ['Ombros', num(h.nums.shoulder) + '°'] : ['Quadril', h.nums.line == null ? '—' : num(h.nums.line) + '°'], ['Braços', num(h.nums.elbow) + '°'], ['Cabeça', h.nums.head == null ? '—' : sgn(h.nums.head) + '°'], ['Oscilação', '±' + num(h.nums.sd, 1) + '°']].map(([l, v]) => `<span><small>${l}</small><b>${v}</b></span>`).join('')}</div>
    <div class="cr-c">${h.checks.map(c => `<div class="${c.st ? '' : 'na'}"><u class="${c.st || 'na'}"></u><span>${c.label}</span><b>${esc(c.value)}</b></div>`).join('')}</div>
    <div class="cp-cue ${h.cueSt}">${esc(h.cue)}</div>
    <p class="mut small" style="margin:0">Progressão: ${LD.map(([k, l]) => k === h.variant ? `<b style="color:var(--ink)">${l}</b>` : l).join(' → ')}. Filme de lado, com o corpo inteiro${kind === 'backlever' ? ' e a barra' : ''} no quadro.</p></div>`;
}
function chartSvg(set, reps, sel) {
  const T = set.trace; if (!T || T.t.length < 4) return '';
  const W = 600, H = 150, VH = 46, t0 = T.t[0], t1 = T.t[T.t.length - 1], hmin = Math.min(...T.h), hmax = Math.max(...T.h), vmax = Math.max(.3, ...T.v.map(Math.abs));
  const X = t => (t - t0) / ((t1 - t0) || 1) * W, Y = h => 8 + (1 - (h - hmin) / ((hmax - hmin) || 1)) * (H - VH - 18);
  const d = T.t.map((t, i) => (i ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(T.h[i]).toFixed(1)).join('');
  const r = reps[sel], bands = reps.map((rr, i) => `<rect x="${X(rr.start).toFixed(1)}" y="0" width="${Math.max(2, X(rr.end) - X(rr.start)).toFixed(1)}" height="${H}" fill="${i === sel ? '#7fd1ff22' : 'transparent'}"/><text x="${(X(rr.start) + 4).toFixed(1)}" y="12" font-size="11" fill="currentColor" opacity=".6">${i + 1}</text>`).join('');
  const base = H - VH / 2, bw = Math.max(1.5, W / T.t.length * .8);
  const bars = T.t.map((t, i) => { const v = T.v[i], hh = Math.abs(v) / vmax * (VH / 2 - 2); return `<rect x="${(X(t) - bw / 2).toFixed(1)}" y="${(v > 0 ? base - hh : base).toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" fill="${v > 0 ? COL.up : COL.down}" opacity=".8"/>` }).join('');
  return `<div class="cr-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="color:var(--ink)">${bands}
    <path d="${d} L${W} ${H - VH} L0 ${H - VH} Z" fill="#38d6ff22"/><path d="${d}" fill="none" stroke="#38d6ff" stroke-width="2" vector-effect="non-scaling-stroke"/>
    <line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="currentColor" opacity=".25" vector-effect="non-scaling-stroke"/>${bars}</svg>
    <div class="row sp mut small"><span>Altura da carga</span><span><b style="color:${COL.up}">■</b> subindo <b style="color:${COL.down}">■</b> descendo (m/s)</span></div></div>`;
}

return { back, Live, Hold, lever, handstand, head, LEVER, HAND, HOLDS, holdName, leverName, draw, panel, review, holdReview, scoreCls, COL };
})();
