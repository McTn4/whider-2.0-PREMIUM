/**
 * WHIDER · Controles reutilizables: cabecera de pantalla, secciones y celdas,
 * segmentado, interruptor, paso a paso, prioridad y calendario mensual.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U;
  var PRIO_LEVEL = { star: 1, purple: 2, danger: 3 };

  /*
   * Mientras se pulsa no se puede repintar. Con el ratón, si el botón cambia entre pulsar y soltar, el navegador no genera el clic
   * (pasa al salir de un campo que guarda y repinta: se sale al pulsar). Con el dedo, en el iPhone y el iPad, basta con que cambie
   * cualquier otra cosa que se pueda tocar, aunque esté tapada: Safari se queda el toque. Lo que haya que hacer entonces espera al
   * clic. Si nadie suelta (se sale de la ventana), sigue solo.
   */
  var pressed = false, presses = 0, waiting = [], waitTimer = null, finger = null;
  function released() {
    pressed = false;
    clearTimeout(waitTimer);
    waitTimer = null;
    var list = waiting;
    waiting = [];
    list.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
  }
  function afterPress(fn) {
    if (!pressed) { fn(); return; }
    if (waiting.indexOf(fn) < 0) waiting.push(fn);
    if (!waitTimer) waitTimer = setTimeout(released, 3000);
  }
  // El clic llega justo después de soltar: lo que esperaba, detrás de él. Si para entonces ya se ha vuelto a pulsar (dos
  // clics seguidos con el ordenador apurado), espera a que se suelte esa vez
  function soon(ms) { var n = presses; setTimeout(function () { if (n === presses) released(); }, ms); }
  window.addEventListener('mousedown', function (e) { if (e.button === 0) { pressed = true; presses++; } }, true);
  window.addEventListener('click', function () { pressed = false; }, true);
  ['mouseup', 'dragend', 'drop', 'contextmenu'].forEach(function (type) { window.addEventListener(type, function () { soon(0); }, true); });
  window.addEventListener('blur', released);
  // El dedo que se ha movido (desplaza, desliza, arrastra) no hace clic; si no, el clic puede tardar un poco en llegar, o no llegar
  function lifted(e) {
    var t = e.changedTouches[0];
    soon(e.type === 'touchend' && Math.abs(t.clientX - finger[0]) + Math.abs(t.clientY - finger[1]) < 12 ? 350 : 0);
  }
  window.addEventListener('touchstart', function (e) {
    var t = e.changedTouches[0];
    finger = [t.clientX, t.clientY]; pressed = true; presses++;
    // Que se levanta se escucha en lo tocado: si desaparece mientras tanto, a la ventana no le llega
    ['touchend', 'touchcancel'].forEach(function (type) { e.target.addEventListener(type, lifted, { passive: true, once: true }); });
  }, { capture: true, passive: true });

  /* ---------- Intro y Mayús + Intro ---------- */

  /**
   * En el iPhone y el iPad, el teclado de la pantalla dice que Mayús está puesta cuando es él quien va a escribir la mayúscula
   * siguiente (en una línea vacía, detrás de un punto), y hasta que se ha pulsado. Eso no es Mayús + Intro: con ese teclado,
   * Intro es siempre Intro, y sin él, solo cuenta la tecla de uno de verdad.
   */
  var shiftDown = false;
  window.addEventListener('keydown', function (e) { shiftDown = e.key === 'Shift' || (shiftDown && e.shiftKey); }, true);
  window.addEventListener('keyup', function (e) { if (e.key === 'Shift') shiftDown = false; }, true);
  function shiftEnter(e) { return e.key === 'Enter' && e.shiftKey && (!U.ios() || (shiftDown && !W.Layout.viewport().keyboard)); }
  /** Un salto de línea donde está el cursor. Se hace aquí porque Safari, con Mayús + Intro, pide un párrafo nuevo */
  function lineBreak() { if (!document.execCommand('insertLineBreak')) document.execCommand('insertText', false, '\n'); }

  function placeThumb(wrap) {
    var thumb = wrap.querySelector('.seg-thumb'), act = wrap.querySelector('button.active');
    if (!thumb || !act || !act.offsetWidth) return;
    var first = !wrap._placed;
    if (first) thumb.style.transition = 'none';
    thumb.style.width = act.offsetWidth + 'px';
    thumb.style.transform = 'translateX(' + (act.offsetLeft - 4) + 'px)';
    if (wrap.classList.contains('mini')) thumb.style.transform = 'translateX(' + (act.offsetLeft - 3) + 'px)';
    if (first) { void thumb.offsetWidth; thumb.style.transition = ''; wrap._placed = true; }
    U.$$('button', wrap).forEach(function (b) { b.classList.toggle('after-active', b.previousElementSibling === act); });
  }

  /* ---------- El foco del teclado ---------- */

  /** Lo que se escribe: ahí el foco no se mueve solo (en el móvil sacaría o escondería el teclado) */
  function isField(a) { return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable); }

  /** Por lo que se reconoce un botón, o una tarea, que se ha vuelto a dibujar (una sección, por su destino: su contador cambia) */
  function nameOf(x) {
    var task = x.matches('.task-body') ? x.closest('[data-id]') : null;
    return task ? task.getAttribute('data-id') : x.getAttribute('data-go') || x.getAttribute('aria-label') || x.textContent;
  }

  /** ¿Se sabe si el foco es del teclado? Los navegadores antiguos no lo saben, y al preguntárselo dan error */
  var SEES_FOCUS = !!(window.CSS && CSS.supports && CSS.supports('selector(:focus-visible)'));

  /**
   * trail(): con el teclado, recuerda en qué botón (o en qué tarea) está el foco y devuelve la función que lo pone otra vez
   * ahí, aunque mientras tanto se haya vuelto a dibujar: si no, habría que llegar otra vez desde el principio de la página.
   * No hace nada si el foco ya está en otro sitio.
   */
  function trail() {
    var a = /** @type {any} */ (document.activeElement);
    if (!a || !SEES_FOCUS || !a.matches('button:focus-visible, a:focus-visible, .task-body:focus-visible')) return function () { /* nada que recordar */ };
    var root = a.closest('.sheet, .screen, .topbar') || document.body, name = nameOf(a);
    var kind = a.matches('.task-body') ? '.task-body' : a.tagName.toLowerCase();
    var same = function () { return U.$$(kind, root).filter(function (x) { return nameOf(x) === name; }); };
    var i = same().indexOf(a);
    return function () {
      if (document.activeElement && document.activeElement !== document.body) return;
      var el = root.contains(a) ? a : same()[i];
      if (!el) return;
      if (kind === '.task-body') el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    };
  }

  /**
   * keepCaret(root, paint): repinta sin cortar a quien escribe ni a quien va con el teclado. Si el cursor estaba en un campo
   * de root, vuelve al mismo campo (por su nombre accesible) y al mismo sitio; si el foco estaba en un botón, al mismo botón.
   * El texto a medias lo guarda quien crea cada campo.
   */
  function keepCaret(root, paint) {
    var a = /** @type {any} */ (document.activeElement), back = trail();
    var name = a && root.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) ? a.getAttribute('aria-label') : null;
    var from = name ? a.selectionStart : null, to = name ? a.selectionEnd : null;
    paint();
    back();
    if (!name || root.contains(a)) return;
    var el = /** @type {any} */ (U.$$('input, textarea', root).filter(function (x) { return x.getAttribute('aria-label') === name; })[0]);
    if (!el) return;
    el.focus({ preventScroll: true });
    // En los campos de hora o de fecha no hay cursor que poner (from es null)
    if (from !== null) el.setSelectionRange(from, to);
  }

  /* ---------- Lo que está delante de todo ---------- */

  /*
   * Con un diálogo, un menú, el inicio de sesión o la bienvenida delante, lo de detrás no se ve: tampoco se puede usar con el
   * teclado (Intro volvía a pulsar el botón que lo había abierto y el tabulador recorría la app de detrás) ni lo lee un lector
   * de pantalla. Aquí está lo que hay delante, de abajo arriba.
   */
  var layers = [];
  function hideBehind() {
    var top = layers.length ? layers[layers.length - 1].el : null;
    [document.getElementById('app')].concat(layers.map(function (l) { return l.el; })).forEach(function (el) {
      // Lo que tiene el foco no puede esconderse (en el móvil, un campo de detrás con el teclado abierto)
      if (top && el !== top && !el.contains(document.activeElement)) el.setAttribute('aria-hidden', 'true');
      else el.removeAttribute('aria-hidden');
    });
  }

  /** Devuelve la función que pone otra vez el cursor en ese campo, donde estaba */
  function toField(a) {
    var sel = window.getSelection(), range = a.isContentEditable && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    return function () {
      if (!a.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
      a.focus({ preventScroll: true });
      if (range && a.contains(range.commonAncestorContainer)) { sel.removeAllRanges(); sel.addRange(range); }
    };
  }

  /**
   * cover(layer, { box, ask, under }): layer se ha puesto delante. Con box (el diálogo o el menú), el foco entra en él; con ask
   * es una pregunta y tiene que verse entera; con under, va por debajo de los diálogos (entrar y la bienvenida). Devuelve la
   * función para cuando se cierre: el foco vuelve adonde estaba.
   */
  function cover(layer, opts) {
    var o = opts || {}, me = { el: layer }, back = trail();
    if (o.under) layers.unshift(me); else layers.push(me);
    requestAnimationFrame(function () {
      if (layers.indexOf(me) < 0) return;
      var a = /** @type {any} */ (document.activeElement);
      // Con el dedo, si se está escribiendo en un campo de detrás, el foco no se toca: se cerraría el teclado. Una pregunta sí
      // lo cierra en el iPhone: su teclado tapa la mitad de la página sin encogerla y no se vería entera
      var writing = isField(a) && (a.matches('.kb-hold') || (window.matchMedia('(pointer: coarse)').matches && !(o.ask && W.Layout.viewport().keyboard)));
      if (o.box && layers[layers.length - 1] === me && !layer.contains(a) && !writing) {
        if (isField(a)) back = toField(a);
        o.box.focus({ preventScroll: true });
      }
      hideBehind();
    });
    return function () {
      layers = layers.filter(function (l) { return l !== me; });
      // El foco no se queda en algo que está desapareciendo (y los atajos vuelven a funcionar)
      if (layer.contains(document.activeElement)) /** @type {any} */ (document.activeElement).blur();
      hideBehind();
      back();
    };
  }

  // Al pasar de lo de detrás a lo de delante, lo de detrás ya puede esconderse
  document.addEventListener('focusin', function () { if (layers.length) hideBehind(); });
  /*
   * Un campo con un máximo de letras recorta él solo lo que se pega, sin decirlo: el final de un texto largo pegado en las notas de
   * una tarea se perdía sin que se notara. Aquí se avisa. (Al escribir no hace falta: se ve que no salen más letras.)
   */
  document.addEventListener('beforeinput', function (e) {
    var f = e.target, max = f && f.maxLength, add = typeof e.data === 'string' ? e.data.length : 0, sel = 0;
    if (!(max > 0) || add < 2 || !/^insert(Text|FromPaste|FromDrop)$/.test(e.inputType)) return;
    try { sel = f.selectionEnd - f.selectionStart; } catch (x) { /* un campo sin selección (de correo o de número) */ }
    if (f.value.length - sel + add > max) W.Toast.show({ text: W.t('Aquí caben {n} letras como mucho: el final de lo que has pegado se ha quedado fuera', { n: max }), icon: 'alert', duration: 6000 });
  }, true);

  /** El tabulador no sale de lo que está delante: del último pasa al primero (y al revés) */
  function keepInside(e) {
    var layer = layers.length ? layers[layers.length - 1].el : null, a = document.activeElement;
    if (!layer || e.defaultPrevented) return;
    var inside = layer.contains(a);
    // Fuera de la app también hay cosas: un aviso con «Deshacer», el visor de fotos…
    if (!inside && a && a !== document.body && !layers.some(function (l) { return l.el.contains(a); }) && !document.getElementById('app').contains(a)) return;
    var list = U.$$('a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]', layer).filter(function (x) {
      return !x.disabled && (x.tabIndex >= 0 || x.isContentEditable) && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden';
    });
    // Mientras quede alguno por delante (o, con Mayús, por detrás), lo lleva el navegador
    var side = e.shiftKey ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING;
    if (inside && list.some(function (x) { return x !== a && x.compareDocumentPosition(a) & side; })) return;
    e.preventDefault();
    if (list.length) list[e.shiftKey ? list.length - 1 : 0].focus();
  }

  /** Botón de barra: { icon, text, label, onTap, back, round } o un nodo. Con solo icono, botón redondeado. */
  function navBtn(spec) {
    if (!spec) return null;
    if (spec.nodeType) return spec;
    var iconOnly = spec.icon && !spec.text && !spec.back;
    var b = U.el('button.' + (iconOnly ? 'nav-icon' : 'nav-btn') + (spec.back ? '.back' : ''), { attrs: spec.label ? { 'aria-label': spec.label, title: spec.label } : null },
      [spec.icon ? U.icon(spec.icon) : null, spec.text ? U.el('span', { text: spec.text }) : null]);
    if (spec.onTap) b.addEventListener('click', function (e) { spec.onTap(e, b); });
    if (spec.disabled) b.disabled = true;
    return b;
  }

  /**
   * Personas, arriba a la derecha en el móvil (desde la 2.1 ya no está en la barra de abajo), con el número de chats
   * sin leer y solicitudes. Solo si la usas (o si alguien te escribe) y fuera de Personas y de los chats.
   */
  function peopleBtn() {
    var st = W.State, unread = W.Chat ? W.Chat.unreadCount() : 0, social = unread + (W.People ? W.People.pendingCount() : 0);
    if (!st || st.activeScreen === 'friends' || st.activeScreen === 'chats') return null;
    if (st.settings.peopleTab === false && !social) return null;
    var label = social ? W.t('Personas ({n} sin ver)', { n: social }) : W.t('Personas');
    return U.el('button.nav-icon.people-btn', { attrs: { type: 'button', 'aria-label': label, title: label }, on: { click: function () { W.Router.go('friends'); } } }, [
      U.icon('users'),
      U.el('span.tab-badge' + (social ? '.show' : ''), { text: social > 9 ? '9+' : social ? String(social) : '', attrs: { 'data-badge': 'social', 'aria-hidden': 'true' } })
    ]);
  }

  var UI = {
    navBtn: navBtn,

    /** Copia un texto y lo dice (said: «Copiado», «Tabla copiada»…) o dice que no se ha podido → Promise: ¿se ha copiado? */
    copyText: function (text, said, icon) {
      return U.copy(text).then(function (ok) {
        W.Toast.show(ok ? { text: said, icon: icon || 'check' } : { text: W.t('No se ha podido copiar'), icon: 'alert' });
        return ok;
      });
    },
    /**
     * El texto de un título que se escribe sobre la propia página: no es un campo y no tiene un máximo de letras. Si se pasa, se
     * recorta a la vista y se dice; si no, parecería entero hasta volver a abrirlo.
     */
    titleText: function (el, max) {
      var t = el.textContent.trim();
      if (t.length <= max) return t;
      t = t.slice(0, max).trim();
      el.textContent = t;
      if (el === document.activeElement) W.Blocks.setCaret(el, 'end');
      W.Toast.show({ text: W.t('Un título admite {n} letras como mucho', { n: max }), icon: 'alert' });
      return t;
    },
    /** afterPress(fn): fn() ya o, si se está pulsando (con el ratón o con el dedo), en cuanto se suelte y después del clic */
    afterPress: afterPress,
    /** shiftEnter(e): ¿es Mayús + Intro, de verdad? · lineBreak(): el salto de línea que pide */
    shiftEnter: shiftEnter,
    lineBreak: lineBreak,
    keepCaret: keepCaret,
    trail: trail,
    cover: cover,
    isField: isField,
    keepInside: keepInside,

    /**
     * Cabecera de pantalla: barra superior fija + título.
     * header({ title, sub, back: { label, onTap }, actions: [spec], account })
     *  - account: tu foto de perfil (tu cuenta y los ajustes), arriba a la derecha; account: false la quita
     *  - twins: la pantalla que es, para poner a su lado el título de sus hermanas (W.Router.family), con lo nuevo
     */
    header: function (o) {
      // En el ordenador, tu foto, tu nombre y las secciones están en la barra superior
      var desk = W.Layout && W.Layout.desktop;
      var lead = U.el('div.nav-lead', [o.back ? navBtn({ icon: 'back', text: o.back.label, label: W.t('Volver a {label}', { label: o.back.label }), onTap: o.back.onTap, back: true }) : null]);
      // En el móvil, la tarea que estás haciendo, con su contador (con lo nuevo)
      var doing = !desk && !o.back && W.Doing ? W.Doing.pill() : null;
      if (doing) lead.appendChild(doing);
      var trail = U.el('div.nav-trail', (o.actions || []).map(navBtn).concat(o.account === false || desk || !W.AccountMenu ? [] : [peopleBtn(), W.AccountMenu.button()]).filter(Boolean));
      var nav = U.el('header.nav', [lead, U.el('div.nav-title', { text: o.compact || o.title }), trail]);
      var family = o.twins && W.Next.on() ? W.Router.family(o.twins) : [];
      var lt = U.el('div.lt', [
        U.el('div.lt-text', [
          U.el('h1' + (family.length > 1 ? '.sr-only' : ''), { text: o.title }),
          family.length > 1 ? W.Mark.twins(family, o.twins, function (id) { W.Router.go(id); }) : null,
          o.sub ? U.el('span.lt-sub', o.sub.nodeType ? [o.sub] : { text: o.sub }) : null
        ])
      ]);
      return { nav: nav, lt: lt };
    },

    /** Monta una pantalla: barra + contenido */
    mount: function (root, head, content) {
      var inner = U.el('div.inner', [head.lt, UI.arriving()].concat(content));
      U.clear(root);
      root.appendChild(head.nav);
      root.appendChild(inner);
      return inner;
    },

    /**
     * Dispositivo recién estrenado y la nube tarda o no responde (conexión lenta, límite de uso): se dice arriba, para que no
     * parezca que se ha perdido todo. null si no falta nada por llegar (W.Sync.missing)
     */
    arriving: function () {
      if (!W.Sync || !W.Sync.missing(W.State.activeScreen === 'notes' ? 'pages' : 'app')) return null;
      var bad = /^(error|offline|unverified)$/.test(W.Sync.status);
      return U.el('div.notice.arriving', { attrs: { role: 'status' } }, [
        U.el('span.notice-ic', [U.icon('cloud')]),
        U.el('span.notice-main', [U.el('b', { text: bad ? W.t('Tus datos aún no han llegado') : W.t('Trayendo tus datos de la nube…') }),
          U.el('small', { text: (bad && W.Sync.lastError ? W.Sync.lastError.text + ' ' : '') + W.t('Aparecerán aquí solos. Lo que añadas mientras tanto se guarda y se junta con ellos.') })])
      ]);
    },

    /**
     * Sección: section({ header, title, side, red, items, footer, first })
     *  - header: encabezado pequeño en mayúsculas (ajustes)
     *  - title: encabezado en negrita (listas de tareas)
     */
    section: function (o) {
      var head = null;
      if (o.title) head = U.el('div.sec-t' + (o.red ? '.red' : ''), [U.el('span', { text: o.title }), o.side || null]);
      else if (o.header) head = U.el('div.sec-h' + (o.red ? '.red' : ''), { text: o.header });
      var items = Array.isArray(o.items) ? U.el('div.group', o.items) : o.items;
      return U.el('div.sec' + (o.first ? '.first' : '') + (o.cls ? '.' + o.cls : ''), [head, items, o.footer ? U.el('div.sec-f', { text: o.footer }) : null]);
    },

    group: function (cells) { return U.el('div.group', cells); },

    /**
     * Celda: cell({ icon, lead, title, sub, subCls, value, right, chevron, onTap, danger, accent, center, cls, attrs })
     */
    cell: function (o) {
      var tappable = !!o.onTap;
      var lead = o.lead || (o.icon ? UI.cellIcon(o.icon) : null);
      var right = o.right || null;
      if (!right && (o.value != null || (tappable && !o.center && !o.accent && o.chevron !== false))) {
        right = U.el('span.cell-value', [
          o.value != null ? (o.value.nodeType ? o.value : U.el('span', { text: String(o.value) })) : null,
          o.chevron !== false && tappable ? U.icon('chev', 'chev') : null
        ]);
      }
      var cls = (tappable ? 'button' : 'div') + '.cell' + (lead && !o.center ? '.has-icon' : '') + (o.danger ? '.danger' : '') + (o.accent ? '.accent' : '') + (o.center ? '.center' : '') + (o.cls ? '.' + o.cls : '');
      var main = o.center ? U.el('span.cell-title', { text: o.title }) : U.el('span.cell-main', [
        U.el('span.cell-title', { text: o.title }),
        o.sub ? U.el('span.cell-sub' + (o.subCls ? '.' + o.subCls : ''), { text: o.sub }) : null
      ]);
      var node = U.el(cls, { attrs: o.attrs || null }, [lead, main, right]);
      if (tappable) node.addEventListener('click', function (e) { o.onTap(e, node); });
      return node;
    },

    /** Compatibilidad: row({ icon, label, desc, value, right, onTap, danger }) */
    row: function (o) {
      return UI.cell({ icon: o.icon, title: o.label, sub: o.desc, value: o.value, right: o.right, onTap: o.onTap, danger: o.danger, chevron: o.onTap ? true : undefined });
    },

    /** Icono de fila (solo el trazo, en gris) */
    cellIcon: function (icon) {
      return U.el('span.cell-icon', [U.icon(icon)]);
    },

    /**
     * Prioridad en tres barras: 'star' (destacada) enciende una, 'purple' (importante) dos
     * y 'danger' (urgente) las tres, con un leve brillo. 'none' las deja apagadas.
     */
    prio: function (highlight) {
      var n = PRIO_LEVEL[highlight] || 0;
      return U.el('span.prio.p' + n, { attrs: { 'aria-hidden': 'true' } }, [U.el('i'), U.el('i'), U.el('i')]);
    },

    segmented: function (options, value, onChange, opts) {
      opts = opts || {};
      var wrap = U.el('div.segmented' + (opts.mini ? '.mini' : ''), { attrs: { role: 'tablist' } });
      wrap.appendChild(U.el('span.seg-thumb'));
      options.forEach(function (op) {
        var b = U.el('button' + (op.value === value ? '.active' : ''), { attrs: { role: 'tab', 'aria-selected': op.value === value ? 'true' : 'false' } }, [op.label]);
        b.addEventListener('click', function () {
          if (b.classList.contains('active')) return;
          U.$$('button', wrap).forEach(function (x) { x.classList.remove('active'); x.setAttribute('aria-selected', 'false'); });
          b.classList.add('active'); b.setAttribute('aria-selected', 'true');
          placeThumb(wrap);
          W.Audio.select();
          onChange(op.value);
        });
        wrap.appendChild(b);
      });
      // Botones iguales si todo cabe; si algún nombre no cabe (pantallas estrechas, «Como el sistema»), cada uno toma
      // el ancho de su texto
      var fit = function () {
        wrap.classList.remove('fit');
        if (U.$$('button', wrap).some(function (b) { return b.scrollWidth > b.clientWidth; })) wrap.classList.add('fit');
        placeThumb(wrap);
      };
      // El observador avisa tras maquetar y antes de pintar: la marca ya sale en su sitio (sin otra maquetación)
      var ro = window.ResizeObserver ? new ResizeObserver(fit) : null;
      if (ro) ro.observe(wrap); else { setTimeout(fit, 60); requestAnimationFrame(fit); }
      return wrap;
    },

    toggle: function (checked, onChange, label) {
      var input = U.el('input', { attrs: { type: 'checkbox', role: 'switch', 'aria-label': label || '' } });
      input.checked = !!checked;
      input.addEventListener('change', function () { W.Audio.select(); onChange(input.checked); });
      input.addEventListener('click', function (e) { e.stopPropagation(); });
      return U.el('label.switch', { on: { click: function (e) { e.stopPropagation(); } } }, [input, U.el('span.track')]);
    },

    /** Valor + botones − / + (como en los ajustes del sistema) */
    stepper: function (value, min, max, step, onChange, fmt) {
      var out = U.el('span.step-value', { text: fmt ? fmt(value) : value });
      var minus, plus;
      var sync = function () { minus.disabled = value <= min; plus.disabled = value >= max; };
      var set = function (v) {
        v = U.clamp(v, min, max);
        if (v === value) return;
        value = v; out.textContent = fmt ? fmt(v) : v; sync(); W.Audio.select(); onChange(v);
      };
      minus = U.el('button', { text: '−', attrs: { 'aria-label': W.t('Menos') }, on: { click: function () { set(value - step); } } });
      plus = U.el('button', { text: '+', attrs: { 'aria-label': W.t('Más') }, on: { click: function () { set(value + step); } } });
      sync();
      return U.el('span.cell-row', [out, U.el('span.stepper', [minus, plus])]);
    },

    /** Estado vacío: icono gris, título y texto (y una acción opcional) */
    empty: function (icon, title, text, action, small) {
      var art = icon ? U.el('span.es-art', [U.icon(icon)]) : null;
      return U.el('div.empty-state' + (small ? '.small' : ''), [
        art,
        U.el('strong', { text: title }),
        text ? U.el('span', { text: text }) : null,
        action || null
      ]);
    },

    /**
     * Mes en cuadrícula (pantalla Calendario y selector de fecha).
     * monthGrid({ y, m, selected, mark(ds) → { dots: [{ kind: 'late'|'rep'|'done' }], label } | null, onPick(ds), slide })
     */
    monthGrid: function (o) {
      var ws = W.State.settings.weekStart, td = U.today();
      var g = U.el('div.cal-grid' + (o.slide > 0 ? '.slide-l' : o.slide < 0 ? '.slide-r' : ''), { attrs: { role: 'group', 'aria-label': U.fmtMonth(o.y, o.m) } });
      for (var i = 0; i < 7; i++) g.appendChild(U.el('span.cal-wd', { text: U.WEEKDAYS_LETTER[(i + ws) % 7], attrs: { 'aria-hidden': 'true' } }));
      var first = new Date(o.y, o.m, 1), lead = (first.getDay() - ws + 7) % 7;
      var days = new Date(o.y, o.m + 1, 0).getDate();
      for (var b = 0; b < lead; b++) g.appendChild(U.el('span.cal-blank'));
      for (var d = 1; d <= days; d++) {
        (function (day) {
          var ds = U.ymd(new Date(o.y, o.m, day));
          var mk = o.mark ? o.mark(ds) : null;
          var cell = U.el('button.cal-day' + (ds === td ? '.today' : '') + (ds === o.selected ? '.selected' : '') + (ds < td ? '.past' : ''), {
            attrs: { 'aria-label': U.fmtLong(ds) + (mk && mk.label ? ', ' + mk.label : ''), 'aria-pressed': ds === o.selected ? 'true' : 'false' }
          }, [U.el('span.cal-num', { text: day }), U.el('span.cal-dots', (mk && mk.dots ? mk.dots : []).slice(0, 3).map(function (d) {
            return U.el('i' + (d.kind ? '.' + d.kind : ''));
          }))]);
          cell.addEventListener('click', function () { o.onPick(ds); });
          g.appendChild(cell);
        })(d);
      }
      return g;
    },

    /** Selector de fecha en línea (calendario con flechas de mes) */
    datePicker: function (value, onChange) {
      var base = value ? U.parse(value) : new Date();
      var view = { y: base.getFullYear(), m: base.getMonth() }, slide = 0;
      var wrap = U.el('div.cal.cal-inline');
      var draw = function () {
        U.clear(wrap);
        wrap.appendChild(U.el('div.cal-head', [
          U.el('strong', { text: U.fmtMonth(view.y, view.m) }),
          U.el('div.cal-arrows', [
            navBtn({ icon: 'left', label: W.t('Mes anterior'), onTap: function () { shift(-1); } }),
            navBtn({ icon: 'right', label: W.t('Mes siguiente'), onTap: function () { shift(1); } })
          ])
        ]));
        wrap.appendChild(UI.monthGrid({ y: view.y, m: view.m, selected: value, slide: slide, onPick: function (ds) { value = ds; W.Audio.select(); onChange(ds); slide = 0; draw(); } }));
        slide = 0;
      };
      var shift = function (delta) { var d = new Date(view.y, view.m + delta, 1); view = { y: d.getFullYear(), m: d.getMonth() }; slide = delta; draw(); };
      wrap.setValue = function (v) { value = v; if (v) { var p = U.parse(v); view = { y: p.getFullYear(), m: p.getMonth() }; } draw(); };
      draw();
      return wrap;
    }
  };

  W.UI = UI;
})(window.Whider);
