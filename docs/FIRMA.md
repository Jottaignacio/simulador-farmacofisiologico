# Firma de los instaladores

Sin firma, los instaladores funcionan pero el sistema advierte al abrirlos:

- **Windows:** SmartScreen muestra «Windows protegió su PC». Se abre con «Más información → Ejecutar de todas formas».
- **macOS:** Gatekeeper bloquea la app descargada. Se abre con clic derecho → Abrir, o desde Ajustes del Sistema → Privacidad y seguridad.
- **Linux (AppImage):** no requiere firma; hay que darle permiso de ejecución (`chmod +x`).

Para quitar las advertencias hay que firmar, y eso exige certificados a nombre del autor, como persona natural:

| Plataforma | Qué se necesita | Dónde se pone |
|---|---|---|
| macOS | Cuenta del Apple Developer Program (pago anual) y un certificado «Developer ID Application»; notarización con Apple ID y contraseña de app | Secretos del repositorio `CSC_LINK` (certificado .p12 en base64), `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`; quitar `CSC_IDENTITY_AUTO_DISCOVERY: 'false'` del flujo |
| Windows | Certificado de firma de código (OV o EV) de una autoridad certificadora, o el servicio de firma en la nube de Microsoft (Azure Trusted Signing) | Secretos `CSC_LINK` y `CSC_KEY_PASSWORD`, o la configuración de `azureSignOptions` de electron-builder |

Los costos y requisitos de identidad cambian; conviene revisarlos en el sitio de cada proveedor al momento de comprar. Ninguna credencial se guarda en el código: solo en los secretos del repositorio.
