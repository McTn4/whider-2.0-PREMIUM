/**
 * Qué le llega a la página en el iPhone: los toques, las teclas que no son letras, las medidas de lo que se ve cuando sale o
 * se va el teclado, y los errores. Un toque tiene que ser un clic; si no lo es, aquí se ve por qué: el dedo no se levanta,
 * dura tanto que Safari lo toma por una pulsación larga (le pasa al simulador cuando el Mac va muy cargado), la página está
 * parada… Se añade a la web de la prueba y apunta en un archivo:
 *   node tests/mac/_toques.js <puerto> <archivo>
 * En <archivo>.viva deja cuándo ha contestado la página por última vez
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chatSinNube } = require('../e2e/_chat');

const PUERTO = 8653;

/**
 * Va dentro de la página. Con ?sin=sonido o ?sin=historial se le quita a la app lo que hace en el primer toque; con ?como=chat
 * se le pone un campo al final de la pantalla y un botón que lleva a él, como al responder en un chat (que necesita una cuenta);
 * con ?como=mensajes, un chat con sus mensajes; con ?como=campos, una página del Cuaderno con los campos de letra más pequeña; con
 * ?como=cambios, unas tareas y, en cada toque, un cambio que llega de otro dispositivo y un aviso; con ?como=quieta, los clics se
 * cuentan y no hacen nada, para poder tocar lo mismo muchas veces; con ?con=sonido, la página prepara el sonido al poner el dedo; con
 * ?sin=previa, sus enlaces y sus fotos no tienen la vista previa que Safari enseña al mantenerlos pulsados (con ?sin=arrastre
 * tampoco se pueden arrastrar; con ?sin=seleccion, ni elegir su texto; y con ?sin=todo, ninguna de las tres cosas); con
 * ?con=largo, el clic de una pulsación larga en un enlace lo hace la página; con ?con=foto, el perfil de la app tiene una foto; con
 * ?con=directo, en sus enlaces y botones Safari no espera un segundo toque, el de ampliar; y con ?como=vuelta, para entrar
 * muchas veces seguidas: nada más entrar cierra la sesión, cada línea dice de qué página es y se apunta lo que tarda la red
 * (con ?sin=trabajador, la app no pone su service worker)
 */
