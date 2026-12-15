'use strict';
/* Consulta de la tabla de interacciones PK/PD de CHARLIE (datos/interacciones.json).
   interaccionesFT(D, indicaciones) recibe las indicaciones activas del paciente:
     [{ id, via: 'enteral' | 'EV', horas: [h, …] }]   (horas del día, 0 a 24; puede faltar)
   y devuelve una alerta por cada interacción que aplica:
     { a, b, tipo, via, gravedad, conducta, alternativa, mecanismo, efecto, recomendacion, fuente, nivel, cumple, detalle }
   · una interacción «enteral» aplica solo si los dos fármacos van por vía enteral;
   · si la conducta es «separar», se revisan los horarios: cumple = true si cada toma de A queda al menos
     separar_h.antes horas antes de cada toma de B, o al menos separar_h.despues horas después (horario diario);
     sin horarios no se puede verificar y cumple = false;
   · para «ajustar», «evitar» y «vigilar», cumple = false: la alerta siempre se muestra.
   Las alertas vienen ordenadas por gravedad (mayor, moderada, menor). */
(function (root) {
  const GRAV = { mayor: 0, moderada: 1, menor: 2 };
  const norm = (d) => { let x = ((d % 24) + 24) % 24; if (x > 12) x -= 24; return x; };   // a (−12, 12]
  function separacion(ha, hb, s) {
    let peor = null;
    for (const ta of ha) for (const tb of hb) {
      const delta = norm(tb - ta);                       // > 0: A va antes que B
      const ok = delta >= s.antes - 1e-9 || -delta >= s.despues - 1e-9;
      if (!ok && (peor === null || Math.abs(delta) < Math.abs(peor.delta))) peor = { ta, tb, delta };
    }
    return peor;
  }
  function interaccionesFT(D, indicaciones) {
    const por = {};
    (indicaciones || []).forEach(x => { por[x.id] = x; });
    const out = [];
    (D.interacciones || []).forEach(e => {
      let A = por[e.a], B = por[e.b];
      if (!A || !B) return;
      if (e.via === 'enteral' && !(A.via === 'enteral' && B.via === 'enteral')) return;
      if (e.via === 'EV' && !(A.via === 'EV' && B.via === 'EV')) return;
      let cumple = false, detalle = '';
      if (e.conducta === 'separar') {
        if (A.horas && A.horas.length && B.horas && B.horas.length) {
          const p = separacion(A.horas, B.horas, e.separar_h);
          cumple = !p;
          detalle = p ? `tomas a las ${p.ta} h y ${p.tb} h: ${Math.abs(p.delta)} h de separación` : 'los horarios respetan la separación';
        } else detalle = 'sin horario: no se puede verificar la separación';
      }
      out.push({ a: e.a, b: e.b, tipo: e.tipo, via: e.via, gravedad: e.gravedad, conducta: e.conducta, alternativa: e.alternativa || null, mecanismo: e.mecanismo, efecto: e.efecto,
        recomendacion: e.recomendacion, fuente: e.fuente, nivel: e.nivel, cumple, detalle });
    });
    return out.sort((x, y) => GRAV[x.gravedad] - GRAV[y.gravedad]);
  }
  const api = { interaccionesFT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.InteraccionesFT = api;
})(this);
