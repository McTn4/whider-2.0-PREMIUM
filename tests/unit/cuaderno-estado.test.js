// 1.0.2 · El estado de la sincronización del Cuaderno (PageSync.status), que se ve en cada página
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

const W = cargar([
  'js/core/i18n.js',
  'js/core/util.js',
  'js/core/schema.js',
  'js/core/store.js',
  'js/core/pages.js',
  'js/core/pagesync.js'
]);

test('status: sin cuenta no se sincroniza; dice cuántas páginas tienen cambios por subir', () => {
  const P = W.Pages;
  const S = W.PageSync;
  let st = S.status();
  assert.equal(st.on, false, 'sin cuenta, apagado');
  assert.equal(st.live, false);
  assert.equal(st.pending, 0);
  P.create({ title: 'Una' });
  P.create({ title: 'Otra' });
  st = S.status();
  assert.equal(st.pending, 2, 'dos páginas nuevas por subir');
  assert.equal(JSON.stringify(st.bad), '[]');
  // repair() sin sincronización encendida no hace nada (ni falla)
  return S.repair().then(() => assert.equal(S.status().pending, 2));
});
