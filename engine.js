'use strict';
/* =====================================================================================
   engine.js es desde v58 el FUENTE del motor. Hasta v57 se generaba desde catorce módulos en src/,
   que no se conservaron entre sesiones; las cabeceras «===== nombre =====» marcan dónde empezaba cada uno.
   La página lo embebe entero (val/build.py) y los arneses de prueba evalúan el archivo completo.
   Pruebas: node val/qc.js · python3 -I val/lit.py · node val/test_cascadas.js
   ===================================================================================== */
/* ===== Constantes, dianas y parámetros clínicos =====
   Unidades, vías de administración, grupos, la tabla de dianas (receptores, enzimas y canales) con los
   efectos que cada una mueve, y la lista de parámetros clínicos que el modelo sigue. */
/* ===================== CONSTANTES ===================== */
// Paso de integración. A 0,05 h (3 min) el bolo rápido y el pico de la lesión hepática no quedaban resueltos:
// el lactato cambiaba un 42 % según el paso. A 0,025 h el error cae a la décima parte y el coste es despreciable.
const DT = 0.025;               // h
const LN2 = Math.LN2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pos = x => (x > 0 ? x : 0);
const neg = x => (x < 0 ? -x : 0);

const PH = {
  CYP2D6: { PM: 0.05, IM: 0.45, NM: 1, UM: 2.2 },
  CYP2C19: { PM: 0.1, IM: 0.55, NM: 1, UM: 1.6 },
  CYP2C9: { PM: 0.3, IM: 0.65, NM: 1, UM: 1 },
  CYP3A4: { PM: 0.3, IM: 0.6, NM: 1, UM: 2 },
  // Fase II (v10). PM/IM/NM/UM = actividad baja / reducida / normal / alta (inducida o por número de copias).
  UGT1A1: { PM: 0.3, IM: 0.65, NM: 1, UM: 1.8 },    // PM ≈ UGT1A1*28/*28 (síndrome de Gilbert): ~30 % de actividad
  UGT2B7: { PM: 0.5, IM: 0.75, NM: 1, UM: 1.5 },    // PM ≈ inhibición (p. ej. ácido valproico)
  UGT1A9: { PM: 0.5, IM: 0.75, NM: 1, UM: 1.5 },    // grupo UGT1A4/1A6/1A9
  SULT1A1: { PM: 0.5, IM: 0.75, NM: 1, UM: 1.4 },   // grupo SULT1A1/1A3; UM ≈ duplicación del gen
  NAT2: { PM: 0.25, IM: 0.55, NM: 1 },              // acetilador lento / intermedio / rápido
  OATP1B1: { PM: 0.4, IM: 0.7, NM: 1 }             // v65. SLCO1B1 521T>C: TC reducido, CC muy reducido (captación hepática de estatinas)
};
const PH2 = { UGT1A1: 1, UGT2B7: 1, UGT1A9: 1, SULT1A1: 1, NAT2: 1 };
// glutatión hepático (reserva para conjugar NAPQI y otros electrófilos): normal, reducido, depleción grave
const GSHL = { NM: 1, IM: 0.6, PM: 0.3 };
const CHILD = { A: 1, B: 0.6, C: 0.35 };
const PATHN = {
  OATP1B1: 'captación hepática por OATP1B1 (SLCO1B1)', BChE: 'butirilcolinesterasa plasmática', renal: 'excreción renal', OCT2: 'secreción tubular (OCT2/MATE1)', CYP3A4: 'CYP3A4', CYP2D6: 'CYP2D6',
  CYP2C19: 'CYP2C19', CYP2C9: 'CYP2C9', CYP2E1: 'CYP2E1', CYP2B6: 'CYP2B6', hep: 'metabolismo hepático no-CYP (UGT/esterasas)',
  ecc: 'depuración extracorpórea', plasma: 'otras vías (esterasas plasmáticas, captación tisular)', NET: 'recaptación neuronal (NET)',
  UGT1A1: 'UGT1A1 (glucuronidación)', UGT2B7: 'UGT2B7 (glucuronidación)', UGT1A9: 'UGT1A4/1A6/1A9 (glucuronidación)', SULT1A1: 'SULT1A1/1A3 (sulfatación)', NAT2: 'NAT2 (acetilación)'
};
const ROUTES = { oral: 'VO', sc: 'SC', im: 'IM', inh: 'Inhalada', insp: 'Inhalatoria (vaporizador)', iv: 'EV bolo', ivc: 'EV infusión corta', inf: 'EV infusión continua' };
const ABSORB = { oral: 1, sc: 1, im: 1, inh: 1 };
// Vías en que la «dosis» no es una masa sino una velocidad (infusión) o una fracción fijada en el
// vaporizador (anestésico inhalado). No admiten las identidades de dosis repetida —superposición,
// AUC∞ de una dosis— porque no hay dosis que repetir: las auditorías las excluyen por aquí.
const CONTINUO = { inf: 1, insp: 1 };
const INF = {
  ugkgmin: (v, w) => v * w * 60, mgkgh: (v, w) => v * w, ugkgh: (v, w) => v * w,
  uikgh: (v, w) => v * w, uih: v => v, mUImin: v => v * 60 / 1000,
  // velocidades en cantidad absoluta por hora, en la misma unidad que la dosis de la ficha
  gh: v => v, mgh: v => v, ugh2: v => v, meqh: v => v
};
const GROUPS = {
  an: 'Analgesia y antiinflamatorios', op: 'Opioides', cv: 'Cardiovascular', va: 'Vasoactivos',
  at: 'Antitrombóticos', en: 'Endocrino y metabólico', el: 'Electrolitos', ai: 'Antiinfecciosos',
  rd: 'Respiratorio y digestivo', se: 'Sedación y anestesia', ne: 'Anticonvulsivantes', ps: 'Psicofármacos', ob: 'Obstetricia',
  tx: 'Antídotos y antagonistas'
};

/* ===================== DIANAS (receptores, enzimas, canales) =====================
   up: efecto por unidad de activación (+1); dn: efecto por unidad de bloqueo/inhibición (−1).
   Claves "frac" (hr, contr, svr, pre, rr, vt, motil, hgp, gfr, diur, gluF) = fracción de cambio; resto = unidades del parámetro. */
const TG = {
  MOR: { n: 'μ-opioide (MOR)', f: 'GPCR Gi/o', up: { rr: -0.5, vt: -0.08, rass: -2.6, analg: 95, pupil: -2.0, motil: -0.55, nausea: 40, hr: -0.1, temp: -0.3, diur: -0.15, rigid: 10 }, dn: { analg: -5 } },
  VPAUREA: { n: 'Inhibición del ciclo de la urea (metabolitos del valproato)', f: 'Mitocondria', up: { nh3: 60, rass: -0.6, lact: 0.5, nausea: 20 } },
  HIST: { n: 'Liberación de histamina', f: 'Mastocito', up: { histR: 85, svr: -0.18, bronch: -12, hr: 0.06, nausea: 5 } },
  SERT: { n: 'SERT (recaptación 5-HT)', f: 'Transportador', dn: { anx: -10, sero: 45, nausea: 18, plt: -25, na: -2.5, tremor: 10, motil: 0.1, rass: 0.3, pupil: 0.4, seiz: -8 } },
  NET: { n: 'NET (recaptación NA)', f: 'Transportador', dn: { hr: 0.08, svr: 0.07, analg: 12, pupil: 0.6, tremor: 6, seiz: -5, rass: 0.4, diur: -0.05 } },
  HT2A: { n: '5-HT2A', f: 'GPCR Gq', up: { anx: 12, percep: 90, pupil: 1.6, hr: 0.12, svr: 0.08, temp: 0.4, nausea: 25, rass: 1.0, sero: 15 }, dn: { rass: -0.6, svr: -0.03, eps: -12 } },
  HT1A: { n: '5-HT1A', f: 'GPCR Gi', up: { sero: 12, temp: -0.2, rass: -0.2 } },
  HT3: { n: '5-HT3', f: 'Canal iónico', dn: { nausea: -55, motil: -0.25 } },
  D2: { n: 'Dopamina D2', f: 'GPCR Gi', dn: { eps: 70, nausea: -40, rass: -0.9, percep: -20, temp: 0.2, rigid: 5 } },
  H1: { n: 'Histamina H1', f: 'GPCR Gq', dn: { anx: -8, rass: -1.9, nausea: -15, eps: -5 } },
  M: { n: 'Muscarínicos M1–M3', f: 'GPCR Gq/Gi', up: { hr: -0.3, motil: 0.9, pupil: -1.9, bronch: -40, diur: 0.5, nausea: 55, temp: -0.2, rass: -0.5, seiz: -16 }, dn: { hr: 0.25, motil: -0.45, pupil: 1.8, rass: -0.4, diur: -0.25, bronch: 8, temp: 0.3, percep: 12, nausea: -10 } },
  NICOT: { n: 'Nicotínico (placa motora y ganglio)', f: 'Canal iónico', up: { tremor: 55, tone: -30, vt: -0.3, rr: -0.15, hr: 0.15, svr: 0.1, seiz: -30 } },
  A1: { n: 'Adrenérgico α1', f: 'GPCR Gq', up: { svr: 0.95, pre: 0.15, pupil: 0.7, gfr: -0.05, diur: -0.1, uterus: 5 }, dn: { svr: -0.22, pre: -0.1, rass: -0.2 } },
  A2: { n: 'Adrenérgico α2 (central)', f: 'GPCR Gi', up: { anx: -25,  rass: -2.4, hr: -0.25, svr: -0.18, analg: 30, glu: 8, diur: 0.1, motil: -0.1, pupil: -0.4, temp: -0.3, tremor: -10 } },
  A2P: { n: 'α2B vascular periférico', f: 'GPCR Gi', up: { svr: 0.45 } },
  B1: { n: 'Adrenérgico β1', f: 'GPCR Gs', up: { anx: 8, hr: 0.85, contr: 0.55, arr: 18, metab: 5 }, dn: { hr: -0.28, contr: -0.15, arr: -4 } },
  B2: { n: 'Adrenérgico β2 (sistémico)', f: 'GPCR Gs', up: { anx: 10, bronch: 40, svr: -0.18, hr: 0.1, k: -0.9, glu: 30, lact: 1.3, tremor: 40, uterus: -35, metab: 8 }, dn: { bronch: -18, k: 0.1 } },
  B2AW: { n: 'β2 bronquial (local)', f: 'GPCR Gs', up: { bronch: 45 } },
  GABAD: { n: 'GABA-A (apertura directa, anestesia)', f: 'Canal Cl⁻', up: { rass: -2.4, rr: -0.12, vt: -0.42, tone: -30, seiz: 30, temp: -0.3 } },
  /* v63. GABA-A, sitio de modulación positiva (benzodiacepinas, propofol, inhalados). dn es la ocupación del MISMO
     sitio sin abrir el canal: el flumazenil, que desplaza al modulador y por eso revierte la sedación. */
  // v71: en GABAA el mapa dn es la modulación negativa del sitio de las benzodiacepinas (abstinencia o agonismo
  // inverso), que agita: tenía rass -0,4, o sea sedación, en contra de las otras tres variables del mismo mapa
  // (umbral convulsivo abajo, ansiedad y temblor arriba), que describen un estado hiperexcitable. El bloqueo del
  // canal por los betalactámicos es otra diana, GABAI, y esa sí seda, porque su cuadro es la encefalopatía.
  GABAA: { n: 'GABA-A (modulación +)', f: 'Canal Cl⁻', up: { anx: -40,  rass: -3.8, rr: -0.22, vt: -0.08, tone: -35, seiz: 70, svr: -0.08, hr: -0.04, nausea: -8, temp: -0.3, analg: 5 },
    dn: { seiz: -40, rass: 0.6, anx: 15, tremor: 15 } },
  /* v63. Bloqueo del canal GABA-A como efecto añadido al mecanismo principal del fármaco: el anillo β-lactámico se
     parece al GABA y estorba el receptor (Amakhin 2018, doi 10.1016/j.bbrc.2018.04.008; de ahí la encefalopatía, las
     mioclonías y el estatus no convulsivo de estos antibióticos acumulados). Es un sitio distinto del benzodiacepínico,
     así que no compite con él —la benzodiacepina sigue haciendo su efecto, y es el tratamiento de estas crisis—: los
     dos sentidos se encuentran después, en el umbral convulsivo y en la conciencia, no en el receptor. */
  GABAI: { n: 'GABA-A (bloqueo del canal)', f: 'Canal Cl⁻', dn: { seiz: -40, rass: -1.8, percep: 35, tremor: 30, anx: 15 } },
  VASOD: { n: 'Vasodilatación directa', f: 'Músculo liso/miocardio', up: { svr: -0.32, pre: -0.15, contr: -0.12 } },
  NMDA: { n: 'NMDA', f: 'Canal iónico', dn: { analg: 10, seiz: 20, tone: -5, rass: -0.3 } },
  // Bloqueo NMDA a concentraciones de anestesia disociativa (solo ketamina): desconexión con tono conservado
  // (catalepsia, no flacidez), analgesia profunda, fenómenos perceptivos y ventilación preservada.
  NMDAD: { n: 'NMDA (bloqueo disociativo, anestesia)', f: 'Canal iónico', dn: { rass: -5.4, analg: 85, tone: 25, rigid: 8, percep: 55, nausea: 20, seiz: 25, hr: 0.12, svr: 0.2, pre: 0.05, pupil: 0.8, bronch: 25, diur: -0.05 } },
  NMJ: { n: 'Unión neuromuscular', f: 'Ca²⁺ presináptico', dn: { tone: -75, rr: -0.6, vt: -0.4 } },
  CAL: { n: 'Canal Ca²⁺ tipo L', f: 'Canal iónico', dn: { svr: -0.38, contr: -0.04, uterus: -25 } },
  HERG: { n: 'hERG (IKr)', f: 'Canal K⁺', dn: { qt: 75, arr: 40 } },
  NAV: { n: 'Nav1.5 cardíaco', f: 'Canal Na⁺', dn: { qt: 30, qrs: 55, arr: 45, contr: -0.25, seiz: -45, rass: -1.2 } },
  COX1: { n: 'COX-1', f: 'Enzima', dn: { plt: -70, mucosa: -55, gfr: -0.06, infl: -12, na: 1, k: 0.15 } },
  COX2: { n: 'COX-2', f: 'Enzima', dn: { infl: -55, analg: 35, temp: -0.3, gfr: -0.1, na: 1.2, k: 0.2, diur: -0.15, svr: 0.05, mucosa: -8 } },
  COXC: { n: 'COX central / TRPV1', f: 'Enzima/canal', dn: { analg: 45, temp: -0.3, infl: -3 } },
  NAPQI: { n: 'Metabolito reactivo (NAPQI)', f: 'Toxicidad', up: { nausea: 25 } },   // el daño se calcula en el modelo de respuesta indirecta (glutatión → necrosis → marcadores)
  SALTOX: { n: 'Toxicidad salicílica', f: 'Toxicidad', up: { rr: 0.6, nausea: 40, temp: 1.0, lact: 2.5, seiz: -30, glu: -15, rass: -1 } },
  HMGCR: { n: 'HMG-CoA reductasa', f: 'Enzima', dn: { ldl: -65, alt: 12 } },
  MYOTOX: { n: 'Miotoxicidad', f: 'Toxicidad', up: { myo: 85, tone: -10 } },
  ACE: { n: 'ECA', f: 'Enzima', dn: { svr: -0.2, pre: -0.05, k: 0.35, gfr: -0.07, na: -1, diur: 0.08 } },
  AT1: { n: 'Receptor AT1', f: 'GPCR Gq', dn: { svr: -0.2, k: 0.3, gfr: -0.06, na: -1, diur: 0.06 } },
  NKCC2: { n: 'NKCC2 (asa de Henle)', f: 'Transportador', dn: { diur: 4.2, na: -3.5, k: -0.75, mg: -0.25, ca: -0.35, pre: -0.2, gfr: -0.05 } },
  FXA: { n: 'Factor Xa', f: 'Coagulación', dn: { anticoag: 80, inr: 0.4, aptt: 8 } },
  XAAT: { n: 'Antitrombina → anti-Xa', f: 'Cofactor', up: { anticoag: 80, aptt: 8, inr: 0.05, k: 0.15 } },
  /* v60: la relación entre heparina y TTPa era una curva saturante con la CE50 en la concentración de la dosis habitual, de modo
     que el TTPa no podía pasar de 100 s con ninguna dosis (40 UI/kg/h daban 83 s) y el triple de la dosis correcta seguía
     «en rango». Ahora la CE50 está en 3 veces la concentración habitual (ver la ficha) y los coeficientes se duplicaron o
     triplicaron para conservar el efecto a dosis habitual. Con anti-Xa 0,3 / 0,5 / 0,7 / 1,0 / 2,0 UI/mL el TTPa es
     55 / 69 / 80 / 94 / 126 s (control 30 s): el rango 0,3–0,7 UI/mL queda en 1,8–2,7 veces el control, y la dosis del
     nomograma (18 UI/kg/h) da 78 s en el adulto de 70 kg. Calibrado. */
  IIAAT: { n: 'Antitrombina → anti-IIa/Xa', f: 'Cofactor', up: { anticoag: 170, aptt: 190, inr: 0.6, k: 0.3 } },
  // La inhibición DIRECTA de la trombina tiene diana propia porque su antídoto es específico: el idarucizumab
  // es un fragmento de anticuerpo contra el dabigatrán y no revierte a los inhibidores del factor Xa.
  IIAD: { n: 'Trombina (inhibición directa)', f: 'Coagulación', dn: { anticoag: 82, aptt: 45, inr: 0.5 } },
  VKOR: { n: 'VKORC1', f: 'Enzima', dn: { inr: 2.8, anticoag: 65, aptt: 6 } },
  AMPK: { n: 'Complejo I / AMPK', f: 'Mitocondria', up: { hgp: -0.3, gluF: -0.12, lact: 0.6, nausea: 18, motil: 0.2 } },
  LACTOX: { n: 'Acumulación láctica', f: 'Toxicidad', up: { lact: 9, nausea: 20, rass: -1 } },
  INSR: { n: 'Receptor de insulina', f: 'Tirosina cinasa', up: { gluF: -0.62, k: -0.8, hgp: -0.5 } },
  TR: { n: 'Receptor tiroideo', f: 'Nuclear', up: { anx: 12,  metab: 30, hr: 0.15, contr: 0.1, temp: 0.4, tremor: 18, ldl: -20, arr: 10, rass: 0.4 } },
  GR: { n: 'Glucocorticoide (GR)', f: 'Nuclear', up: { gluF: 0.25, glu: 10, infl: -65, lymph: -55, hgp: 0.3, na: 1, k: -0.25, rass: 0.6, mucosa: -10, svr: 0.06, metab: 4 } },
  MR: { n: 'Mineralocorticoide (MR)', f: 'Nuclear', up: { na: 3, k: -0.6, pre: 0.08, svr: 0.04, diur: -0.1 } },
  GRAW: { n: 'GR vía aérea (local)', f: 'Nuclear', up: { bronch: 15, infl: -12 } },
  PBP: { n: 'PBP bacterianas', f: 'Diana microbiana', dn: { abx: 92 } },
  BLAC: { n: 'β-lactamasas', f: 'Diana microbiana', dn: { abx: 15 } },
  RIB50S: { n: 'Ribosoma 50S', f: 'Diana microbiana', dn: { abx: 85, infl: -8 } },
  MOTIL: { n: 'Receptor de motilina', f: 'GPCR', up: { motil: 0.45, nausea: 15 } },
  COLEST: { n: 'Colestasis (transportadores biliares)', f: 'Toxicidad', up: { alp: 160, bd: 2.2, alt: 60 } },
  MICROB: { n: 'Microbiota intestinal', f: 'Ecológico', up: { motil: 0.25, nausea: 8 } },
  RT: { n: 'Transcriptasa inversa VIH', f: 'Diana viral', dn: { antiv: 55 } },
  INSTI: { n: 'Integrasa VIH', f: 'Diana viral', dn: { antiv: 42 } },
  /* v65. Dianas de efectos adversos fuera del mecanismo principal (RyR1, KATP, ENaC, OCT2, PPARγ). */
  RYR: { n: 'Receptor de rianodina RyR1 (músculo esquelético)', f: 'Canal Ca²⁺ del retículo', dn: { tone: -10 } },   // el efecto de la activación es el estado de hipertermia maligna (expoStep), no un efecto instantáneo
  SUXD: { n: 'Despolarización de la placa motora', f: 'Canal iónico', up: { k: 0.6, tremor: 25, tone: -10 } },
  KATP: { n: 'Canal KATP (Kir6.2/SUR1) de la célula β', f: 'Canal K⁺', dn: { gluF: -0.75, hgp: -0.3, k: -0.15, tremor: 3 } },
  ENAC: { n: 'ENaC (túbulo colector)', f: 'Canal Na⁺', dn: { k: 1.3, na: -2.4, diur: 0.3, hco3: -1.6, pre: -0.015 } },
  OCT2I: { n: 'Secreción tubular de creatinina (OCT2/MATE)', f: 'Transportador', dn: { crSec: 0.35 } },
  PPARG: { n: 'PPARγ (receptor nuclear)', f: 'Nuclear' },   // sus efectos son genómicos y tardan semanas: los integra expoStep
  SSTR2: { n: 'Receptor de somatostatina SSTR2', f: 'GPCR Gi', up: { motil: -0.15, nausea: 6 } },   // además frena la liberación de insulina de la célula β: se aplica en pdAt como reversión del bloqueo de KATP
  OXHEM: { n: 'Estrés oxidativo del eritrocito', f: 'Toxicidad' },   // solo produce hemólisis con déficit de G6PD (estado hem)
  DHFR: { n: 'Dihidrofolato reductasa bacteriana', f: 'Diana microbiana', dn: { abx: 80 } },
  HKATP: { n: 'H⁺/K⁺-ATPasa', f: 'Bomba', dn: { phg: 3.6, mucosa: 15, mg: -0.05 } },
  OTR: { n: 'Receptor de oxitocina', f: 'GPCR Gq', up: { uterus: 160, svr: -0.15, hr: 0.08, nausea: 5 } },
  V2: { n: 'Vasopresina V2', f: 'GPCR Gs', up: { diur: -0.6, na: -7 } },
  MEMB: { n: 'Estabilización de membrana', f: 'Electrofisiológico', up: { contr: 0.08, arr: -5 } },
  ACHE: { n: 'Acetilcolinesterasa', f: 'Enzima', dn: { pupil: -1.6, motil: 0.7, bronch: -30, hr: -0.25, tremor: 40, nausea: 40, diur: 0.4, rass: 0.3 }, up: { pupil: 0.9, motil: -0.35, bronch: 15, hr: 0.12, tremor: -25, nausea: -20, diur: -0.2, seiz: 13, tone: 16, vt: 0.12 } },
  GCGR: { n: 'Receptor de glucagón', f: 'GPCR Gs', up: { hr: 0.45, contr: 0.4, glu: 55, nausea: 30, motil: -0.3, k: -0.3 } },
  GSHREP: { n: 'Reposición de glutatión (NAC)', f: 'Antídoto', up: { nausea: 10, histR: 12 } },   // el efecto hepático se calcula en el modelo de daño (repone glutatión), no como efecto directo
  NH3RED: { n: 'Reactivación de la β-oxidación (carnitina)', f: 'Antídoto', up: { nh3: -55, rass: 0.5, lact: -0.8 } },
  METHBR: { n: 'Reducción de metahemoglobina', f: 'Antídoto', up: { methb: -34, lact: -1.2, rass: 0.5 } },
  ALKAL: { n: 'Alcalinización (HCO₃⁻)', f: 'Antídoto', up: { hco3: 9, qrs: -45, k: -0.45, na: 4, ag: -2 } },
  VITK: { n: 'Regeneración de factores vitamina K', f: 'Antídoto', up: { inr: -2.6, anticoag: -55 } },
  REVHEP: { n: 'Neutralización de heparina (protamina)', f: 'Antídoto', up: { aptt: -65, anticoag: -80, svr: -0.12, hr: -0.08 } },
  ADSORB: { n: 'Adsorción digestiva (carbón activado)', f: 'Antídoto', up: { motil: -0.15, nausea: 20 } },
  CNSCAV: { n: 'Captación de cianuro (hidroxocobalamina)', f: 'Antídoto', up: { lact: -6, svr: 0.18, rass: 0.8 } },
  PROCONV: { n: 'Proconvulsivante', f: 'Toxicidad', up: { seiz: -45 } },
  RIGID: { n: 'Rigidez (opioides potentes)', f: 'Toxicidad', up: { rigid: 70, vt: -0.3 } },
  PGW: { n: 'Síntesis de peptidoglicano (D-Ala-D-Ala)', f: 'Diana microbiana', dn: { abx: 90 } },
  NEPHTOX: { n: 'Nefrotoxicidad tubular', f: 'Toxicidad', up: { gfr: -0.45, diur: -0.25, k: 0.3 } },
  OTOTOX: { n: 'Ototoxicidad', f: 'Toxicidad', up: { oto: 70 } },
  NAVN: { n: 'Nav neuronal (canal Na⁺)', f: 'Canal iónico', dn: { seiz: 75, tremor: -5 } },
  PHTTOX: { n: 'Toxicidad cerebelosa', f: 'Toxicidad', up: { atax: 90, rass: -1.6, nausea: 25, tone: -15 } },
  RIB30S: { n: 'Ribosoma 30S (aminoglucósidos)', f: 'Diana microbiana', dn: { abx: 92 } },
  NKA: { n: 'Na⁺/K⁺-ATPasa miocárdica', f: 'Bomba', dn: { contr: 0.14, hr: -0.16, arr: 4 } },
  DIGTOX: { n: 'Toxicidad digitálica', f: 'Toxicidad', up: { arr: 75, nausea: 55, percep: 35, hr: -0.28, k: 1.3, motil: 0.2 } }
};

/* ===================== PARÁMETROS CLÍNICOS ===================== */
// lo/hi: rango normal; clo/chi: umbral crítico; eff: efecto farmacológico esperado (sin semáforo); sc: desviación = impacto pleno
const SYS = [
  { id: 'cv', n: 'Cardiovascular y circulatorio', o: ['corazon', 'vasos'] },
  { id: 'hem', n: 'Hemostasia', o: ['vasos'] },
  { id: 'resp', n: 'Respiratorio', o: ['pulmones'] },
  { id: 'snc', n: 'Sistema nervioso central', o: ['snc'] },
  { id: 'gi', n: 'Gastrointestinal', o: ['estomago', 'intestino'] },
  { id: 'hep', n: 'Hepático', o: ['higado'] },
  { id: 'met', n: 'Páncreas, endocrino y metabólico', o: ['pancreas', 'tiroides'] },
  { id: 'ren', n: 'Renal y electrolitos', o: ['rinones'] },
  { id: 'inm', n: 'Inmunológico y linfático', o: ['linfa'] },
  { id: 'msk', n: 'Musculoesquelético y útero', o: ['musculo', 'utero'] },
  { id: 'acc', n: 'Acceso vascular y sitio de infusión', o: ['acceso'] }
];
const P = [
  { id: 'hr', s: 'cv', o: 'corazon', n: 'Frecuencia cardíaca', u: 'lpm', b: 72, lo: 60, hi: 100, clo: 45, chi: 130, sc: 35, dp: 0 },
  { id: 'sbp', s: 'cv', o: 'vasos', n: 'PA sistólica', u: 'mmHg', b: 120, lo: 100, hi: 140, clo: 80, chi: 180, sc: 30, dp: 0 },
  { id: 'dbp', s: 'cv', o: 'vasos', n: 'PA diastólica', u: 'mmHg', b: 78, lo: 60, hi: 90, clo: 45, chi: 110, sc: 20, dp: 0 },
  { id: 'map', s: 'cv', o: 'vasos', n: 'PA media', u: 'mmHg', b: 92, lo: 70, hi: 105, clo: 60, chi: 130, sc: 25, dp: 0 },
  { id: 'co', s: 'cv', o: 'corazon', n: 'Gasto cardíaco', u: 'L/min', b: 5.2, lo: 4, hi: 8, clo: 2.5, chi: 11, sc: 2, dp: 1 },
  { id: 'svr', s: 'cv', o: 'vasos', n: 'Resistencia vascular sistémica', u: '%', b: 100, lo: 75, hi: 135, clo: 50, chi: 190, sc: 40, dp: 0 },
  { id: 'qtc', s: 'cv', o: 'corazon', n: 'QTc', u: 'ms', b: 420, lo: 350, hi: 460, clo: 300, chi: 500, sc: 50, dp: 0 },
  { id: 'qrs', s: 'cv', o: 'corazon', n: 'Duración del QRS', u: 'ms', b: 90, lo: 70, hi: 110, clo: 60, chi: 140, sc: 40, dp: 0 },
  { id: 'arr', s: 'cv', o: 'corazon', n: 'Riesgo arrítmico', u: '/100', b: 5, lo: 0, hi: 25, clo: -1, chi: 50, sc: 40, dp: 0 },
  { id: 'inr', s: 'hem', o: 'vasos', n: 'INR', u: '', b: 1.0, lo: 0.8, hi: 1.3, clo: 0, chi: 5, sc: 1.5, dp: 1 },
  { id: 'aptt', s: 'hem', o: 'vasos', n: 'TTPa', u: 's', b: 30, lo: 25, hi: 40, clo: 0, chi: 100, sc: 30, dp: 0 },
  { id: 'anticoag', s: 'hem', o: 'vasos', n: 'Actividad anticoagulante', u: '/100', b: 0, eff: 1, sc: 60, dp: 0 },
  { id: 'plt', s: 'hem', o: 'vasos', n: 'Agregación plaquetaria', u: '%', b: 100, eff: 1, sc: 50, dp: 0 },
  { id: 'pltc', s: 'hem', o: 'vasos', n: 'Recuento plaquetario', u: '×10⁹/L', b: 250, lo: 150, hi: 450, clo: 50, chi: 1000, sc: 120, dp: 0 },
  { id: 'bleed', s: 'hem', o: 'vasos', n: 'Riesgo hemorrágico', u: '/100', b: 5, lo: 0, hi: 30, clo: -1, chi: 60, sc: 40, dp: 0 },
  { id: 'hb', s: 'hem', o: 'vasos', n: 'Hemoglobina', u: 'g/dL', b: 14, lo: 12, hi: 17, clo: 7, chi: 20, sc: 4, dp: 1 },
  { id: 'rr', s: 'resp', o: 'pulmones', n: 'Frecuencia respiratoria', u: 'rpm', b: 14, lo: 12, hi: 20, clo: 8, chi: 30, sc: 8, dp: 0 },
  { id: 'paco2', s: 'resp', o: 'pulmones', n: 'PaCO₂', u: 'mmHg', b: 40, lo: 35, hi: 45, clo: 25, chi: 60, sc: 15, dp: 0 },
  { id: 'spo2', s: 'resp', o: 'pulmones', n: 'SpO₂', u: '%', b: 98, lo: 94, hi: 101, clo: 88, chi: 101, sc: 8, dp: 0 },
  { id: 'ph', s: 'resp', o: 'pulmones', n: 'pH arterial', u: '', b: 7.4, lo: 7.35, hi: 7.45, clo: 7.2, chi: 7.55, sc: 0.12, dp: 2 },
  { id: 'hco3', s: 'resp', o: 'pulmones', n: 'HCO₃⁻', u: 'mEq/L', b: 24, lo: 22, hi: 26, clo: 12, chi: 38, sc: 8, dp: 0 },
  { id: 'ag', s: 'resp', o: 'pulmones', n: 'Anión gap', u: 'mEq/L', b: 10, lo: 6, hi: 12, clo: -1, chi: 20, sc: 8, dp: 0 },
  { id: 'methb', s: 'resp', o: 'pulmones', n: 'Metahemoglobina', u: '%', b: 1, lo: 0, hi: 2, clo: -1, chi: 20, sc: 15, dp: 0 },
  { id: 'cough', s: 'resp', o: 'pulmones', n: 'Tos seca (probabilidad)', u: '/100', b: 0, lo: -1, hi: 20, clo: -1, chi: 60, sc: 30, dp: 0 },
  { id: 'bronch', s: 'resp', o: 'pulmones', n: 'Calibre bronquial', u: '%', b: 100, lo: 85, hi: 135, clo: 65, chi: 999, sc: 30, dp: 0 },
  { id: 'sas', s: 'snc', o: 'snc', n: 'Sedación–agitación (SAS)', u: '/7', b: 4, lo: 3, hi: 4.5, clo: 2.4, chi: 5.6, sc: 2, dp: 0 },
  { id: 'eva', s: 'snc', o: 'snc', n: 'Dolor (EVA)', u: '/10', b: 0, lo: -1, hi: 3, clo: -1, chi: 7, sc: 4, dp: 1 },
  { id: 'anx', s: 'snc', o: 'snc', n: 'Ansiedad', u: '/100', b: 0, lo: -1, hi: 30, clo: -1, chi: 70, sc: 40, dp: 0 },
  { id: 'mood', s: 'snc', o: 'snc', n: 'Síntomas depresivos', u: '/100', b: 0, lo: -1, hi: 30, clo: -1, chi: 70, sc: 40, dp: 0 },
  { id: 'analg', s: 'snc', o: 'snc', n: 'Analgesia', u: '%', b: 0, eff: 1, sc: 60, dp: 0 },
  { id: 'pupil', s: 'snc', o: 'snc', n: 'Diámetro pupilar', u: 'mm', b: 3.5, lo: 2.5, hi: 5, clo: 1.8, chi: 7, sc: 1.5, dp: 1 },
  { id: 'temp', s: 'snc', o: 'snc', n: 'Temperatura', u: '°C', b: 36.8, lo: 36, hi: 37.8, clo: 35, chi: 39.5, sc: 1.2, dp: 1 },
  { id: 'sero', s: 'snc', o: 'snc', n: 'Carga serotoninérgica', u: '/100', b: 0, lo: -1, hi: 35, clo: -1, chi: 65, sc: 50, dp: 0 },
  { id: 'seiz', s: 'snc', o: 'snc', n: 'Umbral convulsivo', u: '%', b: 100, lo: 75, hi: 999, clo: 50, chi: 9999, sc: 40, dp: 0 },
  { id: 'atax', s: 'snc', o: 'snc', n: 'Ataxia / nistagmo', u: '/100', b: 0, lo: -1, hi: 20, clo: -1, chi: 50, sc: 40, dp: 0 },
  { id: 'wd', s: 'snc', o: 'snc', n: 'Abstinencia de opioides', u: '/100', b: 0, lo: -1, hi: 10, clo: -1, chi: 55, sc: 40, dp: 0 },
  { id: 'oto', s: 'snc', o: 'snc', n: 'Riesgo de ototoxicidad', u: '/100', b: 0, lo: -1, hi: 20, clo: -1, chi: 50, sc: 40, dp: 0 },
  { id: 'eps', s: 'snc', o: 'snc', n: 'Síntomas extrapiramidales', u: '/100', b: 0, lo: -1, hi: 20, clo: -1, chi: 50, sc: 40, dp: 0 },
  { id: 'percep', s: 'snc', o: 'snc', n: 'Alteración perceptiva', u: '/100', b: 0, eff: 1, sc: 60, dp: 0 },
  { id: 'emerg', s: 'snc', o: 'snc', n: 'Agitación al despertar (ketamina)', u: '% esperado', b: 0, lo: -1, hi: 10, clo: -1, chi: 20, sc: 30, dp: 0 },
  { id: 'nausea', s: 'gi', o: 'estomago', n: 'Náuseas / vómitos', u: '/100', b: 0, lo: -1, hi: 30, clo: -1, chi: 65, sc: 40, dp: 0 },
  { id: 'motil', s: 'gi', o: 'intestino', n: 'Motilidad GI', u: '%', b: 100, lo: 60, hi: 150, clo: 25, chi: 250, sc: 50, dp: 0 },
  { id: 'phg', s: 'gi', o: 'estomago', n: 'pH gástrico', u: '', b: 2.0, eff: 1, sc: 2.5, dp: 1 },
  { id: 'mucosa', s: 'gi', o: 'estomago', n: 'Protección de mucosa', u: '%', b: 100, lo: 70, hi: 999, clo: 40, chi: 9999, sc: 40, dp: 0 },
  { id: 'alt', s: 'hep', o: 'higado', n: 'ALT (GPT)', u: 'U/L', b: 25, lo: 0, hi: 45, clo: -1, chi: 300, sc: 100, dp: 0 },
  { id: 'alp', s: 'hep', o: 'higado', n: 'Fosfatasa alcalina', u: 'U/L', b: 75, lo: 40, hi: 130, clo: -1, chi: 400, sc: 120, dp: 0 },
  { id: 'bd', s: 'hep', o: 'higado', n: 'Bilirrubina directa', u: 'mg/dL', b: 0.15, lo: 0, hi: 0.3, clo: -1, chi: 3, sc: 1.5, dp: 2 },
  { id: 'bi', s: 'hep', o: 'higado', n: 'Bilirrubina indirecta', u: 'mg/dL', b: 0.5, lo: 0.1, hi: 0.9, clo: -1, chi: 4, sc: 1.5, dp: 2 },
  { id: 'nh3', s: 'hep', o: 'higado', n: 'Amonio', u: 'μmol/L', b: 30, lo: 15, hi: 45, clo: -1, chi: 100, sc: 50, dp: 0 },
  { id: 'gsh', s: 'hep', o: 'higado', n: 'Reserva de glutatión hepático', u: '%', b: 100, lo: 60, hi: 101, clo: 25, chi: 101, sc: 40, dp: 0 },
  { id: 'ldl', s: 'hep', o: 'higado', n: 'Colesterol LDL', u: 'mg/dL', b: 130, eff: 1, sc: 50, dp: 0 },
  { id: 'hgp', s: 'hep', o: 'higado', n: 'Producción hepática de glucosa', u: '%', b: 100, lo: 70, hi: 140, clo: 40, chi: 200, sc: 40, dp: 0 },
  { id: 'glu', s: 'met', o: 'pancreas', n: 'Glucemia', u: 'mg/dL', b: 95, lo: 70, hi: 180, clo: 54, chi: 300, sc: 40, dp: 0 },
  { id: 'lact', s: 'met', o: 'pancreas', n: 'Lactato', u: 'mmol/L', b: 1.0, lo: 0, hi: 2, clo: -1, chi: 4, sc: 2, dp: 1 },
  { id: 'cort', s: 'met', o: 'rinones', n: 'Reserva corticosuprarrenal', u: '%', b: 100, lo: 80, hi: 120, clo: 40, chi: 200, sc: 40, dp: 0 },
  { id: 'metab', s: 'met', o: 'tiroides', n: 'Tasa metabólica', u: '%', b: 100, lo: 85, hi: 120, clo: 70, chi: 140, sc: 20, dp: 0 },
  { id: 'gfr', s: 'ren', o: 'rinones', n: 'Filtración glomerular', u: 'mL/min', b: 100, lo: 60, hi: 999, clo: 30, chi: 9999, sc: 30, dp: 0 },
  { id: 'creat', s: 'ren', o: 'rinones', n: 'Creatinina', u: 'mg/dL', b: 0.9, lo: 0.6, hi: 1.2, clo: -1, chi: 3, sc: 1.2, dp: 2 },
  { id: 'bun', s: 'ren', o: 'rinones', n: 'Nitrógeno ureico (BUN)', u: 'mg/dL', b: 14, lo: 7, hi: 20, clo: -1, chi: 60, sc: 20, dp: 0 },
  { id: 'diur', s: 'ren', o: 'rinones', n: 'Diuresis', u: 'mL/h', b: 60, lo: 30, hi: 250, clo: 15, chi: 500, sc: 80, dp: 0 },
  { id: 'na', s: 'ren', o: 'rinones', n: 'Na⁺', u: 'mEq/L', b: 140, lo: 135, hi: 145, clo: 125, chi: 155, sc: 6, dp: 0 },
  { id: 'k', s: 'ren', o: 'rinones', n: 'K⁺', u: 'mEq/L', b: 4.2, lo: 3.5, hi: 5.0, clo: 3.0, chi: 6.0, sc: 1, dp: 1 },
  { id: 'mg', s: 'ren', o: 'rinones', n: 'Mg²⁺', u: 'mg/dL', b: 2.0, lo: 1.7, hi: 2.4, clo: 1.2, chi: 9, sc: 1.5, dp: 1 },
  { id: 'ca', s: 'ren', o: 'rinones', n: 'Ca²⁺ total', u: 'mg/dL', b: 9.4, lo: 8.5, hi: 10.5, clo: 7.5, chi: 12, sc: 1, dp: 1 },
  { id: 'infl', s: 'inm', o: 'linfa', n: 'Respuesta inflamatoria', u: '%', b: 100, eff: 1, sc: 50, dp: 0 },
  { id: 'lymph', s: 'inm', o: 'linfa', n: 'Linfocitos circulantes', u: '%', b: 100, lo: 60, hi: 999, clo: 30, chi: 9999, sc: 40, dp: 0 },
  { id: 'histR', s: 'inm', o: 'linfa', n: 'Reacción histaminérgica (rubor, prurito)', u: '/100', b: 0, lo: -1, hi: 20, clo: -1, chi: 50, sc: 40, dp: 0 },
  { id: 'abx', s: 'inm', o: 'linfa', n: 'Actividad antibacteriana', u: '%', b: 0, eff: 1, sc: 60, dp: 0 },
  { id: 'antiv', s: 'inm', o: 'linfa', n: 'Supresión viral (VIH)', u: '%', b: 0, eff: 1, sc: 60, dp: 0 },
  { id: 'tone', s: 'msk', o: 'musculo', n: 'Tono muscular', u: '%', b: 100, lo: 70, hi: 130, clo: 35, chi: 200, sc: 40, dp: 0 },
  { id: 'rigid', s: 'msk', o: 'musculo', n: 'Rigidez torácica', u: '/100', b: 0, lo: -1, hi: 20, clo: -1, chi: 50, sc: 40, dp: 0 },
  { id: 'myo', s: 'msk', o: 'musculo', n: 'Miotoxicidad', u: '/100', b: 0, lo: -1, hi: 20, clo: -1, chi: 50, sc: 40, dp: 0 },
  { id: 'ck', s: 'msk', o: 'musculo', n: 'Creatina cinasa (CK)', u: 'U/L', b: 120, lo: 30, hi: 200, clo: -1, chi: 5000, sc: 1500, dp: 0 },
  { id: 'tremor', s: 'msk', o: 'musculo', n: 'Temblor', u: '/100', b: 0, lo: -1, hi: 25, clo: -1, chi: 60, sc: 40, dp: 0 },
  { id: 'uterus', s: 'msk', o: 'utero', n: 'Contractilidad uterina', u: '%', b: 100, eff: 1, sc: 80, dp: 0 }
];
P.push(
  { id: 'sitepain', s: 'acc', o: 'acceso', n: 'Dolor en el sitio de infusión (EVA)', u: '/10', b: 0, lo: -1, hi: 3, clo: -1, chi: 6, sc: 4, dp: 1 },
  { id: 'phleb', s: 'acc', o: 'acceso', n: 'Riesgo de flebitis química', u: '/100', b: 0, lo: -1, hi: 25, clo: -1, chi: 55, sc: 40, dp: 0 },
  { id: 'extrav', s: 'acc', o: 'acceso', n: 'Daño tisular si hay extravasación', u: '/100', b: 0, lo: -1, hi: 30, clo: -1, chi: 60, sc: 40, dp: 0 },
  { id: 'osmVVP', s: 'acc', o: 'acceso', n: 'Osmolaridad infundida por VVP', u: 'mOsm/L', b: 0, lo: -1, hi: 600, clo: -1, chi: 900, sc: 400, dp: 0 },
  { id: 'phVVP', s: 'acc', o: 'acceso', n: 'pH infundido por VVP', u: '', b: 7.4, lo: 5, hi: 9, clo: 4, chi: 10, sc: 3, dp: 1 }
);
P.push({ id: 'edema', s: 'cv', o: 'vasos', n: 'Retención hídrica / edema', u: '/100', b: 0, lo: -1, hi: 20, clo: -1, chi: 60, sc: 40, dp: 0 });
const PB = {}; P.forEach(p => (PB[p.id] = p));
const DRIVES = ['pltc', 'cough', 'hr', 'contr', 'svr', 'pre', 'qt', 'qrs', 'methb', 'hb', 'ck', 'nh3', 'bunUp', 'ag', 'hco3', 'arr', 'rr', 'vt', 'bronch', 'rass', 'analg', 'pupil', 'temp', 'sero', 'seiz', 'eps', 'percep', 'nausea', 'motil', 'phg', 'mucosa', 'alt', 'ldl', 'hgp', 'glu', 'gluF', 'lact', 'metab', 'gfr', 'diur', 'na', 'k', 'mg', 'ca', 'inr', 'aptt', 'anticoag', 'plt', 'infl', 'lymph', 'abx', 'antiv', 'tone', 'rigid', 'myo', 'tremor', 'uterus', 'anx', 'mood', 'alp', 'bd', 'bi', 'histR', 'oto', 'atax', 'emerg', 'edema', 'crSec'];

/* ===== Vademécum =====
   Una ficha por fármaco: farmacocinética, dianas con sus CE50, metabolitos activos, techos de dosis,
   rangos de referencia y la fuente de cada cosa. Es el archivo que más cambia y el que más se consulta. */
/* ===================== FÁRMACOS =====================
   F biodisponibilidad · ka (h⁻¹) · vd (L/kg) · th t½ (h) · path fracciones de aclaramiento por vía
   tg: [diana, eficacia (+agonista/−bloqueo, magnitud = eficacia intrínseca), k (EC50 = k × Cref), n Hill]
   Cref = Cmax de la pauta estándar en adulto sano (calculada al iniciar). keo: [kin, kout] biofase. */
const DRUGS = [
  { id: 'paracetamol', mw: 151.2, n: 'Paracetamol', g: 'an', route: 'oral', alt: { ivc: { dur: 0.25 } }, u: 'mg', d: 1000, r: [100, 20000], tau: 6, mode: 'repetida', F: 0.80, ka: 0.95, vd: 0.95, th: 2.5, km: 60, path: { UGT1A9: 0.5, SULT1A1: 0.35, CYP2E1: 0.1, renal: 0.05 }, cu: 'mg/L', cf: 1, ref: [10, 20], refL: 'analgésico–antipirético', tox: 150, toxL: 'nomograma 4 h', pb: 20,
    tg: [['COXC', -1, 0.6], ['COX2', -0.25, 1.5]],
    met: [{ n: 'Metabolito reactivo (NAPQI)', hidden: 1, via: 'CYP2E1', y: 1, vd: 1, th: 5.13, path: { plasma: 1 }, keo: [0.5, 0.5], tg: [['NAPQI', 1, 30, 3]],
      // v70: reparto entre vías ajustado a las fracciones urinarias publicadas. Con C = 15 mg/L (terapéutica) da
      // sulfato 30,7 %, glucurónido 55,7 %, citocromo 7,4 % e inalterado 6,2 %; con 150 mg/L (sobredosis tratada
      // sin hepatotoxicidad) da 15,0 / 65,0 / 10,9 / 9,0 %; con 330 mg/L (masiva) da 10,1 / 64,7 / 13,8 / 11,4 %.
      // Lo publicado: terapéutica glucurónido 47-62 % y sulfato 25-36 %, oxidativa 5-10 %, inalterado 1-4 %
      // (Li y cols., Br J Clin Pharmacol 2021, doi 10.1111/bcp.14642); sobredosis tratada sin hepatotoxicidad
      // ~65 % glucurónido, ~15 % sulfato, ~10 % citocromo, ~10 % inalterado (Clin Toxicol 2025,
      // doi 10.1080/24734306.2025.2594956); el sulfato cae de 32,3 % a 9,3-9,7 % entre dosis normal y sobredosis
      // (datos de Prescott recogidos por Li 2021). La sulfatación se satura primero: su Km es diez veces menor.
      conj: { As: 0.5887, Ag: 0.8562, Ac: 0.1112, Ar: 0.09215, Kms: 52.87, Kmg: 517.3, C0: 15 } }],   // t½ corta: el metabolito reactivo se consume de inmediato; la latencia clínica la da la cascada de daño, no su permanencia
    note: 'Biodisponibilidad oral: la publicada depende de la dosis, 0,63 con 500 mg y 0,87-0,89 con 1-2 g (Rawlins 1977), con un rango global de 0,62-0,89 y una pérdida presistémica de alrededor del 20 % (Forrest 1982; monografía de bioexención, J Pharm Sci 2006). Se declara 0,80 y no 0,88 porque el modelo bien agitado ata la biodisponibilidad a la razón de extracción: con el aclaramiento de la ficha (t½ 2,5 h, Vd 0,95 L/kg) la disponibilidad hepática máxima es 0,77, de modo que un 0,88 declarado exigiría absorber más fármaco del ingerido. El primer paso es hepático y no intestinal (Clements 1984: la excreción urinaria fraccionada no depende de la vía). Inhibición de COX en SNC y modulación descendente (metabolito AM404, TRPV1/CB1). La fracción por CYP2E1 forma NAPQI; al saturarse glucuronidación/sulfatación y agotarse el glutatión aparece necrosis centrolobulillar con latencia de 24–72 h. Antídoto: N-acetilcisteína.' },
  { id: 'ibuprofeno', mw: 206.3, n: 'Ibuprofeno', g: 'an', route: 'oral', u: 'mg', d: 400, r: [100, 6000], tau: 8, mode: 'repetida', F: 0.9, ka: 0.84, vd: 0.15, th: 2, path: { CYP2C9: 0.8, UGT2B7: 0.15, renal: 0.05 }, cu: 'mg/L', cf: 1, ref: [10, 50], refL: 'analgésico', pb: 99,
    tg: [['COX1', -1, 0.4], ['COX2', -1, 0.5]],
    note: 'Inhibición reversible y no selectiva de COX-1/COX-2. Compite con la AAS por el canal de COX-1 plaquetaria y puede anular su efecto antiagregante.' },
  { id: 'aas', mw: 180.2, n: 'Ácido acetilsalicílico', g: 'an', route: 'oral', u: 'mg', d: 100, r: [50, 20000], tau: 24, mode: 'cronica', F: 0.7, ka: 3, vd: 0.15, th: 0.3, path: { plasma: 1 }, cu: 'mg/L', cf: 1, pb: 50,
    tg: [['COX1', -1, 0.15]], keo: [4, 0.0045],
    met: [{ n: 'Salicilato', via: 'plasma', y: 1, vd: 0.17, th: 3, path: { hep: 0.9, renal: 0.1 }, ref: [30, 300], refL: 'analgésico 30–100 · antiinflamatorio 150–300', tox: 300, tg: [['COX2', -0.7, 10], ['SALTOX', 1, 70, 3]] }],
    note: 'Acetila irreversiblemente la Ser529 de COX-1 plaquetaria: la AAS tiene t½ ≈ 20 min, pero el efecto antiagregante dura la vida de la plaqueta (7–10 d). A dosis altas el salicilato inhibe COX-2; su toxicidad produce alcalosis respiratoria y acidosis metabólica.' },
  { id: 'tramadol', n: 'Tramadol', mw: 263.4, ki: { MOR: 2400 }, g: 'op', route: 'oral', alt: { ivc: { dur: 0.25 }, inf: { ru: 'mgh', u: 'mg/h', d: 12, r: [4, 16] } }, u: 'mg', d: 100, r: [25, 2000], tau: 8, mode: 'repetida', F: 0.75, ka: 0.63, vd: 2.7, th: 6, path: { CYP2D6: 0.2, CYP3A4: 0.35, renal: 0.3, hep: 0.15 }, cu: 'ng/mL', cf: 1000, ref: [100, 300], tox: 1000, pb: 20,
    tg: [['SERT', -0.8, 0.7], ['NET', -0.6, 0.8], ['MOR', 0.15, 4], ['PROCONV', 1, 1.8, 2], ['GABAI', -1, 47, 2]],   // bloqueo GABA-A solo a 100 μM, muy por encima de lo terapéutico (Hara 2005, doi 10.1213/01.ANE.0000150961.24747.98)
    met: [{ n: 'O-desmetiltramadol (M1)', via: 'CYP2D6', y: 1, vd: 3, th: 8, path: { renal: 0.6, hep: 0.4 }, ref: [20, 80], tg: [['MOR', 0.85, 0.6], ['NET', -0.2, 3]] }],
    note: 'Fármaco dual: el compuesto original inhibe SERT y NET; la analgesia μ depende del metabolito M1, formado por CYP2D6. Los metabolizadores lentos (o el uso de inhibidores de CYP2D6) tienen menos analgesia y más carga serotoninérgica.' },
  { id: 'morfina', n: 'Morfina', mw: 285.3, ki: { MOR: 1.8 }, g: 'op', route: 'iv', alt: { inf: { ru: 'mgh', u: 'mg/h', d: 2, r: [0.5, 20] } }, u: 'mg', d: 5, r: [1, 100], tau: 4, mode: 'unica', F: 1, vd: 3.5, th: 2.5, path: { UGT2B7: 0.85, hep: 0.05, renal: 0.1 }, cu: 'ng/mL', cf: 1000, ref: [10, 80], refL: 'analgésico', pb: 35,
    tg: [['MOR', 1, 1.2], ['HIST', 1, 1.5]], keo: [0.35, 0.35],
    met: [{ n: 'Morfina-6-glucurónido (M6G)', via: 'UGT2B7', y: 0.1, vd: 0.25, th: 2.5, path: { renal: 0.97, plasma: 0.03 }, tg: [['MOR', 0.9, 1.5]], keo: [0.15, 0.15] }],
    note: 'Agonista μ completo. Equilibrio plasma–biofase lento (t½keo ≈ 2 h): el pico de efecto ocurre después del pico plasmático. El metabolito activo M6G se elimina por riñón y se acumula en insuficiencia renal.' },
  { id: 'buprenorfina', n: 'Buprenorfina', mw: 467.6, ki: { MOR: 0.2 }, g: 'op', route: 'iv', u: 'mg', d: 0.3, r: [0.05, 32], tau: 8, mode: 'unica', F: 1, vd: 6, th: 4.4 /* ficha FDA Buprenex: t½ EV 1,2–7,2 h; CL ≈ 68 L/h (SmPC Buvidal) con Vd ≈ 430 L (ficha FDA Butrans) → t½ = 0,693·430/68 ≈ 4,4 h. Antes 30 h: era la t½ terminal sublingual y dejaba la CL 7 veces baja */, path: { CYP3A4: 0.6, UGT1A1: 0.25, renal: 0.15 }, cu: 'ng/mL', cf: 1000, ref: [0.5, 5], refL: 'analgésico', pb: 96,
    tg: [['MOR', 0.55, 0.35]], keo: [0.6, 0.6], koff: { MOR: 0.25 },
    note: 'Agonista parcial μ de afinidad muy alta (Ki ≈ 0,2 nmol/L, la mayor de los opioides del simulador) y disociación lenta del receptor. De ahí sus dos rasgos clínicos: techo en la depresión respiratoria, porque al ser agonista parcial su efecto máximo no alcanza el de un agonista completo, y resistencia a la reversión, porque la naloxona compite contra una afinidad superior a la suya y el efecto persiste más allá de la vida media plasmática. Revertir una sobredosis de buprenorfina exige dosis de naloxona muy superiores a las habituales y en infusión mantenida.' },
  { id: 'metadona', n: 'Metadona', mw: 309.4, ki: { MOR: 3.4 }, g: 'op', route: 'oral',
    alt: { iv: { F: 1, d: 5, r: [1, 60] }, ivc: { F: 1, dur: 0.5, d: 10, r: [1, 100] }, inf: { F: 1, ru: 'mgkgh', u: 'mg/kg/h', d: 0.02, r: [0.002, 0.2] } },
    u: 'mg', d: 60, r: [2.5, 300], tau: 24, mode: 'cronica', F: 0.8, ka: 0.6, tlag: 0.4, vd: 4, th: 26,
    path: { CYP2B6: 0.45, CYP3A4: 0.3, CYP2D6: 0.1, renal: 0.15 }, cu: 'ng/mL', cf: 1000, ref: [100, 600], refL: 'concentración habitual en mantención; sin meta establecida', tox: 300, toxL: 'desde 300 ng/mL en el paciente sin tolerancia (Schulz 2020); la tolerancia del usuario crónico desplaza el umbral muy por encima', pb: 87,
    qtd: [15, 500],
    tg: [['MOR', 1, 0.42], ['NMDA', -1, 1.2], ['HERG', -1, 1.6]], keo: [0.35, 0.35],
    iiv: { cl: 0.42, v: 0.45, src: 'Foster 2004 (59 pacientes en mantención: CL/F 42 %, Vss/F 45 %, sin covariables que la expliquen)' },
    tdm: { m: 'trough', tgt: [400, 600], goal: 450, orient: true, taus: [12, 24], step: 5, err: [15, 0.12], n: 'sin meta establecida: el valle no predice la respuesta mejor que la dosis (Hallinan 2006). Solo si sigue el consumo pese a la dosis: valle racémico ≥ 400 ng/mL (R-metadona ≥ 250; Eap 2000)' },
    note: 'Agonista μ completo, además antagonista NMDA (de ahí su utilidad en dolor neuropático y su tolerancia cruzada incompleta con otros opioides). Lo que la distingue es la farmacocinética: vida media muy larga y muy variable (8–60 h), de modo que el estado estacionario tarda cinco a diez días y la acumulación mata al tercer o quinto día de una titulación, no el primero. El efecto analgésico dura mucho menos que la vida media, lo que empuja a redosificar antes de tiempo. Se elimina por CYP2B6 (principal) y CYP3A4, con enorme variabilidad y muchas interacciones. Bloquea hERG y prolonga el QT de forma dependiente de la dosis. Las tablas equianalgésicas la sobreestiman: la conversión desde otro opioide no es lineal y exige reducir y titular.' },
  /* INFUSIÓN CONTINUA EN FÁRMACOS QUE SOLO TENÍAN BOLO (v58). Pedido desde el artefacto. De los ocho
     fármacos pedidos, metadona, morfina, furosemida y midazolam ya la tenían; faltaba en estos cuatro.
     Separando lo medido de lo que es práctica habitual, que es como corresponde leer estos números:
       · omeprazol 8 mg/h tras bolo de 80 mg — MEDIDO. Chwiesko 2016 (doi 10.1111/1751-2980.12393, según
         PubMed) comparó esa pauta contra bolos de 40 mg c/12 h en hemorragia digestiva alta no varicosa y
         midió el pH intragástrico durante 72 h. Rango 2–12 mg/h: cubre las pautas de media dosis.
       · naloxona 0,4 mg/h — MEDIDO en su regla. Goldfrank 1986 (doi 10.1016/s0196-0644(86)80994-5, según
         PubMed) determinó la farmacocinética y mostró por simulación que infundir cada hora DOS TERCIOS del
         bolo que logró la reversión mantiene la concentración en el nivel que había 30 min tras ese bolo.
         Por eso el valor por defecto no es un número de protocolo sino el que corresponde a un bolo de
         0,6 mg; el rango 0,05–4 mg/h abarca desde la reversión titulada hasta los 3 mg/h del propio estudio.
       · tramadol 12 mg/h — PRÁCTICA, con un límite sí medido: el techo de 400 mg al día del etiquetado,
         que son 16,7 mg/h, y por eso el rango se corta en 16.
       · fentanilo 0,5 μg/kg/h — PRÁCTICA, y el valor por defecto es deliberadamente el extremo bajo. El
         intervalo descrito de analgosedación en cuidados intensivos es 0,7–10 μg/kg/h, pero en este motor
         cualquier velocidad sobre ~0,4 μg/kg/h deja al paciente que respira solo reteniendo CO₂ a las 24 h,
         y a 1,5 ya en depresión franca. Eso no es un defecto: la infusión de fentanilo es práctica de
         paciente ventilado, y el margen estrecho entre analgesia y depresión respiratoria es justamente lo
         que el simulador debe mostrar. El rango llega a 10 para que se pueda recorrer, y desde v57 existe
         el respirador, que es la respuesta correcta a lo que aparece al subirlo.
       · nota sobre el tramadol: a 12 mg/h el motor da una concentración sobre su rango de referencia
         (100–300 ng/mL), pero 100 mg c/8 h por vía oral —la dosis estándar— también lo supera en este
         mismo motor. La discrepancia es del rango de referencia frente al modelo, no de la velocidad
         elegida, y por eso el valor por defecto se dejó en la equivalencia de 288 mg al día.
     Los cuatro tienen ficha de preparación, de modo que el panel de infusión funciona; a omeprazol y
     fentanilo se les fijó la bolsa, porque la derivada por defecto salía demasiado diluida. */
  { id: 'fentanilo', n: 'Fentanilo', mw: 336.5, ki: { MOR: 1.35 }, g: 'op', route: 'iv', alt: { inf: { ru: 'ugkgh', u: 'μg/kg/h', d: 0.5, r: [0.2, 10] } }, u: 'μg', d: 100, r: [10, 2000], tau: 1, mode: 'unica', F: 1, vd: 4, th: 3.7, path: { CYP3A4: 0.9, renal: 0.1 }, cu: 'ng/mL', cf: 1, ref: [1, 2], refL: 'analgesia', tox: 3, toxL: 'depresión respiratoria', pb: 84,
    tg: [['MOR', 1, 0.55], ['RIGID', 1, 3, 2]], keo: [3, 3],
    note: 'Agonista μ muy liposoluble, inicio rápido. Su corta duración tras un bolo se debe a la redistribución desde el cerebro hacia músculo y grasa, no a la eliminación (t½ terminal 3–4 h); con dosis repetidas los tejidos se saturan y el efecto se prolonga (t½ sensible al contexto). Dosis altas en bolo producen rigidez torácica.' },
  { id: 'atorvastatina', mw: 558.6, n: 'Atorvastatina', g: 'cv', route: 'oral', u: 'mg', d: 40, r: [10, 800], tau: 24, mode: 'cronica', F: 0.14, ka: 0.6, vd: 5.4, cl: 0.536, th: 14, path: { CYP3A4: 0.85, hep: 0.13, renal: 0.02 }, oatp: 1, cu: 'ng/mL', cf: 1000, ref: [5, 40], pb: 98,
    tg: [['HMGCR', -1, 0.4], ['MYOTOX', 1, 6.5, 2]], keo: [0.03, 0.03],
    note: 'Inhibición competitiva de HMG-CoA reductasa → ↑ receptores LDL hepáticos. Sustrato de CYP3A4 y OATP1B1 (SLCO1B1): la exposición alta aumenta el riesgo de miopatía. El selector «OATP1B1» del paciente (variante SLCO1B1 521T>C) baja la captación hepática y sube la exposición: AUC ×2,45 con función pobre y +24 % con función disminuida en 158 voluntarios (Mykkänen 2024, doi 10.1002/cpt.3236); ×1,7 (TC) y ×2,8 (CC) en el estudio pediátrico de Wagner 2024. El modelo usa ×1,42 y ×2,46 con 40 mg. No modela CYP3A5: el efecto de CYP3A5*3 es discordante (AUC ×2,8 con *3/*3 frente a *1/*1 en Park 2022 y asociación significativa en Zubiaur 2021, pero sin diferencia en el ácido de atorvastatina en Shin 2011 ni asociación en Saiz-Rodríguez 2020), así que se deja fuera hasta que haya un efecto consistente.' },
  { id: 'enalapril', mw: 376.4, n: 'Enalapril', g: 'cv', route: 'oral', u: 'mg', d: 10, r: [2.5, 200], tau: 12, mode: 'cronica', F: 0.4, ka: 0.5, vd: 1.7, th: 11, path: { renal: 0.95, hep: 0.05 }, cu: 'ng/mL', cf: 1000, ref: [10, 60], refL: 'enalaprilat', pb: 50,
    tg: [['ACE', -1, 0.25]],
    note: 'Profármaco hidrolizado a enalaprilat (curvas en enalaprilat). Inhibe ECA: ↓ angiotensina II y aldosterona (↑K⁺), ↑ bradicinina. Eliminación renal: acumula en ERC.' },
  { id: 'losartan', mw: 422.9, n: 'Losartán', g: 'cv', route: 'oral', u: 'mg', d: 50, r: [12.5, 600], tau: 24, mode: 'cronica', F: 0.33, ka: 1.2, vd: 0.5, cl: 0.514, th: 0.65 /* v1.0.0-rc.1: fase dominante que implican el aclaramiento y el volumen de la propia ficha (0,693·34/36). La ficha informa además un t½ terminal de 2 h, cuyo volumen implícito es 104 L, tres veces el publicado: es una cola que lleva poca exposición y que un modelo sobre el Vss no reproduce. El aclaramiento lo fija el campo cl, así que este th no cambia la curva */, path: { CYP2C9: 0.4, CYP3A4: 0.05, hep: 0.45, renal: 0.1 }, cu: 'ng/mL', cf: 1000, ref: [50, 300], pb: 98.7,
    tg: [['AT1', -1, 2]],
    met: [{ n: 'EXP3174 (metabolito activo)', via: 'CYP2C9', y: 0.5, vd: 0.15, th: 7, path: { renal: 0.5, hep: 0.5 }, ref: [100, 500], tg: [['AT1', -1, 0.3]] }],
    note: 'Antagonista AT1. La mayor parte del efecto se debe a EXP3174 (10–40 veces más potente, t½ 6–9 h), formado por CYP2C9.' },
  { id: 'amlodipino', mw: 408.9, n: 'Amlodipino', g: 'cv', route: 'oral', u: 'mg', d: 5, r: [2.5, 200], tau: 24, mode: 'cronica', F: 0.64, ka: 0.11, vd: 21, th: 40, path: { CYP3A4: 0.9, renal: 0.1 }, cu: 'ng/mL', cf: 1000, ref: [3, 15], pb: 97,
    tg: [['CAL', -1, 0.5]],
    note: 'Dihidropiridina vasoselectiva: bloquea canales L del músculo liso arteriolar. Inicio lento y t½ larga, por eso la taquicardia refleja es menor que con dihidropiridinas de acción corta.' },
  { id: 'furosemida', mw: 330.7, n: 'Furosemida', g: 'cv', route: 'iv', alt: { inf: { ru: 'mgh', u: 'mg/h', d: 10, r: [2, 40] } }, u: 'mg', d: 40, r: [10, 1000], tau: 12, mode: 'unica', F: 1, vd: 0.13, th: 1.5, path: { renal: 0.65, UGT1A9: 0.35 }, cu: 'mg/L', cf: 1, ref: [1, 10], refL: 'rango diurético', tox: 50, toxL: 'ototoxicidad', pb: 98, renalEff: 1,
    tg: [['NKCC2', -1, 0.5], ['OTOTOX', 0.6, 20, 3]], keo: [3, 3],   // v64: ototoxicidad por el cotransportador de la estría vascular, dependiente de la concentración alcanzada; bajo 20 mg/L se considera segura (Mariano 2019, doi 10.1007/s40620-019-00614-1)
    note: 'Inhibe NKCC2 en la rama ascendente gruesa. Debe secretarse al túbulo (OAT): en ERC llega menos fármaco al sitio de acción y la respuesta cae. Produce hipokalemia e hipomagnesemia, que potencian la prolongación del QT.' },
  { id: 'bisoprolol', mw: 325.4, n: 'Bisoprolol', g: 'cv', route: 'oral', u: 'mg', d: 5, r: [1.25, 200], tau: 24, mode: 'cronica', F: 0.9, ka: 0.47, vd: 2.9, th: 11, path: { renal: 0.5, CYP3A4: 0.4, hep: 0.1 }, cu: 'ng/mL', cf: 1000, ref: [10, 40], pb: 30,
    tg: [['B1', -1, 0.35], ['B2', -1, 8]],
    note: 'Bloqueador β1 cardioselectivo (selectividad que se pierde a dosis altas). Reduce FC y contractilidad y atenúa la respuesta adrenérgica refleja.' },
  { id: 'metoprolol', mw: 267.4, n: 'Metoprolol', g: 'cv', route: 'oral', alt: { iv: { dur: 0.17, F: 1, d: 5, r: [1, 15] } }, u: 'mg', d: 50, r: [12.5, 400], tau: 12, mode: 'cronica',
    /* Ficha FDA metoprolol tartrato 12.3: biodisponibilidad oral ≈ 50 % por primer paso saturable; volumen de distribución
       3,2–5,6 L/kg; unión a albúmina ≈ 10 %; t½ 3–4 h (7–9 h en metabolizador lento de CYP2D6); metabolismo
       predominante por CYP2D6 y menos del 5 % de la dosis oral sin cambios en la orina. El rango de referencia sale del
       mismo texto: el bloqueo β1 del 30–80 % corresponde a 30–540 nmol/L, que con masa molar 267 son 8–144 ng/mL. */
    /* v1.0.0-rc.1: los parámetros vienen de la medición directa de Regårdh, Jordö, Ervik et al., Clin Pharmacokinet
       1981;6:375–388 (doi 10.2165/00003088-198106050-00004), que dio 20 mg EV y 50 mg orales a seis sanos y midió
       biodisponibilidad 50 ± 11 %, aclaramiento total 0,80 ± 0,11 L/min (48 L/h) y t½ 4,2 ± 1,1 h. Con ese aclaramiento
       la extracción hepática es 48/82 = 0,59, y la biodisponibilidad que sale del modelo cae dentro de la desviación
       medida sin invocar la saturación del primer paso. El mismo estudio midió la cirrosis (F 84 %, aclaramiento
       0,61 L/min, t½ 7,2 h), que la batería de literatura contrasta aparte. */
    F: 0.41, ka: 0.35, vd: 4, th: 4, path: { CYP2D6: 0.85, hep: 0.1, renal: 0.05 }, cu: 'ng/mL', cf: 1000, ref: [30, 150], pb: 10,
    tg: [['B1', -1, 0.35], ['B2', -1, 4]],
    note: 'Bloqueador β1 cardioselectivo, con selectividad que se pierde al subir la concentración. Sustrato sensible de CYP2D6: el metabolizador lento y los inhibidores de CYP2D6 multiplican varias veces su concentración y le quitan la cardioselectividad.' },
  { id: 'noradrenalina', mw: 169.2, n: 'Noradrenalina', g: 'va', route: 'inf', ru: 'ugkgmin', u: 'μg/kg/min', d: 0.1, r: [0.01, 2], mode: 'continua', vd: 0.15, th: 0.04, path: { NET: 0.6, hep: 0.4 }, cu: 'pg/mL', cf: 1000, ref: [1000, 10000], pb: 25,
    tg: [['A1', 1, 6], ['B1', 0.7, 7.2], ['B2', 0.1, 30]],
    note: 'Agonista α1 > β1. Eleva la RVS y la PAM; la FC suele no subir o bajar por barorreflejo. Su aclaramiento depende en gran parte de la recaptación neuronal (NET).' },
  { id: 'adrenalina', mw: 183.2, n: 'Adrenalina', g: 'va', route: 'inf', ru: 'ugkgmin', u: 'μg/kg/min', d: 0.05, r: [0.01, 1], mode: 'continua', vd: 0.15, th: 0.04, path: { NET: 0.5, hep: 0.5 }, cu: 'pg/mL', cf: 1000, ref: [500, 5000], pb: 25,
    tg: [['B1', 1, 0.8], ['B2', 1, 0.5], ['A1', 1, 1.6]],
    note: 'Agonista β1, β2 y α1. A dosis bajas predomina β (taquicardia, vasodilatación muscular, broncodilatación, hipokalemia, hiperglucemia, ↑lactato); a dosis altas predomina α1.' },
  { id: 'enoxaparina', mw: 4500, n: 'Enoxaparina', g: 'at', route: 'sc', u: 'mg', d: 40, r: [20, 300], tau: 24, mode: 'repetida', amt: 100, F: 0.92, ka: 0.4, vd: 0.07, th: 4.5, path: { renal: 0.8, hep: 0.2 }, cu: 'UI/mL anti-Xa', cf: 0.001, ref: [0.2, 0.5], refL: 'profilaxis (tratamiento 0,5–1,0)', meta: { m: 'peak', tPost: 4, tgt: [0.2, 0.5], tx: [[1.25, [1, 2], 'tratamiento c/24 h'], [0.75, [0.6, 1], 'tratamiento c/12 h']], n: 'anti-Xa a las 4 h', src: 'CHEST 2012 (Garcia, doi 10.1378/chest.11-2291): profilaxis 0,2–0,5; tratamiento c/12 h 0,6–1,0; c/24 h 1,0–2,0' }, pb: 0,
    tg: [['XAAT', 1, 1.5]],
    note: 'HBPM: potencia antitrombina con acción preferente anti-Xa (1 mg ≈ 100 UI). Eliminación renal: acumula con ClCr < 30 mL/min.' },
  { id: 'heparina', mw: 15000, n: 'Heparina no fraccionada', g: 'at', route: 'inf', ru: 'uikgh', u: 'UI/kg/h', d: 18, r: [5, 40], mode: 'continua', load: 80, vd: 0.06, th: 1.5, path: { plasma: 1 }, cu: 'UI/mL anti-Xa', cf: 0.001, ref: [0.3, 0.7], meta: { m: 'cavg', tgt: [0.3, 0.7], n: 'anti-Xa en infusión', src: 'CHEST 2012 (Garcia, doi 10.1378/chest.11-2291): anti-Xa 0,3–0,7 UI/mL' }, pb: 0,
    tg: [['IIAAT', 1, 3]],
    note: 'Potencia antitrombina frente a trombina (IIa) y Xa. Se controla con TTPa o anti-Xa. Suprime aldosterona (riesgo de hiperkalemia). Antídoto: protamina.' },
  { id: 'dabigatran', mw: 471.5, n: 'Dabigatrán', g: 'at', route: 'oral', u: 'mg', d: 150, r: [75, 300], tau: 12, mode: 'cronica',
    F: 0.065, ka: 1.1, tlag: 0.3, vd: 1.5, th: 12, path: { renal: 0.8, hep: 0.1, plasma: 0.1 }, cu: 'ng/mL', cf: 1000, ref: [60, 275], pb: 35,
    tg: [['IIAD', -1, 0.5]],
    note: 'Inhibidor directo y reversible de la trombina. El volumen y la vida media están ajustados para reproducir el pico y el valle publicados con un solo compartimento; la fase terminal real es algo más larga. Biodisponibilidad baja (~6,5 %) y eliminación renal del 80 %: se acumula en la enfermedad renal y es dializable. Su antídoto específico es el idarucizumab; los inhibidores del factor Xa necesitan otro.' },
  { id: 'apixaban', mw: 459.5, n: 'Apixabán', g: 'at', route: 'oral', u: 'mg', d: 5, r: [2.5, 100], tau: 12, mode: 'cronica', F: 0.5, ka: 0.8, vd: 0.3, th: 12, path: { CYP3A4: 0.25, hep: 0.3, renal: 0.27, plasma: 0.18 }, cu: 'ng/mL', cf: 1000, ref: [50, 250], pb: 87,
    tg: [['FXA', -1, 0.6]],
    note: 'Inhibidor directo y reversible del factor Xa. Sustrato de CYP3A4 y P-gp; ~27 % de eliminación renal.' },
  { id: 'rivaroxaban', mw: 435.9, n: 'Rivaroxabán', g: 'at', route: 'oral', u: 'mg', d: 20, r: [2.5, 200], tau: 24, mode: 'cronica', F: 0.8, ka: 1, vd: 0.7, th: 8, path: { CYP3A4: 0.18, hep: 0.14, renal: 0.36, plasma: 0.32 }, cu: 'ng/mL', cf: 1000, ref: [100, 400], pb: 92,
    tg: [['FXA', -1, 0.6]],
    note: 'Inhibidor directo del factor Xa; prolonga el TP/INR más que apixabán. Sustrato de CYP3A4 y P-gp; ~1/3 se elimina inalterado por riñón.' },
  { id: 'acenocumarol', refX: { sig: 'inr', r: [2, 3], u: '', s: 'los antagonistas de la vitamina K se controlan por INR y no por concentración: 2–3 en la mayoría de las indicaciones, 2,5–3,5 en la prótesis valvular mecánica mitral' }, mw: 353.3, n: 'Acenocumarol', g: 'at', route: 'oral', u: 'mg', d: 4, r: [1, 40], tau: 24, mode: 'cronica', F: 0.6, ka: 1.5, vd: 0.2, th: 9, path: { CYP2C9: 0.75, CYP2C19: 0.1, hep: 0.1, renal: 0.05 }, cu: 'ng/mL', cf: 1000, pb: 98,
    tg: [['VKOR', -1, 0.6, 2]], keo: [0.015, 0.015],
    note: 'Antagonista de vitamina K (inhibe VKORC1). El INR sube con retraso porque depende de la vida media de los factores II, VII, IX y X. Variabilidad por CYP2C9 y VKORC1.' },
  { id: 'metformina', mw: 129.2, n: 'Metformina', g: 'en', route: 'oral', u: 'mg', d: 850, r: [250, 20000], ntr: 2, tlag: 0.5 /* la absorción es por transportadores de cationes en el intestino delgado, no difusión pasiva (Graham 2011, doi 10.2165/11534750-000000000-00000). Tucker 1981 (doi 10.1111/j.1365-2125.1981.tb01206.x) la describe por deconvolución: tras un retardo corto, la dosis disponible se absorbe a ritmo exponencial a lo largo de unas 6 h, con el peak cerca de las 2 h. Con entrada exponencial desde el minuto cero el peak caía en 0,9 h frente a los 2,64–2,75 h de la ficha FDA; con retardo y cadena de tránsito queda en 2,5 h. F, Vd y t½ no cambian, y el AUC tampoco. */, tau: 12, mode: 'cronica', F: 0.55, ka: 1.0, vd: 3.3, th: 5, path: { renal: 0.3, OCT2: 0.7 }, cu: 'mg/L', cf: 1, ref: [0.5, 2], tox: 5, toxL: 'riesgo de acidosis láctica', pb: 0,
    tg: [['AMPK', 1, 0.6], ['LACTOX', 1, 4, 3]],
    note: 'Inhibe el complejo I mitocondrial y activa AMPK: ↓ gluconeogénesis hepática. No se metaboliza; se excreta por filtración y secreción tubular (OCT2/MATE1). Acumula en insuficiencia renal.' },
  { id: 'insulina', mw: 5808, n: 'Insulina regular', g: 'en', route: 'sc', alt: { inf: { ru: 'uih', u: 'UI/h', d: 5, r: [0.5, 20] } }, u: 'UI', d: 10, r: [1, 150], ntr: 2 /* absorción distribuida del depósito subcutáneo: con ktr 0,45 el peak queda en 2,2 h (ficha 1,5–2,5) y la caída aparente en 1,5 h (ficha 2–5) */, tau: 6, mode: 'unica', F: 0.8, ka: 0.45, vd: 0.15, th: 0.1, path: { renal: 0.4, hep: 0.6 }, cu: 'μUI/mL', cf: 1000, ref: [20, 100], refL: 'sobre basal', pb: 0,
    tg: [['INSR', 1, 0.7]], keo: [1.2, 0.8],
    note: 'Por vía SC la absorción limita la cinética (flip-flop): inicio 30 min, pico 2–3 h. Desplaza K⁺ al intracelular. El efecto hipoglucemiante depende de la glucemia basal del paciente.' },
  { id: 'levotiroxina', mw: 776.9, n: 'Levotiroxina', g: 'en', route: 'oral', u: 'μg', d: 100, r: [25, 2000], tau: 24, mode: 'cronica', F: 0.7, ka: 0.8, vd: 0.15, th: 168, path: { hep: 0.6, UGT1A1: 0.15, SULT1A1: 0.05, renal: 0.2 }, cu: 'μg/dL', cf: 0.1, ref: [5, 12], refL: 'T4 total (aporte)', pb: 99.9,
    tg: [['TR', 1, 1.5]], keo: [0.02, 0.02],
    note: 'T4 exógena (t½ ≈ 7 d). Efecto genómico lento vía TRβ/α. El modelo parte de un paciente eutiroideo: dosis altas muestran tirotoxicosis. Los IBP reducen su absorción.' },
  { id: 'prednisona', mw: 358.4, n: 'Prednisona', g: 'en', route: 'oral', u: 'mg', d: 40, r: [5, 1000], tau: 24, mode: 'repetida', F: 0.85, ka: 1.5, vd: 0.9, th: 3, path: { CYP3A4: 0.5, hep: 0.3, renal: 0.2 }, cu: 'ng/mL', cf: 1000, ref: [100, 600], refL: 'prednisolona', pb: 75,
    tg: [['GR', 1, 0.5], ['MR', 0.25, 2]], keo: [0.12, 0.08],
    note: 'Profármaco convertido a prednisolona (curvas en prednisolona). Efecto genómico con latencia de horas: hiperglucemia, linfopenia y supresión inflamatoria. Actividad mineralocorticoide modesta.' },
  { id: 'hidrocortisona', mw: 362.5, n: 'Hidrocortisona', g: 'en', route: 'iv', u: 'mg', d: 100, r: [25, 1000], tau: 8, mode: 'repetida', F: 1, vd: 0.54 /* v1.0.0-rc.1: Vdss publicado en el punto de 40 mg de la tabla 2 de su ficha (37,5 L). Antes era 0,9, el límite de volumen libre: reproducía mejor el peak de 10 minutos pero dejaba el volumen 1,7 veces sobre lo medido */, th: 1.7, path: { CYP3A4: 0.6, hep: 0.3, renal: 0.1 }, cu: 'μg/dL', cf: 100, ref: [20, 150], pb: 90,
    tg: [['GR', 1, 0.6], ['MR', 1, 0.5]], keo: [0.12, 0.08],
    note: 'Cortisol: glucocorticoide con actividad mineralocorticoide plena a dosis altas (retención de Na⁺, pérdida de K⁺).' },
  { id: 'kcl', refX: { sig: 'k', r: [3.5, 5.0], u: 'mEq/L', s: 'el cloruro de potasio se ajusta contra el potasio sérico, no contra una concentración del fármaco: rango normal 3,5–5,0 mEq/L, y la reposición busca volver a él' }, n: 'Cloruro de potasio', g: 'el', route: 'ivc', dur: 1, alt: { inf: { ru: 'meqh', u: 'mEq/h', d: 10, r: [2, 20] } }, u: 'mEq', d: 20, r: [5, 200], tau: 8, mode: 'unica', F: 1, vd: 1.15, th: 6, path: { renal: 1 }, cu: 'ΔK⁺ mEq/L', cf: 1, pb: 0,
    direct: { k: 1 },
    note: 'Aporte de K⁺ (infusión en 1 h). Se distribuye al intracelular y se excreta por riñón; con ERC o fármacos que retienen K⁺ (IECA, ARA-II, AINE, heparina) aumenta el riesgo de hiperkalemia.' },
  { id: 'mgso4', refX: { sig: 'mg', r: [4.8, 8.4], u: 'mg/dL', s: 'en la profilaxis de la eclampsia el objetivo es el magnesio sérico, y su rango terapéutico (4,8–8,4 mg/dL) está por encima del normal (1,7–2,4), así que estar en objetivo se ve como una cifra alta. La escalera de toxicidad sigue en 8,5–12,2 mg/dL con pérdida de reflejos y por encima de 12 con parálisis respiratoria. Conviene saber que el rango es de consenso y no de ensayo: la revisión farmacocinética de Okusanya (doi 10.1111/1471-0528.13753) concluye que la concentración mínima eficaz es probablemente más baja' }, n: 'Sulfato de magnesio', g: 'el', route: 'ivc', dur: 0.5, alt: { inf: { ru: 'gh', u: 'g/h', d: 1.5, r: [0.5, 4] } }, u: 'g', d: 4, r: [0.5, 30], tau: 24, mode: 'unica', amt: 98.6, F: 1, vd: 0.35, th: 4, path: { renal: 1 }, cu: 'ΔMg²⁺ mg/dL', cf: 0.1, pb: 0,
    direct: { mg: 1 },
    tg: [['NMDA', -1, 1.2], ['CAL', -0.35, 2], ['NMJ', -1, 5.5, 3]],
    note: 'Antagonista fisiológico del Ca²⁺ y bloqueador NMDA. Útil en eclampsia y torsades de pointes. La hipermagnesemia abole reflejos y deprime la respiración; antídoto: gluconato de calcio. Para mantención: 1 g cada 1 h.' },
  { id: 'cagluc', refX: { sig: 'ca', r: [8.5, 10.5], u: 'mg/dL', s: 'el gluconato de calcio se titula contra el calcio sérico o la corrección del trazado electrocardiográfico, no contra su propia concentración' }, n: 'Gluconato de calcio', g: 'el', route: 'ivc', dur: 0.17, u: 'g', d: 1, r: [0.5, 10], tau: 6, mode: 'unica', amt: 93, F: 1, vd: 0.2, th: 1.5, path: { plasma: 1 }, cu: 'ΔCa²⁺ mg/dL', cf: 0.1, pb: 0,
    direct: { ca: 1 },
    tg: [['MEMB', 1, 0.6]],
    note: 'Eleva el Ca²⁺ sérico y estabiliza la membrana miocárdica en hiperkalemia (no baja el K⁺). Incompatible con ceftriaxona en la misma vía.' },
  { id: 'amoxicilina', mw: 365.4, n: 'Amoxicilina', g: 'ai', route: 'oral', u: 'mg', d: 500, r: [250, 6000], tau: 8, mode: 'repetida', F: 0.8, ka: 0.8, vd: 0.42, cl: 0.283, th: 1.1, path: { renal: 0.6, hep: 0.4 }, cu: 'mg/L', cf: 1, ref: [2, 12], refL: 'sobre CIM (≈2 mg/L)', pb: 18, pkpd: { idx: 'ft', tgt: 40, bp: [['S. pneumoniae (no meníngeo)', 0.5], ['Enterobacterales (cistitis)', 8]] },
    tg: [['PBP', -0.8, 0.2, 2], ['MICROB', 1, 1], ['GABAI', -1, 41.5, 3]], keo: [0.12, 0.12],   // CE50 ≈ 230 mg/L: 2,1 × el umbral de 109,7 mg/L en estado estacionario (Lalanne 2023, doi 10.3390/antibiotics12040680)
    note: 'β-lactámico tiempo-dependiente (objetivo: fT > CIM ≥ 40–50 %). Sin actividad frente a cepas productoras de β-lactamasa.' },
  { id: 'amoxiclav', mw: 365.4, n: 'Amoxicilina + ác. clavulánico', g: 'ai', route: 'oral', u: 'mg', d: 875, r: [250, 6000], tau: 12, mode: 'repetida', F: 0.8, ka: 0.8, vd: 0.42, cl: 0.283, th: 1.1, path: { renal: 0.6, hep: 0.4 }, cu: 'mg/L', cf: 1, ref: [2, 12], refL: 'sobre CIM (≈2 mg/L)', pb: 18, pkpd: { idx: 'ft', tgt: 40, bp: [['S. pneumoniae (no meníngeo)', 0.5], ['Enterobacterales (cistitis)', 8]] },
    tg: [['PBP', -0.8, 0.2, 2], ['BLAC', -1, 0.5], ['MICROB', 1, 0.7], ['COLEST', 1, 6, 3], ['GABAI', -1, 24.1, 3]], keo: [0.12, 0.12],   // mismo umbral que la amoxicilina (Lalanne 2023)
    note: 'El clavulánico inhibe β-lactamasas y amplía el espectro. Más diarrea que amoxicilina sola; hepatotoxicidad colestásica rara.' },
  { id: 'ceftriaxona', mw: 554.6, n: 'Ceftriaxona', g: 'ai', route: 'ivc', dur: 0.5, alt: { inf: { ru: 'mgh', u: 'mg/h', d: 85, r: [20, 250] } }, u: 'mg', d: 2000, r: [250, 4000], tau: 24, mode: 'repetida', F: 1, vd: 0.14, th: 7, path: { renal: 0.6, hep: 0.4 }, cu: 'mg/L (total)', cf: 1, ref: [10, 200], refL: 'total; fracción libre 5–15 %', pb: 90, pkpd: { idx: 'ft', tgt: 60, fu: 0.1, bp: [['Enterobacterales', 1], ['S. pneumoniae', 0.5]] },
    tg: [['PBP', -1, 0.05, 2], ['MICROB', 1, 0.6], ['COLEST', 0.5, 4, 3], ['GABAI', -1, 2.4, 3]], keo: [0.12, 0.12],   // CE50 ≈ 525 mg/L totales: encefalopatía descrita con concentraciones altas en diálisis (Suzuki 2019, doi 10.2169/internalmedicine.1785-18)
    note: 'Cefalosporina de 3ª generación con alta unión a albúmina (85–95 %, saturable): en hipoalbuminemia sube la fracción libre y el aclaramiento. Eliminación biliar y renal. Precipita con calcio.' },
  { id: 'azitromicina', mw: 748.9, qtd: [5, 0.4, 'ΔQTc ≈ 5 ms con 500 mg (Cmax ≈ 0,4 mg/L)'], n: 'Azitromicina', g: 'ai', route: 'oral', alt: { ivc: { dur: 2 } }, u: 'mg', d: 500, r: [250, 4000], tau: 24, mode: 'repetida', F: 0.37, ka: 0.4, vd: 8, th: 40, path: { hep: 0.88, renal: 0.12 }, cu: 'mg/L', cf: 1, ref: [0.1, 0.4], refL: 'plasmático (tejido ≫ plasma)', pkpd: { idx: 'auc', tgt: 25, bp: [['S. pneumoniae sensible (CIM90)', 0.25], ['H. influenzae', 2]], src: 'fAUC24/CIM ≥ 25–30 en neumococo (Kays 2001, Noreddin 2009)' }, pb: 20,
    tg: [['RIB50S', -1, 0.3], ['MOTIL', 1, 0.8], ['HERG', -1, 5]],
    note: 'Macrólido: se concentra en tejidos y macrófagos (Vd real ≈ 31 L/kg; aquí Vd aparente plasmático). Agonista de motilina (diarrea) y bloqueador débil de hERG.' },
  { id: 'tld', mw: 806.9, n: 'Tenofovir/lamivudina/dolutegravir', g: 'ai', route: 'oral', u: 'comp.', d: 1, r: [1, 6], tau: 24, mode: 'cronica', amt: 50, F: 0.7, ka: 1.9, vd: 0.25, th: 14, path: { UGT1A1: 0.6, CYP3A4: 0.2, renal: 0.05, plasma: 0.15 }, cu: 'μg/mL (DTG)', cf: 1, ref: [1, 4], pb: 99,
    inh: { OCT2: [0.9, 0.25] },   // ajustado a Song 2016 (metformina AUC ×1,79 con 50 mg c/24 h y ×2,45 con c/12 h)
    tg: [['INSTI', -1, 0.08], ['RT', -1, 0.08]],
    note: 'TDF/3TC (inhibidores de transcriptasa inversa) + dolutegravir (inhibidor de integrasa); curvas en DTG. El DTG inhibe OCT2/MATE1: ↑ metformina y ↑ creatinina sérica sin cambio real de la TFG. Los cationes polivalentes orales (Ca, Mg, Fe, antiácidos) reducen su absorción.' },
  { id: 'salbutamol', mw: 239.3, n: 'Salbutamol', g: 'rd', route: 'inh', u: 'μg', d: 200, r: [100, 10000], tau: 6, mode: 'unica', F: 0.25, ka: 6, vd: 2.5, th: 4.5, path: { SULT1A1: 0.5, renal: 0.5 }, cu: 'ng/mL', cf: 1, ref: [4, 20], refL: 'sistémico tras nebulización (Schulz 2020)', pb: 10,
    tg: [['B2', 1, 6]],
    loc: { n: 'Fracción pulmonar', fr: 1, th: 3, tg: [['B2AW', 1, 0.5]] },
    note: 'Agonista β2 de acción corta. El efecto bronquial depende de la fracción depositada en el pulmón; la fracción sistémica explica temblor, taquicardia, hipokalemia e hiperglucemia a dosis nebulizadas.' },
  /* v59, contrastado con la ficha FDA de Pulmicort Flexhaler (sección 12.3): clearance sistémico 1,0–1,4 L/min (se usa 1,2 L/min =
     1,03 L/h/kg; antes salía 0,74 de Vd y t½), Vd 3 L/kg, t½ 2–3 h, disponibilidad 39 % de la dosis medida. Cmax en estado
     estacionario 0,6 nmol/L con 180 μg/día y 1,6 nmol/L con 360 μg c/12 h, es decir 0,57–0,77 ng/mL llevado a 400 μg. Con
     ka 4 /h el modelo daba 1,95 ng/mL (3,4 veces); ka 1,2 /h (calibrado) da 0,80 ng/mL con Tmax 20 min (ficha: 10 min). */
  { id: 'budesonida', refN: 'inhalada actúa sobre la vía aérea por contacto: la concentración plasmática mide la fracción absorbida, que es efecto adverso sistémico y no efecto buscado, así que no hay rango terapéutico en plasma', mw: 430.5, n: 'Budesonida inhalada', g: 'rd', route: 'inh', u: 'μg', d: 400, r: [100, 4000], tau: 12, mode: 'cronica', F: 0.39, ka: 1.2, vd: 3, cl: 1.03, th: 2.8, path: { CYP3A4: 0.95, renal: 0.05 }, cu: 'ng/mL', cf: 1, pb: 88,
    tg: [['GR', 1, 40]],
    loc: { n: 'Fracción pulmonar', fr: 1, th: 6, tg: [['GRAW', 1, 0.5]], keo: [0.05, 0.05] },
    note: 'Glucocorticoide inhalado con alto primer paso por CYP3A4 (~90 %): efecto sistémico mínimo salvo con inhibidores potentes de CYP3A4.' },
  { id: 'omeprazol', mw: 345.4, n: 'Omeprazol', g: 'rd', route: 'oral', alt: { ivc: { dur: 0.5 }, inf: { ru: 'mgh', u: 'mg/h', d: 8, r: [2, 12] } }, u: 'mg', d: 20, r: [10, 320], tau: 24, mode: 'cronica', F: 0.5, ka: 1.5, vd: 0.3, th: 1, path: { CYP2C19: 0.93, CYP3A4: 0.07 }, cu: 'ng/mL', cf: 1000, ref: [200, 1000], pb: 95,
    inh: { CYP2C19: [0.9, 1.5, 36] },   // inhibidor dependiente del tiempo de CYP2C19: el efecto persiste ~1,5 días tras cada dosis
    tg: [['HKATP', -1, 0.4]], keo: [0.6, 0.03],
    note: 'Inhibidor irreversible de la H⁺/K⁺-ATPasa: la supresión ácida dura más que su t½ plasmática (~1 h). Metabolizado por CYP2C19 (los metabolizadores lentos tienen mayor efecto) e inhibidor moderado de CYP2C19.' },
  { id: 'ondansetron', mw: 293.4, qtd: [20, 264, 'ficha FDA: 32 mg EV, ΔQTcF ≈ 20 ms con Cmax ≈ 264 ng/mL (motivo del retiro de esa dosis)'], n: 'Ondansetrón', g: 'rd', route: 'iv', u: 'mg', d: 4, r: [2, 64], tau: 8, mode: 'unica', F: 1, vd: 2, th: 4, path: { CYP3A4: 0.5, CYP2D6: 0.1, CYP1A2: 0.15, hep: 0.2, renal: 0.05 } /* v1.0.0-rc.1: la ficha FDA de ondansetrón nombra CYP1A2 entre las enzimas que lo metabolizan, junto a CYP3A4 y CYP2D6; antes esa fracción estaba en el cajón genérico «hep» */, cu: 'ng/mL', cf: 1000, ref: [20, 60], pb: 73,
    tg: [['HT3', -1, 0.3], ['HERG', -1, 8]],
    note: 'Antagonista 5-HT3 (vagal y zona gatillo). Prolonga el QT de forma dosis-dependiente. El bloqueo 5-HT3 espinal puede reducir la analgesia del tramadol.' },
  { id: 'midazolam', n: 'Midazolam', mw: 325.8, ki: { GABAA: 2.3 }, g: 'se', route: 'iv', alt: { inf: { ru: 'mgh', u: 'mg/h', d: 3, r: [0.5, 20] }, oral: { F: 0.32, fg: 0.57, ka: 3, tlag: 0.15, d: 7.5, u: 'mg', r: [1, 30] } }, u: 'mg', d: 3, r: [0.5, 50], tau: 4, mode: 'unica', F: 1, vd: 1.1, th: 2.5, path: { CYP3A4: 0.95, renal: 0.05 }, cu: 'ng/mL', cf: 1000, ref: [40, 100], refL: 'sedación consciente', pb: 97,
    tg: [['GABAA', 1, 0.8]], keo: [4, 4],
    note: 'Modulador alostérico positivo del GABA-A (sitio benzodiacepínico). Sustrato sensible de CYP3A4. Antídoto: flumazenil.' },
  { id: 'diazepam', n: 'Diazepam', mw: 284.7, ki: { GABAA: 15 }, g: 'se', route: 'oral', alt: { iv: { dur: 0.05 } }, u: 'mg', d: 10, r: [2, 200], tau: 8, mode: 'unica', F: 0.95, ka: 1.5, vd: 1.1, th: 43, path: { CYP2C19: 0.5, CYP3A4: 0.45, renal: 0.05 }, cu: 'ng/mL', cf: 1000, ref: [100, 700], pb: 98,
    tg: [['GABAA', 1, 0.8]], keo: [3, 3],
    note: 'Benzodiacepina de acción prolongada; su metabolito nordiazepam (t½ > 50 h, no modelado) prolonga el efecto. Metabolismo por CYP2C19 y CYP3A4.' },
  { id: 'propofol', mw: 178.3, n: 'Propofol', g: 'se', route: 'inf', ru: 'mgkgh', u: 'mg/kg/h', d: 2, r: [0.5, 12], mode: 'continua', load: 1.5, vd: 3.5, th: 1.5, path: { UGT1A9: 0.6, plasma: 0.4 }, cu: 'μg/mL', cf: 1, ref: [1, 2], refL: 'sedación (anestesia 3–6)', pb: 98,
    // A diferencia de las benzodiazepinas (moduladores, con techo), el propofol abre el canal directamente a
    // concentraciones altas (GABAD, CE50 ≈ 3,2 μg/mL): de sedación (1–2 μg/mL, RASS −2 a −3) pasa a anestesia general
    // (≥ 4–5 μg/mL, RASS −5, con brote-supresión en el EEG). Antes 10 mg/kg/h dejaba al paciente en RASS −3.
    tg: [['GABAA', 1, 0.7], ['GABAD', 1, 2.6, 2.5], ['VASOD', 1, 1]], keo: [16, 16],   // t½ke0 2,6 min (Marsh 1991, ke0 0,26 min⁻¹): la inducción con un bolo ocurre en 30–60 s, no en 15 min
    note: 'Agonista/modulador GABA-A. Vasodilatación e inotropismo negativo directos con atenuación del barorreflejo: hipotensión sin taquicardia compensadora. Bolo opcional de inducción 1,5 mg/kg. Con infusiones prolongadas existe el síndrome de infusión (incidencia ~1–3 % en adultos críticos; mortalidad asociada a >5 mg/kg/h: Hemphill 2019, Roberts 2009, Li 2022); véase la alerta con defecto de β-oxidación. La alerta «riesgo de síndrome por infusión» avisa cuando la velocidad supera el umbral del paciente (4 mg/kg/h; ~2 mg/kg/h con cuadro crítico y vasopresor; menos con obesidad, edad pediátrica o defecto mitocondrial) tras 24 h, o 12 h si hay factores, y sube de gravedad con el número de factores. El umbral de 4 mg/kg/h baja con los factores de riesgo (el defecto de β-oxidación, la edad pediátrica, las catecolaminas, los corticoides), porque hay casos por debajo de 4 mg/kg/h (Krajčová 2015, Crit Care; Li 2022, J Crit Care), y una exposición breve sigue siendo segura aun con un trastorno mitocondrial (Finsterer 2016, J Child Neurol). En el paciente crítico (shock séptico, ECC o estatus, más vasopresores) hay un aporte aparte, casi plano entre 2 y 6 mg/kg/h: con shock séptico y noradrenalina, 2,2 mg/kg/h da la alerta a las ~113 h y ~250 mg/kg acumulados (Li 2022: mediana de 125 h y 276 mg/kg con 2,2 mg/kg/h; Roberts 2009: 91 % de los casos recibía vasopresor y casi todos menos de 5 mg/kg/h) y con 4 mg/kg/h a las ~49 h; sin vasopresor, o con vasopresor y sin cuadro crítico, no aparece. Los factores son calibración propia anclada a esos dos estudios. La magnitud del defecto es calibración propia, anclada así: el paciente sano alcanza lactato ≥4 mmol/L a ~250 mg/kg acumulados con 8 mg/kg/h (la mediana de inicio del síndrome fue de 276 mg/kg en Li 2022) y el defecto lo adelanta a ~190 mg/kg con 6 mg/kg/h.' },
  /* ===== Anestésicos inhalados =====
     Lo que fija el usuario es la fracción INSPIRADA (lo que marca el vaporizador) y lo que el modelo informa
     es la fracción ESPIRADA o alveolar, que es la que se titula en pabellón y la que equilibra con el cerebro.
     La referencia no es un rango de concentración sino la MAC del paciente: 1 MAC impide el movimiento ante la
     incisión en la mitad de los pacientes, 0,34 MAC es la MAC-despierto y la zona de trabajo son 0,7–1,3 MAC.
     La MAC baja un 6 % por década (Mapleson 1996, doi 10.1093/bja/76.2.179, según PubMed), de modo que el mismo
     porcentaje en el vaporizador es una profundidad distinta según la edad: ver macOf.
     Quien manda en la VELOCIDAD es la solubilidad en sangre, el coeficiente de partición sangre:gas λ. Cuanto
     MENOS soluble, menos gas hay que disolver para que suba la presión parcial alveolar, así que FA/FI sube
     antes y, al cerrar el vaporizador, baja antes: desflurano λ 0,42, sevoflurano 0,65, isoflurano 1,4.
     La eliminación es por exhalación (vía `pulmon`), no por hígado ni riñón: la insuficiencia de uno u otro no
     prolonga el despertar. La excepción es la fracción del sevoflurano que sí se metaboliza (CYP2E1), que no
     pesa en la cinética pero es el origen del flúor inorgánico.
     v61: `kpb` son los coeficientes tejido:sangre medidos en tejidos humanos por Yasuda, Targ y Eger (Anesth Analg
     1989;69:370) para cerebro, corazón, hígado, riñón, músculo y grasa; pulmón, intestino y «resto» (glándulas y
     otros órganos muy perfundidos por litro) toman el valor del grupo ricamente vascularizado, la piel el del músculo y el
     hueso, de matriz mineral y pobre en lípidos, 0,15 veces el del músculo (supuestos). `cl` es la
     ventilación alveolar basal, 4,8 L/h por kg de masa magra (5,6 L/min a 70 kg): calibrada dentro del rango fisiológico
     para reproducir Yasuda 1991 (doi 10.1097/00000542-199103000-00017; voluntarios, 30 min): FA/FI a 30 min 0,91 / 0,71
     (medido 0,90 desflurano / 0,73 isoflurano) y FA/FA0 a 5 min de la salida 0,13 / 0,31 (medido 0,14 / 0,22; la salida
     del isoflurano queda más lenta que la medida). Durante la simulación la ventilación sigue a la PaCO₂ (fbSeries).
     `vd` y `th` ya no entran en la cinética de estos tres: quedan como valores de ficha. */
  { id: 'sevoflurano', mw: 200.1, n: 'Sevoflurano', g: 'se', route: 'insp', u: '% vol', d: 2, r: [0.2, 8], mode: 'continua',
    mac: 1.80, lam: 0.65, kpb: { snc: 1.7, corazon: 1.8, higado: 1.8, rinones: 1.2, pulmones: 1.7, intestino: 1.8, musculo: 3.1, piel: 3.1, resto: 1.7, hueso: 0.45, grasa: 48 }, cl: 4.8, F: 1, vd: 1.5, th: 0.22, path: { pulmon: 0.95, CYP2E1: 0.05 }, cu: '% vol', cf: 1,
    ref: [1.26, 2.34], refL: '0,7–1,3 MAC a los 40 años; la MAC del paciente cambia con la edad', pb: 0, keo: [14, 14],   // t½ke0 ≈ 3 min
    tg: [['GABAA', 1, 0.2785], ['GABAD', 1, 0.7891, 2.4], ['VASOD', 1, 0.9284], ['RYR', 1, 4]],
    note: 'Volátil halogenado de olor suave: sirve para inducción inhalatoria, sobre todo en pediatría. Deprime la ventilación y vasodilata. Se metaboliza un 3–5 % por CYP2E1, con liberación de flúor inorgánico; con cal sodada seca y caliente forma compuesto A. Su firma en el EEG se parece a la del propofol —alfa frontal y ondas lentas— pero con más theta.' },
  { id: 'desflurano', mw: 168.0, n: 'Desflurano', g: 'se', route: 'insp', u: '% vol', d: 6, r: [1, 18], mode: 'continua',
    mac: 6.6, lam: 0.42, kpb: { snc: 1.3, corazon: 1.3, higado: 1.3, rinones: 1.0, pulmones: 1.3, intestino: 1.3, musculo: 2.0, piel: 2.0, resto: 1.3, hueso: 0.3, grasa: 27 }, cl: 4.8, F: 1, vd: 0.9, th: 0.1, path: { pulmon: 1 }, cu: '% vol', cf: 1,
    ref: [4.62, 8.58], refL: '0,7–1,3 MAC a los 40 años; la MAC del paciente cambia con la edad', pb: 0, keo: [14, 14],
    tg: [['GABAA', 1, 0.3404], ['GABAD', 1, 0.9646, 2.4], ['VASOD', 1, 1.1348], ['RYR', 1, 4]],
    note: 'El menos soluble de los tres (λ 0,42): sube y baja más rápido que ningún otro, lo que lo hace útil en casos largos y en el paciente obeso. Es irritante de la vía aérea —no sirve para inducción inhalatoria— y el aumento brusco de la concentración provoca descarga simpática con taquicardia e hipertensión. Prácticamente no se metaboliza.' },
  { id: 'isoflurano', mw: 184.5, n: 'Isoflurano', g: 'se', route: 'insp', u: '% vol', d: 1.2, r: [0.1, 5], mode: 'continua',
    mac: 1.17, lam: 1.4, kpb: { snc: 1.6, corazon: 1.6, higado: 1.8, rinones: 1.0, pulmones: 1.6, intestino: 1.8, musculo: 2.9, piel: 2.9, resto: 1.6, hueso: 0.4, grasa: 45 }, cl: 4.8, F: 1, vd: 2.8, th: 0.6, path: { pulmon: 0.998, hep: 0.002 }, cu: '% vol', cf: 1,
    ref: [0.82, 1.52], refL: '0,7–1,3 MAC a los 40 años; la MAC del paciente cambia con la edad', pb: 0, keo: [11, 11],   // t½ke0 ≈ 3,8 min
    tg: [['GABAA', 1, 0.3017], ['GABAD', 1, 0.8549, 2.4], ['VASOD', 1, 1.0058], ['RYR', 1, 4]],
    note: 'El más soluble de los tres (λ 1,4): sube y baja más lento, y el despertar se alarga en los casos largos. Barato y de uso extendido. Vasodilatador coronario y sistémico.' },
  { id: 'dexmedetomidina', mw: 200.3, n: 'Dexmedetomidina', g: 'se', route: 'inf', ru: 'ugkgh', u: 'μg/kg/h', d: 0.5, r: [0.1, 2.5], mode: 'continua', vd: 1.6, th: 2, path: { UGT1A9: 0.35, hep: 0.6, renal: 0.05 }, cu: 'ng/mL', cf: 1, ref: [0.3, 1.25], pb: 94,
    tg: [['A2', 1, 0.6], ['A2P', 1, 4, 2]], keo: [2, 2],
    note: 'Agonista α2 central (locus coeruleus): sedación con escasa depresión respiratoria, bradicardia e hipotensión. A concentraciones altas, la activación α2B vascular produce hipertensión transitoria.' },
  /* Ketamina: F i.m. ≈ 0,64 y EC50 del efecto presor 468 ng/mL, EC50 de la frecuencia cardíaca 7 580 ng/mL
     (Abuhelwa 2022, doi 10.1002/cpt.2640, según PubMed); F oral 0,45 con alto primer paso y norketamina/ketamina ≈ 2,8
     a la hora (Brunette 2011, doi 10.1111/j.1460-9592.2011.03548.x, según PubMed). */
  // Vías alternativas: la sedación para procedimientos no se da en infusión sino en bolo EV (1–2 mg/kg) o
  // i.m. (4–5 mg/kg). La biodisponibilidad i.m. es 0,64 (Abuhelwa 2022, doi 10.1002/cpt.2640, según PubMed) y
  // la absorción, rápida (pico a los 15–20 min). El bolo EV se pasa en 2 min: el empuje rápido da nistagmo y
  // fenómenos perceptivos.
  { id: 'ketamina', mw: 237.7, n: 'Ketamina', g: 'se', route: 'inf', ru: 'mgkgh', u: 'mg/kg/h', d: 0.3, r: [0.05, 3], mode: 'continua', load: 1, vd: 3, th: 2.5,
    alt: { iv: { dur: 0.033, u: 'mg', d: 100, r: [10, 600] }, im: { F: 0.64, ka: 15, u: 'mg', d: 280, r: [50, 1000] } }, path: { CYP3A4: 0.5, CYP2B6: 0.35, hep: 0.15 }, cu: 'μg/mL', cf: 1, ref: [0.1, 1], refL: 'analgesia 0,1–0,2; anestesia 0,6–2', pb: 27, keo: [40, 40],   // t½ke0 ≈ 1 min: el bolo de inducción actúa en 30–60 s
    tg: [['NMDA', -1, 0.5], ['NMDAD', -1, 2.2, 2.5], ['NET', -1, 0.47]],
    met: [{ n: 'Norketamina', via: ['CYP3A4', 'CYP2B6'], y: 1, vd: 3.2, th: 5, pb: 50, path: { hep: 0.85, renal: 0.15 }, tg: [['NMDA', -1, 0.3]] }],
    note: 'Antagonista NMDA: anestesia disociativa con ventilación y reflejos de vía aérea conservados, broncodilatación y analgesia a dosis subanestésicas (0,1–0,2 mg/kg/h). Sube la presión y la frecuencia por bloqueo de la recaptación de noradrenalina (no usar como único agente en disección aórtica o cardiopatía isquémica inestable). Aumenta las secreciones y da fenómenos perceptivos al despertar, que las benzodiazepinas atenúan. El índice biespectral NO sirve para medir su profundidad: sube en lugar de bajar.' },
  { id: 'sertralina', mw: 306.2, qtd: [1.5, 90, 'estudio QT exhaustivo: efecto mínimo a dosis terapéutica'], n: 'Sertralina', g: 'ps', route: 'oral', u: 'mg', d: 50, r: [25, 3000], tau: 24, mode: 'cronica', F: 0.44, ka: 0.11, vd: 25, vss: 14, th: 26, path: { CYP2C19: 0.3, CYP3A4: 0.3, CYP2D6: 0.1, hep: 0.3 }, cu: 'ng/mL', cf: 1000, ref: [10, 50], meta: { m: 'trough', tgt: [10, 50], n: 'rango terapéutico', grado: 2, alertLab: 150, src: 'AGNP 2026 (Hart 2026, doi 10.1055/a-2860-7861): valle en estado estacionario, muestra 24 h tras la dosis. Estado estacionario en 5–8 d. Nivel de alerta de laboratorio 150 ng/mL. Monitorización recomendada (grado 2). El límite inferior viene de estudios PK/PD en condiciones naturalistas y lo respalda la ocupación del 80 % del transportador de serotonina a 10 ng/mL; sobre 50 ng/mL se describe menor eficacia y más reacciones adversas' }, pb: 98,
    inh: { CYP2D6: [0.4, 1] },   // validado sin cambios: 50 mg → desipramina AUC ×1,23 (Preskorn 1994) y ×1,37 (Alderman 1997)
    tg: [['SERT', -1, 0.25], ['HERG', -1, 10]],
    note: 'ISRS con inhibición leve a moderada (dosis-dependiente) de CYP2D6. La depleción de serotonina plaquetaria aumenta el riesgo de sangrado. El efecto antidepresivo requiere 2–6 semanas (no modelado).' },
  { id: 'escitalopram', mw: 324.4, qtd: [4.5, 21, 'ficha FDA: 20 mg/día, ΔQTcF 4,5 ms con Cmax ≈ 21 ng/mL'], n: 'Escitalopram', g: 'ps', route: 'oral', u: 'mg', d: 10, r: [5, 800], tau: 24, mode: 'cronica', F: 0.8, ka: 0.22, vd: 12, th: 30, path: { CYP2C19: 0.4, CYP3A4: 0.35, CYP2D6: 0.2, renal: 0.05 }, cu: 'ng/mL', cf: 1000, ref: [20, 40], meta: { m: 'trough', tgt: [20, 40], n: 'rango terapéutico', grado: 2, alertLab: 160, src: 'AGNP 2026 (Hart 2026, doi 10.1055/a-2860-7861): valle en estado estacionario, muestra 24 h tras la dosis. Estado estacionario en 6–7 d. Nivel de alerta de laboratorio 160 ng/mL. Monitorización recomendada (grado 2). El rango sale de una revisión sistemática con metaanálisis (Eichentopf 2022) y el límite inferior lo respalda la ocupación del 80 % del transportador de serotonina; el superior es un máximo terapéutico, no un umbral de tolerabilidad' }, pb: 56,
    inh: { CYP2D6: [0.7, 0.5] },   // ajustado a la ficha FDA: 20 mg × 21 días → metoprolol AUC ×1,82
    tg: [['SERT', -1, 0.25], ['HERG', -1, 4]],
    note: 'ISRS muy selectivo. Prolongación del QT dosis-dependiente. Metabolismo por CYP2C19: el omeprazol y los metabolizadores lentos aumentan su exposición.' },
  { id: 'fluoxetina', mw: 309.3, qtd: [2, 250, 'efecto pequeño a dosis terapéutica'], n: 'Fluoxetina', g: 'ps', route: 'oral', u: 'mg', d: 20, r: [10, 1500], tau: 24, mode: 'cronica', F: 0.8, ka: 0.19, vd: 12, th: 120, path: { CYP2D6: 0.6, CYP2C9: 0.2, CYP3A4: 0.15, renal: 0.05 }, cu: 'ng/mL', cf: 1000, ref: [150, 300], refL: 'suma con norfluoxetina', meta: { m: 'trough', tgt: [150, 300], sumMet: true, n: 'fluoxetina + norfluoxetina', grado: 3, alertLab: 1000, src: 'AGNP 2026 (Hart 2026, doi 10.1055/a-2860-7861): valle en estado estacionario de la suma con el metabolito activo, muestra 24 h tras la dosis. Estado estacionario en más de 20 d. Nivel de alerta de laboratorio 1000 ng/mL. Monitorización útil (grado 3): no se ha hallado relación entre concentración y respuesta, y el rango describe lo esperable con 20 mg/d, no un objetivo a alcanzar' }, pb: 94.5,
    // La inhibición de CYP2D6 y CYP2C19 la ejercen la fluoxetina Y la norfluoxetina, que compiten por el
    // mismo centro activo (Sager 2014, doi 10.1038/clpt.2014.50, según PubMed: «complex multiple-inhibitor
    // system»). El NIVEL absoluto se reajustó contra los mismos anclajes in vivo de siempre, en el diseño
    // exacto de cada estudio: Preskorn 1994 (20 mg × 21 días → desipramina AUC ×4,8; simulado ×4,88) y
    // Sager 2014 (60 mg × 12 días → omeprazol ×7,1; simulado ×7,04, y midazolam sin cambio). Reajustar
    // era obligado: al pasar la mitad del efecto a una especie que se acumula con t½ de 9 días, la
    // inhibición a los 12 y 21 días —que es donde miden los estudios— baja aunque la meseta no cambie.
    // Conservar la meseta habría sido anclar en el punto equivocado. Lo que SÍ cambia es el curso
    // temporal, que antes seguía la t½ de la fluoxetina (5 d) y ahora la de la norfluoxetina (9 d).
    // El REPARTO entre las dos especies viene de Stevens y Wrighton 1993 (PubMed 8355218, sin DOI):
    // Ki de CYP2D6 1,38 (R) y 0,22 (S) μM para la fluoxetina frente a 1,48 (R) y 0,31 (S) μM para la
    // norfluoxetina, es decir una CI50 ≈ 1,25 veces mayor (algo menos potente). Se usa la RAZÓN y no los
    // valores absolutos: medidos en el mismo ensayo la razón es robusta, mientras que la CI50 in vitro no
    // traslada al organismo entero —el propio Sager 2014 muestra que la predicción estática a partir de
    // los Ki falla y hacen falta modelos dinámicos con las dos especies—. La unión a proteínas es casi
    // idéntica (94,5 % y 94 %), así que la razón de libres es la misma que la de totales.
    inh: { CYP2D6: [0.99, 0.11], CYP2C19: [0.97, 0.155], CYP2C9: [0.3, 1.2] },   // CYP2C9: lo ejerce sobre todo el fármaco original y no hay estudio cuantitativo con un sustrato del vademécum
    tg: [['SERT', -1, 0.25], ['HERG', -1, 6]],
    // Norfluoxetina: N-desmetilación por CYP2D6; t½ ≈ 9 días. Inhibe SERT con potencia parecida y es
    // inhibidora de CYP2D6 y CYP2C19 por derecho propio (ver la nota del reparto más arriba). Es la especie
    // que explica por qué la inhibición persiste semanas tras suspender: en meseta aporta algo más de la
    // mitad del efecto, y al suspender es la única que queda.
    met: [{ n: 'Norfluoxetina', via: 'CYP2D6', y: 1, vd: 12, th: 220, pb: 94, path: { hep: 0.9, renal: 0.1 }, tg: [['SERT', -1, 0.6]],
      inh: { CYP2D6: [0.99, 0.1375], CYP2C19: [0.97, 0.1938] } }],
    note: 'ISRS con metabolito activo de t½ muy larga (norfluoxetina, 7–15 días): tras suspender, el efecto y la inhibición enzimática persisten semanas, porque la norfluoxetina inhibe CYP2D6 y CYP2C19 casi con la misma potencia que el fármaco original. Inhibidor potente de CYP2D6: convierte a metabolizadores normales en fenotipo lento (tramadol, amitriptilina, haloperidol). La ficha estadounidense pide esperar 5 semanas tras suspenderlo antes de iniciar un IMAO, que es el tiempo de lavado del metabolito.' },
  { id: 'amitriptilina', mw: 277.4, qtd: [8, 150, 'ΔQTc a concentración terapéutica; en sobredosis domina el bloqueo de Nav'], n: 'Amitriptilina', g: 'ps', route: 'oral', u: 'mg', d: 25, r: [10, 3000], tau: 24, mode: 'cronica', F: 0.5, ka: 0.3, vd: 15, th: 20, path: { CYP2D6: 0.35, CYP2C19: 0.35, CYP3A4: 0.13, CYP1A2: 0.07, renal: 0.1 } /* v1.0.0-rc.1: la desmetilación a nortriptilina ocurre por CYP2C19, CYP1A2 y CYP3A4; la fracción de CYP1A2 sale de la de CYP3A4 (procedencia clásica, no de ficha técnica) */, cu: 'ng/mL', cf: 1000, ref: [80, 200], refL: 'suma con nortriptilina; rango antidepresivo (100–150 mg/día): la dosis por defecto, 25 mg/día, es analgésica y queda por debajo', meta: { m: 'trough', tgt: [80, 200], sumMet: true, n: 'amitriptilina + nortriptilina', grado: 1, alertLab: 300, src: 'AGNP 2026 (Hart 2026, doi 10.1055/a-2860-7861): valle en estado estacionario de la suma con el metabolito activo, muestra 12 h tras la dosis. Estado estacionario en 4–9 d. Nivel de alerta de laboratorio 300 ng/mL. Monitorización obligatoria para titular la dosis (grado 1): la relación concentración–efecto y concentración–toxicidad está bien establecida' }, tox: 500, pb: 95,
    tg: [['H1', -1, 0.2], ['M', -1, 1], ['A1', -1, 1.5], ['SERT', -1, 2.5], ['NET', -1, 1.5], ['HERG', -1, 8], ['NAV', -1, 20, 3]],
    // Nortriptilina: desmetilación por CYP2C19 (razón nortriptilina/amitriptilina en el valle ≈ 1,1; AGNP 0,2–1,8); se elimina por hidroxilación CYP2D6. t½ ≈ 30 h, Vd ≈ 18 L/kg.
    // Más selectiva por NET y menos anticolinérgica y sedante que la amitriptilina; en sobredosis bloquea Nav igual.
    met: [{ n: 'Nortriptilina', via: 'CYP2C19', y: 1, vd: 18, th: 30, pb: 92, path: { CYP2D6: 0.85, hep: 0.1, renal: 0.05 }, tg: [['NET', -1, 0.8], ['SERT', -1, 8], ['M', -1, 4], ['H1', -1, 2], ['A1', -1, 4], ['NAV', -1, 20, 3]] }],
    note: 'La dosis por defecto (25 mg) es la de inicio en dolor neuropático y queda bajo el rango plasmático de referencia (80–200 ng/mL), que es el del uso antidepresivo: para alcanzarlo hacen falta 75–150 mg diarios. Antidepresivo tricíclico: inhibe SERT/NET y bloquea H1, M y α1. En sobredosis bloquea canales Na⁺ cardíacos (QRS ancho, arritmias, convulsiones); tratamiento con bicarbonato de sodio.' },
  { id: 'desipramina', mw: 266.4, n: 'Desipramina', g: 'ps', route: 'oral', u: 'mg', d: 100, r: [25, 300], tau: 24, mode: 'cronica',
    /* t½ 21,2 h medido en varones jóvenes con 50 mg orales (Abernethy, Greenblatt y Shader, J Pharmacol Exp Ther 1985,
       PMID 3965690; 30,8 h en el adulto mayor). Volumen 24 L/kg, aclaramiento 0,70 L/h/kg, biodisponibilidad 0,38 y
       unión 82 % son los valores clásicos de consenso del apéndice farmacocinético, coherentes con ese t½ medido
       (0,693·24/0,70 = 23,8 h). La fracción metabolizada por CYP2D6 se fija en 0,87 porque la ficha FDA de desipramina
       informa un aumento de 8 veces del AUC en el metabolizador lento, y 1 − 1/8 = 0,875. */
    F: 0.38, ka: 0.15, vd: 24, th: 22, path: { CYP2D6: 0.87, hep: 0.1, renal: 0.03 }, cu: 'ng/mL', cf: 1000, ref: [100, 300], pb: 82,
    tg: [['NET', -1, 0.8], ['H1', -1, 2.5], ['M', -1, 3], ['A1', -1, 3], ['SERT', -1, 40], ['HERG', -1, 8], ['NAV', -1, 20, 3]],
    note: 'Antidepresivo tricíclico de amina secundaria: inhibidor del transportador de noradrenalina con poca acción serotoninérgica. Sustrato casi exclusivo de CYP2D6, lo que lo vuelve el sustrato de referencia para medir la inhibición de esa enzima.' },
  { id: 'quetiapina', mw: 383.5, qtd: [6, 500, 'ΔQTc ≈ 5–7 ms a dosis terapéutica'], n: 'Quetiapina', g: 'ps', route: 'oral', u: 'mg', d: 100, r: [25, 6000], tau: 12, mode: 'cronica', F: 0.43, ka: 0.34, vd: 6.1, vss: 2.8, cl: 0.707, th: 6, path: { CYP3A4: 0.9, renal: 0.05, hep: 0.05 }, cu: 'ng/mL', cf: 1000, ref: [100, 500], meta: { m: 'trough', tgt: [100, 500], n: 'rango terapéutico', grado: 2, alertLab: 1000, src: 'AGNP 2026 (Hart 2026, doi 10.1055/a-2860-7861): valle en estado estacionario, muestra 24 h tras la dosis. Estado estacionario en 3 d. Nivel de alerta de laboratorio 1000 ng/mL. Monitorización recomendada (grado 2). En la forma de liberación prolongada la dosis se toma de noche y la muestra se saca en la mañana' }, pb: 83,
    tg: [['H1', -1, 0.03], ['A1', -1, 0.3], ['HT2A', -1, 0.2], ['D2', -0.6, 1.2], ['M', -1, 3], ['NET', -0.5, 2], ['HERG', -1, 4]],
    note: 'Antipsicótico atípico: bloqueo H1 muy potente (sedación a dosis bajas), α1 (hipotensión ortostática), 5-HT2A > D2 con disociación rápida de D2 (pocos síntomas extrapiramidales). Sustrato de CYP3A4. La biodisponibilidad absoluta no está medida en humanos: F, clearance y volumen sistémicos están calibrados para reproducir el clearance oral aparente publicado (CL/F ≈ 115 L/h) con una extracción hepática coherente.' },
  /* v58, balance de masa: la ficha usaba el volumen y el clearance ORALES APARENTES (V/F 10 L/kg, CL/F) como si fueran
     sistémicos, junto con F = 0,7. El clearance resultante (81 L/h) casi igualaba el flujo hepático, la extracción
     implícita era 94 % y, para llegar a F = 0,7, el motor ponía en el intestino 10,5 veces la dosis. Ahora F = Fh
     (fa·Fg = 1): CL = 0,707 L/h/kg y F = 0,43, que conservan CL/F y por tanto el AUC oral (869 frente a 866 ng·h/mL con 100 mg).
     Vss = 2,8 L/kg, ajustado para conservar la semivida (4,6 h entre las 12 y las 24 h; antes 4,0; publicada ≈ 6).
     El Tmax pasa de 1,0 a 1,5 h (ficha: 1,5 h) y la Cmax baja 18 % (de 126 a 102 ng/mL). La masa en el intestino es la dosis. */
  { id: 'haloperidol', mw: 375.9, qtd: [15, 17, 'ΔQTc ≈ 15 ms con Cmax ≈ 17 ng/mL tras 10 mg EV'], n: 'Haloperidol', g: 'ps', route: 'im', u: 'mg', d: 5, r: [1, 100], tau: 8, mode: 'unica', F: 0.9, ka: 1.06, vd: 18, th: 20, path: { CYP3A4: 0.42, CYP2D6: 0.2, CYP1A2: 0.08, UGT2B7: 0.3 } /* v1.0.0-rc.1: CYP1A2 es una vía menor descrita del haloperidol (procedencia clásica) */, cu: 'ng/mL', cf: 1000, ref: [1, 5], meta: { m: 'trough', tgt: [1, 5], n: 'rango terapéutico', grado: 1, alertLab: 12, src: 'AGNP 2026 (Hart 2026, doi 10.1055/a-2860-7861): valle en estado estacionario, muestra 12 h tras la dosis. Estado estacionario en 3–8 d. Nivel de alerta de laboratorio 12 ng/mL. Monitorización obligatoria para titular la dosis (grado 1). El rango viene de estudios clínicos y de tomografía por emisión de positrones; el paciente crónico tratado años con dosis altas puede necesitar más, por regulación al alza de los receptores D2' }, pb: 90,
    tg: [['D2', -1, 0.25], ['A1', -1, 3], ['HT2A', -1, 4], ['H1', -1, 20], ['HERG', -1, 3]],
    note: 'Butirofenona: antagonista D2 potente. Ocupación D2 > 78 % se asocia a síntomas extrapiramidales. Prolonga el QT (mayor riesgo por vía EV y con hipokalemia).' },
  { id: 'psilocibina', mw: 284.3, n: 'Psilocibina', g: 'ps', route: 'oral', u: 'mg', d: 25, r: [1, 80], tau: 24, mode: 'unica', amt: 0.72, F: 0.44, ka: 0.45, vd: 3.33, cl: 0.771, th: 3,   /* v58: igual criterio que la quetiapina. F medido 0,53 ± 0,20 (Hasler 1997); se usa 0,44, dentro de ese intervalo, que es el valor coherente con la extracción hepática y conserva CL/F y V/F */ path: { UGT1A9: 0.6, hep: 0.25, renal: 0.05, plasma: 0.1 }, cu: 'ng/mL (psilocina)', cf: 1000, ref: [10, 30], refL: 'efecto psicodélico', pb: 66,
    tg: [['HT2A', 0.77, 0.087], ['HT1A', 0.6, 0.8]], keo: [1.5, 1.5],
    note: 'Profármaco desfosforilado a psilocina (agonista parcial 5-HT2A, también 5-HT1A/2C). El efecto subjetivo sigue la ocupación de 5-HT2A. Psilocina se glucuronida (UGT1A10/1A9) y se metaboliza por MAO-A.' },
  { id: 'oxitocina', refN: 'se titula contra la respuesta uterina (frecuencia, duración y tono de las contracciones) subiendo la velocidad hasta conseguirla, no contra una concentración', mw: 1007.2, n: 'Oxitocina', g: 'ob', route: 'inf', ru: 'mUImin', u: 'mUI/min', d: 4, r: [0.5, 60], mode: 'continua', vd: 0.3, th: 0.07, path: { plasma: 0.7, renal: 0.15, hep: 0.15 }, cu: 'μUI/mL', cf: 1000, pb: 0,
    tg: [['OTR', 1, 0.6], ['V2', 1, 12, 2]],
    note: 'Agonista del receptor de oxitocina miometrial. A dosis altas activa V2 (efecto antidiurético) con riesgo de intoxicación hídrica e hiponatremia; en bolo produce vasodilatación e hipotensión.' }
,
  /* v59, nefrotoxicidad de la vancomicina recalibrada para el lazo cerrado. Con la lesión renal reduciendo la depuración del
     propio fármaco, los parámetros anteriores (1 · 2,1 · 4), ajustados sin lazo, daban una respuesta de todo o nada: 0 % de
     pérdida con 1,5 g c/12 h y 92 % con 2 g c/12 h. Con 0,4 · 1,6 · 2 la respuesta es gradual a los 10 días:
     1 g c/12 h 0 % · 1,5 g c/12 h 2 % · 2 g c/12 h 25 % (valle 35 mg/L; objetivo de calibración 28 %) · 1,5 g c/8 h 57 %. Calibrado. */
  { id: 'vancomicina', vdCritK: 1.67 /* en sépticos con TRRC el volumen medido es 0,8 L/kg frente a 0,4 del sano (Udy 2013): el doble, no el ×1,6 genérico */, scm: 0.85 /* coeficiente de cribado medido: 0,73–0,86 in vitro con filtros PAN y 0,88–0,89 en pacientes críticos (Boereboom, Intensive Care Med 1999, doi 10.1007/s001340051018). La estimación por paso y fracción libre daba 0,39 */, mw: 1449.3, n: 'Vancomicina', g: 'ai', route: 'ivc', dur: 1, alt: { inf: { ru: 'mgkgh', u: 'mg/kg/h', d: 1.3, r: [0.3, 4] } }, u: 'mg', d: 1000, r: [250, 4000], tau: 12, mode: 'repetida', F: 1, vd: 0.4, th: 5, path: { renal: 0.9, plasma: 0.1 }, cu: 'mg/L', cf: 1, ref: [10, 20], refL: 'meta AUC24 400–600 (CIM 1); el valle ya no es meta (Rybak 2020)', tox: 30, toxL: 'nefrotoxicidad', pb: 50,
    tg: [['PGW', -1, 0.3, 2], ['NEPHTOX', 0.4, 1.6, 2], ['OTOTOX', 1, 3, 4], ['HIST', 1, 2.44, 3]],   // v64: la reacción de infusión no es alérgica sino degranulación directa del mastocito (MRGPRX2) y depende de la velocidad (Zhu 2022, doi 10.1007/s12016-021-08919-5)
    iiv: { cl: 0.27, v: 0.25, src: 'Staatz 2006 (CL 27 %); V aproximado' },
    pkpd: { idx: 'auc', tgt: 400, fu: 1, bp: [['S. aureus (CIM por microdilución)', 1], ['S. aureus, CIM 2 (límite EUCAST)', 2]] },
    tdm: { m: 'auc24', tgt: [400, 600], goal: 500, sec: { m: 'trough', max: 20, n: 'valle < 20 mg/L', info: true }, taus: [8, 12, 24], step: 250, err: [1, 0.12], n: 'AUC24 en estado estacionario (Rybak 2020)' },
    note: 'Glucopéptido: se une a D-Ala-D-Ala e impide la síntesis de pared en grampositivos. Eliminación renal casi completa (ajustar por ClCr). La infusión rápida libera histamina por activación directa de mastocitos (síndrome del hombre rojo, no alérgico): ≤ 10 mg/min o ≥ 60 min. Exposición alta (AUC > 600, valle > 20) se asocia a nefrotoxicidad.' },
  { id: 'fenitoina', mw: 252.3, n: 'Fenitoína', g: 'ne', route: 'ivc', dur: 0.4, u: 'mg', d: 1000, r: [50, 3000], tau: 8, mode: 'unica', F: 0.9, ka: 0.3, vd: 0.65, th: 6.2, km: 4, path: { CYP2C9: 0.8, CYP2C19: 0.15, renal: 0.05 }, cu: 'mg/L (total)', cf: 1, ref: [10, 20], refL: 'total (libre 1–2)', tox: 20, toxL: 'nistagmo > 20 · ataxia > 30', pb: 90,
    // inducción: indK fija la potencia porque la concentración de referencia de la fenitoína sale de su
    // dosis de ficha, que es la CARGA (1000 mg → 32,8 mg/L); medida contra eso, la inducción quedaba al 8 %
    // en el rango terapéutico y el motor daba fenitoína→midazolam ×0,51 (observado ×0,057). Con CE50 ≈ 1 mg/L
    // queda casi máxima entre 10 y 20 mg/L, como en la clínica. UGT1A9 (que agrupa UGT1A4/1A6/1A9) ×2,9:
    // calibrado a lamotrigina t½ 33 → 14 h con inductores (SmPC Lamictal 5.2).
    ind: { CYP3A4: 5.5, CYP2C9: 1.6, CYP2C19: 1.8, hep: 1.4, UGT1A1: 1.8, UGT2B7: 1.4, UGT1A9: 2.9 }, indK: 0.03,
    tg: [['NAVN', -1, 0.45], ['PHTTOX', 1, 1.0, 4], ['NAV', -1, 2.4, 3]],
    iiv: { cl: 0.20, v: 0.24, km: 0.50, src: 'Grasela 1983 (Vmax 10–20 %, Km ≈ 50 %; 322 pacientes), Chan 1990 (Vmax 28 %, Km 66 %) y Kanjanasilp 2012 (V 24 %)' },
    // el panel estima Vmax y Km (no Vmax y volumen): es lo informativo en un fármaco saturable y evita informar
    // un «clearance» que solo vale a la concentración medida
    tdm: { m: 'trough', tgt: [10, 20], goal: 15, taus: [8, 12, 24], step: 50, err: [0.5, 0.2], p2: 'km',   // error residual 21 % (Chan 1990)
      maint: true, n: 'valle total en estado estacionario (con albúmina normal)' },
    note: 'Bloqueo dependiente de uso de canales Na⁺ neuronales. Cinética de Michaelis–Menten (Km ≈ 4 mg/L): pequeños aumentos de dosis producen aumentos desproporcionados de concentración y de t½. Inductor potente de CYP3A4/2C9/2C19 y UGT (efecto pleno en 1–2 semanas). Alta unión a albúmina: en hipoalbuminemia o ERC la concentración total subestima la libre. Por vía EV: ≤ 50 mg/min (≤ 25 en adultos mayores); el propilenglicol y el bloqueo de Nav cardíaco causan hipotensión, bradicardia y arritmias con infusión rápida. pH ≈ 12: vesicante (síndrome del guante púrpura). Precipita en SG 5 %.' },
  { id: 'lamotrigina', n: 'Lamotrigina', mw: 256.1, g: 'ne', route: 'oral', u: 'mg', d: 200, r: [25, 700], tau: 24, mode: 'cronica', F: 0.98, ka: 1.0, vd: 1.1, th: 25, path: { UGT1A9: 0.9, renal: 0.1 }, cu: 'mg/L', cf: 1, ref: [2.5, 15], refL: 'rango terapéutico habitual', tox: 20, toxL: 'ataxia, visión borrosa', pb: 55,
    tg: [['NAVN', -1, 6], ['PHTTOX', 1, 16, 4]],
    iiv: { cl: 0.32, v: 0.25, src: 'Chávez-Castillo 2020 y Wang 2019 (modelos poblacionales; la comedicación explica buena parte de la variabilidad)' },
    tdm: { m: 'trough', tgt: [2.5, 15], goal: 8, taus: [12, 24], step: 25, err: [0.3, 0.12], n: 'valle en estado estacionario; repetir en cada trimestre del embarazo' },
    note: 'Antiepiléptico y estabilizador del ánimo que bloquea canales de sodio dependientes de uso. Se elimina casi solo por glucuronidación (UGT1A4): el ácido valproico la inhibe y duplica su vida media, mientras que los inductores (carbamazepina, fenitoína, rifampicina) la reducen a la mitad. En el embarazo la inducción de UGT1A4 hace caer la concentración hasta más de la mitad hacia el tercer trimestre, con riesgo de crisis: hay que medir niveles por trimestre y reajustar, y volver a bajar la dosis tras el parto. El exantema obliga a titular lento (riesgo de síndrome de Stevens-Johnson).' },
  // Aminoglucósidos: vd 0,25 L/kg (líquido extracelular) y t½ 2,0 h, que con ClCr 100 mL/min da CL ≈ ClCr,
  // como dicen las fichas FDA («renal clearance of gentamicin is similar to that of endogenous creatinine»,
  // DailyMed 977180b3; amikacina eliminada por filtración glomerular, 94 % sin cambios en orina, DailyMed
  // 499ab990). Antes vd 0,28/0,33 y t½ 3,2/3 h: un paciente de hospital, no el adulto sano del modelo.
  { id: 'valproato', mw: 144.2, n: 'Ácido valproico', g: 'ne', route: 'oral', alt: { iv: { dur: 1, F: 1 } }, u: 'mg', d: 500, r: [100, 3000], tau: 12, mode: 'cronica',
    /* Ficha FDA ácido valproico 12.3: aclaramiento plasmático total 0,56 L/h/1,73 m² y volumen 11 L/1,73 m² (en 70 kg con
       1,73 m²: 0,157 L/kg); t½ terminal 9–16 h en monoterapia; unión concentración-dependiente (fracción libre 10 % a
       40 µg/mL y 18,5 % a 130 µg/mL), que el motor representa con una unión fija de 90 %; rango terapéutico 50–100 µg/mL.
       Vías: glucurónido 30–50 %, β-oxidación mitocondrial más del 40 %, otras oxidaciones 15–20 % y menos del 3 % sin
       cambios en la orina. La acción anticonvulsivante es multifactorial y aquí se representa, como calibración declarada,
       con un bloqueo débil del canal de sodio dependiente de uso y un refuerzo débil del GABA-A. */
    F: 1, ka: 1.1, vd: 0.157, th: 12, path: { box: 0.42, UGT2B7: 0.4, CYP2C9: 0.1, hep: 0.05, renal: 0.03 }, cu: 'mg/L', cf: 1, ref: [50, 100], pb: 90,
    tg: [['NAVN', -1, 3], ['GABAA', 1, 3], ['VPAUREA', 1, 2.2]],
    note: 'Anticonvulsivante de amplio espectro. Más del 40 % de su eliminación es β-oxidación mitocondrial: con un defecto de esa vía, o con depleción de carnitina, sus metabolitos inhiben el ciclo de la urea y aparece hiperamonemia con encefalopatía incluso en rango terapéutico. Antídoto: carnitina.' },
  { id: 'gentamicina', vdCritK: 0.5 /* en el crítico el volumen de los aminoglucósidos sube alrededor de un 30 %, no un 60 %: calibración declarada */, mw: 477.6, n: 'Gentamicina', g: 'ai', route: 'ivc', dur: 0.5, u: 'mg', d: 350, r: [40, 1000], tau: 24, mode: 'repetida', F: 1, vd: 0.25, th: 2.0, path: { renal: 1 }, cu: 'mg/L', cf: 1, ref: [16, 24], refL: 'pico 16–24 en intervalo extendido (C/CIM ≥ 8–10) · valle < 1', pb: 10,
    tg: [['RIB30S', -1, 0.25], ['NEPHTOX', 0.21, 0.1, 1], ['OTOTOX', 0.5, 0.2, 1], ['NMJ', -0.35, 3.27, 2]],   // v64: bloqueo neuromuscular presináptico, ajeno al ribosoma; se suma al del magnesio
    iiv: { cl: 0.30, v: 0.12, src: 'Xuan 2004 (CL 29,6 %, V 5,8 %; 939 adultos con dosis diaria única) y Marsot 2020 (UCI)' },
    pkpd: { idx: 'cmax', tgt: 8, fu: 1, bp: [['Enterobacterales', 2]] },
    tdm: { m: 'peak', tgt: [16, 24], goal: 20, sec: { m: 'trough', max: 1, n: 'valle < 1 mg/L' }, taus: [24, 36, 48, 72], step: 20, err: [0.2, 0.15], n: 'pico 30 min tras el fin de la infusión' },
    note: 'Aminoglucósido: se une a la subunidad 30S y produce lectura errónea del ARNm; bactericida dependiente de la concentración y con efecto postantibiótico, por eso se da en intervalo extendido (5–7 mg/kg c/24 h). Eliminación renal por filtración. La captación tubular y coclear es saturable: el pico alto no aumenta la toxicidad, la exposición sostenida (valle alto, dosis fraccionadas, ERC) sí. Monitorizar pico y valle, o dos niveles con estimación bayesiana.' },
  // dosis por defecto 15 mg/kg/día (ficha), no 20: con el volumen corregido, 20 mg/kg dejaba el pico sobre el rango
  { id: 'amikacina', vdCritK: 0.5, mw: 585.6, n: 'Amikacina', g: 'ai', route: 'ivc', dur: 0.5, u: 'mg', d: 1050, r: [100, 3000], tau: 24, mode: 'repetida', F: 1, vd: 0.25, th: 2.0, path: { renal: 1 }, cu: 'mg/L', cf: 1, ref: [50, 70], refL: 'pico 50–70 (C/CIM ≥ 8 para CIM 8) · valle < 2,5', pb: 5,
    tg: [['RIB30S', -1, 0.25], ['NEPHTOX', 0.21, 0.1, 1], ['OTOTOX', 0.5, 0.2, 1], ['NMJ', -0.35, 3.27, 2]],   // v64: bloqueo neuromuscular presináptico, ajeno al ribosoma; se suma al del magnesio
    iiv: { cl: 0.58, v: 0.22, src: 'Marsot 2020 (ω CL 0,539, ω V 0,215; pacientes críticos)' },
    pkpd: { idx: 'cmax', tgt: 8, fu: 1, bp: [['Enterobacterales', 8], ['P. aeruginosa', 16]] },
    tdm: { m: 'peak', tgt: [50, 70], goal: 60, sec: { m: 'trough', max: 2.5, n: 'valle < 2,5 mg/L' }, taus: [24, 36, 48, 72], step: 50, err: [0.5, 0.15], n: 'pico 30 min tras el fin de la infusión' },
    note: 'Aminoglucósido de amplio espectro frente a gramnegativos, con menor susceptibilidad a las enzimas modificadoras que la gentamicina. Mismo patrón PK/PD (concentración dependiente) y de toxicidad. En el paciente crítico el Vd aumenta y el clearance varía mucho (ARC o insuficiencia renal): la variabilidad es la mayor de los fármacos del simulador.' },
  { id: 'claritromicina', n: 'Claritromicina', mw: 747.95, g: 'ai', route: 'oral', alt: { ivc: { dur: 1 } }, u: 'mg', d: 500, r: [250, 1000], tau: 12, mode: 'repetida', F: 0.55, ka: 0.5, vd: 3.5, th: 4.5, path: { CYP3A4: 0.7, renal: 0.3 }, cu: 'mg/L', cf: 1, ref: [1, 4], pkpd: { idx: 'auc', tgt: 25, bp: [['S. pneumoniae sensible (CIM90)', 0.063], ['H. influenzae', 8]], src: 'fAUC24/CIM ≥ 25–30 en neumococo (Kays 2001, Noreddin 2009)' }, pb: 70,
    qtd: [10, 3],
    inh: { CYP3A4: [0.8, 0.9, 72] },   // inactivación del CYP3A4 (irreversible): el efecto dura lo que tarda la enzima en resintetizarse
    tg: [['RIB50S', -1, 0.6], ['HERG', -1, 4], ['MOTIL', 1, 2]],
    note: 'Macrólido que inactiva el CYP3A4 de forma irreversible (inhibición basada en el mecanismo): el efecto no desaparece al suspenderla, sino que tarda lo que tarda la enzima en resintetizarse (t½ ≈ 3 días). Es la interacción clásica con estatinas (rabdomiólisis), con inhibidores del calcio, con midazolam y con anticoagulantes directos. Además prolonga el QT. Se elimina por CYP3A4 y riñón, de modo que también inhibe su propio metabolismo.' },
  { id: 'rifampicina', n: 'Rifampicina', mw: 822.9, g: 'ai', route: 'oral', alt: { ivc: { dur: 2 } }, u: 'mg', d: 600, r: [150, 1200], tau: 24, mode: 'repetida', F: 0.9, ka: 0.9, vd: 0.68, th: 3.5, path: { hep: 0.8, renal: 0.2 }, vdSrc: 'V/F 53,2 L con F 0,9 en 70 kg (Wilkins 2008, doi 10.1128/AAC.00461-07); antes 0,9, que dejaba la Cmax de 600 mg en 5,5 mg/L', cu: 'mg/L', cf: 1, ref: [8, 24], refL: 'pico 8–24 en tuberculosis', meta: { m: 'peak', tPost: 2, tgt: [8, 24], n: 'Cmax a las 2 h', src: 'Alsultan y Peloquin 2014 (doi 10.1007/s40265-014-0222-8): rango normal en tuberculosis' }, pb: 80,
    // CYP3A4 ×16: calibrado a Backman 1996 (600 mg × 5 días → midazolam oral AUC ×0,041). Con el recambio de
    // 72 h, a los 5 días la inducción va en el 68 % de su estado estacionario: Emax 8 daba ×0,13. Kharasch 2004
    // (metadona EV ×0,36 y oral ×0,24) queda como validación independiente.
    // UGT1A9 ×3,0: calibrado a Ebert 2000 (rifampicina 600 mg × 5 días → lamotrigina CL/F 2,60 → 5,13 L/h, AUC ×0,56)
    ind: { CYP3A4: 16, CYP2B6: 4, CYP2C9: 2.2, CYP2C19: 2.5, CYP2D6: 1, hep: 2, UGT1A1: 2, UGT2B7: 1.8, UGT1A9: 3.0 }, indK: 0.12,
    tg: [['COLEST', 1, 6, 2]],
    note: 'Inductor potente y de amplio espectro (CYP3A4, 2C9, 2C19, UGT y glicoproteína P) a través del receptor PXR. El efecto se instala y revierte con el recambio de la enzima: alrededor de una a dos semanas en cada sentido, de modo que al suspenderla la inducción persiste. Interacciones mayores con anticonceptivos, anticoagulantes, antirretrovirales, corticoides y trasplante. Tiñe de naranja secreciones y lentes de contacto; puede producir colestasis.' },
  { id: 'meropenem', mw: 383.5, n: 'Meropenem', g: 'ai', route: 'ivc', dur: 0.5, alt: { inf: { ru: 'mgh', u: 'mg/h', d: 250, r: [60, 800] } }, u: 'mg', d: 1000, r: [250, 6000], tau: 8, mode: 'repetida', F: 1, vd: 0.3, th: 1, path: { renal: 0.75, plasma: 0.25 }, lento: ['musculo'] /* v1.0.0-rc.7: el musculo equilibra con t1/2 de unos 8 min, mas lento que un bolo de 5 min, asi que fundirlo en el volumen central repartia el peak en los 21 L del Vss y daba 45,8 mg/L frente a los 112 de la ficha FDA tras 1 g en bolo. Como camara real el volumen central queda en 14,3 L en el sano y 17,5 L en sepsis, del orden de los 13,5-14,9 L que mide Parizkova 2021 (PMID 34274013) en criticos con y sin sobrecarga de fluidos; De Sutter 2023 (PMID 36639242) trata el musculo como camara propia en los betalactamicos. El Vd, la t1/2 y el AUC de la ficha no cambian */, cu: 'mg/L', cf: 1, tox: 25, toxL: 'neurotoxicidad desde 25 (Schulz 2020)', ref: [2, 40], refL: 'libre sobre la CIM el 40–100 % del intervalo', pb: 2,
    tg: [['PBP', -1, 0.08], ['GABAI', -1, 3.4, 3]],   // CE50 ≈ 137 mg/L: 2,1 × el valle con 50 % de riesgo de neurotoxicidad (64,2 mg/L, Imani 2017, doi 10.1093/jac/dkx209)
    pkpd: { idx: 'ft', tgt: 40, tgt2: 100, ext: 3, bp: [['P. aeruginosa', 2], ['Enterobacterales', 2], ['P. aeruginosa, límite R', 8]] },
    iiv: { cl: 0.35, v: 0.30, src: 'orden de magnitud de modelos en pacientes críticos (CL 30–40 %)' },
    note: 'Carbapenémico: actividad dependiente del tiempo, el índice es la fracción del intervalo con concentración libre sobre la CIM (≥ 40 %; en el paciente crítico se busca 100 %). La t½ de 1 h hace que la infusión extendida (3 h) o continua mejore mucho la probabilidad de alcanzar la meta frente a CIM altas, con la misma dosis diaria. Eliminación renal: en ARC la exposición cae; en ERC se acumula. Estable 8 h en SF a temperatura ambiente (menos en SG 5 %).' },
  { id: 'piptazo', mw: 539.5, n: 'Piperacilina-tazobactam', g: 'ai', route: 'ivc', dur: 0.5, alt: { inf: { ru: 'mgh', u: 'mg/h', d: 750, r: [200, 1500] } }, u: 'mg', d: 4000, r: [1000, 24000], tau: 6, mode: 'repetida', F: 1, vd: 0.25, th: 1, path: { renal: 0.7, hep: 0.3 }, cu: 'mg/L (piperacilina)', cf: 1, ref: [16, 200], refL: 'libre sobre la CIM ≥ 50 % del intervalo', pb: 30,
    tg: [['PBP', -1, 0.06], ['BLAC', -1, 0.3], ['NEPHTOX', 0.08, 2, 1], ['GABAI', -1, 3.87, 3]], keo: [0.12, 0.12],   // CE50 ≈ 759 mg/L: 2,1 × el valle con 50 % de riesgo (361 mg/L de piperacilina, Imani 2017)
    pkpd: { idx: 'ft', tgt: 50, tgt2: 100, ext: 4, bp: [['P. aeruginosa', 16], ['Enterobacterales', 8]] },
    iiv: { cl: 0.40, v: 0.30, src: 'orden de magnitud de modelos en pacientes críticos (CL 35–50 %)' },
    note: 'Ureidopenicilina con inhibidor de β-lactamasas (dosis expresada en piperacilina: 4 g = 4,5 g del producto). Dependiente del tiempo: meta fT>CIM ≥ 50 %. Frente a P. aeruginosa con CIM 16 la infusión intermitente fracasa con frecuencia; la extendida de 4 h o la continua la rescatan. Asociada a más lesión renal aguda combinada con vancomicina.' },
  { id: 'cefepime', mw: 480.6, n: 'Cefepime', g: 'ai', route: 'ivc', dur: 0.5, alt: { inf: { ru: 'mgh', u: 'mg/h', d: 170, r: [40, 500] } }, u: 'mg', d: 2000, r: [500, 8000], tau: 8, mode: 'repetida', F: 1, vd: 0.25, th: 2, path: { renal: 0.85, plasma: 0.15 }, cu: 'mg/L', cf: 1, ref: [8, 40], refL: 'libre sobre la CIM ≥ 60–70 % · valle > 20–35: neurotoxicidad', tox: 35, toxL: 'neurotoxicidad (valle)', pb: 20,
    tg: [['PBP', -1, 0.08], ['GABAI', -1, 1.1, 3]], keo: [0.12, 0.12],   // equilibrio lento con el LCR: la neurotoxicidad sigue a la exposición sostenida, no al pico
    pkpd: { idx: 'ft', tgt: 70, tgt2: 100, ext: 4, bp: [['P. aeruginosa', 8], ['Enterobacterales', 1]] },
    iiv: { cl: 0.30, v: 0.25, src: 'orden de magnitud de modelos poblacionales (CL 25–35 %)' },
    note: 'Cefalosporina de cuarta generación. Meta fT>CIM ≥ 60–70 %. Eliminación casi totalmente renal: en ERC o lesión renal aguda sin ajuste se acumula y cruza la barrera hematoencefálica, con encefalopatía, mioclonías y estado epiléptico no convulsivo (valles > 20–35 mg/L).' },
  { id: 'digoxina', mw: 780.9, n: 'Digoxina', g: 'cv', route: 'oral', alt: { ivc: { dur: 0.25 } }, u: 'mg', d: 0.25, r: [0.0625, 3], tau: 24, mode: 'cronica', F: 0.7, ka: 1.2, tlag: 0.3, vd: 7, th: 36, path: { renal: 0.7, hep: 0.3 }, cu: 'ng/mL', cf: 1000, ref: [0.5, 0.9], refL: 'IC 0,5–0,9 · control de FA hasta 2', tox: 2, toxL: 'toxicidad > 2 (menos con hipokalemia)', pb: 25,
    tg: [['NKA', -1, 0.6], ['DIGTOX', 1, 2.3, 4]], keo: [0.12, 0.12],
    iiv: { cl: 0.34, v: 0.40, src: 'Choi 2014 (CL/F 34,3 %) y Chen 2012 (CL/F 43 %, V/F 66 %)' },
    tdm: { m: 'trough', tgt: [0.5, 0.9], goal: 0.7, taus: [24, 48], step: 0.0625, err: [0.1, 0.3],   // error residual proporcional 31,6 % en Chen 2012 (doi 10.1007/s13318-012-0107-8)
      n: 'nivel ≥ 6–8 h tras la dosis (fin de la distribución)' },
    note: 'Inhibe la Na⁺/K⁺-ATPasa: más Ca²⁺ intracelular (inotropismo) y tono vagal (frena el nodo AV). Ventana estrecha. La distribución al miocardio tarda 6–8 h: un nivel antes de ese plazo sobrestima el efecto. Eliminación renal (70 %, vía P-gp): ajustar en ERC y adultos mayores. La hipokalemia aumenta su unión a la bomba y la toxicidad (arritmias, náuseas, visión amarilla) aparece con niveles « normales ».' }
,
  /* ===== Antídotos y antagonistas (v10) =====
     PK (t½, vía, dosis y velocidad) tomadas de la base de antídotos del HPM (tabla 20-08-2026, J. Santana y cols.), que cita
     Micromedex, Goldfrank's Toxicologic Emergencies 11ª ed., insertos FDA/DailyMed, registros del ISP de Chile y guías de administración.
     Se modela la reversión del toxidrome, no la toxicocinética del tóxico. */
  { id: 'naloxona', refN: 'se titula contra la recuperación de la ventilación, buscando revertir la depresión respiratoria sin precipitar abstinencia: el criterio es la frecuencia respiratoria, no una cifra en plasma', n: 'Naloxona', mw: 327.4, ki: { MOR: 1.1 }, g: 'tx', route: 'iv', alt: { inf: { ru: 'mgh', u: 'mg/h', d: 0.4, r: [0.05, 4] } }, u: 'mg', d: 0.4, r: [0.04, 10], tau: 1, mode: 'unica', F: 1, vd: 2, th: 1.1, path: { UGT2B7: 0.8, hep: 0.15, renal: 0.05 }, cu: 'ng/mL', cf: 1000, pb: 45,
    tg: [['MOR', -1, 0.25]], keo: [3, 3],
    note: 'Antagonista competitivo μ. Revierte depresión respiratoria y miosis en 1–2 min. t½ 30–81 min: más corta que la de muchos opioides (metadona, morfina de liberación prolongada), por lo que puede reaparecer la depresión respiratoria y suele requerirse infusión (≈ 60 % de la dosis de respuesta por hora). En dependientes precipita síndrome de abstinencia: titular 0,04–0,4 mg. Dosis 0,4–2 mg IV, repetir cada 2–3 min hasta 10 mg.' },
  { id: 'flumazenil', refN: 'se titula contra el nivel de conciencia en dosis repetidas pequeñas; no hay rango plasmático en uso', n: 'Flumazenil', mw: 303.3, ki: { GABAA: 1.0 }, g: 'tx', route: 'iv', u: 'mg', d: 0.2, r: [0.1, 5], tau: 1, mode: 'unica', F: 1, vd: 1, th: 1.17, path: { hep: 0.95, renal: 0.05 }, cu: 'ng/mL', cf: 1000, pb: 50,
    tg: [['GABAA', -0.15, 0.3]], keo: [4, 4],   // antagonista competitivo: desplaza al modulador (compite por ocupación) con efecto intrínseco mínimo

    note: 'Antagonista competitivo del sitio benzodiacepínico. Bolo 0,2 mg en 30 s; si no hay respuesta en 60 s, 0,3–0,5 mg cada min (máximo acumulado habitual 3 mg). t½ 41–79 min, más corta que la de la mayoría de las benzodiacepinas: vigilar resedación. Contraindicado si hay coingesta de tricíclicos, uso crónico de benzodiacepinas o epilepsia: puede desencadenar convulsiones al retirar el tono GABAérgico.' },
  { id: 'atropina', refN: 'en la intoxicación colinérgica se duplica la dosis hasta secar las secreciones bronquiales, que es el criterio de valoración; en la bradicardia, hasta que la frecuencia responde. No se mide en plasma', n: 'Atropina', mw: 289.4, ki: { M: 1.0 }, g: 'tx', route: 'iv', u: 'mg', d: 1, r: [0.5, 100], tau: 0.2, mode: 'unica', F: 1, vd: 2, th: 3, path: { hep: 0.5, renal: 0.5 }, cu: 'ng/mL', cf: 1000, pb: 18,
    tg: [['M', -1, 0.3]], keo: [6, 6],
    note: 'Antimuscarínico. En intoxicación por organofosforados y carbamatos el objetivo es la atropinización (secreciones bronquiales secas, no la frecuencia cardíaca ni las pupilas): 1–3 mg IV y duplicar la dosis cada 3–5 min hasta lograrlo; pueden requerirse decenas de mg. En bradicardia sintomática, 0,5 mg cada 3–5 min hasta 3 mg. No revierte la nicotínica (fasciculaciones, debilidad): para eso se usa pralidoxima.' },
  { id: 'pralidoxima', ref: [4, 14], refL: 'el umbral clásico de 4 mg/L viene de nueve gatos envenenados con un análogo del sarín (Sundwall 1961) y es el que figura en la ficha técnica del producto; Eyer (PMID 15181665) sostiene que para los organofosforados de uso corriente hacen falta unos 80 μmol/L, es decir 13,8 mg/L de cloruro de pralidoxima, y que el concepto de los 4 mg/L debería abandonarse. El rango abarca la discusión, que no está cerrada', mw: 137.2, n: 'Pralidoxima', g: 'tx', route: 'ivc', dur: 0.5, u: 'mg', d: 1000, r: [200, 4000], tau: 6, mode: 'unica', F: 1, vd: 0.8, th: 1.27, path: { renal: 0.9, hep: 0.1 }, cu: 'μg/mL', cf: 1, pb: 5,
    tg: [['ACHE', 1, 0.35]], keo: [1.5, 1.5],
    note: 'Reactiva la acetilcolinesterasa fosforilada: actúa sobre los síntomas nicotínicos (fasciculaciones, debilidad, parálisis respiratoria) que la atropina no revierte. 1–2 g en 100 mL de SF en 15–30 min; nunca en bolo rápido (hipertensión, paro). Debe administrarse antes del «envejecimiento» del enlace enzima-organofosforado y siempre junto con atropina, no en su lugar.' },
  { id: 'fisostigmina', refN: 'se titula contra la reversión del delirio anticolinérgico, con el riesgo de convulsión y bradicardia como límite; no hay rango plasmático establecido', mw: 275.3, n: 'Fisostigmina', g: 'tx', route: 'iv', u: 'mg', d: 2, r: [0.5, 4], tau: 1, mode: 'unica', F: 1, vd: 1.3, th: 0.27, path: { plasma: 0.9, hep: 0.1 }, cu: 'ng/mL', cf: 1000, pb: 20,
    tg: [['ACHE', -1, 0.3]], keo: [6, 6],
    note: 'Anticolinesterásico terciario que atraviesa la barrera hematoencefálica: revierte el delirio anticolinérgico central y periférico. 2 mg IV (0,02 mg/kg) a ≤ 0,5 mg/min. t½ 16 min, mucho más corta que la de los anticolinérgicos: puede recurrir el delirio. Contraindicado si hay QRS ancho o sospecha de tricíclicos (riesgo de asistolia y convulsiones); tener atropina disponible.' },
  { id: 'nac', refN: 'el tratamiento es un protocolo por peso de duración fija (21 h intravenoso, o las pautas de dos bolsas) y no una concentración objetivo: lo que decide es la hora de inicio frente a la ingesta, no el nivel alcanzado', mw: 163.2, n: 'N-acetilcisteína', g: 'tx', route: 'ivc', dur: 1, alt: { inf: { ru: 'mgh', u: 'mg/h', d: 400, r: [50, 2000] } }, u: 'mg', d: 10500, r: [1000, 25000], tau: 4, mode: 'repetida', F: 1, vd: 0.47, th: 5.6, path: { hep: 0.7, renal: 0.3 }, cu: 'mg/L', cf: 1, pb: 70,
    tg: [['GSHREP', 1, 0.3]], keo: [0.8, 0.25],
    note: 'Repone glutatión y conjuga directamente el NAPQI. Protocolo de 3 bolsas: 150 mg/kg en 60 min, luego 50 mg/kg en 4 h y 100 mg/kg en 16 h (300 mg/kg en total; peso máximo de cálculo 100 kg). Eficacia casi completa si se inicia antes de las 8 h de la ingesta, y sigue indicada aun con hepatotoxicidad establecida. Las reacciones anafilactoides de la primera hora se manejan enlenteciendo la infusión, no suspendiéndola.' },
  { id: 'bicarbonato', refX: { sig: 'hco3', r: [22, 26], u: 'mEq/L', s: 'el bicarbonato de sodio se ajusta contra el bicarbonato y el pH arteriales; en la alcalinización urinaria el objetivo es el pH de la orina, que el modelo no representa' }, n: 'Bicarbonato de sodio', g: 'tx', route: 'ivc', dur: 0.1, alt: { inf: { ru: 'meqh', u: 'mEq/h', d: 50, r: [10, 200] } }, u: 'mEq', d: 100, r: [20, 400], tau: 4, mode: 'unica', F: 1, vd: 0.5, th: 2, path: { renal: 0.8, plasma: 0.2 }, cu: 'mEq/L', cf: 1, pb: 0,
    tg: [['ALKAL', 1, 0.4]], keo: [5, 5],
    note: 'Alcaliniza el plasma y la orina. En intoxicación por tricíclicos y otros bloqueadores de canales de Na⁺ con QRS > 100 ms o arritmia ventricular: 1–2 mEq/kg en bolo, repetir hasta estrechar el QRS (objetivo pH 7,45–7,55). En salicilatos y fenobarbital aumenta la eliminación renal y reduce la entrada al SNC. Vigilar K⁺ (la alcalosis lo desplaza al intracelular), Na⁺ y sobrecarga de volumen.' },
  { id: 'azulmet', refX: { sig: 'methb', r: [0, 2], u: '%', s: 'el azul de metileno se titula contra la fracción de metahemoglobina: normal por debajo del 2 %, y el tratamiento se indica por encima del 20–30 % o antes si hay síntomas o anemia, buscando bajarla del 10 %' }, mw: 319.9, n: 'Azul de metileno', g: 'tx', route: 'ivc', dur: 0.15, u: 'mg', d: 70, r: [10, 250], tau: 6, mode: 'unica', F: 1, vd: 8, cl: 1.96, th: 5.25, path: { hep: 0.42, plasma: 0.30, renal: 0.28 }, cu: 'μg/mL', cf: 1, pb: 95,
    /* v59, contrastado con Peter et al., Eur J Clin Pharmacol 2000 (doi 10.1007/s002280000124; 100 mg EV, n = 7, sangre total):
       curso multifásico con t½ terminal 5,25 h, AUC 137 nmol·min/mL y 28 % de la dosis en orina. De dosis/AUC sale un
       clearance de 137 L/h (1,96 L/h/kg), mayor que el flujo hepático: la parte que el hígado no puede explicar se asigna a
       reducción extrahepática a leucoazul de metileno (vía «plasma»). La ficha anterior (Vd 20 L/kg, t½ 24 h) daba un AUC
       3 veces mayor que el medido. Vd 8 L/kg es calibrado: reproduce la t½ de 4–7 h entre las 4 y las 24 h. */
    /* v60: el efecto ocurre dentro del eritrocito, donde el azul de metileno se concentra y se recicla como leucoazul; no sigue
       a la concentración plasmática, que cae 10 veces en la primera hora por distribución. Con la constante de salida anterior
       (2 /h) la metahemoglobina volvía a subir desde los 15 min y a las 3 h había recuperado dos tercios de lo corregido. Ahora
       el efecto se instala en minutos y decae con la semivida terminal medida en sangre total (5,25 h, Peter 2000):
       la metahemoglobina baja de 39 a 12 % y se mantiene bajo 20 % unas 6 h si el oxidante persiste. Calibrado. */
    tg: [['METHBR', 1, 0.35], ['OXHEM', 1, 1.0]], keo: [4, 0.132],
    note: 'Acelera la reducción de metahemoglobina por la vía NADPH-metahemoglobina reductasa. 1 mg/kg IV en 5–30 min; se puede repetir a los 30–60 min. Indicado con MetHb > 20–30 % o síntomas de hipoxia tisular. Ineficaz y potencialmente hemolítico en déficit de G6PD. Es un inhibidor potente de la MAO: riesgo de síndrome serotoninérgico con ISRS.' },
  /* v65. Fármacos incorporados para cubrir RyR1, KATP, ENaC, OCT2 y PPARγ. Los parámetros PK son los de las fichas de
     producto y los publicados que se citan en cada nota; las CE50 (k × Cref) están calibradas para reproducir el efecto
     clínico descrito, no medidas en el receptor. */
  { id: 'glibenclamida', mw: 494.0, n: 'Glibenclamida', g: 'en', route: 'oral', u: 'mg', d: 5, r: [1.25, 20], tau: 24, mode: 'cronica', F: 0.9, ka: 1.0, vd: 0.2, th: 5, path: { CYP2C9: 0.6, CYP3A4: 0.2, hep: 0.2 }, cu: 'ng/mL', cf: 1000, ref: [50, 300], refL: 'tras 5 mg', pb: 99,
    tg: [['KATP', -1, 1.5]], keo: [1.0, 1.0],
    met: [{ n: '4-trans-hidroxiglibenclamida (activo)', via: 'CYP2C9', y: 0.4, vd: 0.2, th: 10, path: { renal: 0.8, hep: 0.2 }, tg: [['KATP', -1, 3]] }],
    note: 'Cierra el canal KATP (Kir6.2/SUR1) de la célula β y libera insulina de forma independiente de la glucemia: por eso causa hipoglucemia aunque el paciente no coma. Su metabolito hidroxilado es activo y se elimina por riñón, de modo que en la enfermedad renal crónica y en el adulto mayor el efecto se prolonga días. CYP2C9 (los metabolizadores lentos acumulan) y CYP3A4. Antídoto de la hipoglucemia refractaria: octreotida (no está en el vademécum).' },
  { id: 'glimepirida', mw: 490.6, n: 'Glimepirida', g: 'en', route: 'oral', u: 'mg', d: 2, r: [1, 8], tau: 24, mode: 'cronica', F: 1, ka: 1.5, vd: 0.13, th: 6, path: { CYP2C9: 0.85, hep: 0.15 }, cu: 'ng/mL', cf: 1000, ref: [100, 400], refL: 'tras 2–4 mg', pb: 99.5,
    tg: [['KATP', -1, 1.4]], keo: [1.0, 1.0],
    met: [{ n: 'M1 hidroximetilglimepirida (activo, ≈ ⅓ de la actividad)', via: 'CYP2C9', y: 0.4, vd: 0.15, th: 5, path: { renal: 0.8, hep: 0.2 }, tg: [['KATP', -1, 4]] }],
    note: 'Sulfonilurea de una toma diaria. Metabolismo casi total por CYP2C9 a M1 (activo, eliminación renal): el genotipo *2/*3 y la enfermedad renal prolongan la hipoglucemia. Con menos hipoglucemia grave que la glibenclamida en las comparaciones, pero sin eliminarla.' },
  { id: 'pioglitazona', mw: 356.4, n: 'Pioglitazona', g: 'en', route: 'oral', u: 'mg', d: 30, r: [15, 45], tau: 24, mode: 'cronica', F: 0.8, ka: 1.0, vd: 0.63, th: 16, path: { hep: 0.7, CYP3A4: 0.3 }, cu: 'μg/mL', cf: 1, ref: [0.5, 2.5], refL: 'pioglitazona total (con metabolitos activos M-III y M-IV); Cmax ≈ 1,2 μg/mL tras 30 mg', pb: 99,
    tg: [['PPARG', 1, 0.6]],
    note: 'Agonista PPARγ: sensibiliza a la insulina y baja la glucemia solo por encima de la normal, con respuesta de semanas (genómica), no de horas. Retiene sal y agua —edema en el 5–15 %, más con insulina; en metaanálisis, RR de edema 1,63 y de insuficiencia cardíaca 1,32 (Liao 2017, BMJ Open)— y puede precipitar insuficiencia cardíaca, por lo que está contraindicada en la insuficiencia cardíaca sintomática. El mecanismo renal está en discusión: se ha propuesto ENaC del colector, intercambiador Na⁺/H⁺ proximal y Na⁺/K⁺-ATPasa (Bełtowski 2013, doi 10.1155/2013/628628). El metabolismo es por CYP2C8 (no modelado: aquí «hepático») y CYP3A4; la curva es la de pioglitazona total.' },
  // 1.0.0-rc.1: ka 0,6 → 0,22 /h. Con 0,6 el pico plasmático llegaba a las 0,8 h; la ficha FDA lo da a las 3–4 h
  // (DailyMed setid 5eedadbd-9be9-b920-e063-6394a90afa68). Con 0,22 llega a las ≈ 3,4 h.
  { id: 'amilorida', mw: 229.6, n: 'Amilorida', g: 'cv', route: 'oral', u: 'mg', d: 5, r: [2.5, 20], tau: 24, mode: 'cronica', F: 0.5, ka: 0.22, vd: 5, th: 9, path: { renal: 0.6, OCT2: 0.3, hep: 0.1 }, cu: 'ng/mL', cf: 1000, ref: [3, 40], refL: 'tras 5–10 mg', pb: 40,
    tg: [['ENAC', -1, 1.2]], keo: [0.35, 0.35],
    note: 'Bloquea ENaC en el túbulo colector: ahorra K⁺ (hiperkalemia), pierde Na⁺ y acidifica poco (acidosis tubular tipo 4). Se elimina sin cambios por filtración y secreción tubular (OCT2/MATE): en la enfermedad renal crónica se acumula y el riesgo de hiperkalemia crece, sobre todo con IECA/ARA-II, AINE o KCl.' },
  { id: 'trimetoprim', mw: 290.3, n: 'Trimetoprim', g: 'ai', route: 'oral', u: 'mg', d: 160, r: [50, 400], tau: 12, mode: 'cronica', F: 1, ka: 1.2, vd: 1.6, th: 10, path: { renal: 0.6, CYP3A4: 0.15, CYP2C9: 0.1, hep: 0.15 }, cu: 'μg/mL', cf: 1, ref: [1, 8], refL: 'tras 160 mg', pb: 44,
    inh: { OCT2: [0.6, 0.5] },   // ↑ AUC de metformina +30 % (Müller 2014) y +37 % (Grün 2013) en voluntarios; modelo ×1,33
    tg: [['DHFR', -1, 0.2], ['ENAC', -1, 2.3], ['OCT2I', -1, 1.0]],
    note: 'Antagonista del folato bacteriano. Con la estructura de la amilorida, bloquea ENaC del colector: la hiperkalemia aparece con dosis habituales, sobre todo en el adulto mayor, en la enfermedad renal y junto a IECA/ARA-II. Inhibe además OCT2/MATE1: sube la creatinina sérica sin caída real de la filtración y aumenta la exposición a metformina (AUC +30–37 % en voluntarios sanos: Müller 2014, Eur J Clin Pharmacol; Grün 2013, Br J Clin Pharmacol). El K⁺ >5,0 aparece en ~22 % y >5,5 en ~10 % de los tratados, con relación a la dosis y al uso de IECA/ARA-II, ahorradores de potasio o AINE (metaanálisis de Faré 2022, J Antimicrob Chemother); en un ensayo con 960 mg dos veces al día el K⁺ subió solo 0,21 mmol/L de media (Chan 2017). Eliminación 60 % renal sin cambios: acumula en la enfermedad renal.' },
  { id: 'octreotida', mw: 1019.2, n: 'Octreotida', g: 'tx', route: 'sc', u: 'μg', d: 50, r: [25, 200], tau: 6, mode: 'repetida', F: 1, ka: 6 /* SmPC Reino Unido 5.2: absorción s.c. rápida y completa, pico antes de 30 min (con ka 1,5 el pico caía a 1,2 h) */, vd: 0.27, th: 1.7, path: { renal: 0.35, hep: 0.65 }, cu: 'ng/mL', cf: 1, ref: [0.5, 5], refL: 'tras 50–100 μg SC', pb: 65,
    tg: [['SSTR2', 1, 0.5]], keo: [1.0, 1.0],
    note: 'Análogo de la somatostatina: se une a SSTR2 de la célula β y frena la liberación de insulina que la sulfonilurea mantiene abierta. Es el antídoto de la hipoglucemia por sulfonilurea que recae tras la glucosa: 50 μg SC/IV y luego 50 μg cada 6 h (Glatstein 2012, Clin Toxicol; 40–100 μg en las series), porque la glucosa sola estimula más secreción de insulina. En las series la hipoglucemia recurre aún en 22–50 % de los tratados (con la pauta de 50 μg cada 6 h el modelo no la reproduce; con una sola dosis de 75 μg sí: la glucemia se sostiene ~8 h y vuelve hacia el valor de partida a las 10–12 h, como en el ensayo de Fasano 2007, Ann Emerg Med, donde la diferencia con placebo duró 8 h; la magnitud de la reversión es calibración propia); la evidencia es de series y casos, no de ensayos aleatorizados (Lheureux 2005). Aquí la ocupación de SSTR2 revierte hasta el 85 % del efecto del bloqueo de KATP; sin sulfonilurea casi no cambia la glucemia. Parámetros PK de ficha de producto (t½ ≈ 1,7 h, 32 % renal).' },
  { id: 'succinilcolina', mw: 290.4, n: 'Succinilcolina', g: 'se', route: 'iv', u: 'mg', d: 70, r: [20, 200], tau: 1, mode: 'unica', F: 1, vd: 0.1, th: 0.015, path: { BChE: 1 }, cu: 'mg/L', cf: 1, ref: [1, 10], refL: 'dosis de intubación 1–1,5 mg/kg', pb: 0,
    tg: [['NMJ', -1, 0.6], ['SUXD', 1, 0.5], ['RYR', 1, 4]], keo: [40, 40],
    note: 'Relajante despolarizante de acción ultracorta: la butirilcolinesterasa plasmática lo hidroliza en minutos (el bloqueo con 1 mg/kg se recupera en ~10 min; el modelo da ~13 min). En el déficit de la enzima —condición «déficit de butirilcolinesterasa»— se prolonga: ~20 min con una variante y ~2 h en el homocigoto atípico (Jensen 1995, Acta Anaesthesiol Scand: 15–30 min en heterocigotos y 90–180 min en homocigotos atípicos). La variante K en heterocigosis añade solo ~2 min (Bretlau 2013, Anesth Analg) y no se modela por separado. Fasciculaciones, liberación de K⁺ (peligrosa en quemados, inmovilizados y denervados) y desencadenante de hipertermia maligna en el paciente con variante de RYR1.' },
  { id: 'dantroleno', mw: 314.3, n: 'Dantroleno', g: 'tx', route: 'iv', u: 'mg', d: 175, r: [20, 700], tau: 12, mode: 'unica', F: 1, vd: 0.7 /* v1.0.0-rc.1: Vd publicado en su SmPC (49,2 L tras 120 mg EV = 0,70 L/kg). La Cmax de la misma ficha está medida en sangre total y no es comparable con la concentración plasmática del motor, así que el volumen manda */, th: 10, path: { hep: 0.9, renal: 0.1 }, cu: 'mg/L', cf: 1, ref: [6.7, 22.6], refL: 'valle y pico simulados con las pautas de la MHAUS (Podranski 2005)', pb: 90,
    tg: [['RYR', -1, 0.35]], keo: [4, 4],
    note: 'Antídoto de la hipertermia maligna: bloquea RyR1 y cierra la salida de Ca²⁺ del retículo. Dosis inicial 2,5 mg/kg EV rápida, repetida hasta controlar el cuadro (en la práctica hasta 10 mg/kg). Farmacocinética bicompartimental, V1 3,2 L, V2 22,9 L y CL 0,03 L/min con escala lineal al peso (Podranski 2005, doi 10.1213/01.ANE.0000184184.40504.F3); aquí se usa su Vss (≈ 0,37 L/kg) y t½ ≈ 10 h. La CE50 está calibrada para que la dosis inicial alcance la ocupación terapéutica. Debilidad muscular como efecto propio, y hepatotoxicidad en el uso oral prolongado (no modelada). La evolución de la crisis es calibración propia: el modelo llega a 39–40 °C y PaCO₂ ~90 mmHg en 2–3 h sin tratamiento, y con dantroleno el CO₂ cae a casi lo normal en ~1 h y la temperatura en ~1 h (en casos, el EtCO₂ se normalizó en ~30 min: Kang 2012, Korean J Anesthesiol; Xiao 2024, Medicine). La velocidad de subida del modelo (1–2 °C en 30 min) queda dentro de los casos (EtCO₂ 37→72 mmHg y +1,3 °C en 10 min: Kang 2012), y la CK reproduce el efecto del retraso: crisis tratada a los 10 min con CK ~140 U/L a las 14 h frente a >18.000 si el dantroleno llega a las 4 h (Kiên 2025: rabdomiólisis leve con dantroleno precoz y significativa con 4 h de retraso). Dato de contraste: temperatura máxima mediana 39,1 °C y 1,6 veces más complicaciones por cada 30 min de retraso del dantroleno (Larach 2010, Anesth Analg); inicio del dantroleno a los 45 min del primer signo en sobrevivientes y a los 100 min en fallecidos (Toyota 2023). No hay un estudio que valide la velocidad de subida o de reversión.' },
  { id: 'glucagon', refN: 'se titula contra la glucemia o, en la intoxicación por betabloqueadores, contra la frecuencia y la presión; no hay rango plasmático en uso', mw: 3483, n: 'Glucagón', g: 'tx', route: 'iv', u: 'mg', d: 5, r: [0.5, 15], tau: 1, mode: 'unica', F: 1, vd: 0.25, th: 0.15, path: { hep: 0.6, renal: 0.4 }, cu: 'ng/mL', cf: 1000, pb: 10,
    tg: [['GCGR', 1, 0.3]], keo: [8, 8],
    note: 'Eleva el AMPc miocárdico sin pasar por el receptor β: es el tratamiento temprano de la intoxicación por betabloqueadores y bloqueadores de canales de calcio. Bolo 5–10 mg IV lento en 10 min (atenúa las náuseas) y luego infusión a la dosis que logró respuesta por hora. t½ muy corta (7–12 min), por eso requiere infusión. En hipoglucemia grave sin acceso venoso, 0,5–1 mg IM/SC.' },
  { id: 'vitk', refN: 'el efecto se lee en el INR con horas de retraso, porque hay que resintetizar los factores dependientes de vitamina K; la concentración de la vitamina no se mide para esto', mw: 450.7, n: 'Fitomenadiona (vitamina K₁)', g: 'tx', route: 'ivc', dur: 0.5, u: 'mg', d: 10, r: [1, 50], tau: 24, mode: 'unica', F: 1, vd: 0.2, th: 1.7, path: { hep: 0.9, renal: 0.1 }, cu: 'ng/mL', cf: 1000, pb: 90,
    tg: [['VITK', 1, 0.3]], keo: [0.35, 0.12],
    note: 'Permite regenerar los factores II, VII, IX y X. El efecto no es inmediato: primer cambio del INR a las 6–8 h y corrección completa a las 24–48 h, porque depende de la síntesis hepática de factores. Por eso, en hemorragia grave se asocia complejo protrombínico (efecto en 30 min). Diluir en 50 mL de SG 5 % en 15–30 min, máximo 1 mg/min: la administración rápida se asocia a reacciones anafilactoides.' },
  { id: 'protamina', refN: 'se dosifica estequiométricamente contra la heparina que hay que neutralizar (alrededor de 1 mg por cada 100 UI) y se verifica con el TTPa o el tiempo de coagulación activado, no con su concentración', mw: 4500, n: 'Sulfato de protamina', g: 'tx', route: 'ivc', dur: 0.2, u: 'mg', d: 50, r: [5, 100], tau: 4, mode: 'unica', F: 1, vd: 0.1, th: 0.12, path: { plasma: 1 }, cu: 'μg/mL', cf: 1, pb: 80,
    tg: [['REVHEP', 1, 0.3]], keo: [10, 10],
    note: 'Neutraliza la heparina no fraccionada formando un complejo inactivo (1 mg por cada 100 UI de heparina de la última hora). Revierte solo parcialmente las HBPM (≈ 60 % de la actividad anti-Xa de la enoxaparina). Nunca más de 5 mg/min (50 mg en 10 min): la infusión rápida causa hipotensión, bradicardia e hipertensión pulmonar. Dosis excesivas tienen efecto anticoagulante propio.' },
  { id: 'idaruci', refN: 'se da en dosis fija de 5 g y se verifica con el tiempo de trombina o el TTPa; no se titula por concentración', mw: 47800, n: 'Idarucizumab', g: 'tx', route: 'ivc', dur: 0.2, u: 'mg', d: 5000, r: [2500, 10000], tau: 12, mode: 'unica', F: 1, vd: 0.127 /* SmPC Praxbind 5.2: Vdss 8,9 L tras 5 g (antes 0,06) */, th: 10.3, path: { renal: 0.8, plasma: 0.2 }, cu: 'μg/mL', cf: 1, pb: 0,
    tg: [['IIAD', 1, 0.3]], keo: [12, 12],
    note: 'Fragmento Fab que se une al dabigatrán con afinidad 350 veces mayor que la trombina. 5 g (2 viales de 2,5 g) en dos bolos o infusiones consecutivas; reversión completa en menos de 1 min. Puede requerirse una segunda dosis de 5 g si reaparecen los parámetros de coagulación alterados. No revierte los inhibidores del factor Xa: para apixabán y rivaroxabán se usa andexanet alfa o complejo protrombínico.' },
  { id: 'carbon', refN: 'no se absorbe: actúa en la luz intestinal adsorbiendo el tóxico, así que por definición no tiene concentración plasmática ni rango', n: 'Carbón activado', g: 'tx', route: 'oral', u: 'g', d: 50, r: [10, 100], tau: 4, mode: 'unica', F: 0.001, ka: 3, vd: 0.5, th: 2, path: { plasma: 1 }, cu: 'g/L', cf: 1, pb: 0,
    tg: [['ADSORB', 1, 0.3]],
    note: 'Adsorbe el tóxico en el tubo digestivo; no se absorbe. 50 g (relación ideal carbón:tóxico 10:1), idealmente en la primera hora, con ventana hasta 4 h en ingestas masivas, formas de liberación prolongada o tóxicos que enlentecen el tránsito. No adsorbe alcoholes, metales (hierro, litio), electrolitos ni cáusticos. Contraindicado sin vía aérea protegida por el riesgo de neumonitis por aspiración.' },
  { id: 'hidroxocob', refN: 'se da en dosis fija de 5 g, repetible, y se valora contra el lactato y el estado hemodinámico; su concentración no se mide en la urgencia', mw: 1346.4, n: 'Hidroxocobalamina', g: 'tx', route: 'ivc', dur: 0.4, u: 'mg', d: 5000, r: [2500, 10000], tau: 8, mode: 'unica', F: 1, vd: 0.4, th: 28, path: { renal: 0.7, hep: 0.3 }, cu: 'μg/mL', cf: 1, pb: 60,
    tg: [['CNSCAV', 1, 0.35]], keo: [6, 6],
    note: 'Capta el cianuro formando cianocobalamina, que se elimina por orina. 5 g IV en 15 min (15 mL/min); se puede repetir 5 g según la gravedad. Indicada ante sospecha de intoxicación por cianuro (incendio en espacio cerrado con hollín, acidosis láctica e hipotensión) sin esperar la confirmación. Tiñe de rojo la piel, las mucosas y la orina, e interfiere con la co-oximetría y varios parámetros de laboratorio.' },
  { id: 'carnitina', refN: 'la repleción busca normalizar la carnitina libre endógena, que es un valor fisiológico y no un rango terapéutico del fármaco; en la hepatotoxicidad por valproato se dosifica por peso', mw: 161.2, n: 'L-carnitina', g: 'tx', route: 'ivc', dur: 0.5, u: 'mg', d: 7000, r: [1000, 20000], tau: 8, mode: 'repetida', F: 1, vd: 0.3, th: 17.4, path: { renal: 0.9, hep: 0.1 }, cu: 'μg/mL', cf: 1, pb: 0,
    tg: [['NH3RED', 1, 0.4]], keo: [1, 0.5],
    note: 'Repone la carnitina que consume el metabolismo del ácido valproico y reactiva la β-oxidación mitocondrial, con lo que baja el amonio. Indicada en intoxicación grave por valproato con encefalopatía, hiperamonemia, hepatotoxicidad o valproatemia > 450 μg/mL: 100 mg/kg (máximo 6 g) en 30 min y luego 15 mg/kg cada 4 h.' }
];
const DB = {}; DRUGS.forEach(d => (DB[d.id] = d));
// Vía efectiva del ítem (permite cambiar VO → EV) y duración de administración en horas
const rtOf = it => it.rt || DB[it.id].route;
const IVR = { iv: 1, ivc: 1, inf: 1 };
function durOf(it) {
  const D = DB[it.id], rt = rtOf(it);
  if (it.dur != null && it.dur > 0) return it.dur / 60;
  // v71. La duración por defecto de un bolo endovenoso pasa de 0,083 h (4,98 min) a 0,075 h (4,5 min). Las dos son
  // convenciones —la ficha no declara duración—, pero 0,075 h son 3 pasos de integración exactos con el paso de
  // 0,025 h y 12 con el paso cuatro veces menor, de modo que el final de la infusión, donde está el pico, cae sobre
  // un punto registrado en ambos casos. Con 0,083 h caía entre puntos y el Cmax registrado quedaba entre un 5 y un
  // 8 % bajo el real en siete fármacos, con el AUC convergiendo: era muestreo de la malla, no error de integración.
  // El valor es fijo y no se calcula a partir del paso, así que las dos corridas de la prueba de estabilidad
  // simulan el mismo régimen, que es lo que hay que comparar.
  let d = rt !== D.route && D.alt && D.alt[rt] && D.alt[rt].dur ? D.alt[rt].dur : (D.dur || (rt === 'iv' ? 0.075 : 1));
  // la duración por defecto cumple la tabla: con dosis altas, respetar la velocidad máxima alarga la infusión
  const P = typeof PREP !== 'undefined' ? PREP[it.id] : null;
  if (P && rt !== 'inf') {
    const mr = P.maxRate != null ? (typeof P.maxRate === 'object' ? P.maxRate.vvp : P.maxRate) : null;
    if (mr) d = Math.max(d, it.dose / mr / 60);
    if (P.minDur) d = Math.max(d, P.minDur / 60);
  }
  return d;
}
const infRu = it => { const D = DB[it.id]; const rt = rtOf(it); return rt !== D.route && D.alt && D.alt[rt] && D.alt[rt].ru ? D.alt[rt].ru : D.ru; };

/* ===== Coeficientes de partición tisular =====
   Los tres métodos mecanísticos que predicen el reparto a los tejidos (Rodgers–Rowland, Schmitt y
   Poulin–Theil con la corrección de Berezhkovskiy) y la composición de cada tejido que usan. */
/* ===================== MOTOR FARMACOCINÉTICO ===================== */
function normPath(p) {
  const o = Object.assign({}, p); let s = 0; for (const k in o) s += o[k];
  if (s < 0.999) o.plasma = (o.plasma || 0) + (1 - s);
  else if (s > 1.001) for (const k in o) o[k] /= s;
  return o;
}
function scaleP(path, pt, M) {
  const mt = M.mat ? (M.mat[path] != null ? M.mat[path] : 1) : 1;
  if (path === 'renal' || path === 'OCT2') return clamp(M.clcr / 100, 0.03, 2) * mt;
  if (path === 'plasma' || path === 'NET' || path === 'pulmon') return 1;
  // v1.0.0-rc.1: β-oxidación mitocondrial, la vía que elimina más del 40 % del valproato (ficha FDA ácido valproico 12.3).
  // Un defecto de la β-oxidación o de la cadena respiratoria la deja en un tercio; el hígado enfermo la arrastra como a
  // cualquier vía mitocondrial, pero menos que a los CYP, porque no depende de la inducción enzimática.
  if (path === 'box') {
    const st = pt.conds && pt.conds.betaox && pt.conds.betaox.st;
    return (st ? 0.35 : 1) * clamp(1 - 0.6 * (1 - M.hep), 0.3, 1) * mt;
  }
  if (path === 'BChE') {   // v65: butirilcolinesterasa plasmática: el déficit genético y la hepatopatía la bajan
    const st = pt.conds && pt.conds.bche && pt.conds.bche.st;
    return (st === 'sev' ? 0.05 : st === 'par' ? 0.4 : 1) * clamp(Math.sqrt(M.hep), 0.4, 1);
  }
  // la conjugación (fase II) se conserva mejor que la oxidación por CYP en la enfermedad hepática: solo la mitad del déficit global
  const hb = PH2[path] ? 1 - 0.5 * (1 - M.hep) : M.hep;
  let s = hb * mt * (M.cyp && M.cyp[path] ? M.cyp[path] : 1) * (PH2[path] && M.p2 && M.p2[path] ? M.p2[path] : 1);
  if (PH[path]) s *= (PH[path][pt[path] || 'NM'] != null ? PH[path][pt[path] || 'NM'] : 1);
  return s;
}
function compsOf(D) { const out = [{ kind: 'p', def: D }]; (D.met || []).forEach(m => out.push({ kind: 'm', def: m })); if (D.loc) out.push({ kind: 'l', def: D.loc }); return out; }

/* ===================== RODGERS–ROWLAND =====================
   Kp tejido/plasma mecanísticos.
   Bases moderadas-fuertes (pKa ≥ 7): Rodgers, Leahy & Rowland, J Pharm Sci 2005;94:1259–76 (unión a fosfolípidos ácidos, Ka_AP desde eritrocitos).
   Ácidos, neutros y bases débiles: Rodgers & Rowland, J Pharm Sci 2006;95:1238–57 (unión a albúmina/lipoproteínas tisulares).
   Composición tisular: tabla de Rodgers & Rowland (rata), usada habitualmente como aproximación en humanos.
   fEW agua extracelular · fIW agua intracelular · fNL lípidos neutros · fNP fosfolípidos neutros · AP fosfolípidos ácidos (mg/g) · KPR razón tejido/plasma de albúmina */
const RRT_RAT = {
  grasa: { fEW: 0.135, fIW: 0.017, fNL: 0.853, fNP: 0.0016, AP: 0.40, KPR: 0.049 },
  hueso: { fEW: 0.100, fIW: 0.346, fNL: 0.017, fNP: 0.0017, AP: 0.67, KPR: 0.100 },
  snc: { fEW: 0.162, fIW: 0.620, fNL: 0.039, fNP: 0.0150, AP: 0.40, KPR: 0.048 },
  intestino: { fEW: 0.282, fIW: 0.475, fNL: 0.049, fNP: 0.0163, AP: 2.41, KPR: 0.158 },
  corazon: { fEW: 0.320, fIW: 0.456, fNL: 0.014, fNP: 0.0111, AP: 2.25, KPR: 0.157 },
  rinones: { fEW: 0.273, fIW: 0.483, fNL: 0.012, fNP: 0.0242, AP: 5.03, KPR: 0.130 },
  higado: { fEW: 0.161, fIW: 0.573, fNL: 0.014, fNP: 0.0240, AP: 4.56, KPR: 0.086 },
  pulmones: { fEW: 0.336, fIW: 0.446, fNL: 0.022, fNP: 0.0128, AP: 3.91, KPR: 0.212 },
  musculo: { fEW: 0.118, fIW: 0.630, fNL: 0.010, fNP: 0.0072, AP: 1.53, KPR: 0.064 },
  piel: { fEW: 0.382, fIW: 0.291, fNL: 0.060, fNP: 0.0044, AP: 1.32, KPR: 0.277 },
  resto: { fEW: 0.118, fIW: 0.630, fNL: 0.010, fNP: 0.0072, AP: 1.53, KPR: 0.064 }
};
const RR_PL_RAT = { fNL: 0.0023, fNP: 0.0013 }, RR_BC_RAT = { fIW: 0.603, fNL: 0.0017, fNP: 0.0029, AP: 0.57 };
/* Composición humana (v8): agua total, lípidos neutros y fosfolípidos totales de Poulin & Theil, J Pharm Sci 2002;91:129–56 (Tabla 1);
   músculo, plasma y eritrocitos humanos de Rodgers & Rowland, Pharm Res 2007;24:918–33 (Tabla VII).
   El agua extracelular, la razón de albúmina y la proporción fosfolípidos neutros/ácidos se toman de la rata (no hay datos humanos por tejido);
   los fosfolípidos neutros y ácidos se escalan por la razón humano/rata de fosfolípidos totales de Poulin & Theil. */
const RRT_HUM = (() => {
  const P = { // [agua H, NL H, PL H, PL rata] (Poulin & Theil, Tabla 1)
    grasa: [0.18, 0.79, 0.002, 0.002], hueso: [0.439, 0.074, 0.0011, 0.0027], snc: [0.77, 0.051, 0.0565, 0.0533], intestino: [0.718, 0.0487, 0.0163, 0.0138],
    corazon: [0.758, 0.0115, 0.0166, 0.0118], rinones: [0.783, 0.0207, 0.0162, 0.0284], higado: [0.751, 0.0348, 0.0252, 0.0303], pulmones: [0.811, 0.003, 0.009, 0.014],
    piel: [0.718, 0.0284, 0.0111, 0.018] };
  const out = {};
  for (const id in RRT_RAT) {
    const r = RRT_RAT[id];
    if (id === 'musculo' || id === 'resto') { out[id] = { fEW: 0.079, fIW: 0.745 - 0.079, fNL: 0.022, fNP: 0.0078, AP: 2.42, KPR: r.KPR }; continue; }
    const [w, nl, pl, plr] = P[id], f = pl / plr;
    out[id] = { fEW: r.fEW, fIW: Math.max(0.005, w - r.fEW), fNL: nl, fNP: r.fNP * f, AP: r.AP * f, KPR: r.KPR };
  }
  return out;
})();
const RR_PL_HUM = { fNL: 0.0032, fNP: 0.0021 }, RR_BC_HUM = { fIW: 0.63, fNL: 0.0012, fNP: 0.0033, AP: 0.57 };
// Por defecto composición humana. En Vss a priori es equivalente a la de rata (132 fármacos: 65,2 vs 66,7 % dentro de 2×) pero sin sesgo (AFE 1,00 vs 0,86);
// en el modo escalado (el que se usa por defecto) reparte menos fármaco al tejido adiposo y mejora la t½ terminal (fentanilo 8,2 → 6,4 h; t½ 26/27 vs 25/27 dentro de 2×).
let RRT = RRT_HUM, RR_PL = RR_PL_HUM, RR_BC = RR_BC_HUM, TISCOMP = 'humana';
function setTisComp(k) { TISCOMP = k === 'rata' ? 'rata' : 'humana'; RRT = TISCOMP === 'rata' ? RRT_RAT : RRT_HUM; RR_PL = TISCOMP === 'rata' ? RR_PL_RAT : RR_PL_HUM; RR_BC = TISCOMP === 'rata' ? RR_BC_RAT : RR_BC_HUM; }
const HCT = 0.45, VBC = 0.035; // L/kg de eritrocitos
const pHp = 7.4, pHiw = 7.0, pHbc = 7.22;
// logP (octanol/agua), pKa, tipo (A ácido, B base, N neutro), B:P sangre/plasma. Valores experimentales de literatura (aproximados).
// v: 'ok' verificado (DrugBank/HMDB/T3DB/FooDB/FDA, planillas de verificación del 26 y 27-10-2026) · 'parc' pKa/tipo verificado, logP solo predicho (ChemAxon/ALOGPS, 28-10-2026) · 'pend' sin valor experimental · 'M' macromolécula (sin R&R)
const PHYS = {
  paracetamol: { logP: 0.46, pKa: 9.4, t: 'N', bp: 1, v: 'ok' }, ibuprofeno: { logP: 3.97, pKa: 4.4, t: 'A', bp: 0.55, v: 'ok' } /* logP medido de Avdeef 1997 (vía HMDB); el 3,48 venía de PKKB sin referencia */, aas: { logP: 1.19, pKa: 3.5, t: 'A', bp: 0.6, v: 'ok' },
  tramadol: { logP: 3.01, pKa: 9.41, t: 'B', bp: 1.0, v: 'ok' }, morfina: { logP: 0.89, pKa: 8.35, t: 'B', bp: 1.02, v: 'ok' } /* Rodgers & Rowland 2007 (Tabla II) */, fentanilo: { logP: 4.05, pKa: 8.99, t: 'B', bp: 1.0, v: 'ok' } /* pKa de Rodgers & Rowland 2007 (Tabla II); con 8,4 el Vss predicho era 2,6× el observado, con 8,99 1,4× */,
  atorvastatina: { logP: 6.36, pKa: 4.46, t: 'A', bp: 0.66, v: 'ok' } /* el logP de la literatura es 4,1 (Poli 2007, coherente con el logD7,4 medido de 1,52, Lennernäs 2003), y el 6,36 es predicho; pero con 4,1 el Vss a priori pasa de 1,5× a 38× el observado (5,4 L/kg): no se usa */, enalapril: { logP: 0.07, pKa: 2.97, t: 'A', bp: 0.6, v: 'ok' } /* medido a pH 4,9, cerca del punto isoeléctrico (Hansch, Leo y Hoekman 1995, vía HSDB) */, losartan: { logP: 4.01, pKa: 5.5, t: 'A', bp: 0.55, v: 'ok' },
  amlodipino: { logP: 3.17, pKa: 8.6, t: 'B', bp: 1.0, v: 'ok' }, furosemida: { logP: 2.03, pKa: 3.9, t: 'A', bp: 0.6, v: 'ok' }, bisoprolol: { logP: 1.87, pKa: 9.57, t: 'B', bp: 1.0, v: 'ok' },
  noradrenalina: { logP: -1.24, pKa: 8.58, t: 'B', bp: 1.0, v: 'ok' }, adrenalina: { logP: -1.37, pKa: 8.6, t: 'B', bp: 1.0, v: 'ok' } /* pKa 8,59 medido a 25 °C (DrugBank, vía PubChem); logP de Mack y Bönisch 1979 */,
  enoxaparina: { t: 'M', v: 'M' }, heparina: { t: 'M', v: 'M' }, insulina: { t: 'M', v: 'M' }, oxitocina: { t: 'M', v: 'M' },
  apixaban: { logP: 1.2, pKa: 13, t: 'N', bp: 0.9, fu: 0.079, v: 'ok' } /* fu ex vivo 7,9 % en sanos (Byon 2019, doi:10.1007/s40262-019-00775-z); logD medido a pH neutro 1,2 (informe EMA de Eliquis 2014 y ficha ambiental Fass): al no ser ionizable, logD = logP */, rivaroxaban: { logP: 1.5, pKa: 13, t: 'N', bp: 0.7, v: 'ok' }, acenocumarol: { logP: 1.98, pKa: 4.7, t: 'A', bp: 0.55, v: 'ok' } /* logP medido de Sengupta y Mondal 1986 (base de Sangster, vía PubChem); el 3,24 era predicho */,
  metadona: { logP: 3.93, pKa: 8.94, t: 'B', bp: 0.75, v: 'parc' },
  lamotrigina: { logP: 2.5, pKa: 5.7, t: 'B', bp: 1.0, v: 'parc' },
  claritromicina: { logP: 3.16, pKa: 8.99, t: 'B', bp: 0.9, v: 'parc' }, rifampicina: { logP: 2.7, pKa: 7.9, t: 'B', bp: 0.9, v: 'parc' },
  metformina: { logP: -0.5, pKa: 12.4, t: 'B', bp: 1.0, v: 'ok' }, levotiroxina: { logP: 3.5, pKa: 6.7, t: 'A', bp: 0.55, v: 'parc' },
  prednisona: { logP: 1.46, pKa: 13, t: 'N', bp: 1.0, v: 'ok' } /* Hansch, Leo y Hoekman 1995 (vía HSDB); 1,62 es el de la prednisolona */, hidrocortisona: { logP: 1.69, pKa: 13, t: 'N', bp: 1.0, v: 'ok' },
  amoxicilina: { logP: 0.87, pKa: 2.4, t: 'A', bp: 0.55, v: 'ok' } /* base LOGKOW de Sangster 1994 (vía PubChem); el −1,99 de PKKB no trae referencia. Zwitterión: confianza baja */, amoxiclav: { logP: 0.87, pKa: 2.4, t: 'A', bp: 0.55, v: 'ok' }, ceftriaxona: { logP: -1.34, pKa: 3.2, t: 'A', bp: 0.55, v: 'ok' },
  azitromicina: { logP: 4.02, pKa: 8.7, t: 'B', bp: 1.0, v: 'ok' }, tld: { logP: 2.2, pKa: 8.2, t: 'A', bp: 0.5, v: 'parc' } /* el único valor medido hallado (dolutegravir log Dow pH 7 = −2,45, OECD 107, evaluación ambiental del EPAR) empeora la predicción (1,47 → 2,12×): no se usa */ /* TDF: logP exp −1,6 · 3TC: logP exp −1,4 (planilla 28-10-2026; para separar componentes) */,
  salbutamol: { logP: -0.39, pKa: 10.3, t: 'B', bp: 1.0, v: 'ok' } /* medido: Gulyaeva 2002 (base de Sangster, vía PubChem); el 0,64 era la estimación de EPI Suite */, budesonida: { logP: 3.15, pKa: 13, t: 'N', bp: 0.8, v: 'ok' }, omeprazol: { logP: 2.23, pKa: 4.0, t: 'B', bp: 0.6, v: 'ok' },
  ondansetron: { logP: 1.92, pKa: 7.4, t: 'B', bp: 0.83, v: 'ok' } /* logP de Rodgers & Rowland 2007 (Tabla II) */, midazolam: { logP: 3.15, pKa: 6.01, t: 'B', bp: 0.66, ma: 2.90, v: 'ok' } /* logP/pKa de Rodgers & Rowland 2007 (Tabla III; 4,33 era un valor predicho); log MA de Schmitt 2008 (Tabla 1) */, diazepam: { logP: 2.82, pKa: 3.4, t: 'B', bp: 0.56, ma: 2.76, v: 'ok' },
  propofol: { logP: 3.79, pKa: 11.1, t: 'N', bp: 1.0, v: 'ok' }, dexmedetomidina: { logP: 3.07, pKa: 7.1, t: 'B', bp: 0.9, v: 'ok' },
  sertralina: { logP: 5.29, pKa: 9.16, t: 'B', bp: 1.0, v: 'ok' }, escitalopram: { logP: 4.22, pKa: 9.5, t: 'B', bp: 1.0, v: 'ok' } /* el logP medido es el del citalopram (los enantiómeros lo comparten): 3,41 en PKKB, 3,5 en T3DB; con 3,5 el Vss a priori pasa de 1,9× a 2,9× el observado: no se usa */, fluoxetina: { logP: 4.5, pKa: 9.62, t: 'B', bp: 1.0, v: 'ok' } /* logP 4,50 y pKa 9,62 medidos (Avdeef 2012, citado en Jankovsky 2022); el 8,7 no tenía respaldo */,
  amitriptilina: { logP: 5.04, pKa: 9.4, t: 'B', bp: 0.86, v: 'ok' }, quetiapina: { logP: 2.94, pKa: 6.87, t: 'B', bp: 1.0, v: 'ok' } /* medidos: logP pH-métrico y pKa potenciométrico, Chem Pharm Bull 2016;64(11) doi:10.1248/cpb.c16-00223 */, haloperidol: { logP: 4.28, pKa: 8.3, t: 'B', bp: 1.08, ma: 3.72, v: 'ok' } /* el pKa medido es 8,66 (El Tayar 1985, vía HSDB; ChEMBL 8,65, Settimo 2014), pero con él el Vss a priori pasa de 1,5× a 2,2× el observado: no se usa */,
  psilocibina: { logP: 1.45, pKa: 8.43, t: 'B', bp: 1.0, v: 'ok' }
};
/* ===== Método de Schmitt (Toxicol In Vitro 2008;22:457–67, doi:10.1016/j.tiv.2007.09.010) =====
   Kt:p = fup·(Fint/fuint + κcell:plasma·Fcell/fucell)  (Ec. 12; fup multiplica ambos términos)
   1/fuint = FW + 0,37·(1/fup − FW)  (Ec. 4; razón de proteína intersticio/plasma 0,37)
   1/fucell = FW + KnL·FnL + KnPL·FnPL + KaPL·FaPL + KP·FP  (Ec. 7)
   KnL = Do:w al pH celular (α = 10⁻³, Ec. 13–14); KnPL = afinidad de membrana medida (log MA, Schmitt Tabla 1).
   Variante del simulador: el lípido neutro se trata como aceite vegetal (log Pvo = 1,115·logP − 1,35, Poulin & Theil), porque con
   octanol el método sobreestima el Vss humano ~3× (23 fármacos con MA de Rodgers 2007: 26 % dentro de 2×; con aceite vegetal 70 %, AFE 1,04;
   R&R en los mismos 23: 65 %, AFE 0,97). Sin MA, el modo Schmitt usa R&R para ese fármaco;
   KaPL = KnPL·(fneutro + 20·fcargado) bases, (fneutro + 0,05·fcargado) ácidos (Ec. 15–18); KP = 0,163 + 0,0221·KnPL (Ec. 19).
   κ = razón de D entre plasma y célula (Ec. 10–11).
   Fracciones celular/intersticial, fracción de fosfolípidos ácidos y pH celular: Schmitt Tabla 2. La Tabla 2 publicada trae
   valores de lípido y proteína celular imposibles (p. ej. lípido de cerebro 25,79), por lo que la composición celular se rehace
   con el método de su nota b: agua, lípidos neutros y fosfolípidos humanos de Poulin & Theil 2002 (Tabla 1), agua celular =
   (agua total − 0,94·Fint)/Fcell, lípidos/Fcell y proteína ≈ 1 − agua − lípido − cenizas (cenizas 0,01; hueso 0,29). */
const SCH_T = (() => {
  // [Fcell, Fint, APL/(NPL+APL), pH celular, agua H, NL H, PL H, cenizas]
  const S = {
    grasa: [0.86, 0.14, 0.0006 / 0.0028, 7.10, 0.18, 0.79, 0.002, 0.01], hueso: [0.90, 0.10, 0.04 / 0.15, 7.00, 0.439, 0.074, 0.0011, 0.29],
    snc: [1.00, 0.004, 0.13 / 0.61, 7.10, 0.77, 0.051, 0.0565, 0.01], intestino: [0.90, 0.096, 0.05 / 0.31, 7.00, 0.718, 0.0487, 0.0163, 0.01],
    corazon: [0.86, 0.14, 0.09 / 0.52, 7.10, 0.758, 0.0115, 0.0166, 0.01], rinones: [0.78, 0.22, 0.13 / 0.74, 7.22, 0.783, 0.0207, 0.0162, 0.01],
    higado: [0.82, 0.18, 0.11 / 0.70, 7.23, 0.751, 0.0348, 0.0252, 0.01], pulmones: [0.50, 0.50, 0.11 / 0.49, 6.60, 0.811, 0.003, 0.009, 0.01],
    musculo: [0.88, 0.12, 0.09 / 0.51, 6.81, 0.76, 0.0238, 0.0072, 0.01], piel: [0.69, 0.31, 0.02 / 0.10, 7.00, 0.718, 0.0284, 0.0111, 0.01],
    resto: [0.88, 0.12, 0.09 / 0.51, 6.81, 0.76, 0.0238, 0.0072, 0.01] };
  const out = {};
  for (const id in S) {
    const [Fc, Fi, fa, pH, w, nl, pl, ash] = S[id];
    out[id] = { Fcell: Fc, Fint: Fi, pH, FW: Math.max(0.02, (w - 0.94 * Fi) / Fc), FnL: nl / Fc, FnPL: pl * (1 - fa) / Fc, FaPL: pl * fa / Fc,
      FP: Math.max(0.01, (1 - w - nl - pl - ash) / Fc) };
  }
  return out;
})();
const SCH_ALPHA = 1e-3, SCH_FWPL = 0.93;
function schFrac(ph, pH) { // fracción neutra
  if (ph.t === 'A') return 1 / (1 + Math.pow(10, pH - ph.pKa));
  if (ph.t === 'B') return 1 / (1 + Math.pow(10, ph.pKa - pH));
  return 1;
}
function schKp(D, ph, fu) {
  const P = Math.pow(10, ph.logP), KnPL = ph.ma != null ? Math.pow(10, ph.ma) : P, KP = 0.163 + 0.0221 * KnPL;
  const Dw = pH => { const fn = schFrac(ph, pH); return fn * (1 - SCH_ALPHA) + SCH_ALPHA; }; // D/D0
  const fuint = 1 / (SCH_FWPL + 0.37 * (1 / fu - SCH_FWPL));
  const out = {};
  for (const id in SCH_T) {
    const T = SCH_T[id], fn = schFrac(ph, T.pH), fc = 1 - fn;
    const KnL = (SCH_VO ? Math.pow(10, 1.115 * ph.logP - 1.35) : P) * Dw(T.pH); // SCH_VO: lípido neutro como aceite vegetal (Poulin & Theil)
    const KaPL = KnPL * (fn + (ph.t === 'B' ? 20 : ph.t === 'A' ? 0.05 : 1) * fc);
    const fucell = 1 / (T.FW + KnL * T.FnL + KnPL * T.FnPL + KaPL * T.FaPL + KP * T.FP);
    const kappa = Dw(pHp) / Dw(T.pH);
    out[id] = Math.max(1e-3, fu * (T.Fint / fuint + kappa * T.Fcell / fucell));
  }
  return out;
}
/* ===== Poulin & Theil 2002 con la corrección de Berezhkovskiy 2004 (J Pharm Sci 93:1628, doi:10.1002/jps.20073) =====
   Kp = [P·(Vnl+0,3·Vph) + 0,7·Vph + Vw/fut] / [P·(Vnl,p+0,3·Vph,p) + 0,7·Vph,p + Vw,p/fup]; fut = 1/(1 + 0,5·(1−fup)/fup);
   tejido adiposo con D de aceite vegetal (log Pvo = 1,115·logP − 1,35, ionización a pH 7,4) y fut = 1. Composición humana de P&T (Tabla 1). */
const PTB_T = { grasa: [0.18, 0.79, 0.002], hueso: [0.439, 0.074, 0.0011], snc: [0.77, 0.051, 0.0565], intestino: [0.718, 0.0487, 0.0163], corazon: [0.758, 0.0115, 0.0166],
  rinones: [0.783, 0.0207, 0.0162], higado: [0.751, 0.0348, 0.0252], pulmones: [0.811, 0.003, 0.009], musculo: [0.76, 0.0238, 0.0072], piel: [0.718, 0.0284, 0.0111], resto: [0.76, 0.0238, 0.0072] };
const PTB_PL = [0.945, 0.0035, 0.00225];
function ptbKp(ph, fu) {
  const P = Math.pow(10, ph.logP), Pvo = Math.pow(10, 1.115 * ph.logP - 1.35);
  const ion = ph.t === 'A' ? 1 + Math.pow(10, pHp - ph.pKa) : ph.t === 'B' ? 1 + Math.pow(10, ph.pKa - pHp) : 1;
  const fut = 1 / (1 + 0.5 * (1 - fu) / fu), out = {};
  for (const id in PTB_T) {
    const [w, nl, pl] = PTB_T[id], fat = id === 'grasa', K = fat ? Pvo / ion : P, ft = fat ? 1 : fut;
    out[id] = Math.max(1e-3, (K * (nl + 0.3 * pl) + 0.7 * pl + w / ft) / (K * (PTB_PL[1] + 0.3 * PTB_PL[2]) + 0.7 * PTB_PL[2] + PTB_PL[0] / fu));
  }
  return out;
}
// Por defecto el método combinado: 132 fármacos 72 % dentro de 2× (R&R 65 %); 15 del simulador con entradas medidas 9/15, GMFE 1,61 (R&R 9/15, 1,70)
let KPMETHOD = 'comb', SCH_VO = true;
function setKpMethod(m, vo) { KPMETHOD = m === 'schmitt' || m === 'comb' ? m : 'rr'; SCH_VO = vo == null ? true : !!vo; }
function rrKp(D) {
  const ph = PHYS[D.id]; if (!ph) return null;
  if (ph.t === 'M') { // péptidos y polisacáridos: confinados al líquido extracelular (no atraviesan membranas ni BHE)
    const kp = {}; let vss = VPL; for (const id in RRT) { kp[id] = id === 'snc' ? 0.005 : RRT[id].fEW; }
    TIS.forEach(t => (vss += t.V * kp[t.id]));
    return { kp, vss, fu: clamp(1 - (D.pb || 0) / 100, 0.003, 1), EP: 0, ph };
  }
  const fu = clamp(ph.fu != null ? ph.fu : 1 - (D.pb || 0) / 100, 0.003, 1);   // ph.fu: fracción libre medida in vivo cuando difiere de la de la ficha
  // Schmitt solo con afinidad de membrana medida (ph.ma); sin ella cae a R&R (con logP como sustituto acierta 48 % vs 65 %)
  if (KPMETHOD === 'schmitt' && ph.ma != null) return rrFinish(D, schKp(D, ph, fu), fu, ph, 'schmitt');
  const P = Math.pow(10, ph.logP), Pad = Math.pow(10, 1.115 * ph.logP - 1.35);
  const out = {};
  const strongBase = ph.t === 'B' && ph.pKa >= 7;
  let KaAP = 0;
  if (strongBase) {
    const Yp = 1 + Math.pow(10, ph.pKa - pHp);
    const KpuBC = (HCT - 1 + ph.bp) / (HCT * fu);
    KaAP = Math.max(0, (KpuBC - (1 + Math.pow(10, ph.pKa - pHbc)) / Yp * RR_BC.fIW - (P * RR_BC.fNL + (0.3 * P + 0.7) * RR_BC.fNP) / Yp) * Yp / (RR_BC.AP * Math.pow(10, ph.pKa - pHbc)));
  }
  for (const id in RRT) {
    const T = RRT[id]; const Pt = id === 'grasa' ? Pad : P;
    let Kpu;
    if (strongBase) {
      const Yp = 1 + Math.pow(10, ph.pKa - pHp);
      Kpu = T.fEW + (1 + Math.pow(10, ph.pKa - pHiw)) / Yp * T.fIW + KaAP * T.AP * Math.pow(10, ph.pKa - pHiw) / Yp + (Pt * T.fNL + (0.3 * Pt + 0.7) * T.fNP) / Yp;
    } else {
      let X = 1, Y = 1;
      if (ph.t === 'A') { X = 1 + Math.pow(10, pHiw - ph.pKa); Y = 1 + Math.pow(10, pHp - ph.pKa); }
      else if (ph.t === 'B') { X = 1 + Math.pow(10, ph.pKa - pHiw); Y = 1 + Math.pow(10, ph.pKa - pHp); }
      Kpu = T.fEW + X / Y * T.fIW + (Pt * T.fNL + (0.3 * Pt + 0.7) * T.fNP) / Y + Math.max(0, 1 / fu - 1 - (P * RR_PL.fNL + (0.3 * P + 0.7) * RR_PL.fNP) / Y) * T.KPR;
    }
    out[id] = Math.max(1e-3, Kpu * fu);
  }
  // combinado: media geométrica por tejido de R&R y Poulin–Theil–Berezhkovskiy; los ácidos solo con R&R (P&T no considera su ionización intracelular)
  if (KPMETHOD === 'comb' && ph.t !== 'A') { const pt = ptbKp(ph, fu); for (const id in out) out[id] = Math.sqrt(out[id] * pt[id]); return rrFinish(D, out, fu, ph, 'comb'); }
  return rrFinish(D, out, fu, ph, 'rr');
}
function rrFinish(D, out, fu, ph, meth = 'rr') {
  // barrera hematoencefálica: ni R&R ni Schmitt consideran transporte (P-gp) ni permeabilidad
  const bbb = BBB[D.id] != null ? Math.min(1, BBB[D.id]) : 0.5;
  out.snc *= bbb;
  const EP = (ph.bp - 1 + HCT) / HCT;
  let vss = VPL + VBC * EP; TIS.forEach(t => (vss += t.V * out[t.id]));
  return { kp: out, vss, fu, EP, ph, method: meth };
}

/* ===== PBPK, compartimentos e integrador =====
   Composición corporal del paciente, armado de los compartimentos de cada línea del régimen y el bucle
   que integra concentraciones, inhibición, inducción y los estados de daño. Es el corazón del motor. */
/* ===================== PBPK =====================
   Modelo fisiológico de perfusión limitada: plasma + 10 tejidos con volumen (L/kg) y fracción del gasto cardíaco
   (valores de referencia de adulto, Brown et al. 1997 / ICRP 89). Kp tejido/plasma escalado para reproducir el Vss del fármaco.
   Hígado well-stirred con primer paso; tejidos rápidos (k > 30 h⁻¹) se agrupan con el plasma. */
const TIS = [
  { id: 'pulmones', n: 'Pulmón', V: 0.0071, q: 1 },
  { id: 'snc', n: 'Cerebro', V: 0.0207, q: 0.12 },
  { id: 'corazon', n: 'Corazón', V: 0.0047, q: 0.04 },
  { id: 'higado', n: 'Hígado', V: 0.0257, q: 0.245 },
  { id: 'rinones', n: 'Riñón', V: 0.0044, q: 0.19 },
  { id: 'intestino', n: 'Intestino y bazo', V: 0.0171, q: 0.18 },
  { id: 'musculo', n: 'Músculo', V: 0.4, q: 0.17 },
  { id: 'grasa', n: 'Tejido adiposo', V: 0.214, q: 0.05 },
  { id: 'piel', n: 'Piel', V: 0.0471, q: 0.05 },
  { id: 'hueso', n: 'Hueso', V: 0.143, q: 0.05 },
  { id: 'resto', n: 'Resto', V: 0.05, q: 0.085 }
];
const VPL = 0.043, QH_FR = 0.245, CO70 = 336; // L/kg plasma; fracción hepática total (arteria + porta); L/h a 70 kg
// `pulmon`: eliminación por exhalación. Para los anestésicos volátiles es casi toda la eliminación, y no
// depende del hígado ni del riñón: por eso la insuficiencia hepática o renal no prolonga su despertar.
const NONHEP = { renal: 1, OCT2: 1, plasma: 1, NET: 1, pulmon: 1, BChE: 1 };
/* ===== Composición corporal (v9): sexo, talla, peso y contextura → volúmenes de tejido, flujos y clearance =====
   Masa libre de grasa (FFM): Janmahasatian et al., Clin Pharmacokinet 2005;44:1051–65 (doi:10.2165/00003088-200544100-00004).
   Volemia: Lemmens et al., Obes Surg 2006;16:773–6 (70 mL/kg ÷ √(IMC/22); doi:10.1381/096089206777346673).
   Referencia (identidad con versiones previas): hombre, 70 kg, 172 cm, contextura promedio.
   Supuestos docentes: el músculo escala con la FFM y con un factor de contextura (sarcopénica 0,75; atlética 1,2), y la diferencia
   se traslada a la grasa; el tejido adiposo escala con la masa grasa; el cerebro es fijo; los demás órganos escalan con la FFM;
   el flujo de cada tejido escala con su masa^0,75 (adiposo, lineal). El clearance escala con la FFM (Han, Duffull et al. 2007).
   En pediatría (6–12 años) la ecuación no es válida: se mantiene el escalamiento proporcional al peso. */
const BUILD = { sarco: { n: 'Sarcopénica (poca masa muscular)', m: 0.75 }, prom: { n: 'Promedio', m: 1 }, atl: { n: 'Atlética (musculosa)', m: 1.2 },
  ob1: { n: 'Obesidad tipo 1 (IMC 30–34,9)', m: 1, bmi: [30, 35, 32.5], st: 'o1' }, ob2: { n: 'Obesidad tipo 2 (IMC 35–39,9)', m: 1, bmi: [35, 40, 37.5], st: 'o2' }, ob3: { n: 'Obesidad tipo 3 (IMC ≥ 40)', m: 1, bmi: [40, 90, 43], st: 'o3' } };
// clase de obesidad según IMC (OMS)
const obClass = bmi => bmi >= 40 ? 'ob3' : bmi >= 35 ? 'ob2' : bmi >= 30 ? 'ob1' : null;
const ffmJ = (sex, w, h) => { const bmi = w / Math.pow(h / 100, 2); return sex === 'F' ? 9270 * w / (8780 + 244 * bmi) : 9270 * w / (6680 + 216 * bmi); };
const bvL = (w, h) => 0.07 * w / Math.sqrt(w / Math.pow(h / 100, 2) / 22);
const BREF = (() => { const ffm = ffmJ('M', 70, 172); return { ffm, fm: 70 - ffm, mus: 0.4 * 70, bv: bvL(70, 172), ffmF: ffmJ('F', 60, 163) }; })();
// v67: cociente mujer/hombre de las masas de referencia ICRP 89 (tabla 2.8), aplicado a la mujer de referencia (60 kg, 163 cm)
const ORGF = { snc: 1300 / 1450, corazon: 250 / 330, higado: 1400 / 1800, rinones: 275 / 310 };
// v67: flujo renal relativo al de 35 años (Fuiano 2001: −1,12 % del valor de los 30 años por año)
let FEMK = null;
function femK() {
  if (FEMK) return FEMK;
  const b = bodyComp({ w: 60, h: 163, sex: 'F', build: 'prom', yrs: 35, _raw: true }), fr = id => TIS.find(t => t.id === id).q;
  FEMK = { rinones: b.co * fr('rinones') * 17 / 19 / b.Q.rinones, higado: b.co * fr('higado') * 27 / 25.5 / b.Q.higado, intestino: b.co * fr('intestino') * 20.5 / 19 / b.Q.intestino };
  return FEMK;
}
const renAge = yrs => yrs == null ? 1 : clamp((1 - 0.0112 * Math.max(0, yrs - 30)) / (1 - 0.0112 * 5), 0.4, 1 / (1 - 0.0112 * 5));
function bodyComp(pt) {
  pt.age = ageGrp(pt);
  // v1.0.0-rc.1: el antecedente de obesidad fija el índice de masa corporal, que es lo que su propio nombre declara.
  // Antes el estado no cambiaba el peso: se podía elegir «tipo 3 (IMC ≥ 40)» en un paciente de 70 kg y 172 cm, que
  // tiene 23,7. Ahora el peso se recalcula desde la talla con el punto medio de cada clase de la OMS (32,5 y 37,5) y
  // con 45 kg/m² para la clase 3, que no tiene techo. En pediatría el estado no toca el peso: ahí el índice se lee
  // contra las curvas por edad y el usuario carga el peso real.
  const _ob = pt.age !== 'ped' && pt.conds && pt.conds.obes && pt.conds.obes.st;
  const _h0 = pt.h || 172;
  const w = _ob ? ({ o1: 32.5, o2: 37.5, o3: 45 }[_ob] || pt.w) * Math.pow(_h0 / 100, 2) : pt.w, h = _h0, sex = pt.age === 'emb' ? 'F' : (pt.sex === 'F' ? 'F' : 'M'), build = BUILD[pt.build] ? pt.build : 'prom';
  const bmi = w / Math.pow(h / 100, 2), bsa = Math.sqrt(h * w / 3600);
  const vol = {}, Q = {};
  if (pt.age === 'ped') {
    const co = CO70 * Math.pow(w / 70, 0.75);
    TIS.forEach(t => { vol[t.id] = t.V * w; Q[t.id] = t.q * co; });
    // el aclaramiento escala con el peso elevado a 0,75 (alometría): por kilo, el niño depura más que el adulto
    return { on: false, w, h, sex, build, bmi, bsa, ffm: null, fm: null, fatPct: null, vol, Q, co, Vp: VPL * w, Vbc: VBC * w, wCL: 70 * Math.pow(w / 70, 0.75) };
  }
  const ffm0 = ffmJ(sex, w, h), s = ffm0 / BREF.ffm;
  const musBase = BREF.mus * s; let mus = musBase * BUILD[build].m;
  let ffm = ffm0 + (mus - musBase);
  if (ffm > 0.95 * w) { mus -= ffm - 0.95 * w; ffm = 0.95 * w; }
  const fm = Math.max(0.03 * w, w - ffm);
  const s75 = Math.pow(s, 0.75);
  // v67: la mujer tiene sus propias masas de referencia (ICRP 89, tabla 2.8: encéfalo 1300 g, corazón 250 g, hígado 1400 g,
  // riñones 275 g, frente a 1450, 330, 1800 y 310 g del hombre). Escalar los órganos del hombre por la masa magra dejaba
  // el riñón de la mujer de referencia en 0,22 L. Se escala ahora desde la referencia femenina (60 kg, 163 cm).
  const fem = sex === 'F', sF = fem ? ffm0 / BREF.ffmF : s;
  TIS.forEach(t => {
    const ref = t.V * 70;
    const rF = fem && ORGF[t.id] ? ORGF[t.id] : null;
    vol[t.id] = t.id === 'snc' ? (fem ? ref * ORGF.snc : ref) : t.id === 'musculo' ? mus : t.id === 'grasa' ? ref * fm / BREF.fm : rF ? ref * rF * sF : ref * s;
    const qr = t.q * CO70;
    Q[t.id] = t.id === 'snc' ? qr : t.id === 'musculo' ? qr * Math.pow(mus / BREF.mus, 0.75) : t.id === 'grasa' ? qr * fm / BREF.fm : qr * s75;
  });
  // v67: fracciones del gasto propias del sexo y caída del flujo renal con la edad; el flujo que se resta o se suma va al
  // compartimento «resto», de modo que el gasto cardíaco total no cambia (lo fija el tamaño corporal).
  //  · mujer (ICRP 89, tabla 2.40): riñones 17 % (hombre 19 %), porta 20,5 % (19 %), hígado total 27 % (25,5 %)
  //  · edad: flujo plasmático renal 618 ± 34 mL/min/1,73 m² a los 30 años (mediana) y 361 ± 29 a los 67 en sanos
  //    seleccionados (Fuiano 2001, doi 10.1046/j.1523-1755.2001.0590031052.x): −1,12 % del valor de los 30 años por año.
  //    Se ancla en 35 años (el paciente de referencia), para no mover la calibración de los fármacos.
  { const q0 = Q.rinones + Q.higado;   // el intestino no se suma: su sangre es la porta, ya contada en el flujo hepático total
    if (fem && !pt._raw) {   // factores fijos, calculados para que la mujer de referencia (60 kg, 163 cm) tenga las fracciones de ICRP 89;
      // así el flujo de estos órganos sigue escalando con la masa magra (no con la grasa) y la obesa no se queda sin «resto»
      const k = femK(); Q.rinones *= k.rinones; Q.higado *= k.higado; Q.intestino *= k.intestino;
    }
    Q.rinones *= renAge(pt.yrs);
    Q.resto += q0 - (Q.rinones + Q.higado);
  }
  let co = 0; TIS.forEach(t => { if (t.id !== 'pulmones' && t.id !== 'intestino') co += Q[t.id]; });
  Q.pulmones = co;
  const bvr = bvL(w, h) / BREF.bv;
  return { on: true, w, h, sex, build, bmi, bsa, ffm, fm, fatPct: fm / w, vol, Q, co, Vp: VPL * 70 * bvr, Vbc: VBC * 70 * bvr, wCL: 70 * ffm / BREF.ffm };
}

function affinity(D) {
  const vd = D.vd, lip = vd >= 2 ? 2 : vd >= 0.7 ? 0.8 : 0.1;
  const p = normPath(D.path); const ren = (p.renal || 0) + (p.OCT2 || 0); const hep = Object.keys(p).filter(k => !NONHEP[k]).reduce((a, k) => a + p[k], 0);
  const a = { pulmones: 1, snc: BBB[D.id] != null ? BBB[D.id] : 0.2, corazon: 1, higado: 1.2 + hep, rinones: 1.2 + ren, intestino: 1, musculo: 1, grasa: lip, piel: 1, hueso: 0.4, resto: 1 };
  if (D.id === 'azitromicina') a.pulmones = 4;
  if (D.id === 'ceftriaxona') a.higado *= 1.5;
  return a;
}
// Criterio con el que un tejido se funde en el volumen central: equilibra con el plasma en menos de lo que el
// solucionador distingue (4 por hora; 40 en los gases, cuya cinética es de minutos), salvo que la ficha lo declare
// lento. Es uno solo para pbpkOf y para la corrección por albúmina de buildComps, que antes lo repetía a mano con el
// umbral fijo de 4 y sin mirar lento: un fármaco muy unido que declarara lento o un gas habrían cambiado de
// estructura al bajar la albúmina.
function esRapido(D, t) { return t.Q / (t.V * t.Kp) > (D.kpb ? 40 : 4) && !(D.lento && D.lento.indexOf(t.id) >= 0); }
function pbpkOf(D, w, M, mode, bc, ev, ecmo) {
  // bc: composición corporal del paciente (bodyComp); sin ella, cuerpo de referencia escalado al peso
  if (!bc) bc = bodyComp({ w, age: 'ped' });
  const qco = M ? M.qco : 1, co = bc.co * qco;
  // qper: qué fracción del cambio del gasto cardíaco llega a los tejidos genéricos y al hígado. Vale 1 salvo que una
  // condición redistribuya el gasto (embarazo: útero, riñón y piel; cirrosis: lecho esplácnico y cortocircuito).
  const qper = M && M.qper != null ? M.qper : 1, qcoT = 1 + (qco - 1) * qper;
  let vmod = 1; if (M) vmod = D.vd < 0.6 ? M.vdHyd : D.vd >= 2 ? M.vdLip : 1 + (M.vdHyd - 1) * 0.5 + (M.vdLip - 1) * 0.5;
  // v1.0.0-rc.1: la expansión del volumen del paciente crítico no es igual para todos los hidrofílicos. La ficha puede
  // declarar vdCritK, que escala cuánto del exceso le toca: la vancomicina medida en sépticos con TRRC da 0,8 L/kg
  // frente a 0,4 del sano (Udy, Int J Antimicrob Agents 2013), o sea el doble, mientras los aminoglucósidos suben
  // alrededor de un 30 %. Con un factor único no se le puede acertar a los dos a la vez.
  if (M && D.vdCritK != null && vmod > 1) vmod = 1 + (vmod - 1) * D.vdCritK;
  // Vss observado (por kg) aplicado al cuerpo de referencia escalado al peso; los Kp se calibran ahí y luego se aplican
  // a los volúmenes de tejido de ESTE paciente, de modo que obesidad, sarcopenia o contextura atlética cambian el Vss.
  if (ev) vmod *= ev;   // variabilidad interindividual del volumen (pt.eta)
  const Vss = (D.vss || D.vd) * w * vmod;   // D.vss: volumen del estado estable cuando el Vd publicado es el de la fase terminal (Vz)
  const rr = D.kpb ? null : rrKp(D);
  let kp = {}, fixed = bc.Vp, fixedRef = VPL * w, src = 'afinidad', qGas = 1;
  if (D.kpb) {
    /* v61. Anestésico inhalado: modelo fisiológico en unidades de GAS. La concentración que sigue el motor es la fracción
       alveolar (% vol), y cada compartimento guarda gas disuelto según su coeficiente de partición tejido:gas
       (λ sangre:gas × λ tejido:sangre, Yasuda 1989). El compartimento central es la sangre (× λ sangre:gas) más la
       capacidad funcional residual (35 mL por kg de masa magra, gas puro), y la sangre que llega a cada tejido lleva
       λ sangre:gas veces la fracción alveolar: por eso los flujos se multiplican por λ. La entrada y la salida son la
       ventilación alveolar (D.cl). Con esto la curva FA/FI tiene sus dos fases sin ajustar volúmenes: un lavado rápido
       de la capacidad residual y una segunda fase limitada por la captación de sangre, músculo y grasa. */
    src = 'gas'; qGas = D.lam;
    fixed = (bc.Vp + bc.Vbc) * D.lam + 0.035 * bc.wCL; fixedRef = fixed;
    TIS.forEach(t => (kp[t.id] = D.lam * D.kpb[t.id] * (ev || 1)));
  } else if (rr) {
    src = mode === 'puro' ? 'rr' : 'rr-esc';
    fixed = bc.Vp + bc.Vbc * rr.EP; fixedRef = VPL * w + VBC * w * rr.EP;
    TIS.forEach(t => (kp[t.id] = rr.kp[t.id]));
    let den = 0; TIS.forEach(t => (den += t.V * w * kp[t.id]));
    const sK = mode === 'puro' ? vmod : Math.max(0.02, (Vss - fixedRef) / den);
    TIS.forEach(t => (kp[t.id] *= sK));
  } else {
    const a = affinity(D); let den = 0; TIS.forEach(t => (den += t.V * w * a[t.id]));
    const sK = Math.max(0, (Vss - fixedRef) / den); TIS.forEach(t => (kp[t.id] = sK * a[t.id]));
  }
  const tis = TIS.map(t => { const V = bc.vol[t.id], Q = bc.Q[t.id] * qcoT * qGas, Kp = Math.max(1e-4, kp[t.id]), o = { id: t.id, V, Q, Kp, A: 0 }; o.fast = esRapido(D, o); return o; });
  // lento: tejidos que NO se funden en el volumen central aunque el criterio de arriba los daría por rápidos.
  // El criterio compara la velocidad de equilibrio del tejido con un umbral fijo, no con la duración de la dosis,
  // así que en un bolo de minutos puede fundir un tejido que tarda más que el propio bolo en equilibrarse y
  // borrar la fase de distribución. Se declara por fármaco, con el volumen central publicado como apoyo.
  // v70. Sobre el intestino y la porta. En la red de distribución el intestino aparece con su propio flujo y, además,
  // su sangre va dentro del flujo hepático total, que ya incluye la porta. Parece un doble conteo, pero no lo es en
  // los 86 fármacos no gaseosos: para ellos el intestino y el hígado equilibran dentro de un paso de integración, el
  // solucionador los funde en el volumen central (fast) y entonces su flujo NO se usa, solo su volumen, que está bien
  // contado una vez. El flujo explícito que el solucionador usa de verdad suma 136 de 336 L/h de gasto en el fentanilo.
  // En los tres halogenados sí son compartimentos explícitos y ahí el flujo del intestino se suma de más. Se probó
  // ponerlos en serie (el intestino drenando al hígado y el hígado tomando solo la arteria hepática, 26,5 % del total,
  // que es lo descrito): la topología queda correcta pero empeora la curva FA/FI, que está medida (sevoflurano a los
  // 5 min pasa de 0,60 a 0,75 frente a 0,6 ± 20 % de Yasuda 1989), porque los parámetros del gas se obtuvieron con
  // esta estructura. Para un gas la diferencia entre serie y paralelo no toca el aclaramiento, porque no hay
  // extracción hepática del agente, así que se deja como está y la recalibración queda anotada como pendiente.   // en un gas la cinética es de minutos: solo se funde con el central lo que equilibra en menos de un paso
  // ECMO: el circuito se agrega como un compartimento más (volumen de cebado, flujo de la bomba, partición por lipofilia),
  // de modo que secuestra fármaco al inicio y lo devuelve después, en vez de eliminarlo
  if (ecmo) { const Kp = circKp(D), o = { id: 'circuito', V: ECCK.circV, Q: ECCK.circQ, Kp, A: 0, circ: true }; o.fast = o.Q / (o.V * o.Kp) > 4; tis.push(o); }
  let Vc = fixed; tis.forEach(t => { if (t.fast) Vc += t.V * t.Kp; });
  let vssModel = fixed; tis.forEach(t => (vssModel += t.V * t.Kp));
  let vssW = fixedRef; TIS.forEach(t => (vssW += t.V * w * Math.max(1e-4, kp[t.id])));   // Vss si el cuerpo fuera proporcional al peso
  const Qh = bc.Q.higado * qcoT * (M ? M.qh : 1) * qGas;
  return { tis, Vc, Vss: vssModel, vssW, vssObs: Vss, vssRR: rr ? rr.vss : null, kpMeth: rr ? rr.method : null, src, Qh, co, fixed, Kmax: Math.max(1, ...tis.map(t => t.Kp)) };
}
function buildComps(reg, pt, M) {
  const comps = [];
  reg.forEach((it, di) => {
    const D = DB[it.id];
    const list = compsOf(D);
    let parent = null;
    list.forEach((x, j) => {
      const def = x.def;
      const c = { di, it, D, kind: x.kind, def, j, cref: D._cref ? D._cref[j] : 1, fuR: 1 };
      if (x.kind === 'l') { c.V = 1; c.CL0 = LN2 / def.th; c.path = { plasma: 1 }; c.ka = 0; }
      else if (x.kind === 'p') {
        // PBPK para el compuesto original
        const bc = bodyComp(pt);
        const eta = pt.eta && pt.eta[D.id] || null; c.eta = eta;   // desviación individual respecto del modelo poblacional
        const pb = pbpkOf(D, pt.w, M, pt.kpMode, bc, eta ? eta.v : null, pt.ecc && pt.ecc.ecmo);
        let clMul = 1;
        if ((D.pb || 0) >= 80 && M.alb < 3.9) {
          const fu0 = 1 - D.pb / 100; const fu = fu0 / (fu0 + (1 - fu0) * M.alb / 4); c.fuR = fu / fu0; clMul = 1 + 0.8 * (c.fuR - 1);
          pb.tis.forEach(t => (t.Kp *= 1 + 0.5 * (c.fuR - 1)));
          pb.Vc = pb.fixed; pb.tis.forEach(t => { t.fast = t.circ ? t.Q / (t.V * t.Kp) > 4 : esRapido(D, t); if (t.fast) pb.Vc += t.V * t.Kp; });
          // El Vss que se informa (tabla de distribución, t½ del modelo, «verdad» del paciente oculto del panel de TDM)
          // tiene que ser el de los Kp ya corregidos: antes quedaba el de la albúmina normal, aunque la curva sí usaba
          // los nuevos. El de referencia por peso (vssW) se escala igual, para que la alerta de composición corporal
          // siga midiendo solo la composición y no sume la hipoalbuminemia.
          const vss0 = pb.Vss; pb.Vss = pb.fixed; pb.tis.forEach(t => (pb.Vss += t.V * t.Kp)); pb.vssW *= pb.Vss / vss0;
        }
        c.pb = pb; c.bc = bc; c.V = pb.Vc;
        c.path = normPath(D.path);
        // D.cl: clearance publicado (L/h/kg) cuando existe; si no, se deriva de t½ y Vd
        // el clearance escala con la masa libre de grasa (bc.wCL = 70·FFM/FFMref; en pediatría, el peso)
        const CL0 = (D.cl ? D.cl * bc.wCL : LN2 / D.th * D.vd * bc.wCL) * clMul * (eta ? eta.cl : 1); c.CL0 = CL0; c.thModel = LN2 * pb.Vss / CL0;
        // fracción hepática → CLint (well-stirred) con flujo hepático de referencia
        const fh = Object.keys(c.path).filter(k => !NONHEP[k]).reduce((acc, k) => acc + c.path[k], 0);
        const QhRef = bc.Q.higado;
        const CLh0 = Math.min(0.95 * QhRef, CL0 * fh);
        c.fh = fh; c.CLint0 = CLh0 > 0 ? CLh0 * QhRef / (QhRef - CLh0) : 0;
        // v71. La disponibilidad hepática de referencia, con la que se reparte el F declarado de la ficha entre
        // absorción (Fa·Fg) y primer paso, se calcula SIN la corrección por fracción libre ni la desviación
        // individual: el F de la ficha se midió en voluntarios sanos y es una constante del fármaco, no del paciente.
        // Antes se derivaba del aclaramiento ya corregido, de modo que en un paciente hipoalbuminémico el Fh0 bajaba,
        // el Fa·Fg con él y el paciente absorbía menos. En la cirrosis eso es al revés de lo que ocurre: el primer
        // paso disminuye y la biodisponibilidad sube. Con la sertralina (98 % unida) el AUC total caía 2,5 veces en
        // Child C en lugar de subir. El primer paso que sí depende del paciente es el de cada paso (c._Fh), que usa
        // el aclaramiento intrínseco vivo con todos los factores del paciente, y ese no se toca.
        const CL0ref = (D.cl ? D.cl * bc.wCL : LN2 / D.th * D.vd * bc.wCL);
        const CLh0ref = Math.min(0.95 * QhRef, CL0ref * fh);
        const CLint0ref = CLh0ref > 0 ? CLh0ref * QhRef / (QhRef - CLh0ref) : 0;
        const Fh0 = CLint0ref > 0 ? QhRef / (QhRef + CLint0ref) : 1;
        const AR = rtOf(it) !== D.route && D.alt && D.alt[rtOf(it)] ? D.alt[rtOf(it)] : {}; c.AR = AR;
        const Fdecl = AR.F != null ? AR.F : D.F;
        // v67: Fa·Fg no puede pasar de 1: antes, si el F declarado superaba la fracción que escapa al hígado (Fh), se ponía en el
        // intestino más fármaco del que se tragó (paracetamol 1,12 veces la dosis). Ahora el exceso se interpreta como lo que es:
        // un primer paso hepático menor que la extracción sistémica (saturable a las concentraciones portales de la absorción),
        // y se aplica como un factor sobre el Fh del primer paso (c.fpB). La masa absorbida se conserva y el F declarado se mantiene.
        const rFh = rtOf(it) === 'oral' ? (Fdecl == null ? 1 : Fdecl) / Fh0 : 1;
        c.fafg = Math.min(1, rFh); c.fpB = 1;
        if (eta && eta.f && rtOf(it) === 'oral') c.fafg = Math.min(1, c.fafg * eta.f);
        c.fg = rtOf(it) === 'oral' ? (AR.fg != null ? AR.fg : D.fg) || null : null;   // fracción que escapa al CYP3A intestinal (Thummel 1996) // > 1: el F declarado implica menor extracción que la del CL sistémico (aproximación)
        c.ka = (AR.ka != null ? AR.ka : (def.ka || 0)) * (rtOf(it) === 'oral' ? M.ka : 1) * (eta && eta.ka ? eta.ka : 1);
        c.tlag = rtOf(it) === 'oral' ? (AR.tlag != null ? AR.tlag : D.tlag) || 0 : 0;
        // Los subpasos se dimensionan por el proceso MÁS RÁPIDO del sistema, no solo por la eliminación: en un
        // fármaco lipofílico el reparto a los tejidos bien perfundidos es mucho más veloz que su aclaramiento, y
        // dimensionar por el aclaramiento dejaba la distribución mal integrada (15 % de error tras un bolo rápido).
        let kmax = CL0 / pb.Vc;
        (pb.tis || []).forEach(tt => {
          if (tt.fast) return;
          const VK = tt.V * tt.Kp;
          if (VK > 1e-9) kmax += tt.Q * (1 / pb.Vc + 1 / VK);
        });
        // La suma, no el máximo: los tejidos intercambian con el plasma uno tras otro dentro del paso, y el error de
        // esa secuencia crece con la velocidad TOTAL de salida del plasma. Con el máximo, los fármacos lipofílicos
        // quedaban con un solo subpaso y la concentración de la primera hora salía hasta 22 % baja (amitriptilina,
        // sertralina, haloperidol) frente a la solución convergida. Número par para alternar el orden (ver el bucle).
        c.nsub = clamp(2 * Math.ceil(kmax * DT / 0.5), 2, 200);
        if (D.renalEff) c.effMul = Math.pow(clamp(M.clcr / 100, 0.1, 1), 0.6);
        parent = c;
      } else {
        c.V = def.vd * pt.w; c.CL0 = LN2 / def.th * c.V; c.path = normPath(def.path); c.ka = 0; c.parent = parent; c.gshF = M.gsh || 1;
      }
      comps.push(c);
    });
  });
  return comps;
}
// `end`: hora a la que se suspende el fármaco. Sin ella, el régimen corre hasta el final del horizonte.
// Una suspensión en el instante del inicio o antes describe un régimen que no llega a administrarse:
// se devuelve vacío. Tomarla como "sin suspensión" (lo que hacía antes) dejaba correr el fármaco
// hasta el final del horizonte mientras la pantalla seguía mostrando la hora de suspensión.
// `fin` acota la ventana de administración; sin `end` es el horizonte completo.
function finDe(it, H) { return it.end != null ? Math.min(it.end, H) : H; }
function nulo(it) { return it.end != null && it.end <= it.start; }
// intervalo no positivo (no alcanzable desde la interfaz, sí al abrir un caso editado a mano):
// una sola administración en lugar de un bucle que no termina
function tauDe(it) { return it.tau > 0 ? it.tau : 0; }
// Dosis nula o negativa (no alcanzable escribiendo en la interfaz, sí al abrir un código editado
// a mano): no se administra nada. Antes una dosis negativa daba concentraciones negativas y, con
// ellas, el efecto farmacológico invertido: el estudiante veía lo contrario de lo que el fármaco hace.
function sinDosis(it) { return !(it.dose > 0); }
function doseTimes(it, t0, H) {
  const out = []; if (nulo(it)) return out;
  const fin = finDe(it, H), tau = tauDe(it);
  if (it.mode === 'unica' || !tau) { if (it.start < fin) out.push(it.start); }
  else if (it.mode === 'repetida') { for (let t = it.start; t < fin - 1e-9; t += tau) out.push(t); }
  else if (it.mode === 'cronica') {
    for (let t = it.start; t < fin - 1e-9; t += tau) out.push(t);
    for (let t = it.start - tau; t >= t0 - 1e-9; t -= tau) out.push(t);
    out.sort((a, b) => a - b);
  }
  return out;
}
function fMult(it, reg) {
  // interacciones de absorción
  let f = 1;
  if (it.id === 'levotiroxina' && reg.some(x => x.id === 'omeprazol')) f *= 0.8;
  return f;
}
// Varias líneas del mismo fármaco en el régimen (una carga y una mantención, un bolo de rescate sobre la infusión,
// paracetamol oral y endovenoso a la vez) son UN fármaco en el cuerpo: cada línea conserva su propio depósito de
// absorción y su curva, pero todo lo que depende de la concentración (saturación, inhibición e inducción
// enzimática, ocupación de receptores, QTc, alertas de nivel) tiene que ver la suma. Calculado línea por línea,
// dos medias dosis no sumaban un efecto con pendiente de Hill > 1, un inhibidor repartido en dos líneas se
// inhibía a sí mismo y dos líneas de paracetamol dejaban fuera del daño hepático el NAPQI de la segunda.
const viasOf = def => (Array.isArray(def.via) ? def.via : [def.via]);
function groupComps(comps) {
  const g = {};
  comps.forEach((c, i) => { c.ix = i; const k = c.D.id + '|' + c.kind + '|' + c.j; (g[k] || (g[k] = [])).push(c); });
  for (const k in g) g[k].forEach((c, n) => { c.grp = g[k]; c.lead = n === 0; });
}
// concentración del fármaco (todas sus líneas) en el paso actual
const ceSum = c => c.grp && c.grp.length > 1 ? c.grp.reduce((a, m) => a + m.Ce, 0) : c.Ce;
/* ===== v59. RETROALIMENTACIÓN DINÁMICA: la hemodinamia que produce el régimen vuelve sobre su depuración =====
   En v58 la farmacocinética quedó acoplada al estado BASAL del paciente. Faltaba el otro sentido: lo que los
   propios fármacos le hacen al gasto cardíaco y a la filtración mientras actúan. Ejemplos que antes no ocurrían:
     · el propofol baja el gasto cardíaco y con él su propio aclaramiento hepático (alta extracción);
     · un aminoglucósido o la vancomicina dañan el riñón y por eso se acumulan;
     · AINE + IECA + diurético bajan la filtración y sube la metformina o la digoxina;
     · la noradrenalina, al recuperar la presión de perfusión en el shock, devuelve depuración renal.
   Método: punto fijo. Se simula, se lee del monitor la serie de gasto cardíaco y de filtración relativos al basal
   del paciente, y se vuelve a simular con esos factores variables en el tiempo:
       fq(t) = gasto(t) / gasto basal     → flujo hepático y flujo de cada tejido
       fr(t) = filtración(t) / filtración basal → vías renales (filtración y secreción por OCT2)
   Se repite hasta que los factores cambian menos de 3 % entre pasadas, con un máximo de FB_MAX pasadas en total.
   Solo se activa si en alguna muestra el gasto o la filtración se apartan más de 5 % del basal: un régimen sin
   efecto hemodinámico ni renal da exactamente el mismo resultado que antes y cuesta una sola simulación.
   Límites: el flujo hepático se supone proporcional al gasto cardíaco (sin redistribución esplácnica propia del
   fármaco); la fase previa de un tratamiento crónico usa los factores del instante cero. */
const FB_MAX = 7, FB_TOL = 0.03, FB_ON = 0.05;
function fbSeries(sim, pt, H) {
  const N = sim.comps.length ? sim.comps[0].C.length : 0; if (!N) return null;
  const v0 = baselineV(pt), co0 = Math.max(0.1, v0.co), g0 = Math.max(1, v0.gfr);
  const dt = Math.max(0.25, H / 480), n = Math.floor(H / dt) + 1;
  const q = new Float32Array(n), r = new Float32Array(n), a = new Float32Array(n); let dev = 0;
  // v61: ventilación alveolar relativa, desde la ecuación del gas alveolar (PaCO₂ ∝ VCO₂ / ventilación alveolar). Solo
  // mueve la cinética de los anestésicos inhalados, que entran y salen por el pulmón, y solo cuenta para activar el lazo
  // si hay uno en el régimen.
  const gas = sim.comps.some(c => c.kind === 'p' && c.D.kpb), va0 = (v0.metab || 100) / Math.max(10, v0.paco2 || 40);
  for (let j = 0; j < n; j++) {
    const v = pdAt(sim, Math.min(N - 1, Math.round(j * dt / DT)), true).v;
    // la pérdida de nefronas por nefrotoxicidad no entra aquí: se integra dentro del propio bucle (ver simulate1),
    // paso a paso y sin iterar, porque es un lazo que se refuerza a sí mismo y el punto fijo lo resuelve mal
    const loss = sim.og && sim.og.loss ? sim.og.loss[Math.min(N - 1, Math.round(j * dt / DT))] : 0;
    q[j] = clamp(v.co / co0, 0.2, 2.5); r[j] = clamp(v.gfr / Math.max(0.02, 1 - loss) / g0, 0.05, 2.5);
    a[j] = gas ? clamp((v.metab || 100) / Math.max(10, v.paco2 || 40) / va0, 0.05, 4) : 1;
    dev = Math.max(dev, Math.abs(q[j] - 1), Math.abs(r[j] - 1), Math.abs(a[j] - 1));
  }
  return { dt, q, r, a, dev };
}
function simulate(reg, pt, H, interact) {
  let sim = simulate1(reg, pt, H, interact, null);
  if (!interact || !reg.length || pt.noFb) return sim;
  let fb = fbSeries(sim, pt, H); if (!fb || fb.dev < FB_ON) { if (sim.og && sim.ogOn) sim.fb = { soloLesion: true }; return sim; }
  let pasadas = 1, resid = fb.dev, prev = 9; const hist = [];
  while (pasadas < (pt.fbMax || FB_MAX)) {
    sim = simulate1(reg, pt, H, interact, fb); pasadas++;
    const nx = fbSeries(sim, pt, H); resid = 0;
    for (let j = 0; j < nx.q.length; j++) resid = Math.max(resid, Math.abs(nx.q[j] - fb.q[j]), Math.abs(nx.r[j] - fb.r[j]), Math.abs(nx.a[j] - fb.a[j]));
    // amortiguación solo si el residuo dejó de bajar: un lazo fuerte puede oscilar entre dos soluciones
    if (resid > prev * 0.8) for (let j = 0; j < nx.q.length; j++) { nx.q[j] = 0.5 * (nx.q[j] + fb.q[j]); nx.r[j] = 0.5 * (nx.r[j] + fb.r[j]); nx.a[j] = 0.5 * (nx.a[j] + fb.a[j]); }
    hist.push(resid);
    prev = resid; fb = nx; if (resid < FB_TOL) break;
  }
  let qmin = 9, qmax = 0, rmin = 9, rmax = 0, amin = 9, amax = 0; for (let j = 0; j < fb.q.length; j++) { qmin = Math.min(qmin, fb.q[j]); qmax = Math.max(qmax, fb.q[j]); rmin = Math.min(rmin, fb.r[j]); rmax = Math.max(rmax, fb.r[j]); amin = Math.min(amin, fb.a[j]); amax = Math.max(amax, fb.a[j]); }
  sim.fb = { dt: fb.dt, q: fb.q, r: fb.r, a: fb.a, amin, amax, pasadas, resid, hist, qmin, qmax, rmin, rmax };
  return sim;
}
// Inducción en estado estacionario de un inductor en uso crónico. Antes el uso crónico partía de la inducción MÁXIMA
// de la ficha (ind[p]), pero el estado al que tiende la ecuación de recambio es Ess(C) = 1 + (ind − 1)·x/(1 + x), que
// depende de la concentración: con la rifampicina 600 mg/24 h queda bajo el máximo. Como la fase previa dura unas
// pocas vidas medias del FÁRMACO y la enzima tarda días, el exceso inicial se iba corrigiendo dentro de la ventana
// observada: en un régimen que debía estar en estado estacionario, el AUC diario del midazolam subía un 6 % en 10 días.
// Con el recambio lento (72 h) frente al intervalo, el estado estacionario de E es el promedio de Ess(C) sobre un
// intervalo con el inductor ya en estado estacionario. Se obtiene simulando solo las líneas crónicas del inductor,
// sin interacciones, durante el intervalo más largo de ellas. Lo que se omite es lo que otros fármacos del régimen
// le hagan a la cinética del propio inductor; eso se ajusta después dentro de la simulación, con la constante de 72 h.
function indEstable(c, pt) {
  const lines = c.grp.filter(m => m.it.mode === 'cronica').map(m => m.it);
  const tau = Math.max(...lines.map(it => tauDe(it) || 24));
  const sub = simulate1(lines, pt, tau, false, null);
  const lead = sub.comps.find(x => x.kind === 'p' && x.lead), C = lead && (lead.Ct || lead.C);
  if (!C || C.length < 2) return null;
  const K = c.D.indK != null ? c.D.indK * c.cref : c.cref, n = C.length - 1, out = {};
  for (const p in c.def.ind) {
    let s = 0; for (let k = 0; k < n; k++) { const x = Math.max(0, C[k]) / K; s += 1 + (c.def.ind[p] - 1) * x / (1 + x); }
    out[p] = clamp(s / n, 1, c.def.ind[p]);
  }
  return out;
}
// Fracción de la vía p que conserva el compartimento c tras la inhibición y la inducción de los OTROS fármacos del
// régimen en este paso (la propia inhibición o inducción de un fármaco no se aplica a sí mismo desde otra línea).
function keepDe(c, p, pInh, indNow, idOfDi) {
  let k = 1;
  if (pInh && pInh[p]) for (const dj in pInh[p]) if (idOfDi[dj] !== c.D.id) k *= 1 - pInh[p][dj];
  if (indNow) { const q = indNow[p] || (NONHEP[p] ? null : indNow.hep); if (q) for (const dj in q) if (idOfDi[dj] !== c.D.id) k *= q[dj]; }
  return k;
}
function simulate1(reg, pt, H, interact, fb) {
  const M = patientModel(pt);
  const fbRen0 = clamp(M.clcr / 100, 0.03, 2);
  const comps = buildComps(reg, pt, M);
  groupComps(comps);
  const idOfDi = reg.map(x => x.id);   // para no aplicar a un fármaco su propia inhibición o inducción desde otra línea
  let pre = 0;
  reg.forEach(it => {
    if (it.mode !== 'cronica') return;
    const D = DB[it.id]; let th = D.th;
    const e = pt.eta && pt.eta[it.id]; if (e) th *= Math.max(1, e.v / e.cl);
    if (D.km) th *= 1 + (D.ref ? D.ref[1] : 10) / D.km;   // cinética saturable: el estado estacionario tarda más cuanto más cerca de Km
    (D.met || []).forEach(m => (th = Math.max(th, m.th)));
    if (D.keo) th = Math.max(th, LN2 / D.keo[1]);
    if (D.loc) th = Math.max(th, D.loc.th);
    pre = Math.max(pre, Math.min(720, 6 * th));
  });
  const preSteps = Math.round(pre / DT), hSteps = Math.round(H / DT), total = preSteps + hSteps, N = hSteps + 1, t0 = -preSteps * DT;
  comps.forEach(c => { c.bol = []; c.rates = []; c.G = 0; c.G1 = 0; c.A = 0; c.Ce = 0; c.C = new Float32Array(N); c.CE = new Float32Array(N); c.Gr = new Float32Array(N); c.auc = 0; c.bp = 0;
    if (c.pb) { c.TC = {}; c.pb.tis.forEach(t => { t.A = 0; c.TC[t.id] = new Float32Array(N); }); } });
  const times = [];
  reg.forEach((it, di) => {
    const D = DB[it.id];
    const p = comps.find(c => c.di === di && c.kind === 'p');
    const l = comps.find(c => c.di === di && c.kind === 'l');
    const RT = rtOf(it); const ARF = RT !== D.route && D.alt && D.alt[RT] && D.alt[RT].F != null ? D.alt[RT].F : D.F; let F = ARF == null || IVR[RT] ? 1 : ARF; if (IVR[RT]) F = 1; let fx = 1; if (interact) fx *= fMult(it, reg); if (RT === 'oral') fx *= M.F;
    const amtF = D.amt || 1;
    if (RT === 'insp') {
      /* Vaporizador: lo que se fija es la FRACCIÓN INSPIRADA (% vol) y lo que el modelo sigue es la fracción
         ALVEOLAR (espirada), que es la que equilibra con la sangre y con el cerebro. La velocidad de entrada se
         escribe como fracción inspirada × clearance, de modo que en el estado estacionario la alveolar iguala a
         la inspirada (FA/FI → 1) y el camino hasta ahí lo da la cinética del propio gas: rápido en el desflurano,
         que es poco soluble, y lento en el isoflurano, que lo es más. La carga de los tejidos la pone el modelo
         de distribución de siempre, y es la que hace que el despertar se alargue cuanto más dura el caso. */
      const nada = nulo(it) || sinDosis(it);
      p.rates.push({ a: it.start, b: nulo(it) ? it.start : (it.end != null ? it.end : 1e9), r: nada ? 0 : it.dose * p.CL0, va: true });
      times.push([it.start]);
    } else if (RT === 'inf') {
      const nada = nulo(it) || sinDosis(it);
      const rate = nada ? 0 : INF[infRu(it)](it.dose, pt.w) * amtF;
      // misma regla que doseTimes: suspender antes de empezar no infunde nada
      p.rates.push({ a: it.start, b: nulo(it) ? it.start : (it.end != null ? it.end : 1e9), r: rate });
      if (D.load && it.bolus && !nada) p.bol.push({ t: it.start, amt: D.load * pt.w * amtF, gut: false });
      times.push([it.start]);
    } else {
      const tt = sinDosis(it) ? [] : doseTimes(it, t0, H);
      times.push(tt.filter(t => t >= 0));
      const amt = it.dose * amtF;
      tt.forEach(t => {
        if (RT === 'ivc' || RT === 'iv') { const du = durOf(it); p.rates.push({ a: t, b: t + du, r: amt * F * fx / du }); }
        else if (RT === 'oral') p.bol.push({ t: t + (p.tlag || 0), amt: amt * p.fafg * fx, gut: true });
        else p.bol.push({ t, amt: amt * F * fx, gut: !!ABSORB[RT] });
        if (l) l.bol.push({ t, amt: amt * l.def.fr, gut: false });
      });
    }
  });
  comps.forEach(c => { c.bol.sort((a, b) => a.t - b.t); c.rates.sort((a, b) => a.a - b.a); c.rp = 0; });
  const inhibitors = [];
  if (interact) comps.forEach((c, ci) => {
    if (!c.lead) return;   // un inhibidor por fármaco, con la concentración de todas sus líneas
    const inh = c.def.inh;
    if (inh) for (const p in inh) inhibitors.push({ ci, di: c.di, path: p, imax: inh[p][0], k: inh[p][1], rec: inh[p][2] || 0, E: 1, pool: inh[p][2] ? 0 : 1 });
    (c.def.tg || []).forEach(([T, e, k]) => { if (T === 'NET' && e < 0) inhibitors.push({ ci, di: c.di, path: 'NET', imax: -e, k }); });
  });
  const concG = i => { const g = comps[i].grp; if (g.length === 1) return conc[i]; let a = 0; for (const m of g) a += conc[m.ix]; return a; };
  const inhArr = {}, inhBy = {};
  inhibitors.forEach(x => { if (!inhArr[x.path]) { inhArr[x.path] = new Float32Array(N); inhBy[x.path] = {}; } });
  // v65. Captación hepática por OATP1B1: limita la entrada del fármaco al hepatocito, así que escala TODA su depuración hepática
  // (el metabolismo no cambia, pero hay menos fármaco que llegue a él); la depuración renal y extracorpórea no se tocan.
  const oatp = PH.OATP1B1[pt.OATP1B1 || 'NM'] != null ? PH.OATP1B1[pt.OATP1B1 || 'NM'] : 1;
  const sc = comps.map(c => { const o = {}; for (const p in c.path) { o[p] = scaleP(p, pt, M); if (c.def.oatp && !NONHEP[p]) o[p] *= oatp; } return o; });
  // inductores enzimáticos: efecto pleno en uso crónico; en inicio agudo aumenta con t½ de recambio enzimático ≈ 4 días
  // Inducción enzimática con recambio de la enzima: dE/dt = kdeg · (Ess(C) − E).
  // La inducción tarda en instalarse y en revertir lo mismo (4-5 vidas medias de la enzima, 1-2 semanas con t½ ≈ 72 h),
  // así que al suspender el inductor el efecto persiste. En uso crónico se parte del estado estacionario.
  const inducers = interact ? comps.filter(c => c.kind === 'p' && c.def.ind && c.lead) : [];
  const IND_TH = 72;   // h: recambio de la enzima (CYP3A4 hepático)
  inducers.forEach(c => { c._E = {}; const cron = c.grp.some(m => m.it.mode === 'cronica'); const ss = cron ? indEstable(c, pt) : null; c._cron = !!ss; for (const p in c.def.ind) c._E[p] = ss ? ss[p] : 1; });
  const indBy = {}; let indNow = null;
  const conc = new Float64Array(comps.length);
  const pv = comps.map(() => ({})), fp = comps.map(() => ({}));
  // daño hepático por metabolito reactivo: estado propio integrado en el mismo paso de tiempo
  const iNapqi = comps.map((c, i) => (c.kind === 'm' && c.def.tg && c.def.tg.some(t => t[0] === 'NAPQI') ? i : -1)).filter(i => i >= 0);
  const iNac = comps.map((c, i) => (c.kind === 'p' && c.D.id === 'nac' ? i : -1)).filter(i => i >= 0);
  const hx = hepToxInit(M); const hxRec = { gsh: new Float32Array(N), alt: new Float32Array(N), nec: new Float32Array(N), fx: new Float32Array(N) };
  const og = organInit(M); const ogRec = { ck: new Float32Array(N), loss: new Float32Array(N), cr: new Float32Array(N), mgb: new Float32Array(N) };
  // v64: estados que dependen del tiempo de exposición (propofol, heparina, corticoides, inhibidor de la ECA)
  const ex = expoInit(M), exFl = expoFlags(pt);
  const exRec = { pris: new Float32Array(N), hit: new Float32Array(N), hpa: new Float32Array(N), hpaDef: new Float32Array(N), bk: new Float32Array(N), mh: new Float32Array(N), ppar: new Float32Array(N), hem: new Float32Array(N) };
  const HEPF = { heparina: 1, enoxaparina: 0.3 };   // la no fraccionada da bastante más HIT que la de bajo peso molecular (Cuker 2018)
  const cProp = comps.filter(c => c.D.id === 'propofol' && c.kind === 'p');
  const cHep = comps.filter(c => HEPF[c.D.id] && c.kind === 'p');
  const hayCatec = reg.some(it => ['noradrenalina', 'adrenalina'].includes(it.id));
  // Compensación metabólica de la hipoventilación SOSTENIDA: el riñón retiene bicarbonato con una constante de
  // días, de modo que la depresión respiratoria aguda cursa con acidosis y la crónica llega compensada.
  // Se sigue un índice lento de depresión del impulso respiratorio, no el PaCO₂ (que se calcula al mostrar).
  let hco3c = M.respTonic || 0; const hcRec = new Float32Array(N);
  const ecc = pt.ecc && pt.ecc.mode && pt.ecc.mode !== 'none' ? Object.assign({}, pt.ecc, { qeff: (pt.ecc.dose || 25) * pt.w / 1000 }) : null;
  // aclaramiento extracorpóreo equivalente para moléculas pequeñas (mL/min), que la fisiología usa para urea,
  // creatinina y potasio: continuo en TRRC, promediado por el ciclo en hemodiálisis intermitente
  // ligandos de disociación lenta del receptor: un estado por fármaco y diana, integrado en el mismo paso de tiempo
  const bind = {};
  comps.forEach(c => { if (c.kind !== 'p' || !c.D.koff || !c.lead) return;
    for (const T in c.D.koff) (bind[T] || (bind[T] = [])).push({ di: c.di, koff: c.D.koff[T], f: 0, rec: new Float32Array(N) }); });
  const hasBind = Object.keys(bind).length > 0;
  // Constantes del bucle, calculadas una vez: la clave de saturación y el Km individual de cada compartimento
  // (en la fenitoína la variabilidad de Km, ≈ 50 %, supera a la de Vmax: Grasela 1983, Chan 1990) y la fracción
  // de cortocircuito portosistémico, que es del paciente y no cambia en el tiempo.
  comps.forEach(c => { if (!c.def.km) return; c._satKey = c.D.id + '|' + (c.kind === 'p' ? 'p' : c.def.n || 'm'); c._kmI = c.def.km * (c.kind === 'p' && c.eta && c.eta.km ? c.eta.km : 1); });
  const hayKm = comps.some(c => c.def.km), fShunt = clamp(M.shunt || 0, 0, 0.9);
  for (let s = 0; s <= total; s++) {
    const t = t0 + s * DT;
    // factores de retroalimentación del paso (1 si no hay): gasto cardíaco y filtración relativos al basal
    let fq = 1, frn = 1, fva = 1;
    if (fb) { const j = Math.min(fb.q.length - 1, Math.max(0, Math.floor(t / fb.dt + 1e-9))); fq = fb.q[j]; frn = clamp(M.clcr * fb.r[j] / 100, 0.03, 2) / fbRen0; fva = fb.a ? fb.a[j] : 1; }
    // lesión renal por nefrotóxicos: las nefronas perdidas dejan de depurar al propio fármaco en el mismo paso
    if (interact && og.loss > 0 && !pt.noFb) frn *= Math.max(0.02, 1 - og.loss);
    for (const c of comps) { while (c.bp < c.bol.length && c.bol[c.bp].t <= t + 1e-9) { const b = c.bol[c.bp++]; if (b.gut) { if (c.D.ntr >= 2) c.G1 += b.amt; else c.G += b.amt; } else c.A += b.amt; } }
    for (let i = 0; i < comps.length; i++) conc[i] = comps[i].A / comps[i].V;
    let pInh = null;
    if (inhibitors.length) {
      pInh = {};
      // Las especies competitivas del mismo fármaco sobre la misma enzima (el fármaco y su metabolito
      // activo) comparten el centro activo: se suman sus concentraciones normalizadas y la saturación
      // se aplica una vez, v = imax·Σx/(1+Σx). Tratarlas como inhibidores independientes sobreestimaría
      // la inhibición a dosis altas, porque dos curvas saturantes en producto se acercan a 1 más rápido
      // que una sola. Entre fármacos distintos sí se usa el producto, que es lo que hace el bucle de abajo.
      const pool = {};
      for (const x of inhibitors) {
        const c = comps[x.ci];
        // inhibidor dependiente del tiempo (inactivación enzimática): el efecto sigue a la concentración con la t½ de resíntesis de la enzima
        const xv = concG(x.ci) / (x.k * c.cref); let v = x.imax * xv / (1 + xv);
        if (x.rec) { // inactivación: dE/dt = kdeg·(1 − E) − kinact·f·E ; inhibición = imax·(1 − E)
          const f = xv / (1 + xv), kdeg = LN2 / x.rec, kin = 2;
          x.E += DT * (kdeg * (1 - x.E) - kin * f * x.E); x.E = clamp(x.E, 0, 1); v = x.imax * (1 - x.E);
        }
        if (x.pool) { const q = x.path + '|' + x.di, o = pool[q] || (pool[q] = { path: x.path, di: x.di, x: 0, imax: 0 }); o.x += xv; o.imax = Math.max(o.imax, x.imax); continue; }
        const m = pInh[x.path] || (pInh[x.path] = {});
        m[x.di] = 1 - (1 - (m[x.di] || 0)) * (1 - v);
      }
      for (const q in pool) { const o = pool[q], v = o.imax * o.x / (1 + o.x); const m = pInh[o.path] || (pInh[o.path] = {}); m[o.di] = 1 - (1 - (m[o.di] || 0)) * (1 - v); }
    }
    const rec = s >= preSteps ? s - preSteps : -1;
    if (inducers.length) {
      indNow = {};
      for (const c of inducers) {
        const x = Math.max(0, concG(c.ix)) / (c.D.indK != null ? c.D.indK * c.cref : c.cref);
        for (const p in c.def.ind) {
          const ess = 1 + (c.def.ind[p] - 1) * x / (1 + x);   // inducción máxima cuando la concentración satura la respuesta
          // En la fase previa de un inductor crónico la enzima queda fija en su estado estacionario (indEstable): esa
          // fase arranca con el cuerpo vacío y solo sirve para llevar la farmacocinética al estado estacionario, de
          // modo que dejar que la enzima siguiera a esas concentraciones bajas la hacía caer antes de la hora 0.
          if (!(c._cron && rec < 0)) c._E[p] += DT * (LN2 / IND_TH) * (ess - c._E[p]);
          const f = clamp(c._E[p], 1, c.def.ind[p]);
          (indNow[p] || (indNow[p] = {}))[c.di] = f;
          if (rec >= 0) { const o = indBy[p] || (indBy[p] = {}); o[c.di] = Math.max(o[c.di] || 1, f); }
        }
      }
    }
    // La saturación de Michaelis–Menten es del fármaco, no de cada línea del régimen: dos entradas del mismo fármaco
    // (subir la dosis desde cierta hora, o sumar una infusión a los bolos) compiten por la misma enzima y tienen que
    // saturarla juntas. Calculándola por separado, la fenitoína repartida en dos líneas parecía lineal.
    // (La clave de cada compartimento y su Km se calculan una vez, antes del bucle: satKey y kmOf.)
    let satC = null;
    if (hayKm) { satC = {}; for (let i = 0; i < comps.length; i++) { const c = comps[i]; if (!c.def.km) continue; const k = c._satKey; satC[k] = (satC[k] || 0) + conc[i]; } }
    // aclaramiento por vía (L/h) en este paso
    for (let i = 0; i < comps.length; i++) {
      const c = comps[i]; const o = pv[i]; let tot = 0;
      const sat = c.def.km ? 1 / (1 + (satC[c._satKey] != null ? satC[c._satKey] : conc[i]) / c._kmI) : 1;
      if (c.fg) c._k3a = keepDe(c, 'CYP3A4', pInh, indNow, idOfDi);
      if (c.pb) {
        let cint = 0; const ci = c._ciObj || (c._ciObj = {});   // mismo objeto en cada paso: las claves no cambian
        for (const p in c.path) { if (NONHEP[p]) continue; ci[p] = c.CLint0 * (c.path[p] / c.fh) * sc[i][p] * keepDe(c, p, pInh, indNow, idOfDi) * sat; cint += ci[p]; }
        // v71. Cortocircuito portosistémico. En la cirrosis la hipertensión portal abre colaterales y parte de la
        // sangre mesentérica deja de pasar por hepatocitos funcionantes: el flujo hepático total Q es la suma del
        // flujo que perfunde (Qp) y el que se cortocircuita (Qs). Eso baja la razón de extracción y, sobre todo,
        // sube muchísimo la biodisponibilidad oral de los fármacos de extracción alta. La ecuación es la estándar:
        // F = 1 − E·(Qp/Q), con E = fu·CLint/(Q + fu·CLint) (Verbeeck, Eur J Clin Pharmacol 2008;64:1147;
        // Pharmacokinetics of drugs in liver disease, ecuación 7.15). El aclaramiento hepático pasa a ser Qp·E, o
        // sea el de siempre multiplicado por (1 − fs).
        // Sin esto el modelo hacía lo contrario de lo observado: la cirrosis bajaba el flujo hepático, la extracción
        // de primer paso subía y la biodisponibilidad caía. Con la sertralina el AUC total bajaba 2,5 veces en
        // Child C cuando lo publicado es que sube.
        const Qh = c.pb.Qh * fq, fs = fShunt;
        const E = cint > 0 ? cint / (Qh + cint) : 0;
        const CLh = Qh * E * (1 - fs);
        c._Fh = 1 - E * (1 - fs); c._ci = ci; c._cint = cint;
        for (const p in c.path) { const v = NONHEP[p] ? c.CL0 * c.path[p] * sc[i][p] * keepDe(c, p, pInh, indNow, idOfDi) * (p === 'renal' || p === 'OCT2' ? frn : p === 'pulmon' ? fva : 1) : (cint > 0 ? CLh * ci[p] / cint : 0); o[p] = v; tot += v; }
      } else for (const p in c.path) { const v = c.CL0 * c.path[p] * sc[i][p] * keepDe(c, p, pInh, indNow, idOfDi) * (p === 'renal' || p === 'OCT2' ? frn : p === 'pulmon' ? fva : 1); o[p] = v; tot += v; }
      // depuración extracorpórea: se suma al aclaramiento total del paso (en hemodiálisis, solo durante la sesión)
      c._CLnoEcc = tot;
      if (ecc) { const ce = eccCL(c, ecc, t); if (ce > 0) { o.ecc = ce; tot += ce; } else o.ecc = 0; }
      c._CL = tot;
      // Fármaco saturable: Vmax (mg/h) = clearance no saturado × Km, y Km individual del paciente.
      // Son los dos parámetros que el panel de TDM estima en la fenitoína, en vez de clearance y volumen.
      if (c.def.km) { c._KM = c._kmI; c._VMAX = c.CL0 * c._KM; } else { c._KM = null; c._VMAX = null; }
      if (!c.def.keo) c.Ce = conc[i];
      if (rec >= 0) { c.C[rec] = conc[i]; c.CE[rec] = c.Ce; c.Gr[rec] = c.G; c.auc += conc[i] * DT;
        if (c.pb) c.pb.tis.forEach(tt => { c.TC[tt.id][rec] = tt.fast ? tt.Kp * conc[i] : tt.A / tt.V; }); }
    }
    if (rec >= 0) { hxRec.gsh[rec] = hx.gsh; hxRec.alt[rec] = hx.alt; hxRec.nec[rec] = hx.nec; hxRec.fx[rec] = hx.fx; }
    if (rec >= 0) { ogRec.ck[rec] = og.ck; ogRec.loss[rec] = og.loss; ogRec.cr[rec] = og.cr; ogRec.mgb[rec] = og.mgb; hcRec[rec] = hco3c; }
    if (rec >= 0) { exRec.pris[rec] = ex.pris; exRec.hit[rec] = ex.hit; exRec.hpa[rec] = ex.hpa; exRec.hpaDef[rec] = ex.hpaDef; exRec.bk[rec] = ex.bk; exRec.mh[rec] = ex.mh; exRec.ppar[rec] = ex.ppar; exRec.hem[rec] = ex.hem; }
    if (hasBind) { if (rec >= 0) for (const T in bind) bind[T].forEach(sl => (sl.rec[rec] = sl.f)); bindStep(bind, comps, M, DT); }
    if (rec >= 0 && pInh) for (const p in pInh) { let tot = 1; for (const dj in pInh[p]) { tot *= 1 - pInh[p][dj]; inhBy[p][dj] = (inhBy[p][dj] || 0) + pInh[p][dj] / N; } inhArr[p][rec] = 1 - tot; }
    if (s === total) break;
    {   // un paso del modelo de daño hepático (antes de avanzar los compartimentos)
      let cN = 0; for (const i of iNapqi) cN += Math.max(0, conc[i]);   // NAPQI de todas las líneas de paracetamol
      let cNac = 0; for (const i of iNac) cNac += Math.max(0, conc[i]);
      hepToxStep(hx, cN, cNac / (HEPK.nacKm + cNac), DT);
      /* v64. Un paso de los estados que dependen del tiempo de exposición. La velocidad de propofol se toma de la
         administración real del paso (mg/h de la ficha llevados a mg/kg/h), no de la concentración, porque el
         síndrome se define por la velocidad de infusión mantenida. */
      {
        let mgh = 0;
        for (const c of cProp) for (const r of c.rates) { const lo = Math.max(t, r.a), hi = Math.min(t + DT, r.b); if (hi > lo) mgh += r.r * (hi - lo) / DT; }
        let hep = 0;
        for (const c of cHep) if ((c.Ct || c.C)[Math.max(0, rec)] > 1e-9 || c.A > 1e-9) hep = Math.max(hep, HEPF[c.D.id]);
        const gr = pos(instAct(comps, 'GR'));
        const ry = instActSplit(comps, 'RYR');
        expoStep(ex, { prop: mgh / Math.max(1, pt.w || 70), hep, gr, ace: pos(-instAct(comps, 'ACE')), catec: hayCatec, ster: gr > 0.2,
          ryrUp: ry.up, ryrDn: ry.dn, ppar: pos(instAct(comps, 'PPARG')), oxi: pos(instAct(comps, 'OXHEM')), t }, exFl, DT);
      }
      // músculo y riñón: la agresión del toxidrome simpaticomimético se suma a la miotoxicidad farmacológica.
      // La falla mitocondrial del propofol agrede el músculo por la misma vía, así que entra como miotoxicidad.
      organStep(og, instAct(comps, 'MYOTOX') + 0.2 * ex.pris + 0.45 * ex.mh, instAct(comps, 'NEPHTOX'), DT);
      const rdep = clamp(pos(instAct(comps, 'MOR')) * 0.5 + pos(instAct(comps, 'GABAA')) * 0.35 + (M.respTonic || 0), 0, 1);
      hco3c += DT * (LN2 / 48) * (rdep - hco3c);
      // la depuración extracorpórea también aclara creatinina (molécula pequeña y libre): el paciente en TRRC
      // o en hemodiálisis no alcanza las cifras de la anuria sin tratar
      let fEcc = 0;
      if (ecc) { const cl = ecc.mode === 'crrt' ? ecc.qeff : (eccOn(ecc, t) ? ECCK.hdCL : 0); fEcc = cl / 6; }
      creatStep(og, clamp((1 - og.loss) * clamp(M.clcr / 100, 0.05, 2) + fEcc, 0.03, 3), DT);
    }
    for (let i = 0; i < comps.length; i++) {
      const c = comps[i]; let Rin = 0; const f = fp[i]; for (const k in f) f[k] = 0;
      // La velocidad se pondera por el SOLAPE real entre el paso y la ventana de administración. Aplicarla al paso
      // completo por el hecho de que el paso empiece dentro entregaba de más cuando la administración duraba menos
      // que un paso (un bolo rápido entregaba hasta un 50 % extra) y alteraba la dosis total siempre que la duración
      // no fuera múltiplo del paso. Así la masa administrada es exacta para cualquier duración y alineación.
      // Las ventanas ya terminadas no vuelven a aportar (el tiempo solo avanza): se saltan con un índice de inicio, y
      // como están ordenadas por inicio, el recorrido se corta en la primera que todavía no empieza. En un régimen
      // crónico con la fase previa larga eran cientos de ventanas revisadas en cada paso.
      const rs = c.rates; while (c.rp < rs.length && rs[c.rp].b <= t) c.rp++;
      for (let ri = c.rp; ri < rs.length; ri++) {
        const r = rs[ri]; if (r.a >= t + DT) break;
        const lo = Math.max(t, r.a), hi = Math.min(t + DT, r.b);
        if (hi > lo) Rin += r.r * (hi - lo) / DT * (r.va ? fva : 1);   // el gas inspirado entra con la ventilación alveolar
      }
      // v1.0.0-rc.1: absorción distribuida para la vía subcutánea. Con un solo compartimento de primer orden, un
      // fármaco cuya eliminación plasmática es mucho más rápida que su absorción (insulina: t½ de minutos frente a
      // horas de absorción) llega al peak demasiado pronto: el modelo daba 0,43 h y la ficha técnica describe 1,5–2,5 h.
      // Con una cadena de tránsito de n pasos a la misma velocidad, la entrada deja de ser exponencial decreciente y pasa
      // a tener forma de campana, que es lo que mide el depósito subcutáneo: el peak se corre a (n−1)/ktr y la caída
      // aparente la gobierna ktr. La ficha declara ntr (número de pasos); sin ntr nada cambia.
      if (c.G1 > 0) { const g = c.G1 * Math.exp(-c.ka * DT); c.G += c.G1 - g; c.G1 = g; }
      if (c.G > 0) {
        const G2 = c.G * Math.exp(-c.ka * DT); let ab = (c.G - G2) / DT; c.G = G2;
        if (c.fg) { const I = c._k3a || 1; ab *= (1 / (1 + I * (1 / c.fg - 1))) / c.fg; }   // Fg' = 1/(1 + I·(1/Fg − 1))
        if (c.pb && rtOf(c.it) === 'oral' && c._cint > 0) { const fe = Math.min(1, c._Fh * (c.fpB || 1)); Rin += ab * fe; const ex = ab * (1 - fe); for (const p in c._ci) f[p] = ex * c._ci[p] / c._cint; }
        else Rin += ab;
      }
      if (c.kind === 'm') {
        const pi = c.parent.ix;   // índice del original (groupComps lo fija)
        // la vía de formación puede ser una o varias (la nortriptilina se forma por CYP2C19 y CYP3A4)
        // Formación = lo que el original eliminó DE VERDAD en este paso por esas vías. El original ya avanzó (va antes
        // en la lista), así que su masa eliminada en el paso (P._el) es exacta para el esquema del motor, y se reparte
        // por la fracción del aclaramiento total que corresponde a cada vía. Antes se usaba CL·C al inicio del paso,
        // una regla explícita que no conserva la masa entre el original y el metabolito y deja un error que depende
        // del paso: con el paso /4 la Cmax de la M6G cambiaba 0,66 %, y ahora 0,001 % (batería 31).
        const P = comps[pi], elR = P._CL > 0 ? P._el / DT / P._CL : 0;
        let form = 0; for (const vv of viasOf(c.def)) form += (pv[pi][vv] || 0) * elR + (fp[pi][vv] || 0);
        form *= c.def.y;
        // umbral de saturación proporcional a la reserva de glutatión; lo satura el fármaco entero (todas sus líneas)
        if (c.def.nl) form *= Math.pow(concG(pi) / (c.def.nl * (c.gshF || 1)), 2);
        // v70. Competencia explícita entre las vías de conjugación, para el metabolito reactivo del paracetamol.
        // El término anterior hacía crecer la formación con el cuadrado de la concentración, de modo que entre una
        // dosis terapéutica y una sobredosis masiva el NAPQI se multiplicaba por 484. Lo publicado es que la
        // fracción oxidativa sube bastante menos: 5-10 % con dosis terapéutica y alrededor del 10-15 % en
        // sobredosis, porque lo que cambia es el reparto entre vías. La sulfatación se satura primero (su Km es
        // bajo) y la glucuronidación toma el relevo: el sulfato cae del 32 % al 9-10 % y el glucurónido sube del
        // 55 % al 65 %, y solo por eso crece la fracción que va al citocromo.
        if (c.def.conj) {
          const C = concG(pi), K = c.def.conj;
          const fox = x => K.Ac / (K.As * K.Kms / (K.Kms + x) + K.Ag * K.Kmg / (K.Kmg + x) + K.Ac + K.Ar);
          form *= fox(C) / fox(K.C0);
        }
        Rin += form;
      }
      const k = c._CL / c.V;
      if (c.pb) {
        const n = c.nsub, h = DT / n, e = Math.exp(-k * h);
        // El factor de relajación de cada tejido depende del flujo del paso (fq) y no del subpaso: se calcula una vez
        // por paso en lugar de una vez por subpaso, con la misma expresión, así que el resultado no cambia.
        const ts = c.pb.tis, nt = ts.length;
        for (let u = 0; u < nt; u++) {
          const tt = ts[u]; if (tt.fast) continue;
          const VK = tt.V * tt.Kp, lam = tt.Q * fq * (1 / c.V + 1 / VK);
          tt._VK = VK; tt._den = c.V + VK; tt._rel = Math.exp(-lam * h);
        }
        let el = 0;
        for (let q = 0; q < n; q++) {
          const A0 = c.A;
          c.A = k > 1e-9 ? c.A * e + Rin * (1 - e) / k : c.A + Rin * h;
          el += A0 + Rin * h - c.A;   // masa eliminada en el subpaso (el intercambio con los tejidos la conserva)
          // orden de los tejidos alternado en cada subpaso (ida y vuelta): cancela el error de primer orden de
          // resolverlos en secuencia
          for (let u = 0; u < nt; u++) {
            const tt = ts[q & 1 ? nt - 1 - u : u];
            if (tt.fast) continue;
            const T = c.A + tt.A, eq = T * tt._VK / tt._den;
            tt.A = eq + (tt.A - eq) * tt._rel; c.A = T - tt.A;
          }
        }
        c._el = el;
      } else if (k > 1e-9) { const e = Math.exp(-k * DT), A0 = c.A; c.A = c.A * e + Rin * (1 - e) / k; c._el = A0 + Rin * DT - c.A; } else { c.A += Rin * DT; c._el = 0; }
      const Cn = c.A / c.V;
      if (c.def.keo) { const kk = conc[i] > c.Ce ? c.def.keo[0] : c.def.keo[1]; c.Ce += (conc[i] - c.Ce) * (1 - Math.exp(-kk * DT)); }
    }
  }
  // Curva total del fármaco (suma de sus líneas) en la línea líder; en las demás, la propia. Ct/CEt/TCt/auct son lo
  // que miran el efecto, las alertas y el gráfico; C/CE/TC siguen siendo el aporte de cada línea.
  comps.forEach(c => {
    if (!c.lead) return;
    if (c.grp.length === 1) { c.Ct = c.C; c.CEt = c.CE; c.TCt = c.TC; c.auct = c.auc; return; }
    const add = key => { const o = new Float32Array(N); for (const m of c.grp) { const a = m[key]; for (let k = 0; k < N; k++) o[k] += a[k]; } return o; };
    c.Ct = add('C'); c.CEt = add('CE'); c.auct = c.grp.reduce((a, m) => a + m.auc, 0);
    if (c.TC) { c.TCt = {}; for (const id in c.TC) { const o = new Float32Array(N); for (const m of c.grp) if (m.TC) { const a = m.TC[id]; for (let k = 0; k < N; k++) o[k] += a[k]; } c.TCt[id] = o; } }
  });
  comps.forEach(c => { if (!c.lead) { c.Ct = c.grp[0].Ct; c.CEt = c.grp[0].CEt; c.TCt = c.grp[0].TCt; c.auct = c.grp[0].auct; } });
  /* Memoria de la disociación, para los fenómenos de emergencia de la ketamina. Son fenómenos de la BAJADA:
     no dependen de cuánta ketamina hay ahora, sino de cuánta HUBO y de cuánto ha caído desde entonces. Por eso
     hace falta un estado y no basta la concentración del instante. Se calcula aquí, en una pasada posterior
     sobre las curvas ya registradas, en vez de dentro del bucle: no depende de nada que el bucle decida y así
     no se paga en cada paso de integración ni hay que cuidar el orden en que se actualiza la biofase.
     El pico decae con t½ 1,5 h, que es lo que tardan en apagarse estos fenómenos una vez pasado el despertar. */
  let emgRec = null;
  {
    const nmd = comps.filter(c => c.lead !== false && (c.def.tg || []).some(t => t[0] === 'NMDAD'));
    if (nmd.length) {
      emgRec = new Float32Array(N); const dec = Math.pow(0.5, DT / 1.5); let pk = 0;
      for (let i = 0; i < N; i++) {
        let dis = 0;
        for (const c of nmd) {
          const tg = c.def.tg.find(t => t[0] === 'NMDAD'); let ce = 0;
          for (const m of c.grp) ce += m.CE[i];
          const x = Math.pow(Math.max(0, ce) * (c.fuR || 1) / (tg[2] * c.cref), tg[3] || 1);
          dis = Math.max(dis, x / (1 + x));
        }
        pk = Math.max(dis, pk * dec); emgRec[i] = pk;
      }
    }
  }
  return { comps, N, H, inhArr, inhBy, indBy, times, pt, reg, M, hx: hxRec, hxOn: hx.on, og: ogRec, ogOn: og.on, ex: exRec, exOn: ex.on, hco3c: hcRec, ecc, ecmo: !!(pt.ecc && pt.ecc.ecmo), bindRec: hasBind ? bind : null, emg: emgRec };
}
/* ===== Variabilidad interindividual y panel de monitorización =====
   La variabilidad poblacional por fármaco y el ajuste bayesiano (máximo a posteriori) que individualiza
   dos parámetros a partir de los niveles medidos, con sus pacientes ocultos de prueba. */
/* ===================== VARIABILIDAD INTERINDIVIDUAL (IIV) ===================== */
// El modelo ya explica parte de la variabilidad con covariables (peso, composición corporal, ClCr, genotipo, enfermedad).
// Lo que queda es variabilidad aleatoria log-normal: P_i = P_pop · exp(η_i), η ~ N(0, ω²), ω² = ln(1 + CV²).
// CV del clearance por vía principal cuando el fármaco no tiene un modelo poblacional propio (D.iiv): orden de magnitud
// habitual en modelos publicados, residual a las covariables del simulador (aproximación docente).
const IIV_PATH = { renal: 0.27, OCT2: 0.3, CYP3A4: 0.4, CYP2D6: 0.35, CYP2C9: 0.3, CYP2C19: 0.35, CYP2E1: 0.3, CYP2B6: 0.45, hep: 0.3, UGT1A1: 0.3, UGT2B7: 0.3, UGT1A9: 0.3, SULT1A1: 0.3, NAT2: 0.25, plasma: 0.25, NET: 0.25 };
const omegaOf = cv => Math.sqrt(Math.log(1 + cv * cv));
const cvOf = om => Math.sqrt(Math.exp(om * om) - 1);
function iivOf(D) {
  const oral = D.route === 'oral' || (D.route !== 'iv' && D.route !== 'ivc' && D.route !== 'inf' && D.route !== 'insp');
  const base = { cl: 0.3, v: 0.25, ka: oral ? 0.5 : 0, f: D.route === 'oral' && (D.F == null || D.F < 0.9) ? 0.2 : 0, src: 'aproximación por vía de eliminación' };
  if (D.iiv) return Object.assign(base, D.iiv);
  const p = normPath(D.path); let s2 = 0; for (const k in p) { const cv = IIV_PATH[k] != null ? IIV_PATH[k] : 0.3; s2 += p[k] * cv * cv; }
  base.cl = Math.sqrt(s2);
  return base;
}
// generador reproducible (mulberry32) y normal estándar (Box–Muller)
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function randn(r) { let u = 0; while (u < 1e-12) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
// un paciente virtual: η por fármaco; si hay una estimación bayesiana (pt.etaPost), CL y V salen de la posterior
function sampleEta(reg, pt, r) {
  const eta = {};
  uniq(reg.map(x => x.id)).forEach(id => {
    const D = DB[id], iv = iivOf(D), post = pt.etaPost && pt.etaPost[id];
    let ecl, ev;
    const pp = tdmPar(D);
    if (post) { const z1 = randn(r), z2 = randn(r), L = post.L; ecl = post.m[0] + L[0] * z1; ev = post.m[1] + L[1] * z1 + L[2] * z2; }
    else { ecl = omegaOf(iv.cl) * randn(r); ev = omegaOf(iv[pp.p2] != null ? iv[pp.p2] : iv.v) * randn(r); }
    eta[id] = Object.assign(etaFromEta(D, [ecl, ev]), { ka: iv.ka ? Math.exp(omegaOf(iv.ka) * randn(r)) : 1, f: iv.f ? Math.exp(omegaOf(iv.f) * randn(r)) : 1 });
    // el parámetro que el ajuste NO estima sigue variando según la población (si hay posterior, no la contradice);
    // sin TDM, el Km individual se sortea igual que el resto
    if (iv[pp.otro] != null) eta[id][pp.otro] = Math.exp(omegaOf(iv[pp.otro]) * randn(r));
  });
  return eta;
}
// métrica de exposición en un intervalo de dosis que empieza en tl (h): AUC24, valle, pico o promedio (unidades de visualización)
function intervalMetric(c, tl, tau, m, it) {
  // el nivel que se mide es el del fármaco, con todas sus líneas (carga + mantención)
  const C = c.Ct || c.C, cf = c.D.cf, i0 = Math.round(tl / DT), n = Math.round(tau / DT), last = C.length - 1;
  if (i0 + n - 1 > last) return null;
  if (m === 'trough') return C[i0 + n - 1] * cf;
  if (m === 'peak') {
    const rt = rtOf(it);
    if (IVR[rt]) return C[Math.min(last, i0 + Math.round((durOf(it) + 0.5) / DT))] * cf;
    let mx = 0; for (let k = i0; k < i0 + n; k++) mx = Math.max(mx, C[k]); return mx * cf;
  }
  let a = 0; for (let k = i0; k < i0 + n; k++) a += C[k] * DT;
  return m === 'auc24' ? a * cf * 24 / tau : a * cf / tau;
}
const METN = { auc24: 'AUC24', trough: 'valle', peak: 'pico', cavg: 'C promedio' };
// intervalos de dosis completos dentro del horizonte
function allIntervals(sim, di) {
  const it = sim.reg[di];
  if (it.mode === 'continua' || rtOf(it) === 'inf') return [];
  const tau = it.mode === 'unica' ? Math.min(it.tau || 24, sim.H) : it.tau;
  const tt = (sim.times[di] || []).filter(t => t + tau <= sim.H + 1e-9);
  // dosis única: si no cabe un intervalo entero, se evalúa la ventana que termina en el horizonte
  if (!tt.length && it.mode === 'unica' && sim.H > tau) return [{ tl: sim.H - tau, tau }];
  return tt.map(t => ({ tl: t, tau }));
}
// último intervalo completo de dosis dentro del horizonte (para resumir la exposición de cada paciente virtual)
function lastInterval(sim, di) {
  const iv = allIntervals(sim, di); return iv.length ? iv[iv.length - 1] : null;
}
// resumen de un paciente virtual: perfil reducido (cada `step` pasos) y métricas por compartimento
function popOne(reg, pt, H, eta, step, micBy) {
  const sim = simulate(reg, Object.assign({}, pt, { eta }), H, true);
  return sim.comps.map(c => {
    if (c.kind === 'l') return null;
    const CC = c.lead && c.Ct ? c.Ct : c.C;   // la banda de variabilidad del fármaco es la de su curva total
    const n = Math.floor((CC.length - 1) / step) + 1, y = new Float32Array(n);
    let mx = 0; for (let k = 0; k < CC.length; k++) mx = Math.max(mx, CC[k]);
    for (let k = 0; k < n; k++) y[k] = CC[k * step];
    const o = { y, cmax: mx * (c.def.cf != null ? c.def.cf : c.D.cf) };
    if (c.kind === 'p' && c.D.tdm) {
      // varias líneas: el intervalo es el de la mantención (la que define el estado estacionario), el nivel es el total
      const cm = c.grp && c.grp.length > 1 ? (c.grp.find(m => m.it.mode !== 'unica') || c) : c;
      const li = lastInterval(sim, cm.di);
      if (li) { o.m = intervalMetric(c, li.tl, li.tau, c.D.tdm.m, cm.it); if (c.D.tdm.sec) o.s = intervalMetric(c, li.tl, li.tau, c.D.tdm.sec.m, cm.it); }
    }
    if (c.kind === 'p' && c.lead !== false && goalSpec(c.D)) {
      // la misma ventana que la tira de metas: la última completa del horizonte
      const g = goalWindows(sim, c.di, micBy ? micBy[c.D.id] : null);
      const w = g && g.wins.filter(x => x.full).pop(); if (w) o.g = { v: w.v, est: w.est };
    }
    if (c.kind === 'p' && c.D.ref) { let inr = 0, tot = 0; const cf = c.D.cf, t0 = Math.round(((sim.times[c.di] || [0])[0] || 0) / DT); for (let k = t0; k < CC.length; k++) { tot++; const v = CC[k] * cf; if (v >= c.D.ref[0] && v <= c.D.ref[1]) inr++; } o.tir = tot ? inr / tot : 0; }
    return o;
  });
}
function quantile(sorted, q) { const p = (sorted.length - 1) * q, i = Math.floor(p), f = p - i; return sorted[i] + (sorted[Math.min(sorted.length - 1, i + 1)] - sorted[i]) * f; }
// percentiles 5–50–95 por punto de tiempo y estadísticas de logro de metas a partir de los pacientes virtuales
function popSummarize(runs, reg, step) {
  const nc = runs[0].length, out = [];
  for (let ci = 0; ci < nc; ci++) {
    if (!runs[0][ci]) { out.push(null); continue; }
    const n = runs[0][ci].y.length, lo = new Float32Array(n), md = new Float32Array(n), hi = new Float32Array(n), col = new Float64Array(runs.length);
    for (let k = 0; k < n; k++) { for (let r = 0; r < runs.length; r++) col[r] = runs[r][ci].y[k]; col.sort(); lo[k] = quantile(col, 0.05); md[k] = quantile(col, 0.5); hi[k] = quantile(col, 0.95); }
    const o = { lo, md, hi, step, n: runs.length };
    const ms = runs.map(r => r[ci].m).filter(x => x != null);
    if (ms.length) { o.metric = ms; o.sec = runs.map(r => r[ci].s).filter(x => x != null); }
    const cm = runs.map(r => r[ci].cmax); o.cmax = cm;
    const tr = runs.map(r => r[ci].tir).filter(x => x != null); if (tr.length) o.tir = tr.slice().sort((a, b) => a - b);
    const gg = runs.map(r => r[ci].g).filter(Boolean); if (gg.length) o.goal = gg;
    out.push(o);
  }
  return out;
}
// versión síncrona (pruebas y Node); la interfaz la ejecuta por lotes para no bloquear
function popSim(reg, pt, H, n, seed, micBy) {
  const r = rng(seed || 1), step = Math.max(1, Math.ceil((Math.round(H / DT) + 1) / 400)), runs = [];
  for (let i = 0; i < n; i++) runs.push(popOne(reg, pt, H, sampleEta(reg, pt, r), step, micBy));
  return popSummarize(runs, reg, step);
}

/* ===================== MONITORIZACIÓN DE NIVELES: ESTIMACIÓN BAYESIANA (MAP) ===================== */
// Se estiman η_CL y η_V del fármaco minimizando la función objetivo bayesiana (Sheiner y Beal):
//   OFV = Σ [ (Cobs − Cpred)² / σ² + ln σ² ] + η_CL²/ω_CL² + η_V²/ω_V²,  σ = √(add² + (prop·Cpred)²)
// La incertidumbre a posteriori se aproxima por Laplace (inversa del hessiano de OFV/2 en el MAP).
/* Qué dos parámetros estima el ajuste bayesiano. Por defecto clearance y volumen. En un fármaco saturable el
   volumen casi no mueve la predicción del valle y varía poco (fenitoína: ω V 0,24), mientras que Km varía ≈ 50 %
   y es lo que decide la curvatura de la relación dosis–concentración: con dos niveles lo informativo es estimar
   Vmax y Km, que es lo que hacen los métodos clásicos de la fenitoína (Ludden 1977; Vozeh y Sheiner 1981). */
function tdmPar(D) { const p = (D.tdm && D.tdm.p2) || 'v'; return { p2: p, otro: p === 'v' ? 'km' : 'v' }; }
// etiqueta, unidad y nombre en minúscula de cada parámetro; en un saturable el primer eje es el Vmax
const TDMNOM = { cl: ['Clearance', 'L/h', 'clearance'], clSat: ['Vmax', 'mg/h', 'Vmax'], v: ['Volumen (Vss)', 'L', 'volumen'], km: ['Km', 'mg/L', 'Km'] };
function tdmNom(D, k) { return TDMNOM[k === 'cl' && D.km && tdmPar(D).p2 === 'km' ? 'clSat' : k]; }
/* Traduce el vector η del ajuste al objeto eta del motor, poniendo cada componente en el parámetro que le
   corresponde según tdmPar: [0] siempre escala el clearance (el Vmax en un saturable), [1] el segundo
   parámetro estimado (volumen, o Km) y [2], si viene, el que el ajuste NO estima (el paciente oculto de las
   pruebas sí difiere en él). Lo usan el panel, la interfaz y las pruebas: así nadie vuelve a suponer que el
   segundo η es un volumen. */
function etaFromEta(D, e) {
  const pp = tdmPar(D), o = { cl: Math.exp(e[0]), v: 1, ka: 1, f: 1 };
  o[pp.p2] = Math.exp(e[1]);
  if (e[2] != null) o[pp.otro] = Math.exp(e[2]);
  return o;
}
function tdmPredict(reg, pt, di, e, obs, H) {
  const id = reg[di].id, iv = iivOf(DB[id]);
  const eta = Object.assign({}, pt.eta || {}); eta[id] = etaFromEta(DB[id], e);
  const sim = simulate(reg, Object.assign({}, pt, { eta, etaPost: null }), H, true);
  const c = sim.comps.find(x => x.di === di && x.kind === 'p'); const cf = c.D.cf;
  // si el mismo fármaco está dos veces en el régimen (carga + mantención), el nivel medido es la suma
  const C = c.Ct || c.C;   // si el mismo fármaco está dos veces en el régimen (carga + mantención), el nivel medido es la suma
  return { pred: obs.map(o => { const p = o.t / DT, i = Math.floor(p), f = p - i; const a = C[Math.min(i, C.length - 1)], b = C[Math.min(i + 1, C.length - 1)]; return (a + (b - a) * f) * cf; }), c, sim };
}
function tdmOFV(reg, pt, di, e, obs, H, pr, err) {
  const { pred } = tdmPredict(reg, pt, di, e, obs, H); let ofv = 0;
  obs.forEach((o, k) => { const sd2 = err[0] * err[0] + Math.pow(err[1] * pred[k], 2); ofv += Math.pow(o.c - pred[k], 2) / sd2 + Math.log(sd2); });
  // prior: (η − m)ᵀ Σ⁻¹ (η − m); Σ = [a b; b c]
  const d0 = e[0] - pr.m[0], d1 = e[1] - pr.m[1], [a, b, c] = pr.S, det = a * c - b * b;
  return ofv + (c * d0 * d0 - 2 * b * d0 * d1 + a * d1 * d1) / det;
}
function nelderMead(f, x0, step, iters) {
  let P = [x0, [x0[0] + step, x0[1]], [x0[0], x0[1] + step]].map(x => ({ x, v: f(x) }));
  for (let it = 0; it < iters; it++) {
    P.sort((a, b) => a.v - b.v);
    if (Math.abs(P[2].v - P[0].v) < 1e-5 && Math.hypot(P[2].x[0] - P[0].x[0], P[2].x[1] - P[0].x[1]) < 1e-4) break;
    const c = [(P[0].x[0] + P[1].x[0]) / 2, (P[0].x[1] + P[1].x[1]) / 2];
    const pt = (t) => [c[0] + t * (P[2].x[0] - c[0]), c[1] + t * (P[2].x[1] - c[1])];
    const r = { x: pt(-1) }; r.v = f(r.x);
    if (r.v < P[0].v) { const e = { x: pt(-2) }; e.v = f(e.x); P[2] = e.v < r.v ? e : r; }
    else if (r.v < P[1].v) P[2] = r;
    else { const k = { x: pt(r.v < P[2].v ? -0.5 : 0.5) }; k.v = f(k.x); if (k.v < Math.min(P[2].v, r.v)) P[2] = k; else { P[1] = { x: [(P[0].x[0] + P[1].x[0]) / 2, (P[0].x[1] + P[1].x[1]) / 2] }; P[1].v = f(P[1].x); P[2] = { x: [(P[0].x[0] + P[2].x[0]) / 2, (P[0].x[1] + P[2].x[1]) / 2] }; P[2].v = f(P[2].x); } }
  }
  P.sort((a, b) => a.v - b.v); return P[0];
}
// Prior del ajuste. En los fármacos saturables el panel estima Vmax con Km poblacional (dos niveles no bastan
// para Vmax, Km y V a la vez), de modo que lo que estima es un Vmax APARENTE: su variabilidad suma la de Vmax y
// la parte de la de Km que pesa a la concentración meta, Km/(Km + C). Con la fenitoína (ω Km 0,5, Km 4, meta 15)
// eso agrega 0,1 a la ω de Vmax.
function tdmOmega(D) {
  const iv = iivOf(D), T = D.tdm || {}, pp = tdmPar(D); let o = omegaOf(iv.cl);
  // si el panel estima Km, su variabilidad vive en el segundo eje y no hay que sumarla al primero
  if (iv.km && D.km && pp.p2 !== 'km') { const w = D.km / (D.km + (T.goal || (D.ref ? D.ref[1] : D.km))); o = Math.sqrt(o * o + Math.pow(omegaOf(iv.km) * w, 2)); }
  return [o, omegaOf(iv[pp.p2] != null ? iv[pp.p2] : iv.v)];
}
// obs: [{ t (h desde t = 0), c (unidades de visualización) }]
function tdmFit(reg, pt, di, obs) {
  const D = DB[reg[di].id], iv = iivOf(D), T = D.tdm || {};
  const om = tdmOmega(D);
  const err = T.err || [D.ref ? 0.05 * D.ref[0] : 0.01, 0.15];
  const H = Math.max(...obs.map(o => o.t)) + 2 * DT;
  // actualización secuencial: si el paciente ya tiene una estimación previa (niveles con un régimen anterior), esa posterior es el nuevo prior
  const post = pt.etaPost && pt.etaPost[D.id];
  const pr = post ? { m: post.m.slice(), S: [post.L[0] * post.L[0], post.L[0] * post.L[1], post.L[1] * post.L[1] + post.L[2] * post.L[2]], seq: true } : { m: [0, 0], S: [om[0] * om[0], 0, om[1] * om[1]], seq: false };
  const f = e => tdmOFV(reg, pt, di, e, obs, H, pr, err);
  const best = nelderMead(f, pr.m.slice(), 0.25, 70);
  // hessiano numérico de OFV en el MAP → covarianza = 2·H⁻¹
  const h = 0.06, x = best.x, f0 = best.v;
  const fpp = (a, b) => f([x[0] + a, x[1] + b]);
  const h11 = (fpp(h, 0) - 2 * f0 + fpp(-h, 0)) / (h * h), h22 = (fpp(0, h) - 2 * f0 + fpp(0, -h)) / (h * h);
  const h12 = (fpp(h, h) - fpp(h, -h) - fpp(-h, h) + fpp(-h, -h)) / (4 * h * h);
  let det = h11 * h22 - h12 * h12, cov;
  if (det > 1e-9 && h11 > 0) cov = [2 * h22 / det, -2 * h12 / det, 2 * h11 / det]; else cov = [om[0] * om[0], 0, om[1] * om[1]];
  cov[0] = Math.min(Math.max(cov[0], 1e-6), pr.S[0]); cov[2] = Math.min(Math.max(cov[2], 1e-6), pr.S[2]);
  // Fármaco saturable: los niveles no informan Km, y su efecto en el clearance aparente no se achica con datos.
  // Sin este término el intervalo de la fenitoína cubría la verdad en el 70 % de los pacientes en vez del 95 %
  // (el error real era 1,6 veces el informado). Se pondera en el extremo bajo del rango, donde Km pesa más: con
  // 20 pacientes ocultos la cobertura queda en 100 % y el error real en 0,94 veces el informado. Se suma una sola
  // vez: una posterior previa ya lo trae.
  const ivK = iivOf(D), ppK = tdmPar(D);
  if (ivK.km && D.km && !pr.seq && ppK.p2 !== 'km') { const w = D.km / (D.km + (T.tgt ? T.tgt[0] : D.km)); cov = [cov[0] + Math.pow(omegaOf(ivK.km) * w, 2), cov[1], cov[2]]; }
  const L0 = Math.sqrt(cov[0]), L1 = cov[1] / L0, L2 = Math.sqrt(Math.max(1e-8, cov[2] - L1 * L1));
  const pop = tdmPredict(reg, pt, di, [0, 0], obs, H), ind = tdmPredict(reg, pt, di, x, obs, H);
  const pp = tdmPar(D);
  const pk = cc => ({ cl: cc._CL, v: cc.pb.Vss, th: LN2 * cc.pb.Vss / cc._CL, km: cc._KM, vmax: cc._VMAX });
  // ¿Son creíbles los niveles? El ajuste MAP siempre encuentra algún η que los explique, incluso
  // un nivel 50 veces lo esperado (un error de unidades, de hora de toma o una muestra contaminada
  // desde la vía): entonces estima un clearance imposible y, peor, lo informa con poca incertidumbre.
  // Dos señales independientes:
  //  · distancia de Mahalanobis de η al prior: bajo el prior sigue una χ² de 2 grados de libertad, y
  //    pasar de 13,8 ocurre en menos de 1 de cada 1000 pacientes (de 9,2, en 1 de cada 100);
  //  · residuo estandarizado de cada nivel frente a la predicción individual: si ni el mejor η logra
  //    acercarse al nivel, el modelo no puede reproducirlo con ningún paciente.
  const d0 = x[0] - pr.m[0], d1 = x[1] - pr.m[1], [sa, sb, sc] = pr.S, sdet = sa * sc - sb * sb;
  const mahal2 = (sc * d0 * d0 - 2 * sb * d0 * d1 + sa * d1 * d1) / sdet;
  const resid = obs.map((o, k) => { const p = ind.pred[k], sd = Math.sqrt(err[0] * err[0] + Math.pow(err[1] * p, 2)); return (o.c - p) / sd; });
  const avisos = [];
  if (mahal2 > 13.8) avisos.push({ k: 'improbable', sev: 'grave', mahal2,
    t: `Los niveles implican un paciente que se da en menos de 1 de cada 1000 (clearance ${x[0] < pr.m[0] ? 'bajo' : 'alto'}, ${fmtN(Math.abs(d0) / Math.sqrt(sa), 1)} desviaciones del prior). Antes de usar la estimación, revisar: unidades del informe, hora real de la toma (¿durante la infusión, o pico y valle intercambiados?), registro de las dosis y si la muestra se tomó por la misma vía de la infusión.` });
  else if (mahal2 > 9.2) avisos.push({ k: 'raro', sev: 'moderada', mahal2,
    t: `Paciente poco común: se da en menos de 1 de cada 100. Puede ser real (insuficiencia renal no registrada, interacción, obesidad extrema), pero conviene confirmar la hora de la toma y las dosis antes de ajustar.` });
  const mal = resid.map((r, k) => ({ r, k })).filter(o => Math.abs(o.r) > 3.5);
  if (mal.length) avisos.push({ k: 'residuo', sev: 'moderada',
    t: `El modelo no logra reproducir ${mal.length === 1 ? 'el nivel' : 'los niveles'} de las ${mal.map(o => fmtN(obs[o.k].t) + ' h').join(' y ')} con ningún paciente plausible (${mal.map(o => (o.r > 0 ? '+' : '−') + fmtN(Math.abs(o.r), 1) + ' DE').join(', ')}): probable error en ese dato.` });
  return { id: D.id, di, eta: x, ofv: best.v, cov, L: [L0, L1, L2], om, err, obs, seq: pr.seq, p2: pp.p2, nom: [tdmNom(D, 'cl'), tdmNom(D, pp.p2)], prSd: [Math.sqrt(pr.S[0]), Math.sqrt(pr.S[2])],
    predPop: pop.pred, predInd: ind.pred, pkPop: pk(pop.c), pkInd: pk(ind.c),
    sdCl: Math.sqrt(cov[0]), sdV: Math.sqrt(cov[2]), mahal2, resid, avisos };
}
// exposición en estado estacionario de un régimen (solo el fármaco monitorizado)
function ssMetric(it, pt, dose, tau, m) {
  const it2 = Object.assign({}, it, { dose, tau, mode: 'cronica', start: 0, bolus: false });
  const sim = simulate([it2], pt, tau + 2 * DT, true);
  const c = sim.comps.find(x => x.kind === 'p');
  return intervalMetric(c, 0, tau, m, it2);
}
// dosis sugerida para alcanzar la meta con los parámetros individuales; prueba los intervalos de la tabla
function tdmRecommend(reg, pt, di) {
  const it = reg[di], D = DB[it.id], T = D.tdm; if (!T) return null;
  const rng0 = it.rt && it.rt !== D.route && D.alt && D.alt[it.rt] && D.alt[it.rt].r ? D.alt[it.rt].r : D.r;
  const taus = uniq([it.mode === 'unica' ? T.taus[0] : it.tau, ...T.taus]);
  const opts = [];
  for (const tau of taus) {
    let lo = Math.log(rng0[0]), hi = Math.log(rng0[1] * 2);
    for (let k = 0; k < 16; k++) { const mid = (lo + hi) / 2; const v = ssMetric(it, pt, Math.exp(mid), tau, T.m); if (v == null || v < T.goal) lo = mid; else hi = mid; }
    const raw = Math.exp((lo + hi) / 2) / T.step;
    // se evalúan las dos dosis redondeables (hacia abajo y hacia arriba) y se queda la más cercana a la meta que cumpla
    const cand = uniq([Math.max(1, Math.floor(raw)), Math.max(1, Math.ceil(raw))]).map(k => {
      const dose = +(k * T.step).toFixed(4), v = ssMetric(it, pt, dose, tau, T.m), s = T.sec ? ssMetric(it, pt, dose, tau, T.sec.m) : null;
      return { dose, tau, v, s, okP: v >= T.tgt[0] && v <= T.tgt[1], okS: !T.sec || s <= T.sec.max };
    });
    const sc = o => (o.okP && o.okS ? 0 : o.okP ? 1 : 2) + Math.abs(Math.log(o.v / T.goal));
    cand.sort((a, b) => sc(a) - sc(b)); opts.push(cand[0]);
  }
  // se prefiere conservar el intervalo actual si su opción cumple y queda cerca de la meta (±20 %)
  const pass = opts.filter(o => o.okP && o.okS);
  const keep = pass.find(o => o.tau === opts[0].tau && Math.abs(Math.log(o.v / T.goal)) < 0.2);
  const best = keep || pass.sort((a, b) => Math.abs(Math.log(a.v / T.goal)) - Math.abs(Math.log(b.v / T.goal)))[0] || opts.find(o => o.okP) || opts[0];
  const cur = it.mode === 'unica' ? null : { dose: it.dose, tau: it.tau, v: ssMetric(it, pt, it.dose, it.tau, T.m), s: T.sec ? ssMetric(it, pt, it.dose, it.tau, T.sec.m) : null };
  return { best, opts, cur, T, none: !pass.length };
}
// paciente oculto para ejercicios: η verdaderos desde la distribución poblacional y niveles con error analítico
function tdmHidden(reg, pt, di, times, seed, eTrue) {
  const D = DB[reg[di].id], iv = iivOf(D), T = D.tdm || {}, err = T.err || [0.01, 0.15], r = rng(seed);
  const pp = tdmPar(D);
  const e = eTrue || [omegaOf(iv.cl) * randn(r), omegaOf(iv[pp.p2] != null ? iv[pp.p2] : iv.v) * randn(r)];
  // el paciente real también difiere en el parámetro que el ajuste NO estima (Km si se estima el volumen, y al revés)
  if (!eTrue && iv[pp.otro] != null) e.push(omegaOf(iv[pp.otro]) * randn(r));
  const obs = times.map(t => ({ t }));
  const { pred, c } = tdmPredict(reg, pt, di, e, obs, Math.max(...times) + 2 * DT);
  const lvl = pred.map(p => Math.max(err[0] * 0.2, p * (1 + 0.6 * err[1] * randn(r)) + 0.6 * err[0] * randn(r)));
  return { e, truth: { cl: c._CL, v: c.pb.Vss, th: LN2 * c.pb.Vss / c._CL, km: c._KM, vmax: c._VMAX }, obs: times.map((t, k) => ({ t, c: lvl[k] })) };
}
/* ===== Tolerancia, terapias extracorpóreas y metas PK/PD =====
   Tolerancia y abstinencia a opioides como mecanismo funcional desigual entre efectos; depuración por
   TRRC, hemodiálisis y ECMO; y las metas PK/PD antimicrobianas (%fT>CIM, AUC/CIM, Cmax/CIM). */
/* ===================== TOLERANCIA Y DEPENDENCIA A OPIOIDES ===================== */
// La tolerancia desplaza a la derecha la curva concentración-efecto: no baja el techo, de modo que el paciente
// tolerante no tiene un margen de seguridad mayor, solo necesita más concentración para el mismo efecto.
// Y es DESIGUAL entre efectos: marcada para analgesia, euforia y sedación; parcial para la depresión respiratoria;
// prácticamente nula para la miosis y la constipación. Por eso el margen entre el efecto buscado y la apnea se
// estrecha con el tiempo, que es el mecanismo de muerte del usuario tolerante.
// El mecanismo es funcional (desacople y desensibilización del receptor, contraadaptación), no una pérdida de
// afinidad: la ocupación de receptor no cambia, cambia el efecto que esa ocupación produce. Por eso se modela
// como una atenuación por efecto, 1 / (1 + (tol − 1) · fracción), donde la fracción dice cuánto tolera cada uno.
// TOLF: 1 = tolera por completo, 0 = no desarrolla tolerancia.
const TOLF = { analg: 1, rass: 1, nausea: 1, anx: 1, diur: 1, temp: 0.6, hr: 0.6, rigid: 0.5, rr: 0.35, vt: 0.35, pupil: 0, motil: 0 };
// Nivel de ocupación al que el paciente está adaptado para esa diana, en el instante dado. Decae en los estados de
// privación con la misma vida media que usa la abstinencia, para que ambos describan el mismo proceso.
function tolAdapt(M, T, idx) {
  if (T !== 'MOR' || !(M.opBase > 0.02)) return 0;
  return M.opDecay ? M.opBase * Math.pow(2, -(idx * DT) / M.opDecay.adapt) : M.opBase;
}
// Aporte de una diana a un parámetro, con la reserva de receptores del paciente adaptado. Lo usan el basal y cada
// paso de la simulación, para que describan lo mismo: en t = 0 el basal tiene que coincidir con el primer paso.
function targetDrive(M, T, p, peso, act, sensT, adN) {
  const tf = M.tolEff && M.tolEff[T];
  const f = tf && tf[p] != null ? tf[p] : 1;
  const g = T === 'MOR' ? clamp(TOLF[p] != null ? TOLF[p] : 0, 0, 1) : 0;
  const adp = (adN || 0) * g;
  if (adp > 1e-6) {
    const sp = clamp((Math.abs(act) - adp) / Math.max(1 - adp, 1e-6), 0, 1) * sensT;
    return peso * sp * Math.pow(f, 1 - g);
  }
  return peso * Math.abs(act) * sensT * f;
}
function tolEffects(tol) {
  const o = {}; for (const p in TOLF) o[p] = 1 / (1 + (tol - 1) * TOLF[p]);
  return o;
}
// Abstinencia: no es la ausencia de efecto, es el extremo opuesto. Se dispara por la CAÍDA de la activación μ
// por debajo del nivel al que el paciente está adaptado, de modo que la produce tanto retirar el agonista como
// dar un antagonista o un agonista parcial de afinidad mayor (abstinencia precipitada).
const WDR = { hr: 0.30, svr: 0.22, pupil: 2.2, motil: 0.85, nausea: 55, anx: 70, analg: -45, temp: 0.8, rass: 0.9, tremor: 45, diur: 0.2 };
function withdrawalDrives(w) {
  const o = {}; for (const p in WDR) o[p] = WDR[p] * w;
  return o;
}

/* ===================== TERAPIAS EXTRACORPÓREAS ===================== */
// Depuración extracorpórea y secuestro en el circuito, derivados de propiedades del fármaco, no tabulados por fármaco.
//  · Hemofiltración/hemodiafiltración continua (TRRC): CL = Q_efluente · Sc, con Sc ≈ fracción libre (Sc ≈ fu para
//    moléculas que atraviesan la membrana de alto flujo; las macromoléculas no la atraviesan).
//  · Hemodiálisis intermitente: CL = CL_dializador · fu · factor de tamaño, solo durante la sesión.
//  · ECMO: el circuito no depura, secuestra. Se modela como un compartimento más del PBPK (volumen del circuito,
//    flujo de la bomba y coeficiente de partición dependiente de la lipofilia), de modo que el fármaco vuelve.
const ECCD = { crrt: 'Hemofiltración/hemodiafiltración continua (TRRC)', hd: 'Hemodiálisis intermitente', none: 'Sin terapia extracorpórea' };
const ECCK = {
  hdCL: 10.8,        // L/h: aclaramiento de un dializador de alto flujo para moléculas pequeñas (≈ 180 mL/min)
  mw50: 2000,        // Da: masa a la que el paso por la membrana de alto flujo cae a la mitad (vancomicina, 1449 Da, queda en Sc ≈ 0,78)
  circV: 0.55,       // L: volumen de cebado que aporta el circuito de ECMO al volumen central
  circQ: 180,        // L/h: flujo de la bomba de ECMO (≈ 3 L/min)
  circK: 0.55        // exponente de la partición al circuito: Kp_circuito = 10^(circK · logP), acotado
};
// ¿la molécula atraviesa la membrana? Las macromoléculas (heparinas, insulina, péptidos) no.
function eccPass(D) {
  const ph = PHYS[D.id];
  const mw = D.mw || (ph && ph.t === 'M' ? 6000 : 400);
  return clamp(1 / (1 + Math.pow(mw / ECCK.mw50, 4)), 0, 1);
}
const eccFu = (D, fuR) => clamp((1 - (D.pb || 0) / 100) * (fuR || 1), 0.01, 1);
// aclaramiento extracorpóreo (L/h) de un compartimento en el instante t
function eccCL(c, ecc, t) {
  if (!ecc || !ecc.mode || ecc.mode === 'none' || c.kind === 'l') return 0;
  const D = c.D, pass = eccPass(D), fu = eccFu(D, c.fuR);
  if (pass < 1e-3) return 0;
  // v1.0.0-rc.1: si la ficha trae un coeficiente de cribado medido (scm), manda sobre la estimación por paso y
  // fracción libre. Encadenar ambos factores penaliza dos veces a los fármacos cuyo cribado publicado se mide sobre la
  // concentración total y cuya unión a proteínas baja en el paciente crítico (vancomicina: estimado 0,39, medido 0,73–0,89).
  const scEff = D.scm != null ? D.scm : fu * pass;
  if (ecc.mode === 'crrt') return ecc.qeff * scEff * (ecc.sc != null ? ecc.sc : 1);
  // hemodiálisis intermitente: solo durante la sesión
  const per = ecc.ivl || 48, dur = ecc.dur || 4, ph = ((t - (ecc.t0 || 0)) % per + per) % per;
  return ph < dur ? ECCK.hdCL * scEff : 0;
}
const eccOn = (ecc, t) => !!ecc && ecc.mode === 'crrt' || (!!ecc && ecc.mode === 'hd' && (((t - (ecc.t0 || 0)) % (ecc.ivl || 48) + (ecc.ivl || 48)) % (ecc.ivl || 48)) < (ecc.dur || 4));
// partición del fármaco al circuito de ECMO (tubuladura de PVC y membrana de polimetilpenteno):
// domina la lipofilia; la alta unión a proteínas la aumenta porque el fármaco viaja con las proteínas adsorbidas
function circKp(D) {
  const ph = PHYS[D.id];
  if (!ph || ph.t === 'M') return 0.2;
  const logP = ph.logP != null ? ph.logP : 1;
  return clamp(Math.pow(10, ECCK.circK * logP) * (1 + 0.6 * (D.pb || 0) / 100), 0.2, 400);
}

/* ===================== PK/PD ANTIMICROBIANA ===================== */
// Índices sobre la concentración libre (fu = 1 − unión, salvo que el fármaco declare otra): fT>CIM (%), fAUC24/CIM o fCmax/CIM.
const PKPDN = { ft: 'fT>CIM', auc: 'AUC24/CIM', cmax: 'Cmax/CIM' };
const MICS = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];
const fuOf = D => (D.pkpd && D.pkpd.fu != null ? D.pkpd.fu : 1 - (D.pb || 0) / 100);
// índice en el intervalo [tl, tl + tau) de un compartimento ya simulado
function pkpdIndex(c, tl, tau, mic) {
  const C = c.Ct || c.C, D = c.D, P = D.pkpd, fu = fuOf(D), cf = D.cf, i0 = Math.round(tl / DT), n = Math.round(tau / DT);
  if (i0 + n > C.length) return null;
  if (P.idx === 'ft') { let k = 0; for (let j = i0; j < i0 + n; j++) if (C[j] * cf * fu >= mic) k++; return 100 * k / n; }
  if (P.idx === 'cmax') { let m = 0; for (let j = i0; j < i0 + n; j++) m = Math.max(m, C[j]); return m * cf * fu / mic; }
  let a = 0; for (let j = i0; j < i0 + n; j++) a += C[j] * DT; return a * cf * fu * 24 / tau / mic;
}
// Metas PK/PD a lo largo del tiempo, sobre la curva total del fármaco del paciente simulado. La ventana depende del
// índice que se asocia a eficacia y seguridad: el AUC se juzga por día (AUC24, Rybak 2020); el valle y el pico, en
// cada intervalo de dosis (de la línea de mantención); el %fT>CIM de los β-lactámicos, por día; la Cmax/CIM de los
// aminoglucósidos, en cada dosis. Devuelve ventanas { t0, t1, v, s (meta secundaria), est } para dibujar y la
// definición de la meta. `mic` es la CIM elegida (si no, el primer punto de corte de la ficha).
// Meta del fármaco, si la tiene: la de monitorización (tdm, salvo las orientativas), la de un rango establecido sin panel
// de niveles (meta: AGNP, tuberculosis, anti-Xa) o el índice PK/PD de un antimicrobiano. Sin meta: solo niveles.
function goalSpec(D) {
  const T = D.tdm && !D.tdm.orient ? D.tdm : D.meta || null;
  if (T) return { T, P: null };
  return D.pkpd ? { T: null, P: D.pkpd } : null;
}
// rango de la meta para este régimen (la anti-Xa de la enoxaparina depende de si la dosis es profiláctica o terapéutica)
function goalTgt(T, it, pt) {
  if (T.tx && it && pt && pt.w) { const mgkg = (it.dose || 0) / pt.w; for (const [min, tg, n] of T.tx) if (mgkg >= min) return { tgt: tg, n }; }
  return { tgt: T.tgt, n: T.tx ? 'profilaxis' : '' };
}
/* Serie de concentración a la que se refiere el rango de referencia de un fármaco. En casi todos es el
   fármaco mismo; en los que la guía define sobre la suma con el metabolito activo —amitriptilina más
   nortriptilina, fluoxetina más norfluoxetina— es la suma, convertida a la unidad de la ficha del padre.
   Está aquí, en una sola función, porque antes vivía dentro de goalWindows y la regla de alerta por nivel
   alto no la usaba: comparaba el fármaco solo contra un rango que es de la suma, y con fluoxetina 40 mg/d
   —suma 569 ng/mL contra un techo de 300— no decía nada. */
function serieMeta(sim, c0) {
  const D = c0.D, T = (D.meta || D.tdm), cf = D.cf != null ? D.cf : 1;
  let C = c0.Ct || c0.C;
  if (T && T.sumMet) {
    const ms = sim.comps.filter(x => x.kind === 'm' && x.D.id === D.id && x.lead !== false && !x.def.hidden);
    if (ms.length) { const o = Float32Array.from(C); for (const m of ms) { const a = m.Ct || m.C, f = (m.def.cf != null ? m.def.cf : cf) / cf; for (let k = 0; k < o.length; k++) o[k] += a[k] * f; } C = o; }
  }
  return C;
}
function goalWindows(sim, di, mic) {
  const c0 = sim.comps.find(x => x.di === di && x.kind === 'p'); if (!c0) return null;
  const D = c0.D, gs = goalSpec(D); if (!gs) return null;
  const T = gs.T, P = gs.P;
  const grp = c0.grp || [c0], cf = D.cf != null ? D.cf : 1, H = sim.H;
  const C = serieMeta(sim, c0);   // la suma con el metabolito activo cuando la meta se define así
  const last = C.length - 1;
  const cm = grp.find(m => m.it.mode !== 'unica') || grp[0];   // la mantención define los intervalos
  const t00 = Math.min(...grp.map(m => (sim.times[m.di] || [Infinity]).find(t => t >= 0) ?? Infinity));
  if (!isFinite(t00)) return null;
  const at = t => C[Math.min(last, Math.max(0, Math.round(t / DT)))] * cf;
  const minIn = (a, b) => { let m = Infinity; for (let k = Math.round(a / DT); k <= Math.min(last, Math.round(b / DT)); k++) m = Math.min(m, C[k] * cf); return m; };
  const maxIn = (a, b) => { let m = 0; for (let k = Math.round(a / DT); k <= Math.min(last, Math.round(b / DT)); k++) m = Math.max(m, C[k] * cf); return m; };
  const aucIn = (a, b) => { let z = 0; for (let k = Math.round(a / DT); k < Math.min(last, Math.round(b / DT)); k++) z += C[k] * cf * DT; return z; };
  const dias = () => { const o = []; for (let t = t00; t < H - 1e-6; t += 24) o.push([t, Math.min(t + 24, H)]); return o; };
  const doses = (sim.times[cm.di] || []).filter(t => t >= 0 && t < H);
  const intervalos = () => {
    if (cm.it.mode === 'continua' || rtOf(cm.it) === 'inf' || doses.length < 1) return dias();
    const tau = cm.it.tau || 24, o = [];
    doses.forEach((t, k) => o.push([t, Math.min(doses[k + 1] != null ? doses[k + 1] : t + tau, H)]));
    if (t00 < doses[0] - 1e-6) o.unshift([t00, doses[0]]);   // la carga antes de la primera mantención
    return o;
  };
  const est = (v, lo, hi) => (v == null ? 'na' : v < lo ? 'bajo' : v > hi ? 'alto' : 'ok');
  let def, wins;
  if (T) {
    const gt = goalTgt(T, cm.it, sim.pt), lo = gt.tgt[0], hi = gt.tgt[1];
    if (T.m === 'auc24' || T.m === 'cavg') {
      wins = dias().map(([a, b]) => { const full = b - a >= 24 - 1e-6, auc = aucIn(a, b);
        const v = T.m === 'auc24' ? auc * 24 / (b - a) : auc / (b - a);
        return { t0: a, t1: b, v, full, est: est(v, lo, hi) }; });
      def = { n: T.m === 'auc24' ? 'AUC24' : 'C promedio', per: 'día', lo, hi, u: T.m === 'auc24' ? 'mg·h/L' : D.cu };
    } else if (T.m === 'trough') {
      wins = intervalos().map(([a, b]) => { const v = at(b - DT); return { t0: a, t1: b, v, full: b < H - 1e-6 || b - a >= (cm.it.tau || 24) - 1e-6, est: est(v, lo, hi) }; });
      def = { n: 'Valle', per: 'intervalo', lo, hi, u: D.cu };
    } else {   // pico
      const dur = durOf(cm.it), rt = rtOf(cm.it), tp = T.tPost != null ? T.tPost : 0.5;
      // pico en el punto de muestreo de la meta: 30 min tras el fin de la infusión, 2 h tras la rifampicina oral,
      // 4 h tras la enoxaparina subcutánea; sin punto definido, el máximo del intervalo
      wins = intervalos().map(([a, b]) => { const tm = IVR[rt] ? a + dur + tp : a + tp, v = IVR[rt] || T.tPost != null ? at(Math.min(tm, b)) : maxIn(a, b); return { t0: a, t1: b, v, full: b - a >= Math.min(cm.it.tau || 24, (IVR[rt] ? dur : 0) + tp), est: est(v, lo, hi) }; });
      def = { n: T.n && T.tPost != null ? T.n : 'Pico', per: 'dosis', lo, hi, u: D.cu };
    }
    if (T.sec && T.sec.m === 'trough') {
      wins.forEach(w => { if (T.m === 'auc24') { const ds = doses.filter(t => t > w.t0 + 1e-6 && t <= w.t1 + 1e-6); w.s = ds.length ? Math.max(...ds.map(t => at(t - DT))) : at(w.t1 - DT); }
        else w.s = at(w.t1 - DT);
        // un valle informativo (vancomicina, Rybak 2020) se muestra pero no decide si la meta se cumple
        w.sOk = w.s <= T.sec.max; if (!T.sec.info && w.est === 'ok' && !w.sOk) w.est = 'alto'; });
      def.sec = { n: T.sec.n, max: T.sec.max, info: !!T.sec.info };
    }
  } else {
    const fu = fuOf(D), m = mic != null ? mic : P.bp[0][1];
    if (P.idx === 'ft') {
      wins = dias().map(([a, b]) => { let k = 0, n = 0; for (let i = Math.round(a / DT); i < Math.min(last, Math.round(b / DT)); i++) { n++; if (C[i] * cf * fu >= m) k++; }
        const v = n ? 100 * k / n : 0; return { t0: a, t1: b, v, full: b - a >= 24 - 1e-6, est: v >= P.tgt ? 'ok' : 'bajo' }; });
      def = { n: `fT>CIM (CIM ${String(m).replace(".", ",")})`, per: 'día', lo: P.tgt, hi: Infinity, u: '%', mic: m };
    } else if (P.idx === 'auc') {
      wins = dias().map(([a, b]) => { const v = aucIn(a, b) * fu * 24 / (b - a) / m; return { t0: a, t1: b, v, full: b - a >= 24 - 1e-6, est: v >= P.tgt ? 'ok' : 'bajo' }; });
      def = { n: `fAUC24/CIM (CIM ${String(m).replace(".", ",")})`, per: 'día', lo: P.tgt, hi: Infinity, u: '', mic: m };
    } else {
      wins = intervalos().map(([a, b]) => { const v = maxIn(a, b) * fu / m; return { t0: a, t1: b, v, full: true, est: v >= P.tgt ? 'ok' : 'bajo' }; });
      def = { n: `fCmax/CIM (CIM ${String(m).replace(".", ",")})`, per: 'dosis', lo: P.tgt, hi: Infinity, u: '', mic: m };
    }
  }
  if (T) { def.src = T.src || T.n || ''; if (T.tx) def.n += ` (${goalTgt(T, cm.it, sim.pt).n})`; if (D.meta === T && T.n && T.m === 'trough') def.n = `Valle (${T.n})`; }
  else def.src = P.src || '';
  return { def, wins, D };
}
// lo mismo para todas las CIM de la tabla (una sola simulación por paciente virtual)
function pkpdAll(c, tl, tau, mics) { return mics.map(m => pkpdIndex(c, tl, tau, m)); }
// variantes de administración que se comparan (betalactámicos: intermitente, extendida y continua con la misma dosis diaria)
/* v62. Infusión continua (modo «continua» o vía «inf»): la dosis es una velocidad, no una masa por intervalo. Antes la
   curva PTA forzaba el modo crónico y leía esa velocidad como si fuera la dosis de cada intervalo —250 mg/h pasaban a
   ser 250 mg cada 8 h—, de modo que la infusión continua aparecía con una probabilidad casi nula o sin intervalo que
   evaluar. Ahora la PTA usa la infusión en estado estacionario y el panel mide al paciente en las últimas 24 h. */
const esCont = it => it.mode === 'continua' || rtOf(it) === 'inf';
function infMgH(it, w) {                          // velocidad de la infusión en la unidad de masa de la ficha por hora
  const D = DB[it.id], rt = rtOf(it), A = rt !== D.route && D.alt && D.alt[rt] ? D.alt[rt] : D, f = INF[A.ru || D.ru];
  return f ? f(it.dose, w || 70) : it.dose;
}
function pkpdVariants(it, w) {
  const D = DB[it.id], P = D.pkpd, rt = rtOf(it), cur = { n: 'Régimen actual', it: Object.assign({}, it) };
  if (esCont(it)) {
    // desde una infusión continua: la misma dosis diaria en intermitente y extendida, con el intervalo de la ficha
    if (P.idx !== 'ft' || !P.ext) return [cur];
    const tau = D.tau || 8, dose = Math.round(infMgH(it, w || 70) * tau);
    const base = { id: it.id, mode: 'repetida', rt: 'ivc', tau, dose, start: it.start || 0, bolus: false };
    return [cur, { n: `Intermitente 30 min c/${tau} h`, it: Object.assign({}, base, { dur: 30 }) },
      ...(P.ext < tau ? [{ n: `Extendida ${P.ext} h c/${tau} h`, it: Object.assign({}, base, { dur: P.ext * 60 }) }] : [])];
  }
  if (P.idx !== 'ft' || !P.ext || !(rt === 'ivc' || rt === 'iv')) return [cur];
  const out = [cur], du = durOf(it);
  if (Math.abs(du - 0.5) > 0.05) out.push({ n: 'Intermitente 30 min', it: Object.assign({}, it, { rt: 'ivc', dur: 30 }) });
  if (P.ext && Math.abs(du - P.ext) > 0.05 && P.ext < it.tau) out.push({ n: `Extendida ${P.ext} h`, it: Object.assign({}, it, { rt: 'ivc', dur: P.ext * 60 }) });
  if (Math.abs(du - it.tau) > 0.05) out.push({ n: 'Continua (misma dosis diaria)', it: Object.assign({}, it, { rt: 'ivc', dur: it.tau * 60 }) });
  return out;
}
// probabilidad de alcanzar la meta (PTA) por CIM con pacientes virtuales en estado estacionario
function ptaCurve(it, pt, n, seed, tgt, mics) {
  // la infusión continua en estado estacionario equivale a una infusión de 24 h repetida cada 24 h con la misma
  // velocidad: el modo crónico la arranca ya en el estado estacionario y basta simular un día
  const r = rng(seed || 3), hits = mics.map(() => 0), it2 = esCont(it)
    ? { id: it.id, rt: 'ivc', dose: infMgH(it, pt && pt.w) * 24, tau: 24, dur: 1440 } : it;
  const reg = [Object.assign({}, it2, { mode: 'cronica', start: 0, bolus: false })], tau = reg[0].tau;
  for (let k = 0; k < n; k++) {
    const sim = simulate(reg, Object.assign({}, pt, { eta: sampleEta(reg, pt, r) }), tau + 2 * DT, true);
    const c = sim.comps.find(x => x.kind === 'p'); const v = pkpdAll(c, 0, tau, mics);
    v.forEach((x, j) => { if (x != null && x >= tgt) hits[j]++; });
  }
  return hits.map(h => 100 * h / n);
}
/* ===== Modo evaluación =====
   Casos docentes, rúbrica, generación y lectura de códigos de entrega y el consolidado del curso. */
/* ===================== MODO EVALUACIÓN ===================== */
// Genera un caso con un paciente aleatorio dentro de un rango definido y una tarea concreta; el estudiante
// propone el régimen y el simulador lo puntúa con una rúbrica explícita, calculada desde el propio modelo.
const EVC = [
  { id: 'vanco', n: 'Vancomicina guiada por AUC', H: 72,
    g: r => ({ yrs: 45 + Math.floor(r() * 40), w: 55 + Math.floor(r() * 40), sex: r() < 0.5 ? 'M' : 'F',
      clcr: [30, 45, 60, 80, 110][Math.floor(r() * 5)], conds: { neumonia: { st: 'grave' } } }),
    t: 'Infección grave por S. aureus resistente a meticilina (CIM 1 mg/L). Indica vancomicina para alcanzar un AUC24 de 400–600 mg·h/L sin superar un valle de 20 mg/L.',
    need: ['vancomicina'], goal: { id: 'vancomicina', m: 'auc24', lo: 400, hi: 600, sec: { m: 'trough', max: 20 } } },
  { id: 'genta', n: 'Aminoglucósido en intervalo extendido', H: 72,
    g: r => ({ yrs: 25 + Math.floor(r() * 50), w: 50 + Math.floor(r() * 45), sex: r() < 0.5 ? 'M' : 'F',
      clcr: [35, 50, 70, 95, 120][Math.floor(r() * 5)], conds: { sepsis: { st: 'sep' } } }),
    t: 'Sepsis de foco urinario por un bacilo gramnegativo (CIM 2 mg/L). Indica gentamicina en intervalo extendido: pico 16–24 mg/L y valle bajo 1 mg/L.',
    need: ['gentamicina'], goal: { id: 'gentamicina', m: 'peak', lo: 16, hi: 24, sec: { m: 'trough', max: 1 } } },
  { id: 'mero', n: 'β-lactámico frente a una CIM alta', H: 48,
    g: r => ({ yrs: 30 + Math.floor(r() * 45), w: 55 + Math.floor(r() * 35), sex: r() < 0.5 ? 'M' : 'F',
      clcr: [60, 90, 120, 160][Math.floor(r() * 4)], conds: { sepsis: { st: 'sep' } } }),
    t: 'Neumonía asociada a ventilación mecánica por P. aeruginosa con CIM 8 mg/L. Indica meropenem de modo que la concentración libre supere la CIM al menos el 40 % del intervalo (ajusta dosis, intervalo y duración de la infusión).',
    need: ['meropenem'], goal: { id: 'meropenem', m: 'ft', mic: 8, lo: 40, hi: 100 } },
  { id: 'para', n: 'Intoxicación por paracetamol', H: 168,
    g: r => ({ yrs: 18 + Math.floor(r() * 35), w: 50 + Math.floor(r() * 35), sex: r() < 0.5 ? 'M' : 'F',
      conds: { txpara: { st: 'riesgo' } } }),
    t: 'Ingesta de riesgo de paracetamol que llega al servicio de urgencias con el daño ya iniciado. Indica el antídoto de modo que las transaminasas no superen las 250 U/L y el INR se mantenga bajo 1,5. La meta no es que las transaminasas queden normales —un ascenso leve es el resultado esperable incluso con el antídoto a tiempo— sino que no se establezca la lesión.',
    need: ['nac'], goal: { id: null, m: 'hep', alt: 250, inr: 1.5 } },
  { id: 'dig', n: 'Digoxina en el adulto mayor', H: 120,
    g: r => ({ yrs: 70 + Math.floor(r() * 20), w: 45 + Math.floor(r() * 30), sex: r() < 0.5 ? 'M' : 'F',
      clcr: [20, 30, 45, 60][Math.floor(r() * 4)], conds: { fa: { st: 'ctrl' }, icfer: { st: 'comp' } } }),
    t: 'Fibrilación auricular con insuficiencia cardiaca. Indica digoxina para un nivel de 0,5–0,9 ng/mL, evitando la toxicidad.',
    need: ['digoxina'], goal: { id: 'digoxina', m: 'trough', lo: 0.5, hi: 0.9 } },
  { id: 'vancoerc', n: 'Vancomicina en enfermedad renal crónica', H: 120,
    g: r => ({ yrs: 55 + Math.floor(r() * 30), w: 55 + Math.floor(r() * 35), sex: r() < 0.5 ? 'M' : 'F',
      clcr: [15, 22, 30, 38][Math.floor(r() * 4)], conds: { erc: { st: ['g4', 'g4', 'g5'][Math.floor(r() * 3)] }, neumonia: { st: 'grave' } } }),
    t: 'Neumonía por SARM en un paciente con enfermedad renal crónica avanzada. Indica vancomicina para un AUC24 de 400–600 mg·h/L sin que el valle pase de 20 mg/L. Fíjate en que el intervalo, y no solo la dosis, es lo que hay que ajustar.',
    need: ['vancomicina'], goal: { id: 'vancomicina', m: 'auc24', lo: 400, hi: 600, sec: { m: 'trough', max: 20 } } },
  { id: 'hepa', n: 'Heparina no fraccionada contra TTPa', H: 72,
    g: r => ({ yrs: 40 + Math.floor(r() * 45), w: 55 + Math.floor(r() * 45), sex: r() < 0.5 ? 'M' : 'F',
      clcr: 60 + Math.floor(r() * 60), conds: { iam: { st: 'agudo' } } }),
    t: 'Síndrome coronario agudo con indicación de anticoagulación parenteral. Indica heparina no fraccionada en infusión para mantener el TTPa entre 60 y 85 s desde la hora 6 en adelante, sin provocar sangrado.',
    need: ['heparina'], goal: { m: 'fisio', p: 'aptt', n: 'TTPa', lo: 60, hi: 85, desde: 6 } },
  { id: 'preecl', n: 'Sulfato de magnesio en preeclampsia', H: 36,
    g: r => ({ yrs: 22 + Math.floor(r() * 18), w: 62 + Math.floor(r() * 25), sex: 'F', emb: true, trim: 3,
      clcr: [55, 75, 95][Math.floor(r() * 3)], conds: { embarazo: { st: 'pe' } } }),
    t: 'Preeclampsia con criterios de gravedad. Indica sulfato de magnesio —carga y mantención— para una magnesemia de 4,9 a 8,5 mg/dL (los 4 a 7 mEq/L clásicos) desde la hora 2, sin depresión respiratoria.',
    need: ['mgso4'], goal: { m: 'fisio', p: 'mg', n: 'magnesemia', lo: 4.9, hi: 8.5, desde: 2 } },
  { id: 'opiotol', n: 'Analgesia en el paciente con tolerancia', H: 48,
    g: r => ({ yrs: 30 + Math.floor(r() * 30), w: 60 + Math.floor(r() * 30), sex: r() < 0.5 ? 'M' : 'F',
      conds: { opdep: { st: ['act', 'alta', 'man'][Math.floor(r() * 3)] }, dolorA: { st: 'act' } } }),
    t: 'Dolor agudo intenso en un paciente con dependencia a opioides y tolerancia establecida. Indica analgesia para bajar el dolor bajo 3 sobre 10 desde la hora 2, sin que la frecuencia respiratoria baje de 10 por minuto. Su basal no es un basal normal: no obtiene analgesia de su propio consumo, y lo que necesita es varias veces la dosis habitual.',
    need: [], goal: { m: 'fisio', p: 'eva', n: 'dolor (EVA)', lo: 0, hi: 3, desde: 2 } },
  { id: 'meroinf', n: 'β-lactámico en infusión continua', H: 48,
    g: r => ({ yrs: 35 + Math.floor(r() * 40), w: 60 + Math.floor(r() * 30), sex: r() < 0.5 ? 'M' : 'F',
      clcr: [70, 110, 150, 190][Math.floor(r() * 4)], conds: { sepsis: { st: 'sep' } } }),
    t: 'Sepsis por un bacilo gramnegativo con CIM de meropenem de 8 mg/L en un paciente con aclaramiento aumentado. Indica meropenem en infusión continua de modo que la concentración libre se mantenga sobre la CIM todo el intervalo.',
    need: ['meropenem'], goal: { id: 'meropenem', m: 'ft', mic: 8, lo: 90, hi: 100 } },
  { id: 'lamoemb', n: 'Lamotrigina en el embarazo', H: 240,
    g: r => ({ yrs: 24 + Math.floor(r() * 16), w: 60 + Math.floor(r() * 25), sex: 'F', emb: true,
      trim: [2, 3][Math.floor(r() * 2)], conds: { epi: { st: 'ctrl' } } }),
    t: 'Epilepsia controlada en una paciente que cursa el embarazo. Ajusta la lamotrigina para mantener un valle de 3 a 14 mg/L, teniendo en cuenta lo que el embarazo le hace al aclaramiento del fármaco.',
    need: ['lamotrigina'], goal: { id: 'lamotrigina', m: 'trough', lo: 3, hi: 14 } },
  { id: 'feni', n: 'Carga y mantención de fenitoína', H: 168,
    g: r => ({ yrs: 25 + Math.floor(r() * 45), w: 55 + Math.floor(r() * 35), sex: r() < 0.5 ? 'M' : 'F',
      clcr: 60 + Math.floor(r() * 60), conds: { epi: { st: 'crisis' } } }),
    t: 'Crisis convulsiva que no cede. Indica fenitoína (carga y mantención) para un valle de 10–20 mg/L, cuidando la velocidad de infusión.',
    need: ['fenitoina'], goal: { id: 'fenitoina', m: 'trough', lo: 10, hi: 20 } }
];
// Umbrales de seguridad comunes a todos los casos, calculados desde el propio modelo
// El estudiante responde por lo que su indicación agrega, no por la enfermedad que el paciente ya trae: un umbral
// convulsivo bajo en una epilepsia en crisis, o una acidosis en un shock, son del cuadro y no de la receta.
// Por eso las alertas graves que el paciente ya presenta sin ningún fármaco se descuentan del cómputo.
/* v60: una alerta se identifica por su tipo, no por su texto. El título lleva la cifra del momento («Vancomicina 47,7 mg/L…»,
   «Diuresis 14,4 mL/h…»), así que cada muestra de la misma alerta contaba como una alerta distinta y descontaba 10 puntos
   cada vez, y una alerta del cuadro clínico dejaba de reconocerse como basal en cuanto su cifra cambiaba en un decimal. */
const alertKey = x => x.id || String(x.title).replace(/[\d.,]+/g, '#');
function evalSafety(sim, basal) {
  const out = [], N = sim.N;
  const peakOf = a => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, a[i]); return m; };
  const alt = sim.hx ? peakOf(sim.hx.alt) : 0, ck = sim.og ? peakOf(sim.og.ck) : 0, loss = sim.og ? peakOf(sim.og.loss) : 0;
  if (alt > 200) out.push({ k: 'hep', t: `Transaminasas hasta ${Math.round(alt)} U/L`, p: alt > 1000 ? 25 : 12 });
  if (ck > 5000) out.push({ k: 'musc', t: `CK hasta ${Math.round(ck)} U/L`, p: ck > 20000 ? 25 : 12 });
  if (loss > 0.2) out.push({ k: 'ren', t: `Pérdida de filtración glomerular del ${Math.round(loss * 100)} %`, p: loss > 0.5 ? 25 : 12 });
  // recorrido temporal: QTc, depresión respiratoria y alertas graves
  let qtMax = 0, rrMin = 99, grav = {};
  const step = Math.max(1, Math.round(N / 120));
  for (let i = 0; i < N; i += step) {
    const a = pdAt(sim, i);
    qtMax = Math.max(qtMax, a.v.qtc); rrMin = Math.min(rrMin, a.v.rr);
    a.alerts.forEach(x => { if (x.sev === 'grave') { const q = alertKey(x); if (!grav[q]) grav[q] = x.title; } });
  }
  if (qtMax > 500) out.push({ k: 'qt', t: `QTc hasta ${Math.round(qtMax)} ms`, p: 18 });
  if (rrMin < 8) out.push({ k: 'rr', t: `Frecuencia respiratoria hasta ${rrMin.toFixed(0)}/min`, p: 20 });
  Object.keys(grav).forEach(q => { if (!basal || !basal[q]) out.push({ k: 'alerta', t: `Alerta grave: ${grav[q]}`, p: 10 }); });
  return out;
}
// fracción del horizonte con la concentración dentro del rango, desde la primera dosis
function timeInRange(c, lo, hi, t0) {
  const cf = c.D.cf, i0 = Math.round((t0 || 0) / DT); let n = 0, k = 0;
  for (let i = i0; i < c.C.length; i++) { k++; const v = c.C[i] * cf; if (v >= lo && v <= hi) n++; }
  return k ? n / k : 0;
}
// Puntúa el régimen propuesto. Devuelve rúbrica por criterio, con el detalle calculado.
function evalScore(cas, reg, pt) {
  const G = cas.goal, H = cas.H, rows = [];
  if (!reg.length) return { total: 0, rows: [{ n: 'Régimen', got: 0, max: 100, d: 'No hay fármacos en el régimen.' }], sim: null };
  const sim = simulate(reg, pt, H, true);
  // si el mismo fármaco está varias veces en el régimen (carga y mantención), se evalúa la suma de sus curvas
  // y el intervalo de la pauta de mantención, que es la que define el estado estacionario
  const dis = G.id ? reg.map((x, i) => (x.id === G.id ? i : -1)).filter(i => i >= 0) : [];
  const di = dis.length ? (dis.find(i => reg[i].mode !== 'unica') != null ? dis.find(i => reg[i].mode !== 'unica') : dis[0]) : -1;
  let c = di >= 0 ? sim.comps.find(x => x.di === di && x.kind === 'p') : null;
  if (c && dis.length > 1) {
    const same = sim.comps.filter(x => x.kind === 'p' && dis.includes(x.di));
    const sum = new Float32Array(c.C.length);
    for (let i = 0; i < sum.length; i++) { let z = 0; for (const x of same) z += x.C[i]; sum[i] = z; }
    c = Object.create(c); c.C = sum;
  }
  // 1. ¿indicó el fármaco que corresponde? (40 puntos del logro dependen de esto)
  const falta = cas.need.filter(id => !reg.some(x => x.id === id));
  rows.push({ n: 'Fármaco indicado', got: falta.length ? 0 : 10, max: 10,
    d: falta.length ? `Falta ${falta.map(id => DB[id].n).join(', ')} en el régimen.` : `${cas.need.map(id => DB[id].n).join(', ')} en el régimen.` });
  // 2. logro de la meta
  let got = 0, det = 'No se pudo evaluar: falta el fármaco.';
  if (G.m === 'fisio') {
    // Meta fisiológica: lo que se evalúa no es la concentración sino el parámetro del paciente, medido en una
    // ventana de tiempo. Es la forma de calificar lo que en la clínica se titula contra el efecto y no contra el
    // nivel: TTPa con heparina, ventilación recuperada tras el antagonista, magnesemia en preeclampsia.
    const t0 = G.desde != null ? G.desde : 0, t1 = G.hasta != null ? G.hasta : H;
    const i0 = Math.max(0, Math.round(t0 / DT)), i1 = Math.min(sim.N - 1, Math.round(t1 / DT));
    const paso = Math.max(1, Math.round((i1 - i0) / 80));
    let n = 0, k = 0, peor = null, mejor = null;
    for (let i = i0; i <= i1; i += paso) {
      const x = pdAt(sim, i).v[G.p]; if (x == null || !isFinite(x)) continue;
      k++; if (x >= G.lo && x <= G.hi) n++;
      if (peor == null || Math.abs(x - (G.lo + G.hi) / 2) > Math.abs(peor - (G.lo + G.hi) / 2)) peor = x;
      if (mejor == null || Math.abs(x - (G.lo + G.hi) / 2) < Math.abs(mejor - (G.lo + G.hi) / 2)) mejor = x;
    }
    const frac = k ? n / k : 0;
    got = frac >= 0.8 ? 40 : frac >= 0.6 ? 28 : frac >= 0.35 ? 16 : frac > 0 ? 6 : 0;
    det = `${G.n} dentro de la meta ${fmtN(G.lo)}–${fmtN(G.hi)} en el ${Math.round(frac * 100)} % de la ventana (${fmtN(t0)}–${fmtN(t1)} h); valor más alejado ${fmtN(peor)}.`;
  } else if (G.m === 'hep') {
    const altP = Math.max(...sim.hx.alt); let inr = 1;
    for (let i = 0; i < sim.N; i += Math.max(1, Math.round(sim.N / 60))) inr = Math.max(inr, pdAt(sim, i).v.inr);
    const okA = altP <= G.alt, okI = inr <= G.inr;
    got = (okA ? 25 : altP <= G.alt * 4 ? 12 : 0) + (okI ? 15 : inr <= G.inr * 1.5 ? 7 : 0);
    det = `Transaminasas máximas ${Math.round(altP)} U/L (meta ≤ ${G.alt}) · INR máximo ${nf2(inr)} (meta ≤ ${G.inr}).`;
  } else if (c) {
    const it = reg[di], li = lastInterval(sim, di);
    if (G.m === 'ft') {
      // una infusión continua no tiene intervalo de dosis: su fT>CIM es la fracción de una ventana en meseta,
      // y sin este caso la meta era inalcanzable justo en la estrategia que se quiere enseñar
      const cont = it.mode === 'continua';
      const v = cont ? pkpdIndex(c, Math.max(0, H - Math.min(12, H / 3)), Math.min(12, H / 3), G.mic)
        : li ? pkpdIndex(c, li.tl, li.tau, G.mic) : null;
      got = v == null ? 0 : v >= G.lo ? 40 : v >= G.lo * 0.75 ? 22 : v >= G.lo * 0.5 ? 10 : 0;
      det = v == null ? 'Sin un intervalo de dosis completo en el horizonte.' : `fT>CIM ${Math.round(v)} % con CIM ${fmtN(G.mic)} mg/L (meta ≥ ${G.lo} %).`;
    } else {
      const v = li ? intervalMetric(c, li.tl, li.tau, G.m, it) : null;
      const sv = li && G.sec ? intervalMetric(c, li.tl, li.tau, G.sec.m, it) : null;
      const okP = v != null && v >= G.lo && v <= G.hi;
      const cerca = v != null && v >= G.lo * 0.75 && v <= G.hi * 1.3;
      const okS = !G.sec || (sv != null && sv <= G.sec.max);
      got = (okP ? 28 : cerca ? 14 : 0) + (G.sec ? (okS ? 12 : 0) : 12);
      det = v == null ? 'Sin un intervalo de dosis completo en el horizonte.'
        : `${METN[G.m]} ${fmtN(v)} (meta ${fmtN(G.lo)}–${fmtN(G.hi)})${G.sec ? ` · ${METN[G.sec.m]} ${fmtN(sv)} (meta ≤ ${fmtN(G.sec.max)})` : ''}.`;
    }
  }
  rows.push({ n: 'Logro de la meta', got, max: 40, d: det });
  // 3. constancia: proporción de intervalos de dosis que cumplen la meta (no solo el último)
  let tir = 0, dtir = 'No aplica a este caso.';
  if (c && G.m !== 'hep') {
    // se juzga el estado estacionario: solo los intervalos del último tercio del horizonte
    const it2 = reg[di], ivAll = allIntervals(sim, di);
    const ivs = ivAll.filter(x => x.tl >= H / 3 * 2 - 1e-9).length ? ivAll.filter(x => x.tl >= H / 3 * 2 - 1e-9) : ivAll;
    const cont2 = it2 && it2.mode === 'continua';
    const vals = cont2 && G.m === 'ft'
      ? [0.25, 0.5, 0.75].map(f => pkpdIndex(c, H * f, Math.min(6, H / 4), G.mic)).filter(x => x != null)
      : ivs.map(x => G.m === 'ft' ? pkpdIndex(c, x.tl, x.tau, G.mic) : intervalMetric(c, x.tl, x.tau, G.m, it2)).filter(x => x != null);
    const okN = vals.filter(x => G.m === 'ft' ? x >= G.lo : x >= G.lo && x <= G.hi).length;
    tir = vals.length ? okN / vals.length : 0;
    dtir = vals.length ? `${okN} de ${vals.length} intervalos de dosis cumplen la meta (${Math.round(tir * 100)} %).` : 'Sin intervalos de dosis evaluables en el horizonte.';
  } else if (G.m === 'fisio') {
    const t0 = G.desde != null ? G.desde : 0, t1 = G.hasta != null ? G.hasta : H;
    const i0 = Math.max(0, Math.round(t0 / DT)), i1 = Math.min(sim.N - 1, Math.round(t1 / DT));
    const paso = Math.max(1, Math.round((i1 - i0) / 80));
    let n = 0, k = 0;
    for (let i = i0; i <= i1; i += paso) { const x = pdAt(sim, i).v[G.p]; if (x == null) continue; k++; if (x >= G.lo && x <= G.hi) n++; }
    tir = k ? n / k : 0;
    dtir = `${Math.round(tir * 100)} % de la ventana con ${G.n} en la meta.`;
  } else if (G.m === 'hep') { tir = Math.max(...sim.hx.alt) <= 100 ? 1 : 0.4; dtir = 'Se valora que no quede daño establecido.'; }
  rows.push({ n: 'Constancia en el horizonte', got: Math.round(20 * tir), max: 20, d: dtir });
  // 4. seguridad
  // alertas graves del paciente sin régimen: son del cuadro clínico, no de la indicación
  const basal = {};
  try {
    const s0 = simulate([], pt, Math.min(H, 24), true);
    for (let i = 0; i < s0.N; i += Math.max(1, Math.round(s0.N / 20)))
      pdAt(s0, i).alerts.forEach(x => { if (x.sev === 'grave') basal[alertKey(x)] = 1; });
  } catch (err) { }
  const saf = evalSafety(sim, basal);
  const pen = Math.min(30, saf.reduce((a, x) => a + x.p, 0));
  rows.push({ n: 'Seguridad', got: 30 - pen, max: 30, d: saf.length ? saf.map(x => x.t).join(' · ') : 'Sin daño de órgano, QTc crítico, depresión respiratoria ni alertas graves.' });
  // 5. preparación y administración (descuento, no suma)
  const ivIss = [];
  reg.forEach((x, k) => { const info = prepInfo(x, pt); if (info) info.issues.forEach(i => { if (i.s === 'grave') ivIss.push(`${DB[x.id].n}: ${i.t}`); }); });
  const penIV = Math.min(10, ivIss.length * 5);
  rows.push({ n: 'Preparación y administración', got: -penIV, max: 0, d: ivIss.length ? ivIss.join(' · ') : 'Sin problemas graves de concentración, velocidad, osmolaridad ni compatibilidad.' });
  const total = clamp(rows.reduce((a, r) => a + r.got, 0), 0, 100);
  return { total, rows, sim, saf };
}

// grupo etario (gobierna la fisiología validada) derivado de la edad en años; el embarazo es un estado aparte
/* Concentración alveolar mínima según la edad. Mapleson 1996 (doi 10.1093/bja/76.2.179, según PubMed),
   metaanálisis: MAC = a · 10^(b·x) con x = edad − 40 y b = −0,00269 igual para todos los anestésicos, lo que
   equivale a −6 % por década. a es la MAC a los 40 años: isoflurano 1,17 %, sevoflurano 1,80 %, desflurano
   6,6 %. Bajo 1 año la relación no se cumple y la MAC es más alta, así que se acota ahí. */
function macOf(D, pt) {
  if (!D.mac) return null;
  const y = pt && pt.yrs != null ? pt.yrs : (pt && pt.age === 'mayor' ? 72 : pt && pt.age === 'ped' ? 9 : 35);
  return D.mac * Math.pow(10, -0.00269 * (Math.max(1, y) - 40));
}
function ageGrp(pt) {
  if (pt.emb || pt.age === 'emb') return 'emb';
  const y = pt.yrs;
  if (y == null) return pt.age || 'joven';
  return y < 13 ? 'ped' : y >= 65 ? 'mayor' : 'joven';
}
function healthyPt(w, kpMode) { return { w, h: 172, sex: 'M', build: 'prom', yrs: 35, trim: 3, age: 'joven', clcr: 100, CYP2D6: 'NM', CYP2C19: 'NM', CYP2C9: 'NM', CYP3A4: 'NM', UGT1A1: 'NM', UGT2B7: 'NM', UGT1A9: 'NM', SULT1A1: 'NM', NAT2: 'NM', GSH: 'NM', glu0: 95, conds: {}, kpMode: kpMode || 'esc' }; }
// Huella de todo lo que determina las concentraciones de referencia. Si cambia un solo parámetro de un fármaco,
// la tabla precalculada deja de coincidir y se recalcula sola: así la tabla nunca puede quedar obsoleta en silencio.
/* CREF_PRE */
// Tabla precalculada por val/gen_cref.js: evita 77 simulaciones en cada arranque.
// No editar a mano. La huella fp la invalida si cambia cualquier parámetro de un fármaco.
const CREF_PRE = {"fp":"6q1okg.92.0.025","d":{"paracetamol":[[10.891817092895508,1.7447222471237183],[10.891817092895508,1.790380835533142]],"ibuprofeno":[[20.53087615966797],[20.53087615966797]],"aas":[[2.603227138519287,4.382693290710449],[2.7796671390533447,4.382693290710449]],"tramadol":[[0.5564616322517395,0.14137788116931915],[0.5564616322517395,0.14137788116931915]],"morfina":[[0.008748038671910763,0.004780614282935858],[0.1194714605808258,0.008993794210255146]],"buprenorfina":[[0.0007283572922460735],[0.006303345784544945]],"metadona":[[0.31609004735946655],[0.37060797214508057]],"fentanilo":[[0.7725586891174316],[2.2672040462493896]],"atorvastatina":[[0.0067962720058858395],[0.02182004414498806]],"enalapril":[[0.05203371122479439],[0.05203371122479439]],"losartan":[[0.19078212976455688,0.4452016353607178],[0.19078212976455688,0.4452016353607178]],"amlodipino":[[0.0058248876594007015],[0.0058248876594007015]],"furosemida":[[3.121645450592041],[4.215182781219482]],"bisoprolol":[[0.023207856342196465],[0.023207856342196465]],"metoprolol":[[0.05532572790980339],[0.05532572790980339]],"noradrenalina":[[2.308312177658081],[2.308312177658081]],"adrenalina":[[1.2412846088409424],[1.2412846088409424]],"enoxaparina":[[430.35028076171875],[430.35028076171875]],"heparina":[[649.2127685546875],[649.2127685546875]],"dabigatran":[[0.17427007853984833],[0.17427007853984833]],"apixaban":[[0.2047537863254547],[0.2047537863254547]],"rivaroxaban":[[0.2985076308250427],[0.2985076308250427]],"acenocumarol":[[0.09447354078292847],[0.17488184571266174]],"metformina":[[2.004394769668579],[2.004394769668579]],"insulina":[[0.016742855310440063],[0.018154926598072052]],"levotiroxina":[[64.23316192626953],[66.98985290527344]],"prednisona":[[0.16130046546459198],[0.40032583475112915]],"hidrocortisona":[[1.0146619081497192],[3.810744047164917]],"kcl":[[0.26216381788253784],[0.26216381788253784]],"mgso4":[[15.420280456542969],[15.420280456542969]],"cagluc":[[6.374791622161865],[6.374791622161865]],"amoxicilina":[[2.843973159790039],[5.550724506378174]],"amoxiclav":[[3.7994394302368164],[9.535890579223633]],"ceftriaxona":[[109.12825775146484],[219.3218231201172]],"azitromicina":[[0.8163178563117981],[0.8163178563117981]],"tld":[[2.6325554847717285],[2.6325554847717285]],"salbutamol":[[0.7573641538619995,200],[0.7573641538619995,200]],"budesonida":[[0.825497031211853,296.5104675292969],[0.825497031211853,533.331298828125]],"omeprazol":[[0.17176713049411774],[0.24413548409938812]],"ondansetron":[[0.1533719301223755],[0.1533719301223755]],"midazolam":[[0.056464046239852905],[0.15383514761924744]],"diazepam":[[0.12706102430820465],[0.13033412396907806]],"propofol":[[1.2365695238113403],[1.2365697622299194]],"sevoflurano":[[1.9969274997711182],[1.9969524145126343]],"desflurano":[[5.993091583251953],[5.993115425109863]],"isoflurano":[[1.1846405267715454],[1.1846777200698853]],"dexmedetomidina":[[0.9016844034194946],[0.9016844034194946]],"ketamina":[[0.3606679141521454,0.5746945738792419],[0.36066797375679016,0.5746945738792419]],"sertralina":[[0.024565884843468666],[0.024565884843468666]],"escitalopram":[[0.020946118980646133],[0.020946118980646133]],"fluoxetina":[[0.14295661449432373,0.13420452177524567],[0.14295661449432373,0.13420452177524567]],"amitriptilina":[[0.02321077510714531,0.011458226479589939],[0.02321077510714531,0.011458226479589939]],"desipramina":[[0.03971235081553459],[0.03971235081553459]],"quetiapina":[[0.12315594404935837],[0.12315594404935837]],"haloperidol":[[0.012114210054278374],[0.012114210054278374]],"psilocibina":[[0.016955064609646797],[0.018337823450565338]],"oxitocina":[[0.0011541560525074601],[0.0011541560525074601]],"vancomicina":[[40.98931884765625],[40.98931884765625]],"fenitoina":[[33.15380096435547],[33.15380096435547]],"lamotrigina":[[5.08754301071167],[5.08754301071167]],"valproato":[[79.68689727783203],[79.68689727783203]],"gentamicina":[[18.367521286010742],[18.367521286010742]],"amikacina":[[55.102561950683594],[55.102561950683594]],"claritromicina":[[0.9941548705101013],[0.9941548705101013]],"rifampicina":[[7.323803424835205],[7.323803424835205]],"meropenem":[[44.965049743652344],[44.965049743652344]],"piptazo":[[61.141422271728516],[196.23443603515625]],"cefepime":[[45.597862243652344],[111.92707824707031]],"digoxina":[[0.0008354168385267258],[0.0014494473580271006]],"naloxona":[[0.003698639338836074],[0.013363964855670929]],"flumazenil":[[0.003017836483195424],[0.008166327141225338]],"atropina":[[0.017022572457790375],[0.03760191425681114]],"pralidoxima":[[10.400845527648926],[22.12376594543457]],"fisostigmina":[[0.02076835185289383],[0.06109923869371414]],"nac":[[703.3629760742188],[803.3814697265625]],"bicarbonato":[[2.7881054878234863],[5.248489856719971]],"azulmet":[[0.4777619242668152],[1.2011909484863281]],"glibenclamida":[[0.2242603302001953,0.05763141065835953],[0.24401073157787323,0.05763141065835953]],"glimepirida":[[0.16982370615005493,0.026502816006541252],[0.1878725290298462,0.026502816006541252]],"pioglitazona":[[0.7452290058135986],[0.7452290058135986]],"amilorida":[[0.0052456241101026535],[0.005938644986599684]],"trimetoprim":[[2.3310205936431885],[2.3310205936431885]],"octreotida":[[1.6484588384628296],[2.3964831829071045]],"succinilcolina":[[2.5404181480407715],[2.7952215671539307]],"dantroleno":[[4.02319860458374],[8.630966186523438]],"glucagon":[[0.13388021290302277],[0.24146033823490143]],"vitk":[[0.24262557923793793],[0.6461817026138306]],"protamina":[[3.0889506340026855],[4.235462665557861]],"idaruci":[[545.540283203125],[558.6616821289062]],"carbon":[[0.0011586295440793037],[0.0011586295440793037]],"hidroxocob":[[187.6355438232422],[235.9336700439453]],"carnitina":[[1064.10888671875],[1140.6798095703125]]},"phi":{"tramadol":{"MOR":2.816814134405161},"morfina":{"MOR":13.287124983624246},"buprenorfina":{"MOR":0.10903552279132846},"metadona":{"MOR":16.406057821425602},"fentanilo":{"MOR":0.14965640777576142},"midazolam":{"GABAA":1.808440907674048},"diazepam":{"GABAA":0.4760511389606081},"naloxona":{"MOR":1.4121255875214087},"flumazenil":{"GABAA":1.492500733528894},"atropina":{"M":14.46977479134911}}};
/* /CREF_PRE */
function crefFingerprint() {
  let h = 2166136261;
  // La ficha completa, no una lista de campos. Con la lista (id, d, tau, F, ka, tlag, vd, th, …) quedaban fuera
  // parámetros que sí mueven la Cmax de referencia, como cl, vss, ntr, km, fg, kpb, keo, iiv o vdCritK: cambiar uno de
  // ellos dejaba la tabla con la huella al día y valores viejos, y la página la usaba sin recalcular. Se excluyen solo
  // los campos que el propio motor escribe al arrancar (los que empiezan con _, como _cref y _cmax).
  const sinDerivados = (k, v) => (k && k[0] === '_' ? undefined : v);
  const txt = DRUGS.map(D => JSON.stringify(D, sinDerivados)).join(';');
  for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); }
  // el paso de integración también cambia el resultado, así que entra en la huella
  return (h >>> 0).toString(36) + '.' + DRUGS.length + '.' + DT;
}
function initCref() {
  // La tabla es idéntica en cada arranque (paciente estándar de 70 kg, 72 h), así que se precalcula en el build:
  // calcularla en vivo costaba más de un segundo del tiempo de carga, con 77 simulaciones antes de mostrar nada.
  if (typeof CREF_PRE !== 'undefined' && CREF_PRE && CREF_PRE.fp === crefFingerprint()) {
    DRUGS.forEach(D => { const o = CREF_PRE.d[D.id]; if (o) { D._cref = o[0]; D._cmax = o[1]; } });
    for (const k in CREF_PRE.phi) KIPHI[k] = CREF_PRE.phi[k];
    if (DRUGS.every(D => D._cref)) return;
  }
  const pt = healthyPt(70);
  DRUGS.forEach(D => {
    const it = { id: D.id, dose: D.d, tau: D.tau || 24, mode: D.mode, start: 0, bolus: false };
    const sim = simulate([it], pt, 72, false);
    D._cref = sim.comps.map(c => { let m = 0; for (let i = 0; i < c.C.length; i++) if (c.CE[i] > m) m = c.CE[i]; return m || 1e-9; });
    D._cmax = sim.comps.map(c => { let m = 0; for (let i = 0; i < c.C.length; i++) if (c.C[i] > m) m = c.C[i]; return m || 1e-9; });
  });
  // φ por fármaco y diana: razón entre la EC50 libre in vivo (calibrada) y la Ki de unión publicada
  DRUGS.forEach(D => {
    if (!D.ki || !D.mw) return;
    for (const T in D.ki) {
      const e = (D.tg || []).find(t => t[0] === T); if (!e) continue;
      const nm = concNM(D, e[2] * D._cref[0] * clamp(1 - (D.pb || 0) / 100, 0.003, 1));
      if (nm) (KIPHI[D.id] || (KIPHI[D.id] = {}))[T] = nm / D.ki[T];
    }
  });
}

/* ===== Modelo de paciente y reglas fármaco–enfermedad =====
   Cómo la edad, el sexo, los órganos, los fenotipos enzimáticos y las condiciones clínicas modifican
   flujos, volúmenes, aclaramientos y sensibilidad; y las alertas que dependen del contexto del paciente. */
/* ===================== MODELO DE PACIENTE ===================== */
const AGES = { ped: 'Pediátrico (6–12 años)', joven: 'Adulto joven (18–40)', emb: 'Embarazada', mayor: 'Adulto mayor (≥ 65)' };
const TRIM = { 1: 'Primer trimestre', 2: 'Segundo trimestre', 3: 'Tercer trimestre' };
const AGE_R = { // [lo, hi, clo, chi] por grupo etario
  ped: { alp: [100, 420, -1, 900], hr: [70, 120, 50, 160], rr: [18, 28, 10, 40], sbp: [90, 115, 70, 140], dbp: [55, 75, 40, 90], map: [65, 88, 50, 105] },
  mayor: { sbp: [100, 150, 85, 180], map: [70, 110, 62, 130] },
  emb: { hr: [60, 110, 45, 130], sbp: [95, 140, 80, 160], dbp: [55, 90, 40, 110], map: [65, 105, 55, 125], alp: [40, 300, -1, 600], paco2: [27, 36, 20, 50] }
};
const PAIN_LOC = { cabeza: 'Cabeza', torax: 'Tórax', abdomen: 'Abdomen', lumbar: 'Región lumbar', msup: 'Extremidades superiores', minf: 'Extremidades inferiores', artic: 'Articulaciones', general: 'Generalizado' };
const ALLERGEN = { blac: 'β-lactámicos', aine: 'AINE / AAS', opio: 'Opioides', otro: 'Otro alérgeno' };
const CGROUPS = { cv: 'Cardiovascular', me: 'Metabólico y endocrino', re: 'Renal', he: 'Hepático', rs: 'Respiratorio y alergia', ne: 'Neuropsiquiátrico', do: 'Dolor', gi: 'Gastrointestinal', tx: 'Intoxicaciones (toxidromes)', ot: 'Otros' };
// st: estados (el primero es el de inicio al activar). o: órganos que se marcan en la vista anatómica.
/* Procedencia de las condiciones clínicas (línea 3 del proyecto: cada cambio fisiológico con causa, ecuación y
   procedencia identificables). Cada entrada dice de dónde sale lo que el motor aplica, y con qué clase de respaldo:
     pub   valor o rango publicado, con su fuente
     clas  criterio de una clasificación establecida (el número es el que define la categoría)
     cal   calibración del modelo: el valor se eligió para que el monitor o la farmacocinética reprodujeran un
           comportamiento descrito, pero el número en sí no viene medido de ninguna parte
   Separar las tres es el punto: deja a la vista qué es dato y qué es supuesto. Lo que no está en esta tabla es lo
   que falta documentar, y la batería 17 lo lista en cada corrida. */
const CSRC = {
  erc: { t: 'clas', s: 'Clasificación KDIGO de la enfermedad renal crónica por categoría de filtración: G3a 45–59, G3b 30–44, G4 15–29 y G5 menor de 15 mL/min/1,73 m². El motor topa el aclaramiento de creatinina en el punto medio de cada categoría (52, 37 y 22) y en 10 para G5. La hiperpotasemia de G4 y G5 y la hiponatremia y las náuseas de G5 son calibración.' },
  cirr: { t: 'clas', s: 'Clases de Child-Pugh A, B y C por puntaje 5–6, 7–9 y 10–15. Las alteraciones del monitor siguen los componentes del puntaje: bilirrubina, albúmina e INR crecen con la clase. El amonio usa las medianas medidas por clase (45, 66 y 108 μmol/L; Tarantino 2009, doi 10.1186/1471-230X-9-21), de donde salen los incrementos de 15, 36 y 78. La fracción de función hepática que queda (0,85, 0,60 y 0,40) y el flujo hepático son calibración. La fracción de cortocircuito portosistémico está calibrada contra la biodisponibilidad oral medida del midazolam (ver SHUNT).' },
  icfep: { t: 'pub', s: 'El fenotipo hospitalizado de insuficiencia cardíaca con fracción preservada es hipertenso y taquipneico (registro ADHERE; Yancy 2006, doi 10.1016/j.jacc.2005.09.022): presión 138/96, gasto cardíaco ×0,92 y frecuencia respiratoria 18. El resto de las desviaciones del monitor es calibración sobre ese fenotipo.' },
  icfer: { t: 'cal', s: 'Estado descompensado calibrado para dar un gasto cardíaco ×0,63 (3,3 L/min, índice cerca de 1,8 L/min/m², bajo el umbral de hipoperfusión de 2,2), frecuencia 90 y presión 104/79. La calibración se hizo porque antes el monitor mostraba ×0,94 con presión 128/91 mientras la farmacocinética usaba ×0,60: el objetivo era que las dos coincidieran y que el cuadro mostrado fuera el de un gasto bajo.' },
  sepsis: { t: 'clas', s: 'Definición Sepsis-3: sepsis es disfunción orgánica por respuesta desregulada a la infección (aumento de 2 puntos o más en SOFA) y choque séptico es la sepsis que necesita vasopresores y mantiene lactato sobre 2 mmol/L pese a la reposición de volumen. De ahí la separación en dos estados y que solo el segundo pase el lactato de 2. Las magnitudes de resistencia vascular, frecuencia, temperatura e inflamación son calibración sobre ese cuadro; la caída de la conjugación en el choque y el consumo de glutatión también.' },
  hepa: { t: 'cal', s: 'Hepatitis aguda: la ALT de 250 y 2500 U/L separa la forma leve de la grave, y el INR, la bilirrubina y la fosfatasa acompañan. En la falla hepática aguda el amonio arterial queda en unos 130 μmol/L: sobre 100 predice encefalopatía grave y sobre 200 se asocia a hipertensión intracraneal (Bernal 2007, doi 10.1002/hep.21838). Hasta la v71 quedaba en 60, bajo ese umbral. La función hepática que queda (0,70 y 0,30) y el aumento de sensibilidad a GABA-A, opioides y al metabolito del paracetamol son calibración, no medidas.' },
  arc: { t: 'cal', s: 'Aumento del aclaramiento renal: se reconoce por un aclaramiento de creatinina medido sobre 130 mL/min/1,73 m², que es el umbral que usa la literatura de cuidados críticos, pero el motor no tiene una fuente propia para ese valor ni para cuánto sube el aclaramiento por encima del umbral: las dos cosas son calibración.' },
  hipoalb: { t: 'cal', s: 'Hipoalbuminemia: la albúmina baja sube la fracción libre de los fármacos muy unidos, y el motor la recalcula con la razón de albúmina medida contra 4 g/dL. El efecto sobre el aclaramiento se aplica con un factor de 0,8 sobre el aumento de fracción libre, que es calibración: refleja que el aumento de aclaramiento es menor que el de fracción libre en los fármacos de extracción intermedia.' },
  desnut: { t: 'cal', s: 'Desnutrición: el glutatión cae a 0,70 y 0,45 de lo normal, la albúmina se topa en 3,2 y 2,5 g/dL y la masa magra baja. Las dos primeras son calibración; la dirección está descrita (la desnutrición agota la reserva de glutatión y baja la albúmina) pero las magnitudes no vienen medidas.' },
  oh: { t: 'cal', s: 'Consumo crónico de alcohol: induce el CYP2E1 (factor 2,2 en el motor) y baja la reserva de glutatión a 0,6. La inducción del CYP2E1 por el alcohol está descrita; el factor 2,2 y la caída del glutatión son calibración, elegidas para que la dosis terapéutica de paracetamol siga siendo segura en el alcohólico crónico, como muestran los ensayos, y la supraterapéutica no.' },
  obes: { t: 'cal', s: 'Obesidad: el motor no la trata como una condición con desviaciones propias del monitor, sino a través de la composición corporal (masa libre de grasa por Janmahasatian, volúmenes y flujos por ICRP 89), que es donde está la procedencia. Ver la batería 13. Las desviaciones del monitor propias de la obesidad no se aplican: lo que cambia es la composición, y la fracción de masa magra con que escala el aclaramiento es calibración sobre la ecuación de Janmahasatian.' },
  bche: { t: 'cal', s: 'Déficit de butirilcolinesterasa: la actividad plasmática queda en 0,4 de lo normal en el heterocigoto y en 0,05 en el homocigoto, y con eso la succinilcolina y el mivacurio prolongan su efecto. El orden de magnitud es el que se describe para las variantes atípicas, pero los dos números son calibración. La hepatopatía baja además la enzima con la raíz de la función hepática, también calibrada.' },
  g6pd: { t: 'cal', s: 'Déficit de glucosa-6-fosfato deshidrogenasa: el motor lo usa como condición que habilita la hemólisis por fármacos oxidantes y que contraindica el azul de metileno, que es la conducta establecida. La magnitud de la hemólisis es calibración.' },
  hipoterm: { t: 'pub', s: 'Hipotermia terapéutica o accidental. La magnitud del efecto sobre la depuración viene de Tortorici, Kochanek y Poloyac, Crit Care Med 2007 (revisión de 21 estudios): la hipotermia leve a moderada baja el aclaramiento sistémico de los fármacos metabolizados por citocromo P450 entre un 7 % y un 22 % por cada grado bajo 37 °C durante el enfriamiento. El motor aplica el punto medio de ese rango, 14,5 % por grado, compuesto por grado y solo sobre las vías de citocromo: a 33 °C queda en 0,53 de la actividad normal. Lo demás es calibración de dirección: bradicardia proporcional al descenso térmico y riesgo arrítmico aumentado a 30 °C, que es el rango donde se describe la fibrilación ventricular por frío. La depuración renal no se modifica porque la revisión citada no da una magnitud para ella, y la pérdida de potencia farmacodinámica que esa misma revisión describe no está modelada. No hay estado de hipotermia accidental profunda porque el monitor tiene piso de 33 °C.', doi: '10.1097/01.ccm.0000281517.97507.6e' },
  hm: { t: 'cal', s: 'Susceptibilidad a hipertermia maligna por variante del RYR1: condición que habilita la cascada de hipertermia maligna con los halogenados y la succinilcolina, y que indica dantroleno. La secuencia es la descrita; la velocidad de la cascada y los umbrales son calibración.' },
  hipo: { t: 'cal', s: 'Hipotiroidismo: baja la glucuronidación (factor 0,8 sobre UGT1A1, UGT2B7 y UGT1A9), el metabolismo basal y la frecuencia cardíaca. La dirección está descrita (la hormona tiroidea regula la expresión de las UGT y el gasto metabólico); las magnitudes son calibración.' },
  hiper: { t: 'cal', s: 'Hipertiroidismo: sube la glucuronidación (factor 1,2 sobre las mismas UGT), el metabolismo basal, la frecuencia y el temblor. Mismo respaldo que el hipotiroidismo: dirección descrita, magnitudes calibradas.' },
  ira: { t: 'clas', s: 'Lesión renal aguda: los estados siguen los estadios de KDIGO por creatinina y diuresis. El motor baja el aclaramiento de creatinina y, a diferencia de la enfermedad renal crónica, deja que la retroalimentación dinámica lo mueva durante la simulación, porque la lesión aguda evoluciona. La caída del estadio 1 se ajustó para que la creatinina suba ×1,67, dentro del intervalo 1,5–1,9 de KDIGO (Kidney Int Suppl 2012); las otras son calibración que ya caía dentro de su estadio.' },
  hta: { t: 'cal', s: 'Hipertensión arterial: los tres estados siguen la gradación clínica habitual (controlada, no controlada y crisis). El motor sube la resistencia vascular sistémica y desplaza el punto de ajuste del barorreflejo, que es el mecanismo por el que la presión se mantiene alta sin taquicardia. Tanto las magnitudes de resistencia (0,12 y 0,32) como el desplazamiento del punto de ajuste son calibración.' },
  fa: { t: 'cal', s: 'Fibrilación auricular: el motor quita la contribución auricular al volumen sistólico (factor 0,84) y la baja más cuando la frecuencia no está controlada (0,65), porque el llenado se acorta. La pérdida de la patada auricular ronda el 15-20 % del volumen sistólico, que es lo que recoge el 0,84; el 0,65 de la forma no controlada es calibración.' },
  qtl: { t: 'cal', s: 'QT largo o arritmia ventricular: suma 45 ms al QTc y eleva el índice de arritmia. El orden viene de que el riesgo de torsades se describe sobre los 500 ms de QTc y sobre un aumento de 60 ms respecto del basal, pero los 45 ms son calibración y el índice de arritmia es un índice docente sintético.' },
  bradi: { t: 'cal', s: 'Bradiarritmia y bloqueo auriculoventricular: baja la frecuencia (0,75 y 0,55 de la basal) y amortigua el reflejo de frecuencia, que es lo que impide compensar una caída de presión. Las magnitudes son calibración.' },
  iam: { t: 'cal', s: 'Infarto agudo al miocardio: baja la contractilidad (0,88 reciente, 0,75 en curso) y sube el índice de arritmia y la sensibilidad a lo arritmogénico. Las magnitudes son calibración; la dirección y el aumento de sensibilidad a los fármacos que alargan el QT en el miocardio isquémico están descritos.' },
  dislip: { t: 'cal', s: 'Dislipidemia: sube el colesterol LDL en 20 mg/dL (controlada) o 80 (no controlada) sobre un basal de 130. Los valores corresponden a los rangos de decisión terapéutica habituales; la elección de esos dos puntos es calibración.' },
  dm1: { t: 'cal', s: 'Diabetes mellitus tipo 1: la glicemia basal se topa en 140 mg/dL compensada y 270 descompensada, y el estado descompensado suma diuresis osmótica. Los dos valores son calibración sobre los rangos de decisión terapéutica. Lo que distingue este estado del tipo 2 es que no produce insulina endógena, de modo que los secretagogos no tienen efecto.' },
  dm2: { t: 'cal', s: 'Diabetes mellitus tipo 2: glicemia basal topada en 135 y 250 mg/dL, valores calibrados igual que en el tipo 1. La diferencia es que conserva secreción endógena, así que los secretagogos siguen teniendo efecto y la metformina actúa sobre la producción hepática de glucosa.' },
  epoc: { t: 'clas', s: 'Enfermedad pulmonar obstructiva crónica: los estados siguen la gradación de limitación al flujo aéreo de GOLD. El motor baja la ventilación alveolar y la relación ventilación-perfusión y sube la retención de dióxido de carbono, que es el mecanismo del que depende la hipercapnia. Las magnitudes son calibración.' },
  asma: { t: 'clas', s: 'Asma: los estados siguen la gradación de control y de exacerbación de GINA. El motor sube la resistencia bronquial y la respuesta al broncodilatador. Las magnitudes son calibración.' },
  neumonia: { t: 'cal', s: 'Neumonía adquirida en la comunidad: cortocircuito intrapulmonar que baja la saturación, fiebre e inflamación. Las magnitudes son calibración; el cortocircuito es el mecanismo correcto de la hipoxemia de la consolidación.' },
  embarazo: { t: 'pub', s: 'Embarazo: los cambios no son desviaciones del monitor sino del modelo de composición corporal por trimestre, que es donde está la procedencia: masas de órganos y fracciones de flujo de referencia ICRP 89, masa libre de grasa por Janmahasatian, con aumento del gasto cardíaco y del volumen plasmático, caída de la albúmina y aumento del flujo renal y de la filtración. Ver la batería 13. Las magnitudes de la preeclampsia son calibración.' },
  txopio: { t: 'cal', s: 'Toxídrome opioide: miosis, depresión respiratoria y depresión del nivel de conciencia, que es la tríada que lo define. El motor lo impone como estado de partida y responde al antagonista. La tríada es la descrita; las magnitudes de cada componente son calibración.' },
  txanti: { t: 'cal', s: 'Toxídrome anticolinérgico: midriasis, piel seca y caliente, retención urinaria, taquicardia, delirio e hipertermia, que es el cuadro clásico. El cuadro es el descrito y la fisostigmina lo revierte, que es la conducta establecida; las magnitudes son calibración.' },
  txcolin: { t: 'cal', s: 'Toxídrome colinérgico: miosis, secreciones, broncoespasmo, bradicardia, fasciculaciones y convulsiones. El cuadro es el descrito y la atropina y la pralidoxima son el tratamiento establecido, con mecanismos distintos en el motor (bloqueo muscarínico y reactivación de la colinesterasa); las magnitudes son calibración.' },
  txsimp: { t: 'cal', s: 'Toxídrome simpaticomimético: midriasis, taquicardia, hipertensión, hipertermia y diaforesis, con piel húmeda, que es lo que lo separa del anticolinérgico. Esa diferencia es la descrita; las magnitudes son calibración.' },
  txsed: { t: 'cal', s: 'Toxídrome sedante-hipnótico: depresión del nivel de conciencia con pupilas conservadas y depresión respiratoria más tardía que en el opioide. Esa distinción es la descrita y responde al flumazenil cuando la causa es una benzodiacepina; las magnitudes son calibración.' },
  txsero: { t: 'clas', s: 'Síndrome serotoninérgico: los estados siguen los criterios de Hunter (clonus, agitación, diaforesis, temblor, hipertonía e hipertermia). El motor lo genera también de forma emergente cuando se combinan fármacos serotoninérgicos, no solo como estado impuesto. Magnitudes calibradas sobre esos criterios.' },
  txmethb: { t: 'cal', s: 'Metahemoglobinemia: la saturación que muestra el pulsioxímetro converge hacia el 85 % a medida que sube la metahemoglobina, que es el comportamiento descrito del oxímetro de dos longitudes de onda, y la saturación real cae con la fracción de hemoglobina inutilizada. El azul de metileno la revierte y está contraindicado en el déficit de G6PD. La velocidad de convergencia hacia el 85 % es calibración.' },
  betaox: { t: 'cal', s: 'Defecto de la beta-oxidación o de la cadena respiratoria mitocondrial: condición que habilita la acumulación de ácidos grasos y la hiperamonemia con el valproato, y que indica carnitina. Magnitudes calibradas; la interacción con el valproato está descrita.' },
  atdef: { t: 'cal', s: 'Déficit de antitrombina: baja la respuesta anticoagulante de la heparina no fraccionada, que es el mecanismo (la heparina actúa potenciando la antitrombina), y no la de los anticoagulantes directos. La magnitud es calibración.' },
  opdep: { t: 'cal', s: 'Dependencia a opioides: sube la tolerancia (desplaza la concentración necesaria para el mismo efecto analgésico) y habilita el síndrome de abstinencia al retirar el opioide o al dar un antagonista. Las magnitudes son calibración.' },
  edema: { t: 'cal', s: 'Edema generalizado: sube el agua extracelular en que se diluyen los fármacos hidrofílicos (factor 1,2 leve y 1,5 marcado), enlentece la absorción oral y baja la biodisponibilidad por edema de pared intestinal. La dirección está descrita; las magnitudes son calibración.' },
  edemapulm: { t: 'cal', s: 'Edema pulmonar agudo: respiración rápida y superficial por congestión intersticial (receptores J), con caída del volumen corriente y aumento de la frecuencia, más cortocircuito que baja la saturación. El patrón es el descrito; las magnitudes son calibración.' },
  rinitis: { t: 'cal', s: 'Rinitis alérgica: sube el índice de respuesta histaminérgica sobre el que actúan los antihistamínicos. Es un índice docente sintético y su magnitud es calibración.' },
  alergia: { t: 'cal', s: 'Alergia severa: habilita la reacción anafiláctica con caída de resistencia vascular, broncoespasmo y edema, y la respuesta a la adrenalina. La secuencia es la descrita; las magnitudes son calibración.' },
  ar: { t: 'cal', s: 'Artritis reumatoídea: sube el índice de inflamación y el dolor crónico sobre los que actúan los antiinflamatorios. Índices docentes sintéticos, con magnitudes calibradas.' },
  ansiedad: { t: 'cal', s: 'Trastorno de ansiedad: sube el índice de ansiedad sobre el que actúan las benzodiacepinas y los antidepresivos, y modula la frecuencia cardíaca. Índice docente sintético, magnitudes calibradas.' },
  depre: { t: 'cal', s: 'Depresión: baja el índice de ánimo sobre el que actúan los antidepresivos, con la latencia de semanas que los caracteriza. El retardo de respuesta está descrito; las magnitudes son calibración.' },
  epi: { t: 'cal', s: 'Epilepsia y convulsiones: baja el umbral convulsivo, que es la variable sobre la que actúan los anticonvulsivantes y que bajan también los betalactámicos a concentraciones altas. La dirección está descrita; la magnitud es calibración.' },
  dolorA: { t: 'cal', s: 'Dolor agudo: fija la intensidad de partida de la escala analógica sobre la que actúan los analgésicos. El valor de partida es calibración; la localización del dolor elige el perfil de respuesta.' },
  dolorC: { t: 'cal', s: 'Dolor crónico: intensidad de partida más baja que el agudo pero sostenida, con respuesta menor a los opioides y mayor a los adyuvantes. La diferencia de respuesta está descrita; las magnitudes son calibración.' },
  distension: { t: 'cal', s: 'Distensión abdominal: enlentece el vaciamiento gástrico y con él la absorción oral. La dirección está descrita; la magnitud es calibración.' },
  diarrea: { t: 'cal', s: 'Diarrea: acelera el tránsito, baja la absorción de los fármacos de disolución lenta y pierde potasio y bicarbonato. La dirección está descrita; las magnitudes son calibración.' },
  constip: { t: 'cal', s: 'Constipación: enlentece el tránsito y prolonga la absorción. Es además el efecto que producen los opioides en el motor, de modo que la condición y el efecto farmacológico comparten la misma variable de motilidad. Magnitudes calibradas.' },
  txpara: { t: 'pub', s: 'Intoxicación por paracetamol: los dos estados configurables parten de una reserva de glutatión ya consumida y de metabolito reactivo en curso. La cascada que siguen está calibrada contra la tabla IV de Prescott 1979 (doi 10.1136/bmj.2.6198.1097), el umbral de dosis tóxica de Chiew 2020 (doi 10.5694/mja2.50428) y los dos anclajes de Remien 2012 (doi 10.1002/hep.25656). Ver la batería 3.' },
};
const CONDS = [
  { id: 'hta', g: 'cv', n: 'Hipertensión arterial', o: ['vasos', 'corazon'], st: { comp: 'Compensada', noc: 'No controlada', crisis: 'Crisis hipertensiva' } },
  { id: 'icfep', g: 'cv', n: 'Insuficiencia cardíaca FEVI preservada', o: ['corazon', 'pulmones'], st: { comp: 'Compensada', desc: 'Descompensada' } },
  { id: 'icfer', g: 'cv', n: 'Insuficiencia cardíaca FEVI reducida', o: ['corazon', 'pulmones', 'rinones'], st: { comp: 'Compensada', desc: 'Descompensada' } },
  { id: 'edema', g: 'cv', n: 'Edema generalizado', o: ['vasos', 'musculo'], st: { leve: 'Leve–moderado', grave: 'Anasarca' } },
  { id: 'edemapulm', g: 'cv', n: 'Edema pulmonar agudo', o: ['pulmones'], st: { act: 'En curso' } },
  { id: 'fa', g: 'cv', n: 'Fibrilación auricular', o: ['corazon'], st: { ctrl: 'Frecuencia controlada', rvr: 'Respuesta ventricular rápida' } },
  { id: 'qtl', g: 'cv', n: 'QT largo / arritmia ventricular', o: ['corazon'], st: { act: 'Presente' } },
  { id: 'bradi', g: 'cv', n: 'Bradiarritmia / bloqueo AV', o: ['corazon'], st: { leve: 'Leve', sev: 'Severa' } },
  { id: 'iam', g: 'cv', n: 'Infarto agudo al miocardio', o: ['corazon'], st: { rec: 'Reciente, estable', agudo: 'Agudo en curso', falla: 'Agudo con falla de bomba (shock cardiogénico)' } },
  { id: 'dislip', g: 'cv', n: 'Dislipidemia', o: ['higado'], st: { ctrl: 'Controlada', noc: 'No controlada' } },
  { id: 'dm1', g: 'me', n: 'Diabetes mellitus tipo 1', o: ['pancreas'], st: { comp: 'Compensada', desc: 'Descompensada (hiperglucemia)', cad: 'Cetoacidosis diabética' } },
  { id: 'dm2', g: 'me', n: 'Diabetes mellitus tipo 2', o: ['pancreas'], st: { comp: 'Compensada', desc: 'Descompensada (hiperglucemia)', ehh: 'Estado hiperosmolar' } },
  { id: 'hiper', g: 'me', n: 'Hipertiroidismo', o: ['tiroides', 'corazon'], st: { comp: 'Compensado', tox: 'Tirotoxicosis' } },
  { id: 'hipo', g: 'me', n: 'Hipotiroidismo', o: ['tiroides'], st: { comp: 'Compensado', mix: 'Descompensado (mixedema)' } },
  { id: 'obes', g: 'me', n: 'Obesidad', o: ['musculo'], st: { o1: 'Tipo 1 (IMC 30–34,9)', o2: 'Tipo 2 (IMC 35–39,9)', o3: 'Tipo 3 (IMC ≥ 40)' } },
  { id: 'desnut', g: 'me', n: 'Desnutrición / ayuno prolongado', o: ['higado', 'musculo'], st: { mod: 'Moderada', sev: 'Severa' } },
  { id: 'oh', g: 'he', n: 'Consumo crónico de alcohol', o: ['higado'], st: { cron: 'Consumo crónico (inducción CYP2E1, glutatión bajo)' } },
  { id: 'hipoalb', g: 'me', n: 'Hipoalbuminemia', o: ['higado', 'vasos'], st: { leve: 'Albúmina 2,8–3,4 g/dL', sev: 'Albúmina < 2,5 g/dL' } },
  { id: 'ira', g: 're', n: 'Lesión renal aguda', o: ['rinones'], st: { k1: 'KDIGO 1', k2: 'KDIGO 2', k3: 'KDIGO 3' } },
  { id: 'arc', g: 're', n: 'Aumento del clearance renal (ARC)', o: ['rinones'], st: { mod: 'ClCr 130–170', sev: 'ClCr > 170' } },
  { id: 'erc', g: 're', n: 'Enfermedad renal crónica', o: ['rinones'], st: { g3a: 'G3a (45–59)', g3b: 'G3b (30–44)', g4: 'G4 (15–29)', g5: 'G5 (< 15)' } },
  { id: 'hepa', g: 'he', n: 'Hepatopatía aguda', o: ['higado'], st: { leve: 'Hepatitis leve–moderada', grave: 'Falla hepática aguda' } },
  { id: 'cirr', g: 'he', n: 'Hepatopatía crónica (cirrosis)', o: ['higado', 'linfa'], st: { A: 'Child-Pugh A', B: 'Child-Pugh B', C: 'Child-Pugh C' } },
  { id: 'epoc', g: 'rs', n: 'EPOC', o: ['pulmones'], st: { est: 'Estable', exa: 'Exacerbación' } },
  { id: 'asma', g: 'rs', n: 'Asma', o: ['pulmones'], st: { ctrl: 'Controlada', crisis: 'Crisis asmática' } },
  { id: 'neumonia', g: 'rs', n: 'Neumonía adquirida en la comunidad', o: ['pulmones'], st: { leve: 'Leve', grave: 'Grave', sepsis: 'Con sepsis' } },
  { id: 'rinitis', g: 'rs', n: 'Rinitis alérgica', o: ['linfa'], st: { int: 'Intermitente', per: 'Persistente' } },
  { id: 'alergia', g: 'rs', n: 'Alergia severa', o: ['linfa', 'pulmones', 'vasos'], st: { ant: 'Antecedente (sin reacción actual)', ana: 'Anafilaxia en curso' }, allergen: 1 },
  { id: 'ar', g: 'ot', n: 'Artritis reumatoídea', o: ['linfa', 'musculo'], st: { ctrl: 'Controlada', brote: 'Brote activo' } },
  { id: 'ansiedad', g: 'ne', n: 'Trastorno de ansiedad', o: ['snc'], st: { leve: 'Leve–moderado', crisis: 'Crisis de pánico' } },
  { id: 'depre', g: 'ne', n: 'Depresión', o: ['snc'], st: { mod: 'Leve–moderada', sev: 'Severa' } },
  { id: 'epi', g: 'ne', n: 'Epilepsia / convulsiones', o: ['snc'], st: { ctrl: 'Controlada', crisis: 'Crisis o estatus convulsivo' } },
  { id: 'dolorA', g: 'do', n: 'Dolor agudo', o: ['snc'], st: { act: 'Presente' }, pain: 'agudo' },
  { id: 'dolorC', g: 'do', n: 'Dolor crónico', o: ['snc'], st: { act: 'Presente' }, pain: 'cronico' },
  { id: 'distension', g: 'gi', n: 'Distensión abdominal', o: ['intestino', 'estomago'], st: { leve: 'Leve', sev: 'Severa (íleo)' } },
  { id: 'diarrea', g: 'gi', n: 'Diarrea', o: ['intestino'], st: { leve: 'Leve', sev: 'Severa con deshidratación' } },
  { id: 'constip', g: 'gi', n: 'Constipación', o: ['intestino'], st: { leve: 'Leve', sev: 'Severa (impactación)' } },
  { id: 'embarazo', g: 'ot', n: 'Complicación obstétrica', o: ['utero'], st: { parto: 'Trabajo de parto', pe: 'Preeclampsia severa', hpp: 'Hemorragia posparto' }, preg: 1 },
  { id: 'hm', g: 'ot', n: 'Susceptibilidad a hipertermia maligna (variante RYR1)', o: ['musculo'], st: { sus: 'Variante patogénica de RYR1 (susceptible)' } },
  { id: 'hipoterm', g: 'ot', n: 'Hipotermia (terapéutica o accidental)', o: ['snc', 'corazon', 'higado'], st: { leve: 'Leve, 35 °C (control dirigido de temperatura)', mod: 'Moderada, 33 °C (hipotermia terapéutica tras paro cardíaco)', sev: 'Profunda, 30 °C (hipotermia accidental)' } },
  { id: 'bche', g: 'ot', n: 'Déficit de butirilcolinesterasa (pseudocolinesterasa)', o: ['musculo'], st: { par: 'Parcial (heterocigoto, ≈ 45 % de actividad)', sev: 'Grave (homocigoto atípico, ≈ 4 %)' } },
  { id: 'g6pd', g: 'ot', n: 'Déficit de G6PD', o: ['linfa', 'vasos'], st: { def: 'Déficit (variante A⁻ o mediterránea)' } },
  { id: 'atdef', g: 'ot', n: 'Déficit de antitrombina', o: ['vasos'], st: { par: 'Parcial (≈ 50 %)', sev: 'Grave (≈ 25 %)' } },
  { id: 'betaox', g: 'me', n: 'Defecto de la β-oxidación o de la cadena respiratoria mitocondrial', o: ['musculo', 'higado'], st: { def: 'Presente (MCAD, CPT II o miopatía mitocondrial)' } },
  { id: 'sepsis', g: 'ot', n: 'Sepsis', o: ['linfa', 'vasos'], st: { sep: 'Sepsis', shock: 'Shock séptico' } },
  /* Toxidromes (v10): síndromes clínicos de reconocimiento, con el antídoto que corresponde a cada uno.
     Se modelan como el estado del paciente al llegar, no como una dosis de tóxico: el objetivo docente es reconocer el patrón
     (conciencia, pupilas, piel, ruidos intestinales, constantes) y elegir el antídoto. Fuentes: TOXBASE/NPIS, Goldfrank's
     Toxicologic Emergencies 11ª ed., IPCS/INTOX y la tabla de antídotos del HPM (J. Santana / base 20-08-2026). */
  { id: 'opdep', g: 'ne', n: 'Dependencia a opioides', o: ['snc'], st: { act: 'Consumo activo (tolerancia establecida)', alta: 'Consumo activo de dosis alta (tolerancia marcada)', man: 'Tratamiento de mantención (agonista)', priv: 'Privación aguda de opioide de acción corta', privL: 'Privación aguda de metadona o acción larga', abst: 'Abstinente 2–4 semanas (tolerancia perdida)' } },
  { id: 'txopio', g: 'tx', n: 'Toxidrome opioide', o: ['snc', 'pulmones'], st: { mod: 'Moderado (somnolencia, bradipnea)', sev: 'Grave (coma, apnea, miosis puntiforme)' } },
  { id: 'txanti', g: 'tx', n: 'Toxidrome anticolinérgico', o: ['snc', 'corazon'], st: { mod: 'Moderado (delirio, taquicardia, midriasis)', sev: 'Grave (delirio agitado, hipertermia)' } },
  { id: 'txcolin', g: 'tx', n: 'Toxidrome colinérgico', o: ['snc', 'pulmones', 'intestino'], st: { mod: 'Moderado (DUMBELS, miosis)', sev: 'Grave (broncorrea, fasciculaciones, convulsiones)' } },
  { id: 'txsimp', g: 'tx', n: 'Toxidrome simpaticomimético', o: ['corazon', 'snc'], st: { mod: 'Moderado (agitación, taquicardia, diaforesis)', sev: 'Grave (hipertermia, crisis hipertensiva)' } },
  { id: 'txsed', g: 'tx', n: 'Toxidrome sedante-hipnótico', o: ['snc'], st: { mod: 'Moderado (somnolencia, disartria)', sev: 'Grave (coma, hipoventilación)' } },
  { id: 'txsero', g: 'tx', n: 'Síndrome serotoninérgico', o: ['snc', 'musculo'], st: { mod: 'Moderado (clonus, temblor, diaforesis)', sev: 'Grave (hipertermia, rigidez, inestabilidad autonómica)' } },
  { id: 'txpara', g: 'tx', n: 'Sobredosis de paracetamol', o: ['higado'], st: { riesgo: 'Ingesta de riesgo (< 8 h, aún sin daño)', hepa: 'Hepatotoxicidad establecida (24–72 h)' } },
  { id: 'txmethb', g: 'tx', n: 'Metahemoglobinemia', o: ['pulmones', 'vasos'], st: { mod: 'Moderada (MetHb 20–30 %, cianosis)', sev: 'Grave (MetHb > 30 %, hipoxia tisular)' } }
];
const CB = {}; CONDS.forEach(c => (CB[c.id] = c));

// actividad efectiva de cada vía (fenotipo × antecedentes), sin interacciones farmacológicas
// Maduración de las vías de eliminación según la edad posmenstrual (semanas): MF = PMA^h / (TM50^h + PMA^h).
// Modelo sigmoideo de Anderson y Holford; TM50 es la edad a la que se alcanza la mitad de la actividad adulta.
const MATK = { CYP3A4: [55, 3.4], CYP2D6: [45, 3.7], CYP2C19: [30, 2.6], CYP2C9: [36, 3], CYP2E1: [44, 3.2], CYP2B6: [50, 3.2],
  UGT1A1: [60, 3.1], UGT2B7: [53, 3.3], UGT1A9: [58, 3.1], SULT1A1: [20, 2], NAT2: [60, 3],
  renal: [47, 3.4], OCT2: [47, 3.4], hep: [50, 3.2] };
function maturation(pt) {
  if (pt.age !== 'ped' || pt.yrs == null) return null;
  const pma = 40 + pt.yrs * 52.18;   // semanas desde la concepción, asumiendo nacimiento de término
  if (pma > 700) return null;        // sobre los ~12 años la maduración ya terminó
  const m = {};
  for (const k in MATK) { const [tm, h] = MATK[k]; m[k] = clamp(Math.pow(pma, h) / (Math.pow(tm, h) + Math.pow(pma, h)), 0.02, 1); }
  return m;
}
function enzymeActivity(pt) {
  const M = patientModel(pt), out = {};
  // CYP2B6 (vía principal de la metadona), OCT2 (transportador renal de la metformina) y NET (recaptación neuronal,
  // que es como se aclaran las catecolaminas) ya se usaban en la simulación pero no se mostraban: el panel enseñaba
  // una lista incompleta de lo que el propio modelo estaba calculando.
  ['CYP3A4', 'CYP2D6', 'CYP2C9', 'CYP2C19', 'CYP2E1', 'CYP2B6', 'UGT1A1', 'UGT2B7', 'UGT1A9', 'SULT1A1', 'NAT2', 'OCT2', 'BChE', 'NET'].forEach(k => (out[k] = scaleP(k, pt, M)));
  out.OATP1B1 = PH.OATP1B1[pt.OATP1B1 || 'NM'];
  out.GSH = M.gsh;
  return out;
}
/* ===== v58. UNA SOLA FISIOLOGÍA PARA EL MONITOR Y PARA LA FARMACOCINÉTICA =====
   Hasta v57 cada condición fijaba dos cosas por separado: los impulsos que mueven el monitor (frecuencia,
   contractilidad, precarga, resistencia) y, a mano, los multiplicadores que usa la farmacocinética (gasto
   cardíaco `qco`, depuración renal). Nada obligaba a que coincidieran: en el shock séptico el monitor mostraba
   una filtración de 21 mL/min y el motor depuraba con 60; en la insuficiencia cardíaca descompensada el motor
   usaba un gasto de ×0,60 y el monitor mostraba ×0,94.
   Ahora la fuente es una sola, el estado hemodinámico basal del paciente (baselineV, sin fármacos):
     · qco  = factor estructural de la edad × (gasto cardíaco basal del monitor / gasto del mismo paciente sin
              condiciones). Escala el flujo de TODOS los tejidos y, con ellos, el flujo hepático.
     · clcr = filtración basal del monitor: capacidad intrínseca del riñón (clcrInt: la que fija el usuario y las
              condiciones renales) × impulso de la condición × presión de perfusión (cae bajo 75 mmHg de PAM).
     · qh   = solo causas PROPIAS del hígado o del lecho esplácnico (edad, derivación portosistémica de la
              cirrosis, congestión, vasoconstricción esplácnica del shock); multiplica al gasto, no lo reemplaza.
   El acople es con el estado BASAL: lo que el propio fármaco le hace a la hemodinamia durante la simulación
   todavía no vuelve sobre su depuración (retroalimentación dinámica, pendiente).
   patientModel0 es el modelo sin acoplar; lo usa baselineV para calcular ese estado basal. */
function patientModel(pt) {
  const M = patientModel0(pt);
  const v = baselineV(pt);
  M.clcrInt = M.clcr;
  M.coRel = v.co / (M.HR0 * M.SV0 / 1000);          // gasto basal relativo al del mismo paciente sin condiciones
  M.qco = (M.qcoAge || 1) * clamp(M.coRel, 0.2, 2.5);
  M.clcr = clamp(v.gfr, 1, 220);
  // el estado de la creatinina parte de la filtración efectiva, igual que la que muestra el monitor
  return M;
}
function patientModel0(pt) {
  pt.age = ageGrp(pt);
  const M = { d: {}, hep: 1, vdHyd: 1, vdLip: 1, ka: 1, F: 1, sens: {}, sensP: {}, setShift: 0, pc: 0, chemo: 1, reflex: 1, reflexHR: 1, svF: 1, aa: 0,
    glu0: pt.glu0, alb: 4, pain: [], cr0: crBase(pt), eccSol: eccSolute(pt), clcr: pt.clcr, HR0: 72, SV0: 72, MAP0: 92, RR0: 14, qco: 1, qh: 1, p2: {}, txEnt: [], tolEff: {}, opBase: 0, gsh: GSHL[pt.GSH || 'NM'] || 1 };
  const m2 = (k, f) => (M.p2[k] = (M.p2[k] || 1) * f);
  const add = (k, v) => (M.d[k] = (M.d[k] || 0) + v);
  const mul = (o, k, v) => (o[k] = (o[k] || 1) * v);
  if (pt.age === 'ped') {
    M.mat = maturation(pt);
    const y = pt.yrs != null ? pt.yrs : 9;
    // constantes vitales por edad (valores centrales de referencia pediátrica)
    M.HR0 = y < 1 ? 130 : y < 3 ? 115 : y < 6 ? 105 : y < 10 ? 95 : 85;
    M.RR0 = y < 1 ? 35 : y < 3 ? 28 : y < 6 ? 24 : y < 10 ? 20 : 18;
    M.MAP0 = clamp(55 + y * 2.2, 50, 80); M.ppF = Math.pow(45 / 72, 0.9);   // presión de pulso menor en el niño (antes implícita en un volumen sistólico fijo de 45 mL)
    // el lactante tiene más agua corporal: mayor volumen de los hidrofílicos; la grasa corporal es menor
    if (y < 2) { M.vdHyd *= 1.3; M.vdLip *= 0.8; } else if (y < 6) M.vdHyd *= 1.15;
    if (!M.mat) M.hep *= 1.3;   // en el niño mayor la maduración terminó: queda la mayor capacidad metabólica por kilo
  }
  if (pt.age === 'mayor') { M.hep *= 0.85; M.qcoAge = 0.85; M.qh *= 0.75; M.vdLip *= 1.25; M.vdHyd *= 0.9; M.reflex *= 0.6; M.MAP0 = 95; ['GABAA', 'GABAD', 'MOR', 'H1-', 'M-', 'A2'].forEach(T => mul(M.sens, T, 1.4)); M.sensAge = { GABAA: 1.4, GABAD: 1.4 }; }
  /* GABAD entra en esa lista desde v57. Es el canal que abren directamente el propofol y los halogenados, y
     estaba quedando fuera del factor de la edad: el adulto mayor resultaba más sensible a las benzodiacepinas
     pero no al propofol, lo que no corresponde. Schnider 1999 (doi 10.1097/00000542-199906000-00003, según
     PubMed) midió la concentración de propofol en el sitio de efecto que produce pérdida de conciencia entre
     los 25 y los 81 años: 2,35 · 1,80 · 1,25 μg/mL a los 25, 50 y 75 años, es decir alrededor de la mitad a
     los 75 que a los 25. El escalón ×1,4 a partir de los 65 queda dentro de ese orden de magnitud y es el
     mismo que ya se aplicaba a los demás blancos, de modo que no introduce una escala nueva. */
  const C = pt.conds || {};
  const s = id => (C[id] ? C[id].st : null);
  let clMul = 1, x;
  if ((x = s('hta'))) { if (x === 'comp') { add('svr', 0.12); M.setShift = 10; } else if (x === 'noc') { add('svr', 0.32); M.setShift = 12; } else { add('svr', 1.15); add('hr', 0.08); add('arr', 6); M.setShift = 12; M.pain.push({ loc: 'cabeza', eva: 5, type: 'agudo' }); } }
  if ((x = s('icfep'))) { if (x === 'comp') { add('pre', 0.08); add('diur', -0.1); add('contr', -0.05); } else { add('pre', 0.3); add('svr', 0.4); add('rr', 0.35); add('vt', -0.2); add('diur', -0.35); add('hr', 0.15);   /* v61, revisión clínica: el fenotipo hospitalizado es hipertenso (ADHERE, Yancy 2006, doi 10.1016/j.jacc.2005.09.022) y taquipneico; PA 138/96, gasto ×0,92, FR 18. Calibrado. */ add('bd', 0.3); add('bi', 0.3); M.pc += 0.5; clMul *= 0.85; M.svF *= 0.70 /* v58: llenado limitado por la disfunción diastólica; gasto ×1,03 en vez de ×1,31. Calibrado. */; M.qh *= 0.85; M.vdHyd *= 1.15; M.ka *= 0.8; add('anx', 25); } }
  if ((x = s('icfer'))) { if (x === 'comp') { add('contr', -0.3); add('svr', 0.08); add('hr', 0.05); add('pre', 0.1); add('diur', -0.1); clMul *= 0.9; M.qh *= 0.9; mul(M.sensP, 'contr-', 1.5); } else { /* v58: gasto ×0,63 (3,3 L/min, índice ≈ 1,8 L/min/m², bajo el umbral de hipoperfusión de 2,2), FC 90, PA 104/79. Antes el monitor mostraba ×0,94 con PA 128/91 mientras la farmacocinética usaba ×0,60. Calibrado. */ add('contr', -0.75); add('svr', 0.45); add('hr', 0.2); add('rr', 0.45); add('vt', -0.25);   /* v61: FR 20 con PaCO₂ 38 (antes FR 14 pese a congestión y SpO₂ 92 %) */ add('pre', 0.25); add('diur', -0.45); add('bd', 0.6); add('bi', 0.5); add('alp', 30); M.pc += 0.7; clMul *= 0.65; M.qh *= 0.6; M.hep *= 0.85; M.vdHyd *= 1.25; M.ka *= 0.6; mul(M.sensP, 'contr-', 2); add('anx', 35); } }
  if ((x = s('edema'))) { if (x === 'leve') { M.vdHyd *= 1.2; M.ka *= 0.85; add('pre', 0.05); } else { M.vdHyd *= 1.5; M.ka *= 0.6; M.F *= 0.85; M.alb = Math.min(M.alb, 2.6); add('pre', 0.1); } }
  if (s('edemapulm')) { M.pc += 1; add('rr', 0.9); add('vt', -0.4);   /* v61: respiración rápida y superficial por congestión intersticial (receptores J): FR 30, PaCO₂ 31 (hipocapnia habitual del edema pulmonar), SpO₂ 92 %. Antes FR 19. Calibrado. */ M.svF *= 0.68;   /* v58: el ventrículo no convierte la precarga en volumen sistólico; gasto ×1,0 en vez de ×1,3, PA 132/93. Calibrado. */
    add('rr', 0.5); add('hr', 0.25); add('svr', 0.2); add('pre', 0.3); add('anx', 50); }
  if ((x = s('fa'))) { M.svF *= 0.84; if (x === 'ctrl') { add('hr', 0.05); add('arr', 10); } else { M.svF *= 0.65;   /* v58: a frecuencia rápida el llenado se acorta además de faltar la contracción auricular; gasto ×0,93 con FC 122 en vez de ×1,28. Calibrado. */
      add('hr', 0.65); add('arr', 25); add('anx', 20); } }
  if (s('qtl')) { add('qt', 45); add('arr', 22); }
  if ((x = s('bradi'))) { if (x === 'leve') { add('hr', -0.25); M.reflexHR *= 0.7; } else { add('hr', -0.45); M.reflexHR *= 0.35; add('arr', 10); } }
  if ((x = s('iam'))) { if (x === 'rec') { add('contr', -0.12); add('arr', 12); mul(M.sensP, 'arr+', 1.5); }
    // v1.0.0-rc.1: estado nuevo de falla de bomba. El infarto en curso cursa con gasto conservado y respuesta
    // adrenérgica, que es lo que el modelo ya daba; el escenario docente que faltaba es el shock cardiogénico, con
    // caída de contractilidad que la taquicardia no alcanza a compensar, congestión, hipoperfusión y lactato alto.
    else if (x === 'falla') { add('contr', -0.7); add('arr', 36); add('hr', 0.4); add('svr', 0.05); add('lact', 3.0); add('gfr', -0.5); add('rass', -1); add('anx', 55);
      M.pc += 0.8; add('rr', 0.7); add('vt', -0.3); M.svF *= 0.7;   // congestión pulmonar, con los mismos resortes que el edema pulmonar agudo
      M.qh *= 0.6; mul(M.sensP, 'arr+', 2.5); M.pain.push({ loc: 'torax', eva: 8, type: 'agudo' }); }
    else { add('contr', -0.25); add('arr', 30); add('hr', 0.15); add('svr', 0.1); add('anx', 40); add('lact', 0.8); mul(M.sensP, 'arr+', 2); M.pain.push({ loc: 'torax', eva: 8, type: 'agudo' }); } }
  if ((x = s('dislip'))) add('ldl', x === 'ctrl' ? 20 : 80);
  if ((x = s('dm1'))) { if (x === 'comp') M.glu0 = Math.max(M.glu0, 140); else if (x === 'desc') { M.glu0 = Math.max(M.glu0, 270); add('diur', 0.3); add('na', -2); add('k', 0.2); } else { M.glu0 = Math.max(M.glu0, 460); add('rr', 0.9); add('hr', 0.3); add('pre', -0.25); add('k', 0.8); add('na', -5); add('gfr', -0.3); add('nausea', 55); add('rass', -1); add('ag', 13); M.pain.push({ loc: 'abdomen', eva: 5, type: 'agudo' }); } }
  if ((x = s('dm2'))) { if (x === 'comp') M.glu0 = Math.max(M.glu0, 135); else if (x === 'desc') { M.glu0 = Math.max(M.glu0, 250); add('diur', 0.25); } else { M.glu0 = Math.max(M.glu0, 650); add('pre', -0.35); add('gfr', -0.45); add('na', 7); add('rass', -2); add('hr', 0.25); } }
  if ((x = s('hiper'))) { add('alp', x === 'comp' ? 20 : 60); if (x === 'comp') { add('metab', 10); add('hr', 0.1); add('temp', 0.2); add('tremor', 10); M.hep *= 1.15; } else { add('metab', 45); add('hr', 0.95); add('temp', 1.2); add('tremor', 40); add('arr', 20); add('anx', 40); add('diur', 0.1); M.hep *= 1.35; mul(M.sens, 'VKOR', 1.4); } }
  if ((x = s('hipo'))) { if (x === 'comp') add('metab', -5); else { add('metab', -35); add('rr', -0.25); add('vt', -0.2); add('hr', -0.3); add('temp', -1.3); add('rass', -1.5); add('ldl', 50); add('na', -6); add('motil', -0.3); M.hep *= 0.6; clMul *= 0.8; M.chemo *= 0.7; mul(M.sens, 'MOR', 1.6); mul(M.sens, 'GABAA', 1.6); } }
  // en adultos el efecto farmacocinético de la obesidad sale de la composición corporal (talla, peso, contextura); aquí queda solo lo farmacodinámico
  if ((x = s('obes'))) { const ped = pt.age === 'ped'; if (x === 'o1') { if (ped) { M.vdLip *= 1.3; clMul *= 1.1; } } else if (x === 'o2') { if (ped) { M.vdLip *= 1.5; M.vdHyd *= 1.05; clMul *= 1.15; } M.aa += 3; mul(M.sens, 'MOR', 1.15); mul(M.sens, 'GABAA', 1.15); } else { if (ped) { M.vdLip *= 1.7; M.vdHyd *= 1.1; clMul *= 1.2; } M.aa += 6; mul(M.sens, 'MOR', 1.3); mul(M.sens, 'GABAA', 1.3); } }
  if ((x = s('hipoalb'))) M.alb = Math.min(M.alb, x === 'leve' ? 3.1 : 2.2);
  // v72: K1 pasa de 0,7 a 0,6. Con 0,7 la creatinina subía ×1,43, bajo el umbral de 1,5 veces la basal que define el
  // estadio 1 de KDIGO (2012); con 0,6 sube ×1,67, en medio del intervalo 1,5–1,9. K2 (×2,5) y K3 (×6,7) ya caían en el suyo.
  if ((x = s('ira'))) { const f = { k1: 0.6, k2: 0.4, k3: 0.15 }[x]; clMul *= f; add('k', { k1: 0.2, k2: 0.4, k3: 0.6 }[x]); add('diur', { k1: -0.3, k2: -0.6, k3: -0.85 }[x]); if (x === 'k3') { add('na', -3); add('nausea', 20); add('rass', -0.5); add('lact', 0.4); } }
  if ((x = s('arc'))) { M.clcr = Math.max(M.clcr, { mod: 150, sev: 190 }[x]); M.vdHyd *= 1.1; }   // ARC: hiperdinamia del paciente crítico joven (sepsis, trauma, TEC)
  if ((x = s('erc'))) { M.clcr = Math.min(M.clcr, { g3a: 52, g3b: 37, g4: 22, g5: 10 }[x]); if (x === 'g4') add('k', 0.2); if (x === 'g5') { add('k', 0.4); add('na', -2); add('nausea', 15); }
    // v1.0.0-rc.1: acidosis metabólica y anemia, que faltaban. El umbral de bicarbonato de 22 mEq/L es el que recomienda
    // mantener el grupo de nutrición de KDOQI en toda ERC (Chiu, Kopple y Mehrotra, Semin Nephrol 2009), de modo que los
    // estadios G4 y G5 quedan por debajo. La anemia es casi universal en G4–G5 (93 % de prevalencia en la serie pediátrica
    // de Keithi-Reddy y Singh, Pediatr Nephrol 2009, frente al 31 % en G1). Las magnitudes son calibración dentro de esos
    // rangos: el bicarbonato y la hemoglobina caen con el estadio y la acidosis queda compensada por la respiración.
    const acid = { g3a: 0, g3b: -1, g4: -3, g5: -5 }[x] || 0, anem = { g3a: 0, g3b: -1.5, g4: -3, g5: -4 }[x] || 0;
    if (acid) add('hco3', acid); if (anem) add('hb', anem);
    // compensación respiratoria de la acidosis crónica, solo donde cambia la PaCO₂ esperada por Winters (1,5·HCO₃⁻ + 8)
    if (x === 'g5') add('rr', 0.12);
  }
  if ((x = s('hepa'))) { if (x === 'leve') { add('alt', 250); M.hep *= 0.7; add('inr', 0.2); add('alp', 70); add('bd', 1.2); add('bi', 0.5); } else { add('alt', 2500); M.hep *= 0.3; add('inr', 1.8); add('nh3', 70); add('alp', 120); add('bd', 6); add('bi', 3); add('glu', -25); add('rass', -1.5); add('lact', 1.5); mul(M.sens, 'GABAA', 1.8); mul(M.sens, 'MOR', 1.6); mul(M.sens, 'NAPQI', 2); } }
  // amonio venoso por clase de Child-Pugh: medianas 45, 66 y 108 μmol/L (Tarantino 2009, n = 153, doi 10.1186/1471-230X-9-21)
  if ((x = s('cirr'))) { M.shunt = Math.max(M.shunt || 0, SHUNT[x] || 0); if (x === 'A') { M.hep *= 0.85; add('alt', 15); add('alp', 30); add('bd', 0.25); add('bi', 0.3); add('inr', 0.1); add('plt', -5); add('pltc', -60) /* hipertensión portal y secuestro esplénico */; add('nh3', 15); M.alb = Math.min(M.alb, 3.5); } else if (x === 'B') { M.hep *= 0.6; M.qh *= 0.8; add('inr', 0.4); add('alp', 60); add('bd', 1.2); add('bi', 0.9); add('plt', -20); add('pltc', -120) /* hipertensión portal y secuestro esplénico */; add('svr', -0.22); add('hr', 0.12); M.qper = 0.15 /* circulación hiperdinámica: la vasodilatación es esplácnica y el exceso de gasto se va por el lecho mesentérico y el cortocircuito, no a músculo y grasa */; add('na', -3); add('nh3', 36); M.alb = Math.min(M.alb, 2.9); M.vdHyd *= 1.2; add('rass', -0.2); mul(M.sens, 'GABAA', 1.4); mul(M.sens, 'MOR', 1.3); mul(M.sens, 'NAPQI', 1.4); } else { M.hep *= 0.4; M.qh *= 0.65; add('inr', 0.9); add('alp', 90); add('bd', 3); add('bi', 2); add('plt', -35); add('pltc', -170); add('svr', -0.42); add('hr', 0.25); M.qper = 0.15; add('na', -6); add('nh3', 78); M.alb = Math.min(M.alb, 2.3); M.vdHyd *= 1.5; add('rass', -0.8); clMul *= 0.8; add('glu', -10); mul(M.sens, 'GABAA', 2); mul(M.sens, 'MOR', 1.6); mul(M.sens, 'NAPQI', 1.8); } }
  if ((x = s('epoc'))) { if (x === 'est') { add('bronch', -20); add('vt', -0.08); M.chemo *= 0.7; M.aa += 10; } else { add('bronch', -40); add('rr', 0.15); add('vt', -0.4) /* respiración rápida y superficial: la ventilación alveolar cae y el CO₂ sube */; M.chemo *= 0.4; M.aa += 10; add('hr', 0.2); add('anx', 30); mul(M.sens, 'MOR', 1.4); mul(M.sens, 'GABAA', 1.4); } }
  if ((x = s('neumonia'))) {
    const g = x === 'leve' ? 0.4 : x === 'grave' ? 0.8 : 1;
    M.aa += 20 * g; M.pc += 0.8 * g;                  // hipoxemia por ocupación alveolar y cortocircuito, que la hiperventilación no corrige
    add('rr', 0.55 * g); add('temp', 1.3 * g); add('hr', 0.25 * g); add('infl', 70 * g); add('anx', 25 * g);
    add('nausea', 10 * g);
    if (x !== 'leve') { add('lact', 1.2 * g); mul(M.sens, 'MOR', 1.2); }
    if (x === 'sepsis') { add('svr', -0.4); add('pre', -0.1); add('gfr', -0.25); add('lact', 2.5); M.vdHyd *= 1.25; add('bunUp', 8); add('rass', -0.5); }
  }
  if ((x = s('asma'))) { if (x === 'ctrl') { add('bronch', -10); mul(M.sens, 'B2-', 3); } else { add('bronch', -48); add('rr', 0.9); add('hr', 0.3); M.aa += 42; add('anx', 45); mul(M.sens, 'B2-', 4); mul(M.sens, 'HIST', 2); } }
  if ((x = s('rinitis'))) add('infl', x === 'int' ? 8 : 18);
  if ((x = s('alergia')) === 'ana') { add('svr', -0.55); add('pre', -0.3); add('bronch', -45); add('hr', 0.35); add('infl', 60); M.aa += 15; add('anx', 60); add('nausea', 30); }
  if ((x = s('ar'))) { if (x === 'ctrl') { add('infl', 25); M.pain.push({ loc: 'artic', eva: 3, type: 'cronico' }); } else { add('infl', 80); add('temp', 0.4); M.pain.push({ loc: 'artic', eva: 7, type: 'agudo' }); } }
  if ((x = s('ansiedad'))) { if (x === 'leve') { add('anx', 35); add('rass', 0.4); add('hr', 0.06); add('tremor', 8); } else { add('anx', 80); add('rass', 1.6); add('hr', 0.35); add('rr', 0.55); add('svr', 0.1); add('tremor', 30); add('pupil', 0.6); } }
  if ((x = s('depre'))) { add('mood', x === 'mod' ? 45 : 80); if (x === 'sev') { add('rass', -0.3); add('metab', -5); } }
  if ((x = s('atdef'))) { const f = x === 'sev' ? 0.25 : 0.5; mul(M.sens, 'XAAT', f); mul(M.sens, 'IIAAT', f); }   // v65: la heparina actúa a través de la antitrombina
  // v1.0.0-rc.1: con la β-oxidación defectuosa, los metabolitos del valproato inhiben el ciclo de la urea a
  // concentraciones mucho más bajas: la hiperamonemia aparece en rango terapéutico y no solo en sobredosis. El factor 4
  // es calibración declarada; lo publicado es la dirección y el hecho de que basta el rango terapéutico.
  if (s('betaox')) mul(M.sens, 'VPAUREA', 4);
  if (s('g6pd')) mul(M.sens, 'METHBR', 0.15);       // v65: sin NADPH suficiente el azul de metileno no reduce la metahemoglobina
  if ((x = s('epi'))) { mul(M.sens, 'GABAI', 1.5); if (x === 'ctrl') add('seiz', -30); else { add('seiz', -60); add('rass', -3.5); add('hr', 0.3); add('svr', 0.2); add('lact', 4); add('temp', 0.8); add('tone', 60); add('rigid', 30); } }
  ['dolorA', 'dolorC'].forEach(id => { if (C[id]) M.pain.push({ loc: C[id].loc || 'lumbar', eva: C[id].eva != null ? +C[id].eva : 6, type: CB[id].pain }); });
  if ((x = s('distension'))) { if (x === 'leve') { add('motil', -0.2); add('nausea', 12); M.pain.push({ loc: 'abdomen', eva: 3, type: 'agudo' }); } else { add('motil', -0.5); add('nausea', 35); add('rr', 0.1); M.ka *= 0.6; M.pain.push({ loc: 'abdomen', eva: 6, type: 'agudo' }); } }
  if ((x = s('diarrea'))) { if (x === 'leve') { add('motil', 0.6); add('k', -0.3); M.F *= 0.9; } else { add('motil', 1.2); add('k', -0.8); add('na', -3); add('pre', -0.25); add('gfr', -0.3); add('hr', 0.2); add('hco3', -4) /* pérdida fecal de bicarbonato: acidosis de gap normal */; add('rr', 0.08); M.F *= 0.7; } }
  if ((x = s('constip'))) { if (x === 'leve') add('motil', -0.25); else { add('motil', -0.55); add('nausea', 20); M.pain.push({ loc: 'abdomen', eva: 4, type: 'agudo' }); } }
  /* Toxidromes (v10): el patrón clínico con que llega el paciente. Fuentes: TOXBASE/NPIS, Goldfrank's Toxicologic
     Emergencies 11ª ed. y las fichas de antídotos del HPM. El objetivo docente es reconocer el patrón y revertirlo
     con el antídoto; por eso cada síndrome mueve las constantes, las pupilas y los ruidos intestinales de forma característica. */
  if ((x = s('opdep'))) {
    // grado de tolerancia y ocupación μ a la que el paciente está adaptado (su basal, no un basal normal)
    const T = { act: 4, alta: 9, man: 5, priv: 4, privL: 5, abst: 1.4 }[x], ob = { act: 0.80, alta: 0.88, man: 0.82, priv: 0.80, privL: 0.82, abst: 0 }[x];
    // En los estados de privación la ocupación tónica deja de reponerse y decae con la vida media del opioide que
    // el paciente usaba, mientras la neuroadaptación se pierde más despacio. La abstinencia es la brecha entre las dos:
    // crece cuando la ocupación cae más rápido que la adaptación, y cede cuando la adaptación la alcanza. Esa diferencia
    // de ritmos es la que explica que la retirada de acción corta empiece en horas y ceda en días, y la de metadona
    // empiece al día siguiente y dure semanas (Kosten y Baxter, Am J Addict 2019).
    if (x === 'priv') M.opDecay = { occ: 7, adapt: 60 };
    if (x === 'privL') M.opDecay = { occ: 24, adapt: 190 };
    M.tolEff.MOR = tolEffects(T); M.tolGrade = T;
    if (ob > 0) { M.opBase = ob; M.txEnt.push({ T: 'MOR', e: 1, x: ob / (1 - ob), th: M.opDecay ? M.opDecay.occ : null });
      // su hipoventilación es crónica y está compensada: el riñón ya retuvo bicarbonato
      M.respTonic = (M.respTonic || 0) + ob * (M.tolEff.MOR.rr || 1) * 0.5; }
    // la hiperalgesia inducida por opioides sube el umbral de analgesia que se necesita
    if (x !== 'abst') M.pain.push({ loc: 'general', eva: x === 'alta' ? 4 : 3, type: 'cronico' });
    // comorbilidad frecuente en consumo inyectable; el estudiante puede quitarla si no corresponde
    if (x === 'alta') { M.hep *= 0.9; M.alb = Math.min(M.alb, 3.6); }
  }
  if ((x = s('txopio'))) { const f = x === 'sev' ? 1 : 0.45;
    M.txEnt.push({ T: 'MOR', e: 1, x: 9 * f }); M.chemo *= 1 - 0.7 * f; M.tox = 'opio'; }
  if ((x = s('txanti'))) { const f = x === 'sev' ? 1 : 0.5;
    M.txEnt.push({ T: 'M', e: -1, x: 9 * f });
    add('temp', 1.3 * f); add('percep', 60 * f); add('anx', 55 * f); add('rass', 1.3 * f); add('seiz', -20 * f); add('qt', 25 * f); M.tox = 'anti'; }
  if ((x = s('txcolin'))) { const f = x === 'sev' ? 1 : 0.45;
    // exceso de acetilcolina: muscarínico (lo revierte la atropina) y nicotínico (lo revierte la pralidoxima)
    M.txEnt.push({ T: 'M', e: 1, x: 9 * f }); M.txEnt.push({ T: 'NICOT', e: 1, x: 7 * f });
    // el descenso del umbral convulsivo es en su mayor parte colinérgico central, así que tiene que colgar de las
    // entidades muscarínica y nicotínica (y moverse con atropina y pralidoxima); solo una parte es efecto directo
    // del tóxico, que ningún antídoto revierte de inmediato
    add('seiz', -14 * f); add('rass', -1.4 * f); M.tox = 'colin'; }
  if ((x = s('txsimp'))) { const f = x === 'sev' ? 1 : 0.45;
    add('hr', 0.7 * f); add('svr', 0.5 * f); add('temp', 1.8 * f); add('pupil', 2.0 * f); add('rass', 2.2 * f); add('anx', 70 * f); add('tremor', 50 * f); add('arr', 25 * f); add('lact', 2.5 * f); add('myo', 35 * f); add('seiz', -25 * f); add('diur', 0.1 * f); M.tox = 'simp'; }
  if ((x = s('txsed'))) { const f = x === 'sev' ? 1 : 0.45;
    M.txEnt.push({ T: 'GABAA', e: 1, x: 9 * f }); M.chemo *= 1 - 0.4 * f; M.tox = 'sed'; }
  if ((x = s('txsero'))) { const f = x === 'sev' ? 1 : 0.45;
    add('sero', 70 * f); add('tone', 55 * f); add('tremor', 60 * f); add('temp', 1.9 * f); add('hr', 0.45 * f); add('svr', 0.25 * f); add('rass', 1.4 * f); add('pupil', 1.4 * f); add('motil', 0.5 * f); add('nausea', 35 * f); add('myo', 40 * f); M.tox = 'sero'; }
  if ((x = s('txpara'))) { // el paciente llega con la cascada ya en marcha: se siembra el estado del modelo de daño,
    // no los valores del monitor, para que la N-acetilcisteína actúe sobre la misma fisiología que en una ingesta simulada
    M.tox = 'para';
    if (x === 'riesgo') { add('nausea', 25); M.hx0 = { gsh: 0.28, nap: 45, t1: 0.02, nec: 0, fx: 1 }; }   // ingesta reciente: reserva ya consumida y bioactivación todavía en curso, daño aún no expresado
    else { add('nausea', 45); M.hep *= 0.45; M.hx0 = { gsh: 0.55, nap: 0, t1: 0.02, t2: 0.06, t3: 0.10, nec: 0.55, fx: 0.42, alt: 3600 }; } }
  if ((x = s('txmethb'))) { const f = x === 'sev' ? 1 : 0.5;
    add('methb', x === 'sev' ? 38 : 24); add('rass', -0.8 * f); add('hr', 0.3 * f); add('rr', 0.3 * f); add('lact', 1.5 * f); M.tox = 'methb'; }
  // fase II y glutatión según antecedentes (v10)
  if (pt.UGT1A1 === 'PM') add('bi', 1.0); else if (pt.UGT1A1 === 'IM') add('bi', 0.3);   // Gilbert: hiperbilirrubinemia indirecta leve
  if ((x = s('cirr'))) { if (x === 'B') M.gsh *= 0.8; if (x === 'C') { M.gsh *= 0.6; m2('SULT1A1', 0.8); } }
  if ((x = s('hepa'))) M.gsh *= x === 'leve' ? 0.8 : 0.5;
  if ((x = s('sepsis'))) { M.gsh *= x === 'sep' ? 0.85 : 0.7; if (x !== 'sep') ['UGT1A1', 'UGT2B7', 'UGT1A9', 'SULT1A1'].forEach(k => m2(k, 0.8)); }
  if ((x = s('hipo')) && x !== 'comp') ['UGT1A1', 'UGT2B7', 'UGT1A9'].forEach(k => m2(k, 0.8));
  if ((x = s('hiper')) && x !== 'comp') ['UGT1A1', 'UGT2B7', 'UGT1A9'].forEach(k => m2(k, 1.2));
  if ((x = s('desnut'))) { add('bunUp', x === 'mod' ? 8 : 18); M.gsh *= x === 'mod' ? 0.7 : 0.45; m2('SULT1A1', x === 'mod' ? 0.85 : 0.6); M.alb = Math.min(M.alb, x === 'mod' ? 3.2 : 2.5); M.hep *= x === 'mod' ? 0.95 : 0.85; if (x !== 'mod') { add('glu', -10); add('k', -0.3); add('mg', -0.2); } }
  if ((x = s('hipoterm'))) {   // Tortorici 2007: −7 % a −22 % del aclaramiento por citocromo por grado bajo 37 °C; el motor usa el punto medio
    const T = { leve: 35, mod: 33, sev: 30 }[x] || 33, dT = 37 - T, fCyp = Math.pow(1 - 0.145, dT);
    const cy = {}; ['CYP3A4', 'CYP2D6', 'CYP2C9', 'CYP2C19', 'CYP2E1', 'CYP2B6', 'CYP1A2'].forEach(k => (cy[k] = fCyp * ((M.cyp && M.cyp[k]) || 1)));
    M.cyp = Object.assign(M.cyp || {}, cy);
    add('temp', T - 36.8); add('hr', -0.12 * dT);
    // La filtración glomerular también baja con la temperatura, por menor gasto cardíaco y vasoconstricción renal. La
    // revisión citada no da una magnitud para la vía renal, así que este factor es calibración declarada: −6 % por grado,
    // que a 33 °C deja la filtración en 0,78 y a 30 °C en 0,61 de la normal.
    clMul *= Math.pow(1 - 0.06, dT);
    // A 30 °C aparecen la bradicardia marcada y el riesgo de fibrilación ventricular por frío, y la conciencia se deprime.
    if (x === 'sev') { add('arr', 25); add('rass', -2); add('rr', -0.2); }
  }
  if ((x = s('oh'))) { if (x === 'cron') { M.gsh *= 0.6; M.cyp = Object.assign(M.cyp || {}, { CYP2E1: 2.2 * ((M.cyp && M.cyp.CYP2E1) || 1) }); add('alt', 25); add('alp', 20); mul(M.sens, 'NAPQI', 1.3); } }
  if (pt.age === 'mayor') ['UGT1A1', 'UGT2B7', 'UGT1A9', 'SULT1A1'].forEach(k => m2(k, 0.9));
  if (pt.age === 'emb') { const f = { 1: 0.3, 2: 0.7, 3: 1 }[pt.trim || 3] || 1; m2('UGT1A9', 1 + 1.0 * f); m2('UGT2B7', 1 + 0.4 * f); m2('UGT1A1', 1 + 0.3 * f); }
  if (pt.age === 'emb') { const f = { 1: 0.3, 2: 0.7, 3: 1 }[pt.trim || 3] || 1;
    const tri = pt.trim || 3;
    add('alp', 110 * f); M.vdHyd *= 1 + 0.3 * f; M.vdLip *= 1 + 0.2 * f; clMul *= 1 + 0.4 * f; add('hr', 0.15 * f); add('svr', -0.2 * f); add('pre', 0.2 * f); add('vt', 0.3 * f);
    // v1.0.0-rc.1: el aumento del gasto cardíaco del embarazo va al útero, al riñón y a la piel, no a músculo y grasa
    // en proporción, y el flujo hepático sube poco (Abduljalil et al., Clin Pharmacokinet 2012). Sin esto, el motor
    // escalaba todos los flujos con el gasto y la depuración del midazolam subía un 61 % cuando el dato enzimático
    // publicado es del 35 % al 38 %.
    M.qper = 0.2;
    // v1.0.0-rc.1: caída de la albúmina por hemodilución, que la procedencia del embarazo declaraba y el modelo no aplicaba.
    // La base de parámetros de Abduljalil et al., Clin Pharmacokinet 2012 (doi 10.2165/11597440-000000000-00000) recoge la
    // caída de la unión a proteínas con la edad gestacional; la magnitud (hasta 3,2 g/dL en el tercer trimestre) es
    // calibración coherente con la expansión del volumen plasmático que el propio modelo ya aplica.
    M.alb = Math.min(M.alb, 4.0 - 0.8 * f);
    // Actividad enzimática por trimestre, con los valores medidos por Tracy et al., Am J Obstet Gynecol 2005
    // (doi 10.1016/j.ajog.2004.08.030) en 25 embarazadas a las 14–18, 24–28 y 36–40 semanas, con dextrometorfano y
    // cafeína: CYP3A +35 %, +35 % y +38 %; CYP2D6 +25,6 %, +34,8 % y +47,8 %; CYP1A2 −32,8 %, −48,1 % y −65,2 %.
    // La inducción del CYP3A ya está completa en el primer trimestre, no es gradual. El CYP2C9 (+20 %) y el CYP2C19
    // (−30 %) siguen siendo calibración: no se encontró una magnitud medida que citar para ellos.
    M.cyp = Object.assign(M.cyp || {}, {
      CYP3A4: { 1: 1.35, 2: 1.35, 3: 1.38 }[tri],
      CYP2D6: { 1: 1.256, 2: 1.348, 3: 1.478 }[tri],
      CYP1A2: { 1: 0.672, 2: 0.519, 3: 0.348 }[tri],
      CYP2C9: 1 + 0.2 * f, CYP2C19: 1 - 0.3 * f }); }
  if ((x = s('embarazo'))) {
    if (x === 'hpp') { add('pre', -0.4); add('hr', 0.45); add('svr', 0.15); add('lact', 1.5); add('plt', -25); add('inr', 0.4); add('anx', 50); add('uterus', -50); }
    if (x === 'parto') { add('uterus', 60); add('anx', 30); M.pain.push({ loc: 'abdomen', eva: 8, type: 'agudo' }); }
    if (x === 'pe') { add('svr', 0.95); add('seiz', -35); add('plt', -20); add('pltc', -165) /* ACOG: plaquetas < 100 000/µL es criterio de gravedad */; clMul *= 0.6; add('alt', 60); add('bi', 0.6); M.pc += 0.2; M.pain.push({ loc: 'cabeza', eva: 6, type: 'agudo' }); } }
  if ((x = s('sepsis'))) { if (x === 'sep') { add('bd', 0.4); add('bi', 0.2); add('alp', 40); add('svr', -0.35); add('hr', 0.35); add('temp', 1.6); add('lact', 1.2); add('infl', 80); add('rr', 0.4); add('gfr', -0.15); add('metab', 20); M.vdHyd *= 1.25; add('pltc', -100) /* SOFA: < 150 ×10⁹/L es 1 punto de coagulación */; mul(M.sens, 'A1+', 0.8); } else { add('bd', 1.5); add('bi', 0.5); add('alp', 90); add('svr', -0.68); add('pre', -0.12); mul(M.sens, 'A1+', 0.45); add('hr', 0.55); add('temp', 1.4); add('lact', 4); add('infl', 100); add('rr', 0.6); add('gfr', -0.5); add('metab', 25); add('rass', -1); M.qh *= 0.6; M.hep *= 0.8; M.vdHyd *= 1.6; add('pltc', -160) /* SOFA: < 100 ×10⁹/L son 2 puntos */; clMul *= 0.6; } }
  M.clcr = clamp(M.clcr * clMul, 3, 200);
  /* v59: el volumen sistólico basal sale del gasto cardíaco de la composición corporal (el mismo que usa la
     farmacocinética: 5,6 L/min a 70 kg, alométrico con exponente 0,75) dividido por la frecuencia basal. Antes era
     fijo (72 mL en el adulto, 45 mL en el niño): el monitor mostraba 5,2 L/min a cualquier adulto, del de 40 kg al de
     180 kg, y 5,9 L/min a un lactante de 5 kg cuyo gasto real es 0,8. La presión de pulso y la resistencia siguen
     siendo relativas al propio paciente, así que la presión arterial no cambia. */
  M.SV0 = (M.qcoAge || 1) * bodyComp(pt).co / 60 * 1000 / M.HR0;
  return M;
}
const _baseCache = {};
function baselineV(pt) {
  // v58: la clave incluía el GRUPO de edad pero no la edad, ni sexo, talla o contextura: al cambiar un lactante por un
  // escolar del mismo peso la frecuencia basal no cambiaba, y la creatinina basal no seguía a la edad ni al sexo.
  const key = JSON.stringify([pt.age, pt.yrs, pt.sex, pt.h, pt.build, pt.emb, pt.trim, pt.clcr, pt.glu0, pt.w, pt.conds, pt.UGT1A1, pt.GSH, pt.ecc]);
  if (_baseCache[key]) return _baseCache[key];
  const M = patientModel0(pt); const d = {}; DRIVES.forEach(k => (d[k] = M.d[k] || 0));
  const z = {}; DRIVES.forEach(k => (z[k] = 0));
  // el basal incluye la ocupación de receptores de origen tóxico (el paciente ya llega con el toxidrome)
  const a = {};
  (M.txEnt || []).forEach(o => { const net = o.e * o.x / (1 + o.x); a[o.T] = clamp((a[o.T] || 0) + net, -1, 1); });
  for (const T in a) {
    const m = a[T] > 0 ? TG[T].up : TG[T].dn; if (!m) continue;
    const sensT = (M.sens[T] || 1) * (M.sens[T + (a[T] > 0 ? '+' : '-')] || 1);
    // el basal del paciente adaptado no incluye el efecto del que ya está tolerante: no obtiene analgesia de su
    // propio consumo, pero sí sigue miótico y constipado, porque a eso no se desarrolla tolerancia
    const adN = T === 'MOR' && M.opBase > 0.02 ? M.opBase : 0;
    for (const q in m) d[q] = (d[q] || 0) + targetDrive(M, T, q, m[q], a[T], sensT, adN);
  }
  z.gshPct = ((M.hx0 && M.hx0.gsh != null ? M.hx0.gsh : M.gsh) || 1) * 100;
  // si el paciente llega con la cascada en marcha, el basal ya refleja el daño sembrado
  if (M.hx0) { const h0 = hepToxDrives({ on: true, alt: M.hx0.alt || 0, nec: M.hx0.nec || 0, fx: M.hx0.fx != null ? M.hx0.fx : 1 });
    if (h0) for (const q in h0) d[q] = (d[q] || 0) + h0[q]; }
  const v = physio(d, a, pt, M, z);
  return (_baseCache[key] = v);
}

/* distribución tisular (coeficientes aparentes tejido/plasma, docentes) */
const BBB = { paracetamol: 0.8, ibuprofeno: 0.3, aas: 0.2, tramadol: 0.9, morfina: 0.5, fentanilo: 1.1, atorvastatina: 0.1, enalapril: 0.05, losartan: 0.05, amlodipino: 0.2, furosemida: 0.05, bisoprolol: 0.3, noradrenalina: 0, adrenalina: 0, enoxaparina: 0, heparina: 0, apixaban: 0.05, rivaroxaban: 0.05, acenocumarol: 0.1, metformina: 0.05, insulina: 0.05, levotiroxina: 0.3, prednisona: 0.4, hidrocortisona: 0.4, kcl: 0.1, mgso4: 0.2, cagluc: 0.1, amoxicilina: 0.05, amoxiclav: 0.05, ceftriaxona: 0.1, azitromicina: 0.05, tld: 0.1, salbutamol: 0.1, budesonida: 0.2, omeprazol: 0.1, ondansetron: 0.4, midazolam: 1.1, diazepam: 1.1, propofol: 1.2, dexmedetomidina: 0.9, sertralina: 1, escitalopram: 1, fluoxetina: 1, amitriptilina: 1, quetiapina: 1, haloperidol: 1, psilocibina: 0.8, oxitocina: 0.05,
  sevoflurano: 1.6, desflurano: 1.5, isoflurano: 1.7 };
function kpOf(D) {
  const p = normPath(D.path); let ren = (p.renal || 0) + (p.OCT2 || 0); let hep = 1 - ren - (p.plasma || 0) - (p.NET || 0);
  const vd = D.vd;
  const k = { vasos: 1, snc: BBB[D.id] != null ? BBB[D.id] : 0.2, higado: 0.8 + 1.2 * hep, rinones: 0.6 + 1.6 * ren, pulmones: 0.5 + 0.5 * Math.min(1, vd / 2), corazon: 0.5 + 0.5 * Math.min(1, vd / 3), musculo: 0.3 + 0.7 * Math.min(1, vd / 3) };
  if (D.id === 'azitromicina') k.pulmones = 3;
  if (D.id === 'ceftriaxona') k.higado *= 1.5;
  if (D.id === 'oxitocina') k.utero = 2;
  if (D.id === 'mgso4') k.utero = 1;
  return k;
}
function tissueLevels(sim, idx) {
  const out = {};
  const push = (o, di, l, c) => { if (l < 0.02) return; const a = out[o] || (out[o] = []); const e = a.find(x => x.di === di); if (e) { e.l = Math.max(e.l, Math.min(1, l)); if (c != null) e.c = c; } else a.push({ di, l: Math.min(1, l), c }); };
  sim.comps.forEach(c => {
    if (c.def.hidden || c.lead === false) return;   // un fármaco, todas sus líneas
    const C = c.Ct || c.C, TC = c.TCt || c.TC;
    if (c.kind === 'l') { push('pulmones', c.di, C[idx] / c.cref); return; }
    if (c.pb) {
      const ref = (c.D._cmax ? c.D._cmax[0] : c.cref);
      push('vasos', c.di, C[idx] / ref, C[idx]);
      c.pb.tis.forEach(tt => { const v = TC[tt.id][idx]; push(tt.id, c.di, v / (ref * c.pb.Kmax) * 1.4, v); });
      if (c.Gr) { const D = c.D; let amt = 0, gr = 0; for (const m of (c.grp || [c])) { amt += m.it.dose * (D.amt || 1) * (m.fafg || 1); gr += m.Gr[idx]; } const g = amt > 0 ? gr / amt : 0; push('lumen', c.di, g); }
      return;
    }
    const rel = C[idx] / c.cref; const kp = kpOf(c.D);
    for (const o in kp) push(o, c.di, rel * kp[o] / 1.6);
  });
  return out;
}
/* ===================== REGLAS FÁRMACO–ENFERMEDAD ===================== */
const DIS = [
  /* Toxidromes: antídoto indicado, ausencia de antídoto y contraindicaciones clásicas.
     Referencias: TOXBASE/NPIS, Goldfrank's Toxicologic Emergencies 11ª ed., IPCS/INTOX y la base de antídotos del HPM. */
  c => { const st = c.cond('txopio'); if (!st) return null; const a = c.ids('naloxona');
    if (!a.length) return { sev: st === 'sev' ? 'grave' : 'moderada', title: 'Toxidrome opioide sin antídoto', drugs: [], body: 'Coma, bradipnea y miosis puntiforme. El antídoto es naloxona 0,4–2 mg IV, repetible cada 2–3 min hasta 10 mg; en dependientes se titula desde 0,04 mg para no precipitar abstinencia. Primero asegurar vía aérea y ventilación.' };
    return { sev: 'info', title: 'Naloxona indicada: vigilar la recurrencia', drugs: a, body: 'La t½ de la naloxona (30–81 min) es menor que la de la mayoría de los opioides: tras la respuesta inicial puede reaparecer la depresión respiratoria. Si el opioide es de acción prolongada o de liberación retardada, se mantiene infusión a ≈ 60 % de la dosis que logró la respuesta, por hora, y observación prolongada.' }; },
  c => { const st = c.cond('txcolin'); if (!st) return null; const at = c.ids('atropina'), pr = c.ids('pralidoxima');
    if (!at.length) return { sev: st === 'sev' ? 'grave' : 'moderada', title: 'Toxidrome colinérgico sin atropina', drugs: [], body: 'Miosis, broncorrea, bradicardia e hipermotilidad. La atropina es la prioridad: 1–3 mg IV duplicando la dosis cada 3–5 min hasta secar las secreciones bronquiales (no hasta corregir la frecuencia cardíaca ni las pupilas). Pueden requerirse decenas de miligramos.' };
    if (!pr.length) return { sev: 'moderada', title: 'Atropina sin pralidoxima: queda el componente nicotínico', drugs: at, body: 'La atropina revierte solo lo muscarínico. Las fasciculaciones, la debilidad y la parálisis de los músculos respiratorios son nicotínicas y requieren pralidoxima 1–2 g en 100 mL de SF en 15–30 min, administrada antes del envejecimiento del enlace con la colinesterasa y siempre junto con atropina.' };
    return null; },
  (c, v) => { const st = c.cond('txanti'); if (!st) return null; const f = c.ids('fisostigmina'); v = v || {};
    if (f.length && (v.qrs || 90) > 110) return { sev: 'grave', title: 'Fisostigmina con QRS ancho', drugs: f, body: 'Un QRS > 100–110 ms sugiere bloqueo de canales de sodio (tricíclicos u otros). En ese contexto la fisostigmina se asocia a asistolia y convulsiones: está contraindicada. Tratar con bicarbonato de sodio y medidas de soporte.' };
    if (!f.length) return { sev: 'info', title: 'Toxidrome anticolinérgico', drugs: [], body: 'Delirio agitado, midriasis, piel seca y caliente, retención urinaria e íleo. El manejo de base son benzodiacepinas y enfriamiento. La fisostigmina (2 mg IV a ≤ 0,5 mg/min) se reserva para el delirio grave sin bloqueo de canales de sodio, con QRS normal y atropina disponible.' };
    return null; },
  c => { const st = c.cond('txsed'); if (!st) return null; const f = c.ids('flumazenil');
    if (!f.length) return { sev: 'info', title: 'Toxidrome sedante-hipnótico', drugs: [], body: 'Depresión de conciencia con pupilas normales, que es la clave que lo distingue del toxidrome opioide. El tratamiento es de soporte. El flumazenil no se usa de rutina: se reserva para una sedación iatrogénica conocida, sin uso crónico de benzodiacepinas, sin epilepsia y sin coingesta de tricíclicos.' };
    return { sev: 'moderada', title: 'Flumazenil: riesgo de convulsiones y resedación', drugs: f, body: 'Al retirar el tono GABAérgico puede desencadenar convulsiones, sobre todo si hay uso crónico de benzodiacepinas, epilepsia o coingesta de proconvulsivantes como los tricíclicos. Además su t½ (41–79 min) es menor que la de casi todas las benzodiacepinas: vigilar resedación.' }; },
  c => { const st = c.cond('txpara'); if (!st) return null; const a = c.ids('nac');
    if (!a.length) return { sev: 'grave', title: 'Sobredosis de paracetamol sin N-acetilcisteína', drugs: [], body: st === 'riesgo' ? 'La fase precoz es asintomática o solo con náuseas: no esperar a que aparezca el daño. La N-acetilcisteína es casi completamente eficaz si se inicia antes de las 8 h de la ingesta (300 mg/kg en total, protocolo de 3 bolsas).' : 'Hepatotoxicidad establecida con transaminasas e INR en ascenso. La N-acetilcisteína sigue indicada aunque hayan pasado más de 24 h, porque reduce la mortalidad incluso con daño ya instalado. Evaluar criterios de trasplante (King\'s College).' };
    return { sev: 'info', title: 'N-acetilcisteína en curso', drugs: a, body: 'Protocolo de 3 bolsas: 150 mg/kg en 60 min, 50 mg/kg en 4 h y 100 mg/kg en 16 h. Las reacciones anafilactoides de la primera hora se manejan enlenteciendo la infusión, no suspendiéndola. Peso máximo de cálculo 100 kg.' }; },
  c => { const st = c.cond('txmethb'); if (!st) return null; const a = c.ids('azulmet'); const ssri = c.ids('sertralina', 'escitalopram', 'fluoxetina');
    if (a.length && ssri.length) return { sev: 'moderada', title: 'Azul de metileno + ISRS', drugs: uniq([...a, ...ssri]), body: 'El azul de metileno es un inhibidor potente de la MAO: asociado a un ISRS puede desencadenar un síndrome serotoninérgico. Valorar el balance riesgo-beneficio y vigilar clonus, rigidez e hipertermia.' };
    if (!a.length) return { sev: st === 'sev' ? 'grave' : 'moderada', title: 'Metahemoglobinemia sin antídoto', drugs: [], body: 'La SpO₂ se estanca en torno a 85 % y no mejora con oxígeno, con cianosis que no responde. Con MetHb > 20–30 % o hipoxia tisular: azul de metileno 1 mg/kg IV en 5–30 min. Ineficaz y potencialmente hemolítico si hay déficit de G6PD.' };
    return null; },
  c => { const st = c.cond('txsero'); if (!st) return null; const d = uniq([...c.ids('sertralina', 'escitalopram', 'fluoxetina', 'tramadol', 'ondansetron', 'amitriptilina'), ...c.ids('azulmet')]);
    return { sev: st === 'sev' ? 'grave' : 'moderada', title: 'Síndrome serotoninérgico', drugs: d, body: 'Tríada de alteración del estado mental, hiperactividad autonómica y anomalías neuromusculares de predominio en extremidades inferiores (clonus, hiperreflexia). No tiene antídoto: retirar todos los agentes serotoninérgicos, sedar con benzodiacepinas y enfriar. En casos graves se usa ciproheptadina (antagonista 5-HT2A). La hipertermia con rigidez requiere relajación y, si es preciso, intubación; los antipiréticos no sirven.' }; },
  c => { const st = c.cond('txsimp'); if (!st) return null; const b = c.ids('bisoprolol');
    if (b.length) return { sev: 'grave', title: 'Simpaticomimético + β-bloqueador: estimulación α sin oposición', drugs: b, body: 'Bloquear β con la vía α activa deja vasoconstricción sin oposición, con riesgo de crisis hipertensiva e isquemia coronaria. El tratamiento de base son benzodiacepinas; si se requiere control vascular, usar vasodilatadores (nitroglicerina, fentolamina).' };
    return { sev: st === 'sev' ? 'grave' : 'moderada', title: 'Toxidrome simpaticomimético', drugs: [], body: 'Agitación, taquicardia, hipertensión, midriasis, diaforesis e hipertermia (a diferencia del anticolinérgico, aquí la piel está húmeda). Sin antídoto específico: benzodiacepinas a dosis altas, hidratación y enfriamiento activo. Vigilar rabdomiólisis (CK) y acidosis.' }; },
  c => { const st = c.cond('asma'); const b = c.ids('bisoprolol'); if (!st || !b.length) return null; return { sev: st === 'crisis' ? 'grave' : 'moderada', title: 'Asma + β-bloqueador', drugs: b, body: 'Aunque el bisoprolol es cardioselectivo, el bloqueo β2 residual puede precipitar broncoespasmo y reducir la respuesta al salbutamol; en crisis asmática está contraindicado. El modelo amplifica ×3–4 el efecto del bloqueo β2 sobre el calibre bronquial.' }; },
  c => { const st = c.cond('asma') || c.cond('rinitis'); const d = c.ids('ibuprofeno', 'aas'); if (!st || !d.length) return null; return { sev: 'moderada', title: 'Asma/rinitis + AINE: enfermedad respiratoria exacerbada por AINE', drugs: d, body: 'En 7–15 % de los asmáticos adultos (más con pólipos nasales) la inhibición de COX-1 desvía el ácido araquidónico hacia leucotrienos y desencadena broncoespasmo. Preferir paracetamol a dosis moderadas.' }; },
  c => { const st = c.cond('epoc'); const d = uniq([...c.on('MOR', 1, 0.1), ...c.on('GABAA', 1, 0.1)]); if (!st || !d.length) return null; return { sev: st === 'exa' ? 'grave' : 'moderada', title: 'EPOC + opioide/sedante: riesgo de hipercapnia', drugs: d, body: 'El paciente con EPOC tiene menor respuesta ventilatoria al CO₂ y menos reserva: opioides y benzodiacepinas producen retención de CO₂ y narcosis con dosis menores. Titular con capnografía o gasometría.' }; },
  c => { const st = c.cond('icfer') || c.cond('icfep'); const d = c.ids('ibuprofeno', 'aas').filter(di => c.reg[di].dose >= 300 || c.reg[di].id === 'ibuprofeno'); if (!st || !d.length) return null; return { sev: 'grave', title: 'Insuficiencia cardíaca + AINE', drugs: d, body: 'Los AINE retienen sodio y agua, antagonizan diuréticos e IECA y duplican el riesgo de hospitalización por descompensación. Evitar.' }; },
  c => { const st = c.cond('icfer'); const d = uniq([...c.ids('propofol'), ...c.on('B1', -1, 0.2)]); if (!st || !d.length) return null; return { sev: st === 'desc' ? 'grave' : 'moderada', title: 'IC con FEVI reducida + inotrópico negativo', drugs: d, body: st === 'desc' ? 'En descompensación aguda no se inicia ni se aumenta el β-bloqueador, y el propofol puede precipitar shock cardiogénico. El modelo amplifica ×2 los efectos inotrópicos negativos.' : 'El bisoprolol mejora la sobrevida en ICFEr compensada si se titula lentamente; el propofol reduce la contractilidad y la precarga.' }; },
  c => { const st = c.cond('icfer') || c.cond('icfep') || c.cond('edema'); const d = c.on('GR', 1, 0.2); if (!st || !d.length) return null; return { sev: 'leve', title: 'Retención hídrica por corticoides', drugs: d, body: 'La actividad mineralocorticoide (marcada con hidrocortisona) favorece la retención de sodio y la congestión.' }; },
  c => { const st = c.cond('hta'); if (!st) return null; const d = c.ids('ibuprofeno'); const v = c.ids('noradrenalina', 'adrenalina'); if (st === 'crisis' && v.length) return { sev: 'grave', title: 'Crisis hipertensiva + vasopresor', drugs: v, body: 'El agonismo α1 agrava la poscarga y el daño de órgano blanco. Suspender y tratar la crisis con antihipertensivo parenteral titulable.' }; if (d.length) return { sev: 'moderada', title: 'Hipertensión + AINE', drugs: d, body: 'Los AINE elevan la PA en promedio 3–6 mmHg y reducen la eficacia de IECA, ARA-II y diuréticos.' }; return null; },
  c => { const st = c.cond('fa'); if (!st) return null; const d = uniq([...c.on('B1', 1, 0.15), ...c.on('B2', 1, 0.3)]).filter(di => ['salbutamol', 'adrenalina', 'noradrenalina', 'levotiroxina'].includes(c.reg[di].id)); if (d.length) return { sev: 'moderada', title: 'Fibrilación auricular + simpaticomimético', drugs: d, body: 'La estimulación β aumenta la conducción por el nodo AV y la respuesta ventricular.' }; if (!c.on('FXA', -1).length && !c.on('VKOR', -1).length && !c.on('XAAT', 1).length && !c.on('IIAAT', 1).length) return { sev: 'info', title: 'Fibrilación auricular sin anticoagulación en el régimen', drugs: [], body: 'Evaluar CHA₂DS₂-VASc y HAS-BLED: la mayoría de los pacientes con FA no valvular requiere anticoagulación oral.' }; return null; },
  c => { if (!c.cond('qtl')) return null; const d = c.on('HERG', -1, 0.03); if (!d.length) return null; return { sev: 'grave', title: 'QT largo de base + fármaco que bloquea hERG', drugs: d, body: 'Con QTc basal prolongado cualquier bloqueador de IKr puede precipitar torsades de pointes. Evitar si existe alternativa, ECG seriado y K⁺/Mg²⁺ en rango alto normal.' }; },
  c => { if (!c.cond('bradi')) return null; const d = uniq([...c.on('B1', -1, 0.1), ...c.on('A2', 1, 0.1)]); if (!d.length) return null; return { sev: 'grave', title: 'Bradiarritmia + cronotrópico negativo', drugs: d, body: 'β-bloqueo y agonismo α2 pueden llevar a bloqueo AV de alto grado o asistolia en un nodo enfermo.' }; },
  c => { const st = c.cond('iam'); if (!st) return null; const n = c.ids('ibuprofeno'); const s = c.ids('adrenalina', 'salbutamol'); if (n.length) return { sev: 'grave', title: 'Cardiopatía isquémica + AINE', drugs: n, body: 'Los AINE aumentan eventos trombóticos y la mortalidad post-IAM, y el ibuprofeno interfiere con la AAS.' }; if (s.length && st === 'agudo') return { sev: 'moderada', title: 'IAM agudo + agonista β', drugs: s, body: 'Aumenta la demanda miocárdica de O₂ y el riesgo arrítmico. El modelo amplifica ×2 el efecto proarrítmico.' }; return null; },
  c => { if (!(c.cond('dm1') || c.cond('dm2'))) return null; const d = c.on('GR', 1, 0.2); if (!d.length) return null; return { sev: 'moderada', title: 'Diabetes + corticoide sistémico', drugs: d, body: 'Hiperglucemia de predominio vespertino por gluconeogénesis y resistencia a la insulina. Ajustar el esquema con insulina NPH matinal o correcciones.' }; },
  c => { const st = c.cond('hiper'); if (!st) return null; const l = c.ids('levotiroxina'); const v = c.ids('adrenalina', 'salbutamol'); const a = c.ids('acenocumarol'); if (l.length) return { sev: 'grave', title: 'Hipertiroidismo + levotiroxina', drugs: l, body: 'Aporte de hormona tiroidea en un paciente con exceso: agrava taquicardia, arritmias y catabolismo.' }; if (a.length) return { sev: 'moderada', title: 'Hipertiroidismo potencia al antagonista de vitamina K', drugs: a, body: 'El catabolismo acelerado de los factores de coagulación aumenta la respuesta del INR; el modelo la amplifica ×1,4.' }; if (v.length) return { sev: 'moderada', title: 'Hipertiroidismo + agonista β', drugs: v, body: 'Sensibilidad adrenérgica aumentada: taquicardia y arritmias.' }; return null; },
  c => { if (c.cond('hipo') !== 'mix') return null; const d = uniq([...c.on('MOR', 1, 0.05), ...c.on('GABAA', 1, 0.05), ...c.on('A2', 1, 0.05)]); if (!d.length) return null; return { sev: 'grave', title: 'Mixedema + depresor del SNC', drugs: d, body: 'Metabolismo hepático reducido y mayor sensibilidad central: riesgo de coma mixedematoso e hipoventilación. El modelo amplifica ×1,6 los efectos de opioides y GABAérgicos.' }; },
  c => { const r = c.cond('ira') || c.cond('erc'); if (!r) return null; const sevRen = c.M.clcr < 30; const out = []; const n = c.ids('ibuprofeno'); if (n.length) out.push({ sev: 'grave', title: 'Enfermedad renal + AINE', drugs: n, body: 'Los AINE reducen el flujo renal dependiente de prostaglandinas y pueden precipitar o agravar la lesión renal e hiperkalemia.' });
    const k = c.ids('kcl'); if (k.length && sevRen) out.push({ sev: 'grave', title: `Aporte de potasio con ClCr ${Math.round(c.M.clcr)} mL/min`, drugs: k, body: 'La excreción renal de K⁺ está limitada; reponer con dosis menores y control seriado.' });
    const m = c.ids('morfina'); if (m.length && sevRen) out.push({ sev: 'moderada', title: 'Morfina en insuficiencia renal: acumulación de M6G', drugs: m, body: 'El M6G (agonista μ) se acumula y prolonga la sedación y la depresión respiratoria. Preferir fentanilo o reducir dosis y alargar el intervalo.' });
    const t = c.ids('tramadol'); if (t.length && sevRen) out.push({ sev: 'moderada', title: 'Tramadol con ClCr < 30 mL/min', drugs: t, body: 'Aumentar el intervalo a cada 12 h (máx. 200 mg/día); el tramadol y M1 se acumulan.' });
    return out; },
  c => { const h = c.cond('hepa') || c.cond('cirr'); if (!h) return null; const sev = c.cond('hepa') === 'grave' || c.cond('cirr') === 'C'; const out = [];
    const dd = c.dosisDia('paracetamol'), p = dd > 2000 ? c.ids('paracetamol') : []; if (p.length) out.push({ sev: sev ? 'grave' : 'moderada', title: `Hepatopatía + paracetamol ${fmtN(dd / 1000)} g/día (> 2 g/día)`, drugs: p, body: `Menor reserva de glutatión y capacidad de conjugación: limitar a 2 g/día. El modelo aumenta la sensibilidad a NAPQI.${p.length > 1 ? ` La dosis diaria se suma entre las ${p.length} líneas de paracetamol del régimen.` : ''}` });
    const s = uniq([...c.on('GABAA', 1, 0.05), ...c.on('MOR', 1, 0.05)]); if (s.length && (sev || c.cond('cirr') === 'B')) out.push({ sev: 'grave', title: 'Hepatopatía avanzada + benzodiacepina/opioide: encefalopatía', drugs: s, body: 'Aclaramiento reducido y mayor sensibilidad del SNC (↑ tono GABAérgico endógeno): pueden precipitar encefalopatía hepática. Evitar; si es imprescindible, dosis mínimas.' });
    const n = c.ids('ibuprofeno'); if (n.length && c.cond('cirr')) out.push({ sev: 'grave', title: 'Cirrosis + AINE', drugs: n, body: 'Riesgo de síndrome hepatorrenal, retención de sodio (ascitis) y sangrado variceal.' });
    const a = c.ids('atorvastatina'); if (a.length && c.cond('hepa')) out.push({ sev: 'grave', title: 'Hepatopatía activa + estatina', drugs: a, body: 'Contraindicada en enfermedad hepática activa o elevación persistente de transaminasas.' });
    const m = c.ids('metformina'); if (m.length && sev) out.push({ sev: 'moderada', title: 'Hepatopatía grave + metformina', drugs: m, body: 'Menor depuración hepática de lactato: riesgo de acidosis láctica.' });
    return out; },
  c => { const st = c.cond('epi'); if (!st) return null; const t = c.ids('tramadol'); const o = uniq([...c.on('PROCONV', 1, 0.02), ...c.ids('amitriptilina', 'quetiapina', 'haloperidol')]).filter(di => c.reg[di].id !== 'tramadol'); const out = [];
    if (t.length) out.push({ sev: 'grave', title: 'Epilepsia + tramadol', drugs: t, body: 'El tramadol reduce el umbral convulsivo (inhibición de recaptación de 5-HT/NA y efecto propio); evitar en epilepsia.' });
    if (o.length) out.push({ sev: 'moderada', title: 'Epilepsia + fármaco que reduce el umbral convulsivo', drugs: o, body: 'Tricíclicos y antipsicóticos reducen el umbral de forma dosis-dependiente.' });
    if (st === 'crisis' && !c.on('GABAA', 1, 0.2).length) out.push({ sev: 'grave', title: 'Crisis convulsiva sin benzodiacepina', drugs: [], body: 'Primera línea: midazolam o lorazepam (o diazepam) dentro de los primeros 5 minutos.' });
    return out; },
  c => { const st = c.cond('alergia'); if (!st) return null; const al = (c.pt.conds.alergia.allergen) || 'blac'; const out = [];
    if (al === 'blac') { const b = c.ids('amoxicilina', 'amoxiclav'); const ce = c.ids('ceftriaxona'); if (b.length) out.push({ sev: 'grave', title: 'Alergia severa a β-lactámicos + penicilina', drugs: b, body: 'Contraindicada. Elegir un antibiótico de otra familia.' }); if (ce.length) out.push({ sev: 'moderada', title: 'Alergia a β-lactámicos + cefalosporina de 3ª generación', drugs: ce, body: 'La reactividad cruzada con cefalosporinas de 3ª generación es baja (≈1–2 %, depende de la cadena lateral R1), pero tras anafilaxia se prefiere otra familia o una prueba de provocación supervisada.' }); }
    if (al === 'aine') { const n = c.ids('ibuprofeno', 'aas'); if (n.length) out.push({ sev: 'grave', title: 'Alergia a AINE + AINE/AAS', drugs: n, body: 'Contraindicado; la reactividad cruzada entre inhibidores de COX-1 es alta.' }); }
    if (al === 'opio') { const o = c.on('MOR', 1, 0.05); if (o.length) out.push({ sev: 'moderada', title: 'Antecedente de reacción a opioides', drugs: o, body: 'Distinguir liberación de histamina (morfina, prurito, urticaria) de alergia verdadera; el fentanilo libera poca histamina.' }); }
    if (st === 'ana') { const b = c.on('B1', -1, 0.2); if (b.length) out.push({ sev: 'grave', title: 'Anafilaxia en usuario de β-bloqueador', drugs: b, body: 'Respuesta atenuada a la adrenalina. Si persiste la hipotensión: glucagón 1–5 mg EV.' }); if (!c.ids('adrenalina').length) out.push({ sev: 'grave', title: 'Anafilaxia sin adrenalina en el régimen', drugs: [], body: 'Tratamiento de primera línea: adrenalina IM 0,01 mg/kg (máx. 0,5 mg) en el muslo, repetible cada 5–15 min; infusión EV si es refractaria.' }); }
    return out; },
  c => { const d = c.cond('constip') || c.cond('distension'); if (!d) return null; const x = uniq([...c.on('MOR', 1, 0.1), ...c.on('M', -1, 0.15), ...c.on('HT3', -1, 0.3), ...c.ids('cagluc')]); if (!x.length) return null; return { sev: c.cond('distension') === 'sev' || d === 'sev' ? 'grave' : 'moderada', title: 'Hipomotilidad intestinal + fármaco que reduce la motilidad', drugs: x, body: 'Opioides (μ entérico), anticolinérgicos y antagonistas 5-HT3 agravan la constipación y pueden precipitar íleo. Indicar laxante osmótico o estimulante con el opioide.' }; },
  c => { if (c.cond('diarrea') !== 'sev') return null; const x = c.ids('metformina', 'enalapril', 'losartan', 'furosemida'); if (!x.length) return null; return { sev: 'moderada', title: 'Diarrea con deshidratación: reglas de "días de enfermedad"', drugs: x, body: 'Suspender transitoriamente metformina, IECA/ARA-II y diuréticos mientras no se tolere la vía oral: riesgo de lesión renal aguda, hiperkalemia y acidosis láctica. La absorción oral cae (F ×0,7 en el modelo).' }; },
  c => { if (!c.cond('dolorC')) return null; const o = c.on('MOR', 1, 0.1); if (!o.length) return null; return { sev: 'info', title: 'Dolor crónico + opioide', drugs: o, body: 'El beneficio de los opioides en dolor crónico no oncológico es modesto; vigilar tolerancia, hiperalgesia y uso indebido. El modelo reduce su eficacia analgésica en 25 %.' }; },
  c => { if (c.pt.age !== 'emb') return null; const st = c.cond('embarazo') || 'emb'; const out = []; const g = c.ids('enalapril', 'losartan', 'acenocumarol', 'atorvastatina'); if (g.length) out.push({ sev: 'grave', title: 'Embarazo + fármaco contraindicado', drugs: g, body: 'IECA/ARA-II (fetotoxicidad renal, oligohidramnios), antagonistas de vitamina K (embriopatía; usar HBPM) y estatinas están contraindicados.' });
    const n = (c.pt.trim || 3) >= 2 ? c.ids('ibuprofeno') : []; if (n.length) out.push({ sev: 'grave', title: 'Embarazo (≥ 20 semanas) + AINE', drugs: n, body: 'Oligohidramnios y cierre prematuro del ductus arterioso. Preferir paracetamol.' });
    const ph = c.ids('fenitoina'); if (ph.length) out.push({ sev: 'grave', title: 'Embarazo + fenitoína', drugs: ph, body: 'Teratógeno (síndrome de hidantoína fetal). Además, el aumento del Vd y del metabolismo en el embarazo baja la concentración: monitorizar niveles libres.' });
    const p = c.ids('psilocibina'); if (p.length) out.push({ sev: 'grave', title: 'Embarazo + psilocibina', drugs: p, body: 'Sin datos de seguridad; excluido de todos los ensayos clínicos.' });
    if (st === 'pe' && !c.ids('mgso4').length) out.push({ sev: 'grave', title: 'Preeclampsia severa sin sulfato de magnesio', drugs: [], body: 'Indicado para la prevención de eclampsia: carga 4–6 g EV y mantención 1–2 g/h.' });
    return out; },
  c => { if (c.cond('sepsis') !== 'shock') return null; const x = uniq([...c.ids('propofol'), ...c.on('A2', 1, 0.2)]); if (!x.length) return null; return { sev: 'grave', title: 'Shock + sedante vasodilatador', drugs: x, body: 'El propofol y la dexmedetomidina reducen la RVS y el tono simpático: aumentan el requerimiento de vasopresor.' }; },
  c => { if (!c.cond('hipoalb')) return null; const x = c.reg.map((it, di) => di).filter(di => DB[c.reg[di].id].pb >= 85); if (!x.length) return null; return { sev: 'info', title: 'Hipoalbuminemia: más fracción libre en fármacos con alta unión a proteínas', drugs: x, body: 'Aumenta la fracción libre y, en fármacos de baja extracción (p. ej., ceftriaxona), el aclaramiento total y el Vd: la concentración total baja aunque la libre se mantenga. El nivel total puede subestimar la exposición activa; en ceftriaxona, riesgo de no alcanzar fT > CIM al final del intervalo.' }; },
  c => { if (c.pt.age !== 'mayor') return null; const out = []; const b = c.ids('amitriptilina', 'diazepam'); if (b.length) out.push({ sev: 'grave', title: 'Criterios de Beers: anticolinérgico/benzodiacepina de vida media larga', drugs: b, body: 'En adultos mayores aumentan caídas, fracturas, delirium y deterioro cognitivo. El modelo amplifica ×1,4 sus efectos sobre el SNC.' });
    const q = c.ids('quetiapina', 'haloperidol'); if (q.length) out.push({ sev: 'moderada', title: 'Antipsicótico en adulto mayor', drugs: q, body: 'Aumento de mortalidad y ACV en demencia; usar la menor dosis y el menor tiempo posible.' });
    const n = c.ids('ibuprofeno'); if (n.length) out.push({ sev: 'moderada', title: 'AINE en adulto mayor', drugs: n, body: 'Mayor riesgo de sangrado digestivo y lesión renal; si se usa, asociar IBP y vigilar función renal.' });
    return out; },
  c => { if (c.pt.age !== 'ped') return null; const out = []; const a = c.ids('aas').filter(di => c.reg[di].dose > 150); if (a.length) out.push({ sev: 'grave', title: 'AAS en pediatría: síndrome de Reye', drugs: a, body: 'Evitar salicilatos en menores de 16 años con cuadros virales (excepto indicaciones específicas, como Kawasaki).' });
    const t = c.ids('tramadol'); if (t.length) out.push({ sev: 'grave', title: 'Tramadol en menores de 12 años', drugs: t, body: 'Contraindicado (FDA/EMA): metabolizadores ultrarrápidos de CYP2D6 presentan depresión respiratoria grave.' });
    const p = c.ids('psilocibina'); if (p.length) out.push({ sev: 'grave', title: 'Psilocibina en pediatría', drugs: p, body: 'Sin indicación ni datos de seguridad.' });
    c.reg.forEach((it, di) => { const D = DB[it.id]; const R = rtOf(it); if (R === 'inf' || R === 'ivc' || R === 'inh' || R === 'insp') return;   /* el vaporizador se fija en % vol, no por kilo */ const adult = D.d / 70, mine = it.dose / c.pt.w; if (mine > adult * 1.3) out.push({ sev: 'moderada', title: `${D.n}: dosis por kilo mayor que la equivalente adulta`, drugs: [di], body: `${nf2(mine)} ${D.u}/kg frente a ${nf2(adult)} ${D.u}/kg de la dosis adulta estándar. En pediatría la dosis se calcula por peso o superficie corporal.` }); });
    return out; }
];
const nf2 = v => (Math.round(v * 100) / 100).toString().replace('.', ',');

/* ===== Preparaciones endovenosas =====
   Diluciones, concentraciones máximas, velocidades y los efectos locales de la vía (flebitis,
   extravasación, dolor), con las alertas que de ahí salen. */
/* ===================== PREPARACIONES EV =====================
   Fuente: Anexo 2 «Arsenal de dilución de medicamentos EV» (J. Santana), tabla aportada por el usuario (28-10-2026),
   que cita ASHP Injectable Drug Information, Australian Injectable Drugs Handbook, AEMPS y mediciones de pH/osmolaridad.
   Unidades: c = concentración en unidades de dosis por mL (para infusiones continuas, unidad de cantidad: μg, mg, UI).
   vvp / cvc: [mín, máx] recomendado · push: máx. para IV directa (≤ 10 min) · maxRate: unidades/min · osmK: mOsm/L por unidad/mL
   pH: por diluyente {SF, SG5, RL} y pHu sin diluir · vesic: 2 vesicante, 1 irritante, 0 no. */
const DIL = { SF: { n: 'SF 0,9 %', osm: 280 }, SG5: { n: 'SG 5 %', osm: 300 }, RL: { n: 'Ringer lactato', osm: 273 }, none: { n: 'Sin diluir', osm: 0 } };
const PREP = {
  /* Antídotos (v13): datos de la base de antídotos del HPM (tabla 20-08-2026, J. Santana y cols.), que cita
     Micromedex, insertos FDA/DailyMed, Injectable Drugs Guide, registros del ISP de Chile y guías de administración. */
  naloxona: { pres: [['Naloxona 0,4 mg/mL', 0.4]], dil: ['none', 'SF', 'SG5'], vvp: [0.004, 0.4], cvc: [0.004, 0.4], defC: 0.4, push: 0.4,
    pH: { SF: 3.5, SG5: 3.5 }, pHu: 3.5, osmU: 310, osmK: 0, vesic: 0,
    obs: 'Bolo IV directo: respuesta en 1–2 min. Infusión: 200 μg/mL por bomba de jeringa (4 mg en 20 mL de SF) o 4 μg/mL en gran volumen (2 mg en 500 mL). Titular a ≈ 60 % por hora de la dosis que logró la respuesta: su t½ es menor que la de casi todos los opioides.' },
  flumazenil: { pres: [['Flumazenil 0,1 mg/mL', 0.1]], dil: ['none', 'SF', 'SG5', 'RL'], vvp: [0.004, 0.1], cvc: [0.004, 0.1], defC: 0.1, push: 0.1,
    pH: { SF: 4, SG5: 4, RL: 4 }, pHu: 4, osmU: 322, osmK: 0, vesic: 0, minDur: 0.5,
    obs: 'Bolo de 0,2 mg en 30 s; si no hay respuesta en 60 s, 0,3–0,5 mg cada minuto. Irrita por pH ácido (3,5–4,5): vena de gran calibre o suero en marcha. Infusión continua diluida a 0,004–0,02 mg/mL.' },
  atropina: { pres: [['Atropina 1 mg/mL', 1]], dil: ['none', 'SF', 'SG5'], vvp: [0.1, 1], cvc: [0.1, 1], defC: 1, push: 1,
    pH: { SF: 5, SG5: 5 }, pHu: 5, osmU: 308, osmK: 0, vesic: 0,
    obs: 'Bolo IV rápido en 15–30 s; la administración lenta o en dosis bajas puede causar bradicardia paradójica. En organofosforados el objetivo es secar las secreciones bronquiales, duplicando la dosis cada 3–5 min.' },
  pralidoxima: { pres: [['Pralidoxima 1 g (reconst. 20 mL)', 50]], dil: ['SF', 'SG5'], vvp: [10, 20], cvc: [10, 50], defC: 10, maxRate: 200, minDur: 15,
    pH: { SF: 4, SG5: 4 }, pHu: 4, osmU: 579, osmK: 6, vesic: 0,
    obs: 'Carga de 1–2 g diluida en 100 mL de SF en 15–30 min. Contraindicada la IV directa rápida (hipertensión, paro). Sin diluir (50 mg/mL) es hipertónica: 579 mOsm/L.' },
  fisostigmina: { pres: [['Fisostigmina 1 mg/mL', 1]], dil: ['none', 'SF', 'SG5'], vvp: [0.1, 1], cvc: [0.1, 1], defC: 1, maxRate: 0.5, minDur: 4,
    pH: { SF: 5.8, SG5: 5.8 }, pHu: 5.8, osmU: 155, osmK: 0, vesic: 0,
    obs: 'IV directa a ≤ 0,5 mg/min (máximo absoluto 1 mg/min): más rápido provoca bradicardia, asistolia y convulsiones. Tener atropina disponible.' },
  nac: { pres: [['N-acetilcisteína 200 mg/mL (20 %)', 200]], dil: ['SG5', 'SF'], vvp: [3, 50], cvc: [3, 200], defC: 50, minDur: 60,
    pH: { SG5: 7, SF: 7 }, pHu: 7, osmU: 2600, osmK: 11, vesic: 0,
    obs: 'Protocolo de 3 bolsas: 150 mg/kg en 200 mL en 60 min, 50 mg/kg en 500 mL en 4 h y 100 mg/kg en 1 000 mL en 16 h. La ampolla sin diluir es muy hipertónica (2 600 mOsm/L): requiere dilución. Las reacciones anafilactoides de la primera hora se manejan enlenteciendo la infusión, no suspendiéndola.' },
  bicarbonato: { pres: [['Bicarbonato de sodio 8,4 % (1 mEq/mL)', 1]], dil: ['none', 'SF', 'SG5'], vvp: [0.167, 0.5], cvc: [0.167, 1], defC: 0.5, vvpNo: 0,
    pH: { SF: 8, SG5: 8 }, pHu: 8, osmU: 2000, osmK: 1700, vesic: 2,
    obs: 'El 8,4 % (2 000 mOsm/L) no debe pasar por vía periférica: diluir a 1/6 M (1,4 %, ≈ 334 mOsm/L). Bolo lento en 1–5 min. Vesicante: la extravasación causa necrosis. Vigilar K⁺, Na⁺ y sobrecarga de volumen.' },
  azulmet: { pres: [['Azul de metileno 10 mg/mL (1 %)', 10]], dil: ['SG5', 'SF'], vvp: [1, 2], cvc: [1, 10], defC: 1.4, minDur: 5,
    pH: { SG5: 4, SF: 4 }, pHu: 4, osmU: 15, osmK: 0, vesic: 2,
    obs: 'Diluir la dosis en 50 mL de SG 5 % y pasar en 5–30 min; reduce el dolor local y la irritación venosa. Vesicante: la extravasación causa necrosis tisular. Ineficaz y potencialmente hemolítico en déficit de G6PD.' },
  glucagon: { pres: [['Glucagón 1 mg (reconst. 1 mL)', 1]], dil: ['none', 'SG5'], vvp: [0.1, 1], cvc: [0.1, 1], defC: 0.1,
    pH: { SG5: 3 }, pHu: 3, osmU: 302, osmK: 0, vesic: 0,
    obs: 'En sobredosis por betabloqueador o antagonista del calcio: bolo de 5–10 mg lento en 10 min (atenúa las náuseas) y luego infusión. Diluir solo en SG 5 % (0,1 mg/mL). pH muy ácido (2,5–3,5): irritante vascular.' },
  vitk: { pres: [['Fitomenadiona 10 mg/mL', 10]], dil: ['SG5', 'SF', 'none'], vvp: [0.2, 10], cvc: [0.2, 10], defC: 0.2, maxRate: 1, minDur: 15,
    pH: { SG5: 6, SF: 6 }, pHu: 6, osmU: 128, osmK: 0, vesic: 0,
    obs: 'Perfusión intermitente en 50 mL de SG 5 % en 15–30 min; velocidad máxima 1 mg/min. La administración rápida se asocia a reacciones anafilactoides. El efecto sobre el INR no es inmediato: primer cambio a las 6–8 h.' },
  protamina: { pres: [['Sulfato de protamina 10 mg/mL', 10]], dil: ['none', 'SF', 'SG5'], vvp: [1, 10], cvc: [1, 10], defC: 10, maxRate: 5, minDur: 10,
    pH: { SF: 6.5, SG5: 6.5 }, pHu: 6.5, osmU: 310, osmK: 0, vesic: 0,
    obs: 'No más de 5 mg/min: 50 mg deben pasarse en 10 min. La infusión rápida causa hipotensión, bradicardia e hipertensión pulmonar. Dosis excesivas tienen efecto anticoagulante propio.' },
  succinilcolina: { pres: [['Succinilcolina 20 mg/mL', 20]], dil: ['none', 'SF'], vvp: [10, 20], cvc: [10, 20], defC: 20, push: 20,
    pH: { SF: 4 }, pHu: 4, osmU: 330, osmK: 0, vesic: 0,
    obs: 'Bolo IV directo de 1–1,5 mg/kg. Guardar refrigerada. Contraindicada en el paciente con antecedente o variante de hipertermia maligna, en la hiperkalemia y en quemados, inmovilizados o denervados.' },
  dantroleno: { pres: [['Dantroleno 20 mg (reconst. 60 mL de agua)', 0.333]], dil: ['none'], vvp: [0.333, 0.333], cvc: [0.333, 0.333], defC: 0.333, push: 0.333,
    pH: {}, pHu: 9.5, osmU: 330, osmK: 0, vesic: 2,
    obs: 'Cada vial de 20 mg se reconstituye con 60 mL de agua estéril sin conservantes (alcalino, pH ≈ 9,5, y vesicante: la extravasación necrosa). Bolo rápido por vía de gran calibre; no diluir en SF ni SG. Se necesitan varios viales: 175 mg son ocho.' },
  idaruci: { pres: [['Idarucizumab 2,5 g/50 mL', 50]], dil: ['none', 'SF'], vvp: [50, 50], cvc: [50, 50], defC: 50, minDur: 5,
    pH: { SF: 5.5 }, pHu: 5.5, osmU: 300, osmK: 0, vesic: 0,
    obs: 'Dosis completa de 5 g como dos bolos consecutivos (cada vial de 2,5 g en 5–10 min) o dos infusiones. No requiere dilución; lavar la línea con SF antes y después.' },
  hidroxocob: { pres: [['Hidroxocobalamina 5 g (reconst. 200 mL)', 25]], dil: ['SF', 'SG5', 'RL'], vvp: [25, 25], cvc: [25, 25], defC: 25, minDur: 15,
    pH: { SF: 5, SG5: 5, RL: 5 }, pHu: 5, osmU: 327, osmK: 0, vesic: 0,
    obs: 'Reconstituir con 200 mL de SF y pasar en 15–30 min (15 mL/min); usar el equipo con filtro suministrado. Concentración fija de 25 mg/mL. Tiñe de rojo piel, mucosas y orina, e interfiere con la co-oximetría.' },
  carnitina: { pres: [['L-carnitina 200 mg/mL', 200]], dil: ['none', 'SF', 'RL'], vvp: [20, 70], cvc: [20, 200], defC: 70, minDur: 2,
    pH: { SF: 6.2, RL: 6.2 }, pHu: 6.2, osmU: 1245, osmK: 6, vesic: 0,
    obs: 'Bolo directo en 2–3 min sin diluir solo en dosis pequeñas; la carga va diluida en 30 min. Sin diluir es muy hipertónica (1 245 mOsm/L): irritante vascular, preferir CVC en dosis altas.' },
  buprenorfina: { pres: [['Buprenorfina 0,3 mg/mL', 0.3]], dil: ['none', 'SF', 'SG5'], vvp: [0.03, 0.3], cvc: [0.03, 0.3], defC: 0.3, minDur: 2,
    pH: { SF: 4.5, SG5: 4.5 }, pHu: 4.5, osmU: 300, osmK: 0, vesic: 0,
    obs: 'IV lenta en al menos 2 min. Agonista parcial de afinidad muy alta: una sobredosis responde mal a la naloxona y exige dosis muy superiores a las habituales, en infusión mantenida.' },

  morfina: { pres: [['Morfina 10 mg/1 mL', 10]], dil: ['SF', 'SG5', 'RL'], vvp: [0.2, 1], cvc: [0.2, 1], push: 1, defC: 1, pH: { SF: 5.6, SG5: 4.3, RL: 5.6 }, pHu: 3.5, vesic: 0,
    histRate: 5, obs: 'Fotosensible. Pediatría: bolo 5 mg/mL e infusión 1 mg/mL.' },
  fentanilo: { pres: [['Fentanilo 0,1 mg/2 mL', 50], ['Fentanilo 0,5 mg/10 mL', 50]], dil: ['SF', 'SG5'], vvp: [4.5, 20], cvc: [4.5, 20], push: 50, defC: 50, defBag: [1000, 100], pH: { SF: 5, SG5: 4.3 }, pHu: 5, vesic: 0,
    rigidRate: 33, obs: 'Rigidez torácica con inyección rápida: administrar en 3–5 min; en pediatría, dosis ≥ 5 μg/kg en ≥ 10 min.' },
  tramadol: { pres: [['Tramadol 100 mg/2 mL', 50]], dil: ['SG5', 'SF', 'RL'], vvp: [0.4, 5], cvc: [0.4, 5], defC: 1, pH: { SF: 6.6, SG5: 6.6, RL: 6.6 }, pHu: 6.6, vesic: 0, obs: 'Fotosensible. Incompatible con midazolam y heparina.' },
  paracetamol: { pres: [['Paracetamol 1 g/100 mL', 10]], dil: ['none', 'SG5', 'SF'], vvp: [1, 10], cvc: [1, 10], defC: 10, defDil: 'none', pH: { SF: 6.5, SG5: 6.5, none: 6.5 }, pHu: 6.5, osmU: 286, vesic: 0,
    obs: 'Infundir sin diluir en 15 min; dosis separadas ≥ 4 h, máximo 4 dosis/día. En insuficiencia renal o hepática, ≥ 6 h.' },
  furosemida: { pres: [['Furosemida 20 mg/1 mL', 20]], dil: ['SF', 'SG5', 'RL'], vvp: [2, 10], cvc: [2, 10], push: 10, defC: 10, maxRate: 4, pH: { SF: 9, SG5: 8.7, RL: 9 }, pHu: 9, vesic: 0,
    otoRate: 4, obs: 'Velocidad máxima 4 mg/min; IV directa en 1–2 min (≤ 80 mg en 2–5 min). Fotosensible.' },
  noradrenalina: { pres: [['Norepinefrina 4 mg/4 mL', 1000]], dil: ['SG5', 'SF', 'RL'], vvp: [4, 16], cvc: [4, 60], defBag: [4000, 250], pH: { SG5: 3.8, SF: 3.8, RL: 3.8 }, pHu: 3.5, vesic: 2,
    obs: 'VVP 0,004–0,016 mg/mL en vena de gran calibre; CVC hasta 0,06 mg/mL (restricción hídrica o emergencia). Vesicante: preferir CVC. (Tabla corregida el 28-10-2026: el máximo por VVP superaba al de CVC.)' },
  adrenalina: { pres: [['Epinefrina 1 mg/1 mL', 1000]], dil: ['SG5', 'SF', 'RL'], vvp: [40, 100], cvc: [16, 60], vvpNo: 1, defBag: [4000, 250], pH: { SG5: 3.5, SF: 3.5, RL: 3.5 }, pHu: 3, vesic: 2,
    obs: 'VVP no recomendada (vesicante, pH < 4): preferir CVC. Infusión CVC 0,06 mg/mL.' },
  heparina: { pres: [['Heparina sódica 25.000 UI/5 mL', 5000]], dil: ['SF', 'SG5', 'RL'], vvp: [10, 100], cvc: [10, 100], defBag: [25000, 250], pH: { SF: 5.8, SG5: 6.3, RL: 5.8 }, pHu: 6, vesic: 1,
    obs: 'Alto riesgo. Invertir la bolsa ≥ 6 veces para evitar el pooling. Irritante.' },
  insulina: { pres: [['Insulina cristalina 100 UI/mL', 100]], dil: ['SF', 'SG5'], vvp: [1, 1], cvc: [1, 1], defBag: [100, 100], pH: { SF: 7.4, SG5: 7.4 }, pHu: 7.4, vesic: 0, obs: 'Solo insulina cristalina por vía EV (nunca NPH).' },
  hidrocortisona: { pres: [['Hidrocortisona 100 mg (reconst. 2 mL)', 50], ['Hidrocortisona 500 mg (reconst. 10 mL)', 50]], dil: ['SF', 'SG5', 'RL'], vvp: [0.1, 4], cvc: [0.1, 4], push: 50, defC: 50, defDil: 'none', pH: { SF: 7.5, SG5: 7.5, RL: 7.5, none: 7.5 }, pHu: 7.5, osmU: 292, vesic: 0,
    obs: 'Infusión 0,1–4 mg/mL; IV directa con la solución reconstituida (50 mg/mL). Fotosensible.' },
  kcl: { pres: [['KCl 10 % 10 mL (1,34 mEq/mL)', 1.34]], dil: ['SF', 'SG5', 'RL'], vvp: [0, 0.04], cvc: [0, 0.4], defBag: null, defC: 0.04, maxRate: { vvp: 10 / 60, cvc: 20 / 60 }, osmK: 1775, pH: { SF: 5.5, SG5: 4.2, RL: 5.5 }, pHu: 5, vesic: 2,
    obs: 'ALTO RIESGO. VVP ≤ 40 mEq/L y ≤ 10 mEq/h; CVC > 40 mEq/L, 20–40 mEq/h solo en emergencia con monitorización ECG. Nunca en bolo.' },
  mgso4: { pres: [['Sulfato de magnesio 25 % 5 mL (0,25 g/mL)', 0.25]], dil: ['SG5', 'SF', 'RL'], vvp: [0.004, 0.02], cvc: [0.02, 0.2], defC: 0.04, maxRate: 0.27, osmK: 8200, pH: { SF: 6, SG5: 6, RL: 6 }, pHu: 6.5, vesic: 1,
    obs: 'VVP 4–20 mg/mL (extrapolado); CVC > 20–200 mg/mL. Velocidad (agregada a la tabla el 28-10-2026): carga 4–6 g en 15–20 min y mantención 1–2 g/h; el modelo usa ≤ 0,27 g/min.' },
  cagluc: { pres: [['Gluconato de calcio 10 % 10 mL (0,1 g/mL)', 0.1]], dil: ['SG5', 'SF'], vvp: [0.0058, 0.01], cvc: [0.0058, 0.01], push: { vvp: 0.05, cvc: 0.1 }, defC: 0.1, defDil: 'none', maxRate: 0.2, osmK: 3900, pH: { SF: 6.5, SG5: 6, none: 6.5 }, pHu: 6.5, vesic: 2,
    obs: '< 200 mg/min. IV directa 10–50 mg/mL en vena de gran calibre (CVC hasta 100 mg/mL) en 3–10 min; infusión 5,8–10 mg/mL. Rápida: bradicardia, arritmias, paro.' },
  ceftriaxona: { pres: [['Ceftriaxona 1 g (reconst. 10 mL)', 100]], dil: ['SF', 'SG5'], vvp: [10, 40], cvc: [10, 40], defC: 20, osmK: 4.45, pH: { SF: 6.6, SG5: 6.6 }, pHu: 6.6, vesic: 0,
    obs: 'No mezclar con soluciones con calcio (precipita). 10–40 mg/mL.' },
  azitromicina: { pres: [['Azitromicina 500 mg (reconst. 100 mg/mL)', 100]], dil: ['SF', 'SG5'], vvp: [1, 2], cvc: [1, 2], defC: 2, minDur: 60, osmK: 7, pH: { SF: 6.9, SG5: 7.2 }, pHu: 6.6, vesic: 0,
    obs: '1–2 mg/mL; 2 mg/mL en ≥ 1 h (1 mg/mL en 3 h). Concentraciones o velocidades mayores causan dolor y flebitis.' },
  omeprazol: { pres: [['Omeprazol 40 mg (reconst. 10 mL)', 4]], dil: ['SF', 'SG5'], vvp: [0.4, 0.48], cvc: [0.4, 0.48], defC: 0.4, defBag: [80, 200], pH: { SF: 9.8, SG5: 9.5 }, pHu: 9.8, vesic: 0, obs: '0,4–0,48 mg/mL. Fotosensible; descartar si cambia de color.' },
  ondansetron: { pres: [['Ondansetrón 8 mg/4 mL', 2]], dil: ['SF', 'SG5', 'RL'], vvp: [0.08, 0.16], cvc: [0.08, 0.16], push: 2, defC: 2, defDil: 'none', pH: { SF: 4.2, SG5: 4, none: 3.8 }, pHu: 3.8, vesic: 0,
    qtRate: 8, obs: 'Bolo 8 mg en ≥ 30 s (preferible 3–5 min). Dosis > 8 mg: infusión 0,08–0,16 mg/mL en ≥ 15 min.' },
  midazolam: { pres: [['Midazolam 5 mg/1 mL', 5], ['Midazolam 5 mg/5 mL', 1]], dil: ['SF', 'SG5', 'RL'], vvp: [0.1, 5], cvc: [0.1, 5], push: 5, defC: 1, pH: { SF: 3.8, SG5: 3.5, RL: 3.8, none: 3.3 }, pHu: 3.3, vesic: 0, obs: '0,1–5 mg/mL. Fotosensible.' },
  diazepam: { pres: [['Diazepam 10 mg/2 mL', 5]], dil: ['SF', 'SG5'], vvp: [0, 0.08], cvc: [0, 0.08], push: 5, defC: 5, defDil: 'none', maxRate: 5, osmU: 7775, precip: [0.08, 5], pH: { SF: 6.6, SG5: 6.6, none: 6.6 }, pHu: 6.6, vesic: 1,
    obs: 'Sin diluir a 1 mL/min (≤ 5 mg/min) en vena de gran calibre; si se infunde, ≤ 0,08 mg/mL (concentraciones intermedias precipitan). Solución con propilenglicol (7775 mOsm/kg).' },
  propofol: { pres: [['Propofol 1 % (10 mg/mL)', 10]], dil: ['none', 'SG5'], vvp: [2, 10], cvc: [2, 10], defBag: [500, 50], defDil: 'none', osmU: 307, pH: { SG5: 8, none: 8 }, pHu: 8, vesic: 0, painVVP: 4,
    obs: 'Emulsión: preferir vena de gran calibre (dolor a la inyección en venas pequeñas). No mezclar con otros fármacos.' },
  ketamina: { pres: [['Ketamina 500 mg/10 mL (50 mg/mL)', 50], ['Ketamina 50 mg/5 mL (10 mg/mL)', 10]], dil: ['SF', 'SG5', 'none'], vvp: [1, 50], cvc: [1, 50], defC: 1, defBag: [250, 250], push: 10, pH: { SF: 4.5, SG5: 4.5, none: 3.8 }, pHu: 3.5, vesic: 0,
    obs: 'Bolo de analgesia 0,1–0,3 mg/kg diluido, lento (en 1–2 min): el bolo rápido da fenómenos perceptivos y nistagmo. Infusión a 1 mg/mL (250 mg en 250 mL de SF). La ampolla de 50 mg/mL es para uso i.m. o para diluir, no para bolo EV directo.' },
  dexmedetomidina: { pres: [['Dexmedetomidina 200 μg/2 mL', 100]], dil: ['SF', 'SG5', 'RL'], vvp: [4, 8], cvc: [4, 8], defBag: [200, 50], pH: { SF: 5.6, SG5: 4.2, RL: 5.6 }, pHu: 5, vesic: 0,
    obs: 'Carga 0,5–1 μg/kg en 10–20 min y mantención 0,2–1 μg/kg/h.' },
  oxitocina: { pres: [['Oxitocina 5 UI/1 mL', 5]], dil: ['SF', 'SG5', 'RL'], vvp: [0.01, 0.04], cvc: [0.01, 0.04], defBag: [10, 500], pH: { SF: 4, SG5: 4, RL: 4 }, pHu: 4, vesic: 0, obs: '0,01–0,04 UI/mL (restricción hídrica 0,1 UI/mL).' },
  vancomicina: { pres: [['Vancomicina 1 g (reconst. 20 mL)', 50], ['Vancomicina 500 mg (reconst. 10 mL)', 50]], dil: ['SF', 'SG5', 'RL'], vvp: [2.5, 5], cvc: [2.5, 10], defC: 5, maxRate: 10, minDur: 60, pH: { SF: 4, SG5: 4, RL: 4 }, pHu: 3.5, vesic: 2,
    histRate: 25, obs: '≤ 10 mg/min o ≥ 60 min (lo que sea mayor). Infusión rápida: síndrome del hombre rojo (rubor, prurito, espasmo torácico, hipotensión). pH 2,5–4,5 de la solución reconstituida (tabla corregida el 28-10-2026: la celda de pH tenía datos de osmolaridad).' },
  fenitoina: { pres: [['Fenitoína sódica 250 mg/5 mL', 50]], dil: ['SF'], vvp: [0, 2], cvc: [2, 50], defC: 5, maxRate: 50, maxRateOld: 25, osmK: 155, pH: { SF: 11.5, none: 12 }, pHu: 12, vesic: 2, onlySF: 1,
    obs: 'Solo SF 0,9 % (precipita en SG 5 %). Preferir CVC; por VVP ≤ 2 mg/mL. ≤ 50 mg/min (adulto mayor ≤ 25). pH ≈ 12: vesicante (síndrome del guante púrpura).' },
  metadona: { pres: [['Metadona 10 mg/mL (ampolla)', 10]], dil: ['SF', 'SG5', 'none'], defDil: 'SF', vvp: [0.2, 2], cvc: [0.2, 10], defC: 1, minDur: 5, push: 2, defBag: [100, 100], pH: { SF: 5, SG5: 5 }, pHu: 4.5, vesic: 0,
    obs: 'Bolo lento en ≥ 5 min (sin diluir o en SF) o infusión diluida en SF/SG 5 %. La dosis endovenosa equivale aproximadamente a la mitad de la oral. Por su vida media larga, el ajuste se hace cada 5–7 días: subir antes acumula. Vigilar QTc y electrolitos.' },
  claritromicina: { pres: [['Claritromicina 500 mg (reconst. 10 mL)', 50]], dil: ['SF', 'SG5'], vvp: [1, 2], cvc: [1, 4], defC: 2, minDur: 60, pH: { SF: 5, SG5: 5 }, pHu: 5, vesic: 1,
    obs: 'Diluir en 250 mL de SF o SG 5 % (≤ 2 mg/mL) e infundir en 60 min por vena de buen calibre. Concentraciones mayores causan flebitis. No administrar en bolo ni por vía intramuscular.' },
  rifampicina: { pres: [['Rifampicina 600 mg (reconst. 10 mL)', 60]], dil: ['SF', 'SG5'], defDil: 'SG5', vvp: [1.2, 6], cvc: [1.2, 6], defC: 1.2, minDur: 120, pH: { SF: 8, SG5: 8 }, pHu: 8, vesic: 1,
    obs: 'Reconstituir y diluir en 500 mL de SG 5 % (preferido) o SF e infundir en 2-3 h. Usar dentro de las 4 h de preparada. Vesicante leve: vigilar el sitio.' },
  meropenem: { pres: [['Meropenem 1 g (reconst. 20 mL)', 50], ['Meropenem 500 mg (reconst. 10 mL)', 50]], dil: ['SF', 'SG5'], defDil: 'SF', vvp: [1, 20], cvc: [1, 50], defC: 10, pH: { SF: 8, SG5: 8 }, pHu: 8, vesic: 0, push: 50,
    obs: 'Bolo 3–5 min (reconstituido a 50 mg/mL) o infusión en 50–100 mL de SF. Extendida 3 h o continua solo en SF y renovando la bolsa cada 8 h (estabilidad limitada a temperatura ambiente; en SG 5 % es menor).' },
  piptazo: { pres: [['Piperacilina-tazobactam 4,5 g (reconst. 20 mL)', 200]], dil: ['SF', 'SG5'], vvp: [20, 80], cvc: [20, 200], defC: 40, pH: { SF: 5.5, SG5: 5.5 }, pHu: 5.5, vesic: 0,
    obs: 'Infusión en 50–150 mL de SF o SG 5 % en 30 min, extendida en 4 h o continua (estable 24 h). Incompatible en Y con aminoglucósidos (inactivación): administrar por separado. Ringer lactato no recomendado.' },
  cefepime: { pres: [['Cefepime 2 g (reconst. 10 mL)', 200], ['Cefepime 1 g (reconst. 10 mL)', 100]], dil: ['SF', 'SG5'], vvp: [1, 40], cvc: [1, 100], defC: 20, pH: { SF: 5, SG5: 5 }, pHu: 5, vesic: 0,
    obs: 'Infusión en 50–100 mL de SF o SG 5 % en 30 min; extendida en 3–4 h. Ajustar a la función renal (neurotoxicidad por acumulación).' },
  gentamicina: { pres: [['Gentamicina 80 mg/2 mL', 40]], dil: ['SF', 'SG5'], vvp: [0.5, 10], cvc: [0.5, 10], defC: 3.5, minDur: 30, pH: { SF: 4.5, SG5: 4.5 }, pHu: 4, vesic: 0,
    obs: 'Diluir en 50–100 mL de SF o SG 5 % e infundir en 30–60 min. Intervalo extendido 5–7 mg/kg c/24 h (peso ajustado en obesidad); intervalo según niveles.' },
  amikacina: { pres: [['Amikacina 500 mg/2 mL', 250]], dil: ['SF', 'SG5'], vvp: [0.25, 10], cvc: [0.25, 10], defC: 7, minDur: 30, pH: { SF: 4.5, SG5: 4.5 }, pHu: 4.5, vesic: 0,
    obs: 'Diluir en 100–200 mL de SF o SG 5 % e infundir en 30–60 min. 15–20 mg/kg c/24 h; en el paciente crítico hasta 25–30 mg/kg según niveles.' },
  digoxina: { pres: [['Digoxina 0,5 mg/2 mL', 0.25]], dil: ['SF', 'SG5', 'none'], defDil: 'SF', vvp: [0.0125, 0.25], cvc: [0.0125, 0.25], defC: 0.025, minDur: 5, pH: { SF: 7, SG5: 7 }, pHu: 7, vesic: 0,
    obs: 'Sin diluir o en ≥ 4 veces su volumen de SF/SG 5 %; administrar en ≥ 5 min (bolo rápido: vasoconstricción). Carga 0,5 mg y luego 0,25 mg c/6 h hasta 1 mg; corregir K⁺ y Mg²⁺ antes.' }
};
const isIV = it => !!IVR[rtOf(it)];
// unidad de cantidad para la preparación de infusiones continuas
const AMTU = { ugkgmin: 'μg', ugkgh: 'μg', mgkgh: 'mg', uikgh: 'UI', mUImin: 'UI', uih: 'UI' };
function prepDefaults(it) {
  const D = DB[it.id], P = PREP[it.id]; if (!P) return {};
  const o = { acc: 'vvp', pres: 0, dil: P.defDil || P.dil[0] };
  if (rtOf(it) === 'inf') { const b = P.defBag || [P.pres[0][1] * 10, 250]; o.bagAmt = b[0]; o.vol = b[1]; }
  else { const c = P.defC || P.pres[0][1]; o.vol = o.dil === 'none' ? +(it.dose / P.pres[0][1]).toFixed(2) : Math.max(1, Math.round(it.dose / c)); }
  return o;
}
// rasgos de la preparación (concentración, osmolaridad, pH, velocidad) de un ítem EV
function prepInfo(it, pt) {
  const D = DB[it.id], P = PREP[it.id], rt = rtOf(it);
  if (!P || !IVR[rt]) return null;
  const pr = it.prep || prepDefaults(it); const stock = P.pres[pr.pres || 0][1];
  const undil = pr.dil === 'none';
  let c, ratePerMin, mlh, amtU = D.u;
  if (rt === 'inf') {
    const ru = infRu(it); amtU = AMTU[ru] || D.u;
    c = undil ? stock : pr.bagAmt / pr.vol;
    const perH = INF[ru](it.dose, pt.w); // unidades de cantidad/h (v66: INF.mUImin ya entrega UI/h; antes se dividía otra vez por 1000)
    ratePerMin = perH / 60; mlh = perH / c;
  } else {
    const du = durOf(it) * 60; c = undil ? stock : it.dose / pr.vol;
    ratePerMin = it.dose / du; mlh = (undil ? it.dose / stock : pr.vol) / du * 60;
  }
  const base = undil ? 0 : DIL[pr.dil].osm;
  let osm = P.osmU && (undil || c >= stock * 0.9) ? P.osmU : base + (P.osmK || 0) * c;
  if (undil && !P.osmU) osm = 300 + (P.osmK || 0) * c;
  if (it.id === 'diazepam' && !undil) osm = base + 7775 * c / stock;
  const pH = undil ? P.pHu : (P.pH[pr.dil] != null ? P.pH[pr.dil] : P.pHu);
  const durMin = rt === 'inf' ? Infinity : durOf(it) * 60;
  const pushLim = P.push != null ? (typeof P.push === 'object' ? P.push[pr.acc] : P.push) : null;
  const lim = (durMin <= 10 && pushLim != null) ? pushLim : P[pr.acc][1];
  let maxRate = P.maxRate != null ? (typeof P.maxRate === 'object' ? P.maxRate[pr.acc] : P.maxRate) : null;
  if (P.maxRateOld && pt.age === 'mayor') maxRate = P.maxRateOld;
  const perH = it.id === 'kcl' || amtU === 'UI' && rt === 'inf';
  const rd = x => perH ? `${fmtN(x * 60)} ${amtU}/h` : `${fmtN(x)} ${amtU}/min`;
  const issues = [];
  if (pr.acc === 'vvp' && P.vvpNo) issues.push({ s: 'grave', t: 'Vía periférica no recomendada para este fármaco' });
  if (c > lim * 1.02) issues.push({ s: c > lim * 2 ? 'grave' : 'moderada', t: `Concentración ${fmtN(c)} ${amtU}/mL sobre el máximo ${pr.acc === 'vvp' ? 'por VVP' : 'por CVC'} (${fmtN(lim)})` });
  if (maxRate && ratePerMin > maxRate * 1.02) issues.push({ s: ratePerMin > maxRate * 2 ? 'grave' : 'moderada', t: `Velocidad ${rd(ratePerMin)} sobre el máximo (${rd(maxRate)})` });
  if (P.minDur && rt !== 'inf' && durMin < P.minDur * 0.98) issues.push({ s: 'moderada', t: `Duración menor que la mínima recomendada (${P.minDur} min)` });
  if (pr.acc === 'vvp' && P.vesic === 2) issues.push({ s: 'moderada', t: 'Vesicante por vía periférica: vigilar el sitio; preferir CVC' });
  if (pr.acc === 'vvp' && osm > 900) issues.push({ s: 'grave', t: `Osmolaridad ${Math.round(osm)} mOsm/L > 900 por VVP` });
  else if (pr.acc === 'vvp' && osm > 600) issues.push({ s: 'moderada', t: `Osmolaridad ${Math.round(osm)} mOsm/L > 600 por VVP` });
  if (P.onlySF && pr.dil !== 'SF' && !undil) issues.push({ s: 'grave', t: 'Incompatible con este diluyente: precipita (usar solo SF 0,9 %)' });
  if (P.precip && !undil && c > P.precip[0] && c < P.precip[1]) issues.push({ s: 'grave', t: 'Concentración en el rango de precipitación' });
  if (pr.dil !== 'none' && !P.dil.includes(pr.dil)) issues.push({ s: 'moderada', t: `${DIL[pr.dil].n} no figura como diluyente compatible en la tabla` });
  return { c, osm, pH, ratePerMin, mlh, amtU, lim, maxRate, durMin, acc: pr.acc, vesic: P.vesic, issues, undil, stock, P, pr, rd };
}
const fmtN = v => { const a = Math.abs(v); const dp = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : a >= 0.1 ? 3 : 4; return Number(v.toFixed(dp)).toString().replace('.', ','); };
// ¿se está infundiendo el ítem en t? devuelve [activo, horas desde el término de la última administración]
function infusingAt(sim, di, t) {
  const it = sim.reg[di]; const rt = rtOf(it);
  if (rt === 'inf' || rt === 'insp') return t >= it.start ? [true, 0] : [false, Infinity];
  const du = durOf(it); let since = Infinity;
  for (const td of sim.times[di] || []) { if (t >= td && t < td + du) return [true, 0]; if (t >= td + du) since = Math.min(since, t - td - du); }
  return [false, since];
}
// efectos locales (sitio de infusión) y sistémicos dependientes de la velocidad
function ivEffects(sim, idx, d) {
  const t = idx * DT, out = { sitepain: 0, phleb: 0, extrav: 0, osmVVP: 0, phVVP: 7.4, rate: [], local: [] };
  sim.reg.forEach((it, di) => {
    // una línea que no administra nada (dosis <= 0, o suspendida antes de empezar) no genera
    // advertencias de preparación ni de velocidad: no hay nada corriendo por la vía.
    // El guardado va aquí y no en prepInfo, porque la tarjeta del régimen sí necesita la ficha
    // de dilución para seguir pintándose (devolver nulo allí rompía la tarjeta entera).
    if (sinDosis(it) || nulo(it)) return;
    const info = prepInfo(it, sim.pt); if (!info) return;
    const [on, since] = infusingAt(sim, di, t);
    const fade = on ? 1 : Math.exp(-since / 8), fadeP = on ? 1 : Math.exp(-since / 0.5);
    if (fade < 0.02) return;
    const vvp = info.acc === 'vvp';
    // flebitis química (INS: osmolaridad, pH, concentración, carácter irritante)
    let ph = 0;
    if (info.osm > 900) ph += 55 + Math.min(30, (info.osm - 900) / 40); else if (info.osm > 600) ph += 25 + (info.osm - 600) / 10; else if (info.osm > 450) ph += 8;
    if (info.pH < 4) ph += 25; else if (info.pH < 5) ph += 12; if (info.pH > 10) ph += 35; else if (info.pH > 9) ph += 15;
    if (info.c > info.lim) ph += 25 * Math.min(2, info.c / info.lim - 1);
    ph += info.vesic === 2 ? 15 : info.vesic === 1 ? 10 : 0;
    if (info.P.precip && !info.undil && info.c > info.P.precip[0] && info.c < info.P.precip[1]) ph += 30;
    if (info.P.onlySF && info.pr.dil !== 'SF' && !info.undil) ph += 30;
    if (!vvp) ph *= 0.12;
    // daño tisular potencial si hay extravasación
    let ex = info.vesic === 2 ? 45 + 25 * Math.min(1.5, info.c / Math.max(info.lim, 1e-9)) : info.vesic === 1 ? 15 : 3;
    if (info.osm > 600) ex += 20; if (info.pH < 4 || info.pH > 10) ex += 15;
    if (!vvp) ex *= 0.25;
    // dolor local
    let pain = ph / 18;
    if (vvp && info.P.painVVP) pain += info.P.painVVP;
    if (vvp && it.id === 'kcl') pain += Math.min(5, info.c / 0.04 * 2.5);
    out.phleb = Math.max(out.phleb, clamp(ph, 0, 100) * fade);
    out.extrav = Math.max(out.extrav, clamp(ex, 0, 100) * (on ? 1 : 0));
    out.sitepain = Math.max(out.sitepain, clamp(pain, 0, 10) * fadeP);
    if (on && vvp) { out.osmVVP = Math.max(out.osmVVP, info.osm); if (Math.abs(info.pH - 7.4) > Math.abs(out.phVVP - 7.4)) out.phVVP = info.pH; }
    out.local.push({ di, ph, ex, pain, info, on });
    if (!on) return;
    // efectos sistémicos dependientes de la velocidad de administración
    const R = info.ratePerMin, P = info.P; const sat = x => (x <= 0 ? 0 : (x * x) / (1 + x * x));
    let s;
    if (P.histRate) { s = sat(Math.pow(R / P.histRate, 1.5)); if (s > 0.03) { d.histR += 85 * s; d.svr -= 0.35 * s; d.hr += 0.12 * s; d.bronch -= 10 * s; out.rate.push({ di, k: 'hist', s }); } }
    if (P.rigidRate) { s = sat(R / P.rigidRate - 0.8); if (s > 0.03) { d.rigid += 60 * s; d.vt -= 0.25 * s; out.rate.push({ di, k: 'rigid', s }); } }
    if (P.otoRate) { s = sat(R / P.otoRate - 0.8); if (s > 0.03) { d.oto += 60 * s; out.rate.push({ di, k: 'oto', s }); } }
    if (P.qtRate) { s = sat(R / P.qtRate - 0.5); if (s > 0.03) { d.qt += 12 * s; d.nausea -= 0; out.rate.push({ di, k: 'qt', s }); } }
    if (it.id === 'kcl') { const mEqh = R * 60; s = sat((mEqh - 20) / 40); if (s > 0.01) { d.arr += 100 * s; d.k += 0.6 * s; out.rate.push({ di, k: 'kcl', s, v: mEqh }); } }
    if (it.id === 'fenitoina' && info.maxRate) { s = sat((R / info.maxRate - 0.8) * 1.5); if (s > 0.03) { d.svr -= 0.35 * s; d.hr -= 0.3 * s; d.arr += 60 * s; d.contr -= 0.2 * s; out.rate.push({ di, k: 'pht', s }); } }
    if (it.id === 'mgso4' && info.maxRate) { s = sat((R / info.maxRate - 0.9) * 1.2); if (s > 0.03) { d.svr -= 0.3 * s; d.hr -= 0.25 * s; d.arr += 35 * s; d.histR += 30 * s; out.rate.push({ di, k: 'mg', s }); } }
    if (it.id === 'cagluc' && info.maxRate) { s = sat((R / info.maxRate - 0.9) * 1.2); if (s > 0.03) { d.hr -= 0.3 * s; d.arr += 45 * s; d.svr -= 0.15 * s; out.rate.push({ di, k: 'ca', s }); } }
    if (it.id === 'diazepam' && info.maxRate) { s = sat((R / info.maxRate - 0.9) * 1.2); if (s > 0.03) { d.svr -= 0.2 * s; d.rr -= 0.3 * s; out.rate.push({ di, k: 'dzp', s }); } }
  });
  return out;
}
const RATEN = {
  // El cuadro de la vancomicina tiene nombre propio; el de la morfina es liberación de histamina
  // sin más. Antes los dos salían con el mismo título ('síndrome del hombre rojo'), lo que atribuía
  // a la morfina un cuadro que no es el suyo y, con los dos a la vez, dejaba dos alertas idénticas en la lista.
  hist: ['Liberación de histamina por velocidad de inyección', 'La inyección rápida activa directamente los mastocitos (reacción no alérgica): rubor facial y torácico, prurito, hipotensión y espasmo torácico. Enlentecer la administración, antihistamínico H1 ± H2; no contraindica nuevas dosis.'],
  histVan: ['Síndrome del hombre rojo por infusión rápida', 'La infusión rápida de vancomicina activa directamente los mastocitos (reacción no alérgica, no es alergia a la vancomicina): rubor facial y torácico, prurito, hipotensión y espasmo torácico. Detener o enlentecer la infusión (≥ 60 min, ≤ 10 mg/min), antihistamínico H1 ± H2; no contraindica nuevas dosis ni obliga a cambiar de antibiótico.'],
  rigid: ['Rigidez torácica por bolo rápido de opioide', 'La inyección rápida de opioides potentes produce rigidez de la pared torácica con ventilación imposible. Administrar en 3–5 min; tratar con naloxona o bloqueo neuromuscular con ventilación.'],
  oto: ['Ototoxicidad por velocidad de furosemida', 'Velocidades > 4 mg/min elevan el pico y se asocian a tinnitus e hipoacusia, sobre todo con aminoglucósidos o insuficiencia renal.'],
  qt: ['Bolo rápido de ondansetrón', 'La inyección muy rápida causa mareo, alteraciones visuales transitorias y mayor prolongación del QT. Administrar en ≥ 30 s (ideal 3–5 min).'],
  kcl: ['Cloruro de potasio a velocidad arritmogénica', 'La llegada rápida de K⁺ al corazón despolariza el miocardio: bradiarritmias, FV o asistolia. Máximo 10 mEq/h por VVP y 20 mEq/h por CVC (hasta 40 mEq/h solo en emergencia con ECG continuo). Nunca en bolo.'],
  pht: ['Fenitoína EV demasiado rápida', 'Sobre 50 mg/min (25 en adultos mayores) el propilenglicol y el bloqueo de Nav cardíaco producen hipotensión, bradicardia, bloqueo AV y arritmias ventriculares. Monitorizar ECG y PA durante la carga.'],
  mg: ['Sulfato de magnesio demasiado rápido', 'El bolo rápido causa rubor, hipotensión, bradicardia y, en casos extremos, paro cardíaco. La carga se administra en 15–20 min.'],
  ca: ['Gluconato de calcio demasiado rápido', 'Sobre 200 mg/min: vasodilatación, hipotensión, bradicardia, arritmias y paro, en especial con digoxina.'],
  dzp: ['Diazepam EV demasiado rápido', 'Sobre 5 mg/min aumenta el riesgo de apnea e hipotensión (también por el propilenglicol).']
};
function ivAlerts(sim, idx, ive) {
  const out = []; const seen = {};
  // Cuando el mismo fármaco va en dos líneas (carga + mantención) los títulos salían idénticos y los
  // cuerpos distintos, así que no se podían fundir y parecían repetidos. El título identifica la línea.
  const linea = di => {
    const it = sim.reg[di]; if (!it) return '';
    if (sim.reg.filter(x => x.id === it.id).length < 2) return '';
    const D = DB[it.id], u = D.u;
    return it.mode === 'continua' ? ` (${fmtN(it.dose)} ${u}/h)`
      : it.mode === 'unica' ? ` (${fmtN(it.dose)} ${u}, dosis única)`
        : ` (${fmtN(it.dose)} ${u} c/${fmtN(it.tau)} h)`;
  };
  ive.rate.forEach(r => {
    const k = r.k + r.di; if (seen[k]) return; seen[k] = 1;
    // la vancomicina tiene su propia redacción para el mismo mecanismo
    const clave = r.k === 'hist' && sim.reg[r.di] && sim.reg[r.di].id === 'vancomicina' ? 'histVan' : r.k;
    const [ti, bo] = RATEN[clave];
    // el título lleva el fármaco delante: con dos fármacos que disparan la misma regla, la lista
    // mostraba dos veces el mismo texto y parecía una alerta repetida
    const nom = sim.reg[r.di] ? DB[sim.reg[r.di].id].n : null;
    out.push({ id: 'rate-' + k, sev: r.s > 0.5 ? 'grave' : 'moderada', type: 'Administración EV', title: (nom ? nom + linea(r.di) + ': ' : '') + ti + (r.v ? ` (${Math.round(r.v)} mEq/h)` : ''), drugs: [r.di], body: bo });
  });
  ive.local.forEach(l => {
    if (!l.on) return;
    const D = DB[sim.reg[l.di].id], i = l.info;
    if (i.issues.length) { const g = i.issues.some(x => x.s === 'grave'); out.push({ id: `prep-${l.di}`, sev: g ? 'grave' : 'moderada', type: 'Preparación EV', title: `${D.n}${linea(l.di)}: ${i.issues.length === 1 ? i.issues[0].t : i.issues.length + ' problemas de preparación o administración'}`, drugs: [l.di],
      body: `${i.issues.length > 1 ? i.issues.map(x => x.t).join('; ') + '. ' : ''}Acceso ${i.acc === 'vvp' ? 'venoso periférico' : 'venoso central'} · ${fmtN(i.c)} ${i.amtU}/mL · ${Math.round(i.osm)} mOsm/L · pH ${fmtN(i.pH)} · ${fmtN(i.mlh)} mL/h. Tabla: ${i.P.obs}` }); }
    if (i.acc === 'vvp' && l.ph * 1 > 55) out.push({ id: `phl-${l.di}`, sev: 'moderada', type: 'Sitio de infusión', title: `Alto riesgo de flebitis química: ${D.n}${linea(l.di)}`, drugs: [l.di], body: 'Osmolaridad, pH, concentración o carácter irritante elevados por vena periférica. Usar vena de gran calibre, diluir más, rotar el sitio o cambiar a CVC; vigilar con escala de flebitis (VIP).' });
  });
  return out;
}

/* ===== Riesgo de muerte y escalas pronósticas =====
   El índice comparativo de riesgo de muerte por causa y las escalas validadas (SOFA, qSOFA, CURB-65,
   NEWS2, MELD, King’s, CHA₂DS₂-VASc, HAS-BLED, Tisdale, PSS, COWS, KDIGO). */
/* ===================== RIESGO RELATIVO DE MUERTE POR CAUSA (v2, calibrado con literatura) =====================
   ln(RR) por causa = Σ componentes. Cada componente declara su origen:
   'lit' = coeficiente tomado o derivado directamente de un estudio (ver MSRC) · 'sup' = supuesto docente.
   Referencia (×1) = adulto joven sano. El total pondera cada causa por su participación aproximada en la mortalidad
   hospitalaria de adultos (supuesto). No es una probabilidad ni un pronóstico individual. */
const MSRC = {
  map: { a: 'Maheshwari et al., Intensive Care Med 2018', doi: '10.1007/s00134-018-5218-5', d: 'Sepsis en UCI (n = 8782): odds de muerte hospitalaria +11,4 % por cada mmHg de PAM promedio ponderada en el tiempo bajo 65 mmHg. Aquí se aplica a la PAM instantánea: β = ln(1,114) = 0,108 por mmHg.' },
  lac: { a: 'Shapiro et al., Ann Emerg Med 2005', doi: '10.1016/j.annemergmed.2004.12.006', d: 'Infección en urgencias (n = 1278): mortalidad 4,9 % (lactato < 2,5), 9,0 % (2,5–4) y 28,4 % (≥ 4 mmol/L). OR ≥ 4 vs < 2,5 ≈ 7,7, equivalente a β ≈ 0,55 por mmol/L sobre 2.' },
  sofa: { a: 'Singer et al., JAMA 2016 (Sepsis-3); Ferreira et al., JAMA 2001', doi: '10.1001/jama.2016.0287', doi2: '10.1001/jama.286.14.1754', d: 'SOFA ≥ 2 → mortalidad hospitalaria > 10 %; SOFA > 11 → > 80 %. Una logística que pasa por (2; 10 %) y (12; 85 %) da β = 0,393 por punto (OR 1,48/punto). Ambos anclajes son cotas («más de»), así que la curva es aproximada; Raith et al. (JAMA 2017; doi:10.1001/jama.2016.20328) confirman la discriminación del SOFA (AUROC 0,75) en 184 875 pacientes.' },
  k: { a: 'Einhorn et al., Arch Intern Med 2009', doi: '10.1001/archinternmed.2009.132', d: 'Muerte dentro de 1 día de un evento de hiperkalemia (n = 245 808): K⁺ 5,5–6,0 OR 10,3 y ≥ 6,0 OR 31,6 sin ERC; ERC 3: 5,35 y 19,5; ERC 4: 5,73 y 11,6; ERC 5: 2,31 y 8,02.' },
  glu: { a: 'NICE-SUGAR (Finfer et al.), N Engl J Med 2012', doi: '10.1056/NEJMoa1204942', d: 'UCI (n = 6026): hipoglucemia moderada (41–70 mg/dL) HR 1,41; grave (≤ 40) HR 2,10; grave sin insulina HR 3,84.' },
  na: { a: 'Corona et al., PLoS One 2013 (metaanálisis)', doi: '10.1371/journal.pone.0080451', d: '81 estudios (n = 850 222): hiponatremia RR 2,60 global y 2,48 en hospitalizados, con relación inversa a la natremia (metarregresión). Aquí RR 2,48 a Na⁺ 130 con pendiente lineal en escala log.' },
  qt: { a: 'Pickham et al., Crit Care Med 2012 (QTIP)', doi: '10.1097/CCM.0b013e318232db4a', d: 'Pacientes agudos: QTc > 500 ms OR 2,99 para mortalidad hospitalaria. Aquí β lineal desde 460 ms, de modo que a 500 ms el OR es 2,99.' },
  atc: { a: 'Hart et al., Ann Intern Med 2007 (metaanálisis)', doi: '10.7326/0003-4819-146-12-200706190-00007', d: 'FA no valvular: warfarina reduce el ACV 64 % y los antiplaquetarios 22 %. Se aplica a toda la carga trombótica, proporcional a la actividad simulada (actividad anticoagulante ≈ 50/100, la que alcanzan dosis terapéuticas de AVK, DOAC o HBPM en el modelo, equivale a protección completa).' },
  shock: { a: 'Shankar-Hari et al., JAMA 2016 (Sepsis-3)', doi: '10.1001/jama.2016.0289', d: 'Shock séptico (vasopresor + lactato > 2) mortalidad 42,3 % frente a > 10 % en sepsis: se usa para verificar que el modelo (SOFA + lactato + PAM) reproduce ese orden de magnitud, no como término adicional.' },
  fev: { a: 'Niven, Stelfox y Laupland, J Crit Care 2013 (metaanálisis)', doi: '10.1016/j.jcrc.2012.09.009', d: 'Tratar la fiebre no cambió la mortalidad en UCI (RR 0,98). Por eso la hipertermia solo pesa cuando es tóxica (serotoninérgica o SNM) o > 40,5 °C.' },
  sed: { a: 'Shehabi et al., Am J Respir Crit Care Med 2012', doi: '10.1164/rccm.201203-0522OC', d: 'Ventilados en UCI (n = 251, 14 736 evaluaciones RASS): cada evaluación con sedación profunda (RASS −3 a −5) en las primeras 48 h se asoció a HR 1,11 de muerte hospitalaria (IC 95 % 1,02–1,20), ajustado por APACHE II. Aquí β = ln(1,11) por unidad de coma farmacológico, mucho menor que el coma por enfermedad.' },
  pris: { a: 'Hemphill et al., Br J Anaesth 2019', doi: '10.1016/j.bja.2018.12.025', d: '168 casos publicados de síndrome por infusión de propofol: en adultos, la mortalidad se asocia de forma independiente a cambios del ECG, hipotensión, hiperkalemia, traumatismo craneoencefálico y una velocidad media sobre 5 mg/kg/h; la dosis acumulada se asocia al número de órganos comprometidos.' },
  hit: { a: 'Cuker et al., Blood Adv 2018 (guía ASH)', doi: '10.1182/bloodadvances.2018024489', d: 'Trombocitopenia inducida por heparina: anticuerpos que activan la plaqueta contra el complejo PF4–heparina, con riesgo de tromboembolismo marcadamente aumentado. Aquí pesa como carga trombótica que la propia heparina no protege.' },
  hpa: { a: 'Broersen et al., J Clin Endocrinol Metab 2015 (metaanálisis)', doi: '10.1210/jc.2015-1218', d: '74 estudios (n = 3753): insuficiencia suprarrenal tras corticoides en 2,4 % con dosis bajas y 21,5 % con dosis altas; por duración, 1,4 % bajo 28 días y 27,4 % sobre un año. Ninguna vía ni duración la descarta.' },
  mimic: { a: 'Johnson et al., Sci Data 2023 (MIMIC-IV); coeficiente estimado con el pipeline del simulador', doi: '10.1038/s41597-022-01899-x', d: 'Coeficiente reemplazado por el estimado en MIMIC-IV (modo calibrado). Solo se reemplaza cuando hay ≥ 10 pacientes con evento por parámetro y el término estuvo activo en ≥ 30 pacientes; los demás se multiplican por el factor global γ.' },
  nms: { a: 'Modi et al., Neurocrit Care 2016', doi: '10.1007/s12028-015-0162-5', d: 'SNM (n = 1346): mortalidad 5,6 %; la insuficiencia respiratoria fue el predictor independiente más fuerte. Se usa como referencia de magnitud.' }
};
// escala validada que respalda cada causa del índice (si existe); las causas sin escala quedan marcadas como supuesto docente
const CAUSESC = { shock: ['sofa', 'qsofa'], arr: ['chads', 'tisdale'], neuro: ['news2', 'pss', 'cows'], hem: ['hasbled'], trom: ['chads'], resp: ['news2', 'curb'], hipox: ['news2', 'curb'], neuro: ['news2', 'pss'], met: ['kings', 'hy', 'meld'], mof: ['sofa', 'kdigo', 'curb'] };
const MCAUSE = [
  { id: 'shock', n: 'Paro cardiorrespiratorio y shock', w: 0.2 },
  { id: 'arr', n: 'Arritmia maligna', w: 0.08 },
  { id: 'hem', n: 'Hemorragia', w: 0.07 },
  { id: 'trom', n: 'Trombosis (IAM, ACV isquémico, TEP)', w: 0.12 },
  { id: 'resp', n: 'Depresión o insuficiencia respiratoria', w: 0.1 },
  { id: 'hipox', n: 'Hipoxia o hipoperfusión cerebral', w: 0.04 },
  { id: 'neuro', n: 'Colapso neurológico', w: 0.08 },
  { id: 'eps', n: 'SEP y síndrome neuroléptico maligno', w: 0.005 },
  { id: 'met', n: 'Causa metabólica', w: 0.07 },
  { id: 'mof', n: 'Inflamación y falla multiorgánica', w: 0.18 },
  { id: 'dolor', n: 'Dolor no controlado (estrés simpático)', w: 0.005 },
  { id: 'ana', n: 'Anafilaxia y reacciones inmunológicas', w: 0.005 },
  { id: 'otras', n: 'Otras causas', w: 0.04 }
];
const MW = MCAUSE.reduce((a, c) => a + c.w, 0);
/* ---- Modo calibrado (MIMIC-IV): CAL = null usa los β de literatura; si no, {name, alpha, gamma, h, terms: {clave: {b, usar}}} ----
   Claves = nombres de pipeline/features.py. Un término con usar = true toma b; el resto se multiplica por gamma. */
// Generado con calibracion/conducto.py v4 sobre la demo abierta de MIMIC-IV 2.2 (ODbL v1.0): calibracion/calibracion_demo_mimic_iv_2.2.json
const CAL_DEMO = { name: 'MIMIC-IV Demo 2.2 · prueba funcional (98 pacientes, 10 con evento; muerte hospitalaria): no usar para conclusiones', demo: true, alpha: -2.93689, gamma: 0.19412, h: 'hosp', terms: {} };
let CAL = null;
function setCal(c) { CAL = c || null; }
function calFromJSON(j) {
  const g = j && (j.global || j); if (!g || g.gamma == null) throw new Error('El archivo no tiene el bloque global con gamma (salida de model.py).');
  // Un archivo con la estructura correcta pero cifras imposibles pasaba sin aviso y falseaba
  // toda la mortalidad sin que nada lo delatara en pantalla: mejor rechazarlo con un motivo.
  const gam = +g.gamma;
  if (!isFinite(gam) || gam <= 0 || gam > 5) throw new Error(`gamma = ${g.gamma} está fuera de lo posible (se espera un número entre 0 y 5).`);
  if (g.alpha != null && !isFinite(+g.alpha)) throw new Error(`alpha = ${g.alpha} no es un número.`);
  const terms = {}; let malos = 0, buenos = 0;
  Object.entries(g.coef || {}).forEach(([k, t]) => {
    if (!t || t.beta_fit == null) return;
    const b = +t.beta_fit;
    if (!isFinite(b)) { malos++; return; }   // se descarta el coeficiente, no el archivo entero
    buenos++; terms[k] = { b, usar: !!t.usar };
  });
  if (malos && !buenos) throw new Error(`ninguno de los ${malos} coeficientes es un número válido.`);
  const m = j.meta || {};
  // gamma y alpha se devuelven ya convertidos a número: antes podían llegar como texto ("0.8")
  // y multiplicar un logaritmo por una cadena daba NaN en toda la mortalidad.
  return { name: `${m.fuente || 'MIMIC-IV'} · ${m.pacientes || '?'} pacientes, ${g.pacientes_con_evento || '?'} con evento`, alpha: g.alpha != null ? +g.alpha : g.alpha, gamma: gam, h: /48/.test(m.desenlace || '') ? 48 : /hospital/.test(m.desenlace || '') ? 'hosp' : 24, terms, demo: (m.pacientes || 0) < 1000 || /demo|sint/i.test(m.fuente || ''), descartados: malos };
}
const SOFA_B = (Math.log(0.85 / 0.15) - Math.log(0.10 / 0.90)) / 10; // 0,393 por punto
function mortality(v, a, pt, M, reg, ive, ex) {
  a = a || {}; reg = reg || [];
  const C = pt.conds || {}; const st = id => (C[id] ? C[id].st : null);
  const has = (...ids) => reg.some(it => ids.includes(it.id));
  const R = {}; MCAUSE.forEach(c => (R[c.id] = { lr: 0, lit: 0, dr: [] }));
  let lpCal = 0;
  const calT = key => (CAL && key ? CAL.terms[key] : null);
  const push = (cat, label, l, src, key) => {
    if (!(l > 0)) return;
    if (CAL) { const t = calT(key); if (t && t.usar && t.lfun) { l = t.lfun(); src = 'mimic'; } else l *= CAL.gamma; if (key) lpCal += l; }
    R[cat].lr += l; if (src) R[cat].lit += l; R[cat].dr.push([label, l, src || null]); };
  const add = (cat, label, x, beta, src, key) => {
    if (!(x > 0)) return;
    const t = calT(key);
    if (CAL && t && t.usar) { const l = t.b * x; if (l > 0) { R[cat].lr += l; R[cat].lit += l; R[cat].dr.push([label, l, 'mimic']); } lpCal += l; return; }
    push(cat, label, beta * x, src, key); };
  const old = pt.age === 'mayor', preg = pt.age === 'emb';
  const clcr = M ? M.clcr : pt.clcr;
  // 1. shock / paro
  add('shock', `Hipotensión (PAM < ${Math.round(pt.age === 'ped' ? Math.max(38, M.MAP0 - 12) : 65)})`, (pt.age === 'ped' ? Math.max(38, M.MAP0 - 12) : 65) - v.map, Math.log(1.114), 'map', 'h_shock_map65');
  add('shock', 'Hiperlactatemia', v.lact - 2, 0.55, 'lac', 'h_shock_lac2');
  // umbral de 3 L/min para el adulto de 70 kg (gasto normal 5,2 en la escala en que se calibró el término); en otros tamaños se
  // compara el gasto llevado a esa escala, porque 3 L/min es bajo gasto en un adulto y gasto normal en un escolar
  add('shock', 'Bajo gasto cardíaco', (3 - v.co * 5.184 / (M && M.HR0 && M.SV0 ? M.HR0 * M.SV0 / 1000 : 5.184)) / 0.5, 0.4, null, 'h_shock_co3');
  add('shock', 'Bradicardia extrema', (40 - v.hr) / 10, 0.8, null, 'h_shock_hr40');
  add('shock', 'Taquicardia extrema', (v.hr - 150) / 15, 0.4, null, 'h_shock_hr150');
  push('shock', 'IC descompensada', st('icfer') === 'desc' ? 0.8 : st('icfep') === 'desc' ? 0.5 : 0);
  push('shock', 'IAM agudo', st('iam') === 'agudo' ? 0.8 : 0);
  push('shock', 'Edema pulmonar agudo', st('edemapulm') ? 0.5 : 0);
  push('shock', 'Edad ≥ 65', old ? 0.4 : 0);
  // 2. arritmia
  add('arr', 'QTc prolongado', v.qtc - 460, Math.log(2.99) / 40, 'qt', 'h_arr_qtc');
  if (v.k > 5.0) {
    const g = clcr >= 60 ? [10.32, 31.64] : clcr >= 30 ? [5.35, 19.52] : clcr >= 15 ? [5.73, 11.56] : [2.31, 8.02];
    const l = v.k < 5.75 ? Math.log(g[0]) * clamp((v.k - 5.0) / 0.75, 0, 1) : Math.log(g[0]) + (Math.log(g[1]) - Math.log(g[0])) * clamp((v.k - 5.75) / 0.5, 0, 1);
    const ta = calT('h_arr_k_a'), tb = calT('h_arr_k_b');
    if (ta && tb && ta.usar && tb.usar) { ta.lfun = () => ta.b * clamp((v.k - 5.0) / 0.75, 0, 1) + tb.b * clamp((v.k - 5.75) / 0.5, 0, 1); }
    push('arr', `Hiperkalemia${clcr < 60 ? ' (OR ajustado por ERC)' : ''}`, l, 'k', 'h_arr_k_a');
  }
  add('arr', 'Hipokalemia', (3.3 - v.k) / 0.3, 0.5, null, 'h_arr_k33');
  add('arr', 'Hipomagnesemia', (1.5 - v.mg) / 0.2, 0.3, null, 'h_arr_mg15');
  add('arr', 'Hipermagnesemia', (v.mg - 7) / 2, 0.6);
  add('arr', 'Bloqueo de canales Na⁺ cardíacos', neg(a.NAV || 0) / 0.15, 0.8);
  add('arr', 'Taquicardia > 150 lpm', (v.hr - 150) / 20, 0.4);
  // La carga arrítmica que calcula el propio modelo (bloqueo AV, automatismo anómalo, inestabilidad eléctrica por
  // intoxicación digitálica, etc.) no entraba al índice: solo entraban sus causas sueltas (QTc, K⁺, Mg²⁺, canal de Na⁺),
  // de modo que una toxicidad digitálica con arritmia franca no movía el riesgo. Anclado en la mortalidad de la
  // intoxicación digitálica con arritmia significativa (~2 veces). El término se solapa en parte con los anteriores,
  // lo que hace el índice conservador por exceso en ese escenario; se mantiene por ser el agregado que el modelo calcula.
  add('arr', 'Carga arrítmica del modelo', (v.arr - 25) / 25, Math.log(2) / 1, 'arr');
  add('arr', 'Bradicardia < 45 lpm', (45 - v.hr) / 10, 0.6);
  if (ive) ive.rate.forEach(r => { if (['kcl', 'pht', 'ca', 'mg'].includes(r.k)) add('arr', `Velocidad EV de ${DB[reg[r.di].id].n}`, r.s * 5, 0.9); });
  push('arr', 'QT largo de base', st('qtl') ? 0.6 : 0);
  push('arr', 'IAM', st('iam') === 'agudo' ? 0.9 : st('iam') ? 0.4 : 0);
  push('arr', 'Fibrilación auricular con RVR', st('fa') === 'rvr' ? 0.3 : 0);
  push('arr', 'Tirotoxicosis', st('hiper') === 'tox' ? 0.5 : 0);
  // 3. hemorragia
  add('hem', 'Riesgo hemorrágico (coagulación y plaquetas)', (v.bleed - 15) / 10, 0.45);
  add('hem', 'INR supraterapéutico', v.inr - 3, 0.4, null, 'h_hem_inr3');
  add('hem', 'Lesión de mucosa gástrica', (50 - v.mucosa) / 10, 0.3);
  push('hem', 'Cirrosis (várices)', st('cirr') === 'C' ? 0.8 : st('cirr') === 'B' ? 0.4 : 0);
  push('hem', 'Hemorragia posparto', st('embarazo') === 'hpp' ? 1.6 : 0);
  push('hem', 'Edad ≥ 65', old ? 0.3 : 0);
  // 4. trombosis (puntos tipo CHA₂DS₂-VASc; protección según Hart 2007)
  const tp = [];
  if (st('fa')) tp.push(['Fibrilación auricular', 1.4]);
  if (st('iam')) tp.push(['IAM ' + (st('iam') === 'agudo' ? 'agudo' : 'reciente'), st('iam') === 'agudo' ? 1.4 : 0.6]);
  if (preg) { const pp = st('embarazo') === 'parto' || st('embarazo') === 'hpp'; tp.push([pp ? 'Parto y puerperio' : 'Embarazo (hipercoagulabilidad)', pp ? 1.3 : ({ 1: 0.4, 2: 0.6, 3: 0.9 }[pt.trim || 3] || 0.9)]); }
  if (st('sepsis')) tp.push(['Sepsis', 0.6]);
  if (st('obes') === 'o3') tp.push(['Obesidad mórbida', 0.5]);
  if (st('icfer') || st('icfep')) tp.push(['Insuficiencia cardíaca', 0.4]);
  if (old) tp.push(['Edad ≥ 65', 0.5]);
  if (st('dm1') || st('dm2')) tp.push(['Diabetes', 0.3]);
  if (st('hta')) tp.push(['Hipertensión', st('hta') === 'comp' ? 0.2 : 0.4]);
  if (st('dislip') === 'noc') tp.push(['Dislipidemia no controlada', 0.2]);
  const antiplat = clamp((100 - v.plt) / 70, 0, 1);
  const acF = clamp(v.anticoag / 50, 0, 1); // ≈ 50/100 = anticoagulación terapéutica en el modelo
  const prot = clamp(0.64 * acF + 0.22 * antiplat * (1 - 0.64 * acF), 0, 0.8);
  tp.forEach(([l, x]) => push('trom', l, x));
  if (prot > 0.02 && R.trom.lr > 0) { const red = -Math.log(1 - prot); const eff = Math.min(red, R.trom.lr); R.trom.lr -= eff; R.trom.lit += 0; R.trom.dr.push([`Protección antitrombótica −${Math.round(prot * 100)} %`, 0, 'atc']); }
  // v64. Efectos dependientes del tiempo de exposición. La trombosis de la HIT va DESPUÉS de la protección
  // antitrombótica, porque es precisamente la trombosis que ocurre con el paciente anticoagulado con heparina.
  if (ex) {
    const EX = ex;
    // la acidosis, la hiperkalemia y el bajo gasto del síndrome ya pesan por sus propios términos: aquí va el resto
    push('mof', 'Síndrome por infusión de propofol', 0.45 * EX.pris, 'pris');
    push('trom', 'Trombocitopenia inducida por heparina (trombosis)', 1.1 * EX.hit, 'hit');
    const estres = !!(st('sepsis') || st('iam') || st('neumonia') === 'sepsis' || st('epi') === 'crisis');
    push('met', 'Insuficiencia suprarrenal por supresión del eje', (estres ? 1.0 : 0.35) * EX.def, 'hpa');
    push('met', 'Hipertermia maligna', 1.6 * (EX.mh || 0), null);
    add('shock', 'Retención hídrica por glitazona con insuficiencia cardíaca', (st('icfer') || st('icfep')) ? (v.edema - 25) / 15 : 0, 0.5);
  }
  add('trom', 'Inhibición de COX-2 (AINE)', neg(a.COX2 || 0) * (st('iam') || st('icfer') || old ? 1 : 0.4), 0.4);
  // 5. respiratoria
  add('resp', 'Hipercapnia', (v.paco2 - 50) / 8, 0.6, null, 'h_resp_paco2');
  add('resp', 'Bradipnea', (10 - v.rr) / 2, 0.5, null, 'h_resp_rr10');
  add('resp', 'Hipoxemia', (92 - v.spo2) / 4, 0.55, null, 'h_resp_spo292');
  add('resp', 'Rigidez torácica', (v.rigid - 30) / 20, 0.6);
  add('resp', 'Broncoespasmo', (70 - v.bronch) / 10, 0.5);
  add('resp', 'Debilidad neuromuscular', (50 - v.tone) / 15, 0.4);
  push('resp', 'EPOC', st('epoc') === 'exa' ? 0.6 : st('epoc') ? 0.2 : 0);
  push('resp', 'Crisis asmática', st('asma') === 'crisis' ? 0.5 : 0);
  // 6. hipoxia / hipoperfusión cerebral
  add('hipox', 'Hipoxémica (SpO₂ < 88 %)', (88 - v.spo2) / 4, 0.7, null, 'h_hipox_spo288');
  add('hipox', 'Isquémica (PAM < 60)', (60 - v.map) / 8, 0.7, null, 'h_hipox_map60');
  add('hipox', 'Neuroglucopénica (glucemia < 40)', (40 - v.glu) / 8, 0.5, null, 'h_hipox_glu40');
  // 7. neurológica
  const comaAll = Math.max(0, (2.5 - v.sas) / 0.5), comaDz = Math.max(0, (2.5 - (v.sasDz != null ? v.sasDz : v.sas)) / 0.5);
  add('neuro', 'Coma por enfermedad o toxicidad (SAS ≤ 2)', comaDz, 0.6, null, 'h_neuro_coma');
  add('neuro', 'Coma farmacológico (sedación profunda)', comaAll - comaDz, Math.log(1.11), 'sed', 'h_neuro_coma_sed');
  add('neuro', 'Umbral convulsivo reducido', (60 - v.seiz) / 12, 0.6);
  add('neuro', 'Toxicidad serotoninérgica', (v.sero - 55) / 10, 0.5);
  const toxic = v.sero > 40 || v.eps > 40;
  add('neuro', toxic ? 'Hipertermia tóxica' : 'Hipertermia extrema', toxic ? (v.temp - 39) / 0.7 : (v.temp - 40.5) / 0.7, 0.7, 'fev', toxic ? null : 'h_neuro_temp405');
  add('neuro', 'Hipotermia', (35 - v.temp) / 1, 0.5, null, 'h_neuro_temp35');
  add('neuro', 'Hiponatremia', 135 - v.na, Math.log(2.48) / 5, 'na', 'h_neuro_na135');
  add('neuro', 'Hipernatremia', (v.na - 150) / 5, 0.5, null, 'h_neuro_na150');
  add('neuro', 'Crisis hipertensiva (ACV hemorrágico)', (v.map - 130) / 10 * (1 + v.anticoag / 100), 0.6, null, 'h_neuro_map130');
  push('neuro', 'Estatus o crisis convulsiva', st('epi') === 'crisis' ? 1 : 0);
  push('neuro', 'Encefalopatía hepática', (st('cirr') === 'C' || st('hepa') === 'grave') && (pos(a.GABAA || 0) > 0.1 || pos(a.MOR || 0) > 0.1) ? 0.6 : 0);
  // 8. SEP / SNM
  add('eps', 'Distonía aguda (laríngea)', (v.eps - 50) / 15, 0.4);
  if (v.eps > 40 && (v.temp > 38 || v.rigid > 20)) add('eps', 'Síndrome neuroléptico maligno', (v.eps - 40) / 20 + Math.max(0, v.temp - 38), 0.8, 'nms');
  // 9. metabólica
  if (v.glu < 70) { const insulin = has('insulina'); const l = v.glu > 40 ? Math.log(1.41) * clamp((70 - v.glu) / 15, 0, 1) : Math.log(insulin ? 2.10 : 3.84); const gk = v.glu > 40 ? 'h_met_glu_mod' : 'h_met_glu_sev', tg = calT(gk); if (tg && tg.usar) tg.lfun = () => tg.b * (v.glu > 40 ? clamp((70 - v.glu) / 15, 0, 1) : 1);
    push('met', v.glu > 40 ? 'Hipoglucemia moderada' : insulin ? 'Hipoglucemia grave' : 'Hipoglucemia grave espontánea', l, 'glu', gk); }
  add('met', 'Hiperglucemia extrema', (v.glu - 350) / 100, 0.5, null, 'h_met_glu350');
  add('met', 'Acidosis láctica', (v.lact - 4) / 2, 0.2, null, 'h_met_lac4');
  add('met', 'Falla hepática (bilirrubina)', v.inr > 1.8 ? (v.bd + v.bi - 3) / 3 : 0, 0.5, null, 'h_met_bili');
  add('met', 'Necrosis hepatocelular', (v.alt - 1000) / 1500, 0.4, null, 'h_met_alt');
  add('met', 'Tormenta tiroidea', (v.metab - 140) / 15, 0.5);
  add('met', 'Mixedema', v.temp < 35.5 ? (70 - v.metab) / 10 : 0, 0.5);
  add('met', 'Hipocalcemia', (7.5 - v.ca) / 0.5, 0.5, null, 'h_met_ca75');
  add('met', 'Hipercalcemia', (v.ca - 12) / 1, 0.5, null, 'h_met_ca12');
  add('met', 'Toxicidad salicílica', pos(a.SALTOX || 0) * 3, 1);
  push('met', 'Cetoacidosis o estado hiperosmolar', st('dm1') === 'cad' ? 1.2 : st('dm2') === 'ehh' ? 1.5 : 0);
  // 10. falla multiorgánica: SOFA estimado con β de Sepsis-3/Ferreira
  const sofa = [];
  sofa.push(['respiratorio', v.spo2 >= 96 ? 0 : v.spo2 >= 92 ? 1 : v.spo2 >= 88 ? 2 : v.spo2 >= 84 ? 3 : 4]);
  sofa.push(['coagulación', v.inr < 1.5 ? 0 : v.inr < 2 ? 1 : v.inr < 3 ? 2 : v.inr < 5 ? 3 : 4]);
  const bt = v.bd + v.bi; sofa.push(['hepático', bt < 1.2 ? 0 : bt < 2 ? 1 : bt < 6 ? 2 : bt < 12 ? 3 : 4]);
  let cv = v.map >= 70 ? 0 : 1;
  reg.forEach(it => { if (it.id === 'noradrenalina' || it.id === 'adrenalina') cv = Math.max(cv, it.dose > 0.1 ? 4 : 3); });
  sofa.push(['cardiovascular', cv]);
  sofa.push(['neurológico', v.sas >= 4 ? 0 : v.sas >= 3 ? 1 : v.sas >= 2 ? 3 : 4]);
  sofa.push(['renal', v.diur < 8 ? 4 : v.diur < 21 ? 3 : v.gfr >= 80 ? 0 : v.gfr >= 45 ? 1 : v.gfr >= 25 ? 2 : v.gfr >= 15 ? 3 : 4]);
  const ST = sofa.reduce((x, y) => x + y[1], 0);
  sofa.filter(x => x[1] > 0).forEach(([o, p]) => add('mof', `SOFA ${o} ${p}`, p, SOFA_B, 'sofa', 'sofa_total'));
  add('mof', 'Respuesta inflamatoria sistémica', (v.infl - 140) / 40, 0.3);
  // 11. dolor
  const stress = st('iam') || st('hta') === 'crisis' || st('icfer') === 'desc' || old ? 2 : 1;
  add('dolor', 'Dolor intenso no controlado', (v.eva - 6) / 2 * stress, 0.25);
  // 12. anafilaxia / inmunológica
  if (st('alergia') === 'ana') push('ana', 'Anafilaxia en curso', 2.5);
  if (st('alergia')) {
    const al = C.alergia.allergen || 'blac';
    if (al === 'blac') { if (has('amoxicilina', 'amoxiclav')) push('ana', 'Exposición al alérgeno (penicilina)', 2.5); else if (has('ceftriaxona')) push('ana', 'Reactividad cruzada (cefalosporina)', 0.8); }
    if (al === 'aine' && has('ibuprofeno', 'aas')) push('ana', 'Exposición al alérgeno (AINE)', 2.3);
    if (al === 'opio' && pos(a.MOR || 0) > 0.05) push('ana', 'Exposición a opioide', 0.8);
  }
  if (R.ana.lr > 0 && (pos(a.A1 || 0) > 0.2 || pos(a.B2 || 0) > 0.2)) { R.ana.lr = Math.max(0, R.ana.lr - 1.2); R.ana.dr.push(['Adrenalina activa (protege)', 0, null]); }
  add('ana', 'Reacción histaminérgica intensa', (v.histR - 50) / 25, 0.3);
  const out = MCAUSE.map(c => { const r = R[c.id]; const rr = Math.exp(Math.min(Math.max(r.lr, 0), Math.log(500)));
    const lit = r.dr.reduce((s, d) => s + (d[2] && d[1] > 0 ? d[1] : 0), 0), tot = r.dr.reduce((s, d) => s + Math.max(0, d[1]), 0);
    return { id: c.id, n: c.n, w: c.w, rr, litFrac: tot > 0 ? lit / tot : null, dr: r.dr.filter(d => d[1] > 0 || d[0].startsWith('Protección') || d[0].startsWith('Adrenalina')).sort((x, y) => y[1] - x[1]).slice(0, 3) }; });
  const total = out.reduce((s, c) => s + c.w * c.rr, 0) / MW;
  const pCal = CAL ? 1 / (1 + Math.exp(-(CAL.alpha + lpCal))) : null;
  return { causes: out, total, sofa: ST, pSofa: 1 / (1 + Math.exp(-(Math.log(0.1 / 0.9) + SOFA_B * (ST - 2)))), pCal, cal: CAL ? { name: CAL.name, h: CAL.h, gamma: CAL.gamma, demo: CAL.demo } : null };
}


/* ===================== ESCALAS PRONÓSTICAS COMPLEMENTARIAS (v10) =====================
   Cada escala se calcula desde el monitor del simulador; se marca la recomendada según el contexto del paciente. */
const SCSRC = {
  news2: { a: 'Royal College of Physicians, NEWS2 (2017); Smith et al., Resuscitation 2013', doi: '10.1016/j.resuscitation.2012.12.016', d: 'NEWS discrimina muerte a 24 h con AUROC 0,894 en 35 585 ingresos médicos agudos. 0–4 bajo; 3 en un parámetro, bajo-medio; 5–6 medio (respuesta urgente); ≥ 7 alto (respuesta de emergencia).' },
  qsofa: { a: 'Seymour et al., JAMA 2016; Freund et al., JAMA 2017', doi: '10.1001/jama.2016.20329', doi2: '10.1001/jama.2016.0288', d: 'Urgencias con sospecha de infección (n = 879): mortalidad hospitalaria 3 % con qSOFA < 2 y 24 % con qSOFA ≥ 2.' },
  meld: { a: 'Kamath et al., Hepatology 2001; Wiesner et al., Gastroenterology 2003', doi: '10.1053/gast.2003.50016', doi2: '10.1053/jhep.2001.22172', d: 'Mortalidad a 3 meses en lista de trasplante (n = 3437): 1,9 % (< 9), 6,0 % (10–19), 19,6 % (20–29), 52,6 % (30–39), 71,3 % (≥ 40).' },
  charlson: { a: 'Charlson et al., J Chronic Dis 1987', doi: '10.1016/0021-9681(87)90171-8', d: 'Índice de comorbilidad ajustado por edad; sobrevida estimada a 10 años = 0,983^(e^(0,9·ICC)).' },
  hy: { a: 'Hy Zimmerman; FDA, Guidance for Industry: Drug-Induced Liver Injury (2009)', doi: '10.1038/clpt.2011.58', d: 'Lesión hepatocelular (ALT ≥ 3× LSN) con bilirrubina total ≥ 2× LSN y sin colestasis (FA < 2× LSN) implica ~10 % de muerte o trasplante. Es un criterio de seguridad de fármacos, no una escala de puntaje.' },
  kings: { a: 'O\u2019Grady et al., Gastroenterology 1989', doi: '10.1016/0016-5085(89)90081-4', d: 'Falla hepática aguda por paracetamol: pH < 7,30 tras reanimación, o bien INR > 6,5 junto con creatinina > 3,4 mg/dL y encefalopatía grado III–IV. Identifica a quienes no sobreviven sin trasplante.' },
  kdigo: { a: 'KDIGO Clinical Practice Guideline for Acute Kidney Injury (2012)', doi: '10.1038/kisup.2012.1', d: 'Estadio 1: creatinina 1,5–1,9× basal o aumento ≥ 0,3 mg/dL, o diuresis < 0,5 mL/kg/h. Estadio 2: 2,0–2,9× basal. Estadio 3: ≥ 3× basal, creatinina ≥ 4,0 mg/dL o diuresis < 0,3 mL/kg/h.' },
    chads: { a: 'Lip et al., Chest 2010; Friberg et al., Eur Heart J 2012', doi: '10.1378/chest.09-1584', d: 'Fibrilación auricular no valvular: el puntaje estima el riesgo anual de ictus. Con ≥ 2 (hombres) o ≥ 3 (mujeres) se recomienda anticoagulación oral.' },
  hasbled: { a: 'Pisters et al., Chest 2010', doi: '10.1378/chest.10-0134', d: 'Riesgo de sangrado mayor bajo anticoagulación. ≥ 3 indica alto riesgo: no contraindica anticoagular, sino que obliga a corregir factores modificables y controlar más de cerca.' },
  curb: { a: 'Lim et al., Thorax 2003', doi: '10.1136/thorax.58.5.377', d: 'Neumonía adquirida en la comunidad: 0–1 manejo ambulatorio, 2 ingreso, ≥ 3 valorar UCI. Mortalidad a 30 días de 0,6 % (0) a 27,8 % (4–5).' },
  cows: { a: 'Wesson y Ling, J Psychoactive Drugs 2003 (Clinical Opiate Withdrawal Scale)', doi: '10.1080/02791072.2003.10400007', d: 'Gradúa la abstinencia de opioides con 11 ítems (0–48): 5–12 leve, 13–24 moderada, 25–36 moderadamente grave, > 36 grave. En el adulto la abstinencia de opioides rara vez es mortal por sí misma, a diferencia de la de alcohol o benzodiacepinas; lo que la hace peligrosa es el abandono del tratamiento y la reanudación del consumo.' },
  tisdale: { a: 'Tisdale et al., Circ Cardiovasc Qual Outcomes 2013', doi: '10.1161/CIRCOUTCOMES.113.000152', d: 'Riesgo de prolongación del QTc (QTc > 500 ms o aumento > 60 ms) en pacientes hospitalizados (desarrollo n = 900, validación n = 300; estadístico C 0,823). 0–6 bajo, 7–10 moderado, ≥ 11 alto: la incidencia en la validación fue 15 %, 37 % y 73 %.' },
    pss: { a: 'Persson et al., Clin Toxicol 1998 (IPCS/EAPCCT)', doi: '10.3109/15563659809028940', d: 'Poisoning Severity Score: 0 ninguno, 1 leve, 2 moderado, 3 grave, 4 fatal; se gradúa por el órgano más afectado. No entrega una probabilidad.' }
};
function prognosticScales(v, pt, M, reg, base) {
  const C = pt.conds || {}, st = id => (C[id] ? C[id].st : null), out = [];
  reg = reg || [];
  // COWS: gravedad de la abstinencia de opioides
  if (v.wd > 2 || st('opdep')) {
    const w = v.wd / 100, ci = [];
    const pulso = v.hr > 120 ? 4 : v.hr > 100 ? 2 : v.hr > 80 ? 1 : 0;
    const pupila = v.pupil >= 6 ? 5 : v.pupil >= 5 ? 2 : v.pupil >= 4.2 ? 1 : 0;
    const gi = v.nausea > 70 ? 5 : v.nausea > 50 ? 3 : v.nausea > 30 ? 2 : v.nausea > 15 ? 1 : 0;
    const temblor = v.tremor > 60 ? 4 : v.tremor > 35 ? 2 : v.tremor > 12 ? 1 : 0;
    const inquiet = v.anx > 70 ? 5 : v.anx > 45 ? 3 : v.anx > 25 ? 1 : 0;
    const ansiedad = v.anx > 70 ? 4 : v.anx > 45 ? 2 : v.anx > 25 ? 1 : 0;
    const dolor = v.eva > 6 ? 4 : v.eva > 4 ? 2 : v.eva > 2 ? 1 : 0;
    const sudor = w > 0.7 ? 4 : w > 0.45 ? 2 : w > 0.2 ? 1 : 0;
    // ítems que el simulador no mide por separado (lagrimeo, bostezos, piloerección): se derivan de la intensidad
    const lagrim = w > 0.6 ? 4 : w > 0.35 ? 2 : w > 0.15 ? 1 : 0;
    const bostezo = w > 0.6 ? 4 : w > 0.35 ? 2 : w > 0.15 ? 1 : 0;
    const piel = w > 0.65 ? 5 : w > 0.4 ? 3 : 0;
    [['pulso', pulso], ['sudoración', sudor], ['inquietud', inquiet], ['pupila', pupila], ['dolores', dolor],
     ['lagrimeo', lagrim], ['molestia digestiva', gi], ['temblor', temblor], ['bostezos', bostezo],
     ['ansiedad', ansiedad], ['piloerección', piel]].forEach(([n, p]) => { if (p > 0) ci.push(`${n} ${p}`); });
    const cw = pulso + sudor + inquiet + pupila + dolor + lagrim + gi + temblor + bostezo + ansiedad + piel;
    out.push({ id: 'cows', n: 'COWS (abstinencia de opioides)', ctx: 'Paciente con dependencia a opioides, en retirada o tras un antagonista', score: cw, unit: '/48',
      risk: cw > 36 ? 'grave' : cw >= 25 ? 'moderadamente grave' : cw >= 13 ? 'moderada' : cw >= 5 ? 'leve' : 'ausente',
      p: null, lvl: cw >= 25 ? 3 : cw >= 13 ? 2 : cw >= 5 ? 1 : 0,
      detail: ci.length ? ci.join(' · ') : 'sin signos de abstinencia' });
  }
  // Tisdale: riesgo de prolongación del QTc en el paciente hospitalizado
  {
    const qtd = reg.filter(it => { const D = DB[it.id]; return D.qtd || (D.tg || []).some(t => t[0] === 'HERG'); }).length;
    const loop = reg.some(it => (DB[it.id].tg || []).some(t => t[0] === 'NKCC2'));
    const ti = [];
    if (pt.yrs != null && pt.yrs >= 68) ti.push(['edad ≥ 68', 1]);
    if (pt.sex === 'F') ti.push(['sexo femenino', 1]);
    if (loop) ti.push(['diurético de asa', 1]);
    if (v.k <= 3.5) ti.push([`K⁺ ${nf2(v.k)}`, 2]);
    if (base && base.qtc >= 450) ti.push(['QTc basal ≥ 450', 2]);
    if (st('iam')) ti.push(['infarto agudo', 2]);
    if (qtd >= 2) ti.push([`${qtd} fármacos que prolongan el QT`, 3]);
    else if (qtd === 1) ti.push(['un fármaco que prolonga el QT', 3]);
    if (st('sepsis')) ti.push(['sepsis', 3]);
    if (st('icfer') || st('icfep')) ti.push(['insuficiencia cardiaca', 3]);
    const ts = ti.reduce((a, b) => a + b[1], 0);
    if (ts > 0) out.push({ id: 'tisdale', n: 'Tisdale (riesgo de QTc largo)', ctx: 'Paciente hospitalizado que recibe fármacos que prolongan el QT', score: ts, unit: '/21',
      risk: ts >= 11 ? 'alto' : ts >= 7 ? 'moderado' : 'bajo', p: ts >= 11 ? 0.73 : ts >= 7 ? 0.37 : 0.15, pL: 'de prolongación del QTc', lvl: ts >= 11 ? 3 : ts >= 7 ? 2 : 0,
      detail: ti.map(x => `${x[0]} ${x[1]}`).join(' · ') + ` · QTc actual ${Math.round(v.qtc)} ms` });
  }
  // NEWS2 (escala 1 de SpO₂, sin oxígeno suplementario)
  const n2 = [];
  n2.push(['FR', v.rr <= 8 ? 3 : v.rr <= 11 ? 1 : v.rr <= 20 ? 0 : v.rr <= 24 ? 2 : 3]);
  n2.push(['SpO₂', v.spo2 <= 91 ? 3 : v.spo2 <= 93 ? 2 : v.spo2 <= 95 ? 1 : 0]);
  n2.push(['PAS', v.sbp <= 90 ? 3 : v.sbp <= 100 ? 2 : v.sbp <= 110 ? 1 : v.sbp < 220 ? 0 : 3]);
  n2.push(['FC', v.hr <= 40 ? 3 : v.hr <= 50 ? 1 : v.hr <= 90 ? 0 : v.hr <= 110 ? 1 : v.hr <= 130 ? 2 : 3]);
  n2.push(['conciencia', v.sas >= 3.5 && v.sas < 5 ? 0 : 3]);
  n2.push(['T°', v.temp <= 35 ? 3 : v.temp <= 36 ? 1 : v.temp <= 38 ? 0 : v.temp <= 39 ? 1 : 2]);
  const news = n2.reduce((a, b) => a + b[1], 0), single3 = n2.some(x => x[1] === 3);
  out.push({ id: 'news2', n: 'NEWS2', ctx: 'Paciente hospitalizado o en urgencias (no crítico)', score: news, unit: '/20',
    risk: news >= 7 ? 'alto' : news >= 5 ? 'medio' : single3 ? 'bajo-medio' : 'bajo', p: null, lvl: news >= 7 ? 3 : news >= 5 ? 2 : single3 ? 1 : 0,
    detail: n2.filter(x => x[1] > 0).map(x => `${x[0]} ${x[1]}`).join(' · ') });
  // qSOFA
  const q = (v.rr >= 22 ? 1 : 0) + (v.sbp <= 100 ? 1 : 0) + (v.sas < 3.5 || v.sas >= 5 ? 1 : 0);
  out.push({ id: 'qsofa', n: 'qSOFA', ctx: 'Sospecha de infección fuera de la UCI', score: q, unit: '/3', risk: q >= 2 ? 'alto' : 'bajo', p: q >= 2 ? 0.24 : 0.03, pL: 'mortalidad hospitalaria', lvl: q >= 2 ? 3 : q === 1 ? 1 : 0, detail: '' });
  // MELD (creatinina estimada desde la FG del simulador)
  const cr = clamp(v.creat != null ? v.creat : 0.9, 1, 4), bt = Math.max(1, v.bd + v.bi), inr = Math.max(1, v.inr);
  const meld = Math.round(10 * (0.957 * Math.log(cr) + 0.378 * Math.log(bt) + 1.12 * Math.log(inr) + 0.643));
  out.push({ id: 'meld', n: 'MELD', ctx: 'Hepatopatía crónica', score: meld, unit: '', risk: meld >= 30 ? 'muy alto' : meld >= 20 ? 'alto' : meld >= 10 ? 'intermedio' : 'bajo',
    p: meld >= 40 ? 0.713 : meld >= 30 ? 0.526 : meld >= 20 ? 0.196 : meld >= 10 ? 0.06 : 0.019, pL: 'mortalidad a 3 meses', lvl: meld >= 30 ? 3 : meld >= 20 ? 2 : meld >= 10 ? 1 : 0,
    detail: `creatinina ≈ ${cr.toFixed(1)} · bilirrubina ${bt.toFixed(1)} · INR ${inr.toFixed(1)}` });
  // Charlson ajustado por edad (desde los antecedentes)
  const ch = [];
  if (st('iam')) ch.push(['infarto', 1]); if (st('icfer') || st('icfep')) ch.push(['insuficiencia cardíaca', 1]);
  if (st('epoc') || st('asma')) ch.push(['enfermedad pulmonar crónica', 1]); if (st('ar')) ch.push(['enfermedad del tejido conectivo', 1]);
  if (st('dm1') || st('dm2')) ch.push(['diabetes', 1]); if (st('erc')) ch.push(['enfermedad renal moderada-grave', 2]);
  if (st('cirr')) ch.push(st('cirr') === 'A' ? ['hepatopatía leve', 1] : ['hepatopatía moderada-grave', 3]);
  if (reg.some(it => it.id === 'tld')) ch.push(['VIH', 3]);
  const yrs = pt.yrs != null ? pt.yrs : (pt.age === 'mayor' ? 72 : pt.age === 'ped' ? 9 : 35);
  const agep = yrs >= 80 ? 4 : yrs >= 70 ? 3 : yrs >= 60 ? 2 : yrs >= 50 ? 1 : 0; if (agep) ch.push([`edad ${yrs} años`, agep]);
  const cci = ch.reduce((a, b) => a + b[1], 0);
  out.push({ id: 'charlson', n: 'Charlson', ctx: 'Pronóstico a largo plazo por comorbilidad', score: cci, unit: '', risk: cci >= 5 ? 'alto' : cci >= 3 ? 'intermedio' : 'bajo',
    p: 1 - Math.pow(0.983, Math.exp(0.9 * cci)), pL: 'mortalidad a 10 años', lvl: cci >= 5 ? 3 : cci >= 3 ? 2 : cci >= 1 ? 1 : 0, detail: ch.map(x => `${x[0]} ${x[1]}`).join(' · '), static: 1 });
  // PSS (intoxicaciones): grado por el órgano más afectado
  const tox = Object.keys(C).some(k => CB[k] && CB[k].g === 'tx');
  // Los umbrales hemodinámicos y respiratorios se expresan respecto del basal del propio paciente, porque los
  // valores normales del niño (frecuencias altas, presión baja) marcarían como grave a un niño sano.
  const sbp0 = base && base.sbp ? base.sbp : 120, hr0 = base && base.hr ? base.hr : 72, rr0 = base && base.rr ? base.rr : 14;
  const rSbp = v.sbp / sbp0, rHr = v.hr / hr0, rRr = v.rr / rr0;
  const g3 = v.sas <= 1.5 || v.seiz < 40 || rSbp < 0.67 || rHr < 0.56 || rHr > 2.08 || v.qtc > 520 || v.spo2 < 85 || v.glu < 45 || v.temp > 40 || v.k > 6.5 || v.k < 2.5 || v.alt > 1000 || v.inr > 3 || v.lact > 6 || (v.qrs || 90) > 140;
  const g2 = v.sas <= 2.5 || v.sas >= 6 || v.seiz < 60 || rSbp < 0.75 || rHr < 0.69 || rHr > 1.81 || v.qtc > 490 || v.spo2 < 90 || v.glu < 60 || v.temp > 39 || v.k > 6 || v.k < 3 || v.alt > 200 || v.inr > 2 || v.lact > 4 || (v.qrs || 90) > 120 || rRr < 0.57;
  const g1 = v.sas < 3.5 || v.sas >= 5 || rHr > 1.53 || rSbp < 0.83 || v.nausea > 40 || v.tremor > 30 || v.pupil < 2 || v.pupil > 6 || v.temp > 38;
  const pss = g3 ? 3 : g2 ? 2 : g1 ? 1 : 0;
  out.push({ id: 'pss', n: 'PSS', ctx: 'Intoxicación aguda', score: pss, unit: '/4', risk: ['ninguno', 'leve', 'moderado', 'grave', 'fatal'][pss], p: null, lvl: pss, detail: 'grado aproximado desde el monitor (órgano más afectado)' });
  /* ---- Daño agudo asociado a fármaco ---- */
  const ULN_ALT = 45, ULN_BT = 1.2, ULN_ALP = 130;
  const btot = v.bd + v.bi, altR = v.alt / ULN_ALT, alpR = v.alp / ULN_ALP;
  const R = alpR > 0 ? altR / alpR : 99;                      // patrón: ≥ 5 hepatocelular, ≤ 2 colestásico
  // Ley de Hy: lesión hepatocelular con ictericia y sin colestasis que la explique
  if (altR >= 2 || btot >= 1.5 * ULN_BT) {
    const hy = altR >= 3 && btot >= 2 * ULN_BT && alpR < 2;
    out.push({ id: 'hy', n: 'Ley de Hy', ctx: 'Daño hepático inducido por fármaco', score: hy ? 'cumple' : 'no cumple', unit: '',
      risk: hy ? 'alto' : altR >= 3 ? 'transaminasas elevadas sin ictericia' : 'bajo', p: hy ? 0.10 : null, pL: 'muerte o trasplante',
      lvl: hy ? 3 : altR >= 3 ? 1 : 0,
      detail: `ALT ${(altR).toFixed(1)}× LSN · bilirrubina total ${(btot / ULN_BT).toFixed(1)}× LSN · FA ${alpR.toFixed(1)}× LSN · patrón R ${R > 20 ? '> 20' : R.toFixed(1)} (${R >= 5 ? 'hepatocelular' : R <= 2 ? 'colestásico' : 'mixto'})` });
  }
  // Criterios del King's College en falla hepática aguda por paracetamol
  const para = st('txpara') || reg.some(it => it.id === 'paracetamol');
  if (para && (altR >= 3 || v.inr >= 1.5)) {
    const enceph = v.sas <= 2.5;                               // grado III–IV aproximado desde la sedación-agitación
    const kc = v.ph < 7.30 || (v.inr > 6.5 && v.creat > 3.4 && enceph);
    const crit = [v.ph < 7.30 ? 'pH < 7,30' : null, v.inr > 6.5 ? 'INR > 6,5' : null, v.creat > 3.4 ? 'creatinina > 3,4' : null, enceph ? 'encefalopatía III–IV' : null].filter(Boolean);
    out.push({ id: 'kings', n: 'King’s College', ctx: 'Falla hepática aguda por paracetamol', score: kc ? 'cumple' : 'no cumple', unit: '',
      risk: kc ? 'criterio de trasplante' : 'no cumple criterio', p: null, lvl: kc ? 3 : crit.length ? 1 : 0,
      detail: `pH ${v.ph.toFixed(2)} · INR ${v.inr.toFixed(1)} · creatinina ${v.creat.toFixed(1)} · SAS ${v.sas.toFixed(1)}${crit.length ? ' → ' + crit.join(', ') : ''}` });
  }
  // KDIGO: estadio de lesión renal aguda por creatinina y diuresis
  const cr0 = base && base.creat ? base.creat : 0.9, rel = v.creat / cr0, uo = v.diur / Math.max(30, pt.w || 70);
  const kd = v.creat >= 4 || rel >= 3 || uo < 0.3 ? 3 : rel >= 2 ? 2 : rel >= 1.5 || v.creat - cr0 >= 0.3 || uo < 0.5 ? 1 : 0;
  if (kd > 0) out.push({ id: 'kdigo', n: 'KDIGO', ctx: 'Lesión renal aguda', score: 'estadio ' + kd, unit: '',
    risk: kd === 3 ? 'alto' : kd === 2 ? 'intermedio' : 'bajo', p: null, lvl: kd,
    detail: `creatinina ${v.creat.toFixed(2)} (${rel.toFixed(1)}× basal) · diuresis ${uo.toFixed(2)} mL/kg/h · la creatinina va por detrás de la caída de la filtración` });

  /* ---- Escalas ambulatorias y de decisión crónica ---- */
  const anticoag = reg.some(it => ['acenocumarol', 'apixaban', 'rivaroxaban', 'enoxaparina', 'heparina'].includes(it.id));
  // CHA2DS2-VASc: riesgo anual de ictus en fibrilación auricular no valvular
  if (st('fa')) {
    let p2 = 0; const dt2 = [];
    if (st('icfer') || st('icfep')) { p2 += 1; dt2.push('IC'); }
    if (st('hta')) { p2 += 1; dt2.push('HTA'); }
    const ey = pt.yrs != null ? pt.yrs : (pt.age === 'mayor' ? 72 : 35);
    if (ey >= 75) { p2 += 2; dt2.push(`edad ${ey} años`); } else if (ey >= 65) { p2 += 1; dt2.push(`edad ${ey} años`); }
    if (st('dm1') || st('dm2')) { p2 += 1; dt2.push('diabetes'); }
    if (st('iam')) { p2 += 1; dt2.push('enf. vascular'); }
    if ((pt.sex === 'F' || pt.age === 'emb')) { p2 += 1; dt2.push('sexo femenino'); }
    const riskY = [0.2, 0.6, 2.2, 3.2, 4.8, 7.2, 9.7, 11.2, 10.8, 12.2][Math.min(9, p2)];
    out.push({ id: 'chads', n: 'CHA₂DS₂-VASc', ctx: 'Riesgo de ictus en fibrilación auricular', score: p2, unit: '',
      risk: p2 >= 2 ? 'anticoagulación indicada' : p2 === 1 ? 'considerar anticoagulación' : 'bajo', p: riskY / 100, pL: 'ictus/año sin anticoagular',
      lvl: p2 >= 4 ? 3 : p2 >= 2 ? 2 : p2 === 1 ? 1 : 0, detail: dt2.length ? dt2.join(' · ') : 'sin factores de riesgo', static: 1 });
  }
  // HAS-BLED: riesgo de sangrado mayor bajo anticoagulación
  if (anticoag || st('fa')) {
    let hb = 0; const dh = [];
    if (st('hta') === 'noc' || st('hta') === 'crisis' || v.sbp > 160) { hb += 1; dh.push('HTA no controlada'); }
    if (st('erc') || st('ira') || v.creat > 2.3) { hb += 1; dh.push('función renal alterada'); }
    if (st('cirr') || st('hepa') || v.alt / 45 > 3 || (v.bd + v.bi) > 2.4) { hb += 1; dh.push('función hepática alterada'); }
    if (st('iam')) { hb += 1; dh.push('antec. vascular/ictus'); }
    if (v.bleed > 45 || v.inr > 4) { hb += 1; dh.push('predisposición a sangrado'); }
    const ey2 = pt.yrs != null ? pt.yrs : (pt.age === 'mayor' ? 72 : 35);
    if (ey2 > 65) { hb += 1; dh.push(`edad ${ey2} años`); }
    if (reg.some(it => ['ibuprofeno', 'aas'].includes(it.id))) { hb += 1; dh.push('antiagregante/AINE'); }
    if (st('oh')) { hb += 1; dh.push('alcohol'); }
    out.push({ id: 'hasbled', n: 'HAS-BLED', ctx: 'Riesgo de sangrado con anticoagulante', score: hb, unit: '',
      risk: hb >= 3 ? 'alto (precaución y control)' : 'bajo-moderado', p: [1.1, 1.0, 1.9, 3.7, 8.7, 12.5, 12.5][Math.min(6, hb)] / 100, pL: 'sangrado mayor/año',
      lvl: hb >= 4 ? 3 : hb >= 3 ? 2 : hb >= 1 ? 1 : 0, detail: dh.length ? dh.join(' · ') : 'sin factores', static: 1 });
  }
  // CURB-65: gravedad de neumonía adquirida en la comunidad (contexto de infección respiratoria)
  if (st('neumonia') || st('sepsis') || (st('epoc') && v.spo2 < 92)) {
    let cb = 0; const dc = [];
    if (v.sas <= 2.5 || v.sas >= 5.5) { cb += 1; dc.push('confusión'); }
    if (v.bun > 19) { cb += 1; dc.push('BUN elevado'); }                          // BUN > 19 mg/dL ≈ urea > 7 mmol/L
    if (v.rr >= 30) { cb += 1; dc.push('FR ≥ 30'); }
    if (v.sbp < 90 || v.dbp <= 60) { cb += 1; dc.push('hipotensión'); }
    const ey3 = pt.yrs != null ? pt.yrs : (pt.age === 'mayor' ? 72 : 35);
    if (ey3 >= 65) { cb += 1; dc.push(`edad ${ey3} años`); }
    out.push({ id: 'curb', n: 'CURB-65', ctx: 'Gravedad de neumonía comunitaria', score: cb, unit: '/5',
      risk: cb >= 3 ? 'grave (ingreso/UCI)' : cb === 2 ? 'ingreso hospitalario' : 'ambulatorio', p: [0.6, 2.7, 6.8, 14, 27.8, 27.8][Math.min(5, cb)] / 100, pL: 'mortalidad a 30 días',
      lvl: cb >= 3 ? 3 : cb === 2 ? 2 : cb === 1 ? 1 : 0, detail: dc.length ? dc.join(' · ') : 'sin criterios' });
  }

  // Las escalas de gravedad validadas en adultos no se aplican al paciente pediátrico: sus umbrales de frecuencia
  // cardíaca, frecuencia respiratoria y presión marcarían como grave a un niño sano. Se retiran y se dice por qué.
  if (pt.age === 'ped') {
    const ADULTO = ['news2', 'qsofa', 'curb', 'chads', 'hasbled', 'tisdale', 'meld', 'charlson', 'sofa'];
    const quitadas = out.filter(o => ADULTO.includes(o.id)).length;
    for (let i = out.length - 1; i >= 0; i--) if (ADULTO.includes(out[i].id)) out.splice(i, 1);
    if (quitadas) out.unshift({ id: 'pedwarn', n: 'Escalas de adulto retiradas', ctx: 'Paciente pediátrico', score: '—', unit: '', risk: 'no aplica', p: null, lvl: 0,
      detail: 'NEWS2, qSOFA, CURB-65, SOFA, CHA₂DS₂-VASc, HAS-BLED, Tisdale, MELD y Charlson están validados en adultos: con los valores normales de un niño sano darían puntajes altos. En pediatría corresponden PEWS, pSOFA o los criterios de Phoenix, que este simulador no implementa.' });
  }
  // contexto → escala recomendada
  const crit = st('sepsis') === 'shock' || v.sas <= 2 || reg.some(it => ['noradrenalina', 'adrenalina'].includes(it.id) && (it.mode === 'continua' || it.mode === 'infusion'));
  // prioridad: lo que decide una conducta inmediata manda sobre lo que solo describe gravedad general
  const got = id => out.find(o => o.id === id);
  const kings = got('kings'), hyl = got('hy'), kdg = got('kdigo'), chd = got('chads'), hbl = got('hasbled'), tis = got('tisdale'), cws = got('cows');
  const rec = kings && kings.lvl === 3 ? 'kings'
    : hyl && hyl.lvl === 3 ? 'hy'
    : kdg && kdg.lvl >= 2 ? 'kdigo'
    : tox ? 'pss'
    : st('cirr') && st('cirr') !== 'A' ? 'meld'
    : crit ? 'sofa'
    : st('sepsis') ? 'qsofa'
    // abstinencia instalada: decide la conducta inmediata (titular, tratar los síntomas, no dar el alta)
    : cws && cws.lvl >= 2 ? 'cows'
    // riesgo alto de QTc largo con fármacos en curso: decide monitorización con ECG y corrección de electrolitos
    : tis && tis.lvl === 3 ? 'tisdale'
    // ambulatorio con FA: el riesgo de sangrado manda si es alto, si no, el de ictus
    : hbl && hbl.lvl >= 2 && anticoag ? 'hasbled'
    : chd ? 'chads' : (got('news2') ? 'news2' : got('pss') ? 'pss' : out.length ? out[0].id : null);
  out.forEach(o => (o.rec = o.id === rec));
  return { list: out, rec, tox };
}
/* ===== Cascadas de daño =====
   Respuesta indirecta con compartimentos de tránsito para el daño hepático por metabolito reactivo y
   para la lesión muscular y renal: reserva → unión covalente → necrosis → marcadores. */
/* ===================== DAÑO HEPÁTICO POR METABOLITO REACTIVO (v11) =====================
   Modelo de respuesta indirecta con compartimentos de tránsito. La latencia clínica (transaminasas a las 24–48 h,
   peak a las 72 h, INR y amonio después) no viene de la farmacocinética sino de la cascada formación → depleción de
   glutatión → unión covalente → necrosis → marcador, cada paso con su propia constante:

     dGSH/dt  = ksyn·(1 − GSH) − kc·C_NAPQI·GSH + knac·fNAC·(1 − GSH)     glutatión como reserva que se consume y se repone
     libre    = max(0, 1 − GSH/θ)                                         solo hay unión covalente bajo el umbral θ
     daño     = kinj·C_NAPQI·libre                                        → cadena de 3 tránsitos (ktr) → necrosis
     dALT/dt  = kalt·flujo − ln2/47·ALT                                   la bajada de la ALT es su propia t½ (≈ 47 h)
     dF/dt    = −kf·flujo + ln2/72·(1 − F)                                función sintética: se pierde rápido y regenera lento
     INR y amonio derivan de F, por eso van por detrás de las transaminasas.

   Las constantes están ajustadas para reproducir el curso descrito en la literatura clínica (sin daño con dosis
   terapéuticas; transaminasas desde las 24 h y peak a las 72 h en sobredosis no tratada; protección casi completa
   si la N-acetilcisteína se inicia antes de las 8 h y beneficio parcial si se inicia tarde). Es un modelo docente
   de la forma de la curva, no una predicción individual. */
/* ===== Lesión muscular y renal (v12): misma cascada de respuesta indirecta que el hígado =====
   Músculo: la agresión (miotoxicidad por estatinas, hipertermia o agitación extrema del toxidrome simpaticomimético)
   pasa por dos tránsitos antes de expresarse como CK, que además tiene su propia eliminación (t½ ≈ 36 h). Por eso la
   CK sigue subiendo cuando el agente ya se retiró y hace peak a las 24–72 h. La mioglobina liberada agrede al túbulo.
   Riñón: la lesión tubular (nefrotoxicidad directa o mioglobinuria) reduce la filtración con retraso, y la creatinina
   va todavía más atrás porque es un marcador de acumulación:  dCr/dt = (0,9 − fracciónFG · Cr)/τ.
   Con filtración normal la creatinina se equilibra en ~7 h; con filtración al 25 % tarda más de un día. Esa es la razón
   de que la creatinina sea un marcador tardío y de que no sirva para decidir en las primeras horas. */
const MUSK = { ktr: 0.09, thr: 0.09, kinj: 71, kloss: 0.12, krep: LN2 / 240, kck: 10500, kckEl: LN2 / 36, kmgb: 1.0, kmgbEl: LN2 / 3 };
const RENK = { ktr: 0.07, thr: 0.09, knph: 3.3, kmgb: 0.06, krec: LN2 / 96, tau: 7 };
// creatinina basal según la masa muscular de la edad: el lactante no produce la del adulto
// Aclaramiento extracorpóreo equivalente para moléculas pequeñas (urea, creatinina, potasio), en mL/min.
// Es lo que explica que el paciente en terapia continua no alcance las cifras de la anuria sin tratar.
function eccSolute(pt) {
  const e = pt.ecc; if (!e || !e.mode || e.mode === 'none') return 0;
  if (e.mode === 'crrt') return (e.dose || 25) * pt.w / 60;
  // en hemodiálisis intermitente se pondera a la mitad del ciclo: lo que se mide en clínica es el valor previo
  // a la sesión, y la urea rebota entre sesiones
  return ECCK.hdCL * 1000 / 60 * ((e.dur || 4) / (e.ivl || 48)) * 0.5;
}
// Producción de creatinina del paciente, expresada como la creatinina que tendría con filtración normal
// (100 mL/min). Sigue a la masa muscular, no al peso total, por inversión de Cockcroft-Gault con edad y sexo.
// La creatinina mostrada es producción ÷ aclaramiento, de modo que el adulto mayor sarcopénico tiene una
// creatinina engañosamente baja para su filtración real, que es lo que ocurre en clínica.
function crBase(pt) {
  if (pt.age === 'ped') return pt.yrs != null && pt.yrs < 1 ? 0.3 : pt.yrs != null && pt.yrs < 6 ? 0.38 : 0.55;
  const bc = bodyComp(pt), yrs = clamp(pt.yrs != null ? pt.yrs : 35, 18, 100);
  const f = (pt.sex === 'F' || pt.age === 'emb') ? 0.85 : 1;
  return clamp((140 - yrs) * bc.wCL * f / 7200, 0.25, 2.2);
}
function organInit(M) {
  const o = M.org0 || {};
  // la agresión muscular del toxidrome es un episodio agudo que se resuelve (agitación e hipertermia ceden con el
  // tratamiento y el metabolismo del agente), no un estímulo permanente: decae con t½ de 8 h
  return { t1: o.t1 || 0, t2: o.t2 || 0, ck: o.ck || 0, mgb: o.mgb || 0,
    mus: o.mus || 1, rt1: o.rt1 || 0, loss: o.loss || 0, cr0: M.cr0 || 0.9, cr: (M.cr0 || 0.9) / clamp((1 - (o.loss || 0)) * clamp(M.clcr / 100, 0.05, 2) + (M.eccSol || 0) / 100, 0.03, 3), dz: (M.d.myo || 0) / 100, on: false };
}
// activación instantánea de una diana a partir de las concentraciones en biofase del paso actual
// (se llama varias veces en cada paso de integración: los términos van a dos arreglos de trabajo reutilizados en
// vez de crear un arreglo por término, con la misma aritmética y en el mismo orden)
const ACT_E = [], ACT_X = [];
function actTerms(comps, T) {
  let n0 = 0, sx = 0;
  for (const c of comps) {
    const tg = c.def.tg; if (!tg || c.lead === false) continue;   // un término por fármaco, con todas sus líneas
    for (let q = 0; q < tg.length; q++) {
      if (tg[q][0] !== T) continue;
      const e = tg[q][1], k = tg[q][2], n = tg[q][3];
      const x = Math.pow(Math.max(0, ceSum(c)) * (c.fuR || 1) / (k * c.cref), n || 1);
      ACT_E[n0] = e; ACT_X[n0] = x; n0++; sx += x;
    }
  }
  ACT_E.length = n0; ACT_X.length = n0;
  return sx;
}
function instAct(comps, T) {
  const sx = actTerms(comps, T); let net = 0;
  for (let i = 0; i < ACT_E.length; i++) net += ACT_E[i] * ACT_X[i] / (1 + sx);
  return clamp(net, -1, 1);
}
// v65. el estado de exposición en un instante, con los campos de v64 y v65
function exAt(sim, idx) {
  const x = sim.ex; if (!x) return null;
  const mhc = sim.pt && sim.pt.conds || {};
  const hf = !!(mhc.icfer || mhc.icfep), ins = !!(sim.reg && sim.reg.some(r => r.id === 'insulina'));
  return { pris: x.pris[idx], hit: x.hit[idx], hpa: x.hpa[idx], hpaDef: x.hpaDef[idx], bk: x.bk[idx], mh: x.mh[idx], ppar: x.ppar[idx], hem: x.hem[idx],
    edemaF: (hf ? 2 : 1) * (ins ? 1.5 : 1), horas: idx * DT };
}
// activación de una diana separada por sentido: la parte agonista y la parte bloqueante comparten el denominador
function instActSplit(comps, T) {
  const sx = actTerms(comps, T); let up = 0, dn = 0;
  for (let i = 0; i < ACT_E.length; i++) { const e = ACT_E[i], x = ACT_X[i]; if (e > 0) up += e * x / (1 + sx); else dn += -e * x / (1 + sx); }
  return { up: clamp(up, 0, 1), dn: clamp(dn, 0, 1) };
}
function organStep(og, myoAct, nephAct, dt) {
  const Mk = MUSK, Rk = RENK;
  // umbral de exposición: la lesión real exige superar un nivel de activación, no basta con exposición sostenida.
  // Por eso las dosis autorizadas de estatina o vancomicina no acumulan daño y sí lo hacen la sobreexposición o las interacciones.
  // la lesión consume un pool finito de músculo sano que se repone despacio (t½ ≈ 10 días): una agresión sostenida
  // agota lo que queda por destruir y la CK llega a una meseta, en vez de crecer sin límite mientras dure el fármaco
  const inj = Mk.kinj * Math.pow(Math.max(0, myoAct + og.dz - Mk.thr), 3) * og.mus;
  og.dz *= Math.exp(-LN2 / 8 * dt);
  const f1 = Mk.ktr * og.t1, f2 = Mk.ktr * og.t2;
  og.t1 += dt * (inj - f1); og.t2 += dt * (f1 - f2);
  og.mus = clamp(og.mus + dt * (Mk.krep * (1 - og.mus) - Mk.kloss * inj * og.mus), 0.02, 1);
  og.ck = Math.max(0, og.ck + dt * (Mk.kck * f2 - Mk.kckEl * og.ck));
  og.mgb = Math.max(0, og.mgb + dt * (Mk.kmgb * f2 - Mk.kmgbEl * og.mgb));   // mioglobina circulante
  const rinj = Rk.knph * Math.pow(Math.max(0, nephAct - Rk.thr), 3) + Rk.kmgb * og.mgb;
  const r1 = Rk.ktr * og.rt1;
  og.rt1 += dt * (rinj - r1);
  og.loss = clamp(og.loss + dt * (r1 - Rk.krec * og.loss), 0, 0.92);          // fracción de filtración perdida
  if (og.ck > 1 || og.loss > 1e-4) og.on = true;
  return og;
}
// la creatinina se integra aparte porque necesita la filtración ya calculada (incluye perfusión y fármacos)
function creatStep(og, gfrFrac, dt) {
  og.cr = clamp(og.cr + dt * ((og.cr0 || 0.9) - Math.max(0.03, gfrFrac) * og.cr) / RENK.tau, 0.1, 25);
  return og.cr;
}
// Fracción del flujo hepático que se cortocircuita en la cirrosis (Qs/Q). No hay una cifra publicada directa, así
// que se calibra contra la biodisponibilidad oral medida, que sí lo está: el midazolam pasa de 0,38 en sanos a 0,76
// en cirróticos (Verbeeck, Eur J Clin Pharmacol 2008;64:1147, tabla 2; en el estudio con derivación portosistémica
// transyugular, 0,30 en voluntarios sanos y 0,76 con la derivación). Child A se deja en un valor pequeño porque la
// hipertensión portal todavía es leve, y Child C es el calibrado contra ese 0,76.
const SHUNT = { A: 0.10, B: 0.30, C: 0.55 };
const HEPK = { ksyn: 0.05252, kc: 0.01757, knac: 0.9, kg: 0.0492, n: 3.19, kinj: 0.007617, ktr: 0.04968, kalt: 7848, krep: LN2 / 72, kf: 1.35, kaltEl: LN2 / 47, knacD: 0.6865, nacKm: 120, knacT: 0.05, knacR: 1.749, kcom: 0.7411, knacP: 2.265, kamp: 371.3 };
function hepToxInit(M) {
  const h0 = M.hx0 || {};
  return { gsh: clamp(h0.gsh != null ? h0.gsh : M.gsh, 0.02, 1), r1: h0.r1 || 0, r2: h0.r2 || 0, t1: h0.t1 || 0, t2: h0.t2 || 0, t3: h0.t3 || 0,
    nec: h0.nec || 0, fx: h0.fx != null ? h0.fx : 1, alt: h0.alt || 0, nap: h0.nap || 0, on: false };
}
/* ===================== v64. EFECTOS FUERA DE LA DIANA PRINCIPAL, DEPENDIENTES DEL TIEMPO =====================
   Hay reacciones adversas que no se explican por el mecanismo de acción del fármaco ni por la ocupación de su
   receptor en un instante, sino por cuánto tiempo lleva el paciente expuesto. No se pueden representar como una
   diana más: necesitan memoria. Este bloque integra esos estados paso a paso, igual que el daño hepático o el
   muscular, y los devuelve para que la fisiología, las alertas y el riesgo de muerte los usen.

   · pris  Síndrome por infusión de propofol. Falla de la cadena respiratoria mitocondrial y de la β-oxidación:
           acidosis láctica, rabdomiólisis, hiperkalemia, caída de la contractilidad y cambios del ECG. Depende de
           la velocidad (clásicamente sobre 4 mg/kg/h) y del tiempo (sobre 48 h), y la mortalidad se asocia de forma
           independiente a una velocidad media sobre 5 mg/kg/h (Hemphill 2019). Los factores del paciente que lo
           aceleran son los descritos: edad pediátrica, enfermedad crítica, catecolaminas, corticoides y obesidad
           (Singh 2022).
   · hit   Trombocitopenia inducida por heparina. Es inmune: anticuerpos contra el complejo PF4–heparina que activan
           la plaqueta. Aparece entre el día 5 y el 10 de exposición (antes solo si hubo exposición reciente), baja
           el recuento más de la mitad y, al contrario que otras trombocitopenias, lo que produce es trombosis
           (Cuker 2018). La heparina no fraccionada da bastante más que la de bajo peso molecular.
   · hpa   Supresión del eje hipotálamo–hipófisis–suprarrenal por corticoides. La frecuencia depende de la dosis y
           del tiempo (Broersen 2015), y el efecto no se ve mientras el corticoide está puesto: aparece al retirarlo,
           cuando el paciente necesita cortisol propio y no lo tiene.
   · bk    Acumulación de bradicinina por inhibición de la ECA: tos seca en el 5–35 % y angioedema hasta en el 0,7 %,
           que no dependen de la dosis y aparecen a lo largo de días o semanas (Bezalel 2015). */
const EXPOK = {
  prisThr: 4, prisK: 0.0045, prisRc: 0.0089, prisP50: 5.3, prisDec: LN2 / 36, prisMax: 1,
  hitT50: 5.5 * 24, hitW: 26, hitUp: LN2 / 14, hitDec: LN2 / 96,
  hpaUp: LN2 / 96, hpaDn: LN2 / 480, hpaThr: 0.22,
  bkUp: LN2 / 48, bkDn: LN2 / 24, bkSat: 0.6,
  /* v65. mh: hipertermia maligna. Solo se expresa en el paciente con variante de RYR1: el volátil o la succinilcolina
     abren el canal, el calcio sostenido del retículo mantiene la contracción y el hipermetabolismo, y esa carga se
     sostiene sola (kAuto) hasta que el dantroleno cierra el canal. ppar: respuesta genómica a PPARγ, de semanas. */
  mhUp: 1.2, mhAuto: 1.5, mhDn: LN2 / 17, mhDant: 120, mhThr: 0.03, mhSpan: 0.15,
  pparUp: LN2 / 168, pparDn: LN2 / 336,
  hemUp: 0.15, hemDn: LN2 / 72
};
function expoInit(M) {
  const e = (M && M.ex0) || {};
  return { pris: e.pris || 0, hitT: e.hitT || 0, hit: e.hit || 0, hpa: e.hpa || 0, hpaDef: 0, bk: e.bk || 0, mh: e.mh || 0, ppar: e.ppar || 0, hem: e.hem || 0, on: false };
}
// factores del paciente que aceleran el síndrome por infusión de propofol (Singh 2022)
function prisRisk(fl, catec, ster) {
  // sustrato (edad pediátrica, obesidad, defecto de la β-oxidación): baja el umbral con √riesgo y sube la pendiente con el riesgo
  let f = 1;
  if (fl.ped) f *= 2;
  if (fl.obes) f *= 1.15;
  if (fl.bet) f *= 1.5;   // v65 (×2) → ×1,5 en v75: da un inicio a ~190 mg/kg acumulados, bajo los 276 mg/kg medianos del PRIS de Li 2022; el defecto de la β-oxidación o de la cadena respiratoria es el sustrato del síndrome
  // enfermedad crítica (shock/sepsis/ECC/estatus, vasopresores, corticoides): v77, aporte aparte y saturable (ver expoStep)
  let c = 1;
  if (fl.critico) c *= 2;
  if (catec) c *= 2;
  if (ster) c *= 1.3;
  return { f: Math.min(3, f), c: Math.min(5, c) };
}
// banderas del paciente que usan estos estados, leídas del propio paciente y no del modelo fisiológico
function expoFlags(pt) {
  const c = pt.conds || {};
  const st = id => (c[id] && c[id].st) || null;
  return { ped: pt.age === 'ped', obes: !!st('obes'), mhs: !!st('hm'), g6: !!st('g6pd'), bet: !!st('betaox'),
    critico: !!(st('sepsis') || st('neumonia') === 'sepsis' || (pt.ecc && pt.ecc.on) || st('epi') === 'crisis') };
}
/* Un paso de los estados que dependen del tiempo de exposición.
   ctx: { prop (mg/kg/h de propofol), hep (0 sin heparina, 1 no fraccionada, 0,3 bajo peso molecular),
          gr (activación glucocorticoide), ace (inhibición de la ECA), catec, ster } */
function expoStep(ex, ctx, fl, dt) {
  const K = EXPOK;
  // 1. propofol: la carga crece con la velocidad por encima del umbral y con el tiempo, y se repara despacio al bajarla
  const rk = prisRisk(fl, ctx.catec, ctx.ster);
  // el umbral baja con los factores de riesgo: hay casos con < 4 mg/kg/h en pacientes con riesgo (Krajčová 2015; Li 2022)
  const sobre = Math.max(0, ctx.prop - K.prisThr / Math.sqrt(rk.f));
  // enfermedad crítica (v77): aporte aparte, saturable en la velocidad (casi plano de 2 a 6 mg/kg/h) y proporcional al riesgo; en Li 2022 el inicio fue a 125 h con 2,2 mg/kg/h
  const cs = clamp((rk.c - 2) / 2, 0, 1);   // un solo factor (solo vasopresor o solo cuadro crítico) no basta: hacen falta al menos dos
  const aporteC = cs * K.prisRc * ctx.prop / (ctx.prop + K.prisP50);
  ex.pris = clamp(ex.pris + dt * (K.prisK * sobre * rk.f + aporteC - K.prisDec * ex.pris), 0, K.prisMax);
  // 2. heparina: horas de exposición → respuesta inmune con su ventana temporal; al suspender, el recuento se recupera
  if (ctx.hep > 0) {
    ex.hitT += dt;
    const obj = ctx.hep / (1 + Math.exp(-(ex.hitT - K.hitT50) / K.hitW));
    ex.hit += dt * K.hitUp * (obj - ex.hit);
  } else ex.hit -= dt * K.hitDec * ex.hit;
  ex.hit = clamp(ex.hit, 0, 1);
  // 3. corticoides: el eje se suprime mientras hay corticoide y se recupera en semanas
  if (ctx.gr > K.hpaThr) ex.hpa += dt * K.hpaUp * (1 - ex.hpa) * clamp((ctx.gr - K.hpaThr) / (1 - K.hpaThr), 0, 1);
  else ex.hpa -= dt * K.hpaDn * ex.hpa;
  ex.hpa = clamp(ex.hpa, 0, 1);
  // el déficit solo se expresa cuando el corticoide exógeno ya no está: es la retirada, no el tratamiento
  ex.hpaDef = ex.hpa * clamp(1 - ctx.gr / K.hpaThr, 0, 1);
  // 4. bradicinina: sube mientras la ECA esté inhibida y cae al suspender
  // v67: la tos del IECA no depende de la dosis (Bezalel 2015, doi 10.1016/j.amjmed.2014.07.011): el impulso se satura cuando la
  // inhibición de la ECA pasa de 60 %, que es lo que logran las dosis de mantención. Antes cuadruplicar el enalapril subía la tos 26 %.
  const aceD = clamp(ctx.ace / K.bkSat, 0, 1);
  ex.bk = clamp(ex.bk + dt * (K.bkUp * aceD * (1 - ex.bk) - K.bkDn * ex.bk), 0, 1);
  // 5. hipertermia maligna: gatillo (activación de RyR1 por encima del umbral, solo si hay variante), autosostén y reversión por dantroleno
  {
    const trig = fl.mhs ? clamp((ctx.ryrUp - K.mhThr) / K.mhSpan, 0, 1) : 0;
    const dMh = K.mhUp * trig * (1 - ex.mh) + K.mhAuto * ex.mh * (1 - ex.mh) - K.mhDn * ex.mh * (1 + K.mhDant * ctx.ryrDn);
    ex.mh = clamp(ex.mh + dt * dMh, 0, 1);
    if (ex.mh < 1e-4 && trig === 0) ex.mh = 0;
  }
  // 6. PPARγ: respuesta nuclear que sigue a la ocupación con t½ de días y se pierde despacio al suspender
  // (se cuenta desde el inicio de la simulación: el tramo previo que alinea la farmacocinética crónica no es tiempo de tratamiento)
  if (ctx.t >= -1e-9) ex.ppar = clamp(ex.ppar + dt * (ctx.ppar > ex.ppar ? K.pparUp : K.pparDn) * (ctx.ppar - ex.ppar), 0, 1);
  // 7. hemólisis oxidativa: solo con déficit de G6PD; la masa eritrocitaria se recupera con t½ de días
  ex.hem = clamp(ex.hem + dt * (K.hemUp * (fl.g6 ? ctx.oxi : 0) * (1 - ex.hem) - K.hemDn * ex.hem), 0, 1);
  if (ex.pris > 1e-3 || ex.hit > 1e-3 || ex.hpa > 1e-3 || ex.bk > 1e-3 || ex.mh > 1e-3 || ex.ppar > 1e-3 || ex.hem > 1e-3) ex.on = true;
  return ex;
}
// lo que estos estados le hacen a la fisiología, en las mismas unidades que el resto de los impulsos
function expoDrives(e, dd, M) {
  const mh = e.mh || 0, pp = e.ppar || 0, he = e.hem || 0;
  if (he > 1e-3) { dd.hb -= 4.5 * he; dd.bi += 3 * he; dd.lact += 1 * he; dd.hr += 0.1 * he; dd.bunUp += 6 * he; }   // hemólisis intravascular: anemia, bilirrubina indirecta y carga renal
  if (mh > 1e-3) {   // hipermetabolismo muscular: calor, CO₂, lactato, K⁺ y rigidez; rabdomiólisis por la vía muscular (organStep)
    dd.metab += 110 * mh; dd.temp += 3.8 * mh; dd.lact += 7 * mh; dd.k += 2.0 * mh; dd.tone += 80 * mh;
    dd.rigid += 20 * mh; dd.hr += 0.55 * mh; dd.arr += 40 * mh; dd.myo += 50 * mh; dd.hco3 -= 2 * mh;
  }
  if (pp > 1e-3) {   // PPARγ: sensibiliza a la insulina (solo baja la glucemia por encima de la normal) y retiene sal y agua
    const glu0 = M && M.glu0 ? M.glu0 : 95;
    dd.gluF -= 0.7 * pp * clamp((glu0 - 90) / glu0, 0, 1);
    dd.edema += 30 * pp * (e.edemaF || 1); dd.pre += 0.045 * pp; dd.hb -= 0.5 * pp;
  }
  const p = e.pris;
  if (p > 1e-3) {
    dd.lact += 7 * p; dd.k += 1.3 * p; dd.contr -= 0.3 * p; dd.arr += 50 * p; dd.qrs += 22 * p;
    dd.hco3 -= 7 * p; dd.alt += 120 * p; dd.temp += 0.4 * p; dd.rass -= 0.8 * p;
  }
  if (e.hit > 1e-3) dd.pltc -= 160 * e.hit;                      // caída de más de la mitad del recuento
  const df = e.hpaDef;
  if (df > 1e-3) { dd.svr -= 0.18 * df; dd.glu -= 25 * df; dd.na -= 5 * df; dd.k += 0.5 * df; dd.metab -= 12 * df; dd.rass -= 0.4 * df; }
  if (e.bk > 1e-3) dd.cough += 35 * e.bk;                        // incidencia descrita de tos: 5–35 %
  dd.cortPct = 100 * (1 - e.hpa);
}
function hepToxStep(hx, cNapqi, fNac, dt) {
  const K = HEPK;
  // metabolito reactivo residual cuando el paciente llega con la ingesta ya hecha (no hay fármaco en el régimen):
  // decae con la t½ del metabolito, de modo que la ventana para la N-acetilcisteína sigue siendo real
  if (hx.nap > 0.01) { cNapqi += hx.nap; hx.nap *= Math.exp(-LN2 / 4 * dt); } else hx.nap = 0;
  // La cascada hepática es rígida: el glutatión se agota en una ventana estrecha y la unión covalente se dispara
  // con una Hill de orden 3, así que un paso que sirve al resto del modelo aquí no resuelve el pico (el lactato
  // derivado de la función perdida cambiaba un 24 % según el paso). Se subdivide el paso cuando la cascada se
  // mueve rápido, que son solo las horas del pico: fuera de ellas no cuesta nada.
  // La rigidez no está en las constantes sino en la curva que reparte el metabolito entre el glutatión y las
  // proteínas: al cruzar el umbral kg cambia de casi 0 a casi 1 en un margen estrechísimo de reserva. Por eso el
  // paso se dimensiona por cuánto se mueve el glutatión EN RELACIÓN a ese umbral, y no por las velocidades sueltas.
  const dg = Math.abs(K.ksyn * (1 - hx.gsh) - K.kc * cNapqi + K.knac * fNac * (1 - hx.gsh));
  const nsub = clamp(Math.ceil(dg * dt / (0.02 * K.kg)), 1, 256);
  if (nsub > 1) {
    const h = dt / nsub;
    for (let q = 0; q < nsub; q++) hepToxStep1(hx, cNapqi, fNac, K, h);
    if (cNapqi > 0.02 || hx.alt > 1 || hx.nec > 1e-4) hx.on = true;
    return hx;
  }
  return hepToxStep1(hx, cNapqi, fNac, K, dt);
}
// un paso elemental de la cascada hepática
function hepToxStep1(hx, cNapqi, fNac, K, dt) {
  const g = hx.gsh;
  // el glutatión es una reserva que se conjuga 1:1 con el metabolito: el consumo es de orden cero mientras quede pool,
  // por eso la depleción tarda horas y existe una ventana real para reponerlo antes de que empiece la unión covalente
  hx.gsh = clamp(g + dt * (K.ksyn * (1 - g) - K.kc * cNapqi + K.knac * fNac * (1 - g)), 0.0, 1);
  // Competencia por el metabolito entre el tiol disponible (destoxificación) y las proteínas celulares
  // (unión covalente): fracción que escapa a la conjugación = 1/(1 + tiol/Kg).
  // v68. El tiol que intercepta el NAPQI no es solo el glutatión almacenado: la N-acetilcisteína aporta cisteína
  // para sintetizarlo y además conjuga el metabolito directamente. Modelar su efecto únicamente como velocidad de
  // reposición del pool (knac) hacía que en la intoxicación grave el antídoto no sirviera de nada, porque a esas
  // concentraciones el consumo supera a cualquier velocidad de síntesis plausible y la reserva queda en cero: el
  // modelo daba el mismo daño con N-acetilcisteína a las 6 h que sin antídoto, lo contrario de lo observado
  // (Prescott 1979: en alto riesgo tratado antes de 8 h, cero casos de daño hepático grave y ALT media 30 UI/L).
  // Por eso el tiol efectivo es la suma del glutatión y el aporte del antídoto.
  const gEff = hx.gsh + K.knacT * fNac;
  const libre = 1 / (1 + Math.pow(gEff / K.kg, K.n));
  const dano = K.kinj * cNapqi * libre * (1 - K.knacD * fNac);
  const f1 = K.ktr * hx.t1, f2 = K.ktr * hx.t2, f3 = K.ktr * hx.t3;
  // v68. Rescate antes del punto de compromiso. La unión covalente del metabolito a las proteínas no es todavía
  // muerte celular: entre el aducto y la necrosis median la transición de permeabilidad mitocondrial y la
  // activación de JNK, que tardan horas. Mientras el hepatocito está en ese tramo la N-acetilcisteína puede
  // abortar la lesión, y más tarde ya solo acelera la reparación. Es la razón de que la protección sea casi
  // completa antes de las 8 h (Prescott 1979: 0 de 19 casos de alto riesgo con daño grave, ALT media 30 UI/L),
  // parcial entre 8 y 15 h y nula pasadas las 15 h, un curso que no se puede reproducir actuando solo sobre el
  // glutatión, porque a esas concentraciones la reserva ya está agotada cuando llega el antídoto.
  // El tramo reversible son dos tránsitos propios (constante kcom), no un decaimiento simple: entre el aducto y la
  // muerte celular hay una secuencia de pasos, y eso da un retardo con hombro en lugar de una exponencial. Es lo que
  // reproduce que a las 6 h casi todo sea rescatable y a las 19 h casi nada, con la misma constante.
  const r1 = K.kcom * hx.r1, r2 = K.kcom * hx.r2, rn = K.knacR * fNac;
  hx.r1 += dt * (dano - r1 - rn * hx.r1); hx.r2 += dt * (r1 - r2 - rn * hx.r2);
  hx.t1 += dt * (r2 - f1); hx.t2 += dt * (f1 - f2); hx.t3 += dt * (f2 - f3);
  // la N-acetilcisteína mantiene beneficio tardío (aporte de oxígeno, efecto mitocondrial y microvascular):
  // acelera la reparación aunque la necrosis ya esté establecida, por eso sigue indicada más allá de las 24 h
  const krep = K.krep * (1 + K.knacP * fNac);
  hx.nec = clamp(hx.nec + dt * (f3 - krep * hx.nec), 0, 1.5);
  // techo de 25 000 U/L: por encima de esa cifra la transaminasa ya no discrimina gravedad (la función sintética sí)
  // v69: el tope interno sube de 25 000 a 60 000 para que la cascada no sature por sí sola. Saturar aquí es peor
  // que un número grande: oculta el comportamiento del modelo, que es justo lo que pasó con el antídoto antes de
  // la v68, cuando a 30 g todas las horas de inicio daban el mismo valor porque todas chocaban con el tope.
  hx.alt = clamp(hx.alt + dt * (K.kalt * f3 - K.kaltEl * hx.alt), 0, 60000);
  hx.fx = clamp(hx.fx + dt * (-K.kf * f3 + krep * (1 - hx.fx)), 0.02, 1);
  if (cNapqi > 0.02 || hx.alt > 1 || hx.nec > 1e-4) hx.on = true;
  return hx;
}
// traduce el estado hepático a los parámetros del monitor
function hepToxDrives(hx) {
  if (!hx || !hx.on) return null;
  const perd = 1 - hx.fx;                                  // fracción de función sintética perdida
  return { alt: hx.alt, inr: 3.6 * Math.pow(perd, 1.4), nh3: 320 * Math.pow(perd, 1.6), bd: 5.5 * Math.pow(perd, 1.5),
    bi: 2.2 * Math.pow(perd, 1.5), alp: 120 * perd, glu: -55 * Math.pow(perd, 1.8), lact: 6 * Math.pow(perd, 1.7),
    rass: -2.6 * Math.pow(perd, 1.6), nausea: 55 * Math.min(1, hx.nec * 6) };
}

/* ===== Farmacodinamia =====
   Afinidades receptoriales, cálculo de las activaciones a partir de las concentraciones y la fisiología
   que de ellas resulta: signos vitales, laboratorio y escalas. */
/* ===================== FARMACODINAMIA ===================== */
/* ===================== AFINIDADES RECEPTORIALES (v12) =====================
   La ocupación se calcula con la concentración LIBRE en unidades molares sobre la Kd aparente de cada fármaco,
   que es la forma correcta de plantear la competencia entre un agonista y su antídoto por el mismo sitio.

   La Ki publicada describe la unión al receptor, pero NO basta para predecir la potencia in vivo: morfina y fentanilo
   tienen Ki casi idéntica en el receptor μ (1,8 y 1,35 nmol/L) y, sin embargo, difieren unas 100 veces en potencia
   clínica. Esa diferencia es penetración a la biofase y eficacia intrínseca, no afinidad. Por eso cada fármaco
   conserva su EC50 in vivo calibrada y se define

        φ(fármaco, diana) = EC50_libre_in_vivo / Ki       (razón entre potencia observada y afinidad de unión)

   φ ≈ 1 indica que la potencia se explica por la afinidad; φ ≫ 1 indica que el fármaco necesita concentraciones muy
   superiores a su Ki para ocupar el receptor (mala penetración o menor eficacia), y φ ≪ 1 lo contrario. Se muestra en
   el panel de receptores porque es, en sí mismo, el dato que explica por qué dos fármacos de igual afinidad no son
   equipotentes. Ki en nmol/L de ensayos de unión en receptor humano o clonado; MW en g/mol. */
const KIPHI = {};
function concNM(D, conc) {
  const mw = D.mw; if (!mw) return null;
  const f = (D.cu || 'mg/L') === 'ng/mL' ? 1e3 : 1e6;   // ng/mL → ×1000/MW · mg/L o μg/mL → ×1e6/MW
  return conc * (D.cf || 1) * f / mw;
}
// ΔQTc dependiente de la concentración (modelo lineal de exposición-respuesta del ICH E14):
// pendiente = ΔQTc publicado / concentración de referencia; se aplica a la concentración libre en biofase.
function qtcConc(sim, idx) {
  const by = []; let tot = 0;
  for (const c of sim.comps) {
    if (c.kind !== 'p' || !c.D.qtd || c.lead === false) continue;
    const [dq, cref] = c.D.qtd;
    const ce = Math.max(0, (c.CEt || c.CE)[idx]) * (c.D.cf || 1) * (c.fuR || 1);
    const v = dq * ce / cref; if (v < 1e-6) continue;
    by.push({ di: c.di, id: c.D.id, v }); tot += v;
  }
  return { tot, by };
}
// Entidades que compiten por una diana, con su x = (C libre / Kd aparente), en el instante actual.
// Es la misma escala que usa activations(); se separa para poder integrar la unión lenta paso a paso.
function entXNow(comps, M, T) {
  const li = [];
  (M.txEnt || []).forEach(o => { if (o.T === T) li.push({ di: -1, e: o.e, x: o.x, slow: false }); });
  for (const c of comps) {
    const tg = c.def.tg; if (!tg || c.lead === false) continue;
    for (const g of tg) {
      if (g[0] !== T) continue;
      const [, e, k, n] = g;
      const ce = Math.max(0, ceSum(c)) * (c.fuR || 1);
      const ki = c.D.ki, kd = ki && ki[T] != null && KIPHI[c.D.id] ? ki[T] * KIPHI[c.D.id][T] : null;
      let x;
      if (kd) { const nm = concNM(c.D, ce * clamp(1 - (c.D.pb || 0) / 100, 0.003, 1)); x = nm != null ? Math.pow(nm / kd, n || 1) : Math.pow(ce / (k * c.cref), n || 1); }
      else x = Math.pow(ce / (k * c.cref), n || 1);
      li.push({ di: c.di, e, x, slow: !!(c.D.koff && c.D.koff[T] != null) });
    }
  }
  return li;
}
// Un paso de la unión lenta al receptor: d f/dt = koff · [ x · (1 − f − ocupación rápida) − f ].
// Con koff grande esto converge al equilibrio instantáneo; con koff pequeño (buprenorfina) la ocupación
// sube y baja con retraso y no la desplaza un antagonista aunque su concentración suba de golpe.
function bindStep(bind, comps, M, dt) {
  for (const T in bind) {
    const li = entXNow(comps, M, T);
    const sxFast = li.reduce((z, o) => (o.slow ? z : z + o.x), 0);
    const slots = bind[T];
    let fTot = 0; slots.forEach(sl => (fTot += sl.f));
    const occFast = Math.max(0, 1 - fTot) * sxFast / (1 + sxFast);
    slots.forEach(sl => {
      const o = li.find(z => z.slow && z.di === sl.di);
      const x = o ? o.x : 0;
      sl.f = clamp(sl.f + dt * sl.koff * (x * Math.max(0, 1 - fTot - occFast) - sl.f), 0, 1);
    });
  }
}
function activations(sim, idx) {
  const ent = {};
  // ocupación de receptores de origen tóxico (no farmacológico): compite con el antídoto en el mismo sitio,
  // de modo que la reversión es competitiva y dependiente de la dosis, como ocurre con naloxona o atropina
  // una entidad tóxica con vida media (la ocupación del opioide que el paciente dejó de recibir) decae con el tiempo
  (sim.M.txEnt || []).forEach(o => {
    const dec = o.th ? Math.pow(2, -(idx * DT) / o.th) : 1;
    (ent[o.T] || (ent[o.T] = [])).push({ di: -1, e: o.e, x: o.x * dec, m: 1, id: 'tox' });
  });
  sim.comps.forEach(c => {
    const tg = c.def.tg; if (!tg || c.lead === false) return;   // un ligando por fármaco: la suma de sus líneas
    const ce = Math.max(0, (c.CEt || c.CE)[idx]) * (c.fuR || 1);
    const ki = c.D.ki;
    tg.forEach(([T, e, k, n]) => {
      let x;
      const kd = ki && ki[T] != null && KIPHI[c.D.id] ? ki[T] * KIPHI[c.D.id][T] : null;
      if (kd) {   // ocupación competitiva: concentración libre (nM) sobre la Kd aparente del fármaco
        const nm = concNM(c.D, ce * clamp(1 - (c.D.pb || 0) / 100, 0.003, 1));
        x = nm != null ? Math.pow(nm / kd, n || 1) : Math.pow(ce / (k * c.cref), n || 1);
      } else x = Math.pow(ce / (k * c.cref), n || 1);
      /* v61: un anestésico inhalado se dosifica en múltiplos de la MAC DEL PACIENTE, y la MAC ya incorpora la mayor
         sensibilidad del adulto mayor (es por eso que baja con la edad). Aplicarle además el factor de sensibilidad por
         edad la contaba dos veces: el paciente de 80 años a su propia MAC quedaba en RASS −5,0 frente a −4,1 a los 40. */
      const ageX = c.D.mac && sim.M.sensAge && sim.M.sensAge[T] ? 1 / sim.M.sensAge[T] : 1;
      (ent[T] || (ent[T] = [])).push({ di: c.di, e, x, m: (c.kind === 'p' ? (c.effMul || 1) : 1) * ageX, id: c.D.id });
    });
  });
  const reg = sim.reg;
  const iAsa = reg.findIndex(x => x.id === 'aas'), iIbu = reg.findIndex(x => x.id === 'ibuprofeno');
  let asaIbu = false;
  if (iAsa >= 0 && iIbu >= 0) { const A = reg[iAsa], B = reg[iIbu]; asaIbu = B.mode !== 'unica' || B.start < A.start + 0.5; }
  const a = {}, ct = {};
  for (const T in ent) {
    // ligandos de disociación lenta: su ocupación viene integrada en el tiempo y ocupa capacidad del receptor
    const slots = sim.bindRec && sim.bindRec[T] ? sim.bindRec[T] : null;
    const fOf = {}; let fTot = 0;
    if (slots) slots.forEach(sl => { const f = sl.rec[idx] || 0; fOf[sl.di] = f; fTot += f; });
    const cap = clamp(1 - fTot, 0, 1);
    let sx = 0; ent[T].forEach(o => { if (fOf[o.di] == null) sx += o.x; });
    const by = {}; let net = 0;
    ent[T].forEach(o => {
      let v = fOf[o.di] != null ? o.e * fOf[o.di] * o.m : o.e * o.x / (1 + sx) * cap * o.m;
      if (asaIbu && T === 'COX1' && o.id === 'aas') v *= 0.45;
      by[o.di] = (by[o.di] || 0) + v; net += v;
    });
    a[T] = clamp(net, -1, 1);
    ct[T] = Object.keys(by).map(k => ({ di: +k, v: by[k] }));
  }
  return { a, ct, asaIbu };
}

function rassToSas(r) { const R = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4], Sx = [1, 1.8, 2.3, 2.8, 3.4, 4, 5, 5.8, 6.4, 7]; let i = 0; while (i < 8 && r > R[i + 1]) i++; const f = (r - R[i]) / (R[i + 1] - R[i]); return clamp(Sx[i] + f * (Sx[i + 1] - Sx[i]), 1, 7); }
function physio(d, a, pt, M, dd) {
  const v = {};
  // dolor: EVA basal × (1 − analgesia); el dolor agudo activa el simpático
  const p0 = M.pain.length ? Math.max(...M.pain.map(x => x.eva)) : 0;
  const chronic = M.pain.length > 0 && M.pain.every(x => x.type === 'cronico');
  const an = clamp(d.analg, 0, 100) / 100 * (chronic ? 0.75 : 1);
  const eva = p0 * (1 - an);
  const w = chronic ? 0.35 : 1;
  d.hr += 0.022 * eva * w; d.svr += 0.014 * eva * w; d.rr += 0.025 * eva * w; d.anx += 5 * eva; d.rass += 0.07 * eva * w;
  v.eva = eva;
  // metabólico
  let glu = clamp(M.glu0 * Math.max(0.15, 1 + d.gluF) + d.glu, 20, 900);
  const bAv = clamp(1 - 0.85 * neg(a.B1 || 0), 0.1, 1);
  if (glu < 70) { d.hr += (70 - glu) / 70 * 0.35 * bAv; d.tremor += (70 - glu) * 0.8 * bAv; d.anx += (70 - glu) * 0.8; }
  v.glu = glu;
  v.hgp = clamp(100 * (1 + d.hgp), 5, 300);
  v.metab = clamp(100 + d.metab, 50, 220);
  // cardiovascular + barorreflejo (punto de ajuste propio del paciente)
  const symp = clamp(1 - 0.7 * pos(a.A2 || 0) - 0.45 * pos(a.GABAA || 0) - 0.3 * pos(a.MOR || 0), 0.1, 1) * M.reflex;
  const aAv = clamp(1 - 0.8 * neg(a.A1 || 0), 0.1, 1);
  const vag = clamp(1 - 0.85 * neg(a.M || 0), 0.1, 1);
  const HR0 = M.HR0, SV0 = M.SV0, SVR0 = M.MAP0 / (HR0 * SV0 / 1000), SET = M.MAP0 + M.setShift;
  let rHR = 0, rSVR = 0, HR, SV, CO, SVR, MAP;
  for (let i = 0; i < 40; i++) {
    HR = clamp(HR0 * (1 + d.hr) + rHR, 20, 220);
    SV = SV0 * M.svF * Math.max(0.15, 1 + 0.8 * d.contr) * Math.max(0.3, 1 + d.pre);
    if (HR > 130) SV *= Math.max(0.55, 1 - (HR - 130) / 160);
    CO = HR * SV / 1000;
    SVR = SVR0 * Math.max(0.15, 1 + d.svr) * (1 + rSVR);
    MAP = CO * SVR;
    // Techo fisiológico: sobre 150 mmHg el ventrículo no sostiene el gasto contra esa poscarga, y la presión se
    // aplana hacia ~220 de media en vez de crecer sin límite (una infusión de adrenalina 30 veces la habitual daba
    // 313 mmHg de media y 364/287, cifras que ningún corazón genera). El gasto cae en la misma proporción.
    if (MAP > 150) { const m2 = 150 + 70 * (1 - Math.exp(-(MAP - 150) / 70)); CO *= m2 / MAP; SV *= m2 / MAP; MAP = m2; }
    const err = MAP - SET;
    let tHR, tSVR;
    if (err < 0) { tHR = -err * 0.9 * bAv * symp * M.reflexHR; tSVR = -err * 0.011 * aAv * symp; }
    else { tHR = -err * 0.55 * vag * M.reflex * M.reflexHR; tSVR = -err * 0.004 * M.reflex; }
    tHR = clamp(tHR, -30, 50); tSVR = clamp(tSVR, -0.2, 0.4);
    rHR = rHR * 0.6 + tHR * 0.4; rSVR = rSVR * 0.6 + tSVR * 0.4;
  }
  v.hr = HR; v.co = CO; v.svr = 100 * SVR / SVR0; v.map = MAP;
  const PP = 42 * (M.ppF || 1) * Math.pow(SV / SV0, 0.9) * (1 + 0.25 * clamp(d.svr, 0, 1)) * (pt.age === 'mayor' ? 1.25 : 1);
  v.sbp = MAP + 2 * PP / 3; v.dbp = MAP - PP / 3;
  // respiratorio + quimiorreflejo
  // la respuesta ventilatoria al CO₂ también tolera (parcialmente): por eso el dependiente en su estado
  // habitual ventila y no queda en acidosis respiratoria crónica
  const rAtt = M.tolEff && M.tolEff.MOR && M.tolEff.MOR.rr != null ? M.tolEff.MOR.rr : 1;
  // El anestésico (apertura directa de GABA-A) aplana la respuesta al CO₂ y reduce sobre todo el volumen corriente:
  // con propofol en dosis de anestesia el paciente que respira solo hipoventila (PaCO₂ 50–60), y con dosis de
  // inducción o junto a un opioide cae en apnea.
  const chemo = clamp(1 - 0.8 * pos(a.MOR || 0) * rAtt - 0.35 * pos(a.GABAA || 0) - 0.5 * pos(a.GABAD || 0) - 0.5 * neg(a.NMJ || 0), 0.05, 1) * M.chemo;
  // Depresión respiratoria supralineal: cerca de la ocupación completa del receptor mu el impulso respiratorio
  // se pierde y aparece apnea, no una bradipnea proporcional. Las benzodiacepinas suman a ese impulso (sinergia
  // descrita entre opioides y sedantes), que es la combinación que produce la mayoría de las muertes.
  // La tolerancia respiratoria es parcial: sube el umbral de ocupación al que se pierde el impulso, pero mucho
  // menos de lo que sube el de la analgesia. Por eso el margen entre el efecto buscado y la apnea se estrecha.
  const resp = clamp(pos(a.MOR || 0) + 0.25 * pos(a.GABAA || 0) + 0.85 * pos(a.GABAD || 0), 0, 1);
  const thrA = clamp(0.72 + 0.28 * (1 - rAtt), 0.72, 0.97);
  const apn = resp > thrA ? clamp(Math.pow((resp - thrA) / (1 - thrA), 2), 0, 1) : 0;
  const VT = 480 * Math.max(0.15, 1 + d.vt) * (1 - 0.12 * apn);
  const RR0 = M.RR0 * Math.max(0, 1 + d.rr) * (1 - 0.82 * apn);
  v.apnea = apn;
  /* VENTILACIÓN MECÁNICA. Sin ella, toda dosis anestésica termina en apnea e hipoxia, porque el modelo solo
     sabía respirar por impulso propio: no se podía simular lo que ocurre en un pabellón, donde al paciente
     se le ventila justamente porque el anestésico le quitó el impulso. Con el respirador puesto, el minuto
     volumen lo fija la máquina y no el impulso, de modo que desaparece el bucle del quimiorreflejo —no tiene
     sentido que el CO₂ corrija una frecuencia que el paciente no decide— y la oxigenación pasa a depender de
     la fracción inspirada de oxígeno. La apnea se sigue calculando, porque mide el efecto del fármaco sobre
     el impulso y es lo que dice si el paciente podría volver a respirar solo, pero ya no causa hipoxia:
     eso es exactamente lo que hace el respirador. */
  const VM = pt && pt.vm;
  let RR = RR0, PaCO2 = 40;
  if (VM) {
    RR = Math.max(1, VM.rr || 14);
    const MV = RR * Math.max(100, VM.vt || 500);
    PaCO2 = clamp(40 * (M.RR0 * 480 / Math.max(MV, 250 * M.RR0 / 14)) * (v.metab / 100), 18, 130);
  } else {
    for (let i = 0; i < 12; i++) {
      const MV = RR * VT;
      PaCO2 = clamp(40 * (M.RR0 * 480 / Math.max(MV, 250 * M.RR0 / 14)) * (v.metab / 100), 18, 130);
      const tRR = clamp(RR0 * (1 + (PaCO2 > 40 ? 0.035 * chemo : 0.012) * (PaCO2 - 40)), 0, 50);
      RR = RR * 0.5 + tRR * 0.5;
    }
  }
  v.vm = VM ? { rr: RR, vt: Math.max(100, VM.vt || 500), fio2: clamp(VM.fio2 || 0.21, 0.21, 1) } : null;
  v.mv = RR * (VM ? Math.max(100, VM.vt || 500) : VT) / 1000;   // minuto volumen en L/min
  v.rr = RR; v.paco2 = PaCO2; v.wd = clamp(100 * (d.wd || 0), 0, 100);
  v.cough = clamp(d.cough, 0, 100);
  v.bronch = clamp(100 + d.bronch, 20, 200);
  const pc = Math.min(1, M.pc) * clamp(1 + 2.5 * (dd.pre || 0), 0.15, 1.6);
  v.cong = pc;
  // Ecuación del gas alveolar: PAO₂ = FiO₂ · (presión barométrica − presión de vapor de agua) − PaCO₂/R.
  // Con aire ambiental la fracción inspirada es 0,21 y el primer término vale 150 mmHg, que es lo que había
  // escrito como constante; con oxígeno suplementario sube, y por eso la hipoventilación se tolera mucho
  // mejor con oxígeno que sin él, que es de los puntos que más conviene que un alumno vea.
  const fio2 = (pt && pt.vm && clamp(pt.vm.fio2 || 0.21, 0.21, 1)) || (pt && pt.fio2 ? clamp(pt.fio2, 0.21, 1) : 0.21);
  v.fio2 = fio2;
  const PaO2 = Math.max(5, fio2 * 713 - PaCO2 / 0.8 - 8 - (v.bronch < 100 ? (100 - v.bronch) * 0.35 : 0) - M.aa - 40 * pc);
  v.spo2 = clamp(100 / (1 + 23400 / (Math.pow(PaO2, 3) + 150 * PaO2)), 30, 100);
  // SNC
  let rass = d.rass;
  if (PaCO2 > 65) rass -= (PaCO2 - 65) / 12;
  if (MAP < 55) rass -= (55 - MAP) / 8;
  if (glu < 55) rass -= (55 - glu) / 8;
  if (v.spo2 < 80) rass -= (80 - v.spo2) / 10;
  v.rass = clamp(rass, -5, 4);
  // Escala de Riker (SAS 1–7): equivalencia aproximada desde el estado de alerta interno (−5 a +4)
  v.sas = rassToSas(v.rass);
  // SAS sin la sedación farmacológica: separa el coma por enfermedad o toxicidad del coma inducido por sedantes
  v.sasDz = rassToSas(clamp(rass - ((dd && dd.rassSed) || 0), -5, 4));
  v.analg = clamp(d.analg, 0, 100);
  v.pupil = clamp(3.5 + d.pupil, 1, 8.5);
  v.temp = clamp(36.8 + d.temp, 28, 42.5)   /* v1.0.0-rc.1: el piso baja de 33 a 28 °C para que quepa la hipotermia accidental profunda */;
  v.sero = clamp(d.sero, 0, 100);
  v.seiz = clamp(100 + d.seiz, 5, 300);
  v.eps = clamp(d.eps, 0, 100);
  v.percep = clamp(d.percep, 0, 100);
  v.emerg = clamp(d.emerg, 0, 100);
  v.anx = clamp(d.anx * (v.rass < -2 ? 0.4 : 1), 0, 100);
  v.mood = clamp(d.mood, 0, 100);
  // GI / hepático
  v.nausea = clamp(d.nausea, 0, 100);
  v.motil = clamp(100 * (1 + d.motil), 2, 350);
  v.phg = clamp(2 + d.phg, 1, 7.2);
  v.mucosa = clamp(100 + d.mucosa, 5, 140);
  // En la falla hepática fulminante por paracetamol la ALT pasa habitualmente de 10 000 U/L y hay series con
  // valores de 20 000 a 30 000, así que un techo de 12 000 recortaba casos reales y dejaba la curva plana.
  v.alt = clamp(25 + d.alt, 5, 30000);
  v.ldl = clamp(130 + d.ldl, 25, 400);
  v.alp = clamp((pt.age === 'ped' ? 240 : 75) + d.alp, 20, 3000);
  v.bd = clamp(0.15 + d.bd, 0, 40);
  v.bi = clamp(0.5 + d.bi, 0.05, 30);
  // v66: se retira el término que leía v.inr antes de asignarlo (siempre falso). Leerlo bien tampoco servía: el INR sube
  // también con acenocumarol o heparina, y el anticoagulado no tiene hiperamonemia. El aporte de la cirrosis va ahora en
  // su propia regla (Tarantino 2009) y el de la falla hepática aguda en la regla de lesión hepática.
  v.nh3 = clamp(30 + d.nh3 + (v.alt > 1000 ? (v.alt - 1000) * 0.02 : 0), 10, 900);
  // renal
  // v58: el umbral de autorregulación es relativo a la presión normal del propio paciente. Con el umbral fijo del
  // adulto (75 mmHg), un lactante sano, cuya presión media normal es 55–60, aparecía con la filtración a 60 %.
  const pThr = Math.min(75, 75 * M.MAP0 / 92), pFlo = 35 * pThr / 75;
  const perf = MAP >= pThr ? 1 : clamp((MAP - pFlo) / (pThr - pFlo), 0.05, 1);
  // la lesión tubular acumulada (nefrotoxicidad o mioglobinuria) reduce la filtración con retraso
  const renLoss = (dd && dd.gfrLoss) || 0;
  v.gfr = clamp((M.clcrInt != null ? M.clcrInt : M.clcr) * Math.max(0.05, 1 + d.gfr) * perf * (1 - renLoss), 1, 220);
  // La terapia extracorpórea también depura las moléculas pequeñas: urea, creatinina y potasio. Se expresa como
  // un aclaramiento equivalente en mL/min que se suma a la filtración para esos solutos (no para los fármacos,
  // que tienen su propio cálculo por cribado). En hemodiálisis intermitente se usa el promedio del ciclo, porque
  // el nivel que se mide en clínica es el previo a la sesión.
  v.eccCl = M.eccSol || 0;
  const gfrSol = v.gfr + v.eccCl;
  v.diur = clamp(60 * Math.max(0, 1 + d.diur) * Math.pow(clamp(v.gfr / 100, 0.02, 1.5), 0.7), 0, 900);
  // nitrógeno ureico: se filtra y reabsorbe; sube con la caída de filtración, el catabolismo y la deshidratación/hipoperfusión
  // azoemia por filtración absoluta (como la creatinina) + componente prerrenal (hipoperfusión) + catabolismo
  // la urea se produce proporcionalmente a la masa corporal, así que el lactante no parte del valor del adulto
  const bun0 = pt.age === 'ped' ? (pt.yrs != null && pt.yrs < 2 ? 7 : 10) : 14;
  v.bun = clamp(bun0 * Math.pow(Math.max(gfrSol, 3) / 100, -0.7)
    + (d.bunUp || 0) + (v.map < 70 ? (70 - v.map) * 0.3 : 0), 3, 200);
  // creatinina: marcador de acumulación, va por detrás de la caída de la filtración
  v.creat = dd && dd.creatAbs ? clamp(dd.creatAbs * Math.pow(Math.max(gfrSol, 3) / Math.max(3, M.clcr * (1 - renLoss) + v.eccCl), -0.4), 0.1, 25)
    : clamp((M.cr0 || 0.9) * 100 / Math.max(gfrSol, 3), 0.1, 25);
  v.na = clamp(140 + d.na, 110, 170);
  v.creat = clamp(v.creat + (d.crSec || 0), 0.1, 25);   // v65: la inhibición de OCT2/MATE sube la creatinina sin tocar la filtración
  v.k = clamp(4.2 + d.k + (gfrSol < 30 ? (30 - gfrSol) * 0.025 : 0), 1.5, 9);
  v.mg = clamp(2.0 + d.mg, 0.5, 15);
  v.ca = clamp(9.4 + d.ca, 5, 16);
  // ECG
  // basal: las mujeres tienen un QTc ≈ 8-10 ms mayor y aumenta algo con la edad; la bradicardia lo prolonga
  // (sobrecorrección de Bazett y mayor dispersión de la repolarización), lo que importa frente a fármacos que bloquean IKr
  const qt0 = 420 + (pt.sex === 'F' ? 9 : 0) + (pt.yrs != null ? clamp((pt.yrs - 40) * 0.25, -5, 12) : 0);
  const brady = v.hr < 55 ? Math.min(25, (55 - v.hr) * 0.8) * (1 + 0.04 * Math.max(0, d.qt)) : 0;
  v.qtc = clamp(qt0 + d.qt + brady + (v.k < 3.5 ? (3.5 - v.k) * 22 : 0) + (v.mg < 1.7 ? (1.7 - v.mg) * 25 : 0) + (v.ca < 8.5 ? (8.5 - v.ca) * 8 : 0), 330, 700);
  v.arr = clamp(5 + d.arr + (v.qtc > 460 ? (v.qtc - 460) * 0.6 : 0)
    + (v.k > 5.5 ? (v.k - 5.5) * 30 * (1 - 0.75 * pos(a.MEMB || 0)) : 0)
    + (v.k < 3.2 ? (3.2 - v.k) * 20 : 0)
    - (v.mg > 2.4 ? Math.min(15, (v.mg - 2.4) * 8) : 0)
    + (HR > 150 ? (HR - 150) * 0.4 : 0), 0, 100);
  v.lact = clamp(1 + d.lact + (MAP < 65 ? (65 - MAP) * 0.07 : 0) + (v.spo2 < 85 ? (85 - v.spo2) * 0.05 : 0), 0.4, 25);
  // ECG: ensanchamiento del QRS por bloqueo de canales de Na⁺ (tricíclicos, bupropión, antiarrítmicos Ia/Ic)
  v.qrs = clamp(90 + d.qrs, 60, 220);
  // equilibrio ácido-base: anión gap → HCO₃⁻ → pH por Henderson–Hasselbalch con la PaCO₂ del modelo respiratorio
  v.ag = clamp(10 + d.ag + (v.lact - 1), 2, 45);
  // compensación renal de la hipoventilación sostenida (≈ 0,35 mEq/L por mmHg de PaCO₂ crónico)
  const comp = clamp(12 * ((dd && dd.hco3comp) || 0), 0, 14);
  v.hco3 = clamp(24 - (v.ag - 10) + d.hco3 + comp, 3, 55);
  v.ph = clamp(6.1 + Math.log10(v.hco3 / (0.03 * v.paco2)), 6.6, 7.8);
  // co-oximetría: la metahemoglobina no transporta O₂ y satura la lectura del pulsioxímetro en torno a 85 %
  v.methb = clamp(1 + d.methb, 0, 80);
  if (v.methb > 2) { const w = Math.min(1, v.methb / 35); v.spo2 = clamp(85 + (v.spo2 - 85) * (1 - w), 30, 100); }
  // hemostasia
  v.hb = clamp(14 + d.hb, 3, 22);
  v.inr = clamp(1 + d.inr, 0.8, 12);
  v.aptt = clamp(30 + d.aptt, 20, 180);
  v.anticoag = clamp(d.anticoag, 0, 100);
  v.plt = clamp(100 + d.plt, 3, 100);
  v.pltc = clamp(250 + d.pltc, 2, 900);
  v.bleed = clamp(5 + (100 - v.plt) * 0.3 + (v.inr - 1) * 12 + (v.aptt - 30) * 0.35 + v.anticoag * 0.3 + (100 - v.mucosa) * 0.25, 0, 100);
  // inmunológico / musculoesquelético
  v.infl = clamp(100 + d.infl, 5, 250);
  v.lymph = clamp(100 + d.lymph, 10, 200);
  v.abx = clamp(d.abx, 0, 100);
  v.antiv = clamp(d.antiv, 0, 100);
  v.tone = clamp(100 + d.tone, 5, 250);
  v.rigid = clamp(d.rigid, 0, 100);
  v.myo = clamp(d.myo, 0, 100);
  v.ck = clamp(120 + d.ck + ((dd && dd.ckAbs) || 0), 20, 200000);   // la CK viene del estado muscular (con su propia t½), no del índice instantáneo
  v.tremor = clamp(d.tremor, 0, 100);
  v.uterus = clamp(100 + d.uterus, 5, 400);
  v.edema = clamp(d.edema, 0, 100); v.histR = clamp(d.histR, 0, 100); v.oto = clamp(d.oto, 0, 100); v.atax = clamp(d.atax, 0, 100);
  v.gsh = dd && dd.gshPct != null ? dd.gshPct : 100;
  v.cort = dd && dd.cortPct != null ? dd.cortPct : 100;
  v.sitepain = 0; v.phleb = 0; v.extrav = 0; v.osmVVP = 0; v.phVVP = 7.4;
  return v;
}

/* ===== Reglas de interacción y de alerta =====
   Las reglas que se evalúan antes de la fisiología (interacciones, duplicidades, dosis máximas) y
   después de ella (hallazgos, valores críticos, toxidromes). */
/* ===================== REGLAS DE INTERACCIÓN ===================== */
function ruleCtx(sim, idx, act, d) {
  const reg = sim.reg;
  const idxOf = id => reg.findIndex(x => x.id === id);
  const has = id => idxOf(id) >= 0;
  const nm = di => DB[reg[di].id].n;
  const on = (T, sign, thr) => (act.ct[T] || []).filter(o => (sign > 0 ? o.v > (thr || 0.08) : o.v < -(thr || 0.08))).map(o => o.di);
  const cond = id => (sim.pt.conds && sim.pt.conds[id] ? sim.pt.conds[id].st : null);
  const ids = (...a) => reg.map((x, i) => (a.includes(x.id) ? i : -1)).filter(i => i >= 0);
  // Dosis diaria TOTAL de un fármaco, sumando todas sus líneas. Las reglas de dosis máxima miraban
  // una línea a la vez, así que repartir la dosis en dos líneas (el error de duplicación que un
  // estudiante comete sin querer, o la carga + mantención) las esquivaba por completo.
  const dosisDia = id => reg.filter(x => x.id === id).reduce((t, it) => {
    if (!(it.dose > 0)) return t;
    if (nulo(it)) return t;
    if (it.mode === 'unica') return t + it.dose;              // una sola toma: cuenta ese día
    const tau = it.tau > 0 ? it.tau : 24;
    return t + (it.mode === 'continua' ? it.dose * 24 : it.dose * 24 / tau);
  }, 0);
  const ex = exAt(sim, idx);
  return { sim, idx, a: act.a, ct: act.ct, d, reg, has, idxOf, nm, on, pt: sim.pt, M: sim.M, cond, ids, dosisDia, ex };
}
const uniq = arr => [...new Set(arr)];

// Reglas que modifican el estado (antes de la fisiología)
const PRE = [
  c => { // opioide + depresor SNC
    const m = pos(c.a.MOR || 0), g = pos(c.a.GABAA || 0) + 0.3 * pos(c.a.A2 || 0) + 0.5 * neg(c.a.H1 || 0) * 0.6;
    if (m < 0.12 || g < 0.12) return null;
    const s = Math.min(1, m * g * 3);
    c.d.rr -= 0.22 * s; c.d.vt -= 0.06 * s; c.d.rass -= 0.6 * s;
    const ds = uniq([...c.on('MOR', 1), ...c.on('GABAA', 1), ...c.on('A2', 1), ...c.on('H1', -1, 0.2)]);
    return { id: 'opi-dep', sev: s > 0.3 ? 'grave' : 'moderada', type: 'PD', title: 'Depresión respiratoria y sedación supraaditivas', drugs: ds, s,
      body: 'Opioide μ + depresor GABAérgico/α2/antihistamínico: la depresión del centro respiratorio del tronco y de la respuesta ventilatoria al CO₂ es sinérgica, no solo aditiva. Monitorizar FR, SpO₂ y capnografía, titular a dosis menores y tener naloxona (y flumazenil si hay BZD) disponibles.' };
  },
  c => { // síndrome serotoninérgico (la psilocina no se cuenta: su riesgo de síndrome serotoninérgico es bajo)
    const src = uniq([...c.on('SERT', -1, 0.05), ...c.on('HT1A', 1, 0.15)]).filter(di => c.reg[di].id !== 'psilocibina');
    const L = neg(c.a.SERT || 0);
    if (src.length < 2 || L < 0.6) return null;
    const s = clamp((L - 0.6) / 0.35 + 0.15 * (src.length - 2), 0.1, 1);
    const s2 = s * s;
    c.d.sero += 30 * s2; c.d.temp += 1.6 * s2; c.d.hr += 0.25 * s2; c.d.tremor += 35 * s2; c.d.rigid += 25 * s2; c.d.pupil += 1 * s2; c.d.rass += 1 * s2;
    return { id: 'sero', sev: s > 0.75 ? 'grave' : 'moderada', type: 'PD', title: 'Riesgo de síndrome serotoninérgico', drugs: src, s,
      body: 'Dos o más fármacos aumentan la serotonina sináptica (inhibición de SERT, liberación o agonismo 5-HT1A). Vigilar criterios de Hunter: clonus inducible o espontáneo, hiperreflexia, hipertermia, diaforesis, temblor y agitación. Manejo: suspender, benzodiacepinas, enfriamiento y ciproheptadina en cuadros moderados.' };
  },
  c => { // triple whammy
    const raas = Math.max(neg(c.a.ACE || 0), neg(c.a.AT1 || 0)), diu = neg(c.a.NKCC2 || 0), nsaid = Math.max(neg(c.a.COX2 || 0), 0.7 * neg(c.a.COX1 || 0));
    if (raas < 0.3 || diu < 0.2 || nsaid < 0.3) return null;
    const s = Math.min(raas, diu * 1.5, nsaid, 1);
    c.d.gfr -= 0.4 * s; c.d.k += 0.4 * s; c.d.diur -= 0.4 * s;
    return { id: 'tw', sev: 'grave', type: 'PD', title: 'Triple whammy: IECA/ARA-II + diurético + AINE', drugs: uniq([...c.on('ACE', -1), ...c.on('AT1', -1), ...c.on('NKCC2', -1), ...c.on('COX2', -1), ...c.on('COX1', -1)]), s,
      body: 'El IECA/ARA-II dilata la arteriola eferente, el diurético reduce la volemia y el AINE contrae la aferente (pérdida de prostaglandinas renales): la presión de filtración cae y aparece lesión renal aguda prerrenal con hiperkalemia. Evitar la combinación, sobre todo en adultos mayores o con depleción de volumen.' };
  },
  c => { // doble bloqueo SRAA
    if (neg(c.a.ACE || 0) < 0.3 || neg(c.a.AT1 || 0) < 0.3) return null;
    c.d.k += 0.3; c.d.gfr -= 0.1;
    return { id: 'raas2', sev: 'grave', type: 'PD', title: 'Doble bloqueo del SRAA (IECA + ARA-II)', drugs: uniq([...c.on('ACE', -1), ...c.on('AT1', -1)]), s: 1,
      body: 'La combinación IECA + ARA-II no mejora desenlaces y aumenta hiperkalemia, hipotensión y lesión renal (ONTARGET, VA NEPHRON-D). No se recomienda.' };
  },
  c => { // tramadol + ondansetrón
    if (!c.has('tramadol') || !c.has('ondansetron')) return null;
    const s = neg(c.a.HT3 || 0); if (s < 0.2) return null;
    c.d.analg -= 12 * s;
    return { id: 'tra-ond', sev: 'leve', type: 'PD', title: 'Ondansetrón puede reducir la analgesia del tramadol', drugs: [c.idxOf('tramadol'), c.idxOf('ondansetron')], s,
      body: 'Parte de la analgesia del tramadol depende de vías serotoninérgicas descendentes con receptores 5-HT3 espinales; su bloqueo se ha asociado a mayor consumo de tramadol.' };
  },
  c => { // psilocibina + ISRS crónico
    if (!c.has('psilocibina')) return null;
    const ssri = c.reg.map((it, di) => ({ it, di })).filter(o => ['sertralina', 'escitalopram', 'fluoxetina', 'amitriptilina'].includes(o.it.id) && o.it.mode === 'cronica');
    if (!ssri.length || neg(c.a.SERT || 0) < 0.3) return null;
    c.d.percep *= 0.6;
    return { id: 'psi-isrs', sev: 'moderada', type: 'PD', title: 'Atenuación de la respuesta a psilocibina por uso crónico de ISRS', drugs: [c.idxOf('psilocibina'), ...ssri.map(o => o.di)], s: 0.6,
      body: 'El tratamiento prolongado con inhibidores de la recaptación se asocia a regulación a la baja de 5-HT2A y menor intensidad subjetiva. La evidencia es limitada y heterogénea (pequeños estudios controlados y series); el modelo aplica una reducción fija del 40 % como aproximación docente.' };
  },
  c => { // potenciación de AVK
    if (neg(c.a.VKOR || 0) < 0.2) return null;
    const pot = ['ceftriaxona', 'azitromicina', 'amoxiclav', 'amoxicilina', 'fluoxetina'].filter(c.has);
    if (c.dosisDia('paracetamol') >= 2000) pot.push('paracetamol');   // suma de todas las líneas
    if (!pot.length) return null;
    c.d.inr += 0.45 * neg(c.a.VKOR) * Math.min(2, pot.length);
    return { id: 'avk', sev: 'moderada', type: 'PK/PD', title: 'Potenciación del antagonista de vitamina K', drugs: [c.idxOf('acenocumarol'), ...pot.map(c.idxOf)], s: 0.5,
      body: 'Los antibióticos alteran la flora productora de vitamina K2 (y algunos inhiben CYP2C9); el paracetamol regular ≥ 2 g/día interfiere con el ciclo de la vitamina K. Controlar INR a los 3–5 días de iniciar o suspender.' };
  }
];

// Fenómenos de emergencia de la ketamina: ver la nota en pdAt. e0 fija el 25 % sin benzodiazepina y g50,
// el 8 % con midazolam 0,03 mg/kg (ocupación de GABA-A ≈ 0,45 en el momento del despertar). Sener 2011.
const EMERG = { e0: 40, g50: 0.212 };

// Reglas de alerta (después de la fisiología)
// Parámetros cuyo valor crítico NO genera alerta, con la razón. Cualquier parámetro que no esté aquí y no
// tenga una regla propia es un hallazgo que el modelo calcularía sin avisar: val/test_exposicion.js lo exige.
const SIN_ALERTA = {
  analg: 'la analgesia es la meta del tratamiento, no un hallazgo',
  eva: 'el dolor tiene su propia lectura en la ficha del paciente',
  sas: 'la profundidad de sedación es la meta en anestesia; el coma pesa en el índice de riesgo',
  abx: 'actividad antibacteriana: eficacia, no toxicidad',
  antiv: 'supresión viral: eficacia, no toxicidad',
  mucosa: 'protección de mucosa: efecto buscado',
  phg: 'el pH gástrico alto es el efecto buscado del inhibidor de bomba',
  ldl: 'el descenso del LDL es la meta de la estatina',
  plt: 'la antiagregación es el efecto buscado; el riesgo se expresa en el sangrado',
  anticoag: 'la anticoagulación es el efecto buscado; el riesgo se expresa en el sangrado',
  bleed: 'tiene su propia regla de riesgo hemorrágico',
  co: 'el gasto cardíaco se interpreta junto a la presión y la perfusión, no por sí solo',
  hb: 'la anemia no es un efecto agudo del fármaco en este modelo',
  mood: 'los síntomas depresivos no son un hallazgo agudo',
  percep: 'la alteración perceptiva se expresa en los toxidromes',
  infl: 'la respuesta inflamatoria es contexto de la enfermedad, no hallazgo del fármaco',
  lymph: 'la linfopenia por corticoide se interpreta en días, no en el corte',
  hgp: 'producción hepática de glucosa: mecanismo intermedio, se expresa en la glucemia',
  metab: 'tasa metabólica: mecanismo intermedio, se expresa en temperatura y consumo',
  motil: 'la motilidad digestiva se expresa en los toxidromes y en el estreñimiento opioide',
  gsh: 'la reserva de glutatión se expresa en la lesión hepática',
  myo: 'mecanismo intermedio: se expresa en la CK, que sí tiene regla propia',
  gfr: 'la filtración se expresa en la creatinina y en la escala KDIGO',
  sero: 'la regla de síndrome serotoninérgico se dispara por la activación de los receptores, no por este agregado',
  qtc: 'tiene su propia regla de prolongación del QTc',
  sitepain: 'la vía de administración tiene su propio análisis de preparación',
  phleb: 'la vía de administración tiene su propio análisis de preparación',
  extrav: 'la vía de administración tiene su propio análisis de preparación',
  osmVVP: 'la vía de administración tiene su propio análisis de preparación',
  phVVP: 'la vía de administración tiene su propio análisis de preparación',
  svr: 'la resistencia vascular se interpreta junto a la presión arterial, que sí alerta',
  pupil: 'el diámetro pupilar es signo diagnóstico de los toxidromes, no hallazgo por sí solo',
  anx: 'la ansiedad se expresa en los toxidromes y en la abstinencia',
  nausea: 'las náuseas se expresan en los toxidromes y en la propia lectura del paciente',
  wd: 'tiene su propia regla de abstinencia',
  atax: 'tiene su propia regla de toxicidad cerebelosa',
  oto: 'tiene su propia regla de ototoxicidad',
  eps: 'tiene su propia regla de extrapiramidalismo',
  methb: 'tiene su propia regla de metahemoglobinemia',
  seiz: 'tiene su propia regla de umbral convulsivo',
  ck: 'tiene su propia regla de rabdomiólisis',
  alt: 'tiene su propia regla de lesión hepática',
  creat: 'tiene su propia regla renal y escala KDIGO',
  ph: 'tiene su propia regla ácido-base', paco2: 'tiene su propia regla ácido-base',
  hco3: 'tiene su propia regla ácido-base', ag: 'tiene su propia regla ácido-base',
  spo2: 'tiene su propia regla de hipoxemia', rr: 'tiene su propia regla respiratoria',
  hr: 'tiene su propia regla de frecuencia cardíaca', sbp: 'se evalúa por la presión arterial media',
  dbp: 'se evalúa por la presión arterial media', map: 'tiene su propia regla de hipotensión',
  k: 'tiene su propia regla de potasio', glu: 'tiene su propia regla de glucemia',
  lact: 'tiene su propia regla de hiperlactatemia', inr: 'tiene su propia regla de coagulopatía',
  nh3: 'se expresa en la regla de lesión hepática', alp: 'se interpreta junto a la bilirrubina en la regla hepática',
  bd: 'se interpreta en la regla hepática', bi: 'se interpreta en la regla hepática',
  bun: 'se interpreta junto a la creatinina', mg: 'tiene su propia regla de magnesemia en el índice de riesgo',
  rigid: 'la rigidez torácica se expresa en la ventilación y la saturación',
  uterus: 'la contractilidad uterina se evalúa en el contexto obstétrico de la ficha',
  histR: 'la reacción histaminérgica se expresa en la presión arterial y el prurito del paciente',
  tremor: 'el temblor se expresa en los toxidromes y en la abstinencia',
  edema: 'tiene su propia regla de retención hídrica',
};
// Contextos en que el valor crítico de un parámetro es lo esperado y avisarlo sería gritar en falso:
// la anuria del paciente en diálisis o con ERC terminal no es un hallazgo nuevo, es su situación de base.
const CRIT_OMITE = {
  // los fenómenos de emergencia tienen su propia regla, con el manejo (benzodiazepina) y el matiz de que la
  // cifra es un porcentaje esperado de pacientes, no la gravedad de este paciente
  emerg: () => true,
  diur: c => {
    const e = c.pt.ecc && c.pt.ecc.mode && c.pt.ecc.mode !== 'none';
    const r = c.pt.conds && c.pt.conds.erc;
    return !!e || (r && ['g5', 'hd'].includes(r.st));
  },
};
// Qué objetivos moleculares mueven cada parámetro, para atribuir la alerta al fármaco responsable.
const PARAM_TG = (() => {
  const m = {};
  for (const t in TG) for (const d of ['up', 'dn']) {
    const mp = TG[t][d]; if (!mp) continue;
    for (const k in mp) { (m[k] = m[k] || []).push([t, d === 'up' ? 1 : -1, mp[k]]); }
  }
  return m;
})();
// Dosis máxima diaria del adulto con función normal, en la unidad de la ficha de cada fármaco.
// Tomada de la ficha del producto, no de memoria: `src` dice de dónde sale cada cifra.
// Criterio: se usa la dosis diaria MÁS ALTA que alguna indicación autoriza, para que la alerta no
// salte en un uso legítimo; `nota` aclara el máximo habitual y las excepciones. `mgkg` fija además
// un techo por kilo (pediatría y bajo peso) y `ren` el techo con ClCr por debajo de `renClcr`.
// Los fármacos que se titulan contra efecto (vasopresores, sedación, insulina, oxitocina, antídotos)
// y los de margen estrecho guiados por concentración (vancomicina, aminoglucósidos, fenitoína,
// digoxina) no llevan techo diario: su exceso se detecta por concentración y efecto, no por dosis.
// v61: revisados los 58 fármacos sin techo. Siguen sin él, a propósito:
//   · se titulan contra un efecto medible: vasopresores, propofol, dexmedetomidina, ketamina, midazolam EV,
//     insulina, oxitocina, heparina (TTPa), acenocumarol (INR), furosemida (diuresis), levotiroxina (TSH),
//     KCl, magnesio, calcio, bicarbonato, salbutamol de rescate;
//   · se guían por concentración o por una escala: vancomicina, aminoglucósidos, fenitoína, digoxina;
//   · el techo lo fija el protocolo del antídoto, no una dosis diaria: naloxona, flumazenil, atropina,
//     pralidoxima, fisostigmina, N-acetilcisteína, azul de metileno, glucagón, vitamina K, protamina,
//     idarucizumab, hidroxocobalamina, carbón, carnitina, azul de metileno;
//   · se dosifican por peso o por esquema fijo sin máximo diario de ficha: enoxaparina, anticoagulantes
//     orales directos, corticoides sistémicos, opioides en dolor crónico o cuidados paliativos (morfina,
//     metadona, fentanilo, buprenorfina), antirretrovirales de dosis fija.
// Los opioides merecen una nota: no tienen techo de ficha porque la dosis sube con la tolerancia, y el
// simulador los vigila por depresión respiratoria, no por miligramos.
const DMAX = {
  paracetamol: { d: 4000, mgkg: 75, nota: 'Con hepatopatía, desnutrición o alcohol crónico el límite baja a 2 g/día.', src: 'SmPC/ficha: 4 g/día en adulto; 75 mg/kg/día bajo ~53 kg' },
  ibuprofeno: { d: 2400, nota: 'Sin receta el máximo es 1200 mg/día; 1200–1800 mg/día es la dosis habitual con receta.', src: 'SmPC eMC 14365: «no exceder 2400 mg al día en dosis divididas»' },
  tramadol: { d: 400, ren: 200, renClcr: 30, nota: 'Con ClCr < 30 el intervalo pasa a 12 h y el máximo a 200 mg/día; en hepatopatía grave, 50 mg c/12 h.', src: 'USPI DailyMed a6cbd5de: «not to exceed 400 mg/day»' },
  atorvastatina: { d: 80, nota: 'La mayoría se controla con 10–20 mg/día; a 80 mg sube el riesgo de miopatía.', src: 'SmPC eMC 13672: «la dosis máxima es 80 mg una vez al día»' },
  enalapril: { d: 40, nota: 'Mantención habitual 20 mg/día; en insuficiencia cardíaca el máximo se da en dos tomas.', src: 'SmPC eMC 15635: «la dosis máxima es 40 mg diarios»' },
  losartan: { d: 150, nota: 'En hipertensión el máximo es 100 mg/día; los 150 mg/día solo se alcanzan titulando en insuficiencia cardíaca.', src: 'SmPC eMC 7062: 100 mg/día en HTA, hasta 150 mg/día en IC' },
  amlodipino: { d: 10, nota: 'Dosis única diaria; no hay beneficio documentado por encima de 10 mg.', src: 'SmPC eMC 13534: «dosis máxima de 10 mg»' },
  bisoprolol: { d: 20, ren: 10, renClcr: 20, nota: 'Con ClCr < 20 o hepatopatía grave no debe pasar de 10 mg/día. En insuficiencia cardíaca el máximo es 10 mg/día.', src: 'SmPC eMC 102624: «máximo recomendado 20 mg/día»' },
  metformina: { d: 3000, nota: 'En tres tomas. El ajuste real lo manda la función renal: suspender con TFG < 30.', src: 'SmPC eMC 13161: «la dosis máxima recomendada es 3 g diarios»' },
  sertralina: { d: 200, nota: 'Subir de 50 en 50 mg con una semana entre cambios.', src: 'SmPC eMC 14328: «hasta un máximo de 200 mg/día»' },
  escitalopram: { d: 20, nota: 'La seguridad por encima de 20 mg/día no está demostrada; en mayores de 65 años el máximo es 10 mg/día.', src: 'SmPC eMC 101944: «la seguridad de dosis diarias sobre 20 mg no se ha demostrado»' },
  fluoxetina: { d: 60, nota: 'Ficha europea 60 mg/día; la estadounidense permite hasta 80 mg/día.', src: 'SmPC eMC 15589: «hasta un máximo de 60 mg»' },
  amitriptilina: { d: 150, nota: 'En mayores de 65 años o con cardiopatía, 100–150 mg/día y con cautela sobre 100 mg.', src: 'SmPC eMC 10849: «hasta 150 mg diarios repartidos en dos tomas»' },
  quetiapina: { d: 800, nota: 'En esquizofrenia y manía el rango eficaz es 400–800 mg/día; en depresión bipolar la recomendada es 300 mg/día.', src: 'SmPC eMC 3613: «puede aumentarse a 800 mg diarios»' },
  ondansetron: { d: 32, dosis: 16, nota: 'Ninguna dosis intravenosa aislada debe pasar de 16 mg, por prolongación del QT.', src: 'SmPC eMC 6469: rango 8–32 mg/día' },
  claritromicina: { d: 1000, ren: 500, renClcr: 30, nota: 'Con ClCr < 30 se reduce a la mitad y no más de 14 días. En micobacteriosis se usan dosis mayores.', src: 'SmPC eMC 4357: 500 mg c/12 h en infección grave' },
  rifampicina: { d: 1200, nota: 'En tuberculosis el máximo es 600 mg/día (450 si pesa menos de 50 kg); los 1200 mg/día solo corresponden a profilaxis de meningococo, 600 mg c/12 h durante 2 días.', src: 'SmPC eMC 8788: 600 mg/día en TBC; 600 mg c/12 h × 2 días en profilaxis' },
  ceftriaxona: { d: 4000, nota: 'Sobre 2 g/día conviene repartir en dos dosis cada 12 h.', src: 'SmPC eMC 15077: 2–4 g/día en meningitis, endocarditis y neutropenia febril' },
  meropenem: { d: 6000, nota: 'Los 2 g c/8 h se reservan a meningitis, fibrosis quística y gérmenes poco sensibles.', src: 'SmPC eMC 5067: «hasta 2 g tres veces al día»' },
  piptazo: { d: 16000, nota: 'Expresado como piperacilina: 4 g/0,5 g cada 6 h es la pauta máxima (neumonía grave, neutropenia febril).', src: 'SmPC eMC 8757: 4 g/0,5 g cada 6 h' },
  cefepime: { d: 6000, nota: 'Los 2 g c/8 h corresponden a infección muy grave o con riesgo vital.', src: 'SmPC eMC 9671: 2 g c/8 h en infección muy grave' },
  aas: { d: 3900, nota: 'Es el techo analgésico y antipirético; como antiagregante la dosis es de 75–100 mg/día y nunca se acerca. Sobre 3–4 g/día aparecen el tinnitus y la acidosis del salicilismo.', src: 'USPI DailyMed 88b54062: «no exceder 12 comprimidos de 325 mg en 24 horas»' },
  // v61. Techos añadidos en la revisión del vademécum. Criterio: solo donde la ficha fija un máximo diario
  // explícito y el fármaco NO se titula contra efecto ni se guía por concentración.
  glibenclamida: { d: 20, nota: 'La mayoría se controla con 2,5–10 mg/día. Con ClCr < 60, en el mayor de 65 años o con alimentación irregular el riesgo de hipoglucemia grave justifica no pasar de dosis bajas o cambiar de fármaco.', src: 'ficha de producto (el techo varía según el país: 15–20 mg/día; revisar la local)' },
  glimepirida: { d: 6, nota: 'Mantención habitual 1–4 mg una vez al día; los 6 mg son el techo de la ficha europea (la estadounidense llega a 8 mg).', src: 'ficha de producto (EMA/FDA)' },
  pioglitazona: { d: 45, nota: 'Contraindicada en insuficiencia cardíaca; con insulina se empieza con 15 mg por el riesgo de edema.', src: 'ficha de producto (EMA/FDA)' },
  amilorida: { d: 20, nota: 'En hipertensión y en la corrección de hipopotasemia se usan 5–10 mg/día; solo con control de K⁺ se llega al techo.', src: 'ficha de producto (revisar la local)' },
  amoxicilina: { d: 6000, nota: 'La pauta habitual es 500 mg a 1 g cada 8 h; los 6 g/día son la terapia de dosis alta en infección grave o recurrente de la vía respiratoria. Por vía parenteral las fichas llegan a 12 g/día.', src: 'SmPC amoxicilina (MHRA 405d5119, eMC): «dosis oral máxima recomendada 6 g diarios en dosis divididas»' },
  amoxiclav: { d: 2625, nota: 'El techo lo pone el clavulanato, no la amoxicilina: si se necesita más amoxicilina, la ficha indica cambiar a otra presentación con distinta proporción en vez de subir la dosis. 2625 mg son 875 mg cada 8 h.', src: 'SmPC co-amoxiclav 875/125 (eMC 10877): si se requiere una dosis diaria mayor de amoxicilina se recomienda otra preparación, para no dar clavulánico innecesariamente alto' },
  haloperidol: { d: 20, nota: 'En la mayoría de los pacientes bastan 15 mg/día; en delirium varias fichas fijan 10 mg/día. En el adulto mayor se parte con la mitad de la dosis mínima del adulto. El riesgo de arritmia crece con la dosis, la concentración y la vía parenteral.', src: 'SmPC haloperidol solución inyectable (eMC 101458): «en la mayoría de los pacientes las dosis de hasta 15 mg/día son suficientes. La dosis máxima es 20 mg/día»' },
  budesonida: { d: 1600, segun: c => c.pt.yrs < 12 ? { d: 800, porque: 'en un niño' } : { d: 1600, porque: '' },
    nota: 'Mantención habitual 200–800 μg/día; los 1600 μg/día son el techo de la crisis o del asma grave, en dosis divididas, y se baja al estabilizar. Por encima aparece el riesgo de supresión suprarrenal.', src: 'SmPC budesonida inhalada (eMC 243, 1386): hasta 1600 μg/día en el adulto y 800 μg/día en el niño, en dosis divididas' },
  // El techo de la lamotrigina depende de la comedicación, porque la glucuronidación la inducen la
  // fenitoína y la rifampicina (y la inhibe el valproato, que el vademécum no tiene): se lee del
  // régimen. Es un caso docente en sí mismo: la misma dosis es tope en un paciente y no en otro.
  lamotrigina: { d: 500, segun: c => {
      const ind = c.reg.filter(x => x.id === 'fenitoina' || x.id === 'rifampicina').map(x => DB[x.id].n.toLowerCase());
      const nino = c.pt.yrs < 13, conInd = ind.length > 0;
      const quien = uniq(ind).join(' y '), verbo = uniq(ind).length > 1 ? 'inducen' : 'induce';
      if (nino) return conInd ? { d: 400, porque: `en un niño, con ${quien}` } : { d: 200, porque: 'en un niño' };
      return conInd ? { d: 700, porque: `con ${quien}, que ${verbo} su glucuronidación` } : { d: 500, porque: '' };
    },
    nota: 'Mantención habitual 100–200 mg/día; algunos pacientes requieren 500 mg/día en monoterapia y 700 mg/día con inductores (fenitoína, carbamazepina, fenobarbital, rifampicina). Con valproato, que inhibe su glucuronidación, el máximo es 200 mg/día. La escalada lenta importa tanto como el techo: subirla rápido es lo que provoca el exantema grave.',
    src: 'SmPC Lamictal, eMC 8052, tabla 1: 500 mg/día en monoterapia, 700 mg/día con inductores, 100–200 mg/día con valproato' },
};

// Dos comprobaciones de estructura del régimen, de las que un estudiante hace sin querer.
// Se declaran aquí, con las reglas fármaco–enfermedad, pero llevan su propio tipo.
DIS.push(c => {
  const out = [];
  // (1) líneas literalmente idénticas del mismo fármaco: misma dosis, modo e intervalo, y se solapan.
  // La carga + mantención (dosis o modo distintos) es prescripción correcta y no se marca.
  const vistos = {};
  c.reg.forEach((it, i) => {
    if (!(it.dose > 0) || nulo(it)) return;
    const k = `${it.id}|${it.mode}|${it.dose}|${it.tau}|${it.rt || ''}`;
    if (vistos[k] == null) { vistos[k] = i; return; }
    const j = vistos[k], a0 = c.reg[j];
    // ¿se solapan en el tiempo?
    const fa = a0.end != null ? a0.end : 1e9, fb = it.end != null ? it.end : 1e9;
    if (Math.min(fa, fb) <= Math.max(a0.start, it.start)) return;
    const D = DB[it.id];
    out.push({ id: `dupli-${it.id}`, sev: 'moderada', type: 'Estructura del régimen',
      title: `Duplicidad terapéutica: ${D.n} repetido en dos líneas iguales`,
      drugs: [j, i],
      body: `Las dos líneas prescriben ${fmtN(it.dose)} ${D.u}${it.mode === 'continua' ? '/h' : it.mode === 'unica' ? ' en dosis única' : ` cada ${fmtN(it.tau)} h`} y se solapan en el tiempo, así que el paciente recibe el doble de lo previsto. Carga + mantención (dosis o modos distintos) es otra cosa y no aparece aquí.` });
  });
  // (2) dosis diaria por encima del máximo de la ficha, sumando todas las líneas del fármaco
  const hechos = {};
  c.reg.forEach(it => {
    const L = DMAX[it.id]; if (!L || hechos[it.id]) return; hechos[it.id] = 1;
    const dd = c.dosisDia(it.id); if (!(dd > 0)) return;
    const D = DB[it.id], u = D.u, lineas = c.ids(it.id);
    // el techo aplicable: el de la ficha, acotado por el techo por kilo y por el renal
    let tope = L.d, porque = '';
    if (L.segun) { const sg = L.segun(c); tope = sg.d; porque = sg.porque; }   // techo que depende del contexto
    if (L.mgkg && L.mgkg * c.pt.w < tope) { tope = L.mgkg * c.pt.w; porque = `por ${fmtN(L.mgkg)} ${u}/kg/día con ${fmtN(c.pt.w)} kg`; }
    if (L.ren != null && c.M.clcr < L.renClcr && L.ren < tope) { tope = L.ren; porque = `con ClCr efectivo ${Math.round(c.M.clcr)} mL/min`; }
    if (dd > tope * 1.001) out.push({ id: `dmax-${it.id}`, sev: dd > 2 * tope ? 'grave' : 'moderada', type: 'Dosis máxima',
      title: `${D.n} ${fmtN(dd)} ${u}/día sobre el máximo (${fmtN(tope)} ${u}/día${porque ? ' ' + porque : ''})`,
      drugs: lineas,
      body: `${lineas.length > 1 ? `La dosis diaria se suma entre las ${lineas.length} líneas del régimen. ` : ''}${L.nota} Fuente del máximo: ${L.src}.` });
    // tope por dosis aislada, cuando la ficha lo fija aparte del diario (ondansetrón y el QT)
    if (L.dosis != null) {
      const alta = lineas.filter(di => c.reg[di].mode !== 'continua' && c.reg[di].dose > L.dosis * 1.001);
      if (alta.length) out.push({ id: `dmaxu-${it.id}`, sev: 'grave', type: 'Dosis máxima',
        title: `${D.n}: dosis aislada de ${fmtN(c.reg[alta[0]].dose)} ${u} sobre el máximo por dosis (${fmtN(L.dosis)} ${u})`,
        drugs: alta, body: `${L.nota} Fuente: ${L.src}.` });
    }
  });
  return out.length ? out : null;
});

const POST = [
  // Fenómenos de emergencia de la ketamina. La cifra es el porcentaje esperado de pacientes con agitación al
  // despertar, calibrado contra Sener 2011 (doi 10.1016/j.annemergmed.2010.09.010, según PubMed): 25 % sin
  // benzodiazepina y 8 % con midazolam 0,03 mg/kg EV, con NNT 6.
  (c, v) => {
    if (!(v.emerg > 8)) return null;
    const k = c.ids('ketamina'); if (!k.length) return null;
    const bzd = c.ids('midazolam', 'diazepam');
    return { id: 'ket-emerg', sev: v.emerg > 20 ? 'moderada' : 'leve', type: 'PK/PD',
      title: `Fenómenos de emergencia por ketamina: ${Math.round(v.emerg)} % esperado de agitación al despertar`,
      drugs: uniq([...k, ...bzd]),
      body: (bzd.length
        ? 'Ya hay una benzodiazepina en el régimen, que es lo que los atenúa; la cifra mostrada ya la descuenta. '
        : 'Una benzodiazepina los atenúa: midazolam 0,03 mg/kg EV baja la agitación al despertar del 25 % al 8 % en adultos (NNT 6, Sener 2011). ') +
        'Son fenómenos de la bajada, no de la anestesia: aparecen cuando la concentración cae, con sueños vívidos, alucinaciones o agitación. ' +
        'Ayudan además un despertar tranquilo, sin estímulos, y evitar el bolo rápido.' };
  },
  // Valor crítico de cualquier parámetro que el modelo sigue y que no tenga regla propia ni exención razonada
  // (SIN_ALERTA). Existe porque el patrón que más se repitió en la auditoría fue el de un parámetro calculado
  // correctamente del que nadie avisaba: la temperatura, el sodio, el calcio, el calibre bronquial y la carga
  // arrítmica quedaban mudos aunque cruzaran su propio umbral crítico.
  (c, v) => {
    const out = [];
    P.forEach(p => {
      if (SIN_ALERTA[p.id]) return;
      if (CRIT_OMITE[p.id] && CRIT_OMITE[p.id](c)) return;
      const x = v[p.id]; if (x == null || !isFinite(x)) return;
      const bajo = p.clo != null && p.clo > -1 && x < p.clo, alto = p.chi != null && p.chi < 9999 && x > p.chi;
      if (!bajo && !alto) return;
      const lim = bajo ? p.clo : p.chi;
      // atribuye a los fármacos que empujan el parámetro en la dirección en que se desvió
      const quiere = bajo ? -1 : 1, dr = [];
      (PARAM_TG[p.id] || []).forEach(([t, dir, peso]) => {
        if (Math.sign(peso) * dir !== quiere) return;
        c.on(t, dir, 0.08).forEach(i => { if (i >= 0) dr.push(i); });
      });
      const u = p.u ? ' ' + p.u : '';
      out.push({ id: 'crit-' + p.id, sev: 'grave', type: 'Hallazgo',
        title: `${p.n} ${fmtN(x)}${u}: ${bajo ? 'bajo' : 'sobre'} el umbral crítico (${bajo ? '<' : '>'} ${fmtN(lim)}${u})`,
        drugs: uniq(dr),
        body: `El modelo sigue este parámetro y aquí cruzó el valor que su propia ficha define como crítico. ` +
          (dr.length ? 'Los fármacos señalados lo empujan en esa dirección: revisar si la dosis, la velocidad o la combinación lo explican. '
            : 'Ningún fármaco del régimen lo empuja en esa dirección: buscar la causa en la enfermedad de base, el contexto o un efecto indirecto. ') +
          'Antes de corregir el número, decidir si corresponde tratarlo o tratar la causa.' });
    });
    return out.length ? out : null;
  },
  (c, v) => {   // rabdomiólisis: elevación marcada de CK con riesgo renal (v25)
    if (!v.ck || v.ck < 1000) return null;
    const ds = uniq([...c.on('MYOTOX', 1, 0.05).filter(i => i >= 0)]);
    const cr0 = c.sim.og ? 1 : 1, rel = v.creat / Math.max(0.2, (c.M.cr0 || 0.9) * 100 / Math.max(3, c.M.clcr));
    const sev = v.ck > 15000 || rel >= 2 ? 'grave' : v.ck > 5000 ? 'moderada' : 'leve';
    return { id: 'rabdo', sev, type: 'PD', drugs: ds,
      title: `Rabdomiólisis (CK ${Math.round(v.ck)} U/L${rel >= 1.5 ? `, creatinina ${nf2(v.creat)} = ${nf2(rel)}× la basal` : ''})`,
      body: `CK sobre ${v.ck > 15000 ? '15.000' : '1.000'} U/L${ds.length ? ` con ${ds.map(c.nm).join(', ')} en el régimen` : ''}. La mioglobina filtrada obstruye y daña el túbulo: hidratación abundante precoz, vigilar diuresis, potasio, calcio, fósforo y función renal. La CK tiene eliminación propia (t½ ≈ 36 h), de modo que sigue subiendo cuando el agente ya se retiró y la creatinina va todavía más por detrás: una creatinina normal en las primeras horas no descarta el daño. Retirar el agente miotóxico y revisar interacciones que elevan su exposición.` };
  },
  (c, v) => {   // acumulación de un fármaco de vida media larga durante la titulación (metadona) (v24)
    const out = [];
    c.reg.forEach((x, di) => {
      if (x.mode === 'unica' || x.mode === 'continua') return;
      const D = DB[x.id]; if (!D.th || D.th < 12) return;
      const cc = c.sim.comps.find(o => o.di === di && o.kind === 'p'); if (!cc) return;
      const back = Math.round((x.tau || 24) / DT), i0 = c.idx - back;
      if (i0 < 0) return;
      const now = cc.C[c.idx], prev = cc.C[i0];
      if (!(prev > 1e-9) || now / prev < 1.12) return;
      const sube = Math.round((now / prev - 1) * 100), tss = Math.round(5 * D.th / 24 * 10) / 10;
      out.push({ id: 'acum-' + x.id, sev: now / prev > 1.3 ? 'moderada' : 'leve', type: 'PK', drugs: [di],
        title: `${D.n}: todavía acumulando (${sube} % más que en el intervalo anterior)`,
        body: `Con una vida media de ${nf2(D.th)} h el estado estacionario tarda del orden de ${nf2(tss)} días. Subir la dosis antes de alcanzarlo acumula: la concentración que mata aparece al tercer o quinto día de la titulación, no el primero, cuando el paciente ya parecía tolerar bien. Esperar al menos cinco días entre ajustes y vigilar la sedación, la frecuencia respiratoria y el QTc en ese plazo.` });
    });
    return out.length ? out : null;
  },
  (c, v) => {   // abstinencia de opioides, espontánea o precipitada (v23)
    if (!v.wd || v.wd < 8) return null;
    const anta = c.on('MOR', -1, 0.05).filter(i => i >= 0);
    const parc = c.reg.map((x, i) => i).filter(i => DB[c.reg[i].id].tg && DB[c.reg[i].id].tg.some(t => t[0] === 'MOR' && t[1] > 0 && t[1] < 0.9) && (c.ct.MOR || []).some(o => o.di === i && o.v > 0.05));
    const prec = uniq([...anta, ...parc]);
    const sev = v.wd > 55 ? 'grave' : v.wd > 25 ? 'moderada' : 'leve';
    return { id: 'wd', sev, type: 'PD', drugs: prec,
      title: prec.length ? `Abstinencia precipitada por ${prec.map(c.nm).join(', ')}` : 'Abstinencia de opioides',
      body: (prec.length ? `${prec.map(c.nm).join(', ')} desplaza al agonista del receptor μ y deja la activación por debajo de aquella a la que el paciente está adaptado: no se vuelve a un estado normal, se va al extremo opuesto. ` : 'La activación del receptor μ cayó por debajo de aquella a la que el paciente está adaptado. ') +
        'Midriasis, taquicardia, sudoración, piloerección, dolor, náuseas, diarrea, bostezos, ansiedad e hiperalgesia. En el adulto rara vez es mortal por sí misma, a diferencia de la de alcohol o benzodiacepinas; el riesgo real es que el paciente abandone el servicio y reanude el consumo con el antagonista todavía activo. ' +
        (anta.length ? 'Con naloxona la meta es que ventile, no que despierte: titular en incrementos pequeños y repetir, en vez de un bolo completo.' : 'Tratar los síntomas y graduar con COWS.') };
  },
  (c, v) => {   // el paciente tolerante en sobredosis: el margen respiratorio se estrechó, no se ensanchó
    const g = c.M.tolGrade; if (!g || g < 2) return null;
    const occ = c.a.MOR || 0; if (occ < 0.85 && !(v.apnea > 0.05)) return null;
    return { id: 'tolmargen', sev: !v.vm && (v.apnea > 0.2 || v.rr < 9) ? 'grave' : 'moderada', type: 'PD', drugs: c.on('MOR', 1, 0.2).filter(i => i >= 0),
      title: `Tolerancia ${nf2(g)}× con ocupación μ de ${Math.round(occ * 100)} %`,
      body: 'La tolerancia desplaza la curva de todos los efectos, pero no por igual: la analgesia y la sedación toleran mucho más que la depresión respiratoria. El margen entre la dosis que produce el efecto buscado y la que detiene la ventilación se estrechó, no se ensanchó. Que el paciente esté despierto y sin dolor no descarta la hipoventilación: medir frecuencia respiratoria, SpO₂ y capnografía, no el nivel de conciencia.' };
  },
  (c, v) => {   // tolerancia perdida tras un periodo de abstinencia
    if (c.cond('opdep') !== 'abst') return null;
    const op = c.on('MOR', 1, 0.25).filter(i => i >= 0); if (!op.length) return null;
    return { id: 'tolperdida', sev: (c.a.MOR || 0) > 0.75 ? 'grave' : 'moderada', type: 'PD', drugs: op,
      title: 'Opioide tras un periodo de abstinencia: tolerancia perdida',
      body: 'La tolerancia se pierde en días, mucho más rápido de lo que se gana, mientras la dosis que la persona recuerda como habitual sigue siendo la de antes. Es el mecanismo de la sobredosis al reanudar el consumo tras una hospitalización, una desintoxicación o una privación de libertad. Si se reinicia un opioide, hacerlo como en un paciente naíf y reevaluar.' };
  },
  (c, v) => {   // pérdida del impulso respiratorio por ocupación alta del receptor mu (v22; ventilación en v57)
    if (!v.apnea || v.apnea < 0.12) return null;
    const op = c.on('MOR', 1, 0.2).filter(i => i >= 0), sed = c.on('GABAA', 1, 0.2).filter(i => i >= 0);
    const tox = c.cond('txopio') ? ['el toxidrome opioide'] : [];
    const quien = uniq([...op.map(c.nm), ...sed.map(c.nm), ...tox]);
    /* Con el respirador conectado el mismo hallazgo cambia de significado por completo: la supresión del impulso
       es el estado buscado, no una emergencia, y lo que el dato dice ya no es "el paciente se está muriendo"
       sino "todavía no puede respirar solo". Emitirlo como alerta grave en pabellón enseñaría lo contrario de
       lo que corresponde. La gravedad pasa entonces a depender de los gases, que con respirador los fija la
       máquina y no el paciente. */
    if (v.vm) {
      const malGas = v.paco2 > 55 || v.paco2 < 28;
      return { id: 'apnea', sev: malGas ? 'moderada' : 'info', type: 'PD', drugs: uniq([...op, ...sed]),
        title: `Impulso respiratorio suprimido con ventilación mecánica (PaCO₂ ${Math.round(v.paco2)})`,
        body: `El impulso espontáneo está suprimido en un ${Math.round(100 * v.apnea)} % por ${quien.join(', ')}, que es el efecto buscado mientras el respirador ventila: aquí el dato no mide riesgo inmediato sino distancia al destete, y la extubación necesita que ese impulso vuelva.${malGas ? ` La PaCO₂ de ${Math.round(v.paco2)} no la determina el paciente sino el volumen minuto programado (${nf2(v.vm.rr)}/min × ${Math.round(v.vm.vt)} mL = ${nf2(v.mv)} L/min): corregir la programación, no la sedación.` : ''} Lo que sí vigilar es la acumulación del fármaco, porque la dosis que mantiene la supresión durante horas es la que después retrasa el despertar.` };
    }
    const grave = v.apnea > 0.5 || v.rr < 8 || v.paco2 > 70 || v.spo2 < 88;
    return { id: 'apnea', sev: grave ? 'grave' : 'moderada', type: 'PD', drugs: uniq([...op, ...sed]),
      title: v.rr < 4 ? `Apnea (frecuencia respiratoria ${nf2(v.rr)}/min)` : `Pérdida del impulso respiratorio (${nf2(v.rr)}/min, PaCO₂ ${Math.round(v.paco2)})`,
      body: `Cerca de la ocupación completa del receptor μ el impulso respiratorio se pierde de golpe, no de forma proporcional a la dosis${sed.length ? '; los sedantes se suman a ese efecto y son la combinación que más muertes produce' : ''}. Origen: ${quien.join(', ')}. Asegurar la vía aérea y ventilar; naloxona titulada (0,04–0,4 mg, repetir), recordando que su duración es menor que la del opioide y que puede haber recurrencia.` };
  },
  (c, v) => {   /* HIPOVENTILACIÓN ENMASCARADA POR EL OXÍGENO (v57). Es de los puntos que más conviene que un
       alumno vea y solo se puede mostrar desde que existe la fracción inspirada: con oxígeno suplementario la
       saturación se mantiene normal mientras la PaCO₂ sube, porque el oxígeno corrige la oxigenación y no la
       ventilación. El oxímetro de pulso, que es el monitor que casi siempre está puesto, no detecta
       hipoventilación en un paciente oxigenado: cuando por fin dessatura, la depresión respiratoria lleva
       tiempo instalada. Por eso la regla exige saturación tranquilizadora, CO₂ alto y oxígeno puesto. */
    if (v.vm || !(v.fio2 > 0.24) || !(v.paco2 > 55) || !(v.spo2 >= 92)) return null;
    const op = c.on('MOR', 1, 0.2).filter(i => i >= 0), sed = c.on('GABAA', 1, 0.2).filter(i => i >= 0);
    return { id: 'hipovent_o2', sev: v.paco2 > 70 ? 'grave' : 'moderada', type: 'PD', drugs: uniq([...op, ...sed]),
      title: `Hipoventilación con saturación normal (PaCO₂ ${Math.round(v.paco2)}, SpO₂ ${Math.round(v.spo2)} % con FiO₂ ${Math.round(100 * v.fio2)} %)`,
      body: `La saturación es normal y la ventilación no lo es. El oxígeno suplementario corrige la oxigenación pero no la ventilación, de modo que la PaCO₂ puede subir sin que el oxímetro cambie; respirando aire ambiental esta misma PaCO₂ daría una saturación mucho menor y la depresión se habría visto antes. Vigilar con capnografía o gases, no con el oxímetro, y no interpretar una saturación tranquilizadora como ventilación conservada.` };
  },
  (c, v) => {   // neurotoxicidad por betalactámicos (cefepime) en insuficiencia renal (v19; valle en v27)
    // La neurotoxicidad del β-lactámico depende de la exposición sostenida, no del pico: el pico de un bolo con función
    // renal normal es alto y perfectamente tolerado. Por eso la regla mira el valle del intervalo y no el instante.
    // Umbrales de valle: cefepime 35 mg/L (Huwyler 2017), meropenem ~64 mg/L.
    const UMB = { cefepime: [35, 60], meropenem: [25, 45], piptazo: [160, 260], amoxicilina: [110, 160], amoxiclav: [110, 160], ceftriaxona: [250, 400] };
    const out = [];
    (c.sim.comps || []).forEach(k => {
      if (k.kind !== 'p' || !k.D || k.di == null || k.di < 0 || k.lead === false) return;
      const u = UMB[k.D.id]; if (!u) return;
      if (!(k.D.tg || []).some(t => t[0] === 'GABAI')) return;
      const it = c.reg[k.di], tau = it && it.mode !== 'continua' ? (it.tau || 8) : 8;
      const w = Math.max(1, Math.round(Math.min(tau, 12) / DT));
      let mn = Infinity; for (let i = Math.max(0, c.idx - w); i <= c.idx; i++) mn = Math.min(mn, (k.Ct || k.C)[i] * (k.D.cf != null ? k.D.cf : 1));
      if (!(mn > u[0])) return;
      out.push({ id: 'blneuro-' + k.D.id, sev: mn > u[1] ? 'grave' : 'moderada', type: 'PK/PD',
        title: `Neurotoxicidad por ${k.D.n} (valle ${fmtN(mn)} ${k.D.cu})`, drugs: [k.di],
        body: `El valle se mantiene sobre ${fmtN(u[0])} ${k.D.cu} (ClCr ${Math.round(c.M.clcr)} mL/min). El β-lactámico atraviesa la barrera hematoencefálica y antagoniza GABA-A: encefalopatía, mioclonías y estado epiléptico no convulsivo, que se confunde con la encefalopatía séptica o urémica del propio paciente. Pedir EEG ante deterioro de conciencia inexplicado. ` +
          'Lo que importa es la exposición sostenida, no el pico: un bolo con función renal normal da un pico alto y bien tolerado, mientras que el valle alto por acumulación renal es el que intoxica. Ajustar el intervalo a la función renal del momento; el cuadro revierte en 2–3 días al corregir la dosis, y antes con diálisis.' });
    });
    return out.length ? out : null;
  },

  (c, v) => {   // digoxina: toxicidad y su potenciación por hipokalemia / ERC (v18)
    const ds = c.ids('digoxina'); if (!ds.length) return null;
    const comp = c.sim.comps.find(x => x.di === ds[0] && x.kind === 'p'); const lv = comp ? (comp.Ct || comp.C)[c.idx] * comp.D.cf : 0;   // todas las líneas de digoxina
    const tox = c.on('DIGTOX', 1, 0.12);
    if (lv < 1.2 && !tox.length && !(v.k < 3.5 && lv > 0.6)) return null;
    const hk = v.k < 3.5, sev = lv > 2 || tox.length || (hk && lv > 1) ? 'grave' : 'moderada';
    return { id: 'dig', sev, type: 'PK/PD', title: `Digoxina ${nf2(lv)} ng/mL${hk ? ' con hipokalemia' : ''}${tox.length ? ': toxicidad digitálica' : ''}`, drugs: ds,
      body: (lv > 0.9 ? 'Nivel sobre el rango de la insuficiencia cardíaca (0,5–0,9 ng/mL). ' : '') + (hk ? `K⁺ ${nf2(v.k)} mEq/L: la hipokalemia aumenta la unión de la digoxina a la Na⁺/K⁺-ATPasa y precipita arritmias con niveles « terapéuticos ». ` : '') +
        'Buscar náuseas, alteración visual, bradicardia, bloqueo AV y extrasístoles. Revisar función renal (eliminación 70 % renal) e interacciones que la elevan (amiodarona, verapamilo, claritromicina). Medir el nivel ≥ 6–8 h tras la dosis. Toxicidad grave: anticuerpos antidigoxina.' };
  },
  (c, v) => {
    const by = (c.d.qtBy || []).filter(x => x.v >= 1).sort((a, b) => b.v - a.v);
    const ds = uniq([...c.on('HERG', -1, 0.06), ...by.map(x => x.di)]);
    const dq = by.reduce((a, x) => a + x.v, 0);
    if (!ds.length || (ds.length < 2 && v.qtc < 470 && dq < 15)) return null;
    const lyte = (v.k < 3.5 ? ' Hipokalemia presente.' : '') + (v.mg < 1.7 ? ' Hipomagnesemia presente.' : '') + (v.hr < 55 ? ' Bradicardia presente.' : '');
    const cont = by.length ? ` Aporte estimado por fármaco: ${by.map(x => `${DB[x.id].n} +${Math.round(x.v)} ms`).join(', ')}.` : '';
    return { id: 'qt', sev: v.qtc > 500 || (ds.length >= 2 && lyte) ? 'grave' : 'moderada', type: 'PD', title: `Prolongación aditiva del QTc (${Math.round(v.qtc)} ms)`, drugs: uniq([...ds, ...c.on('NKCC2', -1)]),
      body: 'El bloqueo de IKr (hERG) por varios fármacos se suma; la hipokalemia, hipomagnesemia y bradicardia aumentan el riesgo de torsades de pointes.' + lyte + cont + ' Obtener ECG, corregir K⁺ > 4 y Mg²⁺ > 2; considerar alternativas sin efecto sobre QT.' };
  },
  (c, v) => {
    const ac = uniq([...c.on('FXA', -1), ...c.on('XAAT', 1), ...c.on('IIAAT', 1), ...c.on('VKOR', -1)]);
    if (ac.length >= 2) return { id: 'ac2', sev: 'grave', type: 'PD', title: 'Doble anticoagulación', drugs: ac,
      body: 'Dos anticoagulantes activos simultáneamente (salvo transiciones planificadas) multiplican el riesgo hemorrágico. Revisar la indicación y el esquema de transición.' };
    return null;
  },
  (c, v) => {
    const ac = uniq([...c.on('FXA', -1), ...c.on('XAAT', 1), ...c.on('IIAAT', 1), ...c.on('VKOR', -1)]);
    const ap = uniq([...c.on('COX1', -1, 0.2), ...c.on('SERT', -1, 0.3)]);
    if (!ac.length || !ap.length) return null;
    return { id: 'bleed', sev: v.bleed > 45 ? 'grave' : 'moderada', type: 'PD', title: 'Riesgo hemorrágico aumentado', drugs: uniq([...ac, ...ap]),
      body: 'Anticoagulante + antiagregación (AAS/AINE por COX-1, o ISRS por depleción de serotonina plaquetaria). Los AINE además dañan la mucosa gástrica. Evaluar necesidad, gastroprotección con IBP y signos de sangrado.' };
  },
  (c, v) => {
    if (v.k <= 5.0) return null;
    const ds = uniq([...c.on('ACE', -1), ...c.on('AT1', -1), ...c.on('ENAC', -1, 0.05), ...c.on('IIAAT', 1), ...c.on('XAAT', 1), ...c.on('COX2', -1, 0.2), ...['kcl'].filter(c.has).map(c.idxOf)]);
    return { id: 'hk', sev: v.k > 5.5 ? 'grave' : 'moderada', type: 'PD', title: `Hiperkalemia (K⁺ ${v.k.toFixed(1).replace('.', ',')} mEq/L)`, drugs: ds,
      body: 'Suma de mecanismos que retienen K⁺ (↓ aldosterona por IECA/ARA-II o heparina, ↓ prostaglandinas renales por AINE, bloqueo del canal ENaC por amilorida o trimetoprim, aporte exógeno, ↓ TFG). Con cambios ECG: gluconato de calcio (estabiliza membrana), insulina + glucosa y β2 (desplazan K⁺ al intracelular).' };
  },
  (c, v) => {
    if (v.k >= 3.5) return null;
    const ds = uniq([...c.on('NKCC2', -1), ...c.on('B2', 1, 0.2), ...c.on('INSR', 1), ...c.on('MR', 1, 0.2)]);
    return { id: 'hypok', sev: v.k < 3.0 ? 'grave' : 'moderada', type: 'PD', title: `Hipokalemia (K⁺ ${v.k.toFixed(1).replace('.', ',')} mEq/L)`, drugs: ds,
      body: 'Pérdida renal (diurético de asa, mineralocorticoides) o desplazamiento intracelular (β2, insulina). Prolonga el QT y potencia la toxicidad de fármacos que bloquean hERG.' };
  },
  (c, v) => {
    // en pediatría la presión normal es menor: el umbral sigue a la PAM esperada para la edad
    const thrMAP = c.pt.age === 'ped' ? Math.max(38, c.M.MAP0 - 12) : 65;
    if (v.map >= thrMAP) return null;
    const ds = uniq([...c.on('CAL', -1), ...c.on('VASOD', 1), ...c.on('A1', -1, 0.15), ...c.on('ACE', -1), ...c.on('AT1', -1), ...c.on('B1', -1), ...c.on('A2', 1), ...c.on('GABAA', 1, 0.2), ...c.on('MOR', 1, 0.3), ...c.on('NKCC2', -1)]);
    return { id: 'hypo', sev: 'grave', type: 'PD', title: `Hipotensión (PAM ${Math.round(v.map)} mmHg)`, drugs: ds,
      body: 'Efecto aditivo sobre la RVS, la precarga o la contractilidad, con barorreflejo atenuado (β-bloqueo, α2, propofol, opioides). PAM < 65 mmHg compromete la perfusión renal y cerebral.' };
  },
  (c, v) => {
    if (v.hr >= 50) return null;
    const ds = uniq([...c.on('B1', -1), ...c.on('A2', 1), ...c.on('MOR', 1, 0.3)]);
    if (ds.length < 1) return null;
    return { id: 'brady', sev: v.hr < 40 ? 'grave' : 'moderada', type: 'PD', title: `Bradicardia (${Math.round(v.hr)} lpm)`, drugs: ds,
      body: 'β-bloqueo, agonismo α2 central y tono vagal opioide se suman. Atropina si hay compromiso hemodinámico.' };
  },
  (c, v) => {
    const hipo = ['insulina', 'glibenclamida', 'glimepirida'].filter(c.has);
    if (!hipo.length || neg(c.a.B1 || 0) < 0.3) return null;
    return { id: 'hypo-mask', sev: 'moderada', type: 'PD', title: 'β-bloqueo enmascara la hipoglucemia', drugs: [...hipo.map(c.idxOf), ...c.on('B1', -1)],
      body: 'El bloqueo β1 atenúa taquicardia y temblor (síntomas adrenérgicos de alarma); la sudoración, mediada por vía colinérgica simpática, persiste. Educar al paciente y aumentar el autocontrol glicémico.' };
  },
  (c, v) => v.glu < 70 ? { id: 'hypog', sev: v.glu < 54 ? 'grave' : 'moderada', type: 'Hallazgo', title: `Hipoglucemia (${Math.round(v.glu)} mg/dL)`, drugs: uniq([...c.on('INSR', 1), ...c.on('KATP', -1, 0.1), ...c.on('AMPK', 1, 0.3), ...c.on('NAPQI', 1, 0.1)]),
    body: 'Glucemia < 70 mg/dL (nivel 2 si < 54). Tratar con 15–20 g de glucosa oral o glucosa EV si hay compromiso de conciencia.' + (c.on('KATP', -1, 0.1).length ? ' Con sulfonilurea la hipoglucemia recae mientras el fármaco y su metabolito siguen ocupando KATP y la propia glucosa estimula más insulina: vigilar al menos 24 h, y si recae, octreotida 50–100 μg SC cada 6–12 h.' : '') } : null,
  (c, v) => {
    if (!c.has('metformina') || c.M.clcr >= 45) return null;
    return { id: 'met-renal', sev: c.M.clcr < 30 ? 'grave' : 'moderada', type: 'PK', title: `Metformina con ClCr ${Math.round(c.M.clcr)} mL/min`, drugs: [c.idxOf('metformina')],
      body: 'Contraindicada con TFG < 30; con 30–45 no iniciar y reducir la dosis (máx. 1 g/día). La acumulación aumenta el riesgo de acidosis láctica.' };
  },
  (c, v) => {
    if (!c.has('enoxaparina') || c.M.clcr >= 30) return null;
    return { id: 'enox-renal', sev: 'moderada', type: 'PK', title: 'Enoxaparina con ClCr < 30 mL/min', drugs: [c.idxOf('enoxaparina')],
      body: 'La HBPM se acumula: ajustar a 1 mg/kg cada 24 h (tratamiento) o 20–30 mg/día (profilaxis), monitorizar anti-Xa o preferir HNF.' };
  },
  (c, v) => (c.has('ceftriaxona') && c.has('cagluc')) ? { id: 'cef-ca', sev: 'grave', type: 'Compatibilidad', title: 'Ceftriaxona + calcio EV: precipitación', drugs: [c.idxOf('ceftriaxona'), c.idxOf('cagluc')],
    body: 'Forma precipitados de ceftriaxona-calcio. No mezclar ni administrar por la misma vía en Y; contraindicado en neonatos aunque se usen vías distintas. En adultos, lavar la vía entre administraciones.' } : null,
  (c, v) => (c.has('salbutamol') && neg(c.a.B1 || 0) > 0.2) ? { id: 'sal-bb', sev: neg(c.a.B2 || 0) > 0.1 ? 'moderada' : 'leve', type: 'PD', title: 'Agonista β2 + β-bloqueador', drugs: [c.idxOf('salbutamol'), ...c.on('B1', -1)],
    body: 'El bisoprolol es cardioselectivo y a dosis usuales casi no antagoniza β2, pero la selectividad se pierde a dosis altas: el bloqueo β2 puede precipitar broncoespasmo y reducir la respuesta al salbutamol.' } : null,
  (c, v) => (c.has('oxitocina') && c.has('mgso4')) ? { id: 'oxi-mg', sev: 'leve', type: 'PD', title: 'Oxitocina + sulfato de magnesio: antagonismo funcional uterino', drugs: [c.idxOf('oxitocina'), c.idxOf('mgso4')],
    body: 'El Mg²⁺ reduce la entrada de Ca²⁺ al miometrio y atenúa la contractilidad inducida por oxitocina; vigilar el tono uterino y el riesgo de hemorragia posparto.' } : null,
  (c, v) => (c.has('cagluc') && c.has('mgso4')) ? { id: 'ca-mg', sev: 'info', type: 'PD', title: 'Calcio como antídoto del magnesio', drugs: [c.idxOf('cagluc'), c.idxOf('mgso4')],
    body: 'El gluconato de calcio antagoniza los efectos neuromusculares y cardiovasculares de la hipermagnesemia (1 g EV en 10 min).' } : null,
  (c, v) => (c.has('cagluc') && v.k > 5.5) ? { id: 'ca-k', sev: 'info', type: 'PD', title: 'Calcio estabiliza la membrana en hiperkalemia', drugs: [c.idxOf('cagluc')],
    body: 'Eleva el umbral de excitabilidad miocárdica sin modificar el K⁺ sérico; el efecto dura 30–60 min y debe acompañarse de medidas que bajen el K⁺.' } : null,
  (c, v) => {
    const gr = c.on('GR', 1, 0.2), ns = uniq([...c.on('COX1', -1, 0.2), ...c.on('COX2', -1, 0.3)]);
    if (!gr.length || !ns.length) return null;
    return { id: 'gc-aine', sev: v.mucosa < 50 ? 'grave' : 'moderada', type: 'PD', title: 'Corticoide + AINE/AAS: riesgo de úlcera y sangrado digestivo', drugs: uniq([...gr, ...ns]),
      body: 'El corticoide reduce la síntesis de moco y la reparación epitelial; el AINE suprime las prostaglandinas protectoras. Indicar IBP.' };
  },
  (c, v) => {
    if (!c.on('GR', 1, 0.2).length || !(c.has('insulina') || c.has('metformina'))) return null;
    return { id: 'gc-dm', sev: 'leve', type: 'PD', title: 'Corticoide antagoniza el efecto hipoglucemiante', drugs: uniq([...c.on('GR', 1, 0.2), ...['insulina', 'metformina'].filter(c.has).map(c.idxOf)]),
      body: 'Los glucocorticoides aumentan la gluconeogénesis y la resistencia a la insulina, con hiperglucemia vespertina característica. Ajustar el esquema hipoglucemiante.' };
  },
  (c, v) => {
    const cat = ['noradrenalina', 'adrenalina'].filter(c.has); const net = c.on('NET', -1, 0.15).filter(di => !['noradrenalina', 'adrenalina'].includes(c.reg[di].id));
    if (!cat.length || !net.length) return null;
    return { id: 'cat-net', sev: 'moderada', type: 'PK/PD', title: 'Catecolamina + inhibidor de NET: respuesta presora exagerada', drugs: uniq([...cat.map(c.idxOf), ...net]),
      body: 'La recaptación neuronal (NET) es la principal vía de remoción de noradrenalina/adrenalina exógenas. Su inhibición por tricíclicos (o tramadol) aumenta la concentración y la respuesta α1. Titular desde dosis bajas.' };
  },
  (c, v) => (c.has('levotiroxina') && c.has('omeprazol')) ? { id: 'levo-ibp', sev: 'leve', type: 'PK', title: 'IBP reduce la absorción de levotiroxina', drugs: [c.idxOf('levotiroxina'), c.idxOf('omeprazol')],
    body: 'La disolución de levotiroxina requiere pH ácido; el uso crónico de IBP puede elevar la TSH. El modelo reduce F en 20 %. Controlar TSH a las 6–8 semanas.' } : null,
  (c, v) => {
    if (!c.has('tramadol')) return null; const ia = c.sim.inhArr.CYP2D6; const inh = ia ? ia[c.idx] : 0;
    const pm = c.pt.CYP2D6 === 'PM' || c.pt.CYP2D6 === 'IM';
    if (inh < 0.3 && !pm && c.pt.CYP2D6 !== 'UM') return null;
    if (c.pt.CYP2D6 === 'UM' && inh < 0.3) return { id: 'tra-um', sev: 'moderada', type: 'PK', title: 'Tramadol en metabolizador ultrarrápido de CYP2D6', drugs: [c.idxOf('tramadol')],
      body: 'Mayor formación de M1: más analgesia, pero también más riesgo de depresión respiratoria (CPIC recomienda evitar tramadol en UM).' };
    const inhs = Object.keys(c.sim.inhBy.CYP2D6 || {}).map(Number).filter(di => c.reg[di].id !== 'tramadol');
    return { id: 'tra-2d6', sev: 'moderada', type: 'PK/PD', title: pm && inh < 0.3 ? `Tramadol en metabolizador ${c.pt.CYP2D6 === 'PM' ? 'lento' : 'intermedio'} de CYP2D6` : 'Tramadol + inhibidor de CYP2D6',
      drugs: uniq([c.idxOf('tramadol'), ...inhs]),
      body: 'Menor conversión a O-desmetiltramadol (M1): menos analgesia μ y más tramadol original, que aporta inhibición de SERT/NET (más riesgo serotoninérgico y convulsivo). Considerar un opioide que no dependa de CYP2D6 (CPIC).' };
  },
  (c, v) => v.rr < 10 ? { id: 'rr', sev: 'grave', type: 'Hallazgo', title: `Depresión respiratoria (FR ${Math.round(v.rr)} rpm, PaCO₂ ${Math.round(v.paco2)} mmHg)`, drugs: uniq([...c.on('MOR', 1), ...c.on('GABAA', 1), ...c.on('NMJ', -1)]),
    body: 'Hipoventilación con hipercapnia y riesgo de hipoxemia. Estimular, oxigenar y apoyar la ventilación; naloxona 0,04–0,4 mg EV titulada si hay opioide implicado.' } : null,
  // Trastorno ácido-base: el modelo calcula pH, PaCO₂, HCO₃⁻ y anión gap, pero hasta aquí solo se alertaba por la
  // frecuencia respiratoria. Una acidemia con FR de 10 exactos (o una acidosis metabólica sin hipoventilación) pasaba inadvertida.
  (c, v) => {
    const dep = uniq([...c.on('MOR', 1), ...c.on('GABAA', 1), ...c.on('NMJ', -1)]);
    // hipercapnia que el riñón ya compensó: pH casi normal y PaCO₂ alta. Es el hallazgo del paciente que hipoventila
    // desde hace días (metadona que se acumula, opioide crónico) y el que más se pasa por alto, porque no hay acidemia.
    if (v.ph >= 7.30 && v.ph <= 7.52 && v.paco2 > 48 && v.paco2 <= 60 && dep.length)
      return { id: 'hipovent', sev: 'moderada', type: 'Hallazgo',
        title: `Hipoventilación compensada (PaCO₂ ${Math.round(v.paco2)} mmHg con pH ${v.ph.toFixed(2).replace('.', ',')})`, drugs: dep,
        body: `HCO₃⁻ ${Math.round(v.hco3)} mEq/L: el riñón retuvo bicarbonato, lo que lleva días. El pH normal no dice que la ventilación sea normal, sino que la retención de CO₂ es antigua. Con la frecuencia respiratoria todavía presentable (${v.rr.toFixed(0)}/min), el margen frente a una dosis más, una benzodiacepina o el sueño ya está consumido. Revisar la dosis acumulada antes de que el margen se agote.` };
    if (v.ph >= 7.30 && v.ph <= 7.52 && v.paco2 <= 60) return null;
    if (v.ph > 7.52) return { id: 'alk', sev: v.ph > 7.58 ? 'grave' : 'moderada', type: 'Hallazgo',
      title: `Alcalemia (pH ${v.ph.toFixed(2).replace('.', ',')}${v.paco2 < 32 ? ', PaCO₂ ' + Math.round(v.paco2) + ' mmHg' : ''})`, drugs: [],
      body: v.paco2 < 32 ? 'Alcalosis respiratoria por hiperventilación (estimulación central o compensación de una acidosis metabólica). Buscar la causa antes de corregir el pH.'
        : 'Alcalosis metabólica: pérdidas digestivas o renales de H⁺ y cloro, o exceso de álcali. Corregir volumen, cloro y potasio.' };
    const resp = v.paco2 > 48, met = v.hco3 < 18 || v.ag > 16;
    const sev = (v.ph < 7.20 || v.paco2 > 70) ? 'grave' : 'moderada';
    const tipo = resp && met ? 'mixta' : resp ? 'respiratoria' : 'metabólica';
    return { id: 'acid', sev, type: 'Hallazgo',
      title: `Acidosis ${tipo} (pH ${v.ph.toFixed(2).replace('.', ',')} · PaCO₂ ${Math.round(v.paco2)} · HCO₃⁻ ${Math.round(v.hco3)})`,
      drugs: resp ? dep : [],
      body: (resp ? 'Hipoventilación con retención de CO₂: la frecuencia respiratoria puede verse casi normal y aun así el intercambio ser insuficiente (volumen corriente bajo). Estimular, oxigenar, apoyar la ventilación y revertir el depresor si lo hay. ' : '') +
        (met ? `Componente metabólico: HCO₃⁻ ${Math.round(v.hco3)} mEq/L con anión gap ${Math.round(v.ag)} (lactato ${v.lact.toFixed(1).replace('.', ',')} mmol/L). Tratar la causa; el bicarbonato solo es puente en acidemia extrema. ` : '') +
        'La compensación crónica tarda 2–3 días: un pH casi normal con PaCO₂ alta sugiere hipoventilación antigua, no un evento agudo.' };
  },
  // Daño hepático establecido: el modelo sigue transaminasas, INR, bilirrubina y amonio, pero la única alerta hepática
  // dependía de la actividad instantánea del metabolito reactivo, que a las 48–72 h ya desapareció. El paciente con
  // la necrosis en curso quedaba sin alerta justo cuando está más grave.
  (c, v) => {
    const alt = v.alt || 0, bt = (v.bd || 0) + (v.bi || 0);
    const hy = alt > 120 && bt > 2 && (v.alp || 0) < alt / 2;        // ley de Hy: lesión hepatocelular con ictericia
    if (alt < 400 && !hy) return null;
    const falla = v.inr > 1.5 && (alt > 1000 || hy);                  // lesión + coagulopatía = falla hepática aguda
    const sev = (falla || alt > 3000 || v.inr > 2) ? 'grave' : 'moderada';
    const culp = uniq([...c.on('NAPQI', 1, 0.001), ...c.ids('paracetamol'), ...c.on('HEPTOX', 1, 0.001)]);
    return { id: 'hepdano', sev, type: 'Hallazgo',
      title: `${falla ? 'Falla hepática aguda' : 'Lesión hepatocelular'} (ALT ${Math.round(alt)} U/L · INR ${v.inr.toFixed(1).replace('.', ',')})`,
      drugs: culp,
      body: `Transaminasas ${Math.round(alt)} U/L, INR ${v.inr.toFixed(1).replace('.', ',')}, bilirrubina total ${bt.toFixed(1).replace('.', ',')} mg/dL, amonio ${Math.round(v.nh3 || 0)} μmol/L.` +
        (hy ? ' Se cumple la ley de Hy (lesión hepatocelular con ictericia y sin colestasis): mortalidad histórica del 10–50 % sin trasplante.' : '') +
        (falla ? ' La coagulopatía marca la pérdida de función sintética, no solo de integridad celular: aplicar criterios de King\u2019s College y contactar al centro de trasplante.' : ' Vigilar INR y encefalopatía: la transaminasa mide integridad celular; la función sintética se mide con el INR.') +
        ' Revisar todo fármaco de metabolismo o toxicidad hepática y ajustar dosis; la N-acetilcisteína sigue indicada aun con el daño establecido.' };
  },
  // Nivel sobre el rango de referencia. Hasta aquí solo unos pocos fármacos tenían alerta propia por concentración
  // (digoxina, fenitoína), de modo que una acumulación franca —el caso clásico del aminoglucósido o la vancomicina
  // en falla renal— no generaba ningún aviso aunque la ficha del fármaco tuviera su rango.
  (c, v) => {
    const PROPIA = ['digoxina', 'fenitoina'];           // ya tienen alerta dedicada: no se duplica
    // solo donde el nivel es la variable de decisión: fármacos con monitorización (ficha tdm) y los de toxicidad
    // concentración-dependiente reconocida. En el resto, el rango de la ficha describe la concentración habitual
    // y superarlo no es por sí mismo un hallazgo (propofol en inducción, vasoactivos titulados, nebulización).
    // Además, los fármacos cuya guía de referencia define un nivel de alerta de laboratorio: ahí es la propia
    // guía la que dice que la concentración manda. Antes la regla exigía ficha de TDM bayesiano y dejaba fuera
    // a los psicofármacos con rango AGNP, que son justamente donde el rango es la variable de decisión.
    const EXTRA = ['cefepime', 'amitriptilina'];
    const conAlerta = D => !!(D.meta && D.meta.alertLab);
    const out = [];
    (c.sim.comps || []).forEach(k => {
      if (k.kind !== 'p' || !k.D || !k.D.ref || k.di == null || k.di < 0 || k.lead === false) return;
      if (PROPIA.includes(k.D.id) || !(k.D.tdm || EXTRA.includes(k.D.id) || conAlerta(k.D))) return;
      // la misma serie a la que se refiere el rango: la suma con el metabolito activo donde la guía lo define así
      const cf = k.D.cf != null ? k.D.cf : 1, SER = serieMeta(c.sim, k), lv = SER[c.idx] * cf;
      // en los fármacos cuya meta es un pico (aminoglucósidos) el rango de la ficha describe el pico, y lo que
      // marca la toxicidad es el valle: hay que mirarlo aparte o la acumulación pasa inadvertida.
      const sec = k.D.tdm && k.D.tdm.sec && k.D.tdm.sec.m === 'trough' ? k.D.tdm.sec.max : null;
      if (sec != null) {
        const it = c.reg[k.di], tau = it && it.mode !== 'continua' ? (it.tau || 24) : 24;
        const w = Math.max(1, Math.round(Math.min(tau, 48) / DT));
        let mn = Infinity; for (let i = Math.max(0, c.idx - w); i <= c.idx; i++) mn = Math.min(mn, SER[i] * cf);
        if (mn > sec) {
          out.push({ id: 'valle-' + k.D.id, sev: mn > sec * 2.5 ? 'grave' : 'moderada', type: 'PK/PD',
            title: `${k.D.n}: valle ${fmtN(mn)} ${k.D.cu} (meta < ${fmtN(sec)})`, drugs: [k.di],
            body: `En este fármaco la eficacia la da el pico y la toxicidad la da el valle: el riñón y el oído se dañan por el tiempo que la concentración se mantiene alta, no por lo alto que llegue el pico. Un valle de ${fmtN(mn)} ${k.D.cu} significa que no alcanza a eliminarse entre dosis. ` +
              'La corrección es alargar el intervalo, no bajar la dosis, porque bajar la dosis sacrifica el pico (que es lo que cura) sin arreglar el valle (que es lo que daña).' });
          return;
        }
      }
      /* v60. Fármaco cuya meta es el AUC (vancomicina): el rango de la ficha es el del VALLE, y compararlo con la
         concentración del instante marcaba como «grave» el pico normal de cualquier dosis de carga (48 mg/L tras
         1,5 g; la ficha FDA describe 63 mg/L tras 1 g en sanos). El valle ya se revisó arriba; lo que predice la
         nefrotoxicidad es la exposición, así que aquí se mira el AUC de las últimas 24 h (Rybak 2020: sobre
         600 mg·h/L aumenta el riesgo; se marca grave sobre 800). */
      if (k.D.tdm && k.D.tdm.m === 'auc24') {
        // desde las 48 h: el primer día incluye la dosis de carga, cuyo AUC es alto a propósito y no es el del estado estacionario
        const w = Math.round(24 / DT); if (c.idx < 2 * w) return;
        let a = 0; for (let i = c.idx - w + 1; i <= c.idx; i++) a += 0.5 * (SER[i] + SER[i - 1]) * cf * DT;
        const top = k.D.tdm.tgt[1]; if (a <= top * 1.08) return;
        out.push({ id: 'auc-' + k.D.id, sev: a > top * 1.33 ? 'grave' : 'moderada', type: 'PK/PD',
          title: `${k.D.n}: AUC de las últimas 24 h ${fmtN(Math.round(a))} mg·h/L (meta ${fmtN(k.D.tdm.tgt[0])}–${fmtN(top)})`, drugs: [k.di],
          body: `La exposición diaria supera la meta. En este fármaco el riesgo de daño renal crece con el AUC y no con el pico: la corrección es bajar la dosis diaria total (menos dosis o intervalo más largo). Un pico alto tras una dosis de carga no es por sí mismo un hallazgo.` });
        return;
      }
      const hi = k.D.ref[1];
      if (!isFinite(lv) || lv <= hi * 1.25) return;
      const r = lv / hi;
      /* Nivel de alerta de laboratorio. La guía AGNP define, aparte del rango terapéutico, la concentración
         a la que el laboratorio debe avisar al clínico. Son cosas distintas y la distancia entre una y otra
         no es la misma en todos los fármacos: va de 1,5 veces el techo del rango en la amitriptilina a 4
         veces en el escitalopram. Tomar la gravedad de una razón fija sobre el techo —como se hacía— es
         entonces incorrecto justo donde más importa: desde la edición 2026 los rangos se estrecharon, así
         que un paciente puede estar «sobre rango» y muy lejos todavía del nivel que obliga a avisar. */
      const al = k.D.meta && k.D.meta.alertLab;
      const grave = al ? lv > al : r > 2;
      out.push({ id: 'nivel-' + k.D.id, sev: grave ? 'grave' : 'moderada', type: 'PK/PD',
        title: `${k.D.n} ${fmtN(lv)} ${k.D.cu}: ${fmtN(r)}× el límite superior del rango` +
          (al && grave ? ', sobre el nivel de alerta de laboratorio' : ''),
        drugs: [k.di],
        body: `Rango de referencia ${fmtN(k.D.ref[0])}–${fmtN(hi)} ${k.D.cu}. ` +
          /* Grado de recomendación de la guía. En los fármacos de grado 3 o 4 la guía no estableció relación
             entre concentración y respuesta, de modo que el rango describe lo esperable a la dosis habitual y
             no un objetivo: estar por encima no es, por sí mismo, razón para bajar la dosis. Decirlo importa
             porque con fluoxetina 60 mg/d —una dosis autorizada— la suma con norfluoxetina queda sobre el
             techo del rango, y sin esta frase el aviso empujaría a corregir lo que no está mal. */
          (k.D.meta && k.D.meta.grado >= 3 ? 'En este fármaco la guía no halló relación entre concentración y respuesta: el rango describe lo que se espera a la dosis habitual, no un objetivo a alcanzar, y superarlo no es por sí mismo razón para bajar la dosis. ' : '') +
          (al ? (grave
            ? `Supera el nivel de alerta de laboratorio de la AGNP (${fmtN(al)} ${k.D.cu}), la concentración a la que el laboratorio debe avisar al clínico por su cuenta. `
            : `Todavía por debajo del nivel de alerta de laboratorio de la AGNP (${fmtN(al)} ${k.D.cu}): está sobre el máximo terapéutico, que es donde deja de ganarse eficacia, pero no en la zona donde el laboratorio avisa por sí solo. Son dos umbrales distintos y conviene no confundirlos. `) : '') +
          (c.M && c.M.clcr < 45 ? `Con un aclaramiento de ${Math.round(c.M.clcr)} mL/min la dosis habitual se acumula dosis a dosis: el nivel sigue subiendo aunque el esquema no haya cambiado. ` : '') +
          'Revisar dosis e intervalo contra la función renal y hepática del momento, buscar interacciones que reduzcan el aclaramiento y confirmar con un nivel medido en el punto correcto del intervalo antes de ajustar.' });
    });
    return out.length ? out : null;
  },
  // Metahemoglobinemia: el modelo la calcula y la refleja en la SpO₂, pero no la anunciaba.
  (c, v) => {
    const mh = v.methb || 0; if (mh < 15) return null;
    return { id: 'methb', sev: mh > 30 ? 'grave' : 'moderada', type: 'Hallazgo',
      title: `Metahemoglobinemia (${Math.round(mh)} %)`, drugs: [],
      body: `La hemoglobina oxidada no transporta oxígeno y desvía la curva de disociación a la izquierda: la SpO₂ del oxímetro se queda en torno al 85 % y no sube con oxígeno al 100 %, mientras la PaO₂ del gas arterial sale normal. Esa disociación es el hallazgo. ${mh > 30 ? 'Sobre el 30 % hay cianosis, disnea y acidosis láctica: ' : 'Vigilar la progresión; '}azul de metileno 1–2 mg/kg EV en 5 min (contraindicado en déficit de G6PD, donde la alternativa es ácido ascórbico o exanguinotransfusión). Retirar el agente oxidante.` };
  },
  // Toxicidad cerebelosa: nistagmo, ataxia y disartria. Es el signo clásico de la fenitoína sobre 20 mg/L y el que
  // permite sospechar el nivel antes de medirlo; el modelo lo calculaba pero no lo anunciaba.
  (c, v) => {
    if ((v.atax || 0) < 15) return null;
    const culp = uniq([...c.on('PHTTOX', 1, 0.02), ...c.ids('fenitoina', 'lamotrigina', 'carbamazepina')]);
    const sev = v.atax > 45 ? 'grave' : 'moderada';
    return { id: 'atax', sev, type: 'Hallazgo', title: `Toxicidad cerebelosa (ataxia ${Math.round(v.atax)} /100)`, drugs: culp,
      body: 'La secuencia clásica es nistagmo primero, luego ataxia de la marcha y disartria, y por último letargo. Aparece antes que cualquier alteración del laboratorio general, así que sirve para sospechar el nivel y pedirlo, no al revés. ' +
        'En fármacos de cinética saturable el nivel sube mucho más que la dosis, de modo que el ajuste a la baja tiene que ser pequeño. Revisar también albúmina y función renal: con la fracción libre aumentada hay toxicidad con concentración total « normal ».' };
  },
  // Ototoxicidad: acúfenos, hipoacusia de frecuencias altas y compromiso vestibular. Es acumulativa y a menudo
  // irreversible, y como no duele, pasa inadvertida salvo que se pregunte dirigidamente.
  (c, v) => {
    if ((v.oto || 0) < 20) return null;
    const culp = uniq([...c.on('OTOTOX', 1, 0.02), ...c.ids('gentamicina', 'amikacina', 'vancomicina', 'furosemida')]);
    return { id: 'oto', sev: v.oto > 50 ? 'grave' : 'moderada', type: 'Hallazgo', title: `Riesgo de ototoxicidad (${Math.round(v.oto)} /100)`, drugs: culp,
      body: 'El daño es acumulativo y con frecuencia irreversible, y compromete primero las frecuencias altas, fuera del rango conversacional: el paciente no lo nota y el equipo tampoco. Preguntar dirigidamente por acúfenos, inestabilidad y oscilopsia. ' +
        'Depende más de la exposición acumulada y del valle que del pico, así que el intervalo extendido protege. La asociación con furosemida y la insuficiencia renal lo potencian.' };
  },
  // Umbral convulsivo descendido: lo calcula el modelo (PROCONV, bupropión-símiles, β-lactámicos, retirada de GABA)
  // y pesaba en mortalidad y en la escala PSS, pero nunca se anunciaba por sí mismo.
  (c, v) => {
    if ((v.seiz || 100) >= 70) return null;
    const culp = uniq([...c.on('PROCONV', 1, 0.02), ...c.on('GABAI', -1, 0.02), ...c.on('GABAA', -1, 0.1), ...c.on('NAV', -1, 0.05), ...c.on('SERT', -1, 0.2)]);
    return { id: 'seiz', sev: v.seiz < 50 ? 'grave' : 'moderada', type: 'Hallazgo',
      title: `Umbral convulsivo descendido (${Math.round(v.seiz)} % del basal)`, drugs: culp,
      body: 'Riesgo de crisis, que en una intoxicación empeora todo lo demás: acidosis láctica, hipertermia, rabdomiólisis y aspiración. ' +
        'Si se trata, las benzodiacepinas son la primera línea; la fenitoína no sirve cuando la causa es bloqueo de canales de Na⁺ y puede agravarlo. Revisar función renal para los fármacos de eliminación renal y buscar la combinación de varios agentes proconvulsivantes.' };
  },
  (c, v) => v.eps > 40 ? { id: 'eps', sev: 'moderada', type: 'Hallazgo', title: 'Síntomas extrapiramidales probables', drugs: c.on('D2', -1),
    body: 'Ocupación D2 estriatal alta (> 78 %): distonía aguda, acatisia o parkinsonismo. Tratamiento: biperideno o difenhidramina; considerar un antipsicótico con menor afinidad D2.' } : null,
  (c, v) => (c.has('mgso4') && v.mg > 7) ? { id: 'mgtox', sev: v.mg > 9 ? 'grave' : 'moderada', type: 'Hallazgo', title: `Hipermagnesemia (${v.mg.toFixed(1).replace('.', ',')} mg/dL)`, drugs: [c.idxOf('mgso4')],
    body: 'Rango terapéutico en eclampsia ≈ 4,8–8,4 mg/dL. Sobre 9–12 desaparecen los reflejos osteotendinosos y aparece depresión respiratoria. Antídoto: gluconato de calcio 1 g EV.' } : null,
  (c, v) => (pos(c.a.NAPQI || 0) > 0.08) ? { id: 'napqi', sev: 'grave', type: 'Hallazgo', title: 'Hepatotoxicidad por paracetamol (NAPQI)', drugs: [c.idxOf('paracetamol')],
    body: 'Saturación de glucuronidación/sulfatación y depleción de glutatión: necrosis centrolobulillar con pico de ALT a las 48–72 h. N-acetilcisteína según nomograma de Rumack-Matthew (máxima eficacia antes de 8 h).' } : null,
  (c, v) => (pos(c.a.SALTOX || 0) > 0.1) ? { id: 'saltox', sev: 'grave', type: 'Hallazgo', title: 'Toxicidad por salicilatos', drugs: [c.idxOf('aas')],
    body: 'Estimulación respiratoria (alcalosis respiratoria) seguida de acidosis metabólica, hipertermia, tinnitus y convulsiones. Alcalinización urinaria con bicarbonato; hemodiálisis en casos graves.' } : null,
  (c, v) => (neg(c.a.NAV || 0) > 0.15) ? { id: 'nav', sev: 'grave', type: 'Hallazgo', title: 'Cardiotoxicidad por bloqueo de canales de Na⁺', drugs: c.on('NAV', -1, 0.05),
    body: 'Ensanchamiento del QRS (> 100 ms), arritmias ventriculares, hipotensión y convulsiones. Bicarbonato de sodio 1–2 mEq/kg EV para alcalinizar y aportar Na⁺.' } : null,
  (c, v) => (pos(c.a.LACTOX || 0) > 0.15 || (c.has('metformina') && v.lact > 4)) ? { id: 'lacto', sev: 'grave', type: 'Hallazgo', title: `Acidosis láctica asociada a metformina (lactato ${v.lact.toFixed(1).replace('.', ',')} mmol/L)`, drugs: [c.idxOf('metformina')],
    body: 'Acumulación de metformina (insuficiencia renal, sobredosis, hipoperfusión). Suspender, soporte hemodinámico; hemodiálisis si es grave.' } : null,
  (c, v) => (c.has('psilocibina') && neg(c.a.HT2A || 0) > 0.05 && c.on('HT2A', -1, 0.05).length) ? { id: 'psi-ant', sev: 'info', type: 'PD', title: 'Antagonismo competitivo en 5-HT2A', drugs: uniq([c.idxOf('psilocibina'), ...c.on('HT2A', -1, 0.05)]),
    body: 'Los antagonistas 5-HT2A (quetiapina, haloperidol, ketanserina) desplazan a la psilocina y reducen o abolen el efecto psicodélico; la ketanserina se usa experimentalmente para ello.' } : null,
  (c, v) => {   // v64: bloqueo neuromuscular por aminoglucósido, ajeno a su acción sobre el ribosoma
    const ag = c.ids('gentamicina', 'amikacina'); if (!ag.length) return null;
    const bl = neg(c.a.NMJ || 0); if (bl < 0.08 || v.tone > 85) return null;
    const mg = c.has('mgso4') || v.mg > 3;
    return { id: 'nmj-ag', sev: v.tone < 55 ? 'grave' : 'moderada', type: 'Hallazgo', drugs: uniq([...ag, ...(c.has('mgso4') ? [c.idxOf('mgso4')] : [])]),
      title: `Bloqueo neuromuscular por aminoglucósido (tono ${Math.round(v.tone)} %)`,
      body: 'El aminoglucósido estorba la entrada presináptica de calcio y reduce la liberación de acetilcolina: debilidad, ventilación superficial y, en el extremo, apnea. No tiene relación con su efecto sobre el ribosoma y aparece con concentraciones altas, sobre todo si se acumulan por función renal baja. ' +
        (mg ? 'El magnesio actúa en el mismo punto y los dos se suman, que es la combinación clásica de este cuadro. ' : '') +
        'Se potencia con los relajantes musculares y en la miastenia. El gluconato de calcio revierte en parte; si hay apnea, ventilar.' };
  },
  /* v64. Efectos que dependen del tiempo de exposición y no del mecanismo principal del fármaco. */
  (c, v) => {   // riesgo de síndrome por infusión de propofol: infusión sobre el umbral del paciente y aún sin carga
    const di = c.idxOf('propofol'); if (di < 0 || !c.ex) return null;
    const r = c.reg[di]; if (r.mode !== 'continua') return null;
    const rate = r.dose, hrs = Math.round(c.ex.horas - (r.start || 0));
    if (hrs < 1 || c.ex.pris >= 0.12) return null;   // con carga ya, lo cubre la alerta siguiente
    const fl = expoFlags(c.pt), fac = [];
    if (fl.ped) fac.push('edad pediátrica'); if (fl.obes) fac.push('obesidad'); if (fl.bet) fac.push('defecto de la β-oxidación o mitocondrial');
    if (fl.critico) fac.push('enfermedad crítica'); if (c.has('noradrenalina') || c.has('adrenalina')) fac.push('catecolaminas'); if (c.on('GR', 1).length) fac.push('corticoides');
    const rk = prisRisk(fl, c.has('noradrenalina') || c.has('adrenalina'), c.on('GR', 1).length > 0);
    // una exposición breve es segura aun con un trastorno mitocondrial (Finsterer 2016): sin factores el aviso empieza a las 24 h, con factores a las 12 h
    if (hrs < (fac.length ? 12 : 24)) return null;
    // el umbral clásico es 4 mg/kg/h; baja con el sustrato (√riesgo) y a ~2 mg/kg/h con cuadro crítico más vasopresor (Krajčová 2015; Li 2022; Roberts 2009)
    const umbral = (rk.c >= 4 ? 2 : 4) / Math.sqrt(rk.f);
    if (rate < umbral - 1e-9) return null;
    const grave = fac.length >= 2 && hrs >= 24, mod = fac.length >= 1 || hrs >= 48;
    const dosis = Math.round(rate * hrs), fx = rate.toFixed(1).replace('.', ',');
    return { id: 'pris-riesgo', sev: grave ? 'grave' : mod ? 'moderada' : 'info', type: 'Fármaco–paciente', drugs: [di],
      title: `Propofol a ${fx} mg/kg/h durante ${hrs} h (${dosis} mg/kg acumulados): riesgo de síndrome por infusión` + (fac.length ? ` · factores: ${fac.join(', ')}` : ''),
      body: `La infusión está sobre el umbral de este paciente (${umbral.toFixed(1).replace('.', ',')} mg/kg/h; el clásico es 4 mg/kg/h mantenido más de 48 h) y todavía no hay carga mitocondrial. ` +
        (fac.length ? `Los factores presentes bajan el umbral y adelantan el inicio: ${fac.join(', ')}. ` : 'Sin factores de riesgo el inicio suele ser tardío, pero no se descarta. ') +
        (rate >= 5 ? 'Con más de 5 mg/kg/h mantenidos la mortalidad del síndrome es mayor. ' : '') +
        'Acotar la dosis y el tiempo (menos de 4 mg/kg/h y de 48 h), considerar midazolam o dexmedetomidina como alternativa y medir cada 12–24 h lactato, CK, triglicéridos, potasio y ECG; si aparecen acidosis, rabdomiólisis o arritmias, suspender el propofol.' };
  },
  (c, v) => {   // síndrome por infusión de propofol
    if (!c.ex || c.ex.pris < 0.12) return null;
    const p = c.ex.pris, di = c.idxOf('propofol');
    return { id: 'pris', sev: p > 0.35 ? 'grave' : 'moderada', type: 'Hallazgo', drugs: di >= 0 ? [di] : [],
      title: `Síndrome por infusión de propofol (carga ${Math.round(p * 100)} %, ${Math.round(c.ex.horas)} h de infusión)`,
      body: `Acidosis láctica (${v.lact.toFixed(1).replace('.', ',')} mmol/L), CK ${Math.round(v.ck)} U/L, K⁺ ${v.k.toFixed(1).replace('.', ',')} mEq/L y caída de la contractilidad: el propofol bloquea la cadena respiratoria mitocondrial y la β-oxidación, un efecto que no tiene nada que ver con su acción sobre GABA-A. ` +
        'Depende de la velocidad y del tiempo, no de la concentración de un instante: el riesgo aparece sobre 4 mg/kg/h mantenidos, y la mortalidad se asocia de forma independiente a una velocidad media sobre 5 mg/kg/h. ' +
        'Lo aceleran la edad pediátrica, la enfermedad crítica, las catecolaminas y los corticoides. Suspender el propofol y pasar a otro sedante; vigilar ECG, CK, lactato y potasio.' };
  },
  (c, v) => {   // trombocitopenia inducida por heparina
    if (!c.ex || c.ex.hit < 0.15) return null;
    const h = c.ex.hit, ds = [c.idxOf('heparina'), c.idxOf('enoxaparina')].filter(x => x >= 0);
    const caida = Math.round(100 * (1 - v.pltc / 250));
    return { id: 'hit', sev: h > 0.4 ? 'grave' : 'moderada', type: 'Hallazgo', drugs: ds,
      title: `Trombocitopenia inducida por heparina (plaquetas ${Math.round(v.pltc)} ×10⁹/L, −${caida} % al día ${Math.round(c.ex.horas / 24)})`,
      body: 'Es inmune, no tóxica: anticuerpos contra el complejo PF4–heparina que activan la plaqueta. Por eso aparece entre el día 5 y el 10 de exposición y por eso produce TROMBOSIS, no sangrado, pese al recuento bajo. ' +
        'Suspender toda heparina, incluidos los lavados de catéter, y anticoagular con un fármaco que no sea heparina; no transfundir plaquetas. La de bajo peso molecular da menos que la no fraccionada, pero no es segura si ya hay anticuerpos.' };
  },
  (c, v) => {   // supresión del eje suprarrenal al retirar el corticoide
    if (!c.ex || c.ex.hpaDef < 0.12) return null;
    const d = c.ex.hpaDef, estres = !!(c.cond('sepsis') || c.cond('iam') || c.cond('neumonia') === 'sepsis');
    return { id: 'hpa', sev: d > 0.3 && estres ? 'grave' : 'moderada', type: 'Hallazgo', drugs: [c.idxOf('prednisona'), c.idxOf('hidrocortisona')].filter(x => x >= 0),
      title: `Insuficiencia suprarrenal por supresión del eje (reserva ${Math.round(v.cort)} %)`,
      body: `El corticoide exógeno frenó el eje hipotálamo–hipófisis–suprarrenal y, retirado, el paciente no tiene cortisol propio: hipotensión que no responde a volumen, hipoglucemia, hiponatremia y K⁺ alto. ` +
        'La frecuencia sube con la dosis y con el tiempo de tratamiento, y ninguna vía ni duración la descarta. Retirar en descenso, y ante una intercurrencia dar dosis de estrés en vez de suspender.' +
        (estres ? ' Este paciente cursa además un cuadro agudo: es la situación en que la crisis suprarrenal mata.' : '') };
  },
  (c, v) => {   // tos y angioedema por bradicinina
    if (!c.ex || c.ex.bk < 0.12) return null;
    return { id: 'bk', sev: 'info', type: 'Hallazgo', drugs: [c.idxOf('enalapril')].filter(x => x >= 0),
      title: `Tos seca por inhibición de la ECA (probabilidad ${Math.round(v.cough)} %)`,
      body: 'La ECA degrada bradicinina: al inhibirla, la bradicinina se acumula en la vía aérea. La tos aparece en el 5–35 % de los tratados, no depende de la dosis y tarda días o semanas; cede al suspender, también en días o semanas. ' +
        'El angioedema es el mismo mecanismo y llega al 0,7 %: es un efecto de clase, así que cambiar de inhibidor de la ECA no sirve, y en ese caso se pasa a un antagonista del receptor AT1.' };
  },
  (c, v) => c.a && c.sim._asaIbu ? { id: 'asa-ibu', sev: 'moderada', type: 'PD', title: 'Ibuprofeno interfiere con el efecto antiagregante de la AAS', drugs: [c.idxOf('aas'), c.idxOf('ibuprofeno')],
    body: 'El ibuprofeno ocupa el canal de COX-1 e impide la acetilación irreversible por AAS. Si se requiere, tomar ibuprofeno ≥ 30 min después de la AAS de liberación inmediata o ≥ 8 h antes (FDA). El modelo reduce el efecto plaquetario de la AAS en 55 %.' } : null
];

// Blancos cuyo efecto depresor del SNC se considera sedación farmacológica (no toxicidad: NAPQI, salicilatos, fenitoína, bloqueo Na⁺)
/* ===================== v65. ALERTAS DE LAS DIANAS AÑADIDAS (RyR1, KATP, ENaC, OCT2, PPARγ) ===================== */
const fm1 = x => x.toFixed(1).replace('.', ',');
POST.push((c, v) => {   // hipertermia maligna
  if (!c.ex || c.ex.mh < 0.1) return null;
  const m = c.ex.mh, dant = c.has('dantroleno');
  return { id: 'mh', sev: m > 0.3 ? 'grave' : 'moderada', type: 'Hallazgo', drugs: uniq([...c.on('RYR', 1, 0.02), ...(dant ? [c.idxOf('dantroleno')] : [])]),
    title: `Hipertermia maligna (carga ${Math.round(m * 100)} %: ${fm1(v.temp)} °C, PaCO₂ ${Math.round(v.paco2)} mmHg, K⁺ ${fm1(v.k)} mEq/L, CK ${Math.round(v.ck)} U/L)`,
    body: 'El volátil o la succinilcolina abrieron RyR1 en un músculo con variante del canal: el calcio del retículo no vuelve a su sitio y el músculo se contrae y produce calor sin descanso. La primera señal es el CO₂ espirado que sube sin causa ventilatoria, antes que la fiebre; siguen taquicardia, rigidez (maseterina si es con succinilcolina), acidosis mixta, hiperkalemia y rabdomiólisis. ' +
      (dant ? 'Hay dantroleno en el régimen: cierra el canal y la carga cede con la ocupación del receptor; si no cede, falta dosis. ' : 'Tratamiento: suspender el gatillo, hiperventilar con O₂ al 100 % y dantroleno 2,5 mg/kg EV rápido, repetido hasta controlar (en la práctica hasta 10 mg/kg); enfriar y tratar la hiperkalemia. Sin dantroleno el cuadro se mantiene aunque se retire el volátil. ') +
      'Es una susceptibilidad genética: en el paciente sin variante de RYR1 el mismo volátil no produce nada.' };
});
POST.push((c, v) => {   // retención hídrica por pioglitazona
  if (!c.ex || c.ex.ppar < 0.2 || v.edema < 12) return null;
  const hf = !!(c.cond('icfer') || c.cond('icfep'));
  return { id: 'pio-edema', sev: hf || v.edema > 40 ? 'grave' : 'moderada', type: 'Hallazgo', drugs: c.ids('pioglitazona'),
    title: `Retención hídrica por pioglitazona (edema ${Math.round(v.edema)}/100, ${Math.round(c.ex.horas / 24)} días de exposición)`,
    body: 'El agonista PPARγ aumenta la reabsorción renal de sodio y agua y diluye la hemoglobina; aparece en semanas y no se corrige con diuréticos de asa tan bien como el edema cardíaco. ' +
      'Es más frecuente con insulina y en el paciente con insuficiencia cardíaca, donde puede precipitar la descompensación. Pesar al paciente, vigilar edema y disnea, y suspender ante signos de insuficiencia cardíaca. Es un efecto de clase, que se confunde con la insuficiencia cardíaca.' +
      (hf ? ' Este paciente tiene insuficiencia cardíaca: la retención se traduce en descompensación.' : '') };
});
POST.push((c, v) => {   // creatinina por inhibición de la secreción tubular
  if ((c.d.crSec || 0) < 0.08) return null;
  return { id: 'crsec', sev: 'info', type: 'Hallazgo', drugs: c.on('OCT2I', -1, 0.05),
    title: `Creatinina ${v.creat.toFixed(2).replace('.', ',')} mg/dL: ≈ +${c.d.crSec.toFixed(2).replace('.', ',')} por inhibir su secreción tubular, no por menor filtración`,
    body: 'El trimetoprim (y el dolutegravir, la cimetidina y el probenecid) bloquea OCT2/MATE1, por donde el túbulo secreta una parte de la creatinina: la cifra sube hasta ≈ 0,1–0,3 mg/dL en horas y vuelve al suspender, con la filtración glomerular intacta. Antes de llamarlo lesión renal, comprobar urea, diuresis y, si hace falta, cistatina C.' };
});
DIS.push(c => {   // gatillo de hipertermia maligna en el paciente susceptible
  if (c.cond('hm') !== 'sus') return null;
  const g = c.on('RYR', 1, 0.02); if (!g.length) return null;
  return { id: 'mh-trig', sev: 'grave', type: 'Fármaco–enfermedad', drugs: g,
    title: 'Gatillo de hipertermia maligna en paciente con variante de RYR1',
    body: 'Los anestésicos volátiles y la succinilcolina están contraindicados en el paciente susceptible. Se anestesia con técnica endovenosa total (propofol, opioide, benzodiacepina), con una máquina libre de vapor y con dantroleno disponible en el pabellón. La profilaxis con dantroleno ya no se recomienda: se evita el gatillo.' };
});
DIS.push(c => {   // pioglitazona e insuficiencia cardíaca
  const hf = c.cond('icfer') || c.cond('icfep'); const p = c.ids('pioglitazona'); if (!hf || !p.length) return null;
  return { id: 'pio-hf', sev: hf === 'desc' ? 'grave' : 'moderada', type: 'Fármaco–enfermedad', drugs: p,
    title: 'Pioglitazona en insuficiencia cardíaca: contraindicada',
    body: 'Las glitazonas retienen sal y agua y aumentan el ingreso por insuficiencia cardíaca, por lo que están contraindicadas en la insuficiencia cardíaca sintomática y deben evitarse con función ventricular comprometida. Si el paciente ya la recibía y aparece edema o disnea, se suspende.' };
});
DIS.push(c => {   // sulfonilureas en el adulto mayor o con enfermedad renal
  const s = c.ids('glibenclamida', 'glimepirida'); if (!s.length) return null;
  const ren = c.cond('erc') || c.cond('ira') || c.M.clcr < 60, may = ageGrp(c.pt) === 'mayor';
  if (!ren && !may) return null;
  const gl = c.has('glibenclamida');
  return { id: 'su-risk', sev: gl && ren ? 'grave' : 'moderada', type: 'Fármaco–enfermedad', drugs: s,
    title: `Sulfonilurea en ${ren ? 'enfermedad renal' : 'el adulto mayor'}${ren && may ? ' y adulto mayor' : ''}: riesgo de hipoglucemia prolongada`,
    body: 'Los metabolitos activos (4-trans-hidroxiglibenclamida, M1 de la glimepirida) se eliminan por el riñón y se acumulan, de modo que la hipoglucemia puede durar días y recaer tras corregirla con glucosa. El adulto mayor tolera peor la hipoglucemia y la reconoce menos. Los criterios de Beers recomiendan evitar las sulfonilureas como tratamiento de primera o segunda línea en el mayor, y la glibenclamida es la de mayor riesgo. Alternativas sin hipoglucemia propia: metformina si la filtración lo permite, o un inhibidor de DPP-4.' +
      (gl ? ' Glibenclamida: sustituir.' : '') };
});
DIS.push(c => {   // bloqueadores de ENaC con inhibidores del SRAA o enfermedad renal
  const e = c.ids('amilorida', 'trimetoprim'); if (!e.length) return null;
  const raas = [...c.on('ACE', -1), ...c.on('AT1', -1)], ren = c.cond('erc') || c.cond('ira') || c.M.clcr < 60;
  if (!raas.length && !ren) return null;
  return { id: 'enac-k', sev: raas.length && ren ? 'grave' : 'moderada', type: 'Interacción', drugs: uniq([...e, ...raas]),
    title: `Bloqueo de ENaC ${raas.length ? 'con inhibidor de la ECA o ARA-II' : 'en enfermedad renal'}: hiperkalemia`,
    body: 'La amilorida y el trimetoprim bloquean la salida de K⁺ por el colector; el IECA o el ARA-II le quitan además el estímulo de la aldosterona, y la enfermedad renal reduce la excreción que queda. Los tres mecanismos se suman. Es la combinación que más hospitaliza por hiperkalemia en el adulto mayor tratado con trimetoprim: controlar el K⁺ a los 3–5 días o elegir otro antibiótico.' };
});
DIS.push(c => {   // trimetoprim y metformina
  const t = c.ids('trimetoprim'), m = c.ids('metformina'); if (!t.length || !m.length) return null;
  return { id: 'tmp-met', sev: 'moderada', type: 'Interacción', drugs: uniq([...t, ...m]),
    title: 'Trimetoprim sube la exposición a metformina (OCT2/MATE1)',
    body: 'El trimetoprim inhibe la secreción tubular de la metformina, que se elimina sin metabolizar: el aclaramiento cae y la exposición aumenta alrededor de un tercio en voluntarios; con la filtración baja el aumento es mayor y se acerca al riesgo de acidosis láctica. La curva de metformina de este régimen ya incluye esa inhibición.' };
});
DIS.push(c => {   // atorvastatina con variante de SLCO1B1
  const a = c.ids('atorvastatina'), f = c.pt.OATP1B1; if (!a.length || !f || f === 'NM') return null;
  const dosis = Math.max(...a.map(i => c.reg[i].dose || 0));
  return { id: 'slco-ator', sev: f === 'PM' && dosis >= 40 ? 'grave' : 'moderada', type: 'Fármaco–enfermedad', drugs: a,
    title: `Atorvastatina con variante de SLCO1B1 (${f === 'PM' ? '521CC' : '521TC'}): exposición ×${f === 'PM' ? '2,5' : '1,4'} (rango publicado: ×1,2–1,7 con 521TC, ×2,5–2,8 con 521CC) y mayor riesgo de miopatía`,
    body: 'OATP1B1 mete la estatina al hepatocito, donde actúa y se elimina. Con la variante c.521T>C entra menos: la concentración plasmática sube, y con ella la que llega al músculo, que es donde causa la miopatía; el efecto sobre el LDL, que ocurre en el hígado, cambia poco. El riesgo crece con la dosis (a 80 mg y genotipo CC la CK del modelo llega a rabdomiólisis) y con los inhibidores de CYP3A4 y de OATP1B1 (claritromicina, ciclosporina, gemfibrozilo). Con la variante conviene una dosis más baja, o rosuvastatina/pravastatina en dosis moderadas, y vigilar mialgias y CK.' };
});
DIS.push(c => {   // succinilcolina con déficit de butirilcolinesterasa
  const st = c.cond('bche'); const s = c.ids('succinilcolina'); if (!st || !s.length) return null;
  return { id: 'bche-sux', sev: st === 'sev' ? 'grave' : 'moderada', type: 'Fármaco–enfermedad', drugs: s,
    title: `Succinilcolina con déficit de butirilcolinesterasa ${st === 'sev' ? 'grave' : 'parcial'}: bloqueo prolongado`,
    body: 'La succinilcolina se inactiva casi por completo por la butirilcolinesterasa plasmática: sin ella el bloqueo de 5–10 min pasa a durar ' + (st === 'sev' ? 'varias horas' : 'el doble o más') + '. El paciente queda paralizado y consciente si no se mantiene la sedación. Ventilar y sedar hasta la recuperación espontánea; no se revierte con neostigmina. La hepatopatía, el embarazo y los anticolinesterásicos también bajan la enzima. Antecedente familiar o apnea prolongada previa: pedir actividad de BChE y número de dibucaína.' };
});
DIS.push(c => {   // heparina con déficit de antitrombina
  const st = c.cond('atdef'); const h = c.ids('heparina', 'enoxaparina'); if (!st || !h.length) return null;
  return { id: 'at-hep', sev: 'moderada', type: 'Fármaco–enfermedad', drugs: h,
    title: 'Heparina con déficit de antitrombina: resistencia a la heparina',
    body: 'La heparina no anticoagula por sí sola: potencia a la antitrombina. Con la antitrombina en ' + (st === 'sev' ? '≈ 25 %' : '≈ 50 %') + ' el mismo bolo da menos TTPa y menos anti-Xa, y la dosis necesaria sube sin que el riesgo de sangrado lo haga. Si el TTPa no llega al rango con dosis altas, medir antitrombina antes de seguir subiendo: se corrige con concentrado de antitrombina, o se cambia a un inhibidor directo (argatrobán, bivalirudina), que no la necesita. El déficit hereditario es una causa de trombosis recurrente en el joven.' };
});
DIS.push(c => {   // azul de metileno con déficit de G6PD
  const a = c.ids('azulmet'); if (!c.cond('g6pd') || !a.length) return null;
  return { id: 'g6pd-azul', sev: 'grave', type: 'Fármaco–enfermedad', drugs: a,
    title: 'Azul de metileno en déficit de G6PD: ineficaz y hemolítico',
    body: 'La reducción de la metahemoglobina por azul de metileno depende del NADPH que da la G6PD: sin ella el antídoto casi no actúa, y su carga oxidante rompe los eritrocitos (anemia hemolítica con hemoglobinuria y bilirrubina indirecta, de horas a días). En la metahemoglobinemia grave de un paciente con déficit, el rescate es oxígeno, retirar el agente causal y, si la hipoxia tisular es grave, exanguinotransfusión; la vitamina C tiene evidencia débil.' };
});
DIS.push(c => {   // propofol en infusión con defecto de la β-oxidación
  if (!c.cond('betaox')) return null;
  const p = c.ids('propofol').filter(i => c.reg[i].mode === 'continua'); if (!p.length) return null;
  return { id: 'betaox-prop', sev: 'grave', type: 'Fármaco–enfermedad', drugs: p,
    title: 'Propofol en infusión con defecto de la β-oxidación o de la cadena respiratoria',
    body: 'El propofol bloquea la cadena respiratoria mitocondrial y la entrada de ácidos grasos: en un paciente que ya tiene ese defecto, el síndrome por infusión (acidosis láctica, rabdomiólisis, hiperkalemia, bajo gasto) aparece con velocidades y tiempos que el paciente sano tolera. Está contraindicado en infusión prolongada: usar otro hipnótico, aportar glucosa para frenar la lipólisis y evitar el ayuno.' };
});
POST.push((c, v) => {   // hemólisis
  if (!c.ex || c.ex.hem < 0.1) return null;
  return { id: 'hemolisis', sev: c.ex.hem > 0.35 ? 'grave' : 'moderada', type: 'Hallazgo', drugs: c.ids('azulmet'),
    title: `Hemólisis oxidativa (Hb ${fm1(v.hb)} g/dL, bilirrubina indirecta ${v.bi.toFixed(1).replace('.', ',')} mg/dL)`,
    body: 'Los eritrocitos sin G6PD no reponen el glutatión reducido frente al oxidante y se destruyen: caída de la hemoglobina en uno a tres días, bilirrubina indirecta, orina oscura. Suspender el oxidante, hidratar para proteger el riñón de la hemoglobina libre y transfundir según la hemoglobina y la clínica.' };
});
const SEDT = ['GABAA', 'A2', 'MOR', 'H1', 'D2', 'M', 'HT1A', 'NMDA'];
// Dos líneas del MISMO fármaco (carga + mantención, como se prescribe de verdad) producían dos
// tarjetas con idéntico título y cuerpo: en pantalla se leían como una alerta repetida. Se funden
// en una sola que menciona las dos líneas; si el texto difiere (velocidades o diluciones distintas),
// siguen siendo dos alertas, que es lo correcto.
function fundirAlertas(list) {
  const out = [], ix = {};
  list.forEach(o => {
    const k = `${o.sev}|${o.title}|${o.body}`;
    if (ix[k] == null) { ix[k] = out.length; out.push(o); return; }
    const p = out[ix[k]];
    p.drugs = uniq([...(p.drugs || []), ...(o.drugs || [])]);
  });
  return out;
}
/* ===== Integración: estado del paciente y EEG =====
   pdAt reúne concentraciones, activaciones, fisiología y alertas en el estado del paciente de un
   instante; eegAt arma el EEG frontal simulado. Al final, lo que el motor exporta. */
// soloFisio: lo que pide el lazo de retroalimentación (fbSeries), que solo lee gasto cardíaco, filtración,
// metabolismo y PaCO₂. Se calcula todo lo que llega a physio(), incluidas las reglas PRE, que modifican las fuerzas
// motrices (interacciones farmacodinámicas), y los efectos de la velocidad de infusión, que también las mueven; se omite
// lo que viene después y no vuelve sobre la fisiología: las alertas POST, de vía y fármaco–enfermedad y la mortalidad. El estado que devuelve
// es idéntico, bit a bit, al de la llamada completa; lo comprueba la huella de regresión (batería 1, control H).
function pdAt(sim, idx, soloFisio) {
  const M = sim.M;
  const act = activations(sim, idx);
  sim._asaIbu = act.asaIbu;
  const dd = {}; DRIVES.forEach(k => (dd[k] = 0));
  let sedRaw = 0;
  for (const T in act.a) {
    const v = act.a[T]; if (Math.abs(v) < 1e-5) continue;
    const m = v > 0 ? TG[T].up : TG[T].dn; if (!m) continue;
    const s = Math.abs(v) * (M.sens[T] || 1) * (M.sens[T + (v > 0 ? '+' : '-')] || 1);
    // tolerancia desigual: cada efecto de la diana se atenúa por su propio factor (la miosis y la constipación no)
    const tf = M.tolEff && M.tolEff[T];
    // Reserva de receptores en el paciente adaptado. La ocupación tónica del consumo crónico deja el receptor casi
    // saturado, de modo que el agonista añadido no tenía margen para producir más efecto: subir la dosis no cambiaba
    // la analgesia. Lo que produce efecto NUEVO es la fracción de receptores aún disponibles que se recluta, medida
    // sobre el nivel al que el paciente está adaptado. Ese nivel es distinto para cada efecto, y el propio factor de
    // tolerancia dice cuánto: a la miosis y a la constipación no se desarrolla tolerancia (tf = 1), así que su nivel
    // adaptado es cero y siguen expresándose completas; a la analgesia sí (tf < 1), y ahí la referencia se corre.
    const adN = tolAdapt(M, T, idx);
    const sensT = (M.sens[T] || 1) * (M.sens[T + (v > 0 ? '+' : '-')] || 1);
    for (const p in m) dd[p] += targetDrive(M, T, p, m[p], v, sensT, adN);
    if (SEDT.includes(T) && m.rass < 0) sedRaw += m.rass * s;   // sedación farmacológica (no tóxica)
  }
  sim.comps.forEach(c => { if (c.def.direct && c.lead !== false) { const cd = (c.CEt || c.CE)[idx] * (c.def.cf != null ? c.def.cf : c.D.cf); for (const p in c.def.direct) dd[p] += c.def.direct[p] * cd; } });
  for (const k in M.sensP) { const p = k.slice(0, -1), sg = k.slice(-1); if ((sg === '+' && dd[p] > 0) || (sg === '-' && dd[p] < 0)) dd[p] *= M.sensP[k]; }
  // v65. La octreotida (SSTR2) frena la liberación de insulina que mantiene la sulfonilurea: revierte la parte del bloqueo de KATP sobre la glucemia
  if ((act.a.SSTR2 || 0) > 0.02 && (act.a.KATP || 0) < 0) dd.gluF -= TG.KATP.dn.gluF * Math.abs(act.a.KATP) * clamp(0.85 * act.a.SSTR2, 0, 0.85);
  dd.rassSed = dd.rass < 0 ? Math.max(dd.rass, sedRaw * (M.sensP['rass-'] || 1)) : 0;
  // abstinencia de opioides: distancia por debajo de la ocupación μ a la que el paciente está adaptado
  if (M.opBase > 0.02) {
    // la adaptación se pierde más despacio que la ocupación: por eso la abstinencia primero crece y luego cede
    const ad = M.opDecay ? M.opBase * Math.pow(2, -(idx * DT) / M.opDecay.adapt) : M.opBase;
    // La intensidad es la adaptación que queda sin oponerse, medida sobre la basal original: si se midiera sobre la
    // adaptación del momento, la brecha se saturaría en 1 al desaparecer el opioide y la abstinencia no cedería nunca.
    const w = clamp((ad - (act.a.MOR || 0)) / M.opBase, 0, 1);
    dd.wd = w;
    if (w > 0.02) { const wdd = withdrawalDrives(w); for (const p in wdd) dd[p] = (dd[p] || 0) + wdd[p]; }
  } else dd.wd = 0;
  const hxd = sim.hx && sim.hxOn ? hepToxDrives({ on: true, alt: sim.hx.alt[idx], nec: sim.hx.nec[idx], fx: sim.hx.fx[idx] }) : null;
  if (hxd) for (const p in hxd) dd[p] = (dd[p] || 0) + hxd[p];
  if (sim.hx) dd.gshPct = sim.hx.gsh[idx] * 100;
  if (sim.hco3c) dd.hco3comp = sim.hco3c[idx];
  if (sim.og) { dd.ckAbs = sim.og.ck[idx]; dd.gfrLoss = sim.og.loss[idx]; dd.creatAbs = sim.og.cr[idx]; dd.mgbAbs = sim.og.mgb[idx]; }
  // v64: lo que aportan los efectos que dependen del tiempo de exposición
  if (sim.ex) expoDrives(exAt(sim, idx), dd, M);
  // QTc: los fármacos con pendiente concentración-QTc publicada usan ese término y no el genérico de hERG,
  // para no contar dos veces el mismo efecto. Los demás siguen con el bloqueo de hERG.
  const qc = qtcConc(sim, idx);
  if (qc.by.length) {
    const ctH = act.ct.HERG || [];
    let drop = 0;
    qc.by.forEach(x => { const e = ctH.find(o => o.di === x.di); if (e && e.v < 0) drop += Math.abs(e.v) * (M.sens.HERG || 1) * (M.sens['HERG-'] || 1) * TG.HERG.dn.qt; });
    dd.qt -= Math.min(dd.qt > 0 ? dd.qt : 0, drop);
    dd.qt += qc.tot;
  }
  dd.qtBy = qc.by;
  /* Fenómenos de emergencia de la ketamina (sueños vívidos, alucinaciones, agitación al despertar).
     Tres factores multiplicativos:
       · profundidad: hay que haber estado disociado (no los da una dosis analgésica);
       · bajada: w vale 0 en el pico de la disociación y 1 cuando ya se pasó, de modo que el fenómeno aparece
         en la emergencia y no durante la anestesia;
       · benzodiazepina: la ocupación de GABA-A los atenúa, que es como se manejan en la práctica.
     Calibrado contra Sener 2011 (doi 10.1016/j.annemergmed.2010.09.010, según PubMed), ensayo aleatorizado
     2×2 en 182 adultos de urgencias: agitación al despertar en el 25 % sin midazolam y en el 8 % con
     midazolam 0,03 mg/kg EV (NNT 6), con incidencias parecidas por vía EV e i.m. La cifra se lee como el
     porcentaje esperado de pacientes con agitación al despertar, no como la intensidad en este paciente. */
  if (sim.emg) {
    const pk = sim.emg[idx], dis = Math.max(0, -(act.a.NMDAD || 0));
    const w = pk > 0.05 ? clamp((pk - dis) / pk, 0, 1) : 0;
    const prof = pk * pk / (pk * pk + 0.25);                       // exige disociación real, no analgesia
    const gaba = Math.max(0, act.a.GABAA || 0);
    dd.emerg = EMERG.e0 * prof * w / (1 + gaba / EMERG.g50);
  }
  const d = {}; DRIVES.forEach(k => (d[k] = dd[k] + (M.d[k] || 0)));
  d.qtBy = dd.qtBy;   // aporte al QTc por fármaco (no es una fuerza motriz: viaja para las alertas)
  d.wd = dd.wd || 0;  // intensidad de la abstinencia (0-1), para las alertas y la escala COWS
  // ánimo: los inhibidores de recaptación en uso crónico reducen los síntomas depresivos
  if (d.mood > 0) { const chronicSRI = sim.reg.some(it => ['sertralina', 'escitalopram', 'fluoxetina', 'amitriptilina'].includes(it.id) && it.mode === 'cronica'); if (chronicSRI) d.mood -= d.mood * 0.55 * neg(act.a.SERT || 0); }
  const ctx = ruleCtx(sim, idx, act, d);
  const alerts = [];
  PRE.forEach(r => { const o = r(ctx); if (o) (Array.isArray(o) ? o : [o]).forEach(z => alerts.push(z)); });
  const ive = ivEffects(sim, idx, d);   // también mueve las fuerzas motrices (velocidad de infusión): va antes de physio
  const v = physio(d, act.a, sim.pt, M, dd);
  if (soloFisio) return { a: act.a, ct: act.ct, v };
  v.sitepain = ive.sitepain; v.phleb = ive.phleb; v.extrav = ive.extrav; v.osmVVP = ive.osmVVP; v.phVVP = ive.phVVP;
  POST.forEach(r => { const o = r(ctx, v); if (o) (Array.isArray(o) ? o : [o]).forEach(z => alerts.push(z)); });
  ivAlerts(sim, idx, ive).forEach(o => alerts.push(o));
  DIS.forEach((r, i) => { let o = r(ctx, v); if (!o) return; (Array.isArray(o) ? o : [o]).forEach((x, j) => { x.id = x.id || `dis-${i}-${j}-${x.title}`; x.type = x.type || 'Fármaco–enfermedad'; alerts.push(x); }); });
  alerts.forEach(o => (o.drugs = uniq((o.drugs || []).filter(x => x >= 0))));
  const mort = mortality(v, act.a, sim.pt, M, sim.reg, ive, sim.ex ? { pris: sim.ex.pris[idx], hit: sim.ex.hit[idx], def: sim.ex.hpaDef[idx], mh: sim.ex.mh[idx] } : null);
  return { a: act.a, ct: act.ct, v, alerts: fundirAlertas(alerts), ive, mort };
}

function status(p, v, pt) {
  if (p.eff) return Math.abs(v - p.b) > p.sc * 0.08 ? 'eff' : 'ok';
  const r = AGE_R[pt.age] && AGE_R[pt.age][p.id];
  let lo = r ? r[0] : p.lo, hi = r ? r[1] : p.hi, clo = r ? r[2] : p.clo, chi = r ? r[3] : p.chi;
  // el rango del gasto cardíaco se escala al tamaño del paciente (el de la tabla es el del adulto de 70 kg)
  if (p.id === 'co') { const M0 = patientModel0(pt), k = M0.HR0 * M0.SV0 / 1000 / 5.6; lo *= k; hi *= k; clo *= k; chi *= k; }
  if (v < clo || v > chi) return 'crit';
  if (v < lo || v > hi) return 'warn';
  return 'ok';
}
function baseOf(p, pt) { const b = baselineV(pt); return b[p.id] != null ? b[p.id] : p.b; }

// Parte del cambio de exposición que se debe a la retroalimentación (v59): lo que el régimen le hace al riñón y al gasto
function fbMech(sim, c) {
  const out = [], fb = sim.fb; if (!fb) return out;
  const ren = (c.path.renal || 0) + (c.path.OCT2 || 0); let hep = 0; for (const p in c.path) if (!NONHEP[p]) hep += c.path[p];
  let loss = 0; if (sim.og && sim.og.loss) for (let i = 0; i < sim.og.loss.length; i += 8) loss = Math.max(loss, sim.og.loss[i]);
  const f = x => x.toFixed(2).replace('.', ',');
  if (ren >= 0.1) {
    if (loss > 0.05) out.push(`lesión renal por nefrotóxicos (hasta ${Math.round(100 * loss)} % de la filtración perdida), que reduce la depuración renal del propio fármaco`);
    if (fb.q && fb.rmin < 0.9) out.push(`menor filtración producida por el régimen (hasta ×${f(fb.rmin)} del basal)`);
    if (fb.q && fb.rmax > 1.1) out.push(`mayor filtración al recuperar la presión de perfusión (hasta ×${f(fb.rmax)} del basal)`);
  }
  if (hep >= 0.3 && c.pb && fb.q) {
    if (fb.qmin < 0.9) out.push(`menor flujo hepático por caída del gasto cardíaco (hasta ×${f(fb.qmin)})`);
    if (fb.qmax > 1.1) out.push(`mayor flujo hepático por aumento del gasto cardíaco (hasta ×${f(fb.qmax)})`);
  }
  return out;
}
function pkAlerts(sim, iso) {
  const out = [];
  sim.comps.forEach((c, i) => {
    if (c.kind === 'l' || c.def.hidden) return;
    const c0 = iso.comps[i]; if (!c0 || c0.auc < 1e-12) return;
    const r = c.auc / c0.auc;
    if (r > 1.25 || r < 0.8) {
      const name = c.kind === 'p' ? c.D.n : `${c.def.n} (de ${c.D.n})`;
      const paths = c.kind === 'p' ? Object.keys(c.path).filter(p => c.path[p] >= 0.1) : [...viasOf(c.def), ...Object.keys(c.path).filter(p => c.path[p] >= 0.1)];
      const by = [];
      paths.forEach(p => { const m = sim.inhBy[p]; if (m) for (const dj in m) if (sim.reg[dj] && sim.reg[dj].id !== c.D.id && m[dj] > 0.08) by.push({ p, di: +dj }); });
      const byInd = []; paths.forEach(p => { const m = sim.indBy && (sim.indBy[p] || (NONHEP[p] ? null : sim.indBy.hep)); if (m) for (const dj in m) if (sim.reg[dj] && sim.reg[dj].id !== c.D.id && m[dj] > 1.1) byInd.push({ p, di: +dj }); });
      const fm = fMult(c.it, sim.reg) < 1;
      const fbm = fbMech(sim, c);
      let mech = by.length ? by.map(o => `${DB[sim.reg[o.di].id].n} inhibe ${PATHN[o.p] || o.p}`).join('; ') : byInd.length ? uniq(byInd.map(o => `${DB[sim.reg[o.di].id].n} induce ${PATHN[o.p] || o.p}`)).join('; ') : fm ? 'menor absorción oral' : fbm.length ? '' : 'cambio en vías de eliminación';
      if (fbm.length) mech = (mech ? mech + '; ' : '') + fbm.join('; ');
      if (c.kind === 'm' && r < 1 && by.some(o => viasOf(c.def).includes(o.p))) mech = `menor formación del metabolito: ${mech}`;
      const sev = r > 2.5 || r < 0.4 ? 'grave' : r > 1.5 || r < 0.67 ? 'moderada' : 'leve';
      out.push({ id: 'pk-' + i, sev, type: 'PK', title: `${r > 1 ? 'Aumento' : 'Disminución'} de exposición: ${name} (AUC ×${r.toFixed(2).replace('.', ',')})`,
        drugs: uniq([c.di, ...by.map(o => o.di), ...byInd.map(o => o.di)]), ratio: r, ci: i,
        body: `Mecanismo: ${mech}. Comparado con el mismo fármaco sin interacciones${fbm.length ? ' ni efecto del régimen sobre la hemodinamia y el riñón' : ''} en este paciente.` });
    }
  });
  // composición corporal: Vss y t½ frente a un cuerpo de composición promedio con el mismo peso
  const ps = sim.comps.filter(c => c.kind === 'p' && c.pb && c.bc && c.bc.on && !c.def.hidden);
  if (ps.length) {
    const bc = ps[0].bc, items = [];
    ps.forEach(c => { const rv = c.pb.Vss / c.pb.vssW, rt = rv / (c.bc.wCL / c.bc.w); if (Math.abs(rv - 1) > 0.2 || Math.abs(rt - 1) > 0.2) items.push({ c, rv, rt }); });
    if (items.length) {
      const f = x => x.toFixed(2).replace('.', ',');
      const lab = bc.bmi >= 30 ? 'obesidad' : bc.bmi < 18.5 ? 'bajo peso' : BUILD[bc.build].n.toLowerCase();
      out.push({ id: 'pk-body', sev: 'info', type: 'PK', title: `Composición corporal (${lab}): distribución distinta a la esperada por peso`,
        drugs: uniq(items.map(o => o.c.di)),
        body: `IMC ${f(bc.bmi)} · masa libre de grasa ${Math.round(bc.ffm)} kg · grasa ${Math.round(bc.fatPct * 100)} %. Frente a un cuerpo de composición promedio del mismo peso: ` +
          items.map(o => `${o.c.D.n} Vss ×${f(o.rv)}, t½ ×${f(o.rt)}`).join('; ') +
          `. Los lipofílicos se reparten en la grasa (Vss mayor, t½ más larga); los hidrofílicos casi no, por lo que su Vss por kilo de peso total baja. El clearance sigue a la masa libre de grasa${bc.bmi >= 30 ? '; por eso en obesidad muchas dosis se calculan con peso magro o ajustado y no con el peso total' : ''}.` });
    }
  }
  return out;
}

// ---------- Actividad cerebral: EEG frontal simulado ----------
// Espectro de potencia (0,5–30 Hz) del EEG frontal según el mecanismo de los fármacos en el sitio de efecto y el
// estado metabólico del paciente, con las firmas descritas por Purdon y Brown (Anesthesiology 2015): el propofol
// da alfa frontal y ondas lentas, y a dosis altas brote-supresión; las benzodiazepinas, beta; la dexmedetomidina,
// husos y ondas lentas como el sueño N2; los opioides apenas lo cambian hasta dosis altas; los anticolinérgicos y
// la encefalopatía, enlentecimiento difuso. De ahí salen un índice de profundidad hipnótica de 0 a 100 (del tipo
// del BIS, que es un algoritmo propietario: esto es un análogo docente, no su réplica), la tasa de supresión y la
// frecuencia de borde espectral (SEF95). Es un modelo cualitativo: no predice el trazado de un paciente real.
// 0,5–45 Hz: la banda gamma (> 30 Hz) es la firma del antagonismo NMDA, y con el techo anterior de 30 Hz
// el SEF95 de la ketamina quedaba pegado al borde del espectro.
const EEG_F = Array.from({ length: 90 }, (_, i) => 0.5 + i * 0.5);
function eegAt(sim, idx, pd) {
  const r = pd || pdAt(sim, idx), a = r.a || {}, v = r.v, M0 = sim.M || {}, P0 = x => Math.max(0, x || 0), N0 = x => Math.max(0, -(x || 0));
  // reparto de la modulación GABA-A entre anestésicos (los que además abren el canal: propofol) y benzodiazepinas
  let gAn = 0, gBz = 0, gVol = 0;
  for (const e of (r.ct && r.ct.GABAA) || []) { const D = sim.reg[e.di] && DB[sim.reg[e.di].id]; if (!D || e.v <= 0) continue;
    if ((D.tg || []).some(t => t[0] === 'GABAD')) { gAn += e.v; if (D.mac) gVol += e.v; } else gBz += e.v; }
  const gT = P0(a.GABAA), sc = gAn + gBz > 1e-6 ? gT / (gAn + gBz) : 0; gAn = clamp(gAn * sc, 0, 1); gBz = clamp(gBz * sc, 0, 1);
  /* Sensibilidad del cerebro de ESTE paciente. El resto de la fisiología ya multiplicaba la ocupación por
     M.sens (el adulto mayor tiene ×1,4 para GABA-A), pero el EEG leía la ocupación cruda: con una dosis
     ajustada a la MAC del paciente mayor el RASS decía «más profundo» y el índice decía «más superficial»,
     que es imposible. Se aplica el mismo factor que usa pdAt para convertir ocupación en efecto. */
  const sns = T => (M0.sens && M0.sens[T] || 1) * (M0.sens && M0.sens[T + '+'] || 1);
  gAn = clamp(gAn * sns('GABAA'), 0, 1); gBz = clamp(gBz * sns('GABAA'), 0, 1);
  // qué parte de la hipnosis la pone un anestésico inhalado: su firma añade theta a la del propofol
  const vol = clamp(gVol * sc * sns('GABAA'), 0, 1);
  const gD = clamp(P0(a.GABAD) * sns('GABAD'), 0, 1), op = clamp(P0(a.MOR) * sns('MOR'), 0, 1), dx = clamp(P0(a.A2) * sns('A2'), 0, 1), ach = clamp(N0(a.M), 0, 1), h1 = clamp(N0(a.H1), 0, 1), psy = clamp(P0(a.HT2A), 0, 1);
  // ketamina: el bloqueo NMDA genera oscilaciones gamma (> 25 Hz) a dosis bajas y altas, interrumpidas por
  // ondas lento-delta (0,1–4 Hz) a dosis altas (Adam 2024, doi 10.1073/pnas.2402732121, según PubMed).
  const ket = clamp(N0(a.NMDAD), 0, 1), ketL = clamp(N0(a.NMDA), 0, 1);
  // antipsicóticos: enlentecimiento difuso dependiente de la dosis (más theta y delta, menos alfa), máximo con
  // clozapina, que además baja el umbral convulsivo (White y Van Cott 2007, PubMed 17982847).
  const d2 = clamp(N0(a.D2), 0, 1);
  /* EDAD. Purdon 2015 (doi 10.1093/bja/aev213, según PubMed) midió el EEG de 155 pacientes de 18 a 90 años
     bajo propofol y sevoflurano. Lo que encontró, y que este modelo reproduce:
       · la potencia cae en TODAS las bandas con la edad: el adulto mayor oscila con una amplitud 2 a 3 veces
         menor que el joven (se informa aparte, en `amp`, porque las bandas van en porcentaje y no lo verían);
       · la forma cualitativa se conserva (sigue habiendo alfa frontal y lentas), pero la ALFA cae MÁS que las
         lentas, de modo que en términos relativos el espectro del mayor tiene menos alfa;
       · la frecuencia del pico alfa es menor;
       · el adulto mayor entra en brote-supresión con más facilidad a la misma dosis;
       · los índices comerciales de profundidad NO corrigen por edad, así que son menos fiables en el mayor.
     La regresión es continua en los años, no un escalón por grupo etario: entre los 28 y los 80 el efecto se
     instala de forma gradual, que es como lo describe el estudio. Se acota al rango estudiado (18–90) y no se
     aplica en pediatría, donde el EEG tiene su propia maduración y este trabajo no dice nada. */
  const _yrs = sim.pt && sim.pt.yrs != null ? sim.pt.yrs : (sim.pt && sim.pt.age === 'mayor' ? 72 : sim.pt && sim.pt.age === 'ped' ? 9 : 35);
  const ag = _yrs < 18 ? 0 : clamp((Math.min(_yrs, 90) - 28) / 52, 0, 1);   // 0 en el joven de 28 años, 1 a los 80
  const hyp = clamp((85 - v.spo2) / 40, 0, 1), co2 = clamp((v.paco2 - 60) / 50, 0, 1), glu = clamp((55 - v.glu) / 35, 0, 1), nh3 = clamp((v.nh3 - 80) / 150, 0, 1), perf = clamp((55 - v.map) / 25, 0, 1);
  const met = Math.max(hyp, co2, glu, 0.8 * nh3, perf);
  const ict = clamp((55 - v.seiz) / 25, 0, 1), agi = clamp(v.rass / 4, 0, 1), delir = Math.max(0.75 * ach, 0.45 * h1);
  // tasa de supresión: anestesia profunda (apertura directa del canal) o anoxia/hipoperfusión grave
  /* Brote-supresión. La ocupación del receptor satura hacia 1, así que una rampa lineal sobre ella llega
     al 100 % —trazado isoeléctrico— mucho antes de lo que corresponde: con la rampa anterior, 14 mg/kg/h de
     propofol en un adulto joven (sitio de efecto ≈ 7 μg/mL) ya daban supresión total, cuando el trazado
     isoeléctrico necesita concentraciones del orden del doble. La solución es medir la profundidad con una
     magnitud que NO sature: la razón de ocupación gD/(1−gD), que crece sin techo a medida que la ocupación
     se acerca a 1. Calibrado para que la supresión aparezca cerca de 4 μg/mL, llegue a la mitad del trazado
     cerca de 7 y se acerque al 100 % solo sobre 15.
     Ya no hace falta corregir el umbral por edad: la sensibilidad al GABA según la edad (ver patientModel)
     produce sola el hallazgo de Purdon de que el adulto mayor entra antes en supresión, y tenerlo en un solo
     lugar evita que los dos efectos se apilen. */
  const uD = gD >= 0.999 ? 999 : gD / (1 - gD);
  const srG = clamp((uD - 1.65) / ((uD - 1.65) + 3.6), 0, 1);
  const sr = 100 * clamp(Math.max(srG, clamp((hyp - 0.55) / 0.4, 0, 1), clamp((perf - 0.6) / 0.4, 0, 1)), 0, 1);
  const sed = clamp(Math.max(gAn, 0.8 * gBz, dx, 0.6 * op, met, delir, 0.5 * d2), 0, 1);
  const g = (f, f0, sd) => Math.exp(-0.5 * Math.pow((f - f0) / sd, 2));
  const spec = new Float32Array(EEG_F.length); let tot = 0;
  for (let i = 0; i < EEG_F.length; i++) {
    const f = EEG_F[i];
    let p = 3.2 / Math.pow(f, 1.05) * (f > 13 ? 1 - 0.6 * Math.max(gAn, dx, met, 0.6 * delir) : 1);   // fondo 1/f; las rápidas caen con la hipnosis
    p += 1.1 * (1 - 0.8 * sed) * (1 - 0.7 * psy) * (1 - 0.45 * d2) * (1 - 0.8 * ket) * g(f, 10, 1.3);   // alfa de vigilia
    p += 0.42 * (1 - 0.9 * sed) * g(f, 21, 7) + 0.5 * agi * g(f, 24, 6);               // beta de vigilia y de agitación
    p += 0.16 * agi * (f > 20 ? 1 : 0);                                                // artefacto muscular
    p += 2.6 * gBz * g(f, 19 - 4 * gBz, 4) + 4 * gBz * gBz / Math.pow(f, 1.4);          // benzodiazepinas: beta, luego lentas
    p += 1.6 * gAn * (1 - gAn) * g(f, 17, 4);                                          // excitación paradójica del propofol
    // alfa frontal + lentas. Con la edad la alfa pierde potencia (×0,45 a los 80) y su pico baja ≈ 1,6 Hz,
    // mientras que la oscilación lenta casi no cambia: por eso el espectro del mayor se ve «sin alfa».
    p += 7 * Math.pow(gAn, 1.6) * (1 - 0.55 * ag) * g(f, 11 - 2.2 * gD - 1.6 * ag, 1.6) + 26 * gAn * gAn * g(f, 0.9, 0.7);
    p += 9 * gD * g(f, 2, 1.4);                                                        // delta de la anestesia general
    // Volátil: misma forma que el propofol —alfa frontal y lentas— pero con theta marcada encima
    // (Purdon 2015, doi 10.1093/bja/aev213, según PubMed, comparando propofol con sevoflurano).
    p += 5.5 * Math.pow(vol, 1.4) * g(f, 6, 1.7);
    p += 4.2 * dx * g(f, 13.5, 1.3) + 16 * Math.pow(dx, 1.5) * g(f, 1, 0.9);            // husos y lentas de la dexmedetomidina
    p += 9 * Math.pow(op, 3) * g(f, 2, 1.6);                                           // opioide a dosis altas: delta
    p += 3.4 * delir * g(f, 6, 1.6) + 2.5 * delir * g(f, 2.5, 1.5);                     // delirium anticolinérgico: theta
    p += 9 * Math.max(ket, 0.5 * ketL) * g(f, 31, 6) + 3.2 * ket * g(f, 6, 2);          // ketamina: gamma-beta rápida y theta
    p += 13 * Math.pow(ket, 2.4) * g(f, 2, 1.3);                                        // a dosis anestésicas, lento-delta intercalado
    p += 2.4 * d2 * g(f, 5.5, 1.9) + 2 * d2 * g(f, 2.5, 1.5);                           // antipsicótico: enlentecimiento theta-delta
    p += 14 * met * g(f, 2.2, 1.8) + 3 * met * g(f, 5.5, 1.5);                          // encefalopatía metabólica o hipóxica
    p *= 1 - 0.3 * psy;                                                                // desincronización serotoninérgica
    p += 60 * ict * g(f, 4, 0.9) + 16 * ict * g(f, 8, 1) + 5 * ict * g(f, 12, 1.2);     // actividad ictal rítmica
    p *= 1 - 0.93 * sr / 100;                                                          // la supresión aplana todo
    spec[i] = p; tot += p;
  }
  let acc = 0, sef = EEG_F[EEG_F.length - 1]; for (let i = 0; i < spec.length; i++) { acc += spec[i]; if (acc >= 0.95 * tot) { sef = EEG_F[i]; break; } }
  const band = (lo, hi) => { let z = 0; for (let i = 0; i < spec.length; i++) if (EEG_F[i] >= lo && EEG_F[i] < hi) z += spec[i]; return 100 * z / tot; };
  // índice de profundidad hipnótica (0–100)
  let ix = 97 - 36 * Math.pow(gAn, 1.3) - 24 * gD - 22 * Math.pow(gBz, 1.2) - 48 * Math.pow(dx, 1.3) - 8 * op - 20 * h1 - 10 * ach - 55 * met - 9 * d2 - 12 * ket;
  if (sr > 5) ix = Math.min(ix, 44 - 0.44 * sr);
  // el antagonismo NMDA desplaza el espectro a frecuencias rápidas: el índice sube aunque el paciente esté
  // anestesiado, y por eso deja de ser interpretable (no se usa para titular ketamina)
  if (ket > 0.15) ix = Math.max(ix, 70 + 15 * ket);
  if (ict > 0.2) ix = Math.max(ix, 70 + 20 * ict);            // en la crisis el índice sube y deja de ser interpretable
  ix = clamp(ix + agi, 0, 98);
  const zona = ict > 0.2 ? 'no interpretable (actividad ictal)' : ket > 0.15 ? 'no interpretable (antagonista NMDA: índice falsamente alto)' : ix >= 80 ? 'despierto o sedación ligera' : ix >= 60 ? 'sedación moderada a profunda' : ix >= 40 ? 'anestesia general' : ix >= 20 ? 'hipnosis profunda' : 'brote-supresión o silencio eléctrico';
  const pats = [];
  if (ict > 0.2) pats.push('descargas rítmicas de gran amplitud (crisis)');
  if (sr > 5) pats.push(`brote-supresión (${Math.round(sr)} % del tiempo en silencio)`);
  if (vol > 0.25 && sr < 80) pats.push('alfa frontal, ondas lentas y theta marcada (anestésico inhalado)');
  else if (gAn > 0.25 && sr < 80) pats.push((gD > 0.3 ? 'alfa frontal y ondas lentas de la anestesia con propofol' : 'alfa frontal y ondas lentas (sedación con propofol)') + (ag > 0.6 ? ', con la alfa atenuada y más lenta propia de la edad' : ''));
  if (ag > 0.6 && (gAn > 0.25 || gD > 0.15)) pats.push('amplitud global baja por la edad: el índice no corrige por edad y subestima la profundidad');
  if (gBz > 0.2) pats.push('beta rápida de las benzodiazepinas');
  if (dx > 0.2) pats.push('husos (13–14 Hz) y ondas lentas, como en el sueño N2');
  if (ket > 0.15 || ketL > 0.3) pats.push(ket > 0.6 ? 'gamma-beta rápida interrumpida por ondas lento-delta (ketamina en anestesia)' : 'gamma-beta rápida con theta y caída de la alfa (ketamina)');
  if (d2 > 0.3) pats.push('enlentecimiento theta-delta difuso con menos alfa (antipsicótico)');
  if (op > 0.75) pats.push('enlentecimiento delta por opioide a dosis alta');
  if (delir > 0.3) pats.push('enlentecimiento theta (patrón de delirium anticolinérgico)');
  if (met > 0.25) pats.push('enlentecimiento difuso de encefalopatía' + (hyp >= met - 1e-9 ? ' hipóxica' : co2 >= met - 1e-9 ? ' hipercápnica' : glu >= met - 1e-9 ? ' hipoglicémica' : perf >= met - 1e-9 ? ' por hipoperfusión' : ' hepática'));
  if (psy > 0.3) pats.push('caída de la potencia alfa (desincronización serotoninérgica)');
  if (agi > 0.3) pats.push('beta y artefacto muscular por agitación');
  if (!pats.length) pats.push('vigilia: alfa y beta de baja amplitud');
  // Amplitud global relativa al adulto joven (= 100). El espectro se informa en porcentaje por banda, así que
  // la caída de potencia con la edad —2 a 3 veces menos amplitud a los 80— no se vería sin este número aparte.
  // La supresión también baja la amplitud, porque parte del trazado es silencio.
  const ampE = 100 / (1 + 1.5 * ag);          // solo por edad: es la que escala el trazo crudo
  const amp = ampE * (1 - 0.93 * sr / 100);   // la que se informa, con la supresión ya descontada
  return { spec, idx: ix, sr, sef, zona, pats, amp, ampE, edad: ag, emg: clamp(28 + 25 * agi - 14 * sed - 10 * gD, 5, 60), bandas: { delta: band(0.5, 4), theta: band(4, 8), alfa: band(8, 13), beta: band(13, 30), gamma: band(30, 45.1) }, drv: { gAn, gBz, gD, op, dx, delir, met, ict, psy, agi, ket, d2, vol } };
}
/* ---------- MONITOR CARDÍACO: RITMO Y TRAZADO (v59) ----------
   Pedido desde el artefacto. Es la contraparte cardíaca de eegAt y sigue la misma regla: NO inventa
   fisiología nueva, sintetiza un trazado a partir de lo que el motor ya calcula en ese instante
   —frecuencia, ancho del QRS, QTc, K⁺, Mg²⁺, Ca²⁺, riesgo arrítmico— y de los antecedentes que
   describen el ritmo (fibrilación auricular, bloqueo AV, QT largo, infarto). Un monitor que mostrara
   un ritmo que el modelo no sostiene sería peor que no tenerlo.

   Lo que el modelo NO tiene y por tanto el trazado tampoco: no hay fuerza motriz de conducción AV por
   fármaco, de modo que los que frenan la frecuencia (betabloqueo, verapamilo, digoxina) bajan la
   frecuencia pero NO alargan el PR aquí; el PR solo se alarga con el antecedente de bloqueo AV, que es
   el único lugar donde el bloqueo está modelado. Queda anotado como límite y no como dato.

   El trazado se entrega en milivoltios muestreados a 250 Hz, que es la frecuencia de un monitor real,
   durante ECG_SEG segundos. La semilla es determinista a partir del instante, para que el mismo estado
   dé el mismo trazado: un monitor que cambia de forma al redibujar no se puede leer. */
const ECG_FS = 250, ECG_SEG = 6;
function ecgAt(sim, idx, pd) {
  const v = (pd && pd.v) || {}, pt = sim.pt || {}, a = (pd && pd.a) || {};
  const cond = (id) => { const c = pt.conds && pt.conds[id]; return c && c.st; };
  const HR = clamp(v.hr || 70, 5, 260), K = v.k != null ? v.k : 4, Mg = v.mg != null ? v.mg : 2;
  const Ca = v.ca != null ? v.ca : 9.4, QRSms = clamp(v.qrs || 90, 60, 220), arr = v.arr || 0;
  const fa = cond('fa'), bl = cond('bradi'), iam = cond('iam'), qtl = cond('qtl');

  /* Intervalos. El QTc del motor está corregido por Bazett, así que para dibujar hay que volver al QT
     real del latido: QT = QTc · raíz(RR). Es la operación inversa de la corrección y no una estimación. */
  const RR = 60 / HR;                                   // s
  const QTc = clamp(v.qtc || 420, 300, 700);
  const QT = clamp(QTc / 1000 * Math.sqrt(RR), 0.18, Math.min(0.72, RR * 0.92));
  const PR = clamp(0.16 + (bl === 'sev' ? 0.14 : bl === 'leve' ? 0.06 : 0), 0.1, 0.34);

  /* El ritmo se decide por el estado, en orden de gravedad. Cada rama es una situación que el modelo
     sostiene con sus propias variables, no una etiqueta pegada encima. */
  let ritmo, pOnda = true, irreg = 0, poli = false;
  const tdp = QTc >= 500 && arr >= 55 && (qtl || Mg < 1.6 || K < 3.2 || arr >= 75);
  if (HR < 20) { ritmo = 'Ritmo agónico (frecuencia < 20)'; pOnda = false; }
  else if (tdp) { ritmo = 'Taquicardia ventricular polimorfa (torsades de pointes)'; pOnda = false; poli = true; }
  else if (QRSms >= 160 && HR > 110) { ritmo = 'Taquicardia de complejo ancho'; pOnda = false; }
  else if (fa) { ritmo = fa === 'rvr' ? 'Fibrilación auricular con respuesta ventricular rápida' : 'Fibrilación auricular, frecuencia controlada'; pOnda = false; irreg = fa === 'rvr' ? 0.22 : 0.16; }
  else if (bl === 'sev') { ritmo = 'Bradiarritmia con bloqueo AV'; }
  else if (HR < 50) ritmo = 'Bradicardia sinusal';
  else if (HR > 100) ritmo = 'Taquicardia sinusal';
  else ritmo = 'Ritmo sinusal';

  /* Morfología de la onda T y de la U por el potasio, que es lo que un alumno debe aprender a ver:
     el K⁺ alto da T picuda y estrecha con QRS ancho, y el bajo la aplana y saca onda U. */
  const hiK = clamp((K - 5.3) / 1.7, 0, 1), loK = clamp((3.3 - K) / 1.1, 0, 1);
  const tAmp = 0.28 * (1 + 1.9 * hiK) * (1 - 0.75 * loK) * (poli ? 0 : 1);
  /* Ancho de la onda T: es la DESVIACIÓN de la campana, no su duración total, de modo que la onda ocupa
     unos cuatro anchos. Una T real dura del orden de 160 ms, así que la desviación va cerca de 40 ms;
     con el primer valor que puse (0,46 del QT útil, unos 134 ms) la onda ocupaba el ciclo entero y se
     fundía con la P siguiente. El K⁺ alto la estrecha, que es justamente el rasgo que hay que reconocer. */
  const tAncho = (QT - QRSms / 1000) * (0.17 - 0.06 * hiK);
  const uAmp = 0.1 * loK;
  // Amplitud del QRS: el complejo ancho es además más bajo y empastado
  const rAmp = 1.25 * (1 - 0.4 * clamp((QRSms - 100) / 120, 0, 1)) * (1 - 0.25 * hiK);
  const st = (iam === 'agudo' ? 0.28 : iam === 'rec' ? 0.06 : 0) - 0.05 * clamp((a.NAK || 0), 0, 1);

  // generador determinista: el mismo estado da el mismo trazado
  let sd = (Math.round(idx * 7919) ^ Math.round(HR * 131) ^ Math.round(QTc)) >>> 0;
  const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  const G = (t, c, w, h) => h * Math.exp(-0.5 * Math.pow((t - c) / w, 2));

  /* v62: la morfología de UN latido como función del tiempo desde la R (d, en s). La usan el trazado estático de seis
     segundos y el monitor en tiempo real de la interfaz, que la evalúa latido a latido a medida que pasa el tiempo. */
  const qw = QRSms / 1000, tc = qw * 0.5 + (QT - qw) * 0.62;
  const beatY = d => {
    if (d < -PR - 0.12 || d > QT + 0.26) return 0;
    let y = 0;
    if (pOnda) y += G(d, -PR + 0.04, 0.026, 0.13 * (1 - 0.6 * hiK));          // onda P (desaparece con K⁺ alto)
    y += G(d, -qw * 0.33, qw * 0.13, -0.11 * rAmp);                            // q
    y += G(d, 0, qw * 0.17, rAmp);                                             // R
    y += G(d, qw * 0.38, qw * 0.2, -0.3 * rAmp);                               // s
    if (d > qw * 0.5 && d < tc + 3 * tAncho) y += st * Math.exp(-Math.pow((d - qw * 0.7) / 0.12, 2));
    y += G(d, tc, Math.max(0.018, tAncho), tAmp);                              // onda T
    if (uAmp > 0.002) y += G(d, tc + tAncho * 2.6, 0.03, uAmp);                // onda U del K⁺ bajo
    return y;
  };
  const n = ECG_FS * ECG_SEG, trace = new Float32Array(n);
  const beats = [];
  { let t = 0.25; while (t < ECG_SEG + RR) { beats.push(t); t += RR * (1 + irreg * (rnd() * 2 - 1)); } }
  for (let i = 0; i < n; i++) {
    const t = i / ECG_FS;
    let y = 0;
    if (poli) {
      /* En la torsades el eje gira: lo que se ve es una oscilación de amplitud modulada, sin complejos
         identificables. Se dibuja como tal en vez de fingir latidos que no existen. */
      const f = HR / 60 * 3.2;
      y = 0.95 * Math.sin(2 * Math.PI * f * t) * Math.sin(2 * Math.PI * t / 1.6) + 0.05 * (rnd() * 2 - 1);
    } else {
      for (let b = 0; b < beats.length; b++) y += beatY(t - beats[b]);
      if (irreg > 0) y += 0.035 * Math.sin(2 * Math.PI * 7.3 * t) * (rnd() * 0.6 + 0.7);  // línea fibrilatoria
    }
    trace[i] = y + 0.012 * (rnd() * 2 - 1);
  }

  /* Hallazgos: cada uno nombra el mecanismo, porque el objeto del monitor es que se lea el porqué y no
     solo el qué. Solo se declara lo que el estado de este instante sostiene. */
  const hall = [];
  if (QTc >= 500) hall.push(`QTc ${Math.round(QTc)} ms: repolarización muy prolongada, sustrato de torsades`);
  else if (QTc >= 460) hall.push(`QTc ${Math.round(QTc)} ms: prolongado`);
  if (QRSms >= 120) hall.push(`QRS ${Math.round(QRSms)} ms: ensanchado por bloqueo de canales de sodio`);
  if (hiK > 0) hall.push(`K⁺ ${nf2(K)}: onda T picuda y estrecha${hiK > 0.5 ? ', onda P aplanada y QRS ancho' : ''}`);
  if (loK > 0) hall.push(`K⁺ ${nf2(K)}: onda T aplanada y onda U`);
  if (Mg < 1.6) hall.push(`Mg²⁺ ${nf2(Mg)}: favorece la torsades aunque el QTc no sea extremo`);
  if (Ca < 8) hall.push(`Ca²⁺ ${nf2(Ca)}: alarga el segmento ST y con él el QT`);
  if (iam === 'agudo') hall.push('Elevación del ST: infarto agudo en curso');
  if (bl) hall.push(`PR ${Math.round(PR * 1000)} ms por el bloqueo AV del antecedente`);
  if (irreg > 0) hall.push('Intervalo RR irregular y sin onda P: fibrilación auricular');

  return { trace, fs: ECG_FS, seg: ECG_SEG, ritmo, hall, poli,
    pr: pOnda ? Math.round(PR * 1000) : null, qrs: Math.round(QRSms), qt: Math.round(QT * 1000),
    qtc: Math.round(QTc), hr: HR, rr: RR, arr, irreg, tdp,
    // para el monitor en tiempo real: morfología del latido y lo necesario para generar la señal continua
    wave: { beatY, poli, rr: RR, irreg, poliF: HR / 60 * 3.2 },
    lim: 'El modelo no tiene conducción AV por fármaco: los que frenan la frecuencia no alargan el PR aquí.' };
}

function pdSeries(sim, S) {
  const n = Math.min(S, sim.N);
  const idxs = []; for (let i = 0; i < n; i++) idxs.push(Math.round(i * (sim.N - 1) / (n - 1)));
  const vals = {}; P.forEach(p => (vals[p.id] = new Float32Array(n)));
  const mort = { total: new Float32Array(n) }; MCAUSE.forEach(c => (mort[c.id] = new Float32Array(n)));
  const seen = {};
  const eeg = { spec: [], idx: new Float32Array(n), sr: new Float32Array(n), sef: new Float32Array(n) };
  idxs.forEach((ix, j) => {
    const r = pdAt(sim, ix);
    const e = eegAt(sim, ix, r); eeg.spec.push(e.spec); eeg.idx[j] = e.idx; eeg.sr[j] = e.sr; eeg.sef[j] = e.sef;
    P.forEach(p => (vals[p.id][j] = r.v[p.id]));
    mort.total[j] = r.mort.total; r.mort.causes.forEach(c => (mort[c.id][j] = c.rr));
    r.alerts.forEach(a => { const k = a.id; if (!seen[k]) seen[k] = { a, t: ix * DT, n: 0 }; seen[k].n++; });
  });
  return { idxs, vals, seen, mort, eeg };
}

/* ===== v67: nivel de evidencia por salida (escala A/B/C de la especificación científica del SFH, adoptada del contraste con GPT) =====
   A · contrastada: la curva del fármaco cae dentro de 2 veces de valores publicados no usados para calibrarla (val/lit.py;
       desflurano e isoflurano, contra la captación medida por Yasuda 1991 en val/test_cerebro.js).
   B · mecanismo exploratorio: estructura y dirección fundamentadas, magnitud sin contraste independiente.
   C · ilustración docente: índice sintético del modelo (/100 o % relativo), sin equivalente medible directo.
   val/test_v67.js comprueba que EVID_PK coincide con el resultado de la batería de literatura. */
const EVID_PK = {'paracetamol': 'A', 'ibuprofeno': 'A', 'aas': 'A', 'tramadol': 'A', 'morfina': 'A', 'buprenorfina': 'A', 'metadona': 'A', 'fentanilo': 'A', 'atorvastatina': 'A', 'enalapril': 'A', 'losartan': 'A', 'amlodipino': 'B', 'furosemida': 'A', 'bisoprolol': 'A', 'metoprolol': 'A', 'desipramina': 'A', 'valproato': 'A', 'noradrenalina': 'A', 'adrenalina': 'B', 'enoxaparina': 'A', 'heparina': 'A', 'dabigatran': 'A', 'apixaban': 'A', 'rivaroxaban': 'A', 'acenocumarol': 'A', 'metformina': 'A', 'insulina': 'B', 'levotiroxina': 'A', 'prednisona': 'A', 'hidrocortisona': 'A', 'kcl': 'B', 'mgso4': 'B', 'cagluc': 'B', 'amoxicilina': 'A', 'amoxiclav': 'A', 'ceftriaxona': 'A', 'azitromicina': 'A', 'tld': 'A', 'salbutamol': 'A', 'budesonida': 'A', 'omeprazol': 'A', 'ondansetron': 'A', 'midazolam': 'A', 'diazepam': 'A', 'propofol': 'A', 'sevoflurano': 'B', 'desflurano': 'A', 'isoflurano': 'A', 'dexmedetomidina': 'A', 'ketamina': 'B', 'sertralina': 'B', 'escitalopram': 'A', 'fluoxetina': 'A', 'amitriptilina': 'A', 'quetiapina': 'B', 'haloperidol': 'B', 'psilocibina': 'B', 'oxitocina': 'B', 'vancomicina': 'A', 'fenitoina': 'A', 'lamotrigina': 'A', 'gentamicina': 'A', 'amikacina': 'A', 'claritromicina': 'A', 'rifampicina': 'A', 'meropenem': 'A', 'piptazo': 'A', 'cefepime': 'A', 'digoxina': 'A', 'naloxona': 'A', 'flumazenil': 'A', 'atropina': 'A', 'pralidoxima': 'A', 'fisostigmina': 'B', 'nac': 'A', 'bicarbonato': 'B', 'azulmet': 'A', 'glibenclamida': 'A', 'glimepirida': 'A', 'pioglitazona': 'A', 'amilorida': 'A', 'trimetoprim': 'A', 'octreotida': 'A', 'succinilcolina': 'B', 'dantroleno': 'A', 'glucagon': 'A', 'vitk': 'A', 'protamina': 'B', 'idaruci': 'A', 'carbon': 'B', 'hidroxocob': 'A', 'carnitina': 'A'};
const EVID_C = new Set(['arr', 'anticoag', 'plt', 'bleed', 'cough', 'eva', 'anx', 'mood', 'analg', 'sero', 'seiz', 'atax', 'wd', 'oto', 'eps', 'percep', 'emerg', 'nausea', 'motil', 'mucosa', 'gsh', 'hgp', 'cort', 'metab', 'infl', 'lymph', 'histR', 'abx', 'antiv', 'tone', 'rigid', 'myo', 'tremor', 'uterus', 'sitepain', 'phleb', 'extrav', 'edema']);
const EVIDN = { A: 'A · contrastada con valores publicados', B: 'B · mecanismo exploratorio, magnitud sin contraste independiente', C: 'C · ilustración docente (índice sintético)' };
const evidPK = id => EVID_PK[id] || 'B';
const evidMon = id => EVID_C.has(id) ? 'C' : 'B';
if (typeof module !== 'undefined') module.exports = { EVID_PK, EVID_C, EVIDN, evidPK, evidMon, ageGrp, macOf, CONTINUO, fundirAlertas, goalSpec, goalWindows, tdmOmega, tdmPar, tdmNom, etaFromEta, eegAt, EEG_F, ecgAt, ECG_FS, ECG_SEG, CAUSESC, MUSK, RENK, KIPHI, concNM, HEPK, SHUNT, CSRC, hepToxDrives, prognosticScales, SCSRC, enzymeActivity, PH, GSHL, obClass, ptbKp, bodyComp, BUILD, ffmJ, setKpMethod, kpSettings: () => ({ comp: TISCOMP, meth: KPMETHOD }), schKp, SCH_T, setTisComp, RRT_RAT, RRT_HUM, setCal, calFromJSON, CAL_DEMO, rassToSas, mortality, MCAUSE, MSRC, PREP, prepInfo, prepDefaults, ivEffects, rtOf, durOf, TRIM, DRUGS, DB, TG, P, PB, SYS, simulate, initCref, pdAt, pdSeries, pkAlerts, status, baseOf, DT, CONDS, CB, patientModel, baselineV, tissueLevels, healthyPt, AGES, rrKp, PHYS, TIS, pbpkOf, PAIN_LOC, ALLERGEN, CGROUPS };
