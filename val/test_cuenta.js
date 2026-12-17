// Módulo de cuenta (cuenta.js): sesión, guardado local primero, sincronización y derechos, contra un servidor simulado
// Uso: node val/test_cuenta.js
// No toca ningún servidor real: un remedo en memoria responde como la Auth y la REST de Supabase, y registra cada
// petición para comprobar qué viaja y qué no.
'use strict';
const path = require('path');
const CUENTA = require(path.join(__dirname, '..', 'cuenta.js'));

let fallas = 0;
const control = (nombre, ok, det) => { console.log((ok ? 'OK    ' : 'FALLA ') + nombre + (det ? ' · ' + det : '')); if (!ok) fallas++; };

const { servidor, URL_, PUB } = require(path.join(__dirname, 'supabase_falso.js'));
const jwt = rol => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ role: rol, iss: 'supabase' })).toString('base64url'), 'firma'].join('.');

const almacen = () => { const m = new Map(); return { get: k => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)), del: k => m.delete(k), m }; };

(async () => {
  // 1. Sin configuración el módulo duerme y no hace ninguna petición
  {
    const srv = servidor();
    const c = CUENTA.crear({ cfg: {}, almacen: almacen(), fetch: srv.fetch });
    control('sin servidor configurado la cuenta queda inactiva', !c.activa && /sin servidor/.test(c.motivo));
    let error = ''; try { await c.entrarSinCuenta(); } catch (e) { error = e.message; }
    control('inactiva, no envía nada a ningún lado', srv.S.peticiones.length === 0 && /no está disponible/.test(error));
  }

  // 2. Solo la clave pública puede ir en la página
  {
    const prueba = clave => CUENTA.crear({ cfg: { url: URL_, clave }, almacen: almacen(), fetch: () => null });
    control('se niega a arrancar con una clave secreta sb_secret_', !prueba('sb_secret_abc').activa);
    control('se niega a arrancar con la clave service_role', !prueba(jwt('service_role')).activa);
    control('acepta la clave anon (JWT antiguo) y la publicable', prueba(jwt('anon')).activa && prueba(PUB).activa);
    control('exige https en la dirección del servidor', !CUENTA.crear({ cfg: { url: 'http://x.supabase.co', clave: PUB }, almacen: almacen(), fetch: () => null }).activa);
  }

  // 3. Entrar con correo y código; el correo solo viaja a la autenticación
  const srv = servidor(), A = almacen();
  const c = CUENTA.crear({ cfg: { url: URL_, clave: PUB }, almacen: A, fetch: srv.fetch });
  // guardar antes de entrar: queda en el dispositivo
  const previa = await c.guardarSimulacion({ titulo: 'Antes de entrar', escenario: { reg: [] }, resultados: {}, version_motor: 'x' });
  control('sin sesión, guardar deja la simulación en el dispositivo', !previa.sim.sincronizada && c.locales().length === 1);
  await c.pedirCodigo('ana@ejemplo.cl');
  let error = ''; try { await c.verificarCodigo('ana@ejemplo.cl', '000000'); } catch (e) { error = e.message; }
  control('un código equivocado se rechaza con un mensaje claro', /no es válido o ya expiró/.test(error) && !c.sesion());
  await c.verificarCodigo('ana@ejemplo.cl', '123 456');
  control('con el código correcto queda la sesión', c.sesion() && c.sesion().usuario.correo === 'ana@ejemplo.cl' && !c.sesion().usuario.anonimo);
  control('lo guardado antes de entrar pasa a la cuenta', c.locales().length === 0);

  // 4. Guardado local primero, sin red
  srv.S.caido = true;
  const r1 = await c.guardarSimulacion({ titulo: 'Vancomicina ERC', escenario: { pt: { yrs: 67 }, reg: [{ id: 'vancomicina' }] }, resultados: { cmax: { vancomicina: 30 } }, version_motor: '1.0.0-rc.6' });
  control('sin red la simulación queda guardada y marcada como pendiente', !r1.sim.sincronizada && /Sin conexión/.test(r1.error));
  srv.S.caido = false;
  const s1 = await c.sincronizar();
  control('al volver la red sube lo pendiente', s1.pendientes === 0 && srv.S.sims.length === 2, `${srv.S.sims.length} en el servidor`);
  await c.sincronizar();
  // reenviar lo mismo (como si una subida se cortara a medias) no duplica: el id lo pone el dispositivo
  const repetida = srv.S.peticiones.filter(p => p.metodo === 'POST' && p.ruta.startsWith('/rest/v1/simulaciones'));
  await srv.fetch(URL_ + repetida[0].ruta, { method: 'POST', headers: repetida[0].h, body: JSON.stringify(repetida[0].cuerpo) });
  control('repetir un envío no duplica la simulación', srv.S.sims.length === 2);

  // 5. Qué viaja
  const rest = srv.S.peticiones.filter(p => p.ruta.startsWith('/rest/'));
  control('ninguna fila que escribe la app lleva el correo', rest.every(p => !JSON.stringify(p.cuerpo || {}).includes('ana@ejemplo.cl')));
  control('cada petición lleva solo la clave pública', srv.S.peticiones.every(p => p.h.apikey === PUB && !/sb_secret|service_role/.test(JSON.stringify(p.h))));
  control('las lecturas y escrituras de datos van con el token de la sesión', rest.every(p => /^Bearer acc-/.test(p.h.authorization || '')));
  control('la app no envía su propio código ni el consentimiento: los pone el servidor', rest.filter(p => p.ruta.startsWith('/rest/v1/simulaciones') && p.metodo === 'POST').every(p => !('codigo' in p.cuerpo) && !('comparte' in p.cuerpo)));

  // 6. Consentimiento
  const pf = await c.perfil();
  control('el consentimiento nace apagado', pf && pf.comparte === false);
  const pf2 = await c.fijarComparte(true);
  control('se puede encender y queda guardado en el servidor', pf2.comparte === true);
  await c.fijarComparte(false);

  // 7. Otro equipo: lo guardado desde allá aparece aquí
  const B = almacen();
  const otro = CUENTA.crear({ cfg: { url: URL_, clave: PUB }, almacen: B, fetch: srv.fetch });
  await otro.pedirCodigo('ana@ejemplo.cl'); await otro.verificarCodigo('ana@ejemplo.cl', '123456');
  const l2 = await otro.listar();
  control('en otro equipo aparecen las simulaciones de la misma cuenta', l2.lista.length === 2 && l2.lista.some(x => x.titulo === 'Vancomicina ERC' && x.escenario.pt.yrs === 67));
  await otro.borrarSimulacion(l2.lista.find(x => x.titulo === 'Antes de entrar').id);
  const l1 = await c.listar();
  control('lo borrado en un equipo desaparece del otro', l1.lista.length === 1 && l1.lista[0].titulo === 'Vancomicina ERC');

  // 8. Renovar la sesión vencida
  {
    const s = servidor(); s.S.vida = 1;   // el servidor entrega un token que vence en un segundo
    let t = Date.now();
    const d = CUENTA.crear({ cfg: { url: URL_, clave: PUB }, almacen: almacen(), fetch: s.fetch, ahora: () => t });
    await d.pedirCodigo('beto@ejemplo.cl'); await d.verificarCodigo('beto@ejemplo.cl', '123456');
    t += 3600 * 1000;
    await d.guardarSimulacion({ titulo: 'Paracetamol', escenario: {}, resultados: {}, version_motor: 'x' });
    control('con la sesión vencida, la renueva sola y guarda', s.S.peticiones.some(p => p.ruta.startsWith('/auth/v1/token')) && s.S.sims.length === 1);
  }

  // 9. Reportes
  await c.reporte({ tipo: 'tabla', texto: 'Falta la fuente de una fila', evidencia: 'PMID 1' });
  control('un reporte sube con el tipo que entiende el servidor', srv.S.reportes.length === 1 && srv.S.reportes[0].tipo === 'dato_tabla');

  // 10. Salir en un equipo compartido
  srv.S.caido = true;
  await c.guardarSimulacion({ titulo: 'Sin red al salir', escenario: {}, resultados: {}, version_motor: 'x' });
  srv.S.caido = false;
  srv.S.caido = true; await c.salir(); srv.S.caido = false;
  const quedan = JSON.parse(A.get('sfh.cuenta.v1')).sims;
  control('al salir se borran del equipo las copias que ya están en el servidor', !quedan.some(x => x.titulo === 'Vancomicina ERC'));
  control('lo que no alcanzó a subir se conserva a nombre de su dueño, sin mostrarse a otra persona', quedan.length === 1 && quedan[0].usuario && c.locales().length === 0);
  await c.entrarSinCuenta();
  control('otra persona en el mismo equipo no ve ni adopta lo de la anterior', (await c.listar()).lista.length === 0 && c.sesion().usuario.anonimo);

  // 11. Exportar y borrar
  await c.guardarSimulacion({ titulo: 'Anónima', escenario: {}, resultados: {}, version_motor: 'x' });
  const ex = await c.exportar();
  control('exportar trae lo del servidor', ex.servidor.simulaciones.length === 1);
  await c.borrarCuenta();
  control('borrar la cuenta la elimina del servidor y cierra la sesión', !c.sesion() && !srv.S.sims.some(x => x.titulo === 'Anónima'));
  await otro.borrarDatos();
  control('borrar mis datos deja vacía la cuenta en el servidor y en el equipo', (await otro.listar()).lista.length === 0 && !srv.S.sims.some(x => x.titulo === 'Vancomicina ERC'));

  // 12. Proyecto sin permisos sobre las tablas (Supabase nuevo sin el bloque de permisos del esquema)
  {
    const s2 = servidor();
    const sinPermiso = (u, op) => (op && op.method === 'PATCH' && u.includes('/rest/v1/perfiles'))
      ? Promise.resolve({ ok: false, status: 403, text: async () => JSON.stringify({ code: '42501', message: 'permission denied for table perfiles' }) })
      : s2.fetch(u, op);
    const c2 = CUENTA.crear({ cfg: { url: URL_, clave: PUB }, almacen: almacen(), fetch: sinPermiso });
    await c2.entrarSinCuenta();
    let error = ''; try { await c2.fijarComparte(true); } catch (e) { error = e.message; }
    control('sin permisos en la base, el aviso dice qué falta en vez de pedir volver a entrar', /esquema\.sql/.test(error) && !/Vuelve a entrar/.test(error), error);
  }

  console.log('RESULTADO:', fallas ? `FALLA (${fallas})` : 'todos los controles aprobados');
  process.exit(fallas ? 1 : 0);
})().catch(e => { console.error('FALLA la batería se detuvo:', e); console.log('RESULTADO: FALLA'); process.exit(1); });
