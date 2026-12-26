// Bases de datos del Cuaderno: ordenar, filtrar y agrupar dicen lo mismo que se ve en las celdas, también en un equipo
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

const W = cargar(['js/core/i18n.js', 'js/core/util.js', 'js/core/schema.js', 'js/core/store.js', 'js/core/pages.js']);
const P = W.Pages;
const igual = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const nombres = (id, vista) => P.viewRows(id, vista).map((r) => r.title);

test('ordenar una base de datos: como en las tablas, sin fijarse en tildes, y las vacías al final', () => {
  const db = P.newDb('Ciudades'),
    nota = P.addProp(db.id, 'text', 'Nota');
  ['Zamora', 'Ávila 10', 'ávila 9', 'Burgos'].forEach((n) =>
    P.addRow(db.id, n === 'Burgos' ? {} : { [nota]: 'Óscar ' + n }, n)
  );
  const orden = (p, d) => nombres(db.id, { sort: [{ p, d }] });
  igual(orden('title', 1), ['ávila 9', 'Ávila 10', 'Burgos', 'Zamora']);
  igual(orden('title', -1), ['Zamora', 'Burgos', 'Ávila 10', 'ávila 9']);
  igual(orden(nota, 1), ['ávila 9', 'Ávila 10', 'Zamora', 'Burgos']);
  igual(orden(nota, -1), ['Zamora', 'Ávila 10', 'ávila 9', 'Burgos']);
  P.destroy(db.id);
});

test('los filtros por «Creada» y «Editada» entienden días', () => {
  const db = P.newDb('Ideas'),
    creada = P.addProp(db.id, 'created', 'Creada'),
    editada = P.addProp(db.id, 'updated', 'Editada'),
    vieja = P.addRow(db.id, {}, 'Vieja');
  P.addRow(db.id, {}, 'De hoy');
  vieja.cat = vieja.at = vieja.cv = new Date(2025, 2, 14, 23, 30).getTime();
  const con = (p, op, v) => nombres(db.id, { filter: [{ p, op, v }] });
  igual(con(creada, 'before', '2025-03-15'), ['Vieja']);
  igual(con(creada, 'before', '2025-03-14'), []);
  igual(con(creada, 'after', '2025-03-14'), ['De hoy']);
  igual(con(editada, 'after', '2025-03-13'), ['Vieja', 'De hoy']);
  P.destroy(db.id);
});

test('una opción que se ha quitado de la lista no cuenta: ni en los filtros, ni al agrupar, ni al ordenar', () => {
  const db = P.newDb('Pisos'),
    zonas = P.addProp(db.id, 'multi', 'Zonas'),
    [centro, norte] = ['Centro', 'Norte'].map((n) => P.addOption(db.id, zonas, n));
  const uno = P.addRow(db.id, { [zonas]: [centro, norte], p_estado: 'o_doing' }, 'Uno');
  P.addRow(db.id, { [zonas]: [centro] }, 'Dos');
  P.setDb(db.id, (d) => {
    d.props.forEach((p) => {
      if (p.opts) p.opts = p.opts.filter((o) => o.id !== centro && o.id !== 'o_doing');
    });
  });
  igual(nombres(db.id, { filter: [{ p: 'p_estado', op: 'empty' }] }), ['Uno', 'Dos']);
  igual(nombres(db.id, { filter: [{ p: zonas, op: 'notempty' }] }), ['Uno']);
  igual(P.propValue(uno, P.getProp(db.id, zonas)), [norte]);
  const grupos = P.groups(db.id, { group: zonas }, P.rows(db.id));
  igual(
    grupos.map((g) => g.name + ': ' + g.rows.map((r) => r.title).join()),
    ['Norte: Uno', 'Sin zonas: Dos']
  );
  P.destroy(db.id);
});

test('«Persona» en un equipo: todos ven a quien se puso, no a sí mismos', () => {
  const nombre = W.State.displayName,
    antes = [W.Auth, W.People];
  W.State.displayName = () => 'Bea';
  W.Auth = { user: { uid: 'u_bea' } };
  W.People = { team: (id) => (id === 'equipo1' ? { members: { u_ana: 'Ana', u_bea: 'Bea', u_caco: 'Caco' } } : null) };
  const db = P.newDb('Del equipo', null, { team: 'equipo1' }),
    quien = P.addProp(db.id, 'person', 'Quién'),
    fila = (v, por) => Object.assign(P.addRow(db.id, { [quien]: v }, String(v)), { by: por });
  const lee = (r) => P.propText(r, P.getProp(db.id, quien));
  // «me» lo guardaban las versiones anteriores: lo puso quien creó la fila
  igual([fila('me', 'u_ana'), fila('u_caco', 'u_ana'), fila('u_bea', 'u_ana'), fila('u_otro', 'u_ana')].map(lee), [
    'Ana',
    'Caco',
    'Bea',
    'Persona'
  ]);
  igual(nombres(db.id, { filter: [{ p: quien, op: 'is', v: 'me' }] }), ['u_bea'], '«es yo»: las de quien mira');
  igual(nombres(db.id, { filter: [{ p: quien, op: 'is', v: 'u_caco' }] }), ['u_caco']);
  igual(
    nombres(db.id, { sort: [{ p: quien, d: 1 }] }),
    ['me', 'u_bea', 'u_caco', 'u_otro'],
    'por el nombre, no por el código'
  );
  // En las páginas propias, «me» sigues siendo tú
  const mia = P.newDb('Mía'),
    q2 = P.addProp(mia.id, 'person', 'Quién');
  igual(P.propText(P.addRow(mia.id, { [q2]: 'me' }, 'A'), P.getProp(mia.id, q2)), 'Bea');
  P.addRow(mia.id, { [q2]: 'u_bea' }, 'B');
  igual(nombres(mia.id, { filter: [{ p: q2, op: 'is', v: 'me' }] }), ['A', 'B']);
  P.destroy(db.id);
  P.destroy(mia.id);
  W.State.displayName = nombre;
  [W.Auth, W.People] = antes;
});
