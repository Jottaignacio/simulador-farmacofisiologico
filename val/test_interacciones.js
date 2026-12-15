'use strict';
/* Batería 24 — tabla de alertas de interacción PK/PD (datos/interacciones.json) y su consulta (datos/interacciones.js).
   Uso: node val/test_interacciones.js
   · cada entrada nombra dos fármacos distintos de la biblioteca (o declarados en «externos»), y un tipo, una vía,
     una conducta, una gravedad, una fuente, un nivel y una fecha válidos; no hay pares repetidos;
   · la conducta «separar» trae las horas de separación, y ninguna otra conducta las trae;
   · la conducta alternativa («alternativa», p. ej. «evitar si hay alternativas; ajustar si se requiere») es válida y está explicada;
   · la consulta separa bien en el horario diario (también al cruzar la medianoche), respeta la vía enteral,
     no depende del orden de los fármacos y no alerta si falta uno de los dos. */
const path = require('path');
const X = require('./ld.js')(['DRUGS']);
const D = require(path.join(__dirname, '..', 'datos', 'interacciones.json'));
const { interaccionesFT } = require(path.join(__dirname, '..', 'datos', 'interacciones.js'));
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const lista = (xs) => xs.length ? xs.slice(0, 6).join('; ') + (xs.length > 6 ? ` … (+${xs.length - 6})` : '') : 'ninguno';
const ids = new Set(X.DRUGS.map(d => d.id));
const ext = new Set((D.externos || []).map(e => e.id));
const I = D.interacciones;
const key = (x) => [x.a, x.b].sort().join('+');
const FUENTE = /(19|20)\d\d|doi|PMID|PMC|Ficha|FDA|EMA|MHRA/;

chk(I.length > 0, 'la tabla tiene entradas', I.length, '> 0');
chk((D.externos || []).every(e => !ids.has(e.id) && e.n && e.nota), 'cada externo no está en la biblioteca y trae nombre y nota', lista((D.externos || []).filter(e => ids.has(e.id)).map(e => e.id)), 'todos');
const fuera = I.filter(x => !(ids.has(x.a) || ext.has(x.a)) || !(ids.has(x.b) || ext.has(x.b)) || x.a === x.b).map(key);
chk(!fuera.length, 'cada par usa dos fármacos distintos de la biblioteca o de «externos»', lista(fuera), 'ninguno fuera');
chk(I.every(x => ids.has(x.a) || ids.has(x.b)), 'cada par tiene al menos un fármaco de la biblioteca', lista(I.filter(x => !ids.has(x.a) && !ids.has(x.b)).map(key)), 'todos');
const enum_ = (campo, validos) => I.filter(x => !D[validos].includes(x[campo])).map(key);
chk(!enum_('tipo', 'tipos_validos').length, 'el tipo es PK, PD o PK+PD', lista(enum_('tipo', 'tipos_validos')), 'todos');
chk(!enum_('via', 'vias_validas').length, 'la vía es enteral, EV o cualquiera', lista(enum_('via', 'vias_validas')), 'todas');
chk(!enum_('conducta', 'conductas_validas').length, 'la conducta es separar, ajustar, evitar o vigilar', lista(enum_('conducta', 'conductas_validas')), 'todas');
chk(!enum_('gravedad', 'gravedades_validas').length, 'la gravedad es mayor, moderada o menor', lista(enum_('gravedad', 'gravedades_validas')), 'todas');
const textos = I.filter(x => !(x.mecanismo && x.efecto && x.recomendacion && x.recomendacion.length > 15)).map(key);
chk(!textos.length, 'cada entrada explica mecanismo, efecto y recomendación', lista(textos), 'todas');
const sinFuente = I.filter(x => !FUENTE.test(x.fuente || '')).map(key);
chk(!sinFuente.length, 'cada entrada cita su fuente (año, DOI, PMID, ficha o agencia)', lista(sinFuente), 'ninguna sin fuente');
chk(I.every(x => ['A', 'B', 'C'].includes(x.nivel) && /^\d{4}-\d{2}$/.test(x.revisado)), 'cada entrada declara nivel A, B o C y fecha AAAA-MM', lista(I.filter(x => !['A', 'B', 'C'].includes(x.nivel)).map(key)), 'todas');
const h = (s) => !!s && typeof s.antes === 'number' && typeof s.despues === 'number' && s.antes > 0 && s.despues > 0 && s.antes <= 12 && s.despues <= 12;
const sep = I.filter(x => (x.conducta === 'separar') !== h(x.separar_h)).map(key);
chk(!sep.length, '«separar» trae horas de separación (0 a 12 h) y ninguna otra conducta las trae', lista(sep), 'todas coherentes');
const alt = I.filter(x => x.alternativa !== undefined && (!D.conductas_validas.includes(x.alternativa) || x.alternativa === x.conducta || !/requier/.test(x.recomendacion))).map(key);
chk(!alt.length, 'la conducta alternativa, si existe, es válida, distinta de la principal y la recomendación dice cuándo aplica', lista(alt), 'todas coherentes');
const cuenta = {};
I.forEach(x => { cuenta[key(x)] = (cuenta[key(x)] || 0) + 1; });
const dobles = Object.keys(cuenta).filter(k => cuenta[k] > 1);
chk(!dobles.length, 'ningún par aparece dos veces', lista(dobles), 'ninguno');

