'use strict';
/* Control de calidad del motor (línea 5 del proyecto).
   Uso: node val/qc.js [engine.js]   →  imprime hallazgos y escribe val/qc.json
   Baterías:
     A  balance de masa por fármaco y vía (dosis única, paciente sano)
     B  conservación de flujo y volumen en la composición corporal
     C  estabilidad numérica: el mismo caso con el paso de integración 4 veces menor
     D  coherencia interna: t½, Vss y Cmax simulados contra la ficha del propio fármaco
     E  robustez: todo el vademécum × todas las condiciones clínicas y poblaciones
     F  monotonía: dosis, función renal y función hepática (exposición libre en estado estacionario)
     G  los escenarios docentes completos, en toda su línea de tiempo
     H  huella de regresión (val/huella.json; QC_NUEVA_HUELLA=1 la regenera)
     J  retroalimentación dinámica: nulidad, convergencia, dirección y nefrotoxicidad gradual
     I  acoplamiento entre el gasto cardíaco y la filtración que se muestran y los que usa la farmacocinética
   El arnés llama a initCref() igual que la página al arrancar: sin las concentraciones de referencia toda la
   farmacodinamia se calcula con potencias equivocadas.
   La única instrumentación es registrar el aclaramiento total de cada paso (c._CLr); la masa eliminada se
   calcula FUERA del motor, por trapecios sobre CL(t)·C(t), de modo que la prueba no repite su aritmética. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const SRC = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'engine.js'), 'utf8');
function load(dt) {
  let s = SRC;
  const hook = 'c._CL = tot;';
  if (s.split(hook).length !== 2) throw new Error('no se encontró el punto de instrumentación');
  s = s.replace(hook, hook + ' if (rec >= 0) (c._CLr || (c._CLr = new Float64Array(N)))[rec] = tot;');
  if (dt) { const a = 'const DT = 0.025;'; if (s.split(a).length !== 2) throw new Error('DT'); s = s.replace(a, 'const DT = ' + dt + ';'); }
  s += '\n;initCref();globalThis.__E = { DB, DRUGS, DT, TIS, VPL, VBC, CONDS, P, simulate, patientModel, baselineV, pdAt, pdSeries, bodyComp, healthyPt, rtOf, durOf, normPath, NONHEP, mortality, INF, IVR, ABSORB };';
  const ctx = { console, Math, Float32Array, Float64Array, Object, Array, JSON, Number, String, Date, Map, Set, isFinite, isNaN, parseFloat, parseInt, Uint8Array, Int32Array, Symbol, Error, RegExp, Boolean };
  ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(s, ctx, { filename: 'engine.js' });
  return ctx.__E;
}
const E = load();
const out = { fecha: new Date().toISOString().slice(0, 10), baterias: {}, hallazgos: [] };
const H = (bat, sev, id, msg, extra) => out.hallazgos.push(Object.assign({ bat, sev, id, msg }, extra || {}));
const it = (id, dose, mode, tau, start, extra) => Object.assign({ id, dose, mode, tau: tau || 24, start: start || 0, bolus: false }, extra || {});
const pt0 = () => E.healthyPt(70);
const routesOf = D => [D.route].concat(Object.keys(D.alt || {}).filter(r => r !== D.route));
const trap = (a, b, dt) => { let s = 0; for (let i = 1; i < a.length; i++) s += 0.5 * (a[i] * (b ? b[i] : 1) + a[i - 1] * (b ? b[i - 1] : 1)) * dt; return s; };
const fin = x => typeof x === 'number' && isFinite(x);

/* ---------- A. balance de masa ---------- */
function massBalance(En, D, rt, Hh) {
  const reg = [it(D.id, rt === 'insp' ? Math.min(D.d, 2) : D.d, rt === 'inf' || rt === 'insp' ? 'continua' : 'unica', D.tau, 0, rt === D.route ? {} : { rt })];
  if (rt === 'inf' || rt === 'insp') reg[0].end = 2;
  const pt = pt0(); const sim = En.simulate(reg, pt, Hh, false);
  const c = sim.comps.find(x => x.kind === 'p'); if (!c) return null;
  const dt = En.DT, N = c.C.length;
  // entrada sistémica + pérdida de primer paso
  let input = 0, gut0 = 0;
  c.rates.forEach(r => { input += r.r * Math.max(0, Math.min(r.b, Hh) - Math.max(r.a, 0)); });
  c.bol.forEach(b => { if (b.t <= Hh) { if (b.gut) gut0 += b.amt; else input += b.amt; } });
  let body = c.A; c.pb.tis.forEach(t => { if (!t.fast) body += t.A; });
  const elim = trap(c._CLr, c.C, dt);
  // lo absorbido desde el intestino: pasa completo al cuerpo salvo la extracción hepática de primer paso y el CYP3A intestinal,
  // que son eliminación real. Se cierra el balance sobre el compartimento sistémico: entrada sistémica = cuerpo + eliminado.
  const absorbed = gut0 - c.G;
  return { input, gut0, absorbed, body, elim, G: c.G, c, N, sim, reg };
}
(function batA() {
  const rows = []; let worst = 0;
  for (const D of E.DRUGS) for (const rt of routesOf(D)) {
    let r; try { r = massBalance(E, D, rt, 48); } catch (e) { H('A', 'error', D.id, `vía ${rt}: excepción ${e.message}`); continue; }
    if (!r) continue;
    const c = r.c;
    if (r.gut0 > 0) {
      // vía con absorción: Fsis observado = (cuerpo + eliminado) / absorbido; debe ser ≤ 1 y coherente con c._Fh
      const sys = r.body + r.elim, fobs = sys / Math.max(1e-12, r.absorbed);
      rows.push({ id: D.id, rt, tipo: 'absorción', fafg: +c.fafg.toFixed(3), fsis: +fobs.toFixed(3) });
      if (rt === 'oral' && c.fafg > 1.02) H('A', c.fafg > 1.5 ? 'alto' : 'medio', D.id, `vía oral: la masa puesta en el intestino es ${c.fafg.toFixed(2)} veces la dosis (F declarado ${D.F} > lo que permite la extracción hepática implícita en CL·fh)`, { fafg: c.fafg });
      if (fobs > 1.02) H('A', 'alto', D.id, `vía ${rt}: aparece más fármaco en el cuerpo que el absorbido (×${fobs.toFixed(3)})`);
    } else {
      const err = (r.body + r.elim - r.input) / r.input; worst = Math.max(worst, Math.abs(err));
      rows.push({ id: D.id, rt, tipo: 'EV', err: +(100 * err).toFixed(2) });
      if (Math.abs(err) > 0.02) H('A', Math.abs(err) > 0.05 ? 'alto' : 'medio', D.id, `vía ${rt}: balance de masa no cierra (${(100 * err).toFixed(1)} % de la dosis)`, { err });
    }
    for (let i = 0; i < r.N; i++) if (!(c.C[i] >= 0) || !fin(c.C[i])) { H('A', 'alto', D.id, `vía ${rt}: concentración negativa o no finita`); break; }
  }
  out.baterias.A = { n: rows.length, peorErrorEV: +(100 * worst).toFixed(2), filas: rows };
})();

