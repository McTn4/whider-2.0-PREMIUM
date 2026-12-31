# Los correos de la cuenta: que lleguen a la bandeja de entrada y con el aspecto de WHIDER

Solo los reciben las cuentas de **correo y contraseña** de antes: para elegir otra contraseña o confirmar el correo. Quien
entra con Google o Microsoft no recibe ninguno.

Los manda Firebase. Tal como viene, salen de `noreply@whider.firebaseapp.com`, una dirección terminada en un dominio que
comparten miles de proyectos: por eso Gmail los lleva a spam. Además, su enlace abre una página de Firebase sin el aspecto
de WHIDER. Se arregla mandándolos **desde `whider.com`** y con **la página y el texto de WHIDER**.

| Qué | Estado |
| --- | --- |
| Que salgan de `whider.com` (paso 1) | ✅ Puesto en Firebase el 31 de diciembre de 2026: falta verlo en un correo de verdad (paso 4) |
| La página de los enlaces, `https://whider.com/cuenta/` ([`cuenta/index.html`](../cuenta/index.html)), en español e inglés | ✅ Hecha: falta poner su dirección en Firebase (paso 2) |
| El texto del correo ([`correo/contrasena.html`](correo/contrasena.html)) | ✅ Hecho: falta pegarlo (paso 3) |
| La app avisa de que se mire también en la carpeta de spam | ✅ Hecho |
| Los pasos 2 y 3 | Firebase todavía no deja guardarlos: [cómo pedirlo](#3-el-remitente-el-asunto-y-el-texto) |

![El correo para elegir otra contraseña](correo/contrasena.jpg)

## Los pasos (unos 15 minutos, más la espera del paso 1)

Todo está en [Firebase → Authentication → Plantillas](https://console.firebase.google.com/project/whider/authentication/emails).
Abre **Restablecimiento de contraseña** y pulsa el lápiz.

### 1. Que salgan de whider.com (lo que los saca de spam)

1. Junto a la dirección del remitente, pulsa **Personalizar dominio** y escribe `whider.com`, sin `www` (con `www` no
   se puede: ese nombre ya lo usa la web y no admite los TXT).
2. Firebase enseña una tabla con varios registros (TXT y CNAME). Déjala abierta.
3. En otra pestaña: [Cloudflare](https://dash.cloudflare.com) → **whider.com → DNS → Registros → Añadir registro**. Copia cada
   uno con su tipo, su nombre y su valor, y en los CNAME deja la nube en gris (**Solo DNS**).
   - No cambies ni borres los que ya hay (`A`, `www`, `google-site-verification`): son los de la web.
   - Solo puede haber **un** TXT que empiece por `v=spf1`. Si ya hay uno, no crees otro: añade al que hay la parte
     `include:…` que da Firebase.
4. Añade también este, que Gmail y Outlook tienen en cuenta: tipo **TXT**, nombre `_dmarc`, contenido `v=DMARC1; p=none;`.
5. Comprueba que han quedado bien: en GitHub, [**Actions → Comprobar el correo**](https://github.com/McTn4/whider-2.0-PREMIUM/actions/workflows/correo.yml)
   **→ Run workflow**. En unos segundos dice cuáles están bien y cuáles faltan.
6. Vuelve a Firebase y pulsa **Verificar**. Puede tardar hasta un día; no hace falta tener la página abierta.
7. Cuando diga que está verificado, pulsa **Aplicar dominio personalizado**.

**Si la consola no deja verificarlo o aplicarlo**, se hace desde
[Cloud Shell](https://console.cloud.google.com/?project=whider&cloudshell=true), con la misma cuenta de Firebase:

```bash
bash <(curl -sS https://raw.githubusercontent.com/McTn4/whider-2.0-PREMIUM/main/tools/dominio-correo.sh)
```

[Esta orden](../tools/dominio-correo.sh) mira cómo está el dominio, lo verifica y lo aplica; si Google aún no ve bien los
registros, lo vuelve a intentar durante un cuarto de hora. Acaba en **LISTO** cuando los correos ya salen de `whider.com`. Lo que
puede responder Google:

- `FAILED` con `DKIM_MISMATCH`: para Google, los dos CNAME no llevan a donde deben. Si «Comprobar el correo» dice que están bien,
  puede que aún use los de antes: repítelo más tarde.
- `NOT_STARTED`: no hay ninguna verificación en marcha. No dice si el dominio está aplicado; la orden de arriba, sí.

**Si se ha puesto un dominio equivocado**, Firebase se queda con él mientras la verificación está pendiente y no deja cambiarlo.
Se cancela, también desde Cloud Shell, con esta
[orden de Google](https://cloud.google.com/identity-platform/docs/reference/rpc/google.cloud.identitytoolkit.v2beta1) y el
dominio equivocado en `domain`. Después se recarga la página de Firebase y se escribe el bueno:

```bash
curl -sS -X POST "https://identitytoolkit.googleapis.com/v2beta1/projects/whider/domain:verify" \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "X-Goog-User-Project: whider" \
  -H "Content-Type: application/json" \
  -d '{"domain":"www.whider.com","action":"CANCEL"}'
```

### 2. Que el enlace abra la página de WHIDER

En la misma ventana, **Personalizar URL de acción** → `https://whider.com/cuenta/` → **Guardar**. Vale para todas las
plantillas.

### 3. El remitente, el asunto y el texto

| Campo | Qué poner |
| --- | --- |
| Nombre del remitente | `WHIDER` |
| Asunto | `Elige una contraseña nueva para WHIDER` |
| Mensaje | Todo el contenido de [`correo/contrasena.html`](correo/contrasena.html) |

Si en el correo de prueba se ven las etiquetas (`<p>`, `<a>`…) en lugar del diseño, pega este texto en su sitio:

```text
Has pedido cambiar la contraseña de tu cuenta de WHIDER, %EMAIL%.

Elige una nueva aquí:
%LINK%

El enlace deja de funcionar al cabo de un rato y solo vale una vez. Si no lo has pedido tú, no hagas nada: tu contraseña
sigue siendo la misma.

WHIDER · whider.com
```

En las demás plantillas, Firebase solo deja cambiar el remitente y el asunto: pon también `WHIDER` y, en la de verificar el
correo, el asunto `Confirma tu correo de WHIDER`.

**Si no deja guardar** («Por el momento, no se pueden actualizar las plantillas de correo electrónico de este proyecto»; en la
API, `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`): es un límite que Google pone a muchos proyectos, no un error de la configuración.
Bloquea el asunto, el texto y la URL de acción. El dominio (paso 1), que es lo que saca los correos de spam, va aparte: se ha
verificado y aplicado con el límite puesto.

Mientras dure, los correos salen con el texto de Firebase, en el idioma de la app y con el nombre de WHIDER, y su enlace abre la
página de Firebase: funcionan igual. Para que lo quiten hay que escribir a la
[Asistencia de Firebase](https://firebase.google.com/support/troubleshooter/auth/email/help?hl=es-419):

```text
Project ID: whider

When I save a change in Authentication > Templates, the Firebase console says that the email templates of this project
can't be updated at this time ("Por el momento, no se pueden actualizar las plantillas de correo electrónico de este proyecto").

I would like to:
1. Set the action URL to https://whider.com/cuenta/
2. Change the subject and the message of the password reset template.

whider.com is my own domain. It is in the list of authorized domains, and it is already verified and applied as the custom domain
of these emails.

Could you please allow template changes for this project?
```

### 4. Probarlo

1. En WHIDER: **¿Tu cuenta es de correo y contraseña? → ¿Has olvidado la contraseña?**, y escribe el correo de una cuenta de
   ese tipo.
2. En Gmail, abre el correo → **⋮ → Mostrar original**: SPF, DKIM y DMARC tienen que decir **PASS**.
3. El enlace tiene que abrir `whider.com/cuenta/`. Mientras no se pueda guardar el paso 2, abre la página de Firebase.

Con esto deja de compartir la mala fama de otros, pero **quien decide es cada proveedor**: con un dominio nuevo, los
primeros correos aún pueden caer en spam. Si pasa, pulsa **No es spam**: Gmail aprende de eso.

## Cómo funciona la página

- Los enlaces llegan con `?mode=…&oobCode=…&lang=…`. La página habla directamente con Firebase, sin abrir ninguna sesión;
  el código del enlace no va a ningún otro sitio y, al usarse, se quita de la dirección.
- Sirve para elegir otra contraseña, confirmar el correo, cambiarlo y recuperar el de antes. Si el enlace ha caducado o ya se
  usó, lo dice y ofrece pedir otro.
- Abrir el enlace de la contraseña no lo gasta: algunos programas de correo los abren antes para revisarlos.
- La prueba, contra los emuladores de Firebase: `tests/e2e/correo-cuenta.js`.
