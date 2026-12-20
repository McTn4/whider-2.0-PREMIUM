// Paquete pequeño, solo para entrar (se genera js/vendor/firebase-auth.js): lo usan las páginas de acceso que no son
// la app, la de Android (entrar/), la de la app de escritorio (desktop/lib/acceso.js) y la de conectar con Claude
// (conectar/). Sin Firestore ni Storage, se descarga y arranca en una fracción de lo que tarda el paquete completo
// (js/vendor/firebase.js).
// signInWithCredential: para las pruebas, que entran en el emulador con una credencial de prueba (tests/e2e/_cuentas.js).
// indexedDBLocalPersistence: conectar/ comparte la sesión de la web (la app la guarda ahí, js/core/auth.js).
export { initializeApp } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver, GoogleAuthProvider,
  OAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signInWithCredential, signOut, connectAuthEmulator
} from 'firebase/auth';