/* ---------- B. flujo y volumen ---------- */
(function batB() {
  let n = 0, bad = 0;
  const pts = [];
  for (const sex of ['M', 'F']) for (const w of [40, 55, 70, 95, 130, 180]) for (const h of [150, 172, 190]) for (const build of ['sarco', 'prom', 'atl']) pts.push(Object.assign(pt0(), { sex, w, h, build }));
  for (const y of [0.1, 1, 4, 9, 12]) pts.push(Object.assign(pt0(), { yrs: y, age: 'ped', w: y < 1 ? 5 : y < 3 ? 10 : y < 6 ? 17 : y < 10 ? 28 : 40, h: 100 }));
  for (const p of pts) {
    const bc = E.bodyComp(p); n++;
    let q = 0, v = bc.Vp + bc.Vbc; E.TIS.forEach(t => { v += bc.vol[t.id]; if (t.id !== 'pulmones' && t.id !== 'intestino') q += bc.Q[t.id]; });
    const tag = `${p.sex} ${p.w} kg ${p.h} cm ${p.build}${p.age === 'ped' ? ' ped ' + p.yrs + ' a' : ''}`;
    if (Math.abs(q / bc.co - 1) > 1e-6) { bad++; H('B', 'alto', 'flujo', `${tag}: Σ flujos ${q.toFixed(1)} ≠ gasto ${bc.co.toFixed(1)} L/h`); }
    if (Math.abs(bc.Q.pulmones / bc.co - 1) > 1e-6) { bad++; H('B', 'alto', 'flujo', `${tag}: flujo pulmonar ≠ gasto cardíaco`); }
    if (bc.Q.intestino > bc.Q.higado) { bad++; H('B', 'alto', 'flujo', `${tag}: flujo portal (${bc.Q.intestino.toFixed(1)}) > flujo hepático total (${bc.Q.higado.toFixed(1)})`); }
    if (v / p.w < 0.9 || v / p.w > 1.08) { bad++; H('B', 'medio', 'volumen', `${tag}: Σ volúmenes = ${(100 * v / p.w).toFixed(0)} % del peso`); }
    for (const k in bc.vol) if (!(bc.vol[k] > 0) || !(bc.Q[k] > 0)) { bad++; H('B', 'alto', 'volumen', `${tag}: ${k} con volumen o flujo ≤ 0`); }
    { const M = E.patientModel(p), v = E.baselineV(p); if (Math.abs(v.co / (bc.co / 60 * M.qco) - 1) > 0.01) { bad++; H('B', 'alto', 'flujo', `${tag}: el monitor muestra ${v.co.toFixed(2)} L/min y la farmacocinética usa ${(bc.co / 60 * M.qco).toFixed(2)}`); } }
    const ci = bc.co / 60 / bc.bsa; // L/min/m²
    if (p.age !== 'ped' && (ci < 1.8 || ci > 4.6)) { bad++; H('B', 'medio', 'flujo', `${tag}: índice cardíaco ${ci.toFixed(2)} L/min/m² fuera de 1,8–4,6`); }
  }
  out.baterias.B = { pacientes: n, fallas: bad };
})();

