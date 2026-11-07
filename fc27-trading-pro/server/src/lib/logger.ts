import { prisma } from '../db';
import { config } from '../config';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'SECURITY';

/** Registro de actividad persistente (consultable por el usuario y por administración). */
export async function log(level: LogLevel, category: string, message: string, meta?: unknown, userId?: string | null) {
  if (!config.isTest) {
    const line = `[${new Date().toISOString()}] ${level} ${category}: ${message}`;
    if (level === 'ERROR') console.error(line);
    else console.log(line);
  }
  try {
    await prisma.activityLog.create({
      data: { level, category, message, meta: meta === undefined ? null : JSON.stringify(meta), userId: userId ?? null },
    });
  } catch (e) {
    console.error('No se pudo escribir el log', e);
  }
}
