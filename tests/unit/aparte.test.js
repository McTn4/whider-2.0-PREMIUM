// @ts-check
// Lo que se guarda aparte (js/core/vault.js): cómo se junta, dos dispositivos con una nube de mentira, dos pestañas, la copia
// de seguridad, el cierre de sesión y el borrado de la cuenta.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar, almacen } = require('./_cargar');

const ARCHIVOS = ['js/core/util.js', 'js/core/i18n.js', 'js/core/schema.js', 'js/core/store.js', 'js/core/vault.js'];
const plano = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x));
const espera = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** Una nube con lo justo de Firestore: documentos por ruta y transacciones que se repiten si alguien escribe a la vez */
function nube() {
  const docs = new Map();
  const foto = (/** @type {string} */ p) => ({
    exists: () => docs.has(p),
    data: () => plano(docs.get(p)),
    id: p.split('/').pop()
  });
  const N = {
    docs,
    lecturas: 0,
    escrituras: 0,
    caida: false,
    /** @type {null | ((ruta: string) => Promise<void>)} */
    antesDeEscribir: null,
    sdk: {
      doc: (/** @type {any} */ _db, /** @type {string[]} */ ...p) => p.join('/'),
      collection: (/** @type {any} */ _db, /** @type {string[]} */ ...p) => p.join('/'),
      getDoc: async (/** @type {string} */ p) => {
        if (N.caida) throw { code: 'unavailable' };
        N.lecturas++;
        return foto(p);
      },
      getDocs: async (/** @type {string} */ c) => {
        const l = [...docs.keys()].filter((k) => k.startsWith(c + '/')).map(foto);
        return { forEach: (/** @type {any} */ f) => l.forEach(f) };
      },
      runTransaction: async (/** @type {any} */ _db, /** @type {any} */ fn) => {
        for (let i = 0; i < 5; i++) {
          if (N.caida) throw { code: 'unavailable' };
          /** @type {Record<string, string>} */
          const visto = {};
          /** @type {[string, any][]} */
          const pone = [];
          const r = await fn({
            get: async (/** @type {string} */ p) => {
              N.lecturas++;
              visto[p] = JSON.stringify(docs.get(p));
              return foto(p);
            },
            set: (/** @type {string} */ p, /** @type {any} */ v) => pone.push([p, v]),
            delete: (/** @type {string} */ p) => pone.push([p, null])
          });
          if (N.antesDeEscribir) {
            const f = N.antesDeEscribir;
            N.antesDeEscribir = null;
            await f(pone[0] && pone[0][0]);
          }
          if (Object.keys(visto).some((p) => JSON.stringify(docs.get(p)) !== visto[p])) continue;
          for (const [p, v] of pone) {
            N.escrituras++;
            if (v === null) docs.delete(p);
            else docs.set(p, plano(v));
          }
          return r;
        }
        throw { code: 'aborted' };
      }
    }
  };
  return N;
}

/** Una app con su almacén y, si se da, su nube y su cuenta */
function app(/** @type {any} */ N, { localStorage = almacen(), uid = 'yo', ahora = '' } = {}) {
  const W = cargar(ARCHIVOS, ahora ? { localStorage, ahora } : { localStorage });
  W.Auth = {
    quiet: false,
    user: N ? { uid } : null,
    sdk: () => N && N.sdk,
    db: () => (N ? {} : null),
    isVerified: () => true,
    erase: async (/** @type {string[]} */ refs) => refs.forEach((r) => N.docs.delete(r))
  };
  W.Sync = { backoff: () => 50, pollEvery: () => 1e9, idleFor: () => 0, perdidos: [], vuelto: [] };
  W.Sync.vanished = (/** @type {string} */ q) => W.Sync.perdidos.push(q);
  W.Sync.back = (/** @type {string} */ q) => W.Sync.vuelto.push(q);
  const E = W.Vault.define('eventos', {
    part: (/** @type {any} */ e) => e.date.slice(0, 4),
    clean: (/** @type {any} */ e) =>
      e && /^\d{4}-\d{2}-\d{2}$/.test(e.date)
        ? { id: e.id, at: e.at, title: String(e.title || ''), date: e.date, place: e.place || null }
        : null
  });
  W.Vault.define('trazos', { heavy: true, clean: (/** @type {any} */ t) => ({ id: t.id, at: t.at, p: t.p }) });
  const entra = async () => {
    W.Vault.start({ uid });
    await W.Vault.now();
  };
  return { W, V: W.Vault, E, entra, localStorage };
}
const titulos = (/** @type {any} */ E) => plano(E.all().map((/** @type {any} */ e) => e.title)).sort();
const ids = (/** @type {any} */ hoja) => plano(hoja.all().map((/** @type {any} */ t) => t.id)).sort();

