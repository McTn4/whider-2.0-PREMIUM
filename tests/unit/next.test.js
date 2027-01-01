// Lo que estrena la 2.0: apagado hasta que salga, y visible antes solo donde se pide (js/core/next.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar, almacen } = require('./_cargar');

/** Abre …/app<busca> con un número de versión público, la configuración y el almacén que se den */
function abre({ busca = '', publica = '1.0', config = {}, localStorage = almacen() } = {}) {
  const visto = { url: null, recargas: 0, atributo: null };
  const W = cargar(['js/core/next.js'], {
    localStorage,
    ventana: {
      WHIDER_CONFIG: config,
      Whider: { PUBLIC_VERSION: publica },
      location: { search: busca, pathname: '/app', hash: '#tareas', reload: () => visto.recargas++ },
      history: { state: null, replaceState: (_e, _t, url) => (visto.url = url) },
      document: { documentElement: { setAttribute: (_n, v) => (visto.atributo = v) } }
    }
  });
  return { W, N: W.Next, visto, localStorage };
}

test('en la 1.0 está apagado; con la 2.0 (también de prueba) y las siguientes, siempre a la vista', () => {
  for (const v of ['1.0', '1.0 beta 7', '', undefined]) assert.equal(abre({ publica: v }).N.on(), false, String(v));
  for (const v of ['2.0', '2.0 beta 1', '3.0', '10.0']) {
    const { N } = abre({ publica: v });
    assert.equal(N.on(), true, v);
    assert.equal(N.preview(), false, 'ya no es un adelanto');
  }
});

test('…/app?v=2 lo enseña en ese navegador hasta …/app?v=1', () => {
  const a = abre({ busca: '?v=2' });
  assert.equal(a.N.on(), true);
  assert.equal(a.N.preview(), true);
  assert.equal(a.visto.atributo, '2', 'los estilos también lo saben');
  assert.equal(a.visto.url, '/app#tareas', 'y se quita de la dirección');
  // La siguiente vez, sin decir nada
  const b = abre({ localStorage: a.localStorage });
  assert.equal(b.N.on(), true);
  assert.equal(b.visto.url, null);
  const c = abre({ busca: '?v=1', localStorage: a.localStorage });
  assert.equal(c.N.on(), false);
  assert.equal(c.visto.atributo, null);
  assert.equal(abre({ localStorage: a.localStorage }).N.on(), false);
});

test('lo demás de la dirección se queda como estaba', () => {
  for (const [busca, queda] of [
    ['?v=2&nueva=1', '/app?nueva=1#tareas'],
    ['?nueva=1&v=2', '/app?nueva=1#tareas'],
    ['?a=1&v=2&b=2', '/app?a=1&b=2#tareas']
  ])
    assert.equal(abre({ busca }).visto.url, queda, busca);
  for (const busca of ['?v=3', '?v=22', '?nv=2', '?vv=1', '?q=v%3D2']) {
    const { N, visto } = abre({ busca });
    assert.equal(N.on(), false, busca);
    assert.equal(visto.url, null, busca);
  }
});

test('se vuelve a la de siempre quitándolo', () => {
  const { N, visto, localStorage } = abre({ busca: '?v=2' });
  N.leave();
  assert.equal(visto.recargas, 1);
  assert.equal(abre({ localStorage }).N.on(), false);
});

test('la configuración manda: true lo enseña y false lo quita, sea cual sea la versión', () => {
  assert.equal(abre({ config: { next: true } }).N.on(), true);
  assert.equal(abre({ config: { next: false }, busca: '?v=2' }).N.on(), false);
  assert.equal(abre({ config: { next: false }, publica: '2.0' }).N.on(), false);
});

test('sin almacenamiento (o bloqueado) no falla: queda apagado', () => {
  const roto = {
    getItem() {
      throw new Error('bloqueado');
    },
    setItem() {
      throw new Error('bloqueado');
    },
    removeItem() {
      throw new Error('bloqueado');
    },
    key: () => null,
    length: 0
  };
  assert.equal(abre({ localStorage: roto }).N.on(), false);
  assert.equal(abre({ localStorage: roto, busca: '?v=2' }).N.on(), false);
});
