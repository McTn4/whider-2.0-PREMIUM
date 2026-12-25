// Escribir en el móvil con el teclado abierto: la línea en la que se escribe se ve siempre, en vertical y con el móvil
// girado (quedan unos 125 px de alto). En el Cuaderno, al llegar abajo del todo, la barra de herramientas tapaba la
// línea; con el móvil girado la tapaban la cabecera, los botones y la barra de abajo.
const { chromium } = require('playwright');
const { APP } = require('./_util');
const { chatSinNube } = require('./_chat');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };

async function abrir(b, ancho, alto, o) {
  o = o || {};
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, isMobile: true, hasTouch: true });
  await ctx.addInitScript((o) => {
    window.WHIDER_CONFIG = { firebase: null };
    if (o.lang) localStorage.setItem('whider.lang', o.lang);
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 40 * 86400000, firstSteps: { hidden: true } }));
    window.WhiderAndroid = { fontScale: () => o.letra || 1, getNotificationPermission: () => 'granted', showNotification() {}, syncReminders() {} };
  }, o);
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await sleep(1300);
  await p.evaluate(() => Whider.State.addTask({ text: 'Llamar al taller', date: Whider.U.today() }));
  return { ctx, p };
}
/** ¿Se ve entera la línea en la que se escribe? (nada encima ni fuera de la pantalla) */
const linea = (p) => p.evaluate(() => {
  const a = document.activeElement;
  if (!a || !a.matches('input, textarea, [contenteditable="true"]')) return { ve: false, foco: a && a.className };
  const c = a.getBoundingClientRect(), s = getComputedStyle(a);
  let y0 = c.top + (parseFloat(s.paddingTop) || 0) + (parseFloat(s.borderTopWidth) || 0), y1 = y0 + (parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.4);
  const sel = getSelection();
  if (a.isContentEditable && sel.rangeCount) { const q = sel.getRangeAt(0).getBoundingClientRect(); if (q.height) { y0 = q.top; y1 = q.bottom; } }
  const ve = [y0 + 2, (y0 + y1) / 2, y1 - 2].every((y) => { const e = y >= 0 && y < innerHeight ? document.elementFromPoint(c.left + 24, y) : null; return !!e && (e === a || a.contains(e)); });
  return { ve, linea: [Math.round(y0), Math.round(y1)], alto: innerHeight };
});
const pagina = (p, n) => p.evaluate((n) => { const m = Whider.Pages.create({ title: 'Viaje', blocks: Array.from({ length: n }, (_, i) => Whider.Pages.block('p', 'Línea ' + i)) }); Whider.Notes.openPage(m.id); }, n);

/** Todo lo que se escribe en la app: abre cada sitio y pone el cursor */
const SITIOS = {
  'Inicio, «Añadir una tarea»': async (p) => { await p.click('#screen-home .composer input'); },
  'Nueva tarea (el «+»)': async (p) => { await p.click('#fab'); await sleep(500); },
  'Ficha de una tarea, título': async (p) => { await p.evaluate(() => Whider.Editor.open(Whider.State.tasks[0].id)); await sleep(500); await p.click('.sheet.editor textarea.title'); },
  'Ficha de una tarea, notas': async (p) => { await p.evaluate(() => Whider.Editor.open(Whider.State.tasks[0].id)); await sleep(500); await p.click('.sheet.editor textarea.note'); },
  'Categoría nueva': async (p) => { await p.evaluate(() => Whider.Lists.edit(null)); await sleep(500); await p.click('.sheet .list-name'); },
  'Buscar': async (p) => { await p.evaluate(() => Whider.Palette.open()); await sleep(500); await p.click('.sheet.palette input'); },
  'Buscar en los ajustes': async (p) => { await p.evaluate(() => Whider.Settings.open()); await sleep(500); await p.click('.sheet .st-search-input'); },
  'Perfil, nombre': async (p) => { await p.evaluate(() => Whider.Profile.edit()); await sleep(500); await p.click('.sheet input[type=text], .sheet input:not([type])'); },
  'Calendario, «Añadir a hoy»': async (p) => { await p.evaluate(() => Whider.Router.go('calendar')); await sleep(500); await p.locator('#screen-calendar input:visible').first().click(); },
  'Cuaderno, título': async (p) => { await pagina(p, 14); await sleep(900); await p.click('#screen-notes h1.pg-title'); },
  'Cuaderno, una línea de en medio': async (p) => { await pagina(p, 14); await sleep(900); await p.click('#screen-notes .bk-text >> nth=6'); },
  'Presentación, tu nombre': async (p) => { await p.evaluate(() => Whider.Onboarding.start()); await sleep(700); await p.click('#onboardingRoot .btn.primary'); await sleep(500); await p.click('#onboardingRoot .ob-input'); }
};

