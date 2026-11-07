import { z } from 'zod';
import { prisma } from '../../db';

/** Límites globales configurados por administración. Se aplican a todos los usuarios. */
export const globalLimitsSchema = z.object({
  registrationOpen: z.boolean(),
  minCycleIntervalSec: z.number().min(5).max(3600),
  maxSessionMinutesCap: z.number().int().min(5).max(1440),
  maxPurchasePlansPerUser: z.number().int().min(1).max(500),
  maxStrategiesPerUser: z.number().int().min(1).max(100),
  maxPlayersPerUser: z.number().int().min(10).max(5000),
});
export type GlobalLimits = z.infer<typeof globalLimitsSchema>;

export const DEFAULT_LIMITS: GlobalLimits = {
  registrationOpen: true,
  minCycleIntervalSec: 10,
  maxSessionMinutesCap: 240,
  maxPurchasePlansPerUser: 100,
  maxStrategiesPerUser: 30,
  maxPlayersPerUser: 1000,
};

export async function getGlobalLimits(): Promise<GlobalLimits> {
  const row = await prisma.appConfig.findUnique({ where: { key: 'limits' } });
  if (!row) return DEFAULT_LIMITS;
  try {
    return { ...DEFAULT_LIMITS, ...globalLimitsSchema.partial().parse(JSON.parse(row.value)) };
  } catch {
    return DEFAULT_LIMITS;
  }
}

export async function setGlobalLimits(limits: GlobalLimits) {
  await prisma.appConfig.upsert({ where: { key: 'limits' }, update: { value: JSON.stringify(limits) }, create: { key: 'limits', value: JSON.stringify(limits) } });
}
