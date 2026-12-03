'use strict';
/* Anestésicos inhalados y actividad cerebral (EEG). Uso: node val/test_cerebro.js [engine.js]
   Expectativas de primeros principios, no instantáneas del propio modelo:
   · MAC según la edad: metaanálisis de Mapleson 1996 (doi 10.1093/bja/76.2.179), −6 % por década.
   · Equipotencia: a 1 MAC los tres dan la misma profundidad; a 0,34 MAC (MAC-despierto) el paciente despierta.
   · La solubilidad sangre:gas ordena la entrada y la salida, y el despertar se alarga con la duración en el más soluble.
   · Eliminación por exhalación: cirrosis y enfermedad renal no prolongan el despertar.
   · Firmas del EEG de Purdon y Brown (Anesthesiology 2015; Br J Anaesth 2015, doi 10.1093/bja/aev213). */
const path = require('path');
const E = require(process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'engine.js')); E.initCref();
const it = (id, dose, mode, x) => Object.assign({ id, dose, mode, tau: 24, start: 0, bolus: false }, x || {});
const P = x => Object.assign(E.healthyPt(70), x || {});
let n = 0, bad = 0; const filas = [];
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; filas.push({ ok, name, val, exp }); console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const f2 = x => (+x).toFixed(2);
const VOL = ['desflurano', 'sevoflurano', 'isoflurano'], MAC40 = { desflurano: 6.6, sevoflurano: 1.8, isoflurano: 1.17 };
const at = (reg, pt, t, H) => { const s = E.simulate(reg, pt, H || Math.ceil(t) + 1, true), i = Math.round(t / E.DT), pd = E.pdAt(s, i); return { s, pd, v: pd.v, e: E.eegAt(s, i, pd), c: s.comps[0] }; };
const bandas = e => { const b = e.bandas, t = b.delta + b.theta + b.alfa + b.beta + b.gamma; return { delta: b.delta / t, theta: b.theta / t, alfa: b.alfa / t, beta: b.beta / t, gamma: b.gamma / t }; };

// ---- 1. MAC por edad
for (const id of VOL) {
  const m40 = E.macOf(E.DB[id], P({ yrs: 40 })), m80 = E.macOf(E.DB[id], P({ yrs: 80 })), m20 = E.macOf(E.DB[id], P({ yrs: 20 }));
  chk(Math.abs(m40 / MAC40[id] - 1) < 0.02, `MAC de ${id} a los 40 años`, f2(m40) + ' %', MAC40[id] + ' ± 2 %');
  chk(Math.abs(m80 / m40 - Math.pow(10, -0.00269 * 40)) < 0.01, `MAC de ${id} a los 80 años / a los 40`, f2(m80 / m40), '0,78 (−6 % por década)');
  chk(m20 > m40, `MAC de ${id} mayor en el joven`, f2(m20 / m40), '> 1');
}
// ---- 2. entrada: FA/FI a los 5 min, ordenada por solubilidad
const FAFI = { desflurano: 0.70, sevoflurano: 0.60, isoflurano: 0.45 }, got = {};
for (const id of VOL) { const mac = E.macOf(E.DB[id], P()); const r = at([it(id, mac, 'continua')], P(), 5 / 60, 1); got[id] = r.c.C[Math.round(5 / 60 / E.DT)] / mac; chk(Math.abs(got[id] / FAFI[id] - 1) < 0.2, `FA/FI de ${id} a los 5 min`, f2(got[id]), FAFI[id] + ' ± 20 %'); }
chk(got.desflurano > got.sevoflurano && got.sevoflurano > got.isoflurano, 'la entrada se ordena por solubilidad (desflurano > sevoflurano > isoflurano)', VOL.map(k => f2(got[k])).join(' / '), 'decreciente');
// ---- 3. equipotencia a 1 MAC y despertar a 0,34 MAC
const eq = {};
for (const id of VOL) { const mac = E.macOf(E.DB[id], P()); eq[id] = at([it(id, mac, 'continua')], P(), 3, 4); const lo = at([it(id, 0.34 * mac, 'continua')], P(), 3, 4);
  chk(eq[id].v.rass <= -3.5, `${id} a 1 MAC: anestesia general (RASS)`, f2(eq[id].v.rass), '≤ −3,5');
  chk(eq[id].e.idx >= 40 && eq[id].e.idx <= 65, `${id} a 1 MAC: índice de profundidad`, f2(eq[id].e.idx), '40–65');
  chk(lo.v.rass > -3 && lo.v.rass < -1, `${id} a 0,34 MAC (MAC-despierto): en la frontera de la respuesta a la orden`, f2(lo.v.rass), 'RASS entre −3 y −1'); }
{ const r = VOL.map(k => eq[k].v.rass), ix = VOL.map(k => eq[k].e.idx);
  chk(Math.max(...r) - Math.min(...r) < 0.6, 'a 1 MAC los tres dan la misma profundidad (RASS)', r.map(f2).join(' / '), 'diferencia < 0,6');
  chk(Math.max(...ix) - Math.min(...ix) < 8, 'a 1 MAC los tres dan el mismo índice', ix.map(f2).join(' / '), 'diferencia < 8'); }
