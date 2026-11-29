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
