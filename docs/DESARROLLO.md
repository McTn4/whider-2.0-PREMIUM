# Desarrollar WHIDER

Guía para instalar, ejecutar, probar y compilar WHIDER desde cero. Todo lo que se describe aquí se
puede hacer en Windows, macOS o Linux; los comandos se escriben en una terminal abierta en la carpeta
del repositorio.

## 1. Qué necesitas

| Herramienta | Versión | Para qué |
| --- | --- | --- |
| [Node.js](https://nodejs.org) | 22 (mínimo 20) | Comprobaciones, pruebas, web y app de escritorio |
| [Python](https://www.python.org) | 3.10 o superior | Servidor de desarrollo (`serve.py`) y utilidades |
| Git | cualquiera reciente | Descargar el código |
| Java (JDK) | 21 | Solo para los emuladores de Firebase (`npm run test:nube`) |
| Android Studio / JDK 17 | — | Solo para compilar el APK |

## 2. Primera vez

```bash
git clone https://github.com/McTn4/whider-2.0-PREMIUM.git
cd whider-2.0-PREMIUM
npm ci
npx playwright install chromium
```

`npm ci` instala las herramientas de desarrollo (ESLint, Prettier, TypeScript, Playwright, axe-core y las
herramientas de Firebase) con las versiones exactas de `package-lock.json`. La app en sí no necesita
compilarse: son archivos HTML, CSS y JavaScript que el navegador carga tal cual.

## 3. Ejecutar la app

```bash
npm run dev
```

Abre `http://localhost:8080`: la app está en `/` y en `/app`, y la portada de la web en `/sitio/`. La
consola enseña también la dirección para abrirla desde el móvil en la misma red Wi‑Fi. Sin configuración
de Firebase la app funciona con los datos guardados en el propio dispositivo; para las cuentas, mira
[CONFIGURAR-CUENTAS.md](CONFIGURAR-CUENTAS.md).

### La web tal y como se publica

```bash
npm run build:web
npm run serve:web
```

`build:web` deja en `dist/` lo mismo que publica Vercel (portada en `/`, app en `/app`) y `serve:web` lo
sirve en `http://127.0.0.1:8650` con las mismas redirecciones de [`vercel.json`](../vercel.json).

### La app de escritorio

```bash
cd desktop
npm ci
npm start
```

`npm start` copia la web a `desktop/www` y abre WHIDER. `npm run dist` crea el instalador de tu sistema en
`desktop/dist`.

### La app de Android

```bash
python package_apk.py --sync
cd android
./gradlew assembleDebug
```

El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`. Para Google Play, ver
[PUBLICAR-EN-GOOGLE-PLAY.md](PUBLICAR-EN-GOOGLE-PLAY.md).

## 4. Comprobar los cambios

| Comando | Qué hace | Tiempo |
| --- | --- | --- |
| `npm run check` | ESLint, Prettier, TypeScript y pruebas unitarias | segundos |
| `npm test` | Pruebas unitarias y de extremo a extremo de la app y la web | ~30 min |
| `npm run test:nube` | Cuentas, sincronización, comunidad y adjuntos en la nube contra los emuladores de Firebase (necesita Java) | ~20 min |
| `npm run test:escritorio` | La app de escritorio (necesita `npm ci` dentro de `desktop/`) | ~2 min |
| `npm run test:todo` | Todo lo anterior | ~50 min |

Para una prueba suelta: `node tests/run.mjs adjuntos` (`node tests/run.mjs --lista` enseña todas). El
lanzador arranca por su cuenta lo que haga falta (servidor de la app, web compilada, emuladores) o usa lo
que ya esté en marcha, y deja la salida de cada prueba y sus capturas en `tests/e2e/logs/`. Si la app ya
está servida en otra dirección, indícala con `WHIDER_URL` (y `WHIDER_WEB_URL` para la web compilada).

Las mismas comprobaciones se ejecutan en GitHub con cada cambio (pestaña **Actions → Comprobaciones**). Si
algo falla, los registros y las capturas quedan como artefacto de esa ejecución.

### Qué hay en `tests/`

- `tests/unit/`: lógica sin navegador con `node --test` (fechas, lectura de lenguaje natural, tareas
  repetidas, fusión de la sincronización, detección del dispositivo para las descargas). `_cargar.js` carga
  los scripts de la app en un contexto aislado con el reloj fijo y una zona horaria con cambio de hora.
  `claude-*.test.js` prueban la conexión con Claude con una nube de mentira (`_claude.js`), sin red.
- `tests/e2e/`: recorridos reales con Playwright. `_util.js` reúne las direcciones, los archivos de ejemplo
  (se generan en la carpeta temporal del sistema), la carpeta de capturas y `axePrep()`, que hay que llamar
  antes de pasar axe (sin ella, axe no puede calcular el contraste dentro de la app y no comprueba nada). `_cuentas.js`
  entra con una cuenta de prueba, y `_nube.js` lee lo que hay de verdad en los emuladores de Firebase e imita una nube que
  no contesta, que ha llegado a su límite de uso del día o que rechaza un documento con demasiadas entradas de índice (los emuladores
  no aplican ese límite ni el de los índices compuestos). `_chat.js` abre una conversación sin nube: la usan también las pruebas del
  Android y del iPhone. Con `WHIDER_NEXT=1` delante, las mismas pruebas miran la app con lo nuevo
  ([LO-NUEVO.md](LO-NUEVO.md)): `_nuevo.js` abre la app así, a una hora fija, y `_personas.js` se mueve por Personas de las dos
  maneras.
- `tests/run.mjs`: el lanzador y los grupos (`app`, `nube`, `web`, `escritorio`).
- `tests/android/`: la app instalada en un Android 16 de verdad (un emulador), con toques, el teclado y las pantallas del
  sistema: permisos, avisos con la app cerrada, widget, cortes a la fuerza, la actualización desde la versión anterior y
  un reinicio. Se ejecuta en GitHub (**Actions → Probar en Android**), al cambiar `android/` o a mano, entera o por partes;
  tarda una media hora y no bloquea la publicación. Si falla en un Android 13 o 14 porque la app se ha cerrado sola y el fallo
  dice «depends on provider com.google.android.gms/.fonts.provider.FontsProvider», no es WHIDER: la vista web con la que salieron
  (109 y 113) pide una fuente al arrancar, y si los servicios de Google Play se reinician justo entonces, Android cierra la app.
  Le pasa a cualquiera con una vista web, también al visor de páginas del propio Android; con la 124 o posterior, a ninguna.
- `tests/mac/`: WHIDER en los aparatos de Apple. En el Safari de verdad, el del Mac y el del iPhone (con el simulador de
  Apple); en el iPhone, instalada con los pasos de su guía y usada desde su icono; y la app de Mac recién descargada, con
  los pasos de la portada. En un Mac con chip de Apple, esos pasos terminan en la contraseña del Mac, que en los de GitHub
  no se sabe: la prueba comprueba que macOS la pide y abre la app quitándole la marca de descargada. Se ejecuta en GitHub
  (**Actions → Probar en Mac y iPhone**) al publicar una versión o a mano, entera o por partes y con otro iOS si se elige;
  con la casilla marcada (o si falla en el iPhone), deja fotos en la página de la ejecución.
- `tools/comprobar-acceso.js` (**Actions → Comprobar el acceso**): pregunta a Google, Microsoft y Apple si aceptan las
  direcciones desde las que se entra en WHIDER, sin cuenta ni claves. Sirve al cambiar de dominio
  ([CONFIGURAR-CUENTAS.md](CONFIGURAR-CUENTAS.md)).
- `tools/comprobar-correo.js` (**Actions → Comprobar el correo**): mira si el dominio tiene los registros para que los correos
  de la cuenta salgan de él ([CORREOS-DE-LA-CUENTA.md](CORREOS-DE-LA-CUENTA.md)).

## 5. Cómo está hecho el código

- **Scripts clásicos sin compilación.** Cada archivo de `js/` es una función autoejecutable que cuelga su
  módulo de `window.Whider` (`Whider.State`, `Whider.Sync`, `Whider.Pages`…). El orden de carga es el de
  las etiquetas `<script>` de `index.html`.
- **Datos.** `js/core/store.js` guarda todo en el propio dispositivo y `js/core/sync.js` lo fusiona con la
  copia de la nube (Firestore) cuando hay cuenta. La fusión es una función pura, cubierta por
  `tests/unit/sincronizacion.test.js`. Los valores por defecto y la limpieza de cada dato (lo que llega del
  dispositivo o de la nube) están aparte, en `js/core/schema.js` (funciones puras, con `// @ts-check`).
- **Que lo guardado llegue al disco.** El navegador que llevan dentro las apps escribe `localStorage` en el disco con
  retraso (de segundos a minutos). `js/core/disk.js` se carga el primero y lo resuelve: en Android lleva cada cambio al
  almacén propio de la app y, al abrir, pone `localStorage` al día; en el ordenador pide que se escriba ya. No hay que
  hacer nada especial al guardar: basta con que la clave empiece por `whider`. Pruebas: `tests/unit/disco.test.js`,
  `corte-android` y `escritorio-corte`.
- **Lo nuevo, apagado.** Está en el código y no se ve: `W.Next.on()` (`js/core/next.js`) dice si toca enseñarlo, y quien
  quiera verlo antes abre `/app?nuevo`. Cómo verlo y qué hacer el día que salga: [LO-NUEVO.md](LO-NUEVO.md). El plan y las
  decisiones: [PLAN-1.0.md](PLAN-1.0.md). Su aspecto (letras, colores, marcas) está en `css/trazo.css` y `js/ui/mark.js`.
- **Lo que se guarda aparte.** Eventos, dibujos, avisos, categorías de las páginas… van en `W.Vault` (`js/core/vault.js`), en
  documentos propios (`users/{uid}/aparte/…`), para que una versión anterior no los borre al guardar. Se juntan elemento a
  elemento, entran en la copia de seguridad y se borran con la cuenta. Una colección nueva solo necesita `W.Vault.define(…)`;
  su `clean` tiene que devolver siempre todos sus campos. Pruebas: `tests/unit/aparte.test.js`, `aparte` y `aparte-nube`.
- **Personas y chats.** `js/core/community.js` lleva las solicitudes, los contactos, los equipos y los bloqueos, y
  `js/core/chat.js`, las conversaciones. Lo que se cambia ahí se guarda en la nube en ese momento: si no se puede, la app lo
  dice, lo deja como estaba y no promete enviarlo después. Solo dos cosas esperan en el dispositivo: los mensajes que no
  salieron (se reenvían al tocarlos) y los bloqueos (`whider.blocked.v1`: sin `ok`, aún no está en la nube; con `off`, falta
  quitarlo de ella), que se repiten solos. El orden de un chat lo pone `at`, siempre posterior al último mensaje aunque un
  reloj vaya mal; `t` guarda entonces la hora de quien lo escribió. Las escuchas solo siguen los mensajes de los últimos
  minutos: quien edita, borra o reacciona lo apunta también en `changes`, en el propio chat, y los demás dispositivos
  vuelven a pedir ese mensaje. Prueba: `personas-sin-red`.
- **La nube, cuando no contesta.** `js/core/sync.js` guarda en `meta.synced` qué cuenta se ha sincronizado aquí. Mientras lo
  de una cuenta no ha llegado a un dispositivo nuevo, `Sync.missing(parte)` lo dice y las pantallas ponen `UI.arriving()` en
  lugar de parecer vacías. Lo que no sube se reintenta cada vez más espaciado, sin límite de intentos. Prueba: `nube-limite`.
- **Lo que cabe en la nube y lo que se descarga.** Un documento de Firestore admite 1 MB y 40.000 entradas de índice, dos por cada campo
  suelto (también dentro de un mapa). Las tareas de una cuenta van en un documento (`state/app`) y las fichas de sus páginas en otro
  (`state/pages`; las de un equipo, en `spaces/{id}`), así que:
  - Se suben sin los campos vacíos o con su valor de siempre (`leanTask` y `fullTask` en `js/core/schema.js`; `lean` en
    `js/core/pagesync.js`), que se reponen al leer.
  - A partir de `W.Sync.ENTRIES` entradas, lo que más pesa va como texto en el campo `pack` (`W.Sync.shut` y `W.Sync.open`; `writeIdx` y
    `readIdx` en el Cuaderno). Cuando hay `pack`, las fichas del mapa van enteras: una versión anterior a la 2.3.5 solo ve el mapa y, si
    lo viera distinto de como lo escribe ella, lo reescribiría sin `pack` una y otra vez.
  - Las tareas se escuchan con una consulta: los documentos de `users/{uid}/state` con `updatedAt` posterior al último que ya se tiene. Por
    eso el índice del Cuaderno lleva su hora en `at` y no en `updatedAt`: despertaría esa escucha. `state/notes` existe siempre: si
    desaparece, es que se está eliminando la cuenta.
  - Lo completado hace mucho pasa a `archive/{AAAA-MM-n}` (`Sync.autoArchive`, `State.archiveDone`). `sync.archivedBefore` es la marca que
    comparten todos los dispositivos; cada uno trae del archivo lo que le falta (`bringArchive`) al cambiar esa marca, y
    `State.stirArchive()` la mueve un milisegundo para avisarles de que ha llegado algo.
  - Quien añada un campo a una tarea o a una página: limpiar dos veces tiene que dar lo mismo que limpiar una, y dos versiones de la app no
    pueden corregirse la una a la otra (se reescribirían sin fin).

  Cifras y límites del plan gratuito, en [COSTES.md](COSTES.md). Pruebas: `muchos-datos`, `tests/unit/sincronizacion.test.js` y
  `tests/unit/cuaderno-estado.test.js`.
- **Eliminar la cuenta.** `Auth.deleteAccount()` borra primero los datos (cada módulo, en su `deleteRemote()`; en lotes, con
  `Auth.erase()`) y la cuenta solo si no queda ninguno. Si algo falla, lo dice, la cuenta sigue y lo ya borrado vuelve a
  subir (`resume()`). Mientras dura, `Auth.quiet` para lo demás. En otro dispositivo, `Sync` ve que la copia ya no está,
  `Auth.wasDeleted()` pregunta si la cuenta existe y, si no, lo de aquí se quita: nunca se vuelve a subir. Quien añada un
  módulo que guarde algo en la nube tiene que darle su `deleteRemote()`. Prueba: `eliminar-cuenta`.
- **Archivos que elige la persona** (fotos, documentos, copias, importaciones). Se leen con `U.readFile` o `U.readText` y
  su tamaño se mira con `U.fileSize`, nunca directamente: lo que da el selector es solo su dirección y, si el archivo
  cambia después de elegirlo (una foto recién hecha, uno de Google Drive en Android), el navegador se niega a leerlo. El
  porqué está en `js/core/util.js`. Prueba: `archivo-cambiado`.
- **Cuaderno.** El editor de bloques se carga la primera vez que se abre el Cuaderno (`js/screens/notes.js`):
  `js/ui/caret.js` (el cursor), `js/ui/blocks-kinds.js` (bloques especiales: páginas, tareas, imágenes,
  archivos, tablas…), `js/ui/blocks-menus.js` (menús «/» y «@»), `js/ui/blocks.js` (el editor) y
  `js/ui/dbview.js` (bases de datos). Los bloques y los menús reciben del editor un objeto `ed` con lo que
  necesitan; lo que el editor reasigna (la lista de bloques) llega como función, `ed.blocks()`.
- **Límites del Cuaderno.** Están en `Pages.MAX` (`js/core/pages.js`): letras de un título y de un enlace, filas y columnas de una tabla, y
  propiedades, opciones y vistas de una base de datos. Lo que no cabe no se crea, y se dice; ningún texto ni página se recorta (lo que cabe
  lo decide el megabyte de la nube). Las versiones anteriores a la 2.3.5 sí recortaban, y siguen haciéndolo con las páginas que guardan.
  Prueba: `cuaderno-limites`.
- **Mantener pulsado.** Android avisa con `contextmenu` mientras el dedo sigue puesto (a los 400 ms o más, según la versión y los ajustes
  de accesibilidad); Windows, al levantarlo; el iPhone no avisa, y al soltar puede mandar un clic. Un menú que se abre con el dedo
  puesto no hace caso de nada de ese mismo toque (`js/ui/menu.js`). Prueba: `mantener-pulsado`.
- **Nada se redibuja solo mientras se pulsa.** Con el ratón, si el botón cambia entre pulsar y soltar, no hay clic. Con el dedo, en el
  iPhone y el iPad, basta con que cambie cualquier cosa que se pueda tocar, aunque esté en otro sitio o tapada: Safari se queda el
  toque (los textos pueden cambiar). Lo que pinta por su cuenta (un cambio de la nube, un mensaje, una foto que termina de
  bajar, un aviso) pasa por `W.UI.afterPress` (`js/ui/controls.js`), que espera a que se suelte, tres segundos como mucho.
  Pruebas: `a-medias` y, en un iPhone simulado, `test9Cambios` (`tests/mac/iphone/Instalar.swift`).
- **Al poner el dedo, nada que tarde.** Si la página se para justo entonces, en el iPhone el toque llega tarde o se pierde. Lo que
  necesita «un gesto de la persona», como el sonido, se hace detrás del clic con un `setTimeout` de menos de un segundo, que para
  Safari sigue siendo el mismo gesto (`js/core/audio.js`). Pruebas: `sonido` y, en un iPhone simulado, `test0Primero`.
- **Abrirse sin conexión.** El service worker (`sw.js`) lo pone `W.Offline` (`js/core/offline.js`) al abrir WHIDER. En el iPhone y el
  iPad, solo con la cuenta dentro; al pedirla otra vez se quita, y la página se carga de nuevo. Todo lo que pide una página que tiene
  service worker pasa antes por él, y allí vive dentro de una de las páginas de WHIDER: si el iPhone la duerme (otra pestaña que queda
  detrás de la ventana de Google; desde el icono, la de `entrar/` al cerrarse), a las demás no les llega nada de la red. Pruebas:
  `iphone-sin-conexion` y, en un iPhone simulado, `test0Vuelta` y `test0VueltaIcono`.
- **Una página compartida en un chat** viaja dentro del mensaje: `Pages.forShare` la prepara (`ref.b`, sus bloques, de 200.000 letras como
  mucho; `ref.md`, lo mismo en Markdown, para las versiones anteriores) sin lo que solo existe en la cuenta de quien la envía, y
  `Pages.fromShare` la limpia y la convierte en una página nueva. Ese texto no se guarda con los chats del dispositivo: `Chat.pageOf` lo
  vuelve a pedir. En el chat de un equipo, sus propias páginas no se copian: se abren. Prueba: `compartir-pagina`.
- **Quién está en el chat de un equipo.** Las mismas personas que en el equipo (`memberIds`), pero las reglas solo dejan cambiarlo a quien
  ya está en el chat. Al salir lo cambia quien sale; al entrar alguien, el WHIDER de cualquiera de los demás en cuanto se entera
  (`Chat.syncTeam`). Mientras nadie lo tenga abierto, a quien acaba de entrar se le dice que podrá hacerlo después. Prueba:
  `personas-sin-red`.
- **Servidor.** Lo único que se ejecuta fuera del dispositivo son las funciones de Vercel de `api/`: los calendarios
  suscritos (`api/calendario.js`) y la conexión con Claude (`api/mcp.js` y `api/oauth.js`, con su lógica en
  `servidor/`). La conexión con Claude no reescribe nada de la app: `servidor/nucleo.js` carga los mismos archivos de
  `js/core/` en un contexto aislado de Node y trabaja como un dispositivo más. Detalles en
  [CONECTAR-CON-CLAUDE.md](CONECTAR-CON-CLAUDE.md).
- **Tamaño de los archivos.** Casi ninguno pasa de 1.000 líneas: si uno crece, se separa por responsabilidades
  (como `schema.js` de `store.js` o los menús del editor) en lugar de partirlo a ciegas.
- **La web publicada va empaquetada.** `tools/web-build.js` junta y minimiza con esbuild los scripts de
  `app.html` en `assets/app.<huella>.js`, el editor del Cuaderno en `assets/cuaderno.<huella>.js` y los estilos
  en `assets/app.<huella>.css` (con mapas de código), y el Service Worker publicado guarda esos archivos con
  una caché que cambia con su contenido. En desarrollo, Android y el escritorio se usan los archivos sueltos.
  `node tools/medir-carga.js` compara cuánto tarda en abrirse con y sin empaquetar.
- **Estilos.** Variables de diseño en `css/tokens.css` (colores, radios, tipografías Onest y Outfit). El tema
  oscuro está en `:root` y el claro en `:root[data-theme='light']`, que solo redefine variables; el atributo
  `data-theme` de `<html>` lo pone un script del `<head>` antes de pintar y después `applyTheme()` (`js/app.js`).
  Las reglas no llevan grises, blancos ni negros fijos, salvo en sombras y en lo que se ve igual en los dos temas
  (QR, visor de archivos, informe, portadas, avatares, icono): un color nuevo es una variable con su valor en los
  dos temas. `tests/unit/tema.test.js` lo comprueba.
- **Iconos.** La colección «Índice» se genera con `python3 tools/iconos/generar.py --escribir` (actualiza
  el sprite de `index.html`) y se revisa con `node tools/iconos/muestrario.js`.
- **Capturas de la web.** `node tools/capturas/portada.js --guardar` rehace las imágenes de `sitio/img/` (en español y en inglés),
  `node tools/capturas/redes.js` las de redes sociales (`docs/marketing/`) y la imagen para compartir
  (`sitio/img/og.jpg` y `og-en.jpg`), `node tools/capturas/readme.js` las del README
  (`docs/capturas/`) y `node tools/capturas/recorrido.js` captura todas las pantallas para revisar el diseño
  (todas necesitan la app servida con `python3 serve.py 8642` o `WHIDER_URL`). Cuando cambie el diseño, rehaz las tres
  primeras para que la portada, la imagen para compartir y el README enseñen la app de verdad.

## 6. Convenciones

- **Idioma.** La interfaz, los comentarios, la documentación y los mensajes de los commits van en español.
- **Estilo.** ESLint (`eslint.config.mjs`) vigila errores reales; Prettier (`.prettierrc.json`) da formato
  al código nuevo y el anterior se formatea cuando se reescribe (lo que queda fuera está en
  `.prettierignore`). `.editorconfig` fija UTF‑8, LF y dos espacios.
- **Tipos.** TypeScript se adopta poco a poco: un archivo que empieza por `// @ts-check` se comprueba con
  `npm run typecheck`, usando los tipos comunes de `types/whider.d.ts`. Los módulos nuevos nacen con él.
- **Archivos grandes.** Ninguno pasa de 1.000 líneas; si uno crece, se divide por responsabilidades (ver el
  apartado 5).
- **Pruebas.** Un fallo corregido o una función nueva llevan su prueba (unitaria si es lógica, de extremo
  a extremo si es un recorrido). Nunca se desactiva una prueba para que pase.
- **Commits.** Un cambio por commit, con un título que diga qué cambia para quien usa la app.
- **Secretos.** El repositorio es público: ninguna clave, contraseña ni código de activación se escribe en
  él. Las claves de firma y los secretos de servidor van en los secretos de GitHub o de Vercel.

## 7. Publicar

| Qué | Cuándo | Dónde |
| --- | --- | --- |
| Web (portada y app) | Cada cambio en `main` | Vercel |
| Comprobaciones | Cada cambio y cada pull request | GitHub Actions → Comprobaciones |
| App de escritorio, APK y AAB de prueba | Cambios en la app, en `desktop/` o en `android/` | Artefactos de Actions (Compilar app de escritorio, Compilar APK) |
| **Una versión** (todos los instaladores, con sus notas) | Al cambiar la versión de `package.json` | Releases → `vX.Y.Z` (flujo «Publicar versión») |

La versión es una sola, la de `package.json`: `node tools/version.js 1.2.0` la cambia en la app de escritorio, en
Android (con su `versionCode`) y en la app; `npm run version:check` comprueba que todo coincide y que
[`CHANGELOG.md`](../CHANGELOG.md) tiene su entrada. Paso a paso: [PUBLICAR-UNA-VERSION.md](PUBLICAR-UNA-VERSION.md).
Los recursos de la ficha de Google Play (icono, gráfico de funciones y capturas de teléfono y tablet, en español e inglés) se regeneran con `node tools/capturas/play.js` ([docs/play/](play/FICHA.md)), y las imágenes para redes sociales con `node tools/capturas/redes.js` ([docs/marketing/](marketing/README.md)). Las dos usan las mismas capturas de la app (`--capturar` las rehace) y el estilo de `tools/capturas/estudio.js`.

## 8. Problemas frecuentes

- **«no responde en el puerto 8642»**: otro programa usa ese puerto. Ciérralo o arranca la app en otro y
  pasa su dirección: `WHIDER_URL=http://127.0.0.1:9000 node tests/run.mjs app`.
- **Los emuladores no arrancan**: falta Java 21 (`java -version`).
- **La app de escritorio no abre en Linux sin escritorio**: el lanzador usa `xvfb-run` si no hay pantalla;
  instálalo con el paquete `xvfb` de tu distribución.
- **Capturas distintas entre máquinas**: las fuentes van dentro del repositorio, pero el suavizado del
  texto cambia según el sistema; las pruebas comprueban el comportamiento, no los píxeles.
