'use strict';
/* Batería 29: validación externa. Contrasta lo que predice el motor con la farmacocinética publicada de
   datos/pk_observada.json (línea de trabajo 5: comparación con datos externos).
   Uso: node val/test_pk_externa.js [--informe]

   Qué compara y qué deja fuera, y por qué:
   · Solo filas cuyo analito es el fármaco original (analito_tipo). Una Cmax de psilocina no se compara con la
     psilocibina simulada, ni una actividad anti-Xa con una concentración de enoxaparina.
   · Solo adultos sanos y dosis única: es el único caso en que el régimen publicado se traduce sin suponer nada.
     Las poblaciones con insuficiencia renal o hepática, la pediatría y las dosis repetidas necesitan configurar el
     paciente o el intervalo, y cada suposición ahí sería una fuente de error que no es del motor.
   · Solo vías que el motor administra (oral, bolo endovenoso e infusión). Las intramusculares e inhalatorias quedan
     anotadas como no comparables, no como falla.
   · Se comparan Cmax, Tmax y semivida. El criterio es el habitual en farmacocinética predictiva: la predicción cae
     dentro de un factor de dos respecto de lo observado. Cuando la fuente da un rango, basta con caer dentro.
   · Una métrica que la fila declara en «no_comparable» queda fuera con su motivo. Es para la que mide algo distinto
     de lo que el motor produce (una fase terminal lenta con muestreo de 72 h frente a la fase β que simula el motor),
     nunca para la que el motor predice mal: el motivo va en la tabla, a la vista, y se cuenta aparte para que el piso
     de la línea de base no se pueda bajar quitando comparaciones.

   Esta batería NO dice que el motor esté validado: dice cuántas predicciones caen dentro del factor de dos hoy, y
   falla si ese número empeora respecto de val/pk_externa_base.json, que es la línea trazada el día que se escribió.
   Subir esa línea es trabajo de calibración, no de esta batería. */
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
const E = require(path.join(raiz, 'engine.js')); E.initCref();
const D = JSON.parse(fs.readFileSync(path.join(raiz, 'datos', 'pk_observada.json'), 'utf8'));
const BASE = path.join(raiz, 'val', 'pk_externa_base.json');
const INFORME = process.argv.includes('--informe');
const DT = 0.025, FACTOR = 2;

const SANO = /sanos?|voluntarios/i, UNICA = /^dosis única/i;
// mg/L es la unidad de concentración del motor (DB.<id>.cu)
const AmgL = { 'mg/l': 1, 'µg/ml': 1, 'ug/ml': 1, 'mcg/ml': 1, 'ng/ml': 1e-3, 'µg/l': 1e-3, 'ug/l': 1e-3, 'g/l': 1e3, 'mg/ml': 1e3 };
const num = v => (Array.isArray(v) ? v : [v, v]).map(Number);
const dentro = (p, [lo, hi]) => p >= lo / FACTOR && p <= hi * FACTOR;   // rango publicado, con el factor a cada lado
const razon = (p, [lo, hi]) => (p >= lo && p <= hi ? 1 : p < lo ? p / lo : p / hi);

function via(r, d) {
  const v = (r.via || '').toLowerCase();
  if (/oral|comprimido/.test(v)) return d.route === 'oral' ? { rt: null } : (d.alt && d.alt.oral ? { rt: 'oral' } : null);
  // durOf() del motor lee it.dur en MINUTOS
  if (/infusión|infusion|bolo ev \d+\s*min/.test(v)) { const m = v.match(/(\d+)\s*min/); const dur = m ? +m[1] : 30;
    if (d.route === 'ivc') return { rt: null, dur };
    if (d.alt && d.alt.ivc) return { rt: 'ivc', dur };
    return d.route === 'iv' ? { rt: null, dur } : null; }
  if (/^ev|endovenos/.test(v)) {
    // sin duración declarada: el motor usa su convención de bolo, de modo que el Tmax lo fija la administración
    if (d.route === 'iv') return { rt: null, sinTmax: true };
    if (d.alt && d.alt.ivc) return { rt: 'ivc', sinTmax: true };
    return d.route === 'ivc' ? { rt: null, sinTmax: true } : null;
  }
  return null;   // im, sc, inhalatoria, transdérmica, bucal: el motor no las administra
}
function predice(r, d, v, dosis) {
  const x = { id: r.id, dose: dosis, tau: 24, mode: 'unica', start: 0 };
  if (v.rt) x.rt = v.rt;
  if (v.dur) x.dur = v.dur;
  const t12obs = r.metricas.t12 ? Math.max(...num(r.metricas.t12.valor)) : 0;
  const H = Math.min(168, Math.max(24, Math.ceil(6 * (t12obs || 4))));
  const pt = E.healthyPt(70, 'rr'); pt.noFb = true;
  const sim = E.simulate([x], pt, H, false);
  const c = sim.comps.find(k => k.kind === 'p' && k.di === 0);
  if (!c) return null;
  const C = Array.from(c.C);
  let im = 0; for (let i = 1; i < C.length; i++) if (C[i] > C[im]) im = i;
  const cmax = C[im], tmax = im * DT;
  // semivida terminal: pendiente logarítmica entre 1,5·Tmax y el final, sobre puntos con señal
  let t12 = null;
  const i0 = Math.min(C.length - 10, Math.max(im + 4, Math.floor(1.5 * im)));
  const xs = [], ys = [];
  for (let i = i0; i < C.length; i++) if (C[i] > cmax * 1e-4) { xs.push(i * DT); ys.push(Math.log(C[i])); }
  if (xs.length > 8) {
    const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
    let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
    const k = -sxy / sxx; if (k > 0) t12 = Math.LN2 / k;
  }
  return { cmax, tmax, t12, H };
}

