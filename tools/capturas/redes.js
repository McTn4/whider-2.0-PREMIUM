// Imágenes para las redes sociales y para compartir la web, en español y en inglés, con la app de verdad y el estilo
// «Amanecer» de estudio.js. Necesita la app servida (python3 serve.py 8642, o WHIDER_URL) la primera vez o con --capturar.
//
//   node tools/capturas/redes.js [es|en] [--capturar]
//     → docs/marketing/<idioma>/carrusel-N-….jpg   6 diapositivas de 1080 × 1350 (4:5, Instagram, LinkedIn, Facebook)
//     → docs/marketing/<idioma>/historia-N-….jpg   3 historias de 1080 × 1920 (9:16, Instagram, WhatsApp, TikTok)
//     → sitio/img/og.jpg y sitio/img/og-en.jpg     la imagen que se ve al compartir la web (1200 × 630)
//
// El carrusel es un pequeño relato que se lee deslizando, con un principio de persuasión en cada paso y sin inventar
// nada (ni cifras de usuarios, ni opiniones, ni premios, ni prisas falsas):
//   1. Gancho: una pregunta en la que uno se reconoce (y las tareas sueltas, desordenadas, por toda la imagen).
//   2. El problema: apuntarlo en cinco sitios es olvidarlo en todos.
//   3. Contraste: del desorden a la lista ordenada de la app, con lo urgente arriba.
//   4. Facilidad: escribirlo como lo dices, y cómo lo entiende la app de verdad.
//   5. Unidad y confianza: tareas, calendario y notas en una sola app, sin anuncios ni seguimiento.
//   6. Reciprocidad y un primer paso pequeño (compromiso): gratis, y basta con una tarea para empezar.
// La cinta de luz pasa de una diapositiva a la siguiente, como en la ficha de Google Play: invita a deslizar.
// En las historias, lo importante queda fuera de las franjas que tapan los botones (250 px arriba y 340 abajo).
const path = require('path');
const E = require('./estudio');

const DIR = path.join(E.R, 'docs', 'marketing');
const W = 1080,
  HC = 1350,
  HH = 1920,
  N = 6;

