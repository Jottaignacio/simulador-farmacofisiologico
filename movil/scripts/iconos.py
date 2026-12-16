"""Genera los íconos y la pantalla de arranque de las apps de celular y tablet desde el ícono de la app de escritorio
(desktop/build/icon.png, 1024 px, que a su vez sale de marca/iconos.py). Así las cuatro plataformas llevan el mismo
gato. Uso: python3 -I movil/scripts/iconos.py   (requiere Pillow)"""
import glob, os
from PIL import Image, ImageDraw

movil = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
raiz = os.path.dirname(movil)
VERDE = (0x0D, 0x62, 0x66)      # fondo del ícono (marca/iconos.py)
FONDO = (0xED, 0xF1, 0xF0)      # fondo claro de la interfaz (mismo que la ventana de escritorio)
base = Image.open(os.path.join(raiz, 'desktop', 'build', 'icon.png')).convert('RGBA')

def lleno(lado):
    """El ícono sobre un cuadrado verde sin transparencia: lo que piden iOS y la máscara adaptable de Android."""
    c = Image.new('RGBA', base.size, VERDE + (255,))
    c.alpha_composite(base)
    return c.resize((lado, lado), Image.LANCZOS)

def redondo(lado):
    c = lleno(lado)
    m = Image.new('L', (lado * 4, lado * 4), 0)
    ImageDraw.Draw(m).ellipse((0, 0, lado * 4 - 1, lado * 4 - 1), fill=255)
    c.putalpha(m.resize((lado, lado), Image.LANCZOS))
    return c

def frente(lado):
    """Capa delantera del ícono adaptable (108 dp): el ícono ocupa los 72 dp centrales, dentro de la zona segura."""
    c = Image.new('RGBA', (lado, lado), (0, 0, 0, 0))
    a = round(lado * 72 / 108)
    c.alpha_composite(lleno(a), ((lado - a) // 2, (lado - a) // 2))
    return c

def arranque(ancho, alto):
    c = Image.new('RGB', (ancho, alto), FONDO)
    a = round(min(ancho, alto) * 0.28)
    i = base.resize((a, a), Image.LANCZOS)
    c.paste(i, ((ancho - a) // 2, (alto - a) // 2), i)
    return c

res = os.path.join(movil, 'android', 'app', 'src', 'main', 'res')
n = 0
for f in glob.glob(os.path.join(res, 'mipmap-*', '*.png')):
    lado = Image.open(f).size[0]
    nombre = os.path.basename(f)
    img = frente(lado) if 'foreground' in nombre else redondo(lado) if 'round' in nombre else base.resize((lado, lado), Image.LANCZOS)
    img.save(f, optimize=True); n += 1
for f in glob.glob(os.path.join(res, 'drawable*', 'splash.png')):
    w, h = Image.open(f).size
    arranque(w, h).save(f, optimize=True); n += 1
xc = os.path.join(movil, 'ios', 'App', 'App', 'Assets.xcassets')
lleno(1024).convert('RGB').save(os.path.join(xc, 'AppIcon.appiconset', 'AppIcon-512@2x.png'), optimize=True); n += 1
for f in glob.glob(os.path.join(xc, 'Splash.imageset', '*.png')):
    arranque(2732, 2732).save(f, optimize=True); n += 1
# Color de fondo de la capa trasera del ícono adaptable
p = os.path.join(res, 'values', 'ic_launcher_background.xml')
open(p, 'w', encoding='utf-8').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D6266</color>\n</resources>\n')
print(n, 'imágenes generadas')
