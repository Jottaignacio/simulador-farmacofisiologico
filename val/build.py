"""Arma simulador.html desde template (la página publicada) sustituyendo motor e interfaz, y le pone el sello de la
obra (autoría, versión y huella criptográfica). Uso: python3 -I val/build.py"""
import os, hashlib, json, datetime
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
h=open(os.path.join(root,'val','template.html'),encoding='utf-8').read().split('\n')
e=open(os.path.join(root,'engine.js'),encoding='utf-8').read().rstrip('\n').split('\n')
u=open(os.path.join(root,'ui.js'),encoding='utf-8').read().rstrip('\n').split('\n')
uso=open(os.path.join(root,'uso.js'),encoding='utf-8').read().rstrip('\n').split('\n')
cuenta=open(os.path.join(root,'cuenta.js'),encoding='utf-8').read().rstrip('\n').split('\n')
# Tablas de compatibilidad EV e interacciones PK/PD: van dentro de la página, no como archivos aparte, para que la
# copia siga siendo autocontenida y funcione sin internet (es la misma que empaqueta la app de escritorio). Cada tabla
# entra como un dato (el JSON tal cual, sin reformatear) y su módulo de consulta, que ya sirve en Node y en navegador.
DATOS=[('SFH_COMPAT','datos/compatibilidad.json','datos/compat.js'),
       ('SFH_INTER','datos/interacciones.json','datos/interacciones.js')]
datos=[]
for nombre,tabla,modulo in DATOS:
    datos.append('const %s = %s;' % (nombre, open(os.path.join(root,tabla),encoding='utf-8').read().strip()))
    datos += open(os.path.join(root,modulo),encoding='utf-8').read().rstrip('\n').split('\n')
# Destino del resumen de uso: variable de entorno o uso.config.json (no versionado). Vacío = la copia no envía nada y
# ni siquiera pregunta; el conteo queda solo en el navegador de quien la usa. Ver docs/USO.md.
cfg_p=os.path.join(root,'uso.config.json')
cfg=json.load(open(cfg_p,encoding='utf-8')) if os.path.exists(cfg_p) else {}
USO_CFG={'endpoint':os.environ.get('SFH_USO_ENDPOINT',cfg.get('endpoint','')),
         'grupo':os.environ.get('SFH_USO_GRUPO',cfg.get('grupo',''))}
# Servidor de cuentas (Supabase): variables de entorno o cuenta.config.json (no versionado). Vacío = sin inicio de
# sesión: la página no muestra «Mi cuenta» y no habla con ningún servidor. Solo la dirección del proyecto y su clave
# PÚBLICA (anon o sb_publishable_): una clave secreta salta la seguridad por fila y no puede ir en una página que
# cualquiera descarga, así que el build se niega a seguir. Ver docs/SERVIDOR.md.
cta_p=os.path.join(root,'cuenta.config.json')
cta=json.load(open(cta_p,encoding='utf-8')) if os.path.exists(cta_p) else {}
CUENTA_CFG={'url':os.environ.get('SFH_CUENTA_URL',cta.get('url','')).strip().rstrip('/'),
            'clave':os.environ.get('SFH_CUENTA_CLAVE',cta.get('clave','')).strip()}
def clave_secreta(k):
    if k.startswith('sb_secret_'): return 'es una clave secreta (sb_secret_)'
    p=k.split('.')
    if len(p)==3:
        import base64
        try: rol=json.loads(base64.urlsafe_b64decode(p[1]+'='*(-len(p[1])%4))).get('role')
        except Exception: return 'no se puede leer'
        if rol and rol!='anon': return 'tiene rol %s' % rol
    return ''
if CUENTA_CFG['url'] or CUENTA_CFG['clave']:
    if not CUENTA_CFG['url'].startswith('https://'): raise SystemExit('SFH_CUENTA_URL debe ser la dirección https:// del proyecto')
    if not CUENTA_CFG['clave']: raise SystemExit('falta SFH_CUENTA_CLAVE, la clave pública del proyecto')
    m=clave_secreta(CUENTA_CFG['clave'])
    if m: raise SystemExit('SFH_CUENTA_CLAVE %s: en la página va solo la clave pública (anon o sb_publishable_). No se construyó nada.' % m)
assert h.count('<script>')==1 and h.count('</script>')==1

# ── Sello de la obra ────────────────────────────────────────────────────────────────────────────────────────────────
# La huella se calcula sobre el texto exacto que se publica, de modo que cualquier cambio en el motor, en la interfaz o
# en la plantilla la mueve. El motor queda además entre marcas, para que la página pueda volver a calcular su propia
# huella en el navegador y avisar si el archivo fue alterado después de sellarlo (ver docs/SELLO.md).
AUTOR  = 'José Ignacio Farías Meza'
ORIGEN = 'https://github.com/Jottaignacio/simulador-farmacofisiologico'
VER    = next(l.split("'")[-2] for l in u if l.startswith('const APP_VER'))
M0, M1 = '/*SFH-MOTOR:inicio*/', '/*SFH-MOTOR:fin*/'
sha = lambda t: hashlib.sha256(t.encode('utf-8')).hexdigest()
motor_txt, ui_txt, tpl_txt, uso_txt, cuenta_txt = '\n'.join(e), '\n'.join(u), '\n'.join(h), '\n'.join(uso), '\n'.join(cuenta)
datos_txt = '\n'.join(datos)
extra = {}
for f in ['anat.js','atlas.js','atlas_corporal.js','atlas_corporal.css']:
    extra[f] = sha(open(os.path.join(root,f),encoding='utf-8').read())
