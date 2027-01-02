// Atrás del navegador (y el gesto de atrás de la app instalada desde la web): cierra lo que haya abierto, vuelve de una
// página del Cuaderno a la portada y de cualquier sección al inicio, y solo sale de WHIDER cuando ya no queda nada.
// Y el doble clic: ni «Añadir», ni la flecha de Inicio, ni Intro crean dos tareas; ni «Crear» dos categorías.
const { chromium, devices } = require('playwright');
const { APP, CAMPO, NEXT } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 400) : '')); if (!c) fails++; };

async function abrir(b, opts, conf) {
  const ctx = await b.newContext(opts);
  await ctx.addInitScript((c) => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: !c.presentacion, createdAt: Date.now(), firstSteps: { hidden: true } }));
  }, conf || {});
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  // Antes de WHIDER, otra página: es a donde hay que volver
  await p.goto(new URL('/manifest.json', APP).href);
  await p.goto(APP);
  await sleep(1300);
  return { ctx, p };
}
const dentro = (p) => p.evaluate(() => !!window.Whider).catch(() => false);
const est = (p) => p.evaluate(() => (!window.Whider ? { fuera: true } : { pantalla: Whider.State.activeScreen, hash: location.hash, hojas: document.querySelectorAll('.sheet-layer.open').length, menu: !!Whider.Menu.isOpen(), pagina: Whider.State.ui.page || null, aviso: (document.querySelector('.toast') || {}).innerText || '' })).catch(() => ({ fuera: true }));
async function atras(p) { await p.evaluate(() => { setTimeout(() => history.back(), 0); }).catch(() => {}); await sleep(650); }
const ir = async (p, id) => { await p.locator(`[data-go="${id}"]:visible`).first().click(); await sleep(450); };

