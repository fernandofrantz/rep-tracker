const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { separarHash, destinoNotificacao, pendenciasAnamnese, dayExercises, dxMove, bindDays, trainedCount, adherence, metricTile, statusSentence, homeActions } = require('./personal.js');

test('separa os parâmetros antes de interpretar a rota', () => {
  assert.deepEqual(separarHash('#/aluno/12/anamnese?foco=pendencias&item=A%2FB'), {
    caminho: '#/aluno/12/anamnese', foco: 'pendencias', item: 'A/B'
  });
  for (const caminho of ['', '#/', '#/treinos', '#/biblioteca/Flex%C3%A3o%3F']) {
    assert.deepEqual(separarHash(caminho), { caminho, foco: null, item: null });
  }
});

test('respeita o alvo do servidor e resolve notificações antigas', () => {
  const video = { kind: 'video_request', student_id: 12, exercise_id: 99 };
  assert.equal(destinoNotificacao({ ...video, alvo: { hash: '#/biblioteca/4' } }), '#/biblioteca/4');
  assert.equal(destinoNotificacao({ ...video, dados: { exercise_id: 47, exercise: 'Outro' } }), '#/biblioteca/47');
  assert.equal(destinoNotificacao({ ...video, dados: { exercise_id: null, exercise: 'Flexão A/B?' } }), '#/biblioteca/Flex%C3%A3o%20A%2FB%3F');
  assert.equal(destinoNotificacao(video), '#/biblioteca');
  assert.equal(destinoNotificacao({ kind: 'checkin', student_id: 12 }), '#/aluno/12/checkins');
  assert.equal(destinoNotificacao({ kind: 'peso', student_id: 12 }), '#/aluno/12/corpo');
  assert.equal(destinoNotificacao({ kind: 'outro', student_id: 12 }), '#/aluno/12');
  assert.equal(destinoNotificacao({ kind: 'outro' }), '#/');
});

test('push sem título usa Open Health', async () => {
  const eventos = {};
  const self = {
    addEventListener: (tipo, fn) => { eventos[tipo] = fn; },
    registration: { showNotification: async titulo => titulo }
  };
  runInNewContext(readFileSync(__dirname + '/sw.js', 'utf8'), { self, URL });
  const titulo = await new Promise(resolve => eventos.push({ waitUntil: resolve }));
  assert.equal(titulo, 'Open Health');
});

test('o clique no push só abre caminhos internos do personal', async () => {
  const eventos = {};
  const self = {
    location: { origin: 'https://exemplo.test' },
    addEventListener: (tipo, fn) => { eventos[tipo] = fn; },
    clients: { matchAll: async () => [], openWindow: url => url }
  };
  runInNewContext(readFileSync(__dirname + '/sw.js', 'utf8'), { self, URL });
  const abrir = url => new Promise(resolve => eventos.notificationclick({
    notification: { close() {}, data: { url } }, waitUntil: resolve
  }));
  const interno = '/personal/#/aluno/12/anamnese?foco=alertas';
  assert.equal(await abrir(interno), interno);
  for (const url of [undefined, '//outro.test', 'https://outro.test/personal/', '/personal/../fora', '/personal/%2e%2e/fora']) {
    assert.equal(await abrir(url), '/personal/');
  }
});

test('agrupa só as perguntas pendentes e indica quando a anamnese está completa', () => {
  const secoes = [
    { titulo: 'Saúde', itens: [{ pergunta: 'Dor?', resposta: 'Não' }, { pergunta: 'Lesão?', resposta: '' }] },
    { titulo: 'Rotina', itens: [{ pergunta: 'Sono < 8h?', resposta: '' }] }
  ];
  const html = pendenciasAnamnese(secoes, 2);
  assert.match(html, /Faltam responder 2 perguntas.*Saúde.*Lesão.*Rotina.*Sono &lt; 8h/);
  assert.doesNotMatch(html, /Dor/);
  assert.match(pendenciasAnamnese([], 0), /Anamnese completa/);
});

test('abre dias em texto, listas mistas e dias vazios sem alterar o modelo', () => {
  const lines = ' Supino reto 4x8-10\n\n Remada 3 × 12\n Prancha ';
  const expected = [{ name: 'Supino reto', sets: 4, reps: '8-10' }, { name: 'Remada', sets: 3, reps: '12' }, { name: 'Prancha', sets: 0, reps: '' }];
  for (const day of [{ text: lines }, { texto: lines }, { exercises: lines }, { exercises: lines.split('\n') }]) {
    assert.deepEqual(dayExercises(day), expected);
  }
  assert.deepEqual(dayExercises({}), []);
  const e = { name: 'Livre', notes: 'Pausar', rest_s: 45 };
  const mixed = dayExercises({ exercises: [lines, e] });
  assert.deepEqual(mixed, [...expected, e]);
  mixed.at(-1).notes = '';
  assert.equal(e.notes, 'Pausar');
});

