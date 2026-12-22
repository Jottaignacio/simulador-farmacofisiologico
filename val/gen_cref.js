'use strict';
/* Regenera la tabla precalculada de concentraciones de referencia del motor (bloque CREF_PRE de engine.js).
   Uso: node val/gen_cref.js [engine.js]              →  reescribe el bloque y comprueba que el motor lo lee
        node val/gen_cref.js --comprobar [engine.js]   →  no escribe: solo avisa si la tabla quedó inerte (batería 30)

   Por qué existe: initCref() necesita, para cada fármaco, la concentración máxima de un ciclo de 72 h en el
   paciente estándar de 70 kg, que es lo que normaliza las curvas y los índices de la interfaz. Calcularla en
   vivo son 77 simulaciones y más de un segundo del tiempo de carga, así que el resultado se guarda en el
   propio motor. La huella fp protege la tabla: si cambia un solo parámetro de un fármaco, o el paso de
   integración, o el número de fármacos, deja de coincidir y initCref() la recalcula sola. Por eso hay que
   correr este generador después de tocar cualquier ficha del vademécum, o la tabla queda inerte y la página
   vuelve a recalcularlo todo en cada arranque (sin dar resultados distintos: solo tarda más).

   El cálculo no se duplica aquí: se corre el initCref() del propio motor con la tabla vaciada, así que lo que
   se guarda es exactamente lo que el motor calcularía en vivo. */
const fs = require('fs'), path = require('path'), vm = require('vm');

const MARCAS = /\/\* CREF_PRE \*\/[\s\S]*?\/\* \/CREF_PRE \*\//;
const CABECERA = '/* CREF_PRE */\n' +
  '// Tabla precalculada por val/gen_cref.js: evita 77 simulaciones en cada arranque.\n' +
  '// No editar a mano. La huella fp la invalida si cambia cualquier parámetro de un fármaco.\n';

function cajon() {
  return vm.createContext({ console, Math, JSON, Date, Object, Array, Number, String, isNaN, parseFloat, parseInt, Float64Array, Float32Array, Map, Set });
}

// Corre el motor con la tabla vacía, para que initCref() la calcule de verdad.
function calcular(src) {
  const limpio = src.replace(MARCAS, '/* CREF_PRE */\nconst CREF_PRE = null;\n/* /CREF_PRE */');
  const ctx = cajon();
  vm.runInContext(limpio + ';initCref();globalThis.__X={DRUGS,KIPHI,crefFingerprint};', ctx);
  const { DRUGS, KIPHI, crefFingerprint } = ctx.__X;
  const d = {};
  DRUGS.forEach(D => { if (D._cref) d[D.id] = [D._cref, D._cmax]; });
  const faltan = DRUGS.filter(D => !d[D.id]).map(D => D.id);
  return { tabla: { fp: crefFingerprint(), d, phi: KIPHI }, total: DRUGS.length, faltan };
}

// Comprueba sobre el archivo ya escrito que initCref() toma el camino rápido y no recalcula nada.
function comprobar(file) {
  const ctx = cajon();
  vm.runInContext(fs.readFileSync(file, 'utf8') +
    ';globalThis.__Y={fp:CREF_PRE.fp,viva:crefFingerprint(),n:DRUGS.length,' +
    'sinTabla:DRUGS.filter(D=>!CREF_PRE.d[D.id]).map(D=>D.id)};', ctx);
  return ctx.__Y;
}

// La tabla tal como quedó escrita en el archivo.
function comprobarValores(file) {
  const ctx = cajon();
  vm.runInContext(fs.readFileSync(file, 'utf8') + ';globalThis.__Z=JSON.parse(JSON.stringify(CREF_PRE));', ctx);
  return ctx.__Z;
}

const args = process.argv.slice(2);
const soloComprobar = args.includes('--comprobar');
const file = path.resolve(args.find(a => a !== '--comprobar') || path.join(__dirname, '..', 'engine.js'));
const src = fs.readFileSync(file, 'utf8');
if (!MARCAS.test(src)) { console.error('No encuentro las marcas /* CREF_PRE */ en ' + file); process.exit(1); }

// Batería 30: la tabla envejece en silencio, porque el motor la descarta y recalcula sin avisar. Esta comprobación
// es la que convierte ese silencio en una falla: si se tocó una ficha y nadie regeneró la tabla, aquí se ve.
if (soloComprobar) {
  const c = comprobar(file);
  const mal = [];
  if (c.fp !== c.viva) mal.push('la huella guardada (' + c.fp + ') no es la viva (' + c.viva + '): hay que correr node val/gen_cref.js');
  if (c.sinTabla.length) mal.push('sin entrada en la tabla: ' + c.sinTabla.join(', '));
  // La huella cubre las fichas y el paso de integración, pero no el solucionador: un cambio en cómo integra el motor
  // deja la huella igual y la tabla con valores que el motor ya no produce. Por eso, además, se recalcula la tabla en
  // vivo (unos segundos) y se compara valor por valor con la guardada.
  if (!mal.length) {
    const viva = calcular(src).tabla, guardada = comprobarValores(file);
    const dif = [];
    for (const id in viva.d) {
      const a = JSON.stringify(viva.d[id]), b = JSON.stringify(guardada.d[id]);
      if (a !== b) dif.push(id);
    }
    if (JSON.stringify(viva.phi) !== JSON.stringify(guardada.phi)) dif.push('φ (KIPHI)');
    if (dif.length) mal.push('la tabla no es la que el motor calcula hoy (' + dif.length + ': ' + dif.slice(0, 8).join(', ') +
      (dif.length > 8 ? '…' : '') + '); cambió el solucionador sin regenerarla: hay que correr node val/gen_cref.js');
  }
  mal.forEach(m => console.log('FALLA  ' + m));
  console.log('RESULTADO: ' + mal.length + ' hallazgos · ' + c.n + ' fármacos, huella ' + c.fp);
  process.exit(mal.length ? 1 : 0);
}

const { tabla, total, faltan } = calcular(src);
if (faltan.length) { console.error('Sin concentración de referencia: ' + faltan.join(', ')); process.exit(1); }
fs.writeFileSync(file, src.replace(MARCAS, () => CABECERA + 'const CREF_PRE = ' + JSON.stringify(tabla) + ';\n/* /CREF_PRE */'));

const c = comprobar(file);
if (c.fp !== c.viva || c.sinTabla.length) {
  console.error('La tabla escrita no sirve: huella ' + c.fp + ' contra ' + c.viva +
    (c.sinTabla.length ? ', faltan ' + c.sinTabla.join(', ') : ''));
  process.exit(1);
}
console.log('CREF_PRE regenerado: huella ' + tabla.fp + ' | ' + total + ' fármacos, ' +
  Object.keys(tabla.phi).length + ' pares fármaco-diana');
console.log('El motor la lee sin recalcular: la huella guardada coincide con la viva.');
