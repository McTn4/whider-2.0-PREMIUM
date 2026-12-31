# Dominio propio

La dirección de WHIDER es **`whider.com`** desde la 2.3.10 (31 de diciembre de 2026): la portada, la app (`/app`), los
enlaces de invitación, las páginas legales y lo que nombran las apps. `www.whider.com` lleva a ella.

**La de antes, `whider-red.vercel.app`, tiene que seguir funcionando**: la usan las apps ya instaladas hasta que se
actualizan, y las invitaciones y los códigos QR que ya se han enviado. [`vercel.json`](../vercel.json) decide qué hace:

| Dirección de antes | Qué hace |
| --- | --- |
| La portada, las invitaciones (`/i/`) y las páginas legales | Llevan a la misma página de `whider.com` |
| `/app` | Sigue abriendo la app, con un aviso para seguir en `whider.com`. Sin redirección: quien la usaba sin cuenta tiene ahí sus datos, que suben a su cuenta al entrar |
| `/entrar/`, `/api/`, `/__/…` y los archivos | Responden igual: los usan las apps instaladas |
| `/mcp` (el conector de Claude) | Dice que su dirección es `https://whider.com/mcp`: quien lo hubiera añadido con la de antes tiene que quitarlo y añadirlo con esta |

## Lo que pasó el 20 de noviembre de 2026 (para que no se repita)

Se añadió `whider.app` al proyecto de Vercel **sin comprarlo** y se hizo que `whider-red.vercel.app` redirigiera a él.
Como `whider.app` no llevaba a ninguna parte, la web, la app en el navegador, las invitaciones y la política de
privacidad dejaron de funcionar unas 13 horas, y cualquiera que comprara `whider.app` habría recibido todas las
visitas. Al quitar `whider.app`, Vercel quitó también `whider-red.vercel.app` (las direcciones que redirigen a un
dominio se van con él); se volvió a añadir, sin redirección. Dos reglas:

- **Nunca redirigir a un dominio que no está comprado y respondiendo.**
- Para quitar un dominio al que redirige otro, quitar antes la redirección.

## Lo que se hizo, en orden (sirve para otro cambio)

1. ✅ **Comprar** `whider.com` y **añadirlo al proyecto** «whider» de Vercel, conectado a **Production**, sin que la dirección
   de antes redirija a él.
2. ✅ **Comprobar** que `https://whider.com` enseña la portada y `https://whider.com/app` la app.
3. ✅ **Firebase** → *Authentication → Settings → Authorized domains*: añadir `whider.com`. Sin eso no se puede entrar con
   Google ni Microsoft desde él, ni desde Android o el icono del iPhone, que usan su página `/entrar/`.
4. ✅ **La app**: la dirección base de los enlaces (`links.base`) y la de antes (`links.old`) en
   [`js/config.js`](../js/config.js), y las páginas que la repiten (`sitio/`, `i/`, `privacidad/`, `privacy/`, `normas/`, `terms/`,
   `js/core/invite.js`, `storage-cors.json`, `tools/version.js`).
5. ✅ **Android**: los dos dominios que abren la app (`android:host` en
   [`AndroidManifest.xml`](../android/app/src/main/AndroidManifest.xml) y `MainActivity.java`), con el mismo
   [`.well-known/assetlinks.json`](../.well-known/assetlinks.json).
6. ✅ **La dirección de antes** lleva a la nueva en lo que no depende de lo guardado en el navegador (la tabla de arriba).

A mano:

- ✅ **Los correos de la cuenta** salen de `whider.com`. Falta su diseño, que Firebase todavía no deja guardar:
  [CORREOS-DE-LA-CUENTA.md](CORREOS-DE-LA-CUENTA.md).
- **Google Play**: las direcciones de la política de privacidad y de «eliminar la cuenta» en la ficha
  ([PUBLICAR-EN-GOOGLE-PLAY.md](PUBLICAR-EN-GOOGLE-PLAY.md)).
- **Los adjuntos en Storage** (solo si se activan): volver a aplicar [`storage-cors.json`](../storage-cors.json).
- **`whider-red.vercel.app`** no se quita del proyecto de Vercel ni de los dominios autorizados de Firebase.
