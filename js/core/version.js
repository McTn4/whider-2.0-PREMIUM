// Generado por tools/version.js desde package.json y CHANGELOG.md: no lo edites a mano.
// Para cambiar la versión: node tools/version.js 1.2.3 (y su entrada en CHANGELOG.md).
window.Whider = window.Whider || {};
window.Whider.VERSION = "2.3.2";
window.Whider.PUBLIC_VERSION = "1.1.2";
window.Whider.RELEASES = [
 {
  "v": "2.3.2",
  "p": "1.1.2",
  "date": "2026-12-14",
  "summary": "WHIDER 1.1.2: el calendario, alineado: en la agenda, las tareas de todos los días empiezan en el mismo borde, y en el móvil la hora va bajo el título.",
  "groups": [
   {
    "t": "Correcciones",
    "items": [
     "**Calendario del móvil, todo en línea**: en la agenda, las tareas de todos los días empiezan en el mismo borde. Antes, los días con alguna tarea con hora empezaban más a la derecha y la lista iba en zigzag. Ahora la hora va bajo el título, junto a la importancia, como en Inicio, y el título usa todo el ancho (en pantallas estrechas, los títulos largos ya no se parten tanto). Igual en el día elegido del mes.",
     "**Calendario del ordenador**: la columna de las horas vuelve a verse en todos los días (con «—» en las tareas sin hora), así la agenda queda alineada de un día a otro."
    ]
   }
  ]
 },
 {
  "v": "2.3.1",
  "p": "1.1.1",
  "date": "2026-12-14",
  "summary": "WHIDER 1.1.1: el «+» del Cuaderno vuelve a funcionar en el móvil, y el calendario y el Cuaderno del móvil, más ordenados.",
  "groups": [
   {
    "t": "Correcciones",
    "items": [
     "**El «+» de la barra del teclado del Cuaderno** (móvil): abre el menú de bloques sin escribir nada en la página y otro toque lo cierra; en una línea con texto, añade una nueva debajo. Antes, cada toque dejaba un «/» más. Cada línea vacía te recuerda que con el «+» eliges el tipo de bloque.",
     "**La barra del teclado del Cuaderno** ya no pulsa ningún botón al deslizarla con el dedo; avisa de que hay más botones y deja siempre a mano «Ocultar el teclado».",
     "**Teclados de Android**: «/» abre el menú de bloques también con los teclados que escriben con sugerencias, y su Intro siempre empieza una línea nueva (las líneas ya no se quedan pegadas).",
     "**Páginas de «ancho completo» en el móvil**: el texto usa todo el ancho de la pantalla, con los márgenes normales, en lugar de quedarse en una columna estrecha.",
     "**El calendario del móvil, ordenado**: el campo para añadir ya no aparece en medio del mes, entre las semanas. El mes es solo la cuadrícula y, debajo, va el día elegido de arriba abajo: su nombre y lo que llevas hecho, el campo «Añadir a…» y sus tareas. Si ninguna tiene hora, no queda un hueco a la izquierda.",
     "**Calendario**: las tareas que se repiten y aún no tocan vuelven a enseñar su símbolo de repetir."
    ]
   }
  ]
 },
 {
  "v": "2.3.0",
  "p": "1.1",
  "date": "2026-12-13",
  "summary": "WHIDER 1.1: widget para el móvil, seguimiento de lo que completas, el calendario con todas tus tareas a la vista, más funciones en cada tarea, copiar y pegar en el Cuaderno y unos ajustes más completos.",
  "groups": [
   {
    "t": "Novedades",
    "items": [
     "**Widget para la pantalla de inicio** (Android): tus tareas de hoy y las vencidas, con cuántas llevas hechas, y un toque en su círculo las completa sin abrir la app. Toca su nombre para abrirla y «+» para añadir una para hoy; se adapta a su tamaño y al tema claro u oscuro, y en Ajustes → Widget eliges si enseña también las de los próximos días y las ya hechas. Al mantener pulsado el icono de WHIDER: nueva tarea, Hoy, Calendario y Cuaderno.",
     "**Seguimiento de lo completado**: Tareas → Completadas enseña cuántas tareas completas cada día y cada semana, con tu objetivo diario, tu racha y cómo vas respecto a la semana pasada. También puedes buscar en ellas y ver los datos en una tabla; el objetivo diario se cambia en Ajustes → Seguimiento.",
     "**El calendario, con todas tus tareas a la vista**: los días del mes crecen para enseñar sus tareas en lugar de esconderlas tras «+N más», y las de cada día van juntas en una fila «↻ Cada día» con cuántas llevas hechas, que se despliega con un toque. En Ajustes → Calendario eliges si van agrupadas, una a una u ocultas, y con qué vista se abre el calendario en el móvil.",
     "**Más funciones en cada tarea**: desde el botón derecho o el «⋯» de su ficha puedes duplicarla, hacer que se repita, añadirle una subtarea, copiar su texto, compartirla o convertirla en una página del Cuaderno.",
     "**Copiar y pegar en el Cuaderno**: selecciona varios bloques para copiarlos, cortarlos, duplicarlos o borrarlos de una vez, y pégalos en otra página o en otra app. Lo que pegas de otras apps conserva sus listas, tablas y enlaces (Ctrl Mayús V pega solo el texto) y cada página tiene buscar y reemplazar (Ctrl F). En el móvil, con ⋮⋮ en la barra del teclado.",
     "**Ajustes más completos**: con buscador, en dos columnas en el ordenador y centrados en el móvil, y con páginas nuevas para Tareas, Calendario, Cuaderno, Seguimiento, Inicio y, en Android, el widget."
    ]
   },
   {
    "t": "Mejoras",
    "items": [
     "**Tareas a tu manera**: agrúpalas por fecha, prioridad o categoría (o sin agrupar), oculta las completadas y elige si una tarea nueva sin fecha es para hoy.",
     "**Inicio a tu manera**: elige qué secciones ves al abrir, como las tareas de cada día aparte o las hechas hoy.",
     "**Cuaderno**: la letra, el ancho y el tamaño del texto de las páginas nuevas, y el corrector ortográfico, en Ajustes → Cuaderno."
    ]
   }
  ]
 },
 {
  "v": "2.2.4",
  "p": "1.0.2",
  "date": "2026-11-30",
  "summary": "WHIDER 1.0.2: la misma página del Cuaderno, editable desde todos tus dispositivos; tablas con cuentas y deshacer.",
  "groups": [
   {
    "t": "Correcciones",
    "items": [
     "**Editar la misma página en el móvil y en el ordenador**: con una página abierta en un dispositivo, al ir a otra sección y volver, ese dispositivo guardaba su copia vieja encima de lo que se había escrito en el otro (y lo deshacía en los dos). Ahora solo se guarda lo que cambias en cada dispositivo y lo demás llega solo. Actualiza WHIDER en todos tus dispositivos.",
     "Al volver a la app, el Cuaderno comprueba siempre la nube, y con el Cuaderno abierto, cada minuto."
    ]
   },
   {
    "t": "Mejoras",
    "items": [
     "**Sincronización a la vista**: en cada página se ve si todo está en la nube, si falta algo por subir o si ha fallado algo; al tocarlo, «Sincronizar ahora», «Volver a traer todo», tu cuenta y la versión de la app.",
     "**Deshacer y rehacer** (Ctrl Z, Ctrl Y): paso a paso, también en las tablas y sin el cursor en el texto. En el móvil, «Deshacer» y «Rehacer» en la barra del teclado; al borrar un bloque, «Deshacer» en el aviso.",
     "**Tablas con cuentas**: fila de totales (suma, promedio, mínimo, máximo), fórmulas con «=» (=B2-C2, =SUMA(B2:B9)…), insertar, mover, ordenar, vaciar y borrar filas y columnas, pegar celdas de una hoja de cálculo y «/cuentas» para una tabla de ingresos, gastos y saldo. Las bases de datos suman solas sus columnas de números."
    ]
   }
  ]
 },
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
