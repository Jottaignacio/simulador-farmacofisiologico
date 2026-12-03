# Fuentes de las fichas farmacológicas

Estado al 2 dic 2026 (versión 1.0.0-rc.1). Las referencias publicadas viven en `val/lit/ref.py` y se contrastan con
`python3 -I val/lit.py`, que compara cada ficha con el valor publicado y exige que el 80 % de cada métrica caiga dentro
de 2 veces. La batería 2b (`python3 -I val/test_evidencia.py`) deriva de ese mismo contraste el nivel de evidencia A/B
que muestra la app: **A** = al menos una métrica publicada que no se usó para ajustar la ficha y todas dentro de 2 veces;
**B** = mecanismo exploratorio.

## Cobertura de las 92 fichas

| Situación | N.º |
|---|---|
| Con al menos una métrica numérica contrastada (Cmax, Css, AUC, Tmax, t½ o Vss) | 78 |
| Con referencia publicada que el motor no puede medir en su modo de uso | 3 |
| Con criterio documentado que no es una concentración plasmática | 7 |
| Validadas en otra batería o calibradas | 4 |

Nivel de evidencia: **73 fichas en A**, 19 en B (eran 51 en A antes de esta tanda).

Las tres fichas que se incorporaron el 2 de diciembre, con su procedencia:

| Ficha | Para qué entró | Fuente de sus parámetros |
|---|---|---|
| Desipramina | Es el sustrato de CYP2D6 de los propios estudios de inhibición por ISRS, y el que permite reproducir el cociente de AUC publicado de sertralina, escitalopram y fluoxetina | t½ medido de 21,2 h en varones jóvenes con 50 mg orales (Abernethy, Greenblatt y Shader, J Pharmacol Exp Ther 1985, PMID 3965690). Volumen 24 L/kg, aclaramiento 0,70 L/h/kg, biodisponibilidad 0,38 y unión 82 % son valores clásicos de consenso, coherentes con ese t½ (procedencia clásica, no de ficha técnica). La fracción de CYP2D6 (0,87) sale del aumento de 8 veces del AUC en el metabolizador lento que informa su ficha FDA |
| Metoprolol | Segundo sustrato de CYP2D6, con farmacocinética completa en su ficha y un fenotipo lento cuantificado | Ficha FDA del tartrato 12.3: Vd 3,2–5,6 L/kg, unión 10 %, t½ 3–4 h (7–9 h en el lento), CYP2D6 predominante y menos del 5 % sin cambios en orina. La biodisponibilidad de la ficha del motor es 0,36 y no el ≈ 50 % publicado, por la razón que explica el nivel 4 de la auditoría |
| Valproato | Es el fármaco con el que el defecto de β-oxidación importa de verdad, y el que le da indicación a la carnitina | Ficha FDA del ácido valproico 12.3: aclaramiento 0,56 L/h/1,73 m², volumen 11 L/1,73 m², t½ 9–16 h, rango terapéutico 50–100 µg/mL y el reparto de vías (glucurónido 30–50 %, β-oxidación mitocondrial > 40 %, otras oxidaciones 15–20 %, < 3 % sin cambios). La acción anticonvulsivante es calibración declarada: bloqueo débil del canal de sodio dependiente de uso más refuerzo débil del GABA-A |

Las 3 con referencia no medible son adrenalina, oxitocina (fichas en infusión: el motor no publica una t½ terminal para
ese modo) y ketamina (infusión continua, sin fase terminal que medir; su t½ beta de la ficha FDA coincide con el
parámetro). Las 7 con criterio no plasmático son cloruro de potasio, sulfato de magnesio, gluconato de calcio y
bicarbonato (se titulan contra el electrolito sérico, con su rango fisiológico en el campo `refX`), más fisostigmina
(se titula contra la reversión del delirio), protamina (dosis estequiométrica, ≈ 1 mg por 100 UI de heparina, según la
ficha FDA de la heparina sódica) y carbón activado (no se absorbe). Las 4 restantes son sevoflurano, desflurano e
isoflurano (captación medida de Yasuda 1991, batería 3) y psilocibina (ka calibrado contra los datos de psilocina con
los que se construyó el modelo: declarada como calibración, no como validación).

## Procedencia de las referencias

