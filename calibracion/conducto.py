#!/usr/bin/env python3
"""Conducto de calibración del índice de riesgo del simulador con MIMIC-IV (v4).

Uso:
    python3 -I calibracion/conducto.py <carpeta_mimic> <salida.json> [--fuente "MIMIC-IV Demo 2.2"]

<carpeta_mimic> contiene hosp/ e icu/ con los .csv.gz originales de PhysioNet. Funciona igual con el
MIMIC-IV completo (credencial de PhysioNet) que con la demo abierta de 100 pacientes (licencia ODbL v1.0).

Qué hace:
 1. Cohorte: primera estadía en UCI de cada paciente, edad ≥ 18 años y estadía ≥ 6 h.
 2. Rasgos: el peor valor de las primeras 24 h de cada variable, transformado con LAS MISMAS bisagras que
    usa engine.js en mortality() (por ejemplo, h_shock_map65 = 65 − PAM mínima, si es positivo).
 3. Desenlace: muerte hospitalaria (hospital_expire_flag).
 4. Ajuste en dos pasos:
      paso 1  logit P = alpha + gamma · Σ beta_lit · x     (¿el índice publicado sobre o subestima?)
      paso 2  se liberan uno a uno los términos con ≥ MIN_EVENTOS pacientes con evento y término activo;
              un término se marca usar = true solo si su IC 95 % no cruza el cero.
 5. Salida: un JSON solo con agregados (lista blanca de claves), que el simulador carga en
    «Coeficientes → cargar archivo». Con menos de MIN_PACIENTES pacientes el simulador lo rotula «demo».

Con la demo esto es una PRUEBA FUNCIONAL del procedimiento: con ~100 pacientes y ~10 muertes ningún
coeficiente es interpretable. Sirve para comprobar que el código corre de punta a punta y que el simulador
lee lo que el código produce.
"""
import argparse, datetime, json, math, os, sys

MIN_EVENTOS = 20
MIN_PACIENTES = 1000
VERSION = 'v4 (2026-12-01)'

# Coeficientes de literatura de engine.js (mortality). val/test_calibracion.js comprueba que coincidan.
BETA_LIT = {
    'h_shock_map65': math.log(1.114), 'h_shock_lac2': 0.55, 'h_shock_hr40': 0.80, 'h_shock_hr150': 0.40,
    'h_arr_k33': 0.50, 'h_arr_mg15': 0.30, 'h_hem_inr3': 0.40,
    'h_resp_paco2': 0.60, 'h_resp_rr10': 0.50, 'h_resp_spo292': 0.55,
    'h_hipox_spo288': 0.70, 'h_hipox_map60': 0.70, 'h_hipox_glu40': 0.50,
    'h_neuro_coma': 0.60, 'h_neuro_coma_sed': math.log(1.11), 'h_neuro_temp405': 0.70, 'h_neuro_temp35': 0.50,
    'h_neuro_na135': math.log(2.48) / 5, 'h_neuro_na150': 0.50, 'h_neuro_map130': 0.60,
    'h_met_glu350': 0.50, 'h_met_lac4': 0.20, 'h_met_alt': 0.40, 'h_met_ca75': 0.50, 'h_met_ca12': 0.50,
}
# Términos del motor que este conducto no reconstruye desde MIMIC (no hay variable equivalente fiable):
# h_shock_co3 (gasto cardíaco), h_arr_qtc (QTc), h_arr_k_a/h_arr_k_b (hiperkalemia ajustada por ERC),
# h_met_bili (exige INR > 1,8 y bilirrubina en el mismo momento), h_met_glu_mod/h_met_glu_sev.
NO_RECONSTRUIDOS = ['h_shock_co3', 'h_arr_qtc', 'h_arr_k_a', 'h_arr_k_b', 'h_met_bili', 'h_met_glu_mod', 'h_met_glu_sev']

CHART = {  # itemid de chartevents (MetaVision)
    'hr': [220045], 'map': [220052, 220181, 225312], 'rr': [220210, 224690], 'spo2': [220277],
    'tempC': [223762], 'tempF': [223761], 'gcs_e': [220739], 'gcs_v': [223900], 'gcs_m': [223901],
    'glu_c': [220621, 225664, 226537],
}
LAB = {  # itemid de labevents
    'lact': [50813], 'k': [50971, 50822], 'mg': [50960], 'inr': [51237], 'paco2': [50818],
    'na': [50983, 50824], 'alt': [50861], 'ca': [50893], 'glu_l': [50931, 50809],
}
SEDANTES = [222168, 221668, 225150, 221385, 221744, 225942]  # propofol, midazolam, dexmedetomidina, lorazepam, fentanilo
PLAUS = {'hr': (20, 250), 'map': (20, 200), 'rr': (2, 70), 'spo2': (50, 100), 'temp': (28, 44), 'glu': (10, 1500),
         'lact': (0.2, 30), 'k': (1.5, 9), 'mg': (0.5, 8), 'inr': (0.7, 15), 'paco2': (10, 150), 'na': (100, 180),
         'alt': (1, 20000), 'ca': (3, 18)}


