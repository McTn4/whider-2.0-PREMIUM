// WHIDER abierto en dos pestañas a la vez (o en una pestaña y en la app instalada): lo que se hace en una llega a la
// otra y ninguna borra lo de la otra al guardar. Tareas con su categoría, páginas del Cuaderno (también la misma página
// editada en las dos), filtros, ajustes, perfil y archivos adjuntos.
const { chromium } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 500) : '')); if (!c) fails++; };
async function espera(p, fn, arg, ms) {
  const fin = Date.now() + (ms || 4000);
  while (Date.now() < fin) { if (await p.evaluate(fn, arg)) return true; await sleep(100); }
  return false;
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() }));
  });
  const errs = [];
  const abrir = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(APP); await p.waitForFunction(() => window.Whider && Whider.Pages && document.querySelector('.screen.active')); return p; };
  const A = await abrir(), B = await abrir();
  await sleep(900);

  // Una categoría nueva y una tarea suya
  await A.evaluate(() => { const l = Whider.State.addList('Clientes', 'iris', 'briefcase'); Whider.State.addTask({ text: 'Llamar a la gestoría', listId: l.id }); });
  ok(await espera(B, () => { const t = Whider.State.tasks.filter((x) => x.text === 'Llamar a la gestoría')[0]; return !!t && (Whider.State.getList(t.listId) || {}).name === 'Clientes'; }), 'una tarea con su categoría nueva llega a la otra pestaña');
  await B.evaluate(() => { Whider.State.addTask({ text: 'Desde la otra' }); });
  ok(await espera(A, () => Whider.State.tasks.some((x) => x.text === 'Desde la otra') && Whider.State.tasks.some((x) => (Whider.State.getList(x.listId) || {}).name === 'Clientes')), 'y al revés, sin perder la categoría');

  // A la vez: cada una crea algo
  await Promise.all([A, B].map((p, i) => p.evaluate((n) => {
    for (let k = 0; k < 5; k++) Whider.State.addTask({ text: 'A la vez ' + n + '-' + k });
    Whider.Pages.create({ title: 'Página de ' + n, blocks: [Whider.Pages.block('p', 'Texto de ' + n)] });
    Whider.State.saveFilter({ name: 'Filtro ' + n, when: 'week' });
  }, i ? 'B' : 'A')));
  const todo = () => ['A', 'B'].every((n) => [0, 1, 2, 3, 4].every((k) => Whider.State.tasks.some((t) => t.text === 'A la vez ' + n + '-' + k)) && Whider.Pages.all().some((m) => m.title === 'Página de ' + n) && Whider.State.filters.some((f) => f.name === 'Filtro ' + n));
  const ve = (p) => p.evaluate(() => ({ tareas: Whider.State.tasks.map((t) => t.text), paginas: Whider.Pages.all().map((m) => m.title), filtros: Whider.State.filters.map((f) => f.name) }));
  ok(await espera(A, todo) && await espera(B, todo), 'lo que crean las dos a la vez (tareas, páginas y filtros) está en las dos', { A: await ve(A), B: await ve(B) });

  // La misma página, en las dos
  const id = await A.evaluate(() => Whider.Pages.create({ title: 'Compartida', blocks: [Whider.Pages.block('p', 'Uno'), Whider.Pages.block('p', 'Dos')] }).id);
  await espera(B, (x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.length >= 2, id);
  for (const p of [A, B]) await p.evaluate((x) => Whider.Notes.openPage(x), id);
  for (const p of [A, B]) await p.waitForSelector('#screen-notes .bk .bk-text');
  await sleep(500);
  const escribe = async (p, n, t) => { await p.bringToFront(); await p.locator('#screen-notes .bk .bk-text').nth(n).click(); await p.keyboard.press('End'); await p.keyboard.type(t); };
  await escribe(A, 0, ' desde A'); await sleep(1200);
  await escribe(B, 1, ' desde B'); await sleep(1500);
  const bloques = (p) => p.evaluate((x) => Whider.Pages.content(x).blocks.map((y) => Whider.Pages.plain(y.x)).filter(Boolean), id);
  const bA = await bloques(A), bB = await bloques(B);
  ok(bA.join('|') === 'Uno desde A|Dos desde B' && bB.join('|') === bA.join('|'), 'la misma página editada en las dos: está lo de las dos', { bA, bB });

  // Ajustes y perfil
  await A.evaluate(() => { Whider.State.setSetting('textSize', 'l'); Whider.State.setProfile({ name: 'Uno' }); });
  ok(await espera(B, () => Whider.State.settings.textSize === 'l' && Whider.State.displayName() === 'Uno' && document.documentElement.getAttribute('data-text') === 'l'), 'los ajustes y el nombre cambian en las dos');

  // Un archivo añadido en una se abre en la otra
  const f = await A.evaluate(async (x) => { const r = await Whider.Files.add(new File([new Uint8Array([1, 2, 3, 4, 5])], 'datos.bin', { type: 'application/octet-stream' }), 'me', x); return r && (r.f || r.id) || JSON.stringify(r); }, id).catch((e) => 'ERROR ' + e.message.slice(0, 120));
  const leido = await B.evaluate((x) => Whider.Files.get(x, 'me').then((k) => k.size, (e) => String(e && (e.code || e.message))), f);
  ok(leido === 5, 'un archivo añadido en una se abre en la otra', { f, leido });

  // Todo sigue ahí al volver a abrir
  await A.close(); await B.close();
  const C = await abrir();
  await sleep(700);
  ok(await espera(C, todo) && (await bloques(C)).join('|') === 'Uno desde A|Dos desde B', 'al cerrar las dos y volver a abrir, está todo', await ve(C));
  ok(!errs.length, 'sin errores', errs);

  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
