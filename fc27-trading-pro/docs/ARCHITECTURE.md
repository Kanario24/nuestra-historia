# Arquitectura

```
┌──────────── web (React/Vite) ────────────┐        ┌──────────────── server (Express) ────────────────┐
│ Dashboard · Connect EA · Market · Engine  │  JSON  │ auth ─ settings ─ ea ─ market ─ engine ─ purchases│
│ Purchases · Sessions · Safety · Portfolio │ ─────▶ │ sessions(runner+scheduler) ─ safety ─ trades      │
│ History · Notifications · Settings · Admin│ ◀───── │ notifications(SSE+Discord) ─ dashboard ─ admin    │
└───────────────────────────────────────────┘  SSE   └──────────────┬─────────────────────┬─────────────┘
                     ▲                                               │ Prisma               │
                     └──────── @fc27/shared (dominio puro) ──────────┘                     ▼
                                                                                    SQLite / PostgreSQL
```

## Capas

| Capa | Dónde | Responsabilidad |
|---|---|---|
| Dominio | `shared/src` | Escalones de precio, comisión 5%, estadísticas, recomendación, 7 estrategias, control de presupuesto, planificación de sesiones, CSV. Sin E/S; probado de forma aislada y usado por backend y frontend (previsualizaciones). |
| Autenticación | `server/src/lib/auth.ts`, `modules/auth` | bcrypt (coste 12), JWT en cookie `httpOnly` + `SameSite=Strict`, cabecera `X-Requested-With` obligatoria en mutaciones (anti-CSRF), rate-limit en login/registro, roles `USER`/`ADMIN`, cuentas suspendibles. |
| Integración EA | `modules/ea` | Registro de proveedores con capacidades; importación de club; historial de conexiones. |
| Motor de análisis | `modules/market` | Estadísticas por jugador (ventana de 30 días, plataforma del usuario), anomalías y avisos de objetivo al registrar precios. |
| Motor de estrategias | `modules/engine` | Construye candidatos (estrategias + planes + posiciones abiertas), evalúa, aplica presupuesto, crea/actualiza/caduca oportunidades y notifica. |
| Gestión de operaciones | `modules/trades` | Compras/ventas/cancelaciones con validación de precio, presupuesto, duplicados y STOP ALL; contabilidad (saldo = inicial − invertido + realizado + ajuste). |
| Sesiones | `modules/sessions` | Runner con duración, intervalos, pausas, tandas, parada por errores consecutivos y programación. |
| Notificaciones | `modules/notifications` | Persistencia, tiempo real por SSE y webhook de Discord por tipo de evento. |
| Registro de actividad | `lib/logger.ts` | `ActivityLog` con niveles INFO/WARN/ERROR/SECURITY, consultable por usuario y admin. |
| Administración | `modules/admin` | Usuarios/permisos, actividad y errores, estadísticas globales, integraciones, límites globales. |

## Modelo de datos (Prisma)

`User` · `UserSettings` · `EaConnection` · `ConnectionEvent` · `Player` · `PriceObservation` · `Strategy` · `PurchasePlan` · `Opportunity` · `Trade` · `SessionConfig` · `SessionRun` · `ScheduledSession` · `Notification` · `ActivityLog` · `AppConfig`. Migraciones en `server/prisma/migrations`.

## Ciclo de vida

- **Oportunidad**: `DETECTED` (modo manual) / `AWAITING_CONFIRMATION` (semiautomático) / `BLOCKED` (presupuesto) → `CONFIRMED` · `DISMISSED` · `EXPIRED`. La confirmación reserva la oportunidad de forma atómica antes de registrar la operación y revierte si falla.
- **Operación**: `BOUGHT` → `LISTED` (pendiente de venta) → `SOLD`, o `CANCELLED`. `executionMethod`: `OFFICIAL_APP_MANUAL`, `SIMULATION` (o `AUTHORIZED_API` reservado).

## Seguridad

Validación con Zod en todos los endpoints, errores centralizados, aislamiento por `userId` en cada consulta, Helmet con CSP, CSV de exportación protegido contra inyección de fórmulas, webhooks de Discord validados por patrón de URL, imágenes sólo `https`.
