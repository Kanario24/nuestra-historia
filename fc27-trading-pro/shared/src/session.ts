/**
 * Planificación de sesiones de análisis. Estos parámetros controlan la carga
 * de trabajo del motor (frecuencia de ciclos, pausas y tandas). NO garantizan
 * nada respecto a las políticas de EA y no deben usarse para ocultar automatización.
 */

export interface SessionConfig {
  limitsEnabled: boolean;
  maxSessionMinutes: number;
  queryIntervalMinSec: number;
  queryIntervalMaxSec: number;
  pauseEveryCycles: number;
  pauseMinSec: number;
  pauseMaxSec: number;
  batchMinutes: number;
  batchCount: number;
  breakBetweenBatchesMin: number;
  cycleIntervalMinSec: number;
  cycleIntervalMaxSec: number;
}

export const DEFAULT_SESSION_CONFIG: SessionConfig = {
  limitsEnabled: true,
  maxSessionMinutes: 60,
  queryIntervalMinSec: 2,
  queryIntervalMaxSec: 4,
  pauseEveryCycles: 10,
  pauseMinSec: 60,
  pauseMaxSec: 120,
  batchMinutes: 20,
  batchCount: 3,
  breakBetweenBatchesMin: 5,
  cycleIntervalMinSec: 30,
  cycleIntervalMaxSec: 60,
};

export function validateSessionConfig(c: SessionConfig): string[] {
  const e: string[] = [];
  const pairs: [keyof SessionConfig, keyof SessionConfig, string][] = [
    ['queryIntervalMinSec', 'queryIntervalMaxSec', 'intervalo entre consultas'],
    ['pauseMinSec', 'pauseMaxSec', 'pausa'],
    ['cycleIntervalMinSec', 'cycleIntervalMaxSec', 'tiempo entre ciclos'],
  ];
  for (const [a, b, label] of pairs) {
    if ((c[a] as number) > (c[b] as number)) e.push(`El mínimo de ${label} no puede superar el máximo`);
  }
  for (const [k, v] of Object.entries(c)) {
    if (typeof v === 'number' && (v < 0 || !Number.isFinite(v))) e.push(`${k} debe ser un número ≥ 0`);
  }
  if (c.limitsEnabled && c.batchCount > 0 && c.batchMinutes <= 0) e.push('La duración de tanda debe ser > 0');
  return e;
}

/** Duración en un intervalo [min, max] (aleatoria uniforme para repartir la carga). */
export function pickInterval(min: number, max: number, rnd: () => number = Math.random): number {
  if (max <= min) return min;
  return min + (max - min) * rnd();
}

export interface SessionPlan {
  /** Duración total estimada en minutos (incluye descansos). */
  totalMinutes: number;
  activeMinutes: number;
  batches: number;
  estimatedCycles: number;
  endsBy: string;
}

/** Resumen previo al inicio de una sesión. */
export function planSession(c: SessionConfig, playersPerCycle: number, start = new Date(), floorCycleSec = 10): SessionPlan {
  const avgQuery = (c.queryIntervalMinSec + c.queryIntervalMaxSec) / 2;
  const avgCycleGap = Math.max(floorCycleSec, (c.cycleIntervalMinSec + c.cycleIntervalMaxSec) / 2);
  const cycleSec = avgCycleGap + avgQuery * Math.max(0, playersPerCycle - 1);
  let batches = 1;
  let activeMinutes = c.maxSessionMinutes;
  let totalMinutes = c.maxSessionMinutes;
  if (c.limitsEnabled && c.batchCount > 0) {
    batches = c.batchCount;
    activeMinutes = c.batchMinutes * c.batchCount;
    totalMinutes = activeMinutes + c.breakBetweenBatchesMin * (c.batchCount - 1);
    if (c.maxSessionMinutes > 0 && totalMinutes > c.maxSessionMinutes) {
      totalMinutes = c.maxSessionMinutes;
      activeMinutes = Math.min(activeMinutes, totalMinutes);
    }
  }
  let cycles = Math.floor((activeMinutes * 60) / cycleSec);
  if (c.limitsEnabled && c.pauseEveryCycles > 0) {
    const pauseSec = (c.pauseMinSec + c.pauseMaxSec) / 2;
    cycles = Math.floor((activeMinutes * 60) / (cycleSec + pauseSec / c.pauseEveryCycles));
  }
  return {
    totalMinutes,
    activeMinutes,
    batches,
    estimatedCycles: Math.max(0, cycles),
    endsBy: new Date(start.getTime() + totalMinutes * 60_000).toISOString(),
  };
}
