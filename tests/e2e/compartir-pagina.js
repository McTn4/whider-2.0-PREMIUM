// Una página del Cuaderno compartida en un chat: a la otra persona le llega entera y con su forma, o la del equipo si es de todos.
// Lo que no puede ir (fotos, archivos, subpáginas, una página larguísima) se dice a quien la comparte.
const { chromium } = require('playwright');
const { simular, entrar } = require('./_cuentas');
const { EMU, PROJECT, sleep, vacia, hasta, comoGoogle } = require('./_nube');
const APP = 'http://127.0.0.1:8642/app';
const cfg = { firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' }, googleWebClientId: 'x', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 } };
let fails = 0;
const ok = (n, c, e) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (e !== undefined && !c ? '  → ' + JSON.stringify(e).slice(0, 900) : '')); };

(async () => {
  await vacia();
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errs = [];
  const mk = async (correo, nombre, movil) => {
    const ctx = await b.newContext(movil ? { locale: 'es-ES', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { locale: 'es-ES', viewport: { width: 1280, height: 900 } });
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
  const reabre = async p => { await p.reload(); await p.waitForFunction(() => window.Whider && Whider.Auth && Whider.Auth.user && Whider.People.ready()); await sleep(1500); };
  /** Los bloques de una página: tipo+sangría y texto (el formato, tal cual) */
  const bloques = (p, id) => p.evaluate(i => Whider.Pages.content(i).blocks.map(x => x.t + (x.i ? '+' + x.i : '') + (x.t === 'todo' ? (x.c ? '[x]' : '[ ]') : '') + ': ' + (x.rows ? x.rows.map(r => r.join('¦')).join(' / ') : x.x || x.url || x.src || '')), id);
  const personales = p => p.evaluate(() => Whider.Pages.all().filter(m => !m.team).map(m => ({ id: m.id, title: m.title })));
  /** Compartir desde el chat abierto, con los botones de la pantalla */
  const comparte = async (p, titulo) => {
    await p.click('.ct-plus'); await p.click('.menu >> text=Compartir una página');
    await p.click(`.sheet-layer.open .cell:has-text("${titulo}")`); await sleep(900);
  };
  const tarjeta = (p, titulo) => p.locator('.ct-msg', { has: p.locator(`.ct-card:has-text("${titulo}")`) }).last();
  const boton = async (p, titulo) => (await tarjeta(p, titulo).locator('.ct-card').innerText()).replace(/\s+/g, ' ');
  /** Pulsa el botón de la tarjeta y espera a que se abra una página → su id */
  const abre = async (p, titulo) => {
    await p.evaluate(() => { Whider.State.ui.page = null; });
    await tarjeta(p, titulo).locator('.ct-card .btn').click();
    await hasta(() => p.evaluate(() => Whider.State.activeScreen === 'notes' && !!Whider.State.ui.page), 9000);
    return p.evaluate(() => Whider.State.activeScreen === 'notes' ? Whider.State.ui.page : null);
  };

  const [A, B] = await Promise.all([mk('uno@example.com', 'Ana'), mk('dos@example.com', 'Bea', true)]);
  const sid = await A.evaluate(u => Whider.People.createTeam('Casa', [{ uid: u, name: 'Bea' }]), B.uid);
  const enlace = await A.evaluate(s => Whider.People.teamLink(s), sid);
  await B.evaluate(l => { const i = Whider.Invite.parse(l); return Whider.People.joinTeam(i.sid, i.key, i.name); }, enlace);
  await hasta(() => B.evaluate(() => Whider.People.teams().length === 1), 9000);
  const equipo = p => p.evaluate(s => Whider.Chat.openChat({ team: s }), sid);

  /* ---------- Una página con de todo ---------- */
  await A.evaluate(async () => {
    const P = Whider.Pages, k = P.block, c = document.createElement('canvas'); c.width = 300; c.height = 150;
    const g = c.getContext('2d'); g.fillStyle = '#3b82f6'; g.fillRect(0, 0, 300, 150);
    const foto = await Whider.Files.add(new File([await new Promise(r => c.toBlob(r, 'image/jpeg', .8))], 'plaza.jpg', { type: 'image/jpeg' }), { image: true });
    const pdf = await Whider.Files.add(new File(['hola'], 'billetes.pdf', { type: 'application/pdf' }), {});
    const otra = P.create({ title: 'Otra página' }), t = Whider.State.addTask({ text: 'Comprar los billetes', date: Whider.U.today() });
    const db = P.newDb('Gastos'); P.addRow(db.id, { p_estado: 'o_doing' }, 'Hotel | centro'); P.addRow(db.id, { p_estado: 'o_done', p_fecha: '2026-12-31' }, 'Tren');
    const m = P.create({ title: 'Viaje a Lisboa', icon: 'pin', blocks: [
      k('p', 'Lo que hay que <b>preparar</b> con ' + P.mention('page', otra.id, 'Otra página') + '. <a href="https://example.com/reservas" target="_blank" rel="noopener noreferrer">Reservas</a>'),
      k('h1', 'Documentos'), k('h2', 'Imprescindibles'), k('h3', 'En papel'), k('ul', 'Pasaporte'), k('ul', 'Copia', { i: 1 }), k('ol', 'Primero'), k('todo', 'Seguro', { c: true }), k('todo', 'Mapa'),
      k('toggle', 'Direcciones', { o: true }), k('p', 'Rua Augusta', { i: 1 }), k('callout', 'Llevar <i>efectivo</i>', { ic: 'flag' }), k('quote', 'Todo llega'), k('code', 'a &lt; b', { l: 'js' }), k('hr'),
      k('table', '', { rows: [['Día', 'Plan'], ['1', 'Ver ' + P.mention('user', 'me', 'Ana')]], head: true, tot: true, fn: ['none', 'count'] }),
      k('bookmark', 'Metro', { url: 'https://example.com/metro' }), k('img', 'Mapa', { src: 'https://example.com/mapa.png' }),
      k('task', '', { ref: t.id }), k('db', '', { ref: db.id, view: 'v_table' }), k('page', '', { ref: otra.id }),
      Object.assign(k('img', 'La plaza'), foto), Object.assign(k('file', ''), pdf)
    ] });
    return m.id;
  });
  await equipo(A); await A.waitForSelector('.ct-input'); await dice(A);
  await comparte(A, 'Viaje a Lisboa');
  ok('a quien la comparte se le dice que las fotos, los archivos y las subpáginas no van', await hasta(async () => /Las fotos, los archivos y las subpáginas no van en la copia/.test(await dice(A)), 6000));
  await equipo(B); await B.waitForSelector('.ct-card');
  ok('la otra persona ve que es una copia para su Cuaderno', /Viaje a Lisboa Copia para tu Cuaderno Guardar copia/.test(await boton(B, 'Viaje a Lisboa')), await boton(B, 'Viaje a Lisboa'));
  // En un móvil estrecho el botón va debajo: al lado, el título se quedaba en una columna de tres letras y la tarjeta se salía del mensaje
  const pantalla = B.viewportSize(), medidas = [];
  for (const w of [390, 360, 320]) {
    await B.setViewportSize({ width: w, height: 844 }); await sleep(400);
    medidas.push(await tarjeta(B, 'Viaje a Lisboa').evaluate((m, ancho) => { const c = m.querySelector('.ct-card'), t = c.querySelector('b'), g = m.querySelector('.ct-bubble').getBoundingClientRect(), r = c.getBoundingClientRect();
      return { ancho, lineas: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)), fuera: Math.round(Math.max(0, r.right - g.right, r.left < g.left ? g.left - r.left : 0)), cortado: [...c.querySelectorAll('*')].some(x => x.clientWidth && x.tagName !== 'BUTTON' && x.scrollWidth > x.clientWidth + 1) }; }, w));
  }
  await B.setViewportSize(pantalla);
  await sleep(300);
  ok('la tarjeta se lee entera en un móvil estrecho y no se sale de su mensaje', medidas.every(m => m.lineas === 1 && !m.fuera && !m.cortado), medidas);
  const suya = await abre(B, 'Viaje a Lisboa'), llega = await bloques(B, suya);
  const fecha = await A.evaluate(() => Whider.U.fmtShort('2026-12-31'));
  const espera = [
    'p: Lo que hay que <b>preparar</b> con Otra página. <a href="https://example.com/reservas" target="_blank" rel="noopener noreferrer">Reservas</a>',
    'h1: Documentos', 'h2: Imprescindibles', 'h3: En papel', 'ul: Pasaporte', 'ul+1: Copia', 'ol: Primero', 'todo[x]: Seguro', 'todo[ ]: Mapa',
    'toggle: Direcciones', 'p+1: Rua Augusta', 'callout: Llevar <i>efectivo</i>', 'quote: Todo llega', 'code: a &lt; b', 'hr: ',
    'table: Día¦Plan / 1¦Ver Ana', 'bookmark: Metro', 'img: Mapa', 'todo[ ]: Comprar los billetes',
    'p: <b>Gastos</b>', `table: Nombre¦Estado¦Fecha¦Etiquetas / Hotel | centro¦En curso¦¦ / Tren¦Hecho¦${fecha}¦`, 'p: Otra página', 'p: [Foto: La plaza]', 'p: [Archivo: billetes.pdf]'
  ];
  ok('le llega con su forma: títulos, listas, casillas, desplegables, avisos, tablas y enlaces', JSON.stringify(llega) === JSON.stringify(espera), llega.filter((x, i) => x !== espera[i]));
  const ficha = await B.evaluate(i => { const m = Whider.Pages.get(i), bl = Whider.Pages.content(i).blocks; return { t: m.title, ic: m.icon, team: m.team, aviso: bl.find(x => x.t === 'callout').ic, tot: bl.find(x => x.t === 'table').tot, img: bl.find(x => x.t === 'img').src, url: bl.find(x => x.t === 'bookmark').url, ids: new Set(bl.map(x => x.id)).size === bl.length }; }, suya);
  ok('…con su título, su icono, la imagen de internet, la fila de totales y la dirección del enlace', JSON.stringify(ficha) === JSON.stringify({ t: 'Viaje a Lisboa', ic: 'pin', team: null, aviso: 'flag', tot: true, img: 'https://example.com/mapa.png', url: 'https://example.com/metro', ids: true }), ficha);
  ok('quien la comparte sigue viendo la suya («En tu Cuaderno», «Abrir»)', /En tu Cuaderno Abrir/.test(await boton(A, 'Viaje a Lisboa')));

  /* ---------- Una página larga, y una que no cabe en un mensaje ---------- */
  await A.evaluate(() => { const P = Whider.Pages, l = n => Array.from({ length: n }, (x, i) => P.block('p', 'Párrafo ' + (i + 1) + ': ' + 'unas cuantas palabras para ocupar sitio '.repeat(4)));
    P.create({ title: 'Página larga', blocks: l(160) }); P.create({ title: 'Página larguísima', blocks: l(1500) }); });
  await comparte(A, 'Página larga'); await dice(A);
  await equipo(B); await B.waitForSelector('.ct-card:has-text("Página larga")');
  const larga = await bloques(B, await abre(B, 'Página larga'));
  ok('una página de 160 párrafos llega entera', larga.length === 160 && /^p: Párrafo 160: /.test(larga[159]), [larga.length, larga.slice(-1)]);
  const antes = await A.evaluate(s => Whider.Chat.messages('tm_' + s).length, sid);
  await comparte(A, 'Página larguísima');
  const d = await dice(A);
  ok('una que no cabe en un mensaje no se envía a medias: se dice, y qué hacer', /«Página larguísima» es demasiado larga para enviarla en un chat.*exportarla a Markdown/.test(d) && await A.evaluate(s => Whider.Chat.messages('tm_' + s).length, sid) === antes, d);

  /* ---------- Una página del equipo, compartida nada más crearla ---------- */
  await equipo(B); await B.waitForSelector('.ct-input');
  const cuantas = (await personales(B)).length;
  const delEquipo = await A.evaluate(s => Whider.Pages.create({ title: 'Normas de la casa', team: s, blocks: [Whider.Pages.block('p', 'Sacar la basura los martes')] }).id, sid);
  await comparte(A, 'Normas de la casa'); await dice(A);
  await B.waitForSelector('.ct-card:has-text("Normas de la casa")');
  const pinta = await boton(B, 'Normas de la casa');
  ok('la tarjeta dice que es del equipo, aunque la página aún no haya llegado', /Página del equipo Abrir/.test(pinta), pinta);
  const abierta = await abre(B, 'Normas de la casa');
  ok('…y abre la página del equipo, no una copia vacía', abierta === delEquipo && (await personales(B)).length === cuantas, [abierta, delEquipo, await personales(B)]);
  ok('…con su texto', await hasta(async () => (await bloques(B, delEquipo)).join() === 'p: Sacar la basura los martes', 8000), await bloques(B, delEquipo));

  /* ---------- Una base de datos ---------- */
  await A.evaluate(() => { const P = Whider.Pages, d = P.create({ kind: 'db', title: 'Libros' }); for (let i = 1; i <= 70; i++) P.addRow(d.id, {}, 'Libro ' + i); });
  await A.evaluate(() => Whider.Router.go('chats')); await equipo(A); await A.waitForSelector('.ct-input');
  await comparte(A, 'Libros'); await dice(A);
  await equipo(B); await B.waitForSelector('.ct-card:has-text("Libros")');
  const libros = await B.evaluate(i => Whider.Pages.content(i).blocks.map(x => x.t + ':' + (x.rows || []).length + ':' + (x.rows || [[]]).slice(-1)[0][0]), await abre(B, 'Libros'));
  ok('una base de datos llega como tabla, con todas sus filas', libros.join() === 'table:60:Libro 59,table:12:Libro 70', libros);

  /* ---------- Al volver a abrir la app ---------- */
  await reabre(B);
  const guardado = await B.evaluate(() => localStorage.getItem('whider.chats.v1') || '');
  ok('el texto de las páginas no se guarda con los chats del dispositivo (podría llenarlo)', guardado.includes('Viaje a Lisboa') && !guardado.includes('Rua Augusta') && !guardado.includes('Párrafo 160'), guardado.length);
  await B.evaluate(() => { const c = Whider.Chat.list()[0]; window.__sinTexto = Whider.Chat.messages(c.id).filter(m => m.kind === 'page' && m.ref && !m.ref.b).length; });
  await B.evaluate(i => Whider.Pages.destroy(i), suya);
  await equipo(B); await B.waitForSelector('.ct-card:has-text("Viaje a Lisboa")');
  await B.context().setOffline(true); await sleep(300); await dice(B);
  // (Los mensajes recientes ya han vuelto con su texto: se quita, como si fueran antiguos)
  await B.evaluate(s => { const l = Whider.Chat.messages('tm_' + s); l.forEach(m => { if (m.kind === 'page' && m.ref) { delete m.ref.b; delete m.ref.md; } }); }, sid);
  await tarjeta(B, 'Viaje a Lisboa').locator('.ct-card .btn').click();
  ok('sin conexión y sin su texto aquí: se dice, y no se crea una página vacía', await hasta(async () => /No se ha podido traer la página/.test(await dice(B)), 15000) && !(await personales(B)).some(m => m.title === 'Viaje a Lisboa'));
  await B.context().setOffline(false); await sleep(1500);
  await equipo(B); await B.waitForSelector('.ct-card:has-text("Viaje a Lisboa")');
  const otraVez = await bloques(B, await abre(B, 'Viaje a Lisboa'));
  ok('con conexión, la copia se guarda entera también después de cerrar la app', JSON.stringify(otraVez) === JSON.stringify(espera), otraVez.length);

  /* ---------- Un mensaje enviado con una versión anterior ---------- */
  await A.evaluate(s => Whider.Chat.send('tm_' + s, { kind: 'page', text: '', ref: { id: 'pg_de_antes', title: 'De antes', icon: 'page', team: null, md: '# De antes\n\n## Grande\n\n### Mediano\n\n#### Pequeño\n- [x] Hecho\nTexto\n' } }), sid);
  await equipo(B); await B.waitForSelector('.ct-card:has-text("De antes")');
  const vieja = await bloques(B, await abre(B, 'De antes'));
  ok('de una versión anterior: sin el título repetido y con cada título en su tamaño', vieja.join(' ; ') === 'h1: Grande ; h2: Mediano ; h3: Pequeño ; todo[x]: Hecho ; p: Texto', vieja);

  ok('sin errores de JavaScript', !errs.length, errs);
  await b.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL PARADA', String(e && e.stack || e).slice(0, 700)); process.exit(1); });
