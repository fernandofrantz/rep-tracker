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

const alunoDir = path.join(__dirname, '..', 'aluno');
const source = file => readFileSync(path.join(alunoDir, file), 'utf8');

test('paleta e fontes locais do Open Health no app e na captura', () => {
  const colors = { blue: '#2B2EFF', cream: '#FFF4E4', surface: '#FFFFFF', coral: '#FF5B3A', mint: '#A6F4CF', sun: '#FFD84D', ink: '#0D0D12' };
  for (const file of ['aluno.css', 'captura-embed.css']) {
    const css = source(file);
    for (const [token, hex] of Object.entries(colors)) assert.match(css, new RegExp('--' + token + ':\\s*' + hex + ';'));
    assert.match(css, /--disp:\s*Unbounded,/);
    assert.match(css, /--sans:\s*"Inter Tight",/);
    for (const font of ['unbounded', 'inter-tight']) {
      const url = (file === 'aluno.css' ? '' : '/aluno/') + 'assets/fonts/' + font + '.woff2';
      assert.ok(css.includes('url("' + url + '")'), url);
    }
  }
});

test('entrada do aluno tem tema Cobalto, título Open Health e preloads locais', () => {
  const html = source('index.html');
  assert.match(html, /<meta name="theme-color" content="#2B2EFF">/);
  assert.match(html, /<title>[^<]*Open Health[^<]*<\/title>/);
  for (const font of ['unbounded', 'inter-tight']) {
    const url = 'assets/fonts/' + font + '.woff2';
    assert.ok(html.includes('rel="preload" href="' + url + '" as="font"'));
    assert.equal(readFileSync(path.join(alunoDir, url)).toString('ascii', 0, 4), 'wOF2');
  }
});

