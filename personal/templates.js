/* ---------- Meus treinos: modelos de treino do personal ---------- */
/* Carregado depois de personal.js: usa app, api, ic, esc, openSheet, closeSheet, toast, busy, showErr, topbar, bindTop. */
const SPLITS = [['ABC', 'A/B/C'], ['Upper/Lower', 'Superior/Inferior'], ['PPL', 'Push/Pull/Legs'], ['Full body', 'Full body'], ['Livre', 'Livre (eu digito)']];
const LETTERS = 'ABCDEF';
function splitDayName(split, i) {
  if (split === 'ABC') return 'Treino ' + LETTERS[i % 6];
  if (split === 'Upper/Lower') return (i % 2 ? 'Inferior' : 'Superior') + (i >= 2 ? ' ' + LETTERS[Math.floor(i / 2)] : ' A');
  if (split === 'PPL') return ['Push', 'Pull', 'Legs'][i % 3];
  if (split === 'Full body') return 'Full body ' + LETTERS[i % 6];
  return '';
}
const exLine = e => e.name + (e.sets ? ' ' + e.sets + 'x' + (e.reps || '') : '');
function parseExLines(text, orig) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
    const m = l.match(/^(.*?)\s+(\d+)\s*[x×]\s*(\S.*?)\s*$/);
    const e = m ? { name: m[1].trim(), sets: +m[2], reps: m[3] } : { name: l, sets: 0, reps: '' };
    const o = (orig || [])[i];
    return o && o.name === e.name ? { ...o, sets: e.sets, reps: e.reps } : e;
  });
}
const tplMeta = t => [t.frequency ? t.frequency + 'x por semana' : '', t.split && t.split !== 'Livre' ? t.split : ''].filter(Boolean).join(' · ');
let tplCache = null;
async function loadTemplates(force) { if (!tplCache || force) tplCache = await api('/plan-templates'); return tplCache; }

async function vTemplates() {
  app.innerHTML = '<div class="shell">' + topbar() + '<div class="narrow"><a class="back" href="#/">' + ic('back') + 'Alunos</a><div class="page-h rise"><h1>Meus <em>treinos</em></h1><p>Modelos prontos pra começar um aluno. Cada aluno recebe uma cópia que você pode ajustar.</p></div><div class="list" id="tplList"><div class="skel"></div><div class="skel"></div></div></div></div>';
  bindTop();
  const my = navId; const list = await loadTemplates(true); if (my !== navId) return;
  const draw = () => {
    $('#tplList').innerHTML = '<button class="btn pri full" id="tplNew">' + ic('plus') + 'Novo modelo</button>' + list.map(t =>
      '<button class="tpl-card rise" data-id="' + t.id + '"><b>' + esc(t.title) + '</b><span class="small mut">' + esc(tplMeta(t)) + '</span>' +
      '<span class="tpl-days">' + t.days.map(d => '<span class="chip">' + esc(d.name) + ' · ' + d.exercises.length + '</span>').join('') + '</span></button>').join('') +
      (list.length ? '' : '<div class="empty"><h3>Nenhum modelo</h3><p>Crie o primeiro e use ao registrar alunos.</p></div>');
    $('#tplNew').onclick = () => tplForm(null, redraw);
    $$('.tpl-card').forEach(b => b.onclick = () => tplForm(list.find(t => String(t.id) === b.dataset.id), redraw));
  };
  const redraw = async () => { list.splice(0, list.length, ...(await loadTemplates(true))); draw(); };
  draw();
}

