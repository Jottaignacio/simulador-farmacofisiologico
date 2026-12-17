/* CHARLIE · Simulador farmacofisiológico · puente de las apps de celular y tablet (Capacitor).
   Se carga en el encabezado de index.html, antes que la interfaz, solo en la copia que va dentro de las apps
   (movil/scripts/web.mjs). En la web publicada y en la app de escritorio no existe.

   Hace dos cosas, y nada más:
   1. Guardar planillas y reportes. Un WebView de teléfono no sabe «descargar» un archivo: se escribe en la carpeta
      temporal de la app y se abre la hoja de compartir del sistema, desde donde se guarda en Archivos, Drive o se
      envía por correo. La interfaz usa para esto el mismo puente que la app de escritorio (window.sfhDesktop.saveFile);
      el nombre es heredado, el puente sirve igual en cualquier envoltorio.
   2. Respaldar los datos locales. La interfaz guarda en localStorage, igual que en el navegador. El sistema puede
      vaciar ese almacenamiento cuando falta espacio (sobre todo iOS), así que cada escritura se copia también en las
      preferencias nativas de la app, que solo se borran al desinstalarla. Al abrir, si falta algo en localStorage y
      está en el respaldo, se repone y la página se recarga una vez.

   No toca el motor ni las tablas: la simulación es exactamente la de la web (misma huella).

   Punto de conexión con el servidor de datos: cuando la web gane inicio de sesión y sincronización (docs/SERVIDOR.md),
   las apps lo heredan al volver a armar www, porque usan la misma interfaz. Lo propio de las apps está en
   docs/MOVIL.md, sección «Servidor de datos». */
(function () {
  'use strict';
  var cap = window.Capacitor;
  if (!cap || !cap.registerPlugin || !(cap.isNativePlatform && cap.isNativePlatform())) return;

  var Filesystem = cap.registerPlugin('Filesystem');
  var Share = cap.registerPlugin('Share');
  var Preferences = cap.registerPlugin('Preferences');

  // ── 1. Guardar archivos con la hoja de compartir ───────────────────────────────────────────────────────────────────
  var limpio = function (n) { return String(n || 'archivo.txt').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120); };
  var cancelado = function (e) { return /cancel/i.test(String((e && (e.message || e.errorMessage)) || e)); };
  function saveFile(o) {
    var nombre = limpio(o && o.filename), datos = String((o && o.data) || '');
    return Filesystem.writeFile({ path: 'exportados/' + nombre, data: datos, directory: 'CACHE', encoding: 'utf8', recursive: true })
      .then(function () { return Filesystem.getUri({ path: 'exportados/' + nombre, directory: 'CACHE' }); })
      .then(function (r) { return Share.share({ title: nombre, files: [r.uri], dialogTitle: 'Guardar o enviar ' + nombre }); })
      .then(function () { return { path: nombre }; })
      .catch(function (e) {
        var err = new Error(cancelado(e) ? 'declined' : 'error');
        err.code = cancelado(e) ? 'declined' : 'error';
        throw err;
      });
  }
  window.sfhDesktop = { saveFile: saveFile, movil: true };

  // Una línea en el registro del sistema cuando la página terminó de arrancar, con el resultado de la verificación del
  // sello: la prueba automática de las apps (movil/scripts/probar_android.sh) la busca para saber que la app abrió de
  // verdad y con el motor sellado. No sale del dispositivo.
  window.addEventListener('load', function () {
    var t0 = Date.now();
    (function mirar() {
      var st = document.getElementById('sello-estado'), txt = st ? st.textContent : '';
      if (/verificada|NO coincide|no se puede/.test(txt) || Date.now() - t0 > 20000) {
        var h = document.querySelector('meta[name=sfh-huella]');
        console.info('CHARLIE-MOVIL listo · huella ' + (h ? h.content : '?') + ' · ' + (txt || 'sin estado del sello'));
      } else setTimeout(mirar, 250);
    })();
  });

  // ── 2. Respaldo de localStorage en las preferencias nativas ────────────────────────────────────────────────────────
  var ls;
  try { ls = window.localStorage; } catch (e) { return; }
  var proto = Object.getPrototypeOf(ls);
  var set0 = proto.setItem, del0 = proto.removeItem, clear0 = proto.clear;
  var falla = function () { };
  proto.setItem = function (k, v) {
    set0.call(this, k, v);
    if (this === ls) Preferences.set({ key: String(k), value: String(v) }).catch(falla);
  };
  proto.removeItem = function (k) {
    del0.call(this, k);
    if (this === ls) Preferences.remove({ key: String(k) }).catch(falla);
  };
  proto.clear = function () {
    clear0.call(this);
    if (this === ls) Preferences.clear().catch(falla);
  };

  Preferences.keys().then(function (r) {
    var guardadas = (r && r.keys) || [], faltan = guardadas.filter(function (k) { return ls.getItem(k) === null; });
    // Lo que hay en localStorage manda y se vuelve a respaldar tal cual (cubre los datos de antes de esta versión).
    for (var i = 0; i < ls.length; i++) {
      var k = ls.key(i);
      Preferences.set({ key: k, value: ls.getItem(k) }).catch(falla);
    }
    if (!faltan.length) return;
    return Promise.all(faltan.map(function (k) {
      return Preferences.get({ key: k }).then(function (x) { if (x && x.value != null) set0.call(ls, k, x.value); });
    })).then(function () {
      // Una sola recarga, para que la interfaz arranque ya con los datos repuestos.
      if (!sessionStorage.getItem('charlie.repuesto')) { sessionStorage.setItem('charlie.repuesto', '1'); location.reload(); }
    });
  }).catch(falla);
})();
