// Solucionador: formación de metabolitos, Vss con hipoalbuminemia, inducción crónica y estado fisiológico del lazo (v1.0.0-rc.8)
/* Uso: node val/test_motor.js [engine.js]
   Cuatro controles sobre correcciones del solucionador que las demás baterías no fijan:
     M  la formación de cada metabolito sale de la masa que el original eliminó en el paso: la Cmax y el AUC del
        metabolito no cambian al dividir el paso de integración por cuatro (antes, con CL·C al inicio del paso, la
        Cmax de la morfina-6-glucurónido cambiaba 0,66 %)
     V  con hipoalbuminemia, el Vss informado (y la t½ del modelo) es el de los Kp corregidos que usa la curva
     I  un inductor en uso crónico parte de su estado estacionario: el AUC diario del sustrato no deriva en 10 días
        (antes partía de la inducción máxima de la ficha y el midazolam con rifampicina subía 6 %)
     F  el estado fisiológico abreviado que usa la retroalimentación (pdAt con soloFisio) es idéntico al completo */
const fs = require('fs'), os = require('os'), path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'engine.js');
const ld = require('./ld.js');
const NOMBRES = ['DB', 'DRUGS', 'DT', 'healthyPt', 'simulate', 'pdAt', 'patientModel', 'buildComps', 'CONDS'];
const E = ld(NOMBRES, file);
let n = 0, bad = 0;
const ok = (cond, msg) => { n++; if (!cond) { bad++; console.log('FALLA  ' + msg); } };
const it = (id, dose, mode, tau, start) => ({ id, dose, mode, tau, start: start || 0, bolus: false });

// --- M: convergencia de los metabolitos con el paso ----------------------------------------------------------------
{
  const src = fs.readFileSync(file, 'utf8'), a = 'const DT = 0.025;';
  if (src.split(a).length !== 2) { ok(false, 'M: no encuentro la declaración del paso de integración'); }
  else {
    const tmp = path.join(os.tmpdir(), 'motor_dt4_' + process.pid + '.js');
    fs.writeFileSync(tmp, src.replace(a, 'const DT = 0.00625;'));
    const E4 = ld(NOMBRES, tmp); fs.unlinkSync(tmp);
    const met = E.DRUGS.filter(D => (D.met || []).length);
    const curva = (X, D) => { const pt = X.healthyPt(70); pt.noFb = true; const s = X.simulate([it(D.id, D.d, D.mode || 'unica', D.tau || 24)], pt, 72, false);
      return s.comps.filter(c => c.kind === 'm').map(c => { let a = 0, m = 0; for (let k = 0; k < c.C.length; k++) { a += c.C[k]; m = Math.max(m, c.C[k]); } return [a * X.DT, m]; }); };
    let peor = 0, peorId = '';
    met.forEach(D => {
      const r1 = curva(E, D), r4 = curva(E4, D);
      r1.forEach(([a, m], j) => {
        const [a4, m4] = r4[j], ea = Math.abs(a / a4 - 1), em = Math.abs(m / m4 - 1);
        if (Math.max(ea, em) > peor) { peor = Math.max(ea, em); peorId = D.id; }
        ok(ea < 1e-3 && em < 1e-3, `M ${D.id}, metabolito ${j}: con el paso /4 el AUC cambia ${(100 * ea).toFixed(3)} % y la Cmax ${(100 * em).toFixed(3)} % (máximo 0,1 %)`);
      });
    });
    console.log(`INFO  M: ${met.length} fármacos con metabolito; peor cambio al dividir el paso por cuatro ${(100 * peor).toFixed(3)} % (${peorId})`);
  }
}