obra = sha(motor_txt + ui_txt + tpl_txt + uso_txt + cuenta_txt + datos_txt + ''.join(extra[k] for k in sorted(extra)))
SELLO = {
  'obra': 'CHARLIE · Simulador farmacofisiológico', 'autor': AUTOR, 'version': VER,
  'fecha': datetime.date.today().isoformat(), 'huella': obra[:12], 'huellaObra': obra,
  'huellaMotor': sha(motor_txt), 'huellaInterfaz': sha(ui_txt), 'huellaPlantilla': sha(tpl_txt), 'huellaUso': sha(uso_txt), 'huellaCuenta': sha(cuenta_txt),
  'huellaDatos': sha(datos_txt),
  'archivos': extra, 'origen': ORIGEN, 'doi': None, 'licencia': 'Apache-2.0',
}
json.dump(SELLO, open(os.path.join(root,'SELLO.json'),'w',encoding='utf-8'), ensure_ascii=False, indent=1)

# El sello va en tres lugares que sobreviven a usos distintos: un bloque de datos que la interfaz lee y muestra, las
# etiquetas meta del encabezado (las lee un navegador o un rastreador sin ejecutar nada) y un comentario al inicio del
# archivo (sobrevive a copiar y pegar el fuente).
sello_js = ['const SFH_USO = ' + json.dumps(USO_CFG, ensure_ascii=False) + ';', 'const SFH_CUENTA = ' + json.dumps(CUENTA_CFG, ensure_ascii=False) + ';', 'const SFH_SELLO = ' + json.dumps({k:v for k,v in SELLO.items() if k!='archivos'}, ensure_ascii=False) + ';']
meta = ('<meta name="author" content="%s">'
        '<meta name="sfh-obra" content="%s %s">'
        '<meta name="sfh-huella" content="%s">'
        '<meta name="sfh-origen" content="%s">') % (AUTOR, SELLO['obra'], VER, SELLO['huella'], ORIGEN)
banner = ('<!-- %s %s · %s · huella %s · %s · licencia %s. Esta huella es la del contenido publicado: si el archivo se'
          ' modifica, deja de coincidir y la propia página lo avisa. Verificación: python3 -I val/sello.py -->'
          ) % (SELLO['obra'], VER, AUTOR, SELLO['huella'], ORIGEN, SELLO['licencia'])

# La marca de agua al imprimir se arma desde el sello, así que no hay un texto que se pueda olvidar de actualizar
agua = '%s %s · %s · huella %s\\A uso docente, no apto para decisiones clínicas' % (SELLO['obra'], VER, AUTOR, SELLO['huella'])
for k,l in enumerate(h):
    if '<body' in l: h[k] = l.replace('<body', '<body data-sello="' + agua + '"', 1); break
else: raise SystemExit('no se encontró <body> en la plantilla')

i,j=h.index('<script>'),h.index('</script>')
head=[banner]+h[:i+1]
head[1]=head[1].replace('<meta charset=utf8>','<meta charset=utf8>'+meta,1)
out=head+sello_js+[M0]+e+[M1]+datos+uso+cuenta+u+h[j:]
open(os.path.join(root,'simulador.html'),'w',encoding='utf-8').write('\n'.join(out))
print('simulador.html',len('\n'.join(out)),'· sello',SELLO['huella'],'· destino de uso:',USO_CFG['endpoint'] or '(ninguno: no envía)','· cuentas:',CUENTA_CFG['url'] or '(sin servidor: no hay inicio de sesión)')

# Distribución web autocontenida (la misma que empaqueta la app de escritorio y la que se publica como artefacto)
import shutil
d=os.path.join(root,'dist','web')
if os.path.isdir(d): shutil.rmtree(d)
os.makedirs(d)
shutil.copy(os.path.join(root,'simulador.html'),os.path.join(d,'index.html'))
for f in ['anat.js','atlas.js','atlas_corporal.js','atlas_corporal.css']: shutil.copy(os.path.join(root,f),d)
for sub in ['fonts','laminas']: shutil.copytree(os.path.join(root,sub),os.path.join(d,sub))
shutil.copy(os.path.join(root,'SELLO.json'),os.path.join(d,'SELLO.json'))
# Política de privacidad: página pública aparte, fuera de la huella de la obra (cambiar su texto no cambia el simulador).
# Es la dirección que piden las tiendas de apps; la ventana «Mi cuenta» enlaza a ella.
shutil.copy(os.path.join(root,'privacidad.html'),os.path.join(d,'privacidad.html'))
print('dist/web', sum(len(fs) for _,_,fs in os.walk(d)), 'archivos')
