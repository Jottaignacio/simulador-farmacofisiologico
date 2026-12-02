'use strict';
/* Batería 17 — procedencia de las condiciones clínicas y explicación del rango de referencia de las fichas (v70–v71;
   reescrita desde su especificación en 1.0.0-rc.1, porque el script original no se conservó). Uso: node val/test_procedencia.js
   · las 54 condiciones declaran procedencia con una de tres etiquetas que no se mezclan: valor publicado (pub),
     criterio de clasificación (clas) o calibración del modelo (cal);
   · pub y clas nombran su fuente; cal lo dice sin disfrazarse de dato;
   · las condiciones prioritarias de la línea 3 llevan una explicación larga, no una línea;
   · toda ficha tiene rango de referencia, o lo tiene su metabolito, o apunta a una variable del monitor que existe (refX),
     o declara por qué no tiene (refN). */
const X = require('./ld.js')(['CONDS', 'CSRC', 'DB', 'P']);
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const ids = X.CONDS.map(c => c.id), S = X.CSRC;
chk(ids.every(id => S[id]), 'cada condición declara su procedencia', `${ids.filter(id => S[id]).length} de ${ids.length}`, 'todas');
chk(Object.keys(S).every(k => ids.includes(k)), 'no hay procedencias de condiciones que no existen', Object.keys(S).filter(k => !ids.includes(k)).join(', ') || 'ninguna', 'ninguna');
chk(Object.values(S).every(c => ['pub', 'clas', 'cal'].includes(c.t)), 'cada procedencia usa una de las tres etiquetas', [...new Set(Object.values(S).map(c => c.t))].join(', '), 'pub, clas, cal');
// una fuente se reconoce por un año de publicación, un DOI o el nombre de una guía o clasificación reconocida
const FUENTE = /(19|20)\d\d|doi|KDIGO|Sepsis-3|Child|GINA|GOLD|NYHA|Hunter|AASLD|ESC|ADA|OMS|WHO|Rumack|Prescott|ICRP|Janmahasatian/;
const sinFuente = Object.entries(S).filter(([, c]) => c.t !== 'cal' && !FUENTE.test(c.s)).map(([k]) => k);
chk(!sinFuente.length, 'las de valor publicado o de criterio nombran su fuente', sinFuente.join(', ') || 'todas', 'ninguna sin fuente');
const disfrazadas = Object.entries(S).filter(([, c]) => c.t === 'cal' && !/calibra/i.test(c.s)).map(([k]) => k);
chk(!disfrazadas.length, 'las de calibración lo dicen explícitamente', disfrazadas.join(', ') || 'todas', 'ninguna disfrazada de dato');
const PRIOR = ['erc', 'icfer', 'icfep', 'sepsis', 'cirr', 'hepa'];
const cortas = PRIOR.filter(k => !S[k] || S[k].s.length < 250).map(k => `${k} (${S[k] ? S[k].s.length : 0})`);
chk(!cortas.length, 'las condiciones prioritarias llevan una explicación larga', cortas.join(', ') || PRIOR.map(k => `${k} ${S[k].s.length}`).join(', '), '≥ 250 caracteres');
chk(Object.values(S).every(c => c.s && c.s.length >= 100), 'ninguna procedencia es una sola frase corta', Math.min(...Object.values(S).map(c => c.s.length)) + ' caracteres la más corta', '≥ 100');
// rango de referencia de las fichas
const sin = [], flojos = [], rotos = [];
for (const id in X.DB) { const f = X.DB[id];
  if (f.ref && f.ref.length) continue;
  if ((f.met || []).some(m => m.ref && m.ref.length)) continue;
  if (f.refX) { if (!f.refX.s || f.refX.s.length < 60 || !Array.isArray(f.refX.r) || f.refX.r[1] <= f.refX.r[0]) flojos.push(id + ' (refX)'); if (!X.P.some(v => v.id === f.refX.sig)) rotos.push(`${id} → ${f.refX.sig}`); continue; }
  if (f.refN) { if (f.refN.length < 60) flojos.push(id + ' (refN)'); continue; }
  sin.push(id); }
chk(!sin.length, 'ninguna ficha deja su rango de referencia sin explicar', sin.join(', ') || `las ${Object.keys(X.DB).length} explicadas`, 'ninguna muda');
chk(!flojos.length, 'cada explicación de rango dice algo: la variable y el rango en refX, el motivo en refN', flojos.join(', ') || 'todas con contenido', 'ninguna vacía');
chk(!rotos.length, 'las variables monitorizadas a las que apuntan las fichas existen', rotos.join(', ') || 'todas existen', 'ninguna rota');
const t = {}; Object.values(S).forEach(c => t[c.t] = (t[c.t] || 0) + 1);
console.log(`INFO  procedencia: ${t.pub || 0} valor publicado · ${t.clas || 0} criterio de clasificación · ${t.cal || 0} calibración del modelo`);
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
