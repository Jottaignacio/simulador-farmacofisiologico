# Validación externa

El paquete completo para los revisores (perfiles, material que reciben, entregables R1–R6, formularios por dominio, registro de discrepancias, dictamen y flujo) está en el documento «Paquete de validación externa · Simulador Farmacofisiológico» del autor. Este archivo resume lo que el repositorio aporta a ese paquete.

| Entregable del autor | Dónde se genera |
|---|---|
| E1 · Versión candidata | Instaladores del borrador de versión (GitHub Releases) y `dist/web/` |
| E3 · Contraste de condiciones | `node val/test_lit_condiciones.js` → `val/condiciones_contraste.json` |
| E7 · Informe de las baterías | `bash val/test_todo.sh` |
| E9 · Limitaciones y pendientes | Filas «pendiente» de los contrastes, sección «Próxima fase» del pie de la app y `CHANGELOG.md` |

Ningún dominio se declara «revisado externamente» sin los entregables R1–R6 firmados. Hasta entonces, la versión se publica como candidata (`-rc`).