test('sincroniza os campos antes de mover um exercício no dia', () => {
  const days = [{ name: 'A', exercises: [{ name: 'Remada', rest_s: 60 }, { name: 'Barra' }] }];
  const [e, other] = days[0].exercises;
  assert.match(dxMove(e, 0, 0, -1, true), /aria-label="Subir Remada" disabled/);
  assert.match(dxMove(other, 0, 1, 1, true), /aria-label="Descer Barra" disabled/);
  const button = { dataset: { d: '0', x: '0', step: '1' } };
  const inputs = Object.entries({ sets: '4', reps: '10', load: '20 kg', notes: 'Pausar' })
    .map(([k, value]) => ({ dataset: { k, d: '0', x: '0' }, value }));
  const root = {
    querySelector: () => null,
    querySelectorAll: sel => sel === '.dx-move' ? [button] : sel === '.dx-row [data-k]' ? inputs : []
  };
  bindDays(root, days, () => {});
  button.onclick();
  assert.deepEqual(days[0].exercises, [other, { name: 'Remada', sets: 4, reps: '10', load: '20 kg', notes: 'Pausar', rest_s: 60 }]);
});

test('preserva a ficha e os índices no destino da troca', () => {
  const hash = '#/aluno/12/treino?foco=troca&item=2-3&plan=42';
  assert.deepEqual(separarHash(destinoNotificacao({ kind: 'swap_request', alvo: { hash } })), {
    caminho: '#/aluno/12/treino', foco: 'troca', item: '2-3', plan: '42'
  });
});

test('conta pessoas distintas que treinaram na semana, sem inventar dados ausentes', () => {
  const rows = [3, 1, 0, 2, 0, 0, 5, 0].map((week, id) => ({ id, week }));
  assert.equal(trainedCount(rows), 4);
  assert.equal(trainedCount([...rows, { id: '1', week: 2 }]), 4);
  assert.equal(trainedCount([]), 0);
  assert.equal(trainedCount([{ id: 1, week: null }]), null);
});

test('aderência de quem nunca treinou aparece como travessão e 0% real continua visível', () => {
  const display = (total, pct) => metricTile('Aderência', adherence(total, pct), '%');
  assert.match(display(0, 0), /<b>—<\/b>/);
  assert.match(display(0, 65), /<b>—<\/b>/);
  assert.match(display(3, 0), /<b>0<em>%/);
  assert.match(display(3, null), /<b>—<\/b>/);
  assert.equal(adherence(3, 72.6), 73);
});

test('descreve o ritmo com dias, treinos e meta sem confundir ausência com falta de dados', () => {
  assert.equal(statusSentence({ state: 'sumiu', days: 16 }), 'Sumiu há 16 dias');
  assert.equal(statusSentence({ state: 'novo', week: 0 }), 'Ainda não fez o primeiro treino');
  assert.equal(statusSentence({ state: 'baixa', week: 1, goal: 3 }), '1 de 3 treinos nesta semana');
  assert.equal(statusSentence({ state: 'ok', week: 3 }), 'Treinou 3x nesta semana');
  assert.equal(statusSentence({ state: 'unknown' }), 'Sem dados desta semana');
});

test('prioriza saúde e afastamentos longos, agrupa vídeos e mantém o destino do servidor', () => {
  const students = [
    { id: '1', name: 'Ana', state: 'novo', ins: [] },
    { id: '2', name: 'Luiz', state: 'sumiu', days: 8, ins: [] },
    { id: '3', name: 'Rafael Silva', state: 'sumiu', days: 16, ins: [{ kind: 'stopped' }] },
    { id: '4', name: 'Lia', state: 'ok', ins: [{ kind: 'anamnese_flag', title: 'Alerta' }, { kind: 'dor_relatada', alvo: { hash: '#/aluno/4/checkins?foco=dor' } }] }
  ];
  const video = { kind: 'video_request', student_id: 2, dados: { exercise: 'Remada', exercise_id: 17 } };
  const actions = homeActions(students, [{ ...video, id: 9 }, { ...video, id: 8 }, { ...video, id: 7, lida: true, dados: { exercise: 'Barra' } }]);
  assert.deepEqual(actions.map(a => a.tone), ['hot', 'hot', 'hot', 'warm', 'plain']);
  assert.equal(actions[0].hash, '#/aluno/4/checkins?foco=dor');
  assert.equal(actions[1].title, 'Rafael sumiu há 16 dias');
  assert.equal(actions[4].hash, '#/biblioteca/17');
  assert.equal(actions[4].notificationId, '9');
});

