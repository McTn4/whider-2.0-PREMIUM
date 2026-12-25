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
const { spawn } = require('child_process');
const { chatSinNube } = require('../e2e/_chat');

const PUERTO = 8653;

/**
 * Va dentro de la página. Con ?sin=sonido o ?sin=historial se le quita a la app lo que hace en el primer toque; con ?como=chat
 * se le pone un campo al final de la pantalla y un botón que lleva a él, como al responder en un chat (que necesita una cuenta);
 * con ?como=mensajes, un chat con sus mensajes
 */
function apunta(puerto, conversa) {
  const con = new URLSearchParams(location.search),
    sin = con.get('sin'),
    mensajes = con.get('como') === 'mensajes';
  // (sin la bienvenida, que si es lo primero que se abre en Safari taparía el chat)
  if (mensajes && !/"onboarded":true/.test(localStorage.getItem('whider.meta.v1') || ''))
    localStorage.setItem(
      'whider.meta.v1',
      JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } })
    );
  if (sin === 'sonido') window.AudioContext = window.webkitAudioContext = undefined;
  if (sin === 'historial') History.prototype.pushState = () => {};
  // La hora (minutos y segundos), que la prueba de Xcode pone también a sus toques
  const T = (window.__toques = { clics: 0, baja: 0, dura: null }),
    hora = (ms) => new Date(ms).toISOString().slice(14, 23),
    ahora = () => hora(Date.now());
  let lineas = [],
    espera = 0,
    cargando = true;
  const envia = (body, signal) =>
    fetch('http://localhost:' + puerto, { method: 'POST', mode: 'no-cors', body, keepalive: true, signal });
  // Con el Mac muy cargado, un envío puede no llegar: lo que llevaba va con el siguiente
  const manda = (ms) => {
    if (espera) return;
    espera = setTimeout(() => {
      const van = lineas,
        corta = new AbortController(),
        reloj = setTimeout(() => corta.abort(), 3000);
      lineas = [];
      envia(van.join('\n') + '\n', corta.signal)
        .catch(() => (lineas = van.concat(lineas)))
        .then(() => {
          clearTimeout(reloj);
          espera = 0;
          if (lineas.length) manda(200);
        });
    }, ms);
  };
  const di = (x) => {
    lineas.push(ahora() + ' ' + x);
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
    di(t + cual(e.target));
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
      x =
        (alto - v.height > 120 ? 'teclado sí' : 'teclado no') +
        ` · ventana ${innerHeight} (${alto}) · se ve ${Math.round(v.height)} desde ${Math.round(v.offsetTop)}` +
        ` · página ${Math.round(scrollY)} · barra ${donde('.kb-bar.show')} · menú ${donde('.bk-menu')}` +
        ` · abajo ${donde('.dock')}`;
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
  // La página, parada: nada de lo que se toque llega hasta que sigue (si no se ve, es normal)
  let antes = performance.now();
  setInterval(() => {
    const x = performance.now();
    if (x - antes > 600 && !document.hidden) di('parada ' + Math.round(x - antes) + ' ms');
    antes = x;
    // Hasta entonces la pantalla de carga tapa la app: una persona no ve qué tocar, pero Xcode sí
    const carga = document.getElementById('splash');
    if (cargando && document.readyState !== 'loading' && (!carga || carga.classList.contains('hide'))) {
      cargando = false;
      di('se va la pantalla de carga');
      if (con.get('como') === 'chat') chat();
      if (mensajes)
        conversa([
          { by: 'otra', text: '¿Compras tú el pan?' },
          { by: 'yo', text: 'Voy ahora' }
        ]);
    }
    if (document.body) mide('sin avisar');
  }, 100);
  // Que sigue viva, cada segundo: si Xcode no ve nada en ella, así se sabe si es que se ha parado
  setInterval(() => envia('').catch(() => {}), 1000);
}