def extraer(carpeta):
    import pandas as pd
    rd = lambda p, **k: pd.read_csv(os.path.join(carpeta, p), **k)
    pat = rd('hosp/patients.csv.gz', usecols=['subject_id', 'anchor_age'])
    adm = rd('hosp/admissions.csv.gz', usecols=['hadm_id', 'hospital_expire_flag'])
    icu = rd('icu/icustays.csv.gz', parse_dates=['intime', 'outtime'])
    icu = icu.sort_values('intime').groupby('subject_id', as_index=False).first()
    icu = icu.merge(pat, on='subject_id').merge(adm, on='hadm_id')
    icu = icu[(icu.anchor_age >= 18) & ((icu.outtime - icu.intime).dt.total_seconds() >= 6 * 3600)].copy()
    icu['fin24'] = icu.intime + pd.Timedelta(hours=24)
    win = icu[['stay_id', 'hadm_id', 'intime', 'fin24']]

    ids = sorted({i for v in CHART.values() for i in v})
    ce = rd('icu/chartevents.csv.gz', usecols=['stay_id', 'charttime', 'itemid', 'valuenum'], parse_dates=['charttime'])
    ce = ce[ce.itemid.isin(ids)].merge(win[['stay_id', 'intime', 'fin24']], on='stay_id')
    ce = ce[(ce.charttime >= ce.intime) & (ce.charttime <= ce.fin24)]
    lids = sorted({i for v in LAB.values() for i in v})
    le = rd('hosp/labevents.csv.gz', usecols=['hadm_id', 'charttime', 'itemid', 'valuenum'], parse_dates=['charttime'])
    le = le[le.itemid.isin(lids)].merge(win, on='hadm_id')
    le = le[(le.charttime >= le.intime - pd.Timedelta(hours=6)) & (le.charttime <= le.fin24)]
    ie = rd('icu/inputevents.csv.gz', usecols=['stay_id', 'starttime', 'itemid'], parse_dates=['starttime'])
    ie = ie[ie.itemid.isin(SEDANTES)].merge(win[['stay_id', 'intime', 'fin24']], on='stay_id')
    sed = set(ie[(ie.starttime >= ie.intime) & (ie.starttime <= ie.fin24)].stay_id)

    def serie(df, items, plaus, key='stay_id', conv=None):
        d = df[df.itemid.isin(items)].dropna(subset=['valuenum']).copy()
        if conv: d['valuenum'] = conv(d['valuenum'])
        lo, hi = PLAUS[plaus]; d = d[(d.valuenum >= lo) & (d.valuenum <= hi)]
        return d.groupby(key).valuenum
    out = icu[['stay_id', 'hadm_id', 'hospital_expire_flag']].rename(columns={'hospital_expire_flag': 'muerte'}).set_index('stay_id')
    by_c = lambda k, p, f: serie(ce, CHART[k], p).agg(f)
    out['hr_min'] = by_c('hr', 'hr', 'min'); out['hr_max'] = by_c('hr', 'hr', 'max')
    out['map_min'] = by_c('map', 'map', 'min'); out['map_max'] = by_c('map', 'map', 'max')
    out['rr_min'] = by_c('rr', 'rr', 'min'); out['spo2_min'] = by_c('spo2', 'spo2', 'min')
    tc = pd.concat([ce[ce.itemid.isin(CHART['tempC'])].assign(valuenum=lambda d: d.valuenum),
                    ce[ce.itemid.isin(CHART['tempF'])].assign(valuenum=lambda d: (d.valuenum - 32) * 5 / 9)])
    tc = tc.dropna(subset=['valuenum']); tc = tc[(tc.valuenum >= PLAUS['temp'][0]) & (tc.valuenum <= PLAUS['temp'][1])]
    out['temp_min'] = tc.groupby('stay_id').valuenum.min(); out['temp_max'] = tc.groupby('stay_id').valuenum.max()
    # GCS total: suma de los tres componentes registrados a la misma hora; el peor del día
    g = ce[ce.itemid.isin(CHART['gcs_e'] + CHART['gcs_v'] + CHART['gcs_m'])].dropna(subset=['valuenum'])
    gt = g.groupby(['stay_id', 'charttime']).agg(s=('valuenum', 'sum'), n=('itemid', 'nunique'))
    out['gcs_min'] = gt[gt.n == 3].groupby('stay_id').s.min()
    lab = lambda k, p, f: serie(le, LAB[k], p).agg(f)
    for k, p, f, col in [('lact', 'lact', 'max', 'lact_max'), ('k', 'k', 'min', 'k_min'), ('mg', 'mg', 'min', 'mg_min'),
                         ('inr', 'inr', 'max', 'inr_max'), ('paco2', 'paco2', 'max', 'paco2_max'), ('na', 'na', 'min', 'na_min'),
                         ('na', 'na', 'max', 'na_max'), ('alt', 'alt', 'max', 'alt_max'), ('ca', 'ca', 'min', 'ca_min'), ('ca', 'ca', 'max', 'ca_max')]:
        out[col] = lab(k, p, f)
    gl = pd.concat([serie(le, LAB['glu_l'], 'glu').min(), serie(ce, CHART['glu_c'], 'glu').min()], axis=1).min(axis=1)
    gh = pd.concat([serie(le, LAB['glu_l'], 'glu').max(), serie(ce, CHART['glu_c'], 'glu').max()], axis=1).max(axis=1)
    out['glu_min'] = gl; out['glu_max'] = gh
    out['sedado'] = out.index.isin(sed).astype(int)
    return out


