'use strict';
/* Firma ad-hoc del paquete de macOS (electron-builder, gancho afterPack).
   Sin certificado de Apple, electron-builder no firma y el ejecutable queda solo con la firma mínima del enlazador,
   sin sellar los recursos del paquete: `codesign --verify --deep --strict` lo rechaza. La firma ad-hoc («-») sella el
   paquete completo sin identidad de desarrollador. No quita el aviso de Gatekeeper (eso exige un certificado
   Developer ID y notarización, ver docs/FIRMA.md), pero deja un paquete íntegro. Si algún día se configuran los
   certificados, electron-builder firma después de este gancho y reemplaza esta firma. */
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return;
  const app = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.app');
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
  console.log('  • firma ad-hoc aplicada y verificada: ' + path.basename(app));
};