test('se guarda, se lee, se cambia y se quita; al abrir otra vez sigue ahí', () => {
  const a = app(null);
  const e = a.E.put({ id: 'e1', title: 'Dentista', date: '2027-03-04' });
  assert.equal(e.title, 'Dentista');
  assert.equal(a.E.patch('e1', { place: 'Centro' }).place, 'Centro');
  a.E.put({ id: 'e2', title: 'Viaje', date: '2028-01-02' });
  assert.equal(a.E.put({ id: 'e3', title: 'Sin fecha' }), null, 'lo que no vale no se guarda');
  const b = app(null, { localStorage: a.localStorage });
  assert.deepEqual(titulos(b.E), ['Dentista', 'Viaje']);
  assert.deepEqual(plano(b.E.all(['2028']).map((/** @type {any} */ x) => x.title)), ['Viaje'], 'por partes');
  assert.equal(b.E.remove('e1'), true);
  assert.equal(b.E.remove('e1'), false);
  assert.deepEqual(titulos(app(null, { localStorage: a.localStorage }).E), ['Viaje']);
});

test('un evento que se pasa a otro año cambia de documento y no se repite', () => {
  const a = app(null);
  a.E.put({ id: 'e1', title: 'Revisión', date: '2027-12-30' });
  a.E.patch('e1', { date: '2028-01-03' });
  assert.equal(a.E.count(), 1);
  assert.equal(a.E.all(['2027']).length, 0);
  assert.equal(a.E.get('e1').date, '2028-01-03');
});

test('lo que esta versión no conoce se conserva', () => {
  const a = app(null);
  a.V.restore({ 'eventos-2027': [{ id: 'e1', at: 5, title: 'Del futuro', date: '2027-02-02', color: 'rojo' }] });
  a.E.patch('e1', { title: 'Cambiado aquí' });
  assert.equal(a.E.get('e1').color, undefined, 'no se usa');
  assert.equal(a.V.data()['eventos-2027'][0].color, 'rojo', 'pero sigue guardado');
});

test('juntar: gana lo último, también si es un borrado, y es igual por los dos lados', () => {
  const { V } = app(null);
  const m = V._.merge,
    D = (/** @type {any[]} */ items, del = {}, dirty = {}, n = 3) => V._.parse({ n, items, del, dirty });
  const A = D(
    [
      { id: 'a', at: 10, t: 'viejo' },
      { id: 'b', at: 10 },
      { id: 'c', at: 50 }
    ],
    { d: Date.now() },
    { c: 50 }
  );
  const B = D(
    [
      { id: 'a', at: 20, t: 'nuevo' },
      { id: 'd', at: 5 }
    ],
    { b: Date.now() }
  );
  const r = m(A, B);
  assert.deepEqual(plano(Object.keys(r.doc.items)).sort(), ['a', 'c']);
  assert.equal(r.doc.items.a.t, 'nuevo');
  assert.equal(r.here, true);
  assert.equal(r.there, true);
  const s = m(B, A);
  assert.equal(s.doc.items.a.t, 'nuevo');
  assert.ok(!s.doc.items.b && !s.doc.items.d);
  // Empate en la misma milésima: los dos eligen lo mismo
  const x = D([{ id: 'a', at: 7, t: 'x' }]),
    y = D([{ id: 'a', at: 7, t: 'y' }]);
  assert.equal(m(x, y).doc.items.a.t, m(y, x).doc.items.a.t);
  // Iguales: no hay nada que guardar ni que subir
  const igual = m(D([{ id: 'a', at: 7 }]), D([{ id: 'a', at: 7 }]));
  assert.equal(igual.here || igual.there, false);
});

test('juntar: lo que ya estaba subido y en la nube no está, se quitó; lo pendiente de subir se queda', () => {
  const { V } = app(null);
  const m = V._.merge,
    D = (/** @type {any} */ o) => V._.parse(o);
  const r = m(
    D({
      n: 4,
      items: [
        { id: 'a', at: 10 },
        { id: 'b', at: 11 }
      ],
      dirty: { b: 11 }
    }),
    D({ n: 5, items: [] })
  );
  assert.deepEqual(plano(Object.keys(r.doc.items)), ['b']);
  // Con una copia más vieja que la de aquí (otra pestaña), nada desaparece
  const t = m(D({ n: 5, items: [{ id: 'a', at: 10 }] }), D({ n: 4, items: [] }));
  assert.deepEqual(plano(Object.keys(t.doc.items)), ['a']);
});