function apunta(puerto, conversa) {
  // (desde el icono no se abre con «?…»: lo que se quiera probar va en la configuración, en TOQUES)
  const con = new URLSearchParams(location.search + '&' + /** @type {any} */ (window.TOQUES || '')),
    sin = con.get('sin'),
    como = con.get('como'),
    mensajes = como === 'mensajes';
  // (sin la bienvenida, que si es lo primero que se abre en Safari taparía el chat o la página)
  if (
    (mensajes || como === 'campos' || como === 'cambios' || como === 'quieta') &&
    !/"onboarded":true/.test(localStorage.getItem('whider.meta.v1') || '')
  )
    localStorage.setItem(
      'whider.meta.v1',
      JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } })
    );
  if (con.get('con') === 'foto')
    localStorage.setItem(
      'whider.profile.v1',
      JSON.stringify({
        name: 'Ana',
        avatar: 'photo',
        photo:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAIAAABvFaqvAAAAH0lEQVR42mOoWHCHKohh1KBRg0YNGjVo1KBRgwbeIACjX2U9BCDfEgAAAABJRU5ErkJggg=='
      })
    );
  if (sin === 'sonido') window.AudioContext = window.webkitAudioContext = undefined;
  if (sin === 'historial') History.prototype.pushState = () => {};
  if (sin === 'trabajador') ServiceWorkerContainer.prototype.register = () => Promise.reject(new Error('sin él'));
  const estilos = {
    previa: '',
    arrastre: '-webkit-user-drag: none',
    seleccion: '-webkit-user-select: none; user-select: none',
    todo: '-webkit-user-select: none; user-select: none; -webkit-user-drag: none'
  };
  if (sin && sin in estilos)
    document.head.insertAdjacentHTML(
      'beforeend',
      `<style>a, img, button { -webkit-touch-callout: none; ${estilos[sin]} }</style>`
    );
  if (con.get('con') === 'directo')
    document.head.insertAdjacentHTML('beforeend', '<style>a, button { touch-action: manipulation; }</style>');
  if (con.get('con') === 'largo') {
    let t = 0,
      x = 0,
      y = 0;
    addEventListener(
      'touchstart',
      (e) => {
        t = e.touches.length === 1 ? e.timeStamp : 0;
        x = e.touches[0].clientX;
        y = e.touches[0].clientY;
      },
      { passive: true }
    );
    addEventListener(
      'touchend',
      (e) => {
        const a = t && e.timeStamp - t > 420 && e.target.closest('a'),
          d = e.changedTouches[0];
        if (!a || Math.abs(d.clientX - x) > 10 || Math.abs(d.clientY - y) > 10) return;
        e.preventDefault();
        a.click();
      },
      { passive: false }
    );
  }
  // Cuándo se prepara el sonido, lo que se para la página al hacerlo y si queda en marcha (fuera de un gesto, Safari no lo deja)
  const Sonido = window.AudioContext;
  if (Sonido)
    window.AudioContext = class extends Sonido {
      constructor(...a) {
        const x = performance.now();
        super(...a);
        setTimeout(() =>
          di('sonido preparado, la página se para ' + Math.round(performance.now() - x) + ' ms · ' + this.state)
        );
        this.addEventListener('statechange', () => di('sonido ' + this.state));
      }
    };
  if (con.get('con') === 'sonido')
    addEventListener(
      'pointerdown',
      () => {
        const c = new AudioContext();
        c.createGain().connect(c.destination);
        c.resume().catch(() => {});
      },
      { capture: true, passive: true, once: true }
    );
  // La hora (minutos y segundos), que la prueba de Xcode pone también a sus toques
  const T = (window.__toques = { clics: 0, baja: 0, dura: null }),
    hora = (ms) => new Date(ms).toISOString().slice(14, 23),
    ahora = () => hora(Date.now());
  let lineas = [],
    fuera = [],
    espera = 0,
    cargando = true;
  // Con ?como=vuelta puede haber otra pestaña de WHIDER detrás: de qué página es cada línea. Y si la red se para, lo que no ha
  // salido de una lo manda la siguiente que se abra
  const vuelta = como === 'vuelta',
    yo = vuelta ? '[' + Math.random().toString(36).slice(2, 5) + '] ' : '',
    guarda = () => vuelta && localStorage.setItem('toques.' + yo, fuera.concat(lineas).join('\n'));
  if (vuelta)
    for (const k of Object.keys(localStorage).filter((x) => x.startsWith('toques.'))) {
      lineas.push(...localStorage.getItem(k).split('\n').filter(Boolean));
      localStorage.removeItem(k);
    }
  const envia = (body, signal) =>
    fetch('http://localhost:' + puerto, { method: 'POST', mode: 'no-cors', body, keepalive: true, signal });
  // Con el Mac muy cargado, un envío puede no llegar: lo que llevaba va con el siguiente
  const manda = (ms) => {
    if (espera) return;
    espera = setTimeout(() => {
      const corta = new AbortController(),
        reloj = setTimeout(() => corta.abort(), 3000);
      fuera = lineas;
      lineas = [];
      envia(fuera.join('\n') + '\n', corta.signal)
        .catch(() => (lineas = fuera.concat(lineas)))
        .then(() => {
          clearTimeout(reloj);
          espera = 0;
          fuera = [];
          guarda();
          if (lineas.length) manda(200);
        });
    }, ms);
  };
  const di = (x) => {
    lineas.push(ahora() + ' ' + yo + x);
    guarda();
    manda(200);
  };
  di(
    '--- ' +
      (navigator.standalone ? 'icono ' : 'Safari ') +
      location.pathname +
      location.search +
      ' · empieza a cargar a las ' +
      hora(performance.timeOrigin)
  );
  const cual = (n) => {
    const b = n && n.closest && (n.closest('button, a, input, textarea, [contenteditable]') || n);
    return b ? ' ' + (b.getAttribute('aria-label') || b.textContent || b.tagName).trim().slice(0, 24) : '';
  };
  const oye = (tipos, fn) => {
    for (const t of tipos.split(' ')) addEventListener(t, (e) => fn(e, t), { capture: true, passive: true });
  };
  oye('pointerdown pointerup pointercancel', (e, t) => {
    if (t === 'pointerdown') Object.assign(T, { baja: performance.now(), dura: null });
    else T.dura = Math.round(performance.now() - T.baja);
  });
  oye('touchstart touchend touchcancel click contextmenu popstate pagehide focusin focusout', (e, t) => {
    if (t === 'click') T.clics++;
    // Con letra de menos de 16 puntos, Safari amplía la página al poner el cursor (y lo que se ve encoge: «ampliada»)
    const letra = t === 'focusin' ? parseFloat(getComputedStyle(e.target).fontSize) : 16;
    di(t + cual(e.target) + (letra < 16 ? ' · letra de ' + letra : ''));
    // La página se va: lo que queda por mandar, ahora. Sin esta línea, lo siguiente que se cargue es que se ha caído
    if (t === 'pagehide') envia(lineas.splice(0).join('\n') + '\n').catch(() => {});
  });
  // Cuando Safari da un toque por bueno, antes del clic pasa por encima un ratón que no existe. Con esto y sin clic, es que luego se
  // ha echado atrás. Aquí no se manda nada: Safari esperaría a ese temporizador para hacer el clic
  oye('mousemove mousedown', (e, t) => lineas.push(ahora() + ' ' + t + cual(e.target)));
  // Los clics no hacen nada en la página, pero a la ventana le llegan: a ella atienden el sonido y lo que espera al dedo
  if (como === 'quieta') {
    document.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true
    );
    // Una pulsación larga puede acabar eligiendo el texto de lo que se toca
    document.addEventListener('selectionchange', () => {
      const s = String(getSelection()).trim();
      if (s) di('elegido el texto «' + s.slice(0, 24) + '»');
    });
  }
  /**
   * Un toque que no acaba en clic: qué hay ahora debajo del dedo y qué ha cambiado en la página desde que se puso. Safari no
   * hace el clic si lo que se toca ya no está al levantarlo, o si al tocar aparece algo nuevo
   */
  const nombre = (n) =>
      !n || !n.tagName ? '(nada)' : n.id ? '#' + n.id : [n.tagName.toLowerCase(), ...n.classList].slice(0, 2).join('.'),
    vigila = {
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'inert'],
      childList: true,
      subtree: true
    };
  let cambios = [];
  const mira = new MutationObserver((l) => {
    for (const m of l) cambios.push((m.attributeName ? m.attributeName + ' de ' : '') + nombre(m.target));
  });
  oye('touchstart', ({ target }) => {
    const clics = T.clics;
    cambios = [];
    mira.observe(document, vigila);
    // Se escucha en lo que se ha tocado: si se quita de la página mientras tanto, a la ventana no le llega
    const alza = (e) => {
      for (const t of ['touchend', 'touchcancel']) target.removeEventListener(t, alza);
      const { clientX: x, clientY: y } = e.changedTouches[0];
      setTimeout(() => {
        mira.disconnect();
        if (T.clics > clics) return;
        const van = [...new Set(cambios)];
        di(
          `toque sin clic en${cual(target) || ' (nada)'} · ${T.dura} ms · debajo del dedo: ${nombre(document.elementFromPoint(x, y))}` +
            ` · ${target.isConnected ? 'sigue' : 'ya no está'} · ${van.length ? 'cambia ' + van.slice(0, 8).join(', ') : 'no cambia nada'}`
        );
      }, 900);
    };
    for (const t of ['touchend', 'touchcancel']) target.addEventListener(t, alza, { passive: true });
  });
  oye('keydown keyup', (e, t) => {
    if (e.key.length > 1 && (t === 'keydown' || e.key === 'Shift'))
      di(
        (t === 'keyup' ? 'suelta ' : 'tecla ') +
          (e.shiftKey ? 'Mayús+' : '') +
          e.key +
          (e.code && e.code !== e.key ? ' de ' + e.code : '') +
          (e.isComposing ? ' (a medias)' : '')
      );
  });
  oye('beforeinput', (e) => {
    if (e.inputType !== 'insertText') di('pide ' + e.inputType);
  });
  document.addEventListener('visibilitychange', () => di('visible: ' + document.visibilityState));
  // Si Safari enseña algo suyo encima, la ventana de la página se queda sin el foco
  addEventListener('blur', () => di('la ventana pierde el foco'));
  addEventListener('error', (e) =>
    di(
      'ERROR ' +
        e.message +
        ' ' +
        String((e.error && e.error.stack) || '')
          .replace(/\n/g, ' < ')
          .slice(0, 300)
    )
  );
  /**
   * Lo que se ve de la página: alto de la ventana y de la parte sin teclado, cuánto se ha desplazado, y dónde quedan la barra
   * del Cuaderno, su menú y la barra de abajo (desde lo primero que se ve). Con «sin avisar», lo que ha cambiado sin que Safari
   * lo cuente a la página
   */
  const v = window.visualViewport;
  let vista = '';
  const mide = (por) => {
    const donde = (css) => {
      const n = document.querySelector(css),
        r = n && n.getBoundingClientRect();
      return r && r.height ? Math.round(r.top) + '-' + Math.round(r.bottom) : 'no';
    };
    const alto = document.documentElement.clientHeight,
      ancho = document.documentElement.clientWidth,
      // Al girar el iPhone hay un instante con otra escala y la página entera a la vista: ampliada es cuando se ve menos
      cabe = v.width < ancho - 1 ? 'ampliada' : 'escala',
      x =
        (alto - v.height > 120 ? 'teclado sí' : 'teclado no') +
        ` · ventana ${innerHeight} (${alto}) · se ve ${Math.round(v.height)} desde ${Math.round(v.offsetTop)}` +
        ` · página ${Math.round(scrollY)} · barra ${donde('.kb-bar.show')} · menú ${donde('.bk-menu')}` +
        ` · abajo ${donde('.dock')}` +
        (v.scale > 1.01 ? ` · ${cabe} ${v.scale.toFixed(2)} (${Math.round(v.width)} de ${ancho})` : '');
    if (x !== vista) di('vista ' + por + ' · ' + (vista = x));
  };
  v.addEventListener('resize', () => mide('resize'));
  v.addEventListener('scroll', () => mide('scroll'));
  const chat = () => {
    const pon = (cual, css) => {
      const n = document.getElementById('app').appendChild(document.createElement(cual));
      n.style.cssText =
        'position:absolute;z-index:99;left:16px;height:44px;padding:0 16px;background:#fff;color:#000;' + css;
      return n;
    };
    const campo = pon('textarea', 'right:16px;bottom:40px'),
      b = pon('button', 'top:120px');
    campo.setAttribute('aria-label', 'Mensaje');
    b.textContent = 'Responder';
    b.onclick = () => /** @type {any} */ (window).Whider.U.focusLater(campo, 30);
  };
  const campos = () => {
    const { Pages: P, Router, Notes } = /** @type {any} */ (window).Whider,
      libros = P.create({ title: 'Libros', kind: 'db' }),
      pagina = P.create({
        title: 'Campos',
        blocks: [
          P.block('table', '', { rows: [['Celda', 'Otra']] }),
          P.block('code', 'Código'),
          P.block('db', '', { ref: libros.id })
        ]
      });
    Router.go('notes');
    Notes.openPage(pagina.id);
  };
  /** Con el dedo puesto llega de otro dispositivo otro nombre para una tarea (la pantalla se vuelve a pintar) y sale un aviso */
  const cambia = () => {
    const { State, Toast, U } = /** @type {any} */ (window).Whider,
      otra = ['Regar', 'Leer', 'Correr', 'Llamar', 'Otra']
        .map((text) => State.addTask({ text, date: U.today() }))
        .pop();
    let n = 0;
    oye('touchstart', () =>
      setTimeout(() => {
        State.updateTask(otra.id, { text: 'Otra ' + ++n });
        Toast.show('Aviso ' + n);
      }, 30)
    );
    State.subscribe(() => di('hechas: ' + State.tasks.filter((t) => t.done).length + ' · en ' + State.activeScreen));
  };
  /**
   * Al volver de entrar, Firebase no contesta. Espera a dos cosas: a guardar en la base de datos del navegador y a lo que le
   * llega de Google (apis.google.com). Cuál de las dos no va
   */
  const sondea = () => {
    const t = performance.now(),
      { gapi } = /** @type {any} */ (window),
      cuenta = (x) => di('sonda: ' + x + ', en ' + Math.round(performance.now() - t) + ' ms'),
      deGoogle = performance.getEntriesByType('resource').filter((e) => /apis\.google/.test(e.name));
    di(
      `sonda: lo de Google ${gapi ? (gapi.iframes ? 'está' : 'a medias') : 'no ha llegado'} (${deGoogle.length} archivos)` +
        ` · ${document.querySelectorAll('iframe').length} marcos`
    );
    const q = indexedDB.open('firebaseLocalStorageDb');
    q.onerror = () => cuenta('la base de datos no se abre');
    q.onblocked = () => cuenta('la base de datos está ocupada');
    q.onsuccess = () => {
      cuenta('la base de datos se abre');
      for (const modo of /** @type {IDBTransactionMode[]} */ (['readonly', 'readwrite'])) {
        const tx = q.result.transaction('firebaseLocalStorage', modo);
        tx.oncomplete = () => cuenta(modo === 'readonly' ? 'se lee' : 'se escribe');
        tx.onabort = tx.onerror = () => cuenta('no se puede: ' + tx.error);
        if (modo === 'readonly') tx.objectStore('firebaseLocalStorage').count();
        else tx.objectStore('firebaseLocalStorage').delete('sonda');
      }
    };
  };
  // La página, parada: nada de lo que se toque llega hasta que sigue (si no se ve, es normal)
  let antes = performance.now(),
    acceso = '',
    aviso = '',
    sale = false,
    sondas = null;
  setInterval(() => {
    const x = performance.now();
    if (x - antes > 600 && !document.hidden) di('parada ' + Math.round(x - antes) + ' ms');
    antes = x;
    // Hasta entonces la pantalla de carga tapa la app: una persona no ve qué tocar, pero Xcode sí
    const carga = document.getElementById('splash');
    if (cargando && document.readyState !== 'loading' && (!carga || carga.classList.contains('hide'))) {
      cargando = false;
      di('se va la pantalla de carga');
      if (como === 'chat') chat();
      if (como === 'campos') campos();
      if (como === 'cambios') cambia();
      if (mensajes)
        conversa([
          { by: 'otra', text: '¿Compras tú el pan?' },
          { by: 'yo', text: 'Voy ahora' }
        ]);
    }
    if (document.body) mide('sin avisar');
    // Al entrar con la cuenta, a qué espera el botón
    const { Auth } = /** @type {any} */ (window).Whider || {};
    if (!Auth || !Auth.configured()) return;
    const vuelve = Auth.redirecting(),
      y =
        (Auth.loaded() ? 'con' : 'sin') +
        ' Firebase' +
        (Auth.user ? ', dentro' : '') +
        (vuelve ? ', volviendo de ' + vuelve : '');
    if (y !== acceso) di('acceso: ' + (acceso = y));
    if (vuelve && !sondas) for (const ms of (sondas = [4000, 20000])) setTimeout(() => Auth.user || sondea(), ms);
    if (!vuelta) return;
    const dice = (document.querySelector('.auth-error.show') || {}).textContent || '';
    if (dice !== aviso) di('aviso: ' + (aviso = dice));
    if (!Auth.user || sale) return;
    sale = true;
    // (da tiempo a que se ponga el service worker, que en el iPhone espera a que se entre)
    setTimeout(() => {
      di('cierra la sesión');
      Auth.logout()
        .catch(() => {})
        .then(() => (sale = false));
    }, 6000);
  }, 100);
  // Que sigue viva, cada segundo: si Xcode no ve nada en ella, así se sabe si es que se ha parado
  setInterval(() => envia('').catch(() => {}), 1000);
  if (!vuelta) return;
  const { serviceWorker } = navigator;
  if (serviceWorker) {
    const { controller } = serviceWorker;
    di('service worker: ' + (controller ? 'ya manda (' + controller.state + ')' : 'no manda'));
    serviceWorker.addEventListener('controllerchange', () => di('service worker: ahora manda'));
  }
  // Lo que tarda la red por tres caminos: lo que se manda al cerrar, un archivo de la web (lo sirve el service worker) y otra web
  const red = (que, pide) => {
    const t = performance.now(),
      reloj = setTimeout(() => di('red ' + que + ': lleva 5 segundos sin contestar'), 5000);
    pide()
      .then(
        () => 'contesta',
        (e) => 'falla (' + e.name + ')'
      )
      .then((x) => {
        const ms = Math.round(performance.now() - t);
        clearTimeout(reloj);
        if (ms > 1500) di('red ' + que + ': ' + x + ' en ' + ms + ' ms');
      });
  };
  let n = 0;
  setInterval(() => {
    n++;
    red('directa', () => envia(''));
    red('de la web', () => fetch('./icons/icon.svg?' + n));
    red('de fuera', () => fetch('http://localhost:' + puerto, { mode: 'no-cors' }));
  }, 2000);
}

