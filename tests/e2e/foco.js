// El foco del teclado. Lo que está delante (un diálogo, una confirmación, un menú, entrar o la bienvenida) lo encierra: ni
// Intro vuelve a pulsar el botón de detrás ni el tabulador recorre lo que no se ve, y un lector de pantalla tampoco lo lee.
// Al cerrarlo, el foco vuelve adonde estaba; y si la pantalla se redibuja, sigue en el mismo botón.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 400) : '')); if (!c) fails++; };

const PC = { viewport: { width: 1360, height: 860 } }, MOVIL = { ...devices['Pixel 7'] };

async function abrir(b, opts, quien) {
  const ctx = await b.newContext(opts);
  await ctx.addInitScript((quien) => {
    window.WHIDER_CONFIG = quien === 'entrar'
      ? { firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: 'demo-whider', appId: '1:1:web:1' }, requireAccount: true }
      : { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (quien !== 'bienvenida' && !localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } }));
  }, quien || '');
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => { if (/aria-hidden/i.test(m.text())) p.errs.push(m.text()); });
  await p.goto(APP);
  await p.waitForFunction(() => window.Whider && Whider.Pages && document.querySelector('.screen.active, .onboarding-root.open'));
  if (!quien) {
    await p.evaluate(() => {
      const S = Whider.State, td = Whider.U.today();
      ['Regar las plantas', 'Pagar la luz', 'Pedir cita', 'Comprar pan'].forEach((t) => S.addTask({ text: t, date: td }));
    });
  }
  await sleep(700);
  return { ctx, p };
}

/** Dónde está el foco: dentro de lo que está delante, detrás o en ningún sitio */
const foco = (p) => p.evaluate(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return { en: 'nada' };
  const en = a.closest('.sheet-layer, .alert-layer, .menu-layer, #authRoot, #onboardingRoot') ? 'delante' : a.closest('#app') ? 'detrás' : 'otro';
  return { en, que: (a.getAttribute('aria-label') || a.innerText || a.tagName).trim().replace(/\s+/g, ' ').slice(0, 60) };
});
const capas = (p) => p.evaluate(() => document.querySelectorAll('.sheet-layer.open, .alert-layer.open').length);
/** n veces el tabulador (la mitad, hacia atrás): cuántas acaban fuera de lo que está delante */
async function fuera(p, n) {
  let f = 0;
  for (let i = 0; i < n; i++) { await p.keyboard.press(i % 4 === 3 ? 'Shift+Tab' : 'Tab'); if ((await foco(p)).en !== 'delante') f++; }
  for (let i = 0; i < n; i++) { await p.keyboard.press('Shift+Tab'); if ((await foco(p)).en !== 'delante') f++; }
  return f;
}
/** Lo que lee un lector de pantalla */
async function seLee(p) {
  const c = await p.context().newCDPSession(p);
  const t = await c.send('Accessibility.getFullAXTree');
  await c.detach();
  return t.nodes.filter((n) => !n.ignored && n.name && n.name.value).map((n) => n.name.value).join(' | ');
}

