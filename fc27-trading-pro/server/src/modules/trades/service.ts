import { checkPurchase, isValidPrice, marketTax, netProfit, type ScopeLimits } from '@fc27/shared';
import { prisma } from '../../db';
import { badRequest, conflict, HttpError, notFound } from '../../lib/errors';
import { log } from '../../lib/logger';
import { notify } from '../notifications/service';
import { budgetLimits, getSettings } from '../settings/service';
import { budgetState, OPEN_STATUSES } from './accounting';

export interface BuyInput {
  playerId: string;
  price: number;
  targetSellPrice?: number | null;
  strategyId?: string | null;
  purchasePlanId?: string | null;
  opportunityId?: string | null;
  notes?: string | null;
  /** El usuario declara haber ejecutado la compra en la app oficial de EA. */
  executedInOfficialApp?: boolean;
  /** Ignora la protección de duplicados (requiere confirmación explícita en la UI). */
  allowDuplicate?: boolean;
}

function assertPrice(p: number, label: string) {
  if (!isValidPrice(p)) throw badRequest(`${label} ${p} no es un precio válido del mercado (escalones de 50/100/250/500/1000, mín. 150)`);
}

/**
 * Registra una compra. En modo simulación queda marcada como simulada y no
 * afecta al saldo real. Fuera de simulación el usuario debe declarar que la
 * ejecutó en la app oficial: la plataforma nunca compra por sí misma.
 */
export async function recordBuy(userId: string, input: BuyInput) {
  const settings = await getSettings(userId);
  if (settings.emergencyStop) throw conflict('STOP ALL activo: no se registran nuevas operaciones hasta reanudar');
  assertPrice(input.price, 'Precio de compra');
  if (input.targetSellPrice) assertPrice(input.targetSellPrice, 'Precio objetivo');
  const simulated = settings.simulationMode;
  if (!simulated && !input.executedInOfficialApp) {
    throw badRequest('Confirma que has realizado la compra en el juego o en la app oficial de EA antes de registrarla');
  }

  const player = await prisma.player.findFirst({ where: { id: input.playerId, userId } });
  if (!player) throw notFound('Jugador no encontrado');

  if (input.opportunityId) {
    const used = await prisma.trade.findUnique({ where: { opportunityId: input.opportunityId } });
    if (used) throw conflict('Esta oportunidad ya fue confirmada (compra duplicada bloqueada)');
  }
  if (!input.allowDuplicate && settings.duplicateWindowSec > 0) {
    const dup = await prisma.trade.findFirst({
      where: { userId, playerId: input.playerId, buyPrice: input.price, simulated, boughtAt: { gte: new Date(Date.now() - settings.duplicateWindowSec * 1000) } },
    });
    if (dup) throw conflict(`Posible compra duplicada: ya registraste ${player.name} a ${input.price} hace menos de ${settings.duplicateWindowSec}s`, { duplicateOf: dup.id });
  }

  const [plan, strategy] = await Promise.all([
    input.purchasePlanId ? prisma.purchasePlan.findFirst({ where: { id: input.purchasePlanId, userId } }) : null,
    input.strategyId ? prisma.strategy.findFirst({ where: { id: input.strategyId, userId } }) : null,
  ]);
  const state = await budgetState(userId, input.playerId, simulated);
  const scopes: ScopeLimits[] = [];
  const openWhere = { userId, status: { in: OPEN_STATUSES }, simulated };
  if (strategy) {
    const a = await prisma.trade.aggregate({ where: { ...openWhere, strategyId: strategy.id }, _sum: { buyPrice: true }, _count: true });
    scopes.push({ label: `Estrategia "${strategy.name}"`, budget: strategy.capital, invested: a._sum.buyPrice ?? 0, maxUnits: strategy.maxUnits, units: a._count });
  }
  if (plan) {
    const a = await prisma.trade.aggregate({ where: { ...openWhere, purchasePlanId: plan.id }, _sum: { buyPrice: true }, _count: true });
    scopes.push({ label: `Plan de ${player.name}`, budget: plan.budget, invested: a._sum.buyPrice ?? 0, maxUnits: plan.maxUnits, units: a._count });
  }
  const check = checkPurchase(input.price, budgetLimits(settings), state, scopes);
  if (!check.ok) {
    await notify(userId, 'BUDGET_LIMIT', 'Compra bloqueada por presupuesto', `${player.name}: ${check.violations.join(' · ')}`, { severity: 'warning', link: '/purchases' });
    await log('WARN', 'budget', `Compra bloqueada: ${check.violations.join(' | ')}`, { playerId: player.id, price: input.price }, userId);
    throw new HttpError(422, 'La compra supera los límites configurados', { violations: check.violations, available: check.available });
  }

  const trade = await prisma.trade.create({
    data: {
      userId,
      playerId: player.id,
      buyPrice: input.price,
      targetSellPrice: input.targetSellPrice ?? plan?.targetSellPrice ?? null,
      strategyId: strategy?.id ?? plan?.strategyId ?? null,
      purchasePlanId: plan?.id ?? null,
      opportunityId: input.opportunityId ?? null,
      status: 'BOUGHT',
      simulated,
      executionMethod: simulated ? 'SIMULATION' : 'OFFICIAL_APP_MANUAL',
      notes: input.notes ?? null,
    },
  });
  await log('INFO', 'trades', `${simulated ? '[SIM] ' : ''}Compra registrada: ${player.name} a ${input.price}`, { tradeId: trade.id }, userId);
  return trade;
}

