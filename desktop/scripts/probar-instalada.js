/**
 * Abre la app YA INSTALADA, la misma que descarga la gente, y comprueba que funciona:
 *
 *   node scripts/probar-instalada.js <ejecutable>
 *
 * Con los datos vacíos sale la presentación. Después recorre las secciones, guarda una tarea, cierra la ventana y
 * vuelve a abrir: la tarea tiene que seguir ahí. Y también la que se escribe justo antes de cortar la app a la fuerza.
 * Lo usa .github/workflows/desktop.yml en Windows, Mac y Linux: una versión que no se abra no llega a publicarse.
 */
'use strict';
const fs = require('fs');
const VERSION = require('../package.json').version;
const { preparar, sleep } = require('./instalada.js');

const EXE = process.argv[2];
const TAREA = 'Comprobar la app instalada', ULTIMA = 'Escrita justo antes del corte';
const SECCIONES = ['home', 'tasks', 'calendar', 'notes', 'chats', 'friends'];
const { ok, fin, abrir } = preparar(EXE, 'WHIDER instalada');

(async () => {
  if (!EXE || !fs.existsSync(EXE)) throw new Error('no está instalada en ' + EXE);
  setTimeout(() => { ok(false, 'ha tardado más de 6 minutos'); fin(); }, 360000).unref();

  let a = await abrir();
  const primera = a.ms;
  ok(await a.evalua(() => window.Whider.VERSION) === VERSION, 'es la versión ' + VERSION, await a.evalua(() => window.Whider.VERSION));
  const ajustes = await a.evalua(() => window.WhiderDesktop.getSettings());
  ok(ajustes && ajustes.version === VERSION, 'la ventana y la app de ordenador se entienden', ajustes);
  ok(await a.cumple(() => window.Whider.Onboarding.isOpen()), 'la primera vez sale la presentación');

  await a.sinPresentacion();
  const vacias = [];
  for (const id of SECCIONES) {
    await a.evalua((x) => window.Whider.Router.go(x), id);
    const llena = await a.cumple((x) => { const s = document.querySelector('.screen.active'); return s.id === 'screen-' + x && s.innerText.trim().length > 10; }, id);
    if (!llena) vacias.push(id);
    await sleep(400);
  }
  ok(!vacias.length, 'se abren todas las secciones', vacias);
  await a.evalua((texto) => { const W = window.Whider; W.State.addTask({ text: texto, date: W.U.today() }); W.Router.go('home'); }, TAREA);
  const seVe = (texto) => document.querySelector('.screen.active').innerText.indexOf(texto) >= 0;
  ok(await a.cumple(seVe, TAREA), 'una tarea nueva sale en Inicio');
  const errores = a.errores.concat(await a.evalua(() => window.Whider.Errors.list().map((e) => e.m || e.message || String(e))));
  ok(await a.cerrar(), 'se cierra al cerrar la ventana');

  a = await abrir();
  ok(await a.cumple(seVe, TAREA), 'al volver a abrir, la tarea sigue ahí');
  await sleep(2000);
  ok(!(await a.evalua(() => window.Whider.Onboarding.isOpen())), 'y ya no sale la presentación');
  errores.push(...a.errores);
  const segunda = a.ms;

  // Pasados unos segundos del primer guardado, Chromium escribe en el disco con mucho retraso: la app lo pide ya
  await a.evalua((texto) => { window.Whider.State.addTask({ text: texto, date: window.Whider.U.today() }); }, ULTIMA);
  await sleep(1500);
  ok(await a.cortar(), 'se corta a la fuerza');
  a = await abrir();
  ok(await a.cumple(seVe, ULTIMA) && await a.evalua(seVe, TAREA), 'tras el corte, lo último que se escribió está');
  errores.push(...a.errores);
  ok(!errores.length, 'sin errores', errores);
  await a.cerrar();
  fin('Versión ' + VERSION + ': se abre en ' + (primera / 1000).toFixed(1) + ' s (' + (segunda / 1000).toFixed(1) + ' s la segunda vez), funcionan todas las secciones, la tarea guardada sigue al volver a abrir y también la escrita justo antes de cortar la app a la fuerza');
})().catch((e) => { ok(false, e.message); fin(); });
