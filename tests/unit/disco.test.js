// Lo que se guarda llega al disco (js/core/disk.js). El navegador que llevan dentro las apps escribe localStorage con
// retraso: si la app se corta, al volver se encuentra una copia antigua. Aquí se simula el teléfono con sus dos discos
// (el de la web, que va con retraso, y el de la app, que va al día) y se corta en cualquier momento.
const test = require('node:test');
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');
const { cargar, almacen } = require('./_cargar');

const APP = [
  'js/core/disk.js',
  'js/core/i18n.js',
  'js/core/util.js',
  'js/core/schema.js',
  'js/core/store.js',
  'js/core/parse.js',
  'js/core/sync.js',
  'js/core/pages.js',
  'js/core/pagesync.js'
];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const tareas = (W) => [...W.State.tasks].map((t) => t.text).sort();
const paginas = (W) => [...W.Pages.all()].map((m) => m.title).sort();

/** Un teléfono con WHIDER: lo que hay en cada disco sobrevive a los cortes; lo que hay en memoria, no */
function telefono({ web = {}, app = {} } = {}) {
  const T = { app: new Map(Object.entries(app)), disco: new Map(Object.entries(web)), web: almacen(), lotes: 0 };
  let viva = null;
  /** Abre la app: localStorage empieza con lo que llegó a su disco */
  T.abre = (archivos = APP) => {
    const esta = (viva = {});
    T.web = almacen();
    for (const [k, v] of T.disco) T.web.setItem(k, v);
    // De una app ya cortada no llega nada más
    const si = (f) => (viva === esta ? f() : undefined);
    const ventana = {
      WhiderAndroid: {
        storeGet: (k) => si(() => T.app.get(k)),
        storeSet: (k, v) => si(() => T.app.set(k, v)),
        storeKeys: () => si(() => JSON.stringify([...T.app.keys()])),
        storeSetMany: (json) =>
          si(() => {
            T.lotes++;
            for (const [k, v] of Object.entries(JSON.parse(json)))
              if (v === null) T.app.delete(k);
              else T.app.set(k, v);
            return true;
          })
      }
    };
    return cargar(archivos, { localStorage: T.web, ventana });
  };
  /** El navegador escribe por fin localStorage en su disco */
  T.escribe = () => {
    T.disco = new Map();
    for (let i = 0; i < T.web.length; i++) T.disco.set(T.web.key(i), T.web.getItem(T.web.key(i)));
  };
  return T;
}

test('Android: si el sistema corta la app, al volver está lo último en todo', () => {
  const T = telefono();
  const A = T.abre();
  A.State.addTask({ text: 'Primera' });
  T.escribe();
  // Nada de lo que sigue llega al disco de la web
  A.State.addTask({ text: 'Comprar pan' });
  A.State.setSetting('theme', 'light');
  const p = A.Pages.create({ title: 'Receta', blocks: [A.Pages.block('p', 'Harina y agua')] });
  A.Pages.saveNow();
  A.__win.localStorage.setItem('whider.lang', 'en');
  A.State.flush();
  const B = T.abre();
  assert.deepEqual(tareas(B), ['Comprar pan', 'Primera']);
  assert.equal(B.State.settings.theme, 'light');
  assert.deepEqual(paginas(B), ['Receta']);
  assert.equal(B.Pages.content(p.id).blocks[0].x, 'Harina y agua');
  assert.equal(B.I18n.lang, 'en', 'lo que solo se guardaba en la web también vuelve');
});

test('Android: lo borrado no reaparece, tampoco los datos de una cuenta que se cerró', () => {
  const T = telefono();
  const A = T.abre();
  A.State.setMeta('owner', 'cuenta-1');
  const t = A.State.addTask({ text: 'De la cuenta' });
  const p = A.Pages.create({ title: 'Privada', blocks: [A.Pages.block('p', 'Solo mía')] });
  const q = A.Pages.create({ title: 'Se queda' });
  A.Pages.saveNow();
  A.State.flush();
  T.escribe();
  A.Pages.forget(p.id, Date.now());
  A.Pages.saveNow();
  A.State.removeTask(t.id);
  A.State.flush();
  const B = T.abre();
  assert.deepEqual(tareas(B), []);
  assert.deepEqual(paginas(B), ['Se queda']);
  assert.equal(B.__win.localStorage.getItem('whider.page.' + p.id), null, 'ni el contenido de la página');
  T.escribe();
  // Se cierra la sesión y el sistema corta la app enseguida
  B.State.clearLocal();
  B.State.flush();
  const C = T.abre();
  assert.deepEqual(paginas(C), []);
  assert.equal(C.State.meta.owner || null, null);
  assert.equal(C.__win.localStorage.getItem('whider.page.' + q.id), null);
  assert.equal(T.app.has('whider.page.' + q.id), false);
});

