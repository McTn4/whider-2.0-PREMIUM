// Personas en una sola lista (js/screens/people.js): cada persona y cada equipo una vez, con lo último que se ha dicho; buscar,
// filtrar, responder solicitudes, lo que se puede hacer con cada uno y «Añadir». Sin nube: los contactos y los chats los pone la
// prueba (con la nube de verdad, comunidad.js y las demás de la nube con WHIDER_NEXT=1).
const { pruebas, abrir, sleep } = require('./_nuevo');
const { ok, pasa } = pruebas('PERSONAS EN UNA LISTA');

/** Contactos, equipos y chats inventados. Se ejecuta en la página; `nadie`: la sección recién estrenada */
function gente({ nadie }) {
  const S = Whider.State,
    P = Whider.People,
    C = Whider.Chat,
    ahora = Date.now(),
    min = 60000;
  const quien = nadie
    ? {}
    : { u1: ['Lucía Martín', 'friend'], u2: ['Carlos Pérez', 'work'], u3: ['Nora Vidal', 'work'], u4: ['Hugo Ramos', 'friend'], u5: ['Álvaro Gil', 'friend', true] };
  const equipos = nadie
    ? {}
    : {
        s1: {
          name: 'Marketing',
          owner: 'yo',
          members: { yo: 'Alex', u1: 'Lucía Martín', u9: 'Beatriz Sanz' },
          tasks: [
            { id: 't1', text: 'Publicar la campaña', by: 'u1', done: false },
            { id: 't2', text: 'Revisar los textos', by: 'yo', done: false },
            { id: 't3', text: 'Elegir las fotos', by: 'u1', done: true }
          ]
        },
        s2: { name: 'Viaje a Lisboa', owner: 'u4', members: { yo: 'Alex', u4: 'Hugo Ramos' }, tasks: [] }
      };
  const dicho = (by, text, hace) => ({ by, text, name: (quien[by] || ['Alex'])[0], t: ahora - hace * min });
  const chats = nadie
    ? []
    : [
        { id: 'c1', type: 'dm', memberIds: ['yo', 'u1'], lastAt: ahora - 4 * min, last: dicho('u1', '¿Vemos el informe mañana?', 4) },
        { id: 'c2', type: 'team', sid: 's1', memberIds: ['yo', 'u1', 'u9'], lastAt: ahora - 50 * min, last: dicho('u1', 'Ya están los textos', 50) },
        { id: 'c3', type: 'dm', memberIds: ['yo', 'u2'], lastAt: ahora - 1500 * min, last: dicho('yo', 'Perfecto, gracias', 1500) },
        // Con este equipo no se ha dicho nada todavía
        { id: 'c4', type: 'team', sid: 's2', memberIds: ['yo', 'u4'], lastAt: ahora - 2000 * min, last: null }
      ];
  const pide = nadie ? {} : { u8: { name: 'Pablo Ríos', code: 'WH-9F2K7M', at: ahora, kind: 'work' } };
  const prefs = {},
    sinLeer = nadie ? new Set() : new Set(['c1']),
    repinta = () => Whider.Router.refresh();
  window.__hecho = [];
  const apunta = (...x) => window.__hecho.push(x.join(' '));
  S.social.enabled = true;
  S.social.code = 'WH-7K3Q9P';
  S.social.friends = {};
  for (const u in quien) S.social.friends[u] = { name: quien[u][0], code: 'WH-AAAA' + u.slice(1) + 'A', kind: quien[u][1], at: ahora, pending: !!quien[u][2], removed: false };
  S.social.spaces = {};
  for (const s in equipos) S.social.spaces[s] = { name: equipos[s].name, at: ahora, left: false, icon: 'team' };
  const ya = (x) => Promise.resolve(x);
  Object.assign(P, {
    blocker: () => null,
    uid: () => 'yo',
    myName: () => 'Alex',
    profile: (u) => (quien[u] && !quien[u][2] ? { uid: u, name: quien[u][0], code: '', avatar: 'initial', updatedAt: ahora - 30 * min } : null),
    requests: () => pide,
    team: (s) => equipos[s] || null,
    loadTeam: (s) => ya(equipos[s]),
    loadTeams: () => ya(),
    loadProfiles: () => ya(),
    poll: () => ya(),
    invite: () => 'clave1234567',
    answer: (u, si, kind) => {
      apunta('responde', u, si, kind);
      if (si) {
        quien[u] = [pide[u].name, kind];
        S.social.friends[u] = { name: pide[u].name, code: pide[u].code, kind, at: ahora, pending: false, removed: false };
      }
      delete pide[u];
      return ya();
    },
    addByCode: (code, kind) => {
      apunta('añade', code, kind);
      return ya(true);
    },
    remove: (u) => {
      apunta('quita', u);
      delete S.social.friends[u];
      repinta();
    }
  });
  const delante = (c) => (prefs[c.id] && prefs[c.id].pinned ? 1 : 0);
  Object.assign(C, {
    list: () => chats.filter((c) => !(prefs[c.id] || {}).hidden).sort((a, b) => delante(b) - delante(a) || b.lastAt - a.lastAt),
    get: (id) => chats.find((c) => c.id === id) || null,
    me: () => 'yo',
    other: (c) => (c.type === 'dm' ? c.memberIds[1] : null),
    title: (c) => (c.type === 'team' ? equipos[c.sid].name : quien[c.memberIds[1]][0]),
    prefs: (id) => prefs[id] || {},
    setPrefs: (id, x) => {
      prefs[id] = Object.assign({}, prefs[id], x);
      repinta();
    },
    hide: (id) => C.setPrefs(id, { hidden: 1 }),
    unread: (c) => sinLeer.has(c.id),
    unreadCount: () => sinLeer.size,
    markRead: (id) => sinLeer.delete(id),
    setOpen() {},
    refreshList() {},
    preview: (m) => m.text,
    loadMsgs: () => ya(),
    messages: () => [],
    openChat: (x) => apunta('abre', x.uid || x.team),
    ensureDm: (u) => {
      const c = { id: 'n-' + u, type: 'dm', memberIds: ['yo', u], lastAt: Date.now(), last: null };
      chats.push(c);
      return ya(c.id);
    },
    send: (id, m) => {
      apunta('envía', id, m.kind, m.ref && m.ref.text);
      const c = C.get(id);
      c.last = { by: 'yo', text: m.ref ? m.ref.text : m.text, name: 'Alex', t: Date.now() };
      c.lastAt = Date.now();
      return ya().then(repinta);
    }
  });
  Whider.Router.go('friends');
}

