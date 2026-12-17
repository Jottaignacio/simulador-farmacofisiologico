// Prueba del puente de las apps (movil.js) sin teléfono: un Capacitor de mentira registra cada llamada nativa.
// Uso: node movil/scripts/prueba_puente.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const fuente = readFileSync(join(dirname(dirname(fileURLToPath(import.meta.url))), 'movil.js'), 'utf8');

class Almacen {
  constructor(d = {}) { this.d = { ...d }; }
  get length() { return Object.keys(this.d).length; }
  key(i) { return Object.keys(this.d)[i] ?? null; }
  getItem(k) { return Object.prototype.hasOwnProperty.call(this.d, k) ? this.d[k] : null; }
  setItem(k, v) { this.d[k] = String(v); }
  removeItem(k) { delete this.d[k]; }
  clear() { this.d = {}; }
}

function montar({ local = {}, prefs = {}, nativo = true, compartir = () => Promise.resolve({}) } = {}) {
  const llamadas = [], P = { ...prefs };
  const plugins = {
    Filesystem: {
      writeFile: o => (llamadas.push(['writeFile', o]), Promise.resolve({ uri: 'file:///cache/' + o.path })),
      getUri: o => (llamadas.push(['getUri', o]), Promise.resolve({ uri: 'file:///cache/' + o.path })),
    },
    Share: { share: o => (llamadas.push(['share', o]), compartir(o)) },
    Preferences: {
      set: o => (P[o.key] = o.value, Promise.resolve()),
      get: o => Promise.resolve({ value: P[o.key] ?? null }),
      remove: o => (delete P[o.key], Promise.resolve()),
      keys: () => Promise.resolve({ keys: Object.keys(P) }),
      clear: () => { for (const k in P) delete P[k]; return Promise.resolve(); },
    },
  };
  const ls = new Almacen(local), ss = new Almacen();
  let recargas = 0;
  const window = {
    Capacitor: { isNativePlatform: () => nativo, registerPlugin: n => plugins[n] },
    localStorage: ls, addEventListener() {},
  };
  const ctx = { window, localStorage: ls, sessionStorage: ss, location: { reload: () => recargas++ }, console, Promise, setTimeout, Date, Object, document: {} };
  vm.createContext(ctx);
  vm.runInContext(fuente, ctx);
  return { window, ls, P, llamadas, recargas: () => recargas };
}
const pausa = () => new Promise(r => setTimeout(r, 20));
let n = 0; const ok = m => { n++; console.log(`  ✓ ${m}`); };

// Fuera de una app nativa (web publicada) no hace nada.
{ const m = montar({ nativo: false }); assert.equal(m.window.sfhDesktop, undefined); ok('en el navegador no se activa'); }

// Guardar un archivo: lo escribe en la caché y abre la hoja de compartir.
{
  const m = montar();
  const r = await m.window.sfhDesktop.saveFile({ filename: 'eval/../planilla.csv', data: 'a;b' });
  const [w, u, s] = m.llamadas;
  assert.equal(w[0], 'writeFile'); assert.equal(w[1].directory, 'CACHE'); assert.equal(w[1].encoding, 'utf8');
  assert.equal(w[1].data, 'a;b'); assert.ok(!w[1].path.slice('exportados/'.length).includes('/'), 'el nombre no puede salir de la carpeta');
  assert.equal(u[0], 'getUri'); assert.equal(s[0], 'share'); assert.deepEqual([...s[1].files], ['file:///cache/' + w[1].path]);
  assert.equal(r.path, w[1].path.slice('exportados/'.length));
  ok('guardar escribe en la caché y abre compartir');
}
// Cancelar la hoja de compartir es «declined», como el diálogo de la app de escritorio.
{
  const m = montar({ compartir: () => Promise.reject(new Error('Share canceled')) });
  await assert.rejects(m.window.sfhDesktop.saveFile({ filename: 'x.csv', data: '' }), e => e.code === 'declined');
  const m2 = montar({ compartir: () => Promise.reject(new Error('boom')) });
  await assert.rejects(m2.window.sfhDesktop.saveFile({ filename: 'x.csv', data: '' }), e => e.code === 'error');
  ok('cancelar es declined; otro error es error');
}
// No expone almacenamiento propio: la interfaz sigue usando localStorage, igual que en la web.
{ const m = montar(); assert.equal(m.window.sfhDesktop.store, undefined); assert.equal(m.window.sfhDesktop.version, undefined); ok('la interfaz sigue en localStorage'); }

// Cada escritura en localStorage queda respaldada.
{
  const m = montar(); await pausa();
  m.ls.setItem('sfh.reportes', '[1]'); m.ls.setItem('sfh.tema', 'oscuro'); m.ls.removeItem('sfh.tema'); await pausa();
  assert.deepEqual(m.P, { 'sfh.reportes': '[1]' });
  m.ls.clear(); await pausa(); assert.deepEqual(m.P, {});
  ok('escribir, borrar y vaciar se respaldan');
}
// Lo que ya estaba en localStorage antes de esta versión se respalda al abrir, sin recargar.
{
  const m = montar({ local: { 'sfh.tema': 'claro' } }); await pausa();
  assert.equal(m.P['sfh.tema'], 'claro'); assert.equal(m.recargas(), 0);
  ok('respalda lo previo sin recargar');
}
// Si el sistema vació localStorage, se repone desde el respaldo y se recarga una sola vez.
{
  const m = montar({ prefs: { 'sfh.reportes': '[9]', 'sfh.tema': 'oscuro' } }); await pausa();
  assert.equal(m.ls.getItem('sfh.reportes'), '[9]'); assert.equal(m.ls.getItem('sfh.tema'), 'oscuro'); assert.equal(m.recargas(), 1);
  ok('repone desde el respaldo y recarga una vez');
}
// Lo que está en ambos lados no se pisa: manda localStorage.
{
  const m = montar({ local: { 'sfh.tema': 'claro' }, prefs: { 'sfh.tema': 'oscuro' } }); await pausa();
  assert.equal(m.ls.getItem('sfh.tema'), 'claro'); assert.equal(m.P['sfh.tema'], 'claro'); assert.equal(m.recargas(), 0);
  ok('no pisa lo que ya está en localStorage y actualiza el respaldo');
}
console.log(`puente de las apps: ${n} controles aprobados`);
