# Seguridad de WHIDER

Resumen de cómo se protegen los datos, qué se ha reforzado en la 1.1 y qué queda por activar desde las
consolas de Firebase y Google Cloud (pasos que solo puede dar quien administra el proyecto).

## Lo que ya protege la nube

Las reglas de [`firestore.rules`](../firestore.rules) se comprueban en el servidor, así que valen igual
aunque alguien use la API sin la app:

| Qué | Quién puede |
| --- | --- |
| Tus datos (`users/{uid}/…`: tareas, Cuaderno, adjuntos, archivo) | Solo tú |
| Un perfil público (`profiles/{uid}`) | Leerlo: cualquier cuenta verificada que sepa el identificador. **Listarlos todos: nadie.** Escribirlo: su dueño (nombre ≤ 80 caracteres, foto < 100 KB) |
| Un código de amigo (`codes/…`) | Consultar uno concreto; nadie puede listarlos |
| Tu buzón (`inbox/{uid}`) | Tú lo lees y lo vacías; los demás solo escriben su propia entrada, pequeña, y **no si los has bloqueado** |
| Equipos, sus páginas y adjuntos | Solo sus miembros |
| Chats y mensajes | Solo sus miembros; en un chat de dos, **no si la otra persona te ha bloqueado** |
| Bloqueos (`blocks/{tú_otro}`) | Solo quien bloquea los ve y los cambia |
| Denuncias (`reports/`) | Se crean desde la app; **solo se leen desde la consola** |

Todo exige un correo verificado. Las pruebas `tests/e2e/seguridad.js` comprueban estas reglas contra el
emulador con el archivo real.

## El servidor de los calendarios suscritos

[`api/calendario.js`](../api/calendario.js) es una de las dos partes de WHIDER con servidor (funciones de Vercel; la
otra es la conexión con Claude, más abajo): trae
el `.ics` de un calendario suscrito, porque los navegadores no dejan que una web lo lea de otro sitio. Una función
que descarga lo que le piden podría usarse para llegar a la red interna o como intermediario para otra cosa, así que:

| Protección | Cómo |
| --- | --- |
| Solo calendarios públicos de Internet | https (y `webcal://`), puerto 443, sin usuario ni contraseña, nombres de dominio (no IP) y nada de `localhost`, `.local`, `.internal`… |
| Nunca la red interna | La resolución de nombres que usa la propia conexión rechaza cualquier dirección privada, local o reservada (también `169.254.169.254`, la de los metadatos de las nubes), así que no hay hueco entre comprobar y conectar; cada redirección (como mucho 4) se vuelve a comprobar |
| No sirve para otra cosa | Lo que llega tiene que empezar por `BEGIN:VCALENDAR`; como mucho 8 segundos y 12 MB; se devuelve como `text/calendar` con `nosniff` |
| Privacidad | La dirección (que en Google lleva la clave del calendario) va en el cuerpo de la petición, no en la URL, y no se escribe en ningún registro; la respuesta lleva `Cache-Control: no-store` |
| Abuso | CORS solo para la propia web, la app de Android y la del ordenador; 60 peticiones cada 10 minutos por IP (en cada instancia). Si hiciera falta más, el cortafuegos de Vercel permite reglas de límite por ruta |

Las pruebas `tests/unit/calendario-api.test.js` cubren cada una (sin red de verdad). Para comprobar la de producción:
`https://whider.com/api/calendario?comprobar` trae siempre el mismo calendario público (los festivos de
España de Google) y responde `{"ok":true,"events":…}`.

## La conexión con Claude

[`api/mcp.js`](../api/mcp.js) y [`api/oauth.js`](../api/oauth.js) dejan que Claude lea y cambie las tareas de quien lo
conecta (guía completa: [CONECTAR-CON-CLAUDE.md](CONECTAR-CON-CLAUDE.md)). Es OAuth 2.1 sin base de datos de sesiones:

| Protección | Cómo |
| --- | --- |
| Sin llave maestra | El servidor no usa ninguna cuenta de servicio: trabaja con la sesión de Firebase que la persona abre en `/conectar/`, así que las reglas de Firestore se aplican igual que en la app (solo sus documentos `users/{uid}/state/app` y `users/{uid}/conexiones/claude`) |
| Tokens que solo abre el servidor | Código, token de acceso (1 hora) y de renovación (90 días desde el último uso) van cifrados con AES-256-GCM con una clave derivada (HKDF) de `WHIDER_MCP_CLAVE`, una variable secreta de Vercel; cada tipo con su nombre como dato asociado, así uno no pasa por otro |
| El código solo vuelve a Claude | Redirecciones exactas a `claude.ai` y `claude.com`, o `http://localhost` (programas del propio ordenador, con aviso en la página); PKCE S256 obligatorio; el código caduca a los 5 minutos y solo se canjea una vez |
| Clientes sin guardar nada | El registro dinámico devuelve un identificador firmado (HMAC) que lleva sus redirecciones; el secreto de los clientes confidenciales se recalcula con la misma clave |
| La página de permiso | `/conectar/` no se puede incrustar (`frame-ancestors 'none'`, `X-Frame-Options: DENY`), no se guarda en caché y sus llamadas (`/oauth/check`, `/oauth/code`) solo se aceptan desde la propia web |
| Cuentas | Como en las reglas: Google, Microsoft, Apple o correo verificado. Si la sesión de Firebase deja de valer (cuenta borrada, contraseña cambiada), la renovación falla y hay que volver a conectar |
| Lo que ve Claude | Tareas, subtareas, notas de las tareas, categorías y progreso; nunca el Cuaderno, los chats, los equipos ni los datos de otras personas |
| Desconectar desde la app | Cada conexión se apunta en `users/{uid}/conexiones/claude` al dar permiso, y el token lleva su identificador. Antes de cada uso y de cada renovación, el servidor comprueba que sigue ahí: si se quita en Ajustes → Claude (en la app desde la versión siguiente a la 1.0), el acceso se corta al momento. Anotar el último uso no puede deshacer una desconexión (escritura condicionada a la versión del documento) |

