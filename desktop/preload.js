'use strict';
// Puente mínimo entre la página y el proceso principal: almacenamiento de registros, guardar archivos y versión.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sfhDesktop', {
  version: ipcRenderer.sendSync('app:version'),
  store: {
    get: k => ipcRenderer.sendSync('store:get', String(k)),
    set: (k, v) => ipcRenderer.sendSync('store:set', String(k), String(v)),
    del: k => ipcRenderer.sendSync('store:del', String(k)),
  },
  saveFile: ({ filename, data }) => ipcRenderer.invoke('file:save', { filename: String(filename), data: String(data) })
    .catch(e => { const err = new Error(/declined/.test(String(e && e.message)) ? 'declined' : 'error'); err.code = /declined/.test(String(e && e.message)) ? 'declined' : 'error'; throw err; }),
});
