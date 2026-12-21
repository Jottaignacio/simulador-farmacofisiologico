# Validación externa

El paquete completo para los revisores (perfiles, material que reciben, entregables R1–R6, formularios por dominio, registro de discrepancias, dictamen y flujo) está en el documento «Paquete de validación externa · Simulador Farmacofisiológico» del autor. Este archivo resume lo que el repositorio aporta a ese paquete.

| Entregable del autor | Dónde se genera |
|---|---|
| E1 · Versión candidata | Instaladores del borrador de versión (GitHub Releases) y `dist/web/` |
| E3 · Contraste de condiciones | `node val/test_lit_condiciones.js` → `val/condiciones_contraste.json` |
| E7 · Informe de las baterías | `bash val/test_todo.sh` |
| E9 · Limitaciones y pendientes | Filas «pendiente» de los contrastes, sección «Próxima fase» del pie de la app y `CHANGELOG.md` |

Ningún dominio se declara «revisado externamente» sin los entregables R1–R6 firmados. Hasta entonces, la versión se publica como candidata (`-rc`).

## Contraste de condiciones clínicas (E3)

Las 54 condiciones del motor quedan contrastadas, repartidas en tres tandas, la batería de terapias extracorpóreas (hipotermia) y la batería 14.

| Tanda | Qué cubre | Cómo se corre | Salida |
|---|---|---|---|
| 1 | ERC, LRA, insuficiencia cardíaca (reducida y preservada), sepsis, cirrosis Child, hepatopatía aguda e hipoalbuminemia (23 criterios) | `node val/test_lit_condiciones.js` | `val/condiciones_contraste.json` |
| 2 | Crisis hiperglucémicas, diabetes, hipertensión, fibrilación auricular, bradiarritmia, aclaramiento renal aumentado, metahemoglobinemia, anafilaxia, asma, EPOC, neumonía, QT largo, desnutrición y obesidad (35 criterios) | `node val/test_lit_condiciones2.js` | `val/condiciones_contraste2.json` |
| 3 | Dislipidemia, edema, edema pulmonar, infarto, tiroides, epilepsia, dolor, obstétricas, déficit de antitrombina, toxídromes colinérgico y sedante, digestivas, ansiedad, depresión, artritis, rinitis, butirilcolinesterasa, hipertermia maligna, G6PD, serotoninérgico, paracetamol, alcohol y β-oxidación (30 criterios) | `node val/test_lit_condiciones3.js` | `val/condiciones_contraste3.json` |
| 14 | Toxídromes opioide, anticolinérgico y simpaticomimético, dependencia a opioides y la cascada del paracetamol | `node val/test_cascadas.js` | — |

## Otros contrastes con la literatura (E3 y E5)

| Batería | Qué cubre | Cómo se corre | Salida |
|---|---|---|---|
| Interacciones | Los 7 inhibidores y 2 inductores del motor: 5 pares con cociente de AUC publicado y los demás con motivo declarado (10 criterios) | `node val/test_lit_interacciones.js` | `val/interacciones_contraste.json` |
| Pediatría y embarazo | Maduración enzimática, alometría de la depuración y cambios por trimestre contra Tracy 2005 y Pennell 2008 (22 criterios) | `node val/test_lit_pediatria_embarazo.js` | `val/pediatria_embarazo_contraste.json` |
| Terapias extracorpóreas e hipotermia | TRRC, hemodiálisis intermitente y ECMO contra Boereboom 1999 y Shekar 2012; módulo de hipotermia contra Tortorici 2007 y Empey 2012 (18 criterios) | `node val/test_lit_extracorporeas.js` | `val/extracorporeas_contraste.json` |

Las filas `pendiente` de esos JSON son las discrepancias encontradas y todavía no corregidas, cada una con su
severidad y su fuente: son el insumo del entregable E9 (limitaciones). Las filas `criterio` son definiciones
publicadas que el motor tiene que cumplir; si una falla, la batería falla. Para juntar todos los pendientes:

```
grep -h '"severidad"' val/*_contraste*.json | sort | uniq -c
```

