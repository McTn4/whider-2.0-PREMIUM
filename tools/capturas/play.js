// Imágenes de la ficha de Google Play (docs/play/), en español y en inglés, con la app de verdad y el estilo «Amanecer»
// de estudio.js. Necesita la app servida (python3 serve.py 8642, o WHIDER_URL) la primera vez o con --capturar.
//
//   node tools/capturas/play.js [es|en] [--capturar]
//     → docs/play/icono-512.png                       icono de 512 × 512 (PNG de 32 bits) a sangre: Play le pone las esquinas
//     → docs/play/<idioma>/grafico-de-funciones.jpg   1024 × 500
//     → docs/play/<idioma>/telefono-N-….jpg           8 capturas del teléfono de 1080 × 1920 (9:16)
//     → docs/play/<idioma>/tableta-N-….jpg            4 capturas de tableta de 2560 × 1440 (16:9; valen para 7 y 10″)
//
// Cada captura cuenta una sola cosa, con un titular corto y una palabra clave en la luz del amanecer, y usa un principio
// de persuasión de Cialdini sin inventar nada (ni cifras de usuarios, ni opiniones, ni premios): contraste (lo
// importante frente a lo demás; una app en vez de varias), facilidad (escribirlo como lo dices), compromiso y
// coherencia (la racha), autoridad y confianza (la privacidad) y unidad (contigo en todos tus dispositivos).
// Como pide Google Play: JPEG sin transparencia, sin llamadas a la acción («descarga»), sin «gratis», «el mejor» ni
// «nuevo», nada que caduque pronto y solo lo que la app hace de verdad; las pantallas, sin el dispositivo alrededor (Play
// desaconseja enseñar teléfonos u ordenadores: envejecen pronto y no todo el mundo tiene ese modelo). En el gráfico de
// funciones, nada importante cerca de los bordes. Las ocho del teléfono se ven seguidas en la ficha: la cinta de luz pasa
// de una a la siguiente.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const E = require('./estudio');

const DIR = path.join(E.R, 'docs', 'play');
const W = 1080,
  H = 1920,
  TOTAL = 8 * W;

