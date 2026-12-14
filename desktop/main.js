'use strict';
/* CHARLIE · Simulador farmacofisiológico · app de escritorio (Electron).
   - Sirve la página desde un protocolo propio (sfh://app/) para que las láminas y el índice del atlas se puedan leer
     con fetch, cosa que file:// no permite.
   - Sin red: la página no carga nada de internet y la ventana bloquea toda navegación fuera de sfh://.
   - Los registros del modo evaluación se guardan en un JSON en la carpeta de datos del usuario; el menú Archivo
     permite respaldarlos e importarlos.
   - Las planillas se guardan con el diálogo nativo de «Guardar como». */
const { app, BrowserWindow, protocol, net, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path'), fs = require('fs'), url = require('url');

const WEB = path.join(__dirname, 'web');
// carpeta de datos alternativa (las pruebas automáticas arrancan siempre con una limpia)
if (process.env.SFH_USER_DATA) app.setPath('userData', process.env.SFH_USER_DATA);
// Desde 1.0.0-rc.2 el nombre interno del programa va sin tilde: en macOS 26 el ejecutable con «ó» se cerraba al
// abrirse (docs/FIRMA.md). Windows y Linux siguen usando la carpeta de datos de la rc.1, la que lleva tilde, para que
// nadie pierda los registros del modo evaluación. En macOS la rc.1 nunca llegó a abrir, así que no hay nada que conservar.
// Desde 1.0.0-rc.3 la app se llama CHARLIE, pero los datos siguen en la carpeta de siempre de cada sistema, para que el
// cambio de nombre no haga perder ningún registro: con tilde en Windows y Linux, sin tilde en macOS (la de la rc.2).
else app.setPath('userData', path.join(app.getPath('appData'), process.platform === 'darwin' ? 'Simulador Farmacofisiologico' : 'Simulador Farmacofisiológico'));
protocol.registerSchemesAsPrivileged([{ scheme: 'sfh', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// --- almacenamiento en archivo ---
const storeFile = () => path.join(app.getPath('userData'), 'registros.json');
let store = {};
const loadStore = () => { try { store = JSON.parse(fs.readFileSync(storeFile(), 'utf8')) || {}; } catch (e) { store = {}; } };
const saveStore = () => { try { fs.mkdirSync(path.dirname(storeFile()), { recursive: true }); fs.writeFileSync(storeFile() + '.tmp', JSON.stringify(store)); fs.renameSync(storeFile() + '.tmp', storeFile()); } catch (e) { console.error('no se pudo guardar', e); } };
ipcMain.on('store:get', (e, k) => { e.returnValue = Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; });
ipcMain.on('store:set', (e, k, v) => { store[k] = String(v); saveStore(); e.returnValue = true; });
ipcMain.on('store:del', (e, k) => { delete store[k]; saveStore(); e.returnValue = true; });
ipcMain.on('app:version', e => { e.returnValue = app.getVersion(); });

// --- guardar archivo con diálogo nativo ---
ipcMain.handle('file:save', async (e, { filename, data }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), filename), filters: [{ name: 'Planilla CSV', extensions: ['csv'] }, { name: 'Todos los archivos', extensions: ['*'] }] });
  if (r.canceled || !r.filePath) { const err = new Error('declined'); err.code = 'declined'; throw err; }
  fs.writeFileSync(r.filePath, data, 'utf8');
  return { path: r.filePath };
});

function menu(win) {
  const t = [
    { label: 'Archivo', submenu: [
      { label: 'Respaldar registros de evaluación…', click: async () => {
        const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), `respaldo_simulador_${new Date().toISOString().slice(0, 10)}.json`), filters: [{ name: 'JSON', extensions: ['json'] }] });
        if (!r.canceled && r.filePath) fs.writeFileSync(r.filePath, JSON.stringify(store, null, 1));
      } },
      { label: 'Importar respaldo…', click: async () => {
        const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
        if (r.canceled || !r.filePaths[0]) return;
        try { const j = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); if (typeof j !== 'object' || Array.isArray(j)) throw new Error('formato');
          const ok = await dialog.showMessageBox(win, { type: 'question', buttons: ['Reemplazar', 'Cancelar'], defaultId: 1, message: 'Reemplazar los registros actuales por los del respaldo?' });
          if (ok.response === 0) { store = Object.fromEntries(Object.entries(j).map(([k, v]) => [k, String(v)])); saveStore(); win.reload(); } }
        catch (e) { dialog.showErrorBox('No se pudo importar', 'El archivo no es un respaldo del simulador.'); }
      } },
      { label: 'Mostrar carpeta de datos', click: () => shell.showItemInFolder(storeFile()) },
      { type: 'separator' }, { role: 'quit', label: 'Salir' }] },
    { label: 'Ver', submenu: [{ role: 'reload', label: 'Recargar' }, { role: 'resetZoom', label: 'Tamaño real' }, { role: 'zoomIn', label: 'Acercar' }, { role: 'zoomOut', label: 'Alejar' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Pantalla completa' }] },
    { label: 'Ayuda', submenu: [{ label: `Versión ${app.getVersion()}`, enabled: false }, { label: 'Uso previsto y créditos', click: () => win.webContents.executeJavaScript("document.getElementById('usobtn') && document.getElementById('usobtn').click()") }] },
  ];
  if (process.platform === 'darwin') t.unshift({ role: 'appMenu' });
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

app.whenReady().then(() => {
  loadStore();
  protocol.handle('sfh', req => {
    const p = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
    const f = path.normalize(path.join(WEB, p));
    if (!f.startsWith(WEB)) return new Response('no', { status: 403 });
    return net.fetch(url.pathToFileURL(f).toString());
  });
  const win = new BrowserWindow({ width: 1440, height: 920, minWidth: 900, minHeight: 600, title: 'CHARLIE · Simulador farmacofisiológico', backgroundColor: '#EDF1F0',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  // nada fuera de la app: los enlaces a DOI y fuentes se abren en el navegador del sistema
  win.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https?:/.test(u)) shell.openExternal(u); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith('sfh://')) { e.preventDefault(); if (/^https?:/.test(u)) shell.openExternal(u); } });
  menu(win);
  // Prueba de apertura de los instaladores (.github/scripts/probar_instalador.sh): con SFH_PRUEBA definida, al terminar
  // de cargar la página deja en ese archivo lo que la página muestra, para comprobar que abrió de verdad.
  if (process.env.SFH_PRUEBA) win.webContents.once('did-finish-load', async () => {
    let huella = null; try { huella = await win.webContents.executeJavaScript("(document.querySelector('meta[name=sfh-huella]')||{}).content||null"); } catch (e) {}
    fs.writeFileSync(process.env.SFH_PRUEBA, JSON.stringify({ url: win.webContents.getURL(), titulo: win.getTitle(), version: app.getVersion(), huella, datos: app.getPath('userData'), plataforma: process.platform }));
  });
  win.loadURL('sfh://app/index.html');
});
app.on('window-all-closed', () => app.quit());
