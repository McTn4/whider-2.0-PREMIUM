// El Cuaderno no recorta nada sin decirlo: páginas y textos largos, importar y exportar Markdown y lo que viaja en un chat
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

const W = cargar(['js/core/i18n.js', 'js/core/util.js', 'js/core/schema.js', 'js/core/store.js', 'js/core/pages.js']);
const P = W.Pages;
const plano = (x) => JSON.parse(JSON.stringify(x));
const breve = (list) =>
  plano(list.map((b) => b.t + (b.i ? '+' + b.i : '') + ': ' + (b.rows ? b.rows.length + ' filas' : b.x || '')));

test('una página de miles de bloques y los textos, las celdas y los enlaces largos se quedan como están', () => {
  const blocks = Array.from({ length: 4500 }, (x, i) => ({ id: 'b_' + i, t: 'p', x: 'Línea ' + i, at: 1 }));
  assert.equal(P.cleanContent({ blocks }).blocks.length, 4500);
  const largo = 'palabra '.repeat(4000),
    url = 'https://example.com/?q=' + 'a'.repeat(1500);
  assert.equal(P.cleanBlock({ id: 'b_largo', t: 'code', x: largo }).x, largo);
  assert.equal(P.cleanBlock({ id: 'b_web', t: 'bookmark', url }).url, url);
  const celda = 'dato '.repeat(900);
  assert.equal(P.cleanBlock({ id: 'b_tabla', t: 'table', rows: [['A'], [celda]] }).rows[1][0], celda);
});

test('opciones, propiedades y vistas: caben muchas y, cuando ya no caben, se sabe', () => {
  const db = P.create({ kind: 'db', title: 'Clientes' });
  const prop = P.addProp(db.id, 'select', 'Ciudad');
  const ids = Array.from({ length: P.MAX.opts }, (x, i) => P.addOption(db.id, prop, 'Ciudad ' + i));
  assert.equal(new Set(ids).size, P.MAX.opts);
  assert.equal(P.getProp(db.id, prop).opts.length, P.MAX.opts, 'están todas');
  assert.equal(P.addOption(db.id, prop, 'Una más'), null, 'la siguiente no se crea, y se devuelve null');
  while (P.addProp(db.id, 'text', 'Otra')) {
    /* hasta llenarla */
  }
  assert.equal(P.get(db.id).db.props.length, P.MAX.props);
  P.destroy(db.id);
});

test('la ficha de una base de datos no cambia al volver a limpiarla (si no, cada dispositivo la subiría otra vez)', () => {
  const una = P.cleanMeta({ id: 'pg_uno', kind: 'db', title: 'Sin nada más' });
  assert.deepEqual(plano(P.cleanMeta(plano(una))), plano(una));
  const db = P.newDb('Completa');
  assert.deepEqual(plano(P.cleanMeta(plano(P.get(db.id)))), plano(P.get(db.id)));
  P.destroy(db.id);
});

test('Markdown: títulos de cualquier nivel, imágenes de internet y tablas de más filas de las que admite una', () => {
  const bl = P.fromMarkdown(
    '# Uno\n#### Cuatro\n###### Seis\n![Un mapa](https://example.com/mapa.png)\n![Local](fotos/a.png)'
  );
  assert.deepEqual(breve(bl), ['h1: Uno', 'h3: Cuatro', 'h3: Seis', 'img: Un mapa', 'p: ![Local](fotos/a.png)']);
  assert.equal(bl[3].src, 'https://example.com/mapa.png');
  const filas = Array.from({ length: 130 }, (x, i) => '| ' + i + ' | dato |').join('\n');
  const tablas = P.fromMarkdown('| N | Qué |\n|---|---|\n' + filas + '\nFin');
  assert.deepEqual(breve(tablas), ['table: 60 filas', 'table: 60 filas', 'table: 13 filas', 'p: Fin']);
  assert.deepEqual(plano(tablas[2].rows[0]), ['N', 'Qué'], 'cada una, con la cabecera');
  assert.equal(tablas[2].rows[12][0], '129');
  assert.equal(tablas.cut, undefined);
  assert.equal(P.fromMarkdown('|' + ' x |'.repeat(13)).cut, true, 'con más columnas de las que caben, se avisa');
});

test('importar un archivo: el título, los niveles y lo que va dentro de un bloque de código', () => {
  const uno = P.fromFile('\uFEFF# Mi viaje\r\n\r\n## Antes\r\n### Papeles\r\nTexto\r\n', 'viaje.md');
  assert.equal(uno.title, 'Mi viaje');
  assert.deepEqual(breve(uno.blocks), ['h1: Antes', 'h2: Papeles', 'p: Texto']);
  // Con varios «#», cada uno se queda en su nivel
  assert.deepEqual(breve(P.fromFile('# A\n# B\n## C', '').blocks), ['h1: B', 'h2: C']);
  // El «#» de un comentario dentro de un código no es el título de la página
  const guion = P.fromFile('```sh\n# instalar\nnpm ci\n```\n', 'pasos.txt');
  assert.equal(guion.title, 'pasos');
  assert.deepEqual(breve(guion.blocks), ['code: # instalar\nnpm ci']);
  // Un título que no cabe entero también se queda en la página
  const largo = 'Muy largo '.repeat(30).trim();
  const doc = P.fromFile('# ' + largo + '\nTexto', 'x.md');
  assert.equal(doc.title.length, P.MAX.title);
  assert.deepEqual(breve(doc.blocks), ['h1: ' + largo, 'p: Texto']);
});