/* ---------- Textos ---------- */
const TEXTOS = {
  es: {
    telefono: [
      ['inicio', 'Lo **importante**,|primero.', 'Tu día se ordena solo: de lo urgente a lo que puede esperar.'],
      ['escribir', 'Escríbelo|**como lo dices**.', 'WHIDER entiende el día, la hora, la categoría y la importancia.'],
      [
        'todo-en-uno',
        'Tareas, calendario y notas.|**Una sola app.**',
        'Todo tu día en un solo sitio, sin saltar de app en app.'
      ],
      ['calendario', 'Tu mes,|**de un vistazo**.', 'Toca un día y escribe la tarea ahí mismo.'],
      ['constancia', 'Cada día,|**un poco mejor**.', 'Tu racha, tu objetivo diario y todo lo que has completado.'],
      ['cuaderno', 'Tus ideas,|**en orden**.', 'Páginas con listas, tablas, bases de datos e imágenes.'],
      ['privacidad', 'Tuyo.|**Solo tuyo.**', 'Tus tareas y tu Cuaderno solo los ves tú.'],
      ['dispositivos', 'Siempre|**contigo**.', 'Móvil, ordenador y web, siempre al día. También sin conexión.']
    ],
    frase: [
      'Reunión con el equipo',
      [
        ['d', 'mañana'],
        ['h', 'a las 10'],
        ['c', '#trabajo'],
        ['i', '!!']
      ]
    ],
    entiende: ['Escribes', 'WHIDER entiende'],
    chips: { d: ['calendar', 'Mañana'], h: ['clock', '10:00'], c: ['briefcase', 'Trabajo'], i: ['flag', 'Importante'] },
    privacidad: ['Sin anuncios', 'Sin seguimiento', 'Tus datos no se venden', 'Borra tu cuenta cuando quieras'],
    plataformas: [
      ['phone', 'Android'],
      ['monitor', 'Windows'],
      ['monitor', 'macOS'],
      ['monitor', 'Linux'],
      ['globe', 'Web']
    ],
    sinConexion: 'También sin conexión',
    tableta: [
      ['inicio', 'Lo **importante**,|primero.', 'Tu día, el mes y los próximos días, en una sola pantalla.'],
      ['tareas', 'Todo|**en su sitio**.', 'Tus vistas, categorías y filtros, con la lista al lado.'],
      ['calendario', 'Planifica|**tu semana**.', 'Arrastra cada tarea a su día y a su hora.'],
      ['cuaderno', 'Tus ideas,|**en orden**.', 'Páginas con listas, casillas, tablas y bases de datos.']
    ],
    grafico: ['Lo **importante**,|primero.', 'Tareas, calendario y notas en una sola app.']
  },
  en: {
    telefono: [
      ['inicio', 'What **matters**,|first.', 'Your day sorts itself, from urgent to whatever can wait.'],
      [
        'escribir',
        'Type it|**like you say it**.',
        'WHIDER picks up the day, the time, the category and the importance.'
      ],
      ['todo-en-uno', 'Tasks, calendar and notes.|**One app.**', 'Your whole day in one place, no more app-hopping.'],
      ['calendario', 'Your month,|**at a glance**.', 'Tap a day and type the task right there.'],
      ['constancia', 'Every day,|**a little better**.', 'Your streak, your daily goal and everything you’ve done.'],
      ['cuaderno', 'Your ideas,|**in order**.', 'Pages with lists, tables, databases and images.'],
      ['privacidad', 'Yours.|**Only yours.**', 'Only you can see your tasks and your Notebook.'],
      ['dispositivos', 'Always|**with you**.', 'Phone, computer and web, always in sync. Even offline.']
    ],
    frase: [
      'Team meeting',
      [
        ['d', 'tomorrow'],
        ['h', 'at 10'],
        ['c', '#work'],
        ['i', '!!']
      ]
    ],
    entiende: ['You type', 'WHIDER understands'],
    chips: { d: ['calendar', 'Tomorrow'], h: ['clock', '10:00'], c: ['briefcase', 'Work'], i: ['flag', 'Important'] },
    privacidad: ['No ads', 'No tracking', 'Your data is never sold', 'Delete your account anytime'],
    plataformas: [
      ['phone', 'Android'],
      ['monitor', 'Windows'],
      ['monitor', 'macOS'],
      ['monitor', 'Linux'],
      ['globe', 'Web']
    ],
    sinConexion: 'Even offline',
    tableta: [
      ['inicio', 'What **matters**,|first.', 'Your day, the month and the days ahead, on one screen.'],
      ['tareas', 'Everything|**in its place**.', 'Your views, categories and filters, with the list alongside.'],
      ['calendario', 'Plan|**your week**.', 'Drag each task to its day and time.'],
      ['cuaderno', 'Your ideas,|**in order**.', 'Pages with lists, checkboxes, tables and databases.']
    ],
    grafico: ['What **matters**,|first.', 'Tasks, calendar and notes in one app.']
  }
};

/** Colores de lo que entiende al escribir (los mismos tonos que la app) */
const TOKEN = { d: E.C.turquesa, h: '#8E8CFF', c: E.C.morado, i: E.C.naranja };

/** La cinta de las ocho capturas: una onda que cruza cada imagen en diagonal, por detrás del teléfono */
const CINTA = E.onda({ x0: -240, x1: TOTAL + 240, centro: 1190, amplitud: 300, periodo: 2 * W, fase: Math.PI / 2 });

/** Titular y subtítulo, centrados arriba */
const cabecera = (titulo, sub, { tam, top = 150, marca = false, ancho = 900 }) =>
  `<div style="position:absolute;left:50px;right:50px;top:${top}px;display:flex;flex-direction:column;align-items:center;text-align:center;z-index:8">
    ${marca ? E.marca(34, 'margin-bottom:46px') : ''}
    <h1 class="h" style="font-size:${tam}px">${E.rico(titulo)}</h1>
    <p class="s" data-cabe style="font-size:38px;margin-top:30px;max-width:${ancho}px;max-height:104px">${sub}</p>
  </div>`;

/** Brillos de cada captura: [x, y, ancho, alto, color, fuerza] */
const luces = (lista) => lista.map(([x, y, w, h, c, f, d]) => E.brillo(x, y, w, h, c, f, d || 60)).join('');
const CALIDO = 'rgba(255,112,58,1)',
  INDIGO = 'rgba(94,92,230,1)',
  AMARILLO = 'rgba(255,214,10,1)',
  TURQUESA = 'rgba(100,210,255,1)',
  MORADO = 'rgba(191,90,242,1)',
  VERDE = 'rgba(48,209,88,1)';

