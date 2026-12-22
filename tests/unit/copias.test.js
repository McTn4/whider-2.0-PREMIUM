// Copias de seguridad (js/core/backup.js): recuperar una copia trae de vuelta lo que ya no está, aunque se hubiera
// borrado, y no quita nada de lo que hay. Tiene que aguantar también la siguiente sincronización con la nube.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

const ARCHIVOS = [
  'js/core/i18n.js',
  'js/core/util.js',
  'js/core/schema.js',
  'js/core/store.js',
  'js/core/parse.js',
  'js/core/sync.js',
  'js/core/pages.js',
  'js/core/pagesync.js',
  'js/core/backup.js'
];
const nuevo = (opts) => cargar(ARCHIVOS, opts);
const plano = (x) => JSON.parse(JSON.stringify(x));
const textos = (S) => [...S.tasks].map((t) => t.text).sort();
const pausa = () => new Promise((r) => setTimeout(r, 5));

/** Una cuenta con un poco de todo y su copia */
function preparar() {
  const W = nuevo();
  const S = W.State;
  const l = S.addList('Obra', 'ember', 'home');
  const t = S.addTask({ text: 'Presupuesto', listId: l.id, date: '2026-12-01' });
  S.addTask({ text: 'Sin categoría' });
  S.habits = plano([{ id: 'h1', name: 'Leer', updatedAt: Date.now() }]);
  S.habitLog = plano({ h1: { '2026-12-01': { n: 1, at: Date.now() } } });
  const h = S.habits[0];
  const p = W.Pages.create({ title: 'Ideas', blocks: [W.Pages.block('p', 'Primera'), W.Pages.block('p', 'Segunda')] });
  const hija = W.Pages.create({ title: 'Hija', parent: p.id, blocks: [W.Pages.block('p', 'Dentro')] });
  return { W, S, l, t, h, p, hija, copia: plano(W.Backup.data()) };
}

test('lo borrado después de la copia vuelve: tareas, categorías, hábitos y páginas', async () => {
  const { W, S, l, t, h, p, hija, copia } = preparar();
  await pausa();
  S.removeTask(t.id);
  S.removeList(l.id);
  S.markDeleted('habit:' + h.id);
  S.habits = [];
  S.habitLog = {};
  for (const id of [hija.id, p.id]) {
    W.Pages.remove(id);
    W.Pages.destroy(id);
  }
  // Lo que ya hay en la nube: las marcas de borrado
  const nube = plano(S.snapshot());
  await pausa();
  const r = W.Backup.restore(copia);
  assert.equal(r.tasks, 1);
  assert.equal(r.lists, 1);
  assert.equal(r.pages, 2);
  assert.deepEqual(textos(S), ['Presupuesto', 'Sin categoría']);
  const obra = S.lists.find((x) => x.name === 'Obra');
  assert.ok(obra);
  assert.equal(S.find(t.id).listId, obra.id, 'la tarea vuelve a su categoría');
  assert.ok(S.habits.some((x) => x.id === h.id));
  assert.equal(S.habitLog.h1['2026-12-01'].n, 1, 'con su historial');
  assert.deepEqual(plano(W.Pages.content(p.id).blocks.map((b) => b.x)), ['Primera', 'Segunda']);
  assert.equal(W.Pages.get(hija.id).parent, p.id);
  // Al sincronizar con una nube que aún tiene las marcas, no se vuelve a borrar
  const m = W.Sync.merge(plano(S.snapshot()), nube);
  assert.ok(m.tasks.some((x) => x.id === t.id));
  assert.ok(m.lists.some((x) => x.name === 'Obra'));
  assert.ok(m.habits.some((x) => x.id === h.id));
  assert.equal(m.habitLog.h1['2026-12-01'].n, 1);
  assert.equal(W.PageSync.status().pending, 2, 'las páginas se vuelven a subir y ya no están pendientes de borrar');
});

