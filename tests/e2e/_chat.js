// Una conversación sin nube, para mirar cómo se ve y cómo se toca: la pantalla es la de la app y los mensajes los pone la prueba.
// Se usa dentro de la página: p.evaluate(chatSinNube, [{ by: 'otra', text: 'Hola' }, { by: 'yo', text: 'Voy' }])
const chatSinNube = (mensajes) => {
  const c = { id: 'x1', type: 'dm', members: ['yo', 'otra'], memberIds: ['yo', 'otra'], lastAt: Date.now(), last: { by: 'otra', text: 'Hola', name: 'Contacto' } };
  const ms = mensajes.map((m, i) => Object.assign({ id: 'm' + i, name: 'Contacto', kind: 'text', at: Date.now() - (mensajes.length - i) * 60000 }, m));
  Object.assign(Whider.Chat, {
    list: () => [c], get: () => c, me: () => 'yo', other: () => 'otra', title: () => 'Contacto', prefs: () => ({}), unread: () => 0, setOpen() {}, markRead() {}, refreshList() {},
    preview: (m) => m.text, loadMsgs: () => Promise.resolve(), messages: () => ms
  });
  Whider.People.blocker = () => null;
  Whider.State.social.enabled = true;
  Whider.State.ui.chat = 'x1';
  Whider.Router.go('chats');
};
module.exports = { chatSinNube };
