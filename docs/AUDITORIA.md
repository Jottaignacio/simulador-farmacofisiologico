# Auditoría de discrepancias y prioridades

Estado al 2 de diciembre de 2026, versión 1.0.0-rc.1. Recorre todas las discrepancias que las baterías declaran, más
los casos en que el cálculo quedó en el comentario de una prueba sin ajustar el motor. Las de nivel 1 y 2 ya están
corregidas, y también las de nivel 3, salvo cinco que exigen fuentes que hoy no existen. Las de nivel 4 no se
corrigen: la discrepancia está en la fuente o es una decisión de diseño, y en cada caso queda dicho por qué.

## Resultado

| | Antes de la auditoría | Tras los niveles 1 y 2 | Tras el nivel 3 |
|---|---|---|---|
| Criterios conformes | 138 | 158 | **185** |
| Discrepancias declaradas | 30 | 18 | **8** |
| De ellas moderadas | 11 | 2 | **1** |
| De ellas graves | 0 | 0 | 0 |

La única moderada que queda es la adsorción irreversible al circuito de ECMO, que no tiene fuente trasladable a la
clínica. El vademécum pasó de 89 a 92 fichas (desipramina, metoprolol y valproato) y de 70 a 74 con evidencia A. Las
interacciones contrastadas contra un cociente de AUC publicado pasaron de 5 a 8. Las 27 baterías siguen aprobadas.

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

## Nivel 3 — corregidos en esta fase

Cada uno exigía tocar la arquitectura o traer una fuente nueva, que es lo que los dejaba fuera de los niveles 1 y 2.

| Discrepancia | Qué se hizo | Fuente |
|---|---|---|
| Efecto cruzado: el gasto cardíaco escalaba el flujo de todos los órganos | Factor de reparto `M.qper`: cuando el gasto sube por vasodilatación esplácnica (cirrosis) o por el embarazo, solo una fracción del exceso llega a los demás tejidos. El lavado del sevoflurano en Child C vuelve de 48 % a 30,1 % de retraso y el midazolam del embarazo de +61 % a +54 % | Fisiología del gasto redistribuido; Tracy 2005 para la parte enzimática |
| Un solo factor de expansión del volumen hidrofílico | Campo `vdCritK` por ficha: la vancomicina recibe 1,67 veces el exceso y llega a 0,80 L/kg en shock séptico, los aminoglucósidos la mitad y suben 30 % | Udy 2013 (0,8 frente a 0,4 L/kg) |
| Insulina: pico a 0,43 h frente a 1,5–2,5 h publicadas | Absorción distribuida: cadena de tránsito de dos pasos (`ntr`) para el depósito subcutáneo, disponible para cualquier ficha de esa vía. Pico a 2,38 h y t½ aparente de 2,05 h, los dos dentro de la ficha. Enoxaparina y octreotida no la necesitan y no la usan | SmPC Actrapid 5.2 |
| Obesidad que no cambia peso ni talla | El estado fija el índice de masa corporal en 32,5, 37,5 y 45,0 kg/m², y de ahí sale la composición corporal: masa libre de grasa 65,1, 69,6 y 75,2 kg | Clasificación de la OMS; Janmahasatian 2005 |
| Infarto agudo con gasto conservado | Estado nuevo «con falla de bomba»: índice cardíaco 1,71 L/min/m², PAS 82, PAM 72, lactato 4,0, FR 24 con SpO₂ 93,4 % y FC 131. El infarto no complicado sigue con gasto conservado, que es lo correcto | SCAI etapa C (Baran 2019) |
| CYP1A2 ausente y magnitudes del embarazo por enzima y trimestre | Tabla de Tracy aplicada por enzima y trimestre, CYP1A2 incluido (×0,67, ×0,52 y ×0,35), y la vía asignada a las tres fichas que la usan de verdad: ondansetrón (0,15, nombrada en su ficha FDA), amitriptilina (0,07) y haloperidol (0,08). El CYP3A4 del primer trimestre ya coincide con lo medido | Tracy 2005; ficha FDA de ondansetrón |
| Midazolam en el embarazo: +61 % de depuración | Queda en +54 %, por encima del +38 % enzimático y sin duplicarlo: la diferencia es la fracción libre por la caída de albúmina, no un exceso de flujo hepático | Tracy 2005 |
| Inhibición de CYP2D6 de sertralina, escitalopram y fluoxetina | Se incorporaron **desipramina** y **metoprolol**, que son los sustratos de los propios estudios. Los tres cocientes quedan contrastados: sertralina ×1,20 frente a ×1,37 medido, escitalopram ×1,92 frente a ×2,0 y fluoxetina ×5,86 dentro del «más de 2 a 10 veces» de su ficha, con el orden de potencia correcto. Además el fenotipo lento reproduce el t½ del metoprolol (×2,19 frente a ×2,2 de su ficha) y el AUC de la desipramina (×6,65 frente a las 8 veces de la suya) | Alderman 1997; fichas FDA de escitalopram, fluoxetina, metoprolol y desipramina |
| β-oxidación sin salida en el monitor | Se incorporó **valproato**, con la β-oxidación mitocondrial como vía propia del motor (`box`, 42 % de la dosis). Con el defecto de la vía, una dosis terapéutica ya da amonio de 100 µmol/L y RASS −1,6, y la carnitina lo baja de 162 a 122 | Ficha FDA del ácido valproico 12.3 |
| Hipotermia: alcance del módulo | Tercer estado (30 °C, hipotermia accidental profunda: FC 38, RASS −2, índice de arritmia 30), piso del monitor bajado de 33 a 28 °C, y vía renal: la depuración cae a 88, 78 y 46 mL/min, sumando la calibración declarada y la caída de gasto por bradicardia | Tortorici 2007 para el citocromo; el efecto renal es calibración declarada |
| Quetiapina: Vss 2,8 frente a 10 L/kg | El 10 L/kg publicado es un volumen aparente (Vd/F): la comparación correcta es contra Vss/F del modelo, que da 6,5 y queda dentro de 2 veces. Se implementó en la herramienta de contraste (`VD_AP`) y el parámetro quedó marcado como ajustado, porque se fijó para conservar el t½ | Ficha FDA de quetiapina |

