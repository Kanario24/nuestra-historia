import type { UserSettings } from '@prisma/client';
import type { BudgetLimits } from '@fc27/shared';
import { prisma } from '../../db';

export async function getSettings(userId: string): Promise<UserSettings> {
  return prisma.userSettings.upsert({ where: { userId }, update: {}, create: { userId } });
}

export function budgetLimits(s: UserSettings): BudgetLimits {
  return {
    totalBudget: s.totalBudget,
    dailyPurchaseLimit: s.dailyPurchaseLimit,
    reservedCapital: s.reservedCapital,
    maxPerOperation: s.maxPerOperation,
    maxConcurrentOps: s.maxConcurrentOps,
    maxPerPlayer: s.maxPerPlayer,
  };
}
