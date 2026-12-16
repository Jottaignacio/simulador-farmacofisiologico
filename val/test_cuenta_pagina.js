'use strict';
// Batería de la cuenta en la página, en navegador real. Comprueba que:
//   1. La copia sin servidor configurado no muestra «Mi cuenta» ni habla con ningún servidor.
//   2. Con servidor configurado se entra con correo y código, se guarda la simulación en curso y se vuelve a abrir.
//   3. Lo que viaja no lleva el correo, y el consentimiento y los derechos (borrar la cuenta) funcionan desde la página.
// El servidor es un remedo en memoria (val/supabase_falso.js): el navegador nunca sale a internet.
// Uso: python3 -I val/build.py && node val/test_cuenta_pagina.js
let pw; try { pw = require(process.env.PLAYWRIGHT || 'playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const http = require('http'), fsx = require('fs'), px = require('path');
const { servidor, URL_, PUB } = require(px.join(__dirname, 'supabase_falso.js'));
const ROOT = px.join(__dirname, '..', 'dist', 'web');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const web = http.createServer((q, r) => {
  const f = px.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fsx.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[px.extname(f)] || 'application/octet-stream' }); r.end(fsx.readFileSync(f));
});
(async () => {
  let bad = 0;
  const chk = (ok, name, det) => { if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${det != null ? ': ' + det : ''}`); };
  await new Promise(ok => web.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${web.address().port}`;
  const orig = fsx.readFileSync(px.join(ROOT, 'index.html'), 'utf8');
  chk(/const SFH_CUENTA = \{"url": ?"", ?"clave": ?""\};/.test(orig), 'la copia construida sin variables no trae servidor de cuentas');
  fsx.writeFileSync(px.join(ROOT, '_cuenta_prueba.html'), orig.replace(/const SFH_CUENTA = \{[^\n]*?\};/, `const SFH_CUENTA = {"url":"${URL_}","clave":"${PUB}"};`));

  const srv = servidor();
  const exe = fsx.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {};
  const b = await pw.chromium.launch(Object.assign({ args: ['--no-sandbox'] }, exe));
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  let fuera = 0;
  await ctx.route('**/*', async route => {
    const q = route.request(), u = q.url();
    if (u.startsWith(base)) return route.continue();
    if (!u.startsWith(URL_)) { fuera++; return route.abort(); }
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const r = await srv.fetch(u, { method: q.method(), headers: q.headers(), body: q.postData() || undefined });
    route.fulfill({ status: r.status, headers: Object.assign({ 'content-type': 'application/json' }, cors), body: await r.text() });
  });
  const pg = await ctx.newPage();
  pg.on('dialog', d => d.accept());
  const errores = []; pg.on('pageerror', e => errores.push(e.message));

  // ── 1. Sin servidor: no hay botón ni peticiones
  await pg.goto(`${base}/index.html`); await pg.waitForTimeout(1500);
  chk(await pg.evaluate(() => document.querySelector('#cuentabtn').hidden && !CUENTA.activa), 'sin servidor configurado no aparece «Mi cuenta»');
  chk(srv.S.peticiones.length === 0 && fuera === 0, 'sin servidor configurado la página no habla con ningún servidor');

  // ── 2. Con servidor: entrar con correo y código
  await pg.goto(`${base}/_cuenta_prueba.html`); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { const d = document.querySelector('#uso'); if (d && d.open) d.close(); const p = document.querySelector('#portada'); if (p) p.hidden = true; });
  chk(await pg.evaluate(() => !document.querySelector('#cuentabtn').hidden), 'con servidor configurado aparece «Mi cuenta»');
  await pg.click('#cuentabtn');
  await pg.fill('#cta-correo', 'ana@ejemplo.cl');
  await pg.click('[data-cta="codigo"]'); await pg.waitForTimeout(300);
  chk(await pg.evaluate(() => !document.querySelector('#cta-paso2').hidden), 'después de pedir el código aparece dónde escribirlo');
  await pg.fill('#cta-cod', '123456');
  await pg.click('[data-cta="verificar"]'); await pg.waitForTimeout(500);
  const quien = await pg.evaluate(() => !document.querySelector('#cta-dentro').hidden && document.querySelector('#cta-quien').textContent);
  chk(quien && quien.includes('ana@ejemplo.cl'), 'con el código correcto queda dentro', quien);

  // ── 3. Guardar la simulación en curso y volver a abrirla
  const antes = await pg.evaluate(() => {
    const i = PRESETS.findIndex(p => p.reg.length >= 2); loadPreset(i);
    return { ids: S.reg.map(x => x.id), yrs: S.pt.yrs, H: S.H, i };
  });
  await pg.fill('#cta-titulo', 'Caso de prueba');
  await pg.click('[data-cta="guardar"]'); await pg.waitForTimeout(800);
  const msg = await pg.textContent('#cta-msg');
  chk(/Guardada en tu cuenta/.test(msg) && srv.S.sims.length === 1, 'la simulación en curso queda guardada en la cuenta', msg);
  const fila = srv.S.sims[0] || {};
  chk(fila.escenario && fila.escenario.reg.length === antes.ids.length && fila.resultados && Array.isArray(fila.resultados.farmacos), 'se guardan el escenario y el resumen de resultados');
  chk(!JSON.stringify(fila).includes('ana@ejemplo.cl'), 'la fila guardada no lleva el correo');
  await pg.evaluate(() => { document.querySelector('#cuenta').close(); loadLibre(); });
  await pg.click('#cuentabtn'); await pg.waitForTimeout(500);
  await pg.click('[data-ctaabrir]'); await pg.waitForTimeout(800);
  const despues = await pg.evaluate(() => ({ ids: S.reg.map(x => x.id), yrs: S.pt.yrs, H: S.H, sim: !!S.sim }));
  chk(JSON.stringify(despues.ids) === JSON.stringify(antes.ids) && despues.yrs === antes.yrs && despues.H === antes.H && despues.sim,
    'abrir la simulación guardada devuelve el mismo paciente y régimen, y el motor la recalcula', despues.ids.join(', '));

  // ── 4. Consentimiento, reporte y borrar la cuenta
  await pg.click('#cuentabtn'); await pg.waitForTimeout(400);
  await pg.evaluate(() => { document.querySelector('#cuenta details').open = true; });
  await pg.check('#cta-comparte'); await pg.waitForTimeout(400);
  chk(Object.values(srv.S.usuarios)[0].comparte === true, 'marcar el consentimiento lo guarda en el servidor');
  await pg.evaluate(() => { document.querySelector('#cuenta').close(); repAbrir('simulacion'); document.querySelector('#rep-txt').value = 'Falta una alerta de prueba'; document.querySelector('#rep-save').click(); });
  await pg.waitForTimeout(600);
  chk(srv.S.reportes.length === 1 && /Falta una alerta de prueba/.test(srv.S.reportes[0].texto), 'con sesión abierta, el reporte también queda en la cuenta');
  await pg.evaluate(() => document.querySelector('#rep').close());
  await pg.click('#cuentabtn'); await pg.waitForTimeout(400);
  await pg.evaluate(() => { document.querySelector('#cuenta details').open = true; });
  await pg.click('[data-cta="borrar-cuenta"]'); await pg.waitForTimeout(600);
  chk(srv.S.sims.length === 0 && !Object.keys(srv.S.usuarios).length && await pg.evaluate(() => !document.querySelector('#cta-fuera').hidden),
    'borrar la cuenta desde la página la elimina del servidor y deja la sesión cerrada');
  chk(fuera === 0, 'la página no intentó salir a ningún otro servidor');
  chk(!errores.length, 'sin errores de JavaScript', errores.join(' | '));

  await b.close(); web.close();
  try { fsx.unlinkSync(px.join(ROOT, '_cuenta_prueba.html')); } catch (e) { }
  console.log('RESULTADO:', bad ? `FALLA (${bad})` : 'todos los controles aprobados');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FALLA la batería se detuvo:', e); console.log('RESULTADO: FALLA'); process.exit(1); });
