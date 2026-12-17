# Subir la app a un servidor: cuentas, datos y estadísticas

Cierra los puntos 2, 3, 5, 6, 7 y 8 de la lista «Pendientes antes de subir la app a un servidor» del proyecto.
Lo que aquí se decide: **la app guarda simulaciones y reportes con un código aleatorio, nunca con el correo**, y
solo entran en las estadísticas las simulaciones de quien lo aceptó.

El esquema está en `servidor/esquema.sql` y su prueba en `servidor/prueba_rls.sql`. El cliente de la web es
`cuenta.js` y su prueba `val/test_cuenta.js` (y `val/test_cuenta_pagina.js` en el navegador).

## Por qué Supabase

- **Va aparte del motor.** El simulador sigue siendo un archivo autocontenido que calcula todo en el navegador;
  el servidor solo guarda lo que la persona decide guardar. Si el servidor se cae, la app sigue funcionando y
  lo guardado espera en el dispositivo.
- **Una sola puerta para la web y las apps.** Es PostgreSQL con una API REST y un servicio de inicio de sesión.
  La web, la app de escritorio y las futuras apps de celular y tableta hablan con la misma URL y la misma clave
  pública; la seguridad la pone la base de datos (seguridad por fila), no cada app.
- **Plan gratuito suficiente para un curso:** 500 MB por proyecto, y una simulación ocupa unos pocos kB.
- **Se puede llevar a otro lado.** Es PostgreSQL estándar: el esquema y los datos se exportan con `pg_dump`.

Lo que hay que saber del plan gratuito: **el proyecto se pausa tras una semana sin actividad**, y el correo que
trae Supabase de serie solo llega a los miembros del equipo del proyecto y a razón de unos pocos por hora. Lo
primero lo evita el flujo «Latido del servidor de cuentas» (sección 2b); lo segundo, con un servicio de correo propio (paso 4 de la
lista de abajo).

## 1. Crear el proyecto (lo hace Ignacio)

Abrir la cuenta, aceptar los términos de Supabase y guardar las contraseñas le corresponde al dueño del proyecto;
no se hace desde una sesión de Claude. Son unos 20 minutos:

1. **Cuenta y proyecto.** Entra a <https://supabase.com>, crea la cuenta y un proyecto nuevo en la región
   **São Paulo** (la más cercana a Chile). Guarda la contraseña de la base de datos en tu gestor de contraseñas:
   no se vuelve a mostrar y no se la pases a nadie.
2. **Esquema.** En **SQL Editor → New query**, pega `servidor/esquema.sql` completo y ejecútalo (ver sección 2).
3. **Inicio de sesión.** En **Authentication → Sign In / Providers**: deja activo *Email*, activa
   *Allow anonymous sign-ins* (para «Entrar sin cuenta») y, en *Email*, deja activado *Confirm email*.
4. **Correo propio, y después el código en el correo.** Desde el 3 de junio de 2026, Supabase no deja editar
   las plantillas de correo en los proyectos gratuitos nuevos mientras usan su correo de serie, y ese correo además
   solo llega a los miembros del equipo del proyecto. Por eso el correo propio va primero:

   - **Sin dominio propio: un Gmail dedicado a CHARLIE.** En la cuenta de Google, *Seguridad*: activa la
     verificación en 2 pasos y crea una *contraseña de aplicación* llamada «Supabase» (16 letras, se muestra una
     vez). En **Authentication → Emails → SMTP Settings**, activa *Enable custom SMTP* con remitente y usuario = ese
     Gmail, nombre «CHARLIE», servidor `smtp.gmail.com`, puerto `587` y contraseña = la de aplicación. Gmail admite
     unos 500 correos al día.
   - **Con dominio propio: Brevo** (plan gratuito). Verifica el dominio en Brevo, genera una *clave SMTP* y úsala
     con servidor `smtp-relay.brevo.com`, puerto 587 y usuario = tu correo de Brevo.

   La contraseña de aplicación o la clave SMTP se pegan solo en el panel de Supabase.

   Con el correo propio conectado, **Authentication → Emails → Templates** ya se puede editar. La app no usa
   enlaces mágicos sino un código de 6 dígitos, así que cambia las dos plantillas *Magic link* y *Confirm signup*
   para que digan el código; sin esto el correo trae solo un enlace y la app no tiene qué escribir:

   ```
   <h2>Tu código para CHARLIE</h2>
   <p>Escribe este código en la app: <b>{{ .Token }}</b></p>
   <p>Vence en una hora. Si no lo pediste, ignora este correo.</p>
   ```