### Lo que el nivel 3 destapó, y cómo se cerró

Corregir el volumen por fármaco y las fichas nuevas dejó a la vista cuatro casos que primero se clasificaron como
inconsistencias de la fuente (nivel 4) y que, al buscar mejor, sí tenían corrección:

| Caso | Cómo se cerró |
|---|---|
| **Metoprolol**: su ficha pide 50 % de biodisponibilidad y a la vez un aclaramiento de 55 L/h, incompatibles en un hígado bien agitado | La medición directa existe: Regårdh, Jordö, Ervik et al. (Clin Pharmacokinet 1981;6:375–388) dieron 20 mg EV y 50 mg orales a seis sanos y midieron F 50 ± 11 %, aclaramiento 0,80 ± 0,11 L/min y t½ 4,2 ± 1,1 h. Con ese aclaramiento (48 L/h, no 55) la extracción es 0,59 y el modelo entrega 0,41, dentro de la desviación medida. La ficha del motor usa ahora esos parámetros y el t½ simulado (5,2 h) queda a 1,24 veces del rango publicado |
| **Cirrosis**, que hasta ahora solo se contrastaba contra la clasificación clínica | El mismo estudio midió diez cirróticos: F 84 %, aclaramiento 0,61 L/min, t½ 7,2 h, o sea exposición oral ×2,2 y t½ ×1,7. El motor da ×2,85 y ×1,60 en Child B: dos criterios nuevos, y la primera validación farmacocinética directa de la hepatopatía |
| **Losartán**: t½ simulado 0,88 h frente a las 2 h de su ficha | Los tres números de la ficha (aclaramiento 600 mL/min, volumen 34 L, t½ terminal 2 h) no cierran entre sí: con el volumen y el aclaramiento publicados la fase dominante dura 0,65 h, y las 2 h corresponden a una cola cuyo volumen implícito es 104 L, tres veces el publicado, y que lleva poca exposición. La referencia abarca ahora las dos fases (0,65–2 h) con esa aritmética escrita, y el modelo cae dentro, más cerca de la fase que concentra el área bajo la curva |
| **Hidrocortisona y dantroleno**: Vss 1,7 veces sobre y 1,9 veces bajo lo publicado | Ambas fichas usan ahora el volumen publicado (0,54 L/kg, el punto de 40 mg de la tabla de hidrocortisona; 0,70 L/kg, los 49,2 L del dantroleno). En hidrocortisona el costo es que el peak de 10 minutos queda algo bajo el medido, porque la unión a transcortina es saturable y el motor usa una unión fija. En dantroleno la Cmax de la ficha está medida en sangre total y queda fuera del contraste, declarada: convertir matrices necesita un cociente sangre:plasma que no se encontró publicado |

Con esto, las métricas de t½ quedan 64 de 64 dentro de 2 veces y las de volumen 35 de 36. La única que sigue fuera es
la succinilcolina, donde el dato publicado tiene desviación estándar mayor que la media.

## Nivel 3 — lo que queda

| Discrepancia | Qué exigiría corregirla |
|---|---|
| ECMO: adsorción irreversible al circuito (moderada) | Un término de pérdida irreversible con una tasa que la literatura ex vivo no permite trasladar a la clínica |
| Meropenem en el circuito de ECMO | Una fuente que separe la adsorción de su inestabilidad térmica |
| Neumonía grave con 18/min | Llegar a los 30/min del criterio de IDSA/ATS dejaba el pH en 7,55; se prefirió la hipoxemia correcta |
| Magnitud del CYP2C19 y de la filtración en el embarazo | Más fuentes numéricas por enzima y por trimestre |
| Hipotermia: punto medio del rango del citocromo | El rango publicado es 7 % a 22 % por grado; el motor toma 14,5 % y queda más marcado que la única medición directa (Empey 2012, en rata) |

## Nivel 4 — no se corrigen, y conviene que quede dicho por qué

| Caso | Por qué |
|---|---|
| Succinilcolina: Vss 0,1 frente a 0,006–0,016 L/kg | El dato de la ficha técnica tiene desviación estándar mayor que la media y es menor que el volumen sanguíneo |
| QT largo que no llega a 500 ms | Por diseño: el estado se suma al fármaco que alarga el QT |
| Índices de ansiedad, depresión, artritis y rinitis sin escala externa | Existen para que los fármacos tengan sobre qué actuar; no hay escala que el monitor calcule |
| Pralidoxima: rango que abarca dos posiciones | La discrepancia está en la literatura (nueve gatos de 1961 frente a Eyer), no en el modelo |
