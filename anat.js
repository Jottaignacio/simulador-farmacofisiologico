'use strict';
/* =====================================================================================
   anat.js — vista anatómica por capas (v65). Va en un archivo aparte del motor y de la
   interfaz: es presentación, no cálculo, y así se revisa y se cambia sin tocar el motor.
   Se carga ANTES del script principal, de modo que sus constantes y funciones ya existen
   cuando la interfaz arranca.
   ===================================================================================== */
/* v65. Vista anatómica por capas: dos proyecciones del mismo cuerpo (anterior y posterior) y cuatro regiones de
   acercamiento. La proyección posterior existe porque hay órganos que solo se entienden desde atrás —el riñón es
   retroperitoneal y la médula va por el canal vertebral—, y el acercamiento existe porque a tamaño de cuerpo entero
   el detalle de un órgano no se ve. Las dos figuras llevan los mismos identificadores de capa y los mismos
   `data-o`, así que el coloreado por impacto, la distribución tisular y el inspector funcionan igual en ambas. */
const VIEWS = [['ant', 'Anterior'], ['post', 'Posterior'], ['atlas', 'Contornos BP3D']];
const REGIONS = {   // viewBox por región: [x, y, ancho, alto]
  all: [36, 8, 228, 606], cabeza: [112, 10, 76, 108], torax: [84, 116, 132, 132],
  abdomen: [92, 228, 116, 112], extrem: [36, 296, 228, 316]
};
const RGNAME = { all: 'Cuerpo completo', cabeza: 'Cabeza y cuello', torax: 'Tórax', abdomen: 'Abdomen y pelvis', extrem: 'Extremidades' };
/* Estructuras que el motor calcula, con la capa y la región donde se ven. Elegir una enciende su capa, acerca su
   región y abre su ficha: es la forma de pasar del nombre del compartimento al sitio del cuerpo donde está. */
const STRUCT = [
  ['Tejidos del modelo', [
    ['snc', 'Encéfalo', 'nerv', 'cabeza'], ['pulmones', 'Pulmones', 'org', 'torax'], ['corazon', 'Corazón', 'org', 'torax'],
    ['higado', 'Hígado', 'org', 'abdomen'], ['rinones', 'Riñones y vías urinarias', 'org', 'abdomen'],
    ['intestino', 'Intestino y bazo (lecho esplácnico)', 'org', 'abdomen'], ['musculo', 'Músculo', 'musc', 'extrem'],
    ['hueso', 'Hueso', 'bone', 'extrem'], ['piel', 'Piel', 'skin', 'all'], ['grasa', 'Tejido adiposo', 'skin', 'abdomen'],
    ['resto', 'Resto de tejidos', 'skin', 'all']]],
  ['Otras estructuras', [
    ['vasos', 'Vasos y sangre', 'vasc', 'all'], ['tiroides', 'Tiroides', 'org', 'cabeza'], ['estomago', 'Estómago', 'org', 'abdomen'],
    ['pancreas', 'Páncreas', 'org', 'abdomen'], ['linfa', 'Tejido linfoide', 'lymph', 'torax'], ['utero', 'Útero', 'org', 'abdomen'],
    ['acceso', 'Accesos vasculares', 'acc', 'all']]]
];
const STRUCTI = {}; STRUCT.forEach(([, l]) => l.forEach(([id, n, ly, rg]) => { STRUCTI[id] = { n, ly, rg }; }));
const PAIN_POST = { cabeza: [[150, 34]], torax: [[150, 180]], abdomen: [[150, 272]], lumbar: [[132, 258], [168, 258]], msup: [[66, 236], [234, 236]], minf: [[124, 420], [176, 420]], artic: [[123, 456], [177, 456], [52, 328], [248, 328]], general: [[150, 34], [150, 180], [150, 262], [70, 220], [230, 220], [124, 420], [176, 420]] };
const DIST_POST = { snc: [[150, 44]], pulmones: [[126, 182], [174, 182]], corazon: [[156, 198]], higado: [[124, 240]], rinones: [[116, 271], [184, 268]], estomago: [[172, 246]], intestino: [[150, 288]], musculo: [[122, 390], [80, 200]], vasos: [[150, 250], [124, 520]], utero: [[150, 306]], grasa: [[108, 300], [192, 300]], lumen: [[150, 288]] };
/* v65. PROYECCIÓN POSTERIOR. Mismo cuerpo visto por detrás, con los mismos identificadores de capa y los mismos
   `data-o` que la anterior, para que el motor pinte igual en las dos. Lo que se gana de espaldas: el riñón aparece
   donde de verdad está (retroperitoneal, lo primero que se alcanza por detrás), la columna y la médula se ven
   completas en su canal, y los grupos musculares que más masa aportan al volumen de distribución —dorsal ancho,
   glúteo, isquiotibiales, gemelos— se ven por su cara real. El contorno del cuerpo es el mismo trazo que la vista
   anterior: de pie y en simetría, la silueta coincide; lo que cambia es todo lo de dentro. */
