'use strict';
/* Correcciones de la v66 (errores heredados del código del 30-10). Recuperada del proyecto en 1.0.0-rc.1. Uso: node val/test_v66.js */
const X = require('./ld.js')(['prepInfo', 'healthyPt', 'baselineV', 'simulate', 'pdAt', 'DT']);
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const pt = x => Object.assign(X.healthyPt(70), x || {});
// 1. oxitocina: 4 mUI/min con 10 UI en 500 mL (20 mUI/mL) = 0,24 UI/h = 12 mL/h (antes 0,012 mL/h por doble división)
for (const [d, ml] of [[2, 6], [4, 12], [20, 60]]) { const p = X.prepInfo({ id: 'oxitocina', dose: d, mode: 'continua', tau: 24, start: 0 }, pt());
  chk(Math.abs(p.mlh - ml) < 1e-6, `oxitocina ${d} mUI/min, bolsa 10 UI/500 mL`, `${p.mlh} mL/h`, `${ml} mL/h`); }
// 2. amonio por clase de Child-Pugh (Tarantino 2009, medianas 45 / 66 / 108 µmol/L) y sin hiperamonemia por anticoagulación
const nh = c => X.baselineV(pt({ conds: c })).nh3;
chk(Math.abs(nh({}) - 30) < 1, 'amonio basal', nh({}).toFixed(0), '30');
for (const [st, ref] of [['A', 45], ['B', 66], ['C', 108]]) chk(Math.abs(nh({ cirr: { st } }) / ref - 1) < 0.15, `cirrosis Child ${st}: amonio`, nh({ cirr: { st } }).toFixed(0) + ' µmol/L', `${ref} ± 15 %`);
{ const s = X.simulate([{ id: 'acenocumarol', dose: 4, mode: 'cronica', tau: 24, start: 0, bolus: false }], pt(), 120, true), v = X.pdAt(s, s.N - 1).v;
  chk(v.inr > 2 && Math.abs(v.nh3 - 30) < 1, 'acenocumarol: INR terapéutico sin hiperamonemia', `INR ${v.inr.toFixed(1)}, amonio ${v.nh3.toFixed(0)}`, 'INR > 2, amonio 30'); }
// 3. v67–v68 (reescrita en 1.0.0-rc.1 desde el diagnóstico v68): cada fármaco oral alcanza el F que declara su ficha (±0,04)
//    y Fa·Fg nunca supera 1. El paracetamol era el único que no lo cumplía (declaraba 0,88 con un techo de 0,77): se corrigió a 0,80.
{ const E2 = require(require('path').join(__dirname, '..', 'engine.js')); E2.initCref(); const mal = []; let k = 0;
  for (const D of E2.DRUGS) { if (D.route !== 'oral' || D.id === 'carbon') continue; k++;
    const c = E2.simulate([{ id: D.id, dose: D.d, mode: 'unica', tau: 24, start: 0, bolus: false }], E2.healthyPt(70), 24, false).comps.find(x => x.kind === 'p');
    const F = c.fafg * Math.min(1, c._Fh * (c.fpB || 1)); if (Math.abs(F - D.F) > 0.04 || c.fafg > 1.0001) mal.push(`${D.id} F ${F.toFixed(2)} / ficha ${D.F}${c.fafg > 1.0001 ? ', Fa·Fg ' + c.fafg.toFixed(2) : ''}`); }
  chk(!mal.length, `los ${k} fármacos orales alcanzan el F de su ficha y Fa·Fg ≤ 1`, mal.join(' · ') || 'todos', '±0,04'); }
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
