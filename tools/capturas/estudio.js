// El «estudio» de las imágenes de WHIDER: fotos de la app de verdad (con datos de ejemplo, sin nombres de personas) y
// las piezas con las que se montan las imágenes de Google Play (play.js) y de las redes (redes.js).
//
// Fotos: la app servida (python3 serve.py 8642, o WHIDER_URL) en el idioma y el tema que toquen; cada foto se guarda
// en tests/e2e/logs/capturas/estudio/<idioma>/ junto con la posición de lo que luego se saca «fuera» de la pantalla
// (una tarea, la caja de escribir…). Se reaprovechan mientras existan; --capturar las repite.
//
// Estilo «Amanecer»: el fondo grafito de la app y su único color de verdad, el de la importancia (rojo, naranja y
// amarillo), convertido en la luz de las imágenes: un degradado de amanecer en las palabras clave y en una cinta de luz
// que recorre las capturas de una en una (en la ficha de Play se ven seguidas y la cinta pasa de una a otra), brillos
// detrás del teléfono, grano fino para que los degradados no hagan escalones y una sola letra, Inter.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { APP, OUT } = require('../../tests/e2e/_util');
const { seed: seedEs } = require('./portada');

const R = path.join(__dirname, '..', '..');
const CACHE = path.join(OUT, 'estudio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HOY = new Date().toISOString().slice(0, 10);
const HORA = '8:40'; // la del reloj de la app en las fotos (antes de las 9, para que no haya nada vencido)
const UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

/* ==========================================================================
   Fotos de la app
   ========================================================================== */

/** Lo que se escribe o se añade solo para alguna foto */
const DATOS = {
  es: {
    escribir: 'Reunión con el equipo mañana a las 10 #trabajo !!',
    // Más tareas de cada día, solo para su foto: [texto, hora, categoría, una vez a la semana]
    cadaDia: [
      ['Estirar 10 minutos', '18:00', 'Salud'],
      ['Leer 20 páginas', '22:30', 'Personal'],
      ['Regar las plantas', null, 'Casa', true]
    ]
  },
  en: {
    escribir: 'Team meeting tomorrow at 10 #work !!',
    cadaDia: [
      ['Stretch 10 minutes', '18:00', 'Health'],
      ['Read 20 pages', '22:30', 'Personal'],
      ['Water the plants', null, 'Home', true]
    ]
  }
};

/** Datos de ejemplo en inglés (los de español son los de la portada) */
async function seedEn(p) {
  await p.evaluate(() => {
    const S = Whider.State,
      U = Whider.U,
      td = U.today(),
      tm = U.addDays(td, 1);
    if (S.tasks.length) return;
    const L = (n, ic) => (S.lists.find((l) => l.name === n) || S.addList(n, 'iris', ic)).id;
    const work = L('Work', 'briefcase'),
      pers = L('Personal', 'user'),
      health = L('Health', 'heart'),
      home = L('Home', 'home');
    [
      ["Prepare Monday's presentation", td, '10:00', 'danger', work],
      ['Review the trip budget', td, '12:30', 'purple', pers],
      ['Call the dentist', td, '17:00', 'star', health],
      ['Buy fruit and bread', td, null, 'none', home],
      ['Read chapter 4', td, '21:30', 'none', pers],
      ['Send the weekly report', td, '09:00', 'purple', work],
      ['Go for a run', td, '07:30', 'none', health],
      ['Design team meeting', tm, '09:30', 'purple', work],
      ['Renew the passport', U.addDays(td, 3), null, 'danger', null]
    ].forEach((x) => S.addTask({ text: x[0], date: x[1], time: x[2], highlight: x[3], listId: x[4] }));
    ['Send the weekly report', 'Go for a run'].forEach((t) => {
      const k = S.tasks.find((z) => z.text === t);
      if (k) S.setDone(k.id, true);
    });
    S.addTask({ text: 'Drink water · 8 glasses', date: td, time: '09:00', repeat: 'daily', listId: health });
    S.addTask({ text: 'Walk 30 minutes', date: td, repeat: 'weekly', days: [1, 3, 5, U.weekday(td)], listId: health });
    const med = S.addTask({ text: 'Meditate 10 minutes', date: td, repeat: 'daily', listId: pers });
    S.setDone(med.id, true);
    const P = Whider.Pages;
    P.fromTemplate('project', { title: 'Website launch' });
    P.fromTemplate('meeting', { title: 'Weekly meeting' });
    const pg = P.create({
      title: 'Trip to Lisbon',
      icon: 'pin',
      cover: 'waves',
      blocks: [
        P.block('h2', 'Plan'),
        P.block('p', 'Three days in <b>Lisbon</b>: Alfama, Belém and the sunset at the viewpoint.'),
        P.block('todo', 'Book the hotel', { c: true }),
        P.block('todo', 'Buy the train tickets'),
        P.block('todo', 'Look for restaurants by the river'),
        P.block('callout', 'Bring the phone charger and the passport', { ic: 'alert' }),
        P.block('h2', 'Budget'),
        P.block('p', 'Hotel, trains and meals: about €450 per person.')
      ]
    });
    window.__pg = pg.id;
  });
}

/** La app, en el idioma y el tema que toquen, con los datos de ejemplo */
async function abrir(b, lang, opts) {
  const ctx = await b.newContext(
    Object.assign(
      { locale: lang === 'en' ? 'en-US' : 'es-ES', colorScheme: opts.theme === 'light' ? 'light' : 'dark' },
      opts.ctx
    )
  );
  await ctx.clock.install({ time: new Date(HOY + 'T08:40:00') });
  await ctx.addInitScript(
    ([lang, theme, log]) => {
      window.WHIDER_CONFIG = { firebase: null };
      // Lo completado los días de antes (para la racha y el gráfico de «Completadas»)
      if (log) localStorage.setItem('whider.donelog.v1', JSON.stringify(log));
      localStorage.setItem('whider.seenVersion', '999.0.0');
      localStorage.setItem('whider.backup.v1', JSON.stringify({ manual: Date.now() }));
      localStorage.setItem('whider.lang', lang);
      localStorage.setItem('whider.ui', JSON.stringify({ t: 'm', th: theme, sys: false }));
      if (!localStorage.getItem('whider.meta.v1'))
        localStorage.setItem(
          'whider.meta.v1',
          JSON.stringify({ onboarded: true, createdAt: Date.now() - 40 * 86400000, firstSteps: { hidden: true } })
        );
    },
    [lang, opts.theme || 'dark', opts.log || null]
  );
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await sleep(1800);
  await p.evaluate((theme) => {
    Whider.Notify.check = function () {};
    Whider.Notify.permission = function () {
      return 'granted';
    };
    Whider.State.setSetting('theme', theme);
    Whider.State.setProfile({ name: '' });
  }, opts.theme || 'dark');
  await (lang === 'en' ? seedEn : seedEs)(p);
  await sleep(400);
  return { ctx, p };
}

/** Deja la pantalla lista para la foto: sin hojas abiertas (salvo que se quiera una), sin foco ni avisos */
async function limpia(p, keepSheet) {
  await p.evaluate((keep) => {
    if (!keep) for (let i = 0; i < 6 && Whider.Sheet.closeTop(); i++);
    const t = document.getElementById('toastRoot');
    if (t) t.innerHTML = '';
    if (!keep && document.activeElement) document.activeElement.blur();
    const s = document.querySelector('.screen.active');
    if (s) s.scrollTop = 0;
  }, !!keepSheet);
  await p.evaluate(() => document.fonts.ready);
  await sleep(350);
}

/** Pone la app en cada estado */
async function estado(p, que, lang) {
  await p.evaluate(() => {
    for (let i = 0; i < 6 && Whider.Sheet.closeTop(); i++);
    Whider.State.ui.query = '';
  });
  if (que === 'inicio') await p.evaluate(() => Whider.Router.go('home'));
  else if (que === 'tareas')
    await p.evaluate(() => {
      Whider.State.ui.taskView = null;
      Whider.Router.go('tasks');
      if (Whider.Layout.desktop) Whider.Sidebar.openView({ type: 'smart', id: 'all' });
    });
  else if (que === 'cada-dia')
    // Más tareas de cada día, solo para esta foto (las de antes ya están hechas), para que la lista no quede corta
    await p.evaluate((extra) => {
      const S = Whider.State,
        U = Whider.U,
        td = U.today(),
        dia = U.addDays(td, 2);
      const lista = (n) => (S.lists.find((l) => l.name === n) || {}).id || null;
      for (const [text, time, cat, semanal] of extra)
        if (!S.tasks.some((t) => t.text === text))
          S.addTask(
            semanal
              ? {
                  text,
                  date: dia,
                  time,
                  listId: lista(cat),
                  repeat: 'weekly',
                  days: [U.weekday(dia), U.weekday(U.addDays(dia, 3))]
                }
              : { text, date: td, time, listId: lista(cat), repeat: 'daily' }
          );
      Whider.Sidebar.openView({ type: 'smart', id: 'daily' });
    }, DATOS[lang].cadaDia);
  else if (que === 'completadas')
    await p.evaluate(() => {
      Whider.State.ui.doneRange = '7d';
      Whider.Sidebar.openView({ type: 'smart', id: 'done' });
    });
  else if (que === 'calendario' || que === 'calendario-semana')
    await p.evaluate(
      (v) => {
        Whider.State.ui.calView = v;
        Whider.State.settings.desk.plan = false;
        Whider.State.ui.calSelected = Whider.U.today();
        Whider.Router.go('calendar');
        Whider.Router.refresh();
      },
      que === 'calendario' ? 'month' : 'week'
    );
  else if (que === 'cuaderno') {
    await p.evaluate(() => {
      Whider.State.ui.page = null;
      Whider.Router.go('notes');
    });
    await sleep(500);
    await p.evaluate(() => Whider.Notes.openPage(window.__pg));
    await sleep(1200);
  } else if (que === 'nueva-tarea') {
    await p.evaluate(() => Whider.Router.go('home'));
    await sleep(300);
    await p.evaluate(() => Whider.App.newTask());
    await sleep(600);
    await p.keyboard.type(DATOS[lang].escribir, { delay: 8 });
    await sleep(500);
  }
  await sleep(450);
  await limpia(p, que === 'nueva-tarea');
}

/** Posición (en px de la pantalla de la app) de lo que se quiere sacar luego fuera del teléfono. Cada entrada es un
 *  selector (el primero que haya) o [selector, cuántos]: el rectángulo que los abarca a todos */
async function rects(p, mapa) {
  return p.evaluate((mapa) => {
    const out = {};
    for (const [k, v] of Object.entries(mapa)) {
      const [sel, n] = Array.isArray(v) ? v : [v, 1];
      const els = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().height > 0).slice(0, n);
      if (!els.length) continue;
      const rs = els.map((e) => e.getBoundingClientRect());
      const x = Math.min(...rs.map((r) => r.left)),
        y = Math.min(...rs.map((r) => r.top));
      out[k] = { x, y, w: Math.max(...rs.map((r) => r.right)) - x, h: Math.max(...rs.map((r) => r.bottom)) - y };
    }
    return out;
  }, mapa);
}

