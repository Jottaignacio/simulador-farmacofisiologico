#!/usr/bin/env bash
# Instala la app en el simulador de iOS (un iPhone o un iPad), la abre y comprueba que la página arrancó con el motor
# sellado, igual que probar_android.sh. Uso: bash movil/scripts/probar_ios.sh App.app iphone|ipad captura huella
set -uo pipefail
APP=$1; TIPO=$2; SALIDA=${3:-captura}; HUELLA=${4:-}
PKG=cl.farias.simuladorfarmacofisiologico
UDID=$(xcrun simctl list devices available -j | python3 -c "
import json,sys
d=json.load(sys.stdin)['devices']; tipo=sys.argv[1]
c=[(r,x) for r,xs in d.items() if 'iOS' in r for x in xs if x['name'].lower().startswith(tipo)]
c.sort(key=lambda t:t[0]); print(c[-1][1]['udid'] if c else '')" "$TIPO")
[ -n "$UDID" ] || { echo "No hay simulador de $TIPO disponible."; xcrun simctl list devices available; exit 1; }
echo "Simulador: $(xcrun simctl list devices | grep "$UDID")"
# Apaga cualquier otro simulador (el del teléfono, si ya se probó) para que este arranque con toda la máquina, y apaga
# este al terminar, porque dos simuladores a la vez dejan sin aire al equipo de GitHub.
xcrun simctl shutdown all 2>/dev/null || true
trap 'xcrun simctl shutdown "$UDID" 2>/dev/null || true' EXIT
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl install "$UDID" "$APP" || { echo 'No se pudo instalar la app.'; exit 1; }
registro=$(mktemp)
# La primera vez que arranca, un simulador recién creado tarda varios minutos más en poder abrir apps. Si a los 3 minutos
# la página todavía no avisó, se cierra la app y se abre otra vez, una sola vez, con 4 minutos más de espera.
linea=''
for intento in 1 2; do
  xcrun simctl launch --terminate-running-process --console-pty "$UDID" "$PKG" >> "$registro" 2>&1 &
  lanzador=$!
  vueltas=$([ "$intento" = 1 ] && echo 90 || echo 120)
  for _ in $(seq 1 "$vueltas"); do
    linea=$(grep -m1 'CHARLIE-MOVIL' "$registro" || true)
    [ -n "$linea" ] && break
    sleep 2
  done
  [ -n "$linea" ] && break
  echo "Intento $intento: la página aún no avisa que arrancó."
  kill "$lanzador" 2>/dev/null || true
done
sleep 3
xcrun simctl io "$UDID" screenshot "$SALIDA.png"
kill "$lanzador" 2>/dev/null || true
if [ -z "$linea" ]; then echo 'La página no avisó que arrancó. Registro:'; tail -80 "$registro"; exit 1; fi
echo "$linea"
echo "$linea" | grep -q 'huella del motor verificada' || { echo 'El sello del motor no se verificó dentro de la app.'; exit 1; }
if [ -n "$HUELLA" ]; then echo "$linea" | grep -q "huella $HUELLA" || { echo "La app no trae la compilación $HUELLA."; exit 1; }; fi
echo "App de iOS ($TIPO) abierta, con el motor sellado."
