// Eliminar la cuenta: en la nube no queda nada suyo (ni al fallar algo se queda sin cuenta), y los demás dispositivos se enteran
const { chromium } = require('playwright');
const { APP } = require('./_util');
const { simular, entrar } = require('./_cuentas');
const { EMU, FS, PROJECT, RUTA, sleep, vacia, borra, deQuien, cuentaViva, hasta, sinCuota, comoGoogle } = require('./_nube');
const cfg = { firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' }, googleWebClientId: 'x', requireAccount: true, emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 } };
let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const doc = async path => (await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } })).status;
const list = async path => { const r = await (await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } })).json(); return (r.documents || []).length; };
async function register(p, name, email) {
  await entrar(p, email, name); await sleep(2500);
  await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); }); await sleep(600);
}
/** Lo que ha ido diciendo la app en sus avisos */
const dice = (p) => p.evaluate(() => window.__dice.join(' | '));
/** Pide eliminar la cuenta (con ese fallo de la nube, si se da) y espera a que la app diga cómo ha ido */
async function elimina(p, fallo) {
  if (fallo) await p.route(RUTA, fallo);
  await p.evaluate(() => { window.__dice = []; Whider.App.deleteAccount(); });
  await hasta(() => p.evaluate(() => window.__dice.some((t) => /No se ha podido eliminar|se han eliminado/.test(t))), 25000);
  return dice(p);
}
/** ¿No queda nada de la cuenta en este dispositivo? */
const vacio = (p) => p.evaluate(() => !Whider.Auth.user && Whider.State.tasks.length === 0 && Whider.Pages.count() === 0 && !/Ana Ruiz|Mi plan|Comprar pan/.test(JSON.stringify(Object.assign({}, localStorage))));
(async () => {
  await vacia();
  const browser = await chromium.launch();
  const abre = async (ctx) => {
    const p = await ctx.newPage(); p.setDefaultTimeout(8000);
    p.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
    await p.goto(APP); await sleep(2200);
    return p;
  };
  const mk = async () => {
    const ctx = await browser.newContext();
    await ctx.addInitScript(c => { window.WHIDER_CONFIG = c; }, cfg);
    await ctx.addInitScript(simular);
    await ctx.addInitScript(() => {
      window.__dice = [];
      new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1 && n.classList.contains('toast')) window.__dice.push(n.textContent); }))).observe(document, { childList: true, subtree: true });
    });
    await comoGoogle(ctx);
    return abre(ctx);
  };
  const [A, B] = await Promise.all([mk(), mk()]);
  await Promise.all([register(A, 'Ana Ruiz', 'ana@ejemplo.com'), register(B, 'Bea Gil', 'bea@ejemplo.com')]);
  const uid = await A.evaluate(() => Whider.Auth.user.uid), beaUid = await B.evaluate(() => Whider.Auth.user.uid);
  await B.evaluate(() => { Whider.State.addTask({ text: 'Tarea de Bea' }); return Whider.People.enable(); });
  await A.evaluate(() => { const P = Whider.Pages; P.create({ title: 'Mi plan', blocks: [P.block('p', 'Hola')] }); P.fromTemplate('meeting', {}); });
  await A.evaluate(() => Whider.People.enable()); await sleep(1200);
  const sid = await A.evaluate(() => Whider.People.createTeam('Solo yo', [])); await sleep(800);
  await A.evaluate(id => { const P = Whider.Pages; P.create({ title: 'Del equipo', team: id, blocks: [P.block('p', 'x')] }); }, sid);
  // Y todo lo demás que se guarda en la nube: un equipo con otra persona, una tarea archivada, un archivo y un bloqueo
  const deDos = await A.evaluate(u => Whider.People.createTeam('Con Bea', [{ uid: u, name: 'Bea' }]), beaUid);
  await A.evaluate(async () => {
    const S = Whider.State, P = Whider.Pages, vieja = S.addTask({ text: 'De hace dos años' });
    S.addTask({ text: 'Comprar pan' });
    Object.assign(S.find(vieja.id), { done: true, doneAt: Date.now() - 700 * 86400000 }); S.save();
    await Whider.Sync.archiveRemote(S.archiveDone(Date.now() - 400 * 86400000));
    const f = await Whider.Files.add(new File(['hola'], 'nota.txt', { type: 'text/plain' }), {});
    P.create({ title: 'Con un archivo', blocks: [Object.assign(P.block('file', ''), { f: f.f, n: 'nota.txt', s: 4, m: 'text/plain' })] });
    await Whider.People.block('una-cuenta-cualquiera', 'Alguien');
  });
  await A.evaluate(() => Whider.PageSync.now()); await sleep(2500);
  const code = await A.evaluate(() => Whider.State.social.code);
  ok(await list(`users/${uid}/pages`) >= 2, 'antes: páginas en la nube (' + await list(`users/${uid}/pages`) + ')');
  ok(await doc(`users/${uid}/state/pages`) === 200, 'antes: índice del Cuaderno en la nube');
  ok(await doc(`profiles/${uid}`) === 200, 'antes: perfil público');
  ok(await doc(`codes/${code}`) === 200, 'antes: código de contacto');
  ok(await doc(`spaces/${sid}`) === 200 && await list(`spaces/${sid}/pages`) >= 1, 'antes: equipo con su página');
  // Una conexión con Claude, apuntada como lo hace el servidor al conectar (servidor/conexion.js)
  await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/conexiones/claude`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { clientes: { mapValue: { fields: { c0123456789abcdef: { mapValue: { fields: { nombre: { stringValue: 'Claude' }, tipo: { stringValue: 'claude' }, desde: { integerValue: String(Date.now()) } } } } } } } } }) });
  ok(await doc(`users/${uid}/conexiones/claude`) === 200, 'antes: conexión con Claude apuntada');
  const hay = () => deQuien(uid), antes = await hay();
  ok(['archive/', 'files/', '/parts/0', 'blocks/{yo}_', 'spaces/' + deDos].every(x => antes.some(p => p.includes(x))), 'antes: también tarea archivada, archivo, bloqueo y equipo con otra persona (' + antes.length + ' documentos)');

  // Inicio de sesión antiguo: no se borra nada y se pide entrar otra vez
  // (el token dice que se entró hace una hora; el reloj del dispositivo no cuenta)
  const early = await A.evaluate(() => { const u = Whider.Auth.user; u.getIdTokenResult = () => Promise.resolve({ authTime: new Date(Date.now() - 3600000).toUTCString(), issuedAtTime: new Date().toUTCString() }); return Whider.Auth.deleteAccount().then(() => 'permitido', e => { delete u.getIdTokenResult; return e.code; }); });
  // Reloj del dispositivo adelantado una hora: se puede borrar igual (cuentan las horas del servidor)
  const skew = await A.evaluate(() => { const real = Date.now; const t0 = real(); Date.now = () => t0 + 3600000; return Whider.Auth.user.getIdTokenResult(true).then(t => { Date.now = real; return Date.parse(t.issuedAtTime) - Date.parse(t.authTime) < 4 * 60000; }); });
  ok(skew === true, 'reloj del dispositivo desajustado: no impide borrar (' + skew + ')');
  ok(early === 'auth/requires-recent-login', 'sesión antigua: pide volver a entrar (' + early + ')');
  const igual = async () => JSON.stringify(await hay()) === JSON.stringify(antes);
  ok(await igual(), 'sesión antigua: no se ha borrado nada');

  // Si la nube falla, la cuenta no se elimina: sin ella, nadie podría borrar ya lo que quedara
  const sigue = async (que) => ok(await cuentaViva(uid) && await A.evaluate(() => !!Whider.Auth.user && Whider.State.tasks.length === 1 && !Whider.Auth.quiet), que + ': la cuenta y los datos siguen ahí');
  const mudo = await elimina(A, r => r.abort('connectionfailed'));
  ok(/la nube no responde/.test(mudo), 'nube sin respuesta: lo dice (' + mudo + ')');
  await sigue('nube sin respuesta'); ok(await igual(), 'nube sin respuesta: no se ha borrado nada');
  await A.unroute(RUTA);
  const lleno = await elimina(A, sinCuota);
  ok(/límite de uso de hoy/.test(lleno), 'límite del día agotado: lo dice (' + lleno + ')');
  await sigue('límite del día'); ok(await igual(), 'límite del día: no se ha borrado nada');
  await A.unroute(RUTA);
  // Se corta a mitad: lo que ya se había borrado vuelve a subirse
  const borrado = (q) => /commit/.test(q.url()) && /"delete"/.test(q.postData() || '');
  const trasTres = (que) => { let n = 0; return r => (borrado(r.request()) && ++n > 3 ? que(r) : r.continue()); };
  const cortado = await elimina(A, trasTres(r => r.abort('connectionfailed')));
  ok(/la nube no responde/.test(cortado) && (await hay()).length < antes.length, 'cortado a mitad: lo dice, con parte ya borrada (' + (await hay()).length + ' de ' + antes.length + ')');
  await sigue('cortado a mitad'); await A.unroute(RUTA);
  ok(await hasta(igual, 25000), 'cortado a mitad: al volver la conexión, en la nube vuelve a estar todo');
  // Se cierra la app a mitad (la nube se queda sin contestar): al abrirla otra vez, también
  await A.route(RUTA, trasTres(() => { /* sin contestar */ }));
  await A.evaluate(() => { Whider.App.deleteAccount(); }); await sleep(2500);
  ok((await hay()).length < antes.length && /sus datos…/.test(await dice(A)), 'mientras se elimina, lo dice (' + await dice(A) + ')');
  await A.unroute(RUTA); await A.reload(); await sleep(2200);
  ok(await hasta(igual, 25000), 'app cerrada a mitad: al volver a abrirla, en la nube vuelve a estar todo');

  // Con la misma cuenta en otros dos dispositivos: uno con la app abierta y otro con la app cerrada
  const [A2, A3] = await Promise.all([mk(), mk()]);
  await Promise.all([A2, A3].map(p => register(p, 'Ana Ruiz', 'ana@ejemplo.com')));
  const llego = await Promise.all([A2, A3].map(p => hasta(() => p.evaluate(() => Whider.State.tasks.length === 1 && Whider.Pages.count() >= 3 && Whider.State.meta.synced === Whider.Auth.user.uid), 15000)));
  ok(llego.every(Boolean), 'los otros dos dispositivos tienen sus datos');
  const ctx3 = A3.context(); await A3.close();

  const bien = await elimina(A);
  ok(/Tu cuenta y sus datos se han eliminado/.test(bien) && !(await cuentaViva(uid)), 'eliminada (' + bien + ')');
  ok(await list(`users/${uid}/pages`) === 0, 'después: sin páginas en la nube');
  ok(await doc(`users/${uid}/state/pages`) === 404, 'después: sin índice del Cuaderno');
  ok(await doc(`users/${uid}/state/app`) === 404, 'después: sin datos de la app');
  ok(await doc(`users/${uid}/conexiones/claude`) === 404, 'después: sin conexiones con Claude');
  ok(await doc(`profiles/${uid}`) === 404, 'después: sin perfil público');
  ok(await doc(`codes/${code}`) === 404, 'después: sin código de contacto');
  ok(await doc(`spaces/${sid}`) === 404 && await list(`spaces/${sid}/pages`) === 0, 'después: el equipo (solo suyo) y su página, borrados');
  const local = await A.evaluate(() => ({ pages: Whider.Pages.count(), chats: Whider.Chat.list().length, user: !!Whider.Auth.user }));
  ok(local.pages === 0 && local.chats === 0 && !local.user, 'después: nada en el dispositivo ' + JSON.stringify(local));

  ok(await hasta(() => vacio(A2), 15000) && /desde otro dispositivo/.test(await dice(A2)), 'el dispositivo con la app abierta se vacía solo y lo dice (' + await dice(A2) + ')');
  const otra = await abre(ctx3);
  ok(await hasta(() => vacio(otra), 15000) && /desde otro dispositivo/.test(await dice(otra)), 'el que tenía la app cerrada, al abrirla (' + await dice(otra) + ')');
  await sleep(3000);
  const queda = await hay(), dosF = (await (await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/spaces/${deDos}`, { headers: { Authorization: 'Bearer owner' } })).json()).fields;
  ok(JSON.stringify(queda) === JSON.stringify(['spaces/' + deDos]) && Object.keys(dosF.members.mapValue.fields).join() === beaUid, 'ninguno vuelve a subir nada: solo queda el equipo con otra persona, y ya no es miembro ' + JSON.stringify(queda));

  // Los datos han desaparecido de la nube, pero la cuenta sigue: no se borra nada aquí y, pasado el tiempo de espera, vuelven a subirse
  await B.evaluate(() => { window.__dice = []; Whider.Sync.goneWait = 3000; });
  const suyo = `users/${beaUid}/state/`, vuelve = n => hasta(async () => (await doc(suyo + 'app')) === 200 && await B.evaluate(n => !Whider.Auth.quiet && Whider.State.tasks.length === n, n), 20000);
  await Promise.all([borra(suyo + 'app'), borra(suyo + 'notes')]); await sleep(1800);
  ok(await doc(suyo + 'app') === 404 && await B.evaluate(() => Whider.State.tasks.length === 1), 'datos borrados a mano: no se vuelven a subir sin saber por qué, y aquí siguen');
  ok(await vuelve(1), 'datos borrados a mano: como la cuenta existe, vuelven a la nube');
  // Si solo faltan las tareas, se sabe al ir a guardar algo
  await borra(suyo + 'app'); await B.evaluate(() => Whider.State.addTask({ text: 'Otra cosa' })); await sleep(1800);
  ok(await doc(suyo + 'app') === 404 && await B.evaluate(() => Whider.Auth.quiet && Whider.State.tasks.length === 2), 'sin el documento de las tareas: al guardar algo, tampoco se crea otra vez sin saber por qué');
  ok(await vuelve(2), 'y como la cuenta existe, vuelven con lo nuevo');

  // Chats de una cuenta no se ven con otra en el mismo dispositivo
  const C = await mk();
  await register(C, 'Carla Sol', 'carla@ejemplo.com');
  const link = await B.evaluate(() => Whider.Invite.personLink('work'));
  await C.evaluate(l => Whider.Invite.open(l), link); await sleep(900);
  await C.click('.sheet-layer.open .sheet-foot .btn.primary'); await sleep(2500);
  await B.evaluate(() => Whider.People.poll(true)); await sleep(1500);
  await B.evaluate(() => Whider.Chat.openChat({ uid: Whider.State.friends()[0].uid })); await sleep(1500);
  await B.evaluate(() => Whider.Chat.send(Whider.State.ui.chat, { text: 'Hola Carla' })); await sleep(1200);
  ok(await B.evaluate(() => Whider.Chat.list().length) === 1, 'Bea tiene su chat');
  await B.evaluate(() => Whider.App.logout()); await sleep(1500);
  ok(await B.evaluate(() => Whider.Chat.list().length) === 0, 'sin sesión: no se ven los chats de Bea');
  // Otra cuenta en el mismo navegador
  await B.evaluate(() => Whider.AuthScreen.open({ mode: 'register' })); await sleep(600);
  await register(B, 'Dani Paz', 'dani@ejemplo.com');
  const seen = await B.evaluate(() => ({ list: Whider.Chat.list().length, cache: (localStorage.getItem('whider.chats.v1') || '').indexOf('Hola Carla') >= 0 }));
  ok(seen.list === 0 && !seen.cache, 'otra cuenta: no ve ni guarda los chats de Bea ' + JSON.stringify(seen));
  await browser.close();
  console.log(fails ? fails + ' FALLOS' : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
