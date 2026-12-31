/* Pruebas unitarias · ¿tiene el dominio los registros para mandar los correos de la cuenta? (tools/comprobar-correo.js) */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { revisa } = require('../../tools/comprobar-correo');

const firma = (n) => ({ cname: 'mail-whider-com.dkim' + n + '._domainkey.firebasemail.com', ip: false });
const nada = { cname: '', ip: false };
const TODO = {
  txt: ['firebase=whider', 'v=spf1 include:_spf.firebasemail.com ~all'],
  dmarc: ['v=DMARC1; p=none;'],
  firmas: [firma(1), firma(2)]
};
const mal = (cambios) =>
  revisa(Object.assign({}, TODO, cambios))
    .filter((r) => !r.bien)
    .map((r) => r.dice);

test('con los cinco registros está todo bien, también con otros TXT en el dominio', () => {
  assert.deepEqual(mal({}), []);
  assert.deepEqual(mal({ txt: ['google-site-verification=abc', ...TODO.txt] }), []);
  assert.deepEqual(mal({ dmarc: ['v=DMARC1;p=quarantine'] }), []);
});

test('sin ninguno, dice los cinco que faltan', () => {
  const r = mal({ txt: [], dmarc: [], firmas: [nada, nada] });
  assert.equal(r.length, 5);
  assert.ok(r.every((x) => /falta/.test(x)));
});

test('solo puede haber un «v=spf1», y tiene que llevar el de Firebase', () => {
  const de = 'v=spf1 include:_spf.mx.cloudflare.net ~all';
  assert.match(mal({ txt: ['firebase=whider', de] })[0], /le falta el «include/);
  assert.match(mal({ txt: [...TODO.txt, de] })[0], /hay 2 TXT.*solo puede haber uno/);
  const juntos = 'v=spf1 include:_spf.mx.cloudflare.net include:_spf.firebasemail.com ~all';
  assert.deepEqual(mal({ txt: ['firebase=whider', juntos] }), []);
  // Uno que solo se le parece no vale
  assert.equal(mal({ txt: ['firebase=whider', 'v=spf1 include:firebasemail.com.otro.net ~all'] }).length, 1);
});

test('una firma que pasa por Cloudflare (la nube en naranja) o que lleva a otro sitio', () => {
  assert.match(
    mal({ firmas: [{ cname: '', ip: true }, firma(2)] })[0],
    /firebase1\._domainkey» tiene la nube en naranja/
  );
  assert.match(mal({ firmas: [firma(1), nada] })[0], /falta el CNAME «firebase2\._domainkey»$/);
  const sabido = { cname: '', ip: false, destino: firma(2).cname };
  assert.match(
    mal({ firmas: [firma(1), sabido] })[0],
    /suele llevar a «mail-whider-com\.dkim2\._domainkey\.firebasemail\.com»; vale el de la tabla/
  );
  assert.match(mal({ firmas: [firma(1), { cname: 'otro.example.com', ip: false }] })[0], /que no es de Firebase/);
});

test('una firma puesta como TXT o con otro nombre', () => {
  assert.match(
    mal({ firmas: [{ cname: '', ip: false, txt: true }, firma(2)] })[0],
    /«firebase1\._domainkey» está puesto como TXT/
  );
  assert.match(
    mal({ firmas: [firma(1), { cname: '', ip: false, otro: 'firebase2' }] })[0],
    /con otro nombre: «firebase2»/
  );
  const deWww = (lleva) => [firma(1), { cname: '', ip: false, otro: 'firebase2._domainkey.www', lleva }];
  assert.match(
    mal({ firmas: deWww('mail-www-whider-com.dkim2._domainkey.firebasemail.com') })[0],
    /está puesto para «www»: en su nombre sobra «\.www», y en su destino, «www-»$/
  );
  assert.match(mal({ firmas: deWww(firma(2).cname) })[0], /sobra «\.www»; el destino ya está bien$/);
});

test('una firma con su nombre pero con el destino de otra', () => {
  const con = (cname) => mal({ firmas: [{ cname, ip: false, destino: firma(1).cname }, firma(2)] });
  assert.deepEqual(con('Mail-Whider-com.dkim1._domainkey.firebasemail.com.'), []);
  assert.match(
    con('mail-www-whider-com.dkim1._domainkey.firebasemail.com')[0],
    /tendría que llevar a «mail-whider-com\.dkim1/
  );
  assert.match(con(firma(2).cname)[0], /tendría que llevar a «mail-whider-com\.dkim1/);
});

test('dos «_dmarc» no valen', () => {
  assert.match(mal({ dmarc: ['v=DMARC1; p=none;', 'v=DMARC1; p=reject;'] })[0], /hay 2 TXT «_dmarc»/);
});
