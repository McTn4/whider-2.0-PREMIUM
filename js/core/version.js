// Generado por tools/version.js desde package.json y CHANGELOG.md: no lo edites a mano.
// Para cambiar la versión: node tools/version.js 1.2.3 (y su entrada en CHANGELOG.md).
window.Whider = window.Whider || {};
window.Whider.VERSION = "2.3.3";
window.Whider.PUBLIC_VERSION = "1.0";
window.Whider.RELEASES = [
 {
  "v": "2.3.3",
  "p": "1.0",
  "date": "2026-12-15",
  "summary": "WHIDER 1.0: la versión con la que WHIDER llega a Google Play. Entrar es más rápido y solo se ofrece lo que funciona, y la app va más ágil con muchas tareas.",
  "groups": [
   {
    "t": "Correcciones",
    "items": [
     "**Solo los métodos de acceso que funcionan**: la pantalla para entrar comprueba qué cuentas están listas y enseña solo esas. Antes, «Continuar con Apple» se podía pulsar aunque Apple aún no estuviera listo y terminaba en «Este método de acceso no está activado en Firebase». Si un método deja de estar disponible, el mensaje lo dice claro y te invita a entrar con otro.",
     "**Entrar es más rápido**: la ventana o el navegador para entrar se abren al momento, sin esperar a que cargue el sistema de cuentas, que se prepara mientras eliges. La página para entrar desde la app de Android y desde el ordenador pesa casi cinco veces menos.",
     "**Si el navegador bloquea la ventana para entrar**, lo explica y basta con volver a pulsar el botón.",
     "**La web empieza siempre en la portada**: whider-red.vercel.app enseña qué es WHIDER y cómo descargarlo, también si ya la habías usado (antes saltaba directamente a la app). La app está a un toque, en «Abrir WHIDER».",
     "**Los avisos de versión nueva** del ordenador y de Android (instalada desde GitHub) usan el número con el que se publica cada versión, el mismo que ves en la app y en la web.",
     "**Más ágil con muchas tareas**: Inicio, el Calendario y el Cuaderno se pintan antes al cambiar de pantalla y marcar una tarea cuesta menos. En el móvil, la portada carga imágenes a su medida."
    ]
   }
  ]
 }
];
