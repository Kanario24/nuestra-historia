import { Router } from 'express';
import { z } from 'zod';
import { MAX_PRICE, MIN_PRICE, parseCsvObjects } from '@fc27/shared';
import { prisma } from '../../db';
import { ah, badRequest, conflict, notFound } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { getGlobalLimits } from '../admin/appConfig';
import { getSettings } from '../settings/service';
import { analyzePlayers, recordObservation } from './service';

export const marketRouter = Router();

const playerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  rating: z.coerce.number().int().min(1).max(99),
  position: z.string().trim().toUpperCase().min(1).max(5),
  nation: z.string().trim().max(60).default(''),
  club: z.string().trim().max(80).default(''),
  league: z.string().trim().max(80).default(''),
  version: z.string().trim().max(40).default(''),
  imageUrl: z.string().trim().url().max(500).refine((u) => u.startsWith('https://'), 'La imagen debe usar https').nullable().optional().or(z.literal('').transform(() => null)),
  eaItemId: z.string().trim().max(40).nullable().optional(),
});

const listQuery = z.object({
  q: z.string().optional(),
  minRating: z.coerce.number().optional(),
  maxRating: z.coerce.number().optional(),
  position: z.string().optional(),
  league: z.string().optional(),
  nation: z.string().optional(),
  minPrice: z.coerce.number().optional(),
  maxPrice: z.coerce.number().optional(),
  minProfit: z.coerce.number().optional(),
  favorites: z.enum(['true', 'false']).optional(),
  inClub: z.enum(['true', 'false']).optional(),
  sort: z.enum(['name', 'rating', 'price', 'profit', 'roi', 'change']).default('rating'),
  dir: z.enum(['asc', 'desc']).default('desc'),
});

marketRouter.get('/players', ah(async (req, res) => {
  const userId = uid(req);
  const q = listQuery.parse(req.query);
  const players = await prisma.player.findMany({
    where: {
      userId,
      ...(q.q ? { name: { contains: q.q } } : {}),
      ...(q.position ? { position: q.position.toUpperCase() } : {}),
      ...(q.league ? { league: { contains: q.league } } : {}),
      ...(q.nation ? { nation: { contains: q.nation } } : {}),
      ...(q.favorites === 'true' ? { isFavorite: true } : {}),
      ...(q.inClub === 'true' ? { inClub: true } : {}),
      rating: { gte: q.minRating ?? 1, lte: q.maxRating ?? 99 },
    },
    include: { purchasePlans: { select: { id: true, active: true } } },
  });
  const analysis = await analyzePlayers(userId, players.map((p) => p.id));
  let rows = players.map((p) => ({ ...p, hasPlan: p.purchasePlans.length > 0, purchasePlans: undefined, ...analysis.get(p.id)! }));
  rows = rows.filter((r) => {
    const price = r.stats?.current;
    if (q.minPrice !== undefined && (price === undefined || price < q.minPrice)) return false;
    if (q.maxPrice !== undefined && (price === undefined || price > q.maxPrice)) return false;
    if (q.minProfit !== undefined && (!r.recommendation || r.recommendation.netProfit < q.minProfit)) return false;
    return true;
  });
  const val = (r: (typeof rows)[number]): number | string => {
    switch (q.sort) {
      case 'name': return r.name.toLowerCase();
      case 'rating': return r.rating;
      case 'price': return r.stats?.current ?? -1;
      case 'profit': return r.recommendation?.netProfit ?? -Infinity;
      case 'roi': return r.recommendation?.roiPct ?? -Infinity;
      case 'change': return r.stats?.changePct ?? -Infinity;
    }
  };
  rows.sort((a, b) => {
    const x = val(a), y = val(b);
    const c = x < y ? -1 : x > y ? 1 : 0;
    return q.dir === 'asc' ? c : -c;
  });
  const facets = await prisma.player.findMany({ where: { userId }, select: { position: true, league: true, nation: true } });
  res.json({
    players: rows,
    facets: {
      positions: [...new Set(facets.map((f) => f.position))].sort(),
      leagues: [...new Set(facets.map((f) => f.league).filter(Boolean))].sort(),
      nations: [...new Set(facets.map((f) => f.nation).filter(Boolean))].sort(),
    },
  });
}));

marketRouter.post('/players', ah(async (req, res) => {
  const userId = uid(req);
  const body = playerSchema.parse(req.body);
  const limits = await getGlobalLimits();
  if ((await prisma.player.count({ where: { userId } })) >= limits.maxPlayersPerUser) throw conflict(`Límite de ${limits.maxPlayersPerUser} jugadores alcanzado`);
  const exists = await prisma.player.findUnique({ where: { userId_name_rating_version: { userId, name: body.name, rating: body.rating, version: body.version } } });
  if (exists) throw conflict('Ese jugador ya existe en tu catálogo');
  const player = await prisma.player.create({ data: { ...body, imageUrl: body.imageUrl ?? null, userId } });
  res.status(201).json({ player });
}));

