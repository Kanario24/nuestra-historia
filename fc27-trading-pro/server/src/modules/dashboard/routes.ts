import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db';
import { ah } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { getSettings } from '../settings/service';
import { coinBalance } from '../trades/accounting';

export const dashboardRouter = Router();

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
function startOf(unit: 'day' | 'week' | 'month') {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (unit === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (unit === 'month') d.setDate(1);
  return d;
}

/** Todas las cifras proceden de operaciones registradas y observaciones de precio reales. */
dashboardRouter.get('/', ah(async (req, res) => {
  const userId = uid(req);
  const { simulated, days } = z.object({ simulated: z.enum(['true', 'false']).default('false'), days: z.coerce.number().int().min(7).max(365).default(30) }).parse(req.query);
  const sim = simulated === 'true';
  const settings = await getSettings(userId);
  const trades = await prisma.trade.findMany({ where: { userId, simulated: sim }, include: { strategy: { select: { name: true } } } });
  const live = trades.filter((t) => t.status !== 'CANCELLED');
  const sold = live.filter((t) => t.status === 'SOLD');
  const open = live.filter((t) => t.status === 'BOUGHT' || t.status === 'LISTED');
  const profitSince = (d: Date) => sold.filter((t) => t.soldAt! >= d).reduce((a, t) => a + (t.netProfit ?? 0), 0);
  const balance = await coinBalance(userId, sim);
  const pendingConfirm = await prisma.opportunity.count({ where: { userId, status: 'AWAITING_CONFIRMATION' } });
  const openOpps = await prisma.opportunity.count({ where: { userId, status: { in: ['DETECTED', 'AWAITING_CONFIRMATION'] } } });

  // Series diarias
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const series: { date: string; profit: number; buys: number; sells: number; capital: number }[] = [];
  const profitBefore = sold.filter((t) => t.soldAt! < start).reduce((a, t) => a + (t.netProfit ?? 0), 0);
  let cumulative = settings.initialCapital + profitBefore;
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const k = dayKey(d);
    const daySold = sold.filter((t) => dayKey(t.soldAt!) === k);
    const profit = daySold.reduce((a, t) => a + (t.netProfit ?? 0), 0);
    cumulative += profit;
    series.push({ date: k, profit, sells: daySold.length, buys: live.filter((t) => dayKey(t.boughtAt) === k).length, capital: cumulative });
  }

  // Rendimiento por estrategia
  const byStrategy = new Map<string, { name: string; profit: number; trades: number; wins: number }>();
  for (const t of sold) {
    const name = t.strategy?.name ?? (t.purchasePlanId ? 'Planes de compra' : 'Manual');
    const e = byStrategy.get(name) ?? { name, profit: 0, trades: 0, wins: 0 };
    e.profit += t.netProfit ?? 0;
    e.trades++;
    if ((t.netProfit ?? 0) > 0) e.wins++;
    byStrategy.set(name, e);
  }

  // Evolución del mercado: índice (base 100) del precio medio diario de los jugadores observados
  const obs = await prisma.priceObservation.findMany({ where: { player: { userId }, platform: settings.platform, observedAt: { gte: start } }, select: { playerId: true, price: true, observedAt: true } });
  const perPlayerDay = new Map<string, Map<string, number[]>>();
  for (const o of obs) {
    const m = perPlayerDay.get(o.playerId) ?? new Map<string, number[]>();
    const k = dayKey(o.observedAt);
    m.set(k, [...(m.get(k) ?? []), o.price]);
    perPlayerDay.set(o.playerId, m);
  }
  const base = new Map<string, number>();
  const market = series.map(({ date }) => {
    const idx: number[] = [];
    for (const [pid, m] of perPlayerDay) {
      const prices = m.get(date);
      if (!prices) continue;
      const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
      if (!base.has(pid)) base.set(pid, avg);
      idx.push((avg / base.get(pid)!) * 100);
    }
    return { date, index: idx.length ? Number((idx.reduce((a, b) => a + b, 0) / idx.length).toFixed(2)) : null, players: idx.length };
  });

  const rois = sold.map((t) => ((t.netProfit ?? 0) / t.buyPrice) * 100);
  res.json({
    simulated: sim,
    hasData: trades.length > 0,
    kpis: {
      coins: balance.balance,
      initialCapital: settings.initialCapital,
      invested: open.reduce((a, t) => a + t.buyPrice, 0),
      totalProfit: sold.reduce((a, t) => a + (t.netProfit ?? 0), 0),
      todayProfit: profitSince(startOf('day')),
      weekProfit: profitSince(startOf('week')),
      monthProfit: profitSince(startOf('month')),
      operations: live.length,
      bought: live.length,
      sold: sold.length,
      pending: open.length,
      completed: sold.length,
      pendingConfirmations: pendingConfirm,
      openOpportunities: openOpps,
      avgRoiPct: rois.length ? rois.reduce((a, b) => a + b, 0) / rois.length : 0,
      winRatePct: sold.length ? (sold.filter((t) => (t.netProfit ?? 0) > 0).length / sold.length) * 100 : 0,
    },
    series,
    strategies: [...byStrategy.values()].sort((a, b) => b.profit - a.profit),
    market,
    recent: await prisma.trade.findMany({ where: { userId, simulated: sim }, include: { player: true }, orderBy: { updatedAt: 'desc' }, take: 6 }),
  });
}));