/* ---------- Textos ---------- */
const TEXTOS = {
  es: {
    gancho: ['¿Cuántas cosas|tienes **en la cabeza**|ahora mismo?', 'Desliza'],
    caos: [
      'Pagar el alquiler',
      'Llamar al dentista',
      'Renovar el pasaporte',
      'Comprar pan',
      'Responder el correo',
      'Preparar la presentación',
      'Reservar el hotel',
      'Ir al gimnasio',
      'Enviar la factura',
      'Regar las plantas'
    ],
    problema: [
      'Apuntadas en 5 sitios.|**Olvidadas en todos.**',
      [
        ['note', 'Notas del móvil', 'Comprar pan'],
        ['chat', 'Un chat contigo', 'Pagar el alquiler'],
        ['mail', 'El correo', 'Enviar la factura'],
        ['calendar', 'El calendario', 'Renovar el pasaporte'],
        ['file', 'Un pósit en la nevera', 'Regar las plantas']
      ]
    ],
    contraste: ['Sácalas de ahí.|**WHIDER las ordena.**', 'Lo urgente, arriba. Lo que puede esperar, después.'],
    facilidad: ['Escríbelo|**como lo dices**.', 'Escribes', 'WHIDER lo entiende así'],
    frase: [
      'Reunión con el equipo',
      [
        ['d', 'mañana'],
        ['h', 'a las 10'],
        ['c', '#trabajo'],
        ['i', '!!']
      ]
    ],
    todo: [
      'Tareas, calendario y notas.',
      '**Una sola app.**',
      ['Sin anuncios', 'Sin seguimiento', 'Tus datos no se venden']
    ],
    cta: [
      'Empieza con|**una tarea**.',
      'Gratis y sin anuncios. En el móvil, en el ordenador y en la web.',
      'whider-red.vercel.app',
      'Compártelo con quien lo apunta todo en mil sitios'
    ],
    plataformas: ['Android', 'Windows', 'macOS', 'Linux', 'Web'],
    historias: [
      [
        'Lo **importante**,|primero.',
        'Tu día se ordena solo: de lo urgente a lo que puede esperar.',
        ['Gratis', 'Sin anuncios']
      ],
      [
        '¿Y si tu lista de tareas|**se ordenara sola**?',
        'Escribe lo que tienes que hacer. WHIDER pone primero lo importante.'
      ],
      [
        '**Sé de los primeros**|en probarla.',
        'WHIDER para Android está en pruebas antes de llegar a Google Play.',
        'Acceso anticipado · Android',
        'Pide tu invitación por mensaje privado.'
      ]
    ],
    og: [
      'Lo **importante**,|primero.',
      'Tareas, calendario y notas en una sola app.',
      ['Gratis', 'Sin anuncios', 'Móvil, ordenador y web']
    ]
  },
  en: {
    gancho: ['How many things|are **on your mind**|right now?', 'Swipe'],
    caos: [
      'Pay the rent',
      'Call the dentist',
      'Renew the passport',
      'Buy bread',
      'Reply to the email',
      'Prepare the presentation',
      'Book the hotel',
      'Go to the gym',
      'Send the invoice',
      'Water the plants'
    ],
    problema: [
      'Written down in 5 places.|**Forgotten in all of them.**',
      [
        ['note', 'Phone notes', 'Buy bread'],
        ['chat', 'A chat with yourself', 'Pay the rent'],
        ['mail', 'Your inbox', 'Send the invoice'],
        ['calendar', 'The calendar', 'Renew the passport'],
        ['file', 'A sticky note on the fridge', 'Water the plants']
      ]
    ],
    contraste: ['Get them out of there.|**WHIDER sorts them.**', 'Urgent things on top. What can wait, later.'],
    facilidad: ['Type it|**like you say it**.', 'You type', 'How WHIDER understands it'],
    frase: [
      'Team meeting',
      [
        ['d', 'tomorrow'],
        ['h', 'at 10'],
        ['c', '#work'],
        ['i', '!!']
      ]
    ],
    todo: ['Tasks, calendar and notes.', '**One app.**', ['No ads', 'No tracking', 'Your data is never sold']],
    cta: [
      'Start with|**one task**.',
      'Free and ad-free. On your phone, your computer and the web.',
      'whider-red.vercel.app',
      'Share it with someone who writes things down everywhere'
    ],
    plataformas: ['Android', 'Windows', 'macOS', 'Linux', 'Web'],
    historias: [
      ['What **matters**,|first.', 'Your day sorts itself, from urgent to whatever can wait.', ['Free', 'No ads']],
      ['What if your to-do list|**sorted itself**?', 'Write down what you need to do. WHIDER puts what matters first.'],
      [
        '**Be one of the first**|to try it.',
        'WHIDER for Android is in testing before it reaches Google Play.',
        'Early access · Android',
        'Ask for your invite by direct message.'
      ]
    ],
    og: [
      'What **matters**,|first.',
      'Tasks, calendar and notes in one app.',
      ['Free', 'No ads', 'Phone, computer and web']
    ]
  }
};

/* ---------- Piezas ---------- */

/** Colores de lo que la app entiende al escribir (los mismos tonos que en la app) y de la importancia */
const TOKEN = { d: E.C.turquesa, h: '#8E8CFF', c: E.C.morado, i: E.C.naranja };
const IMPORTANCIA = [E.C.rojo, E.C.naranja, E.C.amarillo, null];
const CALIDO = 'rgba(255,112,58,1)',
  INDIGO = 'rgba(94,92,230,1)',
  AMARILLO = 'rgba(255,214,10,1)',
  TURQUESA = 'rgba(100,210,255,1)',
  MORADO = 'rgba(191,90,242,1)',
  VERDE = 'rgba(48,209,88,1)';
const luces = (lista) => lista.map(([x, y, w, h, c, f, d]) => E.brillo(x, y, w, h, c, f, d || 60)).join('');

/** Una curva suave que pasa por todos los puntos (Catmull-Rom convertida en curvas de Bézier) */
function curva(p) {
  let d = `M ${p[0][0]} ${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      c = p[i + 1],
      e = p[Math.min(p.length - 1, i + 2)];
    const c1 = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6],
      c2 = [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6];
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${c[0]} ${c[1]}`;
  }
  return d;
}

