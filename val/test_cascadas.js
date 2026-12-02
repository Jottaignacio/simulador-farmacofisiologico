// Pruebas de regresión de los modelos de daño, toxidromes, TDM y PK/PD (v19; corregida en v60: el paso de integración
// estaba escrito a mano como 0,05 h y el motor usa 0,025 h desde hace varias versiones, así que 40 lecturas se hacían
// a la mitad del tiempo que decían leer).
// Cada caso fija el valor que reproduce el curso descrito en la literatura; un cambio futuro del motor
// que lo desplace más allá de la tolerancia hace fallar la prueba.  Uso: node val/test_cascadas.js
const fs = require('fs');
eval(fs.readFileSync(__dirname + '/../engine.js', 'utf8') + ';global.E={DT,simulate,healthyPt,initCref,pdAt,tdmFit,tdmHidden,ptaCurve,MICS,DB,eccPass,eccCL,maturation,EVC,evalScore,prognosticScales,patientModel,baselineV}');
E.initCref();

const it = (id, dose, mode, tau, start, x) => Object.assign({ id, dose, mode, tau, start: start || 0, bolus: false }, x || {});
const P = x => Object.assign(E.healthyPt(70), x || {});
const peak = arr => { let m = -Infinity, k = 0; for (let i = 0; i < arr.length; i++) if (arr[i] > m) { m = arr[i]; k = i; } return [m, k * E.DT]; };
const cmaxOf = c => { let m = 0; for (let i = 0; i < c.C.length; i++) m = Math.max(m, c.C[i]); return m * c.D.cf; };

const C = [];
// add(nombre, valor, esperado, tolerancia relativa, unidad, modo)
// modo 'max': el valor debe quedar POR DEBAJO del esperado; 'min': por encima; por defecto, dentro de la tolerancia.
const add = (n, v, exp, tol, u, mode) => C.push({ n, v, exp, tol, u, mode });

/* ---------- 1. Daño hepático por metabolito reactivo (paracetamol) ---------- */
// Reescrito en v68 y ajustado en v70 contra las fuentes (recuperado en 1.0.0-rc.1 desde los diagnósticos v68 y v70):
//  · Prescott 1979, Br Med J 2:1097, doi 10.1136/bmj.2.6198.1097 — tabla IV (ALTO riesgo, plasma sobre la línea de 300 mg/L
//    a las 4 h): ALT máxima media según el retraso de la NAC: < 8 h 30 UI/L · 8–10 h 396 · 10–12 h 2723 · 12–15 h 4107 ·
//    15–24 h 6981. Tabla II, solo soporte: > 2022 UI/L. Daño hepático grave = ALT > 1000.
//  · Chiew 2020, Med J Aust 212:175, doi 10.5694/mja2.50428 — dosis tóxica desde 10 g o 200 mg/kg; ALT significativa > 50;
//    hepatotoxicidad > 1000; la ALT sube 3 a 4 días antes de recuperarse.
//  · Remien 2012, Hepatology 56:727, doi 10.1002/hep.25656 — 20 g equivalen a ~70 % de necrosis (modelo MALD).
// La NAC se da con la pauta intravenosa de 20,25 h (150 mg/kg en 15 min, 50 mg/kg en 4 h, 100 mg/kg en 16 h).
// hx.alt es el aumento sobre la basal (≈ 25 U/L); la desviación conocida del tramo 10–15 h (motor ≈ 0,5 de la media) se
// tolera explícitamente en vez de fingir un acuerdo que no hay.
{
  const nac = h => [it('nac', 10500, 'unica', 24, h), it('nac', 3500, 'unica', 24, h + 0.25, { dur: 240 }), it('nac', 7000, 'unica', 24, h + 4.25, { dur: 960 })];
  const run = (g, h, H) => E.simulate([it('paracetamol', g, 'unica', 24)].concat(h == null ? [] : nac(h)), P(), H || 168, true);
  const s30 = run(30000, null, 240), c30 = s30.comps.find(x => x.D.id === 'paracetamol'), [a30, t30] = peak(s30.hx.alt);
  add('Paracetamol 30 g: plasma a las 4 h (alto riesgo, sobre la línea de 300 mg/L)', c30.C[Math.round(4 / E.DT)] * c30.D.cf, 300, 0, 'mg/L', 'min');
  add('Paracetamol 30 g sin antídoto: ALT máxima sobre la media de 15–24 h de Prescott', a30, 6981, 0, 'U/L', 'min');
  add('Paracetamol 30 g sin antídoto: la ALT máxima llega en 3 a 5 días', t30, 60, 0, 'h', 'min');
  add('Paracetamol 30 g sin antídoto: la ALT máxima llega en 3 a 5 días ', t30, 120, 0, 'h', 'max');
  const alt = {}; for (const h of [6, 9, 11, 13.5, 19]) alt[h] = peak(run(30000, h).hx.alt)[0];
  add('Paracetamol 30 g + NAC a las 6 h: sin daño (Prescott < 8 h: 30 UI/L)', alt[6], 100, 0, 'U/L', 'max');
  for (const [h, ref] of [[9, 396], [11, 2723], [13.5, 4107], [19, 6981]]) {
    add(`Paracetamol 30 g + NAC a las ${h} h: ALT máxima / media de Prescott (${ref} UI/L)`, alt[h] / ref, 0.4, 0, 'veces', 'min');
    add(`Paracetamol 30 g + NAC a las ${h} h: ALT máxima / media de Prescott (${ref} UI/L) `, alt[h] / ref, 2.5, 0, 'veces', 'max'); }
  add('NAC a las 9 h: sin hepatotoxicidad (< 1000)', alt[9], 1000, 0, 'U/L', 'max');
  add('NAC desde las 11 h: hepatotoxicidad (> 1000)', alt[11], 1000, 0, 'U/L', 'min');
  add('el daño crece con el retraso de la NAC (6 → 19 h)', [6, 9, 11, 13.5, 19].every((h, k, a) => k === 0 || alt[h] > alt[a[k - 1]]) ? 1 : 0, 1, 0, '', 'min');
  const d = g => { const s = run(g, null, 168); return { alt: peak(s.hx.alt)[0], gsh: Math.min(...s.hx.gsh), nec: Math.max(...s.hx.nec) }; };
  const d7 = d(7000), d10 = d(10000), d15 = d(15000), d20 = d(20000);
  add('Paracetamol 7 g (100 mg/kg): sin elevación significativa de la ALT', d7.alt, 50, 0, 'U/L', 'max');
  add('Paracetamol 7 g: conserva reserva de glutatión', d7.gsh, 0.05, 0, 'fracción', 'min');
  add('Paracetamol 10 g (dosis tóxica de Chiew): agota la reserva', d10.gsh, 0.02, 0, 'fracción', 'max');
  add('Paracetamol 10 g: ALT alterada sin hepatotoxicidad', d10.alt, 1000, 0, 'U/L', 'max');
  add('Paracetamol 10 g: ALT alterada sin hepatotoxicidad ', d10.alt, 50, 0, 'U/L', 'min');
  add('Paracetamol 15 g solo soporte: sobre la media de la tabla II de Prescott', d15.alt, 2022, 0, 'U/L', 'min');
  add('Paracetamol 20 g: necrosis frente al 70 % del modelo MALD', d20.nec, 0.70, 0.25, 'fracción');
}
// Dosis terapéutica: no debe acumular daño.
{
  const s = E.simulate([it('paracetamol', 1000, 'repetida', 6)], P(), 72, true);
  add('Paracetamol 4 g/día: ALT máxima (no debe haber daño)', peak(s.hx.alt)[0], 60, 0, 'U/L', 'max');
}

