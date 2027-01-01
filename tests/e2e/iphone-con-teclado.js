// Con el teclado del iPhone abierto, cada cosa en su sitio: a la vista y sin tapar lo que se escribe. El iPhone no encoge la
// página, como hacen los demás móviles: tapa la parte de abajo y la sube línea a línea mientras se escribe. Lo que la app
// coloca a mano (la barra del Cuaderno, los menús, la barra de formato) o deja abajo (los avisos) tiene que contar con ello.
// Y cuando va a escribir él la mayúscula siguiente, avisa de que la tecla Mayús está pulsada: Intro sigue siendo Intro.
const { chromium, devices } = require('playwright');
const { APP, NEXT } = require('./_util');
const { NORMA, TECLADO } = require('./_iphone');
const { chatSinNube } = require('./_chat');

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

/**
 * Las ventanas en las que se escribe. Al abrirlas, el iPhone no siempre sube la página: sin más, quedarían enteras detrás del
 * teclado. De cada una se tienen que ver el campo, el título y los botones (girado, con 126 puntos, basta el campo)
 */
const VENTANAS = [
  ['«Nueva tarea»', () => Whider.QuickAdd.open()],
  ['la tarea con todas sus opciones', () => Whider.Editor.open(null, {})],
  ['una categoría nueva', () => Whider.Lists.edit(null, () => {})],
  ['un filtro nuevo', () => Whider.Filters.edit(null)],
  ['pedir un nombre', () => { Whider.Sheet.prompt({ title: 'Nombre' }); }],
  ['un calendario al que suscribirse', () => Whider.CalSubs.addSheet()],
  ['enviar un comentario', () => Whider.Help.feedback()],
  ['el buscador', () => Whider.Palette.open()]
];
/** Lo que se ve de la ventana de delante: el campo con el cursor, el título y los botones */
const hoja = (p) => p.evaluate(() => {
  const caja = (n) => { const r = n && n.getBoundingClientRect(); return r && r.height ? [Math.round(r.top), Math.round(r.bottom)] : null; };
  const h = document.querySelector('.sheet-layer.open .sheet'), a = document.activeElement, r = a.getBoundingClientRect(), d = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 16));
  return { teclado: window.teclado, fin: Math.round(window.visualViewport.height), sube: window.iPhone.sube, entera: document.documentElement.clientHeight - window.iPhone.sube,
    en: !!h && h.contains(a), campo: caja(a), delante: !!d && (d === a || a.contains(d)), titulo: caja(h && h.querySelector('.sheet-head')), botones: caja(h && h.querySelector('.sheet-foot')), hoja: caja(h) };
});
/** Un chat: con el teclado fuera se ven el campo, lo último que se ha dicho y, si cabe, la cabecera */
async function chat(p, donde, bajo) {
  const ve = () => p.evaluate(() => {
    const fin = Math.round(window.visualViewport.height), caja = (n) => { const r = n && n.getBoundingClientRect(); return r && r.height ? [Math.round(r.top), Math.round(r.bottom)] : null; };
    const l = caja(document.querySelector('.ct-msgs')), b = [...document.querySelectorAll('.ct-bubble')].filter((n) => { const r = caja(n); return r[0] >= l[0] - 1 && r[1] <= l[1] + 1; });
    return { fin, campo: caja(document.querySelector('.ct-input')), cabecera: caja(document.querySelector('.ct-head')), lista: l, primero: b[0] && b[0].textContent, ultimo: b.length && b[b.length - 1].textContent };
  });
  const cabe = (m, n) => m.campo[0] >= 0 && m.campo[1] <= m.fin && m.lista[0] >= 0 && m.lista[1] <= m.campo[0] && (bajo ? !m.cabecera : m.cabecera && m.cabecera[0] >= 0) && (n === '' || String(m.ultimo).startsWith('Mensaje ' + n));
  for (const n of [2, 40]) {
    await p.evaluate(() => Whider.Router.go('home'));
    await p.evaluate(chatSinNube, Array.from({ length: n }, (_, i) => ({ by: i % 3 ? 'otra' : 'yo', text: 'Mensaje ' + (i + 1) })));
    await p.waitForSelector('.ct-input');
    await sleep(300);
    // (En el iPad el campo ya tiene el cursor, y el teclado sale al tocarlo; el imitado, solo si antes no lo tenía)
    await p.evaluate(() => /** @type {any} */ (document.activeElement).blur());
    const antes = await ve();
    await p.locator('.ct-input').tap();
    await sleep(700);
    const m = await ve();
    ok(String(antes.ultimo).startsWith('Mensaje ' + n) && cabe(m, n) && (n > 2 || bajo || String(m.primero).startsWith('Mensaje 1')), donde + ': en un chat con ' + n + ' mensajes, al escribir se ven los últimos y el campo', { antes, m });
    await p.evaluate(() => /** @type {any} */ (document.activeElement).blur());
    await sleep(700);
    const d = await ve();
    ok(JSON.stringify(d) === JSON.stringify(antes), donde + ': al irse el teclado, el chat vuelve a su sitio', { antes, d });
    // Al responder, el menú quita el teclado, y vuelve con la cita encima del campo (girado, solo cabe la cita)
    await p.locator('.ct-input').tap();
    await sleep(500);
    await p.locator('.ct-bubble').last().click({ button: 'right' });
    await p.locator('.menu .menu-item', { hasText: 'Responder' }).tap();
    await sleep(900);
    const r = await ve(), cita = await p.locator('.ct-replybar').boundingBox();
    ok(cabe(r, bajo ? '' : n) && cita && cita.y >= 0, donde + ': al responder se ven la cita, el campo y lo último que se ha dicho', { r, cita });
    await p.locator('.ct-replybar button').tap();
    await p.evaluate(() => /** @type {any} */ (document.activeElement).blur());
    await sleep(500);
  }
}
async function ventanas(p, donde, ordenador) {
  await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<button id="abre" style="position:fixed;top:60px;left:100px;z-index:9999;padding:20px">abre</button>'); });
  for (const quieta of [true, false]) {
    const mal = [], abajo = [];
    for (const [que, abre] of VENTANAS) {
      await p.evaluate(({ f, quieta }) => { const g = eval('(' + f + ')'); window.iPhone.quieta = quieta; document.getElementById('abre').onclick = () => { document.getElementById('abre').hidden = true; g(); }; }, { f: abre.toString(), quieta });
      await p.tap('#abre');
      await sleep(1100);
      const m = await hoja(p), cabe = (x) => !x || (x[0] >= 0 && x[1] <= m.fin + 1);
      // Girado, un campo de varias líneas no cabe entero: se tienen que ver las primeras
      if (!m.teclado || !m.en || !m.campo || !cabe([m.campo[0], Math.min(m.campo[1], m.campo[0] + 60)]) || !m.delante || !cabe(m.titulo) || !cabe(m.botones)) mal.push([que, m]);
      // Con el teclado cerrado, la ventana vuelve a su sitio de siempre
      await p.evaluate(() => { /** @type {any} */ (document.activeElement).blur(); });
      await sleep(700);
      const s = await hoja(p);
      if (s.fin !== s.entera || !s.hoja || s.hoja[1] > s.fin || (!ordenador && s.hoja[1] !== s.fin)) abajo.push([que, s]);
      await p.evaluate(() => { Whider.Sheet.closeTop(); document.getElementById('abre').hidden = false; });
      await sleep(500);
    }
    const como = donde + (quieta ? ', aunque el iPhone no suba la página' : '');
    ok(!mal.length, como + ': en cada ventana se ve lo que se escribe, con su título y sus botones', mal);
    ok(!abajo.length, como + ': sin el teclado, las ventanas vuelven a su sitio', abajo);
  }
  // Fuera de las ventanas, un campo al final de la pantalla que recibe el cursor nada más tocar otra cosa, como al responder en un chat
  await p.evaluate(() => {
    document.getElementById('app').insertAdjacentHTML('beforeend', '<textarea id="chat" style="position:absolute;bottom:40px;left:20px;height:40px;z-index:99"></textarea>');
    window.iPhone.quieta = true;
    document.getElementById('abre').onclick = () => Whider.U.focusLater(document.getElementById('chat'), 30);
  });
  await p.tap('#abre');
  await sleep(1100);
  const c = await p.evaluate(() => { const r = document.getElementById('chat').getBoundingClientRect(); return { teclado: window.teclado, en: document.activeElement.id, de: Math.round(r.top), a: Math.round(r.bottom), fin: Math.round(window.visualViewport.height) }; });
  ok(c.teclado && c.en === 'chat' && c.de >= 0 && c.a <= c.fin, donde + ', al responder en un chat, el campo se ve aunque el iPhone no suba la página', c);
  await p.evaluate(() => { document.getElementById('chat').remove(); document.getElementById('abre').remove(); window.iPhone.quieta = false; });
  await sleep(500);
}

