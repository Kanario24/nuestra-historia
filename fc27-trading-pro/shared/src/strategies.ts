/**
 * Motor de estrategias: funciones puras que, dadas las estadísticas de precio
 * de un jugador y la configuración de una estrategia, deciden si existe una
 * OPORTUNIDAD. Una oportunidad NUNCA es una compra ejecutada.
 */
import { MIN_OBSERVATIONS, type PriceStats } from './stats';
import { breakEvenSellPrice, netProfit, roiPct, roundDownToStep, roundUpToStep, marketTax } from './market';

export const STRATEGY_TYPES = [
  'BUY_LOW_SELL_HIGH',
  'BELOW_AVERAGE',
  'PROFIT_TARGET',
  'FLUCTUATION',
  'WATCHLIST',
  'PRICE_RANGE',
  'MARKET_OPPORTUNITY',
] as const;
export type StrategyType = (typeof STRATEGY_TYPES)[number];

export const STRATEGY_INFO: Record<StrategyType, { label: string; description: string }> = {
  BUY_LOW_SELL_HIGH: {
    label: 'Buy Low, Sell High',
    description: 'Compra cuando el precio actual no supera tu precio máximo y la venta al objetivo deja el beneficio mínimo.',
  },
  BELOW_AVERAGE: {
    label: 'Compra bajo la media',
    description: 'Detecta precios un % por debajo de la media de la ventana analizada.',
  },
  PROFIT_TARGET: {
    label: 'Venta por objetivo',
    description: 'Avisa de vender posiciones abiertas cuando el precio alcanza el objetivo o el beneficio mínimo.',
  },
  FLUCTUATION: {
    label: 'Detección de fluctuaciones',
    description: 'Busca jugadores volátiles cuyo precio cae por debajo de la banda inferior (media − k·desviación).',
  },
  WATCHLIST: {
    label: 'Seguimiento de favoritos',
    description: 'Evalúa sólo tus jugadores favoritos frente a su precio de compra recomendado.',
  },
  PRICE_RANGE: {
    label: 'Trading por rangos',
    description: 'Compra en la parte baja de un rango definido y vende en la parte alta.',
  },
  MARKET_OPPORTUNITY: {
    label: 'Oportunidades de mercado',
    description: 'Escanea todo tu catálogo buscando la mayor rentabilidad neta estimada.',
  },
};

export interface StrategyParams {
  /** Jugadores a los que se aplica (vacío = todos los que tienen datos; WATCHLIST usa favoritos). */
  playerIds?: string[];
  /** BELOW_AVERAGE: descuento mínimo sobre la media (%). */
  discountPct?: number;
  /** FLUCTUATION: volatilidad mínima (%). */
  minVolatilityPct?: number;
  /** FLUCTUATION: número de desviaciones bajo la media. */
  bandK?: number;
  /** PRICE_RANGE */
  rangeMin?: number;
  rangeMax?: number;
  /** MARKET_OPPORTUNITY: rentabilidad mínima (%). */
  minRoiPct?: number;
}

export interface StrategyConfig {
  type: StrategyType;
  /** 0 = sin límite */
  maxBuyPrice: number;
  /** 0 = calculado automáticamente */
  targetSellPrice: number;
  minProfit: number;
  params: StrategyParams;
}

export interface Recommendation {
  buy: number;
  sell: number;
  netProfit: number;
  roiPct: number;
  tax: number;
}

/** Descuento por defecto sobre la mediana para el precio de compra recomendado. */
export const DEFAULT_BUY_DISCOUNT = 0.08;

/**
 * Precio de compra/venta recomendado a partir de datos reales.
 * Devuelve null si no hay suficientes observaciones.
 */
export function recommend(stats: PriceStats | null, taxRate: number, buyDiscount = DEFAULT_BUY_DISCOUNT): Recommendation | null {
  if (!stats || stats.count < MIN_OBSERVATIONS) return null;
  const buy = roundDownToStep(stats.median * (1 - buyDiscount));
  const sell = Math.max(roundDownToStep(stats.median), breakEvenSellPrice(buy, taxRate));
  return {
    buy,
    sell,
    tax: marketTax(sell, taxRate),
    netProfit: netProfit(buy, sell, taxRate),
    roiPct: roiPct(buy, sell, taxRate),
  };
}

export interface EvaluationInput {
  stats: PriceStats | null;
  strategy: StrategyConfig;
  taxRate: number;
  isFavorite?: boolean;
}

export interface Signal {
  side: 'BUY' | 'SELL';
  price: number;
  targetSellPrice: number;
  netProfit: number;
  roiPct: number;
  reason: string;
}

export type EvaluationResult = { signal: Signal } | { signal: null; reason: string };

function buySignal(price: number, target: number, cfg: StrategyConfig, taxRate: number, reason: string): EvaluationResult {
  if (cfg.maxBuyPrice > 0 && price > cfg.maxBuyPrice) {
    return { signal: null, reason: `Precio ${price} supera el máximo de compra ${cfg.maxBuyPrice}` };
  }
  const profit = netProfit(price, target, taxRate);
  if (profit < cfg.minProfit) {
    return { signal: null, reason: `Beneficio neto ${profit} inferior al mínimo ${cfg.minProfit}` };
  }
  return {
    signal: { side: 'BUY', price, targetSellPrice: target, netProfit: profit, roiPct: roiPct(price, target, taxRate), reason },
  };
}

