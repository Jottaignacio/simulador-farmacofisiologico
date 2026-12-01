'use strict';
/* Pie de página (v63: notas plegadas en secciones). Reconstruida en v66; recuperada del proyecto en 1.0.0-rc.1. Uso: node val/test_pie.js
   · el pie existe y está formado solo por secciones plegables <details class="fsec"> con su título;
   · ninguna viene abierta por defecto; cada sección tiene texto y no hay títulos repetidos;
   · está la atribución de BodyParts3D; «Próxima fase» no anuncia trabajo ya hecho. */
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
let n = 0, bad = 0;
const chk = (ok, name, val, exp) => { n++; if (!ok) bad++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}: ${val} (esperado ${exp})`); };
const m = html.match(/<footer>([\s\S]*?)<\/footer>/);
chk(!!m, 'la página tiene pie', m ? 'sí' : 'no', 'sí');
if (m) {
  const body = m[1].trim(), secs = [...body.matchAll(/<details class="fsec"( open)?><summary>([^<]+)<\/summary>([\s\S]*?)<\/details>/g)];
  const resto = body.replace(/<details class="fsec"( open)?><summary>[^<]+<\/summary>[\s\S]*?<\/details>/g, '').trim();
  chk(secs.length >= 3, 'secciones plegables', secs.length, '≥ 3');
  chk(resto === '', 'nada fuera de las secciones', resto ? resto.slice(0, 60) : 'vacío', 'vacío');
  chk(secs.every(s => !s[1]), 'todas cerradas por defecto', secs.filter(s => s[1]).map(s => s[2]).join(', ') || 'ninguna abierta', 'ninguna abierta');
  chk(secs.every(s => s[3].replace(/<[^>]+>/g, '').trim().length > 30), 'cada sección tiene contenido', secs.map(s => s[3].replace(/<[^>]+>/g, '').trim().length).join('/'), '> 30 caracteres');
  const tit = secs.map(s => s[2]); chk(new Set(tit).size === tit.length, 'títulos sin repetir', tit.length, 'únicos');
  const prox = secs.find(s => /Próxima fase/i.test(s[2]));
  if (prox) { const txt = prox[3].toLowerCase(); const hechos = ['anestésicos inhalados', 'fase gaseosa', 'ocupación gaba', 'síndrome por infusión de propofol'].filter(k => txt.includes(k));
    chk(!hechos.length, '«Próxima fase» no anuncia trabajo ya hecho', hechos.join(', ') || 'ok', 'sin trabajo ya publicado'); }
}
chk(/BodyParts3D/.test(html + (fs.existsSync(path.join(__dirname, '..', 'atlas_corporal.js')) ? fs.readFileSync(path.join(__dirname, '..', 'atlas_corporal.js'), 'utf8') : '')), 'atribución de BodyParts3D presente', 'sí', 'sí');
console.log(`${n - bad}/${n} dentro de lo esperado · RESULTADO: ${bad ? 'FALLA' : 'aprobada'}`); process.exit(bad ? 1 : 0);