/* ---------- C. estabilidad numérica ---------- */
(function batC() {
  const E4 = load(0.00625); const rows = [];
  for (const D of E.DRUGS) {
    const reg = [it(D.id, D.d, D.mode === 'continua' ? 'continua' : 'repetida', D.tau, 0)];
    let a, b; try { a = E.simulate(reg, pt0(), 24, false); b = E4.simulate(reg, pt0(), 24, false); } catch (e) { H('C', 'error', D.id, 'excepción ' + e.message); continue; }
    const ca = a.comps.find(x => x.kind === 'p'), cb = b.comps.find(x => x.kind === 'p');
    let ma = 0, mb = 0; for (const x of ca.C) ma = Math.max(ma, x); for (const x of cb.C) mb = Math.max(mb, x);
    const ea = ca.auc, eb = cb.auc;
    // error puntual máximo en la malla común, relativo al máximo
    let ep = 0; for (let i = 0; i < ca.C.length; i++) ep = Math.max(ep, Math.abs(ca.C[i] - cb.C[i * 4]) / mb);
    const r = { id: D.id, dCmax: +(100 * (ma / mb - 1)).toFixed(2), dAUC: +(100 * (ea / eb - 1)).toFixed(2), dPunto: +(100 * ep).toFixed(2) };
    rows.push(r);
    const w = Math.max(Math.abs(r.dCmax), Math.abs(r.dAUC));
    // AUC y diferencia puntual convergen y solo difiere el máximo: no es error de integración, es que el pico real
    // (fin de un bolo de 5 min) cae entre dos puntos de la malla de 1,5 min y la curva registrada no lo ve
    if (w > 5 && Math.abs(r.dAUC) < 1 && r.dPunto < 5) H('C', 'bajo', D.id, `el Cmax registrado queda ${Math.abs(r.dCmax)} % bajo el pico real (muestreo de la malla; AUC ${r.dAUC} %, diferencia puntual ${r.dPunto} %)`);
    else if (w > 5) H('C', w > 10 ? 'alto' : 'medio', D.id, `no converge: Cmax ${r.dCmax} %, AUC ${r.dAUC} % frente al paso 4 veces menor`);
    else if (r.dPunto > 10) H('C', 'bajo', D.id, `diferencia puntual de ${r.dPunto} % del máximo frente al paso 4 veces menor (Cmax y AUC sí convergen)`);
  }
  out.baterias.C = { n: rows.length, peorCmax: Math.max(...rows.map(r => Math.abs(r.dCmax))), peorAUC: Math.max(...rows.map(r => Math.abs(r.dAUC))), filas: rows };
})();

