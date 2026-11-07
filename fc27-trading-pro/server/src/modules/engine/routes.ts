import { Router } from 'express';
import { z } from 'zod';
import { STRATEGY_INFO, STRATEGY_TYPES } from '@fc27/shared';
import { prisma } from '../../db';
import { ah, badRequest, conflict, notFound } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { log } from '../../lib/logger';
import { coins, parseJson } from '../../lib/validate';
import { getGlobalLimits } from '../admin/appConfig';
import { getSettings } from '../settings/service';
import { recordBuy, sellTrade } from '../trades/service';
import { OPEN_OPPORTUNITY, runAnalysis } from './service';

export const engineRouter = Router();

const paramsSchema = z.object({
  playerIds: z.array(z.string()).max(500).optional(),
  discountPct: z.number().min(0).max(90).optional(),
  minVolatilityPct: z.number().min(0).max(100).optional(),
  bandK: z.number().min(0).max(5).optional(),
  rangeMin: coins.optional(),
  rangeMax: coins.optional(),
  minRoiPct: z.number().min(0).max(1000).optional(),
}).strict();

const strategySchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(STRATEGY_TYPES),
  maxBuyPrice: coins.default(0),
  targetSellPrice: coins.default(0),
  minProfit: coins.default(0),
  capital: coins.default(0),
  maxUnits: z.number().int().min(0).max(1000).default(0),
  priority: z.number().int().min(1).max(10).default(5),
  active: z.boolean().default(false),
  params: paramsSchema.default({}),
}).refine((s) => !(s.params.rangeMin && s.params.rangeMax && s.params.rangeMin >= s.params.rangeMax), { message: 'El mínimo del rango debe ser menor que el máximo', path: ['params'] })
  .refine((s) => !(s.maxBuyPrice && s.targetSellPrice && s.targetSellPrice <= s.maxBuyPrice), { message: 'El precio objetivo debe superar el precio máximo de compra', path: ['targetSellPrice'] });

const serialize = <T extends { params: string }>(s: T) => ({ ...s, params: parseJson(s.params, {}) });

engineRouter.get('/strategy-types', (_req, res) => {
  res.json({ types: STRATEGY_TYPES.map((t) => ({ type: t, ...STRATEGY_INFO[t] })) });
});

engineRouter.get('/strategies', ah(async (req, res) => {
  const userId = uid(req);
  const strategies = await prisma.strategy.findMany({ where: { userId }, orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }] });
  const perf = await prisma.trade.groupBy({ by: ['strategyId'], where: { userId, status: 'SOLD' }, _sum: { netProfit: true }, _count: true });
  const open = await prisma.trade.groupBy({ by: ['strategyId'], where: { userId, status: { in: ['BOUGHT', 'LISTED'] } }, _sum: { buyPrice: true }, _count: true });
  res.json({
    strategies: strategies.map((s) => ({
      ...serialize(s),
      performance: {
        sold: perf.find((p) => p.strategyId === s.id)?._count ?? 0,
        profit: perf.find((p) => p.strategyId === s.id)?._sum.netProfit ?? 0,
        openUnits: open.find((p) => p.strategyId === s.id)?._count ?? 0,
        invested: open.find((p) => p.strategyId === s.id)?._sum.buyPrice ?? 0,
      },
    })),
  });
}));

engineRouter.post('/strategies', ah(async (req, res) => {
  const userId = uid(req);
  const body = strategySchema.parse(req.body);
  const limits = await getGlobalLimits();
  if ((await prisma.strategy.count({ where: { userId } })) >= limits.maxStrategiesPerUser) throw conflict(`Máximo ${limits.maxStrategiesPerUser} estrategias`);
  const s = await prisma.strategy.create({ data: { ...body, params: JSON.stringify(body.params), userId } });
  await log('INFO', 'engine', `Estrategia creada: ${s.name}`, undefined, userId);
  res.status(201).json({ strategy: serialize(s) });
}));

engineRouter.put('/strategies/:id', ah(async (req, res) => {
  const userId = uid(req);
  const existing = await prisma.strategy.findFirst({ where: { id: req.params.id, userId } });
  if (!existing) throw notFound('Estrategia no encontrada');
  const body = strategySchema.parse({ ...serialize(existing), ...req.body });
  const s = await prisma.strategy.update({ where: { id: existing.id }, data: { ...body, params: JSON.stringify(body.params) } });
  res.json({ strategy: serialize(s) });
}));