/** Un círculo de cristal con un icono de la app */
const burbuja = (x, y, tam, icono, color = E.C.tinta, desenfoque = 0) =>
  `<div class="cristal" style="left:${x - tam / 2}px;top:${y - tam / 2}px;width:${tam}px;height:${tam}px;border-radius:50%;display:grid;place-items:center;color:${color};z-index:6;${desenfoque ? `filter:blur(${desenfoque}px);` : ''}">${E.ic(icono, Math.round(tam * 0.44), 'stroke-width:1.9')}</div>`;

/* ---------- Las ocho capturas del teléfono ---------- */
const COMPOSICION = {
  inicio(f) {
    const tel = E.sinMarco({ x: 180, y: 640, ancho: 720 });
    // «Por hacer» y su primera tarea, la urgente (sin la raya de debajo)
    const R = f.movil.inicio.r;
    const r = { x: R.urgente.x, y: R.porHacer.y, w: R.urgente.w, h: R.urgente.y + R.urgente.h - 3 - R.porHacer.y };
    const fila = E.enTel(tel, r.x, r.y);
    const esc = fila.k * 1.22,
      m = E.medidaRec(r, esc);
    return {
      luz: luces([
        [540, 900, 1200, 900, CALIDO, 0.42],
        [100, 1760, 900, 800, INDIGO, 0.3],
        [960, 240, 620, 520, AMARILLO, 0.1]
      ]),
      cuerpo:
        E.telefono(f.movil.inicio, tel) +
        E.recorte(f.movil.inicio, r, {
          x: (W - m.w) / 2,
          // Un poco más arriba que el original, para que el borde de abajo no corte la tarea siguiente
          y: fila.y + (r.h * fila.k) / 2 - m.h / 2 - 20,
          escala: esc,
          rot: 2,
          luz: E.C.rojo,
          halo: true
        }),
      marca: true,
      top: 96
    };
  },

  escribir(f, T) {
    const tel = E.sinMarco({ x: 190, y: 600, ancho: 700 });
    const [inicio, tokens] = T.frase;
    const frase = tokens
      .map(([k, t]) => `<span class="tok" data-tok="${k}" style="--c:${TOKEN[k]}">${t}</span>`)
      .join(' ');
    const chips = tokens
      .map(([k]) => {
        const [icono, texto] = T.chips[k];
        return `<span class="pild" data-chip="${k}" style="--c:${TOKEN[k]};gap:11px;padding:0 21px;height:64px;font-size:30px;box-shadow:inset 0 0 0 2px ${TOKEN[k]}AA, 0 0 34px ${TOKEN[k]}55;background:${TOKEN[k]}1F">${E.ic(icono, 30, 'stroke-width:2')}${texto}</span>`;
      })
      .join('');
    const caja = `<div class="cristal" style="left:60px;width:960px;top:566px;padding:44px 44px 40px;z-index:6">
        <div style="display:flex;align-items:center;gap:12px;color:${E.C.gris};font-size:28px;font-weight:600">${E.ic('keyboard', 32)}${T.entiende[0]}</div>
        <p data-cabe style="margin-top:18px;font-size:52px;font-weight:600;letter-spacing:-.02em;line-height:1.36;white-space:nowrap;overflow:hidden">${inicio}<br>${frase}</p>
        <div data-cabe style="display:flex;justify-content:space-between;margin-top:88px;overflow:hidden;padding:8px 4px">${chips}</div>
        <div style="display:flex;align-items:center;gap:12px;margin-top:22px;color:${E.C.amarillo};font-size:28px;font-weight:600">${E.ic('sparkle', 32)}<span class="hl" style="filter:none">${T.entiende[1]}</span></div>
        <svg id="hilos" class="capa" style="overflow:visible"></svg>
      </div>`;
    return {
      luz: luces([
        [540, 860, 1150, 760, CALIDO, 0.38],
        [980, 1560, 760, 760, MORADO, 0.3],
        [80, 1180, 640, 700, TURQUESA, 0.22]
      ]),
      cuerpo: E.telefono(f.movil['nueva-tarea'], tel) + caja,
      css: `.tok { color: #fff; border-radius: 12px; padding: 0 8px; margin: 0 -2px; background: color-mix(in srgb, var(--c) 24%, transparent);
              box-shadow: inset 0 -4px 0 var(--c), 0 0 28px color-mix(in srgb, var(--c) 40%, transparent); }`,
      // Un hilo de cada trozo de la frase a lo que WHIDER entiende de él
      script: `document.fonts.ready.then(() => {
        const svg = document.getElementById('hilos'), base = svg.getBoundingClientRect();
        document.querySelectorAll('[data-tok]').forEach((t) => {
          const c = document.querySelector('[data-chip="' + t.dataset.tok + '"]'), col = getComputedStyle(t).getPropertyValue('--c').trim();
          const a = t.getBoundingClientRect(), b = c.getBoundingClientRect();
          const x1 = a.left + a.width / 2 - base.left, y1 = a.bottom - base.top + 10, x2 = b.left + b.width / 2 - base.left, y2 = b.top - base.top - 8;
          const my = (y1 + y2) / 2;
          svg.insertAdjacentHTML('beforeend', '<path d="M' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + my + ', ' + x2 + ' ' + my + ', ' + x2 + ' ' + y2 + '" fill="none" stroke="' + col + '" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 12" style="filter:drop-shadow(0 0 6px ' + col + ')"/>' +
            '<circle cx="' + x1 + '" cy="' + y1 + '" r="6" fill="' + col + '"/><circle cx="' + x2 + '" cy="' + y2 + '" r="6" fill="' + col + '"/>');
        });
      });`
    };
  },

  'todo-en-uno'(f) {
    return {
      luz: luces([
        [170, 1240, 820, 900, TURQUESA, 0.3],
        [540, 1000, 900, 800, CALIDO, 0.36],
        [910, 1240, 820, 900, MORADO, 0.32]
      ]),
      cuerpo:
        E.telefono(f.movil.calendario, E.sinMarco({ x: -80, y: 880, ancho: 560, rot: -10, z: 2 })) +
        E.telefono(f.movil.cuaderno, E.sinMarco({ x: 600, y: 880, ancho: 560, rot: 10, z: 2 })) +
        E.telefono(f.movil.tareas, E.sinMarco({ x: 210, y: 700, ancho: 660, z: 3 })),
      titular: 'kicker'
    };
  },

  calendario(f) {
    const tel = E.sinMarco({ x: 180, y: 600, ancho: 720 });
    const R = f.movil.calendario.r;
    // La cabecera del día elegido: «Hoy», la fecha, lo hecho y el campo para añadir ahí mismo
    const r = { x: R.dia.x, y: R.dia.y - 4, w: R.dia.w, h: 118 };
    const p = E.enTel(tel, r.x, r.y);
    const esc = p.k * 1.3,
      m = E.medidaRec(r, esc);
    const y = p.y - (m.h - r.h * p.k) / 2;
    const hoy = E.enTel(tel, R.hoy.x + R.hoy.w / 2, R.hoy.y + R.hoy.h / 2);
    return {
      luz: luces([
        [540, 900, 1200, 900, TURQUESA, 0.3],
        [960, 1720, 760, 700, CALIDO, 0.3],
        [80, 1300, 620, 700, INDIGO, 0.26]
      ]),
      cuerpo:
        E.telefono(f.movil.calendario, tel) +
        `<i style="position:absolute;left:${hoy.x - 52}px;top:${hoy.y - 52}px;width:104px;height:104px;border-radius:50%;z-index:5;box-shadow:0 0 0 4px ${E.C.turquesa}, 0 0 50px ${E.C.turquesa}AA"></i>` +
        E.recorte(f.movil.calendario, r, { x: (W - m.w) / 2, y, escala: esc, rot: 1.5, luz: E.C.turquesa, halo: true })
    };
  },

  constancia(f) {
    const tel = E.sinMarco({ x: 180, y: 640, ancho: 720 });
    const R = f.movil.completadas.r,
      r = R.racha;
    // La tarjeta de la racha, más grande, sale por la izquierda: de la nota de «Hoy» a los botones de debajo y con el
    // borde derecho en el hueco entre las tarjetas, sin tapar a medias ninguna cifra
    const arriba = E.enTel(tel, 0, R.nota.y + R.nota.h).y + 8,
      abajo = E.enTel(tel, 0, R.filtros.y).y - 4,
      derecha = E.enTel(tel, r.x + r.w + 5, 0).x;
    const esc = (abajo - arriba) / (r.h + 20),
      m = E.medidaRec(r, esc);
    const x = Math.round(derecha - m.w),
      y = Math.round(arriba);
    return {
      luz: luces([
        [540, 900, 1200, 900, CALIDO, 0.4],
        [120, 1400, 760, 760, 'rgba(255,105,97,1)', 0.3],
        [960, 1780, 720, 640, AMARILLO, 0.16]
      ]),
      cuerpo:
        E.telefono(f.movil.completadas, tel) +
        E.recorte(f.movil.completadas, r, { x, y, escala: esc, rot: -2, luz: E.C.naranja }) +
        // La llama, en la esquina de la tarjeta y fuera del teléfono (sin tapar «Racha»)
        `<div style="position:absolute;left:${x - 62}px;top:${y - 66}px;width:116px;height:116px;border-radius:50%;z-index:6;display:grid;place-items:center;color:#fff;
            background:linear-gradient(150deg,#FFD60A,#FF9F0A 45%,#FF6961);box-shadow:0 0 0 6px rgba(10,10,12,.9), 0 0 70px rgba(255,140,40,.8)">${E.ic('flame', 58, 'stroke-width:2.1')}</div>`
    };
  },

  cuaderno(f) {
    const tel = E.sinMarco({ x: 190, y: 640, ancho: 700 });
    const R = f.movil.cuaderno.r;
    // La lista de casillas y el aviso de debajo, juntos: un trozo de página que sale de la pantalla
    const r = { x: R.casillas.x, y: R.casillas.y, w: R.casillas.w, h: R.aviso.y + R.aviso.h - R.casillas.y };
    const p = E.enTel(tel, r.x, r.y);
    const esc = p.k * 1.26,
      m = E.medidaRec(r, esc);
    return {
      luz: luces([
        [540, 940, 1200, 900, MORADO, 0.36],
        [960, 1760, 720, 640, CALIDO, 0.26],
        [80, 1100, 600, 700, TURQUESA, 0.2]
      ]),
      cuerpo:
        E.telefono(f.movil.cuaderno, tel) +
        E.recorte(f.movil.cuaderno, r, {
          x: p.x + (r.w * p.k) / 2 - m.w / 2,
          y: p.y + (r.h * p.k) / 2 - m.h / 2,
          escala: esc,
          rot: -2,
          luz: E.C.morado,
          halo: true
        }) +
        burbuja(96, 760, 104, 'h1') +
        burbuja(986, 820, 96, 'table') +
        burbuja(80, 1180, 88, 'checklist') +
        burbuja(1000, 1290, 84, 'image', E.C.tinta, 1)
    };
  },

  privacidad(f, T) {
    const tel = E.sinMarco({ x: 190, y: 620, ancho: 700, claro: true });
    const filas = T.privacidad
      .map(
        (t) =>
          `<div style="display:flex;align-items:center;gap:22px"><i style="flex:none;width:56px;height:56px;border-radius:50%;display:grid;place-items:center;color:#06210F;background:${E.C.verde};box-shadow:0 0 28px rgba(48,209,88,.55)">${E.ic('check', 32, 'stroke-width:3')}</i><span>${t}</span></div>`
      )
      .join('');
    return {
      luz: luces([
        [640, 900, 1200, 900, 'rgba(225,230,255,1)', 0.16],
        [140, 1500, 800, 800, VERDE, 0.24],
        [980, 1780, 700, 600, CALIDO, 0.22]
      ]),
      cuerpo:
        E.telefono(f.claro, tel) +
        // De la raya bajo «Caminar 30 minutos» a la de encima de «Llamar al dentista»: no deja nada cortado a medias
        `<div class="cristal" data-cabe style="left:80px;top:1328px;width:920px;height:418px;padding:0 50px;z-index:6;overflow:hidden;display:flex;gap:44px;align-items:center">
          <div style="flex:none;width:132px;height:132px;border-radius:38px;display:grid;place-items:center;color:#fff;background:linear-gradient(150deg,#64D2FF,#30D158);box-shadow:0 0 70px rgba(48,209,88,.5)">${E.ic('shield', 74, 'stroke-width:2')}</div>
          <div style="display:flex;flex-direction:column;gap:30px;font-size:36px;font-weight:600;letter-spacing:-.015em;line-height:1.2">${filas}</div>
        </div>`
    };
  },

  dispositivos(f, T) {
    const pills = T.plataformas
      .map(
        ([icono, t]) =>
          `<span class="pild" style="gap:12px;padding:0 24px;height:64px;font-size:29px">${E.ic(icono, 28)}${t}</span>`
      )
      .join('');
    return {
      luz: luces([
        [540, 1180, 1300, 900, TURQUESA, 0.26],
        [540, 760, 1000, 600, CALIDO, 0.26],
        [960, 1780, 700, 600, INDIGO, 0.3]
      ]),
      cuerpo:
        `<div data-cabe style="position:absolute;left:30px;right:30px;top:560px;display:flex;flex-wrap:wrap;justify-content:center;gap:14px;z-index:6">${pills}</div>` +
        E.portatil(f.pc, { x: 104, y: 812, ancho: 872, sinMarco: true }) +
        E.telefono(f.movil.calendario, E.sinMarco({ x: 650, y: 1090, ancho: 380, z: 4 })) +
        `<span class="pild" style="position:absolute;left:96px;top:1500px;gap:14px;padding:0 28px;height:72px;font-size:31px;z-index:6;color:${E.C.tinta}">${E.ic('cloud', 32)}${T.sinConexion}</span>`
    };
  }
};

