"""Batería 2b — nivel de evidencia A/B de cada ficha coherente con la literatura (v67; reescrita desde su especificación en 1.0.0-rc.1).
Uso: python3 -I val/test_evidencia.py   (después de val/lit.py, que deja val/lit_actual.json)
Regla del motor (engine.js, EVID_PK): A = la curva del fármaco cae dentro de 2 veces de valores publicados NO usados para
calibrarla; B = mecanismo exploratorio. Aquí: A si el fármaco tiene al menos una métrica independiente (no está en
FIT_TMAX, FIT_TH, FIT_AUC ni FIT_VSS de ref.py, ni en CALIBRATED) y todas sus métricas caen dentro de 2 veces; desflurano e
isoflurano son A por la captación medida de Yasuda 1991 (val/test_cerebro.js)."""
import json, os, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
sys.path.insert(0, os.path.join(here, 'lit'))
from ref import FIT_TMAX, FIT_TH, FIT_AUC, FIT_VSS, CALIBRATED
L = json.load(open(os.path.join(here, 'lit_actual.json')))
fit = {'Tmax': FIT_TMAX, 't½': FIT_TH, 'AUC': FIT_AUC, 'Vss': FIT_VSS}
by = {}
for r in L['filas']:
    e = max(r['err'], 1 / r['err']); indep = r['id'] not in CALIBRATED and r['id'] not in fit.get(r['m'], set())
    d = by.setdefault(r['id'], {'ok': True, 'indep': False}); d['ok'] &= e <= 2; d['indep'] |= indep
A = {k for k, d in by.items() if d['ok'] and d['indep']} | {'desflurano', 'isoflurano'}
js = "const X=require('./val/ld.js')(['EVID_PK','DB']);console.log(JSON.stringify({ids:Object.keys(X.DB),ev:X.EVID_PK}))"
d = json.loads(subprocess.run(['node', '-e', js], cwd=root, capture_output=True, text=True, check=True).stdout)
mal = [f"{i}: motor {d['ev'].get(i, 'B')}, esperado {'A' if i in A else 'B'}" for i in d['ids'] if d['ev'].get(i, 'B') != ('A' if i in A else 'B')]
n = len(d['ids']); nA = sum(1 for i in d['ids'] if d['ev'].get(i, 'B') == 'A')
print(('OK   ' if not mal else 'FALLA') + f" nivel de evidencia de cada ficha coherente con la literatura: {n - len(mal)}/{n} ({nA} con evidencia A)" + ('' if not mal else ' · ' + '; '.join(mal[:6])))
print('RESULTADO:', 'aprobada' if not mal else 'FALLA'); sys.exit(1 if mal else 0)
