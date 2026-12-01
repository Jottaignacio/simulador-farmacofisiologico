# Cambios

## 1.0.0-rc.1 (candidata, 2026-12-01)

Primera distribución fuera de Claude. Parte del motor v71 publicado como artefacto, sin cambios en sus resultados.

- **App de escritorio** (Windows, macOS, Linux) con Electron: funciona sin internet, guarda los registros del modo evaluación en un archivo de la carpeta de datos del usuario (respaldo e importación desde el menú Archivo) y guarda las planillas con el diálogo nativo.
- **Tipografías incluidas** en la distribución en vez de cargarlas desde Google Fonts.
- **Exportación de planillas** que funciona en cualquier navegador, no solo dentro de Claude.
- **Uso previsto declarado** al abrir la aplicación, en el encabezado y en cada planilla exportada.
- **Conducto de calibración v4** del índice de riesgo, probado de punta a punta con la demo abierta de MIMIC-IV 2.2 (98 pacientes, 10 muertes, γ = 0,19). El demo del simulador se regeneró con él.
- **Baterías de validación** reunidas en el repositorio, más una batería de la app de escritorio y una de la calibración.

Pendiente antes de la versión 1.0.0: la revisión externa (ver docs/VALIDACION_EXTERNA.md) y el contraste con la literatura de las condiciones, las fichas sin fuente, la matriz de interacciones, pediatría, embarazo y soporte vital.
