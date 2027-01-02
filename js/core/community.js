/**
 * WHIDER · Comunidad: personas (amigos y trabajo), equipos e invitaciones
 *
 *  - Cualquiera con cuenta puede invitar (código, enlace o QR), aceptar invitaciones, tener
 *    contactos, chatear y crear equipos.
 *  - Los avisos dicen qué pasa de verdad (sin cuenta, correo sin verificar, servidor sin las
 *    reglas nuevas o sin conexión) en vez de «revisa tu conexión» para todo.
 *  - El buzón llega al momento: se escucha (W.Live) y solo se lee y se vacía cuando trae algo nuevo. Si no se
 *    puede escuchar, se mira cada pocos segundos con Personas o Chats abiertos y cada 30 s en lo demás.
 *  - Los perfiles de tus contactos (nombre y foto) se actualizan cada minuto con Personas abierta.
 *  - Invitar con un enlace o un código QR: quien lo abre queda conectado al momento (sin
 *    esperar a que aceptes), y los enlaces de equipo meten directamente en el equipo.
 *
 * Firestore: profiles/{uid} (perfil público), codes/{código}, inbox/{uid} (buzón: cada
 * remitente solo escribe su entrada) y spaces/{id} (equipos). Ver firestore.rules.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  var F = function () { return W.Auth.sdk(); }, DB = function () { return W.Auth.db(); };
  var CACHE_KEY = 'whider.people.v1';
  var BOXES = ['requests', 'accepted', 'cheers', 'spaces', 'pings', 'links'];
  var profiles = (function () { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch (e) { return {}; } })();
  var inbox = { requests: {} }, teamData = {};
  var lastPoll = 0, lastProfiles = 0, ticker = null, errorState = null, failures = 0, publishTimer = null, subs = [], polling = null, publishing = null;
  // Escucha del buzón: de quién es y si hay que volver a leerlo al acabar la lectura en curso
  var inboxFor = null, pollAgain = false;
  // Tu perfil público no se ha podido publicar (se repite al volver la conexión) y último intento de subir los bloqueos
  var unpublished = false, blocksAt = 0;
  var CHEERS = [W.t('¡Vamos, tú puedes!'), W.t('A por el día de hoy'), W.t('Te reto a completar 3 tareas hoy'), W.t('Gran semana, sigue así'), W.t('¡Buen trabajo en equipo!')];

  function uid() { return W.Auth && W.Auth.user ? W.Auth.user.uid : null; }
  /** ¿Se está viendo Personas? (Con lo nuevo es la misma pantalla que los chats) */
  function looking() { var a = S().activeScreen; return a === 'friends' || (a === 'chats' && !!W.Next && W.Next.on()); }
  function ref() { var a = Array.prototype.slice.call(arguments); return F().doc.apply(null, [DB()].concat(a)); }
  function myName() { return (S().displayName() || (W.Auth.user && W.Auth.user.displayName) || W.t('Sin nombre')).slice(0, 40); }
  function canUse() { return !!uid() && W.Auth.isVerified() && !!DB(); }
  function ready() { return canUse() && !!S().social.enabled; }
  function emit(r) { subs.slice().forEach(function (fn) { try { fn(r); } catch (e) { console.error(e); } }); }
  function saveCache() { if (S().signedOut()) return; try { localStorage.setItem(CACHE_KEY, JSON.stringify(profiles)); } catch (e) { /* sin espacio */ } }
  function fail(e) {
    var code = e && (e.code || e.message);
    console.warn('Comunidad:', code || e);
    if (code === 'permission-denied' && W.Errors) W.Errors.record('Personas: ' + code + ' · ¿están publicadas las reglas de firestore.rules?', '', 'personas');
    errorState = code === 'permission-denied' ? 'permission' : (navigator.onLine === false || code === 'unavailable') ? 'offline' : 'network';
    failures++;
    emit('error');
    if (W.Router) W.Router.refresh();
    throw e;
  }
  function ok() { if (errorState) { errorState = null; emit('error'); } failures = 0; }
  /**
   * Algo para otra persona o para un equipo que no ha podido ser: se dice y se queda como estaba. Si la nube no deja escribirle
   * a alguien (te ha bloqueado, por ejemplo), la comunidad sigue funcionando: no es el error general de `fail`.
   */
  function sorry(e, text) {
    if (denied(e)) console.warn('Comunidad:', e.code);
    else { try { fail(e); } catch (x) { /* ya anotado */ } }
    W.Toast.show({ text: text, type: 'danger' });
  }
  function denied(e) { return !!e && e.code === 'permission-denied'; }
  /** Sin conexión se dice al momento: una transacción tardaría varios segundos en darse por vencida */
  function online(fn) { return navigator.onLine === false ? Promise.reject({ code: 'unavailable' }) : fn(); }

  /* ---------- Estado para las pantallas ---------- */
  /** Qué impide usar la comunidad (o null si todo va bien) */
  function blocker() {
    if (!(W.Auth && W.Auth.configured())) return { id: 'noaccounts', title: W.t('Cuentas no configuradas'), text: W.t('Esta copia de WHIDER no tiene cuentas activadas.') };
    if (!uid()) return { id: 'guest', title: W.t('Necesitas una cuenta'), text: W.t('Inicia sesión para conectar con tus amigos y tu equipo, chatear y compartir páginas.') };
    if (!W.Auth.isVerified()) return { id: 'unverified', title: W.t('Verifica tu correo'), text: W.t('Te enviamos un enlace al registrarte. Ábrelo y vuelve aquí.') };
    if (!DB()) return { id: 'loading', title: W.t('Conectando…'), text: W.t('Un momento.') };
    if (errorState === 'permission') return { id: 'permission', title: W.t('La comunidad no está disponible'), text: W.t('Ahora mismo no se pueden cargar tus contactos, chats y equipos. Vuelve a intentarlo más tarde.') };
    if (errorState === 'offline') return { id: 'offline', title: W.t('Sin conexión'), text: W.t('Tus chats, contactos y equipos se pondrán al día cuando vuelva internet.'), soft: true };
    if (errorState === 'network') return { id: 'network', title: W.t('No se pudo conectar'), text: W.t('Lo intentamos de nuevo en unos segundos.'), soft: true };
    return null;
  }

  /* ---------- Perfil público: tu nombre, tu código y tu foto (o tu inicial). Nada de tus tareas ---------- */
  function profileData() {
    var st = S(), mode = W.Avatar ? W.Avatar.mode() : 'initial';
    var photo = mode === 'photo' ? S().photo() : '';
    var d = {
      uid: uid(), name: myName(), code: st.social.code,
      avatar: photo && /^data:image\//.test(photo) && photo.length < 90000 ? 'photo' : 'initial',
      status: 'online', updatedAt: Date.now()
    };
    if (d.avatar === 'photo') d.photo = photo;
    return d;
  }
  function publish() {
    if (!ready() || W.Auth.quiet) return Promise.resolve();
    unpublished = false;
    publishing = F().setDoc(ref('profiles', uid()), profileData()).then(ok).catch(function (e) { unpublished = !denied(e); try { fail(e); } catch (x) { /* ya avisado */ } });
    return publishing;
  }
  function schedulePublish(ms) { clearTimeout(publishTimer); publishTimer = setTimeout(publish, ms || 15000); }
  function newCode() { return 'WH-' + U.randomChars(6, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'); }
  /** Activa la comunidad: reserva tu código y publica tu perfil */
  function enable() {
    var st = S(), me = uid();
    if (!canUse()) return Promise.reject({ code: 'blocked' });
    var tryCode = function (n) {
      var code = st.social.code || newCode();
      return F().runTransaction(DB(), function (tx) {
        var r = ref('codes', code);
        return tx.get(r).then(function (snap) {
          if (snap.exists() && snap.data().uid !== me) throw { retry: true };
          if (!snap.exists()) tx.set(r, { uid: me, at: Date.now() });
          return code;
        });
      }).catch(function (e) { if (e && e.retry && n < 6) { st.social.code = null; return tryCode(n + 1); } throw e; });
    };
    return online(function () { return tryCode(0); }).then(function (code) {
      st.social.code = code; st.social.enabled = true; st.social.enabledAt = Date.now();
      st.notify('social');
      ok();
      return publish();
    }).catch(fail);
  }
  function ensureEnabled() { return ready() ? Promise.resolve() : enable(); }

  /* ---------- Buzón ---------- */
  function send(toUid, box, value) {
    var data = {}; data[box] = {}; data[box][uid()] = value;
    return F().setDoc(ref('inbox', toUid), data, { merge: true });
  }
  /** Lee el buzón y lo vacía (las solicitudes se quedan hasta que respondas) */
  function poll(force) {
    if (!ready() || W.Auth.quiet) return Promise.resolve();
    if (polling) return polling;
    if (!force && Date.now() - lastPoll < 4000) return Promise.resolve();
    lastPoll = Date.now();
    var st = S(), me = uid(), got = null, toRequests = {};
    polling = F().runTransaction(DB(), function (tx) {
      var r = ref('inbox', me);
      return tx.get(r).then(function (snap) {
        got = snap.exists() ? snap.data() : {};
        var reqs = Object.assign({}, got.requests || {});
        // Enlaces con una clave que ya no vale: pasan a ser solicitudes normales
        Object.keys(got.links || {}).forEach(function (k) {
          var l = got.links[k] || {}, inv = st.social.invites[l.token];
          if (!inv || inv.off) { reqs[k] = { name: l.name || '', code: l.code || '', at: l.at || Date.now(), kind: l.kind === 'work' ? 'work' : 'friend', via: 'link' }; toRequests[k] = 1; }
        });
        var busy = BOXES.some(function (b) { return b !== 'requests' && Object.keys(got[b] || {}).length; });
        if (busy) tx.set(r, { requests: reqs, accepted: {}, cheers: {}, spaces: {}, pings: {}, links: {} });
        got.requests = reqs;
      });
    }).then(function () {
      ok();
      inbox.requests = got.requests || {};
      var changed = false, fresh = Object.keys(got.accepted || {}).concat(Object.keys(got.links || {}).filter(function (k) { return !toRequests[k]; })).concat(Object.keys(got.requests || {}).filter(function (k) { return !profiles[k]; }));
      Object.keys(got.accepted || {}).forEach(function (k) {
        var a = got.accepted[k], old = st.social.friends[k] || {};
        st.social.friends[k] = Object.assign({}, old, { name: a.name || old.name || '', code: a.code || old.code || '', at: Date.now(), removed: false, pending: false, kind: old.kind || (a.kind === 'work' ? 'work' : 'friend') });
        changed = true;
        W.Toast.show({ text: W.t('{name} ya está en tus contactos', { name: a.name || W.t('Alguien') }), type: 'success', icon: 'users' });
      });
      Object.keys(got.links || {}).forEach(function (k) {
        if (toRequests[k]) return;
        var l = got.links[k], inv = st.social.invites[l.token];
        var old = st.social.friends[k] || {};
        st.social.friends[k] = Object.assign({}, old, { name: l.name || old.name || '', code: l.code || old.code || '', at: Date.now(), removed: false, pending: false, kind: inv && inv.kind === 'work' ? 'work' : (l.kind === 'work' ? 'work' : 'friend') });
        if (inv) { inv.uses = (inv.uses || 0) + 1; inv.at = Date.now(); }
        changed = true;
        send(k, 'accepted', { name: myName(), code: st.social.code, at: Date.now(), kind: l.kind }).catch(function () {});
        W.Toast.show({ text: W.t('{name} se ha unido con tu invitación', { name: l.name || W.t('Alguien') }), type: 'success', icon: 'users', duration: 4500 });
        W.Audio.chime();
      });
      Object.keys(got.cheers || {}).forEach(function (k) {
        var c = got.cheers[k];
        st.social.cheers.push({ id: c.id || U.uid('c'), from: k, name: c.name || '', text: String(c.text || '').slice(0, 80), at: c.at || Date.now() });
        st.social.cheers = st.social.cheers.slice(-30);
        changed = true;
        W.Toast.show({ text: W.t('{name}: «{text}»', { name: c.name || W.t('Alguien'), text: String(c.text || '').slice(0, 80) }), icon: 'send', duration: 6000 });
        W.Audio.chime();
      });
      Object.keys(got.spaces || {}).forEach(function (k) {
        var last = got.spaces[k] || {}, all = Object.assign({}, last.more);
        if (last.id) all[last.id] = last;
        Object.keys(all).forEach(function (id) {
          var sp = all[id] || {};
          if (!/^[A-Za-z0-9_-]{4,40}$/.test(id)) return;
          st.social.spaces[id] = { name: String(sp.name || 'Equipo').slice(0, 40), at: Date.now(), left: false, icon: sp.icon || '' };
          changed = true;
          W.Toast.show({ text: W.t('{name} te ha añadido al equipo «{team}»', { name: last.from || W.t('Alguien'), team: sp.name || '' }), icon: 'team', duration: 5000 });
        });
      });
      if (changed) st.notify('social');
      if (W.Chat && got.pings && Object.keys(got.pings).length) W.Chat.onPings(got.pings);
      if (Object.keys(inbox.requests).length) emit('requests');
      emit('poll');
      // Los perfiles de todos: al empezar y, después, cada minuto solo con Personas abierta (fuera de ella basta la copia guardada)
      if (Date.now() - lastProfiles > 60000 && (!lastProfiles || looking())) return loadProfiles();
      // Contactos nuevos: su foto y su nombre, al momento
      if (fresh.length) return loadProfiles(fresh);
    }).catch(function (e) { try { fail(e); } catch (x) { /* ya avisado */ } }).then(function () {
      polling = null;
      if (pollAgain) { pollAgain = false; poll(true); }
    });
    return polling;
  }

  /* ---------- Escucha del buzón (W.Live) ---------- */
  function inboxLive() { return !!(inboxFor && W.Live && W.Live.ok('inbox')); }
  function reqFp(r) { return Object.keys(r || {}).sort().map(function (k) { return k + ':' + ((r[k] || {}).at || 0); }).join(','); }
  /** Escucha tu buzón mientras la comunidad está activa (y deja de escucharlo si no) */
  function watchInbox() {
    var me = ready() ? uid() : null;
    if (inboxFor === me) return;
    if (inboxFor && W.Live) W.Live.stop('inbox');
    inboxFor = null;
    if (!me || !W.Live || !W.Live.available()) return;
    inboxFor = me;
    W.Live.watch('inbox', function (L, d) { return L.docLive(d, 'inbox', me); }, function (snap) {
      if (uid() !== me) return;
      var d = snap.exists() ? snap.data() || {} : {};
      // Los avisos de mensajes sobran mientras se escucha la lista de chats (ya trae cada mensaje): se quedan en el
      // buzón hasta la próxima vez que se vacíe y no cuestan otra lectura por mensaje
      var chatsLive = !!(W.Chat && W.Chat.listLive && W.Chat.listLive());
      var busy = BOXES.some(function (b) { return b !== 'requests' && !(b === 'pings' && chatsLive) && Object.keys(d[b] || {}).length; });
      // Solo se lee y se vacía si trae algo nuevo (las solicitudes se quedan hasta que respondas)
      if (!busy && reqFp(d.requests) === reqFp(inbox.requests)) return;
      if (polling) pollAgain = true; else poll(true);
    });
  }
  function loadProfiles(ids) {
    lastProfiles = Date.now();
    var list = ids || S().friends().map(function (f) { return f.uid; });
    return Promise.all(list.map(function (id) {
      return F().getDoc(ref('profiles', id)).then(function (s) { if (s.exists()) profiles[id] = s.data(); }).catch(function () { /* perfil no publicado */ });
    })).then(function () { saveCache(); emit('profiles'); if (W.Router) W.Router.refresh(); });
  }

  /* ---------- Contactos ---------- */
  function normCode(code) { return String(code || '').toUpperCase().replace(/\s+/g, '').replace(/^WH(?!-)/, 'WH-'); }
  function addByCode(code, kind) {
    code = normCode(code);
    if (!/^WH-[A-Z0-9]{6}$/.test(code)) { W.Toast.show({ text: W.t('Los códigos son así: WH-7K3Q9P'), type: 'danger' }); return Promise.resolve(false); }
    if (code === S().social.code) { W.Toast.show({ text: W.t('Ese es tu propio código'), icon: 'info' }); return Promise.resolve(false); }
    return ensureEnabled().then(function () { return F().getDoc(ref('codes', code)); }).then(function (s) {
      if (!s.exists()) { W.Toast.show({ text: W.t('No hay nadie con ese código. Revisa que esté bien escrito.'), type: 'danger' }); return false; }
      var to = s.data().uid, f = S().social.friends[to];
      if (f && !f.removed && !f.pending) { W.Toast.show({ text: W.t('Ya está en tus contactos'), icon: 'users' }); return false; }
      return send(to, 'requests', { name: myName(), code: S().social.code, at: Date.now(), kind: kind === 'work' ? 'work' : 'friend' }).then(function () {
        S().setFriend(to, { name: '', code: code, removed: false, pending: true, kind: kind === 'work' ? 'work' : 'friend' });
        W.Toast.show({ text: W.t('Solicitud enviada. Le llegará al momento.'), type: 'success', icon: 'send' });
        return true;
      }, function (e) {
        if (!denied(e)) throw e;
        sorry(e, W.t('No se le puede enviar una solicitud a esta persona.'));
        return false;
      });
    }).catch(function (e) { try { fail(e); } catch (x) { /* ya avisado */ } W.Toast.show({ text: blocker() ? blocker().title : W.t('No se pudo enviar'), type: 'danger' }); return false; });
  }
  function answer(fromUid, accept, kind) {
    var st = S(), me = uid(), req = inbox.requests[fromUid] || {}, k = (kind || req.kind) === 'work' ? 'work' : 'friend';
    // Primero se le dice que has aceptado y después se quita la solicitud: si algo falla a medias, sigue ahí y se puede repetir
    return online(function () {
      if (!accept) return Promise.resolve(false);
      return send(fromUid, 'accepted', { name: myName(), code: st.social.code, at: Date.now(), kind: k }).then(function () { return true; }, function (e) { if (denied(e)) return false; throw e; });
    }).then(function (told) {
      return F().runTransaction(DB(), function (tx) {
        var r = ref('inbox', me);
        return tx.get(r).then(function (snap) {
          var d = snap.exists() ? snap.data() : {}, reqs = Object.assign({}, d.requests || {});
          delete reqs[fromUid];
          var out = { requests: reqs }; BOXES.forEach(function (b) { if (b !== 'requests') out[b] = d[b] || {}; });
          tx.set(r, out);
        });
      }).then(function () { return told; });
    }).then(function (told) {
      delete inbox.requests[fromUid];
      emit('requests');
      if (!told) {
        if (accept) W.Toast.show({ text: W.t('Ya no se puede conectar con esta persona.'), icon: 'info' });
        W.Router.refresh(); return;
      }
      st.setFriend(fromUid, { name: req.name || '', code: req.code || '', removed: false, pending: false, kind: k });
      W.Toast.show({ text: W.t('Ya estáis conectados'), type: 'success', icon: 'users' });
      return loadProfiles([fromUid]);
    }).catch(function (e) { sorry(e, accept ? W.t('No se pudo aceptar la solicitud. Inténtalo con conexión.') : W.t('No se pudo rechazar la solicitud. Inténtalo con conexión.')); });
  }
  function cheer(f, text) {
    return send(f.uid, 'cheers', { name: myName(), text: text, at: Date.now(), id: U.uid('c') }).then(function () {
      S().setMeta('cheersSent', (S().meta.cheersSent || 0) + 1);
      W.Toast.show({ text: W.t('Ánimo enviado a {name}', { name: f.name || W.t('tu contacto') }), icon: 'send' });
      W.Audio.boop();
    }).catch(function (e) { sorry(e, W.t('No se pudo enviar. Inténtalo con conexión.')); });
  }

  /* ---------- Invitaciones por enlace o QR ---------- */
  // Clave de las invitaciones y de los enlaces de equipo: es un secreto, así que va con el generador criptográfico
  function token() { return U.randomChars(12, 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'); }
  /** Tu invitación (una para amigos y otra para trabajo; se reutiliza hasta que la renueves) */
  function invite(kind) {
    var st = S(), inv = st.social.invites, k = kind === 'work' ? 'work' : 'friend';
    var found = Object.keys(inv).filter(function (t) { return !inv[t].off && inv[t].kind === k; })[0];
    if (!found) { found = token(); inv[found] = { at: Date.now(), kind: k, uses: 0, off: false }; st.notify('social'); }
    return found;
  }
  function renewInvites() {
    var inv = S().social.invites;
    Object.keys(inv).forEach(function (t) { inv[t].off = true; inv[t].at = Date.now(); });
    S().notify('social');
    W.Toast.show({ text: W.t('Enlaces renovados: los anteriores ya no conectan solos'), icon: 'refresh' });
  }

  /* ---------- Equipos ---------- */
  function teamRef(id) { return ref('spaces', id); }
  function loadTeam(id) {
    return F().getDoc(teamRef(id)).then(function (s) { teamData[id] = s.exists() ? s.data() : null; emit('team'); return teamData[id]; });
  }
  function editTeam(id, fn) {
    return online(function () {
      return F().runTransaction(DB(), function (tx) {
        return tx.get(teamRef(id)).then(function (s) {
          if (!s.exists()) throw new Error('sin equipo');
          var d = s.data(); d.tasks = Array.isArray(d.tasks) ? d.tasks : [];
          fn(d); d.updatedAt = Date.now();
          tx.set(teamRef(id), d);
          return d;
        });
      });
    }).then(function (d) { teamData[id] = d; emit('team'); return d; });
  }
  /** Los datos de tus equipos que aún no se han traído (p. ej., para saber cuáles creaste tú) */
  function loadTeams() {
    return Promise.all(People.teams().filter(function (t) { return !teamData[t.id]; }).map(function (t) { return loadTeam(t.id).catch(function (e) { if (!denied(e)) throw e; }); }));
  }
  /**
   * Le avisa de que está en el equipo. En el buzón solo hay un sitio por persona: en `more` se juntan todos los equipos a los
   * que la has añadido y aún no ha visto (las versiones anteriores solo leen el último, que va suelto).
   */
  function tellAdded(to, id, d) {
    var x = { id: id, name: d.name, icon: d.icon || '', from: myName(), at: Date.now(), more: {} };
    x.more[id] = { name: d.name, icon: d.icon || '' };
    return send(to, 'spaces', x).catch(function () { /* lo verá si entra con el enlace */ });
  }
  function createTeam(name, members, icon) {
    var st = S(), id = U.uid('sp').replace(/[^A-Za-z0-9_-]/g, ''), me = uid(), m = {};
    m[me] = myName();
    members.forEach(function (f) { m[f.uid] = f.name || 'Contacto'; });
    var d = { name: String(name).slice(0, 40), icon: icon || 'team', owner: me, members: m, joinKey: token(), joins: {}, tasks: [], pages: {}, pdel: {}, createdAt: Date.now(), updatedAt: Date.now() };
    return ensureEnabled().then(function () { return F().setDoc(teamRef(id), d); }).then(function () {
      teamData[id] = d;
      st.social.spaces[id] = { name: d.name, at: Date.now(), left: false, icon: d.icon };
      st.notify('social');
      return Promise.all(members.map(function (f) { return tellAdded(f.uid, id, d); }));
    }).then(function () { return id; });
  }
  function addToTeam(id, people) {
    var d = teamData[id];
    if (!d || d.owner !== uid()) return Promise.reject({ code: 'owner' });
    return editTeam(id, function (x) { people.forEach(function (f) { x.members[f.uid] = f.name || 'Contacto'; }); }).then(function (x) {
      return Promise.all(people.map(function (f) { return tellAdded(f.uid, id, x); }));
    });
  }
  /** Lo que la nube no le deja ver ni cambiar a esta cuenta no es suyo (o ya no existe): como si no hubiera nada */
  function allowed(p) { return W.Auth.step(p).catch(function (e) { if (e && e.code === 'permission-denied') return null; throw e; }); }
  /** El equipo, si sigues en él, y si ya no queda nadie más */
  function myTeam(id) {
    return allowed(loadTeam(id)).then(function (d) { return d && d.members && d.members[uid()] ? { d: d, alone: Object.keys(d.members).length === 1 } : null; });
  }
  function withoutMe(x) { delete x.members[uid()]; if (x.joins) delete x.joins[uid()]; }
  /** Te quita de un equipo en la nube (`more`: lo que se cambie además en él) y de su chat: si no, te seguiría llegando lo que se escriba */
  function takeMeOut(id, more) {
    return editTeam(id, function (x) { withoutMe(x); if (more) more(x); }).then(function (d) { return W.Chat ? W.Chat.syncTeam(id, d) : null; });
  }
  /** En este dispositivo ya no estás en el equipo */
  function dropped(id) {
    var sp = S().social.spaces;
    if (!sp[id] || sp[id].left) return;
    sp[id] = Object.assign({}, sp[id], { left: true, at: Date.now() });
    S().notify('social');
    if (W.Pages) W.Pages.dropTeam(id);
  }
  /**
   * Sales de un equipo: primero en la nube (si no, los demás te seguirían viendo en él) y después aquí. Falla sin conexión.
   * Si no queda nadie más, el equipo se queda como está: no lo ve nadie, y se borra al eliminar la cuenta (quit).
   */
  function leaveTeam(id) {
    return myTeam(id).then(function (t) { return t && !t.alone ? allowed(takeMeOut(id)) : null; }).then(function () { dropped(id); });
  }

  /* ---------- Eliminar la cuenta ---------- */
  /** Sales de un equipo. Si no queda nadie más, se borran sus páginas y sus archivos (hay que ser miembro) y después el equipo */
  function quit(id) {
    return myTeam(id).then(function (t) {
      if (!t) return null;
      if (!t.alone) return allowed(takeMeOut(id));
      return W.Auth.eraseAll(F().collection(DB(), 'spaces', id, 'pages')).then(function () { return W.Files ? W.Files.deleteTeam(id) : null; }).then(function () {
        // Borrarlo del todo solo le deja la nube a quien lo creó: si no, se queda vacío
        return t.d.owner === uid() ? W.Auth.erase([teamRef(id)]) : takeMeOut(id, function (x) { x.name = ''; x.tasks = []; x.pages = {}; x.pdel = {}; delete x.pack; });
      });
    }).then(function () { dropped(id); });
  }
  /** Nada a medias: se resuelve al acabar lo que se esté leyendo o publicando (con W.Auth.quiet) */
  function idle() { clearTimeout(publishTimer); return Promise.all([polling, publishing]); }
  /**
   * Sales de tus equipos y devuelve lo que se borra al final: tu perfil público, tu buzón, tu código de contacto y a quién
   * habías bloqueado. `cloud`: los datos de la cuenta en la nube, por si aquí aún no han llegado.
   */
  function deleteRemote(cloud) {
    var me = uid(), out = [ref('profiles', me), ref('inbox', me)], teams = {}, codes = {};
    [S().social, (cloud && cloud.social) || {}].forEach(function (x) {
      // También los equipos de los que ya saliste: si no quedaba nadie más, siguen en la nube
      Object.keys(x.spaces || {}).forEach(function (id) { teams[id] = 1; });
      if (x.code) codes[x.code] = 1;
    });
    return Object.keys(teams).reduce(function (pr, id) { return pr.then(function () { return quit(id); }); }, Promise.resolve()).then(function () {
      return W.Auth.step(F().getDocs(F().query(F().collection(DB(), 'blocks'), F().where('by', '==', me))));
    }).then(function (snap) {
      snap.forEach(function (d) { out.push(d.ref); });
      return Promise.all(Object.keys(codes).map(function (c) {
        return allowed(F().getDoc(ref('codes', c))).then(function (s) { if (s && s.exists() && s.data().uid === me) out.push(ref('codes', c)); });
      }));
    }).then(function () { return out; });
  }
  /** Se vuelve a publicar como siempre. `lost`: en la nube puede faltar tu perfil, tu código o tus bloqueos */
  function resume(lost) {
    if (!lost || !ready()) { publish(); return; }
    enable().catch(function () { /* ya avisado */ });
    var m = allBlocks(); Object.keys(m).forEach(function (who) { delete m[who].ok; });
    saveBlocked(m); loadBlocked();
  }
  /** Entrar en un equipo con su enlace (la clave del enlace lo autoriza) */
  function joinTeam(id, key, name) {
    var me = uid(), st = S();
    if (!/^[A-Za-z0-9_-]{4,40}$/.test(id) || !/^[A-Za-z0-9]{6,24}$/.test(key)) return Promise.reject({ code: 'invalid' });
    var patch = {}; patch['members.' + me] = myName(); patch['joins.' + me] = key;
    return ensureEnabled().then(function () { return F().updateDoc(teamRef(id), patch); }).then(function () {
      st.social.spaces[id] = { name: String(name || 'Equipo').slice(0, 40), at: Date.now(), left: false, icon: 'team' };
      st.notify('social');
      return loadTeam(id).then(function (d) {
        if (d && d.name && d.name !== name) { st.social.spaces[id].name = d.name; st.notify('social'); }
        if (W.PageSync) W.PageSync.now();
        return d;
      });
    });
  }
  function teamLink(id) {
    var d = teamData[id];
    if (!d || !d.joinKey) return null;
    return W.Invite ? W.Invite.teamLink(id, d.joinKey, d.name) : null;
  }
  function renewTeamLink(id) {
    return editTeam(id, function (x) { x.joinKey = token(); });
  }
  /** Personas de un equipo (con su nombre y si son contacto tuyo) */
  function teamMembers(id) {
    var d = teamData[id]; if (!d) return [];
    return Object.keys(d.members || {}).map(function (k) { return { uid: k, name: k === uid() ? myName() : d.members[k], owner: k === d.owner, me: k === uid() }; });
  }

  /* ---------- Ritmo del buzón ---------- */
  function tick() {
    watchInbox();
    if (document.hidden) return;
    if (blocksWaiting() && canUse() && navigator.onLine !== false && Date.now() - blocksAt > 60000) loadBlocked();
    if (!ready()) return;
    if (inboxLive()) {
      // Vuelve a haber conexión: fuera el aviso (el buzón no trae nada nuevo que lo quite)
      if (errorState && navigator.onLine !== false) poll();
      // Escuchando: el buzón llega solo. Los perfiles de tus contactos, cada minuto con Personas abierta
      if (looking() && lastPoll && Date.now() - lastProfiles > 60000) loadProfiles();
      return;
    }
    var active = S().activeScreen === 'friends' || S().activeScreen === 'chats';
    var every = active ? 7000 : 30000;
    // Sin tocar la app durante un rato, el buzón se mira con menos frecuencia
    if (W.Sync && W.Sync.idleFor && W.Sync.idleFor() > 120000) every = Math.max(every, W.Sync.pollEvery(W.Sync.idleFor()));
    if (failures) every = Math.min(120000, every * Math.pow(2, Math.min(failures, 4)));
    if (Date.now() - lastPoll >= every) poll();
  }

  /* ---------- Bloquear y denunciar ---------- */
  var BKEY = 'whider.blocked.v1';
  /**
   * Copia local de tus bloqueos: { uid: { name, at, ok, off } }. Manda la nube; sin `ok`, es algo hecho aquí que aún no le ha
   * llegado (bloquear o, con `off`, desbloquear): se repite hasta que llegue (loadBlocked).
   */
  function allBlocks() { try { return JSON.parse(localStorage.getItem(BKEY) || '{}') || {}; } catch (e) { return {}; } }
  function saveBlocked(m) { if (S().signedOut()) return; try { localStorage.setItem(BKEY, JSON.stringify(m)); } catch (e) { /* sin espacio */ } }
  /** Personas bloqueadas en esta cuenta: { uid: { name, at } } */
  function blockedMap() { var m = allBlocks(), out = {}; Object.keys(m).forEach(function (k) { if (!m[k].off) out[k] = m[k]; }); return out; }
  function blocksWaiting() { var m = allBlocks(); return Object.keys(m).filter(function (k) { return !m[k].ok; }).length; }
  /** Lleva a la nube un bloqueo o un desbloqueo hecho aquí. Se resuelve cuando la nube lo tiene */
  function pushBlock(who) {
    var x = allBlocks()[who], r = ref('blocks', uid() + '_' + who);
    if (!x || x.ok) return Promise.resolve();
    // Lo que ya está hecho en la nube (desde otro dispositivo) no lo deja repetir: no es un fallo
    return (x.off ? F().deleteDoc(r) : F().setDoc(r, { by: uid(), who: who, at: x.at || Date.now() })).catch(function (e) { if (!denied(e)) throw e; }).then(function () {
      var m = allBlocks(), y = m[who];
      if (!y || y.at !== x.at || !y.off !== !x.off) return;   // ha cambiado mientras tanto
      if (y.off) delete m[who]; else y.ok = 1;
      saveBlocked(m);
    });
  }
  function setBlock(who, x) {
    var m = allBlocks(); m[who] = Object.assign({ name: '', at: Date.now() }, x); saveBlocked(m);
    emit('blocked');
    if (!canUse()) return Promise.resolve(true);
    blocksAt = Date.now();
    return online(function () { return pushBlock(who); }).then(function () { return true; });
  }
  /**
   * Bloquear: ya no puede escribirte (ni solicitudes, ni ánimos, ni mensajes en vuestro chat de dos) y
   * deja de estar en tus contactos. Lo comprueban las reglas de la nube, no solo la app.
   */
  function block(who, name) {
    if (!who || who === uid()) return Promise.resolve(false);
    S().setFriend(who, { removed: true });
    if (inbox.requests && inbox.requests[who]) { delete inbox.requests[who]; emit('requests'); }
    return setBlock(who, { name: name || '' });
  }
  function unblock(who) { return setBlock(who, { name: (allBlocks()[who] || {}).name || '', off: 1 }); }
  /** Trae la lista de bloqueos de la nube y lleva a ella lo que aún no tiene. Lo desbloqueado en otro dispositivo, también aquí */
  function loadBlocked() {
    if (!canUse() || !F().query || W.Auth.quiet) return Promise.resolve();
    var me = uid(), t0 = Date.now();
    blocksAt = t0;
    return F().getDocs(F().query(F().collection(DB(), 'blocks'), F().where('by', '==', me))).then(function (snap) {
      if (uid() !== me) return null;
      var m = allBlocks(), cloud = {};
      snap.forEach(function (d) { var x = d.data(); if (x && x.who) cloud[x.who] = x.at || Date.now(); });
      Object.keys(m).forEach(function (k) {
        // Lo hecho aquí mientras llegaba la respuesta no está en ella
        if (m[k].at >= t0) return;
        if (!cloud[k] && (m[k].ok || m[k].off)) delete m[k];
        else if (cloud[k] && !m[k].off) m[k].ok = 1;
      });
      Object.keys(cloud).forEach(function (k) { if (!m[k]) m[k] = { name: (profiles[k] || {}).name || '', at: cloud[k], ok: 1 }; });
      saveBlocked(m); emit('blocked');
      return Promise.all(Object.keys(m).map(pushBlock));
    }).catch(function (e) { console.warn('Bloqueos:', e && (e.code || e.message)); });
  }
  /**
   * Denunciar a alguien o algo que escribió. Queda guardado para revisarlo (consola de Firebase) y,
   * si quieres, se prepara un correo al equipo de WHIDER con los detalles.
   */
  function report(o) {
    var data = { by: uid(), who: String(o.who || '').slice(0, 128), reason: String(o.reason || 'otro').slice(0, 40), where: String(o.where || '').slice(0, 160), excerpt: String(o.excerpt || '').slice(0, 600), at: Date.now() };
    if (!canUse()) return Promise.reject({ code: 'unavailable' });
    return F().setDoc(ref('reports', U.uid('r')), data).then(function () { return true; });
  }

  var REASONS = [
    { value: 'spam', label: W.t('Spam o publicidad') }, { value: 'acoso', label: W.t('Acoso o insultos') },
    { value: 'inapropiado', label: W.t('Contenido inapropiado') }, { value: 'suplantacion', label: W.t('Se hace pasar por otra persona') },
    { value: 'otro', label: W.t('Otro motivo') }
  ];
  /** Hoja para denunciar: el motivo y, si quieres, bloquear a la vez */
  function reportSheet(o) {
    return W.Sheet.choose({ title: o.name ? W.t('Denunciar a {name}', { name: o.name }) : W.t('Denunciar'), options: REASONS }).then(function (reason) {
      if (!reason) return false;
      return report({ who: o.who, reason: reason, where: o.where || '', excerpt: o.excerpt || '' }).then(function () {
        W.Toast.show({ text: W.t('Gracias. La denuncia queda registrada para revisarla.'), icon: 'shield', type: 'success', duration: 6000,
          action: blockedMap()[o.who] ? null : { label: W.t('Bloquear'), fn: function () { blockConfirm(o.who, o.name); } } });
        return true;
      }).catch(function () { W.Toast.show({ text: W.t('No se pudo enviar la denuncia. Inténtalo con conexión.'), type: 'danger' }); return false; });
    });
  }
  function blockConfirm(who, name) {
    return W.Sheet.confirm({ title: name ? W.t('¿Bloquear a {name}?', { name: name }) : W.t('¿Bloquear?'), text: W.t('No podrá enviarte solicitudes, ánimos ni mensajes en vuestro chat, y sale de tus contactos. No se le avisa. Puedes deshacerlo en Ajustes → Privacidad.'), ok: W.t('Bloquear'), danger: true })
      .then(function (ok) {
        if (!ok) return false;
        return block(who, name).then(function () { W.Toast.show({ text: W.t('Has bloqueado a {name}', { name: name || W.t('esta persona') }), icon: 'hand' }); return true; })
          .catch(function () { W.Toast.show({ text: W.t('Bloqueada en este dispositivo; se guardará en la nube al volver la conexión'), icon: 'hand' }); return true; });
      });
  }

  /** Al cerrar la sesión: los perfiles, las solicitudes y los bloqueos de la cuenta no se quedan en este dispositivo */
  function forget() {
    profiles = {}; inbox = { requests: {} }; teamData = {}; lastPoll = lastProfiles = 0; unpublished = false;
    [CACHE_KEY, BKEY].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { /* bloqueado */ } });
    emit('requests');
  }

  var People = {
    forget: forget,
    CHEERS: CHEERS,
    REASONS: REASONS,
    block: block, unblock: unblock, report: report, loadBlocked: loadBlocked, reportSheet: reportSheet, blockConfirm: blockConfirm,
    blocked: blockedMap, blocksWaiting: blocksWaiting,
    isBlocked: function (who) { return !!blockedMap()[who]; },
    subscribe: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; },
    uid: uid, ready: ready, canUse: canUse, blocker: blocker, error: function () { return errorState; },
    /** ¿Se escucha el buzón? (las solicitudes, los ánimos y los avisos llegan al momento) */
    live: inboxLive,
    enable: enable, ensureEnabled: ensureEnabled, poll: poll, publish: publish, schedulePublish: schedulePublish, loadProfiles: loadProfiles, myName: myName, send: send,
    profile: function (id) { return profiles[id] || null; },
    profiles: function () { return profiles; },
    requests: function () { var bl = blockedMap(), out = {}; Object.keys(inbox.requests || {}).forEach(function (k) { if (!bl[k]) out[k] = inbox.requests[k]; }); return out; },
    pendingCount: function () { return Object.keys(People.requests()).length; },
    contacts: function (kind) { var bl = blockedMap(); return S().friends().filter(function (f) { return !bl[f.uid] && (!kind || (f.kind || 'friend') === kind); }); },
    addByCode: addByCode, answer: answer, cheer: cheer,
    setKind: function (id, kind) { S().setFriend(id, { kind: kind === 'work' ? 'work' : 'friend' }); },
    remove: function (id) { S().setFriend(id, { removed: true }); },
    invite: invite, renewInvites: renewInvites,
    teams: function () { var sp = S().social.spaces; return Object.keys(sp).filter(function (k) { return !sp[k].left; }).map(function (k) { return { id: k, name: sp[k].name, icon: sp[k].icon || 'team' }; }); },
    team: function (id) { return teamData[id] || null; },
    /** El documento de un equipo, tal y como le llega al Cuaderno (que lo escucha): así se sabe quién está en él sin pedirlo otra vez */
    seen: function (id, d) {
      var had = teamData[id];
      if (!d || !d.members || (had && (had.updatedAt || 0) > (d.updatedAt || 0))) return;
      teamData[id] = d;
      if (!had || JSON.stringify(had.members) !== JSON.stringify(d.members)) emit('team');
      else if (JSON.stringify(had.tasks) !== JSON.stringify(d.tasks)) emit('tasks');
    },
    deleteRemote: deleteRemote, idle: idle, resume: resume,
    loadTeam: loadTeam, loadTeams: loadTeams, editTeam: editTeam, createTeam: createTeam, addToTeam: addToTeam, leaveTeam: leaveTeam, joinTeam: joinTeam, teamLink: teamLink, renewTeamLink: renewTeamLink, teamMembers: teamMembers,
    init: function () {
      clearInterval(ticker);
      ticker = setInterval(tick, 3000);
      // Los bloqueos se ponen al día con la nube una vez por sesión y, si algo no le había llegado, al volver la conexión
      var blocksFor = null;
      if (W.Sync) W.Sync.onStatus(function (s) {
        if (s !== 'synced' || !canUse()) return;
        if (blocksFor !== uid() || blocksWaiting()) { blocksFor = uid(); loadBlocked(); }
        if (unpublished && ready()) publish();
      });
      S().subscribe(function (reason) { if (ready() && reason === 'profile') schedulePublish(); });
      if (W.Sync) W.Sync.onStatus(function (s) { if (s === 'synced' && ready() && !lastPoll) { publish(); poll(true); } });
      document.addEventListener('visibilitychange', function () { if (!document.hidden && ready() && Date.now() - lastPoll > 5000 && !inboxLive()) poll(true); });
    }
  };
  W.People = People;
  // Compatibilidad con la 6.0
  W.Friends = { init: People.init, poll: People.poll, publish: People.publish, enable: People.enable, addFriend: function (c) { return addByCode(c); }, answer: answer, pendingCount: People.pendingCount };
})(window.Whider);
