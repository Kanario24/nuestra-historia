import type { SessionConfig as DbSessionConfig } from '@prisma/client';
import { pickInterval, type SessionConfig } from '@fc27/shared';
import { prisma } from '../../db';
import { log } from '../../lib/logger';
import { conflict } from '../../lib/errors';
import { getGlobalLimits } from '../admin/appConfig';
import { runAnalysis } from '../engine/service';
import { notify, pushEvent } from '../notifications/service';
import { getSettings } from '../settings/service';

/**
 * Session Manager: ejecuta ciclos de análisis respetando duración máxima,
 * intervalos, pausas y tandas. Su finalidad es controlar la carga de trabajo
 * del motor y respetar límites de uso. No interactúa con servidores de EA.
 */

export function toSessionConfig(c: DbSessionConfig): SessionConfig {
  return {
    limitsEnabled: c.limitsEnabled,
    maxSessionMinutes: c.maxSessionMinutes,
    queryIntervalMinSec: c.queryIntervalMinSec,
    queryIntervalMaxSec: c.queryIntervalMaxSec,
    pauseEveryCycles: c.pauseEveryCycles,
    pauseMinSec: c.pauseMinSec,
    pauseMaxSec: c.pauseMaxSec,
    batchMinutes: c.batchMinutes,
    batchCount: c.batchCount,
    breakBetweenBatchesMin: c.breakBetweenBatchesMin,
    cycleIntervalMinSec: c.cycleIntervalMinSec,
    cycleIntervalMaxSec: c.cycleIntervalMaxSec,
  };
}

interface ActiveRun {
  runId: string;
  userId: string;
  stop: boolean;
  stopReason?: string;
  wake?: () => void;
  done: Promise<void>;
}

const active = new Map<string, ActiveRun>();
/** Factor de escala temporal (1 = tiempo real). Las pruebas usan valores pequeños. */
let timeScale = 1;
export const setTimeScale = (n: number) => { if (n <= 0) throw new Error('timeScale debe ser > 0'); timeScale = n; };
export const getActiveRun = (userId: string) => active.get(userId);

function sleep(run: ActiveRun, seconds: number): Promise<void> {
  const ms = Math.max(0, seconds * 1000 * timeScale);
  return new Promise((resolve) => {
    if (run.stop) return resolve();
    const t = setTimeout(() => { run.wake = undefined; resolve(); }, ms);
    run.wake = () => { clearTimeout(t); run.wake = undefined; resolve(); };
  });
}

async function progress(run: ActiveRun, data: Record<string, unknown>) {
  const updated = await prisma.sessionRun.update({ where: { id: run.runId }, data });
  pushEvent(run.userId, 'session', updated);
}

export async function startSession(userId: string, configId: string) {
  if (active.has(userId)) throw conflict('Ya hay una sesión en curso');
  const settings = await getSettings(userId);
  if (settings.emergencyStop) throw conflict('STOP ALL activo: reanuda antes de iniciar sesiones');
  const cfgRow = await prisma.sessionConfig.findFirst({ where: { id: configId, userId } });
  if (!cfgRow) throw conflict('Configuración de sesión no encontrada');
  const limits = await getGlobalLimits();
  const cfg = toSessionConfig(cfgRow);

  const runRow = await prisma.sessionRun.create({
    data: { userId, configId, configSnapshot: JSON.stringify({ ...cfg, strategyId: cfgRow.strategyId, name: cfgRow.name }), status: 'RUNNING', phase: 'STARTING' },
  });
  const run: ActiveRun = { runId: runRow.id, userId, stop: false, done: Promise.resolve() };
  active.set(userId, run);
  await log('INFO', 'session', `Sesión iniciada (${cfgRow.name})`, { runId: run.runId }, userId);
  run.done = loop(run, cfg, cfgRow.strategyId, limits.minCycleIntervalSec, limits.maxSessionMinutesCap, settings.maxConsecutiveErrors)
    .catch(async (e) => {
      await log('ERROR', 'session', `Fallo del Session Manager: ${(e as Error).message}`, undefined, userId);
      await finish(run, 'ERROR', `Fallo interno: ${(e as Error).message}`);
    });
  return runRow;
}