/** Lo que se fotografía en el teléfono, y lo que de cada pantalla se saca luego fuera */
const MOVIL_FOTOS = {
  inicio: {
    urgente: '.screen.active .todo-sec li.task',
    porHacer: ['.screen.active .todo-sec .sec-t, .screen.active .todo-sec li.task', 4],
    cadaDia: '.screen.active .daily-sec',
    escribir: '.screen.active .composer'
  },
  'nueva-tarea': { caja: '.sheet.quick-add .qa-box', chips: '.sheet.quick-add .chips', hoja: '.sheet.quick-add' },
  tareas: {},
  calendario: {
    mes: '.screen.active .group.cal',
    hoy: '.screen.active .cal-day.today',
    dia: '.screen.active .group.cal ~ .sec'
  },
  completadas: {
    cifras: '.screen.active .dt-tiles',
    racha: '.screen.active .dt-tiles .dt-tile:nth-child(3)',
    nota: '.screen.active .dt-tiles .dt-tile:nth-child(1) .dt-note',
    filtros: '.screen.active .dt-filters',
    grafico: '.screen.active .dt-card'
  },
  'cada-dia': { lista: ['.screen.active li.task', 6] },
  cuaderno: {
    casillas: ['.bk-todo', 3],
    aviso: '.bk-callout, .bk[class*="callout"]',
    cabecera: '.pg-head',
    portada: '.pg-cover'
  }
};
const MOVIL = { width: 412, height: 915 };
const TABLETA = { width: 1280, height: 800 };
const PC = { width: 1440, height: 900 };

