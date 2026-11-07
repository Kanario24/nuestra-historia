import { Router } from 'express';
import { z } from 'zod';
import { availableCapital, isValidPrice, netProfit } from '@fc27/shared';
import { prisma } from '../../db';
import { ah, badRequest, conflict, notFound } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { log } from '../../lib/logger';
import { coins } from '../../lib/validate';
import { getGlobalLimits } from '../admin/appConfig';
import { analyzePlayers } from '../market/service';
import { budgetLimits, getSettings } from '../settings/service';
import { budgetState } from '../trades/accounting';

/** Advanced Purchase Manager: configuración individual de compras por jugador + presupuesto general. */
export const purchasesRouter = Router();

const planSchema = z.object({
  playerId: z.string().min(1),
  strategyId: z.string().nullable().optional(),
  maxBuyPrice: coins,
  targetSellPrice: coins,
  maxUnits: z.number().int().min(1).max(1000).default(1),
  budget: coins.default(0),
  minProfit: coins.default(0),
  tracking: z.boolean().default(true),
  active: z.boolean().default(false),
});

async function validatePlan(userId: string, p: z.infer<typeof planSchema>) {
  if (!isValidPrice(p.maxBuyPrice)) throw badRequest(`Precio máximo de compra ${p.maxBuyPrice} no es un precio válido del mercado`);
  if (!isValidPrice(p.targetSellPrice)) throw badRequest(`Precio objetivo ${p.targetSellPrice} no es un precio válido del mercado`);
  const s = await getSettings(userId);
  if (netProfit(p.maxBuyPrice, p.targetSellPrice, s.taxRate) < p.minProfit) {
    throw badRequest(`Con esos precios el beneficio neto (${netProfit(p.maxBuyPrice, p.targetSellPrice, s.taxRate)}) no alcanza el mínimo (${p.minProfit}) tras la comisión`);
  }
  if (p.budget > 0 && p.budget < p.maxBuyPrice) throw badRequest('El presupuesto del plan no cubre ni una unidad al precio máximo');
  if (!(await prisma.player.findFirst({ where: { id: p.playerId, userId } }))) throw notFound('Jugador no encontrado');
  if (p.strategyId && !(await prisma.strategy.findFirst({ where: { id: p.strategyId, userId } }))) throw notFound('Estrategia no encontrada');
}

purchasesRouter.get('/plans', ah(async (req, res) => {
  const userId = uid(req);
  const s = await getSettings(userId);
  const plans = await prisma.purchasePlan.findMany({ where: { userId }, include: { player: true, strategy: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' } });
  const analysis = await analyzePlayers(userId, plans.map((p) => p.playerId));
  const usage = await prisma.trade.groupBy({ by: ['purchasePlanId'], where: { userId, status: { in: ['BOUGHT', 'LISTED'] }, simulated: s.simulationMode }, _sum: { buyPrice: true }, _count: true });
  res.json({
    plans: plans.map((p) => {
      const u = usage.find((x) => x.purchasePlanId === p.id);
      return {
        ...p,
        currentPrice: analysis.get(p.playerId)?.stats?.current ?? null,
        expectedProfit: netProfit(p.maxBuyPrice, p.targetSellPrice, s.taxRate),
        invested: u?._sum.buyPrice ?? 0,
        units: u?._count ?? 0,
      };
    }),
  });
}));

purchasesRouter.post('/plans', ah(async (req, res) => {
  const userId = uid(req);
  const body = planSchema.parse(req.body);
  const limits = await getGlobalLimits();
  if ((await prisma.purchasePlan.count({ where: { userId } })) >= limits.maxPurchasePlansPerUser) throw conflict(`Máximo ${limits.maxPurchasePlansPerUser} planes de compra`);
  await validatePlan(userId, body);
  if (await prisma.purchasePlan.findUnique({ where: { userId_playerId: { userId, playerId: body.playerId } } })) throw conflict('Ese jugador ya tiene un plan de compra');
  const plan = await prisma.purchasePlan.create({ data: { ...body, strategyId: body.strategyId ?? null, userId } });
  await log('INFO', 'purchases', 'Plan de compra creado', { planId: plan.id }, userId);
  res.status(201).json({ plan });
}));

purchasesRouter.put('/plans/:id', ah(async (req, res) => {
  const userId = uid(req);
  const existing = await prisma.purchasePlan.findFirst({ where: { id: req.params.id, userId } });
  if (!existing) throw notFound('Plan no encontrado');
  const body = planSchema.parse({ ...existing, ...req.body, playerId: existing.playerId });
  await validatePlan(userId, body);
  const plan = await prisma.purchasePlan.update({ where: { id: existing.id }, data: { ...body, strategyId: body.strategyId ?? null } });
  res.json({ plan });
}));

purchasesRouter.post('/plans/bulk-toggle', ah(async (req, res) => {
  const userId = uid(req);
  const { ids, active } = z.object({ ids: z.array(z.string()).min(1).max(500), active: z.boolean() }).parse(req.body);
  const r = await prisma.purchasePlan.updateMany({ where: { userId, id: { in: ids } }, data: { active } });
  res.json({ updated: r.count });
}));

purchasesRouter.delete('/plans/:id', ah(async (req, res) => {
  const userId = uid(req);
  const r = await prisma.purchasePlan.deleteMany({ where: { id: req.params.id, userId } });
  if (!r.count) throw notFound('Plan no encontrado');
  res.json({ ok: true });
}));

const budgetSchema = z.object({
  totalBudget: coins,
  dailyPurchaseLimit: z.number().int().min(0).max(10_000),
  reservedCapital: coins,
  maxPerOperation: coins,
  maxConcurrentOps: z.number().int().min(0).max(10_000),
  maxPerPlayer: coins,
}).partial();

purchasesRouter.get('/budget', ah(async (req, res) => {
  const userId = uid(req);
  const s = await getSettings(userId);
  const limits = budgetLimits(s);
  const state = await budgetState(userId, undefined, s.simulationMode);
  const plansCommitted = await prisma.purchasePlan.aggregate({ where: { userId, active: true }, _sum: { budget: true } });
  res.json({ limits, state, available: availableCapital(limits, state), plansCommitted: plansCommitted._sum.budget ?? 0, simulationMode: s.simulationMode });
}));

purchasesRouter.put('/budget', ah(async (req, res) => {
  const userId = uid(req);
  const body = budgetSchema.parse(req.body);
  await getSettings(userId);
  await prisma.userSettings.update({ where: { userId }, data: body });
  await log('INFO', 'purchases', 'Presupuesto general actualizado', body, userId);
  res.json({ ok: true });
}));
