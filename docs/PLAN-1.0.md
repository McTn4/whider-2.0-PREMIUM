# WHIDER 1.0 definitiva: auditoría, decisiones y plan

Este documento dice **qué se va a hacer para cerrar WHIDER 1.0, cómo y en qué orden**. Sustituye a la idea anterior de dejarlo
para una 2.0: todo lo que estaba pensado para entonces (también lo que ya estaba hecho y apagado, en
[LO-NUEVO.md](LO-NUEVO.md)) es de la 1.0.

Se construye por bloques, **en la app de verdad y apagado** hasta que esté entero y probado, para no dejar a medias la app que la
gente ya usa. Cada bloque acaba con sus pruebas pasando. La tabla del final dice por dónde va.

## 1. Auditoría: qué hay

| | Lo que se ha encontrado |
| --- | --- |
| **Tecnología** | JavaScript sin framework: unos 60 módulos en `window.Whider`, sin compilar en desarrollo, Android y escritorio; en la web los empaqueta `tools/web-build.js`. CSS propio con tokens, español e inglés |
| **Dónde corre** | La web y la PWA en Vercel (estática y tres funciones en `api/`), Android (WebView con puente propio), Windows, Mac y Linux (Electron) |
| **Datos** | Primero en el dispositivo (`localStorage`, `IndexedDB` para los adjuntos y, en Android, una copia en el almacén de la app). La nube (Firestore) es la copia y lo que une los dispositivos: fusión tarea a tarea, campo a campo; en el Cuaderno, bloque a bloque |
| **Cuentas** | Firebase Authentication (Google, Microsoft, Apple y correo). Sin servidor propio con acceso a los datos: las reglas de Firestore solo dejan a cada uno lo suyo |
| **Pruebas** | 320 unitarias y 85 recorridos con navegador, emuladores de Firebase, Android y Mac de verdad en GitHub |

### Lo que está bien y se queda

La sincronización, las copias, el borrado de la cuenta, los adjuntos, el editor por bloques (con su portapapeles, sus tablas y sus
atajos), las notificaciones de Android con alarma exacta, la instalación en cada sistema y los idiomas. Se amplían; no se rehacen.

### Lo que no está a la altura

- **El aspecto**: limpio, pero podría ser de cualquiera. Inter, tarjetas redondeadas y, en el Cuaderno, el árbol de páginas, el
  icono, la portada y «Escribe / para…» recuerdan a Notion.
- **Calendario**: todos los bloques se colocan como si duraran 45 minutos (los largos se pisan), el móvil no tiene vista de día y
  no hay eventos propios: cada hueco crea una tarea.
- **Lo de cada día** sale en tres sitios distintos y en ninguno se ve la semana.
- **Avisos**: uno por tarea, sin posponer, y al tocarlos siempre se abre Inicio.
- **Resultados**: una gráfica dentro de «Completadas», difícil de encontrar.
- **Personas, apuntes, dibujos, calendario y tareas de un mismo asunto** obligan a ir y volver entre secciones.

### Límites reales

- La app instalada en otros dispositivos puede ser antigua: al guardar, quita los campos que no conoce. Lo nuevo no puede ir en los
  documentos de siempre.
- El plan gratuito de Firebase da 10 GiB al mes y documentos de 1 MB ([COSTES.md](COSTES.md)): hay que escuchar solo lo que cambia.
- Un navegador cerrado no avisa. Haría falta un servidor que supiera a qué hora avisar a cada uno; hoy no existe (ver 4.8).
- Google, Microsoft y Anthropic exigen claves de un servidor que solo puede crear quien publica la app.

## 2. Un lenguaje propio: el trazo

La W de WHIDER es una línea de cuatro trazos. De ahí sale todo lo demás:

| Trazos | Qué significa | Dónde se ve |
| --- | --- | --- |
| **Uno** `/` | De qué va: la categoría, con su color | Delante del nombre de la categoría, en el lomo de las hojas, en los eventos |
| **Dos** `✓` | Hecho. Es la mitad de la W: cada W son dos hechos | Las casillas, la tabla de rutinas, los mensajes |
| **Cuatro** `W` | Tu día completo. Se va dibujando con lo que haces | Inicio, Resultados y la pantalla de carga |

- **Inclinación única**: las casillas, las marcas y las pestañas llevan el ángulo de la W. Nada más se inclina.
- **Líneas en vez de cajas**: las listas van sobre el fondo, separadas por una línea fina. Solo tiene superficie lo que se escribe o
  se coge (el campo de añadir, las hojas, los bloques del calendario).