function tplForm(t, done) {
  const isNew = !t;
  const st = { freq: t ? t.frequency : 3, split: t ? t.split : 'ABC', days: t ? t.days.map(d => ({ name: d.name, text: d.exercises.map(exLine).join('\n'), orig: d.exercises })) : [] };
  const fit = () => { // ajusta o número de dias à frequência e ao nome da divisão
    const n = st.freq || st.days.length || 3;
    while (st.days.length < n) st.days.push({ name: '', text: '', orig: [] });
    st.days.length = Math.max(n, 1);
    st.days.forEach((d, i) => { const nm = splitDayName(st.split, i); if (nm && (!d.touched)) d.name = nm; });
  };
  if (isNew) fit();
  const sync = root => { st.days.forEach((d, i) => { const n = $('#dn' + i, root), x = $('#dx' + i, root); if (n) { if (n.value !== d.name) d.touched = true; d.name = n.value; } if (x) d.text = x.value; }); };
  const render = root => {
    $('#tplDays', root).innerHTML = st.days.map((d, i) => '<div class="tpl-day"><label class="field"><span class="lbl">Dia ' + (i + 1) + '</span><input id="dn' + i + '" value="' + esc(d.name) + '" placeholder="Nome do dia (ex.: Push)" maxlength="40"></label>' +
      '<label class="field"><span class="lbl">Exercícios <span class="opt">· um por linha, ex.: Supino reto com barra 4x8-10</span></span><textarea id="dx' + i + '" rows="5">' + esc(d.text) + '</textarea></label></div>').join('');
  };
  openSheet('<h2>' + (isNew ? 'Novo modelo' : 'Editar modelo') + '</h2><form class="form" id="tplF" novalidate>' +
    '<label class="field"><span class="lbl">Nome</span><input id="tTitle" maxlength="80" placeholder="Ex.: Hipertrofia ABC" value="' + esc(t ? t.title : '') + '"></label>' +
    '<div class="row2"><label class="field"><span class="lbl">Treinos por semana</span><select id="tFreq">' + [2, 3, 4, 5, 6].map(n => '<option value="' + n + '"' + (n === st.freq ? ' selected' : '') + '>' + n + 'x</option>').join('') + '</select></label>' +
    '<label class="field"><span class="lbl">Divisão</span><select id="tSplit">' + SPLITS.map(s => '<option value="' + s[0] + '"' + (s[0] === st.split ? ' selected' : '') + '>' + s[1] + '</option>').join('') + '</select></label></div>' +
    '<div id="tplDays" class="tpl-days-edit"></div>' +
    '<label class="field"><span class="lbl">Observações <span class="opt">· opcional</span></span><textarea id="tNotes" rows="2">' + esc(t ? t.notes : '') + '</textarea></label>' +
    '<p class="err" id="tErr" hidden></p><button class="btn pri full" type="submit">Salvar modelo</button>' + (isNew ? '' : '<button class="btn ghost full" type="button" id="tDel" style="color:var(--bad)">Apagar modelo</button>') + '</form>',
    root => {
      render(root);
      const refit = () => { sync(root); st.freq = +$('#tFreq', root).value; st.split = $('#tSplit', root).value; st.days.forEach(d => { d.touched = false; }); fit(); render(root); };
      $('#tFreq', root).onchange = refit; $('#tSplit', root).onchange = refit;
      $('#tplF', root).onsubmit = async ev => {
        ev.preventDefault(); sync(root); const err = $('#tErr', root); err.hidden = true; const b = ev.target.querySelector('[type=submit]');
        const title = $('#tTitle', root).value.trim(); if (!title) return showErr(err, new Error('Dê um nome ao modelo.'));
        const body = { title, notes: $('#tNotes', root).value, frequency: +$('#tFreq', root).value, split: $('#tSplit', root).value,
          days: st.days.map(d => ({ name: d.name.trim(), exercises: parseExLines(d.text, d.orig) })) };
        busy(b, true);
        try { await api('/plan-templates' + (isNew ? '' : '/' + t.id), { method: isNew ? 'POST' : 'PUT', body }); tplCache = null; closeSheet(); toast('Modelo salvo'); done && done(); }
        catch (e) { busy(b, false); showErr(err, e); }
      };
      const del = $('#tDel', root);
      if (del) del.onclick = async () => { if (!confirm('Apagar este modelo? As fichas dos alunos não mudam.')) return; try { await api('/plan-templates/' + t.id, { method: 'DELETE' }); tplCache = null; closeSheet(); toast('Modelo apagado'); done && done(); } catch (e) { showErr($('#tErr', root), e); } };
    });
}

/* seletor "Começar com qual treino?" do registrar aluno */
async function tplPicker(box) {
  let list = []; try { list = await loadTemplates(); } catch (e) { return; }
  if (!list.length) return;
  box.innerHTML = '<span class="lbl">Começar com qual treino? <span class="opt">· opcional</span></span><div class="tpl-pick" role="radiogroup">' +
    '<label class="tpl-opt"><input type="radio" name="tplPick" value="" checked><span><b>Nenhum por agora</b><span class="small mut">Monto a ficha depois</span></span></label>' +
    list.map(t => '<label class="tpl-opt"><input type="radio" name="tplPick" value="' + t.id + '"><span><b>' + esc(t.title) + '</b><span class="small mut">' + esc(tplMeta(t)) + ' · ' + t.days.length + ' dias</span></span></label>').join('') + '</div>' +
    '<a class="small" href="#/treinos">Ver ou criar meus treinos</a>';
}
const tplPicked = () => { const r = document.querySelector('input[name=tplPick]:checked'); return r && r.value ? r.value : ''; };
