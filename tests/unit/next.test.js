// Lo nuevo de la 1.0: apagado hasta que esté entero, y visible antes solo donde se pide (js/core/next.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar, almacen } = require('./_cargar');

/** Abre …/app<busca> con una versión, la configuración y el almacén que se den */
function abre({ busca = '', version = '2.3.11', config = {}, localStorage = almacen() } = {}) {
  const visto = { url: null, recargas: 0, atributo: null };
  const W = cargar(['js/core/next.js'], {
    localStorage,
    ventana: {
      WHIDER_CONFIG: config,
      Whider: { VERSION: version, PUBLIC_VERSION: '1.0' },
      location: { search: busca, pathname: '/app', hash: '#tareas', reload: () => visto.recargas++ },
      history: { state: null, replaceState: (_e, _t, url) => (visto.url = url) },
      document: { documentElement: { setAttribute: (_n, v) => (visto.atributo = v) } }
    }
  });
  return { W, N: W.Next, visto, localStorage };
}

test('apagado hasta la versión que lo trae; desde ella, siempre a la vista (y sigue siendo la 1.0)', () => {
  for (const v of ['2.3.11', '2.3.19', '2.2.99', '1.9.40', '', undefined])
    assert.equal(abre({ version: v }).N.on(), false, String(v));
  for (const v of ['2.3.20', '2.3.21', '2.4.0', '2.10.0', '3.0.0', '2.3.20-beta.1']) {
    const { N } = abre({ version: v });
    assert.equal(N.on(), true, v);
    assert.equal(N.preview(), false, 'ya no es un adelanto');
  }
});

test('…/app?nuevo lo enseña en ese navegador hasta …/app?nuevo=0', () => {
  const a = abre({ busca: '?nuevo' });
  assert.equal(a.N.on(), true);
  assert.equal(a.N.preview(), true);
  assert.equal(a.visto.atributo, '2', 'los estilos también lo saben');
  assert.equal(a.visto.url, '/app#tareas', 'y se quita de la dirección');
  // La siguiente vez, sin decir nada
  const b = abre({ localStorage: a.localStorage });
  assert.equal(b.N.on(), true);
  assert.equal(b.visto.url, null);
  const c = abre({ busca: '?nuevo=0', localStorage: a.localStorage });
  assert.equal(c.N.on(), false);
  assert.equal(c.visto.atributo, null);
  assert.equal(abre({ localStorage: a.localStorage }).N.on(), false);
});

test('lo demás de la dirección se queda como estaba', () => {
  for (const [busca, queda] of [
    ['?nuevo&nueva=1', '/app?nueva=1#tareas'],
    ['?nuevo=1', '/app#tareas'],
    ['?nueva=1&nuevo=1', '/app?nueva=1#tareas'],
    ['?v=2&nueva=1', '/app?nueva=1#tareas'],
    ['?nueva=1&v=2', '/app?nueva=1#tareas'],
    ['?a=1&v=2&b=2', '/app?a=1&b=2#tareas']
  ])
    assert.equal(abre({ busca }).visto.url, queda, busca);
  for (const busca of ['?v=3', '?v=22', '?nv=2', '?vv=1', '?q=v%3D2', '?nueva=1', '?nuevos', '?nuevo=2']) {
    const { N, visto } = abre({ busca });
    assert.equal(N.on(), false, busca);
    assert.equal(visto.url, null, busca);
  }
});

test('se vuelve a la de siempre quitándolo', () => {
  const { N, visto, localStorage } = abre({ busca: '?nuevo' });
  N.leave();
  assert.equal(visto.recargas, 1);
  assert.equal(abre({ localStorage }).N.on(), false);
});

test('la configuración manda: true lo enseña y false lo quita, sea cual sea la versión', () => {
  assert.equal(abre({ config: { next: true } }).N.on(), true);
  assert.equal(abre({ config: { next: false }, busca: '?v=2' }).N.on(), false);
  assert.equal(abre({ config: { next: false }, version: '2.3.20' }).N.on(), false);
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
