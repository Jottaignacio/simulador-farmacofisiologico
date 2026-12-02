# Auditoría de discrepancias y prioridades

Estado al 2 de diciembre de 2026, versión 1.0.0-rc.1. Recorre todas las discrepancias que las baterías declaran, más
los casos en que el cálculo quedó en el comentario de una prueba sin ajustar el motor. Las de nivel 1 y 2 ya están
corregidas; las de nivel 3 y 4 quedan para decidir.

## Resultado

| | Antes de la auditoría | Después |
|---|---|---|
| Criterios conformes | 138 | **158** |
| Discrepancias declaradas | 30 | **18** |
| De ellas moderadas | 11 | **2** |
| De ellas graves | 0 | 0 |

Las dos moderadas que quedan son el estado de obesidad que no fija el índice de masa corporal y la adsorción
irreversible al circuito de ECMO, ambas de nivel 3. Las 27 baterías siguen aprobadas.

## Cómo se clasificó

| Nivel | Criterio |
|---|---|
| 1 | El simulador muestra algo que un estudiante leería como un hecho clínico equivocado, y hay fuente para corregirlo |
| 2 | Afecta la lectura clínica de un estado concreto, con fuente y sin arrastrar otras partes del motor |
| 3 | Límite estructural del modelo, no error de magnitud: corregirlo exige cambiar la arquitectura o una fuente por fármaco |
| 4 | No corregible, o la discrepancia está en la fuente, o es una decisión de diseño declarada |

## Hallazgo de método: tres pendientes eran errores míos de medición

Antes de corregir nada hubo que verificar cada pendiente contra las variables que el motor realmente tiene. Tres de
los que yo mismo había declarado no existían:

| Pendiente declarado | Qué pasaba en realidad |
|---|---|
| «El monitor no tiene recuento de plaquetas, solo agregación» | El monitor tiene `pltc`, recuento plaquetario en ×10⁹/L, usado por la trombocitopenia inducida por heparina. Yo había mirado `plt`, que es agregación. Lo que faltaba era conectarlo a las condiciones |
| «El serotoninérgico grave no genera rigidez» | La hipertonía está en `tone` (124,75 y 155 sobre un basal de 100), no en `rigid`. La prueba miraba la variable equivocada |
| «Ninguna condición expande el volumen de distribución del paciente crítico» | La sepsis lo expande ×1,25, el shock séptico ×1,6, el edema ×1,2 y ×1,5 y el aclaramiento renal aumentado ×1,1. El escenario de la prueba no tenía sepsis, por eso no se aplicaba |

Es el riesgo de declarar un pendiente desde una medición rápida. Las tres quedaron convertidas en criterios.

## Nivel 1 — corregidos

| Discrepancia | Qué se hizo | Fuente |
|---|---|---|
| Sepsis y shock séptico sin trombocitopenia | Recuento plaquetario a 150 y 90 ×10⁹/L (1 y 2 puntos del componente de coagulación del SOFA) | Sepsis-3 |
| Cirrosis sin trombocitopenia | 190, 130 y 80 ×10⁹/L en Child A, B y C, por hipertensión portal y secuestro esplénico | — |
| Preeclampsia grave sin trombocitopenia ni presión de gravedad | Plaquetas 85 ×10⁹/L y presión 166/114 | ACOG |
| Cirrosis sin circulación hiperdinámica | Child B gasto ×1,17 con PAM 88 y FC 84; Child C gasto ×1,38 con PAM 82 y FC 99. El flujo hepático sigue cayendo por su propia regla | Descripción clásica de la circulación hiperdinámica de la cirrosis |
| Exacerbación de EPOC con PaCO₂ que bajaba | Respiración rápida y superficial con reflejo al CO₂ embotado: PaCO₂ 50,5 mmHg, pH 7,30, SpO₂ 87,9 % | GOLD |
| Neumonía grave sin hipoxemia | Cortocircuito mayor: SpO₂ 91,1 % en la grave y 86,9 % con sepsis | IDSA/ATS 2019 |
| ERC G4–G5 sin acidosis ni anemia | Bicarbonato 21 y 19 mmol/L (bajo el umbral de 22 de KDOQI) con compensación respiratoria de Winters, y hemoglobina 11 y 10 g/dL | Moranne 2009; Chiu 2009 |
| Embarazo que declaraba la caída de albúmina y no la aplicaba | Albúmina 3,76 → 3,44 → 3,20 g/dL por trimestre, con el aumento de fracción libre que corresponde | Abduljalil 2012 |

## Nivel 2 — corregidos