test('lo que se exporta a Markdown vuelve igual al importarlo; una base de datos sale con sus filas', () => {
  const k = P.block;
  const pg = P.create({
    title: 'Ida y vuelta',
    blocks: [
      k('h1', 'Uno'),
      k('h2', 'Dos'),
      k('h3', 'Tres'),
      k('p', 'Texto'),
      k('ul', 'Punto'),
      k('ul', 'Dentro', { i: 1 }),
      k('todo', 'Hecho', { c: true }),
      k('quote', 'Cita'),
      k('code', 'a = 1', { l: 'js' }),
      k('hr'),
      k('table', '', {
        rows: [
          ['A', 'B'],
          ['1|2', '3']
        ]
      })
    ]
  });
  const vuelta = P.fromFile(P.toMarkdown(pg.id), '');
  assert.equal(vuelta.title, 'Ida y vuelta');
  assert.deepEqual(breve(vuelta.blocks), breve(P.content(pg.id).blocks));
  assert.deepEqual(plano(vuelta.blocks[10].rows), [
    ['A', 'B'],
    ['1|2', '3']
  ]);

  const db = P.newDb('Gastos | casa');
  P.addRow(db.id, { p_estado: 'o_done' }, 'Luz');
  const agua = P.addRow(db.id, {}, 'Agua');
  P.setBlocks(agua.id, [k('p', 'Lectura del contador')]);
  const md = P.toMarkdown(db.id);
  assert.match(md, /^# Gastos \| casa\n\n\| Nombre \| Estado \| Fecha \| Etiquetas \|\n\| ---/);
  assert.match(md, /\| Luz \| Hecho \| {2}\| {2}\|\n\| Agua \|/);
  assert.match(md, /# Agua\n\nLectura del contador/, 'una fila con texto dentro, con su texto');
  assert.equal((md.match(/^# /gm) || []).length, 2, 'las demás ya están en la tabla');
  [pg, db].forEach((m) => P.destroy(m.id));
});

test('una página para un chat: sin lo que solo existe en la cuenta de quien la envía, y diciendo cuánto se queda', () => {
  const k = P.block;
  const tarea = W.State.addTask({ text: 'Comprar <pan>' });
  const madre = P.create({ title: 'Viaje' });
  P.create({ title: 'Suelta', parent: madre.id });
  P.setBlocks(madre.id, [
    k('h2', 'Antes'),
    k('task', '', { ref: tarea.id, i: 1 }),
    k('img', 'La plaza', { f: 'archivo_1', n: 'plaza.jpg', m: 'image/jpeg', s: 10 }),
    k('file', '', { f: 'archivo_2', n: 'billetes.pdf', m: 'application/pdf', s: 10 }),
    k('img', '', {}),
    k('code', '## no es un título')
  ]);
  const va = P.forShare(madre.id);
  assert.equal(va.left, 3, 'la foto, el archivo y la subpágina');
  assert.doesNotMatch(va.b, /archivo_|"id"|"at"|"ref"/, 'nada que apunte a su cuenta');
  const llega = P.fromShare(va);
  assert.deepEqual(breve(llega), [
    'h2: Antes',
    'todo+1: Comprar &lt;pan&gt;',
    'p: [Foto: La plaza]',
    'p: [Archivo: billetes.pdf]',
    'code: ## no es un título'
  ]);
  assert.equal(new Set(llega.map((b) => b.id)).size, llega.length, 'cada bloque, con su identificador nuevo');
  // Para las versiones anteriores: cada título, en su nivel; y el código, como está
  assert.match(va.md, /^## Antes\n/);
  assert.match(va.md, /```\n## no es un título\n```/);
  P.destroy(madre.id);

  // Una base de datos llega como tabla; de las filas con texto dentro se avisa
  const db = P.newDb('Gastos');
  P.addRow(db.id, {}, 'Hotel');
  P.setBlocks(P.addRow(db.id, {}, 'Tren').id, [k('p', 'Billete en el correo')]);
  const tabla = P.forShare(db.id);
  assert.equal(tabla.left, 1);
  assert.deepEqual(
    plano(P.fromShare(tabla)[0].rows).map((r) => r[0]),
    ['Nombre', 'Hotel', 'Tren']
  );
  P.destroy(db.id);
});

test('lo que llega de otra persona se limpia: ni archivos, ni páginas, ni tareas de otra cuenta, ni direcciones raras', () => {
  const raro = [
    { t: 'p', x: 'Bien' },
    { t: 'page', ref: 'pg_ajena' },
    { t: 'db', ref: 'pg_ajena' },
    { t: 'task', ref: 't_ajena' },
    { t: 'file', f: 'archivo_ajeno', n: 'x' },
    { t: 'img', f: 'archivo_ajeno', src: 'https://example.com/a.png' },
    { t: 'img', src: 'javascript:alert(1)' },
    { t: 'bookmark', url: 'javascript:alert(1)' },
    { t: 'no-existe', x: 'Fuera' },
    null,
    7
  ];
  const bl = P.fromShare({ b: JSON.stringify(raro) });
  assert.deepEqual(
    plano(bl.map((b) => [b.t, b.f, b.src, b.url])),
    [
      ['p', null, null, null],
      ['img', null, 'https://example.com/a.png', null],
      ['bookmark', null, null, '']
    ]
      .map((x) => x.map((v) => (v === null ? undefined : v)))
      .map((x) => plano(x))
  );
  assert.equal(P.fromShare({ b: '{mal' }).length, 0);
  assert.equal(P.fromShare({}).length, 0);
  // De una versión anterior: solo el Markdown, con el título repetido
  assert.deepEqual(breve(P.fromShare({ md: '# De antes\n\n## Grande\n#### Pequeño\n' })), [
    'h1: Grande',
    'h3: Pequeño'
  ]);
});
