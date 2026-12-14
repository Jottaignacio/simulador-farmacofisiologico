'use strict';
/* Consulta de la tabla de compatibilidad EV (datos/compatibilidad.json). Sin dependencias: sirve en Node y en el navegador.
   compatEV(D, a, b, {modo, solvente, concA, concB}) devuelve
     { veredicto, condicion, recomendacion, registros, alerta }
   · veredicto: el del par (compatible | incompatible | variable | provisorio | sin_datos)
   · condicion: el resultado más conservador entre los registros que calzan con el solvente y las concentraciones dadas
     (sin_datos si ninguno calza)
   · alerta: true salvo que el par y la condición sean ambos «compatible»
   Regla: la ausencia de datos nunca se interpreta como compatible. */
(function (root) {
  const ORDEN = { incompatible: 3, variable: 2, provisorio: 1, compatible: 0 };
  const peor = (xs) => xs.reduce((p, x) => (p === null || ORDEN[x] > ORDEN[p] ? x : p), null);
  const dentro = (r, v) => v == null || r == null || (v >= r[0] - 1e-9 && v <= r[1] + 1e-9);
  function compatEV(D, a, b, o) {
    o = o || {};
    const mismo = (x) => (x.a === a && x.b === b) || (x.a === b && x.b === a);
    const inv = (x) => x.a === b && x.b === a;
    const ver = D.veredictos.filter(mismo).filter(v => !o.modo || v.modo === o.modo || v.modo === 'linea' || v.modo === 'matraz');
    const regs = D.registros.filter(mismo);
    if (!ver.length) return { veredicto: 'sin_datos', condicion: 'sin_datos', recomendacion: 'Sin datos para este par: no mezclar ni infundir por la misma vía.', registros: [], alerta: true };
    const veredicto = peor(ver.map(v => v.veredicto));
    const calzan = regs.filter(x => {
      const sol = !o.solvente || ['cualquiera', 'no_informado'].includes(x.solvente) || x.solvente === o.solvente;
      const cA = inv(x) ? o.concB : o.concA, cB = inv(x) ? o.concA : o.concB;
      return sol && dentro(x.concA, cA) && dentro(x.concB, cB);
    });
    const condicion = calzan.length ? peor(calzan.map(x => x.resultado)) : 'sin_datos';
    const rec = ver.map(v => v.recomendacion).join(' ');
    return { veredicto, condicion, recomendacion: rec, registros: calzan, alerta: !(veredicto === 'compatible' && condicion === 'compatible') };
  }
  function solventeEV(D, farmaco, solvente) {
    const s = (D.solventes || []).find(x => x.farmaco === farmaco);
    return s && s.incompatibles.includes(solvente) ? s : null;
  }
  const api = { compatEV, solventeEV };
  if (typeof module !== 'undefined') module.exports = api; else root.CompatEV = api;
})(this);
