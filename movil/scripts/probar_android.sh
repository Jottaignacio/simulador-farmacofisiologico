#!/usr/bin/env bash
# Instala la app Android en un emulador ya encendido, la abre y comprueba que la página arrancó con el motor sellado:
# movil.js deja en el registro del sistema la línea «CHARLIE-MOVIL listo · huella … · <estado del sello>».
# Uso: bash movil/scripts/probar_android.sh app.apk captura huella_esperada
set -uo pipefail
APK=$1; SALIDA=${2:-captura}; HUELLA=${3:-}
PKG=cl.farias.simuladorfarmacofisiologico
adb wait-for-device
adb install -r "$APK" || { echo 'No se pudo instalar el APK.'; exit 1; }
adb logcat -c
adb shell am start -W -n "$PKG/.MainActivity"
linea=''
for _ in $(seq 1 90); do
  linea=$(adb logcat -d | grep -m1 'CHARLIE-MOVIL' || true)
  [ -n "$linea" ] && break
  sleep 2
done
sleep 3
adb exec-out screencap -p > "$SALIDA.png"
if [ -z "$linea" ]; then
  echo 'La página no avisó que arrancó. Últimas líneas del registro:'
  adb logcat -d | grep -i -E 'capacitor|chromium|console' | tail -80
  exit 1
fi
echo "$linea"
echo "$linea" | grep -q 'huella del motor verificada' || { echo 'El sello del motor no se verificó dentro de la app.'; exit 1; }
if [ -n "$HUELLA" ]; then echo "$linea" | grep -q "huella $HUELLA" || { echo "La app no trae la compilación $HUELLA."; exit 1; }; fi
adb shell pidof "$PKG" > /dev/null || { echo 'La app se cerró.'; exit 1; }
echo 'App Android abierta, con el motor sellado.'
