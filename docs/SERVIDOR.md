# Subir la app a un servidor: cuentas, datos y estadísticas

Cierra los puntos 2, 3, 5, 6, 7 y 8 de la lista «Pendientes antes de subir la app a un servidor» del proyecto.
Lo que aquí se decide: **la app guarda simulaciones y reportes con un código aleatorio, nunca con el correo**, y
solo entran en las estadísticas las simulaciones de quien lo aceptó.

El esquema está en `servidor/esquema.sql` y su prueba en `servidor/prueba_rls.sql`.

## 1. Crear el proyecto en Supabase

Esto necesita tu cuenta; no se puede hacer desde la sesión de Claude.

1. Entra a <https://supabase.com>, crea un proyecto y elige la región más cercana (São Paulo es la más cercana a Chile).
2. Guarda la contraseña de la base de datos que te muestra: no se vuelve a mostrar.
3. Anota de **Project Settings → API** la URL del proyecto y la clave `anon`. Esas dos van en la app.
   La clave `service_role` **no va en la app**: salta la seguridad por fila y sirve solo desde un servidor tuyo.

Del plan gratuito conviene saber dos cosas: 500 MB por proyecto, y **el proyecto se pausa tras una semana sin
actividad**. Con el tamaño de una simulación (unos pocos kB de JSON) el límite no es problema. Para la pausa hay
dos caminos: aceptarla y reanudar el proyecto a mano desde el panel cuando vuelva a usarse, o programar un ping
semanal. Si eliges el ping, que sea una consulta trivial autenticada; no uses la clave `service_role` para eso.

## 2. Cargar el esquema

En el panel: **SQL Editor → New query**, pega el contenido de `servidor/esquema.sql` y ejecútalo. Es idempotente:
se puede volver a ejecutar sin romper nada.

Deja creado:

- `public.perfiles`: la única tabla que une la cuenta con su código aleatorio, más el interruptor `comparte`,
  que **nace apagado**.
- `public.simulaciones` y `public.reportes`: solo el código, nunca el correo ni el id de la cuenta.
- Seguridad por fila en las tres, de modo que cada persona ve y escribe solo lo suyo.
- Un disparador que crea el perfil al registrarse, para que nadie quede sin código.
- El esquema `analisis`, con dos vistas que traen solo el código y los datos, y solo de quien aceptó compartir.
  La app no puede leerlas; se consultan desde el editor SQL del proyecto.
- `exportar_mis_datos()` y `borrar_mis_datos()`, detrás de los botones de la pantalla «Privacidad y datos».

## 3. Comprobar que la seguridad por fila funciona

La prueba levanta un remedo del esquema `auth` de Supabase, carga el esquema y comprueba 16 controles: que cada
cuenta nace con su código y sin consentimiento, que nadie ve ni escribe lo de otra persona, que quien entra sin
cuenta queda igual de protegido, que exportar y borrar hacen lo que dicen, que la vista de análisis solo trae lo
compartido y no expone el correo, y que sin sesión no se ve ninguna fila.

Contra un PostgreSQL local (no toca el proyecto real):

```
psql -v ON_ERROR_STOP=1 -f servidor/prueba_rls.sql postgres
```

Termina con `RESULTADO: todos los controles aprobados`.

Contra el proyecto real conviene en cambio una comprobación a mano, con dos cuentas de prueba: iniciar sesión con
una, guardar una simulación, iniciar con la otra y verificar que no aparece. Después, borrar las dos cuentas.

## 4. Qué hace la app

- **Guardado local primero.** La simulación se guarda en el dispositivo y se sincroniza cuando hay conexión. Así
  la app sirve sin red y el servidor nunca es el único lugar donde está el trabajo de alguien.
- **Entrar sin cuenta.** El inicio anónimo de Supabase entrega una sesión sin correo. Esa persona queda cubierta
  por las mismas políticas, y al no haber correo no hay nada que cruzar con su código. A cambio, pierde sus
  simulaciones si borra la app o cambia de teléfono: la pantalla de inicio lo advierte.
- **Compartir es opcional y reversible.** El interruptor nace apagado. Al encenderlo, las simulaciones y los
  reportes nuevos entran en las estadísticas; al apagarlo, dejan de entrar.

## 5. Lo que este diseño no resuelve

Quien administra el proyecto puede unir `perfiles.codigo` con `auth.users.email`. Eso hace que los datos sean
**seudonimizados, no anónimos**, y que sigan siendo datos personales. Decirlo así en la pantalla de privacidad es
parte del trato: prometer anonimato sería falso. La única vía realmente anónima es entrar sin cuenta.

Por lo mismo, lo que se publique a partir de estos datos (Zenodo, un artículo, una presentación) va **agregado**,
nunca como filas individuales.

## 6. Ley 21.719

Al 15 de diciembre de 2026, la entrada en vigencia de la Ley 21.719 **quedó postergada al 15 de octubre de 2027**
por la Ley 21.855, publicada el 23 de noviembre de 2026; la misma ley amplía de tres a cinco los integrantes del
consejo de la Agencia de Protección de Datos Personales. Mientras tanto rige la Ley 19.628 en su forma anterior.

Eso da plazo, no permiso: el diseño de arriba (consentimiento explícito y apagado por defecto, exportar, borrar,
seudonimización declarada, mínimo de datos) ya apunta a lo que la ley va a exigir, y conviene mantenerlo. Antes de
publicar, verifica que la fecha siga en pie: hubo un primer intento de postergación hasta diciembre de 2027 que
terminó acotado al 15 de octubre, así que el calendario puede volver a moverse.

## 7. Antes de abrir el registro

- [ ] Aviso visible «No ingreses datos de pacientes reales» en la pantalla de inicio y en la de guardado.
- [ ] Texto de consentimiento que diga qué se comparte, con quién y para qué.
- [ ] Botones de exportar y borrar probados de punta a punta, con la confirmación de borrado.
- [ ] Atribución de BodyParts3D (CC BY 4.0) visible en la vista anatómica.
- [ ] Nada de Stabilis reproducido: la app usa su propia tabla de compatibilidad y solo enlaza al sitio.
