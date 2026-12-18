/* Mock local da API (só com ?mock na URL ou localStorage.pv_mock=1). Serve pra desenhar a interface sem o servidor Go. */
(() => {
  const K = 'pv_mockdb';
  const db = () => JSON.parse(localStorage.getItem(K) || '{"trainers":[],"students":[],"events":[],"anamnese":{},"outbox":[]}');
  const save = d => localStorage.setItem(K, JSON.stringify(d));
  const id = () => Math.random().toString(36).slice(2, 10);
  const code = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
  const fail = (m, s = 400) => { const e = new Error(m); e.status = s; throw e; };
  const view = (d, s) => { const ev = d.events.filter(e => e.sid === s.id && e.kind === 'login'); const wk = Date.now() - 7 * 864e5;
    return { ...s, total_logins: ev.length, logins_last_7d: ev.filter(e => new Date(e.at) > wk).length, last_seen_at: ev.map(e => e.at).sort().pop() || null, has_anamnese: !!d.anamnese[s.id] }; };
  window.pvMock = async (path, method, body, tok) => {
    await new Promise(r => setTimeout(r, 120));
    const d = db(); const me = d.trainers.find(t => t.token === tok);
    let m;
    if (path === '/auth/signup') { if (d.trainers.some(t => t.email === body.email)) fail('Esse e-mail já tem conta.'); const t = { id: id(), email: body.email, password: body.password, name: '', token: id() + id() }; d.trainers.push(t); save(d); return { token: t.token, trainer: { id: t.id, email: t.email, name: '' } }; }
    if (path === '/auth/login') { const t = d.trainers.find(t => t.email === body.email && t.password === body.password); if (!t) fail('E-mail ou senha incorretos.', 401); return { token: t.token, trainer: { id: t.id, email: t.email, name: t.name } }; }
    if (path === '/student/login') { const s = d.students.find(s => s.email === body.email && s.invite_code === body.invite_code); if (!s) fail('E-mail ou código inválido.', 401); d.events.push({ sid: s.id, at: new Date().toISOString(), kind: 'login' }); save(d); return { student: { id: s.id, name: s.name } }; }
    if (!me) fail('não autorizado', 401);
    if (path === '/me') { if (method === 'PUT') { Object.assign(me, body); save(d); } return { id: me.id, email: me.email, name: me.name, cref: me.cref || '', phone: me.phone || '' }; }
    if (path === '/students' && method === 'GET') return d.students.filter(s => s.tid === me.id).map(s => view(d, s));
    if (path === '/students') { const s = { id: id(), tid: me.id, ...body, created_at: new Date().toISOString(), invite_code: code() }; d.students.push(s); d.events.push({ sid: s.id, at: s.created_at, kind: 'created' }); d.outbox.push({ to: s.email, subject: me.name + ' te convidou pro Open Health', body: 'Oi ' + s.name + '!\n\nSeu código de convite é ' + s.invite_code + '.\nEntre em /personal/aluno.html com seu e-mail e o código.' }); save(d); return view(d, s); }
    if (path === '/dev/outbox') return d.outbox;
    if ((m = path.match(/^\/dev\/seed\/(.+)$/))) { const now = Date.now(); for (let i = 0; i < 365; i++) { const p = i < 60 ? .7 : .35; if (Math.random() < p) { const day = now - i * 864e5; d.events.push({ sid: m[1], at: new Date(day - 3600e3 * (1 + Math.random() * 3)).toISOString(), kind: 'login' }); if (Math.random() < .6) d.events.push({ sid: m[1], at: new Date(day - 3600e3 * Math.random()).toISOString(), kind: 'workout' }); } } save(d); return { ok: true }; }
    if (path === '/anamnese/import') { const rows = body.csv.trim().split(/\r?\n/).map(l => l.split(',')); const h = rows[0]; const ei = h.findIndex(x => /e-?mail/i.test(x)); let imported = 0; const unmatched = [];
      rows.slice(1).forEach(r => { const s = d.students.find(s => s.email === (r[ei] || '').trim()); if (!s) return unmatched.push(r[ei]); d.anamnese[s.id] = { answers: h.map((q, i) => ({ question: q, answer: r[i] || '' })), source: 'google_forms_csv', imported_at: new Date().toISOString() }; d.events.push({ sid: s.id, at: new Date().toISOString(), kind: 'anamnese' }); imported++; }); save(d); return { imported, unmatched }; }
    if ((m = path.match(/^\/students\/([^/]+)\/activity/))) { const ev = d.events.filter(e => e.sid === m[1]); const c = {}; ev.forEach(e => { if (e.kind === 'login' || e.kind === 'workout') { const k = e.at.slice(0, 10); c[k] = (c[k] || 0) + 1; } }); return { days: Object.entries(c).map(([date, count]) => ({ date, count })), events: ev.map(e => ({ at: e.at, kind: e.kind })) }; }
    if ((m = path.match(/^\/students\/([^/]+)\/anamnese$/))) { d.anamnese[m[1]] = { answers: body.answers, source: 'manual', imported_at: new Date().toISOString() }; d.events.push({ sid: m[1], at: new Date().toISOString(), kind: 'anamnese' }); save(d); return d.anamnese[m[1]]; }
    if ((m = path.match(/^\/students\/([^/]+)$/))) { const s = d.students.find(s => s.id === m[1]); if (!s) fail('Aluno não encontrado.', 404); return { student: view(d, s), anamnese: d.anamnese[s.id] || null }; }
    fail('rota mock desconhecida: ' + path, 404);
  };
})();
