/**
 * Prueba la app en un Android de verdad (los emuladores de .github/workflows/android-prueba.yml), como la usa una persona:
 * toques en la pantalla, el teclado de Google, los permisos y los selectores del sistema, avisos con la app cerrada y el
 * teléfono dormido, el widget, cortes a la fuerza, una actualización, un reinicio y el cambio a otro teléfono.
 *
 *   node tests/android/probar-app.js <carpeta con anterior.apk, web.apk, nueva/ y real.apk>
 *
 * Las apps las prepara tests/android/preparar-apk.sh. PARTES=avisos,widget prueba solo esas partes. El teléfono se maneja
 * con adb; lo que hay dentro de la app se mira por el protocolo de depuración de Chromium (tools/cdp.js), que en las
 * imágenes de desarrollo de Android está siempre abierto.
 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { conectar } = require('../../tools/cdp.js');
const { chatSinNube } = require('../e2e/_chat.js');

const APKS = path.resolve(process.argv[2] || 'apk');
const SOLO = (process.env.PARTES || '').split(/[\s,]+/).filter(Boolean);
const PKG = 'com.whider.app';
const PUERTO = 9333;
const CAPTURAS = path.resolve('capturas');
fs.mkdirSync(CAPTURAS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Resultados ---------- */
const lineas = [], fallos = [];
let parteActual = '';
function apunta(l) {
  lineas.push(l);
  console.log(l);
}
function ok(c, m, x) {
  const l = m + (!c && x !== undefined ? '  → ' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 700) : '');
  apunta((c ? 'OK   ' : 'FAIL ') + l + (c ? '' : '  (' + quiza(() => sh('date +%T', 5000), '') + ')'));
  if (!c) {
    fallos.push(parteActual + ': ' + l);
    if (parteActual && parteActual !== 'registro') captura('fallo-' + parteActual + '-' + fallos.length);
  }
  return !!c;
}
const dato = (m) => apunta('  ·  ' + m);
/** En GitHub, el resultado sale además en la página de la ejecución (en trozos: cada aviso tiene un tope) */
function informe() {
  const trozos = [''];
  lineas.forEach((l) => {
    if (trozos[trozos.length - 1].length + l.length > 3300) trozos.push('');
    trozos[trozos.length - 1] += l + '\n';
  });
  const escapa = (s) => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');
  if (process.env.GITHUB_ACTIONS) {
    trozos.slice(0, 9).forEach((t, i) => console.log('::notice title=Android ' + (i + 1) + ' de ' + trozos.length + '::' + escapa(t)));
    if (fallos.length) console.log('::error title=Android::' + escapa(fallos.join('\n').slice(0, 3500)));
  }
  console.log(fallos.length ? fallos.length + ' FALLOS' : 'TODO BIEN');
}
function termina() {
  informe();
  process.exit(fallos.length ? 1 : 0);
}

/* ---------- El teléfono ---------- */
const adb = (args, ms) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: ms || 60000, stdio: ['ignore', 'pipe', 'pipe'] });
/** Donde la app apunta los avisos que le ha pedido a Android */
const AVISOS = '/data/data/' + PKG + '/shared_prefs/whider_reminders.xml';
const sh = (orden, ms) => adb(['shell', orden], ms).replace(/\r/g, '').trim();
const quiza = (f, si_no) => {
  try {
    return f();
  } catch (e) {
    return si_no;
  }
};
const pid = () => +(quiza(() => sh('pidof ' + PKG), '') || 0);
const tecla = (k) => sh('input keyevent ' + k);
const ATRAS = 'KEYCODE_BACK', INICIO = 'KEYCODE_HOME', INTRO = 'KEYCODE_ENTER';
/** Escribe con el teclado (letras sin tilde, números y signos corrientes) */
const escribe = (t) => sh("input text '" + t.replace(/ /g, '%s') + "'");
/**
 * Escribe en un campo de la app y mira que haya llegado entero. El teclado del teléfono emulado se come letras a veces, recién
 * arrancado (la parte «letras» mide que en un campo sin nada de WHIDER le pasa lo mismo): entonces se borra y se escribe otra
 * vez, como haría cualquiera. false si no hay manera.
 */
async function escribeEn(campo, texto) {
  for (let i = 0; i < 4; i++) {
    escribe(texto);
    if (await cumple((c, t) => document.querySelector(c).value === t, 6000, campo, texto)) return true;
    dato('el teclado del teléfono ha escrito «' + (await E((c) => document.querySelector(c).value, campo)) + '» en vez de «' + texto + '»: se borra y se escribe otra vez');
    await E((c) => { const e = document.querySelector(c); e.focus(); e.select(); }, campo);
    tecla('KEYCODE_DEL');
    await cumple((c) => !document.querySelector(c).value, 4000, campo);
    await sleep(800);
  }
  return false;
}
function captura(nombre) {
  quiza(() => fs.writeFileSync(path.join(CAPTURAS, nombre + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28, timeout: 30000 })));
}
/** El color de un punto de la pantalla */
function color(x, y) {
  const b = execFileSync('adb', ['exec-out', 'screencap'], { maxBuffer: 1 << 28, timeout: 30000 });
  const p = 16 + (y * b.readUInt32LE(0) + x) * 4;
  return [b[p], b[p + 1], b[p + 2]];
}
async function hasta(f, ms, cada) {
  const fin = Date.now() + (ms || 10000);
  for (;;) {
    let v = null;
    try {
      v = await f();
    } catch (e) { /* todavía no */ }
    if (v || Date.now() > fin) return v;
    await sleep(cada || 250);
  }
}

/* Pantallas del sistema (permisos, selectores, ajustes, teclado): lo que ve un lector de pantalla */
function nodos() {
  const xml = quiza(() => sh('rm -f /sdcard/v.xml; uiautomator dump /sdcard/v.xml >/dev/null 2>&1; cat /sdcard/v.xml', 40000), '');
  return [...xml.matchAll(/<node ([^>]*)>/g)].map((m) => {
    const a = {};
    for (const [, k, v] of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) a[k] = v.replace(/&quot;/g, '"').replace(/&#10;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const [x1, y1, x2, y2] = (a.bounds || '').match(/\d+/g) || [0, 0, 0, 0];
    return { texto: a.text || '', desc: a['content-desc'] || '', id: a['resource-id'] || '', clase: a.class || '', pkg: a.package || '', marcado: a.checked === 'true', x: (+x1 + +x2) / 2, y: (+y1 + +y2) / 2, x1: +x1, y1: +y1, x2: +x2, y2: +y2 };
  }).filter((n) => n.x2 > n.x1 && n.y2 > n.y1);
}
const encaja = (n, r) => r.test(n.texto) || r.test(n.desc) || r.test(n.id);
const seVe = () => nodos().map((n) => n.texto || n.desc).filter(Boolean).join(' | ').slice(0, 500);
/** Toca algo de una pantalla del sistema (por su texto, su descripción o su identificador) */
async function pulsa(regla, ms, largo) {
  const n = await hasta(() => nodos().find((x) => (typeof regla === 'function' ? regla(x) : encaja(x, regla))), ms || 12000, 500);
  if (!n) return null;
  sh(largo ? `input swipe ${n.x} ${n.y} ${n.x} ${n.y} 1200` : `input tap ${n.x} ${n.y}`);
  await sleep(900);
  return n;
}

/** ¿Está WHIDER delante? */
const delante = () => /com\.whider\.app/.test(quiza(() => sh('dumpsys window | grep mCurrentFocus'), ''));
/**
 * Que nada del teléfono se quede encima de la app: los toques irían allí. Recién encendido tarda en ponerla delante, y el panel
 * de avisos y ajustes rápidos se puede haber quedado abierto
 */
async function quitaPanel() {
  const foco = () => quiza(() => sh('dumpsys window | grep mCurrentFocus'), '').replace(/.*u0 |\}.*/g, '').trim();
  const t0 = Date.now(), otra = foco();
  if (/NotificationShade/.test(otra)) await sleep(1000);
  else if (!delante() && (await hasta(delante, 15000, 300))) dato('la app se queda delante a los ' + (Date.now() - t0) + ' ms (antes, «' + otra + '»)');
  if (!/NotificationShade/.test(foco())) return;
  dato('el panel de avisos del teléfono está abierto por encima de la app: se cierra');
  for (let i = 0; i < 4 && !delante(); i++) {
    if (i % 2) tecla(ATRAS); else quiza(() => sh('cmd statusbar collapse'));
    await sleep(1200);
  }
}
/** El teléfono dormido, como de noche en la mesilla: sin cargador, con la pantalla apagada y en reposo profundo */
function duerme() {
  sh('svc power stayon false; dumpsys battery unplug');
  tecla('KEYCODE_SLEEP');
  sh('dumpsys deviceidle enable >/dev/null; dumpsys deviceidle force-idle >/dev/null');
  return sh('dumpsys deviceidle get deep');
}
function despierta() {
  sh('dumpsys deviceidle unforce >/dev/null; dumpsys battery reset');
  tecla('KEYCODE_WAKEUP');
  sh('svc power stayon true; wm dismiss-keyguard');
}

/** Cuánto trabaja el teléfono y en qué: recién despertado hace de golpe todo lo que tenía pendiente */
const carga = () => quiza(() => sh('echo carga $(cut -d" " -f1-3 /proc/loadavg) con $(nproc) núcleos; top -b -n 2 -d 1 -m 6 -o %CPU,ARGS | tail -n 6', 30000), 'no se sabe').split('\n').map((x) => x.trim().replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean).join(' · ');