/** Va al final del service worker, en test0Vuelta: cuándo arranca y qué le piden */
function trabaja(puerto) {
  const di = (x) =>
    fetch('http://localhost:' + puerto, {
      method: 'POST',
      mode: 'no-cors',
      body: new Date().toISOString().slice(14, 23) + ' service worker: ' + x + '\n'
    }).catch(() => {});
  di('arranca');
  addEventListener('install', () => di('se instala'));
  addEventListener('activate', () => di('se activa'));
  addEventListener('fetch', (e) => {
    const { port, pathname, search } = new URL(/** @type {any} */ (e).request.url);
    if (port !== String(puerto)) di('le piden ' + (pathname + search).slice(0, 44));
  });
}

/** La página de control del teclado. Dos botones ponen el cursor en un campo: uno durante el toque y otro justo después */
const teclado =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Teclado</title>' +
  '<style>body{margin:0}main{position:fixed;inset:0;padding:8px}button{margin:4px}input{font-size:16px}</style><main>' +
  '<p><button onclick="c.focus()">En el toque</button><p><button onclick="setTimeout(()=>c.focus(),60)">Después</button>' +
  '<p><button onclick="c.blur()">Quitar</button><p><input id="c" aria-label="Campo"></main>';

/**
 * Un experimento (test0Cambios): ¿se pierde un toque si la página cambia mientras el dedo está puesto? Con cada botón cambia algo
 * distinto, a los 30 ms de poner el dedo o nada más levantarlo: él mismo, los demás botones, unos textos o lo que queda tapado
 */
