"""Genera el ícono de la app de escritorio (desktop/build/icon.png, 1024 px) desde el logo A2 de marca/.
Uso: python3 -I marca/iconos.py   (requiere cairosvg: pip install cairosvg)"""
import os, cairosvg
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cuerpo = open(os.path.join(root, 'marca', 'a2_cuerpo.txt'), encoding='utf-8').read()
# Mismo fondo verde azulado redondeado del ícono anterior; el gato en blanco, la curva y las rayas en naranjo claro
icono = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">'
         '<rect x="4" y="4" width="112" height="112" rx="26" fill="#0D6266"/>'
         '<g transform="translate(14 12) scale(.92)">' + cuerpo.format(T='#FFFFFF', O='#FFB27A', P='#F0997B') + '</g></svg>')
open(os.path.join(root, 'marca', 'charlie-icono.svg'), 'w', encoding='utf-8').write(icono + '\n')
cairosvg.svg2png(bytestring=icono.encode(), write_to=os.path.join(root, 'desktop', 'build', 'icon.png'), output_width=1024, output_height=1024)
print('desktop/build/icon.png 1024 px')
