// El iPhone tapa dos sitios de la pantalla: la muesca, que al girarlo queda a un lado, y la barra de abajo. En los chats,
// que ocupan todo el ancho, la muesca se comía el principio de los mensajes. Aquí se imitan (Chrome lo permite), con la hora
// y la barra del iPad, y en cada pantalla y ventana ningún texto, icono ni campo puede quedar debajo.
const { chromium } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };

const lista = () => { Whider.Router.go('tasks'); Whider.Screens.tasks.open({ type: 'smart', id: 'all' }); };
const vista = async (v) => {
  Whider.Router.go('calendar');
  for (let b; !b; await new Promise((r) => setTimeout(r, 100))) { b = [...document.querySelectorAll('#screen-calendar button')].find((x) => x.innerText.trim() === v); if (b) b.click(); }
};
const pagina = async (foco) => {
  const m = Whider.Pages.create({ title: 'Viaje', blocks: Array.from({ length: 8 }, (_, i) => Whider.Pages.block('p', 'Línea ' + i)) });
  Whider.Notes.openPage(m.id);
  let t = null;
  while (!t) { await new Promise((r) => setTimeout(r, 200)); t = document.querySelectorAll('#screen-notes .bk-text')[2]; }
  if (foco) t.focus();
  if (foco === 'buscar') t.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', ctrlKey: true, bubbles: true, cancelable: true }));
};
/** Una conversación sin nube: los mensajes los pone la prueba */
const chat = () => {
  const c = { id: 'x1', type: 'dm', members: ['yo', 'otra'], memberIds: ['yo', 'otra'], lastAt: Date.now(), last: { by: 'otra', text: 'Hola', name: 'Contacto' } };
  const ms = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, by: i % 2 ? 'yo' : 'otra', name: 'Contacto', kind: 'text', at: Date.now() - (12 - i) * 60000, text: i % 3 ? 'Mensaje ' + i : 'Un mensaje largo, que llega casi de lado a lado de la pantalla cuando el teléfono está girado, y por eso se nota' }));
  Object.assign(Whider.Chat, { list: () => [c], get: () => c, me: () => 'yo', other: () => 'otra', title: () => 'Contacto', prefs: () => ({}), unread: () => 0, setOpen() {}, markRead() {}, refreshList() {}, preview: (m) => m.text, loadMsgs: () => Promise.resolve(), messages: () => ms });
  Whider.People.blocker = () => null;
  Whider.State.ui.chat = 'x1';
  Whider.Router.go('chats');
};
const SITIOS = {
  Inicio: [() => Whider.Router.go('home')],
  'una lista de tareas': [lista],
  'elegir varias tareas': [() => Whider.Select.start(Whider.State.tasks[0].id), lista],
  'el calendario, semana': [vista, 'Semana'],
  'el calendario, agenda': [vista, 'Agenda'],
  'una página del Cuaderno': [pagina],
  'escribir en una página': [pagina, true],
  'buscar en una página': [pagina, 'buscar'],
  'un chat': [chat],
  'los ajustes': [() => Whider.Settings.open()],
  'una página de los ajustes': [() => { Whider.Settings.open('alerts'); }],
  'el buscador': [() => Whider.Palette.open()],
  'una tarea nueva': [() => Whider.QuickAdd.open()],
  'la ficha de una tarea': [() => Whider.Editor.open(Whider.State.tasks[0].id)],
  'el acceso': [() => Whider.AuthScreen.open()]
};

