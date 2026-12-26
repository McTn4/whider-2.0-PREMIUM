/**
 * WHIDER · Chats con tus contactos y con tus equipos
 *
 *  - Chats de dos (con cada contacto) y chat de cada equipo.
 *  - Mensajes de texto, tareas y páginas compartidas (se añaden a lo tuyo con un toque),
 *    respuestas, reacciones, editar y borrar lo tuyo, y leído hasta dónde.
 *  - Todo llega al momento: se escuchan la lista de tus chats y el chat abierto (W.Live). Con la app en otra
 *    pantalla, un mensaje nuevo hace saltar un aviso y una notificación (una sola vez, llegue por la escucha
 *    o por el buzón). Si no se puede escuchar, se consulta como antes: el chat abierto cada 3 s y la lista
 *    cada 25 s con Chats abierta (cada 2 min fuera).
 *
 * Firestore: chats/{id} (miembros y último mensaje) y chats/{id}/msgs/{mid} (mensajes).
 * Solo los miembros pueden leer y escribir; cada uno solo cambia sus mensajes. Ver firestore.rules.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  var F = function () { return W.Auth.sdk(); }, DB = function () { return W.Auth.db(); };
  var CACHE = 'whider.chats.v1';
  var REACTIONS = [{ id: 'like', icon: 'thumb', label: W.t('Me gusta') }, { id: 'heart', icon: 'heart', label: W.t('Me encanta') }, { id: 'star', icon: 'star', label: W.t('Genial') }, { id: 'check', icon: 'check', label: W.t('Hecho') }, { id: 'flame', icon: 'flame', label: W.t('¡Fuego!') }, { id: 'smile', icon: 'smile', label: W.t('Jaja') }];
  var cache = (function () { try { var x = JSON.parse(localStorage.getItem(CACHE) || 'null'); return x && x.chats ? x : { chats: {}, msgs: {} }; } catch (e) { return { chats: {}, msgs: {} }; } })();
  var chats = cache.chats, msgs = cache.msgs, owner = cache.owner || null, openCid = null, listAt = 0, msgTimer = null, listTimer = null, subs = [], saveT = null, loading = {}, readT = null;
  // Escuchas: de quién es la lista, qué chat se escucha, si aún no ha llegado la primera lista y hasta dónde se ha avisado de cada chat
  var listFor = null, msgsFor = null, firstList = true, notified = {};
  // Cuántos cambios se anotan en cada chat y los que ya se han visto en este dispositivo: { chat: { mensaje: momento } } (catchUp)
  var CHANGES = 40, seen = cache.seen || {}, catching = {};
  // Chats de equipo que se están poniendo al día: { chat: { key: quiénes, p: promesa } } (syncTeam)
  var matching = {};
  // Lo que se estaba enviando al cerrarse la app: si llegó, vendrá de la nube; si no, se puede volver a intentar
  Object.keys(msgs).forEach(function (cid) { msgs[cid].forEach(function (m) { if (m.pending) { delete m.pending; m.failed = true; } }); });

  function me() { return W.Auth && W.Auth.user ? W.Auth.user.uid : null; }
  function ready() { return W.People && W.People.canUse(); }
  function ref() { var a = Array.prototype.slice.call(arguments); return F().doc.apply(null, [DB()].concat(a)); }
  function col(cid) { return F().collection(DB(), 'chats', cid, 'msgs'); }
  function emit(r, cid) { subs.slice().forEach(function (fn) { try { fn(r, cid); } catch (e) { console.error(e); } }); }
  /** Un mensaje tal y como se guarda en este dispositivo: sin el texto de la página que trae, que puede ser largo (pageOf lo vuelve a pedir) */
  function light(m) {
    if (!stored(m) || !m.ref || !(m.ref.b || m.ref.md)) return m;
    var r = Object.assign({}, m.ref); delete r.b; delete r.md;
    return Object.assign({}, m, { ref: r });
  }
  function persist() {
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      if (!me() || S().signedOut()) return;   // se ha cerrado la sesión mientras tanto (aquí o en otra pestaña)
      var slim = {}; Object.keys(msgs).forEach(function (k) { slim[k] = msgs[k].slice(-60).map(light); });
      try { localStorage.setItem(CACHE, JSON.stringify({ chats: chats, msgs: slim, seen: seen, owner: me() || owner })); } catch (e) { /* sin espacio */ }
    }, 400);
  }
  /** Olvida los chats guardados en este dispositivo (otra cuenta o cuenta eliminada) */
  function forget() {
    clearTimeout(saveT); chats = {}; msgs = {}; seen = {}; openCid = null; notified = {};
    if (W.Live) { W.Live.stop('chats'); W.Live.stop('msgs'); }
    listFor = msgsFor = null; owner = null;
    try { localStorage.removeItem(CACHE); } catch (e) { /* nada que borrar */ }
    emit('list');
  }
  if (W.Auth && W.Auth.onChange) W.Auth.onChange(function (u) {
    if (!u) return;
    if (owner && u.uid !== owner) forget();
    owner = u.uid;
  });

  function dmId(a, b) { var x = [a, b].sort(); return 'dm_' + x[0] + '_' + x[1]; }
  function teamId(sid) { return 'tm_' + sid; }
  function prefs(cid) { var c = S().social.chats; return c[cid] || { read: 0, muted: false, pinned: false, at: 0 }; }
  function setPrefs(cid, patch, silent) {
    var c = S().social.chats;
    c[cid] = Object.assign({ read: 0, muted: false, pinned: false, at: 0 }, c[cid] || {}, patch, { at: Date.now() });
    if (!silent) S().notify('social');
  }
  /** ¿Está oculto? «Ocultar el chat» lo quita de la lista hasta el siguiente mensaje: `hidden` es el último que había (`true`, antes de la 2.3.8) */
  function isHidden(c) { var p = prefs(c.id); return !!p.hidden && (c.lastAt || 0) <= (p.hidden === true ? p.read || 0 : p.hidden); }
  function hide(cid) { setPrefs(cid, { hidden: (chats[cid] && chats[cid].lastAt) || 1 }); }
  function preview(m) {
    if (m.del) return W.t('Mensaje eliminado');
    if (m.kind === 'task') return W.t('Tarea: {text}', { text: (m.ref && m.ref.text) || '' });
    if (m.kind === 'page') return W.t('Página: {text}', { text: (m.ref && m.ref.title) || '' });
    if (m.kind === 'cheer') return W.t('Ánimo: {text}', { text: m.text || '' });
    return String(m.text || '').slice(0, 120);
  }
  function title(c) {
    if (!c) return W.t('Chat');
    if (c.type === 'team') { var sp = S().social.spaces[c.sid]; return (sp && sp.name) || c.title || W.t('Equipo'); }
    var other = (c.memberIds || []).filter(function (x) { return x !== me(); })[0];
    var p = other && W.People.profile(other), f = other && S().social.friends[other];
    return (p && p.name) || (f && f.name) || (c.members && c.members[other]) || W.t('Contacto');
  }
  function other(c) { return c && c.type === 'dm' ? (c.memberIds || []).filter(function (x) { return x !== me(); })[0] : null; }
  function unread(c) { var p = prefs(c.id); return !!(c.last && c.last.by !== me() && (c.lastAt || 0) > (p.read || 0)); }

  /* ---------- Lista de chats ---------- */
  function refreshList() {
    if (!ready()) return Promise.resolve();
    // Escuchando la lista, ya está al día
    if (listLive()) return Promise.resolve();
    listAt = Date.now();
    var q = F().query(F().collection(DB(), 'chats'), F().where('memberIds', 'array-contains', me()));
    return F().getDocs(q).then(function (snap) {
      var seen = {};
      snap.forEach(function (d) { var x = d.data(); x.id = d.id; chats[d.id] = x; seen[d.id] = 1; catchUp(x); });
      Object.keys(chats).forEach(function (k) { if (!seen[k] && chats[k].local !== true) delete chats[k]; });
      persist(); emit('list'); syncTeams();
    }).catch(function (e) { console.warn('Chats:', e && (e.code || e.message)); emit('error'); });
  }
  function list() {
    if (!me()) return [];
    return Object.keys(chats).map(function (k) { return chats[k]; })
      .filter(function (c) { return !isHidden(c) && (c.type !== 'team' || (S().social.spaces[c.sid] && !S().social.spaces[c.sid].left)) && !(c.type === 'dm' && W.People && W.People.isBlocked(other(c))); })
      .sort(function (a, b) { return (prefs(b.id).pinned - prefs(a.id).pinned) || ((b.lastAt || b.createdAt || 0) - (a.lastAt || a.createdAt || 0)); });
  }

  /* ---------- Abrir o crear ---------- */
  /** Crea el chat si no existe (escribir sin leer antes: así las reglas no lo bloquean) y lo trae */
  function upsertChat(cid, data) {
    var old = chats[cid], mine = chats[cid] = Object.assign({ id: cid, createdAt: Date.now() }, old || {}, data, { local: !(old && !old.local) });
    return F().setDoc(ref('chats', cid), data, { merge: true }).then(function () {
      return F().getDoc(ref('chats', cid));
    }).then(function (s) {
      var x = s.exists() ? s.data() : data; x.id = cid; x.createdAt = x.createdAt || chats[cid].createdAt;
      chats[cid] = x; persist(); emit('list');
      return cid;
    }).catch(function (e) {
      // Si no se ha podido crear, no se queda en la lista un chat en el que no se puede escribir
      if (chats[cid] === mine) { if (old && !old.local) chats[cid] = old; else delete chats[cid]; emit('list'); }
      throw e;
    });
  }
  function ensureDm(friendUid) {
    var cid = dmId(me(), friendUid);
    if (chats[cid] && !chats[cid].local) return Promise.resolve(cid);
    var ids = [me(), friendUid].sort(), members = {};
    members[me()] = W.People.myName();
    var f = S().social.friends[friendUid];
    members[friendUid] = (W.People.profile(friendUid) || {}).name || (f && f.name) || 'Contacto';
    return upsertChat(cid, { type: 'dm', memberIds: ids, members: members });
  }
  function idsOf(t) { return Object.keys(t.members || {}).sort(); }
  function ensureTeam(sid) {
    var cid = teamId(sid);
    return W.People.loadTeam(sid).then(function (t) {
      if (!t) throw { code: 'not-found' };
      if (chats[cid] && !chats[cid].local) return syncTeam(sid, t).then(function () { return cid; });
      return upsertChat(cid, { type: 'team', sid: sid, title: t.name || W.t('Equipo'), memberIds: idsOf(t), members: t.members || {} }).catch(function (e) {
        // El chat ya existía y aún no estás en él: te añade el WHIDER de alguien que ya estaba (syncTeam). Si lo tiene abierto, enseguida
        if (e && e.code === 'permission-denied') return arrives(cid);
        throw e;
      });
    }).catch(function (e) {
      // Sin conexión se abre con lo que ya hay aquí, como desde la lista de chats
      if (chats[cid] && !chats[cid].local && !(e && (e.code === 'permission-denied' || e.code === 'not-found'))) return cid;
      throw e;
    });
  }
  /** Espera hasta dos segundos a que llegue un chat en el que te acaban de añadir */
  function arrives(cid) {
    return new Promise(function (resolve, reject) {
      var end = Date.now() + 2000;
      (function look() {
        if (chats[cid] && !chats[cid].local) resolve(cid);
        else if (Date.now() > end) reject({ code: 'not-yet' });
        else setTimeout(look, 100);
      })();
    });
  }
  /**
   * En el chat de un equipo están las mismas personas que en el equipo. La nube solo deja cambiarlo a quien ya está en el chat: cuando
   * entra alguien lo hace cualquiera de los demás, en cuanto su WHIDER se entera, y cuando alguien sale, quien sale. Nunca falla.
   */
  function syncTeam(sid, t) {
    var cid = teamId(sid), c = chats[cid], ids = t && t.members ? idsOf(t) : null;
    if (!ids || !c || c.local || !ready() || (c.memberIds || []).slice().sort().join() === ids.join()) return Promise.resolve();
    if (matching[cid] && matching[cid].key === ids.join()) return matching[cid].p;
    var patch = { memberIds: ids, members: t.members };
    if (t.name) patch.title = t.name;
    var now = matching[cid] = { key: ids.join(), p: null };
    now.p = F().updateDoc(ref('chats', cid), patch).then(function () {
      if (chats[cid]) Object.assign(chats[cid], patch);
      persist(); emit('list');
    }).catch(function (e) { console.warn('Chat del equipo:', e && (e.code || e.message)); }).then(function () { if (matching[cid] === now) delete matching[cid]; });
    return now.p;
  }
  function syncTeams() { if (ready()) W.People.teams().forEach(function (x) { syncTeam(x.id, W.People.team(x.id)); }); }

  /* ---------- Mensajes ---------- */
  function msgRef(cid, mid) { return F().doc(DB(), 'chats', cid, 'msgs', mid); }
  function find(cid, mid) { return (msgs[cid] || []).filter(function (m) { return m.id === mid; })[0] || null; }
  function stored(m) { return !m.pending && !m.failed; }
  /** Momento del último mensaje que hay aquí (de los que están en la nube) */
  function newest(cid) { return (msgs[cid] || []).filter(stored).reduce(function (a, m) { return Math.max(a, m.at || 0); }, 0); }
  /** Desde qué momento se piden los mensajes nuevos: dos minutos antes del último, para lo que llegue desordenado */
  function since(cid) {
    var last = newest(cid), c = chats[cid];
    return last ? Math.min(last, (c && c.lastAt) || last) - 120000 : 0;
  }
  function sortMsgs(cid) { (msgs[cid] || []).sort(function (a, b) { return a.at - b.at; }); }
  function mergeMsgs(cid, list) {
    var cur = msgs[cid] || (msgs[cid] = []), byId = {};
    cur.forEach(function (m, i) { byId[m.id] = i; });
    list.forEach(function (m) { if (byId[m.id] != null) cur[byId[m.id]] = m; else { cur.push(m); byId[m.id] = cur.length - 1; } });
    sortMsgs(cid);
    if (cur.length > 400) msgs[cid] = cur.slice(-400);
  }
  function loadMsgs(cid, older) {
    if (!ready() || loading[cid]) return Promise.resolve();
    loading[cid] = true;
    var cur = msgs[cid] || [], q, from = since(cid);
    if (older && cur.length) q = F().query(col(cid), F().where('at', '<', cur[0].at), F().orderBy('at', 'desc'), F().limit(40));
    else if (from && !older) q = F().query(col(cid), F().where('at', '>=', from), F().orderBy('at', 'asc'), F().limit(150));
    else q = F().query(col(cid), F().orderBy('at', 'desc'), F().limit(60));
    return F().getDocs(q).then(function (snap) {
      var got = [];
      snap.forEach(function (d) { var x = d.data(); x.id = d.id; got.push(x); });
      mergeMsgs(cid, got);
      persist(); emit('msgs', cid);
      return got.length;
    }).catch(function (e) { console.warn('Mensajes:', e && (e.code || e.message)); emit('error', cid); return 0; }).then(function (n) { loading[cid] = false; if (chats[cid]) catchUp(chats[cid]); return n; });
  }
  function send(cid, o) {
    var c = chats[cid]; if (!c) return Promise.reject({ code: 'no-chat' });
    var mid = U.uid('m').replace(/[^A-Za-z0-9_-]/g, ''), now = Date.now();
    // Siempre después de lo que ya hay en el chat, aunque el reloj de quien lo escribió vaya adelantado: si no, la respuesta
    // saldría encima de la pregunta, no avisaría o no llegaría a verse. En ese caso, `t` es la hora de verdad
    var at = Math.max(now, (c.lastAt || 0) + 1, newest(cid) + 1, ((msgs[cid] || []).slice(-1)[0] || { at: 0 }).at + 1);
    var m = { by: me(), name: W.People.myName(), text: String(o.text || '').slice(0, 4000), at: at, kind: o.kind || 'text' };
    if (at !== now) m.t = now;
    if (o.ref) m.ref = o.ref;
    if (o.reply) m.reply = { id: o.reply.id, name: o.reply.name || '', text: preview(o.reply).slice(0, 140) };
    var local = Object.assign({ id: mid, pending: true }, m);
    mergeMsgs(cid, [local]); emit('msgs', cid);
    var last = { by: m.by, name: m.name, text: preview(m), at: at };
    if (m.t) last.t = m.t;
    var batch = F().writeBatch(DB());
    batch.set(msgRef(cid, mid), m);
    batch.update(ref('chats', cid), { last: last, lastAt: at });
    return batch.commit().then(function () {
      delete local.pending;
      c = chats[cid] || c;
      if (at >= (c.lastAt || 0)) { c.last = last; c.lastAt = at; }
      setPrefs(cid, { read: at }, true);
      persist(); emit('msgs', cid); emit('list');
      W.Audio.boop();
      // Aviso en el buzón de cada miembro (lo que hace saltar su notificación)
      (c.memberIds || []).filter(function (x) { return x !== me(); }).forEach(function (to) {
        var p = {}; p[cid] = at;
        W.People.send(to, 'pings', p).catch(function () { /* sin permiso: lo verá al abrir sus chats */ });
      });
      return mid;
    }).catch(function (e) {
      local.failed = true; delete local.pending;
      persist(); emit('msgs', cid);
      console.warn('Enviar:', e && (e.code || e.message));
      W.Toast.show({ text: W.t('No se pudo enviar. Toca el mensaje para reintentar.'), type: 'danger' });
      throw e;
    });
  }
  function retry(cid, mid) {
    var m = find(cid, mid);
    if (!m || !m.failed || !chats[cid]) return Promise.resolve();
    msgs[cid] = msgs[cid].filter(function (x) { return x !== m; });
    return send(cid, { text: m.text, kind: m.kind, ref: m.ref, reply: m.reply ? { id: m.reply.id, name: m.reply.name, text: m.reply.text } : null }).catch(function () { /* ya avisado */ });
  }
  /** Mensajes que no llegaron a salir: [[chat, mensaje]…] */
  function unsent() {
    return Object.keys(msgs).filter(function (cid) { return chats[cid]; }).reduce(function (out, cid) {
      return out.concat(msgs[cid].filter(function (m) { return m.failed; }).map(function (m) { return [cid, m.id]; }));
    }, []);
  }
  function resend() { return unsent().reduce(function (pr, x) { return pr.then(function () { return retry(x[0], x[1]); }); }, Promise.resolve()); }
  function changesOf(c) { return Object.keys((c && c.changes) || {}).sort(function (a, b) { return c.changes[a] - c.changes[b]; }); }
  /**
   * Edita, borra o reacciona a un mensaje. Aquí se ve al momento y, si la nube no lo acepta, vuelve a estar como estaba. En el
   * chat se anota qué mensaje ha cambiado (`changes`): así llega también a quien ya lo tenía en su dispositivo (catchUp).
   * Se resuelve con false si no se ha podido.
   */
  function patchMsg(cid, mid, patch, local, sorry) {
    var c = chats[cid], m = find(cid, mid);
    if (!c || !m) return Promise.resolve(false);
    var before = Object.assign({}, m), list = changesOf(c), top = list.length ? c.changes[list[list.length - 1]] : 0;
    var known = seen[cid] || (seen[cid] = {}), was = known[mid], at = Math.max(Date.now(), top + 1), up = {}, isLast = c.last && c.last.by === m.by && c.lastAt === m.at;
    Object.assign(m, local || patch); emit('msgs', cid);
    up['changes.' + mid] = at;
    list.filter(function (k) { return k !== mid; }).slice(0, -(CHANGES - 1)).forEach(function (k) { up['changes.' + k] = F().deleteField(); });
    // La lista de chats enseña el último mensaje: que no siga ahí lo que se ha borrado
    if (isLast) up['last.text'] = preview(m);
    known[mid] = at;
    var batch = F().writeBatch(DB());
    batch.update(msgRef(cid, mid), patch);
    batch.update(ref('chats', cid), up);
    return batch.commit().then(function () {
      c = chats[cid] || c;
      if (isLast && c.lastAt === m.at) c.last.text = preview(m);
      c.changes = Object.assign({}, c.changes); c.changes[mid] = at;
      persist(); emit('list');
      return true;
    }, function (e) {
      console.warn('Mensaje:', e && (e.code || e.message));
      if (known[mid] === at) { if (was) known[mid] = was; else delete known[mid]; }
      // Si mientras tanto ha llegado de la nube, ya está como tiene que estar
      if (find(cid, mid) === m) { Object.keys(m).forEach(function (k) { delete m[k]; }); Object.assign(m, before); }
      emit('msgs', cid);
      W.Toast.show({ text: sorry || W.t('No se pudo cambiar el mensaje. Inténtalo con conexión.'), type: 'danger' });
      return false;
    });
  }
  /**
   * Mensajes que ya estaban en este dispositivo y han cambiado después: las escuchas solo siguen los de los últimos minutos,
   * así que se miran los cambios anotados en el chat (llegan con la lista) y se vuelven a traer solo esos mensajes.
   */
  function catchUp(c) {
    var cid = c.id, all = changesOf(c), known = seen[cid] || {}, news = all.filter(function (k) { return c.changes[k] !== known[k]; });
    // Si se están pidiendo los mensajes, al acabar (puede que se hayan leído antes de este cambio)
    if (!news.length || catching[cid] || loading[cid]) return;
    var now = c.changes, done = function () { seen[cid] = Object.assign({}, now); persist(); };
    if (!(msgs[cid] || []).some(stored)) { done(); return; }
    if (news.length >= CHANGES) {
      // Han cambiado más de los que se anotan: lo de aquí ya no vale y se trae otra vez al abrir el chat
      msgs[cid] = msgs[cid].filter(function (m) { return !stored(m); });
      done(); emit('msgs', cid);
      if (openCid === cid) loadMsgs(cid);
      return;
    }
    catching[cid] = true;
    Promise.all(news.filter(function (k) { return find(cid, k); }).map(function (k) { return F().getDoc(msgRef(cid, k)); })).then(function (snaps) {
      delete catching[cid];
      if (!chats[cid]) return;
      mergeMsgs(cid, snaps.filter(function (s) { return s.exists(); }).map(function (s) { var x = s.data(); x.id = s.id; return x; }));
      done(); emit('msgs', cid);
      catchUp(chats[cid]);
    }).catch(function (e) { delete catching[cid]; console.warn('Mensajes:', e && (e.code || e.message)); });
  }
  /** La página que trae un mensaje, con su texto → su `ref`. Falla si no está aquí y no hay conexión, o si han borrado el mensaje */
  function pageOf(cid, mid) {
    var m = find(cid, mid);
    if (m && m.ref && (m.ref.b || m.ref.md)) return Promise.resolve(m.ref);
    return Promise.resolve().then(function () { return F().getDoc(msgRef(cid, mid)); }).then(function (s) {
      var x = s.exists() ? s.data() : null;
      if (!x || !x.ref) throw { code: 'not-found' };
      return x.ref;
    });
  }
  function react(cid, mid, kind) {
    var m = find(cid, mid); if (!m || !stored(m)) return;
    var mine = m.react && m.react[me()];
    var patch = {}; patch['react.' + me()] = mine === kind ? F().deleteField() : kind;
    var react0 = Object.assign({}, m.react || {}); if (mine === kind) delete react0[me()]; else react0[me()] = kind;
    patchMsg(cid, mid, patch, { react: react0 });
    W.Audio.select();
  }
  function edit(cid, mid, text) {
    var m = find(cid, mid);
    // Uno que no llegó a salir: corregirlo es volver a enviarlo
    if (m && m.failed) { m.text = String(text).slice(0, 4000); retry(cid, mid); return Promise.resolve(true); }
    return patchMsg(cid, mid, { text: String(text).slice(0, 4000), edited: Date.now() });
  }
  function remove(cid, mid) {
    var m = find(cid, mid);
    if (m && m.failed) { msgs[cid] = msgs[cid].filter(function (x) { return x !== m; }); persist(); emit('msgs', cid); return Promise.resolve(true); }
    return patchMsg(cid, mid, { del: true, text: '', ref: F().deleteField() }, { del: true, text: '', ref: null }, W.t('No se pudo eliminar el mensaje. Inténtalo con conexión.'));
  }
  function markRead(cid) {
    var c = chats[cid]; if (!c) return;
    // Hasta el último mensaje, no hasta la hora de este reloj: si va adelantado, los siguientes parecerían ya leídos
    var at = Math.max(c.lastAt || 0, newest(cid));
    var p = prefs(cid);
    if (p.read >= (c.lastAt || 0)) return;
    // Oculto con una versión anterior: al leer lo nuevo, sigue en la lista
    setPrefs(cid, p.hidden === true ? { read: at, hidden: p.read || 1 } : { read: at }, true);
    clearTimeout(readT);
    readT = setTimeout(function () { S().notify('social'); }, 1500);
    emit('list');
  }

  /* ---------- Avisos del buzón ---------- */
  function onPings(pings) {
    var news = {};
    Object.keys(pings).forEach(function (from) {
      var p = pings[from] || {};
      Object.keys(p).forEach(function (cid) { if (typeof p[cid] === 'number' && p[cid] > (prefs(cid).read || 0)) news[cid] = Math.max(news[cid] || 0, p[cid]); });
    });
    var ids = Object.keys(news); if (!ids.length) return;
    Promise.all(ids.map(function (cid) {
      // Escuchando la lista, el chat ya está al día
      if (listLive() && chats[cid] && (chats[cid].lastAt || 0) >= news[cid]) return null;
      return F().getDoc(ref('chats', cid)).then(function (s) { if (s.exists()) { var x = s.data(); x.id = cid; chats[cid] = x; catchUp(x); } }).catch(function () {});
    })).then(function () {
      persist(); emit('list');
      ids.forEach(announce);
      S().notify('chats');
    });
  }
  /** Aviso de un mensaje nuevo de otra persona: una sola vez, llegue por la escucha de la lista o por el buzón */
  function announce(cid) {
    var c = chats[cid]; if (!c || !c.last || c.last.by === me()) return;
    var at = c.lastAt || 0;
    if (at <= (notified[cid] || 0) || at <= (prefs(cid).read || 0) || (c.type === 'team' && joined(c).left)) return;
    notified[cid] = at;
    if (cid === openCid && !document.hidden && S().activeScreen === 'chats') { (msgsLive(cid) ? Promise.resolve() : loadMsgs(cid)).then(function () { markRead(cid); }); return; }
    if (prefs(cid).muted) return;
    var t = title(c), body = (c.type === 'team' ? (c.last.name || '') + ': ' : '') + (c.last.text || '');
    W.Toast.show({ text: t + ': ' + body.slice(0, 90), icon: 'chat', duration: 5000, action: { label: W.t('Abrir'), fn: function () { Chat.openChat(cid); } } });
    W.Audio.chime();
    if (document.hidden || S().activeScreen !== 'chats') W.Notify.system(t, body.slice(0, 140), 'chat-' + cid);
  }

  /** Lo que se sabe aquí de tu paso por el equipo de ese chat: desde cuándo (`at`) y si ya has salido (`left`) */
  function joined(c) { return S().social.spaces[c.sid] || {}; }

  /* ---------- Escuchas (W.Live) ---------- */
  function listLive() { return !!(listFor && W.Live && W.Live.ok('chats')); }
  function msgsLive(cid) { return !!(cid && msgsFor === cid && W.Live && W.Live.ok('msgs')); }
  /** La lista de tus chats, tal y como está en la nube */
  function onList(snap) {
    var seen = {}, fresh = [];
    snap.forEach(function (d) {
      var x = d.data(); x.id = d.id; seen[d.id] = 1;
      var old = chats[d.id];
      // Al entrar en un equipo llega su chat con lo último que se dijo antes: de eso no se avisa
      var past = !old && x.type === 'team' && !((x.lastAt || 0) >= joined(x).at);
      if (!firstList && !past && x.last && x.last.by !== me() && (x.lastAt || 0) > ((old && old.lastAt) || 0)) fresh.push(d.id);
      chats[d.id] = x;
      catchUp(x);
    });
    Object.keys(chats).forEach(function (k) { if (!seen[k] && chats[k].local !== true) delete chats[k]; });
    listAt = Date.now(); firstList = false;
    persist(); emit('list');
    fresh.forEach(announce);
    syncTeams();
  }
  /** El chat abierto: lo nuevo (y lo que se edita o se reacciona en los dos últimos minutos) llega al momento */
  function watchMsgs(cid) {
    W.Live.watch('msgs', function (L, d) {
      // Se calcula cada vez que se empieza a escuchar (también al volver a la app): solo lo que falta aquí
      var from = since(cid), col2 = L.collectionLive(d, 'chats', cid, 'msgs');
      return from ? L.queryLive(col2, L.whereLive('at', '>=', from), L.orderByLive('at', 'asc'))
        : L.queryLive(col2, L.orderByLive('at', 'desc'), L.limitLive(60));
    }, function (snap) {
      if (msgsFor !== cid) return;
      var got = [];
      // Los que salen de la consulta (los más antiguos, al llegar nuevos) se quedan aquí
      snap.docChanges().forEach(function (ch) { if (ch.type === 'removed') return; var x = ch.doc.data(); x.id = ch.doc.id; got.push(x); });
      if (got.length) { mergeMsgs(cid, got); persist(); emit('msgs', cid); }
      if (openCid === cid && S().activeScreen === 'chats' && !document.hidden) markRead(cid);
    });
  }
  /** Escucha lo que toca: la lista con sesión y la comunidad disponibles, y el chat abierto en la pantalla Chats */
  function reconcile() {
    var u = ready() && W.Live && W.Live.available() ? me() : null;
    if (listFor !== u) {
      if (listFor && W.Live) W.Live.stop('chats');
      listFor = u; firstList = true;
      if (u) W.Live.watch('chats', function (L, d) { return L.queryLive(L.collectionLive(d, 'chats'), L.whereLive('memberIds', 'array-contains', u)); }, onList);
    }
    var want = u && openCid && S().activeScreen === 'chats' ? openCid : null;
    if (msgsFor !== want) {
      if (msgsFor && W.Live) W.Live.stop('msgs');
      msgsFor = want;
      if (want) watchMsgs(want);
    }
  }

  /* ---------- Ritmo ---------- */
  function tick() {
    reconcile();
    if (!ready() || document.hidden) return;
    // Solo sin escuchas (o mientras no están al día): consultar cada pocos segundos
    if (S().activeScreen === 'chats' && Date.now() - listAt > 25000 && !listLive()) refreshList();
    if (openCid && S().activeScreen === 'chats' && !msgsLive(openCid)) loadMsgs(openCid).then(function (n) { if (n) markRead(openCid); });
  }

  var Chat = {
    REACTIONS: REACTIONS,
    subscribe: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; },
    me: me, ready: ready, dmId: dmId, teamId: teamId, title: title, other: other, preview: preview, prefs: prefs, setPrefs: setPrefs, hide: hide, unread: unread,
    forget: forget,
    list: list, get: function (cid) { return chats[cid] || null; }, messages: function (cid) { return msgs[cid] || []; },
    refreshList: refreshList, loadMsgs: loadMsgs, send: send, retry: retry, unsent: unsent, resend: resend, react: react, pageOf: pageOf, edit: edit, remove: remove, markRead: markRead, onPings: onPings,
    ensureDm: ensureDm, ensureTeam: ensureTeam, syncTeam: syncTeam,
    unreadCount: function () { return list().filter(unread).length; },
    setOpen: function (cid) {
      openCid = cid;
      reconcile();
      if (cid && chats[cid] && ready()) catchUp(chats[cid]);
      if (cid && msgsLive(cid)) markRead(cid);
      else if (cid) loadMsgs(cid).then(function () { markRead(cid); });
    },
    /** ¿Se escuchan la lista de chats y, si hay uno abierto, sus mensajes? */
    live: function () { return listLive() && (!msgsFor || msgsLive(msgsFor)); },
    /** ¿Se escucha la lista de chats? (entonces los avisos de mensajes del buzón sobran) */
    listLive: listLive,
    open: function () { return openCid; },
    /** Abre (o crea) un chat: { uid } de un contacto, { team } de un equipo o el id de un chat */
    openChat: function (target) {
      var go = typeof target === 'string' ? Promise.resolve(target) : target && target.uid ? ensureDm(target.uid) : target && target.team ? ensureTeam(target.team) : Promise.reject({ code: 'invalid' });
      return go.then(function (cid) {
        S().ui.chat = cid;
        if (S().activeScreen !== 'chats') W.Router.go('chats'); else W.Router.refresh();
        return cid;
      }).catch(function (e) {
        console.warn('Chat:', e && (e.code || e.message));
        var b = W.People.blocker();
        if (!b && e && e.code === 'not-yet') { W.Toast.show({ text: W.t('Podrás entrar en este chat cuando alguien que ya estaba en el equipo abra WHIDER.'), icon: 'chat', duration: 6000 }); return; }
        W.Toast.show({ text: b ? b.title : W.t('No se pudo abrir el chat'), type: 'danger' });
      });
    },
    init: function () {
      clearInterval(msgTimer); clearInterval(listTimer);
      msgTimer = setInterval(tick, 3000);
      listTimer = setInterval(function () { if (ready() && !document.hidden && Date.now() - listAt > 120000 && !listLive()) refreshList(); }, 30000);
      setTimeout(function () { reconcile(); if (ready()) refreshList(); }, 4000);
      // Ha entrado o ha salido alguien de un equipo
      W.People.subscribe(function (r) { if (r === 'team') syncTeams(); });
    }
  };
  W.Chat = Chat;
})(window.Whider);
