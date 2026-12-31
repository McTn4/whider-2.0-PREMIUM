/**
 * WHIDER · Configuración de cuentas (Firebase)
 *
 * Para activar las cuentas (Google, Microsoft y Apple), crea un proyecto gratuito en
 * https://console.firebase.google.com y copia aquí su configuración web.
 * Los pasos completos están en docs/CONFIGURAR-CUENTAS.md.
 *
 * Mientras `firebase` sea null, la app funciona sin cuentas (datos solo en el dispositivo).
 */
window.WHIDER_CONFIG = window.WHIDER_CONFIG || {
  // Proyecto de Firebase "whider" (Configuración del proyecto → Tus apps → Web)
  firebase: {
    apiKey: 'AIzaSyCiCgQxnu_X8uLj9ffJxy2jSUylPzs-BOU',
    authDomain: 'whider.firebaseapp.com',
    projectId: 'whider',
    storageBucket: 'whider.firebasestorage.app',
    messagingSenderId: '173378261361',
    appId: '1:173378261361:web:0319ba555a829e236aa6d0'
  },

  // ID de cliente OAuth de tipo "Aplicación web" (Authentication → Método de acceso → Google → Configuración del SDK web).
  // Necesario para "Continuar con Google" dentro del APK de Android.
  googleWebClientId: '173378261361-4je18n2pg7h9g39ei2prjmnasobc8m6v.apps.googleusercontent.com',

  // Pedir que entres con tu cuenta al abrir la app. Desde la 2.1, WHIDER solo se usa con una cuenta de Google,
  // Microsoft o Apple: ya no hay «Continuar sin cuenta» ni se crean cuentas nuevas con correo y contraseña (las que ya
  // había pueden seguir entrando).
  requireAccount: true,

  // La web donde está publicada la app. Con ella se hacen los enlaces de invitación (contactos y equipos): https://…/i/?… abre
  // la invitación en la app (Android, ordenador) o en la web. Si la publicas en otro dominio, cámbialo aquí y sigue
  // docs/DOMINIO.md. `old`: las direcciones de antes, que siguen respondiendo (enlaces ya enviados y apps sin actualizar) y
  // desde las que se avisa de la nueva.
  links: { base: 'https://whider.com', old: ['https://whider-red.vercel.app'] },

  // Entrar con Google, Microsoft o Apple en la misma pestaña (web en el móvil) o en una pestaña dentro de la app de
  // Android, sin ventanas aparte. Usa la web (links.base) como dominio de acceso: vercel.json lleva /__/auth/ a Firebase.
  // Antes de activarlo, añade https://whider.com/__/auth/handler como dirección de redirección en Google
  // Cloud, Azure (Microsoft) y Apple: pasos en docs/CONFIGURAR-CUENTAS.md → «Entrar en la misma pestaña».
  ownAuthDomain: false,

  // Adjuntos del Cuaderno en Firebase Storage en lugar de en Firestore (en trozos). Más barato y rápido con archivos
  // grandes, pero Storage exige el plan Blaze (de pago por uso), desplegar storage.rules y la configuración CORS del
  // bucket: pasos en docs/CONFIGURAR-CUENTAS.md. Lo que ya esté en Firestore se sigue leyendo igual.
  storage: false,

  // Escuchas en tiempo real: lo que cambia en otro dispositivo (o lo que escribe tu equipo) llega al momento y la app
  // no consulta la nube cada pocos segundos. Con false, consulta la nube cada cierto tiempo, como hasta la 1.1 (por si
  // una red bloqueara las conexiones que se quedan abiertas).
  live: true,

  // Solo para pruebas locales con Firebase Emulator Suite
  emulator: null
};
