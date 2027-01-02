/**
 * WHIDER · Ajustes. En el móvil, a pantalla completa y con el contenido centrado: tu perfil arriba,
 * un buscador y cada apartado en su página (como los ajustes del teléfono). En el ordenador, una
 * ventana grande y centrada con los apartados a la izquierda y la página elegida a la derecha.
 * Apartados: general (apariencia, idioma, sonidos), tu organización (tareas, calendario, Cuaderno,
 * seguimiento, avisos), personalizar (Inicio, lo que ves, widget), este ordenador, apps conectadas (Claude),
 * privacidad y datos.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  /** «1.1.0», «1.1.0 beta 1» (la versión sale de package.json vía js/core/version.js) */
  function versionText() { return W.WhatsNew ? W.WhatsNew.label(W.VERSION) : String(W.VERSION || ''); }
  var SCREENS = [
    { value: 'home', label: W.t('Inicio') }, { value: 'tasks', label: W.t('Tareas') }, { value: 'calendar', label: W.t('Calendario') },
    { value: 'notes', label: W.t('Cuaderno') }, { value: 'friends', label: W.t('Personas') }
  ];
  var REWARN = [{ value: 0, label: W.t('Solo una vez') }, { value: 10, label: W.t('Cada 10 minutos') }, { value: 20, label: W.t('Cada 20 minutos') }, { value: 60, label: W.t('Cada hora') }];
  var TEXT = [{ value: 's', label: W.t('Pequeño') }, { value: 'm', label: W.t('Normal') }, { value: 'l', label: W.t('Grande') }, { value: 'xl', label: W.t('Enorme') }];

  function labelOf(arr, v) { for (var i = 0; i < arr.length; i++) if (arr[i].value === v) return arr[i].label; return ''; }
  /** Celda con menú: muestra el valor y al tocarla abre las opciones junto a él */
  function menuCell(o, nav) {
    return W.UI.cell({ icon: o.icon, title: o.title, value: labelOf(o.options, o.value), onTap: function (e, node) {
      W.Menu.choose(node.querySelector('.cell-value'), { value: o.value, options: o.options }).then(function (v) {
        if (v !== undefined && v !== o.value) { o.onChange(v); nav.refresh(); }
      });
    } });
  }
  function toggleCell(o) {
    return W.UI.cell({ icon: o.icon, title: o.title, sub: o.sub, right: W.UI.toggle(o.value, o.onChange, o.title) });
  }
  function timePill(value, label, onChange) {
    // Con lo nuevo, con el selector de WHIDER (js/ui/timepicker.js)
    if (W.Next.on()) {
      var b = U.el('button.pill.accent', { attrs: { type: 'button' }, text: U.fmtTime(value), on: { click: function () {
        W.UI.pickTime({ anchor: b, title: label, value: value, plain: true, onPick: function (hm) { value = hm; b.textContent = U.fmtTime(hm); name(); onChange(hm); } });
      } } });
      var name = function () { b.setAttribute('aria-label', label + ': ' + U.fmtTime(value)); };
      name();
      return b;
    }
    var pill = U.el('span.pill.accent', { text: U.fmtTime(value) });
    var input = U.el('input.overlay-input', { attrs: { type: 'time', 'aria-label': W.t('Hora') } });
    input.value = value;
    input.addEventListener('change', function () { if (input.value) { pill.firstChild.textContent = U.fmtTime(input.value); onChange(input.value); } });
    input.addEventListener('click', function () { try { if (input.showPicker) input.showPicker(); } catch (e) { /* lo abre el sistema */ } });
    pill.appendChild(input);
    return pill;
  }

  /** Línea de la versión, al final de los ajustes */
  function versionLine() {
    return U.el('p.version', [
      U.svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }, [U.svg('use', { href: '#logo' })]),
      W.t('WHIDER {0}', { 0: versionText() })
    ]);
  }

  /* ---------- Índice de los ajustes: el mismo en la portada, en la columna del ordenador y en la búsqueda ---------- */
  /** ¿Hay widget? (solo en la app de Android) */
  function hasWidget() { return !!(window.WhiderAndroid && typeof window.WhiderAndroid.updateWidget === 'function'); }
  var THEMES = { dark: W.t('Oscuro'), light: W.t('Claro'), system: W.t('Como el sistema') };
  /**
   * Los apartados, por grupos: { header, items: [{ id, icon, title, sub, value, page | run, keys }] }.
   * «keys»: otras palabras con las que se encuentra al buscar (lo que hay dentro de cada página).
   */
  function index() {
    var st = S(), cfg = st.settings, desk = W.Layout.desktop, app = W.Layout.app, A = W.Auth;
    var goal = Math.max(1, Math.min(50, cfg.dailyGoal || 5));
    return [
      { header: W.t('General'), items: [
        { id: 'appearance', icon: 'type', title: W.t('Apariencia'), value: THEMES[cfg.theme] || THEMES.dark, page: appearancePage,
          keys: W.t('tema oscuro claro sistema tamaño del texto letra densidad compacta movimiento animaciones contraste prioridad color') },
        // El nombre de cada idioma, en ese idioma (así lo encuentra quien no entiende el actual)
        { id: 'lang', icon: 'globe', title: W.t('Idioma'), value: LANGS[W.I18n.lang] || 'Español', keys: 'idioma language english español inglés',
          run: function (nav, node) { chooseLang((node && node.querySelector('.cell-value')) || node); } },
        { id: 'start', icon: 'home', title: W.t('Pantalla al abrir'), value: labelOf(SCREENS, cfg.startScreen), page: startPage, keys: W.t('empezar pestaña abrir') },
        { id: 'sounds', icon: 'sound', title: W.t('Sonidos y vibración'), value: cfg.sound ? W.t('Activados') : W.t('Desactivados'), page: soundsPage, keys: W.t('volumen vibrar botones confirmaciones') }
      ] },
      { header: W.t('Tu organización'), items: [
        { id: 'tasks', icon: 'tasks', title: W.t('Tareas'), sub: W.t('Categorías, cómo se agrupan y las tareas nuevas'), page: tasksPage,
          keys: W.t('categorías agrupar ordenar completadas ocultar eliminar confirmar fecha escribir rápido') },
        { id: 'calendar', icon: 'calendar', title: W.t('Calendario'), sub: W.t('Vista, tareas de cada día y calendarios suscritos'), page: calendarPage,
          keys: W.t('semana lunes domingo formato de hora 12 24 cada día rutinas mes agenda fines de semana horas') },
        { id: 'notebook', icon: 'notebook', title: W.t('Cuaderno'), sub: W.t('Letra y ancho de las páginas, corrector y atajos'), page: notebookPage,
          keys: W.t('páginas letra serifa ancho texto pequeño corrector ortografía copiar pegar atajos teclado') },
        { id: 'progress', icon: 'chart', title: W.t('Seguimiento'), value: W.t('{n} al día', { n: goal }), page: progressPage,
          keys: W.t('objetivo diario meta completadas racha gráfico') },
        { id: 'alerts', icon: 'bell', title: W.t('Avisos'), sub: W.t('Recordatorios, vencidas y horas de silencio'), page: alertsPage,
          keys: W.t('notificaciones recordatorio silencio vencidas alarma hora exacta') }
      ] },
      { header: W.t('Personalizar'), items: [
        { id: 'home', icon: 'home', title: W.t('Inicio'), sub: W.t('Las secciones que ves al abrir'), page: homePage, keys: W.t('hechas hoy cada día próximos días tarjetas') },
        { id: 'custom', icon: 'sliders', title: W.t('Lo que ves'), sub: desk ? W.t('Personas, panel de Tareas, filtros y pantalla') : W.t('La sección Personas'), page: customPage,
          keys: W.t('personas chats panel filtros contadores ancho orden de las categorías') },
        hasWidget() ? { id: 'widget', icon: 'apps', title: W.t('Widget'), sub: W.t('Tus tareas de hoy en la pantalla de inicio'), page: widgetPage, keys: W.t('pantalla de inicio android') } : null
      ].filter(Boolean) },
      desk || app ? { header: W.t('Este ordenador'), items: [
        app ? { id: 'desktop', icon: 'monitor', title: W.t('App de escritorio'), sub: W.t('Abrir al iniciar, bandeja y versión'), page: desktopPage, keys: W.t('actualizaciones bandeja iniciar') } : null,
        desk ? { id: 'keys', icon: 'keyboard', title: W.t('Atajos de teclado'), value: '?', keys: W.t('teclado atajos'), run: function (nav) { nav.close(); setTimeout(function () { W.Keys.help(); }, 120); } } : null
      ].filter(Boolean) } : null,
      // Claude trabaja con tus tareas en la nube: solo donde hay cuentas (y desde la versión siguiente a la 1.0)
      W.Claude && W.Claude.available() && A && A.configured() ? { header: W.t('Apps conectadas'), items: [
        { id: 'claude', icon: 'sparkle', title: 'Claude', sub: W.t('Gestiona tus tareas hablando con Claude'), value: W.Claude.last ? W.t('Conectado') : null, page: claudePage,
          keys: W.t('ia inteligencia artificial asistente conector conectar desconectar chat anthropic mcp plugin') }
      ] } : null,
      { header: W.t('Privacidad y datos'), items: [
        { id: 'privacy', icon: 'hand', title: W.t('Privacidad'), page: privacyPage, keys: W.t('bloqueadas informes de errores') },
        { id: 'data', icon: 'shield', title: W.t('Datos'), sub: W.t('Copia de seguridad, importar y exportar'), page: dataPage, keys: W.t('copia importar exportar archivo restablecer csv todoist') }
      ] }
    ].filter(Boolean);
  }
  /** Ayuda: abre otras hojas (no son páginas de los ajustes) */
  function helpItems() {
    return [
      { id: 'adapt', icon: 'sliders', title: W.t('Adaptar WHIDER a ti'), sub: W.t('Vuelve a la presentación: tu perfil, con quién la usas y los avisos'), run: function (nav) { nav.close(); setTimeout(function () { W.Onboarding.start(); }, 300); } },
      { id: 'news', icon: 'star', title: W.t('Novedades'), sub: W.t('Qué ha cambiado en cada versión'), run: function () { W.WhatsNew.open(); } },
      { id: 'faq', icon: 'book', title: W.t('Preguntas frecuentes'), run: function () { W.Help.faq(); } },
      { id: 'feedback', icon: 'send', title: W.t('Enviar comentarios'), sub: W.t('Una idea, algo que no funciona u otra cosa'), run: function () { W.Help.feedback(); } },
      // Solo en un navegador donde se haya abierto …/app?nuevo antes de que esté para todo el mundo (js/core/next.js)
      W.Next.preview() ? { id: 'next', icon: 'reset', title: W.t('Volver a WHIDER como estaba'), sub: W.t('Ves lo nuevo antes de que salga, solo en este navegador'), keys: 'beta nuevo',
        run: function () { W.Next.leave(); } } : null
    ].filter(Boolean);
  }
  function fold(s) { return W.Parse && W.Parse.fold ? W.Parse.fold(String(s || '')) : String(s || '').toLowerCase(); }
  /** Lo que coincide con lo buscado (todas las palabras, sin tildes ni mayúsculas) */
  function search(q) {
    var words = fold(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var all = [];
    index().forEach(function (g) { all = all.concat(g.items); });
    all = all.concat(helpItems());
    return all.filter(function (it) {
      var hay = fold([it.title, it.sub, it.keys].join(' '));
      return words.every(function (w) { return hay.indexOf(w) >= 0; });
    });
  }
  function openItem(it, nav, node) { if (it.page) nav.open(it.page); else if (it.run) it.run(nav, node); }
  function itemCell(it, nav) {
    return W.UI.cell({ icon: it.icon, title: it.title, sub: it.sub, value: it.value, onTap: function (e, node) { openItem(it, nav, node); } });
  }
  /** Campo de búsqueda («Buscar en los ajustes») */
  function searchBox(value, onInput, onEnter) {
    var input = U.el('input.st-search-input', { attrs: { type: 'search', placeholder: W.t('Buscar en los ajustes'), 'aria-label': W.t('Buscar en los ajustes'), autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' } });
    input.value = value || '';
    input.addEventListener('input', function () { onInput(input.value); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(input.value); } else if (e.key === 'Escape' && input.value) { e.stopPropagation(); input.value = ''; onInput(''); } });
    return U.el('label.st-search', [U.icon('search', 'sm'), input]);
  }
  var searchQ = '';

  /** Tu perfil, arriba y en el centro: foto, nombre y tu cuenta */
  function hero(nav) {
    var st = S(), A = W.Auth, u = A && A.user, accounts = A && A.configured();
    var name = st.displayName() || (u ? u.displayName || W.t('Tu cuenta') : W.t('Tu perfil'));
    var go = function () {
      if (u) nav.open(accountPage);
      else if (accounts) { nav.close(); W.AuthScreen.open(); }
      else W.Profile.edit(function () { nav.refresh(); });
    };
    return U.el('div.st-hero', [
      U.el('button.st-hero-av', { attrs: { type: 'button', 'aria-label': W.t('Editar nombre y foto') }, on: { click: function () { W.Profile.edit(function () { nav.refresh(); }); } } }, [W.Profile.avatar('xl')]),
      U.el('strong', { text: name }),
      U.el('span', { text: u ? (u.email || W.t('Tu cuenta')) : accounts ? W.t('Inicia sesión para guardar tus datos en la nube') : W.t('Nombre y foto') }),
      U.el('button.btn.sm.soft.st-hero-btn', { attrs: { type: 'button' }, text: u ? W.t('Cuenta y copia en la nube') : accounts ? W.t('Iniciar sesión') : W.t('Editar el perfil'), on: { click: go } })
    ]);
  }

  /* ---------- Páginas ---------- */
  /** Portada de los ajustes (en el ordenador, «Todos los ajustes»): tu perfil, el buscador y todos los apartados */
  function rootPage(nav) {
    var desk = W.Layout.desktop;
    var secs = index().map(function (g) { return W.UI.section({ header: g.header, items: g.items.map(function (it) { return itemCell(it, nav); }) }); });
    var extra = [
      // Solo en el navegador: la sección de descarga de la portada (en las apps ya la tienes)
      !W.Layout.app && !window.WhiderAndroid && /^https?:$/.test(location.protocol) ? W.UI.section({ items: [
        // Instalar esta web como app (iPhone: los pasos; Chrome o Edge: su botón)
        W.Install ? W.Install.cell() : null,
        // Lo que hay para este dispositivo: en un móvil o una tableta no se ofrecen las versiones de ordenador
        U.ios() ? null : W.UI.cell({ icon: U.android() ? 'download' : 'monitor', title: W.t('Descargar la app'), sub: U.android() ? W.t('Para Android, pronto en Google Play') : W.t('Para Windows, macOS y Linux'),
          onTap: function () { U.openExternal(location.origin + '/#descargar'); } })
      ].filter(Boolean) }) : null,
      W.UI.section({ header: W.t('Ayuda'), items: helpItems().map(function (it) { return itemCell(it, nav); }).concat([
        W.Errors && W.Errors.list().length ? W.UI.cell({ icon: 'alert', title: W.t('Errores recientes'), value: String(W.Errors.list().length), onTap: function () { nav.push(W.Help.errorsPage); } }) : null,
        // En el ordenador y en el APK de GitHub: la versión y si hay otra más nueva
        W.Updates && W.Updates.state().mode === 'android' ? W.Updates.cell(nav) : null
      ].filter(Boolean)) })
    ].filter(Boolean);
    // En el ordenador, el buscador y la versión están en la columna de la izquierda, y las secciones van en dos columnas si la
    // ventana es ancha: se ven todas a la vez. En el móvil, todo seguido
    if (desk) return { title: W.t('Todos los ajustes'), wide: true, body: [hero(nav), U.el('div.st-cols', secs.concat(extra))] };
    var list = U.el('div.st-secs', secs.concat(extra, [versionLine()]));
    var results = U.el('div.st-results');
    var paint = function () {
      var q = searchQ.trim();
      list.style.display = q ? 'none' : '';
      results.style.display = q ? '' : 'none';
      U.clear(results);
      if (!q) return;
      var hits = search(q);
      results.appendChild(hits.length ? W.UI.section({ header: W.t('Resultados'), items: hits.map(function (it) { return itemCell(it, nav); }) })
        : U.el('p.hint.st-none', { text: W.t('No hay ajustes con «{q}»', { q: q }) }));
    };
    var box = searchBox(searchQ, function (v) { searchQ = v; paint(); }, function () { var h = search(searchQ); if (h.length) openItem(h[0], nav); });
    paint();
    return { title: W.t('Ajustes'), body: [hero(nav), box, results, list] };
  }

  /**
   * Ordenador: a ventana completa, con dos columnas. A la izquierda, el buscador y los apartados
   * (siempre a la vista); a la derecha, la página elegida, con sus subpáginas y «Atrás».
   * Tiene la misma forma que W.Sheet.navigator (push, pop, refresh, close, depth) para que las páginas sirvan igual.
   */
  function deskSettings(first, onClose) {
    var entries = [];
    var idxEl = U.el('div.st-index');
    var head = U.el('div.st-head'), body = U.el('div.st-body'), pane = U.el('section.st-pane', [head, body]);
    var closeBtn = U.el('button.circle-btn', { attrs: { type: 'button', 'aria-label': W.t('Cerrar') }, on: { click: function () { nav.close(); } } }, [U.icon('close')]);
    var nav = {
      desk: true,
      push: function (page) {
        var cur = entries[entries.length - 1];
        if (cur) { cur.scroll = body.scrollTop; cur.trail = W.UI.trail(); }
        entries.push({ page: page });
        render(1);
        // La opción que la ha abierto ya no está: el foco, en el título de la página
        if (document.activeElement === document.body) /** @type {any} */ (head.querySelector('.st-title')).focus({ preventScroll: true });
      },
      pop: function () { if (entries.length < 2) return false; entries.pop(); render(-1); entries[entries.length - 1].trail(); return true; },
      refresh: function () { W.UI.keepCaret(s.el, function () { render(0); }); },
      close: function () { s.close(); },
      depth: function () { return entries.length; },
      pages: function () { return entries.map(function (e) { return e.page; }); },
      /** Un apartado del índice: la columna derecha empieza de cero con él */
      open: function (page) { var back = W.UI.trail(); entries = [{ page: page }]; render(0, true); back(); }
    };
    function active() { return entries.length ? entries[0].page : null; }
    function navItem(it) {
      var on = !!it.page && active() === it.page;
      var b = U.el('button.st-item' + (on ? '.on' : ''), { attrs: { type: 'button', 'aria-current': on ? 'page' : null } },
        [U.el('span.st-item-ic', [U.icon(it.icon)]), U.el('span.st-item-t', { text: it.title })]);
      b.addEventListener('click', function () { openItem(it, nav, b); });
      return b;
    }
    function drawIndex() {
      U.clear(idxEl);
      var words = searchQ.trim();
      if (words) {
        var hits = search(words);
        idxEl.appendChild(hits.length ? U.el('div.st-group', hits.map(navItem)) : U.el('p.st-none', { text: W.t('No hay ajustes con «{q}»', { q: words }) }));
        return;
      }
      idxEl.appendChild(U.el('div.st-group', [navItem({ icon: 'apps', title: W.t('Todos los ajustes'), page: rootPage })]));
      index().forEach(function (g) { idxEl.appendChild(U.el('div.st-group', [U.el('div.st-group-h', { text: g.header })].concat(g.items.map(navItem)))); });
      idxEl.appendChild(U.el('div.st-group', [U.el('div.st-group-h', { text: W.t('Ayuda') })].concat(helpItems().map(navItem))));
    }
    function render(dir, fresh) {
      var e = entries[entries.length - 1];
      var keep = dir === 0 && !fresh ? body.scrollTop : (dir < 0 ? e.scroll || 0 : 0);
      var p = e.page(nav) || {};
      e.title = p.title || '';
      var prev = entries.length > 1 ? entries[entries.length - 2] : null;
      U.clear(head);
      if (prev) head.appendChild(U.el('button.nav-btn.back', { attrs: { type: 'button', 'aria-label': W.t('Volver a {page}', { page: prev.title || W.t('la página anterior') }) }, on: { click: function () { nav.pop(); } } },
        [U.icon('back'), prev.title && prev.title.length <= 22 ? prev.title : W.t('Atrás')]));
      head.appendChild(U.el('h2.st-title', { attrs: { tabindex: '-1' }, text: e.title }));
      head.appendChild(closeBtn);
      pane.classList.toggle('wide', !!p.wide);
      U.clear(body);
      U.append(body, U.el('div.st-page', p.body));
      body.classList.remove('paging', 'paging-back');
      if (dir && !U.reducedMotion()) { void body.offsetWidth; body.classList.add(dir > 0 ? 'paging' : 'paging-back'); }
      body.scrollTop = keep;
      drawIndex();
    }
    var box = searchBox(searchQ, function (v) { searchQ = v; drawIndex(); }, function () { var h = search(searchQ); if (h.length) openItem(h[0], nav, idxEl.querySelector('.st-item')); });
    var s = W.Sheet.open({
      title: W.t('Ajustes'), className: 'settings-desk', full: true, trail: null, onClose: onClose,
      body: [U.el('div.st-split', [
        U.el('nav.st-nav', { attrs: { 'aria-label': W.t('Apartados de los ajustes') } }, [U.el('div.st-nav-top', [U.el('h2', { text: W.t('Ajustes') }), box]), idxEl, versionLine()]),
        pane
      ])]
    });
    s.back = function () { return nav.pop(); };
    nav.sheet = s;
    entries.push({ page: first || rootPage });
    render(0, true);
    return nav;
  }

  function accountPage(nav) {
    var A = W.Auth, u = A.user, st = S();
    if (!u) return rootPage(nav);
    var verified = A.isVerified();
    var err = W.Sync.lastError;
    var syncCell = W.UI.cell({ icon: 'cloud', title: W.t('Copia en la nube'), sub: W.Sync.statusText(), subCls: W.Sync.unsaved() ? 'warn' : null, onTap: function () {
      if (!verified) { nav.close(); W.AuthScreen.showVerify(); return; }
      // Cada fallo, con lo que hay que hacer
      if (err && err.kind === 'auth') { nav.close(); W.App.signInAgain(); return; }
      if (err && err.kind === 'size') { nav.push(dataPage); return; }
      W.Sync.push().then(function () { W.UI.afterPress(nav.refresh); });
    } });
    var rows = [syncCell];
    if (!verified) rows.push(W.UI.cell({ icon: 'mail', title: W.t('Verificar el correo'), sub: W.t('Abre el enlace que te enviamos'), onTap: function () { nav.close(); W.AuthScreen.showVerify(); } }));
    if (A.provider() === 'password') rows.push(W.UI.cell({ icon: 'key', title: W.t('Cambiar la contraseña'), onTap: function () {
      A.resetPassword(u.email).then(function () { W.Toast.show({ text: W.t('Te hemos enviado un enlace a {email}', { email: u.email }), type: 'success', icon: 'mail' }); })
        .catch(function (e) { W.Toast.show({ text: A.message(e), type: 'danger' }); });
    } }));
    return {
      title: W.t('Cuenta'),
      body: [
        U.el('div.profile-head', [W.Profile.avatar('xl'), U.el('strong', { text: st.displayName() || u.displayName || W.t('Tu cuenta') }), U.el('span', { text: u.email || '' }),
          U.el('button.link-btn', { text: W.t('Editar nombre y foto'), on: { click: function () { W.Profile.edit(function () { nav.refresh(); }); } } })]),
        W.UI.section({ items: rows, footer: A.providerName() ? W.t('Has iniciado sesión con {name}.', { name: A.providerName() }) : verified ? W.t('Tus datos se guardan en tu cuenta y en este dispositivo.') : null }),
        W.UI.group([W.UI.cell({ title: W.t('Cerrar sesión'), center: true, danger: true, onTap: function () {
          W.Sheet.confirm({ title: W.t('¿Cerrar sesión?'), text: W.t('Tus datos quedan guardados en tu cuenta.'), ok: W.t('Cerrar sesión'), danger: true })
            .then(function (ok) { if (ok) { nav.close(); W.App.logout(); } });
        } })]),
        W.UI.section({ items: [W.UI.cell({ title: W.t('Eliminar la cuenta'), center: true, danger: true, onTap: function () {
          W.Sheet.confirm({ title: W.t('¿Eliminar tu cuenta?'), text: W.t('Se borrarán tu cuenta y todos sus datos de la nube. No se puede deshacer.'), ok: W.t('Eliminar'), danger: true })
            .then(function (ok) { if (ok) { nav.close(); W.App.deleteAccount(); } });
        } })], footer: W.t('Se borra la cuenta y todo lo que contiene. En tus otros dispositivos se borra en cuanto abras WHIDER con conexión.') })
      ]
    };
  }

  function appearancePage(nav) {
    var st = S(), cfg = st.settings, set = st.setSetting;
    return {
      title: W.t('Apariencia'),
      body: [
        W.UI.section({ header: W.t('Tema'), items: U.el('div', [W.UI.segmented([{ value: 'dark', label: W.t('Oscuro') }, { value: 'light', label: W.t('Claro') }, { value: 'system', label: W.t('Como el sistema') }], cfg.theme || 'dark', function (v) { set('theme', v); })]),
          footer: W.t('«Como el sistema» cambia solo cuando el dispositivo pasa de modo claro a oscuro.') }),
        W.UI.section({ header: W.t('Tamaño del texto'), items: U.el('div', [W.UI.segmented(TEXT, cfg.textSize, function (v) { set('textSize', v); })]) }),
        W.UI.section({ header: W.t('Densidad'), items: U.el('div', [W.UI.segmented([{ value: 'comfortable', label: W.t('Cómoda') }, { value: 'compact', label: W.t('Compacta') }], cfg.density, function (v) { set('density', v); })]) }),
        W.UI.section({ items: [toggleCell({ title: W.t('Prioridad en color'), value: !!cfg.prioColor, onChange: function (v) { set('prioColor', v); } })],
          footer: W.t('Rojo para lo urgente y ámbar para lo importante, además del texto.') }),
        W.UI.section({ items: [toggleCell({ title: W.t('Reducir movimiento'), value: cfg.reduceMotion, onChange: function (v) { set('reduceMotion', v); } })],
          footer: W.t('Quita las transiciones y animaciones de la interfaz.') }),
        W.UI.section({ items: [toggleCell({ title: W.t('Alto contraste'), value: cfg.contrast === 'high', onChange: function (v) { set('contrast', v ? 'high' : 'normal'); } })],
          footer: W.t('Textos secundarios y líneas más marcados, para leer mejor.') })
      ]
    };
  }

  function tasksPage(nav) {
    var st = S(), cfg = st.settings, set = st.setSetting, T = W.Screens.tasks;
    // Sin categoría por defecto (lo de siempre al empezar) o una de las tuyas
    var lists = [{ value: null, label: W.t('Ninguna') }].concat(st.lists.map(function (l) { return { value: l.id, label: l.name }; }));
    return {
      title: W.t('Tareas'),
      body: [
        W.UI.section({ header: W.t('Categorías'), items: [
          W.UI.cell({ icon: 'list', title: W.t('Tus categorías'), value: String(st.lists.length), onTap: function () { nav.push(listsPage); } }),
          menuCell({ icon: 'tray', title: W.t('Categoría por defecto'), value: st.defaultListId(), options: lists, onChange: function (v) { set('defaultList', v); } }, nav)
        ] }),
        W.UI.section({ header: W.t('Las listas'), items: [
          menuCell({ icon: 'layers', title: W.t('Agrupar por'), value: cfg.taskGroup, options: T.GROUPS, onChange: function (v) { set('taskGroup', v); } }, nav),
          menuCell({ icon: 'sort', title: W.t('Ordenar por'), value: cfg.sort, options: T.SORTS, onChange: function (v) { set('sort', v); } }, nav),
          toggleCell({ icon: 'check', title: W.t('Ocultar las completadas'), value: !!cfg.hideCompleted, onChange: function (v) { set('hideCompleted', v); } })
        ], footer: W.t('«Agrupar por» vale para Todas, cada categoría y los filtros. Las completadas siempre están en Tareas → Completadas.') }),
        W.UI.section({ header: W.t('Tareas nuevas'), items: [
          menuCell({ icon: 'calendar', title: W.t('Si no escribes la fecha'), value: cfg.newTaskDate === 'none' ? 'none' : 'today',
            options: [{ value: 'today', label: W.t('Para hoy') }, { value: 'none', label: W.t('Sin fecha') }], onChange: function (v) { set('newTaskDate', v); } }, nav),
          W.UI.cell({ icon: 'edit', title: W.t('Escribir tareas rápido'), sub: W.t('Fecha, hora y categoría en el propio texto'), onTap: function () { nav.push(quickHelpPage); } })
        ] }),
        W.UI.section({ items: [toggleCell({ icon: 'trash', title: W.t('Confirmar antes de eliminar'), value: cfg.confirmDelete, onChange: function (v) { set('confirmDelete', v); } })],
          footer: W.t('Al deslizar para eliminar siempre puedes deshacer.') })
      ]
    };
  }

  function helpRow(code, what) {
    return U.el('div.cell', [U.el('span.help-ex', [U.el('code', { text: code }), U.el('span', { text: what })])]);
  }
  function quickHelpPage() {
    var ex = [
      [W.t('Llamar a Ana mañana a las 10'), W.t('Mañana · 10:00')],
      [W.t('Dentista el 15 a las 5 de la tarde'), W.t('Día 15 · 17:00')],
      [W.t('Reunión el lunes #trabajo'), W.t('Próximo lunes · categoría Trabajo')],
      [W.t('Pagar el alquiler cada mes'), W.t('Se repite cada mes')],
      [W.t('Entregar informe 20/11 !!!'), W.t('20 de noviembre · urgente')],
      [W.t('Gimnasio entre semana a las 7'), W.t('Días laborables · 07:00')]
    ];
    return {
      title: W.t('Escribir tareas rápido'),
      body: [
        U.el('p.sheet-lead-text', { text: W.t('Con el botón + se puede escribir la fecha, la hora, la categoría y la prioridad en el propio texto: se detectan y se quitan del título. Si algo no era una fecha, toca la × de su etiqueta.') }),
        W.UI.section({ header: W.t('Ejemplos'), items: ex.map(function (e) { return helpRow(e[0], e[1]); }) }),
        W.UI.section({ header: W.t('Atajos'), items: [
          helpRow(W.t('#nombre'), W.t('Categoría (por ejemplo #trabajo)')),
          helpRow('!  ·  !!  ·  !!!', W.t('Destacada · importante · urgente')),
          helpRow(W.t('cada día · cada semana · cada lunes'), W.t('Repeticiones'))
        ] })
      ]
    };
  }

  function listsPage(nav) {
    var st = S();
    var rows = st.lists.map(function (l) {
      var n = st.tasks.filter(function (t) { return t.listId === l.id && !t.done; }).length;
      return W.UI.cell({ icon: W.Lists.icon(l), title: l.name, value: U.el('span.list-count', { text: n }), onTap: function () {
        W.Lists.edit(l, function () { nav.refresh(); }, function () { nav.refresh(); });
      } });
    });
    rows.push(W.UI.cell({ icon: 'plus', title: W.t('Nueva categoría'), accent: true, chevron: false,
      onTap: function () { W.Lists.edit(null, function () { nav.refresh(); }); } }));
    return { title: W.t('Categorías'), body: [W.UI.section({ items: rows, footer: W.t('Toca una categoría para cambiarle el nombre, el icono o eliminarla.') })] };
  }

  /*
   * Los permisos se dan fuera de la página (un aviso del sistema, los ajustes del teléfono) y cada persona tarda lo suyo:
   * al responder o al volver, si algo ha cambiado, la página de Avisos se pone al día.
   */
  var permits = null;   // lo que enseña ahora la página de Avisos
  function permitsNow() { return W.Notify.permission() + ' ' + W.Notify.exact(); }
  function permitsChanged() {
    if (document.hidden || !current || permits === null || permits === permitsNow()) return;
    permits = null;
    current.refresh();
  }

  /** Avisos a la hora exacta (permiso «Alarmas y recordatorios») */
  function exactCell() {
    var state = W.Notify.exact();
    if (!state) return null;
    var on = state === 'granted';
    return W.UI.section({ items: [W.UI.cell({ icon: 'alarm', title: W.t('Avisos a la hora exacta'), value: on ? W.t('Permitidos') : W.t('Sin permiso'),
      onTap: on ? null : W.Notify.requestExact })],
      footer: on ? W.t('Los recordatorios suenan a su hora aunque el teléfono esté ahorrando batería.') : W.t('Sin este permiso, Android puede retrasar los avisos hasta una hora. Tócalo y activa el permiso de alarmas y recordatorios.') });
  }

  /** Dónde se desbloquean las notificaciones depende de dónde se use WHIDER */
  function blockedText() {
    if (W.Layout.app) return W.t('Están bloqueadas: actívalas en la configuración de notificaciones del sistema para recibir los avisos.');
    return W.Layout.desktop ? W.t('Están bloqueadas: actívalas en los ajustes del navegador para recibir los avisos.')
      : W.t('Están bloqueadas: actívalas en los ajustes del teléfono para recibir los avisos.');
  }

  function alertsPage(nav) {
    var st = S(), cfg = st.settings, set = st.setSetting, q = cfg.quietHours;
    var perm = W.Notify.permission();
    permits = permitsNow();
    var permText = { granted: W.t('Activadas'), denied: W.t('Bloqueadas'), unsupported: W.t('No disponibles'), 'default': W.t('Desactivadas') }[perm] || perm;
    var quiet = [toggleCell({ icon: 'moon', title: W.t('Horas de silencio'), value: q.enabled, onChange: function (v) { q.enabled = v; st.saveSettings('settings:quiet'); nav.refresh(); } })];
    if (q.enabled) {
      quiet.push(W.UI.cell({ title: W.t('Desde'), right: timePill(q.from, W.t('Desde'), function (v) { q.from = v; st.saveSettings('settings:quiet'); }) }));
      quiet.push(W.UI.cell({ title: W.t('Hasta'), right: timePill(q.to, W.t('Hasta'), function (v) { q.to = v; st.saveSettings('settings:quiet'); }) }));
    }
    return {
      title: W.t('Avisos'),
      body: [
        W.UI.section({ items: [W.UI.cell({ icon: 'bell', title: W.t('Notificaciones'), value: permText,
          onTap: perm === 'default' ? function () { W.Notify.request(); } : null })],
          footer: perm === 'denied' ? blockedText() : {
            open: W.t('En el navegador, los avisos llegan mientras WHIDER está abierta. En las apps de Android y del ordenador, también con ella cerrada.'),
            screen: W.t('En la web y en el iPhone, los avisos llegan mientras WHIDER está en pantalla. En la app de Android, también con ella cerrada.')
          }[W.Notify.only()] || null }),
        exactCell(),
        W.UI.group([
          toggleCell({ icon: 'alert', title: W.t('Avisar en las tareas nuevas'), value: cfg.defaultWarn, onChange: function (v) { set('defaultWarn', v); } }),
          menuCell({ icon: 'alarm', title: W.t('Recordatorio previo'), value: cfg.remindBefore, options: W.Editor.REMIND_OPTS, onChange: function (v) { set('remindBefore', v); } }, nav),
          menuCell({ icon: 'repeat', title: W.t('Repetir alerta vencida'), value: cfg.rewarn, options: REWARN, onChange: function (v) { set('rewarn', v); } }, nav)
        ]),
        W.UI.group([W.UI.cell({ icon: 'sound', title: W.t('Sonidos de los avisos'), value: cfg.sound && cfg.sounds.notify ? W.t('Activados') : W.t('Desactivados'), onTap: function () { nav.push(soundsPage); } })]),
        W.UI.section({ items: quiet, footer: W.t('Durante las horas de silencio no suenan avisos ni llegan notificaciones.') }),
        W.UI.group([W.UI.cell({ title: W.t('Probar el aviso'), accent: true, center: true, onTap: function () { W.Audio.warning(); W.Audio.vibrate([70, 60, 70]); } })])
      ]
    };
  }

  /** Sonidos: botones, avisos y confirmaciones por separado, estilo y volumen */
  function soundsPage(nav) {
    var st = S(), cfg = st.settings, snd = cfg.sounds;
    var setS = function (k, v) { snd[k] = v; st.saveSettings('settings:sounds'); };
    var styles = Object.keys(W.Audio.STYLES).map(function (k) { return { value: k, label: W.Audio.STYLES[k] }; });
    var vol = U.el('input.range', { attrs: { type: 'range', min: 0, max: 100, step: 5, 'aria-label': W.t('Volumen') } });
    vol.value = snd.volume;
    var volVal = U.el('span.range-val', { text: snd.volume + ' %' });
    vol.addEventListener('input', function () { volVal.textContent = vol.value + ' %'; });
    vol.addEventListener('change', function () { setS('volume', +vol.value); W.Audio.success(); });
    var rows = cfg.sound ? [
      W.UI.section({ header: W.t('Qué suena'), items: [
        toggleCell({ icon: 'hand', title: W.t('Botones'), sub: W.t('Un toque breve al pulsar'), value: snd.buttons, onChange: function (v) { setS('buttons', v); if (v) W.Audio.click(); } }),
        toggleCell({ icon: 'bell', title: W.t('Avisos y notificaciones'), sub: W.t('Recordatorios y tareas vencidas'), value: snd.notify, onChange: function (v) { setS('notify', v); if (v) W.Audio.chime(); } }),
        toggleCell({ icon: 'check', title: W.t('Confirmaciones'), sub: W.t('Completar tareas y terminar el día'), value: snd.events !== false, onChange: function (v) { setS('events', v); if (v) W.Audio.complete(); } })
      ] }),
      W.UI.section({ header: W.t('Estilo de los botones'), items: U.el('div', [W.UI.segmented(styles, snd.style, function (v) { setS('style', v); W.Audio.click(v); })]) }),
      W.UI.section({ header: W.t('Volumen'), items: U.el('div.group', [U.el('div.cell.range-row', [U.icon('sound', 'sm'), vol, volVal])]) }),
      W.UI.group([
        W.UI.cell({ title: W.t('Probar un aviso'), accent: true, center: true, onTap: function () { W.Audio.chime(); } }),
        W.UI.cell({ title: W.t('Probar una confirmación'), accent: true, center: true, onTap: function () { W.Audio.complete(); } })
      ])
    ] : [];
    return {
      title: W.t('Sonidos y vibración'),
      body: [
        W.UI.section({ items: [toggleCell({ icon: 'sound', title: W.t('Sonidos'), value: cfg.sound, onChange: function (v) { st.setSetting('sound', v); nav.refresh(); if (v) W.Audio.success(); } })],
          footer: cfg.sound ? null : W.t('Sin sonidos: ni botones, ni avisos, ni confirmaciones.') })
      ].concat(rows).concat([
        W.UI.section({ items: [toggleCell({ icon: 'vibrate', title: W.t('Vibración'), value: cfg.vibrate, onChange: function (v) { st.setSetting('vibrate', v); if (v) W.Audio.vibrate([20]); } })],
          footer: W.t('Las horas de silencio (en Avisos) también callan los sonidos de los avisos.') })
      ])
    };
  }

  /** Lo que ves: la sección Personas y, en el ordenador, el panel de Tareas, el calendario y el orden de las categorías */
  function customPage(nav) {
    var st = S(), cfg = st.settings, dk = cfg.desk, desk = W.Layout.desktop;
    var people = W.UI.section({ header: W.t('Secciones'), items: [
      toggleCell({ icon: 'users', title: W.t('Personas'), sub: W.t('Chats, contactos y equipos'), value: cfg.peopleTab !== false, onChange: function (v) { st.setSetting('peopleTab', v); } })
    ], footer: W.t('Si no trabajas con otras personas, quítala de arriba y te quedas con lo tuyo: Inicio, Tareas, Calendario y Cuaderno.') });
    if (!desk) return { title: W.t('Lo que ves'), body: [people, U.el('p.hint', { text: W.t('En el ordenador también eliges cómo se ven el panel de Tareas, los filtros y la pantalla.') })] };
    var saveDesk = function () { st.saveSettings('settings:desk'); };
    var sb = dk.sidebar;
    var lists = st.lists.map(function (l, i) {
      return U.el('div.cell.order-row', [W.UI.cellIcon(W.Lists.icon(l)), U.el('span.cell-title', { text: l.name }),
        U.el('span.order-btns', [U.el('button.circle-btn', { attrs: { 'aria-label': W.t('Subir'), disabled: i === 0 }, on: { click: function () { st.moveList(l.id, -1); nav.refresh(); } } }, [U.icon('up')]),
          U.el('button.circle-btn', { attrs: { 'aria-label': W.t('Bajar'), disabled: i === st.lists.length - 1 }, on: { click: function () { st.moveList(l.id, 1); nav.refresh(); } } }, [U.icon('down')])])]);
    });
    return {
      title: W.t('Lo que ves'),
      body: [
        people,
        W.UI.section({ header: W.t('Panel de Tareas'), items: [
          toggleCell({ icon: 'filter', title: W.t('Filtros guardados'), value: sb.filters !== false, onChange: function (v) { sb.filters = v; saveDesk(); } }),
          toggleCell({ icon: 'hash', title: W.t('Mostrar los contadores'), value: sb.counts !== false, onChange: function (v) { sb.counts = v; saveDesk(); } })
        ] }),
        W.UI.section({ header: W.t('Pantalla'), items: [
          toggleCell({ icon: 'monitor', title: W.t('Contenido a todo el ancho'), sub: W.t('Aprovecha las pantallas grandes'), value: !!dk.wide, onChange: function (v) { dk.wide = v; saveDesk(); } })
        ] }),
        W.UI.section({ header: W.t('Orden de las categorías'), items: lists }),
        W.UI.section({ header: W.t('Filtros guardados'), items: st.filters.map(function (f) {
          return W.UI.cell({ icon: 'filter', title: f.name, sub: W.Filters.describe(f), onTap: function () { W.Filters.edit(f, function () { nav.refresh(); }); } });
        }).concat([W.UI.cell({ icon: 'plus', title: W.t('Nuevo filtro'), accent: true, chevron: false, onTap: function () { W.Filters.edit(null, function () { nav.refresh(); }); } })]) })
      ]
    };
  }

  /** Calendario: la vista al abrir, las tareas de cada día, fechas y horas y los calendarios suscritos */
  function calendarPage(nav) {
    var st = S(), cfg = st.settings, set = st.setSetting, dk = cfg.desk, desk = W.Layout.desktop;
    var saveDesk = function () { st.saveSettings('settings:desk'); };
    var hour = function (v) { return U.pad(v) + ':00'; };
    var views = [{ value: 'month', label: W.t('Mes') }, { value: 'week', label: W.t('Semana') }].concat(desk ? [{ value: 'day', label: W.t('Día') }] : [], [{ value: 'agenda', label: W.t('Agenda') }]);
    var rt = cfg.calRoutines === 'all' || cfg.calRoutines === 'hide' ? cfg.calRoutines : 'group';
    var nSubs = W.Calendars ? W.Calendars.list().length : 0;
    return {
      title: W.t('Calendario'),
      body: [
        W.UI.section({ header: W.t('Vista al abrir'), items: U.el('div', [W.UI.segmented(views, desk ? dk.calView : cfg.calViewMobile, function (v) {
          if (desk) { dk.calView = v; saveDesk(); } else set('calViewMobile', v);
          st.ui.calView = v;
        })]), footer: desk ? W.t('En el ordenador. En el móvil se elige aparte.') : W.t('En el móvil. En el ordenador se elige aparte.') }),
        W.UI.section({ header: W.t('Tareas de cada día'), items: U.el('div', [W.UI.segmented([{ value: 'group', label: W.t('Agrupadas') }, { value: 'all', label: W.t('Una a una') }, { value: 'hide', label: W.t('Ocultas') }], rt, function (v) {
          set('calRoutines', v); nav.refresh();
        })]), footer: rt === 'all' ? W.t('Cada tarea de cada día aparece en todos sus días.')
          : rt === 'hide' ? W.t('No salen en el calendario; siguen en Inicio y en Tareas → Cada día.')
          : W.t('Un «Cada día» en cada día, con cuántas llevas: tócalo para verlas.') }),
        W.UI.section({ header: W.t('Fechas y horas'), items: [
          menuCell({ icon: 'calendar', title: W.t('La semana empieza el'), value: cfg.weekStart, options: [{ value: 1, label: W.t('Lunes') }, { value: 0, label: W.t('Domingo') }], onChange: function (v) { set('weekStart', v); } }, nav),
          menuCell({ icon: 'clock', title: W.t('Formato de hora'), value: cfg.timeFormat, options: [{ value: '24', label: W.t('24 horas') }, { value: '12', label: W.t('12 horas') }], onChange: function (v) { set('timeFormat', v); } }, nav)
        ] }),
        desk ? W.UI.section({ header: W.t('Semana y día'), items: [
          W.UI.cell({ icon: 'clock', title: W.t('La semana empieza a las'), right: W.UI.stepper(dk.calStartH, 0, 12, 1, function (v) { dk.calStartH = v; saveDesk(); }, hour) }),
          W.UI.cell({ icon: 'moon', title: W.t('Y termina a las'), right: W.UI.stepper(dk.calEndH, 13, 23, 1, function (v) { dk.calEndH = v; saveDesk(); }, hour) }),
          toggleCell({ icon: 'week', title: W.t('Mostrar los fines de semana'), value: dk.weekends !== false, onChange: function (v) { dk.weekends = v; saveDesk(); } }),
          toggleCell({ icon: 'inbox', title: W.t('Panel «Por planificar»'), sub: W.t('Tareas sin fecha y vencidas junto al calendario, para arrastrarlas a un día y una hora'), value: dk.plan !== false, onChange: function (v) { dk.plan = v; saveDesk(); } })
        ] }) : null,
        W.UI.group([W.UI.cell({ icon: 'calendar', title: W.t('Calendarios suscritos'), value: nSubs ? String(nSubs) : W.t('Ninguno'), onTap: function () { nav.push(W.CalSubs.page); } })])
      ].filter(Boolean)
    };
  }

  /** Cuaderno: cómo empiezan las páginas nuevas, el corrector y los atajos de copiar y pegar */
  function notebookPage(nav) {
    var st = S(), nb = st.settings.notebook, set = function (k, v) { st.setSetting('notebook.' + k, v); };
    var K = function (k) { return W.Layout.mod + ' ' + k; };
    var row = function (what, keys) { return U.el('div.cell.keys-row', [U.el('span', { text: what }), U.el('span.keys', keys.map(function (k) { return U.el('kbd', { text: k }); }))]); };
    return {
      title: W.t('Cuaderno'),
      body: [
        W.UI.section({ header: W.t('Letra de las páginas nuevas'), items: U.el('div', [W.UI.segmented([{ value: 'sans', label: W.t('Normal') }, { value: 'serif', label: W.t('Con serifa') }, { value: 'mono', label: W.t('Monoespaciada') }], nb.font || 'sans', function (v) { set('font', v); })]) }),
        W.UI.section({ items: [
          toggleCell({ icon: 'expand', title: W.t('Ancho completo'), sub: W.t('En pantallas anchas; en el móvil ya ocupa todo'), value: !!nb.full, onChange: function (v) { set('full', v); } }),
          toggleCell({ icon: 'type', title: W.t('Texto pequeño'), value: !!nb.small, onChange: function (v) { set('small', v); } })
        ], footer: W.t('Así empiezan las páginas nuevas; cada página lo cambia en su menú «⋯».') }),
        W.UI.section({ items: [toggleCell({ icon: 'check', title: W.t('Corrector ortográfico'), value: nb.spell !== false, onChange: function (v) { set('spell', v); } })],
          footer: W.t('Subraya las palabras mal escritas mientras escribes.') }),
        W.UI.section({ header: W.t('Copiar y pegar'), items: W.Layout.desktop ? [
          row(W.t('Copiar · cortar los bloques seleccionados'), [K('C'), K('X')]),
          row(W.t('Pegar (listas, tablas y enlaces con su forma)'), [K('V')]),
          row(W.t('Pegar solo el texto'), [K(W.t('Mayús V'))]),
          row(W.t('Seleccionar todos los bloques'), [K('A'), K('A')]),
          row(W.t('Buscar y reemplazar'), [K('F')])
        ] : [W.UI.cell({ icon: 'grip', title: W.t('Toca ⋮⋮ en la barra sobre el teclado'), sub: W.t('Para copiar, cortar, duplicar o seleccionar varios bloques y pegar debajo lo que hayas copiado') })],
          footer: W.t('Lo que copias del Cuaderno se pega también en otras apps como texto.') })
      ]
    };
  }

  /** Seguimiento: el objetivo de cada día y cómo vas */
  function progressPage(nav) {
    var st = S(), td = U.today(), log = st.doneByDay();
    var goal = Math.max(1, Math.min(50, st.settings.dailyGoal || 5)), streak = st.streak();
    return {
      title: W.t('Seguimiento'),
      body: [
        W.UI.section({ header: W.t('Objetivo diario'), items: [W.UI.cell({ icon: 'target', title: W.t('Tareas al día'), right: W.UI.stepper(goal, 1, 30, 1, function (v) { st.setSetting('dailyGoal', v); }) })],
          footer: W.t('Es la línea discontinua del gráfico de Completadas.') }),
        W.UI.section({ header: W.t('Cómo vas'), items: [
          W.UI.cell({ icon: 'check', title: W.t('Hoy'), value: W.t('{done} de {goal}', { done: log[td] || 0, goal: goal }) }),
          W.UI.cell({ icon: 'flame', title: W.t('Racha'), value: U.plural(streak, 'día', 'días') })
        ] }),
        W.UI.group([W.UI.cell({ icon: 'chart', title: W.t('Ver el seguimiento de completadas'), accent: true, onTap: function () {
          nav.close(); W.Router.go('tasks'); W.Screens.tasks.open({ type: 'smart', id: 'done' });
        } })])
      ]
    };
  }

  /** Inicio: las secciones que se ven */
  function homePage(nav) {
    var st = S(), hs = st.settings.homeSections;
    var t = function (k, icon, title, sub) { return toggleCell({ icon: icon, title: title, sub: sub, value: hs[k] !== false, onChange: function (v) { st.setSetting('homeSections.' + k, v); } }); };
    return {
      title: W.t('Inicio'),
      body: [
        W.UI.section({ header: W.t('Tus tareas'), items: [
          // Con lo nuevo, en el móvil y en el ordenador; si no, en el ordenador, el calendario del mes
          W.Next.on() ? t('day', 'target', W.t('Recuento del día'), W.t('La W y cuántas llevas hechas')) : null,
          t('daily', 'repeat', W.Next.on() ? W.t('Rutinas') : W.t('Las de cada día, aparte'), W.t('Si lo apagas, van con el resto en «Por hacer»')),
          t('done', 'check', W.t('Hechas hoy'), W.t('Lo que ya has completado hoy, al final'))
        ].filter(Boolean) }),
        W.Layout.desktop ? W.UI.section({ header: W.t('A la derecha'), items: [
          W.Next.on() ? null : t('cal', 'calendar', W.t('Calendario del mes')),
          t('upcoming', 'week', W.t('Próximos días')),
          t('messages', 'chat', W.t('Mensajes sin leer')),
          W.Next.on() ? null : t('pages', 'notebook', W.t('Páginas recientes del Cuaderno'))
        ].filter(Boolean) }) : null
      ].filter(Boolean)
    };
  }

  /** Widget de Android: qué tareas enseña */
  function widgetPage(nav) {
    var st = S(), wd = st.settings.widget, set = function (k, v) { st.setSetting('widget.' + k, v); };
    return {
      title: W.t('Widget'),
      body: [
        U.el('p.sheet-lead-text', { text: W.t('Para añadirlo, mantén pulsado un hueco de la pantalla de inicio, toca «Widgets» y elige WHIDER.') }),
        W.UI.section({ header: W.t('Qué tareas enseña'), items: U.el('div', [W.UI.segmented([{ value: 'today', label: W.t('Hoy y vencidas') }, { value: 'next', label: W.t('También las próximas') }], wd.show === 'next' ? 'next' : 'today', function (v) { set('show', v); })]) }),
        W.UI.section({ items: [toggleCell({ icon: 'check', title: W.t('Mostrar las hechas'), sub: W.t('Tachadas, al final'), value: wd.done !== false, onChange: function (v) { set('done', v); } })],
          footer: W.t('En el widget, toca el círculo de una tarea para completarla y su nombre para abrirla.') })
      ]
    };
  }

  function startPage(nav) {
    var st = S();
    return {
      title: W.t('Pantalla al abrir'),
      body: [W.UI.section({ items: SCREENS.map(function (o) {
        return W.UI.cell({ title: o.label, right: o.value === st.settings.startScreen ? U.icon('check', 'sm') : null, cls: o.value === st.settings.startScreen ? 'accent' : null,
          onTap: function () { st.setSetting('startScreen', o.value); nav.pop(); } });
      }), footer: W.t('La pestaña que verás cada vez que abras WHIDER.') })]
    };
  }

  /* ---------- Importar y exportar ---------- */
  function pickFile(accept) {
    return new Promise(function (resolve) {
      var input = U.el('input', { attrs: { type: 'file', accept: accept }, style: { display: 'none' } });
      input.addEventListener('change', function () {
        var f = input.files && input.files[0]; input.remove();
        if (!f) { resolve(null); return; }
        U.readText(f).then(function (text) { resolve({ name: f.name, text: text }); }, function () {
          W.Toast.show({ text: W.Files.explain({ code: 'read' }, f.name), type: 'danger', icon: 'alert' });
          resolve(null);
        });
      });
      document.body.appendChild(input); input.click();
    });
  }

  /** Filas → CSV con «;», como lo esperan Excel y Numbers en español */
  function csvText(rows) {
    var cell = function (v) { var s = v == null ? '' : String(v); return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return rows.map(function (r) { return r.map(cell).join(';'); }).join('\r\n');
  }
  function exportCsv() {
    var st = S();
    var rows = [[W.t('Tarea'), W.t('Categoría'), W.t('Prioridad'), W.t('Fecha'), W.t('Hora'), W.t('Duración (min)'), W.t('Repetición'), W.t('Estado'), W.t('Completada el'), W.t('Notas')]];
    st.tasks.forEach(function (t) {
      var l = st.getList(t.listId);
      rows.push([t.text, l ? l.name : '', st.PRIORITIES[t.highlight].label, t.date || '', t.time || '', t.duration || '', st.REPEATS[t.repeat], t.done ? W.t('Completada') : st.isOverdue(t) ? W.t('Vencida') : W.t('Pendiente'), t.doneAt ? new Date(t.doneAt).toLocaleString(W.I18n.locale) : '', t.notes || '']);
    });
    U.saveFile('whider-tareas-' + U.today(), csvText(rows), 'csv');
  }
  function importBackup() {
    pickFile('.json,application/json').then(function (f) { if (f) restoreText(f.text); });
  }
  /** Recuperar una copia (de un archivo o de las copias automáticas del ordenador): se junta con lo que hay (W.Backup.restore) */
  function restoreText(text) {
    var data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (!W.Backup.valid(data)) { W.Toast.show({ text: W.t('No es una copia de WHIDER'), type: 'danger' }); return; }
    var what = U.plural(data.tasks.length, 'tarea', 'tareas') + (data.pages ? ', ' + U.plural(data.pages.length, 'página', 'páginas') : data.notes ? ', ' + U.plural(data.notes.length, 'apunte', 'apuntes') : '');
    W.Sheet.confirm({ title: W.t('¿Recuperar la copia?'), text: W.t('La copia tiene {what}. Vuelve lo que hayas borrado desde entonces y, si algo está en los dos sitios, se queda lo más reciente. No se borra nada.', { what: what }), ok: W.t('Recuperar') }).then(function (ok) {
      if (!ok) return;
      var r = null;
      try { r = W.Backup.restore(data); } catch (e) { console.error(e); }
      if (!r) { W.Toast.show({ text: W.t('No se pudo leer la copia'), type: 'danger' }); return; }
      W.Toast.show({ text: W.Backup.summary(r), type: 'success', icon: 'upload', duration: 7000 });
    });
  }
  /** Ordenador: las copias automáticas guardadas, para recuperar una o abrir la carpeta */
  function backupsPage(nav) {
    var D = W.Backup.desktop(), host = U.el('div', [U.el('p.hint', { text: W.t('Cargando…') })]);
    D.list().then(function (list) {
      U.clear(host);
      host.appendChild(list.length ? W.UI.section({ items: list.map(function (f) {
        var day = /(\d{4}-\d{2}-\d{2})/.exec(f.name)[1];
        return W.UI.cell({ icon: 'shield', title: U.cap(U.fmtDay(day)), sub: W.t('{0} KB', { 0: Math.max(1, Math.round(f.size / 1000)) }),
          right: U.el('button.btn.xs.soft', { text: W.t('Recuperar'), attrs: { type: 'button', 'aria-label': W.t('Recuperar la copia del {0}', { 0: U.fmtDay(day) }) }, on: { click: function () {
            D.read(f.name).then(function (text) { if (text) restoreText(text); else W.Toast.show({ text: W.t('No se pudo leer la copia'), type: 'danger' }); });
          } } }) });
      }), footer: W.t('Se guardan las 10 últimas. Al recuperar una, vuelve lo que hayas borrado desde entonces; no se borra nada.') }) : U.el('p.hint', { text: W.t('Todavía no hay copias automáticas.') }));
    }).catch(function () { U.clear(host); host.appendChild(U.el('p.hint', { text: W.t('No se pudieron leer las copias.') })); });
    return { title: W.t('Copias automáticas'), body: [host, U.el('div.cell-row', { style: { justifyContent: 'center', padding: '8px 0' } }, [
      U.el('button.btn.sm.soft', { text: W.t('Abrir la carpeta'), attrs: { type: 'button' }, on: { click: function () { D.open(); } } })])] };
  }

  /** Archivar a mano las completadas antiguas (elige desde cuándo) */
  function archiveNow(nav) {
    var day = 86400000;
    W.Sheet.choose({ title: W.t('Archivar las tareas completadas…'), options: [
      { value: 365, label: W.t('Hace más de un año') }, { value: 180, label: W.t('Hace más de 6 meses') }, { value: 90, label: W.t('Hace más de 3 meses') }
    ] }).then(function (days) {
      if (!days) return;
      var gone = S().archiveDone(Date.now() - days * day);
      if (!gone.length) { W.Toast.show({ text: W.t('No hay tareas completadas tan antiguas'), icon: 'info' }); return; }
      if (W.Sync) W.Sync.archiveRemote(gone);
      W.Toast.show({ text: U.plural(gone.length, 'tarea archivada', 'tareas archivadas'), icon: 'inbox' });
      nav.refresh();
    });
  }
  /** Ver el archivo: por meses, de lo más reciente a lo más antiguo, y exportarlo */
  function archiveView() {
    var list = S().archived().slice().reverse(), groups = {}, order = [];
    list.forEach(function (t) {
      var d = new Date(t.doneAt || t.createdAt || 0), k = W.t('{month} de {year}', { month: U.cap(U.MONTHS[d.getMonth()]), year: d.getFullYear() });
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(t);
    });
    var body = order.slice(0, 24).map(function (k) {
      return W.UI.section({ header: k + ' · ' + groups[k].length, items: groups[k].slice(0, 60).map(function (t) { return W.UI.cell({ title: t.text, sub: t.doneOn ? W.t('Completada {0}', { 0: U.inline(U.fmtDay(t.doneOn)) }) : null }); }) });
    });
    if (order.length > 24) body.push(U.el('p.hint', { text: W.t('Y más meses: exporta el archivo para verlo entero.') }));
    var csv = function () {
      var rows = [[W.t('Tarea'), W.t('Completada'), W.t('Fecha'), W.t('Hora'), W.t('Notas')]].concat(S().archived().map(function (t) { return [t.text, t.doneOn || '', t.date || '', t.time || '', t.notes || '']; }));
      U.saveFile('whider-archivo-' + U.today(), csvText(rows), 'csv');
    };
    W.Sheet.open({ title: W.t('Archivo') + ' · ' + U.plural(list.length, 'tarea', 'tareas'), body: body.length ? body : [U.el('p.hint', { text: W.t('Todavía no hay nada archivado.') })],
      foot: [U.el('button.btn.primary', { text: W.t('Exportar (CSV)'), on: { click: csv } })] });
  }

  function dataPage(nav) {
    var st = S(), desk = W.Layout.desktop;
    var signed = !!(W.Auth && W.Auth.user), size = W.Sync ? W.Sync.size : 0, archived = st.archived().length;
    var kb = function (b) { return b >= 1000 * 1000 ? (b / 1000000).toLocaleString(W.I18n.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MB' : Math.max(1, Math.round(b / 1000)) + ' KB'; };
    return {
      title: W.t('Datos'),
      body: [
        W.UI.section({ header: W.t('Espacio y archivo'), items: [
          signed ? W.UI.cell({ icon: 'cloud', title: W.t('Copia en la nube'), value: size ? W.t('{size} de 1 MB', { size: kb(size) }) : W.t('Se mide al sincronizar') }) : null,
          W.UI.cell({ icon: 'inbox', title: W.t('Archivar completadas antiguas'), sub: W.t('Salen de las listas; las estadísticas no cambian'), onTap: function () { archiveNow(nav); } }),
          W.UI.cell({ icon: 'tray', title: W.t('Archivo'), value: archived ? String(archived) : W.t('Vacío'), onTap: archiveView })
        ].filter(Boolean), footer: signed && size > (W.Sync.SIZE_WARN || 0)
          ? W.t('Tu copia en la nube se acerca al límite de 1 MB: WHIDER archiva sola las tareas completadas más antiguas.')
          : W.t('Si la copia en la nube se acerca a su límite, WHIDER archiva sola las tareas completadas más antiguas.') }),
        W.UI.section({ header: W.t('Copia de seguridad'), items: [
          W.Backup.where() ? toggleCell({ icon: 'shield', title: W.t('Copia automática cada día'), sub: W.Backup.status(), value: W.Backup.enabled(), onChange: function (v) { W.Backup.setEnabled(v); setTimeout(function () { nav.refresh(); }, 400); } }) : null,
          W.Backup.where() === 'desktop' ? W.UI.cell({ icon: 'tray', title: W.t('Copias guardadas'), sub: W.t('Recuperar una o abrir la carpeta'), onTap: function () { nav.push(backupsPage); } }) : null,
          W.UI.cell({ icon: 'download', title: W.t('Guardar una copia'), sub: W.Backup.where() ? W.t('Todo: tareas, Cuaderno y ajustes (JSON)') : W.Backup.status(), onTap: function () { W.Backup.download().then(function () { nav.refresh(); }); } }),
          W.UI.cell({ icon: 'upload', title: W.t('Recuperar una copia'), sub: W.t('Se junta con lo que ya tienes'), onTap: importBackup })
        ].filter(Boolean), footer: W.Backup.where() === 'android' ? W.t('La copia automática va a Descargas › WHIDER › Copias (las 7 últimas) y sigue ahí aunque desinstales la app.')
          : W.Backup.where() === 'desktop' ? W.t('La copia automática va a la carpeta de datos de WHIDER (las 10 últimas).')
          : W.Auth && W.Auth.user ? W.t('Con tu cuenta, todo se guarda además en la nube.') : W.t('Sin cuenta, tus datos solo están en este navegador: guarda una copia de vez en cuando (te lo recordaremos cada semana).') }),
        W.UI.section({ header: W.t('Importar y exportar'), items: [
          W.UI.cell({ icon: 'upload', title: W.t('Importar desde otras apps'), sub: W.t('Todoist, Google Tasks, Notion, calendarios (.ics) u hojas de cálculo'), onTap: function () { nav.close(); setTimeout(function () { W.ImportWizard.open(); }, 250); } }),
          W.ImportWizard.last() ? W.UI.cell({ icon: 'undo', title: W.t('Deshacer la última importación'), sub: W.t('{n} de {from}', { n: U.plural(W.ImportWizard.last().ids.length, 'tarea', 'tareas'), from: W.ImportWizard.last().from }) + ' · ' + U.fmtRel(W.ImportWizard.last().at - Date.now()),
            onTap: function () { W.ImportWizard.undo(); nav.refresh(); } }) : null,
          desk ? W.UI.cell({ icon: 'download', title: W.t('Exportar las tareas (CSV)'), sub: W.t('Para Excel, Numbers o Google Sheets'), onTap: exportCsv }) : null
        ].filter(Boolean) }),
        W.UI.section({ items: [W.UI.cell({ title: W.t('Restablecer todo'), center: true, danger: true, onTap: function () {
          W.Sheet.confirm({ title: W.t('¿Restablecer WHIDER?'), text: W.t('Se borrarán tus tareas y tu Cuaderno. No se puede deshacer.'), ok: W.t('Restablecer'), danger: true })
            .then(function (ok) { if (ok) { st.resetAll(); nav.close(); W.Toast.show({ text: W.t('Se han borrado todos los datos'), icon: 'trash' }); } });
        } })], footer: (W.Auth && W.Auth.user ? W.t('Borra tus tareas y tu Cuaderno, también en tu cuenta.') : W.t('Borra tus tareas y tu Cuaderno.')) + ' ' + W.t('Tus categorías y ajustes se conservan.') })
      ]
    };
  }

  /** App de escritorio: abrir al iniciar el ordenador y seguir en la bandeja al cerrar */
  function desktopPage(nav) {
    var D = window.WhiderDesktop, prefs = W.DesktopPrefs || {};
    var set = function (k, v) { prefs[k] = v; W.DesktopPrefs = prefs; if (D) D.setSetting(k, v); nav.refresh(); };
    var tray = D && D.platform === 'darwin' ? W.t('el Dock') : W.t('la bandeja del sistema');
    return {
      title: W.t('App de escritorio'),
      body: [
        W.UI.section({ items: [toggleCell({ icon: 'power', title: W.t('Abrir WHIDER al iniciar el ordenador'), value: !!prefs.openAtLogin, onChange: function (v) { set('openAtLogin', v); } })],
          footer: W.t('Se abre en segundo plano, sin ventana, para que los avisos lleguen desde el primer momento.') }),
        W.UI.section({ items: [toggleCell({ icon: 'bell', title: W.t('Seguir abierta al cerrar la ventana'), value: prefs.closeToTray !== false, onChange: function (v) { set('closeToTray', v); } })],
          footer: W.t('WHIDER sigue en {tray} y te avisa de tus tareas aunque no tengas la ventana abierta. Para salir del todo, usa «Salir» en su menú.', { tray: tray }) }),
        W.UI.section({ header: W.t('Actualizaciones'), items: [W.Updates.cell(nav)],
          footer: D && D.platform === 'darwin' ? W.t('En el Mac, WHIDER te avisa cuando hay una versión nueva y la descargas tú (sin la firma de pago de Apple no puede instalarse sola).')
            : W.t('Las versiones nuevas se descargan solas y se instalan al cerrar WHIDER. Si la instalaste con el paquete .deb, te avisa y la descargas tú.') })
      ]
    };
  }

  /** Personas bloqueadas, con «Desbloquear» */
  var blockedAt = 0;
  function blockedPage(nav) {
    var m = W.People ? W.People.blocked() : {}, ids = Object.keys(m);
    // Al abrirla se trae la lista de la nube: puede haber cambiado desde otro dispositivo
    if (W.People && Date.now() - blockedAt > 10000) {
      blockedAt = Date.now();
      W.People.loadBlocked().then(function () { if (Object.keys(W.People.blocked()).sort().join() !== ids.sort().join()) W.UI.afterPress(nav.refresh); });
    }
    return {
      title: W.t('Personas bloqueadas'),
      body: [ids.length ? W.UI.section({ items: ids.map(function (id) {
        return W.UI.cell({ icon: 'hand', title: m[id].name || W.t('Persona bloqueada'), sub: W.t('Desde {0}', { 0: U.fmtRel(m[id].at - Date.now()) }),
          right: U.el('button.btn.xs.soft', { text: W.t('Desbloquear'), on: { click: function () {
            W.People.unblock(id).catch(function () { W.Toast.show({ text: W.t('Desbloqueada en este dispositivo; se guardará en la nube al volver la conexión'), icon: 'hand' }); }).then(function () { nav.refresh(); });
          } } }) });
      }), footer: W.t('Quien está bloqueado no puede enviarte solicitudes ni mensajes en un chat de dos.') }) : U.el('p.hint', { text: W.t('No has bloqueado a nadie.') })]
    };
  }

  function rulesPage() { return { title: W.t('Normas de uso'), body: [U.el('div.legal', { html: W.RULES_HTML })] }; }

  function privacyPage(nav) {
    var base = ((window.WHIDER_CONFIG || {}).links || {}).base || 'https://whider.com';
    var nBlocked = W.People ? Object.keys(W.People.blocked()).length : 0;
    return {
      title: W.t('Privacidad'),
      body: [
        W.UI.group([W.UI.cell({ icon: 'hand', title: W.t('Personas bloqueadas'), value: nBlocked ? String(nBlocked) : W.t('Nadie'), onTap: function () { nav.push(blockedPage); } }),
          W.UI.cell({ icon: 'shield', title: W.t('Normas de uso'), sub: W.t('Qué no se puede escribir ni compartir'), onTap: function () { nav.push(rulesPage); } })]),
        W.UI.section({ items: [toggleCell({ icon: 'alert', title: W.t('Enviar informes de errores'), value: W.Errors.enabled(), onChange: function (v) { W.Errors.setEnabled(v); nav.refresh(); } })],
          footer: W.t('Si algo falla, WHIDER envía qué falló, la versión y el sistema, sin tu nombre ni tu cuenta y nunca tus tareas ni tu Cuaderno. Necesita cuenta. Apagado, los errores solo se guardan en este dispositivo (Ajustes → Ayuda).') }),
        U.el('div.legal', { html: W.PRIVACY_HTML }),
        W.UI.group([W.UI.cell({ icon: 'external', title: W.t('Política de privacidad completa'), sub: W.t('Qué datos se guardan, para qué y tus derechos'), onTap: function () { U.openExternal(base + (W.I18n.lang === 'en' ? '/privacy/' : '/privacidad/')); } })])
      ]
    };
  }

  /* ---------- Claude ---------- */
  /** Copia un texto y lo dice («Dirección copiada»); el botón que lo copió enseña ✓ un momento */
  function copyText(text, said, btn) {
    W.UI.copyText(text, said, 'copy').then(function (ok) {
      if (!ok || !btn) return;
      clearTimeout(btn._t); btn.classList.add('done'); U.clear(btn).appendChild(U.icon('check'));
      btn._t = setTimeout(function () { btn.classList.remove('done'); U.clear(btn).appendChild(U.icon('copy')); }, 1600);
    });
  }
  /** Botón de copiar (solo el icono; el nombre, para los lectores de pantalla y al pasar el ratón) */
  function copyBtn(label, onCopy) {
    var b = U.el('button.cl-copy', { attrs: { type: 'button', 'aria-label': label, title: label } }, [U.icon('copy')]);
    b.addEventListener('click', function () { onCopy(b); });
    return b;
  }
  /** La dirección, entera: en una pantalla estrecha se parte tras «https://», nunca dentro del nombre */
  function urlText(url) {
    var m = /^(https?:\/\/)([^./]+)(.*)$/.exec(url);
    return U.el('span.cl-url', { attrs: { translate: 'no' } }, m ? [m[1], U.el('wbr'), U.el('span.nw', { text: m[2] }), m[3]] : [url]);
  }
  function claudeStep(icon, title, text) {
    return U.el('li.in-step', [U.el('span.in-ic', { attrs: { 'aria-hidden': 'true' } }, [U.icon(icon)]), U.el('span.in-t', [U.el('b', { text: title }), U.el('small', { text: text })])]);
  }
  /** Una conexión: quién («Claude», «Claude Code»…), desde cuándo y su último uso (con «Quitar» si hay varias) */
  function claudeCell(c, onRemove) {
    var name = c.name || (c.kind === 'local' ? W.t('Un programa de tu ordenador') : c.kind === 'otro' ? W.t('Otro programa') : 'Claude');
    var rel = function (at) { return U.fmtRel(Math.min(0, at - Date.now())); };
    var when = W.t('Conectado {when}', { when: rel(c.since) }) + ' · ' + (c.used ? W.t('usado {when}', { when: rel(c.used) }) : W.t('todavía sin usar'));
    return W.UI.cell({ icon: c.kind === 'local' ? 'monitor' : c.kind === 'otro' ? 'link' : 'sparkle', title: name, sub: c.since ? when : null,
      right: onRemove ? U.el('button.btn.xs.soft', { text: W.t('Quitar'), attrs: { type: 'button', 'aria-label': W.t('Quitar la conexión de {name}', { name: name }) },
        on: { click: function () { onRemove(c, name); } } }) : null });
  }
  /** Claude: qué es, si está conectado (y desde cuándo), los pasos para conectarlo y desconectarlo desde aquí */
  function claudePage(nav) {
    var A = W.Auth, C = W.Claude, signed = !!(A && A.user), verified = signed && A.isVerified();
    var state = { list: null, error: null }, watcher = null;
    var statusHost = U.el('div'), offHost = U.el('div');
    var url = C.url();
    function run(p, done) {
      p.then(function () { W.Toast.show({ text: done, icon: 'check', type: 'success' }); if (watcher) watcher.refresh(); }, function (e) {
        var code = String((e && e.code) || '').replace(/^firestore\//, '');
        W.Toast.show({ text: /unavailable|network/.test(code) ? W.t('Sin conexión: no se ha podido desconectar. Inténtalo de nuevo.') : W.t('No se ha podido desconectar.') + (code ? ' (' + code + ')' : ''), type: 'danger' });
      });
    }
    function remove(c, name) {
      W.Sheet.confirm({ title: W.t('¿Quitar esta conexión?'), text: W.t('{name} dejará de poder ver y cambiar tus tareas al momento.', { name: name }), ok: W.t('Quitar'), danger: true })
        .then(function (ok) { if (ok) run(C.disconnect(c.id), W.t('Conexión quitada')); });
    }
    function disconnectAll() {
      W.Sheet.confirm({ title: W.t('¿Desconectar Claude?'), text: W.t('Claude dejará de ver y cambiar tus tareas al momento. Tus tareas no cambian. Para volver a usarlo, conéctalo otra vez desde Claude.'), ok: W.t('Desconectar'), danger: true })
        .then(function (ok) { if (ok) run(C.disconnect(), W.t('Claude desconectado')); });
    }
    function draw() {
      U.clear(statusHost); U.clear(offHost);
      var list = state.list, rows, footer = null;
      if (!signed) rows = [W.UI.cell({ icon: 'user', title: W.t('Necesitas una cuenta'), sub: W.t('Claude trabaja con tus tareas en la nube: inicia sesión para conectarlo.'), accent: true, onTap: function () { nav.close(); W.AuthScreen.open(); } })];
      else if (!verified) rows = [W.UI.cell({ icon: 'mail', title: W.t('Verifica tu correo'), sub: W.t('Hace falta para conectar Claude'), onTap: function () { nav.close(); W.AuthScreen.showVerify(); } })];
      else if (state.error) rows = [W.UI.cell({ icon: 'alert', title: W.t('No se ha podido comprobar'), sub: /unavailable/.test(state.error) ? W.t('Sin conexión') : W.t('Toca para volver a intentarlo'), onTap: function () { if (watcher) watcher.refresh(); } })];
      else if (!list) rows = [W.UI.cell({ icon: 'sparkle', title: W.t('Comprobando…') })];
      else if (!list.length) rows = [W.UI.cell({ icon: 'sparkle', title: W.t('Sin conectar'), sub: W.t('Sigue los pasos de abajo: son un par de minutos.') })];
      else {
        rows = list.map(function (c) { return claudeCell(c, list.length > 1 ? remove : null); });
        footer = W.t('Claude solo ve y cambia tus tareas cuando se lo pides en una conversación. Cerrar sesión en WHIDER no lo desconecta.');
      }
      statusHost.appendChild(W.UI.section({ header: W.t('Estado'), items: rows, footer: footer }));
      if (list && list.length) offHost.appendChild(W.UI.section({ items: [W.UI.cell({ title: W.t('Desconectar Claude'), center: true, danger: true, onTap: disconnectAll })],
        footer: W.t('Si no vas a volver a usarlo, quita también el conector en Claude.') }));
    }
    draw();
    if (signed && verified) {
      watcher = C.watch(function (s) { state = s; draw(); });
      // Solo mientras la página está a la vista: al salir de ella (o cerrar los ajustes) se deja de mirar
      var alive = setInterval(function () { if (!statusHost.isConnected) { clearInterval(alive); watcher.stop(); } }, 2000);
    }
    return {
      title: 'Claude',
      body: [
        U.el('p.sheet-lead-text', { text: W.t('Conecta WHIDER con Claude, el asistente de IA, y pídele en una conversación que planifique tu día, convierta un texto en tareas, reprograme lo vencido o repase tu semana. Los cambios llegan al momento a todos tus dispositivos.') }),
        statusHost,
        W.UI.section({ header: W.t('Cómo conectarlo'), items: U.el('div.group', [
          U.el('ol.in-steps.cl-steps', [
            claudeStep('external', W.t('Abre los conectores de Claude'), W.t('Con el botón de abajo, en el navegador o en la app de Claude para ordenador, con tu cuenta de Claude.')),
            claudeStep('plus', W.t('Añade un conector personalizado'), W.t('Pulsa + y después «Añadir conector personalizado». Ponle de nombre WHIDER y pega la dirección de abajo.')),
            claudeStep('check', W.t('Permite el acceso'), W.t('Pulsa «Añadir» y después «Conectar»: se abre WHIDER. Comprueba que es tu cuenta y pulsa «Permitir».')),
            claudeStep('chat', W.t('Pídeselo a Claude'), W.t('En cada conversación, actívalo en + → Conectores. Por ejemplo: «¿Qué tengo hoy?» o «Pasa lo vencido a mañana».'))
          ]),
          U.el('div.cl-addr', [
            U.el('span.cl-addr-t', { text: W.t('Dirección del conector') }),
            U.el('div.cl-field', [urlText(url), copyBtn(W.t('Copiar la dirección del conector'), function (b) { copyText(url, W.t('Dirección copiada'), b); })]),
            U.el('div.cl-acts', [U.el('button.btn.sm.primary', { attrs: { type: 'button' }, on: { click: function () { U.openExternal(C.connectors); } } }, [U.icon('external', 'sm'), W.t('Abrir Claude')])])
          ])
        ]), footer: W.t('Lo conectas una vez y vale en Claude para el navegador, el ordenador y el móvil.') }),
        W.UI.group([W.UI.cell({ icon: 'code', title: 'Claude Code', sub: W.t('Copia el comando que instala el plugin de WHIDER, con tres habilidades: planificar el día, revisar la semana y convertir un texto en tareas.'),
          right: U.el('span.cl-copy', { attrs: { 'aria-hidden': 'true' } }, [U.icon('copy')]), onTap: function (e, node) { copyText(C.plugin, W.t('Comando copiado'), node.querySelector('.cl-copy')); } })]),
        offHost,
        U.el('p.hint', { text: W.t('WHIDER solo guarda qué programa conectaste, desde cuándo y cuándo lo usó por última vez. Claude nunca ve tu contraseña.') })
      ]
    };
  }

  // Cada párrafo, entero y con su HTML, es una clave del catálogo (js/i18n/en.js)
  W.PRIVACY_HTML = [
    W.t('<p><b>Qué guardamos.</b> Tu nombre, tu correo y lo que creas en la app: tareas (también las de cada día), categorías, tu Cuaderno, tus chats y ajustes. Si usaste una versión anterior, sus datos (hábitos, enfoque, marcas y personaje) se conservan en tu cuenta aunque la app ya no los muestre.</p>'),
    W.t('<p><b>Dónde.</b> En tu cuenta de WHIDER, alojada en Google Firebase, y en tu dispositivo, para que funcione sin conexión. Entras con Google, Microsoft o Apple: comprueban quién eres y nos dan tu nombre y tu correo.</p>'),
    W.t('<p><b>Personas y chats.</b> Tus contactos ven tu perfil público: tu nombre y tu foto (o tu inicial). Nunca ven tus tareas ni tu Cuaderno. Los mensajes de un chat solo los leen sus miembros, y las páginas de un equipo, solo sus miembros. Los chats van cifrados en tránsito y en los servidores, pero no de extremo a extremo.</p>'),
    W.t('<p><b>Bloquear y denunciar.</b> Quien bloqueas no puede escribirte ni mandarte mensajes en vuestro chat. Si denuncias, se guarda el motivo y, si es un mensaje, un extracto, para revisarlo.</p>'),
    W.t('<p><b>Comentarios e informes de errores.</b> Son opcionales y van sin tu nombre ni tu cuenta: el texto que escribas, la versión de WHIDER, el sistema y, si lo permites, los errores de la app. Nunca tus tareas ni tu Cuaderno.</p>'),
    W.t('<p><b>Calendarios suscritos.</b> Si añades uno, su enlace va con tus ajustes y sus eventos se quedan en tu dispositivo. El servidor de WHIDER lo descarga por ti sin guardarlo.</p>'),
    W.Claude && W.Claude.available() ? W.t('<p><b>Claude.</b> Si conectas WHIDER con Claude (Ajustes → Claude), Claude puede ver y cambiar tus tareas cuando se lo pides en una conversación; no tiene acceso a tu Cuaderno ni a tus chats. En tu cuenta se guarda qué programa conectaste, desde cuándo y cuándo lo usó por última vez, y desde ahí lo desconectas cuando quieras. Anthropic trata lo que le pides a Claude según su propia política de privacidad.</p>') : null,
    W.t('<p><b>Para qué.</b> Solo para que la app funcione. No vendemos ni compartimos tus datos ni mostramos publicidad.</p>'),
    W.t('<p><b>Tus derechos.</b> Puedes exportar tus datos (Ajustes → Datos), cerrar sesión o eliminar tu cuenta y todos sus datos cuando quieras, desde tu cuenta (toca tu foto).</p>'),
    W.t('<p><b>Contraseñas.</b> WHIDER nunca ve ni guarda tu contraseña: la gestiona Firebase Authentication de forma cifrada.</p>')
  ].filter(Boolean).join('');

  // Las normas de uso: las mismas que en la web (/normas/ y /terms/; lo comprueba tests/unit/normas.test.js). Google Play
  // exige aceptarlas antes de poder escribir a otras personas: se dicen al entrar y al activar Personas
  W.RULES_HTML = [
    W.t('<p>Estas normas valen para todo lo que otras personas pueden ver en WHIDER: tu perfil, los chats, los equipos y las páginas que compartes. Al usar WHIDER, las aceptas.</p>'),
    W.t('<p><b>No está permitido</b> escribir, enviar ni compartir:</p>'),
    W.t('<p><b>Acoso:</b> insultos, amenazas, intimidación o seguir escribiendo a quien te ha pedido que pares.</p>'),
    W.t('<p><b>Odio:</b> atacar a personas o grupos por su origen, raza, religión, sexo, género, orientación sexual, discapacidad o edad.</p>'),
    W.t('<p><b>Contenido sexual:</b> pornografía, propuestas sexuales no deseadas o imágenes íntimas de alguien sin su permiso.</p>'),
    W.t('<p><b>Daño a menores:</b> cualquier contenido que sexualice, explote o ponga en peligro a menores. Cerramos la cuenta y avisamos a las autoridades.</p>'),
    W.t('<p><b>Violencia:</b> imágenes crueles, apoyo al terrorismo o animar a alguien a hacerse daño o a hacérselo a otros.</p>'),
    W.t('<p><b>Actividades ilegales:</b> vender drogas, armas u otros productos prohibidos, o explicar cómo cometer un delito.</p>'),
    W.t('<p><b>Engaños:</b> hacerte pasar por otra persona, estafas, y enlaces o archivos peligrosos.</p>'),
    W.t('<p><b>Spam:</b> publicidad o mensajes repetidos que nadie ha pedido.</p>'),
    W.t('<p><b>Datos de otras personas:</b> su dirección, su teléfono, sus documentos o sus fotos privadas, sin su permiso.</p>'),
    W.t('<p><b>Contenido de otros:</b> textos, imágenes o archivos que no tienes derecho a compartir.</p>'),
    W.t('<p><b>Si alguien no las cumple.</b> Mantén pulsado su mensaje (con el ratón, clic derecho) y elige «Denunciar el mensaje…». Para denunciar o bloquear a una persona, abre sus opciones en Personas o en su chat.</p>'),
    W.t('<p><b>Qué hacemos.</b> Revisamos las denuncias. Si algo incumple estas normas, podemos borrarlo y cerrar la cuenta de quien lo envió. En los casos graves, avisamos a las autoridades.</p>'),
    W.t('<p><b>Tu contenido.</b> Lo que escribes sigue siendo tuyo, y respondes de lo que compartes con otras personas. Tus tareas y tu Cuaderno solo los ves tú, salvo lo que compartas.</p>'),
    W.t('<p><b>Edad.</b> WHIDER no está dirigida a menores de 14 años.</p>')
  ].join('');

  /** Un enlace dentro de una frase («…aceptas las normas de uso»): se lee encima, sin salir de la pantalla */
  function legalLink(text, title, html) {
    return U.el('button.link-btn', { text: text, attrs: { type: 'button' }, on: { click: function () {
      var sh = W.Sheet.open({ title: title, trail: { text: 'OK', bold: true, onTap: function () { sh.close(); } }, body: [U.el('div.legal', { html: html })] });
    } } });
  }
  W.Legal = {
    rules: function () { return legalLink(W.t('normas de uso'), W.t('Normas de uso'), W.RULES_HTML); },
    privacy: function () { return legalLink(W.t('política de privacidad'), W.t('Privacidad'), W.PRIVACY_HTML); }
  };

  /* ---------- Idioma ---------- */
  var LANGS = { es: 'Español', en: 'English' };
  /** Cambiar el idioma vuelve a abrir la app (los textos se preparan al cargarla); los datos no cambian */
  function chooseLang(anchor) {
    W.Sheet.choose({ anchor: anchor, title: W.t('Idioma'), value: W.I18n.lang, options: Object.keys(LANGS).map(function (l) { return { value: l, label: LANGS[l] }; }) })
      .then(function (l) { if (l && l !== W.I18n.lang) W.I18n.set(l); });
  }

  var PAGES = { desktop: desktopPage, account: accountPage, appearance: appearancePage, tasks: tasksPage, lists: listsPage, alerts: alertsPage, start: startPage,
    data: dataPage, privacy: privacyPage, sounds: soundsPage, custom: customPage, calendars: function (nav) { return W.CalSubs.page(nav); },
    calendar: calendarPage, notebook: notebookPage, progress: progressPage, home: homePage, widget: widgetPage, claude: claudePage, all: rootPage };
  var current = null;

  W.Settings = {
    /** Abre los ajustes (opcionalmente directamente en una página: 'account', 'privacy'…) */
    open: function (page) {
      var pg = page && PAGES[page];
      if (page === 'claude' && !(W.Claude && W.Claude.available())) pg = null;
      // Ya abiertos: se va a esa página
      if (current) { if (pg) current.open(pg); return current; }
      var off = S().subscribe(function (reason) { if (reason === 'permission') permitsChanged(); });
      document.addEventListener('visibilitychange', permitsChanged);
      var closed = function () { current = null; searchQ = ''; permits = null; off(); document.removeEventListener('visibilitychange', permitsChanged); };
      if (W.Layout.desktop) current = deskSettings(pg || rootPage, closed);
      else {
        current = W.Sheet.navigator(rootPage, { className: 'settings-m', onClose: closed });
        current.open = current.push;
        if (pg && pg !== rootPage) current.push(pg);
      }
      return current;
    },
    isOpen: function () { return !!current; },
    refresh: function () { if (current) current.refresh(); },
    /** El selector de idioma (también desde el menú de tu cuenta) y el nombre del idioma actual */
    chooseLang: chooseLang,
    langName: function () { return LANGS[W.I18n.lang] || 'Español'; }
  };

  // Una ventana que se estrecha o una tableta que se gira con los ajustes abiertos: siguen en la misma página, con la forma del
  // nuevo ancho. Si hay otra ventana encima se dejan como están: en ella puede haber algo a medio escribir
  W.Layout.onChange(function (desk) {
    if (!current || !W.Sheet.isTop(current.sheet)) return;
    var pages = current.pages().filter(function (p) { return p !== rootPage; }), words = searchQ;
    current.close();
    searchQ = words;
    var nav = W.Settings.open();
    pages.forEach(function (p, i) { if (desk && !i) nav.open(p); else nav.push(p); });
  });
})(window.Whider);
