// El sistema corta la app de Android justo después de un cambio (al deslizarla fuera, por falta de memoria o al
// actualizarla). El navegador que lleva dentro aún no ha escrito localStorage en su disco: lo último tiene que volver
// igualmente, desde el almacén de la app (js/core/disk.js). Aquí el navegador se mata de verdad, con kill -9; el
// almacén de la app es un servidor aparte que, como en el teléfono, sobrevive al corte.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 600) : '')); if (!c) fails++; };

(async () => {
  // El almacén de la app (SharedPreferences)
  const guardado = {};
  const srv = http.createServer((q, s) => {
    let cuerpo = '';
    q.on('data', (d) => { cuerpo += d; });
    q.on('end', () => {
      s.setHeader('access-control-allow-origin', '*');
      if (q.method === 'POST') {
        const o = JSON.parse(cuerpo);
        Object.keys(o).forEach((k) => { if (o[k] === null) delete guardado[k]; else guardado[k] = o[k]; });
        return s.end('true');
      }
      if (q.url === '/claves') return s.end(JSON.stringify(Object.keys(guardado)));
      const k = decodeURIComponent(q.url.split('?')[1] || '');
      s.statusCode = k in guardado ? 200 : 204;
      s.end(guardado[k] || '');
    });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));

  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'whider-corte-'));
  const errs = [];
  const abre = async (conApp) => {
    const ctx = await chromium.launchPersistentContext(perfil, { serviceWorkers: 'block', viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true, locale: 'es-ES' });
    await ctx.addInitScript(({ url, conApp }) => {
      window.WHIDER_CONFIG = { firebase: null };
      if (!conApp) return;
      const pide = (m, ruta, d) => { const x = new XMLHttpRequest(); x.open(m, url + ruta, false); x.send(d); return x.status === 200 ? x.responseText : null; };
      window.WhiderAndroid = {
        storeGet: (k) => pide('GET', '/?' + encodeURIComponent(k)), storeKeys: () => pide('GET', '/claves'),
        storeSet: (k, v) => { pide('POST', '/', JSON.stringify({ [k]: v })); }, storeSetMany: (j) => pide('POST', '/', j) === 'true',
        fontScale: () => 1, installer: () => 'com.android.vending', getNotificationPermission: () => 'granted', syncReminders: () => {}, showNotification: () => {}
      };
    }, { url: 'http://127.0.0.1:' + srv.address().port, conApp });
    const p = ctx.pages()[0] || await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    if (!conApp) { await p.goto(APP.replace(/\/app$/, '/manifest.json')); return { ctx, p }; }
    await p.goto(APP);
    await p.waitForFunction(() => window.Whider && Whider.State && document.querySelector('.screen.active'));
    return { ctx, p };
  };
  /** Todo a la vez, sin avisar: lo que no esté en el disco se pierde */
  const corta = async () => { try { execFileSync('pkill', ['-9', '-f', '--', '--user-data-dir=' + perfil]); } catch (e) { /* ya no está */ } await sleep(700); };

  let { p } = await abre(true);
  await p.evaluate(() => {
    const W = window.Whider;
    W.State.setMeta('onboarded', true);
    W.State.setMeta('firstSteps', { hidden: true });
    localStorage.setItem('whider.seenVersion', '999.0.0');
    W.State.addTask({ text: 'Primera' });
    W.Pages.create({ title: 'Se borrará', blocks: [W.Pages.block('p', 'Provisional')] });
  });
  // Pasados 5 s, lo de hasta aquí ya está en el disco del navegador; lo que viene, no
  await sleep(7500);
  await p.evaluate(() => {
    const W = window.Whider;
    W.State.addTask({ text: 'Comprar pan' });
    W.State.setSetting('theme', 'light');
    W.Pages.create({ title: 'Receta', blocks: [W.Pages.block('p', 'Harina y agua')] });
    W.Pages.forget(W.Pages.all().find((m) => m.title === 'Se borrará').id, Date.now());
    localStorage.setItem('whider.lang', 'en');
  });
  await sleep(1500);
  await corta();

  // Lo que quedó en el disco del navegador (si un día Chromium lo escribe todo enseguida, esta prueba ya no hará falta)
  const c = await abre(false);
  const disco = await c.p.evaluate(() => JSON.parse(localStorage.getItem('whider.v1') || '{"tasks":[]}').tasks.map((t) => t.text));
  console.log('     en el disco del navegador: ' + JSON.stringify(disco) + (disco.includes('Comprar pan') ? '  ← ya estaba todo' : ' (atrasado)'));
  await c.ctx.close();

  ({ p } = await abre(true));
  const vuelve = () => p.evaluate(() => {
    const W = window.Whider;
    const pg = W.Pages.all().find((m) => m.title === 'Receta');
    return { tareas: W.State.tasks.map((t) => t.text).sort(), tema: document.documentElement.getAttribute('data-theme'), idioma: W.I18n.lang, paginas: W.Pages.all().map((m) => m.title), texto: pg ? W.Pages.content(pg.id).blocks.map((b) => b.x) : null };
  });
  let v = await vuelve();
  ok(JSON.stringify(v.tareas) === '["Comprar pan","Primera"]', 'la tarea añadida justo antes del corte está', v);
  ok(v.tema === 'light' && v.idioma === 'en', 'el tema y el idioma, los últimos elegidos', v);
  ok(JSON.stringify(v.paginas) === '["Receta"]' && v.texto && v.texto[0] === 'Harina y agua', 'la página nueva está, con su texto, y la borrada no vuelve', v);

  // Otro corte, ahora a los 600 ms de escribir y sin esperar nada más
  await p.evaluate(() => { window.Whider.State.addTask({ text: 'La última' }); });
  await sleep(600);
  await corta();
  ({ p } = await abre(true));
  v = await vuelve();
  ok(v.tareas.includes('La última') && v.tareas.length === 3, 'también medio segundo después de escribir', v);
  ok(!errs.length, 'sin errores', errs);
  await corta();
  srv.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
