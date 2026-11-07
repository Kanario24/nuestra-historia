import { computeStats, deviationPct, median, recommend, type PriceStats, type Recommendation } from '@fc27/shared';
import { prisma } from '../../db';
import { notify } from '../notifications/service';
import { log } from '../../lib/logger';
import { getSettings } from '../settings/service';

export const ANALYSIS_WINDOW_DAYS = 30;

export interface PlayerAnalysis {
  stats: PriceStats | null;
  recommendation: Recommendation | null;
}

/** Estadísticas por jugador a partir de las observaciones reales de la plataforma del usuario. */
export async function analyzePlayers(userId: string, playerIds?: string[]): Promise<Map<string, PlayerAnalysis>> {
  const settings = await getSettings(userId);
  const since = new Date(Date.now() - ANALYSIS_WINDOW_DAYS * 86400_000);
  const obs = await prisma.priceObservation.findMany({
    where: { player: { userId }, platform: settings.platform, observedAt: { gte: since }, ...(playerIds ? { playerId: { in: playerIds } } : {}) },
    select: { playerId: true, price: true, observedAt: true },
    orderBy: { observedAt: 'asc' },
  });
  const grouped = new Map<string, { price: number; observedAt: Date }[]>();
  for (const o of obs) {
    if (!grouped.has(o.playerId)) grouped.set(o.playerId, []);
    grouped.get(o.playerId)!.push(o);
  }
  const out = new Map<string, PlayerAnalysis>();
  for (const pid of playerIds ?? [...grouped.keys()]) {
    const stats = computeStats(grouped.get(pid) ?? []);
    out.set(pid, { stats, recommendation: recommend(stats, settings.taxRate, settings.defaultBuyDiscount) });
  }
  return out;
}

/**
 * Registra una observación de precio y ejecuta los controles asociados:
 * detección de anomalías y aviso de precio objetivo alcanzado en posiciones abiertas.
 */
export async function recordObservation(userId: string, playerId: string, price: number, source: string, observedAt?: Date) {
  const settings = await getSettings(userId);
  const recent = await prisma.priceObservation.findMany({
    where: { playerId, platform: settings.platform },
    orderBy: { observedAt: 'desc' },
    take: 10,
    select: { price: true },
  });
  const obs = await prisma.priceObservation.create({
    data: { playerId, price, platform: settings.platform, source, observedAt: observedAt ?? new Date() },
    include: { player: { select: { name: true, rating: true } } },
  });
  const label = `${obs.player.name} (${obs.player.rating})`;

  if (recent.length >= 3) {
    const ref = median(recent.map((r) => r.price));
    const dev = deviationPct(price, ref);
    if (Math.abs(dev) >= settings.anomalyThresholdPct) {
      await notify(userId, 'ANOMALY', 'Anomalía de precio', `${label}: ${price} se desvía un ${dev.toFixed(1)}% de la mediana reciente (${ref}). Revisa el dato antes de operar.`, { severity: 'warning', link: `/market/${playerId}` });
      await log('WARN', 'anomaly', `Precio anómalo ${label}: ${price} vs mediana ${ref}`, { dev }, userId);
    }
  }

  const reached = await prisma.trade.findMany({
    where: { userId, playerId, status: { in: ['BOUGHT', 'LISTED'] }, targetSellPrice: { not: null, lte: price }, targetNotifiedAt: null },
  });
  for (const t of reached) {
    await prisma.trade.update({ where: { id: t.id }, data: { targetNotifiedAt: new Date() } });
    await notify(userId, 'TARGET_REACHED', 'Precio objetivo alcanzado', `${label} cotiza a ${price} (objetivo ${t.targetSellPrice}). Puedes listarlo para venta en la app oficial.`, { severity: 'success', link: '/portfolio' });
  }
  // Seguimiento: planes no activos con seguimiento activado avisan cuando el precio entra en zona de compra.
  const tracked = await prisma.purchasePlan.findFirst({ where: { userId, playerId, tracking: true, active: false } });
  if (tracked && price <= tracked.maxBuyPrice) {
    await notify(userId, 'OPPORTUNITY', 'Jugador en seguimiento en precio de compra', `${label} cotiza a ${price} (tu máximo: ${tracked.maxBuyPrice}). Activa el plan para que el motor lo evalúe.`, { link: '/purchases' });
  }
  return obs;
}