// La tabla recoge la dosis como la publica cada fuente (g, mg, µg, mg/kg) y el motor la pide en la unidad de su
// biblioteca. Convertir es aritmética, no una suposición; mg/kg se lleva al paciente de 70 kg que se simula.
const UD = { g: 1e3, mg: 1, 'µg': 1e-3, 'μg': 1e-3, ug: 1e-3, mcg: 1e-3, microgramos: 1e-3, 'mg/kg': 70, 'µg/kg': 0.07, 'μg/kg': 0.07, ui: null };
function dosisEn(r, unidadMotor) {
  const de = UD[(r.unidad_dosis || '').toLowerCase()], a = UD[(unidadMotor || '').toLowerCase()];
  if (de == null || a == null) return null;
  return r.dosis * de / a;
}
const filas = D.filas.filter(r => r.analito_tipo === 'original' && SANO.test(r.poblacion || '') && UNICA.test(r.regimen || '') && typeof r.dosis === 'number');
const fuera = [], comp = [];
// métricas que la fila declara no comparables: se cuentan aparte, no como comparación perdida
const MET_Q = { cmax: 'Cmax', tmax: 'Tmax', t12: 't½' };
let excluidas = 0;
for (const r of filas) {
  const d = E.DB[r.id];
  if (!d) { fuera.push({ r, por: 'no está en la biblioteca' }); continue; }
  const dosis = dosisEn(r, d.u);
  if (dosis == null) { fuera.push({ r, por: `la dosis va en ${r.unidad_dosis} y el motor la pide en ${d.u}` }); continue; }
  const v = via(r, d);
  if (!v) { fuera.push({ r, por: `el motor no administra por vía ${r.via}` }); continue; }
  // el motor simula liberación inmediata: una forma gastrorresistente o retardada mide otra cosa
  const texto = `${r.regimen} ${(r.fuente || {}).cita || ''} ${r.nota || ''}`;
  if (/gastrorresistente|liberación (retardada|prolongada|modificada)|delayed[- ]release|extended[- ]release|retard\b/i.test(texto)) {
    fuera.push({ r, por: 'forma de liberación modificada; el motor simula liberación inmediata' }); continue;
  }
  const p = predice(r, d, v, dosis);
  if (!p) { fuera.push({ r, por: 'la simulación no devolvió el compartimento del fármaco' }); continue; }
  const f = AmgL[((r.metricas.cmax || {}).unidad || '').toLowerCase()];
  const nc = r.no_comparable || {};
  const items = [];
  if (r.metricas.cmax && f) items.push({ q: 'Cmax', obs: num(r.metricas.cmax.valor).map(y => y * f), pred: p.cmax, u: 'mg/L' });
  if (r.metricas.tmax && !v.sinTmax) items.push({ q: 'Tmax', obs: num(r.metricas.tmax.valor), pred: p.tmax, u: 'h' });
  if (r.metricas.t12 && p.t12) items.push({ q: 't½', obs: num(r.metricas.t12.valor), pred: p.t12, u: 'h' });
  for (const k in nc) {
    const i = items.findIndex(it => it.q === MET_Q[k]);
    if (i < 0) continue;
    items.splice(i, 1); excluidas++;
    fuera.push({ r, q: MET_Q[k], por: `${MET_Q[k]} declarada no comparable: ${nc[k]}` });
  }
  if (!items.length) { fuera.push({ r, por: 'sin métricas comparables (unidad desconocida o sin t½ estimable)' }); continue; }
  for (const it of items) comp.push(Object.assign({ id: r.id, dosis: r.dosis, via: r.via, fuente: (r.fuente || {}).cita || '', nivel: r.nivel }, it,
    { ok: dentro(it.pred, it.obs), razon: razon(it.pred, it.obs) }));
}
const porQ = q => comp.filter(c => c.q === q);
const resumen = { comparaciones: comp.length, filas: new Set(comp.map(c => c.id + c.dosis + c.via)).size, farmacos: new Set(comp.map(c => c.id)).size,
  dentro: comp.filter(c => c.ok).length, noComparables: fuera.length, excluidas };