En total: **185 criterios y 8 discrepancias documentadas** (7 leves y 1 moderada, ninguna grave). La auditoría del 2 de diciembre, con su clasificación por prioridad y lo que se corrigió en cada nivel, está en [AUDITORIA.md](AUDITORIA.md).

### Discrepancias moderadas abiertas (resumen)

| Dónde | Qué |
|---|---|
| Obesidad | El estado no cambia el peso ni la talla del paciente: el índice de masa corporal sigue siendo el del peso que se cargó |
| ECMO | El circuito secuestra de forma reversible y reproduce el peak más bajo y el volumen aparente mayor, pero no la adsorción irreversible al PVC y a la membrana, que obligaría a subir también la dosis de mantención |

El resto de lo que estaba abierto se corrigió el 2 de diciembre: trombocitopenia de la sepsis, de la cirrosis y de la
preeclampsia; circulación hiperdinámica de la cirrosis; retención de CO₂ en la exacerbación de EPOC; hipoxemia de la
neumonía grave y de la crisis asmática; acidosis y anemia de la ERC G4–G5; caída de la albúmina en el embarazo; presión
de la crisis hipertensiva y de la preeclampsia grave; acidosis de la diarrea; taquicardia de la tirotoxicosis; y el
volumen de distribución del séptico en terapia de reemplazo renal. Detalle y fuentes en [AUDITORIA.md](AUDITORIA.md).

## Farmacocinética observada por fármaco y población (línea 5)

`datos/pk_observada.json` reúne Cmax, Tmax, AUC, t½ y volumen de distribución (y aclaramiento como dato de apoyo)
medidos en personas, por fármaco, población y régimen, para contrastar el simulador con datos publicados. Cada fila
es una fuente, una población y una dosis, con los valores en las unidades de la fuente, el nivel de la fuente
(A ficha técnica, B estudio primario con PMID o DOI, C fuente terciaria) y si el valor se leyó en la fuente
(`verificado`). Una fila no verificada lleva la nota «no verificado por humanos». Ningún valor se completa por
analogía: si la fuente no lo da, la métrica falta. Cuando la fuente leída no publica ninguna métrica, el fármaco va
en `farmacos_sin_datos`, con su fuente y la nota de qué falta, para que `filas` solo tenga valores contrastables y
para no repetir la búsqueda. La tabla se entrega por lotes; `node val/test_pk_observada.js` (batería 25) revisa solo
su formato. La comparación con el simulador es una batería aparte.

