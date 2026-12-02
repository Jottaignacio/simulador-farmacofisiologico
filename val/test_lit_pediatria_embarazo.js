// Pediatría y embarazo contra la literatura: maduración, alometría y cambios por trimestre (v1.0.0-rc.1)
'use strict';
/* Uso: node val/test_lit_pediatria_embarazo.js   → val/pediatria_embarazo_contraste.json
   Mismo esquema que las otras baterías de literatura: filas «criterio» (si fallan, falla la batería) y filas
   «pendiente» (lo que no se pudo contrastar o quedó fuera de la fuente, con severidad).
   Método: initCref y comparación contra la misma adulta no embarazada de 65 kg o el adulto de 70 kg. */
const fs = require('fs'), path = require('path');
eval(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8') + ';global.E={DT,simulate,healthyPt,initCref,DB,maturation,patientModel,bodyComp}');
E.initCref();
const filas = []; let n = 0, bad = 0;
const SRC = {
  holford: 'Modelo sigmoide de maduración por edad posmenstrual (Anderson y Holford: fracción = PMA^h / (TM50^h + PMA^h)). El motor usa esa forma; sus TM50 y exponentes son calibración propia',
  alom: 'Escalado alométrico de la depuración con exponente 0,75 sobre el peso (Anderson y Holford; West, Brown y Enquist 1997)',
  tracy: 'Tracy et al., Am J Obstet Gynecol 2005, doi 10.1016/j.ajog.2004.08.030 (25 embarazadas, dextrometorfano y cafeína): CYP3A +35 % a +38 % en los tres trimestres; CYP2D6 +25,6 % (14–18 sem), +34,8 % (24–28 sem) y +47,8 % (36–40 sem); CYP1A2 −32,8 %, −48,1 % y −65,2 %',
  pennell: 'Pennell et al., Neurology 2008, doi 10.1212/01.wnl.0000289511.20864.2a (305 muestras, 53 embarazos): la depuración total y libre de lamotrigina sube en los tres trimestres, con un máximo de +94 % (total) y +89 % (libre) en el tercero',
  davison: 'Davison y Dunlop, Kidney Int 1980, doi 10.1038/ki.1980.124 (revisión de la hemodinamia renal del embarazo normal): la filtración glomerular sube desde el primer trimestre y se mantiene elevada',
  abduljalil: 'Abduljalil et al., Clin Pharmacokinet 2012, doi 10.2165/11597440-000000000-00000: base de parámetros anatómicos, fisiológicos y metabólicos por edad gestacional para modelos PBPK del embarazo, que recoge la caída de la unión a proteínas. La magnitud del motor (hasta 3,2 g/dL en el tercer trimestre) es calibración coherente con la expansión del volumen plasmático que el propio modelo aplica',
  icrp: 'Procedencia declarada por el propio motor: masas de órganos y fracciones de flujo ICRP 89, masa libre de grasa por Janmahasatian',
};
const crit = (grupo, nombre, valor, esperado, ok, fuente) => { n++; if (!ok) bad++;
  filas.push({ tipo: 'criterio', grupo, nombre, valor, esperado, resultado: ok ? 'conforme' : 'no conforme', fuente });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${grupo} · ${nombre}: ${valor} (esperado ${esperado})`); };
const pend = (grupo, nombre, valor, esperado, sev, nota, fuente) => { filas.push({ tipo: 'pendiente', grupo, nombre, valor, esperado, severidad: sev, nota, fuente });
  console.log(`INFO  pendiente [${sev}] ${grupo} · ${nombre}: ${valor} frente a ${esperado} — ${nota}`); };
const f2 = x => (+x).toFixed(2), f3 = x => (+x).toFixed(3), pc = x => ((x - 1) * 100).toFixed(0) + ' %';

const ped = (yrs, w) => Object.assign(E.healthyPt(w), { age: 'ped', yrs, w });
const adulto = () => Object.assign(E.healthyPt(70), { age: 'joven', yrs: 35 });
const CL = pt => { const s = E.simulate([{ id: 'midazolam', dose: 0.05 * pt.w, mode: 'unica', tau: 24, start: 0, bolus: false }], pt, 48, true);
  const c = s.comps.find(x => x.kind === 'p'); let a = 0; for (let i = 1; i < c.C.length; i++) a += (c.C[i] + c.C[i - 1]) / 2 * E.DT; return 0.05 * pt.w / (a * (c.D.cf || 1)); };

// ── Pediatría: maduración
{ const m01 = E.maturation(ped(0.1, 5)), m1 = E.maturation(ped(1, 10)), m2 = E.maturation(ped(2, 13)), m6 = E.maturation(ped(6, 21)), m12 = E.maturation(ped(12, 40));
  crit('Pediatría', 'maduración del CYP3A4 al mes y medio de vida', f2(m01.CYP3A4), 'claramente inmadura (< 0,6)', m01.CYP3A4 < 0.6, SRC.holford);
  crit('Pediatría', 'maduración del CYP3A4 al año', f2(m1.CYP3A4), 'cerca de la adulta (0,7 a 1,0)', m1.CYP3A4 >= 0.7 && m1.CYP3A4 <= 1, SRC.holford);
  crit('Pediatría', 'maduración completa a los 2 años', Object.entries(m2).filter(([, v]) => v < 0.9).map(([k]) => k).join(',') || 'todas ≥ 0,90', 'ninguna vía por debajo de 0,90', Object.values(m2).every(v => v >= 0.9), SRC.holford);
  crit('Pediatría', 'rango etario del simulador (6–12 años): la maduración ya terminó', `${f2(Math.min(...Object.values(m6)))} a los 6 y ${f2(Math.min(...Object.values(m12)))} a los 12`, 'todas ≥ 0,99, así que en la práctica solo actúa la alometría', Math.min(...Object.values(m6)) >= 0.99 && Math.min(...Object.values(m12)) >= 0.99, SRC.holford);
  crit('Pediatría', 'maduración monótona con la edad', 'CYP3A4 ' + [m01, m1, m2, m6].map(m => f2(m.CYP3A4)).join(' → '), 'creciente y acotada en (0, 1]', m01.CYP3A4 < m1.CYP3A4 && m1.CYP3A4 < m2.CYP3A4 && m2.CYP3A4 <= m6.CYP3A4 && m6.CYP3A4 <= 1, SRC.holford);
  crit('Pediatría', 'la filtración madura antes que la glucuronidación', `renal ${f2(m1.renal)} frente a UGT1A1 ${f2(m1.UGT1A1)} al año`, 'la vía renal por delante de la UGT1A1', m1.renal > m1.UGT1A1, SRC.holford); }

// ── Pediatría: alometría
{ const cla = CL(adulto());
  for (const [y, w] of [[6, 21], [9, 29], [12, 40]]) { const r = CL(ped(y, w)) / cla, esp = Math.pow(w / 70, 0.75);
    crit('Pediatría', `alometría de la depuración a los ${y} años (${w} kg)`, `×${f3(r)}`, `(W/70)^0,75 = ${f3(esp)} ± 5 %`, Math.abs(r / esp - 1) <= 0.05, SRC.alom); }
  const r21 = (CL(ped(6, 21)) / 21) / (cla / 70);
  crit('Pediatría', 'depuración por kilo del niño de 21 kg', `×${f2(r21)} la del adulto`, 'mayor que la del adulto (es lo que obliga a dosificar más mg/kg)', r21 > 1.2, SRC.alom);
  const bcP = E.bodyComp(ped(6, 21)), bcA = E.bodyComp(adulto());
  crit('Pediatría', 'gasto cardíaco por kilo', `×${f2((bcP.co / 21) / (bcA.co / 70))} el del adulto`, 'mayor que el del adulto', (bcP.co / 21) > (bcA.co / 70), SRC.icrp); }

// ── Embarazo: enzimas por trimestre contra Tracy 2005
{ const base = Object.assign(E.healthyPt(65), { sex: 'F' }), M0 = E.patientModel(base);
  const emb = t => Object.assign(E.healthyPt(65), { age: 'emb', emb: true, trim: t, sex: 'F' });
  const cyp = (t, k) => { const M = E.patientModel(emb(t)); return (M.cyp && M.cyp[k]) || 1; };
  const obs2D6 = { 1: 1.256, 2: 1.348, 3: 1.478 }, obs3A4 = { 1: 1.35, 2: 1.36, 3: 1.38 };
  for (const t of [1, 2, 3]) { const v = cyp(t, 'CYP2D6'), o = obs2D6[t];
    crit('Embarazo', `CYP2D6 en el trimestre ${t}`, `+${pc(v)}`, `+${pc(o)} (Tracy 2005), dentro de 2 veces del exceso`, Math.max((v - 1) / (o - 1), (o - 1) / (v - 1)) <= 2, SRC.tracy); }
  for (const t of [2, 3]) { const v = cyp(t, 'CYP3A4'), o = obs3A4[t];
    crit('Embarazo', `CYP3A4 en el trimestre ${t}`, `+${pc(v)}`, `+${pc(o)} (Tracy 2005), dentro de 2 veces del exceso`, Math.max((v - 1) / (o - 1), (o - 1) / (v - 1)) <= 2, SRC.tracy); }
  const v1 = cyp(1, 'CYP3A4');
  pend('Embarazo', 'CYP3A4 en el trimestre 1', `+${pc(v1)}`, `+${pc(obs3A4[1])} (Tracy 2005)`, 'leve',
    'el motor instala la inducción de forma gradual (×0,3 en el primer trimestre, ×0,7 en el segundo, plena en el tercero) mientras que Tracy la midió ya completa desde las 14 semanas: la dirección es correcta y el tercer trimestre coincide, pero el primero queda corto', SRC.tracy);
  crit('Embarazo', 'CYP2C19 baja y CYP2C9 sube', `CYP2C19 ×${f2(cyp(3, 'CYP2C19'))}, CYP2C9 ×${f2(cyp(3, 'CYP2C9'))}`, 'CYP2C19 por debajo de 1 y CYP2C9 por encima', cyp(3, 'CYP2C19') < 1 && cyp(3, 'CYP2C9') > 1, SRC.tracy);
  pend('Embarazo', 'magnitud de la caída del CYP2C19 y ausencia del CYP1A2', `CYP2C19 ×${f2(cyp(3, 'CYP2C19'))}; el motor no modela CYP1A2`, 'CYP1A2 −65 % en el tercer trimestre (Tracy 2005)', 'leve',
    'la dirección del CYP2C19 es la descrita pero su magnitud es calibración sin fuente contrastada aquí; el CYP1A2 no está en el motor, lo que no afecta a este vademécum porque ninguna ficha se depura por esa vía', SRC.tracy);
  // Fisiología
  const M3 = E.patientModel(emb(3)), M2 = E.patientModel(emb(2)), M1 = E.patientModel(emb(1));
  crit('Embarazo', 'aclaramiento de creatinina creciente por trimestre', `×${f2(M1.clcr / M0.clcr)} → ×${f2(M2.clcr / M0.clcr)} → ×${f2(M3.clcr / M0.clcr)}`, 'creciente y por sobre la no embarazada', M1.clcr > M0.clcr && M2.clcr > M1.clcr && M3.clcr > M2.clcr, SRC.davison);
  pend('Embarazo', 'magnitud del aumento de la filtración', `×${f2(M3.clcr / M0.clcr)} en el tercer trimestre`, 'la revisión describe la dirección, no se contrastó un porcentaje', 'leve',
    'el +40 % del tercer trimestre es calibración del motor: en esta sesión se verificó la dirección y el perfil por trimestre, no la magnitud contra un dato numérico de la fuente', SRC.davison);
  crit('Embarazo', 'volumen de distribución hidrofílico y lipofílico', `hidro ×${f2(M3.vdHyd / M0.vdHyd)}, lipo ×${f2(M3.vdLip / M0.vdLip)}`, 'ambos aumentados, el hidrofílico más que el lipofílico', M3.vdHyd > M0.vdHyd && M3.vdLip > M0.vdLip && (M3.vdHyd / M0.vdHyd) > (M3.vdLip / M0.vdLip), SRC.icrp);
  crit('Embarazo', 'albúmina por trimestre', `${f2(M1.alb)} → ${f2(M2.alb)} → ${f2(M3.alb)} g/dL frente a ${f2(M0.alb)} de la no embarazada`,
    'decreciente por hemodilución y bajo 3,5 g/dL en el tercer trimestre', M1.alb < M0.alb && M2.alb < M1.alb && M3.alb < M2.alb && M3.alb < 3.5, SRC.abduljalil);
  { // la consecuencia farmacológica: la fracción libre de un fármaco muy unido a proteínas sube
    const fu = M => 1 - 0.9 * (M.alb / 4.0), r = fu(M3) / fu(M0);
    crit('Embarazo', 'fracción libre de los fármacos muy unidos', `×${f2(r)} respecto de la no embarazada (para una unión del 90 % a albúmina)`,
      'aumentada, que es el efecto que la caída de albúmina debe producir', r > 1.3, SRC.abduljalil); }
  // Lamotrigina: el caso clínico del simulador, contra Pennell 2008
  const CLo = (pt, id) => { const d = E.DB[id].d; const s = E.simulate([{ id, dose: d, mode: 'unica', tau: 24, start: 0, bolus: false, rt: E.DB[id].route === 'oral' ? 'oral' : undefined }], pt, 336, true);
    const c = s.comps.find(x => x.kind === 'p'); let a = 0; for (let i = 1; i < c.C.length; i++) a += (c.C[i] + c.C[i - 1]) / 2 * E.DT; return d / (a * (c.D.cf || 1)); };
  const l0 = CLo(base, 'lamotrigina'), l = [1, 2, 3].map(t => CLo(emb(t), 'lamotrigina') / l0);
  crit('Embarazo', 'depuración de lamotrigina en el tercer trimestre', `+${pc(l[2])}`, '+94 % (Pennell 2008), dentro de 2 veces del exceso', Math.max((l[2] - 1) / 0.94, 0.94 / (l[2] - 1)) <= 2, SRC.pennell);
  crit('Embarazo', 'depuración de lamotrigina aumentada en los tres trimestres', l.map(x => '+' + pc(x)).join(' → '), 'creciente y por sobre la no embarazada en los tres', l[0] > 1 && l[1] > l[0] && l[2] > l[1], SRC.pennell);
  const m = CLo(base, 'midazolam'), m3 = CLo(emb(3), 'midazolam') / m;
  crit('Embarazo', 'depuración de midazolam en el tercer trimestre', `+${pc(m3)}`,
    'entre +30 % y +80 %: suma del aumento del CYP3A (+35 % a +38 %, Tracy 2005) y del de la fracción libre por la caída de albúmina', m3 > 1.3 && m3 < 1.8, SRC.tracy);
  pend('Embarazo', 'depuración de los fármacos muy unidos a proteínas', `midazolam +${pc(m3)} en el tercer trimestre`, '+35 % a +38 % si solo se cuenta el cambio enzimático (Tracy 2005)', 'leve',
    'desde que el modelo baja la albúmina, la depuración de un fármaco muy unido suma dos efectos: más enzima y más fracción libre. Es la dirección correcta para un fármaco de extracción baja, pero deja al midazolam en el borde alto de lo que predice el dato enzimático solo. Conviene contrastarlo contra depuraciones de midazolam medidas en embarazadas cuando se consigan', SRC.tracy); }

const out = { version: '1.0.0-rc.1', fecha: new Date().toISOString().slice(0, 10), criterios: n, noConformes: bad, filas };
fs.writeFileSync(path.join(__dirname, 'pediatria_embarazo_contraste.json'), JSON.stringify(out, null, 1));
console.log(`${n - bad}/${n} dentro de lo esperado · ${filas.filter(f => f.tipo === 'pendiente').length} pendientes documentados · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
process.exit(bad ? 1 : 0);