async function ownTrade(userId: string, id: string) {
  const t = await prisma.trade.findFirst({ where: { id, userId }, include: { player: true } });
  if (!t) throw notFound('Operación no encontrada');
  return t;
}

export async function listTrade(userId: string, id: string, listPrice: number) {
  assertPrice(listPrice, 'Precio de venta');
  const t = await ownTrade(userId, id);
  if (t.status !== 'BOUGHT' && t.status !== 'LISTED') throw conflict(`No se puede listar una operación en estado ${t.status}`);
  return prisma.trade.update({ where: { id }, data: { status: 'LISTED', listPrice } });
}

export async function sellTrade(userId: string, id: string, sellPrice: number, executedInOfficialApp?: boolean) {
  assertPrice(sellPrice, 'Precio de venta');
  const t = await ownTrade(userId, id);
  if (!OPEN_STATUSES.includes(t.status)) throw conflict(`No se puede vender una operación en estado ${t.status}`);
  if (!t.simulated && !executedInOfficialApp) throw badRequest('Confirma que la venta se ha completado en la app oficial de EA');
  const settings = await getSettings(userId);
  const tax = marketTax(sellPrice, settings.taxRate);
  const profit = netProfit(t.buyPrice, sellPrice, settings.taxRate);
  const updated = await prisma.trade.update({ where: { id }, data: { status: 'SOLD', sellPrice, soldAt: new Date(), tax, netProfit: profit } });
  await prisma.opportunity.updateMany({ where: { tradeId: id, status: { in: ['DETECTED', 'AWAITING_CONFIRMATION', 'BLOCKED'] } }, data: { status: 'EXPIRED', resolvedAt: new Date() } });
  await notify(userId, 'SALE_COMPLETED', `${t.simulated ? '[Simulación] ' : ''}Venta completada`, `${t.player.name} vendido a ${sellPrice}. Comisión ${tax}. Beneficio neto ${profit}.`, { severity: profit >= 0 ? 'success' : 'warning', link: '/history' });
  await log('INFO', 'trades', `Venta registrada: ${t.player.name} a ${sellPrice} (neto ${profit})`, { tradeId: id }, userId);
  return updated;
}

export async function cancelTrade(userId: string, id: string) {
  const t = await ownTrade(userId, id);
  if (!OPEN_STATUSES.includes(t.status)) throw conflict(`No se puede cancelar una operación en estado ${t.status}`);
  const updated = await prisma.trade.update({ where: { id }, data: { status: 'CANCELLED' } });
  await log('INFO', 'trades', `Operación cancelada: ${t.player.name}`, { tradeId: id }, userId);
  return updated;
}