/** Una captura del teléfono (la i-ésima, de 0 a 7) */
async function captura(f, T, i, tam) {
  const [clave, titulo, sub] = T.telefono[i];
  const c = COMPOSICION[clave](f, T);
  let cab;
  if (c.titular === 'kicker') {
    const [arriba, grande] = titulo.split('|');
    cab = `<div style="position:absolute;left:50px;right:50px;top:150px;display:flex;flex-direction:column;align-items:center;text-align:center;z-index:8">
      <h1 class="h" style="font-size:${Math.round(tam * 0.5)}px;letter-spacing:-.03em">${E.rico(arriba)}</h1>
      <h1 class="h" style="font-size:${Math.round(tam * 1.18)}px;margin-top:14px">${E.rico(grande)}</h1>
      <p class="s" data-cabe style="font-size:38px;margin-top:30px;max-width:900px;max-height:104px">${sub}</p></div>`;
  } else cab = cabecera(titulo, sub, { tam, top: c.top || 150, marca: c.marca });
  const html =
    E.fondo(W, H) +
    c.luz +
    E.cinta({ w: W, h: H, d: CINTA, desde: i * W, total: TOTAL, grosor: 9 }) +
    cab +
    c.cuerpo +
    E.remate() +
    (c.script ? `<script>${c.script}</script>` : '');
  return { html, css: c.css || '', clave };
}

