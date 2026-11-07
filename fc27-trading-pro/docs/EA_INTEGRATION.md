# Integración con EA SPORTS FC 27 — investigación y decisiones

_Investigado el 7 de noviembre de 2026._

## Qué ofrece EA realmente

| Posibilidad | Situación | Fuente |
|---|---|---|
| **FC Community API** (lectura de datos del club: jugadores, formaciones, tácticas) | Existe, con flujo de autorización de EA y sin compartir la contraseña. **Sólo para sitios aprobados** (FUT.GG, FUTWIZ, FUTBIN). EA indica que **no acepta solicitudes de otros sitios** por ahora y advierte de que no se confíe en flujos de login de EA de sitios no aprobados. | [EA – Pitch Notes: Community API](https://www.ea.com/games/ea-sports-fc/fc-27/news/pitch-notes-fc26-community-api-update), [Foro EA](https://forums.ea.com/blog/ea-sports-fc-game-info-hub-en/ea-sports-fc%E2%84%A2-26--community-api-update/13592541) |
| **API para comprar/vender** en el mercado de transferencias | **No existe** ninguna API pública ni autorizada. | — |
| **Automatización** (bots, auto-buyers) | **Prohibida** por las normas de EA; puede conllevar restricciones del mercado o bans. | [EA Help – FC Rules](https://help.ea.com/help/ea-sports-fc/fc-rules) |
| Web App / Companion App | Canales oficiales donde el jugador opera manualmente (acceso al mercado sujeto a requisitos). | [EA Help – Transfer Market en Web/Companion](https://help.ea.com/help/ea-sports-fc/transfer-market-web-and-companion-apps) |

## Decisiones de diseño

- **Sin credenciales de EA**: no hay formulario de login de EA, no se almacenan contraseñas, no se usan cookies ni sesiones de terceros.
- **Sin conexiones simuladas**: el botón de conexión consulta el proveedor; si no está autorizado devuelve `503` con el motivo y lo registra en el historial de conexiones.
- **Datos reales del usuario**: precios observados (manual o CSV), club importado por CSV y saldo conciliado manualmente. Ningún dato se inventa; sin ≥3 observaciones no hay recomendación.
- **Ejecución por canales oficiales**: el motor genera *oportunidades*; una compra sólo existe cuando el usuario declara haberla ejecutado en la app oficial (o la registra como simulada).
- **Modo automático bloqueado**: `canExecuteTrades()` devuelve `false` mientras no exista un proveedor autorizado con capacidad `executeTrades`.
- **Session Manager**: limita la carga del motor propio (que no contacta con EA). No incluye aleatorización para "parecer humano", evasión de CAPTCHA, ni técnicas anti-detección.

## Cómo añadir una integración futura autorizada

1. Implementa `EaIntegrationProvider` en `server/src/modules/ea/providers.ts` (`authorizationUrl`, `fetchClub`, `fetchCoins`…), con `available: true` y sus `capabilities` reales.
2. Añade la ruta de *callback* OAuth en `server/src/modules/ea/routes.ts` para canjear el código, guardar el token cifrado y marcar `EaConnection.status = CONNECTED`.
3. El resto de la plataforma (Connect EA, modo automático, admin) lee `capabilities` y se adapta sin cambios.
