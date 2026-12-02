'use strict';
/* Batería 15 — unidades y dimensiones (v70; reescrita desde su especificación en 1.0.0-rc.1). Uso: node val/test_unidades.js
   Lo que cierra el hueco real: recalcula FUERA del motor cuánto fármaco debería entrar según la ficha y su unidad
   (por kilo, por minuto, mUI, gramos) y lo compara con lo que el motor administró. El balance de masa del control de
   calidad no lo ve: compara entrada del motor contra salida del motor, así que una conversión mal hecha cierra igual
   (es lo que pasó con la oxitocina hasta la v66). Además: un solo signo micro, las tres constantes de sal o potencia con
   su valor publicado, y el factor de conversión de concentración coherente con su par de unidades. */
const E = require(require('path').join(__dirname, '..', 'engine.js')); E.initCref();
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const W = 70, H = 48;
// constantes declaradas (fuente) que convierten la unidad de la ficha en la cantidad que entra al modelo
const SAL = {
  mgso4: [0.0986, 'Mg elemental del sulfato de magnesio heptahidrato: 24,305 / 246,47 g/mol = 9,86 %'],
  cagluc: [0.093, 'Ca elemental del gluconato de calcio: 40,08 / 430,37 g/mol = 9,3 %'],
  enoxaparina: [100, 'potencia anti-Xa de la enoxaparina: 1 mg ≈ 100 UI (ficha técnica)'],
  tld: [50, 'un comprimido de TLD contiene 50 mg de dolutegravir'],
};
const EXC = { sevoflurano: 'gas: la dosis es fracción inspirada', desflurano: 'gas: la dosis es fracción inspirada', isoflurano: 'gas: la dosis es fracción inspirada', carbon: 'no se absorbe: no hay entrada sistémica por definición' };
const IV = { iv: 1, ivc: 1, inf: 1 };
const conv = (u, dose) => { let x = dose; if (/\/kg/.test(u)) x *= W; if (/\/min/.test(u)) x *= 60; if (/^mUI/.test(u)) x /= 1000; if (/^g(\b|\/)/.test(u)) x *= 1000; return x; };
// 1. un solo signo micro (U+03BC); el signo micro U+00B5 se ve igual y rompe toda comparación de texto
const mu = E.DRUGS.filter(D => JSON.stringify(D).includes('µ')).map(D => D.id);
chk(!mu.length, 'todas las fichas usan la misma letra μ (U+03BC)', mu.join(', ') || `${E.DRUGS.length} fichas`, 'ninguna con U+00B5');
// 2–3. cantidad que entra, recalculada desde la ficha
const ivMal = [], evMal = []; let nIV = 0, nEV = 0; const sal = {};
for (const D of E.DRUGS) { if (EXC[D.id]) continue;
  for (const rt of [D.route].concat(Object.keys(D.alt || {}).filter(r => r !== D.route))) {
    const A = rt === D.route ? {} : (D.alt[rt] || {}), u = A.u || D.u, d = A.d != null ? A.d : D.d, F = A.F != null ? A.F : D.F;
    const cont = /\/(h|min)\b/.test(u) || rt === 'inf';
    const it = { id: D.id, dose: d, mode: cont ? 'continua' : 'unica', tau: 24, start: 0, bolus: false }; if (cont) it.end = 2; if (rt !== D.route) it.rt = rt;
    let c; try { c = E.simulate([it], E.healthyPt(W), H, false).comps.find(x => x.kind === 'p'); } catch (e) { ivMal.push(`${D.id} ${rt}: excepción ${e.message}`); continue; }
    let inp = 0; c.rates.forEach(r => { inp += r.r * Math.max(0, Math.min(r.b, H) - Math.max(r.a, 0)); }); c.bol.forEach(b => { inp += b.amt; });
    const k = SAL[D.id] ? SAL[D.id][0] : 1, esp = conv(u, d) * (cont ? 2 : 1) * k, r = inp / esp;
    // vía intravenosa: lo que entra / dosis convertida = la constante; extravascular: entra entre F y 1 vez la cantidad que fija la constante
    if (SAL[D.id]) sal[D.id] = IV[rt] ? r * k : D.id === 'enoxaparina' ? r * k / (F || 1) : (r >= (F || 0) * 0.995 && r <= 1.005 ? k : r * k);
    if (IV[rt]) { nIV++; if (Math.abs(r - 1) > 0.005) ivMal.push(`${D.id} ${rt} (${u}): ×${r.toFixed(3)}`); }
    else { nEV++; if (!(r >= (F || 0) * 0.995 - 1e-9 && r <= 1.005)) evMal.push(`${D.id} ${rt} (${u}): entra ×${r.toFixed(3)} con F ${F}`); } } }
chk(!ivMal.length, `vías intravenosas: lo que entra es exactamente lo que dice la ficha en su unidad (${nIV} pares fármaco-vía)`, ivMal.slice(0, 5).join(' · ') || 'todas ±0,5 %', '±0,5 %');
chk(!evMal.length, `vías extravasculares: lo que llega al sitio de absorción queda entre F y la dosis (${nEV} pares)`, evMal.slice(0, 5).join(' · ') || 'todas', 'F ≤ entrada/dosis ≤ 1');
// 4. constantes de sal y potencia verificadas contra lo que el motor administra
for (const id of ['mgso4', 'cagluc', 'enoxaparina', 'tld']) chk(sal[id] != null && Math.abs(sal[id] / SAL[id][0] - 1) < 0.01, SAL[id][1], sal[id] != null ? (+sal[id].toPrecision(4)).toString() : 'no medido', String(SAL[id][0]));
// 5. factor de conversión de concentración coherente con su par de unidades
const MASA = { g: 1e3, mg: 1, 'μg': 1e-3, ng: 1e-6, pg: 1e-9, UI: 1, mUI: 1e-3, 'μUI': 1e-6, mEq: 1 }, VOL = { L: 1, dL: 0.1, mL: 1e-3 };
const base = u => { const m = (u || '').match(/^(g|mg|μg|UI|mUI|mEq|comp\.)/); return m ? (m[1] === 'g' ? 'mg' : m[1] === 'mUI' ? 'UI' : m[1] === 'comp.' ? 'mg' : m[1]) : null; };
const inc = [], exc = []; let ok5 = 0;
for (const D of E.DRUGS) { const b = base(D.u), m = (D.cu || '').replace(/^Δ\S+\s*/, '').match(/^(g|mg|μg|ng|pg|UI|mUI|μUI|mEq)\/(L|dL|mL)/);
  if (!b || !m || EXC[D.id]) { exc.push(`${D.id} (${D.cu})`); continue; }
  const esp = MASA[b] / MASA[m[1]] * VOL[m[2]], cf = D.cf != null ? D.cf : 1;
  if (Math.abs(cf / esp - 1) < 1e-6) ok5++; else inc.push(`${D.id}: ${D.u} → ${D.cu} con cf ${cf}, esperado ${esp}`); }
chk(!inc.length, `factor de conversión coherente con el par de unidades (${ok5} fichas)`, inc.slice(0, 4).join(' · ') || 'todas', 'ninguna incoherente');
console.log(`INFO  sin par convertible, declaradas aparte (${exc.length}): ${exc.join(', ')}`);
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
