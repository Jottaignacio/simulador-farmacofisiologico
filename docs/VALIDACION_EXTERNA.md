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

| Tanda | Qué cubre | Cómo se corre | Salida |
|---|---|---|---|
| 1 | ERC, LRA, insuficiencia cardíaca, sepsis, cirrosis, hepatopatía aguda e hipoalbuminemia (23 criterios) | `node val/test_lit_condiciones.js` | `val/condiciones_contraste.json` |
| 2 | Crisis hiperglucémicas, hipertensión, fibrilación auricular, bradiarritmia, aclaramiento renal aumentado, metahemoglobinemia, anafilaxia, asma, EPOC, neumonía, QT largo, desnutrición y obesidad (35 criterios) | `node val/test_lit_condiciones2.js` | `val/condiciones_contraste2.json` |

Las filas `pendiente` de esos JSON son las discrepancias encontradas y todavía no corregidas, cada una con su
severidad y su fuente: son el insumo del entregable E9 (limitaciones). Las filas `criterio` son definiciones
publicadas que el motor tiene que cumplir; si una falla, la batería falla.