(async () => {
  const b = await chromium.launch();

  const DOS = [['móvil', { ...devices['Pixel 7'] }], ['ordenador', { viewport: { width: 1280, height: 860 } }]];
  const recorrer = async ([nombre, opts]) => {
    const { ctx, p } = await abrir(b, opts);
    const movil = nombre === 'móvil';
    // Una sección: Atrás vuelve al inicio
    await ir(p, 'tasks');
    await atras(p);
    let e = await est(p);
    ok(e.pantalla === 'home' && e.hash === '#home', nombre + ': de Tareas, Atrás vuelve a Inicio', e);
    // Una hoja: solo se cierra, y sigue en la sección
    await ir(p, 'calendar');
    await p.evaluate(() => Whider.QuickAdd.open({}));
    await sleep(600);
    await atras(p);
    e = await est(p);
    ok(e.pantalla === 'calendar' && e.hojas === 0 && e.hash === '#calendar', nombre + ': con una hoja abierta, Atrás la cierra y no cambia de sección', e);
    // Ajustes: dentro de una página, primero a Ajustes y después se cierra
    await p.evaluate(() => Whider.Settings.open('data'));
    await sleep(700);
    const hojas = (await est(p)).hojas;
    await atras(p);
    e = await est(p);
    // En el móvil, primero de «Datos» a la lista de Ajustes; en el ordenador las secciones están a un lado
    if (movil) { ok(e.hojas === 1, 'móvil: dentro de Ajustes, Atrás vuelve a la lista', e); await atras(p); e = await est(p); }
    ok(hojas === 1 && e.hojas === 0 && e.pantalla === 'calendar', nombre + ': y Atrás cierra Ajustes', e);
    if (movil) {
      await p.evaluate(() => { const m = Whider.Pages.create({ title: 'Con Atrás', blocks: [Whider.Pages.block('p', 'Texto')] }); Whider.Notes.openPage(m.id); });
      await sleep(1500);
      await p.locator('#screen-notes .pg-title').click();
      await atras(p);
      e = await est(p);
      ok(e.pantalla === 'notes' && !e.pagina, 'móvil: de una página del Cuaderno, a la portada', e);
    }
    // Dos veces seguidas sin tocar nada, hasta salir
    await atras(p);
    e = await est(p);
    ok(e.pantalla === 'home', nombre + ': y de la sección, a Inicio', e);
    // Recargar no lo estropea
    await ir(p, 'tasks');
    await p.reload(); await sleep(1300);
    await atras(p);
    e = await est(p);
    ok(e.pantalla === 'home', nombre + ': después de recargar, también', e);
    for (let i = 0; i < 4 && await dentro(p); i++) await atras(p);
    ok(!(await dentro(p)) && /manifest\.json/.test(p.url()), nombre + ': en Inicio y sin nada abierto, sale a la página de antes', p.url());
    ok(!p.errs.length, nombre + ': sin errores', p.errs);
    await ctx.close();
  };
  await Promise.all(DOS.map(recorrer));

  /* Sin nada detrás (la app instalada): avisa de que el siguiente Atrás la cierra */
  {
    const ctx = await b.newContext({ ...devices['Pixel 7'] });
    await ctx.addInitScript(() => { window.WHIDER_CONFIG = { firebase: null }; localStorage.setItem('whider.seenVersion', '999.0.0'); localStorage.setItem('whider.installHint', 'x'); localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() })); });
    const p = await ctx.newPage();
    await p.goto(APP); await sleep(1300);
    // about:blank queda detrás en las pruebas: aquí se simula que no hay nada
    await p.evaluate(() => { const real = history.back.bind(history); let n = 0; history.back = () => { if (n++ === 0) real(); }; });
    await ir(p, 'home');
    await atras(p);
    const e = await est(p);
    ok(/otra vez para salir/.test(e.aviso), 'sin nada detrás, avisa de que hay que pulsar otra vez', e);
    await ctx.close();
  }

  /* La presentación no atrapa a nadie */
  {
    const { ctx, p } = await abrir(b, { ...devices['Pixel 7'] }, { presentacion: true });
    await p.waitForSelector('#onboardingRoot.open', { timeout: 8000 });
    await p.locator('#onboardingRoot').click({ position: { x: 5, y: 5 } });
    for (let i = 0; i < 3 && await dentro(p); i++) await atras(p);
    ok(!(await dentro(p)), 'en el primer paso de la presentación, Atrás sale', p.url());
    await ctx.close();
  }

  /* Doble clic */
  await Promise.all(DOS.map(async ([nombre, opts]) => {
    const { ctx, p } = await abrir(b, opts);
    const n = (t) => p.evaluate((x) => Whider.State.tasks.filter((y) => y.text === x).length, t);
    const doble = async (loc) => { const c = await loc.boundingBox(); await p.mouse.dblclick(c.x + c.width / 2, c.y + c.height / 2, { delay: 15 }); };
    await p.evaluate(() => Whider.QuickAdd.open({})); await sleep(700);
    await p.locator('.qa-input').fill('Desde la hoja');
    await doble(p.locator('.sheet-foot .btn.primary')); await sleep(700);
    ok(await n('Desde la hoja') === 1, nombre + ': doble clic en «Añadir» crea una tarea', await n('Desde la hoja'));
    await p.locator(CAMPO).fill('Desde Inicio');
    await doble(p.locator(NEXT ? '.al .al-send' : '.cp-send')); await sleep(400);
    ok(await n('Desde Inicio') === 1, nombre + ': doble clic en la flecha de Inicio, también una', await n('Desde Inicio'));
    await p.locator(CAMPO).fill('Con dos Intro');
    await p.evaluate((x) => { const i = document.querySelector(x); for (let k = 0; k < 2; k++) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, CAMPO); await sleep(400);
    ok(await n('Con dos Intro') === 1, nombre + ': dos Intro seguidos, una', await n('Con dos Intro'));
    await p.evaluate(() => Whider.Lists.edit(null)).catch(() => {}); await sleep(700);
    const campo = p.locator('.sheet-layer.open input[type="text"]').first();
    if (await campo.count()) {
      await campo.fill('Categoría doble');
      await doble(p.locator('.sheet-layer.open .btn.primary, .sheet-layer.open .nav-btn.bold').last()); await sleep(700);
      const c = await p.evaluate(() => Whider.State.lists.filter((l) => l.name === 'Categoría doble').length);
      ok(c === 1, nombre + ': doble clic al crear una categoría, una', c);
    } else ok(false, nombre + ': se abre la hoja de nueva categoría');
    ok(!p.errs.length, nombre + ': sin errores', p.errs);
    await ctx.close();
  }));

  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