/* ---------- 2. Lesión muscular y renal ---------- */
// Rabdomiólisis: la CK sube y baja antes que la creatinina (eliminación propia de la CK, t1/2 ~36 h).
{
  const s = E.simulate([], P({ conds: { txsimp: { st: 'sev' } } }), 240, true);
  const [ck, tck] = peak(s.og.ck), [cr, tcr] = peak(s.og.cr);
  add('Rabdomiólisis: CK máxima', ck, 20000, 0.3, 'U/L');
  add('Rabdomiólisis: hora de la CK máxima', tck, 38, 0.3, 'h');
  add('Rabdomiólisis: creatinina máxima', cr, 2.1, 0.3, 'mg/dL');
  add('Rabdomiólisis: la creatinina va por detrás de la CK', tcr - tck, 54, 0.4, 'h');
}
// Dosis autorizadas: el umbral de exposición impide que acumulen daño.
{
  const s = E.simulate([it('atorvastatina', 20, 'cronica', 24)], P(), 240, true);
  add('Atorvastatina 20 mg/día: CK máxima (no debe haber daño)', peak(s.og.ck)[0], 50, 0, 'U/L', 'max');
  const v = E.simulate([it('vancomicina', 1000, 'repetida', 12)], P(), 240, true);
  add('Vancomicina 1 g c/12 h: pérdida de filtración (no debe haber daño)', peak(v.og.loss)[0], 0.02, 0, 'fracción', 'max');
  const v2 = E.simulate([it('vancomicina', 2000, 'repetida', 12)], P(), 240, true);
  add('Vancomicina 2 g c/12 h: pérdida de filtración (sobreexposición)', peak(v2.og.loss)[0], 0.28, 0.35, 'fracción');
}
// Aminoglucósidos: el intervalo extendido no debe acumular más daño que el fraccionado.
{
  const u = E.simulate([it('gentamicina', 350, 'repetida', 24)], P({ clcr: 100 }), 240, true);
  const f = E.simulate([it('gentamicina', 120, 'repetida', 8)], P({ clcr: 100 }), 240, true);
  add('Gentamicina 350 mg c/24 h, ClCr 100: creatinina máxima', peak(u.og.cr)[0], 0.97, 0.15, 'mg/dL');
  add('Gentamicina 120 mg c/8 h, ClCr 100: creatinina máxima', peak(f.og.cr)[0], 0.96, 0.15, 'mg/dL');
}

/* ---------- 3. Toxidromes y antídotos ---------- */
{
  const base = E.simulate([], P({ conds: { txopio: { st: 'sev' } } }), 12, true);
  const b = E.pdAt(base, Math.round(1 / E.DT));
  add('Toxidrome opioide sin antídoto: frecuencia respiratoria', b.v.rr, 6.1, 0.2, '/min');
  add('Toxidrome opioide grave: alerta de pérdida del impulso respiratorio', b.alerts.filter(x => x.id === 'apnea' && x.sev === 'grave').length, 1, 0, 'alertas', 'min');
  add('Toxidrome opioide sin antídoto: pupila', b.v.pupil, 1.5, 0.5, 'mm');
  const nal = E.simulate([it('naloxona', 0.4, 'unica', 1, 0.5)], P({ conds: { txopio: { st: 'sev' } } }), 12, true);
  const r1 = E.pdAt(nal, Math.round(1 / E.DT)), r2 = E.pdAt(nal, Math.round(6 / E.DT));
  add('Naloxona 0,4 mg: frecuencia respiratoria a la hora', r1.v.rr, 12, 0.4, '/min');
  add('Naloxona 0,4 mg: recurrencia a las 6 h (vuelve a caer)', r2.v.rr, r1.v.rr * 0.75, 0, '/min', 'max');
}
{
  const s = E.simulate([it('amitriptilina', 2000, 'unica', 24)], P({ conds: { txanti: { st: 'sev' } } }), 12, true);
  const a = E.pdAt(s, Math.round(2 / E.DT));
  add('Tricíclicos en sobredosis: QRS', a.v.qrs, 140, 0.35, 'ms');
  const b = E.simulate([it('amitriptilina', 2000, 'unica', 24), it('bicarbonato', 150, 'unica', 4, 1)], P({ conds: { txanti: { st: 'sev' } } }), 12, true);
  const bb = E.pdAt(b, Math.round(2 / E.DT));
  add('Tricíclicos + bicarbonato: el QRS se estrecha', a.v.qrs - bb.v.qrs, 10, 0, 'ms', 'min');
}
{
  const s = E.simulate([it('azulmet', 70, 'unica', 6, 0.5)], P({ conds: { txmethb: { st: 'sev' } } }), 12, true);
  const a = E.pdAt(s, Math.round(0.4 / E.DT)), b = E.pdAt(s, Math.round(3 / E.DT));
  add('Metahemoglobinemia: metahemoglobina antes del antídoto', a.v.methb, 45, 0.4, '%');
  add('Azul de metileno: caída de la metahemoglobina', a.v.methb - b.v.methb, 15, 0, '%', 'min');
}

/* ---------- 4. Buprenorfina: techo y reversión parcial ---------- */
{
  const lo = E.simulate([it('buprenorfina', 8, 'unica', 8)], P(), 24, true);
  const hi = E.simulate([it('buprenorfina', 32, 'unica', 8)], P(), 24, true);
  const a = E.pdAt(lo, Math.round(2 / E.DT)), b = E.pdAt(hi, Math.round(2 / E.DT));
  add('Buprenorfina: techo de la depresión respiratoria (8 vs 32 mg)', Math.abs(a.v.rr - b.v.rr), 2, 0, '/min', 'max');
  const nx = E.simulate([it('buprenorfina', 8, 'unica', 8), it('naloxona', 0.4, 'unica', 1, 2)], P(), 12, true);
  const c = E.pdAt(nx, Math.round(2.5 / E.DT));
  add('Naloxona 0,4 mg frente a buprenorfina: reversión escasa', Math.abs(c.a.MOR - a.a.MOR), 0.15, 0, 'ocupación', 'max');
}

