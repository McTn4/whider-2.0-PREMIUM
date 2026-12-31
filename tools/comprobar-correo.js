/**
 * ¿Tiene el dominio lo que hace falta para que los correos de la cuenta salgan de él, y no de una dirección de Firebase que
 * acaba en spam?
 *
 *   node tools/comprobar-correo.js [whider.com]
 *
 * Mira los registros que pide Firebase y se ponen en Cloudflare (docs/CORREOS-DE-LA-CUENTA.md, paso 1). Se los pregunta a los
 * servidores del propio dominio, que contestan lo que hay ahora mismo. No cambia nada. En GitHub: Actions → «Comprobar el correo».
 */
'use strict';
const dns = require('dns').promises;

const FIREBASE = /(^|\.)firebasemail\.com\.?$/i;
/** Los dos con la firma de los correos */
const FIRMAS = ['firebase1._domainkey', 'firebase2._domainkey'];
/** El mismo nombre, da igual con mayúsculas o con el punto del final */
const igual = (a, b) => a.replace(/\.$/, '').toLowerCase() === b.replace(/\.$/, '').toLowerCase();

/**
 * Qué está bien y qué falta.
 * @param {{ txt: string[], dmarc: string[], firmas: { cname: string, ip: boolean, txt?: boolean, otro?: string, lleva?: string, destino?: string }[] }} hay
 *   los TXT del dominio, los de «_dmarc» y, de cada firma, a dónde lleva, si en su lugar contesta con una IP (en Cloudflare, con la
 *   nube en naranja), si está como TXT, con qué otro nombre está (y a dónde lleva ese) y a dónde tendría que llevar
 * @returns {{ bien: boolean, dice: string }[]}
 */
function revisa(hay) {
  const spf = hay.txt.filter((t) => /^v=spf1(\s|$)/i.test(t));
  const dmarc = hay.dmarc.filter((t) => /^v=DMARC1\s*(;|$)/i.test(t));
  const si = (dice) => ({ bien: true, dice });
  const no = (dice) => ({ bien: false, dice });
  return [
    hay.txt.some((t) => /^firebase=\S+$/i.test(t))
      ? si('TXT «firebase=…», que demuestra que el dominio es tuyo')
      : no('falta el TXT «firebase=…» en «@»'),
    !spf.length
      ? no('falta el TXT que empieza por «v=spf1» en «@»')
      : spf.length > 1
        ? no(
            'hay ' + spf.length + ' TXT que empiezan por «v=spf1» y solo puede haber uno: junta en uno sus «include:…»'
          )
        : spf[0].split(/\s+/).some((x) => /^\+?include:/i.test(x) && FIREBASE.test(x.split(':')[1]))
          ? si('TXT «v=spf1» con los servidores de Firebase')
          : no('al TXT «v=spf1» que hay le falta el «include:…» de Firebase'),
    ...FIRMAS.map((nombre, i) => {
      const f = hay.firmas[i];
      if (FIREBASE.test(f.cname))
        return !f.destino || igual(f.cname, f.destino)
          ? si('CNAME «' + nombre + '»')
          : no(
              'el CNAME «' +
                nombre +
                '» lleva a «' +
                f.cname +
                '» y tendría que llevar a «' +
                f.destino +
                '» (compáralo con la tabla de Firebase)'
            );
      if (f.cname) return no('el CNAME «' + nombre + '» lleva a «' + f.cname + '», que no es de Firebase');
      if (f.ip) return no('el CNAME «' + nombre + '» tiene la nube en naranja: ponla en gris («Solo DNS»)');
      if (f.txt) return no('«' + nombre + '» está puesto como TXT y tiene que ser CNAME');
      if (/\.www$/.test(f.otro || ''))
        return no(
          'el CNAME «' +
            nombre +
            '» está puesto para «www»: en su nombre sobra «.www»' +
            (/^mail-www-/i.test(f.lleva || '')
              ? ', y en su destino, «www-»'
              : f.lleva
                ? '; el destino ya está bien'
                : '')
        );
      if (f.otro) return no('el CNAME «' + nombre + '» está puesto con otro nombre: «' + f.otro + '»');
      return no(
        'falta el CNAME «' +
          nombre +
          '»' +
          (f.destino ? ' (suele llevar a «' + f.destino + '»; vale el de la tabla de Firebase)' : '')
      );
    }),
    dmarc.length === 1
      ? si('TXT «_dmarc»')
      : no(dmarc.length ? 'hay ' + dmarc.length + ' TXT «_dmarc» y solo puede haber uno' : 'falta el TXT «_dmarc»')
  ];
}

/** Los registros de ese tipo. Que no haya ninguno es una respuesta; que no conteste nadie, un error */
async function pregunta(a, nombre, tipo) {
  try {
    const r = await a.resolve(nombre, tipo);
    return tipo === 'TXT' ? r.map((trozos) => trozos.join('').trim()) : r;
  } catch (e) {
    if (e.code === 'ENODATA' || e.code === 'ENOTFOUND') return [];
    throw e;
  }
}