/** La cinta del carrusel: una sola curva que cruza las seis diapositivas (y en cada una pasa por donde no estorba) */
const CINTA = curva([
  [-260, 1000],
  [540, 1240],
  [1080, 930],
  [1620, 1250],
  [2160, 900],
  [2700, 1010],
  [3240, 700],
  [3780, 600],
  [4320, 1000],
  [4860, 1250],
  [5400, 1010],
  [5940, 1130],
  [6740, 880]
]);

/** Flecha hacia la derecha (deslizar) */
const FLECHA =
  '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';

/** Titular (y subtítulo) centrados */
const titular = (t, { top, tam, sub = null, subTam = 38, ancho = 900, izq = 54, der = 54 }) =>
  `<div style="position:absolute;left:${izq}px;right:${der}px;top:${top}px;display:flex;flex-direction:column;align-items:center;text-align:center;z-index:8">
    <h1 class="h" style="font-size:${tam}px">${E.rico(t)}</h1>
    ${sub ? `<p class="s" data-cabe style="font-size:${subTam}px;margin-top:28px;max-width:${ancho}px">${sub}</p>` : ''}
  </div>`;

/** Una tarea suelta, como una pastilla de cristal, con el círculo de la app en el color de su importancia */
const suelta = (t, { x, y, rot = 0, tam = 34, color = null, desenfoque = 0, opacidad = 1, z = 5 }) =>
  `<span class="pild" style="position:absolute;left:${x}px;top:${y}px;transform:translate(-50%,-50%) rotate(${rot}deg);gap:${Math.round(tam * 0.42)}px;padding:0 ${Math.round(tam * 0.7)}px 0 ${Math.round(tam * 0.55)}px;height:${Math.round(tam * 2)}px;font-size:${tam}px;z-index:${z};opacity:${opacidad};${desenfoque ? `filter:blur(${desenfoque}px);` : ''}">
    <i style="flex:none;width:${Math.round(tam * 0.62)}px;height:${Math.round(tam * 0.62)}px;border-radius:50%;box-sizing:border-box;border:${Math.max(2, Math.round(tam * 0.08))}px solid ${color || 'rgba(255,255,255,.45)'};${color ? `box-shadow:0 0 ${Math.round(tam * 0.5)}px ${color}99` : ''}"></i>${t}</span>`;

/** Pastilla sencilla (plataformas, ventajas) */
const pastilla = (t, { icono = null, tam = 30, color = E.C.tinta, extra = '' } = {}) =>
  `<span class="pild" style="gap:${Math.round(tam * 0.42)}px;padding:0 ${Math.round(tam * 0.8)}px;height:${Math.round(tam * 2.15)}px;font-size:${tam}px;color:${color};${extra}">${icono ? E.ic(icono, Math.round(tam * 1.05), 'stroke-width:2') : ''}${t}</span>`;

/** Una ventaja con su marca verde */
const ventaja = (t, tam = 34) =>
  `<span style="display:inline-flex;align-items:center;gap:${Math.round(tam * 0.45)}px;font-size:${tam}px;font-weight:600;letter-spacing:-.015em;white-space:nowrap">
    <i style="flex:none;width:${Math.round(tam * 1.5)}px;height:${Math.round(tam * 1.5)}px;border-radius:50%;display:grid;place-items:center;color:#06210F;background:${E.C.verde};box-shadow:0 0 ${tam}px rgba(48,209,88,.5)">${E.ic('check', Math.round(tam * 0.85), 'stroke-width:3')}</i>${t}</span>`;