async function loop(run: ActiveRun, cfg: SessionConfig, strategyId: string | null, floorCycleSec: number, capMinutes: number, maxErrors: number) {
  const start = Date.now();
  const maxMinutes = cfg.limitsEnabled && cfg.maxSessionMinutes > 0 ? Math.min(cfg.maxSessionMinutes, capMinutes) : capMinutes;
  const elapsedMin = () => (Date.now() - start) / 60_000 / timeScale;
  let batch = 1;
  let batchStart = Date.now();
  let cycles = 0;
  let evaluations = 0;
  let found = 0;
  let errors = 0;
  let consecutive = 0;

  while (!run.stop) {
    const s = await getSettings(run.userId);
    if (s.emergencyStop) return finish(run, 'STOPPED', 'STOP ALL activado');
    if (elapsedMin() >= maxMinutes) return finish(run, 'COMPLETED', `Duración máxima alcanzada (${maxMinutes} min)`);

    if (cfg.limitsEnabled && cfg.batchCount > 0) {
      const batchElapsed = ((Date.now() - batchStart) / 60_000) / timeScale;
      if (batchElapsed >= cfg.batchMinutes) {
        if (batch >= cfg.batchCount) return finish(run, 'COMPLETED', `Completadas ${cfg.batchCount} tandas`);
        await progress(run, { phase: 'BATCH_BREAK' });
        await sleep(run, cfg.breakBetweenBatchesMin * 60);
        if (run.stop) break;
        batch++;
        batchStart = Date.now();
        await progress(run, { currentBatch: batch });
      }
    }

    await progress(run, { phase: 'ANALYZING' });
    try {
      const r = await runAnalysis(run.userId, {
        strategyId,
        sessionRunId: run.runId,
        onStep: () => sleep(run, pickInterval(cfg.queryIntervalMinSec, cfg.queryIntervalMaxSec)),
        shouldStop: () => run.stop,
      });
      evaluations += r.evaluations;
      found += r.created;
      consecutive = 0;
    } catch (e) {
      errors++;
      consecutive++;
      const msg = (e as Error).message;
      await log('ERROR', 'session', `Error en ciclo ${cycles + 1}: ${msg}`, { runId: run.runId }, run.userId);
      await notify(run.userId, 'ERROR', 'Error en la sesión', `Ciclo ${cycles + 1}: ${msg}`, { severity: 'error', link: '/sessions' });
      if (consecutive >= maxErrors) {
        await progress(run, { errors, cycles: cycles + 1, evaluations, opportunitiesFound: found });
        await notify(run.userId, 'ANOMALY', 'Sesión detenida por errores', `${consecutive} errores consecutivos. Revisa el registro de actividad.`, { severity: 'error', link: '/safety' });
        return finish(run, 'ERROR', `Parada automática tras ${consecutive} errores consecutivos`);
      }
    }
    cycles++;
    await progress(run, { cycles, evaluations, opportunitiesFound: found, errors });
    if (run.stop) break;

    if (cfg.limitsEnabled && cfg.pauseEveryCycles > 0 && cycles % cfg.pauseEveryCycles === 0) {
      await progress(run, { phase: 'PAUSED' });
      await sleep(run, pickInterval(cfg.pauseMinSec, cfg.pauseMaxSec));
      if (run.stop) break;
    }
    await progress(run, { phase: 'WAITING' });
    await sleep(run, Math.max(floorCycleSec, pickInterval(cfg.cycleIntervalMinSec, cfg.cycleIntervalMaxSec)));
  }
  return finish(run, 'STOPPED', run.stopReason ?? 'Detenida por el usuario');
}

async function finish(run: ActiveRun, status: string, reason: string) {
  if (active.get(run.userId) !== run) return;
  active.delete(run.userId);
  const updated = await prisma.sessionRun.update({ where: { id: run.runId }, data: { status, phase: 'ENDED', endedAt: new Date(), endReason: reason } });
  pushEvent(run.userId, 'session', updated);
  await notify(run.userId, 'SESSION_ENDED', 'Sesión finalizada', `${reason}. Ciclos: ${updated.cycles}, oportunidades nuevas: ${updated.opportunitiesFound}, errores: ${updated.errors}.`, {
    severity: status === 'ERROR' ? 'error' : status === 'COMPLETED' ? 'success' : 'info',
    link: '/sessions',
  });
  await log(status === 'ERROR' ? 'ERROR' : 'INFO', 'session', `Sesión ${status}: ${reason}`, { runId: run.runId }, run.userId);
}

export async function stopSession(userId: string, reason = 'Detenida por el usuario') {
  const run = active.get(userId);
  if (!run) return false;
  run.stop = true;
  run.stopReason = reason;
  run.wake?.();
  await run.done;
  return true;
}

export async function stopAllSessions(reason: string) {
  await Promise.all([...active.keys()].map((u) => stopSession(u, reason)));
}

/** Al arrancar: las sesiones que quedaron "RUNNING" tras un reinicio se cierran. */
export async function recoverOrphanRuns() {
  await prisma.sessionRun.updateMany({ where: { status: { in: ['RUNNING', 'PAUSED'] } }, data: { status: 'STOPPED', phase: 'ENDED', endedAt: new Date(), endReason: 'Servidor reiniciado' } });
}

/** Programación de sesiones: inicia las sesiones cuya hora ha llegado. */
export async function processScheduled(now = new Date()) {
  const due = await prisma.scheduledSession.findMany({ where: { status: 'PENDING', startAt: { lte: now } } });
  for (const s of due) {
    try {
      await startSession(s.userId, s.configId);
      await prisma.scheduledSession.update({ where: { id: s.id }, data: { status: 'STARTED' } });
    } catch (e) {
      await prisma.scheduledSession.update({ where: { id: s.id }, data: { status: 'SKIPPED', note: (e as Error).message } });
      await notify(s.userId, 'ERROR', 'Sesión programada no iniciada', (e as Error).message, { severity: 'warning', link: '/sessions' });
    }
  }
  return due.length;
}

let schedulerTimer: NodeJS.Timeout | null = null;
export function startScheduler(intervalMs = 30_000) {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => { processScheduled().catch((e) => console.error('scheduler', e)); }, intervalMs);
  schedulerTimer.unref();
}