5. **Límites.** En **Authentication → Rate Limits**: un curso entero suele salir a internet por una sola IP, y el
   límite de inicios sin cuenta viene en 30 por hora por IP. Súbelo antes de una clase (por ejemplo a 150).
6. **URL del sitio.** En **Authentication → URL Configuration**, pon como *Site URL* la dirección de la web
   publicada (la de GitHub Pages).
7. **Las dos cosas que van en la app.** En **Project Settings → API Keys** copia:
   - la **URL del proyecto** (`https://xxxx.supabase.co`), y
   - la **clave publicable** (`sb_publishable_…`) o, si tu proyecto solo muestra las antiguas, la `anon`.

   Ninguna de las dos es secreta: viajan dentro de la web y de las apps. Las que **nunca** van en la app ni en
   un chat son la clave secreta (`sb_secret_…`) y la `service_role`: saltan la seguridad por fila. La
   compilación rechaza cualquiera de ellas aunque se ponga por error.
8. **Pásalas a la web.** En GitHub: **Settings → Secrets and variables → Actions → Variables → New repository
   variable**, crea `SFH_CUENTA_URL` (la URL) y `SFH_CUENTA_CLAVE` (la clave publicable). Son *Variables*, no
   *Secrets*, justamente porque son públicas. La próxima publicación de la web ya trae el botón «Mi cuenta».
   Para probar en tu equipo sin tocar GitHub, crea `cuenta.config.json` en la raíz (está en `.gitignore`):

   ```json
   { "url": "https://xxxx.supabase.co", "clave": "sb_publishable_..." }
   ```

Mientras esas variables no existan, la web se compila igual que antes y no muestra el botón.

## 2. Cargar el esquema

En el panel: **SQL Editor → New query**, pega el contenido de `servidor/esquema.sql` y ejecútalo. Es idempotente:
se puede volver a ejecutar sin romper nada, por ejemplo al actualizarlo.

Deja creado:

- `public.perfiles`: la única tabla que une la cuenta con su código aleatorio, más el interruptor `comparte`,
  que **nace apagado**.
- `public.simulaciones` y `public.reportes`: solo el código, nunca el correo ni el id de la cuenta. El código y
  el consentimiento los pone el servidor al insertar: una app no puede guardar con el código de otra persona
  ni marcar como compartido lo que su dueño no aceptó compartir.
- Seguridad por fila en las tres, de modo que cada persona ve y escribe solo lo suyo.
- Los permisos de la API sobre las tres tablas, dados de forma explícita: desde el 30 de mayo de 2026 Supabase ya
  no los da solo a las tablas nuevas. La sesión iniciada recibe solo lo que la app usa, y sin sesión no hay ninguno.
  Si un proyecto cargó una versión anterior del esquema, basta con volver a ejecutarlo.
- Un disparador que crea el perfil al registrarse, para que nadie quede sin código.
- El esquema `analisis`, con dos vistas que traen solo el código y los datos, y solo de quien aceptó compartir.
  La app no puede leerlas; se consultan desde el editor SQL del proyecto.
- `exportar_mis_datos()`, `borrar_mis_datos()` y `borrar_mi_cuenta()`, detrás de los botones de la pantalla
  «Privacidad y datos». Solo las puede llamar una sesión iniciada.

## 2b. Que el plan gratuito no pause el proyecto

