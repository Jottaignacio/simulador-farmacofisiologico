// Matriz de interacciones contra la literatura: cociente de AUC de cada par perpetrador-sustrato (v1.0.0-rc.1)
'use strict';
/* Uso: node val/test_lit_interacciones.js   → val/interacciones_contraste.json
   El motor tiene 7 inhibidores y 2 inductores declarados. Esta batería hace tres cosas:
   1. Inventaría cada inhibidor e inductor y exige que ninguno quede sin contraste ni sin motivo declarado.
   2. Contrasta el cociente de AUC del sustrato con el publicado, con la tolerancia de 2 veces de la batería 2.
   3. Deja como «pendiente» los inhibidores cuya cita no se puede reproducir dentro del simulador porque el
      sustrato del estudio no está en el vademécum (desipramina, metoprolol).
   Método: igual que la batería 14 (initCref, perpetrador y sustrato en estado estacionario, AUC del sustrato en la
   última ventana de 24 h). Medir sin initCref da cocientes distintos: el cálculo de concentraciones de referencia
   cambia el escalado, y por eso el método se fija aquí explícitamente. */
const fs = require('fs'), path = require('path');
eval(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8') + ';global.E={DT,simulate,healthyPt,initCref,DB}');
E.initCref();
const P = x => Object.assign(E.healthyPt(70), x || {});
const it = (id, dose, mode, tau, x) => Object.assign({ id, dose, mode, tau, start: 0, bolus: false }, x || {});
const auc = (c, a, b) => { let z = 0; for (let i = Math.round(a / E.DT); i < Math.round(b / E.DT); i++) z += c.C[i] * E.DT; return z; };
const run = (reg, H) => E.simulate(reg, P(), H, true).comps[0];
const ratio = (sub, perp, H, a, b) => auc(run([sub, perp], H), a, b) / auc(run([sub], H), a, b);
const filas = []; let n = 0, bad = 0;

const VO = { rt: 'oral' };
const SUB = {
  midazolamVO: it('midazolam', 7.5, 'repetida', 24, VO),
  apixaban: it('apixaban', 5, 'repetida', 12, VO),
  metformina: it('metformina', 850, 'repetida', 12, VO),
  atorvastatina: it('atorvastatina', 40, 'repetida', 24, VO),
};
const PERP = {
  claritromicina: it('claritromicina', 500, 'repetida', 12),
  rifampicina: it('rifampicina', 600, 'cronica', 24),
  tld: it('tld', 1, 'cronica', 24, VO),
  trimetoprim: it('trimetoprim', 160, 'repetida', 12, VO),
};

// [perpetrador, sustrato, vía afectada, horizonte, ventana, cociente publicado, fuente, ajustado?]
const CASOS = [
  ['claritromicina', 'apixaban', 'CYP3A4 (y P-gp, que el motor no modela)', 168, [144, 168], 1.6,
    'SmPC Reino Unido de apixabán, sección 4.5: claritromicina 500 mg c/12 h sube el AUC 1,6 veces y la Cmax 1,3 (https://www.medicines.org.uk/emc/product/2878/smpc)', false],
  ['rifampicina', 'apixaban', 'CYP3A4 (y P-gp)', 336, [312, 336], 0.46,
    'SmPC Reino Unido de apixabán, sección 4.5: rifampicina baja el AUC ≈ 54 % y la Cmax ≈ 42 % (https://www.medicines.org.uk/emc/product/2878/smpc)', false],
  ['rifampicina', 'midazolamVO', 'CYP3A4 intestinal y hepático', 336, [312, 336], 0.033,
    'Backman et al., Clin Pharmacol Ther 1996, doi 10.1016/S0009-9236(96)90018-1 (600 mg/día × 5 días: AUC del midazolam oral −96 %, Cmax −94 %); Gorski 2003 da ×0,045. Es el mismo par que ya controla la batería 14', false],
  ['tld', 'metformina', 'OCT2 (dolutegravir)', 336, [312, 336], 1.79,
    'Song et al., J Clin Pharmacol 2016: dolutegravir 50 mg c/24 h sube el AUC de metformina 1,79 veces (c/12 h, 2,45). Es la fuente con la que se ajustó el inhibidor', true],
  ['trimetoprim', 'metformina', 'OCT2', 168, [144, 168], 1.33,
    'Müller et al. 2014 (AUC +30 %) y Grün et al. 2013 (+37 %) en voluntarios sanos. Es la fuente con la que se ajustó el inhibidor', true],
];

const crit = (nombre, sim, obs, fuente, ajustado, extra) => {
  n++; const err = Math.max(sim / obs, obs / sim), ok = err <= 2; if (!ok) bad++;
  filas.push(Object.assign({ tipo: 'criterio', nombre, sim: +sim.toFixed(3), obs, error: +err.toFixed(2), resultado: ok ? 'conforme' : 'no conforme', ajustadoContraEstaFuente: ajustado, fuente }, extra || {}));
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${nombre}: sim ×${sim.toFixed(2)} frente a ×${obs} (error ${err.toFixed(2)}${ajustado ? ', ajustado contra esta fuente' : ''})`);
};
const pend = (nombre, sev, nota, fuente) => { filas.push({ tipo: 'pendiente', nombre, severidad: sev, nota, fuente });
  console.log(`INFO  pendiente [${sev}] ${nombre} — ${nota}`); };

for (const [p, s, via, H, [a, b], obs, src, fit] of CASOS)
  crit(`${p === 'tld' ? 'TLD (dolutegravir)' : p} → ${s.replace('VO', ' oral')} (${via})`, ratio(SUB[s], PERP[p], H, a, b), obs, src, fit);

// Inventario: ningún inhibidor ni inductor puede quedar sin contraste ni sin motivo declarado
const contrastados = new Set(CASOS.map(c => c[0]));
const SIN_SUSTRATO = {
  sertralina: ['CYP2D6', 'la cita del motor es desipramina (Preskorn 1994, AUC ×1,23; Alderman 1997, ×1,37) y la desipramina no está en el vademécum', true],
  escitalopram: ['CYP2D6', 'la cita del motor es metoprolol (ficha FDA: 20 mg × 21 días, AUC ×1,82) y el metoprolol no está en el vademécum', true],
  fluoxetina: ['CYP2D6, CYP2C19 y CYP2C9', 'ningún sustrato de CYP2D6 del vademécum (tramadol, amitriptilina, haloperidol, ondansetrón, metadona) tiene un cociente de AUC publicado con fluoxetina que se pueda usar como referencia', true],
  omeprazol: ['CYP2C19', 'ya contrastado en la batería 2 con escitalopram (Rao 2007), diazepam y fenitoína (Gugler 1985)'],
  fenitoina: ['inducción de CYP3A4, CYP2C9, CYP2C19 y UGT', 'ya contrastado en la batería 2 con midazolam oral (Backman 1996) y quetiapina (ficha FDA)'],
};
const inh = Object.keys(E.DB).filter(k => E.DB[k].inh), ind = Object.keys(E.DB).filter(k => E.DB[k].ind);
for (const k of [...inh, ...ind]) {
  if (contrastados.has(k)) continue;
  const m = SIN_SUSTRATO[k];
  n++; if (!m) { bad++; console.log(`FALLA ${k}: perpetrador sin contraste y sin motivo declarado`); filas.push({ tipo: 'criterio', nombre: `${k}: cobertura`, resultado: 'no conforme' }); continue; }
  filas.push({ tipo: 'criterio', nombre: `${k}: cobertura de la vía ${m[0]}`, resultado: 'conforme', nota: m[1] });
  console.log(`OK    ${k}: cobertura declarada — ${m[1]}`);
  if (m[2])
    pend(`${k} → ${m[0]}`, 'leve', 'la inhibición está citada en el código pero no se puede reproducir dentro del simulador: el sustrato del estudio no está en el vademécum', 'comentario del propio motor en engine.js');
}

const out = { version: '1.0.0-rc.1', fecha: new Date().toISOString().slice(0, 10), inhibidores: inh, inductores: ind, criterios: n, noConformes: bad, filas };
fs.writeFileSync(path.join(__dirname, 'interacciones_contraste.json'), JSON.stringify(out, null, 1));
console.log(`${n - bad}/${n} dentro de lo esperado · ${filas.filter(f => f.tipo === 'pendiente').length} pendientes documentados · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
process.exit(bad ? 1 : 0);
