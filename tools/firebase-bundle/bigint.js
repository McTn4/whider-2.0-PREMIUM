// Sustituto de BigInt en el paquete de Firebase (ver package.json, --inject), para las vistas web de Android que no lo tienen
// (anteriores a Chromium 67: la de fábrica de Android 8.1 y 9, si no se ha actualizado). El Firestore completo lo usa nada
// más cargar, y sin él no arrancaba nada: no se podía entrar. Solo hace falta para las consultas «pipeline» y para Temporal,
// que WHIDER no usa; donde existe, es el de siempre.
const propio = self.BigInt || Number;
export { propio as BigInt };