/* ---------- Gráfico de funciones: 1024 × 500 ---------- */
async function grafico(f, T, out) {
  const [titulo, sub] = T.grafico;
  const tam = await E.medir(titulo.split('|'), 400, 66);
  const R = f.movil.inicio.r;
  const porHacer = Object.assign({}, R.porHacer, { h: R.porHacer.h - 2 });
  const html =
    E.fondo(1024, 500) +
    luces([
      [770, 240, 720, 520, CALIDO, 0.46, 40],
      [180, 500, 520, 360, INDIGO, 0.32, 40],
      [960, 40, 360, 260, AMARILLO, 0.14, 30]
    ]) +
    E.cinta({ w: 1024, h: 500, d: 'M 360 540 C 560 470, 700 120, 1090 60', grosor: 5 }) +
    `<div style="position:absolute;left:64px;width:420px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;z-index:8">
      ${E.marca(21, 'margin-bottom:26px')}<h1 class="h" style="font-size:${tam}px">${E.rico(titulo)}</h1>
      <p class="s" data-cabe style="font-size:21px;margin-top:18px;max-width:390px">${sub}</p></div>` +
    E.recorte(f.movil.inicio, R.cadaDia, { x: 600, y: 44, escala: 0.86, rot: 3, z: 3 }) +
    E.recorte(f.movil.inicio, porHacer, { x: 520, y: 186, escala: 0.98, rot: -2.5, luz: E.C.rojo, z: 4 }) +
    E.remate(0.5);
  return E.pinta(1024, 500, html, out);
}