async function own(userId: string, id: string) {
  const p = await prisma.player.findFirst({ where: { id, userId } });
  if (!p) throw notFound('Jugador no encontrado');
  return p;
}

marketRouter.get('/players/:id', ah(async (req, res) => {
  const userId = uid(req);
  const p = await own(userId, req.params.id);
  const settings = await getSettings(userId);
  const [observations, analysis, plan, trades] = await Promise.all([
    prisma.priceObservation.findMany({ where: { playerId: p.id }, orderBy: { observedAt: 'desc' }, take: 300 }),
    analyzePlayers(userId, [p.id]),
    prisma.purchasePlan.findUnique({ where: { userId_playerId: { userId, playerId: p.id } } }),
    prisma.trade.findMany({ where: { userId, playerId: p.id }, orderBy: { boughtAt: 'desc' }, take: 20 }),
  ]);
  res.json({ player: p, observations, platform: settings.platform, ...analysis.get(p.id)!, plan, trades });
}));

marketRouter.put('/players/:id', ah(async (req, res) => {
  const userId = uid(req);
  await own(userId, req.params.id);
  const body = playerSchema.partial().parse(req.body);
  const player = await prisma.player.update({ where: { id: req.params.id }, data: body });
  res.json({ player });
}));

marketRouter.delete('/players/:id', ah(async (req, res) => {
  const userId = uid(req);
  await own(userId, req.params.id);
  const open = await prisma.trade.count({ where: { playerId: req.params.id, status: { in: ['BOUGHT', 'LISTED'] } } });
  if (open) throw conflict('El jugador tiene operaciones abiertas en tu cartera');
  await prisma.player.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
}));

marketRouter.post('/players/:id/favorite', ah(async (req, res) => {
  const userId = uid(req);
  const p = await own(userId, req.params.id);
  const player = await prisma.player.update({ where: { id: p.id }, data: { isFavorite: !p.isFavorite } });
  res.json({ player });
}));

const obsSchema = z.object({
  price: z.coerce.number().int().min(MIN_PRICE).max(MAX_PRICE),
  observedAt: z.coerce.date().max(new Date(Date.now() + 60_000), 'La fecha no puede ser futura').optional(),
});

marketRouter.post('/players/:id/observations', ah(async (req, res) => {
  const userId = uid(req);
  const p = await own(userId, req.params.id);
  const body = obsSchema.parse(req.body);
  const observation = await recordObservation(userId, p.id, body.price, 'MANUAL', body.observedAt);
  res.status(201).json({ observation });
}));

marketRouter.delete('/observations/:id', ah(async (req, res) => {
  const userId = uid(req);
  const o = await prisma.priceObservation.findFirst({ where: { id: req.params.id, player: { userId } } });
  if (!o) throw notFound('Observación no encontrada');
  await prisma.priceObservation.delete({ where: { id: o.id } });
  res.json({ ok: true });
}));

/**
 * Importación de históricos de precios por CSV.
 * Columnas: name, rating, price, date (opcional), version (opcional).
 */
marketRouter.post('/import/prices', ah(async (req, res) => {
  const userId = uid(req);
  const { csv } = z.object({ csv: z.string().min(1).max(5_000_000) }).parse(req.body);
  const rows = parseCsvObjects(csv);
  if (!rows.length) throw badRequest('El CSV está vacío');
  const settings = await getSettings(userId);
  const errors: string[] = [];
  let imported = 0;
  for (const [i, r] of rows.entries()) {
    const name = r.name ?? r.nombre;
    const rating = Number(r.rating ?? r.valoracion);
    const price = Number(r.price ?? r.precio);
    const version = r.version ?? '';
    const date = r.date ?? r.fecha;
    const observedAt = date ? new Date(date) : new Date();
    if (!name || !Number.isInteger(rating) || !Number.isInteger(price) || price < MIN_PRICE || price > MAX_PRICE || Number.isNaN(observedAt.getTime()) || observedAt.getTime() > Date.now() + 60_000) {
      errors.push(`Fila ${i + 2}: datos no válidos`);
      continue;
    }
    const player = await prisma.player.findUnique({ where: { userId_name_rating_version: { userId, name, rating, version } } });
    if (!player) { errors.push(`Fila ${i + 2}: jugador "${name}" (${rating}) no está en tu catálogo`); continue; }
    await prisma.priceObservation.create({ data: { playerId: player.id, price, platform: settings.platform, source: 'CSV', observedAt } });
    imported++;
  }
  res.json({ imported, errors: errors.slice(0, 50) });
}));
