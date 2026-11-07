import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db';
import { ah } from '../../lib/errors';
import { uid } from '../../lib/auth';
import { subscribe } from './service';

export const notificationsRouter = Router();

notificationsRouter.get('/', ah(async (req, res) => {
  const userId = uid(req);
  const q = z.object({ unread: z.enum(['true', 'false']).optional(), type: z.string().max(40).optional(), limit: z.coerce.number().int().min(1).max(200).default(100) }).parse(req.query);
  const [notifications, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId, ...(q.unread === 'true' ? { read: false } : {}), ...(q.type ? { type: q.type } : {}) }, orderBy: { createdAt: 'desc' }, take: q.limit }),
    prisma.notification.count({ where: { userId, read: false } }),
  ]);
  res.json({ notifications, unread });
}));

notificationsRouter.post('/read', ah(async (req, res) => {
  const userId = uid(req);
  const { ids } = z.object({ ids: z.array(z.string()).max(500).optional() }).parse(req.body ?? {});
  const r = await prisma.notification.updateMany({ where: { userId, read: false, ...(ids ? { id: { in: ids } } : {}) }, data: { read: true } });
  res.json({ updated: r.count });
}));

notificationsRouter.delete('/:id', ah(async (req, res) => {
  const r = await prisma.notification.deleteMany({ where: { id: req.params.id, userId: uid(req) } });
  res.json({ deleted: r.count });
}));

/** Canal en tiempo real (Server-Sent Events). */
notificationsRouter.get('/stream', (req, res) => {
  const userId = uid(req);
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('event: ready\ndata: {}\n\n');
  const unsubscribe = subscribe(userId, res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => { clearInterval(ping); unsubscribe(); });
});
