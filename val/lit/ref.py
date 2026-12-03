# Valores de referencia publicados (fuente abierta en esta sesión). dose = dosis de la referencia en unidades del simulador.
L = lambda s: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=' + s
REF = {
 'paracetamol': dict(cmax=(11.6, 1000), tmax=1.48, src='Raffa et al., Clin Drug Investig 2018 (1 g oral, 1.ª dosis)', url='https://doi.org/10.1007/s40261-017-0610-4'),
 'ibuprofeno': dict(cmax=(32.9, 400), tmax=1.82, src='Bramlage y Goldis, BMC Pharmacol 2008 (400 mg, Nurofen)', url='https://doi.org/10.1186/1471-2210-8-18'),
 'tramadol': dict(cmax=(308, 100), tmax=1.6, th=5.6, vss=(2.6, 2.9), src='Ficha FDA tramadol (100 mg dosis única)', url=L('a6cbd5de-8ae5-49e3-b89b-e35536b115d8')),
 'morfina': dict(th=(1.5, 4.5), vss=(1.0, 4.7), src='Ficha FDA morfina inyectable', url=L('1f53de80-efc8-4930-b3e3-fba0d026af05')),
 'fentanilo': dict(th=3.65, vss=4.0, src='Ficha FDA fentanilo citrato (t½ 219 min)', url=L('bfa8018a-4cbc-434b-e09e-782872b0340a')),
 'atorvastatina': dict(tmax=(1, 2), th=(7, 14), vss=5.44, src='Ficha FDA atorvastatina (Vd 381 L, t½ 14 h); Lennernäs, Clin Pharmacokinet 2003 (CL 625 mL/min, t½ ≈ 7 h)', url=L('6600f22e-d303-4fe3-8212-accd6fb06e62')),
 'enalapril': dict(tmax=(3, 4), th=11, src='Ficha FDA enalapril (enalaprilato: Tmax y t½ efectiva)', url=L('3fbc6cce-7ad5-49d5-9705-5f66ef92d544')),
 'losartan': dict(nota='Los tres números de la ficha no cierran entre sí en un modelo monocompartimental: con aclaramiento 600 mL/min (36 L/h) y Vd 34 L el t½ es 0,693·34/36 = 0,65 h, no las 2 h que informa la misma ficha, que corresponden a una fase terminal multiexponencial. El motor respeta aclaramiento y volumen publicados y por eso da 0,67 h.', cmax=(224, 50), auc=(442, 50), tmax=0.9, th=2.1, vss=0.49, src='Ficha FDA losartán (50 mg/día, sin acumulación)', url=L('a397502e-abe7-49cf-97c7-d53a616947eb')),
 'amlodipino': dict(tmax=(6, 12), src='Ficha FDA amlodipino', url=L('5af8493b-2b73-859c-e063-6394a90a4620')),
 'furosemida': dict(th=2, src='Ficha FDA furosemida', url=L('dba00759-87b4-4ecf-998e-ba03ed3d2f1a')),
 'bisoprolol': dict(cmax=(16, 5), tmax=(2, 4), th=(9, 12), src='Ficha FDA bisoprolol', url=L('df37d337-9978-0c31-e053-2a95a90a3258')),
 'noradrenalina': dict(css=(2258, 0.1), th=0.04, vss=0.126, src='Ficha FDA noradrenalina (CL 3,1 L/min → Css a 0,1 µg/kg/min en 70 kg)', url=L('109aa5e6-4e42-4131-97b0-f24d3a4cb4e8')),
 'enoxaparina': dict(cmax=(0.38, 40), tmax=(3, 5), th=4.5, vss=0.061, src='Ficha FDA enoxaparina (anti-Xa)', url=L('45a66675-b159-42b8-9f18-ff80f28e1503')),
 'apixaban': dict(tmax=(3, 4), th=12, vss=0.30, src='Ficha FDA apixabán (Vss 21 L)', url=L('a454cd24-0c6d-46e8-b1e4-197388606175')),
 'rivaroxaban': dict(tmax=(2, 4), th=(5, 9), vss=0.71, src='Ficha FDA rivaroxabán (Vss 50 L)', url=L('10db92f9-2300-4a80-836b-673e1ae91610')),
 'acenocumarol': dict(cmax=(187, 4), auc=(1707, 4), tmax=2.19, th=11.1, src='Sasso et al., Arzneimittelforschung 2012 (voluntarios chilenos, Neo-Sintrom 4 mg)', url='https://doi.org/10.1055/s-0032-1316290'),
 'metformina': dict(tmax=(1, 8), th=6.2, src='Ficha FDA metformina', url=L('d5228e81-9c86-4781-b984-20feaa2ae779')),
 'levotiroxina': dict(th=(144, 168), src='Ficha FDA levotiroxina (6–7 días)', url=L('4c903249-69e9-4168-a9d1-22e6c2c1eb22')),
 'amoxicilina': dict(cmax=(6.5, 500), tmax=(1, 2), th=1.02, src='Ficha FDA amoxicilina (500 mg: 5,5–7,5 mg/L)', url=L('4adc198e-39d8-4b3e-bfa4-278aaf4064ae')),
 'amoxiclav': dict(cmax=(13.8, 875), auc=(35.4, 875), th=1.02, src='Ficha FDA amoxicilina (875 mg)', url=L('4adc198e-39d8-4b3e-bfa4-278aaf4064ae')),
 'ceftriaxona': dict(cmax=(257, 2000), th=(5.8, 8.7), vss=(0.083, 0.19), src='Ficha FDA ceftriaxona (2 g EV en 30 min, C a 0,5 h)', url=L('ddbc3bf6-5bab-4851-ae5a-ef263cd8f255')),
 'azitromicina': dict(cmax=(0.5, 500), tmax=2.2, th=68, src='Ficha FDA azitromicina', url=L('94e17ae5-0871-67a0-e053-2995a90ae0ae')),
 'tld': dict(tmax=(1, 3), th=14, vss=0.25, src='Ficha FDA dolutegravir (Vd/F 17,4 L)', url=L('485bc9db-8665-9f5a-e063-6394a90a7921')),
 'ondansetron': dict(th=(3.1, 5.7), src='Ficha FDA ondansetrón', url=L('416be720-82e8-4a6d-8531-c1a29869daae')),
 'midazolam': dict(th=(1.8, 6.4), vss=(1.0, 3.1), src='Ficha FDA midazolam', url=L('d9305142-417d-4d8c-9a23-f9a1b6771cac')),
 'diazepam': dict(tmax=(1, 1.5), th=(20, 48), vss=(0.8, 1.0), src='Ficha FDA diazepam', url=L('ba953b22-f0cd-4be5-9e0e-178bded88727')),
 'dexmedetomidina': dict(css=(0.99, 0.5), th=2, vss=1.69, src='Ficha FDA dexmedetomidina (Css 0,67 a 0,33 y 1,37 a 0,70 µg/kg/h; interpolado a 0,5)', url=L('809e8f77-390f-4cc8-8c8a-4f67a249c9df')),
 'sertralina': dict(tmax=(4.5, 8.4), th=26, src='Ficha FDA sertralina', url=L('623b9672-b41e-4ec9-b2cc-f5bb383c39ba')),
 'escitalopram': dict(tmax=(3, 5), th=(27, 32), vss=12, src='Ficha FDA escitalopram; Rao, Clin Pharmacokinet 2007', url=L('2db02476-325f-ee47-a7e5-b5aed56c364c')),
 'fluoxetina': dict(cmax=(35, 40), tmax=(6, 8), th=(24, 72), src='Ficha FDA fluoxetina (40 mg: 15–55 ng/mL; t½ aguda 1–3 días)', url=L('a08dadff-f209-48dc-b597-6f085be13640')),
 # El 10 L/kg de la ficha FDA es Vd/F (ver VD_AP); el vss 2,8 declarado en el motor se fijó para conservar el t½, así que está en FIT_VSS.
 'quetiapina': dict(tmax=1.5, th=6, vss=10, src='Ficha FDA quetiapina', url=L('711f42c5-0719-46de-81fb-3d03801b9ed9')),
 'omeprazol': dict(cmax=(191, 20), th=(0.5, 1), src='Ficha FDA Prilosec (668 ng/mL por 1 mg/kg → 20 mg en 70 kg)', url=L('b6761f84-53ac-4745-a8c8-1e5427d7e179')),
 'vancomicina': dict(cmax=(63, 1000), auc=(219, 1000), th=(4, 6), vss=(0.3, 0.43), src='Ficha FDA vancomicina (1 g en 60 min: ≈ 63 mg/L al término; voluntarios sanos)', url=L('72e9c5e2-07cc-4a8b-ba64-b2e7619ea560')),
 'amitriptilina': dict(cmax=(17.69, 25), auc=(296.87, 25), src='Nam et al., Clin Ther 2015 (25 mg, voluntarios coreanos)', url='https://doi.org/10.1016/j.clinthera.2014.09.010'),
 'propofol': dict(css=((0.67, 1.45), 2), src='Ficha FDA Diprivan (CL 23–50 mL/kg/min → Css a 2 mg/kg/h)', url=L('e3105799-a4b6-f3f4-e6e2-b2b29bbdb538')),
 'budesonida': dict(cmax=((0.57, 0.77), 400), tmax=0.17, th=(2, 3), vss=3.0, src='Ficha FDA Pulmicort Flexhaler (0,6 nmol/L con 180 µg/día y 1,6 nmol/L con 360 µg c/12 h; Tmax ≈ 10 min; Vd 3 L/kg; t½ 2–3 h)', url=L('5d0c6c7e-2f53-4238-ab34-bd8cf49d8a66')),
 'haloperidol': dict(tmax=0.625, src='Miller et al., Pharmacotherapy 2008 (IM 2,5 mg, n = 4)', url='https://doi.org/10.1592/phco.28.7.875'),
 'azulmet': dict(auc=(0.730, 100), th=5.25, src='Peter et al., Eur J Clin Pharmacol 2000 (100 mg EV, sangre total: AUC 137 nmol·min/mL = 0,730 µg·h/mL; t½ terminal 5,25 h)', url='https://doi.org/10.1007/s002280000124'),
 'meropenem': dict(cmax=((39, 58), 1000), auc=(62.3, 1000), th=1.0, vss=0.25, src='Ficha FDA Merrem (1 g en 30 min: Cmax 49 mg/L, rango 39–58; AUC 62,3 mg·h/L; t½ ≈ 1 h; Vd ≈ 0,25 L/kg)', url='https://www.accessdata.fda.gov/drugsatfda_docs/Label/2008/050706s022lbl.pdf'),
 'cefepime': dict(cmax=(163.9, 2000), auc=(284.8, 2000), th=2.0, src='Ficha FDA Maxipime, tabla 1 (2 g en 30 min: Cmax 163,9 µg/mL, AUC 284,8 µg·h/mL, t½ 2,0 ± 0,3 h)', url='https://www.accessdata.fda.gov/drugsatfda_docs/label/2009/050679s032lbl.pdf'),
 'piptazo': dict(cmax=(298, 4000), auc=(322, 4000), th=0.84, src='Ficha FDA Zosyn (4,5 g en 30 min: piperacilina Cmax 298 µg/mL, AUC 322 µg·h/mL, t½ 0,84 h)', url='https://webarchive.library.unt.edu/eot2008/20081028094336/http:/www.fda.gov/MEDWATCH/SAFETY/2008/Apr_PI/Zosyn_Galaxy_PI.pdf'),
 'lamotrigina': dict(tmax=(1.4, 4.8), th=(11.6, 61.6), vss=(0.9, 1.3), src='Ficha FDA lamotrigina, tabla 14 (dosis repetidas en voluntarios sanos: Tmax 1,7 h, t½ 25,4 h con rango 11,6–61,6; Vd/F 0,9–1,3 L/kg)', url='https://ndclist.com/ndc/33261-648/label'),
 # 1.0.0-rc.1 (1 dic 2026): fichas sin fuente, primera tanda, desde la ficha técnica de la FDA (DailyMed, vía openFDA)
 'digoxina': dict(th=(36, 48), vss=(6.8, 7.1), src='Ficha FDA digoxina 12.3 (t½ 1,5–2 días; Vd 475–500 L)', url=L('98d2ad5b-9ffa-4456-9a01-567636c3a4d2')),
 'dabigatran': dict(tmax=1.0, th=(12, 17), vss=(0.71, 1.0), src='Ficha FDA dabigatrán 12.3 (Cmax a la 1 h en ayunas; Vd 50–70 L; t½ 12–17 h)', url=L('e7eff2fc-3fac-4ad5-985b-2b8cc28eb84a')),
 'rifampicina': dict(cmax=(7, 600), th=3.35, src='Ficha FDA rifampicina (600 mg oral: Cmax media 7 μg/mL, rango 4–32; t½ 3,35 ± 0,66 h dosis única)', url=L('50f706f9-5003-4e15-bece-85b6213b1f5c')),
 'claritromicina': dict(th=(3, 4), src='Ficha FDA claritromicina 12.3 (t½ 3–4 h)', url=L('1d328f5d-73c1-4df7-a3df-71d0e0221181')),
 'gentamicina': dict(cmax=(20, 350), src='Ficha FDA gentamicina (pico hasta 4 μg/mL por cada mg/kg; 350 mg = 5 mg/kg en 70 kg)', url=L('84f6eb1c-a287-489a-8c3e-aa5954cf1992')),
 'glimepirida': dict(vss=0.113, src='Ficha FDA glimepirida 12.3 (Vd 8,8 L, 113 mL/kg; CL 47,8 mL/min)', url=L('2794f86b-d521-414b-8154-5dd1e2519653')),
 'pioglitazona': dict(tmax=(0.5, 2), src='Ficha FDA pioglitazona 12.3 (Tmax dentro de 2 h en ayunas)', url=L('04577c39-a9c0-4c66-a775-4c79e2c3dea5')),
 # ketamina: la ficha simula infusión continua, sin fase terminal que medir; el t½ beta de 2,5 h (ficha FDA) coincide con su parámetro
 'ketamina': dict(th=2.5, src='Ficha FDA ketamina 12.3 (fase beta: t½ 2,5 h)', url=L('64a483f2-eb08-4993-84ce-9d8ddc757f2c')),
 'amikacina': dict(cmax=(76, 1050), src='Ficha FDA Arikayce 12.3 (amikacina EV 15 mg/kg una vez al día en adultos sanos: Cmax media ≈ 76 μg/mL, AUC0-24 154)', url=L('499ab990-2b21-474f-aaba-d86388965f40')),
 'glibenclamida': dict(tmax=4, th=10, src='Ficha FDA gliburida (pico a las ≈ 4 h; t½ terminal ≈ 10 h, eliminación bifásica)', url=L('7e661288-2d24-4403-86a1-754afa1d04ff')),
 'amilorida': dict(tmax=(3, 4), th=(6, 9), src='Ficha FDA amilorida (pico plasmático a las 3–4 h; t½ 6–9 h)', url=L('5eedadbd-9be9-b920-e063-6394a90afa68')),
 'trimetoprim': dict(cmax=(1.0, 100), tmax=(1, 4), th=(8, 10), src='Ficha FDA trimetoprim (100 mg oral: Cmax ≈ 1,0 μg/mL a las 1–4 h; t½ 8–10 h)', url=L('e53ccf1b-315f-4454-824e-f69769908597')),
 'fenitoina': dict(th=(7, 42), src='Ficha FDA fenitoína (oral, t½ media 22 h, dosis-dependiente)', url=L('46d5c0d1-a97b-46d9-8cf4-994780673337')),
 # 1.0.0-rc.1 (1 dic 2026): segunda tanda, fichas técnicas EMA/MHRA (eMC, sección 5.2) y FDA (DailyMed/Drugs@FDA)
 'metadona': dict(th=(15, 40), src='SmPC Reino Unido metadona inyectable 5.2 (t½ 15–40 h)', url='https://www.medicines.org.uk/emc/product/3578/smpc'),
 'buprenorfina': dict(th=(1.2, 7.2), vss=6.14, src='Ficha FDA Buprenex (0,3 mg EV posoperatorio: t½ 1,2–7,2 h, media 2,2); ficha FDA Butrans 12.3 (Vd EV ≈ 430 L)', url='https://www.accessdata.fda.gov/drugsatfda_docs/label/2022/018401s026lbl.pdf'),
 'octreotida': dict(tmax=(0.1, 0.5), th=1.67, vss=0.27, src='SmPC Reino Unido octreotida 5.2 (s.c.: pico antes de 30 min; Vd 0,27 L/kg; CL 160 mL/min; t½ 100 min)', url='https://www.medicines.org.uk/emc/product/13627/smpc'),
 'dantroleno': dict(nota='El volumen del motor (0,37 L/kg) es la mitad del publicado (49,2 L = 0,70 L/kg) porque los dos números de la ficha no son compatibles en plasma: con 0,70 L/kg la Cmax simulada sube a 8,3 mg/L frente a los 4,2 µg/mL que la ficha midió en sangre total, matriz que diluye un fármaco que no entra al glóbulo rojo. Con 0,37 L/kg el modelo reproduce la Cmax y deja el volumen 1,9 veces bajo el publicado.', th=(9, 11), vss=0.70, src='SmPC Reino Unido Agilus 5.2 (Vd 49,2 L tras 120 mg EV; t½ 9–11 h; Cmax en sangre total 4,2 µg/mL tras 2,4 mg/kg)', url='https://www.medicines.org.uk/emc/product/15912/smpc'),
 'hidrocortisona': dict(nota='El Vss del motor (0,9 L/kg) queda 1,7 veces sobre el Vdss publicado porque la unión de la hidrocortisona a la transcortina es saturable: la ficha mide 20,7–37,5 L entre 5 y 40 mg, donde la transcortina todavía fija buena parte del fármaco, mientras el motor usa una unión fija. El valor del motor reproduce en cambio el peak de 10 minutos y el t½ de la misma tabla.', cmax=(185.4, 40), th=(1.3, 1.9), vss=(0.30, 0.54), src='SmPC Reino Unido hidrocortisona 100 mg inyectable 5.2, tabla 2 (5–40 mg EV: pico a 10 min 1854 ng/mL con 40 mg; Vdss 20,7–37,5 L; t½ 1,3–1,9 h; no lineal)', url='https://www.medicines.org.uk/emc/product/14379/smpc'),
 'metoprolol': dict(th=(3, 4), vss=(3.2, 5.6), src='Ficha FDA metoprolol tartrato 12.3 (F ≈ 50 % por primer paso saturable; Vd 3,2–5,6 L/kg; unión 10 %; t½ 3–4 h, 7–9 h en metabolizador lento de CYP2D6)', url=L('00de1f16-f979-4dbf-aa60-246ffac8d410'),
  nota='El t½ simulado queda sobre el rango porque los tres números publicados no cierran en un modelo de hígado bien agitado: con Vd 4 L/kg y t½ 3,5 h el aclaramiento es 55 L/h, dos tercios del flujo hepático, lo que da una extracción de 0,67 y una biodisponibilidad cercana a 0,3, no al 50 % que informa la misma ficha. La ficha lo explica: el primer paso es saturable.'),
 'desipramina': dict(th=(21, 31), vss=24, src='Abernethy, Greenblatt y Shader, J Pharmacol Exp Ther 1985, PMID 3965690 (50 mg orales: t½ 21,2 h en varones jóvenes y 30,8 h en el adulto mayor); volumen y aclaramiento de consenso del apéndice farmacocinético clásico', url='https://pubmed.ncbi.nlm.nih.gov/3965690/'),
 'valproato': dict(th=(9, 16), vss=0.157, src='Ficha FDA ácido valproico 12.3 (aclaramiento 0,56 L/h/1,73 m² y volumen 11 L/1,73 m² para el valproato total; t½ terminal 9–16 h en monoterapia; β-oxidación mitocondrial > 40 % de la dosis)', url=L('453444b6-1f50-49de-ab3c-1e429c83bffa')),
 'insulina': dict(tmax=(1.5, 2.5), th=(2, 5), src='SmPC Reino Unido Actrapid 5.2 (s.c.: Cmax a 1,5–2,5 h; t½ aparente 2–5 h, limitada por la absorción)', url='https://www.medicines.org.uk/emc/product/3849/smpc'),
 'succinilcolina': dict(th=(0.00325, 0.0046), vss=(0.0056, 0.0164), src='SmPC Reino Unido suxametonio 5.2 (1 y 2 mg/kg: t½ 16,6 y 11,7 s; Vd 16,4 y 5,6 mL/kg; DE muy amplias)', url='https://www.medicines.org.uk/emc/product/5189/smpc'),
 'salbutamol': dict(th=(4, 6), src='SmPC Reino Unido Ventolin Evohaler 5.2 (t½ EV 4–6 h)', url='https://www.medicines.org.uk/emc/product/850/smpc'),
 # prednisona: se contrasta la prednisolona, que es la fracción activa medida por la ficha del simulador
 'prednisona': dict(tmax=(1, 3), th=3, src='SmPC Reino Unido prednisolona comprimidos 5.2 (pico a 1–3 h; t½ plasmática ≈ 3 h)', url='https://www.medicines.org.uk/emc/product/14314/smpc'),
 'naloxona': dict(th=(1, 1.5), vss=2.0, src='SmPC Reino Unido naloxona 400 µg/mL 5.2 (Vss ≈ 2 L/kg; t½ 1–1,5 h; CL 22 mL/min/kg)', url='https://www.medicines.org.uk/emc/product/8967/smpc'),
 'flumazenil': dict(th=(0.67, 1.33), vss=(0.9, 1.1), src='SmPC Reino Unido flumazenil 5.2 (Vss 0,9–1,1 L/kg; t½ 40–80 min)', url='https://www.medicines.org.uk/emc/product/6300/smpc'),
 'atropina': dict(th=(2, 5), src='SmPC Reino Unido atropina 1 mg/mL 5.2 (t½ 2–5 h)', url='https://www.medicines.org.uk/emc/product/3587/smpc'),
 'pralidoxima': dict(th=(1.23, 3.0), src='Ficha FDA Protopam (t½ aparente 74–77 min; ≈ 3 h tras 1 g IM) y DuoDote (107–153 min)', url=L('2741d8fd-51c2-46be-880b-99f2b20a6137')),
 'nac': dict(th=5.6, vss=0.47, src='Ficha FDA Acetadote 12.3 (Vdss 0,47 L/kg; t½ terminal 5,6 h)', url=L('472f158a-5ab9-4308-8e49-1116e6ea3d39')),
 'glucagon': dict(th=(0.05, 0.1), src='SmPC Reino Unido GlucaGen 5.2 (t½ en sangre 3–6 min; CL ≈ 10 mL/kg/min)', url='https://www.medicines.org.uk/emc/product/1289/smpc'),
 'vitk': dict(th=(1.5, 3), src='SmPC Reino Unido Konakion MM 5.2 (t½ plasmática 1,5–3 h)', url='https://www.medicines.org.uk/emc/product/9755/smpc'),
 'idaruci': dict(th=10.3, vss=0.127, src='SmPC Praxbind 5.2 (5 g EV: Vdss 8,9 L; CL 47 mL/min; t½ inicial 47 min y terminal 10,3 h)', url='https://www.medicines.org.uk/emc/product/5073/smpc'),
 'hidroxocob': dict(th=(26, 31), src='SmPC Cyanokit 5.2 (5–10 g EV: t½ de cobalaminas totales 26–31 h)', url='https://www.medicines.org.uk/emc/product/4786/smpc'),
 'carnitina': dict(th=17.4, src='Ficha FDA Carnitor inyectable (20 mg/kg EV: t½ terminal aparente 17,4 h; CL 4,00 L/h)', url=L('cf801cc4-775e-433d-9d32-e5d9a98981d3')),
 'oxitocina': dict(th=(0.017, 0.33), src='Ficha FDA Pitocin (t½ 1–6 min) y SmPC Reino Unido oxitocina 10 UI/mL (3–20 min)', url='https://www.medicines.org.uk/emc/product/1769/smpc'),
 'adrenalina': dict(th=(0.01, 0.083), src='Ficha FDA epinefrina 12.3 (t½ efectiva < 5 min; estado estacionario a los 10–15 min de infusión)', url=L('5725a519-3ad6-7e5e-e063-6394a90a111f')),
 'heparina': dict(th=(0.5, 2), vss=0.07, src='Ficha FDA heparina sódica 12.3 (Vd 0,07 L/kg; t½ 0,5–2 h, dosis-dependiente)', url='https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/019953s048lbl.pdf'),
 'aas': dict(th=(0.33, 1.0), src='Ficha FDA Durlaza 12.3 (t½ plasmática del ácido acetilsalicílico 20–60 min)', url=L('4c2a1403-3862-1efd-0a91-444989222b37')),
}
DDI = [
 dict(label='Sertralina 50 mg/día × 10 días → desipramina 50 mg/día', key='Sertralina → desipramina', obs=1.37, src='Alderman, Preskorn, Greenblatt et al., J Clin Psychopharmacol 1997;17:284–291 (24 varones sanos metabolizadores extensivos, cruzado: AUC₂₄ de desipramina 611 → 838 ng·h/mL)', url='https://doi.org/10.1097/00004714-199708000-00008', nota='En el mismo estudio la paroxetina 20 mg subió el AUC un 421 %, lo que fija el orden de potencia inhibitoria entre los ISRS.'),
 dict(label='Escitalopram 20 mg/día × 21 días → desipramina 50 mg', key='Escitalopram → desipramina', obs=2.0, src='Ficha FDA escitalopram, tabla 6', url=L('ba60c357-8e61-4a3d-b1dc-25602dbbfc2a'), nota='Cmax +40 % y AUC +100 % de la desipramina.'),
 dict(label='Fluoxetina 20 mg/día → desipramina', key='Fluoxetina → desipramina', obs=4.5, src='Ficha FDA fluoxetina 7.7', url=L('77d5c10a-0cfc-4b89-942c-0fb5c67ae409'), nota='La ficha informa un aumento de más de 2 a 10 veces de los niveles estables de imipramina y desipramina; 4,5 es el centro geométrico de ese rango.'),

 dict(label='Omeprazol 30 mg/día → escitalopram 20 mg', key='Omeprazol → escitalopram', obs=1.51, src='Rao, Clin Pharmacokinet 2007', url='https://doi.org/10.2165/00003088-200746040-00002', nota='AUC +51 %. Usado para ajustar la inhibición dependiente del tiempo del omeprazol (calibración).', cal=True),
 dict(label='Fenitoína o carbamazepina crónica → midazolam oral 15 mg', key='Fenitoína crónica → midazolam oral', obs=0.057, src='Backman et al., Epilepsia 1996', url='https://doi.org/10.1111/j.1528-1157.1996.tb00021.x', nota='AUC 5,7 % del control. Usado junto con la quetiapina para ajustar la inducción de CYP3A4 por fenitoína (calibración). La vía oral de midazolam usa Fg = 0,57 de Thummel 1996.', cal=True),
 dict(label='Fenitoína 100 mg c/8 h → quetiapina', key='Fenitoína crónica → quetiapina', obs=0.2, src='Ficha FDA quetiapina (clearance oral ×5)', url='https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=711f42c5-0719-46de-81fb-3d03801b9ed9', nota='Cociente de AUC ≈ 1/5. Calibración.', cal=True),
 dict(label='Omeprazol 40 mg/día × 7 días → diazepam', key='Omeprazol → diazepam', obs=22.4/10.1, src='Gugler y Jensen, Gastroenterology 1985', url='https://pubmed.ncbi.nlm.nih.gov/3932118/', nota='Clearance de diazepam 22,4 → 10,1 mL/kg·h (AUC ×2,22). No usado para ajustar: validación independiente.', cal=False),
 dict(label='Omeprazol 40 mg/día × 7 días → fenitoína', key='Omeprazol → fenitoína', obs=25.1/21.4, src='Gugler y Jensen, Gastroenterology 1985', url='https://pubmed.ncbi.nlm.nih.gov/3932118/', nota='Clearance de fenitoína 25,1 → 21,4 mL/kg·h (AUC ×1,17). Validación independiente.', cal=False),
]
# Métricas ajustadas contra su propia referencia: no cuentan como validación independiente en val/test_evidencia.py.
# octreotida (ka), buprenorfina (t½) e idarucizumab (Vd) se ajustaron a la ficha técnica en la v1.0.0-rc.1.
# La profundidad de la cadena de tránsito subcutánea de la insulina (ntr 2) se eligió para que el peak cayera en la
# ventana de la ficha, así que ni su Tmax ni su t½ aparente son métricas independientes: ambos dependen del mismo ntr.
FIT_TMAX = {'insulina', 'haloperidol', 'paracetamol','ibuprofeno','tramadol','amlodipino','bisoprolol','azitromicina','quetiapina','fluoxetina','sertralina','escitalopram','atorvastatina','amoxicilina','amoxiclav','diazepam','tld','octreotida'}
FIT_TH = {'quetiapina','sertralina','buprenorfina','insulina'}
FIT_AUC = {'amoxicilina','amoxiclav'}
FIT_VSS = {'idaruci', 'quetiapina'}
# Volúmenes publicados que son aparentes (Vd/F) y no volúmenes verdaderos: la comparación correcta es contra Vss/F del
# modelo, no contra su Vss. La ficha FDA de quetiapina informa 10 L/kg sin biodisponibilidad absoluta establecida, así que
# ese número lleva el 1/F dentro. Los demás volúmenes de REF son Vss verdaderos (medidos con dosis EV) y no se dividen.
VD_AP = {'quetiapina'}
CALIBRATED = {'psilocibina': 'Ka calibrado contra los datos de psilocina usados al construir el modelo: no es validación independiente.'}
