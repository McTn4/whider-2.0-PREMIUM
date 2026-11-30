// 1.0.2 · La misma página editada desde dos dispositivos de la misma cuenta (emuladores).
// Hasta la 1.0.1, con una página abierta en el móvil, si se iba a otra sección y se volvía al Cuaderno, el editor del
// móvil guardaba su copia (vieja) encima de lo que había llegado del ordenador: lo escrito en el ordenador desaparecía,
// también en el ordenador. Aquí: los dos escribiendo a la vez en la misma página, ir y volver de otra sección, un bloque
// borrado en el otro dispositivo que no vuelve, deshacer que no deshace lo del otro, una escucha de la nube que se queda
// colgada (al volver a la app se comprueba igual), una tabla con totales y el estado de la sincronización a la vista.
const { chromium } = require('playwright');
const { APP } = require('./_util');
const { simular, entrar } = require('./_cuentas');

const EMU = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8085', PROJECT = 'demo-whider';
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  googleWebClientId: 'x', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 }, links: { base: 'https://whider-red.vercel.app' }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };
async function waitFor(p, fn, arg, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) {
    try { if (await p.evaluate(fn, arg)) return true; } catch (e) { /* recargando */ }
    await sleep(250);
  }
  return false;
}
async function device(b, label, mobile) {
  const ctx = await b.newContext(mobile ? { viewport: { width: 412, height: 820 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript((c) => { window.WHIDER_CONFIG = c; }, cfg);
  await ctx.addInitScript(simular);
  const p = await ctx.newPage();
  p.errs = [];
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => p.errs.push(label + ': ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/400|401|403|404|ERR_|permission|insufficient|offline|network/i.test(m.text())) p.errs.push(label + ': ' + m.text()); });
  await p.goto(APP);
  await sleep(2300);
  return p;
}
async function afterAuth(p) {
  await sleep(2500);
  await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); });
  await sleep(700);
  await p.evaluate(() => { Whider.Notify.check = function () {}; });
}
const textos = (p, id) => p.evaluate((x) => Whider.Pages.content(x).blocks.map((b) => b.x || '').join(' | '), id);
const enPantalla = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' | '));
/** El cursor al final del bloque n de la página abierta */
async function alFinal(p, n) {
  await p.locator('.pg-pane .bk-text').nth(n).click();
  await p.keyboard.press('End');
}