// ---- 4. adulto mayor dosificado a SU MAC
for (const id of ['sevoflurano']) { const a = P({ yrs: 40 }), b = P({ yrs: 80 }); const ra = at([it(id, E.macOf(E.DB[id], a), 'continua')], a, 3, 4), rb = at([it(id, E.macOf(E.DB[id], b), 'continua')], b, 3, 4);
  const dR = rb.v.rass - ra.v.rass, dI = rb.e.idx - ra.e.idx;
  chk(Math.abs(dR) < 0.8, `${id}: 80 años a su MAC frente a 40 años a la suya (RASS)`, f2(dR), 'diferencia < 0,8');
  chk(!(dR < -0.3 && dI > 3) && !(dR > 0.3 && dI < -3), `${id}: RASS e índice no se contradicen entre los 40 y los 80 años`, `ΔRASS ${f2(dR)}, Δíndice ${f2(dI)}`, 'mismo sentido'); }
// ---- 5. salida: despertar según la duración del caso
const wake = (id, dur, ptx) => { const pt = P(ptx), mac = E.macOf(E.DB[id], pt), H = dur + 3; const s = E.simulate([it(id, mac, 'continua', { end: dur })], pt, H, true);
  for (let i = Math.round(dur / E.DT); i < s.N; i++) if (E.pdAt(s, i).v.rass > -2) return (i * E.DT - dur) * 60; return 999; };
