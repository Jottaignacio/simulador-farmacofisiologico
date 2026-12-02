# Validación externa

El paquete completo para los revisores (perfiles, material que reciben, entregables R1–R6, formularios por dominio, registro de discrepancias, dictamen y flujo) está en el documento «Paquete de validación externa · Simulador Farmacofisiológico» del autor. Este archivo resume lo que el repositorio aporta a ese paquete.

| Entregable del autor | Dónde se genera |
|---|---|
| E1 · Versión candidata | Instaladores del borrador de versión (GitHub Releases) y `dist/web/` |
| E3 · Contraste de condiciones | `node val/test_lit_condiciones.js` → `val/condiciones_contraste.json` |
| E7 · Informe de las baterías | `bash val/test_todo.sh` |
| E9 · Limitaciones y pendientes | Filas «pendiente» de los contrastes, sección «Próxima fase» del pie de la app y `CHANGELOG.md` |

Ningún dominio se declara «revisado externamente» sin los entregables R1–R6 firmados. Hasta entonces, la versión se publica como candidata (`-rc`).

## Contraste de condiciones clínicas (E3)

Las 53 condiciones del motor quedan contrastadas, repartidas en tres tandas y la batería 14.

| Tanda | Qué cubre | Cómo se corre | Salida |
|---|---|---|---|
| 1 | ERC, LRA, insuficiencia cardíaca (reducida y preservada), sepsis, cirrosis Child, hepatopatía aguda e hipoalbuminemia (23 criterios) | `node val/test_lit_condiciones.js` | `val/condiciones_contraste.json` |
| 2 | Crisis hiperglucémicas, diabetes, hipertensión, fibrilación auricular, bradiarritmia, aclaramiento renal aumentado, metahemoglobinemia, anafilaxia, asma, EPOC, neumonía, QT largo, desnutrición y obesidad (35 criterios) | `node val/test_lit_condiciones2.js` | `val/condiciones_contraste2.json` |
| 3 | Dislipidemia, edema, edema pulmonar, infarto, tiroides, epilepsia, dolor, obstétricas, déficit de antitrombina, toxídromes colinérgico y sedante, digestivas, ansiedad, depresión, artritis, rinitis, butirilcolinesterasa, hipertermia maligna, G6PD, serotoninérgico, paracetamol, alcohol y β-oxidación (30 criterios) | `node val/test_lit_condiciones3.js` | `val/condiciones_contraste3.json` |
| 14 | Toxídromes opioide, anticolinérgico y simpaticomimético, dependencia a opioides y la cascada del paracetamol | `node val/test_cascadas.js` | — |

## Otros contrastes con la literatura (E3 y E5)

| Batería | Qué cubre | Cómo se corre | Salida |
|---|---|---|---|
| Interacciones | Los 7 inhibidores y 2 inductores del motor: 5 pares con cociente de AUC publicado y los demás con motivo declarado (10 criterios) | `node val/test_lit_interacciones.js` | `val/interacciones_contraste.json` |
| Pediatría y embarazo | Maduración enzimática, alometría de la depuración y cambios por trimestre contra Tracy 2005 y Pennell 2008 (22 criterios) | `node val/test_lit_pediatria_embarazo.js` | `val/pediatria_embarazo_contraste.json` |
| Terapias extracorpóreas | TRRC, hemodiálisis intermitente y ECMO contra Boereboom 1999 y Shekar 2012; la hipotermia queda declarada como ausencia (12 criterios) | `node val/test_lit_extracorporeas.js` | `val/extracorporeas_contraste.json` |

Las filas `pendiente` de esos JSON son las discrepancias encontradas y todavía no corregidas, cada una con su
severidad y su fuente: son el insumo del entregable E9 (limitaciones). Las filas `criterio` son definiciones
publicadas que el motor tiene que cumplir; si una falla, la batería falla. Para juntar todos los pendientes:

```
grep -h '"severidad"' val/*_contraste*.json | sort | uniq -c
```

### Discrepancias moderadas abiertas (resumen)

| Dónde | Qué |
|---|---|
| Embarazo | La procedencia declarada incluye la caída de la albúmina y el modelo no la baja: la fracción libre no sube |
| TRRC | El cribado de la vancomicina queda en 0,39 frente al 0,73–0,89 medido, lo que subestimaría su dosis por un factor cercano a 2 |
| ECMO | El circuito conserva masa, así que no reproduce la adsorción irreversible de fentanilo y midazolam |
| Hipotermia | No existe como módulo: la temperatura no modula la depuración |
| Preeclampsia y sepsis | El monitor no tiene recuento de plaquetas, solo agregación, así que no hay trombocitopenia |
| EPOC | La exacerbación baja la PaCO₂ en vez de subirla, al revés de su propia procedencia |
| Obesidad | El estado no cambia el peso ni la talla del paciente |
