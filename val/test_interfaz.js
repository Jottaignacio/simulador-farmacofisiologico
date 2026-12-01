'use strict';
// Batería de interfaz (navegador real). Recuperada del proyecto (v66) y adaptada en 1.0.0-rc.1 a dist/web.
// Uso: python3 -I val/build.py && node val/test_interfaz.js [ruta/a/index.html]
// Cubre: todos los escenarios y el cursor de tiempo, el modo evaluación completo, el panel de niveles (TDM), el panel de
// ajustes por antecedentes, la exportación, el aviso de uso previsto y el ancho en pantalla de teléfono.
let pw; try { pw = require(process.env.PLAYWRIGHT || 'playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const http = require('http'), fsx = require('fs'), px = require('path');
const FILE = process.argv[2] || px.join(__dirname, '..', 'dist', 'web', 'index.html');
const ROOT = px.dirname(px.resolve(FILE)), PAGE = px.basename(FILE);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
// se sirve por HTTP local (no file://) porque el atlas carga sus láminas con fetch
const srv = http.createServer((q, r) => { const f = px.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fsx.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[px.extname(f)] || 'application/octet-stream' }); fsx.createReadStream(f).pipe(r); });
(async () => {
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const URL = `http://127.0.0.1:${srv.address().port}/${PAGE}`;
  const exe = fsx.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {};
  const b = await pw.chromium.launch(Object.assign({ args: ['--no-sandbox'] }, exe));
  const errs = [], fuera = []; let n = 0, bad = 0;
  const chk = (ok, name, det) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${det != null ? ': ' + det : ''}`); };
  const open = async (w, h) => { const pg = await b.newPage({ viewport: { width: w, height: h } });
    pg.on('pageerror', e => errs.push('pageerror: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
    pg.on('request', q => { if (!q.url().startsWith('http://127.0.0.1') && !/^(data|blob):/.test(q.url())) fuera.push(q.url()); });
    await pg.goto(URL); await pg.waitForTimeout(2500); return pg; };
  const pg = await open(1400, 900);
  // 0. aviso de uso previsto
  const r0 = await pg.evaluate(() => { const d = document.getElementById('uso'); const o = { abierto: !!(d && d.open), texto: d ? /Uso docente, cualitativo\/semicuantitativo/.test(d.textContent) : false }; if (d && d.open) d.close(); return o; });
  chk(r0.abierto && r0.texto, 'el aviso de uso previsto aparece al abrir por primera vez y declara el uso docente', JSON.stringify(r0));
  // 1. escenarios y cursor de tiempo
  const r1 = await pg.evaluate(async () => { const o = { ok: 0, fallos: [], lazo: 0, peorMs: 0, total: PRESETS.length }; const wait = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < PRESETS.length; i++) { try { const t0 = performance.now(); loadPreset(i); o.peorMs = Math.max(o.peorMs, Math.round(performance.now() - t0)); if (S.sim && S.sim.fb && S.sim.fb.q) o.lazo++;
        for (const f of [0, 0.33, 0.66, 1]) { S.t = S.H * f; renderAll(); } o.ok++; await wait(2); } catch (e) { o.fallos.push(PRESETS[i].n + ': ' + e.message); } }
    return o; });
  chk(r1.ok === r1.total && r1.total >= 120 && !r1.fallos.length, 'todos los escenarios cargan y se recorren en el tiempo', `${r1.ok} de ${r1.total}${r1.fallos.length ? ' · ' + r1.fallos.slice(0, 3).join(' | ') : ''} · ${r1.lazo} con retroalimentación · el más lento ${r1.peorMs} ms`);
  chk(r1.peorMs < 4000, 'ningún escenario tarda más de 4 s en cargar', r1.peorMs + ' ms');
  // 2. modo evaluación
  const r2 = await pg.evaluate(async () => { const o = { casos: 0, fallos: [], codigos: 0, vacio: 0, conReg: [], repro: 0 };
    for (const cas of EVC) { try {
        evalNew(cas.id, 4321); const cod = evalCasoCodigo(), pt1 = JSON.stringify(S.ev.px);
        evalNew(cas.id, 99); const okA = evalAbrirCodigo(cod); if (okA !== false && JSON.stringify(S.ev.px) === pt1 && S.ev.cas.id === cas.id) o.codigos++;
        evalNew(cas.id, 4321); if (JSON.stringify(S.ev.px) === pt1) o.repro++;
        evalRun(); if (S.ev.res && S.ev.res.total === 0) o.vacio++;
        const id = cas.need[0] || 'morfina'; addDrug(id); recompute(); evalRun();
        o.conReg.push(cas.id + ' ' + (S.ev.res ? S.ev.res.total : 'sin resultado')); if (!S.ev.res || !isFinite(S.ev.res.total) || S.ev.res.total < 0 || S.ev.res.total > 100) o.fallos.push(cas.id + ': puntaje inválido');
        o.casos++; } catch (e) { o.fallos.push(cas.id + ': ' + e.message); } }
    try { const code = evalCode(); const dec = evalDecode(code); o.codRes = !!code && !!dec; } catch (e) { o.codRes = 'error ' + e.message; }
    try { const t = evalCSVText(); o.csv = typeof t === 'string' && t.split('\n').length >= 2 && /Uso docente/.test(t); } catch (e) { o.csv = 'error ' + e.message; }
    return o; });
  chk(r2.casos === 12 && !r2.fallos.length, 'los 12 casos de evaluación se generan y se califican', r2.fallos.join(' | ') || r2.conReg.join(' · '));
  chk(r2.codigos === 12, 'el código de caso reabre el mismo caso y el mismo paciente', `${r2.codigos} de 12`);
  chk(r2.repro === 12, 'la misma semilla da el mismo paciente', `${r2.repro} de 12`);
  chk(r2.vacio === 12, 'un régimen vacío obtiene 0 puntos', `${r2.vacio} de 12`);
  chk(r2.codRes === true, 'el código de resultado se genera y se decodifica', String(r2.codRes));
  chk(r2.csv === true, 'la planilla de intentos se exporta con la nota de uso previsto', String(r2.csv));
  // 3. panel de niveles (TDM)
  const r3 = await pg.evaluate(async () => { const o = {}; try {
      S.ev = null; S.pt = Object.assign(healthyPt(70), { clcr: 60, yrs: 70 }); S.reg = [it('vancomicina', 1000, 'repetida', 12, 0)]; S.H = 72; S.tdm = { id: null, by: {} }; recompute();
      const hid = tdmHidden(S.reg, S.pt, 0, [25, 35.5], 7); const fit = tdmFit(S.reg, S.pt, 0, hid.obs);
      o.obs = hid.obs.length; o.verdad = hid.truth.cl; o.pop = fit.pkPop.cl; o.ind = fit.pkInd.cl; o.fit = isFinite(o.ind);
      o.errPop = Math.abs(o.pop / o.verdad - 1); o.errInd = Math.abs(o.ind / o.verdad - 1); renderTDM(); } catch (e) { o.err = e.message; } return o; });
  chk(!r3.err && r3.obs === 2 && r3.fit && r3.errInd < r3.errPop && r3.errInd < 0.25, 'el panel de niveles: dos niveles acercan el clearance estimado al verdadero', r3.err || `verdadero ${r3.verdad.toFixed(2)} L/h · poblacional ${r3.pop.toFixed(2)} (error ${Math.round(100 * r3.errPop)} %) · con niveles ${r3.ind.toFixed(2)} (error ${Math.round(100 * r3.errInd)} %)`);
  // 3b. panel «referencia → efectivo» por antecedentes
  const r3b = await pg.evaluate(async () => { const o = {}; try {
      S.ev = null; S.pt = Object.assign(healthyPt(70), { conds: {} }); S.reg = []; recompute(); renderAll(); o.vacio = document.querySelector('#ptadj').innerHTML.trim() === '';
      S.pt.conds = { erc: { st: 'g4' }, cirr: { st: 'C' } }; recompute(); renderAll();
      const el = document.querySelector('#ptadj'); o.det = !!el.querySelector('details'); o.filas = el.querySelectorAll('.adj-row').length;
      o.clcr = /ClCr/.test(el.textContent); o.nh3 = /Amonio/.test(el.textContent); } catch (e) { o.err = e.message; } return o; });
  chk(!r3b.err && r3b.vacio && r3b.det && r3b.filas >= 5 && r3b.clcr && r3b.nh3, 'panel de ajustes por antecedentes: vacío sin antecedentes; con ERC G4 y cirrosis C muestra ClCr y amonio', r3b.err || `${r3b.filas} filas`);
  await pg.close();
  // 4. teléfono: la página no debe tener barra horizontal
  const ph = await open(390, 844);
  const r4 = await ph.evaluate(async () => { const d = document.getElementById('uso'); if (d && d.open) d.close(); const o = []; const wait = ms => new Promise(r => setTimeout(r, ms));
    for (const i of [0, 7, 23, 41, 60, 88, 104, 119]) { loadPreset(i); await wait(120); const w = document.documentElement.scrollWidth - window.innerWidth; if (w > 2) o.push(PRESETS[i].n + ' (+' + w + ' px)'); }
    evalNew('vanco', 5); await wait(120); const w = document.documentElement.scrollWidth - window.innerWidth; if (w > 2) o.push('modo evaluación (+' + w + ' px)'); return o; });
  chk(!r4.length, 'en pantalla de teléfono (390 px) la página no tiene barra horizontal', r4.join(' | ') || '8 escenarios y el modo evaluación');
  await ph.close();
  chk(!fuera.length, 'la página no pide nada fuera del servidor local (tipografías incluidas)', fuera.slice(0, 3).join(' ') || 'ninguna petición externa');
  chk(!errs.length, 'sin errores de consola', errs.slice(0, 5).join(' | ') || 'ninguno');
  console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
