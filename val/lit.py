"""Validación farmacocinética contra la literatura (referencias de val/lit/ref.py).
Uso: python3 -I val/lit.py [etiqueta]  → val/lit_<etiqueta>.json. Error = simulado/observado (1 si cae dentro del rango)."""
import json, subprocess, sys, os, math
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
sys.path.insert(0, os.path.join(here, 'lit'))
from ref import REF, DDI, VD_AP
tag = sys.argv[1] if len(sys.argv) > 1 else 'actual'
subprocess.run(['node', 'val_pk.js'], check=True, capture_output=True, cwd=root)
d = json.load(open(os.path.join(root, 'val_pk.json'))); S = {r['id']: r for r in d['drugs']}; DD = {x['label']: x['ratio'] for x in d['ddi']}
rows = []
def err(sim, v):
    lo, hi = v if isinstance(v, tuple) else (v, v)
    return 1.0 if lo <= sim <= hi else (sim / lo if sim < lo else sim / hi)
for k, ref in REF.items():
    if k not in S: continue
    s = S[k]; e = s['esc']; dose = s['dose']
    if 'cmax' in ref: v, rd = ref['cmax']; rows.append((k, 'Cmax', e['cmax'] * rd / dose, err(e['cmax'] * rd / dose, v)))
    if 'css' in ref: v, rd = ref['css']; rows.append((k, 'Css', e['css'] * rd / dose, err(e['css'] * rd / dose, v)))
    if 'auc' in ref: v, rd = ref['auc']; rows.append((k, 'AUC', e['auc'] * rd / dose, err(e['auc'] * rd / dose, v)))
    if 'tmax' in ref: rows.append((k, 'Tmax', e['tmax'], err(e['tmax'], ref['tmax'])))
    if 'th' in ref and e['th']: rows.append((k, 't½', e['th'], err(e['th'], ref['th'])))
    if 'vss' in ref and s['esc'].get('vssModel'):
        # Un volumen publicado aparente (Vd/F) se compara contra Vss/F del modelo: dividir por F es lo que hace
        # comparables las dos cantidades. Ver VD_AP en ref.py.
        vm = s['esc']['vssModel'] / (s.get('F') or 1) if k in VD_AP else s['esc']['vssModel']
        rows.append((k, 'Vss', vm, err(vm, ref['vss'])))
ddi = []
for x in DDI:
    if x['key'] in DD: ddi.append((x['label'], DD[x['key']], x['obs'], DD[x['key']] / x['obs']))
out = {'filas': [dict(id=a, m=b, sim=c, err=e) for a, b, c, e in rows], 'ddi': [dict(n=a, sim=b, obs=c, err=e) for a, b, c, e in ddi]}
json.dump(out, open(os.path.join(here, f'lit_{tag}.json'), 'w'), ensure_ascii=False, indent=1)
ok = True
for m in ['Cmax', 'Css', 'AUC', 'Tmax', 't½', 'Vss']:
    es = [max(r[3], 1 / r[3]) for r in rows if r[1] == m]
    if not es: continue
    w2 = sum(1 for x in es if x <= 2); gm = math.exp(sum(math.log(x) for x in es) / len(es))
    print(f'{m:5s} n={len(es):2d}  dentro de 2×: {w2}/{len(es)}  error medio {gm:.2f}')
    if m != 'Tmax' and w2 / len(es) < 0.8: ok = False
for r in rows:
    if max(r[3], 1 / r[3]) > 2: print(f'  fuera de 2×: {r[0]} {r[1]} sim {r[2]:.3g} (×{r[3]:.2f})')
for a, b, c, e in ddi: print(f'  interacción {a}: sim ×{b:.2f} obs ×{c:.2f} (error {max(e,1/e):.2f})')
print('RESULTADO:', 'aprobada' if ok else 'NO aprobada'); sys.exit(0 if ok else 1)
