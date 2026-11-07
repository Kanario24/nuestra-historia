import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { netSale, toCsv } from '@fc27/shared';
import { prisma } from '../../db';
import { ah } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { coins } from '../../lib/validate';
import { analyzePlayers } from '../market/service';
import { getSettings } from '../settings/service';
import { cancelTrade, listTrade, recordBuy, sellTrade } from './service';
import { coinBalance } from './accounting';

export const tradesRouter = Router();

const buySchema = z.object({
  playerId: z.string(),
  price: coins,
  targetSellPrice: coins.nullable().optional(),
  strategyId: z.string().nullable().optional(),
  purchasePlanId: z.string().nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  executedInOfficialApp: z.boolean().optional(),
  allowDuplicate: z.boolean().optional(),
});

tradesRouter.post('/buy', ah(async (req, res) => {
  const body = buySchema.parse(req.body);
  res.status(201).json({ trade: await recordBuy(uid(req), body) });
}));

tradesRouter.post('/:id/list', ah(async (req, res) => {
  const { price } = z.object({ price: coins }).parse(req.body);
  res.json({ trade: await listTrade(uid(req), req.params.id, price) });
}));

tradesRouter.post('/:id/sell', ah(async (req, res) => {
  const { price, executedInOfficialApp } = z.object({ price: coins, executedInOfficialApp: z.boolean().optional() }).parse(req.body);
  res.json({ trade: await sellTrade(uid(req), req.params.id, price, executedInOfficialApp) });
}));

tradesRouter.post('/:id/cancel', ah(async (req, res) => {
  res.json({ trade: await cancelTrade(uid(req), req.params.id) });
}));

tradesRouter.patch('/:id/target', ah(async (req, res) => {
  const userId = uid(req);
  const { targetSellPrice } = z.object({ targetSellPrice: coins.nullable() }).parse(req.body);
  const r = await prisma.trade.updateMany({ where: { id: req.params.id, userId }, data: { targetSellPrice, targetNotifiedAt: null } });
  res.json({ updated: r.count });
}));

/** Cartera: posiciones con valor actual conocido (última observación registrada). */
tradesRouter.get('/portfolio', ah(async (req, res) => {
  const userId = uid(req);
  const q = z.object({ status: z.enum(['open', 'all', 'BOUGHT', 'LISTED', 'SOLD', 'CANCELLED']).default('open'), simulated: z.enum(['true', 'false', 'any']).default('any') }).parse(req.query);
  const settings = await getSettings(userId);
  const statusWhere = q.status === 'open' ? { status: { in: ['BOUGHT', 'LISTED'] } } : q.status === 'all' ? {} : { status: q.status };
  const trades = await prisma.trade.findMany({
    where: { userId, ...statusWhere, ...(q.simulated === 'any' ? {} : { simulated: q.simulated === 'true' }) },
    include: { player: true, strategy: { select: { name: true } } },
    orderBy: { boughtAt: 'desc' },
  });
  const analysis = await analyzePlayers(userId, [...new Set(trades.map((t) => t.playerId))]);
  const rows = trades.map((t) => {
    const current = analysis.get(t.playerId)?.stats?.current ?? null;
    const potential = current !== null ? netSale(current, settings.taxRate) - t.buyPrice : null;
    return { ...t, currentPrice: current, potentialProfit: potential, potentialRoiPct: potential !== null ? (potential / t.buyPrice) * 100 : null };
  });
  const open = rows.filter((r) => r.status === 'BOUGHT' || r.status === 'LISTED');
  const real = open.filter((r) => !r.simulated);
  const summarize = (list: typeof open) => ({
    positions: list.length,
    costBasis: list.reduce((a, r) => a + r.buyPrice, 0),
    marketValue: list.reduce((a, r) => a + (r.currentPrice ?? r.buyPrice), 0),
    netValue: list.reduce((a, r) => a + (r.currentPrice !== null ? netSale(r.currentPrice, settings.taxRate) : r.buyPrice), 0),
    unpriced: list.filter((r) => r.currentPrice === null).length,
  });
  res.json({ trades: rows, summary: summarize(real), simulatedSummary: summarize(open.filter((r) => r.simulated)), balance: await coinBalance(userId) });
}));

