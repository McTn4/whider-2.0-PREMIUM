// Cerrar sesión (emuladores): los datos de la cuenta se quitan del dispositivo, así que antes tiene que estar todo en la
// nube. Aquí: cerrar justo después de escribir; sin conexión (se avisa de lo que falta, se puede volver a intentar o
// guardar una copia, y nada se borra sin decirlo); con la sesión caducada (se vuelve a entrar y se sube solo); lo que
// queda sin subir se recuerda al cerrar la app; al salir no queda nada de la cuenta en el dispositivo; y otra pestaña
// abierta no vuelve a guardar los datos de la cuenta que ha salido (si llegó a guardar algo, al abrir WHIDER se borra).
const { chromium } = require('playwright');
const { APP } = require('./_util');
const { simular, entrar } = require('./_cuentas');

const EMU = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8085', PROJECT = 'demo-whider';
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  googleWebClientId: 'x', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };
async function espera(p, fn, arg, ms) {
  const fin = Date.now() + (ms || 10000);
  while (Date.now() < fin) {
    try { if (await p.evaluate(fn, arg)) return true; } catch (e) { /* recargando */ }
    await sleep(200);
  }
  return false;
}
async function dispositivo(b, movil) {
  const ctx = await b.newContext(movil ? { viewport: { width: 412, height: 820 }, isMobile: true, hasTouch: true, acceptDownloads: true } : { viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  await ctx.addInitScript((c) => { window.WHIDER_CONFIG = c; }, cfg);
  await ctx.addInitScript(simular);
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => ok(false, 'sin errores de página', e.message));
  await p.goto(APP);
  await espera(p, () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen(), null, 15000);
  return p;
}
async function dentro(p, email, name) {
  await entrar(p, email, name);
  await espera(p, () => !!Whider.Auth.user && !!Whider.Sync.uid() && Whider.Sync.status === 'synced', null, 20000);
  await espera(p, () => Whider.Onboarding.isOpen() || !document.body.classList.contains('no-tabs'), null, 3000);
  await sleep(400);
  await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); });
  await espera(p, () => Whider.PageSync.status().on && Whider.PageSync.status().ok > 0, null, 15000);
}
/** Cierra la sesión como una persona: su foto → Cerrar sesión → confirmar */
async function cerrar(p) {
  await p.evaluate(() => Whider.AccountMenu.open());
  await p.locator('.acct-out').click();
  await p.locator('.alert .btn.danger-fill').click();
}
const datos = (p) => p.evaluate(() => ({ tareas: Whider.State.tasks.map((t) => t.text).sort(), paginas: Whider.Pages.all().map((m) => m.title + ':' + Whider.Pages.content(m.id).blocks.map((b) => b.x).join('|')).sort() }));
const escribir = (p, n) => p.evaluate((x) => {
  Whider.State.addTask({ text: 'Tarea ' + x });
  Whider.Pages.create({ title: 'Página ' + x, blocks: [Whider.Pages.block('p', 'Texto ' + x)] });
}, n);
const fuera = (p) => espera(p, () => Whider.AuthScreen.isOpen() && !Whider.Auth.user && !Whider.State.meta.owner, null, 30000);
const hoja = (p) => p.evaluate(() => { const s = document.querySelector('.sheet-layer.open .leave-actions'); return s ? s.closest('.sheet').innerText : ''; });
const boton = (p, texto) => p.locator('.leave-actions .btn', { hasText: texto }).click();
/** Para saber qué ha pasado si algo falla: qué falta por subir y qué se ve */
const como = (p) => p.evaluate(() => ({
  hoja: [...document.querySelectorAll('.sheet-layer.open, .alert-layer.open, .toast')].map((x) => x.innerText.replace(/\s+/g, ' ').slice(0, 160)),
  tareas: [Whider.Sync.status, Whider.Sync.pendingSince, Whider.Sync.lastError], cuaderno: Whider.PageSync.status(),
  resto: [Whider.Files.unsaved(), Whider.Chat.unsent().length, Whider.People.blocksWaiting()], cuenta: [!!Whider.Auth.user, !!Whider.State.meta.owner]
})).catch((e) => e.message);