const cambios =
  '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Cambios</title>' +
  '<style>body{margin:0;font:17px system-ui}#casos button{display:block;width:90%;height:40px;margin:5px 5%;font-size:17px}' +
  '#otros button,#detras button{width:20%;height:30px}.caja{position:relative;height:70px}.tapa{position:absolute;inset:0;background:#ccc}</style>' +
  '<div id="casos"></div><div id="otros"></div><div id="textos"></div>' +
  '<div class="caja"><div id="detras"></div><div class="tapa">Encima</div></div><script>(' +
  function (puerto) {
    const di = (x) =>
        fetch('http://localhost:' + puerto, { method: 'POST', mode: 'no-cors', body: x + '\n' }).catch(() => {}),
      por = (id) => document.getElementById(id),
      llena = (id, cual) => () =>
        por(id).replaceChildren(
          ...[1, 2, 3].map((i) => {
            const n = document.createElement(cual);
            n.textContent = cual + ' ' + i;
            if (cual === 'button') n.onclick = () => {};
            return n;
          })
        );
    const elMismo = (b) => b.isConnected && b.replaceWith(b.cloneNode(true)),
      casos = {
        Nada: [() => {}, 30],
        'El mismo': [elMismo, 30],
        'El mismo al soltar': [elMismo, 0],
        'Los demás': [llena('otros', 'button'), 30],
        'Los demás al soltar': [llena('otros', 'button'), 0],
        'Los textos': [llena('textos', 'p'), 30],
        'Lo tapado': [llena('detras', 'button'), 30],
        // Lo mismo con una clase: lo que ya estaba pasa a verse
        'Se enseña': [() => (por('otros').hidden = !por('otros').hidden), 30]
      };
    for (const k of Object.keys(casos)) {
      const b = por('casos').appendChild(document.createElement('button'));
      b.textContent = k;
      b.dataset.caso = k;
    }
    for (const f of [llena('otros', 'button'), llena('textos', 'p'), llena('detras', 'button')]) f();
    // La cuenta entera cada vez: si un envío no llega, va en el siguiente
    const cuenta = {};
    let baja = 0,
      alza = 0,
      espera;
    const suma = (caso, que) => {
      const c = (cuenta[caso] = cuenta[caso] || { toques: 0, clics: 0, dedo: 0, clic: 0 });
      c[que]++;
      c.dedo = Math.round(alza - baja);
      c.clic = Math.round(performance.now() - alza);
      clearTimeout(espera);
      espera = setTimeout(() => di('cambios ' + JSON.stringify(cuenta)), 300);
    };
    addEventListener(
      'touchstart',
      (e) => {
        const b = /** @type {HTMLElement} */ (e.target),
          [cambia, cuando] = casos[b.dataset.caso] || [];
        if (!cambia) return;
        baja = performance.now();
        if (cuando) setTimeout(() => cambia(b), cuando);
        const arriba = () => {
          alza = performance.now();
          suma(b.dataset.caso, 'toques');
          if (!cuando) setTimeout(() => cambia(b), 0);
        };
        b.addEventListener('touchend', arriba, { once: true });
      },
      { capture: true, passive: true }
    );
    addEventListener(
      'click',
      (e) => {
        const { caso } = /** @type {HTMLElement} */ (e.target).dataset;
        if (caso) suma(caso, 'clics');
      },
      true
    );
  } +
  ')(' +
  PUERTO +
  ')</script>';

