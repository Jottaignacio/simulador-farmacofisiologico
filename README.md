[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25159444.svg)](https://doi.org/10.5281/zenodo.25159444)

<p align="center"><img src="marca/charlie-logo.svg" width="110" alt="Logo de CHARLIE"></p>

# CHARLIE · Simulador farmacofisiológico

**C**uerpo **H**umano, **A**DME y **R**espuesta: **L**aboratorio **I**nteractivo de **E**xperimentación
(*Computational Human ADME & Response Laboratory for In-silico Experiments*). Lleva el nombre de Charlie, el gato del autor.

<p align="center"><img src="marca/charlie-estirado.svg" width="460" alt="Charlie estirándose"></p>

Simulador docente de farmacocinética fisiológica (PBPK) y farmacodinamia por sistemas. Cada fármaco recorre dosis → concentración plasmática → tejidos → ocupación de dianas → respuesta de órganos, sobre un paciente configurable (edad, peso, composición corporal, genotipo CYP y 54 condiciones clínicas).

> **Uso docente, cualitativo/semicuantitativo.** No está destinado a diagnosticar, tratar ni ajustar dosis de pacientes reales.

**Abrir en el navegador, sin instalar nada:** [jottaignacio.github.io/simulador-farmacofisiologico](https://jottaignacio.github.io/simulador-farmacofisiologico/). Los instaladores de escritorio están en [Releases](https://github.com/Jottaignacio/simulador-farmacofisiologico/releases).


## Sello y verificación

Cada compilación publicada se sella con su huella SHA-256 (`SELLO.json`): la página la recalcula al abrirse y avisa si el archivo fue alterado después de publicarse. `python3 -I val/sello.py` verifica las huellas, el archivo publicado y la marca invisible de los archivos exportados; `docs/SELLO.md` explica qué hace el sello y qué no. La estadística de uso es un módulo aparte y opcional: la copia publicada no envía nada, y con un destino configurado pide permiso antes del primer envío (`docs/USO.md`). La licencia es Apache 2.0 y `NOTICE` lleva el aviso de atribución que esa licencia pide conservar.

## Descargar

Los instaladores están en [Releases](../../releases): Windows (`.exe`), macOS (`.dmg`), Linux (`.AppImage`) y una versión web autocontenida (`-web.zip`, se abre `web/index.html` desde un servidor local). Mientras no estén firmados, el sistema advierte al abrirlos; ver [docs/FIRMA.md](docs/FIRMA.md).

Las apps de celular y tablet (Android e iOS) llevan la misma web sellada; cómo probarlas y publicarlas está en [docs/MOVIL.md](docs/MOVIL.md).

## Estructura

| Ruta | Qué es |
|---|---|
| `engine.js` | Motor: PBPK, farmacodinamia, condiciones, índice de riesgo, ECG/EEG, TDM |
| `ui.js`, `anat.js`, `atlas*.js`, `val/template.html` | Interfaz; `val/build.py` arma `simulador.html` y `dist/web/` |
| `desktop/` | App de escritorio (Electron) |
| `movil/` | Apps de celular y tablet, Android e iOS (Capacitor); ver [docs/MOVIL.md](docs/MOVIL.md) |
| `cuenta.js`, `servidor/` | Cuentas opcionales y guardado en un servidor Supabase, aparte del motor; la misma base sirve a la web y a las apps (`docs/SERVIDOR.md`) |
| `val/` | Baterías de validación; `bash val/test_todo.sh` las corre todas |
| `calibracion/` | Conducto de calibración del índice de riesgo con MIMIC-IV |
| `marca/` | Logos e ilustración de CHARLIE; `marca/iconos.py` genera el ícono de la app de escritorio |
| `docs/` | Publicación y archivo en Zenodo, firma de instaladores, validación externa y fuentes de las fichas |

## Desarrollo

```
python3 -I val/build.py              # arma simulador.html y dist/web/
cd desktop && npm ci && npm start    # abre la app de escritorio
bash val/test_todo.sh                # todas las baterías
```

Una etiqueta `v*` en GitHub corre las baterías, construye los tres instaladores y deja un borrador de versión.

## Citar

Ver [CITATION.cff](CITATION.cff). La insignia lleva al DOI que agrupa todas las versiones en Zenodo; cada versión publicada tiene además el suyo.

## Licencia

Código: Apache License 2.0 ([LICENSE](LICENSE)). Componentes de terceros y sus licencias: [NOTICE.md](NOTICE.md).
