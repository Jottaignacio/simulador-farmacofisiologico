'use strict';
/* Calibración del índice de riesgo: el simulador lee lo que el conducto produce.
   Uso: node val/test_calibracion.js [calibracion.json]
   Comprueba: (1) cada clave que el conducto ajusta existe en mortality() de engine.js con el mismo β de literatura;
   (2) calFromJSON acepta el archivo y lo rotula «demo» si tiene < 1000 pacientes; (3) con el archivo cargado, el índice
   da una probabilidad calibrada finita entre 0 y 1 en escenarios reales; (4) quitar la calibración devuelve exactamente
   el índice de literatura; (5) gamma < 1 baja el riesgo relativo frente a la literatura en un paciente grave. */
const fs = require('fs'), path = require('path');
const f = process.argv[2] || path.join(__dirname, '..', 'calibracion', 'calibracion_demo_mimic_iv_2.2.json');
const src = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const conducto = fs.readFileSync(path.join(__dirname, '..', 'calibracion', 'conducto.py'), 'utf8');
const E = require(path.join(__dirname, '..', 'engine.js')); E.initCref();
let n = 0, bad = 0; const chk = (ok, q, v) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${q}: ${v}`); };
const j = JSON.parse(fs.readFileSync(f, 'utf8'));
// 1. claves y betas
const lit = {}; for (const m of conducto.matchAll(/'(h_[a-z0-9_]+)': (math\.log\(([\d.]+)\)(?: \/ (\d+))?|[\d.]+)/g)) lit[m[1]] = m[3] ? Math.log(+m[3]) / (m[4] ? +m[4] : 1) : +m[2];
const faltan = Object.keys(lit).filter(k => !src.includes(`'${k}'`));
chk(!faltan.length, 'cada término del conducto existe en mortality()', faltan.join(', ') || `${Object.keys(lit).length} términos`);
const dif = [];
for (const k in lit) { const re = new RegExp(`,\\s*([^,]+?),\\s*(?:'[a-z]+'|null),\\s*'${k}'\\)`); const m = src.match(re); if (!m) continue;
  let b; try { b = Function('return ' + m[1].replace(/Math\.log/g, 'Math.log'))(); } catch (e) { continue; } if (Math.abs(b - lit[k]) > 1e-6) dif.push(`${k} motor ${b.toFixed(4)} conducto ${lit[k].toFixed(4)}`); }
chk(!dif.length, 'los β de literatura del conducto son los del motor', dif.join(' · ') || 'iguales');
// 2. lectura
let cal; try { cal = E.calFromJSON(j); } catch (e) { cal = null; }
chk(!!cal && cal.demo === (j.meta.pacientes < 1000), 'calFromJSON lee el archivo y lo rotula demo si corresponde', cal ? `${cal.name} · demo ${cal.demo}` : 'no lo leyó');
// 3–5. índice con y sin calibración
const it = (id, dose, mode, x) => Object.assign({ id, dose, mode, tau: 24, start: 0, bolus: false }, x || {});
const caso = (pt, reg) => { const s = E.simulate(reg, pt, 12, true); return E.pdAt(s, Math.round(6 / E.DT)).mort; };
const grave = Object.assign(E.healthyPt(70), { yrs: 70, conds: { sepsis: { st: 'shock' } } });
E.setCal(null); const m0 = caso(grave, [it('noradrenalina', 0.05, 'continua')]);
E.setCal(cal); const m1 = caso(grave, [it('noradrenalina', 0.05, 'continua')]);
chk(m1 && m1.pCal != null && m1.pCal > 0 && m1.pCal < 1, 'con el archivo cargado hay probabilidad calibrada entre 0 y 1', m1 ? String(m1.pCal) : 'sin resultado');
chk(j.global.gamma < 1 ? m1.total <= m0.total + 1e-9 : true, 'gamma < 1 no sube el riesgo relativo de un shock séptico', `literatura ${m0.total.toFixed(2)} · calibrado ${m1.total.toFixed(2)} (γ ${j.global.gamma})`);
E.setCal(null); const m2 = caso(grave, [it('noradrenalina', 0.05, 'continua')]);
chk(Math.abs(m2.total - m0.total) < 1e-12 && m2.pCal == null, 'quitar la calibración devuelve el índice de literatura exacto', `${m0.total} = ${m2.total}`);
chk(!/subject_id|hadm_id|stay_id|charttime/.test(JSON.stringify(j)), 'el archivo no contiene identificadores ni filas', 'solo agregados');
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
