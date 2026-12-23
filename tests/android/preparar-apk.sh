#!/usr/bin/env bash
# Compila los tres APK que usa tests/android/probar-app.js y los deja en apk/:
#   anterior.apk  la última versión publicada, sin cuentas (para probar a actualizar con datos)
#   nueva.apk     la de ahora, sin cuentas (para poder usarla entera sin iniciar sesión)
#   real.apk      la de ahora, tal como se descarga
set -euo pipefail
cd "$(dirname "$0")/../.."
raiz="$PWD"
mkdir -p apk

compila() { # carpeta del código · nombre · ¿con cuentas?
  cd "$1"
  python3 package_apk.py --sync
  if [ "$3" = sin ]; then
    echo 'window.WHIDER_CONFIG = { firebase: null };' > android/app/src/main/assets/www/js/config.js
  fi
  cd android
  chmod +x gradlew
  ./gradlew --quiet assembleDebug
  cp app/build/outputs/apk/debug/app-debug.apk "$raiz/apk/$2.apk"
  cd "$raiz"
}

version="v$(node -p "require('./package.json').version")"
ultima="$(git tag --list 'v*' --sort=-v:refname | grep -vx "$version" | head -1)"
echo "Versión anterior: $ultima"
rm -rf "${RUNNER_TEMP:-/tmp}/whider-anterior"
git worktree add --force "${RUNNER_TEMP:-/tmp}/whider-anterior" "$ultima"
compila "${RUNNER_TEMP:-/tmp}/whider-anterior" anterior sin
compila "$raiz" nueva sin
compila "$raiz" real con
ls -l apk