function bodyPost(H) {
  const { two, sh, shE, vert, ribs, boneD, SIL, HEAD, EAR, O } = H;
  const MP = {   // músculos de la espalda (medio cuerpo: x = distancia a la línea media)
    trapS: 'M2,104 C16,108 34,120 48,138 C36,147 20,150 4,149 C3,136 2,118 2,104 Z',
    trapI: 'M3,151 C14,157 24,169 28,184 C17,188 7,185 3,179 Z',
    deltP: 'M50,136 C64,138 75,150 75,166 C67,174 55,170 49,157 C49,147 49,140 50,136 Z',
    lat: 'M5,160 C21,168 36,180 44,194 C41,212 30,228 12,238 C8,216 5,188 5,160 Z',
    tri: 'M58,166 C70,172 77,190 79,214 C73,222 64,218 60,206 C57,190 56,176 58,166 Z',
    ext: 'M80,223 C86,241 90,269 94,301 C90,307 84,305 80,293 C76,267 76,241 80,223 Z',
    glut: 'M4,292 C20,289 36,297 43,313 C42,332 30,346 13,345 C7,332 4,310 4,292 Z',
    ham: 'M12,352 C28,350 42,357 44,371 C42,401 36,431 30,450 C20,450 13,440 13,418 C13,394 12,372 12,352 Z',
    gas: 'M15,474 C29,472 39,482 41,500 C41,524 35,548 29,562 C22,558 18,540 17,518 C16,502 15,486 15,474 Z'
  };
  const PO = {   // vísceras como se proyectan por detrás (coordenadas absolutas)
    pulmD: 'M146,138 C135,133 122,142 115,160 C108,179 106,204 108,226 C110,233 115,236 120,234 C129,230 140,227 146,224 Z',
    pulmI: 'M154,138 C165,133 178,142 185,160 C192,179 194,204 192,226 C190,233 185,236 180,234 C171,230 160,227 154,224 Z',
    hig: 'M105,235 C118,229 135,229 147,234 C143,245 128,251 112,251 C106,249 103,241 105,235 Z',
    baz: 'M191,237 C200,235 206,243 204,252 C202,259 195,261 190,257 C188,250 188,241 191,237 Z',
    est: 'M164,236 C176,230 190,234 192,246 C194,257 184,266 172,266 C165,266 160,262 158,258 Z',
    int: 'M126,290 C140,286 160,286 174,290 C178,297 174,306 165,309 C155,312 145,312 135,309 C126,306 122,297 126,290 Z',
    cbl: 'M132,50 C140,59 160,59 168,50 C168,62 161,70 150,70 C139,70 132,62 132,50 Z'
  };
  const AORT = 'M153,152 L153,266 C150,278 144,292 139,308 M153,266 C156,278 162,292 167,308 M153,262 L125,266 M153,258 L177,262 M139,308 C136,340 133,392 131,446 M167,308 C170,340 173,392 175,446';
  const CAVA = 'M147,266 L147,158 M147,266 C144,278 140,292 136,306 M147,266 C150,278 154,292 158,306';
  return `
  <g id="L-skin">
    <g filter="url(#soft)" fill="var(--skin)" stroke="var(--skin-line)" stroke-width="1.1" stroke-linejoin="round">
      ${two(SIL, d => `<path d="${d}"/>`)}
      ${two(EAR, d => `<path d="${d}"/>`)}
      ${two(HEAD, d => `<path d="${d}"/>`)}
    </g>
    ${two(SIL, (d, s) => `<path class="sh" d="${d}" fill="url(#${s < 0 ? 'skinL' : 'skinR'})"/>`)}
    ${two(HEAD, (d, s) => `<path class="sh" d="${d}" fill="url(#${s < 0 ? 'skinL' : 'skinR'})"/>`)}
    <g class="dt" stroke="var(--skin-line)" stroke-opacity=".9">
      <path d="M128,44 C138,36 162,36 172,44" stroke-opacity=".5"/>
      <path d="M150,124 L150,298" stroke-opacity=".5"/>
      ${two('M9,132 C11,180 11,240 9,292', d => `<path d="${d}" stroke-opacity=".35"/>`)}
      ${two('M20,138 C36,142 48,154 46,172', d => `<path d="${d}" stroke-opacity=".45"/>`)}
      ${two('M6,246 C18,252 32,252 44,246', d => `<path d="${d}" stroke-opacity=".3"/>`)}
      <path d="M150,318 L150,348" stroke-opacity=".55"/>
      ${two('M10,350 C24,357 40,353 48,342', d => `<path d="${d}" stroke-opacity=".5"/>`)}
      ${two('M84,236 C88,240 92,240 96,236', d => `<path d="${d}" stroke-opacity=".4"/>`)}
      ${two('M18,462 C24,468 32,468 38,462', d => `<path d="${d}" stroke-opacity=".45"/>`)}
      ${two('M26,562 C27,578 27,592 26,600', d => `<path d="${d}" stroke-opacity=".4"/>`)}
      ${two('M12,200 C13,230 12,258 10,290', d => `<path d="${d}" stroke-opacity=".25"/>`)}
    </g>
  </g>
  <g id="L-bone">
    <g fill="none" stroke="var(--bone)" stroke-linecap="round" stroke-linejoin="round" filter="url(#softer)">
      <g stroke-width="1.6">
        ${two('M-0.5,18 C13,18 23,29 23,46 C23,56 22,64 20,70 C18,80 12,90 5,93 L-0.5,94', d => `<path d="${d}"/>`)}
        ${two('M-0.5,62 C9,64 17,61 20,56', d => `<path d="${d}" stroke-opacity=".7"/>`)}
      </g>
      <g fill="var(--bone)" stroke="none">${vert(96, 126, 7, 8)}${vert(126, 232, 12, 11)}${vert(232, 284, 5, 15)}
        <path d="M141,285 L159,285 L155,312 L150,320 L145,312 Z"/>
        <path d="M147,320 L153,320 L151,330 L149,330 Z"/>
      </g>
      <g stroke-width="2.3">${ribs}</g>
      <g stroke-width="2.2">
        ${two('M14,128 C38,130 54,140 52,158 C50,174 34,187 20,181 C14,175 12,146 14,128 Z', d => `<path d="${d}"/>`)}
        ${two('M16,143 C30,145 44,149 52,153', d => `<path d="${d}" stroke-width="1.4" stroke-opacity=".8"/>`)}
      </g>
      <g stroke-width="2.6" fill="none">
        ${two('M9,286 C18,268 44,266 50,280 C52,292 45,304 35,310 C28,314 22,318 14,322 C8,324 4,322 2,317', d => `<path d="${d}"/>`)}
        ${two('M12,316 a5,3.4 0 1,0 10,0 a5,3.4 0 1,0 -10,0', d => `<path d="${d}" stroke-width="1.6"/>`)}
      </g>
      ${boneD.slice(1).map(([d, w]) => two(d, p => `<path d="${p}" stroke-width="${w}"/>`)).join('')}
      ${two('M36,306 a5.5,5.5 0 1,0 0.1,0 M64,136 a6,6 0 1,0 0.1,0 M27,451 a6,7 0 1,0 0.1,0', d => `<path d="${d}" fill="var(--bone)" stroke="none"/>`)}
    </g>
    <g class="sh" fill="none" stroke="url(#boneG)" stroke-linecap="round">${boneD.slice(1, 7).map(([d, w]) => two(d, p => `<path d="${p}" stroke-width="${w * 0.5}"/>`)).join('')}</g>
  </g>
  <g id="L-musc">
    <g class="org-g" data-o="musculo">
      ${['trapS', 'trapI', 'deltP', 'lat', 'tri', 'ext', 'glut', 'ham', 'gas'].map(k => two(MP[k], d => `<path class="org" data-o="musculo" d="${d}"/>`)).join('')}
    </g>
    <g class="sh">${['trapS', 'deltP', 'lat', 'tri', 'glut', 'ham', 'gas'].map(k => two(MP[k], (d, s) => sh(d, s < 0 ? 'shL' : 'shR'))).join('')}</g>
    <g class="dt">
      ${two('M6,118 C20,126 36,136 50,146 M6,132 C18,140 30,150 40,160', d => `<path d="${d}" stroke-opacity=".3"/>`)}
      ${two('M8,172 C22,182 34,196 42,208 M8,188 C20,198 30,210 36,222', d => `<path d="${d}" stroke-opacity=".3"/>`)}
      ${two('M10,306 C24,312 38,322 46,332 M8,322 C22,328 34,336 42,344', d => `<path d="${d}" stroke-opacity=".28"/>`)}
      ${two('M20,370 C22,400 24,428 26,448 M32,372 C32,402 30,428 28,448', d => `<path d="${d}" stroke-opacity=".28"/>`)}
      ${two('M24,486 C26,512 26,538 27,556', d => `<path d="${d}" stroke-opacity=".28"/>`)}
    </g>
  </g>
  <g id="L-vasc" stroke-linecap="round" stroke-linejoin="round">
    <path class="org vs art" data-o="vasos" stroke-width="2.4" d="${AORT}"><title>Aorta descendente, arterias renales, ilíacas y femorales vistas por detrás</title></path>
    <path class="org vs ven" data-o="vasos" stroke-width="2.4" d="${CAVA}"><title>Vena cava inferior e ilíacas</title></path>
    <g class="dt" stroke-opacity=".4" stroke-width=".9">
      ${two('M8,150 C14,170 16,200 16,230', d => `<path d="${d}" stroke="var(--art)"/>`)}
      ${two('M26,460 C26,500 25,540 26,572', d => `<path d="${d}" stroke="var(--ven)"/>`)}
    </g>
  </g>
  <g id="L-org">
    <!-- El corazón va primero: de espaldas queda tapado por los pulmones, que es lo que de verdad se ve. -->
    <g id="g-heart" opacity=".5">
      <path class="org" data-o="corazon" fill="var(--o-heart)" d="M148,184 C144,191 144,203 148,211 C153,219 161,221 167,217 C171,211 171,199 168,191 C165,184 157,181 151,183 Z"/>
    </g>
    <g id="g-lungs">
      <g filter="url(#softer)">
        <path class="org" data-o="pulmones" fill="var(--o-lung)" d="${PO.pulmD}"/>
        <path class="org" data-o="pulmones" fill="var(--o-lung)" d="${PO.pulmI}"/>
      </g>
      <g class="sh">${sh(PO.pulmD, 'shL')}${sh(PO.pulmI, 'shR')}</g>
      <path class="dt" d="M146,160 C136,166 128,178 124,196 M146,186 C136,192 130,204 128,220 M154,160 C164,166 172,178 176,196 M154,186 C164,192 170,204 172,220" stroke="var(--o-line)" stroke-opacity=".35"/>
    </g>
    <path class="dt" d="M103,236 C114,226 138,224 150,230 C162,224 186,226 197,236" stroke-opacity=".45" stroke-width="1.4"><title>Diafragma: por detrás llega más abajo, hasta la décima costilla</title></path>
    <!-- Tiroides y estómago quedan atenuados: por detrás están tapados por la columna y por las propias vísceras.
         El páncreas, en cambio, es retroperitoneal como el riñón y se dibuja en su plano, por delante de L1–L2. -->
    <path class="org" data-o="tiroides" fill="var(--o-thy)" opacity=".4" d="${O.tir}"><title>Tiroides (por detrás queda tapada por la columna cervical)</title></path>
    <g filter="url(#softer)" opacity=".75">
      <path class="org" data-o="estomago" fill="var(--o-gi)" opacity=".55" d="${PO.est}"><title>Estómago</title></path>
      <path class="org" data-o="higado" fill="var(--o-liver)" d="${PO.hig}"/>
      <path class="org" data-o="intestino" fill="var(--o-int)" d="${PO.baz}"><title>Bazo — el modelo lo agrupa con el lecho esplácnico (intestino y bazo)</title></path>
      <path class="org" data-o="intestino" fill="var(--o-int)" opacity=".6" d="${PO.int}"><title>Asas intestinales vistas a través de la pared posterior: quedan por delante del plano renal</title></path>
    </g>
    <!-- El riñón se dibuja por encima de todo lo demás porque por detrás es lo primero que se alcanza: es
         retroperitoneal, y de ahí que la vía de abordaje percutánea sea lumbar y no abdominal. -->
    <path class="org" data-o="pancreas" fill="var(--o-panc)" opacity=".85" d="${O.panc}"><title>Páncreas: retroperitoneal, por delante de L1–L2</title></path>
    ${sh(O.panc, 'shV')}
    <g filter="url(#softer)">
      <path class="org" data-o="rinones" fill="var(--o-kid)" d="${O.rinD}"/>
      <path class="org" data-o="rinones" fill="var(--o-kid)" d="${O.rinI}"/>
    </g>
    ${sh(O.rinD, 'shD')}${sh(O.rinI, 'shD')}
    <path class="dt" d="M114,256 C116,252 121,253 122,257 M186,253 C184,249 179,250 178,254" stroke-width="2.4" stroke-opacity=".5"><title>Glándulas suprarrenales</title></path>
    <g class="dt" stroke-opacity=".5" stroke-width=".8">
      <path d="M112,264 L119,268 M111,272 L119,273 M112,280 L119,278"/>
      <path d="M188,261 L181,265 M189,269 L181,270 M188,277 L181,275"/>
    </g>
    <path class="dt" d="M123,274 C128,282 132,294 137,306 M177,271 C172,279 168,293 163,305" stroke-opacity=".5" stroke-width="1.1"><title>Uréteres</title></path>
    <path class="org" data-o="utero" fill="var(--o-uter)" opacity=".7" d="${O.ut}"/>
    <ellipse class="org" data-o="rinones" fill="var(--o-blad)" stroke="var(--o-line)" opacity=".7" cx="150" cy="320" rx="9" ry="5.5"><title>Vejiga</title></ellipse>
  </g>
  <g id="L-nerv">
    <path fill="none" stroke="var(--o-snc)" stroke-width="2.6" stroke-linecap="round" d="M150,66 L150,268"><title>Médula espinal en el canal vertebral: termina en L1–L2 y sigue como cola de caballo</title></path>
    <path fill="none" stroke="var(--o-snc)" stroke-width="1.1" stroke-linecap="round" d="M150,268 C147,284 146,296 145,310 M150,268 C150,286 150,298 150,312 M150,268 C153,284 154,296 155,310"/>
    <g fill="none" stroke="var(--o-snc)" stroke-width=".9" stroke-opacity=".7" stroke-linecap="round">${[112, 124, 136, 148, 160, 172, 184, 196, 208, 220, 232, 244, 256].map(y => two(`M1,${y} C6,${y} 10,${y + 3} 14,${y + 6}`, d => `<path d="${d}"/>`)).join('')}</g>
    ${two('M12,312 C16,344 20,384 24,424 M24,430 C25,470 25,510 26,548', d => `<path fill="none" stroke="var(--o-snc)" stroke-width="1.4" stroke-opacity=".8" stroke-linecap="round" d="${d}"><title>Nervio ciático</title></path>`)}
    <g filter="url(#softer)"><path class="org" data-o="snc" fill="var(--o-snc)" d="${O.snc}"/></g>
    ${sh(O.snc, 'shD')}
    <g filter="url(#softer)"><path class="org" data-o="snc" fill="var(--o-snc)" d="${PO.cbl}"><title>Cerebelo: por detrás es lo que se ve bajo el occipital</title></path></g>
    ${sh(PO.cbl, 'shD')}
    <path class="dt" d="M150,21 L150,55" stroke-width="1.1" stroke-opacity=".6"><title>Cisura interhemisférica</title></path>
    <path class="dt" d="M150,52 L150,70 M138,56 C142,58 146,60 148,63 M162,56 C158,58 154,60 152,63" stroke-opacity=".4" stroke-width=".7"><title>Vermis y hemisferios cerebelosos</title></path>
  </g>
  <g id="L-lymph">
    <path fill="none" stroke="var(--o-lymph)" stroke-width="1.5" stroke-dasharray="3 3" d="M151,300 L151,160 C151,146 147,138 142,132"><title>Conducto torácico</title></path>
    ${[[144, 258], [156, 256], [145, 272], [155, 270], [146, 286], [154, 284], [96, 168], [204, 168], [142, 300], [158, 300]].map(([x, y]) => `<circle class="org" data-o="linfa" fill="var(--o-lymph)" cx="${x}" cy="${y}" r="3.2"><title>Cadena ganglionar paraaórtica y axilar</title></circle>`).join('')}
  </g>
  <path id="flow" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 7" d="${AORT}"/>
  <g id="L-dist"></g>
  <g id="L-acc">
    <g id="cat-vvp" class="cat"><circle class="org halo" data-o="acceso" cx="88" cy="300" r="8"/><path d="M80,308 L94,294" stroke="var(--o-acc)" stroke-width="2.4" stroke-linecap="round"/><title>Vía venosa periférica</title></g>
    <g id="cat-cvc" class="cat"><circle class="org halo" data-o="acceso" cx="166" cy="132" r="8"/><path d="M182,116 L166,132" stroke="var(--o-acc)" stroke-width="2.4" stroke-linecap="round"/><title>Catéter venoso central</title></g>
  </g>
  <g id="L-dis"></g>
  <g id="eyes" style="display:none"><circle id="pupL" cx="140" cy="60" r="1.6"/><circle id="pupR" cx="160" cy="60" r="1.6"/></g>
  `;
}
/* v65. Barra de la vista anatómica: proyección, región y estructura. La región mueve el viewBox con una
   transición corta (el viewBox no es animable por CSS, así que se interpola a mano), y respeta «reducir
   movimiento». Elegir una estructura enciende su capa, acerca su región y abre su ficha. */
