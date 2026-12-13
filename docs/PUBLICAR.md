# Publicar la versión y archivarla en Zenodo

Pasos que requieren tu cuenta y no se pueden hacer desde la sesión de Claude: el proxy bloquea los cambios de
configuración del repositorio y el envío de etiquetas. El código ya está en `main`.

El orden importa por un detalle: **Zenodo solo lista repositorios públicos y solo archiva versiones que se publican
después de activar el interruptor.** Si publicas la versión antes de activarlo, no se acuña el DOI y hay que crear otra.

## 0. Sellar la compilación que se va a publicar

El orden importa: la huella del sello se calcula sobre el contenido publicado, así que la etiqueta tiene que apuntar a
un árbol ya sellado. Antes de etiquetar:

```
python3 -I val/build.py          # recompila simulador.html y dist/web, y escribe SELLO.json
python3 -I val/sello.py          # verifica las huellas y que el archivo publicado las lleve
bash val/test_todo.sh            # las 29 baterías
git add -A && git commit -m "Sello de la versión 1.0.0-rc.1"
```

Anota la huella corta que imprime el build (la misma que queda en `SELLO.json`): es el identificador de esta
compilación y conviene pegarla en las notas de la versión de GitHub, para que cualquiera pueda comprobar que el
archivo que descargó es el que se publicó.

## 1. Hacer público el repositorio

GitHub → el repositorio → **Settings** → **General** → al final, **Danger Zone** → **Change repository visibility** →
**Change to public** → confirma escribiendo el nombre del repositorio.

Antes de hacerlo, vale revisar que no haya nada que no quieras publicar. Lo que hay es: código, láminas anatómicas
derivadas de BodyParts3D (CC BY 4.0, atribuidas en `NOTICE.md`), tipografías con licencia abierta, los coeficientes
agregados de la calibración con la demo de MIMIC-IV (ODbL, atribuida) y la documentación. No hay credenciales ni datos
de pacientes.

## 2. Activar Zenodo para este repositorio

[zenodo.org/account/settings/github](https://zenodo.org/account/settings/github) → si el repositorio no aparece,
**Sync now** → activa el interruptor de `simulador-farmacofisiologico`.

Zenodo solo muestra repositorios públicos, así que este paso va después del 1.

## 3. Crear la etiqueta

Desde tu Mac, en la carpeta del repositorio (si no lo tienes clonado, `git clone https://github.com/Jottaignacio/simulador-farmacofisiologico.git` primero):

```
git pull
git tag -a v1.0.0-rc.1 -m "Simulador Farmacofisiológico 1.0.0-rc.1"
git push origin v1.0.0-rc.1
```

Eso dispara la integración continua, que corre las 27 baterías, construye los instaladores de Windows, macOS y Linux,
arma la versión web autocontenida y deja una **versión en borrador** con todo adjunto.

Si prefieres no usar la terminal: GitHub → **Releases** → **Draft a new release** → en **Choose a tag** escribe
`v1.0.0-rc.1` → **Create new tag on publish** → **Save draft**. La integración continua sube los instaladores a esa
versión cuando la etiqueta exista.

## 4. Revisar y publicar la versión

GitHub → **Releases** → el borrador `v1.0.0-rc.1`. Revisa que estén los cuatro archivos (`.exe`, `.dmg`, `.AppImage`,
`-web.zip`) y las notas (salen del `CHANGELOG.md`). Marca **Set as a pre-release** (es una candidata) y **Publish
release**.

Al publicar, Zenodo recibe el aviso, archiva el código fuente de la etiqueta y acuña el DOI. Aparece en
[zenodo.org/account/settings/github](https://zenodo.org/account/settings/github) junto al repositorio, normalmente en
menos de un minuto.

## 5. Poner el DOI en el repositorio

Zenodo registra dos DOI al archivar: el de la **versión** y el del **conjunto de versiones** (*Concept DOI*). Según su
propia guía, para citar se usa normalmente el de la versión, porque apunta al artefacto exacto que se usó; el del
conjunto sirve cuando se quiere citar la obra como algo que evoluciona. Aquí conviene el de la versión: el sello y la
huella describen una compilación concreta.

- `CITATION.cff`: `doi: "10.5281/zenodo.XXXXXXX"` con el DOI de la versión archivada.
- `README.md`: la insignia, arriba del título:
  `[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.XXXXXXX.svg)](https://doi.org/10.5281/zenodo.XXXXXXX)`
- Cada versión nueva recibe su propio DOI: hay que actualizar los dos archivos de arriba después de publicar cada
  release. El DOI de una versión no puede ir dentro de su propia etiqueta, porque se acuña al publicarla.
- `val/build.py`: el campo `'doi'` del sello se deja en `None` mientras no exista un DOI que valga para todas las
  compilaciones. Si se quiere uno, es el del conjunto de versiones, que no cambia entre versiones.

Escribir el DOI en `CITATION.cff` o en el README no altera la huella (no forman parte de lo que se sella). Si se toca
`val/build.py`, sí hay que recompilar y verificar el sello, y eso va en la versión siguiente: la copia archivada
conserva la huella de su etiqueta.

## Firma de los instaladores

Sin firmar, Windows muestra la advertencia de SmartScreen y macOS pide abrir con clic derecho la primera vez. Está
explicado en [FIRMA.md](FIRMA.md) y anotado en el README para que nadie lo lea como un problema del software.
