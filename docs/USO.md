# Estadística de uso

El simulador puede contar cuántas personas lo usan y qué partes usan. Esta página dice exactamente qué se cuenta, qué
se envía, qué no, cómo desplegar el destino y cómo leer los informes.

Por omisión, **la copia publicada no envía nada**: se compila sin destino, el conteo queda en el navegador de quien la
usa y ni siquiera se pregunta nada. Para que haya envío hacen falta dos cosas: que tú compiles apuntando a un destino
tuyo, y que la persona lo autorice.

## Qué se cuenta

En el navegador de quien usa el simulador, en `localStorage` (llave `sfh.uso.v1`):

| Dato | Para qué |
|---|---|
| Un número al azar de 16 dígitos | Distinguir un navegador de otro, para poder contar personas y uso repetido. Se genera con `crypto.getRandomValues`: no se deriva del equipo, del navegador ni de la persona, así que no es una huella de dispositivo |
| Grupo o despliegue | Separar cursos o instituciones, si compilas con `SFH_USO_GRUPO="QyF 2027"`. Vacío si no lo configuras |
| Versión y huella del sello | Saber qué compilación se está usando, y detectar copias viejas circulando |
| Sesiones, minutos y días distintos | Volumen de uso y si la gente vuelve |
| Contador por fármaco y por condición | Qué partes del vademécum y de la fisiología se usan de verdad, y cuáles sobran |
| Contador por vista y por acción | Si se usa el modo evaluación, la anatomía, las exportaciones |
| Escenario: franja de edad y sexo del paciente simulado | Si se enseña con adultos, pediátricos o adultos mayores. Son pacientes inventados por quien usa el simulador, no personas |

## Qué no se cuenta, nunca

Nombre, correo, RUT, institución de la persona, ningún texto que escriba, los parámetros concretos de los pacientes
que simula, las dosis que ensaya, la hora del día, la dirección IP, ni nada de otros sitios. El módulo no pone
cookies, no llama a terceros y no carga nada externo. La lista blanca está en `uso.js` y la batería
`val/test_uso.js` comprueba que no viaje ningún campo fuera de ella.

Una aclaración que conviene hacer de frente: el identificador hace que los datos sean **seudonimizados**, no anónimos.
Nadie puede ponerle nombre desde los datos, pero si un grupo tiene tres personas, publicar «el grupo X usó tal
fármaco» se acerca a hablar de una persona concreta. Por eso los informes son agregados y conviene no publicar cortes
de grupos muy chicos.

## Cómo decide la persona que lo usa

La primera vez, si hay destino configurado, la página muestra un aviso con tres botones: **permitir el envío**,
**solo contar aquí** y **no contar nada** (que además borra lo guardado). Mientras no responda, no se envía nada. El
panel «Mi uso del simulador», en el pie, está siempre disponible para ver el contenido exacto que se enviaría,
descargar su propio informe, cambiar de opinión o borrar todo. Si no hay destino configurado, el aviso no aparece
porque no hay nada que autorizar.

Cuando hay permiso, se envía **a lo más un resumen por día y por navegador**, al ocultar la pestaña, con
`navigator.sendBeacon`.

## Desplegar el destino

Dos caminos, los dos gratis. El primero no tiene intermediarios; el segundo no necesita instalar nada.

### Cloudflare Workers (`servidor/worker.js`)

```
npm create cloudflare@latest uso-simulador -- --type hello-world
# reemplazar src/index.js por servidor/worker.js
wrangler kv namespace create USO        # pegar el id en wrangler.toml como binding USO
wrangler secret put TOKEN               # el token con el que tú lees el informe
wrangler deploy
```

Guarda una fila por navegador en KV, así que contar llaves es contar personas distintas. El informe:

```
curl "https://uso-simulador.<tu-subdominio>.workers.dev/informe?token=<TOKEN>"
curl "https://uso-simulador.<tu-subdominio>.workers.dev/informe?token=<TOKEN>&formato=json"
```

### Google Apps Script (`servidor/apps-script.gs`)

Pegar el archivo en el editor de Apps Script de una hoja de cálculo tuya, implementar como aplicación web y usar la
URL `/exec`. Los resúmenes caen en la hoja, una fila por navegador, y puedes pivotear a mano.

### Compilar apuntando al destino

```
SFH_USO_ENDPOINT=https://uso-simulador.tu-subdominio.workers.dev \
SFH_USO_GRUPO="QyF 2027" \
python3 -I val/build.py
```

O dejarlo fijo en `uso.config.json` (no versionado):

```json
{ "endpoint": "https://uso-simulador.tu-subdominio.workers.dev", "grupo": "QyF 2027" }
```

El destino queda escrito en el archivo publicado, a la vista: cualquiera puede leer a dónde se enviaría. Eso es
deliberado.

## Informes sin servidor

Para un curso, el camino más simple es pedir el archivo: cada estudiante aprieta «descargar mi informe» y te entrega
el JSON. Después:

```
python3 -I val/uso_informe.py carpeta_con_los_json
python3 -I val/uso_informe.py carpeta_con_los_json --json
```

Entrega navegadores distintos, sesiones, minutos, medianas, cuántos vuelven otro día y los rankings de fármacos,
condiciones, vistas, acciones y escenarios. Descarta duplicados por identificador, así que da lo mismo si alguien
entrega dos veces.

## Lo que el servidor ve de todas formas

El código del servidor no guarda la dirección IP ni ninguna cabecera, y los ejemplos están escritos para que así sea.
Pero el operador de red sí la ve al recibir la petición: Cloudflare en el primer camino, Google en el segundo. Eso no
lo decide este proyecto. Si te importa reducirlo, el camino de Cloudflare en una cuenta propia te deja bajar los
registros al mínimo en el panel; el camino sin servidor (informes que la gente entrega) lo elimina por completo.

## Marco legal, sin hacer de abogado

No soy abogado y esto no es asesoría legal: confírmalo con tu institución, y si lo usas con estudiantes, con el comité
de ética o el encargado de datos personales que corresponda.

En Chile rige hoy la Ley 19.628. La Ley 21.719, que acerca el estándar al del GDPR y crea la Agencia de Protección de
Datos Personales, entra en vigencia el **15 de octubre de 2027**: la fecha original era el 1 de diciembre de 2026 y la
Ley 21.855, publicada el 23 de noviembre de 2026, la postergó. El módulo implementa desde ya lo que ese estándar pide
para datos seudonimizados, porque el simulador va a seguir existiendo después de esa fecha:

- **Finalidad declarada y acotada**: saber cuántos lo usan y qué partes, nada más.
- **Minimización**: solo contadores; ni un campo de texto libre.
- **Información previa**: el aviso dice qué se envía antes de enviar nada.
- **Consentimiento**: nada sale sin un sí explícito, y el sí se puede retirar.
- **Acceso**: la persona ve el contenido exacto y puede descargarlo.
- **Supresión**: un botón borra lo guardado; en el servidor, borrar la llave del navegador elimina su fila.

Si lo usas dentro de un curso, lo prudente es decirlo en el programa de la asignatura y dejar claro que no incide en
la evaluación. El modo evaluación del simulador guarda los resultados en el navegador del estudiante y **no** viajan
en el resumen de uso.

## Comprobación

```
node val/test_uso.js     # 15 criterios: sin permiso no se envía nada, el resumen no lleva campos fuera de la lista,
                         # ver, dejar de contar y borrar funcionan, y no se duplica el envío del día
```