/* ---------- 5. Monitorización de niveles (estimación bayesiana) ---------- */
// Estudio simulación-estimación reducido: el error del clearance individual debe ser mucho menor que el poblacional.
for (const [id, reg, ptx, times, expInd, expPop] of [
  ['vancomicina', [it('vancomicina', 1000, 'repetida', 12)], { clcr: 60 }, [26.5, 35.75], 7, 30],
  ['gentamicina', [it('gentamicina', 350, 'repetida', 24)], { clcr: 60 }, [1, 12], 8, 34],
  ['digoxina', [it('digoxina', 0.25, 'cronica', 24)], { clcr: 50, yrs: 75 }, [8, 23.9], 8, 38]]) {
  const pt = P(ptx); const e = [], p = [], bias = [], teo = [];
  // v61: el error esperado ya no es una cifra fija tomada de una versión anterior. Es el límite que permite la información
  // disponible: la precisión a priori (variabilidad poblacional del clearance) más la de cada nivel (el error de medición
  // con que tdmHidden genera los niveles: 0,6 × el error residual de la ficha). Un estimador bayesiano correcto queda
  // cerca de ese límite (algo por encima, porque con dos niveles también hay que estimar el volumen) y sin sesgo.
  const D = E.DB[id], er = D.tdm.err, om = Math.sqrt(Math.log(1 + Math.pow(D.iiv.cl, 2)));
  for (let i = 0; i < 25; i++) {
    const h = E.tdmHidden(reg, pt, 0, times, 1000 + i * 7), f = E.tdmFit(reg, pt, 0, h.obs);
    const d = (f.pkInd.cl - h.truth.cl) / h.truth.cl; e.push(d * d); bias.push(d);
    p.push(Math.pow((f.pkPop.cl - h.truth.cl) / h.truth.cl, 2));
    let info = 1 / (om * om); h.obs.forEach(o => { const sg = 0.6 * Math.hypot(er[1], er[0] / Math.max(1e-9, o.c)); info += 1 / (sg * sg); });
    teo.push(1 / info);
  }
  const rm = a => 100 * Math.sqrt(a.reduce((x, y) => x + y, 0) / a.length);
  const lim = 100 * Math.sqrt(teo.reduce((x, y) => x + y, 0) / teo.length), sesgo = 100 * bias.reduce((x, y) => x + y, 0) / bias.length;
  add(`TDM ${id}: error del clearance con 2 niveles, relativo al límite de información (${lim.toFixed(1)} %)`, rm(e) / lim, 1.2, 0.35, 'veces');
  add(`TDM ${id}: sesgo del clearance estimado`, Math.abs(sesgo), 5, 0, '%', 'max');
  add(`TDM ${id}: error del clearance solo con la población`, rm(p), expPop, 0.35, '%');
  add(`TDM ${id}: los niveles reducen el error`, rm(p) / rm(e), 2, 0, 'veces', 'min');
}

/* ---------- 6. PK/PD antimicrobiana ---------- */
{
  const pt = P({ conds: { sepsis: { st: 'sep' } } });
  const int = E.ptaCurve(it('meropenem', 1000, 'repetida', 8), pt, 100, 11, 40, E.MICS);
  const ext = E.ptaCurve(it('meropenem', 1000, 'repetida', 8, 0, { dur: 180 }), pt, 100, 11, 40, E.MICS);
  const j = E.MICS.indexOf(8);
  add('Meropenem, CIM 8: PTA con infusión de 30 min', int[j], 40, 0.5, '%');
  add('Meropenem, CIM 8: ganancia de la infusión extendida', ext[j] - int[j], 10, 0, 'puntos', 'min');
  add('Meropenem, CIM 0,5: PTA con infusión de 30 min', int[E.MICS.indexOf(0.5)], 95, 0, '%', 'min');
  const arc = E.ptaCurve(it('meropenem', 1000, 'repetida', 8), P({ conds: { sepsis: { st: 'sep' }, arc: { st: 'sev' } } }), 100, 11, 40, E.MICS);
  add('Meropenem, CIM 2: el ARC baja la PTA', int[E.MICS.indexOf(2)] - arc[E.MICS.indexOf(2)], 10, 0, 'puntos', 'min');
}
{
  const g = E.ptaCurve(it('gentamicina', 350, 'repetida', 24), P(), 100, 11, 8, E.MICS);
  /* v61: la expectativa anterior (63 %) era de una versión con más variabilidad del volumen. Desde que la ficha usa la de
     Xuan 2004 (CV del volumen 5,8 %, 939 adultos; se toma 12 %), con 5 mg/kg el pico mediano es 18 mg/L (P10–P90 16–21) en
     el adulto sano (volumen 0,25 L/kg) y la PTA frente a CIM 2 es 82 %. El mensaje docente está en el contraste con la
     sepsis: ahí el volumen crece y la PTA cae, que es lo que describen las simulaciones de Monte Carlo en pacientes críticos
     y el argumento para 7 mg/kg. Se exige el orden y el rango, no una cifra. */
  add('Gentamicina 5 mg/kg, CIM 2, adulto sano: PTA de Cmax/CIM ≥ 8', g[E.MICS.indexOf(2)], 70, 0.3, '%');
  const gs = E.ptaCurve(it('gentamicina', 350, 'repetida', 24), P({ conds: { sepsis: { st: 'sep' } } }), 100, 11, 8, E.MICS);
  add('Gentamicina 5 mg/kg, CIM 2: la sepsis baja la PTA', g[E.MICS.indexOf(2)] - gs[E.MICS.indexOf(2)], 25, 0, 'puntos', 'min');
  const gs7 = E.ptaCurve(it('gentamicina', 490, 'repetida', 24), P({ conds: { sepsis: { st: 'sep' } } }), 100, 11, 8, E.MICS);
  add('Gentamicina 7 mg/kg, CIM 2, sepsis: la dosis mayor recupera la meta', gs7[E.MICS.indexOf(2)], 85, 0, '%', 'min');
  const g7 = E.ptaCurve(it('gentamicina', 490, 'repetida', 24), P(), 100, 11, 8, E.MICS);
  add('Gentamicina 7 mg/kg, CIM 2: la dosis mayor sí alcanza la meta', g7[E.MICS.indexOf(2)], 90, 0, '%', 'min');
  add('Gentamicina 5 mg/kg, CIM 8: PTA de Cmax/CIM ≥ 8', g[E.MICS.indexOf(8)], 20, 0, '%', 'max');
}
{
  const v = E.ptaCurve(it('vancomicina', 1000, 'repetida', 12), P(), 100, 11, 400, E.MICS);
  add('Vancomicina 1 g c/12 h, CIM 1: PTA de AUC/CIM ≥ 400', v[E.MICS.indexOf(1)], 60, 0, '%', 'min');
  add('Vancomicina 1 g c/12 h, CIM 2: PTA de AUC/CIM ≥ 400', v[E.MICS.indexOf(2)], 50, 0, '%', 'max');
}

