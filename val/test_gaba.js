'use strict';
/* Bloqueo del canal GABA-A por β-lactámicos (diana GABAI, v63). Reconstruida en v66; recuperada del proyecto en 1.0.0-rc.1.
   Uso: node val/test_gaba.js
   Expectativas de principio (Imani 2017, doi 10.1093/jac/dkx209; Lalanne 2023, doi 10.3390/antibiotics12040680):
   · el bloqueo nunca activa el canal (signo) y no aparece en fármacos sin la diana;
   · crece con la exposición: dosis mayor o ERC G5 sin ajustar → más ocupación, menor umbral convulsivo y alerta;
   · el cefepime es el de mayor riesgo y el meropenem el de menor entre los de la biblioteca;
   · la epilepsia baja el umbral convulsivo con el mismo régimen. */
const E = require(require('path').join(__dirname, '..', 'engine.js')); E.initCref();
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const it = (id, dose, tau) => ({ id, dose, mode: 'repetida', tau, start: 0, bolus: false });
const P = x => Object.assign(E.healthyPt(70), x || {});
const ERC5 = { clcr: 10, conds: { erc: { st: 'g5' } } };
const at = (reg, pt) => { const s = E.simulate(reg, pt, 72, true); return E.pdAt(s, Math.round(70 / E.DT)); };
const g = pd => (pd.a && pd.a.GABAI) || 0, f = x => x.toFixed(2);
const BL = [['cefepime', 2000, 8], ['meropenem', 1000, 8], ['piptazo', 4500, 6], ['ceftriaxona', 2000, 24], ['amoxicilina', 1000, 8]];
const conDiana = E.DRUGS.filter(D => (D.tg || []).some(t => t[0] === 'GABAI')).map(D => D.id);
chk(BL.every(([id]) => conDiana.includes(id)), 'los β-lactámicos de la biblioteca tienen la diana GABAI', conDiana.join(', '), 'incluye los 5');
const r = {};
for (const [id, d, tau] of BL) {
  const a = at([it(id, d, tau)], P()), b = at([it(id, d, tau)], P(ERC5)), c = at([it(id, d * 2, tau)], P()), e = at([it(id, d, tau)], P({ conds: { epi: { st: 'ctrl' } } }));
  r[id] = { a, b };
  chk(g(a) <= 1e-9 && g(b) <= 1e-9, `${id}: el bloqueo nunca activa el canal`, `${f(g(a))} / ${f(g(b))}`, '≤ 0');
  chk(g(b) <= g(a) + 1e-6 && b.v.seiz <= a.v.seiz + 1e-6, `${id}: la ERC G5 sin ajuste aumenta la ocupación y baja el umbral convulsivo`, `GABAI ${f(g(a))} → ${f(g(b))}, umbral ${a.v.seiz.toFixed(0)} → ${b.v.seiz.toFixed(0)}`, 'no menor');
  chk(g(c) <= g(a) + 1e-6, `${id}: duplicar la dosis no reduce la ocupación`, `${f(g(a))} → ${f(g(c))}`, 'no menor');
  chk(e.v.seiz < a.v.seiz, `${id}: la epilepsia baja el umbral convulsivo con el mismo régimen`, `${a.v.seiz.toFixed(0)} → ${e.v.seiz.toFixed(0)}`, 'menor');
}
chk(g(r.cefepime.b) < g(r.piptazo.b) && g(r.piptazo.b) <= g(r.meropenem.b) + 1e-6, 'en ERC G5: cefepime > piperacilina > meropenem', `${f(g(r.cefepime.b))} / ${f(g(r.piptazo.b))} / ${f(g(r.meropenem.b))}`, 'ordenados');
chk(r.cefepime.b.alerts.some(x => /blneuro/.test(x.id)), 'cefepime 2 g c/8 h en ERC G5: alerta de neurotoxicidad', r.cefepime.b.alerts.map(x => x.id).filter(x => /blneuro|seiz/.test(x)).join(', ') || 'ninguna', 'blneuro-cefepime');
chk(!r.meropenem.a.alerts.some(x => /blneuro/.test(x.id)), 'meropenem a dosis habitual con riñón normal: sin alerta', 'sin blneuro', 'sin alerta');
{ const m = at([{ id: 'midazolam', dose: 5, mode: 'unica', tau: 24, start: 0, bolus: false }], P());
  chk(!g(m), 'midazolam no ocupa el sitio de bloqueo (actúa como modulador positivo)', f(g(m)), '0'); }
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
