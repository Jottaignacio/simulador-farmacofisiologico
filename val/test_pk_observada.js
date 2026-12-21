'use strict';
/* Batería 25 — tabla de farmacocinética observada para la validación externa (datos/pk_observada.json).
   Uso: node val/test_pk_observada.js
   Solo revisa el formato de la tabla, no compara con el simulador:
   · cada fila nombra un fármaco de la biblioteca, una dosis (o null), unidad, vía, régimen y población;
   · trae al menos una métrica (cmax, tmax, auc, t12, vd, cl), cada una con valor numérico o rango [mín, máx]
     y unidad; el AUC trae su intervalo y el volumen su tipo;
   · cada fila trae fuente con cita y PMID, DOI, setid o URL, un nivel A/B/C y el campo «verificado»;
   · una fila no verificada lleva la nota «no verificado por humanos»;
   · cada fármaco de «farmacos_sin_datos» (fuente leída que no publica métricas) nombra un fármaco de la
     biblioteca y trae vía, población, fuente con cita e identificador, y la nota que explica qué falta. */
const path = require('path');
const X = require('./ld.js')(['DRUGS']);
const D = require(path.join(__dirname, '..', 'datos', 'pk_observada.json'));
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const lista = (xs) => xs.length ? xs.slice(0, 6).join('; ') + (xs.length > 6 ? ` … (+${xs.length - 6})` : '') : 'ninguno';
const ids = new Set(X.DRUGS.map(d => d.id));
const F = D.filas;
const et = (r, i) => `${i}:${r.id}`;
const num = (v) => (typeof v === 'number' && isFinite(v) && v >= 0) ||
  (Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'number' && isFinite(x)) && v[0] <= v[1]);
const MET = ['cmax', 'tmax', 'auc', 't12', 'vd', 'cl'];

chk(Array.isArray(F) && F.length > 0, 'la tabla tiene filas', F.length, '> 0');
chk(/^\d{4}-\d\d-\d\d$/.test(D.version || ''), 'la tabla trae fecha de versión', D.version, 'AAAA-MM-DD');
chk(F.every(r => ids.has(r.id)) , 'cada fila usa un fármaco de la biblioteca', lista(F.map(et).filter((s, i) => !ids.has(F[i].id))), 'ninguno fuera');
const campos = F.map((r, i) => (r.dosis === null || num(r.dosis)) && r.unidad_dosis && r.via && r.regimen && r.poblacion ? null : et(r, i)).filter(Boolean);
chk(!campos.length, 'cada fila trae dosis, unidad, vía, régimen y población', lista(campos), 'ninguna incompleta');
const sinMet = F.map((r, i) => r.metricas && MET.some(k => r.metricas[k]) ? null : et(r, i)).filter(Boolean);
chk(!sinMet.length, 'cada fila trae al menos una métrica', lista(sinMet), 'ninguna vacía');
const ajenas = F.map((r, i) => Object.keys(r.metricas || {}).filter(k => !MET.includes(k)).map(k => `${et(r, i)}.${k}`)).flat();
chk(!ajenas.length, 'solo se usan las métricas definidas', lista(ajenas), 'ninguna ajena');
const malV = F.map((r, i) => MET.filter(k => r.metricas[k]).filter(k => !num(r.metricas[k].valor) || !r.metricas[k].unidad).map(k => `${et(r, i)}.${k}`)).flat();
chk(!malV.length, 'cada métrica trae valor numérico (o rango) y unidad', lista(malV), 'ninguna mal');
const malAuc = F.map((r, i) => r.metricas.auc && !r.metricas.auc.intervalo ? et(r, i) : null).filter(Boolean);
chk(!malAuc.length, 'cada AUC trae su intervalo', lista(malAuc), 'todas');
const malVd = F.map((r, i) => r.metricas.vd && !r.metricas.vd.tipo ? et(r, i) : null).filter(Boolean);
chk(!malVd.length, 'cada volumen trae su tipo (Vss, Vd, Vd/F…)', lista(malVd), 'todos');
const malF = F.map((r, i) => r.fuente && r.fuente.cita && (r.fuente.pmid || r.fuente.doi || r.fuente.setid || r.fuente.url) ? null : et(r, i)).filter(Boolean);
chk(!malF.length, 'cada fila trae cita y PMID, DOI, setid o URL', lista(malF), 'todas');
const malPmid = F.map((r, i) => r.fuente.pmid && !/^\d{5,9}$/.test(r.fuente.pmid) ? et(r, i) : null).filter(Boolean);
chk(!malPmid.length, 'cada PMID es numérico', lista(malPmid), 'todos');
const malN = F.map((r, i) => ['A', 'B', 'C'].includes(r.nivel) ? null : et(r, i)).filter(Boolean);
chk(!malN.length, 'cada fila trae nivel A, B o C', lista(malN), 'todas');