def rasgos(df):
    """Las bisagras de engine.js mortality(), una por una. Un valor ausente no aporta (x = 0)."""
    import numpy as np, pandas as pd
    p = lambda s: s.fillna(np.nan).clip(lower=0).fillna(0.0)
    coma = (df.gcs_min <= 8).astype(float)
    X = pd.DataFrame(index=df.index)
    X['h_shock_map65'] = p(65 - df.map_min)
    X['h_shock_lac2'] = p(df.lact_max - 2)
    X['h_shock_hr40'] = p((40 - df.hr_min) / 10)
    X['h_shock_hr150'] = p((df.hr_max - 150) / 15)
    X['h_arr_k33'] = p((3.3 - df.k_min) / 0.3)
    X['h_arr_mg15'] = p((1.5 - df.mg_min) / 0.2)
    X['h_hem_inr3'] = p(df.inr_max - 3)
    X['h_resp_paco2'] = p((df.paco2_max - 50) / 8)
    X['h_resp_rr10'] = p((10 - df.rr_min) / 2)
    X['h_resp_spo292'] = p((92 - df.spo2_min) / 4)
    X['h_hipox_spo288'] = p((88 - df.spo2_min) / 4)
    X['h_hipox_map60'] = p((60 - df.map_min) / 8)
    X['h_hipox_glu40'] = p((40 - df.glu_min) / 8)
    X['h_neuro_coma'] = coma * (1 - df.sedado)          # coma sin sedación en curso: por enfermedad o toxicidad
    X['h_neuro_coma_sed'] = coma * df.sedado            # coma con sedación: aproximación del coma farmacológico
    X['h_neuro_temp405'] = p((df.temp_max - 40.5) / 0.7)
    X['h_neuro_temp35'] = p(35 - df.temp_min)
    X['h_neuro_na135'] = p(135 - df.na_min)
    X['h_neuro_na150'] = p((df.na_max - 150) / 5)
    X['h_neuro_map130'] = p((df.map_max - 130) / 10)
    X['h_met_glu350'] = p((df.glu_max - 350) / 100)
    X['h_met_lac4'] = p((df.lact_max - 4) / 2)
    X['h_met_alt'] = p((df.alt_max - 1000) / 1500)
    X['h_met_ca75'] = p((7.5 - df.ca_min) / 0.5)
    X['h_met_ca12'] = p(df.ca_max - 12)
    return X


