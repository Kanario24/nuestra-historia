import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db';
import { ah, badRequest } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { log } from '../../lib/logger';
import { coins } from '../../lib/validate';
import { coinBalance } from '../trades/accounting';
import { isDiscordWebhook, NOTIFICATION_TYPES, resolvePrefs, sendDiscord } from '../notifications/service';
import { getSettings } from './service';

export const settingsRouter = Router();

const prefsSchema = z.record(z.enum(Object.keys(NOTIFICATION_TYPES) as [string, ...string[]]), z.object({ inApp: z.boolean(), discord: z.boolean() }));

export const settingsSchema = z.object({
  currencyLabel: z.enum(['monedas', 'coins', 'FC Coins']),
  compactNumbers: z.boolean(),
  reducedMotion: z.boolean(),
  accent: z.enum(['emerald', 'cyan', 'violet', 'amber']),
  initialCapital: coins,
  taxRate: z.number().min(0).max(0.5),
  defaultBuyDiscount: z.number().min(0).max(0.5),
  defaultMinProfit: coins,
  totalBudget: coins,
  dailyPurchaseLimit: z.number().int().min(0).max(10_000),
  reservedCapital: coins,
  maxPerOperation: coins,
  maxConcurrentOps: z.number().int().min(0).max(10_000),
  maxPerPlayer: coins,
  requireConfirmation: z.boolean(),
  maxConsecutiveErrors: z.number().int().min(1).max(50),
  anomalyThresholdPct: z.number().min(5).max(500),
  duplicateWindowSec: z.number().int().min(0).max(86_400),
  notificationPrefs: prefsSchema,
  discordWebhookUrl: z.string().trim().max(300).nullable().refine((v) => !v || isDiscordWebhook(v), 'URL de webhook de Discord no válida'),
  platform: z.enum(['PC', 'PS', 'XBOX']),
}).partial();

function serialize(s: Awaited<ReturnType<typeof getSettings>>) {
  return { ...s, notificationPrefs: resolvePrefs(s.notificationPrefs), discordWebhookUrl: s.discordWebhookUrl ?? null };
}

settingsRouter.get('/', ah(async (req, res) => {
  res.json({ settings: serialize(await getSettings(uid(req))), notificationTypes: NOTIFICATION_TYPES });
}));

settingsRouter.put('/', ah(async (req, res) => {
  const userId = uid(req);
  const body = settingsSchema.parse(req.body);
  await getSettings(userId);
  const data: Record<string, unknown> = { ...body };
  if (body.notificationPrefs) data.notificationPrefs = JSON.stringify(body.notificationPrefs);
  if (body.discordWebhookUrl === '') data.discordWebhookUrl = null;
  const s = await prisma.userSettings.update({ where: { userId }, data });
  await log('INFO', 'settings', `Ajustes actualizados: ${Object.keys(body).join(', ')}`, undefined, userId);
  res.json({ settings: serialize(s) });
}));

/** Concilia el saldo calculado con el saldo real que el usuario ve en el juego. */
settingsRouter.post('/sync-balance', ah(async (req, res) => {
  const userId = uid(req);
  const { actualBalance } = z.object({ actualBalance: coins }).parse(req.body);
  const s = await getSettings(userId);
  const { balance } = await coinBalance(userId);
  const computedWithoutAdj = balance - s.coinAdjustment;
  const updated = await prisma.userSettings.update({ where: { userId }, data: { coinAdjustment: actualBalance - computedWithoutAdj } });
  await log('INFO', 'settings', `Saldo conciliado manualmente a ${actualBalance}`, { previous: balance }, userId);
  res.json({ settings: serialize(updated), balance: actualBalance });
}));

settingsRouter.post('/discord/test', ah(async (req, res) => {
  const s = await getSettings(uid(req));
  if (!s.discordWebhookUrl) throw badRequest('Configura primero la URL del webhook de Discord');
  const r = await sendDiscord(s.discordWebhookUrl, 'Prueba de FC27 Trading Pro', 'Si ves este mensaje, las notificaciones a Discord funcionan.', 'success');
  if (!r.ok) throw badRequest(`Discord respondió con error: ${r.error ?? r.status}`);
  res.json({ ok: true });
}));
