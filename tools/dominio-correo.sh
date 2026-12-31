#!/usr/bin/env bash
# Que los correos de la cuenta salgan de whider.com: verifica el dominio en Firebase, lo aplica y dice cómo queda.
#
# Se usa en Cloud Shell, con la cuenta de Firebase (docs/CORREOS-DE-LA-CUENTA.md, paso 1):
#   bash <(curl -sS https://raw.githubusercontent.com/McTn4/whider-2.0-PREMIUM/main/tools/dominio-correo.sh)
#
# Si ya está aplicado, no toca nada. Si Google aún no ve bien los registros, lo vuelve a intentar cada dos minutos, un cuarto
# de hora como mucho. No cambia nada más, y de la configuración del proyecto solo lee y enseña el dominio de los correos.
set -u

PROYECTO=whider
DOMINIO=${1:-whider.com}
API=https://identitytoolkit.googleapis.com
INTENTOS=8

pide() {
  curl -sS "$@" -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: $PROYECTO" \
    -H 'Content-Type: application/json'
}
# VERIFY (verificar) o APPLY (aplicar)
orden() { pide -X POST "$API/v2beta1/projects/$PROYECTO/domain:verify" -d "{\"domain\":\"$DOMINIO\",\"action\":\"$1\"}"; }
# Solo estos cuatro datos: el resto de la configuración no sale por pantalla
estado() {
  pide "$API/admin/v2/projects/$PROYECTO/config?fields=notification.sendEmail.dnsInfo" |
    grep -oE '"(customDomain|pendingCustomDomain|customDomainState)": *"[^"]*"|"useCustomDomain": *(true|false)|"message": *"[^"]*"'
}
# La respuesta a APPLY no dice si ha quedado puesto: lo dice la configuración
sal_si_esta() {
  local e
  e=$(estado)
  if grep -q '"useCustomDomain": *true' <<<"$e" && grep -q "\"customDomain\": *\"$DOMINIO\"" <<<"$e"; then
    echo
    echo "LISTO: los correos ya salen de $DOMINIO."
    exit 0
  fi
}

echo "Correos de la cuenta desde $DOMINIO"
sal_si_esta
for n in $(seq "$INTENTOS"); do
  R=$(orden VERIFY)
  if grep -q '"error"' <<<"$R"; then break; fi
  if grep -q SUCCEEDED <<<"$R"; then
    echo "Intento $n de $INTENTOS: verificado. Lo aplico."
    R=$(orden APPLY)
    for espera in 5 15 40; do
      sleep "$espera"
      sal_si_esta
    done
    break
  fi
  E=$(grep -oE '[A-Z]+(_[A-Z]+)*"' <<<"$R" | tr -d '"' | paste -sd ' ')
  echo "Intento $n de $INTENTOS: todavía no (${E:-sin respuesta})."
  if [ "$n" -lt "$INTENTOS" ]; then sleep 120; fi
done

echo
echo "TODAVÍA NO. Manda una captura de esta ventana."
echo "$R"
estado
exit 1