def ajustar(X, y):
    import numpy as np, pandas as pd, statsmodels.api as sm
    claves = [k for k in BETA_LIT if k in X.columns]
    idx = sum(BETA_LIT[k] * X[k] for k in claves)
    m1 = sm.Logit(y, sm.add_constant(pd.DataFrame({'idx': idx}))).fit(disp=0)
    alpha, gamma = float(m1.params['const']), float(m1.params['idx'])
    ic_g = [float(v) for v in m1.conf_int().loc['idx']]
    coef, libres = {}, []
    for k in claves:
        ev = int(((X[k] > 0) & (y == 1)).sum())
        if ev < MIN_EVENTOS:
            coef[k] = {'beta_fit': None, 'beta_lit': round(BETA_LIT[k], 5), 'usar': False, 'eventos': ev, 'motivo': f'menos de {MIN_EVENTOS} pacientes con evento y término activo'}
        else:
            libres.append(k)
    if libres:
        resto = sum(BETA_LIT[k] * X[k] for k in claves if k not in libres)
        D = X[libres].copy(); D['_resto'] = gamma * resto
        m2 = sm.Logit(y, sm.add_constant(D)).fit(disp=0); ic = m2.conf_int()
        alpha = float(m2.params['const'])
        for k in libres:
            b = float(m2.params[k]); lo, hi = float(ic.loc[k][0]), float(ic.loc[k][1]); usar = lo > 0 or hi < 0
            coef[k] = {'beta_fit': round(b, 5), 'beta_lit': round(BETA_LIT[k], 5), 'usar': bool(usar), 'eventos': int(((X[k] > 0) & (y == 1)).sum()),
                       'ic95': [round(lo, 5), round(hi, 5)], 'motivo': None if usar else 'el intervalo de 95 % cruza el cero'}
    # discriminación aparente del índice recalibrado (AUC por pares), solo descriptiva
    lp = alpha + gamma * idx
    pos, neg = lp[y == 1].values, lp[y == 0].values
    auc = float(np.mean([(a > b) + 0.5 * (a == b) for a in pos for b in neg])) if len(pos) and len(neg) else None
    return {'alpha': round(alpha, 5), 'gamma': round(gamma, 5), 'gamma_ic95': [round(v, 5) for v in ic_g],
            'pacientes_con_evento': int(y.sum()), 'auc_aparente': None if auc is None else round(auc, 3), 'coef': coef}


PERMITIDAS = {'meta': {'fuente', 'pacientes', 'desenlace', 'fecha', 'min_eventos', 'version_conducto', 'demo', 'licencia', 'no_reconstruidos', 'cobertura'},
              'global': {'alpha', 'gamma', 'gamma_ic95', 'pacientes_con_evento', 'auc_aparente', 'coef'}}


def revisar(j):
    """El JSON solo puede llevar agregados: ninguna fila, ningún identificador."""
    prob = []
    for blk, perm in PERMITIDAS.items():
        for k in j.get(blk, {}):
            if k not in perm: prob.append(f'clave no permitida {blk}.{k}')
    txt = json.dumps(j)
    for bad in ['subject_id', 'hadm_id', 'stay_id', 'charttime']:
        if bad in txt: prob.append(f'aparece {bad}')
    return prob


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('carpeta'); ap.add_argument('salida'); ap.add_argument('--fuente', default='MIMIC-IV')
    ap.add_argument('--licencia', default='PhysioNet Credentialed Health Data License 1.5.0')
    a = ap.parse_args()
    df = extraer(a.carpeta); X = rasgos(df); y = df['muerte'].astype(float)
    cob = {c: round(float(df[c].notna().mean()), 2) for c in df.columns if c not in ('hadm_id', 'muerte', 'sedado')}
    g = ajustar(X, y)
    j = {'meta': {'fuente': a.fuente, 'pacientes': int(len(df)), 'desenlace': 'muerte hospitalaria', 'fecha': datetime.date.today().isoformat(),
                  'min_eventos': MIN_EVENTOS, 'version_conducto': VERSION, 'demo': len(df) < MIN_PACIENTES, 'licencia': a.licencia,
                  'no_reconstruidos': NO_RECONSTRUIDOS, 'cobertura': cob},
         'global': g}
    p = revisar(j)
    if p: sys.exit('JSON rechazado: ' + '; '.join(p))
    json.dump(j, open(a.salida, 'w'), ensure_ascii=False, indent=1)
    print(f"pacientes {len(df)} · muertes {int(y.sum())} · alpha {g['alpha']} · gamma {g['gamma']} (IC 95 % {g['gamma_ic95']}) · AUC aparente {g['auc_aparente']}")
    act = {k: int((X[k] > 0).sum()) for k in X.columns}
    print('términos activos (pacientes):', ', '.join(f'{k} {v}' for k, v in act.items() if v))
    print('términos liberados:', [k for k, t in g['coef'].items() if t['beta_fit'] is not None] or 'ninguno (eventos insuficientes)')


if __name__ == '__main__':
    main()