// --- V: Vss coherente con los Kp corregidos por albúmina -----------------------------------------------------------
{
  const sev = Object.keys(E.CONDS.find(c => c.id === 'hipoalb').st).slice(-1)[0];
  const pt0 = E.healthyPt(70), ptA = Object.assign(E.healthyPt(70), { conds: { hipoalb: { st: sev } } });
  const M0 = E.patientModel(pt0), MA = E.patientModel(ptA);
  let k = 0;
  E.DRUGS.filter(D => (D.pb || 0) >= 80 && !D.kpb).forEach(D => {
    const reg = [it(D.id, D.d, D.mode || 'unica', D.tau || 24)];
    const c0 = E.buildComps(reg, pt0, M0).find(c => c.kind === 'p'), cA = E.buildComps(reg, ptA, MA).find(c => c.kind === 'p');
    let v = cA.pb.fixed; cA.pb.tis.forEach(t => (v += t.V * t.Kp));
    ok(Math.abs(cA.pb.Vss / v - 1) < 1e-9, `V ${D.id}: Vss informado ${cA.pb.Vss.toFixed(1)} L y el de sus Kp ${v.toFixed(1)} L`);
    ok(Math.abs(cA.thModel / (Math.LN2 * cA.pb.Vss / cA.CL0) - 1) < 1e-9, `V ${D.id}: t½ del modelo desalineada con su Vss`);
    ok(cA.pb.Vss > c0.pb.Vss, `V ${D.id}: el Vss con albúmina baja (${cA.pb.Vss.toFixed(1)} L) no supera al de albúmina normal (${c0.pb.Vss.toFixed(1)} L)`);
    // la alerta de composición corporal no debe leer la hipoalbuminemia como composición
    ok(Math.abs(cA.pb.Vss / cA.pb.vssW - c0.pb.Vss / c0.pb.vssW) < 1e-9, `V ${D.id}: la razón Vss/Vss por peso cambia con la albúmina`);
    k++;
  });
  console.log(`INFO  V: ${k} fármacos con unión ≥ 80 % revisados con hipoalbuminemia ${sev}`);
}

// --- I: inducción crónica en estado estacionario -------------------------------------------------------------------
{
  const dia = (s, id) => { const c = s.comps.find(x => x.D.id === id && x.kind === 'p'), per = Math.round(24 / E.DT), o = [];
    for (let d = 0; d < 10; d++) { let a = 0; for (let k = d * per; k < (d + 1) * per; k++) a += c.C[k]; o.push(a * E.DT); } return o; };
  [['rifampicina', 600, 'midazolam', 7.5], ['fenitoina', 300, 'midazolam', 7.5], ['fenitoina', 300, 'lamotrigina', 200]].forEach(([ind, di, vic, dv]) => {
    const s = E.simulate([it(ind, di, 'cronica', 24), it(vic, dv, 'cronica', 24)], E.healthyPt(70), 240, true);
    const a = dia(s, vic), lo = Math.min(...a), hi = Math.max(...a), deriva = hi / lo - 1;
    ok(deriva < 0.01, `I ${ind} crónico + ${vic} crónico: el AUC diario del sustrato varía ${(100 * deriva).toFixed(2)} % en 10 días (máximo 1 %)`);
    // y la inducción sigue presente: el sustrato queda bajo el AUC sin inductor
    const s0 = E.simulate([it(vic, dv, 'cronica', 24)], E.healthyPt(70), 48, true), a0 = dia(s0, vic)[0];
    ok(a[0] < a0 * 0.9, `I ${ind} + ${vic}: sin efecto de inducción en el día 1 (AUC ${a[0].toPrecision(3)} frente a ${a0.toPrecision(3)} sin inductor)`);
  });
}

// --- F: estado fisiológico abreviado idéntico al completo ----------------------------------------------------------
{
  const casos = [
    [it('vancomicina', 1000, 'repetida', 12)],   // con infusión rápida: la velocidad mueve la resistencia vascular
    [Object.assign(it('vancomicina', 2000, 'repetida', 12), { dur: 10 })],
    [it('propofol', 2, 'continua', 24), it('fentanilo', 0.05, 'repetida', 2)],
    [it('noradrenalina', 0.2, 'continua', 24)],
    [it('amitriptilina', 75, 'cronica', 24), it('tramadol', 100, 'repetida', 8)],
    [Object.assign(it('kcl', 40, 'repetida', 12), { dur: 20 })],
  ];
  let m = 0;
  casos.forEach(reg => {
    reg = reg.filter(x => E.DB[x.id]);
    if (!reg.length) return;
    const pt = Object.assign(E.healthyPt(70), { conds: { sepsis: { st: 'sep' } } });
    const s = E.simulate(reg, pt, 24, true);
    for (let i = 0; i < s.N; i += 37) {
      const a = E.pdAt(s, i).v, b = E.pdAt(s, i, true).v;
      for (const k of ['co', 'gfr', 'metab', 'paco2', 'map', 'hr']) { m++; if (a[k] !== b[k]) { ok(false, `F ${reg.map(x => x.id).join('+')} t=${(i * E.DT).toFixed(2)} h: ${k} ${a[k]} completo frente a ${b[k]} abreviado`); return; } }
    }
  });
  ok(m > 0, 'F: no se comparó ningún estado');
  console.log(`INFO  F: ${m} valores comparados entre el estado completo y el abreviado`);
}

console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
process.exit(bad ? 1 : 0);
