import type { Opportunity, PurchasePlan, Strategy, Trade } from '@prisma/client';
import { checkPurchase, evaluateBuy, evaluateSell, STRATEGY_TYPES, type StrategyConfig, type StrategyParams, type StrategyType, type ScopeLimits } from '@fc27/shared';
import { prisma } from '../../db';
import { log } from '../../lib/logger';
import { conflict } from '../../lib/errors';
import { parseJson } from '../../lib/validate';
import { analyzePlayers } from '../market/service';
import { notify } from '../notifications/service';
import { budgetLimits, getSettings } from '../settings/service';
import { budgetState, OPEN_STATUSES } from '../trades/accounting';

export const OPEN_OPPORTUNITY = ['DETECTED', 'AWAITING_CONFIRMATION', 'BLOCKED'];

export function toStrategyConfig(s: Strategy): StrategyConfig {
  return {
    type: (STRATEGY_TYPES as readonly string[]).includes(s.type) ? (s.type as StrategyType) : 'BUY_LOW_SELL_HIGH',
    maxBuyPrice: s.maxBuyPrice,
    targetSellPrice: s.targetSellPrice,
    minProfit: s.minProfit,
    params: parseJson<StrategyParams>(s.params, {}),
  };
}

export interface RunOptions {
  strategyId?: string | null;
  sessionRunId?: string;
  /** Se llama tras evaluar cada jugador (lo usa el Session Manager para espaciar consultas). */
  onStep?: () => Promise<void>;
  shouldStop?: () => boolean;
}

export interface RunResult {
  evaluations: number;
  created: number;
  updated: number;
  expired: number;
  blocked: number;
  noData: number;
  stoppedEarly: boolean;
}

interface Candidate {
  key: string;
  playerId: string;
  strategy?: Strategy;
  plan?: PurchasePlan;
  trade?: Trade;
  cfg: StrategyConfig;
  side: 'BUY' | 'SELL';
}

const keyOf = (side: string, playerId: string, strategyId?: string | null, planId?: string | null, tradeId?: string | null) =>
  `${side}|${playerId}|${strategyId ?? ''}|${planId ?? ''}|${tradeId ?? ''}`;

/**
 * Ejecuta un ciclo de análisis. Genera OPORTUNIDADES (nunca operaciones):
 *  - modo manual → estado DETECTED (recomendación)
 *  - modo semiautomático → AWAITING_CONFIRMATION (requiere confirmación del usuario)
 * Las que vulneran presupuestos quedan BLOCKED con el motivo.
 */