(async () => {
  const b = await chromium.launch();

  console.log('\n### 1. Cuaderno en vertical: al llegar abajo del todo se sigue viendo lo que se escribe');
  {
    const { ctx, p } = await abrir(b, 412, 520);
    await pagina(p, 6);
    await sleep(900);
    await p.click('#screen-notes .bk-text >> nth=5');
    await p.keyboard.press('End');
    const tapadas = [];
    for (let i = 0; i < 16; i++) {
      await p.keyboard.press('Enter'); await sleep(50);
      let l = await linea(p); if (!l.ve) tapadas.push(['Intro', i, l]);
      await p.keyboard.type('Nueva ' + i); await sleep(50);
      l = await linea(p); if (!l.ve) tapadas.push(['texto', i, l]);
    }
    ok(await p.evaluate(() => !!document.querySelector('.kb-bar.show')) && !tapadas.length, '16 líneas nuevas seguidas: ninguna debajo de la barra de herramientas', tapadas.slice(0, 3));
    await p.keyboard.press('Enter');
    const largo = [];
    for (let i = 0; i < 12; i++) { await p.keyboard.type('unas cuantas palabras más para llenar la línea '); await sleep(40); const l = await linea(p); if (!l.ve) largo.push([i, l]); }
    ok(!largo.length, 'un párrafo largo que crece: la última línea se ve siempre', largo.slice(0, 3));
    const arriba = [];
    for (let i = 0; i < 30; i++) { await p.keyboard.press('ArrowUp'); await sleep(30); const l = await linea(p); if (!l.ve) arriba.push([i, l]); }
    ok(!arriba.length, 'subiendo línea a línea, la barra de arriba tampoco la tapa', arriba.slice(0, 3));
    ok(!p.errs.length, 'sin errores de JavaScript', p.errs);
    await ctx.close();
  }

  console.log('\n### 2. Al girar el móvil con el teclado abierto, y al volver a ponerlo recto');
  {
    const uno = async (nombre) => {
      const { ctx, p } = await abrir(b, 412, 520), mal = [];
      await SITIOS[nombre](p);
      await sleep(300);
      for (const [an, al] of [[914, 125], [740, 110], [412, 480]]) {
        await p.setViewportSize({ width: an, height: al });
        await sleep(600);
        const l = await linea(p);
        if (!l.ve) mal.push([an + '×' + al, l]);
      }
      ok(!mal.length && !p.errs.length, nombre + ': se ve lo que se escribe', [mal, p.errs]);
      await ctx.close();
    };
    const n = Object.keys(SITIOS);
    for (let i = 0; i < n.length; i += 4) await Promise.all(n.slice(i, i + 4).map(uno));
  }

  console.log('\n### 3. Girado, los botones de cada hoja caben junto al título y funcionan');
  {
    const HOJAS = {
      'Nueva tarea': () => Whider.QuickAdd.open(),
      'Editar tarea': () => Whider.Editor.open(Whider.State.tasks[0].id),
      'Editar perfil': () => Whider.Profile.edit(),
      'Nueva categoría': () => Whider.Lists.edit(null),
      'Nuevo filtro': () => Whider.Filters.edit(null),
      'Enviar comentarios': () => Whider.Help.feedback(),
      'Pedir un nombre': () => { Whider.Sheet.prompt({ title: Whider.t('Nombre'), value: 'Compra', ok: Whider.t('Guardar') }); }
    };
    for (const [an, o] of [[640, { letra: 1.3 }], [560, { lang: 'en' }]]) {
      const mal = [], n = Object.keys(HOJAS);
      const uno = async (nombre) => {
        const { ctx, p } = await abrir(b, an, 125, o);
        await p.evaluate((f) => (0, eval)('(' + f + ')')(), HOJAS[nombre].toString());
        await sleep(800);
        const m = await p.evaluate(() => {
          const s = document.querySelector('.sheet-layer.open .sheet');
          const c = Array.from(s.querySelectorAll('.sheet-head h3, .sh-lead > *, .sh-trail > *, .sheet-foot > *')).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.innerText || e.getAttribute('aria-label') || '').trim(), x: r.left, r: r.right, y: r.top, b: r.bottom }; }).filter((q) => q.r > q.x);
          const pisan = c.filter((a, i) => c.slice(i + 1).some((q) => a.x < q.r - 1 && q.x < a.r - 1 && a.y < q.b - 1 && q.y < a.b - 1)).map((q) => q.t);
          return { pisan, fuera: c.filter((q) => q.x < 0 || q.r > innerWidth + 1 || q.y < 0 || q.b > innerHeight + 1).map((q) => q.t), sobra: s.scrollWidth - s.clientWidth, cuerpo: Math.round(innerHeight - s.querySelector('.sheet-body').getBoundingClientRect().top) };
        });
        if (m.pisan.length || m.fuera.length || m.sobra > 0 || m.cuerpo < 60) mal.push([nombre, m]);
        await ctx.close();
      };
      for (let i = 0; i < n.length; i += 4) await Promise.all(n.slice(i, i + 4).map(uno));
      ok(!mal.length, an + '×125' + (o.lang ? ' en inglés' : ' con la letra grande') + ': nada se pisa ni se sale en las ' + n.length + ' hojas', mal);
    }
    const { ctx, p } = await abrir(b, 914, 125);
    await p.evaluate(() => Whider.QuickAdd.open());
    await sleep(600);
    await p.fill('.qa-input', 'Comprar pan');
    await p.tap('.sheet-foot .btn.primary');
    await sleep(700);
    ok(await p.evaluate(() => Whider.State.tasks.some((t) => t.text === 'Comprar pan')), '«Añadir» crea la tarea');
    await p.evaluate(() => Whider.Editor.open(Whider.State.tasks[0].id));
    await sleep(600);
    await p.click('.sheet.editor textarea.title');
    await p.keyboard.type(' mañana');
    await p.tap('.sh-trail button');
    await sleep(500);
    const a = await p.evaluate(() => { const r = document.querySelector('.alert').getBoundingClientRect(); return { arriba: r.top, abajo: r.bottom, alto: innerHeight }; });
    ok(a.arriba >= 0 && a.abajo <= a.alto, 'la pregunta «¿Descartar los cambios?» se ve entera', a);
    await p.locator('.alert-actions .btn').first().tap();
    await sleep(500);
    await p.tap('.sheet-foot .btn.primary');
    await sleep(700);
    ok(await p.evaluate(() => Whider.State.tasks.some((t) => /mañana/.test(t.text))), '«Guardar cambios» guarda');
    await pagina(p, 6);
    await sleep(900);
    await p.click('#screen-notes .bk-text >> nth=2');
    await p.keyboard.press('End');
    await p.keyboard.press('Enter');
    await p.keyboard.type('/');
    await sleep(500);
    const m = await p.evaluate(() => { const r = document.querySelector('.bk-menu').getBoundingClientRect(); return { arriba: r.top, abajo: r.bottom, barra: document.querySelector('.kb-bar.show').getBoundingClientRect().top }; });
    ok(m.arriba >= 0 && m.abajo <= m.barra, 'el menú «/» del Cuaderno cabe entre el borde y la barra', m);
    ok(!p.errs.length, 'sin errores de JavaScript', p.errs);
    await ctx.close();
  }

  console.log('4. La bienvenida con el móvil girado');
  for (const [an, al] of [[667, 320], [914, 363]]) {
    const { ctx, p } = await abrir(b, an, al);
    await p.evaluate(() => Whider.Onboarding.start());
    await sleep(700);
    const pasos = [];
    for (let i = 0; i < 8 && (await p.evaluate(() => Whider.Onboarding.isOpen())); i++) {
      pasos.push(await p.evaluate(() => { const r = document.querySelector('#onboardingRoot .ob-foot .btn.primary').getBoundingClientRect(); return { arriba: Math.round(r.top), abajo: Math.round(r.bottom), alto: innerHeight }; }));
      await p.tap('#onboardingRoot .ob-foot .btn.primary');
      await sleep(600);
    }
    ok(pasos.length > 1 && pasos.every((x) => x.arriba >= 0 && x.abajo <= x.alto), an + '×' + al + ': el botón para seguir se ve en sus ' + pasos.length + ' pasos', pasos);
    ok(!p.errs.length, 'sin errores de JavaScript', p.errs);
    await ctx.close();
  }
  for (const [an, al] of [[1024, 400], [600, 300]]) {
    const { ctx, p } = await abrir(b, an, al);
    await SITIOS['Presentación, tu nombre'](p);
    await sleep(300);
    const l = await linea(p);
    ok(l.ve, an + '×' + al + ', con el teclado abierto: el botón no tapa «Tu nombre»', l);
    await ctx.close();
  }

  console.log('\n### 5. En un chat, al salir el teclado la lista encoge: se sigue viendo lo que se estaba leyendo');
  {
    const { ctx, p } = await abrir(b, 412, 800);
    await p.evaluate(chatSinNube, Array.from({ length: 40 }, (_, i) => ({ by: i % 3 ? 'otra' : 'yo', text: 'Mensaje ' + (i + 1) })));
    await p.waitForSelector('.ct-input');
    /** El último mensaje que se ve entero */
    const ultimo = async () => {
      await sleep(400);
      return p.evaluate(() => {
        const l = document.querySelector('.ct-msgs').getBoundingClientRect();
        return [...document.querySelectorAll('.ct-bubble')].filter((n) => { const r = n.getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= l.bottom + 1; }).map((n) => n.querySelector('.ct-text').textContent).pop();
      });
    };
    const v = { alAbrirlo: await ultimo() };
    await p.tap('.ct-input');
    await p.setViewportSize({ width: 412, height: 480 });
    v.conTeclado = await ultimo();
    await p.keyboard.type('Una respuesta de varias líneas, que hace crecer el campo mientras se escribe, sin tapar lo último que se ha dicho');
    v.variasLineas = await ultimo();
    await p.locator('.ct-bubble').last().click({ button: 'right' });
    await p.locator('.menu .menu-item', { hasText: 'Responder' }).tap();
    v.alResponder = await ultimo();
    await p.setViewportSize({ width: 412, height: 800 });
    v.sinTeclado = await ultimo();
    ok(Object.values(v).every((x) => x === 'Mensaje 40'), 'el último mensaje se ve al abrir el chat, con el teclado, al escribir varias líneas y al responder', v);
    await p.evaluate(() => { document.querySelector('.ct-msgs').scrollTop -= 900; });
    const u = { antes: await ultimo() };
    await p.setViewportSize({ width: 412, height: 480 });
    u.conTeclado = await ultimo();
    await p.setViewportSize({ width: 412, height: 800 });
    u.sinTeclado = await ultimo();
    ok(u.antes !== 'Mensaje 40' && u.conTeclado === u.antes && u.sinTeclado === u.antes, 'y leyendo los de antes, sigue a la vista el mismo', u);
    ok(!p.errs.length, 'sin errores de JavaScript', p.errs);
    await ctx.close();
  }

  await b.close();
  console.log('\n' + (fails ? 'FALLOS: ' + fails : 'TODO BIEN'));
  process.exit(fails ? 1 : 0);
})();