/**
 * La página de control del teclado. Dos botones ponen el cursor en un campo: uno durante el toque y otro justo después. Los de
 * «A los…» hacen lo que U.focusLater (js/core/util.js): durante el toque lo guarda un campo que no se ve y, al cabo de esos
 * milisegundos, pasa a uno de abajo del todo, detrás del teclado. Apuntan si iOS sube la página para que se vea y, si no, qué
 * lo consigue
 */
const teclado =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Teclado</title>' +
  '<style>body{margin:0}main{position:fixed;inset:0;padding:8px}#abajo{position:absolute;left:10px;bottom:16px}' +
  'button{margin:4px}input{font-size:16px}</style><main>' +
  '<p><button onclick="c.focus()">En el toque</button><p><button onclick="setTimeout(()=>c.focus(),60)">Después</button>' +
  '<p><button onclick="c.blur()">Quitar</button><p><input id="c" aria-label="Campo"><p id="lista"></p>' +
  '<input id="abajo" aria-label="Abajo"></main><script>(' +
  function (puerto) {
    const v = visualViewport,
      campo = /** @type {any} */ (document.getElementById('abajo')),
      espera = (ms) => new Promise((r) => setTimeout(r, ms));
    const guarda = (sitio) => {
      const h = document.createElement('input');
      h.style.cssText =
        'position:fixed;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;pointer-events:none;' + sitio;
      document.body.appendChild(h);
      h.focus({ preventScroll: true });
      return h;
    };
    const ve = () => {
      const r = campo.getBoundingClientRect();
      return (
        (r.top >= 0 && r.bottom <= v.height + 1 ? 'se ve' : 'TAPADO') +
        ` (${Math.round(r.top)}-${Math.round(r.bottom)} de ${Math.round(v.height)}, página ${Math.round(v.offsetTop)})`
      );
    };
    const prueba = async (ms, abajo) => {
      let avisa = 0;
      const t0 = performance.now(),
        oye = () => (avisa = avisa || Math.round(performance.now() - t0)),
        h = guarda(abajo ? 'bottom:16px' : 'top:0');
      v.addEventListener('resize', oye);
      await espera(ms);
      campo.focus();
      h.remove();
      await espera(2500);
      v.removeEventListener('resize', oye);
      let t = `a los ${ms}${abajo ? ', guardado abajo' : ''}: ${ve()} · Safari avisa a los ${avisa}`;
      if (/TAPADO/.test(ve())) {
        scrollTo(0, campo.getBoundingClientRect().bottom + v.offsetTop - v.height + 16);
        await espera(800);
        t += ' · con scrollTo, ' + ve();
      }
      if (/TAPADO/.test(ve())) {
        const h2 = guarda('top:0');
        campo.focus();
        h2.remove();
        await espera(800);
        t += ' · con el foco otra vez, ' + ve();
      }
      campo.blur();
      const hora = new Date().toISOString().slice(14, 23);
      fetch('http://localhost:' + puerto, { method: 'POST', mode: 'no-cors', body: `${hora} foco ${t}\n` }).catch(
        () => {}
      );
    };
    for (const [ms, abajo] of [[30], [60], [200], [380], [500], [800], [30, 1], [380, 1]]) {
      const b = document.createElement('button');
      b.textContent = `A los ${ms}${abajo ? ' abajo' : ''}`;
      b.onclick = () => prueba(ms, abajo);
      document.getElementById('lista').appendChild(b);
    }
  } +
  ')(' +
  PUERTO +
  ')</script>';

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

module.exports = {
  puerto: PUERTO,
  teclado,
  archivos,
  codigo: '\n(' + apunta + ')(' + PUERTO + ', ' + chatSinNube + ');\n',
  /** Empieza a apuntar en ese archivo, en otro proceso (el de la prueba se queda esperando a Xcode) */
  escucha: (archivo) => spawn(process.execPath, [__filename, String(PUERTO), archivo], { stdio: 'ignore' }),
  lee: (archivo) => (fs.existsSync(archivo) ? fs.readFileSync(archivo, 'utf8') : '')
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
