# Sello de la obra

Cada compilación publicada se sella con su propia huella criptográfica. El sello responde dos preguntas: **de qué
compilación salió esta copia** y **si fue alterada después de publicarse**. No impide copiar, y no pretende hacerlo:
la licencia Apache 2.0 permite el uso y la redistribución, con la obligación de conservar la autoría y el aviso de
licencia (ver `NOTICE`). Lo que el sello aporta es prueba: si alguien retira los créditos, la copia sigue cargando de
dónde viene, y si alguien cambia el motor y mantiene el sello, la propia página lo delata.

## Qué contiene

`SELLO.json`, en la raíz del repositorio y dentro de `dist/web`, lo genera `val/build.py` en cada compilación:

| Campo | Qué es |
|---|---|
| `huella` | Los primeros 12 caracteres de `huellaObra`. Es el identificador corto de la compilación |
| `huellaObra` | SHA-256 del texto publicado: motor, interfaz, plantilla y las huellas de las láminas y hojas de estilo |
| `huellaMotor` | SHA-256 de `engine.js`. Es la que la página recalcula en el navegador |
| `huellaInterfaz`, `huellaPlantilla`, `archivos` | Las huellas de cada pieza, para localizar qué cambió |
| `autor`, `origen`, `licencia`, `version`, `fecha` | La autoría y la procedencia declaradas |

## Dónde queda el sello

1. **Un comentario en la primera línea** del archivo publicado: sobrevive a copiar y pegar el fuente.
2. **Etiquetas `meta`** en el encabezado (`author`, `sfh-obra`, `sfh-huella`, `sfh-origen`): las lee un navegador o un
   rastreador sin ejecutar nada.
3. **`SFH_SELLO`**, el bloque de datos que la interfaz muestra en el pie junto al estado de su verificación.
4. **La nota de uso de todo archivo exportado** (planillas del modo evaluación, por ejemplo), que incluye obra,
   versión, huella, autoría, origen y licencia.
5. **Una marca invisible** dentro de esa misma nota: la huella escrita en caracteres de ancho cero (U+200B = 0,
   U+200C = 1, entre dos U+2060). Una planilla a la que le borraron los créditos visibles sigue diciendo de qué
   compilación salió. La marca identifica a la compilación, **no** a la persona que exportó el archivo: el simulador no
   registra ni transmite nada de quien lo usa.
6. **Una marca de agua al imprimir**: cualquier copia impresa o exportada a PDF queda cruzada por la obra, su versión,
   la autoría, la huella y el recordatorio de uso docente. El texto se arma desde el sello, así que no puede quedar
   desactualizado.

## Cómo verificarlo

```
python3 -I val/sello.py                      # recalcula las huellas desde los fuentes y las compara con SELLO.json
python3 -I val/sello.py simulador.html       # comprueba el sello del archivo publicado y que su motor no fue alterado
python3 -I val/sello.py --leer planilla.csv  # lee la marca invisible de un archivo exportado
node val/test_sello.js                       # batería completa, incluida la prueba de que una copia alterada se delata
```

La página hace la misma comprobación en el navegador: vuelve a calcular el SHA-256 del motor (el texto entre las
marcas `/*SFH-MOTOR:inicio*/` y `/*SFH-MOTOR:fin*/`) y lo compara con el del sello. El pie dice entonces una de tres
cosas: huella verificada, huella que no coincide (el archivo se modificó después de sellarlo), o huella no verificable
en ese entorno, que es lo que ocurre al abrir el archivo desde `file://` sin contexto seguro, donde el navegador no
ofrece WebCrypto.

## Qué no hace

- **No impide copiar.** El simulador es una página que corre en el navegador: su código es legible por diseño, y la
  licencia lo permite. Ningún sello cambia eso.
- **No cifra ni ofusca.** Ofuscar el motor volvería imposible auditarlo, que es justamente lo que este proyecto pide
  de un revisor externo.
- **El sello no rastrea a nadie.** La marca invisible señala la compilación, no a quien la usa: no hay en ella
  identificador de usuario, llamada a servidor ni telemetría. Cosa distinta es el módulo de estadística de uso, que
  es opcional, se compila sin destino por omisión y, cuando lo tiene, no envía nada sin que la persona lo autorice.
  Qué cuenta, qué no y cómo se despliega: [USO.md](USO.md).
- **No reemplaza la vía legal.** Lo que da respaldo frente a un uso sin atribución es la licencia (`LICENSE`), el aviso
  (`NOTICE`), el registro público del repositorio y el DOI del archivo en Zenodo. El sello es la evidencia técnica que
  acompaña a esa vía: permite mostrar que una copia determinada salió de una compilación determinada.