test('Android: al actualizar desde una versión sin números, vale lo más reciente y la copia se completa', () => {
  // La actualización cierra la app: localStorage puede llegar atrasado, y la app tiene lo último de lo que ya copiaba
  const vieja = telefono();
  const V = vieja.abre();
  V.State.addTask({ text: 'Antigua' });
  V.State.flush();
  const antes = Object.fromEntries([...vieja.app].filter(([k]) => k !== 'whider.n'));
  V.State.addTask({ text: 'Reciente' });
  const idea = V.Pages.create({ title: 'Idea', blocks: [V.Pages.block('p', 'Solo en la app')] });
  V.Pages.saveNow();
  V.State.flush();
  const despues = Object.fromEntries([...vieja.app].filter(([k]) => k !== 'whider.n'));
  const T = telefono({ web: { ...antes, 'whider.lang': 'en', 'whider.unsynced': '5', ajeno: 'x' }, app: despues });
  const A = T.abre();
  assert.deepEqual(tareas(A), ['Antigua', 'Reciente']);
  assert.deepEqual(paginas(A), ['Idea']);
  assert.equal(A.Pages.content(idea.id).blocks[0].x, 'Solo en la app');
  assert.equal(A.I18n.lang, 'en');
  A.Disk.flush();
  assert.equal(T.app.get('whider.lang'), 'en', 'lo que solo estaba en la web ya está en la app');
  assert.equal(T.app.get('whider.unsynced'), '5');
  assert.equal(T.app.has('ajeno'), false, 'solo lo de WHIDER');
  assert.equal(T.app.get('whider.n'), T.web.getItem('whider.n'));
  // Y ya no se vuelve a copiar nada mientras no cambie
  T.escribe();
  const lotes = T.lotes;
  T.abre().Disk.flush();
  assert.equal(T.lotes, lotes);
});

test('Android: los cambios seguidos van juntos, a los 400 ms', async () => {
  const T = telefono();
  const A = T.abre();
  A.Disk.flush();
  const lotes = T.lotes;
  for (let i = 0; i < 20; i++) A.State.addTask({ text: 'Tarea ' + i });
  assert.equal(T.lotes, lotes);
  await espera(700);
  assert.equal(T.lotes, lotes + 1);
  assert.equal(JSON.parse(T.app.get('whider.v1')).tasks.length, 20);
});

test('Android: con el almacén de la página lleno, lo último queda en el de la app y es lo que se lee al volver', () => {
  const T = telefono();
  const A = T.abre();
  A.State.addTask({ text: 'Con sitio' });
  // Se llena: a partir de aquí la página no puede guardar nada más
  const lleno = () => {
    throw Object.assign(new Error('lleno'), { name: 'QuotaExceededError' });
  };
  T.web.setItem = lleno;
  A.State.addTask({ text: 'Con el almacén lleno' });
  T.escribe();
  const B = T.abre();
  assert.deepEqual(tareas(B), ['Con el almacén lleno', 'Con sitio']);
  // Lo que se borra después tampoco vuelve
  T.web.setItem = lleno;
  B.State.removeTask(B.State.tasks.find((t) => t.text === 'Con sitio').id);
  T.escribe();
  assert.deepEqual(tareas(T.abre()), ['Con el almacén lleno']);
});

/*
 * El caso difícil: el corte puede llegar en cualquier punto, también entre el cambio y su número, mientras la app se
 * está poniendo al día, con el almacén de la página lleno o cuando solo se ha caído la página. Se hacen cosas al azar y
 * se corta: al volver tiene que estar lo que hubiera en el más reciente de los dos discos, ni más viejo ni mezclado (si
 * el disco se quedó a mitad de un cambio, vale tanto lo de antes como lo de después).
 */
