# Publicar WHIDER en Google Play

La versión 1.0 ya cumple lo técnico que pide Google Play hoy: apunta a **Android 16 (API 36)**, se dibuja de borde a borde, usa el botón Atrás moderno (gesto predictivo), pide el permiso de alarmas exactas solo como opción (ver más abajo) y GitHub genera el **paquete AAB** que se sube a Play Console. Lo que queda son pasos de tu cuenta, que solo puedes dar tú.

## 1. Crear tu clave de subida (una sola vez)

Google firma la app que reciben los usuarios con su propia clave («Firma de apps de Google Play»). Tú solo necesitas una **clave de subida** para firmar los paquetes que le envías.

Créala en [Cloud Shell](https://console.cloud.google.com/?project=whider&cloudshell=true), la terminal de Google en el navegador: no hay que instalar nada, porque [ya trae Java](https://docs.cloud.google.com/shell/docs/how-cloud-shell-works). También vale tu ordenador, si tiene Java (viene con Android Studio).

```bash
keytool -genkeypair -v -keystore whider-subida.jks -alias whider -keyalg RSA -keysize 4096 -validity 10000
```

1. Pide una **contraseña**, dos veces: de 6 caracteres o más. No se ve al escribirla.
2. Pide tus datos (nombre, ciudad, país). Basta con el nombre; en lo demás puedes pulsar Intro.
3. Pregunta si son correctos: responde `yes`, o `sí` si te habla en español. Si pulsas Intro sin más, los vuelve a pedir.

Si lo has hecho en Cloud Shell, descarga el archivo a tu ordenador:

```bash
cloudshell download whider-subida.jks
```

**Guarda el archivo `whider-subida.jks` y la contraseña en un lugar seguro**: sin ellos no podrás publicar actualizaciones (Google puede restablecer la clave de subida, pero tarda días). Nunca lo subas al repositorio.

## 2. Dar la clave a GitHub (secretos del repositorio)

En GitHub: repositorio **→ Settings → Secrets and variables → Actions → New repository secret**. Crea estos cuatro:

| Secreto | Valor |
|---|---|
| `ANDROID_UPLOAD_KEYSTORE_B64` | El archivo `whider-subida.jks` en base64 (ver abajo) |
| `ANDROID_UPLOAD_STORE_PASSWORD` | La contraseña del almacén |
| `ANDROID_UPLOAD_KEY_ALIAS` | `whider` (el alias que pusiste) |
| `ANDROID_UPLOAD_KEY_PASSWORD` | La contraseña de la clave (con `keytool` suele ser la misma) |

Para obtener el base64 del archivo, en Cloud Shell:

```bash
base64 -w0 whider-subida.jks > clave.txt && cloudshell download clave.txt
```

Abre `clave.txt` en tu ordenador, copia todo lo que hay dentro (una sola línea muy larga) y pégalo en el secreto.

Si creaste la clave en tu ordenador, estas órdenes la dejan ya copiada, lista para pegar. En macOS:

```bash
base64 -i whider-subida.jks | pbcopy
```

En Windows (PowerShell):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\whider-subida.jks")) | Set-Clipboard
```

Los secretos solo los lee la compilación; nadie los ve, ni siquiera en los registros. Cuando estén los cuatro y tengas guardado `whider-subida.jks`, borra `clave.txt` de tu ordenador y los dos archivos de Cloud Shell:

```bash
rm whider-subida.jks clave.txt
```

## 3. Generar el paquete para Google Play

GitHub lo compila solo con cada cambio de la app, o a mano: **Actions → Compilar APK → Run workflow**. Al terminar, en la ejecución verás el artefacto **whider-google-play** con `whider-play.aab` dentro, y en el resumen si está **firmado con tu clave de subida** (si no ves los secretos, sale «sin firmar» y Play Console no lo aceptará).

## 4. Play Console

1. Crea la cuenta de desarrollador en [play.google.com/console](https://play.google.com/console) (pago único de 25 USD y verificación de identidad).
2. **Crear app**: nombre «WHIDER», idioma español (España), tipo *App*, *Gratis*. Hazlo en cuanto tengas la cuenta, aunque
   aún no vayas a publicar: así `com.whider.app` queda [registrada a tu nombre](https://developer.android.com/developer-verification/guides/google-play-console).
   Si Play Console dijera que ese nombre ya se usa con otra clave, es la del APK de GitHub (ver el apartado 7).
3. **Prueba cerrada obligatoria (cuentas personales nuevas):** Google exige una prueba cerrada con al menos 12 personas durante 14 días seguidos antes de poder publicar en producción. Crea la pista *Prueba cerrada*, sube ahí el AAB e invita a esas personas por correo o con una lista de Google Groups.
4. Sube `whider-play.aab` a la pista elegida. La primera vez, acepta la **Firma de apps de Google Play**.
   - **Quien ya tenga el APK de GitHub (tú incluido) tiene que desinstalarlo antes de instalar la de Google Play.** Las
     firman claves distintas y Android no deja poner una encima de la otra. Antes de desinstalarlo, que mire en
     *Ajustes → Cuenta* que pone «Sincronizado»: al entrar en la nueva con la misma cuenta, vuelve todo.
5. Completa **Contenido de la app**:
   - **Política de privacidad**: `https://whider.com/privacidad/`
   - **Acceso a la app**: WHIDER solo se usa con una cuenta (Google o Microsoft; ya no hay «Continuar sin
     cuenta»), así que marca que **parte o toda la funcionalidad está restringida** y da a los revisores una forma de
     entrar. Lo más sencillo: crea una cuenta de Google solo para la revisión (sin verificación en dos pasos), entra
     una vez con ella en WHIDER para comprobar que funciona y pon en Play Console su correo y su contraseña con la
     instrucción «Pulsa *Continuar con Google* y entra con esta cuenta». Si Google no puede entrar, rechaza la
     revisión. Antes de enviarla, haz los pasos 5.1 y 5.3 (la huella SHA‑1 de la firma de Google en Firebase y el
     acceso con Google «En producción»): sin ellos, «Continuar con Google» falla en la versión de la tienda o solo deja
     entrar a los usuarios de prueba, y los revisores no podrían entrar.
   - **Anuncios**: no contiene anuncios.
   - **Seguridad de los datos** (resumen fiel de lo que hace la app):
     - Datos recogidos: *Información personal* → nombre y dirección de correo; *Fotos* → foto de perfil (opcional); *Mensajes* → mensajes de los chats; *Archivos y documentos* → adjuntos del Cuaderno; *Actividad en la app* → contenido generado por el usuario (tareas y páginas del Cuaderno) y, si alguien escribe desde Ayuda → «Enviar comentarios», ese texto (opcional); *Información y rendimiento de la app* → registros de fallos (opcional: solo si se activa «Enviar informes de errores» en Ajustes → Privacidad; van sin nombre ni cuenta).
     - Finalidad: *Funcionalidad de la app* y *Gestión de la cuenta*. No se comparten con terceros (Firebase es proveedor de servicios, no cuenta como compartir).
     - Cifrados en tránsito: sí. Se pueden eliminar: sí.
     - **Eliminación de la cuenta**: dentro de la app (toca tu foto, después tu nombre → Eliminar la cuenta) y en la web: `https://whider.com/privacidad/#eliminar` (explica los pasos y
       lleva a la cuenta, como pide Google).
   - **Contenido de los usuarios** (chats, equipos y perfiles): Google exige que se acepten unas
     [normas](https://support.google.com/googleplay/android-developer/answer/9876937) antes de poder escribir a otras
     personas, y que se pueda denunciar y bloquear desde la app. WHIDER lo cumple: las normas se aceptan al entrar y al
     activar Personas, y están en `https://whider.com/normas/` (en inglés, `/terms/`) y en *Ajustes →
     Privacidad*. **Léelas antes de publicar**: dicen que revisas las denuncias y que cierras la cuenta de quien no las
     cumpla. Cómo se hace: [SEGURIDAD.md](SEGURIDAD.md#moderación-denuncias).
   - **Clasificación de contenido**: rellena el cuestionario (app de productividad; tiene chats entre usuarios, así que marca que permite la interacción entre usuarios).
   - **Público objetivo**: mayores de 14 años (la política lo indica así).
6. **Ficha de Play Store**: los textos (nombre, descripción breve y completa), el icono de 512 × 512, el gráfico de funciones de 1024 × 500, ocho capturas del móvil de 1080 × 1920 y cuatro de tablet de 2560 × 1440, en español y en inglés, están listos en [`docs/play/`](play/FICHA.md), con el orden de las capturas y una lista de comprobación antes de enviarla a revisión. El **correo de contacto del desarrollador** que pongas aquí es el que la política de privacidad indica para consultas.

## 5. Después de la primera subida (imprescindible para Google)

**Hazlo antes de enviar nada a revisión** (también la prueba cerrada): los revisores entran con «Continuar con
Google» y, sin la huella SHA‑1, en la versión de la tienda no funciona. La versión de Google Play está firmada con la
clave de Google, distinta de la de los APK de pruebas. Copia sus huellas de **Play Console → Prueba y publica → Configuración de la app → Integridad de la app → Firma de apps**:

1. **SHA‑1** → Firebase → Configuración del proyecto → tu app Android `com.whider.app` → *Agregar huella digital*. Sin esto, **«Continuar con Google» falla** en la versión de la tienda.
2. **SHA‑256** → añádela a la lista de [`.well-known/assetlinks.json`](../.well-known/assetlinks.json) (junto a la que ya hay) para que los enlaces de invitación abran la app directamente.
3. **Entrar con Google para todo el mundo**: en Google Cloud Console (el proyecto de Firebase) → *Google Auth Platform*
   (antes «Pantalla de consentimiento de OAuth») → *Público*, el estado de publicación tiene que ser **En producción**.
   Mientras está en *Prueba*, con Google solo pueden entrar los usuarios de prueba de esa lista: los revisores y el
   resto de personas verían «Acceso bloqueado». WHIDER solo pide el nombre, el correo y la foto (permisos básicos), así
   que pasar a producción no necesita la verificación de Google.
4. **Las reglas de la base de datos**: en Firebase → *Firestore Database* → *Reglas*, mira que lo publicado sea el archivo
   [`firestore.rules`](../firestore.rules) de este repositorio, que cambió por última vez el 23 de noviembre de 2026 (la
   consola enseña cuándo se publicaron). Con unas anteriores, algunas cuentas de Microsoft entran en la app pero no se
   sincronizan.
5. Cuando la ficha esté publicada, pon `https://play.google.com/store/apps/details?id=com.whider.app` en `play` dentro de [`sitio/descargas.js`](../sitio/descargas.js). La portada y las invitaciones mostrarán entonces **Google Play** en lugar de «Próximamente», y en Android las invitaciones llevarán a la ficha cuando la app no esté instalada.

## 6. Actualizaciones

El número de versión se cambia en un solo sitio (`node tools/version.js 2.3.4`, ver [PUBLICAR-UNA-VERSION.md](PUBLICAR-UNA-VERSION.md)), que calcula el `versionCode` de [`android/app/build.gradle`](../android/app/build.gradle) para que siempre suba: MAYOR·1.000.000 + MENOR·10.000 + PARCHE·100 + (beta 31-59 · rc 61-89 · estable 99). La 1.0 era `1000`; la 1.1.0 es `1010099`; la 2.2.2, `2020299`. Lo que enseña Google Play es el `versionName`: el número público («1.0» para la 2.3.3 y sus correcciones; ver [PUBLICAR-UNA-VERSION.md](PUBLICAR-UNA-VERSION.md#número-público-whider-10)). Cada versión publicada deja el AAB firmado en los artefactos de su ejecución (**Actions → Publicar versión → Android**) para subirlo a Play Console; las versiones de prueba (`-beta.N`) pueden ir a la pista de prueba cerrada.

## 7. El APK de GitHub, cuando WHIDER esté en Google Play

Cada publicación de GitHub lleva también `WHIDER-android.apk`, para probar. Va firmado con una clave de pruebas que está en
este repositorio (`android/app/whider-debug.keystore`), que es público: cualquiera podría firmar con ella otro APK, y Android
lo aceptaría como una actualización si alguien lo instala a mano. A la app de Google Play no le afecta: la firma Google con
otra clave. Además, desde 2027 Android irá [limitando en todos los países](https://developer.android.com/developer-verification)
la instalación de apps sin registrar. Cuando la ficha esté publicada:

1. Pon su enlace en `play` ([`sitio/descargas.js`](../sitio/descargas.js); apartado 5) y deja de repartir el APK.
2. Pide a quien lo tenga que mire que pone «Sincronizado» (*Ajustes → Cuenta*), que lo desinstale y que instale la de Google Play.
3. Quita de Firebase la huella SHA‑1 de la clave de pruebas: desde ese APK ya no se podrá entrar con Google.

## Lo técnico ya resuelto en la 1.0

- `targetSdk` y `compileSdk` 36 (Android 16), plugin de Android 8.13 y Gradle 8.14.
- De borde a borde: la app aparta su contenido de la barra de estado, la de navegación, el recorte de la cámara y el teclado.
- Botón Atrás con `OnBackPressedDispatcher` (compatible con el gesto predictivo).
- Recordatorios: desde la 1.1 la app declara `SCHEDULE_EXACT_ALARM` (no `USE_EXACT_ALARM`, que Google reserva a despertadores
  y calendarios). En Android 14+ viene desactivado: la app lo ofrece en Inicio cuando hay una tarea con hora, y también está
  en *Ajustes → Avisos → Avisos a la hora exacta*; sin él, los recordatorios siguen llegando con `setAndAllowWhileIdle`
  (Android puede retrasarlos hasta una hora). Si Play Console pide justificarlo, el motivo es que la función principal
  son los recordatorios de tareas a la hora que eliges.
- Widget «Hoy» para la pantalla de inicio y «Compartir con WHIDER» (texto y enlaces desde otras apps): no necesitan
  permisos.
- Permisos mínimos: Internet, notificaciones, vibración, reprogramar al reiniciar, alarmas exactas (opcional, ver arriba) y cámara (solo al escanear un QR).
- Sin anuncios, sin análisis ni seguimiento, sin compras dentro de la app.
- Acceso a archivos del WebView cerrado en las instalaciones nuevas.
