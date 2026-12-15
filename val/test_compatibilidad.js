'use strict';
/* Batería 23 — tabla de compatibilidad EV (datos/compatibilidad.json) y su consulta (datos/compat.js). Uso: node val/test_compatibilidad.js
   · cada registro nombra dos fármacos de la biblioteca, un modo, un solvente, un resultado, una fuente y un nivel válidos;
   · los rangos de concentración son números positivos y ordenados;
   · cada par con registros tiene exactamente un veredicto, y cada veredicto tiene al menos un registro;
   · el veredicto respeta la regla conservadora: si hay registros incompatibles o variables no puede ser «compatible»,
     y si todos los registros que lo apoyan son de nivel C no puede ser «compatible» (debe ser «provisorio»);
   · las reglas de solvente concuerdan con la ficha de preparación del motor (PREP);
   · la consulta devuelve lo esperado en casos de referencia, y la falta de datos nunca da «compatible»;
   · las mezclas de 3 o más fármacos y las emulsiones lipídicas están bien formadas, y una vía con 3 o más fármacos
     que incluye una emulsión siempre alerta, aunque cada par sea compatible. */
const path = require('path');
const X = require('./ld.js')(['DRUGS', 'PREP']);
const D = require(path.join(__dirname, '..', 'datos', 'compatibilidad.json'));
const { compatEV, solventeEV, lineaEV } = require(path.join(__dirname, '..', 'datos', 'compat.js'));
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const ids = new Set(X.DRUGS.map(d => d.id));
const R = D.registros, V = D.veredictos;
const RES = ['compatible', 'incompatible', 'variable'], VER = ['compatible', 'incompatible', 'variable', 'provisorio'];
const FUENTE = /(19|20)\d\d|doi|PMID|PMC|Ficha|FDA|MHRA|Trissel/;
const lista = (xs) => xs.length ? xs.slice(0, 6).join('; ') + (xs.length > 6 ? ` … (+${xs.length - 6})` : '') : 'ninguno';
const key = (x) => [x.a, x.b].sort().join('+') + '·' + x.modo;