/** Todas las fotos de un idioma: { movil: { inicio: {png, r}, … }, claro, pc, tableta: { … } } (png: ruta) */
async function fotos(lang, { capturar = false } = {}) {
  const dir = path.join(CACHE, lang);
  const indice = path.join(dir, 'fotos.json');
  if (!capturar && fs.existsSync(indice)) {
    const f = JSON.parse(fs.readFileSync(indice, 'utf8'));
    const todas = [...Object.values(f.movil), f.claro, f.pc, ...Object.values(f.tableta)];
    if (todas.every((x) => fs.existsSync(x.png))) return f;
  }
  fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch();
  const errs = [];
  const f = { movil: {}, tableta: {} };
  const foto = async (p, nombre, mapa) => {
    const png = path.join(dir, nombre + '.png');
    await p.screenshot({ path: png, type: 'png' });
    return { png, r: mapa ? await rects(p, mapa) : {} };
  };
  // Lo completado cada uno de los 13 días anteriores (hoy, lo que se marca en los datos de ejemplo): una racha de 14 días
  const log = {};
  [5, 7, 4, 6, 8, 5, 3, 6, 7, 4, 6, 5, 7].forEach((n, i) => {
    const d = new Date(HOY + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - i - 1);
    log[d.toISOString().slice(0, 10)] = n;
  });
  const ctxMovil = {
    viewport: MOVIL,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: UA_ANDROID
  };
  {
    const { ctx, p } = await abrir(b, lang, { ctx: ctxMovil, log });
    for (const [q, mapa] of Object.entries(MOVIL_FOTOS)) {
      await estado(p, q, lang);
      f.movil[q] = await foto(p, 'movil-' + q, mapa);
    }
    errs.push(...p.errs);
    await ctx.close();
  }
  {
    const { ctx, p } = await abrir(b, lang, { ctx: ctxMovil, theme: 'light' });
    await estado(p, 'inicio', lang);
    f.claro = await foto(p, 'movil-claro', MOVIL_FOTOS.inicio);
    errs.push(...p.errs);
    await ctx.close();
  }
  {
    const { ctx, p } = await abrir(b, lang, { ctx: { viewport: PC, deviceScaleFactor: 1.5 } });
    await estado(p, 'inicio', lang);
    f.pc = await foto(p, 'pc-inicio');
    errs.push(...p.errs);
    await ctx.close();
  }
  {
    const { ctx, p } = await abrir(b, lang, {
      ctx: { viewport: TABLETA, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA_ANDROID }
    });
    for (const [q, est] of [
      ['inicio', 'inicio'],
      ['tareas', 'tareas'],
      ['calendario', 'calendario-semana'],
      ['cuaderno', 'cuaderno']
    ]) {
      await estado(p, est, lang);
      f.tableta[q] = await foto(p, 'tableta-' + q);
    }
    errs.push(...p.errs);
    await ctx.close();
  }
  await b.close();
  if (errs.length) throw new Error('Errores en la página (' + lang + '): ' + JSON.stringify(errs));
  fs.writeFileSync(indice, JSON.stringify(f, null, 1));
  return f;
}

/* ==========================================================================
   Piezas de diseño
   ========================================================================== */