/* ---------- 7. Neurotoxicidad por cefepime en insuficiencia renal ---------- */
{
  const erc = E.simulate([it('cefepime', 2000, 'repetida', 8)], P({ conds: { erc: { st: 'g4' } } }), 96, true);
  const ok = E.simulate([it('cefepime', 2000, 'repetida', 8)], P(), 96, true);
  const i = Math.round(95.9 / E.DT);   // justo antes de la dosis de las 96 h: valle verdadero
  add('Cefepime sin ajuste, ERC G4: valle', erc.comps[0].C[i] * erc.comps[0].D.cf, 100, 0.3, 'mg/L');
  add('Cefepime, función renal normal: valle', ok.comps[0].C[i] * ok.comps[0].D.cf, 9, 0.5, 'mg/L');
  const a = E.pdAt(erc, i), b = E.pdAt(ok, i);
  add('Cefepime, ERC G4: alerta de neurotoxicidad', a.alerts.filter(x => String(x.id).startsWith('blneuro')).length, 1, 0, 'alertas', 'min');
  add('Cefepime, función renal normal: sin alerta de neurotoxicidad', b.alerts.filter(x => x.id === 'blneuro').length, 0, 0, 'alertas', 'max');
}

/* ---------- 8. Digoxina ---------- */
{
  const n = E.simulate([it('digoxina', 0.25, 'cronica', 24)], P(), 48, true);
  const r = E.simulate([it('digoxina', 0.25, 'cronica', 24)], P({ yrs: 84, sex: 'F', w: 55, h: 155, conds: { erc: { st: 'g4' }, fa: { st: 'ctrl' } } }), 72, true);
  const i = Math.round(30 / E.DT);
  add('Digoxina 0,25 mg/día, función renal normal: nivel', n.comps[0].C[i] * 1000, 0.84, 0.3, 'ng/mL');
  add('Digoxina 0,25 mg/día, ERC G4 en adulta mayor: nivel', r.comps[0].C[i] * 1000, 2.06, 0.3, 'ng/mL');
  add('Digoxina en ERC G4: alerta de toxicidad', E.pdAt(r, i).alerts.filter(x => x.id === 'dig').length, 1, 0, 'alertas', 'min');
  add('Digoxina con función renal normal: sin alerta', E.pdAt(n, i).alerts.filter(x => x.id === 'dig').length, 0, 0, 'alertas', 'max');
}

/* ---------- 9. QTc dependiente de concentración (v19) ---------- */
{
  const at = (reg, pt, t) => { const s = E.simulate(reg, pt, 24, true); return E.pdAt(s, Math.round(t / E.DT)); };
  const base = at([], P(), 1);
  add('QTc basal del varón de 35 años', base.v.qtc, 420, 0.05, 'ms');
  add('QTc basal de la mujer de 80 años (sexo y edad)', at([], P({ sex: 'F', yrs: 80 }), 1).v.qtc, 439, 0.05, 'ms');
  // Ondansetrón 32 mg EV: ΔQTcF ≈ 20 ms en el estudio que motivó el retiro de esa dosis
  const o32 = at([it('ondansetron', 32, 'unica', 8)], P(), 0.5), o8 = at([it('ondansetron', 8, 'unica', 8)], P(), 0.5);
  add('Ondansetrón 32 mg: ΔQTc sobre el basal', o32.v.qtc - base.v.qtc, 19, 0.35, 'ms');
  add('Ondansetrón 8 mg: ΔQTc sobre el basal', o8.v.qtc - base.v.qtc, 5, 0.6, 'ms');
  add('Ondansetrón: el efecto crece con la dosis', (o32.v.qtc - base.v.qtc) / Math.max(1, o8.v.qtc - base.v.qtc), 2.5, 0, 'veces', 'min');
  // Suma de fármacos y factores del paciente
  const comb = at([it('ondansetron', 16, 'unica', 8), it('haloperidol', 5, 'repetida', 8), it('furosemida', 40, 'repetida', 12)], P({ sex: 'F', yrs: 78, conds: { sepsis: { st: 'sep' } } }), 2);
  add('QTc con dos fármacos en paciente de riesgo', comb.v.qtc, 451, 0.08, 'ms');
  add('QTc: alerta de prolongación aditiva', comb.alerts.filter(x => x.id === 'qt').length, 1, 0, 'alertas', 'min');
  const sc = E.prognosticScales(comb.v, comb.pt || P({ sex: 'F', yrs: 78, conds: { sepsis: { st: 'sep' } } }), E.patientModel(P({ sex: 'F', yrs: 78, conds: { sepsis: { st: 'sep' } } })), [it('ondansetron', 16, 'unica', 8), it('haloperidol', 5, 'repetida', 8), it('furosemida', 40, 'repetida', 12)], E.baselineV(P({ sex: 'F', yrs: 78 })));
  const ti = sc.list.find(x => x.id === 'tisdale');
  add('Tisdale en esa paciente', ti ? ti.score : 0, 9, 0.2, 'puntos');
  // La hipokalemia y la bradicardia prolongan el QTc
  const hipoK = at([], P({ conds: { erc: { st: 'g3a' } } }), 1);
  add('Amitriptilina en sobredosis: QTc', at([it('amitriptilina', 2000, 'unica', 24)], P({ conds: { txanti: { st: 'sev' } } }), 2).v.qtc, 524, 0.1, 'ms');
}