/* ---------- D. coherencia con la ficha ---------- */
(function batD() {
  const rows = [];
  for (const D of E.DRUGS) {
    if (D.route === 'insp') continue;
    const iv = D.route === 'iv' || D.route === 'ivc' || D.route === 'inf';
    const Hh = Math.min(720, Math.max(48, 8 * D.th));
    const reg = [it(D.id, D.d, 'unica', D.tau, 0, D.route === 'inf' ? { rt: (D.alt && D.alt.iv) ? 'iv' : 'inf', end: 1 } : {})];
    if (rtOfReg(reg[0]) === 'inf') reg[0].mode = 'continua';
    let sim; try { sim = E.simulate(reg, pt0(), Hh, false); } catch (e) { H('D', 'error', D.id, e.message); continue; }
    const c = sim.comps.find(x => x.kind === 'p'), dt = E.DT, N = c.C.length;
    // t½ terminal: pendiente log-lineal del último tramo con concentración > 1e-4 del máximo
    let mx = 0, imx = 0; for (let i = 0; i < N; i++) if (c.C[i] > mx) { mx = c.C[i]; imx = i; }
    let i0 = imx; while (i0 < N - 1 && c.C[i0] > mx * 0.2) i0++;
    let j = i0; while (j < N - 1 && c.C[j] > mx * 0.02) j++;
    let th = null; if (j - i0 > 10 && c.C[j] > 0 && c.C[i0] > c.C[j]) th = Math.LN2 * (j - i0) * dt / Math.log(c.C[i0] / c.C[j]);
    // en un fármaco multifásico la ventana anterior mide la distribución: se calcula también la pendiente de la cola
    // (como hace la validación contra la literatura) y se compara con la ficha la que quede más cerca
    { const idx = []; for (let k = imx + 1; k < N; k++) if (c.C[k] < mx * 0.3 && c.C[k] > mx * 1e-3) idx.push(k);
      const tail = idx.slice(Math.floor(idx.length / 2)); let sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0; for (const k of tail) { const x = k * dt, y = Math.log(c.C[k]); sx += x; sy += y; sxx += x * x; sxy += x * y; m++; }
      const sl = m >= 3 ? (m * sxy - sx * sy) / (m * sxx - sx * sx) : 0; const tt = sl < 0 ? Math.LN2 / -sl : null;
      if (tt && (!th || Math.abs(Math.log(tt / D.th)) < Math.abs(Math.log(th / D.th)))) th = tt; }
    const r = { id: D.id, thFicha: D.th, thSim: th && +th.toFixed(2), vdFicha: D.vss || D.vd, vssModelo: +(c.pb.Vss / 70).toFixed(3), km: !!D.km };
    rows.push(r);
    if (th && !D.km && !(E.ABSORB[D.route] && D.ka && Math.LN2 / D.ka > D.th)) { const e = Math.max(th / D.th, D.th / th); if (e > 2) H('D', e > 3 ? 'alto' : 'medio', D.id, `t½ terminal simulada ${th.toFixed(1)} h frente a ${D.th} h de la ficha (×${e.toFixed(1)})`); }
    const ev = Math.max(r.vssModelo / r.vdFicha, r.vdFicha / r.vssModelo);
    if (ev > 1.5) H('D', ev > 2 ? 'alto' : 'medio', D.id, `Vss del modelo ${r.vssModelo} L/kg frente a ${r.vdFicha} de la ficha (×${ev.toFixed(1)})`);
    // exposición a dosis habitual en estado estacionario frente al rango de referencia de la ficha
    if (D.ref && D.mode !== 'unica') {
      try {
        const s2 = E.simulate([it(D.id, D.d, D.mode === 'continua' ? 'continua' : 'cronica', D.tau, 0)], pt0(), Math.max(24, (D.tau || 12) * 2), false);
        const c2 = s2.comps.find(x => x.kind === 'p'); let lo = 1e99, hi = 0; const cf = D.cf || 1;
        const from = Math.round(c2.C.length / 2); for (let i = from; i < c2.C.length; i++) { lo = Math.min(lo, c2.C[i] * cf); hi = Math.max(hi, c2.C[i] * cf); }
        r.ssMin = +lo.toPrecision(3); r.ssMax = +hi.toPrecision(3); r.ref = D.ref;
        if (hi < D.ref[0] / 3) H('D', 'medio', D.id, `dosis por defecto (${D.d} ${D.u} c/${D.tau} h): máximo en estado estacionario ${hi.toPrecision(3)} ${D.cu}, más de 3 veces bajo el rango ${D.ref[0]}–${D.ref[1]}`);
        if (lo > D.ref[1] * 3) H('D', 'medio', D.id, `dosis por defecto (${D.d} ${D.u} c/${D.tau} h): mínimo en estado estacionario ${lo.toPrecision(3)} ${D.cu}, más de 3 veces sobre el rango ${D.ref[0]}–${D.ref[1]}`);
        if (D.tox && lo * 1 > D.tox) H('D', 'alto', D.id, `dosis por defecto: el valle (${lo.toPrecision(3)}) supera el umbral tóxico de la ficha (${D.tox})`);
      } catch (e) { H('D', 'error', D.id, 'estado estacionario: ' + e.message); }
    }
    // vías: fracciones
    const s = Object.values(D.path || {}).reduce((a, b) => a + b, 0);
    if (Math.abs(s - 1) > 0.011) H('D', s > 1.011 ? 'medio' : 'bajo', D.id, `las vías de eliminación suman ${s.toFixed(2)} (el resto se asigna a «plasma» o se renormaliza)`);
    if (D.F != null && (D.F <= 0 || D.F > 1)) H('D', 'alto', D.id, `F = ${D.F} fuera de (0, 1]`);
    if (D.pb != null && (D.pb < 0 || D.pb >= 100)) H('D', 'alto', D.id, `unión a proteínas ${D.pb} %`);
    if (D.ref && !(D.ref[0] < D.ref[1])) H('D', 'alto', D.id, 'rango de referencia invertido');
    if (D.ref && D.tox && D.tox < D.ref[1] && !D.toxL) H('D', 'medio', D.id, `umbral tóxico (${D.tox}) dentro del rango de referencia (${D.ref[0]}–${D.ref[1]})`);
    if (D.r && !(D.r[0] <= D.d && D.d <= D.r[1])) H('D', 'medio', D.id, `dosis por defecto ${D.d} fuera del rango del control (${D.r[0]}–${D.r[1]})`);
  }
  function rtOfReg(x) { return x.rt || E.DB[x.id].route; }
  out.baterias.D = { n: rows.length, filas: rows };
})();

