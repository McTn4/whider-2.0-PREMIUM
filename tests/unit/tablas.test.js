// 1.0.1 · El bloque de tabla: sus filas se limpian igual vengan como listas (aquí) o como { c: [...] } (en la nube)
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

const W = cargar(['js/core/i18n.js', 'js/core/util.js', 'js/core/schema.js', 'js/core/store.js', 'js/core/pages.js']);

test('cleanBlock: las filas de una tabla, en los dos formatos', () => {
  const P = W.Pages;
  const local = P.cleanBlock({
    id: 'b_tabla1',
    t: 'table',
    rows: [
      ['Día', 'Plan'],
      ['1', 'Alfama']
    ],
    at: 5
  });
  const nube = P.cleanBlock({
    id: 'b_tabla1',
    t: 'table',
    rows: [{ c: ['Día', 'Plan'] }, { c: ['1', 'Alfama'] }],
    at: 5
  });
  assert.deepEqual(JSON.parse(JSON.stringify(local.rows)), [
    ['Día', 'Plan'],
    ['1', 'Alfama']
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(nube)), JSON.parse(JSON.stringify(local)));
  // Lo que no es ni una cosa ni otra, filas vacías (como antes)
  const raro = P.cleanBlock({ id: 'b_tabla2', t: 'table', rows: [5, null], at: 1 });
  assert.deepEqual(JSON.parse(JSON.stringify(raro.rows)), [[], []]);
});

/* ---------- 1.0.2 · Cuentas en las tablas (js/ui/tablecalc.js) ---------- */
const C = cargar(['js/ui/tablecalc.js']).TableCalc;
const plano = (x) => JSON.parse(JSON.stringify(x));
const ver = (rows, lang) =>
  plano(
    C.compute(rows, lang || 'es').map((r) =>
      r.map((v) => (v.e ? '#' + v.e : typeof v.n === 'number' ? C.formatNumber(v.n, v.f, lang || 'es') : v.s))
    )
  );

test('números escritos a mano, en español y en inglés', () => {
  const n = (s, l) => {
    const x = C.parseNumber(s, l || 'es');
    return x && x.n;
  };
  assert.equal(n('1.234,56 €'), 1234.56);
  assert.equal(n('-20'), -20);
  assert.equal(n('(30)'), -30, 'entre paréntesis, negativo (como en contabilidad)');
  assert.equal(n('15 %'), 0.15);
  assert.equal(n('$1,200.50'), 1200.5);
  assert.equal(n('1.234'), 1234, 'en español, «1.234» son mil doscientos');
  assert.equal(n('1.234', 'en'), 1.234, 'en inglés, uno coma dos');
  assert.equal(n('1,5'), 1.5);
  assert.equal(n('1,234', 'en'), 1234);
  assert.equal(n('0.250'), 0.25, 'con un cero delante no son miles');
  assert.equal(n('1 234,5'), 1234.5);
  assert.equal(n('-$5'), -5);
  assert.equal(n('12 EUR'), 12);
  for (const s of ['abc', '12abc', '', '1,', '12/05/2024', '=A1']) assert.equal(C.parseNumber(s, 'es'), null, s);
  const f = C.parseNumber('1.234,56 €', 'es');
  assert.deepEqual(plano(f), { n: 1234.56, cur: '€', pre: false, dec: 2, pct: false });
  // Dentro de una celda con formato (HTML)
  assert.equal(n('<b>45,30</b>&nbsp;€'), 45.3);
});

test('números en el idioma de la app, con la moneda y los decimales de los que salen', () => {
  assert.equal(C.formatNumber(1234.5, { cur: '€', dec: 2 }, 'es'), '1.234,50 €');
  assert.equal(
    C.formatNumber(1500, { cur: '€', dec: 2 }, 'es'),
    '1.500,00 €',
    'con separador de miles también en «1.500»'
  );
  assert.equal(C.formatNumber(1234.5, { cur: '$', pre: true, dec: 2 }, 'en'), '$1,234.50');
  assert.equal(C.formatNumber(-650, { cur: '€', dec: 0 }, 'es'), '-650 €');
  assert.equal(C.formatNumber(-0.001, { dec: 2 }, 'es'), '0,00', 'sin «-0,00»');
  assert.equal(C.formatNumber(0.15, { pct: true }, 'es'), '15 %');
  assert.equal(C.formatNumber(10 / 3, null, 'es'), '3,33');
});

