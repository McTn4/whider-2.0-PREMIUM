# Lo nuevo de WHIDER 1.0: cómo verlo antes de que esté para todo el mundo

Todo lo nuevo es de la 1.0 y está **en la misma app, apagado**: quien la usa la ve como siempre hasta el día que se encienda.
Qué se está haciendo, por qué y por dónde va: [PLAN-1.0.md](PLAN-1.0.md).

## Verlo ahora

| Para | Qué hacer |
| --- | --- |
| Ver lo nuevo | Abre [whider.com/app?nuevo](https://whider.com/app?nuevo). Queda puesto en ese navegador (en los demás, no), con tus tareas y tu cuenta de siempre |
| Volver a como estaba | Ajustes → Ayuda → **Volver a WHIDER como estaba**, o abre [whider.com/app?nuevo=0](https://whider.com/app?nuevo=0) |

Las apps instaladas (Windows, Mac, Linux y Android) llevan su propia copia de WHIDER: lo nuevo les llega con la versión en la
que salga.

Quien desarrolla: `WHIDER_CONFIG.next = true` lo enseña y `false` lo quita, en cualquier versión. Lo decide `W.Next.on()`, en
[`js/core/next.js`](../js/core/next.js).

## Lo que ya estaba hecho antes del plan

| | Qué es | Mientras está apagado | Dónde está |
| --- | --- | --- | --- |
| **La hora** | Un selector de WHIDER: las 24 horas (o a. m. y p. m.), los minutos de cinco en cinco y dos campos para escribir la hora exacta | El del navegador o el del móvil, distinto en cada sitio | [`js/ui/timepicker.js`](../js/ui/timepicker.js) |
| **Haciendo** | ▶ en cada tarea: se pone la primera, dice «Haciendo» y cuenta el tiempo. Arriba, una píldora con el contador en todas las secciones. Solo una a la vez; al pausarla o completarla se guarda cuánto le has dedicado | «En curso», sin contador | [`js/ui/doing.js`](../js/ui/doing.js) |
| **El recuento del día** | En Inicio, cuántas llevas y cuántas te quedan, de qué importancia, lo vencido y la semana | En el ordenador, el calendario del mes | [`js/ui/daycount.js`](../js/ui/daycount.js) |
| **Personas** | Una sola lista con contactos, equipos y mensajes, con buscador, filtros y lo que se puede hacer con cada uno en su menú. «Añadir» junta tu código, tu QR y el código de otra persona | Dos pantallas: contactos y equipos por un lado, chats por otro | [`js/screens/people.js`](../js/screens/people.js) |
| **Ajustes → Claude** | Conectar Claude desde la app | No aparece | [CONECTAR-CON-CLAUDE.md](CONECTAR-CON-CLAUDE.md) |

### Cómo se guarda

- **El tiempo de una tarea** va en `focusMin` (minutos, con decimales) y `startedAt` (cuándo se empezó; `null`, parada), dos
  campos que ya existían: un dispositivo con la versión de antes y otro con la nueva se entienden, y la de antes enseña la que se
  está haciendo como «En curso». El contador no guarda nada mientras corre: se calcula con `startedAt`, así que sigue bien al cerrar la app.
- Pasadas **12 horas** deja de contar (se quedó puesta) y vuelve a ser una tarea «En curso».
- En las tareas que se repiten, el tiempo es el de ese día: al día siguiente empieza de cero.
- El recuento, los filtros de Personas y el selector de hora no guardan nada nuevo. `homeSections.day` recuerda si se ha quitado
  el recuento en Ajustes → Inicio.

## El día que salga

1. `node tools/version.js 2.3.20` y los pasos de [PUBLICAR-UNA-VERSION.md](PUBLICAR-UNA-VERSION.md). El número público sigue
   siendo 1.0, y con esa versión se enciende todo, sin tocar nada más.
2. Los textos que vuelven a nombrar a Claude (la privacidad, en los dos idiomas, y la página de permiso): están en
   [CONECTAR-CON-CLAUDE.md](CONECTAR-CON-CLAUDE.md#cuándo-aparece-ajustes--claude) y `npm run check` no pasa hasta que estén.
3. Rehacer las imágenes de la portada, del README, de las redes y de Google Play: todas enseñan el aspecto de antes.
4. Repasar la guía y las preguntas de Ajustes → Ayuda, y la ayuda de la web: las que hablen de «En curso», de los chats o del
   calendario de Inicio.
5. Pasar las pruebas con `WHIDER_NEXT=1` como las de siempre (con esa versión ya no hará falta la variable) y las de los
   Android y los aparatos de Apple (`tests/android/`, `tests/mac/`), que entran en Personas por la pantalla de antes.

Después de publicarla, lo que queda sin uso se puede quitar: la pantalla de `js/screens/friends.js` (su ventana de
equipo y la de activar Personas se siguen usando), la lista de `js/screens/chats.js`, `miniCal` en `js/screens/home.js`, los
campos de hora del navegador (`editor.js`, `quickadd.js`, `select.js`, `settings.js`) y el propio interruptor.

## Las pruebas

- `hora`, `haciendo`, `recuento` y `personas-una-lista` (grupo `app`) prueban cada cosa, y que con lo nuevo apagado todo siga igual.
- `WHIDER_NEXT=1 node tests/run.mjs app nube web escritorio` pasa **todas** las de siempre con lo nuevo encendido. Las que miran algo que
  cambia saben hacerlo de las dos maneras (`NEXT` y `escribeHora` en `tests/e2e/_util.js`; `tests/e2e/_personas.js`).
- `tests/unit/next.test.js` (el interruptor) y `tests/unit/haciendo.test.js` (el tiempo, también al fundir dos dispositivos).
