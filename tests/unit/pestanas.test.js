// La app abierta en dos pestañas del navegador: cada una tiene sus datos en memoria y las dos guardan en el mismo
// almacén. Lo que se hace en una no puede pisar ni perder lo que se hace en la otra. Y en Android, si el almacén de la
// página se llena, manda el de la app.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar, almacen } = require('./_cargar');

const NUCLEO = [
  'js/core/i18n.js',
  'js/core/util.js',
  'js/core/schema.js',
  'js/core/store.js',
  'js/core/parse.js',
  'js/core/sync.js'
];
const CON_CUADERNO = NUCLEO.concat(['js/core/pages.js', 'js/core/pagesync.js']);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const nombres = (S) => [...S.tasks].map((t) => t.text).sort();

test('una categoría creada en otra pestaña (y sus tareas) no se pierde al guardar en esta', () => {
  const ls = almacen();
  const A = cargar(NUCLEO, { localStorage: ls });
  A.State.addTask({ text: 'De antes' });
  const B = cargar(NUCLEO, { localStorage: ls });
  // En A: categoría nueva con una tarea. En B, sin haber recibido aún el aviso: otra tarea
  const l = A.State.addList('Obra', 'iris', 'home');
  const t = A.State.addTask({ text: 'Pedir presupuesto', listId: l.id });
  B.State.addTask({ text: 'Desde la otra' });
  A.State.checkTabs();
  for (const S of [A.State, B.State]) {
    assert.deepEqual(nombres(S), ['De antes', 'Desde la otra', 'Pedir presupuesto']);
    assert.equal(S.lists.length, 1);
    assert.equal(S.find(t.id).listId, l.id, 'la tarea sigue en su categoría');
  }
  // Al abrir otra vez, está todo
  const C = cargar(NUCLEO, { localStorage: ls });
  assert.deepEqual(nombres(C.State), ['De antes', 'Desde la otra', 'Pedir presupuesto']);
  assert.equal(C.State.find(t.id).listId, l.id);
});

test('lo borrado y lo completado en una pestaña se ve en la otra, sin volver atrás', () => {
  const ls = almacen();
  const A = cargar(NUCLEO, { localStorage: ls });
  const t1 = A.State.addTask({ text: 'Uno' });
  const t2 = A.State.addTask({ text: 'Dos' });
  const B = cargar(NUCLEO, { localStorage: ls });
  A.State.removeTask(t1.id);
  A.State.setDone(t2.id, true);
  B.State.addTask({ text: 'Tres' });
  A.State.checkTabs();
  for (const S of [A.State, B.State]) {
    assert.deepEqual(nombres(S), ['Dos', 'Tres']);
    assert.equal(S.find(t2.id).done, true);
  }
});

test('una pestaña que solo mira recoge los cambios sin volver a escribirlos', () => {
  const ls = almacen();
  const A = cargar(NUCLEO, { localStorage: ls });
  A.State.save();
  const B = cargar(NUCLEO, { localStorage: ls });
  A.State.addTask({ text: 'Nueva' });
  A.State.setSetting('weekStart', 0);
  let escrituras = 0;
  const poner = ls.setItem;
  ls.setItem = (k, v) => {
    escrituras++;
    poner(k, v);
  };
  B.State.checkTabs();
  assert.deepEqual(nombres(B.State), ['Nueva']);
  assert.equal(B.State.settings.weekStart, 0);
  assert.equal(escrituras, 0, 'sin ecos entre pestañas');
});

test('si en otra pestaña se cierra la sesión, esta no vuelve a guardar los datos de la cuenta', () => {
  const ls = almacen();
  const A = cargar(NUCLEO, { localStorage: ls });
  A.State.meta.owner = 'uid-1';
  A.State.addTask({ text: 'De la cuenta' });
  const B = cargar(NUCLEO, { localStorage: ls });
  let recargas = 0;
  B.__win.location.reload = () => recargas++;
  A.State.clearLocal();
  B.State.addTask({ text: 'Escrita en la otra' });
  assert.equal(recargas, 1, 'se vuelve a abrir, ya sin sesión');
  const C = cargar(NUCLEO, { localStorage: ls });
  assert.deepEqual(nombres(C.State), [], 'nada de la cuenta ha vuelto al almacén');
});

