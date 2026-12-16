// Arma la copia web que va dentro de las apps de celular y tablet.
//
// Es la misma distribución que se publica en GitHub Pages y que empaqueta la app de escritorio
// (`python3 -I val/build.py` → `dist/web`): el mismo motor, la misma interfaz y las mismas tablas de datos. La única
// diferencia es una línea en el encabezado de index.html que carga `capacitor.js` y `movil.js`, el puente con el teléfono (guardar
// planillas y respaldar los datos locales). La página solo vuelve a calcular la huella del motor, así que esa línea
// no altera la verificación del sello; aun así, este guion comprueba que el motor quedó idéntico.
import { execFileSync } from 'node:child_process';
import { cpSync, copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const movil = dirname(dirname(fileURLToPath(import.meta.url)));
const raiz = dirname(movil);
const www = join(movil, 'www');

execFileSync('python3', ['-I', join(raiz, 'val', 'build.py')], { stdio: 'inherit' });

rmSync(www, { recursive: true, force: true });
cpSync(join(raiz, 'dist', 'web'), www, { recursive: true });
copyFileSync(join(movil, 'movil.js'), join(www, 'movil.js'));
copyFileSync(join(movil, 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js'), join(www, 'capacitor.js'));
for (const f of ['LICENSE', 'NOTICE.md']) copyFileSync(join(raiz, f), join(www, f));

const indice = join(www, 'index.html');
const html = readFileSync(indice, 'utf8');
const n = html.split('</head>').length - 1;
if (n !== 1) throw new Error(`index.html debería tener un solo </head> y tiene ${n}`);
writeFileSync(indice, html.replace('</head>', '<script src="capacitor.js"></script><script src="movil.js"></script></head>'));

// El motor que va en la app tiene que ser exactamente el sellado.
const sello = JSON.parse(readFileSync(join(www, 'SELLO.json'), 'utf8'));
const pub = readFileSync(indice, 'utf8');
const M0 = '/*SFH-MOTOR:inicio*/', M1 = '/*SFH-MOTOR:fin*/';
const i = pub.indexOf(M0), j = pub.indexOf(M1);
if (i < 0 || j < 0) throw new Error('no se encontraron las marcas del motor en index.html');
const motor = pub.slice(i + M0.length, j).replace(/^\n+|\n+$/g, "");
const h = createHash('sha256').update(motor, 'utf8').digest('hex');
if (h !== sello.huellaMotor) throw new Error(`la huella del motor no coincide: ${h} ≠ ${sello.huellaMotor}`);
if (!existsSync(join(www, 'laminas', 'indice.json'))) throw new Error('faltan las láminas del atlas');
console.log(`www listo · versión ${sello.version} · huella ${sello.huella} · motor verificado`);
