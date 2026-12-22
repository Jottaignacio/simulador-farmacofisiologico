#!/usr/bin/env bash
# Corre todas las baterías de validación. Sale con código distinto de 0 si alguna falla.
# Uso: bash val/test_todo.sh            (todas)
#      SIN_ESCRITORIO=1 bash val/test_todo.sh   (omite la que arranca la app Electron)
cd "$(dirname "$0")/.." || exit 1
r=0
run() { local t="$1"; shift; echo; echo "=== $t ==="; local out c; out=$("$@" 2>&1); c=$?; printf '%s\n' "$out" | grep -E "^(FALLA|OK  |INFO)|RESULTADO|^=== |hallazgos|fuera de 2|interacción" | grep -v "^OK  "; if [ $c -ne 0 ]; then r=1; if ! printf '%s\n' "$out" | grep -q "RESULTADO"; then echo "FALLA  la batería terminó con error (código $c) sin imprimir resultado:"; printf '%s\n' "$out" | tail -5 | sed 's/^/    /'; fi; fi; }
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
run "2b. Nivel de evidencia A/B de cada ficha coherente con la literatura" python3 -I val/test_evidencia.py
run "12. Correcciones v66–v68: oxitocina, amonio y absorción oral" node val/test_v66.js
run "14. Cascadas de daño, toxídromes, TDM y PK/PD" node val/test_cascadas.js
run "15. Composición corporal frente a 100 adultos de PK-Sim y flujo renal medido" node val/test_osp.js
run "16. Unidades y dimensiones" node val/test_unidades.js
run "17. Potencia farmacodinámica contra anclajes externos" node val/test_potencia.js
run "18. Procedencia de las condiciones clínicas y rango de referencia de las fichas" node val/test_procedencia.js
run "19. Cableado de dianas a variables monitorizadas" node val/test_cableado.js
run "23. Tabla de compatibilidad EV: fuentes, regla conservadora y consulta" node val/test_compatibilidad.js
run "24. Tabla de interacciones PK/PD: fuentes, separación horaria y consulta" node val/test_interacciones.js
run "25. Tabla de PK observada para la validación externa: formato y fuentes" node val/test_pk_observada.js
run "29. Validación externa: el motor contra la farmacocinética publicada" node val/test_pk_externa.js
run "30. Tabla precalculada de concentraciones de referencia: al día con las fichas y con el solucionador" node val/gen_cref.js --comprobar
run "31. Solucionador: metabolitos, Vss con hipoalbuminemia, inducción crónica y estado del lazo" node val/test_motor.js
if [ -z "$SIN_ESCRITORIO" ]; then run "13. Interfaz en navegador" node val/test_interfaz.js; fi
if [ -z "$SIN_ESCRITORIO" ]; then run "13b. Portada: cada botón deja el simulador en el estado que anuncia" node val/test_portada.js; fi
if [ -z "$SIN_ESCRITORIO" ]; then run "26. Tema claro/oscuro: sigue al sistema, se recuerda, no destella y contrasta" node val/test_tema.js; fi
if [ -z "$SIN_ESCRITORIO" ]; then run "27. Tablas en la app: consulta, alertas con el régimen y vía de reporte" node val/test_tablas.js; fi
run "20. Sello de la obra: huellas y procedencia" python3 -I val/sello.py
if [ -z "$SIN_ESCRITORIO" ]; then run "21. Sello de la obra en la página publicada" node val/test_sello.js; fi
if [ -z "$SIN_ESCRITORIO" ]; then run "22. Estadística de uso: consentimiento, contenido y borrado" node val/test_uso.js; fi
run "28. Cuenta: guardado local primero, sesión, sincronización y derechos (servidor simulado)" node val/test_cuenta.js
if [ -z "$SIN_ESCRITORIO" ]; then run "28b. Cuenta en la página: sin servidor no aparece; con servidor entra, guarda y abre" node val/test_cuenta_pagina.js; fi
for f in val/test_lit_*.js; do [ -e "$f" ] || continue; run "Literatura · $(head -1 "$f" | sed 's#^// ##; s#^/\* ##')" node "$f"; done
if [ -z "$SIN_ESCRITORIO" ] && [ -d desktop/node_modules ]; then
  (cd desktop && npm run web > /dev/null 2>&1)
  if command -v xvfb-run > /dev/null; then run "App de escritorio" xvfb-run -a node val/test_escritorio.js; else run "App de escritorio" node val/test_escritorio.js; fi
fi
echo; [ $r -eq 0 ] && echo "TODAS LAS BATERÍAS APROBADAS" || echo "HAY BATERÍAS CON FALLAS"
exit $r
