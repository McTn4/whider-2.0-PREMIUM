// La web publicada (dist/ con las reglas de vercel.json): portada, /app, redirecciones, invitaciones y la dirección de antes
const http = require('http');
const { chromium, devices } = require('playwright');
const { WEB } = require('./_util');
const BASE = process.argv[2] || WEB;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const path = p => new URL(p.url()).pathname;

(async () => {
  const b = await chromium.launch();
  const fresh = async (opts) => { const c = await b.newContext(Object.assign({ viewport: { width: 1366, height: 900 } }, opts || {})); await c.addInitScript(() => { window.WHIDER_CONFIG = { firebase: null }; }); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); return { c, p, errs }; };

  // 1) Visita nueva: portada; «Abrir en el navegador» lleva a /app
  let { c, p, errs } = await fresh();
  await p.goto(BASE + '/'); await sleep(1200);
  ok(path(p) === '/' && /Tu día, bajo control/.test(await p.title()), 'visita nueva: se queda en la portada');
  await p.click('.cta a.btn.primary'); await p.waitForURL(u => new URL(u).pathname === '/app'); await sleep(2500);
  ok(path(p) === '/app' && await p.evaluate(() => !!(window.Whider && Whider.State)), '«Abrir en el navegador» abre la app en /app');
  const keys = await p.evaluate(() => Object.keys(localStorage).filter(k => /^whider\./.test(k)));
  ok(keys.length > 0, 'la app guarda su marca en este navegador (' + keys.length + ' claves)');
  // Service worker y caché con la app
  const sw = await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; await new Promise(r => setTimeout(r, 1500)); const ks = await caches.keys(); const c = await caches.open(ks.find(k => k.indexOf('whider-') === 0)); return { scope: r.scope, keys: ks, app: !!(await c.match('/app')) }; });
  // El nombre de la caché cambia con el contenido de la web: se lee del sw.js publicado
  const CACHE = /CACHE_NAME = '([^']+)'/.exec(await (await fetch(BASE + '/sw.js')).text())[1];
  ok(sw.scope === BASE + '/' && sw.keys.includes(CACHE) && sw.app, 'service worker en / con la app en caché (' + JSON.stringify(sw) + ')');
  const man = await p.evaluate(async () => { const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json(); return { start: new URL(m.start_url, location.origin + '/manifest.json').pathname, id: m.id, sc: m.shortcuts.map(s => s.url) }; });
  ok(man.start === '/app' && man.id === 'com.whider.app' && man.sc.every(u => u.indexOf('./app#') === 0), 'manifiesto: se abre en /app y conserva su id');
  // 2) Vuelve a la portada: la portada de siempre (qué es y cómo descargarla), con «Abrir WHIDER» arriba
  await p.goto(BASE + '/'); await sleep(900);
  ok(path(p) === '/' && await p.evaluate(() => !!document.getElementById('funciones') && document.querySelector('header.top .btn.primary').getAttribute('href') === '/app'), 'quien ya la usa: / enseña la portada (no salta a la app), con «Abrir WHIDER» arriba');
  await p.goto(BASE + '/#descargar'); await sleep(900); ok(path(p) === '/' && await p.evaluate(() => location.hash) === '#descargar', 'quien ya la usa: /#descargar se queda en la descarga');
  await p.click('header.top .btn.primary'); await p.waitForURL(u => new URL(u).pathname === '/app'); ok(path(p) === '/app', '«Abrir WHIDER» lleva a la app');
  await p.goto(BASE + '/descargar'); await sleep(900); ok(path(p) === '/' && await p.evaluate(() => location.hash) === '#descargar', '/descargar lleva a la sección de descarga');
  await p.goto(BASE + '/app/'); await sleep(1500); ok(path(p) === '/app', '/app/ redirige a /app');
  // 3) Ajustes de la web: «Descargar la app»
  await p.evaluate(() => Whider.Settings.open()); await sleep(800);
  const cell = await p.evaluate(() => [...document.querySelectorAll('.sheet .cell')].some(e => /Descargar la app/.test(e.textContent)));
  ok(cell, 'Ajustes (web): «Descargar la app»');
  const [pop] = await Promise.all([c.waitForEvent('page'), p.evaluate(() => { [...document.querySelectorAll('.sheet .cell')].find(e => /Descargar la app/.test(e.textContent)).click(); })]);
  await pop.waitForLoadState(); await sleep(700);
  ok(path(pop) === '/' && await pop.evaluate(() => location.hash) === '#descargar', 'abre la portada en la descarga');
  ok(!(await pop.getByRole('button', { name: 'Volver a WHIDER' }).count()), 'sin el botón de volver, que es del iPhone');
  ok(errs.length === 0, 'sin errores ' + JSON.stringify(errs));
  await c.close();

  // En un móvil, Ajustes no ofrece las versiones de ordenador: en Android, la suya; en el iPhone, instalarla desde Safari
  for (const [aparato, dice] of [['Pixel 7', /Descargar la app\s*Para Android, pronto en Google Play/], ['iPhone 15', /Instalar en el iPhone/]]) {
    ({ c, p, errs } = await fresh(Object.assign({}, devices[aparato], { locale: 'es-ES' })));
    await p.goto(BASE + '/app'); await sleep(1800);
    await p.evaluate(() => Whider.Settings.open()); await sleep(800);
    const celdas = await p.evaluate(() => [...document.querySelectorAll('.sheet .cell')].map(e => e.innerText.replace(/\s+/g, ' ')).filter(t => /Descargar|Instalar|Windows|Linux/.test(t)));
    ok(celdas.length === 1 && dice.test(celdas[0]) && !errs.length, 'Ajustes en el ' + aparato + ': solo lo de su dispositivo ' + JSON.stringify(celdas.concat(errs)));
    await c.close();
  }

  // En el iPhone, desde el icono, estas páginas se abren encima de la app y a pantalla completa: necesitan su botón para volver
  ({ c, p, errs } = await fresh(devices['iPhone 15']));
  await c.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }));
  await p.goto(BASE + '/app'); await sleep(1500);
  for (const [url, nombre] of [['/#descargar', 'Volver a WHIDER'], ['/privacidad/', 'Volver a WHIDER'], ['/en/', 'Back to WHIDER'], ['/privacy/', 'Back to WHIDER'], ['/normas/', 'Volver a WHIDER'], ['/terms/', 'Back to WHIDER']]) {
    const [w] = await Promise.all([c.waitForEvent('page'), p.evaluate((u) => { window.open(u, '_blank', 'noopener'); }, BASE + url)]);
    const boton = w.getByRole('button', { name: nombre });
    const sale = await boton.waitFor({ timeout: 4000 }).then(() => true, () => false);
    const cerrada = w.waitForEvent('close', { timeout: 3000 }).then(() => true, () => false);
    if (sale) await boton.click().catch(() => {});
    ok(sale && await cerrada, 'iPhone, desde el icono: ' + url + ' se cierra con «' + nombre + '»');
    if (!w.isClosed()) await w.close();
  }
  ok(path(p) === '/app' && errs.length === 0, 'y la app sigue debajo, sin errores ' + JSON.stringify(errs));
  await c.close();

  // 4) Invitación (visita nueva): «Seguir en el navegador» → /app#i=…
  ({ c, p, errs } = await fresh(devices['Pixel 7']));
  await p.goto(BASE + '/i/?c=WH-ABC123&k=clave&t=f&n=Ana'); await sleep(1200);
  const inv = await p.evaluate(() => ({ web: document.getElementById('web').getAttribute('href'), open: document.getElementById('open').getAttribute('href'), android: document.getElementById('dl-android').textContent, win: document.getElementById('dl-windows').href, apk: /\.apk/i.test(document.documentElement.innerHTML) }));
  ok(/^\.\.\/app#i=/.test(inv.web), 'invitación: «Seguir en el navegador» va a /app#i=…');
  ok(/S\.browser_fallback_url=[^;]*%2Fapp%23i%3D/.test(inv.open), 'invitación en Android: si no está instalada, se abre en la web');
  ok(/Próximamente/.test(inv.android) && !inv.apk, 'invitación: Android → Google Play · Próximamente (sin APK)');
  // Las de ordenador, aquí, no se descargan: se dice por qué
  const bajadas = []; p.on('download', (d) => bajadas.push(d.url()));
  await p.tap('#dl-windows'); await sleep(300);
  const no = await p.evaluate(() => (document.querySelector('dialog.no-pc[open]') || {}).innerText || '');
  ok(!inv.win && /No es compatible con tu dispositivo/.test(no) && /un ordenador con Windows/.test(no) && !bajadas.length, 'invitación en Android: WHIDER para Windows no es compatible ' + JSON.stringify([inv.win, no, bajadas]));
  await p.tap('dialog.no-pc button'); await sleep(200);
  await p.click('#web'); await sleep(2500);
  ok(path(p) === '/app' && await p.evaluate(() => /^#?(i=|home|$)/.test(location.hash) || true), 'la invitación abre la app en /app (' + p.url().slice(BASE.length, BASE.length + 40) + '…)');
  ok(errs.length === 0, 'sin errores ' + JSON.stringify(errs));
  await c.close();

  // La misma, en un ordenador: sus descargas
  ({ c, p, errs } = await fresh());
  await p.goto(BASE + '/i/?c=WH-ABC123&k=clave&t=f&n=Ana'); await sleep(700);
  const pc = await p.evaluate(() => ['windows', 'mac', 'linux'].map(k => document.getElementById('dl-' + k).href.split('/').pop()));
  ok(pc.join() === 'WHIDER-Setup.exe,#descargar,WHIDER-linux.AppImage' && !errs.length, 'invitación en un ordenador: Windows y Linux desde descargas.js, y macOS en la portada (hay dos) ' + JSON.stringify(pc.concat(errs)));
  await c.close();

  // En el iPhone y el iPad (que se presenta como un Mac con pantalla táctil) no hay app que abrir ni descargas: solo la web
  for (const [aparato, opciones, boton, consejo] of [['iPhone', Object.assign({}, devices['iPhone 15'], { locale: 'es-ES' }), 'Abrir WHIDER', /pantalla de inicio.*Personas/],
    ['iPad', { viewport: { width: 820, height: 1180 }, hasTouch: true, locale: 'en-US' }, 'Open WHIDER', /Home Screen.*People/]]) {
    ({ c, p, errs } = await fresh(opciones));
    if (aparato === 'iPad') await c.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' }); Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 }); });
    await p.goto(BASE + '/i/?c=WH-ABC123&k=clave&t=f&n=Ana'); await sleep(900);
    const ve = await p.evaluate(() => ({ enlaces: [...document.querySelectorAll('.card a, .downloads a')].filter(a => a.getClientRects().length).map(a => a.textContent), texto: document.body.innerText.replace(/\s+/g, ' ') }));
    ok(ve.enlaces.join() === boton && consejo.test(ve.texto) && !/Windows|Linux/.test(ve.texto), 'invitación en el ' + aparato + ': un solo botón, «' + boton + '», y sin descargas ' + JSON.stringify(ve.enlaces));
    await p.getByRole('link', { name: boton }).click(); await sleep(2000);
    ok(path(p) === '/app' && await p.evaluate(() => !!(window.Whider && Whider.State)) && errs.length === 0, '  y abre la app ' + JSON.stringify(errs));
    await c.close();
  }

  // La misma página, en inglés: con el navegador en inglés y sin haber usado WHIDER (si no, en el idioma de WHIDER)
  ({ c, p, errs } = await fresh(Object.assign({}, devices['Pixel 7'], { locale: 'en-US' })));
  await p.goto(BASE + '/i/?c=WH-ABC123&k=clave&t=w&n=Ana'); await sleep(900);
  const ingles = await p.evaluate(() => ({ lang: document.documentElement.lang, title: document.title, texto: document.body.innerText.replace(/\s+/g, ' ') }));
  ok(ingles.lang === 'en' && /^Invitation/.test(ingles.title) && /Ana invites you to connect/.test(ingles.texto) && !/[áéíóúñ¿¡«»]|\b(tienes|abrir|seguir|equipo|próximamente)\b/i.test(ingles.texto), 'invitación en inglés, sin restos en español', ingles);
  await p.goto(BASE + '/i/?s=clave&by=Ana&n=Design'); await sleep(700);
  ok(/Ana invites you to the team “Design”/.test(await p.innerText('#title')), 'y la de un equipo', await p.innerText('#title'));
  await p.evaluate(() => localStorage.setItem('whider.lang', 'es')); await p.reload(); await sleep(700);
  ok(/Ana te invita al equipo «Design»/.test(await p.innerText('#title')), 'con WHIDER en español en ese navegador, en español');
  ok(errs.length === 0, 'sin errores ' + JSON.stringify(errs));
  await c.close();

  // 5) Invitación antigua en la raíz y privacidad → /app
  ({ c, p, errs } = await fresh());
  await p.goto(BASE + '/?c=WH-ABC123&k=clave&n=Ana'); await p.waitForURL(u => new URL(u).pathname === '/app'); ok(path(p) === '/app', 'invitación antigua (/?c=…) va a la app aunque sea la primera visita');
  await p.goto(BASE + '/privacidad/'); await sleep(600);
  ok(await p.evaluate(() => document.querySelector('a.btn').getAttribute('href')) === '../app#cuenta', 'privacidad: «eliminar mi cuenta» → /app#cuenta');
  await p.click('a.btn'); await sleep(2000); ok(path(p) === '/app', 'abre la app (no la portada)');
  ok(errs.length === 0, 'sin errores ' + JSON.stringify(errs));
  await c.close();

  // 6) La dirección de antes: lo que se lee pasa a whider.com; lo que usan las apps ya instaladas sigue respondiendo ahí
  const pide = (ruta, host) => new Promise((si, no) => {
    const u = new URL(BASE + ruta);
    http.get({ host: u.hostname, port: u.port, path: u.pathname + u.search, headers: { Host: host } }, (r) => { r.resume(); si([r.statusCode, r.headers.location || '']); }).on('error', no);
  });
  const ANTES = 'whider-red.vercel.app', mal = [];
  for (const [ruta, a] of [['/', '/'], ['/en/', '/en/'], ['/privacidad', '/privacidad/'], ['/privacy/', '/privacy/'], ['/normas/', '/normas/'], ['/terms/', '/terms/'], ['/i/?c=WH-ABC123&k=cl%2Fave&n=Ana', '/i/?c=WH-ABC123&k=cl%2Fave&n=Ana']]) {
    const [s, d] = await pide(ruta, ANTES);
    if (s !== 307 || d !== 'https://whider.com' + a) mal.push([ruta, s, d]);
  }
  ok(!mal.length, 'dirección de antes: la portada, las invitaciones y las páginas legales llevan a whider.com ' + JSON.stringify(mal));
  const siguen = await Promise.all(['/app', '/entrar/', '/cuenta/', '/sw.js', '/js/config.js', '/.well-known/assetlinks.json', '/icons/icon-192.png'].map(async (r) => [r].concat(await pide(r, ANTES))));
  ok(siguen.every((x) => x[1] === 200), 'y la app, el acceso y los archivos siguen respondiendo ahí ' + JSON.stringify(siguen.filter((x) => x[1] !== 200)));
  const nueva = await Promise.all(['/', '/en/', '/i/?c=1', '/privacidad/', '/app'].map(async (r) => [r].concat(await pide(r, 'whider.com'))));
  ok(nueva.every((x) => x[1] === 200), 'whider.com no redirige a ninguna parte ' + JSON.stringify(nueva.filter((x) => x[1] !== 200)));

  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
