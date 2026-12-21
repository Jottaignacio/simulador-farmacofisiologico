# Apps de celular y tablet (Android e iOS)

Las apps llevan dentro **la misma web sellada** que se publica en GitHub Pages y que empaqueta la app de escritorio:
el mismo motor, la misma interfaz y las mismas tablas de datos, sin conexión a internet. No hay una versión aparte
del simulador para teléfonos: la interfaz ya se acomoda al ancho de la pantalla, y la app es esa misma página dentro
de un contenedor nativo ([Capacitor](https://capacitorjs.com)).

Al armarlas, `movil/scripts/web.mjs` comprueba que el motor que entra en la app es exactamente el sellado, y dentro de
la app la página vuelve a verificar su huella al abrirse, como en el navegador.

## Probarlas

Cada cambio que toca la app corre el flujo **«Apps de celular y tablet»** en Actions. Al terminar deja, en la página
de esa ejecución (sección *Artifacts*):

| Artefacto | Qué es |
|---|---|
| `android` | `CHARLIE-<versión>-android-prueba.apk`, para instalar directo en un teléfono o tablet Android |
| `captura-android-telefono`, `captura-android-tablet` | Cómo se ve la app recién abierta en un emulador de teléfono y en uno de tablet |
| `ios` | `CHARLIE-<versión>-ios-simulador.zip` (la app para el simulador de iOS) y las capturas de iPhone y iPad |

El flujo también instala la app en esos emuladores y falla si no abre o si la huella del motor no se verifica.

### En un teléfono o tablet Android

1. Desde el teléfono, abre la ejecución en GitHub (Actions → «Apps de celular y tablet» → la más reciente en verde) y
   descarga el artefacto `android`. Llega como `.zip`: ábrelo y toca el `.apk`.
2. Android pide permiso para instalar apps desde ese origen (el navegador o el gestor de archivos). Acéptalo solo para
   esta instalación.
3. Abre **CHARLIE** desde el cajón de apps.

Es una compilación de prueba, sin firmar para Google Play. Se puede instalar encima de otra de prueba sin perder los
datos; para pasar después a la de Google Play hay que desinstalarla primero.

### En un iPhone o iPad

Apple no deja instalar una app en un iPhone o iPad real sin firmarla con una cuenta de desarrollador, así que la que
arma GitHub sirve solo para el simulador. Hay dos caminos:

- **Con un Mac y Xcode** (gratis): `cd movil && npm ci && npm run ios` abre el proyecto en Xcode. Conecta el iPhone o
  iPad, elige tu Apple ID en *Signing & Capabilities → Team* y pulsa ▶. Con un Apple ID gratuito la app dura 7 días en
  el dispositivo; después se vuelve a instalar igual.
- **Con TestFlight** (cuenta de Apple Developer, de pago anual): se sube la app a App Store Connect y se invita a quien
  la quiera probar por correo. Ver «Publicar» más abajo.

Para mirarla en el simulador de un Mac: descomprime `CHARLIE-<versión>-ios-simulador.zip`, abre el simulador
(Xcode → Open Developer Tool → Simulator) y arrastra `App.app` a la pantalla.

## Qué cambia respecto de la web

Casi nada, y a propósito. `movil/movil.js` es lo único propio de las apps, y hace dos cosas:

- **Guardar planillas y reportes.** Un teléfono no «descarga» archivos como un computador: el archivo se arma en la app
  y se abre la hoja de compartir del sistema, desde donde se guarda en Archivos o Drive, o se envía por correo.
- **Respaldar los datos locales.** Los registros del modo evaluación, los reportes y el tema se guardan igual que en el
  navegador, y además se copian en el almacenamiento propio de la app, que el sistema no vacía aunque falte espacio.
  Se pierden solo al desinstalar la app.

Los enlaces a DOI y fuentes se abren en el navegador del teléfono, no dentro de la app.

## Desarrollo

Requiere Node 24 o más nuevo, Python 3 (para `val/build.py`), Android Studio para Android, y un Mac con Xcode 26 o más
nuevo para iOS.

```
cd movil
npm ci
npm run sync       # arma www/ desde la web sellada y lo copia a los dos proyectos nativos
npm run android    # lo anterior y abre Android Studio
npm run ios        # lo anterior y abre Xcode
node scripts/prueba_puente.mjs     # prueba de movil.js sin teléfono
python3 -I scripts/iconos.py       # vuelve a generar íconos y pantalla de arranque desde desktop/build/icon.png
```

Cualquier cambio en el motor, la interfaz o las tablas llega a las apps con `npm run sync`: no hay nada que copiar a
mano. `movil/www/` se genera y no se versiona.

| Ruta | Qué es |
|---|---|
| `movil/movil.js` | El puente con el teléfono (guardar archivos, respaldo de datos) |
| `movil/scripts/web.mjs` | Arma `www/` desde `dist/web` y verifica la huella del motor |
| `movil/android/`, `movil/ios/` | Los proyectos nativos (Android Studio y Xcode) |
| `movil/capacitor.config.json` | Nombre (CHARLIE) e identificador de la app (`cl.farias.simuladorfarmacofisiologico`, el mismo de escritorio) |
| `.github/workflows/movil.yml` | Compila, instala en emuladores y deja los artefactos |

## Servidor de datos

Las apps traen el mismo botón **Mi cuenta** que la web (`cuenta.js`, `docs/SERVIDOR.md`), contra el mismo proyecto de
Supabase. Para que aparezca, el repositorio tiene que tener las variables `SFH_CUENTA_URL` y `SFH_CUENTA_CLAVE`
(Settings → Secrets and variables → Actions → Variables), las mismas que usa la web: el flujo de las apps las pasa a la
compilación. Sin ellas, la app se arma como antes y no muestra el botón.

- **Sin enlaces que vuelvan a la app.** Se entra con un código de 6 dígitos que llega al correo y se escribe en la
  app, o sin cuenta, así que no hace falta registrar un esquema de enlaces ni tocar las Redirect URLs de Supabase.
  El esquema `cl.farias.simuladorfarmacofisiologico://` queda reservado por si algún día se usan enlaces.
- **Guardado sin conexión.** `cuenta.js` guarda primero en el dispositivo y sube después; en las apps ese guardado
  local queda además respaldado por `movil.js` en el almacenamiento de la app.
- **Claves.** La clave publicable (o `anon`) puede ir en la app; la secreta no, y la compilación se niega a seguir si
  se la pasan.
- **Borrar la cuenta.** Google Play y la App Store exigen que se pueda borrar la cuenta desde la app; el botón de
  privacidad de «Mi cuenta» lo hace con `borrar_mi_cuenta()`.

## Publicar (lo que le toca al autor)

Publicar requiere cuentas a nombre del autor, pagos y aceptar los términos de cada tienda, así que no se hace desde
el repositorio. Lo que el repositorio ya deja listo: íconos, nombre, identificador, versión, la declaración de cifrado
de iOS y la firma de Android desde secretos.

### Google Play

1. Crear la cuenta de Google Play Console (pago único) y aceptar sus términos.
2. Crear la llave de firma una sola vez y **guardarla bien**: sin ella no se puede actualizar la app.
   ```
   keytool -genkeypair -v -keystore charlie.jks -alias charlie -keyalg RSA -keysize 4096 -validity 10000
   ```
3. Cargarla en el repositorio (Settings → Secrets and variables → Actions):
   `CHARLIE_KEYSTORE_B64` (el archivo en base64: `base64 -w0 charlie.jks`), `CHARLIE_KEYSTORE_CLAVE`, `CHARLIE_ALIAS`
   y `CHARLIE_ALIAS_CLAVE`. Con eso, cada etiqueta `v*` deja además `CHARLIE-<versión>-android.aab` en los
   artefactos, y también se puede pedir uno sin etiquetar nada: Actions → «Apps de celular y tablet» → *Run workflow*
   → rama `main`. El `.aab` queda en el artefacto `android` de esa ejecución, y sirve para las subidas de la prueba
   cerrada, que son varias y con el mismo contenido.
4. En la consola: ficha de la app, capturas (las del flujo sirven de base), clasificación de contenido, público
   objetivo, la sección de seguridad de los datos y la URL de la política de privacidad (ver «Privacidad» abajo).
   Subir el `.aab`.
5. Las cuentas personales nuevas tienen que pasar primero por una prueba cerrada con un grupo de testers durante un
   tiempo mínimo antes de poder publicar; la consola dice cuántos y cuánto tiempo.
6. Cada subida necesita un `versionCode` mayor que el anterior: se cambia a mano en `movil/android/app/build.gradle`.
   El `versionName` no se toca: sale de `SELLO.json`, así que la app dice la misma versión que la web.

### App Store

1. Inscribirse en el Apple Developer Program (pago anual) y aceptar sus acuerdos.
2. En un Mac con Xcode: `npm run ios`, elegir el equipo de desarrollo, *Product → Archive* y subir a App Store Connect.
   Desde ahí se puede repartir por TestFlight antes de publicar.
3. En App Store Connect: ficha, capturas de iPhone y de iPad, la URL de la política de privacidad, las respuestas de
   privacidad (ver «Privacidad» abajo) y una URL de soporte.
4. `MARKETING_VERSION` (en Xcode, *General → Version*) tiene que ser solo números (`1.0.0`); el sufijo de candidata
   (`-rc.6`) no se acepta.

Dos puntos de la revisión de Apple que conviene tener a la vista: rechaza apps que son solo un sitio web empaquetado
(CHARLIE funciona sin conexión y no carga nada de internet, que es lo que se espera), y mira con cuidado las apps que
calculan dosis. El aviso de uso docente que ya muestra la app ayuda; vale la pena repetirlo en la descripción de la
ficha.

### Privacidad: lo que piden las dos tiendas

Desde que las apps traen «Mi cuenta», las dos tiendas piden una política de privacidad pública y una declaración de
los datos que la app recoge. El repositorio deja listo lo que es código; los formularios de cada consola los llena el
autor.

- **Política de privacidad:** `privacidad.html`, en la raíz. La compilación la copia a la web, así que queda en
  <https://jottaignacio.github.io/simulador-farmacofisiologico/privacidad.html> la próxima vez que se publique la web (Actions → «Publicar la web en GitHub Pages» → «Run workflow», o
  una etiqueta `v*`). La ventana «Mi cuenta» enlaza a ella, que es lo que pide Google Play dentro de la app.
- **Manifiesto de privacidad de iOS:** `movil/ios/App/App/PrivacyInfo.xcprivacy`, ya incluido en el proyecto de
  Xcode. Declara que no hay rastreo, los datos de abajo y las dos API con motivo que usan los complementos
  (UserDefaults, motivo CA92.1; fechas de archivos, motivo C617.1). El flujo de iOS comprueba que va dentro de la app.

Las respuestas, iguales en las dos consolas y en el manifiesto:

| Dato | Se recoge | Para qué | Unido a la persona | Rastreo |
|---|---|---|---|---|
| Correo | Solo si entra con código | Funcionamiento de la app (iniciar sesión) | Sí | No |
| Identificador de la cuenta | Solo si entra en «Mi cuenta» | Funcionamiento de la app | Sí | No |
| Simulaciones y reportes guardados («otro contenido del usuario») | Solo lo que la persona guarda | Funcionamiento; estadísticas solo si activa el interruptor | Sí | No |

- En Google Play, «Seguridad de los datos»: los datos se cifran en tránsito (HTTPS), se pueden pedir borrar (el botón
  «Borrar mi cuenta» y la misma URL de la política), no se comparten con terceros (Supabase actúa como proveedor del
  servicio, que Google no cuenta como «compartir») y la recogida es opcional, porque el simulador funciona sin cuenta.
  Google pide además una dirección web para pedir el borrado de la cuenta sin la app: es la misma política,
  sección «Tus derechos» (`privacidad.html#borrar`). Promete responder en 30 días, así que alguien tiene que leer el
  correo de contacto de la ficha.
- En App Store Connect, el correo e identificador van como «Información de contacto → Correo» e «Identificadores →
  ID de usuario»; las simulaciones como «Contenido del usuario → Otro contenido del usuario», con «Analítica» además
  de «Funcionalidad de la app».
- **Correo del proyecto:** `charlie.simuladorfarmacofisio@gmail.com`. Está en `privacidad.html` como vía de contacto
  y para ejercer derechos, con un plazo declarado de 30 días. **Hay que ponerlo también** en la ficha de App Store
  Connect (App Information → Privacy Policy URL y el contacto de soporte) y de Google Play Console (Store listing →
  Contacto por correo, y Data safety → Privacy policy). Las dos tiendas rechazan la ficha si el contacto no responde,
  así que conviene revisar esa bandeja.
- Si algún día se activa el resumen de uso (`SFH_USO_ENDPOINT`), hay que sumarlo a la política, al manifiesto y a
  las dos consolas antes de publicar esa versión.
