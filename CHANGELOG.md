# Cambios

## 1.0.0-rc.8 (candidata, sin publicar)

**El motor de simulación cambia**: la absorción oral de la metformina, el volumen central de meropenem frente a un
bolo, la formación de metabolitos, el Vss informado con hipoalbuminemia y el punto de partida de los inductores en uso
crónico. La huella del motor pasa a `c2bbec344c32` y la del sello a `2fdfdcf2fc26`. Por eso la versión sube a rc.8: la
1.0.0-rc.7 está publicada y archivada en Zenodo con el motor `4c6e5482f98b`, y dos árboles con resultados numéricos
distintos no pueden llevar el mismo número.

### Metformina: el peak oral llegaba demasiado pronto

La batería 29 dejaba tres filas de Tmax de metformina fuera del factor de dos: el motor predecía **0,9 h** y la ficha
FDA da **2,64–2,75 h** en ayunas (DailyMed, sección 12.3, tabla 4), en sanos jóvenes, en adultos mayores y con 500 mg.
La causa estaba en cómo entraba la dosis: la ficha del motor usaba `ka` 0,6 sin retardo ni cadena de tránsito, así que
la absorción empieza en su máximo en el minuto cero y el peak plasmático cae antes de la hora.
[Tucker 1981](https://doi.org/10.1111/j.1365-2125.1981.tb01206.x) describe lo contrario por deconvolución: tras un
retardo corto, la dosis disponible se absorbe a ritmo exponencial a lo largo de unas 6 h, con el peak cerca de las 2 h;
y [Graham 2011](https://doi.org/10.2165/11534750-000000000-00000) recuerda que la absorción es intestinal y mediada
por transportadores de cationes, no difusión pasiva. La ficha pasa a `ntr` 2, `tlag` 0,5 h y `ka` 1,0, con F, Vd y t½
sin tocar. Tmax queda en **2,48 h**; la Cmax de 850 mg se mueve de 1,534 a 1,531 mg/L (observada 1,6) y el AUC no
cambia, así que ningún cociente de interacción se mueve.

### Morfina endovenosa: la t½ que se comparaba no era la del motor

La otra predicción que quedaba fuera no era un error del motor. Las **15,1 h** de
[Hasselström 1993](https://doi.org/10.2165/00003088-199324040-00007) son, según su propio resumen, «a slowly declining
terminal phase» medida con muestreo de 72 h y atribuida al ciclo enterohepático, mientras el motor simula la fase β:
la otra fila endovenosa, [Stanski 1978](https://doi.org/10.1002/cpt197824152) con t½β de 2,9 h, ya caía dentro. Las
filas de `datos/pk_observada.json` pueden ahora declarar en `no_comparable` las métricas que miden algo distinto de lo
que el motor produce, **cada una con su motivo**, y la batería 29 las deja fuera del contraste con ese motivo a la
vista. Para que el campo no sirva para tapar una predicción mala, la batería 25 exige que nombre una métrica que la
fila realmente trae y que traiga su explicación, y el control de la línea de base de la batería 29 cuenta las
declaradas junto con las comparaciones: una comparación solo puede salir de la cuenta declarándola y diciendo por qué.

Con las dos cosas, el contraste pasa de **62/67** a **65/66** dentro del factor de dos.

### Meropenem: el músculo se fundía en el volumen central y borraba la fase de distribución

La Cmax de meropenem 1 g en bolo de 5 minutos era la última fuera del factor de dos: **45,8 frente a 112 mg/L** de la
ficha FDA, mientras el mismo gramo en infusión de 30 minutos sí caía dentro. La causa no era el aclaramiento ni el Vd
de la ficha, sino el criterio con que el solucionador funde tejidos en el volumen central, que compara la velocidad de
equilibrio del tejido con un umbral fijo de 4 por hora y no con la duración de la dosis. Cuatro por hora es equilibrar
con una semivida de unos 10 minutos, y con los Kp de meropenem el músculo queda en 5,14 por hora: 28 L que entraban en
el volumen central y repartían de entrada el peak de un bolo de 5 minutos en los 21 L del Vss.

Las fichas pueden ahora declarar en `lento` los tejidos que no se funden aunque el criterio los dé por rápidos, y
meropenem declara `lento: ['musculo']`. El apoyo no es que la prueba pase: los 112 mg/L implican un volumen inicial de
unos 8,9 L en el adulto sano, [Pařízková 2021](https://doi.org/10.1186/s13054-021-03680-9) (PubMed, PMID 34274013) mide
un volumen central de 14,9 ± 3,5 L con sobrecarga de fluidos y 13,5 ± 4,1 L sin ella en críticos, y
[De Sutter 2023](https://doi.org/10.1124/dmd.122.001129) (PubMed, PMID 36639242) trata el músculo como cámara propia en
los betalactámicos. El volumen central del modelo pasa de 21,0 a **9,9 L** en el sano, y queda en 11,9 L en sepsis y
14,7 L en shock séptico. La Cmax del bolo sube a **69,9 mg/L** (razón 1,60) y la de la infusión de 30 minutos a 44,8
frente a 49 (razón 1,09). El AUC de 24 h se mueve de 205,78 a 205,66, un 0,06 %: cambia el reparto del peak, no la
exposición.

El volumen total en las condiciones del paciente ya concordaba y sigue igual: con sepsis el motor da un Vss de 26,3 L
frente a los 23,7 L de [Jaruratanasirikul 2015](https://doi.org/10.1128/AAC.04166-14) (PubMed, PMID 25753628) en sepsis
grave y shock séptico temprano, y con shock séptico 33,6 L frente a los 33,0 L a 73 kg de
[Ulldemolins 2015](https://doi.org/10.1128/AAC.00712-15) (PubMed, PMID 26124172) en shock séptico con depuración
extracorpórea continua.

El criterio general sigue en 4 por hora. Subirlo para todos sería más coherente con el propio motor, que usa 40 en los
gases porque es lo que equivale a equilibrar dentro de un paso de integración, pero mueve el perfil de 31 de los 92
fármacos con umbral 8 y de 41 con umbral 40, así que queda como decisión de calibración aparte.

Con el arreglo, el contraste llega a **66/66** dentro del factor de dos (Cmax 24/24, Tmax 20/20, t½ 22/22). La huella
de regresión `val/huella.json` se regenera con los tres cambios previstos: la Cmax y el AUC de metformina y la Cmax de
meropenem.

### La tabla de concentraciones de referencia estaba inerte y la página la recalculaba entera en cada arranque

El motor guarda, en el bloque `CREF_PRE` de `engine.js`, la concentración máxima de un ciclo de 72 h de cada fármaco
en el paciente estándar de 70 kg: es lo que `initCref()` usa para normalizar las curvas y los índices de la interfaz.
La tabla viene con una huella `fp` que la invalida si cambia cualquier parámetro de cualquier ficha, y entonces
`initCref()` la recalcula sola, con 77 simulaciones, antes de que la página muestre nada.

Esa invalidación llevaba tiempo activa sin que se notara. La huella guardada era `5g39b0.89.0.025`, de cuando el
vademécum tenía **89 fármacos**, y la viva es `1fjwh5l.92.0.025`: la tabla no se leía desde hacía tres fármacos, así
que cada arranque pagaba el cálculo completo. Aquí no se leía mal, se descartaba, que es justo lo que la huella debe
hacer; lo que faltaba era regenerarla. El comentario del propio bloque nombra un `val/gen_cref.js` que el repositorio
no traía, de modo que nadie podía regenerarla.

Ese generador se añade. No duplica el cálculo: vacía el bloque, corre el `initCref()` del propio motor y guarda lo que
el motor calcularía en vivo, de manera que la tabla no puede desviarse de la implementación. Después vuelve a cargar
el archivo escrito y comprueba las dos cosas de las que depende el camino rápido, que la huella guardada coincida con
la viva y que los 92 fármacos tengan su entrada; si alguna falla, no da el archivo por bueno.

Para que no vuelva a envejecer en silencio, ese mismo comprobador entra en la suite como **batería 30**
(`node val/gen_cref.js --comprobar`, que no escribe nada): si alguien toca una ficha y no regenera la tabla, la
batería falla y dice qué correr. Probada contra el `engine.js` anterior, nombra la huella vieja y los tres fármacos
sin entrada, que es exactamente el estado que esta entrada arregla. La suite pasa de 31 a 32 corridas.

Ningún resultado del simulador cambia, y se comprobó midiendo: cargar el motor con la tabla y cargarlo con la tabla
vaciada dan los mismos `_cref`, `_cmax` y φ para los 92 fármacos, byte a byte. El control H de la batería 1 no mueve
ninguna de sus 92 filas, así que `val/huella.json` queda igual. Lo que cambia es el tiempo de arranque: en esta
máquina, **5,2 s de cálculo pasan a 2 ms de lectura**, y el bloque crece 160 bytes.

Como `engine.js` cambia de bytes, la `huellaMotor` del sello se mueve aunque el motor no prediga nada distinto. La
rc.8 todavía no está publicada, así que las huellas de esta misma entrada se actualizan en vez de abrir otra versión.

### Auditoría del solucionador (2026-12-21)

Revisión del bucle de integración de `simulate1`, de la retroalimentación de `simulate` y de la tabla de referencia.
Salieron tres errores del motor, un hueco en la batería 30 y tres puntos donde el cálculo se repetía sin necesidad.

**Formación de metabolitos: se formaba según la concentración del inicio del paso.** La velocidad de formación era
CL·C con la concentración del original al comenzar el paso, mientras el original se integra de forma exacta dentro del
paso (exponencial, con subpasos de distribución). Las dos cosas no coincidían: cuando el original cae rápido desde el
volumen central, se formaba más metabolito del que el original perdía, y no se conservaba la masa. Ahora el original
registra la masa que eliminó de verdad en el paso y esa masa se reparte por la fracción del aclaramiento de cada vía;
el original va antes en la lista, así que el dato ya está cuando se avanza el metabolito. El error dependía del paso de
integración, que es como se ve: con el paso dividido por cuatro, la Cmax de la morfina-6-glucurónido cambiaba
**0,66 %** con la regla anterior y cambia **0,001 %** con la nueva; el peor de los diez metabolitos queda en 0,026 %
(fluoxetina). En las curvas, la Cmax de los metabolitos se mueve hasta un 0,9 % (morfina-6-glucurónido) y su AUC hasta
un 0,15 % (norketamina en cirrosis). El original no
cambia, y tampoco la huella de regresión de la batería 1 (control H), que mide originales.

**Hipoalbuminemia: el Vss informado era el de la albúmina normal.** Con unión de 80 % o más y albúmina bajo 3,9 g/dL,
`buildComps` agranda los Kp por el aumento de fracción libre y vuelve a decidir qué tejidos se funden en el volumen
central. La curva usaba los Kp nuevos, pero `pb.Vss` quedaba con los viejos, y de ahí salían el Vss de la tabla de
distribución, la t½ del modelo y la «verdad» del paciente oculto del panel de TDM. Con albúmina bajo 2,5 g/dL quedaban
**alrededor de un 28 % bajos** en los 37 fármacos afectados (sertralina: 980 L informados frente a 1364 L simulados). Se
recalcula después de la corrección, y el Vss de referencia por peso se escala igual, para que la alerta de composición
corporal siga midiendo solo la composición. Ninguna curva cambia. De paso, el criterio para fundir un tejido en el
volumen central pasa a ser una sola función, `esRapido`, para `pbpkOf` y para esta corrección: la corrección lo
repetía a mano, con el umbral fijo de 4 por hora y sin mirar `lento`, así que un fármaco muy unido que declarara
`lento` (o un gas) habría cambiado de estructura al bajar la albúmina. Hoy no hay ninguno, así que eso no cambia
números.

**Inductores en uso crónico: partían de la inducción máxima.** En modo crónico la enzima arrancaba en el máximo de la
ficha (`ind`), y no en el estado al que tiende la ecuación de recambio, que depende de la concentración. Además, la
fase previa empieza con el cuerpo vacío, así que durante ella la enzima seguía a concentraciones bajas y caía antes de
la hora 0. Las dos cosas se corregían dentro de la ventana observada, con la constante de 72 h: en un régimen que debía
estar en estado estacionario, el AUC diario del midazolam con rifampicina 600 mg/24 h subía **6,3 % en 10 días**. Ahora
el estado inicial se calcula con `indEstable()`: se simulan solo las líneas crónicas del inductor durante su intervalo,
ya en estado estacionario, y se promedia la ecuación de recambio, que con 72 h frente al intervalo es lo que alcanza la
enzima. Durante la fase previa la enzima queda fija en ese valor. La deriva baja a **0,5 %**, y lo que queda viene de
que la propia rifampicina no termina de estabilizarse en la fase previa (su AUC sube 1,3 % en 9 días). La Cmax del
midazolam en ese régimen sube 0,2 % y el AUC de 10 días un 3,4 %. Con fenitoína el cambio no llega al 0,2 %, porque su
inducción queda casi saturada. Lo que no entra en el cálculo inicial es lo que otros fármacos del régimen le hagan a la
cinética del inductor; eso se sigue ajustando dentro de la simulación, como antes. Los regímenes no crónicos no cambian.

**La batería 30 no veía los cambios del solucionador ni de muchos parámetros.** La huella de `CREF_PRE` se armaba con
una lista de campos de la ficha (`id`, `d`, `tau`, `F`, `ka`, `tlag`, `vd`, `th`, …) y dejaba fuera otros que sí mueven
la Cmax de referencia, como `cl`, `vss`, `ntr`, `km`, `fg`, `kpb`, `keo` o `vdCritK`. Cambiar uno de ellos dejaba la
huella al día y los valores viejos, y la página los usaba sin recalcular. Lo mismo pasa con cualquier cambio del
solucionador, que no está en la huella. La huella pasa a cubrir la ficha completa, salvo los campos que el motor
escribe al arrancar (los que empiezan con `_`), y `node val/gen_cref.js --comprobar` además recalcula la tabla en vivo
y la compara valor por valor con la guardada. Probada contra el motor con solo el cambio de metabolitos y la tabla sin
regenerar, la comprobación anterior aprobaba y la nueva nombra los diez fármacos con metabolito. La tabla se regenera:
huella `6q1okg.92.0.025`.

**Batería 31 nueva** (`val/test_motor.js`, unos 45 s): fija las tres correcciones (convergencia de los metabolitos con
el paso /4, Vss coherente con los Kp corregidos en los 37 fármacos muy unidos, deriva del AUC diario bajo 1 % con tres
pares inductor–sustrato crónicos) y además la optimización de más abajo. Contra el motor anterior falla en la morfina,
en la rifampicina y en los 37 Vss. La suite pasa de 32 a 33 corridas.

**Optimización, sin cambiar números.** Tres puntos en los que se repetía trabajo:

- La retroalimentación (`fbSeries`) lee el estado del paciente unas 480 veces por pasada, y solo necesita gasto
  cardíaco, filtración, metabolismo y PaCO₂. Llamaba a `pdAt` completo, con todas las alertas y la mortalidad.
  `pdAt(sim, idx, true)` corta después de `physio()`. Las reglas PRE y los efectos de la velocidad de infusión se
  siguen calculando, porque también modifican las fuerzas motrices y por tanto el gasto. La batería 31 compara el
  estado abreviado con el completo en 936 valores, con sepsis y con infusiones rápidas.
- En el bucle de integración, el factor de relajación de cada tejido se calculaba en cada subpaso aunque solo depende
  del paso. Las ventanas de infusión ya terminadas se revisaban en todos los pasos: en un régimen crónico con fase
  previa larga eran cientos. Las funciones de saturación y de inhibición se volvían a crear en cada paso y en cada
  compartimento. `instAct` armaba un arreglo nuevo por término.
- El resultado es el mismo bit a bit: 3542 valores de 325 simulaciones (los 92 fármacos sanos, con hipoalbuminemia,
  cirrosis Child C y shock séptico, más siete pares de interacción) idénticos antes y después, y la tabla de referencia
  idéntica. Con cinco regímenes de prueba, la simulación tarda un **22 % menos** (1047 → 814 ms, el mejor de seis).

Lo que se revisó y se dejó como está: el reparto de subpasos (`nsub`) se dimensiona con el flujo basal y no con el
máximo de la retroalimentación (hasta ×2,5), pero el intercambio con cada tejido es exacto y estable, así que solo
afecta la precisión de la secuencia, no la estabilidad; el aclaramiento extracorpóreo de los metabolitos usa el peso
molecular y la unión del original, una aproximación que no está declarada en las fichas; y la cadena de tránsito
acepta `ntr` mayor que 2 pero integra siempre dos pasos, lo que hoy no importa porque las dos fichas que la usan
declaran 2.

## 1.0.0-rc.7 (candidata, 2026-12-18)

**Huella del sello: `489ea5271a09`**. **El motor de simulación no cambia** (sigue en `4c6e5482f98b`): ningún resultado
numérico es distinto. Es la primera versión que sale con cuentas, con apps de celular y tablet y con el motor
contrastado contra farmacocinética publicada.

### Privacidad, para poder publicar las apps

- Política de privacidad pública (`privacidad.html`), que la compilación copia a la web y que la ventana «Mi cuenta»
  enlaza. Dice qué se guarda con y sin cuenta, quién interviene (Supabase y GitHub), cuánto tiempo y cómo descargar o
  borrar los datos.
- Manifiesto de privacidad de iOS (`PrivacyInfo.xcprivacy`): sin rastreo; correo, identificador de cuenta y contenido
  guardado; motivos de UserDefaults y de fechas de archivos. El flujo de iOS comprueba que va dentro de la app.
- `docs/MOVIL.md`: las respuestas de privacidad para Google Play y App Store, y la corrección de «Datos no
  recopilados», que dejó de ser cierto con «Mi cuenta».
- La versión de la app de Android sale ahora de `SELLO.json` (decía `1.0.0-rc.6` aunque la web ya era `rc.7`).
- La política prometía, para borrar una cuenta cuando ya no se tiene la app, escribir «al correo de contacto de
  abajo», y la página no traía ninguno: remitía al correo de la ficha en las tiendas, que todavía no existe. Ahora el
  contacto es `charlie.simuladorfarmacofisio@gmail.com`, con el plazo de 30 días que la política ya declaraba, y
  queda como alternativa una consulta en el repositorio para quien no quiera escribir un correo.

### Validación externa: el motor contra lo publicado

La tabla de farmacocinética observada ya decía de qué fármaco venía cada métrica, pero no si la habían medido sobre
el fármaco o sobre otra cosa. Ahora cada fila lleva `analito_tipo`: **original** (226 filas), **metabolito** (12),
**componente** de una asociación (21), **enantiómero** (2) y **actividad** medida en vez de concentración (8). La
distinción no es formal: la Cmax de 11 ng/mL de «psilocibina» es de psilocina, el metabolito activo, según el propio
estudio ([Holze 2023](https://doi.org/10.1002/cpt.2821)); la t½ de 100 h de «diazepam» es de su metabolito
N-desmetildiazepam, y la de enalapril es de enalaprilat. Contrastarlas contra el original habría dado por errado al
motor donde el error era de lectura.

La **batería 29** contrasta lo que predice el motor con lo publicado, solo donde la comparación es limpia: analito
original, adultos sanos, dosis única y vías que el motor administra. Hoy **62 de 67 comparaciones caen dentro de un
factor de dos** (Cmax 23/24, Tmax 17/20, t½ 22/23) en 20 fármacos. Las cinco que quedan fuera están nombradas: el
Tmax de metformina, que el motor adelanta a 0,9 h frente a las 2,6–2,8 h de la ficha, y la t½ de morfina endovenosa,
3,8 h frente a 15,1 h del estudio de Hasselström. La batería guarda esa cuenta en `val/pk_externa_base.json` y falla
si una predicción que caía dentro del factor sale de él: no declara validado el motor, impide que empeore sin que
nadie lo note. Las 22 filas que no se comparan dicen por qué (vía intramuscular, forma de liberación modificada,
dosis en unidades que el motor no administra).

La batería 25 comprueba además que ninguna fila marcada «original» nombre un metabolito.

### Cuentas y guardado en un servidor

- Botón **Mi cuenta**: se entra con un código de un solo uso que llega al correo, o sin cuenta. Desde ahí se guarda
  la simulación actual (escenario, régimen y resumen de resultados), se abren las guardadas en cualquier equipo y se
  administra la privacidad: compartir para estadísticas (apagado por defecto), descargar los datos, borrarlos y
  borrar la cuenta. Los reportes del simulador también se guardan en la cuenta.
- El guardado es local primero: sin conexión, lo guardado espera en el equipo y se sube después.
- El servidor es un proyecto Supabase aparte del motor (`cuenta.js` y `servidor/`). La web solo lleva la URL del
  proyecto y su clave pública; la compilación rechaza una clave secreta. Sin esas dos variables la web se compila
  como antes y no muestra el botón.
- El esquema pone en el servidor el código del usuario y el consentimiento al guardar, y suma `borrar_mi_cuenta()`.
  La prueba de seguridad por fila pasa de 16 a 22 controles (25 con los permisos de abajo). Nuevas baterías 28 (cliente, 29 controles) y 28b
  (pantalla, en el navegador).
- `docs/SERVIDOR.md`: por qué Supabase, el paso a paso para crear el proyecto y el contrato para las apps de
  celular y tableta.
- Permisos explícitos en el esquema: los proyectos Supabase creados desde el 30 de mayo de 2026 ya no dan permisos
  automáticos sobre tablas nuevas, y sin ellos no se podía guardar en el servidor, encender el consentimiento,
  exportar ni borrar. La sesión recibe solo lo que la app usa; en `perfiles`, solo leer y cambiar el consentimiento.
  La prueba de seguridad por fila ya no regala esos permisos y pasa a 25 controles. Si el servidor responde que
  faltan permisos, la app lo dice en vez de pedir volver a entrar.
- La ventana «Mi cuenta» toma los colores del tema (antes tomaba los del sistema y algunos botones quedaban sin
  texto visible), la casilla de consentimiento es más grande y «Privacidad y datos», con «Descargar mis datos»,
  viene abierta. La ventana de reportes también toma los colores del tema.
- Latido del servidor: el flujo `latido.yml` llama cada tres días a la nueva función `latido()`, que solo devuelve
  la hora, para que el plan gratuito de Supabase no pause el proyecto por una semana sin uso. La prueba de
  seguridad por fila pasa a 27 controles.

### Apps de celular y tablet

CHARLIE llega a Android e iOS (`movil/`, con Capacitor), para teléfono y tablet. Las apps llevan dentro la misma web
sellada que se publica en GitHub Pages, con el mismo motor y la misma huella de la obra que la web; las apps no tocan
el motor, la interfaz, la plantilla ni las tablas. Lo único propio de las apps es `movil/movil.js`, que guarda
planillas y reportes con la hoja de compartir del sistema y respalda los datos locales en el almacenamiento de la app.
«Mi cuenta» funciona igual que en la web (código de 6 dígitos por correo) cuando el repositorio tiene las variables
`SFH_CUENTA_URL` y `SFH_CUENTA_CLAVE`.

El flujo «Apps de celular y tablet» arma un APK de prueba y la app para el simulador de iOS, las abre en emuladores de
teléfono y de tablet, comprueba que la página verifica la huella del motor y deja capturas. Cómo probarlas y qué falta
para publicarlas en Google Play y la App Store: `docs/MOVIL.md`.

## 1.0.0-rc.6 (candidata, 2026-12-16)

**Huella del sello: `6ddd52ea751c`**. **El motor de simulación no cambia** (sigue en `4c6e5482f98b`): ningún resultado
numérico es distinto. Lo que cambia es que las tablas de datos dejan de ser material de las baterías y pasan a estar
en la app, y que aparece una vía para reportar lo que se observa.

### Las tablas, dentro de la app

Las tablas de compatibilidad endovenosa (99 registros, 81 veredictos por par, 8 mezclas de tres o más) y de
interacciones PK/PD (105) viajan ahora dentro de la página, selladas con el resto de la obra: la copia sigue siendo
autocontenida y funciona sin internet. No hay una segunda copia de los datos ni una consulta distinta: la app usa los
mismos módulos (`datos/compat.js` y `datos/interacciones.js`) que validan las baterías 23 y 24.

El panel **Tablas de referencia** permite consultarlas sin cargar un paciente: un par con su modo y su solvente, o la
lista completa con búsqueda y filtros por veredicto, por gravedad y por conducta. Cada ficha muestra los registros que
respaldan el veredicto, con el método con que se midieron, la fuente y el nivel de evidencia. Lo que la tabla no dice
no se inventa: un par sin datos se trata como «no mezclar», nunca como compatible.

### Las alertas que salen de las tablas

El panel «Interacciones y alertas», que hasta ahora mostraba solo lo que calcula el motor, suma lo que dicen las
tablas para el régimen activo:

- cada par de fármacos que comparte **vía física** se consulta con su diluyente y su concentración reales, tomados de
  la preparación endovenosa que ya tenía la app; con diluyentes distintos solo se aplican los registros que no
  dependen del solvente, y la alerta lo dice;
- un **diluyente incompatible** con el propio fármaco alerta sin necesidad de un segundo (fenitoína en suero
  glucosado, por ejemplo);
- las **mezclas de tres o más** y las **emulsiones lipídicas**, donde la compatibilidad por pares no basta;
- las **interacciones PK/PD**, con los horarios del régimen: si la conducta es separar, la alerta dice si la
  separación se cumple con las horas que el estudiante eligió.

Cada fármaco endovenoso tiene ahora un selector de **vía física** (vía 1, 2 o 3): los que comparten vía se revisan
entre sí, y separarlos apaga la alerta, que es lo que se hace en la práctica. Los productos que no se simulan
(antiácidos, carbonato de calcio, sulfato ferroso) se declaran con «Además toma» y participan solo en las alertas.

### Reportar, para que lo observado vuelva al proyecto

Un formulario nuevo recoge lo que la persona ve: falta una alerta, una observación, un efecto que no corresponde o un
dato de una tabla que habría que corregir, con su evidencia (DOI, PMID o enlace) y el tipo de fuente. El reporte se
guarda en el navegador y sale por donde se decida: descargado, copiado o abierto como incidencia en el repositorio,
ya escrito. Lleva el contexto que permite reproducir lo observado —paciente simulado, antecedentes, régimen con sus
vías y diluyentes, tiempo observado y alertas vivas— y la versión con su huella. Advierte, donde se escribe, que no
se ingresen datos de pacientes reales.

Batería 27 (`val/test_tablas.js`), 24 controles: que las tablas viajen completas y selladas, que el panel consulte y
filtre lo mismo que dice `datos/`, que el régimen encienda las alertas que la tabla respalda y solo esas, y que el
reporte guarde, liste y borre con su contexto dentro.

## 1.0.0-rc.5 (candidata, 2026-12-15)

**Huella del motor: `4c6e5482f98b`** (antes `8a2252be82ae`). **Huella del sello: `7f821f8d3ad6`**. Es la primera
versión pensada para publicarse en la web: añade el tema claro/oscuro, tres tablas de datos con fuente propia y el
esquema del servidor, y cambia propiedades fisicoquímicas de la tabla `PHYS` verificadas una por una contra fuentes
primarias.

### Tema claro y oscuro

La página ya tenía los colores de ambos temas, pero no había cómo elegirlos: seguía al sistema y nada más. Ahora hay
un botón en la portada y otro en el encabezado. Sin elección guardada sigue al sistema, incluso si el sistema cambia
con la página abierta; al elegir, la elección manda y se recuerda entre visitas. El tema queda puesto antes de que
exista el cuerpo de la página, de modo que al abrir en oscuro no hay destello claro. El icono y su etiqueta dicen
siempre a qué tema se pasa, y el esquema de color del navegador acompaña, así que los formularios y las barras de
desplazamiento no quedan claros sobre fondo oscuro. La batería 26 lo comprueba de punta a punta, contraste incluido:
texto principal, texto apagado y botón principal cumplen 4.5:1 en los dos temas.

### Tablas de datos con fuente propia

- **Compatibilidad endovenosa**: 99 registros con 81 veredictos de compatibilidad por par, 8 mezclas de tres o más
  fármacos y la nota de emulsión lipídica, cada uno con su fuente primaria, su solvente y su modo (en Y, en matraz o
  en la misma línea). No reproduce datos de Stabilis: su aviso legal exige permiso escrito, de modo que la tabla es
  propia y solo se enlaza a stabilis.org. La capa de fármacos del simulador lee esta tabla para sus alertas.
- **Interacciones PK/PD**: 105 interacciones con gravedad, conducta, mecanismo, efecto esperado, separación horaria
  cuando la fuente la indica y nivel de evidencia. Donde la fuente no da una hora de separación ni un porcentaje de
  ajuste, la ficha no lo inventa.
- **PK observada para validación externa**: 269 filas en 80 fármacos (246 de nivel A y 23 de nivel B), con el régimen,
  la población y el n de cada estudio. Es el material contra el que se contrastará el simulador.

Las tres tienen batería propia (23, 24 y 25) y corren con el resto.

### Servidor y publicación

- `servidor/esquema.sql` define el esquema con seguridad por fila: cada persona solo ve y borra lo suyo, el análisis
  de uso trabaja sobre un código seudónimo y la vista de análisis no expone correo ni identificador de cuenta.
  `servidor/prueba_rls.sql` lo comprueba con 16 controles sobre PostgreSQL, incluido el intento de escribir en los
  datos de otra persona, que falla sin dejar rastro.
- `docs/SERVIDOR.md` explica cómo levantarlo; la guía de publicación cubre la web sin cuentas, que no envía nada a
  ningún servidor.
- La integración continua ya no construye instaladores para cambios que no tocan la app (datos, documentación,
  esquema), y cancela ejecuciones viejas de la misma rama: era la causa de que las ejecuciones quedaran en falla
  cuando el runner de macOS no llegaba a tomarse en 15 minutos.

### Valores fisicoquímicos verificados

Se compararon los valores del motor con una tabla verificada contra la literatura. Difieren 13 valores en 12
fármacos. Diez se cambian; los tres restantes se dejan como estaban, con un comentario, porque el valor medido
empeora la predicción a priori del Vss (la misma regla que ya se aplicó a tenofovir/lamivudina/dolutegravir).

| Fármaco | Propiedad | Antes | Ahora | Fuente |
|---|---|---|---|---|
| ibuprofeno | logP | 3.48 | 3.97 | Avdeef 1997 (vía HMDB) |
| enalapril | logP | −0.74 | 0.07 | Hansch 1995 |
| adrenalina | pKa | 9.69 | 8.6 | DrugBank 8.59 |
| apixabán | logP | 2.2 | 1.2 | EMA 2014 / Fass (logD 1.2 = logP, neutro) |
| acenocumarol | logP | 3.24 | 1.98 | Sengupta y Mondal 1986 |
| prednisona | logP | 1.62 | 1.46 | Hansch 1995 (1.62 era el de prednisolona) |
| amoxicilina y amoxiclav | logP | −1.99 | 0.87 | Sangster 1994 (zwitterión, confianza baja) |
| salbutamol | logP | 0.64 | −0.39 | Gulyaeva 2002 (0.64 era una estimación de EPI Suite) |
| fluoxetina | logP / pKa | 4.05 / 8.7 | 4.5 / 9.62 | Avdeef 2012 (vía Jankovsky 2022) |

Se dejan como estaban, con el valor medido anotado:

- **atorvastatina** logP 6.36: el medido 4.1 lleva el Vss a priori de 1.5× a 38× el observado.
- **escitalopram** logP 4.22: 3.5 lo lleva de 1.9× a 2.9×.
- **haloperidol** pKa 8.3: el medido 8.66 lo lleva de 1.5× a 2.2×.

Con el conjunto final, el Vss a priori queda dentro de 2× del observado en 9 de las 13 entradas revisadas
(antes 8) y el error geométrico medio baja de 2.13 a 2.04. Como cada Kp se escala al Vd clínico del fármaco, los
perfiles casi no se mueven: la huella de regresión (`val/huella.json`) cambia solo en la Cmax de prednisona
(0.4027 → 0.3975) y fluoxetina (0.01972 → 0.01946). `CREF_PRE` no se regenera: su huella no depende de `PHYS` y la
diferencia con un cálculo nuevo es de 1.3 % como máximo (prednisona).

## 1.0.0-rc.4 (candidata, 2026-12-14)

**Huella del sello: `2beec62fc8bd`** (`SELLO.json`). **El motor de simulación no cambia** (su huella sigue siendo
`8a2252be82ae`): ningún resultado numérico es distinto. Corrige los botones de la portada.

### Portada: cada botón hace lo que anuncia

En la rc.3 los tres botones de la portada cerraban la portada, pero dos de ellos no dejaban el simulador en el modo que
nombraban: «Paciente libre» seguía mostrando el escenario de metadona, «Escenarios docentes» solo enfocaba la lista sin
que se notara, y «Modo evaluación» sí lo activaba pero bajando hasta el final de la página, sin señal arriba.

- **Paciente libre** ahora existe en el simulador: carga un adulto sano de referencia, sin fármacos ni antecedentes,
  para armar un caso propio. Es también la primera opción de la lista de escenarios («Comenzar»), así que se puede
  volver a él desde ahí.
- **Escenarios docentes** lleva a la lista de escenarios, la resalta y la despliega.
- **Modo evaluación** activa el modo y resalta su panel; pulsarlo con el modo ya activo no lo apaga.
- **Jerarquía visual:** «Escenarios docentes» y «Paciente libre» son los dos accesos principales, grandes y con una línea
  que dice qué hacen; «Modo evaluación» queda como un enlace pequeño debajo.
- La lista de escenarios muestra siempre el escenario cargado.
- **Batería nueva** `val/test_portada.js` (13 criterios): comprueba en un navegador que cada botón deja el simulador en el
  estado que anuncia, la jerarquía de tamaños, que el logo reabre la portada, que «No mostrar la portada al abrir» se
  recuerda y que en teléfono no hay barra horizontal.

## 1.0.0-rc.3 (candidata, 2026-12-14)

**Huella del sello: `1f161cdf1b1a`** (`SELLO.json`). **El motor de simulación es el mismo de la 1.0.0-rc.1** (su huella,
`8a2252be82ae`, no cambia): ningún resultado numérico es distinto. Cambia solo la identidad de la obra.

### Nuevo nombre: CHARLIE

- El simulador se llama ahora **CHARLIE**, en honor a Charlie, el gato del autor: *Cuerpo Humano, ADME y Respuesta:
  Laboratorio Interactivo de Experimentación* (en inglés, *Computational Human ADME & Response Laboratory for
  In-silico Experiments*). «Simulador farmacofisiológico» queda como descriptor, y el repositorio y el DOI del
  conjunto de versiones no cambian.
- **Logo:** Charlie de frente; la curva concentración-tiempo cierra la cabeza por abajo y los bigotes marcan la
  ventana terapéutica. Sigue el tema claro u oscuro de la interfaz. Es también el ícono de la app de escritorio y de
  la pestaña del navegador.
- **Portada de inicio, tipo carátula:** al abrir, Charlie estirado arriba al centro y debajo el nombre, la sigla, el
  lema, los accesos a escenarios docentes, paciente libre y modo evaluación, y la autoría. Es parte de la página y no
  un diálogo, así que no bloquea la estación de trabajo; se puede dejar de mostrar al abrir y el logo del encabezado
  la vuelve a abrir.
- Archivos de marca en `marca/`; `marca/iconos.py` regenera el ícono. `NOTICE` y `NOTICE.md` acreditan la ilustración
  y aclaran que la licencia no concede el uso del nombre ni de los logos para una versión modificada (sección 6 de la
  licencia Apache 2.0).

### App de escritorio

- Se instala como **CHARLIE** y los instaladores se llaman `CHARLIE-<versión>-…`. Los datos siguen en la carpeta de
  siempre de cada sistema, así que el cambio de nombre no hace perder ningún registro del modo evaluación.

## 1.0.0-rc.2 (candidata, 2026-12-13)

**Huella del sello: `b7c6afa3b2d6`** (`SELLO.json`). Para comprobar una copia: `python3 -I val/sello.py`, o mira el pie de
la interfaz, que recalcula la huella del motor en el propio navegador.

Corrige la app de escritorio para macOS. **El motor de simulación es el mismo de la 1.0.0-rc.1** (su huella,
`8a2252be82ae`, no cambia): ningún resultado numérico es distinto. Cambian la huella de la obra porque cambia el número
de versión que muestra la interfaz.

### Corregido

- **macOS: la app se cerraba al abrirse.** En macOS 26 (y también en macOS 15) la app de la rc.1 terminaba a los
  0,5 s con `EXC_BREAKPOINT (SIGTRAP)`, antes de mostrar la ventana. La causa era la «ó» del nombre interno del
  programa, que electron-builder usa para el ejecutable y sus procesos auxiliares. Se reprodujo en un Mac virtual con
  macOS 26.7.3: con tilde se cerraba siempre (con o sin firma, con o sin GPU) y sin tilde abría siempre. El nombre
  interno ahora va sin tilde; el título de la ventana sigue siendo «Simulador Farmacofisiológico».
- **Los registros del modo evaluación no se pierden** al pasar de la rc.1 a la rc.2 en Windows y Linux: la app sigue
  usando la misma carpeta de datos de antes (la que lleva tilde en el nombre).

### Validación

- **Prueba de apertura de los instaladores** en la integración continua (`.github/scripts/probar_instalador.sh`): en
  Windows, macOS y Linux instala lo que se acaba de construir como lo haría una persona, abre la app y comprueba que
  carga la página con su versión, la huella del sello y la carpeta de datos correcta. En macOS la abre además como con
  doble clic en el Finder. Hasta la rc.1 solo se probaba la app en Linux y sin instalar, y por eso la falla de macOS
  no se vio antes de publicar.
- Estado del contraste sin cambios: 31 baterías, 185 criterios con 8 discrepancias declaradas (7 leves, 1 moderada,
  ninguna grave), 92 fichas (78 contrastadas con su ficha técnica, 74 con evidencia A) y 54 condiciones.

### Documentación

- `docs/FIRMA.md`: cómo abrir la app sin firmar en macOS 15 y 26 («Abrir igualmente» en Privacidad y seguridad) y la
  causa de la falla de la rc.1.
- `CITATION.cff` y la insignia del `README.md` usan el DOI que agrupa todas las versiones en Zenodo
  (10.5281/zenodo.25159444); cada versión mantiene además su propio DOI.

## 1.0.0-rc.1 (candidata, 2026-12-02)

Primera distribución fuera de Claude. Parte del motor v71 publicado como artefacto.

### Distribución

- **App de escritorio** (Windows, macOS, Linux) con Electron: funciona sin internet, guarda los registros del modo evaluación en un archivo de la carpeta de datos del usuario (respaldo e importación desde el menú Archivo) y guarda las planillas con el diálogo nativo.
- **Tipografías incluidas** en la distribución en vez de cargarlas desde Google Fonts.
- **Exportación de planillas** que funciona en cualquier navegador, no solo dentro de Claude.
- **Uso previsto declarado** al abrir la aplicación, en el encabezado y en cada planilla exportada.
- **Conducto de calibración v4** del índice de riesgo, probado de punta a punta con la demo abierta de MIMIC-IV 2.2 (98 pacientes, 10 muertes, γ = 0,19). Es una prueba del procedimiento, no una calibración.

### Contraste con la literatura

Seis baterías nuevas, 138 criterios, 30 discrepancias declaradas (19 leves y 11 moderadas, ninguna grave). Todas corren con `bash val/test_todo.sh` y dejan su JSON en `val/`. Resumen en `docs/VALIDACION_EXTERNA.md`.

- **Fichas**: 75 de las 89 con al menos una métrica contrastada contra la ficha técnica de la FDA (DailyMed, sección 12.3) o de la EMA y el Reino Unido (sección 5.2); **70 alcanzan nivel de evidencia A** (eran 51). Las 14 restantes quedan explicadas una por una en `docs/FUENTES_FICHAS.md`.
- **Condiciones**: las 54 contrastadas, en tres tandas más la batería de cascadas.
- **Interacciones**: los 7 inhibidores y 2 inductores inventariados; 5 pares con cociente de AUC publicado, todos dentro de 2 veces.
- **Pediatría y embarazo**: maduración, alometría y cambios por trimestre contra Tracy 2005 y Pennell 2008.
- **Terapias extracorpóreas**: TRRC, hemodiálisis y ECMO contra Boereboom 1999 y Shekar 2012.

### Correcciones del motor

- **Cetoacidosis diabética**: el estado añadía la hiperventilación de Kussmaul sin la acidosis que la causa, así que el paciente salía con pH 7,62 y bicarbonato normal. Ahora sube el gap aniónico 13 mmol/L y el motor deriva de ahí el bicarbonato (11) y el pH (7,28), dentro del consenso ADA/EASD 2024. La PaCO₂ que el modelo ya producía coincide con la compensación esperada de Winters.
- **Buprenorfina**: la semivida era la terminal sublingual (30 h) y dejaba la depuración siete veces por debajo de la de su ficha endovenosa. Queda en 4,4 h.
- **Octreotida**: absorción subcutánea demasiado lenta (ka 1,5 → 6 /h; la ficha describe el peak antes de 30 min).
- **Idarucizumab**: volumen de distribución 0,06 → 0,127 L/kg (Vdss 8,9 L tras 5 g, ficha de Praxbind).
- **Amilorida**: absorción oral demasiado rápida (ka 0,22 /h; peak a las 3–4 h en la ficha).
- **Vancomicina en terapia de reemplazo renal**: el coeficiente de cribado se estimaba encadenando paso por membrana y fracción libre, lo que daba 0,39 frente al 0,73–0,89 medido, y dejaba su aclaramiento a la mitad. Las fichas ahora pueden declarar un cribado medido y manda sobre la estimación.
- **Lesión renal aguda** estadio 1: la creatinina subía ×1,43, bajo el umbral de 1,5 veces de KDIGO. Ahora ×1,67.
- **Falla hepática aguda**: amonio de 60 a 130 μmol/L.

### Nuevo

- **Módulo de hipotermia** (35 °C y 33 °C): baja la actividad del citocromo P450 un 14,5 % por grado bajo 37 °C, el punto medio del rango de 7 % a 22 % por grado que describe la revisión de Tortorici 2007. A 33 °C el AUC del midazolam sube 1,7 veces y el del fentanilo 1,4.

### Auditoría del 2 de diciembre: condiciones corregidas

Se revisaron todas las discrepancias declaradas, se clasificaron por prioridad (`docs/AUDITORIA.md`) y se corrigieron
los niveles 1, 2 y 3. El contraste pasó de 138 a **185 criterios** y de 30 a **8 discrepancias** (7 leves y 1
moderada, ninguna grave), y el vademécum de 89 a **92 fichas** (74 con evidencia A).

#### Estadística de uso, opcional y con consentimiento

- Módulo nuevo (`uso.js`): cuenta en el navegador sesiones, días, minutos, y cuántas veces se usó cada fármaco, condición, vista, acción y tipo de escenario. El identificador es un número al azar por navegador, generado con `crypto.getRandomValues`: no es una huella de dispositivo.
- **La copia publicada no envía nada**: se compila sin destino y ni siquiera pregunta. Con un destino configurado (`SFH_USO_ENDPOINT` o `uso.config.json`), la página pide permiso antes del primer envío y ofrece «permitir», «solo contar aquí» y «no contar nada»; a lo más un resumen por día y por navegador.
- El panel «Mi uso del simulador» deja ver el contenido exacto que se enviaría, descargarlo, cambiar de opinión y borrar lo guardado.
- Destinos de ejemplo, los dos gratis y sin registrar direcciones IP: `servidor/worker.js` (Cloudflare Workers con KV, informe agregado en `/informe`) y `servidor/apps-script.gs` (hoja de cálculo de Google). Sin servidor: `val/uso_informe.py` agrega los informes que las propias copias exportan.
- `docs/USO.md` detalla qué se cuenta, qué no, lo que el operador de red ve de todas formas y el marco legal chileno (Ley 19.628 hoy; Ley 21.719 desde el 15 de octubre de 2027, postergada por la Ley 21.855).
- `val/test_uso.js` comprueba con 15 criterios que sin permiso no sale nada, que el resumen no lleva campos fuera de la lista declarada ni texto libre ni IP, y que ver, apagar y borrar funcionan.

#### Sello de la obra

- Cada compilación se sella con su huella SHA-256 (`SELLO.json`, generado por `val/build.py`). El sello va en un comentario en la primera línea del archivo publicado, en etiquetas `meta` del encabezado, en el pie de la interfaz, en la nota de todo archivo exportado y, en caracteres de ancho cero, dentro de esa misma nota.
- **Verificación en el propio navegador**: la página recalcula el SHA-256 del motor y lo compara con el del sello; si el archivo fue alterado después de publicarse, lo dice en el pie. Una copia con el motor modificado queda delatada, y la batería lo comprueba.
- **Marca de agua al imprimir**: toda copia impresa o exportada a PDF queda cruzada por obra, versión, autoría, huella y el recordatorio de uso docente, con el texto armado desde el propio sello.
- Herramientas y documentación: `val/sello.py` (verifica huellas, archivo publicado y marca invisible), `val/test_sello.js` (batería de 12 criterios), `docs/SELLO.md` (qué hace y qué no) y `NOTICE`, el aviso de atribución que la licencia Apache 2.0 pide conservar.
- Las baterías pasan de 27 a **31** contando las del sello y la de uso.

#### Nivel 4 reabierto: cuatro casos que sí tenían corrección

- **Metoprolol**: los parámetros vienen ahora de la medición directa de Regårdh 1981 (F 50 ± 11 %, aclaramiento 0,80 L/min, t½ 4,2 h en seis sanos), con lo que la biodisponibilidad del modelo (0,41) cae dentro de la desviación medida sin invocar la saturación del primer paso.
- **Cirrosis**: el mismo estudio midió diez cirróticos, y de ahí salen dos criterios nuevos que son la primera validación farmacocinética directa de la hepatopatía (exposición oral al metoprolol ×2,85 simulado frente a ×2,2 medido; t½ ×1,60 frente a ×1,7).
- **Losartán**: la referencia de t½ abarca la fase dominante y la terminal (0,65–2 h), con la aritmética de la propia ficha escrita: sus tres números no cierran entre sí y el modelo reproduce la fase que concentra el área bajo la curva.
- **Hidrocortisona y dantroleno**: ambas fichas usan ahora el volumen publicado (0,54 y 0,70 L/kg). Las métricas de t½ quedan 64 de 64 dentro de 2 veces y las de volumen 35 de 36.

#### Nivel 3: arquitectura, tres fichas nuevas y dos vías nuevas

- **Reparto del gasto cardíaco** (`M.qper`): el exceso de gasto de la cirrosis y del embarazo ya no escala el flujo de todos los órganos. El lavado del sevoflurano en Child C vuelve de 48 % a 30,1 % de retraso y la depuración del midazolam en el tercer trimestre de +61 % a +54 %, que es lo que explican la enzima y la fracción libre.
- **Volumen del paciente crítico por fármaco** (`vdCritK`): la vancomicina llega a 0,80 L/kg en shock séptico (Udy 2013: 0,8 frente a 0,4 del sano) y los aminoglucósidos suben 30 %, no 60 %.
- **Absorción subcutánea distribuida** (`ntr`): cadena de tránsito de dos pasos disponible para cualquier ficha de esa vía. La insulina pasa de un pico a 0,43 h a uno a 2,38 h con t½ aparente de 2,05 h, los dos dentro de su ficha.
- **β-oxidación mitocondrial** (`box`): vía propia del motor, con el defecto de la vía y la hepatopatía actuando sobre ella.
- **Fichas nuevas**: **desipramina** (sustrato de referencia de CYP2D6), **metoprolol** y **valproato**. Con ellas, las interacciones contrastadas contra un cociente de AUC publicado pasan de 5 a 8: sertralina → desipramina ×1,20 frente a ×1,37 medido (Alderman 1997), escitalopram → desipramina ×1,92 frente a ×2,0 y fluoxetina → desipramina ×5,86 dentro del «más de 2 a 10 veces» de su ficha. El fenotipo lento de CYP2D6 reproduce además el t½ del metoprolol (×2,19 frente a ×2,2) y el AUC de la desipramina (×6,65 frente a 8).
- **Obesidad**: el estado fija el índice de masa corporal (32,5, 37,5 y 45,0 kg/m²) y de ahí sale la composición corporal.
- **Infarto con falla de bomba**: estado nuevo con índice cardíaco 1,71 L/min/m², PAS 82, lactato 4,0 y congestión pulmonar, contrastado contra la etapa C de SCAI. El infarto no complicado conserva el gasto, que es lo correcto.
- **CYP1A2**: modelado con la tabla por trimestre de Tracy (×0,67, ×0,52 y ×0,35) y asignado a ondansetrón, amitriptilina y haloperidol.
- **Hipotermia**: tercer estado a 30 °C (piso del monitor bajado a 28 °C) y efecto sobre la depuración renal.
- **Valproato y carnitina**: con el defecto de β-oxidación, una dosis terapéutica da amonio de 100 µmol/L y RASS −1,6; la carnitina baja el amonio de 162 a 122.

- **Trombocitopenia**, que faltaba en todas las condiciones que la tienen: sepsis 150 y shock séptico 90 ×10⁹/L (1 y 2 puntos del componente de coagulación del SOFA), cirrosis 190, 130 y 80 por clase de Child, preeclampsia grave 85 (criterio de gravedad de ACOG). El monitor ya tenía la variable; ninguna condición la usaba.
- **Circulación hiperdinámica de la cirrosis**: Child B gasto ×1,17 con PAM 88 y FC 84, Child C ×1,38 con PAM 82 y FC 99, mientras el flujo hepático sigue cayendo. Esto cambió el lavado del sevoflurano en Child C, que ahora se enlentece por tres causas sumadas (hipoventilación, cortocircuito y gasto alto) y no por dos.
- **Exacerbación de EPOC**: retiene CO₂ como declara su procedencia (PaCO₂ 50,5 mmHg, pH 7,30, SpO₂ 87,9 %) en vez de bajarlo; el mecanismo es respiración rápida y superficial con reflejo al CO₂ embotado.
- **Hipoxemia**: neumonía grave SpO₂ 91,1 % y con sepsis 86,9 %; crisis asmática 85,8 % con hipocapnia conservada.
- **ERC G4–G5**: acidosis metabólica (bicarbonato 21 y 19 mmol/L, bajo el umbral de 22 de KDOQI) con compensación respiratoria de Winters, y anemia (hemoglobina 11 y 10 g/dL).
- **Embarazo**: la albúmina baja (3,76 → 3,44 → 3,20 g/dL por trimestre), que la procedencia declaraba y el modelo no aplicaba, con el aumento de fracción libre que eso implica.
- **Presiones de gravedad**: crisis hipertensiva 182/129 (> 180/120, ACC/AHA) y preeclampsia grave 166/114 (≥ 160/110, ACOG).
- **Diarrea severa**: acidosis metabólica de gap normal por pérdida fecal de bicarbonato (20 mmol/L, PaCO₂ 38, la compensación exacta de Winters).
- **Tirotoxicosis**: 120 lpm con 38 °C, la taquicardia que puntúa la escala de Burch-Wartofsky.
- **Vancomicina en terapia de reemplazo renal**: se añadió el caso del paciente séptico, que es la población de la literatura. Su volumen (0,64 L/kg) y su aclaramiento (2,51 L/h con efluente de 35 mL/kg/h) caen dentro de los rangos intercuartílicos medidos en 81 sépticos (Udy, Int J Antimicrob Agents 2013).

Tres de las discrepancias que las baterías declaraban eran errores de medición propios y no del motor: el recuento
plaquetario existía (se había mirado la agregación), la hipertonía del síndrome serotoninérgico existía (se había
mirado otra variable) y la expansión del volumen en el paciente crítico existía (el escenario de la prueba no tenía
sepsis). Las tres quedaron convertidas en criterios.

### Pendiente antes de la versión 1.0.0

La revisión externa por un par independiente (paquete en `docs/VALIDACION_EXTERNA.md`).
