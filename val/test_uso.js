'use strict';
// Batería del módulo de uso, en navegador real. Comprueba las tres reglas de diseño del módulo:
//   1. Nada sale del navegador sin consentimiento expreso (ni sin destino configurado).
//   2. Lo que se envía no identifica a una persona ni lleva texto libre.
//   3. El usuario puede ver, dejar de contar y borrar.
// Uso: python3 -I val/build.py && node val/test_uso.js
let pw; try { pw = require(process.env.PLAYWRIGHT || 'playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const http = require('http'), fsx = require('fs'), px = require('path');
const ROOT = px.join(__dirname, '..', 'dist', 'web');
const recibido = [];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  if (q.method === 'POST' || q.method === 'OPTIONS') {           // hace de destino de los resúmenes
    let b = ''; q.on('data', c => (b += c));
    return q.on('end', () => { if (q.method === 'POST') recibido.push({ cuerpo: b, cabeceras: q.headers }); r.writeHead(204, { 'access-control-allow-origin': '*' }); r.end(); });
  }
  const f = px.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fsx.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[px.extname(f)] || 'application/octet-stream' }); r.end(fsx.readFileSync(f));
});
(async () => {
  let n = 0, bad = 0;
  const chk = (ok, name, det) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${det != null ? ': ' + det : ''}`); };
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  // La copia publicada no lleva destino: se prepara una variante que apunta a este servidor, como haría el build.
  const orig = fsx.readFileSync(px.join(ROOT, 'index.html'), 'utf8');
  chk(/const SFH_USO = \{"endpoint": ?""/.test(orig), 'la copia publicada no trae destino configurado y por lo tanto no envía nada');
  const conDestino = orig.replace(/const SFH_USO = \{[^\n]*?\};/, `const SFH_USO = {"endpoint":"${base}/uso","grupo":"prueba"};`);
  fsx.writeFileSync(px.join(ROOT, '_uso_prueba.html'), conDestino);
  const exe = fsx.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {};
  const b = await pw.chromium.launch(Object.assign({ args: ['--no-sandbox'] }, exe));
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  const pg = await ctx.newPage();

  // ── 1. Sin responder el aviso, no se envía nada, ni al ocultar la pestaña
  await pg.goto(`${base}/_uso_prueba.html`); await pg.waitForTimeout(2000);
  const avisoVisible = await pg.evaluate(() => { const d = document.querySelector('#uso-aviso'); return !!d && !d.hidden; });
  chk(avisoVisible, 'con destino configurado, la página pide permiso antes de enviar');
  await pg.evaluate(() => { USO.marcar('farmaco', 'paracetamol'); USO.cerrar(); });
  await pg.waitForTimeout(600);
  chk(recibido.length === 0, 'sin respuesta al aviso no se envía nada', `${recibido.length} envíos`);

  // ── 2. «No contar nada» borra y no envía
  await pg.evaluate(() => usoAccion('nada')); await pg.waitForTimeout(400);
  const traszero = await pg.evaluate(() => ({ ls: localStorage.getItem('sfh.uso.v1'), estado: USO.estado }));
  chk(recibido.length === 0 && traszero.estado === 'nada', 'elegir «no contar nada» no envía y deja el estado registrado', traszero.estado);

  // ── 3. «Solo contar aquí» cuenta pero no envía
  const pg2 = await (await b.newContext()).newPage();
  await pg2.goto(`${base}/_uso_prueba.html`); await pg2.waitForTimeout(1500);
  await pg2.evaluate(() => { usoAccion('solo-local'); USO.marcar('farmaco', 'vancomicina'); USO.marcar('condicion', 'erc'); USO.cerrar(); });
  await pg2.waitForTimeout(600);
  const local = await pg2.evaluate(() => USO.datos());
  chk(recibido.length === 0, '«solo contar aquí» no envía nada', `${recibido.length} envíos`);
  chk(local.farmacos.vancomicina === 1 && local.condiciones.erc === 1 && local.sesiones >= 1, 'los contadores locales registran fármacos, condiciones y sesiones');

  // ── 4. Con permiso, se envía exactamente un resumen con la forma esperada
  const pg3 = await (await b.newContext()).newPage();
  await pg3.goto(`${base}/_uso_prueba.html`); await pg3.waitForTimeout(1500);
  await pg3.evaluate(() => { USO.marcar('farmaco', 'metoprolol'); usoAccion('si'); });
  await pg3.waitForTimeout(800);
  chk(recibido.length === 1, 'con permiso se envía un resumen', `${recibido.length}`);
  const d = recibido.length ? JSON.parse(recibido[0].cuerpo) : {};
  chk(/^[0-9a-f]{16}$/.test(d.id || ''), 'el resumen lleva un identificador al azar de 16 dígitos', d.id);
  const esperadas = ['obra', 'version', 'huella', 'id', 'grupo', 'creado', 'dia', 'sesiones', 'minutos', 'dias', 'farmacos', 'condiciones', 'vistas', 'acciones', 'escenarios'];
  const sobran = Object.keys(d).filter(k => !esperadas.includes(k));
  chk(sobran.length === 0, 'el resumen no lleva ningún campo fuera de la lista declarada', sobran.join(',') || 'ninguno');
  chk(d.grupo === 'prueba' && d.farmacos.metoprolol === 1 && typeof d.minutos === 'number', 'el resumen lleva el grupo y los contadores', JSON.stringify(d.farmacos));
  const txt = recibido[0].cuerpo;
  chk(!/@|nombre|correo|apellido|rut/i.test(txt), 'el resumen no contiene texto libre ni datos de contacto');
  chk(!/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(txt), 'el resumen no contiene direcciones IP');
  // segundo cierre el mismo día: no debe duplicar
  await pg3.evaluate(() => USO.cerrar()); await pg3.waitForTimeout(500);
  chk(recibido.length === 1, 'no se envía más de un resumen por día y navegador', `${recibido.length}`);

  // ── 5. Ver y borrar
  const vista = await pg3.evaluate(() => { usoAccion('ver'); const p = document.querySelector('#uso-paquete'); return { visible: !p.hidden, txt: p.textContent.slice(0, 40) }; });
  chk(vista.visible && vista.txt.includes('obra'), 'la persona puede ver el contenido exacto que se enviaría');
  const borrado = await pg3.evaluate(() => { usoAccion('borrar'); return { ls: localStorage.getItem('sfh.uso.v1'), res: document.querySelector('#uso-resumen').textContent }; });
  chk(!borrado.ls || !/metoprolol/.test(borrado.ls), 'borrar elimina lo guardado en el navegador');
  await b.close(); srv.close(); fsx.unlinkSync(px.join(ROOT, '_uso_prueba.html'));
  console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
  process.exit(bad ? 1 : 0);
})();
