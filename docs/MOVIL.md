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

Cuando la web sume inicio de sesión y guardado en el servidor (`docs/SERVIDOR.md`), las apps lo heredan al volver a
armarlas, porque usan la misma interfaz. Lo único propio de las apps que quedará por hacer en ese momento:

1. **Los enlaces de los correos de inicio de sesión.** Si se entra con enlace por correo o se confirma la cuenta por
   correo, ese enlace tiene que volver a la app y no al navegador. La app ya tiene reservado el esquema
   `cl.farias.simuladorfarmacofisiologico://` (en `android/app/src/main/res/values/strings.xml`). Falta agregar
   `cl.farias.simuladorfarmacofisiologico://auth` en Supabase → Authentication → URL Configuration → Redirect URLs,
   declarar el esquema en Android (`intent-filter` en `AndroidManifest.xml`) e iOS (`CFBundleURLTypes` en
   `Info.plist`), y agregar `@capacitor/app` para recibir el enlace. El inicio sin cuenta y el inicio con contraseña
   no necesitan nada de esto.
2. **Los datos guardados sin conexión.** `docs/SERVIDOR.md` pide guardar primero en el dispositivo y sincronizar
   después. En las apps ese «primero en el dispositivo» ya queda respaldado por `movil.js`.

La clave `anon` de Supabase puede ir en la app; la `service_role` no, igual que en la web.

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
   y `CHARLIE_ALIAS_CLAVE`. Con eso, cada etiqueta `v*` deja además `CHARLIE-<versión>-android.aab` en los artefactos.
4. En la consola: ficha de la app, capturas (las del flujo sirven de base), clasificación de contenido, público
   objetivo, la sección de seguridad de los datos y una URL con la política de privacidad. Subir el `.aab`.
5. Las cuentas personales nuevas tienen que pasar primero por una prueba cerrada con un grupo de testers durante un
   tiempo mínimo antes de poder publicar; la consola dice cuántos y cuánto tiempo.
6. Cada subida necesita un `versionCode` mayor que el anterior: se cambia en `movil/android/app/build.gradle`, junto
   con `versionName`.

### App Store

1. Inscribirse en el Apple Developer Program (pago anual) y aceptar sus acuerdos.
2. En un Mac con Xcode: `npm run ios`, elegir el equipo de desarrollo, *Product → Archive* y subir a App Store Connect.
   Desde ahí se puede repartir por TestFlight antes de publicar.
3. En App Store Connect: ficha, capturas de iPhone y de iPad, privacidad («Datos no recopilados» mientras la app no
   tenga servidor) y una URL de soporte.
4. `MARKETING_VERSION` (en Xcode, *General → Version*) tiene que ser solo números (`1.0.0`); el sufijo de candidata
   (`-rc.6`) no se acepta.

Dos puntos de la revisión de Apple que conviene tener a la vista: rechaza apps que son solo un sitio web empaquetado
(CHARLIE funciona sin conexión y no carga nada de internet, que es lo que se espera), y mira con cuidado las apps que
calculan dosis. El aviso de uso docente que ya muestra la app ayuda; vale la pena repetirlo en la descripción de la
ficha.
