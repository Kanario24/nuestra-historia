/** Estadísticas de precios calculadas exclusivamente a partir de observaciones registradas. */

export interface PricePoint {
  price: number;
  observedAt: string | Date;
}

export interface PriceStats {
  count: number;
  current: number;
  min: number;
  max: number;
  avg: number;
  median: number;
  stdDev: number;
  /** Variación porcentual entre la primera y la última observación de la ventana. */
  changePct: number;
  /** Coeficiente de variación en % (volatilidad). */
  volatilityPct: number;
  firstObservedAt: string;
  lastObservedAt: string;
}

/** Número mínimo de observaciones para emitir recomendaciones. */
export const MIN_OBSERVATIONS = 3;

function toIso(d: string | Date): string {
  return typeof d === 'string' ? new Date(d).toISOString() : d.toISOString();
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function computeStats(points: PricePoint[]): PriceStats | null {
  if (points.length === 0) return null;
  const sorted = [...points].sort((a, b) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime());
  const prices = sorted.map((p) => p.price);
  const sum = prices.reduce((a, b) => a + b, 0);
  const avg = sum / prices.length;
  const variance = prices.reduce((a, p) => a + (p - avg) ** 2, 0) / prices.length;
  const stdDev = Math.sqrt(variance);
  const first = prices[0];
  const current = prices[prices.length - 1];
  return {
    count: prices.length,
    current,
    min: Math.min(...prices),
    max: Math.max(...prices),
    avg: Math.round(avg),
    median: median(prices),
    stdDev: Math.round(stdDev),
    changePct: first > 0 ? ((current - first) / first) * 100 : 0,
    volatilityPct: avg > 0 ? (stdDev / avg) * 100 : 0,
    firstObservedAt: toIso(sorted[0].observedAt),
    lastObservedAt: toIso(sorted[sorted.length - 1].observedAt),
  };
}

/** Desviación porcentual de un precio respecto a la mediana de referencia. */
export function deviationPct(price: number, reference: number): number {
  if (reference <= 0) return 0;
  return ((price - reference) / reference) * 100;
}
