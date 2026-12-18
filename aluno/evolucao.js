/* App do aluno — "Minha evolução": semanas seguidas, treinos por semana e carga por exercício */
(() => {
'use strict';
const AL = window.AL;
const { esc, plural } = AL;

function monday(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
const fmtKg = v => (Math.round(v * 10) / 10).toString().replace('.', ',') + ' kg';

function weekly(events, weeks) {
  const start = monday(new Date()); start.setDate(start.getDate() - (weeks - 1) * 7);
  const out = Array.from({ length: weeks }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i * 7); return { d, n: 0, f: 0, c: 0, min: 0 }; });
  events.forEach(e => {
    if (e.kind !== 'workout') return;
    const i = Math.floor((monday(new Date(e.at)) - start) / (7 * 864e5));
    if (i >= 0 && i < weeks) { const cd = e.detail && e.detail.kind === 'cardio'; out[i].n++; if (cd) { out[i].c++; out[i].min += +e.detail.minutes || 0; } else out[i].f++; }
  });
  return out;
}

function weekStreak(events) {
  const w = weekly(events, 52); let i = w.length - 1, n = 0;
  if (w[i].n === 0) i--; // semana atual ainda pode estar vazia
  for (; i >= 0 && w[i].n > 0; i--) n++;
  return n;
}

function loadSeries(events) {
  const by = new Map();
  events.filter(e => e.kind === 'load_change' && e.detail && typeof e.detail.new_kg === 'number').sort((a, b) => new Date(a.at) - new Date(b.at)).forEach(e => {
    const d = e.detail, s = by.get(d.exercise) || { name: d.exercise, pts: [], last: e.at };
    if (!s.pts.length && typeof d.old_kg === 'number') s.pts.push({ kg: d.old_kg, at: e.at });
    s.pts.push({ kg: d.new_kg, at: e.at }); s.last = e.at; by.set(d.exercise, s);
  });
  return [...by.values()].sort((a, b) => b.pts.length - a.pts.length || new Date(b.last) - new Date(a.last));
}

function spark(pts) {
  const W = 160, H = 34, pad = 3;
  const vs = pts.map(p => p.kg), lo = Math.min(...vs), hi = Math.max(...vs), rng = hi - lo || 1;
  const t0 = new Date(pts[0].at).getTime(), t1 = new Date(pts[pts.length - 1].at).getTime(), tr = t1 - t0 || 1;
  const X = p => pad + (new Date(p.at).getTime() - t0) / tr * (W - pad * 2), Y = p => H - pad - (p.kg - lo) / rng * (H - pad * 2);
  let d = 'M' + X(pts[0]).toFixed(1) + ' ' + Y(pts[0]).toFixed(1);
  for (let i = 1; i < pts.length; i++) d += ' H' + X(pts[i]).toFixed(1) + ' V' + Y(pts[i]).toFixed(1);
  const e = pts[pts.length - 1];
  return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity=".9"/><circle cx="' + X(e).toFixed(1) + '" cy="' + Y(e).toFixed(1) + '" r="3.2" fill="currentColor"/></svg>';
}

AL.evolucaoCard = me => {
  const events = ((me.activity || {}).events) || [];
  const plan = me.active_plan, goal = Math.max(2, Math.min(5, (plan && plan.days && plan.days.length) || 3));
  const w = weekly(events, 8), max = Math.max(goal, ...w.map(x => x.n), 1);
  const avg = w.reduce((t, x) => t + x.n, 0) / w.length, streak = weekStreak(events);
  const series = loadSeries(events);
  if (!events.some(e => e.kind === 'workout') && !series.length) return '';
  const bars = w.map((x, i) => {
    const cur = i === w.length - 1, hf = x.f ? Math.max(4, Math.round(x.f / max * 64)) : 0, hc = x.c ? Math.max(4, Math.round(x.c / max * 64)) : 0;
    return '<div class="bar' + (x.f >= goal ? ' hit' : '') + (cur ? ' cur' : '') + '" title="semana de ' + x.d.getDate() + ' ' + AL.MES[x.d.getMonth()] + ': ' + plural(x.f, 'musculação', 'musculações') + ', ' + plural(x.c, 'cardio', 'cardios') + '"><span class="bn num">' + x.n + '</span><div class="stk">' + (hc ? '<i class="cd" style="--h:' + hc + 'px"></i>' : '') + (hf || !hc ? '<i class="fr" style="--h:' + (hf || 4) + 'px"></i>' : '') + '</div><span class="bl">' + (cur ? 'agora' : x.d.getDate() + '/' + String(x.d.getMonth() + 1).padStart(2, '0')) + '</span></div>';
  }).join('');
  const goalY = Math.round(goal / max * 64), cur = w[w.length - 1], tot8 = w.reduce((t, x) => ({ f: t.f + x.f, c: t.c + x.c, m: t.m + x.min }), { f: 0, c: 0, m: 0 });
  const rows = series.slice(0, 5).map(s => {
    const a = s.pts[0].kg, b = s.pts[s.pts.length - 1].kg, d = b - a;
    return '<div class="lrow"><b class="ln">' + esc(s.name) + '</b><span class="chip ' + (d >= 0 ? 'acc' : '') + '">' + (d >= 0 ? '+' : '') + fmtKg(d).replace(' kg', '') + ' kg</span><div class="ls">' + spark(s.pts) + '<span>' + fmtKg(a) + ' → ' + fmtKg(b) + '<br>' + plural(s.pts.length - 1, 'subida', 'subidas') + '</span></div></div>';
  }).join('');
  return '<section id="evo"><div class="card-h"><div><span class="lbl">Minha evolução</span><div class="sub">Últimas 8 semanas</div></div></div>' +
    '<div class="evo-k"><div><span class="lbl">Sequência</span><span class="num">' + streak + '</span><p>' + (streak === 1 ? 'semana' : 'semanas') + ' com treino</p></div><div><span class="lbl">Média</span><span class="num">' + (Math.round(avg * 10) / 10).toString().replace('.', ',') + '</span><p>treinos por semana</p></div></div>' +
    '<div class="card evo-chart"><div class="wk"><span class="lbl">Esta semana</span><div class="chips"><span class="chip' + (cur.f >= goal ? ' acc' : '') + '">' + plural(cur.f, 'musculação', 'musculações') + '</span><span class="chip warn">' + plural(cur.c, 'cardio', 'cardios') + (cur.min ? ' · ' + cur.min + ' min' : '') + '</span></div><span class="lg"><span><i class="fr"></i>musculação</span><span><i class="cd"></i>cardio</span><span><i class="met"></i>meta atingida</span></span></div>' + '<div class="bars" style="--g:' + goalY + 'px" role="img" aria-label="Treinos por semana nas últimas 8 semanas: ' + w.map(x => x.f + ' de musculação e ' + x.c + ' de cardio').join(', ') + '. Meta semanal de musculação: ' + goal + '">' + bars + '<em class="goal" aria-hidden="true">meta ' + goal + '</em></div>' +
    (rows ? '<div class="lhead"><span class="lbl">Carga por exercício</span></div><div class="loads">' + rows + '</div>' : '') + '</div></section>';
};
})();