/** La página de control de los toques: un botón, un enlace y un botón con una foto, y nada que cambie. Con el registro de la app */
const quieta =
  '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Quieta</title>' +
  '<style>body{margin:0;font:17px system-ui}a,button{position:absolute;left:20px;width:160px;height:44px}</style><body>' +
  '<button style="top:80px">Un botón</button><a style="top:160px" href="#a">Un enlace</a>' +
  '<button style="top:240px;padding:0" aria-label="Una foto"><img alt="" draggable="false" style="width:100%;height:100%" src="data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAIAAABvFaqvAAAAH0lEQVR42mOoWHCHKohh1KBRg0YNGjVo1KBRgwbeIACjX2U9BCDfEgAAAABJRU5ErkJggg=="></button>';

/**
 * La página de control de los archivos, abierta desde su icono: una descarga como las de cualquier web, otra página de la misma
 * web, y el menú de compartir y el de imprimir. Con qué se vuelve de cada una lo mira la prueba (test6Archivos)
 */
const archivos =
  '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Ficheros</title>' +
  '<link rel="manifest" href="/ficheros.json">' +
  '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Ficheros">' +
  '<style>button{display:block;margin:10px;padding:12px;font-size:18px}</style><body><script>(' +
  function (puerto) {
    const di = (x) =>
        fetch('http://localhost:' + puerto, { method: 'POST', mode: 'no-cors', body: x + '\n' }).catch(() => {}),
      nav = /** @type {any} */ (navigator),
      hecho = (que, p) =>
        p.then(
          () => di(que + ': hecho'),
          (e) => di(que + ': ' + e.name + ' ' + e.message)
        );
    const baja = (nombre, tipo, vale) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['{"hola":1}'], { type: tipo }));
      a.download = nombre;
      document.body.appendChild(a).click();
      if (vale) setTimeout(() => URL.revokeObjectURL(a.href), vale);
    };
    const casos = {
      Bajar: () => baja('prueba.json', 'application/json'),
      // La dirección del archivo deja de valer antes de que dé tiempo a responder a la pregunta de Safari
      'Bajar y soltar': () => baja('suelta.json', 'application/json', 800),
      'Bajar un PDF': () => baja('prueba.pdf', 'application/pdf'),
      'Otra página': () => window.open('/teclado.html', '_blank', 'noopener'),
      Mandar: () =>
        hecho(
          'compartir',
          nav.share({ files: [new File(['{"hola":1}'], 'prueba.json', { type: 'application/json' })] })
        ),
      'En papel': () => window.print(),
      // En el iPhone nadie abre estas direcciones: son de las apps de Android y de ordenador
      'Otra app': () => (location.href = 'whider://i?c=x')
    };
    for (const k of Object.keys(casos)) {
      const b = document.body.appendChild(document.createElement('button'));
      b.textContent = k;
      b.onclick = casos[k];
    }
    if (!nav.standalone) return;
    const tipos = {
      json: 'application/json',
      csv: 'text/csv',
      ics: 'text/calendar',
      md: 'text/markdown',
      pdf: 'application/pdf',
      zip: 'application/zip'
    };
    di(
      'se deja compartir: ' +
        Object.keys(tipos)
          .map((k) => k + ' ' + nav.canShare({ files: [new File(['x'], 'x.' + k, { type: tipos[k] })] }))
          .join(', ')
    );
    addEventListener('pagehide', () => di('la página se va'));
    document.addEventListener('visibilitychange', () => di('visible: ' + document.visibilityState));
  } +
  ')(' +
  PUERTO +
  ')</script>';

