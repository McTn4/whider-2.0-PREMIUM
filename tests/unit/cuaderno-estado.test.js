// 1.0.2 · El estado de la sincronización del Cuaderno (PageSync.status), que se ve en cada página
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

const W = cargar([
  'js/core/i18n.js',
  'js/core/util.js',
  'js/core/schema.js',
  'js/core/store.js',
  'js/core/pages.js',
  'js/core/sync.js',
  'js/core/pagesync.js'
]);

test('status: sin cuenta no se sincroniza; dice cuántas páginas tienen cambios por subir', () => {
  const P = W.Pages;
  const S = W.PageSync;
  let st = S.status();
  assert.equal(st.on, false, 'sin cuenta, apagado');
  assert.equal(st.live, false);
  assert.equal(st.pending, 0);
  P.create({ title: 'Una' });
  P.create({ title: 'Otra' });
  st = S.status();
  assert.equal(st.pending, 2, 'dos páginas nuevas por subir');
  assert.equal(JSON.stringify(st.bad), '[]');
  // repair() sin sincronización encendida no hace nada (ni falla)
  return S.repair().then(() => assert.equal(S.status().pending, 2));
});

// El índice del Cuaderno en la nube: Firestore no admite documentos con más de 40.000 entradas de índice, y cada página
// gasta unas 48. Las que no caben en el mapa van como texto en `pack`
const igual = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
const ficha = (id, extra) => {
  const limpia = W.Pages.cleanMeta;
  const m = limpia(limpia(Object.assign({ id, title: 'Página ' + id, at: 1000, cat: 900, cv: 5, order: 1 }, extra)));
  delete m.team;
  return m;
};
const fichas = (n, de) => {
  const out = {};
  for (let i = 0; i < n; i++) {
    const id = 'm' + (de || '') + String(i).padStart(5, '0');
    out[id] = ficha(id);
  }
  return out;
};
/** Las fichas tal y como las lee la app, también una versión anterior: cleanMeta repone los valores de siempre */
const leidas = (items) => {
  const out = {};
  Object.keys(items)
    .sort()
    .forEach((k) => {
      out[k] = W.Pages.cleanMeta(items[k]);
      delete out[k].team;
    });
  return out;
};
/** Lo que se sabe de cada página, sin lo que sale de su contenido (extracto y enlaces: no van en `pack`) */
const datos = (items) => {
  const l = leidas(items);
  return JSON.stringify(Object.keys(l).map((k) => Object.assign(l[k], { snip: '', links: [] })));
};

test('índice: con pocas páginas va todo en el mapa, y si ya dice eso no se vuelve a escribir', () => {
  const PS = W.PageSync;
  const items = fichas(20);
  items.m00007 = ficha('m00007', { icon: 'book', fav: true, parent: 'm00001', snip: 'Extracto', links: ['m00002'] });
  const d = PS.writeIdx(null, null, items, { m9: 5 });
  assert.equal(d.v, 1);
  igual(leidas(d.items), items);
  igual(d.del, { m9: 5 });
  assert.equal('pack' in d, false);
  assert.equal(PS.writeIdx(null, d, items, { m9: 5 }), null);
  igual(leidas(PS.readIdx(null, d).items), items);
  // Cada ficha, sin sus valores vacíos: ocupa menos de la mitad
  igual(d.items.m00001, { id: 'm00001', title: 'Página m00001', order: 1, at: 1000, cat: 900, cv: 5 });
  assert.ok(W.Sync.bytes(d.items) * 2 < W.Sync.bytes(items));
  // Lo que ha escrito una versión anterior, con todos los campos, dice lo mismo: no se reescribe
  assert.equal(PS.writeIdx(null, { v: 1, items, del: { m9: 5 }, updatedAt: 1 }, items, { m9: 5 }), null);
  // Y si algo cambia, sí
  const otras = Object.assign({}, items, { m00001: ficha('m00001', { at: 2000, order: 0 }) });
  assert.equal(PS.writeIdx(null, d, otras, { m9: 5 }).items.m00001.at, 2000);
  assert.equal('order' in PS.writeIdx(null, d, otras, { m9: 5 }).items.m00001, false);
});

