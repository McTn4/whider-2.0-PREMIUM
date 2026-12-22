// Generado por tools/version.js desde package.json y CHANGELOG.md: no lo edites a mano.
// Para cambiar la versión: node tools/version.js 1.2.3 (y su entrada en CHANGELOG.md).
window.Whider = window.Whider || {};
window.Whider.VERSION = "2.3.4";
window.Whider.PUBLIC_VERSION = "1.0";
window.Whider.RELEASES = [
 {
  "v": "2.3.4",
  "p": "1.0",
  "date": "2026-12-22",
  "summary": "Correcciones de WHIDER 1.0, después de revisarla entera: tus datos, mejor protegidos, y muchos detalles que ya no fallan.",
  "groups": [
   {
    "t": "Correcciones",
    "items": [
     "**Varias ventanas a la vez**: con WHIDER abierta en dos pestañas o ventanas, lo que guardas en una ya no se pierde al guardar en la otra. Las dos se ponen al día solas.",
     "**Cerrar sesión sin perder nada**: antes de salir se sube lo que falte y, si algo no llega a la nube (sin conexión, por ejemplo), te dice qué es y eliges: volver a intentarlo, guardar una copia o cerrarla igualmente.",
     "**Recuperar una copia de seguridad** devuelve también lo que habías borrado después de hacerla: tareas, categorías, hábitos y páginas del Cuaderno.",
     "**Categorías en varios dispositivos**: las que creas sin conexión en cada uno se juntan, en lugar de quedarse solo las de uno.",
     "**En Android**, guardar y exportar archivos funciona en toda la app, elegir un archivo para importar abre siempre el selector y, si el teléfono se queda sin espacio, lo último que escribes no se pierde.",
     "**El botón Atrás del navegador** vuelve a la pantalla anterior o cierra lo que tengas abierto, en lugar de sacarte de WHIDER.",
     "**Con mala conexión**, WHIDER se abre con lo que ya tiene guardado aunque el servidor no responda.",
     "**Un doble toque** en «Añadir» o «Guardar» ya no crea dos tareas.",
     "**Bases de datos del Cuaderno**: los números con decimales se guardan tal y como los escribes, y una celda se puede volver a dejar vacía.",
     "**Tareas de cada mes, el día 29, 30 o 31**: después de un mes más corto vuelven a su día.",
     "**Buscar sin escribir las tildes** funciona también en Completadas, en el Cuaderno y en las bases de datos.",
     "**Lo que compartes con WHIDER y las invitaciones** esperan a que hayas entrado y se abren después, sin tapar la pantalla de acceso.",
     "**En tu idioma desde el principio**: la primera vez, WHIDER se abre en inglés si tu dispositivo está en inglés y, si no, en español; también la página de las invitaciones y los correos de la cuenta. Se cambia en Ajustes → Idioma.",
     "**En el ordenador**, si la ventana falla, se recupera sola.",
     "**Más ágil**: el Cuaderno se abre en la mitad de tiempo cuando tienes cientos de páginas."
    ]
   },
   {
    "t": "Seguridad",
    "items": [
     "**El Cuaderno y las páginas de equipo** limpian todo lo que llega de otras personas, de una copia o de la nube antes de guardarlo y de enseñarlo.",
     "**Archivos adjuntos en el ordenador**: WHIDER reconoce más tipos de archivo que pueden instalar o ejecutar algo y no los abre directamente."
    ]
   }
  ]
 },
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
