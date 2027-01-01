// @ts-check
// Las escuchas de la nube (js/core/live.js) con un Firestore de mentira: qué se entrega a cada módulo y cuándo.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

/** Un documento y una respuesta como las de Firestore (docChanges: lo que cambia respecto a la respuesta anterior) */
const doc = (id) => ({ id, data: () => ({ texto: id }) });
const respuesta = (docs, cambios, memoria) => ({
  docs,
  metadata: { fromCache: !!memoria },
  docChanges: () => cambios.map(([type, d]) => ({ type, doc: d }))
});

/** Una escucha puesta y la función con la que «responde» la nube */
function escucha() {
  const W = cargar(['js/core/live.js'], {});
  const nube = { da: null, falla: null };
  W.Auth = {
    liveDb: () => ({}),
    sdk: () => ({
      onSnapshot: (_q, _o, da, falla) => {
        nube.da = da;
        nube.falla = falla;
        return () => {};
      }
    })
  };
  const llega = [];
  W.Live.watch(
    'msgs',
    () => ({}),
    (_snap, docs) => llega.push(Array.from(docs, (d) => d.id))
  );
  return { W, nube, llega };
}

test('de la nube llega lo nuevo y lo que cambia; lo que sale de la consulta, no', () => {
  const { nube, llega } = escucha();
  const [a, b, c] = ['a', 'b', 'c'].map(doc);
  nube.da(
    respuesta(
      [a, b],
      [
        ['added', a],
        ['added', b]
      ]
    )
  );
  nube.da(
    respuesta(
      [b, c],
      [
        ['removed', a],
        ['modified', b],
        ['added', c]
      ]
    )
  );
  assert.deepEqual(llega, [
    ['a', 'b'],
    ['b', 'c']
  ]);
});

test('lo que Firestore da primero «de la memoria» se entrega al confirmarlo la nube, aunque ya no lo cuente como cambio', () => {
  const { W, nube, llega } = escucha();
  const [a, b, c] = ['a', 'b', 'c'].map(doc);
  nube.da(
    respuesta(
      [a, b],
      [
        ['added', a],
        ['added', b]
      ],
      true
    )
  );
  assert.deepEqual(llega, [], 'de la memoria no se entrega nada: podría no ser lo que hay en la nube');
  assert.equal(W.Live.state().msgs.live, false);
  nube.da(respuesta([a, b], []));
  assert.deepEqual(llega, [['a', 'b']]);
  assert.equal(W.Live.state().msgs.live, true);
  // A partir de ahí, otra vez solo lo que cambia
  nube.da(respuesta([a, b, c], [['added', c]]));
  assert.deepEqual(llega, [['a', 'b'], ['c']]);
});

test('sin conexión y de vuelta sin nada nuevo no se vuelve a entregar todo', () => {
  const { nube, llega } = escucha();
  const a = doc('a');
  nube.da(respuesta([a], [['added', a]]));
  nube.da(respuesta([a], [], true));
  nube.da(respuesta([a], []));
  assert.deepEqual(llega, [['a'], []]);
});

test('una escucha de un solo documento no tiene lista de cambios', () => {
  const { nube, llega } = escucha();
  nube.da({ exists: () => true, metadata: { fromCache: false }, data: () => ({}) });
  assert.deepEqual(llega, [[]]);
});
