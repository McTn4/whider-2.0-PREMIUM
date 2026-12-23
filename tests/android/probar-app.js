/**
 * Prueba la app en un Android de verdad (el emulador de .github/workflows/android-prueba.yml), como la usa una persona:
 * toques en la pantalla, el teclado de Google, los permisos y los selectores del sistema, avisos con la app cerrada, el
 * widget, cortes a la fuerza, una actualización y un reinicio del teléfono.
 *
 *   node tests/android/probar-app.js <carpeta con anterior.apk, nueva.apk y real.apk>
 *
 * Los APK los prepara tests/android/preparar-apk.sh. PARTES=avisos,widget prueba solo esas partes. El teléfono se maneja
 * con adb; lo que hay dentro de la app se mira por el protocolo de depuración de Chromium (tools/cdp.js), que en las
 * imágenes de desarrollo de Android está siempre abierto.
 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { conectar } = require('../../tools/cdp.js');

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
  apunta((c ? 'OK   ' : 'FAIL ') + l);
  if (!c) fallos.push(parteActual + ': ' + l);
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
  const n = await hasta(() => nodos().find((x) => encaja(x, regla)), ms || 12000, 500);
  if (!n) return null;
  sh(largo ? `input swipe ${n.x} ${n.y} ${n.x} ${n.y} 1200` : `input tap ${n.x} ${n.y}`);
  await sleep(900);
  return n;
}

/* ---------- La web de dentro ---------- */
let web = null;
const errores = [];
const paginas = async () => (await fetch('http://127.0.0.1:' + PUERTO + '/json/list')).json();
async function conecta() {
  if (web) quiza(() => web.cierra());
  web = null;
  const bien = await hasta(async () => {
    const p = pid();
    if (!p) return false;
    adb(['forward', 'tcp:' + PUERTO, 'localabstract:webview_devtools_remote_' + p]);
    const pagina = (await paginas()).find((x) => x.type === 'page' && /appassets\.androidplatform\.net/.test(x.url));
    if (!pagina) return false;
    web = await conectar(pagina.webSocketDebuggerUrl);
    return true;
  }, 60000);
  if (!bien) throw new Error('la app no enseña su página · en pantalla: ' + seVe());
  const suya = web;
  const n = errores.push([]) - 1;
  errores[n] = suya.errores;
}
const lista = () => hasta(() => web.evalua(() => !!(window.Whider && window.Whider.State && document.documentElement.classList.contains('ready') && document.querySelector('.screen.active'))), 30000);
/** Abre la app como al tocar su icono. Devuelve los milisegundos hasta que se puede usar */
async function abre(extra) {
  const t0 = Date.now();
  sh('am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ' + PKG + '/.MainActivity ' + (extra || ''));
  await conecta();
  if (!(await lista())) throw new Error('la app no termina de abrirse');
  return Date.now() - t0;
}
const E = (f, ...datos) => web.evalua(f, ...datos);
const cumple = (f, ms, ...datos) => hasta(() => web.evalua(f, ...datos), ms || 10000);

/** Toca algo de la app con el dedo: se busca su sitio, se comprueba que nada lo tapa y se toca ahí la pantalla */
async function toca(sel, texto, ms) {
  let motivo = '';
  const p = await hasta(async () => {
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
    motivo = r.motivo || '';
    return r.motivo ? null : r;
  }, ms || 8000);
  if (!p) throw new Error('no se puede tocar «' + (texto || sel) + '»: ' + motivo);
  const v = JSON.parse((await paginas()).find((x) => /appassets/.test(x.url)).description || '{}');
  sh(`input tap ${Math.round((v.screenX || 0) + p.x)} ${Math.round((v.screenY || 0) + p.y)}`);
  await sleep(450);
}
const teclado = () => {
  const d = sh('dumpsys input_method');
  return /mInputShown=/.test(d) ? /mInputShown=true/.test(d) : /isVisible=true/.test(quiza(() => sh('dumpsys window InputMethod'), ''));
};

