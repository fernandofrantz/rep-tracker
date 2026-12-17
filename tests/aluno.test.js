// Testes do app do aluno sem navegador: captura (nome → motor da câmera, séries → linha do exercício).
// Uso: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const path = require('node:path');

function load(...files) {
  const win = { AL: { $: () => null, esc: s => String(s), toast() {}, ctx: () => ({}), state: { me: null, done: {} } }, document: { addEventListener() {} }, location: { search: '' } };
  win.window = win;
  for (const f of files) runInNewContext(readFileSync(path.join(__dirname, '..', 'aluno', f), 'utf8'), win, { filename: f });
  return win.AL;
}
const LIB = require('../server/internal/exercises/exercises_lib.json');

test('câmera só aparece pros exercícios que o motor conta', () => {
  const AL = load('captura.js');
  const want = { 'Agachamento livre': 'squat', 'Agachamento no banco': 'squat', 'Agachamento com salto': 'jump', 'Leg press 45°': 'legpress',
    'Supino reto com barra': 'bench', 'Rosca direta': 'curl', 'Flexão de braço': 'flexao', 'Barra fixa': 'barra-fixa', 'Parada de mão': 'parada-mao', 'Back lever': 'backlever',
    'Cadeira flexora': null, 'Mesa flexora': null, 'Elevação pélvica': null, 'Prancha': null, 'Puxada frontal': null };
  for (const [n, k] of Object.entries(want)) assert.equal(AL.camEngine(n), k, n);
  assert.match(AL.camBtn({ name: 'Agachamento livre' }, 2), /data-cam="2"/);
  assert.equal(AL.camBtn({ name: 'Cadeira flexora' }, 0), '');
});

test('séries da câmera viram a linha do exercício', () => {
  const AL = load('captura.js');
  const rep = (min, score) => ({ min, qa: { score } });
  const sets = [{ ex: 'squat', kg: '', reps: [rep(80, 90), rep(85, 80), rep(120, 70)] }, { ex: 'squat', kg: 42.5, reps: [rep(90, 100), rep(95, 90)] }];
  const e = AL.camEntry({ name: 'Agachamento livre', load: '40 kg' }, sets, () => 100, {});
  assert.deepEqual(JSON.parse(JSON.stringify(e)), { name: 'Agachamento livre', sets_done: '2', reps: '2', load: '42.5', cam: { reps: [3, 2], valid: 4, score: 88 } });
  // sem carga na câmera: mantém a que o aluno já digitou, senão a da ficha
  assert.equal(AL.camEntry({ name: 'A', load: '40' }, [{ ex: 'squat', reps: [rep(80)] }], () => 100, { load: '45' }).load, '45');
  assert.equal(AL.camEntry({ name: 'A', load: '40' }, [{ ex: 'squat', reps: [rep(80)] }], () => 100).load, '40');
  // posição segurada vira segundos
  const h = AL.camEntry({ name: 'Parada de mão' }, [{ ex: 'parada-mao', hold: { dur: 12.4, score: 80 }, reps: [] }], () => 100);
  assert.equal(h.reps, '12s'); assert.deepEqual(JSON.parse(JSON.stringify(h.cam)), { reps: [], valid: 0, secs: [12], score: 80 });
});
