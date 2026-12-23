#!/usr/bin/env bash
# Compila las apps que usa tests/android/probar-app.js y las deja en apk/:
#   anterior.apk  la última versión publicada en la web, sin cuentas (para actualizarla con datos dentro)
#   web.apk       la de ahora que la actualiza, sin cuentas
#   nueva/        la de ahora como llega de Google Play: su paquete, en los trozos que la tienda instala en este teléfono
#                 (telefono.json). Sin cuentas, para poder usarla entera sin iniciar sesión
#   real.apk      la de ahora, tal como se descarga de la web
set -euo pipefail
cd "$(dirname "$0")/../.."
raiz="$PWD"
mkdir -p apk

web() { # ¿con cuentas? — copia la web al proyecto de Android de la carpeta actual y entra en él
  python3 package_apk.py --sync
  if [ "$1" = sin ]; then
    echo 'window.WHIDER_CONFIG = { firebase: null };' > android/app/src/main/assets/www/js/config.js
  fi
  cd android
  chmod +x gradlew
}

apk() { # carpeta del código · nombre · ¿con cuentas?
  cd "$1"
  web "$3"
  ./gradlew --quiet assembleDebug
  cp app/build/outputs/apk/debug/app-debug.apk "$raiz/apk/$2.apk"
  cd "$raiz"
}

tienda() { # nombre
  web sin
  ./gradlew --quiet bundleRelease
  local piezas aapt2
  piezas="$(./gradlew --quiet --init-script "$raiz/tests/android/bundletool.gradle" bundletool | tail -1)"
  aapt2="$(ls -d "$ANDROID_HOME"/build-tools/*/aapt2 | sort -V | tail -1)"
  bundletool() { java -cp "$piezas" com.android.tools.build.bundletool.BundleToolMain "$@"; }
  bundletool build-apks --overwrite --aapt2="$aapt2" --bundle=app/build/outputs/bundle/release/app-release.aab \
    --output=app/build/tienda.apks --ks=app/whider-debug.keystore --ks-pass=pass:android \
    --ks-key-alias=androiddebugkey --key-pass=pass:android
  mkdir -p "$raiz/apk/$1"
  bundletool extract-apks --apks=app/build/tienda.apks --output-dir="$raiz/apk/$1" \
    --device-spec="$raiz/tests/android/telefono.json"
  cd "$raiz"
}

version="v$(node -p "require('./package.json').version")"
ultima="$(git tag --list 'v*' --sort=-v:refname | grep -vx "$version" | head -1)"
echo "Versión anterior: $ultima"
rm -rf "${RUNNER_TEMP:-/tmp}/whider-anterior"
git worktree add --force "${RUNNER_TEMP:-/tmp}/whider-anterior" "$ultima"
apk "${RUNNER_TEMP:-/tmp}/whider-anterior" anterior sin
apk "$raiz" web sin
tienda nueva
apk "$raiz" real con
# Temporal, para la auditoría: el mismo paquete repartido por idiomas, como se compilaba antes
sed -i '/^    bundle {/,/^    }/d' android/app/build.gradle
tienda antes
git checkout android/app/build.gradle
ls -lR apk
