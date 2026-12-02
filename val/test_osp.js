'use strict';
/* Composición corporal contra 100 adultos virtuales de PK-Sim y flujo renal contra mediciones en personas (v66).
   Uso: node val/test_osp.js [engine.js]
   · val/osp100.json: volumen y flujo de 14 órganos de 100 adultos de PK-Sim (OSP Suite 12.4.5; extraídos por GPT, SFH-061).
     Es una referencia de modelo a modelo: sirve para vigilar regresiones de bodyComp, no es validación en personas.
   · Flujo renal bilateral por resonancia de contraste de fase: Bax 2005 (n = 40, 838 ± 244 mL/min,
     doi 10.1097/01.RVI.0000161144.98350.28) y Keegan 2015 (n = 10, 24–37 años, 826 mL/min, doi 10.1186/s12968-014-0105-x).
   Criterios fijados antes de mirar el resultado de la v66:
     - cerebro, músculo, grasa, piel, hueso, flujo cerebral y gasto cardíaco: ≥ 80 % de los sujetos dentro de ±25 %;
     - flujo renal medio dentro de ±1 DE de Bax (594–1082 mL/min) y del joven dentro de ±30 % de Keegan;
     - (pendiente, solo se informa) el flujo renal del mayor de 60 años debería ser menor que el del menor de 40.
   Los volúmenes de corazón, riñón, intestino y pulmón NO se exigen: los nuestros son los de ICRP 89 y los de PK-Sim
   incluyen sangre o aire del órgano (diferencia de definición). Se informan. */
const path = require('path'), fs = require('fs');
const E = require(process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'engine.js'));
const D = JSON.parse(fs.readFileSync(path.join(__dirname, 'osp100.json'), 'utf8')).sujetos;
const GUT = ['Stomach', 'SmallIntestine', 'LargeIntestine', 'Spleen', 'Pancreas'];
const rows = D.map(s => {
  const pt = Object.assign(E.healthyPt(s.w), { sex: s.sex, h: s.h, yrs: s.yrs, w: s.w });
  const b = E.bodyComp(pt), Q = k => s.Q[k] * 60;
  const gutQ = GUT.reduce((a, k) => a + Q(k), 0);
  const co14 = Object.keys(s.Q).reduce((a, k) => a + Q(k), 0);
  return { s, b, r: {
    'V cerebro': b.vol.snc / s.V.Brain, 'V músculo': b.vol.musculo / s.V.Muscle, 'V grasa': b.vol.grasa / s.V.Fat,
    'V piel': b.vol.piel / s.V.Skin, 'V hueso': b.vol.hueso / s.V.Bone,
    'V hígado': b.vol.higado / s.V.Liver, 'V corazón': b.vol.corazon / s.V.Heart, 'V riñón': b.vol.rinones / s.V.Kidney,
    'Q cerebro': b.Q.snc / Q('Brain'), 'Q músculo': b.Q.musculo / Q('Muscle'), 'Q riñón': b.Q.rinones / Q('Kidney'),
    'Q hígado total': b.Q.higado / (Q('Liver') + gutQ), 'gasto cardíaco': b.co / co14 } };
});
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const gm = a => Math.exp(a.reduce((x, y) => x + Math.log(y), 0) / a.length);
const EXIGE = ['V cerebro', 'V músculo', 'V grasa', 'V piel', 'V hueso', 'Q cerebro', 'gasto cardíaco'];
for (const k of Object.keys(rows[0].r)) {
  const v = rows.map(x => x.r[k]), w = v.filter(x => x >= 0.75 && x <= 1.25).length;
  if (EXIGE.includes(k)) chk(w >= 80, `${k}: sujetos dentro de ±25 % de PK-Sim`, `${w}/100 (media geométrica ${gm(v).toFixed(2)})`, '≥ 80');
  else console.log(`INFO  ${k}: media geométrica ${gm(v).toFixed(2)}, dentro de ±25 % ${w}/100`);
}
const rbf = rows.map(x => x.b.Q.rinones / 60 * 1000), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const all = mean(rbf), young = mean(rows.filter(x => x.s.yrs >= 24 && x.s.yrs <= 37).map(x => x.b.Q.rinones / 60 * 1000));
chk(all >= 838 - 244 && all <= 838 + 244, 'flujo renal medio frente a Bax 2005 (838 ± 244 mL/min)', `${all.toFixed(0)} mL/min`, '594–1082');
chk(Math.abs(young / 826 - 1) <= 0.3, 'flujo renal de 24–37 años frente a Keegan 2015 (826 mL/min)', `${young.toFixed(0)} mL/min`, '±30 %');
const yq = mean(rows.filter(x => x.s.yrs < 40).map(x => x.b.Q.rinones)), oq = mean(rows.filter(x => x.s.yrs >= 60).map(x => x.b.Q.rinones));
// era pendiente en la v66 (el flujo renal de bodyComp no bajaba con la edad); corregido en v67–v68, ahora se exige
chk(oq < 0.85 * yq, 'el flujo renal cae con la edad (≥ 60 frente a < 40 años; PK-Sim: 0,76 frente a 1,20 L/min)', `${(oq / 60).toFixed(2)} frente a ${(yq / 60).toFixed(2)} L/min`, 'al menos 15 % menor');
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
