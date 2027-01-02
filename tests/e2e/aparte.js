// Lo que se guarda aparte (js/core/vault.js: eventos, dibujos, avisos…), en el navegador: sigue ahí al recargar, también lo
// pesado (IndexedDB); dos pestañas a la vez no se pisan; la copia de seguridad lo lleva y lo devuelve; y «Borrar todos los
// datos» lo quita. Con una colección de prueba ligera (una por año) y otra pesada.
/* global N, hoja, h1 */
const { chromium } = require('playwright');
const { APP, sleep } = require('./_util');

let fails = 0;
const ok = (c, m, x) => {
  console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 400) : ''));
  if (!c) fails++;
};
async function espera(p, fn, arg, ms) {
  const fin = Date.now() + (ms || 5000);
  while (Date.now() < fin) {
    if (await p.evaluate(fn, arg)) return true;
    await sleep(80);
  }
  return false;
}
/** Las dos colecciones de la prueba, en window.N (notas, por año) y window.T (trazos, pesada) */
function define() {
  window.N = Whider.Vault.define('notasp', {
    clean: (r) => ({ id: r.id, at: r.at, texto: String(r.texto || ''), dia: r.dia || null }),
    part: (x) => (x.dia ? x.dia.slice(0, 4) : 'sin')
  });
  Whider.Vault.define('trazosp', { heavy: true, clean: (r) => ({ id: r.id, at: r.at, p: r.p || [] }) });
  window.hoja = (id) => Whider.Vault.sheet('trazosp', id);
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null, next: true };
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() }));
  });
  const errs = [];
  const lista = async (p) => {
    await p.waitForFunction(() => window.Whider && Whider.Vault && Whider.Editor && document.querySelector('.screen.active .inner'));
    await p.evaluate(define);
  };
  const abrir = async () => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(APP);
    await lista(p);
    return p;
  };
  const A = await abrir();

  // Ligera: cada una en el documento de su año
  await A.evaluate(() => {
    N.put({ id: 'a', texto: 'Dentista', dia: '2027-02-03' });
    N.put({ id: 'b', texto: 'Vuelo', dia: '2028-06-01' });
    N.put({ id: 'c', texto: 'Algún día' });
  });
  // Pesada: un dibujo con muchos trazos
  await A.evaluate(async () => {
    const h = hoja('d1');
    await h.open();
    h.change(Array.from({ length: 300 }, (x, i) => ({ id: 't' + i, p: [i, i, i + 1, i + 1] })));
    window.h1 = h;
  });
  await A.evaluate(() => Whider.Vault.warm());
  await sleep(700);
  const claves = await A.evaluate(() => Object.keys(localStorage).filter((k) => k.indexOf('whider.aparte') === 0).sort());
  ok(claves.includes('whider.aparte.notasp-2027') && claves.includes('whider.aparte.notasp-2028') && claves.includes('whider.aparte.notasp-sin') && !claves.some((k) => /trazosp/.test(k)),
    'lo ligero va en localStorage, un documento por año; lo pesado, no', claves);

  await A.reload();
  await lista(A);
  const tras = await A.evaluate(async () => {
    const h = hoja('d1');
    await h.open();
    const out = { notas: N.all().map((x) => x.texto).sort(), trazos: h.all().length, t7: (h.all().find((x) => x.id === 't7') || {}).p };
    h.close();
    return out;
  });
  ok(tras.notas.join() === 'Algún día,Dentista,Vuelo' && tras.trazos === 300 && String(tras.t7) === '7,7,8,8', 'al recargar sigue todo', tras);

  // Cambiar de año mueve el elemento de documento, sin duplicarlo
  await A.evaluate(() => N.patch('a', { dia: '2028-01-10' }));
  const mudado = await A.evaluate(() => ({ n: N.all().filter((x) => x.id === 'a').length, docs: Object.keys(Whider.Vault.data()).sort() }));
  ok(mudado.n === 1 && !mudado.docs.includes('notasp-2027'), 'cambiar de año lo pasa al otro documento, sin duplicarlo', mudado);

  // Dos pestañas
  const B = await abrir();
  ok(await B.evaluate(() => N.count()) === 3, 'otra pestaña abre con lo mismo');
  await A.evaluate(() => N.put({ id: 'd', texto: 'De la primera', dia: '2028-03-01' }));
  ok(await espera(B, () => !!N.get('d')), 'lo que se crea en una aparece en la otra');
  // Cinco veces seguidas: el navegador reparte lo guardado entre las pestañas con retraso, y quien guarda la última tapa a la otra
  let pisadas = 0;
  for (let v = 0; v < 5; v++) {
    await Promise.all([A, B].map((p, k) => p.evaluate(([n, r]) => { for (let i = 0; i < 6; i++) N.put({ id: n + r + i, texto: n + i, dia: '2028-03-0' + (i + 1) }); }, ['AB'[k], v])));
    const juntas = (p) => espera(p, (r) => N.all().filter((x) => x.id[1] === String(r) && /^[AB]\d\d$/.test(x.id)).length === 12, v, 4000);
    if (!(await juntas(A)) || !(await juntas(B))) pisadas++;
  }
  ok(!pisadas, 'escribiendo en las dos a la vez, cinco veces, ninguna pisa a la otra', pisadas);
  await A.evaluate(() => N.all().filter((x) => /^[AB][1-4]\d$/.test(x.id)).forEach((x) => N.remove(x.id)));
  await B.evaluate(() => N.remove('b'));
  ok(await espera(A, () => !N.get('b')), 'lo que se borra en una se borra en la otra');
  // El mismo dibujo, abierto en las dos
  await Promise.all([A, B].map((p) => p.evaluate(async () => { window.h1 = hoja('d1'); await window.h1.open(); })));
  await Promise.all([A, B].map((p, k) => p.evaluate((n) => h1.change([{ id: 'nuevo' + n, p: [1, 2, 3, 4] }]), k)));
  const trazos = await Promise.all([A, B].map((p) => espera(p, () => h1.all().filter((x) => /^nuevo[01]$/.test(x.id)).length === 2, null, 6000)));
  ok(trazos.every(Boolean), 'un dibujo abierto en las dos pestañas recibe lo de la otra, también dibujando a la vez', trazos);

  // Copia de seguridad: lleva lo de aparte y lo devuelve después de borrarlo todo
  const copia = await A.evaluate(() => Whider.Vault.warm().then(() => JSON.stringify(Whider.Backup.data())));
  const dentro = JSON.parse(copia).aparte || {};
  ok(dentro['notasp-2028'] && dentro['trazosp-d1'] && dentro['trazosp-d1'].length === 302, 'la copia lleva eventos y dibujos', Object.keys(dentro));
  await A.evaluate(() => Whider.State.resetAll());
  ok(await espera(A, () => N.count() === 0 && !Object.keys(Whider.Vault.data()).length), '«Borrar todos los datos» quita también lo de aparte', await A.evaluate(() => Object.keys(Whider.Vault.data())));
  ok(await espera(B, () => N.count() === 0), 'y en la otra pestaña');
  await A.evaluate((c) => Whider.Backup.restore(JSON.parse(c)), copia);
  const vuelto = await A.evaluate(async () => { const h = hoja('d1'); await h.open(); return { n: N.count(), t: h.all().length }; });
  ok(vuelto.n === 15 && vuelto.t === 302, 'y la copia lo devuelve todo', vuelto);

  ok(!errs.length, 'sin errores de JavaScript', errs);
  await b.close();
  console.log(fails ? '\n' + fails + ' FALLOS' : '\nAparte OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