test('dos dispositivos: cada uno ve lo del otro, sin perder lo que los dos cambian a la vez', async () => {
  const N = nube(),
    a = app(N),
    b = app(N);
  a.E.put({ id: 'e1', title: 'Uno', date: '2027-01-01' });
  await a.entra();
  await b.entra();
  assert.deepEqual(titulos(b.E), ['Uno']);
  assert.equal(a.V.pending() + b.V.pending(), 0);
  b.E.put({ id: 'e2', title: 'Dos', date: '2027-01-02' });
  a.E.put({ id: 'e3', title: 'Tres', date: '2027-01-03' });
  a.E.patch('e1', { title: 'Uno (A)' });
  // B guarda justo mientras A está subiendo lo suyo
  N.antesDeEscribir = async () => {
    await b.V.now();
  };
  await a.V.now();
  await b.V.now();
  await a.V.now();
  assert.deepEqual(titulos(a.E), ['Dos', 'Tres', 'Uno (A)']);
  assert.deepEqual(titulos(b.E), ['Dos', 'Tres', 'Uno (A)']);
  b.E.remove('e1');
  await b.V.now();
  await a.V.now();
  assert.deepEqual(titulos(a.E), ['Dos', 'Tres']);
});

test('solo se baja lo que ha cambiado', async () => {
  const N = nube(),
    a = app(N),
    b = app(N);
  for (const y of ['2025', '2026', '2027']) a.E.put({ id: 'e' + y, title: y, date: y + '-05-05' });
  await a.entra();
  await b.entra();
  N.lecturas = 0;
  await b.V.now();
  assert.equal(N.lecturas, 1, 'sin novedades, solo el índice');
  a.E.patch('e2026', { title: 'Cambiado' });
  await a.V.now();
  N.lecturas = 0;
  await b.V.now();
  assert.equal(N.lecturas, 2, 'el índice y el documento de 2026');
  assert.equal(b.E.get('e2026').title, 'Cambiado');
});

test('sin conexión se guarda aquí y se sube al volver', async () => {
  const N = nube(),
    a = app(N),
    b = app(N);
  await a.entra();
  N.caida = true;
  a.E.put({ id: 'e1', title: 'En el tren', date: '2027-01-01' });
  await a.V.now();
  assert.equal(a.V.pending(), 1);
  assert.ok(a.V.status().err);
  N.caida = false;
  await a.V.now();
  assert.equal(a.V.pending(), 0);
  await b.entra();
  assert.deepEqual(titulos(b.E), ['En el tren']);
});

test('lo que se cambia mientras se sube no se da por subido', async () => {
  const N = nube(),
    a = app(N);
  await a.entra();
  a.E.put({ id: 'e1', title: 'Primero', date: '2027-01-01' });
  N.antesDeEscribir = async () => {
    a.E.patch('e1', { title: 'Después' });
  };
  await a.V.now();
  await a.V.now();
  assert.equal(a.V.pending(), 0);
  assert.match(N.docs.get('users/yo/aparte/eventos-2027').pack, /Después/);
});

test('los pesados: se juntan trazo a trazo, no se quedan en memoria y se borran enteros', async () => {
  const N = nube(),
    a = app(N),
    b = app(N);
  const da = a.V.sheet('trazos', 'd1');
  await da.open();
  da.change([
    { id: 't1', p: '1 1' },
    { id: 't2', p: '2 2' }
  ]);
  await a.entra();
  await b.entra();
  const db = b.V.sheet('trazos', 'd1');
  assert.equal(db.here(), true);
  await db.open();
  assert.equal(db.all().length, 2);
  db.change([{ id: 't3', p: '3 3' }], ['t1']);
  da.change([{ id: 't4', p: '4 4' }]);
  await b.V.flush(2000);
  await a.V.flush(2000);
  await b.V.flush(2000);
  assert.deepEqual(ids(da), ['t2', 't3', 't4']);
  assert.deepEqual(ids(db), ['t2', 't3', 't4']);
  db.close();
  await espera(20);
  assert.equal(db.all().length, 0, 'cerrado, no ocupa memoria');
  await db.open();
  assert.equal(db.all().length, 3);
  da.drop();
  await a.V.flush(2000);
  assert.equal(N.docs.has('users/yo/aparte/trazos-d1'), false);
  await b.V.flush(2000);
  assert.equal(db.here(), false, 'en el otro también desaparece');
});

test('dos pestañas: la segunda no pisa lo de la primera', () => {
  const a = app(null),
    b = app(null, { localStorage: a.localStorage });
  a.E.put({ id: 'e1', title: 'Una', date: '2027-01-01' });
  b.E.put({ id: 'e2', title: 'Otra', date: '2027-01-02' });
  a.E.put({ id: 'e3', title: 'Más', date: '2027-01-03' });
  assert.deepEqual(titulos(app(null, { localStorage: a.localStorage }).E), ['Más', 'Otra', 'Una']);
});

