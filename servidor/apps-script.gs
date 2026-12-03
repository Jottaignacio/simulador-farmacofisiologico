/* ====================================================================================================================
   Alternativa sin infraestructura: Google Apps Script. Los resúmenes caen en una hoja de cálculo tuya, una fila por
   navegador, y la hoja «Informe» muestra el agregado con fórmulas que puedes ajustar a mano.

   Despliegue, en cinco pasos:
     1. Crear una hoja de cálculo nueva en tu Drive.
     2. Extensiones → Apps Script, y pegar este archivo.
     3. Implementar → Nueva implementación → Aplicación web. Ejecutar como: yo. Quién tiene acceso: cualquier persona.
     4. Copiar la URL /exec que entrega.
     5. Compilar el simulador apuntando ahí:
          SFH_USO_ENDPOINT=https://script.google.com/macros/s/..../exec python3 -I val/build.py

   Nota honesta sobre privacidad: Apps Script no te entrega la IP de quien envía, así que no queda registrada en la
   hoja; Google, como operador, sí ve la petición. Eso no lo decide este código. Si quieres evitar ese intermediario,
   usa servidor/worker.js en una cuenta propia de Cloudflare.
   ==================================================================================================================== */
var HOJA = 'uso';

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    if (!/^[0-9a-f]{8,32}$/.test(String(d.id || ''))) return salida({ error: 'sin identificador válido' });
    var sh = hoja();
    var cols = ['id', 'grupo', 'version', 'huella', 'creado', 'dia', 'sesiones', 'minutos', 'dias', 'farmacos', 'condiciones', 'vistas', 'acciones', 'escenarios'];
    var fila = cols.map(function (c) {
      var v = d[c];
      if (v && typeof v === 'object') return JSON.stringify(v).slice(0, 4000);     // conteos por clave, como texto
      if (typeof v === 'number') return Math.max(0, Math.round(v));
      return String(v == null ? '' : v).replace(/[^\w.\-\/ ]/g, '').slice(0, 60);  // nada de texto libre
    });
    // Una fila por navegador: si ya existe, se reemplaza. Así contar filas es contar personas distintas.
    var ids = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 1).getValues().map(function (r) { return r[0]; });
    var i = ids.indexOf(d.id);
    if (i >= 0) sh.getRange(i + 2, 1, 1, cols.length).setValues([fila]);
    else sh.appendRow(fila);
    return salida({ ok: true });
  } catch (err) { return salida({ error: String(err).slice(0, 120) }); }
}

function doGet(e) {
  // Informe en texto. Protégelo con un token propio: ?token=...
  var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (token && e.parameter.token !== token) return ContentService.createTextOutput('no autorizado');
  var sh = hoja(), n = Math.max(0, sh.getLastRow() - 1);
  if (!n) return ContentService.createTextOutput('Sin datos todavía.');
  var v = sh.getRange(2, 1, n, 14).getValues();
  var suma = function (c) { return v.reduce(function (a, r) { return a + (Number(r[c]) || 0); }, 0); };
  var acum = function (c) {
    var r = {};
    v.forEach(function (f) { try { var o = JSON.parse(f[c] || '{}'); for (var k in o) r[k] = (r[k] || 0) + o[k]; } catch (x) {} });
    return Object.keys(r).sort(function (a, b) { return r[b] - r[a]; }).slice(0, 15).map(function (k) { return '  ' + k + ': ' + r[k]; }).join('\n');
  };
  var txt = 'Uso del Simulador Farmacofisiológico · ' + new Date().toISOString().slice(0, 16) + 'Z\n\n'
    + 'Navegadores distintos: ' + n + '\nSesiones: ' + suma(6) + '\nMinutos: ' + suma(7) + '\n'
    + 'Vuelven otro día: ' + v.filter(function (r) { return Number(r[8]) > 1; }).length + '\n\n'
    + 'Fármacos más usados:\n' + acum(9) + '\n\nCondiciones más usadas:\n' + acum(10)
    + '\n\nVistas:\n' + acum(11) + '\n\nAcciones:\n' + acum(12) + '\n\nEscenarios:\n' + acum(13) + '\n';
  return ContentService.createTextOutput(txt);
}

function hoja() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(HOJA);
  if (!sh) {
    sh = ss.insertSheet(HOJA);
    sh.appendRow(['id', 'grupo', 'version', 'huella', 'creado', 'dia', 'sesiones', 'minutos', 'dias', 'farmacos', 'condiciones', 'vistas', 'acciones', 'escenarios']);
    sh.setFrozenRows(1);
  }
  return sh;
}
function salida(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