test('apresentação do aluno sem cores, fontes ou marca antigas', () => {
  const files = require('node:fs').readdirSync(alunoDir, { recursive: true });
  for (const file of files.filter(f => /\.(css|html|js|svg)$/i.test(f))) {
    assert.doesNotMatch(source(file), /#(?:0f1110|161917|22c55e|4ade80|c6f432)|Barlow[ -]Condensed|rep[- ]tracker/i, file);
  }
});

test('evolução separa oito semanas, meta e cardio e usa currentColor no gráfico de carga', () => {
  const win = { document: { readyState: 'loading', querySelector() {}, addEventListener() {} } };
  win.window = win;
  for (const file of ['aluno.js', 'evolucao.js']) runInNewContext(source(file), win);
  const { AL } = win;
  const at = new Date().toISOString();
  const events = [
    { kind: 'workout', at }, { kind: 'workout', at },
    { kind: 'workout', at, detail: { kind: 'cardio', minutes: 20 } },
    { kind: 'load_change', at, detail: { exercise: 'Supino', old_kg: 20, new_kg: 25 } }
  ];
  const html = AL.evolucaoCard({ activity: { events }, active_plan: { days: [{}, {}] } });
  assert.equal(html.match(/class="bar\b/g).length, 8);
  assert.match(html, /class="bar hit cur"[^>]*2 musculações, 1 cardio/);
  assert.match(html, /class="cd" style="--h:/);
  assert.match(html, /class="fr" style="--h:/);
  assert.match(html, /<svg class="spark".*stroke="currentColor".*<circle .*fill="currentColor"/);
  assert.doesNotMatch(html, /#c6f432/i);
});

test('Meu corpo mostra dez grupos, frente e costas e os quatro estados de volume', () => {
  const AL = load('musculos.js');
  const exercises_done = [{ name: 'Agachamento', sets_done: 10 }, { name: 'Supino', sets_done: 3 }];
  const html = AL.corpoCard({ activity: { events: [{ kind: 'workout', at: new Date().toISOString(), detail: { exercises_done } }] } });
  assert.equal(html.match(/class="musc"/g).length, 10);
  const svg = html.match(/<svg .*?<\/svg>/s)[0];
  assert.match(svg, /viewBox="0 0 420 426"/);
  assert.equal(svg.match(/scale\(-1 1\)/g).length, 2);
  assert.equal(new Set(svg.match(/data-m="\w+"/g)).size, 10);
  assert.match(svg, /data-m="costas"[^>]*var\(--cream\)/);
  assert.match(svg, /data-m="triceps"[^>]*var\(--sun\)[^>]*var\(--coral\)[^>]*stroke-dasharray/);
  assert.match(svg, /data-m="peito"[^>]*var\(--blue\)[^>]*fill-opacity="0.30"/);
  assert.match(svg, /data-m="quadriceps"[^>]*var\(--mint\)[^>]*var\(--ink\)/);
  assert.doesNotMatch(svg, /--(?:acc|panel2|carb)/);
  assert.match(source('musculos.js'), /#corpo \[data-cv\], #corpo \[data-cd\]/);
});

test('vídeo disponível, ausente e solicitado preservam os seletores da ficha', () => {
  const AL = load('videos.js');
  const e = { name: 'Supino' };
  assert.match(AL.videoBtn({ ...e, video_url: '/video' }), /class="vid has" data-vid="Supino"/);
  assert.match(AL.videoBtn(e), /class="vid none".*class="vq">\?/);
  assert.match(AL.videoBtn({ ...e, video_requested: true }), /class="vid none sent".*Pedido enviado/);
});

test('folha de captura injeta o tema no iframe e devolve só as séries mantidas', () => {
  let click, sheet, frame, link, started;
  const controls = { '#camLive': {}, '#camFile': {} };
  const inner = { createElement: tag => ({ tag }), head: { appendChild(el) { link = el; } } };
  const camera = { document: inner, RT: { startCamera(key) { started = key; }, thr: () => 100 } };
  const document = {
    addEventListener(type, fn) { if (type === 'click') click = fn; },
    createElement(tag) { return { tag, contentWindow: camera, remove() { this.removed = true; } }; },
    body: { classList: { add() {}, remove() {} }, appendChild(el) { if (el.tag === 'iframe') frame = el; else sheet = el; } }
  };
  const AL = { $: s => controls[s], esc: String, state: { done: {} }, toast() {}, rerenderTrain() {},
    ctx: () => ({ day: { exercises: [{ name: 'Agachamento' }] } }) };
  runInNewContext(source('captura.js'), { window: { AL }, document, location: { search: '?debug' } });
  click({ target: { closest: () => ({ dataset: { cam: '0' } }) }, stopPropagation() {} });
  assert.equal(sheet.id, 'camSheet');
  assert.match(sheet.innerHTML, /id="camLive">Abrir câmera ↗/);
  assert.match(sheet.innerHTML, /id="camVidL">Analisar um vídeo<input type="file" accept="video\/\*" id="camFile"/);
  controls['#camLive'].onclick();
  assert.equal(frame.src, '/index.html?embed=aluno&debug');
  assert.equal(link, undefined);
  frame.onload();
  assert.deepEqual(link, { tag: 'link', rel: 'stylesheet', href: '/aluno/captura-embed.css' });
  assert.equal(started, 'squat');
  assert.equal(camera.camTarget().ex, started);
  camera.onCameraSets([{ skip: true }, { ex: started, reps: [{ min: 90 }] }]);
  assert.equal(AL.state.done[0].sets_done, '1');
  assert.equal(AL.state.done[0].cam.valid, 1);
  assert.ok(frame.removed);

  const file = { name: 'treino.webm' };
  const input = { dispatchEvent(event) { this.event = event.type; } };
  inner.getElementById = id => id === 'file' ? input : null;
  camera.Event = Event;
  camera.DataTransfer = class {
    files = [];
    items = { add: item => this.files.push(item) };
  };
  started = null;
  click({ target: { closest: () => ({ dataset: { cam: '0' } }) }, stopPropagation() {} });
  controls['#camFile'].onchange({ target: { files: [file] } });
  frame.onload();
  assert.equal(started, null);
  assert.equal(input.files[0], file);
  assert.equal(input.event, 'change');
  camera.onCameraClosed();
  assert.ok(frame.removed);
});
