# Publicar la versión y archivarla en Zenodo

Pasos que requieren tu cuenta y no se pueden hacer desde la sesión de Claude: el proxy bloquea los cambios de
configuración del repositorio y el envío de etiquetas. El código ya está en `main`.

El orden importa por un detalle: **Zenodo solo lista repositorios públicos y solo archiva versiones que se publican
después de activar el interruptor.** Si publicas la versión antes de activarlo, no se acuña el DOI y hay que crear otra.

## 0. Sellar la compilación que se va a publicar

El orden importa: la huella del sello se calcula sobre el contenido publicado, así que la etiqueta tiene que apuntar a
un árbol ya sellado. Antes de etiquetar:

```
node val/gen_cref.js             # si se tocó alguna ficha: regenera la tabla CREF_PRE del motor
python3 -I val/build.py          # recompila simulador.html y dist/web, y escribe SELLO.json
python3 -I val/sello.py          # verifica las huellas y que el archivo publicado las lleve
bash val/test_todo.sh            # todas las baterías (las lista el propio guion)
git add -A && git commit -m "Sello de la versión X.Y.Z"
```

El primer paso solo hace falta si cambió algún parámetro del vademécum. Si se olvida, nada sale mal en los resultados
—el motor descarta la tabla y la recalcula en vivo—, pero la página vuelve a pagar varios segundos de arranque; la
batería 30 avisa cuando eso pasa.

