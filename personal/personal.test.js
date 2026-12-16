const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { separarHash, destinoNotificacao, pendenciasAnamnese } = require('./personal.js');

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
