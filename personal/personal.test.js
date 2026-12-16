const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { separarHash, destinoNotificacao, pendenciasAnamnese, dayExercises, dxMove, bindDays } = require('./personal.js');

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
