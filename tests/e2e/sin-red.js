// La web publicada (dist/) con mala red. Un servidor propio la sirve bien, colgada (acepta y no contesta), con errores
// o en una versión nueva, y se comprueba que:
//  - Con la red colgada, con el servidor caído o sin conexión, la app se abre con lo guardado.
//  - No se guardan direcciones con datos («?title=…»: lo que se comparte con WHIDER).
//  - Una pestaña abierta con la versión anterior puede seguir abriendo el Cuaderno después de publicar otra.
//  - Si la versión nueva no se puede descargar entera, sigue la anterior, completa.
//  - En el iPhone, desde el icono, la página para entrar con la cuenta se abre y se puede cerrar (ocupa toda la pantalla).
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
require('./_util'); // con WHIDER_NEXT=1, lo de la 2.0 a la vista

const DIST = path.join(__dirname, '..', '..', 'dist');
const PUERTO = 8767, WEB = 'http://localhost:' + PUERTO;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 400) : '')); if (!c) fails++; };

let modo = 'bien', version = 1, falta = '';
const vivos = new Set();
const CUADERNO = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => /^cuaderno\.[0-9a-f]+\.js$/.test(f))[0];
const NUEVO = 'cuaderno.ffffffffff.js';
const srv = http.createServer((q, s) => {
  const ruta = decodeURIComponent(q.url.split('?')[0]);
  if (modo === 'colgada') return;
  if (modo === 'caida') { s.writeHead(503); s.end('Servidor caído'); return; }
  if (falta && ruta.includes(falta)) { s.writeHead(500); s.end(); return; }
  let f = ruta === '/app' ? '/app.html' : ruta.replace(/\/$/, '/index.html');
  if (version > 1) {
    // La versión nueva: otro paquete del Cuaderno; el de antes ya no está
    if (f === '/assets/' + CUADERNO) { s.writeHead(404); s.end(); return; }
    if (f === '/assets/' + NUEVO) f = '/assets/' + CUADERNO;
  }
  fs.readFile(path.join(DIST, f), (e, b) => {
    if (e) { s.writeHead(404); s.end(); return; }
    if (version > 1 && /^\/(sw\.js|app\.html)$/.test(f)) b = Buffer.from(String(b).replace(/(CACHE_NAME = '[^']*)'/, "$1-v" + version + "'").split(CUADERNO).join(NUEVO));
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': /^\/assets\//.test(f) ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate' });
    s.end(b);
  });
});
srv.on('connection', (c) => { vivos.add(c); c.on('close', () => vivos.delete(c)); });
const cambiar = (m) => { modo = m; vivos.forEach((c) => c.destroy()); };

async function nueva(b) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, locale: 'es-ES' });
  // La configuración de cada despliegue (js/config.js) pide cuenta: aquí, sin ella
  await ctx.route('**/js/config.js', (r) => r.continue());
  await ctx.addInitScript(() => {
    Object.defineProperty(window, 'WHIDER_CONFIG', { get: () => ({ firebase: null }), set: () => {}, configurable: true });
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() }));
  });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(WEB + '/app');
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => caches.keys().then((k) => (k.length ? caches.open(k[0]).then((c) => c.keys()).then((x) => x.length) : 0)).then((n) => n > 12), null, { timeout: 15000 });
  await p.reload();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller && window.Whider && document.querySelector('.screen.active'), null, { timeout: 15000 });
  return { ctx, p };
}
/** Abre la app desde cero y dice cuánto tarda (o -1 si no se abre en 12 s) */
async function abrir(p, url) {
  const t = Date.now();
  try {
    await p.goto(url || WEB + '/app', { timeout: 12000, waitUntil: 'commit' });
    await p.waitForFunction(() => window.Whider && Whider.State && document.querySelector('.screen.active'), null, { timeout: 12000 });
    return Date.now() - t;
  } catch (e) { return -1; }
}