// El tipo de analito decide qué filas puede contrastar el simulador: una métrica de psilocina no se compara con la
// psilocibina simulada, ni una actividad anti-Xa con una concentración de enoxaparina.
const TIPOS = ['original', 'metabolito', 'enantiomero', 'componente', 'actividad'];
const malT = F.filter(r => !TIPOS.includes(r.analito_tipo));
chk(!malT.length, 'cada fila dice de qué analito es la métrica', lista(malT), 'todas');
const sinNombre = F.filter(r => r.analito_tipo !== 'original' && !r.analito);
chk(!sinNombre.length, 'toda fila que no mide el fármaco original nombra su analito', lista(sinNombre), 'todas');
const mentira = F.filter(r => r.analito_tipo === 'original' && /metabolito|desmetil|nor[a-z]|hidroxi/i.test(r.analito || ''));
chk(!mentira.length, 'ninguna fila marcada «original» nombra un metabolito', lista(mentira), 'ninguna');
const orig = F.filter(r => r.analito_tipo === 'original');
chk(orig.length >= 200, 'quedan filas suficientes del fármaco original para contrastar el simulador', orig.length, '>= 200');
// Una métrica declarada no comparable sale del contraste de la batería 29: tiene que nombrar una métrica que la fila
// realmente trae y decir por qué, porque ese motivo es lo único que impide usar el campo para tapar una predicción mala.
const malNC = F.map((r, i) => Object.keys(r.no_comparable || {}).filter(k =>
  !MET.includes(k) || !r.metricas[k] || typeof r.no_comparable[k] !== 'string' || r.no_comparable[k].trim().length < 20).map(k => `${et(r, i)}.${k}`)).flat();
chk(!malNC.length, 'cada métrica declarada no comparable existe en la fila y trae su motivo', lista(malNC), 'todas');

const malVer = F.map((r, i) => typeof r.verificado !== 'boolean' ? et(r, i) : (!r.verificado && !/no verificado por humanos/i.test(r.nota || '') ? et(r, i) : null)).filter(Boolean);
chk(!malVer.length, 'cada fila dice si se verificó, y las no verificadas lo advierten', lista(malVer), 'todas');
const SD = D.farmacos_sin_datos || [];
const malSD = SD.map((r, i) => ids.has(r.id) && r.via && r.poblacion && r.nota &&
  r.fuente && r.fuente.cita && (r.fuente.pmid || r.fuente.doi || r.fuente.setid || r.fuente.url) ? null : `${i}:${r.id}`).filter(Boolean);
chk(!malSD.length, 'cada fármaco sin métricas publicadas trae vía, población, fuente y nota', lista(malSD), 'todos');
const farm = new Set(F.map(r => r.id));
console.log(`INFO   ${F.length} filas, ${farm.size} fármacos de ${ids.size} en la biblioteca; ${SD.length} fármacos sin métricas publicadas`);
console.log(`\nRESULTADO: ${n - bad}/${n} controles aprobados`);
process.exit(bad ? 1 : 0);
