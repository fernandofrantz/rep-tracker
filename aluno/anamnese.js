/* App do aluno — anamnese por seções (modelo do treinador, senão o padrão) */
(() => {
'use strict';
const AL = window.AL;
const { $, esc, ic, api, toast, plural } = AL;
let S = null; // { tpl, answers: {pergunta: resposta}, sec, done }

const dKey = () => 'rt_aluno_anamnese_' + ((AL.state.me && AL.state.me.student && AL.state.me.student.id) || '0');
const isoToBr = v => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : v || ''; };
const brToIso = v => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
const secTitle = t => String(t || '').replace(/^\d+\.\s*/, '');
const dateBr = iso => { const d = new Date(iso); return d.getDate() + ' ' + AL.MES[d.getMonth()]; };

AL.anamneseCard = () => {
  const an = AL.state.an;
  if (!an) return '';
  if (!an.done) {
    const sections = an.template.sections.length, qs = an.template.sections.reduce((t, s) => t + s.questions.length, 0);
    return '<section class="card rise" style="--k:4"><div class="card-h"><div><span class="lbl">Anamnese</span><h3 style="margin-top:6px;font-size:20px">Conta teu histórico pro teu personal</h3></div><span class="chip warn"><i class="dot"></i>Pendente</span></div>' +
      '<p class="mut" style="font-size:14px;margin-bottom:14px">São ' + plural(sections, 'seção', 'seções') + ' rápidas (uns 8 minutos). Teu personal monta o treino com base nelas, e as respostas ficam salvas no teu histórico.</p>' +
      '<button class="btn full" id="anStart">Preencher anamnese</button></section>';
  }
  return '<section class="card rise" style="--k:4"><div class="export"><span class="ico-wrap">' + ic('clip') + '</span><div style="flex:1"><b>Anamnese respondida</b><p>' + plural(an.answers.length, 'resposta', 'respostas') + ' · ' + dateBr(an.answered_at) + '</p></div><button class="btn sm" id="anStart">Revisar</button></div></section>';
};
AL.bindAnamnese = () => { const b = $('#anStart'); if (b) b.onclick = AL.openAnamnese; };

AL.openAnamnese = () => {
  const an = AL.state.an; if (!an) return;
  const saved = (() => { try { return JSON.parse(localStorage.getItem(dKey()) || 'null'); } catch { return null; } })();
  const answers = {};
  an.answers.forEach(a => { answers[a.question] = a.answer; });
  const pre = an.prefill || {};
  const secs = an.template.sections;
  secs.forEach(s => s.questions.forEach(q => {
    if (answers[q.question]) return;
    const l = q.question.toLowerCase();
    if (l.startsWith('nome completo') && pre.name) answers[q.question] = pre.name;
    else if (l.startsWith('data de nascimento') && pre.birthdate) answers[q.question] = isoToBr(pre.birthdate);
    else if (l.startsWith('telefone') && pre.phone) answers[q.question] = pre.phone;
    else if (l.includes('mail') && pre.email) answers[q.question] = pre.email;
  }));
  if (saved && saved.answers) Object.assign(answers, saved.answers);
  // Peso e altura já vindos de "Peso e medidas": não pergunta de novo e manda junto.
  const B = (AL.ex && AL.ex.metrics.basics) || {}, skip = new Set();
  secs.forEach(sc => sc.questions.forEach(q => {
    const l = q.question.toLowerCase();
    if (/^peso atual/.test(l) && B.weight_kg) { answers[q.question] = String(B.weight_kg).replace('.', ','); skip.add(q.question); }
    if (/^altura/.test(l) && B.height_cm) { answers[q.question] = String(Math.round(B.height_cm)); skip.add(q.question); }
  }));
  S = { skip, tpl: an.template, answers, sec: saved && Number.isInteger(saved.sec) ? Math.min(saved.sec, secs.length - 1) : 0, errs: new Set() };
  const el = document.createElement('div'); el.className = 'flow'; el.id = 'flow'; document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  drawSection(true);
};

function closeFlow() { const f = $('#flow'); if (f) { f.classList.add('out'); setTimeout(() => f.remove(), 280); } document.body.style.overflow = ''; S = null; }
function persist() { try { localStorage.setItem(dKey(), JSON.stringify({ answers: S.answers, sec: S.sec })); } catch {} }

const vis = sec => sec.questions.map((q, i) => ({ q, i })).filter(o => !S.skip.has(o.q.question));

function field(q, i) {
  const v = S.answers[q.question] || '', id = 'q' + i, opts = q.options || [];
  const t = q.type;
  let body = '';
  if (t === 'múltipla escolha') {
    body = '<div class="opts" role="radiogroup">' + opts.map(o => '<button type="button" class="opt' + (v === o ? ' on' : '') + '" role="radio" aria-checked="' + (v === o) + '" data-q="' + i + '" data-v="' + esc(o) + '">' + esc(o) + '</button>').join('') + '</div>';
  } else if (t === 'caixas de seleção') {
    const sel = v ? v.split(', ') : [];
    body = '<div class="opts">' + opts.map(o => '<button type="button" class="opt' + (sel.includes(o) ? ' on' : '') + '" role="checkbox" aria-checked="' + sel.includes(o) + '" data-q="' + i + '" data-v="' + esc(o) + '" data-multi="1">' + esc(o) + '</button>').join('') + '</div>';
  } else if (t === 'escala linear') {
    body = '<div class="scale' + (opts.length <= 6 ? ' few' : '') + '" role="radiogroup">' + opts.map(o => '<button type="button" class="sc' + (v === o ? ' on' : '') + '" role="radio" aria-checked="' + (v === o) + '" data-q="' + i + '" data-v="' + esc(o) + '">' + esc(o) + '</button>').join('') + '</div>';
  } else if (t === 'lista suspensa') {
    body = '<select class="in" id="' + id + '" data-q="' + i + '"><option value="">Selecione</option>' + opts.map(o => '<option' + (v === o ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>';
  } else if (t === 'parágrafo') {
    body = '<textarea class="in" id="' + id + '" data-q="' + i + '" rows="3" placeholder="Escreve aqui">' + esc(v) + '</textarea>';
  } else if (t === 'data') {
    body = '<input class="in" id="' + id + '" data-q="' + i + '" data-date="1" type="date" value="' + esc(brToIso(v)) + '">';
  } else if (t === 'hora') {
    body = '<input class="in" id="' + id + '" data-q="' + i + '" type="time" value="' + esc(v) + '">';
  } else {
    const l = q.question.toLowerCase();
    const mode = /altura|peso|quantas|quantos|horas|dias/.test(l) ? 'decimal' : l.includes('mail') ? 'email' : l.startsWith('telefone') ? 'tel' : 'text';
    body = '<input class="in" id="' + id + '" data-q="' + i + '" inputmode="' + mode + '" value="' + esc(v) + '" autocomplete="off">';
  }
  const bad = S.errs.has(q.question);
  return '<div class="q' + (bad ? ' bad' : '') + '" data-qi="' + i + '"><label class="ql"' + (/^(texto|parágrafo|data|hora|lista)/.test(t) ? ' for="' + id + '"' : '') + '>' + esc(q.question) + (q.required ? '<span class="req" aria-label="obrigatória"> *</span>' : '') + '</label>' + body + (bad ? '<p class="qe">Falta responder essa pra continuar.</p>' : '') + '</div>';
}

function drawSection(first) {
  const f = $('#flow'); if (!f) return;
  const secs = S.tpl.sections, sec = secs[S.sec], n = secs.length, last = S.sec === n - 1;
  const answered = secs.reduce((t, s) => t + s.questions.filter(q => S.answers[q.question]).length, 0);
  const total = secs.reduce((t, s) => t + s.questions.length, 0);
  f.innerHTML = '<div class="flow-in"><header class="flow-top"><button class="iconbtn" id="fx" aria-label="Fechar">' + ic('x') + '</button><div class="flow-c"><span class="lbl">Seção ' + (S.sec + 1) + ' de ' + n + '</span><span class="flow-n">' + answered + ' de ' + total + ' respondidas</span></div></header>' +
    '<div class="steps" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + (S.sec + 1) + '">' + secs.map((_, i) => '<i class="' + (i < S.sec ? 'done' : i === S.sec ? 'cur' : '') + '"></i>').join('') + '</div>' +
    '<main class="flow-body' + (first ? ' rise' : '') + '"><h1>' + esc(secTitle(sec.title)) + '</h1>' + (sec.intro ? '<p class="mut">' + esc(sec.intro) + '</p>' : '') + '<div class="qs">' + vis(sec).map(o => field(o.q, o.i)).join('') + '</div>' + (vis(sec).length < sec.questions.length ? '<p class="skipn">' + ic('check') + ' Peso e altura já vieram das tuas medidas.</p>' : '') + '</main>' +
    '<footer class="flow-dock"><div class="in2">' + (S.sec > 0 ? '<button class="btn" id="fb">Voltar</button>' : '') + '<button class="btn pri" id="fn" style="flex:1">' + (last ? 'Enviar anamnese' : 'Continuar') + '</button></div></footer></div>';
  f.scrollTop = 0; const body = f.querySelector('.flow-in'); if (body) body.scrollTop = 0;
  bindSection();
}

function bindSection() {
  const f = $('#flow'), sec = S.tpl.sections[S.sec];
  $('#fx').onclick = () => { persist(); closeFlow(); toast('Salvei teu progresso neste aparelho.'); };
  f.querySelectorAll('.opt').forEach(b => b.onclick = () => {
    const q = sec.questions[+b.dataset.q], v = b.dataset.v;
    if (b.dataset.multi) {
      const sel = (S.answers[q.question] || '').split(', ').filter(Boolean);
      const i = sel.indexOf(v); if (i >= 0) sel.splice(i, 1); else sel.push(v);
      S.answers[q.question] = sel.join(', ');
      b.classList.toggle('on'); b.setAttribute('aria-checked', b.classList.contains('on'));
    } else {
      S.answers[q.question] = S.answers[q.question] === v ? '' : v;
      b.parentElement.querySelectorAll('.opt').forEach(x => { x.classList.toggle('on', x.dataset.v === S.answers[q.question]); x.setAttribute('aria-checked', x.dataset.v === S.answers[q.question]); });
    }
    clearErr(q); persist();
  });
  f.querySelectorAll('.sc').forEach(b => b.onclick = () => {
    const q = sec.questions[+b.dataset.q]; S.answers[q.question] = b.dataset.v;
    b.parentElement.querySelectorAll('.sc').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    clearErr(q); persist();
  });
  f.querySelectorAll('.in').forEach(inp => inp.oninput = inp.onchange = () => {
    const q = sec.questions[+inp.dataset.q];
    S.answers[q.question] = inp.dataset.date ? isoToBr(inp.value) : inp.value.trim();
    clearErr(q); persist();
  });
  const fb = $('#fb'); if (fb) fb.onclick = () => { S.sec--; persist(); drawSection(); };
  $('#fn').onclick = next;
}

function clearErr(q) { if (S.errs.delete(q.question)) { const el = [...document.querySelectorAll('.q.bad')].find(e => e.querySelector('.ql').textContent.replace(' *', '').trim() === q.question); if (el) { el.classList.remove('bad'); const p = el.querySelector('.qe'); if (p) p.remove(); } } }

async function next() {
  const secs = S.tpl.sections, sec = secs[S.sec];
  const miss = vis(sec).map(o => o.q).filter(q => q.required && !S.answers[q.question]);
  if (miss.length) {
    S.errs = new Set(miss.map(q => q.question)); drawSection();
    const first = document.querySelector('.q.bad'); if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }
  persist();
  if (S.sec < secs.length - 1) { S.sec++; persist(); drawSection(); return; }
  const b = $('#fn'); b.disabled = true; b.textContent = 'Enviando…';
  const answers = [];
  secs.forEach(s => s.questions.forEach(q => { if (S.answers[q.question]) answers.push({ question: q.question, answer: S.answers[q.question] }); }));
  try {
    await api('/student/anamnese', { method: 'POST', body: { answers } });
    try { localStorage.removeItem(dKey()); } catch {}
    // O que ele respondeu de peso/altura volta pra "Peso e medidas" quando ainda não existia lá.
    try {
      const kg = (answers.find(a => /^peso atual/i.test(a.question)) || {}).answer, cm = (answers.find(a => /^altura/i.test(a.question)) || {}).answer;
      const B2 = (AL.ex && AL.ex.metrics.basics) || {};
      const k = parseFloat(String(kg || '').replace(',', '.')), c = parseFloat(String(cm || '').replace(',', '.'));
      if (AL.ex && ((!B2.weight_kg && k > 20 && k < 400) || (!B2.height_cm && c > 90 && c < 250))) await AL.ex.saveMetrics(k > 20 && k < 400 && !B2.weight_kg ? k : (B2.weight_kg || k), c > 90 && c < 250 && !B2.height_cm ? c : null);
    } catch {}
    const f = $('#flow');
    f.innerHTML = '<div class="flow-in"><main class="flow-body done-box"><div class="big-check">' + ic('check') + '</div><h1>Anamnese <em>enviada</em></h1><p class="mut">Valeu! ' + plural(answers.length, 'resposta salva', 'respostas salvas') + '. Teu personal já consegue ver e montar teu treino em cima disso.</p><button class="btn pri" id="fd" style="margin-top:22px">Voltar pro início</button></main></div>';
    $('#fd').onclick = async () => { closeFlow(); await AL.reload(); };
  } catch (e) { b.disabled = false; b.textContent = 'Enviar anamnese'; toast(e.message); }
}
})();