- **Tinta blanca sobre negro** (Pure Dark). El color solo dice dos cosas, importancia y categoría, y siempre con su palabra al lado.
- **Títulos gemelos**: el título de una sección dice también qué más hay en ella («Hoy · Espacio · Resultados») y se cambia
  tocándolo. Así no hay más pestañas ni menús.
- **Letra**: Funnel Display en los títulos y Funnel Sans en el resto (licencia OFL, 34 KB entre las dos; Inter ocupaba 73).
- **Movimiento**: las marcas se dibujan, no aparecen. Entre 160 y 240 ms, y nada con «reducir movimiento».

## 3. Cómo se organiza

| Sección | Para qué | Dentro |
| --- | --- | --- |
| **Inicio** | Qué toca, trabajar y ver lo conseguido | **Hoy** (el día: rutinas, por hacer, agenda) · **Espacio** (trabajar en un asunto) · **Resultados** |
| **Tareas** | Todo lo pendiente | **Tareas** · **Rutinas** |
| **Calendario** | Cuándo | Mes, semana, día y agenda |
| **Cuaderno** | Lo que se escribe y se dibuja | **Páginas** · **Dibujos** |
| **Personas** | Con quién | Una lista |

**Las categorías son de toda la app.** Las que ya había en las tareas (nombre, icono y color) valen también para páginas, dibujos,
eventos y rutinas. Es lo que da sentido al Espacio: se elige un asunto y está todo lo suyo sobre la mesa.

**«+» crea cualquier cosa** con una frase: por defecto una tarea; si se elige, un evento, una rutina, una página o un dibujo.

## 4. Bloque a bloque

### 4.1. Cimientos

- `W.Next`: el interruptor. Deja de depender del número público, que seguirá siendo 1.0: lo enciende la versión interna 2.3.20 (un parche,
  para que las apps instaladas lo anuncien también como WHIDER 1.0). Antes, en `…/app?nuevo`.
- `W.Vault` (`js/core/vault.js`): lo nuevo que hay que guardar va en documentos aparte, `users/{uid}/aparte/{…}`, que las versiones
  anteriores ni miran ni tocan. Fusión elemento a elemento por su hora, con marcas de borrado, en una transacción; escucha solo lo
  posterior a lo que ya tiene, por la hora del servidor. Entra en el borrado de la cuenta, la copia de seguridad, «Borrar todos los
  datos», el cierre de sesión y las varias pestañas.
- Tokens, letras, marcas (`W.Mark`) y títulos gemelos.

### 4.2. Pantalla de carga

La W se dibuja en sus dos ✓ y debajo, «Dale forma a lo que importa.». Se va en cuanto la app está lista, también a medio dibujo: no
hay espera añadida. Si tarda, lo explica y deja entrar sin conexión.

### 4.3. Rutinas

**Una rutina es una tarea que se repite por días de la semana.** No hay una lista nueva aparte: la tabla es otra manera de ver y
marcar lo que ya existe. Por eso aparece con su historial desde el primer día, no hay que pasar nada de un sitio a otro, las apps
antiguas la siguen entendiendo y el calendario, los avisos, el widget y Claude la conocen sin hacer nada.

Filas, las rutinas; columnas, los siete días, con hoy destacado. Un toque marca (también un día que ya pasó), escribir «Leer de
lunes a viernes a las 21:00» la crea, y cada una enseña lo cumplido en la semana. En Inicio, la semana; en Tareas → Rutinas, además,
las semanas anteriores y el cumplimiento.

### 4.4. Cuaderno

- **Hojas** en vez de árbol: cada página es una hoja con lo que dice dentro. Se encuentran por categoría, por lo último y buscando.
- El **lomo**: una línea a la izquierda de la página abierta con sus títulos, que se abre al acercarse. Es el índice, sin barra fija.
- **Portadas** propias, dibujadas con trazos, y fotos de quien quiera. **Enlaces** en tarjeta con título, web, icono e imagen.
- **Categorías**, **dibujos** dentro de las páginas y menú propio con el botón derecho.
- El editor por bloques se conserva y se le cambia la cara: una barra que aparece en la línea vacía en lugar de «Escribe /».

### 4.5. Dibujos

Lienzo amplio que se mueve y se acerca, con ratón, dedo o lápiz (con presión). Se guarda en **trazos**, no en píxeles: ocupa poco, se
deshace sin límite práctico y dos dispositivos se juntan trazo a trazo. Goma, colores, grosores, líneas y formas que se enderezan al
mantener, texto, y exportar como imagen.

