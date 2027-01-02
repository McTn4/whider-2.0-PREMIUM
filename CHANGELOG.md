# Novedades de WHIDER

Todas las versiones, de la más reciente a la más antigua. El formato sigue
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y la numeración, [versionado semántico](https://semver.org/lang/es/):
`MAYOR.MENOR.PARCHE`, con `-beta.N` para las versiones de prueba.

Este archivo es la fuente de las notas que enseña la app (Ajustes → Ayuda → Novedades) y de cada publicación en GitHub.
Las secciones «Novedades», «Mejoras», «Correcciones» y «Seguridad» se ven en la app; «Para desarrolladores», solo aquí.
Cómo publicar una versión: [docs/PUBLICAR-UNA-VERSION.md](docs/PUBLICAR-UNA-VERSION.md).
Cada versión tiene además su número público, uno solo: 1.0, 2.0, 3.0… Es el que se ve en la app, en la web, en Google
Play y en el nombre de cada publicación. «WHIDER 1.0» es la 2.3.3 y sus correcciones (2.3.4…); a Google Play va
siempre la última. Antes, la 2.2.2 se publicó como «WHIDER 1.0» y de la 2.2.3 a la 2.3.2 como «1.0.1»… «1.1.2».

## [Sin publicar]

### Novedades

- **La hora, con el selector de WHIDER**: al ponerle hora a una tarea eliges entre las horas del día y los minutos de cinco en
  cinco, o la escribes. Señala las horas en las que ya tienes algo y dice cuánto falta.
- **Haciendo**: pulsa ▶ en una tarea y WHIDER dice «Haciendo» y cuenta el tiempo. El contador está en su fila y arriba, en
  todas las secciones. Lo pausas y sigues cuando quieras, y al completarla queda cuánto le has dedicado.
- **El recuento del día, en Inicio**: cuántas llevas, cuántas te quedan y de qué importancia, lo que va con retraso y la
  semana, de un vistazo.
- **Personas, en una sola lista**: contactos, equipos y mensajes juntos, con buscador y filtros. Las solicitudes salen
  arriba, y «Añadir» reúne tu código, tu QR y el código de otra persona.
- **Claude, desde Ajustes**: en **Ajustes → Claude** («Apps conectadas») están los pasos para conectar WHIDER con
  Claude, la dirección del conector para copiar y un botón que abre Claude. Ahí ves si Claude está conectado, desde
  cuándo y cuándo lo usó por última vez, y lo desconectas al momento (o quitas solo una conexión si tienes varias, por
  ejemplo Claude y Claude Code). Necesita una cuenta de WHIDER.

### Para desarrolladores

- Lo nuevo de la 2.0 está en la app, apagado (`W.Next.on()`, en `js/core/next.js`), y se ve antes de tiempo en `/app?v=2`.
  Qué trae, cómo se guarda y qué hacer el día que salga: [`docs/VERSION-2.0.md`](docs/VERSION-2.0.md). Con `WHIDER_NEXT=1`
  delante, las pruebas miran la app así.
- Ajustes → Claude (`js/core/claude.js` y `claudePage` en `js/screens/settings.js`) solo se enseña desde WHIDER 2.0
  (`W.Claude.available()`); `WHIDER_CONFIG.claude` la enseña (`true`) o la quita (`false`) en cualquier versión. En la
  1.0 y en sus correcciones no aparece, aunque el conector de Claude funciona igual.
- Al publicar esta versión, la privacidad (`privacidad/`, `privacy/`) y la página de permiso (`conectar/`, el texto
  `revoke`) vuelven a nombrar Ajustes → Claude: cómo quedan está en un comentario junto a cada texto, y
  `tests/unit/versiones.test.js` falla hasta que estén.
- El servidor apunta cada conexión en `users/{uid}/conexiones/claude` (`servidor/conexion.js`) y antes de cada uso
  comprueba que sigue ahí; eliminar la cuenta borra también ese documento. Pruebas: `tests/e2e/claude-ajustes.js`
  (grupo `nube`, también que en la 1.0 no aparece) y las unitarias `claude-oauth` y `claude-mcp`.

## [2.3.11] · 2027-01-02

Correcciones de WHIDER 1.0: en el iPhone, entrar con tu cuenta ya no se queda a medias y los toques no se pierden. En los
chats, los mensajes que llegan al entrar se ven enseguida.

### Correcciones

- **Al entrar con tu cuenta en el iPhone o el iPad**, a veces WHIDER se quedaba sin conexión aunque la hubiera, y no se entraba o
  tardaba más de un minuto. Pasaba con otra pestaña de WHIDER abierta en Safari, y también desde el icono.
- **Un mensaje que llegaba justo al abrir un chat**, o al volver la conexión, podía no verse hasta entrar otra vez en él.
- **La presentación** («Tu perfil») podía salir encima de la tarea que estabas escribiendo: al entrar en otro dispositivo sin
  haberla hecho, cuando la conexión va lenta. Ahora espera a la próxima vez que abras WHIDER, o a que abras una invitación.
- **En el iPhone y el iPad, un toque podía no hacer nada** si en ese instante llegaba un cambio: de otro de tus dispositivos, un
  mensaje, una foto o un aviso. Y en cualquier móvil, al deslizar una tarea para completarla, el gesto se cortaba. Ahora lo que
  llega espera a que levantes el dedo.
- **El primer toque después de abrir WHIDER** podía llegar tarde, o no hacer nada, en un iPhone lento o muy ocupado. La app
  preparaba el sonido justo al poner el dedo; ahora lo hace después.
- **En el iPhone y el iPad, un toque lento** podía no hacer nada en los botones de la web, como «Abrir WHIDER» o los de una
  invitación, y en una foto que se toca, como la del perfil, sacaba el menú de Safari. Ahora responden siempre.

### Para desarrolladores

- El sonido (`AudioContext`) se crea detrás del primer clic, no al poner el dedo (`js/core/audio.js`). Pruebas: `sonido` y, en
  el iPhone simulado, `test0Primero`.
- Los botones de la web (`.btn`) llevan `-webkit-touch-callout`, `user-select` y `-webkit-user-drag` en `none`. Medido en el iPhone
  simulado (`test0Enlace`): con el dedo en un enlace, Safari le quita el toque a la página a los 160 ms, para su vista previa; sin
  ella, elige el texto (a partir de 500 ms, y la vez siguiente desde los 200) o arrastra el enlace (a partir de 650). En la app, donde
  el texto no se elige, lo primero va en `button`, por las fotos. Prueba: `toque-lento` (unitaria).
- El service worker lo pone y lo quita `W.Offline` (`js/core/offline.js`): en el iPhone y el iPad, solo con la cuenta dentro. Mientras
  se entraba, el iPhone podía dormirlo con la página que lo llevaba (otra pestaña, o la de `entrar/`), y todo lo que piden las demás
  pasa por él. Pruebas: `iphone-sin-conexion` y, en el iPhone simulado, `test0Vuelta` y `test0VueltaIcono`.
- Los servidores de las pruebas (`serve.py` y `tools/servir-web.py`) admiten 512 conexiones en espera, no 5: al abrir muchas
  páginas a la vez, alguna tardaba más de 12 segundos en cargar y su prueba fallaba en GitHub.
- `W.Live.watch` da en `docs`, el segundo argumento, los documentos nuevos o cambiados de una consulta. `snap.docChanges()`
  se dejaba los que Firestore había dado antes «de la memoria». Pruebas: `escuchas` (unitaria) y `tiempo-real`.

## [2.3.10] · 2026-12-31

WHIDER 1.0 estrena dirección, whider.com. Además, entrar con tu cuenta te dice mejor qué hacer si algo falla y, en el
ordenador, los ajustes se abren a ventana completa.

### Correcciones

- **WHIDER está en whider.com**: la web, las invitaciones y los códigos QR. Entra con la misma cuenta y tendrás lo mismo. La
  dirección de antes y los enlaces que ya enviaste siguen funcionando.
- **En el ordenador, Ajustes ocupa toda la ventana** y empieza con todos los apartados a la vista.
- **Si no se puede entrar con Google desde la app de Android**, WHIDER te dice qué hacer y te deja entrar desde el
  navegador, en lugar de enseñar un mensaje técnico. Cerrar la lista de cuentas ya no sale como un error.
- **En el móvil, la web solo ofrece la versión de tu dispositivo**: si eliges la de Windows, macOS o Linux, te dice que no es
  compatible y dónde descargarla.

### Para desarrolladores

- `links.base` es `https://whider.com` y `links.old`, las direcciones de antes. `vercel.json` lleva de la antigua a la nueva la
  portada, las invitaciones y las páginas legales; `/app`, `/entrar/`, `/api/` y los archivos siguen respondiendo en la
  antigua, que es la de las apps ya instaladas ([`docs/DOMINIO.md`](docs/DOMINIO.md)). En Android abren la app los enlaces de las dos.
- Los errores del acceso ya no nombran Firebase ni enseñan códigos: el detalle técnico queda en Ajustes → Ayuda → Errores
  recientes. `[16] Cancelled by user` se trata como lo que es, haber cerrado la lista de cuentas.
- `/cuenta/`: la página de los enlaces de los correos de la cuenta (contraseña nueva, confirmar el correo). Se activa en Firebase,
  igual que el dominio y el texto de los correos: [`docs/CORREOS-DE-LA-CUENTA.md`](docs/CORREOS-DE-LA-CUENTA.md). Prueba: `correo-cuenta`.
- `sitio/descargas.js` reconoce también las tabletas Android con «Sitio de ordenador», y en un móvil quita la dirección de los
  instaladores de ordenador.

## [2.3.9] · 2026-12-26

Corrección de WHIDER 1.0 para el móvil: un toque vuelve a ser solo un toque, aunque justo entonces llegue algo nuevo.

### Correcciones

- **En el móvil, al tocar una tarea** justo cuando llega un cambio de otro dispositivo o de tu equipo, la tarea se abre y
  nada más. WHIDER se ponía además a elegir varias tareas, como si la hubieras mantenido pulsada.
- **En un chat, si llega un mensaje mientras tocas otro** o deslizas para leer, ya no se abre solo su menú. Y si lo
  mantienes pulsado, el menú sale a su lado.

### Para desarrolladores

- Lo que se cuenta al mantener pulsado (`js/ui/taskcard.js` y `js/screens/chats.js`) se para también con `touchmove`,
  `touchend` y `touchcancel`. Si la pantalla se redibuja con el dedo puesto, los avisos «pointer» dejan de llegar a lo que
  se tocó; los «touch» le siguen llegando. Prueba: `mantener-pulsado`.
- La prueba de Android lee la copia guardada cuando está escrita del todo, y si el panel de avisos del teléfono se lleva el
  último toque, lo cierra y toca otra vez.

## [2.3.8] · 2026-12-26

Últimas correcciones de WHIDER 1.0: cambios del Cuaderno que se quedaban en un dispositivo, el chat de un equipo cuando
entra o sale alguien, clics que se perdían en el ordenador y el menú de los mensajes en el iPhone.

### Correcciones

- **En el Cuaderno, lo que cambias mientras se guarda o llega otra cosa** llega siempre a tus otros dispositivos y a tu
  equipo: un nombre, un icono, una celda de una base de datos, un borrado. A veces se quedaba en un solo dispositivo hasta
  el siguiente cambio, y la app decía «Sincronizado».
- **Quien entra en un equipo que ya tiene chat** puede abrirlo y recibe los mensajes. Antes salía «No se pudo abrir el
  chat» hasta que alguien que ya estaba lo abría desde el equipo.
- **Un chat que ocultas** vuelve a la lista en cuanto hay un mensaje nuevo. Antes no volvía nunca, y lo que te escribían
  no salía en ningún sitio.
- **En el móvil, al volver a la lista de chats**, lo que llega al chat que acabas de cerrar sale como sin leer y te avisa.
  Antes se daba por leído.
- **En el ordenador, un clic ya no se pierde** si llega un cambio de otro dispositivo o de tu equipo mientras pulsas. Pasaba
  en las bases de datos, en la ficha de una fila y al elegir varias tareas.
- **En el iPhone, el menú de un mensaje** sale al mantenerlo pulsado aunque muevas un poco el dedo.
- **Al volver a entrar en un equipo**, sus páginas llegan con su contenido. Salían vacías hasta que abrías cada una.
- **Las tareas que mandas al archivo** llegan todas a tus otros dispositivos, también si archivas dos veces seguidas y
  cierras WHIDER enseguida.

### Seguridad

- **Al salir de un equipo**, deja de llegarte lo que se escribe en su chat. Antes te seguían llegando los mensajes, con su
  aviso.
- **Al cerrar la sesión con WHIDER abierta en varias pestañas**, no queda nada de tu cuenta en el navegador. A veces, otra
  pestaña volvía a guardar los chats.

### Para desarrolladores

- Al terminar una subida solo se quita la marca «por subir» de lo que iba en ella (`syncScope` en `js/core/pagesync.js`,
  `archiveRemote` en `js/core/sync.js`): lo que ha cambiado mientras tanto sigue por subir. Lo comprueban
  `cuaderno-dispositivos` y `muchos-datos`, que frenan la subida y cambian algo más.
- Lo que se redibuja solo (cuando llega un cambio) pasa por `W.UI.afterPress(fn)`, con una función con nombre: si el botón
  del ratón está pulsado, espera a que el clic llegue. Lo comprueba `tests/e2e/a-medias.js` pulsando cada botón.
- `Chat.syncTeam(id, equipo)` deja en el chat de un equipo a las mismas personas que en el equipo. Las reglas solo dejan
  cambiarlo a quien ya está en el chat: lo hace quien sale y, cuando entra alguien, cualquiera de los demás en cuanto su
  WHIDER se entera (`People.seen`). Prueba: `personas-sin-red`.
- En los ajustes de cada chat, `hidden` es ahora el último mensaje que había al ocultarlo (antes, `true`): el chat está oculto
  mientras no haya otro posterior.
- `State.signedOut()` dice si la sesión se ha cerrado en otra pestaña: lo que cada módulo guarda aparte (chats, personas,
  qué se ha visto del Cuaderno) no se guarda entonces. `State.forgetAside()` lo borra al cerrar la sesión y al abrir la app
  sin cuenta.

## [2.3.7] · 2026-12-26

WHIDER 1.0 estrena sus normas de uso: qué no está permitido al escribir o compartir algo con otras personas, y qué pasa
si alguien no las cumple.

### Seguridad

- **Normas de uso**: dicen qué no se puede escribir ni compartir en los chats, en los equipos y en tu perfil, y qué se
  hace con lo que se denuncia. Se aceptan al entrar con tu cuenta y al activar Personas, y las tienes siempre en
  Ajustes → Privacidad.
- **Denunciar o bloquear a quien no conoces**: también a quien te envía una solicitud, desde «⋯», y a quien está en uno
  de tus equipos, tocando su nombre.

### Correcciones

- **Las solicitudes, en el móvil**, se leen enteras: el nombre salía partido en trozos y debajo de los botones.
- **Con WHIDER en inglés**, la política de privacidad completa se abre en inglés.
- **En el móvil, la vista «Lista» de una base de datos** enseña el nombre de cada fila: con varias propiedades se quedaba
  en una letra. Ahora las propiedades van debajo.
- **Bases de datos con textos largos**: en la tabla, una nota larga ya no ensancha todas las columnas; hacía falta
  desplazarse varias pantallas para ver la segunda. Y en el tablero, la galería y la ficha, las etiquetas y los enlaces ya no
  se salen de su sitio.
- **En la galería**, la portada ocupa toda la tarjeta también en móviles que no han actualizado su navegador.
- **Una página o una tarea compartida en un chat** se lee entera en el móvil, con su botón debajo. El título se quedaba en
  una columna de tres letras.
- **Con la letra más grande en un móvil pequeño** caben las cuatro opciones de prioridad de una tarea y el nombre del chat.
  La última opción quedaba cortada.
- **La papelera del Cuaderno** deja sitio al nombre de cada página en el móvil: sus botones quedan debajo.
- **Un enlace o un nombre largo sin espacios** ya no se sale de los avisos, de los menús ni de las horas del calendario.
- **El editor de filtros y «Nueva tarea»** dicen «Categorías» y «Sin categoría», como el resto de la app.
- **En los equipos y en sus chats**, quien no es contacto tuyo sale con su inicial, no con un «?».
- **Al estrechar la ventana o girar una tableta** con una página del Cuaderno, un chat o los ajustes abiertos, la pantalla se
  adapta. Se quedaba a medias, casi sin sitio para lo que estabas viendo.

### Para desarrolladores

- Las normas están en la app (`W.RULES_HTML`, en `js/screens/settings.js`, con su inglés en `js/i18n/en.js`) y en la web
  (`normas/` y `terms/`). Tienen que decir lo mismo: lo comprueba `tests/unit/normas.test.js`.
- Cómo se revisan las denuncias, cómo se borra un mensaje para todos y cómo se cierra una cuenta está en
  [docs/SEGURIDAD.md](docs/SEGURIDAD.md#moderación-denuncias).
- `W.Legal.rules()` y `W.Legal.privacy()` dan el enlace que abre cada texto dentro de la app, para ponerlo en una frase
  con `W.tp`.

## [2.3.6] · 2026-12-26

Más correcciones para WHIDER 1.0, casi todas en el Cuaderno: duplicar páginas, buscar, las bases de datos, los cambios a
la vez en dos dispositivos y escribir en el iPhone.

### Correcciones

- **Al duplicar una página**, la copia lleva sus propias subpáginas y bases de datos. Antes enseñaba las de la
  original, y lo que cambiabas o borrabas en la copia se cambiaba o se borraba también en ella.
- **Si cambias el Cuaderno en dos dispositivos a la vez**, ninguna página se queda sin sitio. Podía pasar al mover dos
  páginas, cada una dentro de la otra, o al añadir una dentro de otra que se estaba borrando. Y vaciar la papelera ya
  no se lleva lo que añadiste desde otro dispositivo.
- **Buscar** encuentra también lo escrito en las tablas del Cuaderno y las opciones de tus bases de datos, como «En
  curso». Dentro de una página te lleva hasta la palabra, reemplaza también en las tablas y, en el móvil, su campo ya
  no se encoge.
- **Al cambiar el tipo de una columna o quitar una opción** en una base de datos, WHIDER pregunta antes si algo se va
  a perder, y en cuántas filas. Lo que se puede pasar al tipo nuevo, se pasa. Antes se borraba sin decir nada.
- **Al mover una tarjeta del tablero** que tiene varias opciones, solo cambia la de su columna. Antes se borraban las
  demás.
- **«Persona», en las bases de datos de un equipo**, enseña a todos a quien has puesto. Si te ponías tú, cada persona
  del equipo se veía a sí misma.
- **Los filtros de las bases de datos** por «Creada» y «Editada» ya funcionan. Y si añades una fila que el filtro no
  deja ver, se abre: antes parecía que no se había creado.
- **Más detalles de las bases de datos**: la galería enseña también las fotos añadidas desde el dispositivo, el
  calendario empieza la semana el día que dicen tus ajustes y, al ordenar, las tildes no cuentan y las filas vacías
  van al final.
- **Al convertir un texto en subpágina o en tarea** no se pierde nada: lo que no cabe en el título, y los enlaces, se
  quedan en la página.
- **En el iPhone**, la página ya no se amplía al tocar un campo de letra pequeña, como las notas de una tarea, una
  celda de una tabla o un código.
- **Al salir del Cuaderno** se cierran «Buscar en la página», la selección y la barra de formato, que se quedaban
  encima de Inicio, Tareas y Calendario. En el móvil, Atrás las cierra antes de salir de la página.
- **Si el navegador traduce WHIDER**, lo que tienes escrito en el Cuaderno ya no se cambia por su traducción al seguir
  escribiendo: los títulos, los párrafos y las tablas se quedan en tu idioma.
- **Con «Reducir movimiento»**, los menús «/» y «@» del Cuaderno ya no tapan en el móvil la línea que escribes, y la
  barra de arriba del ordenador se ajusta bien al ancho de la ventana.
- **El nombre de una base de datos** que has puesto en una página se guarda mientras lo escribes. Antes se perdía si
  cerrabas WHIDER sin salir de él.

### Para desarrolladores

- La página madre se pide con `Pages.above(m)`, no con `m.parent`: puede no existir ya, estar en la papelera o contenerse
  en círculo si dos dispositivos las movieron a la vez.
- En una base de datos, lo que hay en una celda se lee con `Pages.propValue(fila, propiedad)`, no con `fila.props`: no
  cuenta las opciones que ya no existen y, en un equipo, el «yo» (`me`) de versiones anteriores es quien creó la fila.
  Ahora, en un equipo, «yo» se guarda con el identificador de la cuenta.
- Una pantalla puede tener `leave()`: `Router.go` la llama al cambiar de sección, para cerrar lo que flote encima.
- En el iPhone, un campo con letra de menos de 16 px amplía la página al tocarlo: las medidas mínimas están en
  `css/components.css` y `css/cuaderno.css` (`.ios[data-layout="mobile"]`), y `iphone-con-teclado` repasa los campos
  de toda la app.
- Los campos `contenteditable` del Cuaderno llevan `translate="no"`: el traductor del navegador cambia el texto de la
  página, y al escribir se guardaría la traducción. Un campo editable nuevo lo necesita también.
- Con el movimiento reducido, `css/tokens.css` quita las transiciones (`transition: none`) en lugar de dejarlas casi a
  cero: con 0,01 ms, lo que se medía justo después de un cambio aún tenía la medida anterior.

## [2.3.5] · 2026-12-25

Los últimos detalles de WHIDER 1.0: el iPhone, los chats y los equipos, el Cuaderno, lo que pasa cuando falla la conexión
y eliminar la cuenta.

### Correcciones

- **Al eliminar la cuenta** se borra de verdad todo lo tuyo, también lo archivado y a quién habías bloqueado, y tus
  otros dispositivos se vacían solos. Si la nube no responde, la app lo dice y la cuenta y tus datos siguen como
  estaban.
- **Lo que editas o borras en un chat, y las reacciones**, llega a todos, también a quien ya tenía el mensaje. Si no
  se puede, la app lo dice y el mensaje se queda como estaba.
- **Los mensajes que no salen** se quedan en su chat, aunque cierres la app, hasta que los envías o los eliminas. Y si
  el reloj de alguien va adelantado, las respuestas ya no se pierden ni salen encima de la pregunta.
- **Al mantener pulsado un mensaje** de un chat, su menú se queda abierto. En algunos móviles se cerraba al momento, y
  no se podía responder, copiar ni borrar.
- **Al escribir en un chat** se siguen viendo los últimos mensajes. Antes, al salir el teclado quedaban detrás de él
  y, en el iPhone, la cabecera y los mensajes se iban por arriba.
- **Las páginas que compartes en un chat** llegan enteras y con su formato. Las fotos, los archivos y las subpáginas
  no van en la copia, y la app lo dice. Las de un equipo se abren directamente.
- **Bloquear y desbloquear** a alguien llega a la nube aunque lo hagas sin conexión, y también a tus otros
  dispositivos.
- **Los equipos**: salir de uno funciona también si lo creaste tú, y a quien añades a varios le llegan todos. «Añadir
  a un equipo…» encuentra los tuyos nada más abrir la app.
- **Personas, sin conexión**: si no se puede aceptar una solicitud, marcar una tarea de un equipo o unirse a él, la
  app lo dice, y lo que habías escrito sigue ahí.
- **Un Cuaderno con cientos de páginas** se sigue sincronizando. Antes dejaba de hacerlo al pasar de unas 800, y cada
  fila de una base de datos cuenta como una.
- **Si completas muchas tareas**, las más antiguas pasan solas al archivo para que todo se siga sincronizando. Lo
  archivado llega también a un dispositivo nuevo, y «Restablecer todo» lo vacía.
- **WHIDER gasta menos datos**: descarga alrededor de un tercio de lo que descargaba para tener al día tus tareas y tu
  Cuaderno.
- **Los textos, las páginas y los enlaces largos** del Cuaderno ya no se cortan. Y cuando algo no cabe (un título, un
  texto pegado, un archivo que importas), la app lo dice.
- **Al exportar a Markdown**, las bases de datos salen con sus datos y, si vuelves a importar el archivo, el código y
  las tablas quedan como estaban.
- **Las fotos y los archivos que no se pudieron subir** por la conexión se suben solos cuando vuelve, sin volver a
  abrir la app.
- **Con mala conexión**, en un dispositivo nuevo la app dice que tus datos aún no han llegado, en lugar de parecer
  vacía. Y la bienvenida ya no sale encima de lo que estés escribiendo, ni a quien ya usaba WHIDER.
- **El teclado del iPhone y el iPad** sale solo al crear una tarea, una página, una casilla o una tabla y al abrir una
  ventana para escribir. Con él abierto, todo queda a la vista: las ventanas, el campo para responder en un chat, la
  barra del Cuaderno, los menús, los avisos y lo que encuentra «Buscar en la página».
- **Intro en el teclado del iPhone** pasa siempre a la línea siguiente del Cuaderno, también desde una línea vacía o
  después de un punto: antes no hacía nada, y no se podía salir de una lista. Y Mayús + Intro vuelve a poner un salto
  de línea en Safari, en el Mac o con un teclado conectado al iPad.
- **El iPhone girado**: la muesca ya no tapa el principio de los mensajes de un chat, y los botones de los bordes se
  apartan de ella. Al entrar, el logotipo ya no sale aplastado.
- **Instalarla en el iPhone**: la guía dice dónde está ahora el botón de compartir de Safari y dónde buscar «Añadir a
  pantalla de inicio».
- **Desde el icono del iPhone**, al entrar en tu cuenta ya se vuelve a WHIDER con la sesión puesta: antes el botón se
  quedaba dando vueltas. «Guardar una copia» abre el menú de compartir, con «Guardar en Archivos», y las páginas que
  se abren encima de la app tienen con qué volver.
- **Las invitaciones en el iPhone**: el botón principal abre WHIDER. Antes llevaba a una app que ahí no existe, y
  Safari daba un error.
- **Los avisos en la web y en el iPhone**: WHIDER dice ahora cuándo pueden llegar (mientras está abierta y, en un
  móvil, mientras está en pantalla). Con la app de Android o la del ordenador llegan también con ella cerrada.
- **Las notificaciones en Safari**: Inicio y Ajustes → Avisos se enteran en cuanto las permites. Y si están bloqueadas
  en un ordenador, Ajustes → Avisos dice dónde se activan.
- **Desde Instagram, TikTok y otras apps**: la pantalla para entrar avisa de que Google puede no dejarte entrar desde
  su navegador, y te da el enlace para seguir en Safari o Chrome.
- **Los enlaces del Cuaderno** se abren al tocarlos en el móvil; para cambiar su texto, mantenlos pulsados. En el
  ordenador siguen abriéndose con Ctrl + clic, y ahora la app lo dice.
- **Al copiar**, la app dice siempre si no ha podido. Y en la app de Android, «Pegar debajo» pone también lo que hayas
  copiado en otra app.
- **En los móviles Android que llevan años sin actualizarse**, las pantallas salen en su sitio y puedes entrar en tu
  cuenta. Si el móvil es aún más antiguo, la app dice qué hay que actualizar.
- **Las copias en Android 9 y anteriores**: la app ya no ofrece la copia automática, que ahí no se llegaba a hacer, y
  «Guardar una copia» cuenta como hecha solo si la guardas.
- **Los botones de arriba en el ordenador** («Nueva tarea», buscar, las secciones…) responden siempre al primer clic,
  también si en ese momento llega un cambio de otro dispositivo.
- **Lo que estás escribiendo**: «Nueva tarea» y «Enviar comentarios» preguntan antes de cerrarse si hay algo escrito,
  como ya hacía el editor.
- **Los botones y los títulos que quedaban cortados o tapados** se ven enteros: al elegir varias tareas, en las
  plantillas de una página en blanco, en «Nueva tarea», en las vistas de una base de datos, al enviar comentarios y,
  en el móvil, en algunas páginas de Ajustes.
- **Las horas de los chats** siguen el formato que elijas en Ajustes, de 12 o de 24 horas.
- **Con el teclado**: al abrir una ventana, el tabulador e Intro actúan en ella y no en lo que hay detrás, y al
  cerrarla sigues donde estabas. También en la pantalla para entrar y en la bienvenida.
- **Con el alto contraste de Windows** se ven los interruptores, las casillas, las barras del seguimiento, qué está
  elegido y en qué campo estás escribiendo.
- **Con un lector de pantalla**, el campo para añadir una tarea en el calendario dice de qué día es, los menús dicen
  qué opción está puesta y, con una ventana abierta, ya no se lee lo que queda detrás. En el iPhone, VoiceOver
  encuentra en su sitio las cuatro secciones de la barra de abajo.
- **Traer tus datos de otras apps**: los pasos de Google Calendar, Outlook, Todoist y el Calendario de Apple coinciden
  con los menús que tienen ahora.

### Para desarrolladores

- Eliminar la cuenta, la nube cuando no contesta, Personas y los chats sin conexión, lo que cabe en la nube y los
  límites del Cuaderno: cómo está hecho cada cosa está en `docs/DESARROLLO.md`, apartado 5. Las reglas de Firestore no
  cambian. En un chat hay dos campos nuevos, `changes` (qué mensajes han cambiado) y, en un mensaje, `t` (la hora de
  quien escribe, si su reloj va adelantado); las versiones anteriores no los miran.
- La copia de la nube va sin los campos vacíos y, si pasa de las entradas de índice que admite Firestore, lo que más
  ocupa va junto en un texto (`pack`). De los cambios se escucha solo lo que es nuevo. `docs/COSTES.md` dice cuánto se
  descarga y cuántas personas caben en el plan gratuito.
- Un menú abierto con el dedo puesto (`js/ui/menu.js`) no hace caso de lo que llega de ese mismo toque: el
  `contextmenu` tardío de Android 9 y anteriores, o el clic al soltar del iPhone.
- Pruebas nuevas: `cuaderno-limites` y `mantener-pulsado` (grupo `app`), `nube-limite`, `personas-sin-red`,
  `muchos-datos` y `compartir-pagina` (grupo `nube`) y la unitaria `cuaderno-textos`. `eliminar-cuenta`, `comunidad` y
  `detalles` comprueban más cosas.
- El teclado: iOS solo lo saca si el cursor se pone durante el propio toque. `U.focusLater()` lo pone ya en un campo que no
  se ve y, al terminar la animación, lo pasa al de verdad; `U.holdKeyboard()` hace lo mismo cuando la pantalla se vuelve a
  dibujar. En el resto de dispositivos no cambia nada. Prueba nueva: `teclado-iphone`.
- iOS no encoge la página al sacar el teclado: la tapa y la sube. `getBoundingClientRect` empieza entonces en lo que se ve y
  `position: fixed`, donde empezaba la página: `W.Layout.rect()` da cualquier sitio en las medidas de lo fijo y
  `W.Layout.viewport()`, lo que queda a la vista. No siempre la sube: `aboveKeyboard()` (`js/ui/layout.js`) coloca las
  ventanas en lo que queda libre (`--kb-top`, `--kb-below`). Prueba nueva: `iphone-con-teclado`.
- Desde el icono del iPhone, la ventana de Firebase no le devolvía la sesión a la app (comprobado en iOS 26.5): se entra en
  `entrar/`, que se la pasa con un mensaje (`Auth.pageSignIn`). Con `ownAuthDomain` se entraría en la misma ventana;
  «Comprobar el acceso» (`acceso.yml`) dice qué proveedores aceptan ya esa dirección.
- Desde el icono del iPhone no hay pestañas: lo que se abre de la propia web queda encima de la app, a pantalla completa y
  sin nada con que cerrarlo. `U.download()` guarda con el menú de compartir y `sitio/volver.js` pone el botón para volver.
  El service worker guarda esas páginas y, si falta alguna, lleva a `/app`.
- El teclado del iPhone marca Mayús en su Intro cuando va a poner una mayúscula: `W.UI.shiftEnter(e)` dice si es Mayús +
  Intro de verdad, y `W.UI.lineBreak()` pone el salto de línea, que Safari trata como un párrafo nuevo.
- Lo que se pone delante (hojas, menús, diálogos, acceso y bienvenida) llama a `W.UI.cover()`: el foco entra, no sale
  (`keepInside`), vuelve adonde estaba (`trail`) y lo de detrás lleva `aria-hidden`. Una hoja con texto por guardar pasa
  `guard` y `discard` a `Sheet.open`. Lo que se vuelve a dibujar solo espera a que se suelte el ratón (`afterPress`).
  Prueba nueva: `foco`.
- Copiar pasa siempre por `W.UI.copyText()` (`U.copy()` por debajo), que dice si se ha podido. La vista web de Android
  no deja leer el portapapeles desde la página: lo lee la app (`WhiderAndroid.clipboard()`). Pruebas nuevas: `copiar` y
  `enlaces`.
- La vista web de un móvil Android puede ser de hace años. `js/` y `sitio/` se quedan en ES2018 (lo vigila eslint), el
  CSS no usa `inset`. Al final de `components.css` y de `desktop.css` hay un repuesto para los navegadores sin `gap` en
  las cajas flexibles, sin `min()` y sin `translate`: quien añada una fila con `gap` tiene que ponerla también ahí. La
  biblioteca de Firebase se empaqueta para ES2018 y sin necesitar `BigInt` (`tools/firebase-bundle/bigint.js`): se
  puede entrar desde Chromium 61. Prueba nueva: `navegadores`.
- `WhiderAndroid.canBackup()` dice si el móvil deja guardar en Descargas sin preguntar (Android 10 o posterior). Si no,
  la app pregunta dónde y avisa a la web con `U.onSaved()` de si se ha guardado.
- El alto contraste de Windows quita fondos y sombras: lo que solo se distingue por ellos se define también al final de
  `components.css`, en `@media (forced-colors: active)`. Lo comprueba `accesibilidad`.
- `W.Notify.only()` dice cuándo puede avisar WHIDER donde se está usando. Al pedir permiso vale lo que diga el propio
  permiso: Safari lo cambia y puede no contestar. Prueba nueva: `avisos-permiso`.
- Los márgenes de los lados (`--safe-l`, `--safe-r`) van en `.stage` y en lo que se coloca encima sin pasar por él: la
  conversación, los ajustes, la barra de selección, la del teclado y el buscador de la página. Prueba nueva: `muesca`.
- macOS 15 quitó «clic derecho → Abrir» para las apps sin certificar: la portada, el README y las notas de cada publicación
  llevan a Ajustes del Sistema → Privacidad y seguridad → «Abrir igualmente».
- Los textos que se leen antes de entrar (la portada, la ayuda y la ficha de Google Play) ya no nombran Apple: su botón no
  sale mientras no esté configurado en Firebase. `docs/CONFIGURAR-CUENTAS.md` dice dónde ponerlo cuando lo esté.
- La portada en inglés enseña la app en inglés (`tools/capturas/portada.js` hace las capturas en los dos idiomas) y dice
  que se abre en el idioma del dispositivo, como hace desde la 2.3.4.
- Pruebas nuevas en GitHub: «Probar en Mac y iPhone» (`mac.yml`, `tests/mac/`) usa WHIDER en el Safari del Mac y en un
  iPhone simulado (con el iOS más nuevo o, si se pide, con iOS 18), y abre la app recién descargada en un Mac; «Probar
  la actualización del ordenador» (`actualizacion.yml`) instala la versión anterior y espera a que se ponga al día con
  la publicada. «Probar en Android» comprueba además la cámara dentro de la pantalla y que no se pierda ninguna letra, y
  prueba la app en teléfonos con versiones anteriores de Android (parte `antiguo`).

## [2.3.4] · 2026-12-23

Correcciones de WHIDER 1.0, después de revisarla entera: tus datos, mejor protegidos, y muchos detalles que ya no fallan.

### Correcciones

- **Lo que escribes no se pierde**: lo que tengas a medias en Inicio, en el calendario, en tus listas, en un buscador o en
  una página sigue ahí cuando la pantalla se pone al día (al marcar otra tarea o al llegar algo de otro dispositivo) y
  cuando pasas a otro día o a otra sección. También una subtarea escrita sin pulsar Intro.
- **Lo último que haces queda guardado** en las apps de Android y de ordenador, aunque el sistema las cierre justo después
  o las quites de las recientes. Antes, al volver, podía faltar.
- **El Cuaderno en varios dispositivos**: cambiar el nombre de una página, crearla, marcarla como favorita o mandarla a la
  papelera se ve al momento en los demás, también en los enlaces a esa página, y abrirla en otro ya no le devuelve el
  nombre anterior.
- **La misma tarea en dos dispositivos**: si la tienes abierta en uno y la cambias en otro, al guardarla se queda con lo de
  los dos.
- **Varias ventanas a la vez**: con WHIDER abierta en dos pestañas o ventanas, lo que guardas en una ya no se pierde al
  guardar en la otra. Las dos se ponen al día solas.
- **Cerrar sesión sin perder nada**: antes de salir se sube lo que falte y, si algo no llega a la nube (sin conexión, por
  ejemplo), te dice qué es y eliges: volver a intentarlo, guardar una copia o cerrarla igualmente.
- **Recuperar una copia de seguridad** devuelve también lo que habías borrado después de hacerla: tareas, categorías,
  hábitos y páginas del Cuaderno.
- **Categorías en varios dispositivos**: las que creas sin conexión en cada uno se juntan, en lugar de quedarse solo las
  de uno.
- **En el móvil siempre ves lo que escribes**: en el Cuaderno, la barra de herramientas ya no tapa la línea al llegar abajo
  y, con el teléfono girado y el teclado abierto, las ventanas se recogen para dejarle sitio.
- **Los avisos en Android, a su hora**: quedan puestos en cuanto sales de la app, aunque la cierres nada más crear la tarea,
  y, si a tu teléfono le falta el permiso para que lleguen puntuales, Inicio te lo ofrece cuando tienes una tarea con
  aviso. Sin él, Android puede retrasarlos hasta una hora.
- **En Android**, guardar y exportar archivos funciona en toda la app, elegir un archivo para importar abre siempre el
  selector y, si el teléfono se queda sin espacio, lo último que escribes no se pierde.
- **El botón Atrás del navegador** vuelve a la pantalla anterior o cierra lo que tengas abierto, en lugar de sacarte de
  WHIDER.
- **Con mala conexión**, WHIDER se abre con lo que ya tiene guardado aunque el servidor no responda.
- **Un doble toque** en «Añadir» o «Guardar» ya no crea dos tareas.
- **La hora de una tarea nueva**, escrita con el teclado, se guarda tal y como la escribes.
- **Las fotos y los archivos que añades al Cuaderno** quedan siempre en su página, aunque salgas de ella, llegue algo de
  otro dispositivo o el archivo cambie mientras se preparan. Antes se podían perder. En Safari se pueden añadir también en
  una ventana privada.
- **«Deshacer» en el Cuaderno** devuelve justo lo que acabas de quitar, aunque hayas seguido escribiendo o estés ya en otra
  página.
- **Tareas dentro de una página del Cuaderno**: al crearla queda puesta en su sitio, con su categoría si escribes #trabajo,
  y sigues escribiendo debajo.
- **A la primera**: pulsar otra página, otro día o el total de una tabla mientras estás escribiendo ya no necesita dos
  clics.
- **Bases de datos del Cuaderno**: los números con decimales se guardan tal y como los escribes, y una celda se puede
  volver a dejar vacía.
- **Tareas de cada mes, el día 29, 30 o 31**: después de un mes más corto vuelven a su día.
- **Buscar sin escribir las tildes** funciona también en Completadas, en el Cuaderno y en las bases de datos.
- **Lo que compartes con WHIDER y las invitaciones** esperan a que hayas entrado y se abren después, sin tapar la
  pantalla de acceso.
- **En tu idioma desde el principio**: la primera vez, WHIDER se abre en inglés si tu dispositivo está en inglés y, si no,
  en español; también la página de las invitaciones y los correos de la cuenta. Se cambia en Ajustes → Idioma.
- **En el ordenador**, si la ventana falla, se recupera sola.
- **Más ágil**: el Cuaderno se abre en la mitad de tiempo cuando tienes cientos de páginas.

### Seguridad

- **El Cuaderno y las páginas de equipo** limpian todo lo que llega de otras personas, de una copia o de la nube antes de
  guardarlo y de enseñarlo.
- **Archivos adjuntos en el ordenador**: WHIDER reconoce más tipos de archivo que pueden instalar o ejecutar algo y no los
  abre directamente.
- **La app de Android que se descarga de la web** ya no deja leer sus datos desde un ordenador conectado por cable.

### Para desarrolladores

- **Una corrección no cambia el número público**: la 2.3.4 sigue siendo WHIDER 1.0 y la siguiente que no sea un parche es
  la 2.0 (`publicOf` en `tools/version.js`, `js/ui/whatsnew.js` y `desktop/lib/updates.js`). `latest.yml` lleva
  `releaseName` (`build.releaseInfo` en `desktop/package.json`) y los avisos hablan de «correcciones» si el número
  público es el mismo. `publicar()` no toca «Sin publicar» si la versión ya tiene su sección.
- **Varias pestañas** (`js/core/store.js`, `js/core/pages.js`): antes de guardar y al volver a la pestaña se junta lo de
  las demás con `Sync.merge` (`State.checkTabs`, `Pages.checkTabs`). `Sync.same(a, b)` compara dos versiones sin calcular
  la huella si son idénticas.
- **Repintar sin cortar a quien escribe** (`js/ui/controls.js`): `UI.keepCaret(root, paint)` repinta y devuelve el cursor a
  su campo; `UI.afterPress(fn)` espera a que se suelte el ratón (si el botón cambia entre pulsar y soltar, no hay clic).
  Lo escrito a medias está en `State.ui.drafts`, que se vacía al cerrar sesión. El calendario vuelve a abrir su campo
  con `reopen`.
- **Fichas del Cuaderno que llegan de la nube**: `Pages.applyMeta` y `Pages.forget` avisan con la razón `index`, y
  `refreshLinks()` del editor vuelve a pintar los enlaces a páginas que han cambiado. El título y el editor de tareas
  solo guardan lo que se ha cambiado en ellos.
- **Copias** (`Backup.restore`): lo que vuelve gana a su marca de borrado; nunca se borra nada. **Categorías**: marcas
  `list:<id>` y `list:*` en `sync.deleted`.
- **Cerrar sesión**: `App.logout()` sube lo pendiente (`uploadAll`) y pregunta si queda algo (`askLeave`); con la sesión
  caducada, `App.signInAgain()` no toca los datos locales.
- **HTML del Cuaderno**: `Pages.cleanBlock` limpia cada bloque con una lista de etiquetas permitidas, y la página lleva
  una Content-Security-Policy (`script-src-attr 'none'`) puesta desde el script de la cabecera: escrita en el HTML, el
  navegador deja de adelantar la descarga de los archivos.
- **Service Worker**: primero la red con un límite de tiempo y, si falla o responde con un error, la caché; la instalación
  no se da por buena si falta un archivo, y las direcciones con parámetros no llenan la caché.
- **Guardar en el disco** (`js/core/disk.js`, el primero que se carga en las apps): Chromium escribe `localStorage` con hasta
  un minuto de retraso. En Android, cada cambio va numerado al almacén de la app (`storeSetMany`) en menos de medio segundo
  y, al abrir, manda el que vaya por delante; en el ordenador se pide `session.flushStorageData()`.
- **Lo que se escribe, a la vista en el móvil**: `scroll-padding` en `.screen` aparta lo enfocado de las barras fijas (con
  `kb-editing`, de la del Cuaderno); con menos de 260 px de alto (girado y con teclado) las hojas ponen título y botones en
  una fila y los chats quitan su cabecera (`css/social.css`), y al cambiar el alto se vuelve a enseñar el campo
  (`js/ui/layout.js`). Ningún menú es más alto que la pantalla, y en la bienvenida con el móvil girado el botón para
  seguir va pegado abajo.
- **Adjuntar y deshacer en el Cuaderno**: `attachFiles` busca los bloques por su id y, si su editor ya no está, guarda en la
  página con `Pages.setBlocks(…, { reason: 'remote' })`, que también pone al día el editor que la tenga abierta.
  `ed.lastStep()` da el «Deshacer» de un aviso: ese paso y ninguno más. Con un menú o una ventana abiertos, la página no se
  vuelve a pintar.
- **Archivos elegidos**: `U.readFile` los lee enteros antes de nada. Si uno cambia después de elegirlo (pasa con los de
  Google Drive en Android), el navegador se niega a leerlo, salvo dentro de un formulario, y solo si nadie le ha preguntado
  antes el tamaño: para eso está `U.fileSize`. En el motor de Safari los adjuntos se guardan como bytes, porque su almacén
  privado no admite archivos y, si se intenta, deja de responder.
- **Avisos al salir**: `Notify.sync()` pasa las alarmas a Android en cuanto la app se oculta, sin esperar.
- **Paquete de Google Play**: lleva los dos idiomas (`bundle.language.enableSplit = false`), porque el idioma se elige dentro
  de la app y no es siempre el del teléfono. La prueba en Android 16 lo instala en trozos, como la tienda.
- **Alarmas exactas**: `Notify.exact()` y `Notify.requestExact()`; la tarjeta de Inicio se quita para siempre en ese
  dispositivo con «Cerrar» (`Tips.mark('exact')`), y Ajustes → Avisos se pone al día al volver del permiso.
- **APK de la web**: `debuggable false`. La firma es la misma.
- **Prueba en un Android 16 de verdad** (`tests/android`, flujo «Probar en Android»), con toques, el teclado y las pantallas
  del sistema. Las apps de ordenador se instalan, se abren y se cortan a la fuerza en Windows, Mac y Linux antes de
  publicarse (`desktop/scripts/probar-instalada.js`).
- **Android**: `U.saveFile` usa el puente para guardar; `pickIntent` acepta extensiones; `onRenderProcessGone` vuelve a
  crear la pantalla; el widget no avisa de lo que ya está hecho.
- **Ordenador**: Electron 45.8.2; `render-process-gone` recarga la ventana; `desktop/lib/adjuntos.js` decide qué adjuntos
  no se abren.
- **Idioma de la primera vez**: `js/core/i18n.js` (ver `docs/decisiones/0003-idiomas.md`). Las pruebas fijan `es-ES`.
- Fuera del catálogo inglés, 39 KB de notas de versiones que la app ya no enseña.
- **Rayas entre filas**: un borde de `--hair` en vez de una altura de medio píxel, que Firefox y Safari dejan en nada si la
  fila cae en una posición con decimales.
- Pruebas nuevas: `dos-pestanas`, `navegar-atras`, `sin-red`, `cuaderno-seguro`, `base-de-datos`, `android-puente`,
  `detalles`, `a-medias`, `entre-dispositivos`, `cerrar-sesion`, `compartir-e-invitar`, `idioma`, `corte-android`,
  `escritorio-corte`, `teclado-movil` y `archivo-cambiado` (extremo a extremo); `pestanas`, `copias`, `adjuntos-escritorio` y `disco` (unitarias).

## [2.3.3] · 2026-12-15

WHIDER 1.0: la versión con la que WHIDER llega a Google Play. Entrar es más rápido y solo se ofrece lo que funciona,
y la app va más ágil con muchas tareas.

### Correcciones

- **Solo los métodos de acceso que funcionan**: la pantalla para entrar comprueba qué cuentas están listas y enseña
  solo esas. Antes, «Continuar con Apple» se podía pulsar aunque Apple aún no estuviera listo y terminaba en «Este
  método de acceso no está activado en Firebase». Si un método deja de estar disponible, el mensaje lo dice claro y te
  invita a entrar con otro.
- **Entrar es más rápido**: la ventana o el navegador para entrar se abren al momento, sin esperar a que cargue el
  sistema de cuentas, que se prepara mientras eliges. La página para entrar desde la app de Android y desde el
  ordenador pesa casi cinco veces menos.
- **Si el navegador bloquea la ventana para entrar**, lo explica y basta con volver a pulsar el botón.
- **La web empieza siempre en la portada**: whider-red.vercel.app enseña qué es WHIDER y cómo descargarlo, también si
  ya la habías usado (antes saltaba directamente a la app). La app está a un toque, en «Abrir WHIDER».
- **Los avisos de versión nueva** del ordenador y de Android (instalada desde GitHub) usan el número con el que se
  publica cada versión, el mismo que ves en la app y en la web.
- **Más ágil con muchas tareas**: Inicio, el Calendario y el Cuaderno se pintan antes al cambiar de pantalla y marcar
  una tarea cuesta menos. En el móvil, la portada carga imágenes a su medida.

### Para desarrolladores

- Numeración pública: «WHIDER 1.0» es la 2.3.3 y `publicVersions` (package.json) empieza en ella; las anteriores ya no
  se enseñan en la app. Los avisos de actualización prefieren el nombre de la publicación de GitHub («WHIDER 1.0» →
  «1.0»): `releaseName()` en `desktop/lib/updates.js` y `js/ui/updates.js`.
- Acceso: `Auth.checkProviders()` pregunta a Firebase qué proveedores tiene activados (`createAuthUri`, recordado 6 h)
  y `Auth.available()` lo consulta; `Auth.preload()` y `Auth.prepareBrowser()` al abrir la pantalla; en Android,
  Microsoft y Apple abren el navegador sin esperar al SDK.
- Entrar en la misma pestaña (desactivado hasta registrar las direcciones de vuelta): `ownAuthDomain` en
  `js/config.js`; `vercel.json` sirve `/__/auth/*` y `/__/firebase/*` desde `whider.firebaseapp.com` (el Service
  Worker no los toca); en el móvil, `signInWithRedirect`; en Android, una Custom Tab (`AuthTab.java`,
  `androidx.browser:browser:1.8.0`) y `/entrar/` empieza sola. Pasos en `docs/CONFIGURAR-CUENTAS.md` → «Entrar en la
  misma pestaña».
- `js/vendor/firebase-auth.js` (115 KB; `npm run build:auth` en `tools/firebase-bundle`) para `entrar/` y la página de
  acceso del ordenador (`desktop/lib/acceso.js`).
- Rendimiento: `U.deadlineTs()` recuerda los plazos durante un minuto; `U.cmp()` en lugar de `localeCompare` para
  ordenar horas (la colación del idioma tardaba ~20 ms la primera vez); Inicio ordena con las claves calculadas una vez;
  `Router.go()` ya no maqueta la pantalla anterior ni fuerza la animación; `segmented()` sin el `requestAnimationFrame`
  repetido; `Topbar` pide `document.fonts.ready` solo en el ordenador y tras el primer pintado.
- Portada: sin redirección a `/app` (solo las invitaciones antiguas `?c=`, `?s=` y `#i=`); `srcset` con
  `pc-hoy-960.webp` y `movil-hoy-300.webp`, que genera `tools/capturas/portada.js`.
- Pruebas: `tests/e2e/entrar-rapido.js` (grupo nube) y casos nuevos en `novedades.js`, `web-recorrido.js`,
  `acceso-escritorio.test.js` y `versiones.test.js`.

## [2.3.2] · 2026-12-14

WHIDER 1.1.2: el calendario, alineado: en la agenda, las tareas de todos los días empiezan en el mismo borde, y en el
móvil la hora va bajo el título.

### Correcciones

- **Calendario del móvil, todo en línea**: en la agenda, las tareas de todos los días empiezan en el mismo borde.
  Antes, los días con alguna tarea con hora empezaban más a la derecha y la lista iba en zigzag. Ahora la hora va bajo
  el título, junto a la importancia, como en Inicio, y el título usa todo el ancho (en pantallas estrechas, los títulos
  largos ya no se parten tanto). Igual en el día elegido del mes.
- **Calendario del ordenador**: la columna de las horas vuelve a verse en todos los días (con «—» en las tareas sin
  hora), así la agenda queda alineada de un día a otro.

### Para desarrolladores

- `js/ui/taskcard.js`: opción `timeMeta` de `TaskCard.create`: la hora en la línea de detalles también en el contexto
  `day`. `js/screens/calendar.js`: `dayList()` y `projectedRow()` sin `.tl-time` en el móvil (siempre
  `.timeline.no-times`) y con la columna en todos los días en el ordenador.
- `tests/e2e/movil-plus.js`: comprueba que la hora va bajo el título y que las casillas de todos los días de la agenda
  tienen el mismo borde izquierdo.

## [2.3.1] · 2026-12-14

WHIDER 1.1.1: el «+» del Cuaderno vuelve a funcionar en el móvil, y el calendario y el Cuaderno del móvil, más
ordenados.

### Correcciones

- **El «+» de la barra del teclado del Cuaderno** (móvil): abre el menú de bloques sin escribir nada en la página y
  otro toque lo cierra; en una línea con texto, añade una nueva debajo. Antes, cada toque dejaba un «/» más. Cada
  línea vacía te recuerda que con el «+» eliges el tipo de bloque.
- **La barra del teclado del Cuaderno** ya no pulsa ningún botón al deslizarla con el dedo; avisa de que hay más
  botones y deja siempre a mano «Ocultar el teclado».
- **Teclados de Android**: «/» abre el menú de bloques también con los teclados que escriben con sugerencias, y su
  Intro siempre empieza una línea nueva (las líneas ya no se quedan pegadas).
- **Páginas de «ancho completo» en el móvil**: el texto usa todo el ancho de la pantalla, con los márgenes normales,
  en lugar de quedarse en una columna estrecha.
- **El calendario del móvil, ordenado**: el campo para añadir ya no aparece en medio del mes, entre las semanas. El
  mes es solo la cuadrícula y, debajo, va el día elegido de arriba abajo: su nombre y lo que llevas hecho, el campo
  «Añadir a…» y sus tareas. Si ninguna tiene hora, no queda un hueco a la izquierda.
- **Calendario**: las tareas que se repiten y aún no tocan vuelven a enseñar su símbolo de repetir.

### Para desarrolladores

- `js/ui/blocks.js`: `plusMenu()` para el «+» de la barra (ya no escribe «/»); «/» y «@» también desde
  `insertCompositionText` e `insertReplacementText`, e Intro desde `beforeinput` `insertParagraph`.
  `js/ui/blocks-menus.js`: `active()` y la clase `bk-slash-open` en `body` (y `aria-expanded` en el «+»).
- `js/screens/notes.js`: la barra del teclado con `.kb-tools` desplazable (los botones van con `mousedown` + `click`,
  sin `touchstart`) y `.kb-done` fija. `css/cuaderno.css`: `.pg-pane.full .pg-sheet` en el móvil.
- `js/screens/calendar.js`: en el móvil, el campo para añadir va en el panel del día; `.timeline.no-times`.
- `tests/unit/tema.test.js`: las máscaras no cuentan como colores fijos. Prueba nueva: `tests/e2e/movil-plus.js`.

## [2.3.0] · 2026-12-13

WHIDER 1.1: widget para el móvil, seguimiento de lo que completas, el calendario con todas tus tareas a la vista, más
funciones en cada tarea, copiar y pegar en el Cuaderno y unos ajustes más completos.

### Novedades

- **Widget para la pantalla de inicio** (Android): tus tareas de hoy y las vencidas, con cuántas llevas hechas, y un
  toque en su círculo las completa sin abrir la app. Toca su nombre para abrirla y «+» para añadir una para hoy; se
  adapta a su tamaño y al tema claro u oscuro, y en Ajustes → Widget eliges si enseña también las de los próximos días
  y las ya hechas. Al mantener pulsado el icono de WHIDER: nueva tarea, Hoy, Calendario y Cuaderno.
- **Seguimiento de lo completado**: Tareas → Completadas enseña cuántas tareas completas cada día y cada semana, con tu
  objetivo diario, tu racha y cómo vas respecto a la semana pasada. También puedes buscar en ellas y ver los datos en
  una tabla; el objetivo diario se cambia en Ajustes → Seguimiento.
- **El calendario, con todas tus tareas a la vista**: los días del mes crecen para enseñar sus tareas en lugar de
  esconderlas tras «+N más», y las de cada día van juntas en una fila «↻ Cada día» con cuántas llevas hechas, que se
  despliega con un toque. En Ajustes → Calendario eliges si van agrupadas, una a una u ocultas, y con qué vista se abre
  el calendario en el móvil.
- **Más funciones en cada tarea**: desde el botón derecho o el «⋯» de su ficha puedes duplicarla, hacer que se repita,
  añadirle una subtarea, copiar su texto, compartirla o convertirla en una página del Cuaderno.
- **Copiar y pegar en el Cuaderno**: selecciona varios bloques para copiarlos, cortarlos, duplicarlos o borrarlos de
  una vez, y pégalos en otra página o en otra app. Lo que pegas de otras apps conserva sus listas, tablas y enlaces
  (Ctrl Mayús V pega solo el texto) y cada página tiene buscar y reemplazar (Ctrl F). En el móvil, con ⋮⋮ en la barra
  del teclado.
- **Ajustes más completos**: con buscador, en dos columnas en el ordenador y centrados en el móvil, y con páginas
  nuevas para Tareas, Calendario, Cuaderno, Seguimiento, Inicio y, en Android, el widget.

### Mejoras

- **Tareas a tu manera**: agrúpalas por fecha, prioridad o categoría (o sin agrupar), oculta las completadas y elige si
  una tarea nueva sin fecha es para hoy.
- **Inicio a tu manera**: elige qué secciones ves al abrir, como las tareas de cada día aparte o las hechas hoy.
- **Cuaderno**: la letra, el ancho y el tamaño del texto de las páginas nuevas, y el corrector ortográfico, en
  Ajustes → Cuaderno.

### Para desarrolladores

- `android/…/TodayWidget.java`: el widget con RemoteViews (filas según su tamaño, tema de la app). Completar desde el
  widget lo apunta en una cola que la app aplica al abrirse o al volver (`takeWidgetActions()` del puente y
  `Whider.App.widgetActions()`); `js/app.js`: `widgetPayload()` (v2). `MainActivity`: accesos directos
  (`res/xml/shortcuts.xml`) y abrir una tarea o una pantalla desde el widget (`Whider.App.openTask`, `openScreen`).
- `js/ui/blocks-clip.js`: selección de bloques, portapapeles (HTML, Markdown y texto) y buscar y reemplazar.
  `js/core/pages.js`: `fromHtml`, `tableFromText`, `blocksMarkdown` y `blocksHtml`.
- `js/core/store.js`: `setDone(id, done, when)` admite cuándo se completó (lo completado en el widget con la app
  cerrada cuenta para su día).
- Ajustes nuevos: `taskGroup`, `newTaskDate`, `calRoutines`, `calViewMobile`, `notebook`, `widget` y más secciones en
  `homeSections`.
- Pruebas: `tests/e2e/organizar.js` (calendario, tareas, completadas y ajustes), `tests/e2e/widget.js`,
  `tests/e2e/cuaderno-portapapeles.js` y más casos en `tests/unit/tablas.test.js`.

## [2.2.4] · 2026-11-30

WHIDER 1.0.2: la misma página del Cuaderno, editable desde todos tus dispositivos; tablas con cuentas y deshacer.

### Correcciones

- **Editar la misma página en el móvil y en el ordenador**: con una página abierta en un dispositivo, al ir a otra
  sección y volver, ese dispositivo guardaba su copia vieja encima de lo que se había escrito en el otro (y lo deshacía
  en los dos). Ahora solo se guarda lo que cambias en cada dispositivo y lo demás llega solo. Actualiza WHIDER en todos
  tus dispositivos.
- Al volver a la app, el Cuaderno comprueba siempre la nube, y con el Cuaderno abierto, cada minuto.

### Mejoras

- **Sincronización a la vista**: en cada página se ve si todo está en la nube, si falta algo por subir o si ha fallado
  algo; al tocarlo, «Sincronizar ahora», «Volver a traer todo», tu cuenta y la versión de la app.
- **Deshacer y rehacer** (Ctrl Z, Ctrl Y): paso a paso, también en las tablas y sin el cursor en el texto. En el
  móvil, «Deshacer» y «Rehacer» en la barra del teclado; al borrar un bloque, «Deshacer» en el aviso.
- **Tablas con cuentas**: fila de totales (suma, promedio, mínimo, máximo), fórmulas con «=» (=B2-C2, =SUMA(B2:B9)…),
  insertar, mover, ordenar, vaciar y borrar filas y columnas, pegar celdas de una hoja de cálculo y «/cuentas» para
  una tabla de ingresos, gastos y saldo. Las bases de datos suman solas sus columnas de números.

### Para desarrolladores

- `js/ui/blocks.js`: el editor guarda solo los bloques que ha cambiado (huella de lo guardado por bloque, `base`); de lo
  demás manda lo guardado. `remote()` repinta solo lo que cambia (`reconcile`) y el historial se rehace con los cambios
  de fuera (`rebaseHistory`). `js/core/pagesync.js`: `status()`, `repair()`, comprobación forzada al volver y cada
  minuto en el Cuaderno. `js/ui/tablecalc.js`: números, fórmulas, totales y referencias.
- Pruebas: `tests/e2e/cuaderno-coedicion.js` (nube; falla con la 1.0.1), `tests/e2e/cuaderno-tablas.js` (app) y
  `tests/unit/tablas.test.js`.

## [2.2.3] · 2026-11-29

WHIDER 1.0.1: el Cuaderno vuelve a sincronizarse entre tus dispositivos, también con tablas en tus páginas.

### Correcciones

- **El Cuaderno, otra vez en todos tus dispositivos**: si una página tenía una tabla, la nube la rechazaba y, con ella,
  todo lo demás que ese dispositivo tenía por subir o por traer, así que las páginas nuevas y los cambios dejaban de
  llegar a tus otros dispositivos de la misma cuenta. Ahora las tablas se guardan en la nube sin problema y lo que se
  había quedado atascado se sincroniza solo al abrir esta versión. **Actualiza WHIDER en todos tus dispositivos**: en
  el móvil, instala la app de Android de esta versión.
- **Una página que la nube no acepta ya no para el resto**: si alguna fuera demasiado grande (más de 1 MB de texto), se
  avisa, se queda guardada en el dispositivo y el resto del Cuaderno se sigue sincronizando. El aviso queda también en
  Ajustes → Ayuda → Errores recientes.

### Para desarrolladores

- `js/core/pagesync.js`: Firestore no admite listas dentro de listas y el bloque `table` guardaba así sus filas
  (`rows: [[…], […]]`). Cada transacción con una página con tabla fallaba (`invalid-argument`) y, como sube el índice y
  hasta 15 páginas a la vez, se bloqueaba todo el Cuaderno de ese dispositivo en los dos sentidos. Ahora las filas van a
  la nube como `[{ c: [celdas] }]` (`toCloud`) y se convierten al leer (`fromCloud`, `remoteOf`; `cleanBlock` acepta
  los dos formatos). Si la nube rechaza una vuelta por lo que lleva (`dataError`), se sube primero solo el índice y
  después cada página por separado: la que falla sola se aparta (`pend.bad`, hasta que cambie o haya otra versión de la
  app) con un aviso y un registro en `W.Errors`. Los errores que no son de conexión también quedan en `W.Errors`. En la
  fusión, con la misma hora de edición gana la versión de la nube: un dispositivo con una versión anterior lee las
  tablas nuevas sin celdas y no debe pisar las buenas cuando se actualice.
- Pruebas: `tests/e2e/cuaderno-dispositivos.js` (grupo nube): una tabla llega con sus celdas, lo que se escribe
  después también, en la nube cada fila va como `{ c }` y una celda cambiada en el móvil llega al ordenador; una
  página de más de 1 MB no para el resto y se avisa. `tests/unit/cuaderno.test.js` y `tests/unit/tablas.test.js`: el
  formato de la nube y el empate.

## [2.2.2] · 2026-11-29

WHIDER 1.0, el lanzamiento oficial: el Cuaderno se desplaza bien en el móvil hasta abajo y lo que escribes justo antes
de cerrar la app ya no se pierde.

### Novedades

- **WHIDER 1.0**: esta es la versión con la que WHIDER se lanza oficialmente, y así se llama en la app, en la web y en
  Google Play. No tienes que hacer nada: las actualizaciones automáticas siguen igual y tus datos no cambian.

### Mejoras

- **Botones pequeños más fáciles de tocar** en el móvil: enviar en los chats, el mes del calendario, las opciones al
  añadir una tarea y las acciones de cada tarea responden en un área más grande, sin cambiar cómo se ven.
- **Las plantillas de una página vacía** desaparecen en cuanto empiezas a escribir. Y una plantilla ya nunca borra lo
  que hay: si la página tiene algo, se añade debajo (y una base de datos se crea dentro, como subpágina).

### Correcciones

- **El Cuaderno, hasta abajo en el móvil**: lo último de su portada (Plantillas y Papelera) se quedaba debajo de la
  barra flotante; ahora se sube por encima, como en el resto de pantallas.
- **Lo último que escribes en el Cuaderno ya no se pierde** si cierras la app o la pasas a segundo plano justo
  después de escribir: el título y el texto se guardan al momento y quedan listos para llegar a tus otros
  dispositivos.
- **El título pequeño de la barra de arriba** ya no se monta sobre los botones al bajar por una pantalla del móvil
  (sobre todo en inglés, donde los títulos son más largos).
- Al cambiar de cuenta en el mismo dispositivo, lo que quedaba pendiente de la cuenta anterior (páginas por borrar o
  por traer de la nube) ya no se aplica a la nueva.

### Para desarrolladores

- Número público: `package.json` → `publicVersions` (versión interna → número que se enseña). `tools/version.js` lo
  lleva a `js/core/version.js` (`PUBLIC_VERSION` y `p` en las notas de cada versión), al `versionName` de Android (el
  que enseña Google Play), a `desktop/package.json` (`publicVersion`, para «Acerca de WHIDER») y a la portada
  (`publico` en `sitio/descargas.js` y `data-version`). Si no se dice otro, el de una versión nueva sale del de la
  anterior con el mismo salto (parche 1.0.1, menor 1.1, mayor 2.0); `node tools/version.js X --public P` lo fija a
  mano y `--public-name` lo imprime. La versión interna sigue subiendo (actualizaciones automáticas y `versionCode`):
  la etiqueta de GitHub es `v2.2.2` y la publicación se llama «WHIDER 1.0». Las versiones anteriores al lanzamiento ya
  no salen en Novedades; en los datos técnicos de «Enviar comentarios» va la interna entre paréntesis. El aviso nativo de
  versión nueva del ordenador (`desktop/lib/updates.js` → `shownVersion`) usa el mismo número que la app.
- `js/screens/notes.js`: al ocultarse la página (`visibilitychange`, `pagehide`, `beforeunload`) se guardan ya el título
  pendiente, lo pendiente del editor (`editor.flush()`, nuevo en `js/ui/blocks.js`: solo si quedaba algo por guardar,
  para no escribir encima de lo cambiado por otro camino), el índice (`Pages.flush`, nuevo) y el almacén nativo;
  `applyTemplate` nunca reemplaza lo que hay. `js/core/pages.js`: el índice se guarda ya al ocultarse. `js/core/pagesync.js`: `PageSync.reset()` al borrar los
  datos locales (cambio de cuenta).
- `css/layout.css`: la rejilla de `.nav` reserva el ancho de los botones (`minmax(max-content, 1fr)`) y el título se
  acorta con «…». `css/cuaderno.css`: margen inferior de la portada del Cuaderno en el móvil. `css/components.css`:
  áreas táctiles con `::before` en pantallas táctiles (`pointer: coarse`).
- Pruebas: `tests/e2e/cuaderno-movil.js` (grupo app: con el dedo y con la rueda, la barra flotante, el título de la
  barra en español e inglés, cerrar justo después de escribir y las plantillas) y, en `tests/e2e/cuaderno-dispositivos.js`
  (grupo nube), «Viajes» creada desde la interfaz en el ordenador y abierta en el móvil, cerrar justo después de
  escribir y cambiar de cuenta.

## [2.2.1] · 2026-11-28

Una corrección importante del Cuaderno: lo que escribes en un dispositivo llega entero a los demás de tu cuenta.

### Correcciones

- **El Cuaderno, entre tus dispositivos**: una página escrita en uno podía llegar a otro de la misma cuenta con el
  nombre pero vacía. Pasaba cuando había muchas páginas por subir a la vez (por ejemplo, al crearlas desde una
  plantilla o al entrar con páginas sin subir). Ahora todo el contenido sube sin esperar y el otro dispositivo lo trae
  entero. Las páginas que se te quedaron vacías se recuperan solas al abrir esta versión, y al abrir una página ves
  siempre lo último que hay en la nube.
- **Una página abierta se actualiza sola** cuando llega su contenido de otro dispositivo, aunque lleguen varias a la
  vez; y al guardar, ya no se puede borrar lo que llegó de otro dispositivo mientras la tenías abierta.
- Abrir una página vacía y cerrarla sin escribir ya no le añade un párrafo vacío.

### Para desarrolladores

- `js/core/pagesync.js`: el índice solo anuncia la versión de un contenido (`cv`) cuando ese contenido ya está en la
  nube; se sube de 15 en 15 páginas, lo último primero, y si quedan se sigue enseguida; cada subida lleva una versión
  mayor que la de la nube. Un contenido que aún no está (o está en una versión anterior a la del índice) no se da por
  visto (`pend.miss`) y el ámbito no queda «al día» (así no se limpian los adjuntos de esas páginas). Al abrir una
  página se trae su versión de la nube (`PageSync.refresh`) y, una vez (`pend.v = 2`), se vuelve a traer el contenido
  de todas las páginas para reparar los dispositivos que se quedaron con páginas vacías.
- `js/core/pages.js`: si cambian varias páginas a la vez, el aviso dice «varias» (`true`) en lugar de solo la última;
  `setBlocks` no toca nada si no cambia nada y, con `known`, no borra los bloques que el editor no llegó a ver.
- `js/ui/blocks.js`: el editor le dice a `setBlocks` qué bloques ha visto; el párrafo de empezar de una página vacía no
  se guarda mientras siga vacío.
- `tests/e2e/cuaderno-dispositivos.js` (grupo nube): 18 páginas a la vez, el índice y el contenido de la nube
  coherentes, la página abierta mientras llega su contenido, el móvil que se quedó con páginas vacías y el editor con
  un bloque que no había pintado.

## [2.2.0] · 2026-11-28

WHIDER 2.2: en el ordenador, una barra superior más clara, con las secciones junto al logotipo; en los chats, Intro
envía el mensaje, también en el móvil; y una revisión de toda la app en pantallas grandes y pequeñas, con lo que salía
cortado ya arreglado.

### Novedades

- **Barra superior más clara** (ordenador): las secciones pasan a la izquierda, junto al logotipo, sin la cápsula; la
  abierta va en una píldora blanca. El hueco libre queda entre las secciones y las herramientas (buscar, «Nueva
  tarea» y tu foto), así que con la ventana más estrecha tarda más en recogerse: tu nombre se ve hasta en ventanas de
  1000 px.
- **Intro envía en los chats**, también en el móvil (la tecla «Enviar» del teclado); Mayús + Intro hace un salto de
  línea. Si estabas escribiendo, el campo queda listo para el siguiente mensaje. Está también en Atajos de teclado,
  en el apartado «En un chat».

### Mejoras

- **El calendario, con la ventana estrecha** (ordenador): sus botones bajan de línea enteros en lugar de partirse o
  cortarse, así que categorías, Completadas, Por planificar, Calendarios, Exportar y Mes · Semana · Día · Agenda se
  leen siempre.
- **Móviles pequeños** (320 px): «Calendario» se lee entero en la barra de abajo, y en Ajustes, «Como el sistema» y
  «Mecánico» ya no salen cortados.

### Correcciones

- Ajustes → «Lo que ves» ya no habla de la barra lateral ni de pestañas, sino de las secciones.

### Para desarrolladores

- Barra superior: `display: flex` (logotipo, secciones con `flex: none` y herramientas con `margin-left: auto`), con
  los espacios que crecen con el ancho (`clamp`). `Topbar.fit()` mide si las herramientas tocan las secciones o se
  salen por la derecha (contando el hueco de los botones de la ventana) y la recoge por pasos, como antes.
- Chats: envían `keydown` (Intro sin Mayús y sin composición en curso) y `beforeinput` (`insertLineBreak` o
  `insertParagraph`, para los teclados que mandan el código 229).
- `UI.segmented()` pone `.fit` (cada botón al ancho de su texto) cuando algún nombre no cabe.
- Pruebas: `tests/e2e/revision.js` (grupo app) recorre unos 40 sitios en 8 combinaciones (ordenador a 1440 y 1000 px,
  móvil a 390 y 320 px, oscuro y claro, español e inglés) buscando errores, desbordes, nombres cortados y la barra
  flotante tapando contenido. `comunidad.js` comprueba Intro, Mayús + Intro y la tecla «Enviar» de Android, y
  `rediseno.js`, la barra nueva.

## [2.1.0] · 2026-11-26

WHIDER 2.1: aspecto y orden propios. Fondo grafito en lugar del negro y, en el ordenador, una barra superior con las
secciones en el centro y Tareas con su propio panel; en el móvil, una barra flotante con el «+» en el centro. Además,
entras con tu cuenta de Google, Microsoft o Apple, tu foto sustituye al engranaje, «Hoy» pasa a llamarse Inicio, el
calendario deja añadir tareas tocando en él y la app empieza vacía.

### Novedades

- **Fondo grafito**: un gris muy oscuro en lugar del negro, con las tarjetas y los paneles un punto más claros. En el
  tema claro, un gris muy suave con tarjetas blancas. También en la ventana del ordenador, en Android (y su widget),
  en la pantalla de acceso y en la web.
- **Barra superior en el ordenador**, en lugar de la barra lateral: las secciones en una cápsula en el centro y, a la
  derecha, buscar, «Nueva tarea» y tu foto con tu nombre. La sección abierta va resaltada, Inicio lleva el número de
  tareas vencidas y el contenido gana todo el ancho. Con la ventana más estrecha (o el texto más grande) se recoge
  por pasos para que nada se pise; tu nombre es de lo último en irse. En la app de Windows y macOS hace además de
  barra de título: desde ella se mueve la ventana. Arrastra una tarea a Inicio para pasarla a hoy.
- **Barra flotante en el móvil**: una isla redondeada con Inicio, Tareas, Calendario y Cuaderno y el «+» en el
  centro. Personas pasa arriba, junto a tu foto, con el número de chats y solicitudes sin ver.
- **Tareas con su propio panel** (ordenador): a la izquierda, las vistas, tus categorías y tus filtros, con sus
  contadores; a la derecha, la lista. Se abre en «Todas». Arrastra una tarea a una categoría para moverla (o a «Hoy»),
  y con el botón derecho abres, editas, ordenas o quitas una categoría.
- **Entra con Google, Microsoft o Apple**: es lo único que hace falta para usar WHIDER. Ya no hay «Continuar sin
  cuenta» ni se crean cuentas con correo y contraseña. En la web se abre la ventana de cada uno; en el ordenador y en
  Android, Microsoft y Apple se completan en el navegador y vuelves a la app ya dentro. Si usabas WHIDER sin cuenta,
  tus tareas siguen ahí y pasan a tu cuenta al entrar. Las cuentas de correo y contraseña que ya existían siguen
  entrando («¿Tu cuenta es de correo y contraseña?») y recuperan la contraseña igual.
- **Calendario más hábil**: toca un día (mes) o una hora (semana y día) y escribe la tarea ahí mismo. Intro la añade
  a ese día y a esa hora, y entiende lo mismo que «Nueva tarea» (hora, categoría, importancia). En el mes del móvil,
  el campo aparece bajo la semana del día elegido y sigue abierto para añadir varias; en «Sin hora», tareas sin hora.
- **Tu foto, en lugar del engranaje**: arriba a la derecha (en el ordenador, con tu nombre). Al tocarla se abre tu
  cuenta, con interruptores rápidos (tema oscuro, sonidos, contenido a todo el ancho), los ajustes, la ayuda, «Todos
  los ajustes» y «Cerrar sesión»: en el ordenador, en un panel amplio; en el móvil, en una hoja. Si hay cambios sin
  subir a la nube, la foto lleva un punto.
- **El mes, en Inicio** (ordenador): a la derecha, un calendario del mes con un punto en los días con tareas (en rojo
  si quedó algo sin hacer). Toca un día para abrirlo en el Calendario; debajo siguen los próximos días.
- **Inicio**: la pantalla principal (antes «Hoy») se llama así en la barra, en el ordenador y en los atajos. Lo de
  dentro no cambia: lo que toca hoy, por importancia, y tus tareas de cada día.
- **«Cada día» en Tareas**: una lista con todas las tareas que se repiten (hoy, mañana y más adelante), las mismas
  que salen en Inicio. Lo que añades desde ella nace como tarea de cada día.

### Mejoras

- **Empieza vacía**: sin la tarjeta de «Primeros pasos» ni categorías de ejemplo. Las categorías las creas tú si las
  quieres; las tareas funcionan igual sin categoría. Las de ejemplo de versiones anteriores (Personal, Trabajo, Salud
  y Estudios) se quitan solas si siguen vacías y con su nombre de siempre; las que usas no se tocan.
- **La presentación**, más corta: tu nombre y tu foto, si la vas a usar con otras personas (si no, la sección
  Personas no está) y los avisos.
- **Blanco en lugar de azul** en botones, enlaces, el «+» y lo elegido (negro en el tema claro); hoy, en el
  calendario, lleva un aro.
- **Interruptores blancos** (con la bola negra) en lugar de verdes; en el tema claro, negros.
- La pantalla de acceso, más sencilla: los tres botones, la política de privacidad y nada más.

### Correcciones

- Deshacer una importación quita también la categoría que creó, aunque sea la única.

### Seguridad

- Las cuentas de Google, Microsoft y Apple guardan en la nube aunque el proveedor no marque el correo como verificado
  (pasa con algunas cuentas de Microsoft); las de correo y contraseña siguen necesitando el correo verificado.

### Para desarrolladores

- Reglas: hay que publicar `firestore.rules` y `storage.rules` (las de esta versión aceptan Microsoft y Apple sin
  el correo verificado); cómo, en [docs/CONFIGURAR-CUENTAS.md](docs/CONFIGURAR-CUENTAS.md).
- Acceso: `Auth.oauth(id)` (`microsoft()`, `apple()`) con `OAuthProvider` (añadido a `js/vendor/firebase.js`). En el
  ordenador, `desktop/lib/acceso.js` (antes `google.js`) sirve la página de Google, Microsoft o Apple en un servidor
  local de un solo uso; con Microsoft y Apple devuelve la sesión de Firebase (`user.toJSON()`) y la app la adopta
  (`Auth.adopt`: la guarda donde Firebase la busca al arrancar y recarga). En Android, la página `entrar/` de la web
  vuelve con `intent://auth?s=…&u=…#Intent;scheme=whider;package=com.whider.app;end` y `Auth.onBrowserLink` la acepta
  solo con el código que generó la app (un intento, 15 minutos). Fuera `Auth.register`, el medidor de contraseña y
  `allowGuest`/`allowedEmailDomains` de `js/config.js`; `Auth.providerName()`.
- Tu cuenta: `js/ui/account.js` (`W.AccountMenu`, con `topButton()` para la barra superior) y `Menu.panel()`;
  `UI.header({ account: false })` sustituye a `gear: false`. `Settings.chooseLang()` y `Settings.langName()`.
- Estructura: `js/ui/sidebar.js` pasa a `js/ui/topbar.js` (`W.Topbar`, con `W.Sidebar` como alias para
  `DRAG_TYPE`, `dropTarget()` y `openView()`), con `<header id="topbar">` en `index.html` y su CSS en `css/desktop.css`
  (`.tb-*`); `Topbar.fit()` mide si algo se pisa y la recoge por pasos (`.tb-c1`…`.tb-c5`, al pintarla, al cambiar
  el ancho y al cargar la letra). El panel de Tareas es parte de la pantalla (`pane()` en `js/screens/tasks.js`, clases `.tp-*`); sus
  preferencias siguen en `settings.desk.sidebar` (`filters`, `counts`). Fuera la barra compacta y el carril de iconos
  del Cuaderno. La barra del móvil tiene cuatro pestañas y el «+» (`.dock-add#fab`) dentro; Personas es
  `.people-btn` en la cabecera (`UI.header`), con su contador en `[data-badge="social"]`.
- Paleta grafito en `css/tokens.css` (`--bg #121316`, `--s1 #1C1E22`, `--t1 #ECEDEF`; claro `--bg #F6F7F9`); los
  colores fijos del manifiesto, Android, el acceso del ordenador y la web, a juego. App de escritorio: la web avisa
  del alto de su franja de título (`WhiderDesktop.setTitleBar(60 | 34)`) y `desktop/main.js` coloca ahí los botones de
  la ventana (`setTitleBarOverlay` en Windows, `setWindowButtonPosition` en macOS).
- Pruebas: `tests/e2e/entrar.js` (nube) y `tests/e2e/_cuentas.js`, que simula solo la ventana del proveedor (el
  emulador acepta credenciales de prueba); las de la nube entran así. `tests/unit/acceso-escritorio.test.js`.

- `DEFAULT_LISTS` vacío y `defaultList: null`; `State.defaultListId()` (la categoría por defecto si existe),
  `removeList` admite quitar la última y `State.dropExampleLists()` + `Schema.isExampleList()` quitan las de ejemplo
  sin usar. La app la llama una vez por dispositivo (`meta.exampleListsChecked`), ya con lo de la nube:
  `Sync.firstSync()` resuelve `true`/`false` según haya ido la primera sincronización (o `false` si tarda más de 5 s).
- Sincronización de categorías: si ninguno de los dos lados las ha tocado (`listsAt` 0 en ambos), gana el que tiene
  alguna, para que un dispositivo nuevo (sin categorías) no deje sin la suya a las tareas de la cuenta.
- Fuera `js/ui/firststeps.js`. La presentación pregunta «¿La vas a usar con otras personas?» (paso `people`).
- Calendario: `inlineAdd()` en `js/screens/calendar.js` (campo en la casilla, en el hueco de la hora, en «Sin hora»
  y en la fila bajo la semana del mes del móvil); tras añadir, `reopen` lo vuelve a abrir en el mismo sitio. Fuera el
  campo del panel del día (`quickDay`) y el doble clic que abría «Nueva tarea».
- Tareas: lista automática `daily` (`W.Schema.isRoutine`); `QuickAdd` acepta `repeat` de partida.
- Tokens: `--accent`/`--link` blancos (`#0F1419` en el tema claro) y `--on-accent` negro; lo que va sobre el acento
  usa `--on-accent`. Icono `i-home-fill`. Pruebas: `tests/unit/categorias.test.js` y las de extremo a extremo al día.

## [2.0.0] · 2026-11-22

WHIDER 2.0: más sencilla y con un diseño nuevo. Nada más abrirla, lo que tienes que hacer hoy, ordenado por
importancia, y tus hábitos pasan a ser tareas de cada día. Además, WHIDER en inglés, tus otros calendarios (Google,
Outlook, Apple) dentro de WHIDER, la semana se planifica arrastrando y lo que cambias llega a tus otros dispositivos al
momento.

### Novedades

- **Hoy, por importancia**: arriba, un campo para escribir la tarea, con su importancia y «Cada día». Debajo, «Cada
  día» (lo que repites a diario) y «Por hacer»: lo de hoy y lo vencido, de lo más urgente a lo menos (lo que ya
  empezaste, delante). Lo hecho se pliega al final.
- **Importancia en color**, sencilla: urgente en rojo, importante en naranja, destacada en amarillo y normal en gris,
  en el círculo de cada tarea, y escrita al lado («Urgente», «Importante»).
- **Tareas de cada día**: una tarea puede repetirse cada día, los días laborables o los días de la semana que elijas
  («Gimnasio cada lunes, miércoles y viernes a las 7»). Si un día se queda sin hacer, pasa sola al siguiente que le
  toca: no se acumula como vencida. Actualiza también tus otros dispositivos: las versiones anteriores repiten una
  vez por semana las tareas de días concretos.
- **Tus hábitos ahora son tareas de cada día**, con su horario y su aviso; su historial sigue guardado en tu cuenta.
- **Una presentación que adapta la app**: para qué la vas a usar (estudios, trabajo, casa, salud, con otras personas)
  prepara tus categorías y la barra; también si quieres avisos. Se puede repetir en Ajustes → Ayuda → «Adaptar WHIDER
  a ti».
- **Diseño nuevo**, inspirado en X y en Apple: tipografía Inter en todo, fondo negro (o blanco), líneas finas en lugar
  de tarjetas, títulos grandes, iconos de trazo redondeado (rellenos en la pestaña activa), barra inferior de cinco
  pestañas, botón «+» flotante y, en el ordenador, una barra lateral con secciones grandes y «Nueva tarea» en cápsula.
- **Personas**: tus chats, tus contactos y tus equipos en una sola pestaña. Si no trabajas con otras personas, puedes
  quitarla de la barra (Ajustes → Lo que ves).
- **Calendarios suscritos**: Ajustes → Calendarios suscritos (o «Calendarios» en el calendario). Pega el enlace iCal de
  tu calendario de Google, Outlook o Apple (o el de los festivos) y sus eventos se ven en el calendario, con su hora y
  su duración, y en Hoy, en «Agenda de hoy». Se actualizan solos cada hora, siguen ahí sin conexión y, desde la ficha
  de un evento, «Crear una tarea» lo convierte en una tarea. Se ven, no se cambian: para eso, su propia app.
- **Planificar arrastrando** (ordenador): en el calendario, el panel «Por planificar» reúne las tareas sin fecha y las
  vencidas. Arrástralas a una hora de la semana o del día, a la fila «Sin hora» o a un día del mes; soltar una tarea
  del calendario en el panel le quita la fecha. Se oculta con × o desde Ajustes → Lo que ves.
- **WHIDER, también en inglés**: Ajustes → Idioma. Toda la app: las pantallas, los avisos, las fechas y «Nueva tarea»,
  que entiende frases en inglés («Call Anna tomorrow at 10 #work»), además de los menús del ordenador y el widget y los
  avisos de Android. Lo que ya habías creado (tareas, categorías, páginas) se queda como estaba.

### Mejoras

- **Más sencilla**: WHIDER se queda con lo importante —Hoy, Tareas, Calendario, Cuaderno y Personas—. Se van el
  personaje, Enfoque, Estadísticas, Informes, Automatizaciones, Marcas, el Perfil, «Más» y los dispositivos; sus datos
  se conservan en tu cuenta. Tu foto (arriba a la izquierda) abre los Ajustes, con tu cuenta lo primero.
- **Ajustes** como los de Apple: grupos redondeados, iconos en cuadrados y, en «Lo que ves», la pestaña Personas, la
  barra lateral y el calendario. Tus contactos solo ven tu nombre y tu foto.
- La app se abre sin esperar a la animación de la W.
- **Invitaciones**: la página de un enlace de invitación enseña la inicial de quien invita (ya no su personaje), con
  el diseño nuevo.
- **Sincronización al momento**: las tareas, los ajustes y los apuntes que cambias en otro dispositivo
  llegan en un par de segundos, sin esperar a la siguiente consulta (antes, hasta 15 segundos; tras un rato sin tocar la
  app, hasta 5 minutos). En Ajustes, la copia en la nube dice «Sincronizado · al momento».
- **Cuaderno**: las páginas nuevas y lo que escribes en ellas, tuyas o de tu equipo, llegan solas a tus otros
  dispositivos y a tus compañeros.
- **Personas y chats**: las solicitudes, los ánimos, los mensajes, las ediciones y las reacciones llegan al momento, y
  el número de chats sin leer se pone al día solo. Cada mensaje avisa una sola vez.
- Sin conexión todo sigue igual: los cambios se guardan en el dispositivo y se suben al volver la red.

### Para desarrolladores

- **Rediseño**: tokens nuevos en `css/tokens.css` (Inter variable con tamaño óptico, `--imp-1…3` para la importancia,
  `--accent` y `--link` para lo que se toca, `--on-color`, `--tile`…) y `layout.css`, `components.css`, `desktop.css` y
  `social.css` reescritos: sin brillos, degradados ni sombras de colores. Fuente única `fonts/inter-latin-opsz-normal.woff2`
  (licencia OFL en `fonts/LICENSE-Inter.txt`); se retiran Onest y Outfit.
- **Tareas de cada día** (`js/core/schema.js`): «cada semana» acepta `days` (0 = domingo); `repeatsOn`, `firstDue`,
  `isRoutine`, `repeatLabel` y `taskFromHabit`. En la sincronización, `days` viaja con `repeat` (mismo grupo de campos).
  Las versiones anteriores, que no conocen `days`, repiten esas tareas una vez por semana.
- `State.tidyRoutines()` (al abrir, al cambiar de día y tras sincronizar): convierte los hábitos activos en tareas
  (id `hab-<hábito>-<marca>`, el mismo en todos los dispositivos) y archiva el hábito; pasa a hoy las de cada día sin
  hacer (`rollRoutines`). Los datos de hábitos, enfoque, marcas, reglas y personaje se siguen guardando y
  sincronizando por compatibilidad.
- Fuera: `js/screens/{focus,stats,reports,automations,records,progress,more,habits}.js`,
  `js/core/{stats,automations,records,habits}.js` y `js/ui/{character,charts,devices,fx,dock}.js`. Las rutas antiguas
  llevan a la pantalla más parecida (`js/router.js`). Ajustes nuevos: `uses` y `peopleTab`.
- Pruebas: `tests/unit/cada-dia.test.js` y `tests/e2e/rediseno.js`; fuera las de automatizaciones, personaje y
  estadísticas, y las demás al día.
- Portada, ficha de Google Play y política de privacidad al día (sin hábitos ni enfoque; perfil público con solo el
  nombre y la foto). `tools/capturas/{portada,og,play}.js` con los datos de ejemplo nuevos (tareas de cada día en
  lugar de hábitos) y sin brillos; `docs/play/` pasa de seis capturas a cuatro (Hoy, Tareas, Calendario y Cuaderno).
  `i/index.html` ya no carga `js/core/util.js` ni el dibujo del personaje.
- `js/core/live.js` (`W.Live`): escuchas con el Firestore completo (`onSnapshot`), solo para escuchar. Leer una vez,
  escribir y las transacciones siguen con «lite», que sin conexión falla enseguida en lugar de quedarse esperando.
  Cada escucha dice si está al día con el servidor (`ok`); mientras no lo está (sin conexión, un fallo o
  `WHIDER_CONFIG.live = false`), cada módulo vuelve a consultar como antes. Con la app más de 2 minutos en segundo
  plano se pausan y al volver se retoman.
- Escuchan `Sync` (`state/app` y `state/notes`), `PageSync` (el índice de tus páginas y el de cada equipo: solo se
  sincroniza el ámbito que cambia), `People` (el buzón) y `Chat` (la lista y el chat abierto). Las subidas siguen
  siendo transacciones que fusionan.
- Menos lecturas: solo por estar al día, un ordenador con WHIDER abierto 8 horas pasa de unas 3.250 a unas 185 al día
  (estimación en [docs/COSTES.md](docs/COSTES.md)). Los perfiles de los contactos se refrescan cada minuto solo con
  Personas abierta, y los avisos de mensajes del buzón no se leen mientras se escucha la lista de chats.
- Paquete de Firebase: añade el Firestore completo sin `re2js` (solo lo usan las consultas «pipeline», que la app no
  usa): 251 → 516 KB (75 → 157 KB comprimido). Se sigue cargando después de mostrar la app.
- Prueba nueva `tests/e2e/tiempo-real.js` (grupo «nube»): tareas, Cuaderno, pausa, sin escuchas, solicitudes, chat y
  reacciones entre dispositivos y cuentas.
- **Idiomas** ([docs/decisiones/0003](docs/decisiones/0003-idiomas.md)): `W.t('texto en español')` (el propio texto
  es la clave), `W.tn` para plurales y `W.tp` para frases con un enlace o una negrita dentro; el catálogo
  `js/i18n/en.js` (≈ 2.400 textos) solo se carga en inglés. Fechas y números por idioma (`js/core/util.js`), gramática
  inglesa de «Nueva tarea» (`js/core/parse.js`), menús del ordenador (`desktop/lib/i18n.js`) y textos nativos de
  Android (`res/values-en`, `Lang.java`), que siguen el idioma de la app y no el del sistema.
- `tools/i18n.js` envuelve textos, lista los pendientes y lo que falta en el catálogo; `npm run i18n:check` (dentro de
  `npm run check` y en la integración continua) falla si un texto de la app no está traducido. `tests/e2e/ingles.js` recorre en inglés todas las
  pantallas y hojas, el Cuaderno con cada plantilla y el cambio de idioma desde Ajustes, y falla si queda algo en
  español.
- Con `?lang=en` (o `?lang=es`) en la dirección, la app se abre en ese idioma y lo recuerda: lo usan los botones de la
  portada en inglés.
- **Calendarios suscritos**: `js/core/ical.js` (`W.ICal`, lógica pura) lee los VEVENT (zonas IANA y de Windows, todo
  el día, `RRULE` diaria, semanal, mensual y anual con `INTERVAL`, `COUNT`, `UNTIL`, `BYDAY`, `BYMONTHDAY`, `BYMONTH`
  y `BYSETPOS`, `EXDATE` y `RECURRENCE-ID`) y repite cada evento en su propia zona, así que la hora de reloj se
  mantiene con los cambios de hora. `js/core/calendars.js` (`W.Calendars`) guarda la lista en los ajustes
  (`settings.calendars`, se sincroniza) y los eventos en cada dispositivo (`whider.cal.v1`, solo lo que puede salir:
  de medio año atrás a dos años vista); `js/ui/calsubs.js`, Ajustes, la ficha y las filas.
- `api/calendario.js`: la primera función de Vercel del proyecto. Trae el `.ics` por la app (los navegadores no dejan
  leerlo de otro sitio) sin guardarlo ni registrar el enlace, que va en el cuerpo de la petición: solo https (y
  webcal://), puerto 443, sin usuario ni contraseña, solo nombres que llevan a direcciones públicas (comprobado en la
  propia conexión y tras cada redirección), 4 redirecciones, 8 segundos, 12 MB, recorte de lo antiguo por encima de
  1 MB, tiene que ser un `VCALENDAR`, CORS solo para la web, Android y el ordenador, y un límite por IP.
  `GET /api/calendario?comprobar` trae siempre el mismo calendario público (los festivos de España de Google) y dice
  cuántos eventos tiene: sirve para comprobar que la función llega a Internet.
- Pruebas: `tests/unit/ical.test.js` (zonas, cambio de hora, repeticiones y excepciones),
  `tests/unit/calendario-api.test.js` (direcciones, IP privadas, redirecciones, tamaño, tiempo, formato y CORS) y
  `tests/e2e/calendarios.js` (añadir, errores, todas las vistas del calendario en el ordenador y el móvil, Hoy, ficha,
  sin conexión, ocultar y quitar).
- Planificar arrastrando: `planPanel` en `js/screens/calendar.js`, con el mismo arrastre que la barra lateral
  (`W.Sidebar.DRAG_TYPE` y `dropTarget`); `settings.desk.plan` lo enciende o lo apaga. Prueba nueva
  `tests/e2e/planificar.js` (arrastre simulado con `DragEvent`).

## [1.1.0] · 2026-11-18

La 1.1: tema claro, importar desde otras apps, un Hoy más claro, sincronización sin pérdidas, copias automáticas, más
seguridad y un ordenador que se actualiza solo.

### Novedades

- **Importar** desde Todoist, Google Tasks, Notion, calendarios (.ics) o cualquier CSV, con vista previa, categorías
  nuevas, repetidas reconocidas y opción de deshacer durante un día (Ajustes → Datos → Importar desde otras apps).
- **Tema claro**: Ajustes → Apariencia → Tema (Oscuro, Claro o «Como el sistema»). Toda la app, también la ventana del
  ordenador y las barras del sistema en Android, sin destellos al abrir; el alto contraste también funciona en claro.
- **Hoy, por estados**: lo más importante, en curso, vencidas, pendientes y hechas. Una tarea puede marcarse «En curso».
- **Copias automáticas** sin cuenta: en el ordenador, una al día en la carpeta de datos de WHIDER (las 10 últimas, con
  la lista para recuperarlas); en Android, en Descargas › WHIDER › Copias (las 7 últimas, que siguen ahí aunque
  desinstales la app). En el navegador, un aviso en Hoy si pasa una semana sin copia.
- **El ordenador se actualiza solo**: en Windows y en Linux (AppImage), WHIDER descarga la versión nueva y la instala
  al cerrar; en macOS y en Linux (.deb) avisa con el enlace.
- **Color por categoría** (opcional) y **prioridad legible**: «Urgente» e «Importante» se escriben junto a la tarea y
  pueden ir en color.
- **Android**: widget «Hoy», compartir texto con WHIDER desde otras apps y avisos a la hora exacta (permiso opcional).
- **Barra inferior a tu gusto** en el móvil: tres pestañas entre Hoy, Tareas, Calendario, Cuaderno, Chats, Hábitos y
  Enfoque.
- **Ayuda** (Ajustes → Ayuda): preguntas frecuentes, las novedades de cada versión y «Enviar comentarios» (una idea,
  algo que no funciona u otra cosa).
- **Bloquear y denunciar** a personas, chats o mensajes. Las personas bloqueadas están en Ajustes → Privacidad.
- **Instalar en el iPhone**: WHIDER explica cómo añadirla a la pantalla de inicio; en Chrome y Edge, un botón
  «Instalar».
- **Primeros pasos**: cinco pasos que se cumplen solos mientras usas la app.
- **La web, también en inglés**: la portada (/en/) y la política de privacidad (/privacy/). La app sigue en español por
  ahora.

### Mejoras

- Sincronización sin sobrescrituras: si cambias la misma tarea en dos dispositivos a la vez, se conservan los dos
  cambios; en el Cuaderno, las dos versiones de un bloque.
- Errores de la nube claros, con lo que hay que hacer y reintentos de verdad; un punto en el engranaje avisa de cambios
  sin subir.
- La web abre antes: en un móvil de gama media, la primera visita tarda un 38 % menos hasta poder usarla, y el
  navegador guarda la app hasta que cambia.
- **Informes de errores, solo si quieres**: se guardan en el dispositivo (Ajustes → Ayuda → Errores recientes) y, si
  activas «Enviar informes de errores» en Ajustes → Privacidad, se envían sin tu nombre ni tu cuenta.
- Cuando la copia en la nube se acerca a su tamaño máximo, las tareas completadas hace más de un año pasan a un archivo
  (se puede ver y exportar en Ajustes → Datos).
- Menos consumo: la app consulta la nube menos a menudo cuando no la estás usando.
- Descargas más ligeras para ordenador: un instalador para cada tipo de Mac (Apple Silicon o Intel) en lugar de uno
  doble, y solo los idiomas que se usan. Nuevo paquete .deb para Debian, Ubuntu y Mint (no necesita libfuse2).
- Títulos de sección más legibles; «Sistemas» pasa a llamarse «Automatizaciones».
- En el calendario mensual del ordenador, los días del mes anterior y del siguiente se leen mejor (tenían poco
  contraste).
- Portada web: las novedades de cada versión, preguntas frecuentes y cómo pedir ayuda; en el iPhone, cómo añadirla
  desde Safari.

### Correcciones

- Al importar o crear muchas tareas de golpe, dos podían recibir el mismo identificador y una sustituía a la otra.

### Seguridad

- Nadie puede obtener la lista de perfiles ni de códigos de amigo; lo que otros dejan en tu buzón tiene un tamaño
  limitado.
- Las claves de las invitaciones y de los enlaces de equipo se generan con el generador criptográfico del sistema.
- Política de privacidad al día: bloqueos, denuncias, archivo, alarmas exactas, quién ve el perfil público, informes de
  errores y comentarios.

### Para desarrolladores

- Pruebas en el repositorio: unitarias (`npm run test:unit`) y de extremo a extremo (`npm run test:todo`; las de la
  nube, contra los emuladores de Firebase), ESLint, Prettier, TypeScript gradual e integración continua en cada cambio.
- Versión única en `package.json`, propagada con `node tools/version.js` (también a la portada: la versión y sus
  novedades); este CHANGELOG; publicaciones versionadas en GitHub (`.github/workflows/release.yml`) y actualizaciones
  automáticas con electron-updater.
- La web publicada va empaquetada y minimizada con esbuild (`tools/web-build.js`), con mapas de código, nombres que
  cambian con el contenido (caché de un año) y un Service Worker cuya caché se llama como su contenido;
  `node tools/medir-carga.js` mide la carga con y sin empaquetar.
- Ningún archivo pasa de 1.000 líneas: `js/core/store.js` se divide en `schema.js` y `js/ui/blocks.js` en `caret.js`,
  `blocks-kinds.js` y `blocks-menus.js`.
- Tema claro con variables (`css/tokens.css`); `tests/unit/tema.test.js` impide grises fijos en las reglas y
  `tests/e2e/tema.js` prueba el cambio, el arranque sin destello, «Como el sistema» y el contraste.
- La comprobación de contraste con axe no comprobaba nada (el contenedor fijo de la app lo dejaba todo «incompleto»):
  `axePrep()` en `tests/e2e/_util.js` lo resuelve.
- Adjuntos del Cuaderno en Firebase Storage, preparados y apagados (`storage: true` en `js/config.js`, con
  `storage.rules` y `storage-cors.json`; necesita el plan Blaze). `tests/e2e/adjuntos-storage.js` los prueba con el
  emulador.
- Decisiones documentadas en `docs/decisiones/` (edición simultánea, Electron o Tauri, idiomas) y análisis de costes
  en `docs/COSTES.md`.

## [1.1.0-beta.1] · 2026-11-18

Versión de prueba de la 1.1: el día a día más claro, importar desde otras apps, sincronización sin pérdidas y más seguridad.

### Novedades

- **Importar** desde Todoist, Google Tasks, Notion, calendarios (.ics) o cualquier CSV, con vista previa, categorías nuevas,
  repetidas reconocidas y opción de deshacer durante un día (Ajustes → Datos → Importar y exportar).
- **Hoy, por estados**: lo más importante, en curso, vencidas, pendientes y hechas. Una tarea puede marcarse «En curso».
- **Color por categoría** (opcional) y **prioridad legible**: «Urgente» e «Importante» se escriben junto a la tarea y pueden ir en color.
- **Barra inferior a tu gusto** en el móvil: tres pestañas entre Hoy, Tareas, Calendario, Cuaderno, Chats, Hábitos y Enfoque.
- **Primeros pasos**: cinco pasos que se cumplen solos mientras usas la app.
- **Android**: widget «Hoy», compartir texto con WHIDER desde otras apps y avisos a la hora exacta (permiso opcional).
- **Bloquear y denunciar** a personas, chats o mensajes. Las personas bloqueadas están en Ajustes → Privacidad.
- **Novedades de cada versión** en Ajustes → Ayuda, y un aviso en Hoy cuando WHIDER se actualiza.
- **Ordenador**: WHIDER se actualiza sola en Windows y en Linux (AppImage), y en macOS y Linux (.deb) avisa cuando hay una versión nueva.

### Mejoras

- Sincronización sin sobrescrituras: si cambias la misma tarea en dos dispositivos a la vez, se conservan los dos cambios;
  en el Cuaderno, las dos versiones de un bloque.
- Errores de la nube claros, con lo que hay que hacer y reintentos de verdad; un punto en el engranaje avisa de cambios sin subir.
- Cuando la copia en la nube se acerca a su tamaño máximo, las tareas completadas hace más de un año pasan a un archivo
  (se puede ver y exportar en Ajustes → Datos).
- Menos consumo: la app consulta la nube menos a menudo cuando no la estás usando.
- Descargas más ligeras para ordenador: un instalador para cada tipo de Mac (Apple Silicon o Intel) en lugar de uno doble,
  y solo los idiomas que se usan. Nuevo paquete .deb para Debian, Ubuntu y Mint (no necesita libfuse2).
- Títulos de sección más legibles; «Sistemas» pasa a llamarse «Automatizaciones».

### Correcciones

- Al importar o crear muchas tareas de golpe, dos podían recibir el mismo identificador y una sustituía a la otra.

### Seguridad

- Nadie puede obtener la lista de perfiles ni de códigos de amigo; lo que otros dejan en tu buzón tiene un tamaño limitado.
- Las claves de las invitaciones y de los enlaces de equipo se generan con el generador criptográfico del sistema.
- Política de privacidad al día: bloqueos, denuncias, archivo, alarmas exactas y quién ve el perfil público.

### Para desarrolladores

- Pruebas en el repositorio: unitarias (`npm run test:unit`) y de extremo a extremo (`npm run test:todo`; las de la nube,
  contra los emuladores de Firebase), ESLint, Prettier, TypeScript gradual e integración continua en cada cambio.
- Versión única en `package.json`, propagada con `node tools/version.js`; este CHANGELOG; publicaciones versionadas en GitHub
  (`.github/workflows/release.yml`) y actualizaciones automáticas con electron-updater.
- Decisiones documentadas en `docs/decisiones/` (edición simultánea) y análisis de costes en `docs/COSTES.md`.

## [1.0.0] · 2026-11-16

Todo gratis, identidad nueva y lista para Google Play.

### Novedades

- Todas las funciones para todos: desaparecen Premium, los planes y los pagos.
- Identidad nueva: tipografías Onest y Outfit, iconos propios y esquinas curvadas.
- Portada web con la descarga para cada dispositivo; la app en el navegador pasa a /app.
- Eliminar la cuenta desde la app o desde la web, sin instalar nada.

### Mejoras

- Preparada para Google Play (Android 16 y paquete AAB).
- En Android, la primera vez se adopta el tamaño de letra del sistema.
- Los enlaces externos se abren en el navegador del sistema.

### Para desarrolladores

- Las versiones anteriores (hasta la 8.2.1) seguían otra numeración; su historial está en el registro de git.