/* ---------- E. robustez: vademécum × condiciones y poblaciones ---------- */
(function batE() {
  const HARD = { hr: [0, 260], sbp: [0, 320], dbp: [0, 220], map: [0, 250], rr: [0, 70], spo2: [0, 100], temp: [24, 45], k: [1, 10], na: [95, 185], glu: [0, 1500], ph: [6.3, 8], lact: [0, 40], qtc: [250, 900], rass: [-5, 4] };
  const pops = [];
  E.CONDS.forEach(cd => Object.keys(cd.st).forEach(st => pops.push({ tag: cd.id + ':' + st, pt: Object.assign(pt0(), { conds: { [cd.id]: { st } } }) })));
  pops.push({ tag: 'ped 0,2 a', pt: Object.assign(pt0(), { yrs: 0.2, w: 5, h: 58, age: 'ped' }) }, { tag: 'ped 2 a', pt: Object.assign(pt0(), { yrs: 2, w: 12, h: 86, age: 'ped' }) }, { tag: 'ped 9 a', pt: Object.assign(pt0(), { yrs: 9, w: 28, h: 133, age: 'ped' }) },
    { tag: 'mayor 88 a 42 kg', pt: Object.assign(pt0(), { yrs: 88, w: 42, h: 150, sex: 'F', build: 'sarco', clcr: 28 }) },
    { tag: 'obesidad 3 170 kg', pt: Object.assign(pt0(), { w: 170, h: 165, build: 'ob3' }) },
    { tag: 'embarazo T1', pt: Object.assign(pt0(), { sex: 'F', emb: true, age: 'emb', trim: 1 }) }, { tag: 'embarazo T3', pt: Object.assign(pt0(), { sex: 'F', emb: true, age: 'emb', trim: 3 }) },
    { tag: 'PM de todo', pt: Object.assign(pt0(), { CYP2D6: 'PM', CYP2C19: 'PM', CYP2C9: 'PM', CYP3A4: 'PM' }) }, { tag: 'UM de todo', pt: Object.assign(pt0(), { CYP2D6: 'UM', CYP2C19: 'UM' }) },
    { tag: 'crítico combinado', pt: Object.assign(pt0(), { yrs: 78, clcr: 12, conds: { sepsis: { st: 'shock' }, cirr: { st: 'C' }, icfer: { st: 'desc' }, erc: { st: 'g5' }, hipoalb: { st: 'sev' } } }) });
  let nsim = 0, bad = 0; const seen = {};
  // basal de cada población sin fármacos
  for (const p of pops) {
    let v; try { v = E.baselineV(JSON.parse(JSON.stringify(p.pt))); } catch (e) { bad++; H('E', 'error', p.tag, 'baselineV: ' + e.message); continue; }
    for (const k in v) { const x = v[k]; if (typeof x === 'number' && !isFinite(x)) { bad++; H('E', 'alto', p.tag, `basal: ${k} no finito`); } }
    for (const k in HARD) if (fin(v[k]) && (v[k] < HARD[k][0] || v[k] > HARD[k][1])) { bad++; H('E', 'alto', p.tag, `basal: ${k} = ${v[k].toFixed(2)} fuera de límites compatibles con la vida`); }
  }
  for (const D of E.DRUGS) for (const p of pops) {
    const pt = JSON.parse(JSON.stringify(p.pt));
    const dose = pt.age === 'ped' ? D.d * pt.w / 70 : D.d;
    const reg = [it(D.id, dose, D.mode === 'continua' ? 'continua' : 'repetida', D.tau, 0)];
    let sim, pd; nsim++;
    try { sim = E.simulate(reg, pt, 24, true); pd = [E.pdAt(sim, Math.round(1 / E.DT)), E.pdAt(sim, Math.round(6 / E.DT)), E.pdAt(sim, sim.comps[0].C.length - 1)]; }
    catch (e) { bad++; const k = D.id + '|' + e.message; if (!seen[e.message]) { seen[e.message] = 1; H('E', 'error', D.id, `${p.tag}: excepción ${e.message}`); } continue; }
    for (const c of sim.comps) { let ok = true; for (let i = 0; i < c.C.length; i += 7) if (!(c.C[i] >= 0) || !isFinite(c.C[i])) { ok = false; break; } if (!ok) { bad++; H('E', 'alto', D.id, `${p.tag}: concentración negativa o no finita (${c.kind})`); } }
    for (const q of pd) {
      const v = q.v || {};
      for (const k in v) if (typeof v[k] === 'number' && !isFinite(v[k])) { bad++; const key = 'nf|' + D.id + '|' + k; if (!seen[key]) { seen[key] = 1; H('E', 'alto', D.id, `${p.tag}: ${k} no finito`); } }
      for (const k in HARD) if (fin(v[k]) && (v[k] < HARD[k][0] || v[k] > HARD[k][1])) { bad++; const key = 'hb|' + D.id + '|' + k; if (!seen[key]) { seen[key] = 1; H('E', 'alto', D.id, `${p.tag}: ${k} = ${v[k].toFixed(2)} fuera de límites compatibles con la vida (dosis habitual)`); } }
    }
  }
  out.baterias.E = { simulaciones: nsim, poblaciones: pops.length, fallas: bad };
})();

