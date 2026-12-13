#!/bin/bash
# Prueba de apertura de los instaladores: instala lo que acaba de construir electron-builder como lo haría una
# persona, abre la app y comprueba que la página cargó (versión, huella del sello y carpeta de datos).
# Existe porque la 1.0.0-rc.1 de macOS se cerraba al abrirse y ninguna prueba abría el instalador.
# Uso (desde la raíz del repositorio, después de `npm run dist`): bash .github/scripts/probar_instalador.sh
set -u
RAIZ="$PWD"; DIST="$RAIZ/dist/desktop"; OUT="$RAIZ/prueba-instalador"; mkdir -p "$OUT"
VER=$(node -p "require('./desktop/package.json').version"); HUELLA=$(node -p "require('./SELLO.json').huella")
INFORME="$OUT/informe.json"; rm -f "$INFORME"; export SFH_PRUEBA="$INFORME"
fallo() { echo "FALLA  $*"; exit 1; }

espera() { # pid: espera el informe hasta 120 s y exige que el proceso siga vivo
  local pid=$1 i
  for i in $(seq 1 120); do [ -s "$INFORME" ] && break; kill -0 "$pid" 2>/dev/null || { wait "$pid"; fallo "la app se cerró sola al abrirse (código $?)"; }; sleep 1; done
  [ -s "$INFORME" ] || fallo "la página no terminó de cargar en 120 s"
  sleep 5; kill -0 "$pid" 2>/dev/null || fallo "la app se cerró después de cargar"
}

case "$(uname -s)" in
  Darwin)
    DMG=$(ls "$DIST"/*"$VER"*.dmg | head -1); [ -f "$DMG" ] || fallo "no hay .dmg"
    MNT=$(hdiutil attach -nobrowse -readonly "$DMG" | awk -F'\t' '/\/Volumes\//{print $NF}' | tail -1)
    SRC=$(ls -d "$MNT"/*.app | head -1); APP="/Applications/$(basename "$SRC")"
    rm -rf "$APP"; ditto "$SRC" "$APP"; hdiutil detach -quiet "$MNT"
    EXE=$(ls -d "$APP"/Contents/MacOS/* | head -1)
    codesign -dv "$APP" 2>&1 | sed 's/^/    firma: /'
    codesign --verify --deep --strict "$APP" || fallo "la firma del paquete no es válida"
    "$EXE" > "$OUT/salida.log" 2>&1 & PID=$!
    espera $PID; kill $PID; sleep 2
    # como con doble clic en el Finder (el proceso padre es launchd)
    open "$APP"; sleep 20; pgrep -f "$EXE" >/dev/null || fallo "abierta desde el Finder, la app se cerró"; pkill -f "$APP"
    DATOS_ESPERADOS="Simulador Farmacofisiologico" ;;
  Linux)
    IMG=$(ls "$DIST"/*"$VER"*.AppImage | head -1); [ -f "$IMG" ] || fallo "no hay .AppImage"; chmod +x "$IMG"
    # --no-sandbox: Ubuntu 24.04 restringe los espacios de nombres sin privilegios que usa el aislamiento de Chromium
    # se descomprime antes (sin FUSE, que el runner no trae) para que el tiempo de espera mida solo la apertura
    rm -rf "$OUT/appimage"; (cd "$OUT" && "$IMG" --appimage-extract > /dev/null && mv squashfs-root appimage) || fallo "no se pudo descomprimir el AppImage"
    xvfb-run -a "$OUT/appimage/AppRun" --no-sandbox > "$OUT/salida.log" 2>&1 & PID=$!
    espera $PID; pkill -f "$OUT/appimage/" ; kill $PID 2>/dev/null; sleep 1; rm -rf "$OUT/appimage"
    DATOS_ESPERADOS="Simulador Farmacofisiológico" ;;
  MINGW*|MSYS*|CYGWIN*)
    INST=$(ls "$DIST"/*"$VER"*.exe | head -1); [ -f "$INST" ] || fallo "no hay instalador .exe"
    # MSYS_NO_PATHCONV: sin esto, Git Bash convierte «/S» en la ruta «S:/» y el instalador abre su ventana y espera
    MSYS_NO_PATHCONV=1 timeout 300 "$INST" /S || fallo "el instalador terminó con error o no terminó en 5 min (código $?)"
    sleep 5
    EXE=$(find "$LOCALAPPDATA/Programs" -iname 'Simulador*.exe' ! -iname '*desinstal*' ! -iname 'Uninstall*' 2>/dev/null | head -1)
    [ -n "$EXE" ] || fallo "no encontré el programa instalado en $LOCALAPPDATA/Programs"
    echo "    instalado en: $EXE"
    "$EXE" > "$OUT/salida.log" 2>&1 & PID=$!
    espera $PID; taskkill //F //IM "$(basename "$EXE")" >/dev/null 2>&1
    DATOS_ESPERADOS="Simulador Farmacofisiológico" ;;
  *) fallo "sistema no reconocido: $(uname -s)" ;;
esac

echo "    informe: $(cat "$INFORME")"
node -e '
const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")), [ver, huella, datos] = process.argv.slice(2);
const c = [["abre la página propia sfh://app/", /^sfh:\/\/app\//.test(r.url)], ["versión " + ver, r.version === ver],
  ["huella del sello " + huella, r.huella === huella], ["carpeta de datos «…" + datos + "»", r.datos.normalize("NFC").endsWith(datos.normalize("NFC"))]];
let mal = 0; for (const [n, ok] of c) { console.log((ok ? "OK     " : "FALLA  ") + n); mal += !ok; }
console.log(mal ? "RESULTADO: FALLA (" + mal + ")" : "RESULTADO: la app instalada abre y carga"); process.exit(mal ? 1 : 0);
' "$INFORME" "$VER" "$HUELLA" "$DATOS_ESPERADOS"