test('Cuaderno: las páginas creadas en dos pestañas se conservan, y lo borrado no vuelve', async () => {
  const ls = almacen();
  const A = cargar(CON_CUADERNO, { localStorage: ls });
  const vieja = A.Pages.create({ title: 'Vieja', blocks: [A.Pages.block('p', 'Hola')] });
  const fuera = A.Pages.create({ title: 'Para borrar' });
  const B = cargar(CON_CUADERNO, { localStorage: ls });
  A.Pages.create({ title: 'Creada en A' });
  A.Pages.remove(fuera.id);
  A.Pages.destroy(fuera.id);
  B.Pages.create({ title: 'Creada en B' });
  A.Pages.create({ title: 'Otra en A' });
  await espera(200);
  const C = cargar(CON_CUADERNO, { localStorage: ls });
  const titulos = C.Pages.all()
    .map((m) => m.title)
    .sort();
  assert.deepEqual([...titulos], ['Creada en A', 'Creada en B', 'Otra en A', 'Vieja']);
  assert.equal(C.Pages.get(vieja.id).title, 'Vieja');
  assert.equal(C.Pages.get(fuera.id), null);
});

test('Cuaderno: la misma página escrita en dos pestañas junta los bloques de las dos', () => {
  const ls = almacen();
  const A = cargar(CON_CUADERNO, { localStorage: ls });
  const p = A.Pages.create({ title: 'Lista', blocks: [A.Pages.block('p', 'Base')] });
  const B = cargar(CON_CUADERNO, { localStorage: ls });
  const enA = [...A.Pages.content(p.id).blocks];
  const enB = [...B.Pages.content(p.id).blocks];
  A.Pages.setBlocks(p.id, enA.concat([A.Pages.block('p', 'Desde A')]));
  B.Pages.setBlocks(p.id, enB.concat([B.Pages.block('p', 'Desde B')]));
  const C = cargar(CON_CUADERNO, { localStorage: ls });
  const textos = C.Pages.content(p.id)
    .blocks.map((b) => b.x)
    .sort();
  assert.deepEqual([...textos], ['Base', 'Desde A', 'Desde B']);
});

test('Android: con el almacén de la página lleno, lo último queda en el de la app y es lo que se lee al volver', () => {
  const nativo = new Map();
  const ventana = {
    WhiderAndroid: {
      storeGet: (k) => (nativo.has(k) ? nativo.get(k) : ''),
      storeSet: (k, v) => (v == null ? nativo.delete(k) : nativo.set(k, v)),
      storeSetMany: (json) => {
        for (const [k, v] of Object.entries(JSON.parse(json)))
          if (v == null) nativo.delete(k);
          else nativo.set(k, v);
      }
    }
  };
  const ls = almacen();
  const A = cargar(NUCLEO, { localStorage: ls, ventana });
  A.State.addTask({ text: 'Con sitio' });
  // Se llena: a partir de aquí la página no puede guardar nada más
  const poner = ls.setItem;
  ls.setItem = () => {
    throw Object.assign(new Error('lleno'), { name: 'QuotaExceededError' });
  };
  A.State.addTask({ text: 'Con el almacén lleno' });
  const B = cargar(NUCLEO, { localStorage: ls, ventana });
  assert.deepEqual(nombres(B.State), ['Con el almacén lleno', 'Con sitio']);
  ls.setItem = poner;
  const C = cargar(NUCLEO, { localStorage: ls, ventana });
  assert.deepEqual(nombres(C.State), ['Con el almacén lleno', 'Con sitio']);
});
