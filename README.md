# WHIDER

**Tu día, bajo control.** WHIDER es una app de productividad **gratuita para ordenador (Windows, macOS y Linux), la web y Android** (pronto en Google Play) que se queda con lo importante: **tus tareas, ordenadas por importancia**, las **tareas de cada día**, el **calendario** y el **Cuaderno** (páginas por bloques con **fotos y archivos adjuntos**, bases de datos y plantillas). Nada más abrirla ves lo que tienes que hacer hoy, de lo más urgente a lo menos, y un campo para añadir lo que falte. Para trabajar con otros tienes **Personas, equipos y chats**: a amigos y compañeros se les añade con un **enlace o un código QR**. Incluye **cuentas** (correo o Google) con **copia en la nube**, así que tienes lo mismo en el ordenador y en el móvil, y funciona sin conexión. Con **tema oscuro o claro** (o el del sistema), importa tus tareas de **Todoist, Google Tasks, Notion o un CSV**, y en el ordenador **se actualiza sola**.

**Todo es gratis y para todos**: no hay planes de pago, anuncios ni compras dentro de la app.

**Web: [whider.com](https://whider.com)** — la portada presenta WHIDER, sus novedades y preguntas frecuentes, y ofrece la descarga para tu dispositivo (en el ordenador, Windows, macOS o Linux; en el iPhone, cómo añadirla desde Safari; en Android, Google Play, próximamente). También [en inglés](https://whider.com/en/). La app está en español y en inglés (Ajustes → Idioma); en el ordenador y en Android, el inglés llega con su próxima versión. La app en el navegador está en [`/app`](https://whider.com/app).

**Diseño sencillo y propio**: fondo grafito (o un gris muy claro), texto casi blanco, **líneas finas** en lugar de tarjetas con sombra, títulos grandes y **blanco** (negro en el tema claro) para lo que se puede tocar. El único color «de verdad» es el de la **importancia** de cada tarea: **urgente en rojo, importante en naranja, destacada en amarillo** y normal en gris. Una sola tipografía, **Inter**, en todo; iconos de trazo redondeado, como los de Apple, que se rellenan en la pestaña activa. En el móvil, una **barra flotante** y redondeada con cuatro secciones y el **«+» en el centro**, y arriba a la derecha Personas y **tu foto** (tu cuenta y los ajustes); en el ordenador, una **barra superior** con las secciones junto al logotipo (la abierta, en una píldora blanca) y, a la derecha, buscar, **«Nueva tarea»** y tu foto con tu nombre.

<p align="center">
  <img src="sitio/img/pc-hoy.webp" width="900" alt="WHIDER en el ordenador: Inicio con el campo para añadir, «Cada día» y «Por hacer» por importancia">
</p>

---

## 🧩 Estructura de WHIDER

| Apartado | Objetivo |
| --- | --- |
| **Inicio** | Lo que tienes que hacer hoy, por importancia, y lo que repites cada día. Lo primero que ves al abrir. |
| **Tareas, Calendario y Cuaderno** | Organizar: categorías y filtros, el calendario (también tus calendarios de Google, Outlook o Apple) y tus notas. |
| **Personas** | Chats, contactos y equipos, solo si trabajas con otros (si no, se quita de la barra). |

### Todo incluido, gratis

| | Qué incluye |
| --- | --- |
| **Tareas** | **Importancia** en cuatro niveles y en color · **tareas de cada día** (cada día, días laborables o los días que elijas) · categorías con icono y color · **filtros** sin límite y vista de **tablero** · selección múltiple · subtareas, notas, avisos y repeticiones · escribir en lenguaje natural («Gimnasio cada lunes y jueves a las 7 !!») |
| **Calendario** | Mes, semana y **día** por horas (arrastrar y estirar), agenda, exportar a `.ics`, el panel **«Por planificar»** (ordenador) y tus **calendarios de Google, Outlook o Apple** dentro, por su enlace |
| **Cuaderno** | Páginas por bloques, fotos y archivos adjuntos, bases de datos (tabla, tablero, lista, calendario y galería) y plantillas |
| **Personas** | Invitar por enlace, QR o código, **chats** y **equipos** con su chat, sus tareas y sus páginas compartidas |
| **General** | Tema oscuro o claro, español o inglés, avisos y sonidos, copia en la nube con cuenta, una presentación que **adapta la app a ti** y funciona sin conexión |

<p align="center">
  <img src="docs/capturas/pc-70-cuaderno.jpg" width="440" alt="Cuaderno: página de proyecto con su base de datos en tablero">
  <img src="docs/capturas/pc-70-basedatos.jpg" width="440" alt="Cuaderno: base de datos en tabla con propiedades">
</p>

---

## 💻 WHIDER para ordenador

| Sistema | Descarga | Instalación |
| --- | --- | --- |
| **Windows 10 y 11** | [WHIDER-Setup.exe](https://github.com/McTn4/whider-2.0-PREMIUM/releases/latest/download/WHIDER-Setup.exe) | Ábrelo y se instala solo (crea un acceso directo). Si aparece «Windows protegió su PC»: **Más información → Ejecutar de todas formas** (la app no está firmada con un certificado de pago). Se actualiza sola. |
| **macOS con Apple Silicon** (M1 o posterior) | [WHIDER-mac-arm64.dmg](https://github.com/McTn4/whider-2.0-PREMIUM/releases/latest/download/WHIDER-mac-arm64.dmg) | Arrastra WHIDER a Aplicaciones y ábrela. Si macOS no te deja: **Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente**, y otra vez cuando lo pregunte (la app no está firmada con un certificado de pago). Avisa de cada versión nueva. |
| **macOS con Intel** | [WHIDER-mac-x64.dmg](https://github.com/McTn4/whider-2.0-PREMIUM/releases/latest/download/WHIDER-mac-x64.dmg) | Igual que la anterior. |
| **Linux** (cualquiera) | [WHIDER-linux.AppImage](https://github.com/McTn4/whider-2.0-PREMIUM/releases/latest/download/WHIDER-linux.AppImage) | Dale permiso de ejecución y ábrela. Se actualiza sola. En Ubuntu 22.04 o posterior necesita `libfuse2` (`sudo apt install libfuse2`). |
| **Debian, Ubuntu y Mint** | [WHIDER-linux.deb](https://github.com/McTn4/whider-2.0-PREMIUM/releases/latest/download/WHIDER-linux.deb) | `sudo apt install ./WHIDER-linux.deb` o el instalador de programas. No necesita `libfuse2`; avisa de cada versión nueva. |

La portada los ofrece en [whider.com/descargar](https://whider.com/descargar), destacando el de tu sistema, y cada versión publicada los trae todos en la pestaña **[Releases](https://github.com/McTn4/whider-2.0-PREMIUM/releases)**, con sus novedades. **Desde la 1.1 la app se actualiza sola** en Windows y en Linux (AppImage) y avisa de cada versión nueva en macOS y en Linux (.deb, nuevo en la 1.1, que no necesita `libfuse2`). La app también funciona en el navegador del ordenador con el mismo diseño, en [`/app`](https://whider.com/app).

**Pensada para pantalla grande, ratón y teclado**
- **Barra lateral**: el logotipo, *Buscar*, **Inicio, Tareas, Calendario, Cuaderno y Personas** (con el icono relleno en la que estás) y **«Nueva tarea»**; debajo, tus **categorías** y **filtros**, y abajo tu cuenta y los ajustes. Los contadores y el tamaño se eligen en *Ajustes → Lo que ves*.
- **Inicio a dos columnas**: a la izquierda, el campo para añadir, **«Cada día»** y **«Por hacer»** por importancia; a la derecha, **los próximos 7 días**, la agenda de tus calendarios, **quién te está esperando** (mensajes y solicitudes) y tus páginas recientes.
- **Varias tareas a la vez**: `Ctrl`/`⌘` clic, `Mayús` clic o `Ctrl A` y una barra para cambiar fecha, hora, prioridad, categoría, repetición y avisos, duplicar, completar o eliminar (con Deshacer). Arrastra cualquiera de ellas y se mueven todas.
- **Cuaderno** con el árbol de páginas a la izquierda y la página a lo ancho; **chats** con la lista y la conversación a la vez.
- **Calendario grande**: el **mes** con las tareas dentro de cada día y el día elegido al lado, y la **semana en 7 columnas por horas** con la hora actual. Haz clic en un hueco para crear una tarea a esa hora y **arrastra** cualquier tarea a otro día u otra hora.
- **Editor en un panel a la derecha**, sin perder de vista la lista; diálogos centrados y la creación rápida arriba, como una barra de comandos.
- **Campo para añadir** en Inicio y en cada lista (y, en el calendario, un clic en un día o en una hora): escribe y pulsa Intro (entiende fecha, hora, `#lista`, `!` de importancia y «cada día»).
- **Clic derecho** en una tarea: completar, editar, pasarla a hoy, a mañana o al lunes, cambiar la importancia o la lista, marcarla «En curso» o eliminarla.
- **Arrastra** una tarea a una categoría del panel de Tareas para moverla; a «Inicio» (en la barra superior) o a «Hoy» para hacerla hoy; o a un día del calendario.
- **Buscar** (`Ctrl K` / `⌘ K`): encuentra tareas y listas, ve a cualquier sección o crea la tarea con lo que has escrito.

**Atajos de teclado** (pulsa `?` para verlos en la app)

| Atajo | Acción |
| --- | --- |
| `N` · `Alt N` | Nueva tarea · nueva página del Cuaderno |
| `Ctrl K` · `/` | Buscar tareas, páginas, personas y acciones |
| `1` … `5` | Inicio · Tareas · Calendario · Cuaderno · Personas |
| `/` en una página | Menú de bloques del Cuaderno (títulos, listas, casillas, tablas, bases de datos…) |
| `Ctrl ,` | Ajustes |
| `↑` `↓` · `Espacio` · `Intro` · `Supr` | Moverse por la lista · completar · editar · eliminar |
| `←` `→` · `T` · `M` `S` `D` `A` | En el calendario: anterior y siguiente · hoy · mes, semana, día y agenda |
| `Ctrl` clic · `Mayús` clic · `Ctrl A` | Seleccionar varias tareas · un tramo · todas (`Espacio` las completa, `Supr` las elimina) |
| `Ctrl Intro` · `Esc` | Guardar · cerrar |

**La app de escritorio**
- Ventana con la franja de título integrada en el diseño (Windows y macOS); recuerda su tamaño y posición.
- **Sigue en la bandeja del sistema** al cerrar la ventana para avisarte de tus tareas, y puede **abrirse al iniciar el ordenador** (Ajustes → App de escritorio). Desde la bandeja: abrir, nueva tarea, buscar, las tareas de hoy, una página nueva y salir.
- Notificaciones del sistema y aviso en el icono de la barra de tareas cuando hay tareas vencidas.
- **Entrar con Google o Microsoft** (y con Apple, cuando esté configurado): se abre tu navegador, eliges la cuenta y vuelves a la app ya dentro (ninguno de los tres permite iniciar sesión dentro de otras apps). Las cuentas de correo y contraseña de antes entran directamente.
- Funciona sin conexión: la app web va dentro y tus datos se guardan en el ordenador y en tu cuenta.

<p align="center">
  <img src="docs/capturas/pc-02-calendario-mes.jpg" width="440" alt="Calendario: mes">
  <img src="docs/capturas/pc-03-calendario-semana.jpg" width="440" alt="Calendario: semana por horas">
</p>
<p align="center">
  <img src="docs/capturas/pc-04-editor.jpg" width="440" alt="Editor en panel lateral">
  <img src="docs/capturas/pc-05-buscar.jpg" width="440" alt="Buscar tareas y acciones">
</p>

---

## 🧭 Organización

En el ordenador, las secciones están en la **barra superior**, junto al logotipo; Tareas tiene además su propio panel a la izquierda (vistas, categorías y filtros) e Inicio, el mes a la derecha. En el móvil, una **barra flotante** abajo con cuatro secciones y el botón **+** en el centro; **Personas** está arriba, junto a tu foto (solo si trabajas con otros; se elige en la presentación y en *Ajustes → Lo que ves*):

| Pestaña | Qué encontrarás |
| --- | --- |
| **Inicio** | Arriba, un **campo para escribir** la tarea, con su **importancia** y **«Cada día»**. Debajo, **«Cada día»** (lo que repites a diario, tachado en su sitio cuando lo haces) y **«Por hacer»**: lo de hoy y lo vencido, **de lo más importante a lo menos** (lo que ya empezaste, delante; lo vencido, con su fecha en rojo). Lo hecho, plegado al final, y la agenda de tus calendarios. Arriba a la derecha, **tu foto**: tu cuenta y los Ajustes. |
| **Tareas** | Buscador, **listas inteligentes** (Hoy · Cada día · Programadas · Prioritarias · Todas) y **Mis categorías** (las que crees: al empezar no hay ninguna), cada una con su página, y tus **filtros**. En el ordenador, todo eso en un panel a la izquierda y la lista a la derecha. |
| **Calendario** | Vistas de **Mes**, **Semana por horas** y **Agenda**: **toca un día o una hora y escribe la tarea ahí mismo**. Con tus tareas que se repiten, los eventos de tus calendarios y, si tienes categorías, su filtro. |
| **Cuaderno** | Tus páginas: favoritas, recientes y todas, con búsqueda, plantillas y papelera. |
| **Personas** | Tu tarjeta para invitar (enlace, QR o código), las solicitudes, **tus chats recientes**, tus **contactos** y tus **equipos**. En el móvil, arriba junto a tu foto. |
| **+** | En el centro de la barra (en el ordenador, «Nueva tarea», arriba). **Creación rápida** desde cualquier pantalla: escribe «Llamar a Ana mañana a las 10 #trabajo !!» y WHIDER pone la fecha, la hora, la categoría y la importancia. |

Arriba a la derecha de cada pantalla está **tu foto**: abre tu cuenta, con unos interruptores rápidos (tema oscuro, sonidos), los **Ajustes**, la ayuda y «Cerrar sesión». En el ordenador, tu foto y tu nombre están en la barra superior y abren lo mismo en un panel amplio.

---

## ✨ Funciones

**Calendarios suscritos**
- **Ajustes → Calendario → Calendarios suscritos** (o «Calendarios» en el calendario): pega el enlace iCal (`.ics` o `webcal://`) de tu calendario de **Google**, **Outlook** o **Apple**, o el de los festivos, y sus eventos se ven en el calendario (mes, semana, día y agenda, con su hora y su duración) y en **Inicio**, en «Agenda de hoy». Hasta 10 calendarios, cada uno se puede ocultar o quitar.
- Se actualizan solos cada hora y siguen ahí sin conexión. Se ven, no se cambian (para eso, su propia app); desde la ficha de un evento, **Crear una tarea** lo convierte en una tarea con su día, hora y notas.
- Repeticiones, excepciones y zonas horarias como en el calendario original (también los cambios de hora). La lista va con tus ajustes, así que con cuenta la tienes en todos tus dispositivos.

**Cuaderno (antes «Apuntes»)**
- **Páginas por bloques**: texto, tres tamaños de título, listas, casillas, desplegables, citas, avisos destacados, código, separadores, tablas, imágenes, enlaces web, subpáginas, índice, **bases de datos**, **tareas de WHIDER** con su aviso y la **agenda de hoy**. Escribe `/` para el menú de bloques (o `#`, `-`, `[]`… al empezar la línea), arrastra cualquier bloque para moverlo y selecciona texto para darle formato.
- **Fotos y archivos adjuntos** (PDF, documentos, hojas de cálculo… hasta 15 MB cada uno): con *Adjuntar*, el menú `/`, pegando o arrastrándolos. Las fotos se ven en la página y en un visor a pantalla completa; los archivos, con su nombre, tipo y tamaño, se abren, se descargan o se quitan (con *Deshacer*). Se guardan en el dispositivo y en tu cuenta, así que siguen ahí al recargar y en tus otros dispositivos.
- **Páginas dentro de páginas**, con icono, portada, favoritas, papelera y búsqueda en todo el Cuaderno (también por el nombre de los archivos).
- **Bases de datos** con propiedades (texto, número, selección, varias opciones, estado, fecha, casilla, enlace, persona, creada y editada) y vistas de **tabla**, **tablero**, **lista**, **calendario** y **galería**, con filtros, orden y búsqueda. Cada fila es también una página.
- **Plantillas**: reunión, proyecto, diario, apuntes de clase, plan semanal, lista de lectura, hoja de ruta, wiki del equipo y contactos y clientes.
- **Páginas de equipo**: compártelas con un equipo y editadlas a la vez (los cambios se juntan bloque a bloque).
- Se guarda al momento, funciona sin conexión y se sincroniza con tu cuenta. Los apuntes de versiones anteriores se convierten solos en páginas.

**Inicio, por importancia, y tareas de cada día**
- **Importancia** en cuatro niveles: **urgente** (rojo), **importante** (naranja), **destacada** (amarillo) y normal. Se ve en el círculo de cada tarea, se escribe al lado («Urgente», «Importante») y ordena Inicio. Se elige al escribir la tarea (con el botón *Importancia* o con `!`, `!!` y `!!!`) o tocándola.
- **Tareas de cada día**: una tarea puede repetirse **cada día**, los **días laborables** o los **días de la semana que elijas** («Gimnasio cada lunes, miércoles y viernes a las 7»). Salen en «Cada día» de Inicio y tienen su lista en Tareas; si un día se quedan sin hacer, **pasan solas al siguiente día que les toca**: no se acumulan como vencidas.
- **Tus hábitos de antes** son ahora tareas de cada día, con su horario (que pasa a ser su aviso) y su objetivo en el título; su historial sigue guardado en tu cuenta.
- **Empieza vacía**: sin tareas, tutoriales ni categorías de ejemplo; añades solo lo tuyo. La presentación pide tu nombre, si la usarás con otras personas (si no, la sección Personas no está) y los avisos. Se repite en *Ajustes → Ayuda → Adaptar WHIDER a ti*.

**Personas, equipos y chats**
- **Contactos** (de amigos o de trabajo), en una sola lista. Se añaden con tu **enlace de invitación**, tu **código QR** (se escanea con la cámara del móvil o del ordenador) o tu código `WH-…`. El enlace funciona aunque la otra persona aún no tenga la app: la página de invitación la abre o le dice dónde descargarla.
- **Equipos** con sus miembros, su enlace para entrar, su **chat** y sus **páginas del Cuaderno**.
- **Chats** con cada contacto y con cada equipo (Intro envía; Mayús + Intro, salto de línea): responder, reaccionar, editar y borrar tus mensajes, y compartir **tareas**, **páginas** y ánimos (quien los recibe los añade a lo suyo con un toque). Avisos de mensajes nuevos con la app abierta y contadores en Personas (en la barra superior del ordenador y arriba, junto a tu foto, en el móvil).
- Tus contactos solo ven tu **nombre y tu foto** (o tu inicial); nunca tus tareas ni tu Cuaderno, salvo lo que compartas.

**Cuentas y copia en la nube**
- Se entra con **Google o Microsoft**, y con **Apple** en cuanto esté configurado del todo (hasta entonces, su botón no sale). En Android, Google con el selector nativo de cuentas del teléfono; Microsoft y Apple, en el navegador, que vuelve a la app ya dentro. No hace falta crear otra contraseña.
- Las cuentas con **correo y contraseña** de versiones anteriores siguen entrando (y recuperan la contraseña por correo); ya no se crean cuentas nuevas así.
- Tus tareas, categorías, tu Cuaderno y tus ajustes se guardan en tu cuenta y se **sincronizan al momento** entre dispositivos; los cambios de varios dispositivos se fusionan sin perder nada.
- Funciona sin internet y sincroniza al volver la conexión. Cerrar sesión y **eliminar la cuenta** desde tu cuenta (toca tu foto).
- Si usabas WHIDER **sin cuenta**, tus datos siguen en el dispositivo y pasan a tu cuenta al entrar.
- Configuración: [docs/CONFIGURAR-CUENTAS.md](docs/CONFIGURAR-CUENTAS.md).

**Tareas y listas**
- **Creación rápida en lenguaje natural**: «mañana», «el lunes», «el 15», «20/11», «en 3 días», «a las 5 de la tarde», «cada día», «cada lunes y jueves», «#lista» y «!»/«!!»/«!!!» para la importancia. Lo detectado aparece en etiquetas que puedes descartar; con Intro se añade y queda listo para la siguiente.
- **En curso**: marca una tarea como empezada (clic derecho o el editor) y sale la primera en Inicio, con medio círculo relleno.
- **Color de categoría** opcional (verde, azul, turquesa, violeta o rosa): un punto junto a su nombre en las tareas y el calendario, y su icono en color en el panel de Tareas.
- **Listas** propias, más cinco **listas automáticas** que se rellenan solas (Hoy, Cada día, Programadas, Prioritarias y Todas).
- **Importar desde otras apps** (*Ajustes → Datos* o la paleta de comandos): **Todoist** (CSV de cada proyecto), **Google Tasks** (Google Takeout), **Notion** (CSV de una base de datos), **calendarios** `.ics` de Google, Outlook o Apple (con su hora y zona horaria, duración y repetición) y cualquier **hoja de cálculo** CSV eligiendo qué columna es cada cosa. Antes de importar se ve una vista previa con las categorías nuevas, las tareas que ya tienes (no se duplican) y lo que no se entendió; durante un día se puede **deshacer**.
- **Compartir con WHIDER**: desde otra app (Android) o desde el menú *Compartir* del sistema (web instalada), un texto o un enlace se convierte en una tarea nueva.
- Fecha con **calendario integrado**, hora, **subtareas**, **notas** y **repeticiones** (cada día, días laborables, cada semana —en uno o varios días— y cada mes).
- **Gestos**: desliza → para completar y ← para eliminar, con **Deshacer**.
- Búsqueda en títulos, notas y subtareas; orden por fecha, prioridad, recientes o título.
- Si cierras el editor con cambios sin guardar, WHIDER te pregunta antes de descartarlos.

**Avisos**
- **Recordatorio previo** configurable (de 5 minutos a 1 día antes) y **aviso si no la haces** al vencer el plazo, repetible cada 10, 20 o 60 minutos.
- **Horas de silencio**: sin sonidos ni notificaciones en tu horario de descanso.
- En la app Android, los recordatorios **suenan aunque la app esté cerrada** y se restauran al reiniciar el móvil. En la web llegan **mientras WHIDER está abierta** y, en un móvil, mientras está en pantalla (en el iPhone, añadida a la pantalla de inicio): cerrada, una web no puede avisar sin un servidor que mande los avisos.

**Calendario**
- **Mes**: un punto por tarea pendiente (hasta tres), uno rojo si hay algo vencido y uno hueco para las repeticiones futuras; menú para saltar de mes y el día elegido con sus tareas por hora y un campo para **añadir directamente a ese día**.
- **Semana**: tira de 7 días con su progreso y el **día por horas** con la hora actual; **toca un hueco** para crear una tarea a esa hora y **mantén pulsada una tarea para arrastrarla** a otra hora.
- **Agenda**: lo vencido y los próximos 30 días, día a día.
- Las tareas que se repiten se ven también en los días futuros, filtro por lista y opción de ocultar las completadas.

**Tus datos no se pierden**
- Todo se guarda al instante en el dispositivo; en el APK además en un almacén nativo de Android, que los recupera aunque el sistema limpie el almacenamiento de la app.
- Con cuenta, también en la nube: al iniciar sesión en otro móvil lo recuperas todo.

**Ajustes**
- Tamaño de texto (4 niveles), densidad cómoda o compacta y movimiento reducido.
- Pantalla al abrir, lista por defecto, aviso por defecto, primer día de la semana, formato 12/24 h y confirmación al eliminar.
- *Lo que ves*: la sección Personas y, en el ordenador, el panel de Tareas (filtros y contadores), el calendario y el orden de las categorías.

---

## 📱 Pantalla y Android

- **Widget «Hoy»** para la pantalla de inicio: las tareas de hoy (lo urgente primero), cuántas llevas y un botón para añadir.
- **Avisos a la hora exacta** (Android 12+), si lo permites en *Ajustes → Avisos*; sin el permiso (en Android 14 y posteriores viene quitado), los recordatorios llegan igualmente, pero Android puede retrasarlos hasta una hora. La app lo ofrece en Inicio cuando hay una tarea con hora.

> **Descarga el APK de pruebas**: [WHIDER-android.apk](https://github.com/McTn4/whider-2.0-PREMIUM/releases/latest/download/WHIDER-android.apk), en cada versión publicada (pestaña **[Releases](https://github.com/McTn4/whider-2.0-PREMIUM/releases)**); la app avisa cuando hay una nueva. El **paquete para Google Play (AAB)** queda en los artefactos de cada compilación (**Actions → Compilar APK**). Cómo publicarla: [`docs/PUBLICAR-EN-GOOGLE-PLAY.md`](docs/PUBLICAR-EN-GOOGLE-PLAY.md).

- Los **enlaces de invitación** (`https://whider.com/i/…`) abren la app directamente, y el lector de **códigos QR** usa la cámara trasera.

- Preparada para Google Play: apunta a **Android 16 (API 36)** y se dibuja **de borde a borde**, apartando el contenido de la barra de estado, la de navegación, la muesca y el teclado; detrás de las barras se ve el mismo fondo que la app.
- Se adapta a móviles pequeños (360 px), grandes, en horizontal y a tablets.
- Tamaño del texto: la primera vez sigue el tamaño de letra del sistema (normal, grande o enorme) y después se elige en **Ajustes → Apariencia**, sin descuadrar el diseño.
- Teclado: los formularios se redimensionan para no quedar tapados.
- Icono adaptable (Android 8+) con la W en blanco sobre negro, icono temático (Android 13+) e icono propio en la barra de notificaciones.
- Botón **Atrás** (también con el gesto predictivo de Android 16): cierra menús y hojas, vuelve a la página anterior (de una lista a Tareas, del Perfil a la pestaña en la que estabas o dentro de Ajustes), después a la pestaña inicial y solo entonces sale.

---

## ▶️ Probar en el navegador

Con Python 3.8 o superior:

```bash
python serve.py
```

Se abre `http://localhost:8080` y la consola muestra también la dirección para el móvil en tu red Wi‑Fi. Opciones: `python serve.py 9000` (otro puerto) y `python serve.py --no-open`. En local la app está en `/` y en `/app`, y la portada en `/sitio/`.

## 🌐 La web (Vercel)

| Dirección | Qué es |
| --- | --- |
| `/` | **Portada** ([`sitio/index.html`](sitio/index.html)): qué es WHIDER, «Abrir en el navegador» y la descarga según el dispositivo. En el ordenador destaca su sistema (Windows, macOS o Linux) con el tamaño de cada instalador; en el móvil muestra **Google Play · Próximamente** y cómo añadir la web a la pantalla de inicio. Quien ya usa WHIDER en ese navegador entra directo a la app (`/?inicio` enseña la portada igualmente). |
| `/app` | La app en el navegador (la misma `index.html` que usan Android y el ordenador). |
| `/descargar` | Lleva a la sección de descarga de la portada (también desde **Ajustes → Descargar la app** en la web). |
| `/i/…` | Invitaciones: abren la app o la web y ofrecen las mismas descargas. |
| `/privacidad/` | Política de privacidad; «Eliminar mi cuenta» abre `/app#cuenta`. |
| `/normas/` | Normas de uso de los chats, los equipos y los perfiles (las exige Google Play). Las mismas que en Ajustes → Privacidad. |
| `/en/`, `/privacy/` y `/terms/` | La portada, la política de privacidad y las normas de uso en inglés ([`sitio/en/index.html`](sitio/en/index.html), [`privacy/index.html`](privacy/index.html), [`terms/index.html`](terms/index.html)). |
| `/api/calendario` | Trae un calendario `.ics` para los calendarios suscritos ([`api/calendario.js`](api/calendario.js)), sin guardarlo, solo de direcciones públicas y con límites de tamaño, tiempo y uso. |
| `/mcp` | El **conector de Claude** ([`api/mcp.js`](api/mcp.js)): Claude ve y gestiona tus tareas. Ver [WHIDER en Claude](#-whider-en-claude). |
| `/cuenta/` | A donde llevan los enlaces de los correos de la cuenta: elegir otra contraseña, confirmar el correo ([`cuenta/index.html`](cuenta/index.html)). Cómo activarla: [`docs/CORREOS-DE-LA-CUENTA.md`](docs/CORREOS-DE-LA-CUENTA.md). |
| `/conectar/` y `/oauth/…` | La página donde das permiso a Claude con tu cuenta de WHIDER y el inicio de sesión del conector ([`api/oauth.js`](api/oauth.js)). |

Vercel ejecuta `node tools/web-build.js` (ver [`vercel.json`](vercel.json)), que deja en `dist/` la portada como `index.html` y la app como `app.html`, servida en `/app`. Para verla igual en local: `node tools/web-build.js` y sirve `dist/` con esas mismas reglas. Las direcciones de descarga están todas en [`sitio/descargas.js`](sitio/descargas.js): cuando WHIDER esté en Google Play, basta con poner su enlace en `play`.

Si tienes [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) instalado, el servidor crea además un enlace HTTPS temporal: ábrelo en Chrome del móvil y usa **⋮ → Instalar aplicación** para instalarla como app.

## 🤖 WHIDER en Claude

Conecta WHIDER con [Claude](https://claude.ai) y pídele lo que harías tú en la app: «¿qué tengo hoy?», «pasa estas notas
a tareas», «reprograma lo vencido», «hazme la revisión de la semana». Claude usa tus tareas de verdad, con la misma lógica
que la app (tareas de cada día, repeticiones, importancia), y lo que cambia llega al momento a todos tus dispositivos.

1. En Claude, abre la [página de conectores](https://claude.ai/customize/connectors), pulsa **+ → Añadir conector
   personalizado**, pega la dirección `https://whider.com/mcp` y pulsa **Continuar** y **Añadir**.
2. **Conectar**: entra con tu cuenta de WHIDER y pulsa **Permitir**.
3. En cada conversación, actívalo en **+ → Conectores**.

Con la próxima actualización, **Ajustes → Claude** tendrá estos pasos con la dirección
para copiar y un botón que abre Claude; ahí verás si está conectado (desde cuándo y su último uso) y lo desconectarás al
momento. Hasta entonces, para desconectarlo, quita el conector en Claude.

En Claude Code: `claude mcp add --transport http whider https://whider.com/mcp` (y `/mcp` para entrar), o el
plugin de [McTn4/whiderplugin](https://github.com/McTn4/whiderplugin), que trae además tres habilidades: planificar el
día, la revisión semanal y pasar un texto a tareas. Claude no ve tu Cuaderno, tus amigos ni tus
mensajes. Todo el detalle, la seguridad y cómo se mantiene: [docs/CONECTAR-CON-CLAUDE.md](docs/CONECTAR-CON-CLAUDE.md).

## 🛠️ Abrir y compilar la app de escritorio

Con Node.js 20 o superior:

```bash
cd desktop
npm install
npm start
```

`npm start` copia la app web a `desktop/www` y abre WHIDER. Para crear el instalador de tu sistema: `npm run dist` (queda en `desktop/dist`).

## 🛠️ Compilar el APK (Android Studio)

1. Sincroniza la web con el proyecto Android:
   ```bash
   python package_apk.py --sync
   ```
2. Abre la carpeta **`android/`** en Android Studio (JDK 17 o superior) y pulsa **Run**, o desde la terminal:
   ```bash
   cd android
   ./gradlew assembleDebug
   ```
3. El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`.

---

## 📂 Estructura

```text
.
├── index.html              # Estructura de la app + iconos de trazo redondeado (SVG propio, rellenos en la pestaña activa)
├── manifest.json           # PWA: iconos y accesos directos (nueva tarea, nueva página, tareas de hoy, chats)
├── sw.js                   # Funcionamiento sin conexión y clic en notificaciones
├── sitio/                  # La web: portada (index.html), enlaces de descarga (descargas.js) y capturas (img/)
├── i/index.html            # Página de las invitaciones (enlaces y QR): abre la app o la web, o enseña a descargarla
├── privacidad/index.html   # Política de privacidad pública (la que pide Google Play) y cómo eliminar la cuenta
├── normas/index.html       # Normas de uso públicas; en inglés, terms/index.html
├── .well-known/            # assetlinks.json: los enlaces de invitación abren la app de Android (App Links)
├── css/
│   ├── tokens.css          # Colores (y los de la importancia), Inter, radios de esquina, tamaños y movimiento
│   ├── layout.css          # Pantalla de carga, estructura, cabecera y la barra flotante del móvil (con el «+»)
│   ├── components.css      # Filas de tarea, celdas agrupadas, botones en cápsula, hojas, alertas, menús, interruptores…
│   ├── screens.css         # Estilos de cada pantalla
│   ├── social.css          # Personas, chats, fotos de perfil, invitaciones y QR
│   ├── cuaderno.css        # Cuaderno: editor por bloques y bases de datos (se carga al abrirlo)
│   └── desktop.css         # Ordenador: barra superior, panel de Tareas, diálogos, calendario grande, ratón y teclado
├── firestore.rules         # Reglas de seguridad: tus datos solo tuyos; perfiles, buzón, equipos y chats solo de sus miembros
├── firebase.json           # Configuración de Firebase (reglas, hosting y emuladores)
├── vercel.json             # Publicación de la web: compilación (tools/web-build.js), /app y /descargar
├── js/
│   ├── config.js           # ← Configuración de cuentas (Firebase) y enlaces: ver docs/CONFIGURAR-CUENTAS.md
│   ├── vendor/             # SDK de Firebase empaquetado (funciona sin CDN), generador y lector de códigos QR
│   ├── core/               # util, schema (datos y tareas de cada día), store, parse (lenguaje natural), audio, notify,
│   │                       #   auth (cuentas), sync (nube), files (archivos adjuntos del Cuaderno), pages y pagesync
│   │                       #   (Cuaderno), calendars e ical (calendarios suscritos), community (personas y equipos),
│   │                       #   chat (chats) e invite (enlaces y QR)
│   ├── ui/                 # avisos, menús, hojas, controles, perfil, tu cuenta (account), editor, creación rápida, fila de tarea,
│   │                       #   diseño (layout), barra superior (topbar), búsqueda, atajos, selección múltiple (select),
│   │                       #   filtros, fotos de perfil (avatar) y, para el Cuaderno, blocks (editor)
│   │                       #   y dbview (bases de datos)
│   ├── screens/            # home (Inicio), tasks, calendar, notes (Cuaderno), friends (Personas), chats, onboarding
│   │                       #   (presentación), settings (Ajustes)…
│   ├── router.js
│   └── app.js
├── icons/                  # Logotipo (SVG) e iconos PNG 192/512/maskable
├── fonts/                  # Inter (variable, 100–900 y tamaño óptico), local, con su licencia OFL
├── desktop/                # App de escritorio (Electron): ventana, bandeja, acceso por el navegador (lib/acceso.js)
├── entrar/                 # Página web para entrar desde la app de Android (Microsoft y Apple) y desde el icono del iPhone
├── conectar/               # Página para dar permiso a Claude con tu cuenta de WHIDER (el conector de Claude)
├── api/                    # Funciones de Vercel: calendario.js (calendarios suscritos), mcp.js y oauth.js (Claude)
├── servidor/               # El conector de Claude: herramientas, inicio de sesión (OAuth) y la lógica de la app en el servidor
├── android/                # Proyecto nativo (WebView + recordatorios + notificaciones), API 36
├── tools/
│   ├── web-build.js        # Prepara la web para Vercel en dist/ (portada en /, app en /app)
│   ├── servir-web.py       # Sirve dist/ en local con las mismas reglas que vercel.json
│   ├── iconos/             # Generador de la colección de iconos y su muestrario
│   ├── capturas/           # Capturas de la portada, imágenes de Google Play y de redes, y recorrido por las pantallas
│   └── firebase-bundle/    # Cómo regenerar js/vendor/firebase.js
├── tests/
│   ├── unit/               # Lógica sin navegador (node --test): fechas, lenguaje natural, tareas, sincronización…
│   ├── e2e/                # Recorridos reales con Playwright: app, web, cuentas (emuladores) y escritorio
│   └── run.mjs             # Lanzador de las pruebas (arranca servidores y emuladores si hace falta)
├── types/whider.d.ts       # Tipos comunes para la comprobación progresiva con TypeScript
├── package.json            # Herramientas de desarrollo y comandos (npm run check, npm test…)
├── serve.py                # Servidor local para PC y móvil
└── package_apk.py          # Copia la web a android/…/assets/www y crea el ZIP del proyecto
```

Cómo instalar, ejecutar, probar y compilar todo desde cero: [docs/DESARROLLO.md](docs/DESARROLLO.md).

## 🚀 Para quien publica la app

- **Versiones**: la versión está en `package.json` y se cambia con `node tools/version.js 1.2.0`; al subirla a `main`, GitHub publica la versión con todos los instaladores y las notas de [`CHANGELOG.md`](CHANGELOG.md). Paso a paso: [`docs/PUBLICAR-UNA-VERSION.md`](docs/PUBLICAR-UNA-VERSION.md).
- **Lo nuevo de la 1.0**: cómo verlo antes de que esté para todo el mundo y qué hacer ese día está en [`docs/LO-NUEVO.md`](docs/LO-NUEVO.md); qué se está haciendo y por qué, en [`docs/PLAN-1.0.md`](docs/PLAN-1.0.md).
- **Google Play**: la guía paso a paso (clave de subida, secretos de GitHub, Play Console, seguridad de los datos y las huellas de la firma de Google) está en [`docs/PUBLICAR-EN-GOOGLE-PLAY.md`](docs/PUBLICAR-EN-GOOGLE-PLAY.md).
- **Cuentas y nube**: [`docs/CONFIGURAR-CUENTAS.md`](docs/CONFIGURAR-CUENTAS.md) (Google, Microsoft y Apple). Publica las reglas de [`firestore.rules`](firestore.rules) en *Firebase → Firestore Database → Reglas* (y [`storage.rules`](storage.rules), si usas Storage) cada vez que cambien.
- **Archivos del Cuaderno**: se guardan en Firestore en trozos de menos de 1 MB, sin Cloud Storage (que exige el plan de pago de Firebase); en el plan gratuito caben 1 GB de datos en total. Si crecen mucho, pueden ir a Firebase Storage con `storage: true` en `js/config.js` (preparado y probado; pasos en [`docs/CONFIGURAR-CUENTAS.md`](docs/CONFIGURAR-CUENTAS.md)).
- **Sincronización**: los cambios se suben al momento y lo que cambia en otro dispositivo llega en un par de segundos (la app escucha la nube en lugar de consultarla cada poco; sin escuchas, la consulta cada 15 segundos); si algún día se queda corto el plan gratuito de Firebase (50 000 lecturas al día), basta con pasar al plan de pago por uso. Cifras en [docs/COSTES.md](docs/COSTES.md).

## 🔒 Privacidad

Se entra con Google o Microsoft (y con Apple, cuando esté configurado), y los datos se guardan en tu proyecto de Firebase (y en el dispositivo, para usarla sin conexión), protegidos por reglas que solo permiten a cada usuario acceder a lo suyo ([`firestore.rules`](firestore.rules)). Tus contactos solo ven tu perfil público (tu nombre y tu foto o tu inicial), nunca tus tareas ni tu Cuaderno. Los mensajes de un chat solo los leen sus miembros, y las páginas de un equipo y sus archivos adjuntos, solo los miembros del equipo. WHIDER nunca ve ni guarda contraseñas (las gestionan Google, Microsoft, Apple o, en las cuentas de correo de antes, Firebase Authentication), no muestra publicidad y permite eliminar la cuenta y todos sus datos de la nube (también el Cuaderno con sus archivos, el perfil público y el código de contacto) desde tu cuenta o, sin la app, desde la web (`https://whider.com/app#cuenta`). Política completa: [`privacidad/index.html`](privacidad/index.html), publicada en `https://whider.com/privacidad/`.

---

---

## 📝 Novedades

Todas las versiones y lo que trae cada una: [`CHANGELOG.md`](CHANGELOG.md) (también en la app: Ajustes → Ayuda → Novedades).

Cada versión tiene su **número público**, uno solo (1.0, 2.0, 3.0…): el que se ve en la app, en la web, en Google Play y
en GitHub. **WHIDER 1.0** es la versión 2.3.3 y sus correcciones (2.3.4…); a Google Play va siempre la última. Por
dentro la numeración sigue para que las actualizaciones automáticas funcionen; ver [`docs/PUBLICAR-UNA-VERSION.md`](docs/PUBLICAR-UNA-VERSION.md). Las de debajo
de «WHIDER 1.0» son las versiones anteriores, con su número de entonces.

### WHIDER 1.0 · llegada a Google Play (2.3.3)

- **Entrar, más rápido y sin errores**: la pantalla de acceso prepara las cuentas en cuanto se abre, y solo ofrece lo
  que funciona (si Apple no está configurado del todo, su botón no aparece hasta que lo esté).
- **La web, con su portada**: `whider.com` enseña siempre qué es WHIDER y cómo descargarla; la app está en
  «Abrir WHIDER» (`/app`).
- **Más ágil con muchas tareas**: Inicio, el Calendario y el Cuaderno se pintan antes al cambiar de pantalla, y marcar
  una tarea cuesta menos.
- Preparado para entrar en la misma pestaña (web) y en una pestaña dentro de la app (Android), sin ventanas: se activa
  con `ownAuthDomain` en `js/config.js` (pasos en [`docs/CONFIGURAR-CUENTAS.md`](docs/CONFIGURAR-CUENTAS.md)).

### 2.3 (se publicó como «WHIDER 1.1», «1.1.1» y «1.1.2»)

- **Widget para la pantalla de inicio** (Android), **seguimiento de lo completado** (cada día y cada semana, con tu
  objetivo y tu racha) y **el calendario con todas tus tareas a la vista**.
- **Más funciones en cada tarea** (duplicar, repetir, subtareas, convertir en página), **copiar y pegar bloques** en el
  Cuaderno y **Ajustes más completos**, con buscador.
- El calendario y el Cuaderno del móvil, ordenados y alineados.

### 2.2.2 (se publicó como «WHIDER 1.0»)

- **El Cuaderno, fiable en el móvil**: se desplaza con el dedo hasta lo último (ya no queda debajo de la barra
  flotante) y lo que escribes justo antes de cerrar la app se guarda al momento y llega a tus otros dispositivos.
- **Botones pequeños más fáciles de tocar** en el móvil, sin cambiar cómo se ven, y el título de la barra de arriba
  ya no se monta sobre los botones.
- Una plantilla nunca borra lo que ya hay en una página, y al cambiar de cuenta lo pendiente de la anterior no se
  aplica a la nueva.

### 2.2

- **Barra superior más clara** en el ordenador: las secciones junto al logotipo (la abierta, en una píldora blanca) y, a
  la derecha, buscar, «Nueva tarea» y tu foto con tu nombre.
- **Intro envía en los chats**, también en el móvil; Mayús + Intro hace un salto de línea.
- **Revisión de toda la app** en pantallas grandes y pequeñas: nada sale cortado (calendario con la ventana estrecha,
  móviles de 320 px y Ajustes).

### 2.1

- **Aspecto y orden propios**: fondo grafito en lugar del negro; en el ordenador, una barra superior con las
  secciones en el centro (y, en la app de Windows y macOS, también como barra de título), Tareas con su propio panel
  (vistas, categorías y filtros) e Inicio con el mes; en el móvil, una barra flotante con el «+» en el centro y
  Personas arriba, junto a tu foto.
- **Entrar con Google, Microsoft o Apple** (las cuentas de correo de antes siguen entrando); tu foto, en lugar del
  engranaje, abre tu cuenta, los ajustes y la ayuda.
- **Inicio** (antes «Hoy»), el calendario añade tareas tocando en él, «Cada día» en Tareas y una app que empieza vacía.

### 2.0

- **Más sencilla**: Hoy, Tareas, Calendario, Cuaderno y Personas. Fuera el personaje, Enfoque, Estadísticas,
  Informes, Automatizaciones, Marcas, Perfil y «Más» (sus datos se conservan en la cuenta).
- **Hoy por importancia**: campo para añadir la tarea con su importancia, «Cada día» y «Por hacer», con colores
  sencillos (urgente, importante, destacada y normal).
- **Tareas de cada día** (cada día, laborables o días de la semana elegidos); los hábitos se convierten en ellas solos.
- **Una presentación que adapta la app** a para qué la vas a usar.
- **Diseño nuevo** inspirado en X y en Apple, con Inter en todo.
- **WHIDER en inglés**, **calendarios suscritos** (Google, Outlook, Apple), **planificar arrastrando** en el ordenador
  y **sincronización al momento**.

Detalle completo en [`CHANGELOG.md`](CHANGELOG.md).

### 1.1

- **Importar** desde Todoist, Google Tasks, Notion, calendarios (.ics) o un CSV, con vista previa y deshacer.
- **Tema claro** (u «Como el sistema»), con contraste comprobado en todas las pantallas.
- **Hoy por estados** y tareas «En curso»; **color por categoría** y **prioridad legible** (también sin color).
- **Sincronización sin pérdidas** entre dispositivos y errores de la nube explicados.
- **Copias automáticas** sin cuenta (ordenador y Android) y **actualizaciones automáticas** en el ordenador.
- **Android**: widget «Hoy», compartir con WHIDER y avisos a la hora exacta.
- **Seguridad**: bloquear y denunciar, reglas más estrictas e informes de errores solo con permiso.
- **Ayuda** dentro de la app, instalar en el iPhone, la web en inglés y una web un 38 % más rápida.

Detalle completo en [`CHANGELOG.md`](CHANGELOG.md) y el porqué de cada cambio en [`docs/EVOLUCION-1.1.md`](docs/EVOLUCION-1.1.md).

### 1.0.0 (antes del lanzamiento)

La primera versión preparada para **Google Play**. La numeración empieza de nuevo; el historial anterior está en [`docs/HISTORIAL.md`](docs/HISTORIAL.md).

- **Todo gratis**: desaparecen los planes, los pagos, la pantalla de Planes, los candados y los avisos de Premium. Sistemas y automatizaciones, tablero, filtros y reglas sin límite, estadísticas de un año, informes completos con CSV y JSON, personalización del ordenador, invitar y crear equipos, gestionar el ordenador desde el móvil y las plantillas de un toque son para todos.
- **Personajes**: se retiran los personajes que eran de Premium (gema, dragón, astronauta, fénix y unicornio); quien tuviera uno pasa al de siempre y conserva su nombre. Los acabados, accesorios, efectos, fondos y marcos quedan disponibles para todos.
- **Nueva identidad visual**: **Outfit** en los títulos y las cifras grandes y **Onest** en el resto del texto, una **colección de iconos propia** (rejilla de 24, trazo único, contenedores de esquinas curvadas) y la misma forma curvada en toda la interfaz: casillas, botones, campos, tarjetas, hojas, el botón central y el dock. «Más» pasa a ser un índice en lista y el contenido arranca siempre a la misma distancia de la cabecera.
- **Accesibilidad**: textos secundarios con contraste AA, nombres accesibles coherentes, calendarios y gráficos bien descritos para lectores de pantalla y zoom permitido en la web. Auditoría con axe-core: 0 incumplimientos de WCAG 2.1 A/AA en 25 vistas de móvil y ordenador.
- **Android**: Android 16 (API 36), de borde a borde, gesto Atrás predictivo, tamaño de letra del sistema la primera vez, recordatorios compatibles con las reglas de Android 15+, acceso a archivos del WebView cerrado en instalaciones nuevas y paquete AAB para Google Play compilado en GitHub (firmado con tu clave de subida desde los secretos del repositorio).
- **Privacidad y normas de uso**: política pública en `/privacidad/`, normas en `/normas/` (se aceptan al entrar y al activar Personas) y eliminación de la cuenta desde la web (`/app#cuenta`), como pide Google Play.
- **Web**: portada nueva en `/` con la descarga para cada dispositivo (ordenador: Windows, macOS y Linux; móvil: Google Play, próximamente) y la app en el navegador en `/app`.
- **Limpieza**: fuera el servidor de pagos (`pagos/` y `api/`), la regla `entitlements` de Firestore, ~90 reglas de estilo y 12 funciones sin uso, restos de la gamificación en la sincronización y la copia antigua de la web que se guardaba dentro del proyecto Android.
