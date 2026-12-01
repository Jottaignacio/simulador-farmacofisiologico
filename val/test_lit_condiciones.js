// Condiciones clínicas prioritarias contra definiciones y datos publicados (v72)
'use strict';
/* Uso: node val/test_lit_condiciones.js   → val/condiciones_contraste.json
   Contrasta la MAGNITUD de lo que cada estado le hace al paciente (no solo que declare procedencia) en las seis
   condiciones que la línea 3 del proyecto marca como prioritarias: enfermedad renal crónica, lesión renal aguda,
   insuficiencia cardíaca, sepsis, cirrosis y hepatopatía aguda, más la hipoalbuminemia.
   Dos tipos de fila:
     · criterio  — una definición o un dato publicado que el estado tiene que cumplir. Si falla, la batería falla.
     · pendiente — una discrepancia encontrada y todavía no corregida, con su severidad y su fuente. No hace fallar
                   la batería, pero queda impresa y en el JSON, que es lo que se entrega al revisor externo (E3). */
const path = require('path'), fs = require('fs');
const E = require(path.join(__dirname, '..', 'engine.js')); E.initCref();
const pt = (c, st) => Object.assign(E.healthyPt(70), c ? { conds: { [c]: { st } } } : {});
const V = (c, st) => E.baselineV(pt(c, st)), M = (c, st) => E.patientModel(pt(c, st));
const v0 = V(), filas = []; let n = 0, bad = 0;
const SRC = {
  kdigoCKD: 'KDIGO 2012 Clinical Practice Guideline for the Evaluation and Management of CKD, Kidney Int Suppl 2013;3:1-150 (categorías G1–G5)',
  kdigoAKI: 'KDIGO 2012 Clinical Practice Guideline for Acute Kidney Injury, Kidney Int Suppl 2012;2:1-138 (estadios por creatinina)',
  moranne: 'Moranne et al., J Am Soc Nephrol 2009, doi 10.1681/ASN.2008020159 (NephroTest, 1038 pacientes con TFG medida)',
  sepsis3: 'Singer et al., JAMA 2016, doi 10.1001/jama.2016.0287 (Sepsis-3)',
  child: 'Clasificación de Child-Pugh (Pugh et al., Br J Surg 1973, doi 10.1002/bjs.1800600817)',
  tarantino: 'Tarantino et al., BMC Gastroenterol 2009, doi 10.1186/1471-230X-9-21 (amonio por clase de Child)',
  bernal: 'Bernal et al., Hepatology 2007, doi 10.1002/hep.21838 (amonio arterial en falla hepática aguda)',
  aasldALF: 'AASLD, Lee et al., Hepatology 2012 (definición de falla hepática aguda: INR ≥ 1,5 y encefalopatía, < 26 semanas)',
  dincer: 'Dincer et al., Hepatogastroenterology 2005;52:1521-5 (el índice cardíaco crece con el puntaje de Child-Pugh)',
  berzigotti: 'Berzigotti et al., J Hepatol 2011, doi 10.1016/j.jhep.2010.10.038 (síndrome hiperdinámico en cirrosis)',
  forrester: 'Forrester et al., N Engl J Med 1976 (índice cardíaco < 2,2 L/min/m² = hipoperfusión)',
};
const crit = (cond, est, variable, valor, esperado, ok, fuente) => { n++; if (!ok) bad++; filas.push({ tipo: 'criterio', cond, est, variable, valor, esperado, resultado: ok ? 'conforme' : 'no conforme', fuente });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${cond} ${est} · ${variable}: ${valor} (esperado ${esperado})`); };
const pend = (cond, est, variable, valor, esperado, sev, nota, fuente) => { filas.push({ tipo: 'pendiente', cond, est, variable, valor, esperado, severidad: sev, nota, fuente });
  console.log(`INFO  pendiente [${sev}] ${cond} ${est} · ${variable}: ${valor} frente a ${esperado} — ${nota}`); };
const f1 = x => (+x).toFixed(1), f2 = x => (+x).toFixed(2);

// ── Enfermedad renal crónica: categoría de filtración y complicaciones
const G = { g3a: [45, 59], g3b: [30, 44], g4: [15, 29], g5: [0, 14.99] };
for (const st in G) { const m = M('erc', st); crit('ERC', st, 'aclaramiento de creatinina (mL/min)', f1(m.clcr), `${G[st][0]}–${Math.round(G[st][1])}`, m.clcr >= G[st][0] && m.clcr <= G[st][1], SRC.kdigoCKD); }
{ const k4 = V('erc', 'g4').k, k5 = V('erc', 'g5').k; crit('ERC', 'g4–g5', 'potasio (mmol/L)', `${f1(k4)} y ${f1(k5)}`, 'mayor que en G3 y que el basal, < 6', k5 >= k4 && k4 > v0.k && k5 < 6, SRC.moranne); }
{ const h = V('erc', 'g5').hco3, hb = V('erc', 'g5').hb;
  if (h >= 23.5) pend('ERC', 'g5', 'bicarbonato (mmol/L)', f1(h), 'acidosis metabólica en ~39 % con TFG medida < 20', 'moderada', 'el motor no baja el bicarbonato en ninguna categoría; acidosis aparece desde TFG ~40', SRC.moranne);
  if (hb >= 13) pend('ERC', 'g4–g5', 'hemoglobina (g/dL)', f1(hb), 'anemia en ~41 % con TFG medida < 20; umbral de detección 44 mL/min', 'moderada', 'la anemia de la ERC no está modelada; no cambia la farmacocinética, sí lo que muestra el monitor', SRC.moranne); }

// ── Lesión renal aguda: creatinina frente a la basal
const AKI = { k1: [1.5, 1.99], k2: [2.0, 2.99], k3: [3.0, 99] };
for (const st in AKI) { const r = V('ira', st).creat / v0.creat; crit('LRA', st, 'creatinina / basal', f2(r), `${AKI[st][0]}–${AKI[st][1] > 50 ? '…' : AKI[st][1]}`, r >= AKI[st][0] && r <= AKI[st][1], SRC.kdigoAKI); }

// ── Insuficiencia cardíaca
{ const v = V('icfer', 'desc'), bsa = E.bodyComp(E.healthyPt(70)).bsa, ci = v.co / bsa;
  crit('IC FEVI reducida', 'descompensada', 'índice cardíaco (L/min/m²)', f2(ci), '< 2,2 (perfil frío)', ci < 2.2, SRC.forrester);
  crit('IC FEVI reducida', 'descompensada', 'congestión y SpO₂', `cong ${f1(v.cong)}, SpO₂ ${f1(v.spo2)}`, 'congestión > 0 y SpO₂ bajo el basal', v.cong > 0 && v.spo2 < v0.spo2, SRC.forrester);
  const c = V('icfer', 'comp'); crit('IC FEVI reducida', 'compensada', 'índice cardíaco (L/min/m²)', f2(c.co / bsa), '≥ 2,2 (sin hipoperfusión)', c.co / bsa >= 2.2, SRC.forrester); }
{ const v = V('icfep', 'desc'); crit('IC FEVI preservada', 'descompensada', 'congestión y gasto', `cong ${f1(v.cong)}, gasto ×${f2(v.co / v0.co)}`, 'congestión > 0 con gasto ≥ ×0,85 (la falla es diastólica)', v.cong > 0 && v.co / v0.co >= 0.85, SRC.forrester); }

// ── Sepsis (Sepsis-3)
{ const s = V('sepsis', 'shock'), p = V('sepsis', 'sep');
  crit('Sepsis', 'shock', 'PAM sin vasopresor (mmHg)', f1(s.map), '< 65', s.map < 65, SRC.sepsis3);
  crit('Sepsis', 'shock', 'lactato (mmol/L)', f1(s.lact), '> 2', s.lact > 2, SRC.sepsis3);
  crit('Sepsis', 'sepsis y shock', 'gasto cardíaco', `×${f2(p.co / v0.co)} y ×${f2(s.co / v0.co)}`, 'aumentado (fase hiperdinámica), resistencia baja', p.co > v0.co && s.co > v0.co && s.svr < v0.svr, SRC.sepsis3);
  if (s.pltc >= v0.pltc) pend('Sepsis', 'shock', 'recuento plaquetario (×10⁹/L)', f1(s.pltc), 'trombocitopenia frecuente; es componente del SOFA', 'moderada', 'la sepsis no baja las plaquetas en el modelo', SRC.sepsis3); }

// ── Cirrosis: puntaje de Child-Pugh reconstruido desde los laboratorios que muestra el monitor
const pts = v => { const b = v.bd + v.bi, a = v.alb != null ? v.alb : null; return (b < 2 ? 1 : b <= 3 ? 2 : 3) + (v.inr < 1.7 ? 1 : v.inr <= 2.3 ? 2 : 3); };
const CH = { A: [5, 6], B: [7, 9], C: [10, 15] }, ASC = { A: 2, B: 4, C: 5 }; // ascitis + encefalopatía mínimas compatibles con cada clase
for (const st in CH) { const v = V('cirr', st), m = M('cirr', st), albPts = m.alb > 3.5 ? 1 : m.alb >= 2.8 ? 2 : 3, tot = pts(v) + albPts + ASC[st];
  crit('Cirrosis', 'Child ' + st, 'puntaje de Child-Pugh con bilirrubina, albúmina e INR del monitor', String(tot), `${CH[st][0]}–${CH[st][1]}`, tot >= CH[st][0] && tot <= CH[st][1], SRC.child); }
{ const nh = ['A', 'B', 'C'].map(st => V('cirr', st).nh3); crit('Cirrosis', 'A, B, C', 'amonio (μmol/L)', nh.map(Math.round).join(', '), '45, 66, 108 ± 10 %', [45, 66, 108].every((x, i) => Math.abs(nh[i] / x - 1) < 0.1), SRC.tarantino); }
{ const co = ['A', 'B', 'C'].map(st => V('cirr', st).co / v0.co);
  if (!(co[2] > co[0] && co[2] > 1.05)) pend('Cirrosis', 'B y C', 'gasto cardíaco', co.map(x => '×' + f2(x)).join(', '), 'aumentado y creciente con la clase (circulación hiperdinámica)', 'moderada', 'el modelo no tiene circulación hiperdinámica: gasto, resistencia y presión quedan como en el sano. Falta una fuente con la magnitud por clase antes de ajustarlo', SRC.dincer + '; ' + SRC.berzigotti); }

// ── Hepatopatía aguda
{ const v = V('hepa', 'grave');
  crit('Hepatopatía aguda', 'falla hepática aguda', 'INR', f2(v.inr), '≥ 1,5', v.inr >= 1.5, SRC.aasldALF);
  crit('Hepatopatía aguda', 'falla hepática aguda', 'amonio arterial (μmol/L)', f1(v.nh3), '> 100 (predice encefalopatía grave)', v.nh3 > 100, SRC.bernal);
  crit('Hepatopatía aguda', 'falla hepática aguda', 'sedación (RASS)', f1(v.rass), '< 0 (encefalopatía)', v.rass < 0, SRC.aasldALF); }

// ── Hipoalbuminemia: los estados caen en el rango de su rótulo
{ const l = M('hipoalb', 'leve').alb, s = M('hipoalb', 'sev').alb;
  crit('Hipoalbuminemia', 'leve y grave', 'albúmina (g/dL)', `${l} y ${s}`, '2,8–3,4 y < 2,5', l >= 2.8 && l <= 3.4 && s < 2.5, 'rótulos de los estados'); }

fs.writeFileSync(path.join(__dirname, 'condiciones_contraste.json'), JSON.stringify({ fecha: new Date().toISOString().slice(0, 10), filas }, null, 1));
const np = filas.filter(f => f.tipo === 'pendiente').length;
console.log(`${n - bad}/${n} dentro de lo esperado · ${np} discrepancias pendientes documentadas · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
