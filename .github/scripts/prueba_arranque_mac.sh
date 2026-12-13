#!/bin/bash
# Instala la app desde el .dmg en /Applications (como lo haría una persona) y la abre de varias maneras.
# Informa si sigue viva a los 20 s y guarda la salida y los informes de fallo en arranque/.
set -u
DMG="$1"; OUT="$PWD/arranque"; mkdir -p "$OUT"
sw_vers | tee "$OUT/sistema.txt"; uname -m | tee -a "$OUT/sistema.txt"
MNT=$(hdiutil attach -nobrowse -readonly "$DMG" | awk -F'\t' '/\/Volumes\//{print $NF}' | tail -1)
SRC=$(ls -d "$MNT"/*.app | head -1); NAME=$(basename "$SRC")
rm -rf "/Applications/$NAME"; ditto "$SRC" "/Applications/$NAME"; hdiutil detach -quiet "$MNT"
APP="/Applications/$NAME"; EXE="$APP/Contents/MacOS/$(defaults read "$APP/Contents/Info" CFBundleExecutable)"
echo "app: $APP"; ls "$APP/Contents/Frameworks" | tee "$OUT/frameworks.txt"
codesign -dvv "$APP" 2>&1 | tee "$OUT/firma_original.txt"
codesign --verify --deep --strict "$APP" 2>&1 | tee -a "$OUT/firma_original.txt"
RES=0
prueba() { # nombre, args...
  local n="$1"; shift; local antes; antes=$(ls ~/Library/Logs/DiagnosticReports 2>/dev/null | sort)
  "$EXE" --enable-logging=stderr "$@" > "$OUT/$n.log" 2>&1 & local pid=$!
  sleep 20
  if kill -0 $pid 2>/dev/null; then echo "VIVE   $n"; pgrep -fl "$NAME" | sed 's/^/    /' | head -8; kill $pid; sleep 2; pkill -f "$APP" 2>/dev/null
  else wait $pid; echo "MUERE  $n (código $?)"; RES=1; tail -15 "$OUT/$n.log" | sed 's/^/    /'; fi
  sleep 3
  for r in $(comm -13 <(echo "$antes") <(ls ~/Library/Logs/DiagnosticReports 2>/dev/null | sort)); do
    cp ~/Library/Logs/DiagnosticReports/"$r" "$OUT/$n-$r"; echo "    informe de fallo: $r"; done
}
prueba sin_firma
prueba sin_firma_sin_gpu --disable-gpu
codesign --force --deep --sign - "$APP" && codesign --verify --deep --strict "$APP" && echo "firma ad-hoc aplicada"
prueba adhoc
prueba adhoc_sin_gpu --disable-gpu
prueba adhoc_sin_sandbox_gpu --disable-gpu-sandbox
# abrir como desde el Finder (padre: launchd)
open "$APP"; sleep 20
if pgrep -f "$EXE" >/dev/null; then echo "VIVE   open (Finder)"; pkill -f "$APP"; else echo "MUERE  open (Finder)"; RES=1; fi
exit $RES