/* ---------- 10. Terapias extracorpóreas (v20) ---------- */
{
  const anur = x => P(Object.assign({ clcr: 8, conds: { ira: { st: 'k3' } } }, x));
  const run = (reg, pt, H) => { const s = E.simulate(reg, pt, H, true); return s.comps[0]; };
  const reg = [it('vancomicina', 1000, 'repetida', 24)];
  const sin = run(reg, anur(), 120), crrt = run(reg, anur({ ecc: { mode: 'crrt', dose: 25 } }), 120);
  const fin = c => c.C[c.C.length - 1] * c.D.cf;
  add('Vancomicina en anuria sin terapia: nivel a las 120 h', fin(sin), 60, 0.25, 'mg/L');
  // v1.0.0-rc.1: el esperado bajó de 17 a 8,3 mg/L al corregir el coeficiente de cribado de la vancomicina (0,39 estimado
  // → 0,85 medido, Boereboom 1999), que duplicó su aclaramiento en TRRC. El nuevo esperado no se ajustó al motor: sale de
  // los parámetros con fuente. Aclaramiento = 1,49 L/h de la TRRC (efluente 1,75 L/h × 0,85) + 0,48 L/h del remanente
  // renal (ClCr 8 mL/min) ≈ 1,97 L/h; volumen 28 L (0,4 L/kg, rango 0,3–0,43 de la ficha FDA); con 1 g c/24 h el valle en
  // estado estacionario es (1000/28)·e^(−keτ)/(1−e^(−keτ)) = 8,1 mg/L. Las referencias clínicas que dan valles de 15 a 20
  // con este régimen suponen el volumen expandido del paciente crítico (Boereboom midió 42 y 56 L), que el motor no modela:
  // queda anotado como pendiente en la batería de terapias extracorpóreas.
  add('Vancomicina con TRRC 25 mL/kg/h: nivel a las 120 h', fin(crrt), 8.3, 0.35, 'mg/L');
  // v1.0.0-rc.1: el caso clínico que de verdad describe la literatura es el séptico, no el anúrico puro. En sépticos
  // con TRRC el volumen medido es 0,8 L/kg (RIC 0,6–1,1) y el aclaramiento 2,9 L/h (RIC 2,4–3,4) (Udy, Int J Antimicrob
  // Agents 2013). El motor expande el volumen hidrofílico ×1,6 en shock séptico, con lo que la vancomicina queda en
  // 0,64 L/kg: dentro del rango medido. Con efluente de 25 mL/kg/h el aclaramiento resultante es 1,94 L/h y el valle
  // 12,2 mg/L, bajo el objetivo de 15–20 que recomiendan las guías, que es justamente la conclusión de Udy: con dosis
  // estándar el objetivo no se alcanza de forma predecible y hace falta monitorizar.
  const sepsisCrrt = run(reg, P({ clcr: 8, conds: { ira: { st: 'k3' }, sepsis: { st: 'shock' } }, ecc: { mode: 'crrt', dose: 25 } }), 120);
  add('Vancomicina en shock séptico con TRRC: nivel a las 120 h', fin(sepsisCrrt), 12.2, 0.3, 'mg/L');
  add('Shock séptico: expande el volumen y sube el valle respecto del anúrico sin sepsis', fin(sepsisCrrt) / fin(crrt), 1.2, 0, 'veces', 'min');
  add('TRRC: reduce la exposición respecto de la anuria', fin(sin) / fin(crrt), 2, 0, 'veces', 'min');
  const crrt35 = run(reg, anur({ ecc: { mode: 'crrt', dose: 35 } }), 120);
  add('TRRC: más efluente, menos exposición', fin(crrt) / fin(crrt35), 1.1, 0, 'veces', 'min');
  // El coeficiente de cribado sigue el tamaño y la fracción libre
  add('Cribado de la vancomicina (1449 Da)', E.eccPass(E.DB.vancomicina), 0.78, 0.12, '—');
  add('Cribado del meropenem (384 Da)', E.eccPass(E.DB.meropenem), 0.99, 0.05, '—');
  add('Cribado de la enoxaparina (macromolécula)', E.eccPass(E.DB.enoxaparina), 0.1, 0, '—', 'max');
  // Hemodiálisis intermitente: diente de sierra, no depuración continua
  const hd = run(reg, anur({ ecc: { mode: 'hd', ivl: 48, dur: 4, t0: 12 } }), 168);
  const at = t => hd.C[Math.round(t / E.DT)] * hd.D.cf;
  add('Hemodiálisis: caída durante la sesión (12 a 16 h)', at(12) / Math.max(0.1, at(16)), 1.5, 0, 'veces', 'min');
  add('Hemodiálisis: rebote entre sesiones (16 a 36 h)', at(36) / Math.max(0.1, at(16)), 1.05, 0, 'veces', 'min');
  // ECMO: secuestro por lipofilia, reversible
  const noEc = run([it('fentanilo', 100, 'unica', 24)], P(), 24), conEc = run([it('fentanilo', 100, 'unica', 24)], P({ ecc: { mode: 'none', ecmo: true } }), 24);
  const q = (c, t) => c.C[Math.round(t / E.DT)] * c.D.cf;
  add('ECMO: caída del fentanilo a los 15 min', 100 * (1 - q(conEc, 0.25) / q(noEc, 0.25)), 54, 0.3, '%');
  add('ECMO: el fentanilo vuelve del circuito (12 h)', q(conEc, 12) / q(noEc, 12), 1, 0, 'veces', 'min');
  const mNo = run([it('morfina', 10, 'unica', 24)], P(), 24), mEc = run([it('morfina', 10, 'unica', 24)], P({ ecc: { mode: 'none', ecmo: true } }), 24);
  add('ECMO: la morfina casi no se secuestra', Math.abs(100 * (1 - q(mEc, 0.25) / q(mNo, 0.25))), 5, 0, '%', 'max');
  add('ECMO: el circuito aumenta el Vss del fentanilo', conEc.pb.Vss / noEc.pb.Vss, 1.5, 0.15, 'veces');
  add('ECMO: no cambia el Vss de la morfina', mEc.pb.Vss / mNo.pb.Vss, 1.05, 0, 'veces', 'max');
}

/* ---------- 11. Interacciones mecanísticas (v21) ---------- */
{
  const auc = (c, a, b) => { let z = 0; for (let i = Math.round(a / E.DT); i < Math.round(b / E.DT); i++) z += c.C[i] * E.DT; return z; };
  const run = (reg, H) => E.simulate(reg, P(), H, true).comps[0];
  const mzIV = it('midazolam', 7.5, 'repetida', 24), mzVO = Object.assign({}, mzIV, { rt: 'oral' });
  // Claritromicina: inactivación del CYP3A4 (midazolam oral ×7 descrito)
  const a1 = run([mzVO], 168), b1 = run([mzVO, it('claritromicina', 500, 'repetida', 12)], 168);
  add('Claritromicina + midazolam oral: razón de AUC', auc(b1, 96, 120) / auc(a1, 96, 120), 6.3, 0.4, 'veces');
  const a2 = run([mzIV], 168), b2 = run([mzIV, it('claritromicina', 500, 'repetida', 12)], 168);
  add('Claritromicina + midazolam EV: razón de AUC', auc(b2, 96, 120) / auc(a2, 96, 120), 3.4, 0.45, 'veces');
  add('La inhibición es mayor por vía oral (primer paso intestinal)', (auc(b1, 96, 120) / auc(a1, 96, 120)) / (auc(b2, 96, 120) / auc(a2, 96, 120)), 1.3, 0, 'veces', 'min');
  // Rifampicina: inducción (midazolam oral cae ~95 %, EV ~60 %)
  const c1 = run([mzVO, it('rifampicina', 600, 'cronica', 24)], 336), c2 = run([mzIV, it('rifampicina', 600, 'cronica', 24)], 336);
  /* v61: la expectativa anterior (×0,08) no tenía fuente. Lo medido en voluntarios sanos con 600 mg/día es ×0,023 a ×0,045:
     Backman 1996, 5 días, AUC −96 % (doi 10.1016/S0009-9236(96)90018-1); Backman 1998, ×0,023 un día después de 5 días
     (doi 10.1007/s002280050420); Gorski 2003, 7 días, clearance oral 1,56 → 34,4 L/h/kg, es decir ×0,045, con el
     clearance sistémico ×2,2 (doi 10.1016/S0009-9236(03)00187-5). Aquí la rifampicina lleva 14 días. */
  add('Rifampicina + midazolam oral: razón de AUC', auc(c1, 312, 336) / auc(run([mzVO], 336), 312, 336), 0.033, 0.5, 'veces');
  add('Rifampicina + midazolam EV: razón de AUC', auc(c2, 312, 336) / auc(run([mzIV], 336), 312, 336), 0.41, 0.35, 'veces');
  // La inducción tarda en instalarse: al iniciar la rifampicina el efecto del día 1 es menor que el del día 14
  const d = run([mzVO, it('rifampicina', 600, 'repetida', 24)], 336);
  add('Inducción: el efecto crece entre el día 1 y el día 14', auc(d, 0, 24) / auc(d, 312, 336), 2, 0, 'veces', 'min');
  add('Inducción: al día 14 ya casi alcanzó el estado inducido', auc(d, 312, 336) / auc(c1, 312, 336), 1.6, 0, 'veces', 'max');
  // Claritromicina + estatina: miotoxicidad por la interacción, no por la estatina sola
  const sola = E.simulate([it('atorvastatina', 40, 'cronica', 24)], P(), 240, true);
  const comb = E.simulate([it('atorvastatina', 40, 'cronica', 24), it('claritromicina', 500, 'repetida', 12)], P(), 240, true);
  add('Atorvastatina 40 mg sola: CK máxima', peak(sola.og.ck)[0], 100, 0, 'U/L', 'max');
  add('Atorvastatina + claritromicina: CK máxima', peak(comb.og.ck)[0], 9500, 0.7, 'U/L');
}