const b64 = (f) => fs.readFileSync(path.join(R, f)).toString('base64');
const url = (f) => require('url').pathToFileURL(f).href;
const FUENTE = b64('fonts/inter-latin-opsz-normal.woff2');
const W_PATH = 'M12.5 22.5 23 45l9-15.5L41 45l11-28';
/** Los iconos de la app (el mismo dibujo que en WHIDER): <svg class="ic"><use href="#i-…"/></svg> */
const ICONOS = (() => {
  const html = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
  const i = html.indexOf('<svg width="0" height="0" style="position:absolute" aria-hidden="true">');
  return html.slice(i, html.indexOf('</svg>', i) + 6);
})();
const ic = (id, tam, extra = '') =>
  `<svg class="ic" style="width:${tam}px;height:${tam}px;${extra}" aria-hidden="true"><use href="#i-${id}"/></svg>`;

/** Colores: los de la app (fondo grafito, texto, y los de la importancia y los acentos) */
const C = {
  fondo: '#0A0A0C',
  tinta: '#F5F5F7',
  gris: '#A9ADB4',
  rojo: '#FF6961',
  naranja: '#FF9F0A',
  amarillo: '#FFD60A',
  verde: '#30D158',
  turquesa: '#64D2FF',
  morado: '#BF5AF2',
  indigo: '#5E5CE6'
};
/** El degradado de amanecer: urgente → importante → destacada */
const AMANECER = 'linear-gradient(100deg, #FF6961 0%, #FF8A3D 36%, #FF9F0A 60%, #FFD60A 100%)';
const PASOS_AMANECER = ['#FF6961', '#FF8A3D', '#FF9F0A', '#FFC107', '#FFD60A'];

const CSS = `
  @font-face { font-family: Inter; src: url(data:font/woff2;base64,${FUENTE}) format('woff2'); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { position: relative; overflow: hidden; background: ${C.fondo}; color: ${C.tinta}; font-family: Inter, sans-serif;
    -webkit-font-smoothing: antialiased; font-optical-sizing: auto; }
  .capa { position: absolute; inset: 0; pointer-events: none; }
  .ic { display: block; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .brillo { position: absolute; border-radius: 50%; pointer-events: none; }
  .grano { position: absolute; inset: 0; pointer-events: none; mix-blend-mode: soft-light; background-size: 220px 220px;
    background-image: url("data:image/svg+xml;utf8,${encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>"
    )}"); }
  /* Titulares: Inter muy negra y apretada; las palabras clave, con la luz del amanecer */
  .h { font-weight: 800; letter-spacing: -.045em; line-height: .98; color: ${C.tinta}; }
  .h .hl, .hl { background: ${AMANECER}; -webkit-background-clip: text; background-clip: text; color: transparent;
    filter: drop-shadow(0 0 28px rgba(255, 128, 48, .38)); padding-right: .04em; }
  .h .ln { display: block; white-space: nowrap; }
  .s { font-weight: 500; color: ${C.gris}; letter-spacing: -.012em; line-height: 1.3; text-wrap: balance; }
  .s b { color: ${C.tinta}; font-weight: 600; }
  .marca { display: flex; align-items: center; font-weight: 800; letter-spacing: -.02em; color: ${C.tinta}; }
  .pild { display: inline-flex; align-items: center; white-space: nowrap; border-radius: 999px; font-weight: 600;
    letter-spacing: -.01em; color: ${C.tinta}; background: rgba(255, 255, 255, .06);
    box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, .13), 0 10px 30px rgba(0, 0, 0, .35); backdrop-filter: blur(14px); }
  /* El teléfono: canto metálico, marco negro, la pantalla con su barra de estado, la cámara y un reflejo suave */
  .tel { position: absolute; background: linear-gradient(150deg, #6E717A 0%, #2B2D33 13%, #121316 38%, #0C0D0F 62%, #303238 86%, #5A5D65 100%);
    box-shadow: 0 80px 140px -30px rgba(0, 0, 0, .8), 0 30px 60px rgba(0, 0, 0, .45); }
  .tel > .n { position: absolute; background: #020203; }
  .tel > .p { position: absolute; overflow: hidden; }
  .tel > .p > img { display: block; }
  .tel .cam { position: absolute; border-radius: 50%; background: radial-gradient(circle at 38% 36%, #30333D 0 16%, #07080A 44%);
    box-shadow: 0 0 0 1.5px rgba(255, 255, 255, .05); }
  /* Sin marco (Google Play desaconseja enseñar dispositivos): solo la pantalla, flotando, con un filo de luz */
  .tel.solo { background: none; box-shadow: 0 0 0 1.5px rgba(255, 255, 255, .16), 0 80px 140px -30px rgba(0, 0, 0, .8), 0 30px 60px rgba(0, 0, 0, .45); }
  .tel .refl { position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(112deg, rgba(255, 255, 255, .085) 0%, rgba(255, 255, 255, .025) 26%, rgba(255, 255, 255, 0) 40%); }
  .bar { display: flex; align-items: center; justify-content: space-between; font-weight: 600; letter-spacing: -.01em; }
  .bar svg { display: block; }
  /* Un trozo de la app sacado de la pantalla: más grande, con su sombra y su luz */
  .rec { position: absolute; background-repeat: no-repeat; }
  /* Tarjetas de cristal (lo que no es una foto de la app: avisos, listas de ventajas…) */
  .cristal { position: absolute; border-radius: 34px; background: linear-gradient(160deg, rgba(40, 42, 48, .82), rgba(22, 23, 27, .9));
    box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, .12), inset 0 1.5px 0 rgba(255, 255, 255, .08), 0 40px 90px rgba(0, 0, 0, .55);
    backdrop-filter: blur(22px); }
`;

