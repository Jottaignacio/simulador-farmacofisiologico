'use strict';
/* Batería 16 — potencia farmacodinámica contra anclajes externos (v70; reescrita desde su especificación en 1.0.0-rc.1).
   Uso: node val/test_potencia.js
   La batería de literatura contrasta solo farmacocinética. Esta ancla lo que se puede anclar por fuera de la escala de efecto:
   · el par equianalgésico parenteral de dosis única de la tabla de Davis: morfina 10 mg ≈ fentanilo 0,1 mg
     (analgesia y depresión respiratoria parecidas);
   · la respuesta a la dosis es monótona en los cinco opioides; la naloxona revierte la depresión respiratoria más
     cuanto mayor es su dosis;
   · el censo de los 10 enlaces con constante de unión publicada (Ki): cada uno con su mecanismo anotado y su φ
     (EC50 libre del motor / Ki) dentro de un rango justificado. Un enlace nuevo sin mecanismo, o un φ fuera, hace fallar;
   · todas las fichas entregan fármaco por todas las vías que declaran. */
const path = require('path');
const E = require(path.join(__dirname, '..', 'engine.js')); E.initCref();
const X = require('./ld.js')(['KIPHI']);
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const it = (id, dose, mode, x) => Object.assign({ id, dose, mode, tau: 24, start: 0, bolus: false }, x || {});
const P = () => E.healthyPt(70);
const pk = (reg, t) => { const s = E.simulate(reg, P(), Math.max(2, t + 1), true); return E.pdAt(s, Math.round(t / E.DT)).v; };
const f2 = x => (+x).toFixed(2);
// 1. par equianalgésico (Davis; morfina 10 mg EV ≈ fentanilo 0,1 mg EV), leído a los 15 min
{ const m = pk([it('morfina', 10, 'unica')], 0.25), f = pk([it('fentanilo', 100, 'unica')], 0.25), r = m.analg / f.analg;
  chk(r > 0.67 && r < 1.5, 'morfina 10 mg / fentanilo 0,1 mg: razón de analgesia', f2(r), '0,67–1,5');
  chk(Math.abs(m.rr - f.rr) < 3, 'morfina 10 mg y fentanilo 0,1 mg: depresión respiratoria parecida', `${f2(m.rr)} y ${f2(f.rr)} resp/min`, 'diferencia < 3'); }
// 2. respuesta a la dosis monótona en los opioides
{ const OP = [['morfina', [2.5, 5, 10, 20]], ['fentanilo', [25, 50, 100, 200]], ['metadona', [2.5, 5, 10, 20]], ['buprenorfina', [0.075, 0.15, 0.3, 0.6]], ['tramadol', [25, 50, 100, 200]]];
  const mal = [];
  for (const [id, ds] of OP) { const a = ds.map(d => pk([it(id, d, 'unica')], 0.5).analg); if (!a.every((x, k) => k === 0 || x >= a[k - 1] - 1e-6)) mal.push(`${id} ${a.map(x => x.toFixed(0)).join('/')}`); }
  chk(!mal.length, 'analgesia creciente con la dosis en los cinco opioides', mal.join(' · ') || 'los cinco', 'no decreciente'); }
// 3. reversión por naloxona, creciente con la dosis
{ const base = [it('morfina', 30, 'unica')], rr = d => pk(d ? base.concat([it('naloxona', d, 'unica', { start: 0.5 })]) : base, 0.75).rr;
  const r0 = rr(0), r1 = rr(0.04), r2 = rr(0.4);
  chk(r2 > r1 && r1 >= r0 - 1e-6, 'la naloxona revierte la depresión respiratoria de la morfina, más con mayor dosis', `${f2(r0)} → ${f2(r1)} → ${f2(r2)} resp/min`, 'creciente'); }
// 4. censo de enlaces con Ki publicada: mecanismo anotado y φ en su rango
const MEC = {
  'tramadol.MOR': ['afinidad propia ínfima (Ki 2400 nM); el efecto opioide depende del metabolito O-desmetilado', 0.5, 20],
  'morfina.MOR': ['agonista completo con reserva de receptor; carga la M6G y el paso por glicoproteína P', 3, 40],
  'buprenorfina.MOR': ['agonista parcial de afinidad muy alta y disociación lenta', 0.05, 1],
  'metadona.MOR': ['agonista completo; sustrato de glicoproteína P; razón equianalgésica dependiente del tiempo', 3, 40],
  'fentanilo.MOR': ['agonista completo lipofílico con reserva de receptor', 0.05, 1],
  'midazolam.GABAA': ['modulador positivo del sitio benzodiacepínico', 0.5, 6],
  'diazepam.GABAA': ['modulador positivo del sitio benzodiacepínico', 0.15, 2],
  'naloxona.MOR': ['antagonista competitivo puro', 0.4, 5],
  'flumazenil.GABAA': ['antagonista competitivo del sitio benzodiacepínico', 0.4, 5],
  'atropina.M': ['antagonista muscarínico competitivo no selectivo', 3, 50],
};
const enl = [], sinMec = [], fuera = [];
for (const id in X.KIPHI) for (const T in X.KIPHI[id]) { const k = `${id}.${T}`, phi = X.KIPHI[id][T]; enl.push(k);
  if (!MEC[k]) sinMec.push(k); else if (!(phi >= MEC[k][1] && phi <= MEC[k][2])) fuera.push(`${k} φ ${f2(phi)} (${MEC[k][1]}–${MEC[k][2]})`); }
chk(enl.length === Object.keys(MEC).length && !sinMec.length, 'cada enlace con constante de unión publicada tiene su mecanismo anotado', sinMec.join(', ') || `${enl.length} enlaces`, `${Object.keys(MEC).length}, todos anotados`);
chk(!fuera.length, 'φ (EC50 libre del motor / Ki publicada) dentro del rango que justifica su mecanismo', fuera.join(' · ') || enl.map(k => `${k.split('.')[0]} ${f2(X.KIPHI[k.split('.')[0]][k.split('.')[1]])}`).join(', '), 'todos en rango');
// 5. todas las vías declaradas entregan fármaco
const muda = [];
for (const D of E.DRUGS) { if (D.id === 'carbon') continue;
  for (const rt of [D.route].concat(Object.keys(D.alt || {}).filter(r => r !== D.route))) { const A = rt === D.route ? {} : D.alt[rt], u = A.u || D.u, d = A.d != null ? A.d : D.d;
    const cont = /\/(h|min)\b/.test(u) || rt === 'inf' || rt === 'insp'; const x = it(D.id, d, cont ? 'continua' : 'unica'); if (rt !== D.route) x.rt = rt;
    try { const c = E.simulate([x], P(), 24, false).comps.find(y => y.kind === 'p'); if (!(c.auc > 0)) muda.push(`${D.id} ${rt}`); } catch (e) { muda.push(`${D.id} ${rt}: ${e.message}`); } } }
chk(!muda.length, 'todas las fichas entregan fármaco por todas las vías que declaran', muda.join(', ') || `${E.DRUGS.length - 1} fichas (el carbón activado no se absorbe)`, 'ninguna vía muda');
console.log(`INFO  enlaces fármaco-diana con constante publicada: ${enl.length} de ${E.DRUGS.reduce((a, D) => a + (D.tg || []).length, 0)}. Los demás expresan su EC50 como múltiplo de la concentración que el propio motor produce (pendiente 3).`);
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
