# Calibración del índice de riesgo con MIMIC-IV

El índice de riesgo de muerte del simulador suma términos tomados de estudios publicados (`MSRC` en `engine.js`). Este conducto estima, sobre una base de pacientes de UCI, cuánto hay que escalar esa suma (`gamma`) y, cuando hay datos suficientes, reemplaza términos uno a uno.

## Estado

| Base | Acceso | Resultado | Uso en el simulador |
|---|---|---|---|
| MIMIC-IV Demo 2.2 (100 pacientes) | Abierta, licencia ODbL v1.0 | 98 pacientes, 10 muertes · γ = 0,194 (IC 95 % 0,028–0,360) · ningún término liberado | Opción «calibrado con la prueba del demo»: **solo prueba que el procedimiento funciona** |
| MIMIC-IV completo | Credencial PhysioNet (pendiente) | — | El modo calibrado real queda desactivado hasta tenerla |

Con la demo, γ < 1 dice lo mismo que la prueba anterior (v3, γ = 0,26): sumar los términos de la literatura sobreestima la escala del riesgo. Con 10 muertes eso es una señal, no una estimación.

## Cómo correrlo

```
pip install pandas statsmodels
python3 -I calibracion/conducto.py <carpeta_mimic> salida.json --fuente "MIMIC-IV 3.1"
node val/test_calibracion.js salida.json
```

`<carpeta_mimic>` contiene `hosp/` e `icu/` con los `.csv.gz` de PhysioNet. Para la demo:

```
for f in hosp/patients hosp/admissions hosp/labevents hosp/d_labitems icu/icustays icu/chartevents icu/d_items icu/inputevents; do
  mkdir -p demo/$(dirname $f); curl -o demo/$f.csv.gz https://physionet.org/files/mimic-iv-demo/2.2/$f.csv.gz; done
python3 -I calibracion/conducto.py demo calibracion/calibracion_demo_mimic_iv_2.2.json --fuente "MIMIC-IV Demo 2.2" --licencia "Open Data Commons Open Database License v1.0"
```

## Qué hace

1. **Cohorte:** primera estadía en UCI, ≥ 18 años, ≥ 6 h.
2. **Rasgos:** peor valor de las primeras 24 h, con las mismas bisagras que `mortality()` (25 términos). `val/test_calibracion.js` comprueba que las claves y los β de literatura sean los del motor.
3. **Desenlace:** muerte hospitalaria.
4. **Ajuste en dos pasos:** primero γ sobre el índice completo; después se liberan los términos con ≥ 20 pacientes con evento, y uno se usa solo si su IC 95 % no cruza el cero.
5. **Salida:** JSON solo con agregados (lista blanca de claves, sin identificadores). Se carga en el simulador en «Coeficientes → cargar archivo».

Términos del motor que el conducto no reconstruye (no hay variable equivalente fiable en MIMIC): gasto cardíaco, QTc, hiperkalemia ajustada por ERC, falla hepática con INR simultáneo e hipoglucemia escalonada. En el modo calibrado esos términos se multiplican por γ.

## Licencias de datos

- La demo de MIMIC-IV se distribuye bajo ODbL v1.0; el JSON derivado cita la fuente: Johnson A, Bulgarelli L, Pollard T, Horng S, Celi LA, Mark R. MIMIC-IV Clinical Database Demo (version 2.2). PhysioNet. https://doi.org/10.13026/dp1f-ex47
- El MIMIC-IV completo exige credencial y acuerdo de uso: sus datos no pueden salir del entorno autorizado. Solo el JSON de agregados puede publicarse, y conviene confirmarlo con las condiciones vigentes del acuerdo antes de hacerlo.