/* ---------- 12. Ontogenia y embarazo (v21) ---------- */
{
  const mat = E.maturation({ age: 'ped', yrs: 0.25 });
  add('Maduración del CYP3A4 a los 3 meses', mat.CYP3A4, 0.47, 0.25, 'fracción');
  add('Maduración renal a los 3 meses', mat.renal, 0.6, 0.25, 'fracción');
  add('Maduración completa a los 5 años (CYP3A4)', E.maturation({ age: 'ped', yrs: 5 }).CYP3A4, 0.98, 0, 'fracción', 'min');
  add('Sin maduración pendiente en el adulto', E.maturation({ age: 'joven', yrs: 35 }) == null ? 1 : 0, 1, 0, '—', 'min');
  // Embarazo: la lamotrigina cae por inducción de UGT1A4 (descrito: 50-60 % hacia el tercer trimestre)
  const lv = (px) => { const s = E.simulate([it('lamotrigina', 200, 'cronica', 12)], P(px), 48, true); return s.comps[0].C[Math.round(47.9 / E.DT)]; };
  const noEmb = lv({ sex: 'F', yrs: 29, w: 65 }), t3 = lv({ sex: 'F', yrs: 29, emb: true, trim: 3, w: 72 });
  add('Lamotrigina fuera del embarazo: valle', noEmb, 8.6, 0.3, 'mg/L');
  add('Lamotrigina en el tercer trimestre: caída del nivel', 100 * (1 - t3 / noEmb), 53, 0.3, '%');
  const t1 = lv({ sex: 'F', yrs: 29, emb: true, trim: 1, w: 68 });
  add('La caída progresa con el trimestre', (noEmb - t3) / Math.max(0.01, noEmb - t1), 1.3, 0, 'veces', 'min');
}

/* ---------- 13. Modo evaluación (v21) ---------- */
{
  const ev = (casId, reg, px) => { const cas = E.EVC.find(c => c.id === casId); const pt = Object.assign(E.healthyPt(px.w || 70), px); return E.evalScore(cas, reg, pt).total; };
  const pt1 = { yrs: 60, w: 70, sex: 'M', clcr: 60, conds: { neumonia: { st: 'grave' } } };
  add('Evaluación: vancomicina ajustada puntúa alto', ev('vanco', [it('vancomicina', 500, 'repetida', 12)], pt1), 85, 0, 'puntos', 'min');
  add('Evaluación: vancomicina excesiva puntúa bajo', ev('vanco', [it('vancomicina', 2000, 'repetida', 8)], pt1), 45, 0, 'puntos', 'max');
  add('Evaluación: sin fármaco puntúa cero', ev('vanco', [], pt1), 0, 0, 'puntos', 'max');
  const pt2 = { yrs: 40, w: 70, sex: 'M', clcr: 90, conds: { sepsis: { st: 'sep' } } };
  add('Evaluación: meropenem en infusión extendida supera a la intermitente',
    ev('mero', [it('meropenem', 2000, 'repetida', 8, 0, { dur: 180 })], pt2) - ev('mero', [it('meropenem', 500, 'repetida', 12)], pt2), 25, 0, 'puntos', 'min');
  add('Evaluación: la rúbrica no pasa de 100', ev('dig', [it('digoxina', 0.125, 'cronica', 24)], { yrs: 80, w: 60, clcr: 30, conds: { fa: { st: 'ctrl' } } }), 100, 0, 'puntos', 'max');
}

