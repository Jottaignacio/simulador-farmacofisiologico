'use strict';
// Batería del sello de la obra (navegador real, igual que la de interfaz).
// Uso: python3 -I val/build.py && node val/test_sello.js [ruta/a/index.html]
// Comprueba que el artefacto publicado lleve la autoría y la huella donde deben estar, que la página recalcule la
// huella del motor y la declare verificada, que la nota de todo archivo exportado lleve el sello y su marca invisible,
// y que la marca de agua de impresión esté armada desde el propio sello. Lo que el sello hace y no hace: docs/SELLO.md.
let pw; try { pw = require(process.env.PLAYWRIGHT || 'playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const http = require('http'), fsx = require('fs'), px = require('path');
const FILE = process.argv[2] || px.join(__dirname, '..', 'dist', 'web', 'index.html');
const ROOT = px.dirname(px.resolve(FILE)), PAGE = px.basename(FILE);
const SELLO = JSON.parse(fsx.readFileSync(px.join(__dirname, '..', 'SELLO.json'), 'utf8'));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const f = px.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fsx.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[px.extname(f)] || 'application/octet-stream' }); r.end(fsx.readFileSync(f)); });
(async () => {
  let n = 0, bad = 0;
  const chk = (ok, name, det) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${det != null ? ': ' + det : ''}`); };
  // ── 1. El archivo, leído como texto: lo que sobrevive a copiar y pegar el fuente
  const txt = fsx.readFileSync(px.resolve(FILE), 'utf8');
  chk(txt.startsWith('<!--') && txt.includes(SELLO.autor) && txt.includes(SELLO.huella), 'el archivo abre con el comentario del sello', SELLO.huella);
  chk(txt.includes('name="author" content="' + SELLO.autor + '"'), 'el encabezado declara la autoría en una etiqueta meta');
  chk(txt.includes('name="sfh-huella" content="' + SELLO.huella + '"'), 'el encabezado declara la huella en una etiqueta meta');
  chk(txt.includes('data-sello="'), 'el cuerpo lleva el texto de la marca de agua de impresión');
  chk(txt.includes('/*SFH-MOTOR:inicio*/') && txt.includes('/*SFH-MOTOR:fin*/'), 'el motor está entre marcas para poder recalcular su huella');
  chk(txt.includes(SELLO.huellaMotor), 'el archivo lleva la huella completa del motor, contra la que se compara');
  // ── 2. La página en el navegador
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const URL = `http://127.0.0.1:${srv.address().port}/${PAGE}`;
  const exe = fsx.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {};
  const b = await pw.chromium.launch(Object.assign({ args: ['--no-sandbox'] }, exe));
  const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await pg.goto(URL); await pg.waitForTimeout(2500);
  const r = await pg.evaluate(() => ({
    linea: (document.querySelector('#sello') || {}).textContent || '',
    estado: (document.querySelector('#sello-estado') || {}).textContent || '',
    clase: (document.querySelector('#sello-estado') || {}).className || '',
    nota: typeof USO_NOTA === 'string' ? USO_NOTA : '',
    agua: (document.body.getAttribute('data-sello') || ''),
    sello: typeof SELLO !== 'undefined' ? SELLO : null
  }));
  chk(r.linea.includes(SELLO.autor) && r.linea.includes(SELLO.huella), 'el pie muestra autoría, versión y huella', r.linea.slice(0, 90));
  chk(r.clase.includes('ok') && /verificada/.test(r.estado), 'la página recalcula la huella del motor y la declara verificada', r.estado);
  chk(r.nota.includes(SELLO.huella) && r.nota.includes(SELLO.autor), 'la nota de todo archivo exportado lleva el sello');
  const zw = /⁠([​‌]+)⁠/.exec(r.nota);
  const hex = zw ? [...zw[1]].map(c => (c === '‌' ? '1' : '0')).join('').match(/.{4}/g).map(b => parseInt(b, 2).toString(16)).join('') : null;
  chk(hex === SELLO.huella, 'la nota lleva además la marca invisible de la compilación', hex || 'no se encontró');
  chk(r.agua.includes(SELLO.huella) && r.agua.includes(SELLO.autor), 'la marca de agua de impresión viene del propio sello', r.agua.slice(0, 80));
  // ── 3. Un motor alterado tiene que delatarse
  const mal = txt.replace('/*SFH-MOTOR:inicio*/', '/*SFH-MOTOR:inicio*/\n/* copia alterada */');
  const f2 = px.join(ROOT, '_sello_alterado.html'); fsx.writeFileSync(f2, mal);
  const pg2 = await b.newPage(); await pg2.goto(`http://127.0.0.1:${srv.address().port}/_sello_alterado.html`); await pg2.waitForTimeout(2500);
  const r2 = await pg2.evaluate(() => ({ estado: (document.querySelector('#sello-estado') || {}).textContent || '', clase: (document.querySelector('#sello-estado') || {}).className || '' }));
  fsx.unlinkSync(f2);
  chk(r2.clase.includes('bad') && /NO coincide/.test(r2.estado), 'una copia con el motor modificado queda delatada por la propia página', r2.estado.slice(0, 80));
  await b.close(); srv.close();
  console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
  process.exit(bad ? 1 : 0);
})();
