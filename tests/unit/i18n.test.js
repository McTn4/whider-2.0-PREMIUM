// @ts-check
// Idiomas (js/core/i18n.js): en español todo sigue igual; en inglés, catálogo, plurales, fechas y lo que falta
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

const ES = ['js/core/i18n.js', 'js/core/util.js'];
const EN = ['js/core/i18n.js', 'js/i18n/en.js', 'js/core/util.js'];
const ingles = (extra) =>
  cargar(EN.concat(extra || []), { almacen: { 'whider.lang': 'en' }, ahora: '2026-11-16T09:40:00' });

test('en español, W.t devuelve el mismo texto (con sus {variables} rellenas) y no apunta nada', () => {
  const W = cargar(ES);
  assert.equal(W.I18n.lang, 'es');
  assert.equal(W.t('Hoy'), 'Hoy');
  assert.equal(W.t('Tienes {n} tareas', { n: 3 }), 'Tienes 3 tareas');
  assert.equal(W.t('Llaves {sin} rellenar'), 'Llaves {sin} rellenar');
  assert.equal(W.tn(1, 'una tarea', '{n} tareas'), 'una tarea');
  assert.equal(W.tn(4, 'una tarea', '{n} tareas'), '4 tareas');
  assert.equal(W.U.plural(1, 'tarea', 'tareas'), '1 tarea');
  assert.equal(W.U.plural(0, 'tarea', 'tareas'), '0 tareas');
  assert.deepEqual([...W.I18n.missing()], []);
});

test('la primera vez, el idioma del dispositivo; después, el que haya (elegido o no)', () => {
  const abrir = (/** @type {string} */ language, /** @type {Record<string, string>} */ guardado = {}) => {
    const W = cargar(ES, { almacen: guardado, ventana: { navigator: { userAgent: '', platform: '', language } } });
    return W.I18n.lang + ' ' + W.__win.localStorage.getItem('whider.lang');
  };
  assert.equal(abrir('en-US'), 'en en');
  assert.equal(abrir('en'), 'en en');
  for (const l of ['es-ES', 'es-419', 'fr-FR', 'ca', 'enq', '']) assert.equal(abrir(l), 'es es', l);
  assert.equal(abrir('en-US', { 'whider.meta.v1': '{}' }), 'es es', 'quien ya la usaba sin elegirlo sigue en español');
  assert.equal(abrir('en-US', { 'whider.lang': 'es' }), 'es es', 'manda lo elegido');
  assert.equal(abrir('es-ES', { 'whider.lang': 'en' }), 'en en');
  assert.equal(abrir('en-GB', { 'whider.lang': 'xx' }), 'en en', 'un valor que no vale es como no tener ninguno');
});

test('el tamaño de los archivos, con los decimales de cada idioma', () => {
  const F = ['js/core/schema.js', 'js/core/store.js', 'js/core/pages.js', 'js/core/files.js'];
  const tam = (/** @type {any} */ W) => [900, 2048, 1572864, 26214400].map((n) => W.Files.fmtSize(n));
  assert.deepEqual([...tam(cargar(ES.concat(F)))], ['900 B', '2 KB', '1,5 MB', '25 MB']);
  assert.deepEqual([...tam(ingles(F))], ['900 B', '2 KB', '1.5 MB', '25 MB']);
});