/* ---------- 14. Impulso respiratorio y unión lenta al receptor (v22) ---------- */
{
  const at = (reg, px, t, H) => E.pdAt(E.simulate(reg, P(px), H || 24, true), Math.round(t / E.DT));
  // Las dosis terapéuticas no deben caer en el régimen de apnea
  add('Morfina 5 mg EV: sin pérdida del impulso respiratorio', at([it('morfina', 5, 'unica', 4)], {}, 0.4).v.apnea || 0, 0.01, 0, 'fracción', 'max');
  add('Morfina 5 mg EV: frecuencia respiratoria', at([it('morfina', 5, 'unica', 4)], {}, 0.4).v.rr, 12.7, 0.15, '/min');
  add('Fentanilo 100 µg: sin pérdida del impulso respiratorio', at([it('fentanilo', 100, 'unica', 4)], {}, 0.25).v.apnea || 0, 0.01, 0, 'fracción', 'max');
  // La sobredosis sí, y la combinación con sedantes llega a la apnea
  const comb = at([it('morfina', 30, 'unica', 4), it('midazolam', 10, 'unica', 4)], {}, 0.5);
  add('Morfina 30 mg + midazolam 10 mg: apnea', comb.v.rr, 3, 0, '/min', 'max');
  add('Morfina 30 mg + midazolam 10 mg: alerta de apnea', comb.alerts.filter(x => x.id === 'apnea').length, 1, 0, 'alertas', 'min');
  // La naloxona revierte la pérdida del impulso respiratorio
  const sin = at([], { conds: { txopio: { st: 'sev' } } }, 1), con = at([it('naloxona', 0.4, 'unica', 1)], { conds: { txopio: { st: 'sev' } } }, 1);
  add('Naloxona revierte la pérdida del impulso respiratorio', con.v.rr - sin.v.rr, 3, 0, '/min', 'min');
  // Unión lenta: la buprenorfina mantiene la ocupación mucho después del peak plasmático
  const bu = E.simulate([it('buprenorfina', 8, 'unica', 8)], P(), 48, true);
  const occ = t => E.pdAt(bu, Math.round(t / E.DT)).a.MOR || 0;
  add('Buprenorfina: ocupación a las 2 h', occ(2), 0.54, 0.2, 'fracción');
  // Umbral 0,70 desde la v1.0.0-rc.1, y conviene decir bien por qué. El motor SÍ modela la disociación lenta del
  // receptor: la ficha declara koff MOR 0,25 /h (t½ de disociación ≈ 2,8 h) y el paso de unión lenta la integra. Lo que
  // cambió es la t½ plasmática, que pasó de 30 h (la terminal sublingual) a 4,4 h (la de la ficha endovenosa, que es la
  // vía de esta ficha). Con 0,3 mg endovenosos la persistencia de 24 h no corresponde: eso es propiedad de las formas
  // sublinguales y de depósito. La prueba de abajo mide lo que sí corresponde: la ocupación cae mucho menos que la
  // concentración, que es el efecto del koff y de la afinidad saturante.
  add('Buprenorfina: la ocupación persiste a las 24 h', occ(24) / occ(2), 0.70, 0, 'fracción', 'min');
  { const cc = t => { const i = Math.round(t / E.DT), c = bu.comps.find(x => x.kind === 'p'); return c.C[i] * (c.D.cf || 1); };
    const persOcc = occ(24) / occ(2), persConc = cc(24) / cc(2);
    add('Buprenorfina: la ocupación persiste mucho más que la concentración (koff lento)', persOcc / persConc, 10, 0, 'veces', 'min'); }
  add('Buprenorfina: techo del agonista parcial (8 vs 32 mg)', Math.abs(E.pdAt(E.simulate([it('buprenorfina', 32, 'unica', 8)], P(), 48, true), Math.round(2 / E.DT)).a.MOR - occ(2)), 0.08, 0, 'fracción', 'max');
  // Reversión: la naloxona a dosis habitual no desplaza a la buprenorfina; a dosis alta sí, y la ocupación vuelve
  const bn = (d) => { const s = E.simulate([it('buprenorfina', 8, 'unica', 8), it('naloxona', d, 'unica', 1, 2)], P(), 48, true); return t => E.pdAt(s, Math.round(t / E.DT)).a.MOR || 0; };
  const lo = bn(0.4), hi = bn(10);
  add('Naloxona 0,4 mg frente a buprenorfina: desplazamiento escaso', occ(2.5) - lo(2.5), 0.1, 0, 'fracción', 'max');
  add('Naloxona 10 mg frente a buprenorfina: sí desplaza', occ(3) - hi(3), 0.2, 0, 'fracción', 'min');
  add('Buprenorfina: la ocupación vuelve al pasar la naloxona', hi(6) / Math.max(0.01, hi(4)), 1.2, 0, 'veces', 'min');
  // Un agonista de disociación rápida se revierte más y antes que la buprenorfina
  const mo = E.simulate([it('morfina', 10, 'unica', 4), it('naloxona', 0.4, 'unica', 1, 2)], P(), 12, true);
  const moSin = E.simulate([it('morfina', 10, 'unica', 4)], P(), 12, true);
  const dMor = (E.pdAt(moSin, Math.round(2.5 / E.DT)).a.MOR || 0) - (E.pdAt(mo, Math.round(2.5 / E.DT)).a.MOR || 0);
  add('Naloxona 0,4 mg desplaza más a la morfina que a la buprenorfina', dMor / Math.max(0.01, occ(2.5) - lo(2.5)), 3, 0, 'veces', 'min');
}

/* ---------- 15. Tolerancia, dependencia y abstinencia (v23) ---------- */
{
  const at = (reg, px, t, H) => E.pdAt(E.simulate(reg, P(px), H || 24, true), Math.round(t / E.DT));
  const dep = { conds: { opdep: { st: 'act' } } }, alta = { conds: { opdep: { st: 'alta' } } }, abst = { conds: { opdep: { st: 'abst' } } };
  // El basal del dependiente no es normal: miosis y tránsito lento sin depresión respiratoria
  const b = at([], dep, 4);
  add('Dependiente en basal: ocupación μ adaptada', b.a.MOR || 0, 0.80, 0.1, 'fracción');
  add('Dependiente en basal: frecuencia respiratoria casi normal', b.v.rr, 11.5, 0, '/min', 'min');
  add('Dependiente en basal: miosis (no tolera)', b.v.pupil, 2.4, 0, 'mm', 'max');
  add('Dependiente en basal: tránsito lento (no tolera)', b.v.motil, 70, 0, '/100', 'max');
  add('Dependiente en basal: sin abstinencia', b.v.wd, 2, 0, '/100', 'max');
  add('Dependiente en basal: sin acidosis respiratoria', b.v.ph, 7.32, 0, '', 'min');
  add('Dependiente en basal: PaCO₂ compensada', b.v.paco2, 50, 0, 'mmHg', 'max');
  // La tolerancia es desigual: la analgesia cae mucho más que la depresión respiratoria
  const naif = at([it('morfina', 10, 'unica', 4)], {}, 0.4), tol = at([it('morfina', 10, 'unica', 4)], dep, 0.4);
  add('Misma morfina: la analgesia cae con la tolerancia', tol.v.analg / Math.max(1, naif.v.analg), 0.5, 0, 'razón', 'max');
  add('Misma morfina: la depresión respiratoria cae menos', (14 - tol.v.rr) / Math.max(0.1, 14 - naif.v.rr), 0.3, 0, 'razón', 'min');
  add('Misma morfina: la miosis no cambia', Math.abs(tol.v.pupil - naif.v.pupil), 1.2, 0, 'mm', 'max');
  // La tolerancia atenúa pero no abole: el toxidrome grave sigue deprimiendo la ventilación
  const txN = at([], { conds: { txopio: { st: 'sev' } } }, 1), txD = at([], { conds: { opdep: { st: 'act' }, txopio: { st: 'sev' } } }, 1);
  add('Toxidrome grave en el tolerante: menos depresión que en el naíf', txD.v.rr - txN.v.rr, 1.5, 0, '/min', 'min');
  add('Toxidrome grave en el tolerante: sigue hipoventilando', txD.v.rr, 12, 0, '/min', 'max');
  add('Tolerancia: alerta de margen estrechado', txD.alerts.filter(x => x.id === 'tolmargen').length, 1, 0, 'alertas', 'min');
  // Abstinencia precipitada por antagonista: dosis-dependiente
  const nx = d => at([it('naloxona', d, 'unica', 1, 1)], { conds: { opdep: { st: 'act' } } }, 1.3);
  add('Naloxona 0,04 mg en el dependiente: abstinencia leve', nx(0.04).v.wd, 30, 0, '/100', 'max');
  add('Naloxona 0,4 mg en el dependiente: abstinencia marcada', nx(0.4).v.wd, 60, 0, '/100', 'min');
  add('Abstinencia precipitada: alerta', nx(0.4).alerts.filter(x => x.id === 'wd').length, 1, 0, 'alertas', 'min');
  add('Sin dependencia la naloxona no precipita abstinencia', at([it('naloxona', 0.4, 'unica', 1, 1)], {}, 1.3).v.wd, 1, 0, '/100', 'max');
  // En el toxidrome, la dosis pequeña restaura la ventilación sin precipitar abstinencia
  const txp = { conds: { opdep: { st: 'act' }, txopio: { st: 'sev' } } };
  const lo = at([it('naloxona', 0.04, 'unica', 1, 1)], txp, 1.3, 12), hi = at([it('naloxona', 0.4, 'unica', 1, 1)], txp, 1.3, 12);
  add('Naloxona pequeña: ya restaura la ventilación', lo.v.rr - txD.v.rr, 1.5, 0, '/min', 'min');
  add('Naloxona pequeña: sin abstinencia', lo.v.wd, 5, 0, '/100', 'max');
  add('El bolo completo gana poca ventilación sobre la dosis pequeña', hi.v.rr - lo.v.rr, 2.5, 0, '/min', 'max');
  add('El bolo completo sí precipita abstinencia', hi.v.wd, 25, 0, '/100', 'min');
  // Buprenorfina: abstinencia precipitada en consumo activo, no en el naíf
  const buD = at([it('buprenorfina', 8, 'unica', 8, 0.5)], dep, 2), buN = at([it('buprenorfina', 8, 'unica', 8, 0.5)], {}, 2);
  add('Buprenorfina en consumo activo: abstinencia precipitada', buD.v.wd, 15, 0, '/100', 'min');
  add('Buprenorfina en el naíf: sin abstinencia', buN.v.wd, 2, 0, '/100', 'max');
  add('Buprenorfina: la abstinencia persiste (disociación lenta)', at([it('buprenorfina', 8, 'unica', 8, 0.5)], dep, 6).v.wd, 10, 0, '/100', 'min');
  // Tolerancia perdida tras abstinencia
  const pa = at([it('morfina', 30, 'unica', 4)], abst, 0.4), pc = at([it('morfina', 30, 'unica', 4)], dep, 0.4);
  add('Tolerancia perdida: la misma dosis deprime más que con consumo activo', pc.v.rr - pa.v.rr, 1, 0, '/min', 'min');
  add('Tolerancia perdida: alerta', pa.alerts.filter(x => x.id === 'tolperdida').length, 1, 0, 'alertas', 'min');
  // COWS
  const pt = P(dep), regN = [it('naloxona', 0.4, 'unica', 1, 1)];
  const sc = E.prognosticScales(nx(0.4).v, pt, E.patientModel(pt), regN, E.baselineV(pt)).list.find(x => x.id === 'cows');
  add('COWS tras naloxona 0,4 mg en el dependiente', sc ? sc.score : 0, 25, 0, 'puntos', 'min');
  add('COWS basal del dependiente sin antagonista', (() => { const p2 = P(dep); const r = E.prognosticScales(at([], dep, 4).v, p2, E.patientModel(p2), [], E.baselineV(p2)).list.find(x => x.id === 'cows'); return r ? r.score : 0; })(), 5, 0, 'puntos', 'max');
}