const w = {}; for (const id of VOL) w[id] = [0.5, 2, 8].map(d => wake(id, d));
chk(w.desflurano[2] <= w.sevoflurano[2] && w.sevoflurano[2] <= w.isoflurano[2], 'despertar tras 8 h: desflurano ≤ sevoflurano ≤ isoflurano', VOL.map(k => Math.round(w[k][2]) + ' min').join(' / '), 'creciente');
chk(w.isoflurano[2] > w.isoflurano[0] * 1.5, 'el despertar del isoflurano se alarga con la duración (0,5 h → 8 h)', `${Math.round(w.isoflurano[0])} → ${Math.round(w.isoflurano[2])} min`, 'al menos ×1,5');
chk(w.desflurano[2] <= w.desflurano[0] * 1.3, 'el despertar del desflurano casi no depende de la duración', `${Math.round(w.desflurano[0])} → ${Math.round(w.desflurano[2])} min`, 'a lo más ×1,3');
chk(w.desflurano[1] <= 15, 'despertar del desflurano tras 2 h', Math.round(w.desflurano[1]) + ' min', '≤ 15 min (clínico 5–7; límite conocido del modelo de una fase)');
// ---- 6. eliminación por exhalación (v71: separada en tres: ERC nula, vía hepática ~5 %, cirrosis con su hemodinamia)
{ const frac = ptx => { const pt = P(ptx), mac = E.macOf(E.DB.sevoflurano, pt); const s = E.simulate([it('sevoflurano', mac, 'continua', { end: 2 })], pt, 4, true); const c = s.comps[0]; return [2.25, 3].map(t => c.C[Math.round(t / E.DT)] / mac); };
  const b = frac(), ci = frac({ conds: { cirr: { st: 'C' } } }), er = frac({ clcr: 12, conds: { erc: { st: 'g5' } } });
  const dE = Math.max(Math.abs(er[0] / b[0] - 1), Math.abs(er[1] / b[1] - 1)), dC = Math.max(Math.abs(ci[0] / b[0] - 1), Math.abs(ci[1] / b[1] - 1));
  chk(dE < 0.02, 'sevoflurano 2 h: la ERC G5 no cambia la fracción espirada (no se elimina por el riñón)', `${(100 * dE).toFixed(1)} %`, '< 2 %');
  // v72: la v71 atribuía este cambio a la «circulación hiperdinámica», que el modelo no tiene (gasto ×1,00 en Child C).
  // Medido por descomposición: ~15 de los 25 puntos vienen de la hipoventilación (la sensibilidad GABA-A ×2 de la
  // cirrosis profundiza la anestesia a la misma dosis, el volumen minuto baja de 6,3 a 5,7 L/min y la PaCO₂ sube de 43 a
  // 47) y ~9 del cortocircuito portosistémico y la menor función hepática; el flujo hepático y el volumen, menos de 1.
  // v1.0.0-rc.1: el umbral vuelve a 0,35 después de corregir cómo se reparte el gasto. La cirrosis tiene circulación
  // hiperdinámica (gasto ×1,39 en Child C), pero esa vasodilatación es esplácnica: el exceso de gasto se va por el lecho
  // mesentérico y el cortocircuito, no a músculo y grasa. Mientras el motor escalaba todos los flujos con el gasto, el
  // lavado se enlentecía un 48 % en vez de un 30 %, que es lo que explican la hipoventilación y el cortocircuito. La
  // lectura del cierre de la v71 se sostiene: la causa dominante es ventilatoria.
  chk(dC < 0.35, 'sevoflurano 2 h: la cirrosis Child C enlentece el lavado dentro de lo que explican la hipoventilación y el cortocircuito', `${(100 * dC).toFixed(1)} %`, '< 35 %');
  { const pc = (ptx, t) => { const pt = P(ptx), mac = E.macOf(E.DB.sevoflurano, pt); const s = E.simulate([it('sevoflurano', mac, 'continua', { end: 2 })], pt, 4, true); return E.pdAt(s, Math.round(t / E.DT)).v; };
    const a = pc({}, 2.25), c = pc({ conds: { cirr: { st: 'C' } } }, 2.25), co = c.co / a.co;
    chk(c.paco2 > a.paco2 && c.mv < a.mv && co > 1.2, 'sevoflurano 2 h: en la cirrosis Child C la causa es ventilatoria: el gasto sube pero su exceso es esplácnico y no llega a los tejidos que almacenan el gas', `PaCO₂ ${f2(a.paco2)} → ${f2(c.paco2)}, volumen minuto ${f2(a.mv)} → ${f2(c.mv)} L/min, gasto ×${f2(co)}`, 'PaCO₂ sube, volumen minuto baja y el gasto sube más de un 20 % sin arrastrar el lavado'); }
  const wb = wake('sevoflurano', 2), wc = wake('sevoflurano', 2, { conds: { cirr: { st: 'C' } } });
  chk(wc > wb, 'sevoflurano 2 h: el cirrótico Child C despierta más tarde (mayor sensibilidad, no menor eliminación)', `${Math.round(wb)} → ${Math.round(wc)} min`, 'más tarde'); }