const nombres = (p) => p.locator('#screen-chats .gn-item .ct-row-top b').allInnerTexts();
const fila = (p, id) => p.locator(`#screen-chats .gn-item[data-id="${id}"]`);
const hecho = (p) => p.evaluate(() => window.__hecho.splice(0).join(' · '));
const menu = async (p) => {
  await sleep(300);
  return (await p.locator('.menu .menu-item').allInnerTexts()).map((x) => x.trim());
};
const elige = async (p, texto) => {
  await p.locator('.menu .menu-item', { hasText: texto }).click();
  await sleep(400);
};
const TAREAS = { a: { text: 'Informe anual', date: '2027-01-15' } };

/* 1. Ordenador */
async function ordenador(b) {
  const p = await abrir(b, { tareas: TAREAS });
  await p.evaluate(gente, {});
  await sleep(600);
  ok(await p.evaluate(() => Whider.State.activeScreen === 'chats' && document.querySelectorAll('#screen-chats .gn-search').length === 1), '«Personas» abre la lista');
  ok(
    (await nombres(p)).join() === 'Lucía Martín,Marketing,Carlos Pérez,Hugo Ramos,Nora Vidal,Viaje a Lisboa,Álvaro Gil',
    'cada uno una vez: con quien se ha hablado, los demás y quien no ha aceptado',
    await nombres(p)
  );
  const cab = await p.locator('.gn-h').allInnerTexts();
  ok(cab.join() === 'Solicitudes,Mensajes,Sin mensajes,Esperando su confirmación', 'en sus apartados', cab);
  const l = await fila(p, 'u1').innerText();
  ok(/¿Vemos el informe mañana\?/.test(l) && /10:16/.test(l) && (await fila(p, 'u1').locator('.ct-dot').count()) === 1, 'con lo último que se ha dicho, su hora y el punto de sin leer', l);
  ok(/Tú: Perfecto, gracias/.test(await fila(p, 'u2').innerText()), 'lo tuyo, con «Tú:»');
  ok(/2 miembros/.test(await fila(p, 's2').innerText()) && /^Trabajo · Activo/m.test(await fila(p, 'u3').innerText()), 'sin mensajes: quién es', await fila(p, 'u3').innerText());

  // La solicitud
  ok(/Pablo Ríos\s+Quiere conectar contigo \(trabajo\) · WH-9F2K7M/.test(await p.locator('.gn-req').innerText()), 'la solicitud dice quién y cómo', await p.locator('.gn-req').innerText());
  await p.click('.gn-req .btn.primary');
  await sleep(400);
  ok((await hecho(p)) === 'responde u8 true work' && (await p.locator('.gn-req').count()) === 0 && (await nombres(p)).includes('Pablo Ríos'), '«Conectar», de un toque');

  // Filtros
  const filtros = (await p.locator('.gn-seg button').allInnerTexts()).join();
  ok(filtros === 'Todo,Amigos,Trabajo,Equipos', 'los filtros', filtros);
  await p.click('.gn-seg button:has-text("Equipos")');
  await sleep(300);
  ok((await nombres(p)).join() === 'Marketing,Viaje a Lisboa', 'solo los equipos', await nombres(p));
  await p.click('.gn-seg button:has-text("Trabajo")');
  await sleep(300);
  ok((await nombres(p)).join() === 'Carlos Pérez,Nora Vidal,Pablo Ríos', 'solo los de trabajo', await nombres(p));
  await p.click('.gn-seg button:has-text("Todo")');
  await sleep(300);

  // Buscar
  const busca = async (q) => {
    await p.fill('.gn-search input', q);
    await sleep(250);
    return (await nombres(p)).join();
  };
  ok((await busca('alvaro')) === 'Álvaro Gil', 'buscar por el nombre, sin tildes', await nombres(p));
  ok((await busca('beatriz')) === 'Marketing', 'por quien está en un equipo', await nombres(p));
  ok((await busca('informe')) === 'Lucía Martín', 'y por lo último que se ha dicho', await nombres(p));
  ok((await busca('zzz')) === '' && /No hay nadie con «zzz»/.test(await p.locator('.gn-none').innerText()), 'sin nadie, lo dice');
  ok((await busca('wh 2b3c4d')) === 'Añadir a WH-2B3C4D', 'con un código escrito, propone añadirlo', await nombres(p));
  await p.press('.gn-search input', 'Enter');
  await sleep(350);
  ok((await hecho(p)) === 'añade WH-2B3C4D friend' && (await p.inputValue('.gn-search input')) === '', 'Intro lo añade y deja el buscador limpio');
  await busca('nora');
  await p.keyboard.press('ArrowDown');
  ok(await p.evaluate(() => document.activeElement.closest('.gn-item').dataset.id === 'u3'), 'con ↓ se pasa del buscador a la lista');
  await p.keyboard.press('ArrowUp');
  await p.keyboard.press('Escape');
  await sleep(250);
  ok((await p.inputValue('.gn-search input')) === '' && (await nombres(p)).length === 8, 'Esc borra lo buscado');

  // El menú de cada uno: con el botón derecho o con ⋯
  await fila(p, 'u1').click({ button: 'right' });
  const m1 = await menu(p);
  ok(
    m1.join() === 'Enviarle una tarea…,Marcar como leído,Fijar arriba,Silenciar avisos,Pasar a Trabajo,Añadir a un equipo…,Ocultar el chat,Quitar de contactos,Denunciar…,Bloquear',
    'todo lo que se puede hacer con alguien, en un menú',
    m1
  );
  await p.keyboard.press('Escape');
  await sleep(300);
  await fila(p, 'u2').hover();
  await fila(p, 'u2').locator('.gn-more').click();
  await menu(p);
  await elige(p, 'Fijar arriba');
  ok((await nombres(p))[0] === 'Carlos Pérez' && (await fila(p, 'u2').locator('.gn-mark[aria-label="Fijado"]').count()) === 1, 'lo fijado, lo primero y con su marca', await nombres(p));

  // Enviarle una tarea a alguien con quien no se ha hablado
  await fila(p, 'u3').click({ button: 'right' });
  const m3 = await menu(p);
  ok(!m3.includes('Fijar arriba') && !m3.includes('Ocultar el chat'), 'sin chat, sin lo del chat', m3);
  await elige(p, 'Enviarle una tarea…');
  await p.locator('.sheet-layer.open .option, .sheet-layer.open .cell', { hasText: 'Informe anual' }).first().click();
  await sleep(700);
  ok((await hecho(p)) === 'envía n-u3 task Informe anual' && /Tarea enviada a Nora Vidal/.test(await p.locator('.toast').last().innerText()), 'una tarea, a su chat, sin abrirlo');
  ok(/Tú: Informe anual/.test(await fila(p, 'u3').innerText()), 'y sale entre los mensajes', await fila(p, 'u3').innerText());

  // Las tareas del equipo
  const ver = fila(p, 's1').locator('.gn-see');
  ok((await ver.innerText()).trim() === '2' && (await ver.getAttribute('aria-label')) === 'Marketing: 2 tareas pendientes del equipo', 'cada equipo, con las tareas que le quedan', await ver.getAttribute('aria-label'));
  await ver.click();
  await sleep(700);
  ok(/Publicar la campaña/.test(await p.locator('.sheet-layer.open').innerText()), 'y de un toque se ven');
  await p.evaluate(() => Whider.Sheet.closeTop());
  await sleep(500);

  // Al lado, «Añadir»; y la conversación, sin perder la lista
  ok(await p.evaluate(() => !!document.querySelector('#screen-chats .gn-home .gn-code') && /WH-7K3Q9P/.test(document.querySelector('.gn-home').textContent)), 'sin conversación abierta, al lado está «Añadir» con tu código');
  await p.click('.gn-add');
  ok(await p.evaluate(() => document.activeElement.getAttribute('aria-label') === 'Código o enlace de invitación'), 'el botón «Añadir» lleva a su campo');
  await fila(p, 'u1').locator('.ct-row').click();
  await sleep(600);
  const c = await p.evaluate(() => ({ chat: Whider.State.ui.chat, activa: document.querySelector('.gn-item.active').dataset.id, filas: document.querySelectorAll('#screen-chats .gn-item').length, panel: !!document.querySelector('.gn-home') }));
  ok(c.chat === 'c1' && c.activa === 'u1' && c.filas === 8 && !c.panel, 'la conversación se abre al lado de la lista', c);
  await fila(p, 's2').locator('.ct-row').click();
  await sleep(400);
  ok((await p.evaluate(() => Whider.State.ui.chat)) === 'c4', 'y de una a otra, con un clic');
  ok(!p.errs.length, 'ordenador: sin errores', p.errs);
  await p.context().close();
}

