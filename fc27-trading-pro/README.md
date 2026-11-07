# FC27 TRADING PRO

Plataforma web para **analizar, planificar y registrar** operaciones de trading en el mercado de transferencias de EA SPORTS FC 27 Ultimate Team: catálogo de jugadores con análisis de precios, motor de 7 estrategias, gestor avanzado de compras con presupuestos estrictos, Session Manager, seguridad operativa (STOP ALL, anti-duplicados, anomalías), cartera, historial con exportación CSV, notificaciones en tiempo real (y Discord) y panel de administración.

> **Importante — qué hace y qué no hace.** EA no ofrece ninguna API autorizada para comprar o vender en el mercado de transferencias, y su API de lectura (FC Community API) sólo está disponible para sitios comunitarios aprobados. Por eso la plataforma **analiza y recomienda**, y **tú ejecutas** las operaciones en el juego o en la Web/Companion App oficiales y las confirmas aquí. No hay bots, ni inicio de sesión con credenciales de EA, ni conexiones simuladas. El modo automático está bloqueado y muestra el motivo. Detalles en [`docs/EA_INTEGRATION.md`](docs/EA_INTEGRATION.md).

## Puesta en marcha

Requisitos: Node.js ≥ 20.

```bash
cd fc27-trading-pro
npm install
cp .env.example server/.env        # edita JWT_SECRET
npm run db:deploy -w server       # aplica las migraciones (crea la BD SQLite)
npm run dev -w server              # API en http://localhost:4000
npm run dev -w web                 # Frontend en http://localhost:5173
```

La **primera cuenta registrada es administradora**. Para promover otra: `npm run make-admin -w server -- email@dominio`.

### Producción

```bash
npm run build      # compila frontend (web/dist) y backend (server/dist)
npm start          # aplica migraciones y sirve API + frontend en :4000
```

O con Docker (`Dockerfile` incluido; monta un volumen en `/data` para la base de datos):

```bash
docker build -t fc27-trading-pro .
docker run -p 4000:4000 -e JWT_SECRET=<cadena-aleatoria-larga> -v fc27data:/data fc27-trading-pro
```

Para PostgreSQL cambia `provider` en `server/prisma/schema.prisma` y regenera las migraciones.

## Pruebas

```bash
npm test                 # dominio (19 tests) + API de integración (19 tests)
npm run typecheck        # shared, server y web
node e2e/smoke.cjs       # E2E con navegador real (Playwright) contra un servidor con BD vacía
```

## Flujo de uso

1. **Configuración** → capital inicial, comisión, plataforma (PS/Xbox/PC), límites.
2. **Connect EA Account** → elige plataforma e importa tu club por CSV (opcional).
3. **Player Market** → añade jugadores y registra los precios que ves en el mercado oficial (o impórtalos por CSV). Con ≥3 observaciones aparecen precio de compra/venta recomendado, beneficio neto y rentabilidad.
4. **Trading Engine / Purchase Manager** → crea estrategias o planes por jugador (precio máximo, objetivo, unidades, presupuesto…).
5. **Ejecuta el análisis** (o una sesión del **Session Manager**). Las oportunidades se muestran; las que vulneran presupuestos quedan bloqueadas con el motivo.
6. Ejecuta la operación en la app oficial de EA y **confírmala** aquí con el precio real (o regístrala en **modo simulación**).
7. **Portfolio / Historial / Dashboard** → seguimiento, ventas, beneficio neto tras comisión, CSV.

## Estructura

```
shared/   Lógica de dominio pura (escalones de precio, comisión, estadísticas, estrategias, presupuesto, sesiones, CSV) + tests
server/   API Express + Prisma (auth, EA, mercado, motor, compras, sesiones, seguridad, operaciones, notificaciones, dashboard, admin) + tests
web/      React + Vite + Tailwind + Recharts (dashboard de usuario y panel de administración separado)
e2e/      Prueba funcional de extremo a extremo
docs/     Arquitectura e integración con EA
```

Más detalle en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---
Software independiente, no afiliado a Electronic Arts. EA SPORTS FC es marca de Electronic Arts Inc. Ninguna configuración de esta plataforma garantiza que una cuenta no sea sancionada; respeta siempre las normas de EA.