Para cortar todas las conexiones a la vez (por ejemplo, si la clave se filtrara), basta con cambiar `WHIDER_MCP_CLAVE` en
Vercel y volver a publicar. Las pruebas: `tests/unit/claude-oauth.test.js`, `claude-mcp.test.js`,
`claude-herramientas.test.js` y, con los emuladores de Firebase, `tests/e2e/claude-ajustes.js`.

## Moderación: denuncias

Las [normas de uso](../normas/index.html) dicen qué no está permitido y prometen revisar lo que se denuncia; Google Play
también lo exige. Las denuncias quedan en Firestore → colección `reports` (quién denuncia, `by`; a quién, `who`; el motivo,
`reason`; dónde, `where`, y un extracto, `excerpt`). No llega ningún aviso: **míralas al menos una vez por semana**. Para
actuar, desde la consola de Firebase:

1. **Borrar un mensaje para todos.** `where` dice dónde está: «chat `dm_…` · mensaje `m_…`» es el documento
   `chats/dm_…/msgs/m_…`. No lo borres (seguiría en los dispositivos que ya lo tienen): deja `text` vacío, añade `del`
   (booleano) con `true` y, si tiene `ref`, quítalo. Después, en el documento del chat (`chats/dm_…`), pon en el mapa
   `changes` (créalo si no está) un campo con el nombre del mensaje (`m_…`) y la hora de ahora en milisegundos, como número
   (la da `Date.now()` en la consola del navegador). Si era el último mensaje, vacía también `last.text`.
2. **Cerrar la cuenta**: Authentication → Usuarios → «Inhabilitar cuenta». Si tiene WHIDER abierta, sale sola en una hora
   como mucho, y ya no puede volver a entrar («Esta cuenta está desactivada»).
3. Si hace falta, borra su perfil (`profiles/{uid}`) y su código (`codes/…`).
4. Responde a quien denunció si dejó un modo de contacto.

## Límites de uso y App Check

Las reglas de Firestore no pueden contar cuántas peticiones hace cada persona. Lo que sí se aplica:
tamaños máximos, quién puede escribir dónde y el bloqueo. Para frenar abusos con scripts:

1. **App Check** (Firebase → App Check): registra la app web con **reCAPTCHA Enterprise** y empieza en modo
   «supervisión» para ver cuánto tráfico vendría de fuera de la app. Ojo: la app de **Android** es una
   WebView y la de **escritorio** carga desde `app://`, y ninguna de las dos puede obtener un token de
   reCAPTCHA. **No actives la aplicación obligatoria** hasta que esas apps tengan su propio proveedor (Play
   Integrity en Android con el SDK nativo; un token de depuración o un servidor propio para el escritorio).
2. **Cuotas**: Google Cloud → APIs → Cloud Firestore API → Cuotas, y un **presupuesto con alertas** (ver
   [COSTES.md](COSTES.md)).
3. **Dominios autorizados** de Authentication: deja solo `whider.com`, la dirección de antes (`whider-red.vercel.app`,
   que usan las apps ya instaladas), los dos que trae Firebase y `localhost` (lo usa la app de ordenador para entrar).

## Verificación en dos pasos (2FA)

**Estudio:**

- Firebase Authentication ofrece segundo factor por **SMS** y por **app de autenticación (TOTP)** solo con
  **Identity Platform** (plan de pago por uso; los SMS se cobran aparte y varían por país).
- TOTP es la opción recomendable: no cuesta por mensaje y funciona sin cobertura. El SDK web lo soporta
  (`multiFactor`, `TotpMultiFactorGenerator`) y WHIDER ya tiene lector y generador de QR para el alta.
- Quien entra con **Google** ya puede tener la verificación en dos pasos en su cuenta de Google; afecta solo
  a las cuentas de correo y contraseña.
- En la app de escritorio el inicio de sesión con Google va por el navegador del sistema, que ya pide el
  segundo factor de Google.

**Estado:** no implementado en la 1.1. Pasos para hacerlo: activar Identity Platform en la consola,
habilitar TOTP, añadir al paquete de Firebase (`tools/firebase-bundle/entry.js`) las funciones de MFA, una
pantalla en Ajustes → Cuenta para darlo de alta (QR + código) y pedir el código al iniciar sesión
(`auth/multi-factor-auth-required`). El emulador de Authentication no admite TOTP, así que habría que
probarlo contra un proyecto de pruebas.

## Otras recomendaciones

- La clave de firma de **depuración** de Android está en el repositorio a propósito (solo firma el APK de
  pruebas); la clave de **subida a Google Play** nunca debe estar en el repositorio: va en los secretos de
  GitHub (ver [PUBLICAR-EN-GOOGLE-PLAY.md](PUBLICAR-EN-GOOGLE-PLAY.md)).
- Los correos de verificación y de cambio de contraseña salen en español (`auth.languageCode = 'es'`). Para
  que salgan desde un dominio propio hace falta comprar el dominio y configurar SPF y DKIM en Authentication
  → Plantillas.
