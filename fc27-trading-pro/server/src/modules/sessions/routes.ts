import { Router } from 'express';
import { z } from 'zod';
import { planSession, validateSessionConfig } from '@fc27/shared';
import { prisma } from '../../db';
import { ah, badRequest, conflict, notFound } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { getGlobalLimits } from '../admin/appConfig';
import { availableCapital } from '@fc27/shared';
import { budgetLimits, getSettings } from '../settings/service';
import { budgetState } from '../trades/accounting';
import { getActiveRun, startSession, stopSession, toSessionConfig } from './runner';

export const sessionsRouter = Router();

const sec = z.number().min(0).max(86_400);
const configSchema = z.object({
  name: z.string().trim().min(1).max(60),
  strategyId: z.string().nullable().optional(),
  limitsEnabled: z.boolean(),
  maxSessionMinutes: z.number().int().min(1).max(1440),
  queryIntervalMinSec: sec,
  queryIntervalMaxSec: sec,
  pauseEveryCycles: z.number().int().min(0).max(10_000),
  pauseMinSec: sec,
  pauseMaxSec: sec,
  batchMinutes: z.number().int().min(0).max(1440),
  batchCount: z.number().int().min(0).max(100),
  breakBetweenBatchesMin: z.number().int().min(0).max(1440),
  cycleIntervalMinSec: sec,
  cycleIntervalMaxSec: sec,
  isDefault: z.boolean().optional(),
});

async function validate(userId: string, c: z.infer<typeof configSchema>) {
  const errs = validateSessionConfig(c);
  const limits = await getGlobalLimits();
  if (c.maxSessionMinutes > limits.maxSessionMinutesCap) errs.push(`La duración máxima permitida por administración es ${limits.maxSessionMinutesCap} min`);
  if (c.cycleIntervalMinSec < limits.minCycleIntervalSec) errs.push(`El tiempo mínimo entre ciclos permitido es ${limits.minCycleIntervalSec}s`);
  if (c.strategyId && !(await prisma.strategy.findFirst({ where: { id: c.strategyId, userId } }))) errs.push('Estrategia no encontrada');
  if (errs.length) throw badRequest(errs[0], { errors: errs });
}

sessionsRouter.get('/configs', ah(async (req, res) => {
  res.json({ configs: await prisma.sessionConfig.findMany({ where: { userId: uid(req) }, include: { strategy: { select: { name: true } } }, orderBy: { createdAt: 'asc' } }) });
}));

sessionsRouter.post('/configs', ah(async (req, res) => {
  const userId = uid(req);
  const body = configSchema.parse(req.body);
  await validate(userId, body);
  const config = await prisma.sessionConfig.create({ data: { ...body, strategyId: body.strategyId ?? null, userId } });
  res.status(201).json({ config });
}));

sessionsRouter.put('/configs/:id', ah(async (req, res) => {
  const userId = uid(req);
  const existing = await prisma.sessionConfig.findFirst({ where: { id: req.params.id, userId } });
  if (!existing) throw notFound('Configuración no encontrada');
  const body = configSchema.parse({ ...existing, ...req.body });
  await validate(userId, body);
  const config = await prisma.sessionConfig.update({ where: { id: existing.id }, data: { ...body, strategyId: body.strategyId ?? null } });
  res.json({ config });
}));

sessionsRouter.delete('/configs/:id', ah(async (req, res) => {
  const userId = uid(req);
  const r = await prisma.sessionConfig.deleteMany({ where: { id: req.params.id, userId } });
  if (!r.count) throw notFound('Configuración no encontrada');
  res.json({ ok: true });
}));

