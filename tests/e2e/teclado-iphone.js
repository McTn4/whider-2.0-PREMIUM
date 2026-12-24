// En el iPhone el teclado tiene su norma: sale si el cursor entra en un campo durante el propio toque (o si ya estaba
// fuera) y se va en cuanto ningún campo tiene el cursor. Una web que espera a que su ventana esté quieta para poner el
// cursor deja a la persona sin teclado: tiene que tocar además el campo. Aquí se imita esa norma y se comprueba que, al
// abrir algo para escribir, el teclado está puesto y lo que se teclea llega a su sitio. En los demás móviles, todo sigue
// igual. El iPhone simulado de Apple lo prueba de verdad en tests/mac/iphone.js.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };

/** La norma: window.teclado dice si estaría en la pantalla */
const NORMA = () => {
  const campo = () => { const a = /** @type {any} */ (document.activeElement); return !!a && (a.isContentEditable || a.matches('textarea, input:not([type="checkbox"]):not([type="radio"])')); };
  let toque = false;
  window.teclado = false;
  window.guardados = 0;
  const luego = new MessageChannel();
  luego.port1.onmessage = () => { toque = false; if (!campo()) window.teclado = false; };
  const mira = () => luego.port2.postMessage(0);
  ['touchstart', 'touchend', 'mousedown', 'mouseup', 'click'].forEach((e) => window.addEventListener(e, (x) => { if (x.isTrusted) { toque = true; mira(); } }, true));
  window.addEventListener('focusin', () => { if (campo() && (toque || window.teclado)) window.teclado = true; });
  window.addEventListener('focusout', mira);
  new MutationObserver((c) => { mira(); c.forEach((m) => m.addedNodes.forEach((n) => { if (/** @type {any} */ (n).className === 'kb-hold') window.guardados++; })); }).observe(document, { childList: true, subtree: true });
};

async function abrir(b, movil) {
  const ctx = await b.newContext(Object.assign({}, devices[movil]));
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 60 * 86400000, seenAchievements: [], firstSteps: { hidden: true } }));
  });
  await ctx.addInitScript(NORMA);
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP);
  await p.waitForSelector('.screen.active .composer input');
  await p.evaluate(() => { Whider.Notify.check = function () {}; Whider.Notify.ask = function () { return Promise.resolve(false); }; });
  return { ctx, p, errs };
}
const estado = (p) => p.evaluate(() => {
  const a = /** @type {any} */ (document.activeElement);
  return { teclado: window.teclado, en: (a.getAttribute('aria-label') || a.className || a.tagName) + '', dice: a.value === undefined ? a.textContent : a.value, sobra: !!document.querySelector('.kb-hold') };
});
/** Tras el toque: el teclado puesto, el cursor en ese campo y, al teclear, el texto dentro */
async function escribe(p, que, campo, texto) {
  await sleep(700);
  const e = await estado(p);
  const enElCampo = await p.evaluate((c) => document.activeElement.matches(c), campo);
  if (texto) await p.keyboard.type(texto);
  const d = await estado(p);
  ok(e.teclado && enElCampo && !e.sobra && (!texto || d.dice.includes(texto)), que, { e, enElCampo, d });
}
/** Fuera todo lo que haya delante (con algo escrito, pregunta: se descarta) */
const cierra = async (p) => {
  await p.evaluate(async () => {
    for (let i = 0; i < 6 && Whider.Sheet.closeTop(); i++) {
      const si = /** @type {any} */ (document.querySelector('.alert-layer .danger-fill'));
      if (si) { si.click(); await new Promise((r) => setTimeout(r)); }
    }
    if (document.activeElement) /** @type {any} */ (document.activeElement).blur();
  });
  await sleep(600);
};