/* 2. Móvil */
async function movil(b) {
  const p = await abrir(b, { movil: true, tareas: TAREAS, ventana: { viewport: { width: 390, height: 560 } } });
  await p.evaluate(gente, {});
  await sleep(700);
  const cab = await p.evaluate(() => ({
    titulo: document.querySelector('#screen-chats h1').textContent,
    sub: document.querySelector('#screen-chats .lt').innerText,
    sobra: document.documentElement.scrollWidth - innerWidth
  }));
  ok(cab.titulo === 'Personas' && /1 chat sin leer/.test(cab.sub) && cab.sobra <= 0, 'en el móvil, con lo que hay sin leer en la cabecera', cab);

  // Mantener pulsado
  await p.evaluate(() => Whider.Router.refresh());
  const pulsa = async (id, ms) => {
    const r = await fila(p, id).locator('.ct-row').boundingBox(),
      cdp = await p.context().newCDPSession(p),
      punto = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [punto] });
    await sleep(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  };
  await pulsa('u1', 750);
  const m = await menu(p);
  ok(m.includes('Enviarle una tarea…') && (await p.evaluate(() => !Whider.State.ui.chat)), 'mantener pulsado abre su menú, no la conversación', m);
  await elige(p, 'Silenciar avisos');
  ok((await fila(p, 'u1').locator('.gn-mark[aria-label="Sin avisos"]').count()) === 1, 'y lo silenciado se ve');

  // Abrir y volver: la lista sigue por donde iba
  await p.evaluate(() => (document.querySelector('#screen-chats').scrollTop = 220));
  await sleep(250);
  const y = await p.evaluate(() => document.querySelector('#screen-chats').scrollTop);
  ok(y > 60, 'la lista se desplaza', y);
  await fila(p, 'u2').locator('.ct-row').tap();
  await sleep(700);
  ok(await p.evaluate(() => Whider.State.ui.chat === 'c3' && !document.querySelector('#screen-chats .gn-item')), 'un toque abre la conversación');
  await p.locator('#screen-chats .nav-btn.back').tap();
  await sleep(700);
  const v = await p.evaluate(() => ({ y: document.querySelector('#screen-chats').scrollTop, filas: document.querySelectorAll('#screen-chats .gn-item').length }));
  ok(Math.abs(v.y - y) < 4 && v.filas === 7, 'y al volver, la lista sigue por donde iba', { y, v });

  // «Añadir»
  await p.evaluate(() => (document.querySelector('#screen-chats').scrollTop = 0));
  await sleep(300);
  await p.locator('.gn-add:visible').first().tap();
  await sleep(900);
  const h = p.locator('.sheet-layer.open');
  ok(/WH-7K3Q9P/.test(await h.innerText()) && (await h.locator('.gn-qr svg, .gn-qr canvas, .gn-qr img').count()) >= 1, '«Añadir» enseña tu código y tu QR');
  const chicos = await h.locator('button:visible, input:visible').evaluateAll((ns) => ns.filter((n) => n.getBoundingClientRect().height < 32).map((n) => n.textContent || n.getAttribute('aria-label')));
  ok(!chicos.length, 'con los botones fáciles de tocar', chicos);
  await h.locator('.code-row input').fill('wh-5x6y7z');
  await h.locator('.gn-as').last().locator('button:has-text("Trabajo")').tap();
  await h.locator('.code-row .btn').tap();
  await sleep(600);
  ok((await hecho(p)) === 'añade wh-5x6y7z work' && (await p.locator('.sheet-layer.open').count()) === 0, 'y añade a otra persona con el suyo, como se elija');
  ok(!p.errs.length, 'móvil: sin errores', p.errs);
  await p.context().close();
}