/** Brillo difuso: centro (x, y), tamaño, color y fuerza */
const brillo = (x, y, w, h, color, fuerza = 0.5, desenfoque = 40) =>
  `<i class="brillo" style="left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;background:radial-gradient(closest-side, ${color}, transparent);opacity:${fuerza};filter:blur(${desenfoque}px)"></i>`;

/** Fondo: grafito con un foco de luz arriba, el grano y un viñeteado suave (los brillos de cada imagen van aparte) */
const fondo = (w, h) =>
  `<i class="capa" style="background:radial-gradient(120% 70% at 50% 0%, #1B1C21 0%, #0E0F12 52%, #08080A 100%)"></i>`;
const remate = (fuerzaGrano = 0.55) =>
  `<i class="grano" style="opacity:${fuerzaGrano}"></i><i class="capa" style="background:radial-gradient(130% 95% at 50% 45%, transparent 55%, rgba(0,0,0,.42) 100%)"></i>`;

/** Una onda suave (como una ese tumbada) de x0 a x1: y = centro + amplitud · sen(…) */
function onda({ x0, x1, centro, amplitud, periodo, fase = 0, paso = 12 }) {
  const pts = [];
  for (let x = x0; x <= x1 + 0.1; x += paso)
    pts.push([x, centro + amplitud * Math.sin((2 * Math.PI * x) / periodo + fase)]);
  return 'M' + pts.map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join('L');
}

/** La cinta de luz: un trazo con el degradado de amanecer, su brillo y un núcleo blanco. «d» va en las coordenadas de
 *  la tira completa (todas las capturas seguidas); «desde» es dónde empieza esta imagen dentro de la tira */
