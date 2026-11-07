/**
 * Control de presupuesto. Se aplica tanto al generar oportunidades como al
 * registrar compras: el sistema impide superar los límites configurados.
 */

export interface BudgetLimits {
  /** Capital máximo invertido simultáneamente (0 = sin límite). */
  totalBudget: number;
  /** Nº máximo de compras por día (0 = sin límite). */
  dailyPurchaseLimit: number;
  /** Monedas que nunca deben tocarse. */
  reservedCapital: number;
  /** Importe máximo por operación (0 = sin límite). */
  maxPerOperation: number;
  /** Nº máximo de operaciones abiertas simultáneas (0 = sin límite). */
  maxConcurrentOps: number;
  /** Inversión máxima en un mismo jugador (0 = sin límite). */
  maxPerPlayer: number;
}

export interface BudgetState {
  coinBalance: number;
  investedOpen: number;
  openOps: number;
  purchasesToday: number;
  investedInPlayer: number;
  unitsInPlayer: number;
}

export interface ScopeLimits {
  /** Límites propios de un plan de compra o de una estrategia. */
  label: string;
  budget: number;
  invested: number;
  maxUnits: number;
  units: number;
}

export interface BudgetCheck {
  ok: boolean;
  violations: string[];
  available: number;
}

export function availableCapital(limits: BudgetLimits, state: BudgetState): number {
  const byBalance = state.coinBalance - limits.reservedCapital;
  const byBudget = limits.totalBudget > 0 ? limits.totalBudget - state.investedOpen : Number.POSITIVE_INFINITY;
  return Math.max(0, Math.min(byBalance, byBudget));
}

export function checkPurchase(price: number, limits: BudgetLimits, state: BudgetState, scopes: ScopeLimits[] = []): BudgetCheck {
  const v: string[] = [];
  const available = availableCapital(limits, state);
  if (price > available) v.push(`Capital disponible insuficiente (${available} disponibles)`);
  if (limits.maxPerOperation > 0 && price > limits.maxPerOperation) v.push(`Supera el importe máximo por operación (${limits.maxPerOperation})`);
  if (limits.maxConcurrentOps > 0 && state.openOps >= limits.maxConcurrentOps) v.push(`Límite de operaciones simultáneas alcanzado (${limits.maxConcurrentOps})`);
  if (limits.dailyPurchaseLimit > 0 && state.purchasesToday >= limits.dailyPurchaseLimit) v.push(`Límite diario de compras alcanzado (${limits.dailyPurchaseLimit})`);
  if (limits.maxPerPlayer > 0 && state.investedInPlayer + price > limits.maxPerPlayer) v.push(`Supera el límite de inversión por jugador (${limits.maxPerPlayer})`);
  for (const s of scopes) {
    if (s.budget > 0 && s.invested + price > s.budget) v.push(`${s.label}: supera su presupuesto (${s.budget})`);
    if (s.maxUnits > 0 && s.units >= s.maxUnits) v.push(`${s.label}: máximo de unidades alcanzado (${s.maxUnits})`);
  }
  return { ok: v.length === 0, violations: v, available: Number.isFinite(available) ? available : 0 };
}
