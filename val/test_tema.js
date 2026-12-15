'use strict';
// Batería del tema claro/oscuro (navegador real). Uso: python3 -I val/build.py && node val/test_tema.js [ruta/a/index.html]
// Comprueba que el tema no solo cambie de color, sino que se comporte:
// · sin elección guardada sigue al sistema, y lo sigue también si el sistema cambia con la página abierta;
// · el botón cambia el tema, y el icono y la etiqueta acompañan (en oscuro ofrece el sol, en claro la luna);
// · la elección se recuerda al recargar y manda sobre el sistema;
// · el tema guardado se aplica antes de que exista el cuerpo de la página, de modo que no hay destello claro;
// · el contraste de texto sobre fondo cumple 4.5:1 en ambos temas, y el botón del encabezado hace lo mismo que el de la portada.
let pw; try { pw = require(process.env.PLAYWRIGHT || 'playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const http = require('http'), fsx = require('fs'), px = require('path');
const FILE = process.argv[2] || px.join(__dirname, '..', 'dist', 'web', 'index.html');
const ROOT = px.dirname(px.resolve(FILE)), PAGE = px.basename(FILE);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const f = px.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fsx.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[px.extname(f)] || 'application/octet-stream' }); fsx.createReadStream(f).pipe(r); });

// contraste WCAG entre dos colores rgb() tal como los calcula el navegador
const lum = c => { const v = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const rgb = s => { const m = String(s).match(/-?[\d.]+/g) || []; return [+m[0] || 0, +m[1] || 0, +m[2] || 0]; };
const contraste = (a, b) => { const la = lum(rgb(a)), lb = lum(rgb(b)); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };

(async () => {
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const URL = `http://127.0.0.1:${srv.address().port}/${PAGE}`;
  const exe = fsx.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {};
  const b = await pw.chromium.launch(Object.assign({ args: ['--no-sandbox'] }, exe));
  const errs = []; let n = 0, bad = 0;
  const chk = (ok, name, det) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${det != null ? ': ' + det : ''}`); };
  // deja constancia de qué tema había cuando apareció el cuerpo: ahí solo pudo actuar el guion del encabezado
  const TEMPRANO = `window.__temaTemprano = null; new MutationObserver((m, o) => { if (document.body) { window.__temaTemprano = document.documentElement.dataset.theme || ''; o.disconnect(); } }).observe(document, { childList: true, subtree: true });`;
  const abrir = async (ctx) => {
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
    pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
    await pg.addInitScript(TEMPRANO);
    await pg.goto(URL); await pg.waitForTimeout(1500);
    await pg.evaluate(() => { const d = document.getElementById('uso'); if (d && d.open) d.close(); });
    return pg;
  };
  const estado = pg => pg.evaluate(() => {
    const cs = getComputedStyle(document.documentElement), bt = document.getElementById('temabtn-portada');
    const vis = el => el && getComputedStyle(el).display !== 'none';
    // las variables guardan el color como se escribió (#rrggbb): se resuelven en un elemento real para compararlas
    const color = valor => { const s = document.createElement('span'); s.style.color = valor; document.body.appendChild(s);
      const c = getComputedStyle(s).color; s.remove(); return c; };
    const vr = nombre => color(cs.getPropertyValue(nombre).trim());
    return { tema: document.documentElement.dataset.theme || '', temprano: window.__temaTemprano,
      fondo: getComputedStyle(document.body).backgroundColor, tinta: getComputedStyle(document.body).color,
      superficie: vr('--surface'), apagado: vr('--muted'), acento: vr('--accent'), acentoTinta: vr('--accent-ink'),
      esquema: cs.colorScheme, sol: vis(bt.querySelector('.t-sol')), luna: vis(bt.querySelector('.t-luna')),
      etiqueta: bt.getAttribute('aria-label'), guardado: localStorage.getItem('sfh.tema'),
      botones: document.querySelectorAll('.tema-btn').length };
  });

  // 1 · sin elección guardada, el sistema manda
  const claro = await b.newContext({ colorScheme: 'light' }); let pg = await abrir(claro);
  let e = await estado(pg);
  chk(e.tema === 'light' && !e.guardado, 'sin elección guardada y con el sistema en claro, la página abre en claro', `${e.tema}, guardado ${e.guardado}`);
  chk(e.botones === 2, 'hay un botón de tema en la portada y otro en el encabezado', e.botones);
  chk(e.luna && !e.sol && /oscuro/i.test(e.etiqueta), 'en claro el botón muestra la luna y ofrece pasar a oscuro', `luna ${e.luna}, sol ${e.sol}, «${e.etiqueta}»`);
  const cl = { fondo: e.fondo, tinta: e.tinta, apagado: e.apagado, superficie: e.superficie, acento: e.acento, acentoTinta: e.acentoTinta };

  // 2 · el botón cambia el tema y el icono acompaña
  await pg.click('#temabtn-portada'); await pg.waitForTimeout(300);
  e = await estado(pg);
  chk(e.tema === 'dark' && e.guardado === 'oscuro', 'el botón pasa a oscuro y lo recuerda', `${e.tema}, guardado ${e.guardado}`);
  chk(e.sol && !e.luna && /claro/i.test(e.etiqueta), 'en oscuro el botón muestra el sol y ofrece volver a claro', `sol ${e.sol}, luna ${e.luna}, «${e.etiqueta}»`);
  chk(e.fondo !== cl.fondo && e.tinta !== cl.tinta, 'el fondo y la tinta cambian de verdad', `${cl.fondo} → ${e.fondo}`);
  chk(/dark/.test(e.esquema), 'el esquema de color del navegador acompaña (formularios y barras)', e.esquema);
  const os = { fondo: e.fondo, tinta: e.tinta, apagado: e.apagado, superficie: e.superficie, acento: e.acento, acentoTinta: e.acentoTinta };

  // 3 · la elección se recuerda y se aplica antes de que exista el cuerpo (sin destello)
  await pg.reload(); await pg.waitForTimeout(1200);
  e = await estado(pg);
  chk(e.tema === 'dark', 'al recargar sigue en oscuro aunque el sistema esté en claro', e.tema);
  chk(e.temprano === 'dark', 'el tema ya está puesto cuando aparece el cuerpo de la página (sin destello claro)', `al aparecer el cuerpo: «${e.temprano}»`);

  // 4 · el botón del encabezado hace lo mismo (está detrás de la portada: hay que entrar primero)
  await pg.click('[data-portada="libre"]'); await pg.waitForTimeout(400);
  await pg.click('#temabtn'); await pg.waitForTimeout(300);
  e = await estado(pg);
  chk(e.tema === 'light' && e.guardado === 'claro', 'el botón del encabezado también cambia el tema', `${e.tema}, guardado ${e.guardado}`);
  await pg.close(); await claro.close();

  // 5 · con el sistema en oscuro y sin elección, abre en oscuro
  const oscuro = await b.newContext({ colorScheme: 'dark' }); pg = await abrir(oscuro);
  e = await estado(pg);
  chk(e.tema === 'dark' && !e.guardado, 'sin elección guardada y con el sistema en oscuro, la página abre en oscuro', `${e.tema}, guardado ${e.guardado}`);
  // y si el sistema cambia con la página abierta, la sigue
  await pg.emulateMedia({ colorScheme: 'light' }); await pg.waitForTimeout(300);
  e = await estado(pg);
  chk(e.tema === 'light', 'si el sistema cambia con la página abierta y no hay elección, la página lo sigue', e.tema);
  await pg.close(); await oscuro.close();

  // 6 · contraste en los dos temas
  for (const [nombre, p] of [['claro', cl], ['oscuro', os]]) {
    const c1 = contraste(p.tinta, p.fondo), c2 = contraste(p.apagado, p.superficie), c3 = contraste(p.acentoTinta, p.acento);
    chk(c1 >= 4.5, `tema ${nombre}: el texto principal contrasta con el fondo`, c1.toFixed(2) + ':1');
    chk(c2 >= 4.5, `tema ${nombre}: el texto apagado contrasta con la superficie`, c2.toFixed(2) + ':1');
    chk(c3 >= 4.5, `tema ${nombre}: el texto del botón principal contrasta con su relleno`, c3.toFixed(2) + ':1');
  }

  chk(!errs.length, 'sin errores de consola', errs.slice(0, 5).join(' | ') || 'ninguno');
  console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`);
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