engineRouter.delete('/strategies/:id', ah(async (req, res) => {
  const userId = uid(req);
  const existing = await prisma.strategy.findFirst({ where: { id: req.params.id, userId } });
  if (!existing) throw notFound('Estrategia no encontrada');
  await prisma.strategy.delete({ where: { id: existing.id } });
  res.json({ ok: true });
}));

engineRouter.post('/run', ah(async (req, res) => {
  const userId = uid(req);
  const { strategyId } = z.object({ strategyId: z.string().optional() }).parse(req.body ?? {});
  res.json({ result: await runAnalysis(userId, { strategyId }) });
}));

const oppQuery = z.object({ status: z.enum(['open', 'all', 'DETECTED', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'DISMISSED', 'EXPIRED', 'BLOCKED']).default('open') });

engineRouter.get('/opportunities', ah(async (req, res) => {
  const userId = uid(req);
  const { status } = oppQuery.parse(req.query);
  const where = status === 'open' ? { status: { in: OPEN_OPPORTUNITY } } : status === 'all' ? {} : { status };
  const opportunities = await prisma.opportunity.findMany({
    where: { userId, ...where },
    include: { player: true, strategy: { select: { name: true, type: true } }, purchasePlan: { select: { id: true } } },
    orderBy: [{ netProfit: 'desc' }],
    take: 200,
  });
  res.json({ opportunities });
}));

const confirmSchema = z.object({
  /** Precio real al que se ejecutó en la app oficial (puede diferir del detectado). */
  price: coins.optional(),
  executedInOfficialApp: z.boolean().default(false),
});

/**
 * Confirmación de una oportunidad: el usuario indica que ha ejecutado la operación
 * por los canales oficiales (o, en modo simulación, que quiere registrarla simulada).
 */
engineRouter.post('/opportunities/:id/confirm', ah(async (req, res) => {
  const userId = uid(req);
  const body = confirmSchema.parse(req.body ?? {});
  const opp = await prisma.opportunity.findFirst({ where: { id: req.params.id, userId } });
  if (!opp) throw notFound('Oportunidad no encontrada');
  if (opp.status === 'CONFIRMED') throw conflict('Esta oportunidad ya fue confirmada');
  if (!['DETECTED', 'AWAITING_CONFIRMATION'].includes(opp.status)) throw conflict(`No se puede confirmar una oportunidad en estado ${opp.status}`);
  const price = body.price ?? opp.price;
  // Reserva atómica: sólo una confirmación concurrente puede continuar.
  const claim = await prisma.opportunity.updateMany({ where: { id: opp.id, status: opp.status }, data: { status: 'CONFIRMED', resolvedAt: new Date() } });
  if (claim.count === 0) throw conflict('Esta oportunidad ya fue procesada');
  let trade;
  try {
    if (opp.side === 'BUY') {
      trade = await recordBuy(userId, {
        playerId: opp.playerId, price, targetSellPrice: opp.targetSellPrice, strategyId: opp.strategyId, purchasePlanId: opp.purchasePlanId,
        opportunityId: opp.id, executedInOfficialApp: body.executedInOfficialApp,
      });
    } else {
      if (!opp.tradeId) throw badRequest('Señal de venta sin operación asociada');
      trade = await sellTrade(userId, opp.tradeId, price, body.executedInOfficialApp);
    }
  } catch (e) {
    await prisma.opportunity.update({ where: { id: opp.id }, data: { status: opp.status, resolvedAt: null } });
    throw e;
  }
  res.json({ trade });
}));

engineRouter.post('/opportunities/:id/dismiss', ah(async (req, res) => {
  const userId = uid(req);
  const r = await prisma.opportunity.updateMany({ where: { id: req.params.id, userId, status: { in: OPEN_OPPORTUNITY } }, data: { status: 'DISMISSED', resolvedAt: new Date() } });
  if (!r.count) throw notFound('Oportunidad no encontrada o ya resuelta');
  res.json({ ok: true });
}));

engineRouter.get('/mode', ah(async (req, res) => {
  const s = await getSettings(uid(req));
  res.json({ operationMode: s.operationMode, simulationMode: s.simulationMode });
}));