El flujo `.github/workflows/latido.yml` llama cada tres días a `latido()`, una función del esquema que solo devuelve
la hora del servidor y no abre ninguna tabla. Usa las variables `SFH_CUENTA_URL` y `SFH_CUENTA_CLAVE` que ya tiene la
publicación, así que no hay nada más que configurar en GitHub.

Si el esquema se cargó antes de que existiera la función, basta con pegar esto en el editor SQL de Supabase y pulsar
«Run» (o volver a ejecutar `servidor/esquema.sql` completo):

```sql
create or replace function public.latido()
returns timestamptz
language sql
stable
security invoker
set search_path = pg_catalog, pg_temp
as $$ select now() $$;

revoke all on function public.latido() from public;
grant execute on function public.latido() to anon, authenticated;
```

Para comprobarlo: Actions → «Latido del servidor de cuentas» → «Run workflow». Debe terminar en verde y mostrar la
hora del servidor. Si sale en rojo con «no tiene la función latido()», falta el bloque de arriba.

GitHub apaga los flujos programados de un repositorio público que pasa 60 días sin cambios y avisa por correo; se
vuelve a encender en esa misma página con «Enable workflow». Si aun así el proyecto se pausa, Supabase avisa por
correo y se reanuda desde el panel con «Resume project», con los datos intactos.

## 3. Comprobar que la seguridad por fila funciona

La prueba levanta un remedo del esquema `auth` de Supabase, carga el esquema y comprueba 27 controles: que cada
cuenta nace con su código y sin consentimiento, que nadie ve ni escribe lo de otra persona, que quien entra sin
cuenta queda igual de protegido, que la app tiene los permisos que usa y nadie puede cambiar su código, que el latido responde sin sesión y no abre nada más, que el servidor pone el código y el consentimiento, que exportar, borrar los datos
y borrar la cuenta hacen lo que dicen y solo con lo propio, que la vista de análisis solo trae lo compartido y no
expone el correo, y que sin sesión no se ve ninguna fila.

Contra un PostgreSQL local (no toca el proyecto real):

```
psql -v ON_ERROR_STOP=1 -f servidor/prueba_rls.sql postgres
```

Termina con `RESULTADO: todos los controles aprobados`.

Contra el proyecto real conviene en cambio una comprobación a mano, con dos cuentas de prueba: iniciar sesión con
una, guardar una simulación, iniciar con la otra y verificar que no aparece. Después, borrar las dos cuentas con
el botón «Borrar mi cuenta».

## 4. Qué hace la app

- **Guardado local primero.** La simulación se guarda en el dispositivo y se sincroniza cuando hay conexión. Así
  la app sirve sin red y el servidor nunca es el único lugar donde está el trabajo de alguien.
- **Sin contraseñas.** Se entra con un código de un solo uso que llega al correo; la app no guarda ni pide
  contraseñas.
- **Entrar sin cuenta.** El inicio anónimo de Supabase entrega una sesión sin correo. Esa persona queda cubierta
  por las mismas políticas, y al no haber correo no hay nada que cruzar con su código. A cambio, pierde sus
  simulaciones si borra los datos del navegador o cambia de equipo: la pantalla de inicio lo advierte.
- **Compartir es opcional y reversible.** El interruptor nace apagado. Al encenderlo, las simulaciones y los
  reportes nuevos entran en las estadísticas; al apagarlo, dejan de entrar.
- **Reportes.** Lo que se reporta con el botón de reportes del simulador también se guarda en la cuenta, si hay
  una sesión iniciada.
- **El motor no cambia.** Lo que se guarda es el escenario (paciente y régimen) y un resumen de resultados; al
  abrir una simulación guardada, el motor la vuelve a calcular.

La app de escritorio (Electron) usa el mismo `cuenta.js`. Falta probarla contra un proyecto real: sirve desde un
origen propio (`sfh://`) y hay que confirmar que Supabase le responde sin bloqueo de origen cruzado.

