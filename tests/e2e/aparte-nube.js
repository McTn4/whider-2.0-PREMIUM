// Lo que se guarda aparte (js/core/vault.js), con cuenta y contra los emuladores: lo de un dispositivo llega al otro al momento,
// lo escrito sin conexión sube al volver y se junta elemento a elemento, solo se descarga el documento que ha cambiado, lo que no
// conoce esta versión se conserva, otra cuenta no ve nada, y al cerrar la sesión o eliminar la cuenta no queda rastro.
/* global N */
const { chromium } = require('playwright');
const { APP } = require('./_util');
const { simular, entrar } = require('./_cuentas');
const { EMU, PROJECT, RUTA, sleep, vacia, lee, pon, todo, deQuien, cuentaViva, hasta, comoGoogle } = require('./_nube');
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  googleWebClientId: 'x',
  requireAccount: true,
  next: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 }
};
let fails = 0;
const ok = (c, m, x) => {
  console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 500) : ''));
  if (!c) fails++;
};
function define() {
  window.N = Whider.Vault.define('notasp', {
    clean: (r) => ({ id: r.id, at: r.at, texto: String(r.texto || ''), dia: r.dia || null }),
    part: (x) => (x.dia ? x.dia.slice(0, 4) : 'sin')
  });
  Whider.Vault.define('trazosp', { heavy: true, clean: (r) => ({ id: r.id, at: r.at, p: r.p || [] }) });
  window.trazos = async (id) => {
    const h = Whider.Vault.sheet('trazosp', id);
    await h.open();
    const n = h.all().length;
    h.close();
    return n;
  };
}
const cerca = (p, fn, arg, ms) => hasta(() => p.evaluate(fn, arg), ms || 12000);