/* 3. Todavía sin nadie */
async function nadie(b) {
  const p = await abrir(b, { movil: true });
  await p.evaluate(gente, { nadie: true });
  await sleep(900);
  const r = await p.evaluate(() => ({
    qr: document.querySelectorAll('#screen-chats .gn-qr').length,
    busca: getComputedStyle(document.querySelector('.gn-search')).display,
    filtros: document.querySelectorAll('.gn-seg button').length,
    texto: document.querySelector('#screen-chats').innerText
  }));
  ok(r.qr === 1 && /Comparte tu código/.test(r.texto) && /Crear un equipo/.test(r.texto), 'sin nadie, «Añadir» está en la propia pantalla', r);
  ok(r.busca === 'none' && !r.filtros, 'sin buscador ni filtros, que no harían nada', r);
  await p.fill('#screen-chats .code-row input', 'wh-5x');
  await p.evaluate(() => Whider.Router.refresh());
  ok((await p.inputValue('#screen-chats .code-row input')) === 'wh-5x', 'lo que se está escribiendo no se pierde si la pantalla se vuelve a pintar');
  ok(!p.errs.length, 'sin nadie: sin errores', p.errs);
  await p.context().close();
}

/* 4. La 1.0 sigue igual: los contactos por un lado y los chats por otro */
async function antes(b) {
  const p = await abrir(b, { next: false });
  await p.evaluate(gente, {});
  await sleep(600);
  const r = await p.evaluate(() => ({ s: Whider.State.activeScreen, nueva: document.querySelectorAll('.gn-item, .gn-search').length, antes: document.querySelectorAll('#screen-friends .pp-req').length }));
  ok(r.s === 'friends' && !r.nueva && r.antes === 1, 'en la 1.0, la sección de siempre', r);
  ok(!p.errs.length, '1.0: sin errores', p.errs);
  await p.context().close();
}

pasa([ordenador, movil, nadie, antes]);
