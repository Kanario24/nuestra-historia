import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db';
import { ah, badRequest, notFound } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { log } from '../../lib/logger';
import { providers, manualSources } from '../ea/providers';
import { stopSession } from '../sessions/runner';
import { getGlobalLimits, globalLimitsSchema, setGlobalLimits } from './appConfig';

/** Panel de administración (requiere rol ADMIN; montado en /api/admin). */
export const adminRouter = Router();

adminRouter.get('/stats', ah(async (_req, res) => {
  const since = new Date(Date.now() - 86400_000);
  const [users, active24h, trades, sold, profit, opps, errors24h, sessions] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { lastLoginAt: { gte: since } } }),
    prisma.trade.count({ where: { simulated: false } }),
    prisma.trade.count({ where: { simulated: false, status: 'SOLD' } }),
    prisma.trade.aggregate({ where: { simulated: false, status: 'SOLD' }, _sum: { netProfit: true } }),
    prisma.opportunity.count(),
    prisma.activityLog.count({ where: { level: 'ERROR', createdAt: { gte: since } } }),
    prisma.sessionRun.count({ where: { status: 'RUNNING' } }),
  ]);
  res.json({ users, active24h, trades, sold, netProfit: profit._sum.netProfit ?? 0, opportunities: opps, errors24h, runningSessions: sessions });
}));

adminRouter.get('/users', ah(async (req, res) => {
  const { q } = z.object({ q: z.string().max(80).optional() }).parse(req.query);
  const users = await prisma.user.findMany({
    where: q ? { OR: [{ email: { contains: q } }, { name: { contains: q } }] } : {},
    select: { id: true, email: true, name: true, role: true, status: true, createdAt: true, lastLoginAt: true, _count: { select: { trades: true, players: true, strategies: true } } },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ users });
}));

adminRouter.patch('/users/:id', ah(async (req, res) => {
  const me = uid(req);
  const body = z.object({ role: z.enum(['USER', 'ADMIN']).optional(), status: z.enum(['ACTIVE', 'SUSPENDED']).optional() }).parse(req.body);
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw notFound('Usuario no encontrado');
  if (target.id === me && (body.role === 'USER' || body.status === 'SUSPENDED')) throw badRequest('No puedes quitarte permisos ni suspenderte a ti mismo');
  if (body.role === 'USER' && target.role === 'ADMIN' && (await prisma.user.count({ where: { role: 'ADMIN' } })) <= 1) throw badRequest('Debe quedar al menos un administrador');
  const user = await prisma.user.update({ where: { id: target.id }, data: body, select: { id: true, email: true, role: true, status: true } });
  if (body.status === 'SUSPENDED') await stopSession(target.id, 'Cuenta suspendida por administración');
  await log('SECURITY', 'admin', `Usuario ${target.email} actualizado: ${JSON.stringify(body)}`, undefined, me);
  res.json({ user });
}));

adminRouter.get('/activity', ah(async (req, res) => {
  const q = z.object({ level: z.enum(['INFO', 'WARN', 'ERROR', 'SECURITY']).optional(), userId: z.string().optional(), limit: z.coerce.number().int().min(1).max(500).default(200) }).parse(req.query);
  const logs = await prisma.activityLog.findMany({
    where: { ...(q.level ? { level: q.level } : {}), ...(q.userId ? { userId: q.userId } : {}) },
    include: { user: { select: { email: true } } },
    orderBy: { createdAt: 'desc' },
    take: q.limit,
  });
  res.json({ logs });
}));

adminRouter.get('/integrations', ah(async (_req, res) => {
  const [discordUsers, connections] = await Promise.all([
    prisma.userSettings.count({ where: { discordWebhookUrl: { not: null } } }),
    prisma.eaConnection.groupBy({ by: ['status'], _count: true }),
  ]);
  res.json({
    providers: providers.map(({ authorizationUrl, fetchClub, fetchCoins, ...p }) => p),
    manualSources,
    discord: { configuredUsers: discordUsers },
    connections: connections.map((c) => ({ status: c.status, count: c._count })),
  });
}));

adminRouter.get('/limits', ah(async (_req, res) => { res.json({ limits: await getGlobalLimits() }); }));

adminRouter.put('/limits', ah(async (req, res) => {
  const limits = globalLimitsSchema.parse({ ...(await getGlobalLimits()), ...req.body });
  await setGlobalLimits(limits);
  await log('SECURITY', 'admin', 'Límites globales actualizados', limits, uid(req));
  res.json({ limits });
}));
