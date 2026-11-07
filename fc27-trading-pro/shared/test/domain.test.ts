import { describe, expect, it } from 'vitest';
import {
  breakEvenSellPrice, checkPurchase, computeStats, evaluateBuy, evaluateSell, isValidPrice, marketTax, netProfit,
  parseCsv, parseCsvObjects, planSession, recommend, roundDownToStep, roundUpToStep, toCsv, validateSessionConfig,
  DEFAULT_SESSION_CONFIG, type StrategyConfig,
} from '../src';

const pts = (prices: number[]) => prices.map((price, i) => ({ price, observedAt: new Date(2026, 9, 1 + i) }));

describe('market', () => {
  it('rounds to ladder steps', () => {
    expect(roundDownToStep(1234)).toBe(1200);
    expect(roundUpToStep(1234)).toBe(1300);
    expect(roundDownToStep(12_345)).toBe(12_250);
    expect(roundDownToStep(75_321)).toBe(75_000);
    expect(roundUpToStep(123_456)).toBe(124_000);
    expect(roundDownToStep(10)).toBe(150);
    expect(isValidPrice(12_250)).toBe(true);
    expect(isValidPrice(12_300)).toBe(false);
  });
  it('computes 5% tax and net profit', () => {
    expect(marketTax(10_000)).toBe(500);
    expect(netProfit(9_000, 10_000)).toBe(500);
    expect(netProfit(9_600, 10_000)).toBe(-100);
  });
  it('break-even covers tax', () => {
    const be = breakEvenSellPrice(10_000);
    expect(netProfit(10_000, be)).toBeGreaterThanOrEqual(0);
    expect(be).toBe(10_750); // 10.500 deja 9.975 netos; el siguiente escalón válido es 10.750
  });
});

describe('stats & recommend', () => {
  it('returns null without data', () => {
    expect(computeStats([])).toBeNull();
    expect(recommend(computeStats(pts([1000, 1100])), 0.05)).toBeNull();
  });
  it('computes stats', () => {
    const s = computeStats(pts([10_000, 12_000, 11_000]))!;
    expect(s.current).toBe(11_000);
    expect(s.min).toBe(10_000);
    expect(s.max).toBe(12_000);
    expect(s.median).toBe(11_000);
    expect(s.changePct).toBeCloseTo(10);
  });
  it('recommendation is profitable-or-break-even', () => {
    const r = recommend(computeStats(pts([20_000, 21_000, 20_500, 20_000])), 0.05)!;
    expect(r.buy).toBeLessThan(r.sell);
    expect(r.netProfit).toBeGreaterThanOrEqual(0);
  });
});

const base: StrategyConfig = { type: 'BUY_LOW_SELL_HIGH', maxBuyPrice: 0, targetSellPrice: 0, minProfit: 0, params: {} };