export async function runAnalysis(userId: string, opts: RunOptions = {}): Promise<RunResult> {
  const settings = await getSettings(userId);
  const result: RunResult = { evaluations: 0, created: 0, updated: 0, expired: 0, blocked: 0, noData: 0, stoppedEarly: false };
  if (settings.emergencyStop) throw conflict('STOP ALL activo: el motor está detenido');

  const [strategies, plans, players, openTrades, openOpps] = await Promise.all([
    prisma.strategy.findMany({ where: { userId, active: true, ...(opts.strategyId ? { id: opts.strategyId } : {}) }, orderBy: { priority: 'asc' } }),
    opts.strategyId
      ? prisma.purchasePlan.findMany({ where: { userId, active: true, strategyId: opts.strategyId } })
      : prisma.purchasePlan.findMany({ where: { userId, active: true } }),
    prisma.player.findMany({ where: { userId }, select: { id: true, name: true, rating: true, isFavorite: true } }),
    prisma.trade.findMany({ where: { userId, status: { in: OPEN_STATUSES }, simulated: settings.simulationMode } }),
    prisma.opportunity.findMany({ where: { userId, status: { in: OPEN_OPPORTUNITY } } }),
  ]);
  const playerById = new Map(players.map((p) => [p.id, p]));

  // 1) Construir candidatos
  const candidates: Candidate[] = [];
  for (const s of strategies) {
    const cfg = toStrategyConfig(s);
    if (cfg.type === 'PROFIT_TARGET') {
      for (const t of openTrades) candidates.push({ key: keyOf('SELL', t.playerId, s.id, null, t.id), playerId: t.playerId, strategy: s, trade: t, cfg, side: 'SELL' });
      continue;
    }
    let scope = cfg.params.playerIds?.length ? cfg.params.playerIds.filter((id) => playerById.has(id)) : players.map((p) => p.id);
    if (cfg.type === 'WATCHLIST') scope = scope.filter((id) => playerById.get(id)?.isFavorite);
    for (const pid of scope) candidates.push({ key: keyOf('BUY', pid, s.id, null, null), playerId: pid, strategy: s, cfg, side: 'BUY' });
  }
  for (const plan of plans) {
    const cfg: StrategyConfig = { type: 'BUY_LOW_SELL_HIGH', maxBuyPrice: plan.maxBuyPrice, targetSellPrice: plan.targetSellPrice, minProfit: plan.minProfit, params: {} };
    const strategy = strategies.find((s) => s.id === plan.strategyId);
    candidates.push({ key: keyOf('BUY', plan.playerId, plan.strategyId, plan.id, null), playerId: plan.playerId, plan, strategy, cfg, side: 'BUY' });
  }

  const analysis = await analyzePlayers(userId, [...new Set(candidates.map((c) => c.playerId))]);
  const limits = budgetLimits(settings);
  const openByKey = new Map<string, Opportunity>();
  for (const o of openOpps) openByKey.set(keyOf(o.side, o.playerId, o.strategyId, o.purchasePlanId, o.tradeId), o);
  const evaluatedKeys = new Set<string>();
  const signalKeys = new Set<string>();
  const newOnes: { label: string; side: string; profit: number }[] = [];
  let budgetNotified = false;

  // Cache de exposición por estrategia / plan
  const scopeUsage = async (strategyId?: string, planId?: string) => {
    const sim = settings.simulationMode;
    const where = { userId, status: { in: OPEN_STATUSES }, simulated: sim };
    const [st, pl] = await Promise.all([
      strategyId ? prisma.trade.aggregate({ where: { ...where, strategyId }, _sum: { buyPrice: true }, _count: true }) : null,
      planId ? prisma.trade.aggregate({ where: { ...where, purchasePlanId: planId }, _sum: { buyPrice: true }, _count: true }) : null,
    ]);
    return { st, pl };
  };

  let lastPlayer: string | null = null;
  for (const c of candidates) {
    if (opts.shouldStop?.()) { result.stoppedEarly = true; break; }
    if (lastPlayer !== null && lastPlayer !== c.playerId && opts.onStep) await opts.onStep();
    lastPlayer = c.playerId;
    result.evaluations++;
    evaluatedKeys.add(c.key);
    const a = analysis.get(c.playerId);
    const player = playerById.get(c.playerId);
    if (!a?.stats || !player) { result.noData++; continue; }

    const ev = c.side === 'SELL'
      ? evaluateSell(a.stats, { buyPrice: c.trade!.buyPrice, targetSellPrice: c.trade!.targetSellPrice }, c.cfg, settings.taxRate)
      : evaluateBuy({ stats: a.stats, strategy: c.cfg, taxRate: settings.taxRate, isFavorite: player.isFavorite });
    if (!ev.signal) continue;
    const sig = ev.signal;
    signalKeys.add(c.key);

    // Control de presupuesto para compras
    let blockedReason: string | null = null;
    if (c.side === 'BUY') {
      const state = await budgetState(userId, c.playerId, settings.simulationMode);
      const usage = await scopeUsage(c.strategy?.id, c.plan?.id);
      const scopes: ScopeLimits[] = [];
      if (c.strategy) scopes.push({ label: `Estrategia "${c.strategy.name}"`, budget: c.strategy.capital, invested: usage.st?._sum.buyPrice ?? 0, maxUnits: c.strategy.maxUnits, units: usage.st?._count ?? 0 });
      if (c.plan) scopes.push({ label: `Plan de ${player.name}`, budget: c.plan.budget, invested: usage.pl?._sum.buyPrice ?? 0, maxUnits: c.plan.maxUnits, units: usage.pl?._count ?? 0 });
      const check = checkPurchase(sig.price, limits, state, scopes);
      if (!check.ok) blockedReason = check.violations.join(' · ');
    }

    const existing = openByKey.get(c.key);
    const status = blockedReason ? 'BLOCKED' : settings.operationMode === 'SEMI_AUTOMATIC' ? 'AWAITING_CONFIRMATION' : 'DETECTED';
    const data = { price: sig.price, targetSellPrice: sig.targetSellPrice, netProfit: sig.netProfit, roiPct: sig.roiPct, reason: sig.reason, blockedReason, status };
    if (blockedReason) result.blocked++;
    if (existing) {
      await prisma.opportunity.update({ where: { id: existing.id }, data: { ...data, detectedAt: existing.price !== sig.price ? new Date() : existing.detectedAt } });
      result.updated++;
      if (existing.status === 'BLOCKED' && !blockedReason) newOnes.push({ label: `${player.name} (${player.rating})`, side: c.side, profit: sig.netProfit });
    } else {
      await prisma.opportunity.create({
        data: { ...data, userId, playerId: c.playerId, strategyId: c.strategy?.id ?? null, purchasePlanId: c.plan?.id ?? null, tradeId: c.trade?.id ?? null, side: c.side, sessionRunId: opts.sessionRunId ?? null },
      });
      result.created++;
      if (!blockedReason) newOnes.push({ label: `${player.name} (${player.rating})`, side: c.side, profit: sig.netProfit });
    }
    if (blockedReason && !budgetNotified) {
      budgetNotified = true;
      await notify(userId, 'BUDGET_LIMIT', 'Límite de presupuesto', `Oportunidad bloqueada para ${player.name}: ${blockedReason}`, { severity: 'warning', link: '/purchases' });
    }
  }

  // 2) Caducar oportunidades evaluadas cuya condición ya no se cumple
  if (!result.stoppedEarly) {
    const toExpire = openOpps.filter((o) => {
      const k = keyOf(o.side, o.playerId, o.strategyId, o.purchasePlanId, o.tradeId);
      return evaluatedKeys.has(k) && !signalKeys.has(k);
    });
    if (toExpire.length) {
      await prisma.opportunity.updateMany({ where: { id: { in: toExpire.map((o) => o.id) } }, data: { status: 'EXPIRED', resolvedAt: new Date() } });
      result.expired = toExpire.length;
    }
  }

  // 3) Notificaciones
  if (newOnes.length) {
    const semi = settings.operationMode === 'SEMI_AUTOMATIC';
    const type = semi ? 'CONFIRMATION_REQUIRED' : 'OPPORTUNITY';
    const title = semi ? 'Operaciones pendientes de confirmación' : 'Nuevas oportunidades';
    const body = newOnes.length <= 3
      ? newOnes.map((n) => `${n.side === 'BUY' ? 'Compra' : 'Venta'} ${n.label}: beneficio neto est. ${n.profit}`).join('\n')
      : `${newOnes.length} oportunidades nuevas. Mejor: ${[...newOnes].sort((a, b) => b.profit - a.profit)[0].label}`;
    await notify(userId, type, title, body, { severity: semi ? 'warning' : 'info', link: '/engine' });
  }
  await log('INFO', 'engine', `Análisis: ${result.evaluations} evaluaciones, ${result.created} nuevas, ${result.expired} caducadas, ${result.blocked} bloqueadas`, undefined, userId);
  return result;
}