(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const b = await chromium.launch();
  const A = await device(b, 'Ordenador'), B = await device(b, 'Móvil', true);
  await entrar(A, 'eva.coedicion@ejemplo.com', 'Eva'); await afterAuth(A);
  await entrar(B, 'eva.coedicion@ejemplo.com'); await afterAuth(B);
  ok(await waitFor(A, () => Whider.PageSync.live(), null, 20000) && await waitFor(B, () => Whider.PageSync.live(), null, 20000), 'los dos dispositivos escuchan el Cuaderno en la nube');

  const id = await A.evaluate(() => { const P = Whider.Pages; return P.create({ title: 'Compartida', blocks: [P.block('p', 'Uno'), P.block('p', 'Dos'), P.block('p', 'Tres'), P.block('p', 'Cuatro')] }).id; });
  ok(await waitFor(B, (x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.length === 4, id, 20000), 'la página llega al móvil');
  await A.evaluate((x) => { Whider.Router.go('notes'); Whider.Notes.openPage(x); }, id);
  await B.evaluate((x) => { Whider.Router.go('notes'); Whider.Notes.openPage(x); }, id);
  await sleep(1500);

  /* 1. Los dos escriben a la vez en la misma página, cada uno en un bloque: se quedan las dos cosas, en los dos */
  await alFinal(A, 0);
  await alFinal(B, 2);
  await Promise.all([A.keyboard.type(' (ordenador)', { delay: 60 }), B.keyboard.type(' (móvil)', { delay: 60 })]);
  const ambos = (x) => { const t = Whider.Pages.content(x).blocks.map((bl) => bl.x || '').join(' | '); return /Uno \(ordenador\)/.test(t) && /Tres \(móvil\)/.test(t); };
  ok(await waitFor(A, ambos, id, 20000) && await waitFor(B, ambos, id, 20000), 'escribiendo a la vez en la misma página, se quedan los cambios de los dos dispositivos', [await textos(A, id), await textos(B, id)]);
  ok(await waitFor(B, () => /Uno \(ordenador\)/.test(Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' ')), null, 10000), 'y en la pantalla del móvil se ve lo del ordenador sin cerrar la página', await enPantalla(B));
  ok(await waitFor(A, () => /Tres \(móvil\)/.test(Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' ')), null, 10000), 'y en la del ordenador, lo del móvil', await enPantalla(A));

  /* 2. El fallo de la 1.0.1: el móvil se va a otra sección, el ordenador cambia la página y el móvil vuelve */
  await B.evaluate(() => Whider.Router.go('home'));
  await sleep(600);
  await alFinal(A, 1);
  await A.keyboard.type(' (cambiado con el móvil en Inicio)', { delay: 15 });
  ok(await waitFor(B, (x) => /cambiado con el móvil en Inicio/.test(Whider.Pages.content(x).blocks.map((bl) => bl.x).join(' ')), id, 20000), 'el cambio llega al móvil aunque esté en otra sección');
  await B.evaluate(() => Whider.Router.go('notes'));
  await sleep(4000);
  ok(/cambiado con el móvil en Inicio/.test(await textos(B, id)) && /cambiado con el móvil en Inicio/.test(await enPantalla(B)), 'al volver al Cuaderno, el móvil no lo deshace (antes guardaba su copia vieja encima)', await textos(B, id));
  ok(/cambiado con el móvil en Inicio/.test(await textos(A, id)), 'y en el ordenador sigue', await textos(A, id));
  // Y lo mismo abriendo otra página y volviendo
  const otra = await B.evaluate(() => Whider.Pages.create({ title: 'Otra' }).id);
  await B.evaluate((x) => Whider.Notes.openPage(x), otra);
  await sleep(500);
  await A.evaluate((x) => { const P = Whider.Pages, bl = P.content(x).blocks.map((y) => Object.assign({}, y)); bl[3].x = 'Cuatro (desde el ordenador)'; P.setBlocks(x, bl); }, id);
  ok(await waitFor(B, (x) => /Cuatro \(desde el ordenador\)/.test(Whider.Pages.content(x).blocks.map((bl) => bl.x).join(' ')), id, 20000), 'otro cambio llega mientras el móvil tiene otra página abierta');
  await B.evaluate((x) => Whider.Notes.openPage(x), id);
  await sleep(3000);
  ok(/Cuatro \(desde el ordenador\)/.test(await textos(A, id)) && /Cuatro \(desde el ordenador\)/.test(await enPantalla(B)), 'y al volver a la página en el móvil sigue ahí, en los dos', [await textos(A, id), await enPantalla(B)]);

  /* 3. Un bloque borrado en el ordenador desaparece del móvil y no vuelve cuando el móvil sigue escribiendo */
  await A.evaluate((x) => { const P = Whider.Pages; P.setBlocks(x, P.content(x).blocks.filter((bl) => !/^Cuatro/.test(bl.x || ''))); }, id);
  ok(await waitFor(B, () => !/Cuatro/.test(Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' ')), null, 20000), 'el bloque borrado en el ordenador desaparece de la pantalla del móvil', await enPantalla(B));
  await alFinal(B, 0);
  await B.keyboard.type('!', { delay: 20 });
  await sleep(4000);
  ok(!/Cuatro/.test(await textos(A, id)) && !/Cuatro/.test(await textos(B, id)) && /Uno \(ordenador\)!/.test(await textos(A, id)), 'y no vuelve aunque el móvil siga escribiendo en la página', [await textos(A, id), await textos(B, id)]);

  /* 4. Deshacer en el móvil deshace lo del móvil, no lo que llegó del ordenador */
  await alFinal(B, 2);
  await B.keyboard.type(' DESHAZME', { delay: 15 });
  await sleep(1500);
  await A.evaluate((x) => { const P = Whider.Pages, bl = P.content(x).blocks.map((y) => Object.assign({}, y)); bl[1].x = 'Dos (otra vez desde el ordenador)'; P.setBlocks(x, bl); }, id);
  ok(await waitFor(B, () => /otra vez desde el ordenador/.test(Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' ')), null, 20000), 'llega otro cambio del ordenador al móvil');
  await alFinal(B, 2);
  await B.keyboard.press('Control+z');
  const deshecho = (x) => { const t = Whider.Pages.content(x).blocks.map((bl) => bl.x || '').join(' | '); return !/DESHAZME/.test(t) && /otra vez desde el ordenador/.test(t); };
  ok(await waitFor(B, deshecho, id, 8000) && await waitFor(A, deshecho, id, 20000), 'Ctrl Z en el móvil quita lo último escrito allí y deja lo que llegó del ordenador (en los dos)', [await textos(A, id), await textos(B, id)]);
  await B.keyboard.press('Control+y');
  ok(await waitFor(A, (x) => /DESHAZME/.test(Whider.Pages.content(x).blocks.map((bl) => bl.x).join(' ')), id, 20000), 'y Ctrl Y lo rehace (también llega al ordenador)');

  /* 5. Una escucha de la nube que se queda colgada sin avisar: al volver a la app se comprueba igual */
  await B.evaluate(() => {
    // Como si la escucha siguiera «en marcha» pero ya no llegara nada (pasa en algunos móviles al cambiar de red)
    Whider.Live.stop('pages:me');
    const ok0 = Whider.Live.ok;
    Whider.Live.ok = (k) => (k === 'pages:me' ? true : ok0(k));
    Whider.Live.watch = () => true;
  });
  await A.evaluate((x) => { const P = Whider.Pages, bl = P.content(x).blocks.map((y) => Object.assign({}, y)); bl.push(P.block('p', 'Escrito con la escucha del móvil colgada')); P.setBlocks(x, bl); }, id);
  await sleep(4000);
  const llegoSolo = await B.evaluate((x) => /escucha del móvil colgada/.test(Whider.Pages.content(x).blocks.map((bl) => bl.x).join(' ')), id);
  await sleep(7000);
  await B.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  ok(!llegoSolo && await waitFor(B, () => /escucha del móvil colgada/.test(Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' ')), null, 15000),
    'con la escucha colgada no llegaba nada; al volver a la app se comprueba la nube y llega', { llegoSolo, b: await textos(B, id) });

  /* 6. Una tabla de cuentas hecha en el ordenador: el móvil ve los totales y los saldos calculados */
  await A.evaluate((x) => {
    const P = Whider.Pages, bl = P.content(x).blocks.slice();
    bl.push(P.block('table', '', { head: true, tot: true, rows: [['Concepto', 'Ingresos', 'Gastos', 'Saldo'], ['Sueldo', '1.500,00 €', '', '=B2-C2'], ['Alquiler', '', '650 €', '=B3-C3'], ['Luz', '', '45,30 €', '=B4-C4']] }));
    P.setBlocks(x, bl);
  }, id);
  const totalMovil = () => { const f = document.querySelector('.pg-pane .bk-table tfoot'); return f ? f.textContent : ''; };
  ok(await waitFor(B, () => { const f = document.querySelector('.pg-pane .bk-table tfoot'), t = f ? f.textContent : ''; return /1\.500,00 €/.test(t) && /695,30 €/.test(t) && /804,70 €/.test(t); }, null, 20000),
    'la tabla llega al móvil con los totales calculados (1.500,00 € − 695,30 € = 804,70 €)', await B.evaluate(totalMovil));
  ok(await B.evaluate(() => Array.from(document.querySelectorAll('.pg-pane .bk-cell.calc')).map((c) => c.textContent).join(' | ')) === '1.500,00 € | -650 € | -45,30 €', 'y el saldo de cada fila, con su fórmula', await B.evaluate(() => Array.from(document.querySelectorAll('.pg-pane .bk-cell.calc')).map((c) => c.textContent).join(' | ')));

  /* 7. El estado de la sincronización, a la vista; «Sincronizar ahora» */
  await sleep(3000);
  const st = await A.evaluate(() => Whider.PageSync.status());
  ok(st.on && !st.err && !st.pending && st.ok > 0, 'PageSync.status(): sincronizado, sin errores y sin nada por subir', st);
  ok(await waitFor(A, () => /En la nube/.test((document.querySelector('.pg-pane .pg-sync') || {}).textContent || ''), null, 8000), 'en la página del ordenador se ve «En la nube»', await A.evaluate(() => (document.querySelector('.pg-pane .pg-sync') || {}).textContent));
  await A.locator('.pg-pane .pg-sync').click();
  await sleep(500);
  const hoja = await A.evaluate(() => (document.querySelector('.sheet') || document.body).textContent);
  ok(/Sincronización del Cuaderno/.test(hoja) && /eva\.coedicion@ejemplo\.com/.test(hoja) && /Versión de la app/.test(hoja), 'al tocarlo: el estado, la cuenta y la versión de la app', hoja.slice(0, 300));
  await A.locator('button', { hasText: 'Sincronizar ahora' }).click();
  ok(await waitFor(A, () => /Cuaderno sincronizado/.test(document.getElementById('toastRoot').textContent), null, 10000), '«Sincronizar ahora» sincroniza y lo dice');
  await A.evaluate(() => Whider.Sheet.closeTop());
  // «Volver a traer todo» trae otra vez el contenido de la nube y no borra nada
  await B.evaluate((x) => Whider.Pages.applyContent(x, { blocks: [], del: {} }, 0), id);
  await B.evaluate(() => Whider.PageSync.repair());
  ok(await waitFor(B, (x) => Whider.Pages.content(x).blocks.length >= 5, id, 15000), '«Volver a traer todo» recupera una página que aquí se había quedado vacía', await textos(B, id));

  const errs = A.errs.concat(B.errs);
  ok(!errs.length, 'sin errores en la consola', errs);
  await b.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
