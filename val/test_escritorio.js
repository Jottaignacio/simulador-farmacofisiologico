'use strict';
/* App de escritorio: arranca de verdad la app Electron y comprueba lo que solo existe ahí.
   Uso: (cd desktop && npm run web) && xvfb-run -a node val/test_escritorio.js
   Requiere playwright (variable PLAYWRIGHT o /opt/npm-tools/node_modules/playwright). */
const path = require('path');
let pw; try { pw = require(process.env.PLAYWRIGHT || 'playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const dir = path.join(__dirname, '..', 'desktop');
const exe = require(path.join(dir, 'node_modules', 'electron'));
(async () => {
  let n = 0, bad = 0; const chk = (ok, q, v) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${q}: ${v}`); };
  const errs = [], fuera = [];
  const app = await pw._electron.launch({ executablePath: exe, args: [dir, '--no-sandbox'], env: Object.assign({}, process.env, { ELECTRON_DISABLE_SECURITY_WARNINGS: '1', SFH_USER_DATA: require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'sfh-prueba-')) }) });
  const win = await app.firstWindow();
  win.on('pageerror', e => errs.push(e.message)); win.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  win.on('request', r => { const u = r.url(); if (!/^(sfh|data|blob):/.test(u)) fuera.push(u); });
  await win.waitForLoadState('load'); await win.waitForTimeout(4000);
  const r = await win.evaluate(async () => {
    const o = {};
    o.url = location.href; o.desk = !!window.sfhDesktop; o.ver = window.sfhDesktop && window.sfhDesktop.version; o.appver = (document.getElementById('appver') || {}).textContent;
    o.dlgOpen = !!document.querySelector('dialog#uso[open]');
    const d = document.getElementById('uso'); if (d && d.open) d.close();
    await document.fonts.ready; o.font = document.fonts.check('600 14px "IBM Plex Sans"') && document.fonts.check('italic 20px "Instrument Serif"');
    o.fontLoaded = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family).filter((v, i, a) => a.indexOf(v) === i);
    o.atlas = (document.querySelector('.atlas-readout') || {}).textContent || '';
    window.sfhDesktop.store.set('prueba.k', 'v1'); o.store = window.sfhDesktop.store.get('prueba.k'); window.sfhDesktop.store.del('prueba.k'); o.storeDel = window.sfhDesktop.store.get('prueba.k');
    o.presets = typeof PRESETS !== 'undefined' ? PRESETS.length : 0;
    let fallos = 0; for (let i = 0; i < PRESETS.length; i += 7) { try { loadPreset(i); renderAll(); } catch (e) { fallos++; } } o.fallos = fallos;
    o.csvNota = typeof evalCSVText === 'function' ? (S.evLog = [{ t: Date.now(), al: 'x', caso: 'c', seed: 1, pac: 'p', reg: 'r', total: 50, nivel: 'n', r: [] }], /Uso docente/.test(evalCSVText())) : false;
    return o;
  });
  chk(r.url.startsWith('sfh://app/'), 'la página se sirve desde el protocolo propio', r.url);
  chk(r.desk && /^\d+\.\d+\.\d+/.test(r.ver) && r.appver === 'v' + r.ver, 'el puente de escritorio entrega la versión y la página la muestra', `${r.ver} · ${r.appver}`);
  chk(r.dlgOpen, 'el aviso de uso previsto aparece al abrir por primera vez', String(r.dlgOpen));
  chk(r.font, 'las tipografías se cargan desde la propia app', r.fontLoaded.join(', '));
  chk(!/Cargando/.test(r.atlas) && r.atlas.length > 0, 'el atlas corporal carga sus láminas', r.atlas.slice(0, 80));
  chk(r.store === 'v1' && r.storeDel === null, 'los registros se guardan y se borran en el archivo de datos', `${r.store} / ${r.storeDel}`);
  chk(r.presets >= 140 && r.fallos === 0, 'los escenarios cargan dentro de la app', `${r.presets} escenarios, ${r.fallos} fallos en la muestra`);
  chk(r.csvNota, 'la planilla exportada lleva la nota de uso previsto', String(r.csvNota));
  chk(!fuera.length, 'la app no pide nada a internet', fuera.slice(0, 3).join(' ') || 'ninguna petición externa');
  chk(!errs.length, 'sin errores de consola', errs.slice(0, 3).join(' | ') || 'ninguno');
  // el aviso no vuelve a aparecer tras aceptarlo
  await win.reload(); await win.waitForTimeout(2500);
  const again = await win.evaluate(() => !!document.querySelector('dialog#uso[open]'));
  chk(!again, 'el aviso no reaparece en la misma versión una vez aceptado', String(again));
  await win.evaluate(() => window.sfhDesktop.store.del('sfh.usoPrevisto.' + window.sfhDesktop.version));
  await app.close();
  console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
