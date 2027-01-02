# Publicar una versión de WHIDER

Una versión es una foto de la app con número, notas y todos sus instaladores. Desde la 1.1 se publica sola en
GitHub al cambiar el número en `package.json`; la web (Vercel) se sigue publicando con cada cambio en `main`.

## Números de versión

[Versionado semántico](https://semver.org/lang/es/): `MAYOR.MENOR.PARCHE`.

| Cambio | Ejemplo | Cuándo |
| --- | --- | --- |
| Parche | 1.1.0 → 1.1.1 | Solo correcciones |
| Menor | 1.1.1 → 1.2.0 | Funciones nuevas que no rompen nada |
| Mayor | 1.2.0 → 2.0.0 | Algo deja de funcionar como antes (datos, cuentas, requisitos del sistema) |
| De prueba | 1.2.0-beta.1, 1.2.0-rc.1 | Para probar antes de la estable (`alpha` < `beta` < `rc`, de 1 a 29) |

La versión de verdad está en **`package.json`**. `node tools/version.js` la copia a todo lo demás (no se toca a mano):

| Dónde | Qué |
| --- | --- |
| `desktop/package.json` | La app de escritorio y sus actualizaciones automáticas (y `publicVersion`, para «Acerca de WHIDER») |
| `android/app/build.gradle` | `versionCode` = MAYOR·1.000.000 + MENOR·10.000 + PARCHE·100 + (alpha 1-29 · beta 31-59 · rc 61-89 · estable 99), de la versión de verdad: siempre sube, como exige Google Play (2.2.1 → 2020199, 2.2.2 → 2020299). `versionName`, el que enseña Google Play: el número público («1.0») |
| `js/core/version.js` | La versión (`VERSION`), su número público (`PUBLIC_VERSION`) y las notas de «Novedades» (sacadas del CHANGELOG) |
| `sitio/descargas.js` | La versión que anuncia la portada: la última **estable** del CHANGELOG (`version`) y su número público (`publico`) |
| `sitio/index.html` y `sitio/en/index.html` | Ese número en la portada («WHIDER 1.0») y, en la de español, sus novedades (las primeras de «Novedades» del CHANGELOG, en su primera frase; en un parche solo con correcciones, las de su versión menor) |

## Número público («WHIDER 1.0»)

Las versiones de WHIDER se nombran con **un solo número: 1.0, 2.0, 3.0…** (nunca 1.1 ni 1.0.1). WHIDER sale en Google
Play como **1.0**: la versión de verdad **2.3.3** y sus correcciones (2.3.4…). La de verdad no puede bajar: las actualizaciones automáticas del
ordenador y Google Play (`versionCode`) la necesitan siempre creciente. Por eso cada versión tiene además su **número
público**, el que ven las personas: en la app (Novedades, tu cuenta, Ajustes), en la web, en Google Play
(`versionName`) y en el nombre de la publicación de GitHub («WHIDER 1.0»; la etiqueta sigue siendo `v2.3.3`). Está en
`package.json` → `publicVersions`.

Antes de Google Play, la 2.2.2 se publicó como «WHIDER 1.0» y de la 2.2.3 a la 2.3.2 como «1.0.1»… «1.1.2». Con la
2.3.3 la numeración pública volvió a empezar en 1.0: las anteriores ya no tienen número público y la app no las enseña
en Novedades (en GitHub y en este CHANGELOG siguen con su nombre de entonces).

No hace falta escribirlo: sale del de la anterior. Un parche (solo correcciones) no lo cambia; cualquier otra versión es
la siguiente.

| Versión de verdad | Número público |
| --- | --- |
| 2.3.3 | 1.0 |
| 2.3.4 (parche) | 1.0 (sus correcciones) |
| 2.4.0-beta.1 | 2.0 beta 1 |
| 2.4.0 (menor o mayor) | 2.0 |
| 2.5.0 | 3.0 |

Para poner otro: `node tools/version.js 2.4.0 --public 3.0` (a partir de ahí, los siguientes salen de ese).
`node tools/version.js --public-name` imprime el de la versión actual. Las versiones de antes no tienen número público
y la app no las enseña en Novedades; en los datos técnicos de «Enviar comentarios» va la de verdad entre paréntesis
(«WHIDER 1.0 (2.3.3)»), para saber exactamente qué compilación es.

> El aviso de una versión nueva usa el nombre con el que se publica: el de la publicación de GitHub en Android (el APK) y
> el de `latest.yml` en el ordenador (`releaseName`, que `tools/version.js` escribe en `desktop/package.json` →
> `build.releaseInfo`). Si es el mismo número que ya tienes, el aviso habla de correcciones («Hay correcciones para
> WHIDER 1.0»).

## Pasos

1. **Escribe la entrada en [`CHANGELOG.md`](../CHANGELOG.md)**, arriba del todo:

   ```markdown
   ## [1.2.0] · 2026-12-01

   Una frase que resuma la versión.

   ### Novedades
   - **Lo nuevo**: qué es y dónde está.
   ### Mejoras
   ### Correcciones
   ### Seguridad
   ### Para desarrolladores
   ```

   Las cuatro primeras secciones se ven en la app (Ajustes → Ayuda → Novedades y el aviso en Hoy); «Para
   desarrolladores», solo en GitHub. Escribe para quien usa la app: qué puede hacer ahora y dónde.

   Lo que se va haciendo para la versión siguiente se apunta en `## [Sin publicar]`: al cambiar el número, esa sección
   pasa a ser la de la versión nueva. Si lo que se publica es una **corrección** y ahí ya hay cosas de la siguiente
   (hoy, lo nuevo de la 1.0), escribe la corrección en su propia sección, justo debajo (`## [2.3.4] · 2026-12-23`, solo con
   «Correcciones» y «Seguridad»): «Sin publicar» se queda como está.

2. **Cambia el número** (y todo lo que depende de él):

   ```bash
   node tools/version.js 2.3.0
   ```

   Pone también su número público (ver arriba). Si no es un parche, traduce también sus novedades en la portada en
   inglés: la lista `<ul class="news">` de `sitio/en/index.html`, con su número público: `data-news-version="2.0"`.
   Hasta entonces `npm run version:check` lo recuerda y falla (una corrección mantiene las de su versión).

3. **Comprueba** que todo está en verde:

   ```bash
   npm run check
   ```

   ```bash
   npm run test:todo
   ```

4. **Sube los cambios a `main`.** El flujo [«Publicar versión»](../.github/workflows/release.yml) ve que la etiqueta
   `v1.2.0` no existe y entonces:
   - compila Windows, macOS (Apple Silicon e Intel), Linux (AppImage y .deb) y Android;
   - instala las de ordenador, las abre y comprueba que funcionan (`desktop/scripts/probar-instalada.js`);
   - comprueba que `latest.yml` es de esa versión;
   - crea la publicación `v1.2.0` con las notas del CHANGELOG, las instrucciones de instalación y las sumas SHA-256.

   Una versión **de prueba** sale como *Pre-release*: no la reciben las actualizaciones automáticas ni la anuncia
   la portada. Una **estable** pasa a ser *Latest*.

   Si falla un instalador, no se publica nada. Cuando el trabajo se cancela tras unos 15 minutos en cola, es que GitHub
   no tenía equipos libres: ábrelo en *Actions* y pulsa **Re-run failed jobs**. Si se repite, cambia ese equipo (`os`)
   en [`desktop.yml`](../.github/workflows/desktop.yml).
   No subas nada más a `main` hasta que acabe: si entretanto cambia algún flujo de trabajo (`.github/workflows/`), GitHub no deja
   crear la publicación («Resource not accessible by integration»). Si pasa, repetir el trabajo no sirve: lánzala de nuevo desde
   el último cambio, con *Actions → Publicar versión → Run workflow*.

## Qué recibe cada persona

| Dónde usa WHIDER | Cómo le llega |
| --- | --- |
| Navegador | Al recargar (el Service Worker trae los archivos nuevos). Ve el aviso de novedades en Hoy |
| Windows (instalador) y Linux (AppImage) | Se descarga sola en segundo plano, comprobando su SHA-512, y se instala al cerrar la app (o con «Reiniciar ahora») |
| macOS y Linux (.deb) | Aviso del sistema y en la app con el enlace al instalador de su sistema (en el Mac, sin la firma de pago de Apple, no puede instalarse sola) |
| Android desde GitHub | Una vez al día mira si hay una estable nueva y ofrece descargar el APK |
| Android desde Google Play | La tienda la actualiza (subes el AAB de la ejecución, ver [PUBLICAR-EN-GOOGLE-PLAY.md](PUBLICAR-EN-GOOGLE-PLAY.md)) |

Las versiones 1.0 de escritorio no traen el actualizador: quien las tenga instala la 1.1 a mano una vez; desde ahí,
se actualiza sola.

## Si una versión sale mal

- **No se borra**: publica cuanto antes una corrección (`1.2.1`). Las actualizaciones automáticas nunca bajan de
  versión, así que la forma de arreglarlo es subir.
- Mientras tanto, en GitHub → Releases → la versión → *Edit*, marca **Set as a pre-release**: deja de ser *Latest*,
  las apps de escritorio dejan de ofrecerla y la portada vuelve a la anterior estable.
- La web se puede volver atrás al momento desde Vercel (*Deployments → … → Promote to Production* en el despliegue
  anterior).

## Comprobaciones automáticas

- `npm run version:check` (también en la integración continua): todo lleva la misma versión y el CHANGELOG la tiene,
  con las versiones en orden.
- `tests/unit/versiones.test.js`: los códigos de Android siempre suben, el CHANGELOG se lee bien y las notas de la app
  no incluyen lo de desarrolladores.
- `tests/e2e/novedades.js` y `tests/e2e/escritorio-actualizaciones.js`: el aviso de novedades, el aviso de versión
  nueva en Android y una actualización de escritorio de verdad (descarga, SHA-512 y rechazo de un archivo alterado)
  contra un servidor que hace de GitHub.
- [«Probar la actualización del ordenador»](../.github/workflows/actualizacion.yml), cuando la versión ya está publicada:
  instala la anterior en Windows, Mac y Linux y comprueba que pasa a la nueva con los mismos datos
  (`desktop/scripts/probar-actualizacion.js`). No frena la publicación: si falla, publica una corrección. A mano, desde
  otra versión: *Actions → Probar la actualización del ordenador → Run workflow*.
- [«Probar en Mac y iPhone»](../.github/workflows/mac.yml), también con la versión ya publicada: que quien la descarga en
  un Mac pueda abrirla con los pasos de la portada, que funcione en Safari y que en el iPhone se instale con los pasos de
  la guía y se pueda entrar con la cuenta. Apple cambia esos menús de vez en cuando: si falla por eso, se corrigen en la
  portada (`sitio/`), en la guía (`js/ui/install.js`) y en las notas de las versiones (`tools/version.js`).
