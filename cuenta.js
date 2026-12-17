'use strict';
/* ====================================================================================================================
   Módulo de cuenta: inicio de sesión y guardado de simulaciones en un servidor propio (Supabase), separado del motor.

   El motor no sabe que este módulo existe: aquí solo viajan el escenario (paciente simulado y régimen) y un resumen de
   resultados que arma la interfaz. Sin configuración (SFH_CUENTA vacío) el módulo queda dormido y la página funciona
   igual que siempre, sin enviar nada a ningún lado.

   Cinco reglas de diseño, que la batería val/test_cuenta.js comprueba una por una:
     1. Guardado local primero. Toda simulación se guarda en el dispositivo y después se sube; sin red no se pierde nada.
     2. La página solo lleva la clave pública. Si alguien configura una clave secreta, el módulo se niega a arrancar.
     3. El correo vive solo en el servicio de autenticación. Las filas que la app escribe no llevan correo ni nombre.
     4. Entrar sin cuenta es posible (inicio anónimo): sesión sin correo, cubierta por las mismas reglas de acceso.
     5. Exportar, borrar los datos y borrar la cuenta están siempre a mano.

   El mismo módulo sirve a las apps de celular y tableta: habla HTTP con el servidor (Auth y REST de Supabase), sin
   bibliotecas, y recibe por parámetro dónde guardar la sesión. El contrato completo está en docs/SERVIDOR.md.
   ==================================================================================================================== */