chk(R.length > 0 && V.length > 0, 'la tabla tiene registros y veredictos', `${R.length} registros, ${V.length} veredictos`, '> 0');
const noExiste = [...R, ...V].filter(x => !ids.has(x.a) || !ids.has(x.b) || x.a === x.b).map(x => `${x.a}+${x.b}`);
chk(!noExiste.length, 'cada par usa dos fármacos distintos de la biblioteca', lista(noExiste), 'ninguno fuera');
chk(R.every(x => D.modos_validos.includes(x.modo)) && V.every(x => D.modos_validos.includes(x.modo)), 'el modo es Y, matraz o línea', lista(R.filter(x => !D.modos_validos.includes(x.modo)).map(key)), 'todos válidos');
chk(R.every(x => D.solventes_validos.includes(x.solvente)), 'el solvente es uno de los declarados', lista(R.filter(x => !D.solventes_validos.includes(x.solvente)).map(key)), 'todos válidos');
chk(R.every(x => RES.includes(x.resultado)), 'el resultado de cada registro es válido', lista(R.filter(x => !RES.includes(x.resultado)).map(key)), 'todos válidos');
chk(V.every(x => VER.includes(x.veredicto) && x.recomendacion && x.recomendacion.length > 10), 'cada veredicto es válido y trae recomendación', lista(V.filter(x => !VER.includes(x.veredicto)).map(key)), 'todos válidos');
chk(V.every(x => x.aviso === undefined || (typeof x.aviso === 'string' && x.aviso.length > 10)), 'el aviso de un veredicto, si existe, es un texto', lista(V.filter(x => x.aviso !== undefined && !(typeof x.aviso === 'string' && x.aviso.length > 10)).map(key)), 'todos');
const sinFuente = R.filter(x => !x.fuente || !FUENTE.test(x.fuente)).map(key);
chk(!sinFuente.length, 'cada registro cita su fuente (año, DOI, PMID, ficha o agencia)', lista(sinFuente), 'ninguno sin fuente');
chk(R.every(x => ['A', 'B', 'C'].includes(x.nivel)), 'cada registro declara nivel A, B o C', lista(R.filter(x => !['A', 'B', 'C'].includes(x.nivel)).map(key)), 'todos');
chk(R.every(x => /^\d{4}-\d{2}$/.test(x.revisado)), 'cada registro tiene fecha de revisión AAAA-MM', lista(R.filter(x => !/^\d{4}-\d{2}$/.test(x.revisado)).map(key)), 'todos');
const rango = (r) => r === null || (Array.isArray(r) && r.length === 2 && r.every(v => typeof v === 'number' && v >= 0) && r[0] <= r[1]);
const malos = R.filter(x => !rango(x.concA) || !rango(x.concB)).map(key);
chk(!malos.length, 'los rangos de concentración son números ordenados', lista(malos), 'ninguno mal formado');
// un veredicto por par, y ningún veredicto sin registros
const kR = new Set(R.map(key)), cuentaV = {};
V.forEach(x => { cuentaV[key(x)] = (cuentaV[key(x)] || 0) + 1; });
const sinVer = [...kR].filter(k => !cuentaV[k]), dobles = Object.keys(cuentaV).filter(k => cuentaV[k] > 1), huerfanos = Object.keys(cuentaV).filter(k => !kR.has(k));
chk(!sinVer.length, 'cada par con registros tiene veredicto', lista(sinVer), 'todos');
chk(!dobles.length, 'ningún par tiene dos veredictos', lista(dobles), 'ninguno');
chk(!huerfanos.length, 'ningún veredicto queda sin registros que lo respalden', lista(huerfanos), 'ninguno');
// regla conservadora
const optimistas = V.filter(v => v.veredicto === 'compatible' && R.filter(r => key(r) === key(v)).some(r => r.resultado !== 'compatible')).map(key);
chk(!optimistas.length, 'si algún registro es incompatible o variable, el veredicto no es «compatible»', lista(optimistas), 'ninguno');
const soloC = V.filter(v => v.veredicto === 'compatible' && R.filter(r => key(r) === key(v)).every(r => r.nivel === 'C')).map(key);
chk(!soloC.length, 'un «compatible» apoyado solo en nivel C se rotula «provisorio»', lista(soloC), 'ninguno');
// solventes contra la ficha de preparación del motor
const S = D.solventes || [];
const choque = S.filter(s => { const p = X.PREP[s.farmaco]; return p && p.dil && s.incompatibles.some(z => p.dil.includes(z)); }).map(s => s.farmaco);
chk(!choque.length, 'un solvente incompatible no figura como diluyente permitido en PREP', lista(choque), 'ninguno');
const onlySF = Object.keys(X.PREP).filter(k => X.PREP[k].onlySF);
chk(onlySF.every(k => S.some(s => s.farmaco === k && s.incompatibles.includes('SG5'))), 'los fármacos «solo SF» del motor tienen su regla de solvente', lista(onlySF.filter(k => !S.some(s => s.farmaco === k))), 'todos');
// consulta: casos de referencia
const q1 = compatEV(D, 'vancomicina', 'piptazo', { modo: 'Y', solvente: 'SF', concA: 5, concB: 45 });
chk(q1.veredicto === 'variable' && q1.alerta, 'vancomicina 5 + pip-tazo 45 mg/mL en SF: par variable, con alerta', `${q1.veredicto} / ${q1.condicion}`, 'variable, alerta');
const q2 = compatEV(D, 'piptazo', 'vancomicina', { modo: 'Y', solvente: 'SG5', concA: 90, concB: 4 });
chk(q2.condicion === 'incompatible', 'el orden del par no cambia la respuesta (pip-tazo 90 + vancomicina 4 en SG 5 %)', q2.condicion, 'incompatible');
const q3 = compatEV(D, 'furosemida', 'midazolam', { modo: 'Y' });
chk(q3.veredicto === 'incompatible' && q3.alerta, 'furosemida + midazolam: incompatible', q3.veredicto, 'incompatible');
const q4 = compatEV(D, 'vancomicina', 'meropenem', { modo: 'Y' });
chk(q4.veredicto === 'provisorio' && q4.alerta, 'vancomicina + meropenem (solo nivel C): provisorio, con alerta', q4.veredicto, 'provisorio');
const q5 = compatEV(D, 'ondansetron', 'kcl', { modo: 'Y' });
chk(q5.veredicto === 'sin_datos' && q5.alerta, 'un par sin datos nunca sale «compatible»', q5.veredicto, 'sin_datos, alerta');
const q6 = compatEV(D, 'noradrenalina', 'insulina', { modo: 'Y', solvente: 'SG5', concA: 0.08 });
const q7 = compatEV(D, 'noradrenalina', 'insulina', { modo: 'Y', solvente: 'SG5', concA: 0.032 });
chk(q6.condicion === 'incompatible' && q7.condicion === 'compatible' && q7.alerta, 'noradrenalina + insulina cambia con la concentración y el par sigue alertando', `0,08 → ${q6.condicion}; 0,032 → ${q7.condicion}`, 'incompatible; compatible con alerta de par variable');
const q8 = compatEV(D, 'vancomicina', 'heparina', { modo: 'Y', concA: 7, concB: 100 });
chk(q8.condicion === 'sin_datos' && q8.alerta, 'una concentración fuera de todo registro da «sin datos»', q8.condicion, 'sin_datos');
chk(!!solventeEV(D, 'fenitoina', 'SG5') && !solventeEV(D, 'fenitoina', 'SF'), 'fenitoína: SG 5 % incompatible, SF permitido', 'regla de solvente', 'SG5 sí, SF no');
// mezclas de 3 o más fármacos y emulsiones lipídicas
const M = D.mezclas || [], E = D.emulsiones || [];
const kM = (m) => m.farmacos.concat(m.otros || []).join('+');
const mMal = M.filter(m => !Array.isArray(m.farmacos) || m.farmacos.length + (m.otros || []).length < 3 || m.farmacos.some(f => !ids.has(f)) || new Set(m.farmacos).size !== m.farmacos.length
  || !D.modos_validos.includes(m.modo) || !D.solventes_validos.includes(m.solvente) || !RES.includes(m.resultado) || !FUENTE.test(m.fuente || '') || !['A', 'B', 'C'].includes(m.nivel)
  || !/^\d{4}-\d{2}$/.test(m.revisado) || (m.horas !== undefined && !(typeof m.horas === 'number' && m.horas > 0))).map(kM);