/** Lo que queda debajo de la muesca o de la barra, con la página arriba del todo o al final */
const debajo = (p, tapa, final) => p.evaluate(async ([tapa, final]) => {
  for (const e of document.querySelectorAll('*')) if (e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = final ? 1e6 : 0;
  await new Promise((r) => setTimeout(r, 300));
  const W = innerWidth, H = innerHeight, mal = new Set();
  const seVe = (x, y, e) => { const t = document.elementFromPoint(Math.min(Math.max(x, 1), W - 1), Math.min(Math.max(y, 1), H - 1)); return !!t && (t === e || e.contains(t) || t.contains(e)); };
  const deLado = (e) => { for (; e; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true; return false; };
  // Lo que se ve de cada cosa: un texto cortado con puntos suspensivos mide más de lo que enseña
  const visible = (c, e) => {
    let { left, top, right, bottom } = c;
    for (; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      if (s.overflowX !== 'visible') { left = Math.max(left, r.left); right = Math.min(right, r.right); }
      if (s.overflowY !== 'visible') { top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); }
    }
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  const mira = (c0, e, que) => {
    const c = visible(c0, e);
    if (c.width < 2 || c.height < 2 || c.right <= 0 || c.left >= W || c.top >= H || c.bottom <= 0 || getComputedStyle(e).visibility === 'hidden') return;
    const lado = (c.left < tapa.left - 1 || c.right > W - tapa.right + 1) && !deLado(e);
    const arriba = !final && c.top < tapa.top - 1;
    // La barra sobre el teclado va encima de él, no de la barra del iPhone
    const abajo = final && c.bottom > H - tapa.bottom + 1 && !e.closest('.kb-bar');
    if ((lado || arriba || abajo) && seVe((c.left + c.right) / 2, (c.top + c.bottom) / 2, e)) mal.add((que || e.tagName).trim().slice(0, 40) + ' [' + [c.left, c.top, c.right, c.bottom].map(Math.round) + ']');
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (!n.data.trim() || /SCRIPT|STYLE/.test(n.parentElement.tagName)) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const c of g.getClientRects()) mira(c, n.parentElement, n.data);
  }
  for (const e of document.querySelectorAll('svg, img, input, textarea')) mira(e.getBoundingClientRect(), e, (e.closest('[aria-label]') || e).getAttribute('aria-label'));
  return [...mal];
}, [tapa, final]);

(async () => {
  const b = await chromium.launch();
  for (const [como, width, height, tapa] of [
    ['El iPhone girado', 852, 393, { top: 0, bottom: 21, left: 59, right: 59 }],
    ['El iPhone recto, con la app instalada', 393, 852, { top: 59, bottom: 34, left: 0, right: 0 }],
    ['El iPad, con la app instalada', 1180, 820, { top: 24, bottom: 20, left: 0, right: 0 }]
  ]) {
    console.log('\n### ' + como);
    const uno = async (sitio) => {
      const ctx = await b.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
      await ctx.addInitScript(() => {
        window.WHIDER_CONFIG = { firebase: null };
        localStorage.setItem('whider.seenVersion', '999.0.0');
        localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 40 * 86400000, firstSteps: { hidden: true } }));
      });
      const p = await ctx.newPage(), errs = [];
      p.on('pageerror', (e) => errs.push(e.message));
      await (await ctx.newCDPSession(p)).send('Emulation.setSafeAreaInsetsOverride', { insets: tapa });
      await p.goto(APP);
      await p.waitForFunction(() => window.Whider && Whider.State && Whider.Pages && document.querySelector('.screen.active'));
      await sleep(600);
      await p.evaluate(() => { for (let i = 0; i < 14; i++) Whider.State.addTask({ text: 'Tarea ' + i + ', con un nombre que ocupa bastante', date: Whider.U.addDays(Whider.U.today(), i % 5), time: i % 3 ? '' : '1' + (i % 9) + ':00' }); });
      const [abre, dato] = SITIOS[sitio];
      if (typeof dato === 'function') { await p.evaluate(dato); await sleep(500); }
      await p.evaluate(abre, typeof dato === 'function' ? undefined : dato);
      await sleep(1000);
      const mal = [...new Set([...(await debajo(p, tapa, false)), ...(await debajo(p, tapa, true))])];
      ok(!mal.length && !errs.length, sitio + ': todo a la vista', [mal.slice(0, 6), errs]);
      await ctx.close();
    };
    const n = Object.keys(SITIOS);
    for (let i = 0; i < n.length; i += 4) await Promise.all(n.slice(i, i + 4).map(uno));
  }
  {
    console.log('\n### El buscador en el móvil no enseña las teclas del ordenador');
    const ctx = await b.newContext({ viewport: { width: 393, height: 793 }, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => { window.WHIDER_CONFIG = { firebase: null }; localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() })); });
    const p = await ctx.newPage();
    await p.goto(APP);
    await sleep(1200);
    await p.evaluate(() => Whider.Palette.open());
    await sleep(600);
    const teclas = () => p.locator('.sheet.palette kbd:visible').count();
    ok((await p.locator('.sheet.palette .pal-item:visible').count()) > 3 && (await teclas()) === 0, 'en el móvil, ninguna');
    await p.setViewportSize({ width: 1280, height: 800 });
    await sleep(600);
    if (!(await p.locator('.sheet.palette:visible').count())) { await p.evaluate(() => Whider.Palette.open()); await sleep(600); }
    ok((await teclas()) > 3, 'en el ordenador, sí');
    await ctx.close();
  }
  await b.close();
  console.log(fails ? '\nFALLOS: ' + fails : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
