// @ts-check
// En el iPhone, un botón tiene que responder por mucho que el dedo tarde en levantarse. Lo que hace Safari, medido en el simulador de
// Apple (tests/mac/iphone/Instalar.swift, test0Enlace): a los 160 ms de poner el dedo en un enlace le quita el toque a la página, y a
// los 400 o 500 enseña su vista previa (o el menú de una foto). Sin ella, si el texto se puede elegir, a partir de 500 ms no hay clic,
// y la vez siguiente tampoco desde los 200; y un enlace, a partir de 650, se arrastra
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const RAIZ = path.join(__dirname, '../..');
const leer = (/** @type {string} */ f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
/** Lo que pone una regla de un texto con estilos (la primera con ese selector) */
const regla = (/** @type {string} */ css, /** @type {string} */ cual) =>
  (new RegExp('(?:^|\\n)\\s*' + cual + ' \\{([^}]*)\\}').exec(css) || [])[1] || '';
/** Las páginas de la web: las carpetas que tienen la suya, y la portada en inglés */
const paginas = fs
  .readdirSync(RAIZ, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !['dist', 'node_modules'].includes(d.name))
  .map((d) => d.name + '/index.html')
  .concat('sitio/en/index.html')
  .filter((f) => fs.existsSync(path.join(RAIZ, f)));

test('en el iPhone, los botones de la web no enseñan una vista previa, ni dejan elegir su texto ni se arrastran', () => {
  const con = [];
  for (const pagina of paginas) {
    const html = leer(pagina);
    if (!/class="(?:[^"]* )?btn[ "]/.test(html)) continue;
    con.push(pagina);
    const estilos = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
    if (/portada\.css/.test(html)) estilos.push(leer('sitio/portada.css'));
    const btn = regla(estilos.join('\n'), '(?:a)?\\.btn');
    for (const que of ['-webkit-touch-callout', '-webkit-user-select', ' user-select', '-webkit-user-drag'].map(
      (x) => x + ': none;'
    ))
      assert.ok(btn.includes(que), `${pagina}: falta «${que.trim()}» en .btn`);
  }
  for (const f of ['sitio/index.html', 'sitio/en/index.html', 'i/index.html', 'cuenta/index.html'])
    assert.ok(con.includes(f), 'se ha mirado ' + f + ': ' + con.join(', '));
  // Las preguntas de la ayuda, que también se tocan: solo las hay en la portada
  assert.match(regla(leer('sitio/portada.css'), 'summary'), /-webkit-user-select: none; user-select: none;/);
  for (const pagina of paginas.filter((f) => /<summary/.test(leer(f))))
    assert.match(leer(pagina), /portada\.css/, pagina);
});

test('en el iPhone, la foto que hace de botón en la app no enseña el menú de Safari, y el texto no se elige', () => {
  const css = leer('css/layout.css');
  assert.match(regla(css, 'button'), /-webkit-touch-callout: none;/);
  assert.match(regla(css, 'body'), /-webkit-user-select: none; user-select: none;/);
});