(async () => {
  const b = await chromium.launch();

  /* ---------- Diálogos ---------- */
  const dialogos = async () => {
    const { ctx, p } = await abrir(b, PC);
    const cerrar = async () => { await p.keyboard.press('Escape'); await sleep(550); };

    // Con el ratón: Intro ya no vuelve a pulsar el botón que quedaba detrás
    await p.evaluate(() => Whider.Router.go('notes'));
    await sleep(700);
    await p.locator('#screen-notes button', { hasText: 'Plantillas' }).first().click();
    await sleep(500);
    await p.keyboard.press('Enter');
    await sleep(500);
    ok(await capas(p) === 1, 'tras abrir «Plantillas» con el ratón, Intro no la abre otra vez', await capas(p));
    await cerrar();
    await p.evaluate(() => Whider.Settings.open());
    await sleep(600);
    await p.locator('.sheet-layer.open button', { hasText: 'Preguntas frecuentes' }).first().click();
    await sleep(500);
    await p.keyboard.press('Enter');
    await sleep(500);
    ok(await capas(p) === 2, 'tampoco las preguntas frecuentes, encima de Ajustes', await capas(p));
    await cerrar();
    await cerrar();

    // Con el teclado: el foco entra, no sale y, al cerrar, vuelve a la tarea
    await p.evaluate(() => Whider.Router.go('home'));
    await sleep(500);
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('ArrowDown');
    const tarea = await foco(p);
    for (const [nombre, tecla, n] of [['el editor', 'Enter', 9], ['la confirmación de borrar', 'Delete', 4], ['Ajustes', 'Control+,', 12]]) {
      await p.keyboard.press(tecla);
      await sleep(600);
      const dentro = await foco(p), f = await fuera(p, n);
      ok(dentro.en === 'delante' && !f, 'el foco entra en ' + nombre + ' y el tabulador no sale', { dentro, fuera: f });
      await cerrar();
      const luego = await foco(p);
      ok(luego.en === 'detrás' && luego.que === tarea.que, 'y al cerrar, vuelve a la tarea', [tarea, luego]);
    }
    // Borrarla de verdad: el foco pasa a la que ocupa su sitio
    await p.keyboard.press('Delete');
    await sleep(500);
    await p.keyboard.press('Tab');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    await sleep(900);
    const otra = await foco(p);
    ok(await p.evaluate(() => Whider.State.tasks.length) === 3 && otra.en === 'detrás' && otra.que !== tarea.que, 'al borrar la tarea, el foco pasa a la siguiente', otra);

    // Un menú: vuelve a su botón
    await p.focus('#topbar .tb-me');
    await p.keyboard.press('Shift+Tab');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    await sleep(500);
    ok(!(await fuera(p, 6)), 'el tabulador no sale del menú de tu cuenta');
    await cerrar();
    ok(/Tu perfil/.test((await foco(p)).que || ''), 'y al cerrarlo, el foco vuelve a tu foto', await foco(p));

    // Ajustes: al elegir un apartado, el foco sigue en la lista; al volver de una página, en la opción que se había abierto
    const conTeclado = async (l) => { await l.focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); };
    await p.keyboard.press('Control+,');
    await sleep(600);
    await conTeclado(p.locator('.sheet-layer.open .st-item', { hasText: /^Tareas$/ }).first());
    await p.keyboard.press('Enter');
    await sleep(500);
    ok(await p.evaluate(() => document.activeElement.matches('.st-item[aria-current="page"]')), 'al elegir un apartado de Ajustes, el foco sigue en él', await foco(p));
    await conTeclado(p.locator('.sheet-layer.open .st-body button', { hasText: 'Tus categorías' }).first());
    const opcion = await foco(p);
    await p.keyboard.press('Enter');
    await sleep(600);
    ok(await p.evaluate(() => !!document.querySelector('.st-head .nav-btn.back')) && (await foco(p)).en === 'delante', 'al abrir una página de Ajustes, el foco sigue dentro', await foco(p));
    await p.keyboard.press('Escape');
    await sleep(600);
    ok(/Tus categorías/.test(opcion.que || '') && (await foco(p)).que === opcion.que, 'y al volver, en la opción que se había abierto', [opcion, await foco(p)]);
    await cerrar();

    // Con una tarea a medias, Escape pregunta: Intro no la añade por detrás y, al cancelar, se sigue escribiendo donde estaba
    await p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    await p.keyboard.press('n');
    await sleep(600);
    await p.keyboard.type('Llamar al taller');
    await p.keyboard.press('ArrowLeft');
    await p.keyboard.press('ArrowLeft');
    await p.keyboard.press('Escape');
    await sleep(500);
    await p.keyboard.press('Enter');
    await sleep(500);
    ok(await p.evaluate(() => !!document.querySelector('.alert-layer.open') && !Whider.State.tasks.some((t) => t.text === 'Llamar al taller')), 'con «¿Descartar…?» delante, Intro no añade la tarea por detrás');
    await cerrar();
    await p.keyboard.type('X');
    const campo = await p.evaluate(() => document.activeElement.value);
    ok(campo === 'Llamar al tallXer', 'y al cancelar se sigue escribiendo en el mismo sitio', campo);

    // Un lector de pantalla no lee lo de detrás, y al cerrar vuelve a leerlo
    const delante = await seLee(p);
    ok(/Llamar al tall/.test(delante) && !/Pedir cita/.test(delante), 'un lector de pantalla solo lee lo que está delante', delante.slice(0, 200));
    await p.evaluate(() => { document.activeElement.value = ''; document.activeElement.dispatchEvent(new Event('input', { bubbles: true })); });
    await cerrar();
    ok(/Pedir cita/.test(await seLee(p)) && await p.evaluate(() => !document.querySelector('[aria-hidden="true"]#app')), 'y al cerrarlo, otra vez la app');
    ok(!p.errs.length, 'diálogos: sin errores', p.errs);
    await ctx.close();
  };

  /* ---------- Entrar y la bienvenida ---------- */
  const entrar = async () => {
    for (const [nombre, opts] of [['ordenador', PC], ['móvil', MOVIL]]) {
      for (const quien of ['entrar', 'bienvenida']) {
        const { ctx, p } = await abrir(b, opts, quien);
        const f = await fuera(p, 7), leido = await seLee(p);
        ok(!f, `${nombre} · ${quien}: el tabulador no recorre la app de detrás`, f);
        ok(!/Nueva tarea/.test(leido), `${nombre} · ${quien}: un lector de pantalla tampoco`, leido.slice(0, 200));
        ok(!p.errs.length, `${nombre} · ${quien}: sin errores`, p.errs);
        await ctx.close();
      }
    }
  };

  /* ---------- Lo que se redibuja ---------- */
  const redibujado = async () => {
    const { ctx, p } = await abrir(b, PC);
    // La barra de arriba: abrir una sección con el teclado, y que llegue un cambio
    await p.keyboard.press('Tab');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    await sleep(500);
    ok(await p.evaluate(() => Whider.State.activeScreen === 'tasks' && document.activeElement.getAttribute('data-go') === 'tasks'), 'al abrir una sección con el teclado, el foco sigue en su botón', await foco(p));
    await p.evaluate(() => { Whider.State.addTask({ text: 'Llega de otro sitio' }); });
    await sleep(400);
    ok(await p.evaluate(() => document.activeElement.getAttribute('data-go') === 'tasks'), 'y si llega un cambio, también', await foco(p));
    // El calendario: varias pulsaciones seguidas en «Mes siguiente»
    await p.evaluate(() => { Object.assign(Whider.State.ui, { calView: 'month', calSelected: '2027-03-10', calMonth: null }); Whider.Router.go('calendar'); });
    await sleep(600);
    await p.locator('#screen-calendar .nav-icon[aria-label^="Mes siguiente"]').focus();
    for (let i = 0; i < 3; i++) { await p.keyboard.press('Enter'); await sleep(400); }
    const mes = await p.locator('#screen-calendar .ct-title').innerText();
    ok(/junio/i.test(mes), 'tres veces Intro en «Mes siguiente» avanzan tres meses', mes);
    // Las hechas de hoy, en Inicio: abrirlas y cerrarlas
    await p.evaluate(() => { Whider.State.setDone(Whider.State.tasks[0].id, true); Whider.Router.go('home'); });
    await sleep(600);
    await p.locator('#screen-home .done-toggle').focus();
    await p.keyboard.press('Enter');
    await sleep(300);
    await p.keyboard.press('Enter');
    await sleep(300);
    ok(await p.evaluate(() => document.activeElement.matches('.done-toggle') && document.activeElement.getAttribute('aria-expanded') === 'false'), 'las hechas de hoy se abren y se cierran sin perder el sitio', await foco(p));
    ok(!p.errs.length, 'lo que se redibuja: sin errores', p.errs);
    await ctx.close();
  };

  /* ---------- Qué está elegido, para quien no lo ve ---------- */
  const elegido = async () => {
    const { ctx, p } = await abrir(b, PC);
    const estado = (caja) => p.evaluate((c) => [...document.querySelectorAll(c)].map((e) => [e.getAttribute('role'), e.getAttribute('aria-checked')].join(' ')), caja);
    await p.evaluate(() => { Whider.Menu.choose(document.querySelector('.tb-item'), { value: 'b', options: [{ value: 'a', label: 'Una' }, { value: 'b', label: 'Otra' }] }); });
    await sleep(300);
    ok((await estado('.menu-item')).join() === 'menuitemradio false,menuitemradio true', 'en un menú se sabe qué opción está puesta', await estado('.menu-item'));
    await p.evaluate(() => { Whider.Menu.close(); Whider.Menu.open(document.querySelector('.tb-item'), [{ value: 'a', label: 'Copiar' }]); });
    await sleep(300);
    ok((await estado('.menu-layer.open .menu-item')).join() === 'menuitem ', 'y las acciones no llevan marca', await estado('.menu-layer.open .menu-item'));
    await p.evaluate(() => { Whider.Menu.close(); Whider.Sheet.choose({ title: 'Lista', value: 'a', options: [{ value: 'a', label: 'Una' }, { value: 'b', label: 'Otra' }] }); });
    await sleep(400);
    ok((await estado('.sheet-layer.open .options .cell')).join() === 'radio true,radio false', 'en una lista larga, también', await estado('.sheet-layer.open .options .cell'));
    await p.evaluate(() => { Whider.Sheet.closeTop(); });
    ok(!p.errs.length, 'qué está elegido: sin errores', p.errs);
    await ctx.close();
  };

  /* ---------- Con el dedo ---------- */
  const dedo = async () => {
    const { ctx, p } = await abrir(b, MOVIL);
    // Con el teclado del móvil abierto en un campo, lo que se abre encima no se lo quita
    await p.locator('#screen-home .composer input').tap();
    await p.keyboard.type('Comprar');
    await p.evaluate(() => { Whider.Settings.open(); });
    await sleep(600);
    ok(await p.evaluate(() => document.activeElement.matches('#screen-home .composer input')), 'móvil: con el teclado abierto en un campo, el foco no se mueve solo', await foco(p));
    await p.evaluate(() => { Whider.Sheet.closeTop(); document.activeElement.blur(); });
    await sleep(500);
    // Sin él, sí: así un lector de pantalla anuncia el diálogo y no lee lo de detrás
    await p.evaluate(() => { Whider.Settings.open(); });
    await sleep(600);
    ok((await foco(p)).en === 'delante' && !/Pedir cita/.test(await seLee(p)), 'móvil: y si no, el diálogo se anuncia y lo de detrás no se lee', await foco(p));
    await p.evaluate(() => { Whider.Sheet.closeTop(); });
    await sleep(500);
    ok(/Pedir cita/.test(await seLee(p)), 'móvil: al cerrarlo, otra vez la app');
    ok(!p.errs.length, 'móvil: sin errores', p.errs);
    await ctx.close();
  };

  await Promise.all([dialogos(), entrar(), redibujado(), elegido(), dedo()]);
  await b.close();
  console.log(fails ? '\n' + fails + ' fallo(s)' : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
