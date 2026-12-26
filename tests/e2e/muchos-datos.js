// Quien guarda mucho en WHIDER: un Cuaderno con más páginas de las que Firestore admite en el mapa de un documento, un historial enorme,
// un equipo con muchas páginas y meses de tareas completadas. Con los límites de Google a escala (2.000 entradas de índice por documento
// en vez de 40.000, y 60 KB en vez de 1 MB): todo se sigue sincronizando solo, llega entero a un dispositivo nuevo y nadie reescribe sin fin
const { chromium } = require('playwright');
const { simular, entrar } = require('./_cuentas');
const { EMU, PROJECT, RUTA, sleep, vacia, lee, pon, todo, hasta, topeIndices, comoGoogle } = require('./_nube');
const APP = 'http://127.0.0.1:8642/app';
const cfg = { firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' }, googleWebClientId: 'x', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 } };
let fails = 0;
const ok = (n, c, e) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (e !== undefined ? '  → ' + JSON.stringify(e).slice(0, 500) : '')); };
const TOPE = 2000;

(async () => {
  await vacia();
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errs = [];
  /** Un dispositivo nuevo con esa cuenta. `pequeno`: con 1 MB a escala, 60 KB */
  const mk = async (correo, visto, pequeno) => {
    const ctx = await b.newContext({ locale: 'es-ES', viewport: { width: 1280, height: 860 } });
    await ctx.addInitScript(([c, pequeno]) => {
      window.WHIDER_CONFIG = c; localStorage.setItem('whider.seenVersion', '999.0.0'); localStorage.setItem('whider.installHint', 'x');
      let sync = null;
      Object.defineProperty(window.Whider = window.Whider || {}, 'Sync', { configurable: true, get: () => sync, set: v => { sync = v; v.ENTRIES = 1500; if (pequeno) { v.SIZE_MAX = 60000; v.SIZE_WARN = 42000; } } });
    }, [cfg, !!pequeno]);
    await ctx.addInitScript(simular); await comoGoogle(ctx); await topeIndices(ctx, TOPE, visto);
    const p = await ctx.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => errs.push(e.message));
    await p.goto(APP); await p.waitForFunction(() => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen()); await sleep(600);
    await entrar(p, correo, 'Ana'); await p.waitForFunction(() => Whider.Auth.user && Whider.Sync.status !== 'connecting'); await sleep(1500);
    await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); });
    return p;
  };
  const uid = p => p.evaluate(() => Whider.Auth.user.uid);
  const alDia = (p, ms) => hasta(() => p.evaluate(() => { const s = Whider.PageSync.status(); return Whider.Sync.status === 'synced' && !s.pending && !s.busy && !s.err; }), ms || 30000);
  /** Lo que cuenta de cada página (sin el equipo, que en la nube no va) */
  const paginas = p => p.evaluate(() => JSON.stringify(Whider.Pages.all().map(m => [m.id, m.title, m.icon, m.parent, m.kind, m.fav, m.props, m.db ? m.db.props.map(x => x.name) : null, m.snip]).sort((x, y) => x[0] < y[0] ? -1 : 1)));
  const cuantas = p => p.evaluate(() => Whider.Pages.all().length);
  const titulo = (p, t) => p.evaluate(t => Whider.Pages.all().filter(m => m.title === t).length, t);
  const cambia = (p, id, t) => p.evaluate(([id, t]) => { Whider.Pages.update(id, { title: t }); }, [id, t]);

  /* ---------- 1. Un Cuaderno con muchas páginas y una base de datos ---------- */
  const cuaderno = async () => {
    const v = {}, w = {}, A = await mk('uno@example.com', v), id = await uid(A), ruta = `users/${id}/state/pages`;
    await A.evaluate(() => {
      const P = Whider.Pages, caja = P.create({ title: 'Caja', icon: 'book' });
      for (let i = 0; i < 60; i++) { const m = P.create({ title: 'Página ' + i, icon: i % 3 ? null : 'star', parent: i % 4 ? null : caja.id, blocks: [P.block('p', 'Texto de la página ' + i)] }); if (i % 10 === 0) P.update(m.id, { fav: true }); }
      const db = P.create({ kind: 'db', title: 'Gastos', db: { props: [{ id: 'title', type: 'title' }, { id: 'p_tipo', type: 'select', name: 'Tipo', opts: [{ id: 'o_casa', name: 'Casa' }] }] } });
      for (let i = 0; i < 12; i++) P.addRow(db.id, { p_tipo: 'o_casa' }, 'Gasto ' + i);
    });
    ok('muchas páginas: suben todas, sin errores', await alDia(A, 40000), await A.evaluate(() => Whider.PageSync.status()));
    const nube = await lee(ruta);
    ok('ningún documento pasa del límite de Firestore', !v.no.length && v.max[ruta] <= TOPE, [v.no.slice(0, 3), v.max[ruta]]);
    ok('las que no caben en el mapa van aparte', !!nube && Object.keys(nube.items || {}).length < 74 && JSON.parse(nube.pack || '[]').length > 0, nube && [Object.keys(nube.items || {}).length, JSON.parse(nube.pack || '[]').length]);
    const B = await mk('uno@example.com', w);
    const igual = await hasta(async () => (await cuantas(B)) === 74 && (await paginas(A)) === (await paginas(B)), 25000);
    ok('un dispositivo nuevo las recibe todas, tal y como son (74)', igual, await cuantas(B));
    // Cambios en los dos sentidos, en una página de las que van aparte
    const aparte = JSON.parse((nube && nube.pack) || '[]').filter(m => /^Página/.test(m.title)).map(m => m.id);
    await cambia(B, aparte[0] || 'x', 'Cambiada en el otro');
    ok('lo que cambia en uno llega al otro', await hasta(() => titulo(A, 'Cambiada en el otro'), 12000));
    await A.evaluate(id => { Whider.Pages.remove(id); Whider.Pages.destroy(id); }, aparte[1] || 'x');
    ok('y lo que se borra también', await hasta(async () => (await cuantas(B)) === 73, 12000), await cuantas(B));
    await sleep(3000); const n0 = [v.veces[ruta], w.veces[ruta]].join(); await sleep(7000);
    ok('sin tocar nada, ninguno escribe', [v.veces[ruta], w.veces[ruta]].join() === n0, [n0, v.veces[ruta], w.veces[ruta]]);
    // Una versión anterior a la 2.3.5, que no entiende `pack`, guarda algo: escribe entero el mapa que ve, y nada más
    const x = await lee(ruta), suyas = await A.evaluate(items => { const o = {}; Object.keys(items).forEach(k => { const m = Whider.Pages.cleanMeta(items[k]); delete m.team; o[k] = m; }); return o; }, (x && x.items) || {});
    const una = Object.keys(suyas).find(k => /^Página/.test(suyas[k].title)); suyas[una].title = 'Cambiada en la anterior'; suyas[una].at = Date.now();
    const antes = (v.veces[ruta] || 0) + (w.veces[ruta] || 0);
    await pon(ruta, { v: 1, items: suyas, del: (x && x.del) || {}, updatedAt: Date.now() });
    ok('lo que guarda una versión anterior llega', await hasta(async () => (await titulo(A, 'Cambiada en la anterior')) && (await titulo(B, 'Cambiada en la anterior')), 12000));
    ok('y las páginas que ella no ve siguen en todas partes', await hasta(async () => { const d = await lee(ruta); return d && d.pack && Object.keys(d.items).length + JSON.parse(d.pack).length === 73; }, 12000) && (await cuantas(A)) === 73 && (await cuantas(B)) === 73, [await cuantas(A), await cuantas(B)]);
    await sleep(6000); const n = (v.veces[ruta] || 0) + (w.veces[ruta] || 0) - antes;
    ok('con dos escrituras como mucho', n <= 2, n);
    ok('ningún rechazo en todo el rato', !v.no.length && !w.no.length, v.no.concat(w.no).slice(0, 3));
  };

  /* ---------- 2. Un historial enorme en el documento de las tareas ---------- */
  const historial = async () => {
    const v = {}, w = {}, A = await mk('dos@example.com', v), ruta = `users/${await uid(A)}/state/app`;
    await A.evaluate(() => { const s = Whider.State.snapshot(); s.doneLog = {}; for (let i = 1; i <= 1100; i++) s.doneLog[Whider.U.addDays(Whider.U.today(), -i)] = 1 + i % 7; Whider.State.applySnapshot(s, 'import'); Whider.State.addTask({ text: 'La de hoy' }); });
    ok('historial enorme: se guarda', await alDia(A) && !v.no.length && v.max[ruta] <= TOPE, [v.no.slice(0, 2), v.max[ruta]]);
    const B = await mk('dos@example.com', w), cuenta = p => p.evaluate(() => [Object.keys(Whider.State.doneByDay()).length, Whider.State.tasks.map(t => t.text).sort().join()]);
    ok('y llega entero a otro dispositivo', await hasta(async () => (await cuenta(B)).join() === '1100,La de hoy', 12000), await cuenta(B));
    await B.evaluate(() => Whider.State.addTask({ text: 'Desde el otro' }));
    ok('los cambios van en los dos sentidos', await hasta(async () => (await cuenta(A)).join() === '1100,Desde el otro,La de hoy', 12000), await cuenta(A));
    // Una copia con tareas archivadas, recuperada en una cuenta que nunca ha archivado nada
    await A.evaluate(() => { const d = JSON.parse(JSON.stringify(Whider.Backup.data())), hace = 200 * 864e5; d.tasks = []; d.archive = Array.from({ length: 30 }, (_, i) => ({ id: 'copia_' + i, text: 'De la copia ' + i, done: true, doneAt: Date.now() - hace - i * 1000, createdAt: Date.now() - hace - 9e6, updatedAt: Date.now() - hace })); d.sync = { archivedBefore: Date.now() - hace / 2 }; Whider.Backup.restore(d); });
    ok('lo archivado de una copia recuperada llega al otro dispositivo', await hasta(() => B.evaluate(() => Whider.State.archived().filter(t => /^De la copia/.test(t.text)).length === 30), 15000), await B.evaluate(() => Whider.State.archived().length));
  };

  /* ---------- 3. Un equipo con muchas páginas ---------- */
  const equipo = async () => {
    const v = {}, w = {}, A = await mk('tres@example.com', v), B = await mk('cuatro@example.com', w);
    const [sid, enlace] = await A.evaluate(async () => { const id = await Whider.People.createTeam('Casa', []); return [id, Whider.People.teamLink(id)]; });
    await B.evaluate(l => { const i = Whider.Invite.parse(l); return Whider.People.joinTeam(i.sid, i.key, i.name).then(() => null); }, enlace);
    await A.evaluate(sid => { const P = Whider.Pages; for (let i = 0; i < 50; i++) P.create({ title: 'Del equipo ' + i, team: sid, blocks: [P.block('p', 'Texto ' + i)] }); }, sid);
    ok('equipo: suben sus 50 páginas', await alDia(A) && !v.no.length && v.max['spaces/' + sid] <= TOPE, [v.no.slice(0, 2), v.max['spaces/' + sid]]);
    ok('y la otra persona las ve todas', await hasta(async () => (await cuantas(B)) === 50, 25000), await cuantas(B));
    const s = await lee('spaces/' + sid), aparte = JSON.parse((s && s.pack) || '[]');
    ok('el resto del equipo sigue en su sitio', !!s && s.name === 'Casa' && Object.keys(s.members).length === 2 && aparte.length > 0, s && [s.name, Object.keys(s.members || {}).length, aparte.length]);
    await cambia(B, aparte[0] ? aparte[0].id : 'x', 'Cambiada por la otra persona');
    ok('lo que cambia llega a quien creó el equipo', await hasta(() => titulo(A, 'Cambiada por la otra persona'), 12000));
    ok('sin rechazos', !v.no.length && !w.no.length, v.no.concat(w.no).slice(0, 2));
  };

  /* ---------- 4. Meses de tareas completadas: lo más antiguo se archiva solo ---------- */
  const archivo = async () => {
    const correo = 'cinco@example.com', A = await mk(correo, {}, true), id = await uid(A), ruta = `users/${id}/`;
    /** Las que quedan en la lista, las archivadas y todas juntas (sin repetir) */
    const van = p => p.evaluate(() => { const S = Whider.State, l = S.tasks.filter(t => /^Hecha/.test(t.text)).map(t => t.id), a = S.archived().map(t => t.id); return { lista: l.length, archivo: a.length, total: new Set(l.concat(a)).size, estado: Whider.Sync.status }; });
    const total = async (p, n, ms) => hasta(async () => { const x = await van(p); return x.total === n && x.lista + x.archivo === n && x.estado === 'synced'; }, ms || 25000);
    await A.evaluate(() => { Whider.State.addTask({ text: 'Pendiente' }); }); await alDia(A);
    const C = await mk(correo, {}, true); // estará sin conexión mientras se archiva
    const crea = (p, de, a) => p.evaluate(([de, a]) => { const S = Whider.State, U = Whider.U; S.batch(() => { for (let i = de; i < a; i++) { const at = Date.now() - (110 - (i % 110)) * 864e5 - i * 1000, t = S.addTask({ text: 'Hecha ' + i, date: U.ymd(new Date(at)) }); S.setDone(t.id, true); Object.assign(S.find(t.id), { doneAt: at, doneOn: U.ymd(new Date(at)), createdAt: at - 60000 }); } }); }, [de, a]);
    await crea(A, 0, 120);
    ok('con pocas, todas en la lista', await total(A, 120) && (await van(A)).archivo === 0, await van(A));
    ok('también en el otro dispositivo', await total(C, 120), await van(C));
    await C.context().setOffline(true);
    await crea(A, 120, 440);
    ok('cuando ya no caben, se archivan solas las más antiguas y se sigue sincronizando', await total(A, 440, 40000) && (await van(A)).archivo > 0, await van(A));
    const enNube = async () => (await todo('users/' + id)).filter(d => d.p.startsWith(ruta + 'archive/')).length, ap = await lee(ruta + 'state/app');
    ok('la copia vuelve a caber', JSON.stringify(ap).length < 60000 && (await enNube()) > 0, [JSON.stringify(ap).length, await enNube()]);
    const B = await mk(correo, {}, true);
    ok('un dispositivo nuevo lo recibe todo, también lo archivado', await total(B, 440), await van(B));
    await C.context().setOffline(false);
    ok('y el que estaba sin conexión, también', await total(C, 440, 30000), await van(C));
    ok('«Completadas» las enseña', await B.evaluate(() => { const S = Whider.State, a = S.archived()[0]; return !!a && Array.isArray(a.subtasks) && a.done && !S.find(a.id); }));
    // Una borrada no vuelve por el archivo
    const borrada = await A.evaluate(() => { const S = Whider.State, t = S.tasks.filter(t => /^Hecha/.test(t.text)).sort((x, y) => x.doneAt - y.doneAt)[0]; S.removeTask(t.id); return t.id; });
    await total(B, 439); await A.evaluate(() => { const S = Whider.State; Whider.Sync.archiveRemote(S.archiveDone(Date.now() - 20 * 864e5)); });
    ok('una borrada no vuelve al archivar otra vez', await total(A, 439) && await total(B, 439) && await total(C, 439) && await B.evaluate(id => !Whider.State.archived().some(t => t.id === id), borrada), [await van(A), await van(B), await van(C)]);
    // Restablecer todo: también lo archivado, en todas partes
    const copia = await A.evaluate(() => JSON.stringify(Whider.Backup.data()));
    await A.evaluate(() => Whider.State.resetAll());
    ok('«Restablecer todo» vacía también el archivo, en todos y en la nube', await total(A, 0) && await total(B, 0) && await total(C, 0) && await hasta(async () => (await enNube()) === 0, 12000), [await van(A), await van(B), await van(C), await enNube()]);
    await A.evaluate(c => { Whider.Backup.restore(JSON.parse(c)); }, copia);
    ok('al recuperar una copia vuelve todo, también en los demás', await total(A, 439, 40000) && await total(B, 439) && await total(C, 439), [await van(A), await van(B), await van(C)]);
    // Completadas hace tiempo que nunca se habían subido: van directas al archivo, y esa subida se corta a medias
    const corta = r => /\/archive\//.test(r.request().postData() || '') ? r.abort() : r.fallback();
    await A.context().route(RUTA, corta); await crea(A, 440, 470);
    ok('con la subida al archivo cortada, no se pierde nada', await hasta(() => A.evaluate(() => !!Whider.State.meta.archivePending), 12000) && await total(A, 469), await van(A));
    await A.context().unroute(RUTA, corta); await A.reload(); await A.waitForFunction(() => window.Whider && Whider.Auth && Whider.Auth.user && Whider.Sync.status === 'synced');
    ok('se termina al volver a abrir la app, y llega a los demás sin tener que abrirlos otra vez', await total(A, 469) && await total(B, 469) && await total(C, 469), [await van(A), await van(B), await van(C)]);
    // Dos tandas seguidas al archivo, y la app se cierra mientras sube la segunda (con los otros dos dispositivos apagados)
    await B.context().close(); await C.context().close();
    const segunda = await A.evaluate(() => { const h = Date.now(), d = 864e5; return Whider.State.tasks.filter(t => t.done && t.doneAt < h - 4 * d && t.doneAt >= h - 10 * d).map(t => t.id); });
    let paradas = 0; const frena = r => { const x = r.request().postData() || ''; if (/\/archive\//.test(x) && segunda.some(i => x.includes(i))) { paradas++; return undefined; } return r.fallback(); };
    await A.context().route(RUTA, frena);
    await A.evaluate(() => { const S = Whider.State, h = Date.now(), d = 864e5; [10, 4].forEach(n => { Whider.Sync.archiveRemote(S.archiveDone(h - n * d)); }); });
    await hasta(async () => paradas > 0, 15000); await sleep(400);
    await A.reload(); await A.context().unroute(RUTA, frena);
    const guardadas = async () => { const t = (await todo('users/' + id)).filter(d => d.p.startsWith(ruta + 'archive/')).map(d => d.t).join(); return segunda.filter(i => t.includes(i)).length; };
    ok('dos tandas seguidas llegan enteras al archivo de la nube aunque la app se cierre durante la segunda', segunda.length > 5 && paradas > 0 && await hasta(async () => (await guardadas()) === segunda.length, 20000), [segunda.length, paradas, await guardadas()]);
  };

  // Para probar solo una parte: PARTE=cuaderno node tests/e2e/muchos-datos.js
  const partes = { cuaderno, historial, equipo, archivo }, van = (process.env.PARTE || Object.keys(partes).join()).split(',');
  const r = await Promise.allSettled(van.map(k => partes[k]()));
  r.forEach(x => { if (x.status === 'rejected') ok('sin fallos de la prueba', false, String(x.reason).slice(0, 400)); });
  ok('sin errores', !errs.length, errs.slice(0, 5));
  console.log(fails ? '\n' + fails + ' FALLOS' : '\nTODO OK');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(String(e).slice(0, 600)); process.exit(2); });
