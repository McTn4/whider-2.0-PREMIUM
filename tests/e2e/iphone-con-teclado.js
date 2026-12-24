// Con el teclado del iPhone abierto, cada cosa en su sitio: a la vista y sin tapar lo que se escribe. El iPhone no encoge la
// página, como hacen los demás móviles: tapa la parte de abajo y la sube línea a línea mientras se escribe. Lo que la app
// coloca a mano (la barra del Cuaderno, los menús, la barra de formato) o deja abajo (los avisos) tiene que contar con ello.
// Y cuando va a escribir él la mayúscula siguiente, avisa de que la tecla Mayús está pulsada: Intro sigue siendo Intro.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');
const { NORMA, TECLADO } = require('./_iphone');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };

async function abrir(b, ancho, alto, tapa) {
  const ctx = await b.newContext(Object.assign({}, devices['iPhone 13'], { viewport: { width: ancho, height: alto } }));
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 60 * 86400000, seenAchievements: [], firstSteps: { hidden: true } }));
  });
  await ctx.addInitScript(NORMA);
  await ctx.addInitScript(TECLADO, tapa);
  const p = await ctx.newPage();
  p.errs = [];
  const cdp = await ctx.newCDPSession(p), tecla = (type, key, mas) => cdp.send('Input.dispatchKeyEvent', { type, key, code: key, modifiers: 8, ...mas });
  /** Intro, cuando el teclado va a poner una mayúscula: antes dice que Mayús se ha pulsado, y no que se ha soltado */
  p.introMayus = async () => {
    await tecla('rawKeyDown', 'Shift', { windowsVirtualKeyCode: 16 });
    await tecla('keyDown', 'Enter', { windowsVirtualKeyCode: 13, text: '\r' });
    await tecla('keyUp', 'Enter', { windowsVirtualKeyCode: 13 });
  };
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await p.waitForSelector('.screen.active .composer input');
  await p.evaluate(() => { Whider.Notify.check = function () {}; Whider.Notify.ask = function () { return Promise.resolve(false); }; });
  return { ctx, p };
}
/** Dónde está cada cosa, contando desde lo que se ve: lo de abajo de «fin» queda detrás del teclado */
const mide = (p, css) => p.evaluate((css) => {
  const caja = (n) => { const r = n && n.getBoundingClientRect(); return r && r.height ? { de: Math.round(r.top), a: Math.round(r.bottom) } : null; };
  const a = document.activeElement, s = getSelection(), r = a && /** @type {any} */ (a).isContentEditable && s.rangeCount && s.getRangeAt(0).getClientRects()[0];
  return { fin: Math.round(window.visualViewport.height), sube: window.iPhone.sube, linea: r ? { de: Math.round(r.top), a: Math.round(r.bottom) } : caja(a), barra: caja(document.querySelector('.kb-bar.show')), es: css ? caja([...document.querySelectorAll(css)].pop()) : null };
}, css);
const pagina = async (p, titulo, lineas) => {
  await p.evaluate(({ titulo, lineas }) => { const P = Whider.Pages; Whider.Notes.openPage(P.create({ title: titulo, blocks: lineas.map((t) => P.block('p', t)) }).id); }, { titulo, lineas });
  await p.waitForSelector('.pg-sheet .bk-text');
  await sleep(500);
};
/** Lo que cambia al escribir: la línea, la barra y lo que ha subido la página, cuando se ha quedado quieta */
const quieta = () => sleep(420);

