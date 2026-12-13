# Firma de los instaladores

Sin firma, los instaladores funcionan pero el sistema advierte al abrirlos:

- **Windows:** SmartScreen muestra «Windows protegió su PC». Se abre con «Más información → Ejecutar de todas formas».
- **macOS:** Gatekeeper bloquea la app descargada y avisa que no puede comprobar que esté libre de software malicioso.
  En macOS 15 y 26 ya no basta con clic derecho → Abrir: hay que intentar abrirla una vez, cerrar el aviso, ir a
  **Ajustes del Sistema → Privacidad y seguridad**, bajar hasta el mensaje sobre «Simulador Farmacofisiologico» y pulsar
  **Abrir igualmente** (pide la contraseña del Mac). Solo hay que hacerlo la primera vez.
- **Linux (AppImage):** no requiere firma; hay que darle permiso de ejecución (`chmod +x`).

Para quitar las advertencias hay que firmar, y eso exige certificados a nombre del autor, como persona natural:

| Plataforma | Qué se necesita | Dónde se pone |
|---|---|---|
| macOS | Cuenta del Apple Developer Program (pago anual) y un certificado «Developer ID Application»; notarización con Apple ID y contraseña de app | Secretos del repositorio `CSC_LINK` (certificado .p12 en base64), `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`; quitar `CSC_IDENTITY_AUTO_DISCOVERY: 'false'` del flujo |
| Windows | Certificado de firma de código (OV o EV) de una autoridad certificadora, o el servicio de firma en la nube de Microsoft (Azure Trusted Signing) | Secretos `CSC_LINK` y `CSC_KEY_PASSWORD`, o la configuración de `azureSignOptions` de electron-builder |

Los costos y requisitos de identidad cambian; conviene revisarlos en el sitio de cada proveedor al momento de comprar. Ninguna credencial se guarda en el código: solo en los secretos del repositorio.

## La app de macOS 1.0.0-rc.1 se cierra al abrirse

No es un problema de firma. La rc.1 terminaba a los 0,5 s de abrirse con `EXC_BREAKPOINT (SIGTRAP)` en el hilo
principal, firmada o no, y también con `--disable-gpu`. La causa era la «ó» del nombre interno del programa
(`productName`), que electron-builder usa como nombre del ejecutable, de los procesos auxiliares y de sus paquetes. Se
reprodujo en los Mac virtuales de GitHub con macOS 26.7.3 y 15.8.3: con tilde se cerraba siempre y sin tilde abría
siempre. Desde la rc.2 el nombre interno va sin tilde (el título de la ventana la conserva) y la integración continua
instala y abre la app en los tres sistemas antes de cada versión. Quien tenga la rc.1 en un Mac puede borrarla de
Aplicaciones e instalar la rc.2, o usar la versión web (`-web.zip`, se abre `index.html` en el navegador).

Firma ad-hoc: sin certificado, electron-builder deja el ejecutable con la firma mínima del enlazador y sin sellar los
recursos del paquete, y `codesign --verify --deep --strict` lo rechaza. Desde la rc.2 el gancho `desktop/firma-adhoc.js`
firma el paquete ad-hoc al construirlo y verifica la firma; la prueba de apertura de la integración continua la vuelve a
verificar en el paquete instalado. La firma ad-hoc no quita el aviso de Gatekeeper: para eso hace falta la firma con
certificado y la notarización de la tabla de arriba.