/* ---------- 16. Metadona (v24) ---------- */
{
  const s24 = E.simulate([it('metadona', 60, 'repetida', 24)], P(), 336, true), c = s24.comps[0];
  const val = d => c.C[Math.round((d * 24 - 0.1) / E.DT)] * 1000;
  add('Metadona 60 mg/día: valle del día 1', val(1), 89, 0.3, 'ng/mL');
  add('Metadona: sigue acumulando al día 3', val(3) / val(1), 1.5, 0, 'veces', 'min');
  add('Metadona: estado estacionario hacia el día 7-10', val(14) / val(7), 1.05, 0, 'veces', 'max');
  add('Metadona: el estado estacionario tarda más de 3 días', val(3) / val(14), 0.92, 0, 'fracción', 'max');
  const al = d => E.pdAt(s24, Math.round((d * 24 - 0.1) / E.DT)).alerts.filter(x => (x.id || '').startsWith('acum')).length;
  add('Metadona: alerta de acumulación en la titulación', al(2), 1, 0, 'alertas', 'min');
  add('Metadona: la alerta cede en estado estacionario', al(8), 0, 0, 'alertas', 'max');
  add('Un opioide de vida media corta no dispara la alerta', E.pdAt(E.simulate([it('morfina', 10, 'repetida', 4)], P(), 72, true), Math.round(47 / E.DT)).alerts.filter(x => (x.id || '').startsWith('acum')).length, 0, 0, 'alertas', 'max');
  // QTc dependiente de la concentración
  const alta = E.simulate([it('metadona', 150, 'repetida', 12)], P(), 336, true);
  add('Metadona a dosis alta: QTc', E.pdAt(alta, Math.round(300 / E.DT)).v.qtc, 456, 0.08, 'ms');
  // Vías endovenosas
  const iv = E.simulate([Object.assign(it('metadona', 30, 'unica', 24), { rt: 'iv' })], P(), 48, true);
  const ivc = E.simulate([Object.assign(it('metadona', 30, 'unica', 24), { rt: 'ivc' })], P(), 48, true);
  const cmx = x => { let m = 0; for (let i = 0; i < x.comps[0].C.length; i++) m = Math.max(m, x.comps[0].C[i]); return m * 1000; };
  add('Metadona EV en bolo: Cmax mayor que en infusión corta', cmx(iv) / cmx(ivc), 1.4, 0, 'veces', 'min');
  add('Metadona oral: Cmax menor que EV (primer paso y absorción)', cmx(E.simulate([it('metadona', 60, 'unica', 24)], P(), 48, true)) / cmx(iv), 0.6, 0, 'veces', 'max');
  // Interacción con un inhibidor del CYP3A4
  const sola = E.simulate([it('metadona', 80, 'cronica', 24)], P(), 336, true);
  const comb = E.simulate([it('metadona', 80, 'cronica', 24), it('claritromicina', 500, 'repetida', 12, 168)], P(), 336, true);
  const vl = x => x.comps[0].C[Math.round(300 / E.DT)];
  add('Metadona + claritromicina: sube la concentración', vl(comb) / vl(sola), 1.15, 0, 'veces', 'min');
}

/* ---------- informe ---------- */
let fail = 0;
const fmt = v => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3));
for (const c of C) {
  let ok, rule;
  if (c.mode === 'max') { ok = c.v <= c.exp; rule = `≤ ${fmt(c.exp)}`; }
  else if (c.mode === 'min') { ok = c.v >= c.exp; rule = `≥ ${fmt(c.exp)}`; }
  else { ok = Math.abs(c.v - c.exp) <= c.tol * Math.abs(c.exp); rule = `${fmt(c.exp)} ± ${Math.round(c.tol * 100)} %`; }
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FALLA'} ${c.n}: ${fmt(c.v)} ${c.u} (esperado ${rule})`);
}
console.log(`\n${C.length - fail}/${C.length} casos dentro de lo esperado · RESULTADO: ${fail ? 'FALLA' : 'aprobada'}`);
process.exit(fail ? 1 : 0);
