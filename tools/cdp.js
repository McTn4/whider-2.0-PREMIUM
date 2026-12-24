/**
 * Habla con una página de Chromium por su protocolo de depuración, sin instalar nada: la ventana de la app de ordenador
 * (desktop/scripts/probar-instalada.js) o la web que lleva dentro la app de Android (tests/android/probar-app.js).
 */
'use strict';

/** @param {string} url  webSocketDebuggerUrl de la página (en /json/list) */
async function conectar(url) {
  const ws = new WebSocket(url);
  await new Promise((r, x) => {
    ws.onopen = r;
    ws.onerror = () => x(new Error('la ventana no responde'));
  });
  const espera = new Map(),
    errores = [];
  let n = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id) {
      const f = espera.get(m.id);
      espera.delete(m.id);
      if (f) f(m);
      return;
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errores.push((d.exception && d.exception.description) || d.text);
    }
  };
  // Si la página se cierra a medias, lo que se estaba esperando termina con un error y no se queda colgado
  ws.onclose = () => {
    espera.forEach((f) => f({ error: { message: 'la ventana se ha cerrado' } }));
    espera.clear();
  };
  const pide = (method, params) =>
    new Promise((r) => {
      if (ws.readyState !== WebSocket.OPEN) return r({ error: { message: 'la ventana se ha cerrado' } });
      n++;
      espera.set(n, r);
      ws.send(JSON.stringify({ id: n, method: method, params: params || {} }));
    });
  await pide('Runtime.enable');
  return {
    /** Los errores de JavaScript de la página, según van saliendo */
    errores: errores,
    pide: pide,
    abierta: () => ws.readyState === WebSocket.OPEN,
    cierra: () => ws.close(),
    /** Ejecuta una función en la página y devuelve su resultado */
    evalua: async function (f, ...datos) {
      const args = datos.map((x) => (x === undefined ? 'undefined' : JSON.stringify(x))).join(',');
      // Envuelta en una promesa: antes de Chromium 62, awaitPromise da un error con lo que no lo es
      const r = await pide('Runtime.evaluate', {
        expression: 'Promise.resolve((' + f + ')(' + args + '))',
        awaitPromise: true,
        returnByValue: true
      });
      const mal = r.error || r.result.exceptionDetails;
      if (mal) throw new Error((mal.exception && mal.exception.description) || mal.text || mal.message);
      return r.result.result.value;
    }
  };
}

module.exports = { conectar };
