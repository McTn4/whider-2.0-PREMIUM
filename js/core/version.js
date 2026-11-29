// Generado por tools/version.js desde package.json y CHANGELOG.md: no lo edites a mano.
// Para cambiar la versión: node tools/version.js 1.2.3 (y su entrada en CHANGELOG.md).
window.Whider = window.Whider || {};
window.Whider.VERSION = "2.2.3";
window.Whider.PUBLIC_VERSION = "1.0.1";
window.Whider.RELEASES = [
 {
  "v": "2.2.3",
  "p": "1.0.1",
  "date": "2026-11-29",
  "summary": "WHIDER 1.0.1: el Cuaderno vuelve a sincronizarse entre tus dispositivos, también con tablas en tus páginas.",
  "groups": [
   {
    "t": "Correcciones",
    "items": [
     "**El Cuaderno, otra vez en todos tus dispositivos**: si una página tenía una tabla, la nube la rechazaba y, con ella, todo lo demás que ese dispositivo tenía por subir o por traer, así que las páginas nuevas y los cambios dejaban de llegar a tus otros dispositivos de la misma cuenta. Ahora las tablas se guardan en la nube sin problema y lo que se había quedado atascado se sincroniza solo al abrir esta versión. **Actualiza WHIDER en todos tus dispositivos**: en el móvil, instala la app de Android de esta versión.",
     "**Una página que la nube no acepta ya no para el resto**: si alguna fuera demasiado grande (más de 1 MB de texto), se avisa, se queda guardada en el dispositivo y el resto del Cuaderno se sigue sincronizando. El aviso queda también en Ajustes → Ayuda → Errores recientes."
    ]
   }
  ]
 },
 {
  "v": "2.2.2",
  "p": "1.0",
  "date": "2026-11-29",
  "summary": "WHIDER 1.0, el lanzamiento oficial: el Cuaderno se desplaza bien en el móvil hasta abajo y lo que escribes justo antes de cerrar la app ya no se pierde.",
  "groups": [
   {
    "t": "Novedades",
    "items": [
     "**WHIDER 1.0**: esta es la versión con la que WHIDER se lanza oficialmente, y así se llama en la app, en la web y en Google Play. No tienes que hacer nada: las actualizaciones automáticas siguen igual y tus datos no cambian."
    ]
   },
   {
    "t": "Mejoras",
    "items": [
     "**Botones pequeños más fáciles de tocar** en el móvil: enviar en los chats, el mes del calendario, las opciones al añadir una tarea y las acciones de cada tarea responden en un área más grande, sin cambiar cómo se ven.",
     "**Las plantillas de una página vacía** desaparecen en cuanto empiezas a escribir. Y una plantilla ya nunca borra lo que hay: si la página tiene algo, se añade debajo (y una base de datos se crea dentro, como subpágina)."
    ]
   },
   {
    "t": "Correcciones",
    "items": [
     "**El Cuaderno, hasta abajo en el móvil**: lo último de su portada (Plantillas y Papelera) se quedaba debajo de la barra flotante; ahora se sube por encima, como en el resto de pantallas.",
     "**Lo último que escribes en el Cuaderno ya no se pierde** si cierras la app o la pasas a segundo plano justo después de escribir: el título y el texto se guardan al momento y quedan listos para llegar a tus otros dispositivos.",
     "**El título pequeño de la barra de arriba** ya no se monta sobre los botones al bajar por una pantalla del móvil (sobre todo en inglés, donde los títulos son más largos).",
     "Al cambiar de cuenta en el mismo dispositivo, lo que quedaba pendiente de la cuenta anterior (páginas por borrar o por traer de la nube) ya no se aplica a la nueva."
    ]
   }
  ]
 }
];