Los lugares donde vive el número de versión, para que ninguno se quede atrás: `APP_VER` en `ui.js`,
`desktop/package.json` y su lock, `movil/package.json` y su lock, `CITATION.cff` (con su `date-released`) y el
encabezado de la sección en `CHANGELOG.md`. La app de Android no lleva número propio: su `versionName` sale de
`SELLO.json`. La de iOS tampoco puede llevarlo —`CFBundleShortVersionString` solo admite números separados por
puntos, de modo que su `MARKETING_VERSION` queda en `1.0.0`—, y la versión completa se ve dentro de la app, en la
portada y en la ventana del sello.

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
git tag -a vX.Y.Z -m "CHARLIE X.Y.Z"
git push origin vX.Y.Z
```

Eso dispara la integración continua, que corre todas las baterías, construye los instaladores de Windows, macOS y
Linux, los instala y los abre de verdad en cada sistema (`.github/scripts/probar_instalador.sh`), arma la versión web
autocontenida y deja una **versión en borrador**, ya marcada como pre-release, con todo adjunto. Las notas son la primera
sección del `CHANGELOG.md`.

> **Una vez, antes de que la etiqueta publique sola.** GitHub protege el entorno `github-pages` y, por omisión, solo
> deja desplegar desde ramas: las ejecuciones de las etiquetas `v1.0.0-rc.5` y `v1.0.0-rc.6` terminaron en «Tag … is
> not allowed to deploy to github-pages due to environment protection rules», de modo que la página siguió mostrando
> lo último que se publicó a mano. Para que la etiqueta publique sola: **Settings → Environments → github-pages →
> Deployment branches and tags → Add deployment branch or tag rule → `v*`** (tipo «tag»). Mientras eso no esté, la
> página se publica a mano desde Actions → «Publicar la web en GitHub Pages» → «Run workflow», **después** de que la
> etiqueta esté en `main`, o la página mostrará una versión distinta de la publicada.

> **macOS no bloquea la versión.** Su trabajo tiene hoy dos problemas propios: muchas veces no consigue runner y GitHub
> lo cancela a los 15 minutos sin ejecutar un paso, y cuando lo consigue, la app muere al arrancar en el runner
> (`Trace/BPT trap: 5`, código 133). Mientras eso siga así, la versión se arma igual con Windows, Linux y la web, y las
> notas del borrador dicen qué instalador faltó. Si faltan el de Windows o el de Linux, que sí están probados, la
> versión no se arma. El `.dmg` se agrega después a la misma versión, sin volver a etiquetar:
>
> ```
> gh release upload vX.Y.Z CHARLIE-X.Y.Z-arm64.dmg --clobber
> ```

Si prefieres no usar la terminal: GitHub → **Releases** → **Draft a new release** → en **Choose a tag** escribe
`vX.Y.Z` → **Create new tag on publish** → **Save draft**. La integración continua sube los instaladores a esa
versión cuando la etiqueta exista.

## 4. Revisar y publicar la versión

GitHub → **Releases** → el borrador `vX.Y.Z`. Revisa los archivos (`.exe`, `.AppImage`, `-web.zip` y, cuando macOS
haya funcionado, `.dmg`) y las notas (salen del `CHANGELOG.md`; si faltó un instalador, lo dicen al final). Abre ese borrador con el lápiz (**Edit**), marca **Set as a
pre-release** (es una candidata) y pulsa **Publish release**.

> **No uses «Draft a new release».** Ese botón crea una versión aparte con la misma etiqueta, sin instaladores ni notas;
> si se publica, GitHub ya no deja publicar el borrador con los instaladores («tag name has already been taken»). Así
> quedaron la rc.3 y la rc.4: se corrigió subiendo los instaladores a la versión publicada, marcándola pre-release y
> borrando el borrador. Espera a que la integración continua termine (unos 15 minutos después del `git push` de la
> etiqueta) y publica el borrador que ella crea.

Al publicar, Zenodo recibe el aviso, archiva el código fuente de la etiqueta y acuña el DOI. Aparece en
[zenodo.org/account/settings/github](https://zenodo.org/account/settings/github) junto al repositorio, normalmente en
menos de un minuto.

## 5. Poner el DOI en el repositorio

Zenodo registra dos DOI: el de la **versión** y el del **conjunto de versiones** (*concept DOI*), que apunta siempre a la
más reciente. Según su propia guía, para citar se usa normalmente el de la versión, porque identifica el artefacto exacto;
el del conjunto sirve para citar la obra como algo que evoluciona.

- DOI del conjunto: **10.5281/zenodo.25159444**. Es el de la insignia del `README.md` y el campo `doi` de
  `CITATION.cff`, así que no cambia entre versiones.
- DOI de cada versión: 1.0.0-rc.1 → 10.5281/zenodo.25159445; 1.0.0-rc.2 → 10.5281/zenodo.25172431;
  1.0.0-rc.3 → 10.5281/zenodo.25194451; 1.0.0-rc.4 →
  10.5281/zenodo.25200376; 1.0.0-rc.5 → 10.5281/zenodo.25301604;
  1.0.0-rc.6 → 10.5281/zenodo.25303177; 1.0.0-rc.7 → 10.5281/zenodo.25390311. El de una versión no puede ir dentro de su propia etiqueta, porque
  Zenodo lo acuña al publicarla: después de publicar, se agrega en `identifiers` de `CITATION.cff` con un commit
  en `main`.
- La descripción del registro en Zenodo sale de `.zenodo.json` de la etiqueta. Si las cifras cambiaron, se corrigen en
  Zenodo con **Edit** → **Publish** (cambiar la descripción no cambia el DOI).

## 6. Publicar la web en GitHub Pages

La distribución web autocontenida (`python3 -I val/build.py` → `dist/web`) se puede servir como página, para abrir
CHARLIE desde un enlace sin instalar nada. El flujo `.github/workflows/paginas.yml` la construye, verifica el sello y
la publica.

Esta versión **no tiene cuentas ni guarda nada en ningún servidor**: todo ocurre en el navegador de quien la usa. Por
eso no le aplica la lista «Pendientes antes de subir la app a un servidor», que trata de los datos de usuarios. Esa
lista hay que cerrarla antes de publicar una versión con cuentas, que además necesita cargar `servidor/esquema.sql`.

### Una sola vez: encender Pages

1. GitHub → el repositorio → **Settings** → **Pages**.
2. En **Build and deployment**, en **Source**, elige **GitHub Actions** (no «Deploy from a branch»).
3. Listo. No hay que elegir rama ni carpeta: el flujo se encarga.

### Cada vez

- Al empujar una etiqueta `v*`, la página se actualiza sola con esa versión, que es la sellada y archivada en Zenodo.
- Para publicarla ahora, sin esperar una etiqueta: **Actions** → **Publicar la web en GitHub Pages** → **Run
  workflow** → rama `main` → **Run workflow**. Termina en pocos minutos y el enlace queda en el resumen de la
  ejecución y en Settings → Pages.

La página queda en `https://jottaignacio.github.io/simulador-farmacofisiologico/`. Conviene agregar ese enlace al
`README.md` y, si corresponde, al registro de Zenodo.