/** Lo que apunta Android cuando la app no responde: el motivo, la carga del teléfono y en qué estaba su hilo principal */
const vistos = new Set();
function cuelgues() {
  const log = quiza(() => sh('logcat -d -v time -s ActivityManager:E', 60000), '').split('\n');
  log.forEach((l, i) => {
    if (!/ANR in com\.whider/.test(l) || vistos.has(l)) return;
    vistos.add(l);
    const plano = (x) => x.replace(/^[\d-]+ [\d:.]+ E\/ActivityManager\(\s*\d+\): ?/, '').trim();
    const resto = log.slice(i + 1, i + 45).map(plano).filter((x) => /^(Reason|Load|CPU usage|[\d.]+% )/.test(x)).slice(0, 14);
    dato('la app no respondía a las ' + l.slice(6, 14) + ': ' + resto.join(' · ').slice(0, 1300));
    const hilo = (nombre) => quiza(() => sh('f=$(grep -l "Cmd line: com.whider.app" $(ls -t /data/anr/* | head -5) | head -1); sed -n \'/^"' + nombre + '/,/^$/p\' $f'), '');
    const claro = (t) => t.split('\n').map((x) => x.trim()).filter((x) => /^(at |native: #|#\d|- |"|\| state)/.test(x)).map((x) => x.replace(/^at /, '').replace(/^(?:native: )?(#\d+) +pc \S+ +(\S*\/)?/, '$1 ').replace(/ \(BuildId: \w+\)/, '')).join(' < ');
    const pila = hilo('main" prio');
    dato('su hilo principal: ' + claro(pila).slice(0, 2200));
    // Si esperaba a que se dibujara la pantalla: quien la dibuja espera a su vez al de la gráfica. ¿Es la app o el teléfono emulado?
    if (/DrawFrameTask/.test(pila)) {
      dato('y el que dibuja: ' + claro(hilo('RenderThread')).slice(0, 1200));
      dato('y el de la gráfica: ' + (claro(hilo('Chrome_InProcGp')) || claro(hilo('CrGpuMain')) || 'no está').slice(0, 1800));
    }
  });
}

/* ---------- La web de dentro ---------- */
let web = null;
// Android congela las apps que se quedan detrás: entonces no contestan, y no hay que esperarlas para siempre
const contesta = (promesa) => Promise.race([promesa, sleep(20000).then(() => { throw new Error('la app no contesta'); })]);
const errores = [];
const paginas = async () => (await fetch('http://127.0.0.1:' + PUERTO + '/json/list')).json();
async function conecta() {
  if (web) quiza(() => web.cierra());
  web = null;
  let falta = '';
  const bien = await hasta(async () => {
    const p = pid();
    falta = 'la app no está en marcha';
    if (!p) return false;
    adb(['forward', 'tcp:' + PUERTO, 'localabstract:webview_devtools_remote_' + p]);
    falta = 'la vista web no contesta';
    const todas = await paginas();
    falta = 'páginas: ' + (todas.map((x) => x.type + ' ' + x.url).join(', ') || 'ninguna');
    const pagina = todas.find((x) => x.type === 'page' && /appassets\.androidplatform\.net/.test(x.url));
    if (!pagina) return false;
    web = await contesta(conectar(pagina.webSocketDebuggerUrl));
    return true;
  }, 60000);
  if (!bien) {
    captura('sin-pagina');
    const foco = quiza(() => sh('dumpsys window | grep mCurrentFocus'), '');
    dato('quién la ha cerrado: ' + quienCierra());
    throw new Error('la app no enseña su página · ' + falta + ' · delante: ' + foco + ' · en pantalla: ' + seVe());
  }
  const suya = web;
  const n = errores.push([]) - 1;
  errores[n] = suya.errores;
}
/** Lo que Android ha hecho con la app: si la ha cerrado, por qué, y si ha rehecho su pantalla. También, si el teléfono se ha reiniciado por dentro */
function quienCierra(lineas) {
  const reinicio = quiza(() => sh('pidof system_server'), '') !== sistema ? 'el teléfono se ha reiniciado por dentro · ' : '';
  const sucesos = quiza(() => sh('logcat -d -b events -v time | grep ' + PKG + ' | grep -E "am_kill|am_proc_died|am_proc_start|am_crash|am_anr|relaunch|destroy|finish|on_create|on_resume" | tail -' + (lineas || 10), 30000), '');
  const registro = quiza(() => sh('logcat -d -v time | grep -E "Force stopping|Killing [0-9]|has died|WIN DEATH|Fatal signal|Renderer process|Render process" | grep -E "whider|chromium|libc" | tail -5', 30000), '');
  const limpio = (t) => t.replace(/com\.whider\.app/g, 'whider').replace(/\d\d-\d\d (\d\d:\d\d:\d\d\.\d+)/g, '$1').replace(/\(\s*\d+\)/g, '').replace(/\s*\n\s*/g, ' ¦ ').replace(/ +/g, ' ');
  return (reinicio + 'sucesos: ' + (limpio(sucesos) || '(ninguno)') + ' · registro: ' + (limpio(registro) || '(nada)')).slice(0, 1800);
}
/** Recién instalada, Android puede rehacer la pantalla de la app (y con ella su página) justo después de abrirla: se mira la nueva */
async function lista() {
  const bien = () => E(() => !!(window.Whider && window.Whider.State && document.documentElement.classList.contains('ready') && document.querySelector('.screen.active')));
  for (let i = 0; ; i++) {
    const v = await hasta(async () => !web.abierta() || (await bien()), 30000);
    if (web.abierta() || i > 2) return v && web.abierta();
    dato('Android ha rehecho la pantalla de la app: se mira la página nueva');
    await conecta();
  }
}
/** Si no termina de abrirse: cómo está la página, qué hay delante y lo último que Android ha apuntado de la app */
async function comoEsta() {
  const pagina = await (async () => E(() => [document.documentElement.className, document.readyState, document.hidden ? 'oculta' : 'a la vista', window.Whider ? 'con WHIDER' : 'sin WHIDER', document.querySelector('.screen.active') ? 'con pantalla' : 'sin pantalla'].join(' · ')))().catch((e) => e.message);
  dato('la página: ' + pagina);
  dato('delante: ' + quiza(() => sh('dumpsys activity activities | grep -E "mResumedActivity|mFocusedActivity|topResumedActivity" | head -2'), '').replace(/\s+/g, ' '));
  dato('sucesos: ' + quiza(() => sh('logcat -d -b events -v time | grep ' + PKG + ' | tail -14'), '').slice(-2400));
  dato('registro: ' + quiza(() => sh('logcat -d -v time | grep -iE "whider|chromium|WebView|AndroidRuntime|lowmemory" | tail -22'), '').slice(-2800));
}
/** Abre la app como al tocar su icono. Devuelve los milisegundos hasta que se puede usar */
async function abre(extra) {
  const t0 = Date.now();
  sh('am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ' + PKG + '/.MainActivity ' + (extra || ''));
  try {
    await conecta();
    if (!(await lista())) throw new Error('la app no termina de abrirse');
  } catch (e) {
    // Recién encendido, el teléfono se puede reiniciar por dentro y llevarse la app por delante: no es cosa suya
    if (quiza(() => sh('pidof system_server'), '') === sistema) {
      await comoEsta();
      throw e;
    }
    dato('el teléfono se ha reiniciado por dentro (' + e.message.slice(0, 120) + '): se vuelve a abrir la app');
    await firme();
    return abre(extra);
  }
  const ms = Date.now() - t0;
  await quitaPanel();
  return ms;
}
const E = (f, ...datos) => contesta(web.evalua(f, ...datos));
const cumple = (f, ms, ...datos) => hasta(() => E(f, ...datos), ms || 10000);
/** Cierra lo que haya abierto en la app */
const cierra = () => E(() => document.querySelectorAll('.sheet-layer.open .circle-btn').forEach((b) => b.click()));

/** Toca algo de la app con el dedo: se busca su sitio, se comprueba que nada lo tapa y se toca ahí la pantalla (o se mantiene pulsado) */
async function toca(sel, texto, ms, pulsado) {
  let motivo = '', antes = '';
  const t0 = Date.now(), sitios = [];
  const mira = async () => {
    const r = await E((sel, texto) => {
      const plano = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const e = Array.from(document.querySelectorAll(sel)).filter((x) => {
        const c = x.getBoundingClientRect();
        return c.width > 1 && c.height > 1 && getComputedStyle(x).visibility !== 'hidden' &&
          (!texto || plano(x.getAttribute('aria-label')).includes(texto) || plano(x.innerText || x.value || x.placeholder).includes(texto));
      }).pop();
      if (!e) return { motivo: 'no está' };
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const c = e.getBoundingClientRect(), x = c.left + c.width / 2, y = c.top + c.height / 2;
      const d = document.elementFromPoint(x, y);
      if (!d || !(d === e || e.contains(d) || d.contains(e))) return { motivo: d ? 'lo tapa ' + d.tagName + '.' + d.className : 'queda fuera de la pantalla' };
      return { x: x * devicePixelRatio, y: y * devicePixelRatio };
    }, sel, texto || '');
    // Dos veces en el mismo sitio: una ventana que aún se mueve, o el teclado al cerrarse, dejarían el toque en otra parte
    const sitio = r.motivo ? '' : Math.round(r.x) + ',' + Math.round(r.y), quieto = sitio && sitio === antes;
    antes = sitio;
    if (sitio) sitios.push(sitio + ' a los ' + (Date.now() - t0) + ' ms');
    motivo = r.motivo || 'no se está quieto';
    return quieto ? r : null;
  };
  let p = await hasta(mira, ms || 8000, 120);
  // Un teléfono muy cargado tarda segundos en contestar a cada mirada: que no falten miradas por eso
  while (!p && /quieto/.test(motivo) && sitios.length < 8 && Date.now() - t0 < 60000) p = await hasta(mira, 1000, 120);
  const donde = sitios.length + ' miradas: ' + sitios.slice(-6).join(' · ');
  if (!p) throw new Error('no se puede tocar «' + (texto || sel) + '»: ' + motivo + (sitios.length ? ' (' + donde + ')' : ''));
  if (/quieto/.test(motivo) && Date.now() - t0 > 5000 && sitios.length > 1) dato('«' + (texto || sel) + '» tarda en poderse tocar. ' + donde + ' · ' + carga());
  const v = JSON.parse((await paginas()).find((x) => /appassets/.test(x.url)).description || '{}');
  const sitio = `${Math.round((v.screenX || 0) + p.x)} ${Math.round((v.screenY || 0) + p.y)}`;
  sh(pulsado ? `input swipe ${sitio} ${sitio} ${pulsado}` : 'input tap ' + sitio);
  await sleep(450);
}
/**
 * El teclado de Google de los teléfonos antiguos enseña la primera vez un globo («Tap to Google Search and more») encima de la
 * app: lo que queda debajo no se puede tocar. Se cierra con su ✕, como haría cualquiera
 */
async function quitaGlobo() {
  const globo = () => /InputMethod\}[^\n]*touchable region=SkRegion\(\((\d+),(\d+),(\d+),(\d+)\)\(\d/.exec(quiza(() => sh('dumpsys window windows'), '').replace(/\n\s+/g, ' ').replace(/ Window #/g, '\n Window #'));
  const g = globo();
  if (!g) return;
  sh('input tap ' + (+g[3] - 57) + ' ' + (+g[2] + 38));
  dato('el teclado de Google tapa parte de la app con un globo: ' + ((await hasta(() => !globo(), 3000, 300)) ? 'se cierra con su ✕' : 'no se cierra con su ✕'));
}
const teclado = () => {
  const d = sh('dumpsys input_method');
  return /mInputShown=/.test(d) ? /mInputShown=true/.test(d) : /isVisible=true/.test(quiza(() => sh('dumpsys window InputMethod'), ''));
};
/**
 * Espera a que el teclado se vea entero, como haría una persona antes de escribir: Android lo da por abierto en cuanto se
 * pide, y lo que se le manda mientras aún está saliendo se pierde. Devuelve a qué altura empieza, o null.
 */
const abierto = (ms) => {
  const alto = Number(sh('wm size').match(/x(\d+)/)[1]);
  let antes = 0;
  return hasta(
    async () => {
      if (!teclado()) return false;
      const d = JSON.parse((await paginas()).find((x) => /appassets/.test(x.url)).description), y = d.screenY + d.height;
      const quieto = y < alto * 0.8 && y === antes;
      antes = y;
      return quieto && y;
    },
    ms || 8000,
    300
  );
};

/** Cada vez que Android ha conectado el teclado con un campo desde esa hora, y por qué: si lo hace a media palabra, se pierde lo escrito */
const conexiones = (desde) =>
  [...quiza(() => sh('dumpsys input_method'), '').matchAll(/time=\S+ (\S+) \(timestamp=\d+\) reason=(\S+) restarting=(\w+)/g)]
    .filter((m) => m[1] >= desde).map((m) => m[1] + ' ' + m[2] + (m[3] === 'true' ? ' (otra vez)' : '')).join(' · ') || 'ninguna';

/**
 * Pone a cero el registro de lo que le llega a la página (toques, foco, letras y cambios de tamaño), con la hora del teléfono,
 * la misma de conexiones(): así se ve si lo que falta no le ha llegado o lo ha quitado ella. Con «marco», también el de dentro.
 */
const registra = (marco) => E((marco) => {
  const dos = (n, l) => String(n).padStart(l || 2, '0');
  window.__apunta = window.__apunta || ((x) => { const d = new Date(); window.__registro.push(dos(d.getMinutes()) + ':' + dos(d.getSeconds()) + '.' + dos(d.getMilliseconds(), 3) + ' ' + x); });
  const oye = (d) => {
    if (d.__oye) return;
    d.__oye = true;
    ['pointerdown', 'click', 'focusin', 'focusout', 'compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input'].forEach((t) => d.addEventListener(t, (e) => {
      window.__apunta(t + (typeof e.data === 'string' ? ' «' + e.data + '»' : e.inputType ? ' ' + e.inputType : ' ' + (e.target.className || e.target.tagName)));
    }, true));
    ['resize', 'focus', 'blur'].forEach((t) => d.defaultView.addEventListener(t, (e) => { if (e.target === d.defaultView) window.__apunta('ventana: ' + t + ' ' + d.defaultView.innerHeight); }));
  };
  window.__registro = [];
  oye(document);
  const f = marco && document.getElementById(marco);
  if (f) oye(f.contentDocument);
}, marco || '');
const registro = () => E(() => (window.__registro || []).slice(0, 60).join(' | ')).then((l) => l.slice(0, 2200));

/** ¿Se ve entera la línea en la que se está escribiendo? (nada encima ni fuera de la pantalla) */
const linea = () => E(() => {
  const a = document.activeElement;
  if (!a || !a.matches('input, textarea, [contenteditable="true"]')) return { ve: false, foco: (a && a.className) || '' };
  const c = a.getBoundingClientRect(), s = getComputedStyle(a), sel = getSelection();
  let y0 = c.top + (parseFloat(s.paddingTop) || 0) + (parseFloat(s.borderTopWidth) || 0), y1 = y0 + (parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.4);
  const q = a.isContentEditable && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
  if (q && q.height) { y0 = q.top; y1 = q.bottom; }
  const ve = [y0 + 2, (y0 + y1) / 2, y1 - 2].every((y) => {
    const e = y >= 0 && y < innerHeight ? document.elementFromPoint(c.left + 24, y) : null;
    return !!e && (e === a || a.contains(e));
  });
  return { ve, linea: [Math.round(y0), Math.round(y1)], ancho: innerWidth, alto: innerHeight };
});

/* ---------- Instalar y dejarla lista ---------- */
let instalada = '';
function instala(cual, limpia) {
  if (limpia) quiza(() => adb(['uninstall', PKG]));
  const trozos = path.join(APKS, cual);
  if (fs.existsSync(trozos)) {
    // Como Google Play: en trozos y diciendo de dónde viene
    adb(['install-multiple', '-r', '-i', 'com.android.vending'].concat(fs.readdirSync(trozos).filter((f) => /\.apk$/.test(f)).map((f) => path.join(trozos, f))), 180000);
  } else adb(['install', '-r', trozos + '.apk'], 180000);
  instalada = cual;
}
/** Los textos que pone Android y no la web: el título del widget (con la pantalla de inicio delante) y el canal de avisos */
const nativos = () => ({
  widget: (nodos().find((n) => /:id\/w_title$/.test(n.id)) || {}).texto,
  avisos: (/mId='whider_warnings', mName=([^,]*),/.exec(sh('dumpsys notification --noredact')) || [])[1]
});
/** La versión nueva, abierta y con la presentación vista */
async function asegura() {
  if (instalada !== 'nueva') instala('nueva', true);
  if (!pid() || !web || !web.abierta() || !delante()) await abre();
  await E(() => {
    const S = window.Whider.State;
    localStorage.setItem('whider.seenVersion', '999.0.0');
    if (!S.meta.onboarded) S.setMeta('firstSteps', { hidden: true });
    S.setMeta('onboarded', true);
    S.setSetting('startScreen', 'home');
    location.reload();
  });
  await sleep(700);
  await lista();
  await sleep(500);
}
/** Todo lo que ve la persona, para comparar antes y después */
const foto = () => E(() => {
  const W = window.Whider;
  return {
    tareas: W.State.tasks.map((t) => [t.text, t.date || '', t.time || '', !!t.done, t.notes || ''].join('|')).sort(),
    paginas: W.Pages.all().map((m) => m.title + '|' + ((W.Pages.content(m.id) || { blocks: [] }).blocks || []).map((b) => b.x).join('¶')).sort(),
    tema: document.documentElement.getAttribute('data-theme'), idioma: W.I18n.lang
  };
});
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const nueva = (texto, mas) => E((texto, mas) => window.Whider.State.addTask(Object.assign({ text: texto }, mas)), texto, mas || {}).then(() => 0);
const estan = (...textos) => E((textos) => { const t = window.Whider.State.tasks.map((x) => x.text); return textos.filter((x) => !t.includes(x)); }, textos);

/** Cómo se corta la app: «Forzar detención», un fallo o falta de memoria, o deslizarla fuera de las recientes */
const cortes = {
  forzar: async () => sh('am force-stop ' + PKG),
  matar: async () => sh('kill -9 ' + pid()),
  deslizar: async () => {
    tecla('KEYCODE_APP_SWITCH');
    await sleep(1800);
    const [an, al] = sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
    sh(`input swipe ${an / 2} ${Math.round(al * 0.5)} ${an / 2} ${Math.round(al * 0.05)} 160`);
    await hasta(() => !pid(), 6000);
    tecla(INICIO);
  }
};

/* ---------- Las partes ---------- */
const partes = {
  /**
   * Un experimento, solo si se pide: tocar un aviso que no es de WHIDER (lo pone el propio Android y abre sus ajustes) donde empieza
   * su título y en su texto. Desde Android 12, unos milímetros a cada lado del principio del título no hacen nada
   */
  async titulo() {
    const ajustes = () => /com\.android\.settings/.test(quiza(() => sh('dumpsys window | grep mCurrentFocus'), ''));
    for (const [donde, regla] of [['donde empieza el título', /^Radio$/], ['en el texto', /El plazo ha terminado/]]) {
      tecla(INICIO);
      const dice = quiza(() => sh("su system cmd notification post -S bigtext -t Radio -c activity 'intent:#Intent;action=android.settings.SETTINGS;end' control 'El plazo ha terminado y sigue pendiente' 2>&1; echo salida $?"), '(no contesta)');
      sh('cmd statusbar expand-notifications');
      await sleep(1500);
      const n = await pulsa(regla, 8000), si = await hasta(ajustes, 6000);
      dato('un aviso de Android, tocado ' + donde + ' (' + (n ? n.x + ',' + n.y : 'no se ve; al ponerlo, Android dice: ' + dice.replace(/\s+/g, ' ').slice(0, 500)) + '): ' + (si ? 'se abre' : 'no se abre'));
      captura('titulo-' + (si ? 'si' : 'no'));
      quiza(() => sh('cmd statusbar collapse; am force-stop com.android.settings'));
      await sleep(1500);
    }
  },

  /** Un experimento, solo si se pide: instalar WHIDER y abrirla por primera vez, muchas veces. ¿Sigue abierta y es la misma pantalla? */
  async primera() {
    let cerradas = 0, rehechas = 0;
    const veces = 14;
    for (let i = 1; i <= veces; i++) {
      instala(i % 2 ? 'real' : 'web', true);
      sh('logcat -b all -c');
      sh('am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ' + PKG + '/.MainActivity');
      await conecta();
      await cumple(() => !!(window.Whider && window.Whider.State && document.documentElement.classList.contains('ready')), 30000);
      const era = pid();
      // Como en las demás partes: se cambia el idioma y se vuelve a cargar la página
      if (i % 3) quiza(() => web.evalua(() => { localStorage.setItem('whider.lang', 'es'); location.reload(); }).catch(() => {}));
      await sleep(9000);
      const es = quiza(pid, ''), sigue = es === era && delante();
      if (!sigue) cerradas++;
      else if (!web.abierta()) rehechas++;
      if (!sigue || !web.abierta()) dato('vez ' + i + ': ' + (sigue ? 'sigue abierta, con la pantalla rehecha' : 'era ' + era + ' y es ' + (es || '(ninguno)') + ', delante ' + quiza(() => sh('dumpsys window | grep mCurrentFocus'), '')) + ' · ' + quienCierra(14));
    }
    dato('instalada y abierta ' + veces + ' veces: se ha cerrado ' + cerradas + ' y Android ha rehecho su pantalla ' + rehechas);
    ok(!cerradas, 'recién instalada, WHIDER sigue abierta', cerradas);
  },

  async anterior() {
    // La versión publicada, con datos, y encima la nueva: como le pasará a quien ya la tiene
    instala('anterior', true);
    await abre();
    await toca('#onboardingRoot .nav-btn', 'Omitir');
    const vista = () => E(() => !window.Whider.Onboarding.isOpen() && !!window.Whider.State.meta.onboarded);
    ok(await hasta(vista, 4000), 'en la versión anterior, «Omitir» cierra la presentación');
    await sleep(800);
    dato('versión anterior: ' + (await E(() => window.Whider.VERSION)));
    await E(() => {
      const W = window.Whider;
      W.State.setMeta('firstSteps', { hidden: true });
      W.State.addTask({ text: 'Comprar «pan» y 🥐', date: W.U.today(), time: '23:50', notes: 'Línea 1\nLínea 2 "con comillas" & <signos>' });
      W.State.addTask({ text: 'Hecha' });
      W.State.setDone(W.State.tasks.find((t) => t.text === 'Hecha').id, true);
      W.State.setSetting('theme', 'light');
      W.Pages.create({ title: 'Receta', blocks: [W.Pages.block('p', 'Harina y agua'), W.Pages.block('todo', 'Hornear')] });
    });
    await sleep(8000);
    for (const [como, ms] of [['forzar', 1500], ['forzar', 600], ['forzar', 200], ['matar', 200], ['deslizar', 200]]) {
      const texto = 'Justo antes de ' + como + ' ' + ms;
      await nueva(texto);
      await sleep(ms);
      await cortes[como]();
      await sleep(1000);
      await abre();
      dato('la versión anterior, al ' + como + ' ' + ms + ' ms después de un cambio: ' + ((await estan(texto)).length ? 'SE PIERDE' : 'no se pierde') + ((await vista()) ? '' : ' · y vuelve a salir la presentación'));
      await sleep(6000);
    }
    const antes = await foto();
    await sleep(1500);
    instala('web');
    await abre();
    const despues = await foto();
    const falta = [...antes.tareas.filter((t) => !despues.tareas.includes(t)), ...antes.paginas.filter((p) => !despues.paginas.includes(p))];
    ok(!falta.length && antes.tema === despues.tema && antes.idioma === despues.idioma, 'al actualizar siguen las tareas, las páginas, el tema y el idioma', { falta, despues });
    const vuelve = despues.tareas.filter((t) => !antes.tareas.includes(t)).map((t) => t.split('|')[0]);
    if (vuelve.length) dato('y vuelve lo que la anterior había perdido: ' + vuelve.join(', '));
    ok(!(await E(() => window.Whider.Onboarding.isOpen())), 'y no vuelve a salir la presentación');
    dato('versión nueva: ' + (await E(() => window.Whider.VERSION)) + ' · ' + antes.tareas.length + ' tareas y ' + antes.paginas.length + ' página');
  },

  async estreno() {
    // Instalación limpia: la presentación, el idioma del teléfono y el permiso de avisos
    instala('nueva', true);
    dato('abrir por primera vez: ' + (await abre()) + ' ms');
    dato('en ' + sh('pm path ' + PKG).split('\n').length + ' trozos (' + sh('pm path ' + PKG).replace(/package:\S*\//g, '').split('\n').join(', ') + '), instalada por ' + (await E(() => window.WhiderAndroid.installer())));
    await sleep(800);
    captura('01-presentacion');
    ok(await E(() => window.Whider.I18n.lang === 'es' && window.Whider.Onboarding.isOpen()), 'la primera vez sale la presentación, en el idioma del teléfono', await E(() => window.Whider.I18n.lang + ' ' + navigator.language));
    await toca('#onboardingRoot .btn.primary', 'Continuar');
    await toca('#onboardingRoot .ob-input');
    ok(await abierto(), 'al tocar el nombre sale el teclado');
    escribe('Prueba');
    await sleep(400);
    captura('02-nombre');
    ok(await E(() => { const b = document.querySelector('#onboardingRoot .btn.primary').getBoundingClientRect(); return b.bottom <= innerHeight + 1 && document.querySelector('.ob-input').getBoundingClientRect().bottom < b.top; }), 'con el teclado abierto se ven el campo y el botón');
    await toca('#onboardingRoot .btn.primary', 'Continuar');
    await toca('#onboardingRoot .ob-use', 'Solo para mí');
    await toca('#onboardingRoot .btn.primary', 'Continuar');
    await toca('#onboardingRoot .ob-use', 'Sí, avísame');
    await toca('#onboardingRoot .btn.primary', 'Empezar');
    captura('03-permiso');
    ok(await pulsa(/permission_allow_button$/), 'al terminar, Android pide permiso para los avisos', seVe());
    ok(await cumple(() => window.WhiderAndroid.getNotificationPermission() === 'granted'), 'y al permitirlo, la app lo sabe');
    ok(await E(() => window.Whider.State.getProfile().name === 'Prueba' && !window.Whider.Onboarding.isOpen()), 'el nombre queda guardado');
    await sleep(600);
    captura('04-inicio');
    for (const [id, nombre] of [['tasks', 'Tareas'], ['calendar', 'Calendario'], ['notes', 'Cuaderno'], ['home', 'Inicio']]) {
      await toca('.dock [data-go]', nombre);
      ok(await cumple((id) => { const s = document.querySelector('.screen.active'); return s.id === 'screen-' + id && s.innerText.trim().length > 10; }, 6000, id), 'la barra de abajo abre ' + nombre);
    }
  },

  async tareas() {
    await asegura();
    sh('pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS');   // si no, lo pide al crear la primera con hora
    await toca('#fab');
    ok(await abierto(), 'el «+» abre la tarea nueva con el teclado puesto');
    await escribeEn('.qa-input', 'Llamar al taller hoy a las 23:40 !!');
    captura('05-tarea-nueva');
    const cabe = await E(() => ['.qa-input', '.sheet-layer.open .btn.primary'].map((s) => document.querySelector(s).getBoundingClientRect()).every((r) => r.top >= 0 && r.bottom <= innerHeight + 1));
    ok(cabe, 'el campo y «Añadir» quedan por encima del teclado');
    await toca('.sheet-layer.open .btn.primary', 'Añadir');
    const t = await cumple(() => { const x = window.Whider.State.tasks.find((y) => y.text === 'Llamar al taller'); return x && { fecha: x.date === window.Whider.U.today(), hora: x.time, importante: x.highlight === 'purple' }; });
    ok(t && t.fecha && t.hora === '23:40' && t.importante, 'entiende el día, la hora y la importancia, y guarda la tarea', t || (await foto()).tareas);
    await cierra();

    // Las teclas del teclado de Google, una a una: escribe por composición, que es lo que más se atraganta en Android
    await hasta(() => !teclado(), 5000);
    await sleep(700);
    await toca('#fab');
    await abierto();
    ok(await cumple(() => document.activeElement.matches('.sheet-layer.open .qa-input'), 5000), 'el «+» se puede volver a tocar enseguida');
    const letras = await teclas('.qa-input');
    if (ok(!!letras, 'se encuentran las teclas del teclado de Google', seVe())) {
      await letras('sol');
      const visto = await E(() => document.querySelector('.qa-input').value);
      ok(/^sol\s?$/i.test(visto), 'las teclas del teclado escriben lo que tocan', visto);
      captura('06-teclado');
      await toca('.sheet-layer.open .btn.primary', 'Añadir');
      ok(await cumple(() => window.Whider.State.tasks.some((x) => /^sol$/i.test(x.text))), 'y se guarda sin perder la última letra', await E(() => window.Whider.State.tasks.map((x) => x.text)));
    }
    await cierra();
    await sleep(600);

    // Completar y deshacer con el dedo
    await toca('.dock [data-go]', 'Tareas');
    await toca('#screen-tasks .smart', 'Todas');
    await sleep(500);
    const id = await E(() => window.Whider.State.tasks.find((x) => x.text === 'Llamar al taller').id);
    await toca('.screen.active li.task[data-id="' + id + '"] button.check');
    ok(await cumple((id) => window.Whider.State.find(id).done, 6000, id), 'tocar el círculo completa la tarea');
  },

  async cuaderno() {
    await asegura();
    await toca('.dock [data-go]', 'Cuaderno');
    await toca('#screen-notes [aria-label="Nueva página"]');
    await toca('.sheet-layer.open .cell', 'Página en blanco');
    await toca('#screen-notes h1.pg-title');
    await abierto();
    escribe('Viaje');
    tecla(INTRO);
    await sleep(500);
    escribe('Primera linea');
    tecla(INTRO);
    await sleep(300);
    const letras = await teclas('#screen-notes .bk-text:focus');
    if (letras) {
      await letras('pan');
      tecla(INTRO);
      await sleep(300);
      await letras('sol');
    }
    await sleep(900);
    captura('07-cuaderno');
    const ve = await E(() => {
      const W = window.Whider, m = W.Pages.all().find((x) => x.title === 'Viaje') || W.Pages.all()[0];
      return { titulo: m.title, guardado: W.Pages.content(m.id).blocks.map((b) => String(b.x || '').trim()), pantalla: Array.from(document.querySelectorAll('#screen-notes .bk-text')).map((e) => e.innerText.trim()) };
    });
    ok(ve.titulo === 'Viaje' && ve.guardado[0] === 'Primera linea' && (!letras || (/^pan$/i.test(ve.guardado[1]) && /^sol$/i.test(ve.guardado[2]))), 'lo escrito en la página, con las teclas del teclado, se guarda bien', ve);
    ok(igual(ve.guardado.filter(Boolean), ve.pantalla.filter(Boolean)), 'lo que se ve es lo guardado', ve);
    const barra = await E(() => { const b = document.querySelector('.kb-bar.show'); if (!b) return null; const r = b.getBoundingClientRect(); return { abajo: Math.round(r.bottom), alto: innerHeight }; });
    ok(barra && barra.abajo <= barra.alto + 1 && barra.abajo > barra.alto - 80, 'la barra de bloques queda justo encima del teclado', barra);
    // Borrar hacia atrás: junta los bloques sin comerse texto de más
    if (letras) {
      for (let i = 0; i < 4; i++) tecla('KEYCODE_DEL');
      await sleep(900);
      const tras = await E(() => { const W = window.Whider; return W.Pages.content(W.Pages.all().find((x) => x.title === 'Viaje').id).blocks.map((b) => String(b.x || '').trim()); });
      ok(tras.length === ve.guardado.length - 1 && /^pan$/i.test(tras[1]), 'al borrar hacia atrás se juntan los bloques', tras);
    }
    // Al llegar abajo del todo, lo que se escribe sigue por encima de la barra de bloques
    const tapadas = [];
    for (let i = 1; i <= 12; i++) {
      tecla(INTRO);
      escribe('Otra linea ' + i);
      if (!(await hasta(async () => (await linea()).ve, 2500))) tapadas.push(await linea());
    }
    captura('08-cuaderno-abajo');
    ok(!tapadas.length, 'escribiendo doce líneas seguidas, la barra de bloques no tapa ninguna', tapadas.slice(0, 3));
    tecla(ATRAS);
    await hasta(() => !teclado(), 4000);
    tecla(ATRAS);
    ok(await cumple(() => !document.querySelector('#screen-notes h1.pg-title') && /Viaje/.test(document.querySelector('#screen-notes').innerText)), 'Atrás cierra el teclado y vuelve a la lista, con la página nueva', await E(() => document.querySelector('.screen.active').innerText.slice(0, 200)));
  },

  async atras() {
    await asegura();
    await menuDeUnMensaje();
    // Quien necesita más tiempo para pulsar lo pone en los ajustes de accesibilidad: entonces Android avisa más tarde
    sh('settings put secure long_press_timeout 1000');
    await cortes.forzar();
    await abre();
    await menuDeUnMensaje();
    sh('settings delete secure long_press_timeout');
    await cortes.forzar();
    await abre();
    await toca('.dock [data-go]', 'Tareas');
    await toca('#fab');
    await abierto();
    tecla(ATRAS);
    const quitado = await hasta(() => !teclado(), 5000);
    ok(quitado && (await E(() => !!document.querySelector('.sheet-layer.open'))), 'Atrás cierra primero el teclado', quitado ? 'también se cierra la ventana' : 'sigue abierto');
    tecla(ATRAS);
    ok(await cumple(() => !document.querySelector('.sheet-layer.open')), 'después, la ventana abierta');
    ok(await E(() => document.querySelector('.screen.active').id === 'screen-tasks'), 'sin moverse de sección');
    tecla(ATRAS);
    ok(await cumple(() => document.querySelector('.screen.active').id === 'screen-home'), 'después vuelve a Inicio', await E(() => document.querySelector('.screen.active').id));
    tecla(ATRAS);
    ok(await hasta(() => !delante(), 6000), 'y desde Inicio sale de la app');
    dato('volver a abrirla después de salir: ' + (await abre()) + ' ms');

    // Con los gestos (así vienen los móviles nuevos): deslizar desde el borde
    sh('cmd overlay enable com.android.internal.systemui.navbar.gestural');
    await sleep(2500);
    await conecta();
    await lista();
    await toca('#fab');
    await abierto();
    tecla(ATRAS);
    await sleep(700);
    const alto = +sh('wm size').match(/x(\d+)/)[1];
    sh(`input swipe 2 ${alto * 0.35} 500 ${alto * 0.35} 180`);
    ok(await cumple(() => !document.querySelector('.sheet-layer.open')), 'el gesto de deslizar desde el borde también cierra la ventana');
    ok(delante(), 'sin salir de la app');
    captura('08-gestos');
  },

  /**
   * Un móvil de hace años, con la vista web con la que salió: en estos Android no se actualiza (en un teléfono lo hace Google
   * Play). La app tiene que verse en su sitio y poder usarse entera; y si la vista web es tan vieja que no se puede entrar con
   * la cuenta, tiene que decirlo. Con los APK de la web: el paquete de Google Play de estas pruebas se prepara para otro móvil.
   */
  async antiguo() {
    const api = Number(sh('getprop ro.build.version.sdk'));
    const enEspanol = async () => {
      for (let i = 0; i < 3; i++) {
        try {
          if (await E(() => window.Whider.I18n.lang === 'es')) return;
          if (!i) dato('el teléfono no está en español: se pone WHIDER en español');
          await E(() => { localStorage.setItem('whider.lang', 'es'); location.reload(); });
        } catch (e) {
          if (web.abierta()) throw e;
          dato('mientras se le ponía el idioma: ' + quienCierra());
        }
        await sleep(1500);
        await lista();
      }
    };
    // La que se descarga la gente: la pantalla para entrar
    instala('real', true);
    dato('abrir por primera vez la app que se descarga: ' + (await abre()) + ' ms');
    await enEspanol();
    const vista = await E(() => Number((/Chrome\/(\d+)/.exec(navigator.userAgent) || [])[1]));
    dato('API ' + api + ', con la vista web de Chromium ' + vista);
    // Una vista web que mida mal las letras las separa: los nombres de las pestañas taparían el «+»
    const letras = await E(() => [10, 15, 30].map((n) => {
      const s = document.createElement('span');
      s.style.cssText = 'position:absolute;white-space:nowrap;font-weight:500;letter-spacing:0;font-size:' + n + 'px';
      s.textContent = 'Calendario';
      document.body.appendChild(s);
      const ancho = s.getBoundingClientRect().width;
      s.remove();
      return Math.round(ancho);
    }));
    dato('«Calendario» ocupa ' + letras.join(', ') + ' px con letra de 10, 15 y 30');
    ok(letras[2] > letras[0] * 2.4 && letras[0] < 70, 'las letras ocupan lo que les toca por su tamaño', letras);
    const cargada = await cumple(() => !!window.WFB, 8000);
    const entrar = await E(() => ({
      botones: Array.from(document.querySelectorAll('.provider-btn')).filter((b) => !b.hidden).map((b) => { const c = b.getBoundingClientRect(); return b.innerText.trim() + (c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight && c.height > 30 ? '' : ' (no se ve entero)'); }),
      dice: ((document.querySelector('.auth-error.show') || {}).innerText || '').replace(/\s+/g, ' ')
    }));
    captura('antiguo-1-entrar');
    ok(entrar.botones.length >= 2 && !entrar.botones.some((b) => /no se ve/.test(b)), 'la pantalla para entrar se ve entera, con sus botones', entrar);
    // Antes de Chromium 61, el sistema de cuentas (Firebase) no funciona, y sin cuenta no se puede usar la app
    if (vista < 61) {
      ok(/Android System WebView/.test(entrar.dice), 'y dice que para entrar hay que actualizar la vista web del teléfono, y dónde', entrar);
      return;
    }
    ok(cargada && !entrar.dice, 'y el sistema de cuentas carga', entrar);

    // La misma, sin cuentas, para usarla entera. Los permisos de los avisos se piden desde Android 13 y 14, y ya se prueban aparte
    instala('web', true);
    if (api >= 33) sh('pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS');
    if (api >= 31) sh('appops set ' + PKG + ' SCHEDULE_EXACT_ALARM allow');
    await abre();
    await enEspanol();
    captura('antiguo-2-presentacion');
    await toca('#onboardingRoot .nav-btn', 'Omitir');
    ok(await cumple(() => !window.Whider.Onboarding.isOpen(), 4000), '«Omitir» cierra la presentación');
    await E(() => { window.Whider.State.setMeta('firstSteps', { hidden: true }); localStorage.setItem('whider.seenVersion', '999.0.0'); });
    /** null si la app llena la pantalla, la barra de abajo está en su sitio y nada se sale por los lados; si no, lo que pasa */
    const descolocado = () => E(() => {
      const r = (s) => { const e = document.querySelector(s), c = e && e.getBoundingClientRect(); return c ? [c.left, c.top, c.right, c.bottom].map(Math.round) : []; };
      const desliza = (e) => { for (let q = e.parentElement; q; q = q.parentElement) if (/auto|scroll/.test(getComputedStyle(q).overflowX) && q.scrollWidth > q.clientWidth + 2) return true; return false; };
      const app = r('.app'), barra = r('.dock'), pantalla = r('.screen.active');
      const fuera = Array.from(document.querySelectorAll('.screen.active *')).filter((e) => { const c = e.getBoundingClientRect(); return c.width > 1 && c.height > 1 && (c.right > innerWidth + 2 || c.left < -2) && !desliza(e); });
      const bien = [app, pantalla].every((c) => c[0] === 0 && Math.abs(c[2] - innerWidth) < 2 && Math.abs(c[3] - innerHeight) < 2) && barra[1] > innerHeight * 0.6 && barra[3] <= innerHeight + 1;
      return bien && !fuera.length ? null : { ventana: [innerWidth, innerHeight], app, pantalla, barra, fuera: fuera.slice(0, 4).map((e) => e.tagName + '.' + e.className) };
    });
    const mal = [];
    for (const [id, nombre] of [['tasks', 'Tareas'], ['calendar', 'Calendario'], ['notes', 'Cuaderno'], ['home', 'Inicio']]) {
      await toca('.dock [data-go]', nombre);
      ok(await cumple((id) => document.querySelector('.screen.active').id === 'screen-' + id, 6000, id), 'la barra de abajo abre ' + nombre);
      await sleep(600);
      captura('antiguo-3-' + id);
      const d = await descolocado();
      if (d) mal.push([nombre, d]);
    }
    ok(!mal.length, 'y las cuatro secciones llenan la pantalla, sin nada fuera de su sitio', mal);

    // Una tarea con el teclado. El de estos teléfonos está en inglés y los antiguos corrigen las palabras («hoy» → «hot»): valen en los dos idiomas
    await toca('#fab');
    ok(await abierto(), 'el «+» abre la tarea nueva con el teclado puesto');
    ok(await escribeEn('.qa-input', 'Taxi 23:40 !!'), 'lo que se teclea llega entero', await E(() => document.querySelector('.qa-input').value));
    captura('antiguo-4-tarea');
    await quitaGlobo();
    ok(await E(() => ['.qa-input', '.sheet-layer.open .btn.primary'].map((s) => document.querySelector(s).getBoundingClientRect()).every((r) => r.top >= 0 && r.bottom <= innerHeight + 1)), 'el campo y «Añadir» quedan por encima del teclado');
    await registra();
    await toca('.sheet-layer.open .btn.primary', 'Añadir');
    const guardada = await cumple(() => { const t = window.Whider.State.tasks.find((x) => x.text === 'Taxi'); return t && t.date === window.Whider.U.today() && t.time === '23:40'; });
    if (!guardada) {
      dato('le ha llegado: ' + (await registro()));
      dato('la vista: ' + ((await paginas()).find((x) => /appassets/.test(x.url)).description || '') + ' · los botones: ' + JSON.stringify(await E(() => Array.from(document.querySelectorAll('.sheet-layer.open .btn')).map((b) => { const c = b.getBoundingClientRect(); return [b.innerText, Math.round(c.left), Math.round(c.top), Math.round(c.right), Math.round(c.bottom), b.disabled]; }).concat([[innerWidth, innerHeight, devicePixelRatio]]))) + ' · ' + quiza(() => sh('dumpsys window windows | grep -E "Window #|mFrame|mVisibleFrame|touchable" | grep -iE -A3 "whider|InputMethod" | head -12'), '').replace(/\s+/g, ' '));
    }
    ok(guardada, 'y la tarea se guarda con su día y su hora', (await foto()).tareas);
    await cierra();
    await hasta(() => !teclado(), 4000);

    // Una página del Cuaderno
    await toca('.dock [data-go]', 'Cuaderno');
    await toca('#screen-notes [aria-label="Nueva página"]');
    await toca('.sheet-layer.open .cell', 'Página en blanco');
    await toca('#screen-notes h1.pg-title');
    await abierto();
    escribe('Hotel');
    tecla(INTRO);
    await sleep(500);
    const tapadas = [];
    for (let i = 1; i <= 8; i++) {
      escribe('Plan ' + i);
      if (!(await hasta(async () => (await linea()).ve, 2500))) tapadas.push(await linea());
      if (i < 8) tecla(INTRO);
      await sleep(250);
    }
    await sleep(900);
    captura('antiguo-5-cuaderno');
    ok(!tapadas.length, 'en una página del Cuaderno, lo que se escribe queda siempre a la vista', tapadas.slice(0, 3));
    const pagina = await E(() => { const W = window.Whider, m = W.Pages.all()[0]; return [m.title].concat(W.Pages.content(m.id).blocks.map((b) => String(b.x || '').trim())).join('|'); });
    ok(pagina === 'Hotel|' + [1, 2, 3, 4, 5, 6, 7, 8].map((i) => 'Plan ' + i).join('|'), 'y se guarda tal cual', pagina);
    tecla(ATRAS);
    await hasta(() => !teclado(), 4000);
    tecla(ATRAS);
    ok(await cumple(() => !document.querySelector('#screen-notes h1.pg-title')), 'Atrás cierra el teclado y vuelve a la lista');

    // La copia: desde Android 10 va a Descargas; antes, Android pregunta dónde
    await E(() => window.Whider.Settings.open('data'));
    await sleep(700);
    const datos = await E(() => document.querySelector('.sheet-layer.open').innerText);
    ok(/Copia automática cada día/.test(datos) === api >= 29, 'la copia automática se ofrece solo desde Android 10, que es donde se puede hacer', datos.slice(0, 900));
    await toca('.sheet-layer.open .cell', 'Guardar una copia');
    if (api < 29) ok(await pulsa((n) => /^(guardar|save)$/i.test(n.texto), 12000), 'al guardar una copia, Android pregunta dónde', seVe());
    const archivo = await hasta(() => sh('ls /sdcard/Download/WHIDER/*.json /sdcard/Download/*.json 2>/dev/null; true').split('\n').filter(Boolean).pop(), 10000, 700);
    const copia = archivo && quiza(() => JSON.parse(adb(['shell', 'cat "' + archivo + '"'])), null);
    captura('antiguo-6-copia');
    ok(copia && copia.tasks.some((t) => t.text === 'Taxi'), 'la copia queda en el teléfono, con todo', archivo || seVe());
    if (api < 29) ok(await cumple(() => /Última copia guardada/.test((document.querySelector('.sheet-layer.open') || document.body).innerText), 6000), 'y WHIDER lo sabe');
    if (!delante()) await abre();
    await cierra();

    // Un corte y un aviso con la app cerrada
    const antes = await foto();
    await sleep(1500);
    await cortes.forzar();
    await sleep(900);
    dato('volver a abrirla: ' + (await abre()) + ' ms');
    ok(igual(antes, await foto()), 'tras «Forzar detención» está todo', { antes, ahora: await foto() });
    const t = await tareaConHora('Radio', 2, 0, ' ');
    await cerrada();
    const tarde = await sale(t, 'due', 150000);
    ok(tarde !== null, 'el aviso sale con la app cerrada', diagnostico(t.id, tarde));
    if (tarde !== null) dato('el aviso sale ' + tarde + ' s después de su hora');
    sh('cmd statusbar expand-notifications');
    await sleep(1500);
    captura('antiguo-7-aviso');
    ok(await hasta(() => nodos().some((n) => n.texto === 'Radio'), 8000), 'el aviso se ve en el teléfono', seVe());
    // En su texto: el principio del título no lo atiende Android 12 o posterior, sea el aviso de quien sea (parte «titulo»)
    await pulsa(/El plazo ha terminado/, 4000);
    ok(await hasta(delante, 10000), 'y al tocarlo se abre WHIDER');
    await conecta();
    await lista();
    // Va a Inicio en cuanto carga (Android se lo pide cada 0,6 s hasta que contesta): lo que se abriera antes se cerraría
    await sleep(2500);
    ok(await cumple(() => document.querySelector('.screen.active').id === 'screen-home', 6000), 'en Inicio');

    await quitaPanel();
    await cierra();
    await menuDeUnMensaje();

    // Girado y Atrás
    sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
    await cumple(() => innerWidth > innerHeight, 10000);
    await sleep(1200);
    captura('antiguo-8-girado');
    const girado = await E(() => ({ ancho: innerWidth, alto: innerHeight, sobra: document.documentElement.scrollWidth - innerWidth, app: Math.round(document.querySelector('.app').getBoundingClientRect().width) }));
    ok(girado.ancho > girado.alto && girado.sobra <= 0 && Math.abs(girado.app - girado.ancho) < 2, 'girado, la app ocupa toda la pantalla', girado);
    sh('settings put system user_rotation 0');
    await sleep(2000);
    await toca('.dock [data-go]', 'Tareas');
    tecla(ATRAS);
    ok(await cumple(() => document.querySelector('.screen.active').id === 'screen-home'), 'Atrás vuelve a Inicio', await E(() => document.querySelector('.screen.active').id));
    tecla(ATRAS);
    ok(await hasta(() => !delante(), 6000), 'y desde Inicio sale de la app');
  },

  async cortes() {
    // El sistema corta la app poco después de un cambio: al volver tiene que estar todo
    await asegura();
    await E(() => window.Whider.State.setSetting('theme', 'dark'));
    await sleep(8000);
    let n = 0;
    const estaban = [];
    for (const como of ['forzar', 'matar', 'deslizar']) {
      for (const espera of [600, 200]) {
        const texto = 'Última ' + ++n + ' «ñ» 🥐';
        await E((texto, n) => {
          const W = window.Whider;
          W.State.addTask({ text: texto });
          W.State.setSetting('theme', n % 2 ? 'light' : 'dark');
          W.Pages.create({ title: texto, blocks: [W.Pages.block('p', 'Texto de la ' + n)] });
        }, texto, n);
        await sleep(espera);
        await cortes[como]();
        await sleep(900);
        await abre();
        const f = await foto();
        const esta = f.tareas.some((t) => t.startsWith(texto)) && f.paginas.includes(texto + '|Texto de la ' + n) && f.tema === (n % 2 ? 'light' : 'dark');
        if (esta) estaban.push(texto);
        // Con la app delante, un cambio tarda hasta 0,4 s en ir al disco (js/core/disk.js); al salir de ella va enseguida
        if (espera < 400 && como !== 'deslizar') dato('tras ' + como + ', ' + espera + ' ms después de un cambio con la app delante: ' + (esta ? 'está todo' : 'falta ese cambio, y nada más'));
        else ok(esta, 'tras ' + como + ', ' + espera + ' ms después de un cambio, está todo', f);
        await sleep(6500);
      }
    }
    ok(estaban.length >= 4 && !(await estan(...estaban)).length, 'y siguen todas las anteriores', estaban);
  },

  /**
   * Los servicios de Google Play se reinician: se actualizan solos cada poco, y también recién encendido el teléfono. WHIDER tiene
   * que seguir abierta. (Hasta la 2.3.6, Android la cerraba si le pillaba pidiéndoles una fuente de emojis que no usa)
   */
  async servicios() {
    const GMS = 'com.google.android.gms';
    const abrela = async (cual, segundos) => {
      sh('am force-stop ' + PKG + '; am force-stop ' + GMS + '; logcat -b all -c');
      await sleep(1500);
      // Se reinician sin parar mientras la app se abre: lo que tarde en pedirles algo, le pilla
      const cae = 'for i in $(seq ' + segundos * 3 + '); do kill -9 $(pidof ' + GMS + ' ' + GMS + '.persistent ' + GMS + '.ui) 2>/dev/null; sleep 0.3; done';
      sh('am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ' + PKG + '/.MainActivity');
      const era = await hasta(pid, 10000, 100);
      sh(cae, 120000);
      await sleep(1500);
      const sigue = pid() === era && delante();
      const de = quiza(() => sh('dumpsys activity providers | awk \'/ContentProviderRecord/{r=$0} /whider/ && /->/{print r " " $0}\' | grep -v "com.whider.app/androidx"'), '');
      dato(cual + ': ' + (sigue ? 'sigue abierta' : 'se ha cerrado · ' + quienCierra(6)) + (de ? ' · depende de: ' + de.replace(/\s+/g, ' ').slice(0, 500) : ''));
      return sigue;
    };
    // El visor de páginas de Android, que solo tiene una vista web, en las mismas condiciones: no cuenta
    const VISOR = 'com.android.htmlviewer';
    const visor = () => quiza(() => sh('pidof ' + VISOR), '');
    for (let i = 0; i < 3; i++) {
      sh('am force-stop ' + VISOR + '; am force-stop ' + GMS + '; logcat -b all -c');
      await sleep(1500);
      quiza(() => sh('am start -n ' + VISOR + '/.HTMLViewerActivity -a android.intent.action.VIEW -t text/html -d "data:text/html,hola"'));
      const era = await hasta(visor, 10000, 100);
      sh('for i in $(seq 30); do kill -9 $(pidof ' + GMS + ' ' + GMS + '.persistent ' + GMS + '.ui) 2>/dev/null; sleep 0.3; done', 120000);
      await sleep(1500);
      const muerte = quiza(() => sh('logcat -d -b events -v time | grep ' + VISOR + ' | grep -E "am_kill|am_proc_died" | head -2'), '').replace(/\s+/g, ' ');
      dato('el visor de Android: ' + (era && visor() === era ? 'sigue abierto' : 'se ha cerrado · ' + muerte));
    }
    // La publicada, para comparar: no cuenta
    if (fs.existsSync(path.join(APKS, 'anterior.apk')) || fs.existsSync(path.join(APKS, 'anterior'))) {
      instala('anterior', true);
      await abrela('la publicada', 10);
      await abrela('la publicada, otra vez', 10);
    }
    let cerradas = 0;
    // Los trozos de Google Play son los de un Android 16; en los demás, el APK entero
    for (const cual of [Number(sh('getprop ro.build.version.sdk')) >= 36 ? 'nueva' : 'web', 'real']) {
      instala(cual, true);
      for (let i = 0; i < 2; i++) if (!(await abrela('la nueva (' + cual + ')', 10))) cerradas++;
    }
    ok(!cerradas, 'WHIDER sigue abierta aunque se reinicien los servicios de Google Play', cerradas);
    instalada = '';
    web = null;
  },

  /**
   * Quién pide algo a los servicios de Google Play al abrir la app: se paran (sin cerrarlos), y el hilo que espera su respuesta
   * enseña desde dónde lo pidió. Al cerrarlos de verdad, Android cierra también a quien dependa de ellos. Se compara con el
   * visor de páginas de Android (com.android.htmlviewer), que solo tiene una vista web
   */
  async quienpide() {
    const GMS = 'com.google.android.gms';
    const VISOR = 'com.android.htmlviewer';
    const suPid = (paquete) => quiza(() => sh('pidof ' + paquete), '').split(' ')[0];
    const mira = async (cual, paquete, abre) => {
      sh('am force-stop ' + PKG + '; am force-stop ' + VISOR + '; logcat -b all -c; rm -f /data/anr/*');
      await sleep(1500);
      const servicios = quiza(() => sh('pidof ' + GMS + '.persistent'), '');
      sh('kill -STOP ' + servicios + ' 2>/dev/null; true');
      sh(abre);
      await sleep(7000);
      const era = suPid(paquete);
      const depende = quiza(() => sh('dumpsys activity providers | awk \'/ContentProviderRecord/{r=$0} /-> / && /' + paquete + '/{print r " " $0}\' | grep -v androidx'), '');
      sh('kill -3 ' + era + '; sleep 2');
      const volcado = quiza(() => sh('cat /data/anr/trace_* 2>/dev/null', 30000), '');
      const hilos = volcado.split(/\n(?=")/).filter((h) => /^"/.test(h) && /ContentResolver|acquireProvider|FontsContract|FontProvider|FontLookup|emoji2/.test(h));
      sh('kill -9 ' + servicios + ' 2>/dev/null; true');
      await sleep(4000);
      const sigue = !!era && suPid(paquete) === era;
      const motivo = sigue ? '' : quiza(() => sh('logcat -d -b events -v time | grep ' + paquete + ' | grep am_kill | tail -2'), '').replace(/\s+/g, ' ');
      dato(cual + ' (servicios ' + servicios + ', app ' + era + '): al cerrar los servicios, ' + (sigue ? 'sigue abierta' : 'se cierra · ' + motivo) +
        ' · depende de: ' + (depende.replace(/\s+/g, ' ').slice(0, 420) || '(nada)') +
        ' · hilos que esperan: ' + (hilos.map((h) => h.split('\n').filter((l) => /^"|^ {2}(at|native)/.test(l)).slice(0, 34).map((l) => l.trim().replace(/\(.*?\)$/, '')).join(' < ')).join(' ¦¦ ').slice(0, 3200) || '(ninguno; volcado de ' + volcado.length + ' letras)'));
    };
    const WHIDER = 'am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ' + PKG + '/.MainActivity';
    const pagina = (html) => 'am start -n ' + VISOR + '/.HTMLViewerActivity -a android.intent.action.VIEW -t text/html -d "data:text/html;charset=utf-8,' + html + '"';
    dato('el visor de páginas de Android: ' + (quiza(() => sh('pm list packages ' + VISOR), '') || 'no está').replace(/\s+/g, ' '));
    const visor = async (cual, html) => { try { await mira(cual, VISOR, pagina(html)); } catch (e) { dato(cual + ': no se ha podido (' + String(e.message).replace(/\s+/g, ' ').slice(0, 300) + ')'); } };
    await visor('una página sin emojis en el visor de Android', 'hola');
    await visor('una página con un emoji en el visor de Android', 'hola%20%F0%9F%98%80');
    await visor('la misma, otra vez', 'hola%20%F0%9F%98%80');
    for (const cual of ['anterior', 'web']) {
      instala(cual, true);
      const trozo = quiza(() => sh('unzip -p $(pm path ' + PKG + ' | head -1 | cut -d: -f2) AndroidManifest.xml | tr -d "\\000" | grep -c EmojiCompatInitializer'), '?');
      dato(cual + ': su manifiesto ' + (/^[1-9]/.test(trozo) ? 'tiene' : 'no tiene') + ' EmojiCompatInitializer (' + trozo + ')');
      await mira(cual === 'web' ? 'la nueva' : 'la publicada', PKG, WHIDER);
    }
    instalada = '';
    web = null;
  },

  async avisos() {
    // Un teléfono nuevo: ni notificaciones ni hora exacta (desde Android 14, Android no la da al instalar)
    instalada = '';
    await asegura();
    const pagina = (t) => cumple((t) => { const s = document.querySelector('.sheet-layer.open'); const m = s && new RegExp(t + '\\s*(\\S[^\\n]*)').exec(s.innerText); return m ? m[1].trim() : ''; }, 3000, t);
    await E(() => window.Whider.Settings.open('alerts'));
    await sleep(700);
    ok((await pagina('Notificaciones')) === 'Desactivadas' && (await pagina('Avisos a la hora exacta')) === 'Sin permiso', 'en un teléfono nuevo, Ajustes → Avisos dice que faltan los dos permisos', [await pagina('Notificaciones'), await pagina('Avisos a la hora exacta')]);
    await toca('.sheet-layer.open .cell', 'Notificaciones');
    await sleep(4000);   // lo que tarda alguien en leerlo
    ok(await pulsa(/permission_allow_button$/), 'tocar «Notificaciones» abre el permiso de Android', seVe());
    ok(await hasta(async () => (await pagina('Notificaciones')) === 'Activadas', 4000), 'y al permitirlo, la página lo dice', await pagina('Notificaciones'));
    await cierra();
    await sleep(500);

    // Sin la hora exacta: cuánto retraso se permite Android, y cuánto tarda de verdad con el teléfono dormido
    const lejos = await tareaConHora('Cena', 180, 0);
    await sleep(1500);
    dato('sin el permiso, a un aviso para dentro de 3 horas Android se permite retrasarlo ' + margen(lejos.id));
    ok(await cumple(() => /Que los avisos lleguen a su hora/.test(document.querySelector('#screen-home').innerText)), 'Inicio lo explica y ofrece el permiso', await E(() => document.querySelector('#screen-home').innerText.slice(0, 300)));
    captura('09-ofrece-hora-exacta');
    const sin = await tareaConHora('Sin permiso', 4, 0);
    await sleep(1500);
    dato('y a uno para dentro de 4 minutos, ' + margen(sin.id));
    await cerrada();
    dato('teléfono dormido: ' + duerme());
    const t1 = await sale(sin, 'due', 15 * 60000);
    ok(t1 !== null, 'sin el permiso, el aviso acaba saliendo con la app cerrada y el teléfono dormido', diagnostico(sin.id, t1));
    dato('sin el permiso de hora exacta, con el teléfono dormido, el aviso sale ' + (t1 === null ? 'más de 15 min tarde (o nunca)' : t1 + ' s después de su hora'));
    despierta();
    dato('recién despertado: ' + carga());
    await sleep(1500);

    // Con el permiso, desde la tarjeta de Inicio
    await abre();
    await toca('#screen-home .wn-card .btn', 'Permitir');
    await sleep(4000);
    captura('10-alarmas');
    ok(await pulsa(/switch_widget$|^android:id\/switch|Permitir|Allow/i), '«Permitir» abre el ajuste de Android', seVe());
    tecla(ATRAS);
    ok(await cumple(() => window.WhiderAndroid.exactAlarms() === 'granted' && !/Que los avisos lleguen a su hora/.test(document.querySelector('#screen-home').innerText)), 'al volver con el permiso dado, la app lo sabe y deja de pedirlo', await E(() => window.WhiderAndroid.exactAlarms()));
    dato('con el permiso, el margen del aviso de la cena pasa a ser ' + margen(lejos.id));
    await E(() => window.Whider.Settings.open('alerts'));
    await sleep(600);
    ok((await pagina('Avisos a la hora exacta')) === 'Permitidos', 'y Ajustes → Avisos también lo dice', await pagina('Avisos a la hora exacta'));
    await cierra();
    await sleep(500);

    // El aviso previo y el de la hora, con la app cerrada y el teléfono dormido
    const con = await tareaConHora('Sacar la basura', 3, 1);
    await sleep(1500);
    await cerrada();
    duerme();
    const previo = await sale(con, 'pre', 90000), justo = await sale(con, 'due', 90000);
    ok(previo !== null && previo < 15, 'con el permiso, el aviso previo sale a su hora con la app cerrada y el teléfono dormido', previo === null ? diagnostico(con.id, null) : previo + ' s tarde');
    ok(justo !== null && justo < 15, 'y el de la hora, también', justo === null ? diagnostico(con.id, null) : justo + ' s tarde');
    dato('con el permiso, los avisos salen ' + previo + ' y ' + justo + ' s después de su hora');
    despierta();
    dato('recién despertado: ' + carga());
    await sleep(1500);
    captura('12-aviso-al-encender');
    sh('cmd statusbar expand-notifications');
    await sleep(1500);
    captura('13-aviso');
    ok(await pulsa(/Sacar la basura/), 'están en las notificaciones del teléfono', seVe());
    const t2 = Date.now();
    if (!(await hasta(delante, 4000))) await pulsa(/Sacar la basura/, 4000);   // si Android las agrupa, el primer toque abre el grupo
    await conecta();
    ok((await lista()) && (await cumple(() => document.querySelector('.screen.active').id === 'screen-home')), 'al tocarlo se abre la app en Inicio');
    dato('del aviso a la app abierta: ' + (Date.now() - t2) + ' ms');
    ok(!(await estan('Sacar la basura', 'Cena', 'Sin permiso')).length, 'con sus tareas');
    // Al completarla, el aviso que quedaba puesto se quita
    await E((id) => { window.Whider.State.setDone(id, true); }, lejos.id);
    const t3 = Date.now(), quitado = await hasta(() => margen(lejos.id) === null, 8000, 300);
    ok(quitado, 'y al completar una tarea, se quita su aviso', margen(lejos.id) + ' · ' + JSON.stringify(await E((id) => ({ hecha: window.Whider.State.find(id).done, enviado: window.Whider.Notify.scheduled, oculta: document.hidden }), lejos.id).catch((e) => e.message)));
    if (quitado) dato('el aviso de la tarea completada se quita en ' + (Date.now() - t3) + ' ms');
    // Salir nada más crear una tarea, y que Android cierre la app en cuanto el aviso está puesto. Cuánto tarda en estarlo se
    // mide en el propio teléfono (/proc/uptime): con el emulado muy cargado, un margen fijo mediría lo lento que va él
    const proceso = pid();
    const prisa = await E(() => window.Whider.State.addTask({ text: 'Con prisa', date: window.Whider.U.today(), time: '23:57', warn: true }).id);
    const [sale1, puesto] = sh('input keyevent ' + INICIO + '; read a r < /proc/uptime; n=0; while [ $n -lt 200 ] && ! grep -q "' + prisa + ':due" ' + AVISOS + '; do n=$((n+1)); sleep 0.03; done; read b r < /proc/uptime; kill -9 ' + proceso + '; echo $a $b').split(' ').map(Number);
    const tardo = Math.round((puesto - sale1) * 1000);
    dato('al salir nada más crear una tarea, su aviso queda puesto a los ' + tardo + ' ms · ' + carga());
    await sleep(800);
    ok(tardo < 5000 && /hora exacta/.test(String(margen(prisa))), 'al salir nada más crear una tarea, su aviso queda puesto aunque Android cierre la app', String(margen(prisa)));
  },

  async negados() {
    // Quien dice que no a las notificaciones y luego cambia de idea
    instalada = '';
    await asegura();
    await toca('#fab');
    await abierto();
    escribe('Pagar el recibo hoy a las 23:41');
    const t0 = Date.now();
    ok(await cumple(() => /23:41$/.test(document.querySelector('.qa-input').value), 5000), 'el teclado entrega todo lo escrito', await E(() => document.querySelector('.qa-input').value));
    dato('el teclado de Google tarda ' + (Date.now() - t0) + ' ms en entregar lo último que se le manda');
    await toca('.sheet-layer.open .btn.primary', 'Añadir');
    ok(await cumple(() => window.Whider.State.tasks.some((t) => t.text === 'Pagar el recibo' && t.time === '23:41'), 3000), 'y la tarea queda a la hora escrita', await E(() => window.Whider.State.tasks.map((t) => t.text + ' ' + t.time)));
    ok(await pulsa(/permission_deny_button$/), 'al crear la primera tarea con hora, la app pide permiso para avisar', seVe());
    ok(await cumple(() => window.WhiderAndroid.getNotificationPermission() === 'denied' && /Notificaciones bloqueadas/.test(document.querySelector('#screen-home').innerText)), 'si se le dice que no, Inicio dice que están bloqueadas', await E(() => document.querySelector('#screen-home').innerText.slice(0, 400)));
    await cierra();
    await sleep(500);
    captura('14-bloqueadas');
    await toca('#screen-home .cell', 'Notificaciones bloqueadas');
    await sleep(2500);
    captura('15-ajustes-notificaciones');
    ok(!delante(), 'y al tocarlo se abren los ajustes de notificaciones de WHIDER', sh('dumpsys window | grep mCurrentFocus'));
    await pulsa(/main_switch|switch_text|Todas las notificaciones|All .*notifications/i);
    await sleep(3000);
    for (let i = 0; i < 3 && !delante(); i++) { tecla(ATRAS); await sleep(1500); }
    ok(await cumple(() => window.WhiderAndroid.getNotificationPermission() === 'granted' && !/Notificaciones bloqueadas/.test(document.querySelector('#screen-home').innerText)), 'al volver con ellas activadas, la app lo sabe', await E(() => window.WhiderAndroid.getNotificationPermission()));
  },

  async copias() {
    await asegura();
    await nueva('Para la copia', { notes: 'Con «eñes»' });
    await E(() => window.Whider.Settings.open('data'));
    await sleep(600);
    await toca('.sheet-layer.open .cell', 'Guardar una copia');
    const archivo = await hasta(() => sh('ls /sdcard/Download/WHIDER/*.json 2>/dev/null').split('\n').filter(Boolean).pop(), 10000, 700);
    const copia = archivo && quiza(() => JSON.parse(adb(['shell', 'cat "' + archivo + '"'])), null);
    ok(copia && copia.tasks.some((t) => t.text === 'Para la copia' && t.notes === 'Con «eñes»'), '«Guardar una copia» deja el archivo en Descargas, con todo', archivo);

    // Se borra la tarea y se recupera del archivo, con el selector de Android
    await E(() => { const S = window.Whider.State; S.removeTask(S.tasks.find((t) => t.text === 'Para la copia').id); });
    await sleep(600);
    await toca('.sheet-layer.open .cell', 'Recuperar una copia');
    await sleep(2000);
    captura('16-selector');
    const nombre = archivo ? path.basename(archivo) : 'whider-copia';
    const suyo = (n) => n.texto.startsWith(nombre.slice(0, 23)) || n.desc.startsWith(nombre.slice(0, 23));
    let tocado = await pulsa(suyo, 6000);
    if (!tocado) {
      dato('la copia no sale en «Reciente»: hay que ir a Descargas › WHIDER');
      await pulsa(/Mostrar raíces|Show roots/i, 4000);
      await pulsa(/^(Descargas|Downloads)$/, 4000);
      await pulsa(/^WHIDER$/, 4000);
      captura('17-selector-descargas');
      tocado = await pulsa(suyo, 6000);
    }
    ok(tocado, 'el selector de archivos de Android enseña la copia', seVe());
    await sleep(1200);
    ok(await cumple(() => /¿Recuperar la copia\?/.test((document.querySelector('.alert-layer.open') || document.head).innerText || ''), 8000), 'WHIDER dice qué tiene la copia y pregunta antes de recuperarla', await E(() => document.querySelector('#sheetRoot').innerText.slice(0, 300)));
    await toca('.alert-layer.open .btn', 'Recuperar');
    ok(await hasta(async () => !(await estan('Para la copia')).length, 8000), 'y al recuperarla vuelve lo borrado', await E(() => document.querySelector('#sheetRoot').innerText.slice(0, 300)));
    await cierra();

    // La copia automática del día
    const auto = await E(() => Promise.resolve(window.Whider.Backup.run(true)));
    const hechas = quiza(() => sh('ls /sdcard/Download/WHIDER/Copias'), '');
    ok(auto.ok && /whider-copia-auto-\d{4}-\d\d-\d\d\.json/.test(hechas), 'la copia automática queda en Descargas › WHIDER › Copias', { auto, hechas });
  },

  async fotos() {
    // Dos fotos de un solo color en la galería
    await asegura();
    sh('mkdir -p /sdcard/Pictures');
    const mira = () => quiza(() => sh('content call --uri content://media --method scan_volume --arg external_primary', 30000));
    [['verde', 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAATElEQVR42u3PQQkAAAgAsUts/6cRfAuDFVhNvwkICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIXBboq+BbNLLHNwAAAABJRU5ErkJggg=='], ['naranja', 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAATklEQVR42u3PQQkAAAgEsIttYnNcBN/CYAWWnbwWAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAYFLAX7n4Ty3dLq8AAAAAElFTkSuQmCC']].forEach(([nombre, datos]) => {
      const f = path.join(CAPTURAS, nombre + '.png');
      fs.writeFileSync(f, Buffer.from(datos, 'base64'));
      adb(['push', f, '/sdcard/Pictures/' + nombre + '.png']);
    });
    mira();
    await sleep(1500);
    await E(() => {
      const W = window.Whider;
      window.__pagina = W.Pages.create({ title: 'Con fotos', blocks: [W.Pages.block('p', 'Antes')] }).id;
      W.Notes.openPage(window.__pagina);
      // Qué le llega a la página, para saber dónde se queda una foto que no sale
      const llega = (window.__llega = []);
      ['change', 'cancel'].forEach((t) => document.addEventListener(t, (e) => {
        if (e.target.type === 'file') llega.push(t + ' ' + Array.from(e.target.files).map((f) => f.name + ' ' + f.type + ' ' + ficha(f)).join(', '));
      }, true));
      // Se le pregunta a una copia: preguntar al propio archivo cambia cómo lo lee después el navegador
      const ficha = (f) => {
        const d = new FormData();
        d.append('f', f, 'f');
        const c = d.get('f');
        return c.size + ' bytes de las ' + new Date(c.lastModified).toTimeString().slice(0, 8);
      };
      const lee = (f) => f.arrayBuffer().then((x) => 'se leen ' + x.byteLength + ' bytes', (e) => 'el navegador no la lee: ' + e.name + ', ' + ficha(f));
      const guarda = W.Files.add;
      W.Files.add = async function (f) {
        llega.push(await lee(f));
        if (window.__espera) {   // mientras tanto, el teléfono la retoca
          llega.push('espera');
          await window.__espera;
          window.__espera = null;
          llega.push(await lee(f));
        }
        return guarda.apply(this, arguments).then((r) => { llega.push('guardada'); return r; }, (e) => { llega.push('error ' + ((e && (e.code || e.message)) || e)); throw e; });
      };
      // Y qué contesta el almacén, si no la quiere
      const pone = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function () {
        const t = this.transaction;
        if (!t.visto) t.addEventListener('abort', () => llega.push('almacén: ' + (t.error ? t.error.name + ', ' + t.error.message : 'cancelado')));
        t.visto = true;
        return pone.apply(this, arguments);
      };
    });
    await sleep(900);
    /** Elige fotos en el selector de Android. Devuelve lo que se ha ido viendo y tocando */
    const elige = async (cuantas, confirmar) => {
      const visto = [];
      const fotos = await hasta(() => { const n = nodos().filter((x) => /(foto|photo|imagen|image|media).*\d|icon_thumbnail/i.test(x.desc + x.id)); return n.length >= cuantas && n; }, 12000, 500);
      if (!fotos) return { visto: ['no salen las fotos: ' + seVe()] };
      for (const f of fotos.slice(0, cuantas)) {
        sh(`input tap ${f.x} ${f.y}`);
        visto.push('toca «' + (f.desc || f.id) + '» ' + [f.x1, f.y1, f.x2, f.y2]);
        await sleep(700);
      }
      if (!confirmar) return { bien: true, visto };
      let hay = [];
      const boton = await hasta(() => { hay = nodos(); return hay.find((x) => /^(Añadir|Add|Listo|Done|Hecho|Seleccionar|Select)/i.test(x.texto || x.desc)); }, 8000, 400);
      visto.push('se ve: ' + hay.map((x) => x.texto || x.desc).filter(Boolean).join(' | ').slice(0, 260));
      if (boton) {
        captura('18b-elegidas');
        sh(`input tap ${boton.x} ${boton.y}`);
        visto.push('toca «' + (boton.texto || boton.desc) + '» ' + [boton.x1, boton.y1, boton.x2, boton.y2]);
      }
      return { bien: !!boton, visto };
    };
    const enPagina = () => E(() => window.Whider.Pages.content(window.__pagina).blocks.filter((b) => b.t === 'img').length);
    let van = 0;
    /** Una foto recién hecha, con la hora de ahora: el selector enseña primero la más nueva */
    const hecha = (nombre, de) => {
      const f = path.join(CAPTURAS, 'recien.png');
      fs.writeFileSync(f, fs.readFileSync(path.join(CAPTURAS, de)));
      adb(['push', f, '/sdcard/Pictures/' + nombre]);
      mira();
    };
    for (const [vez, cuantas] of [[1, 1], [2, 1], [3, 1], [4, 1], [5, 2]]) {
      await E(() => { window.__llega.length = 0; });
      hecha('foto-' + vez + '.png', vez % 2 ? 'verde.png' : 'naranja.png');
      await sleep(500);
      await toca('#screen-notes .pg-tool', 'Adjuntar');
      await sleep(400);
      await toca('.sheet-layer.open button', 'Fotos');
      await sleep(1500);
      if (vez === 1) captura('18-fotos');
      const t0 = Date.now(), r = await elige(cuantas, true);
      if (vez === 1) ok(r.bien, 'se abre el selector de fotos de Android', r.visto);
      van += cuantas;
      const sale = await cumple((n) => document.querySelectorAll('#screen-notes .bk-img-box.ready img').length === n && Array.from(document.querySelectorAll('#screen-notes .bk-img-box.ready img')).every((i) => i.complete && i.naturalWidth > 0), 15000, van);
      const llega = await E(() => window.__llega.slice());
      if (!ok(sale, (cuantas > 1 ? 'dos fotos elegidas a la vez salen en la página' : 'la foto elegida sale en la página') + ' (vez ' + vez + ')', { llega, visto: r.visto, enPagina: await enPagina(), delante: delante(), seVe: seVe().slice(0, 160) })) {
        captura('19-sin-foto-' + vez);
        van = await enPagina();
      } else dato('vez ' + vez + ': ' + llega.join(' · ') + ' · ' + (Date.now() - t0) + ' ms');
      await sleep(600);
    }
    captura('19-foto-puesta');
    // Una foto recién hecha que el teléfono retoca justo después de elegirla
    hecha('recien.png', 'verde.png');
    await sleep(1500);
    await E(() => { window.__llega.length = 0; window.__espera = new Promise((r) => { window.__sigue = r; }); });
    await toca('#screen-notes .pg-tool', 'Adjuntar');
    await sleep(400);
    await toca('.sheet-layer.open button', 'Fotos');
    await sleep(1500);
    const suya = await elige(1, true);
    await cumple(() => window.__llega.includes('espera'), 10000);
    hecha('recien.png', 'naranja.png');
    await sleep(700);
    await E(() => window.__sigue());
    const puesta = await cumple((n) => { const b = window.Whider.Pages.content(window.__pagina).blocks.filter((x) => x.t === 'img'); return b.length === n && b[n - 1].s > 0 && document.querySelectorAll('#screen-notes .bk-img-box.ready img').length === n; }, 12000, van + 1);
    ok(puesta, 'una foto que el teléfono retoca justo después de elegirla también sale en la página', { llega: await E(() => window.__llega.slice()), visto: suya.visto });
    dato('retocada: ' + (await E(() => window.__llega.join(' · ') + ' con ' + window.Whider.Pages.content(window.__pagina).blocks.filter((x) => x.t === 'img').pop().s + ' bytes')));
    if (puesta) van++;
    // La foto de perfil va por otro camino: el selector de una sola foto, sin botón de confirmar
    await E(() => { window.__llega.length = 0; window.Whider.Profile.edit(); });
    await sleep(700);
    await toca('.sheet-layer.open .photo-pick', '');
    await sleep(1500);
    const una = await elige(1, false);
    ok(await cumple(() => /^data:image/.test((document.querySelector('.sheet-layer.open .avatar.xl img') || {}).src || ''), 12000), 'la foto de perfil también se elige de la galería', { llega: await E(() => window.__llega.slice()), visto: una.visto, seVe: seVe().slice(0, 160) });
    await toca('.sheet-layer.open .cell-input');
    await abierto();
    escribe('Prueba');
    await cumple(() => document.querySelector('.sheet-layer.open .cell-input').value === 'Prueba', 5000);
    await toca('.sheet-layer.open .btn.primary', 'Guardar');
    await E(() => window.Whider.Router.go('home'));
    ok(await cumple(() => /^data:image/.test(window.Whider.State.getProfile().photo || '') && /^data:image/.test((document.querySelector('.screen.active [data-avatar] img, .topbar [data-avatar] img, [data-avatar] img') || {}).src || '')), 'y queda puesta', await E(() => String(window.Whider.State.getProfile().photo).slice(0, 40) + ' · ' + document.querySelectorAll('[data-avatar]').length + ' avatares'));
    captura('19c-perfil');
    // Y siguen ahí al volver a abrir la app
    sh('am force-stop ' + PKG);
    await abre();
    await E(() => window.Whider.Notes.openPage(window.Whider.Pages.all().find((m) => m.title === 'Con fotos').id));
    ok(await cumple((n) => document.querySelectorAll('#screen-notes .bk-img-box.ready img').length === n && Array.from(document.querySelectorAll('#screen-notes .bk-img-box.ready img')).every((i) => i.naturalWidth === 64), 15000, van), 'y al volver a abrir la app siguen todas en la página', await E(() => document.querySelector('#screen-notes').innerText.slice(0, 200)));
  },

  async compartir() {
    await asegura();
    const envia = "am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Ver https://example.com/entradas' -n " + PKG + '/.MainActivity';
    const llega = () => cumple(() => { const s = document.querySelector('.sheet-layer.open'); return s && Array.from(s.querySelectorAll('textarea, input')).map((x) => x.value).join('|').includes('https://example.com/entradas'); }, 12000);
    sh(envia);
    ok(await llega(), 'lo que se comparte desde otra app llega a una tarea nueva (app abierta)');
    captura('20-compartir');
    await cortes.forzar();
    sh(envia);
    await conecta();
    await lista();
    ok(await llega(), 'y también con la app cerrada');
    await cierra();
    // Los accesos directos del icono
    for (const [id, pantalla] of [['calendar', 'screen-calendar'], ['notes', 'screen-notes'], ['home', 'screen-home']]) {
      await cortes.forzar();
      await abre('--es open_screen ' + id);
      ok(await cumple((p) => document.querySelector('.screen.active').id === p, 10000, pantalla), 'el acceso directo «' + id + '» abre su sección con la app cerrada', await E(() => document.querySelector('.screen.active').id));
    }
    sh('am start -W -n ' + PKG + '/.MainActivity --es open_screen newtask');
    ok(await cumple(() => !!document.querySelector('.sheet-layer.open .qa-input')), 'y «Nueva tarea», la ventana para escribirla');
    // El menú de compartir de Android, desde la app
    await E(() => window.WhiderAndroid.shareText('Hola'));
    ok(await hasta(() => /chooser|resolver|intentresolver/i.test(sh('dumpsys window | grep mCurrentFocus')), 6000), 'compartir desde la app abre el menú de Android', sh('dumpsys window | grep mCurrentFocus'));
    tecla(ATRAS);
    await sleep(800);
  },

  /**
   * Copiar en WHIDER y pegar, como en cualquier app. La vista web de Android es más estricta con el portapapeles que un
   * navegador: se apunta qué deja usar, y después se mira lo que importa, que lo copiado se pueda pegar
   */
  async copiar() {
    await asegura();
    await E(() => {
      const W = window.Whider, B = W.Pages.block;
      W.State.addTask({ text: 'Comprar pan de pueblo', notes: 'En la plaza' });
      window.__pagina = W.Pages.create({ title: 'Para copiar', blocks: [B('p', 'Una linea suelta'), B('code', 'let total = 1'), B('table', '', { rows: [['Leche', '2'], ['Huevos', '12']] }), B('p', 'Ver <a href="https://example.com/entradas">las entradas</a> antes'), B('p', 'La ultima')] }).id;
      window.__avisos = [];
      new MutationObserver((l) => l.forEach((x) => x.addedNodes.forEach((n) => window.__avisos.push(n.textContent.trim())))).observe(document.getElementById('toastRoot'), { childList: true });
      document.addEventListener('click', () => {
        const c = navigator.clipboard, dice = (p) => p.then(() => 'deja', (e) => e.name + ': ' + e.message);
        if (!c) { window.__deja = 'no existe'; return; }
        dice(c.writeText('control')).then((w) => {
          window.__deja = 'copiar, ' + w + '; leer, no contesta';
          dice(c.readText()).then((r) => { window.__deja = 'copiar, ' + w + '; leer, ' + r; });
        });
      }, { once: true, capture: true });
    });
    await toca('.dock [data-go]', 'Tareas');
    await cumple(() => window.__deja && !/no contesta/.test(window.__deja), 5000);
    dato('navigator.clipboard, tras tocar la pantalla: ' + (await E(() => window.__deja)));

    // Desde Android 13, el sistema enseña unos segundos lo copiado abajo a la izquierda: se espera a que se quite para no tocarlo
    const sinTarjeta = () => hasta(() => !/ClipboardOverlay/.test(quiza(() => sh('dumpsys window windows'), '')), 12000, 700);
    /** Pega en una tarea nueva con el teclado del teléfono: con Ctrl V y, si no sale nada, con la tecla de pegar */
    let como = '';
    const pegado = async (antes) => {
      await E(() => { window.Whider.Router.go('home'); });
      await sleep(600);
      await sinTarjeta();
      await toca('#fab');
      await abierto();
      if (antes) await antes();
      const lee = () => E(() => document.querySelector('.sheet-layer.open .qa-input').value);
      let hay = '';
      for (const [n, f] of [['Ctrl V', () => sh('input keycombination 113 50')], ['la tecla de pegar', () => tecla('KEYCODE_PASTE')]]) {
        quiza(f);
        hay = await hasta(lee, 2500, 300);
        if (hay) { como = n; break; }
      }
      await E(() => { const c = document.querySelector('.sheet-layer.open .qa-input'); c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); });
      await cierra();
      await hasta(() => !teclado(), 5000);
      await sleep(700);
      return String(hay || '');
    };
    /** Copia con lo que se pasa y mira qué ha dicho la app y qué se pega */
    const copia = async (que, debe, dice, f) => {
      await E(() => { window.__avisos = []; });
      await f();
      await cumple(() => window.__avisos.length, 4000);
      const avisos = await E(() => window.__avisos.join(' · '));
      captura('copiar-' + que.replace(/\W+/g, '-').toLowerCase());
      await cierra();
      await sleep(500);
      const sale = await pegado();
      ok(debe.test(sale) && dice.test(avisos), que + ': se copia, la app lo dice y se puede pegar', { avisos, sale: sale.slice(0, 160) });
    };

    // Antes de nada, que pegar funcione: se escribe, se copia y se borra con el teclado
    const control = await pegado(async () => {
      escribe('Control');
      await sleep(400);
      ['113 29', '113 31'].forEach((k) => quiza(() => sh('input keycombination ' + k)));
      await sleep(400);
      tecla('KEYCODE_DEL');
      await sleep(400);
      await sinTarjeta();
    });
    dato('copiar y pegar con el teclado: «' + control + '»' + (como ? ', con ' + como : ''));

    await copia('«Copiar el texto» de una tarea', /pan de pueblo/, /Copiada/, async () => {
      await toca('.dock [data-go]', 'Tareas');
      await toca('#screen-tasks .smart', 'Todas');
      await toca('.screen.active li.task', 'Comprar pan de pueblo');
      await toca('.sheet-layer.open [aria-label="Más opciones de la tarea"]');
      await toca('.menu .menu-item', 'Copiar el texto');
    });
    const pagina = async () => {
      await E(() => { window.Whider.Router.go('notes'); window.Whider.Notes.openPage(window.__pagina); });
      await sleep(900);
    };
    await copia('«Copiar el código»', /let total = 1/, /Copiado/, async () => {
      await pagina();
      await toca('#screen-notes .bk-copy');
    });
    await copia('«Copiar la tabla»', /Leche[^]*12/, /Tabla copiada/, async () => {
      await pagina();
      await toca('#screen-notes .bk-cell', 'Leche');
      await sleep(900);
      await toca('#screen-notes [title="Opciones de la tabla"]');
      await toca('.menu .menu-item', 'Copiar la tabla');
    });
    await copia('«Copiar» de un bloque', /^Una linea suelta$/, /Bloque copiado/, async () => {
      await pagina();
      await toca('#screen-notes .bk-text', 'Una linea suelta');
      await abierto();
      await toca('.kb-bar.show .kb-btn[aria-label^="Opciones del bloque"]');
      await toca('.menu .menu-item', 'Copiar');
    });
    await copia('«Copiar el contenido» de la página', /Una linea suelta[^]*La ultima/, /Contenido copiado/, async () => {
      await pagina();
      await toca('#screen-notes .pg-acts [aria-label="Más opciones"]');
      await toca('.menu .menu-item', 'Copiar el contenido');
    });

    // «Pegar debajo» de un bloque pone lo último que se ha copiado, sea en el Cuaderno o en otro sitio
    await pegado(async () => {
      escribe('De otro sitio');
      await sleep(400);
      ['113 29', '113 31'].forEach((k) => quiza(() => sh('input keycombination ' + k)));
      await sleep(400);
      tecla('KEYCODE_DEL');
      await sleep(400);
      await sinTarjeta();
    });
    await pagina();
    await toca('#screen-notes .bk-text', 'La ultima');
    await abierto();
    await toca('.kb-bar.show .kb-btn[aria-label^="Opciones del bloque"]');
    await toca('.menu .menu-item', 'Pegar debajo');
    await sleep(1200);
    captura('copiar-pegar-debajo');
    const hay = await E(() => window.Whider.Pages.content(window.__pagina).blocks.map((b) => window.Whider.Pages.plain(b.x || '').trim()).filter(Boolean));
    ok(hay[hay.length - 1] === 'De otro sitio', '«Pegar debajo» pone lo último copiado, aunque no sea del Cuaderno', { hay, avisos: await E(() => window.__avisos) });

    // Un enlace de la página se abre en el navegador al tocarlo
    const navegador = quiza(() => sh('cmd package resolve-activity --brief -a android.intent.action.VIEW -d https://example.com/entradas | tail -n 1'), '');
    dato('los enlaces los abre ' + navegador);
    await pagina();
    await toca('#screen-notes .bk-text a', 'las entradas', 8000, 900);
    await sleep(800);
    const elegido = await E(() => ({ texto: String(getSelection()), enCurso: document.activeElement.isContentEditable }));
    captura('copiar-enlace-mantenido');
    ok(delante() && /entradas/.test(elegido.texto) && elegido.enCurso, 'manteniendo pulsado un enlace se elige su texto, para poder cambiarlo', elegido);
    await pagina();
    await toca('#screen-notes .bk-text a', 'las entradas');
    const seAbre = await hasta(() => !delante() && /act=android\.intent\.action\.VIEW [^}]*dat=https:\/\/example\.com/.test(sh('dumpsys activity activities')), 10000, 500);
    if (/\//.test(navegador)) ok(seAbre, 'un enlace del Cuaderno se abre en el navegador al tocarlo', sh('dumpsys window | grep mCurrentFocus').trim());
    captura('copiar-enlace');
  },

  async pantalla() {
    await asegura();
    const cabe = () => E(() => ({ ancho: innerWidth, alto: innerHeight, sobra: document.documentElement.scrollWidth - innerWidth }));
    // Con el permiso ya dado: si no, al crear la tarea Android lo pide y su ventana oscurece la pantalla
    sh('pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS');
    await toca('#fab');
    await abierto();
    escribe('A medias');
    sh('settings put system accelerometer_rotation 0');
    sh('settings put system user_rotation 1');
    const t0 = Date.now();
    await cumple(() => innerWidth > innerHeight, 10000);
    // Con el teclado puesto queda muy poca pantalla: la línea que se escribe tiene que verse
    const seVio = await hasta(async () => teclado() && (await linea()).ve && (await E(() => innerHeight)) < 260, 12000);
    const t = Object.assign(await cabe(), { teclado: teclado(), linea: await linea(), segundos: (Date.now() - t0) / 1000 });
    captura('21-girado');
    ok(t.ancho > t.alto && t.sobra <= 0, 'al girar el teléfono, la pantalla se coloca a lo ancho sin que sobre nada', t);
    ok(seVio, 'con el teléfono girado y el teclado abierto se ve la línea que se escribe', t);
    dato('girado: ' + JSON.stringify(t));
    ok(await E(() => document.querySelector('.qa-input') && document.querySelector('.qa-input').value === 'A medias'), 'y no se pierde lo que se estaba escribiendo');
    await toca('.sheet-layer.open .sheet-foot .btn', 'Añadir');
    ok(await cumple(() => window.Whider.State.tasks.some((x) => x.text === 'A medias')), 'girado, el botón «Añadir» está a mano y crea la tarea');
    sh('settings put system user_rotation 0');
    await sleep(2000);
    await cierra();

    // La cámara dentro de la pantalla (la imita el propio Android): queda arriba y, con el teléfono girado, a un lado.
    // La app se aparta de ella, y una sola vez: ya lo hace Android, y la página no puede volver a sumar ese margen
    const RECORTE = 'com.android.internal.display.cutout.emulation.tall';
    sh('cmd overlay enable ' + RECORTE + ' || true');
    await sleep(4000);
    const corte = Math.max(...(/cutout DisplayCutout\{insets=Rect\((\d+), (\d+) - (\d+), (\d+)\)/.exec(sh('dumpsys display')) || [0, 0]).slice(1).map(Number));
    dato('cámara imitada: ' + corte + ' px de alto');
    if (corte > 0) {
      await cortes.forzar();
      await abre();
      const [corto, largo] = sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number).sort((x, y) => x - y);
      for (const [giro, como, libre] of [
        [0, 'arriba', (v) => v.screenY >= corte && v.screenX === 0 && v.width === corto],
        [1, 'a la izquierda', (v) => v.screenX >= corte && v.screenX + v.width <= largo],
        [3, 'a la derecha', (v) => v.screenX + v.width <= largo - corte]
      ]) {
        sh('settings put system user_rotation ' + giro);
        await cumple((g) => (innerWidth > innerHeight) === !!g, 10000, giro);
        await sleep(1200);
        const v = JSON.parse((await paginas()).find((x) => /appassets/.test(x.url)).description);
        const p = await E(() => {
          const d = document.createElement('div');
          d.style.cssText = 'position:fixed;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
          document.body.append(d);
          const margen = getComputedStyle(d).padding;
          d.remove();
          return { margen, sobra: document.documentElement.scrollWidth - innerWidth };
        });
        captura('21-camara-' + giro);
        ok(libre(v) && p.margen === '0px' && p.sobra <= 0, 'con la cámara ' + como + ', no tapa nada y el margen no se repite', { v, p, corte });
      }
      sh('settings put system user_rotation 0');
    }
    sh('cmd overlay disable ' + RECORTE + ' || true');
    await sleep(4000);
    await cortes.forzar();
    await abre();

    // Las barras del sistema, a juego con el tema de la app
    for (const tema of ['light', 'dark']) {
      await E((t) => window.Whider.State.setSetting('theme', t), tema);
      const t0 = Date.now();
      await sleep(1200);
      const [an, al] = sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
      const clara = (c) => c[0] + c[1] + c[2] > 600;
      // El teléfono emulado dibuja sin tarjeta gráfica y a veces va con retraso: se espera a que lo pinte, y se dice cuánto
      let barras = {};
      const bien = await hasta(() => {
        barras = { arriba: color(Math.round(an * 0.45), 6), abajo: color(Math.round(an * 0.12), al - 8) };
        return Object.values(barras).every((c) => clara(c) === (tema === 'light'));
      }, 10000, 400);
      if (Date.now() - t0 > 4000) dato('tema ' + tema + ': la pantalla ha tardado ' + (Date.now() - t0) + ' ms en cambiar');
      captura('22-tema-' + tema);
      ok(!!bien, 'tema ' + tema + ': la barra de arriba y la de abajo, del mismo color que la app', barras);
      const v = JSON.parse((await paginas()).find((x) => /appassets/.test(x.url)).description);
      ok(v.screenY > 0 && v.screenY + v.height < al, 'tema ' + tema + ': nada queda debajo de las barras del sistema', v);
    }

    // Letra grande en los ajustes del teléfono: en una instalación nueva, la app la tiene en cuenta
    sh('settings put system font_scale 1.3');
    await sleep(1500);
    instala('nueva', true);
    await abre();
    await cumple(() => window.Whider.Onboarding.isOpen() && !document.querySelector('#splash:not(.hide):not([hidden])'));
    await sleep(1500);
    const grande = await E(() => ({ escala: window.WhiderAndroid.fontScale(), texto: getComputedStyle(document.documentElement).fontSize, ajuste: window.Whider.State.settings.textSize || window.Whider.State.settings.fontSize || '' }));
    captura('23-letra-grande');
    const g = await cabe();
    ok(grande.escala > 1.2 && g.sobra <= 0, 'con la letra del teléfono grande, cabe todo', { grande, g });
    dato('letra del teléfono al 130 %: ' + JSON.stringify(grande));
    sh('settings put system font_scale 1.0');
    await sleep(1200);
  },

  async memoria() {
    await asegura();
    await nueva('Antes de que se cierre la web');
    await sleep(900);
    const antes = await foto();
    // Android cierra el proceso que pinta la web, con la app a la vista
    const r = sh("ps -A -o PID,NAME | grep -i 'sandboxed_process' | head -1").trim().split(/\s+/)[0];
    if (ok(!!r, 'la web se pinta en su propio proceso')) {
      sh('kill -9 ' + r);
      await sleep(2500);
      await conecta();
      ok((await lista()) && igual(await foto(), antes), 'si Android cierra el proceso de la web, la app se rehace sola y con todo');
    }
    for (const nivel of ['RUNNING_CRITICAL', 'COMPLETE']) quiza(() => sh('am send-trim-memory ' + PKG + ' ' + nivel));
    await sleep(500);
    ok(pid() && (await lista()), 'aguanta los avisos de falta de memoria');

    // Con muchos datos: abrir, y lo que cuesta guardar
    const crear = [];
    for (let desde = 0; desde < 1500; desde += 250) {
      crear.push(await E((desde) => {
        const W = window.Whider, hoy = W.U.today(), t0 = performance.now();
        for (let i = desde; i < desde + 250; i++) W.State.addTask({ text: 'Tarea número ' + i, date: W.U.addDays(hoy, (i % 60) - 10), notes: i % 5 ? '' : 'Una nota algo más larga para que ocupe '.repeat(6) });
        return Math.round((performance.now() - t0) / 250 * 10) / 10;
      }, desde));
    }
    dato('crear una tarea, con 250 más cada vez: ' + crear.join(', ') + ' ms');
    await E(() => {
      const W = window.Whider;
      for (let i = 0; i < 150; i++) W.Pages.create({ title: 'Página ' + i, blocks: Array.from({ length: 12 }, (_, j) => W.Pages.block('p', 'Párrafo ' + j + ' de la página ' + i + ', con texto suficiente para parecerse a una de verdad. '.repeat(2))) });
    });
    await sleep(5000);
    const guardar = await E(() => {
      const t = [];
      const uno = window.Whider.State.tasks[0];
      const antes = window.WhiderAndroid.storeSetMany;
      let puente = 0;
      try { window.WhiderAndroid.storeSetMany = (j) => { const a = performance.now(); const r = antes.call(window.WhiderAndroid, j); puente = Math.max(puente, performance.now() - a); return r; }; } catch (e) { /* no se deja medir */ }
      for (let i = 0; i < 5; i++) { const a = performance.now(); window.Whider.State.updateTask(uno.id, { text: 'Cambiada ' + i }); window.Whider.State.flush(); t.push(Math.round(performance.now() - a)); }
      return { ms: t, puente: Math.round(puente), bytes: Object.keys(localStorage).reduce((n, k) => n + localStorage.getItem(k).length, 0) };
    });
    dato('con 1.500 tareas y 150 páginas (' + Math.round(guardar.bytes / 1024) + ' KB), guardar un cambio cuesta ' + guardar.ms.join(', ') + ' ms');
    ok(Math.min(...guardar.ms) < 400, 'guardar un cambio con muchos datos no se nota', guardar);
    const tiempos = [];
    for (let i = 0; i < 3; i++) {
      await sleep(1500);
      await cortes.forzar();
      await sleep(1200);
      tiempos.push(await abre());
    }
    dato('abrir con todos esos datos: ' + tiempos.join(', ') + ' ms');
    const mem = quiza(() => sh('dumpsys meminfo ' + PKG).match(/TOTAL PSS:\s+(\d+)/)[1], 0);
    dato('memoria de la app: ' + Math.round(mem / 1024) + ' MB');
    ok((await E(() => window.Whider.State.tasks.length)) >= 1500, 'y no falta ninguna tarea');
  },

  async widget() {
    instalada = '';
    await asegura();
    await nueva('Regar las plantas', { date: await E(() => window.Whider.U.today()) });
    await sleep(1500);
    tecla(INICIO);
    await sleep(1500);
    const [an, al] = sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
    sh(`input swipe ${an / 2} ${Math.round(al * 0.42)} ${an / 2} ${Math.round(al * 0.42)} 1300`);
    await sleep(1200);
    if (!ok(await pulsa(/^Widgets$/i, 8000), 'el menú de la pantalla de inicio ofrece los widgets', seVe())) return;
    await sleep(2000);
    // En la lista de widgets, WHIDER sale por su nombre y, al tocarlo, se despliega por debajo
    const busca = async (f, veces) => {
      for (let i = 0; i < veces; i++) {
        const n = nodos().find(f);
        if (n) return n;
        sh(`input swipe ${an / 2} ${Math.round(al * 0.8)} ${an / 2} ${Math.round(al * 0.45)} 400`);
        await sleep(900);
      }
      return null;
    };
    const w = await busca((n) => n.texto === 'WHIDER', 12);
    captura('24-widgets');
    if (!ok(w, 'WHIDER está en la lista de widgets', seVe())) return;
    sh(`input tap ${w.x} ${w.y}`);
    await sleep(1500);
    const vista = await busca((n) => /^WHIDER · (Hoy|Today)$/.test(n.texto) && n.y2 < al * 0.9, 4);
    captura('25-widget-elegir');
    if (!ok(vista, 'y enseña cómo es, con su nombre', seVe())) return;
    sh(`input tap ${vista.x} ${vista.y}`);
    await sleep(1200);
    // En los lanzadores sin botón, se mantiene pulsado y se suelta en la pantalla
    if (!(await pulsa(/^(Añadir|Add)\b/i, 5000))) sh(`input draganddrop ${vista.x} ${vista.y - 200} ${an / 2} ${Math.round(al * 0.35)} 2500`);
    await sleep(2500);
    tecla(INICIO);
    await sleep(1500);
    captura('26-widget');
    const puesto = nodos();
    if (!ok(puesto.some((n) => /Regar las plantas/.test(n.texto)), 'el widget enseña la tarea de hoy', puesto.map((n) => n.texto || n.desc).filter(Boolean).join(' | ').slice(0, 500))) return;
    // Completarla desde el widget, con la app cerrada
    quiza(() => sh('am kill ' + PKG));
    await sleep(1000);
    ok(await pulsa(/Marcar como hecha.*Regar las plantas/), 'tiene su círculo para completarla');
    await sleep(1200);
    captura('27-widget-hecha');
    await abre();
    ok(await cumple(() => { const t = window.Whider.State.tasks.find((x) => x.text === 'Regar las plantas'); return t && t.done; }), 'y al abrir la app está completada');
    // El círculo también la desmarca. Su descripción lleva el nombre de la tarea: para abrirla se busca el texto
    tecla(INICIO);
    await sleep(1200);
    ok(await pulsa(/Marcar como pendiente.*Regar las plantas/, 8000), 'en el widget queda tachada, y su círculo la desmarca', seVe());
    ok(await pulsa((n) => n.texto === 'Regar las plantas', 8000), 'su nombre se puede tocar', seVe());
    await conecta();
    ok(await cumple(() => !!document.querySelector('.sheet-layer.open') && /Regar las plantas/.test(Array.from(document.querySelectorAll('.sheet-layer.open textarea, .sheet-layer.open input')).map((x) => x.value).join('|') + document.querySelector('.sheet-layer.open').innerText), 12000), 'y abre la tarea', seVe());
    ok(await cumple(() => { const t = window.Whider.State.tasks.find((x) => x.text === 'Regar las plantas'); return t && !t.done; }), 'que vuelve a estar pendiente');

    // WHIDER en inglés con el teléfono en español: los textos que pone Android tienen que ir con la app
    await cierra();
    await sleep(500);
    await E(() => window.Whider.Settings.open());
    await sleep(600);
    await toca('.sheet-layer.open .cell', 'Idioma');
    await toca('.menu-item', 'English');
    await sleep(900);
    await lista();
    tecla(INICIO);
    await sleep(2000);
    const ingles = nativos();
    captura('27b-widget-ingles');
    ok(ingles.widget === 'Today' && ingles.avisos === 'Task reminders', 'con WHIDER en inglés, el widget y los avisos del teléfono también están en inglés', ingles);
    instalada = '';   // la siguiente parte empieza en español
  },

  async reinicio() {
    await asegura();
    sh('pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS');
    sh('appops set ' + PKG + ' SCHEDULE_EXACT_ALARM allow');
    await nueva('Escrita antes de reiniciar');
    const t = await tareaConHora('Aviso tras reiniciar', 5, 0);
    await sleep(2500);
    tecla(INICIO);
    await sleep(1500);
    adb(['reboot']);
    await sleep(8000);
    await arranca();
    dato('encendido ' + Math.round((t.cuando - Date.now()) / 1000) + ' s antes de la hora del aviso');
    const tarde = await sale(t, 'due', 120000);
    ok(tarde !== null, 'el aviso sale después de reiniciar el teléfono, sin abrir la app', diagnostico(t.id, tarde));
    if (tarde !== null) dato('tras reiniciar, el aviso sale ' + tarde + ' s después de su hora');
    captura('28-tras-reiniciar');
    await abre();
    ok(!(await estan('Escrita antes de reiniciar', 'Aviso tras reiniciar')).length, 'y no se pierde nada al reiniciar');
  },

  async traslado() {
    // Cambiar de teléfono: Google guarda los datos de la app y los devuelve en la instalación nueva
    instalada = '';
    await asegura();
    await E(() => {
      const W = window.Whider;
      W.State.addTask({ text: 'Del teléfono de antes', date: W.U.today(), time: '23:45', notes: 'Con «eñes»', warn: true });
      W.State.setSetting('theme', 'light');
      W.Pages.create({ title: 'Página de antes', blocks: [W.Pages.block('p', 'Texto de la página')] });
    });
    await sleep(1500);
    const antes = await foto();
    tecla(INICIO);
    await sleep(1500);
    // Como dice la guía de Android: se copia, se quita la app y, al instalarla de nuevo, el sistema devuelve los datos
    sh('bmgr enable true');
    const elige = quiza(() => sh('bmgr transport com.android.localtransport/.LocalTransport'), '');
    sh("settings put secure backup_local_transport_parameters 'is_encrypted=true'");
    const copia = quiza(() => sh('bmgr backupnow ' + PKG, 180000), '');
    if (!ok(/com\.whider\.app with result: Success/.test(copia), 'Android puede guardar una copia de los datos de WHIDER', elige + ' · ' + copia.slice(-300))) return;
    quiza(() => sh('logcat -c'));
    instala('nueva', true);
    await sleep(6000);
    dato('al instalarla en el teléfono nuevo: ' + quiza(() => sh('logcat -d -v brief -s BackupManagerService LocalTransport RestoreEngine BackupRestoreController | grep -iE "restor|whider"'), '?').replace(/\s+/g, ' ').slice(-900));
    await abre();
    const despues = await foto();
    ok(igual(antes, despues), 'en el teléfono nuevo están las tareas, las páginas y el tema', { antes, despues });
    ok(!(await E(() => window.Whider.Onboarding.isOpen())), 'sin volver a empezar');
    await nueva('Ya en el nuevo');
    await sleep(600);
    await cortes.forzar();
    await sleep(900);
    await abre();
    ok(!(await estan('Ya en el nuevo', 'Del teléfono de antes')).length, 'y lo que se añade después se guarda como siempre');
  },

  /**
   * Escribir nada más salir el teclado: ¿se pierden letras? Lo mismo con «Nueva tarea» y con un campo sin nada de WHIDER (en un
   * marco, con su propio documento), para saber de quién es: con el teléfono tranquilo, muy cargado, con el teclado recién
   * arrancado, al cambiar un ajuste justo antes y al despertar el teléfono
   */
  async letras() {
    await asegura();
    const prepara = async () => {
      await E(() => {
        if (document.getElementById('control')) return;
        const f = document.createElement('iframe');
        f.id = 'control';
        f.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:99999;background:#fff;display:none';
        f.srcdoc = '<button style="position:fixed;left:20px;top:80px;width:200px;height:60px">Abrir</button><textarea style="position:fixed;left:20px;top:160px;width:300px;height:80px;font-size:16px"></textarea>';
        f.onload = () => {
          const d = f.contentDocument;
          d.querySelector('button').onclick = () => setTimeout(() => d.querySelector('textarea').focus(), 380);
        };
        document.body.appendChild(f);
      });
      await cumple(() => !!document.getElementById('control').contentDocument.querySelector('textarea'));
    };
    const frase = 'Sacar la basura hoy a las 23:28';
    const valor = () => E(() => {
      const f = document.getElementById('control'), i = f.style.display ? document.querySelector('.qa-input') : f.contentDocument.querySelector('textarea');
      return i ? i.value : null;
    });
    /** Abre el campo, escribe y devuelve si ha quedado escrito todo */
    const una = async (control, antes) => {
      await prepara();
      await E((control) => {
        const f = document.getElementById('control');
        f.style.display = control ? '' : 'none';
        if (control) { f.contentDocument.activeElement.blur(); f.contentDocument.querySelector('textarea').value = ''; }
      }, control);
      await registra('control');
      await sleep(700);
      if (antes) await antes();
      const desde = sh('date +%T');
      if (control) {
        const v = JSON.parse((await paginas()).find((x) => /appassets/.test(x.url)).description || '{}'), dpr = await E(() => devicePixelRatio);
        sh(`input tap ${Math.round((v.screenX || 0) + 120 * dpr)} ${Math.round((v.screenY || 0) + 110 * dpr)}`);
        await sleep(450);
      } else await toca('#fab');
      const listo = await abierto();
      await E(() => window.__apunta('SE ESCRIBE'));
      escribe(frase);
      await hasta(async () => (await valor()) === frase, 6000);
      const queda = await valor();
      if (queda !== frase) {
        dato((control ? 'campo sin nada' : 'WHIDER') + (listo ? '' : ' (sin teclado)') + ': «' + queda + '» · ' + conexiones(desde) + ' · ' + (await registro()));
      }
      if (control) await E(() => { document.getElementById('control').contentDocument.activeElement.blur(); });
      else if (await E(() => !!document.querySelector('.sheet-layer.open .btn.primary'))) await toca('.sheet-layer.open .btn.primary', 'Añadir');
      await hasta(() => !teclado(), 5000);
      await sleep(600);
      return queda === frase;
    };
    /** El teclado de Google, cerrado del todo: el siguiente toque lo encuentra arrancando */
    const suyo = sh('settings get secure default_input_method').split('/')[0];
    const reciente = async () => { quiza(() => sh('kill -9 $(pidof ' + suyo + ')')); await sleep(150); };
    let previo = 0;
    const ajuste = () => E((n) => { window.Whider.State.setSetting('remindBefore', n); }, (previo = previo ? 0 : 1));
    const situaciones = [
      ['con el teléfono tranquilo', 10, null],
      ['con el teclado recién arrancado', 10, reciente],
      ['al cambiar un ajuste justo antes', 10, ajuste],
      ['con el teléfono muy cargado', 10, null]
    ];
    for (const [como, veces, antes] of situaciones) {
      if (/cargado/.test(como)) sh('for i in 1 2 3; do (timeout 400 yes >/dev/null 2>&1 &); done');
      for (const control of [false, true]) {
        let bien = 0;
        for (let i = 0; i < veces; i++) if (await una(control, antes)) bien++;
        dato(como + ', ' + (control ? 'un campo sin nada de WHIDER' : '«Nueva tarea»') + ' recibe la frase entera ' + bien + ' de ' + veces + ' veces');
      }
    }
    quiza(() => sh('pkill -x yes'));
    // Al despertar el teléfono después de un rato en reposo, con la app cerrada
    for (const control of [false, true]) {
      let bien = 0;
      for (let i = 0; i < 3; i++) {
        await cerrada();
        duerme();
        await sleep(45000);
        despierta();
        await sleep(1500);
        await abre();
        if (await una(control)) bien++;
      }
      dato('al despertar el teléfono, ' + (control ? 'un campo sin nada de WHIDER' : '«Nueva tarea»') + ' recibe la frase entera ' + bien + ' de 3 veces');
    }
  },

  async mono() {
    // 4.000 toques al azar: que no se cierre ni se quede colgada
    await asegura();
    const s = quiza(() => sh('monkey -p ' + PKG + ' -s 7 --throttle 60 --pct-syskeys 0 --pct-appswitch 3 --pct-anyevent 0 --kill-process-after-error 4000 2>&1 | tail -20', 600000), 'el mono no ha terminado');
    ok(/Events injected: 4000/.test(s) && !/CRASH|NOT RESPONDING/.test(s), 'aguanta 4.000 toques al azar', s.slice(-400));
    tecla(INICIO);
    // Los toques al azar llegan también a los ajustes rápidos del teléfono (ahorro de batería, modo avión…): como estaba
    sh('cmd statusbar collapse; cmd connectivity airplane-mode disable; cmd power set-mode 0; cmd notification set_dnd off; svc wifi enable; svc data enable; settings put system user_rotation 0');
    await cortes.forzar();
    await abre();
    const e = await E(() => (window.Whider.Errors ? window.Whider.Errors.list() : []).map((x) => x.m || x.message || String(x)));
    ok(!e.length, 'y sin errores en la app', e);
  },

  async real() {
    // La que se descarga la gente, con sus cuentas de verdad: hasta donde se puede llegar sin una
    instala('real', true);
    ok(!/DEBUGGABLE/.test(sh('dumpsys package ' + PKG + ' | grep -i flags')), 'no está marcada como depurable', sh('dumpsys package ' + PKG + ' | grep -i flags').slice(0, 300));
    dato('abrir por primera vez la app que se descarga: ' + (await abre()) + ' ms');
    await sleep(1500);
    captura('30-entrar');
    const botones = await E(() => Array.from(document.querySelectorAll('.provider-btn')).filter((b) => !b.hidden).map((b) => b.innerText.trim()));
    ok(botones.some((b) => /Google/.test(b)) && botones.some((b) => /Microsoft/.test(b)), 'la pantalla para entrar ofrece sus cuentas', botones);
    await toca('.provider-btn', 'Google');
    await sleep(6000);
    captura('31-google');
    const g = await E(() => ({ error: (document.querySelector('.auth-error.show') || {}).innerText || '', esperando: !!document.querySelector('.provider-btn.loading') }));
    dato('Google, en un teléfono sin cuentas: ' + (g.error ? '«' + g.error.replace(/\s+/g, ' ') + '»' : 'se abre ' + sh('dumpsys window | grep mCurrentFocus').replace(/.*u0 |\}.*/g, '')));
    if (!g.error) {
      dato('en pantalla: ' + seVe().slice(0, 200));
      for (let i = 0; i < 4 && (i === 0 || !delante()); i++) { tecla(ATRAS); await sleep(2500); }
      if (!delante()) await abre();
    }
    ok(await cumple(() => !document.querySelector('.provider-btn.loading'), 15000), 'y al volver sin elegir cuenta, los botones se pueden usar', await E(() => document.querySelector('.screen.active, body').innerText.slice(0, 200)));
    await toca('.provider-btn', 'Microsoft');
    const fuera = await hasta(() => !delante(), 10000);
    await sleep(4000);
    captura('32-microsoft');
    ok(fuera, 'Microsoft se abre en una pestaña del navegador', sh('dumpsys window | grep mCurrentFocus'));
    for (let i = 0; i < 4 && !delante(); i++) { tecla(ATRAS); await sleep(2000); }
    if (!delante()) await abre();
    ok(await cumple(() => !document.querySelector('.provider-btn.loading'), 20000), 'y al cerrarla sin entrar se puede volver a intentar');
    // Sin conexión
    sh('cmd connectivity airplane-mode enable');
    await sleep(2500);
    await cortes.forzar();
    dato('abrir sin conexión: ' + (await abre()) + ' ms');
    await toca('.provider-btn', 'Google');
    ok(await cumple(() => /conexi/i.test((document.querySelector('.auth-error.show') || {}).innerText || ''), 8000), 'sin conexión, la app se abre y explica que hace falta para entrar', { dice: await E(() => (document.querySelector('.auth-error') || {}).innerText), enLinea: await E(() => navigator.onLine), delante: sh('dumpsys window | grep mCurrentFocus') });
    captura('33-sin-conexion');
    sh('cmd connectivity airplane-mode disable');
    await sleep(1500);
  }
};

/* ---------- Ayudas de algunas partes ---------- */
/**
 * Una tarea con hora dentro de unos minutos, como la crea una persona: con el «+» y escribiendo cuándo. «antes» son los
 * minutos del recordatorio previo. Devuelve su id y a qué hora tiene que sonar cada aviso.
 */
async function tareaConHora(texto, minutos, antes, enlace) {
  await cierra();
  await sleep(400);
  const h = await E((minutos) => {
    const d = new Date(Date.now() + minutos * 60000), dos = (n) => String(n).padStart(2, '0');
    if (d.getSeconds() > 20) d.setMinutes(d.getMinutes() + 1);
    d.setSeconds(0, 0);
    return { cuando: d.getTime(), hora: dos(d.getHours()) + ':' + dos(d.getMinutes()), hoy: d.getDate() === new Date().getDate() };
  }, minutos);
  if (!h.hoy) throw new Error('a estas horas la tarea caería en mañana');
  await E((antes) => { window.Whider.State.setSetting('remindBefore', antes); }, antes);
  await registra();
  const desde = sh('date +%T');
  await toca('#fab');
  await abierto();
  await E(() => window.__apunta('SE ESCRIBE'));
  if (!(await escribeEn('.qa-input', texto + (enlace || ' hoy a las ') + h.hora))) throw new Error('el teclado no ha escrito la tarea: ' + (await E(() => document.querySelector('.qa-input').value)) + ' · el teclado, conectado: ' + conexiones(desde) + ' · la página: ' + (await registro()));
  await toca('.sheet-layer.open .btn.primary', 'Añadir');
  const t = await cumple((texto, antes) => {
    const S = window.Whider.State, x = S.tasks.find((y) => y.text === texto);
    if (x) S.updateTask(x.id, { remindBefore: antes });
    return x && { id: x.id, avisa: x.warn, hora: x.time };
  }, 6000, texto, antes);
  if (!t || !t.avisa || t.hora !== h.hora) throw new Error('la tarea no se ha creado con su aviso: ' + JSON.stringify(t));
  await cierra();
  return { id: t.id, cuando: h.cuando, antes: antes };
}
/**
 * Mantener pulsado un mensaje de un chat: Android lo avisa (`contextmenu`) a su hora, con el dedo puesto. El menú sale una sola vez,
 * sigue ahí al levantar el dedo y se puede elegir en él. Los mensajes los pone la prueba: en estos teléfonos no hay nube
 */
async function menuDeUnMensaje() {
  await E(chatSinNube, [{ by: 'otra', text: '¿Compras tú el pan?' }, { by: 'yo', text: 'Voy ahora' }]);
  await E(() => {
    const W = window.Whider, abre = W.Menu.open;
    let t0 = 0;
    window.__menus = 0;
    window.__aviso = '';
    W.Menu.open = function () { window.__menus++; return abre.apply(this, arguments); };
    window.addEventListener('touchstart', (e) => { t0 = e.timeStamp; }, true);
    window.addEventListener('contextmenu', (e) => { window.__aviso += Math.round(e.timeStamp - t0) + ' ms, a .' + e.target.className + ' '; }, true);
  });
  await toca('[data-mid="m0"] .ct-bubble', '', 8000, 1400);
  const m = await E(() => ({ sale: window.__menus, aviso: window.__aviso, hay: Array.from(document.querySelectorAll('.menu-layer.open .menu-item')).map((x) => x.innerText.trim()) }));
  dato('al mantener pulsado, Android avisa a los ' + (m.aviso || '(no avisa)'));
  ok(m.sale === 1 && m.hay.includes('Responder'), 'manteniendo pulsado un mensaje de un chat, su menú sale una vez y ahí sigue', m);
  if (m.hay.length) await toca('.menu-layer.open .menu-item', 'Responder');
  ok(await cumple(() => /Compras tú el pan/.test(document.querySelector('.ct-compose-host').innerText), 4000), 'y se puede elegir «Responder»');
  // Con más mensajes de los que caben: al abrir el chat y con el teclado fuera se ve el último, por encima del campo
  // (sin la respuesta a medias: al volver al chat, el campo la recuperaría con el teclado fuera)
  await hasta(teclado, 5000);
  await sleep(700);
  await toca('.ct-replybar button');
  ok(await cumple(() => !document.querySelector('.ct-replybar'), 4000), 'y con su ✕ se deja de responder');
  await E(() => { document.activeElement.blur(); window.Whider.Router.go('home'); });
  const foco = () => E(() => { const e = document.activeElement; return [e.tagName, e.className, 'alto ' + innerHeight, document.querySelector('.screen.active').id, document.querySelector('.ct-replybar') ? 'con la respuesta a medias' : 'sin respuesta'].join(' · '); });
  if (!(await hasta(() => !teclado(), 6000))) dato('en Inicio el teclado sigue fuera: ' + (await foco()));
  await E(chatSinNube, Array.from({ length: 40 }, (_, i) => ({ by: i % 3 ? 'otra' : 'yo', text: 'Mensaje ' + (i + 1) })));
  const ultimo = () => E(() => {
    const l = document.querySelector('.ct-msgs').getBoundingClientRect(), c = document.querySelector('.ct-input').getBoundingClientRect();
    const v = Array.from(document.querySelectorAll('.ct-bubble')).filter((n) => { const r = n.getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= Math.min(l.bottom, c.top) + 1; });
    return { ultimo: v.length ? v[v.length - 1].querySelector('.ct-text').textContent : '', campo: c.bottom <= innerHeight + 1, alto: innerHeight };
  });
  await sleep(1200);
  const al = await ultimo();
  if (teclado()) dato('al abrir el chat de 40 mensajes el teclado está fuera: ' + (await foco()));
  await toca('.ct-input');
  await cumple((h) => innerHeight < h - 120, 8000, al.alto);
  await sleep(900);
  const con = await ultimo();
  dato('en un chat de 40 mensajes: ' + JSON.stringify({ al, con }));
  ok(al.ultimo === 'Mensaje 40', 'un chat largo se abre por el último mensaje, entero', al);
  ok(con.alto < al.alto - 120 && con.ultimo === 'Mensaje 40' && con.campo, 'y al escribir, con el teclado fuera, se siguen viendo el último mensaje y el campo', con);
  await E(() => { location.reload(); });
  await sleep(1500);
  await lista();
}
/** Cierra la app como lo hace Android cuando necesita memoria: se queda detrás y termina su proceso */
async function cerrada() {
  tecla(INICIO);
  await sleep(2500);
  quiza(() => sh('am kill ' + PKG));
  if (!(await hasta(() => !pid(), 5000))) sh('kill -9 ' + pid());
}
/** Espera a que salga el aviso en las notificaciones del teléfono. Devuelve cuántos segundos tarde, o null si no sale */
async function sale(t, cual, margen) {
  const hora = t.cuando - (cual === 'pre' ? t.antes * 60000 : 0), etiqueta = 'whider-' + t.id + ':' + cual;
  const esta = () => sh('dumpsys notification --noredact').split('NotificationRecord(').some((r) => r.includes('pkg=' + PKG) && r.includes(etiqueta));
  if (Date.now() < hora - 3000 && esta()) throw new Error('el aviso ha salido antes de su hora');
  const si = await hasta(esta, hora - Date.now() + margen, 1000);
  return si ? Math.max(0, Math.round((Date.now() - hora) / 1000)) : null;
}
/** Las alarmas que WHIDER tiene puestas en Android, con el retraso que el sistema se permite en cada una */
function alarmas() {
  const l = [];
  for (const b of quiza(() => sh('dumpsys alarm'), '').split(/\n(?=\s*(?:RTC|ELAPSED)\w* #\d+: )/)) {
    if (!b.includes(PKG)) continue;
    const m = /origWhen=(\d{4}-\d\d-\d\d [\d:]+)/.exec(b), v = /window=(\S+)/.exec(b);
    if (m && v) l.push({ hora: m[1].slice(11), margen: v[1] });
  }
  return l;
}
/** El retraso que Android se permite en el aviso de una tarea (null: no tiene alarma puesta) */
function margen(id) {
  const lista = JSON.parse((quiza(() => sh('cat ' + AVISOS), '').match(/name="list">([^<]*)</) || ['', '[]'])[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  const a = lista.find((x) => x.key === id + ':due');
  if (!a) return null;
  const hora = sh('date -d @' + Math.round(a.at / 1000) + ' +%H:%M:%S');
  const puesta = alarmas().find((x) => x.hora === hora);
  return puesta ? (puesta.margen === '0' ? 'nada (hora exacta)' : 'hasta ' + puesta.margen.replace(/^\+/, '').replace(/0s0ms$|0ms$/, '')) : 'sin alarma';
}
/** Por qué no ha salido un aviso (undefined si ha salido: preguntarle al teléfono puede fallar, y entonces no hace falta) */
const diagnostico = (id, tarde) => tarde !== null ? undefined : JSON.stringify({
  ahora: quiza(() => sh('date +%H:%M:%S'), '?'), alarmas: alarmas(), margen: quiza(() => margen(id), '?'), proceso: pid(),
  permiso: quiza(() => sh('appops get ' + PKG + ' SCHEDULE_EXACT_ALARM'), ''),
  registro: quiza(() => sh('logcat -d -v time | grep -iE "whider|ReminderReceiver" | tail -8', 30000), '')
}).slice(0, 1500);
/** Busca las teclas del teclado de Google probando a tocarlas y devuelve cómo escribir con ellas */
async function teclas(campo) {
  const lee = () => E((s) => { const e = document.querySelector(s); return e ? (e.value !== undefined ? e.value : e.innerText) : null; }, campo);
  const [an, al] = sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
  const arriba = await abierto();
  if (!arriba) return null;
  const paso = Math.round((al - arriba) / 14);
  const filas = {}, leidas = [];
  const vacia = await lee();
  // La primera columna: q en la fila de arriba y a en la siguiente (encima está la de iconos, que abre otros menús)
  for (let y = arriba + Math.round(paso * 2.2); y < al - paso * 4 && !(filas.q && filas.a && filas.a.cierra); y += Math.round(paso * 0.7)) {
    sh(`input tap ${Math.round(an * 0.05)} ${y}`);
    await sleep(350);
    const t = String(await lee()).slice(String(vacia).length).trim().toLowerCase().slice(-1);
    leidas.push(y + ' ' + (t || '-'));
    if (t === 'q' || t === 'a') (filas[t] = filas[t] || { ys: [] }).ys.push(y);
    else if (filas.a) filas.a.cierra = true;
    if (t) { tecla('KEYCODE_DEL'); await sleep(200); }
  }
  if (!filas.q || !filas.a) {
    dato('el teclado empieza en ' + arriba + ' de ' + al + '; al tocar: ' + leidas.join(' · '));
    return null;
  }
  const media = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  const y1 = media(filas.q.ys), alto = media(filas.a.ys) - y1, tecl = {};
  'qwertyuiop'.split('').forEach((c, i) => { tecl[c] = [an * (0.05 + i * 0.1), y1]; });
  'asdfghjklñ'.split('').forEach((c, i) => { tecl[c] = [an * (0.05 + i * 0.1), y1 + alto]; });
  'zxcvbnm'.split('').forEach((c, i) => { tecl[c] = [an * (0.2 + i * 0.1), y1 + alto * 2]; });
  while (String(await lee()).trim().length > String(vacia).trim().length) { tecla('KEYCODE_DEL'); await sleep(150); }
  return async (texto) => {
    for (const c of texto) { sh(`input tap ${Math.round(tecl[c][0])} ${Math.round(tecl[c][1])}`); await sleep(260); }
    await sleep(500);
  };
}
/** Espera a que el teléfono esté encendido y lo deja sin animaciones ni bloqueo */
let sistema = '';
/** Al ponerse en su idioma, el sistema se reinicia por dentro: se espera a que lleve un rato seguido funcionando */
async function firme() {
  let desde = Date.now();
  const bien = await hasta(() => {
    const p = quiza(() => sh('pidof system_server'), '');
    const dice = p && quiza(() => sh('getprop sys.boot_completed; pm path android; dumpsys window | grep mCurrentFocus', 20000), '');
    if (p !== sistema || !/^1\npackage:[^]*mCurrentFocus=Window/.test(dice || '')) { sistema = p; desde = Date.now(); return false; }
    return Date.now() - desde > 20000;
  }, 300000, 2000);
  if (!bien) throw new Error('el teléfono no termina de encenderse');
}
async function arranca() {
  adb(['wait-for-device'], 300000);
  await hasta(() => sh('getprop sys.boot_completed') === '1', 300000, 1000);
  quiza(() => adb(['root']));
  await firme();
  ['window_animation_scale', 'transition_animation_scale'].forEach((k) => sh('settings put global ' + k + ' 0'));
  sh('settings put global hide_error_dialogs 1');
  sh('settings put secure show_ime_with_hard_keyboard 1');
  sh('svc power stayon true');
  quiza(() => sh('wm dismiss-keyguard'));
  sh('logcat -G 16M');
  web = null;
}

(async () => {
  setTimeout(() => { ok(false, 'ha tardado más de 35 minutos'); termina(); }, 2100000).unref();
  await arranca();
  dato('Android ' + sh('getprop ro.build.version.release') + ' (API ' + sh('getprop ro.build.version.sdk') + ') · ' + sh('getprop ro.product.model') + ' · ' + sh('getprop persist.sys.locale') + ' · ' + sh('wm size').replace(/.*: /, '') + ' · WebView ' + (quiza(() => sh('dumpsys webviewupdate | grep "Current WebView"').match(/[\d.]{8,}/)[0], '?')));
  for (const nombre of Object.keys(partes)) {
    if (SOLO.length ? !SOLO.includes(nombre) : /^(antiguo|titulo|primera|quienpide)$/.test(nombre)) continue;
    parteActual = nombre;
    const t0 = Date.now();
    apunta('== ' + nombre);
    try {
      await partes[nombre]();
    } catch (e) {
      ok(false, 'no se ha podido terminar', e.message + ' · ' + quiza(() => seVe(), ''));
      dato(carga());
      instalada = '';   // la siguiente parte empieza con la app recién instalada
      quiza(() => tecla(INICIO));
    }
    cuelgues();
    dato(Math.round((Date.now() - t0) / 1000) + ' s');
  }
  // Lo que haya apuntado Android en todo el rato
  parteActual = 'registro';
  const log = quiza(() => sh('logcat -d -v brief', 60000), '');
  const caidas = log.split('\n').filter((l) => /FATAL EXCEPTION|ANR in com\.whider/.test(l));
  const nuestras = caidas.length ? log.split('\n').filter((l) => /AndroidRuntime.*(Process: com\.whider|whider)|ANR in com\.whider/.test(l)) : [];
  ok(!nuestras.length, 'Android no ha apuntado ningún cierre inesperado de WHIDER', nuestras.slice(0, 6));
  // «ANR in Window{…» es lo que apunta antes de decir de qué app es la ventana: no es otra app
  const otras = [...new Set([...log.matchAll(/ANR in (\S+)/g)].map((m) => m[1]))].filter((x) => !x.startsWith(PKG) && !x.startsWith('Window{'));
  if (otras.length) dato('otras apps del teléfono que han dejado de responder: ' + otras.join(', '));
  const js = [].concat(...errores);
  ok(!js.length, 'ni un error de JavaScript', js.slice(0, 4));
  fs.writeFileSync(path.join(CAPTURAS, 'registro.txt'), log);
  termina();
})().catch((e) => { ok(false, e.message); termina(); });
