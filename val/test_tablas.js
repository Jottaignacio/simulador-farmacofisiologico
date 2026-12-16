'use strict';
// Batería 27: las tablas de compatibilidad EV e interacciones dentro de la app publicada.
// Uso: python3 -I val/build.py && node val/test_tablas.js [ruta/a/index.html]
// Comprueba tres cosas distintas:
// · que las tablas viajen dentro de la página y las consulte la misma API que validan las baterías 23 y 24;
// · que el panel «Tablas de referencia» permita consultarlas (par, búsqueda, filtros y ficha con fuente y nivel);
// · que el régimen activo encienda las alertas que la tabla respalda, y solo esas: dos fármacos incompatibles en la
//   misma vía física alertan, separados en vías distintas no; un diluyente incompatible alerta por sí solo; una
//   interacción enteral con un producto que no se simula alerta cuando se declara.
// Y que la vía de reporte guarde, liste y borre, con la versión, la huella y el contexto dentro del texto.
let pw; try { pw = require(process.env.PLAYWRIGHT || 'playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const http = require('http'), fsx = require('fs'), px = require('path');
const FILE = process.argv[2] || px.join(__dirname, '..', 'dist', 'web', 'index.html');
const ROOT = px.dirname(px.resolve(FILE)), PAGE = px.basename(FILE);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const f = px.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fsx.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[px.extname(f)] || 'application/octet-stream' }); fsx.createReadStream(f).pipe(r); });
const TABLA = JSON.parse(fsx.readFileSync(px.join(__dirname, '..', 'datos', 'compatibilidad.json'), 'utf8'));
const INTER = JSON.parse(fsx.readFileSync(px.join(__dirname, '..', 'datos', 'interacciones.json'), 'utf8'));