function cortesAlAzar(semilla) {
  let s = semilla;
  const azar = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const NUM = 'whider.n';
  // Las largas pasan por js/core/store.js, que sabe pedir a la app lo que aquí no cabe; las cortas se leen directamente
  const CLAVES = ['whider.v1', 'whider.page.a', 'whider.page.b', 'whider.lang', 'whider.ui'];
  const larga = (k) => /v1|page/.test(k);
  const app = new Map();
  let web = new Map();
  let disco = new Map();
  // En la mitad de los casos no cabe todo en la página (el número sí: ocupa muy poco)
  const tope = semilla % 2 ? Infinity : 80;
  const ocupa = (m) => [...m].reduce((a, [k, v]) => (k === NUM ? a : a + k.length + v.length), 0);
  let quitando = false;
  // Lo que ve el usuario; en cada momento, lo de antes y lo de después de lo que se estaba haciendo; y de cuándo es cada disco
  let vista = {};
  const historia = [[vista]];
  let enDisco = 0;
  let enApp = 0;
  let abriendo = false;
  let cortes = 0;
  const pon = (k, v) => {
    if (k === NUM || abriendo) return;
    vista = { ...vista, [k]: v };
    if (v === null) delete vista[k];
  };
  const pasa = () => {
    historia.push([]);
    if (azar() < 0.08) {
      disco = new Map(web);
      enDisco = historia.length - 1;
    }
  };
  const base = {
    getItem: (k) => (web.has(k) ? web.get(k) : null),
    setItem: (k, v) => {
      // Como en Chromium: con el almacén lleno solo se puede cambiar algo por otra cosa que no ocupe más
      const queda = new Map(web).set(k, v);
      if (ocupa(queda) > tope && ocupa(queda) > ocupa(web)) throw new Error('lleno');
      web.set(k, v);
      pon(k, v);
      pasa();
    },
    removeItem: (k) => {
      web.delete(k);
      // Lo que no cabe también se quita de aquí, pero sigue en la app
      if (quitando) pon(k, null);
      pasa();
    },
    key: (i) => [...web.keys()][i] || null,
    get length() {
      return web.size;
    }
  };
  const WhiderAndroid = {
    storeGet: (k) => app.get(k),
    storeKeys: () => JSON.stringify([...app.keys()]),
    storeSetMany: (json) => {
      for (const [k, v] of Object.entries(JSON.parse(json))) {
        if (v === null) app.delete(k);
        else app.set(k, v);
        pon(k, v);
      }
      historia.push([]);
      enApp = historia.length - 1;
      return true;
    }
  };
  const abre = () => cargar(['js/core/disk.js'], { localStorage: base, ventana: { WhiderAndroid } });
  // Como lo lee js/core/store.js
  const lee = (W) => {
    const o = {};
    for (const k of CLAVES) {
      const v = web.get(k) || (larga(k) && W.Disk.read(k));
      if (v) o[k] = v;
    }
    return o;
  };
  let W = abre();
  historia.fill([vista]);
  for (let i = 0; i < 60; i++) {
    const desde = historia.length;
    let antes = vista;
    const op = azar();
    const k = CLAVES[Math.floor(azar() * CLAVES.length)];
    if (op < 0.5) {
      const v = (larga(k) ? 'x'.repeat(3 + Math.floor(azar() * 9)) : '') + i;
      try {
        W.__win.localStorage.setItem(k, v);
      } catch {
        if (larga(k)) W.Disk.keep(k, v);
      }
    } else if (op < 0.62) {
      quitando = true;
      W.__win.localStorage.removeItem(k);
      quitando = false;
    } else if (op < 0.82) W.Disk.flush();
    else {
      cortes++;
      // Se corta la app entera (queda lo de los discos) o solo se cae la página (localStorage sigue como estaba)
      const entera = op < 0.95;
      const valen = entera ? historia[Math.max(enDisco, enApp)] : [vista];
      if (entera) web = new Map(disco);
      abriendo = true;
      W = abre();
      const queda = lee(W);
      abriendo = false;
      antes = vista = valen.find((v) => isDeepStrictEqual(queda, v)) || valen[0];
      assert.deepEqual(queda, vista, 'semilla ' + semilla + ', paso ' + i + (entera ? ' (corte)' : ' (página)'));
    }
    for (let t = desde; t < historia.length; t++) historia[t] = [vista, antes];
  }
  // Al final, con todo guardado, en la app está lo mismo que se ve
  W.Disk.flush();
  const copia = Object.fromEntries([...app].filter(([k]) => k !== NUM));
  assert.deepEqual(copia, vista, 'semilla ' + semilla + ': la copia de la app');
  return cortes;
}
test('Android: se corte cuando se corte, al volver está lo más reciente que llegó a un disco', () => {
  let cortes = 0;
  for (let semilla = 1; semilla <= 400; semilla++) cortes += cortesAlAzar(semilla * 7919);
  assert.ok(cortes > 3000, 'cortes probados: ' + cortes);
});

test('Ordenador: poco después de cambiar algo se pide escribirlo ya, una vez por tanda', async () => {
  let veces = 0;
  const W = cargar(APP, { ventana: { WhiderDesktop: { platform: 'linux', flushStorage: () => veces++ } } });
  await espera(600);
  veces = 0;
  for (let i = 0; i < 5; i++) W.State.addTask({ text: 'Tarea ' + i });
  await espera(600);
  assert.equal(veces, 1);
  W.State.save();
  W.__win.sessionStorage.setItem('whider.algo', '1');
  W.__win.localStorage.setItem('ajeno', '1');
  await espera(600);
  assert.equal(veces, 1, 'sin cambios de WHIDER no se pide nada');
  assert.equal(W.__win.localStorage.getItem('whider.n'), null, 'el número solo hace falta en Android');
});

test('En el navegador no se toca nada', () => {
  const W = cargar(APP);
  assert.equal(W.Disk, undefined);
  W.State.addTask({ text: 'Una' });
  W.State.flush();
  assert.equal(W.__win.localStorage.getItem('whider.n'), null);
});
