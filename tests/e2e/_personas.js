// La sección Personas, para las pruebas que pasan por ella: en la 1.0, los contactos, los equipos y los chats van por separado
// (js/screens/friends.js y chats.js); con lo nuevo (WHIDER_NEXT=1), en una sola lista (js/screens/people.js). Lo mismo, en las dos.
const { NEXT } = require('./_util');

const SOLICITUD = NEXT ? '.gn-req' : '.pp-req';

module.exports = {
  /** La pantalla que se abre al ir a Personas */
  PANTALLA: NEXT ? 'chats' : 'friends',
  /** El campo del código de otra persona (con lo nuevo, a la vista en el ordenador y en el móvil sin nadie; si no, en «Añadir») */
  CODIGO: NEXT ? '#screen-chats .code-row input' : '.pp-add input',
  /** Una solicitud que ha llegado: sus botones son .btn.primary, .btn.soft (rechazar) y .nav-icon (más opciones) */
  SOLICITUD,
  /** Lo que se ve cuando la sección funciona y no hay nadie todavía */
  SIN_NADIE: NEXT ? /Comparte tu código/ : /Tu código/,

  /** `parte` (1.0): contacts o teams */
  ir: (p, parte) =>
    p.evaluate((x) => {
      if (x) Whider.State.ui.peopleTab = x;
      Whider.Router.go('friends');
      Whider.Router.refresh();
    }, parte),
  async acepta(p) {
    await p.click(SOLICITUD + ' .btn.primary');
    if (!NEXT) await p.click('text=Aceptar como amigo');
  },
  /** El menú de un contacto (en el móvil, con lo nuevo, al mantener pulsada su fila) */
  async opciones(p) {
    if (!NEXT) return p.click('.pp-card .nav-icon');
    const boton = p.locator('.gn-item:not(.team) .gn-more');
    if (await boton.count()) return boton.first().click();
    await p.locator('.gn-item:not(.team) .ct-row').first().dispatchEvent('contextmenu');
  },
  /** La ventana de un equipo, desde Personas */
  async equipo(p, nombre) {
    if (NEXT) return p.click(`.gn-item.team:has-text("${nombre}") .gn-see`);
    if (await p.$('.pp-tabs button:has-text("Equipos")')) await p.click('.pp-tabs button:has-text("Equipos")');
    await p.click(`.pp-team:has-text("${nombre}")`);
  },
  /** …y su chat */
  async chatDeEquipo(p, nombre) {
    if (NEXT) return p.click(`.gn-item.team:has-text("${nombre}") .ct-row`);
    await p.click(`.pp-team:has-text("${nombre}")`);
    await p.click('.pp-team-acts .btn:has-text("Chat del equipo")');
  },
  /** En el móvil, con alguien ya en la lista, «Crear un equipo» está en «Añadir» */
  async nuevoEquipo(p) {
    if (!NEXT) return p.click('text=Nuevo equipo');
    const crear = p.locator('#screen-chats button:visible, .gn-sheet button:visible', { hasText: 'Crear un equipo' });
    if (!(await crear.count())) {
      await p.locator('.gn-add:visible').first().click();
      await crear.first().waitFor();
    }
    await crear.first().click();
  }
};