/**
 * El iPhone amplía la página al tocar un campo con la letra de menos de 16 px, y la deja así. Ninguno baja de ahí, tampoco con el
 * texto pequeño (el de Ajustes o el de una página)
 */
// (En la 1.0, la hora es un campo del navegador encima de su botón; con lo nuevo, el selector de WHIDER)
const HORA = NEXT ? '' : ' ¦ .overlay-input';
const CAMPOS = [
  ['Inicio', '.composer input', (p) => p.evaluate(() => Whider.Router.go('home'))],
  ['Tareas', '.search input', (p) => p.evaluate(() => Whider.Router.go('tasks'))],
  ['el mes', '.cal-new input', (p) => p.evaluate(() => { Whider.State.ui.calView = 'month'; Whider.Router.go('calendar'); })],
  ['el día por horas', '.cal-new.slot input', async (p) => {
    await p.evaluate(() => { Whider.State.ui.calView = 'day'; Whider.Router.refresh(); });
    await p.locator('#screen-calendar .hours').click({ position: { x: 200, y: 200 } });
  }],
  ['los ajustes', '.st-search-input', (p) => p.evaluate(() => Whider.Settings.open())],
  ['«Nueva tarea»', '.qa-input' + HORA, (p) => p.evaluate(() => Whider.QuickAdd.open())],
  ['la ficha de una tarea', '.cell-input.title ¦ .cell-input.note' + HORA, (p) => p.evaluate(() => Whider.Editor.open(null, { date: Whider.U.today(), time: '10:00' }))],
  ...(NEXT
    ? [['el selector de hora', '.clk-field', async (p) => {
      await p.evaluate(() => Whider.QuickAdd.open());
      await sleep(500);
      await p.locator('.quick-add .chips .chip').nth(1).tap();
    }]]
    : []),
  ['una página', '.pg-title ¦ .bk-p .bk-text ¦ .bk-cell ¦ .bk-codetext ¦ figcaption ¦ .bk-bm-t ¦ .bk-task-input ¦ .dbv-title ¦ .dbv-search', (p) => p.evaluate(() => { Whider.Router.go('notes'); Whider.Notes.openPage(window.pagina); })],
  ['la misma página, con «Texto pequeño»', '.pg-pane.small .bk-p .bk-text ¦ .bk-cell ¦ .bk-codetext', (p) => p.evaluate(() => Whider.Notes.openPage(window.pequena))],
  ['«Buscar en la página»', '.bk-find-q', async (p) => {
    await p.tap('#screen-notes [aria-label="Más opciones"]');
    await p.locator('.menu .menu-item', { hasText: 'Buscar en la página' }).first().tap();
  }],
  ['un chat', '.ct-input', (p) => p.evaluate(chatSinNube, [{ by: 'otra', text: 'Hola' }])]
];
async function letra(b) {
  const { ctx, p } = await abrir(b, 390, 812, 403);
  await p.evaluate(() => {
    const P = Whider.Pages, libros = P.create({ title: 'Libros', kind: 'db' });
    const foto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const bloques = () => [P.block('p', 'Texto'), P.block('table', '', { rows: [['1', '2'], ['=A1+B1', '']] }), P.block('code', 'x = 1'), P.block('img', 'Pie', { src: foto }),
      P.block('bookmark', 'Sitio', { url: 'https://example.com/a' }), P.block('task', ''), P.block('db', '', { ref: libros.id })];
    window.pagina = P.create({ title: 'Todo', blocks: bloques() }).id;
    window.pequena = P.create({ title: 'Pequeña', blocks: bloques(), opts: { small: true } }).id;
  });
  for (const [talla, como] of [['m', 'normal'], ['s', 'pequeño']]) {
    await p.evaluate((t) => Whider.State.setSetting('textSize', t), talla);
    const malos = [], faltan = [];
    for (const [donde, css, abre] of CAMPOS) {
      await abre(p);
      await sleep(700);
      const r = await p.evaluate((css) => {
        const se = (e) => e.offsetWidth > 0, px = (e) => parseFloat(getComputedStyle(e).fontSize);
        // Una celda con una fórmula cambia de letra al ponerle el cursor
        const f = /** @type {any} */ ([...document.querySelectorAll('.bk-cell.calc')].find(se)), malos = [];
        if (f) { f.focus(); if (px(f) < 16) malos.push('la fórmula ' + px(f)); f.blur(); }
        document.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]), textarea, select, [contenteditable="true"]').forEach((e) => { if (se(e) && px(e) < 16) malos.push((e.getAttribute('aria-label') || e.className) + ' ' + px(e)); });
        return { malos, faltan: css.split(' ¦ ').filter((c) => ![...document.querySelectorAll(c)].some(se)) };
      }, css);
      malos.push(...r.malos.map((x) => donde + ': ' + x));
      faltan.push(...r.faltan.map((x) => donde + ': ' + x));
      await p.evaluate(() => { while (Whider.Sheet.closeTop()); });
      await sleep(250);
    }
    ok(!faltan.length, 'con el texto ' + como + ', están todos los campos que se miran', faltan);
    ok(!malos.length, 'con el texto ' + como + ', ningún campo tiene la letra de menos de 16 px: al tocarlo, el iPhone no amplía la página', malos);
  }
  ok(!p.errs.length, 'sin errores al recorrer los campos', p.errs);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  await letra(b);
  const { ctx, p } = await abrir(b, 402, 812, 403);
  await ventanas(p, 'De pie');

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

  /* Nueva tarea: al abrir el menú el teclado se va, y la ventana lo espera donde está */
  await p.tap('#fab');
  await sleep(700);
  await p.keyboard.type('Regar las plantas');
  await quieta();
  const chip = p.locator('.sheet-layer.open .chip', { hasText: 'Prioridad' }).first();
  await chip.tap();
  await quieta();
  const im = await mide(p, '.menu-layer.open .menu'), ch = await chip.boundingBox();
  ok(im.es && im.es.de >= 0 && im.es.a <= im.fin && (Math.abs(im.es.a - ch.y) < 16 || Math.abs(im.es.de - ch.y - ch.height) < 16), 'en «Nueva tarea», el menú de la prioridad sale junto a su botón', { im, boton: [Math.round(ch.y), Math.round(ch.y + ch.height)] });
  await p.evaluate(() => Whider.Menu.close());
  await sleep(500);
  const hn = await hoja(p);
  ok(!hn.teclado && hn.hoja[1] === 812, 'y al cerrarlo, sin teclado, la ventana baja a su sitio', hn);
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

  /* En Safari, con sus barras, queda algo menos */
  const f2 = await abrir(b, 402, 714, 337);
  await ventanas(f2.p, 'En Safari');
  await chat(f2.p, 'En Safari');
  await f2.ctx.close();

  /* Un iPad tumbado, con el diseño de ordenador */
  const i = await abrir(b, 1180, 820, 430);
  await ventanas(i.p, 'En un iPad', true);
  await chat(i.p, 'En un iPad');
  await i.ctx.close();

  /* Girado, el teclado deja 126 puntos */
  const g = await abrir(b, 874, 402, 276);
  await ventanas(g.p, 'Girado');
  await g.p.evaluate(() => Whider.Router.go('notes'));
  await sleep(900);
  await cuaderno(g.p, 'Girado', 8, true);
  await chat(g.p, 'Girado', true);
  await g.ctx.close();
  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO OK · con el teclado del iPhone abierto, cada cosa está en su sitio');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FAIL ' + e.stack); process.exit(1); });