(async () => {
  const b = await chromium.launch();
  const { ctx, p, errs } = await abrir(b, 'iPhone 13');
  ok(await p.evaluate(() => Whider.U.ios()), 'es un iPhone');

  /* Tareas */
  await p.tap('#fab');
  await escribe(p, 'el «+» abre la tarea nueva con el teclado puesto', '.qa-input', 'Comprar pan');
  await p.keyboard.press('Enter');
  await escribe(p, 'y al añadirla con Intro se sigue con la siguiente', '.qa-input', 'Leer un rato');
  await cierra(p);
  await p.tap('.screen.active .composer input');
  await p.keyboard.type('Regar las plantas');
  await p.keyboard.press('Enter');
  await escribe(p, 'en Inicio, al añadir con Intro se sigue con la siguiente', '.composer input', 'Pagar el alquiler');
  await p.locator('.screen.active .composer button', { hasText: 'Importancia' }).first().tap();
  await p.locator('.menu .menu-item').first().tap();
  await escribe(p, 'al elegir la importancia se sigue escribiendo', '.composer input', ' de casa');
  await p.tap('.screen.active .cp-send');
  await escribe(p, 'y al añadir con la flecha, también', '.composer input', 'Llamar al dentista');
  await cierra(p);
  await p.evaluate(() => Whider.Router.go('calendar'));
  const dia = '#screen-calendar input[aria-label^="Nueva tarea el"]';
  await p.waitForSelector(dia);
  await p.tap(dia);
  await p.keyboard.type('Ordenar el armario');
  await p.keyboard.press('Enter');
  await escribe(p, 'en el calendario, al añadir con Intro se sigue con la siguiente', dia, 'Cambiar la bombilla');
  await cierra(p);
  ok(await p.evaluate(() => ['Comprar pan', 'Regar las plantas', 'Pagar el alquiler de casa', 'Ordenar el armario'].every((t) => Whider.State.tasks.filter((x) => x.text === t).length === 1)), 'cada tarea está, y una sola vez');

  /* Ventanas con un campo */
  await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<button id="abre" style="position:fixed;top:300px;left:100px;z-index:9999;padding:20px">abre</button>'); });
  const ventanas = [
    ['una categoría nueva', () => Whider.Lists.edit(null, () => {}), 'input'],
    ['un filtro nuevo', () => Whider.Filters.edit(null), 'input'],
    ['pedir un nombre', () => { Whider.Sheet.prompt({ title: 'Nombre' }); }, 'input'],
    ['un calendario al que suscribirse', () => Whider.CalSubs.addSheet(), 'input'],
    ['enviar un comentario', () => Whider.Help.feedback(), 'textarea']
  ];
  for (const [que, abre, campo] of ventanas) {
    const hay = await p.evaluate((f) => { const g = eval('(' + f + ')'); document.getElementById('abre').onclick = () => { try { g(); } catch (e) { window.fallo = String(e); } }; return true; }, abre.toString());
    await p.tap('#abre');
    await escribe(p, 'al abrir ' + que + ' ya se puede escribir', '.sheet-layer.open ' + campo, 'abc');
    const fallo = await p.evaluate(() => { const f = window.fallo; window.fallo = ''; return f; });
    if (!hay || fallo) ok(false, que, fallo);
    await cierra(p);
  }
  await p.evaluate(() => document.getElementById('abre').remove());

  /* Cuaderno */
  await p.evaluate(() => Whider.Router.go('notes'));
  await sleep(900);
  await p.tap('#screen-notes [aria-label="Buscar en el Cuaderno"]');
  await escribe(p, 'al abrir el buscador del Cuaderno ya se puede escribir', '.sheet-layer.open input', 'abc');
  await cierra(p);
  await p.tap('#screen-notes [aria-label="Nueva página"]');
  await p.waitForSelector('.sheet-layer.open .group.options');
  await sleep(500);
  await p.locator('.sheet-layer.open .group.options button').first().tap();
  await escribe(p, 'una página nueva espera su nombre', '.pg-title', 'Compra');
  await p.keyboard.press('Enter');
  await escribe(p, 'Intro pasa al texto', '.bk-text', 'Para la cena');
  await p.keyboard.press('Enter');
  await p.tap('.kb-bar [aria-label="Casilla"]');
  await escribe(p, 'una casilla desde la barra', '.bk[data-t="todo"] .bk-text', 'Pan');
  // Safari avisa cuando sale el teclado, pero su barra (∧ ∨ ✓) aparece después, y a veces mueve la página, sin avisar
  const barra = await p.evaluate(async () => {
    const vv = /** @type {any} */ (window.visualViewport), fin = {};
    const pon = (alto, desde) => { Object.defineProperty(vv, 'height', { value: alto, configurable: true }); Object.defineProperty(vv, 'offsetTop', { value: desde, configurable: true }); };
    const mide = () => innerHeight - Math.round(document.querySelector('.kb-bar').getBoundingClientRect().bottom);
    const alto = innerHeight;
    pon(alto - 300, 0);
    vv.dispatchEvent(new Event('resize'));
    fin.sale = mide();
    pon(alto - 370, 30);
    await new Promise((r) => setTimeout(r, 700));
    fin.despues = mide();
    delete vv.height;
    delete vv.offsetTop;
    await new Promise((r) => setTimeout(r, 700));
    fin.vuelve = mide();
    return fin;
  });
  ok(barra.sale === 300 && barra.despues === 340 && barra.vuelve === 0, 'la barra del Cuaderno queda justo encima del teclado, aunque Safari termine de colocarlo sin avisar', barra);
  for (const [que, nombre, campo, texto] of [['una tabla', 'Tabla', '.bk-cell', 'Leche'], ['una base de datos en la página', 'Base de datos', '.dbv-title', 'Recetas']]) {
    await p.locator('#screen-notes .bk[data-t="todo"] .bk-text').last().tap();
    await p.keyboard.press('End');
    await p.keyboard.press('Enter');
    await p.keyboard.type('/' + nombre.toLowerCase());
    await p.locator('.bk-menu .bk-menu-i', { hasText: nombre }).first().tap();
    await escribe(p, que + ' desde «/»', campo, texto);
  }
  await p.locator('#screen-notes .bk[data-t="todo"] .bk-text').last().tap();
  await p.keyboard.press('End');
  await p.keyboard.press('Enter');
  await p.keyboard.type('/página');
  await p.locator('.bk-menu .bk-menu-i', { hasText: 'Página' }).first().tap();
  await sleep(500);
  await escribe(p, 'una subpágina desde «/» espera su nombre', '.pg-title', 'Postres');
  await sleep(800);
  const nombres = await p.evaluate(() => Whider.Pages.all().map((x) => x.title));
  ok(nombres.includes('Compra') && nombres.includes('Postres'), 'las dos páginas tienen su nombre', nombres);

  /* En una línea vacía, o detrás de un punto, el teclado del iPhone va a poner la mayúscula: su Intro dice «con Mayús» */
  const cdp = await ctx.newCDPSession(p);
  const introMayus = async (de = cdp) => {
    for (const type of ['keyDown', 'keyUp']) await de.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 8, ...(type === 'keyDown' ? { text: '\r' } : {}) });
    await sleep(120);
  };
  const pagina = async (q, bloques) => {
    await q.evaluate((bl) => { const P = Whider.Pages; Whider.Notes.openPage(P.create({ title: 'Lista', blocks: bl.map((b) => P.block(b[0], b[1])) }).id); }, bloques);
    await q.waitForSelector('.pg-sheet .bk-text');
    await sleep(500);
  };
  const lineas = (q) => q.evaluate(() => [...document.querySelectorAll('.pg-sheet .bk')].map((e) => e.dataset.t + ':' + (e.querySelector('.bk-text') || e).textContent));
  await pagina(p, [['p', 'Hola. ']]);
  await p.locator('.pg-sheet .bk-text').first().tap();
  await p.keyboard.press('End');
  await introMayus();
  await introMayus();
  await p.keyboard.type('Adiós');
  ok((await lineas(p)).join('|') === 'p:Hola. |p:|p:Adiós', 'tras un punto, Intro pasa a la línea siguiente, y otra vez deja una vacía', await lineas(p));
  await pagina(p, [['todo', 'Pan']]);
  await p.locator('.pg-sheet .bk-text').first().tap();
  await p.keyboard.press('End');
  await p.keyboard.press('Enter');
  await introMayus();
  await p.keyboard.type('Fin de la lista');
  ok((await lineas(p)).join('|') === 'todo:Pan|p:Fin de la lista', 'con Intro en una casilla vacía se sale de la lista', await lineas(p));
  await p.evaluate(() => { const P = Whider.Pages; Whider.Notes.openPage(P.create({ title: 'Tabla', blocks: [Object.assign(P.block('table'), { rows: [['', ''], ['', '']] })] }).id); });
  await p.waitForSelector('.pg-sheet .bk-cell');
  await sleep(500);
  await p.locator('.pg-sheet .bk-cell').first().tap();
  await introMayus();
  ok(await p.evaluate(() => document.activeElement.matches('.bk-cell[data-r="1"][data-c="0"]')), 'en una celda vacía, Intro baja a la de debajo', (await estado(p)).en);
  await cierra(p);
  await p.tap('#fab');
  await sleep(700);
  await p.keyboard.type('Cambiar el agua. ');
  await introMayus();
  await sleep(500);
  ok(await p.evaluate(() => Whider.State.tasks.some((t) => /^Cambiar el agua/.test(t.text))), 'en «Nueva tarea», Intro la crea aunque acabe en punto', await estado(p));
  ok(!errs.length, 'sin errores', errs);
  await ctx.close();

  /* Un iPad tumbado tiene el diseño de ordenador: las listas llevan su campo dentro */
  const i = await abrir(b, 'iPad Pro 11 landscape');
  await i.p.evaluate(() => { Whider.Router.go('tasks'); Whider.Screens.tasks.open({ type: 'smart', id: 'all' }); });
  await i.p.waitForSelector('.screen.active .inline-add input');
  await i.p.tap('.screen.active .inline-add input');
  await i.p.keyboard.type('Ordenar el armario');
  await i.p.keyboard.press('Enter');
  await escribe(i.p, 'en el iPad, en una lista, al añadir con Intro se sigue con la siguiente', '.inline-add input', 'Cambiar la bombilla');
  await cierra(i.p);
  await i.p.tap('.tb-search');
  await escribe(i.p, 'al abrir el buscador ya se puede escribir', '.palette input', 'nueva categoría');
  await sleep(300);
  await i.p.locator('.pal-item', { hasText: 'Nueva categoría' }).first().tap();
  await escribe(i.p, 'y lo que se elige en él, también', '.sheet-layer.open input[aria-label="Nombre de la categoría"]', 'Casa');
  await cierra(i.p);
  // Con un teclado de verdad, Mayús + Intro sigue siendo un salto de línea dentro del bloque
  await pagina(i.p, [['p', 'Uno']]);
  await i.p.locator('.pg-sheet .bk-text').first().tap();
  await i.p.keyboard.press('End');
  await i.p.keyboard.press('Shift+Enter');
  await i.p.keyboard.type('Dos');
  await i.p.keyboard.press('Enter');
  await i.p.keyboard.type('Tres');
  ok((await lineas(i.p)).join('|') === 'p:Uno\nDos|p:Tres', 'en el iPad con teclado, Mayús + Intro hace un salto de línea', await lineas(i.p));
  await i.ctx.close();

  /* En Android el teclado no necesita ayuda */
  const a = await abrir(b, 'Pixel 7');
  await a.p.tap('#fab');
  await sleep(700);
  const e = await estado(a.p);
  ok(e.en === 'Nueva tarea' && (await a.p.evaluate(() => window.guardados)) === 0, 'en un Android, el «+» pone el cursor en el campo sin nada más', e);
  await a.ctx.close();
  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO OK · en el iPhone, lo que se abre para escribir tiene el teclado puesto');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FAIL ' + e.stack); process.exit(1); });
