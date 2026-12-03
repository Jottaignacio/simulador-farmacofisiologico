"""Informe agregado de uso a partir de los archivos que exportan las propias copias (botón «Descargar mi informe») o
del volcado del servidor. Uso:
    python3 -I val/uso_informe.py carpeta_con_json [--json]
No necesita servidor: sirve para un curso donde cada estudiante entrega su archivo."""
import os, sys, json, statistics as st
args = [a for a in sys.argv[1:] if not a.startswith('--')]
if not args:
    print(__doc__); sys.exit(2)
carpeta = args[0]
filas, vistos = [], set()
for dirp, _, files in os.walk(carpeta):
    for f in files:
        if not f.endswith('.json'): continue
        try: d = json.load(open(os.path.join(dirp, f), encoding='utf-8'))
        except Exception: continue
        if not isinstance(d, dict) or 'sesiones' not in d: continue
        k = d.get('id') or f                     # una fila por navegador, aunque entregue dos veces
        if k in vistos: continue
        vistos.add(k); filas.append(d)
if not filas:
    print('No se encontraron informes de uso en', carpeta); sys.exit(1)
def acum(campo):
    """Suma los contadores de un campo (fármacos, condiciones…) sobre todos los informes, de mayor a menor."""
    tot = {}
    for f in filas:
        for k, v in (f.get(campo) or {}).items():
            tot[k] = tot.get(k, 0) + (v if isinstance(v, (int, float)) else 0)
    return dict(sorted(tot.items(), key=lambda x: -x[1]))
dias = [len(f['dias']) if isinstance(f.get('dias'), list) else f.get('dias', 0) for f in filas]
inf = {
  'navegadores': len(filas),
  'sesiones': sum(f.get('sesiones', 0) for f in filas),
  'minutos': sum(f.get('minutos', 0) for f in filas),
  'diasMediana': st.median(dias) if dias else 0,
  'minutosMediana': st.median([f.get('minutos', 0) for f in filas]),
  'vuelven': sum(1 for d in dias if d > 1),
  'farmacos': acum('farmacos'), 'condiciones': acum('condiciones'),
  'vistas': acum('vistas'), 'acciones': acum('acciones'), 'escenarios': acum('escenarios'),
}
g = {}
for f in filas:
    k = f.get('grupo') or '(sin grupo)'
    g[k] = g.get(k, 0) + 1
inf['porGrupo'] = g
if '--json' in sys.argv:
    print(json.dumps(inf, ensure_ascii=False, indent=1)); sys.exit(0)
top = lambda o, n=15: '\n'.join(f'  {k}: {v}' for k, v in list(o.items())[:n]) or '  (sin datos)'
print(f"""Uso del Simulador Farmacofisiológico · {len(filas)} informes

Navegadores distintos: {inf['navegadores']}   ·   vuelven otro día: {inf['vuelven']}
Sesiones: {inf['sesiones']}   ·   minutos: {inf['minutos']}
Mediana por navegador: {inf['diasMediana']:g} días y {inf['minutosMediana']:g} minutos

Por grupo:
{top(g)}
Fármacos más usados:
{top(inf['farmacos'])}
Condiciones más usadas:
{top(inf['condiciones'])}
Vistas:
{top(inf['vistas'])}
Acciones:
{top(inf['acciones'])}
Escenarios:
{top(inf['escenarios'])}

Informe agregado: el identificador es un número al azar por navegador y no identifica a ninguna persona.""")