describe('strategies', () => {
  const stats = computeStats(pts([20_000, 20_000, 21_000, 20_000, 17_000]))!;
  it('BUY_LOW_SELL_HIGH respects max buy price and min profit', () => {
    expect(evaluateBuy({ stats, strategy: { ...base, maxBuyPrice: 16_000, targetSellPrice: 20_000 }, taxRate: 0.05 }).signal).toBeNull();
    const ok = evaluateBuy({ stats, strategy: { ...base, maxBuyPrice: 18_000, targetSellPrice: 20_000, minProfit: 1_000 }, taxRate: 0.05 });
    expect(ok.signal?.netProfit).toBe(2_000);
    expect(evaluateBuy({ stats, strategy: { ...base, maxBuyPrice: 18_000, targetSellPrice: 20_000, minProfit: 5_000 }, taxRate: 0.05 }).signal).toBeNull();
  });
  it('requires enough data', () => {
    const r = evaluateBuy({ stats: computeStats(pts([1000])), strategy: { ...base, maxBuyPrice: 5000 }, taxRate: 0.05 });
    expect(r.signal).toBeNull();
  });
  it('BELOW_AVERAGE', () => {
    const r = evaluateBuy({ stats, strategy: { ...base, type: 'BELOW_AVERAGE', params: { discountPct: 10 } }, taxRate: 0.05 });
    expect(r.signal?.side).toBe('BUY');
  });
  it('FLUCTUATION', () => {
    const r = evaluateBuy({ stats, strategy: { ...base, type: 'FLUCTUATION', params: { minVolatilityPct: 3, bandK: 1 } }, taxRate: 0.05 });
    expect(r.signal).not.toBeNull();
  });
  it('WATCHLIST only for favorites', () => {
    expect(evaluateBuy({ stats, strategy: { ...base, type: 'WATCHLIST' }, taxRate: 0.05, isFavorite: false }).signal).toBeNull();
    expect(evaluateBuy({ stats, strategy: { ...base, type: 'WATCHLIST' }, taxRate: 0.05, isFavorite: true }).signal).not.toBeNull();
  });
  it('PRICE_RANGE', () => {
    expect(evaluateBuy({ stats, strategy: { ...base, type: 'PRICE_RANGE', params: { rangeMin: 16_000, rangeMax: 22_000 } }, taxRate: 0.05 }).signal?.targetSellPrice).toBe(22_000);
    expect(evaluateBuy({ stats, strategy: { ...base, type: 'PRICE_RANGE', params: { rangeMin: 10_000, rangeMax: 12_000 } }, taxRate: 0.05 }).signal).toBeNull();
  });
  it('MARKET_OPPORTUNITY', () => {
    expect(evaluateBuy({ stats, strategy: { ...base, type: 'MARKET_OPPORTUNITY', params: { minRoiPct: 5 } }, taxRate: 0.05 }).signal).not.toBeNull();
    expect(evaluateBuy({ stats, strategy: { ...base, type: 'MARKET_OPPORTUNITY', params: { minRoiPct: 50 } }, taxRate: 0.05 }).signal).toBeNull();
  });
  it('PROFIT_TARGET sell signal', () => {
    const s = computeStats(pts([10_000, 11_000, 12_000]))!;
    const cfg = { ...base, type: 'PROFIT_TARGET' as const, minProfit: 0 };
    expect(evaluateSell(s, { buyPrice: 10_000, targetSellPrice: 12_000 }, cfg, 0.05).signal?.side).toBe('SELL');
    expect(evaluateSell(s, { buyPrice: 10_000, targetSellPrice: 13_000 }, cfg, 0.05).signal).toBeNull();
  });
});

describe('budget', () => {
  const limits = { totalBudget: 100_000, dailyPurchaseLimit: 5, reservedCapital: 10_000, maxPerOperation: 50_000, maxConcurrentOps: 3, maxPerPlayer: 60_000 };
  const state = { coinBalance: 80_000, investedOpen: 30_000, openOps: 1, purchasesToday: 0, investedInPlayer: 0, unitsInPlayer: 0 };
  it('allows purchases inside limits', () => {
    expect(checkPurchase(40_000, limits, state).ok).toBe(true);
  });
  it('blocks when exceeding', () => {
    const r = checkPurchase(75_000, limits, state);
    expect(r.ok).toBe(false);
    expect(r.available).toBe(70_000);
    expect(r.violations.length).toBeGreaterThanOrEqual(2);
    expect(checkPurchase(1_000, limits, { ...state, openOps: 3 }).ok).toBe(false);
    expect(checkPurchase(1_000, limits, state, [{ label: 'Plan', budget: 5_000, invested: 4_500, maxUnits: 0, units: 0 }]).ok).toBe(false);
    expect(checkPurchase(1_000, limits, state, [{ label: 'Plan', budget: 0, invested: 0, maxUnits: 2, units: 2 }]).ok).toBe(false);
  });
});

describe('session', () => {
  it('validates ranges', () => {
    expect(validateSessionConfig(DEFAULT_SESSION_CONFIG)).toEqual([]);
    expect(validateSessionConfig({ ...DEFAULT_SESSION_CONFIG, pauseMinSec: 500 }).length).toBe(1);
  });
  it('plans a session', () => {
    const p = planSession(DEFAULT_SESSION_CONFIG, 10, new Date('2026-11-07T10:00:00Z'));
    expect(p.batches).toBe(3);
    expect(p.totalMinutes).toBe(60);
    expect(p.estimatedCycles).toBeGreaterThan(0);
  });
});

describe('csv', () => {
  it('round-trips with quotes', () => {
    const csv = toCsv(['a', 'b'], [['x,y', 'he said "hi"'], ['=cmd', 2]]);
    const rows = parseCsv(csv);
    expect(rows[1]).toEqual(['x,y', 'he said "hi"']);
    expect(rows[2][0]).toBe("'=cmd");
    expect(parseCsvObjects('Name,Price\nMbappé,1000\n')[0]).toEqual({ name: 'Mbappé', price: '1000' });
  });
});