// consulta: casos de referencia
const levo = (horas) => ({ id: 'levotiroxina', via: 'enteral', horas });
const ca = (horas) => ({ id: 'cacarb', via: 'enteral', horas });
const busca = (r, a, b) => r.find(x => key(x) === [a, b].sort().join('+'));
let q = busca(interaccionesFT(D, [levo([7]), ca([8, 13, 20])]), 'levotiroxina', 'cacarb');
chk(q && !q.cumple && /1 h/.test(q.detalle), 'levotiroxina 07 h y calcio 08-13-20 h: no cumple (1 h)', q ? `${q.cumple} · ${q.detalle}` : 'sin alerta', 'no cumple, 1 h');
q = busca(interaccionesFT(D, [levo([7]), ca([12, 17, 22])]), 'levotiroxina', 'cacarb');
chk(q && q.cumple, 'levotiroxina 07 h y calcio 12-17-22 h: cumple (5 h y 9 h cruzando la medianoche)', q ? `${q.cumple} · ${q.detalle}` : 'sin alerta', 'cumple');
q = busca(interaccionesFT(D, [levo([7]), ca([4])]), 'levotiroxina', 'cacarb');
chk(q && !q.cumple, 'calcio 3 h antes de la levotiroxina: no cumple', q ? `${q.cumple} · ${q.detalle}` : 'sin alerta', 'no cumple');
q = busca(interaccionesFT(D, [levo([23]), ca([3])]), 'levotiroxina', 'cacarb');
chk(q && q.cumple, 'levotiroxina 23 h y calcio 03 h: cumple cruzando la medianoche (4 h)', q ? `${q.cumple} · ${q.detalle}` : 'sin alerta', 'cumple');
q = busca(interaccionesFT(D, [ca([8]), levo([7])]), 'levotiroxina', 'cacarb');
chk(q && !q.cumple, 'el orden de las indicaciones no cambia el resultado', q ? String(q.cumple) : 'sin alerta', 'no cumple');
q = busca(interaccionesFT(D, [levo(), ca()]), 'levotiroxina', 'cacarb');
chk(q && !q.cumple && /sin horario/.test(q.detalle), 'sin horarios la separación no se da por cumplida', q ? `${q.cumple} · ${q.detalle}` : 'sin alerta', 'no cumple');
q = busca(interaccionesFT(D, [{ id: 'levotiroxina', via: 'EV', horas: [7] }, ca([8])]), 'levotiroxina', 'cacarb');
chk(!q, 'una interacción enteral no aplica si un fármaco va por vía EV', q ? 'alerta' : 'sin alerta', 'sin alerta');
const r1 = interaccionesFT(D, [{ id: 'vancomicina', via: 'EV' }, { id: 'piptazo', via: 'EV' }]);
q = busca(r1, 'vancomicina', 'piptazo');
chk(q && !q.cumple && q.conducta === 'vigilar', 'vancomicina + piperacilina-tazobactam: alerta de vigilar', q ? q.conducta : 'sin alerta', 'vigilar');
chk(interaccionesFT(D, [{ id: 'vancomicina', via: 'EV' }]).length === 0, 'con un solo fármaco no hay alertas', interaccionesFT(D, [{ id: 'vancomicina', via: 'EV' }]).length, '0');
const r2 = interaccionesFT(D, [{ id: 'levotiroxina', via: 'enteral', horas: [7] }, { id: 'omeprazol', via: 'enteral', horas: [7] }, { id: 'apixaban', via: 'enteral' }, { id: 'rifampicina', via: 'enteral' }]);
chk(r2.length === 2 && r2[0].gravedad === 'mayor', 'las alertas vienen ordenadas por gravedad', r2.map(x => x.gravedad).join(', '), 'mayor primero');

console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
process.exit(bad ? 1 : 0);
