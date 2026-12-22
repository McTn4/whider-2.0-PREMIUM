/**
 * Adjuntos del Cuaderno que se abren con la aplicación del sistema (main.js, «whider:open-file»). Pueden venir de otra
 * persona (un equipo), así que lo que el sistema ejecutaría, instalaría o usaría para abrir otra cosa no se abre desde
 * WHIDER: solo se puede descargar. Pruebas: tests/unit/adjuntos-escritorio.test.js.
 */
'use strict';

/** Extensiones que el sistema ejecuta, instala o sigue hasta otro sitio en vez de enseñarlas */
const EJECUTABLES = new Set(
  (
    // Windows: programas, instaladores, scripts, accesos directos, ajustes y complementos
    'exe com scr pif cpl msi msp mst msu msix msixbundle appx appxbundle appinstaller application appref-ms gadget msc ' +
    'bat cmd ps1 ps1xml ps2 ps2xml psc1 psc2 psd1 psm1 vb vbs vbe js jse mjs ws wsf wsh wsc sct hta chm jar jnlp ' +
    'lnk url website scf reg inf settingcontent-ms library-ms search-ms searchconnector-ms theme themepack diagcab xll ' +
    // macOS: apps, instaladores, órdenes, automatizaciones y accesos directos
    'app command tool action workflow scpt scptd applescript osax pkg mpkg dmg terminal fileloc inetloc webloc ' +
    // Linux y scripts de cualquier sistema
    'sh bash zsh csh ksh fish run bin deb rpm snap flatpakref appimage desktop py pyc pyw pyz rb pl'
  ).split(' ')
);

/**
 * Nombre con el que se guarda la copia: sin rutas ni caracteres prohibidos y sin puntos ni espacios al final (Windows
 * los quita al guardar: «factura.exe.» acabaría siendo «factura.exe»)
 * @param {unknown} name
 */
function nombre(name) {
  let n = String(name || '')
    // eslint-disable-next-line no-control-regex -- se quitan a propósito los caracteres de control de los nombres de archivo
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^\.+$/.test(n)) n = '';
  return n.slice(0, 150).replace(/[. ]+$/, '') || 'archivo';
}

/**
 * ¿El sistema lo ejecutaría en vez de abrirlo?
 * @param {unknown} name
 */
function ejecutable(name) {
  const m = /\.([^.\s]+)$/.exec(nombre(name));
  return !!m && EJECUTABLES.has(m[1].toLowerCase());
}

module.exports = { nombre, ejecutable };