function cinta({ w, h, d, desde = 0, total = w, grosor = 9, fuerza = 1, colores = PASOS_AMANECER }) {
  const id = 'c' + Math.random().toString(36).slice(2, 8);
  const stops = [];
  const ciclos = Math.max(1, Math.round(total / 2200));
  for (let c = 0; c < ciclos; c++)
    colores.forEach((col, i) => {
      const t = (c + (c % 2 ? 1 - i / (colores.length - 1) : i / (colores.length - 1))) / ciclos;
      stops.push(`<stop offset="${t.toFixed(4)}" stop-color="${col}"/>`);
    });
  const trazo = (ancho, extra) =>
    `<path d="${d}" fill="none" stroke="url(#${id})" stroke-width="${ancho}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
  return `<svg class="capa" width="${w}" height="${h}" viewBox="${desde} 0 ${w} ${h}" style="opacity:${fuerza}">
    <defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${total}" y2="0">${stops.join('')}</linearGradient>
    <filter id="${id}a" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="${grosor * 5}"/></filter>
    <filter id="${id}b" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="${grosor * 1.4}"/></filter></defs>
    ${trazo(grosor * 9, `opacity=".38" filter="url(#${id}a)"`)}
    ${trazo(grosor * 2.6, `opacity=".8" filter="url(#${id}b)"`)}
    ${trazo(grosor, '')}
    <path d="${d}" fill="none" stroke="#FFF6E5" stroke-width="${Math.max(1.5, grosor * 0.3)}" stroke-linecap="round" opacity=".85"/>
  </svg>`;
}

/** Barra de estado de Android: la hora a la izquierda; wifi, cobertura y batería a la derecha (k: píxeles por dp) */
function barra(k, color, fondoBarra, hora = HORA) {
  const alto = Math.round(26 * k),
    t = Math.round(15 * k);
  return `<div class="bar" style="height:${alto}px;padding:0 ${Math.round(24 * k)}px;background:${fondoBarra};color:${color};font-size:${Math.round(14 * k)}px">
    <span>${hora}</span>
    <span style="display:flex;gap:${Math.round(t * 0.32)}px;align-items:center">
      <svg width="${t}" height="${t}" viewBox="0 0 24 24"><path d="M12 19.5 2.5 9.6a13.4 13.4 0 0 1 19 0z" fill="${color}"/></svg>
      <svg width="${t}" height="${t}" viewBox="0 0 24 24"><path d="M3 20h3v-4H3zm5 0h3v-8H8zm5 0h3V8h-3zm5 0h3V4h-3z" fill="${color}"/></svg>
      <svg width="${Math.round(t * 1.5)}" height="${t}" viewBox="0 0 36 24"><rect x="1.5" y="5" width="29" height="14" rx="4" fill="none" stroke="${color}" stroke-width="2"/><rect x="4.5" y="8" width="20" height="8" rx="2" fill="${color}"/><rect x="32" y="9.5" width="2.5" height="5" rx="1" fill="${color}"/></svg>
    </span></div>`;
}

/** Medidas del teléfono de «ancho» píxeles (con su canto y su marco) para una pantalla de dp × altoDp */
function medidasTel(ancho, dp = MOVIL.width, altoDp = MOVIL.height, sinMarco = false) {
  const canto = sinMarco ? 0 : Math.max(2, Math.round(ancho * 0.0055)),
    marco = sinMarco ? 0 : Math.round(ancho * 0.026),
    borde = canto + marco,
    pw = ancho - 2 * borde,
    k = pw / dp,
    barraAlto = Math.round(26 * k),
    ph = barraAlto + Math.round(altoDp * k);
  return {
    canto,
    marco,
    borde,
    pw,
    ph,
    k,
    barraAlto,
    alto: ph + 2 * borde,
    radio: Math.round(ancho * (sinMarco ? 0.1 : 0.125))
  };
}

/** Un teléfono genérico (sin marca) con la foto de la app; x, y: esquina de arriba a la izquierda */
function telefono(
  foto,
  { x, y, ancho, claro = false, rot = 0, dp = MOVIL.width, altoDp = MOVIL.height, z = 2, sinMarco = false }
) {
  const m = medidasTel(ancho, dp, altoDp, sinMarco);
  const cam = Math.round(11 * m.k);
  return `<div class="tel${sinMarco ? ' solo' : ''}" style="left:${x}px;top:${y}px;width:${ancho}px;height:${m.alto}px;border-radius:${m.radio}px;transform:rotate(${rot}deg);z-index:${z}">
    ${sinMarco ? '' : `<i class="n" style="inset:${m.canto}px;border-radius:${m.radio - m.canto}px"></i>`}
    <div class="p" style="inset:${m.borde}px;border-radius:${m.radio - m.borde}px;background:${claro ? '#F6F7F9' : '#121316'}">
      ${barra(m.k, claro ? '#14161A' : '#ECEDEF', claro ? '#F6F7F9' : '#121316')}<img src="${url(foto.png)}" style="width:${m.pw}px">
      ${sinMarco ? '' : `<i class="cam" style="width:${cam}px;height:${cam}px;left:${(m.pw - cam) / 2}px;top:${(m.barraAlto - cam) / 2}px"></i>`}<i class="refl"></i>
    </div>
  </div>`;
}

/** Una tableta genérica en horizontal (la cámara en el marco de arriba) con la foto de la app */
function tableta(foto, { x, y, ancho, dp = TABLETA.width, altoDp = TABLETA.height, rot = 0, z = 2, sinMarco = false }) {
  const canto = sinMarco ? 0 : Math.max(2, Math.round(ancho * 0.003)),
    marco = sinMarco ? 0 : Math.round(ancho * 0.017),
    borde = canto + marco,
    pw = ancho - 2 * borde,
    k = pw / dp,
    barraAlto = Math.round(24 * k),
    ph = barraAlto + Math.round(altoDp * k),
    alto = ph + 2 * borde,
    radio = Math.round(ancho * 0.04),
    cam = Math.max(6, Math.round(marco * 0.32));
  return `<div class="tel${sinMarco ? ' solo' : ''}" style="left:${x}px;top:${y}px;width:${ancho}px;height:${alto}px;border-radius:${sinMarco ? Math.round(ancho * 0.022) : radio}px;transform:rotate(${rot}deg);z-index:${z}">
    ${sinMarco ? '' : `<i class="n" style="inset:${canto}px;border-radius:${radio - canto}px"></i><i class="cam" style="width:${cam}px;height:${cam}px;left:${(ancho - cam) / 2}px;top:${(borde - cam) / 2 + canto / 2}px"></i>`}
    <div class="p" style="inset:${borde}px;border-radius:${sinMarco ? Math.round(ancho * 0.022) : Math.max(6, radio - borde)}px;background:#121316">
      ${barra(k, '#ECEDEF', '#121316')}<img src="${url(foto.png)}" style="width:${pw}px"><i class="refl"></i>
    </div>
  </div>`;
}
const altoTableta = (ancho, dp = TABLETA.width, altoDp = TABLETA.height) => {
  const borde = Math.max(2, Math.round(ancho * 0.003)) + Math.round(ancho * 0.017),
    k = (ancho - 2 * borde) / dp;
  return Math.round(24 * k) + Math.round(altoDp * k) + 2 * borde;
};

/** Un portátil genérico: la pantalla (con su marco fino y la cámara) y la base */
function portatil(foto, { x, y, ancho, dp = PC.width, altoDp = PC.height, z = 2, sinMarco = false }) {
  if (sinMarco) {
    const alto = Math.round((ancho * altoDp) / dp),
      radio = Math.round(ancho * 0.016);
    return `<div class="tel solo" style="left:${x}px;top:${y}px;width:${ancho}px;height:${alto}px;border-radius:${radio}px;z-index:${z}">
      <div class="p" style="inset:0;border-radius:${radio}px"><img src="${url(foto.png)}" style="width:${ancho}px"><i class="refl"></i></div></div>`;
  }
  const marco = Math.round(ancho * 0.016),
    arriba = Math.round(ancho * 0.024),
    pw = ancho - 2 * marco,
    ph = Math.round((pw * altoDp) / dp),
    alto = ph + marco + arriba,
    base = Math.round(ancho * 0.03),
    sobra = Math.round(ancho * 0.07);
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${ancho}px;height:${alto + base}px;z-index:${z}">
    <div class="tel" style="left:0;top:0;width:${ancho}px;height:${alto}px;border-radius:${Math.round(ancho * 0.022)}px ${Math.round(ancho * 0.022)}px 6px 6px">
      <i class="n" style="inset:2px;border-radius:${Math.round(ancho * 0.02)}px ${Math.round(ancho * 0.02)}px 4px 4px"></i>
      <i class="cam" style="width:8px;height:8px;left:${ancho / 2 - 4}px;top:${arriba / 2 - 4}px"></i>
      <div class="p" style="left:${marco}px;top:${arriba}px;width:${pw}px;height:${ph}px;border-radius:4px"><img src="${url(foto.png)}" style="width:${pw}px"><i class="refl"></i></div>
    </div>
    <i style="position:absolute;left:${-sobra}px;right:${-sobra}px;top:${alto - 2}px;height:${base}px;border-radius:2px 2px ${base}px ${base}px;
      background:linear-gradient(180deg,#5D6068 0%,#2A2C31 30%,#141518 100%);box-shadow:0 30px 60px rgba(0,0,0,.6)"></i>
    <i style="position:absolute;left:${ancho / 2 - ancho * 0.08}px;width:${ancho * 0.16}px;top:${alto - 2}px;height:${Math.round(base * 0.35)}px;border-radius:0 0 10px 10px;background:#0E0F12"></i>
  </div>`;
}
const altoPortatil = (ancho, dp = PC.width, altoDp = PC.height) =>
  Math.round((ancho - 2 * Math.round(ancho * 0.016)) * (altoDp / dp)) +
  Math.round(ancho * 0.016) +
  Math.round(ancho * 0.024) +
  Math.round(ancho * 0.03);