### 4.6. Tareas y avisos

- Importancia con palabra, no solo color. Agrupadas por fecha, importancia o categoría.
- Varios avisos por tarea, también a una hora concreta. **Posponer** desde el aviso. Al tocarlo se abre lo suyo.
- Qué avisa y qué no, por tipo: por vencer, vencidas, rutinas, eventos y un resumen del día.
- Las horas son «de pared»: a las 8:00 son las 8:00 donde estés, también con el cambio de hora.

### 4.7. Calendario

Mes, semana, día y agenda, también en el móvil. **Eventos propios**, con duración, todo el día, varios días, repetición, lugar y
avisos. Un evento es un bloque lleno; una tarea, un contorno con su casilla. Columnas según lo que dura de verdad cada cosa. Un solo
botón de filtros.

### 4.8. Calendarios de fuera

| | Cómo | Ida y vuelta | Qué hace falta |
| --- | --- | --- | --- |
| **Google** | API de Google Calendar y OAuth 2.0 con PKCE, en el servidor | Sí, en los calendarios donde la persona puede escribir | Un cliente OAuth y la verificación de Google |
| **Microsoft** | Microsoft Graph y OAuth 2.0 con PKCE, en el servidor | Sí, igual | Una aplicación registrada en Microsoft Entra |
| **Apple** | CalDAV de iCloud con una contraseña de app | Sí, con lo que admite CalDAV | Nada del que publica. Apple no tiene otra vía para la web |

Las claves de cada cuenta se guardan cifradas con la del servidor: ni la app ni la base de datos pueden leerlas. Sin duplicados (cada
evento recuerda el suyo de fuera) y, si algo ha cambiado en los dos lados, se pregunta.

**Avisos con la app cerrada en la web**: hace falta un servidor que despierte cada minuto y lea los avisos. El plan actual no lo
tiene. Android (alarmas exactas) y el ordenador (se queda en la bandeja) sí avisan cerrados.

### 4.9. Resultados

Qué has hecho, frente al periodo anterior; la constancia por rutina y por categoría; el objetivo diario, y lo que queda pendiente. Con
una frase cierta, nunca una felicitación de relleno. Sin puntos, niveles ni premios.

### 4.10. Espacio

Un asunto sobre la mesa: su página o dibujo abierto para trabajar y, al lado, lo pendiente, las rutinas y lo próximo **de ese
asunto**. Lo que se crea allí nace con su categoría. Recuerda por dónde ibas.

### 4.11. Claude

Un asistente dentro de lo que se está haciendo: resumir u ordenar la página abierta, sacar tareas de ella, planificar la semana,
repasar las rutinas. Con la API oficial, desde el servidor. Cada petición enseña **qué se va a compartir**, y lo que propone no se
aplica hasta aceptarlo. Se puede apagar. Aparte sigue estando Ajustes → Claude, para usar WHIDER desde Claude.

### 4.12. Calidad

Navegación, estados de carga y de error, confirmaciones, ventanas, accesibilidad, tacto (sin resplandores ni saltos en la barra de
abajo), rendimiento, textos en los dos idiomas, privacidad, guía y capturas.

## 5. Reglas que no se rompen

1. Nada de lo que ya hay guardado se borra ni se convierte solo.
2. Lo nuevo va en documentos aparte; un dispositivo con la versión de antes sigue funcionando.
3. Cada botón hace lo que dice. Lo que depende de una clave que falta, lo explica y no aparece como si funcionara.
4. Ninguna clave en la app. Lo que llega de fuera (webs, calendarios, Claude) se trata como texto.
5. Cada bloque se prueba en ordenador y en móvil, con teclado, con el dedo y sin conexión.

## 6. Orden y estado

| | Bloque | Estado |
| --- | --- | --- |
| 1 | Cimientos: interruptor, `W.Vault`, letras, tokens, marcas, títulos gemelos | Hecho |
| 2 | Pantalla de carga | Hecho |
| 3 | Inicio y rutinas | Hecho |
| 4 | Cuaderno: hojas, categorías, portadas, enlaces, botón derecho | |
| 5 | Dibujos | |
| 6 | Tareas y avisos | |
| 7 | Calendario y eventos propios | |
| 8 | Calendarios de Google, Microsoft y Apple | |
| 9 | Resultados | |
| 10 | Espacio | |
| 11 | Claude | |
| 12 | Calidad general, textos, imágenes y todas las pruebas | |
