'use strict';
/* ====================================================================================================================
   Módulo de uso: estadística de cuántas personas usan el simulador y qué partes usan.

   Tres reglas de diseño, que la batería val/test_uso.js comprueba una por una:
     1. Nada sale del navegador sin consentimiento expreso. Mientras no haya respuesta, no se envía nada.
     2. Nada de lo que se guarda o se envía identifica a una persona: un número al azar por navegador, contadores y
        etiquetas de la propia aplicación. Sin nombre, sin correo, sin texto libre, sin la dirección IP (que el
        servidor ve por fuerza, y por eso el servidor de ejemplo no la registra).
     3. El usuario puede ver exactamente lo que se enviaría, dejar de contar y borrar lo guardado, en cualquier momento.

   Qué se cuenta y para qué, en docs/USO.md. El identificador es dato seudonimizado: la Ley 19.628 rige hoy en Chile y
   la 21.719 entra en vigencia el 15 de octubre de 2027 (postergada por la Ley 21.855), así que el módulo implementa
   desde ya lo que esa norma pide: aviso previo, consentimiento, acceso y supresión.
   ==================================================================================================================== */
const USO = (() => {
  const LLAVE = 'sfh.uso.v1';
  const CFG = (typeof SFH_USO !== 'undefined' && SFH_USO) || { endpoint: '', grupo: '' };
  const hoy = () => new Date().toISOString().slice(0, 10);
  const vacio = () => ({
    v: 1, id: null, grupo: CFG.grupo || '', creado: hoy(), consent: null, enviado: null,
    sesiones: 0, minutos: 0, dias: [], farmacos: {}, condiciones: {}, vistas: {}, acciones: {}, escenarios: {}
  });
  let D = vacio(), activo = true, t0 = Date.now();

  function leer() {
    try { const s = localStorage.getItem(LLAVE); if (s) D = Object.assign(vacio(), JSON.parse(s)); } catch (e) {}
    return D;
  }
  function guardar() { try { if (activo) localStorage.setItem(LLAVE, JSON.stringify(D)); } catch (e) {} }
  function idNuevo() {
    // Número al azar, no derivado de nada del equipo ni de la persona: no hay huella de navegador aquí.
    const a = new Uint8Array(8);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => (a[i] = Math.floor(Math.random() * 256)));
    return [...a].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  const sum = (o, k, n) => { if (k) o[k] = (o[k] || 0) + (n || 1); };

  /* ---------- API que usa la interfaz ---------- */
  function inicio() {
    leer();
    if (D.consent === 'nada') { activo = false; return D; }
    if (!D.id) D.id = idNuevo();
    D.sesiones++;
    if (!D.dias.includes(hoy())) D.dias.push(hoy());
    if (D.dias.length > 400) D.dias = D.dias.slice(-400);
    t0 = Date.now();
    guardar();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { cerrar(); } });
    window.addEventListener('pagehide', cerrar);
    return D;
  }
  function marcar(tipo, clave, n) {
    if (!activo) return;
    if (tipo === 'farmaco') sum(D.farmacos, clave, n);
    else if (tipo === 'condicion') sum(D.condiciones, clave, n);
    else if (tipo === 'vista') sum(D.vistas, clave, n);
    else if (tipo === 'accion') sum(D.acciones, clave, n);
    else if (tipo === 'escenario') sum(D.escenarios, clave, n);
    guardar();
  }
  function cerrar() {
    if (!activo) return;
    D.minutos += Math.min(240, Math.round((Date.now() - t0) / 60000));
    t0 = Date.now();
    guardar();
    enviar();
  }

  /* ---------- Lo que se enviaría, visible para quien lo usa ---------- */
  function paquete() {
    const top = (o, n) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n));
    return {
      obra: (typeof SELLO !== 'undefined' && SELLO.obra) || 'CHARLIE · Simulador farmacofisiológico',
      version: (typeof SELLO !== 'undefined' && SELLO.version) || '', huella: (typeof SELLO !== 'undefined' && SELLO.huella) || '',
      id: D.id, grupo: D.grupo, creado: D.creado, dia: hoy(),
      sesiones: D.sesiones, minutos: D.minutos, dias: D.dias.length,
      farmacos: top(D.farmacos, 40), condiciones: top(D.condiciones, 40),
      vistas: D.vistas, acciones: D.acciones, escenarios: D.escenarios
    };
  }
  function enviar(forzar) {
    if (!activo || D.consent !== 'si' || !CFG.endpoint) return false;
    if (!forzar && D.enviado === hoy()) return false;   // a lo más un resumen por día y por navegador
    try {
      const cuerpo = JSON.stringify(paquete());
      const ok = navigator.sendBeacon ? navigator.sendBeacon(CFG.endpoint, new Blob([cuerpo], { type: 'application/json' }))
        : (fetch(CFG.endpoint, { method: 'POST', body: cuerpo, headers: { 'content-type': 'application/json' }, keepalive: true, mode: 'no-cors' }), true);
      if (ok) { D.enviado = hoy(); guardar(); }
      return ok;
    } catch (e) { return false; }
  }

  /* ---------- Derechos: decidir, ver, dejar de contar, borrar ---------- */
  function consentir(valor) {               // 'si' | 'solo-local' | 'nada'
    leer();
    D.consent = valor;
    if (valor === 'nada') { guardar(); borrar(); activo = false; return D; }
    activo = true;
    if (!D.id) D.id = idNuevo();
    guardar();
    if (valor === 'si') enviar(true);
    return D;
  }
  function borrar() { try { localStorage.removeItem(LLAVE); } catch (e) {} const c = D.consent; D = vacio(); D.consent = c === 'nada' ? 'nada' : null; return D; }
  function datos() { return JSON.parse(JSON.stringify(leer())); }
  const resumen = () => {
    const d = leer(), n = o => Object.values(o).reduce((a, b) => a + b, 0);
    return `${d.sesiones} sesiones en ${d.dias.length} días · ${d.minutos} minutos · ${n(d.acciones)} acciones · `
      + `${Object.keys(d.farmacos).length} fármacos y ${Object.keys(d.condiciones).length} condiciones distintas`;
  };
  return { inicio, marcar, cerrar, paquete, enviar, consentir, borrar, datos, resumen,
    get config() { return { endpoint: CFG.endpoint, grupo: CFG.grupo }; },
    get estado() { return leer().consent; } };
})();