test('los menús que citan la portada, la privacidad y el README existen en la app, con su nombre en cada idioma', () => {
  const leer = (/** @type {string} */ f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
  const es = [...leer('js/screens/settings.js').matchAll(/(?:title|header|text): W\.t\('([^'\\]+)'\)/g)].map(
    (m) => m[1]
  );
  const W = ingles();
  const en = es.map((n) => W.t(n));
  const paginas = /** @type {[string, string, string[]][]} */ ([
    ['sitio/index.html', 'Ajustes', es],
    ['privacidad/index.html', 'Ajustes', es],
    ['README.md', 'Ajustes', es],
    ['sitio/en/index.html', 'Settings', en],
    ['privacy/index.html', 'Settings', en]
  ]);
  for (const [f, raiz, nombres] of paginas) {
    const texto = leer(f)
      .replace(/<!--[\s\S]*?-->|<[^>]*>/g, '')
      .replace(/&amp;/g, '&');
    if (raiz === 'Settings') {
      assert.doesNotMatch(texto, /Ajustes/, f + ': en inglés, los nombres de la app en inglés');
      // Y los botones: nada entre comillas o en negrita puede ser un texto de la app en español
      for (const [, negrita, comillas] of leer(f).matchAll(/<b>([^<]+)<\/b>|“([^”]+)”/g)) {
        const t = (negrita || comillas).replace(/[.:]$/, '');
        assert.equal(W.t(t), t, f + ': en inglés, ese texto es otro');
      }
    }
    // «System Settings →» es del Mac, no de WHIDER
    const citas = [...texto.matchAll(new RegExp(`(?<!System )${raiz}((?: → [^→.,;:()»”*\\n]+)+)`, 'g'))];
    assert.ok(citas.length, f);
    for (const [cita, menus] of citas) {
      for (const m of menus
        .split('→')
        .slice(1)
        .map((x) => x.trim())) {
        // Lo que sigue a la cita («Ajustes → Ayuda tienes…») no es parte del nombre
        assert.ok(
          m === 'Claude' || nombres.some((n) => m === n || m.startsWith(n + ' ')),
          `${f}: «${cita}»: no hay «${m}»`
        );
      }
    }
  }
});

test('en español, las fechas no cambian', () => {
  const W = cargar(ES, { ahora: '2026-11-16T09:40:00' });
  assert.equal(W.U.fmtLong('2026-03-02'), 'Lunes, 2 de marzo');
  assert.equal(W.U.fmtShort('2026-03-02'), 'lun 2 mar');
  assert.equal(W.U.fmtMonth(2026, 2), 'Marzo 2026');
  assert.equal(W.U.fmtDay('2026-11-17'), 'Mañana');
  assert.equal(W.U.fmtRel(-3 * 86400000), 'hace 3 días');
  assert.equal(W.U.fmtRel(90 * 60000), 'en 1 h 30 min');
});

test('en inglés: catálogo, variables, plurales y lo que falta', () => {
  const W = ingles();
  assert.equal(W.I18n.lang, 'en');
  assert.equal(W.I18n.locale, 'en-US');
  W.I18n.add('en', {
    'Tienes {n} tareas': 'You have {n} tasks',
    'una tarea': 'one task',
    '{n} tareas': '{n} tasks',
    tarea: 'task',
    tareas: 'tasks'
  });
  assert.equal(W.t('Hoy'), 'Today');
  assert.equal(W.t('Tienes {n} tareas', { n: 3 }), 'You have 3 tasks');
  assert.equal(W.tn(1, 'una tarea', '{n} tareas'), 'one task');
  assert.equal(W.tn(2, 'una tarea', '{n} tareas'), '2 tasks');
  assert.equal(W.U.plural(1, 'tarea', 'tareas'), '1 task');
  assert.equal(W.U.plural(0, 'tarea', 'tareas'), '0 tasks');
  // Lo que no está en el catálogo se queda en español y se apunta
  assert.equal(W.t('Texto sin traducir'), 'Texto sin traducir');
  assert.deepEqual([...W.I18n.missing()], ['Texto sin traducir']);
});

test('en inglés, fechas y horas con su formato', () => {
  const W = ingles();
  assert.equal(W.U.fmtLong('2026-03-02'), 'Monday, March 2');
  assert.equal(W.U.fmtShort('2026-03-02'), 'Mon, Mar 2');
  assert.equal(W.U.fmtMonth(2026, 2), 'March 2026');
  assert.equal(W.U.fmtDay('2026-11-16'), 'Today');
  assert.equal(W.U.fmtDay('2026-11-17'), 'Tomorrow');
  assert.equal(W.U.fmtDay('2026-11-15'), 'Yesterday');
  assert.equal(W.U.fmtDay('2026-11-19'), 'Thursday');
  assert.equal(W.U.fmtDay(''), 'No date');
  assert.equal(W.U.fmtRel(-3 * 86400000), '3 days ago');
  assert.equal(W.U.fmtRel(-1 * 86400000), '1 day ago');
  assert.equal(W.U.fmtRel(90 * 60000), 'in 1 h 30 min');
  assert.equal(W.U.fmtRel(-10000), 'just now');
  assert.deepEqual([...W.U.WEEKDAYS_LETTER], ['S', 'M', 'T', 'W', 'T', 'F', 'S']);
  assert.equal(W.U.MONTHS[0], 'January');
});

test('el idioma se puede elegir con ?lang= y solo admite los que hay', () => {
  const W = cargar(['js/core/i18n.js'], { almacen: { 'whider.lang': 'fr' } });
  assert.equal(W.I18n.lang, 'es', 'un idioma que no existe se queda en español');
  W.I18n.set('en', false);
  assert.equal(W.__win.localStorage.getItem('whider.lang'), 'en');
});

test('los textos que pone Android van con el idioma de la app, también en el paquete de Google Play', () => {
  const leer = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'android', 'app', f), 'utf8');
  const nombres = (carpeta) =>
    [...leer(`src/main/res/${carpeta}/strings.xml`).matchAll(/<string name="(\w+)"(?! translatable="false")/g)].map(
      (m) => m[1]
    );
  assert.deepEqual(nombres('values-en').sort(), nombres('values').sort());
  // Repartido por idiomas, Google Play solo instala los del teléfono, y el de WHIDER se elige en la app
  assert.match(leer('build.gradle'), /bundle \{\s*language \{\s*enableSplit = false\s*\}/);
});