/* ---------- G. los escenarios docentes completos, en toda su línea de tiempo ---------- */
(function batG() {
  const HARD = { hr: [0, 260], sbp: [0, 320], dbp: [0, 220], map: [0, 250], rr: [0, 70], spo2: [0, 100], temp: [24, 45], k: [1, 10], na: [95, 185], glu: [0, 1500], ph: [6.3, 8], lact: [0, 40], qtc: [250, 900], rass: [-5, 4], creat: [0.1, 25], alt: [0, 30000], hco3: [2, 60], paco2: [8, 160] };
  const uiPath = path.join(__dirname, '..', 'ui.js'); if (!fs.existsSync(uiPath)) { out.baterias.G = { omitida: 'sin ui.js' }; return; }
  const ui = fs.readFileSync(uiPath, 'utf8'); const a = ui.indexOf('const it = '), b = ui.indexOf('\n];', ui.indexOf('const PRESETS = [')) + 3;
  const PRESETS = vm.runInNewContext(ui.slice(a, b) + '; PRESETS', { Object });
  let n = 0, bad = 0, conLazo = 0;
  for (const sc of PRESETS) {
    if (!sc.reg) continue; n++;
    const pt = Object.assign(pt0(), JSON.parse(JSON.stringify(sc.pt || {}))); if (pt.conds == null) pt.conds = {};
    try {
      const sim = E.simulate(JSON.parse(JSON.stringify(sc.reg)), pt, sc.H || 24, true); const Np = sim.comps.length ? sim.comps[0].C.length : Math.round((sc.H || 24) / E.DT) + 1;
      if (sim.fb && sim.fb.resid != null && sim.fb.resid > 0.06) { bad++; H('G', 'medio', sc.n, `la retroalimentación quedó con un residuo de ${(100 * sim.fb.resid).toFixed(0)} % tras ${sim.fb.pasadas} pasadas`); }
      if (sim.fb && sim.fb.q) conLazo++;
      const seen = {};
      for (let i = 0; i < Np; i += Math.max(1, Math.floor(Np / 120))) {
        const pd = E.pdAt(sim, i), v = pd.v;
        for (const k in v) if (typeof v[k] === 'number' && !isFinite(v[k]) && !seen[k]) { seen[k] = 1; bad++; H('G', 'alto', sc.n, `${k} no finito a las ${(i * E.DT).toFixed(1)} h`); }
        for (const k in HARD) if (fin(v[k]) && (v[k] < HARD[k][0] || v[k] > HARD[k][1]) && !seen[k]) { seen[k] = 1; bad++; H('G', 'alto', sc.n, `${k} = ${v[k].toFixed(2)} a las ${(i * E.DT).toFixed(1)} h, fuera de límites compatibles con la vida`); }
        if (pd.mort && typeof pd.mort.rr === 'number' && !isFinite(pd.mort.rr) && !seen.mort) { seen.mort = 1; bad++; H('G', 'alto', sc.n, 'índice de riesgo no finito'); }
      }
      for (const c of sim.comps) for (let i = 0; i < c.C.length; i += 5) if (!(c.C[i] >= 0)) { bad++; H('G', 'alto', sc.n, `concentración negativa o no finita de ${c.D.id}`); break; }
    } catch (e) { bad++; H('G', 'error', sc.n, 'excepción ' + e.message); }
  }
  out.baterias.G = { escenarios: n, conRetroalimentacion: conLazo, fallas: bad };
})();

/* ---------- H. huella de regresión: Cmax y AUC de cada fármaco a su dosis por defecto ---------- */
(function batH() {
  const cur = {};
  for (const D of E.DRUGS) { try { const inf = D.route === 'inf' || D.route === 'insp';
    const s = E.simulate([it(D.id, D.d, inf ? 'continua' : 'repetida', D.tau, 0)], pt0(), 24, true); const c = s.comps.find(x => x.kind === 'p'); let mx = 0; for (const x of c.C) mx = Math.max(mx, x);
    const pd = E.pdAt(s, Math.round(2 / E.DT)).v;
    cur[D.id] = [+mx.toPrecision(5), +c.auc.toPrecision(5), +pd.hr.toFixed(1), +pd.map.toFixed(1), +pd.rr.toFixed(1), +pd.rass.toFixed(2), +pd.qtc.toFixed(0)]; } catch (e) { cur[D.id] = ['error']; } }
  const gp = path.join(__dirname, 'huella.json'); let dif = 0;
  if (fs.existsSync(gp) && !process.env.QC_NUEVA_HUELLA) {
    const old = JSON.parse(fs.readFileSync(gp, 'utf8'));
    for (const id in cur) { if (!old[id]) { H('H', 'bajo', id, 'fármaco nuevo, sin huella previa'); continue; }
      const lab = ['Cmax', 'AUC 24 h', 'FC', 'PAM', 'FR', 'RASS', 'QTc'];
      cur[id].forEach((x, k) => { const o = old[id][k]; const rel = k < 2 ? Math.abs(x / o - 1) : Math.abs(x - o) / (k === 5 ? 1 : Math.max(1, Math.abs(o)));
        if (rel > (k < 2 ? 0.01 : k === 5 ? 0.1 : 0.01)) { dif++; H('H', 'medio', id, `${lab[k]} cambió de ${o} a ${x} respecto de la huella guardada`); } }); }
    for (const id in old) if (!cur[id]) { dif++; H('H', 'medio', id, 'estaba en la huella y ya no está en el vademécum'); }
  } else fs.writeFileSync(gp, JSON.stringify(cur).replace(/\],/g, '],\n'));
  out.baterias.H = { farmacos: Object.keys(cur).length, cambios: dif };
})();

/* ---------- I. acoplamiento entre la fisiología que se muestra y la que usa la farmacocinética ---------- */
(function batI() {
  const v0 = E.baselineV(pt0()); const rows = []; let bad = 0;
  E.CONDS.forEach(cd => Object.keys(cd.st).forEach(st => {
    const pt = Object.assign(pt0(), { conds: { [cd.id]: { st } } }); const M = E.patientModel(pt), v = E.baselineV(pt);
    // v1.0.0-rc.1: el gasto que usa la farmacocinética tiene dos factores, y hay que comparar los dos. M.qco es el
    // cambio patológico (sepsis, cirrosis, falla de bomba), y la composición corporal aporta el cambio estructural:
    // un paciente más grande tiene más gasto y flujos de órgano mayores sin que ninguna condición multiplique nada.
    // Desde que el estado de obesidad fija el índice de masa corporal, ese segundo factor dejó de ser 1 y hay que
    // incluirlo o la comprobación acusa una discrepancia que no existe.
    const bcCo = E.bodyComp(pt, M).co / E.bodyComp(pt0(), E.patientModel(pt0())).co;
    const pkCo = M.qco * bcCo;
    const co = v.co / v0.co, r = { cond: cd.id + ':' + st, qcoPK: +M.qco.toFixed(2), cuerpoPK: +bcCo.toFixed(2), coPK: +pkCo.toFixed(2), coMonitor: +co.toFixed(2), clcrPK: +M.clcr.toFixed(0), gfrMonitor: +v.gfr.toFixed(0) };
    rows.push(r);
    if (Math.abs(pkCo - co) > 0.2) { bad++; H('I', 'medio', r.cond, `gasto cardíaco: la farmacocinética usa ×${r.coPK} (patológico ×${r.qcoPK} por cuerpo ×${r.cuerpoPK}) y el monitor muestra ×${r.coMonitor} del normal`); }
    if (v.gfr / M.clcr < 0.8 || v.gfr / M.clcr > 1.25) { bad++; H('I', 'medio', r.cond, `filtración: la farmacocinética depura con ClCr ${r.clcrPK} mL/min y el monitor muestra ${r.gfrMonitor}`); }
  }));
  out.baterias.I = { estados: rows.length, desacoples: bad, filas: rows };
})();

