/* ===================== INTERFAZ ===================== */
// Versión de la distribución. La app de escritorio la entrega desde package.json; la página publicada usa esta.
const APP_VER = (typeof window !== 'undefined' && window.sfhDesktop && window.sfhDesktop.version) || '1.0.0-rc.6';
// Almacenamiento de los registros del modo evaluación. En la app de escritorio van a un archivo JSON en la carpeta de
// datos del usuario (sobrevive a reinstalar y se puede respaldar desde el menú); en el navegador, a localStorage.
const STORE = (typeof window !== 'undefined' && window.sfhDesktop && window.sfhDesktop.store) || null;
const stGet = k => { try { return STORE ? STORE.get(k) : localStorage.getItem(k); } catch (e) { return null; } };
const stSet = (k, v) => { try { if (STORE) STORE.set(k, v); else localStorage.setItem(k, v); } catch (e) { } };
const stDel = k => { try { if (STORE) STORE.del(k); else localStorage.removeItem(k); } catch (e) { } };
/* ===== Sello de la obra =====
   val/build.py inyecta SFH_SELLO al armar la página, con la autoría, la versión y la huella SHA-256 del contenido
   publicado. Si la página se abre sin pasar por el build (desarrollo, o un fuente copiado a mano), el sello queda
   declarado como «sin sellar» en vez de inventar una huella. Lo que el sello hace y lo que no, en docs/SELLO.md. */
const SELLO = (typeof SFH_SELLO !== 'undefined' && SFH_SELLO) || {
  obra: 'CHARLIE · Simulador farmacofisiológico', autor: 'José Ignacio Farías Meza', version: APP_VER,
  huella: 'sin sellar', origen: 'https://github.com/Jottaignacio/simulador-farmacofisiologico', licencia: 'Apache-2.0'
};
// Marca invisible: la huella escrita en caracteres de ancho cero (U+200B = 0, U+200C = 1, entre dos U+2060). Viaja
// pegada a la nota de uso en todo archivo exportado, así que una planilla copiada sin los créditos sigue diciendo de
// qué compilación salió. No identifica a la persona que la exportó: solo a la compilación. Se lee con val/sello.py.
function selloZW(hex) {
  if (!/^[0-9a-f]+$/.test(hex || '')) return '';
  let b = '';
  for (const c of hex) b += parseInt(c, 16).toString(2).padStart(4, '0');
  return '\u2060' + [...b].map(x => (x === '1' ? '\u200C' : '\u200B')).join('') + '\u2060';
}
const SELLO_LINEA = () => `${SELLO.obra} ${SELLO.version} · huella ${SELLO.huella} · ${SELLO.autor} · ${SELLO.origen} · licencia ${SELLO.licencia}`;
// Nota que acompaña todo archivo exportado
const USO_NOTA = 'Uso docente, cualitativo/semicuantitativo. No apto para decisiones clínicas sobre pacientes reales. '
  + SELLO_LINEA() + '.' + selloZW(SELLO.huella);
const COLORS = ['#E8590C', '#1C7ED6', '#2F9E44', '#AE3EC9', '#D6336C', '#0C8599', '#F59F00', '#5C7CFA'];
const ORG = {
  snc: 'Sistema nervioso central', corazon: 'Corazón', vasos: 'Vasos y sangre', pulmones: 'Pulmones', estomago: 'Estómago',
  intestino: 'Intestino', higado: 'Hígado', pancreas: 'Páncreas', rinones: 'Riñones', tiroides: 'Tiroides', linfa: 'Sistema linfático e inmune',
  musculo: 'Músculo esquelético', utero: 'Útero', acceso: 'Sitio de acceso vascular', grasa: 'Tejido adiposo', lumen: 'Luz gastrointestinal (fármaco aún no absorbido)', piel: 'Piel', hueso: 'Hueso', resto: 'Resto de tejidos'
};
const LAYERS = [['skin', 'Piel'], ['musc', 'Músculo'], ['bone', 'Esqueleto'], ['vasc', 'Vasos'], ['org', 'Vísceras'], ['nerv', 'Encéfalo y médula'], ['lymph', 'Linfático'], ['dis', 'Enfermedad y dolor'], ['dist', 'Distribución del fármaco'], ['acc', 'Accesos EV']];
const it = (id, dose, mode, tau, start, extra) => Object.assign({ id, dose, mode, tau: tau || 24, start: start || 0, bolus: false }, extra || {});
const PRESETS = [
  /* Escenarios de intoxicación (v10): el paciente llega con el toxidrome y se practica el reconocimiento y el antídoto.
     Patrones y conductas según TOXBASE/NPIS, Goldfrank's Toxicologic Emergencies 11ª ed. y la base de antídotos del HPM. */
  /* Metadona (v24) */
  { g: 'Metadona', n: 'Metadona: la acumulación que se hace visible al quinto día', H: 336, t: 120, pop: true, pt: { yrs: 44 }, reg: [it('metadona', 60, 'repetida', 24, 0)] },
  { g: 'Metadona', n: 'Metadona: titular antes de tiempo', H: 336, t: 150, pt: { yrs: 44 }, reg: [it('metadona', 60, 'repetida', 24, 0), it('metadona', 40, 'repetida', 24, 72)] },
  { g: 'Metadona', n: 'Metadona en el dependiente: mantención estable', H: 72, t: 48, pt: { yrs: 44, conds: { opdep: { st: 'man' } } }, reg: [it('metadona', 80, 'cronica', 24, 0)] },
  { g: 'Metadona', n: 'Metadona EV en bolo: el pico que la vía oral no da', H: 24, t: 0.12, pt: { yrs: 58 }, reg: [it('metadona', 10, 'unica', 12, 0, { rt: 'iv' })] },
  { g: 'Metadona', n: 'Metadona 150 mg c/12 h + furosemida: el QTc se alarga y la hipoventilación mata antes', H: 336, t: 300, pt: { yrs: 52, sex: 'F', conds: { erc: { st: 'g3b' } } }, reg: [it('metadona', 150, 'repetida', 12, 0), it('furosemida', 40, 'repetida', 12, 0)] },
  { g: 'Metadona', n: 'Metadona + claritromicina: inhibición del CYP3A4', H: 336, t: 300, pt: { yrs: 48 }, reg: [it('metadona', 80, 'cronica', 24, 0), it('claritromicina', 500, 'repetida', 12, 168)] },
  /* Dependencia y tolerancia a opioides (v23) */
  { g: 'Dependencia y tolerancia a opioides', n: 'Dependiente: el basal no es un basal normal', H: 12, t: 4, pt: { yrs: 38, conds: { opdep: { st: 'act' } } }, reg: [] },
  { g: 'Dependencia y tolerancia a opioides', n: 'La misma morfina en el naíf y en el tolerante', H: 12, t: 0.4, pt: { yrs: 38, conds: { opdep: { st: 'act' } } }, reg: [it('morfina', 10, 'unica', 4, 0)] },
  { g: 'Dependencia y tolerancia a opioides', n: 'Tolerancia desigual: el margen que se estrecha', H: 12, t: 1, pt: { yrs: 38, conds: { opdep: { st: 'act' }, txopio: { st: 'sev' } } }, reg: [] },
  { g: 'Dependencia y tolerancia a opioides', n: 'Naloxona en el dependiente: bolo completo', H: 12, t: 1.3, pt: { yrs: 38, conds: { opdep: { st: 'act' }, txopio: { st: 'sev' } } }, reg: [it('naloxona', 0.4, 'unica', 1, 1)] },
  { g: 'Dependencia y tolerancia a opioides', n: 'Naloxona en el dependiente: dosis pequeña', H: 12, t: 1.3, pt: { yrs: 38, conds: { opdep: { st: 'act' }, txopio: { st: 'sev' } } }, reg: [it('naloxona', 0.04, 'unica', 1, 1)] },
  { g: 'Dependencia y tolerancia a opioides', n: 'Buprenorfina en consumo activo: abstinencia precipitada', H: 24, t: 2, pt: { yrs: 38, conds: { opdep: { st: 'act' } } }, reg: [it('buprenorfina', 8, 'unica', 8, 0.5)] },
  { g: 'Dependencia y tolerancia a opioides', n: 'Tolerancia perdida: la dosis de antes ya no es la misma', H: 12, t: 0.4, pt: { yrs: 38, conds: { opdep: { st: 'abst' } } }, reg: [it('morfina', 30, 'unica', 4, 0)] },
  { g: 'Dependencia y tolerancia a opioides', n: 'La misma dosis con el consumo activo', H: 12, t: 0.4, pt: { yrs: 38, conds: { opdep: { st: 'act' } } }, reg: [it('morfina', 30, 'unica', 4, 0)] },
  /* Impulso respiratorio y unión al receptor (v22) */
  { g: 'Dependencia y tolerancia a opioides', n: 'Opioide + benzodiacepina: la combinación que mata', H: 12, t: 0.5, reg: [it('morfina', 30, 'unica', 4, 0), it('midazolam', 10, 'unica', 4, 0)] },
  { g: 'Dependencia y tolerancia a opioides', n: 'La misma morfina sin la benzodiacepina', H: 12, t: 0.5, reg: [it('morfina', 30, 'unica', 4, 0)] },
  { g: 'Dependencia y tolerancia a opioides', n: 'Buprenorfina: la ocupación dura más que el fármaco', H: 48, t: 24, reg: [it('buprenorfina', 8, 'unica', 8, 0)] },
  /* Interacciones mecanísticas y ontogenia (v21) */
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Claritromicina + atorvastatina: rabdomiólisis', H: 240, t: 150, pt: { yrs: 68, conds: { dislip: { st: 'noc' }, erc: { st: 'g3a' } } }, reg: [it('atorvastatina', 40, 'cronica', 24, 0), it('claritromicina', 500, 'repetida', 12, 0)] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Inactivación del CYP3A4: el efecto dura más que el fármaco', H: 336, t: 200, reg: [it('midazolam', 7.5, 'repetida', 24, 0, { rt: 'oral' }), it('claritromicina', 500, 'repetida', 12, 0, { end: 168 })] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Rifampicina suspendida: la inducción tarda en revertir', H: 672, t: 500, reg: [it('midazolam', 7.5, 'repetida', 24, 0, { rt: 'oral' }), it('rifampicina', 600, 'repetida', 24, 0, { end: 336 })] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Rifampicina: la inducción tarda dos semanas en instalarse', H: 336, t: 320, reg: [it('midazolam', 7.5, 'repetida', 24, 0, { rt: 'oral' }), it('rifampicina', 600, 'repetida', 24, 0)] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Rifampicina crónica: el mismo par ya inducido', H: 336, t: 320, reg: [it('midazolam', 7.5, 'repetida', 24, 0, { rt: 'oral' }), it('rifampicina', 600, 'cronica', 24, 0)] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Rifampicina + anticoagulante oral directo', H: 336, t: 320, pt: { yrs: 71, conds: { fa: { st: 'ctrl' } } }, reg: [it('apixaban', 5, 'cronica', 12, 0), it('rifampicina', 600, 'repetida', 24, 0)] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Lactante de 6 meses: maduración enzimática', H: 24, t: 1, pt: { yrs: 0.5, w: 7, h: 66 }, reg: [it('paracetamol', 105, 'repetida', 6, 0)] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Paracetamol 15 mg/kg a los 6 años (compárelo con el lactante y con el adulto)', H: 24, t: 1, pt: { yrs: 6, w: 21, h: 116 }, reg: [it('paracetamol', 315, 'repetida', 6, 0)] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Embarazo: la lamotrigina que cae por inducción de UGT', H: 48, t: 24, pop: true, pt: { yrs: 29, sex: 'F', emb: true, trim: 3, w: 72, h: 162 }, reg: [it('lamotrigina', 200, 'cronica', 12, 0)] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Lamotrigina fuera del embarazo: misma dosis, otro nivel', H: 48, t: 24, pop: true, pt: { yrs: 29, sex: 'F', w: 65, h: 162 }, reg: [it('lamotrigina', 200, 'cronica', 12, 0)] },
  { g: 'Interacciones mecanísticas y ontogenia', n: 'Lamotrigina + rifampicina: inducción sobre inducción', H: 336, t: 320, pt: { yrs: 34 }, reg: [it('lamotrigina', 200, 'cronica', 12, 0), it('rifampicina', 600, 'repetida', 24, 0)] },
  /* Terapias extracorpóreas (v20) */
  { g: 'Terapias extracorpóreas', n: 'Vancomicina en TRRC: la dosis que la falla renal esconde', H: 120, t: 110, pt: { yrs: 62, clcr: 8, conds: { ira: { st: 'k3' }, sepsis: { st: 'sep' } }, ecc: { mode: 'crrt', dose: 25 } }, reg: [it('vancomicina', 1000, 'repetida', 24, 0)], tdm: { id: 'vancomicina', obs: [[95.75, null]] } },
  { g: 'Terapias extracorpóreas', n: 'Hemodiálisis intermitente: el diente de sierra del nivel', H: 168, t: 60, pt: { yrs: 58, clcr: 6, conds: { erc: { st: 'g5' } }, ecc: { mode: 'hd', ivl: 48, dur: 4, t0: 12 } }, reg: [it('vancomicina', 1000, 'repetida', 48, 0)] },
  { g: 'Terapias extracorpóreas', n: 'Meropenem en TRRC: no suspender por “falla renal”', H: 48, t: 40, pop: true, pt: { yrs: 55, clcr: 8, conds: { ira: { st: 'k3' }, sepsis: { st: 'sep' } }, ecc: { mode: 'crrt', dose: 35 } }, reg: [it('meropenem', 1000, 'repetida', 12, 0)], pkpd: { id: 'meropenem', mic: 2 } },
  { g: 'Terapias extracorpóreas', n: 'ECMO: el fentanilo que se queda en el circuito', H: 24, t: 0.3, pt: { yrs: 44, conds: { sepsis: { st: 'shock' } }, ecc: { mode: 'none', ecmo: true } }, reg: [it('fentanilo', 100, 'unica', 24, 0), it('morfina', 10, 'unica', 24, 0)] },
  { g: 'Terapias extracorpóreas', n: 'ECMO + TRRC: sedación y antibiótico a la vez', H: 48, t: 2, pt: { yrs: 44, clcr: 8, conds: { ira: { st: 'k3' }, sepsis: { st: 'shock' } }, ecc: { mode: 'crrt', dose: 30, ecmo: true } }, reg: [it('midazolam', 5, 'repetida', 4, 0), it('meropenem', 1000, 'repetida', 8, 0)] },
  /* Seguridad cardiaca: QTc dependiente de concentración (v19) */
  { g: 'Seguridad cardiaca y QTc', n: 'Ondansetrón 32 mg: la dosis alta que se retiró del mercado (baje a 8 mg para comparar)', H: 12, t: 0.6, reg: [it('ondansetron', 32, 'unica', 8, 0)] },
  { g: 'Seguridad cardiaca y QTc', n: 'QTc: suma de fármacos en la paciente mayor con sepsis', H: 24, t: 2, pt: { sex: 'F', yrs: 78, conds: { sepsis: { st: 'sep' } } }, reg: [it('ondansetron', 16, 'unica', 8, 0), it('haloperidol', 5, 'repetida', 8, 0), it('furosemida', 40, 'repetida', 12, 0)] },
  { g: 'Seguridad cardiaca y QTc', n: 'QT largo congénito + azitromicina', H: 24, t: 3, pt: { sex: 'F', yrs: 34, conds: { qtl: { st: 'act' } } }, reg: [it('azitromicina', 500, 'repetida', 24, 0), it('furosemida', 40, 'repetida', 12, 0)] },
  /* PK/PD antimicrobiana (v19) */
  { g: 'PK/PD antimicrobiana', n: 'Meropenem y P. aeruginosa CIM 8: infusión extendida', H: 24, t: 20, pop: true, pt: { yrs: 58, conds: { sepsis: { st: 'sep' } } }, reg: [it('meropenem', 1000, 'repetida', 8)], pkpd: { id: 'meropenem', mic: 8 } },
  { g: 'PK/PD antimicrobiana', n: 'ARC en el joven séptico: el β-lactámico que no alcanza', H: 24, t: 20, pop: true, pt: { yrs: 26, conds: { sepsis: { st: 'sep' }, arc: { st: 'sev' } } }, reg: [it('piptazo', 4000, 'repetida', 6)], pkpd: { id: 'piptazo', mic: 16 } },
  { g: 'PK/PD antimicrobiana', n: 'Cefepime sin ajuste renal: encefalopatía', H: 96, t: 90, pt: { yrs: 81, conds: { erc: { st: 'g4' }, neumonia: { st: 'grave' } } }, reg: [it('cefepime', 2000, 'repetida', 8)], pkpd: { id: 'cefepime', mic: 8 } },
  /* Monitorización de niveles y variabilidad (v18): se activa la banda de pacientes virtuales y se practica la estimación bayesiana. */
  { g: 'Monitorización de niveles y variabilidad', n: 'Cien pacientes, la misma dosis: por qué existe el TDM', H: 72, t: 48, pop: true,
    reg: [it('vancomicina', 1000, 'repetida', 12)] },
  { g: 'Monitorización de niveles y variabilidad', n: 'Variabilidad y margen estrecho: la banda que cruza las dos fronteras', H: 120, t: 96, pop: true,
    pt: { yrs: 78, w: 58, h: 160, sex: 'F', clcr: 45 }, reg: [it('digoxina', 0.125, 'cronica', 24)] },  // la dosis correcta para esta paciente: aun así la banda cruza las dos fronteras
  { g: 'Monitorización de niveles y variabilidad', n: 'Vancomicina por AUC: dos niveles y estimación bayesiana', H: 48, t: 36, pop: true, pt: { yrs: 67, conds: { erc: { st: 'g3a' } } }, reg: [it('vancomicina', 1000, 'repetida', 12)], tdm: { id: 'vancomicina', obs: [[26.5, null], [35.75, null]] } },
  { g: 'Monitorización de niveles y variabilidad', n: 'Gentamicina en ERC: se alarga el intervalo, no se baja el pico', H: 120, t: 96, pop: true, pt: { yrs: 74, conds: { erc: { st: 'g3b' } } }, reg: [it('gentamicina', 350, 'repetida', 24)] },
  { g: 'Monitorización de niveles y variabilidad', n: 'Amikacina en shock séptico: la variabilidad del paciente crítico', H: 48, t: 1, pop: true, pt: { conds: { sepsis: { st: 'shock' } } }, reg: [it('amikacina', 1750, 'repetida', 24)] },
  { g: 'Monitorización de niveles y variabilidad', n: 'Digoxina en adulta mayor con ERC: nivel “normal” y toxicidad', H: 72, t: 30, pop: true, pt: { yrs: 84, sex: 'F', w: 55, h: 155, conds: { erc: { st: 'g4' }, fa: { st: 'ctrl' } } }, reg: [it('digoxina', 0.25, 'cronica', 24)] },
  { g: 'Monitorización de niveles y variabilidad', n: 'Fenitoína oral: Michaelis–Menten y la dosis que se dispara', H: 336, t: 300, pop: true, reg: [it('fenitoina', 100, 'repetida', 8, 0, { rt: 'oral' }), it('fenitoina', 50, 'repetida', 8, 168, { rt: 'oral' })] },
  { g: 'Cascadas de daño de órgano', n: 'Buprenorfina: techo del agonista parcial', H: 24, t: 2, reg: [it('buprenorfina', 8, 'unica', 8, 0)] },
  { g: 'Cascadas de daño de órgano', n: 'Buprenorfina: por qué la naloxona no basta', H: 12, t: 2.5, reg: [it('buprenorfina', 8, 'unica', 8, 0), it('naloxona', 0.4, 'unica', 1, 2)] },
  { g: 'Cascadas de daño de órgano', n: 'Buprenorfina: naloxona a dosis alta', H: 12, t: 2.5, reg: [it('buprenorfina', 8, 'unica', 8, 0), it('naloxona', 10, 'unica', 1, 2)] },
  { g: 'Cascadas de daño de órgano', n: 'Rabdomiólisis: la CK antes que la creatinina', H: 240, t: 92, pt: { conds: { txsimp: { st: 'sev' } } }, reg: [] },
  { g: 'Cascadas de daño de órgano', n: 'Vancomicina 2 g c/12 h: nefrotoxicidad tardía', H: 336, t: 320, pop: true, reg: [it('vancomicina', 2000, 'repetida', 12, 0)] },
  { g: 'Escalas y decisión clínica', n: 'FA anticoagulada: ictus vs sangrado (CHA₂DS₂-VASc / HAS-BLED)', H: 72, t: 48, pt: { yrs: 74, sex: 'F', conds: { fa: { st: 'ctrl' }, hta: { st: 'comp' }, dm2: { st: 'comp' }, erc: { st: 'g3b' } } }, reg: [it('apixaban', 5, 'cronica', 12)] },
  { g: 'Escalas y decisión clínica', n: 'FA: el AINE que empeora el HAS-BLED', H: 72, t: 48, pt: { yrs: 74, sex: 'F', conds: { fa: { st: 'ctrl' }, hta: { st: 'comp' }, erc: { st: 'g3b' } } }, reg: [it('acenocumarol', 4, 'cronica', 24), it('ibuprofeno', 400, 'repetida', 8)] },
  { g: 'Escalas y decisión clínica', n: 'Neumonía en adulto mayor: decisión por CURB-65', H: 72, t: 24, pt: { yrs: 78, conds: { neumonia: { st: 'grave' } } }, reg: [it('ceftriaxona', 2000, 'repetida', 24), it('azitromicina', 500, 'repetida', 24)] },
  { g: 'Escalas y decisión clínica', n: 'Neumonía con sepsis: CURB-65 alto', H: 72, t: 24, pt: { yrs: 78, conds: { neumonia: { st: 'sepsis' } } }, reg: [it('ceftriaxona', 2000, 'repetida', 24), it('noradrenalina', 0.1, 'continua', 24, 0.25)] },
  { g: 'Escalas y decisión clínica', n: 'Morfina 5 mg c/4 h en el adulto mayor (baje la edad para comparar)', H: 24, t: 2, pt: { yrs: 82 }, reg: [it('morfina', 5, 'repetida', 4)] },
  { g: 'Toxidromes y antídotos', n: 'Toxidrome opioide: naloxona y recurrencia', H: 12, t: 0.6, pt: { conds: { txopio: { st: 'sev' } } }, reg: [it('naloxona', 0.4, 'unica', 1, 0.5)] },
  { g: 'Toxidromes y antídotos', n: 'Toxidrome opioide: dosis única vs infusión', H: 12, t: 4, pt: { conds: { txopio: { st: 'sev' } } }, reg: [it('naloxona', 0.4, 'repetida', 2, 0.5)] },
  { g: 'Toxidromes y antídotos', n: 'Organofosforados: atropina sola (queda lo nicotínico)', H: 12, t: 1, pt: { conds: { txcolin: { st: 'sev' } } }, reg: [it('atropina', 2, 'repetida', 0.25, 0.25)] },
  { g: 'Toxidromes y antídotos', n: 'Organofosforados: atropina + pralidoxima', H: 12, t: 1.5, pt: { conds: { txcolin: { st: 'sev' } } }, reg: [it('atropina', 2, 'repetida', 0.25, 0.25), it('pralidoxima', 1000, 'unica', 6, 0.5)] },
  { g: 'Toxidromes y antídotos', n: 'Delirio anticolinérgico por tricíclicos: QRS ancho', H: 12, t: 2, pt: { conds: { txanti: { st: 'sev' } } }, reg: [it('amitriptilina', 2000, 'unica', 24, 0)] },
  { g: 'Toxidromes y antídotos', n: 'Tricíclicos con QRS ancho + bicarbonato', H: 12, t: 2, pt: { conds: { txanti: { st: 'sev' } } }, reg: [it('amitriptilina', 2000, 'unica', 24, 0), it('bicarbonato', 150, 'unica', 4, 1)] },
  { g: 'Toxidromes y antídotos', n: 'Coma con pupilas normales: sedante-hipnótico', H: 12, t: 1, pt: { conds: { txsed: { st: 'sev' } } }, reg: [] },
  { g: 'Toxidromes y antídotos', n: 'Flumazenil en usuario crónico de benzodiacepinas', H: 12, t: 1, pt: { conds: { txsed: { st: 'sev' }, epi: { st: 'ctrl' } } }, reg: [it('diazepam', 10, 'cronica', 24), it('flumazenil', 0.5, 'unica', 1, 0.5)] },
  { g: 'Paracetamol', n: 'Paracetamol: ingesta de riesgo tratada a tiempo', H: 168, t: 86, pt: { conds: { txpara: { st: 'riesgo' } } }, reg: [it('nac', 10500, 'repetida', 4, 0.5)] },
  { g: 'Paracetamol', n: 'Paracetamol: la misma ingesta tratada tarde', H: 168, t: 86, pt: { conds: { txpara: { st: 'riesgo' } } }, reg: [it('nac', 10500, 'repetida', 4, 8)] },
  { g: 'Paracetamol', n: 'Paracetamol 15 g: curso sin antídoto', H: 168, t: 86, reg: [it('paracetamol', 15000, 'unica', 6, 0)] },
  { g: 'Paracetamol', n: 'Paracetamol 15 g + NAC a las 4 h (ventana)', H: 168, t: 86, reg: [it('paracetamol', 15000, 'unica', 6, 0), it('nac', 10500, 'repetida', 4, 4)] },
  { g: 'Paracetamol', n: 'Paracetamol 15 g + NAC a las 12 h: la ventana ya a medio cerrar', H: 168, t: 86, reg: [it('paracetamol', 15000, 'unica', 6, 0), it('nac', 10500, 'repetida', 4, 12)] },
  { g: 'Paracetamol', n: 'Paracetamol 30 g (sobredosis masiva): curso sin antídoto', H: 168, t: 67, reg: [it('paracetamol', 30000, 'unica', 6, 0)] },
  { g: 'Paracetamol', n: 'Paracetamol 30 g + NAC a las 4 h: protección casi completa', H: 168, t: 67, reg: [it('paracetamol', 30000, 'unica', 6, 0), it('nac', 10500, 'repetida', 4, 4)] },
  { g: 'Paracetamol', n: 'Paracetamol 30 g + NAC a las 12 h (tardía): hepatotoxicidad pese al antídoto', H: 168, t: 67, reg: [it('paracetamol', 30000, 'unica', 6, 0), it('nac', 10500, 'repetida', 4, 12)] },
  { g: 'Paracetamol', n: 'Paracetamol: hepatotoxicidad establecida', H: 168, t: 12, pt: { conds: { txpara: { st: 'hepa' } } }, reg: [it('nac', 10500, 'repetida', 4, 0.5)] },
  { g: 'Paracetamol', n: 'Paracetamol 4 g/día en alcoholismo crónico y desnutrición: la dosis normal', H: 168, t: 72, pt: { conds: { oh: { st: 'cron' }, desnut: { st: 'sev' } } }, reg: [it('paracetamol', 1000, 'repetida', 6)] },
  { g: 'Paracetamol', n: 'Paracetamol 8 g/día (el doble del techo) en alcoholismo y desnutrición', H: 168, t: 120, pt: { conds: { oh: { st: 'cron' }, desnut: { st: 'sev' } } }, reg: [it('paracetamol', 2000, 'repetida', 6)] },
  { g: 'Toxidromes y antídotos', n: 'Metahemoglobinemia: SpO₂ que no sube con O₂', H: 12, t: 0.4, pt: { conds: { txmethb: { st: 'sev' } } }, reg: [it('azulmet', 70, 'unica', 6, 0.5)] },
  { g: 'Toxidromes y antídotos', n: 'Metahemoglobinemia: respuesta al azul de metileno', H: 12, t: 3, pt: { conds: { txmethb: { st: 'sev' } } }, reg: [it('azulmet', 70, 'unica', 6, 0.5)] },
  { g: 'Toxidromes y antídotos', n: 'Síndrome serotoninérgico: retirar, no antagonizar', H: 24, t: 2, pt: { conds: { txsero: { st: 'sev' } } }, reg: [it('sertralina', 50, 'cronica', 24), it('tramadol', 100, 'repetida', 8)] },
  { g: 'Toxidromes y antídotos', n: 'Simpaticomimético + β-bloqueador: α sin oposición', H: 12, t: 1, pt: { conds: { txsimp: { st: 'sev' } } }, reg: [it('bisoprolol', 5, 'cronica', 24)] },
  { g: 'Toxidromes y antídotos', n: 'Reversión de dabigatrán con idarucizumab', H: 36, t: 26, reg: [it('dabigatran', 150, 'cronica', 12), it('idaruci', 5000, 'unica', 12, 24)] },
  { g: 'Toxidromes y antídotos', n: 'Idarucizumab con un inhibidor del factor Xa: no es su antídoto', H: 36, t: 26, reg: [it('apixaban', 5, 'cronica', 12), it('idaruci', 5000, 'unica', 12, 24)] },
  /* v65. Reacciones adversas por RyR1, KATP, ENaC/OCT2 y PPARγ */
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Hipertermia maligna: sevoflurano en paciente con variante de RYR1 (sin dantroleno)', H: 14, t: 1.4, pt: { vm: { rr: 12, vt: 500, fio2: 1 }, conds: { hm: { st: 'sus' } } }, reg: [it('propofol', 8, 'continua'), it('sevoflurano', 1.8, 'continua', 24, 0.3, { rt: 'insp', end: 1.5 })] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Hipertermia maligna: suspender el volátil y dantroleno 2,5 mg/kg a los 6 min', H: 14, t: 3, pt: { vm: { rr: 12, vt: 500, fio2: 1 }, conds: { hm: { st: 'sus' } } }, reg: [it('propofol', 8, 'continua'), it('sevoflurano', 1.8, 'continua', 24, 0.3, { rt: 'insp', end: 1.5 }), it('dantroleno', 175, 'unica', 12, 1.6)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Hipertermia maligna: dantroleno tardío (3 h) y la CK que no se evita', H: 14, t: 6, pt: { vm: { rr: 12, vt: 500, fio2: 1 }, conds: { hm: { st: 'sus' } } }, reg: [it('propofol', 8, 'continua'), it('sevoflurano', 1.8, 'continua', 24, 0.3, { rt: 'insp', end: 1.5 }), it('dantroleno', 175, 'unica', 12, 3)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Succinilcolina en paciente con variante de RYR1: masetero y K⁺', H: 8, t: 1, pt: { vm: { rr: 12, vt: 500, fio2: 1 }, conds: { hm: { st: 'sus' } } }, reg: [it('succinilcolina', 100, 'unica', 1, 0.1)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Glibenclamida 10 mg en el adulto mayor con ERC G4: el metabolito que se acumula', H: 96, t: 90, pt: { yrs: 78, clcr: 20, glu0: 150, conds: { erc: { st: 'g4' } } }, reg: [it('glibenclamida', 10, 'cronica', 24, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Sobredosis de glibenclamida (100 mg): la hipoglucemia que recae', H: 36, t: 8, pt: { glu0: 120 }, reg: [it('glibenclamida', 100, 'unica', 24, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Sobredosis de glibenclamida (100 mg) con octreotida 50 μg SC cada 6 h', H: 36, t: 8, pt: { glu0: 120 }, reg: [it('glibenclamida', 100, 'unica', 24, 0), it('octreotida', 50, 'repetida', 6, 1)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Succinilcolina con déficit grave de butirilcolinesterasa: la parálisis que dura horas', H: 8, t: 2, pt: { vm: { rr: 12, vt: 500, fio2: 1 }, conds: { bche: { st: 'sev' } } }, reg: [it('succinilcolina', 100, 'unica', 1, 0.1)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Azul de metileno en metahemoglobinemia con déficit de G6PD: ineficaz y hemolítico', H: 96, t: 24, pt: { conds: { txmethb: { st: 'sev' }, g6pd: { st: 'def' } } }, reg: [it('azulmet', 70, 'unica', 6, 0.5)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Heparina en infusión con déficit de antitrombina: la resistencia a la heparina', H: 24, t: 12, pt: { conds: { atdef: { st: 'sev' } } }, reg: [it('heparina', 1000, 'continua', 24, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Propofol 6 mg/kg/h durante 4 días con defecto de la β-oxidación', H: 96, t: 90, pt: { vm: { rr: 12, vt: 500, fio2: 1 }, conds: { betaox: { st: 'def' } } }, reg: [it('propofol', 6, 'continua', 24, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Atorvastatina 80 mg con variante SLCO1B1 521CC: la miopatía por exposición', H: 240, t: 200, pt: { OATP1B1: 'PM' }, reg: [it('atorvastatina', 80, 'cronica', 24, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Glimepirida 4 mg con CYP2C9 de metabolizador lento', H: 72, t: 24, pt: { glu0: 150, CYP2C9: 'PM' }, reg: [it('glimepirida', 4, 'cronica', 24, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Trimetoprim + enalapril en ERC G3b del mayor: hiperkalemia y creatinina que sube', H: 96, t: 72, pt: { yrs: 76, clcr: 35, conds: { erc: { st: 'g3b' } } }, reg: [it('enalapril', 10, 'cronica', 12, 0), it('trimetoprim', 160, 'cronica', 12, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Trimetoprim + metformina: la secreción tubular compartida (OCT2/MATE1)', H: 72, t: 60, reg: [it('metformina', 850, 'cronica', 12, 0), it('trimetoprim', 160, 'cronica', 12, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Amilorida 5 mg en ERC G4: ahorrador de K⁺ que no se elimina', H: 72, t: 48, pt: { clcr: 20, conds: { erc: { st: 'g4' } } }, reg: [it('amilorida', 5, 'cronica', 24, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Pioglitazona 30 mg en DM2 con insulina: el edema de las semanas', H: 1344, t: 1000, pt: { glu0: 180, conds: { dm2: { st: 'comp' } } }, reg: [it('pioglitazona', 30, 'cronica', 24, 0), it('insulina', 10, 'cronica', 24, 0)] },
  { g: 'Reacciones adversas fuera del mecanismo', n: 'Pioglitazona en insuficiencia cardíaca: contraindicación absoluta', H: 1344, t: 1000, pt: { glu0: 180, conds: { dm2: { st: 'comp' }, icfer: { st: 'comp' } } }, reg: [it('pioglitazona', 30, 'cronica', 24, 0)] },
  { g: 'Toxidromes y antídotos', n: 'Heparina revertida con protamina', H: 12, t: 2, reg: [it('heparina', 18, 'continua', 24, 0), it('protamina', 50, 'unica', 4, 1.5)] },
  { g: 'Toxidromes y antídotos', n: 'Acenocumarol con INR alto: vitamina K lenta', H: 48, t: 12, reg: [it('acenocumarol', 4, 'cronica', 24), it('vitk', 10, 'unica', 24, 1)] },
  { g: 'Interacciones de alto riesgo', n: 'Morfina + midazolam: sedación en sala', H: 24, t: 1.5, reg: [it('morfina', 5, 'unica', 4, 0), it('midazolam', 3, 'unica', 4, 0.5)] },
  { g: 'Interacciones de alto riesgo', n: 'Tramadol en usuario crónico de fluoxetina', H: 72, t: 26, reg: [it('fluoxetina', 20, 'cronica', 24), it('tramadol', 100, 'repetida', 8)] },
  { g: 'Interacciones de alto riesgo', n: 'Triple whammy: enalapril + furosemida + ibuprofeno', H: 72, t: 26, reg: [it('enalapril', 10, 'cronica', 12), it('furosemida', 40, 'repetida', 12), it('ibuprofeno', 600, 'repetida', 8)] },
  { g: 'Interacciones de alto riesgo', n: 'QT largo: haloperidol + azitromicina + ondansetrón + furosemida', H: 72, t: 49, reg: [it('haloperidol', 5, 'repetida', 8), it('azitromicina', 500, 'repetida', 24), it('ondansetron', 8, 'repetida', 8), it('furosemida', 40, 'repetida', 12)] },
  { g: 'Interacciones de alto riesgo', n: 'Metformina + dolutegravir (TLD)', H: 72, t: 50, reg: [it('metformina', 850, 'cronica', 12), it('tld', 1, 'cronica', 24)] },
  { g: 'Interacciones de alto riesgo', n: 'Rivaroxabán + AAS + sertralina', H: 72, t: 26, reg: [it('rivaroxaban', 20, 'cronica', 24), it('aas', 100, 'cronica', 24), it('sertralina', 50, 'cronica', 24)] },
  { g: 'Interacciones de alto riesgo', n: 'AAS + ibuprofeno: orden de administración', H: 72, t: 30, reg: [it('aas', 100, 'cronica', 24, 2), it('ibuprofeno', 400, 'repetida', 8, 0)] },
  /* Ventilación mecánica y oxígeno inspirado (v57). Hasta ahora el simulador solo sabía respirar por impulso
     propio, de modo que toda dosis anestésica terminaba en apnea e hipoxia y el pabellón no se podía
     representar. Estos tres escenarios son el par que hace visible la diferencia y el que enseña por qué el
     oxímetro no sirve para vigilar la ventilación. */
  { g: 'Ventilación y vía aérea', n: 'Pabellón: inducción y mantención con el respirador conectado', H: 4, t: 1.5,
    pt: { yrs: 52, vm: { rr: 12, vt: 500, fio2: 0.5 } },
    reg: [it('propofol', 8, 'continua'), it('sevoflurano', 1.8, 'continua', 24, 0.3, { rt: 'insp' })] },
  { g: 'Ventilación y vía aérea', n: 'La misma dosis sin respirador: hipoventilación e hipoxemia', H: 4, t: 1.5,
    pt: { yrs: 52 },
    reg: [it('propofol', 8, 'continua'), it('sevoflurano', 1.8, 'continua', 24, 0.3, { rt: 'insp' })] },
  { g: 'Ventilación y vía aérea', n: 'UCI: fentanilo en infusión con el paciente ventilado', H: 36, t: 24,
    pt: { yrs: 58, vm: { rr: 14, vt: 500, fio2: 0.4 } },
    reg: [it('fentanilo', 2, 'continua', 24, 0, { rt: 'inf' }), it('midazolam', 3, 'continua', 24, 0, { rt: 'inf' })] },
  { g: 'Ventilación y vía aérea', n: 'La misma infusión sin respirador: por qué es práctica de paciente ventilado', H: 36, t: 24,
    pt: { yrs: 58 },
    reg: [it('fentanilo', 2, 'continua', 24, 0, { rt: 'inf' }), it('midazolam', 3, 'continua', 24, 0, { rt: 'inf' })] },
  { g: 'Ventilación y vía aérea', n: 'Sedación con oxígeno: hipoventilación con saturación normal', H: 6, t: 2,
    pt: { yrs: 68, fio2: 0.5 },
    reg: [it('propofol', 8, 'continua')] },
  { g: 'Interacciones de alto riesgo', n: 'Propofol + fentanilo con noradrenalina (sin ventilación mecánica)', H: 24, t: 2, reg: [it('noradrenalina', 0.1, 'continua'), it('propofol', 2, 'continua'), it('fentanilo', 50, 'repetida', 2)] },
  { g: 'Interacciones de alto riesgo', n: 'Psilocibina en usuario de escitalopram', H: 24, t: 2, reg: [it('escitalopram', 10, 'cronica', 24), it('psilocibina', 25, 'unica', 24)] },
  { g: 'Interacciones de alto riesgo', n: 'Psilocibina + quetiapina: antagonismo 5-HT2A', H: 24, t: 2, reg: [it('psilocibina', 25, 'unica', 24, 1), it('quetiapina', 100, 'unica', 12, 0)] },
  { g: 'Interacciones de alto riesgo', n: 'Hiperkalemia: enalapril + losartán + KCl', H: 72, t: 49, reg: [it('enalapril', 10, 'cronica', 12), it('losartan', 50, 'cronica', 24), it('kcl', 20, 'repetida', 8)] },
  { g: 'Interacciones de alto riesgo', n: 'Salbutamol nebulizado en usuario de bisoprolol', H: 24, t: 0.5, reg: [it('bisoprolol', 5, 'cronica', 24), it('salbutamol', 2500, 'unica', 6)] },
  { g: 'Obstetricia y casos sueltos', n: 'Eclampsia: sulfato de magnesio + oxitocina', H: 24, t: 6, reg: [it('mgso4', 4, 'unica', 24), it('mgso4', 1, 'repetida', 1, 0.5), it('oxitocina', 4, 'continua')] },
  { g: 'Paracetamol', n: 'Paracetamol 10 g: la clínica tranquila de las primeras horas', H: 168, t: 4, reg: [it('paracetamol', 10000, 'unica', 6)] },
  { g: 'Interacciones de alto riesgo', n: 'Sobredosis de amitriptilina (2,5 g)', H: 24, t: 5, reg: [it('amitriptilina', 2500, 'unica', 24)] },
  { g: 'Interacciones de alto riesgo', n: 'Acenocumarol + ceftriaxona', H: 168, t: 120, reg: [it('acenocumarol', 4, 'cronica', 24), it('ceftriaxona', 2000, 'repetida', 24)] },
  { g: 'Paciente con comorbilidad', n: 'Crisis asmática + salbutamol nebulizado', H: 12, t: 0.5, pt: { conds: { asma: { st: 'crisis' } } }, reg: [it('salbutamol', 2500, 'unica', 6, 0.25)] },
  { g: 'Paciente con comorbilidad', n: 'Anafilaxia en usuario de bisoprolol + adrenalina', H: 6, t: 1, pt: { conds: { alergia: { st: 'ana', allergen: 'blac' } } }, reg: [it('bisoprolol', 5, 'cronica', 24), it('adrenalina', 0.1, 'continua', 24, 0.25)] },
  { g: 'Paciente con comorbilidad', n: 'Adulto mayor con EPOC y dolor abdominal (EVA 8) + morfina', H: 24, t: 2, pt: { age: 'mayor', clcr: 55, conds: { epoc: { st: 'est' }, dolorA: { st: 'act', loc: 'abdomen', eva: 8 } } }, reg: [it('morfina', 5, 'repetida', 4, 0.5)] },
  { g: 'Paciente con comorbilidad', n: 'Cirrosis Child-Pugh C + midazolam', H: 12, t: 1, pt: { conds: { cirr: { st: 'C' } } }, reg: [it('midazolam', 3, 'unica', 4, 0.25)] },
  { g: 'Paciente con comorbilidad', n: 'ERC G4 + morfina cada 4 h: acumulación de M6G', H: 72, t: 46, pt: { conds: { erc: { st: 'g4' } } }, reg: [it('morfina', 5, 'repetida', 4)] },
  { g: 'Paciente con comorbilidad', n: 'Edema pulmonar agudo (ICFEr descompensada) + furosemida', H: 12, t: 1.5, pt: { age: 'mayor', conds: { icfer: { st: 'desc' }, edemapulm: { st: 'act' } } }, reg: [it('furosemida', 40, 'unica', 12, 0.5)] },
  { g: 'Paciente con comorbilidad', n: 'Hipoalbuminemia severa + ceftriaxona', H: 72, t: 47, pt: { conds: { hipoalb: { st: 'sev' }, sepsis: { st: 'sep' } } }, reg: [it('ceftriaxona', 2000, 'repetida', 24)] },
  { g: 'Paciente con comorbilidad', n: 'Shock séptico + noradrenalina + ceftriaxona', H: 24, t: 2, pt: { conds: { sepsis: { st: 'shock' } } }, reg: [it('noradrenalina', 0.15, 'continua', 24, 0.5), it('ceftriaxona', 2000, 'unica', 24, 0.5)] },
  { g: 'Obstetricia y casos sueltos', n: 'Preeclampsia severa + sulfato de magnesio', H: 24, t: 6, pt: { age: 'emb', trim: 3, w: 75, conds: { embarazo: { st: 'pe' } } }, reg: [it('mgso4', 4, 'unica', 24, 0.5), it('mgso4', 1, 'repetida', 1, 1)] },
  { g: 'Paciente con comorbilidad', n: 'Cetoacidosis diabética + insulina + KCl', H: 24, t: 4, pt: { conds: { dm1: { st: 'cad' } } }, reg: [it('insulina', 10, 'repetida', 6), it('kcl', 20, 'repetida', 8, 1)] },
  { g: 'Paciente con comorbilidad', n: 'Pediátrico (25 kg) con dosis adulta de tramadol', H: 24, t: 2, pt: { age: 'ped', yrs: 8, w: 25, h: 128 }, reg: [it('tramadol', 100, 'unica', 8)] },
  { g: 'Administración endovenosa', n: 'EV · Vancomicina 1 g en 10 min por VVP: síndrome del hombre rojo', H: 12, t: 0.15, reg: [it('vancomicina', 1000, 'unica', 12, 0, { dur: 10, prep: { acc: 'vvp', pres: 0, dil: 'SF', vol: 200 } })] },
  { g: 'Administración endovenosa', n: 'EV · KCl 20 mEq en 100 mL pasado en 5 min por VVP', H: 6, t: 0.05, reg: [it('kcl', 20, 'unica', 8, 0, { dur: 5, prep: { acc: 'vvp', pres: 0, dil: 'SF', vol: 100 } })] },
  { g: 'Administración endovenosa', n: 'EV · KCl 20 mEq en 500 mL en 2 h por VVP (correcto)', H: 6, t: 1, reg: [it('kcl', 20, 'unica', 8, 0, { dur: 120, prep: { acc: 'vvp', pres: 0, dil: 'SF', vol: 500 } })] },
  { g: 'Administración endovenosa', n: 'EV · Fenitoína 1 g en SG 5 % en 10 min por VVP (adulto mayor)', H: 24, t: 0.1, pt: { age: 'mayor', conds: { epi: { st: 'crisis' } } }, reg: [it('fenitoina', 1000, 'unica', 8, 0, { dur: 10, prep: { acc: 'vvp', pres: 0, dil: 'SG5', vol: 100 } })] },
  { g: 'Administración endovenosa', n: 'EV · Fenitoína 1 g en SF por CVC en 40 min (correcto)', H: 24, t: 0.5, pt: { age: 'mayor', conds: { epi: { st: 'crisis' } } }, reg: [it('fenitoina', 1000, 'unica', 8, 0, { dur: 40, prep: { acc: 'cvc', pres: 0, dil: 'SF', vol: 200 } })] },
  { g: 'Administración endovenosa', n: 'EV · Shock séptico con noradrenalina por VVP', H: 12, t: 1, pt: { conds: { sepsis: { st: 'shock' } } }, reg: [it('noradrenalina', 0.2, 'continua', 24, 0, { prep: { acc: 'vvp', pres: 0, dil: 'SG5', bagAmt: 8000, vol: 250 } }), it('ceftriaxona', 2000, 'unica', 24, 0)] },
  { g: 'Obstetricia y casos sueltos', n: 'Embarazada: hemorragia posparto + oxitocina', H: 12, t: 1, pt: { age: 'emb', trim: 3, w: 72, conds: { embarazo: { st: 'hpp' } } }, reg: [it('oxitocina', 10, 'continua', 24, 0)] },
  { g: 'Obstetricia y casos sueltos', n: 'Fenitoína crónica + midazolam: inducción de CYP3A4', H: 12, t: 1, reg: [it('fenitoina', 100, 'cronica', 8, 0, { rt: 'oral' }), it('midazolam', 3, 'unica', 4, 0.5)] },
  { g: 'Punto de partida', n: 'Régimen vacío', H: 72, t: 2, reg: [] }
];
const DEFECC = () => ({ mode: 'none', dose: 25, ivl: 48, dur: 4, t0: 12, ecmo: false });
const DEFPT = () => ({ ecc: DEFECC(), w: 70, h: 172, sex: 'M', build: 'prom', yrs: 35, emb: false, trim: 3, age: 'joven', clcr: 100, glu0: 95, CYP2D6: 'NM', CYP2C19: 'NM', CYP2C9: 'NM', CYP3A4: 'NM', conds: {}, kpMode: KPMODE, kpComp: 'humana', kpMeth: 'comb' });
let KPMODE = 'esc';
const PAIN_XY = { cabeza: [[150, 34]], torax: [[150, 180]], abdomen: [[150, 272]], lumbar: [[132, 262], [168, 262]], msup: [[66, 236], [234, 236]], minf: [[124, 420], [176, 420]], artic: [[123, 456], [177, 456], [52, 328], [248, 328]], general: [[150, 34], [150, 180], [150, 272], [70, 220], [230, 220], [124, 420], [176, 420]] };
const DIST_XY = { snc: [[150, 38]], pulmones: [[124, 190], [180, 184]], corazon: [[161, 201]], higado: [[128, 249]], rinones: [[116, 273], [184, 270]], estomago: [[181, 251]], intestino: [[150, 295]], musculo: [[122, 390], [80, 196]], vasos: [[153, 236], [124, 520]], utero: [[150, 306]], grasa: [[106, 284], [194, 284]], lumen: [[176, 262], [150, 301]] };

const S = {
  reg: [], pt: DEFPT(), dist: 'all', hsim: null, tis: 'snc',
  H: 24, t: 1.5, layers: { skin: 1, musc: 0, bone: 0, vasc: 1, org: 1, nerv: 1, lymph: 0, dis: 1, dist: 1, acc: 1 }, sel: null, grp: 'all', q: '',
  view: 'ant', region: 'all', vbAnim: null,
  sim: null, iso: null, ser: null, pkA: [], tbA: [], otros: [], tb: { vista: 'compat', q: '', filtro: '', grav: '', cond: '', sel: null, todo: false, a: '', b: '', modo: 'Y', solv: '' }, cur: null, playing: false, uid: 1,
  popOn: false, popN: 100, pop: null, tdm: { id: null, by: {} }, pkpd: null, evalOn: false, ev: null, evLog: [], evCurso: [], evWho: '', spd: 12, scrub: false
};
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = (v, dp) => Number(v).toLocaleString('es-CL', { minimumFractionDigits: dp, maximumFractionDigits: dp });
function fc(v) { const a = Math.abs(v); const dp = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : a >= 0.1 ? 3 : 4; return nf(v, dp); }
const colorOf = di => S.reg[di] ? S.reg[di].color : '#888';

/* ---------- cuerpo SVG ---------- */
// Figura anatómica en posición frontal con proporciones reales (cabeza = 1/7,5 de la talla; pubis a media altura;
// las manos llegan a medio muslo). Las coordenadas se escriben como (distancia a la línea media, altura) y `mk` las
// lleva a cada lado, de modo que todo lo simétrico se dibuja una vez. El relleno de cada órgano lo escribe el motor
// (clase .org); el volumen va en capas aparte (.sh) y el detalle interno en trazos (.dt), para no perder el recoloreo.
function bodySVG(view) {
  /* Espejo respecto de la línea media (x = 150). Antes se hacía con una expresión regular sobre pares «x,y»,
     que servía para M/L/C pero destrozaba los arcos: en «a2.2,2.2 0 1,0 0.1,0» reflejaba el radio y el
     indicador de arco mayor como si fueran coordenadas (quedaba «a147.8,2.2 0 149,0 …») y el navegador
     descartaba el trazo completo. Ahora se recorre el camino por comandos y cada parámetro se trata según lo
     que es: las x absolutas se reflejan, las relativas solo cambian de signo, los radios y la rotación no se
     tocan y el sentido de giro del arco se invierte, que es lo que hace que el reflejo sea el mismo dibujo. */
  const NARG = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  const mk = (d, s) => {
    const tk = d.match(/[astvzqmhlc]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    const out = []; let cmd = 'm', i = 0;
    const fx = (v, abs) => +((abs ? 150 : 0) + s * +v).toFixed(4);
    while (i < tk.length) {
      if (/[a-z]/i.test(tk[i])) { cmd = tk[i]; out.push(tk[i]); i++; continue; }
      const k = cmd.toLowerCase(), n = NARG[k], abs = cmd === cmd.toUpperCase();
      if (n == null) { out.push(tk[i]); i++; continue; }
      const p = tk.slice(i, i + n); i += n;
      if (k === 'a') { if (s < 0) p[4] = p[4] === '1' ? '0' : '1'; p[5] = fx(p[5], abs); }   // rx ry rot laf sf x y
      else if (k === 'h') p[0] = fx(p[0], abs);
      else if (k === 'v') { /* sin componente x */ }
      else for (let j = 0; j < n; j += 2) p[j] = fx(p[j], abs);
      out.push(p.join(','));
    }
    return out.join(' ');
  };
  const two = (d, f) => f(mk(d, -1), -1) + f(mk(d, 1), 1);
  const sh = (d, g) => '<path class="sh" d="' + d + '" fill="url(#' + (g || 'shV') + ')"/>';
  const shE = (cx, cy, rx, ry, g) => '<ellipse class="sh" cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="url(#' + (g || 'shD') + ')"/>';
  // silueta: medio cuerpo, del cuello al pie y de vuelta por la entrepierna (se cierra sola por la línea media)
  const SIL = 'M-0.6,92 L11,92 L12,110 C22,117 40,119 54,124 C66,127 74,137 75,152 C76,168 76,182 77,196 C78,212 82,222 85,234 C89,252 93,276 97,302 C99,312 101,320 103,328 C106,338 107,350 104,362 C102,368 98,370 96,366 C95,358 95,350 93,344 C90,346 87,342 88,336 C89,330 90,326 90,322 C86,300 80,270 74,244 C72,232 68,222 66,208 C64,194 62,180 58,168 C56,186 52,206 48,226 C45,240 42,250 41,260 C42,272 47,284 51,300 C54,316 55,336 54,360 C52,392 46,424 41,448 C39,458 39,468 41,478 C44,494 44,516 40,540 C36,558 32,570 31,582 C32,590 38,598 40,603 C40,608 30,609 22,608 C16,608 12,604 13,596 C15,588 16,582 16,576 C15,556 12,530 12,506 C12,490 14,476 14,462 C13,448 12,440 11,430 C9,400 5,360 2,326 L-0.6,324';
  const HEAD = 'M-0.6,16 C15,16 26,28 26,46 C26,52 25.5,58 25,62 C24,74 17,88 8,94 C5,96 2,97 -0.6,97';
  const EAR = 'M25.5,51 C30,49 31.5,57 29.5,64 C28.5,68 26,70 24.8,67';
  const M = {   // músculos (medio cuerpo)
    delt: 'M54,125 C66,128 75,138 75,154 C74,164 70,172 66,176 C60,166 56,150 54,125 Z',
    pec: 'M4,132 C20,128 44,128 56,136 C58,150 54,164 46,172 C34,180 16,180 4,174 Z',
    bic: 'M62,172 C68,170 74,180 75,196 C76,210 72,224 68,226 C62,220 60,200 62,172 Z',
    ant: 'M70,238 C78,234 86,240 88,256 C92,276 94,298 94,316 C90,318 86,316 86,312 C82,290 76,264 70,238 Z',
    rect: 'M-0.4,184 C8,182 14,186 15,196 L13,300 C12,310 6,316 -0.4,318',
    obl: 'M18,198 C30,201 42,207 47,223 C44,240 42,252 42,262 C44,276 48,286 50,296 C40,301 28,304 16,304 L17,200 Z',
    quad: 'M50,305 C54,330 54,360 52,390 C48,420 44,440 40,450 C32,452 22,450 16,446 C12,420 8,370 6,333 C20,327 38,317 50,305 Z',
    pant: 'M40,480 C44,496 44,516 40,540 C36,556 33,568 31,578 L17,576 C15,556 12,530 12,506 C12,494 13,484 14,476 C22,470 34,472 40,480 Z'
  };
  // órganos (coordenadas absolutas: no son simétricos)
  const O = {
    pulmD: 'M146,134 C136,129 122,135 114,151 C106,169 103,196 104,224 C105,231 110,235 116,233 C126,229 138,227 145,223 C147,196 147,160 146,134 Z',
    pulmI: 'M154,134 C164,129 178,135 186,151 C194,169 197,196 196,224 C195,231 190,235 184,233 C178,231 173,229 169,226 C172,215 168,205 161,199 C157,180 154,156 154,134 Z',
    cor: 'M146,180 C141,188 141,201 146,209 C152,219 162,225 172,223 C179,217 181,204 179,194 C177,184 168,178 160,178 C154,177 149,177 146,180 Z',
    hig: 'M104,241 C112,229 136,227 152,231 C164,233 174,237 178,241 C172,249 160,255 146,259 C134,265 118,271 108,267 C103,259 102,249 104,241 Z',
    ves: 'M131,258 C135,256 138,260 136,265 C134,269 130,269 129,265 C128,262 129,259 131,258 Z',
    est: 'M166,235 C176,229 192,233 194,247 C196,259 186,269 172,269 C164,269 158,265 156,261 C162,261 168,257 170,251 C172,245 170,239 166,235 Z',
    baz: 'M194,237 C200,235 204,241 203,248 C202,254 198,258 194,256 C191,254 191,250 193,247 C191,243 191,239 194,237 Z',
    panc: 'M134,267 C140,261 152,265 164,263 C174,261 184,257 190,257 C192,261 182,267 170,269 C158,273 144,275 136,273 Z',
    rinD: 'M118,259 C110,259 108,271 110,279 C112,287 120,289 123,283 C125,279 122,275 122,271 C124,265 123,259 118,259 Z',
    rinI: 'M182,256 C190,256 192,268 190,276 C188,284 180,286 177,280 C175,276 178,272 178,268 C176,262 177,256 182,256 Z',
    colon: 'M110,304 L110,270 C110,263 116,261 122,264 C138,272 162,272 178,264 C184,261 190,263 190,270 L190,298 C190,306 182,310 172,308 C166,306 160,310 156,316 L150,316 L152,310 C156,302 166,298 174,300 C178,301 180,298 180,294 L180,274 C166,282 134,282 120,274 L120,304 C120,310 110,310 110,304 Z',
    delg: 'M124,286 C134,280 166,280 176,286 C180,293 178,301 170,305 C160,310 140,310 130,305 C122,301 120,293 124,286 Z',
    ut: 'M143,303 C143,299 157,299 157,303 C157,309 153,312 150,313 C147,312 143,309 143,303 Z',
    snc: 'M150,20 C162,19 171,27 171,38 C171,48 166,55 158,56 C154,57 151,56 150,55 C149,56 146,57 142,56 C134,55 129,48 129,38 C129,27 138,19 150,20 Z',
    cbl: 'M139,57 C143,60 157,60 161,57 C160,63 155,66 150,66 C145,66 140,63 139,57 Z',
    tir: 'M143,109 C142,105 147,104 149,108 L151,108 C153,104 158,105 157,109 C157,114 152,116 150,112 C148,116 143,114 143,109 Z'
  };
  // costillas: diez pares que se abren hacia abajo y vuelven al esternón por el cartílago
  const ribs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => {
    const y = 132 + i * 10.5, w = i < 7 ? 30 + i * 2.6 : 48 - (i - 6) * 3, cy = i < 7 ? y + 12 : y + 10, xs = i < 7 ? 6 : 6 + (i - 6) * 7, ye = i < 7 ? y + 9 : 205 + (i - 6) * 4;
    return two(`M5,${y - 3} C${w * 0.55},${y - 9} ${w},${y - 4} ${w},${cy - 4} C${w},${cy + 4} ${w * 0.6},${ye + 6} ${xs},${ye}`, d => `<path d="${d}"/>`);
  }).join('');
  const vert = (y0, y1, n, w) => Array.from({ length: n }, (_, i) => { const h = (y1 - y0) / n, y = y0 + i * h; return `<rect x="${150 - w / 2}" y="${y.toFixed(1)}" width="${w}" height="${(h - 1.4).toFixed(1)}" rx="1.6"/>`; }).join('');
  const boneD = [   // huesos largos (medio cuerpo): [trazo, grosor]
    ['M5,124 C22,119 44,127 62,129', 3.4],                                   // clavícula
    ['M66,142 C68,170 72,204 78,230', 6], ['M81,238 C86,268 91,300 96,326', 3.2], ['M76,239 C80,270 86,300 91,327', 3],   // húmero, radio, cúbito
    ['M95,333 L97,350 M97,333 L101,352 M99,333 L104,350 M93,334 L93,346', 1.5],   // metacarpianos
    ['M36,306 C46,312 42,330 38,350 C34,390 30,420 27,446', 7], ['M24,468 C22,500 22,540 23,576', 6], ['M34,470 C34,500 32,545 30,578', 2.6],   // fémur, tibia, peroné
    ['M22,584 L24,602 M26,584 L30,603 M29,584 L36,601', 1.8]                 // metatarsianos
  ];
  const ART = 'M162,180 C162,168 158,158 152,154 C148,151 150,146 156,146 C160,146 162,150 162,156 L156,214 L153,270 M153,270 C146,282 136,296 130,312 C126,330 124,390 124,452 L124,578 M153,270 C160,282 170,296 174,312 C177,330 178,390 177,452 L176,578 M152,150 C148,138 146,122 144,100 L141,72 M158,148 C160,136 158,120 157,100 L160,72 M156,147 C172,138 196,132 212,136 C218,150 221,176 226,200 L236,236 L246,318 M150,150 C132,138 106,132 88,136 C82,150 79,176 74,200 L64,236 L54,318 M154,262 L176,266 M153,264 L126,270';
  const VEN = 'M146,186 L146,150 M146,150 C150,138 150,122 152,100 L156,74 M146,150 C142,138 138,122 138,100 L136,74 M146,152 C130,142 108,138 92,142 C86,156 84,180 80,204 L70,238 L58,322 M147,152 C166,142 192,138 208,142 C214,156 216,180 220,204 L230,238 L242,322 M146,210 L147,274 M147,274 C140,286 132,298 127,314 C122,336 120,392 120,452 L120,578 M147,274 C156,286 168,298 171,314 C174,336 174,392 173,452 L172,578 M147,266 L122,274 M148,262 L178,270';
  const DEFS = `
  <defs>
    <linearGradient id="shV" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".30"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".7" stop-color="#000" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".26"/>
    </linearGradient>
    <linearGradient id="shL" x1="0" y1="0" x2="1" y2="0.55">
      <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/>
    </linearGradient>
    <linearGradient id="shR" x1="1" y1="0" x2="0" y2="0.55">
      <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/>
    </linearGradient>
    <radialGradient id="shD" cx=".34" cy=".26" r=".88">
      <stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/>
    </radialGradient>
    <linearGradient id="skinL" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity=".16"/><stop offset=".35" stop-color="#fff" stop-opacity=".10"/><stop offset="1" stop-color="#fff" stop-opacity=".30"/>
    </linearGradient>
    <linearGradient id="skinR" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity=".30"/><stop offset=".65" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".20"/>
    </linearGradient>
    <linearGradient id="boneG" x1="0" y1="0" x2="1" y2="0.25">
      <stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#000" stop-opacity=".18"/>
    </linearGradient>
    <filter id="soft" x="-12%" y="-10%" width="126%" height="122%"><feDropShadow dx="1.5" dy="2.5" stdDeviation="2.6" flood-color="#000" flood-opacity=".18"/></filter>
    <filter id="softer" x="-20%" y="-20%" width="142%" height="142%"><feDropShadow dx="1" dy="1.6" stdDeviation="1.7" flood-color="#000" flood-opacity=".24"/></filter>
  </defs>`;
  if (view === 'post') return DEFS + bodyPost({ two, sh, shE, vert, ribs, boneD, SIL, HEAD, EAR, O });
  return DEFS + `
  <g id="L-skin">
    <g filter="url(#soft)" fill="var(--skin)" stroke="var(--skin-line)" stroke-width="1.1" stroke-linejoin="round">
      ${two(SIL, d => `<path d="${d}"/>`)}
      ${two(EAR, d => `<path d="${d}"/>`)}
      ${two(HEAD, d => `<path d="${d}"/>`)}
    </g>
    ${two(SIL, (d, s) => `<path class="sh" d="${d}" fill="url(#${s < 0 ? 'skinL' : 'skinR'})"/>`)}
    ${two(HEAD, (d, s) => `<path class="sh" d="${d}" fill="url(#${s < 0 ? 'skinL' : 'skinR'})"/>`)}
    <g class="dt" stroke="var(--skin-line)" stroke-opacity=".9">
      ${two('M5,53 C9,50.5 15,51 19,54', d => `<path d="${d}"/>`)}
      <path d="M150,58 C149,66 146.5,72 145.5,75 C147,78 153,78 154.5,75"/><path d="M143,84 C147,86.5 153,86.5 157,84" stroke-width="1.3"/><path d="M146,89.5 C148.5,90.5 151.5,90.5 154,89.5" stroke-opacity=".5"/>
      ${two('M10,98 C9,106 5,116 1,121', d => `<path d="${d}" stroke-opacity=".55"/>`)}
      ${two('M4,124 C20,119 42,126 58,128', d => `<path d="${d}" stroke-opacity=".7"/>`)}
      ${two('M6,174 C20,182 38,180 48,170', d => `<path d="${d}" stroke-opacity=".55"/>`)}
      ${two('M26,160 a2.2,2.2 0 1,0 0.1,0', d => `<path d="${d}" stroke-opacity=".6"/>`)}
      <path d="M150,130 L150,214" stroke-opacity=".35"/><path d="M150,222 L150,262" stroke-opacity=".3"/><ellipse cx="150" cy="268" rx="2" ry="2.6" stroke-opacity=".8"/>
      ${two('M12,200 C13,230 12,258 10,290 M42,262 C36,286 22,306 4,318', d => `<path d="${d}" stroke-opacity=".3"/>`)}
      ${two('M20,444 C24,452 32,454 38,448 M18,470 C24,476 32,476 38,470 M27,490 C28,520 26,548 24,570', d => `<path d="${d}" stroke-opacity=".4"/>`)}
      ${two('M94,346 L96,364 M97,347 L100,365 M100,346 L103,360', d => `<path d="${d}" stroke-opacity=".5" stroke-width=".8"/>`)}
      ${two('M22,600 L22,607 M27,600 L27,607 M32,600 L33,607', d => `<path d="${d}" stroke-opacity=".5" stroke-width=".8"/>`)}
    </g>
  </g>
  <g id="L-bone">
    <g fill="none" stroke="var(--bone)" stroke-linecap="round" stroke-linejoin="round" filter="url(#softer)">
      <g stroke-width="1.6">
        ${two('M-0.5,18 C13,18 23,29 23,46 C23,56 22,64 20,70 C18,80 12,90 5,93 L-0.5,94', d => `<path d="${d}"/>`)}
        ${two('M5,56 C9,53 16,54 17,60 C17,65 12,67 8,66 C5,65 4,60 5,56 Z', d => `<path d="${d}"/>`)}
        <path d="M150,64 L147,74 L153,74 Z"/><path d="M141,82 L159,82 M141,85 L159,85" stroke-width="1"/>
        ${two('M20,70 C19,80 13,89 5,92', d => `<path d="${d}" stroke-width="2.4"/>`)}
      </g>
      <g fill="var(--bone)" stroke="none">${vert(98, 124, 6, 9)}${vert(216, 282, 5, 15)}
        <path d="M144,128 L156,128 L157,140 L154,200 L150,214 L146,200 L143,140 Z"/>
        <path d="M141,283 L159,283 L154,304 L150,310 L146,304 Z"/>
      </g>
      <g stroke-width="2.3">${ribs}</g>
      <g stroke-width="2.6" fill="none">
        ${two('M9,286 C18,268 44,266 50,280 C52,292 45,304 35,310 C28,314 22,318 14,322 C8,324 4,322 2,317', d => `<path d="${d}"/>`)}
        ${two('M12,316 a5,3.4 0 1,0 10,0 a5,3.4 0 1,0 -10,0', d => `<path d="${d}" stroke-width="1.6"/>`)}
        ${two('M42,134 C52,132 62,132 64,138 C60,152 52,170 46,178 C42,166 40,150 42,134 Z', d => `<path d="${d}" stroke-width="1.4" stroke-opacity=".7"/>`)}
      </g>
      ${boneD.map(([d, w]) => two(d, p => `<path d="${p}" stroke-width="${w}"/>`)).join('')}
      ${two('M36,306 a5.5,5.5 0 1,0 0.1,0 M64,136 a6,6 0 1,0 0.1,0 M27,451 a6,7 0 1,0 0.1,0', d => `<path d="${d}" fill="var(--bone)" stroke="none"/>`)}
    </g>
    <g class="sh" fill="none" stroke="url(#boneG)" stroke-linecap="round">${boneD.slice(0, 7).map(([d, w]) => two(d, p => `<path d="${p}" stroke-width="${w}"/>`)).join('')}</g>
  </g>
  <g id="L-musc">
    <g class="org-g" data-o="musculo">
      ${['delt', 'pec', 'bic', 'ant', 'rect', 'obl', 'quad', 'pant'].map(k => two(M[k], d => `<path class="org" data-o="musculo" d="${d}"/>`)).join('')}
    </g>
    <g class="sh">${['delt', 'pec', 'bic', 'ant', 'obl', 'quad', 'pant'].map(k => two(M[k], (d, s) => sh(d, s < 0 ? 'shL' : 'shR'))).join('')}${two(M.rect, d => sh(d))}</g>
    <g class="dt">
      <path d="M137,206 L163,206 M136.5,228 L163.5,228 M136.5,250 L163.5,250 M137,274 L163,274 M150,186 L150,316" stroke-opacity=".45"/>
      ${two('M8,138 C24,146 40,152 54,150 M10,152 C26,160 40,164 52,160 M22,202 L44,214 M21,214 L45,228 M20,228 L43,242', d => `<path d="${d}" stroke-opacity=".28"/>`)}
      ${two('M30,322 C30,360 28,410 26,444 M44,330 C44,370 40,410 36,446 M16,340 C17,380 19,420 21,446 M27,486 C28,516 26,548 24,572', d => `<path d="${d}" stroke-opacity=".28"/>`)}
      ${two('M66,140 C68,152 68,164 66,174 M68,180 C70,196 70,212 68,224 M78,244 C83,266 88,292 90,314', d => `<path d="${d}" stroke-opacity=".28"/>`)}
    </g>
  </g>
  <g id="L-vasc" stroke-linecap="round" stroke-linejoin="round">
    <path class="org vs ven" data-o="vasos" stroke-width="2.4" d="${VEN}"><title>Sistema venoso: cavas, yugulares, subclavias, ilíacas y femorales</title></path>
    <path class="org vs art" data-o="vasos" stroke-width="2.4" d="${ART}"><title>Sistema arterial: aorta, carótidas, subclavias, renales, ilíacas y femorales</title></path>
    <path class="dt" stroke="var(--art)" stroke-opacity=".75" stroke-width="4.2" d="M162,180 C162,168 158,158 152,154 C148,151 150,146 156,146 C160,146 162,150 162,156 L158,196"/>
    <path class="dt" stroke="var(--ven)" stroke-opacity=".75" stroke-width="4" d="M146,186 L146,152 M146,212 L147,270"/>
    <g class="dt" stroke-opacity=".4" stroke-width=".9">
      <path d="M124,578 L120,598 M124,578 L128,600 M176,578 L172,600 M176,578 L180,598" stroke="var(--art)"/>
      <path d="M54,318 L52,344 M54,318 L57,346 M246,318 L243,346 M246,318 L248,344" stroke="var(--art)"/>
      <path d="M141,72 C136,60 134,48 136,38 M160,72 C164,60 166,48 164,38 M141,72 C146,62 148,52 148,42 M160,72 C155,62 152,52 152,42" stroke="var(--art)"/>
    </g>
  </g>
  <g id="L-org">
    <path fill="none" stroke="var(--o-line)" stroke-width="5" stroke-linecap="round" d="M150,99 L150,150 M150,150 L139,162 M150,150 L161,160"/>
    <path fill="none" stroke="var(--o-lung)" stroke-width="3" stroke-linecap="round" d="M150,99 L150,150 M150,150 L139,162 M150,150 L161,160"/>
    <path class="dt" d="M147.6,103 L152.4,103 M147.6,108 L152.4,108 M147.6,118 L152.4,118 M147.6,123 L152.4,123 M147.6,128 L152.4,128 M147.6,133 L152.4,133 M147.6,138 L152.4,138 M147.6,143 L152.4,143" stroke-width=".8" stroke-opacity=".6"/>
    <path class="org" data-o="tiroides" fill="var(--o-thy)" d="${O.tir}"/>
    ${sh(O.tir)}
    <path class="dt" d="M153,112 C156,150 160,200 166,234" stroke="var(--o-gi)" stroke-width="3" stroke-opacity=".8"><title>Esófago</title></path>
    <g id="g-lungs">
      <g filter="url(#softer)">
        <path class="org" data-o="pulmones" fill="var(--o-lung)" d="${O.pulmD}"/>
        <path class="org" data-o="pulmones" fill="var(--o-lung)" d="${O.pulmI}"/>
      </g>
      <g class="sh">${sh(O.pulmD, 'shL')}${sh(O.pulmI, 'shR')}</g>
      <path class="dt" d="M145,176 C134,178 120,182 106,196 M145,200 C134,202 124,208 112,222 M156,172 C168,180 180,194 192,214" stroke-opacity=".5"><title>Cisuras: el pulmón derecho tiene tres lóbulos y el izquierdo dos</title></path>
      <path class="dt" d="M139,162 C132,168 126,176 121,188 M139,162 C134,174 132,190 132,206 M139,162 C130,160 122,158 116,160 M161,160 C168,166 175,174 180,186 M161,160 C166,170 168,180 170,192 M161,160 C169,156 177,154 183,156" stroke-opacity=".3"/>
    </g>
    <g id="g-heart">
      <g filter="url(#softer)"><path class="org" data-o="corazon" fill="var(--o-heart)" d="${O.cor}"/></g>
      ${sh(O.cor, 'shD')}
      <path class="dt" d="M158,180 C155,192 157,208 166,222" stroke-opacity=".5"/>
      <path class="dt" d="M158,184 C164,190 170,196 174,206 M157,186 C151,190 147,196 146,204" stroke="var(--art)" stroke-opacity=".55" stroke-width=".9"/>
      <path class="dt" d="M146,192 C152,190 160,190 168,186" stroke-opacity=".3"/>
    </g>
    <path class="dt" d="M103,238 C114,224 138,222 150,229 C162,222 186,224 197,238" stroke-opacity=".5" stroke-width="1.4"><title>Diafragma</title></path>
    <g filter="url(#softer)">
      <path class="org" data-o="rinones" fill="var(--o-kid)" d="${O.rinD}"/>
      <path class="org" data-o="rinones" fill="var(--o-kid)" d="${O.rinI}"/>
    </g>
    ${sh(O.rinD, 'shD')}${sh(O.rinI, 'shD')}
    <!-- Riñón por dentro (pirámides hacia el hilio), suprarrenales y uréteres hasta la vejiga: así se ve que la
         diuresis del panel sale de aquí y no de un número suelto. -->
    <path class="dt" d="M114,256 C116,252 121,253 122,257 M186,253 C184,249 179,250 178,254" stroke-width="2.4" stroke-opacity=".5"><title>Glándulas suprarrenales</title></path>
    <g class="dt" stroke-opacity=".5" stroke-width=".8">
      <path d="M112,264 L119,268 M111,272 L119,273 M112,280 L119,278"/>
      <path d="M188,261 L181,265 M189,269 L181,270 M188,277 L181,275"/>
    </g>
    <path class="dt" d="M123,274 C128,280 132,292 138,304 C141,310 144,315 146,317" stroke-opacity=".5" stroke-width="1.1"/>
    <path class="dt" d="M177,271 C172,278 168,292 162,304 C159,310 156,315 154,317" stroke-opacity=".5" stroke-width="1.1"/>
    <g filter="url(#softer)">
      <path class="org" data-o="intestino" fill="var(--o-int)" d="${O.baz}"><title>Bazo — el modelo lo agrupa con el lecho esplácnico (intestino y bazo) porque ambos drenan por la vena porta, de modo que comparten el mismo paso hepático</title></path>
      <path class="org" data-o="pancreas" fill="var(--o-panc)" d="${O.panc}"/>
      <path class="org" data-o="estomago" fill="var(--o-gi)" d="${O.est}"/>
      <path class="org" data-o="higado" fill="var(--o-liver)" d="${O.hig}"/>
      <path class="org" data-o="intestino" fill="var(--o-int)" d="${O.delg}"><title>Intestino delgado</title></path>
      <path class="org" data-o="intestino" fill="var(--o-int)" d="${O.colon}"><title>Colon</title></path>
    </g>
    <g class="sh">
      ${sh(O.baz, 'shD')}${sh(O.panc, 'shV')}${sh(O.est, 'shD')}${sh(O.hig, 'shV')}${sh(O.delg, 'shD')}${sh(O.colon, 'shV')}
    </g>
    <path d="${O.ves}" fill="#7FA36A" stroke="var(--o-line)" stroke-width=".8" pointer-events="none"><title>Vesícula biliar</title></path>
    <path class="dt" d="M150,231 C148,240 146,250 144,259" stroke-opacity=".45"><title>Ligamento falciforme: separa los lóbulos derecho e izquierdo</title></path>
    <path class="dt" d="M110,250 C124,244 138,242 148,244 M112,260 C122,256 132,254 142,254" stroke-opacity=".22"/>
    <path class="dt" d="M176,240 C182,244 186,250 186,258 M172,246 C177,250 179,256 176,262" stroke-opacity=".3"/>
    <path class="dt" stroke-width=".9" stroke-opacity=".35" d="M110,276 L120,276 M110,284 L120,284 M110,292 L120,292 M110,300 L120,300 M180,276 L190,276 M180,284 L190,284 M180,292 L190,292 M128,266 L127,275 M138,269 L138,279 M150,271 L150,281 M162,269 L162,279 M172,266 L173,275"/>
    <path class="dt" stroke-width="1.1" stroke-opacity=".32" d="M128,290 C136,284 144,294 152,288 C160,282 166,292 173,288 M127,298 C135,304 143,294 151,300 C159,306 166,296 173,300 M134,305 C142,301 156,307 166,304"/>
    <path class="org" data-o="utero" fill="var(--o-uter)" d="${O.ut}"/>
    ${sh(O.ut, 'shD')}
    <ellipse class="org" data-o="rinones" fill="var(--o-blad)" stroke="var(--o-line)" cx="150" cy="320" rx="9" ry="5.5"><title>Vejiga — la diuresis del panel renal sale por aquí: riñón, uréter y vejiga son el mismo compartimento del modelo</title></ellipse>
    ${shE(150, 320, 9, 5.5)}
  </g>
  <g id="L-nerv">
    <path fill="none" stroke="var(--o-snc)" stroke-width="2.4" stroke-linecap="round" d="M150,64 L150,262"/>
    <path fill="none" stroke="var(--o-snc)" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" d="M150,262 L147,300 M150,262 L153,300 M150,112 C138,118 120,124 98,134 C86,150 82,180 78,204 L88,240 L98,322 M150,116 C140,124 122,130 104,138 M150,112 C162,118 180,124 202,134 C214,150 218,180 222,204 L212,240 L202,322 M150,116 C160,124 178,130 196,138 M150,268 C142,284 132,300 128,318 C124,350 122,400 123,452 L122,580 M150,274 C144,290 138,304 136,320 C134,352 132,400 131,440 M150,268 C158,284 168,300 172,318 C176,350 178,400 177,452 L178,580 M150,274 C156,290 162,304 164,320 C166,352 168,400 169,440"/>
    <g fill="none" stroke="var(--o-snc)" stroke-width=".9" stroke-opacity=".7" stroke-linecap="round">${[140, 151, 162, 173, 184, 195, 206, 217, 228].map(y => `<path d="M150,${y} C140,${y + 2} 126,${y + 5} 112,${y + 12} M150,${y} C160,${y + 2} 174,${y + 5} 188,${y + 12}"/>`).join('')}</g>
    <g filter="url(#softer)"><path class="org" data-o="snc" fill="var(--o-snc)" d="${O.snc}"/></g>
    ${sh(O.snc, 'shD')}
    <path class="dt" d="M150,21 L150,55" stroke-width="1.1" stroke-opacity=".6"><title>Cisura interhemisférica</title></path>
    <path class="dt" d="M135,28 C141,31 138,37 145,39 M131,38 C138,39 136,45 144,47 M133,49 C139,47 142,52 147,52 M141,23 C143,27 147,28 148,32 M165,28 C159,31 162,37 155,39 M169,38 C162,39 164,45 156,47 M167,49 C161,47 158,52 153,52 M159,23 C157,27 153,28 152,32" stroke-opacity=".5"/>
    <path class="dt" d="M141,60 C146,62 154,62 159,60 M143,63 C147,64.5 153,64.5 157,63" stroke-opacity=".4" stroke-width=".8"/>
  </g>
  <g id="L-lymph">
    <path fill="none" stroke="var(--o-lymph)" stroke-width="1.5" stroke-dasharray="3 3" d="M152,290 L152,150 C152,136 146,128 140,124"><title>Conducto torácico</title></path>
    <ellipse class="org" data-o="linfa" fill="var(--o-lymph)" cx="150" cy="158" rx="8" ry="7"><title>Timo</title></ellipse>
    <ellipse class="org" data-o="linfa" fill="var(--o-lymph)" cx="200" cy="247" rx="4.5" ry="9"><title>Bazo (tejido linfoide)</title></ellipse>
    <g class="sh">${shE(150, 158, 8, 7)}${shE(200, 247, 4.5, 9)}</g>
    ${[[139, 106], [161, 106], [137, 114], [163, 114], [96, 168], [204, 168], [100, 174], [200, 174], [144, 284], [156, 286], [150, 292], [128, 316], [172, 316], [124, 322], [176, 322]].map(([x, y]) => `<circle class="org" data-o="linfa" fill="var(--o-lymph)" cx="${x}" cy="${y}" r="3"/>`).join('')}
  </g>
  <path id="flow" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 7" d="${ART}"/>
  <g id="L-dist"></g>
  <g id="L-acc">
    <g id="cat-vvp" class="cat"><circle class="org halo" data-o="acceso" cx="60" cy="292" r="8"/><path d="M52,300 L66,286" stroke="var(--ink)" stroke-width="2.2" stroke-linecap="round"/><rect x="42" y="296" width="10" height="7" rx="2" fill="var(--o-acc)" stroke="var(--o-line)"/></g>
    <g id="cat-cvc" class="cat"><circle class="org halo" data-o="acceso" cx="166" cy="124" r="8"/><path d="M182,108 L166,124" stroke="var(--ink)" stroke-width="2.2" stroke-linecap="round"/><rect x="182" y="100" width="10" height="7" rx="2" fill="var(--o-acc)" stroke="var(--o-line)"/></g>
  </g>
  <g id="L-dis"></g>
  <g id="eyes">${two('M5,60.5 C8,57 14,57 17,60.5 C14,63.6 8,63.6 5,60.5 Z', d => `<path d="${d}" fill="#FFFFFF" stroke="var(--skin-line)"/>`)}<circle id="pupL" cx="139" cy="60.4" r="2" fill="var(--ink)"/><circle id="pupR" cx="161" cy="60.4" r="2" fill="var(--ink)"/></g>
  `;
}
const ORGBASE = { acceso: '--o-acc', snc: '--o-snc', corazon: '--o-heart', pulmones: '--o-lung', higado: '--o-liver', estomago: '--o-gi', intestino: '--o-int', pancreas: '--o-panc', rinones: '--o-kid', tiroides: '--o-thy', linfa: '--o-lymph', musculo: '--o-musc', utero: '--o-uter' };

/* ---------- simulación ---------- */
// Los paneles llevan content-visibility: lo que no está en pantalla no se compone, y eso lleva el
// cuadro del cursor de tiempo de 184 a 114 ms. A cambio, el navegador ESTIMA el alto de lo que nunca
// compuso, y esa estimación hacía saltar la barra de desplazamiento hasta 6000 px al recorrer la
// página. Una pasada de medición —un cuadro con todo compuesto— le deja el alto real de cada panel y
// el salto baja a 89 px. Cuesta unos 380 ms, así que se hace al cargar y tras cambiar el régimen,
// con retardo, nunca mientras se arrastra el cursor (que no pasa por aquí).
let medirT = 0;
function medirPaneles() {
  clearTimeout(medirT);
  medirT = setTimeout(() => {
    document.body.classList.add('midiendo');
    void document.documentElement.scrollHeight;          // fuerza la composición
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('midiendo')));
  }, 450);
}

function recompute() {
  if (S.t > S.H) S.t = S.H;
  if (S.reg.length) {
    S.sim = simulate(S.reg, S.pt, S.H, true);
    S.iso = simulate(S.reg, S.pt, S.H, false);
    S.ser = pdSeries(S.sim, 200);
    S.pkA = pkAlerts(S.sim, S.iso);
    S.hsim = isHealthy() ? null : simulate(S.reg, healthyPt(S.pt.w, S.pt.kpMode), S.H, true);
  } else { S.sim = null; S.ser = null; S.pkA = []; S.hsim = null; }
  S.tbA = alertasTabla();
  renderPatientSummary();
  renderRegimen(); renderPKPD(); renderPK(); renderKp(); renderAll(); renderTDM(); renderEval(); runPop();
  medirPaneles();   // el alto de los paneles cambió: hay que volver a medirlos (con retardo)
}
function isHealthy() { const p = S.pt; return p.age === 'joven' && p.clcr >= 90 && !Object.keys(p.conds).length && ['CYP2D6', 'CYP2C19', 'CYP2C9', 'CYP3A4'].every(k => p[k] === 'NM'); }
function idxNow() { return S.sim ? clamp(Math.round(S.t / DT), 0, S.sim.N - 1) : 0; }
function emptyPD() {
  const v = Object.assign({}, baselineV(S.pt));
  const M = patientModel(S.pt); const fake = { comps: [], reg: [], pt: S.pt, M, inhArr: {}, inhBy: {} };
  const ctx = ruleCtx(fake, 0, { a: {}, ct: {} }, {}); const alerts = [];
  DIS.forEach((r, i) => { const o = r(ctx, v); if (!o) return; (Array.isArray(o) ? o : [o]).forEach((x, j) => { x.id = `dis-${i}-${j}`; x.type = 'Fármaco–enfermedad'; x.drugs = []; alerts.push(x); }); });
  return { a: {}, ct: {}, v, alerts };
}
let raf = 0;
function renderAll() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    S.cur = S.sim ? pdAt(S.sim, idxNow()) : emptyPD();
    renderTime(); renderBody(); renderMonitor(); renderReceptors(); renderAlerts(); renderMort(); updatePKCursor(); renderBrain(); renderHeart();
  });
}

/* ---------- actividad cerebral ---------- */
// Espectrograma (frecuencia contra tiempo, color = potencia en dB) y monitor de conciencia. El espectrograma se
// repinta solo cuando cambia la simulación; el cursor, el índice y el trazo crudo, en cada instante.
const EEGMAP = [[0, [5, 9, 40]], [0.2, [22, 50, 150]], [0.4, [20, 140, 170]], [0.58, [60, 180, 80]], [0.75, [235, 215, 60]], [0.9, [235, 110, 40]], [1, [200, 30, 40]]];
function eegColor(x) { x = clamp(x, 0, 1); for (let i = 1; i < EEGMAP.length; i++) if (x <= EEGMAP[i][0]) { const [a, ca] = EEGMAP[i - 1], [b, cb] = EEGMAP[i], u = (x - a) / (b - a); return [0, 1, 2].map(k => Math.round(ca[k] + u * (cb[k] - ca[k]))); } return EEGMAP[EEGMAP.length - 1][1]; }
let eegBase = null, eegSer = null;
function renderBrain() {
  const sec = $('#eegp'); if (!sec) return;
  const cv = $('#eegdsa'), tr = $('#eegtr'), ser = S.ser;
  const e = eegAt(S.sim || { reg: [] }, S.sim ? idxNow() : 0, S.cur);
  // --- monitor de conciencia ---
  const col = e.drv.ict > 0.2 ? '#FF8A5C' : e.idx >= 80 ? '#E6ECEA' : e.idx >= 60 ? '#E3C44A' : e.idx >= 40 ? '#4CC08A' : e.idx >= 20 ? '#5AA0E6' : '#A98BF2';
  const B = e.bandas, mon = $('#eegmon');
  if (!mon.firstChild) mon.innerHTML = `<div class="lab">Índice de profundidad hipnótica (0–100)</div><div class="big" data-e="idx"></div><div class="zona" data-e="zona"></div>
    <div class="eegbar" aria-hidden="true"><i data-e="mk"></i></div><div class="eegticks" aria-hidden="true"><span>0</span><span>20</span><span>40</span><span>60</span><span>80</span><span>100</span></div>
    <div class="row"><div><span class="lab" title="Tasa de supresión: porcentaje del tiempo con EEG isoeléctrico">TS</span><b data-e="sr"></b></div><div><span class="lab" title="Frecuencia bajo la cual está el 95 % de la potencia">SEF95 Hz</span><b data-e="sef"></b></div><div><span class="lab" title="Actividad muscular frontal">EMG</span><b data-e="emg"></b></div><div><span class="lab" title="Amplitud global del EEG respecto del adulto joven (100). Cae con la edad y con la supresión">Amplitud</span><b data-e="amp"></b></div><div><span class="lab">RASS</span><b data-e="rass"></b></div></div>
    <div class="lab" style="margin-top:10px">Bandas delta · theta · alfa · beta · gamma</div><div class="bandas" data-e="bandas"></div>
    <canvas id="eegraw" width="560" height="128" role="img" aria-label="Trazo de EEG simulado de ocho segundos en el instante actual"></canvas>
    <div class="pat" data-e="pat"></div>`;
  const q = k => mon.querySelector(`[data-e="${k}"]`);
  q('idx').textContent = Math.round(e.idx); q('idx').style.color = col; q('zona').textContent = e.zona;
  q('mk').style.left = clamp(e.idx, 0, 100) + '%';
  q('sr').textContent = Math.round(e.sr) + ' %'; q('sef').textContent = e.sr >= 95 ? '—' : nf(e.sef, 1); q('emg').textContent = Math.round(e.emg) + ' dB'; q('amp').textContent = Math.round(e.amp); q('rass').textContent = (S.cur.v.rass > 0 ? '+' : '') + nf(S.cur.v.rass, 1);
  q('bandas').innerHTML = [['delta', '#2F6FB3'], ['theta', '#2E9E68'], ['alfa', '#C9A227'], ['beta', '#D9643A'], ['gamma', '#8E5BB5']].map(([k, c]) => `<i style="width:${B[k].toFixed(1)}%;background:${c}" title="${k} ${Math.round(B[k])} %"></i>`).join('');
  q('pat').textContent = 'Patrón: ' + e.pats.join('; ') + '.';
  eegRaw($('#eegraw'), e);
  // --- espectrograma y tendencia: solo si cambió la simulación ---
  const W = cv.width, H = cv.height, g = cv.getContext('2d');
  if (eegSer !== ser || !eegBase) {
    eegSer = ser; g.fillStyle = '#05090A'; g.fillRect(0, 0, W, H);
    const g2 = tr.getContext('2d'), W2 = tr.width, H2 = tr.height; g2.fillStyle = '#05090A'; g2.fillRect(0, 0, W2, H2);
    g2.fillStyle = 'rgba(46,158,104,.28)'; g2.fillRect(0, H2 * 0.4, W2, H2 * 0.2);
    g2.strokeStyle = 'rgba(255,255,255,.14)'; g2.lineWidth = 1; [20, 40, 60, 80].forEach(v => { const y = H2 * (1 - v / 100); g2.beginPath(); g2.moveTo(0, y); g2.lineTo(W2, y); g2.stroke(); });
    if (ser && ser.eeg) {
      const n = ser.eeg.spec.length, nf_ = EEG_F.length, img = g.createImageData(W, H);
      for (let x = 0; x < W; x++) { const sp = ser.eeg.spec[Math.min(n - 1, Math.floor(x / W * n))];
        for (let y = 0; y < H; y++) { const p = sp[Math.min(nf_ - 1, Math.floor((1 - y / H) * nf_))], c = eegColor((10 * Math.log10(Math.max(p, 1e-4)) + 14) / 30), o = (y * W + x) * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255; } }
      g.putImageData(img, 0, 0);
      g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1; [4, 8, 13].forEach(f => { const y = H * (1 - f / 30); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); });
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); for (let j = 0; j < n; j++) { const x = (j + 0.5) / n * W, y = H * (1 - ser.eeg.sef[j] / 30); j ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
      g2.strokeStyle = '#E6ECEA'; g2.lineWidth = 2.2; g2.beginPath(); for (let j = 0; j < n; j++) { const x = (j + 0.5) / n * W2, y = H2 * (1 - ser.eeg.idx[j] / 100); j ? g2.lineTo(x, y) : g2.moveTo(x, y); } g2.stroke();
      g2.strokeStyle = '#A98BF2'; g2.lineWidth = 1.4; g2.beginPath(); let any = false; for (let j = 0; j < n; j++) { const x = (j + 0.5) / n * W2, y = H2 * (1 - ser.eeg.sr[j] / 100); if (ser.eeg.sr[j] > 1) any = true; j ? g2.lineTo(x, y) : g2.moveTo(x, y); } if (any) g2.stroke();
    }
    eegBase = [g.getImageData(0, 0, W, H), tr.getContext('2d').getImageData(0, 0, tr.width, tr.height)];
    $('#eegx').innerHTML = [0, 0.25, 0.5, 0.75, 1].map(u => `<span>${nf(u * S.H, S.H < 8 ? 1 : 0)} h</span>`).join('');
    let act = false; if (ser && ser.eeg) for (let j = 0; j < ser.eeg.idx.length; j++) if (ser.eeg.idx[j] < 94 || ser.eeg.sr[j] > 1) { act = true; break; }
    $('#eegnote').textContent = !S.sim ? 'Sin régimen: se muestra el EEG de vigilia. Agregue un sedante, un opioide o un fármaco con efecto central para ver cómo cambia.'
      : act ? 'Cada mecanismo deja su firma: el propofol, alfa frontal y ondas lentas (y brote-supresión si se profundiza); las benzodiazepinas, beta; la dexmedetomidina, husos como los del sueño; los opioides casi no cambian el índice aunque el paciente esté sedado; la ketamina lo SUBE —gamma rápida en vez de ondas lentas— aunque el paciente esté anestesiado, y por eso deja de ser interpretable; los antipsicóticos, típicos y atípicos, enlentecen de forma difusa sin llegar al patrón anestésico. Por eso un mismo RASS puede verse con índices distintos. La edad también cuenta: el adulto mayor oscila con 2 a 3 veces menos amplitud, pierde alfa y entra antes en brote-supresión, y el índice no corrige por edad.'
      : 'En este régimen ningún fármaco modifica de forma apreciable el EEG: el índice se mantiene en vigilia.';
  }
  // cursor del instante actual sobre las dos imágenes base
  g.putImageData(eegBase[0], 0, 0); const xc = S.H > 0 ? S.t / S.H * W : 0; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(xc, 0); g.lineTo(xc, H); g.stroke(); g.setLineDash([]);
  const g3 = tr.getContext('2d'); g3.putImageData(eegBase[1], 0, 0); const xc2 = S.H > 0 ? S.t / S.H * tr.width : 0; g3.strokeStyle = '#fff'; g3.lineWidth = 1.5; g3.setLineDash([4, 3]); g3.beginPath(); g3.moveTo(xc2, 0); g3.lineTo(xc2, tr.height); g3.stroke(); g3.setLineDash([]);
}
// Trazo crudo de 8 s: suma de sinusoides con la amplitud del espectro y fases fijas (el mismo estado da el mismo
// trazo), con los silencios de la supresión y las puntas de la actividad ictal.
/* ---------- MONITOR CARDÍACO ----------
   Contraparte del panel cerebral. El trazado se dibuja en papel de electrocardiograma real —25 mm/s y
   10 mm/mV, con la cuadrícula de 1 mm y 5 mm— porque medir los intervalos contando cuadrados es
   precisamente lo que hay que aprender, y un trazado sin esa referencia no se puede medir. La tendencia
   usa las series de QTc y de riesgo arrítmico que el motor ya calcula para el horizonte completo. */
let ecgSer = null, ecgBase = null;
function ecgRaw(cv, e) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  const mmx = W / (e.seg * 25), mmy = mmx;              // 25 mm/s y 10 mm/mV con el mismo milímetro
  g.fillStyle = '#1A0E12'; g.fillRect(0, 0, W, H);
  // cuadrícula: 1 mm tenue, 5 mm marcada
  for (let p = 0; p < 2; p++) {
    const paso = p ? 5 : 1; g.strokeStyle = p ? 'rgba(255,120,120,.34)' : 'rgba(255,120,120,.13)';
    g.lineWidth = 1; g.beginPath();
    for (let x = 0; x <= W; x += paso * mmx) { g.moveTo(x, 0); g.lineTo(x, H); }
    for (let y = 0; y <= H; y += paso * mmy) { g.moveTo(0, y); g.lineTo(W, y); }
    g.stroke();
  }
  const y0 = H * 0.62;                                   // línea de base
  g.strokeStyle = '#FF6B6B'; g.lineWidth = 1.7; g.lineJoin = 'round'; g.beginPath();
  const n = e.trace.length;
  for (let x = 0; x < W; x++) {
    const i = Math.min(n - 1, Math.round(x / W * n));
    const py = clamp(y0 - e.trace[i] * 10 * mmy, 2, H - 2);
    x ? g.lineTo(x, py) : g.moveTo(x, py);
  }
  g.stroke();
  // patrón de calibración de 1 mV, como el que imprime el propio electrocardiógrafo
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.3; g.beginPath();
  g.moveTo(3, y0); g.lineTo(3 + 2 * mmx, y0); g.lineTo(3 + 2 * mmx, y0 - 10 * mmy);
  g.lineTo(3 + 7 * mmx, y0 - 10 * mmy); g.lineTo(3 + 7 * mmx, y0); g.lineTo(3 + 9 * mmx, y0); g.stroke();
}
/* v62. MONITOR EN TIEMPO REAL. El trazado se desplaza de derecha a izquierda a 25 mm/s, como un monitor de cabecera:
   un segundo de reloj es un segundo de ECG, y los latidos llegan con la frecuencia y el ritmo del paciente en el instante
   del cursor. Cada latido se dibuja con la morfología (PR, QRS, QT, ondas T y U, ST) que tenía el estado cuando ocurrió,
   así que al mover el cursor el cambio entra por la derecha y el trazado anterior termina de salir por la izquierda,
   sin saltos. En fibrilación auricular el intervalo RR es irregular latido a latido; en la torsades, la oscilación es
   continua. Se detiene cuando el panel no está a la vista o la pestaña está oculta, y con «reducir movimiento» del
   sistema queda el trazado fijo de seis segundos, igual que antes. */
const ecgLive = { cv: null, e: null, on: false, paused: false, raf: 0, vis: true, N: 0, buf: null, head: 0, sT: 0, beats: [], next: 0, sd: 20261119, bg: null, bgKey: '', fs: 250, seg: 6 };
const ecgRnd = () => { ecgLive.sd = (ecgLive.sd * 1664525 + 1013904223) >>> 0; return ecgLive.sd / 4294967296; };
const ecgReduce = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)'); } catch (e) { return { matches: false }; } })();
function ecgSample(t) {
  const L = ecgLive, w = L.e.wave;
  if (w.poli) return 0.95 * Math.sin(2 * Math.PI * w.poliF * t) * Math.sin(2 * Math.PI * t / 1.6) + 0.05 * (ecgRnd() * 2 - 1);
  // programa los latidos que vienen con el ritmo vigente; los ya programados conservan su morfología
  while (L.next < t + 0.7) {
    if (!(w.rr > 0) || w.rr > 6) { L.next = t + 0.7; break; }     // sin actividad eléctrica organizada: línea isoeléctrica
    L.beats.push({ t: L.next, f: w.beatY });
    L.next += w.rr * (1 + w.irreg * (ecgRnd() * 2 - 1));
  }
  while (L.beats.length && L.beats[0].t < t - 1.2) L.beats.shift();
  let y = 0; for (const b of L.beats) y += b.f(t - b.t);
  if (w.irreg > 0) y += 0.035 * Math.sin(2 * Math.PI * 7.3 * t) * (ecgRnd() * 0.6 + 0.7);
  return y + 0.012 * (ecgRnd() * 2 - 1);
}
function ecgFill(now) {
  // llena la tira completa terminando en «ahora», como si el monitor llevara rato encendido
  const L = ecgLive; L.N = L.fs * L.seg; L.buf = new Float32Array(L.N); L.head = 0;
  L.beats = []; L.sT = now - L.seg; L.next = L.sT - (L.e.wave.rr > 0 && L.e.wave.rr <= 6 ? L.e.wave.rr * ecgRnd() : 0);
  for (let i = 0; i < L.N; i++) { L.buf[i] = ecgSample(L.sT); L.sT += 1 / L.fs; }
}
function ecgGrid(g, W, H, mmx) {
  const L = ecgLive, key = W + 'x' + H + ':' + mmx.toFixed(4);
  if (L.bgKey !== key) {
    g.fillStyle = '#1A0E12'; g.fillRect(0, 0, W, H);
    for (let p = 0; p < 2; p++) {
      const paso = p ? 5 : 1; g.strokeStyle = p ? 'rgba(255,120,120,.34)' : 'rgba(255,120,120,.13)';
      g.lineWidth = 1; g.beginPath();
      for (let x = 0; x <= W; x += paso * mmx) { g.moveTo(x, 0); g.lineTo(x, H); }
      for (let y = 0; y <= H; y += paso * mmx) { g.moveTo(0, y); g.lineTo(W, y); }
      g.stroke();
    }
    L.bg = g.getImageData(0, 0, W, H); L.bgKey = key;
  } else g.putImageData(L.bg, 0, 0);
}
function ecgFrame() {
  const L = ecgLive; L.raf = 0;
  if (!L.on || L.paused || !L.vis || document.hidden || !L.e) return;
  const now = performance.now() / 1000;
  if (!L.buf || now - L.sT > 1) ecgFill(now);                     // primera vez, o vuelta tras una pausa
  else while (L.sT <= now) { L.buf[L.head] = ecgSample(L.sT); L.head = (L.head + 1) % L.N; L.sT += 1 / L.fs; }
  const cv = L.cv, g = cv.getContext('2d'), W = cv.width, H = cv.height, mmx = W / (L.seg * 25), y0 = H * 0.62;
  ecgGrid(g, W, H, mmx);
  g.strokeStyle = '#FF6B6B'; g.lineWidth = 1.7; g.lineJoin = 'round'; g.beginPath();
  for (let i = 0; i < L.N; i++) { const x = i / (L.N - 1) * W, py = clamp(y0 - L.buf[(L.head + i) % L.N] * 10 * mmx, 2, H - 2); i ? g.lineTo(x, py) : g.moveTo(x, py); }
  g.stroke();
  // punto de escritura en el borde derecho
  const yl = clamp(y0 - L.buf[(L.head + L.N - 1) % L.N] * 10 * mmx, 2, H - 2);
  g.fillStyle = '#FFD0D0'; g.beginPath(); g.arc(W - 3, yl, 2.6, 0, 2 * Math.PI); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.3; g.beginPath();
  g.moveTo(3, y0); g.lineTo(3 + 2 * mmx, y0); g.lineTo(3 + 2 * mmx, y0 - 10 * mmx);
  g.lineTo(3 + 7 * mmx, y0 - 10 * mmx); g.lineTo(3 + 7 * mmx, y0); g.lineTo(3 + 9 * mmx, y0); g.stroke();
  L.raf = requestAnimationFrame(ecgFrame);
}
function ecgKick() { const L = ecgLive; if (L.on && !L.paused && L.vis && !document.hidden && !L.raf) L.raf = requestAnimationFrame(ecgFrame); }
function ecgLiveSet(cv, e) {
  const L = ecgLive;
  if (!L.cv) {
    L.cv = cv;
    try { new IntersectionObserver(es => { L.vis = es.some(x => x.isIntersecting); ecgKick(); }).observe(cv); } catch (err) { L.vis = true; }
    document.addEventListener('visibilitychange', ecgKick);
    try { ecgReduce.addEventListener('change', () => { L.paused = ecgReduce.matches; ecgBtn(); if (L.paused && L.e) ecgRaw(L.cv, L.e); ecgKick(); }); } catch (err) {}
    L.paused = !!ecgReduce.matches;
    const b = $('#ecglive'); if (b) b.addEventListener('click', () => { L.paused = !L.paused; ecgBtn(); if (L.paused) { if (L.raf) cancelAnimationFrame(L.raf); L.raf = 0; } else { L.buf = null; ecgKick(); } });
    ecgBtn();
  }
  L.e = e; L.fs = e.fs || 250; L.seg = e.seg || 6; L.on = true;
  if (L.paused) ecgRaw(cv, e); else ecgKick();
}
function ecgBtn() {
  const b = $('#ecglive'); if (!b) return; const p = ecgLive.paused;
  b.textContent = p ? '▶ En vivo' : '❚❚ Pausar'; b.setAttribute('aria-pressed', p ? 'false' : 'true');
  b.title = p ? 'Hacer correr el trazado en tiempo real, con la frecuencia del instante actual' : 'Detener el trazado y mostrar los seis segundos fijos del instante actual';
  const k = $('#ecgcapk'); if (k) k.textContent = p ? 'seis segundos fijos del instante actual · 25 mm/s, 10 mm/mV' : 'en tiempo real con la frecuencia del instante actual · 25 mm/s, 10 mm/mV';
}
function renderHeart() {
  const sec = $('#ecgp'); if (!sec || !S.cur) return;
  const e = ecgAt(S.sim || { reg: [] }, S.sim ? idxNow() : 0, S.cur), mon = $('#ecgmon');
  const grave = e.tdp || e.qtc >= 500 || e.arr >= 60 || e.hr < 40 || e.hr > 150;
  const col = e.tdp ? '#FF5C5C' : grave ? '#FF8A5C' : e.irreg > 0 ? '#E3C44A' : '#4CC08A';
  if (!mon.firstChild) mon.innerHTML = `<div class="lab">Ritmo</div><div class="big" data-c="ritmo" style="font-size:1.05rem;line-height:1.25"></div>
    <div class="row"><div><span class="lab" title="Frecuencia cardíaca">FC /min</span><b data-c="hr"></b></div><div><span class="lab" title="Intervalo PR: conducción auriculoventricular">PR ms</span><b data-c="pr"></b></div><div><span class="lab" title="Duración del QRS: conducción intraventricular">QRS ms</span><b data-c="qrs"></b></div><div><span class="lab" title="QT medido en el latido que se dibuja">QT ms</span><b data-c="qt"></b></div><div><span class="lab" title="QT corregido por la frecuencia (Bazett)">QTc ms</span><b data-c="qtc"></b></div></div>
    <div class="lab" style="margin-top:10px">Riesgo arrítmico (0–100)</div><div class="eegbar" aria-hidden="true"><i data-c="mk"></i></div>
    <div class="eegticks" aria-hidden="true"><span>0</span><span>20</span><span>40</span><span>60</span><span>80</span><span>100</span></div>
    <div class="pat" data-c="hall"></div>`;
  const q = k => mon.querySelector(`[data-c="${k}"]`);
  q('ritmo').textContent = e.ritmo; q('ritmo').style.color = col;
  q('hr').textContent = Math.round(e.hr); q('pr').textContent = e.pr == null ? '—' : e.pr;
  q('qrs').textContent = e.qrs; q('qt').textContent = e.qt; q('qtc').textContent = e.qtc;
  q('qtc').style.color = e.qtc >= 500 ? '#FF5C5C' : e.qtc >= 460 ? '#E3C44A' : '';
  q('mk').style.left = clamp(e.arr, 0, 100) + '%';
  q('hall').textContent = e.hall.length ? 'Hallazgos: ' + e.hall.join('; ') + '.' : 'Sin hallazgos en el trazado.';
  ecgLiveSet($('#ecgraw'), e);
  // tendencia del QTc y del riesgo, repintada solo cuando cambia la simulación
  const tr = $('#ecgtr'), W = tr.width, H = tr.height, g = tr.getContext('2d'), ser = S.ser;
  if (ecgSer !== ser || !ecgBase) {
    ecgSer = ser; g.fillStyle = '#05090A'; g.fillRect(0, 0, W, H);
    const yQ = v => H * (1 - (clamp(v, 330, 700) - 330) / 370);
    g.fillStyle = 'rgba(255,92,92,.18)'; g.fillRect(0, 0, W, yQ(500));
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1;
    [400, 460, 500, 600].forEach(v => { const y = yQ(v); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); });
    if (ser && ser.vals && ser.vals.qtc) {
      const n = ser.vals.qtc.length;
      g.strokeStyle = '#FF9E9E'; g.lineWidth = 2.2; g.beginPath();
      for (let j = 0; j < n; j++) { const x = (j + 0.5) / n * W, y = yQ(ser.vals.qtc[j]); j ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
      g.strokeStyle = '#E3C44A'; g.lineWidth = 1.4; g.beginPath();
      for (let j = 0; j < n; j++) { const x = (j + 0.5) / n * W, y = H * (1 - clamp(ser.vals.arr[j], 0, 100) / 100); j ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
    }
    ecgBase = g.getImageData(0, 0, W, H);
    $('#ecgx').innerHTML = `<span>0 h</span><span>QTc (rosado) y riesgo arrítmico (amarillo)</span><span>${nf(S.H, 0)} h</span>`;
  } else g.putImageData(ecgBase, 0, 0);
  { const x = S.H > 0 ? clamp(S.t / S.H, 0, 1) * W : 0;
    g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  $('#ecgnote').textContent = e.lim + ' El trazado es un análogo docente construido con los intervalos del modelo: sirve para relacionar fármaco, electrolitos e intervalos, no para diagnosticar.';
}

function eegRaw(cv, e) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, T = 8;
  g.fillStyle = '#05090A'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 1; for (let s = 1; s < T; s++) { const x = s / T * W; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  let sd = 12345; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  const ph = Array.from(e.spec, () => rnd() * 6.283), sr = e.sr / 100, raw = e.spec.map(p => Math.sqrt(p / (1 - 0.93 * sr + 1e-9)));
  // ciclos de brote-supresión de ~4 s: la fracción en silencio es la tasa de supresión
  const sup = t => { if (sr < 0.03) return 1; const u = (t / 4) % 1; const on = u > sr * 0.96; const edge = Math.min(1, Math.abs(u - sr * 0.96) * 14, (1 - u) * 14 + 0.2); return on ? 0.25 + 0.75 * edge : 0.04; };
  // la ganancia del trazo sigue a la amplitud por edad (ampE), porque la supresión ya la aplica sup(t)
  const gan = 2.6 * (e.ampE != null ? e.ampE : 100) / 100;
  g.strokeStyle = '#7CF0B4'; g.lineWidth = 1.5; g.lineJoin = 'round'; g.beginPath();
  for (let x = 0; x < W; x++) { const t = x / W * T; let y = 0; for (let i = 0; i < raw.length; i++) y += raw[i] * Math.sin(6.283 * EEG_F[i] * t + ph[i]);
    if (e.drv.ict > 0.2) { const u = (t * 4) % 1; y += 26 * e.drv.ict * (u < 0.12 ? 1 - u / 0.12 : -0.25 * Math.sin(6.283 * u)); }
    y *= sup(t); const py = H / 2 - clamp(y * gan, -H / 2 + 2, H / 2 - 2); x ? g.lineTo(x, py) : g.moveTo(x, py); }
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '16px system-ui, sans-serif'; g.fillText('8 s', W - 34, H - 8);
}

/* ---------- biblioteca ---------- */
function renderLib() {
  const g = $('#grp');
  g.innerHTML = [['all', 'Todos'], ...Object.entries(GROUPS)].map(([k, n]) => `<button type="button" class="chip" data-g="${k}" aria-pressed="${S.grp === k}">${n}</button>`).join('');
  const q = S.q.trim().toLowerCase();
  let html = '', count = 0;
  Object.entries(GROUPS).forEach(([k, n]) => {
    if (S.grp !== 'all' && S.grp !== k) return;
    const ds = DRUGS.filter(D => D.g === k && (!q || D.n.toLowerCase().includes(q) || n.toLowerCase().includes(q)));
    if (!ds.length) return;
    html += `<h3>${n}</h3>`;
    ds.forEach(D => {
      count++;
      const on = S.reg.filter(x => x.id === D.id).length;
      const full = S.reg.length >= 8;
      html += `<button type="button" class="drug" data-id="${D.id}" aria-disabled="${full}"><span>${esc(D.n)}${on ? ` <span class="on">✓${on > 1 ? '×' + on : ''}</span>` : ''}</span><span class="r">${ROUTES[D.route]}</span></button>`;
    });
  });
  $('#lib').innerHTML = html || '<p class="hint">Sin resultados.</p>';
  // al llegar al tope los botones solo se atenuaban: el clic no hacía nada y nada lo explicaba
  $('#libcount').textContent = S.reg.length >= 8
    ? `${DRUGS.length} disponibles · máximo 8 a la vez: quita uno para añadir otro`
    : `${DRUGS.length} disponibles`;
}
function addDrug(id) {
  if (S.reg.length >= 8) return;
  USO.marcar('farmaco', id);
  const D = DB[id]; const used = S.reg.map(x => x.color);
  S.reg.push({ uid: S.uid++, id, dose: D.d, tau: D.tau || 24, mode: D.mode, start: 0, bolus: false, color: COLORS.find(c => !used.includes(c)) || COLORS[0] });
  renderLib(); recompute();
}

/* ---------- régimen ---------- */
const MODES = { unica: 'Dosis única', repetida: 'Dosis repetidas', cronica: 'Uso crónico (estado estacionario)', continua: 'Infusión continua' };
const TAUS = [1, 2, 3, 4, 6, 8, 12, 24, 48];
function toSl(D, v) { const [a, b] = D.r; return Math.round(1000 * Math.log(v / a) / Math.log(b / a)); }
function fromSl(D, s) { const [a, b] = D.r; const v = a * Math.pow(b / a, s / 1000); const m = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / m) * m; }
function unitOf(x) { const D = DB[x.id], rt = rtOf(x); return rt !== D.route && D.alt && D.alt[rt] && D.alt[rt].u ? D.alt[rt].u : D.u; }
function rangeOf(x) { const D = DB[x.id], rt = rtOf(x); return rt !== D.route && D.alt && D.alt[rt] && D.alt[rt].r ? D.alt[rt].r : D.r; }
const SEVC = { grave: 'crit', moderada: 'warn', leve: 'ok' };
function ivBlock(x) {
  const P = PREP[x.id];
  if (!isIV(x)) return '';
  // sin tabla de dilución: igual se ofrece ajustar la velocidad, que es lo que cambia la exposición
  if (!P) {
    const rt0 = rtOf(x), u0 = x.uid;
    if (rt0 === 'inf') return '';
    return `<details class="ivp" open><summary>Administración endovenosa</summary>
      <div class="row"><label class="u" for="dur-${u0}">Pasar en</label><input id="dur-${u0}" type="number" data-act="dur" min="0.1" step="any" value="${nf(durOf(x) * 60, durOf(x) * 60 < 1 ? 1 : 0)}" style="width:72px"><span class="u">min</span></div>
      <div class="pu">Sin datos de dilución en la tabla para este fármaco: solo se modela la velocidad.</div>
    </details>`;
  }
  if (!x.prep) x.prep = prepDefaults(x);
  const pr = x.prep, info = prepInfo(x, S.pt), rt = rtOf(x), u = x.uid;
  const dils = ['none', ...P.dil.filter(d => d !== 'none'), ...['SF', 'SG5', 'RL'].filter(d => !P.dil.includes(d))];
  const lim = k => `${fmtN(P[k][0])}–${fmtN(P[k][1])}`;
  return `<details class="ivp" open><summary>Administración endovenosa</summary>
    <div class="row"><label class="u" for="acc-${u}">Acceso</label><select id="acc-${u}" data-act="acc"><option value="vvp" ${pr.acc === 'vvp' ? 'selected' : ''}>Vía venosa periférica</option><option value="cvc" ${pr.acc === 'cvc' ? 'selected' : ''}>Catéter venoso central</option></select></div>
    ${P.pres.length > 1 ? `<div class="row"><label class="u" for="pres-${u}">Presentación</label><select id="pres-${u}" data-act="pres">${P.pres.map((p, k) => `<option value="${k}" ${+pr.pres === k ? 'selected' : ''}>${esc(p[0])}</option>`).join('')}</select></div>` : `<div class="pu">${esc(P.pres[0][0])}</div>`}
    <div class="row"><label class="u" for="dil-${u}">Diluyente</label><select id="dil-${u}" data-act="dil">${dils.map(d => `<option value="${d}" ${pr.dil === d ? 'selected' : ''}>${DIL[d].n}${d !== 'none' && !P.dil.includes(d) ? ' (no en tabla)' : ''}</option>`).join('')}</select></div>
    ${rt === 'inf'
      ? (pr.dil === 'none' ? '' : `<div class="row"><label class="u" for="bag-${u}">Bolsa</label><input id="bag-${u}" type="number" data-act="bag" min="0" step="any" value="${pr.bagAmt}" style="width:84px"><span class="u">${esc(info.amtU)} en</span><input id="vol-${u}" type="number" data-act="vol" min="1" step="any" value="${pr.vol}" style="width:72px"><span class="u">mL</span></div>`)
      : `<div class="row">${pr.dil === 'none' ? '' : `<label class="u" for="vol-${u}">Volumen final</label><input id="vol-${u}" type="number" data-act="vol" min="0.5" step="any" value="${pr.vol}" style="width:72px"><span class="u">mL</span>`}<label class="u" for="dur-${u}">en</label><input id="dur-${u}" type="number" data-act="dur" min="0.1" step="any" value="${+(durOf(x) * 60).toFixed(2)}" style="width:64px"><span class="u">min</span></div>`}
    <div class="ivm mono"><span>${fmtN(info.c)} ${esc(info.amtU)}/mL</span><span>${fmtN(info.mlh)} mL/h</span><span>${esc(info.rd(info.ratePerMin))}</span><span>${Math.round(info.osm)} mOsm/L</span><span>pH ${fmtN(info.pH)}</span>${P.vesic === 2 ? '<span class="vz">vesicante</span>' : P.vesic === 1 ? '<span class="vz irr">irritante</span>' : ''}</div>
    <div class="pu">Tabla: VVP ${lim('vvp')} · CVC ${lim('cvc')} ${esc(info.amtU)}/mL${info.maxRate ? ` · máx. ${esc(info.rd(info.maxRate))}` : ''}${P.minDur ? ` · ≥ ${P.minDur} min` : ''}</div>
    <div class="ivi">${info.issues.length ? info.issues.map(i => `<span class="ii ${SEVC[i.s]}">${esc(i.t)}</span>`).join('') : '<span class="ii ok">Dentro de lo recomendado por la tabla</span>'}</div>
    <p class="pu">${esc(P.obs)}</p>
  </details>`;
}
function renderRegimen() {
  const el = $('#regs');
  if (!S.reg.length) { el.innerHTML = '<div class="empty">Agregue fármacos desde la biblioteca o elija un escenario docente.</div>'; return; }
  el.innerHTML = S.reg.map((x, di) => {
    const D = DB[x.id]; const rt = rtOf(x);
    const inf = rt === 'inf';
    const p = S.sim ? S.sim.comps.find(c => c.di === di && c.kind === 'p') : null;
    let cmax = 0; if (p) for (let i = 0; i < p.C.length; i++) cmax = Math.max(cmax, p.C[i]);
    const modes = inf ? ['continua'] : ['unica', 'repetida', 'cronica'];
    const rts = D.alt ? [D.route, ...Object.keys(D.alt)] : null;
    const R = rangeOf(x);
    return `<article class="rc" style="--dc:${x.color}" data-uid="${x.uid}">
      <header><div><b>${esc(D.n)}</b><div class="rt">${ROUTES[rt]}${rt === 'iv' || rt === 'ivc' ? ` · ${nf(durOf(x) * 60, durOf(x) * 60 < 1 ? 1 : 0)} min` : ''}</div></div><button class="x" type="button" data-act="rm" aria-label="Quitar ${esc(D.n)}">×</button></header>
      ${x.mode !== 'unica' ? `<div class="row"><label class="u" for="end-${x.uid}">Suspender a las</label><input id="end-${x.uid}" type="number" data-act="end" min="0" step="any" placeholder="no suspender" value="${x.end != null ? x.end : ''}" style="width:84px"><span class="u">h</span></div>
      ${(() => {
        // el tercer caso no viene de escribir, sino de abrir un caso cuyo código se editó a mano
        const incoh = x.end != null && x.end <= x.start;
        if (!x.endAv && !incoh) return '';
        const m = incoh ? `Suspensión (${nf(x.end, 1)} h) en el inicio (${nf(x.start, 1)} h) o antes: no se administra ninguna dosis.`
          : x.endAv === 1 ? `Se retiró la suspensión: quedaba en el inicio (${nf(x.start, 1)} h) o antes, y así no se administraría ninguna dosis.`
            : `La suspensión debe ser posterior al inicio (${nf(x.start, 1)} h); si no, no se administra ninguna dosis.`;
        return `<div class="pu" role="status">${m}</div>`;
      })()}` : ''}
      ${rts ? `<div class="row"><label class="u" for="rt-${x.uid}">Vía</label><select id="rt-${x.uid}" data-act="rt">${rts.map(r => `<option value="${r}" ${rt === r ? 'selected' : ''}>${ROUTES[r]}</option>`).join('')}</select></div>` : ''}
      <div class="row"><input id="dose-${x.uid}" type="number" data-act="dose" min="0" step="any" value="${x.dose}" aria-label="Dosis"><span class="u">${esc(unitOf(x))}</span>
        <select id="mode-${x.uid}" data-act="mode" aria-label="Pauta">${modes.map(m => `<option value="${m}" ${x.mode === m ? 'selected' : ''}>${MODES[m]}</option>`).join('')}</select></div>
      <input id="sl-${x.uid}" type="range" min="0" max="1000" value="${toSl({ r: R }, Math.max(R[0], Math.min(R[1], x.dose)))}" data-act="sl" aria-label="Dosis (escala logarítmica)">
      <div class="row">${!inf && x.mode !== 'unica' ? `<label class="u" for="tau-${x.uid}">cada</label><select id="tau-${x.uid}" data-act="tau" style="flex:0 0 auto">${TAUS.map(t => `<option value="${t}" ${x.tau === t ? 'selected' : ''}>${t} h</option>`).join('')}</select>` : ''}
        <label class="u" for="st-${x.uid}">inicio</label><input id="st-${x.uid}" type="number" data-act="start" min="0" step="0.5" value="${x.start}" style="width:72px"><span class="u">h</span>
        ${D.load && rt === D.route ? `<label class="bol"><input id="bol-${x.uid}" type="checkbox" data-act="bolus" ${x.bolus ? 'checked' : ''}>bolo ${nf(D.load, 1)} ${D.ru === 'uikgh' ? 'UI/kg' : 'mg/kg'}</label>` : ''}</div>
      ${isIV(x) ? `<div class="row"><label class="u" for="lin-${x.uid}">Vía física</label><select id="lin-${x.uid}" data-act="linea">${[1, 2, 3].map(L => `<option value="${L}" ${lineaDe(x) === L ? 'selected' : ''}>Vía ${L}</option>`).join('')}</select><span class="u">los que comparten vía se revisan en la tabla de compatibilidad</span></div>` : ''}
      ${ivBlock(x)}
      <div class="meta"><span>Cmax <span class="mono">${p ? fc(cmax * D.cf) : '—'}</span> ${esc(D.cu)}</span><span>t½ ${nf(D.th, D.th < 1 ? 2 : 1)} h${D.km ? ' (a baja concentración)' : ''}</span><span>UPP ${nf(D.pb, 0)} %</span><span class="evid ev-${evidPK(D.id)}" title="Nivel de evidencia de la curva de concentración: ${esc(EVIDN[evidPK(D.id)])}">evidencia ${evidPK(D.id)}</span></div>
      <details><summary>Mecanismo y notas</summary><p>${esc(D.note)}</p></details>
    </article>`;
  }).join('');
}
function onRegInput(e) {
  const card = e.target.closest('.rc'); if (!card) return;
  const x = S.reg.find(r => r.uid === +card.dataset.uid); if (!x) return;
  const act = e.target.dataset.act; const v = parseFloat(e.target.value);
  if (act === 'sl') { x.dose = fromSl({ r: rangeOf(x) }, +e.target.value); const n = card.querySelector('[data-act=dose]'); if (n) n.value = x.dose; debounceRe(); return; }
  if (act === 'dose') { if (v > 0) { x.dose = v; debounceRe(); } return; }
  // Mover el inicio más allá de una suspensión ya escrita dejaba en pantalla una hora de
  // suspensión que el motor no podía aplicar: se retira y se avisa en la propia tarjeta.
  if (act === 'start') { if (v >= 0) { x.start = v; if (x.end != null && x.end <= x.start) { delete x.end; x.endAv = 1; } else delete x.endAv; debounceRe(); } return; }
  if (act === 'end') {
    if (e.target.value === '' || !isFinite(v)) { delete x.end; delete x.endAv; }
    else if (v > x.start) { x.end = v; delete x.endAv; }
    else x.endAv = 2;   // suspensión en el inicio o antes: no se guarda, se explica
    debounceRe(); return;
  }
  if (act === 'vol') { if (v > 0) { x.prep.vol = v; debounceRe(); } return; }
  if (act === 'bag') { if (v > 0) { x.prep.bagAmt = v; debounceRe(); } return; }
  if (act === 'dur') { if (v > 0) { x.dur = v; debounceRe(); } return; }
}
function onRegChange(e) {
  const card = e.target.closest('.rc'); if (!card) return;
  const x = S.reg.find(r => r.uid === +card.dataset.uid); if (!x) return;
  const D = DB[x.id]; const act = e.target.dataset.act; const val = e.target.value;
  if (act === 'mode') { x.mode = val; recompute(); }
  else if (act === 'tau') { x.tau = +val; recompute(); }
  else if (act === 'bolus') { x.bolus = e.target.checked; recompute(); }
  else if (act === 'rt') {
    if (val === D.route) { delete x.rt; x.dose = D.d; x.mode = D.mode; } else { x.rt = val; const a = D.alt[val]; if (a.d != null) x.dose = a.d; if (val === 'inf') x.mode = 'continua'; else if (x.mode === 'continua') x.mode = 'unica'; }
    delete x.dur; x.prep = isIV(x) ? prepDefaults(x) : null; recompute();
  }
  else if (act === 'linea') { x.linea = +val; recompute(); }
  else if (act === 'acc') { x.prep.acc = val; recompute(); }
  else if (act === 'pres') { x.prep.pres = +val; recompute(); }
  else if (act === 'dil') { const was = x.prep.dil; x.prep.dil = val; if (was === 'none' && val !== 'none' && rtOf(x) !== 'inf') { const P = PREP[x.id]; x.prep.vol = Math.max(1, Math.round(x.dose / (P.defC && P.defC < P.pres[0][1] ? P.defC : P.pres[0][1] / 10))); } if (val !== 'none' && rtOf(x) === 'inf' && !x.prep.bagAmt) { const d = prepDefaults(x); x.prep.bagAmt = d.bagAmt; x.prep.vol = d.vol; } recompute(); }
  else if (['dose', 'sl', 'start', 'vol', 'bag', 'dur'].includes(act)) recompute();
}
let deb = 0; function debounceRe() { clearTimeout(deb); deb = setTimeout(() => { const f = document.activeElement && document.activeElement.id; recomputeKeepFocus(f); }, 140); }
function recomputeKeepFocus(f) { recompute(); if (f) { const el = document.getElementById(f); if (el) el.focus(); } }

/* ---------- cuerpo ---------- */
function organImpact(v) {
  const imp = {}, crit = {};
  const ref = baselineV(Object.assign(healthyPt(S.pt.w), { age: S.pt.age }));
  P.forEach(p => {
    const b = ref[p.id] != null ? ref[p.id] : p.b; const x = Math.min(1, Math.abs(v[p.id] - b) / p.sc);
    imp[p.o] = Math.max(imp[p.o] || 0, x);
    if (status(p, v[p.id], S.pt) === 'crit') crit[p.o] = 1;
  });
  return { imp, crit };
}
// Una condición con identificador desconocido (un caso guardado de otra versión, una plantilla con
// un identificador mal escrito) dejaba la página entera en blanco al leer CB[id].n. Ahora se ignora
// en la figura y se muestra el identificador crudo en la lista, que avisa sin romper nada.
function condOrgans() { const m = {}; for (const id in S.pt.conds) ((CB[id] || {}).o || []).forEach(o => (m[o] = m[o] || []).push(id)); return m; }
function condLabel(id) { const c = S.pt.conds[id]; const C = CB[id]; if (!C) return `${id} (condición desconocida)`; let s = C.n; if (C.pain) s += ` · ${PAIN_LOC[c.loc || 'lumbar']} · EVA ${c.eva != null ? c.eva : 6}`; else if (Object.keys(C.st || {}).length > 1) s += ` · ${C.st[c.st]}`; if (C.allergen) s += ` · ${ALLERGEN[c.allergen || 'blac']}`; return s; }
function renderBody() {
  const svg = $('#body'); const v = S.cur.v;
  const { imp, crit } = organImpact(v);
  const dz = condOrgans();
  svg.querySelectorAll('.org').forEach(el => {
    const o = el.dataset.o; const x = imp[o] || 0;
    if (o === 'vasos') el.style.strokeOpacity = 0.55 + 0.45 * x;
    else { const base = ORGBASE[o]; el.style.fill = x > 0.02 ? `color-mix(in oklab, var(--heat) ${Math.round(x * 85)}%, var(${base}))` : `var(${base})`; }
    el.classList.toggle('crit', !!crit[o]);
    el.classList.toggle('sel', S.sel === o);
    el.classList.toggle('dz', !!(S.layers.dis && dz[o]));
  });
  LAYERS.forEach(([k]) => { const g = svg.querySelector('#L-' + k); if (g) g.style.display = S.layers[k] ? '' : 'none'; });
  const pr = clamp(v.pupil / 8 * 2.9, 0.6, 2.9);
  $('#pupL').setAttribute('r', pr); $('#pupR').setAttribute('r', pr);
  svg.style.setProperty('--beat', (60 / Math.max(20, v.hr)).toFixed(3) + 's');
  const lungs = svg.querySelector('#g-lungs');
  lungs.style.animationPlayState = v.rr < 1 ? 'paused' : 'running';
  svg.style.setProperty('--breath', (60 / Math.max(1, v.rr)).toFixed(2) + 's');
  // dolor
  const M = patientModel(S.pt);
  const p0 = M.pain.length ? Math.max(...M.pain.map(x => x.eva)) : 0;
  const ratio = p0 > 0 ? v.eva / p0 : 1;
  let ph = '';
  M.pain.forEach(pn => {
    const ev = pn.eva * ratio; const col = ev >= 7 ? 'var(--crit)' : ev >= 4 ? 'var(--warn)' : 'var(--accent)';
    const PXY = S.view === 'post' ? PAIN_POST : PAIN_XY;
    (PXY[pn.loc] || PXY.general).forEach(([x, y], k) => {
      const r = 5 + ev * 1.5;
      ph += `<g class="pain"><circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${col}" opacity=".18"/><circle class="ring" cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="none" stroke="${col}" stroke-width="1.6"/>${k === 0 ? `<text x="${x}" y="${y + 3.5}" text-anchor="middle" font-size="9.5" font-weight="600" fill="${col}">${nf(ev, 0)}</text>` : ''}<title>Dolor ${pn.type} · ${PAIN_LOC[pn.loc]} · EVA ${nf(pn.eva, 0)} → ${nf(ev, 1)}</title></g>`;
    });
  });
  svg.querySelector('#L-dis').innerHTML = ph;
  renderAnatBar();
  // distribución
  let dh = ''; const flow = svg.querySelector('#flow');
  if (S.sim && S.layers.dist) {
    const tl = tissueLevels(S.sim, idxNow());
    const DXY = S.view === 'post' ? DIST_POST : DIST_XY;
    for (const o in DXY) {
      const list = (tl[o] || []).filter(e => S.dist === 'all' || S.reg[e.di].uid === +S.dist);
      list.forEach((e, k) => {
        DXY[o].forEach(([x, y]) => {
          const n = list.length, ang = n === 1 ? 0 : k / n * Math.PI * 2, rr = n === 1 ? 0 : 6;
          const cx = x + Math.cos(ang) * rr, cy = y + Math.sin(ang) * rr, r = 1.6 + 4.6 * Math.sqrt(e.l);
          dh += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${colorOf(e.di)}" fill-opacity="${(0.35 + 0.6 * e.l).toFixed(2)}" stroke="var(--surface)" stroke-width=".7"><title>${esc(DB[S.reg[e.di].id].n)} · ${ORG[o]} · nivel relativo ${Math.round(e.l * 100)} %</title></circle>`;
        });
      });
    }
    const pl = (tl.vasos || []).filter(e => S.dist === 'all' || S.reg[e.di].uid === +S.dist).sort((a, b) => b.l - a.l)[0];
    if (pl) { flow.style.display = ''; flow.setAttribute('stroke', colorOf(pl.di)); flow.style.opacity = (0.25 + 0.7 * pl.l).toFixed(2); } else flow.style.display = 'none';
  } else flow.style.display = 'none';
  svg.querySelector('#L-dist').innerHTML = dh;
  // accesos EV: visibles si hay fármacos por esa vía; el halo refleja dolor y flebitis
  const accs = {}; S.reg.forEach(x => { if (isIV(x) && PREP[x.id]) { const a = (x.prep || prepDefaults(x)).acc; accs[a] = 1; } });
  ['vvp', 'cvc'].forEach(a => { const g = svg.querySelector('#cat-' + a); g.style.display = accs[a] ? '' : 'none'; });
  const loc = S.cur.ive ? S.cur.ive.local : [];
  ['vvp', 'cvc'].forEach(a => { const ls = loc.filter(l => l.info.acc === a); const sev = ls.reduce((m, l) => Math.max(m, Math.min(100, l.ph * (l.on ? 1 : 0.6))), 0); const h = svg.querySelector('#cat-' + a + ' .halo'); h.style.fill = sev > 2 ? `color-mix(in oklab, var(--crit) ${Math.round(Math.min(90, sev))}%, var(--o-acc))` : 'var(--o-acc)'; h.setAttribute('r', (8 + sev / 10).toFixed(1)); h.classList.toggle('crit', sev > 55); });
  $('#distsel').innerHTML = `<option value="all">Todos los fármacos</option>` + S.reg.map(x => `<option value="${x.uid}" ${String(S.dist) === String(x.uid) ? 'selected' : ''}>${esc(DB[x.id].n)}</option>`).join('');
  renderInspector(imp);
}
function renderInspector(imp) {
  const el = $('#insp'); const v = S.cur.v;
  if (!S.sel) {
    const top = Object.entries(imp).filter(([, x]) => x > 0.03).sort((a, b) => b[1] - a[1]).slice(0, 7);
    el.innerHTML = `<h3>Órganos más afectados</h3><div class="sub">En t = ${nf(S.t, 1)} h, incluye la condición basal del paciente. Toque uno para ver parámetros, antecedentes, dianas y fármaco en el tejido.</div>` +
      (top.length ? `<ul class="toplist">${top.map(([o, x]) => `<li><button type="button" data-o="${o}"><span class="bar"><i style="width:${Math.round(x * 100)}%"></i></span><span>${ORG[o]}</span></button></li>`).join('')}</ul>` : '<p class="sub">Sin cambios relevantes respecto del sujeto sano.</p>');
    return;
  }
  const o = S.sel;
  const ps = P.filter(p => p.o === o);
  const tgs = [];
  for (const T in S.cur.a) {
    const a = S.cur.a[T]; if (Math.abs(a) < 0.03) continue;
    const m = a > 0 ? TG[T].up : TG[T].dn; if (!m) continue;
    if (Object.keys(m).some(k => ps.some(p => p.id === k || (k === 'gluF' && p.id === 'glu') || (k === 'qt' && p.id === 'qtc') || (k === 'rass' && p.id === 'sas') || (['contr', 'pre'].includes(k) && ['co', 'map'].includes(p.id))))) tgs.push([T, a]);
  }
  tgs.sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
  const dz = (condOrgans()[o] || []).map(condLabel);
  const tl = S.sim ? (tissueLevels(S.sim, idxNow())[o] || []).sort((a, b) => b.l - a.l) : [];
  el.innerHTML = `<h3>${ORG[o]}</h3><div class="sub">Impacto ${Math.round((imp[o] || 0) * 100)} % · <button type="button" class="chip" data-o="">ver todos</button></div>
    ${dz.length ? `<div class="dzl">${dz.map(x => `<span class="tag dzt">${esc(x)}</span>`).join('')}</div>` : ''}
    <table>${ps.map(p => { const st = status(p, v[p.id], S.pt); const b = baseOf(p, S.pt); return `<tr class="pr st-${st}"><td>${p.n}<div class="pu">basal ${nf(b, p.dp)}</div></td><td class="pv">${nf(v[p.id], p.dp)} <span class="pu">${p.u}</span></td></tr>`; }).join('')}</table>
    <div class="tgs">${tgs.map(([T, a]) => `<span class="tag ${a > 0 ? 'up' : 'dn'}">${a > 0 ? '▲' : '▼'} ${TG[T].n} ${a > 0 ? '+' : '−'}${Math.round(Math.abs(a) * 100)}%</span>`).join('') || '<span class="sub">Ninguna diana activa sobre este órgano.</span>'}</div>
    ${tl.length ? `<h4 class="lbl" style="margin:12px 0 6px">Fármaco en el tejido</h4><ul class="toplist">${tl.map(e => `<li><div class="tl"><span class="bar"><i style="width:${Math.round(e.l * 100)}%;background:${colorOf(e.di)}"></i></span><span>${esc(DB[S.reg[e.di].id].n)}</span><span class="mono pu">${Math.round(e.l * 100)} %</span></div></li>`).join('')}</ul>` : ''}`;
}
function renderPatientSummary() {
  const M = patientModel(S.pt);
  $('#clcr-eff').textContent = Math.abs(M.clcr - S.pt.clcr) > 0.5 ? `ClCr efectivo ${Math.round(M.clcr)}` : '';
  renderAdj(M);
  const ids = Object.keys(S.pt.conds);
  $('#ptsum').innerHTML = `<span class="mono">${S.pt.emb ? 'Embarazada · ' + TRIM[S.pt.trim || 3].toLowerCase() : (S.pt.yrs != null ? S.pt.yrs + ' años' : AGES[S.pt.age].split(' (')[0])} · ${nf(S.pt.w, 0)} kg · ClCr ${Math.round(M.clcr)} mL/min</span>` + (ids.length ? ids.map(id => `<span class="tag dzt">${esc(condLabel(id))}</span>`).join('') : '<span class="pu">sin antecedentes</span>')
    + (S.sim && S.sim.fb && S.sim.fb.q ? `<span class="chip-eta" title="Retroalimentación: el gasto cardíaco y la filtración que produce el régimen vuelven sobre la depuración de los fármacos. Rango a lo largo de la simulación, relativo al basal del paciente.">Depuración con el régimen: flujo ×${nf(S.sim.fb.qmin, 2)}–${nf(S.sim.fb.qmax, 2)} · filtración ×${nf(S.sim.fb.rmin, 2)}–${nf(S.sim.fb.rmax, 2)}</span>` : '')
    + Object.keys(S.pt.eta || {}).map(id => `<span class="chip-eta" title="Parámetros individuales estimados con niveles">${esc(DB[id].n)}: CL ×${nf(S.pt.eta[id].cl, 2)} · V ×${nf(S.pt.eta[id].v, 2)}<button type="button" data-uneta="${id}" aria-label="Volver a los parámetros poblacionales de ${esc(DB[id].n)}">×</button></span>`).join('');
}

/* ---------- tiempo ---------- */
function renderTime() {
  const d = Math.floor(S.t / 24), h = S.t - d * 24;
  $('#tv').innerHTML = `${nf(S.t, 1)} h<small>día ${d + 1} · ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}</small>`;
  const sl = $('#tslider'); sl.max = S.H; if (Math.abs(+sl.value - S.t) > 1e-6) sl.value = S.t;
  $('#horizon').value = String(S.H);
}
function goPeak() {
  if (!S.ser) return;
  let best = 0, bj = 0;
  S.ser.idxs.forEach((ix, j) => {
    let sc = 0; P.forEach(p => { sc += Math.min(1, Math.abs(S.ser.vals[p.id][j] - baseOf(p, S.pt)) / p.sc); });
    if (sc > best) { best = sc; bj = j; }
  });
  S.t = S.ser.idxs[bj] * DT; renderAll();
}
function togglePlay() {
  S.playing = !S.playing; $('#play').textContent = S.playing ? 'Pausa' : 'Reproducir';
  if (!S.playing) return;
  if (S.t >= S.H - 1e-6) S.t = 0;
  let last = performance.now();
  const step = now => {
    if (!S.playing) return;
    const dt = (now - last) / 1000; last = now;
    S.t = Math.min(S.H, S.t + dt * S.H / (S.spd || 12));
    renderAll();
    if (S.t >= S.H) { S.playing = false; $('#play').textContent = 'Reproducir'; return; }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- monitor ---------- */
function spark(p, j) {
  if (!S.ser) return '';
  const arr = S.ser.vals[p.id]; const b = baseOf(p, S.pt);
  let mn = Math.min(b, ...arr), mx = Math.max(b, ...arr);
  if (p.lo != null && p.lo > -1 && p.lo < 900) { mn = Math.min(mn, p.lo); }
  if (p.hi != null && p.hi < 900) { mx = Math.max(mx, p.hi); }
  if (mx - mn < 1e-6) { mx = mn + 1; }
  const pad = (mx - mn) * 0.08; mn -= pad; mx += pad;
  const W = 64, H = 18, y = val => H - (val - mn) / (mx - mn) * H, x = i => i / (arr.length - 1) * W;
  let d = ''; for (let i = 0; i < arr.length; i += 2) d += (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(arr[i]).toFixed(1);
  let band = '';
  if (!p.eff && !p.rel && p.lo != null) { const lo = Math.max(mn, p.lo), hi = Math.min(mx, p.hi); if (hi > lo) band = `<rect x="0" width="${W}" y="${y(hi).toFixed(1)}" height="${(y(lo) - y(hi)).toFixed(1)}" fill="var(--ok)" opacity=".12"/>`; }
  const cj = Math.round(S.t / S.H * (arr.length - 1));
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">${band}<line x1="0" x2="${W}" y1="${y(b).toFixed(1)}" y2="${y(b).toFixed(1)}" stroke="var(--line)" stroke-dasharray="2 2"/><path d="${d}" fill="none" stroke="var(--muted)" stroke-width="1.2"/><circle cx="${x(cj).toFixed(1)}" cy="${y(arr[cj]).toFixed(1)}" r="2.2" fill="var(--accent)"/></svg>`;
}
function renderMonitor() {
  const v = S.cur.v;
  $('#mon').innerHTML = SYS.map(s => {
    const ps = P.filter(p => p.s === s.id);
    const sts = ps.map(p => status(p, v[p.id], S.pt));
    const nc = sts.filter(x => x === 'crit').length, nw = sts.filter(x => x === 'warn').length;
    const pill = nc ? `<span class="pill crit">${nc} crítico${nc > 1 ? 's' : ''}</span>` : nw ? `<span class="pill warn">${nw} fuera de rango</span>` : `<span class="pill">estable</span>`;
    const hl = S.sel && s.o.includes(S.sel);
    return `<section class="sys ${hl ? 'hl' : ''}" data-sys="${s.id}"><header><h3>${s.n}</h3>${pill}</header>` + ps.map((p, i) => {
      const val = v[p.id], b = baseOf(p, S.pt), dv = val - b, st = sts[i];
      const tiny = Math.abs(dv) < Math.pow(10, -p.dp) * 0.5 || Math.abs(dv) < p.sc * 0.01;
      return `<div class="pr st-${st}" title="${esc(p.n)} · basal ${nf(b, p.dp)} ${p.u} · evidencia ${esc(EVIDN[evidMon(p.id)])}"><span class="pn">${p.n}</span>${spark(p)}<span class="pv">${nf(val, p.dp)}</span><span class="pu">${p.u}</span><span class="pd">${tiny ? '—' : (dv > 0 ? '▲' : '▼') + nf(Math.abs(dv), p.dp)}</span></div>`;
    }).join('') + '</section>';
  }).join('');
}

/* ---------- alertas ---------- */
/* ---------- alertas que salen de las tablas de datos ----------
   Las tablas de compatibilidad EV (datos/compatibilidad.json) y de interacciones PK/PD (datos/interacciones.json)
   viajan dentro de la página, selladas con el resto de la obra. Aquí solo se las consulta con el régimen activo: qué
   fármacos comparten vía física, con qué diluyente y a qué concentración van, y a qué horas se administran los
   enterales. Lo que la tabla no dice no se inventa, y la ausencia de datos nunca se lee como compatible. */
const SEV_TABLA = { mayor: 'grave', moderada: 'moderada', menor: 'leve' };
const VIA_TABLA = { oral: 'enteral', iv: 'EV', ivc: 'EV', inf: 'EV' };
const VERED_SEV = { incompatible: 'grave', variable: 'moderada', provisorio: 'moderada', sin_datos: 'moderada', compatible: 'leve' };
const VERED_N = { incompatible: 'incompatible', variable: 'variable', provisorio: 'provisorio', sin_datos: 'sin datos', compatible: 'compatible' };
const nomTabla = id => (DB[id] && DB[id].n) || ((SFH_INTER.externos || []).find(e => e.id === id) || {}).n || id;
const lineaDe = x => (isIV(x) ? +(x.linea || 1) : 0);
const prepDe = x => (isIV(x) && PREP[x.id] ? (x.prep || prepDefaults(x)) : null);
const solvDe = x => { const p = prepDe(x); return p && ['SF', 'SG5', 'RL'].includes(p.dil) ? p.dil : null; };
// la tabla trabaja en mg/mL: una presentación en unidades internacionales (heparina, insulina) no se compara
const concDe = x => { const p = prepDe(x); if (!p) return null; try { const i = prepInfo(x, S.pt); return i && i.amtU === 'mg' ? i.c : null; } catch (e) { return null; } };
function horasDe(x) {
  if (x.mode === 'continua' || !isFinite(x.start)) return null;
  const tau = x.mode === 'unica' ? 24 : (x.tau || 24), hs = [];
  for (let h = x.start; h < x.start + 24 && hs.length < 24; h += tau) hs.push(((h % 24) + 24) % 24);
  return [...new Set(hs)].sort((a, b) => a - b);
}
function alertasTabla() {
  const out = [];
  const add = (id, sev, type, title, body, drugs, resumen) => out.push({ id, sev, type, title, body, drugs: drugs.filter(d => d != null), resumen: resumen || '' });
  if (typeof CompatEV !== 'undefined' && S.reg.length) {
    const ev = S.reg.map((x, di) => ({ x, di })).filter(o => isIV(o.x));
    const lineas = {};
    ev.forEach(o => { const L = lineaDe(o.x); (lineas[L] = lineas[L] || []).push(o); });
    // 1 · el diluyente elegido para un fármaco: no necesita un segundo fármaco para ser un problema
    ev.forEach(o => {
      const s = solvDe(o.x); if (!s) return;
      const inc = CompatEV.solventeEV(SFH_COMPAT, o.x.id, s);
      if (!inc) return;
      add(`tb-sol-${o.x.uid}`, 'grave', 'Compatibilidad EV', `${nomTabla(o.x.id)} no va en ${DIL[s].n}`,
        `${inc.nota ? inc.nota + '. ' : ''}Diluyentes incompatibles según la tabla: ${inc.incompatibles.map(d => DIL[d] ? DIL[d].n : d).join(', ')}. Fuente: ${inc.fuente}`, [o.di]);
    });
    Object.keys(lineas).forEach(L => {
      const miembros = lineas[L];
      const nL = Object.keys(lineas).length > 1 ? ` (vía ${L})` : '';
      // 2 · cada par que comparte la vía física
      for (let i = 0; i < miembros.length; i++) for (let j = i + 1; j < miembros.length; j++) {
        const A = miembros[i], B = miembros[j];
        const sa = solvDe(A.x), sb = solvDe(B.x);
        // con diluyentes distintos solo valen los registros que no dependen del solvente: «mezcla» no calza con ninguno
        const mixto = !!(sa && sb && sa !== sb);
        const solvente = mixto ? 'mezcla' : (sa || sb || null);
        const r = CompatEV.compatEV(SFH_COMPAT, A.x.id, B.x.id, { modo: 'Y', solvente, concA: concDe(A.x), concB: concDe(B.x) });
        if (!r.alerta) continue;
        const partes = [r.recomendacion];
        if (r.veredicto !== 'sin_datos') partes.push(`Veredicto del par: ${VERED_N[r.veredicto]}; en las condiciones de este régimen: ${VERED_N[r.condicion]}.`);
        if (mixto) partes.push(`Van con diluyentes distintos (${DIL[sa].n} y ${DIL[sb].n}): solo se aplicaron los registros que no dependen del solvente.`);
        if (r.aviso) partes.push(r.aviso);
        if (r.registros.length) partes.push(`Fuente: ${r.registros[0].fuente}`);
        add(`tb-par-${A.x.uid}-${B.x.uid}`, VERED_SEV[r.veredicto] || 'moderada', 'Compatibilidad EV',
          `${nomTabla(A.x.id)} + ${nomTabla(B.x.id)} en la misma vía${nL}`, partes.filter(Boolean).join(' '), [A.di, B.di],
          `Tabla de CHARLIE: par ${VERED_N[r.veredicto]}${r.condicion !== r.veredicto ? `, ${VERED_N[r.condicion]} en estas condiciones` : ''}${r.registros.length ? `. Fuente: ${r.registros[0].fuente}` : ''}`);
      }
      // 3 · mezclas de tres o más fármacos y emulsiones lipídicas: la compatibilidad por pares no basta
      const lin = CompatEV.lineaEV(SFH_COMPAT, miembros.map(o => o.x.id), { modo: 'Y' });
      const diDe = id => { const o = miembros.find(m => m.x.id === id); return o ? o.di : null; };
      lin.mezclas.filter(m => m.resultado !== 'compatible').forEach((m, k) => {
        add(`tb-mez-${L}-${k}`, m.resultado === 'incompatible' ? 'grave' : 'moderada', 'Compatibilidad EV',
          `Mezcla de ${m.farmacos.length} fármacos${nL}: ${VERED_N[m.resultado] || m.resultado}`,
          `${m.farmacos.map(nomTabla).join(' + ')}. ${m.nota || ''} Fuente: ${m.fuente}`, m.farmacos.map(diDe));
      });
      if (lin.emulsion) {
        add(`tb-emu-${L}`, 'moderada', 'Compatibilidad EV', `Emulsión lipídica con otros fármacos en la misma vía${nL}`,
          `${lin.emulsion.nota} Fuente: ${lin.emulsion.fuente}`, [diDe(lin.emulsion.farmaco)]);
      }
    });
  }
  if (typeof InteraccionesFT !== 'undefined' && (S.reg.length || (S.otros || []).length)) {
    const dis = {};
    const ind = [];
    S.reg.forEach((x, di) => {
      const via = VIA_TABLA[rtOf(x)]; if (!via) return;
      if (dis[x.id] == null) dis[x.id] = di;
      ind.push({ id: x.id, via, horas: horasDe(x) });
    });
    // productos que el paciente toma por su cuenta y no se simulan (antiácidos, calcio, hierro): solo alertan
    (S.otros || []).forEach(id => ind.push({ id, via: 'enteral', horas: null }));
    InteraccionesFT.interaccionesFT(SFH_INTER, ind).forEach((e, k) => {
      const sev = e.conducta === 'separar' && e.cumple ? 'leve' : (SEV_TABLA[e.gravedad] || 'moderada');
      const partes = [e.recomendacion, e.efecto ? `Efecto: ${e.efecto}.` : '', e.mecanismo ? `Mecanismo: ${e.mecanismo}.` : ''];
      if (e.conducta === 'separar') partes.push(e.cumple ? `Los horarios del régimen respetan la separación (${e.detalle}).` : `No se cumple con este horario: ${e.detalle}.`);
      if (e.alternativa) partes.push(`Si no hay alternativa más segura: ${e.alternativa}.`);
      partes.push(`Conducta: ${e.conducta} · gravedad ${e.gravedad} · evidencia ${e.nivel}. Fuente: ${e.fuente}`);
      add(`tb-ix-${k}`, sev, `Interacción ${e.tipo}`, `${nomTabla(e.a)} + ${nomTabla(e.b)}`, partes.filter(Boolean).join(' '), [dis[e.a], dis[e.b]],
        `Tabla de CHARLIE: conducta ${e.conducta}, gravedad ${e.gravedad}, evidencia ${e.nivel}.${e.conducta === 'separar' ? ` ${e.cumple ? 'Los horarios respetan la separación' : 'No se cumple con este horario'}.` : ''} Fuente: ${e.fuente}`);
    });
  }
  return out;
}
/* ---------- las tablas, para consultarlas sin un paciente cargado ----------
   Mismo dato que alimenta las alertas: no hay una copia aparte. Cada fila lleva su fuente y su nivel de evidencia,
   y la ficha muestra los registros que respaldan el veredicto, con el método con que se midieron. */
const GRAV_N = { mayor: 'mayor', moderada: 'moderada', menor: 'menor' };
function tbFarmacos() {
  const ids = new Set();
  SFH_COMPAT.veredictos.forEach(v => { ids.add(v.a); ids.add(v.b); });
  return [...ids].sort((x, y) => nomTabla(x).localeCompare(nomTabla(y), 'es'));
}
function tbCompatHTML() {
  const t = S.tb, fs = tbFarmacos();
  const opc = (sel) => fs.map(id => `<option value="${id}" ${sel === id ? 'selected' : ''}>${esc(nomTabla(id))}</option>`).join('');
  let res = '';
  if (t.a && t.b && t.a !== t.b) {
    const r = CompatEV.compatEV(SFH_COMPAT, t.a, t.b, { modo: t.modo, solvente: t.solv || null });
    res = `<div class="tbr"><h4>${esc(nomTabla(t.a))} + ${esc(nomTabla(t.b))} <span class="vd vd-${r.veredicto}">${esc(VERED_N[r.veredicto])}</span></h4>
      <p>${esc(r.recomendacion)}</p>
      <p class="tbf">En las condiciones elegidas: <b>${esc(VERED_N[r.condicion])}</b>${r.aviso ? ' · ' + esc(r.aviso) : ''}</p>
      ${r.registros.length ? `<p class="tbf">Registros que calzan: ${r.registros.map(x => `${esc(x.metodo)} (${esc(x.fuente)}, nivel ${esc(x.nivel)})`).join(' · ')}</p>` : '<p class="tbf">Ningún registro calza con el solvente y las concentraciones elegidos: la tabla no respalda esa condición.</p>'}</div>`;
  }
  const q = (t.q || '').toLowerCase();
  const vers = SFH_COMPAT.veredictos
    .filter(v => !t.filtro || v.veredicto === t.filtro)
    .filter(v => !q || (nomTabla(v.a) + ' ' + nomTabla(v.b)).toLowerCase().includes(q))
    .sort((x, y) => nomTabla(x.a).localeCompare(nomTabla(y.a), 'es') || nomTabla(x.b).localeCompare(nomTabla(y.b), 'es'));
  const tope = t.todo ? vers.length : 15;
  const filas = vers.slice(0, tope).map((v, k) => {
    const clave = `${v.a}|${v.b}|${v.modo}`;
    const regs = SFH_COMPAT.registros.filter(x => (x.a === v.a && x.b === v.b) || (x.a === v.b && x.b === v.a));
    return `<button type="button" class="tbi" data-par="${esc(clave)}" aria-expanded="${t.sel === clave}">
        <span>${esc(nomTabla(v.a))} + ${esc(nomTabla(v.b))} <span class="tbf">· ${esc(v.modo === 'Y' ? 'en Y' : v.modo)}</span></span>
        <span class="vd vd-${v.veredicto}">${esc(VERED_N[v.veredicto])}</span></button>
      ${t.sel === clave ? `<div class="tbr"><p>${esc(v.recomendacion)}</p>${v.aviso ? `<p class="tbf">${esc(v.aviso)}</p>` : ''}
        ${regs.map(x => `<p class="tbf"><b>${esc(x.resultado)}</b> · ${esc(x.metodo)} · solvente ${esc(x.solvente)}${x.concA ? ` · ${x.concA[0]}–${x.concA[1]} mg/mL` : ''} · nivel ${esc(x.nivel)} · ${esc(x.fuente)}${x.nota ? ` · ${esc(x.nota)}` : ''}</p>`).join('')}</div>` : ''}`;
  }).join('');
  return `<div class="tbq">
      <label class="lbl" for="tb-a">Fármaco</label><select id="tb-a" data-tb="a"><option value="">—</option>${opc(t.a)}</select>
      <label class="lbl" for="tb-b">con</label><select id="tb-b" data-tb="b"><option value="">—</option>${opc(t.b)}</select>
      <label class="lbl" for="tb-modo">Modo</label><select id="tb-modo" data-tb="modo"><option value="Y" ${t.modo === 'Y' ? 'selected' : ''}>En Y</option><option value="matraz" ${t.modo === 'matraz' ? 'selected' : ''}>En el mismo matraz</option><option value="linea" ${t.modo === 'linea' ? 'selected' : ''}>En la misma línea</option></select>
      <label class="lbl" for="tb-solv">Solvente</label><select id="tb-solv" data-tb="solv"><option value="">Sin especificar</option><option value="SF" ${t.solv === 'SF' ? 'selected' : ''}>Suero fisiológico</option><option value="SG5" ${t.solv === 'SG5' ? 'selected' : ''}>Suero glucosado 5 %</option><option value="RL" ${t.solv === 'RL' ? 'selected' : ''}>Ringer lactato</option></select>
    </div>${res}
    <div class="tbq"><input id="tb-q" type="search" data-tb="q" value="${esc(t.q || '')}" placeholder="Buscar fármaco" aria-label="Buscar en la tabla de compatibilidad">
      ${['', 'incompatible', 'variable', 'provisorio', 'compatible'].map(f => `<button type="button" class="chip${t.filtro === f ? ' on' : ''}" data-tbf="${f}">${f ? esc(VERED_N[f]) : 'todos'}</button>`).join('')}</div>
    <p class="tbcount">${vers.length} ${vers.length === 1 ? 'par' : 'pares'} en la tabla · ${SFH_COMPAT.registros.length} registros, ${(SFH_COMPAT.mezclas || []).length} mezclas de tres o más</p>
    <div class="tbl">${filas}</div>
    ${vers.length > tope ? `<p class="tbcount"><button type="button" class="chip" data-tbtodo="1">Ver los ${vers.length} pares</button></p>` : (t.todo && vers.length > 15 ? `<p class="tbcount"><button type="button" class="chip" data-tbtodo="0">Ver menos</button></p>` : '')}
    <p class="tbf">Tabla propia de CHARLIE, armada desde fichas técnicas y estudios primarios: cada fila dice con qué método se midió y de dónde viene. Para consultas que esta tabla no cubre existe <a href="https://www.stabilis.org/" target="_blank" rel="noopener">Stabilis</a>, cuyos datos no se reproducen aquí.</p>`;
}
function tbInterHTML() {
  const t = S.tb, q = (t.q || '').toLowerCase();
  const xs = SFH_INTER.interacciones
    .filter(e => !t.grav || e.gravedad === t.grav)
    .filter(e => !t.cond || e.conducta === t.cond)
    .filter(e => !q || (nomTabla(e.a) + ' ' + nomTabla(e.b)).toLowerCase().includes(q))
    .sort((x, y) => (['mayor', 'moderada', 'menor'].indexOf(x.gravedad) - ['mayor', 'moderada', 'menor'].indexOf(y.gravedad)) || nomTabla(x.a).localeCompare(nomTabla(y.a), 'es'));
  const tope = t.todo ? xs.length : 15;
  const filas = xs.slice(0, tope).map((e, k) => {
    const clave = `${e.a}|${e.b}|${e.tipo}`;
    return `<button type="button" class="tbi" data-ix="${esc(clave)}" aria-expanded="${t.sel === clave}">
        <span>${esc(nomTabla(e.a))} + ${esc(nomTabla(e.b))} <span class="tbf">· ${esc(e.tipo)} · ${esc(e.conducta)}${e.via !== 'cualquiera' ? ' · ' + esc(e.via) : ''}</span></span>
        <span class="vd vd-${e.gravedad}">${esc(GRAV_N[e.gravedad])}</span></button>
      ${t.sel === clave ? `<div class="tbr"><p>${esc(e.recomendacion)}</p>
        <p class="tbf"><b>Efecto:</b> ${esc(e.efecto)}</p><p class="tbf"><b>Mecanismo:</b> ${esc(e.mecanismo)}</p>
        ${e.separar_h ? `<p class="tbf"><b>Separación:</b> ${e.separar_h.antes} h antes o ${e.separar_h.despues} h después</p>` : ''}
        ${e.alternativa ? `<p class="tbf"><b>Si no hay alternativa:</b> ${esc(e.alternativa)}</p>` : ''}
        <p class="tbf">Nivel ${esc(e.nivel)} · ${esc(e.fuente)}</p></div>` : ''}`;
  }).join('');
  const cuenta = (campo, v) => SFH_INTER.interacciones.filter(e => e[campo] === v).length;
  return `<div class="tbq"><input id="tb-q" type="search" data-tb="q" value="${esc(t.q || '')}" placeholder="Buscar fármaco" aria-label="Buscar en la tabla de interacciones">
      ${['', 'mayor', 'moderada', 'menor'].map(g => `<button type="button" class="chip${t.grav === g ? ' on' : ''}" data-tbg="${g}">${g ? esc(g) + ' (' + cuenta('gravedad', g) + ')' : 'toda gravedad'}</button>`).join('')}</div>
    <div class="tbq">${['', 'separar', 'ajustar', 'evitar', 'vigilar'].map(c => `<button type="button" class="chip${t.cond === c ? ' on' : ''}" data-tbc="${c}">${c ? esc(c) + ' (' + cuenta('conducta', c) + ')' : 'toda conducta'}</button>`).join('')}</div>
    <p class="tbcount">${xs.length} ${xs.length === 1 ? 'interacción' : 'interacciones'} de ${SFH_INTER.interacciones.length} en la tabla</p>
    <div class="tbl">${filas}</div>
    ${xs.length > tope ? `<p class="tbcount"><button type="button" class="chip" data-tbtodo="1">Ver las ${xs.length}</button></p>` : (t.todo && xs.length > 15 ? `<p class="tbcount"><button type="button" class="chip" data-tbtodo="0">Ver menos</button></p>` : '')}
    <p class="tbf">Los productos que no están en la biblioteca (antiácidos, calcio, hierro) aparecen en la tabla porque alteran la absorción de fármacos que sí están: se activan con «Además toma», en el panel de alertas.</p>`;
}
function renderTablas() {
  const el = $('#tbbody'); if (!el) return;
  el.innerHTML = S.tb.vista === 'inter' ? tbInterHTML() : tbCompatHTML();
  document.querySelectorAll('#tbsel .chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vista === S.tb.vista)));
}
/* ---------- reportar: la vía por la que una observación vuelve al proyecto ----------
   Sin servidor todavía, de modo que el reporte se guarda en este navegador y sale por donde la persona decida:
   descargado, copiado o abierto como incidencia en el repositorio. Lleva el contexto de la simulación (fármacos,
   paciente simulado, tiempo y alertas vivas) y la versión con su huella, que es lo que permite reproducirlo. */
const REPK = 'sfh.reportes';
const REP_LBL = { alerta: 'Qué alerta debería mostrar el simulador', obs: 'Tu observación', noesp: 'Qué efecto simulado no corresponde', tabla: 'Qué dato de la tabla habría que corregir' };
const REP_N = { alerta: 'Falta una alerta', obs: 'Observación', noesp: 'Efecto no esperado', tabla: 'Dato de una tabla' };
let repTipo = 'alerta', repSobre = 'simulacion';
const repLeer = () => { try { return JSON.parse(stGet(REPK) || '[]'); } catch (e) { return []; } };
const repEscribir = rs => stSet(REPK, JSON.stringify(rs.slice(-50)));
function repContexto() {
  const p = S.pt, c = [];
  c.push(`Paciente simulado: ${p.yrs} años, ${p.sex === 'F' ? 'mujer' : 'hombre'}, ${nf(p.w, 0)} kg, ${nf(p.h, 0)} cm, ClCr ${nf(p.clcr, 0)} mL/min${p.emb ? ', embarazada' : ''}`);
  const conds = Object.keys(p.conds || {}).filter(k => p.conds[k]);
  if (conds.length) c.push(`Antecedentes activos: ${conds.join(', ')}`);
  if (p.ecc && p.ecc.mode && p.ecc.mode !== 'none') c.push(`Terapia extracorpórea: ${p.ecc.mode}`);
  if (S.reg.length) c.push('Régimen: ' + S.reg.map(x => {
    const extra = isIV(x) ? ` · vía ${lineaDe(x)}${solvDe(x) ? ' en ' + DIL[solvDe(x)].n : ''}` : '';
    return `${DB[x.id].n} ${nf(x.dose, 2)} ${unitOf(x)} ${ROUTES[rtOf(x)]}${x.mode !== 'unica' ? ` c/${x.tau || 24} h` : ''} desde ${nf(x.start, 1)} h${extra}`;
  }).join(' · '));
  c.push(`Tiempo observado: ${nf(S.t, 1)} h de ${S.H} h`);
  const viv = [...(S.tbA || []), ...(S.pkA || []), ...((S.cur && S.cur.alerts) || [])];
  if (viv.length) c.push('Alertas vivas: ' + viv.slice(0, 8).map(a => a.title).join(' · '));
  if (repSobre === 'tabla') c.push(`Tabla abierta: ${S.tb.vista === 'inter' ? 'interacciones' : 'compatibilidad EV'}${S.tb.sel ? ` · fila ${S.tb.sel}` : ''}`);
  return c;
}
function repTexto(r) {
  return [`# Reporte de CHARLIE · ${REP_N[r.tipo] || r.tipo}`,
    `Fecha: ${r.fecha}`,
    `Versión: ${r.version} · huella ${r.huella}`,
    '', '## Lo observado', r.texto || '(sin texto)',
    ...(r.porque ? ['', '## Por qué no debería producirse', r.porque] : []),
    ...(r.ref ? ['', '## Evidencia', `${r.ref} (${r.fuente})`] : []),
    '', '## Contexto', ...r.ctx.map(x => '- ' + x), ''].join('\n');
}
function repMsg(t) { const el = $('#rep-msg'); if (el) el.textContent = t || ''; }
function repRender() {
  $('#rep-lbl').textContent = REP_LBL[repTipo];
  $('#rep-pqw').hidden = repTipo !== 'noesp';
  document.querySelectorAll('#rep-tipo .chip').forEach(b => b.classList.toggle('on', b.dataset.reptipo === repTipo));
  const ctx = repContexto();
  $('#rep-ctx').innerHTML = ctx.map(x => `<span class="chip" aria-hidden="false">${esc(x.length > 90 ? x.slice(0, 88) + '…' : x)}</span>`).join('');
  const rs = repLeer();
  $('#rep-n').textContent = String(rs.length);
  $('#rep-list').innerHTML = rs.length ? rs.slice().reverse().map((r, k) => `<div class="repi"><button type="button" data-repdel="${rs.length - 1 - k}" aria-label="Borrar este reporte">quitar</button><b>${esc(REP_N[r.tipo] || r.tipo)}</b> · ${esc(r.fecha.slice(0, 16).replace('T', ' '))}<br>${esc((r.texto || '').slice(0, 140))}</div>`).join('')
    : '<p class="sello">Todavía no hay reportes guardados en este navegador.</p>';
}
function repActual() {
  return { tipo: repTipo, sobre: repSobre, fecha: new Date().toISOString(), version: (SFH_SELLO && SFH_SELLO.version) || APP_VER,
    huella: (SFH_SELLO && SFH_SELLO.huella) || '—', texto: $('#rep-txt').value.trim(), porque: repTipo === 'noesp' ? $('#rep-pq').value.trim() : '',
    ref: $('#rep-ref').value.trim(), fuente: $('#rep-src').value, ctx: repContexto() };
}
function repAbrir(sobre) {
  repSobre = sobre || 'simulacion';
  if (sobre === 'tabla') repTipo = 'tabla';
  repRender(); repMsg('');
  const d = $('#rep'); if (d && d.showModal) d.showModal();
}
function repEntregar(data, filename, ok) {
  return dlReady().then(cap => {
    if (cap) return cap.save({ filename, data }).then(() => repMsg(ok));
    return navigator.clipboard.writeText(data).then(() => repMsg('No se pudo descargar aquí: el reporte quedó copiado al portapapeles.'));
  }).catch(() => repMsg('No se pudo entregar el archivo. Usa «Copiar» y pégalo donde quieras guardarlo.'));
}
function repIniciar() {
  const d = $('#rep'); if (!d) return;
  document.addEventListener('click', ev => { const b = ev.target.closest('[data-rep]'); if (b) { ev.preventDefault(); repAbrir(b.dataset.rep); } });
  $('#rep-tipo').addEventListener('click', ev => { const b = ev.target.closest('[data-reptipo]'); if (!b) return; repTipo = b.dataset.reptipo; repRender(); });
  $('#rep-list').addEventListener('click', ev => {
    const b = ev.target.closest('[data-repdel]'); if (!b) return;
    const rs = repLeer(); rs.splice(+b.dataset.repdel, 1); repEscribir(rs); repRender();
  });
  $('#rep-save').addEventListener('click', () => {
    const r = repActual();
    if (!r.texto) return repMsg('Escribe primero qué observaste.');
    const rs = repLeer(); rs.push(r); repEscribir(rs); USO.marcar('accion', 'reporte'); repRender();
    repMsg('Guardado en este navegador. Descárgalo o ábrelo como incidencia para que llegue al proyecto.');
    // Con sesión abierta, el reporte también queda en la cuenta (con su contexto), y entra en las estadísticas solo
    // si la persona aceptó compartir. Sin red queda pendiente y sube después.
    if (typeof CUENTA !== 'undefined' && CUENTA.activa && CUENTA.sesion())
      CUENTA.reporte({ tipo: r.tipo, texto: repTexto(r), evidencia: r.ref ? `${r.ref} (${r.fuente})` : '' })
        .then(x => repMsg(x.pendientes ? 'Guardado en este navegador; se sube a tu cuenta cuando haya conexión.' : 'Guardado en este navegador y en tu cuenta.'))
        .catch(() => repMsg('Guardado en este navegador; se sube a tu cuenta cuando haya conexión.'));
  });
  $('#rep-dl').addEventListener('click', () => {
    const r = repActual();
    if (!r.texto) return repMsg('Escribe primero qué observaste.');
    repEntregar(repTexto(r), `reporte_charlie_${r.fecha.slice(0, 10)}.md`, 'Reporte descargado.');
  });
  $('#rep-copy').addEventListener('click', () => {
    const r = repActual();
    if (!r.texto) return repMsg('Escribe primero qué observaste.');
    navigator.clipboard.writeText(repTexto(r)).then(() => repMsg('Reporte copiado al portapapeles.')).catch(() => repMsg('No se pudo copiar aquí.'));
  });
  $('#rep-gh').addEventListener('click', () => {
    const r = repActual();
    if (!r.texto) return repMsg('Escribe primero qué observaste.');
    // la barra de direcciones tiene límite: el cuerpo va recortado y el reporte completo se puede descargar aparte
    const cuerpo = repTexto(r).slice(0, 5500);
    const u = `${(SFH_SELLO && SFH_SELLO.origen) || 'https://github.com/Jottaignacio/simulador-farmacofisiologico'}/issues/new?title=${encodeURIComponent('[reporte] ' + (REP_N[r.tipo] || r.tipo) + ': ' + r.texto.slice(0, 60))}&body=${encodeURIComponent(cuerpo)}`;
    window.open(u, '_blank', 'noopener');
    repMsg('Se abrió el formulario de incidencia con el reporte escrito. Revísalo antes de enviarlo.');
  });
  $('#rep-dlall').addEventListener('click', () => {
    const rs = repLeer();
    if (!rs.length) return repMsg('No hay reportes guardados.');
    repEntregar(rs.map(repTexto).join('\n---\n\n'), `reportes_charlie_${new Date().toISOString().slice(0, 10)}.md`, `${rs.length} reportes descargados.`);
  });
  $('#rep-clear').addEventListener('click', () => {
    if (!confirm('¿Borrar todos los reportes guardados en este navegador? Los que ya descargaste o enviaste no se ven afectados.')) return;
    stDel(REPK); repRender(); repMsg('Reportes borrados.');
  });
}
function renderOtros() {
  const el = $('#otros'); if (!el) return;
  const ext = SFH_INTER.externos || [];
  el.innerHTML = `<span class="lbl">Además toma</span>` + ext.map(e =>
    `<button type="button" class="chip${(S.otros || []).includes(e.id) ? ' on' : ''}" data-otro="${e.id}" title="${esc(e.nota || '')}">${esc(e.n)}</button>`).join('')
    + `<span class="hint">productos que no se simulan: solo entran en las alertas de la tabla</span>`;
}
const SEVORD = { grave: 0, moderada: 1, leve: 2, info: 3 };
const SEVN = { grave: 'Grave', moderada: 'Moderada', leve: 'Leve', info: 'Informativa' };
function renderAlerts() {
  const v = S.cur.v;
  const fnd = P.map(p => ({ p, st: status(p, v[p.id], S.pt) })).filter(o => o.st === 'crit' || o.st === 'warn');
  // Escribir innerHTML obliga al navegador a recomponer todo el bloque. Con ocho fármacos la lista
  // llega a 33 tarjetas y 4800 px, y eso costaba 114 de los 174 ms de cada cuadro al arrastrar el
  // cursor de tiempo, aunque en 17 de cada 24 posiciones la lista fuera idéntica. Se arma el HTML
  // (barato) y solo se escribe cuando cambió de verdad.
  const ponerSiCambia = (sel, html) => {
    const el = $(sel); if (!el || el.__html === html) return false;
    el.__html = html; el.innerHTML = html; return true;
  };
  ponerSiCambia('#find', fnd.map(o => `<span class="${o.st}">${o.p.n} ${nf(v[o.p.id], o.p.dp)} ${o.p.u}</span>`).join(''));
  const now = S.cur.alerts.slice();
  const ids = new Set(now.map(a => a.id));
  const later = [];
  if (S.ser) for (const k in S.ser.seen) if (!ids.has(k)) later.push(S.ser.seen[k]);
  const pk = [...S.pkA, ...(S.tbA || [])];
  const all = [...pk.map(a => ({ a, now: true })), ...now.map(a => ({ a, now: true })), ...later.map(o => ({ a: o.a, now: false, t: o.t }))];
  all.sort((x, y) => (y.now - x.now) || (SEVORD[x.a.sev] - SEVORD[y.a.sev]));
  // el motor ya funde las alertas idénticas del instante; aquí se funden también entre fuentes
  // (PK + clínicas + futuras), para que la lista completa no muestre nunca dos veces el mismo texto.
  // Lo de ahora manda sobre lo futuro, porque va primero tras el ordenamiento.
  // Una misma pareja de fármacos no puede dar dos tarjetas. Cuando el motor ya alerta sobre ella, su texto se queda
  // (suele decir cosas que la tabla no dice, como qué pasa con vías distintas) y de la tabla se le suma lo que agrega:
  // el veredicto o la conducta con su nivel de evidencia y su fuente, que es lo que permite rastrear el dato. Si el
  // motor no dice nada de esa pareja, la alerta de la tabla va sola, completa.
  const parDe = a => (a.drugs && a.drugs.length === 2 ? a.drugs.map(d => (S.reg[d] ? S.reg[d].id : String(d))).sort().join('|') : null);
  const esDeTabla = a => String(a.id || '').startsWith('tb-');
  const delMotor = {};
  all.forEach(o => { if (esDeTabla(o.a)) return; const k = parDe(o.a); if (k && !delMotor[k]) delMotor[k] = o; });
  const fundidas = [];
  all.forEach(o => {
    const k = esDeTabla(o.a) ? parDe(o.a) : null;
    const m = k ? delMotor[k] : null;
    if (!m) { fundidas.push(o); return; }
    if (o.a.resumen && !m.a.__conTabla) {
      m.a = Object.assign({}, m.a, { body: `${m.a.body} ${o.a.resumen}`, __conTabla: true });
      if (SEVORD[o.a.sev] < SEVORD[m.a.sev]) m.a.sev = o.a.sev;
    }
  });
  all.length = 0; all.push(...fundidas);
  const unicas = [], ix = {};
  all.forEach(o => {
    const k = `${o.a.sev}|${o.a.title}|${o.a.body}`;
    if (ix[k] == null) { ix[k] = unicas.length; unicas.push(o); return; }
    const p = unicas[ix[k]];
    p.a = Object.assign({}, p.a, { drugs: [...new Set([...(p.a.drugs || []), ...(o.a.drugs || [])])] });
  });
  all.length = 0; all.push(...unicas);
  $('#alcount').textContent = all.length ? `${all.filter(x => x.now).length} activas en t · ${later.length} en otro momento` : '';
  // El interior de la tarjeta va aparte de su envoltorio: así se puede actualizar solo lo que cambió
  // sin reescribir el contenedor entero. Los títulos llevan el valor vivo dentro («Calibre bronquial
  // 49,4 %»), de modo que el HTML cambia en cada cuadro por un dígito y comparar la lista completa
  // no sirve de nada: hay que comparar tarjeta por tarjeta.
  const interior = ({ a, now, t }) => `<div class="h"><span class="sv">${SEVN[a.sev]}</span><b>${esc(a.title)}</b><span class="ty">${a.type}</span></div>
      <p>${esc(a.body)}</p>
      ${a.drugs && a.drugs.length ? `<div class="ds">${(() => {
        // al fundir dos líneas del mismo fármaco salía su nombre dos veces: se deja una etiqueta por fármaco
        const vis = {}; return a.drugs.filter(di => S.reg[di] && !vis[S.reg[di].id] && (vis[S.reg[di].id] = 1))
          .map(di => `<span style="--dc:${colorOf(di)}">${esc(DB[S.reg[di].id].n)}</span>`).join('');
      })()}</div>` : ''}
      ${now ? '' : `<div class="when">Aparece a las ${nf(t, 1)} h · <button type="button" class="chip" data-goto="${t}">ir</button></div>`}`;
  const clase = ({ a, now }) => `al sev-${a.sev} ${now ? '' : 'later'}`;
  const clave = ({ a, now, t }) => `${a.id || a.title}|${now ? 'n' : 'f' + t}`;
  const tarjeta = o => `<article class="${clase(o)}" data-k="${esc(clave(o))}">${interior(o)}</article>`;
  // Con ocho fármacos a dosis altas la lista llegaba a más de 30 tarjetas (unos 9 000 px en un
  // teléfono): nada se recortaba, pero lo de ahora quedaba sepultado bajo lo que aparece después.
  // Las futuras se agrupan plegadas; siguen completas y a un clic, con el recuento visible.
  const ahora = all.filter(x => x.now), luego = all.filter(x => !x.now);
  // el pliegue se recuerda: la lista se repinta en cada cuadro y, sin esto, el grupo se cerraba
  // solo cada vez que el estudiante movía el cursor de tiempo
  if (S.alOpen == null) S.alOpen = luego.length <= 3;
  const graves = luego.filter(x => x.a.sev === 'grave').length;
  const resumenTxt = `${luego.length} ${luego.length === 1 ? 'alerta aparece' : 'alertas aparecen'} en otro momento del horizonte${graves ? ` · ${graves} grave(s)` : ''}`;
  const gr = luego.length ? `<details class="allater"${S.alOpen ? ' open' : ''}><summary>${esc(resumenTxt)}</summary>${luego.map(tarjeta).join('')}</details>` : '';
  const cont = $('#alerts');
  // Camino rápido: si la lista tiene las mismas alertas, en el mismo orden y con el grupo plegado
  // igual, se actualiza en el sitio solo lo que cambió. Reescribir el contenedor obligaba al
  // navegador a recomponer 33 tarjetas y 4800 px en cada cuadro del deslizador.
  const firma = [...ahora, ...luego].map(clave).join('¬') + '¬¬' + (luego.length ? 'g' + S.alOpen : '');
  if (all.length && cont.__firma === firma) {
    let cambios = 0;
    [...ahora, ...luego].forEach(o => {
      const el = cont.querySelector(`[data-k="${CSS.escape(clave(o))}"]`); if (!el) { cambios = -1; return; }
      const int = interior(o), cls = clase(o);
      if (el.__int !== int) { el.__int = int; el.innerHTML = int; cambios++; }
      if (el.className !== cls) el.className = cls;
    });
    if (cambios >= 0) {
      const sum = cont.querySelector('details.allater > summary');
      if (sum && sum.textContent !== resumenTxt) sum.textContent = resumenTxt;
      return;
    }
  }
  cont.__firma = firma;
  cont.innerHTML = all.length ? ahora.map(tarjeta).join('') + gr
    : '<div class="empty">Sin interacciones ni hallazgos en el horizonte simulado.</div>';
  cont.querySelectorAll('[data-k]').forEach(el => { el.__int = el.innerHTML; });
}

/* ---------- farmacocinética ---------- */
// Un gráfico por fármaco: si está en varias líneas del régimen, la línea líder lleva la curva total (suma) y los aportes
// de cada línea se dibujan dentro del mismo gráfico; las demás líneas no tienen gráfico propio.
function pkComps() { return S.sim ? S.sim.comps.map((c, i) => ({ c, i })).filter(o => o.c.kind !== 'l' && !o.c.def.hidden && o.c.lead !== false) : []; }
const multi = c => !!(c.grp && c.grp.length > 1);
// Metas PK/PD en el tiempo, sobre la curva del paciente (no de la población): AUC24 por día, valle o pico en cada
// intervalo, %fT>CIM por día. Se recalculan con la simulación y el cursor marca qué ventanas ya ocurrieron.
const _goals = new WeakMap();
function goalsOf(c) {
  const mic = c.D.pkpd && S.pkpd && S.pkpd.id === c.D.id ? S.pkpd.mic : null;   // cambiar la CIM rehace la tira
  const o = _goals.get(c); if (o && o.mic === mic) return o.g;
  let g = null; try { g = goalWindows(S.sim, c.di, mic); } catch (e) { g = null; }
  _goals.set(c, { mic, g }); return g;
}
const GCOL = { ok: 'var(--ok)', bajo: 'var(--warn)', alto: 'var(--crit)', na: 'var(--faint)' };
const fmtG = (v, def) => (def.u === '%' ? Math.round(v) + ' %' : fc(v));
function metaStrip(c, xs, W, ml, mr) {
  if (c.kind !== 'p') return '';
  const g = goalsOf(c); if (!g || !g.wins.length) return '';
  const { def, wins } = g, h = 22;
  const rects = wins.map((w, k) => { const x0 = xs(w.t0), x1 = xs(w.t1), wd = Math.max(1, x1 - x0 - 1.5);
    const txt = wd > 38 ? `<text x="${(x0 + wd / 2).toFixed(1)}" y="15" text-anchor="middle" font-size="10.5" fill="var(--ink)">${fmtG(w.v, def)}${w.s != null && wd > 84 ? ` · v ${fc(w.s)}` : ''}</text>` : '';
    const tip = `${def.per === 'día' ? 'Día ' + (k + 1) : (def.per === 'dosis' ? 'Dosis ' : 'Intervalo ') + (k + 1)} (${nf(w.t0, 1)}–${nf(w.t1, 1)} h): ${def.n} ${fmtG(w.v, def)} ${def.u === '%' ? '' : esc(def.u)}${w.s != null ? ` · valle ${fc(w.s)}` : ''} → ${w.est === 'ok' ? 'en meta' : w.est === 'bajo' ? 'bajo la meta' : 'sobre la meta'}${w.full ? '' : ' (ventana incompleta)'}`;
    return `<g class="gwin" data-t0="${w.t0}" data-t1="${w.t1}"><rect x="${x0.toFixed(1)}" y="2" width="${wd.toFixed(1)}" height="${h - 4}" rx="3" fill="${GCOL[w.est]}" opacity="${w.full ? 0.55 : 0.3}"/>${txt}<title>${tip}</title></g>`; }).join('');
  const meta = `${esc(def.n)} ${def.hi === Infinity ? '≥ ' + fmtG(def.lo, def) : fc(def.lo) + '–' + fc(def.hi)} ${def.u === '%' ? '' : esc(def.u)}${def.sec ? ` · ${esc(def.sec.n)}${def.sec.info ? ' (informativo)' : ''}` : ''} · por ${def.per}`;
  return `<div class="gstrip"><svg class="gsvg" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" role="img" aria-label="Metas PK/PD de ${esc(c.D.n)} en el tiempo">${rects}<line class="gcur" x1="0" x2="0" y1="0" y2="${h}" stroke="var(--ink)" stroke-width="1"/></svg>
    <div class="gtxt"><span class="k">Meta: ${meta}</span> <span data-gnow aria-live="off"></span></div></div>`;
}
// Lo que está pasando en el instante del cursor: la ventana en curso (valor acumulado) y la última completa.
function metaNow(row, x) {
  const g = row.__g; if (!g) return;
  const { def, wins } = g, t = S.t;
  row.querySelectorAll('.gwin').forEach(el => { const t0 = +el.dataset.t0, t1 = +el.dataset.t1; el.classList.toggle('fut', t0 >= t); el.classList.toggle('now', t0 < t && t < t1); });
  const ln = row.querySelector('.gcur'); if (ln) { ln.setAttribute('x1', x); ln.setAttribute('x2', x); }
  const el = row.querySelector('[data-gnow]'); if (!el) return;
  const k = wins.findIndex(w => w.t0 <= t && t < w.t1), prev = wins.filter(w => w.t1 <= t + 1e-6 && w.full).pop();
  const nom = (w, i) => (def.per === 'día' ? `día ${i + 1}` : `${def.per === 'dosis' ? 'dosis' : 'intervalo'} ${i + 1}`);
  const est = w => `<b class="g-${w.est}">${w.est === 'ok' ? 'en meta' : w.est === 'bajo' ? 'bajo la meta' : 'sobre la meta'}</b>`;
  const partes = [];
  if (k >= 0) {
    const w = wins[k], c = S.sim.comps[+row.dataset.ci], C = c.Ct || c.C, cf = c.D.cf != null ? c.D.cf : 1;
    if (def.n === 'AUC24' || def.n === 'C promedio') { let z = 0; for (let i = Math.round(w.t0 / DT); i < Math.round(t / DT); i++) z += C[i] * cf * DT;
      partes.push(`${nom(w, k)} en curso: AUC acumulado ${fc(z)} mg·h/L en ${nf(t - w.t0, 1)} de 24 h`); }
    else partes.push(`${nom(w, k)} en curso (${nf(w.t0, 1)}–${nf(w.t1, 1)} h)`);
  }
  if (prev) { const i = wins.indexOf(prev); partes.push(`último completo, ${nom(prev, i)}: ${def.n.split(' (')[0]} ${fmtG(prev.v, def)}${prev.s != null ? `, valle ${fc(prev.s)}` : ''} ${est(prev)}`); }
  else partes.push('aún no se completa ninguna ventana');
  el.innerHTML = '· ' + partes.join(' · ');
}
function renderPK() {
  const el = $('#pk');
  if (!S.sim) { el.innerHTML = '<div class="empty">Sin fármacos en el régimen.</div>'; return; }
  const W = Math.max(300, el.clientWidth || 800), H = 104, ml = 52, mr = 10, mt = 8, mb = 20;
  const xs = t => ml + t / S.H * (W - ml - mr);
  const ticks = []; const stp = S.H <= 24 ? 4 : S.H <= 72 ? 12 : 24; for (let t = 0; t <= S.H + 1e-6; t += stp) ticks.push(t);
  el.innerHTML = pkComps().map(({ c, i }) => {
    const D = c.D, def = c.def, cf = def.cf != null ? def.cf : D.cf;
    const iso0 = S.iso.comps[i]; const hs0 = S.hsim ? S.hsim.comps[i] : null;
    // curvas del fármaco completo (todas sus líneas); con una sola línea son las de siempre
    const CT = c.Ct || c.C, CET = c.CEt || c.CE, aucT = c.auct != null ? c.auct : c.auc;
    const iso = iso0 ? { C: iso0.Ct || iso0.C, auc: iso0.auct != null ? iso0.auct : iso0.auc } : null;
    const hs = hs0 ? { C: hs0.Ct || hs0.C, auc: hs0.auct != null ? hs0.auct : hs0.auc } : null;
    const TCT = c.TCt || c.TC;
    const tc = TCT && S.tis !== 'none' ? TCT[S.tis] : null;
    const lineas = multi(c) ? c.grp : [c];
    let mx = 0; for (let k = 0; k < CT.length; k++) mx = Math.max(mx, CT[k], iso.C[k], c.def.keo ? CET[k] : 0, hs ? hs.C[k] : 0, tc ? tc[k] : 0);
    const pq = popQ(i); if (pq) for (let k = 0; k < pq.hi.length; k++) mx = Math.max(mx, pq.hi[k]);
    const tb = c.kind === 'p' ? S.tdm.by[D.id] : null, obs = tb ? tb.obs.filter(o => o.c != null && o.t <= S.H) : [];
    const mapC = tb && tb.fit && tb.fit.curve && tb.fit.curve.length === CT.length && !(S.pt.eta && S.pt.eta[D.id]) ? tb.fit.curve : null;
    obs.forEach(o => (mx = Math.max(mx, o.c / cf))); if (mapC) for (let k = 0; k < mapC.length; k++) mx = Math.max(mx, mapC[k]);
    mx *= cf;
    // banda verde solo si el fármaco tiene una meta de concentración (valle, pico o nivel); sin meta, solo los niveles
    const gRow = c.kind === 'p' ? goalsOf(c) : null;
    const ref = gRow && gRow.def.hi !== Infinity && gRow.def.u === D.cu ? [gRow.def.lo, gRow.def.hi] : null; const tox = c.kind === 'p' ? D.tox : def.tox;
    let top = mx;
    if (ref && ref[1] < 3 * mx) top = Math.max(top, ref[1]);
    if (tox && tox < 2 * mx) top = Math.max(top, tox);
    top = top > 0 ? top * 1.12 : 1;
    const ys = v => mt + (H - mt - mb) * (1 - v / top);
    const step = Math.max(1, Math.ceil(CT.length / 600));
    const path = arr => { let d = ''; for (let k = 0; k < arr.length; k += step) d += (k ? 'L' : 'M') + xs(k * DT).toFixed(1) + ',' + ys(arr[k] * cf).toFixed(1); return d; };
    const ratio = iso.auc > 1e-12 ? aucT / iso.auc : 1;
    const showIso = Math.abs(ratio - 1) > 0.04;
    const hr = hs && hs.auc > 1e-12 ? aucT / hs.auc : 1; const showH = hs && Math.abs(hr - 1) > 0.04;
    const band = ref ? `<rect x="${ml}" width="${W - ml - mr}" y="${ys(Math.min(ref[1], top)).toFixed(1)}" height="${Math.max(0, ys(ref[0]) - ys(Math.min(ref[1], top))).toFixed(1)}" fill="var(--ok)" opacity=".13"/>` : '';
    const toxl = tox && tox < top ? `<line x1="${ml}" x2="${W - mr}" y1="${ys(tox).toFixed(1)}" y2="${ys(tox).toFixed(1)}" stroke="var(--crit)" stroke-dasharray="5 4" stroke-width="1.2"/><text x="${W - mr}" y="${(ys(tox) - 3).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--crit)">${esc(D.toxL || def.toxL || 'tóxico')}</text>` : '';
    const doses = lineas.map(m => (S.sim.times[m.di] || []).filter(t => t <= S.H).map(t => `<path d="M${xs(t).toFixed(1)},${H - mb + 1} l-3.5,6 h7 z" fill="${m.it.color}"/>`).join('')).join('');
    // aporte de cada línea: trazo fino en el color de la línea, bajo la curva total
    const aportes = multi(c) ? lineas.map(m => `<path d="${path(m.C)}" fill="none" stroke="${m.it.color}" stroke-width="1.3" stroke-dasharray="3 3" opacity=".9"><title>Línea ${m.di + 1}: ${esc(m.it.mode === 'unica' ? 'dosis única' : m.it.mode)} ${fc(m.it.dose)}</title></path>`).join('') : '';
    const sw = (col, dash, w) => `<svg width="16" height="6" aria-hidden="true" style="vertical-align:middle;margin-right:3px"><line x1="0" x2="16" y1="3" y2="3" stroke="${col}" stroke-width="${w}"${dash ? ' stroke-dasharray="3 2"' : ''}/></svg>`;
    const leyenda = multi(c) ? `<span class="k pklin">${lineas.map(m => `<span>${sw(m.it.color, true, 1.6)}línea ${m.di + 1}</span>`).join(' ')} <span>${sw(c.it.color, false, 2.6)}total</span></span>` : '';
    const grid = ticks.map(t => `<line x1="${xs(t).toFixed(1)}" x2="${xs(t).toFixed(1)}" y1="${mt}" y2="${H - mb}" stroke="var(--line)" stroke-width=".6"/><text x="${xs(t).toFixed(1)}" y="${H - 4}" font-size="10" fill="var(--faint)" text-anchor="middle">${t} h</text>`).join('');
    const name = (c.kind === 'p' ? D.n : `${def.n}`) + (multi(c) ? ` · suma de ${lineas.length} líneas` : '');
    const unit = def.cu || D.cu;
    const bandP = pq ? (() => { let a = '', b = ''; const st = pq.step; for (let k = 0; k < pq.hi.length; k++) a += (k ? 'L' : 'M') + xs(k * st * DT).toFixed(1) + ',' + ys(pq.hi[k] * cf).toFixed(1); for (let k = pq.lo.length - 1; k >= 0; k--) b += 'L' + xs(k * st * DT).toFixed(1) + ',' + ys(pq.lo[k] * cf).toFixed(1); return `<path d="${a}${b}Z" fill="${c.it.color}" opacity=".16" stroke="none"/>`; })() : '';
    const obsP = obs.map(o => `<circle cx="${xs(o.t).toFixed(1)}" cy="${ys(o.c).toFixed(1)}" r="4" fill="var(--surface)" stroke="var(--ink)" stroke-width="1.6"><title>${nf(o.t, 1)} h · ${fc(o.c)} ${esc(unit)}</title></circle>`).join('');
    const popTxt = pq && c.kind === 'p' ? popStatHtml(D, pq) : '';
    const hdB = S.sim.ecc && S.sim.ecc.mode === 'hd' ? (() => { const e = S.sim.ecc, per = e.ivl || 48, du = e.dur || 4; let o = ''; for (let t = e.t0 || 0; t < S.H; t += per) { const a = Math.max(0, t), b = Math.min(S.H, t + du); if (b > a) o += `<rect x="${xs(a).toFixed(1)}" width="${(xs(b) - xs(a)).toFixed(1)}" y="${mt}" height="${H - mt - mb}" fill="var(--accent)" opacity=".13"><title>Sesión de hemodiálisis ${nf(a, 1)}–${nf(b, 1)} h</title></rect>`; } return o; })() : '';
    const micT = c.kind === 'p' && D.pkpd && S.pkpd && S.pkpd.id === D.id ? S.pkpd.mic / fuOf(D) : null;
    const micL = micT != null && micT < top ? `<line x1="${ml}" x2="${W - mr}" y1="${ys(micT).toFixed(1)}" y2="${ys(micT).toFixed(1)}" stroke="var(--accent)" stroke-dasharray="4 3" stroke-width="1.2"/><text x="${ml + 4}" y="${(ys(micT) - 3).toFixed(1)}" font-size="10" fill="var(--accent)">CIM ${fc(S.pkpd.mic)}${fuOf(D) < 0.98 ? ` (÷ fu = ${fc(micT)} total)` : ''}</text>` : '';
    return `<div class="pkrow" style="--dc:${c.it.color}" data-ci="${i}">
      <div class="pkh"><b>${esc(name)}</b>${c.kind === 'm' ? `<span class="k">metabolito de ${esc(D.n)}</span>` : ''}${leyenda}<span class="k">${D.mac && c.kind === 'p' ? 'espirado' : 'plasma'} C(t) <span class="v" data-cnow>—</span> ${esc(unit)}</span>${D.mac && c.kind === 'p' ? `<span class="k" title="Concentración alveolar mínima de ESTE paciente. Baja un 6 % por década (Mapleson 1996): a los ${nf(S.pt.yrs != null ? S.pt.yrs : 35, 0)} años son ${nf(macOf(D, S.pt), 2)} % vol. La zona de trabajo son 0,7–1,3 MAC y la MAC-despierto, 0,34.">MAC <span class="v" data-macnow>—</span> <span style="opacity:.7">(1 MAC = ${nf(macOf(D, S.pt), 2)} % vol)</span></span>` : ''}${tc ? `<span class="k">${esc(ORG[S.tis] || S.tis)} <span class="v" data-tnow>—</span></span>` : ''}<span class="k">Cmax <span class="v">${fc(aucT > 0 ? (() => { let m = 0; for (let k = 0; k < CT.length; k++) m = Math.max(m, CT[k]); return m * cf; })() : 0)}</span></span>${gRow ? `<span class="k" title="${esc(gRow.def.src || '')}">meta ${esc(gRow.def.n)} ${gRow.def.hi === Infinity ? '≥ ' + fmtG(gRow.def.lo, gRow.def) : fc(gRow.def.lo) + '–' + fc(gRow.def.hi)} ${gRow.def.u === '%' ? '' : esc(gRow.def.u)}</span>` : c.kind === 'p' && D.tdm && D.tdm.orient ? `<span class="k" title="${esc(D.tdm.n)}">sin meta establecida</span>` : c.kind === 'p' && D.sinMeta ? `<span class="k" title="${esc(D.sinMeta)}">sin meta comparable (metabolito activo no simulado)</span>` : c.kind === 'p' && D.refX ? `<span class="k sp sp-pub" title="${esc(D.refX.s)}">se ajusta por ${esc(((P.find(x => x.id === D.refX.sig) || {}).n || D.refX.sig))} ${fc(D.refX.r[0])}–${fc(D.refX.r[1])}${D.refX.u ? ' ' + esc(D.refX.u) : ''}</span>` : c.kind === 'p' && D.refN ? `<span class="k sp sp-cal" title="${esc(D.refN)}">sin rango terapéutico en plasma</span>` : ''}${showIso ? `<span class="ix">AUC ×${nf(ratio, 2)} por interacción</span>` : ''}${showH ? `<span class="ix hx">AUC ×${nf(hr, 2)} vs sujeto sano</span>` : ''}${(() => { const e = c.kind === 'p' ? eccShare(c) : null; return e ? `<span class="eccbadge" title="Aclaramiento añadido por la terapia extracorpórea en este instante">${S.sim.ecc.mode === 'crrt' ? 'TRRC' : 'HD'} +${fc(e.cl)} L/h (${Math.round(e.pct)} % del total)</span>` : ''; })()}${S.sim.ecmo && c.kind === 'p' ? `<span class="eccbadge" title="Volumen que aporta el circuito de ECMO">ECMO: Vss ×${nf(c.pb.Vss / (c.pb.Vss - ECCK.circV * circKp(D)), 2)}</span>` : ''}${popTxt}</div>
      <svg class="pkchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Concentración de ${esc(name)} en el tiempo">
        ${hdB}${grid}${band}${bandP}${toxl}${micL}
        <text x="${ml - 6}" y="${(ys(top / 1.12) + 4).toFixed(1)}" font-size="10" fill="var(--faint)" text-anchor="end">${fc(top / 1.12)}</text><text x="${ml - 6}" y="${(ys(0) + 3).toFixed(1)}" font-size="10" fill="var(--faint)" text-anchor="end">0</text>
        ${showH ? `<path d="${path(hs.C)}" fill="none" stroke="var(--faint)" stroke-width="1.6" stroke-dasharray="1 3" stroke-linecap="round"/>` : ''}
        ${showIso ? `<path d="${path(iso.C)}" fill="none" stroke="${c.it.color}" stroke-width="1.4" stroke-dasharray="5 4" opacity=".7"/>` : ''}
        ${c.def.keo ? `<path d="${path(CET)}" fill="none" stroke="${c.it.color}" stroke-width="2" stroke-dasharray="1.5 3" opacity=".9"/>` : ''}
        ${tc ? `<path d="${path(tc)}" fill="none" stroke="${c.it.color}" stroke-width="1.4" stroke-dasharray="8 3 2 3" opacity=".85"/>` : ''}
        ${mapC ? `<path d="${path(mapC)}" fill="none" stroke="var(--eff)" stroke-width="1.8" stroke-dasharray="6 3"/>` : ''}
        ${aportes}
        <path d="${path(CT)}" fill="none" stroke="${c.it.color}" stroke-width="${multi(c) ? 2.6 : 2}"/>
        ${doses}${obsP}
        <line class="cur" x1="0" x2="0" y1="${mt}" y2="${H - mb}" stroke="var(--ink)" stroke-width="1"/>
        <circle class="curp" r="3.2" fill="${c.it.color}" stroke="var(--surface)" stroke-width="1.2"/>
        <text class="curv" fill="${c.it.color}" x="0" y="0"></text>
      </svg>${metaStrip(c, xs, W, ml, mr)}</div>`;
  }).join('');
  el.dataset.w = W;
  el.querySelectorAll('.pkrow').forEach(row => { const c = S.sim.comps[+row.dataset.ci]; row.__g = c && c.kind === 'p' ? goalsOf(c) : null; });
  updatePKCursor();
}
function updatePKCursor() {
  if (!S.sim) return;
  // El deslizador de tiempo es operable por teclado, pero anunciaba solo un número de horas: quien usa lector de
  // pantalla movía el tiempo sin enterarse de qué pasaba. Ahora el propio control dice la hora Y las concentraciones
  // de ese instante, que es la información por la que se mueve el tiempo.
  try {
    const sl = $('#tslider');
    if (sl) {
      const ix0 = idxNow();
      const partes = (S.sim.comps || []).filter(c => c.kind === 'p' && !c.def.hidden && c.lead !== false).slice(0, 4).map(c => {
        const cf = c.def.cf != null ? c.def.cf : c.D.cf;
        return `${c.D.n} ${fc((c.Ct || c.C)[ix0] * cf)} ${c.def.cu || c.D.cu}`;
      });
      sl.setAttribute('aria-valuetext', `${nf(S.t, 1)} horas${partes.length ? ' · ' + partes.join(' · ') : ''}`);
    }
  } catch (e) { }
  const el = $('#pk'); const W = +el.dataset.w || 800; const H = 104, ml = 52, mr = 10, mt = 8, mb = 20;
  const ix = idxNow(); const x = ml + S.t / S.H * (W - ml - mr);
  el.querySelectorAll('.pkrow').forEach(row => {
    const c = S.sim.comps[+row.dataset.ci]; if (!c) return;
    const cf = c.def.cf != null ? c.def.cf : c.D.cf; const val = (c.Ct || c.C)[ix] * cf;   // total del fármaco
    row.querySelector('[data-cnow]').textContent = fc(val);
    const mn = row.querySelector('[data-macnow]'); if (mn) mn.textContent = nf(val / macOf(c.D, S.pt), 2);
    const TCT = c.TCt || c.TC; const tn = row.querySelector('[data-tnow]'); if (tn && TCT) tn.textContent = fc(TCT[S.tis][ix] * cf);
    const ln = row.querySelector('.cur'); ln.setAttribute('x1', x); ln.setAttribute('x2', x);
    metaNow(row, x);
    const svg = row.querySelector('svg.pkchart'); const vb = svg.viewBox.baseVal;   // no el de la leyenda ni el de metas
    // reconstruir escala vertical a partir del eje superior impreso
    const topTxt = row.querySelectorAll('text[text-anchor=end]');
    const pathEl = svg.querySelectorAll('path[fill=none]'); const main = pathEl[pathEl.length - 1];
    try {
      const len = main.getTotalLength(); let lo = 0, hi = len;
      for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; const p = main.getPointAtLength(m); if (p.x < x) lo = m; else hi = m; }
      const p = main.getPointAtLength(lo);
      const cp = row.querySelector('.curp'); cp.setAttribute('cx', p.x); cp.setAttribute('cy', p.y);
      // valor simulado junto al cursor, que se actualiza mientras avanza el tiempo
      const tx = row.querySelector('.curv');
      if (tx) {
        const der = x > W - 110;
        tx.setAttribute('x', (p.x + (der ? -7 : 7)).toFixed(1));
        tx.setAttribute('y', (clamp(p.y - 7, mt + 10, H - mb - 2)).toFixed(1));
        tx.setAttribute('text-anchor', der ? 'end' : 'start');
        tx.textContent = `${fc(val)} · ${nf(S.t, 1)} h`;
      }
    } catch (e) { }
  });
}

/* ---------- variabilidad poblacional (pacientes virtuales) ---------- */
let popTok = 0;
const micBy = () => (S.pkpd && S.pkpd.id ? { [S.pkpd.id]: S.pkpd.mic } : {});
function popKey() { return JSON.stringify([S.reg.map(r => [r.id, r.dose, r.mode, r.tau, r.start, r.rt, r.dur, r.bolus]), S.pt, S.H, S.popN, KPMETHOD, TISCOMP, micBy()]); }
function popQ(ci) { return S.popOn && S.pop && S.pop.key === popKey() && S.pop.q[ci] ? S.pop.q[ci] : null; }
const pctOf = (arr, f) => arr.length ? Math.round(100 * arr.filter(f).length / arr.length) : 0;
function popStatHtml(D, q) {
  // Solo los fármacos con meta (monitorización, rango establecido o índice PK/PD): el porcentaje de pacientes virtuales
  // que la cumple en la última ventana completa, la misma que usa la tira de metas. Sin meta, solo el umbral tóxico.
  const out = [], gs = goalSpec(D);
  if (gs && q.goal && q.goal.length) {
    const g = q.goal, ok = pctOf(g, x => x.est === 'ok'), lo = pctOf(g, x => x.est === 'bajo'), hi = pctOf(g, x => x.est === 'alto');
    out.push(`<b>${ok} %</b> en meta${lo ? ` · ${lo} % bajo` : ''}${hi ? ` · ${hi} % sobre` : ''}`);
  }
  if (D.tox) { const p = pctOf(q.cmax, x => x > D.tox); if (p) out.push(`Cmax sobre umbral tóxico: ${p} %`); }
  return out.length ? `<span class="iv" title="Proporción de los ${q.n} pacientes virtuales en la última ventana completa del horizonte">${q.n} pacientes virtuales, última ventana: ${out.join(' · ')}</span>` : '';
}
function runPop() {
  const st = $('#popst'), note = $('#iivnote');
  if (!S.popOn || !S.reg.length) { popTok++; st.textContent = ''; note.hidden = true; return; }
  const ids = uniq(S.reg.map(r => r.id));
  note.hidden = false;
  note.innerHTML = 'Banda: percentiles 5–95 de pacientes virtuales con los mismos antecedentes, peso, función renal y genotipo; la variabilidad que queda es aleatoria (log-normal). ' + ids.map(id => { const iv = iivOf(DB[id]); const post = S.pt.etaPost && S.pt.etaPost[id]; const pp = tdmPar(DB[id]); return `<b>${esc(DB[id].n)}</b> CV ${esc(tdmNom(DB[id], 'cl')[2])} ${Math.round(iv.cl * 100)} % · ${esc(tdmNom(DB[id], pp.p2)[2])} ${Math.round((iv[pp.p2] != null ? iv[pp.p2] : iv.v) * 100)} %${iv.ka ? ` · ka ${Math.round(iv.ka * 100)} %` : ''} <i>(${esc(post ? 'a posteriori, tras los niveles' : iv.src)})</i>`; }).join('; ') + '.';
  const key = popKey(); if (S.pop && S.pop.key === key) { st.textContent = `${S.popN} pacientes virtuales`; return; }
  const mb = micBy(), tok = ++popTok, r = rng(20261030), reg = S.reg.map(x => Object.assign({}, x)), pt = JSON.parse(JSON.stringify(S.pt)), H = S.H, N = S.popN;
  const step = Math.max(1, Math.ceil((Math.round(H / DT) + 1) / 400)), runs = [];
  const batch = () => {
    if (tok !== popTok) return;
    const t0 = performance.now();
    while (runs.length < N && performance.now() - t0 < 45) runs.push(popOne(reg, pt, H, sampleEta(reg, pt, r), step, mb));
    st.textContent = `simulando ${runs.length}/${N}…`;
    if (runs.length < N) setTimeout(batch, 0);
    else { S.pop = { key, q: popSummarize(runs, reg, step) }; st.textContent = `${N} pacientes virtuales`; if (!S.scrub) renderPK(); else setTimeout(() => { if (!S.scrub) renderPK(); }, 400); }
  };
  setTimeout(batch, 30);
}

/* ---------- monitorización de niveles (TDM bayesiano) ---------- */
function tdmItems() { return S.reg.map((r, di) => ({ r, di, D: DB[r.id] })).filter((o, k, a) => a.findIndex(x => x.r.id === o.r.id) === k); }
function tdmCur() {
  const items = tdmItems(); if (!items.length) return null;
  let o = items.find(x => x.r.id === S.tdm.id) || items.find(x => x.D.tdm) || items[0];
  S.tdm.id = o.r.id; if (!S.tdm.by[o.r.id]) S.tdm.by[o.r.id] = { obs: [], fit: null, hid: null, rec: null };
  return Object.assign(o, { st: S.tdm.by[o.r.id], items });
}
function tdmDoseTimes(o) { const tt = (S.sim && S.sim.times[o.di]) || []; return tt; }
function renderTDM() {
  const el = $('#tdm'); if (!el) return;
  const o = tdmCur();
  if (!o) { el.innerHTML = '<div class="empty">Agrega al régimen un fármaco que se monitoriza con niveles (vancomicina, gentamicina, amikacina, digoxina o fenitoína). El método sirve para cualquier fármaco, pero solo esos tienen meta y variabilidad publicadas.</div>'; return; }
  const { D, r, st } = o, T = D.tdm, unit = D.cu, tt = tdmDoseTimes(o);
  const du = IVR[rtOf(r)] ? durOf(r) : 0;
  const doseOpts = tt.slice(0, 40).map((t, k) => `<option value="${k}">${k + 1}.ª (${nf(t, 1)} h)</option>`).join('');
  const lv = st.obs.map((x, k) => `<tr><td><input type="number" step="0.1" min="0" data-tdm-t="${k}" value="${x.t}" aria-label="Hora del nivel ${k + 1}"> h</td><td><input type="number" step="any" min="0" data-tdm-c="${k}" value="${x.c != null ? +x.c.toFixed(3) : ''}" placeholder="—" aria-label="Concentración del nivel ${k + 1}"> ${esc(unit)}</td><td>${st.hid && !st.hid.shown ? '<span class="pu">oculto</span>' : ''}</td><td><button class="x" type="button" data-tdm-rm="${k}" aria-label="Quitar nivel ${k + 1}">×</button></td></tr>`).join('');
  const f = st.fit;
  el.innerHTML = `<div class="tdmgrid"><div>
    <h3>Fármaco y niveles</h3>
    <div class="tdmrow"><select id="tdm-drug" aria-label="Fármaco a monitorizar">${o.items.map(x => `<option value="${x.r.id}" ${x.r.id === D.id ? 'selected' : ''}>${esc(x.D.n)}${x.D.tdm ? '' : ' (sin meta definida)'}</option>`).join('')}</select></div>
    <p class="tdmnote">${T ? `Meta: <b>${METN[T.m]} ${fc(T.tgt[0])}–${fc(T.tgt[1])} ${esc(T.m === 'auc24' ? 'mg·h/L' : unit)}</b>${T.sec ? ` · ${esc(T.sec.n)}` : ''}. ${esc(T.n || '')}.` : 'Sin meta definida: se estiman los parámetros, pero no se sugiere dosis.'} Horas desde t = 0 de la simulación${tt.length ? `; dosis en ${tt.slice(0, 8).map(t => nf(t, 1)).join(', ')}${tt.length > 8 ? '…' : ''} h` : ''}.</p>
    <table class="tdmlv"><thead><tr><th>Hora</th><th>Nivel</th><th></th><th></th></tr></thead><tbody>${lv || '<tr><td colspan="4" class="pu">Sin niveles. Agrega uno o genera un paciente oculto.</td></tr>'}</tbody></table>
    <div class="tdmrow">${tt.length ? `<select id="tdm-dn" aria-label="Dosis de referencia">${doseOpts}</select><button class="btn sm" type="button" id="tdm-addv">+ valle</button><button class="btn sm" type="button" id="tdm-addp">+ ${D.tdm && D.tdm.m === 'trough' && !du ? 'post-distribución' : 'pico'}</button>` : ''}<button class="btn sm" type="button" id="tdm-add">+ nivel</button></div>
    <div class="tdmrow"><button class="btn pri" type="button" id="tdm-fit" ${st.obs.some(x => x.c != null) ? '' : 'disabled'}>Estimar parámetros</button><button class="btn sm" type="button" id="tdm-hid" title="Crea un paciente con parámetros verdaderos desconocidos y entrega sus niveles en las horas indicadas">${st.hid && st.obs.some(x => x.c == null) ? 'Medir en el paciente oculto' : 'Paciente oculto'}</button>${st.hid ? `<button class="btn sm" type="button" id="tdm-rev">${st.hid.shown ? 'Ocultar' : 'Revelar'} verdad</button>` : ''}<button class="btn sm" type="button" id="tdm-clr">Limpiar</button></div>
    ${st.prev ? `<p class="tdmnote"><b>Régimen ajustado.</b> Los ${st.prev.obs.length} niveles anteriores se obtuvieron con ${esc(st.prev.reg)} y ya están incorporados al paciente (parámetros individuales en el resumen). Agrega un nivel nuevo para verificar el ajuste.</p>` : ''}
    <p class="tdmnote">Los niveles deben estar en el horizonte de la simulación y después de iniciado el régimen. Con un solo nivel la estimación se apoya más en la población; con dos niveles bien separados (pico y valle) se individualiza ${esc(tdmNom(D, 'cl')[2])} y ${esc(tdmNom(D, tdmPar(D).p2)[2])}.${D.km && tdmPar(D).p2 === 'km' ? ' En un fármaco saturable lo informativo son Vmax y Km: el volumen apenas mueve la predicción del valle y su variabilidad es pequeña.' : ''}</p>
  </div><div class="tdmres" id="tdm-res">${f ? tdmResHtml(o) : '<div class="empty">Ingresa niveles y pulsa «Estimar parámetros». El estimador combina lo que se sabe de la población (prior) con los niveles del paciente.</div>'}</div></div>`;
}
function tdmResHtml(o) {
  const { D, st } = o, f = st.fit, T = D.tdm, unit = D.cu, h = st.hid && st.hid.shown ? st.hid.truth : null;
  const cvPri = [cvOf(f.prSd[0]), cvOf(f.prSd[1])], cvPost = [cvOf(f.sdCl), cvOf(f.sdV)];
  // qué dos parámetros estimó el ajuste: clearance y volumen, o Vmax y Km en un fármaco saturable
  const sat = f.p2 === 'km', nm = f.nom;
  const row = (n, u, a, b, t, dp) => `<tr><td>${n}</td><td>${nf(a, dp)}</td><td class="ind">${nf(b, dp)}</td>${h ? `<td class="truth">${nf(t, dp)}</td>` : ''}<td>${u}</td></tr>`;
  const bar = (pri, post) => `<div class="tdmbar" title="incertidumbre a priori vs a posteriori"><i style="left:${50 - Math.min(48, pri * 100)}%;width:${Math.min(96, 2 * pri * 100)}%;background:color-mix(in oklab,var(--ink) 18%,transparent)"></i><i style="left:${50 - Math.min(48, post * 100)}%;width:${Math.min(96, 2 * post * 100)}%;background:var(--eff)"></i></div>`;
  const lvl = f.obs.map((x, k) => `<tr><td>${nf(x.t, 1)} h</td><td>${fc(x.c)}</td><td>${fc(f.predPop[k])}</td><td class="ind">${fc(f.predInd[k])}</td></tr>`).join('');
  const rc = st.rec;
  let recH = '';
  if (T && rc) {
    const b = rc.best, c = rc.cur, u = T.m === 'auc24' ? 'mg·h/L' : unit, du = D.u;
    const ev = (v, s) => `${METN[T.m]} ${fc(v)} ${u} <span class="${v >= T.tgt[0] && v <= T.tgt[1] ? 'ok' : 'no'}">${v >= T.tgt[0] && v <= T.tgt[1] ? 'en meta' : v < T.tgt[0] ? 'bajo la meta' : 'sobre la meta'}</span>${T.sec && s != null ? ` · ${METN[T.sec.m]} ${fc(s)} <span class="${s <= T.sec.max ? 'ok' : 'no'}">${s <= T.sec.max ? '✓' : '✗'}</span>` : ''}`;
    recH = `<div class="tdmrec">${c ? `<div>Régimen actual (${fc(c.dose)} ${du} c/${c.tau} h), en estado estacionario: ${ev(c.v, c.s)}</div>` : ''}
      <div style="margin-top:4px"><b>Sugerido: ${fc(b.dose)} ${du} c/${b.tau} h</b> → ${ev(b.v, b.s)}</div>
      ${rc.none ? `<div class="tdmnote" style="color:var(--warn)">Ningún intervalo de la tabla (${T.taus.join(', ')} h) cumple las dos metas con este clearance: la sugerida es la más cercana. Considerar redosificar guiado por niveles (nueva dosis cuando ${T.sec ? esc(T.sec.n.replace(/^valle /, 'el nivel sea ')) : 'el nivel baje al rango'}) y reevaluar la función renal.</div>` : ''}
      ${rc.opts.length > 1 ? `<div class="tdmnote">Otras opciones: ${rc.opts.filter(x => x !== b).map(x => `${fc(x.dose)} ${du} c/${x.tau} h (${METN[T.m]} ${fc(x.v)}${T.sec ? `, ${METN[T.sec.m]} ${fc(x.s)}` : ''})`).join(' · ')}</div>` : ''}
      <div class="tdmrow" style="margin:8px 0 0"><button class="btn sm" type="button" id="tdm-apply-eta">Usar parámetros individuales en la simulación</button><button class="btn sm pri" type="button" id="tdm-apply-reg">Aplicar régimen sugerido</button></div></div>`;
  } else recH = `<div class="tdmrow"><button class="btn sm" type="button" id="tdm-apply-eta">Usar parámetros individuales en la simulación</button></div>`;
  const shrinkCl = 1 - cvPost[0] / cvPri[0];
  // si los niveles no son creíbles, se dice ANTES de los parámetros y de la dosis sugerida: es lo
  // primero que hay que leer, porque cambia si el resto vale algo
  const av = (f.avisos || []).map(a => `<div class="tdmaviso sev-${a.sev}" role="alert"><b>${a.sev === 'grave' ? 'Niveles incompatibles con el modelo' : 'Revisar los niveles'}.</b> ${esc(a.t)}</div>`).join('');
  return `${av}<h3>Parámetros del paciente</h3>
    <table><thead><tr><th></th><th>Población</th><th>Individual (MAP)</th>${h ? '<th>Verdadero</th>' : ''}<th></th></tr></thead><tbody>
    ${sat
      // en un saturable se informan los dos parámetros estimados (Vmax y Km) y, debajo, lo que de ellos se
      // deriva a la concentración medida; el t½ no es una constante y por eso no se muestra como tal
      ? row('Vmax', 'mg/h', f.pkPop.vmax, f.pkInd.vmax, h && h.vmax, 1) + row('Km', 'mg/L', f.pkPop.km, f.pkInd.km, h && h.km, 2)
        + row('Clearance a la concentración medida', 'L/h', f.pkPop.cl, f.pkInd.cl, h && h.cl, 2)
        + row('Volumen (Vss, poblacional: no se estima)', 'L', f.pkPop.v, f.pkInd.v, h && h.v, 1)
      : row('Clearance', 'L/h', f.pkPop.cl, f.pkInd.cl, h && h.cl, 2) + row('Volumen (Vss)', 'L', f.pkPop.v, f.pkInd.v, h && h.v, 1) + row('t½', 'h', f.pkPop.th, f.pkInd.th, h && h.th, 1)}</tbody></table>
    <div style="font-size:12px">Incertidumbre del ${esc(nm[0][2])}: ±${Math.round(cvPri[0] * 100)} % ${f.seq ? 'antes (estimación previa)' : 'a priori'} → <b>±${Math.round(cvPost[0] * 100)} %</b> con ${f.obs.length} nivel${f.obs.length > 1 ? 'es' : ''}${bar(cvPri[0], cvPost[0])}${esc(nm[1][0].replace(/ \(.*$/, ''))}: ±${Math.round(cvPri[1] * 100)} % → <b>±${Math.round(cvPost[1] * 100)} %</b>${bar(cvPri[1], cvPost[1])}</div>
    <p class="tdmnote">${(f.avisos || []).some(a => a.sev === 'grave')
      // con niveles incompatibles, una incertidumbre estrecha no es confianza: es el ajuste forzando
      // parámetros imposibles. Decir que «los niveles determinan bien el clearance» sería engañoso.
      ? 'La incertidumbre estrecha no significa que la estimación sea confiable: el ajuste está forzando parámetros extremos para explicar niveles que el modelo no puede reproducir.'
      : shrinkCl < 0.25 ? `Los niveles aportan poca información sobre el ${esc(nm[0][2])} (horario poco informativo o un solo nivel cercano a la dosis): la estimación sigue cerca de la población.` : shrinkCl > 0.6 ? `Los niveles determinan bien el ${esc(nm[0][2])}: la estimación ya depende poco de la población.` : 'Los niveles reducen la incertidumbre, pero la población todavía pesa en la estimación.'}</p>
    <table><thead><tr><th>Nivel</th><th>Medido</th><th>Pred. población</th><th>Pred. individual</th></tr></thead><tbody>${lvl}</tbody></table>
    ${recH}
    <p class="tdmnote">Estimación bayesiana por máximo a posteriori (Sheiner y Beal): η de ${esc(nm[0][2])} y ${esc(nm[1][2])} con prior log-normal (${esc(iivOf(D).src)}) y error analítico ${T && T.err ? `${fc(T.err[0])} ${esc(unit)} + ${Math.round(T.err[1] * 100)} %` : 'proporcional 15 %'}. ${sat ? ' En un fármaco con cinética de Michaelis–Menten se estiman Vmax y Km, como en los métodos clásicos de la fenitoína (Ludden 1977; Vozeh y Sheiner 1981): el volumen queda en su valor poblacional porque los niveles de valle casi no lo informan.' : ''} La dosis sugerida considera solo este fármaco en estado estacionario. Uso docente: no reemplaza un software validado ni el juicio clínico.</p>`;
}
function tdmRead() {
  const o = tdmCur(); if (!o) return null;
  document.querySelectorAll('[data-tdm-t]').forEach(inp => { const k = +inp.dataset.tdmT; if (o.st.obs[k]) o.st.obs[k].t = Math.max(0, +inp.value || 0); });
  document.querySelectorAll('[data-tdm-c]').forEach(inp => { const k = +inp.dataset.tdmC; if (o.st.obs[k]) o.st.obs[k].c = inp.value === '' ? null : Math.max(0, +inp.value); });
  return o;
}
function tdmRunFit(o) {
  const obs = o.st.obs.filter(x => x.c != null && x.c > 0).map(x => ({ t: x.t, c: x.c })).sort((a, b) => a.t - b.t);
  if (!obs.length) return;
  const f = tdmFit(S.reg, S.pt, o.di, obs);
  const eta = Object.assign({}, S.pt.eta || {}); eta[o.D.id] = etaFromEta(o.D, f.eta);
  const ptI = Object.assign({}, S.pt, { eta });
  const sim = simulate(S.reg, ptI, S.H, true); const c = sim.comps.find(x => x.di === o.di && x.kind === 'p'); f.curve = c.Ct || c.C;   // el nivel medido es el total
  o.st.fit = f; o.st.ptI = ptI;
  o.st.rec = o.D.tdm ? tdmRecommend(S.reg, ptI, o.di) : null;
}
function tdmClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const o = tdmRead(); if (!o) return;
  const st = o.st, du = IVR[rtOf(o.r)] ? durOf(o.r) : 0, tt = tdmDoseTimes(o);
  const ref = () => { const k = $('#tdm-dn') ? +$('#tdm-dn').value : 0; return tt[k] != null ? tt[k] : 0; };
  const inval = () => { st.fit = null; st.rec = null; };
  if (b.dataset.tdmRm != null) { st.obs.splice(+b.dataset.tdmRm, 1); inval(); }
  else if (b.id === 'tdm-add') { st.obs.push({ t: +(Math.min(S.H, S.t)).toFixed(1), c: null }); }
  else if (b.id === 'tdm-addv') { const k = $('#tdm-dn') ? +$('#tdm-dn').value : 0; const t = tt[k + 1] != null ? tt[k + 1] - 0.25 : ref() + (o.r.tau || 24) - 0.25; st.obs.push({ t: +Math.max(0, t).toFixed(2), c: null }); }
  else if (b.id === 'tdm-addp') { const post = o.D.tdm && o.D.tdm.m === 'trough' && !du ? 8 : du + 0.5; st.obs.push({ t: +(ref() + post).toFixed(2), c: null }); }
  else if (b.id === 'tdm-clr') { S.tdm.by[o.D.id] = { obs: [], fit: null, hid: null, rec: null }; }
  else if (b.id === 'tdm-hid' && st.hid && st.obs.some(x => x.c == null)) {   // medir en el mismo paciente oculto (p. ej., tras ajustar la dosis)
    const pend = st.obs.filter(x => x.c == null), h2 = tdmHidden(S.reg, S.pt, o.di, pend.map(x => x.t), (Date.now() % 100000) + 3, st.hid.e);
    pend.forEach((x, k) => (x.c = +h2.obs[k].c.toPrecision(3))); st.hid.truth = h2.truth; inval();
  }
  else if (b.id === 'tdm-hid') {
    let times = st.obs.map(x => x.t);
    if (!times.length) { const k = Math.min(tt.length - 2, 2); times = tt.length > 1 ? [tt[Math.max(0, k)] + du + 1, tt[Math.max(0, k) + 1] - 0.25] : [du + 1, Math.min(S.H, 12)]; }
    st.hid = tdmHidden(S.reg, S.pt, o.di, times, (Date.now() % 100000) + 7); st.hid.shown = false;
    st.obs = st.hid.obs.map(x => ({ t: +x.t.toFixed(2), c: +x.c.toPrecision(3) })); inval();
  }
  else if (b.id === 'tdm-rev') { if (st.hid) st.hid.shown = !st.hid.shown; }
  else if (b.id === 'tdm-fit') { b.disabled = true; b.textContent = 'Estimando…'; setTimeout(() => { tdmRunFit(o); renderTDM(); renderPK(); }, 20); return; }
  else if (b.id === 'tdm-apply-eta' || b.id === 'tdm-apply-reg') {
    const f = st.fit; S.pt.eta = Object.assign({}, S.pt.eta || {}, { [o.D.id]: { cl: Math.exp(f.eta[0]), v: Math.exp(f.eta[1]), ka: 1, f: 1 } });
    S.pt.etaPost = Object.assign({}, S.pt.etaPost || {}, { [o.D.id]: { m: f.eta.slice(), L: f.L.slice() } });
    if (b.id === 'tdm-apply-reg' && st.rec) { const it = S.reg[o.di], bst = st.rec.best; it.dose = bst.dose; it.tau = bst.tau; if (it.mode === 'unica') it.mode = 'repetida'; st.prev = { obs: st.obs.filter(x => x.c != null), reg: `${fc(st.rec.cur ? st.rec.cur.dose : it.dose)} ${DB[it.id].u} c/${st.rec.cur ? st.rec.cur.tau : it.tau} h` }; st.obs = []; st.hid = st.hid ? Object.assign(st.hid, { shown: st.hid.shown }) : null; }
    recompute(); if (o.D.tdm) { st.rec = tdmRecommend(S.reg, S.pt, o.di); renderTDM(); } return;
  }
  renderTDM(); renderPK();
}

/* ---------- vía aérea, ventilación y oxígeno inspirado ----------
   Sin esto el modelo solo sabía respirar por impulso propio, de modo que toda dosis anestésica terminaba en
   apnea e hipoxia y no se podía representar un pabellón. Son dos ajustes distintos y conviene que el alumno
   los vea separados: el oxígeno inspirado corrige la OXIGENACIÓN y existe también en el paciente que respira
   solo (una mascarilla), mientras que el respirador corrige la VENTILACIÓN. Confundirlos es justamente el
   error que la alerta de hipoventilación con saturación normal busca enseñar. */
const DEFVENT = () => ({ rr: 14, vt: 500 });
function renderVent() {
  const vm = S.pt.vm, mec = !!vm;
  $('#pt-vent').value = mec ? 'vm' : 'esp';
  $('#pt-fio2').value = Math.round(100 * ((mec ? vm.fio2 : S.pt.fio2) || 0.21));
  $('#pt-vmrr').value = (vm && vm.rr) || 14; $('#pt-vmvt').value = (vm && vm.vt) || 500;
  $('#vmrrw').hidden = !mec; $('#vmvtw').hidden = !mec;
  const n = $('#ventnote'), fi = Math.round(100 * ((mec ? vm.fio2 : S.pt.fio2) || 0.21)), parts = [];
  if (mec) parts.push(`<b>Ventilación mecánica</b>: el volumen minuto lo fija el respirador (${nf(vm.rr, 0)}/min × ${nf(vm.vt, 0)} mL = ${nf(vm.rr * vm.vt / 1000, 1)} L/min), no el impulso del paciente, de modo que la PaCO₂ depende de la programación. El efecto del fármaco sobre el impulso se sigue calculando: es lo que dice cuánto falta para poder extubar.`);
  else parts.push('<b>Respiración espontánea</b>: la frecuencia y el volumen los pone el paciente, y el CO₂ los corrige por quimiorreflejo. Una dosis anestésica puede dejarlo en apnea.');
  if (fi > 21) parts.push(`<b>Oxígeno a FiO₂ ${fi} %</b>: sube la presión alveolar de oxígeno y por tanto la saturación, pero no cambia la PaCO₂. Un paciente oxigenado puede hipoventilar con la saturación normal, que es por qué el oxímetro no sirve para vigilar la ventilación.`);
  n.innerHTML = parts.join(' '); n.hidden = !parts.length;
}
function ventChanged() {
  const fio2 = clamp((+$('#pt-fio2').value || 21) / 100, 0.21, 1);
  if ($('#pt-vent').value === 'vm') {
    const v = S.pt.vm || DEFVENT();
    v.rr = clamp(+$('#pt-vmrr').value || 14, 4, 35);
    v.vt = clamp(+$('#pt-vmvt').value || 500, 150, 900);
    v.fio2 = fio2; S.pt.vm = v; S.pt.fio2 = fio2;
  } else { S.pt.vm = null; S.pt.fio2 = fio2; }
  renderVent(); recompute();
}

/* ---------- terapias extracorpóreas ---------- */
function renderEcc() {
  const e = S.pt.ecc || (S.pt.ecc = DEFECC());
  $('#pt-ecc').value = e.mode; $('#pt-ecmo').checked = !!e.ecmo;
  $('#pt-eccdose').value = e.dose; $('#eccdw').hidden = e.mode !== 'crrt';
  $('#pt-eccivl').value = e.dur === 6 ? '48.6' : String(e.ivl); $('#eccsw').hidden = e.mode !== 'hd';
  const n = $('#eccnote'); const parts = [];
  if (e.mode === 'crrt') parts.push(`<b>TRRC</b>: efluente ${nf(e.dose * S.pt.w / 1000, 2)} L/h. El aclaramiento extracorpóreo es el efluente por el coeficiente de cribado (≈ fracción libre, corregido por el tamaño de la molécula); es continuo, de modo que se suma al aclaramiento residual del paciente.`);
  if (e.mode === 'hd') parts.push(`<b>Hemodiálisis</b>: sesión de ${nf(e.dur, 0)} h cada ${nf(e.ivl, 0)} h (primera a las ${nf(e.t0, 0)} h). Solo depura durante la sesión: entre sesiones el fármaco se acumula y después cae de golpe, con rebote por redistribución.`);
  if (e.ecmo) parts.push(`<b>ECMO</b>: el circuito se modela como un compartimento más (volumen de cebado ${nf(ECCK.circV, 2)} L, flujo ${nf(ECCK.circQ / 60, 1)} L/min) que secuestra fármaco según su lipofilia y su unión a proteínas, y después lo devuelve. No es depuración.`);
  n.innerHTML = parts.join(' '); n.hidden = !parts.length;
}
function eccChanged() {
  const e = S.pt.ecc;
  e.mode = $('#pt-ecc').value; e.ecmo = $('#pt-ecmo').checked;
  e.dose = clamp(+$('#pt-eccdose').value || 25, 10, 60);
  const iv = $('#pt-eccivl').value; e.ivl = iv === '48.6' ? 48 : +iv; e.dur = iv === '48.6' ? 6 : 4;
  renderEcc(); recompute();
}
// aporte extracorpóreo al aclaramiento de un compartimento, para mostrarlo junto a las vías
function eccShare(c) {
  if (!S.sim || !S.sim.ecc) return null;
  const ce = eccCL(c, S.sim.ecc, S.t);
  // proporción frente al aclaramiento propio del paciente en ese instante (sin contar dos veces el extracorpóreo)
  return ce > 0 ? { cl: ce, pct: 100 * ce / Math.max(1e-9, ce + (c._CLnoEcc || 0)) } : null;
}

/* ---------- modo evaluación ---------- */
// Un caso queda definido por su plantilla y su semilla. Hacerla visible y reutilizable permite dar el MISMO caso a
// todo el curso —y poder comparar entre estudiantes— y reabrir después el caso exacto de un intento ya registrado,
// porque la semilla viaja en la planilla. Sin eso cada carga daba un caso distinto e irrepetible.
function evalNew(id, semilla) {
  const cas = id ? EVC.find(c => c.id === id) || EVC[0] : EVC[Math.floor(Math.random() * EVC.length)];
  const seed = semilla != null && isFinite(semilla) ? Math.abs(Math.floor(semilla)) % 1e6 : Math.floor(Math.random() * 1e6);
  const r = rng(seed);
  const px = cas.g(r);
  S.ev = { cas, seed, px, res: null };
  S.reg = []; S.uid = 1;
  S.pt = Object.assign(DEFPT(), JSON.parse(JSON.stringify(px)));
  S.H = cas.H; S.t = Math.round(cas.H * 0.6); S.sel = null;
  S.tdm = { id: null, by: {} }; S.pop = null; S.pkpd = null;
  // solo si el fármaco de la meta existe y tiene bloque PK/PD: una meta mal escrita en una
  // plantilla rompía la carga del escenario entero en vez de quedarse sin panel PK/PD
  if (cas.goal && cas.goal.m === 'ft' && DB[cas.goal.id] && DB[cas.goal.id].pkpd) S.pkpd = { id: cas.goal.id, mic: cas.goal.mic, tgt: DB[cas.goal.id].pkpd.tgt, pta: null };
  obesSync('cond'); syncPatient(); renderLib(); recompute();
}
// Código corto que identifica un caso por completo: plantilla y semilla. Es lo que el docente reparte al curso.
function evalCasoCodigo() { return S.ev ? S.ev.cas.id + '-' + S.ev.seed : ''; }
function evalAbrirCodigo(txt) {
  const m = String(txt || '').trim().match(/^([a-z0-9]+)[-\s:]+(\d{1,6})$/i);
  if (!m) return false;
  const cas = EVC.find(c => c.id.toLowerCase() === m[1].toLowerCase());
  if (!cas) return false;
  evalNew(cas.id, +m[2]); return true;
}
const EVKEY = 'simfarma.eval.log';
function evalCursoLoadInit() { evalCursoLoad(); }
function evalLogLoad() { try { const r = stGet(EVKEY); S.evLog = r ? JSON.parse(r) : []; } catch (e) { S.evLog = []; } if (!Array.isArray(S.evLog)) S.evLog = []; }
function evalLogSave() { stSet(EVKEY, JSON.stringify(S.evLog.slice(-400))); }
function regSummary(reg) {
  return reg.map(x => { const D = DB[x.id], u = unitOf(x), rt = ROUTES[rtOf(x)];
    const pauta = x.mode === 'continua' ? 'infusión continua' : x.mode === 'unica' ? 'dosis única' : x.mode === 'cronica' ? `c/${nf(x.tau, 0)} h (crónico)` : `c/${nf(x.tau, 0)} h`;
    const dur = IVR[rtOf(x)] && rtOf(x) !== 'inf' ? ` en ${nf(durOf(x) * 60, 0)} min` : '';
    return `${D.n} ${fc(x.dose)} ${u} ${rt} ${pauta}${dur}`; }).join(' + ') || '(sin fármacos)';
}
function evalRun() {
  if (!S.ev) return;
  const res = evalScore(S.ev.cas, S.reg, S.pt);
  S.ev.res = res;
  const M = patientModel(S.pt);
  // El nombre se lee del campo si está pintado y, si no, de S.evWho, que es la copia que sobrevive
  // a los repintados y al cambio de pestaña. Leerlo solo del DOM dejaba el registro sin nombre
  // en silencio, y un consolidado de curso sin la columna del estudiante no sirve para calificar.
  S.evLog.push({ t: new Date().toISOString(), al: (($('#ev-who') ? $('#ev-who').value : '') || S.evWho || '').trim(),
    caso: S.ev.cas.n, casoId: S.ev.cas.id, seed: S.ev.seed,
    pac: `${S.pt.yrs} a · ${S.pt.sex === 'F' ? 'M' : 'H'} · ${nf(S.pt.w, 0)} kg · ClCr ${Math.round(M.clcr)}${Object.keys(S.pt.conds).length ? ' · ' + Object.keys(S.pt.conds).map(id => CB[id].n).join('; ') : ''}`,
    reg: regSummary(S.reg), total: res.total, nivel: EVLV(res.total)[0],
    r: res.rows.map(x => ({ n: x.n, got: x.got, max: x.max, d: x.d })) });
  evalLogSave();
  renderEval();
}
const CSVQ = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
/* Consolidado del curso. El registro de cada estudiante vive en SU navegador, así que para reunir al grupo cada uno
   genera un «código de entrega» —su registro comprimido en una cadena— y el docente los pega todos aquí. No hay
   servidor ni se comparte nada automáticamente: el estudiante decide qué envía y por qué medio. */
const EVCAMPOS = ['t', 'al', 'caso', 'casoId', 'seed', 'pac', 'reg', 'total', 'nivel'];
function evalCode() {
  if (!S.evLog.length) return '';
  // se guarda solo lo que el consolidado necesita; los textos largos del detalle no viajan
  const comp = S.evLog.map(e => [...EVCAMPOS.map(k => e[k]), (e.r || []).map(x => x.got)]);
  const json = JSON.stringify({ v: 1, n: comp });
  try { return 'SIMQF1:' + btoa(unescape(encodeURIComponent(json))); } catch (err) { return ''; }
}
function evalDecode(txt) {
  const out = [];
  String(txt || '').split(/\s+/).forEach(tok => {
    const t = tok.trim(); if (!t.startsWith('SIMQF1:')) return;
    try {
      const o = JSON.parse(decodeURIComponent(escape(atob(t.slice(7)))));
      // El contenido del código es texto que alguien pegó: puede venir de otra versión, cortado o
      // editado a mano. Cada campo se normaliza a su tipo y se descarta el registro que no lo cumple,
      // en vez de meterlo tal cual en el curso: un número donde se espera el nombre del estudiante
      // hacía estallar la fusión entera al calcular la clave de identidad.
      const TXT = ['t', 'al', 'caso', 'casoId', 'pac', 'reg', 'nivel'], NUM = ['seed', 'total'];
      (Array.isArray(o.n) ? o.n : []).forEach(f => {
        if (!Array.isArray(f)) return;
        const e = {};
        EVCAMPOS.forEach((k, i) => {
          const v = f[i];
          if (TXT.includes(k)) e[k] = v == null ? '' : String(v);
          else if (NUM.includes(k)) e[k] = isFinite(+v) ? +v : null;
          else e[k] = v;
        });
        e.pts = Array.isArray(f[EVCAMPOS.length]) ? f[EVCAMPOS.length].map(x => (isFinite(+x) ? +x : 0)) : [];
        // y tiene que ser un intento de un caso que esta versión conoce, con semilla y puntaje
        // posibles: un registro inventado o de otra versión no se puede calificar con esta pauta,
        // así que se descarta y se cuenta aparte en vez de entrar al consolidado como si nada.
        const casoOk = EVC.some(c => c.id === e.casoId);
        const cifrasOk = e.seed != null && e.total != null && e.total >= 0 && e.total <= 100;
        if (!e.t || !e.caso || !casoOk || !cifrasOk) { out.ajenos = (out.ajenos || 0) + 1; return; }
        out.push(e);
      });
    } catch (err) { }
  });
  return out;
}
// clave de identidad de un intento, para no contar dos veces el mismo código pegado dos veces
const EVID = e => [e.t, String(e.al || '').toLowerCase().trim(), e.casoId, e.seed].join('|');
function evalMerge(txt) {
  const nuevos = evalDecode(txt);
  const ajenos = nuevos.ajenos || 0;
  if (!nuevos.length) return { add: 0, dup: 0, ajenos, bad: true };
  const vistos = {}; S.evCurso.forEach(e => (vistos[EVID(e)] = 1));
  let add = 0, dup = 0;
  nuevos.forEach(e => { const k = EVID(e); if (vistos[k]) { dup++; return; } vistos[k] = 1; S.evCurso.push(e); add++; });
  S.evCurso.sort((a, b) => String(a.al || '').localeCompare(String(b.al || ''), 'es') || String(a.t).localeCompare(String(b.t)));
  stSet(EVKEY + '-curso', JSON.stringify(S.evCurso.slice(-2000)));
  return { add, dup, ajenos, bad: false };
}
function evalCursoLoad() { try { const r = stGet(EVKEY + '-curso'); S.evCurso = r ? JSON.parse(r) : []; } catch (e) { S.evCurso = []; } if (!Array.isArray(S.evCurso)) S.evCurso = []; }
// resumen por estudiante: intentos, promedio, mejor y peor, y en qué caso le fue peor
function evalCursoResumen() {
  const por = {};
  S.evCurso.forEach(e => {
    const k = (e.al || '(sin nombre)').trim() || '(sin nombre)';
    (por[k] = por[k] || { al: k, n: 0, suma: 0, max: -1, min: 101, peor: '' }).n++;
    por[k].suma += +e.total || 0;
    if (+e.total > por[k].max) por[k].max = +e.total;
    if (+e.total < por[k].min) { por[k].min = +e.total; por[k].peor = e.caso; }
  });
  return Object.values(por).map(o => Object.assign(o, { prom: o.n ? o.suma / o.n : 0 }))
    .sort((a, b) => b.prom - a.prom);
}
function evalCursoCSV() {
  if (!S.evCurso.length) return '';
  const head = ['Fecha y hora', 'Estudiante', 'Caso', 'Semilla', 'Paciente', 'Régimen propuesto', 'Puntaje total', 'Nivel',
    'Fármaco indicado', 'Logro de la meta', 'Constancia', 'Seguridad', 'Preparación'];
  const rows = S.evCurso.map(e => [new Date(e.t).toLocaleString('es-CL'), e.al, e.caso, e.seed, e.pac, e.reg, e.total, e.nivel, ...(e.pts || [])]);
  return '\uFEFF' + [head, ...rows, [], [USO_NOTA]].map(r => r.map(CSVQ).join(';')).join('\r\n');
}
// El visor de artefactos no deja que la página inicie una descarga por su cuenta: se pide al entorno que
// ofrezca el archivo y, si no está disponible, se cae al portapapeles y a mostrar el texto para copiarlo a mano.
// En la app de escritorio el archivo se guarda con el diálogo nativo; en un navegador común, con una descarga normal.
const blobCap = { save: ({ filename, data }) => new Promise((res, rej) => { USO.marcar('accion', 'exporte'); try { const u = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); res(); } catch (e) { rej(e); } }) };
let dlCap; const dlReady = () => (dlCap !== undefined ? Promise.resolve(dlCap)
  : window.sfhDesktop && window.sfhDesktop.saveFile ? Promise.resolve(dlCap = { save: o => window.sfhDesktop.saveFile(o) })
  : (window.claude && window.claude.use ? window.claude.use('downloads') : Promise.resolve(null)).then(c => (dlCap = c || (window.claude ? null : blobCap))).catch(() => (dlCap = window.claude ? null : blobCap)));
/* ===== Interfaz del módulo de uso =====
   USO cuenta en el navegador; esta parte es lo que la persona ve y decide. Mientras no responda, no se envía nada; si
   no hay endpoint configurado en el build, la pregunta no aparece y el conteo queda solo local. docs/USO.md. */
let _usoEsc = '';
function usoEscenario() {
  try {
    const p = S.pt, band = p.age === 'ped' ? 'pediatrico' : (p.age === 'mayor' ? 'adulto-mayor' : 'adulto');
    const e = band + '/' + (p.sex === 'f' ? 'mujer' : 'hombre');
    if (e !== _usoEsc) { _usoEsc = e; USO.marcar('escenario', e); }
  } catch (err) {}
}
function usoIniciar() {
  USO.inicio();
  usoPintar();
  if (USO.config.endpoint && USO.estado === null) usoPreguntar();
}
function usoPreguntar() {
  const d = $('#uso-aviso'); if (!d) return;
  d.hidden = false;
}
function usoPintar() {
  const r = $('#uso-resumen'); if (r) r.textContent = USO.resumen();
  const e = $('#uso-estado');
  if (e) {
    const st = USO.estado, ep = USO.config.endpoint;
    e.textContent = !ep ? 'esta copia no envía nada: no tiene un destino configurado, el conteo es solo local'
      : st === 'si' ? 'envías un resumen anónimo al autor, a lo más uno por día'
      : st === 'nada' ? 'no se cuenta nada en este navegador'
      : st === 'solo-local' ? 'se cuenta solo en este navegador, no se envía nada'
      : 'sin responder todavía: no se ha enviado nada';
  }
  const pre = $('#uso-paquete');
  if (pre && !pre.hidden) pre.textContent = JSON.stringify(USO.paquete(), null, 1);
}
function usoAccion(a) {
  if (a === 'ver') { const pre = $('#uso-paquete'); if (pre) { pre.hidden = !pre.hidden; usoPintar(); } return; }
  if (a === 'bajar') { blobCap.save({ filename: 'uso-simulador-' + (USO.datos().id || 'local') + '.json', data: JSON.stringify(USO.datos(), null, 1) }); return; }
  if (a === 'borrar') { USO.borrar(); usoPintar(); return; }
  if (a === 'si' || a === 'solo-local' || a === 'nada') {
    USO.consentir(a);
    const d = $('#uso-aviso'); if (d) d.hidden = true;
    usoPintar();
  }
}
/* ===== Interfaz de la cuenta =====
   CUENTA (cuenta.js) habla con el servidor del proyecto; esta parte arma lo que se guarda y lo que la persona ve. El
   motor no participa: se guarda el escenario (paciente simulado, régimen y tiempo) más un resumen de resultados, y al
   abrir una simulación guardada el motor la vuelve a calcular con la versión que esté en uso. Sin servidor configurado
   en el build, el botón «Mi cuenta» no aparece y nada de esto corre. docs/SERVIDOR.md. */
let ctaCorreo = '';
function ctaEscenario() {
  const copia = o => JSON.parse(JSON.stringify(o));
  const tdmObs = S.tdm && S.tdm.id && S.tdm.by[S.tdm.id] ? S.tdm.by[S.tdm.id].obs : null;
  return {
    v: 1, preset: ($('#preset') && $('#preset').selectedOptions[0] ? $('#preset').selectedOptions[0].textContent : ''),
    reg: S.reg.map(x => { const r = copia(x); delete r.uid; delete r.color; return r; }),
    pt: copia(S.pt), H: S.H, t: S.t, popOn: !!S.popOn, otros: (S.otros || []).slice(),
    pkpd: S.pkpd ? { id: S.pkpd.id, mic: S.pkpd.mic } : null,
    tdm: tdmObs ? { id: S.tdm.id, obs: tdmObs.map(o => ({ t: o.t, c: o.c })) } : null,
  };
}
function ctaResultados() {
  const farmacos = S.reg.map((x, di) => {
    const D = DB[x.id], p = S.sim ? S.sim.comps.find(c => c.di === di && c.kind === 'p') : null;
    let cmax = 0; if (p) for (let i = 0; i < p.C.length; i++) cmax = Math.max(cmax, p.C[i]);
    return { id: x.id, nombre: D.n, cmax: p ? +(cmax * D.cf).toPrecision(4) : null, unidad: D.cu };
  });
  const viv = [...(S.tbA || []), ...(S.pkA || []), ...((S.cur && S.cur.alerts) || [])];
  return { farmacos, alertas: viv.slice(0, 20).map(a => a.title), horas: S.H, observado_en: S.t };
}
function ctaAbrir(e) {
  if (!e || !Array.isArray(e.reg) || !e.pt) return ctaMsg('Esa simulación no se puede abrir en esta versión del simulador.');
  const faltan = e.reg.filter(r => !DB[r.id]).map(r => r.id);
  S.reg = []; S.uid = 1;
  e.reg.filter(r => DB[r.id]).forEach((r, k) => S.reg.push(Object.assign(JSON.parse(JSON.stringify(r)), { uid: S.uid++, color: COLORS[k % COLORS.length] })));
  S.pt = Object.assign(DEFPT(), JSON.parse(JSON.stringify(e.pt)));
  S.pt.conds = S.pt.conds || {}; S.pt.ecc = Object.assign(DEFECC(), S.pt.ecc || {});
  S.tdm = { id: null, by: {} }; S.pop = null; S.pkpd = null;
  if (S.ev) { S.ev = null; if (S.evalOn) { S.evalOn = false; $('#evalbtn').setAttribute('aria-pressed', false); $('#evalp').hidden = true; } }
  if (e.pkpd && DB[e.pkpd.id] && DB[e.pkpd.id].pkpd) S.pkpd = { id: e.pkpd.id, mic: e.pkpd.mic, tgt: DB[e.pkpd.id].pkpd.tgt, pta: null };
  if (e.tdm && DB[e.tdm.id] && Array.isArray(e.tdm.obs)) { S.tdm.id = e.tdm.id; S.tdm.by[e.tdm.id] = { obs: e.tdm.obs.map(o => ({ t: o.t, c: o.c })), fit: null, hid: null, rec: null }; }
  S.popOn = !!e.popOn; $('#popbtn').setAttribute('aria-pressed', S.popOn);
  S.otros = Array.isArray(e.otros) ? e.otros.slice() : [];
  S.H = +e.H > 0 ? +e.H : 24; S.t = Math.min(Math.max(+e.t || 0, 0), S.H); S.sel = null; S.dist = 'all';
  $('#preset').value = '-1';
  obesSync('cond'); syncPatient(); renderLib(); renderOtros(); recompute();
  USO.marcar('accion', 'cuenta-abrir');
  return faltan.length ? ctaMsg('Se abrió sin ' + faltan.join(', ') + ': esta versión ya no tiene ese fármaco.') : ctaMsg('Simulación abierta.');
}
function ctaMsg(t) { const el = $('#cta-msg'); if (el) el.textContent = t || ''; }
const ctaFecha = iso => { try { return new Date(iso).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
let ctaVista = [];
async function ctaPintar() {
  const ses = CUENTA.sesion();
  $('#cta-fuera').hidden = !!ses; $('#cta-dentro').hidden = !ses;
  $('#cuentabtn').textContent = ses ? 'Mi cuenta ✓' : 'Mi cuenta';
  if (!ses) { $('#cta-paso2').hidden = !ctaCorreo; return; }
  $('#cta-quien').textContent = ses.usuario.anonimo
    ? 'Entraste sin cuenta. Lo guardado queda atado a este navegador: si sales o borras sus datos, ya no podrás abrirlo.'
    : 'Entraste como ' + ses.usuario.correo + '.';
  const lista = $('#cta-lista');
  if (!ctaVista.length) lista.innerHTML = '<p class="sello">Cargando…</p>';
  const { lista: sims, error } = await CUENTA.listar();
  ctaVista = sims;
  lista.innerHTML = sims.length ? sims.map(x => `<div class="ctai"><b>${esc(x.titulo)}</b><span>${esc(ctaFecha(x.creado_en))}</span>`
    + `<button type="button" data-ctaabrir="${esc(x.id)}">Abrir</button><button type="button" data-ctaborrar="${esc(x.id)}" aria-label="Borrar ${esc(x.titulo)}">Borrar</button>`
    + (x.sincronizada ? '' : '<p class="sellochk">Solo en este equipo por ahora: se sube cuando haya conexión.</p>') + '</div>').join('')
    : '<p class="sello">Todavía no guardas simulaciones.</p>';
  if (error) ctaMsg(error);
  CUENTA.perfil().then(p => { if (p) $('#cta-comparte').checked = !!p.comparte; }).catch(() => null);
}
function ctaEntregar(data, filename, ok) {
  return dlReady().then(cap => {
    if (cap) return cap.save({ filename, data }).then(() => ctaMsg(ok));
    return navigator.clipboard.writeText(data).then(() => ctaMsg('No se pudo descargar aquí: tus datos quedaron copiados al portapapeles.'));
  }).catch(() => ctaMsg('No se pudo entregar el archivo.'));
}
async function ctaAccion(a, b) {
  ctaMsg('');
  try {
    if (a === 'codigo') {
      const c = $('#cta-correo').value.trim();
      await CUENTA.pedirCodigo(c); ctaCorreo = c; $('#cta-paso2').hidden = false; $('#cta-cod').focus();
      return ctaMsg('Te enviamos un código a ' + c + '. Puede tardar un minuto; revisa también la carpeta de spam.');
    }
    if (a === 'verificar') { await CUENTA.verificarCodigo(ctaCorreo || $('#cta-correo').value, $('#cta-cod').value); ctaCorreo = ''; $('#cta-cod').value = ''; USO.marcar('accion', 'cuenta-entrar'); ctaMsg(''); return ctaPintar(); }
    if (a === 'anonimo') { await CUENTA.entrarSinCuenta(); USO.marcar('accion', 'cuenta-sin-correo'); return ctaPintar(); }
    if (a === 'salir') {
      const s = CUENTA.sesion();
      if (s && s.usuario.anonimo && !confirm('Entraste sin cuenta: si sales, ya no podrás volver a abrir lo que guardaste. ¿Salir de todos modos?')) return;
      await CUENTA.salir(); ctaVista = []; return ctaPintar();
    }
    if (a === 'guardar') {
      const tit = $('#cta-titulo').value.trim() || (S.reg.length ? S.reg.map(x => DB[x.id].n).join(' + ') : 'Paciente sin fármacos');
      const r = await CUENTA.guardarSimulacion({ titulo: tit, escenario: ctaEscenario(), resultados: ctaResultados(), version_motor: APP_VER + ' · huella ' + ((SFH_SELLO && SFH_SELLO.huella) || '—') });
      $('#cta-titulo').value = ''; USO.marcar('accion', 'cuenta-guardar');
      await ctaPintar();
      return ctaMsg(r.sim.sincronizada ? 'Guardada en tu cuenta.' : 'Guardada en este equipo. ' + (r.error || 'Se sube cuando haya conexión.'));
    }
    if (a === 'abrir') { const x = ctaVista.find(s => s.id === b); return ctaAbrir(x && x.escenario); }
    if (a === 'borrar1') {
      const x = ctaVista.find(s => s.id === b);
      if (!x || !confirm('¿Borrar «' + x.titulo + '»? Se borra también del servidor y de tus otros equipos.')) return;
      await CUENTA.borrarSimulacion(b); await ctaPintar(); return ctaMsg('Simulación borrada.');
    }
    if (a === 'comparte') {
      const quiere = $('#cta-comparte').checked;
      try { await CUENTA.fijarComparte(quiere); } catch (e) { $('#cta-comparte').checked = !quiere; throw e; }
      return ctaMsg(quiere ? 'Desde ahora, lo que guardes entra en las estadísticas del proyecto, con un código al azar.' : 'Desde ahora, lo que guardes ya no entra en las estadísticas.');
    }
    if (a === 'exportar') { const d = await CUENTA.exportar(); return ctaEntregar(JSON.stringify(d, null, 1), 'charlie-mis-datos-' + new Date().toISOString().slice(0, 10) + '.json', 'Tus datos se descargaron.'); }
    if (a === 'borrar') {
      if (!confirm('¿Borrar todas tus simulaciones y reportes del servidor y de este equipo? La cuenta sigue abierta. No se puede deshacer.')) return;
      await CUENTA.borrarDatos(); ctaVista = []; await ctaPintar(); return ctaMsg('Se borraron tus simulaciones y reportes.');
    }
    if (a === 'borrar-cuenta') {
      if (!confirm('¿Borrar tu cuenta? Se borran tu correo, tus simulaciones y tus reportes del servidor. No se puede deshacer.')) return;
      await CUENTA.borrarCuenta(); ctaVista = []; await ctaPintar(); return ctaMsg('Tu cuenta se borró.');
    }
  } catch (e) { ctaMsg(e && e.message ? e.message : 'No se pudo completar.'); }
}
function ctaIniciar() {
  const d = $('#cuenta'), btn = $('#cuentabtn');
  if (!d || !btn || typeof CUENTA === 'undefined' || !CUENTA.activa) return;
  btn.hidden = false;
  btn.addEventListener('click', () => { ctaMsg(''); if (d.showModal) d.showModal(); ctaPintar(); });
  d.addEventListener('click', ev => {
    const b = ev.target.closest('[data-cta],[data-ctaabrir],[data-ctaborrar]'); if (!b) return;
    ev.preventDefault();
    if (b.dataset.ctaabrir) { ctaAccion('abrir', b.dataset.ctaabrir); d.close(); return; }
    if (b.dataset.ctaborrar) return ctaAccion('borrar1', b.dataset.ctaborrar);
    ctaAccion(b.dataset.cta);
  });
  $('#cta-comparte').addEventListener('change', () => ctaAccion('comparte'));
  $('#cta-correo').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); ctaAccion('codigo'); } });
  $('#cta-cod').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); ctaAccion('verificar'); } });
  if (CUENTA.sesion()) { btn.textContent = 'Mi cuenta ✓'; CUENTA.sincronizar().catch(() => null); }
  window.addEventListener('online', () => { if (CUENTA.sesion()) CUENTA.sincronizar().catch(() => null); });
}
/* Verificación de la huella en el propio navegador: la página vuelve a calcular el SHA-256 del motor (el texto entre
   las marcas que puso el build) y lo compara con el del sello. Si no coincide, el archivo se modificó después de
   sellarlo y la página lo dice; si el entorno no ofrece WebCrypto (file:// sin contexto seguro), no afirma nada. */
async function selloMotorEstado() {
  try {
    if (!SELLO.huellaMotor || !window.crypto || !crypto.subtle) return null;
    const M0 = '/*SFH-MOTOR:inicio*/', M1 = '/*SFH-MOTOR:fin*/';
    const sc = [...document.querySelectorAll('script')].map(x => x.textContent || '').find(t => t.includes(M0) && t.includes(M1));
    if (!sc) return null;
    const src = sc.slice(sc.indexOf(M0) + M0.length, sc.indexOf(M1)).replace(/^\n+|\n+$/g, '');
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(src));
    const hex = [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
    return hex === SELLO.huellaMotor ? 'ok' : 'alterado';
  } catch (e) { return null; }
}
function selloPintar() {
  const el = $('#sello');
  if (el) el.textContent = SELLO_LINEA();
  const st = $('#sello-estado');
  if (!st) return;
  if (SELLO.huella === 'sin sellar') { st.textContent = 'compilación sin sellar (no viene del build publicado)'; st.className = 'sellochk warn'; return; }
  st.textContent = 'verificando la huella del motor…'; st.className = 'sellochk';
  selloMotorEstado().then(r => {
    if (r === 'ok') { st.textContent = 'huella del motor verificada en este navegador'; st.className = 'sellochk ok'; }
    else if (r === 'alterado') { st.textContent = 'la huella del motor NO coincide con el sello: este archivo fue modificado después de publicarse'; st.className = 'sellochk bad'; }
    else { st.textContent = 'la huella no se puede verificar en este entorno (hace falta un contexto seguro)'; st.className = 'sellochk'; }
  });
}
function evalCSVText() {
  if (!S.evLog.length) return '';
  const crit = ['Fármaco indicado', 'Logro de la meta', 'Constancia en el horizonte', 'Seguridad', 'Preparación y administración'];
  const head = ['Fecha y hora', 'Estudiante', 'Caso', 'Semilla', 'Paciente', 'Régimen propuesto', 'Puntaje total', 'Nivel',
    ...crit.map(c => `${c} (puntos)`), ...crit.map(c => `${c} (detalle)`)];
  const rows = S.evLog.map(e => {
    const g = n => { const x = e.r.find(y => y.n === n); return x ? x.got : ''; };
    const d = n => { const x = e.r.find(y => y.n === n); return x ? x.d : ''; };
    return [new Date(e.t).toLocaleString('es-CL'), e.al, e.caso, e.seed, e.pac, e.reg, e.total, e.nivel, ...crit.map(g), ...crit.map(d)];
  });
  // punto y coma como separador y BOM, para que Excel en español lo abra bien
  return '\uFEFF' + [head, ...rows, [], [USO_NOTA]].map(r => r.map(CSVQ).join(';')).join('\r\n');
}
function evalCursoHtml() {
  const R = evalCursoResumen(); if (!R.length) return '';
  const f = x => nf(x, 0);
  return `<div class="tabwrap"><table class="evlog"><thead><tr><th>Estudiante</th><th style="text-align:right">Intentos</th><th style="text-align:right">Promedio</th><th style="text-align:right">Mejor</th><th>Caso más flojo</th></tr></thead><tbody>
    ${R.map(o => `<tr><td>${esc(o.al)}</td><td style="text-align:right">${o.n}</td><td class="p ${EVLV(o.prom)[1]}">${f(o.prom)}</td><td style="text-align:right">${f(o.max)}</td><td>${esc(o.peor || '—')}</td></tr>`).join('')}
    </tbody></table></div>`;
}
function evalCMsg(t, cls) { const el = $('#ev-cmsg'); if (el) { el.textContent = t; el.className = 'tdmnote ' + (cls || ''); } }
function evalMsg(t, cls) { const el = $('#ev-msg'); if (el) { el.textContent = t; el.className = 'tdmnote ' + (cls || ''); } }
async function evalCSV() {
  const csv = evalCSVText(); if (!csv) return;
  const name = `evaluacion_simulador_${new Date().toISOString().slice(0, 10)}.csv`;
  const cap = await dlReady();
  if (cap) {
    try { await cap.save({ filename: name, data: csv }); evalMsg(`Planilla entregada: ${name}`, 'ev-ok'); return; }
    catch (e) { if (e && e.code === 'declined') { evalMsg('Descarga cancelada.', ''); return; } }
  }
  evalCSVCopy(true);
}
async function evalCSVCopy(auto) {
  const csv = evalCSVText(); if (!csv) return;
  try { await navigator.clipboard.writeText(csv); evalMsg(auto ? 'Aquí no se pueden descargar archivos: la planilla quedó copiada en el portapapeles, pégala en Excel o en Google Sheets.' : 'Planilla copiada en el portapapeles: pégala en Excel o en Google Sheets.', 'ev-ok'); }
  catch (e) { const ta = $('#ev-csvtext'); if (ta) { ta.hidden = false; ta.value = csv; ta.focus(); ta.select(); evalMsg('Selecciona el texto de abajo y cópialo a mano.', ''); } }
}
const EVLV = s => s >= 85 ? ['Logrado', 'ev-ok'] : s >= 60 ? ['Aceptable, mejorable', 'ev-md'] : ['No logrado', 'ev-no'];
function renderEval() {
  const el = $('#evalbox'); if (!el) return;
  $('#evalp').hidden = !S.evalOn;
  if (!S.evalOn) return;
  if (!S.ev) { el.innerHTML = '<div class="empty">Pulsa «Caso nuevo» para generar un paciente y una tarea.</div>'; return; }
  const { cas, px, res } = S.ev;
  const ptTxt = `${S.pt.yrs} años · ${S.pt.sex === 'F' ? 'mujer' : 'hombre'} · ${nf(S.pt.w, 0)} kg · ClCr ${Math.round(patientModel(S.pt).clcr)} mL/min${Object.keys(S.pt.conds).length ? ' · ' + Object.keys(S.pt.conds).map(id => condLabel(id)).join(' · ') : ''}`;
  const rub = res ? `<div class="evsc"><b class="${EVLV(res.total)[1]}">${res.total}</b><span class="k">/100</span><span class="lv ${EVLV(res.total)[1]}">${EVLV(res.total)[0]}</span></div>
    <table class="evrub"><thead><tr><th>Criterio</th><th style="text-align:right">Puntos</th></tr></thead><tbody>
    ${res.rows.map(r => `<tr><td>${esc(r.n)}<div class="d">${esc(r.d)}</div>${r.max ? `<div class="evbar"><i style="width:${Math.max(0, Math.round(100 * r.got / r.max))}%"></i></div>` : ''}</td><td class="p">${r.got}${r.max ? ' / ' + r.max : ''}</td></tr>`).join('')}
    </tbody></table>
    <p class="tdmnote">La puntuación se calcula con el mismo modelo que ves en los paneles: puedes revisar la curva, la monitorización y las alertas para entender cada criterio. Es una rúbrica docente sobre un modelo aproximado, no una evaluación clínica.</p>`
    : '<div class="empty">Ajusta el régimen en el panel de la izquierda y pulsa «Evaluar el régimen».</div>';
  el.innerHTML = `<div class="evgrid"><div>
    <div class="evcase"><b>${esc(cas.n)}</b><br>${esc(cas.t)}<span class="pt">${esc(ptTxt)}</span></div>
    <div class="tdmrow" style="margin-top:10px"><label class="lbl" for="ev-who">Estudiante</label><input id="ev-who" type="text" placeholder="nombre o matrícula" value="${esc(S.evWho || '')}" style="flex:1;min-width:150px"></div>
    <div class="tdmrow"><button class="btn pri" type="button" id="ev-run">Evaluar el régimen</button><button class="btn sm" type="button" id="ev-new">Caso nuevo</button>
      <select id="ev-type" aria-label="Tipo de caso"><option value="">Al azar</option>${EVC.map(c => `<option value="${c.id}" ${c.id === cas.id ? 'selected' : ''}>${esc(c.n)}</option>`).join('')}</select></div>
    <div class="tdmrow"><label class="lbl" for="ev-cod">Código del caso</label><input id="ev-cod" type="text" value="${esc(evalCasoCodigo())}" style="flex:0 0 150px;font-family:ui-monospace,monospace" aria-label="Código del caso"><button class="btn sm" type="button" id="ev-abrir">Abrir ese caso</button><button class="btn sm" type="button" id="ev-copcod">Copiar</button></div>
    <p class="tdmnote">El paciente se genera al azar dentro del rango del caso, de modo que cada estudiante recibe uno distinto con la misma tarea. El <b>código del caso</b> lo identifica por completo: repártelo si quieres que todo el curso resuelva exactamente el mismo paciente y los puntajes sean comparables, o pega el de un intento ya registrado para reabrirlo y revisarlo. Puedes usar todos los paneles del simulador, incluida la monitorización de niveles.</p>
    ${evalLogHtml()}
  </div><div>${rub}</div></div>`;
}
function evalLogHtml() {
  const L = S.evLog || [];
  if (!L.length) return '<p class="tdmnote">Cada evaluación queda registrada en esta sesión; al final puedes exportarla a una planilla.</p>';
  const last = L.slice(-8).reverse();
  return `<h3 class="lbl" style="margin:14px 0 4px">Registro de la sesión (${L.length})</h3>
    <div class="tabwrap"><table class="evlog"><thead><tr><th>Hora</th><th>Estudiante</th><th>Caso</th><th style="text-align:right">Puntaje</th></tr></thead><tbody>
    ${last.map(e => `<tr><td>${esc(new Date(e.t).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }))}</td><td>${esc(e.al || '—')}</td><td>${esc(e.caso)}</td><td class="p ${EVLV(e.total)[1]}">${e.total}</td></tr>`).join('')}
    </tbody></table></div>${L.length > 8 ? `<p class="tdmnote">Se muestran los últimos 8 de ${L.length}; la exportación los incluye todos.</p>` : ''}
    <div class="tdmrow" style="margin-top:8px"><button class="btn sm" type="button" id="ev-csv">Exportar a planilla (CSV)</button><button class="btn sm" type="button" id="ev-copy">Copiar al portapapeles</button><button class="btn sm" type="button" id="ev-clear">Borrar el registro</button></div>
    <p class="tdmnote" id="ev-msg" role="status" aria-live="polite"></p><textarea id="ev-csvtext" class="csvta" hidden readonly aria-label="Planilla en texto para copiar"></textarea>
    <details class="evcurso"${S.evCurso.length ? ' open' : ''}><summary>Consolidado del curso${S.evCurso.length ? ` · ${S.evCurso.length} intentos de ${evalCursoResumen().length}` : ''}</summary>
      <p class="tdmnote">Cada estudiante pulsa «Copiar mi código de entrega» y te lo envía por el medio que uses. Pega aquí todos los códigos, juntos o de a uno, y se reúnen en una sola planilla. Los intentos repetidos no se cuentan dos veces.</p>
      <textarea id="ev-paste" class="csvta" rows="3" placeholder="Pega aquí los códigos que te enviaron (empiezan con SIMQF1:)" aria-label="Códigos de entrega de los estudiantes"></textarea>
      <div class="tdmrow"><button class="btn sm" type="button" id="ev-merge">Agregar al consolidado</button><button class="btn sm" type="button" id="ev-cursocsv">Exportar el consolidado</button><button class="btn sm" type="button" id="ev-cursoclear">Vaciar</button></div>
      <p class="tdmnote" id="ev-cmsg" role="status" aria-live="polite"></p>
      ${evalCursoHtml()}
    </details>
    <div class="tdmrow" style="margin-top:6px"><button class="btn sm" type="button" id="ev-code">Copiar mi código de entrega</button></div>
    <p class="tdmnote">El registro se guarda en este navegador, de modo que sobrevive a recargar la página pero no se comparte entre equipos ni llega a ningún servidor. Exporta la planilla antes de cerrar si vas a necesitarla.</p>`;
}
function evalClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'ev-run') { S.evWho = $('#ev-who') ? $('#ev-who').value : ''; USO.marcar('accion', 'evaluacion'); USO.marcar('vista', 'evaluacion'); evalRun(); }
  else if (b.id === 'ev-new') { S.evWho = $('#ev-who') ? $('#ev-who').value : ''; evalNew($('#ev-type') ? $('#ev-type').value : ''); }
  else if (b.id === 'ev-abrir') {
    const v = $('#ev-cod') ? $('#ev-cod').value : '';
    if (evalAbrirCodigo(v)) evalMsg('Caso abierto: el paciente es idéntico al de ese código.', 'ev-ok');
    else evalMsg('Ese código no corresponde a ningún caso. El formato es plantilla-semilla, por ejemplo vanco-123456.', 'ev-no');
  }
  else if (b.id === 'ev-copcod') {
    const cod = evalCasoCodigo();
    navigator.clipboard.writeText(cod).then(() => evalMsg(`Código copiado: ${cod}`, 'ev-ok'), () => evalMsg(`Código del caso: ${cod}`, ''));
  }
  else if (b.id === 'ev-csv') evalCSV();
  else if (b.id === 'ev-code') {
    const code = evalCode();
    if (!code) { evalMsg('Todavía no hay intentos que entregar.', ''); return; }
    navigator.clipboard.writeText(code).then(() => evalMsg(`Código copiado (${S.evLog.length} intento${S.evLog.length > 1 ? 's' : ''}): pégalo donde te lo pidan.`, 'ev-ok'),
      () => { const ta = $('#ev-csvtext'); if (ta) { ta.hidden = false; ta.value = code; ta.focus(); ta.select(); evalMsg('Copia el texto de abajo y envíalo.', ''); } });
  }
  else if (b.id === 'ev-merge') {
    const ta = $('#ev-paste'); const r = evalMerge(ta ? ta.value : '');
    const aj = r.ajenos ? ` · ${r.ajenos} descartado${r.ajenos === 1 ? '' : 's'} (caso desconocido o cifras imposibles)` : '';
    if (r.bad) evalCMsg(`No se encontró ningún código válido en lo pegado. Tienen que empezar con SIMQF1:${aj}`, 'ev-no');
    else { if (ta) ta.value = ''; evalCMsg(`${r.add} intento${r.add === 1 ? '' : 's'} agregado${r.add === 1 ? '' : 's'}${r.dup ? ` · ${r.dup} ya estaban` : ''}${aj}.`, aj ? '' : 'ev-ok'); renderEval(); }
  }
  else if (b.id === 'ev-cursocsv') {
    const csv = evalCursoCSV(); if (!csv) { evalCMsg('El consolidado está vacío.', ''); return; }
    dlReady().then(cap => {
      const name = `curso_simulador_${new Date().toISOString().slice(0, 10)}.csv`;
      if (cap) return cap.save({ filename: name, data: csv }).then(() => evalCMsg(`Planilla entregada: ${name}`, 'ev-ok'));
      return navigator.clipboard.writeText(csv).then(() => evalCMsg('Consolidado copiado al portapapeles: pégalo en Excel o en Google Sheets.', 'ev-ok'));
    }).catch(() => evalCMsg('No se pudo entregar el archivo; usa el portapapeles.', ''));
  }
  else if (b.id === 'ev-cursoclear') { if (confirm('¿Vaciar el consolidado del curso? Los códigos que te enviaron se pueden volver a pegar.')) { S.evCurso = []; stDel(EVKEY + '-curso'); renderEval(); } }
  else if (b.id === 'ev-copy') evalCSVCopy(false);
  else if (b.id === 'ev-clear') { if (confirm('¿Borrar el registro de evaluaciones de este navegador? La planilla ya exportada no se ve afectada.')) { S.evLog = []; evalLogSave(); renderEval(); } }
}

/* ---------- PK/PD antimicrobiana ---------- */
const PTAC = ['var(--ink)', 'var(--eff)', 'var(--accent)', 'var(--warn)'];
function pkpdCur() {
  const items = S.reg.map((r, di) => ({ r, di, D: DB[r.id] })).filter((o, k, a) => o.D.pkpd && a.findIndex(x => x.r.id === o.r.id) === k);
  if (!items.length) return null;
  const o = items.find(x => x.r.id === (S.pkpd && S.pkpd.id)) || items[0];
  if (!o || !o.D.pkpd) return null;
  if (!S.pkpd || S.pkpd.id !== o.r.id) S.pkpd = { id: o.r.id, mic: o.D.pkpd.bp[0][1], tgt: o.D.pkpd.tgt, pta: null };
  return Object.assign(o, { items });
}
function pkpdKey(o) { return JSON.stringify([o.r, S.pt, S.pkpd ? S.pkpd.tgt : null]); }
function renderPKPD() {
  const el = $('#pkpd'); if (!el) return;
  const o = pkpdCur();
  if (!o) { el.innerHTML = '<div class="empty">Agrega un antimicrobiano al régimen (meropenem, piperacilina-tazobactam, cefepime, ceftriaxona, amoxicilina, vancomicina o aminoglucósidos).</div>'; return; }
  const { D, r, di } = o, P = D.pkpd, st = S.pkpd, fu = fuOf(D);
  const c = S.sim && S.sim.comps.find(x => x.di === di && x.kind === 'p');
  const cont = esCont(r);
  // en infusión continua no hay intervalo de dosis: se mide en las últimas 24 h simuladas
  const li = S.sim ? (cont ? (S.sim.H >= 24 + (r.start || 0) ? { tl: S.sim.H - 24, tau: 24 } : null) : lastInterval(S.sim, di)) : null;
  const now = c && li ? pkpdIndex(c, li.tl, li.tau, st.mic) : null;
  const unitI = P.idx === 'ft' ? ' %' : '', tgtTxt = P.idx === 'ft' ? `≥ ${st.tgt} %` : `≥ ${st.tgt}`;
  const ok = now != null && now >= st.tgt;
  const pta = st.pta && st.pta.key === pkpdKey(o) ? st.pta : null;
  el.innerHTML = `<div class="pkpdgrid"><div>
    <div class="tdmrow"><select id="pkpd-drug" aria-label="Antimicrobiano">${o.items.map(x => `<option value="${x.r.id}" ${x.r.id === D.id ? 'selected' : ''}>${esc(x.D.n)}</option>`).join('')}</select>
      <label class="lbl" for="pkpd-mic">CIM</label><select id="pkpd-mic">${MICS.map(m => `<option value="${m}" ${m === st.mic ? 'selected' : ''}>${fc(m)} mg/L</option>`).join('')}</select>
      ${P.tgt2 ? `<label class="lbl" for="pkpd-tgt">Meta</label><select id="pkpd-tgt"><option value="${P.tgt}" ${st.tgt === P.tgt ? 'selected' : ''}>${PKPDN[P.idx]} ≥ ${P.tgt} %</option><option value="${P.tgt2}" ${st.tgt === P.tgt2 ? 'selected' : ''}>≥ ${P.tgt2} % (paciente crítico)</option></select>` : ''}</div>
    <div class="tdmrow">${P.bp.map(([n, m]) => `<button class="btn sm bpbtn" type="button" data-mic="${m}" aria-pressed="${m === st.mic}">${esc(n)} · ${fc(m)}</button>`).join('')}</div>
    <div class="pkpdnow">${now == null ? (cont ? 'La infusión necesita al menos 24 h de horizonte para medir el índice.' : 'El horizonte no contiene un intervalo de dosis completo con dosis repetidas.') : `Este paciente, ${cont ? 'últimas 24 h de la infusión simulada' : 'último intervalo simulado'}: <b class="${ok ? 'ok' : 'no'}">${PKPDN[P.idx]} ${P.idx === 'ft' ? Math.round(now) : nf(now, now >= 10 ? 0 : 1)}${unitI}</b> (meta ${tgtTxt}) con CIM ${fc(st.mic)} mg/L.`}
      <div class="tdmnote">Índice sobre la concentración libre (fu ${nf(fu, 2)}${P.fu != null && P.fu !== 1 - (D.pb || 0) / 100 ? ', fijada para este fármaco' : ''}). En el gráfico de concentración, la CIM aparece como CIM ÷ fu para compararla con la curva total.</div></div>
    <p class="tdmnote">${esc(PKPDT[P.idx])} Los puntos de corte de los botones son orientativos (EUCAST); verificar la versión vigente y el informe del laboratorio.</p>
  </div><div>
    <h3 class="lbl" style="margin:0 0 4px">Probabilidad de alcanzar la meta (${pta ? pta.n : '…'} pacientes virtuales, estado estacionario${cont ? ' de la infusión continua, últimas 24 h' : ''})</h3>
    <div id="pta">${pta ? ptaSVG(pta, st.mic) : '<div class="empty">Calculando…</div>'}</div>
  </div></div>`;
  if (!pta) setTimeout(() => {
    // La curva PTA se calcula fuera del cuadro de pintado. Si en esos 40 ms se carga otro escenario
    // (o se cambia de fármaco), S.pkpd pasa a ser nulo o a ser otro objeto y seguir adelante rompía
    // la página con «Cannot read properties of null». Se abandona el cálculo que ya quedó obsoleto.
    if (S.pkpd !== st) return;
    const key = pkpdKey(o); if (st.pta && st.pta.key === key) return;
    const vs = pkpdVariants(r, S.pt.w), n = 200;
    st.pta = { key, n, mics: MICS, vs: vs.map(v => ({ n: v.n, it: v.it, y: ptaCurve(v.it, S.pt, n, 11, st.tgt, MICS) })) };
    if (S.pkpd === st && S.pkpd.id === D.id) renderPKPD();
  }, 40);
}
const PKPDT = { ft: 'β-lactámicos: actividad dependiente del tiempo; importa cuánto del intervalo la concentración libre supera la CIM, no cuán alto llega el pico. Por eso, con la misma dosis diaria, prolongar la infusión aumenta la probabilidad de éxito frente a CIM altas.', auc: 'Vancomicina: la exposición total (AUC24/CIM ≥ 400, con CIM por microdilución) predice el efecto.', cmax: 'Aminoglucósidos: actividad dependiente de la concentración con efecto postantibiótico; se busca un pico alto (Cmax/CIM ≥ 8–10) con intervalo largo.' };
function ptaSVG(pta, mic) {
  const W = 620, H = 230, ml = 40, mr = 12, mt = 10, mb = 34, n = pta.mics.length;
  const xs = j => ml + j * (W - ml - mr) / (n - 1), ys = v => mt + (H - mt - mb) * (1 - v / 100);
  const jm = pta.mics.indexOf(mic);
  const grid = [0, 25, 50, 75, 90, 100].map(v => `<line x1="${ml}" x2="${W - mr}" y1="${ys(v)}" y2="${ys(v)}" stroke="${v === 90 ? 'var(--ok)' : 'var(--line)'}" stroke-width="${v === 90 ? 1.2 : 0.6}" ${v === 90 ? 'stroke-dasharray="5 4"' : ''}/><text x="${ml - 6}" y="${ys(v) + 3.5}" font-size="10" fill="var(--faint)" text-anchor="end">${v}</text>`).join('')
    + pta.mics.map((m, j) => `<text x="${xs(j)}" y="${H - mb + 14}" font-size="10" fill="var(--faint)" text-anchor="middle">${fc(m)}</text>`).join('')
    + `<text x="${(ml + W - mr) / 2}" y="${H - 4}" font-size="10.5" fill="var(--muted)" text-anchor="middle">CIM (mg/L)</text><text x="${W - mr}" y="${ys(90) - 4}" font-size="10" fill="var(--ok)" text-anchor="end">PTA 90 %</text>`
    + (jm >= 0 ? `<line x1="${xs(jm)}" x2="${xs(jm)}" y1="${mt}" y2="${H - mb}" stroke="var(--accent)" stroke-width="1.2" stroke-dasharray="3 3"/>` : '');
  const lines = pta.vs.map((v, k) => `<path d="${v.y.map((y, j) => (j ? 'L' : 'M') + xs(j).toFixed(1) + ',' + ys(y).toFixed(1)).join('')}" fill="none" stroke="${PTAC[k % PTAC.length]}" stroke-width="2.2"/>` + v.y.map((y, j) => `<circle cx="${xs(j).toFixed(1)}" cy="${ys(y).toFixed(1)}" r="2.6" fill="${PTAC[k % PTAC.length]}"><title>${esc(v.n)} · CIM ${fc(pta.mics[j])}: ${Math.round(y)} %</title></circle>`).join('')).join('');
  const leg = pta.vs.map((v, k) => `<span><i style="border-color:${PTAC[k % PTAC.length]}"></i>${esc(v.n)}${jm >= 0 ? ` · <b>${Math.round(v.y[jm])} %</b> con CIM ${fc(mic)}` : ''}${k ? ` <button class="btn sm" type="button" data-pkpd-apply="${k}">Aplicar</button>` : ''}</span>`).join('');
  return `<div class="ptaleg">${leg}</div><svg class="ptachart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Probabilidad de alcanzar la meta según la CIM">${grid}${lines}</svg>`;
}
function pkpdClick(e) {
  const b = e.target.closest('button'); if (!b || !S.pkpd) return;
  if (b.dataset.mic) { S.pkpd.mic = +b.dataset.mic; renderPKPD(); renderPK(); }
  else if (b.dataset.pkpdApply) { const v = S.pkpd.pta.vs[+b.dataset.pkpdApply]; const o = pkpdCur(); const it = S.reg[o.di]; it.rt = v.it.rt; it.dur = v.it.dur; it.prep = undefined;
    if (esCont(it) !== esCont(v.it) || it.mode !== v.it.mode) { it.mode = v.it.mode; it.tau = v.it.tau; it.dose = v.it.dose; it.bolus = v.it.bolus; }
    recompute(); }
}
function pkpdChange(e) {
  if (!S.pkpd) return;
  if (e.target.id === 'pkpd-drug') { const o = S.reg.find(x => x.id === e.target.value); if (!o || !DB[o.id].pkpd) return; S.pkpd = { id: e.target.value, mic: DB[o.id].pkpd.bp[0][1], tgt: DB[o.id].pkpd.tgt, pta: null }; }
  else if (e.target.id === 'pkpd-mic') S.pkpd.mic = +e.target.value;
  else if (e.target.id === 'pkpd-tgt') { S.pkpd.tgt = +e.target.value; S.pkpd.pta = null; }
  renderPKPD(); renderPK();
}

/* ---------- riesgo relativo de muerte ---------- */
function rrFmt(x) { return x >= 100 ? nf(x, 0) : x >= 10 ? nf(x, 0) : nf(x, 1); }
function rrCls(x) { return x >= 10 ? 'crit' : x >= 3 ? 'warn' : x >= 1.5 ? 'mild' : 'ok'; }
function drvHtml(dr) {
  return dr.map(d => { if (d[2] === 'mimic') return `${esc(d[0])} <a class="mim" href="https://doi.org/${MSRC.mimic.doi}" target="_blank" rel="noopener" title="Coeficiente estimado en MIMIC-IV">MIMIC</a>`; const src = d[2] && MSRC[d[2]]; return `${esc(d[0])}${src ? ` <a class="src" href="https://doi.org/${src.doi}" target="_blank" rel="noopener" title="${esc(src.a)}">lit.</a>` : d[1] > 0 ? ' <span class="sup" title="Peso definido como supuesto docente">sup.</span>' : ''}`; }).join(' · ');
}
const pct = x => x == null ? '—' : (x < 0.001 ? '< 0,1 %' : nf(x * 100, x < 0.1 ? 1 : 0) + ' %');
// referencia validada por causa: muestra la escala aplicable con su valor actual, o declara que el término es docente
function causeScale(id, m) {
  const ids = CAUSESC[id];
  if (!ids) return '<div class="csc nd">Sin escala validada para esta causa: términos docentes</div>';
  const ps = prognosticScales(S.cur.v, S.pt, patientModel(S.pt), S.reg, baselineV(S.pt));
  const sc = ps.list.filter(o => o.id !== 'pss' || ps.tox);
  const all = [{ id: 'sofa', n: 'SOFA', score: m.sofa, unit: '/24', p: m.sofa >= 2 ? m.pSofa : null, pL: 'mortalidad hospitalaria', lvl: m.sofa >= 6 ? 3 : m.sofa >= 2 ? 2 : 0 }].concat(sc);
  const hit = ids.map(k => all.find(o => o.id === k)).filter(Boolean);
  if (!hit.length) return '';
  return '<div class="csc">' + hit.map(o => `<span class="l${o.lvl || 0}">${esc(o.n)} ${esc(String(o.score))}${o.unit || ''}${o.p != null ? ` → ${Math.round(o.p * 100)} % ${esc(o.pL || '')}` : o.risk ? ` · ${esc(o.risk)}` : ''}</span>`).join(' · ') + '</div>';
}
// escalas pronósticas complementarias según contexto
function scalesHtml(m, b) {
  const M = patientModel(S.pt);
  const bv = baselineV(S.pt);
  const sc = prognosticScales(S.cur.v, S.pt, M, S.reg, bv), sb = prognosticScales(bv, S.pt, M, S.reg, bv);
  const pct = p => p == null ? '—' : p < 0.01 ? '< 1 %' : `${Math.round(p * 100)} %`;
  const lv = ['ok', 'warn', 'warn', 'crit'];
  const rows = [{ id: 'sofa', n: 'SOFA (estimado)', ctx: 'Paciente crítico (UCI)', score: m.sofa, unit: '/24', p: m.sofa >= 2 ? m.pSofa : null, pL: 'mortalidad hospitalaria', lvl: m.sofa >= 6 ? 3 : m.sofa >= 2 ? 2 : 0, detail: '', rec: sc.rec === 'sofa', b: b.sofa }]
    .concat(sc.list.map(o => { const q = sb.list.find(z => z.id === o.id); return Object.assign(o, { b: q ? q.score : '—' }); }))
    .filter(o => o.id !== 'pss' || sc.tox);
  const src = id => { const x = SCSRC[id] || (id === 'sofa' ? { a: MSRC.sofa.a, doi: MSRC.sofa.doi } : null); return x ? `<a class="src" href="https://doi.org/${x.doi}" target="_blank" rel="noopener" title="${esc(x.d || '')}">${esc(x.a)}</a>` : ''; };
  return `<h3 class="lbl" style="margin:16px 0 6px">Escalas pronósticas según el contexto del paciente</h3>
  <p class="kpnote">El índice por causa es comparativo. Estas escalas validadas entregan una probabilidad o una categoría de riesgo real para su población de origen; se calculan desde el monitor en t = ${nf(S.t, 1)} h. Se marca la más adecuada para este paciente.</p>
  <div class="kpwrap"><table class="mt sct"><thead><tr><th>Escala</th><th>Contexto de uso</th><th>Basal</th><th>Ahora</th><th>Riesgo asociado</th><th>Fuente</th></tr></thead><tbody>
  ${rows.map(o => `<tr class="${o.rec ? 'rec' : ''}"><th scope="row">${esc(o.n)}${o.rec ? ' <span class="recb">recomendada</span>' : ''}${o.detail ? `<div class="drv">${esc(o.detail)}</div>` : ''}</th>
    <td>${esc(o.ctx)}</td><td class="mono">${o.b}${o.unit || ''}</td><td class="mono ${lv[o.lvl] || ''}">${o.score}${o.unit || ''}</td>
    <td>${o.p != null ? `<b>${pct(o.p)}</b> ${esc(o.pL || '')}` : esc(o.risk ? 'riesgo ' + o.risk : '')}</td><td class="pu">${src(o.id)}</td></tr>`).join('')}
  </tbody></table></div>`;
}
function renderMort() {
  const el = $('#mort'); if (!el) return;
  const m = S.cur.mort || mortality(S.cur.v, {}, S.pt, patientModel(S.pt), [], null);
  const b = mortality(baselineV(S.pt), {}, S.pt, patientModel(S.pt), [], null);
  const ser = S.ser ? S.ser.mort : null;
  const peak = id => { if (!ser) return null; const a = ser[id]; let mx = 0, j = 0; for (let k = 0; k < a.length; k++) if (a[k] > mx) { mx = a[k]; j = k; } return [mx, S.ser.idxs[j] * DT]; };
  const X = x => Math.min(100, Math.log10(Math.max(1, x)) / Math.log10(300) * 100);
  const row = (n, now, bas, pk, drv, lf, tot) => `<tr class="${tot ? 'tot' : ''}"><th scope="row">${esc(n)}${drv ? `<div class="drv">${drv}</div>` : ''}</th>
    <td class="mono">×${rrFmt(bas)}</td>
    <td><div class="rrb"><i class="${rrCls(now)}" style="width:${X(now).toFixed(1)}%"></i><b class="bm" style="left:${X(bas).toFixed(1)}%"></b></div>${lf != null ? `<div class="lf" title="Fracción del efecto actual respaldada por coeficientes publicados o estimados en MIMIC-IV"><i style="width:${Math.round(lf * 100)}%"></i><span>${Math.round(lf * 100)} % con respaldo empírico</span></div>` : ''}</td>
    <td class="mono ${rrCls(now)}">×${rrFmt(now)}</td>
    <td class="mono">${pk ? `×${rrFmt(pk[0])}<div class="pu">a las ${nf(pk[1], 1)} h</div>` : '—'}</td></tr>`;
  const bc = Object.fromEntries(b.causes.map(c => [c.id, c.rr]));
  const pkT = peak('total');
  const ratio = m.total / b.total;
  const totDrv = [`SOFA estimado ${m.sofa}${m.sofa >= 2 ? ` (≈ ${Math.round(m.pSofa * 100)} % de mortalidad hospitalaria en cohortes de infección en UCI <a class="src" href="https://doi.org/${MSRC.sofa.doi}" target="_blank" rel="noopener">lit.</a>)` : ''}`, ratio >= 1.05 ? `×${rrFmt(ratio)} atribuible al régimen` : ratio <= 0.95 ? `el régimen reduce el riesgo a ×${nf(ratio, 2)} del basal` : 'sin cambio por el régimen'].join(' · ');
  const cn = $('#calnote');
  if (cn) { cn.hidden = !m.cal; if (m.cal) cn.innerHTML = `<b>Modo calibrado:</b> ${esc(m.cal.name)}. Todos los términos sin coeficiente propio se multiplican por γ = ${nf(m.cal.gamma, 2)}${m.cal.demo ? '. <b>Coeficientes de prueba</b>: el demo solo verifica que el cálculo funciona; no sirven para interpretar riesgos.' : '.'}${m.cal.descartados ? ` <b>Atención:</b> se descartaron ${m.cal.descartados} coeficiente(s) del archivo por no ser números; esos términos usan el valor de la literatura.` : ''}`; }
  const pRow = m.pCal != null ? `<tr class="tot"><th scope="row">Probabilidad de muerte ${m.cal.h === 'hosp' ? 'hospitalaria' : 'en ' + m.cal.h + ' h'} (calibrada)<div class="drv">Paciente de UCI con esta fisiología; la base es MIMIC-IV (EE. UU.)${m.cal.demo ? ' · valor de prueba' : ''}</div></th><td class="mono">${pct(b.pCal)}</td><td><div class="rrb"><i class="${rrCls(1 + m.pCal * 20)}" style="width:${Math.min(100, m.pCal * 100).toFixed(1)}%"></i><b class="bm" style="left:${Math.min(100, b.pCal * 100).toFixed(1)}%"></b></div></td><td class="mono">${pct(m.pCal)}</td><td class="mono">—</td></tr>` : '';
  el.innerHTML = `<div class="kpwrap"><table class="mt"><thead><tr><th>Causa</th><th>Basal del paciente</th><th>Escala (×1 a ×300)</th><th>Ahora (t = ${nf(S.t, 1)} h)</th><th>Máximo en el horizonte</th></tr></thead><tbody>
    ${pRow}
    ${row('Total ponderado', m.total, b.total, pkT, totDrv, null, 1)}
    ${m.causes.filter(c => c.id !== 'otras').map(c => row(c.n, c.rr, bc[c.id], peak(c.id), (c.dr.length ? drvHtml(c.dr) : '') + causeScale(c.id, m), c.rr > 1.05 ? c.litFrac : null)).join('')}
  </tbody></table></div>
  ${scalesHtml(m, b)}
  <details class="msrc"><summary>Fuentes de los coeficientes y supuestos</summary><ul>${Object.values(MSRC).map(s => `<li><b>${esc(s.a)}</b> · <a href="https://doi.org/${s.doi}" target="_blank" rel="noopener">doi:${esc(s.doi)}</a>${s.doi2 ? ` · <a href="https://doi.org/${s.doi2}" target="_blank" rel="noopener">doi:${esc(s.doi2)}</a>` : ''}<br>${esc(s.d)}</li>`).join('')}
  <li><b>Supuestos docentes («sup.»)</b>: pesos de antecedentes, componentes respiratorios, de coma, convulsiones, hemorragia, tiroides, calcio, magnesio, dolor y anafilaxia, puntos trombóticos tipo CHA₂DS₂-VASc y la ponderación del total por causa. Son los candidatos a reemplazar en el nivel 2 (regresión en MIMIC-IV/eICU) y en el nivel 3 (validación en cohorte local).</li></ul></details>`;
}

/* ---------- partición tisular ---------- */
const TYPN = { A: 'ácido', B: 'base', N: 'neutro' };
const VST = { ok: ['verificado', 'vok'], parc: ['pKa verificado · logP predicho', 'vparc'], pend: ['por confirmar', 'vpend'], M: ['macromolécula', 'vm'] };
function renderKp() {
  const el = $('#kp'); if (!el) return;
  const cs = S.sim ? S.sim.comps.filter(c => c.pb && c.lead !== false) : [];
  if (!cs.length) { el.innerHTML = '<div class="empty">Sin fármacos en el régimen.</div>'; return; }
  const cols = TIS.filter(t => t.id !== 'resto');
  const cell = v => { const x = clamp((Math.log10(Math.max(v, 0.01)) + 1.5) / 3.3, 0, 1); return `<td class="kc" style="--x:${Math.round(x * 55)}%"><span>${v >= 10 ? nf(v, 0) : v >= 1 ? nf(v, 1) : nf(v, 2)}</span></td>`; };
  el.innerHTML = `<div class="kpwrap"><table class="kpt"><thead><tr><th>Fármaco</th><th>Propiedades</th>${cols.map(t => `<th>${t.n}</th>`).join('')}<th>Vss modelo</th><th>Vss predicho</th><th>Vss observado</th><th>t½ modelo</th></tr></thead><tbody>${cs.map(c => {
    const ph = PHYS[c.D.id]; const pb = c.pb; const w = S.pt.w;
    const props = !ph ? 'ion (sin R&amp;R)' : ph.t === 'M' ? `confinado al líquido extracelular <span class="vs ${VST.M[1]}">${VST.M[0]}</span>` : `logP ${nf(ph.logP, 2)} · pKa ${ph.pKa >= 13 ? '—' : nf(ph.pKa, 2)} · ${TYPN[ph.t]} · B:P ${nf(ph.bp, 2)} · fu ${nf(1 - c.D.pb / 100, 2)} <span class="vs ${VST[ph.v][1]}">${VST[ph.v][0]}</span>${pb.kpMeth === 'schmitt' ? ` · Schmitt (log MA ${nf(ph.ma, 2)})` : pb.kpMeth === 'comb' ? ' · combinado' : ''}`;
    const t = Object.fromEntries(pb.tis.map(x => [x.id, x.Kp]));
    return `<tr><th scope="row"><span class="sw" style="background:${c.it.color}"></span>${esc(c.D.n)}</th><td class="pp">${props}</td>${cols.map(x => cell(t[x.id])).join('')}<td class="mono">${nf(pb.Vss / w, 2)}</td><td class="mono">${pb.vssRR != null ? nf(pb.vssRR, 2) : '—'}</td><td class="mono">${nf(c.D.vd, 2)}</td><td class="mono">${nf(c.thModel, 1)} h</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

/* ---------- receptores ---------- */
// afinidad de unión frente a potencia in vivo para los fármacos del régimen que tienen Ki publicada
function renderKi() {
  const el = $('#kitab'); if (!el) return;
  const rows = [];
  const vistos = {};
  S.reg.forEach(x => { const D = DB[x.id]; if (!D.ki || !KIPHI[D.id] || vistos[D.id]) return; vistos[D.id] = 1;   // un fármaco, todas sus líneas
    for (const T in D.ki) { const phi = KIPHI[D.id][T]; if (phi == null) continue;
      const c = S.sim && S.sim.comps.find(cc => cc.di === S.reg.indexOf(x) && cc.kind === 'p');
      const ce = c ? Math.max(0, (c.CEt || c.CE)[idxNow()]) * (c.fuR || 1) : 0;
      const nm = concNM(D, ce * clamp(1 - (D.pb || 0) / 100, 0.003, 1));
      const kd = D.ki[T] * phi, oc = nm != null ? nm / kd / (1 + nm / kd) : null;
      rows.push({ n: D.n, color: x.color, T, ki: D.ki[T], kd, phi, nm, oc }); } });
  if (!rows.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<table><thead><tr><th>Fármaco · diana</th><th>Ki (nM)</th><th>Kd aparente</th><th>φ</th><th>Libre (nM)</th><th>Ocupación</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td class="kin"><span class="sw" style="background:${r.color}"></span>${esc(r.n)} · ${esc(TG[r.T] ? TG[r.T].n : r.T)}</td>
      <td>${nf(r.ki, r.ki >= 100 ? 0 : 2)}</td><td>${nf(r.kd, r.kd >= 100 ? 0 : 2)}</td><td>${nf(r.phi, r.phi >= 10 ? 1 : 2)}</td>
      <td>${r.nm != null ? nf(r.nm, r.nm >= 100 ? 0 : 2) : '—'}</td><td>${r.oc != null ? Math.round(r.oc * 100) + ' %' : '—'}</td></tr>`).join('')}
  </tbody></table>
  <p>Ocupación calculada con la concentración libre en unidades molares sobre la Kd aparente. <b>φ = Kd aparente / Ki</b> es la razón entre la potencia observada in vivo y la afinidad de unión publicada: φ ≈ 1 significa que la potencia se explica por la afinidad; φ ≫ 1, que el fármaco necesita concentraciones muy superiores a su Ki (penetración limitada a la biofase o menor eficacia intrínseca); φ ≪ 1, lo contrario. Morfina (φ ≈ 16) y fentanilo (φ ≈ 0,2) tienen Ki casi idéntica en el receptor μ y difieren unas 100 veces en potencia: la diferencia no está en la afinidad.</p>`;
}
function renderReceptors() {
  const svg = $('#rec');
  const rows = Object.keys(S.cur.a).filter(T => Math.abs(S.cur.a[T]) > 0.015 || (S.cur.ct[T] || []).some(o => Math.abs(o.v) > 0.015)).sort((a, b) => Math.abs(S.cur.a[b]) - Math.abs(S.cur.a[a]));
  const txl = S.sim && S.sim.M && (S.sim.M.txEnt || []).length ? `<span style="--dc:#888">Tóxico (toxidrome)</span>` : '';
  $('#recleg').innerHTML = txl + S.reg.map(x => `<span style="--dc:${x.color}">${esc(DB[x.id].n)}</span>`).join('');
  renderKi();
  const W = Math.max(260, svg.parentElement.clientWidth - 28), rh = 40, top = 20;
  const H = top + Math.max(1, rows.length) * rh + 6;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
  const x0 = W / 2, half = W / 2 - 2;
  const X = v => x0 + v * half;
  let s = `<text x="0" y="11" font-size="10" fill="var(--ven)">◄ bloqueo / inhibición</text><text x="${W}" y="11" font-size="10" fill="var(--art)" text-anchor="end">activación ►</text>`;
  if (!rows.length) s += `<text x="${W / 2}" y="${top + 18}" font-size="12" fill="var(--faint)" text-anchor="middle">Sin dianas ocupadas en este momento</text>`;
  rows.forEach((T, r) => {
    const y = top + r * rh;
    const net = S.cur.a[T];
    // La etiqueta comparte la línea con el porcentaje, anclado a la derecha. Un nombre largo
    // («Neurotoxicidad por β-lactámico (antagonismo GABA-A)») se salía del SVG y se cortaba en
    // pantalla angosta. Se ajusta a lo que cabe —primero se suelta la familia, luego se recorta el
    // nombre— y el texto completo queda en el <title>, que el navegador muestra al apuntarlo.
    const nom = TG[T].n, fam = TG[T].f || '';
    const dispo = Math.max(70, W - 56);                       // 56 px reservados al porcentaje
    const an = (txt, px) => txt.length * px * 0.52;            // ancho aproximado por carácter
    let etq;
    if (an(nom, 12) + 4 + an(fam, 10) <= dispo) etq = `${esc(nom)} <tspan font-size="10" fill="var(--faint)">${esc(fam)}</tspan>`;
    else if (an(nom, 12) <= dispo) etq = esc(nom);
    else etq = esc(nom.slice(0, Math.max(8, Math.floor(dispo / (12 * 0.52)) - 1)).trimEnd()) + '…';
    s += `<text x="0" y="${y + 12}" font-size="12" fill="var(--ink)"><title>${esc(nom)}${fam ? ' · ' + esc(fam) : ''}</title>${etq}</text>`;
    s += `<text x="${W}" y="${y + 12}" font-size="11" font-family="IBM Plex Mono, ui-monospace, monospace" fill="${net >= 0 ? 'var(--art)' : 'var(--ven)'}" text-anchor="end">${net >= 0 ? '+' : '−'}${Math.round(Math.abs(net) * 100)} %</text>`;
    s += `<rect x="0" y="${y + 18}" width="${W}" height="12" rx="3" fill="var(--sunk)"/>`;
    [-0.5, 0.5].forEach(v => (s += `<line x1="${X(v)}" x2="${X(v)}" y1="${y + 18}" y2="${y + 30}" stroke="var(--line)" stroke-width=".8"/>`));
    let pp = 0, nn = 0;
    (S.cur.ct[T] || []).forEach(o => {
      const col = colorOf(o.di); const v = clamp(o.v, -1, 1);
      if (v >= 0) { s += `<rect x="${X(pp).toFixed(1)}" y="${y + 18}" width="${Math.max(0, X(pp + v) - X(pp)).toFixed(1)}" height="12" fill="${col}"/>`; pp += v; }
      else { s += `<rect x="${X(nn + v).toFixed(1)}" y="${y + 18}" width="${Math.max(0, X(nn) - X(nn + v)).toFixed(1)}" height="12" fill="${col}"/>`; nn += v; }
    });
    s += `<line x1="${x0}" x2="${x0}" y1="${y + 15}" y2="${y + 33}" stroke="var(--ink)" stroke-width="1.2"/>`;
  });
  svg.innerHTML = s;
}

/* ---------- arranque ---------- */
function loadPreset(i) {
  const p = PRESETS[i]; S.reg = []; S.uid = 1;
  p.reg.forEach((r, k) => S.reg.push(Object.assign(JSON.parse(JSON.stringify(r)), { uid: S.uid++, color: COLORS[k] })));
  S.pt = Object.assign(DEFPT(), JSON.parse(JSON.stringify(p.pt || {})));
  S.tdm = { id: null, by: {} }; S.pop = null; S.pkpd = null;
  if (S.ev) { S.ev = null; if (S.evalOn) { S.evalOn = false; $('#evalbtn').setAttribute('aria-pressed', false); $('#evalp').hidden = true; } }
  if (!S.pt.ecc) S.pt.ecc = DEFECC(); else S.pt.ecc = Object.assign(DEFECC(), S.pt.ecc);
  if (p.pop != null) { S.popOn = !!p.pop; $('#popbtn').setAttribute('aria-pressed', S.popOn); }
  if (p.pkpd) S.pkpd = { id: p.pkpd.id, mic: p.pkpd.mic, tgt: DB[p.pkpd.id].pkpd.tgt, pta: null };
  if (p.tdm) { S.tdm.id = p.tdm.id; S.tdm.by[p.tdm.id] = { obs: p.tdm.obs.map(([t, c]) => ({ t, c })), fit: null, hid: null, rec: null }; }
  S.H = p.H; S.t = p.t; S.sel = null; S.dist = 'all';
  $('#preset').value = String(i);   // la lista muestra siempre el escenario cargado (su primera opción es «Paciente libre»)
  obesSync('cond'); syncPatient(); renderLib(); recompute();
}
// «Paciente libre»: un adulto sano de referencia, sin fármacos ni antecedentes, para que el estudiante arme su propio caso.
// Deja todo como lo deja loadPreset al cargar un escenario, pero vacío; la lista de escenarios muestra esta opción.
function loadLibre() {
  S.reg = []; S.uid = 1; S.pt = DEFPT(); S.pt.ecc = DEFECC();
  S.tdm = { id: null, by: {} }; S.pop = null; S.pkpd = null;
  if (S.ev) { S.ev = null; if (S.evalOn) { S.evalOn = false; $('#evalbtn').setAttribute('aria-pressed', false); $('#evalp').hidden = true; } }
  S.H = 24; S.t = 0; S.sel = null; S.dist = 'all';
  $('#preset').value = '-1';
  obesSync('cond'); syncPatient(); renderLib(); recompute();
}
/* ---------- paciente ---------- */
// la edad en años y el estado (embarazo) derivan el grupo etario que usa la fisiología
function applyAge(k, v) {
  if (k === 'state') { S.pt.emb = v === 'emb'; }
  const g = ageGrp(S.pt);
  if (g === 'ped' && S.pt.w >= 50) { S.pt.w = 25; S.pt.h = 128; }
  if (g !== 'ped' && S.pt.w < 40) { S.pt.w = 70; S.pt.h = 172; }
  if (g === 'emb') { S.pt.sex = 'F'; if (S.pt.h > 175) S.pt.h = 160; if (!S.pt.trim) S.pt.trim = 3; }
  else delete S.pt.conds.embarazo;
  S.pt.age = g;
  $('#pt-sex').disabled = g === 'emb'; $('#pt-build').disabled = g === 'ped';
  $('#pt-w').value = S.pt.w; $('#pt-h').value = S.pt.h; $('#pt-sex').value = S.pt.sex; $('#pt-state').value = S.pt.emb ? 'emb' : 'std';
  $('#trimwrap').hidden = g !== 'emb';
  renderConds();
}
function syncPatient() {
  if (S.pt.yrs == null) S.pt.yrs = S.pt.age === 'ped' ? 9 : S.pt.age === 'mayor' ? 72 : 35;
  S.pt.emb = S.pt.age === 'emb' || !!S.pt.emb; S.pt.age = ageGrp(S.pt);
  if (S.pt.h == null) S.pt.h = S.pt.age === 'ped' ? 135 : S.pt.age === 'emb' ? 160 : 172; if (!S.pt.sex) S.pt.sex = S.pt.age === 'emb' ? 'F' : 'M'; if (!S.pt.build) S.pt.build = 'prom';
  ['w', 'h', 'sex', 'build', 'yrs', 'clcr', 'glu0', 'trim', 'CYP2D6', 'CYP2C19', 'CYP2C9', 'CYP3A4', ...PH2K].forEach(k => { const el = $('#pt-' + k); if (el) el.value = S.pt[k] != null ? S.pt[k] : (PH2K.includes(k) ? 'NM' : 3); });
  $('#pt-state').value = S.pt.emb ? 'emb' : 'std';
  $('#pt-sex').disabled = S.pt.age === 'emb'; $('#pt-build').disabled = S.pt.age === 'ped';
  renderBodyComp(); renderEcc(); renderVent();
  $('#trimwrap').hidden = S.pt.age !== 'emb';
  $('#kpmode').value = S.pt.kpMode || 'esc';
  $('#kpcomp').value = S.pt.kpComp || 'humana'; $('#kpmeth').value = S.pt.kpMeth || 'comb';
  setTisComp(S.pt.kpComp || 'humana'); setKpMethod(S.pt.kpMeth || 'comb');
  renderConds();
}
const PH2K = ['UGT1A1', 'UGT2B7', 'UGT1A9', 'SULT1A1', 'NAT2', 'OATP1B1', 'GSH'];
const ENZN = { CYP3A4: 'CYP3A4', CYP2D6: 'CYP2D6', CYP2C9: 'CYP2C9', CYP2C19: 'CYP2C19', CYP2E1: 'CYP2E1', CYP2B6: 'CYP2B6', UGT1A1: 'UGT1A1', UGT2B7: 'UGT2B7', UGT1A9: 'UGT1A', SULT1A1: 'SULT', NAT2: 'NAT2', OCT2: 'OCT2', BChE: 'butirilcolinesterasa', OATP1B1: 'OATP1B1', NET: 'recaptación neuronal', GSH: 'glutatión' };
// variables del paciente que los antecedentes ajustan solos (el campo de entrada no cambia; sí el valor efectivo)
const ADJN = { clcr: ['ClCr', 'mL/min', 0], alb: ['albúmina', 'g/dL', 1], glu0: ['glucemia basal', 'mg/dL', 0], hep: ['función hepática', '%', 0],
  qco: ['gasto cardíaco', '%', 0], qh: ['flujo hepático', '%', 0], vdHyd: ['Vd hidrofílicos', '%', 0], vdLip: ['Vd lipofílicos', '%', 0],
  ka: ['absorción oral', '%', 0], F: ['biodisponibilidad', '%', 0], chemo: ['respuesta al CO₂', '%', 0], gsh: ['glutatión', '%', 0] };
// v66: «referencia → efectivo» por antecedentes (idea tomada del panel de auditoría clínica de la v2 de GPT). Muestra, frente
// al mismo paciente sin antecedentes, qué cambian las condiciones activas en el modelo farmacocinético (ClCr, flujos, volúmenes…)
// y en el basal del monitor (FC, PAM, creatinina, K⁺…), para que cada cambio fisiológico de una condición quede a la vista.
// Son magnitudes simuladas, no mediciones.
const ADJ_MON = ['hr', 'map', 'co', 'rr', 'spo2', 'paco2', 'temp', 'glu', 'na', 'k', 'creat', 'bun', 'alb', 'inr', 'alt', 'bd', 'nh3', 'pltc', 'hb', 'lact', 'qtc', 'rass'];
function renderAdj(M) {
  const el = $('#ptadj'); if (!el) return;
  const ptRef = Object.assign(JSON.parse(JSON.stringify(S.pt)), { conds: {} });
  const ref = patientModel(ptRef);
  const fmt = (x, u, dp) => u === '%' ? Math.round(x * 100) + ' %' : nf(x, dp) + ' ' + u;
  const rows = [];
  for (const k in ADJN) {
    const [n, u, dp] = ADJN[k], a = ref[k], b = M[k];
    if (a == null || b == null || !isFinite(a) || !isFinite(b) || Math.abs(b - a) < (u === '%' ? 0.005 : Math.pow(10, -dp) / 2)) continue;
    rows.push({ g: 'pk', n, a: fmt(a, u, dp), b: fmt(b, u, dp) });
  }
  if (Object.keys(S.pt.conds || {}).length) {
    let va = null, vb = null; try { va = baselineV(ptRef); vb = baselineV(S.pt); } catch (e) { va = vb = null; }
    if (va && vb) for (const id of ADJ_MON) {
      const p = P.find(q => q.id === id); if (!p || !isFinite(va[id]) || !isFinite(vb[id])) continue;
      if (Math.abs(vb[id] - va[id]) < Math.max(Math.pow(10, -(p.dp || 0)) / 2, (p.sc || 1) * 0.012)) continue;
      rows.push({ g: 'mon', n: p.n, a: nf(va[id], p.dp) + ' ' + p.u, b: nf(vb[id], p.dp) + ' ' + p.u });
    }
  }
  if (!rows.length) { el.innerHTML = ''; return; }
  const line = r => `<span class="adj-row"><span>${esc(r.n)}</span><span class="mono">${esc(r.a)} → <b>${esc(r.b)}</b></span></span>`;
  const pk = rows.filter(r => r.g === 'pk'), mon = rows.filter(r => r.g === 'mon');
  el.innerHTML = `<details class="adj-audit"${S.adjOpen ? ' open' : ''}><summary>Ajustado por los antecedentes · ${rows.length} cambio${rows.length > 1 ? 's' : ''} frente al mismo paciente sin antecedentes</summary>`
    + (pk.length ? `<div class="adj-h">Lo que usa la farmacocinética</div>${pk.map(line).join('')}` : '')
    + (mon.length ? `<div class="adj-h">Basal del monitor, sin fármacos</div>${mon.map(line).join('')}` : '')
    + `<div class="adj-note">Magnitudes simuladas por el modelo, no mediciones ni estimaciones diagnósticas.</div></details>`;
  const d = el.querySelector('details'); if (d) d.addEventListener('toggle', () => { S.adjOpen = d.open; });
}
function renderEnz() {
  const a = enzymeActivity(S.pt);
  $('#enzact').innerHTML = 'Actividad efectiva (fenotipo × antecedentes, sin interacciones): ' + Object.keys(ENZN).map(k => { const v = Math.round(a[k] * 100); return `<span class="${v < 80 ? 'lo' : v > 125 ? 'hi' : ''}">${ENZN[k]} ${v} %</span>`; }).join(' · ');
}
function renderBodyComp() {
  renderEnz();
  const b = bodyComp(S.pt); const f = (x, d = 1) => nf(x, d);
  const cat = b.bmi < 18.5 ? 'bajo peso' : b.bmi < 25 ? 'normal' : b.bmi < 30 ? 'sobrepeso' : b.bmi < 35 ? 'obesidad tipo 1' : b.bmi < 40 ? 'obesidad tipo 2' : 'obesidad tipo 3';
  $('#bodyc').innerHTML = b.on
    ? `IMC <b>${f(b.bmi)}</b> (${cat}) · SC ${f(b.bsa, 2)} m² · masa libre de grasa <b>${f(b.ffm, 0)} kg</b> · grasa <b>${Math.round(b.fatPct * 100)} %</b> · músculo ${f(b.vol.musculo, 0)} kg · gasto cardíaco ${f(b.co / 60, 1)} L/min`
    : `IMC ${f(b.bmi)} · SC ${f(b.bsa, 2)} m². En pediatría la composición corporal se escala en proporción al peso (las ecuaciones de masa magra son de adultos).`;
}
function renderConds() {
  const ids = Object.keys(S.pt.conds);
  $('#condact').innerHTML = ids.length ? ids.map(id => `<button type="button" class="chip on" data-off="${id}" aria-label="Quitar ${esc(CB[id].n)}">${esc(condLabel(id))} ×</button>`).join('') : '<span class="hint">Sin antecedentes: sujeto sano.</span>';
  $('#condgrp').innerHTML = Object.entries(CGROUPS).map(([g, gn]) => {
    const cs = CONDS.filter(c => c.g === g); const n = cs.filter(c => S.pt.conds[c.id]).length;
    return `<details ${S.openG === g ? 'open' : ''} data-g="${g}"><summary>${gn}${n ? ` <span class="cnt">${n}</span>` : ''}</summary>${cs.map(c => {
      const on = S.pt.conds[c.id];
      let ctl = '';
      if (on) {
        if (Object.keys(c.st).length > 1) ctl += `<select id="cs-${c.id}" data-cs="${c.id}" aria-label="Estado de ${esc(c.n)}">${Object.entries(c.st).map(([k, l]) => `<option value="${k}" ${on.st === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
        if (c.pain) ctl += `<select id="cl-${c.id}" data-cl="${c.id}" aria-label="Zona del dolor">${Object.entries(PAIN_LOC).map(([k, l]) => `<option value="${k}" ${(on.loc || 'lumbar') === k ? 'selected' : ''}>${l}</option>`).join('')}</select><label class="eva">EVA <input id="ce-${c.id}" type="range" min="0" max="10" step="1" value="${on.eva != null ? on.eva : 6}" data-ce="${c.id}"><span class="mono">${on.eva != null ? on.eva : 6}</span></label>`;
        if (c.allergen) ctl += `<select id="ca-${c.id}" data-ca="${c.id}" aria-label="Alérgeno">${Object.entries(ALLERGEN).map(([k, l]) => `<option value="${k}" ${(on.allergen || 'blac') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
      }
      // v71: procedencia de la condición, visible junto al antecedente igual que el nivel de evidencia en las
      // tarjetas de fármaco. El tipo de respaldo es lo que importa: separa el dato medido del supuesto calibrado.
      const sr = typeof CSRC !== 'undefined' ? CSRC[c.id] : null;
      const TN = { pub: ['valor publicado', 'sp-pub'], clas: ['criterio de clasificación', 'sp-clas'], cal: ['calibración del modelo', 'sp-cal'] };
      const pr = sr && TN[sr.t] ? `<details class="csrc"><summary><span class="sp ${TN[sr.t][1]}">${TN[sr.t][0]}</span></summary><p>${esc(sr.s)}</p></details>` : '';
      return `<div class="cond ${on ? 'on' : ''}"><button type="button" class="ctog" data-tog="${c.id}" aria-pressed="${!!on}">${esc(c.n)}</button>${ctl ? `<div class="cctl">${ctl}</div>` : ''}${pr}</div>`;
    }).join('')}</details>`;
  }).join('');
}
// contextura «obesidad tipo 1–3» ⇄ antecedente «Obesidad» ⇄ IMC: el peso se ajusta al IMC de la clase elegida y viceversa
function obesSync(src) {
  if (S.pt.age === 'ped') return;
  const h2 = Math.pow((S.pt.h || 172) / 100, 2), bmi = () => S.pt.w / h2;
  const setW = k => { const [lo, hi, tg] = BUILD[k].bmi; if (bmi() < lo || bmi() >= hi) { S.pt.w = Math.round(tg * h2); $('#pt-w').value = S.pt.w; } };
  const isOb = k => !!(BUILD[k] && BUILD[k].bmi);
  if (src === 'cond') {
    const o = S.pt.conds.obes;
    if (o) { const k = Object.keys(BUILD).find(b => BUILD[b].st === o.st); S.pt.build = k; setW(k); }
    else if (isOb(S.pt.build)) S.pt.build = 'prom';
  } else if (src === 'build') {
    if (isOb(S.pt.build)) { setW(S.pt.build); S.pt.conds.obes = Object.assign(S.pt.conds.obes || {}, { st: BUILD[S.pt.build].st }); }
    else delete S.pt.conds.obes;
  } else if (isOb(S.pt.build) || S.pt.conds.obes) { // cambió peso o talla
    const k = obClass(bmi());
    if (k) { S.pt.build = k; S.pt.conds.obes = Object.assign(S.pt.conds.obes || {}, { st: BUILD[k].st }); }
    else { S.pt.build = 'prom'; delete S.pt.conds.obes; }
  }
  $('#pt-build').value = S.pt.build;
}
function patientChanged() { usoEscenario(); obesSync('cond'); renderConds(); renderBodyComp(); recompute(); }
function init() {
  // La página se inserta en un documento que no declara idioma: sin esto el lector de pantalla leería el español
  // con fonética inglesa. Se fija desde aquí porque la plantilla es un fragmento y no incluye la etiqueta html.
  try { if (!document.documentElement.lang) document.documentElement.lang = 'es'; } catch (e) { }
  evalLogLoad(); evalCursoLoad();
  initCref();
  $('#body').innerHTML = bodySVG(S.view);
  // 114 escenarios en una lista plana no se navegan: se agrupan por tema, en el orden en que aparecen
  // cada tema reúne todos sus escenarios aunque no estén seguidos en la lista; el orden de los temas es el de su
  // primera aparición, para no alterar la progresión didáctica con la que están escritos
  const grupos = [], porTema = {};
  PRESETS.forEach((p, i) => {
    const g = p.g || 'Otros';
    if (!porTema[g]) { porTema[g] = { g, items: [] }; grupos.push(porTema[g]); }
    porTema[g].items.push([i, p.n]);
  });
  $('#preset').innerHTML = '<optgroup label="Comenzar"><option value="-1">Paciente libre: adulto sano, sin fármacos</option></optgroup>' + grupos.map(o =>
    `<optgroup label="${esc(o.g)}">${o.items.map(([i, n]) => `<option value="${i}">${esc(n)}</option>`).join('')}</optgroup>`).join('');
  $('#layers').innerHTML = LAYERS.map(([k, n]) => `<button type="button" class="chip" data-l="${k}" aria-pressed="${!!S.layers[k]}">${n}</button>`).join('');
  renderAnatBar();
  $('#pt-trim').innerHTML = Object.entries(TRIM).map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  $('#pt-build').innerHTML = Object.entries(BUILD).map(([k, b]) => `<option value="${k}">${b.n}</option>`).join('');
  ['w', 'h', 'sex', 'build', 'yrs', 'state', 'clcr', 'glu0', 'trim', 'CYP2D6', 'CYP2C19', 'CYP2C9', 'CYP3A4', ...PH2K].forEach(k => {
    const el = $('#pt-' + k);
    el.addEventListener('change', () => {
      const v = el.tagName === 'SELECT' ? el.value : parseFloat(el.value);
      if (el.tagName !== 'SELECT' && !(v > 0)) return;
      S.pt[k] = v;
      if (k === 'trim') S.pt.trim = +v;
      if (k === 'yrs' || k === 'state') applyAge(k, v);
      if (k === 'build') obesSync('build'); else if (k === 'w' || k === 'h') obesSync('w');
      if (k === 'build' || k === 'w' || k === 'h') renderConds();
      renderBodyComp(); recompute();
    });
  });
  const cg = $('#conds');
  cg.addEventListener('click', e => {
    const t = e.target.closest('[data-tog]'); const off = e.target.closest('[data-off]');
    if (t) { const id = t.dataset.tog; S.openG = CB[id].g; if (S.pt.conds[id]) delete S.pt.conds[id]; else { USO.marcar('condicion', id); const c = CB[id]; S.pt.conds[id] = { st: Object.keys(c.st)[0] }; if (c.pain) { S.pt.conds[id].loc = 'lumbar'; S.pt.conds[id].eva = 6; } if (c.allergen) S.pt.conds[id].allergen = 'blac'; if (c.preg && S.pt.age !== 'emb') { S.pt.age = 'emb'; S.pt.trim = 3; syncPatient(); } } patientChanged(); }
    else if (off) { delete S.pt.conds[off.dataset.off]; patientChanged(); }
  });
  cg.addEventListener('toggle', e => { const d = e.target; if (d.tagName === 'DETAILS' && d.open) S.openG = d.dataset.g; }, true);
  cg.addEventListener('change', e => {
    const el = e.target; const ds = el.dataset;
    if (ds.cs) S.pt.conds[ds.cs].st = el.value; else if (ds.cl) S.pt.conds[ds.cl].loc = el.value; else if (ds.ca) S.pt.conds[ds.ca].allergen = el.value; else if (ds.ce) S.pt.conds[ds.ce].eva = +el.value; else return;
    patientChanged();
  });
  cg.addEventListener('input', e => { const el = e.target; if (el.dataset.ce) el.nextElementSibling.textContent = el.value; });
  $('#distsel').addEventListener('change', e => { S.dist = e.target.value; renderBody(); });
  $('#pktis').innerHTML = `<option value="none">Sin curva tisular</option>` + TIS.map(t => `<option value="${t.id}" ${t.id === S.tis ? 'selected' : ''}>${t.n}</option>`).join('');
  $('#pktis').addEventListener('change', e => { S.tis = e.target.value; renderPK(); });
  $('#spd').addEventListener('change', e => { S.spd = +e.target.value; });
  // arrastrar sobre cualquier curva de concentración mueve el tiempo de la simulación
  (() => {
    let drag = false, raf0 = 0;
    const tFromX = clientX => {
      const svg = $('#pk .pkchart'); if (!svg) return S.t;
      const r = svg.getBoundingClientRect(), W = +$('#pk').dataset.w || 800, ml = 52, mr = 10;
      const vx = (clientX - r.left) / Math.max(1, r.width) * W;
      return clamp((vx - ml) / Math.max(1, W - ml - mr) * S.H, 0, S.H);
    };
    const move = e => {
      if (!drag) return;
      S.t = tFromX(e.clientX);
      cancelAnimationFrame(raf0); raf0 = requestAnimationFrame(renderAll);
      e.preventDefault();
    };
    const end = () => { if (!drag) return; drag = false; S.scrub = false; document.body.classList.remove('scrubbing'); };
    $('#pk').addEventListener('pointerdown', e => {
      if (!e.target.closest('.pkchart')) return;
      drag = true; S.scrub = true; document.body.classList.add('scrubbing');
      if (S.playing) { S.playing = false; $('#play').textContent = 'Reproducir'; }
      S.t = tFromX(e.clientX); renderAll(); e.preventDefault();
    });
    // los oyentes viven en la ventana: el gesto sobrevive aunque el gráfico se redibuje a mitad de camino
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
  })();
  $('#popbtn').addEventListener('click', e => { S.popOn = !S.popOn; e.currentTarget.setAttribute('aria-pressed', S.popOn); runPop(); renderPK(); });
  $('#popn').addEventListener('change', e => { S.popN = +e.target.value; runPop(); });
  $('#tdm').addEventListener('click', tdmClick);
  ['#pt-ecc', '#pt-ecmo', '#pt-eccdose', '#pt-eccivl'].forEach(k => $(k).addEventListener('change', eccChanged));
  ['#pt-vent', '#pt-fio2', '#pt-vmrr', '#pt-vmvt'].forEach(k => $(k).addEventListener('change', ventChanged));
  $('#evalbox').addEventListener('click', evalClick);
  $('#evalbox').addEventListener('input', e => { if (e.target.id === 'ev-who') S.evWho = e.target.value; });
  $('#evalbtn').addEventListener('click', e => { S.evalOn = !S.evalOn; e.currentTarget.setAttribute('aria-pressed', S.evalOn); if (S.evalOn && !S.ev) evalNew(''); else renderEval(); if (S.evalOn) $('#evalp').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $('#pkpd').addEventListener('click', pkpdClick); $('#pkpd').addEventListener('change', pkpdChange);
  $('#tdm').addEventListener('change', e => { if (e.target.id === 'tdm-drug') { tdmRead(); S.tdm.id = e.target.value; renderTDM(); renderPK(); } else if (e.target.dataset.tdmT != null || e.target.dataset.tdmC != null) { const o = tdmRead(); if (o) { o.st.fit = null; o.st.rec = null; } renderTDM(); renderPK(); } });
  $('#ptsum').addEventListener('click', e => { const b = e.target.closest('[data-uneta]'); if (!b) return; const id = b.dataset.uneta; delete S.pt.eta[id]; if (S.pt.etaPost) delete S.pt.etaPost[id]; if (!Object.keys(S.pt.eta).length) { delete S.pt.eta; delete S.pt.etaPost; } recompute(); });
  $('#kpmode').addEventListener('change', e => { KPMODE = S.pt.kpMode = e.target.value; recompute(); });
  $('#kpcomp').addEventListener('change', e => { S.pt.kpComp = e.target.value; setTisComp(e.target.value); recompute(); });
  $('#kpmeth').addEventListener('change', e => { S.pt.kpMeth = e.target.value; setKpMethod(e.target.value); recompute(); });
  $('#calmode').addEventListener('change', e => {
    if (e.target.value === 'lit') { setCal(null); recompute(); }
    else if (e.target.value === 'demo') { setCal(CAL_DEMO); recompute(); }
    else $('#calfile').click();
  });
  $('#calfile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) { $('#calmode').value = CAL ? (CAL === CAL_DEMO ? 'demo' : 'file') : 'lit'; return; }
    try { setCal(calFromJSON(JSON.parse(await f.text()))); recompute(); }
    catch (err) { $('#calmode').value = CAL ? (CAL === CAL_DEMO ? 'demo' : 'file') : 'lit'; const cn = $('#calnote'); cn.hidden = false; cn.textContent = 'No se pudo leer el archivo de coeficientes: ' + err.message; }
    e.target.value = '';
  });
  $('#preset').addEventListener('change', e => { const v = +e.target.value; if (v < 0) loadLibre(); else loadPreset(v); });
  $('#q').addEventListener('input', e => { S.q = e.target.value; renderLib(); });
  $('#grp').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { S.grp = b.dataset.g; renderLib(); } });
  $('#lib').addEventListener('click', e => { const b = e.target.closest('.drug'); if (b && b.getAttribute('aria-disabled') !== 'true') addDrug(b.dataset.id); });
  $('#regs').addEventListener('input', onRegInput);
  $('#regs').addEventListener('change', onRegChange);
  $('#regs').addEventListener('click', e => { const b = e.target.closest('[data-act=rm]'); if (!b) return; const uid = +b.closest('.rc').dataset.uid; S.reg = S.reg.filter(r => r.uid !== uid); renderLib(); recompute(); });
  $('#layers').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (!b) return; const k = b.dataset.l; S.layers[k] = S.layers[k] ? 0 : 1; b.setAttribute('aria-pressed', !!S.layers[k]); renderBody(); });
  $('#vbtns').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setView(b.dataset.v); });
  $('#rgnsel').addEventListener('change', e => setRegion(e.target.value));
  $('#structsel').addEventListener('change', e => { const v = e.target.value; if (v) focusStruct(v); else { S.sel = null; renderBody(); } });
  $('#body').addEventListener('click', e => { const o = e.target.closest('.org'); if (!o) return; S.sel = S.sel === o.dataset.o ? null : o.dataset.o; renderBody(); renderMonitor(); });
  $('#insp').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; S.sel = b.dataset.o || null; renderBody(); renderMonitor(); });
  $('#alerts').addEventListener('click', e => {
    const s = e.target.closest('details.allater > summary');
    if (s) { S.alOpen = !s.parentElement.open; return; }   // el evento llega antes de que cambie 'open'
    const b = e.target.closest('[data-goto]'); if (b) { S.t = +b.dataset.goto; renderAll(); }
  });
  $('#tslider').addEventListener('input', e => { S.t = +e.target.value; renderAll(); });
  $('#horizon').addEventListener('change', e => { S.H = +e.target.value; recompute(); });
  $('#play').addEventListener('click', togglePlay);
  $('#peak').addEventListener('click', goPeak);
  let rw = 0; new ResizeObserver(() => { const w = $('#pk').clientWidth; if (Math.abs(w - rw) > 8) { rw = w; renderPK(); renderReceptors(); } }).observe(document.body);
  loadPreset(0);
  // uso previsto: se muestra al abrir por primera vez cada versión, y siempre desde el enlace del encabezado
  const dlg = $('#uso'), USOK = 'sfh.usoPrevisto.' + APP_VER;
  if ($('#appver')) $('#appver').textContent = 'v' + APP_VER;
  // tema claro/oscuro: sin elección guardada sigue al sistema; al elegir, se recuerda y se respeta en adelante.
  // La clave se guarda también en localStorage porque el guion del encabezado la lee antes del primer pintado.
  const TEMAK = 'sfh.tema';
  const temaBtns = Array.prototype.slice.call(document.querySelectorAll('.tema-btn'));
  const temaSistema = () => (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'oscuro' : 'claro';
  const temaElegido = () => { const t = stGet(TEMAK); return (t === 'claro' || t === 'oscuro') ? t : null; };
  const temaActual = () => temaElegido() || temaSistema();
  const pintaTema = () => {
    const osc = temaActual() === 'oscuro';
    document.documentElement.dataset.theme = osc ? 'dark' : 'light';
    temaBtns.forEach(b => {
      const txt = osc ? 'Cambiar al tema claro' : 'Cambiar al tema oscuro';
      b.setAttribute('aria-label', txt); b.title = txt;
      // en oscuro se ofrece el sol, en claro la luna. En SVG hay que tocar el atributo: la propiedad .hidden
      // solo existe en HTMLElement, así que asignarla no oculta nada.
      const ver = (el, on) => { if (el) { if (on) el.removeAttribute('hidden'); else el.setAttribute('hidden', ''); } };
      ver(b.querySelector('.t-sol'), osc);
      ver(b.querySelector('.t-luna'), !osc);
    });
  };
  temaBtns.forEach(b => b.addEventListener('click', () => {
    const nuevo = temaActual() === 'oscuro' ? 'claro' : 'oscuro';
    stSet(TEMAK, nuevo);
    try { localStorage.setItem(TEMAK, nuevo); } catch (e) { }
    pintaTema();
  }));
  // mientras no se haya elegido, el sistema manda; y si otra ventana cambia el tema, esta lo sigue
  try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!temaElegido()) pintaTema(); }); } catch (e) { }
  window.addEventListener('storage', e => { if (!e || e.key === TEMAK) pintaTema(); });
  pintaTema();

  // portada de inicio (marca CHARLIE): se muestra al abrir salvo que se haya pedido no hacerlo; el logo del encabezado la
  // vuelve a abrir. Es una franja de la página y no un diálogo, así que nunca bloquea la estación de trabajo.
  const PORTK = 'sfh.portada.oculta', pt = $('#portada');
  if (pt) {
    const portada = on => { pt.hidden = !on; document.body.classList.toggle('con-portada', on); };
    if ($('#portada-ver')) $('#portada-ver').textContent = 'v' + APP_VER;
    const no = $('#portada-no'); no.checked = !!stGet(PORTK);
    no.addEventListener('change', () => no.checked ? stSet(PORTK, '1') : stDel(PORTK));
    $('#portada-abrir').addEventListener('click', () => { portada(true); pt.scrollIntoView({ block: 'start' }); });
    pt.addEventListener('click', ev => {
      const b = ev.target.closest('[data-portada]'); if (!b) return;
      portada(false);
      const resalta = el => { el.classList.remove('resalta'); void el.offsetWidth; el.classList.add('resalta'); setTimeout(() => el.classList.remove('resalta'), 1700); };
      if (b.dataset.portada === 'escenarios') {
        // lleva a la lista de escenarios y la despliega (showPicker existe en Chromium y Electron; si no, queda enfocada y resaltada)
        const sel = $('#preset'); sel.scrollIntoView({ block: 'center' }); sel.focus(); resalta(sel);
        try { sel.showPicker(); } catch (e) { /* sin showPicker: basta el foco y el resalte */ }
      } else if (b.dataset.portada === 'libre') {
        loadLibre(); window.scrollTo(0, 0); resalta($('#preset'));
      } else if (b.dataset.portada === 'evaluacion') {
        if ($('#evalbtn').getAttribute('aria-pressed') !== 'true') $('#evalbtn').click();
        resalta($('#evalp'));
      }
    });
    portada(!stGet(PORTK));
  }
  renderOtros();
  renderTablas();
  $('#tbsel').addEventListener('click', ev => {
    const b = ev.target.closest('[data-vista]'); if (!b) return;
    S.tb.vista = b.dataset.vista; S.tb.sel = null; S.tb.q = ''; S.tb.todo = false; renderTablas();
  });
  $('#tablasp').addEventListener('click', ev => {
    const par = ev.target.closest('[data-par]'), ix = ev.target.closest('[data-ix]');
    const f = ev.target.closest('[data-tbf]'), g = ev.target.closest('[data-tbg]'), c = ev.target.closest('[data-tbc]'), td = ev.target.closest('[data-tbtodo]');
    if (par) { S.tb.sel = S.tb.sel === par.dataset.par ? null : par.dataset.par; }
    else if (ix) { S.tb.sel = S.tb.sel === ix.dataset.ix ? null : ix.dataset.ix; }
    else if (f) { S.tb.filtro = f.dataset.tbf; S.tb.sel = null; }
    else if (g) { S.tb.grav = g.dataset.tbg; S.tb.sel = null; }
    else if (c) { S.tb.cond = c.dataset.tbc; S.tb.sel = null; }
    else if (td) { S.tb.todo = td.dataset.tbtodo === '1'; }
    else return;
    renderTablas();
  });
  $('#tablasp').addEventListener('change', ev => {
    const b = ev.target.closest('[data-tb]'); if (!b) return;
    S.tb[b.dataset.tb] = b.value; if (b.dataset.tb !== 'q') S.tb.sel = null; renderTablas();
  });
  $('#tablasp').addEventListener('input', ev => {
    const b = ev.target.closest('[data-tb=q]'); if (!b) return;
    S.tb.q = b.value; renderTablas();
    const n = $('#tb-q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  });
  $('#otros').addEventListener('click', ev => {
    const b = ev.target.closest('[data-otro]'); if (!b) return;
    const id = b.dataset.otro, i = S.otros.indexOf(id);
    if (i < 0) S.otros.push(id); else S.otros.splice(i, 1);
    renderOtros(); recompute();
  });
  repIniciar();
  selloPintar();
  usoIniciar();
  ctaIniciar();
  document.addEventListener('click', ev => { const b = ev.target.closest('[data-uso]'); if (b) { ev.preventDefault(); usoAccion(b.dataset.uso); } });
  if (dlg && dlg.showModal) {
    $('#usobtn').addEventListener('click', () => dlg.showModal());
    dlg.addEventListener('close', () => stSet(USOK, '1'));
    if (!stGet(USOK)) dlg.showModal();
  }
}
if (typeof document !== 'undefined') init();