async function comprueba(dominio) {
  const servidores = await pregunta(dns, dominio, 'NS');
  if (!servidores.length) throw new Error('no se encuentra el dominio ' + dominio);
  const suyos = new dns.Resolver();
  suyos.setServers((await Promise.all(servidores.map((s) => dns.resolve4(s)))).flat());
  /** Los nombres con los que se puede haber puesto sin querer: el de «www», a medias, con otra puntuación o el dominio dos veces */
  const parecidos = (f) => {
    const n = f.split('.')[0];
    return [
      f + '.www',
      n,
      n + '.domainkey',
      n + '_domainkey',
      n + '._domain',
      n + '-_domainkey',
      f + '.' + dominio,
      'mail.' + f,
      '_domainkey.' + n
    ];
  };
  const [txt, dmarc, mx, www, ...firmas] = await Promise.all([
    pregunta(suyos, dominio, 'TXT'),
    pregunta(suyos, '_dmarc.' + dominio, 'TXT'),
    pregunta(suyos, dominio, 'MX'),
    pregunta(suyos, 'www.' + dominio, 'CNAME'),
    ...FIRMAS.map(async (f, n) => {
      const cname = (await pregunta(suyos, f + '.' + dominio, 'CNAME'))[0] || '';
      // Los servidores de Firebase contestan igual para cualquier dominio: solo se puede comparar con el que da su tabla
      const destino = 'mail-' + dominio.replace(/\./g, '-') + '.dkim' + (n + 1) + '._domainkey.firebasemail.com';
      if (cname) return { cname, ip: false, destino };
      const [ip, comoTxt, ...otros] = await Promise.all([
        pregunta(suyos, f + '.' + dominio, 'A'),
        pregunta(suyos, f + '.' + dominio, 'TXT'),
        ...parecidos(f).map((n) => pregunta(suyos, n + '.' + dominio, 'CNAME'))
      ]);
      return {
        cname,
        ip: ip.length > 0,
        txt: comoTxt.length > 0,
        otro: parecidos(f).find((_, i) => otros[i].length),
        lleva: (otros.find((x) => x.length) || [])[0],
        destino
      };
    })
  ]);
  const r = revisa({ txt, dmarc, firmas });
  // Google guarda un rato lo que le contestaron antes de un cambio, y Firebase puede verificar con eso
  const google = new dns.Resolver();
  google.setServers(['8.8.8.8', '8.8.4.4']);
  const ve = await Promise.all(
    FIRMAS.map(async (f, i) => {
      const [cname, clave, deOtro] = await Promise.all([
        pregunta(google, f + '.' + dominio, 'CNAME').then(
          (x) => x[0] || 'nada',
          (e) => e.code
        ),
        pregunta(google, f + '.' + dominio, 'TXT').then(
          (x) => x[0] || 'sin clave',
          (e) => e.code
        ),
        pregunta(google, 'mail-example-org.dkim' + (i + 1) + '._domainkey.firebasemail.com', 'TXT').then(
          (x) => x[0] || 'sin clave',
          (e) => e.code
        )
      ]);
      return (
        f +
        ' → ' +
        cname +
        (cname === (firmas[i].cname || 'nada') ? '' : ' (aún no ve el cambio)') +
        '; clave ' +
        clave.replace(/^.*p=/, '').slice(-24) +
        (clave === deOtro ? ' (la misma que la de un dominio cualquiera)' : '')
      );
    })
  );
  const faltan = r.filter((x) => !x.bien).length;
  const lineas = r.map((x) => (x.bien ? '✓ ' : '✗ ') + x.dice);
  const titulo =
    'Correo desde ' +
    dominio +
    ': ' +
    (faltan ? 'por arreglar, ' + faltan + ' de ' + r.length : 'los registros están bien');
  // Lo que haya de otros servicios de correo, por si hay que juntarlo
  const otros = [
    'En «@»: ' + (txt.join(' | ') || 'ningún TXT'),
    ...firmas.map((f, i) => (f.otro || FIRMAS[i]) + ' → ' + (f.cname || f.lleva || 'no está')),
    'Correo que recibe: ' + (mx.map((m) => m.exchange).join(', ') || 'no recibe'),
    '«www» lleva a: ' + (www.join(', ') || 'no es un CNAME'),
    'Servidores: ' + servidores.join(', '),
    ...ve.map((x) => 'Google ve ' + x)
  ];
  console.log([titulo, ...lineas, '', ...otros].join('\n'));
  if (process.env.GITHUB_ACTIONS)
    console.log(
      '::' +
        (faltan ? 'warning' : 'notice') +
        ' title=' +
        titulo.replace(/:/g, '%3A').replace(/,/g, '%2C') +
        '::' +
        [...lineas, ...otros].join('%0A')
    );
  return !faltan;
}

module.exports = { revisa };
if (require.main === module)
  comprueba((process.argv[2] || 'whider.com').trim().toLowerCase()).then(
    (bien) => process.exit(bien ? 0 : 1),
    (e) => {
      console.error(e);
      if (process.env.GITHUB_ACTIONS)
        console.log('::error title=Comprobar el correo::' + String(e && e.message).split('\n')[0]);
      process.exit(1);
    }
  );