/** El mismo teléfono sin marco: solo su pantalla, en el mismo sitio y del mismo tamaño que tenía con el marco */
function sinMarco(tel) {
  const m = medidasTel(tel.ancho, tel.dp, tel.altoDp);
  return { ...tel, x: tel.x + m.borde, y: tel.y + m.borde, ancho: m.pw, sinMarco: true };
}

/** Dónde queda, dentro de la imagen, un punto (dpX, dpY) de la pantalla de un teléfono puesto en (x, y) */
function enTel(tel, dpX, dpY) {
  const m = medidasTel(tel.ancho, tel.dp, tel.altoDp, tel.sinMarco);
  return { x: tel.x + m.borde + dpX * m.k, y: tel.y + m.borde + m.barraAlto + dpY * m.k, k: m.k };
}

/** Un trozo de la foto (rectángulo r, en dp, con «aire» alrededor) sacado fuera, a «escala» píxeles por dp.
 *  x, y: esquina de arriba a la izquierda del trozo ya ampliado. Con «halo», lo que queda debajo alrededor del trozo se
 *  desenfoca y se oscurece, como en una foto con poca profundidad de campo: lo que el borde corta no se lee a medias */
function recorte(
  foto,
  r,
  {
    x,
    y,
    escala,
    aire = 10,
    radio = 18,
    rot = 0,
    luz = null,
    halo = false,
    foco = 74,
    claro = false,
    dp = MOVIL.width,
    z = 4
  }
) {
  const rx = r.x - aire,
    ry = r.y - aire,
    rw = r.w + 2 * aire,
    rh = r.h + 2 * aire,
    w = Math.round(rw * escala),
    h = Math.round(rh * escala),
    rad = Math.round(radio * escala);
  const sombra = [
    `inset 0 0 0 ${Math.max(1.5, escala * 0.6)}px rgba(${claro ? '0,0,0,.08' : '255,255,255,.13'})`,
    '0 40px 90px rgba(0,0,0,.6)',
    '0 14px 30px rgba(0,0,0,.35)',
    luz ? `0 0 0 ${Math.max(2, escala)}px ${luz}55, 0 0 90px ${luz}66` : '',
    halo ? '0 0 50px 16px rgba(8,8,10,.42)' : ''
  ]
    .filter(Boolean)
    .join(', ');
  // El desenfoque: una banda de «foco» píxeles alrededor del trozo, que se funde con lo de fuera
  const borde = (dir) =>
    `linear-gradient(${dir}, transparent 0, #000 ${foco * 0.8}px, #000 calc(100% - ${foco * 0.8}px), transparent 100%)`;
  const mascara = `${borde('90deg')}, ${borde('180deg')}`;
  const velo = halo
    ? `<i style="position:absolute;left:${x - foco}px;top:${y - foco}px;width:${w + 2 * foco}px;height:${h + 2 * foco}px;border-radius:${rad + foco}px;transform:rotate(${rot}deg);z-index:${z - 1};backdrop-filter:blur(7px) brightness(.5) saturate(.8);mask-image:${mascara};mask-composite:intersect"></i>`
    : '';
  return `${velo}<div class="rec" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${rad}px;background-color:${claro ? '#FFFFFF' : '#16171B'};background-image:url('${url(foto.png)}');background-size:${(dp * escala).toFixed(1)}px auto;background-position:${(-rx * escala).toFixed(1)}px ${(-ry * escala).toFixed(1)}px;box-shadow:${sombra};transform:rotate(${rot}deg);z-index:${z}"></div>`;
}

/** Medidas de un recorte ya ampliado */
const medidaRec = (r, escala, aire = 10) => ({
  w: Math.round((r.w + 2 * aire) * escala),
  h: Math.round((r.h + 2 * aire) * escala)
});

/** Logotipo: la W con su brillo (como el icono) y el nombre, a «tam» píxeles */
const marca = (
  tam,
  extra = ''
) => `<div class="marca" style="gap:${Math.round(tam * 0.42)}px;font-size:${tam}px;${extra}">
    <svg width="${Math.round(tam * 1.35)}" height="${Math.round(tam * 1.35)}" viewBox="0 0 64 64" style="overflow:visible"><defs><filter id="mw" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6"/></filter></defs>
    <path d="${W_PATH}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round" filter="url(#mw)"/>
    <path d="${W_PATH}" fill="none" stroke="#fff" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/></svg>WHIDER</div>`;

/** Texto con **resaltado** (la luz del amanecer) y | para partir línea */
const rico = (t) =>
  t
    .split('|')
    .map((l) => `<span class="ln">${l.replace(/\*\*(.+?)\*\*/g, '<span class="hl">$1</span>')}</span>`)
    .join('');

