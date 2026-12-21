# Conectar WHIDER con Claude

Con la conexión, **Claude ve tus tareas de WHIDER y las gestiona contigo**: planificar el día, convertir un texto (unas
notas, un correo, el acta de una reunión) en tareas con su fecha y su importancia, reprogramar lo vencido, completar,
borrar o revisar la semana. Todo lo que cambia Claude llega al momento a tu móvil, tu ordenador y la web, como si lo
hubieras hecho tú en otro dispositivo.

Es un **conector MCP** (Model Context Protocol, el estándar con el que Claude se conecta a otras aplicaciones) que vive en
la propia web de WHIDER:

```text
https://whider-red.vercel.app/mcp
```

Con la próxima versión de la app (la siguiente a la 1.0), **Ajustes → Claude** (en «Apps conectadas») tendrá los
pasos, la dirección para copiar y un botón que abre Claude. Ahí verás si Claude está conectado, desde cuándo y cuándo lo
usó por última vez, y lo desconectarás. En la 1.0 no aparece; el conector funciona igual
([cuándo aparece](#cuándo-aparece-ajustes--claude)).

## Cómo se conecta

### En claude.ai (web), Claude para ordenador y la app del móvil

1. En Claude, abre la página de conectores ([claude.ai/customize/connectors](https://claude.ai/customize/connectors))
   y pulsa **+ → Añadir conector personalizado**.
2. Pega la dirección `https://whider-red.vercel.app/mcp` y pulsa **Continuar**. Comprueba que el nombre sea `WHIDER` y
   deja el inicio de sesión que detecta Claude (**OAuth**; sirven tanto el cliente OAuth de Claude como el registro
   automático). Pulsa **Añadir**.
3. Pulsa **Conectar**. Se abre la página de WHIDER [`/conectar/`](../conectar/index.html): entra con tu cuenta de
   WHIDER (Google, Microsoft o Apple; si ya la tienes abierta en la web de ese navegador, sales directamente al permiso)
   y pulsa **Permitir**. Vuelves a Claude, ya conectado.
4. En una conversación, pulsa **+** (abajo a la izquierda) → **Conectores** y activa WHIDER.

Se añade una vez y queda en tu cuenta de Claude: sirve en claude.ai, en Claude para ordenador (también en Cowork) y en
la app del móvil. En el plan gratuito se puede tener un conector personalizado. En los planes de empresa (Team y
Enterprise), quien administra la organización añade el conector una vez y cada persona lo conecta con su propia cuenta
de WHIDER.

### En Claude Code

```bash
claude mcp add --transport http whider https://whider-red.vercel.app/mcp
```

Después, dentro de Claude Code, escribe `/mcp`, elige **whider** y **Autenticar**: se abre el navegador con la misma
página para dar permiso.

También se puede instalar como **plugin** ([McTn4/whiderplugin](https://github.com/McTn4/whiderplugin)), que añade el
conector y tres habilidades: planificar el día, la revisión semanal y pasar un texto a tareas.

```bash
claude plugin install whider --marketplace McTn4/whiderplugin
```

Las mismas habilidades se pueden subir a claude.ai como ZIP; los pasos están en el README del plugin.

### Si entras en WHIDER con correo y contraseña

La página de permiso ofrece Google, Microsoft y Apple. Con una cuenta de correo y contraseña (las de antes), entra
primero en la [web de WHIDER](https://whider-red.vercel.app/app) en ese mismo navegador y vuelve a pulsar **Conectar**
en Claude: la página aprovecha esa sesión. El correo tiene que estar verificado (Ajustes → Cuenta → Verificar el correo).

## Qué puede hacer Claude

| Herramienta | Qué hace |
| --- | --- |
| `get_overview` | El día de hoy en tu zona horaria: vencidas, tareas de hoy, los próximos 7 días, tus categorías y tu racha |
| `list_tasks` | Tareas con filtros: pendientes, hoy, vencidas, próximas (con las fechas futuras de lo que se repite), sin fecha, completadas o todas; por fechas, categoría, importancia o texto |
| `get_task` | Una tarea con todo: notas completas, subtareas, fechas de creación, edición y completado |
| `create_tasks` | Crea hasta 50 de una vez, con fecha, hora, categoría, importancia, repetición, subtareas, duración y aviso; también lee el texto como el campo «Añadir tarea» de la app («Llamar al dentista mañana a las 10 #trabajo !!») |
| `update_tasks` | Cambia hasta 100 de una vez: cualquier campo, subtareas (añadir, marcar, quitar), «en curso» y completar |
| `complete_tasks` | Completa o reabre tareas; si se repite, crea la siguiente como la app |
| `delete_tasks` | Borra tareas en todos tus dispositivos |
| `create_category` | Crea una categoría (con color, si quieres) |
| `get_stats` | Completadas por día, total, media, mejor día, racha, minutos de enfoque y por categoría |

Ejemplos para pedirle a Claude:

- «¿Qué tengo hoy? Ordénamelo por importancia y dime qué puedo dejar para mañana.»
- «Pasa a tareas lo que sale de estas notas de la reunión, con fecha y categoría Trabajo.»
- «Reprograma todo lo vencido a esta semana, repartido para que no haya más de tres por día.»
- «Hazme una revisión de la semana: qué he terminado, qué se me ha quedado atrás y qué propones.»
- «Crea una rutina de gimnasio los lunes, miércoles y viernes a las 7.»

Claude no ve tu **Cuaderno**, tus **amigos**, tus **mensajes** ni tu **contraseña**: solo tareas, subtareas, notas de las
tareas, categorías y tu progreso.

## Privacidad y seguridad

- **Tu sesión, tus reglas**: el servidor no tiene ninguna llave maestra de la base de datos. Trabaja con la sesión que
  abres en `/conectar/`, así que las [reglas de Firestore](../firestore.rules) se aplican igual que en la app: solo puede
  tocar tu cuenta.
- **No guarda tus tareas**: no hay base de datos de sesiones. El permiso que recibe Claude (un token) va **cifrado con
  AES-256-GCM** y lleva dentro tu sesión, tu zona horaria y tu idioma; solo el servidor de WHIDER puede abrirlo. El token
  de acceso dura 1 hora y el de renovación, 90 días desde su último uso.
- **Cada conexión queda apuntada en tu cuenta** (`users/{uid}/conexiones/claude`, con tus mismas reglas de Firestore):
  qué programa es (Claude, Claude Code u otro), desde cuándo y su último uso (como mucho, cada 10 minutos). Es lo que
  enseñará Ajustes → Claude con la próxima versión de la app. Antes de cada uso, el servidor comprueba que la conexión
  sigue ahí. Se guardan como mucho 10; las que llevan más de 90 días sin usarse se quitan solas al conectar otra.
- **Solo vuelve a Claude**: los códigos de permiso solo se entregan a Claude (`claude.ai` y `claude.com`) y a programas
  de tu propio ordenador (`http://localhost`, como Claude Code), con PKCE (S256) y de un solo uso.
- **Lo que lee Claude** lo trata Anthropic según su política de privacidad. La de WHIDER lo explica en
  [privacidad](../privacidad/index.html).
- **Desconectar**: quita el conector en [tus conectores de Claude](https://claude.ai/customize/connectors/yours) (menú
  **⋯** de WHIDER). Con la próxima versión de la app, también en **Ajustes → Claude → Desconectar Claude** (o **Quitar**
  en una de ellas, si tienes varias), que lo corta al momento: Claude no puede volver a usar tus tareas hasta que lo
  conectes otra vez desde Claude. Cerrar sesión en la app de WHIDER **no** desconecta a Claude. Si se borra tu cuenta
  de WHIDER, la conexión deja de funcionar al momento.
- Si conectaste Claude el primer día (20 de diciembre de 2026), antes de que el servidor empezara a apuntar las
  conexiones, Claude pide conectar otra vez (una sola vez).

## Para quien mantiene el servidor

### Cómo está hecho

| Archivo | Qué hace |
| --- | --- |
| [`api/mcp.js`](../api/mcp.js) | El servidor MCP en `/mcp` (Streamable HTTP sin sesión, JSON-RPC por POST). Sin token responde 401 con la dirección de los metadatos |
| [`api/oauth.js`](../api/oauth.js) | Los puntos del inicio de sesión: metadatos (`/.well-known/…`), registro dinámico, `/oauth/token` y lo que usa `/conectar/` |
| [`conectar/index.html`](../conectar/index.html) | La página donde la persona entra y da permiso (español e inglés) |
| [`servidor/oauth.js`](../servidor/oauth.js) | OAuth 2.1: clientes (registro dinámico firmado o ficha en su dirección), PKCE, códigos y tokens |
| [`servidor/claves.js`](../servidor/claves.js) | Cifrado de los tokens y firmas, a partir de `WHIDER_MCP_CLAVE` |
| [`servidor/nube.js`](../servidor/nube.js) | Firebase por REST con la sesión de la persona: token de Google, leer y guardar `users/{uid}/state/app` |
| [`servidor/conexion.js`](../servidor/conexion.js) | El registro de las conexiones (`users/{uid}/conexiones/claude`): se apunta al conectar, se comprueba antes de cada uso y se anota el último uso |
| [`js/core/claude.js`](../js/core/claude.js) y Ajustes → Claude ([`js/screens/settings.js`](../js/screens/settings.js)) | En la app: las conexiones en vivo, quitarlas y los pasos para conectar (desde la versión siguiente a la 1.0, `W.Claude.available()`) |
| [`servidor/nucleo.js`](../servidor/nucleo.js) | Carga los archivos de `js/core/` de la app en un contexto aislado: mismas repeticiones, fusión y borrados |
| [`servidor/herramientas.js`](../servidor/herramientas.js) | Las nueve herramientas y sus descripciones para Claude |

Cada cambio se hace como lo haría un dispositivo más: lee tu copia de la nube, la abre con la lógica de la app (que
pone al día las tareas de cada día), aplica el cambio, lo fusiona con `Sync.merge` y lo guarda solo si nadie la ha
cambiado entretanto (si no, vuelve a empezar). Los demás dispositivos lo reciben al instante, porque escuchan ese
documento.

### Variables de entorno (Vercel → Settings → Environment Variables)

| Variable | Obligatoria | Qué es |
| --- | --- | --- |
| `WHIDER_MCP_CLAVE` | Sí | La clave con la que se cifran los tokens (32 caracteres o más, **secreta**). Cambiarla desconecta a la vez todas las conexiones con Claude |
| `WHIDER_MCP_REDIRECCIONES` | No | Otras direcciones de vuelta permitidas, exactas y separadas por comas (además de Claude y `localhost`) |
| `WHIDER_MCP_BASE` | No | Otra dirección pública (por defecto, `links.base` de [`js/config.js`](../js/config.js)) |

Para generar una clave nueva (y pegarla directamente en Vercel, marcada como *Sensitive*, sin guardarla en ningún
otro sitio):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Sin `WHIDER_MCP_CLAVE`, `/mcp` y el registro responden 503 («el servidor no está configurado») y nada más cambia.

### Cuándo aparece Ajustes → Claude

El servidor (el conector, el registro de las conexiones y sus comprobaciones) funciona desde el 20 de diciembre de 2026
con cualquier versión de la app. La sección de los ajustes, en cambio, llega con la versión siguiente a WHIDER 1.0
(2.3.3): `W.Claude.available()` en [`js/core/claude.js`](../js/core/claude.js) la enseña en cualquier versión posterior
(las de prueba cuentan como su versión: 2.4.0-beta.1 es 2.4.0). En la 1.0 no está en la portada de los ajustes, el
buscador no la encuentra, `Settings.open('claude')` no la abre y la privacidad de la app no la nombra.
`WHIDER_CONFIG.claude` la enseña (`true`) o la quita (`false`) en cualquier versión; las pruebas la usan.

Al publicar esa versión, la [privacidad](../privacidad/index.html), la [versión en inglés](../privacy/index.html) y la
página de permiso ([`conectar/index.html`](../conectar/index.html), el texto `revoke`) vuelven a nombrarla: cómo quedan
está en un comentario junto a cada texto, y `npm run check` falla hasta que estén
([`tests/unit/versiones.test.js`](../tests/unit/versiones.test.js)).

### Pruebas

- `tests/unit/claude-herramientas.test.js`, `claude-oauth.test.js` y `claude-mcp.test.js`: las herramientas sobre la
  lógica real de la app, el inicio de sesión, el registro de las conexiones (desconectar desde la app corta el acceso
  al momento) y el protocolo, con una nube de mentira (`tests/unit/_claude.js`). Entran en `npm run test:unit`.
- `tests/e2e/claude-ajustes.js` (grupo `nube`): Ajustes → Claude contra los emuladores de Firebase y sus reglas: estado
  en vivo, quitar, desconectar, copiar la dirección y abrir Claude; y que en la 1.0 no aparece por ningún lado (sí, sola,
  en la versión siguiente, simulada).
- Comprobar producción (no hace falta ninguna clave):

  ```bash
  curl -s https://whider-red.vercel.app/.well-known/oauth-protected-resource/mcp
  ```

  ```bash
  curl -s https://whider-red.vercel.app/.well-known/oauth-authorization-server
  ```

  ```bash
  curl -si -X POST https://whider-red.vercel.app/mcp -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"ping"}'
  ```

  Los dos primeros devuelven los metadatos y el tercero, `401` con la cabecera `WWW-Authenticate` que señala a los
  metadatos.
- Con el inspector de MCP: `npx @modelcontextprotocol/inspector`, transporte *Streamable HTTP* y la dirección de `/mcp`.

### Límites

- El documento de la app en la nube tiene un máximo de 1 MB, igual que en la app; si se supera, Claude lo explica y no
  cambia nada.
- Cada uso de una herramienta lee una vez el documento de la nube (y lo escribe una vez si hay cambios), más una lectura
  del registro de conexiones (y una escritura cada 10 minutos, como mucho, para el último uso): cuenta para el plan
  gratuito de Firebase como una sincronización de la app ([COSTES.md](COSTES.md)).
- El Cuaderno, los chats y los equipos quedan fuera a propósito.