/* ---------- Instalar y dejarla lista ---------- */
let instalada = '';
function instala(cual, limpia) {
  if (limpia) quiza(() => adb(['uninstall', PKG]));
  adb(['install', '-r', path.join(APKS, cual + '.apk')], 180000);
  instalada = cual;
}
/** La versión nueva, abierta y con la presentación vista */
async function asegura() {
  if (instalada !== 'nueva') instala('nueva', true);
  if (!pid() || !web || !web.abierta() || !/mCurrentFocus.*com\.whider\.app/.test(sh('dumpsys window | grep mCurrentFocus'))) await abre();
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
  async anterior() {
    // La versión publicada, con datos, y encima la nueva: como le pasará a quien ya la tiene
    instala('anterior', true);
    await abre();
    await toca('#onboardingRoot .nav-btn', 'Omitir');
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
    for (const como of ['forzar', 'deslizar']) {
      await nueva('Justo antes de ' + como);
      await sleep(1500);
      await cortes[como]();
      await sleep(1000);
      await abre();
      const faltan = await estan('Justo antes de ' + como);
      dato('la versión anterior, al ' + como + ' tras un cambio: ' + (faltan.length ? 'se pierde lo último' : 'no se pierde nada'));
      await sleep(6000);
    }
    const antes = await foto();
    await sleep(1500);
    instala('nueva');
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
    await sleep(800);
    captura('01-presentacion');
    ok(await E(() => window.Whider.I18n.lang === 'es' && window.Whider.Onboarding.isOpen()), 'la primera vez sale la presentación, en el idioma del teléfono', await E(() => window.Whider.I18n.lang + ' ' + navigator.language));
    await toca('#onboardingRoot .btn.primary', 'Continuar');
    await toca('#onboardingRoot .ob-input');
    ok(await hasta(teclado, 5000), 'al tocar el nombre sale el teclado');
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
    await toca('#fab');
    ok(await hasta(teclado, 5000), 'el «+» abre la tarea nueva con el teclado puesto');
    escribe('Llamar al taller hoy a las 23:40 !!');
    await sleep(500);
    captura('05-tarea-nueva');
    const cabe = await E(() => ['.qa-input', '.sheet-layer.open .btn.primary'].map((s) => document.querySelector(s).getBoundingClientRect()).every((r) => r.top >= 0 && r.bottom <= innerHeight + 1));
    ok(cabe, 'el campo y «Añadir» quedan por encima del teclado');
    await toca('.sheet-layer.open .btn.primary', 'Añadir');
    const t = await cumple(() => { const x = window.Whider.State.tasks.find((y) => y.text === 'Llamar al taller'); return x && { fecha: x.date === window.Whider.U.today(), hora: x.time, importante: x.highlight === 'purple' }; });
    ok(t && t.fecha && t.hora === '23:40' && t.importante, 'entiende el día, la hora y la importancia, y guarda la tarea', t || (await foto()).tareas);
    await E(() => document.querySelectorAll('.sheet-layer.open .circle-btn').forEach((b) => b.click()));

    // Las teclas del teclado de Google, una a una: escribe por composición, que es lo que más se atraganta en Android
    await sleep(700);
    await toca('#fab');
    await hasta(teclado, 5000);
    const letras = await teclas('.qa-input');
    if (ok(!!letras, 'se encuentran las teclas del teclado de Google', seVe())) {
      await letras('sol');
      const visto = await E(() => document.querySelector('.qa-input').value);
      ok(/^sol\s?$/i.test(visto), 'las teclas del teclado escriben lo que tocan', visto);
      captura('06-teclado');
      await toca('.sheet-layer.open .btn.primary', 'Añadir');
      ok(await cumple(() => window.Whider.State.tasks.some((x) => /^sol$/i.test(x.text))), 'y se guarda sin perder la última letra', await E(() => window.Whider.State.tasks.map((x) => x.text)));
    }
    await E(() => document.querySelectorAll('.sheet-layer.open .circle-btn').forEach((b) => b.click()));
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
    await hasta(teclado, 5000);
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
    tecla(ATRAS);
    await hasta(() => !teclado(), 4000);
    tecla(ATRAS);
    ok(await cumple(() => !document.querySelector('#screen-notes h1.pg-title') && /Viaje/.test(document.querySelector('#screen-notes').innerText)), 'Atrás cierra el teclado y vuelve a la lista, con la página nueva', await E(() => document.querySelector('.screen.active').innerText.slice(0, 200)));
  },

  async atras() {
    await asegura();
    await toca('.dock [data-go]', 'Tareas');
    await toca('#fab');
    await hasta(teclado, 5000);
    tecla(ATRAS);
    await sleep(600);
    ok(!teclado() && (await E(() => !!document.querySelector('.sheet-layer.open'))), 'Atrás cierra primero el teclado');
    tecla(ATRAS);
    ok(await cumple(() => !document.querySelector('.sheet-layer.open')), 'después, la ventana abierta');
    ok(await E(() => document.querySelector('.screen.active').id === 'screen-tasks'), 'sin moverse de sección');
    tecla(ATRAS);
    ok(await cumple(() => document.querySelector('.screen.active').id === 'screen-home'), 'después vuelve a Inicio', await E(() => document.querySelector('.screen.active').id));
    tecla(ATRAS);
    ok(await hasta(() => !/com\.whider\.app/.test(sh('dumpsys window | grep mCurrentFocus')), 6000), 'y desde Inicio sale de la app');
    dato('volver a abrirla después de salir: ' + (await abre()) + ' ms');

    // Con los gestos (así vienen los móviles nuevos): deslizar desde el borde
    sh('cmd overlay enable com.android.internal.systemui.navbar.gestural');
    await sleep(2500);
    await lista();
    await toca('#fab');
    await hasta(teclado, 5000);
    tecla(ATRAS);
    await sleep(700);
    const alto = +sh('wm size').match(/x(\d+)/)[1];
    sh(`input swipe 2 ${alto * 0.35} 500 ${alto * 0.35} 180`);
    ok(await cumple(() => !document.querySelector('.sheet-layer.open')), 'el gesto de deslizar desde el borde también cierra la ventana');
    ok(/com\.whider\.app/.test(sh('dumpsys window | grep mCurrentFocus')), 'sin salir de la app');
    captura('08-gestos');
  },

  async cortes() {
    // El sistema corta la app poco después de un cambio: al volver tiene que estar todo
    await asegura();
    await E(() => window.Whider.State.setSetting('theme', 'dark'));
    await sleep(8000);
    let n = 0;
    for (const como of ['forzar', 'matar', 'deslizar']) {
      for (const espera of [1500, 600]) {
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
        ok(f.tareas.some((t) => t.startsWith(texto)) && f.paginas.includes(texto + '|Texto de la ' + n) && f.tema === (n % 2 ? 'light' : 'dark'), 'tras ' + como + ', ' + espera + ' ms después de un cambio, está todo', f);
        await sleep(6500);
      }
    }
    ok(!(await estan(...[1, 2, 3, 4, 5, 6].map((i) => 'Última ' + i + ' «ñ» 🥐'))).length, 'y siguen todas las anteriores');
  },

  async avisos() {
    await asegura();
    sh('pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS');
    // El permiso de «Alarmas y recordatorios», desde los ajustes de la app
    await E(() => window.Whider.Settings.open('alerts'));
    await sleep(600);
    ok(await E(() => /Avisos a la hora exacta\s*Sin permiso/.test(document.querySelector('.sheet-layer.open').innerText)), 'Ajustes → Avisos dice que falta el permiso de hora exacta');
    await toca('.sheet-layer.open .cell', 'Avisos a la hora exacta');
    await sleep(1500);
    captura('09-alarmas');
    ok(await pulsa(/switch_widget$|^android:id\/switch|Permitir|Allow/i), 'se abre el ajuste de Android para permitirlo', seVe());
    tecla(ATRAS);
    await sleep(3200);
    ok(await E(() => window.WhiderAndroid.exactAlarms() === 'granted' && /Avisos a la hora exacta\s*Permitidos/.test((document.querySelector('.sheet-layer.open') || document.body).innerText)), 'al volver, la app dice que está permitido', await E(() => window.WhiderAndroid.exactAlarms()));
    await E(() => document.querySelectorAll('.sheet-layer.open .circle-btn').forEach((b) => b.click()));

    // Un aviso con la app cerrada
    const cuando = await avisoDentroDe('Sacar la basura', 2);
    await sleep(1500);
    tecla(INICIO);
    await sleep(2500);
    quiza(() => sh('am kill ' + PKG));
    if (await hasta(() => !pid(), 5000)) dato('Android cierra la app, que estaba detrás');
    else sh('kill -9 ' + pid());
    const sale = await hasta(() => aviso('Sacar la basura'), cuando - Date.now() + 90000, 1000);
    const tarde = Math.round((Date.now() - cuando) / 1000);
    ok(sale && tarde < 30, 'el aviso sale con la app cerrada, a su hora', sale ? tarde + ' s tarde' : 'no ha salido');
    if (sale) dato('el aviso sale ' + tarde + ' s después de su hora');
    sh('cmd statusbar expand-notifications');
    await sleep(1500);
    captura('10-aviso');
    ok(await pulsa(/Sacar la basura/), 'está en las notificaciones del teléfono', seVe());
    await conecta();
    ok((await lista()) && (await cumple(() => document.querySelector('.screen.active').id === 'screen-home')), 'al tocarlo se abre la app en Inicio');
    ok(!(await estan('Sacar la basura')).length, 'con su tarea');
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
    captura('11-selector');
    const nombre = archivo ? path.basename(archivo) : 'whider';
    let tocado = await pulsa(new RegExp('^' + nombre.replace(/[.()]/g, '\\$&').slice(0, 24)), 6000);
    if (!tocado) {
      await pulsa(/Mostrar raíces|Show roots/i, 4000);
      await pulsa(/^(Descargas|Downloads)$/, 4000);
      await pulsa(/^WHIDER$/, 4000);
      tocado = await pulsa(new RegExp('^' + nombre.replace(/[.()]/g, '\\$&').slice(0, 24)), 6000);
    }
    ok(tocado, 'el selector de archivos de Android enseña la copia', seVe());
    await sleep(1200);
    const boton = await cumple(() => { const b = Array.from(document.querySelectorAll('.sheet-layer.open .btn, .sheet-layer.open .cell')).filter((x) => /^(Recuperar|Juntar|Aceptar)/.test(x.innerText.trim())).pop(); return b ? b.innerText.trim() : ''; }, 5000);
    if (boton) await toca('.sheet-layer.open .btn, .sheet-layer.open .cell', boton);
    ok(await hasta(async () => !(await estan('Para la copia')).length, 8000), 'y al recuperarla vuelve lo borrado', await E(() => document.querySelector('#sheetRoot').innerText.slice(0, 300)));
    await E(() => document.querySelectorAll('.sheet-layer.open .circle-btn').forEach((b) => b.click()));

    // La copia automática del día
    const auto = await E(() => Promise.resolve(window.Whider.Backup.run(true)));
    const hechas = quiza(() => sh('ls /sdcard/Download/WHIDER/Copias'), '');
    ok(auto.ok && /whider-copia-auto-\d{4}-\d\d-\d\d\.json/.test(hechas), 'la copia automática queda en Descargas › WHIDER › Copias', { auto, hechas });
  },

  async fotos() {
    await asegura();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC', 'base64');
    fs.writeFileSync(path.join(CAPTURAS, 'foto-de-prueba.png'), png);
    sh('mkdir -p /sdcard/Pictures');
    adb(['push', path.join(CAPTURAS, 'foto-de-prueba.png'), '/sdcard/Pictures/foto-de-prueba.png']);
    quiza(() => sh('content call --uri content://media --method scan_volume --arg external_primary', 30000));
    await sleep(1500);
    await E(() => { const W = window.Whider; const m = W.Pages.create({ title: 'Con foto', blocks: [W.Pages.block('p', 'Antes')] }); W.Router.go('notes'); W.Screens.notes.open(m.id || m); });
    await sleep(900);
    await toca('#screen-notes .pg-tool', 'Adjuntar');
    await sleep(700);
    await toca('.sheet-layer.open button', 'Fotos');
    await sleep(2500);
    captura('12-fotos');
    const f = await pulsa(/(foto|photo|imagen|image|media).*\d|icon_thumbnail/i, 8000);
    if (ok(f, 'se abre el selector de fotos de Android', seVe())) {
      await pulsa(/^(Añadir|Add|Listo|Done|Hecho|Seleccionar|Select)/i, 5000);
      ok(await cumple(() => !!document.querySelector('#screen-notes img, #screen-notes .bk-file, #screen-notes .bk-image'), 12000), 'y la foto elegida sale en la página', await E(() => document.querySelector('#screen-notes').innerText.slice(0, 200)));
      await sleep(800);
      captura('13-foto-puesta');
    }
  },

  async compartir() {
    await asegura();
    const envia = "am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Ver https://example.com/entradas' -n " + PKG + '/.MainActivity';
    const llega = () => cumple(() => { const s = document.querySelector('.sheet-layer.open'); return s && Array.from(s.querySelectorAll('textarea, input')).map((x) => x.value).join('|').includes('https://example.com/entradas'); }, 12000);
    sh(envia);
    ok(await llega(), 'lo que se comparte desde otra app llega a una tarea nueva (app abierta)');
    captura('14-compartir');
    await cortes.forzar();
    sh(envia);
    await conecta();
    await lista();
    ok(await llega(), 'y también con la app cerrada');
    await E(() => document.querySelectorAll('.sheet-layer.open .circle-btn').forEach((b) => b.click()));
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

  async pantalla() {
    await asegura();
    const cabe = () => E(() => ({ ancho: innerWidth, alto: innerHeight, sobra: document.documentElement.scrollWidth - innerWidth }));
    await toca('#fab');
    await hasta(teclado, 5000);
    escribe('A medias');
    sh('settings put system accelerometer_rotation 0');
    sh('settings put system user_rotation 1');
    await sleep(2500);
    const t = await cabe();
    captura('15-girado');
    ok(t.ancho > t.alto && t.sobra <= 0, 'al girar el teléfono, la pantalla se coloca a lo ancho sin que sobre nada', t);
    ok(await E(() => document.querySelector('.qa-input') && document.querySelector('.qa-input').value === 'A medias'), 'y no se pierde lo que se estaba escribiendo');
    sh('settings put system user_rotation 0');
    await sleep(2000);
    await E(() => document.querySelectorAll('.sheet-layer.open .circle-btn').forEach((b) => b.click()));

    // Las barras del sistema, a juego con el tema de la app
    for (const tema of ['light', 'dark']) {
      await E((t) => window.Whider.State.setSetting('theme', t), tema);
      await sleep(1200);
      const [an, al] = sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
      const arriba = color(Math.round(an * 0.45), 6), abajo = color(Math.round(an * 0.12), al - 8);
      const clara = (c) => c[0] + c[1] + c[2] > 600;
      captura('16-tema-' + tema);
      ok(clara(arriba) === (tema === 'light') && clara(abajo) === (tema === 'light'), 'tema ' + tema + ': la barra de arriba y la de abajo, del mismo color que la app', { arriba, abajo });
      const v = JSON.parse((await paginas()).find((x) => /appassets/.test(x.url)).description);
      ok(v.screenY > 0 && v.screenY + v.height < al, 'tema ' + tema + ': nada queda debajo de las barras del sistema', v);
    }

    // Letra grande en los ajustes del teléfono: en una instalación nueva, la app la tiene en cuenta
    sh('settings put system font_scale 1.3');
    await sleep(1500);
    instala('nueva', true);
    await abre();
    await sleep(700);
    const grande = await E(() => ({ escala: window.WhiderAndroid.fontScale(), texto: getComputedStyle(document.documentElement).fontSize, ajuste: window.Whider.State.settings.textSize || window.Whider.State.settings.fontSize || '' }));
    captura('17-letra-grande');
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
    await E(() => {
      const W = window.Whider, hoy = W.U.today();
      for (let i = 0; i < 1500; i++) W.State.addTask({ text: 'Tarea número ' + i, date: W.U.addDays(hoy, (i % 60) - 10), notes: i % 5 ? '' : 'Una nota algo más larga para que ocupe '.repeat(6) });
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
    // En la lista de widgets, WHIDER sale por su nombre
    let w = null;
    for (let i = 0; i < 12 && !w; i++) {
      w = nodos().find((n) => /^WHIDER/.test(n.texto) || /^WHIDER/.test(n.desc));
      if (!w) { sh(`input swipe ${an / 2} ${al * 0.8} ${an / 2} ${al * 0.4} 300`); await sleep(900); }
    }
    captura('18-widgets');
    if (!ok(w, 'WHIDER está en la lista de widgets', seVe())) return;
    sh(`input tap ${w.x} ${w.y}`);
    await sleep(1800);
    captura('19-widget-elegir');
    const vista = nodos().find((n) => n.y > w.y && (/Hoy|widget/i.test(n.desc) || /Hoy/.test(n.texto)));
    if (vista) sh(`input tap ${vista.x} ${vista.y}`);
    await sleep(1200);
    if (!(await pulsa(/^(Añadir|Add)$/i, 5000)) && vista) {
      // En los lanzadores sin botón, se mantiene pulsado y se suelta en la pantalla
      sh(`input draganddrop ${vista.x} ${vista.y} ${an / 2} ${Math.round(al * 0.35)} 2500`);
    }
    await sleep(2500);
    tecla(INICIO);
    await sleep(1500);
    captura('20-widget');
    const puesto = nodos();
    if (!ok(puesto.some((n) => /Regar las plantas/.test(n.texto)), 'el widget enseña la tarea de hoy', puesto.map((n) => n.texto || n.desc).filter(Boolean).join(' | ').slice(0, 500))) return;
    // Completarla desde el widget, con la app cerrada
    quiza(() => sh('am kill ' + PKG));
    await sleep(1000);
    ok(await pulsa(/Marcar como hecha.*Regar las plantas/), 'tiene su círculo para completarla');
    await sleep(1200);
    captura('21-widget-hecha');
    await abre();
    ok(await cumple(() => { const t = window.Whider.State.tasks.find((x) => x.text === 'Regar las plantas'); return t && t.done; }), 'y al abrir la app está completada');
    tecla(INICIO);
    await sleep(1200);
    await pulsa(/Regar las plantas/, 5000);
    await conecta();
    ok(await cumple(() => !!document.querySelector('.sheet-layer.open') && /Regar las plantas/.test(Array.from(document.querySelectorAll('.sheet-layer.open textarea, .sheet-layer.open input')).map((x) => x.value).join('|') + document.querySelector('.sheet-layer.open').innerText), 12000), 'tocar su nombre abre la tarea');
  },

  async reinicio() {
    await asegura();
    sh('pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS');
    sh('appops set ' + PKG + ' SCHEDULE_EXACT_ALARM allow');
    await nueva('Escrita antes de reiniciar');
    const cuando = await avisoDentroDe('Aviso tras reiniciar', 4);
    await sleep(2500);
    tecla(INICIO);
    await sleep(1500);
    adb(['reboot']);
    await sleep(8000);
    await arranca();
    const sale = await hasta(() => aviso('Aviso tras reiniciar'), Math.max(20000, cuando - Date.now() + 120000), 1500);
    const tarde = Math.round((Date.now() - cuando) / 1000);
    ok(sale, 'el aviso sale después de reiniciar el teléfono, sin abrir la app', 'no ha salido');
    if (sale) dato('tras reiniciar, el aviso sale ' + tarde + ' s después de su hora');
    captura('22-tras-reiniciar');
    await abre();
    ok(!(await estan('Escrita antes de reiniciar', 'Aviso tras reiniciar')).length, 'y no se pierde nada al reiniciar');
  },

  async mono() {
    // 4.000 toques al azar: que no se cierre ni se quede colgada
    await asegura();
    const s = quiza(() => sh('monkey -p ' + PKG + ' -s 7 --throttle 60 --pct-syskeys 0 --pct-appswitch 3 --pct-anyevent 0 --kill-process-after-error 4000 2>&1 | tail -20', 600000), 'el mono no ha terminado');
    ok(/Events injected: 4000/.test(s) && !/CRASH|NOT RESPONDING/.test(s), 'aguanta 4.000 toques al azar', s.slice(-400));
    tecla(INICIO);
    sh('settings put system user_rotation 0');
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
    captura('23-entrar');
    const botones = await E(() => Array.from(document.querySelectorAll('.provider-btn')).filter((b) => !b.hidden).map((b) => b.innerText.trim()));
    ok(botones.some((b) => /Google/.test(b)) && botones.some((b) => /Microsoft/.test(b)), 'la pantalla para entrar ofrece sus cuentas', botones);
    await toca('.provider-btn', 'Google');
    await sleep(6000);
    captura('24-google');
    const g = await E(() => ({ error: (document.querySelector('.auth-error.show') || {}).innerText || '', esperando: !!document.querySelector('.provider-btn.loading') }));
    dato('Google, en un teléfono sin cuentas: ' + (g.error ? '«' + g.error.replace(/\s+/g, ' ') + '»' : 'se abre ' + sh('dumpsys window | grep mCurrentFocus').replace(/.*u0 |\}.*/g, '')));
    if (!g.error) { tecla(ATRAS); await sleep(2500); }
    ok(await cumple(() => !document.querySelector('.provider-btn.loading'), 15000), 'y al volver sin elegir cuenta, los botones se pueden usar');
    await toca('.provider-btn', 'Microsoft');
    const fuera = await hasta(() => !/com\.whider\.app/.test(sh('dumpsys window | grep mCurrentFocus')), 10000);
    await sleep(4000);
    captura('25-microsoft');
    ok(fuera, 'Microsoft se abre en una pestaña del navegador', sh('dumpsys window | grep mCurrentFocus'));
    for (let i = 0; i < 3 && !/com\.whider\.app/.test(sh('dumpsys window | grep mCurrentFocus')); i++) { tecla(ATRAS); await sleep(1500); }
    ok(await cumple(() => !document.querySelector('.provider-btn.loading'), 20000), 'y al cerrarla sin entrar se puede volver a intentar');
    // Sin conexión
    sh('cmd connectivity airplane-mode enable');
    await sleep(2500);
    await cortes.forzar();
    dato('abrir sin conexión: ' + (await abre()) + ' ms');
    await toca('.provider-btn', 'Google');
    ok(await cumple(() => /conexi/i.test((document.querySelector('.auth-error.show') || {}).innerText || ''), 8000), 'sin conexión, la app se abre y explica que hace falta para entrar', await E(() => (document.querySelector('.auth-error') || {}).innerText));
    captura('26-sin-conexion');
    sh('cmd connectivity airplane-mode disable');
    await sleep(1500);
  }
};

/* ---------- Ayudas de algunas partes ---------- */
/** Una tarea con aviso dentro de unos minutos. Devuelve cuándo tiene que sonar */
async function avisoDentroDe(texto, minutos) {
  return E((texto, minutos) => {
    const W = window.Whider, d = new Date(Date.now() + minutos * 60000);
    d.setSeconds(0, 0);
    if (d.getTime() - Date.now() < (minutos - 0.6) * 60000) d.setMinutes(d.getMinutes() + 1);
    const dos = (n) => String(n).padStart(2, '0');
    W.State.addTask({ text: texto, date: d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate()), time: dos(d.getHours()) + ':' + dos(d.getMinutes()) });
    return d.getTime();
  }, texto, minutos);
}
/** ¿Está en las notificaciones del teléfono? */
function aviso(texto) {
  return sh('dumpsys notification --noredact').split('NotificationRecord(').some((r) => r.includes('pkg=' + PKG) && r.includes(texto));
}
/** Busca las teclas del teclado de Google probando a tocarlas y devuelve cómo escribir con ellas */
async function teclas(campo) {
  const lee = () => E((s) => { const e = document.querySelector(s); return e ? (e.value !== undefined ? e.value : e.innerText) : null; }, campo);
  const v = JSON.parse((await paginas()).find((x) => /appassets/.test(x.url)).description);
  const [an, al] = sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
  const arriba = v.screenY + v.height, paso = Math.round((al - arriba) / 14);
  const filas = {};
  const vacia = await lee();
  // La primera columna: q en la fila de arriba y a en la siguiente
  for (let y = arriba + Math.round(paso / 2); y < al - paso * 4 && !(filas.q && filas.a && filas.a.cierra); y += paso) {
    sh(`input tap ${Math.round(an * 0.05)} ${y}`);
    await sleep(350);
    const t = String(await lee()).slice(String(vacia).length).trim().toLowerCase().slice(-1);
    if (t === 'q' || t === 'a') (filas[t] = filas[t] || { ys: [] }).ys.push(y);
    else if (filas.a) filas.a.cierra = true;
    if (t) { tecla('KEYCODE_DEL'); await sleep(200); }
  }
  if (!filas.q || !filas.a) return null;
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
async function arranca() {
  adb(['wait-for-device'], 300000);
  await hasta(() => sh('getprop sys.boot_completed') === '1', 300000, 1000);
  quiza(() => adb(['root']));
  // Al ponerse en su idioma, el sistema se reinicia por dentro: se espera a que lleve un rato seguido funcionando
  let sistema = '', desde = 0;
  const firme = await hasta(() => {
    const p = quiza(() => sh('pidof system_server'), '');
    const bien = p && quiza(() => sh('getprop sys.boot_completed; pm path android; dumpsys window | grep mCurrentFocus', 20000), '');
    if (p !== sistema || !/^1\npackage:[^]*mCurrentFocus=Window/.test(bien || '')) { sistema = p; desde = Date.now(); return false; }
    return Date.now() - desde > 20000;
  }, 300000, 2000);
  if (!firme) throw new Error('el teléfono no termina de encenderse');
  ['window_animation_scale', 'transition_animation_scale'].forEach((k) => sh('settings put global ' + k + ' 0'));
  sh('settings put global hide_error_dialogs 1');
  sh('settings put secure show_ime_with_hard_keyboard 1');
  sh('svc power stayon true');
  quiza(() => sh('wm dismiss-keyguard'));
  sh('logcat -G 16M');
  web = null;
}

(async () => {
  setTimeout(() => { ok(false, 'ha tardado más de 40 minutos'); termina(); }, 2400000).unref();
  await arranca();
  dato('Android ' + sh('getprop ro.build.version.release') + ' (API ' + sh('getprop ro.build.version.sdk') + ') · ' + sh('getprop ro.product.model') + ' · ' + sh('getprop persist.sys.locale') + ' · ' + sh('wm size').replace(/.*: /, '') + ' · WebView ' + (quiza(() => sh('dumpsys webviewupdate | grep "Current WebView"').match(/[\d.]{8,}/)[0], '?')));
  for (const nombre of Object.keys(partes)) {
    if (SOLO.length && !SOLO.includes(nombre)) continue;
    parteActual = nombre;
    const t0 = Date.now();
    apunta('== ' + nombre);
    try {
      await partes[nombre]();
    } catch (e) {
      ok(false, 'no se ha podido terminar', e.message + ' · ' + quiza(() => seVe(), ''));
      captura('fallo-' + nombre);
      instalada = '';   // la siguiente parte empieza con la app recién instalada
      quiza(() => tecla(INICIO));
    }
    dato(Math.round((Date.now() - t0) / 1000) + ' s');
  }
  // Lo que haya apuntado Android en todo el rato
  parteActual = 'registro';
  const log = quiza(() => sh('logcat -d -v brief', 60000), '');
  const caidas = log.split('\n').filter((l) => /FATAL EXCEPTION|ANR in com\.whider/.test(l));
  const nuestras = caidas.length ? log.split('\n').filter((l) => /AndroidRuntime.*(Process: com\.whider|whider)|ANR in com\.whider/.test(l)) : [];
  ok(!nuestras.length, 'Android no ha apuntado ningún cierre inesperado de WHIDER', nuestras.slice(0, 6));
  const js = [].concat(...errores);
  ok(!js.length, 'ni un error de JavaScript', js.slice(0, 4));
  fs.writeFileSync(path.join(CAPTURAS, 'registro.txt'), log);
  termina();
})().catch((e) => { ok(false, e.message); termina(); });
