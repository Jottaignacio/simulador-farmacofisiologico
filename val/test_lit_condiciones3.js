// Condiciones clínicas, tercera tanda: las que quedaban sin contraste (v1.0.0-rc.1)
'use strict';
/* Uso: node val/test_lit_condiciones3.js   → val/condiciones_contraste3.json
   Cubre las 20 condiciones que no estaban en las tandas 1 y 2 ni en la batería 14 (toxídromes opioide,
   anticolinérgico, simpaticomimético, serotoninérgico, metahemoglobinemia, paracetamol y dependencia a opioides).
   Mismo esquema: filas «criterio» (si fallan, falla la batería) y filas «pendiente» (discrepancia o límite declarado).
   Varias de estas condiciones no tienen definición numérica publicada que el monitor pueda reproducir: en esas se
   comprueba que el mecanismo declarado en su procedencia sea el que el motor ejecuta, y así queda dicho. */
const fs = require('fs'), path = require('path');
eval(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8') + ';global.E={DT,simulate,healthyPt,initCref,DB,baselineV,patientModel,bodyComp,pdAt,CSRC}');
E.initCref();
const P = c => Object.assign(E.healthyPt(70), c || {});
const V = (c, st) => E.baselineV(c ? P({ conds: { [c]: { st } } }) : P());
const M = (c, st) => E.patientModel(c ? P({ conds: { [c]: { st } } }) : P());
const v0 = V(), M0 = M(), filas = []; let n = 0, bad = 0;
const SRC = {
  scai: 'Baran et al., «SCAI clinical expert consensus statement on the classification of cardiogenic shock», Catheter Cardiovasc Interv 2019;94:29–37 (etapa C: índice cardíaco < 2,2 L/min/m², PAS < 90 o PAM < 65 mmHg, lactato > 2 mmol/L)',
  vpa: 'Ficha FDA del ácido valproico, secciones 5.1 y 5.6 y 12.3 (β-oxidación mitocondrial > 40 % de la dosis; hiperamonemia con encefalopatía, también sin elevación de transaminasas y en presencia de trastornos del ciclo de la urea o mitocondriales; carnitina en el manejo)',
  accaha: 'Grundy et al., 2018 AHA/ACC/Multisociety Cholesterol Guideline: un LDL ≥ 190 mg/dL define hipercolesterolemia grave e indica estatina de alta intensidad sin calcular riesgo',
  acog: 'ACOG, criterios de preeclampsia con signos de gravedad: presión ≥ 160/110 mmHg, plaquetas < 100 000/µL y transaminasas al menos al doble del límite normal',
  burch: 'Burch y Wartofsky, Endocrinol Metab Clin North Am 1993;22:263-77 (PMID 8325286), escala de referencia de la tormenta tiroidea. Sus umbrales de puntaje no se verificaron contra el texto original en esta sesión',
  at: 'Mecanismo publicado de la resistencia a la heparina: la heparina no fraccionada actúa como cofactor de la antitrombina, así que con antitrombina deficiente la misma dosis alarga menos el TTPa',
  colin: 'Toxídrome colinérgico descrito: miosis, bradicardia, secreciones y debilidad (el muscarínico domina el cuadro)',
  motor: 'Procedencia declarada por el propio motor para esa condición (CSRC en engine.js)',
  bche: 'Procedencia declarada por el motor (actividad plasmática 0,4 en el heterocigoto y 0,05 en el homocigoto atípico) y consecuencia publicada: el bloqueo con succinilcolina pasa de minutos a horas',
  hm: 'Mecanismo publicado de la hipertermia maligna: los halogenados y la succinilcolina abren el RYR1 en el portador de la variante, y el dantroleno lo bloquea',
  g6pd: 'El azul de metileno necesita NADPH de la vía de las pentosas para reducir la metahemoglobina, de modo que en el déficit de G6PD pierde eficacia (y puede causar hemólisis), lo que lo hace una contraindicación clásica',
  hunter: 'Criterios de Hunter del síndrome serotoninérgico: clonus espontáneo, inducible u ocular, agitación, diaforesis, temblor, hipertonía e hipertermia sobre 38 °C',
  para: 'Historia natural publicada de la sobredosis de paracetamol: el daño aparece entre las 24 y 72 h con ALT sobre 1 000 U/L y coagulopatía, que es la base de los criterios de King\'s College',
  oh: 'Mecanismo publicado del alcoholismo crónico: induce el CYP2E1 y deplete el glutatión hepático, lo que desplaza el paracetamol hacia NAPQI',
  diarrea: 'La diarrea secretora pierde potasio y bicarbonato por las heces, de modo que cursa con hipokalemia y acidosis metabólica hiperclorémica',
};
const crit = (cond, est, nombre, valor, esperado, ok, fuente) => { n++; if (!ok) bad++;
  filas.push({ tipo: 'criterio', cond, est, nombre, valor, esperado, resultado: ok ? 'conforme' : 'no conforme', fuente });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${cond} ${est} · ${nombre}: ${valor} (esperado ${esperado})`); };
const pend = (cond, est, nombre, valor, esperado, sev, nota, fuente) => { filas.push({ tipo: 'pendiente', cond, est, nombre, valor, esperado, severidad: sev, nota, fuente });
  console.log(`INFO  pendiente [${sev}] ${cond} ${est} · ${nombre}: ${valor} frente a ${esperado} — ${nota}`); };
const f0 = x => (+x).toFixed(0), f1 = x => (+x).toFixed(1), f2 = x => (+x).toFixed(2);

// ── Dislipidemia: único umbral numérico publicado del grupo cardiovascular restante
{ const c = V('dislip', 'ctrl'), nc = V('dislip', 'noc');
  crit('Dislipidemia', 'no controlada', 'LDL (mg/dL)', f0(nc.ldl), '≥ 190 (hipercolesterolemia grave)', nc.ldl >= 190, SRC.accaha);
  crit('Dislipidemia', 'controlada', 'LDL (mg/dL)', f0(c.ldl), `entre el basal (${f0(v0.ldl)}) y el no controlado (${f0(nc.ldl)})`, c.ldl > v0.ldl && c.ldl < nc.ldl, SRC.accaha); }

// ── Edema generalizado y edema pulmonar
{ const l = M('edema', 'leve'), g = M('edema', 'grave');
  crit('Edema generalizado', 'leve y grave', 'volumen de distribución hidrofílico y albúmina', `Vd hidro ×${f2(l.vdHyd / M0.vdHyd)} y ×${f2(g.vdHyd / M0.vdHyd)}; albúmina ${f1(g.alb)} g/dL`,
    'el mecanismo declarado: diluye los hidrofílicos, enlentece la absorción oral y baja la albúmina', g.vdHyd > l.vdHyd && l.vdHyd > M0.vdHyd && g.alb < M0.alb && g.ka < M0.ka, SRC.motor);
  const e = V('edemapulm', 'act');
  crit('Edema pulmonar agudo', 'activo', 'SpO₂ y frecuencia respiratoria', `SpO₂ ${f1(e.spo2)} %, FR ${f0(e.rr)}/min, PaCO₂ ${f1(e.paco2)}`,
    'hipoxemia (< 93 %) con taquipnea (> 25/min) e hipocapnia', e.spo2 < 93 && e.rr > 25 && e.paco2 < 40, SRC.motor); }

// ── Infarto agudo
{ const r = V('iam', 'rec'), a = V('iam', 'agudo');
  crit('Infarto agudo', 'reciente y en curso', 'índice de arritmia', `${f0(r.arr)} y ${f0(a.arr)} frente a ${f0(v0.arr)} basal`, 'creciente con la agudeza', r.arr > v0.arr && a.arr > r.arr, SRC.motor);
  // El infarto no complicado cursa con gasto conservado: la respuesta simpática compensa la caída de contractilidad.
  // Eso no es un defecto del modelo, es la fisiología, y por eso la caída de gasto necesita su propio estado.
  crit('Infarto agudo', 'en curso', 'gasto cardíaco conservado', `gasto ×${f2(a.co / v0.co)}, PAS ${f0(a.sbp)} frente a ${f0(v0.sbp)} basal`,
    'gasto dentro de ±20 % del basal: el infarto sin falla de bomba no cursa con shock', a.co / v0.co > 0.8 && a.co / v0.co < 1.2, SRC.scai);
  // v1.0.0-rc.1: estado nuevo de falla de bomba, contrastado contra la definición de shock cardiogénico de SCAI etapa C
  const sh = V('iam', 'falla'), bsa = Math.sqrt(172 * 70 / 3600), ic = sh.co / bsa;
  crit('Infarto agudo', 'con falla de bomba', 'índice cardíaco (L/min/m²)', f2(ic),
    'menor que 2,2 L/min/m², que es el umbral hemodinámico de la etapa C de SCAI', ic < 2.2, SRC.scai);
  crit('Infarto agudo', 'con falla de bomba', 'presión y lactato', `PAS ${f0(sh.sbp)} mmHg, PAM ${f0(sh.map)} mmHg, lactato ${f1(sh.lact)} mmol/L`,
    'PAS < 90 mmHg o PAM < 65 mmHg, con lactato > 2 mmol/L (etapa C de SCAI)', (sh.sbp < 90 || sh.map < 65) && sh.lact > 2, SRC.scai);
  crit('Infarto agudo', 'con falla de bomba', 'congestión y taquicardia', `FR ${f0(sh.rr)}/min, SpO₂ ${f1(sh.spo2)} %, FC ${f0(sh.hr)}/min`,
    'taquipnea con hipoxemia por congestión pulmonar y taquicardia compensadora', sh.rr > 22 && sh.spo2 < 95 && sh.hr > 100, SRC.scai);
  crit('Infarto agudo', 'tres estados', 'gradiente de gravedad', `gasto ×${f2(r.co / v0.co)}, ×${f2(a.co / v0.co)} y ×${f2(sh.co / v0.co)}`,
    'el gasto cae solo en el estado con falla de bomba', sh.co < a.co * 0.75 && sh.co < r.co * 0.75, SRC.scai); }

// ── Tiroides
{ const hc = V('hiper', 'comp'), ht = V('hiper', 'tox'), oc = V('hipo', 'comp'), om = V('hipo', 'mix');
  crit('Hipertiroidismo', 'compensado y tirotóxico', 'frecuencia, temperatura y metabolismo', `${f0(hc.hr)} → ${f0(ht.hr)} lpm; ${f1(hc.temp)} → ${f1(ht.temp)} °C; metabolismo ${f0(hc.metab)} → ${f0(ht.metab)} %`,
    'los tres crecen con la gravedad', ht.hr > hc.hr && ht.temp > hc.temp && ht.metab > hc.metab, SRC.burch);
  crit('Hipertiroidismo', 'tirotóxico', 'frecuencia cardíaca y temperatura', `${f0(ht.hr)} lpm con ${f1(ht.temp)} °C`,
    'taquicardia marcada (> 110 lpm) con fiebre, el cuadro que puntúa la escala', ht.hr > 110 && ht.temp >= 38, SRC.burch);
  crit('Hipotiroidismo', 'mixedematoso', 'frecuencia, temperatura y metabolismo', `${f0(om.hr)} lpm, ${f1(om.temp)} °C, metabolismo ${f0(om.metab)} %`,
    'bradicardia, hipotermia y metabolismo bajo (el cuadro mixedematoso)', om.hr < 60 && om.temp < 36 && om.metab < 80, SRC.motor);
  crit('Hipotiroidismo', 'compensado frente a mixedematoso', 'gradación', `metabolismo ${f0(oc.metab)} % y ${f0(om.metab)} %`, 'el compensado casi normal y el mixedematoso claramente bajo', oc.metab > 90 && om.metab < oc.metab, SRC.motor); }

// ── Epilepsia y dolor
{ const c = V('epi', 'ctrl'), cr = V('epi', 'crisis');
  crit('Epilepsia', 'controlada y en crisis', 'umbral convulsivo (%)', `${f0(c.seiz)} y ${f0(cr.seiz)} frente a ${f0(v0.seiz)} basal`, 'el umbral baja, y más en la crisis', c.seiz < v0.seiz && cr.seiz < c.seiz, SRC.motor);
  const da = V('dolorA', 'act'), dc = V('dolorC', 'act');
  crit('Dolor', 'agudo y crónico', 'EVA (/10)', `${f1(da.eva)} y ${f1(dc.eva)}`, 'dolor moderado a intenso (EVA ≥ 4), que es lo que justifica analgesia', da.eva >= 4 && dc.eva >= 4, SRC.motor); }

// ── Complicaciones obstétricas
{ const pe = V('embarazo', 'pe'), hpp = V('embarazo', 'hpp'), pa = V('embarazo', 'parto');
  crit('Preeclampsia severa', 'activa', 'transaminasas', `ALT ${f0(pe.alt)} U/L frente a ${f0(v0.alt)} basal`, 'al menos el doble del basal (criterio de gravedad)', pe.alt >= 2 * v0.alt, SRC.acog);
  crit('Preeclampsia severa', 'activa', 'presión y umbral convulsivo', `${f0(pe.sbp)}/${f0(pe.dbp)} mmHg, umbral convulsivo ${f0(pe.seiz)} %`, 'hipertensión marcada con umbral convulsivo bajo', pe.sbp > 140 && pe.dbp > 90 && pe.seiz < v0.seiz, SRC.acog);
  crit('Preeclampsia severa', 'activa', 'presión arterial (mmHg)', `${f0(pe.sbp)}/${f0(pe.dbp)}`, '≥ 160/110 (criterio de gravedad)', pe.sbp >= 160 || pe.dbp >= 110, SRC.acog);
  crit('Preeclampsia severa', 'activa', 'recuento plaquetario (×10⁹/L)', f0(pe.pltc), '< 100 000/µL (criterio de gravedad)', pe.pltc < 100, SRC.acog);
  crit('Hemorragia posparto', 'activa', 'hemodinamia y coagulación', `PAS ${f0(hpp.sbp)}, FC ${f0(hpp.hr)} lpm, INR ${f2(hpp.inr)}, lactato ${f1(hpp.lact)}`,
    'hipotensión relativa con taquicardia, coagulopatía y lactato alto', hpp.sbp < v0.sbp && hpp.hr > v0.hr && hpp.inr > v0.inr && hpp.lact > v0.lact, SRC.motor);
  crit('Trabajo de parto', 'activo', 'tono uterino', `${f0(pa.uterus)} %`, 'por sobre el basal (es la diana de la oxitocina y de los tocolíticos)', pa.uterus > 100, SRC.motor); }

// ── Déficit de antitrombina: resistencia a la heparina
{ const aptt = pt => { const s = E.simulate([{ id: 'heparina', dose: 5000, mode: 'repetida', tau: 8, start: 0, bolus: true }], pt, 24, true); const t = E.pdAt(s, 20); return t && t.v ? t.v.aptt : null; };
  const nor = aptt(P()), par = aptt(P({ conds: { atdef: { st: 'par' } } })), sev = aptt(P({ conds: { atdef: { st: 'sev' } } }));
  crit('Déficit de antitrombina', 'parcial y severo', 'TTPa con heparina 5 000 UI c/8 h', `${f0(nor)} s normal → ${f0(par)} s parcial → ${f0(sev)} s severo`,
    'la misma dosis alarga menos el TTPa (resistencia a la heparina), y menos aún en el déficit severo', par < nor && sev < par, SRC.at);
  crit('Déficit de antitrombina', 'basal', 'sin heparina no cambia nada', `TTPa basal ${f0(V('atdef', 'sev').aptt)} s frente a ${f0(v0.aptt)} s`,
    'el déficit solo se manifiesta al dar heparina', Math.abs(V('atdef', 'sev').aptt - v0.aptt) < 1, SRC.at); }

// ── Toxídromes que no cubre la batería 14
{ const co = V('txcolin', 'sev'), se = V('txsed', 'sev');
  crit('Toxídrome colinérgico', 'grave', 'pupila y frecuencia', `pupila ${f1(co.pupil)} mm, FC ${f0(co.hr)} lpm`, 'miosis (< 3 mm) con bradicardia relativa', co.pupil < 3 && co.hr < v0.hr, SRC.colin);
  crit('Toxídrome sedante-hipnótico', 'grave', 'conciencia y ventilación', `RASS ${f1(se.rass)}, FR ${f1(se.rr)}/min`, 'sedación profunda con hipoventilación', se.rass <= -3 && se.rr < v0.rr, SRC.motor); }

// ── Digestivas
{ const d = V('diarrea', 'sev'), c = V('constip', 'sev'), ds = V('distension', 'sev');
  crit('Diarrea', 'severa', 'potasio y motilidad', `K⁺ ${f1(d.k)} mmol/L, motilidad ${f0(d.motil)} %`, 'hipokalemia con motilidad aumentada', d.k < 3.5 && d.motil > 100, SRC.diarrea);
  { const esp = 1.5 * d.hco3 + 8;
    crit('Diarrea', 'severa', 'bicarbonato, gap aniónico y compensación', `HCO₃⁻ ${f1(d.hco3)} mmol/L con gap ${f1(d.ag)}, PaCO₂ ${f1(d.paco2)} frente a ${f1(esp)} esperada, pH ${(+d.ph).toFixed(2)}`,
      'acidosis metabólica de gap normal (pérdida fecal de bicarbonato) con compensación respiratoria dentro de ± 2 mmHg', d.hco3 < 22 && d.ag < 12 && Math.abs(d.paco2 - esp) <= 2, SRC.diarrea); }
  crit('Constipación y distensión', 'severas', 'motilidad', `${f0(c.motil)} % y ${f0(ds.motil)} % frente a ${f0(v0.motil)} basal`, 'motilidad reducida en ambas', c.motil < v0.motil && ds.motil < v0.motil, SRC.motor); }

// ── Condiciones sin anclaje numérico publicado: se comprueba el mecanismo declarado
{ const ar = V('ar', 'brote'), ri = V('rinitis', 'per'), an = V('ansiedad', 'crisis'), de = V('depre', 'sev');
  crit('Artritis reumatoide y rinitis', 'brote y persistente', 'respuesta inflamatoria', `${f0(ar.infl)} % y ${f0(ri.infl)} % frente a ${f0(v0.infl)} basal`, 'inflamación aumentada, más en el brote articular', ar.infl > ri.infl && ri.infl > v0.infl, SRC.motor);
  crit('Ansiedad', 'crisis', 'ansiedad y respuesta autonómica', `índice ${f0(an.anx)} %, FC ${f0(an.hr)} lpm, FR ${f1(an.rr)}/min`, 'ansiedad alta con taquicardia y taquipnea', an.anx > 50 && an.hr > v0.hr && an.rr > v0.rr, SRC.motor);
  crit('Depresión', 'severa', 'índice de ánimo', `${f0(de.mood)} %`, 'por sobre el basal (el índice mide carga sintomática, no bienestar)', de.mood > V('depre', 'mod').mood, SRC.motor);
  pend('Ansiedad, depresión, artritis y rinitis', 'todas', 'magnitudes', 'índices sin unidad clínica externa', 'no hay escala publicada que el monitor reproduzca (HAM-A, PHQ-9, DAS28 no están modelados)', 'leve',
    'estas cuatro condiciones existen para que los fármacos psicotrópicos y antiinflamatorios tengan sobre qué actuar y para los casos de interacción. Sus índices son calibración declarada: la dirección es verificable, la magnitud no tiene referente externo. No se contrastan contra escalas clínicas porque el motor no las calcula', SRC.motor); }

// ── Condiciones enzimáticas y farmacogenéticas, y los dos toxídromes que faltaban
{ const A = (pt, id, dose, H) => { const s = E.simulate([{ id, dose, mode: 'unica', tau: 24, start: 0, bolus: true }], pt, H, true);
    const c = s.comps.find(x => x.kind === 'p'); let a = 0; for (let i = 1; i < c.C.length; i++) a += (c.C[i] + c.C[i - 1]) / 2 * E.DT; return a * (c.D.cf || 1); };
  const sx = A(P(), 'succinilcolina', 70, 6), sxP = A(P({ conds: { bche: { st: 'par' } } }), 'succinilcolina', 70, 6) / sx, sxS = A(P({ conds: { bche: { st: 'sev' } } }), 'succinilcolina', 70, 6) / sx;
  crit('Déficit de butirilcolinesterasa', 'parcial y grave', 'exposición a succinilcolina', `AUC ×${f1(sxP)} y ×${f1(sxS)}`,
    'inversa de la actividad declarada (≈ 40 % y ≈ 5 %): ×2,5 y ×20, que es la base del bloqueo prolongado del homocigoto atípico', Math.abs(sxP - 2.5) < 0.3 && Math.abs(sxS - 20) < 3, SRC.bche);
  const mh = (pt, rescate) => { const reg = [{ id: 'sevoflurano', dose: 2, mode: 'cronica', tau: 24, start: 0 }, { id: 'succinilcolina', dose: 70, mode: 'unica', tau: 24, start: 0, bolus: true }];
    if (rescate) reg.push({ id: 'dantroleno', dose: 175, mode: 'unica', tau: 24, start: 0.5, bolus: true });
    const s = E.simulate(reg, pt, 3, true); let m = 0; if (s.ex && s.ex.mh) for (const v of s.ex.mh) m = Math.max(m, v); return m; };
  const sin = mh(P()), con = mh(P({ conds: { hm: { st: 'sus' } } })), dan = mh(P({ conds: { hm: { st: 'sus' } } }), true);
  crit('Hipertermia maligna', 'susceptible', 'disparo con halogenado y succinilcolina', `índice ${f2(sin)} sin variante frente a ${f2(con)} con variante de RYR1`,
    'la cascada solo se dispara en el susceptible', sin < 0.05 && con > 0.5, SRC.hm);
  crit('Hipertermia maligna', 'susceptible con dantroleno', 'rescate a los 30 minutos', `índice ${f2(con)} sin rescate frente a ${f2(dan)} con dantroleno 2,5 mg/kg`,
    'el dantroleno corta la cascada', dan < con * 0.8, SRC.hm);
  const metHb = (pt, t) => { const s = E.simulate([{ id: 'azulmet', dose: 70, mode: 'unica', tau: 24, start: 0, bolus: true }], pt, 10, true); const x = E.pdAt(s, t); return x && x.v ? x.v.methb : null; };
  const nor8 = metHb(P({ conds: { txmethb: { st: 'sev' } } }), 8), g68 = metHb(P({ conds: { txmethb: { st: 'sev' }, g6pd: { st: 'def' } } }), 8);
  crit('Déficit de G6PD', 'presente', 'respuesta al azul de metileno', `metahemoglobina a las 8 h: ${f1(nor8)} % normal frente a ${f1(g68)} % con déficit (ambos desde 39 %)`,
    'el azul de metileno pierde eficacia porque necesita NADPH de la vía de las pentosas', nor8 < 20 && g68 > 30, SRC.g6pd);
  const ser = (st) => V('txsero', st);
  const sm = ser('mod'), ss = ser('sev');
  crit('Síndrome serotoninérgico', 'moderado y grave', 'criterios de Hunter presentes', `índice serotoninérgico ${f0(sm.sero)} → ${f0(ss.sero)}; temperatura ${f1(sm.temp)} → ${f1(ss.temp)} °C; mioclonías ${f0(sm.myo)} → ${f0(ss.myo)}; temblor ${f0(sm.tremor)} → ${f0(ss.tremor)}`,
    'clonus, temblor e hipertermia crecientes con la gravedad', ss.sero > sm.sero && ss.temp > sm.temp && ss.myo > sm.myo && ss.tremor > sm.tremor && ss.temp > 38, SRC.hunter);
  crit('Síndrome serotoninérgico', 'moderado y grave', 'hipertonía', `tono muscular ${f0(sm.tone)} % → ${f0(ss.tone)} % frente a ${f0(v0.tone)} basal`,
    'hipertonía creciente, que es el elemento de rigidez de los criterios de Hunter', sm.tone > v0.tone && ss.tone > sm.tone, SRC.hunter);
  const pr = V('txpara', 'riesgo'), ph = V('txpara', 'hepa');
  crit('Sobredosis de paracetamol', 'en riesgo y con hepatotoxicidad', 'transaminasas e INR de entrada', `riesgo: ALT ${f0(pr.alt)} U/L e INR ${f2(pr.inr)}; establecida: ALT ${f0(ph.alt)} e INR ${f2(ph.inr)}`,
    'el estado de riesgo llega sin daño y el establecido con ALT sobre 1 000 e INR alterado', pr.alt <= 2 * v0.alt && pr.inr < 1.2 && ph.alt > 1000 && ph.inr > 1.5, SRC.para);
  const ohM = M('oh', 'cron');
  crit('Alcohol crónico', 'presente', 'CYP2E1 y glutatión', `CYP2E1 ×${f1((ohM.cyp || {}).CYP2E1 || 1)}, glutatión ×${f2(ohM.gsh / M0.gsh)}`,
    'inducción del CYP2E1 con depleción de glutatión, que es lo que adelanta el daño por paracetamol', ((ohM.cyp || {}).CYP2E1 || 1) > 1.5 && ohM.gsh < M0.gsh, SRC.oh);
  // v1.0.0-rc.1: el valproato ya está en el vademécum, con la β-oxidación mitocondrial como vía propia (> 40 % de la
  // dosis según su ficha FDA), así que la condición deja de ser una alerta suelta y tiene magnitud que contrastar.
  const NH3 = (conds, dose, extra) => {
    const p = Object.assign(E.healthyPt(70), { conds });
    const reg = [{ id: 'valproato', dose, mode: 'cronica', tau: 12, start: 0, rt: 'oral' }].concat(extra || []);
    const sim = E.simulate(reg, p, 120, true), st = E.pdAt(sim, sim.N - 1);
    const c = sim.comps.find(x => x.kind === 'p');
    return { nh3: st.v.nh3, rass: st.v.rass, conc: c.C[sim.N - 1] * (c.D.cf || 1) };
  };
  const vs = NH3({}, 500), vd = NH3({ betaox: { st: 'def' } }, 500), vt = NH3({ betaox: { st: 'def' } }, 1500);
  crit('Defecto de β-oxidación', 'presente', 'amonio con valproato en rango terapéutico (µmol/L)', `${f0(vd.nh3)} con el defecto frente a ${f0(vs.nh3)} sin él (valproato ${f0(vd.conc)} y ${f0(vs.conc)} mg/L)`,
    'hiperamonemia franca (> 80) con dosis terapéutica, que es lo descrito: no hace falta sobredosis', vd.nh3 > 80 && vs.nh3 < 50, SRC.vpa);
  crit('Defecto de β-oxidación', 'presente', 'encefalopatía', `RASS ${f1(vd.rass)} con el defecto y ${f1(vt.rass)} con dosis alta`,
    'depresión de conciencia que acompaña a la hiperamonemia y empeora con la dosis', vd.rass < -1 && vt.rass < vd.rass, SRC.vpa);
  crit('Valproato', 'con carnitina', 'amonio (µmol/L)', (() => {
      const sinC = NH3({ betaox: { st: 'def' } }, 1500).nh3;
      const conC = NH3({ betaox: { st: 'def' } }, 1500, [{ id: 'carnitina', dose: 7000, mode: 'cronica', tau: 8, start: 60 }]).nh3;
      return `${f0(sinC)} sin carnitina y ${f0(conC)} con carnitina`;
    })(),
    'la carnitina baja el amonio, que es la razón por la que está indicada', (() => {
      const sinC = NH3({ betaox: { st: 'def' } }, 1500).nh3;
      const conC = NH3({ betaox: { st: 'def' } }, 1500, [{ id: 'carnitina', dose: 7000, mode: 'cronica', tau: 8, start: 60 }]).nh3;
      return conC < sinC * 0.9;
    })(), SRC.vpa);
  crit('Defecto de β-oxidación', 'presente', 'concentración de valproato con la misma dosis (mg/L)', `${f0(vd.conc)} con el defecto frente a ${f0(vs.conc)} sin él`,
    'la concentración sube porque la vía que elimina más del 40 % de la dosis queda en un tercio, sin llegar a duplicarse',
    vd.conc > vs.conc * 1.2 && vd.conc < vs.conc * 2, SRC.vpa); }

const out = { version: '1.0.0-rc.2', fecha: new Date().toISOString().slice(0, 10), criterios: n, noConformes: bad, filas };
fs.writeFileSync(path.join(__dirname, 'condiciones_contraste3.json'), JSON.stringify(out, null, 1));
console.log(`${n - bad}/${n} dentro de lo esperado · ${filas.filter(f => f.tipo === 'pendiente').length} pendientes documentados · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
process.exit(bad ? 1 : 0);