test('fórmulas: + − × ÷, %, paréntesis, celdas, rangos y funciones', () => {
  const g = ver([
    [
      '10',
      '=A1*21%',
      '=A1*(1+21%)',
      '=2^10',
      '=-A1',
      '=A1×3',
      '=A1÷4',
      '=ABS(-3)',
      '=CONTAR(A1:C1)',
      '=SUM(A1;B1)',
      '=REDONDEAR(10/3; 2)',
      '=max(a1;7)'
    ]
  ]);
  // Al dividir, dos decimales
  assert.deepEqual(g[0], ['10', '2,1', '12,1', '1.024', '-10', '30', '2,50', '3', '3', '12,1', '3,33', '10']);
});

test('una tabla de cuentas: el saldo de cada fila y los totales', () => {
  const rows = [
    ['Concepto', 'Ingresos', 'Gastos', 'Saldo'],
    ['Sueldo', '1.500,00 €', '', '=B2-C2'],
    ['Alquiler', '', '650 €', '=B3-C3'],
    ['Luz', '', '45,30', '=D3+B4-C4']
  ];
  const g = ver(rows);
  assert.deepEqual(
    g.map((r) => r[3]),
    ['Saldo', '1.500,00 €', '-650 €', '-695,30 €'],
    'el saldo va en euros como su columna (aunque «45,30» no lo lleve)'
  );
  const t = C.totals(rows, { head: true, lang: 'es' });
  assert.deepEqual(plano(t.map((x) => (x.kind === 'value' ? C.formatNumber(x.n, x.f, 'es') : x.kind))), [
    'label',
    '1.500,00 €',
    '695,30 €',
    '154,70 €'
  ]);
  // Otra cuenta en una columna; «nada»; contar celdas con algo
  const t2 = C.totals(rows, { head: true, lang: 'es', fns: ['count', 'max', 'avg', 'none'] });
  assert.deepEqual(
    plano(t2.map((x) => (x.kind === 'value' ? (x.fn === 'count' ? x.n : C.formatNumber(x.n, x.f, 'es')) : x.kind))),
    [3, '1.500,00 €', '347,65 €', 'empty']
  );
});

test('errores: celda que no existe, texto, división entre cero, ciclo, función desconocida y fórmula a medias', () => {
  const g = ver([['Texto', '=A1+1', '=Z9', '=C1', '=1/0', '=F1', '=E1', '=HOLA(1)', '=2-', '=J1+1', '=I1']]);
  // Un error se arrastra a las fórmulas que usan esa celda
  assert.deepEqual(g[0], [
    'Texto',
    '#value',
    '#ref',
    '#ref',
    '#div0',
    '#cycle',
    '#div0',
    '#name',
    '#syntax',
    '#cycle',
    '#syntax'
  ]);
  // En una suma, el texto no cuenta (el encabezado, por ejemplo)
  assert.deepEqual(
    ver([
      ['Euros', '=SUMA(A1:A3)'],
      ['10', ''],
      ['5,5', '']
    ])[0],
    ['Euros', '15,5']
  );
});

