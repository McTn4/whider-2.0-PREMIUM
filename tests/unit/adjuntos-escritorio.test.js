// Adjuntos del Cuaderno en el ordenador (desktop/lib/adjuntos.js): lo que el sistema ejecutaría nunca se abre desde la app
const test = require('node:test');
const assert = require('node:assert/strict');
const { nombre, ejecutable } = require('../../desktop/lib/adjuntos.js');

test('documentos, imágenes y comprimidos se abren', () => {
  [
    'Factura marzo.pdf',
    'Presupuesto.xlsx',
    'Acta.docx',
    'foto.JPG',
    'datos.csv',
    'notas.txt',
    'copia.zip',
    'plano.dwg',
    'audio.mp3',
    'calendario.ics',
    'README',
    'v1.2',
    'exe',
    'informe.exe.pdf'
  ].forEach((n) => assert.equal(ejecutable(n), false, n));
});

test('programas, scripts, instaladores y accesos directos no se abren', () => {
  [
    'instalar.bat',
    'juego.exe',
    'Factura.pdf.exe',
    'FACTURA.EXE',
    'salvapantallas.scr',
    'consola.msc',
    'ayuda.chm',
    'enlace.url',
    'enlace.lnk',
    'buscar.search-ms',
    'ajustes.settingcontent-ms',
    'app.appref-ms',
    'hoja.xll',
    'macro.vbs',
    'script.ps1',
    'script.py',
    'instalador.msi',
    'programa.jar',
    'app.jnlp',
    'orden.command',
    'sitio.webloc',
    'sitio.inetloc',
    'archivo.fileloc',
    'instalador.pkg',
    'imagen.dmg',
    'lanzador.desktop',
    'script.sh',
    'app.AppImage'
  ].forEach((n) => assert.equal(ejecutable(n), true, n));
});

test('no se salta con puntos, espacios o caracteres invisibles al final (Windows los quita al guardar)', () => {
  [
    'factura.exe.',
    'factura.exe..',
    'factura.exe ',
    'factura.exe . .',
    'factura.exe\u202e',
    'factura.exe\u0000',
    'factura.exe:'
  ].forEach((n) => {
    assert.equal(ejecutable(n), true, JSON.stringify(n));
    assert.ok(!/[. ]$/.test(nombre(n)), 'el nombre no acaba en punto ni espacio: ' + JSON.stringify(nombre(n)));
  });
  // Tampoco si al recortar un nombre larguísimo la extensión queda al final
  const largo = 'a'.repeat(146) + '.exe.pdf';
  assert.equal(nombre(largo).length, 150);
  assert.equal(ejecutable(largo), true);
});

test('los nombres salen sin rutas y nunca vacíos', () => {
  assert.equal(nombre('..\\..\\Windows\\System32\\cosa.pdf'), '.. .. Windows System32 cosa.pdf');
  assert.equal(nombre('../../etc/passwd'), '.. .. etc passwd');
  ['', null, undefined, '...', '///', ' . '].forEach((n) => assert.equal(nombre(n), 'archivo'));
  assert.equal(nombre('Factura marzo.pdf'), 'Factura marzo.pdf');
});