/** El Cuaderno, de arriba abajo. Girado solo quedan 126 puntos: con un menú abierto no cabe también lo que se escribe */
async function cuaderno(p, donde, n, girado) {
  await pagina(p, 'Compra', ['Dato 0']);
  await p.locator('.pg-sheet .bk-text').first().tap();
  await p.keyboard.press('End');
  const mal = [], subidas = new Set();
  for (let i = 1; i <= n; i++) {
    if (i % 2) await p.keyboard.press('Enter');
    else await p.introMayus();
    await p.keyboard.type('Dato ' + i);
    await quieta();
    const m = await mide(p);
    subidas.add(m.sube);
    if (!m.barra || Math.abs(m.barra.a - m.fin) > 1 || m.linea.a > m.barra.de || m.linea.de < 0) mal.push(m);
  }
  const lineas = await p.evaluate(() => [...document.querySelectorAll('.pg-sheet .bk-text')].map((e) => e.textContent).join('|'));
  ok(lineas === Array.from({ length: n + 1 }, (_, i) => 'Dato ' + i).join('|'), donde + ': Intro pasa siempre de línea, también cuando el teclado va a poner la mayúscula', lineas);
  ok(!mal.length && subidas.size > 3, donde + ': mientras la página sube línea a línea, la barra sigue justo encima del teclado y no tapa lo que se escribe', { mal: mal.slice(0, 4), subidas: [...subidas] });

  for (const [que, abre, css] of [['el menú «/»', '/', '.bk-menu'], ['las menciones «@»', '@', '.bk-menu']]) {
    await p.keyboard.press('Enter');
    await quieta();
    await p.keyboard.type(abre);
    await quieta();
    const m = await mide(p, css);
    ok(m.es && m.barra && Math.abs(m.barra.a - m.fin) <= 1 && m.es.de >= 0 && m.es.a <= m.barra.de && m.es.a - m.es.de >= 50 && (girado || (m.linea.a <= m.es.de && m.linea.de >= 0)), donde + ': ' + que + (girado ? ' sale entero encima de la barra' : ' sale entero entre lo que se escribe y la barra'), m);
    await p.keyboard.press('Backspace');
    await sleep(100);
  }
  await p.keyboard.type('Aquí');
  await quieta();
  await p.tap('.kb-bar [aria-label^="Opciones del bloque"]');
  await quieta();
  const o = await mide(p, '.menu-layer.open .menu');
  ok(o.es && o.barra && o.es.de >= 0 && o.es.a <= (girado ? o.fin : o.barra.de + 8) && o.es.a >= o.barra.de - 16 && o.es.a - o.es.de >= 100, donde + ': las opciones del bloque salen enteras junto a su botón', o);
  await p.evaluate(() => Whider.Menu.close());
  await sleep(300);
  ok(!p.errs.length, donde + ': sin errores', p.errs);
}