test('no quita ni pisa nada de lo que hay ahora', async () => {
  const { W, S, t, p, copia } = preparar();
  await pausa();
  S.updateTask(t.id, { text: 'Presupuesto cerrado' });
  S.addTask({ text: 'Posterior' });
  const despues = W.Pages.create({ title: 'Posterior', blocks: [] });
  W.Pages.update(p.id, { title: 'Ideas 2027' });
  await pausa();
  const r = W.Backup.restore(copia);
  assert.equal(r.tasks, 0);
  assert.equal(r.pages, 0);
  assert.deepEqual(textos(S), ['Posterior', 'Presupuesto cerrado', 'Sin categoría']);
  assert.ok(W.Pages.get(despues.id));
  assert.equal(W.Pages.get(p.id).title, 'Ideas 2027');
  assert.match(W.Backup.summary(r), /No faltaba nada/);
});

test('una copia con sus propias marcas de borrado tampoco borra nada', async () => {
  const { W, S, t } = preparar();
  S.removeTask(t.id);
  const copia = plano(W.Backup.data());
  await pausa();
  S.importTasks([{ id: t.id, text: 'Presupuesto' }]);
  assert.ok(S.find(t.id));
  W.Backup.restore(copia);
  assert.ok(S.find(t.id), 'sigue aquí');
});

test('la parte de una página borrada después de la copia queda en una página aparte', async () => {
  const { W, p, copia } = preparar();
  await pausa();
  const c = W.Pages.content(p.id).blocks;
  W.Pages.setBlocks(p.id, [c[0]]);
  await pausa();
  const r = W.Backup.restore(copia);
  assert.deepEqual(plano(W.Pages.content(p.id).blocks.map((b) => b.x)), ['Primera'], 'la página de ahora no cambia');
  assert.equal(r.old.n, 1);
  const dentro = W.Pages.children(r.old.id);
  assert.equal(dentro.length, 1);
  assert.deepEqual(plano(W.Pages.content(dentro[0].id).blocks.map((b) => b.x)), ['Primera', 'Segunda']);
  assert.match(W.Backup.summary(r), /cómo estaban/);
});

test('las completadas archivadas también van en la copia y vuelven al archivo, no a la lista', () => {
  const W = nuevo();
  const S = W.State;
  const hace = Date.now() - 500 * 86400000;
  S.importTasks([{ text: 'De hace mucho', done: true, doneAt: hace, doneOn: '2025-08-01' }, { text: 'De ahora' }]);
  S.archiveDone(Date.now() - 365 * 86400000);
  assert.equal(S.archived().length, 1);
  const copia = plano(W.Backup.data());
  assert.equal(copia.archive.length, 1);
  const otro = nuevo();
  const r = otro.Backup.restore(copia);
  assert.deepEqual(textos(otro.State), ['De ahora']);
  assert.equal(otro.State.archived().length, 1);
  assert.equal(r.tasks, 2);
  // Dos veces no las duplica
  assert.equal(otro.Backup.restore(copia).tasks, 0);
});

test('una copia estropeada no rompe nada', () => {
  const { W, S } = preparar();
  const antes = textos(S);
  for (const mala of [
    { tasks: [] },
    { tasks: [null, 3, { text: 4 }, {}] },
    {
      tasks: [],
      lists: 'x',
      habits: 7,
      focus: 'abc',
      doneLog: { hoy: 'x', '2026-01-01': null },
      records: [],
      pages: [null, 1, { meta: {} }, { meta: { id: 'pg_mala' }, content: 'x' }]
    },
    {
      tasks: [],
      sync: null,
      settings: 'no',
      profile: 3,
      notes: [{ body: 5 }],
      filters: [{}],
      templates: 'x',
      social: 1,
      character: []
    }
  ])
    assert.doesNotThrow(() => W.Backup.restore(plano(mala)));
  assert.deepEqual(textos(S), antes);
  assert.equal(W.Backup.valid(null), false);
  assert.equal(W.Backup.valid({ tareas: [] }), false);
});
