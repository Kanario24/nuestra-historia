import express, { Router } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config';
import { errorHandler } from './lib/errors';
import { requireAuth, requireJsonForMutations, requireRole } from './lib/auth';
import { authRouter } from './modules/auth/routes';
import { settingsRouter } from './modules/settings/routes';
import { eaRouter } from './modules/ea/routes';
import { marketRouter } from './modules/market/routes';
import { engineRouter } from './modules/engine/routes';
import { purchasesRouter } from './modules/purchases/routes';
import { sessionsRouter } from './modules/sessions/routes';
import { safetyRouter } from './modules/safety/routes';
import { tradesRouter } from './modules/trades/routes';
import { notificationsRouter } from './modules/notifications/routes';
import { dashboardRouter } from './modules/dashboard/routes';
import { adminRouter } from './modules/admin/routes';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        connectSrc: ["'self'"],
      },
    },
  }));
  if (!config.isProd) app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '6mb' }));
  app.use(cookieParser());
  app.use('/api', rateLimit({ windowMs: 60_000, limit: config.isTest ? 100_000 : 600, standardHeaders: true, legacyHeaders: false }));
  app.use('/api', requireJsonForMutations);

  app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
  app.use('/api/auth', authRouter);

  const api = Router();
  api.use(requireAuth);
  api.use('/settings', settingsRouter);
  api.use('/ea', eaRouter);
  api.use('/market', marketRouter);
  api.use('/engine', engineRouter);
  api.use('/purchases', purchasesRouter);
  api.use('/sessions', sessionsRouter);
  api.use('/safety', safetyRouter);
  api.use('/trades', tradesRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/admin', requireRole('ADMIN'), adminRouter);
  app.use('/api', api);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint no encontrado' }));

  // En producción el backend sirve el frontend compilado.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const webDist = [path.resolve(here, '../../web/dist'), path.resolve(here, '../web/dist')].find((p) => fs.existsSync(p));
  if (webDist) {
    app.use(express.static(webDist, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