const CUENTA = (() => {
  const LLAVE = 'sfh.cuenta.v1';
  const MAX_ESCENARIO = 200000;   // caracteres: una simulación pesa unos pocos kB; esto frena un error, no un uso normal

  function almacenPorDefecto() {
    const st = typeof window !== 'undefined' && window.sfhDesktop && window.sfhDesktop.store;
    if (st) return st;
    return {
      get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
      set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } },
      del: k => { try { localStorage.removeItem(k); } catch (e) { } },
    };
  }

  function uuid() {
    const c = typeof crypto !== 'undefined' ? crypto : null;
    if (c && c.randomUUID) return c.randomUUID();
    const a = new Uint8Array(16);
    if (c && c.getRandomValues) c.getRandomValues(a); else a.forEach((_, i) => (a[i] = Math.floor(Math.random() * 256)));
    a[6] = (a[6] & 0x0f) | 0x40; a[8] = (a[8] & 0x3f) | 0x80;
    const h = [...a].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  // Una clave secreta (sb_secret_… o un JWT con rol service_role) salta la seguridad por fila: no puede ir en una
  // página que cualquiera descarga. Devuelve el motivo para no arrancar, o '' si la clave es pública.
  function claveProblema(k) {
    if (!k) return 'falta la clave pública';
    if (/^sb_secret_/.test(k)) return 'la clave configurada es secreta (sb_secret_): en la app va solo la pública';
    const partes = k.split('.');
    if (partes.length === 3) {
      try {
        const b64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
        const txt = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('utf8');
        const rol = JSON.parse(txt).role;
        if (rol && rol !== 'anon') return 'la clave configurada tiene rol «' + rol + '»: en la app va solo la clave anon';
      } catch (e) { return 'la clave configurada no se puede leer'; }
    }
    return '';
  }

  function crear(opciones) {
    const o = opciones || {};
    const cfg = o.cfg || {};
    const url = String(cfg.url || '').replace(/\/+$/, '');
    const clave = String(cfg.clave || '');
    const almacen = o.almacen || almacenPorDefecto();
    const pedirHttp = o.fetch || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    const ahora = o.ahora || (() => Date.now());
    const motivo = !url ? 'sin servidor configurado' : !/^https:\/\//.test(url) ? 'la dirección del servidor debe empezar con https://' : claveProblema(clave);
    const activa = !motivo && !!pedirHttp;

    /* ---------- estado local ---------- */
    const vacio = () => ({ v: 1, sesion: null, sims: [], salida: [] });
    function leer() {
      try { const s = almacen.get(LLAVE); return s ? Object.assign(vacio(), JSON.parse(s)) : vacio(); } catch (e) { return vacio(); }
    }
    function escribir(D) { almacen.set(LLAVE, JSON.stringify(D)); }
    const uid = D => (D.sesion && D.sesion.usuario && D.sesion.usuario.id) || null;

    /* ---------- HTTP ---------- */
    class ErrorCuenta extends Error { constructor(m, cod, estado) { super(m); this.codigo = cod || ''; this.estado = estado || 0; } }
    function traducir(estado, cuerpo) {
      const c = (cuerpo && (cuerpo.error_code || cuerpo.code || cuerpo.error)) || '';
      const m = String((cuerpo && (cuerpo.msg || cuerpo.message || cuerpo.error_description)) || '');
      if (estado === 429 || c === 'over_email_send_rate_limit' || c === 'over_request_rate_limit') return 'Hay que esperar un poco antes de volver a intentarlo (el servidor limita los envíos).';
      if (c === 'otp_expired' || /expired|invalid/i.test(m) && /token|otp/i.test(m)) return 'El código no es válido o ya expiró. Pide uno nuevo.';
      if (c === 'anonymous_provider_disabled' || /anonymous sign-ins are disabled/i.test(m)) return 'Este servidor no tiene activada la entrada sin cuenta.';
      if (/sending|smtp|email/i.test(m) && estado >= 500) return 'El servidor no pudo enviar el correo. Quien administra el proyecto tiene que configurar el envío de correos.';
      if (c === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(m)) return 'Ese correo no parece válido.';
      if (c === '42501' && /permission denied for/i.test(m)) return 'El servidor no tiene los permisos de la base de datos para esto. Quien administra el proyecto tiene que volver a ejecutar servidor/esquema.sql.';
      if (estado === 401 || estado === 403) return 'La sesión no es válida. Vuelve a entrar.';
      return 'El servidor respondió con un error (' + estado + (m ? ': ' + m.slice(0, 120) : '') + ').';
    }
    async function http(ruta, { metodo = 'GET', cuerpo, token, prefer } = {}) {
      if (!activa) throw new ErrorCuenta('La cuenta no está disponible en esta copia: ' + motivo + '.', 'inactiva');
      const h = { apikey: clave, 'content-type': 'application/json', accept: 'application/json' };
      if (token) h.authorization = 'Bearer ' + token;
      if (prefer) h.prefer = prefer;
      let r;
      try { r = await pedirHttp(url + ruta, { method: metodo, headers: h, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) }); }
      catch (e) { throw new ErrorCuenta('Sin conexión con el servidor. Lo guardado queda en este dispositivo y se sube después.', 'red'); }
      const txt = await r.text();
      let json = null; try { json = txt ? JSON.parse(txt) : null; } catch (e) { json = null; }
      if (!r.ok) throw new ErrorCuenta(traducir(r.status, json), (json && (json.error_code || json.code)) || '', r.status);
      return json;
    }

    /* ---------- sesión ---------- */
    function guardarSesion(s) {
      const D = leer();
      if (!s || !s.access_token) { D.sesion = null; escribir(D); return null; }
      const u = s.user || {};
      D.sesion = {
        access: s.access_token, refresh: s.refresh_token,
        vence: s.expires_at ? s.expires_at * 1000 : ahora() + (s.expires_in || 3600) * 1000,
        usuario: { id: u.id, correo: u.email || null, anonimo: !!u.is_anonymous },
      };
      // Lo que se guardó en este dispositivo sin sesión pasa a la cuenta y se sube en la próxima sincronización.
      D.sims.forEach(x => { if (!x.usuario) { x.usuario = u.id; x.sincronizada = false; } });
      escribir(D);
      return D.sesion;
    }
    async function token() {
      const D = leer();
      if (!D.sesion) return null;
      if (D.sesion.vence - 60000 > ahora()) return D.sesion.access;
      const s = await http('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', cuerpo: { refresh_token: D.sesion.refresh } })
        .catch(e => { if (e.codigo !== 'red') guardarSesion(null); throw e; });
      return guardarSesion(s).access;
    }
    async function conSesion(ruta, op) {
      const t = await token();
      if (!t) throw new ErrorCuenta('Primero hay que entrar.', 'sin_sesion');
      return http(ruta, Object.assign({}, op, { token: t }));
    }
    function sesion() { const s = leer().sesion; return s ? { usuario: Object.assign({}, s.usuario) } : null; }

    async function pedirCodigo(correo) {
      correo = String(correo || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw new ErrorCuenta('Ese correo no parece válido.', 'correo');
      await http('/auth/v1/otp', { metodo: 'POST', cuerpo: { email: correo, create_user: true } });
      return true;
    }
    async function verificarCodigo(correo, codigo) {
      const s = await http('/auth/v1/verify', { metodo: 'POST', cuerpo: { type: 'email', email: String(correo || '').trim(), token: String(codigo || '').replace(/\s/g, '') } });
      guardarSesion(s);
      return sesion();
    }
    async function entrarSinCuenta() {
      const s = await http('/auth/v1/signup', { metodo: 'POST', cuerpo: { data: {} } });
      guardarSesion(s);
      return sesion();
    }
    async function salir() {
      await sincronizar().catch(() => null);   // lo que alcance a subir, se sube antes de cerrar
      const D = leer();
      if (D.sesion) { try { await http('/auth/v1/logout', { metodo: 'POST', token: D.sesion.access }); } catch (e) { } }
      const id = uid(D);
      // Al salir se borran de este dispositivo las copias que ya están en el servidor: la próxima persona que use este
      // navegador no debe ver lo de la anterior. Lo que no alcanzó a subir (sin red) se conserva para no perderlo.
      // Eso no subido sigue a nombre de su dueño, así que nadie más lo ve ni lo adopta, y sube cuando esa persona vuelva.
      D.sims = D.sims.filter(x => x.usuario !== id || !x.sincronizada);
      D.sesion = null;
      escribir(D);
    }

    /* ---------- perfil y consentimiento ---------- */
    async function perfil() {
      const filas = await conSesion('/rest/v1/perfiles?select=codigo,comparte,creado_en');
      return (filas && filas[0]) || null;
    }
    async function fijarComparte(si) {
      const id = uid(leer());
      await conSesion('/rest/v1/perfiles?usuario=eq.' + encodeURIComponent(id), { metodo: 'PATCH', cuerpo: { comparte: !!si }, prefer: 'return=minimal' });
      return perfil();
    }

    /* ---------- simulaciones ---------- */
    function propias(D) { const id = uid(D); return D.sims.filter(x => x.usuario === id); }
    async function guardarSimulacion({ titulo, escenario, resultados, version_motor }) {
      const esc = JSON.stringify(escenario || {}), res = JSON.stringify(resultados || {});
      if (esc.length + res.length > MAX_ESCENARIO) throw new ErrorCuenta('La simulación es demasiado grande para guardarla.', 'tamano');
      const D = leer();
      const sim = {
        id: uuid(), creado_en: new Date(ahora()).toISOString(), titulo: String(titulo || '').slice(0, 120) || 'Simulación sin nombre',
        version_motor: String(version_motor || ''), escenario: JSON.parse(esc), resultados: JSON.parse(res),
        usuario: uid(D), sincronizada: false,
      };
      D.sims.push(sim);
      escribir(D);
      const r = await sincronizar().catch(e => ({ error: e }));
      return { sim: Object.assign({}, sim, { sincronizada: !!(leer().sims.find(x => x.id === sim.id) || {}).sincronizada }), error: r && r.error ? r.error.message : '' };
    }
    async function borrarSimulacion(id) {
      const D = leer(), x = D.sims.find(s => s.id === id), dueno = uid(D);
      D.sims = D.sims.filter(s => s.id !== id);
      if (dueno && (!x || x.sincronizada)) D.salida.push({ tipo: 'borrar', id, usuario: dueno });
      escribir(D);
      await sincronizar().catch(() => null);
    }
    async function reporte({ tipo, texto, evidencia }) {
      const TIPOS = { alerta: 'alerta', obs: 'observacion', observacion: 'observacion', noesp: 'efecto_no_esperado', efecto_no_esperado: 'efecto_no_esperado', tabla: 'dato_tabla', dato_tabla: 'dato_tabla' };
      const D = leer();
      if (!uid(D)) throw new ErrorCuenta('Primero hay que entrar.', 'sin_sesion');
      D.salida.push({ tipo: 'reporte', id: uuid(), usuario: uid(D), fila: { tipo: TIPOS[tipo] || 'observacion', texto: String(texto || '').slice(0, 4000), evidencia: evidencia ? String(evidencia).slice(0, 400) : null } });
      escribir(D);
      return sincronizar();
    }

    // Sube lo pendiente de la persona con sesión. El id lo pone el dispositivo, así que repetir un envío que quedó a
    // medias no duplica nada (on_conflict=id, ignorar duplicados). Devuelve cuántas cosas subió y cuántas quedan.
    async function sincronizar() {
      let D = leer(); const id = uid(D);
      if (!id || !activa) return { subidas: 0, pendientes: propias(D).filter(x => !x.sincronizada).length };
      let subidas = 0;
      for (const sim of propias(D).filter(x => !x.sincronizada)) {
        const { id: sid, creado_en, titulo, version_motor, escenario, resultados } = sim;
        await conSesion('/rest/v1/simulaciones?on_conflict=id', { metodo: 'POST', cuerpo: { id: sid, creado_en, titulo, version_motor, escenario, resultados }, prefer: 'resolution=ignore-duplicates,return=minimal' });
        D = leer(); const y = D.sims.find(s => s.id === sid); if (y) { y.sincronizada = true; escribir(D); }
        subidas++;
      }
      for (const op of leer().salida.filter(x => x.usuario === id)) {
        if (op.tipo === 'borrar') await conSesion('/rest/v1/simulaciones?id=eq.' + encodeURIComponent(op.id), { metodo: 'DELETE', prefer: 'return=minimal' });
        else if (op.tipo === 'reporte') await conSesion('/rest/v1/reportes?on_conflict=id', { metodo: 'POST', cuerpo: Object.assign({ id: op.id }, op.fila), prefer: 'resolution=ignore-duplicates,return=minimal' });
        D = leer(); D.salida = D.salida.filter(x => x !== op && !(x.tipo === op.tipo && x.id === op.id)); escribir(D);
        subidas++;
      }
      return { subidas, pendientes: propias(leer()).filter(x => !x.sincronizada).length + leer().salida.filter(x => x.usuario === id).length };
    }

    // Lista lo de la persona: lo del dispositivo y lo del servidor (lo que guardó desde otro equipo o desde la app).
    async function listar() {
      const D = leer(), id = uid(D);
      let error = '';
      if (id && activa) {
        try {
          await sincronizar();
          const filas = await conSesion('/rest/v1/simulaciones?select=id,creado_en,titulo,version_motor,escenario,resultados&order=creado_en.desc&limit=200');
          const E = leer(), borradas = new Set(E.salida.filter(x => x.tipo === 'borrar').map(x => x.id));
          const enServidor = new Set((filas || []).map(f => f.id));
          // Lo subido que ya no está en el servidor se borró desde otro equipo: se quita también de aquí.
          E.sims = E.sims.filter(x => x.usuario !== id || !x.sincronizada || enServidor.has(x.id));
          (filas || []).forEach(f => { if (!borradas.has(f.id) && !E.sims.some(x => x.id === f.id)) E.sims.push(Object.assign({}, f, { usuario: id, sincronizada: true })); });
          escribir(E);
        } catch (e) { error = e.message; }
      }
      const lista = propias(leer()).slice().sort((a, b) => (a.creado_en < b.creado_en ? 1 : -1)).map(x => Object.assign({}, x));
      return { lista, error };
    }

    /* ---------- derechos: exportar, borrar los datos, borrar la cuenta ---------- */
    async function exportar() {
      const D = leer();
      const servidor = uid(D) ? await conSesion('/rest/v1/rpc/exportar_mis_datos', { metodo: 'POST', cuerpo: {} }) : null;
      return { exportado_en: new Date(ahora()).toISOString(), servidor, en_este_dispositivo: propias(D).filter(x => !x.sincronizada) };
    }
    async function borrarDatos() {
      await conSesion('/rest/v1/rpc/borrar_mis_datos', { metodo: 'POST', cuerpo: {} });
      const D = leer(), id = uid(D);
      D.sims = D.sims.filter(x => x.usuario !== id); D.salida = D.salida.filter(x => x.usuario !== id);
      escribir(D);
    }
    async function borrarCuenta() {
      await conSesion('/rest/v1/rpc/borrar_mi_cuenta', { metodo: 'POST', cuerpo: {} });
      const D = leer(), id = uid(D);
      D.sims = D.sims.filter(x => x.usuario !== id); D.salida = D.salida.filter(x => x.usuario !== id); D.sesion = null;
      escribir(D);
    }

    // Lo guardado en este dispositivo sin sesión (si alguien guarda antes de entrar)
    function locales() { return leer().sims.filter(x => !x.usuario).map(x => Object.assign({}, x)); }

    return {
      activa, motivo, get servidor() { return activa ? url : ''; },
      sesion, pedirCodigo, verificarCodigo, entrarSinCuenta, salir,
      perfil, fijarComparte,
      guardarSimulacion, borrarSimulacion, listar, sincronizar, reporte, locales,
      exportar, borrarDatos, borrarCuenta,
    };
  }

  const cfg = (typeof SFH_CUENTA !== 'undefined' && SFH_CUENTA) || { url: '', clave: '' };
  const inst = crear({ cfg });
  inst.crear = crear;
  inst.claveProblema = claveProblema;
  return inst;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = CUENTA;
