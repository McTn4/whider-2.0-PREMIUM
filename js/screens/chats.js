/**
 * WHIDER · Chats
 *
 * Ordenador: la lista a la izquierda y la conversación a la derecha.
 * Móvil: la lista y, al tocar, la conversación a pantalla completa.
 * En cada mensaje: responder, reaccionar, copiar, crear tarea, editar y borrar (los tuyos).
 * El botón + comparte una tarea, una página del Cuaderno o un ánimo.
 *
 * Con lo nuevo, esta es la pantalla de Personas entera: la lista es la de js/screens/people.js, con los contactos y los equipos.
 */
window.Whider = window.Whider || {};
window.Whider.Screens = window.Whider.Screens || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; }, C = function () { return W.Chat; };
  var unsub = null, unsubPeople = null, listEl = null, convEl = null, replyTo = null, editing = null, lastRendered = {};

  function openId() { return S().ui.chat || null; }
  function desk() { return W.Layout.desktop; }
  /** La lista de personas y equipos (js/screens/people.js), si se enseña */
  function hub() { return W.PeopleHub && W.PeopleHub.on() ? W.PeopleHub : null; }
  function fmtTime(ts) { var d = new Date(ts); return U.fmtTime(U.pad(d.getHours()) + ':' + U.pad(d.getMinutes())); }
  function when(m) { return m.t || m.at; }
  function dayLabel(ts) { var d = U.ymd(new Date(ts)), td = U.today(); return d === td ? W.t('Hoy') : d === U.addDays(td, -1) ? W.t('Ayer') : U.cap(U.fmtDay(d)); }
  function avatarFor(c, size) {
    if (c.type === 'team') return U.el('span.av.av-team', { style: { '--s': size + 'px' } }, [U.el('span.av-in', [U.icon((S().social.spaces[c.sid] || {}).icon || 'team')])]);
    return W.Avatar.small(C().other(c), size, { name: C().title(c) });
  }
  function statusText(c) {
    if (c.type === 'team') { var n = (c.memberIds || []).length; return U.plural(n, 'miembro', 'miembros'); }
    var p = W.People.profile(C().other(c));
    if (!p) return '';
    return p.updatedAt ? W.t('Activo {when}', { when: U.fmtRel(p.updatedAt - Date.now()) }) : '';
  }

  /* ---------- Lista ---------- */
  function drawList() {
    if (!listEl) return;
    if (hub()) { hub().list(listEl); return; }
    U.clear(listEl);
    var chats = C().list(), sel = openId();
    var head = U.el('div.ct-list-top', [
      U.el('strong', { text: W.t('Chats') }),
      U.el('button.nav-icon', { attrs: { 'aria-label': W.t('Nuevo chat'), title: W.t('Nuevo chat') }, on: { click: function (e) { newChat(e.currentTarget); } } }, [U.icon('edit')])
    ]);
    if (desk()) listEl.appendChild(head);
    if (!chats.length) {
      listEl.appendChild(U.el('div.ct-empty', [U.el('span.es-art', [U.icon('chat')]), U.el('strong', { text: W.t('Aún no hay chats') }),
        U.el('p', { text: W.People.contacts().length ? W.t('Escribe a uno de tus contactos o a tu equipo.') : W.t('Añade a tus amigos o a tu equipo con un enlace o un código QR.') }),
        U.el('button.btn.sm.primary', { on: { click: function (e) { if (W.People.contacts().length || W.People.teams().length) newChat(e.currentTarget); else W.Router.go('friends'); } } }, [U.icon(W.People.contacts().length ? 'edit' : 'users', 'sm'), W.People.contacts().length ? W.t('Nuevo chat') : W.t('Añadir personas')])]));
      return;
    }
    chats.forEach(function (c) {
      var un = C().unread(c), p = C().prefs(c.id), at = (c.last && c.last.t) || c.lastAt;
      var row = U.el('button.ct-row' + (c.id === sel ? '.active' : '') + (un ? '.unread' : ''), { attrs: { type: 'button' } }, [
        avatarFor(c, 46),
        U.el('span.ct-row-main', [
          U.el('span.ct-row-top', [U.el('b', { text: C().title(c) }), p.pinned ? U.icon('pin', 'xs') : null, p.muted ? U.icon('sound', 'xs mute') : null, U.el('small', { text: at ? (U.ymd(new Date(at)) === U.today() ? fmtTime(at) : U.fmtShort(U.ymd(new Date(at)))) : '' })]),
          U.el('span.ct-row-sub', [U.el('span', { text: c.last ? (c.last.by === C().me() ? W.t('Tú: {text}', { text: c.last.text }) : c.type === 'team' ? (c.last.name || '').split(' ')[0] + ': ' + c.last.text : c.last.text) : W.t('Empieza la conversación') }), un ? U.el('i.ct-dot') : null])
        ])
      ]);
      row.addEventListener('click', function () { openChat(c.id); });
      row.addEventListener('contextmenu', function (e) { e.preventDefault(); chatMenu(c, row); });
      listEl.appendChild(row);
    });
  }
  function chatMenu(c, anchor) {
    if (hub()) { hub().chatMenu(c, anchor); return; }
    var p = C().prefs(c.id);
    W.Menu.open(anchor, [
      { value: 'pin', label: p.pinned ? W.t('Dejar de fijar') : W.t('Fijar arriba'), icon: 'pin' },
      { value: 'mute', label: p.muted ? W.t('Activar avisos') : W.t('Silenciar avisos'), icon: 'sound' },
      { value: 'read', label: W.t('Marcar como leído'), icon: 'check' },
      c.type === 'dm' ? { value: 'hide', label: W.t('Ocultar el chat'), icon: 'eye', gap: true } : null,
      c.type === 'dm' ? { value: 'report', label: W.t('Denunciar…'), icon: 'flag' } : null,
      c.type === 'dm' ? { value: 'block', label: W.t('Bloquear'), icon: 'hand', destructive: true } : null
    ].filter(Boolean), { title: C().title(c) }).then(function (v) { chatDo(v, c); });
  }
  /** Lo elegido en el menú de un chat */
  function chatDo(v, c) {
    var p = C().prefs(c.id), who = C().other(c);
    if (v === 'report') { W.People.reportSheet({ who: who, name: C().title(c), where: 'chat ' + c.id }); return; }
    if (v === 'block') { W.People.blockConfirm(who, C().title(c)).then(function (ok) { if (ok && openId() === c.id) openChat(null); drawList(); }); return; }
    if (v === 'pin') C().setPrefs(c.id, { pinned: !p.pinned });
    else if (v === 'mute') C().setPrefs(c.id, { muted: !p.muted });
    else if (v === 'read') C().markRead(c.id);
    else if (v === 'hide') {
      C().hide(c.id); if (openId() === c.id) openChat(null);
      W.Toast.show({ text: W.PeopleHub.on() ? W.t('Chat oculto. Volverá con el próximo mensaje.') : W.t('Chat oculto. Volverá a la lista con el próximo mensaje.'), icon: 'eye', action: { label: W.t('Deshacer'), fn: function () { C().setPrefs(c.id, { hidden: 0 }); drawList(); } } });
    }
    drawList();
  }
  function newChat(anchor) {
    var people = W.People.contacts(), teams = W.People.teams();
    var opts = people.map(function (f) { return { value: 'u:' + f.uid, label: f.name || W.t('Contacto'), icon: f.kind === 'work' ? 'briefcase' : 'user', desc: f.pending ? W.t('Pendiente de confirmar') : (f.kind === 'work' ? W.t('Trabajo') : W.t('Amigo')) }; })
      .concat(teams.map(function (t) { return { value: 't:' + t.id, label: t.name, icon: 'team', desc: W.t('Chat del equipo') }; }));
    if (!opts.length) { W.Router.go('friends'); return; }
    W.Sheet.choose({ title: W.t('Nuevo chat'), options: opts }).then(function (v) {
      if (!v) return;
      C().openChat(v.indexOf('u:') === 0 ? { uid: v.slice(2) } : { team: v.slice(2) });
    });
    void anchor;
  }

  /* ---------- Conversación ---------- */
  function openChat(cid) {
    S().ui.chat = cid;
    replyTo = null; editing = null;
    if (desk()) { drawList(); drawConv(); }
    else { W.Router.refresh(); W.Router.animate(cid ? 'push' : 'pop'); }
  }
  function bubble(c, m, prev) {
    var mine = m.by === C().me(), grouped = prev && prev.by === m.by && m.at - prev.at < 5 * 60000 && !m.reply;
    var body = U.el('div.ct-bubble' + (mine ? '.mine' : '') + (m.del ? '.deleted' : ''));
    if (c.type === 'team' && !mine && !grouped) body.appendChild(U.el('span.ct-author', { text: m.name || W.t('Alguien') }));
    var cited = m.reply && C().messages(c.id).filter(function (x) { return x.id === m.reply.id; })[0];
    if (m.reply) body.appendChild(U.el('button.ct-quote', { attrs: { type: 'button' }, on: { click: function () { var t = convEl && convEl.querySelector('[data-mid="' + m.reply.id + '"]'); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('flash'); setTimeout(function () { t.classList.remove('flash'); }, 1100); } } } }, [U.el('b', { text: m.reply.name || '' }), U.el('span', { text: cited && cited.del ? C().preview(cited) : m.reply.text || '' })]));
    if (m.del) body.appendChild(U.el('span.ct-text.muted', { text: W.t('Mensaje eliminado') }));
    else if (m.kind === 'task' && m.ref) body.appendChild(taskCard(m));
    else if (m.kind === 'page' && m.ref) body.appendChild(pageCard(c, m));
    else if (m.kind === 'cheer') body.appendChild(U.el('span.ct-cheer', [U.icon('send', 'sm'), U.el('span', { text: m.text })]));
    if (!m.del && m.text && m.kind !== 'cheer') body.appendChild(U.el('span.ct-text', { text: m.text }));
    var meta = U.el('span.ct-meta', [m.failed ? W.t('Sin enviar: toca para reintentar') + ' · ' : m.edited && !m.del ? W.t('editado') + ' · ' : '', fmtTime(when(m)), mine ? (m.pending ? U.icon('clock', 'xs') : m.failed ? U.icon('alert', 'xs') : U.icon('check', 'xs')) : null]);
    body.appendChild(meta);
    var reacts = m.react ? Object.keys(m.react).reduce(function (acc, k) { acc[m.react[k]] = (acc[m.react[k]] || 0) + 1; return acc; }, {}) : null;
    var row = U.el('div.ct-msg' + (mine ? '.mine' : '') + (grouped ? '.grouped' : ''), { attrs: { 'data-mid': m.id } }, [
      !mine && c.type === 'team' ? (grouped ? U.el('span.ct-av-gap') : W.Avatar.small(m.by, 30, { name: m.name })) : null,
      U.el('div.ct-col', [body, reacts && Object.keys(reacts).length ? U.el('div.ct-reacts', Object.keys(reacts).map(function (k) {
        var r = C().REACTIONS.filter(function (x) { return x.id === k; })[0]; if (!r) return null;
        var mineR = m.react[C().me()] === k;
        return U.el('button.ct-react' + (mineR ? '.on' : ''), { attrs: { type: 'button', title: r.label }, on: { click: function () { C().react(c.id, m.id, k); } } }, [U.icon(r.icon, 'xs'), reacts[k] > 1 ? String(reacts[k]) : null]);
      })) : null])
    ]);
    if (m.failed) row.addEventListener('click', function () { C().retry(c.id, m.id); });
    var t0 = null;
    var menu = function () {
      clearTimeout(t0);
      // (Si la conversación se ha redibujado con el dedo puesto, junto al mensaje que se ve ahora)
      var at = body.isConnected ? body : convEl && convEl.querySelector('[data-mid="' + m.id + '"] .ct-bubble');
      if (at && !m.del && !m.pending && !W.Menu.isOpen()) { W.Audio.vibrate([10]); msgMenu(c, m, at); }
    };
    row.addEventListener('contextmenu', function (e) { e.preventDefault(); menu(); });
    body.addEventListener('dblclick', function () { if (!m.del && !m.pending) { C().react(c.id, m.id, 'like'); } });
    if (!desk()) {
      // El iPhone no avisa (`contextmenu`) de que se mantiene pulsado: se cuenta aquí, y vale lo primero que llegue. El dedo nunca está
      // quieto del todo; y si el móvil se atasca mientras se pulsa, al levantarlo vale el tiempo que ha estado puesto de verdad.
      // Si llega un mensaje y la conversación se redibuja con el dedo puesto, aquí solo siguen llegando los avisos «touch»
      var down = null, HOLD = 480;
      var stop = function () { clearTimeout(t0); down = null; };
      var far = function (e) { if (down && Math.abs(e.clientX - down.clientX) + Math.abs(e.clientY - down.clientY) > 12) stop(); };
      body.addEventListener('pointerdown', function (e) { stop(); if (e.pointerType === 'touch') { down = e; t0 = setTimeout(menu, HOLD); } });
      body.addEventListener('pointermove', far);
      body.addEventListener('touchmove', function (e) { far(e.touches[0]); }, { passive: true });
      body.addEventListener('pointerup', function (e) { if (down && e.timeStamp - down.timeStamp >= HOLD) menu(); stop(); });
      ['pointercancel', 'pointerleave', 'touchend', 'touchcancel'].forEach(function (ev) { body.addEventListener(ev, stop); });
    }
    return row;
  }
  function taskCard(m) {
    var t = m.ref;
    return U.el('div.ct-card', [U.el('span.ct-card-ic', [U.icon('tasks')]), U.el('span.ct-card-main', [U.el('b', { text: t.text || W.t('Tarea') }), U.el('small', { text: t.date ? U.cap(U.fmtDay(t.date)) + (t.time ? ' · ' + U.fmtTime(t.time) : '') : W.t('Sin fecha') })]),
      m.by !== C().me() ? U.el('button.btn.xs.soft', { text: W.t('Añadir'), on: { click: function (e) {
        e.stopPropagation();
        W.State.addTask({ text: String(t.text || W.t('Tarea')).slice(0, 200), date: t.date || null, time: t.time || null, highlight: t.highlight || 'none', warn: W.State.settings.defaultWarn, notes: W.t('De {name} (chat)', { name: m.name || W.t('un contacto') }) });
        W.Toast.show({ text: W.t('Añadida a tus tareas'), icon: 'check', type: 'success' });
      } } }) : null]);
  }
  function pageCard(c, m) {
    var pg = m.ref, own = !!pg.team && pg.team === c.sid;   // una página del equipo de este chat: no viene una copia, la tienen todos
    var here = function () { var p = W.Pages.get(pg.id); return p && !p.trash ? p : null; }, local = here();
    return U.el('div.ct-card', [U.el('span.ct-card-ic', [U.icon(pg.icon || 'page')]), U.el('span.ct-card-main', [U.el('b', { text: pg.title || W.t('Página') }), U.el('small', { text: own || (local && local.team) ? W.t('Página del equipo') : local ? W.t('En tu Cuaderno') : W.t('Copia para tu Cuaderno') })]),
      U.el('button.btn.xs.soft', { text: own || local ? W.t('Abrir') : W.t('Guardar copia'), on: { click: function (e) {
        e.stopPropagation();
        // (Se mira otra vez: puede haber llegado, o haberse borrado, después de pintar el mensaje)
        if (here()) { W.Notes.openPage(pg.id); return; }
        var btn = e.currentTarget, sorry = function (text) { btn.disabled = false; W.Toast.show({ text: text, icon: 'alert' }); };
        btn.disabled = true;
        if (own) {
          W.PageSync.now().then(function () {
            btn.disabled = false;
            if (here()) W.Notes.openPage(pg.id);
            else sorry(navigator.onLine === false ? W.t('Esta página aún no ha llegado. Inténtalo con conexión.') : W.t('Esta página aún no ha llegado, o ya no está en el equipo.'));
          });
          return;
        }
        C().pageOf(c.id, m.id).then(function (got) {
          btn.disabled = false;
          var np = W.Pages.create({ title: got.title || W.t('Página compartida'), icon: got.icon || 'page', blocks: W.Pages.fromShare(got) });
          W.Toast.show({ text: W.t('Guardada en tu Cuaderno'), icon: 'notebook', type: 'success' });
          W.Notes.openPage(np.id);
        }, function () { sorry(W.t('No se ha podido traer la página. Inténtalo con conexión.')); });
      } } })]);
  }
  function msgMenu(c, m, anchor) {
    var mine = m.by === C().me();
    var items = m.failed ? [{ value: 'retry', label: W.t('Reintentar'), icon: 'refresh' }] : [{ value: 'reply', label: W.t('Responder'), icon: 'reply' }];
    if (!m.failed) C().REACTIONS.forEach(function (r, i) { items.push({ value: 'r:' + r.id, label: r.label, icon: r.icon, gap: i === 0, on: m.react && m.react[C().me()] === r.id }); });
    items.push({ value: 'copy', label: W.t('Copiar'), icon: 'copy', gap: true });
    if (m.text) items.push({ value: 'task', label: W.t('Crear una tarea'), icon: 'tasks' });
    if (mine && m.kind === 'text') items.push({ value: 'edit', label: W.t('Editar'), icon: 'edit' });
    if (mine) items.push({ value: 'del', label: W.t('Eliminar'), icon: 'trash', destructive: true });
    if (!mine) items.push({ value: 'report', label: W.t('Denunciar el mensaje…'), icon: 'flag', gap: true });
    W.Menu.open(anchor, items).then(function (v) {
      if (!v) return;
      if (v === 'reply') { replyTo = m; editing = null; drawComposer(c); }
      else if (v === 'retry') C().retry(c.id, m.id);
      else if (v.indexOf('r:') === 0) C().react(c.id, m.id, v.slice(2));
      else if (v === 'copy') W.UI.copyText(m.text || (m.ref && (m.ref.text || m.ref.title)) || '', W.t('Copiado'));
      else if (v === 'task') W.Editor.open(null, { text: String(m.text).slice(0, 200) });
      else if (v === 'edit') { editing = m; replyTo = null; drawComposer(c); }
      else if (v === 'del') W.Sheet.confirm({ title: W.t('¿Eliminar el mensaje?'), text: m.failed ? W.t('No llegó a enviarse: solo está en este dispositivo.') : W.t('Se borra para todos.'), ok: W.t('Eliminar'), danger: true }).then(function (ok) { if (ok) C().remove(c.id, m.id); });
      else if (v === 'report') W.People.reportSheet({ who: m.by, name: m.name || '', where: 'chat ' + c.id + ' · mensaje ' + m.id, excerpt: m.text || '' });
    });
  }
  var composerHost = null, msgsHost = null;
  /*
   * El sitio de la lista se cuenta desde abajo: encoge al salir el teclado, al responder o al escribir varias líneas, y los últimos
   * mensajes se quedaban detrás del campo.
   */
  var below = 0, tall = 0;
  function markPlace() { tall = msgsHost.clientHeight; below = Math.max(0, msgsHost.scrollHeight - msgsHost.scrollTop - tall); }
  function keepPlace(host) {
    var watch = window.ResizeObserver && new ResizeObserver(function () {
      if (host !== msgsHost) return;
      tall = host.clientHeight;
      host.scrollTop = host.scrollHeight - tall - below;
    });
    if (watch) watch.observe(host);
    // (Con el alto recién cambiado no se apunta: el sitio que vale es el de antes, y ahora se vuelve a él)
    host.addEventListener('scroll', function () { if (host === msgsHost && (!watch || host.clientHeight === tall)) markPlace(); }, { passive: true });
  }
  function drawMessages(c, keepBottom) {
    if (!msgsHost) return;
    var wasBottom = keepBottom || below < 80;
    var prevH = msgsHost.scrollHeight, prevTop = msgsHost.scrollTop;
    U.clear(msgsHost);
    var list = C().messages(c.id);
    if (list.length >= 40) msgsHost.appendChild(U.el('button.ct-older', { text: W.t('Ver mensajes anteriores'), on: { click: function () { C().loadMsgs(c.id, true).then(function () { drawMessages(c); }); } } }));
    if (!list.length) msgsHost.appendChild(U.el('div.ct-hello', [avatarFor(c, 72), U.el('strong', { text: C().title(c) }), U.el('p', { text: c.type === 'team' ? W.t('El chat de vuestro equipo. Compartid tareas y páginas con el +.') : W.t('Escribe el primer mensaje. Con el + compartes tareas y páginas.') })]));
    var lastDay = null;
    list.forEach(function (m, i) {
      var day = U.ymd(new Date(when(m)));
      if (day !== lastDay) { msgsHost.appendChild(U.el('div.ct-day', [U.el('span', { text: dayLabel(when(m)) })])); lastDay = day; }
      msgsHost.appendChild(bubble(c, m, i ? list[i - 1] : null));
    });
    if (wasBottom) msgsHost.scrollTop = msgsHost.scrollHeight;
    else msgsHost.scrollTop = prevTop + (msgsHost.scrollHeight - prevH > 0 && prevTop < 50 ? msgsHost.scrollHeight - prevH : 0);
    lastRendered[c.id] = list.length;
    markPlace();
  }
  function drawComposer(c) {
    if (!composerHost) return;
    U.clear(composerHost);
    var ta = U.el('textarea.ct-input', { attrs: { rows: '1', maxlength: '4000', placeholder: c.type === 'team' ? W.t('Mensaje al equipo') : W.t('Mensaje'), 'aria-label': W.t('Escribe un mensaje'), enterkeyhint: 'send',
      title: desk() ? W.t('Intro: enviar · Mayús + Intro: salto de línea') : null } });
    var drafts = S().ui.drafts, key = 'chat:' + c.id;
    ta.value = editing ? editing.text : (drafts[key] || '');
    var grow = function () { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; };
    var submit = function () {
      var v = ta.value.trim(); if (!v) return;
      // Si escribías (Intro), sigues escribiendo: el campo nuevo recoge el foco (y el teclado del móvil no se cierra)
      var typing = document.activeElement === ta;
      if (editing) {
        var was = editing;
        editing = null;
        C().edit(c.id, was.id, v).then(function (saved) {
          if (saved || openId() !== c.id || replyTo || editing || drafts[key]) return;
          editing = Object.assign({}, was, { text: v }); drawComposer(c);
        });
      }
      else { C().send(c.id, { text: v, reply: replyTo }).catch(function () {}); replyTo = null; }
      ta.value = ''; drafts[key] = ''; grow(); drawComposer(c);
      var f = composerHost.querySelector('.ct-input'); if (f && (desk() || typing)) f.focus();
    };
    ta.addEventListener('input', function () { if (!editing) drafts[key] = ta.value; grow(); });
    // Intro envía (en el móvil, la tecla «Enviar» del teclado); Mayús + Intro hace un salto de línea. Mientras se
    // compone una letra (un acento, un idioma con IME), Intro es del teclado y no envía.
    var shiftEnter = false;
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') shiftEnter = W.UI.shiftEnter(e);
      if (e.key === 'Enter' && !shiftEnter && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); submit(); }
      else if (e.key === 'Escape' && (replyTo || editing)) { e.preventDefault(); replyTo = null; editing = null; drawComposer(c); }
      e.stopPropagation();
    });
    // Teclados del móvil que no dicen qué tecla es (código 229): el salto de línea que iban a escribir, envía
    ta.addEventListener('beforeinput', function (e) {
      if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') return;
      if (shiftEnter) { shiftEnter = false; return; }
      e.preventDefault(); submit();
    });
    var bar = null;
    if (replyTo || editing) {
      var x = replyTo || editing;
      bar = U.el('div.ct-replybar', [U.icon(replyTo ? 'reply' : 'edit', 'sm'), U.el('span', [U.el('b', { text: replyTo ? W.t('Respondiendo a {name}', { name: x.by === C().me() ? W.t('ti') : x.name || W.t('alguien') }) : W.t('Editando') }), U.el('small', { text: C().preview(x) })]),
        U.el('button.circle-btn', { attrs: { 'aria-label': W.t('Cancelar') }, on: { click: function () { replyTo = null; editing = null; drawComposer(c); } } }, [U.icon('close')])]);
    }
    composerHost.appendChild(U.el('div.ct-compose', [bar,
      U.el('div.ct-compose-row', [
        U.el('button.ct-plus', { attrs: { type: 'button', 'aria-label': W.t('Compartir'), title: W.t('Compartir una tarea, una página o un ánimo') }, on: { click: function (e) { attach(c, e.currentTarget); } } }, [U.icon('plus')]),
        ta,
        U.el('button.ct-send', { attrs: { type: 'button', 'aria-label': editing ? W.t('Guardar') : W.t('Enviar') }, on: { click: submit } }, [U.icon(editing ? 'check' : 'send')])
      ])]));
    grow();
    if (replyTo || editing) U.focusLater(function () { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 30);
  }
  /** Elegir una de tus tareas pendientes para enviarla: la función que la envía a un chat o, si no se elige ninguna, null */
  function pickTask() {
    var tasks = W.State.tasks.filter(function (t) { return !t.done; }).sort(W.State.compareDeadline).slice(0, 40);
    if (!tasks.length) { W.Toast.show({ text: W.t('No tienes tareas pendientes'), icon: 'info' }); return Promise.resolve(null); }
    return W.Sheet.choose({ title: W.t('Compartir una tarea'), options: tasks.map(function (t) { return { value: t.id, label: t.text, icon: 'tasks', desc: t.date ? U.cap(U.fmtDay(t.date)) : W.t('Sin fecha') }; }) }).then(function (id) {
      var t = id && W.State.find(id); if (!t) return null;
      var ref = { text: t.text, date: t.date || null, time: t.time || null, highlight: t.highlight || 'none' };
      return function (cid) { return C().send(cid, { kind: 'task', text: '', ref: ref }); };
    });
  }
  function attach(c, anchor) {
    W.Menu.open(anchor, [{ value: 'task', label: W.t('Compartir una tarea'), icon: 'tasks' }, { value: 'page', label: W.t('Compartir una página'), icon: 'page' }, { value: 'cheer', label: W.t('Enviar un ánimo'), icon: 'send' }]).then(function (v) {
      if (v === 'task') pickTask().then(function (send) { if (send) send(c.id).catch(function () {}); });
      else if (v === 'page') {
        var pages = W.Pages.recent(30);
        if (!pages.length) { W.Toast.show({ text: W.t('Tu Cuaderno está vacío'), icon: 'info' }); return; }
        W.Sheet.choose({ title: W.t('Compartir una página'), options: pages.map(function (p) { return { value: p.id, label: W.Pages.title(p), icon: p.icon || 'page', desc: p.team ? W.t('Página del equipo') : '' }; }) }).then(function (id) {
          if (id) W.PageSync.refresh(id).then(function () { sharePage(c, id); });
        });
      } else if (v === 'cheer') {
        W.Menu.open(anchor, W.People.CHEERS.map(function (t) { return { value: t, label: t, icon: 'send' }; })).then(function (t) { if (t) C().send(c.id, { kind: 'cheer', text: t }).catch(function () {}); });
      }
    });
  }
  /** Comparte una página: en el chat de su propio equipo, para abrirla; en los demás, una copia. Lo que no puede ir en ella, se dice */
  function sharePage(c, id) {
    var p = W.Pages.get(id), left = 0; if (!p) return;
    var ref = { id: p.id, title: W.Pages.title(p), icon: p.icon || 'page', team: p.team || null };
    if (!p.team || p.team !== c.sid) {
      var copy = W.Pages.forShare(id);
      // (Cada persona del chat la descarga entera)
      if (copy.b.length > 200000) {
        W.Toast.show({ text: W.t('«{name}» es demasiado larga para enviarla en un chat. En el menú de la página puedes exportarla a Markdown y enviarla como archivo.', { name: W.Pages.title(p) }), type: 'danger', icon: 'alert', duration: 7000 });
        return;
      }
      ref.b = copy.b; ref.md = copy.md; left = copy.left;
    }
    C().send(c.id, { kind: 'page', text: '', ref: ref }).then(function () {
      if (left) W.Toast.show({ text: W.t('Compartida. Las fotos, los archivos y las subpáginas no van en la copia.'), icon: 'info', duration: 6000 });
    }, function () { /* ya avisado */ });
  }
  var headEl = null;
  function buildHead(c) {
    return U.el('div.ct-head', [
      desk() ? null : U.el('button.nav-btn.back', { attrs: { 'aria-label': hub() ? W.t('Personas') : W.t('Chats') }, on: { click: function () { openChat(null); } } }, [U.icon('back'), U.el('span', { text: hub() ? W.t('Personas') : W.t('Chats') })]),
      avatarFor(c, 38),
      U.el('div.ct-head-t', [U.el('strong', { text: C().title(c) }), U.el('small', { text: statusText(c) })]),
      c.type === 'team' ? U.el('button.nav-icon', { attrs: { 'aria-label': W.t('Ver el equipo'), title: W.t('Ver el equipo') }, on: { click: function () { if (hub()) { hub().team(c.sid); return; } W.State.ui.peopleTab = 'teams'; W.State.ui.team = c.sid; W.Router.go('friends'); } } }, [U.icon('team')]) : null,
      U.el('button.nav-icon', { attrs: { 'aria-label': W.t('Opciones del chat'), title: W.t('Opciones') }, on: { click: function (e) { chatMenu(c, e.currentTarget); } } }, [U.icon('dots')])
    ]);
  }
  /** Ha llegado un mensaje al chat abierto (o ha cambiado alguno) */
  function newMessages() {
    var c = openId() && C().get(openId());
    if (c && msgsHost && msgsHost.isConnected) drawMessages(c);
  }
  /** Al llegar los perfiles de los contactos: sus personajes en la lista, la cabecera y el chat del equipo */
  function onProfiles() {
    if (S().activeScreen !== 'chats') return;
    if (listEl && listEl.isConnected) drawList();
    var c = openId() ? C().get(openId()) : null;
    if (!c) return;
    if (headEl && headEl.isConnected) { var h = buildHead(c); headEl.parentNode.replaceChild(h, headEl); headEl = h; }
    if (c.type === 'team' && msgsHost && msgsHost.isConnected) drawMessages(c);
  }
  function drawConv() {
    if (!convEl) return;
    U.clear(convEl);
    var cid = openId(), c = cid ? C().get(cid) : null;
    // En el móvil, la conversación ocupa toda la pantalla (sin la barra de abajo)
    document.body.classList.toggle('chat-open', !desk() && !!c);
    C().setOpen(c ? cid : null);
    if (!c) {
      if (desk() && hub()) hub().panel(convEl);
      else if (desk()) convEl.appendChild(U.el('div.ct-none', [U.el('span.es-art', [U.icon('chat')]), U.el('strong', { text: W.t('Elige un chat') }), U.el('p', { text: W.t('O empieza uno nuevo con tus contactos o con tu equipo.') })]));
      return;
    }
    headEl = buildHead(c);
    msgsHost = U.el('div.ct-msgs', { attrs: { role: 'log', 'aria-live': 'polite' } });
    composerHost = U.el('div.ct-compose-host');
    convEl.appendChild(headEl); convEl.appendChild(msgsHost); convEl.appendChild(composerHost);
    drawComposer(c); drawMessages(c, true); keepPlace(msgsHost);
    if (desk()) { var ta = composerHost.querySelector('.ct-input'); if (ta) setTimeout(function () { ta.focus(); }, 30); }
  }

  /** La lista de personas en el móvil. Al repintar solo cambian la cabecera y las filas: el buscador se queda como está */
  function mobileHub(root, full) {
    var h = hub().head(), inner = root.querySelector('.inner'), y = S().ui.peopleY || 0;
    if (!full && listEl && inner && inner.contains(listEl) && !W.UI.arriving() && !inner.querySelector('.arriving')) {
      root.replaceChild(h.nav, root.firstChild);
      inner.replaceChild(h.lt, inner.firstChild);
    } else {
      listEl = U.el('div.ct-list.mobile.gn');
      W.UI.mount(root, h, [listEl]);
    }
    drawList();
    S().ui.peopleY = 0;
    if (y && !full) root.scrollTop = y;
    if (full) C().refreshList();
  }
  /** Ha cambiado la lista (un mensaje, una solicitud, un equipo): en el móvil, también lo que dice la cabecera */
  function onList() {
    drawList();
    if (!hub() || S().activeScreen !== 'chats') return;
    if (!desk() && !openId()) W.Router.refresh();
    var c = openId() ? C().get(openId()) : null;
    if (c && headEl && headEl.isConnected) W.UI.keepCaret(headEl.parentNode, function () { var x = buildHead(c); headEl.parentNode.replaceChild(x, headEl); headEl = x; });
  }

  /* ---------- Pantalla ---------- */
  W.Screens.chats = {
    get title() { return hub() ? W.t('Personas') : W.t('Chats'); },
    // Lo que usa la lista de personas: abrir una conversación, lo del menú de un chat y elegir una tarea para enviarla
    open: openChat, act: chatDo, pickTask: pickTask,
    back: function () { if (!desk() && openId()) { openChat(null); return true; } return false; },
    // (En el ordenador, con lo nuevo, al volver a pulsar «Personas» se cierra la conversación y queda «Añadir» al lado)
    reset: function () { if ((!desk() || hub()) && openId()) { openChat(null); return true; } return false; },
    render: function (root, full) {
      if (!unsub) unsub = C().subscribe(function (r, cid) {
        if (S().activeScreen !== 'chats') return;
        if (r === 'list' || r === 'error') W.UI.afterPress(onList);
        if (r === 'msgs' && cid && cid === openId()) W.UI.afterPress(newMessages);
      });
      if (!unsubPeople) unsubPeople = W.People.subscribe(function (r) {
        if (r === 'profiles') W.UI.afterPress(onProfiles);
        // La lista de personas tiene también las solicitudes, los equipos y lo que les queda por hacer
        else if (hub() && S().activeScreen === 'chats' && /^(requests|team|tasks|blocked|error)$/.test(r)) W.UI.afterPress(onList);
      });
      if (hub() && hub().gate(root)) { listEl = convEl = null; C().setOpen(null); document.body.classList.remove('chat-open'); return; }
      var b = W.People.blocker();
      if (b && !b.soft) {
        listEl = convEl = null;
        var head = W.UI.header({ title: W.t('Chats') });
        W.UI.mount(root, head, [U.el('div.group', [W.UI.empty('users', b.title, b.text, b.id === 'guest' && W.Auth.configured() ? U.el('button.btn.sm.primary', { on: { click: function () { W.AuthScreen.open(); } } }, [U.icon('user', 'sm'), W.t('Iniciar sesión')]) : null)])]);
        return;
      }
      if (desk()) {
        var shell = root.querySelector('.ct-shell');
        if (!shell || full) {
          U.clear(root);
          listEl = U.el('aside.ct-list');
          convEl = U.el('section.ct-conv');
          root.appendChild(U.el('div.ct-shell', [listEl, convEl]));
          drawList(); drawConv();
          C().refreshList();
        } else {
          drawList();
          var c0 = openId() && C().get(openId());
          if (c0 && convEl && convEl.querySelector('.ct-msgs') && lastRendered[c0.id] !== C().messages(c0.id).length) drawMessages(c0);
          else if (!convEl.querySelector('.ct-head') !== !c0 || (!c0 && hub() && hub().stale())) W.UI.keepCaret(convEl, drawConv);
        }
        return;
      }
      // Móvil
      if (!openId()) {
        convEl = null;
        // En la lista no hay ninguno abierto: si no, lo que llegara al último se daría por leído sin haberlo visto
        C().setOpen(null);
        document.body.classList.remove('chat-open');
        if (hub()) { mobileHub(root, full); return; }
        var h = W.UI.header({ title: W.t('Chats'), back: { label: W.t('Personas'), onTap: function () { W.Router.go('friends'); } }, sub: C().unreadCount() ? U.plural(C().unreadCount(), 'chat sin leer', 'chats sin leer') : '', actions: [{ icon: 'edit', label: W.t('Nuevo chat'), onTap: function (e, btn) { newChat(btn); } }] });
        listEl = U.el('div.group.ct-list.mobile');
        W.UI.mount(root, h, [listEl]);
        drawList();
        if (full) C().refreshList();
        return;
      }
      // `.mobile`: al estrechar la ventana, la conversación abierta seguía al lado de la lista, casi sin sitio
      if (full || !root.querySelector('.ct-conv.mobile')) {
        U.clear(root);
        listEl = null;
        convEl = U.el('section.ct-conv.mobile');
        root.appendChild(convEl);
        drawConv();
      } else {
        var c1 = C().get(openId());
        if (c1 && lastRendered[c1.id] !== C().messages(c1.id).length) drawMessages(c1);
      }
    }
  };
})(window.Whider);