/* ---------- J. retroalimentación dinámica (v59) ---------- */
(function batJ() {
  let n = 0, bad = 0; const rows = [];
  const P0 = x => Object.assign(pt0(), x || {});
  const run = (reg, ptx, Hh, extra) => E.simulate(JSON.parse(JSON.stringify(reg)), Object.assign(P0(ptx), extra || {}), Hh, true);
  const pk = (s, id) => s.comps.find(c => c.D.id === id && c.kind === 'p');
  const chk = (ok, id, msg, sev) => { n++; if (!ok) { bad++; H('J', sev || 'alto', id, msg); } };
  // J1. un régimen sin efecto hemodinámico ni renal da exactamente lo mismo con el lazo y sin él
  for (const id of ['amoxicilina', 'omeprazol', 'sertralina', 'apixaban']) {
    const D = E.DB[id], reg = [it(id, D.d, 'repetida', D.tau, 0)];
    const a = run(reg, {}, 48, { noFb: true }), b = run(reg, {}, 48);
    chk(Math.abs(pk(a, id).auc / pk(b, id).auc - 1) < 1e-9 && !(b.fb && b.fb.q), id, 'un fármaco sin efecto hemodinámico activa el lazo o cambia de resultado');
  }
  // J2. convergencia: el número de pasadas por defecto frente a 8 pasadas
  const casos = [
    ['propofol 8 mg/kg/h', [it('propofol', 8, 'continua', 24, 0)], {}, 12, 'propofol'],
    ['AINE + IECA + diurético + metformina', [it('ibuprofeno', 600, 'repetida', 8, 0), it('enalapril', 20, 'repetida', 12, 0), it('furosemida', 40, 'repetida', 12, 0), it('metformina', 850, 'repetida', 12, 0)], { yrs: 75, clcr: 55 }, 168, 'metformina'],
    ['shock séptico + noradrenalina + meropenem', [it('noradrenalina', 0.3, 'continua', 24, 0), it('meropenem', 1000, 'repetida', 8, 0)], { conds: { sepsis: { st: 'shock' } } }, 48, 'meropenem'],
    ['vancomicina 1,5 g c/8 h', [it('vancomicina', 1500, 'repetida', 8, 0)], {}, 168, 'vancomicina'],
    ['bisoprolol + digoxina', [it('bisoprolol', 10, 'cronica', 24, 0), it('digoxina', 0.25, 'cronica', 24, 0)], {}, 48, 'digoxina'],
    ['morfina 60 mg', [it('morfina', 60, 'unica', 24, 0)], {}, 24, 'morfina'],
  ];
  const res = {};
  for (const [name, reg, ptx, Hh, id] of casos) {
    const off = run(reg, ptx, Hh, { noFb: true }), on = run(reg, ptx, Hh), full = run(reg, ptx, Hh, { fbMax: 8 });
    const r = { caso: name, aucLazo: +(pk(on, id).auc / pk(off, id).auc).toFixed(3), pasadas: on.fb ? on.fb.pasadas || 1 : 1, residuo: on.fb && on.fb.resid != null ? +on.fb.resid.toFixed(3) : 0, frente8: +(pk(on, id).auc / pk(full, id).auc).toFixed(4) };
    rows.push(r); res[id] = r;
    chk(Math.abs(r.frente8 - 1) < 0.02, name, `el lazo no ha convergido: el AUC difiere ${(100 * (r.frente8 - 1)).toFixed(1)} % del obtenido con 8 pasadas`);
  }
  // J3. dirección del efecto
  chk(res.meropenem.aucLazo < 0.97, 'noradrenalina en shock', 'recuperar la presión de perfusión no aumenta la depuración renal del meropenem', 'medio');
  chk(res.metformina.aucLazo > 1.1, 'AINE + IECA + diurético', 'la caída de la filtración no acumula metformina', 'medio');
  chk(res.vancomicina.aucLazo > 1.02, 'vancomicina 1,5 g c/8 h', 'la lesión renal no reduce la depuración de la vancomicina', 'medio');
  // J4. nefrotoxicidad de la vancomicina: gradual con la dosis, sin salto de todo o nada
  const loss = d => { const s = run([it('vancomicina', d, 'repetida', 12, 0)], {}, 240); let m = 0; for (const x of s.og.loss) m = Math.max(m, x); return m; };
  const l1 = loss(1000), l15 = loss(1500), l2 = loss(2000);
  rows.push({ caso: 'vancomicina c/12 h, pérdida de filtración a 10 días', '1 g': +l1.toFixed(3), '1,5 g': +l15.toFixed(3), '2 g': +l2.toFixed(3) });
  chk(l1 < 0.02, 'vancomicina 1 g c/12 h', `dosis habitual con pérdida de filtración de ${(100 * l1).toFixed(0)} %`);
  chk(l2 > 0.18 && l2 < 0.38, 'vancomicina 2 g c/12 h', `pérdida de filtración ${(100 * l2).toFixed(0)} %, fuera de 18–38 % (calibración: 28 %)`);
  chk(l1 <= l15 && l15 <= l2, 'vancomicina', 'la pérdida de filtración no crece con la dosis');
  out.baterias.J = { comprobaciones: n, fallas: bad, filas: rows };
})();

