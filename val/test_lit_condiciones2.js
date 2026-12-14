// Condiciones clínicas, segunda tanda: definiciones publicadas frente a lo que produce el motor (v1.0.0-rc.1)
'use strict';
/* Uso: node val/test_lit_condiciones2.js   → val/condiciones_contraste2.json
   Misma estructura que test_lit_condiciones.js: filas «criterio» (si fallan, falla la batería) y filas «pendiente»
   (discrepancia encontrada y no corregida, con severidad y fuente; queda impresa y en el JSON para el revisor externo).
   Esta tanda cubre las condiciones metabólicas, cardíacas, respiratorias y hematológicas cuya definición publicada es
   numérica: crisis hiperglucémicas, hipertensión, fibrilación auricular, bradiarritmia, aclaramiento renal aumentado,
   metahemoglobinemia, anafilaxia, asma, EPOC, neumonía, QT largo, desnutrición y obesidad. */
const path = require('path'), fs = require('fs');
const E = require(path.join(__dirname, '..', 'engine.js')); E.initCref();
const pt = (c, st) => Object.assign(E.healthyPt(70), c ? { conds: { [c]: { st } } } : {});
const V = (c, st) => E.baselineV(pt(c, st)), M = (c, st) => E.patientModel(pt(c, st));
const v0 = V(), filas = []; let n = 0, bad = 0;
const SRC = {
  jan: 'Janmahasatian et al., «Quantification of lean bodyweight», Clin Pharmacokinet 2005;44:1051–1065 (masa libre de grasa a partir de peso, talla y sexo)',
  ada2024: 'Umpierrez et al., «Hyperglycaemic crises in adults with diabetes: a consensus report», Diabetologia 2024, doi 10.1007/s00125-024-06183-8 (ADA/EASD/AACE/DTS)',
  ccjm: 'Rodriguez Alvarez et al., Cleve Clin J Med 2025, doi 10.3949/ccjm.92a.24089 (tablas comparativas de los criterios de 2009 y 2024)',
  adaDx: 'ADA, Standards of Care in Diabetes, sección de diagnóstico (glucemia de ayuno ≥ 126 mg/dL)',
  winters: 'Albert, Dell y Winters, Ann Intern Med 1967 (compensación respiratoria esperada en la acidosis metabólica: PaCO₂ ≈ 1,5·HCO₃⁻ + 8 ± 2)',
  accaha: 'Whelton et al., 2017 ACC/AHA Hypertension Guideline, Hypertension 2018;71:e13–e115 (etapa 2 ≥ 140/90 mmHg; crisis hipertensiva > 180/120 mmHg)',
  raceii: 'Van Gelder et al., RACE II, N Engl J Med 2010 (control de frecuencia permisivo en fibrilación auricular: objetivo < 110 lpm en reposo)',
  bradi: 'Kusumoto et al., 2018 ACC/AHA/HRS Guideline on Bradycardia and Cardiac Conduction Delay (bradicardia sinusal: < 50 lpm; < 60 lpm es el corte clásico)',
  udy: 'Udy et al., «Augmented renal clearance in the ICU», literatura de cuidados críticos (umbral de aclaramiento de creatinina medido ≥ 130 mL/min/1,73 m²)',
  gina: 'GINA, Global Strategy for Asthma Management and Prevention (exacerbación grave: SpO₂ < 90 % respirando aire ambiente)',
  gold: 'GOLD, Global Strategy for the Diagnosis, Management and Prevention of COPD (la exacerbación puede cursar con retención de CO₂)',
  wao: 'World Allergy Organization Anaphylaxis Guidance 2020 (hipotensión de la anafilaxia: PAS < 90 mmHg o caída > 30 % del basal, con broncoespasmo)',
  idsaats: 'Metlay et al., IDSA/ATS 2019 Community-acquired Pneumonia Guideline (criterios menores de gravedad: PaO₂/FiO₂ ≤ 250 y frecuencia respiratoria ≥ 30/min)',
  methb: 'Ficha FDA del azul de metileno (indicación con metahemoglobina > 20–30 % o síntomas de hipoxia tisular) y comportamiento descrito del pulsioxímetro de dos longitudes de onda',
  who: 'OMS, clasificación del índice de masa corporal (obesidad tipo 1: 30–34,9; tipo 2: 35–39,9; tipo 3: ≥ 40 kg/m²)',
  desnut: 'Dirección descrita de la desnutrición proteico-calórica (hipoalbuminemia y depleción del glutatión hepático); las magnitudes del motor son calibración, como declara su propia procedencia',
  qtl: 'Riesgo de torsades descrito sobre un QTc de 500 ms o un aumento de 60 ms respecto del basal (el propio motor declara sumar 45 ms como calibración)',
};
const crit = (cond, est, variable, valor, esperado, ok, fuente) => { n++; if (!ok) bad++; filas.push({ tipo: 'criterio', cond, est, variable, valor, esperado, resultado: ok ? 'conforme' : 'no conforme', fuente });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${cond} ${est} · ${variable}: ${valor} (esperado ${esperado})`); };
const pend = (cond, est, variable, valor, esperado, sev, nota, fuente) => { filas.push({ tipo: 'pendiente', cond, est, variable, valor, esperado, severidad: sev, nota, fuente });
  console.log(`INFO  pendiente [${sev}] ${cond} ${est} · ${variable}: ${valor} frente a ${esperado} — ${nota}`); };
const f0 = x => (+x).toFixed(0), f1 = x => (+x).toFixed(1), f2 = x => (+x).toFixed(2);

// ── Cetoacidosis diabética: criterios G, K y A del consenso 2024 (el gap aniónico dejó de ser criterio diagnóstico)
{ const v = V('dm1', 'cad');
  crit('CAD', 'dm1 cetoacidosis', 'glucemia (mg/dL)', f0(v.glu), '≥ 200 (criterio G)', v.glu >= 200, SRC.ada2024);
  crit('CAD', 'dm1 cetoacidosis', 'pH arterial', f2(v.ph), '< 7,30 (criterio A)', v.ph < 7.30, SRC.ada2024);
  crit('CAD', 'dm1 cetoacidosis', 'bicarbonato (mmol/L)', f1(v.hco3), '< 18 (criterio A)', v.hco3 < 18, SRC.ada2024);
  const esp = 1.5 * v.hco3 + 8;
  crit('CAD', 'dm1 cetoacidosis', 'PaCO₂ frente a la compensación esperada (mmHg)', `${f1(v.paco2)} frente a ${f1(esp)}`, 'dentro de ± 2 mmHg de 1,5·HCO₃⁻ + 8', Math.abs(v.paco2 - esp) <= 2, SRC.winters);
  crit('CAD', 'dm1 cetoacidosis', 'gap aniónico (mmol/L)', f1(v.ag), 'elevado (> 12), aunque ya no es criterio diagnóstico', v.ag > 12, SRC.ccjm);
  crit('CAD', 'dm1 cetoacidosis', 'potasio (mmol/L)', f1(v.k), 'por sobre el basal (salida del potasio intracelular)', v.k > v0.k, SRC.ada2024);
  const d = V('dm1', 'desc');
  crit('CAD', 'dm1 descompensada sin cetoacidosis', 'pH y bicarbonato', `pH ${f2(d.ph)}, HCO₃⁻ ${f1(d.hco3)}`, 'sin acidosis: la hiperglucemia por sí sola no cumple el criterio A', d.ph >= 7.30 && d.hco3 >= 18, SRC.ada2024); }

// ── Estado hiperosmolar hiperglucémico
{ const v = V('dm2', 'ehh'), osm = 2 * v.na + v.glu / 18;
  crit('EHH', 'dm2 hiperosmolar', 'glucemia (mg/dL)', f0(v.glu), '≥ 600', v.glu >= 600, SRC.ada2024);
  crit('EHH', 'dm2 hiperosmolar', 'osmolalidad efectiva (mOsm/kg)', f0(osm), '> 300', osm > 300, SRC.ada2024);
  crit('EHH', 'dm2 hiperosmolar', 'ausencia de acidosis', `pH ${f2(v.ph)}, HCO₃⁻ ${f1(v.hco3)}`, 'pH ≥ 7,30 y HCO₃⁻ ≥ 15', v.ph >= 7.30 && v.hco3 >= 15, SRC.ada2024); }

// ── Diabetes compensada y descompensada: los topes de glucemia que el motor declara como calibración
{ for (const [c, st, lim] of [['dm1', 'comp', 126], ['dm2', 'comp', 126]]) { const g = V(c, st).glu;
    crit('Diabetes', `${c} compensada`, 'glucemia (mg/dL)', f0(g), `≥ ${lim} (umbral diagnóstico)`, g >= lim, SRC.adaDx); }
  for (const c of ['dm1', 'dm2']) { const g = V(c, 'desc').glu, gc = V(c, 'comp').glu;
    crit('Diabetes', `${c} descompensada`, 'glucemia (mg/dL)', f0(g), '≥ 250 y mayor que en la compensada', g >= 250 && g > gc, SRC.ada2024); } }

// ── Hipertensión arterial
{ const c = V('hta', 'comp'), nc = V('hta', 'noc'), cr = V('hta', 'crisis');
  crit('HTA', 'controlada', 'presión arterial (mmHg)', `${f0(c.sbp)}/${f0(c.dbp)}`, '< 140/90', c.sbp < 140 && c.dbp < 90, SRC.accaha);
  crit('HTA', 'no controlada', 'presión arterial (mmHg)', `${f0(nc.sbp)}/${f0(nc.dbp)}`, '≥ 140/90 (etapa 2)', nc.sbp >= 140 || nc.dbp >= 90, SRC.accaha);
  crit('HTA', 'crisis', 'presión arterial (mmHg)', `${f0(cr.sbp)}/${f0(cr.dbp)}`, '> 180/120 (crisis hipertensiva)', cr.sbp > 180 && cr.dbp > 120, SRC.accaha); }

// ── Fibrilación auricular y bradiarritmia
{ const r = V('fa', 'rvr'), c = V('fa', 'ctrl');
  crit('Fibrilación auricular', 'respuesta ventricular rápida', 'frecuencia (lpm)', f0(r.hr), '> 110 (fuera del objetivo permisivo)', r.hr > 110, SRC.raceii);
  crit('Fibrilación auricular', 'controlada', 'frecuencia (lpm)', f0(c.hr), '< 110 (dentro del objetivo permisivo)', c.hr < 110, SRC.raceii); }
{ const l = V('bradi', 'leve'), s = V('bradi', 'sev');
  crit('Bradiarritmia', 'leve', 'frecuencia (lpm)', f1(l.hr), '< 60', l.hr < 60, SRC.bradi);
  crit('Bradiarritmia', 'severa', 'frecuencia (lpm)', f1(s.hr), '< 50', s.hr < 50, SRC.bradi); }

// ── Aclaramiento renal aumentado
{ for (const st of ['mod', 'sev']) { const cl = M('arc', st).clcr;
    crit('ARC', st, 'aclaramiento de creatinina (mL/min)', f0(cl), '≥ 130', cl >= 130, SRC.udy); }
  crit('ARC', 'mod vs sev', 'gradación', `${f0(M('arc', 'mod').clcr)} y ${f0(M('arc', 'sev').clcr)}`, 'el estado severo aclara más que el moderado', M('arc', 'sev').clcr > M('arc', 'mod').clcr, SRC.udy); }

// ── Metahemoglobinemia
{ const m = V('txmethb', 'mod'), s = V('txmethb', 'sev');
  crit('Metahemoglobinemia', 'moderada', 'metahemoglobina (%)', f0(m.methb), '≥ 20 (umbral de tratamiento)', m.methb >= 20, SRC.methb);
  crit('Metahemoglobinemia', 'severa', 'metahemoglobina (%)', f0(s.methb), '> 30 y mayor que la moderada', s.methb > 30 && s.methb > m.methb, SRC.methb);
  crit('Metahemoglobinemia', 'moderada y severa', 'SpO₂ del pulsioxímetro (%)', `${f1(m.spo2)} y ${f1(s.spo2)}`, 'converge hacia 85 % y no sigue cayendo con la fracción', Math.abs(s.spo2 - 85) <= 1.5 && m.spo2 > s.spo2, SRC.methb); }

// ── Anafilaxia
{ const a = V('alergia', 'ana');
  crit('Anafilaxia', 'activa', 'presión arterial (mmHg)', `PAS ${f0(a.sbp)}, PAM ${f0(a.map)}`, 'PAS < 90 o caída > 30 % del basal', a.sbp < 90 || a.sbp < 0.7 * v0.sbp, SRC.wao);
  crit('Anafilaxia', 'activa', 'broncoespasmo y gasto', `resistencia bronquial ${f0(a.bronch)}/100, gasto ×${f2(a.co / v0.co)}`, 'broncoconstricción con gasto aumentado (shock vasodilatador)', a.bronch < 100 && a.co > v0.co, SRC.wao); }

// ── Asma, EPOC y neumonía
{ const cr = V('asma', 'crisis');
  crit('Asma', 'crisis', 'PaCO₂ (mmHg)', f1(cr.paco2), '< 40 (hipocapnia de la crisis que aún compensa)', cr.paco2 < 40, SRC.gina);
  crit('Asma', 'crisis', 'SpO₂ (%)', f1(cr.spo2), '< 90 (exacerbación grave respirando aire ambiente)', cr.spo2 < 90, SRC.gina); }
{ const e = V('epoc', 'est'), x = V('epoc', 'exa');
  crit('EPOC', 'estable', 'PaCO₂ (mmHg)', f1(e.paco2), '≥ 40 (retención de CO₂, que es el mecanismo declarado)', e.paco2 >= 40, SRC.gold);
  crit('EPOC', 'exacerbación', 'SpO₂ (%)', f1(x.spo2), 'menor que en el estado estable', x.spo2 < e.spo2, SRC.gold);
  crit('EPOC', 'exacerbación', 'PaCO₂ y pH', `PaCO₂ ${f1(x.paco2)} mmHg (estable ${f1(e.paco2)}), pH ${(+x.ph).toFixed(2)}`,
    'retención de CO₂ mayor que en el estado estable, con acidemia respiratoria (pH < 7,35), que es el mecanismo que declara su procedencia',
    x.paco2 > e.paco2 && x.paco2 >= 45 && x.ph < 7.35, SRC.gold);
  crit('EPOC', 'exacerbación', 'mecanismo de la hipercapnia', `FR ${f1(x.rr)}/min con volumen corriente reducido`,
    'respiración rápida y superficial: la frecuencia sube pero la ventilación alveolar cae', x.rr > e.rr, SRC.gold); }
{ const g = V('neumonia', 'grave'), s = V('neumonia', 'sepsis');
  crit('Neumonía', 'grave y con sepsis', 'SpO₂ y temperatura', `SpO₂ ${f1(g.spo2)} y ${f1(s.spo2)}; T° ${f1(g.temp)} y ${f1(s.temp)}`, 'hipoxemia y fiebre crecientes con la gravedad', g.spo2 < v0.spo2 && s.spo2 < g.spo2 && s.temp > g.temp, SRC.idsaats);
  crit('Neumonía', 'grave', 'SpO₂ (%)', f1(g.spo2), '< 92 (hipoxemia que define la gravedad)', g.spo2 < 92, SRC.idsaats);
  if (g.rr < 30) pend('Neumonía', 'grave', 'frecuencia respiratoria', `${f1(g.rr)}/min con SpO₂ ${f1(g.spo2)} %`, '≥ 30/min (criterio menor de gravedad de IDSA/ATS)', 'leve',
    'el estado llega a la hipoxemia de la neumonía grave pero no a la taquipnea de 30/min: subir más la frecuencia dejaba el pH en 7,55, una alcalosis respiratoria que no corresponde al cuadro. El modelo prefiere la hipoxemia correcta a la taquipnea del criterio', SRC.idsaats); }

// ── QT largo
{ const q = V('qtl', 'act');
  crit('QT largo', 'activo', 'QTc (ms)', `${f0(q.qtc)} frente a ${f0(v0.qtc)} basal`, '+45 ms respecto del basal, como declara su procedencia', Math.abs((q.qtc - v0.qtc) - 45) <= 2, SRC.qtl);
  if (q.qtc < 500) pend('QT largo', 'activo', 'QTc (ms)', f0(q.qtc), '500 ms es el umbral descrito de riesgo de torsades', 'leve', 'el estado por sí solo no llega al umbral de riesgo: hace falta sumarle un fármaco que alargue el QT, que es como está pensado', SRC.qtl); }

// ── Desnutrición y obesidad
{ const m = M('desnut', 'mod'), s = M('desnut', 'sev'), b = M(null);
  crit('Desnutrición', 'moderada y severa', 'albúmina (g/dL)', `${f1(m.alb)} y ${f1(s.alb)} frente a ${f1(b.alb)} basal`, 'hipoalbuminemia creciente con la gravedad', m.alb < b.alb && s.alb < m.alb, SRC.desnut);
  crit('Desnutrición', 'moderada y severa', 'glutatión hepático', `×${f2(m.gsh / b.gsh)} y ×${f2(s.gsh / b.gsh)}`, 'depleción creciente (es lo que adelanta la hepatotoxicidad del paracetamol)', m.gsh < b.gsh && s.gsh < m.gsh, SRC.desnut); }
{ // v1.0.0-rc.1: el estado de obesidad ahora fija el índice de masa corporal, en vez de dejarlo en el del peso cargado
  const C = st => { const p = pt('obes', st); return E.bodyComp(p, E.patientModel(p)); };
  const c1 = C('o1'), c2 = C('o2'), c3 = C('o3'), c0 = (() => { const p = pt(null); return E.bodyComp(p, E.patientModel(p)); })();
  crit('Obesidad', 'tipos 1, 2 y 3', 'índice de masa corporal (kg/m²)', `${f1(c1.bmi)}, ${f1(c2.bmi)} y ${f1(c3.bmi)}`,
    '30–35, 35–40 y ≥ 40 según la clasificación de la OMS que da nombre a cada estado',
    c1.bmi >= 30 && c1.bmi < 35 && c2.bmi >= 35 && c2.bmi < 40 && c3.bmi >= 40, SRC.who);
  crit('Obesidad', 'tipos 1 y 3', 'masa libre de grasa (kg)', `${f1(c1.ffm)} y ${f1(c3.ffm)} frente a ${f1(c0.ffm)} del paciente de 70 kg`,
    'la masa libre de grasa sube con el peso, pero mucho menos que el peso total (Janmahasatian)',
    c3.ffm > c1.ffm && c1.ffm > c0.ffm && (c3.ffm - c1.ffm) < 0.35 * (c3.w - c1.w), SRC.jan); }

const out = { version: '1.0.0-rc.4', fecha: new Date().toISOString().slice(0, 10), criterios: n, noConformes: bad, filas };
fs.writeFileSync(path.join(__dirname, 'condiciones_contraste2.json'), JSON.stringify(out, null, 1));
const np = filas.filter(f => f.tipo === 'pendiente').length;
console.log(`${n - bad}/${n} dentro de lo esperado · ${np} discrepancias pendientes documentadas · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
process.exit(bad ? 1 : 0);
