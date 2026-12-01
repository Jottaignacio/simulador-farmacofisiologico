// Carga engine.js en un contexto aislado y expone cualquier función o constante de nivel superior: require('./ld.js')(['tdmFit', ...])
const fs = require('fs'), vm = require('vm'), path = require('path');
module.exports = (names, file) => { const ctx = { console, Math, Float32Array, Float64Array, Object, Array, JSON, Number, String, isFinite, isNaN, Date, Map, Set, Error, RegExp, Boolean, Symbol, module: {} }; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file || path.join(__dirname, '..', 'engine.js'), 'utf8') + ';initCref();globalThis.__X={' + names.join(',') + '}', ctx); return ctx.__X; };
