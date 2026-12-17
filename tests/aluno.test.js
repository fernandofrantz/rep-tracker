// Testes do app do aluno sem navegador: captura (nome → motor da câmera, séries → linha do exercício)
// e Meu corpo (músculos por exercício, recordes). Uso: node --test tests/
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

test('todo exercício de força da biblioteca tem músculo, e o principal bate com o grupo', () => {
  const AL = load('musculos.js');
  const grupo = { Pernas: ['quadriceps', 'posteriores'], Peito: ['peito'], Costas: ['costas'], Ombros: ['ombros'], 'Abdômen': ['abdomen'], 'Bíceps': ['biceps'], 'Tríceps': ['triceps'], 'Glúteos': ['gluteos'], Panturrilha: ['panturrilhas'] };
  for (const x of LIB.filter(x => x.grupo !== 'Cardio')) {
    const m = AL.musFor(x.name);
    assert.ok(m, 'sem músculo: ' + x.name);
    if (x.grupo !== 'Pernas' || !/abdutora/i.test(x.name)) assert.ok(grupo[x.grupo].some(k => m[k] === 1), x.name + ' → ' + JSON.stringify(m));
  }
});

test('séries por músculo e recordes saem dos treinos registrados', () => {
  const AL = load('musculos.js');
  const now = new Date().toISOString(), old = new Date(Date.now() - 20 * 864e5).toISOString();
  const me = { activity: { events: [
    { kind: 'workout', at: now, detail: { exercises_done: [{ name: 'Agachamento livre', sets_done: 4, reps: '8', load: '50 kg' }, { name: 'Supino reto com barra', sets_done: '3', reps: '10', load: '40' }] } },
    { kind: 'workout', at: old, detail: { exercises_done: [{ name: 'Agachamento livre', sets_done: 3, reps: '5', load: '60' }] } },
    { kind: 'checkin', at: now }
  ] } };
  assert.deepEqual({ ...AL.muscleSets(me, 7) }, { quadriceps: 4, gluteos: 4, posteriores: 2, peito: 3, triceps: 1.5, ombros: 1.5 });
  assert.equal(AL.muscleSets(me, 30).quadriceps, 7);
  const r = AL.records(me);
  assert.equal(r[0].name, 'Agachamento livre'); assert.equal(r[0].kg, 60); assert.equal(Math.round(r[0].e1), 70);
  assert.equal(r[1].kg, 40);
  assert.equal(AL.corpoCard({ activity: { events: [] } }), '');
  assert.match(AL.corpoCard(me), /class="bodymap"/);
});