/* ---------- Capturas de tableta: 2560 × 1440 ---------- */
async function tabletas(f, T, dir) {
  const TW = 2560,
    TH = 1440,
    ancho = 1500,
    alto = E.altoTableta(ancho),
    x = TW - ancho - 120,
    y = Math.round((TH - alto) / 2),
    // Sin marco, la pantalla queda donde estaría con él
    bt = Math.max(2, Math.round(ancho * 0.003)) + Math.round(ancho * 0.017);
  const tam = await E.medir(
    T.tableta.flatMap((t) => t[1].split('|')),
    740,
    124
  );
  const d = E.onda({ x0: -200, x1: TW + 200, centro: 820, amplitud: 330, periodo: 2600, fase: 0.6 });
  const errs = [];
  for (let i = 0; i < T.tableta.length; i++) {
    const [clave, titulo, sub] = T.tableta[i];
    const html =
      E.fondo(TW, TH) +
      luces([
        [x + ancho / 2, TH / 2 - 80, 1900, 1200, [CALIDO, TURQUESA, TURQUESA, MORADO][i], 0.34, 80],
        [300, TH - 60, 1000, 800, INDIGO, 0.3, 80]
      ]) +
      E.cinta({ w: TW, h: TH, d, grosor: 11 }) +
      `<div style="position:absolute;left:150px;width:760px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;z-index:8">
        ${i === 0 ? E.marca(40, 'margin-bottom:56px') : ''}<h1 class="h" style="font-size:${tam}px">${E.rico(titulo)}</h1>
        <p class="s" data-cabe style="font-size:46px;margin-top:38px;max-width:720px">${sub}</p></div>` +
      E.tableta(f.tableta[clave], { x: x + bt, y: y + bt, ancho: ancho - 2 * bt, sinMarco: true }) +
      E.remate();
    errs.push(...(await E.pinta(TW, TH, html, path.join(dir, `tableta-${i + 1}-${clave}.jpg`))));
  }
  return errs;
}