(async () => {
  const b = await chromium.launch();
  const { ctx, p } = await abrir(b, 402, 812, 403);

  /* Inicio: el campo está arriba y la página no sube */
  const avisa = () => p.evaluate(() => { Whider.Toast.show({ text: 'No se ha podido guardar', type: 'danger' }); });
  await p.tap('.screen.active .composer input');
  await p.keyboard.type('Comprar pan');
  await quieta();
  await avisa();
  await quieta();
  const a1 = await mide(p, '.toast');
  ok(a1.fin === 409 && a1.es && a1.es.de >= 0 && a1.es.a <= a1.fin, 'en Inicio, mientras se escribe, un aviso se ve encima del teclado', a1);
  await p.evaluate(() => { document.querySelectorAll('.toast').forEach((n) => n.remove()); /** @type {any} */ (document.activeElement).blur(); });
  await quieta();

  /* Nueva tarea: el campo está abajo y la página sube del todo */
  await p.tap('#fab');
  await sleep(700);
  await p.keyboard.type('Regar las plantas');
  await quieta();
  const arriba = (await mide(p)).sube;
  const chip = p.locator('.sheet-layer.open .chip', { hasText: 'Prioridad' }).first();
  await chip.tap();
  await quieta();
  const im = await mide(p, '.menu-layer.open .menu'), ch = await chip.boundingBox();
  ok(arriba > 0 && im.es && im.es.de >= 0 && im.es.a <= im.fin && (Math.abs(im.es.a - ch.y) < 16 || Math.abs(im.es.de - ch.y - ch.height) < 16), 'en «Nueva tarea», el menú de la prioridad sale junto a su botón', { im, boton: [Math.round(ch.y), Math.round(ch.y + ch.height)] });
  await p.evaluate(() => Whider.Menu.close());
  await p.tap('.sheet-layer.open .qa-input');
  await quieta();
  await avisa();
  await quieta();
  const a2 = await mide(p, '.toast');
  ok(a2.sube > 0 && a2.es && a2.es.de >= 0 && a2.es.a <= a2.fin, 'y un aviso, mientras se escribe en ella, también se ve', a2);
  // Al bajarla con el dedo se pregunta antes de perder lo escrito: el cursor sigue en el campo, y el teclado, puesto
  await p.evaluate(() => Whider.Sheet.closeTop());
  await quieta();
  const q = await mide(p, '.alert-layer .alert');
  ok(q.es && q.es.de >= 0 && q.es.a <= q.fin, 'la pregunta «¿Descartar la tarea nueva?» se ve entera', q);
  await p.locator('.alert-layer button', { hasText: 'Seguir editando' }).tap();
  await quieta();
  const s = await p.evaluate(() => { const c = /** @type {any} */ (document.activeElement); return { teclado: window.teclado, en: c.className, texto: c.value, cursor: c.selectionStart }; });
  ok(s.teclado && /qa-input/.test(s.en) && s.texto === 'Regar las plantas' && s.cursor === 17, 'y con «Seguir editando» vuelven el cursor, a su sitio, y el teclado', s);
  await p.evaluate(() => Whider.Sheet.closeTop());
  await quieta();
  await p.evaluate(() => { /** @type {any} */ (document.querySelector('.alert-layer .danger-fill')).click(); });
  await sleep(600);

  await p.evaluate(() => Whider.Router.go('notes'));
  await sleep(900);
  await cuaderno(p, 'De pie', 16);

  /* La barra de formato, junto a lo que se selecciona */
  await p.locator('.pg-sheet .bk-text', { hasText: 'Dato 12' }).first().tap();
  await quieta();
  await p.evaluate(() => { const n = document.activeElement.firstChild; getSelection().setBaseAndExtent(n, 0, n, 4); });
  await quieta();
  const f = await mide(p, '.bk-toolbar.show');
  ok(f.sube > 0 && f.es && f.es.de >= 0 && f.es.a <= f.fin && (Math.abs(f.linea.de - f.es.a - 10) <= 2 || Math.abs(f.es.de - f.linea.a - 10) <= 2), 'la barra de formato sale junto al texto seleccionado', f);
  await p.keyboard.press('End');

  /* Deshacer cuando no queda nada: lo dice */
  await pagina(p, 'Vacía', ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete']);
  await p.locator('.pg-sheet .bk-text').nth(6).tap();
  await quieta();
  await p.tap('.kb-bar [aria-label="Deshacer"]');
  await quieta();
  const a3 = await mide(p, '.toast');
  ok(a3.es && a3.barra && a3.es.de >= 0 && a3.es.a <= a3.barra.de, 'el aviso de «No hay nada que deshacer» se ve encima de la barra', a3);
  await p.tap('.kb-bar .kb-done');
  await quieta();
  const a4 = await mide(p, '.toast');
  ok(a4.fin === 812 && (!a4.es || a4.es.de > 600), 'al irse el teclado, el aviso vuelve abajo', a4);

  /* Buscar en la página: lo encontrado, a la vista, entre el buscador y el teclado */
  await pagina(p, 'Larga', Array.from({ length: 30 }, (_, i) => (i % 3 ? 'Otra cosa ' : 'Lo que busco ') + i));
  await p.tap('#screen-notes [aria-label="Más opciones"]');
  await p.locator('.menu .menu-item', { hasText: 'Buscar en la página' }).first().tap();
  await p.waitForSelector('.bk-find input');
  await p.keyboard.type('busco');
  const tapados = [], pasos = [];
  for (let i = 0; i < 10; i++) {
    await quieta();
    const h = await p.evaluate(() => {
      const t = document.querySelector('.bk-find-n').textContent, k = parseInt(t, 10) - 1;
      const n = [...document.querySelectorAll('.pg-sheet .bk-text')].filter((x) => x.textContent.includes('busco'))[k].getBoundingClientRect();
      return { t, de: Math.round(n.top), a: Math.round(n.bottom), desde: Math.round(document.querySelector('.bk-find').getBoundingClientRect().bottom), fin: Math.round(window.visualViewport.height) };
    });
    pasos.push(parseInt(h.t, 10));
    if (h.fin !== 409 || h.de < h.desde || h.a > h.fin) tapados.push(h);
    await p.introMayus();
  }
  ok(pasos.join() === '1,2,3,4,5,6,7,8,9,10', 'al buscar en la página, Intro va al siguiente, también con el texto recién elegido', pasos);
  ok(!tapados.length, 'al buscar en la página, lo encontrado se ve siempre, sin quitar el teclado', tapados.slice(0, 4));
  ok(!p.errs.length, 'sin errores', p.errs);
  await ctx.close();

  /* Girado, el teclado deja 126 puntos */
  const g = await abrir(b, 874, 402, 276);
  await g.p.evaluate(() => Whider.Router.go('notes'));
  await sleep(900);
  await cuaderno(g.p, 'Girado', 8, true);
  await g.ctx.close();
  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO OK · con el teclado del iPhone abierto, cada cosa está en su sitio');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FAIL ' + e.stack); process.exit(1); });