/* ---------- F. monotonía ---------- */
(function batF() {
  let n = 0, bad = 0;
  // exposición LIBRE en estado estacionario: en un fármaco muy unido, la hipoalbuminemia baja la concentración total
  // sin bajar la libre, y con dosis repetidas desde cero un volumen mayor baja el AUC de las primeras horas
  const aucOf = (D, pt, k) => { const inf = E.rtOf({ id: D.id }) === 'inf' || E.rtOf({ id: D.id }) === 'insp';
    const s = E.simulate([it(D.id, D.d * (k || 1), inf ? 'continua' : 'cronica', D.tau, inf ? -1 : 0)], pt, inf ? Math.min(720, Math.max(48, 6 * D.th)) : (D.tau || 24), false);
    const c = s.comps.find(x => x.kind === 'p'); if (inf) { let a = 0; const n = c.C.length; for (let i = Math.round(n * 0.9); i < n; i++) a += c.C[i]; return a * (c.fuR || 1); } return c.auc * (c.fuR || 1); };
  for (const D of E.DRUGS) {
    try {
      const p = E.normPath(D.path), ren = (p.renal || 0) + (p.OCT2 || 0), hep = Object.keys(p).filter(k => !E.NONHEP[k]).reduce((a, k) => a + p[k], 0);
      const a1 = aucOf(D, pt0()), a2 = aucOf(D, pt0(), 2); n++;
      const ratio = a2 / a1;
      if (!(ratio > 1.9)) { bad++; H('F', 'alto', D.id, `duplicar la dosis multiplica el AUC por ${ratio.toFixed(2)} (< 1,9)`); }
      if (ratio > 2.05 && !D.km && !(D.inh) && !(D.met || []).some(m => m.inh)) { bad++; H('F', 'medio', D.id, `duplicar la dosis multiplica el AUC por ${ratio.toFixed(2)} sin cinética saturable declarada`); }
      const ar = aucOf(D, Object.assign(pt0(), { clcr: 20, conds: { erc: { st: 'g4' } } })); n++;
      const exp = 1 / (1 - ren * 0.8);
      if (ren >= 0.3 && ar / a1 < 1 + 0.5 * (exp - 1) * 0.5) { bad++; H('F', 'medio', D.id, `fracción renal ${ren.toFixed(2)} pero la ERC G4 (ClCr 20) solo sube el AUC ×${(ar / a1).toFixed(2)}`); }
      if (ren < 0.05 && ar / a1 > 1.3) { bad++; H('F', 'bajo', D.id, `sin eliminación renal declarada y la ERC G4 sube el AUC ×${(ar / a1).toFixed(2)}`); }
      if (ar / a1 < 0.9) { bad++; H('F', 'medio', D.id, `la ERC G4 BAJA el AUC (×${(ar / a1).toFixed(2)})`); }
      const ah = aucOf(D, Object.assign(pt0(), { conds: { cirr: { st: 'C' } } })); n++;
      if (hep >= 0.5 && ah / a1 < 1.15) { bad++; H('F', 'medio', D.id, `fracción hepática ${hep.toFixed(2)} pero la cirrosis Child C solo sube el AUC ×${(ah / a1).toFixed(2)}`); }
      if (ah / a1 < 0.85) { bad++; H('F', 'medio', D.id, `la cirrosis Child C BAJA el AUC plasmático total (×${(ah / a1).toFixed(2)})`); }
    } catch (e) { bad++; H('F', 'error', D.id, e.message); }
  }
  out.baterias.F = { comprobaciones: n, fallas: bad };
})();

fs.writeFileSync(path.join(__dirname, 'qc.json'), JSON.stringify(out, null, 1));
const sevs = ['error', 'alto', 'medio', 'bajo'];
for (const b of 'ABCDEFGHIJ') { const hs = out.hallazgos.filter(h => h.bat === b); const o = Object.assign({}, out.baterias[b]); delete o.filas; console.log(`\n=== ${b} ${JSON.stringify(o)} · hallazgos ${hs.length}`); hs.sort((x, y) => sevs.indexOf(x.sev) - sevs.indexOf(y.sev)).forEach(h => console.log(` [${h.sev}] ${h.id}: ${h.msg}`)); }
const grave = out.hallazgos.filter(h => h.sev === 'error' || h.sev === 'alto').length;
console.log(`\nRESULTADO: ${out.hallazgos.length} hallazgos (${grave} graves)`);
process.exit(grave ? 1 : 0);