chk(!mMal.length, 'cada mezcla tiene 3 o más fármacos, los de la biblioteca existen, y trae modo, resultado, fuente, nivel y fecha', lista(mMal), 'ninguna mal formada');
chk(E.every(e => ids.has(e.farmaco) && FUENTE.test(e.fuente || '') && e.nota), 'cada emulsión lipídica es un fármaco de la biblioteca con fuente', lista(E.filter(e => !ids.has(e.farmaco)).map(e => e.farmaco)), 'todas');
const l1 = lineaEV(D, ['propofol', 'midazolam', 'morfina'], { modo: 'Y' });
const parOK = ['midazolam', 'morfina'].every(f => compatEV(D, 'propofol', f, { modo: 'Y' }).veredicto === 'compatible');
chk(parOK && l1.alerta && !!l1.emulsion && l1.mezclas.some(m => m.resultado === 'incompatible'), 'propofol + midazolam + morfina en una vía alerta aunque cada par con propofol sea compatible', `pares con propofol ${parOK ? 'compatibles' : 'no compatibles'}; emulsión ${l1.emulsion ? 'sí' : 'no'}; mezclas ${l1.mezclas.length}`, 'alerta, emulsión y mezcla incompatible');
const l2 = lineaEV(D, ['propofol', 'midazolam'], { modo: 'Y' });
chk(!l2.emulsion && !l2.alerta, 'propofol + midazolam solos: sin aviso de emulsión ni alerta', `emulsión ${l2.emulsion ? 'sí' : 'no'}, alerta ${l2.alerta}`, 'sin aviso');
const l3 = lineaEV(D, ['propofol', 'dexmedetomidina', 'insulina'], { modo: 'Y' });
chk(l3.alerta && !!l3.emulsion, 'una emulsión con otros 2 fármacos sin mezcla estudiada igual alerta', `emulsión ${l3.emulsion ? 'sí' : 'no'}`, 'alerta');
const q9 = compatEV(D, 'propofol', 'fentanilo', { modo: 'matraz' });
chk(q9.veredicto === 'provisorio' && q9.alerta, 'propofol + fentanilo (solo dato indirecto de 1996): provisorio', q9.veredicto, 'provisorio');
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'con fallas' : 'aprobada'}`);
process.exit(bad ? 1 : 0);