test('al insertar, borrar, mover u ordenar filas y columnas, las fórmulas siguen apuntando a sus celdas', () => {
  // Insertar una fila en la posición 2 (la fila 3)
  assert.equal(
    C.rewrite('B2-C3+SUMA(B2:B4)', (r) => (r >= 2 ? r + 1 : r)),
    'B2-C4+SUMA(B2:B5)'
  );
  // Borrar la fila 4: la celda borrada da #REF!; el rango se encoge
  assert.equal(
    C.rewrite('B4+SUMA(B2:B4)+SUMA(B4:B4)', (r) => (r === 3 ? -1 : r > 3 ? r - 1 : r)),
    '#REF!+SUMA(B2:B3)+SUMA(#REF!)'
  );
  // Borrar la columna B
  assert.equal(
    C.rewrite('A1+B1+C1+SUMA(A1:C1)', null, (c) => (c === 1 ? -1 : c > 1 ? c - 1 : c)),
    'A1+#REF!+B1+SUMA(A1:B1)'
  );
  // Mover filas (al ordenar) con los rangos tal cual
  assert.equal(
    C.rewrite('B2-C2+SUMA(B2:B5)', (r) => ({ 1: 3, 3: 1 })[r] ?? r, null, true),
    'B4-C4+SUMA(B2:B5)'
  );
  // En minúsculas y con $ también; los nombres de las funciones no se tocan
  assert.equal(
    C.rewrite('suma(b2:b3)+$A$2', (r) => r + 1),
    'suma(B3:B4)+$A$3'
  );
  // Toda la tabla (las celdas van como HTML)
  assert.deepEqual(plano(C.rewriteAll([['=B2&lt;3', 'x', '=A1']], (r) => r + 1, null)), [['=B3&lt;3', 'x', '=A2']]);
});

test('la tabla guarda su fila de totales y la cuenta de cada columna; la base de datos, la de cada vista', () => {
  const P = W.Pages;
  const b = P.cleanBlock({ id: 'b_tabla3', t: 'table', rows: [['A', 'B']], tot: 1, fn: ['', 'avg', 'raro', 7], at: 1 });
  assert.equal(b.tot, true);
  assert.deepEqual(plano(b.fn), ['', 'avg', '', '']);
  const sin = P.cleanBlock({ id: 'b_tabla4', t: 'table', rows: [['A']], fn: ['', 'x'], at: 1 });
  assert.equal(sin.tot, undefined, 'sin totales no se guarda nada');
  assert.equal(sin.fn, undefined, 'ni una lista de cuentas vacía');
  const db = P.cleanMeta({
    id: 'pg_db1',
    kind: 'db',
    db: {
      props: [{ id: 'p_imp', name: 'Importe', type: 'number' }],
      views: [{ id: 'v_t', type: 'table', calc: { p_imp: 'max', p_otro: 'sum', 'mal id': 'avg', p_x: 'hola' } }]
    }
  });
  assert.deepEqual(
    plano(db.db.views[0].calc),
    { p_imp: 'max' },
    'la suma (lo de siempre) no se guarda; lo que no es una cuenta, tampoco'
  );
});

test('pegar una tabla en Markdown («| a | b |») crea un bloque de tabla', () => {
  const P = W.Pages;
  const md =
    'Antes\n\n| Producto | Precio |\n|---|:---:|\n| Pan | 1,20 |\n| Leche \\| entera | 0,95 | sobra |\n\nDespués';
  const bl = P.fromMarkdown(md);
  assert.deepEqual(plano(bl.map((b) => b.t)), ['p', 'table', 'p']);
  assert.deepEqual(plano(bl[1].rows), [
    ['Producto', 'Precio', ''],
    ['Pan', '1,20', ''],
    ['Leche | entera', '0,95', 'sobra']
  ]);
  assert.equal(bl[1].head, true);
});

test('pegar celdas de una hoja de cálculo (con tabuladores) crea una tabla; una sola columna, no', () => {
  const P = W.Pages;
  const t = P.tableFromText('Producto\tPrecio\nPan\t1,20\nLeche\t0,95\n');
  assert.deepEqual(plano(t.rows), [
    ['Producto', 'Precio'],
    ['Pan', '1,20'],
    ['Leche', '0,95']
  ]);
  assert.equal(t.head, true);
  assert.equal(P.tableFromText('uno\ndos'), null, 'sin tabuladores no es una tabla');
  const grande = P.tableFromText(Array.from({ length: 70 }, (x, i) => 'f' + i + '\t' + i).join('\n'));
  assert.equal(grande.rows.length, 60, 'como mucho 60 filas');
  assert.equal(grande.cut, true, 'y avisa de que no cabía entera');
  assert.equal(
    P.tableFromText('<b>a</b>\tb').rows[0][0],
    '&lt;b&gt;a&lt;/b&gt;',
    'el texto pegado no se interpreta como HTML'
  );
});
