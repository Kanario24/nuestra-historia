import { Router } from 'express';
import { z } from 'zod';
import { parseCsvObjects } from '@fc27/shared';
import { prisma } from '../../db';
import { ah, badRequest, HttpError, notFound } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { log } from '../../lib/logger';
import { getGlobalLimits } from '../admin/appConfig';
import { canExecuteTrades, getProvider, manualSources, providers } from './providers';

export const eaRouter = Router();

async function event(userId: string, action: string, detail: string, success: boolean, ip?: string) {
  await prisma.connectionEvent.create({ data: { userId, action, detail, success, ip: ip ?? null } });
}

eaRouter.get('/status', ah(async (req, res) => {
  const userId = uid(req);
  const [conn, clubCount, byPosition, events] = await Promise.all([
    prisma.eaConnection.findUnique({ where: { userId } }),
    prisma.player.aggregate({ where: { userId, inClub: true }, _count: true, _sum: { clubQty: true } }),
    prisma.player.groupBy({ by: ['position'], where: { userId, inClub: true }, _count: true }),
    prisma.connectionEvent.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 30 }),
  ]);
  res.json({
    connection: conn ?? { status: 'NOT_CONNECTED', platform: null, provider: null },
    providers: providers.map(({ authorizationUrl, fetchClub, fetchCoins, ...p }) => p),
    manualSources,
    trading: canExecuteTrades(),
    club: { players: clubCount._count, items: clubCount._sum.clubQty ?? 0, byPosition: byPosition.map((b) => ({ position: b.position, count: b._count })) },
    events,
  });
}));

eaRouter.put('/platform', ah(async (req, res) => {
  const userId = uid(req);
  const { platform } = z.object({ platform: z.enum(['PC', 'PS', 'XBOX']) }).parse(req.body);
  const conn = await prisma.eaConnection.upsert({
    where: { userId },
    update: { platform },
    create: { userId, platform, provider: 'manual', status: 'NOT_CONNECTED' },
  });
  await prisma.userSettings.update({ where: { userId }, data: { platform } });
  await event(userId, 'PLATFORM_SET', `Plataforma: ${platform}`, true, req.ip);
  res.json({ connection: conn });
}));

/**
 * Inicia la autorización con un proveedor. Sólo funciona si el proveedor está
 * disponible (autorizado por EA). En caso contrario se registra el intento y se
 * devuelve el motivo real: nunca se simula una conexión.
 */
eaRouter.post('/connect/:providerId', ah(async (req, res) => {
  const userId = uid(req);
  const provider = getProvider(req.params.providerId);
  if (!provider) throw notFound('Proveedor desconocido');
  if (!provider.available || !provider.authorizationUrl) {
    await event(userId, 'CONNECT_ATTEMPT', `${provider.name}: no disponible`, false, req.ip);
    throw new HttpError(503, provider.unavailableReason ?? 'Integración no disponible');
  }
  const state = crypto.randomUUID();
  await event(userId, 'CONNECT_ATTEMPT', `${provider.name}: redirigiendo a autorización`, true, req.ip);
  res.json({ redirectUrl: provider.authorizationUrl(state), state });
}));

eaRouter.post('/disconnect', ah(async (req, res) => {
  const userId = uid(req);
  const conn = await prisma.eaConnection.findUnique({ where: { userId } });
  if (conn) await prisma.eaConnection.update({ where: { userId }, data: { status: 'NOT_CONNECTED', externalId: null, scopes: '[]', connectedAt: null } });
  await event(userId, 'DISCONNECTED', 'Cuenta desvinculada', true, req.ip);
  await log('SECURITY', 'ea', 'Cuenta EA desvinculada', undefined, userId);
  res.json({ ok: true });
}));

/** Importación del club desde un CSV exportado por el usuario. */
eaRouter.post('/club/import', ah(async (req, res) => {
  const userId = uid(req);
  const { csv, replace } = z.object({ csv: z.string().min(1).max(2_000_000), replace: z.boolean().default(false) }).parse(req.body);
  const rows = parseCsvObjects(csv);
  if (!rows.length) throw badRequest('El CSV está vacío');
  const limits = await getGlobalLimits();
  const errors: string[] = [];
  let imported = 0;
  const pick = (r: Record<string, string>, ...keys: string[]) => keys.map((k) => r[k]).find((v) => v !== undefined && v !== '') ?? '';
  if (replace) await prisma.player.updateMany({ where: { userId }, data: { inClub: false, clubQty: 0 } });
  for (const [i, r] of rows.entries()) {
    const name = pick(r, 'name', 'nombre', 'player');
    const rating = Number(pick(r, 'rating', 'valoracion', 'valoración', 'ovr'));
    const position = pick(r, 'position', 'posicion', 'posición', 'pos').toUpperCase();
    if (!name || !Number.isInteger(rating) || rating < 1 || rating > 99 || !position) {
      errors.push(`Fila ${i + 2}: nombre, valoración (1-99) y posición son obligatorios`);
      continue;
    }
    const version = pick(r, 'version', 'versión', 'card');
    const qty = Math.max(1, Number(pick(r, 'quantity', 'cantidad', 'qty')) || 1);
    const existing = await prisma.player.findUnique({ where: { userId_name_rating_version: { userId, name, rating, version } } });
    if (!existing && (await prisma.player.count({ where: { userId } })) >= limits.maxPlayersPerUser) {
      errors.push(`Fila ${i + 2}: límite de ${limits.maxPlayersPerUser} jugadores alcanzado`);
      continue;
    }
    await prisma.player.upsert({
      where: { userId_name_rating_version: { userId, name, rating, version } },
      update: { inClub: true, clubQty: qty, position },
      create: {
        userId, name, rating, position, version, inClub: true, clubQty: qty,
        nation: pick(r, 'nation', 'nacionalidad', 'nationality'),
        club: pick(r, 'club', 'team', 'equipo'),
        league: pick(r, 'league', 'liga'),
        imageUrl: pick(r, 'image', 'imageurl', 'imagen') || null,
      },
    });
    imported++;
  }
  await prisma.eaConnection.upsert({ where: { userId }, update: { lastSyncAt: new Date() }, create: { userId, platform: 'PS', provider: 'csv', status: 'NOT_CONNECTED', lastSyncAt: new Date() } });
  await event(userId, 'CLUB_IMPORT', `Importados ${imported} jugadores del club (CSV)${errors.length ? `, ${errors.length} errores` : ''}`, errors.length === 0, req.ip);
  res.json({ imported, errors: errors.slice(0, 50) });
}));
