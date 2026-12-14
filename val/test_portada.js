'use strict';
// Batería de la portada (1.0.0-rc.4). Uso: python3 -I val/build.py && node val/test_portada.js [ruta/a/index.html]
// Comprueba que cada botón de la portada deja el simulador en el estado que anuncia, y no solo que la portada se cierre:
// · «Escenarios docentes» lleva a la lista de escenarios (enfocada y resaltada) sin cambiar el caso cargado;
// · «Paciente libre» carga un adulto sano sin fármacos, y la lista lo muestra como «Paciente libre»;
// · «Modo evaluación» deja el modo evaluación activo, con su panel visible;
// · jerarquía visual: los dos botones principales son claramente más grandes que el de evaluación;
// · el logo vuelve a abrir la portada, «No mostrar la portada al abrir» se recuerda, y en teléfono no hay barra horizontal.
let pw; try { pw = require(process.env.PLAYWRIGHT || 'playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const http = require('http'), fsx = require('fs'), px = require('path');
const FILE = process.argv[2] || px.join(__dirname, '..', 'dist', 'web', 'index.html');
const ROOT = px.dirname(px.resolve(FILE)), PAGE = px.basename(FILE);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const f = px.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fsx.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[px.extname(f)] || 'application/octet-stream' }); fsx.createReadStream(f).pipe(r); });
(async () => {
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const URL = `http://127.0.0.1:${srv.address().port}/${PAGE}`;
  const exe = fsx.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {};
  const b = await pw.chromium.launch(Object.assign({ args: ['--no-sandbox'] }, exe));
  const errs = []; let n = 0, bad = 0;
  const chk = (ok, name, det) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${det != null ? ': ' + det : ''}`); };
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  const abrir = async () => { const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push('pageerror: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
    await pg.goto(URL); await pg.waitForTimeout(2000);
    await pg.evaluate(() => { const d = document.getElementById('uso'); if (d && d.open) d.close(); }); return pg; };
  const estado = pg => pg.evaluate(() => ({ portada: !document.getElementById('portada').hidden, brand: document.body.classList.contains('con-portada'),
    regs: S.reg.length, preset: document.getElementById('preset').value, presetTxt: (document.getElementById('preset').selectedOptions[0] || {}).textContent || '',
    foco: document.activeElement && document.activeElement.id, evalOn: !!S.evalOn, ev: !!S.ev, evalp: !document.getElementById('evalp').hidden,
    pressed: document.getElementById('evalbtn').getAttribute('aria-pressed'), sano: typeof isHealthy === 'function' ? isHealthy() : null,
    conds: Object.keys(S.pt.conds || {}).length }));
  const reabrir = pg => pg.click('#portada-abrir');
  let pg = await abrir();
  const e0 = await estado(pg);
  const n0 = await pg.evaluate(() => PRESETS[0].n);
  chk(e0.portada && e0.brand && e0.regs > 0, 'al abrir se ve la portada, con un escenario ya cargado detrás', JSON.stringify({ portada: e0.portada, regs: e0.regs }));
  chk(e0.preset === '0' && e0.presetTxt === n0, 'la lista de escenarios muestra el escenario que está cargado, no «Paciente libre»', e0.presetTxt.slice(0, 60));
  // jerarquía visual
  const tam = await pg.evaluate(() => { const r = s => { const el = document.querySelector(s), b = el.getBoundingClientRect(), cs = getComputedStyle(el); return { h: b.height, w: b.width, fs: parseFloat(cs.fontSize), fondo: cs.backgroundColor }; };
    return { esc: r('[data-portada="escenarios"]'), lib: r('[data-portada="libre"]'), ev: r('[data-portada="evaluacion"]'), evPri: document.querySelector('[data-portada="evaluacion"]').classList.contains('pri') }; });
  chk(tam.esc.h >= 1.8 * tam.ev.h && tam.lib.h >= 1.8 * tam.ev.h && tam.esc.fs > tam.ev.fs && tam.lib.fs > tam.ev.fs && !tam.evPri,
    'escenarios docentes y paciente libre son claramente más grandes que modo evaluación', `alto ${Math.round(tam.esc.h)}/${Math.round(tam.lib.h)} contra ${Math.round(tam.ev.h)} px · letra ${tam.esc.fs}/${tam.lib.fs} contra ${tam.ev.fs} px`);
  // 1. escenarios docentes
  await pg.click('[data-portada="escenarios"]'); await pg.waitForTimeout(400);
  const e1 = await estado(pg); const res1 = await pg.evaluate(() => document.getElementById('preset').classList.contains('resalta'));
  chk(!e1.portada && !e1.brand && e1.foco === 'preset' && res1 && e1.preset === e0.preset && e1.regs === e0.regs,
    '«Escenarios docentes» lleva a la lista de escenarios, enfocada y resaltada, sin cambiar el caso', JSON.stringify({ foco: e1.foco, resalta: res1, preset: e1.preset }));
  // 2. paciente libre
  await reabrir(pg); await pg.waitForTimeout(200);
  chk(await pg.evaluate(() => !document.getElementById('portada').hidden), 'el logo del encabezado vuelve a abrir la portada', 'sí');
  await pg.click('[data-portada="libre"]'); await pg.waitForTimeout(600);
  const e2 = await estado(pg);
  chk(!e2.portada && e2.regs === 0 && e2.preset === '-1' && /Paciente libre/.test(e2.presetTxt) && e2.conds === 0 && e2.sano !== false && !e2.ev,
    '«Paciente libre» carga un adulto sano sin fármacos ni antecedentes, y la lista lo nombra así', JSON.stringify({ regs: e2.regs, preset: e2.presetTxt, antecedentes: e2.conds, sano: e2.sano }));
  const e2b = await pg.evaluate(() => { const sel = document.getElementById('preset'); sel.value = '0'; sel.dispatchEvent(new Event('change')); const a = S.reg.length;
    sel.value = '-1'; sel.dispatchEvent(new Event('change')); return { escenario: a, libre: S.reg.length }; });
  chk(e2b.escenario > 0 && e2b.libre === 0, 'desde la lista se puede ir de «Paciente libre» a un escenario y volver', JSON.stringify(e2b));
  // 3. modo evaluación
  await reabrir(pg); await pg.waitForTimeout(200);
  await pg.click('[data-portada="evaluacion"]'); await pg.waitForTimeout(600);
  const e3 = await estado(pg);
  chk(!e3.portada && e3.evalOn && e3.ev && e3.evalp && e3.pressed === 'true', '«Modo evaluación» deja el modo evaluación activo, con su panel visible', JSON.stringify({ evalOn: e3.evalOn, panel: e3.evalp, boton: e3.pressed }));
  await reabrir(pg); await pg.click('[data-portada="evaluacion"]'); await pg.waitForTimeout(300);
  chk((await estado(pg)).evalOn, 'pulsarlo con el modo ya activo no lo apaga', 'sigue activo');
  // 4. «No mostrar la portada al abrir» se recuerda
  await reabrir(pg); await pg.check('#portada-no'); await pg.close();
  pg = await abrir(); const e4 = await estado(pg);
  chk(!e4.portada && !e4.brand, 'con «No mostrar la portada al abrir» marcado, la portada no aparece al volver a abrir', JSON.stringify({ portada: e4.portada }));
  await reabrir(pg); await pg.uncheck('#portada-no'); await pg.close();
  pg = await abrir(); chk((await estado(pg)).portada, 'al desmarcarlo vuelve a aparecer', 'sí'); await pg.close();
  // 5. teléfono
  const tel = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await tel.goto(URL); await tel.waitForTimeout(1500); await tel.evaluate(() => { const d = document.getElementById('uso'); if (d && d.open) d.close(); });
  const w = await tel.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  chk(w <= 2, 'en teléfono (390 px) la portada no produce barra horizontal', `${w} px`);
  chk(!errs.length, 'sin errores de consola', errs.slice(0, 4).join(' | ') || 'ninguno');
  console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
