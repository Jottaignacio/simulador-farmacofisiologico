'use strict';
/* Efectos ajenos a la diana principal (v64): por tiempo de exposición y por concentración alcanzada.
   Reconstruida en v66 desde la «Revisión de reacciones adversas fuera del mecanismo principal (v64)»; recuperada del
   proyecto en 1.0.0-rc.1. Uso: node val/test_expo.js
   Comprueba curso temporal, dirección y factores del paciente; no fija las magnitudes exactas del modelo. */
const path = require('path');
const E = require(path.join(__dirname, '..', 'engine.js')); E.initCref();
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const it = (id, dose, mode, tau, x) => Object.assign({ id, dose, mode, tau: tau || 24, start: 0, bolus: false }, x || {});
const P = x => Object.assign(E.healthyPt(70), x || {});
const sim = (reg, pt, H) => E.simulate(reg, pt, H, true);
const v = (s, t, k) => E.pdAt(s, Math.min(s.N - 1, Math.round(t / E.DT))).v[k];
const maxOver = (s, k, key) => { let m = -1e9; for (let i = 0; i < s.N; i += 2) m = Math.max(m, key ? (E.pdAt(s, i).a[k] || 0) : E.pdAt(s, i).v[k]); return m; };
const f1 = x => (+x).toFixed(1);
// 1. trombocitopenia inducida por heparina (Cuker 2018): ventana de 5 a 10 días, sin caída de la agregación
{ const u = sim([it('heparina', 18, 'continua')], P(), 14 * 24), l = sim([it('enoxaparina', 80, 'repetida', 12)], P(), 14 * 24);
  const p0 = v(u, 24, 'pltc'), p4 = v(u, 96, 'pltc'), p10 = v(u, 240, 'pltc');
  chk(p4 > 150, 'HNF: sin trombocitopenia antes del día 5', `${f1(p4)} ×10⁹/L a las 96 h`, '> 150');
  chk(p10 < 0.6 * p0, 'HNF: el recuento cae más de 40 % hacia el día 10', `${f1(p0)} → ${f1(p10)}`, '< 60 % del inicial');
  chk(v(l, 240, 'pltc') > p10 + 50, 'la enoxaparina da bastante menos trombocitopenia que la no fraccionada', `${f1(v(l, 240, 'pltc'))} frente a ${f1(p10)}`, 'mayor recuento');
  chk(Math.abs(v(u, 240, 'plt') - v(u, 24, 'plt')) < 5, 'la HIT no baja la agregación plaquetaria (trombosis, no sangrado)', `${f1(v(u, 24, 'plt'))} → ${f1(v(u, 240, 'plt'))} %`, 'sin cambio'); }
// 2. síndrome por infusión de propofol (Hemphill 2019): sostenido sobre 4 mg/kg/h, se arma después de horas a días
{ const a = sim([it('propofol', 6, 'continua')], P(), 120), b = sim([it('propofol', 2, 'continua')], P(), 120);
  chk(v(a, 96, 'lact') > v(a, 24, 'lact') + 1, 'propofol 6 mg/kg/h: el lactato sigue subiendo después del primer día', `${f1(v(a, 24, 'lact'))} → ${f1(v(a, 96, 'lact'))} mmol/L`, '+1 o más');
  chk(v(b, 96, 'lact') < 1.5, 'propofol 2 mg/kg/h: sin acidosis láctica a 4 días', f1(v(b, 96, 'lact')) + ' mmol/L', '< 1,5'); }
// 3. supresión del eje hipotálamo–hipófisis–suprarrenal (Broersen 2015): el déficit aparece al retirar el corticoide
{ const s = sim([it('prednisona', 40, 'repetida', 24, { end: 168 })], P(), 14 * 24);
  const d = t => s.ex && s.ex.hpaDef ? s.ex.hpaDef[Math.round(t / E.DT)] : NaN;
  chk(d(160) < 0.02, 'prednisona 40 mg/día: sin déficit suprarrenal mientras se administra', d(160).toFixed(2), '≈ 0');
  chk(d(240) > 0.1, 'el déficit se expresa al retirarla', d(240).toFixed(2), '> 0,1');
  chk(v(s, 166, 'cort') < 80, 'la reserva corticosuprarrenal baja durante el tratamiento', f1(v(s, 166, 'cort')) + ' %', '< 80'); }
// 4. tos por bradicinina (Bezalel 2015): días para aparecer, efecto de clase y casi sin relación con la dosis; no con ARA II
{ const e10 = sim([it('enalapril', 10, 'cronica', 24)], P(), 14 * 24), e40 = sim([it('enalapril', 40, 'cronica', 24)], P(), 14 * 24), lo = sim([it('losartan', 50, 'cronica', 24)], P(), 14 * 24);
  const c10 = v(e10, 330, 'cough'), c40 = v(e40, 330, 'cough');
  chk(c10 > 3, 'enalapril: aparece la tos', f1(c10) + ' /100', '> 3');
  chk(c40 / c10 < 1.35, 'cuadruplicar la dosis cambia poco la probabilidad (efecto saturable de clase)', `${f1(c10)} → ${f1(c40)}`, 'menos de ×1,35');
  chk(v(lo, 330, 'cough') < 0.5, 'losartán no produce tos por bradicinina', f1(v(lo, 330, 'cough')), '≈ 0'); }
// 5. reacción por infusión de vancomicina (MRGPRX2; Zhu 2022): depende de la velocidad
{ const a = sim([it('vancomicina', 1000, 'unica', 24, { dur: 60 })], P(), 3), b = sim([it('vancomicina', 1000, 'unica', 24, { dur: 10 })], P(), 3);
  const ha = maxOver(a, 'histR'), hb = maxOver(b, 'histR');
  chk(hb > ha * 1.5, 'vancomicina 1 g: en 10 min libera bastante más histamina que en 60 min', `${f1(ha)} → ${f1(hb)}`, 'al menos ×1,5'); }
// 6. bloqueo neuromuscular por aminoglucósidos: depende de la concentración
{ const a = sim([it('gentamicina', 350, 'unica', 24, { dur: 30 })], P(), 4), b = sim([it('gentamicina', 1400, 'unica', 24, { dur: 5 })], P(), 4);
  const ta = Math.min(...[0.5, 1, 2].map(t => v(a, t, 'tone'))), tb = Math.min(...[0.1, 0.3, 1].map(t => v(b, t, 'tone')));
  chk(ta > 90, 'gentamicina 5 mg/kg en 30 min: tono muscular conservado', f1(ta) + ' %', '> 90');
  chk(tb < ta - 5, 'una concentración cuatro veces mayor baja el tono muscular', `${f1(ta)} → ${f1(tb)} %`, 'menor'); }
// 7. ototoxicidad de la furosemida (Mariano 2019): sube con la concentración alcanzada
{ const o = d => maxOver(sim([it('furosemida', d, 'unica')], P(), 4), 'oto');
  const o40 = o(40), o250 = o(250), o1000 = o(1000);
  chk(o40 < 20, 'furosemida 40 mg EV: riesgo de ototoxicidad bajo el umbral de alerta', f1(o40) + ' /100', '< 20');
  chk(o40 <= o250 && o250 < o1000, 'el riesgo crece con la dosis en bolo', `${f1(o40)} / ${f1(o250)} / ${f1(o1000)}`, 'creciente'); }
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
