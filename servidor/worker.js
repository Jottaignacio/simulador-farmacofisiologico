/* ====================================================================================================================
   Destino del resumen de uso del Simulador Farmacofisiológico, para Cloudflare Workers (plan gratuito suficiente).

   Qué hace: recibe el resumen anónimo que manda una copia cuando su usuario lo autorizó, lo valida, lo limita y lo
   guarda en KV con el identificador del navegador como llave, de modo que cada navegador ocupa una sola fila y
   contar llaves es contar personas distintas. Un GET a /informe, con el token, devuelve el agregado.

   Qué no hace, a propósito:
     - No guarda la dirección IP, ni el agente de usuario, ni ninguna cabecera. Cloudflare las ve como operador de red
       (eso no lo decide este código); en el panel de Cloudflare conviene dejar los registros al mínimo.
     - No acepta campos que no estén en la lista blanca de abajo: si una copia modificada intentara mandar texto libre
       o datos de una persona, se descarta antes de guardar.
     - No pone cookies ni devuelve nada que permita seguir a nadie entre sitios.

   Despliegue, en cuatro pasos:
     1. npm create cloudflare@latest uso-simulador -- --type hello-world
     2. Reemplazar src/index.js por este archivo.
     3. wrangler kv namespace create USO   y pegar el id en wrangler.toml como binding USO.
     4. wrangler secret put TOKEN   (el token con el que tú lees /informe) y wrangler deploy.
   Después, compilar el simulador apuntando al destino:
     SFH_USO_ENDPOINT=https://uso-simulador.<tu-subdominio>.workers.dev python3 -I val/build.py
   ==================================================================================================================== */
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST,GET,OPTIONS', 'access-control-allow-headers': 'content-type' };
const NUM = (x, max) => (typeof x === 'number' && isFinite(x) && x >= 0 ? Math.min(Math.round(x), max) : 0);
const TXT = (x, n) => (typeof x === 'string' ? x.replace(/[^\w.\-\/ ]/g, '').slice(0, n) : '');
const MAPA = (o, n, max) => {           // cuenta por clave, solo claves de la propia aplicación
  const r = {}; if (!o || typeof o !== 'object') return r;
  for (const k of Object.keys(o).slice(0, n)) { const c = TXT(k, 40); if (c) r[c] = NUM(o[k], max); }
  return r;
};
const limpiar = d => ({
  id: /^[0-9a-f]{8,32}$/.test(d && d.id) ? d.id : null,
  grupo: TXT(d.grupo, 40), version: TXT(d.version, 20), huella: TXT(d.huella, 24),
  creado: TXT(d.creado, 10), dia: TXT(d.dia, 10),
  sesiones: NUM(d.sesiones, 1e5), minutos: NUM(d.minutos, 1e6), dias: NUM(d.dias, 1e4),
  farmacos: MAPA(d.farmacos, 60, 1e5), condiciones: MAPA(d.condiciones, 60, 1e5),
  vistas: MAPA(d.vistas, 20, 1e5), acciones: MAPA(d.acciones, 20, 1e5), escenarios: MAPA(d.escenarios, 20, 1e5)
});

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });

    if (req.method === 'POST') {
      const largo = +(req.headers.get('content-length') || 0);
      if (largo > 8192) return new Response('demasiado grande', { status: 413, headers: CORS });
      let d; try { d = await req.json(); } catch (e) { return new Response('json inválido', { status: 400, headers: CORS }); }
      const s = limpiar(d);
      if (!s.id) return new Response('sin identificador válido', { status: 400, headers: CORS });
      await env.USO.put('u:' + s.id, JSON.stringify(s));   // una fila por navegador: el último resumen manda
      return new Response(null, { status: 204, headers: CORS });
    }

    if (req.method === 'GET' && url.pathname === '/informe') {
      if (!env.TOKEN || url.searchParams.get('token') !== env.TOKEN) return new Response('no autorizado', { status: 401 });
      const filas = [];
      let cursor;
      do {
        const l = await env.USO.list({ prefix: 'u:', cursor, limit: 1000 });
        for (const k of l.keys) { const v = await env.USO.get(k.name); if (v) filas.push(JSON.parse(v)); }
        cursor = l.list_complete ? null : l.cursor;
      } while (cursor);
      const acum = (campo) => { const r = {}; filas.forEach(f => { for (const k in f[campo] || {}) r[k] = (r[k] || 0) + f[campo][k]; }); return Object.fromEntries(Object.entries(r).sort((a, b) => b[1] - a[1])); };
      const med = a => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
      const inf = {
        generado: new Date().toISOString().slice(0, 16) + 'Z',
        navegadores: filas.length,
        porGrupo: filas.reduce((r, f) => { const g = f.grupo || '(sin grupo)'; r[g] = (r[g] || 0) + 1; return r; }, {}),
        porVersion: filas.reduce((r, f) => { r[f.version || '?'] = (r[f.version || '?'] || 0) + 1; return r; }, {}),
        sesiones: filas.reduce((a, f) => a + f.sesiones, 0),
        minutos: filas.reduce((a, f) => a + f.minutos, 0),
        diasMediana: med(filas.map(f => f.dias)),
        minutosMediana: med(filas.map(f => f.minutos)),
        vuelven: filas.filter(f => f.dias > 1).length,
        activos30d: filas.filter(f => f.dia >= new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)).length,
        farmacos: acum('farmacos'), condiciones: acum('condiciones'), vistas: acum('vistas'),
        acciones: acum('acciones'), escenarios: acum('escenarios')
      };
      const fmt = url.searchParams.get('formato');
      if (fmt === 'json') return new Response(JSON.stringify(inf, null, 1), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      const top = o => Object.entries(o).slice(0, 15).map(([k, v]) => `  ${k}: ${v}`).join('\n') || '  (sin datos)';
      return new Response(
`Uso del Simulador Farmacofisiológico · informe del ${inf.generado}

Navegadores distintos: ${inf.navegadores}   ·   activos en los últimos 30 días: ${inf.activos30d}
Vuelven otro día: ${inf.vuelven} de ${inf.navegadores}
Sesiones: ${inf.sesiones}   ·   minutos: ${inf.minutos}
Mediana por navegador: ${inf.diasMediana} días y ${inf.minutosMediana} minutos

Por grupo:\n${top(inf.porGrupo)}
Por versión:\n${top(inf.porVersion)}
Fármacos más usados:\n${top(inf.farmacos)}
Condiciones más usadas:\n${top(inf.condiciones)}
Vistas:\n${top(inf.vistas)}
Acciones:\n${top(inf.acciones)}
Escenarios:\n${top(inf.escenarios)}

Este informe es agregado y no permite identificar a ninguna persona: el identificador es un número al azar por
navegador y no se guarda ninguna dirección IP ni cabecera de la petición.
`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    return new Response('ruta no encontrada', { status: 404, headers: CORS });
  }
};
