import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { prisma } from '../db';
import { forbidden, unauthorized } from './errors';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'USER' | 'ADMIN';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: `${config.tokenTtlHours}h` });
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.isProd,
    maxAge: config.tokenTtlHours * 3600_000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(config.cookieName, { path: '/' });
}

/** Middleware: exige sesión válida y usuario activo. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[config.cookieName] ?? (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined);
    if (!token) throw unauthorized();
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    } catch {
      throw unauthorized('Sesión caducada o no válida');
    }
    const user = await prisma.user.findUnique({ where: { id: String(payload.sub) } });
    if (!user) throw unauthorized();
    if (user.status !== 'ACTIVE') throw forbidden('Cuenta suspendida');
    req.user = { id: user.id, email: user.email, name: user.name, role: user.role as AuthUser['role'] };
    next();
  } catch (e) {
    next(e);
  }
}

export function requireRole(role: AuthUser['role']) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (req.user.role !== role) return next(forbidden('Se requieren permisos de administrador'));
    next();
  };
}

/** Defensa CSRF adicional: las peticiones que modifican estado deben ser JSON del mismo origen. */
export function requireJsonForMutations(req: Request, _res: Response, next: NextFunction) {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const ct = req.headers['content-type'] ?? '';
    if (req.headers['content-length'] && req.headers['content-length'] !== '0' && !ct.includes('application/json')) {
      return next(forbidden('Content-Type no permitido'));
    }
    if (!req.headers['x-requested-with']) return next(forbidden('Cabecera X-Requested-With requerida'));
  }
  next();
}

export const uid = (req: Request) => {
  if (!req.user) throw unauthorized();
  return req.user.id;
};