| Discrepancia | Qué se hizo | Fuente |
|---|---|---|
| Crisis hipertensiva que no pasaba de 180/120 | 182/129 mmHg | ACC/AHA 2017 |
| Crisis asmática sin hipoxemia | SpO₂ 85,8 % con hipocapnia conservada | GINA |
| Diarrea severa que perdía potasio pero no bicarbonato | Bicarbonato 20 mmol/L con gap aniónico normal y PaCO₂ 38, la compensación exacta de Winters | Fisiopatología de la diarrea secretora |
| Tirotoxicosis con 94 lpm | 120 lpm con 38 °C | Burch-Wartofsky |
| Serotoninérgico grave «sin rigidez» | Era error de la prueba: ahora mide `tone` | Criterios de Hunter |
| Vancomicina en TRRC: el esperado se había recalculado a mano sin ajustar el motor | Se verificó que el motor expande el volumen en sepsis y se añadió el caso del séptico, que es la población de la literatura: volumen 0,64 L/kg y aclaramiento 2,51 L/h, ambos dentro del rango intercuartílico medido | Udy 2013 |
| Buprenorfina: el umbral de la prueba se relajó de 0,85 a 0,70 | El comentario decía que el motor no modela la disociación lenta, y sí la modela (`koff` MOR 0,25 /h). Se corrigió el comentario y se añadió una prueba de que la ocupación persiste al menos diez veces más que la concentración | Ficha FDA de Buprenex |

### Efecto cruzado que esto destapó

La circulación hiperdinámica de la cirrosis cambió el lavado del sevoflurano en Child C: antes se enlentecía un 25 %
por hipoventilación y cortocircuito, ahora un 48 % porque se suma el gasto cardíaco alto, que lleva más gas a los
tejidos. La batería de inhalados se actualizó y la lectura del cierre de la v71 —que atribuía el retraso solo a la
ventilación— queda superada: la causa es triple y el propio motor ya la representa.

## Nivel 3 — límites estructurales, pendientes de decisión

Ninguno es un número equivocado: son cosas que el modelo no representa.

| Discrepancia | Qué exigiría corregirla |
|---|---|
| ECMO: adsorción irreversible al circuito | Un término de pérdida irreversible con una tasa que la literatura ex vivo no permite trasladar a la clínica |
| Un solo factor de expansión del volumen hidrofílico | Un volumen por fármaco dependiente de la condición, con una fuente por fármaco (la vancomicina implica ×2, los aminoglucósidos ×1,3) |
| Insulina: pico a 0,43 h frente a 1,5–2,5 h publicadas | Absorción distribuida en el depósito subcutáneo; un monocompartimental no reproduce a la vez el pico y la t½ aparente |
| Losartán: t½ 0,88 h frente a 2,1 h | Modelar el metabolito activo E-3174, que es el que sostiene el efecto |
| Quetiapina, hidrocortisona, dantroleno: Vss | El dato publicado es un Vd/F oral o una cinética no lineal, no comparable con un Vss monocompartimental |
| Infarto agudo con gasto conservado | Un estado de infarto con falla de bomba, que hoy no existe |
| Obesidad que no cambia peso ni talla | Decidir si el estado fija el índice de masa corporal o solo avisa cuando no concuerda con el peso cargado |
| Neumonía grave con 18/min | Llegar a los 30/min del criterio de IDSA/ATS dejaba el pH en 7,55; se prefirió la hipoxemia correcta |
| CYP1A2 ausente; CYP3A4 gradual en el primer trimestre; magnitud del CYP2C19 y de la filtración en el embarazo | Más fuentes por enzima y por trimestre |
| Midazolam en el embarazo: +61 % de depuración | Contrastar contra depuraciones medidas en embarazadas, no contra el dato enzimático solo |
| Inhibición de CYP2D6 de sertralina, escitalopram y fluoxetina | Incorporar desipramina o metoprolol al vademécum para poder reproducir los estudios citados |
| β-oxidación sin salida en el monitor | Incorporar valproato, que es el fármaco con el que la condición importa |
| Meropenem en el circuito de ECMO | Una fuente que separe la adsorción de su inestabilidad térmica |
| Hipotermia: alcance y punto medio del rango | Estados bajo 33 °C exigen bajar el piso del monitor; el efecto renal y farmacodinámico necesita magnitudes |

## Nivel 4 — no se corrigen, y conviene que quede dicho por qué

| Caso | Por qué |
|---|---|
| Succinilcolina: Vss 0,1 frente a 0,006–0,016 L/kg | El dato de la ficha técnica tiene desviación estándar mayor que la media y es menor que el volumen sanguíneo |
| QT largo que no llega a 500 ms | Por diseño: el estado se suma al fármaco que alarga el QT |
| Índices de ansiedad, depresión, artritis y rinitis sin escala externa | Existen para que los fármacos tengan sobre qué actuar; no hay escala que el monitor calcule |
| Pralidoxima: rango que abarca dos posiciones | La discrepancia está en la literatura (nueve gatos de 1961 frente a Eyer), no en el modelo |