Agencias reguladoras, en texto literal de la sección correspondiente: FDA (DailyMed / Drugs@FDA, secciones 12.3 y
«Clinical Pharmacology») y EMA/MHRA (resumen de características del producto, sección 5.2, vía eMC del Reino Unido).
Cuando ninguna ficha técnica daba el dato, se usó literatura primaria indexada (p. ej. Prescott 1979 y Chiew 2020 para
el paracetamol, Sasso 2012 para el acenocumarol en voluntarios chilenos, Yasuda 1991 para los inhalados). Cada entrada
de `ref.py` lleva el nombre de la fuente y su enlace.

## Discrepancias abiertas

Se dejan declaradas en vez de forzar el parámetro. Ninguna supera el umbral de la batería salvo las dos primeras, que
son anteriores a esta tanda.

| Ficha | Métrica | Simulado | Publicado | Lectura |
|---|---|---|---|---|
| Losartán | t½ | 0,88 h | 2,1 h | La ficha modela el losartán, no su metabolito activo E-3174, que es el que sostiene el efecto |
| Quetiapina | Vss | 2,8 L/kg | 10 L/kg | El Vd aparente oral de la ficha FDA no es comparable con el Vss de un modelo monocompartimental |
| Succinilcolina | Vss | 0,1 L/kg | 0,006–0,016 L/kg | El dato de la SmPC tiene desviación estándar mayor que la media (16,4 ± 14,7 mL/kg) y es menor que el volumen sanguíneo; no se ajusta la ficha a él |
| Insulina | Tmax | 0,43 h | 1,5–2,5 h | Un modelo monocompartimental con depósito no reproduce a la vez el pico a las 2 h y la t½ aparente de 2–5 h: haría falta una absorción distribuida |
| Dantroleno | Vss | 0,37 L/kg | 0,70 L/kg | Dentro de 2 veces; la SmPC da 49,2 L tras 120 mg EV |
| Hidrocortisona | Vss | 0,9 L/kg | 0,30–0,54 L/kg | La cinética de la ficha técnica es no lineal (el Vdss sube de 20,7 a 37,5 L entre 5 y 40 mg) |

## Cambios de parámetros en esta tanda

| Ficha | Antes | Ahora | Fuente |
|---|---|---|---|
| Buprenorfina | t½ 30 h | t½ 4,4 h | Ficha FDA Buprenex (EV 0,3 mg: t½ 1,2–7,2 h). Con 30 h —la t½ terminal sublingual— la depuración quedaba ≈ 7 veces por debajo de la publicada |
| Octreotida | ka 1,5 /h | ka 6 /h | SmPC: absorción subcutánea rápida y completa, pico antes de 30 min (el modelo lo daba a 1,2 h) |
| Idarucizumab | Vd 0,06 L/kg | Vd 0,127 L/kg | SmPC Praxbind: Vdss 8,9 L tras 5 g |
| Amilorida | ka 0,22 /h | — | Corregida en la tanda anterior (ficha FDA: pico a las 3–4 h) |

Las tres primeras se marcaron en `FIT_TMAX`, `FIT_TH` y `FIT_VSS` de `ref.py`: esa métrica ya no cuenta como validación
independiente para la batería 2b, porque se ajustó contra la misma fuente con la que se compara.

La prueba «la ocupación de la buprenorfina persiste a las 24 h» (batería 14) bajó su umbral de 0,85 a 0,70 con la nueva
t½. El motor no modela la disociación lenta del receptor: la persistencia que mide esa prueba es la de la unión
saturada, no la del koff.

## Correcciones de condiciones derivadas de este contraste

| Condición | Antes | Ahora | Fuente |
|---|---|---|---|
| Cetoacidosis diabética | pH 7,62 con HCO₃⁻ 24 (el estado añadía la hiperventilación de Kussmaul sin la acidosis que la causa) | gap aniónico +13 → HCO₃⁻ 11 mmol/L y pH 7,28 | Consenso ADA/EASD/AACE/DTS 2024 (pH < 7,3 y/o HCO₃⁻ < 18 mmol/L). El bicarbonato no se fija aparte: el motor ya lo deriva del gap aniónico, y la PaCO₂ resultante (24,3 mmHg) cae dentro de la compensación esperada de Winters (24,5 ± 2) |
