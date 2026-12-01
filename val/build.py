"""Arma simulador.html desde template (la página publicada) sustituyendo motor e interfaz. Uso: python3 -I val/build.py"""
import os
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
h=open(os.path.join(root,'val','template.html'),encoding='utf-8').read().split('\n')
e=open(os.path.join(root,'engine.js'),encoding='utf-8').read().rstrip('\n').split('\n')
u=open(os.path.join(root,'ui.js'),encoding='utf-8').read().rstrip('\n').split('\n')
assert h.count('<script>')==1 and h.count('</script>')==1
i,j=h.index('<script>'),h.index('</script>')
out=h[:i+1]+e+u+h[j:]
open(os.path.join(root,'simulador.html'),'w',encoding='utf-8').write('\n'.join(out))
print('simulador.html',len('\n'.join(out)))

# Distribución web autocontenida (la misma que empaqueta la app de escritorio y la que se publica como artefacto)
import shutil
d=os.path.join(root,'dist','web')
if os.path.isdir(d): shutil.rmtree(d)
os.makedirs(d)
shutil.copy(os.path.join(root,'simulador.html'),os.path.join(d,'index.html'))
for f in ['anat.js','atlas.js','atlas_corporal.js','atlas_corporal.css']: shutil.copy(os.path.join(root,f),d)
for sub in ['fonts','laminas']: shutil.copytree(os.path.join(root,sub),os.path.join(d,sub))
print('dist/web', sum(len(fs) for _,_,fs in os.walk(d)), 'archivos')
