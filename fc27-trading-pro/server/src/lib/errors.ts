import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { log } from './logger';

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}
export const badRequest = (m: string, d?: unknown) => new HttpError(400, m, d);
export const unauthorized = (m = 'No autenticado') => new HttpError(401, m);
export const forbidden = (m = 'Permiso denegado') => new HttpError(403, m);
export const notFound = (m = 'No encontrado') => new HttpError(404, m);
export const conflict = (m: string, d?: unknown) => new HttpError(409, m, d);

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
/** Envuelve handlers async para propagar errores al middleware central. */
export const ah = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res, next).catch(next);
};

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Datos no válidos', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON mal formado' });
  }
  if (err && typeof err === 'object' && (err as { code?: string }).code === 'P2002') {
    return res.status(409).json({ error: 'Registro duplicado: la operación ya existe' });
  }
  if (err && typeof err === 'object' && (err as { code?: string }).code === 'P2025') {
    return res.status(404).json({ error: 'No encontrado' });
  }
  const e = err as Error;
  void log('ERROR', 'server', e?.message ?? 'Error desconocido', { path: req.path, stack: e?.stack?.split('\n').slice(0, 5).join('\n') }, req.user?.id);
  res.status(500).json({ error: 'Error interno del servidor' });
}
