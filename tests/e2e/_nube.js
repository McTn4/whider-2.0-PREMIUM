// Lo que hay de verdad en la nube de los emuladores (leído como administrador, sin pasar por la app) y los fallos que puede
// dar la de Google: sin respuesta, con el límite de uso del día agotado, con un documento demasiado grande o con la cuenta ya eliminada.
const EMU = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8085', PROJECT = 'demo-whider';
const DOCS = `${FS}/v1/projects/${PROJECT}/databases/(default)/documents`;
const H = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
/** Para page.route: todo lo que la app habla con la base de datos */
const RUTA = '**://127.0.0.1:8085/**';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Vacía la nube y las cuentas de prueba */
async function vacia() {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
}
/** Un documento (sus campos, como los da Firestore) o null */
async function doc(ruta) {
  const r = await fetch(`${DOCS}/${ruta}`, { headers: H });
  return r.ok ? (await r.json()).fields || {} : null;
}
const borra = (ruta) => fetch(`${DOCS}/${ruta}`, { method: 'DELETE', headers: H });
/** Lo mismo, con los datos tal cual (sin los tipos de Firestore) */
const deFs = (v) => 'mapValue' in v ? sinTipos(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(deFs) : 'integerValue' in v ? +v.integerValue : 'nullValue' in v ? null : Object.values(v)[0];
const sinTipos = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, deFs(v)]));
const aFs = (v) => v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(aFs) } } : typeof v === 'object' ? { mapValue: { fields: conTipos(v) } }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
const conTipos = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, aFs(v)]));
async function lee(ruta) { const f = await doc(ruta); return f && sinTipos(f); }
/** Escribe un documento entero, como lo haría otra versión de la app */
const pon = (ruta, datos) => fetch(`${DOCS}/${ruta}`, { method: 'PATCH', headers: H, body: JSON.stringify({ fields: conTipos(datos) }) });
/** Todos los documentos → [{ p: ruta, t: sus campos en texto }] */
async function todo(ruta) {
  const c = await (await fetch(DOCS + (ruta ? '/' + ruta : '') + ':listCollectionIds', { method: 'POST', headers: H, body: '{"pageSize":100}' })).json();
  let out = [];
  for (const id of c.collectionIds || []) {
    const base = (ruta ? ruta + '/' : '') + id;
    const r = await (await fetch(`${DOCS}/${base}?pageSize=300&showMissing=true`, { headers: H })).json();
    for (const d of r.documents || []) {
      const p = d.name.split('/documents/')[1];
      if (d.fields || d.createTime) out.push({ p, t: JSON.stringify(d.fields || {}) });
      out = out.concat(await todo(p));
    }
  }
  return out;
}
/** Rutas de los documentos que nombran esa cuenta, en la ruta o dentro */
const deQuien = async (uid) => (await todo('')).filter((d) => d.p.includes(uid) || d.t.includes(uid)).map((d) => d.p.replace(uid, '{yo}')).sort();
/** ¿Existe la cuenta de acceso? */
async function cuentaViva(uid) {
  const r = await fetch(`${EMU}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, { method: 'POST', headers: H, body: '{}' });
  return ((await r.json()).userInfo || []).some((u) => u.localId === uid);
}
/** Espera a que se cumpla algo (función, puede ser asíncrona) → ¿se cumplió? */
async function hasta(fn, ms) {
  const fin = Date.now() + (ms || 10000);
  for (;;) {
    let v = false;
    try { v = await fn(); } catch (e) { /* la página se está recargando */ }
    if (v) return true;
    if (Date.now() > fin) return false;
    await sleep(250);
  }
}

/** Para page.route: Firestore contesta lo que Google cuando se acaba el uso gratis del día (también en las escuchas) */
const LLENO = { code: 429, message: 'Quota exceeded.', status: 'RESOURCE_EXHAUSTED' };
function sinCuota(route) {
  const q = route.request(), u = new URL(q.url());
  const cors = { 'access-control-allow-origin': q.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-expose-headers': 'X-HTTP-Session-Id' };
  if (q.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (/\/channel/.test(u.pathname)) {
    const caja = (o) => { const s = JSON.stringify(o); return Buffer.byteLength(s) + '\n' + s; }, texto = { ...cors, 'content-type': 'text/plain' };
    if (u.searchParams.get('TYPE') === 'terminate') return route.fulfill({ status: 200, headers: texto, body: '' });
    if (u.searchParams.get('RID') === 'rpc') return route.fulfill({ status: 200, headers: texto, body: caja([[1, [{ error: LLENO }]]]) });
    return route.fulfill({ status: 200, headers: { ...texto, 'x-http-session-id': 'g1' }, body: caja([[0, ['c', 's' + Date.now().toString(36), '', 8, 14, 30000]]]) });
  }
  return route.fulfill({ status: 429, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify([{ error: LLENO }]) });
}
/**
 * Firestore rechaza los documentos con demasiadas entradas de índice (el de Google, más de 40.000; el emulador no lo mira): cada
 * dato gasta dos, también dentro de los mapas; una lista, además, una por elemento. `visto` apunta, por documento, lo más que ha
 * llegado a tener (max), cuántas veces se ha escrito (veces) y los rechazos (no).
 */
const entradas = (v) => v.arrayValue ? 2 + (v.arrayValue.values || []).length : v.mapValue ? 2 + Object.values(v.mapValue.fields || {}).reduce((n, x) => n + entradas(x), 0) : 2;
function topeIndices(ctx, tope, visto) {
  Object.assign(visto, { max: {}, veces: {}, no: [] });
  return ctx.route(RUTA, (route) => {
    const q = route.request();
    if (q.method() !== 'POST' || !/documents:commit/.test(q.url())) return route.fallback();
    let w;
    try { w = JSON.parse(q.postData()).writes || []; } catch (e) { return route.fallback(); }
    for (const x of w) {
      if (!x.update) continue;
      const p = x.update.name.split('/documents/')[1], n = entradas({ mapValue: { fields: x.update.fields } });
      visto.max[p] = Math.max(visto.max[p] || 0, n); visto.veces[p] = (visto.veces[p] || 0) + 1;
      if (n <= tope) continue;
      visto.no.push(p + ': ' + n);
      return route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ error: { code: 400, message: 'too many index entries for entity ' + x.update.name, status: 'INVALID_ARGUMENT' } }) });
    }
    return route.fallback();
  });
}
/**
 * Al renovar la sesión de una cuenta eliminada, Google contesta USER_NOT_FOUND
 * (https://firebase.google.com/docs/reference/rest/auth); el emulador, INVALID_REFRESH_TOKEN. Para que conteste igual.
 */
const comoGoogle = (ctx) => ctx.route('**/securetoken.googleapis.com/**', async (route) => {
  try {
    const r = await route.fetch(), t = await r.text();
    await route.fulfill({ status: r.status(), headers: r.headers(), body: t.replace(/INVALID_REFRESH_TOKEN/g, 'USER_NOT_FOUND') });
  } catch (e) { /* la página se ha cerrado */ }
});

module.exports = { EMU, FS, PROJECT, RUTA, sleep, vacia, doc, lee, pon, borra, todo, deQuien, cuentaViva, hasta, sinCuota, topeIndices, comoGoogle };
