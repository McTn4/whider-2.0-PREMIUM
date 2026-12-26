// El recorrido de una persona por WHIDER en el ordenador, para un navegador que Playwright no maneja: el Safari del Mac.
// No sabe con qué se pulsa: recibe un navegador con lo justo (abre, recarga, js, clic, escribe, tecla).
'use strict';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const INTRO = '\uE007',
  MAYUS = '\uE008',
  SUELTA = '\uE000';

/** En la página: lo que va pasando (qué se pulsa, qué se abre y qué se vuelve a dibujar), para saber por qué algo no responde */
function apunta() {
  if (window.pasa) return;
  const quien = (e) =>
    !e || !e.tagName
      ? String(e && e.nodeName)
      : e.tagName.toLowerCase() +
        (typeof e.className === 'string' && e.className ? '.' + e.className.trim().replace(/\s+/g, '.') : '');
  const pasa = (window.pasa = []);
  const pon = (x) => {
    pasa.push(Math.round(performance.now()) + ' ' + x);
    if (pasa.length > 40) pasa.shift();
  };
  ['pointerdown', 'mousedown', 'mouseup', 'click'].forEach((t) =>
    window.addEventListener(t, (e) => pon(t + ' ' + quien(e.target)), true)
  );
  // Lo que se escribe seguido, en una sola línea
  window.addEventListener(
    'keydown',
    (e) => {
      const donde = 'teclas en ' + quien(e.target) + ':',
        i = pasa.length - 1;
      if (i >= 0 && pasa[i].includes(donde)) pasa[i] += e.key;
      else pon(donde + e.key);
    },
    true
  );
  ['blur', 'focus', 'resize', 'popstate'].forEach((t) => window.addEventListener(t, () => pon('ventana:' + t)));
  document.addEventListener('visibilitychange', () => pon('ventana:' + document.visibilityState));
  [
    ['ventanas', '#sheetRoot'],
    ['avisos', '.toast-root'],
    ['barra', '#topbar']
  ].forEach(([que, css]) => {
    const e = document.querySelector(css);
    if (!e) return;
    new MutationObserver((l) => {
      const mas = l.flatMap((m) => [...m.addedNodes]),
        menos = l.flatMap((m) => [...m.removedNodes]);
      pon(que + ' +' + (que === 'barra' ? mas.length : mas.map(quien).join()) + ' -' + menos.length);
    }).observe(e, { childList: true });
  });
}
/** Dónde se ha quedado: lo último que ha pasado, qué hay delante y si la ventana del navegador atiende */
const queda = (n) =>
  n.js(() => {
    const b = document.querySelector('#topbar .tb-new'),
      r = b && b.getBoundingClientRect(),
      e = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return {
      ahora: Math.round(performance.now()),
      pasa: window.pasa,
      delante: [...document.querySelectorAll('.sheet-layer, .menu-layer, .alert-layer')].map((x) => x.className),
      enNuevaTarea: e && (typeof e.className === 'string' ? e.className : e.tagName),
      foco: document.hasFocus(),
      visible: document.visibilityState,
      errores: window.Whider.Errors.list().slice(0, 3)
    };
  });

/**
 * @param {any} n        el navegador
 * @param {(c: any, m: string, x?: any) => boolean} ok
 * @param {{ red?: (hay: boolean) => Promise<void>, permiso?: () => Promise<void>, aviso?: (re: RegExp) => Promise<void>, foto?: (que: string, re?: RegExp) => any, visto?: (que: string, t: string) => void }} o
 *   red: quita o devuelve la conexión · permiso: pulsa «Permitir» en la ventana del navegador que pregunta por las notificaciones
 *   aviso: espera a ver ese aviso en la pantalla · foto: guarda lo que se ve y comprueba que se lee eso · visto: lo apunta
 */
