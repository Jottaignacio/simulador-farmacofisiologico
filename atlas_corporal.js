/* v67. Atlas corporal sobre láminas renderizadas de BodyParts3D (anterior, oblicua y posterior).
   Adaptado de SFH v4 (cuerpo.js). Cada lámina PNG codifica, por píxel: R = material (índice de
   laminas/indice.json), G = sombreado, B = profundidad, A = cobertura. Las capas se componen por
   profundidad, así que lo que está delante tapa a lo que está detrás.
   Tres modos: «Atlas corporal» (anatomía), «Mapa de efectos» (tiñe cada estructura con el impacto
   fisiológico PD o con el nivel tisular PK del motor) y «Esquema por capas» (la figura vectorial de
   siempre, con dolor, accesos, distribución animada y proyección posterior).
   El motor PK/PD no cambia: este módulo solo lee S, ORG, organImpact, tissueLevels y condOrgans. */
(async () => {
  const body = document.querySelector('#body');
  if (!body) return;
  const section = body.closest('section');
  const ph = section.querySelector('.ph');
  if (ph) { const h = ph.querySelector('h2'); if (h) h.textContent = 'Atlas corporal y vista por capas'; }
  const menu = document.createElement('div');
  menu.className = 'atlas-mode'; menu.setAttribute('role', 'group'); menu.setAttribute('aria-label', 'Modo de la vista anatómica');
  menu.innerHTML = '<button type="button" data-m="atlas" aria-pressed="true">Atlas corporal</button><button type="button" data-m="map" aria-pressed="false">Mapa de efectos PK/PD</button><button type="button" data-m="svg" aria-pressed="false">Esquema por capas</button>';
  ph.after(menu);
  const panel = document.createElement('div');
  panel.className = 'human-atlas';
  panel.innerHTML = `
    <div class="atlas-view"><div class="atlas-orientation"></div><canvas width="546" height="1320" aria-label="Atlas corporal interactivo: toque una estructura"></canvas><span class="atlas-readout" role="status">Cargando anatomía…</span></div>
    <div class="atlas-tools">
      <label>Vista<select name="view"><option value="anterior">Anterior</option><option value="oblicua">Oblicua anterior</option><option value="posterior">Posterior</option></select></label>
      <label>Región<select name="zone"><option value="full">Cuerpo completo</option><option value="head">Cabeza y cuello</option><option value="chest">Tórax</option><option value="abdomen">Abdomen y pelvis</option><option value="legs">Extremidades inferiores</option></select></label>
      <label>Composición<select name="preset"><option value="cut">Ventana visceral</option><option value="surface">Superficie corporal</option><option value="muscles">Plano muscular</option><option value="bones">Plano óseo</option><option value="vessels">Vasos y órganos</option><option value="custom" disabled>Personalizada</option></select></label>
      <fieldset><legend>Capas visibles</legend></fieldset>
      <label>Identificar estructura<select name="structure"><option value="">Seleccionar…</option></select></label>
      <div class="effect-controls" hidden>
        <label>Señal del mapa<select name="signal"><option value="pd">Impacto fisiológico (PD)</option><option value="pk">Distribución tisular (PK)</option></select></label>
        <p class="signal-key"></p><output class="signal-time"></output><div class="signal-values"></div>
      </div>
      <div class="atlas-selection" aria-live="polite">Selecciona una estructura en la figura o en la lista.</div>
      <details><summary>Fuente y alcance</summary><p>Láminas con iluminación y profundidad calculadas desde las mallas de BodyParts3D 4.0; figura de referencia adulta masculina. El mapa de efectos colorea solo los compartimentos que tienen malla; útero, tiroides, tejido linfático, grasa, accesos y «resto de tejidos» aparecen en la lista como «sin malla» y siguen visibles en el esquema por capas. El bazo comparte el compartimento PBPK del intestino.</p><p>BodyParts3D, © The Database Center for Life Science licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC Attribution 4.0 International</a>. Láminas adaptadas (proyección, sombreado y codificación por material). <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html" target="_blank" rel="noopener">Fuente de las mallas</a>.</p></details>
    </div>`;
  menu.after(panel);
  const btn = m => menu.querySelector('[data-m=' + m + ']');
  const control = name => panel.querySelector('[name="' + name + '"]');
  const view = control('view'), zone = control('zone'), preset = control('preset'), structure = control('structure'), signal = control('signal');
  const field = panel.querySelector('fieldset'), readout = panel.querySelector('.atlas-readout'), info = panel.querySelector('.atlas-selection'), canvas = panel.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const layers = { skin: 'Piel', muscle: 'Músculos', bone: 'Esqueleto', organ: 'Vísceras', neural: 'Encéfalo y médula', vessel: 'Arterias y venas' };
  const choices = { cut: ['skin', 'organ', 'neural', 'vessel'], surface: ['skin'], muscles: ['muscle', 'bone'], bones: ['bone'], vessels: ['vessel', 'organ', 'neural'] };
  const crops = { full: [0, 0, 546, 1320], head: [177, 0, 192, 260], chest: [128, 245, 290, 334], abdomen: [146, 506, 254, 275], legs: [95, 730, 356, 590] };
  const plates = new Map(), inputs = {}, w = 546, h = 1320;
  const buffer = document.createElement('canvas'); buffer.width = w; buffer.height = h;
  const graphics = buffer.getContext('2d', { willReadFrequently: true });
  let hit = new Uint8Array(w * h), materials, colors, selected = 0, revision = 0, modo = 'atlas', paths = [];
  // el selector de fármaco de la distribución viaja entre el esquema y el mapa PK
  const drugControl = section.querySelector('.distbar'), drugHome = drugControl ? [drugControl.parentNode, drugControl.nextSibling] : null;
  const drugHint = drugControl && drugControl.querySelector('.hint');

  function setMode(m) {
    modo = m;
    const atlas = m !== 'svg';
    section.classList.toggle('atlas-active', atlas);
    section.classList.toggle('effects-active', m === 'map');
    panel.hidden = !atlas;
    panel.querySelector('.effect-controls').hidden = m !== 'map';
    ['atlas', 'map', 'svg'].forEach(k => btn(k).setAttribute('aria-pressed', String(k === m)));
    for (const o of structure.options) if (o.value.startsWith('extra:')) o.hidden = m !== 'map';
    if (drugControl) {
      if (m === 'map') { panel.querySelector('.signal-key').before(drugControl); if (drugHint) drugHint.hidden = true; }
      else if (drugHome && drugControl.parentNode !== drugHome[0]) { drugHome[0].insertBefore(drugControl, drugHome[1]); if (drugHint) drugHint.hidden = false; }
    }
    if (m === 'svg' && typeof renderBody === 'function') renderBody();
    if (materials && atlas) display();
    try { localStorage.setItem('sfh.atlas.modo', m); } catch (e) { }
  }
  menu.onclick = e => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); };

  function cacheRegions() {
    paths = materials.map(() => new Path2D());
    for (let y = 0; y < h; y++) for (let x = 0; x < w;) {
      const start = x, id = hit[y * w + x++];
      while (x < w && hit[y * w + x] === id) x++;
      if (id) paths[id].rect(start, y, x - start, 1);
    }
  }
  function paintEffects(x, y) {
    if (!S.cur) return;
    const pk = signal.value === 'pk';
    if (drugControl) drugControl.hidden = !pk;
    const impact = pk ? {} : organImpact(S.cur.v).imp;
    const levels = pk && S.sim ? tissueLevels(S.sim, idxNow()) : {};
    const summary = [], tint = pk ? '#0062bb' : '#c3293d';
    ctx.save(); ctx.translate(-x, -y); ctx.fillStyle = tint;
    for (const [key, name] of Object.entries(ORG)) {
      const entries = (levels[key] || []).filter(e => S.dist === 'all' || String(S.reg[e.di].uid) === String(S.dist));
      const strength = pk ? Math.max(0, ...entries.map(e => e.l)) : (impact[key] || 0);
      if (strength <= 0) continue;
      const percent = Math.round(100 * strength), conMalla = materials.some(m => m && m.organ === key);
      if (percent || key === S.sel) summary.push({ key, name, percent, conMalla });
      ctx.globalAlpha = .85 * Math.min(1, strength);
      materials.forEach((m, i) => { if (m && m.organ === key && paths[i]) ctx.fill(paths[i]); });
    }
    ctx.restore();
    const flags = Object.keys(condOrgans()).map(k => ORG[k]).filter(Boolean);
    const access = ['vvp', 'cvc'].filter(k => { const c = document.querySelector('#cat-' + k); return c && c.style.display !== 'none'; }).map(k => k.toUpperCase());
    const pain = [...document.querySelectorAll('#L-dis title')].map(t => t.textContent);
    panel.querySelector('.signal-time').textContent = 'Tiempo simulado · ' + nf(S.t, 2) + ' h';
    panel.querySelector('.signal-key').textContent = pk ? 'Azul · nivel tisular relativo. Con todos los fármacos se muestra el mayor nivel de cada tejido.' : 'Rojo · magnitud del cambio respecto a la referencia sana, incluida la condición basal.';
    const list = panel.querySelector('.signal-values');
    list.replaceChildren();
    summary.sort((a, b) => b.percent - a.percent).forEach(it => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.organ = it.key;
      b.textContent = it.name + ' · ' + it.percent + ' %' + (it.conMalla ? '' : ' (sin malla)'); list.append(b);
    });
    if (!summary.length) list.textContent = 'Sin señal apreciable en este instante.';
    if (!pk && (flags.length || access.length || pain.length)) {
      const note = document.createElement('p');
      note.textContent = [flags.length ? 'Antecedentes: ' + flags.join(', ') : '', access.length ? 'Accesos: ' + access.join(', ') : '', ...pain].filter(Boolean).join(' · ');
      list.append(note);
    }
  }
  function selectOrgan(key) {
    const i = materials.findIndex(m => m && m.organ === key);
    if (i > 0) { focusMaterial(i); return; }
    selected = 0; structure.value = 'extra:' + key; S.sel = key;
    info.textContent = ORG[key] + ' · compartimento sin malla propia en el atlas; se ve en el esquema por capas.';
    syncSim(); draw();
  }
  panel.querySelector('.signal-values').onclick = e => { if (e.target.dataset.organ) selectOrgan(e.target.dataset.organ); };
  signal.onchange = display;
  let syncing = false;
  function syncSim() { if (!S.cur) return; syncing = true; try { renderBody(); renderMonitor(); } finally { syncing = false; } }

  async function plate(direction, layer) {
    const url = 'laminas/' + direction + '-' + layer + '.png';
    if (!plates.has(url)) plates.set(url, (async () => {
      const image = new Image(); image.src = url; await image.decode();
      const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
      const c = tmp.getContext('2d', { willReadFrequently: true }); c.drawImage(image, 0, 0);
      return c.getImageData(0, 0, w, h).data;
    })().catch(error => { plates.delete(url); throw error; }));
    return plates.get(url);
  }
  function focusMaterial(id) {
    selected = id; structure.value = id ? String(id) : '';
    const m = materials[id];
    info.textContent = m ? m.label + (m.organ ? ' · ' + ORG[m.organ] : ' · referencia anatómica (sin compartimento en el motor)') : 'Selecciona una estructura en la figura o en la lista.';
    S.sel = (m && m.organ) || null;
    syncSim();
    if (m && !inputs[m.layer].checked) { inputs[m.layer].checked = true; preset.value = 'custom'; }
    draw();
  }
  function display() {
    const [x, y, cw, ch] = crops[zone.value];
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    ctx.clearRect(0, 0, cw, ch); canvas.style.setProperty('--atlas-aspect', String(cw / ch));
    ctx.drawImage(buffer, x, y, cw, ch, 0, 0, cw, ch);
    if (modo === 'map') paintEffects(x, y);
  }
  async function draw() {
    const current = ++revision;
    const names = Object.keys(inputs).filter(k => inputs[k].checked);
    const cut = names.includes('skin') && names.length > 1;
    try {
      const images = await Promise.all(names.map(k => plate(view.value, k)));
      if (current !== revision) return;
      const img = graphics.createImageData(w, h), out = img.data;
      const skinIndex = names.indexOf('skin');
      hit = new Uint8Array(w * h);
      for (let p = 0, q = 0; p < hit.length; p++, q += 4) {
        let id = 0, best = -1, shade = 0;
        for (let j = 0; j < images.length; j++) {
          if (cut && j === skinIndex) continue;
          const im = images[j]; if (im[q + 3] && im[q + 2] > best) { best = im[q + 2]; id = im[q]; shade = im[q + 1]; }
        }
        let skinMix = 0, skinShade = 0;
        if (cut && skinIndex >= 0 && images[skinIndex][q + 3]) {
          // ventana visceral: la piel se desvanece sobre tronco y cabeza y se conserva en los bordes
          const xx = p % w, yy = Math.floor(p / w);
          const trunk = Math.hypot((xx - 273) / 124, (yy - 486) / 314), head = Math.hypot((xx - 273) / 65, (yy - 97) / 79);
          const k = Math.min(1, Math.max(0, (Math.min(head, trunk) - .84) * 5));
          skinMix = k; skinShade = images[skinIndex][q + 1];
          if (!id) { id = 1; shade = skinShade; skinMix = 1; out[q + 3] = Math.round(82 + 173 * k); }
        }
        if (!id || !colors[id]) continue;
        const visible = skinMix > .5 ? 1 : id; hit[p] = visible;
        if (!out[q + 3]) out[q + 3] = 255;
        for (let c = 0; c < 3; c++) {
          let val = colors[id][c] * (.35 + shade / 255 * .81) * (1 - skinMix) + colors[1][c] * (.35 + skinShade / 255 * .81) * skinMix;
          if (selected && visible === selected) val = val * .64 + [242, 181, 65][c] * .36;
          out[q + c] = Math.min(255, val);
        }
      }
      graphics.putImageData(img, 0, 0); cacheRegions(); display();
      readout.textContent = view.selectedOptions[0].text + ' · ' + zone.selectedOptions[0].text;
      panel.querySelector('.atlas-orientation').textContent = view.value === 'anterior' ? 'D                                        I' : view.value === 'posterior' ? 'I                                        D' : 'Oblicua anterior';
    } catch (e) { if (current === revision) readout.textContent = 'No se pudo cargar esta vista. Selecciona otra orientación.'; }
  }
  // el mapa sigue al cursor de tiempo, al régimen y a la selección hecha en el resto de la interfaz
  if (typeof renderBody === 'function') {
    const rb = renderBody;
    window.renderBody = function () {
      const r = rb.apply(this, arguments);
      if (!syncing && materials && modo !== 'svg') {
        const i = S.sel ? materials.findIndex(m => m && m.organ === S.sel) : 0;
        if (i >= 0 && i !== selected && !(i === 0 && structure.value.startsWith('extra:'))) { selected = Math.max(0, i); structure.value = selected ? String(selected) : ''; draw(); }
        else if (modo === 'map') display();
      }
      return r;
    };
  }
  try {
    const res = await fetch('laminas/indice.json'); if (!res.ok) throw Error(res.status);
    materials = await res.json();
    colors = materials.map(m => m ? m.color.slice(1).match(/../g).map(v => parseInt(v, 16)) : [0, 0, 0]);
    materials.forEach((m, i) => { if (m) structure.add(new Option(m.label, String(i))); });
    for (const [key, label] of Object.entries(ORG)) if (!materials.some(m => m && m.organ === key)) structure.add(new Option(label + ' · sin malla', 'extra:' + key));
    for (const [key, title] of Object.entries(layers)) {
      const label = document.createElement('label'), check = document.createElement('input');
      check.type = 'checkbox'; inputs[key] = check; label.append(check, document.createTextNode(title)); field.append(label);
      check.onchange = () => { preset.value = 'custom'; draw(); };
    }
    preset.onchange = () => { for (const key in inputs) inputs[key].checked = choices[preset.value].includes(key); draw(); };
    view.onchange = draw; zone.onchange = draw;
    structure.onchange = () => structure.value.startsWith('extra:') ? selectOrgan(structure.value.slice(6)) : focusMaterial(Number(structure.value));
    canvas.onclick = e => {
      const box = canvas.getBoundingClientRect(), [x, y, cw, ch] = crops[zone.value];
      const p = (y + Math.floor((e.clientY - box.top) / box.height * ch)) * w + x + Math.floor((e.clientX - box.left) / box.width * cw);
      focusMaterial(hit[p] || 0);
    };
    let inicial = 'atlas'; try { inicial = localStorage.getItem('sfh.atlas.modo') || 'atlas'; } catch (e) { }
    setMode(['atlas', 'map', 'svg'].includes(inicial) ? inicial : 'atlas');
    preset.onchange();
  } catch (e) {
    readout.textContent = 'No se pudo cargar el atlas corporal; se muestra el esquema por capas.';
    setMode('svg'); btn('atlas').disabled = btn('map').disabled = true;
  }
})();
