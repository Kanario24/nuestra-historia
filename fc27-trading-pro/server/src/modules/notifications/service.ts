import type { Response } from 'express';
import { prisma } from '../../db';
import { log } from '../../lib/logger';
import { parseJson } from '../../lib/validate';
import { getSettings } from '../settings/service';

export const NOTIFICATION_TYPES = {
  OPPORTUNITY: 'Oportunidad detectada',
  TARGET_REACHED: 'Precio objetivo alcanzado',
  BUDGET_LIMIT: 'Presupuesto máximo alcanzado',
  CONFIRMATION_REQUIRED: 'Operación pendiente de confirmación',
  ERROR: 'Error',
  SALE_COMPLETED: 'Venta completada',
  SESSION_ENDED: 'Sesión finalizada',
  ANOMALY: 'Anomalía detectada',
} as const;
export type NotificationType = keyof typeof NOTIFICATION_TYPES;
export type Severity = 'info' | 'success' | 'warning' | 'error';

export interface ChannelPrefs { inApp: boolean; discord: boolean }
export type NotificationPrefs = Record<NotificationType, ChannelPrefs>;

export function resolvePrefs(raw: string): NotificationPrefs {
  const stored = parseJson<Partial<NotificationPrefs>>(raw, {});
  const out = {} as NotificationPrefs;
  for (const t of Object.keys(NOTIFICATION_TYPES) as NotificationType[]) {
    out[t] = { inApp: stored[t]?.inApp ?? true, discord: stored[t]?.discord ?? false };
  }
  return out;
}

// ---- Tiempo real (Server-Sent Events) ----
const streams = new Map<string, Set<Response>>();

export function subscribe(userId: string, res: Response) {
  if (!streams.has(userId)) streams.set(userId, new Set());
  streams.get(userId)!.add(res);
  return () => {
    streams.get(userId)?.delete(res);
    if (streams.get(userId)?.size === 0) streams.delete(userId);
  };
}

/** Envía un evento al navegador del usuario (notificaciones, estado de sesión, etc.). */
export function pushEvent(userId: string, event: string, data: unknown) {
  const set = streams.get(userId);
  if (!set) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) res.write(payload);
}

// ---- Discord ----
const DISCORD_RE = /^https:\/\/(?:canary\.|ptb\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;
export const isDiscordWebhook = (url: string) => DISCORD_RE.test(url);

const COLORS: Record<Severity, number> = { info: 0x3b82f6, success: 0x10b981, warning: 0xf59e0b, error: 0xef4444 };

export async function sendDiscord(url: string, title: string, body: string, severity: Severity): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (!isDiscordWebhook(url)) return { ok: false, error: 'URL de webhook de Discord no válida' };
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'FC27 Trading Pro', embeds: [{ title, description: body.slice(0, 4000), color: COLORS[severity], timestamp: new Date().toISOString() }] }),
      signal: AbortSignal.timeout(8000),
    });
    return { ok: r.ok, status: r.status };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function notify(userId: string, type: NotificationType, title: string, body: string, opts: { severity?: Severity; link?: string } = {}) {
  const settings = await getSettings(userId);
  const prefs = resolvePrefs(settings.notificationPrefs)[type];
  const severity = opts.severity ?? 'info';
  let created = null;
  if (prefs.inApp) {
    created = await prisma.notification.create({ data: { userId, type, title, body, severity, link: opts.link ?? null } });
    pushEvent(userId, 'notification', created);
  }
  if (prefs.discord && settings.discordWebhookUrl) {
    const r = await sendDiscord(settings.discordWebhookUrl, title, body, severity);
    if (!r.ok) await log('WARN', 'notifications', `Fallo enviando a Discord: ${r.error ?? r.status}`, undefined, userId);
  }
  return created;
}
