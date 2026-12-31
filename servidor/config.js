// @ts-check
/**
 * WHIDER · Conexión con Claude: la configuración del servidor.
 *
 * Sale de la misma configuración que la app (js/config.js: el proyecto de Firebase y la dirección de la web), así que
 * no hay dos sitios que mantener. La dirección pública se puede cambiar con WHIDER_MCP_BASE (para las pruebas).
 *
 *   base       https://whider.com        el «emisor» de los permisos (issuer)
 *   recurso    https://whider.com/mcp    el servidor MCP (lo que se añade como conector en Claude)
 *   conectar   https://whider.com/conectar/   la página donde la persona entra y da permiso
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..');

/** WHIDER_CONFIG de js/config.js (es un script del navegador: se ejecuta aparte, con una ventana vacía) */
function configApp() {
  /** @type {any} */
  const ventana = {};
  const codigo = fs.readFileSync(path.join(RAIZ, 'js', 'config.js'), 'utf8');
  vm.runInNewContext(codigo, { window: ventana }, { filename: 'js/config.js', timeout: 1000 });
  return ventana.WHIDER_CONFIG || {};
}
const APP = configApp();

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
function config(env) {
  const e = env || process.env;
  const fb = APP.firebase || {};
  const base = String(e.WHIDER_MCP_BASE || (APP.links && APP.links.base) || '').replace(/\/+$/, '');
  return {
    apiKey: String(fb.apiKey || ''),
    projectId: String(fb.projectId || ''),
    base,
    recurso: base + '/mcp',
    conectar: base + '/conectar/'
  };
}

module.exports = { config, RAIZ };