/** La hora de una línea del registro, en segundos (minutos y segundos: cada hora vuelve a empezar) */
const cuando = (l) => Number(l.slice(0, 2)) * 60 + parseFloat(l.slice(3));

module.exports = {
  puerto: PUERTO,
  teclado,
  archivos,
  cambios,
  quieta,
  codigo: '\n(' + apunta + ')(' + PUERTO + ', ' + chatSinNube + ');\n',
  trabajador: '\n(' + trabaja + ')(' + PUERTO + ');\n',
  /**
   * Empieza a apuntar en ese archivo, en otro proceso (el de la prueba se queda esperando a Xcode). El archivo está desde el
   * principio: lo que Xcode apunta antes de que la página mande algo también cuenta
   */
  escucha: (archivo) => {
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    fs.appendFileSync(archivo, '');
    return spawn(process.execPath, [__filename, String(PUERTO), archivo], { stdio: 'ignore' });
  },
  lee: (archivo) => (fs.existsSync(archivo) ? fs.readFileSync(archivo, 'utf8') : ''),
  /**
   * ¿Ha salido un menú y ha seguido ahí, con el cursor dentro, mientras Xcode lo buscaba? A veces el simulador no le cuenta a
   * Xcode lo último que ha cambiado en la página. Si el menú se cierra solo, o no llega a salir, es cosa de WHIDER
   */
  menuSinVer: (registro) => {
    const lineas = registro.split('\n'),
      sale = lineas.map((l) => / focusin Opciones$/.test(l)).lastIndexOf(true),
      cierra = lineas.find((l, n) => n > sale && / focusout Opciones$/.test(l));
    return sale >= 0 && (!cierra || (cuando(cierra) - cuando(lineas[sale]) + 3600) % 3600 > 10);
  },
  /**
   * Las líneas por su hora. Las de la página llegan después que las de Xcode (las manda juntas y, si está ocupada, tarde), y así
   * las de cada toque quedan detrás de su «TOCA»
   */
  porHoras: (registro) => {
    let hora = 0,
      antes = 0;
    return registro
      .split('\n')
      .filter(Boolean)
      .map((l, i) => {
        // (las de las páginas de control no llevan hora: se quedan donde están)
        const t = /^\d\d:\d\d/.test(l) ? cuando(l) : antes;
        // De una línea a otra pueden ir unos segundos atrás; media hora, es que ha empezado otra
        if (t < antes - 1800) hora += 3600;
        if (t > antes + 1800 && hora) return { l, i, t: t + hora - 3600 };
        antes = t;
        return { l, i, t: t + hora };
      })
      .sort((a, b) => a.t - b.t || a.i - b.i)
      .map((x) => x.l);
  },
  /**
   * Los toques que no han acabado en clic. Con el Mac muy cargado, el simulador deja el dedo puesto tanto rato que Safari lo toma
   * por una pulsación larga: esos no cuentan
   */
  sinClic: (registro) =>
    registro
      .split('\n')
      .filter((l) => / toque sin clic /.test(l) && Number((l.match(/ (\d+) ms · debajo/) || [])[1]) < 500),
  /**
   * Los toques de un experimento, cada uno tras su línea «caso …»: cuántos hay de cada caso, qué ha sido de ellos, cuánto ha estado
   * puesto el dedo y, si con alguno se prepara el sonido, cuánto se para la página y si suena; y aparte, enteros, los que no han
   * acabado en un clic. Lo que va tras «caso -» no es de ninguno
   */
  porCasos: (registro) => {
    const casos = new Map(),
      sueltos = [];
    let uno = null;
    for (const l of module.exports.porHoras(registro)) {
      const c = l.match(/ caso (.*)$/);
      if (c && c[1] === '-') uno = null;
      else if (c) {
        const otro = [];
        if (uno) uno.sigue = otro;
        uno = /** @type {string[] & { sigue?: string[] }} */ (otro);
        casos.set(c[1], (casos.get(c[1]) || []).concat([uno]));
      }
      if (uno) uno.push(l);
    }
    const hay = (t, que) => t.some((l) => que.test(l)),
      pasan = (t, desde, hasta) => {
        const a = t.find((l) => desde.test(l)),
          b = t.find((l) => hasta.test(l));
        return a && b ? Math.round((cuando(b) - cuando(a)) * 1000) : NaN;
      };
    const cuenta = [...casos].map(([caso, todos]) => {
      const sin = todos.filter((t) => !hay(t, / click/)),
        anulados = todos.filter((t) => hay(t, / touchcancel/) && hay(t, / click/)).length,
        n = (que) => sin.filter((t) => hay(t, que)).length,
        ms = todos.map((t) => pasan(t, / touchstart/, / touch(end|cancel)/)).filter((x) => x >= 0),
        tras = todos.map((t) => pasan(t, / touchend/, / click/)).filter((x) => x >= 0),
        sonido = todos.filter((t) => hay(t, / sonido preparado/)),
        para = sonido.map((t) => Number(t.find((l) => / sonido preparado/.test(l)).match(/ (\d+) ms/)[1]));
      // De un primer toque perdido interesa también qué pasa hasta el segundo, que es de la misma página
      for (const t of sin) sueltos.push(...t, ...(/ el primero$/.test(t[0]) ? t.sigue || [] : []), '');
      return (
        `${caso}: ${todos.length - sin.length} de ${todos.length} son un clic` +
        (sin.length
          ? ` · anulados ${n(/ touchcancel/)} · con menú ${n(/ contextmenu/)} · sin dedo ${sin.filter((t) => !hay(t, / touchstart/)).length}` +
            ` · con ratón ${n(/ mousemove/)}`
          : '') +
        (anulados ? ` · anulados pero con clic ${anulados}` : '') +
        (ms.length ? ` · el dedo, de ${Math.min(...ms)} a ${Math.max(...ms)} ms` : '') +
        (tras.length ? ` · y el clic, de ${Math.min(...tras)} a ${Math.max(...tras)} ms después` : '') +
        (para.length
          ? ` · al preparar el sonido se para de ${Math.min(...para)} a ${Math.max(...para)} ms` +
            `, y suena en ${sonido.filter((t) => hay(t, / sonido .*running/)).length} de ${sonido.length}`
          : '')
      );
    });
    return { cuenta, sueltos };
  },
  /**
   * Las veces que se ha entrado con la cuenta, cada una tras su línea «caso …»: lo que tarda desde que se elige la cuenta hasta que
   * la página está dentro, y lo que más ha tardado la red; y aparte, enteras, las que tardan más de diez segundos o no entran
   */
  entradas: (registro) => {
    const casos = /** @type {string[][]} */ ([]),
      lentas = /** @type {string[]} */ ([]);
    for (const l of module.exports.porHoras(registro)) {
      if (/ caso /.test(l)) casos.push([]);
      if (casos.length) casos[casos.length - 1].push(l);
    }
    const cuenta = casos
      .filter((t) => !/ caso -$/.test(t[0]))
      .map((t) => {
        const elige = t.find((l) => / cuenta elegida/.test(l)),
          entra = t.find((l) => / acceso: .*, dentro/.test(l)),
          s = elige && entra ? (cuando(entra) - cuando(elige) + 3600) % 3600 : NaN,
          red = t.map(
            (l) => Number((l.match(/ red .* en (\d+) ms$/) || [])[1]) || (/ red .*lleva 5/.test(l) ? 5000 : 0)
          );
        // (si entra mientras Xcode apunta que la ha elegido, sale una hora menos unas milésimas)
        if (!(s < 10 || s > 3590))
          lentas.push(...t.filter((l) => !/ (pide GET|contesta \d+ a|le piden) .*icon\.svg/.test(l)), '');
        return (
          t[0].replace(/^.* caso /, '') +
          ': ' +
          (s >= 0 ? 'entra en ' + (s > 3590 ? 0 : s).toFixed(1) + ' s' : elige ? 'NO ENTRA' : 'no se elige la cuenta') +
          ' · la red, hasta ' +
          Math.max(0, ...red) +
          ' ms'
        );
      });
    return { cuenta, lentas };
  },
  /**
   * Las veces que se ha salido de Safari y se ha vuelto, cada una tras su línea «caso …»: lo que más tarda la red en lo que se pide ya
   * de vuelta (lo que estaba a medias al salir espera a que se vuelva); y aparte, enteras, las que tardan más de cinco segundos
   */
  salidas: (registro) => {
    const casos = /** @type {string[][]} */ ([]),
      lentas = /** @type {string[]} */ ([]);
    for (const l of module.exports.porHoras(registro)) {
      if (/ caso /.test(l)) casos.push([]);
      if (casos.length) casos[casos.length - 1].push(l);
    }
    const cuenta = casos
      .filter((t) => !/ caso -$/.test(t[0]))
      .map((t) => {
        const vuelve = t.filter((l) => / visible: visible$/.test(l)).pop() || '',
          yo = (vuelve.match(/ (\[\w+\]) /) || [])[1],
          red = t
            .filter((l) => yo && l.includes(yo) && / red /.test(l))
            .map((l) => ({ l, ms: Number((l.match(/ en (\d+) ms$/) || [0, 5000])[1]) }))
            .filter(({ l, ms }) => (cuando(l) - ms / 1000 - cuando(vuelve) + 3600.3) % 3600 < 1800)
            .map((x) => x.ms),
          peor = Math.max(0, ...red);
        if (peor >= 5000)
          lentas.push(...t.filter((l) => !/ (pide GET|contesta \d+ a|le piden) .*icon\.svg/.test(l)), '');
        return (
          t[0].replace(/^.* caso /, '') +
          ': ' +
          (yo ? 'la red, hasta ' + peor + ' ms' : 'no dice que se ve') +
          (t.some((l) => / --- Safari /.test(l)) ? ' · se ha cargado otra vez' : '')
        );
      });
    return { cuenta, lentas };
  },
  /**
   * Las veces que se ha puesto el cursor en la página de control, cada una tras su línea «caso …»: en cuántas sale el teclado y lo que
   * tarda desde el clic; y aparte, enteras, las que no sale o tarda más de cinco segundos
   */
  teclados: (registro) => {
    const casos = new Map(),
      lentas = /** @type {string[]} */ ([]);
    let uno = /** @type {string[] | null} */ (null);
    for (const l of module.exports.porHoras(registro)) {
      const c = l.match(/ caso (.*)$/);
      if (c) uno = c[1] === '-' ? null : [];
      if (c && uno) casos.set(c[1], (casos.get(c[1]) || []).concat([uno]));
      if (uno) uno.push(l);
    }
    const cuenta = [...casos].map(([caso, todos]) => {
      const ms = todos.map((t) => {
        const clic = t.find((l) => / click /.test(l)),
          sale = t.find((l) => / vista .*teclado sí/.test(l)),
          x = clic && sale ? Math.round(((cuando(sale) - cuando(clic) + 3600) % 3600) * 1000) : NaN;
        if (!(x < 5000)) lentas.push(...t, '');
        return x;
      });
      const salen = ms.filter((x) => x >= 0).sort((a, b) => a - b),
        sin = (que) => todos.filter((t) => !t.some((l) => que.test(l))).length;
      return (
        `${caso}: sale en ${salen.length} de ${ms.length}` +
        (salen.length
          ? ` · tarda de ${salen[0]} a ${salen[salen.length - 1]} ms, la mitad de las veces menos de ${salen[salen.length >> 1]}`
          : '') +
        (salen.length < ms.length ? ` · sin dedo ${sin(/ touchstart/)} · sin clic ${sin(/ click /)}` : '')
      );
    });
    return { cuenta, lentas };
  },
  /**
   * ¿Tenía Safari la primera página que abre este iPhone y ha estado más de 45 segundos sin empezar a leerla? Recién creado y con el
   * Mac muy cargado, le pasa: la pantalla sigue en blanco y no pide ni sus estilos, que van al principio. Solo la primera: no hay
   * nada guardado de antes, ni un service worker que la pueda retener
   */
  sinLeer: (pedido) => {
    const lineas = module.exports.porHoras(pedido).filter((l) => / (pide GET|contesta \d+ a) /.test(l)),
      llega = lineas.findIndex((l) => / contesta 200 a \/app(\.html)?(\?|$)/.test(l)),
      sigue = lineas.slice(llega + 1).find((l) => / pide GET /.test(l));
    return llega >= 0 && (!sigue || (cuando(sigue) - cuando(lineas[llega]) + 3600) % 3600 > 45);
  },
  /**
   * ¿Ha anulado Safari el primer toque que recibe recién abierto? A la página le llegan el dedo y «touchcancel», y no el clic. Le pasa
   * alguna vez también en una web que no es de WHIDER (test0Espera), y en los siguientes no se ha visto. Solo el primero de la prueba,
   * solo en Safari (desde el icono no se ha visto), y solo si con el dedo puesto la página ni se ha parado ni ha cambiado nada: si no,
   * podría ser cosa de WHIDER
   */
  anulado: (registro) => {
    const lineas = module.exports.porHoras(registro),
      desde = lineas.findIndex((l) => / TOCA /.test(l)),
      pagina = lineas.slice(0, Math.max(desde, 0)).filter((l) => l.includes(' --- ')),
      sigue = lineas.slice(desde + 1),
      otro = sigue.findIndex((l) => / TOCA /.test(l)),
      toque = (otro < 0 ? sigue : sigue.slice(0, otro)).join('\n');
    return (
      desde >= 0 &&
      / --- Safari /.test(pagina.pop() || '') &&
      / touchcancel /.test(toque) &&
      / toque sin clic .* · sigue · no cambia nada/.test(toque) &&
      !/ (click|parada|sonido) /.test(toque)
    );
  },
  /** ¿Se ha tocado algo de la página y no le ha llegado ni el dedo? Entonces el toque se lo ha quedado el simulador */
  sinDedo: (registro, que) => {
    const lineas = module.exports.porHoras(registro);
    return lineas.some((l, i) => {
      if (!l.includes(' TOCA «' + que + '»')) return false;
      const sigue = lineas.slice(i + 1),
        otro = sigue.findIndex((x) => / TOCA /.test(x));
      return !(otro < 0 ? sigue : sigue.slice(0, otro)).some((x) => / (touchstart|click)/.test(x));
    });
  }
};

if (require.main === module) {
  // Un envío que ha llegado sin que la página se entere viene otra vez: cada línea (que lleva su hora) se apunta una sola
  const apuntadas = new Set();
  http
    .createServer((q, r) => {
      let t = '';
      q.on('data', (d) => (t += d));
      q.on('end', () => {
        const nuevas = t.split('\n').filter((l) => l && !apuntadas.has(l) && apuntadas.add(l));
        if (nuevas.length) fs.appendFileSync(process.argv[3], nuevas.join('\n') + '\n');
        fs.writeFileSync(process.argv[3] + '.viva', String(Date.now()));
        r.end();
      });
    })
    .listen(Number(process.argv[2]), 'localhost');
}
