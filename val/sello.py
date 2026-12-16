"""Verifica el sello de la obra. Uso:
  python3 -I val/sello.py                 → recalcula las huellas desde los fuentes y las compara con SELLO.json
  python3 -I val/sello.py <archivo.html>  → comprueba que ese archivo publicado lleve el sello y que su motor no haya
                                            sido alterado después de sellarlo
  python3 -I val/sello.py --leer <archivo>→ lee la marca invisible (caracteres de ancho cero) de un archivo exportado
                                            y dice de qué compilación salió
Salida: una línea por comprobación y un código de salida distinto de cero si alguna falla."""
import os, sys, hashlib, json, re
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sha = lambda t: hashlib.sha256(t.encode('utf-8')).hexdigest()
rd = lambda *p: open(os.path.join(root, *p), encoding='utf-8').read()
M0, M1 = '/*SFH-MOTOR:inicio*/', '/*SFH-MOTOR:fin*/'
bad = []
def chk(ok, q, det=''):
    print(('OK    ' if ok else 'FALLA ') + q + (' · ' + det if det else ''))
    if not ok: bad.append(q)

def leer_zw(txt):
    """Devuelve la huella escrita en caracteres de ancho cero, o None."""
    m = re.search('⁠([​‌]+)⁠', txt)
    if not m: return None
    bits = ''.join('1' if c == '‌' else '0' for c in m.group(1))
    if len(bits) % 4: return None
    return ''.join('%x' % int(bits[i:i + 4], 2) for i in range(0, len(bits), 4))

if len(sys.argv) > 2 and sys.argv[1] == '--leer':
    txt = open(sys.argv[2], encoding='utf-8', errors='replace').read()
    h = leer_zw(txt)
    S = json.loads(rd('SELLO.json'))
    chk(h is not None, 'el archivo lleva la marca invisible', h or 'no se encontró')
    if h: chk(h == S['huella'], 'la marca corresponde a la compilación sellada en SELLO.json', '%s frente a %s' % (h, S['huella']))
    sys.exit(1 if bad else 0)

S = json.loads(rd('SELLO.json'))
motor, ui, tpl = rd('engine.js').rstrip('\n'), rd('ui.js').rstrip('\n'), rd('val', 'template.html').rstrip('\n')
chk(sha(motor) == S['huellaMotor'], 'la huella del motor coincide con SELLO.json')
chk(sha(ui) == S['huellaInterfaz'], 'la huella de la interfaz coincide con SELLO.json')
if 'huellaDatos' in S:
    datos = []
    for tabla, modulo in [('datos/compatibilidad.json', 'datos/compat.js'), ('datos/interacciones.json', 'datos/interacciones.js')]:
        datos.append(rd(*tabla.split('/')).strip())
        datos.append(rd(*modulo.split('/')).rstrip('\n'))
    # el nombre de cada tabla no entra en la huella: se recompone igual que en val/build.py
    nombres = ['SFH_COMPAT', 'SFH_INTER']
    txt = '\n'.join('const %s = %s;\n%s' % (nombres[k // 2], datos[k], datos[k + 1]) for k in range(0, len(datos), 2))
    chk(sha(txt) == S['huellaDatos'], 'la huella de las tablas de datos coincide con SELLO.json')
chk(S['autor'] and S['origen'] and S['licencia'], 'el sello declara autoría, origen y licencia', '%s · %s' % (S['autor'], S['licencia']))

objetivo = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, 'simulador.html')
if os.path.exists(objetivo):
    pub = open(objetivo, encoding='utf-8').read()
    chk(S['huella'] in pub, 'el archivo publicado lleva la huella del sello', S['huella'])
    chk('name="author"' in pub and S['autor'] in pub, 'el encabezado declara la autoría en etiquetas meta')
    chk(M0 in pub and M1 in pub, 'el motor está entre marcas, de modo que su huella se puede recalcular')
    if M0 in pub and M1 in pub:
        src = pub[pub.index(M0) + len(M0):pub.index(M1)].strip('\n')
        chk(sha(src) == S['huellaMotor'], 'el motor del archivo publicado no fue alterado después de sellarlo',
            sha(src)[:12] + ' frente a ' + S['huellaMotor'][:12])
else:
    chk(False, 'existe el archivo publicado a verificar', objetivo)
print('RESULTADO:', 'aprobada' if not bad else 'FALLA (%d)' % len(bad))
sys.exit(1 if bad else 0)