/** Evalúa una estrategia de COMPRA sobre un jugador. */
export function evaluateBuy({ stats, strategy, taxRate, isFavorite }: EvaluationInput): EvaluationResult {
  if (!stats || stats.count < MIN_OBSERVATIONS) {
    return { signal: null, reason: `Datos insuficientes (mínimo ${MIN_OBSERVATIONS} observaciones de precio)` };
  }
  const p = strategy.params ?? {};
  const current = stats.current;
  const autoTarget = (base: number) => (strategy.targetSellPrice > 0 ? strategy.targetSellPrice : roundDownToStep(base));

  switch (strategy.type) {
    case 'BUY_LOW_SELL_HIGH': {
      if (strategy.maxBuyPrice <= 0 && strategy.targetSellPrice <= 0) {
        return { signal: null, reason: 'Configura precio máximo de compra o precio objetivo' };
      }
      return buySignal(current, autoTarget(stats.median), strategy, taxRate, 'Precio actual dentro del máximo de compra');
    }
    case 'BELOW_AVERAGE': {
      const discount = p.discountPct ?? 10;
      const threshold = stats.avg * (1 - discount / 100);
      if (current > threshold) return { signal: null, reason: `Precio no está un ${discount}% bajo la media` };
      return buySignal(current, autoTarget(stats.avg), strategy, taxRate, `Precio ${discount}% o más bajo la media (${stats.avg})`);
    }
    case 'FLUCTUATION': {
      const minVol = p.minVolatilityPct ?? 5;
      const k = p.bandK ?? 1;
      if (stats.volatilityPct < minVol) return { signal: null, reason: `Volatilidad ${stats.volatilityPct.toFixed(1)}% < ${minVol}%` };
      const lowBand = stats.avg - k * stats.stdDev;
      if (current > lowBand) return { signal: null, reason: 'Precio por encima de la banda inferior' };
      return buySignal(current, autoTarget(stats.avg), strategy, taxRate, `Precio bajo la banda inferior (${Math.round(lowBand)})`);
    }
    case 'WATCHLIST': {
      if (!isFavorite) return { signal: null, reason: 'Jugador no está en favoritos' };
      const rec = recommend(stats, taxRate);
      if (!rec || current > rec.buy) return { signal: null, reason: 'Precio por encima del precio de compra recomendado' };
      return buySignal(current, strategy.targetSellPrice > 0 ? strategy.targetSellPrice : rec.sell, strategy, taxRate, 'Favorito en precio de compra recomendado');
    }
    case 'PRICE_RANGE': {
      const min = p.rangeMin ?? 0;
      const max = p.rangeMax ?? 0;
      if (min <= 0 || max <= min) return { signal: null, reason: 'Rango de precios no configurado' };
      const buyZone = min + (max - min) * 0.25;
      if (current > buyZone) return { signal: null, reason: 'Precio fuera de la zona baja del rango' };
      return buySignal(current, strategy.targetSellPrice > 0 ? strategy.targetSellPrice : roundDownToStep(max), strategy, taxRate, `Precio en zona baja del rango ${min}–${max}`);
    }
    case 'MARKET_OPPORTUNITY': {
      const minRoi = p.minRoiPct ?? 5;
      const rec = recommend(stats, taxRate);
      if (!rec) return { signal: null, reason: 'Sin recomendación' };
      const target = strategy.targetSellPrice > 0 ? strategy.targetSellPrice : rec.sell;
      const roi = roiPct(current, target, taxRate);
      if (roi < minRoi) return { signal: null, reason: `Rentabilidad ${roi.toFixed(1)}% < ${minRoi}%` };
      return buySignal(current, target, strategy, taxRate, `Rentabilidad estimada ${roi.toFixed(1)}%`);
    }
    case 'PROFIT_TARGET':
      return { signal: null, reason: 'Estrategia de venta: se evalúa sobre posiciones abiertas' };
  }
}

export interface OpenPosition {
  buyPrice: number;
  targetSellPrice: number | null;
}

/** Evalúa si una posición abierta debería venderse (estrategia PROFIT_TARGET). */
export function evaluateSell(stats: PriceStats | null, position: OpenPosition, cfg: StrategyConfig, taxRate: number): EvaluationResult {
  if (!stats) return { signal: null, reason: 'Sin datos de precio' };
  const current = stats.current;
  const target = position.targetSellPrice ?? (cfg.targetSellPrice > 0 ? cfg.targetSellPrice : 0);
  const profit = netProfit(position.buyPrice, current, taxRate);
  const targetHit = target > 0 && current >= target;
  const profitHit = cfg.minProfit > 0 && profit >= cfg.minProfit;
  if (!targetHit && !profitHit) return { signal: null, reason: 'Ni objetivo ni beneficio mínimo alcanzados' };
  const sellAt = roundUpToStep(current);
  return {
    signal: {
      side: 'SELL',
      price: sellAt,
      targetSellPrice: sellAt,
      netProfit: netProfit(position.buyPrice, sellAt, taxRate),
      roiPct: roiPct(position.buyPrice, sellAt, taxRate),
      reason: targetHit ? `Precio objetivo ${target} alcanzado` : `Beneficio neto ≥ ${cfg.minProfit}`,
    },
  };
}