const { anamnesePendingText, storyText, anamneseSource, alunoLink, tplList, planSaveTarget } = require('./personal.js');
const personalSrc = readFileSync(require('node:path').join(__dirname, 'personal.js'), 'utf8');

test('aba Treino do aluno aplica modelo e cria ficha nova (vazia ou com ficha)', () => {
  // botões presentes no estado vazio e no cabeçalho quando já existe ficha
  assert.match(personalSrc, /id="applyTpl"/);
  assert.match(personalSrc, /id="newPlan"/);
  assert.match(personalSrc, /pl\.length \? '<div class="btnrow plan-acts"><button class="btn sm pri" type="button" id="applyTpl"/);
  assert.match(personalSrc, /plan-empty[\s\S]*id="applyTpl"[\s\S]*id="newPlan"/);
  assert.match(personalSrc, /applyBtn\.onclick = \(\) => applyTemplateSheet\(s, backToTreino\)/);
  assert.match(personalSrc, /newPlanBtn\.onclick = \(\) => tplForm\(null, .*true, s\.id\)/);
  // aplicar modelo usa POST /plan-templates/:id/apply com o aluno
  assert.match(personalSrc, /'\/plan-templates\/' \+ encodeURIComponent\(b\.dataset\.id\) \+ '\/apply', \{ method: 'POST', body: \{ student_id: s\.id \} \}/);
  assert.match(personalSrc, /toast\('Ficha aplicada pra ' \+ first\)/);
  assert.match(personalSrc, /Criar primeiro modelo/);
  assert.match(personalSrc, /Criar ficha do zero/);
  // destinos de gravação
  assert.deepEqual(planSaveTarget(true, null, 180), { path: '/students/180/plans', method: 'POST' });
  assert.deepEqual(planSaveTarget(true, { id: 7 }, 180), { path: '/plans/7', method: 'PUT' });
  assert.deepEqual(planSaveTarget(false, null), { path: '/plan-templates', method: 'POST' });
  assert.deepEqual(planSaveTarget(false, { id: 3 }), { path: '/plan-templates/3', method: 'PUT' });
  assert.deepEqual(tplList([{ id: 1 }]), [{ id: 1 }]);
  assert.deepEqual(tplList({ templates: [{ id: 2 }] }), [{ id: 2 }]);
  assert.deepEqual(tplList(null), []);
});

test('anamnese enviada e aguardando resposta aparece no Resumo e na aba Anamnese', () => {
  const missing = { kind: 'anamnese_missing', severity: 'warn', title: 'Anamnese pendente', detail: 'Ainda não há anamnese. Importe o CSV ou preencha o formulário.' };
  const stats = { state: 'novo' };
  assert.equal(storyText(missing, null, 'Paulo Silva', { title: 'Avaliação inicial' }, stats), 'Anamnese enviada para Paulo (Avaliação inicial) · aguardando resposta no app.');
  assert.equal(storyText(missing, null, 'Paulo', null, stats), 'Anamnese pronta para Paulo responder no app · aguardando resposta.');
  assert.doesNotMatch(storyText(missing, null, 'Paulo', null, stats), /Importe o CSV/);
  // com anamnese respondida, mantém o texto do insight
  assert.equal(storyText({ kind: 'streak', detail: 'Treinou 3x' }, { answers: [] }, 'Paulo', null, stats), 'Treinou 3x');
  // alerta mais grave continua tendo prioridade
  assert.equal(storyText({ kind: 'stopped', severity: 'bad', detail: 'Sumiu há 10 dias' }, null, 'Paulo', null, stats), 'Sumiu há 10 dias');
  assert.equal(anamnesePendingText('', null), 'Anamnese pronta para o aluno responder no app · aguardando resposta.');
  // aba Anamnese: banner de status + link + trocar formulário
  assert.match(personalSrc, /: anamneseWaiting\(s\)\)/);
  assert.match(personalSrc, /Anamnese enviada pro aluno · aguardando resposta/);
  assert.match(personalSrc, /id="copyAlunoLink">Copiar link pro aluno/);
  assert.match(personalSrc, /href="#\/anamnese">Trocar formulário/);
  assert.doesNotMatch(personalSrc, /Sem anamnese ainda\./);
  assert.equal(alunoLink({ invite_code: 'AB12', email: 'paulo@openhealth.app' }, 'https://x.test'), 'https://x.test/aluno/?codigo=AB12&email=paulo%40openhealth.app');
  assert.equal(alunoLink({ email: 'p@x' }, 'https://x.test'), 'https://x.test/aluno/');
  // selo de origem
  assert.equal(anamneseSource({ source: 'aluno' }).label, 'Respondida pelo aluno');
  assert.equal(anamneseSource({ source: 'csv' }).label, 'Importada do Google Forms');
  assert.equal(anamneseSource({ source: 'manual' }).label, 'Preenchida por você');
});

