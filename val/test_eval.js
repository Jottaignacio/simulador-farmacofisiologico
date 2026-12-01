'use strict';
/* Modo evaluación: ¿cada caso sigue siendo resoluble y sigue discriminando?
   Uso: node val/test_eval.js [engine.js] [semillas]   → val/eval_<nombre>.json
   Para cada caso y cada semilla se busca, en una rejilla de regímenes clínicamente razonables, el de mejor puntaje
   («resuelto»), y se puntúan además el mismo régimen con el triple de dosis («exceso») y con un tercio («déficit»).
   Criterios: el mejor régimen llega a 85 puntos o más en al menos el 80 % de los pacientes, y el déficit (y el exceso,
   donde la meta tiene techo) quedan al menos 25 puntos por debajo en promedio. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'engine.js'), NS = +(process.argv[3] || 6);
const ctx = { console, Math, Float32Array, Float64Array, Object, Array, JSON, Number, String, isFinite, isNaN, module: {} }; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(file, 'utf8') + ';initCref();globalThis.X={EVC,evalScore,healthyPt,rng,DB,ageGrp}', ctx); const X = ctx.X;
const it = (id, dose, mode, tau, start, x) => Object.assign({ id, dose, mode, tau: tau || 24, start: start || 0, bolus: false }, x || {});
const rnd = (x, q) => Math.max(q, Math.round(x / q) * q);
// rejillas de regímenes por caso (lo que un estudiante razonable probaría)
const GRID = {
  vanco: pt => [].concat(...[8, 12, 24].map(tau => [500, 750, 1000, 1250, 1500, 2000].map(d => [it('vancomicina', d, 'repetida', tau)]))),
  vancoerc: pt => [].concat(...[12, 24, 48].map(tau => [250, 500, 750, 1000, 1250].map(d => [it('vancomicina', 1500, 'unica', 24), it('vancomicina', d, 'repetida', tau, tau)]))).concat([24, 48].map(tau => [it('vancomicina', 750, 'repetida', tau)])),
  genta: pt => [].concat(...[24, 36, 48].map(tau => [4, 5, 6, 7].map(k => [it('gentamicina', rnd(k * pt.w, 20), 'repetida', tau)]))),
  mero: pt => [].concat(...[[1000, 8, 30], [2000, 8, 30], [1000, 8, 180], [2000, 8, 180], [1000, 6, 180], [2000, 6, 180]].map(([d, tau, dur]) => [[it('meropenem', d, 'repetida', tau, 0, { dur })]])),
  meroinf: pt => [125, 170, 250, 330, 420, 500].map(r => [it('meropenem', 1000, 'unica', 24, 0, { dur: 30 }), it('meropenem', r, 'continua', 24, 0, { rt: 'inf' })]),
  para: pt => [[it('nac', 10500, 'unica', 24, 0), it('nac', 3500, 'unica', 24, 1, { dur: 240 }), it('nac', 7000, 'unica', 24, 5, { dur: 960 })], [it('nac', 10500, 'repetida', 4, 0)], [it('nac', 400, 'continua', 24, 0, { rt: 'inf' })], [it('nac', 10500, 'unica', 24, 0), it('nac', 440, 'continua', 24, 1, { rt: 'inf' })]],
  dig: pt => [].concat(...[24, 48].map(tau => [0.0625, 0.125, 0.1875, 0.25].map(d => [it('digoxina', d, 'cronica', tau)]))),
  hepa: pt => [].concat(...[true, false].map(b => [10, 12, 14, 16, 18, 20, 22, 25].map(r => [it('heparina', r, 'continua', 24, 0, { bolus: b })]))),
  preecl: pt => [].concat(...[4, 6].map(l => [1, 1.5, 2, 2.5, 3].map(r => [it('mgso4', l, 'unica', 24, 0), it('mgso4', r, 'continua', 24, 0.5, { rt: 'inf' })]))),
  opiotol: pt => [].concat(...[[4, 'morfina', [10, 15, 20, 30, 40, 60]]].map(([tau, id, ds]) => ds.map(d => [it(id, d, 'repetida', tau)]))).concat([4, 6, 8, 12, 16, 20, 24, 32].map(r => [it('morfina', 15, 'unica', 24, 0), it('morfina', r, 'continua', 24, 0, { rt: 'inf' })]))
    .concat([8, 12, 20].map(r => [it('ketamina', X.DB.ketamina.d, X.DB.ketamina.mode, X.DB.ketamina.tau), it('morfina', r, 'continua', 24, 0, { rt: 'inf' })])),
  lamoemb: pt => [].concat(...[12].map(tau => [100, 150, 200, 300, 400, 500].map(d => [it('lamotrigina', d, 'cronica', tau)]))),
  feni: pt => [].concat(...[15, 18, 20].map(l => [[100, 8], [125, 8], [150, 8], [200, 12]].map(([d, tau]) => [it('fenitoina', rnd(l * pt.w, 50), 'unica', 24, 0, { dur: Math.max(30, Math.ceil(rnd(l * pt.w, 50) / 40)), prep: { acc: 'cvc', pres: 0, dil: 'SF', vol: 250 } }), it('fenitoina', d, 'repetida', tau, 8, { dur: 30, prep: { acc: 'cvc', pres: 0, dil: 'SF', vol: 100 } })]))),
};
const scale = (reg, k, D) => reg.map(x => { const d = X.DB[x.id], rt = x.rt && d.alt && d.alt[x.rt] ? d.alt[x.rt] : d; const r = rt.r || d.r; return Object.assign({}, x, { dose: Math.min(r ? r[1] : 1e9, Math.max(r ? r[0] : 0, x.dose * k)) }); });
const out = { motor: path.basename(file), casos: [] }; let ok = true;
for (const cas of X.EVC) {
  const g = GRID[cas.id]; if (!g) { console.log(`SIN REJILLA ${cas.id}`); ok = false; continue; }
  const filas = [];
  for (let s = 0; s < NS; s++) {
    const seed = 1000 + 37 * s, px = cas.g(X.rng(seed));
    const mk = () => { const pt = Object.assign(X.healthyPt(px.w || 70), JSON.parse(JSON.stringify(px))); if (!pt.conds) pt.conds = {}; return pt; };
    let best = null;
    for (const reg of g(mk())) { let r; try { r = X.evalScore(cas, JSON.parse(JSON.stringify(reg)), mk()); } catch (e) { r = { total: -1, err: e.message }; }
      if (!best || r.total > best.r.total) best = { reg, r }; }
    // dosis diaria de mantención (la carga no define el estado estacionario): si el mínimo del control impide bajarla, el déficit no se evalúa
    const tot = reg => { const m = reg.some(x => x.mode !== 'unica') ? reg.filter(x => x.mode !== 'unica') : reg; return m.reduce((a, x) => a + x.dose * (x.mode === 'unica' ? 1 : x.mode === 'continua' ? 24 : 24 / x.tau), 0); };
    const sc = k => { try { const rg = scale(best.reg, k); if (k < 1 && tot(rg) / tot(best.reg) > 0.6) return null; return X.evalScore(cas, rg, mk()).total; } catch (e) { return -1; } };
    filas.push({ seed, mejor: Math.round(best.r.total), exceso: Math.round(sc(3)), deficit: (d => d == null ? null : Math.round(d))(sc(1 / 3)), reg: best.reg.map(x => `${x.id} ${x.dose}${x.mode === 'continua' ? ' cont' : ' c/' + x.tau + 'h'}${x.dur ? ' en ' + x.dur + ' min' : ''}`).join(' + '), det: best.r.rows ? best.r.rows.map(q => `${q.n} ${q.got}/${q.max}`).join(' · ') : best.r.err });
  }
  const m = k => { const v = filas.map(f => f[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
  const res = filas.filter(f => f.mejor >= 85).length / filas.length;
  const c = { id: cas.id, n: cas.n, resueltos: res, mejor: +m('mejor').toFixed(1), exceso: +m('exceso').toFixed(1), deficit: isNaN(m('deficit')) ? null : +m('deficit').toFixed(1), filas };
  // el exceso solo se exige donde la meta tiene techo clínico; en un β-lactámico, en la N-acetilcisteína o en un rango
  // ancho (lamotrigina 3–14) triplicar la dosis no saca al paciente de la meta y no corresponde penalizarlo aquí
  // (el paciente con tolerancia a opioides tampoco: su meta no tiene techo y la tolerancia lo protege de la depresión respiratoria)
  const TECHO = { vanco: 1, genta: 1, dig: 1, vancoerc: 1, hepa: 1, preecl: 1, feni: 1 };
  c.ok = res >= 0.8 && (!TECHO[cas.id] || c.mejor - c.exceso >= 25) && (cas.id === 'para' || c.deficit == null || c.mejor - c.deficit >= 25); if (!c.ok) ok = false;
  out.casos.push(c);
  console.log(`${c.ok ? 'OK   ' : 'FALLA'} ${cas.id.padEnd(9)} resuelto en ${Math.round(100 * res)} % · mejor ${c.mejor} · exceso ×3 ${c.exceso} · déficit ÷3 ${c.deficit == null ? 'no aplicable (dosis mínima)' : c.deficit}`);
}
fs.writeFileSync(path.join(__dirname, 'eval_' + path.basename(file, '.js') + '.json'), JSON.stringify(out, null, 1));
console.log('RESULTADO:', ok ? 'aprobada' : 'FALLA'); process.exit(ok ? 0 : 1);