/** Flecha dibujada a mano: curva de (x1, y1) a (x2, y2) que se dobla «curva» píxeles, con su punta */
function flecha({ x1, y1, x2, y2, curva = 60, color = '#FFFFFF', grosor = 6, punta = 26 }) {
  const mx = (x1 + x2) / 2,
    my = (y1 + y2) / 2,
    dx = x2 - x1,
    dy = y2 - y1,
    l = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / l) * curva,
    cy = my + (dx / l) * curva;
  const a = Math.atan2(y2 - cy, x2 - cx);
  const p = (ang) => `${(x2 - punta * Math.cos(a + ang)).toFixed(1)} ${(y2 - punta * Math.sin(a + ang)).toFixed(1)}`;
  return `<svg class="capa" style="z-index:6;overflow:visible"><g fill="none" stroke="${color}" stroke-width="${grosor}" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 4px 12px rgba(0,0,0,.5))">
    <path d="M${x1} ${y1} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2} ${y2}"/><path d="M${p(0.45)} L${x2} ${y2} L${p(-0.45)}"/></g></svg>`;
}

/** Subrayado a mano (un trazo con el degradado) de ancho w bajo (x, y) */
function subrayado({ x, y, w, grosor = 12, z = 3 }) {
  const id = 's' + Math.random().toString(36).slice(2, 8);
  return `<svg class="capa" style="z-index:${z};overflow:visible"><defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="#FF6961"/><stop offset=".55" stop-color="#FF9F0A"/><stop offset="1" stop-color="#FFD60A"/></linearGradient></defs>
    <path d="M${x} ${y + grosor * 0.6} C ${x + w * 0.3} ${y - grosor * 0.5}, ${x + w * 0.65} ${y + grosor * 0.2}, ${x + w} ${y - grosor * 0.4}" fill="none" stroke="url(#${id})" stroke-width="${grosor}" stroke-linecap="round" style="filter:drop-shadow(0 0 14px rgba(255,140,40,.5))"/></svg>`;
}

/* ==========================================================================
   Pintar
   ========================================================================== */

let navegador = null;
async function nav() {
  if (!navegador) navegador = await chromium.launch();
  return navegador;
}
async function cerrar() {
  if (navegador) await navegador.close();
  navegador = null;
}

/** El mayor tamaño de letra (hasta «max») con el que cada una de esas líneas de titular cabe en «ancho» píxeles */
async function medir(lineas, ancho, max) {
  const b = await nav();
  const p = await b.newPage();
  await p.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${lineas
      .map((l) => `<div class="h" style="font-size:${max}px;width:max-content">${rico(l)}</div>`)
      .join('')}</body></html>`
  );
  await p.evaluate(() => document.fonts.ready);
  const anchos = await p.$$eval('.h', (els) => els.map((e) => e.getBoundingClientRect().width));
  await p.close();
  return Math.min(max, Math.floor((max * ancho) / Math.max(...anchos)));
}

/** Pinta el HTML en una imagen JPEG de w × h y devuelve lo que no cabe (textos cortados o que se salen) */
async function pinta(w, h, html, out, { calidad = 92, css = '' } = {}) {
  const b = await nav();
  const tmp = path.join(CACHE, '_html');
  fs.mkdirSync(tmp, { recursive: true });
  const f = path.join(tmp, path.basename(out).replace(/\.\w+$/, '') + '-' + path.basename(path.dirname(out)) + '.html');
  fs.writeFileSync(
    f,
    `<!doctype html><html><head><meta charset="utf-8"><style>${CSS} body { width: ${w}px; height: ${h}px; } ${css}</style></head><body>${ICONOS}${html}</body></html>`
  );
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('requestfailed', (r) => errs.push('no carga: ' + r.url().slice(-60)));
  await p.goto(url(f), { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await sleep(250);
  // Lo que no cabe: una línea de titular más ancha que su sitio o fuera de la imagen, o una caja marcada con data-cabe
  // cuyo texto se sale (por los lados o por abajo; las líneas de los titulares, muy apretadas, solo a lo ancho)
  const mal = await p.$$eval('[data-cabe], .h .ln', (els) =>
    els
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return (
          e.scrollWidth > e.clientWidth + 1 ||
          (e.hasAttribute('data-cabe') && e.scrollHeight > e.clientHeight + 1) ||
          r.left < -1 ||
          r.right > innerWidth + 1 ||
          r.top < -1 ||
          r.bottom > innerHeight + 1
        );
      })
      .map((e) => 'no cabe: «' + e.textContent.trim().slice(0, 50) + '»')
  );
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await p.screenshot({ path: out, type: 'jpeg', quality: calidad });
  await p.close();
  const todo = [...errs, ...mal];
  console.log(path.relative(R, out), Math.round(fs.statSync(out).size / 1024) + ' KB', todo.join(' · '));
  return todo.map((e) => path.basename(out) + ': ' + e);
}

module.exports = {
  fotos,
  seedEn,
  abrir,
  estado,
  limpia,
  HOY,
  HORA,
  UA_ANDROID,
  MOVIL,
  TABLETA,
  PC,
  R,
  sleep,
  C,
  AMANECER,
  W_PATH,
  url,
  ic,
  brillo,
  fondo,
  remate,
  onda,
  cinta,
  barra,
  medidasTel,
  telefono,
  tableta,
  altoTableta,
  portatil,
  altoPortatil,
  enTel,
  sinMarco,
  medir,
  recorte,
  medidaRec,
  marca,
  rico,
  flecha,
  subrayado,
  pinta,
  cerrar
};