## 5. Apps de celular y tableta

Las apps usan **el mismo proyecto**: la misma URL y la misma clave publicable. No hace falta nada nuevo en el
servidor. Dos caminos:

- **Envolver la web (Capacitor).** Se empaqueta `dist/web` tal cual y `cuenta.js` funciona sin cambios, con el
  almacenamiento del dispositivo como guardado local. Es el camino corto y mantiene una sola interfaz.
- **App nativa con el SDK de Supabase** (Swift, Kotlin o Flutter). Tiene que respetar este contrato, que es el
  mismo que usa `cuenta.js`:
  - Entrar con código: `signInWithOtp(email)` y luego `verifyOtp(email, token, type: email)`. Entrar sin
    cuenta: `signInAnonymously()`.
  - Tablas `simulaciones` (id, titulo, version_motor, escenario, resultados, creado_en), `reportes`
    (id, simulacion, tipo, texto, evidencia, creado_en) y `perfiles` (codigo, comparte). La app **no** manda
    `codigo` ni `comparte` al insertar: los pone el servidor.
  - El `id` lo genera la app (UUID) antes de guardar en el dispositivo, y se sube con
    `on_conflict=id` e `ignore-duplicates`, de modo que reintentar una subida nunca duplica.
  - `escenario` va en el formato `v: 1` que arma `ctaEscenario()` en `ui.js`, para que una simulación guardada
    en el celular se abra en la web y al revés.
  - Privacidad: `rpc('exportar_mis_datos')`, `rpc('borrar_mis_datos')` y `rpc('borrar_mi_cuenta')`.
  - Las tiendas exigen poder borrar la cuenta desde la app; `borrar_mi_cuenta()` lo cubre.

## 6. Lo que este diseño no resuelve

Quien administra el proyecto puede unir `perfiles.codigo` con `auth.users.email`. Eso hace que los datos sean
**seudonimizados, no anónimos**, y que sigan siendo datos personales. Decirlo así en la pantalla de privacidad es
parte del trato: prometer anonimato sería falso. La única vía realmente anónima es entrar sin cuenta.

Por lo mismo, lo que se publique a partir de estos datos (Zenodo, un artículo, una presentación) va **agregado**,
nunca como filas individuales.

## 7. Ley 21.719

Al 15 de diciembre de 2026, la entrada en vigencia de la Ley 21.719 **quedó postergada al 15 de octubre de 2027**
por la Ley 21.855, publicada el 23 de noviembre de 2026; la misma ley amplía de tres a cinco los integrantes del
consejo de la Agencia de Protección de Datos Personales. Mientras tanto rige la Ley 19.628 en su forma anterior.

Eso da plazo, no permiso: el diseño de arriba (consentimiento explícito y apagado por defecto, exportar, borrar,
seudonimización declarada, mínimo de datos) ya apunta a lo que la ley va a exigir, y conviene mantenerlo. Antes de
publicar, verifica que la fecha siga en pie: hubo un primer intento de postergación hasta diciembre de 2027 que
terminó acotado al 15 de octubre, así que el calendario puede volver a moverse.

## 8. Antes de abrir el registro

- [x] Aviso visible «No ingreses datos de pacientes reales» en la pantalla de cuenta, que es donde se entra y se
      guarda.
- [x] Texto de consentimiento que diga qué se comparte, con quién y para qué.
- [ ] Botones de exportar y borrar probados de punta a punta contra el proyecto real, con la confirmación de
      borrado (están probados contra un servidor simulado).
- [ ] Correo propio y plantillas configurados (paso 4), y un código recibido en una cuenta que no sea del equipo del proyecto.
- [ ] La app de escritorio probada contra el proyecto real.
- [ ] Atribución de BodyParts3D (CC BY 4.0) visible en la vista anatómica.
- [ ] Nada de Stabilis reproducido: la app usa su propia tabla de compatibilidad y solo enlaza al sitio.