// ---- 7. firmas del EEG
const aw = at([], P(), 1, 2);
chk(aw.e.idx >= 90 && aw.e.sr === 0, 'despierto: índice alto y sin supresión', `índice ${f2(aw.e.idx)}, supresión ${aw.e.sr}`, 'índice ≥ 90, supresión 0');
{ const ds = [2, 4, 6, 9, 14].map(r => at([it('propofol', r, 'continua')], P(), 3, 4)); const ix = ds.map(x => x.e.idx);
  chk(ix.every((x, k) => k === 0 || x <= ix[k - 1] + 0.5), 'propofol: el índice baja al subir la infusión (2 → 14 mg/kg/h)', ix.map(x => Math.round(x)).join(' / '), 'no creciente');
  const b0 = bandas(aw.e), b6 = bandas(ds[2].e);
  chk(b6.alfa + b6.delta > b0.alfa + b0.delta && b6.beta + b6.gamma < b0.beta + b0.gamma, 'propofol 6 mg/kg/h: alfa frontal y ondas lentas, menos actividad rápida', `alfa+delta ${f2(b0.alfa + b0.delta)} → ${f2(b6.alfa + b6.delta)}; beta+gamma ${f2(b0.beta + b0.gamma)} → ${f2(b6.beta + b6.gamma)}`, 'sube / baja');
  chk(ds[2].e.sef < aw.e.sef - 5, 'propofol 6 mg/kg/h: baja la frecuencia de borde espectral', `${f2(aw.e.sef)} → ${f2(ds[2].e.sef)} Hz`, 'baja más de 5 Hz');
  chk(ds[4].e.sr > 0 && ds[1].e.sr === 0, 'propofol: brote-supresión solo a dosis altas', `supresión ${f2(ds[1].e.sr)} % a 4 mg/kg/h, ${f2(ds[4].e.sr)} % a 14`, '0 a dosis habitual, > 0 a dosis alta'); }
{ const pr = at([it('propofol', 6, 'continua')], P(), 3, 4), sv = at([it('sevoflurano', E.macOf(E.DB.sevoflurano, P()), 'continua')], P(), 3, 4);
  chk(bandas(sv.e).theta > bandas(pr.e).theta * 1.3, 'sevoflurano: más theta que el propofol a profundidad parecida', `${f2(bandas(pr.e).theta)} → ${f2(bandas(sv.e).theta)}`, 'al menos ×1,3'); }
{ const k = at([it('ketamina', E.DB.ketamina.d * 3, E.DB.ketamina.mode)], P(), 1, 2), b0 = bandas(aw.e), bk = bandas(k.e);
  chk(k.e.idx > 80, 'ketamina: el índice no baja aunque el paciente esté disociado', f2(k.e.idx), '> 80');
  chk(bk.gamma + bk.beta >= b0.gamma + b0.beta, 'ketamina: actividad rápida (beta y gamma) conservada o aumentada', `${f2(b0.gamma + b0.beta)} → ${f2(bk.gamma + bk.beta)}`, 'no baja');
  chk(/no interpretable/i.test(k.e.zona), 'ketamina: el monitor advierte que el índice no es interpretable', k.e.zona, 'advertencia'); }
{ const mz = at([it('midazolam', 5, 'unica')], P(), 0.3, 2), b0 = bandas(aw.e), bm = bandas(mz.e);
  chk(bm.beta > b0.beta, 'midazolam: aumenta la actividad beta', `${f2(b0.beta)} → ${f2(bm.beta)}`, 'sube'); }
{ const dx = at([it('dexmedetomidina', 0.7, 'continua')], P(), 3, 4), b0 = bandas(aw.e), bd = bandas(dx.e);
  chk(bd.delta + bd.theta > b0.delta + b0.theta && dx.e.sr === 0, 'dexmedetomidina: ondas lentas sin supresión (patrón de sueño)', `lentas ${f2(b0.delta + b0.theta)} → ${f2(bd.delta + bd.theta)}, supresión ${dx.e.sr}`, 'sube, supresión 0');
  chk(dx.v.rass > -4 && dx.v.rass < -0.5, 'dexmedetomidina 0,7 µg/kg/h: sedación despertable', f2(dx.v.rass), 'RASS entre −4 y −0,5'); }
{ const mo = at([it('morfina', 10, 'unica')], P(), 0.5, 2);
  chk(mo.e.idx > 80, 'morfina 10 mg: el índice apenas cambia', f2(mo.e.idx), '> 80'); }
{ const a = P({ yrs: 30 }), b = P({ yrs: 80 }); const ra = at([it('propofol', 6, 'continua')], a, 3, 4), rb = at([it('propofol', 6, 'continua')], b, 3, 4);
  chk(rb.e.ampE < ra.e.ampE, 'adulto mayor: menor amplitud del EEG bajo propofol', `${f2(ra.e.ampE)} → ${f2(rb.e.ampE)}`, 'baja');
  chk(bandas(rb.e).alfa < bandas(ra.e).alfa, 'adulto mayor: menos alfa frontal bajo propofol', `${f2(bandas(ra.e).alfa)} → ${f2(bandas(rb.e).alfa)}`, 'baja'); }
require('fs').writeFileSync(path.join(__dirname, 'cerebro.json'), JSON.stringify({ n, fallas: bad, filas }, null, 1));
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