const historyQuery = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  q: z.string().max(80).optional(),
  status: z.enum(['BOUGHT', 'LISTED', 'SOLD', 'CANCELLED']).optional(),
  strategyId: z.string().optional(),
  simulated: z.enum(['true', 'false']).optional(),
  sort: z.enum(['date', 'profit', 'roi']).default('date'),
  dir: z.enum(['asc', 'desc']).default('desc'),
});

function historyWhere(userId: string, q: z.infer<typeof historyQuery>): Prisma.TradeWhereInput {
  const to = q.to ? new Date(q.to.getTime() + 86400_000 - 1) : undefined;
  return {
    userId,
    ...(q.from || to ? { boughtAt: { ...(q.from ? { gte: q.from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    ...(q.q ? { player: { name: { contains: q.q } } } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.strategyId ? { strategyId: q.strategyId } : {}),
    ...(q.simulated ? { simulated: q.simulated === 'true' } : {}),
  };
}

async function historyRows(userId: string, q: z.infer<typeof historyQuery>) {
  const rows = await prisma.trade.findMany({ where: historyWhere(userId, q), include: { player: true, strategy: { select: { name: true } } }, orderBy: { boughtAt: q.sort === 'date' ? q.dir : 'desc' }, take: 5000 });
  const withRoi = rows.map((r) => ({ ...r, roiPct: r.netProfit !== null ? (r.netProfit / r.buyPrice) * 100 : null }));
  if (q.sort !== 'date') {
    const key = q.sort === 'profit' ? 'netProfit' : 'roiPct';
    withRoi.sort((a, b) => {
      const x = a[key] ?? -Infinity, y = b[key] ?? -Infinity;
      return q.dir === 'asc' ? x - y : y - x;
    });
  }
  return withRoi;
}

tradesRouter.get('/history', ah(async (req, res) => {
  const userId = uid(req);
  const q = historyQuery.parse(req.query);
  const rows = await historyRows(userId, q);
  const sold = rows.filter((r) => r.status === 'SOLD');
  const profits = sold.map((r) => r.netProfit ?? 0);
  res.json({
    trades: rows,
    stats: {
      total: rows.length,
      sold: sold.length,
      netProfit: profits.reduce((a, b) => a + b, 0),
      taxPaid: sold.reduce((a, r) => a + (r.tax ?? 0), 0),
      winRatePct: sold.length ? (profits.filter((p) => p > 0).length / sold.length) * 100 : 0,
      avgRoiPct: sold.length ? sold.reduce((a, r) => a + (r.roiPct ?? 0), 0) / sold.length : 0,
      best: sold.length ? Math.max(...profits) : 0,
      worst: sold.length ? Math.min(...profits) : 0,
    },
  });
}));

const METHOD_LABEL: Record<string, string> = { OFFICIAL_APP_MANUAL: 'App oficial (registrada manualmente)', SIMULATION: 'Simulación', AUTHORIZED_API: 'API autorizada' };

tradesRouter.get('/history/export.csv', ah(async (req, res) => {
  const userId = uid(req);
  const rows = await historyRows(userId, historyQuery.parse(req.query));
  const csv = toCsv(
    ['Jugador', 'Valoración', 'Precio compra', 'Fecha compra', 'Precio venta', 'Fecha venta', 'Comisión', 'Beneficio neto', 'Rentabilidad %', 'Estrategia', 'Estado', 'Método de ejecución', 'Simulada'],
    rows.map((r) => [r.player.name, r.player.rating, r.buyPrice, r.boughtAt.toISOString(), r.sellPrice ?? '', r.soldAt?.toISOString() ?? '', r.tax ?? '', r.netProfit ?? '', r.roiPct !== null ? r.roiPct.toFixed(2) : '', r.strategy?.name ?? '', r.status, METHOD_LABEL[r.executionMethod] ?? r.executionMethod, r.simulated ? 'sí' : 'no']),
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="fc27-historial-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('﻿' + csv);
}));