/** Resumen previo al inicio. */
sessionsRouter.get('/configs/:id/preview', ah(async (req, res) => {
  const userId = uid(req);
  const cfg = await prisma.sessionConfig.findFirst({ where: { id: req.params.id, userId }, include: { strategy: true } });
  if (!cfg) throw notFound('Configuración no encontrada');
  const settings = await getSettings(userId);
  const limits = await getGlobalLimits();
  const [strategies, plans, players] = await Promise.all([
    prisma.strategy.findMany({ where: { userId, active: true, ...(cfg.strategyId ? { id: cfg.strategyId } : {}) }, select: { name: true, type: true, priority: true } }),
    prisma.purchasePlan.count({ where: { userId, active: true, ...(cfg.strategyId ? { strategyId: cfg.strategyId } : {}) } }),
    prisma.player.count({ where: { userId } }),
  ]);
  const state = await budgetState(userId, undefined, settings.simulationMode);
  const warnings: string[] = [];
  if (!strategies.length && !plans) warnings.push('No hay estrategias ni planes de compra activos: la sesión no detectará nada.');
  if (settings.emergencyStop) warnings.push('STOP ALL está activo: reanuda antes de iniciar.');
  if (!settings.simulationMode) warnings.push('Modo simulación desactivado: las confirmaciones registrarán operaciones reales que debes ejecutar en la app oficial.');
  const sc = toSessionConfig(cfg);
  res.json({
    config: cfg,
    plan: planSession(sc, Math.max(1, players), new Date(), limits.minCycleIntervalSec),
    strategies,
    activePlans: plans,
    players,
    mode: settings.operationMode,
    simulationMode: settings.simulationMode,
    availableCapital: availableCapital(budgetLimits(settings), state),
    warnings,
    disclaimer: 'Estos parámetros controlan la carga del motor de análisis. Ninguna configuración elimina el riesgo de sanción por parte de EA.',
  });
}));

sessionsRouter.post('/start', ah(async (req, res) => {
  const { configId } = z.object({ configId: z.string() }).parse(req.body);
  res.status(201).json({ run: await startSession(uid(req), configId) });
}));

sessionsRouter.post('/stop', ah(async (req, res) => {
  const stopped = await stopSession(uid(req));
  if (!stopped) throw conflict('No hay ninguna sesión en curso');
  res.json({ ok: true });
}));

sessionsRouter.get('/current', ah(async (req, res) => {
  const userId = uid(req);
  const active = getActiveRun(userId);
  const run = active ? await prisma.sessionRun.findUnique({ where: { id: active.runId } }) : null;
  res.json({ run });
}));

sessionsRouter.get('/runs', ah(async (req, res) => {
  res.json({ runs: await prisma.sessionRun.findMany({ where: { userId: uid(req) }, include: { config: { select: { name: true } } }, orderBy: { startedAt: 'desc' }, take: 100 }) });
}));

sessionsRouter.get('/scheduled', ah(async (req, res) => {
  res.json({ scheduled: await prisma.scheduledSession.findMany({ where: { userId: uid(req) }, include: { config: { select: { name: true } } }, orderBy: { startAt: 'desc' }, take: 100 }) });
}));

sessionsRouter.post('/scheduled', ah(async (req, res) => {
  const userId = uid(req);
  const body = z.object({ configId: z.string(), startAt: z.coerce.date(), note: z.string().max(200).optional() }).parse(req.body);
  if (body.startAt.getTime() < Date.now() - 60_000) throw badRequest('La fecha de inicio debe ser futura');
  if (!(await prisma.sessionConfig.findFirst({ where: { id: body.configId, userId } }))) throw notFound('Configuración no encontrada');
  const scheduled = await prisma.scheduledSession.create({ data: { ...body, userId } });
  res.status(201).json({ scheduled });
}));

sessionsRouter.delete('/scheduled/:id', ah(async (req, res) => {
  const r = await prisma.scheduledSession.updateMany({ where: { id: req.params.id, userId: uid(req), status: 'PENDING' }, data: { status: 'CANCELLED' } });
  if (!r.count) throw notFound('Programación no encontrada o ya ejecutada');
  res.json({ ok: true });
}));
