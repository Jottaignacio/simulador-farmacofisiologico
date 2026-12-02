'use strict';
/* Batería 18 — cableado de las dianas a las variables monitorizadas (v71; reescrita desde su especificación en 1.0.0-rc.1).
   Uso: node val/test_cableado.js
   El motor conecta 68 variables («drives») con 90 dianas a través de 405 enlaces. Cada diana declara `up` (actividad neta
   positiva: agonismo) y `dn` (negativa: antagonismo o agonismo inverso). Un error de signo aquí no lo ve ninguna otra
   batería: la farmacocinética y la ocupación siguen bien y solo el efecto sale al revés. Se comprueba:
   1. ningún enlace apunta a una variable que no existe; 2. toda variable declarada tiene algo que la mueve;
   3. `up` y `dn` empujan cada variable en direcciones opuestas, salvo excepción justificada;
   4. las direcciones de pares de farmacología clásica son las de los libros; 5. la convención del umbral convulsivo;
   6. las dianas que nombran las fichas existen. */
const fs = require('fs'), path = require('path');
const X = require('./ld.js')(['DRIVES', 'TG', 'DB']);
const src = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const { DRIVES, TG } = X;
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const D = new Set(DRIVES);
// 1
const fuera = []; let enl = 0;
for (const [t, v] of Object.entries(TG)) for (const s of ['up', 'dn']) for (const k in (v[s] || {})) { enl++; if (!D.has(k)) fuera.push(`${t}.${s}.${k}`); }
chk(!fuera.length, `los ${enl} enlaces apuntan a variables que existen`, fuera.slice(0, 5).join(', ') || 'todos', 'ninguno roto');
// 2 — una variable se mueve si alguna diana la nombra o si el motor la escribe directamente (dd.k o add('k', …))
const quietas = DRIVES.filter(k => !Object.values(TG).some(v => (v.up && k in v.up) || (v.dn && k in v.dn)) &&
  !(new RegExp(`\\bdd\\.${k}(\\b|Abs\\b)`).test(src) || new RegExp(`\\badd\\('${k}'`).test(src)));
chk(!quietas.length, `las ${DRIVES.length} variables declaradas tienen algo que las mueve`, quietas.join(', ') || 'todas', 'ninguna inmóvil');
// 3 — excepciones justificadas
const EXC = { 'M.rass': 'el agonismo muscarínico central y el síndrome anticolinérgico central deprimen ambos la conciencia (el segundo con delirio)' };
const igual = [];
for (const [t, v] of Object.entries(TG)) { const u = v.up || {}, d = v.dn || {}; for (const k in u) if (k in d && Math.sign(u[k]) === Math.sign(d[k]) && !EXC[`${t}.${k}`]) igual.push(`${t}.${k} (${u[k]} / ${d[k]})`); }
chk(!igual.length, 'activar y bloquear una diana empujan cada variable en direcciones opuestas', igual.join(', ') || `todas, con ${Object.keys(EXC).length} excepción justificada`, 'sin excepciones no justificadas');
// 4 — pares de farmacología clásica: [diana, lado, variable, signo esperado, referencia]
const DIR = [
  ['MOR', 'up', 'rr', -1, 'depresión respiratoria por opioides'], ['MOR', 'up', 'pupil', -1, 'miosis'], ['MOR', 'up', 'analg', 1, 'analgesia'],
  ['B1', 'up', 'hr', 1, 'cronotropismo β1'], ['B1', 'dn', 'hr', -1, 'bradicardia por betabloqueo'], ['B2', 'up', 'bronch', 1, 'broncodilatación β2'],
  ['B2', 'up', 'k', -1, 'entrada de potasio a la célula por β2'], ['A1', 'up', 'svr', 1, 'vasoconstricción α1'], ['A2', 'up', 'rass', -1, 'sedación α2'],
  ['M', 'up', 'hr', -1, 'bradicardia muscarínica'], ['M', 'dn', 'pupil', 1, 'midriasis anticolinérgica'], ['M', 'up', 'bronch', -1, 'broncoconstricción muscarínica'],
  ['GABAA', 'up', 'rass', -1, 'sedación por modulación positiva'], ['GABAA', 'up', 'seiz', 1, 'efecto anticonvulsivante'], ['D2', 'dn', 'eps', 1, 'extrapiramidalismo por antagonismo D2'],
  ['HT3', 'dn', 'nausea', -1, 'antiemesis 5-HT3'], ['HERG', 'dn', 'qt', 1, 'prolongación del QT por bloqueo hERG'], ['NKCC2', 'dn', 'diur', 1, 'diuresis de asa'],
  ['NKCC2', 'dn', 'k', -1, 'hipokalemia por diurético de asa'], ['INSR', 'up', 'k', -1, 'entrada de potasio por insulina'], ['NMJ', 'dn', 'tone', -1, 'bloqueo neuromuscular'],
  ['COX1', 'dn', 'plt', -1, 'antiagregación por inhibición de COX-1'], ['AT1', 'dn', 'k', 1, 'hiperkalemia por bloqueo AT1'],
];
const fallos = [];
for (const [t, s, k, sg, ref] of DIR) { const v = TG[t] && TG[t][s] ? TG[t][s][k] : undefined;
  if (v == null) fallos.push(`${t}.${s}.${k} no existe`); else if (Math.sign(v) !== sg) fallos.push(`${t}.${s}.${k} = ${v}, debería ser ${sg > 0 ? 'positivo' : 'negativo'} — ${ref}`); }
chk(!fallos.length, `las ${DIR.length} direcciones de farmacología clásica apuntan a donde dicen los libros`, fallos.slice(0, 4).join(' · ') || 'todas correctas', 'todas correctas');
// 5 — umbral convulsivo: el motor lo presenta como 100 + seiz; positivo protege, negativo acerca la convulsión
chk(TG.GABAA.up.seiz > 0 && TG.GABAA.dn.seiz < 0 && TG.GABAI.dn.seiz < 0, 'la convención del umbral convulsivo es coherente en las entradas GABA (positivo protege)',
  `GABAA up ${TG.GABAA.up.seiz}, dn ${TG.GABAA.dn.seiz}, GABAI dn ${TG.GABAI.dn.seiz}`, 'positivo, negativo, negativo');
chk(TG.GABAA.dn.rass > 0 && TG.GABAI.dn.rass < 0, 'v71: la modulación negativa del GABA-A agita (abstinencia) y el bloqueo del canal por β-lactámicos seda (encefalopatía)',
  `GABAA dn rass ${TG.GABAA.dn.rass}, GABAI dn rass ${TG.GABAI.dn.rass}`, 'positivo, negativo');
// 6
const sinTabla = [];
for (const id in X.DB) for (const g of (X.DB[id].tg || [])) if (g && g[0] && !TG[g[0]]) sinTabla.push(`${g[0]} (${id})`);
chk(!sinTabla.length, 'todas las dianas que nombran las fichas están en la tabla', sinTabla.slice(0, 5).join(', ') || 'ninguna fuera', 'ninguna fuera');
const usadas = new Set(); for (const id in X.DB) for (const g of (X.DB[id].tg || [])) if (g && g[0]) usadas.add(g[0]);
const libres = Object.keys(TG).filter(t => !usadas.has(t));
console.log(`INFO  dianas sin ningún fármaco detrás (${libres.length} de ${Object.keys(TG).length}): ${libres.join(' ') || 'ninguna'}`);
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
