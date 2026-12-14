// Terapias extracorpóreas contra la literatura: TRRC, hemodiálisis, ECMO e hipotermia (v1.0.0-rc.1)
'use strict';
/* Uso: node val/test_lit_extracorporeas.js   → val/extracorporeas_contraste.json
   Contrasta las tres cosas que el motor declara en su sección de terapias extracorpóreas:
     · TRRC: CL = Q_efluente · Sc, con Sc ≈ fracción libre por el paso por membrana de alto flujo.
     · Hemodiálisis intermitente: CL del dializador solo durante la sesión.
     · ECMO: el circuito no depura, secuestra (compartimento extra del PBPK con su volumen, flujo y partición).
   · Hipotermia: módulo nuevo de la v1.0.0-rc.1, con el efecto sobre el citocromo tomado de Tortorici 2007. */
const fs = require('fs'), path = require('path');
eval(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8') + ';global.E={DT,simulate,healthyPt,initCref,DB,PHYS,eccPass,eccCL,circKp,CONDS,baselineV,patientModel}');
E.initCref();
const filas = []; let n = 0, bad = 0;
const SRC = {
  udy: 'Udy et al., Int J Antimicrob Agents 2013, doi 10.1016/j.ijantimicag.2013.01.018 (81 pacientes sépticos en terapia de reemplazo renal continuo, 199 muestras, modelo poblacional monocompartimental): aclaramiento de vancomicina 2,9 L/h (rango intercuartílico 2,4–3,4) y volumen de distribución 0,8 L/kg (RIC 0,6–1,1). Ninguna covariable explicó los cambios de aclaramiento ni de volumen, de donde la conclusión de los autores de que la dosificación en ese escenario es poco predecible',
  boereboom: 'Boereboom et al., Intensive Care Med 1999, doi 10.1007/s001340051018: coeficiente de cribado de la vancomicina 0,73 ± 0,06 a 0,86 ± 0,11 in vitro (filtros PAN) y 0,88–0,89 en dos pacientes críticos; aclaramiento por hemofiltración venovenosa continua 1,4 L/h con ultrafiltrado de 25 mL/min',
  shekar: 'Shekar et al., Crit Care 2012, doi 10.1186/cc11679: circuitos de ECMO ex vivo, recuperación del fármaco a las 24 h en el circuito frente al control — fentanilo 3 % y 82 %, midazolam 13 % y 100 %, morfina 103 % y 97 %, meropenem 20 % y 42 %, vancomicina 90 % y 99 %',
  tortorici: 'Tortorici, Kochanek y Poloyac, Crit Care Med 2007, doi 10.1097/01.ccm.0000281517.97507.6e (revisión de 21 estudios): la hipotermia leve a moderada baja el aclaramiento sistémico de los fármacos metabolizados por citocromo P450 entre un 7 % y un 22 % por cada grado bajo 37 °C durante el enfriamiento',
  empey: 'Empey et al., Crit Care Med 2012, doi 10.1097/CCM.0b013e31823779f9 (modelo de paro cardíaco en rata, 33 °C durante 10 h): el aclaramiento del fentanilo baja de 61,5 a 48,9 mL/min/kg (−20 %) y el del midazolam de 89,2 a 73,6 (−17,5 %), por menor capacidad metabólica y no por afinidad',
  motor: 'Ecuación declarada por el propio motor en su sección de terapias extracorpóreas (engine.js)',
};
const crit = (grupo, nombre, valor, esperado, ok, fuente) => { n++; if (!ok) bad++;
  filas.push({ tipo: 'criterio', grupo, nombre, valor, esperado, resultado: ok ? 'conforme' : 'no conforme', fuente });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${grupo} · ${nombre}: ${valor} (esperado ${esperado})`); };
const pend = (grupo, nombre, valor, esperado, sev, nota, fuente) => { filas.push({ tipo: 'pendiente', grupo, nombre, valor, esperado, severidad: sev, nota, fuente });
  console.log(`INFO  pendiente [${sev}] ${grupo} · ${nombre}: ${valor} frente a ${esperado} — ${nota}`); };
const f0 = x => (+x).toFixed(0), f1 = x => (+x).toFixed(1), f2 = x => (+x).toFixed(2), f3 = x => (+x).toFixed(3);
const QEFF = 25 * 70 / 1000;   // efluente de 25 mL/kg/h en 70 kg = 1,75 L/h
const ecc = { mode: 'crrt', dose: 25, qeff: QEFF }, hd = { mode: 'hd', dose: 0, ivl: 48, dur: 4, t0: 0 };
const cl = (id, e, t) => E.eccCL({ D: E.DB[id], kind: 'p', fuR: 1 }, e, t);
const sc = id => E.eccPass(E.DB[id]) * (1 - (E.DB[id].pb || 0) / 100);

// ── TRRC: paso por membrana
{ crit('TRRC', 'las macromoléculas no atraviesan la membrana', `heparina (15 000 Da) Sc ${f3(sc('heparina'))}, enoxaparina (4 500) ${f3(sc('enoxaparina'))}, insulina (5 808) ${f3(sc('insulina'))}`,
    'prácticamente cero: el aclaramiento extracorpóreo no se les aplica', sc('heparina') < 0.01 && sc('enoxaparina') < 0.05 && sc('insulina') < 0.05, SRC.motor);
  crit('TRRC', 'las moléculas pequeñas poco unidas pasan libremente', `meropenem ${f3(sc('meropenem'))}, gentamicina ${f3(sc('gentamicina'))}, amikacina ${f3(sc('amikacina'))}`,
    'Sc cercano a su fracción libre (> 0,85)', sc('meropenem') > 0.85 && sc('gentamicina') > 0.85 && sc('amikacina') > 0.85, SRC.motor);
  crit('TRRC', 'el aclaramiento no supera el flujo de efluente', `meropenem ${f2(cl('meropenem', ecc, 0))} L/h con efluente de ${f2(QEFF)} L/h`,
    'CL ≤ Q_efluente (conservación del flujo)', cl('meropenem', ecc, 0) <= QEFF + 1e-9, SRC.motor);
  // Contraste externo: vancomicina, con el coeficiente de cribado medido que trae la ficha desde la v1.0.0-rc.1
  const scv = E.DB.vancomicina.scm, clv = cl('vancomicina', ecc, 0);
  crit('TRRC', 'coeficiente de cribado de la vancomicina', `${f3(scv)} (medido, declarado en la ficha)`, '0,73–0,89 (Boereboom 1999)', scv >= 0.73 && scv <= 0.89, SRC.boereboom);
  crit('TRRC', 'aclaramiento de la vancomicina', `${f2(clv)} L/h con efluente de ${f2(QEFF)} L/h`, '≈ 1,4 L/h (Boereboom 1999), dentro de 2 veces', Math.max(clv / 1.4, 1.4 / clv) <= 2, SRC.boereboom);
  // Volumen de distribución del paciente crítico: el motor sí lo expande (sepsis ×1,25, shock séptico ×1,6, edema
  // ×1,2 y ×1,5, aclaramiento renal aumentado ×1,1). Lo que faltaba era comprobarlo contra la población medida.
  const Mshock = E.patientModel(Object.assign(E.healthyPt(70), { clcr: 8, conds: { ira: { st: 'k3' }, sepsis: { st: 'shock' } } }));
  const Msep = E.patientModel(Object.assign(E.healthyPt(70), { clcr: 8, conds: { ira: { st: 'k3' }, sepsis: { st: 'sep' } } }));
  const vdShock = 0.4 * Mshock.vdHyd, vdSep = 0.4 * Msep.vdHyd;
  crit('TRRC', 'volumen de distribución de la vancomicina en el séptico', `${f2(vdSep)} L/kg en sepsis y ${f2(vdShock)} L/kg en shock séptico (desde 0,4 del voluntario sano)`,
    'el del shock dentro del rango intercuartílico de 0,6–1,1 L/kg medido en sépticos con TRRC (Udy 2013)', vdShock >= 0.6 && vdShock <= 1.1, SRC.udy);
  { // aclaramiento total con efluente de 35 mL/kg/h, que es el centro de la práctica de la cohorte
    const pt = Object.assign(E.healthyPt(70), { clcr: 8, conds: { ira: { st: 'k3' }, sepsis: { st: 'shock' } }, ecc: { mode: 'crrt', dose: 35 } });
    const sim = E.simulate([{ id: 'vancomicina', dose: 1000, mode: 'repetida', tau: 24, start: 0, bolus: false }], pt, 120, true);
    const c = sim.comps[0], V = c.pb.Vss, tr = c.C[c.C.length - 1] * c.D.cf;
    const x = (tr / (1000 / V)) / (1 + tr / (1000 / V)), CL = (-Math.log(x) / 24) * V;
    crit('TRRC', 'aclaramiento total de la vancomicina en el séptico', `${f2(CL)} L/h con efluente de 35 mL/kg/h`,
      'dentro del rango intercuartílico de 2,4–3,4 L/h (Udy 2013)', CL >= 2.4 && CL <= 3.4, SRC.udy);
    // v1.0.0-rc.1: la ficha puede declarar vdCritK, cuánto del exceso de volumen del crítico le toca a ese fármaco.
    const vdOf = (id, conds) => {
      const p2 = Object.assign(E.healthyPt(70), { conds });
      const s2 = E.simulate([{ id, dose: E.DB[id].d, mode: 'unica', tau: 24, start: 0, bolus: false }], p2, 48, true);
      return s2.comps.find(x => x.kind === 'p').pb.Vss / 70;
    };
    const vSano = vdOf('vancomicina', {}), vShock = vdOf('vancomicina', { sepsis: { st: 'shock' } });
    const gSano = vdOf('gentamicina', {}), gShock = vdOf('gentamicina', { sepsis: { st: 'shock' } });
    crit('TRRC', 'volumen de la vancomicina en el shock séptico', `${f2(vShock)} L/kg frente a ${f2(vSano)} del sano (×${f2(vShock / vSano)})`,
      '0,8 L/kg en sépticos con TRRC, el doble del sano (Udy 2013)', vShock > 0.7 && vShock < 0.9, SRC.udy);
    crit('TRRC', 'volumen de los aminoglucósidos en el shock séptico', `${f2(gShock)} L/kg frente a ${f2(gSano)} del sano (×${f2(gShock / gSano)})`,
      'alrededor de un 30 % más que en el sano, no un 60 %: la expansión no es igual para todos los hidrofílicos',
      gShock / gSano > 1.2 && gShock / gSano < 1.45, SRC.udy);
  }
  crit('TRRC', 'la estimación sigue valiendo donde no hay dato medido', `meropenem Sc ${f3(sc('meropenem'))} (estimado por paso y fracción libre, sin cribado medido en la ficha)`,
    'el motor usa el cribado medido solo si la ficha lo trae', E.DB.meropenem.scm == null && sc('meropenem') > 0.85, SRC.motor);
}

// ── Hemodiálisis intermitente
{ crit('Hemodiálisis', 'el aclaramiento existe solo durante la sesión', `en sesión ${f2(cl('meropenem', hd, 1))} L/h, fuera de sesión ${f2(cl('meropenem', hd, 10))} L/h`,
    'cero entre sesiones', cl('meropenem', hd, 1) > 1 && cl('meropenem', hd, 10) === 0, SRC.motor);
  crit('Hemodiálisis', 'el dializador aclara más que la TRRC', `${f2(cl('meropenem', hd, 1))} frente a ${f2(cl('meropenem', ecc, 0))} L/h`,
    'el aclaramiento intermitente de alto flujo supera al continuo', cl('meropenem', hd, 1) > cl('meropenem', ecc, 0), SRC.motor);
  crit('Hemodiálisis', 'el dabigatrán es dializable y la heparina no', `dabigatrán ${f2(cl('dabigatran', hd, 1))} L/h, heparina ${f2(cl('heparina', hd, 1))} L/h`,
    'el dabigatrán se remueve (molécula pequeña, unión 35 %) y la heparina no', cl('dabigatran', hd, 1) > 1 && cl('heparina', hd, 1) === 0, SRC.motor); }

// ── ECMO
{ const pt0 = () => E.healthyPt(70), ptE = () => Object.assign(E.healthyPt(70), { ecc: { mode: 'none', ecmo: true } });
  const med = (pt, id, dose, H) => { const s = E.simulate([{ id, dose, mode: 'unica', tau: 24, start: 0, bolus: false }], pt, H, true);
    const c = s.comps.find(x => x.kind === 'p'); let m = 0, a = 0; for (let i = 0; i < c.C.length; i++) { m = Math.max(m, c.C[i]); if (i) a += (c.C[i] + c.C[i - 1]) / 2 * E.DT; }
    return { cmax: m * (c.D.cf || 1), auc: a * (c.D.cf || 1), Vss: c.pb && c.pb.Vss }; };
  const comp = (id, dose, H) => { const a = med(pt0(), id, dose, H), b = med(ptE(), id, dose, H); return { cmax: b.cmax / a.cmax, auc: b.auc / a.auc, vss: b.Vss / a.Vss, kp: E.circKp(E.DB[id]) }; };
  const F = comp('fentanilo', 0.1, 12), MZ = comp('midazolam', 5, 24), MO = comp('morfina', 10, 24), V = comp('vancomicina', 1000, 48), PR = comp('propofol', 140, 12);
  crit('ECMO', 'orden del secuestro por lipofilia', `Kp fentanilo ${f2(F.kp)} > propofol ${f2(PR.kp)} > midazolam ${f2(MZ.kp)} > morfina ${f2(MO.kp)} > vancomicina ${f2(V.kp)}`,
    'el mismo orden de pérdida del estudio ex vivo: fentanilo y midazolam mucho más que morfina y vancomicina', F.kp > MZ.kp && MZ.kp > MO.kp && MO.kp > V.kp, SRC.shekar);
  crit('ECMO', 'la vancomicina y la morfina casi no se afectan', `vancomicina Cmax ×${f3(V.cmax)} y Vss ×${f3(V.vss)}; morfina Cmax ×${f3(MO.cmax)} y Vss ×${f3(MO.vss)}`,
    'sin cambio apreciable (recuperación de 90 % y 103 % a las 24 h)', V.cmax > 0.95 && V.vss < 1.05 && MO.cmax > 0.9 && MO.vss < 1.05, SRC.shekar);
  crit('ECMO', 'el fentanilo y el midazolam sí', `fentanilo Cmax ×${f3(F.cmax)} y Vss ×${f3(F.vss)}; midazolam Cmax ×${f3(MZ.cmax)} y Vss ×${f3(MZ.vss)}`,
    'el circuito baja el peak y aumenta el volumen aparente al menos un 30 %', F.cmax < 0.9 && F.vss > 1.3 && MZ.cmax < 0.9 && MZ.vss > 1.3, SRC.shekar);
  crit('ECMO', 'el circuito no elimina fármaco', `fentanilo AUC ×${f3(F.auc)}, midazolam ×${f3(MZ.auc)}`,
    'el AUC apenas cambia: el compartimento conserva masa y devuelve el fármaco, que es lo que el motor declara', F.auc > 0.85 && MZ.auc > 0.85, SRC.motor);
  pend('ECMO', 'adsorción irreversible al circuito', `el AUC del fentanilo cambia ×${f3(F.auc)} y el del midazolam ×${f3(MZ.auc)}`,
    'recuperación de 3 % (fentanilo) y 13 % (midazolam) a las 24 h en circuito ex vivo', 'moderada',
    'hay que leer bien qué significa cada número. El circuito del motor es un compartimento que conserva masa: reproduce el secuestro como distribución, con el volumen aparente del fentanilo ×' + f2(F.vss) + ' y del midazolam ×' + f2(MZ.vss) + ' y el peak más bajo, que es lo que obliga a subir la dosis de carga. Lo que no modela es la pérdida irreversible por adsorción al PVC y a la membrana, que además obligaría a subir la dosis de mantención en una corrida de 24 a 72 h. El AUC casi sin cambio no es un error de cálculo: con la depuración intacta, un secuestro reversible no cambia el AUC. La pérdida del estudio ex vivo se mide en un sistema cerrado sin depuración y no es comparable con un AUC in vivo',
    SRC.shekar);
  pend('ECMO', 'meropenem en el circuito', 'el motor no le asigna partición al circuito (Kp 0,2, sin cambio)', 'recuperación de 20 % en circuito frente a 42 % en el control a las 24 h', 'leve',
    'el estudio ex vivo encontró pérdida significativa de meropenem, aunque confundida con su inestabilidad térmica (el propio control cayó a 42 %). El motor lo trata como molécula sin logP y no le da partición', SRC.shekar); }

// ── Hipotermia (módulo nuevo en la v1.0.0-rc.1)
{ const P0 = () => E.healthyPt(70), Ph = st => Object.assign(E.healthyPt(70), { conds: { hipoterm: { st } } });
  const vL = E.baselineV(Ph('leve')), vM = E.baselineV(Ph('mod')), v0 = E.baselineV(P0());
  const ML = E.patientModel(Ph('leve')), MM = E.patientModel(Ph('mod'));
  const cyp = M => ((M.cyp || {}).CYP3A4 || 1);
  crit('Hipotermia', 'temperatura de los estados', `${f1(vL.temp)} °C y ${f1(vM.temp)} °C`, '35 °C y 33 °C', Math.abs(vL.temp - 35) < 0.1 && Math.abs(vM.temp - 33) < 0.1, SRC.motor);
  crit('Hipotermia', 'actividad del citocromo a 35 °C', `×${f2(cyp(ML))}`, 'entre 0,61 y 0,86 (7 % a 22 % por grado, 2 grados)', cyp(ML) >= Math.pow(0.78, 2) && cyp(ML) <= Math.pow(0.93, 2), SRC.tortorici);
  crit('Hipotermia', 'actividad del citocromo a 33 °C', `×${f2(cyp(MM))}`, 'entre 0,37 y 0,75 (7 % a 22 % por grado, 4 grados)', cyp(MM) >= Math.pow(0.78, 4) && cyp(MM) <= Math.pow(0.93, 4), SRC.tortorici);
  const A = (pt, id, dose, H) => { const s2 = E.simulate([{ id, dose, mode: 'unica', tau: 24, start: 0, bolus: true }], pt, H, true);
    const c = s2.comps.find(x => x.kind === 'p'); let a = 0; for (let i = 1; i < c.C.length; i++) a += (c.C[i] + c.C[i - 1]) / 2 * E.DT; return a * (c.D.cf || 1); };
  const mz = A(P0(), 'midazolam', 5, 48), mz33 = A(Ph('mod'), 'midazolam', 5, 48) / mz;
  const fe = A(P0(), 'fentanilo', 0.1, 24), fe33 = A(Ph('mod'), 'fentanilo', 0.1, 24) / fe;
  crit('Hipotermia', 'exposición a midazolam y fentanilo a 33 °C', `AUC ×${f2(mz33)} y ×${f2(fe33)}`,
    'aumentada, con el aclaramiento dentro del rango de la revisión (entre 0,37 y 0,75 de lo normal)', mz33 > 1.3 && mz33 < 2.7 && fe33 > 1.2, SRC.tortorici);
  pend('Hipotermia', 'magnitud elegida dentro del rango', `aclaramiento del midazolam a ×${f2(1 / mz33)} y del fentanilo a ×${f2(1 / fe33)} de lo normal a 33 °C`,
    'el modelo en rata de Empey 2012 midió −17,5 % y −20 % de aclaramiento a 33 °C, el extremo conservador del rango', 'leve',
    'el motor toma el punto medio del rango de la revisión (14,5 % por grado) y queda más marcado que el modelo animal, que es la única medición directa de estos dos fármacos que se encontró. El rango publicado (7 % a 22 % por grado) cubre ambos valores, así que el punto medio es defendible, pero conviene saber que un lector que compare con Empey verá el motor más agresivo', SRC.empey);
  crit('Hipotermia', 'bradicardia', `${f0(vL.hr)} lpm a 35 °C y ${f0(vM.hr)} lpm a 33 °C frente a ${f0(v0.hr)} basal`, 'frecuencia que baja con la temperatura', vL.hr < v0.hr && vM.hr < vL.hr, SRC.motor);
  { // v1.0.0-rc.1: tercer estado (hipotermia accidental profunda, 30 °C) y efecto sobre la depuración renal
    const vS = E.baselineV(Ph('sev')), MS = E.patientModel(Ph('sev'));
    crit('Hipotermia', 'estado profundo', `${f1(vS.temp)} °C con FC ${f0(vS.hr)} lpm, RASS ${f1(vS.rass)} e índice de arritmia ${f0(vS.arr)}`,
      '30 °C con bradicardia marcada, depresión de conciencia y riesgo de arritmia por frío',
      Math.abs(vS.temp - 30) < 0.1 && vS.hr < 45 && vS.rass < -1 && vS.arr > 20, SRC.motor);
    crit('Hipotermia', 'citocromo a 30 °C', `×${f2(cyp(MS))}`, 'entre 0,19 y 0,61 (7 % a 22 % por grado, 7 grados)',
      cyp(MS) >= Math.pow(0.78, 7) && cyp(MS) <= Math.pow(0.93, 7), SRC.tortorici);
    const cl0 = E.patientModel(P0()).clcr, clL = ML.clcr, clM = MM.clcr, clS = MS.clcr;
    crit('Hipotermia', 'depuración renal', `${f0(clL)}, ${f0(clM)} y ${f0(clS)} mL/min frente a ${f0(cl0)} basal`,
      'cae de forma creciente con la temperatura, sin llegar a la mitad a 33 °C: a la calibración declarada (−6 % por grado) se suma la caída de gasto cardíaco por bradicardia, que es la otra vía por la que el frío baja la filtración',
      clL < cl0 && clM < clL && clS < clM && clM / cl0 > 0.5 && clS / cl0 > 0.35, SRC.motor); } }

const out = { version: '1.0.0-rc.4', fecha: new Date().toISOString().slice(0, 10), criterios: n, noConformes: bad, filas };
fs.writeFileSync(path.join(__dirname, 'extracorporeas_contraste.json'), JSON.stringify(out, null, 1));
console.log(`${n - bad}/${n} dentro de lo esperado · ${filas.filter(f => f.tipo === 'pendiente').length} pendientes documentados · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
process.exit(bad ? 1 : 0);