/** El icono de la app (la W con su brillo sobre el cuadrado negro) */
const iconoApp = (tam) =>
  `<div style="width:${tam}px;height:${tam}px;border-radius:${Math.round(tam * 0.23)}px;display:grid;place-items:center;background:linear-gradient(180deg,#202020,#050505);
      box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.1), 0 30px 80px rgba(0,0,0,.6), 0 0 140px rgba(255,140,60,.45)">
    <svg width="${Math.round(tam * 0.72)}" height="${Math.round(tam * 0.72)}" viewBox="0 0 64 64" style="overflow:visible"><defs><filter id="iw" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>
    <path d="${E.W_PATH}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round" filter="url(#iw)"/>
    <path d="${E.W_PATH}" fill="none" stroke="#fff" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;

/** La frase escrita, con cada trozo que la app entiende resaltado en su color */
const frase = (T) => {
  const [inicio, tokens] = T.frase;
  return `${inicio}<br>${tokens.map(([k, t]) => `<span class="tok" style="--c:${TOKEN[k]}">${t}</span>`).join(' ')}`;
};
const CSS = `.tok { color: #fff; border-radius: 12px; padding: 0 8px; margin: 0 -2px; background: color-mix(in srgb, var(--c) 24%, transparent);
  box-shadow: inset 0 -4px 0 var(--c), 0 0 28px color-mix(in srgb, var(--c) 40%, transparent); }
  .olvido { -webkit-mask-image: linear-gradient(90deg, #000 20%, rgba(0,0,0,.15) 85%, transparent); mask-image: linear-gradient(90deg, #000 20%, rgba(0,0,0,.15) 85%, transparent); }`;

/** El «Por hacer» de Inicio (la cabecera y su primera tarea, la urgente) sacado del teléfono, como en la ficha de Play */
function porHacer(f, tel, { escala = 1.22, rot = 2, subir = 20 } = {}) {
  const R = f.movil.inicio.r;
  const r = { x: R.urgente.x, y: R.porHacer.y, w: R.urgente.w, h: R.urgente.y + R.urgente.h - 3 - R.porHacer.y };
  const p = E.enTel(tel, r.x, r.y);
  const esc = p.k * escala,
    m = E.medidaRec(r, esc);
  return E.recorte(f.movil.inicio, r, {
    x: p.x + (r.w * p.k) / 2 - m.w / 2,
    y: p.y + (r.h * p.k) / 2 - m.h / 2 - subir,
    escala: esc,
    rot,
    luz: E.C.rojo,
    halo: true,
    z: 5
  });
}

/* ---------- Carrusel: 6 diapositivas de 1080 × 1350 ---------- */
const DIAPOSITIVAS = {
  gancho(f, T, tam) {
    const [t, desliza] = T.gancho;
    // Las tareas sueltas: [x, y, giro, tamaño, desenfoque, importancia (0 urgente … 3 sin)]
    const sitios = [
      [300, 650, -7, 38, 0, 0],
      [820, 610, 6, 29, 2.6, 3],
      [640, 750, 3, 40, 0, 1],
      [190, 840, -4, 30, 3, 3],
      [770, 890, -8, 36, 0, 2],
      [380, 980, 5, 40, 0, 0],
      [860, 1040, 8, 28, 3.4, 3],
      [210, 1110, -6, 34, 0, 3],
      [590, 1130, -3, 32, 1.6, 1],
      [330, 1250, 4, 28, 4, 3]
    ];
    return {
      luz: luces([
        [540, 980, 1200, 800, CALIDO, 0.3],
        [140, 1250, 700, 600, INDIGO, 0.34],
        [960, 560, 600, 500, MORADO, 0.16]
      ]),
      cuerpo:
        titular(t, { top: 150, tam }) +
        sitios
          .map(([x, y, rot, tm, des, imp], i) =>
            suelta(T.caos[i], {
              x,
              y,
              rot,
              tam: tm,
              desenfoque: des,
              opacidad: des ? 0.55 : 1,
              color: IMPORTANCIA[imp]
            })
          )
          .join('') +
        `<span class="pild" style="position:absolute;right:60px;bottom:58px;gap:14px;padding:0 30px;height:76px;font-size:32px;z-index:9;color:#fff;box-shadow:inset 0 0 0 2px rgba(255,159,10,.7), 0 0 40px rgba(255,140,40,.45)">${desliza}${FLECHA}</span>`
    };
  },

  problema(f, T, tam) {
    const [t, sitios] = T.problema;
    const pos = [
      [64, 500, -4],
      [560, 590, 3],
      [110, 760, 2.5],
      [590, 860, -3],
      [150, 1030, -2]
    ];
    const tarjetas = sitios
      .map(
        ([icono, donde, tarea], i) =>
          `<div class="cristal" style="left:${pos[i][0]}px;top:${pos[i][1]}px;width:420px;padding:26px 30px;transform:rotate(${pos[i][2]}deg);z-index:5;opacity:${1 - i * 0.1}">
            <div style="display:flex;align-items:center;gap:14px;color:${E.C.gris};font-size:25px;font-weight:600">${E.ic(icono, 30, 'stroke-width:2')}<span data-cabe style="white-space:nowrap;overflow:hidden">${donde}</span></div>
            <div class="olvido" style="margin-top:14px;font-size:36px;font-weight:600;letter-spacing:-.015em;white-space:nowrap">${tarea}</div>
          </div>`
      )
      .join('');
    // Un hilo que va de un sitio a otro, perdiéndose
    const hilo = `<svg class="capa" style="z-index:4"><path d="M 300 590 C 520 560, 640 640, 770 690 S 420 820, 330 860 S 760 920, 800 960 S 460 1080, 360 1120" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round"/></svg>`;
    return {
      luz: luces([
        [540, 860, 1200, 900, INDIGO, 0.34],
        [900, 1200, 600, 500, CALIDO, 0.22],
        [140, 560, 500, 500, MORADO, 0.16]
      ]),
      cuerpo: titular(t, { top: 150, tam }) + hilo + tarjetas
    };
  },

  contraste(f, T, tam) {
    const [t, sub] = T.contraste;
    const tel = { x: 450, y: 470, ancho: 560 };
    const sueltas = [
      [210, 700, -9, 28, 1.2, 0.85],
      [150, 860, 6, 26, 2.2, 0.7],
      [250, 1010, -4, 25, 3, 0.55],
      [140, 1160, 8, 24, 3.8, 0.45]
    ];
    return {
      luz: luces([
        [700, 900, 1000, 900, CALIDO, 0.38],
        [160, 1000, 600, 800, INDIGO, 0.3],
        [980, 1300, 500, 400, AMARILLO, 0.14]
      ]),
      cuerpo:
        titular(t, { top: 140, tam, sub, subTam: 34 }) +
        sueltas
          .map(([x, y, rot, tm, des, op], i) =>
            suelta(T.caos[(i * 3 + 1) % T.caos.length], {
              x,
              y,
              rot,
              tam: tm,
              desenfoque: des,
              opacidad: op,
              color: IMPORTANCIA[i % 3]
            })
          )
          .join('') +
        E.telefono(f.movil.inicio, tel) +
        porHacer(f, tel, { escala: 1.16, subir: 16 })
    };
  },

  facilidad(f, T, tam) {
    const [t, escribes, entiende] = T.facilidad;
    const R = f.movil['nueva-tarea'].r.caja;
    const esc = 952 / (R.w + 20);
    const caja = `<div class="cristal" style="left:64px;right:64px;top:450px;padding:40px 44px 44px;z-index:6">
        <div style="display:flex;align-items:center;gap:12px;color:${E.C.gris};font-size:28px;font-weight:600">${E.ic('keyboard', 32)}${escribes}</div>
        <p data-cabe style="margin-top:16px;font-size:50px;font-weight:600;letter-spacing:-.02em;line-height:1.36;white-space:nowrap;overflow:hidden">${frase(T)}</p>
      </div>`;
    const flecha = `<div style="position:absolute;left:0;right:0;top:806px;display:flex;flex-direction:column;align-items:center;gap:10px;z-index:7;color:${E.C.amarillo};font-size:28px;font-weight:600">
        <span style="display:flex;align-items:center;gap:12px">${E.ic('sparkle', 32)}<span class="hl" style="filter:none">${entiende}</span></span>
        ${E.ic('down', 40, 'stroke-width:2.4;color:#FFB340')}
      </div>`;
    return {
      luz: luces([
        [540, 700, 1100, 700, CALIDO, 0.3],
        [900, 1200, 700, 600, MORADO, 0.3],
        [160, 1100, 600, 600, TURQUESA, 0.22]
      ]),
      cuerpo:
        titular(t, { top: 140, tam }) +
        caja +
        flecha +
        E.recorte(f.movil['nueva-tarea'], R, { x: 64, y: 930, escala: esc, rot: 0, luz: E.C.naranja, z: 6 })
    };
  },

  todo(f, T, tam) {
    const [arriba, grande, sin] = T.todo;
    return {
      luz: luces([
        [170, 1000, 700, 800, TURQUESA, 0.3],
        [540, 860, 900, 800, CALIDO, 0.34],
        [910, 1000, 700, 800, MORADO, 0.32]
      ]),
      cuerpo:
        `<div style="position:absolute;left:54px;right:54px;top:130px;display:flex;flex-direction:column;align-items:center;text-align:center;z-index:8">
          <h1 class="h" style="font-size:${Math.round(tam * 0.5)}px;letter-spacing:-.03em">${E.rico(arriba)}</h1>
          <h1 class="h" style="font-size:${Math.round(tam * 1.2)}px;margin-top:14px">${E.rico(grande)}</h1></div>` +
        E.telefono(f.movil.calendario, { x: -70, y: 560, ancho: 480, rot: -10, z: 2 }) +
        E.telefono(f.movil.cuaderno, { x: 670, y: 560, ancho: 480, rot: 10, z: 2 }) +
        E.telefono(f.movil.tareas, { x: 255, y: 450, ancho: 570, z: 3 }) +
        `<div class="cristal" data-cabe style="left:54px;right:54px;top:1158px;height:128px;z-index:6;overflow:hidden;display:flex;align-items:center;justify-content:space-evenly;padding:0 20px">
          ${sin.map((s) => ventaja(s, 28)).join('')}</div>`
    };
  },

  cta(f, T, tam) {
    const [t, sub, web, comparte] = T.cta;
    return {
      luz: luces([
        [540, 280, 700, 600, CALIDO, 0.5],
        [540, 1120, 1100, 500, AMARILLO, 0.18],
        [120, 1250, 600, 500, INDIGO, 0.3]
      ]),
      cuerpo:
        `<div style="position:absolute;left:0;right:0;top:130px;display:flex;justify-content:center;z-index:8">${iconoApp(190)}</div>` +
        titular(t, { top: 380, tam, sub, subTam: 36, ancho: 860 }) +
        `<div data-cabe style="position:absolute;left:40px;right:40px;top:850px;display:flex;flex-wrap:wrap;justify-content:center;gap:12px;z-index:8">
          ${T.plataformas.map((p) => pastilla(p, { tam: 26 })).join('')}</div>` +
        `<div style="position:absolute;left:0;right:0;top:990px;display:flex;justify-content:center;z-index:8">
          <span style="display:inline-flex;align-items:center;gap:18px;height:104px;padding:0 46px;border-radius:999px;font-size:46px;font-weight:700;letter-spacing:-.02em;color:#fff;
            background:linear-gradient(#16171B,#16171B) padding-box, ${E.AMANECER} border-box;border:3px solid transparent;box-shadow:0 0 60px rgba(255,140,40,.45), 0 20px 50px rgba(0,0,0,.5)">${E.ic('globe', 44, 'stroke-width:2')}${web}</span></div>` +
        `<div data-cabe style="position:absolute;left:60px;right:60px;top:1170px;display:flex;justify-content:center;align-items:center;gap:14px;z-index:8;color:${E.C.gris};font-size:29px;font-weight:500;white-space:nowrap;overflow:hidden">${E.ic('share', 32)}${comparte}</div>`
    };
  }
};
const ORDEN = ['gancho', 'problema', 'contraste', 'facilidad', 'todo', 'cta'];

async function carrusel(f, T, dir) {
  // Todos los titulares del mismo tamaño (menos el de «una sola app», que va aparte): el mayor con el que caben todos
  const lineas = [T.gancho[0], T.problema[0], T.contraste[0], T.facilidad[0], T.cta[0]].flatMap((t) => t.split('|'));
  const tam = await E.medir(lineas, 960, 118);
  const errs = [];
  for (let i = 0; i < N; i++) {
    const clave = ORDEN[i];
    const c = DIAPOSITIVAS[clave](f, T, clave === 'todo' ? (await E.medir([T.todo[1]], 900, 150)) / 1.2 : tam);
    const html =
      E.fondo(W, HC) +
      c.luz +
      E.cinta({ w: W, h: HC, d: CINTA, desde: i * W, total: N * W, grosor: 8 }) +
      (i < N - 1 ? `<div style="position:absolute;left:60px;top:58px;z-index:9">${E.marca(28)}</div>` : '') +
      c.cuerpo +
      E.remate();
    errs.push(...(await E.pinta(W, HC, html, path.join(dir, `carrusel-${i + 1}-${clave}.jpg`), { css: CSS })));
  }
  return errs;
}

/* ---------- Historias: 3 de 1080 × 1920 ---------- */
async function historias(f, T, dir) {
  const errs = [];
  // Cada historia se ve sola, a pantalla completa: cada titular con su propio tamaño
  const tamDe = (t, max) => E.medir(t.split('|'), 940, max);
  const onda = (centro, fase) => E.onda({ x0: -200, x1: W + 200, centro, amplitud: 260, periodo: 2 * W, fase });
  const pinta = (html, nombre) =>
    E.pinta(W, HH, E.fondo(W, HH) + html + E.remate(), path.join(dir, nombre), { css: CSS });

  // 1. Lo importante, primero: la lista de «Por hacer» de la app, bien grande, ordenada por importancia
  {
    const [t, sub, ventajas] = T.historias[0];
    const R = f.movil.inicio.r.porHacer;
    errs.push(
      ...(await pinta(
        luces([
          [540, 1150, 1200, 1000, CALIDO, 0.42],
          [120, 1700, 800, 700, INDIGO, 0.32],
          [960, 400, 600, 500, AMARILLO, 0.12]
        ]) +
          E.cinta({ w: W, h: HH, d: onda(1200, 0.4), grosor: 9 }) +
          `<div style="position:absolute;left:0;right:0;top:270px;display:flex;justify-content:center;z-index:9">${E.marca(32)}</div>` +
          titular(t, { top: 350, tam: await tamDe(t, 140), sub, subTam: 40 }) +
          E.recorte(f.movil.inicio, R, { x: 80, y: 860, escala: 920 / (R.w + 20), rot: -2, luz: E.C.rojo, z: 5 }) +
          `<div style="position:absolute;left:0;right:0;top:1480px;display:flex;justify-content:center;gap:16px;z-index:8">${ventajas.map((v) => pastilla(v, { icono: 'check', tam: 32, color: '#fff' })).join('')}</div>`,
        'historia-1-importante.jpg'
      ))
    );
  }

  // 2. ¿Y si se ordenara sola?: las tareas sueltas, alrededor; en el teléfono, ya ordenadas
  {
    const [t, sub] = T.historias[1];
    const tel = { x: 260, y: 700, ancho: 560 };
    const sueltas = [
      [130, 800, -8, 26, 1, 0],
      [960, 880, 7, 25, 1.8, 2],
      [110, 1030, 5, 24, 2.6, 3],
      [970, 1110, -6, 24, 3.2, 1],
      [150, 1270, -3, 23, 3.8, 3]
    ];
    errs.push(
      ...(await pinta(
        luces([
          [540, 1150, 1100, 1000, CALIDO, 0.4],
          [100, 900, 600, 800, INDIGO, 0.3],
          [980, 1500, 600, 600, MORADO, 0.24]
        ]) +
          E.cinta({ w: W, h: HH, d: onda(1060, 2.6), grosor: 9 }) +
          titular(t, { top: 280, tam: await tamDe(t, 130), sub, subTam: 38 }) +
          sueltas
            .map(([x, y, rot, tm, des, imp], i) =>
              suelta(T.caos[(i * 2 + 3) % T.caos.length], {
                x,
                y,
                rot,
                tam: tm,
                desenfoque: des,
                opacidad: 0.8 - i * 0.08,
                color: IMPORTANCIA[imp],
                z: 6
              })
            )
            .join('') +
          E.telefono(f.movil.inicio, tel) +
          porHacer(f, tel, { escala: 1.3, rot: -2, subir: 10 }),
        'historia-2-ordena.jpg'
      ))
    );
  }

  // 3. Acceso anticipado: la invitación a probar la app de Android antes de que llegue a Google Play (sin prisas ni
  //    plazas inventadas). La tarjeta tapa justo dos tareas enteras del teléfono, de raya a raya
  {
    const [t, sub, sello, pide] = T.historias[2];
    const tel = { x: 230, y: 860, ancho: 620, claro: true };
    const R = f.claro.r.cadaDia;
    const arriba = E.enTel(tel, 0, R.y + 95).y,
      abajo = E.enTel(tel, 0, R.y + R.h + 1).y;
    errs.push(
      ...(await pinta(
        luces([
          [540, 1200, 1200, 1000, VERDE, 0.2],
          [540, 900, 1000, 800, CALIDO, 0.34],
          [100, 1700, 700, 600, INDIGO, 0.3]
        ]) +
          E.cinta({ w: W, h: HH, d: onda(1250, 4.4), grosor: 9 }) +
          `<div style="position:absolute;left:0;right:0;top:268px;display:flex;justify-content:center;z-index:9">${pastilla(sello, { icono: 'bolt', tam: 30, color: '#fff', extra: 'box-shadow:inset 0 0 0 2px rgba(48,209,88,.75), 0 0 40px rgba(48,209,88,.35)' })}</div>` +
          titular(t, { top: 380, tam: await tamDe(t, 130), sub, subTam: 38 }) +
          E.telefono(f.claro, tel) +
          `<div class="cristal" data-cabe style="left:70px;right:70px;top:${Math.round(arriba)}px;height:${Math.round(abajo - arriba)}px;z-index:7;overflow:hidden;display:flex;align-items:center;gap:30px;padding:0 44px">
            <div style="flex:none;width:100px;height:100px;border-radius:30px;display:grid;place-items:center;color:#fff;background:${E.AMANECER};box-shadow:0 0 60px rgba(255,140,40,.5)">${E.ic('send', 50, 'stroke-width:2')}</div>
            <div style="font-size:42px;font-weight:700;letter-spacing:-.02em;line-height:1.15">${pide}</div></div>`,
        'historia-3-pruebala.jpg'
      ))
    );
  }
  return errs;
}

/* ---------- Imagen para compartir la web: 1200 × 630 ---------- */
async function og(f, T, out) {
  const [t, sub, ventajas] = T.og;
  const tam = await E.medir(t.split('|'), 560, 96);
  const tel = { x: 790, y: 64, ancho: 340 };
  const html =
    E.fondo(1200, 630) +
    luces([
      [940, 330, 760, 640, CALIDO, 0.46, 50],
      [160, 640, 640, 420, INDIGO, 0.32, 50],
      [1120, 40, 420, 300, AMARILLO, 0.14, 40]
    ]) +
    E.cinta({ w: 1200, h: 630, d: 'M 420 700 C 640 600, 760 200, 1290 90', grosor: 6 }) +
    `<div style="position:absolute;left:72px;width:600px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;z-index:8">
      ${E.marca(26, 'margin-bottom:34px')}<h1 class="h" style="font-size:${tam}px">${E.rico(t)}</h1>
      <p class="s" data-cabe style="font-size:28px;margin-top:22px;max-width:560px">${sub}</p>
      <div data-cabe style="display:flex;flex-wrap:wrap;gap:10px;margin-top:34px">${ventajas.map((v, i) => pastilla(v, { icono: i < 2 ? 'check' : null, tam: 20 })).join('')}</div></div>` +
    E.telefono(f.movil.inicio, tel) +
    porHacer(f, tel, { escala: 1.32, rot: -2.5, subir: 4 }) +
    E.remate(0.5);
  return E.pinta(1200, 630, html, out, { css: CSS, calidad: 88 });
}

/* ---------- Cada idioma ---------- */
async function idioma(lang, opts) {
  const T = TEXTOS[lang],
    dir = path.join(DIR, lang);
  const f = await E.fotos(lang, opts);
  return [
    ...(await carrusel(f, T, dir)),
    ...(await historias(f, T, dir)),
    ...(await og(f, T, path.join(E.R, 'sitio', 'img', lang === 'es' ? 'og.jpg' : 'og-en.jpg')))
  ];
}

module.exports = { TEXTOS, DIAPOSITIVAS };

if (require.main === module)
  (async () => {
    const args = process.argv.slice(2);
    const langs = args.filter((a) => a === 'es' || a === 'en');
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
