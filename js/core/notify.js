/**
 * WHIDER · Motor de avisos: recordatorios previos, alertas por incumplimiento,
 * recordatorios de hábitos, horas de silencio, notificaciones del sistema y
 * recordatorios nativos (Android).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';

  var U = W.U, S = function () { return W.State; };
  var timer = null;
  var ICON = 'icons/icon-192.png';

  function bridge() {
    var b = window.WhiderAndroid;
    return b && typeof b.showNotification === 'function' ? b : null;
  }

  function remindMinutes(t) {
    return typeof t.remindBefore === 'number' ? t.remindBefore : S().settings.remindBefore;
  }

  /** ¿Está el instante (ms) dentro de las horas de silencio? */
  function quietAt(ts) {
    var q = S().settings.quietHours;
    if (!q.enabled) return false;
    var d = new Date(ts), m = d.getHours() * 60 + d.getMinutes();
    var from = U.hmToMin(q.from), to = U.hmToMin(q.to);
    return from <= to ? (m >= from && m < to) : (m >= from || m < to);
  }

  /** Si un aviso cae en horas de silencio, se retrasa hasta que terminan */
  function afterQuiet(ts) {
    if (!quietAt(ts)) return ts;
    var q = S().settings.quietHours, d = new Date(ts), to = q.to.split(':');
    var end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), +to[0], +to[1], 0, 0);
    if (end.getTime() <= ts) end.setDate(end.getDate() + 1);
    return end.getTime();
  }

  /**
   * Pregunta al navegador. Safari puede cambiar el permiso y no contestar (o contestar antes de cambiarlo), así que vale
   * lo que diga el propio permiso; la respuesta, solo si no cambia (la pregunta se ha cerrado sin más).
   */
  var asked = 0;   // solo cuenta la última pregunta: una cerrada sin contestar puede quedarse esperando
  function ask() {
    return new Promise(function (resolve) {
      var mine = ++asked, was = Notification.permission, tries = 50, answer, wait;
      function look() {
        clearTimeout(wait);
        if (mine !== asked) return;
        var now = Notification.permission;
        if (now === was && (!answer || (answer !== was && tries-- > 0))) { wait = setTimeout(look, answer ? 100 : 500); return; }
        asked++;
        resolve(now === was ? answer : now);
      }
      function heard(res) { answer = res; look(); }
      var r = Notification.requestPermission(heard);
      if (r && r.then) r.then(heard);
      look();
    });
  }

  var Notify = {
    init: function () {
      Notify.check();
      if (timer) clearInterval(timer);
      timer = setInterval(Notify.check, 15000);
      // Al salir de la app los avisos quedan puestos ya: Android puede cerrarla (o tú, desde las recientes) en ese momento
      document.addEventListener('visibilitychange', function () { if (document.hidden) Notify.sync(); else Notify.check(); });
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', function (e) {
          if (e.data && e.data.type === 'open-screen' && W.Router) W.Router.go(e.data.screen || 'home');
        });
      }
      S().subscribe(Notify.scheduleSync);
      Notify.scheduleSync();
    },

    isQuiet: function () { return quietAt(Date.now()); },

    /* ---------- Permisos ---------- */
    permission: function () {
      var b = bridge();
      if (b) { try { return b.getNotificationPermission(); } catch (e) { return 'default'; } }
      if (!('Notification' in window)) return 'unsupported';
      return Notification.permission;
    },
    request: function () {
      var b = bridge();
      if (b) { try { b.requestNotificationPermission(); } catch (e) { /* sin puente */ } return Promise.resolve(Notify.permission()); }
      if (!('Notification' in window)) {
        W.Toast.show({ text: W.t('Este dispositivo no admite notificaciones del sistema'), type: 'danger' });
        return Promise.resolve('unsupported');
      }
      return ask().then(function (res) {
        if (res === 'granted') W.Toast.show({ text: W.t('Notificaciones activadas'), type: 'success', icon: 'bell' });
        else if (res === 'denied') W.Toast.show({ text: W.t('Bloqueadas: actívalas en los ajustes del navegador'), type: 'danger' });
        Notify.emit();
        return res;
      });
    },
    /** La app Android llama aquí tras el diálogo de permiso */
    onNativePermissionResult: function (granted) {
      W.Toast.show({ text: granted ? W.t('Notificaciones activadas') : W.t('Permiso de notificaciones denegado'), type: granted ? 'success' : 'danger' });
      Notify.emit();
      Notify.scheduleSync();
    },
    emit: function () { S().notify('permission'); },
    /**
     * Cuándo puede avisar: '' (siempre: las apps de Android y del ordenador), 'open' (una web, mientras está abierta: cerrada,
     * nada la despierta) o 'screen' (en un móvil, mientras está en pantalla: en segundo plano el sistema la para).
     */
    only: function () {
      if (window.WhiderAndroid || window.WhiderDesktop) return '';
      return window.matchMedia && matchMedia('(pointer: coarse)').matches ? 'screen' : 'open';
    },
    /**
     * Android 12+: ¿puede avisar a la hora exacta? 'granted', 'denied' o '' (no hace falta permiso, o no es Android).
     * Desde Android 14 viene denegado, y sin él el sistema puede retrasar los avisos hasta una hora.
     */
    exact: function () {
      var b = window.WhiderAndroid;
      if (!b || typeof b.exactAlarms !== 'function') return '';
      try { var v = b.exactAlarms(); return v === 'unneeded' ? '' : v; } catch (e) { return ''; }
    },
    /** Abre el ajuste de Android para permitirlo («Alarmas y recordatorios») */
    requestExact: function () { try { window.WhiderAndroid.requestExactAlarms(); } catch (e) { /* sin puente */ } },

    /* ---------- Notificación del sistema ---------- */
    /** tag: «whider-<tarea>:pre» o «:due», como las alarmas de Android (ReminderReceiver): la misma no sale dos veces */
    system: function (title, body, tag) {
      var b = bridge();
      if (b) { try { b.showNotification(title, body, tag); } catch (e) { /* sin puente */ } return; }
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      var opts = { body: body, tag: tag, renotify: true, icon: ICON, badge: ICON, data: { screen: 'home' } };
      var direct = function () {
        try {
          var n = new Notification(title, opts);
          n.onclick = function () {
            // En la app de escritorio la ventana puede estar oculta en la bandeja
            if (window.WhiderDesktop) window.WhiderDesktop.showWindow(); else window.focus();
            if (W.Router) W.Router.go('home');
            n.close();
          };
        } catch (e) { /* Android Chrome exige el Service Worker */ }
      };
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.getRegistration().then(function (reg) {
          if (reg && reg.showNotification) return reg.showNotification(title, opts);
          direct();
        }).catch(direct);
      } else direct();
    },

    /* ---------- Motor de comprobación ---------- */
    check: function () {
      var st = S();
      if (!st) return;
      // Durante la presentación inicial no se interrumpe con avisos
      if ((W.Onboarding && W.Onboarding.isOpen()) || (W.AuthScreen && W.AuthScreen.isOpen())) return;
      if (Notify.isQuiet()) { Notify.emitBadge(); return; }
      var now = Date.now(), alerts = [], reminders = [], dirty = false;
      var rewarn = st.settings.rewarn;

      st.tasks.forEach(function (t) {
        if (t.done || !t.warn || !t.date) return;
        var deadline = U.deadlineTs(t.date, t.time);
        var before = remindMinutes(t);

        // Recordatorio previo (solo tareas con hora)
        if (t.time && before > 0 && now >= deadline - before * 60000 && now < deadline && t.remindedAt !== deadline) {
          t.remindedAt = deadline; dirty = true; reminders.push(t);
        }
        // Alerta por incumplimiento
        if (now >= deadline) {
          var first = !t.warnedAt || t.warnedAt < deadline;
          var again = rewarn > 0 && t.warnedAt && now - t.warnedAt >= rewarn * 60000;
          if (first || again) { t.warnedAt = now; dirty = true; alerts.push(t); }
        }
      });

      reminders.forEach(function (t) {
        var mins = Math.max(1, Math.round((U.deadlineTs(t.date, t.time) - now) / 60000));
        Notify.system(t.text, W.t('Vence en {n} ({time})', { n: U.plural(mins, 'minuto', 'minutos'), time: U.fmtTime(t.time) }), 'whider-' + t.id + ':pre');
      });
      if (reminders.length) {
        var r0 = reminders[0], m0 = Math.max(1, Math.round((U.deadlineTs(r0.date, r0.time) - now) / 60000));
        W.Toast.show({ text: reminders.length === 1 ? W.t('«{text}» vence en {m0} min', { text: r0.text, m0: m0 }) : U.plural(reminders.length, 'tarea vence pronto', 'tareas vencen pronto'), icon: 'clock', type: 'info' });
      }
      alerts.forEach(function (t) {
        var reason = t.time && t.date === U.today() ? W.t('Superó la hora límite ({time})', { time: U.fmtTime(t.time) }) : W.t('Venció {day}', { day: U.inline(U.fmtDay(t.date)) });
        Notify.system(t.text, reason + ' · ' + W.t('Sigue pendiente'), 'whider-' + t.id + ':due');
      });
      // Dentro de la app, un único aviso aunque venzan varias tareas a la vez
      if (alerts.length === 1) {
        var one = alerts[0];
        W.Toast.show({ text: W.t('«{text}» sigue pendiente', { text: one.text }), type: 'danger', icon: 'alert', duration: 7000,
          action: { label: W.t('Completar'), fn: function () { var x = st.find(one.id); if (x && !x.done) { st.setDone(one.id, true); W.Audio.success(); } } } });
      } else if (alerts.length > 1) {
        W.Toast.show({ text: U.plural(alerts.length, 'tarea sigue pendiente', 'tareas siguen pendientes'), type: 'danger', icon: 'alert', duration: 7000,
          action: { label: W.t('Ver'), fn: function () { W.Router.go('home'); } } });
      }

      if (alerts.length) { W.Audio.warning(); W.Audio.vibrate([70, 60, 70, 60, 140]); }
      else if (reminders.length) { W.Audio.chime(); W.Audio.vibrate([30, 50, 30]); }
      if (dirty) st.save();
      Notify.emitBadge();
    },

    emitBadge: function () {
      var n = S().overdueAll().length;
      if (window.WhiderDesktop && typeof window.WhiderDesktop.setBadge === 'function') { try { window.WhiderDesktop.setBadge(n); } catch (e) { /* opcional */ } }
      U.$$('[data-badge="alerts"]').forEach(function (b) {
        b.textContent = n > 9 ? '9+' : String(n);
        b.classList.toggle('show', n > 0);
      });
      // Chats sin leer y solicitudes: en Personas (arriba en el móvil; en la barra superior del ordenador)
      var unread = W.Chat ? W.Chat.unreadCount() : 0;
      var social = unread + (W.People ? W.People.pendingCount() : 0);
      U.$$('[data-badge="chats"]').forEach(function (b) {
        b.textContent = unread > 9 ? '9+' : String(unread);
        b.classList.toggle('show', unread > 0);
      });
      U.$$('[data-badge="social"]').forEach(function (b) {
        b.textContent = social > 9 ? '9+' : String(social);
        b.classList.toggle('show', social > 0);
      });
    },

    /* ---------- Recordatorios nativos con la app cerrada (Android) ---------- */
    /** Lo último que se le pasó a Android: volver a poner decenas de alarmas en cada cambio frenaba la app */
    scheduled: null,
    scheduleSync: U.debounce(function () { Notify.sync(); }, 600),
    sync: function () {
      var b = window.WhiderAndroid;
      if (!b || typeof b.syncReminders !== 'function') return;
      var now = Date.now(), horizon = now + 45 * 86400000, out = [];
      S().tasks.forEach(function (t) {
        if (t.done || !t.warn || !t.date) return;
        var deadline = U.deadlineTs(t.date, t.time);
        var before = remindMinutes(t);
        if (t.time && before > 0) {
          var pre = afterQuiet(deadline - before * 60000);
          if (pre > now && pre < deadline && pre < horizon) {
            out.push({ key: t.id + ':pre', at: pre, title: t.text, body: W.t('Vence a las {0}', { 0: U.fmtTime(t.time) }) });
          }
        }
        var due = afterQuiet(deadline);
        if (due > now && due < horizon) {
          out.push({ key: t.id + ':due', at: due, title: t.text, body: W.t('El plazo ha terminado y sigue pendiente') });
        }
      });
      // Android admite 200 (ReminderReceiver): las más próximas
      var json = JSON.stringify(out.sort(function (x, y) { return x.at - y.at; }).slice(0, 200));
      if (json === Notify.scheduled) return;
      try { b.syncReminders(json); Notify.scheduled = json; } catch (e) { /* sin puente */ }
    }
  };

  W.Notify = Notify;
})(window.Whider);
