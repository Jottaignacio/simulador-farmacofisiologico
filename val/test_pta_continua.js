'use strict';
/* PTA de los antimicrobianos con índice PK/PD, en dosis intermitente y en infusión continua (reconstruida en v66;
   recuperada del proyecto en 1.0.0-rc.1). Uso: node val/test_pta_continua.js
   · la PTA es un porcentaje en [0, 100] y no sube al subir la CIM;
   · en los fármacos tiempo-dependientes (fT>CIM), repartir la misma dosis diaria en infusión continua no da menos PTA
     que la intermitente (Roberts, Lancet Infect Dis 2014);
   · subir la dosis no baja la PTA;
   · en sepsis (más volumen, filtración aumentada) la PTA del aminoglucósido a dosis fija cae. */
const X = require('./ld.js')(['ptaCurve', 'esCont', 'DB', 'DRUGS', 'healthyPt']);
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const pt = () => X.healthyPt(70), N = 40;
const conPK = X.DRUGS.filter(D => D.pkpd && D.pkpd.bp && D.pkpd.bp.length);
chk(conPK.length >= 11, 'antimicrobianos con índice PK/PD', conPK.length, '≥ 11');
const f = a => a.map(x => Math.round(x)).join('/');
for (const D of conPK) {
  const mics = D.pkpd.bp.map(b => b[1]).sort((a, b) => a - b), tgt = D.pkpd.tgt;
  const it = { id: D.id, dose: D.d, tau: D.tau || 24, dur: D.dur ? D.dur * 60 : 30 };
  let p; try { p = X.ptaCurve(it, pt(), N, 3, tgt, mics); } catch (e) { chk(false, D.id + ' PTA intermitente', 'excepción ' + e.message, 'sin error'); continue; }
  chk(p.every(x => x >= 0 && x <= 100), `${D.id}: PTA dentro de 0–100 %`, f(p), '0–100');
  chk(p.every((x, k) => k === 0 || x <= p[k - 1] + 1e-9), `${D.id}: la PTA no sube al subir la CIM`, f(p), 'no creciente');
  const p2 = X.ptaCurve(Object.assign({}, it, { dose: D.d * 2 }), pt(), N, 3, tgt, mics);
  chk(p2.every((x, k) => x >= p[k] - 5), `${D.id}: duplicar la dosis no baja la PTA`, `${f(p)} → ${f(p2)}`, 'no baja (±5 por muestreo)');
  const inf = D.alt && D.alt.inf;
  if (D.pkpd.idx === 'ft' && inf) {
    const mgh = D.d * 24 / (D.tau || 24) / 24;
    const pc = X.ptaCurve({ id: D.id, dose: mgh, rt: 'inf', mode: 'continua' }, pt(), N, 3, tgt, mics);
    chk(pc.every((x, k) => x >= p[k] - 5), `${D.id}: la misma dosis diaria en infusión continua no da menos PTA (fT>CIM)`, `${f(p)} → ${f(pc)}`, 'igual o mayor');
  }
}
if (X.DB.gentamicina) {
  const g = X.DB.gentamicina, mics = g.pkpd.bp.map(b => b[1]).sort((a, b) => a - b);
  const a = X.ptaCurve({ id: 'gentamicina', dose: 350, tau: 24, dur: 30 }, pt(), N, 3, g.pkpd.tgt, mics);
  const s = X.ptaCurve({ id: 'gentamicina', dose: 350, tau: 24, dur: 30 }, Object.assign(pt(), { conds: { sepsis: { st: 'sep' } } }), N, 3, g.pkpd.tgt, mics);
  chk(s[0] < a[0] - 5, 'gentamicina 5 mg/kg: la sepsis baja la PTA (más volumen)', `${f(a)} → ${f(s)}`, 'menor');
}
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