(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const b = await chromium.launch();
  const [M, O] = await Promise.all([dispositivo(b, true), dispositivo(b, false)]);
  const correo = 'ana.salir@example.com';
  await dentro(M, correo, 'Ana');

  /* 1. Cerrar nada más escribir: todo llega a la nube */
  await escribir(M, 'uno');
  await cerrar(M);
  ok(await fuera(M), 'con conexión se cierra la sesión');
  await dentro(O, correo);
  const llega = await espera(O, () => Whider.State.tasks.some((t) => t.text === 'Tarea uno') && Whider.Pages.all().some((m) => m.title === 'Página uno' && Whider.Pages.content(m.id).blocks.length), null, 12000);
  ok(llega, 'lo escrito justo antes de cerrar la sesión está en el otro dispositivo', await datos(O));

  /* 2. En el dispositivo no queda nada de la cuenta */
  await dentro(M, correo);
  await espera(M, () => Whider.Pages.all().length === 1, null, 10000);
  // Y algo a medio escribir: en el buscador de Tareas y en Inicio
  await M.evaluate(() => { Whider.Router.go('tasks'); });
  await M.locator('#screen-tasks input[type="search"]').fill('Algo privado');
  await espera(M, () => Whider.State.ui.query === 'Algo privado', null, 3000);
  await M.evaluate(() => { Whider.Router.go('home'); });
  await M.locator('#screen-home .composer input').fill('Algo privado a medias');
  await M.evaluate(() => {
    // Como si hubiera chats, contactos y un calendario suscrito ya descargados
    localStorage.setItem('whider.chats.v1', JSON.stringify({ chats: { c1: { id: 'c1' } }, msgs: { c1: [{ text: 'Privado' }] }, owner: Whider.Auth.user.uid }));
    localStorage.setItem('whider.people.v1', JSON.stringify({ x: { name: 'Contacto privado' } }));
    localStorage.setItem('whider.blocked.v1', JSON.stringify({ y: { name: 'Persona bloqueada' } }));
    localStorage.setItem('whider.cal.v1', JSON.stringify({ k: { ok: true, events: [{ title: 'Cita médica' }] } }));
    Whider.Notes.openPage(Whider.Pages.all()[0].id);
  });
  await cerrar(M);
  ok(await fuera(M), 'se vuelve a cerrar la sesión');
  const restos = await M.evaluate(() => Object.keys(localStorage).filter((k) => /Privado|privado|bloqueada|Cita|Tarea uno|Página uno|Texto uno|pg_/.test(localStorage.getItem(k) || '')));
  ok(restos.length === 0, 'no quedan chats, contactos, bloqueos, calendarios ni páginas en el dispositivo', restos);

  /* 3. Sin conexión: se avisa de lo que falta y nada se borra sin decirlo */
  await dentro(M, correo);
  const enInicio = await M.locator('#screen-home .composer input').inputValue();
  await M.evaluate(() => { Whider.Router.go('tasks'); });
  const enBuscar = await M.locator('#screen-tasks input[type="search"]').inputValue();
  await M.evaluate(() => { Whider.Router.go('home'); });
  ok(enInicio === '' && enBuscar === '', 'lo que quedó a medio escribir no le sale a quien entra después', { enInicio, enBuscar });
  await M.context().setOffline(true);
  await espera(M, () => navigator.onLine === false, null, 3000);
  await escribir(M, 'dos');
  await sleep(900);
  await cerrar(M);
  ok(await espera(M, () => !!document.querySelector('.sheet-layer.open .leave-actions'), null, 30000), 'sin conexión, avisa antes de cerrar la sesión', await datos(M));
  const texto = await hoja(M);
  ok(/No hay conexión/.test(texto) && /tareas y ajustes/i.test(texto) && /1 página del Cuaderno/.test(texto), 'y dice qué falta por subir', texto);
  const [bajada] = await Promise.all([M.waitForEvent('download', { timeout: 8000 }).catch(() => null), boton(M, 'Guardar una copia')]);
  ok(!!bajada && /whider-copia/.test(bajada.suggestedFilename()), 'desde ahí se puede guardar una copia');
  // Volver atrás: todo sigue igual
  await M.locator('.sheet-layer.open .sh-trail button').click();
  await sleep(600);
  let d = await datos(M);
  ok(d.tareas.includes('Tarea dos') && d.paginas.includes('Página dos:Texto dos') && await M.evaluate(() => !!Whider.Auth.user), 'al cerrar el aviso, la sesión y los datos siguen', d);

  /* 4. Se recuerda que falta por subir aunque se cierre la app */
  const antes = await M.evaluate(() => Whider.Sync.pendingSince);
  ok(antes > 0 && await M.evaluate((x) => Number(localStorage.getItem('whider.unsynced')) === x, antes), 'queda apuntado desde cuándo hay cambios sin subir');

  /* 5. Vuelve la conexión: volver a intentarlo sube todo y cierra */
  await cerrar(M);
  await espera(M, () => !!document.querySelector('.sheet-layer.open .leave-actions'), null, 30000);
  await M.context().setOffline(false);
  await espera(M, () => navigator.onLine, null, 3000);
  await boton(M, 'Volver a intentarlo');
  ok(await fuera(M), 'con conexión otra vez, «Volver a intentarlo» sube lo que faltaba y cierra la sesión', await hoja(M));
  ok(await espera(O, () => Whider.State.tasks.some((t) => t.text === 'Tarea dos') && Whider.Pages.all().some((m) => m.title === 'Página dos' && Whider.Pages.content(m.id).blocks.length), null, 15000),
    'lo escrito sin conexión está en el otro dispositivo', await datos(O));

  /* 6. Sin conexión y decidido: se cierra y se borra */
  await dentro(M, correo);
  await M.context().setOffline(true);
  await escribir(M, 'tres');
  await sleep(900);
  await cerrar(M);
  await espera(M, () => !!document.querySelector('.sheet-layer.open .leave-actions'), null, 30000);
  await boton(M, 'Cerrar sesión y borrarlo');
  ok(await fuera(M), 'quien lo decide puede cerrarla igualmente');
  await M.context().setOffline(false);

  /* 7. La sesión caduca con cambios sin subir: al volver a entrar con la misma cuenta, se suben */
  await dentro(M, correo);
  await M.context().setOffline(true);
  await escribir(M, 'cuatro');
  await sleep(900);
  await M.evaluate(() => Whider.App.signInAgain());
  ok(await espera(M, () => Whider.AuthScreen.isOpen() && !Whider.Auth.user, null, 8000), 'con la sesión caducada se pide entrar otra vez');
  const aviso = await M.locator('#authRoot .auth-sub').innerText();
  ok(/caducado/.test(aviso) && aviso.includes(correo), 'y dice con qué cuenta', aviso);
  ok((await datos(M)).tareas.includes('Tarea cuatro'), 'los datos siguen en el dispositivo');
  await M.context().setOffline(false);
  await dentro(M, correo);
  ok(await espera(O, () => Whider.State.tasks.some((t) => t.text === 'Tarea cuatro') && Whider.Pages.all().some((m) => m.title === 'Página cuatro'), null, 15000), 'al entrar otra vez, se sube lo que faltaba', await datos(O));

  /* 8. Dos pestañas: al cerrar la sesión en una, la otra no vuelve a guardar los datos de la cuenta */
  const O2 = await O.context().newPage();
  O2.on('pageerror', (e) => ok(false, 'segunda pestaña sin errores', e.message));
  await O2.goto(APP);
  await espera(O2, () => !!Whider.Auth.user && Whider.State.tasks.length > 0, null, 15000);
  const visto = await O.evaluate(() => localStorage.getItem('whider.pagesync.v1'));
  await cerrar(O);
  const salio = await fuera(O);
  ok(salio, 'se cierra la sesión en una pestaña', salio ? null : await como(O));
  const salio2 = await espera(O2, () => Whider.AuthScreen.isOpen() && !Whider.State.meta.owner, null, 12000);
  ok(salio2, 'la otra también vuelve a la pantalla de acceso', salio2 ? null : await como(O2));
  await O2.evaluate(() => { Whider.State.save(); if (Whider.Pages.saveNow) Whider.Pages.saveNow(); });
  await sleep(500);
  const guardado = await O2.evaluate(() => Object.keys(localStorage).filter((k) => /Tarea (uno|dos|cuatro)|Página (uno|dos|cuatro)/.test(localStorage.getItem(k) || '')));
  ok(guardado.length === 0, 'y no vuelve a guardar los datos de la cuenta', guardado);

  /* 9. Si la otra guardó algo justo después de que se borrara, se quita al abrir WHIDER; y el Cuaderno vuelve entero al entrar */
  await O2.close();
  await O.evaluate((x) => {
    localStorage.setItem('whider.pagesync.v1', x);
    localStorage.setItem('whider.chats.v1', JSON.stringify({ chats: { c1: { id: 'c1' } }, msgs: { c1: [{ text: 'Privado' }] }, owner: 'ana' }));
    localStorage.setItem('whider.people.v1', JSON.stringify({ x: { name: 'Contacto privado' } }));
    localStorage.setItem('whider.blocked.v1', JSON.stringify({ y: { name: 'Persona bloqueada', ok: 1 } }));
  }, visto);
  await O.goto(APP);
  await espera(O, () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen(), null, 15000);
  const sobras = await O.evaluate(() => Object.keys(localStorage).filter((k) => /rivado|bloqueada|pg_/.test(localStorage.getItem(k) || '')));
  ok(sobras.length === 0, 'lo que otra pestaña guardara tarde se borra al abrir WHIDER sin sesión', sobras);
  await dentro(O, correo);
  const entero = () => { const l = Whider.Pages.all(); return l.length >= 3 && l.every((m) => Whider.Pages.content(m.id).blocks.length > 0); };
  ok(await espera(O, entero, null, 12000), 'y al entrar otra vez, las páginas llegan con su contenido', (await datos(O)).paginas);

  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
