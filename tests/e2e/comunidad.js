// 7.0 con dos cuentas (emuladores): enlace de invitación, chat, equipo, enlace del equipo y páginas compartidas
const { chromium } = require('playwright');
const { APP, NEXT } = require('./_util');
const PERSONAS = require('./_personas');
const { simular, entrar } = require('./_cuentas');
const { doc, todo } = require('./_nube');
const base = process.argv[2] || APP, OUT = process.argv[3];
const EMU = 'http://127.0.0.1:9099', PROJECT = 'demo-whider';
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  googleWebClientId: 'test-client', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 }, links: { base: 'https://whider.com' }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; let failed = 0;
const ok = (n, c, x) => { results.push((c ? 'OK   ' : 'FAIL ') + n + (x !== undefined ? '  → ' + JSON.stringify(x) : '')); if (!c) failed++; };
async function waitFor(p, fn, arg, ms) { const end = Date.now() + (ms || 15000); while (Date.now() < end) { try { if (await p.evaluate(fn, arg)) return true; } catch (e) { /* recarga */ } await sleep(400); } return false; }
async function device(browser, viewport, mobile, hash) {
  const ctx = await browser.newContext(Object.assign({ viewport }, mobile ? { isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile' } : {}));
  await ctx.addInitScript(c => { window.WHIDER_CONFIG = c; }, cfg);
  await ctx.addInitScript(simular);
  const p = await ctx.newPage(); p.errs = []; p.setDefaultTimeout(8000);
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => {
    if (m.type() !== 'error' || p.sinRed) return; // sin conexión, Firestore se queja en la consola
    // Un 409 al confirmar una transacción es que los dos dispositivos guardaron a la vez: Firestore la repite sola,
    // y «cambios a la vez de los dos se conservan» comprueba que no se pierde nada
    if (/\b409\b/.test(m.text()) && /documents:commit/.test((m.location() && m.location().url) || '')) return;
    if (!/400|401|403|404|ERR_|permission|Missing or insufficient/i.test(m.text())) p.errs.push(m.text());
  });
  await p.goto(base + (hash || '')); await sleep(2300);
  return p;
}
async function register(p, name, email) {
  await entrar(p, email, name); await sleep(2500);
  await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); }); await sleep(700);
  await p.evaluate(() => { Whider.Notify.check = function () {}; });
}
(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:8085/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const browser = await chromium.launch();

  // A (ordenador): cuenta, comunidad y su enlace (todo gratis)
  const A = await device(browser, { width: 1360, height: 860 });
  await register(A, 'Lucía Martín', 'lucia@ejemplo.com');
  await A.evaluate(() => Whider.Router.go('friends')); await sleep(700);
  ok('A: antes de activar Personas se dice que se aceptan las normas de uso', /Al activar, aceptas las normas de uso\./.test(await A.innerText('.fr-hero')));
  await A.click('.fr-hero .link-btn'); await sleep(500);
  ok('A: …y se pueden leer ahí mismo, sin activarla', /No está permitido/.test(await A.innerText('.sheet-root .legal')) && !(await A.evaluate(() => Whider.State.social.enabled)));
  await A.click('.sheet-root button:text-is("OK")'); await sleep(500);
  await A.click('.fr-hero .btn.primary'); await sleep(1500);
  const link = await A.evaluate(() => Whider.Invite.personLink('work'));
  ok('A: enlace de invitación', /^https:\/\/whider\.com\/i\/\?c=WH-[A-Z0-9]{6}&k=/.test(link || ''), link);
  const q = link.split('?')[1];
  // Un código a medio escribir sigue ahí aunque la pantalla se ponga al día (al llegar un mensaje, una solicitud…)
  await A.evaluate(() => Whider.Router.go('friends')); await sleep(900);
  await A.click(PERSONAS.CODIGO);
  await A.keyboard.type('WH-A2', { delay: 40 });
  await A.evaluate(() => Whider.Router.refresh()); await sleep(250);
  await A.keyboard.type('B3', { delay: 40 });
  const codigo = await A.evaluate(s => { const i = document.querySelector(s); return { texto: i.value, dentro: document.activeElement === i }; }, PERSONAS.CODIGO);
  ok('A: el código a medio escribir sigue ahí al ponerse al día la pantalla', codigo.texto === 'WH-A2B3' && codigo.dentro, codigo);
  await A.fill(PERSONAS.CODIGO, '');

  // B (móvil, sin cuenta) abre el enlace: la invitación espera a que entre
  const B = await device(browser, { width: 390, height: 844 }, true, '#i=' + encodeURIComponent(q));
  ok('B: invitación guardada mientras no tiene cuenta', await B.evaluate(() => !!localStorage.getItem('whider.pendingInvite')));
  await register(B, 'Carlos Pérez', 'carlos@ejemplo.com');
  ok('B: al entrar ve quién le invita', await waitFor(B, () => { const s = document.querySelector('.invite-sheet'); return !!s && /Lucía Martín te invita/.test(s.textContent); }, null, 12000));
  if (OUT) await B.screenshot({ path: OUT + '/m-invite.png' });
  await B.click('.sheet-layer.open .sheet-foot .btn.primary'); await sleep(2500);
  const bFriend = await B.evaluate(() => Whider.State.friends().map(f => ({ name: f.name, kind: f.kind, pending: f.pending })));
  ok('B: Lucía en sus contactos (trabajo)', bFriend.length === 1 && bFriend[0].kind === 'work', bFriend);
  // A recibe la conexión sin tener que aceptar
  await A.evaluate(() => Whider.People.poll(true)); await sleep(2000);
  const aFriend = await A.evaluate(() => Whider.State.friends().map(f => ({ name: f.name, kind: f.kind, pending: f.pending })));
  ok('A: Carlos conectado solo con el enlace', aFriend.length === 1 && aFriend[0].name === 'Carlos Pérez' && !aFriend[0].pending && aFriend[0].kind === 'work', aFriend);
  await B.evaluate(() => Whider.People.poll(true)); await sleep(1800);
  ok('B: confirmación recibida', await B.evaluate(() => Whider.State.friends()[0].pending === false));
  ok('B también puede invitar (1.0: sin Premium)', /^https:\/\/whider\.com\/i\/\?c=WH-/.test(await B.evaluate(() => Whider.Invite.personLink('friend')) || ''));

  // Chat de dos
  await B.evaluate(() => Whider.Chat.openChat({ uid: Whider.State.friends()[0].uid })); await sleep(2200);
  ok('B: chat abierto', await B.evaluate(() => Whider.State.activeScreen === 'chats' && !!document.querySelector('#screen-chats .ct-input')));
  // En el móvil, Intro (la tecla «Enviar» del teclado) envía; Mayús + Intro hace un salto de línea
  await B.click('#screen-chats .ct-input');
  await B.keyboard.type('¡Hola Lucía!');
  await B.keyboard.press('Shift+Enter');
  await B.keyboard.type('¿Vemos el informe mañana?');
  ok('B: Mayús + Intro, salto de línea sin enviar', await B.evaluate(() => document.querySelector('#screen-chats .ct-input').value === '¡Hola Lucía!\n¿Vemos el informe mañana?' && !Whider.Chat.messages(Whider.State.ui.chat).length));
  await B.keyboard.press('Enter'); await sleep(2000);
  ok('B: Intro envía el mensaje (con su salto de línea)', await B.evaluate(() => { const m = Whider.Chat.messages(Whider.State.ui.chat); return m.length === 1 && m[0].text === '¡Hola Lucía!\n¿Vemos el informe mañana?' && !m[0].pending && !m[0].failed; }));
  ok('B: el campo queda vacío y listo para seguir escribiendo', await B.evaluate(() => { const t = document.querySelector('#screen-chats .ct-input'); return t.value === '' && document.activeElement === t; }));
  await A.evaluate(() => Whider.People.poll(true)); await sleep(2500);
  ok('A: aviso de chat sin leer', await A.evaluate(() => Whider.Chat.unreadCount() === 1));
  await A.evaluate(() => Whider.Router.go('chats')); await sleep(1500);
  await A.click('#screen-chats .ct-row'); await sleep(2000);
  ok('A: ve el mensaje de Carlos', await A.evaluate(() => /Vemos el informe/.test(document.querySelector('#screen-chats .ct-msgs').textContent)));
  await A.fill('#screen-chats .ct-input', 'Claro, a las 10');
  await A.keyboard.press('Enter'); await sleep(1500);
  ok('A: sin leer a cero tras abrir', await A.evaluate(() => Whider.Chat.unreadCount() === 0));
  // Reacción de A al mensaje de B y tarea compartida
  await A.evaluate(() => { const c = Whider.State.ui.chat, m = Whider.Chat.messages(c).filter(x => x.by !== Whider.Chat.me())[0]; Whider.Chat.react(c, m.id, 'like'); }); await sleep(1200);
  await A.evaluate(() => { const t = Whider.State.addTask({ text: 'Revisar el informe trimestral', date: Whider.U.addDays(Whider.U.today(), 1), time: '10:00' }); return Whider.Chat.send(Whider.State.ui.chat, { kind: 'task', text: '', ref: { text: t.text, date: t.date, time: t.time } }); }); await sleep(1500);
  if (OUT) await A.screenshot({ path: OUT + '/d-chat.png' });
  await B.evaluate(() => Whider.Chat.loadMsgs(Whider.State.ui.chat)); await sleep(1500);
  const bMsgs = await B.evaluate(() => Whider.Chat.messages(Whider.State.ui.chat).map(m => ({ t: m.text, k: m.kind, r: m.react ? Object.values(m.react) : [] })));
  ok('B: recibe respuesta, reacción y tarea', bMsgs.length === 3 && bMsgs[0].r[0] === 'like' && bMsgs[1].t === 'Claro, a las 10' && bMsgs[2].k === 'task', bMsgs);
  await B.evaluate(() => Whider.Router.refresh()); await sleep(600);
  await B.click('#screen-chats .ct-card .btn'); await sleep(600);
  ok('B: añade la tarea compartida a las suyas', await B.evaluate(() => Whider.State.tasks.some(t => t.text === 'Revisar el informe trimestral' && t.time === '10:00')));
  // Teclados de Android que no dicen qué tecla es: el salto de línea que iban a escribir también envía
  const porTeclado = await B.evaluate(async () => {
    const t = document.querySelector('#screen-chats .ct-input'), antes = Whider.Chat.messages(Whider.State.ui.chat).length;
    t.focus(); t.value = 'Perfecto, gracias'; t.dispatchEvent(new Event('input', { bubbles: true }));
    const ev = new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true });
    t.dispatchEvent(ev);
    await new Promise((r) => setTimeout(r, 1500));
    const m = Whider.Chat.messages(Whider.State.ui.chat);
    return { evitado: ev.defaultPrevented, nuevos: m.length - antes, ultimo: m[m.length - 1].text, vacio: document.querySelector('#screen-chats .ct-input').value === '' };
  });
  ok('B: la tecla «Enviar» de cualquier teclado envía', porTeclado.evitado && porTeclado.nuevos === 1 && porTeclado.ultimo === 'Perfecto, gracias' && porTeclado.vacio, porTeclado);
  if (OUT) await B.screenshot({ path: OUT + '/m-chat.png' });
  // Móvil girado con el teclado abierto (quedan unos 125 px de alto): se ve lo que se escribe, también en un mensaje largo y al responder
  await B.setViewportSize({ width: 844, height: 125 }); await sleep(500);
  const seVe = () => B.evaluate(() => { const t = document.querySelector('#screen-chats .ct-input'), c = t.getBoundingClientRect(), y = c.bottom - parseFloat(getComputedStyle(t).paddingBottom) - 4; return document.activeElement === t && y > 0 && y < innerHeight && document.elementFromPoint(c.left + 24, y) === t; });
  await B.click('#screen-chats .ct-input');
  for (let i = 0; i < 6; i++) { if (i) await B.keyboard.press('Shift+Enter'); await B.keyboard.type('Línea ' + i); }
  const largo = await seVe();
  await B.fill('#screen-chats .ct-input', '');
  await B.locator('#screen-chats .ct-bubble').last().dispatchEvent('contextmenu'); await sleep(500);
  const menu = await B.evaluate(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return { arriba: Math.round(r.top), abajo: Math.round(r.bottom), alto: innerHeight }; });
  await B.locator('.menu').getByText('Responder', { exact: true }).tap(); await sleep(500);
  await B.keyboard.type('De acuerdo');
  ok('B: con el móvil girado se ve lo que se escribe, también al responder', largo && await seVe(), { largo });
  ok('B: y el menú de un mensaje cabe en la pantalla', menu.arriba >= 0 && menu.abajo <= menu.alto, menu);
  await B.fill('#screen-chats .ct-input', ''); await B.click('#screen-chats .ct-replybar button');
  await B.locator('#screen-chats .ct-bubble').last().dispatchEvent('contextmenu'); await sleep(500);
  await B.locator('.menu').getByText('Copiar', { exact: true }).tap(); await sleep(400);
  const copiado = await B.evaluate(() => Array.from(document.querySelectorAll('.toast')).map((t) => t.innerText.trim()).pop());
  ok('B: al copiar un mensaje, la app dice «Copiado»', copiado === 'Copiado', copiado);
  // Y el código de un contacto, en un móvil más pequeño
  await B.setViewportSize({ width: 740, height: 360 });
  await PERSONAS.ir(B, 'contacts'); await sleep(900);
  if (NEXT) { await B.locator('.gn-add:visible').first().tap(); await sleep(700); }
  await B.locator(NEXT ? '.gn-sheet .code-row input' : PERSONAS.CODIGO).first().tap();
  await B.setViewportSize({ width: 740, height: 110 }); await sleep(500);
  const campo = await B.evaluate(() => { const a = document.activeElement, c = a.getBoundingClientRect(); return { es: a.matches('.pp-add input, .code-row input'), arriba: Math.round(c.top), abajo: Math.round(c.bottom), alto: innerHeight }; });
  ok('B: y el código de un contacto se ve entero al escribirlo', campo.es && campo.arriba >= 0 && campo.abajo <= campo.alto, campo);
  await B.setViewportSize({ width: 390, height: 844 }); await sleep(500);
  await B.evaluate(() => { while (Whider.Sheet.closeTop()); }); await sleep(400);
  // B edita su mensaje
  await B.evaluate(c => { const m = Whider.Chat.messages(c).filter(x => x.by === Whider.Chat.me())[0]; return Whider.Chat.edit(c, m.id, '¡Hola Lucía! ¿Vemos el informe mañana a las 10?'); }, await A.evaluate(() => Whider.State.ui.chat)); await sleep(1200);
  await A.evaluate(() => Whider.Chat.loadMsgs(Whider.State.ui.chat)); await sleep(1200);
  ok('A: ve el mensaje editado', await A.evaluate(() => Whider.Chat.messages(Whider.State.ui.chat).some(m => /a las 10\?/.test(m.text) && m.edited)));

  // «Ocultar el chat»: sale de la lista, y vuelve en cuanto hay otro mensaje (antes no volvía nunca, ni contaba como sin leer)
  const enLista = () => B.evaluate(() => [[...document.querySelectorAll('#screen-chats .ct-row')].map(x => x.innerText.replace(/\s+/g, ' ')).join('|'), Whider.Chat.unreadCount()]);
  const dm = await A.evaluate(() => Whider.State.ui.chat), manda = t => A.evaluate(([c, x]) => Whider.Chat.send(c, { text: x }), [dm, t]);
  await B.evaluate(c => Whider.Chat.openChat(c), dm); await B.waitForSelector('#screen-chats .ct-input'); await B.locator('#screen-chats .nav-btn.back').first().tap(); await sleep(600);
  // Al volver a la lista, el chat ya no está abierto: lo que llega no se da por leído
  await manda('¿Lo has visto?'); await waitFor(B, () => /¿Lo has visto\?/.test(document.querySelector('#screen-chats').innerText), null, 9000); await sleep(700); const nuevo = await enLista();
  ok('B: en la lista de chats, lo que llega al que se acaba de cerrar sale como sin leer', /¿Lo has visto\?/.test(nuevo[0]) && nuevo[1] === 1, nuevo);
  await B.locator('#screen-chats .ct-row').first().tap(); await sleep(900); await B.locator('#screen-chats .nav-btn.back').first().tap(); await sleep(600);
  const habia = await enLista();
  await B.locator('#screen-chats .ct-row').first().dispatchEvent('contextmenu'); await sleep(500);
  await B.locator('.menu').getByText('Ocultar el chat', { exact: true }).tap(); await sleep(500);
  const oculto = await enLista(), dicho = await B.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.innerText.replace(/\s+/g, ' ')).join(' | '));
  await B.locator('.toast').getByText('Deshacer', { exact: true }).tap(); await sleep(400); const deshecho = await enLista();
  await B.locator('#screen-chats .ct-row').first().dispatchEvent('contextmenu'); await sleep(500);
  await B.locator('.menu').getByText('Ocultar el chat', { exact: true }).tap(); await sleep(400);
  await manda('¿Sigues ahí?');
  await waitFor(B, () => Whider.Chat.unreadCount() === 1, null, 9000); await sleep(500); const vuelve = await enLista();
  ok('B: un chat oculto sale de la lista, se puede deshacer y vuelve con el siguiente mensaje, sin leer',
    // (Con lo nuevo, el contacto sigue en la lista, sin lo que se ha dicho)
    !!habia[0] && (NEXT ? !/¿Lo has visto\?/.test(oculto[0]) : !oculto[0]) && /Volverá (a la lista )?con el próximo mensaje/.test(dicho) && deshecho[0] === habia[0] && /¿Sigues ahí\?/.test(vuelve[0]) && vuelve[1] === 1, { habia, oculto, dicho, vuelve });
  await B.locator('#screen-chats .ct-row').first().tap(); await sleep(900); await B.locator('#screen-chats .nav-btn.back').first().tap(); await sleep(600);
  const leido = await enLista(); ok('B: y al leerlo sigue en la lista', /¿Sigues ahí\?/.test(leido[0]) && leido[1] === 0, leido);

  // Seguridad: B no puede escribir en el buzón de A con la clave de otro
  const denied = await B.evaluate(() => { const F = Whider.Auth.sdk(), db = Whider.Auth.db(); return F.setDoc(F.doc(db, 'inbox', Whider.State.friends()[0].uid), { requests: { otraPersona: { name: 'Falso' } } }, { merge: true }).then(() => 'permitido', e => e.code); });
  ok('reglas: nadie escribe en nombre de otro', denied === 'permission-denied', denied);

  // Equipo con B y su chat
  const sid = await A.evaluate(() => Whider.People.createTeam('Proyecto X', Whider.State.friends().map(f => ({ uid: f.uid, name: f.name })))); await sleep(800);
  await B.evaluate(() => Whider.People.poll(true)); await sleep(1800);
  ok('B: añadido al equipo', await B.evaluate(id => !!Whider.State.social.spaces[id] && !Whider.State.social.spaces[id].left, sid));
  await A.evaluate(id => Whider.Chat.openChat({ team: id }), sid); await sleep(2000);
  await A.evaluate(() => Whider.Chat.send(Whider.State.ui.chat, { text: 'Bienvenido al equipo' })); await sleep(1200);
  await B.evaluate(() => Whider.People.poll(true)); await sleep(2500);
  // Con el chat abierto, la ventana del ordenador se estrecha: la conversación la ocupa entera
  await A.setViewportSize({ width: 390, height: 860 }); await sleep(900);
  const estrecho = await A.evaluate(() => { const c = document.querySelector('#screen-chats .ct-conv'); return { ancho: Math.round(c.getBoundingClientRect().width), lista: !!document.querySelector('#screen-chats .ct-list'), dice: /Bienvenido al equipo/.test(c.innerText), volver: !!c.querySelector('.nav-btn.back') }; });
  await A.setViewportSize({ width: 1360, height: 860 }); await sleep(900);
  const ancho = await A.evaluate(() => { const c = document.querySelector('#screen-chats .ct-conv'); return { lista: !!document.querySelector('#screen-chats .ct-shell .ct-list'), dice: /Bienvenido al equipo/.test(c.innerText) }; });
  ok('A: al estrechar la ventana, el chat abierto la ocupa entera, y al ensancharla vuelve la lista', estrecho.ancho === 390 && !estrecho.lista && estrecho.dice && estrecho.volver && ancho.lista && ancho.dice, { estrecho, ancho });
  ok('B: mensaje del chat del equipo', await B.evaluate(id => { const c = Whider.Chat.get('tm_' + id); return !!c && c.last && c.last.text === 'Bienvenido al equipo'; }, sid));

  // Páginas del equipo: A crea, B ve y edita, A recibe el cambio
  const pid = await A.evaluate(id => { const P = Whider.Pages; const pg = P.create({ title: 'Plan del Proyecto X', team: id, blocks: [P.block('h2', 'Objetivos'), P.block('todo', 'Definir el alcance'), P.block('p', 'Notas iniciales')] }); return pg.id; }, sid);
  await A.evaluate(() => Whider.PageSync.now()); await sleep(2500);
  await B.evaluate(() => Whider.PageSync.now()); await sleep(2500);
  const bPage = await B.evaluate(id => { const m = Whider.Pages.get(id); return m ? { title: m.title, team: m.team, texts: Whider.Pages.content(id).blocks.map(b => Whider.Pages.plain(b.x || '')) } : null; }, pid);
  ok('B: recibe la página del equipo', !!bPage && bPage.title === 'Plan del Proyecto X' && bPage.texts.indexOf('Definir el alcance') >= 0, bPage);
  await B.evaluate(id => { const P = Whider.Pages, bl = P.content(id).blocks.slice(); bl.push(P.block('todo', 'Presupuesto (Carlos)')); P.setBlocks(id, bl); }, pid);
  await A.evaluate(id => { const P = Whider.Pages, bl = P.content(id).blocks.slice(); bl[2] = Object.assign({}, bl[2], { x: 'Notas iniciales y calendario' }); P.setBlocks(id, bl); }, pid);
  await B.evaluate(() => Whider.PageSync.now()); await sleep(2500);
  await A.evaluate(() => Whider.PageSync.now()); await sleep(2500);
  await B.evaluate(() => Whider.PageSync.now()); await sleep(2500);
  const both = await Promise.all([A, B].map(p => p.evaluate(id => Whider.Pages.content(id).blocks.map(b => Whider.Pages.plain(b.x || '')), pid)));
  ok('cambios a la vez de los dos se conservan', both.every(t => t.indexOf('Presupuesto (Carlos)') >= 0 && t.indexOf('Notas iniciales y calendario') >= 0), both);

  // «Persona» en una base de datos del equipo: los dos ven a quien se ha puesto (cada uno se veía a sí mismo). «me» es lo que
  // guardaban las versiones anteriores: era quien creó la fila
  const bd = await A.evaluate(id => {
    const P = Whider.Pages, m = P.newDb('Reparto', null, { team: id }), q = P.addProp(m.id, 'person', 'Quién');
    P.addRow(m.id, {}, 'Informe'); P.addRow(m.id, {}, 'Diseño'); P.addRow(m.id, { [q]: 'me' }, 'Antigua');
    Whider.Router.go('notes'); Whider.Notes.openPage(m.id);
    return { id: m.id, q, col: P.get(m.id).db.props.findIndex(p => p.id === q) };
  }, sid);
  await sleep(900);
  const pone = async (fila, quien) => {
    await A.locator('.dbv-tr:not(.head):not(.foot)', { hasText: fila }).locator('.dbv-td').nth(bd.col).click(); await sleep(350);
    const salen = await A.locator('.menu .menu-item').allInnerTexts();
    await A.locator('.menu .menu-item', { hasText: quien }).click(); await sleep(350);
    return salen.map(t => t.trim());
  };
  const salen = await pone('Informe', 'Carlos Pérez'); await pone('Diseño', 'Lucía Martín');
  ok('A: en «Persona» salen los del equipo', salen.join() === 'Lucía Martín (tú),Carlos Pérez', salen);
  await A.evaluate(() => Whider.PageSync.now()); await sleep(2500);
  await B.evaluate(() => Whider.PageSync.now());
  const quienes = (p, f) => p.evaluate(([d, x]) => {
    const P = Whider.Pages, m = P.get(d.id); if (!m) return null;
    return P.viewRows(d.id, { filter: x ? [{ p: d.q, op: 'is', v: 'me' }] : [], sort: [] }).map(r => r.title + ': ' + P.propText(r, P.getProp(d.id, d.q)));
  }, [bd, f]);
  const bien = 'Informe: Carlos Pérez,Diseño: Lucía Martín,Antigua: Lucía Martín';
  await waitFor(B, d => Whider.Pages.rows(d.id).length === 3, bd, 15000); await sleep(800);
  const leen = [await quienes(A), await quienes(B)];
  ok('los dos ven a la misma persona en cada fila', leen.every(l => (l || []).join() === bien), leen);
  const mios = [await quienes(A, true), await quienes(B, true)];
  ok('y el filtro «es yo» da a cada uno las suyas', mios[0].join() === 'Diseño: Lucía Martín,Antigua: Lucía Martín' && mios[1].join() === 'Informe: Carlos Pérez', mios);
  await B.evaluate(d => { Whider.Router.go('notes'); Whider.Notes.openPage(d.id); }, bd); await sleep(1200);
  const enB = await B.evaluate(() => [...document.querySelectorAll('.dbv-tr:not(.head) .dbv-person > span:last-child')].map(e => e.innerText.trim()));
  ok('B: y así salen en la tabla', enB.join() === 'Carlos Pérez,Lucía Martín,Lucía Martín', enB);
  await A.evaluate(() => Whider.Router.go('friends')); await B.evaluate(() => Whider.Router.go('friends')); await sleep(600);

  // Enlace del equipo: un equipo nuevo de A sin miembros; B entra con el enlace
  const sid2 = await A.evaluate(() => Whider.People.createTeam('Marketing', [])); await sleep(800);
  const tlink = await A.evaluate(id => Whider.People.teamLink(id), sid2);
  ok('A: enlace del equipo', /\/i\/\?s=/.test(tlink || ''), tlink);
  await B.evaluate(l => Whider.Invite.open(l), tlink); await sleep(800);
  ok('B: invitación al equipo', await B.evaluate(() => /Marketing/.test((document.querySelector('.invite-sheet') || {}).textContent || '')));
  await B.click('.sheet-layer.open .sheet-foot .btn.primary'); await sleep(2500);
  ok('B: dentro del equipo con el enlace', await B.evaluate(id => !!Whider.State.social.spaces[id] && Object.keys((Whider.People.team(id) || {}).members || {}).length === 2, sid2));
  const badKey = await B.evaluate(id => { const F = Whider.Auth.sdk(), db = Whider.Auth.db(); return F.updateDoc(F.doc(db, 'spaces', id), { ['members.intruso']: 'x' }).then(() => 'permitido', e => e.code); }, sid2);
  ok('reglas: no se puede meter a otros en un equipo', badKey === 'permission-denied', badKey);
  // Con el enlace puede entrar quien no es contacto tuyo: sale con su inicial (salía un «?») y, tocando su nombre, se le puede denunciar o bloquear
  await A.evaluate(id => Whider.People.addToTeam(id, [{ uid: 'otracuenta', name: 'Carla' }]), sid2); await sleep(800);
  await B.evaluate(() => { document.querySelectorAll('.toast').forEach(t => t.remove()); Whider.Router.go('friends'); }); await sleep(600);
  const iniciales = s => B.evaluate(x => [...document.querySelectorAll(x)].map(e => e.innerText.trim()).sort().join(''), s);
  if (!NEXT) await B.click('.pp-tabs button:has-text("Equipos")');
  await waitFor(B, id => 'otracuenta' in ((Whider.People.team(id) || {}).members || {}), sid2, 8000); await sleep(400);
  const enTarjeta = await iniciales('.pp-team:has(strong:first-child) .pp-team-avs .av');
  await PERSONAS.equipo(B, 'Marketing'); await sleep(900);
  ok('B: en un equipo, quien no es contacto suyo sale con su inicial', await iniciales('.space-sheet .pp-member .av') === 'CCL' && !enTarjeta.includes('?'), { ventana: await iniciales('.space-sheet .pp-member .av'), tarjetas: enTarjeta });
  await B.click('.space-sheet button.pp-member:has-text("Lucía Martín")'); await sleep(400);
  const opciones = await B.evaluate(() => [...document.querySelectorAll('.menu .menu-item')].map(x => x.textContent.trim()).join());
  await B.click('.menu >> text=Denunciar…'); await B.click('text=Otro motivo'); await sleep(1200);
  const denuncia = (await todo('')).filter(d => d.p.startsWith('reports/') && d.t.includes('equipo ' + sid2));
  ok('B: en un equipo, tocar a alguien deja denunciarle o bloquearle (y a uno mismo, no)', opciones === 'Denunciar…,Bloquear' && denuncia.length === 1 && !(await B.$('.space-sheet button.pp-member:has-text("Tú")')), { opciones, denuncias: denuncia.length });
  await B.evaluate(() => { let n = 0; while (Whider.Sheet.isOpen() && n++ < 5) Whider.Sheet.closeTop(); }); await sleep(600);
  if (OUT) { await A.evaluate(() => Whider.Router.go('friends')); await sleep(1200); await A.screenshot({ path: OUT + '/d-people.png' }); }

  // A dos equipos seguidos, sin que B abra la app entre medias: le llegan los dos
  const miembros = async id => Object.values(((await doc('spaces/' + id)) || { members: { mapValue: { fields: {} } } }).members.mapValue.fields).map(v => v.stringValue).sort().join(', ');
  const red = async si => { if (!si) B.sinRed = true; await B.context().setOffline(!si); if (si) { await sleep(1500); B.sinRed = false; } };
  await red(false);
  const dos = await A.evaluate(async () => { const f = Whider.State.friends().map(x => ({ uid: x.uid, name: 'Carlos' })), P = Whider.People; return [await P.createTeam('Casa', f), await P.createTeam('Viaje', f)]; });
  await red(true);
  ok('B: añadido a dos equipos seguidos, le llegan los dos', await waitFor(B, ids => ids.every(id => Whider.People.teams().some(t => t.id === id)), dos, 20000), await B.evaluate(() => Whider.People.teams().map(t => t.name)));
  // Salir de un equipo, desde su ventana. Sin conexión no se puede, y la app lo dice (los demás te seguirían viendo dentro)
  const sal = async (p, nombre) => {
    await p.evaluate(() => { document.querySelectorAll('.toast').forEach(t => t.remove()); Whider.Router.go('friends'); }); await sleep(600);
    if (!await p.$('.space-sheet')) { await PERSONAS.equipo(p, nombre); await sleep(900); }
    await p.click('.space-sheet .btn:has-text("Salir del equipo")'); await sleep(500);
    await p.click('.alert-layer .btn.danger-fill'); await sleep(1500);
  };
  const dentro = (p, id) => p.evaluate(x => Whider.People.teams().some(t => t.id === x), id);
  await red(false); await sal(B, 'Viaje');
  const aviso = await B.evaluate(() => (document.querySelector('.toast.danger') || {}).textContent || '');
  ok('B: salir sin conexión no se puede, y lo dice', /No se pudo salir del equipo/.test(aviso) && await dentro(B, dos[1]), aviso);
  await red(true);
  await sal(B, 'Viaje');
  ok('B: con conexión, sale, y en la nube también', !(await dentro(B, dos[1])) && !/Carlos/.test(await miembros(dos[1])), await miembros(dos[1]));
  await sal(A, 'Casa');
  ok('A: quien lo creó también puede salir, y los demás dejan de verlo', !(await dentro(A, dos[0])) && (await miembros(dos[0])) === 'Carlos', await miembros(dos[0]));

  ok('sin errores (A)', A.errs.length === 0, A.errs.slice(0, 5));
  ok('sin errores (B)', B.errs.length === 0, B.errs.slice(0, 5));
  await browser.close();
  console.log(results.join('\n')); console.log(failed ? '\n' + failed + ' FALLOS' : '\nTODO OK');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log(results.join('\n')); console.error(String(e).split('\n')[0]); process.exit(2); });