Una fila puede declarar en `no_comparable` las métricas que, aun bien medidas, no se pueden contrastar con lo que el
motor produce, cada una con su motivo. Es para la métrica que mide otra cosa, no para la que el motor predice mal: la
t½ de 15,1 h de la morfina endovenosa es la fase terminal lenta que
[Hasselström 1993](https://doi.org/10.2165/00003088-199324040-00007) midió con muestreo de 72 h y atribuyó al ciclo
enterohepático, mientras el motor simula la fase β, que la fila de
[Stanski 1978](https://doi.org/10.1002/cpt197824152) contrasta con t½β de 2,9 h. La batería 29 deja esas métricas
fuera del contraste con su motivo a la vista y las cuenta aparte, de modo que el piso de la línea de base no baja al
quitarlas: solo se puede dejar de comparar algo declarándolo y diciendo por qué.

## Farmacocinética del motor contra lo publicado (batería 29)

`node val/test_pk_externa.js [--informe]` contrasta Cmax, Tmax y t½ del motor con las filas de adultos sanos y dosis
única de esa tabla, con el criterio habitual del factor de dos. Hoy caen dentro **65 de 65 comparaciones** en 19
fármacos (Cmax 23/23, Tmax 20/20, t½ 22/22), con dos filas que declaran una métrica como no comparable y dicen por
qué: la t½ terminal de morfina endovenosa y la Cmax de dantroleno, medida en sangre total.

### El volumen central frente a un bolo (meropenem)

La Cmax de meropenem 1 g en bolo de 5 minutos era la última que quedaba fuera: 45,8 frente a los 112 mg/L de la ficha
FDA, mientras el mismo gramo en infusión de 30 minutos sí caía dentro. No fallaba el aclaramiento ni el Vd de la ficha,
sino el criterio con que el solucionador funde tejidos en el volumen central. Fundía todo tejido cuyo cociente Q/(V·Kp)
pasara de 4 por hora, que es equilibrar con una semivida de unos 10 minutos. Con los Kp de meropenem el músculo queda en
5,14 por hora (28 L de volumen, semivida de equilibrio de unos 8 minutos) y entraba en el fundido, así que el peak de
un bolo de 5 minutos se repartía de entrada en los 21 L del Vss en vez de hacerlo en el volumen central y distribuirse
después.

Los 112 mg/L de la ficha implican un volumen inicial de unos 8,9 L (0,127 L/kg) en el adulto sano. En el paciente
crítico, [Pařízková 2021](https://doi.org/10.1186/s13054-021-03680-9) (PubMed, PMID 34274013) mide un volumen central
bicompartimental de 14,9 ± 3,5 L con sobrecarga de fluidos y 13,5 ± 4,1 L sin ella, y
[De Sutter 2023](https://doi.org/10.1124/dmd.122.001129) (PubMed, PMID 36639242) trata el músculo como cámara propia al
evaluar modelos PBPK de betalactámicos en grasa, hueso y músculo. El arreglo pasó por dos etapas dentro de esta misma
versión. Primero la ficha declaró `lento: ['musculo']`, el campo con el que un fármaco deja un tejido fuera del
fundido: el volumen central pasó de 21,0 a 9,9 L en el sano, 11,9 L en sepsis y 14,7 L en shock séptico, del orden de
lo que miden esas fuentes, y la Cmax del bolo subió a 69,9 mg/L (razón 1,60). Después el umbral general subió a 40 por
hora para todo el vademécum, con lo que el campo sobra y se quitó. Con el umbral nuevo tampoco se funden grasa, piel,
hueso y el resto, así que el volumen central baja a 5,0 L en el sano, 5,6 L en sepsis y 6,4 L en shock séptico, y la
Cmax del bolo llega a 86,2 mg/L frente a los 112 de la ficha (razón 1,30). Conviene decirlo claro: el observable
mejora, pero ese volumen central queda ahora por debajo de los 13,5–14,9 L que mide Pařízková. No son del todo la
misma magnitud, porque un V1 ajustado con dos compartimentos absorbe los tejidos rápidos que aquí van por separado,
así que la comparación con esas fuentes vale como orden de magnitud y no como ajuste. El Vd total, la t½ y la
exposición no cambian en ninguna de las dos etapas: lo único que cambia es el peak.

El volumen de distribución total en las condiciones que el motor ya modela concuerda aparte con lo publicado. Con
sepsis el motor expande el agua hidrofílica un 25 % y da un Vss de 26,3 L, frente a los 23,7 L que mide
[Jaruratanasirikul 2015](https://doi.org/10.1128/AAC.04166-14) (PubMed, PMID 25753628) en la fase temprana de sepsis
grave y shock séptico (razón 1,11). Con shock séptico expande un 60 % y da 33,6 L, frente a los 33,0 L a 73 kg de
[Ulldemolins 2015](https://doi.org/10.1128/AAC.00712-15) (PubMed, PMID 26124172) en shock séptico con depuración
extracorpórea continua (razón 1,02). El arreglo del volumen central no toca esas condiciones: cambia cómo se reparte
el peak dentro del mismo volumen total.

El criterio general subió de 4 a 40 por hora para todo el vademécum, que es lo que los gases ya usaban desde v61
porque equivale a equilibrar dentro de un paso de integración (DT de 0,025 h). Mejora la estabilidad numérica, mueve
el perfil de 39 de los 92 fármacos y saca la Cmax de dantroleno del factor de dos, que por eso queda declarada no
comparable. El CHANGELOG de la 1.0.0-rc.8 lo detalla con las cifras.
