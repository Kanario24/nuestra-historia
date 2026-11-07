import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db';
import { ah, badRequest } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { log } from '../../lib/logger';
import { canExecuteTrades } from '../ea/providers';
import { notify } from '../notifications/service';
import { getSettings } from '../settings/service';
import { stopSession, getActiveRun } from '../sessions/runner';

/** Seguridad operativa: STOP ALL, modos de funcionamiento, simulación y registro de actividad. */
export const safetyRouter = Router();

safetyRouter.get('/status', ah(async (req, res) => {
  const userId = uid(req);
  const s = await getSettings(userId);
  const [pending, blocked, openTrades, errors24h] = await Promise.all([
    prisma.opportunity.count({ where: { userId, status: 'AWAITING_CONFIRMATION' } }),
    prisma.opportunity.count({ where: { userId, status: 'BLOCKED' } }),
    prisma.trade.count({ where: { userId, status: { in: ['BOUGHT', 'LISTED'] } } }),
    prisma.activityLog.count({ where: { userId, level: 'ERROR', createdAt: { gte: new Date(Date.now() - 86400_000) } } }),
  ]);
  res.json({
    emergencyStop: s.emergencyStop,
    operationMode: s.operationMode,
    simulationMode: s.simulationMode,
    requireConfirmation: s.requireConfirmation,
    maxConsecutiveErrors: s.maxConsecutiveErrors,
    duplicateWindowSec: s.duplicateWindowSec,
    anomalyThresholdPct: s.anomalyThresholdPct,
    sessionRunning: !!getActiveRun(userId),
    automatic: canExecuteTrades(),
    counters: { pending, blocked, openTrades, errors24h },
  });
}));

safetyRouter.post('/stop-all', ah(async (req, res) => {
  const userId = uid(req);
  await getSettings(userId);
  await prisma.userSettings.update({ where: { userId }, data: { emergencyStop: true } });
  await stopSession(userId, 'STOP ALL activado');
  const expired = await prisma.opportunity.updateMany({ where: { userId, status: { in: ['DETECTED', 'AWAITING_CONFIRMATION', 'BLOCKED'] } }, data: { status: 'EXPIRED', resolvedAt: new Date() } });
  await log('SECURITY', 'safety', `STOP ALL activado. ${expired.count} oportunidades anuladas`, undefined, userId);
  await notify(userId, 'ANOMALY', 'STOP ALL activado', `Motor y sesiones detenidos. ${expired.count} oportunidades pendientes anuladas.`, { severity: 'error', link: '/safety' });
  res.json({ ok: true, expired: expired.count });
}));

safetyRouter.post('/resume', ah(async (req, res) => {
  const userId = uid(req);
  await prisma.userSettings.update({ where: { userId }, data: { emergencyStop: false } });
  await log('SECURITY', 'safety', 'Operativa reanudada tras STOP ALL', undefined, userId);
  res.json({ ok: true });
}));

const modeSchema = z.object({
  operationMode: z.enum(['MANUAL', 'SEMI_AUTOMATIC', 'AUTOMATIC']).optional(),
  simulationMode: z.boolean().optional(),
});

safetyRouter.put('/mode', ah(async (req, res) => {
  const userId = uid(req);
  const body = modeSchema.parse(req.body);
  if (body.operationMode === 'AUTOMATIC') {
    const auto = canExecuteTrades();
    if (!auto.allowed) {
      await log('SECURITY', 'safety', 'Intento de activar modo automático rechazado (sin integración autorizada)', undefined, userId);
      throw badRequest(`Modo automático no disponible: ${auto.reason}`);
    }
  }
  await getSettings(userId);
  const s = await prisma.userSettings.update({ where: { userId }, data: body });
  await log('SECURITY', 'safety', `Modo: ${s.operationMode}, simulación: ${s.simulationMode ? 'sí' : 'no'}`, undefined, userId);
  res.json({ operationMode: s.operationMode, simulationMode: s.simulationMode });
}));

const activityQuery = z.object({
  level: z.enum(['INFO', 'WARN', 'ERROR', 'SECURITY']).optional(),
  category: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

safetyRouter.get('/activity', ah(async (req, res) => {
  const q = activityQuery.parse(req.query);
  res.json({ logs: await prisma.activityLog.findMany({ where: { userId: uid(req), ...(q.level ? { level: q.level } : {}), ...(q.category ? { category: q.category } : {}) }, orderBy: { createdAt: 'desc' }, take: q.limit }) });
}));

safetyRouter.get('/connections', ah(async (req, res) => {
  res.json({ events: await prisma.connectionEvent.findMany({ where: { userId: uid(req) }, orderBy: { createdAt: 'desc' }, take: 200 }) });
}));