/** Icono para Play: 512 × 512 a sangre (Play pone su máscara), en PNG de 32 bits como pide: con canal alfa, opaco del
 *  todo. Se pinta en un lienzo porque así el PNG sale con el canal alfa; una captura de pantalla opaca sale sin él. */
async function icono(b) {
  const svg = `<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#202020"/><stop offset="1" stop-color="#050505"/></linearGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>
    <rect width="512" height="512" fill="url(#bg)"/>
    <g transform="translate(30.25 39.00) scale(7)"><path d="${E.W_PATH}" fill="none" stroke="#FFFFFF" stroke-opacity=".38" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round" filter="url(#glow)"/>
    <path d="${E.W_PATH}" fill="none" stroke="#FFFFFF" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
  const p = await b.newPage();
  const data = await p.evaluate(async (svg) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  }, svg);
  await p.close();
  const out = path.join(DIR, 'icono-512.png');
  fs.writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
  console.log(path.relative(E.R, out), Math.round(fs.statSync(out).size / 1024) + ' KB');
}

/* ---------- Cada idioma ---------- */
async function idioma(lang, opts) {
  const T = TEXTOS[lang],
    dir = path.join(DIR, lang);
  const f = await E.fotos(lang, opts);
  const errs = [];
  // Todos los titulares del mismo tamaño: el mayor con el que caben todos (menos el de «una sola app», que va aparte)
  const tam = await E.medir(
    T.telefono.filter((t) => t[0] !== 'todo-en-uno').flatMap((t) => t[1].split('|')),
    960,
    126
  );
  for (let i = 0; i < T.telefono.length; i++) {
    const { html, css, clave } = await captura(f, T, i, tam);
    errs.push(...(await E.pinta(W, H, html, path.join(dir, `telefono-${i + 1}-${clave}.jpg`), { css })));
  }
  errs.push(...(await grafico(f, T, path.join(dir, 'grafico-de-funciones.jpg'))));
  errs.push(...(await tabletas(f, T, dir)));
  return errs;
}

module.exports = { TEXTOS, COMPOSICION, captura, grafico, tabletas };

if (require.main === module)
  (async () => {
    const args = process.argv.slice(2);
    const langs = args.filter((a) => a === 'es' || a === 'en');
    const b = await chromium.launch();
    await icono(b);
    await b.close();
    const errs = [];
    for (const lang of langs.length ? langs : ['es', 'en'])
      errs.push(...(await idioma(lang, { capturar: args.includes('--capturar') })));
    await E.cerrar();
    if (errs.length) console.log('Problemas:\n' + errs.join('\n'));
    process.exit(errs.length ? 1 : 0);
  })().catch((e) => {
    console.error(e);
    process.exit(2);
  });