test('índice: con miles de páginas cabe en Firestore y no se pierde nada', () => {
  const PS = W.PageSync;
  const items = fichas(1500);
  items.m01499 = ficha('m01499', {
    kind: 'db',
    icon: 'book',
    db: {
      props: [
        { id: 'title', type: 'title' },
        { id: 'p_tipo', type: 'select', name: 'Tipo', opts: [{ id: 'o_uno', name: 'Uno' }] }
      ]
    }
  });
  items.m01498 = ficha('m01498', {
    parent: 'm01499',
    props: { p_tipo: 'o_uno' },
    fav: true,
    snip: 'Un extracto',
    links: ['m00001']
  });
  assert.ok(W.Sync.entries({ items }) > 40000, 'así, Firestore lo rechazaría');
  const d = PS.writeIdx(null, null, items, {});
  assert.ok(W.Sync.entries(d) <= W.Sync.ENTRIES);
  const r = PS.readIdx(null, d);
  assert.equal(datos(r.items), datos(items));
  assert.equal(r.items.m01499.db.props[1].opts[0].name, 'Uno');
  // Otro dispositivo que lo lee tiene lo mismo: no escribe nada
  assert.equal(PS.writeIdx(null, d, leidas(r.items), {}), null);
  // Al borrar casi todas, vuelve a ir como siempre
  const pocas = {};
  Object.keys(items)
    .slice(-30)
    .forEach((k) => (pocas[k] = items[k]));
  const d2 = PS.writeIdx(null, d, pocas, {});
  assert.equal('pack' in d2, false);
  igual(Object.keys(d2.items), Object.keys(pocas));
});

test('índice: con otro dispositivo en una versión anterior (que solo ve el mapa) no se reescriben sin fin', () => {
  const PS = W.PageSync;
  // La anterior tiene 700 páginas y las escribe todas en el mapa; aquí hay 60 más
  const suyas = fichas(700);
  const todas = Object.assign({}, suyas, fichas(60, 'z'));
  const suyo = { v: 1, items: suyas, del: {}, updatedAt: 1 };
  assert.ok(W.Sync.entries(suyo) > W.Sync.ENTRIES);
  const d = PS.writeIdx(null, suyo, todas, {});
  igual(d.items, suyas, 'lo que escribió la otra se queda como estaba: no tiene nada que añadir');
  assert.equal(Object.keys(PS.readIdx(null, d).items).length, 760);
  assert.equal(PS.writeIdx(null, d, leidas(PS.readIdx(null, d).items), {}), null);
});

test('índice de un equipo: se conserva lo demás del equipo y vale lo más reciente de cada página', () => {
  const PS = W.PageSync;
  const items = fichas(800);
  const equipo = { name: 'Casa', members: { u1: { name: 'Ana' } }, tasks: [{ id: 't1' }], pages: {}, pdel: {} };
  const d = PS.writeIdx('equipo1', equipo, items, {});
  assert.ok(W.Sync.entries(d) <= W.Sync.ENTRIES);
  igual([d.name, d.members, d.tasks], [equipo.name, equipo.members, equipo.tasks]);
  assert.equal(datos(PS.readIdx('equipo1', d).items), datos(items));
  // Alguien con una versión anterior cambia una página de las que van en `pack`: la escribe en el mapa
  const id = JSON.parse(d.pack)[0].id;
  const pages = Object.assign({}, d.pages, { [id]: ficha(id, { title: 'Cambiada', at: 2000, cv: 9 }) });
  const r = PS.readIdx('equipo1', Object.assign({}, d, { pages }));
  assert.equal(r.items[id].title, 'Cambiada');
  assert.equal(r.items[id].cv, 9);
  assert.equal(Object.keys(r.items).length, 800);
});

test('índice: si ni así caben, se dice (no se intenta en vano)', () => {
  const items = fichas(9000);
  Object.keys(items).forEach(
    (k) => (items[k].title = 'Una página con un nombre bastante largo, como los de verdad '.repeat(3))
  );
  assert.throws(
    () => W.PageSync.writeIdx(null, null, items, {}),
    (e) => e.code === 'size'
  );
});