(async () => {
  await new Promise((r) => srv.listen(PUERTO, r));
  const b = await chromium.launch();

  /* 1. Mala red */
  const { ctx, p } = await nueva(b);
  let t = await abrir(p);
  ok(t >= 0 && t < 3000, 'con red, se abre al momento (' + t + ' ms)');
  cambiar('colgada');
  t = await abrir(p);
  ok(t >= 0 && t < 6500, 'con la red colgada, se abre con lo guardado (' + t + ' ms)');
  t = await abrir(p);
  ok(t >= 0 && t < 2500, 'y la siguiente vez ya no la espera (' + t + ' ms)');
  for (const red of ['colgada', 'caida']) {
    cambiar(red);
    const [v] = await Promise.all([ctx.waitForEvent('page'), p.evaluate(() => { window.open('entrar/?p=google.com&s=' + 'a'.repeat(48) + '&to=icono', 'whider-entrar'); })]);
    const cierra = await v.waitForSelector('#cancel:not([hidden])', { timeout: 6500 }).catch(() => null);
    const cerrada = v.waitForEvent('close', { timeout: 3000 }).then(() => true, () => false);
    if (cierra) await cierra.click().catch(() => {});
    ok(cierra && (await cerrada), 'con la red ' + red + ', la página para entrar desde el icono del iPhone se abre y se cierra con «Cancelar»', cierra ? '' : await Promise.race([v.evaluate(() => document.body.innerText.slice(0, 200)).catch((e) => e.message.slice(0, 80)), sleep(1500).then(() => 'no llega a cargarse')]));
    if (!v.isClosed()) await v.close();
  }
  cambiar('caida');
  t = await abrir(p);
  ok(t >= 0 && t < 3000, 'con el servidor caído, también (' + t + ' ms)');
  await ctx.setOffline(true);
  t = await abrir(p, WEB + '/app?title=Compartido');
  ok(t >= 0 && t < 3000, 'y sin conexión (' + t + ' ms)');
  // Las demás páginas: están guardadas las que abre la app y la de las invitaciones; con el resto, se va a la app
  for (const [u, suyo] of [['/privacidad/', /Política de privacidad/], ['/privacy/', /Privacy policy/], ['/normas/', /Normas de uso/], ['/terms/', /Terms of use/], ['/i/?c=WH-ABC123&k=x&t=f&n=Ana', /Ana te invita/]]) {
    const visto = await p.goto(WEB + u).then(() => p.evaluate(() => document.body.innerText), (e) => e.message);
    ok(suyo.test(visto), 'sin conexión se abre ' + u, visto.slice(0, 120));
  }
  t = await abrir(p, WEB + '/conectar/');
  ok(t >= 0 && new URL(p.url()).pathname === '/app', 'y lo que no está guardado lleva a la app', p.url());
  await ctx.setOffline(false);
  cambiar('bien');

  /* 2. Lo que se comparte no se queda en la caché */
  t = await abrir(p, WEB + '/app?title=Privado&text=Secreto');
  await sleep(600);
  const guardado = await p.evaluate(async () => { const o = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) o.push(r.url); return o; });
  ok(t >= 0 && guardado.length > 12 && !guardado.some((u) => u.includes('?')), 'no se guardan direcciones con datos', guardado.filter((u) => u.includes('?')));
  ok(!p.errs.length, 'sin errores', p.errs);
  await ctx.close();

  /* 3. Se publica otra versión con una pestaña abierta */
  {
    const { ctx: c2, p: q } = await nueva(b);
    version = 2;
    await q.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    const paso = await q.waitForFunction(() => caches.keys().then((k) => k.some((x) => /-v2$/.test(x)) && navigator.serviceWorker.getRegistration().then((r) => !r.installing && !r.waiting)), null, { timeout: 15000 }).then(() => true, () => false);
    ok(paso, 'la versión nueva se instala sola');
    await sleep(500);
    await q.evaluate(() => Whider.Router.go('notes'));
    const edita = await q.waitForFunction(() => window.Whider.Blocks && !document.querySelector('.pg-loading'), null, { timeout: 8000 }).then(() => true, () => false);
    ok(edita, 'la pestaña que ya estaba abierta sigue pudiendo abrir el Cuaderno', await q.evaluate(() => document.querySelector('#screen-notes').innerText.slice(0, 120)));
    t = await abrir(q);
    ok(t >= 0 && (await q.evaluate(() => JSON.stringify(window.WHIDER_CHUNKS))).includes('ffffffffff'), 'al recargar, ya es la nueva');

    /* 4. La siguiente no se puede descargar entera */
    version = 3; falta = 'assets/app.';
    await q.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).catch(() => {}));
    await sleep(2500);
    await c2.setOffline(true);
    t = await abrir(q);
    ok(t >= 0, 'si la siguiente no llega entera, sin conexión se sigue abriendo la que había (' + t + ' ms)');
    const caches3 = await q.evaluate(() => caches.keys());
    ok(caches3.length <= 3, 'no se acumulan versiones viejas', caches3);
    await c2.close();
  }

  await b.close();
  srv.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