(async () => {
  await vacia();
  const b = await chromium.launch();
  const lista = async (p) => {
    await p.waitForFunction(() => window.Whider && Whider.Vault && Whider.Auth);
    await p.evaluate(define);
  };
  const disp = async (correo, nombre) => {
    const ctx = await b.newContext();
    await ctx.addInitScript((c) => { window.WHIDER_CONFIG = c; }, cfg);
    await ctx.addInitScript(simular);
    await comoGoogle(ctx);
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => { console.log('pageerror', e.message); fails++; });
    await p.goto(APP);
    await p.waitForSelector('#authRoot .provider-btn');
    await entrar(p, correo, nombre);
    await hasta(() => p.evaluate(() => !!Whider.Auth.user && Whider.Vault.status().on), 15000);
    await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); });
    await lista(p);
    return p;
  };
  const A = await disp('ana@ejemplo.com', 'Ana Ruiz');
  const uid = await A.evaluate(() => Whider.Auth.user.uid);

  // Lo que había antes de entrar en el segundo dispositivo
  await A.evaluate(async () => {
    N.put({ id: 'a', texto: 'Dentista', dia: '2027-02-03' });
    N.put({ id: 'b', texto: 'Vuelo', dia: '2028-06-01' });
    const h = Whider.Vault.sheet('trazosp', 'd1');
    await h.open();
    h.change(Array.from({ length: 200 }, (x, i) => ({ id: 't' + i, p: [i, i] })));
    h.close();
  });
  ok(await hasta(async () => { const i = await lee(`users/${uid}/aparte/indice`); return i && Object.keys(JSON.parse(i.pack)).length === 3; }, 12000), 'sube un documento por parte y el índice', await lee(`users/${uid}/aparte/indice`));
  ok(await hasta(() => A.evaluate(() => Whider.Vault.pending() === 0), 5000), 'y ya no queda nada pendiente');
  const B = await disp('ana@ejemplo.com', 'Ana Ruiz');
  ok(await cerca(B, () => N.count() === 2), 'otro dispositivo con la misma cuenta lo recibe');
  ok((await B.evaluate(() => window.trazos('d1'))) === 200 || (await cerca(B, async () => (await window.trazos('d1')) === 200)), 'también el dibujo entero');

  // En directo, y solo se descarga lo que cambia
  const pedidos = [];
  B.on('request', (q) => { const d = (q.postData() || '') + q.url(); if (/aparte/.test(d) && !/\/channel/.test(q.url())) pedidos.push(d); });
  await A.evaluate(() => N.put({ id: 'c', texto: 'Reunión', dia: '2027-03-01' }));
  ok(await cerca(B, () => !!N.get('c'), null, 8000), 'un cambio llega al otro al momento');
  ok(pedidos.length > 0 && pedidos.every((d) => !/notasp-2028|trazosp/.test(d)), 'y solo se descarga el documento que ha cambiado', pedidos.map((d) => d.slice(0, 200)));
  await B.evaluate(() => N.patch('c', { dia: '2028-03-01' }));
  ok(await cerca(A, () => (N.get('c') || {}).dia === '2028-03-01' && N.all().filter((x) => x.id === 'c').length === 1), 'pasarlo a otro año también llega, sin duplicarlo');

  // Sin conexión en los dos, y a la vez: se junta elemento a elemento
  await Promise.all([A, B].map((p) => p.route(RUTA, (r) => r.abort('internetdisconnected'))));
  await A.evaluate(() => { N.patch('a', { texto: 'Dentista (A)' }); N.put({ id: 'solo-a', texto: 'De A', dia: '2027-05-05' }); });
  await sleep(50);
  await B.evaluate(() => { N.remove('b'); N.put({ id: 'solo-b', texto: 'De B', dia: '2027-05-06' }); });
  await sleep(2500);
  ok((await A.evaluate(() => Whider.Vault.pending())) === 2 && (await B.evaluate(() => Whider.Vault.pending())) === 2, 'sin conexión queda pendiente, y guardado aquí');
  await A.reload();
  await lista(A);
  ok(await A.evaluate(() => !!N.get('solo-a') && N.get('a').texto === 'Dentista (A)'), 'al cerrar y abrir sin conexión sigue ahí');
  await Promise.all([A, B].map((p) => p.unroute(RUTA)));
  await Promise.all([A, B].map((p) => p.evaluate(() => window.dispatchEvent(new Event('online')))));
  const igual = () => !!N.get('solo-a') && !!N.get('solo-b') && !N.get('b') && N.get('a').texto === 'Dentista (A)' && Whider.Vault.pending() === 0;
  ok((await cerca(A, igual, null, 30000)) && (await cerca(B, igual, null, 30000)), 'al volver la conexión, los dos quedan iguales con lo de ambos',
    await Promise.all([A, B].map((p) => p.evaluate(() => ({ n: N.all().map((x) => x.id + ':' + x.texto), s: Whider.Vault.status() })))));

  // Lo que ponga una versión más nueva y esta no conozca se conserva
  const ruta = `users/${uid}/aparte/notasp-2027`, antes = await lee(ruta), paq = JSON.parse(antes.pack);
  paq.items.push({ id: 'futuro', at: Date.now(), texto: 'De otra versión', dia: '2027-09-09', color: 'azul' });
  const indice = await lee(`users/${uid}/aparte/indice`), num = JSON.parse(indice.pack);
  num['notasp-2027'] = antes.n + 1;
  await pon(ruta, { n: antes.n + 1, pack: JSON.stringify(paq), at: Date.now() });
  await pon(`users/${uid}/aparte/indice`, { pack: JSON.stringify(num), at: Date.now() });
  ok(await cerca(A, () => !!N.get('futuro')), 'lo que escribe otra versión llega');
  await A.evaluate(() => N.patch('futuro', { texto: 'Cambiado aquí' }));
  ok(await hasta(async () => /Cambiado aquí/.test((await lee(ruta)).pack), 10000), 'se cambia aquí y sube');
  ok(/"color":"azul"/.test((await lee(ruta)).pack), 'y lo que esta versión no conoce sigue estando');

  // Otra cuenta no ve nada
  const C = await disp('bea@ejemplo.com', 'Bea Gil');
  await sleep(1500);
  const deOtra = await C.evaluate((u) => { const F = Whider.Auth.sdk(); return F.getDoc(F.doc(Whider.Auth.db(), 'users', u, 'aparte', 'indice')).then(() => 'leído', (e) => String(e.code)); }, uid);
  ok((await C.evaluate(() => N.count())) === 0 && /permission-denied/.test(deOtra), 'otra cuenta no ve nada de eso', deOtra);

  // Cerrar la sesión: nada en el dispositivo; en la nube sigue
  await B.evaluate(() => Whider.App.logout());
  ok(await hasta(() => B.evaluate(() => !Whider.Auth.user), 15000), 'sesión cerrada en el segundo');
  await sleep(1200);
  const resto = await B.evaluate(async () => {
    const claves = Object.keys(localStorage).filter((k) => k.indexOf('whider.aparte') === 0 && !/^whider\.aparte\.v1$/.test(k));
    const db = await new Promise((r) => { const q = indexedDB.open('whider-aparte', 1); q.onsuccess = () => r(q.result); q.onerror = () => r(null); });
    const n = await new Promise((r) => { const q = db.transaction('docs').objectStore('docs').count(); q.onsuccess = () => r(q.result); });
    db.close();
    return { claves, n };
  });
  ok(!resto.claves.length && resto.n === 0, 'al cerrar la sesión no queda nada en el dispositivo', resto);
  ok((await lee(ruta)) !== null, 'y en la nube sigue estando');

  // Al volver a entrar
  const D = await disp('ana@ejemplo.com', 'Ana Ruiz');
  ok(await cerca(D, () => N.count() >= 4), 'al volver a entrar, vuelve todo');

  // Eliminar la cuenta: en la nube no queda nada, y el otro dispositivo se vacía
  await A.evaluate(() => { Whider.App.deleteAccount(); });
  ok(await hasta(async () => !(await cuentaViva(uid)), 30000), 'cuenta eliminada');
  await sleep(1500);
  const queda = await deQuien(uid);
  ok(queda.length === 0, 'en la nube no queda nada suyo', queda);
  ok(await hasta(() => D.evaluate(() => !Whider.Auth.user && N.count() === 0), 20000), 'y el otro dispositivo se vacía solo');
  await sleep(2500);
  ok((await todo('users/' + uid)).length === 0, 'sin que nadie vuelva a subirlo', await deQuien(uid));

  await b.close();
  console.log(fails ? '\n' + fails + ' FALLOS' : '\nAparte en la nube OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
