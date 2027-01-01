// Lo común a las pruebas de lo que estrena la 2.0 (hora, haciendo, recuento y personas-una-lista): la app sin cuenta, con lo
// nuevo a la vista (WHIDER_CONFIG.next) y siempre un viernes a las 10:20, se pasen a la hora que se pasen.
const { chromium, devices } = require('playwright');
const { APP, sleep } = require('./_util');

/** Viernes 15 de enero de 2027, 10:20 en Madrid */
const AHORA = Date.parse('2027-01-15T10:20:00+01:00');
const HOY = '2027-01-15';

/** El reloj de la página: empieza a esa hora y corre a su ritmo. __adelanta(minutos) lo mueve; al recargar, sigue donde iba */
function reloj(inicio) {
  const Real = Date;
  const leido = () => {
    try {
      return Number(sessionStorage.getItem('prueba.salto'));
    } catch {
      return 0;
    }
  };
  let salto = leido() || inicio - Real.now();
  const guarda = () => {
    try {
      sessionStorage.setItem('prueba.salto', String(salto));
    } catch {
      /* about:blank */
    }
  };
  guarda();
  window.Date = class extends Real {
    constructor(...a) {
      if (a.length) super(...a);
      else super(Real.now() + salto);
    }
    static now() {
      return Real.now() + salto;
    }
  };
  window.__adelanta = (min) => {
    salto += min * 60000;
    guarda();
  };
}

/** Apunta cada comprobación; `fin` cierra y sale con error si alguna falla */
function pruebas(nombre) {
  let fallos = 0;
  return {
    ok(c, m, extra) {
      console.log((c ? 'OK   ' : 'FAIL ') + m + (extra !== undefined && !c ? '  → ' + JSON.stringify(extra) : ''));
      if (!c) fallos++;
    },
    /** Las partes de la prueba, cada una en su navegador y todas a la vez */
    async pasa(partes) {
      const b = await chromium.launch();
      for (const r of await Promise.allSettled(partes.map((f) => f(b))))
        if (r.status === 'rejected') {
          fallos++;
          console.log('FAIL (se cortó) ' + String((r.reason && r.reason.stack) || r.reason).slice(0, 700));
        }
      await b.close();
      console.log(fallos ? '\n' + fallos + ' FALLOS' : '\n' + nombre + ' OK');
      process.exit(fallos ? 1 : 0);
    }
  };
}

/**
 * Abre la app. `tareas`: { clave: { text, date, … } } → p.ids.clave. `ajustes`: los que se cambien. `antes`: código que va en la
 * página antes que la app (con `dato`). `next: false`, la 1.0.
 */
async function abrir(b, { movil, ventana, idioma, tareas = {}, ajustes = {}, next = true, antes, dato } = {}) {
  const ctx = await b.newContext({
    ...(movil ? devices['Pixel 7'] : { viewport: { width: 1280, height: 860 } }),
    timezoneId: 'Europe/Madrid',
    locale: idioma || 'es-ES',
    ...ventana
  });
  await ctx.addInitScript(reloj, AHORA);
  await ctx.addInitScript(
    ({ si, lang }) => {
    window.WHIDER_CONFIG = { firebase: null, next: si };
    if (lang) localStorage.setItem('whider.lang', lang);
    if (!localStorage.getItem('whider.meta.v1'))
      localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() }));
  }, { si: next, lang: idioma ? idioma.slice(0, 2) : '' });
  if (antes) await ctx.addInitScript(antes, dato);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && p.errs.push('console: ' + m.text()));
  await p.goto(APP);
  await p.waitForFunction(() => window.Whider && Whider.Editor && document.querySelector('.screen.active .inner'));
  p.ids = await p.evaluate(
    ({ tareas, ajustes }) => {
      Whider.Notify.check = function () {};
      for (const k in ajustes) Whider.State.setSetting(k, ajustes[k]);
      const ids = {};
      for (const k in tareas) ids[k] = Whider.State.addTask(tareas[k]).id;
      Whider.Router.refresh();
      return ids;
    },
    { tareas, ajustes }
  );
  await sleep(300);
  p.tarea = (k) => p.evaluate((id) => JSON.parse(JSON.stringify(Whider.State.find(id))), p.ids[k]);
  p.adelanta = (min) => p.evaluate((n) => window.__adelanta(n), min);
  return p;
}

module.exports = { HOY, pruebas, abrir, sleep };