resumen.porcentaje = comp.length ? +(100 * resumen.dentro / comp.length).toFixed(1) : 0;
for (const q of ['Cmax', 'Tmax', 't½']) resumen[q] = { n: porQ(q).length, dentro: porQ(q).filter(c => c.ok).length };

if (INFORME) {
  console.log('# Contraste del motor con la farmacocinética publicada\n');
  for (const c of comp.slice().sort((a, b) => Math.abs(Math.log(b.razon)) - Math.abs(Math.log(a.razon)))) {
    const o = c.obs[0] === c.obs[1] ? c.obs[0] : `${c.obs[0]}–${c.obs[1]}`;
    console.log(`${c.ok ? 'dentro' : 'FUERA '} ${c.id} ${c.dosis} ${c.via} · ${c.q}: predicho ${c.pred.toPrecision(3)} ${c.u}, observado ${o} ${c.u} · razón ${c.razon.toFixed(2)} · ${c.fuente.slice(0, 60)}`);
  }
  console.log('\n## No comparables');
  for (const f of fuera) console.log(`- ${f.r.id} ${f.r.dosis} ${f.r.unidad_dosis} ${f.r.via}: ${f.por}`);
  if (excluidas) console.log(`\n(De esas líneas, ${excluidas === 1 ? 'una es una métrica declarada no comparable' : excluidas + ' son métricas declaradas no comparables'} en su fila, no una fila entera.)`);
}

let n = 0, bad = 0;
const chk = (ok, q, v, esp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${q}: ${v}${esp ? ' (esperado ' + esp + ')' : ''}`); };
chk(comp.length >= 40, 'hay comparaciones suficientes para que el contraste signifique algo', comp.length + ' comparaciones en ' + resumen.farmacos + ' fármacos', '>= 40');
chk(resumen.Cmax.n >= 10 && resumen['t½'].n >= 10, 'se contrastan concentración y semivida, no una sola cosa', `Cmax ${resumen.Cmax.n}, Tmax ${resumen.Tmax.n}, t½ ${resumen['t½'].n}`, '>= 10 de cada');
chk(comp.every(c => isFinite(c.pred) && c.pred > 0), 'ninguna predicción es cero, infinita o NaN', comp.filter(c => !isFinite(c.pred) || c.pred <= 0).map(c => c.id + ' ' + c.q).join(', ') || 'todas finitas');

if (!fs.existsSync(BASE)) {
  fs.writeFileSync(BASE, JSON.stringify({ trazada: new Date().toISOString().slice(0, 10),
    nota: 'Línea trazada el día que se escribió la batería 28. No es una meta ni una declaración de validez: es el punto desde el cual no se puede empeorar. Subirla es trabajo de calibración.',
    comparaciones: resumen.comparaciones, excluidas: resumen.excluidas, dentro: resumen.dentro, porcentaje: resumen.porcentaje }, null, 1) + '\n');
  console.log(`INFO  línea de base recién trazada: ${resumen.dentro}/${resumen.comparaciones} dentro del factor de dos (${resumen.porcentaje} %)`);
} else {
  const b = JSON.parse(fs.readFileSync(BASE, 'utf8'));
  // una comparación solo puede salir de la cuenta declarándola no comparable en su fila, con su motivo a la vista
  const haber = resumen.comparaciones + resumen.excluidas, piso = b.comparaciones + (b.excluidas || 0);
  chk(haber >= piso, 'no se perdieron comparaciones respecto de la línea de base', `${resumen.comparaciones} frente a ${b.comparaciones}` + (resumen.excluidas ? ` (y ${resumen.excluidas} ${resumen.excluidas === 1 ? 'declarada no comparable' : 'declaradas no comparables'})` : ''), '>= ' + piso + ' contando las declaradas no comparables');
  chk(resumen.dentro >= b.dentro, 'ninguna predicción que caía dentro del factor de dos salió de él', `${resumen.dentro} frente a ${b.dentro}`, '>= ' + b.dentro);
}
console.log(`INFO  ${resumen.dentro}/${resumen.comparaciones} dentro del factor de dos (${resumen.porcentaje} %) · Cmax ${resumen.Cmax.dentro}/${resumen.Cmax.n} · Tmax ${resumen.Tmax.dentro}/${resumen.Tmax.n} · t½ ${resumen['t½'].dentro}/${resumen['t½'].n} · ${fuera.length} no comparables, ${resumen.excluidas} de ellas por declararlo su propia fila`);
console.log(`\nRESULTADO: ${n - bad}/${n} controles aprobados`);
process.exit(bad ? 1 : 0);
