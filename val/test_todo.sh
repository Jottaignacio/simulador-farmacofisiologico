#!/usr/bin/env bash
# Corre todas las baterías de validación. Sale con código distinto de 0 si alguna falla.
# Uso: bash val/test_todo.sh            (todas)
#      SIN_ESCRITORIO=1 bash val/test_todo.sh   (omite la que arranca la app Electron)
cd "$(dirname "$0")/.." || exit 1
r=0
run() { local t="$1"; shift; echo; echo "=== $t ==="; "$@" 2>&1 | grep -E "^(FALLA|OK  |INFO)|RESULTADO|^=== |hallazgos|fuera de 2|interacción" | grep -v "^OK  " ; [ "${PIPESTATUS[0]}" -eq 0 ] || r=1; }
python3 -I val/build.py > /dev/null || r=1
run "1. Control de calidad (masa, flujo, estabilidad, robustez, monotonía, escenarios, huella, acople, retroalimentación)" node val/qc.js
run "2. Farmacocinética contra la literatura" python3 -I val/lit.py actual
run "3. Anestésicos inhalados y actividad cerebral" node val/test_cerebro.js
run "4. Modo evaluación: resoluble y discriminante" node val/test_eval.js
run "5. Dosis máximas: cada techo dispara su alerta justo por encima y no por debajo" node val/test_dmax.js
run "6. Calibración del índice de riesgo: el simulador lee lo que el conducto produce" node val/test_calibracion.js
run "7. Bloqueo GABA-A de los β-lactámicos (v63)" node val/test_gaba.js
run "8. Efectos por tiempo de exposición y por concentración (v64)" node val/test_expo.js
run "9. PTA en dosis intermitente e infusión continua (v62)" node val/test_pta_continua.js
run "10. ECG generado por el modelo (v62)" node val/test_ecg_vivo.js
run "11. Pie de página (v63)" node val/test_pie.js
run "12. Correcciones v66: oxitocina y amonio" node val/test_v66.js
if [ -z "$SIN_ESCRITORIO" ]; then run "13. Interfaz en navegador" node val/test_interfaz.js; fi
for f in val/test_lit_*.js; do [ -e "$f" ] || continue; run "Literatura · $(head -1 "$f" | sed 's#^// ##; s#^/\* ##')" node "$f"; done
if [ -z "$SIN_ESCRITORIO" ] && [ -d desktop/node_modules ]; then
  (cd desktop && npm run web > /dev/null 2>&1)
  if command -v xvfb-run > /dev/null; then run "App de escritorio" xvfb-run -a node val/test_escritorio.js; else run "App de escritorio" node val/test_escritorio.js; fi
fi
echo; [ $r -eq 0 ] && echo "TODAS LAS BATERÍAS APROBADAS" || echo "HAY BATERÍAS CON FALLAS"
exit $r
