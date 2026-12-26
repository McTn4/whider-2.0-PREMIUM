// Personas y Chats cuando algo falla: sin conexión, con alguien que te ha bloqueado, con un reloj adelantado o con un mensaje que ha
// cambiado cuando los demás ya lo tenían. Nada se pierde ni se queda a medias, y lo que no ha podido ser se dice.
const { chromium } = require('playwright');
const { simular, entrar } = require('./_cuentas');
const { EMU, PROJECT, RUTA, sleep, vacia, doc, todo, hasta, comoGoogle } = require('./_nube');
const APP = 'http://127.0.0.1:8642/app';
const cfg = { firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' }, googleWebClientId: 'x', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 } };
let fails = 0;
const ok = (n, c, e) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (e !== undefined ? '  → ' + JSON.stringify(e) : '')); };

(async () => {
  await vacia();
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errs = [];
  /** Alguien con su cuenta y Personas activada. `min`: minutos que adelanta su reloj */
  const mk = async (correo, nombre, min) => {
    const ctx = await b.newContext({ locale: 'es-ES', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    if (min) await ctx.addInitScript(ms => {
      const R = Date, D = function (...a) { return new.target ? Reflect.construct(R, a.length ? a : [R.now() + ms], new.target) : new R(R.now() + ms).toString(); };
      D.prototype = R.prototype; D.now = () => R.now() + ms; D.parse = R.parse; D.UTC = R.UTC; window.Date = D;
    }, min * 60000);
    await ctx.addInitScript(c => { window.WHIDER_CONFIG = c; localStorage.setItem('whider.seenVersion', '999.0.0'); localStorage.setItem('whider.installHint', 'x'); }, cfg);
    await ctx.addInitScript(simular); await comoGoogle(ctx);
    await ctx.addInitScript(() => { window.__dice = []; new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1 && n.classList.contains('toast')) window.__dice.push(n.innerText.replace(/\s+/g, ' ')); }))).observe(document, { childList: true, subtree: true }); });
    const p = await ctx.newPage(); p.setDefaultTimeout(12000);
    p.on('pageerror', e => errs.push(nombre + ': ' + e.message));
    await p.goto(APP); await p.waitForFunction(() => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen()); await sleep(600);
    await entrar(p, correo, nombre); await p.waitForFunction(() => Whider.Auth.user && Whider.Sync.status === 'synced'); await sleep(1200);
    await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); return Whider.People.enable(); }); await sleep(400);
    p.uid = await p.evaluate(() => Whider.Auth.user.uid);
    return p;
  };
  const dice = p => p.evaluate(() => window.__dice.splice(0).join(' | '));
  const red = (p, si) => p.context().setOffline(!si);
  const pantalla = p => p.evaluate(() => document.querySelector('.screen.active').innerText.replace(/\s+/g, ' '));
  const pestana = (p, t) => p.evaluate(x => { Whider.State.ui.peopleTab = x; Whider.Router.go('friends'); Whider.Router.refresh(); }, t);
  const reabre = async p => { await p.reload(); await p.waitForFunction(() => window.Whider && Whider.Auth && Whider.Auth.user && Whider.People.ready()); await sleep(1500); };
  const pedir = async (de, a) => de.evaluate(c => Whider.People.addByCode(c, 'friend'), await a.evaluate(() => Whider.State.social.code));
  const equipo = (p, nombre, gente) => p.evaluate(([n, g]) => Whider.People.createTeam(n, g), [nombre, (gente || []).map(x => ({ uid: x.uid, name: 'Bea' }))]);
  const bloqueo = (a, c) => doc(`blocks/${a.uid}_${c.uid}`);

  /* ---------- Bloquear y desbloquear ---------- */
  const bloqueos = async () => {
    const [A, C] = await Promise.all([mk('uno@example.com', 'Ana'), mk('dos@example.com', 'Caco')]);
    await red(A, false); await dice(A); A.evaluate(u => { Whider.People.blockConfirm(u, 'Caco'); }, C.uid); await A.click('.alert-layer .btn.danger-fill'); await sleep(1000);
    const d1 = await dice(A);
    ok('bloquear sin conexión: dice que se guardará al volver', /se guardará en la nube al volver la conexión/.test(d1) && !(await bloqueo(A, C)), d1);
    // Cerrar la sesión ahora lo perdería: se avisa
    await A.evaluate(() => { Whider.App.logout(); });
    const hoja = await hasta(() => A.evaluate(() => /A quién has bloqueado o desbloqueado/.test(document.body.innerText)), 9000);
    ok('cerrar la sesión antes de que llegue: avisa de lo que se perdería', hoja);
    await A.keyboard.press('Escape'); await sleep(400);
    await red(A, true);
    ok('al volver la conexión llega a la nube solo', await hasta(async () => !!(await bloqueo(A, C)), 20000));
    await dice(C); await pedir(C, A); await sleep(400);
    const d2 = await dice(C);
    await pestana(C, 'contacts'); await sleep(500);
    ok('la persona bloqueada no puede enviar una solicitud; no se le dice por qué, y Personas sigue ahí', /No se le puede enviar una solicitud/.test(d2) && !/bloque/i.test(d2) && /Tu código/.test(await pantalla(C)), d2);
    // En otro dispositivo
    const A2 = await mk('uno@example.com', 'Ana');
    ok('en otro dispositivo también está bloqueada', await hasta(() => A2.evaluate(u => Whider.People.isBlocked(u), C.uid), 8000));
    await red(A, false); await A.evaluate(u => Whider.People.unblock(u).catch(() => {}), C.uid);
    ok('desbloquear sin conexión: aquí, al momento', !(await A.evaluate(u => Whider.People.isBlocked(u), C.uid)) && !!(await bloqueo(A, C)));
    await red(A, true);
    ok('…en la nube, al volver', await hasta(async () => !(await bloqueo(A, C)), 20000));
    await A2.evaluate(() => Whider.Settings.open('privacy')); await sleep(500); await A2.click('.sheet .cell:has-text("Personas bloqueadas")');
    ok('…y en el otro dispositivo, al abrir la lista', await hasta(() => A2.evaluate(u => !Whider.People.isBlocked(u) && /No has bloqueado a nadie/.test(document.body.innerText), C.uid), 8000));
    // Bloqueado sin conexión con una versión anterior: solo está en el dispositivo
    await A.evaluate(u => localStorage.setItem('whider.blocked.v1', JSON.stringify({ [u]: { name: 'Caco', at: 5 } })), C.uid); await reabre(A);
    ok('un bloqueo de una versión anterior que no llegó a la nube, llega', await hasta(async () => !!(await bloqueo(A, C)), 15000) && await A.evaluate(u => Whider.People.isBlocked(u), C.uid));
    await Promise.all([A, A2, C].map(p => p.context().close()));
  };

  /* ---------- Solicitudes ---------- */
  const solicitudes = async () => {
    const [A, C] = await Promise.all([mk('tres@example.com', 'Ana'), mk('cuatro@example.com', 'Caco')]);
    await pedir(C, A); await pestana(A, 'contacts'); await A.evaluate(() => Whider.People.poll(true)); await A.waitForSelector('.pp-req');
    await red(A, false); await dice(A); await A.click('.pp-req .btn.primary'); await A.click('text=Aceptar como amigo'); await sleep(700);
    const d = await dice(A), t = await pantalla(A);
    ok('aceptar sin conexión: lo dice al momento y la solicitud sigue', /No se pudo aceptar la solicitud/.test(d) && /Quiere ser tu amigo/.test(t), d);
    ok('el aviso de arriba no promete enviarlo solo', /Sin conexión/.test(t) && !/se envía solo/.test(t), t.slice(40, 160));
    await A.click('.pp-req .btn.soft'); await sleep(500); ok('rechazar sin conexión: también', /No se pudo rechazar la solicitud/.test(await dice(A)));
    await red(A, true);
    ok('al volver la conexión, el aviso de arriba se va solo', await hasta(async () => !/Sin conexión/.test(await pantalla(A)), 15000));
    // Se corta justo después de decírselo: la solicitud no se pierde y se puede repetir
    let n = 0; await A.route(RUTA, r => { if (/:commit$/.test(new URL(r.request().url()).pathname) && ++n > 1) return r.abort(); return r.continue(); });
    await A.click('.pp-req .btn.primary'); await A.click('text=Aceptar como amigo');
    ok('se corta a mitad: lo dice y la solicitud sigue', await hasta(async () => /No se pudo aceptar la solicitud/.test(await dice(A)), 25000) && /Quiere ser tu amigo/.test(await pantalla(A)), { envios: n });
    await A.unroute(RUTA); await sleep(300); await A.click('.pp-req .btn.primary'); await A.click('text=Aceptar como amigo');
    const listo = await hasta(async () => (await A.evaluate(() => Whider.People.contacts().map(f => f.name).join())) === 'Caco' && !(await A.$('.pp-req')), 10000);
    ok('repetirlo los deja conectados a los dos', listo && await hasta(() => C.evaluate(() => { const f = Whider.People.contacts(); return f.length === 1 && !f[0].pending; }), 12000));
    // Quien la envió te ha bloqueado después
    await C.evaluate(u => { Whider.State.setFriend(u, { removed: true }); }, A.uid); await A.evaluate(u => Whider.People.remove(u), C.uid);
    await pedir(C, A); await C.evaluate(u => Whider.People.block(u, 'Ana'), A.uid); await A.evaluate(() => Whider.People.poll(true)); await A.waitForSelector('.pp-req');
    await dice(A); await A.click('.pp-req .btn.primary'); await A.click('text=Aceptar como amigo'); await hasta(async () => !(await A.$('.pp-req')), 8000);
    const d3 = await dice(A); ok('aceptar a quien te ha bloqueado después: se dice, se quita y Personas sigue ahí', /Ya no se puede conectar/.test(d3) && /Tu código/.test(await pantalla(A)) && !(await A.evaluate(() => Whider.People.contacts().length)), d3);
    // Quien la envía puede ser alguien desconocido: también se le puede denunciar y bloquear. En un móvil estrecho cabe todo
    await A.evaluate(u => Whider.People.unblock(u), C.uid); await C.evaluate(u => Whider.People.unblock(u), A.uid); await hasta(async () => !(await bloqueo(C, A)), 8000);
    await pedir(C, A); await A.evaluate(() => Whider.People.poll(true)); await A.waitForSelector('.pp-req'); await A.setViewportSize({ width: 320, height: 700 }); await sleep(400);
    const fila = await A.evaluate(() => {
      const r = document.querySelector('.pp-req'), m = r.querySelector('.cell-main').getBoundingClientRect(), t = r.querySelector('.cell-sub').getBoundingClientRect();
      return { ancho: Math.round(m.width), encima: [...r.querySelectorAll('button')].some(b => { const x = b.getBoundingClientRect(); return x.right > innerWidth || (x.left < t.right && x.right > t.left && x.top < t.bottom && x.bottom > t.top); }) };
    });
    ok('una solicitud en un móvil de 320 px: el nombre se lee y ningún botón queda encima', fila.ancho > 120 && !fila.encima, fila);
    await dice(A); await A.click('.pp-req [aria-label="Más opciones"]'); await A.click('.menu >> text=Denunciar…'); await A.click('text=Spam o publicidad');
    ok('denunciar a quien envía una solicitud: queda registrada', await hasta(async () => (await todo('')).some(d => d.p.startsWith('reports/') && d.t.includes(C.uid) && /spam/.test(d.t) && /solicitud/.test(d.t)), 8000) && /La denuncia queda registrada/.test(await dice(A)));
    await A.click('.pp-req [aria-label="Más opciones"]'); await A.click('.menu >> text=Bloquear'); await A.click('.alert-layer .btn.danger-fill');
    ok('…y bloquearle: la solicitud se quita y no puede enviar más', await hasta(async () => !(await A.$('.pp-req')) && !!(await bloqueo(A, C)), 8000));
    await dice(C); await pedir(C, A); await sleep(400); const d4 = await dice(C); ok('…al volver a intentarlo no le deja', /No se le puede enviar una solicitud/.test(d4) && !(await A.$('.pp-req')), d4);
    await Promise.all([A, C].map(p => p.context().close()));
  };

  /* ---------- Equipos ---------- */
  const equipos = async () => {
    const A = await mk('cinco@example.com', 'Ana'); await A.evaluate(() => Whider.State.setFriend('alguien', { name: 'Bea', code: 'WH-AAAAAA', removed: false, pending: false, kind: 'friend' }));
    await pestana(A, 'teams'); await A.click('text=Nuevo equipo'); await A.fill('.editor input.title', 'Casa'); await A.dblclick('text=Crear equipo'); await hasta(() => A.$('.space-sheet'), 6000); await sleep(1200);
    ok('dos toques en «Crear equipo»: un solo equipo', (await A.evaluate(() => Whider.People.teams().length)) === 1);
    for (const t of ['Pan', 'Leche']) { await A.fill('.space-add input', t); await A.click('.space-add .btn'); await A.waitForSelector(`.space-task:has-text("${t}")`); }
    const hechas = () => A.evaluate(() => Whider.People.team(Whider.People.teams()[0].id).tasks.filter(t => t.done).map(t => t.text).join());
    await red(A, false); await dice(A);
    await A.click('.space-task:has-text("Pan") .check'); await sleep(500);
    ok('completar sin conexión: lo dice y vuelve a estar como estaba', /No se pudo guardar/.test(await dice(A)) && !(await A.$('.space-task .check.on')));
    await A.click('.space-task:has-text("Pan") .circle-btn'); await sleep(500); ok('quitar una tarea: también', /No se pudo guardar/.test(await dice(A)) && !!(await A.$('.space-task:has-text("Pan")')));
    await A.fill('.space-add input', 'Una tarea larga'); await A.click('.space-add .btn'); await sleep(500);
    const d = await dice(A); ok('añadir: lo dice y lo escrito sigue en el campo', /No se pudo añadir «Una tarea larga»/.test(d) && (await A.inputValue('.space-add input')) === 'Una tarea larga', d);
    await A.click('text=Renovar el enlace del equipo'); await sleep(500); ok('renovar el enlace: lo dice', /No se pudo renovar el enlace/.test(await dice(A)));
    await red(A, true); await A.click('.space-add .btn'); ok('al volver la conexión, se añade', await hasta(() => A.$('.space-task:has-text("Una tarea larga")'), 8000));
    // Conexión lenta: se ve al momento, y varias seguidas se guardan todas
    await A.route(RUTA, async r => { await sleep(500); r.continue().catch(() => {}); });
    for (const t of ['Pan', 'Leche', 'Una tarea larga']) await A.click(`.space-task:has-text("${t}") .check`);
    ok('con conexión lenta se marcan al momento', (await A.locator('.space-task .check.on').count()) === 3 && (await hechas()) === '');
    ok('…y se guardan todas', await hasta(async () => (await hechas()) === 'Pan,Leche,Una tarea larga', 15000), await hechas());
    await A.unroute(RUTA);
    // Recién abierta la app
    await reabre(A); await pestana(A, 'contacts'); await A.click('.pp-card .nav-icon'); await dice(A); await A.click('text=Añadir a un equipo…');
    ok('«Añadir a un equipo…» recién abierta la app: ofrece tus equipos', await hasta(() => A.evaluate(() => /Añadir a Bea a/.test(document.body.innerText)), 5000), await dice(A)); await A.keyboard.press('Escape'); await sleep(400);
    await A.route(RUTA, r => r.abort()); await reabre(A); await pestana(A, 'teams'); await A.click('.pp-team:has-text("Casa")'); await sleep(1500);
    const v = await A.evaluate(() => document.querySelector('.space-body').innerText.replace(/\s+/g, ' ')); ok('abrir un equipo sin conexión: dice que hace falta, no que te han echado', /Se abrirá solo cuando vuelva la conexión/.test(v), v);
    await A.unroute(RUTA); ok('…y se abre solo al volver', await hasta(() => A.$('.space-task:has-text("Pan")'), 16000));
    await A.context().close();
  };

  /* ---------- Invitaciones ---------- */
  const invitaciones = async () => {
    const [A, B] = await Promise.all([mk('diez@example.com', 'Ana'), mk('once@example.com', 'Bea')]);
    const sid = await equipo(A, 'Casa'), [persona, equipoLink] = await A.evaluate(id => [Whider.Invite.personLink('friend'), Whider.People.teamLink(id)], sid);
    const abre = l => B.evaluate(x => { Whider.Invite.open(Whider.Invite.parse(x)); }, l), sigue = async t => !!(await B.$(`.invite-sheet .btn.primary:enabled:has-text("${t}")`));
    await red(B, false); await abre(persona); await B.waitForSelector('.invite-sheet'); await dice(B); await B.click('.invite-sheet .btn.primary'); await sleep(1500);
    const d = await dice(B); ok('aceptar una invitación sin conexión: lo dice y se puede repetir ahí mismo', /No se pudo conectar|Sin conexión/.test(d) && await sigue('Conectar'), d);
    await red(B, true); await sleep(300); await B.click('.invite-sheet .btn.primary');
    ok('…y al volver, ya está', await hasta(async () => !(await B.$('.invite-sheet')) && (await B.evaluate(() => Whider.People.contacts().length)) === 1, 9000));
    await red(B, false); await abre(equipoLink); await B.waitForSelector('.invite-sheet'); await dice(B); await B.click('.invite-sheet .btn.primary'); await sleep(1500);
    const d2 = await dice(B); ok('unirse a un equipo sin conexión: lo mismo', /No se pudo entrar en el equipo/.test(d2) && await sigue('Unirme al equipo'), d2);
    await red(B, true); await sleep(300); await B.click('.invite-sheet .btn.primary');
    ok('…y al volver, dentro', await hasta(async () => !(await B.$('.invite-sheet')) && (await B.evaluate(() => Whider.People.teams().length)) === 1, 9000));
    // Al salir del equipo y volver a entrar en el mismo dispositivo, sus páginas llegan enteras (no vacías hasta abrirlas)
    await A.evaluate(t => { Whider.Pages.create({ title: 'Compra', team: t, blocks: [Whider.Pages.block('p', 'Pan y leche')] }); }, sid);
    const compra = () => hasta(() => B.evaluate(() => { const m = Whider.Pages.all().find(x => x.title === 'Compra'); return !!m && Whider.Pages.content(m.id).blocks.some(x => x.x === 'Pan y leche'); }), 15000);
    const antes = await compra(); await B.evaluate(id => Whider.People.leaveTeam(id), sid);
    const sin = await hasta(() => B.evaluate(() => !Whider.Pages.all().some(x => x.title === 'Compra')), 6000);
    await abre(equipoLink); await B.click('.invite-sheet .btn.primary'); await hasta(() => B.evaluate(() => Whider.Pages.all().some(x => x.title === 'Compra')), 15000);
    ok('al salir de un equipo y volver a entrar, sus páginas llegan con su contenido', antes && sin && await compra(), [antes, sin, await B.evaluate(() => Whider.Pages.all().map(m => m.title + ':' + Whider.Pages.content(m.id).blocks.length))]);
    await B.evaluate(id => Whider.People.leaveTeam(id), sid); await A.evaluate(id => Whider.People.renewTeamLink(id), sid); await dice(B); await abre(equipoLink); await B.click('.invite-sheet .btn.primary');
    ok('con un enlace que ya no vale, lo dice y se cierra', await hasta(async () => /ya no es válido/.test(await dice(B)), 8000) && await hasta(async () => !(await B.$('.invite-sheet')), 4000));
    await Promise.all([A, B].map(p => p.context().close()));
  };

  /* ---------- Mensajes que cambian o que no salen ---------- */
  const mensajes = async () => {
    const [A, B] = await Promise.all([mk('seis@example.com', 'Ana'), mk('siete@example.com', 'Bea')]);
    const sid = await equipo(A, 'Casa', [B]), cid = 'tm_' + sid; await B.evaluate(() => Whider.People.poll(true));
    await hasta(() => B.evaluate(() => Whider.People.teams().length === 1), 8000);
    await A.evaluate(id => Whider.Chat.openChat({ team: id }), sid); await A.waitForSelector('.ct-input');
    // Mensajes de hace un rato: ya no los siguen las escuchas (solo los de los dos últimos minutos)
    await A.evaluate(async c => {
      const F = Whider.Auth.sdk(), d = Whider.Auth.db(), n = Date.now();
      for (const [id, t, m] of [['uno', 'Secreto de hace una hora', 60], ['dos', 'Con una erata', 50], ['tres', '¿Quedamos?', 40], ['cuatro', 'Otra cosa', 30]]) await F.setDoc(F.doc(d, 'chats', c, 'msgs', id), { by: Whider.Auth.user.uid, name: 'Ana', text: t, at: n - m * 60000, kind: 'text' });
    }, cid);
    const abre = async p => { await p.evaluate(() => Whider.Router.go('home')); await sleep(3300); await p.evaluate(c => Whider.Chat.openChat(c), cid); await p.waitForSelector('.ct-input'); await sleep(900); };
    await abre(A); await A.fill('.ct-input', 'El último, y me arrepiento'); await A.click('.ct-send'); await sleep(700);
    const ve = p => p.evaluate(c => Whider.Chat.messages(c).map(m => m.del ? '(borrado)' : m.text), cid);
    const ultimo = await A.evaluate(c => Whider.Chat.messages(c).slice(-1)[0].id, cid);
    await abre(B); ok('Bea tiene los mensajes en su dispositivo', (await ve(B)).length === 5, await ve(B));
    await B.evaluate(() => Whider.Router.go('home')); await sleep(3300);
    await A.evaluate(([c, u]) => Promise.all([Whider.Chat.remove(c, 'uno'), Whider.Chat.edit(c, 'dos', 'Sin errata')]).then(() => Whider.Chat.remove(c, u)), [cid, ultimo]);
    const cambiado = await hasta(async () => (await ve(B)).join() === '(borrado),Sin errata,¿Quedamos?,Otra cosa,(borrado)', 9000);
    ok('borrar y editar mensajes de hace rato llega a quien ya los tenía', cambiado, await ve(B));
    await pestana(B, 'contacts'); await sleep(500);
    const lista = await pantalla(B); ok('el borrado tampoco se queda en la lista de chats', /Mensaje eliminado/.test(lista) && !/me arrepiento/.test(lista) && !/arrepiento/.test(JSON.stringify(await doc('chats/' + cid))));
    await abre(B); await B.evaluate(c => Whider.Chat.react(c, 'tres', 'heart'), cid);
    ok('una reacción a un mensaje de hace rato le llega a quien lo escribió', await hasta(() => A.evaluate(([c, u]) => (Whider.Chat.messages(c).filter(m => m.id === 'tres')[0].react || {})[u] === 'heart', [cid, B.uid]), 9000));
    // Sin conexión no se puede: se dice y se queda como estaba
    await red(A, false); await dice(A);
    await A.click('.ct-msg:has-text("¿Quedamos?") .ct-bubble', { button: 'right' }); await A.click('.menu >> text=Editar'); await A.fill('.ct-input', '¿Quedamos a las diez?'); await A.click('.ct-send'); await sleep(1500);
    const d = await dice(A); ok('editar sin conexión: lo dice, no se cambia y lo escrito sigue en el campo', /No se pudo cambiar el mensaje/.test(d) && (await ve(A)).includes('¿Quedamos?') && (await A.inputValue('.ct-input')) === '¿Quedamos a las diez?', d);
    await A.keyboard.press('Escape'); await A.evaluate(c => { Whider.Chat.remove(c, 'cuatro'); }, cid); await sleep(1500);
    const d2 = await dice(A); ok('borrar sin conexión: lo dice y sigue como estaba', /No se pudo eliminar el mensaje/.test(d2) && (await ve(A)).includes('Otra cosa'), d2);
    // Uno que no sale
    await A.fill('.ct-input', 'Escrito sin conexión'); await A.click('.ct-send'); await sleep(1200); ok('un mensaje que no sale lo dice en el propio mensaje', /Sin enviar: toca para reintentar/.test(await pantalla(A)));
    await red(A, true); await reabre(A); await A.evaluate(c => Whider.Chat.openChat(c), cid); await A.waitForSelector('.ct-input'); await sleep(900);
    ok('se cierra y se abre la app: sigue ahí', /Escrito sin conexión Sin enviar/.test(await pantalla(A)));
    await A.click('.ct-msg:has-text("Escrito sin conexión")'); ok('al tocarlo, sale', await hasta(async () => (await ve(B)).slice(-1)[0] === 'Escrito sin conexión', 8000) && !/Sin enviar/.test(await pantalla(A)));
    await red(A, false); await A.fill('.ct-input', 'Otro que no sale'); await A.click('.ct-send'); await sleep(1200); await A.evaluate(() => { Whider.App.logout(); });
    ok('cerrar la sesión con un mensaje sin enviar: avisa', await hasta(() => A.evaluate(() => /1 mensaje sin enviar/.test(document.body.innerText)), 9000)); await A.keyboard.press('Escape'); await sleep(400);
    await A.click('.ct-msg:has-text("Otro que no sale") .ct-bubble', { button: 'right' }); await A.click('.menu >> text=Eliminar'); await A.click('.alert-layer .btn.danger-fill'); await sleep(500);
    ok('eliminar uno que no salió: se quita sin más', !/Otro que no sale|Mensaje eliminado Sin/.test((await ve(A)).join()) && !/No se pudo/.test((await dice(A)).replace(/No se pudo enviar\./, '')));
    await Promise.all([A, B].map(p => p.context().close()));
  };

  /* ---------- El chat de un equipo que ya lo tenía: quien llega después y quien se va ---------- */
  const chatDeEquipo = async () => {
    const [A, B, C] = await Promise.all([mk('doce@example.com', 'Ana'), mk('trece@example.com', 'Bea'), mk('catorce@example.com', 'Caco')]);
    const sid = await equipo(A, 'Piso'), cid = 'tm_' + sid, enlace = await A.evaluate(id => Whider.People.teamLink(id), sid);
    const abre = async p => { await pestana(p, 'teams'); await p.click('.pp-team:has-text("Piso")'); await p.click('.pp-team-acts .btn:has-text("Chat del equipo")'); };
    const escribe = async (p, t) => { await p.waitForSelector('.ct-input'); await p.fill('.ct-input', t); await p.click('.ct-send'); };
    const ve = p => p.evaluate(() => [...document.querySelectorAll('.screen.active .ct-text')].map(x => x.textContent).join()), lista = p => p.evaluate(() => Whider.Chat.list().map(c => c.id).join());
    await abre(A); await escribe(A, 'Hola, equipo'); await sleep(700); await A.goto(APP.replace('/app', '/privacidad/'));
    // Nadie más tiene WHIDER abierta: aún no puede entrar, se le dice cómo y no se le queda un chat que no funciona
    await B.evaluate(x => { Whider.Invite.open(Whider.Invite.parse(x)); }, enlace); await B.click('.invite-sheet .btn.primary'); await hasta(() => B.evaluate(() => Whider.People.teams().length === 1), 9000);
    await dice(B); await abre(B); let d = ''; await hasta(async () => /Podrás entrar en este chat cuando/.test(d += await dice(B)), 6000);
    ok('quien entra en un equipo que ya tiene chat, sin nadie más con WHIDER abierta: se le dice cuándo podrá entrar', /Podrás entrar en este chat cuando alguien que ya estaba en el equipo abra WHIDER/.test(d) && !(await lista(B)), d);
    // Ana abre WHIDER, en cualquier sección: basta con eso
    await dice(B); await A.goto(APP); ok('…y en cuanto alguien la abre, le llega el chat', await hasta(async () => (await lista(B)) === cid, 20000));
    ok('…sin avisarle de lo que se escribió antes', !/Hola, equipo/.test(d = await dice(B)), d);
    await abre(B); ok('…y lo ve entero', await hasta(async () => (await ve(B)) === 'Hola, equipo', 8000), await ve(B));
    await escribe(B, 'Ya estoy dentro'); ok('lo que escribe les llega a los demás', await hasta(() => A.evaluate(c => (Whider.Chat.get(c) || { last: {} }).last.text === 'Ya estoy dentro', cid), 8000));
    // A quien añade quien creó el equipo, igual
    await dice(C); await A.evaluate(([t, u]) => Whider.People.loadTeam(t).then(() => Whider.People.addToTeam(t, [{ uid: u, name: 'Caco' }])), [sid, C.uid]); await hasta(() => C.evaluate(() => Whider.People.teams().length === 1), 9000);
    await abre(C); ok('a quien se añade después también le llega el chat entero', await hasta(async () => (await ve(C)) === 'Hola, equipo,Ya estoy dentro', 9000), await ve(C)); d = await dice(C);
    ok('…y solo se le avisa de que está en el equipo', /te ha añadido al equipo «Piso»/.test(d) && !/Ya estoy dentro/.test(d), d);
    // Quien sale deja de recibir lo que se escribe, también en la nube
    await B.evaluate(id => Whider.People.leaveTeam(id), sid); await B.evaluate(() => Whider.Router.go('home')); await sleep(500); await dice(B); await A.evaluate(c => Whider.Chat.openChat(c), cid); await escribe(A, 'Bea ya no está');
    ok('al salir alguien, los demás siguen con el chat', await hasta(async () => /Bea ya no está/.test(await ve(C)), 8000)); await sleep(1500);
    const quienes = JSON.stringify((await doc('chats/' + cid)).memberIds); d = await dice(B);
    ok('…y a quien sale no le llega nada más: ni avisos, ni al dispositivo, ni puede leerlo en la nube', !d && !quienes.includes(B.uid) && quienes.includes(C.uid) && !(await B.evaluate(() => /ya no está/.test(JSON.stringify(localStorage)))), [d, quienes.includes(B.uid)]);
    await Promise.all([A, B, C].map(p => p.context().close()));
  };

  /* ---------- El reloj de Ana va 10 minutos adelantado ---------- */
  const reloj = async () => {
    const [A, B] = await Promise.all([mk('ocho@example.com', 'Ana', 10), mk('nueve@example.com', 'Bea')]);
    const sid = await equipo(A, 'Casa', [B]), cid = 'tm_' + sid; await B.evaluate(() => Whider.People.poll(true));
    await A.evaluate(id => Whider.Chat.openChat({ team: id }), sid); await A.waitForSelector('.ct-input'); await B.evaluate(id => Whider.Chat.openChat({ team: id }), sid); await B.waitForSelector('.ct-input'); await sleep(600);
    const manda = (p, t) => p.evaluate(([c, x]) => Whider.Chat.send(c, { text: x }).then(() => 1, () => 0), [cid, t]), ve = p => p.evaluate(c => Whider.Chat.messages(c).map(m => m.text).join(), cid);
    await manda(A, 'Pregunta'); await hasta(async () => (await ve(B)) === 'Pregunta', 6000);
    await A.evaluate(() => Whider.Router.go('home')); await sleep(4000); await dice(A); await manda(B, 'Respuesta'); await sleep(1500);
    const d = await dice(A); ok('reloj adelantado: la respuesta avisa', /Bea: Respuesta/.test(d), d);
    await A.evaluate(c => Whider.Chat.openChat(c), cid); ok('…se ve al abrir el chat, y debajo de la pregunta (en los dos)', await hasta(async () => (await ve(A)) === 'Pregunta,Respuesta', 8000) && (await ve(B)) === 'Pregunta,Respuesta', [await ve(A), await ve(B)]);
    const hora = await B.evaluate(() => { const x = [...document.querySelectorAll('.ct-msg.mine .ct-meta')].pop().textContent.match(/(\d+):(\d+)/), n = new Date(); return Math.abs(x[1] * 60 + +x[2] - n.getHours() * 60 - n.getMinutes()); });
    ok('…con la hora de quien la escribió', hora <= 1 || hora >= 1438, hora);
    await Promise.all([A, B].map(p => p.context().close()));
  };

  const partes = { bloqueos, solicitudes, equipos, invitaciones, chatDeEquipo, mensajes, reloj }, solo = (process.env.PARTE || '').split(',').filter(Boolean);
  const r = await Promise.allSettled(Object.keys(partes).filter(k => !solo.length || solo.includes(k)).map(k => partes[k]().catch(e => { throw new Error(k + ': ' + e.message); })));
  r.forEach(x => { if (x.status === 'rejected') ok('sin fallos de la prueba', false, String(x.reason).slice(0, 400)); });
  ok('sin errores', !errs.length, errs);
  console.log(fails ? '\n' + fails + ' FALLOS' : '\nTODO OK');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(String(e).slice(0, 600)); process.exit(2); });
