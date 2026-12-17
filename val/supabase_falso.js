// Remedo en memoria de la Auth y la REST de Supabase, para las baterías de la cuenta (val/test_cuenta.js y
// val/test_cuenta_pagina.js). Responde solo lo que usa cuenta.js y registra cada petición para revisar qué viaja.
'use strict';
const URL_ = 'https://proyecto-prueba.supabase.co';
const PUB = 'sb_publishable_prueba123';
function servidor() {
  const S = { usuarios: {}, tokens: {}, refresh: {}, sims: [], reportes: [], peticiones: [], caido: false, otp: {}, n: 0 };
  const nuevoToken = (u, vida) => { const a = 'acc-' + (++S.n), r = 'ref-' + S.n; S.tokens[a] = u; S.refresh[r] = u; return { access_token: a, refresh_token: r, expires_in: vida || 3600, user: S.usuarios[u] }; };
  const resp = (status, cuerpo) => ({ ok: status < 300, status, text: async () => (cuerpo === undefined ? '' : JSON.stringify(cuerpo)) });
  async function fetch(u, op) {
    if (S.caido) throw new TypeError('Failed to fetch');
    const h = op.headers || {}, cuerpo = op.body ? JSON.parse(op.body) : undefined;
    const ruta = u.slice(URL_.length);
    S.peticiones.push({ ruta, metodo: op.method, h, cuerpo });
    if (h.apikey !== PUB) return resp(401, { message: 'Invalid API key' });
    const quien = h.authorization ? S.tokens[h.authorization.slice(7)] : null;
    if (ruta === '/auth/v1/otp') { S.otp[cuerpo.email] = '123456'; return resp(200, {}); }
    if (ruta === '/auth/v1/verify') {
      if (S.otp[cuerpo.email] !== cuerpo.token) return resp(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
      let u = Object.values(S.usuarios).find(x => x.email === cuerpo.email);
      if (!u) { u = { id: 'u-' + (++S.n), email: cuerpo.email, is_anonymous: false }; S.usuarios[u.id] = u; }
      return resp(200, nuevoToken(u.id, S.vida));
    }
    if (ruta === '/auth/v1/signup') { const u = { id: 'anon-' + (++S.n), email: null, is_anonymous: true }; S.usuarios[u.id] = u; return resp(200, nuevoToken(u.id)); }
    if (ruta.startsWith('/auth/v1/token')) { const u = S.refresh[cuerpo.refresh_token]; if (!u) return resp(400, { error_code: 'refresh_token_not_found' }); delete S.refresh[cuerpo.refresh_token]; return resp(200, nuevoToken(u)); }
    if (ruta === '/auth/v1/logout') { delete S.tokens[h.authorization.slice(7)]; return resp(204); }
    if (!quien) return resp(401, { message: 'JWT expired' });
    const yo = S.usuarios[quien];
    if (ruta.startsWith('/rest/v1/perfiles')) {
      yo.comparte = yo.comparte || false;
      if (op.method === 'PATCH') { yo.comparte = !!cuerpo.comparte; return resp(204); }
      return resp(200, [{ codigo: 'cod-' + quien, comparte: yo.comparte }]);
    }
    if (ruta.startsWith('/rest/v1/simulaciones')) {
      if (op.method === 'POST') { if (!S.sims.some(x => x.id === cuerpo.id)) S.sims.push(Object.assign({ dueno: quien, comparte: !!yo.comparte }, cuerpo)); return resp(201); }
      if (op.method === 'DELETE') { const id = decodeURIComponent(ruta.split('id=eq.')[1]); S.sims = S.sims.filter(x => !(x.id === id && x.dueno === quien)); return resp(204); }
      return resp(200, S.sims.filter(x => x.dueno === quien).map(({ dueno, comparte, ...r }) => r));
    }
    if (ruta.startsWith('/rest/v1/reportes')) { if (!S.reportes.some(x => x.id === cuerpo.id)) S.reportes.push(Object.assign({ dueno: quien }, cuerpo)); return resp(201); }
    if (ruta === '/rest/v1/rpc/exportar_mis_datos') return resp(200, { simulaciones: S.sims.filter(x => x.dueno === quien) });
    if (ruta === '/rest/v1/rpc/borrar_mis_datos') { S.sims = S.sims.filter(x => x.dueno !== quien); return resp(204); }
    if (ruta === '/rest/v1/rpc/borrar_mi_cuenta') { S.sims = S.sims.filter(x => x.dueno !== quien); delete S.usuarios[quien]; return resp(204); }
    return resp(404, { message: 'ruta desconocida ' + ruta });
  }
  return { S, fetch };
}
module.exports = { servidor, URL_, PUB };
