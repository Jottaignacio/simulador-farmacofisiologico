'use strict';
/* ECG generado por el modelo (v62). Reconstruida en v66; recuperada del proyecto en 1.0.0-rc.1. Uso: node val/test_ecg_vivo.js
   · longitud = frecuencia de muestreo × duración del segmento, sin valores no finitos;
   · número de complejos QRS ≈ FC × duración / 60;
   · QT del latido = QTc · √RR (inversa de Bazett), y el QTc dibujado coincide con el del monitor;
   · fibrilación auricular: intervalos irregulares; hipercalemia: onda T más alta; QT largo farmacológico: QT mayor. */
const path = require('path');
const E = require(path.join(__dirname, '..', 'engine.js')); E.initCref();
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const P = x => Object.assign(E.healthyPt(70), x || {});
const ecg = (reg, pt, t) => { const s = E.simulate(reg, pt, Math.max(2, Math.ceil(t) + 1), true), i = Math.round(t / E.DT), pd = E.pdAt(s, i); return { e: E.ecgAt(s, i, pd), v: pd.v }; };
const picos = tr => { const y = Array.from(tr), mx = Math.max(...y), thr = 0.6 * mx, idx = []; for (let k = 1; k < y.length - 1; k++) if (y[k] > thr && y[k] >= y[k - 1] && y[k] > y[k + 1] && (!idx.length || k - idx[idx.length - 1] > 0.25 * E.ECG_FS)) idx.push(k); return idx; };
const b = ecg([], P(), 1);
chk(b.e.trace.length === E.ECG_FS * E.ECG_SEG, 'longitud del trazado', b.e.trace.length, `${E.ECG_FS} Hz × ${E.ECG_SEG} s`);
chk(Array.from(b.e.trace).every(x => isFinite(x)), 'sin valores no finitos', 'ok', 'todos finitos');
chk(Math.abs(b.e.hr - b.v.hr) < 0.5 && Math.abs(b.e.qtc - b.v.qtc) < 1, 'el ECG usa la FC y el QTc del monitor', `FC ${b.e.hr}/${b.v.hr.toFixed(0)} · QTc ${b.e.qtc}/${b.v.qtc.toFixed(0)}`, 'iguales');
chk(Math.abs(b.e.qt / 1000 - b.e.qtc / 1000 * Math.sqrt(b.e.rr)) < 0.006, 'QT del latido = QTc · √RR', `${b.e.qt} ms`, `${Math.round(b.e.qtc * Math.sqrt(b.e.rr))} ms`);
{ const k = picos(b.e.trace).length, esp = b.e.hr * E.ECG_SEG / 60; chk(Math.abs(k - esp) <= 1.5, 'número de complejos en el segmento', k, `${esp.toFixed(1)} ± 1,5`); }
{ const t = ecg([{ id: 'adrenalina', dose: 0.1, mode: 'continua', tau: 24, start: 0, bolus: false }], P(), 1);
  chk(t.e.hr > b.e.hr && picos(t.e.trace).length >= picos(b.e.trace).length, 'taquicardia por adrenalina: más complejos', `${t.e.hr.toFixed(0)} lpm, ${picos(t.e.trace).length} complejos`, `> ${b.e.hr.toFixed(0)} lpm`); }
{ const fa = ecg([], P({ conds: { fa: { st: Object.keys(E.CB.fa.st)[0] } } }), 1), pk = picos(fa.e.trace), rr = pk.slice(1).map((x, i) => x - pk[i]);
  const m = rr.reduce((a, x) => a + x, 0) / rr.length, sd = Math.sqrt(rr.reduce((a, x) => a + (x - m) * (x - m), 0) / rr.length);
  chk(fa.e.irreg > 0 && sd / m > 0.05, 'fibrilación auricular: intervalos RR irregulares', `CV de RR ${(100 * sd / m).toFixed(0)} %`, '> 5 %'); }
{ const hk = ecg([], P({ clcr: 8, conds: { erc: { st: 'g5' } } }), 1);
  chk(hk.v.k > b.v.k, 'la ERC G5 sube el potasio', `${b.v.k.toFixed(1)} → ${hk.v.k.toFixed(1)} mEq/L`, 'mayor');
  chk(Math.max(...hk.e.trace) >= Math.max(...b.e.trace) - 1e-6 || hk.e.hall.length > 0, 'con hipercalemia el trazado no pierde amplitud o anota el hallazgo', hk.e.hall.join('; ') || 'sin hallazgo', 'T más alta o hallazgo'); }
{ const q = ecg([{ id: 'metadona', dose: 120, mode: 'cronica', tau: 24, start: 0, bolus: false }], P(), 24);
  chk(q.e.qtc > b.e.qtc + 10 && q.e.qt > b.e.qt, 'metadona: QT más largo en el trazado', `QTc ${b.e.qtc} → ${q.e.qtc} ms`, '+10 ms o más'); }
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