module.exports = async function recorrido(n, ok, o) {
  const foto = o.foto || (() => {}),
    visto = o.visto || (() => {});
  /** Espera hasta 12 segundos a que se cumpla en la página */
  const cumple = async (f, ...args) => {
    for (let i = 0; i < 48; i++) {
      if (await n.js(f, ...args).catch(() => false)) return true;
      await sleep(250);
    }
    return false;
  };
  const lista = async () => {
    const bien = await cumple(
      () => !!(window.Whider && window.Whider.State && document.querySelector('.screen.active'))
    );
    if (!bien) throw new Error('la app no llega a enseñar su primera pantalla');
    // Desde aquí, la propia app guarda los errores que haya
    await n.js(() => window.Whider.Errors.setEnabled(true));
    await n.js(apunta);
  };
  const ve = (s) => n.clic('#topbar .tb-item[data-go="' + s + '"]');
  /** Nada se sale por los lados y, en el móvil, la barra de abajo se ve entera */
  const cabe = async (donde) => {
    const m = await n.js(() => {
      const ancho = document.documentElement.clientWidth,
        d = document.querySelector('.dock'),
        v = window.visualViewport;
      const fuera = [
        ...document.querySelectorAll(
          '.screen.active button, .screen.active input, .screen.active h1, .screen.active h2'
        )
      ]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width && r.right > ancho + 1 && !e.closest('[class*=scroll], .chips, .seg, .cal-week, .wk-grid');
        })
        .slice(0, 3)
        .map((e) => e.className + ' ' + (e.innerText || '').slice(0, 20));
      const r = d && getComputedStyle(d).display !== 'none' ? d.getBoundingClientRect() : null;
      return {
        sobra: document.documentElement.scrollWidth - ancho,
        fuera: fuera,
        barra: r ? Math.round((v ? v.height + v.offsetTop : innerHeight) - r.bottom) : null
      };
    });
    ok(m.sobra <= 0 && !m.fuera.length && (m.barra === null || m.barra >= 0), donde + ': todo cabe en la pantalla', m);
  };

  /* ---------- La portada y la presentación ---------- */
  await n.abre('/');
  ok(
    await cumple(
      () =>
        /WHIDER/.test(document.title) && document.documentElement.scrollWidth <= document.documentElement.clientWidth
    ),
    'la portada se abre y cabe a lo ancho'
  );
  await n.clic('header.top .btn.primary');
  await lista();
  // Lo que mide cada parte de la barra de arriba cada vez que se dibuja y al llegar la letra
  await n.js(() => {
    const t = document.querySelector('#topbar'),
      partes = '.tb-brand, .tb-nav, .tb-search, .tb-new, .tb-me';
    window.barra = [];
    window.mideBarra = (que) =>
      window.barra.push(
        [
          que,
          Math.round(performance.now()),
          t.className.replace('topbar', ''),
          [...t.querySelectorAll(partes)].map((e) => Math.round(e.getBoundingClientRect().width * 10) / 10).join('/'),
          innerWidth,
          [...document.fonts].map((f) => f.status).join('+')
        ].join(' ')
      );
    // Lo que la propia app ve al medir
    const mide = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      const r = mide.call(this);
      if (this.className === 'tb-nav' || this.className === 'tb-tools') {
        const marca = t.querySelector('.tb-brand');
        window.barra.push(
          ' ve ' +
            [this.className, t.className.replace('topbar', ''), r.left.toFixed(1), r.right.toFixed(1)].join(' ') +
            (marca
              ? ' · marca hasta ' + mide.call(marca).right.toFixed(1) + ' + ' + getComputedStyle(marca).marginRight
              : '')
        );
      }
      return r;
    };
    new MutationObserver(() => window.mideBarra('dibuja')).observe(t, {
      childList: true,
      attributes: true,
      attributeFilter: ['class']
    });
    ['loading', 'loadingdone'].forEach((e) => document.fonts.addEventListener(e, () => window.mideBarra(e)));
    window.mideBarra('empieza');
  });
  ok(await cumple(() => window.Whider.Onboarding.isOpen()), '«Abrir» lleva a la app y sale la presentación');
  const pasos = [];
  for (let i = 0; i < 6 && (await n.js(() => window.Whider.Onboarding.isOpen())); i++) {
    const paso = await n.js(() => document.querySelector('#onboardingRoot h1').innerText);
    pasos.push(paso);
    if (paso === 'Tu perfil') await foto('0-perfil', /Tu perfil/);
    if (await n.js(() => !!document.querySelector('.ob-input'))) await n.escribe('.ob-input', 'Prueba');
    // Solo para mí y, si lo pregunta, sin avisos (el permiso es una ventana del sistema)
    const opcion = await n.js(() => {
      const x = [...document.querySelectorAll('.ob-use')];
      return !x.length ? 0 : document.querySelector('.ob-uses use[href="#i-moon"]') ? 2 : 1;
    });
    if (opcion) await n.clic('.ob-use:nth-child(' + opcion + ')');
    await n.clic('.ob-foot .btn.primary');
    // En un iPhone simulado, un toque puede tardar varios segundos
    await cumple(
      (t) => !window.Whider.Onboarding.isOpen() || document.querySelector('#onboardingRoot h1').innerText !== t,
      paso
    );
    await sleep(700);
  }
  ok(
    !(await n.js(() => window.Whider.Onboarding.isOpen())) &&
      (await n.js(() => window.Whider.State.displayName())) === 'Prueba',
    'la presentación se termina y guarda el nombre (' + pasos.join(' · ') + ')'
  );
  await cabe('Inicio');
  await foto('1-inicio', /Nada por hacer hoy/i);
  // Se recoge según lo que ocupan sus letras: si se midió antes de que llegaran, al medirla otra vez cambia
  const barra = await n.js(() => {
    const t = document.querySelector('#topbar');
    const mide = () => {
      const izq = t.querySelector('.tb-nav').getBoundingClientRect(),
        der = t.querySelector('.tb-tools').getBoundingClientRect();
      return { ancho: innerWidth, como: t.className, hueco: Math.round(der.left - izq.right) };
    };
    const antes = mide();
    if (window.mideBarra) window.mideBarra('al mirarla');
    window.Whider.Topbar.fit();
    return { antes, despues: mide(), diario: window.barra };
  });
  ok(
    barra.antes.como === barra.despues.como && barra.antes.hueco >= 24,
    'la barra de arriba se recoge según el ancho que ocupan sus letras (' + JSON.stringify(barra.antes) + ')',
    { antes: barra.antes, despues: barra.despues }
  );
  visto('La barra de arriba', barra.diario.join('\n'));

  /* ---------- Tareas ---------- */
  const campo = '#screen-home .composer input';
  await n.escribe(campo, 'Comprar pan' + INTRO);
  ok(
    await cumple(() =>
      [...document.querySelectorAll('#screen-home .todo-sec .task-title')].some((x) => x.textContent === 'Comprar pan')
    ),
    'una tarea escrita en Inicio sale en «Por hacer»',
    await n.js((c) => {
      const e = document.querySelector(c);
      return {
        campo: e && e.value,
        activo: document.activeElement && document.activeElement.className,
        foco: document.hasFocus(),
        visible: document.visibilityState,
        tareas: window.Whider.State.tasks.map((t) => t.text)
      };
    }, campo)
  );
  await n.escribe(campo, 'Llamar al banco mañana a las 10' + INTRO);
  ok(
    await cumple(() => {
      const W = window.Whider;
      return W.State.tasks.some(
        (t) => t.text === 'Llamar al banco' && t.time === '10:00' && t.date === W.U.addDays(W.U.today(), 1)
      );
    }),
    '«mañana a las 10» pone el día y la hora',
    await n.js(() => window.Whider.State.tasks.map((t) => [t.text, t.date, t.time]))
  );
  await n.clic('#screen-home .todo-sec .task .check');
  ok(
    await cumple(() => window.Whider.State.tasks.some((t) => t.text === 'Comprar pan' && t.done)),
    'se completa al pulsar su círculo'
  );
  await n.clic('#screen-home .done-toggle');
  await sleep(400);
  await n.clic('#screen-home .done-sec .task .check');
  ok(
    await cumple(() => window.Whider.State.tasks.some((t) => t.text === 'Comprar pan' && !t.done)),
    'y desde «1 hecha hoy» se puede desmarcar'
  );
  // Lo que va pasando con el permiso: los cambios que le llegan a la app y lo que hace el navegador
  await n.js(() => {
    const t0 = Date.now(),
      W = window.Whider;
    window.cambios = [];
    const apunta = (...x) => window.cambios.push([Date.now() - t0, ...x, W.Notify.permission()].join(' '));
    W.State.subscribe((que) => apunta('app:' + que));
    if (!('Notification' in window)) return;
    const pide = Notification.requestPermission.bind(Notification);
    Notification.requestPermission = (f) => {
      apunta('se pregunta');
      const r = pide((x) => {
        apunta('contesta la función:' + x);
        if (f) f(x);
      });
      if (r && r.then) r.then((x) => apunta('contesta la promesa:' + x));
      return r;
    };
    let antes = Notification.permission;
    setInterval(() => {
      if (Notification.permission === antes) return;
      antes = Notification.permission;
      apunta('ha cambiado');
    }, 50);
    if (navigator.permissions)
      navigator.permissions.query({ name: 'notifications' }).then(
        (q) => (q.onchange = () => apunta('avisa del cambio:' + q.state)),
        (e) => apunta('no deja consultarlo:' + e.message)
      );
  });
  await n.clic('#topbar .tb-new');
  ok(
    await cumple(() => {
      const e = document.activeElement;
      return !!e && e.classList.contains('qa-input');
    }),
    '«Nueva tarea» se abre lista para escribir'
  );
  await n.escribe('.qa-input', 'Pagar el alquiler' + INTRO);
  ok(await cumple(() => window.Whider.State.tasks.some((t) => t.text === 'Pagar el alquiler')), 'y la añade');
  if (o.permiso) {
    await o.permiso();
    ok(
      await cumple(
        () =>
          window.Whider.Notify.permission() === 'granted' &&
          !/Activar notificaciones/.test(document.querySelector('#screen-home').innerText)
      ),
      'al permitir las notificaciones, Inicio deja de ofrecerlas',
      await n.js(() => ({
        permiso: window.Whider.Notify.permission(),
        ahora: document.querySelector('#screen-home').innerText.match(/[^\n]*otificaciones[^\n]*/g),
        avisos: [...document.querySelectorAll('.toast')].map((t) => t.textContent)
      }))
    );
    if (o.aviso) {
      // Un aviso de verdad: una tarea que vence en este minuto
      await n.js(() => {
        const W = window.Whider,
          d = new Date();
        const hora = [d.getHours(), d.getMinutes()].map((x) => String(x).padStart(2, '0')).join(':');
        W.State.addTask({ text: 'Sacar la basura', date: W.U.today(), time: hora, warn: true });
      });
      await o.aviso(/hora l[ií]mite/i);
      await n.js(() => {
        const S = window.Whider.State;
        S.tasks.filter((t) => t.text === 'Sacar la basura').forEach((t) => S.removeTask(t.id));
      });
    }
    visto('Lo que ha pasado con el permiso', (await n.js(() => window.cambios)).join(' | '));
  }
  await n.js(() => {
    for (let i = 0; i < 4 && window.Whider.Sheet.closeTop(); i++);
  });
  await sleep(500);
  await n.clic('#screen-home .task-title', 'Comprar pan');
  ok(await cumple(() => !!document.querySelector('.sheet-layer.open')), 'al pulsar una tarea se abre su ficha');
  await sleep(500);
  const titulo = await n.js(() => {
    const e = [...document.querySelectorAll('.sheet-layer.open textarea, .sheet-layer.open input[type=text]')].find(
      (x) => x.value === 'Comprar pan'
    );
    if (!e) return '';
    e.setAttribute('data-prueba', 'titulo');
    return 'si';
  });
  if (ok(titulo === 'si', 'con su nombre, que se puede cambiar')) {
    await n.escribe('[data-prueba=titulo]', ' integral');
    await n.clic('.sheet-layer.open button', 'Guardar');
    ok(
      await cumple(() => window.Whider.State.tasks.some((t) => t.text === 'Comprar pan integral')),
      'y queda guardado',
      await n.js(() => window.Whider.State.tasks.map((t) => t.text))
    );
  }
  await n.js(() => {
    for (let i = 0; i < 4 && window.Whider.Sheet.closeTop(); i++);
  });
  await sleep(500);
  await ve('tasks');
  ok(await cumple(() => window.Whider.State.activeScreen === 'tasks'), 'Tareas se abre desde la barra');
  await cabe('Tareas');

  /* ---------- Calendario ---------- */
  await ve('calendar');
  ok(
    await cumple(() => document.querySelectorAll('#screen-calendar .cal-day, #screen-calendar .mg-add').length > 27),
    'Calendario enseña el mes'
  );
  await cabe('Calendario, mes');
  for (const v of ['Semana', 'Agenda', 'Mes']) {
    await n.clic('#screen-calendar button', v);
    await sleep(500);
    ok(
      await n.js((x) => {
        const b = [...document.querySelectorAll('#screen-calendar button.active')].map((e) => e.innerText.trim());
        return b.includes(x);
      }, v),
      'pasa a «' + v + '»'
    );
    await cabe('Calendario, ' + v.toLowerCase());
    if (v === 'Semana') await foto('2-semana', /Semana/);
  }

  /* ---------- Cuaderno ---------- */
  await ve('notes');
  await n.clic('#screen-notes button', 'Nueva página');
  await sleep(500);
  await n.clic('.menu button, .sheet-layer.open .cell, .sheet-layer.open button', 'Página en blanco');
  ok(
    await cumple(
      () =>
        !!window.Whider.State.ui.page &&
        !!document.activeElement &&
        (document.activeElement.isContentEditable || /TEXTAREA|INPUT/.test(document.activeElement.tagName))
    ),
    'una página nueva se abre lista para escribir',
    await n.js(() => ({
      p: window.Whider.State.ui.page,
      a: document.activeElement && document.activeElement.className
    }))
  );
  for (const t of ['Lista de la compra' + INTRO, '[] Leche' + INTRO, 'Huevos' + INTRO, 'Pan']) {
    await n.tecla(t);
    await sleep(250);
  }
  await sleep(1200);
  const pagina = await n.js(() => {
    const W = window.Whider,
      d = document.querySelector('#screen-notes');
    return {
      titulo: W.Pages.title(W.Pages.get(W.State.ui.page)),
      casillas: d.querySelectorAll('.bk-check, [data-type=todo], .bk-todo').length,
      texto: d.innerText.replace(/\s+/g, ' ').slice(0, 300)
    };
  });
  ok(
    pagina.titulo === 'Lista de la compra' &&
      /Leche/.test(pagina.texto) &&
      /Huevos/.test(pagina.texto) &&
      /Pan/.test(pagina.texto),
    'se escribe el título y una lista de casillas',
    pagina
  );
  // Intro en una casilla vacía sale de la lista; Mayús + Intro es un salto de línea sin salir del bloque
  for (const t of [INTRO, INTRO, 'Pagar', MAYUS + INTRO + SUELTA, 'con tarjeta', INTRO, 'Fin']) {
    await n.tecla(t);
    await sleep(250);
  }
  const bloques = await n.js(() =>
    [...document.querySelectorAll('#screen-notes .bk')].map(
      (b) => b.dataset.t + ':' + (b.querySelector('.bk-text') || b).textContent
    )
  );
  ok(
    bloques.slice(-3).join('|') === 'todo:Pan|p:Pagar\ncon tarjeta|p:Fin',
    'Intro y Mayús + Intro hacen lo suyo en el Cuaderno',
    bloques
  );
  await cabe('Cuaderno, página');
  await foto('3-cuaderno', /Lista de la compra/i);

  /* ---------- Ajustes, y todo sigue al volver ---------- */
  await n.js(() => {
    if (document.activeElement) document.activeElement.blur();
  });
  await ve('home');
  await sleep(500);
  await n.clic('#topbar .tb-me');
  ok(await cumple(() => !!document.querySelector('.acct-sheet, .acct-pop')), 'tu foto abre tu cuenta y los ajustes');
  const tema = await n.js(() => window.Whider.State.settings.theme);
  await n.js(() => {
    for (let i = 0; i < 4 && window.Whider.Sheet.closeTop(); i++);
    if (window.Whider.Menu.close) window.Whider.Menu.close();
  });
  await n.js((x) => window.Whider.State.setSetting('theme', x), tema === 'light' ? 'dark' : 'light');
  await sleep(1200);
  await n.recarga();
  await lista();
  const vuelve = await n.js(() => {
    const S = window.Whider.State;
    return {
      tareas: S.tasks
        .map((t) => t.text)
        .sort()
        .join(),
      paginas: window.Whider.Pages.all ? window.Whider.Pages.all().length : -1,
      tema: S.settings.theme,
      presentacion: window.Whider.Onboarding.isOpen()
    };
  });
  ok(
    vuelve.tareas === 'Comprar pan integral,Llamar al banco,Pagar el alquiler' &&
      vuelve.tema !== tema &&
      !vuelve.presentacion,
    'al recargar siguen las tareas y los ajustes, sin repetir la presentación',
    vuelve
  );
  await ve('notes');
  await n.clic('#screen-notes .pt-item', 'Lista de la compra');
  ok(
    await cumple(() => /Leche[\s\S]*Huevos[\s\S]*Pan/.test(document.querySelector('#screen-notes').innerText)),
    'y la página, con todo lo escrito',
    await n.js(() => document.querySelector('#screen-notes').innerText.slice(0, 200))
  );

  /* ---------- Sin conexión ---------- */
  if (o.red) {
    const guardada = await cumple(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller));
    if (ok(guardada, 'la app queda guardada para usarla sin conexión')) {
      await o.red(false);
      await n.recarga();
      const abre = await cumple(
        () =>
          !!(
            window.Whider &&
            window.Whider.State &&
            document.querySelector('.screen.active') &&
            window.Whider.State.tasks.length === 3
          )
      );
      ok(abre, 'sin conexión se abre igual, con sus tareas');
      await o.red(true);
    }
  }
  const errores = await n.js(() => window.Whider.Errors.list());
  ok(!errores.length, 'sin errores en todo el recorrido', errores.slice(0, 4));
};
module.exports.queda = queda;