(async () => {
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const URL = `http://127.0.0.1:${srv.address().port}/${PAGE}`;
  const exe = fsx.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {};
  const b = await pw.chromium.launch(Object.assign({ args: ['--no-sandbox'] }, exe));
  const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; let n = 0, bad = 0;
  const chk = (ok, name, det) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${det != null ? ': ' + det : ''}`); };
  pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  await pg.goto(URL); await pg.waitForTimeout(2000);
  await pg.evaluate(() => { const d = document.getElementById('uso'); if (d && d.open) d.close(); });

  // 1 · los datos viajan dentro de la página, completos
  const datos = await pg.evaluate(() => ({ compat: SFH_COMPAT.registros.length, vered: SFH_COMPAT.veredictos.length, inter: SFH_INTER.interacciones.length, api: [typeof CompatEV, typeof InteraccionesFT] }));
  chk(datos.compat === TABLA.registros.length && datos.vered === TABLA.veredictos.length, 'la tabla de compatibilidad viaja completa dentro de la página', `${datos.compat} registros, ${datos.vered} veredictos`);
  chk(datos.inter === INTER.interacciones.length, 'la tabla de interacciones viaja completa dentro de la página', datos.inter);
  chk(datos.api[0] === 'object' && datos.api[1] === 'object', 'la página consulta las tablas con los mismos módulos que las baterías 23 y 24', datos.api.join(', '));
  const sello = await pg.evaluate(() => SFH_SELLO.huellaDatos || '');
  chk(/^[0-9a-f]{64}$/.test(sello), 'las tablas entran en el sello de la obra', sello.slice(0, 12));

  // 2 · el panel: consulta de un par, con y sin solvente que calce
  const par = await pg.evaluate(() => {
    const r = CompatEV.compatEV(SFH_COMPAT, 'ceftriaxona', 'cagluc', { modo: 'Y' });
    return { veredicto: r.veredicto, alerta: r.alerta, fuente: (r.registros[0] || {}).fuente || '' };
  });
  chk(par.veredicto === 'incompatible' && par.alerta, 'ceftriaxona con gluconato de calcio sale incompatible', par.veredicto);
  chk(/FDA/i.test(par.fuente), 'el veredicto viene con su fuente primaria', par.fuente.slice(0, 60));
  await pg.selectOption('#tb-a', 'ceftriaxona'); await pg.waitForTimeout(150);
  await pg.selectOption('#tb-b', 'cagluc'); await pg.waitForTimeout(250);
  const tarjeta = await pg.evaluate(() => { const e = document.querySelector('#tbbody .tbr'); return e ? e.textContent : ''; });
  chk(/incompatible/i.test(tarjeta) && /Nunca/i.test(tarjeta), 'la consulta por par muestra el veredicto y la recomendación', tarjeta.trim().slice(0, 70));
  const filas0 = await pg.locator('#tbbody .tbi').count();
  await pg.fill('#tb-q', 'ceftriaxona'); await pg.waitForTimeout(300);
  const filas1 = await pg.locator('#tbbody .tbi').count();
  chk(filas1 > 0 && filas1 < filas0, 'la búsqueda filtra la lista de pares', `${filas0} → ${filas1}`);
  await pg.locator('#tbbody .tbi').first().click(); await pg.waitForTimeout(250);
  const ficha = await pg.evaluate(() => { const e = document.querySelector('#tbbody .tbi[aria-expanded="true"] + .tbr'); return e ? e.textContent : ''; });
  chk(/nivel/i.test(ficha), 'la ficha de un par muestra método, fuente y nivel de evidencia', ficha.trim().slice(0, 70));

  // 3 · la vista de interacciones, con sus filtros
  await pg.click('#tbsel [data-vista=inter]'); await pg.waitForTimeout(300);
  const cuentaTodas = await pg.evaluate(() => document.querySelector('#tbbody .tbcount').textContent);
  await pg.click('#tbbody [data-tbc=evitar]'); await pg.waitForTimeout(300);
  const cuentaEvitar = await pg.evaluate(() => document.querySelector('#tbbody .tbcount').textContent);
  const nEvitar = INTER.interacciones.filter(e => e.conducta === 'evitar').length;
  chk(cuentaEvitar.startsWith(String(nEvitar) + ' '), 'el filtro por conducta cuenta lo mismo que la tabla', `${cuentaEvitar.trim()} frente a ${nEvitar} en datos/`);
  chk(cuentaTodas.includes(String(INTER.interacciones.length)), 'sin filtros se declara el total de la tabla', cuentaTodas.trim());

  // 4 · el régimen enciende las alertas que la tabla respalda, y solo esas
  const mismaVia = await pg.evaluate(() => {
    S.reg.length = 0; S.otros = []; addDrug('ceftriaxona'); addDrug('cagluc'); recompute();
    const a = S.tbA.find(x => x.type === 'Compatibilidad EV' && /Ceftriaxona/.test(x.title));
    return a ? { sev: a.sev, title: a.title, fuente: /Fuente:/.test(a.body) } : null;
  });
  chk(mismaVia && mismaVia.sev === 'grave' && mismaVia.fuente, 'dos incompatibles en la misma vía física encienden una alerta grave con su fuente', mismaVia ? mismaVia.title : 'no apareció');
  const separados = await pg.evaluate(() => {
    const x = S.reg.find(r => r.id === 'cagluc'); x.linea = 2; recompute();
    return S.tbA.filter(a => a.type === 'Compatibilidad EV').length;
  });
  chk(separados === 0, 'separados en vías distintas, la alerta de compatibilidad desaparece', separados + ' alertas');
  // El motor ya tenía su propia regla para este par: en el panel debe quedar una sola tarjeta, la del motor, con la
  // procedencia de la tabla sumada. Dos tarjetas para la misma pareja serían ruido, y perder la fuente, un retroceso.
  await pg.evaluate(() => { const x = S.reg.find(r => r.id === 'cagluc'); x.linea = 1; recompute(); });
  await pg.waitForTimeout(400);   // el panel se pinta con el cuadro siguiente al recálculo
  const panel = await pg.evaluate(() => {
    const cs = [...document.querySelectorAll('#alerts article')].filter(e => /Ceftriaxona/i.test(e.textContent));
    return { n: cs.length, texto: cs.length ? cs.map(e => e.textContent).join(' ') : '' };
  });
  chk(panel.n === 1, 'la pareja deja una sola tarjeta en el panel, no una por fuente', panel.n + ' tarjetas');
  chk(/Tabla de CHARLIE/.test(panel.texto) && /Fuente:/.test(panel.texto), 'esa tarjeta lleva la procedencia de la tabla', (panel.texto.match(/Tabla de CHARLIE.*/) || [''])[0].slice(0, 80));
  const solvente = await pg.evaluate(() => {
    S.reg.length = 0; addDrug('fenitoina'); recompute();
    const x = S.reg[0]; if (!x.prep) return 'sin preparación';
    x.prep.dil = 'SG5'; recompute();
    const a = S.tbA.find(y => /no va en/i.test(y.title));
    return a ? a.title + ' · ' + a.sev : 'no apareció';
  });
  chk(/fenitoína|fenitoina/i.test(solvente) && /grave/.test(solvente), 'un diluyente incompatible alerta por sí solo', solvente);

  // 5 · interacción enteral con un producto que no se simula
  const externo = await pg.evaluate(() => {
    S.reg.length = 0; addDrug('levotiroxina'); S.otros = ['cacarb']; recompute();
    const a = S.tbA.find(x => /Levotiroxina/.test(x.title));
    return a ? { sev: a.sev, cuerpo: a.body.slice(0, 80), tipo: a.type } : null;
  });
  chk(externo && /Separar/i.test(externo.cuerpo), 'declarar un producto que no se simula enciende su interacción enteral', externo ? externo.tipo + ' · ' + externo.sev : 'no apareció');
  const sinExterno = await pg.evaluate(() => { S.otros = []; recompute(); return S.tbA.length; });
  chk(sinExterno === 0, 'al retirarlo, la alerta se va', sinExterno + ' alertas');

  // 6 · la vía de reporte
  await pg.click('[data-rep=simulacion]'); await pg.waitForTimeout(300);
  chk(await pg.evaluate(() => document.getElementById('rep').open), 'el botón «Reportar» abre el formulario');
  const aviso = await pg.evaluate(() => document.getElementById('rep').textContent);
  chk(/No ingreses datos de pacientes reales/i.test(aviso), 'el formulario advierte que no se ingresen datos de pacientes reales');
  await pg.fill('#rep-txt', 'Prueba de batería: la alerta X no aparece.');
  await pg.click('#rep-save'); await pg.waitForTimeout(300);
  const guardado = await pg.evaluate(() => { const rs = JSON.parse(localStorage.getItem('sfh.reportes') || '[]'); return rs.length ? { n: rs.length, texto: repTexto(rs[rs.length - 1]) } : null; });
  chk(guardado && guardado.n === 1, 'el reporte queda guardado en este navegador', guardado ? guardado.n : 'ninguno');
  const t = (guardado && guardado.texto) || '';
  chk(/Versión: /.test(t) && /huella /.test(t), 'el reporte lleva la versión y la huella de la copia', (t.match(/Versión: .*/) || [''])[0]);
  chk(/## Contexto/.test(t) && /Paciente simulado/.test(t) && /Régimen/.test(t), 'el reporte lleva el contexto de la simulación, que es lo que permite reproducirla');
  await pg.evaluate(() => { localStorage.removeItem('sfh.reportes'); repRender(); });
  chk(await pg.evaluate(() => document.getElementById('rep-n').textContent) === '0', 'borrar los reportes deja la lista vacía');

  chk(!errs.length, 'sin errores de consola', errs.slice(0, 4).join(' | ') || 'ninguno');
  console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
