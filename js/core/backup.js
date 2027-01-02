// @ts-check
/**
 * WHIDER · Copias de seguridad automáticas (sobre todo para quien no tiene cuenta: sus datos solo están en el
 * dispositivo)
 *  - Ordenador: una copia al día en la carpeta de datos de la app (se guardan las 10 últimas), con la lista
 *    para recuperarlas y «Abrir la carpeta».
 *  - Android (10 o posterior): una copia al día en Descargas › WHIDER › Copias (se guardan las 7 últimas).
 *    Sigue ahí aunque se desinstale la app. Antes de Android 10 no se puede guardar sin preguntar: ni se ofrece.
 *  - Navegador: no puede guardar archivos sin preguntar, así que si pasa una semana sin copia, un aviso en Hoy.
 * Con cuenta, la nube ya guarda todo: la copia automática viene apagada (se puede encender en Ajustes → Datos).
 * La copia es la misma que «Guardar una copia» (tareas, también las archivadas, Cuaderno, eventos, dibujos, hábitos y ajustes).
 * Los archivos adjuntos no van dentro (la copia solo los nombra).
 *
 * Recuperar una copia (restore): lo que ya no está vuelve, aunque se hubiera borrado; si algo está en los dos sitios,
 * se queda lo más reciente; y nunca se borra nada.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  var KEY = 'whider.backup.v1';
  var DIA = 86400000, SEMANA = 7 * DIA;

  function get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } }
  function put(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* sin almacenamiento */ } }
  function desktop() { var D = /** @type {any} */ (window).WhiderDesktop; return D && D.backup ? D.backup : null; }
  function android() { var A = /** @type {any} */ (window).WhiderAndroid; return A && A.backupWrite && !(A.canBackup && !A.canBackup()) ? A : null; }
  function signed() { return !!(W.Auth && W.Auth.user); }
  /** ¿Dónde se puede guardar sola? 'desktop', 'android' o '' (navegador: solo aviso) */
  function where() { return desktop() ? 'desktop' : android() ? 'android' : ''; }
  /** Encendida: lo que diga Ajustes o, si no se ha tocado, encendida sin cuenta y apagada con ella */
  function enabled() { var o = get(); return typeof o.on === 'boolean' ? o.on : !signed(); }
  function setEnabled(on) { var o = get(); o.on = !!on; put(o); if (on) setTimeout(function () { run(false); }, 300); }

  /** Todo lo que guarda una copia (lo mismo que «Guardar una copia») */
  function data() {
    var snap = S().snapshot();
    if (W.Pages) {
      var mine = W.Pages.all().concat(W.Pages.all({ trash: true })).filter(function (m) { return !m.team; });
      snap.pages = mine.map(function (m) { return { meta: m, content: W.Pages.content(m.id) }; });
    }
    // Las completadas hace tiempo no están en la lista, sino en el archivo de este dispositivo
    var old = S().archived();
    if (old.length) snap.archive = old;
    // Eventos, dibujos, avisos… (los dibujos hay que abrirlos antes: ready)
    if (W.Vault) snap.aparte = W.Vault.data();
    snap.backup = { app: 'WHIDER', version: W.VERSION, at: Date.now() };
    return snap;
  }

  /**
   * Hace algo con la copia entera: con los dibujos abiertos, si los hay. Sin ninguno que abrir se hace en el acto, dentro del
   * mismo toque: el navegador del iPhone solo deja guardar o compartir así.
   * @param {() => Promise<any>} fn
   */
  function whole(fn) {
    if (!W.Vault || !W.Vault.cold()) return fn();
    return W.Vault.warm().catch(function () { /* la copia sale sin ellos */ }).then(fn);
  }

  /** Un registro por días de la copia (puede venir tocada a mano): solo fechas y números */
  function byDay(m, inner) {
    var out = {};
    if (m && typeof m === 'object') Object.keys(m).forEach(function (d) {
      if (!W.Schema.isDate(d) || m[d] == null) return;
      out[d] = inner ? { min: +m[d].min || 0, sessions: +m[d].sessions || 0 } : +m[d] || 0;
    });
    return out;
  }

  /** Huella de lo que se ve, para saber si la copia ha cambiado algo */
  function look() {
    var st = S(), p = st.getProfile() || {};
    return W.Sync.fingerprint({ tasks: st.tasks, settings: st.settings, name: [p.name || '', p.photo || '', p.avatar || ''] });
  }

  /** ¿Es una copia de WHIDER? */
  function valid(d) { return !!d && typeof d === 'object' && Array.isArray(d.tasks); }

  /**
   * Junta una copia con lo que hay. Lo que falta aquí vuelve con la hora de ahora: así gana a la marca de borrado que ya
   * hay en la nube y en los demás dispositivos (si no, se volvería a borrar solo al sincronizar).
   * Devuelve cuánto ha vuelto: { tasks, lists, pages, other, changed, old } (old: la página con las versiones antiguas)
   * @param {any} d
   * @returns {{ tasks: number, lists: number, pages: number, events: number, drawings: number, other: number, changed: number, old: any }}
   */
  function restore(d) {
    var st = S(), X = W.Schema, now = Date.now(), out = { tasks: 0, lists: 0, pages: 0, events: 0, drawings: 0, other: 0, changed: 0, old: null };
    st.batch(function () {
      var here = {}, filed = {}, gone = st.syncMeta.deleted, used = {}, noted = {};
      st.tasks.forEach(function (t) { here[t.id] = t; });
      st.archived().forEach(function (t) { if (t && t.id) filed[t.id] = true; });
      var clean = function (list) { return (Array.isArray(list) ? list : []).map(function (t) { return X.cleanTask(t, null); }).filter(Boolean); };
      var tasks = clean(d.tasks), old = clean(d.archive).filter(function (t) { return t.done; });
      tasks.concat(old).forEach(function (t) { if (t.listId) used[t.listId] = true; });
      // Categorías (las de ejemplo de versiones antiguas, solo si alguna tarea las usa)
      var lists = st.reviveLists((Array.isArray(d.lists) ? d.lists : []).filter(function (l) { return used[l && l.id] || !X.isExampleList(l); }));
      out.lists = lists.back.length;

      // Tareas. Las que se completaron hace mucho van al archivo, no a la lista
      var cut = Math.max(st.syncMeta.archivedBefore || 0, (d.sync && +d.sync.archivedBefore) || 0), toArchive = [], seen = {};
      var before = look();
      tasks = tasks.filter(function (t) {
        if (seen[t.id] || filed[t.id]) return false;
        seen[t.id] = true;
        t.listId = t.listId ? lists.map[t.listId] || null : null;
        if (here[t.id]) return true;
        delete gone[t.id];
        t.updatedAt = now;
        if (st.isArchived(t, cut)) { toArchive.push(t); return false; }
        out.tasks++;
        return true;
      });
      old.forEach(function (t) { if (!seen[t.id] && !here[t.id] && !filed[t.id]) { seen[t.id] = true; delete gone[t.id]; t.updatedAt = now; t.listId = t.listId ? lists.map[t.listId] || null : null; toArchive.push(t); } });
      // Lo demás que se puede borrar (hábitos, apuntes antiguos, filtros, plantillas, automatizaciones y marcas)
      var back = function (list, mine, prefix, ids) {
        var have = {};
        mine.forEach(function (x) { have[x.id] = true; });
        list.forEach(function (x) { if (!have[x.id]) { delete gone[prefix + x.id]; x.updatedAt = now; out.other++; if (ids) ids[x.id] = true; } });
        return list;
      };
      var rec = X.cleanRecords(d.records), sync = d.sync || {};
      back(rec.custom, st.records.custom || [], 'mark:');
      var src = {
        v: 1, tasks: tasks, lists: st.lists, settings: d.settings, focus: byDay(d.focus, true), doneLog: byDay(d.doneLog, false), records: rec,
        habits: back(X.cleanHabits(d.habits), st.habits, 'habit:'), habitLog: X.cleanHabitLog(d.habitLog),
        rules: back(X.cleanRules(d.rules), st.rules, 'rule:'), notes: back(X.cleanNotes(d.notes), st.notes, 'note:', noted),
        filters: back(X.cleanFilters(d.filters).map(function (f) { f.lists = f.lists.map(function (id) { return id ? lists.map[id] || id : id; }); return f; }), st.filters, 'filter:'),
        templates: back(X.cleanTemplates(d.templates), st.templates, 'tpl:'),
        character: d.character ? X.cleanCharacter(d.character) : null, social: X.cleanSocial(d.social), profile: d.profile, meta: d.meta,
        // Sin sus marcas de borrado (una copia no borra nada) ni las de reinicio: el historial se junta por lo más alto
        sync: { deleted: {}, settingsAt: d.settings ? +sync.settingsAt || 0 : -1, profileAt: d.profile ? +sync.profileAt || 0 : -1, listsAt: st.syncMeta.listsAt, resetAt: st.syncMeta.resetAt, doneLogAt: st.syncMeta.doneLogAt }
      };
      st.applySnapshot(W.Sync.merge(st.snapshot(), src), 'import');
      // Las tareas que perdieron la categoría al borrarla la recuperan con ella
      var again = {};
      lists.back.forEach(function (id) { again[lists.map[id]] = true; });
      tasks.forEach(function (t) {
        var cur = here[t.id] && t.listId && again[t.listId] ? st.find(t.id) : null;
        if (cur && !cur.listId) st.updateTask(cur.id, { listId: t.listId });
      });
      if (toArchive.length) {
        out.tasks += st.addToArchive(toArchive);
        st.stirArchive();
        if (W.Sync.archiveRemote) W.Sync.archiveRemote(toArchive);
      }
      if (before !== look()) out.changed = 1;
      if (W.Pages) {
        if (Array.isArray(d.pages)) restorePages(d, out);
        // Copias de versiones con los apuntes de antes: pasan al Cuaderno
        out.pages += W.Pages.importNotes(noted);
      }
      if (W.Vault) {
        var aside = W.Vault.restore(d.aparte);
        out.events = aside.eventos || 0; out.drawings = aside.dibujos || 0;
        Object.keys(aside).forEach(function (k) { if (k !== 'eventos' && k !== 'dibujos') out.other += aside[k]; });
      }
    });
    return out;
  }

  /** Las páginas de la copia. De las que se han recortado después de ella, la versión antigua queda en una página aparte */
  function restorePages(d, out) {
    var P = W.Pages, ids = [], olds = [];
    d.pages.forEach(function (x) {
      if (!x || !x.meta) return;
      var r = P.revive(x.meta, x.content);
      if (!r) return;
      if (r.back) out.pages++; else if (r.more) out.changed++;
      if (r.back || r.more) ids.push(String(x.meta.id));
      if (!r.back && r.lost.length) olds.push(x);
    });
    if (olds.length) {
      var when = U.fmtDay(U.ymd(new Date(+(d.backup && d.backup.at) || Date.now())));
      var top = P.create({ title: W.t('Versiones de la copia ({when})', { when: when }), icon: 'inbox', blocks: [
        { id: 'b_' + U.randomChars(10), t: 'callout', ic: 'info', x: P.escape(W.t('Estas páginas siguen en tu Cuaderno, pero después de la copia se borró parte de lo que tenían. Aquí está cada una como estaba en la copia; si no las necesitas, borra esta página.')) }
      ] });
      olds.forEach(function (x) {
        var c = P.cleanContent(x.content);
        P.create({ title: x.meta.title, icon: x.meta.icon, cover: x.meta.cover, parent: top.id, blocks: c.blocks.map(function (b) { return Object.assign({}, b, { id: 'b_' + U.randomChars(10) }); }) });
      });
      out.old = { id: top.id, n: olds.length };
    }
    P.afterRevive(ids);
  }

  /** Qué ha pasado al recuperarla, para decirlo */
  function summary(r) {
    var parts = [];
    if (r.tasks) parts.push(U.plural(r.tasks, 'tarea', 'tareas'));
    if (r.pages) parts.push(U.plural(r.pages, 'página', 'páginas'));
    if (r.events) parts.push(U.plural(r.events, 'evento', 'eventos'));
    if (r.drawings) parts.push(U.plural(r.drawings, 'dibujo', 'dibujos'));
    if (r.lists) parts.push(U.plural(r.lists, 'categoría', 'categorías'));
    var back = parts.length ? W.t('Copia recuperada: ha vuelto lo que faltaba ({what}).', { what: parts.join(', ') })
      : r.changed || r.other ? W.t('Copia recuperada: se ha puesto al día lo que tenías.') : W.t('No faltaba nada: ya tenías todo lo de la copia.');
    return back + (r.old ? ' ' + W.t('Hay páginas que has recortado desde entonces: cómo estaban, en «{page}».', { page: W.Pages.title(r.old.id) }) : '');
  }
  function hasData() { var st = S(); return !!(st && (st.tasks.length || (st.habits && st.habits.length) || (W.Pages && W.Pages.count && W.Pages.count() > 0))); }

  /**
   * Hace la copia si toca (una al día) o si se pide (force). Devuelve una promesa con
   * { ok, where, name } o { ok: false, reason }.
   */
  function run(force) {
    var w = where(), o = get();
    if (!w) return Promise.resolve({ ok: false, reason: 'browser' });
    if (!force && (!enabled() || !hasData() || (o.at && Date.now() - o.at < DIA))) return Promise.resolve({ ok: false, reason: 'not-due' });
    return whole(function () { return store(w); });
  }
  function store(w) {
    var name = 'whider-copia-auto-' + U.today() + '.json', json = JSON.stringify(data());
    var done = function (ok) {
      if (!ok) return { ok: false, reason: 'error' };
      var n = get();
      n.at = Date.now(); n.where = w; n.name = name;
      put(n);
      return { ok: true, where: w, name: name };
    };
    if (w === 'desktop') return desktop().write(name, json).then(function (r) { return done(r && r.ok); }, function () { return done(false); });
    try { return Promise.resolve(done(!!android().backupWrite(name, json))); } catch (e) { return Promise.resolve(done(false)); }
  }

  /** Navegador sin cuenta: ¿toca recordar que guarde una copia? (una semana sin copia, con datos) */
  function reminderDue() {
    if (where() || signed() || !hasData()) return false;
    var o = get(), last = Math.max(o.manual || 0, o.at || 0, o.snooze || 0);
    var since = last || (S().meta && S().meta.createdAt) || Date.now();
    return Date.now() - since > SEMANA;
  }
  /** Se guardó a mano (Ajustes → Datos → Guardar una copia) */
  function markManual() { var o = get(); o.manual = Date.now(); put(o); }

  /** Tarjeta en Hoy (navegador sin cuenta, una semana sin copia) */
  function card() {
    if (!reminderDue()) return null;
    var later = U.el('button.circle-btn', { attrs: { type: 'button', 'aria-label': W.t('Recordármelo dentro de una semana') }, on: { click: function () {
      var o = get(); o.snooze = Date.now(); put(o);
      W.Router.refresh();
    } } }, [U.icon('close', 'xs')]);
    var save = U.el('button.btn.sm.soft', { text: W.t('Guardar una copia'), attrs: { type: 'button' }, on: { click: function () { download().then(function () { W.Router.refresh(); }); } } });
    return U.el('div.wn-card.bk-card', { attrs: { role: 'status' } }, [
      U.el('span.wn-badge', { attrs: { 'aria-hidden': 'true' } }, [U.icon('shield', 'xs')]),
      U.el('div.wn-text', [
        U.el('b', { text: W.t('Guarda una copia de tus datos') }),
        U.el('small', { text: W.t('Sin cuenta, solo están en este navegador. Hace más de una semana de la última copia.') })
      ]),
      save, later
    ]);
  }
  /** Descargar la copia (lo que hacía «Guardar una copia») */
  function download() {
    return whole(function () { return U.saveFile('whider-copia-' + U.today(), JSON.stringify(data(), null, 1), 'json'); }).then(function (r) {
      // Si se cancela (en el ordenador y en el iPhone se puede), no hay copia que contar
      if (r && r.ok) markManual();
      return r;
    });
  }
  /** Estado para Ajustes */
  function status() {
    var o = get(), w = where();
    if (!w) return o.manual ? W.t('Última copia guardada {when}', { when: U.fmtRel(o.manual - Date.now()) }) : W.t('Todavía no has guardado ninguna copia');
    if (!enabled()) return W.t('Apagada');
    return o.at ? W.t('Última: {when}', { when: U.fmtRel(o.at - Date.now()) }) + (w === 'android' ? ' · ' + W.t('en Descargas › WHIDER › Copias') : '') : W.t('La primera se hará hoy');
  }

  /** Al abrir la app y al volver a ella: la copia del día, sin prisa */
  function init() {
    var tick = function () { if (!document.hidden) run(false); };
    setTimeout(tick, 15000);
    document.addEventListener('visibilitychange', tick);
  }

  W.Backup = { data: data, hasData: hasData, valid: valid, restore: restore, summary: summary, run: run, where: where, enabled: enabled, setEnabled: setEnabled, reminderDue: reminderDue, card: card, download: download, markManual: markManual, status: status, init: init, desktop: desktop };
})(window.Whider);