test('la copia de seguridad: vuelve lo borrado y de lo que hay se queda lo último', async () => {
  const N = nube(),
    a = app(N);
  await a.entra();
  a.E.put({ id: 'e1', title: 'Borrado luego', date: '2027-01-01' });
  a.E.put({ id: 'e2', title: 'Versión vieja', date: '2027-01-02' });
  const d = a.V.sheet('trazos', 'd1');
  await d.open();
  d.change([{ id: 't1', p: '1' }]);
  await a.V.warm();
  const copia = plano(a.V.data());
  assert.deepEqual(Object.keys(copia).sort(), ['eventos-2027', 'trazos-d1']);
  await espera(5);
  a.E.remove('e1');
  a.E.patch('e2', { title: 'Versión nueva' });
  d.drop();
  await a.V.flush(2000);
  const r = a.V.restore(copia);
  assert.deepEqual(plano(r), { eventos: 1, trazos: 1 });
  assert.deepEqual(titulos(a.E), ['Borrado luego', 'Versión nueva']);
  await a.V.flush(2000);
  const b = app(N);
  await b.entra();
  assert.deepEqual(titulos(b.E), ['Borrado luego', 'Versión nueva'], 'y también en los demás dispositivos');
  assert.equal(b.V.sheet('trazos', 'd1').here(), true);
  for (const mala of [
    null,
    3,
    [],
    { eventos: 'x' },
    { 'eventos-2027': [null, { id: '../x', at: 1 }, { id: 'e9' }] },
    { otra: [] }
  ])
    assert.doesNotThrow(() => a.V.restore(/** @type {any} */ (mala)));
});

test('«Borrar todos los datos» lo quita aquí y en los demás dispositivos', async () => {
  const N = nube(),
    a = app(N),
    b = app(N);
  a.E.put({ id: 'e1', title: 'Uno', date: '2027-01-01' });
  const d = a.V.sheet('trazos', 'd1');
  await d.open();
  d.change([{ id: 't1', p: '1' }]);
  await a.entra();
  await b.entra();
  a.V.resetAll();
  await a.V.flush(2000);
  await b.V.flush(2000);
  assert.equal(b.E.count(), 0);
  assert.equal(b.V.sheet('trazos', 'd1').here(), false);
  assert.equal(
    [...N.docs.keys()].some((k) => k.includes('trazos')),
    false
  );
});

test('al cerrar la sesión no queda nada en el dispositivo, y con otra cuenta no se mezcla', async () => {
  const N = nube(),
    a = app(N);
  a.E.put({ id: 'e1', title: 'Mío', date: '2027-01-01' });
  await a.entra();
  await a.V.clearLocal();
  assert.equal(a.E.count(), 0);
  for (let i = 0; i < a.localStorage.length; i++) assert.doesNotMatch(String(a.localStorage.key(i)), /aparte/);
  const otra = app(N, { localStorage: a.localStorage, uid: 'otra' });
  await otra.entra();
  assert.equal(otra.E.count(), 0);
});

test('la cuenta se elimina: se borran los documentos y el índice, al final; mientras, no se sube nada', async () => {
  const N = nube(),
    a = app(N);
  a.E.put({ id: 'e1', title: 'Uno', date: '2027-01-01' });
  await a.entra();
  a.W.Auth.quiet = true;
  a.E.put({ id: 'e2', title: 'Tarde', date: '2027-01-02' });
  await a.V.now();
  const fin = await a.V.deleteRemote();
  assert.deepEqual([...N.docs.keys()], ['users/yo/aparte/indice']);
  assert.equal(fin, 'users/yo/aparte/indice');
  // No se llegó a eliminar: todo vuelve a la nube
  await a.W.Auth.erase([fin]);
  a.W.Auth.quiet = false;
  a.V.resume(true);
  await espera(30);
  await a.V.now();
  const b = app(N);
  await b.entra();
  assert.deepEqual(titulos(b.E), ['Tarde', 'Uno']);
});

test('si el índice desaparece de la nube, se avisa a la sincronización en vez de volver a subir', async () => {
  const N = nube(),
    a = app(N);
  a.E.put({ id: 'e1', title: 'Uno', date: '2027-01-01' });
  await a.entra();
  N.docs.clear();
  await a.V.now();
  assert.deepEqual(plano(a.W.Sync.perdidos), ['aparte']);
  assert.equal(N.docs.size, 0, 'no se ha subido nada');
});

test('un documento demasiado grande no se sube ni bloquea a los demás', async () => {
  const N = nube(),
    a = app(N);
  await a.entra();
  const d = a.V.sheet('trazos', 'grande');
  await d.open();
  d.change([{ id: 't1', p: 'x'.repeat(1000001) }]);
  a.E.put({ id: 'e1', title: 'Uno', date: '2027-01-01' });
  await a.V.flush(3000);
  assert.ok(N.docs.has('users/yo/aparte/eventos-2027'));
  assert.ok(!N.docs.has('users/yo/aparte/trazos-grande'));
  assert.deepEqual(plano(a.V.status().bad), ['trazos-grande']);
});