function renderAnatBar() {
  const vb = $('#vbtns'); if (vb) vb.innerHTML = VIEWS.map(([k, n]) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${S.view === k}">${n}</button>`).join('');
  const rs = $('#rgnsel');
  if (rs && !rs.options.length) rs.innerHTML = Object.keys(REGIONS).map(k => `<option value="${k}">${RGNAME[k]}</option>`).join('');
  if (rs) rs.value = S.region;
  const st = $('#structsel');
  if (st && !st.options.length) st.innerHTML = '<option value="">— elegir estructura —</option>' +
    STRUCT.map(([g, l]) => `<optgroup label="${g}">` + l.map(([id, n]) => `<option value="${id}">${n}</option>`).join('') + '</optgroup>').join('');
  if (st) st.value = S.sel && STRUCTI[S.sel] ? S.sel : '';
  const b = $('#body');
  if (b) b.setAttribute('aria-label', `Figura anatómica ${S.view === 'post' ? 'posterior' : S.view === 'atlas' ? 'anterior del atlas BodyParts3D' : 'anterior'} por capas, ${RGNAME[S.region].toLowerCase()}, con los órganos coloreados según el impacto farmacológico`);
}
function setRegion(r, anim) {
  S.region = r; const svg = $('#body'); if (!svg) return;
  const to = REGIONS[r] || REGIONS.all, from = (svg.getAttribute('viewBox') || '36 8 228 606').split(/\s+/).map(Number);
  if (S.vbAnim) { cancelAnimationFrame(S.vbAnim); S.vbAnim = null; }
  const quieto = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
  if (anim === false || quieto || from.some(isNaN)) { svg.setAttribute('viewBox', to.join(' ')); renderAnatBar(); return; }
  const t0 = performance.now(), D = 320;
  const paso = () => {
    const k = Math.min(1, (performance.now() - t0) / D), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    svg.setAttribute('viewBox', to.map((v, i) => +(from[i] + (v - from[i]) * e).toFixed(2)).join(' '));
    S.vbAnim = k < 1 ? requestAnimationFrame(paso) : null;
  };
  S.vbAnim = requestAnimationFrame(paso);
  renderAnatBar();
}
function setView(v) {
  if (S.view === v) return;
  if (v === 'atlas' && !window.ATLAS) { cargarAtlas(() => { S.view = null; setView('atlas'); }); return; }
  S.view = v;
  $('#body').innerHTML = bodySVG(S.view === 'atlas' ? 'ant' : S.view);
  if (S.view === 'atlas') atlasSwap($('#body'));
  atlasCredito();
  $('#body').setAttribute('viewBox', (REGIONS[S.region] || REGIONS.all).join(' '));
  renderAnatBar(); renderBody();
}
// elegir una estructura del motor: enciende su capa, acerca su región y la deja seleccionada
function focusStruct(id) {
  const e = STRUCTI[id]; if (!e) return;
  S.sel = id;
  if (e.ly && !S.layers[e.ly]) { S.layers[e.ly] = 1; $('#layers').querySelectorAll('[data-l]').forEach(b => b.setAttribute('aria-pressed', !!S.layers[b.dataset.l])); }
  setRegion(e.rg || 'all');
  renderBody();
}

/* v66. Proyección «Atlas 3D»: la figura anterior con piel, esqueleto, músculos y vísceras reemplazados
   por contornos calculados desde las mallas de BodyParts3D (atlas.js, ~130 KB, se carga la primera vez
   que se elige). Comparte el sistema de coordenadas con la vista anterior, así que el dolor, la
   distribución, los accesos, los vasos y los nervios se dibujan igual. Lo que la colección no trae
   (bazo, vejiga, tiroides, útero, vesícula) queda con el dibujo esquemático y lo dice su ficha. */
function cargarAtlas(listo) {
  if (cargarAtlas.p) return; cargarAtlas.p = 1;
  const sc = document.createElement('script'); sc.src = 'atlas.js';
  sc.onload = () => { cargarAtlas.p = 0; listo(); };
  sc.onerror = () => { cargarAtlas.p = 0; const c = $('#atlascred'); if (c) c.textContent = 'No se pudo cargar el atlas (atlas.js).'; };
  document.head.appendChild(sc);
}
function atlasSwap(svg) {
  const A = window.ATLAS, NS = 'http://www.w3.org/2000/svg';
  const g = (id) => svg.querySelector('#' + id);
  const el = (tag, at, tit) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (tit) { const t = document.createElementNS(NS, 'title'); t.textContent = tit; e.appendChild(t); } return e; };
  const vaciar = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };
  // relieve: un degradado de luz cenital sobre cada volumen (idea tomada del atlas SFH v4) da lectura 3D sin tocar el color de impacto
  Object.assign(ORGBASE, { piel: '--skin', hueso: '--bone' });
  if (!svg.querySelector('#relief')) {
    const df = svg.querySelector('defs') || svg.insertBefore(el('defs', {}), svg.firstChild);
    df.insertAdjacentHTML('beforeend', '<linearGradient id="relief" x2=".85" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#fff6d7" stop-opacity=".5"/><stop offset=".38" stop-color="#fff" stop-opacity=".04"/><stop offset=".7" stop-color="#562d39" stop-opacity=".1"/><stop offset="1" stop-color="#301925" stop-opacity=".45"/></linearGradient>');
  }
  const relieve = (padre, d) => padre.appendChild(el('path', { d, fill: 'url(#relief)', 'pointer-events': 'none' }));
  // piel
  const sk = g('L-skin'); vaciar(sk);
  sk.appendChild(el('path', { 'class': 'org', 'data-o': 'piel', d: A.skin, fill: 'var(--skin)', stroke: 'var(--skin-line)', 'stroke-width': 1, 'stroke-linejoin': 'round', filter: 'url(#soft)' }, 'Piel (superficie corporal, BodyParts3D)'));
  relieve(sk, A.skin);
  // esqueleto: pieza por pieza
  const bo = g('L-bone'); vaciar(bo);
  const gb = el('g', { fill: 'var(--bone)', stroke: 'var(--skin-line)', 'stroke-width': .35, 'stroke-linejoin': 'round' });
  A.bone.forEach(b => gb.appendChild(el('path', { 'class': 'org', 'data-o': 'hueso', d: b.d }, b.t)));
  bo.appendChild(gb);
  // músculos superficiales del tronco y del muslo, cada lado por separado
  const mu = g('L-musc'); vaciar(mu);
  const gm = el('g', { 'class': 'org-g', 'data-o': 'musculo', 'fill-opacity': .88, stroke: 'var(--o-line)', 'stroke-width': .4 });
  A.musc.forEach(m => { gm.appendChild(el('path', { 'class': 'org', 'data-o': 'musculo', d: m.d }, m.t)); relieve(gm, m.d); });
  mu.appendChild(gm);
  // vísceras: se conservan las esquemáticas que la colección no trae
  const og = g('L-org');
  const quedan = [...og.querySelectorAll('.org')].filter(e => {
    const t = (e.querySelector('title') || {}).textContent || '';
    return e.dataset.o === 'tiroides' || e.dataset.o === 'utero' || /^Bazo|^Vejiga/.test(t);
  });
  quedan.forEach(e => { const t = e.querySelector('title') || e.appendChild(document.createElementNS(NS, 'title')); if (!/esquem/.test(t.textContent)) t.textContent = (t.textContent || e.dataset.o) + ' (dibujo esquemático: BodyParts3D no trae esta malla)'; });
  vaciar(og);
  const lungs = el('g', { id: 'g-lungs' }), heart = el('g', { id: 'g-heart' });
  A.org.filter(o => o.o !== 'snc').forEach(o => {
    const p = el('path', { 'class': 'org', 'data-o': o.o, fill: o.f, stroke: 'var(--o-line)', 'stroke-width': .5, d: o.d, 'fill-opacity': o.o === 'intestino' ? .92 : 1 }, o.t);
    const dst = o.o === 'pulmones' ? lungs : o.o === 'corazon' ? heart : og;
    dst.appendChild(p); if (o.o !== 'rinones' || !/Uréter/.test(o.t)) relieve(dst, o.d);
    if (o.o === 'pulmones' && !og.contains(lungs)) og.appendChild(lungs);
    if (o.o === 'corazon' && !og.contains(heart)) og.appendChild(heart);
  });
  quedan.forEach(e => og.insertBefore(e, og.firstChild));
  // encéfalo del atlas en la capa nerviosa, en lugar del esquemático
  const ne = g('L-nerv');
  ne.querySelectorAll('.org[data-o="snc"], .dt').forEach(e => { const p = e.parentNode; e.remove(); if (p !== ne && !p.childElementCount) p.remove(); });
  A.org.filter(o => o.o === 'snc').forEach(o => { ne.appendChild(el('path', { 'class': 'org', 'data-o': 'snc', fill: o.f, stroke: 'var(--o-line)', 'stroke-width': .5, d: o.d }, o.t)); relieve(ne, o.d); });
}
function atlasCredito() {
  let c = $('#atlascred');
  const b = $('#body'); if (!b) return;
  if (!c) { c = document.createElement('p'); c.id = 'atlascred'; c.className = 'hint'; c.style.cssText = 'margin:.2rem 0 0;font-size:.72rem;opacity:.75;text-align:center'; b.insertAdjacentElement('afterend', c); }
  c.hidden = S.view !== 'atlas';
  c.innerHTML = 'Atlas: <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/" target="_blank" rel="noopener">BodyParts3D</a>, © The Database Center for Life Science licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC Attribution 4.0 International</a>. Bazo, vejiga, tiroides y útero siguen esquemáticos.';
}

/* v67. El atlas corporal sobre láminas (atlas_corporal.js) pasa a ser la vista principal; se carga
   cuando la página terminó de iniciar el motor y la interfaz, sin tocar index.html. */
window.addEventListener('load', () => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'atlas_corporal.css'; document.head.appendChild(l);
  const s = document.createElement('script'); s.src = 'atlas_corporal.js'; document.body.appendChild(s);
});
