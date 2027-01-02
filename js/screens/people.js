/**
 * WHIDER · Personas (con lo nuevo): una sola lista con tus contactos y tus equipos
 *
 *  - Cada persona y cada equipo sale una vez, con lo último que se ha dicho; primero, lo más reciente. Debajo, con quien aún no
 *    has hablado y quien todavía no ha aceptado. Un toque abre la conversación; lo demás está en su menú.
 *  - Arriba, un buscador (que también entiende un código o un enlace pegado) y los filtros: amigos, trabajo y equipos.
 *  - «Añadir»: tu código QR y tu enlace, el código o el enlace de otra persona, el escáner y los equipos, en un solo sitio.
 *  - En el ordenador, la conversación se abre al lado de la lista; sin ninguna abierta, ahí está «Añadir».
 *
 * La pantalla es la de los chats (js/screens/chats.js, a la que también lleva «Personas»): de la conversación se encarga ella y de
 * aquí salen la lista, sus menús y «Añadir». La 1.0 tiene las dos por separado (js/screens/friends.js y chats.js).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; }, PE = function () { return W.People; }, C = function () { return W.Chat; };
  var HOLD = 480;   // lo que hay que mantener pulsado para abrir el menú donde el sistema no lo avisa (iPhone)

  function on() { return !!W.Next && W.Next.on(); }
  function parts() { return W.PeopleParts; }
  function chatScreen() { return /** @type {any} */ (W.Screens).chats; }

  /* ---------- Quién sale en la lista ---------- */
  function entry(id, team, f, c) {
    var sp = team ? S().social.spaces[id] || {} : null, p = team ? null : PE().profile(id);
    return {
      id: id, team: team, f: f, chat: c,
      name: (team ? sp.name : (p && p.name) || (f && f.name)) || (c ? C().title(c) : team ? W.t('Equipo') : W.t('Contacto')),
      kind: team ? 'team' : !f ? '' : f.kind === 'work' ? 'work' : 'friend',
      pending: !!(f && f.pending),
      // ¿Se ha dicho algo?
      talked: !!(c && c.last)
    };
  }
  function byName(a, b) { return a.name.localeCompare(b.name); }
  /**
   * Cada persona y cada equipo, una vez: { id, team, f (contacto), chat, name, kind, pending, talked }. Con quien se ha hablado, en
   * el orden de los chats (lo fijado y lo más reciente); luego, por su nombre, los demás y, al final, quien aún no ha aceptado.
   */
  function entries() {
    var friends = {}, seen = {}, all = [];
    PE().contacts().forEach(function (f) { friends[f.uid] = f; });
    C().list().forEach(function (c) {
      var team = c.type === 'team', id = team ? c.sid : C().other(c);
      if (!id || seen[id]) return;
      seen[id] = true;
      all.push(entry(id, team, friends[id] || null, c));
    });
    Object.keys(friends).forEach(function (id) { if (!seen[id]) all.push(entry(id, false, friends[id], null)); });
    PE().teams().forEach(function (t) { if (!seen[t.id]) all.push(entry(t.id, true, null, null)); });
    var rest = all.filter(function (x) { return !x.talked; }).sort(byName);
    return all.filter(function (x) { return x.talked; })
      .concat(rest.filter(function (x) { return !x.pending; }), rest.filter(function (x) { return x.pending; }));
  }
  /** Las tareas del equipo que quedan por hacer */
  function left(sid) { var d = PE().team(sid); return d && Array.isArray(d.tasks) ? d.tasks.filter(function (t) { return !t.done; }).length : 0; }
  function members(x) {
    var d = PE().team(x.id);
    return d ? Object.keys(d.members || {}).length : x.chat ? (x.chat.memberIds || []).length : 0;
  }
  /** Segunda línea: lo último que se ha dicho o, si no, quién es */
  function about(x) {
    var c = x.chat;
    if (x.talked) {
      if (c.last.by === C().me()) return W.t('Tú: {text}', { text: c.last.text });
      return x.team ? (c.last.name || '').split(' ')[0] + ': ' + c.last.text : c.last.text;
    }
    if (x.pending) return W.t('Esperando su confirmación…');
    if (x.team) { var n = members(x); return n ? U.plural(n, 'miembro', 'miembros') : W.t('Equipo'); }
    var p = PE().profile(x.id);
    return (x.kind === 'work' ? W.t('Trabajo') : W.t('Amigo')) + (p && p.updatedAt ? ' · ' + W.t('Activo {when}', { when: U.fmtRel(p.updatedAt - Date.now()) }) : '');
  }
  function when(ts) {
    var d = new Date(ts), day = U.ymd(d), td = U.today();
    if (day === td) return U.fmtTime(U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()));
    return day === U.addDays(td, -1) ? W.t('Ayer') : U.fmtShort(day);
  }

  /* ---------- Qué se puede hacer con cada uno ---------- */
  function open(x) {
    // (En el móvil, al volver, la lista sigue por donde iba)
    var root = document.getElementById('screen-chats');
    S().ui.peopleY = !W.Layout.desktop && root ? root.scrollTop : 0;
    if (x.chat) chatScreen().open(x.chat.id);
    else C().openChat(x.team ? { team: x.id } : { uid: x.id });
  }
  function team(sid) { parts().teamSheet(sid); }
  /** El menú de una persona o de un equipo (en la lista y en su conversación): lo del chat y lo del contacto, juntos */
  function menu(x, anchor) {
    var c = x.chat, p = c ? C().prefs(c.id) : {}, f = x.f, talked = x.talked;
    W.Menu.open(anchor, [
      x.team ? { value: 'see', label: W.t('Ver el equipo'), icon: 'team' } : null,
      x.team ? { value: 'invite', label: W.t('Invitar con un enlace o un QR'), icon: 'qr' } : null,
      !x.team && !x.pending ? { value: 'task', label: W.t('Enviarle una tarea…'), icon: 'tasks' } : null,
      c && C().unread(c) ? { value: 'read', label: W.t('Marcar como leído'), icon: 'check' } : null,
      talked ? { value: 'pin', label: p.pinned ? W.t('Dejar de fijar') : W.t('Fijar arriba'), icon: 'pin' } : null,
      c ? { value: 'mute', label: p.muted ? W.t('Activar avisos') : W.t('Silenciar avisos'), icon: 'sound' } : null,
      f ? { value: 'move', label: x.kind === 'work' ? W.t('Pasar a Amigos') : W.t('Pasar a Trabajo'), icon: x.kind === 'work' ? 'heart' : 'briefcase', gap: true } : null,
      f && !x.pending ? { value: 'team', label: W.t('Añadir a un equipo…'), icon: 'team' } : null,
      !x.team && talked ? { value: 'hide', label: W.t('Ocultar el chat'), icon: 'eye', gap: !f } : null,
      f ? { value: 'remove', label: W.t('Quitar de contactos'), icon: 'trash', destructive: true, gap: true } : null,
      !x.team ? { value: 'report', label: W.t('Denunciar…'), icon: 'flag', gap: !f } : null,
      !x.team ? { value: 'block', label: W.t('Bloquear'), icon: 'hand', destructive: true } : null
    ].filter(Boolean), { title: x.name, over: !W.Layout.desktop }).then(function (v) {
      if (!v) return;
      if (v === 'see') team(x.id);
      else if (v === 'invite') W.Invite.qrSheet({ team: x.id });
      else if (v === 'task') sendTask(x);
      else if (/^(move|team|remove)$/.test(v)) parts().contactDo(v, f, x.name);
      // Lo demás es del chat; sin él (o para denunciar y bloquear a un contacto con quien no se ha hablado), del contacto
      else if (c) chatScreen().act(v, c);
      else if (v === 'report') PE().reportSheet({ who: x.id, name: x.name, where: 'contacto' });
      else if (v === 'block') PE().blockConfirm(x.id, x.name);
    });
  }
  /** Una tarea tuya, a su chat (que se crea si hace falta) y sin tener que abrirlo antes */
  function sendTask(x) {
    chatScreen().pickTask().then(function (send) {
      if (!send) return;
      (x.chat ? Promise.resolve(x.chat.id) : C().ensureDm(x.id)).then(function (cid) {
        send(cid).then(function () { W.Toast.show({ text: W.t('Tarea enviada a {name}', { name: x.name }), icon: 'send', type: 'success' }); },
          // (Ya se ha avisado: en la conversación se puede volver a intentar)
          function () { chatScreen().open(cid); });
      }, function () { var b = PE().blocker(); W.Toast.show({ text: b ? b.title : W.t('No se pudo abrir el chat'), type: 'danger' }); });
    });
  }
  /** La persona o el equipo de un chat (para el menú de su conversación) */
  function of(c) {
    return entries().filter(function (x) { return x.chat && x.chat.id === c.id; })[0]
      || entry(c.type === 'team' ? c.sid : C().other(c), c.type === 'team', null, c);
  }

  /* ---------- Filas ---------- */
  function avatar(x, size) {
    if (x.team) return U.el('span.av.av-team', { style: { '--s': size + 'px' } }, [U.el('span.av-in', [U.icon((S().social.spaces[x.id] || {}).icon || 'team')])]);
    return W.Avatar.small(x.id, size, { name: x.name });
  }
  function mark(icon, label, cls) { return U.el('span.gn-mark', { attrs: { role: 'img', 'aria-label': label, title: label } }, [U.icon(icon, 'xs' + (cls ? ' ' + cls : ''))]); }
  function row(x) {
    var c = x.chat, un = !!c && C().unread(c), p = c ? C().prefs(c.id) : {}, at = x.talked ? c.last.t || c.lastAt : 0;
    var main = U.el('button.ct-row' + (c && c.id === S().ui.chat ? '.active' : '') + (un ? '.unread' : ''), { attrs: { type: 'button' } }, [
      avatar(x, 46),
      U.el('span.ct-row-main', [
        U.el('span.ct-row-top', [
          U.el('b', { text: x.name }),
          x.kind === 'work' && x.talked ? mark('briefcase', W.t('Trabajo')) : null,
          x.pending && x.talked ? mark('clock', W.t('Esperando su confirmación…')) : null,
          p.pinned ? mark('pin', W.t('Fijado')) : null,
          p.muted ? mark('sound', W.t('Sin avisos'), 'mute') : null,
          at ? U.el('small', { text: when(at) }) : null
        ]),
        U.el('span.ct-row-sub', [U.el('span', { text: about(x) }), un ? U.el('i.ct-dot', { attrs: { role: 'img', 'aria-label': W.t('Sin leer') } }) : null])
      ])
    ]);
    // (Con el menú ya abierto, el clic es el del dedo que se levanta después de mantener pulsado)
    main.addEventListener('click', function () { if (!W.Menu.isOpen()) open(x); });
    var n = x.team ? left(x.id) : 0, see = n ? W.t('{team}: {tasks} del equipo', { team: x.name, tasks: U.plural(n, 'tarea pendiente', 'tareas pendientes') }) : W.t('Ver el equipo «{name}»', { name: x.name });
    var item = U.el('div.gn-item' + (x.team ? '.team' : '') + (c && c.id === S().ui.chat ? '.active' : '') + (x.pending && !x.talked ? '.pending' : ''), { attrs: { 'data-id': x.id } }, [
      main,
      x.team ? U.el('button.gn-see' + (n ? '.some' : ''), { attrs: { type: 'button', 'aria-label': see, title: see }, on: { click: function () { team(x.id); } } }, [U.icon('tasks', 'sm'), n ? U.el('span', { text: n }) : null]) : null,
      W.Layout.desktop ? U.el('button.nav-icon.gn-more', { attrs: { type: 'button', 'aria-label': W.t('Opciones de {name}', { name: x.name }), title: W.t('Opciones') }, on: { click: function (e) { menu(x, e.currentTarget); } } }, [U.icon('dots')]) : null
    ]);
    // En el móvil, al mantener pulsado. El iPhone no lo avisa (`contextmenu`): se cuenta aquí, y vale lo primero que llegue
    var down = null, timer = null;
    var stop = function () { clearTimeout(timer); down = null; };
    var far = function (e) { if (down && Math.abs(e.clientX - down.clientX) + Math.abs(e.clientY - down.clientY) > 12) stop(); };
    var hold = function () {
      stop();
      // (Si la lista se ha redibujado con el dedo puesto, junto a la fila que se ve ahora)
      var now = item.isConnected || !shown ? item : U.$$('.gn-item', shown.rows).filter(function (el) { return el.dataset.id === x.id; })[0];
      if (now && !W.Menu.isOpen()) { W.Audio.vibrate([10]); menu(x, now); }
    };
    item.addEventListener('contextmenu', function (e) { e.preventDefault(); if (W.Layout.desktop) menu(x, e.clientX ? { x: e.clientX, y: e.clientY } : item); else hold(); });
    if (!W.Layout.desktop) {
      main.addEventListener('pointerdown', function (e) { stop(); if (e.pointerType === 'touch') { down = e; timer = setTimeout(hold, HOLD); } });
      main.addEventListener('pointermove', far);
      main.addEventListener('touchmove', function (e) { far(e.touches[0]); }, { passive: true });
      main.addEventListener('pointerup', function (e) { if (down && e.timeStamp - down.timeStamp >= HOLD) hold(); stop(); });
      ['pointercancel', 'pointerleave', 'touchend', 'touchcancel'].forEach(function (t) { main.addEventListener(t, stop); });
    }
    return item;
  }
  /** Alguien que quiere conectar contigo: se le dice que sí de un toque, como lo ha pedido (amigo o trabajo; luego se puede cambiar) */
  function request(k, r) {
    var work = r.kind === 'work', p = PE().profile(k) || {}, name = r.name || W.t('Alguien');
    var reply = function (yes) { return function (e) { U.$$('button', e.currentTarget.parentNode).forEach(function (b) { b.disabled = true; }); PE().answer(k, yes, r.kind).then(function () { W.Router.refresh(); }); }; };
    return U.el('div.gn-req', [
      W.Avatar.forProfile(p.uid ? p : { name: r.name }, 46),
      U.el('div.gn-req-main', [
        U.el('b', { text: name }),
        U.el('small', { text: (work ? W.t('Quiere conectar contigo (trabajo)') : W.t('Quiere ser tu amigo')) + (r.code ? ' · ' + r.code : '') }),
        U.el('div.gn-req-acts', [
          U.el('button.btn.xs.primary', { text: W.t('Conectar'), attrs: { 'aria-label': W.t('Conectar con {name}', { name: name }) }, on: { click: reply(true) } }),
          U.el('button.btn.xs.soft', { text: W.t('Rechazar'), attrs: { 'aria-label': W.t('Rechazar la solicitud de {name}', { name: name }) }, on: { click: reply(false) } })
        ])
      ]),
      U.el('button.nav-icon', { attrs: { 'aria-label': W.t('Opciones de {name}', { name: name }), title: W.t('Opciones') }, on: { click: function (e) { parts().personMenu(k, r.name || '', 'solicitud', e.currentTarget); } } }, [U.icon('dots')])
    ]);
  }

  /* ---------- Lista ---------- */
  var KINDS = [{ value: 'friend', label: W.t('Amigos') }, { value: 'work', label: W.t('Trabajo') }, { value: 'team', label: W.t('Equipos') }];
  function search(all, q) {
    var words = W.Parse.fold(q).split(/\s+/).filter(Boolean);
    var has = function (text) { text = W.Parse.fold(text); return words.every(function (w) { return text.indexOf(w) >= 0; }); };
    // Primero, a quien se llama así; después, los equipos en los que está y lo último que se ha dicho
    var named = all.filter(function (x) { return has(x.name + ' ' + (x.f ? x.f.code || '' : '')); });
    return named.concat(all.filter(function (x) {
      if (named.indexOf(x) >= 0) return false;
      var d = x.team ? PE().team(x.id) : null, mem = d ? d.members || {} : {};
      return has([x.name, x.talked ? x.chat.last.text : ''].concat(Object.keys(mem).map(function (k) { return mem[k]; })).join(' '));
    }));
  }
  /** En el buscador hay un código o un enlace: lo primero es usarlo */
  function invitation(inv) {
    var name = inv.name || '', code = inv.type === 'code';
    return U.el('div.gn-item', [U.el('button.ct-row.gn-inv', { attrs: { type: 'button' }, on: { click: function () {
      if (!code) { W.Invite.open(inv); ask(''); return; }
      PE().addByCode(inv.code, S().ui.peopleKind === 'work' ? 'work' : 'friend').then(function (sent) { if (sent) ask(''); });
    } } }, [
      U.el('span.gn-plus', [U.icon(inv.type === 'team' ? 'team' : 'plus')]),
      U.el('span.ct-row-main', [
        U.el('span.ct-row-top', [U.el('b', { text: code ? W.t('Añadir a {code}', { code: inv.code }) : inv.type === 'team' ? W.t('Unirme a «{name}»', { name: name }) : name ? W.t('Conectar con {name}', { name: name }) : W.t('Abrir la invitación') })]),
        U.el('span.ct-row-sub', [U.el('span', { text: code ? W.t('Le llegará una solicitud para conectar') : W.t('Has pegado su enlace de invitación') })])
      ])
    ])]);
  }
  var shown = null;   // { host, input, box, seg, kinds, rows, add } de la lista que se ve
  /** Cambia lo buscado (y lo que pone en el campo) */
  function ask(q) {
    S().ui.peopleQuery = q;
    if (!shown) return;
    if (shown.input.value !== q) shown.input.value = q;
    shown.box.classList.toggle('has-value', !!q);
    rows();
  }
  function build(host) {
    var input = U.el('input.input', { attrs: { type: 'search', placeholder: W.t('Buscar'), 'aria-label': W.t('Buscar personas y equipos'), enterkeyhint: 'search', autocomplete: 'off', spellcheck: 'false' } });
    input.value = S().ui.peopleQuery || '';
    var box = U.el('div.search.gn-search' + (input.value ? '.has-value' : ''), [U.icon('search'), input,
      U.el('button.clear', { attrs: { 'aria-label': W.t('Borrar búsqueda') }, on: { click: function () { ask(''); input.focus(); } } }, [U.icon('close')])]);
    shown = { host: host, input: input, box: box, seg: U.el('div.gn-seg'), kinds: '', rows: U.el('div.gn-rows') };
    input.addEventListener('input', function () { ask(input.value); });
    input.addEventListener('keydown', function (e) {
      var first = /** @type {any} */ (U.$('.ct-row', shown.rows));
      if (e.key === 'ArrowDown' && first) { e.preventDefault(); first.focus(); }
      // Intro abre el primero que sale (con el teclado del móvil, también lo cierra)
      else if (e.key === 'Enter' && input.value.trim() && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); if (first) { input.blur(); first.click(); } }
      else if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); ask(''); }
    });
    // Con el teclado: ↑ y ↓ entre las filas (y de la primera, al buscador)
    shown.rows.addEventListener('keydown', function (e) {
      var at = /** @type {any} */ (e.target).closest('.gn-item');
      if (!at || !/^(ArrowDown|ArrowUp|Home|End)$/.test(e.key)) return;
      var list = U.$$('.gn-item', shown.rows), i = list.indexOf(at), to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1);
      e.preventDefault();
      if (to < 0) { input.focus(); return; }
      if (list[to]) { U.$('.ct-row', list[to]).focus(); list[to].scrollIntoView({ block: 'nearest' }); }
    });
    U.clear(host);
    if (W.Layout.desktop) host.appendChild(U.el('div.ct-list-top', [U.el('h1', { text: W.t('Personas') }), addButton()]));
    host.appendChild(box); host.appendChild(shown.seg); host.appendChild(shown.rows);
  }
  /** Pinta la lista en su sitio. El buscador y los filtros se quedan: solo cambia lo que hay debajo */
  function list(host) {
    if (!shown || shown.host !== host || !host.contains(shown.rows)) { build(host); enter(); }
    rows();
  }
  /** Al entrar: el equipo que se acaba de abrir desde otro sitio y lo que haya en el buzón */
  function enter() {
    var st = S(), sid = st.ui.team;
    if (sid) { st.ui.team = null; setTimeout(function () { team(sid); }, 200); }
    if (Date.now() - (PE()._lastShown || 0) > 6000) { PE()._lastShown = Date.now(); setTimeout(function () { PE().poll(true); }, 60); }
  }
  var asked = {};
  /** Los datos de los equipos que faltan (quién está y qué les queda por hacer). Al llegar, la lista se vuelve a pintar */
  function loadTeams() {
    PE().teams().forEach(function (t) {
      if (PE().team(t.id) || Date.now() - (asked[t.id] || 0) < 30000) return;
      asked[t.id] = Date.now();
      PE().loadTeam(t.id).catch(function () { /* se ve sin ellos */ });
    });
  }
  function rows() {
    loadTeams();
    var all = entries(), kinds = KINDS.filter(function (k) { return all.some(function (x) { return x.kind === k.value; }); });
    // Filtrar tiene sentido con dos clases o más. Si ya no queda nadie de la elegida, salen todos
    var of = function (k) { return kinds.map(function (x) { return x.value; }).join() + ':' + k; };
    var q = (S().ui.peopleQuery || '').trim(), kind = kinds.length > 1 && kinds.some(function (k) { return k.value === S().ui.peopleKind; }) ? S().ui.peopleKind : 'all';
    if (shown.kinds !== of(kind)) {
      shown.kinds = of(kind);
      U.clear(shown.seg);
      if (kinds.length > 1) shown.seg.appendChild(W.UI.segmented([{ value: 'all', label: W.t('Todo') }].concat(kinds), kind, function (v) { S().ui.peopleKind = v; shown.kinds = of(v); rows(); }));
    }
    var host = shown.rows, put = function (node) { host.appendChild(node); }, head = function (text) { put(U.el('h2.gn-h', { text: text })); };
    var b = PE().blocker(), reqs = PE().requests(), rk = Object.keys(reqs).filter(function (k) { return kind === 'all' || kind === (reqs[k].kind === 'work' ? 'work' : 'friend'); });
    // Aún no hay nadie: en el móvil, «Añadir» está aquí mismo y se queda como está mientras no cambie lo que enseña
    var add1 = !all.length && !W.Layout.desktop && !q ? shown.add && shown.add.sign === sign() ? shown.add : { node: U.el('div.gn-panel', [/** @type {any} */ (U.el('p.gn-intro', { text: W.t('Comparte tu código o escribe el de otra persona. Tus contactos solo ven tu nombre y tu foto; nunca tus tareas.') }))].concat(addBody())), sign: sign() } : null;
    // (Sin nadie, no hay qué buscar)
    shown.box.hidden = !all.length && !q;
    if (add1 && add1 === shown.add && !b && !rk.length && host.children.length === 1 && host.firstChild === add1.node) return;
    shown.add = add1;
    W.UI.keepCaret(host, function () {
      U.clear(host);
      if (b && b.soft) put(U.el('div.gn-off', [W.UI.cell({ icon: 'cloud', title: b.title, sub: b.text, onTap: function () { PE().poll(true); } })]));
      if (q) {
        var inv = W.Invite.parse(q), found = search(all, q);
        if (inv) put(invitation(inv));
        found.forEach(function (x) { put(row(x)); });
        if (!inv && !found.length) put(U.el('div.gn-none', [U.el('p', { text: W.t('No hay nadie con «{q}».', { q: q }) }), U.el('button.btn.sm.soft', { on: { click: add } }, [U.icon('plus', 'sm'), W.t('Añadir a alguien')])]));
        return;
      }
      if (rk.length) { head(W.t('Solicitudes')); rk.forEach(function (k) { put(request(k, reqs[k])); }); }
      var seen = kind === 'all' ? all : all.filter(function (x) { return x.kind === kind; });
      var talked = seen.filter(function (x) { return x.talked; }), quiet = seen.filter(function (x) { return !x.talked && !x.pending; }), waiting = seen.filter(function (x) { return !x.talked && x.pending; });
      if (talked.length) { if (rk.length) head(W.t('Mensajes')); talked.forEach(function (x) { put(row(x)); }); }
      if (quiet.length) { if (talked.length || rk.length) head(W.t('Sin mensajes')); quiet.forEach(function (x) { put(row(x)); }); }
      if (waiting.length) { head(W.t('Esperando su confirmación')); waiting.forEach(function (x) { put(row(x)); }); }
      // (En el ordenador, «Añadir» está al lado)
      if (!all.length) put(add1 ? add1.node : U.el('div.gn-none', [U.el('p', { text: W.t('Aquí saldrán tus contactos y tus equipos, con vuestros mensajes.') })]));
    });
  }

  /* ---------- «Añadir» ---------- */
  function addButton() { return U.el('button.btn.sm.primary.gn-add', { attrs: { type: 'button', 'aria-label': W.t('Añadir a alguien'), title: W.t('Añadir a alguien') }, on: { click: add } }, [U.icon('plus', 'sm'), U.el('span', { text: W.t('Añadir') })]); }
  /** Tu código y tu enlace, los de otra persona y los equipos. `close`: cerrar la ventana al acabar (si está en una) */
  function addBody(close) {
    var st = S(), code = st.social.code || '…', done = close || function () { /* está en la pantalla */ };
    // Como amigo o de trabajo (de entrada, lo que se esté viendo en la lista)
    var kind = st.ui.peopleKind === 'work' ? 'work' : 'friend', kind2 = kind;
    var as = function (text, value, pick) { return U.el('div.gn-as', [U.el('span', { text: text }), W.UI.segmented([{ value: 'friend', label: W.t('Amigo') }, { value: 'work', label: W.t('Trabajo') }], value, pick, { mini: true })]); };
    var qr = U.el('div.gn-qr'), link = function () { return W.Invite.personLink(kind); };
    var draw = function () {
      U.clear(qr);
      if (window.qrcode) { qr.appendChild(W.Invite.qrNode(link(), { center: W.Avatar.me(40) })); return; }
      qr.appendChild(U.el('p.hint', { text: W.t('Preparando tu código…') }));
      W.Invite.loadQR().then(draw, function () { U.clear(qr); qr.appendChild(U.el('p.hint', { text: W.t('No se pudo crear el código QR.') })); });
    };
    draw();
    var me = U.el('section.gn-card.gn-me', [
      U.el('div.gn-me-top', [
        U.el('button.gn-me-av', { attrs: { type: 'button', 'aria-label': W.t('Editar perfil'), title: W.t('Editar perfil') }, on: { click: function () { done(); W.Profile.edit(function () { W.Router.refresh(); }); } } }, [W.Avatar.me(48)]),
        U.el('div.gn-me-who', [U.el('strong', { text: PE().myName() }),
          U.el('button.gn-code', { attrs: { type: 'button', 'aria-label': W.t('Copiar tu código, {code}', { code: code }), title: W.t('Copiar tu código') }, on: { click: function () { W.UI.copyText(code, W.t('Código copiado'), 'copy'); } } }, [U.el('span', { text: code }), U.icon('copy', 'xs')])])
      ]),
      qr,
      as(W.t('Quien lo use conectará contigo como'), kind, function (v) { kind = v; draw(); }),
      U.el('div.gn-acts', [
        U.el('button.btn.primary', { attrs: { type: 'button' }, on: { click: function () { W.Invite.share(link()); } } }, [U.icon('share', 'sm'), W.t('Compartir enlace')]),
        U.el('button.btn.ghost', { attrs: { type: 'button' }, on: { click: function () { W.Invite.copy(link()); } } }, [U.icon('copy', 'sm'), W.t('Copiar')])
      ]),
      U.el('button.link-btn.muted.gn-renew', { attrs: { type: 'button' }, text: W.t('Renovar mis enlaces de invitación'), on: { click: function () {
        W.Sheet.confirm({ title: W.t('¿Renovar tus enlaces?'), text: W.t('Los enlaces y QR que ya enviaste dejarán de conectar solos (quien los use te enviará una solicitud).'), ok: W.t('Renovar') }).then(function (yes) { if (yes) PE().renewInvites(); draw(); });
      } } })
    ]);
    var input = U.el('input.input', { attrs: { type: 'text', placeholder: W.t('Código o enlace'), 'aria-label': W.t('Código o enlace de invitación'), autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false' } });
    // Lo escrito a medias sigue ahí si la pantalla se vuelve a pintar o se cierra la ventana
    input.value = st.ui.drafts.code || '';
    input.addEventListener('input', function () { st.ui.drafts.code = input.value; });
    var clear = function () { st.ui.drafts.code = ''; input.value = ''; };
    var go = function () {
      var v = input.value.trim(), inv = W.Invite.parse(v);
      if (!v) { input.focus(); return; }
      if (inv && inv.type !== 'code') { clear(); done(); W.Invite.open(inv); return; }
      PE().addByCode(v, kind2).then(function (sent) { if (sent) { clear(); done(); } });
    };
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    var other = U.el('section.gn-card', [
      U.el('h3', { text: W.t('Con el código de otra persona') }),
      U.el('div.code-row', [input, U.el('button.btn.primary', { attrs: { type: 'button' }, text: W.t('Añadir'), on: { click: go } })]),
      as(W.t('Añadir como'), kind2, function (v) { kind2 = v; }),
      U.el('button.btn.soft', { attrs: { type: 'button' }, on: { click: function () { done(); W.Invite.scan(); } } }, [U.icon('scan', 'sm'), W.t('Escanear un código QR')]),
      U.el('p.hint', { text: W.t('También vale el enlace o el QR de un equipo.') })
    ]);
    var teams = U.el('section.gn-card', [
      U.el('h3', { text: W.t('Para trabajar juntos') }),
      U.el('button.btn.soft', { attrs: { type: 'button' }, on: { click: function () { done(); parts().newTeam(); } } }, [U.icon('team', 'sm'), W.t('Crear un equipo')]),
      U.el('p.hint', { text: W.t('Un chat, tareas en común y páginas del Cuaderno que editáis a la vez.') })
    ]);
    return [me, U.el('div.gn-col', [other, teams])];
  }
  function add() {
    // En el ordenador, sin ninguna conversación abierta, ya se está viendo al lado: se lleva el cursor a su campo
    var beside = /** @type {any} */ (W.Layout.desktop && document.querySelector('#screen-chats .gn-panel .code-row input'));
    if (beside) { beside.focus(); return; }
    var s = W.Sheet.open({ title: W.t('Añadir'), className: 'gn-sheet', body: [U.el('div.gn-panel', addBody(function () { s.close(); }))] });
  }
  var panelSign = '';
  function sign() { var p = S().getProfile() || {}; return [PE().myName(), S().social.code, p.avatar, (S().photo() || '').length, entries().length ? 1 : 0].join('|'); }
  /** Al lado de la lista, sin ninguna conversación abierta (ordenador) */
  function panel(host) {
    var some = entries().length > 0;
    panelSign = sign();
    host.appendChild(U.el('div.gn-home', [U.el('div.gn-home-in', [
      U.el('h2', { text: some ? W.t('Elige con quién hablar') : W.t('Trabaja con otras personas') }),
      U.el('p', { text: some ? W.t('O añade a alguien más: con tu código, con el suyo o con un enlace.') : W.t('Comparte tu código o escribe el de otra persona. Tus contactos solo ven tu nombre y tu foto; nunca tus tareas.') }),
      U.el('div.gn-panel', addBody())
    ])]));
  }

  W.PeopleHub = {
    on: on,
    entries: entries, list: list, panel: panel, add: add, team: team, left: left,
    /** ¿Ha cambiado algo de lo que enseña `panel` (tu nombre, tu foto, tu código)? */
    stale: function () { return panelSign !== sign(); },
    /** Menú de la conversación abierta */
    chatMenu: function (c, anchor) { menu(of(c), anchor); },
    /** Cabecera de la lista en el móvil */
    head: function () {
      var un = C().unreadCount(), n = PE().contacts().length, t = PE().teams().length;
      return W.UI.header({ title: W.t('Personas'), actions: [addButton()],
        sub: un ? U.plural(un, 'chat sin leer', 'chats sin leer') : [n ? U.plural(n, 'contacto', 'contactos') : '', t ? U.plural(t, 'equipo', 'equipos') : ''].filter(Boolean).join(' · ') || W.t('Contactos, equipos y mensajes') });
    },
    /** Falta algo para usarla (la cuenta, verificar el correo, activarla): lo explica en la pantalla y devuelve true */
    gate: function (root) { return parts().gate(root, W.UI.header({ title: W.t('Personas'), sub: W.t('Contactos, equipos y mensajes') })); }
  };
})(window.Whider);