const { libPreview, exSummary, intercalateExercises, removeIntercalated, isIntercalated } = require('./personal.js');

test('prévia da biblioteca abre ao focar a busca e filtra ao digitar', () => {
  const lib = Array.from({ length: 14 }, (_, i) => ({ name: 'Exercício ' + i, grupo: i % 2 ? 'Peito' : 'Costas' }));
  const pv = libPreview(lib, '');
  assert.equal(pv.hits.length, 10);
  assert.equal(pv.custom, false);
  assert.equal(libPreview(lib, 'peito').hits.length, 6);
  assert.ok(libPreview(lib, 'peito').hits.every(x => x.grupo === 'Peito'));
  assert.equal(libPreview(lib, 'Bicicleta').custom, true);
  assert.match(personalSrc, /q\.onfocus = show; q\.onclick = show;/);
  assert.match(personalSrc, /q\.oninput = show;/);
  assert.match(personalSrc, /_dxCloseRes/);
});

test('cartões de exercício recolhidos preservam séries, reps, carga e observação', () => {
  assert.equal(exSummary({ sets: 3, reps: '10', load: '20 kg' }), '3×10 · 20 kg');
  assert.equal(exSummary({ sets: 1, reps: '2 min' }), '1×2 min');
  // recolhido: sem inputs; expandido: inputs com data-k
  assert.match(personalSrc, /open \? '<div class="dx-body">/);
  assert.match(personalSrc, /class="dx-row' \+ \(open \? ' open' : ' collapsed'\)/);
  assert.match(personalSrc, /dx-collapse/);
  // syncDays ignora linhas recolhidas (sem inputs) e mantém os valores no objeto
  assert.match(personalSrc, /const e = days\[\+x\.dataset\.d\]\?\.exercises\[\+x\.dataset\.x\]; if \(e\)/);
  // exercício novo abre expandido; flags internas não vão pro servidor
  assert.match(personalSrc, /_open: true/);
  assert.match(personalSrc, /exercises\.map\(\(\{ _open, _inter, \.\.\.e \}\) => e\)/);
});

test('intercalar exercício depois de cada exercício e remover intercalados', () => {
  const base = [{ name: 'A' }, { name: 'B' }, { name: 'C' }];
  const bike = { name: 'Bicicleta', sets: 1, reps: '2 min' };
  const r1 = intercalateExercises(base, bike);
  assert.deepEqual(r1.list.map(e => e.name), ['A', 'Bicicleta', 'B', 'Bicicleta', 'C', 'Bicicleta']);
  assert.equal(r1.added, 3);
  assert.equal(r1.list[1].reps, '2 min');
  // clicar de novo não duplica
  const r2 = intercalateExercises(r1.list, bike);
  assert.equal(r2.added, 0);
  assert.equal(r2.list.length, 6);
  // remover (na sessão, pela marca interna)
  assert.deepEqual(removeIntercalated(r1.list, 'Bicicleta').map(e => e.name), ['A', 'B', 'C']);
  // depois de salvar/recarregar a marca some: detecta pelo padrão
  const reloaded = r1.list.map(({ _inter, ...e }) => e);
  assert.equal(isIntercalated(reloaded, 'bicicleta'), true);
  assert.deepEqual(removeIntercalated(reloaded, 'Bicicleta').map(e => e.name), ['A', 'B', 'C']);
  assert.deepEqual(removeIntercalated(base, 'Bicicleta').map(e => e.name), ['A', 'B', 'C']);
  assert.deepEqual(intercalateExercises([], bike).list, []);
  assert.match(personalSrc, /id="interApply">Aplicar intercalado/);
  assert.match(personalSrc, /id="interRemove">Remover intercalados/);
  assert.match(personalSrc, /<option value="all">Todos os dias<\/option>/);
});
