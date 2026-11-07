import type { BudgetState } from '@fc27/shared';
import { prisma } from '../../db';
import { getSettings } from '../settings/service';

export const OPEN_STATUSES = ['BOUGHT', 'LISTED'];

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Saldo de monedas calculado a partir de operaciones registradas:
 * capital inicial − compras abiertas + beneficio realizado + ajuste manual.
 * Las operaciones simuladas no afectan al saldo real.
 */
export async function coinBalance(userId: string, includeSimulated = false) {
  const s = await getSettings(userId);
  const sim = includeSimulated ? {} : { simulated: false };
  const [open, sold] = await Promise.all([
    prisma.trade.aggregate({ where: { userId, status: { in: OPEN_STATUSES }, ...sim }, _sum: { buyPrice: true }, _count: true }),
    prisma.trade.aggregate({ where: { userId, status: 'SOLD', ...sim }, _sum: { netProfit: true } }),
  ]);
  const invested = open._sum.buyPrice ?? 0;
  const realized = sold._sum.netProfit ?? 0;
  return { balance: s.initialCapital - invested + realized + s.coinAdjustment, invested, realized, openOps: open._count };
}

export async function budgetState(userId: string, playerId?: string, simulated = false): Promise<BudgetState> {
  const sim = { simulated };
  const [bal, today, inPlayer] = await Promise.all([
    coinBalance(userId, simulated),
    prisma.trade.count({ where: { userId, boughtAt: { gte: startOfToday() }, status: { not: 'CANCELLED' }, ...sim } }),
    playerId
      ? prisma.trade.aggregate({ where: { userId, playerId, status: { in: OPEN_STATUSES }, ...sim }, _sum: { buyPrice: true }, _count: true })
      : Promise.resolve({ _sum: { buyPrice: 0 }, _count: 0 }),
  ]);
  return {
    coinBalance: bal.balance,
    investedOpen: bal.invested,
    openOps: bal.openOps,
    purchasesToday: today,
    investedInPlayer: inPlayer._sum.buyPrice ?? 0,
    unitsInPlayer: inPlayer._count,
  };
}
