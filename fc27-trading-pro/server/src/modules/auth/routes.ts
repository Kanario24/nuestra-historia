import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../../db';
import { ah, conflict, forbidden, unauthorized } from '../../lib/errors';
import { clearSessionCookie, requireAuth, setSessionCookie, signToken, uid } from '../../lib/auth';
import { log } from '../../lib/logger';
import { config } from '../../config';
import { getGlobalLimits } from '../admin/appConfig';

export const authRouter = Router();

const limiter = rateLimit({ windowMs: 15 * 60_000, limit: config.isTest ? 1000 : 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Demasiados intentos. Espera unos minutos.' } });

const registerSchema = z.object({
  email: z.string().email().max(160).transform((s) => s.toLowerCase().trim()),
  name: z.string().trim().min(2).max(60),
  password: z.string().min(10, 'La contraseña debe tener al menos 10 caracteres').max(128)
    .regex(/[A-Za-z]/, 'Debe incluir letras').regex(/\d/, 'Debe incluir números'),
});

const publicUser = (u: { id: string; email: string; name: string; role: string }) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

authRouter.post('/register', limiter, ah(async (req, res) => {
  const body = registerSchema.parse(req.body);
  const count = await prisma.user.count();
  const limits = await getGlobalLimits();
  if (count > 0 && !limits.registrationOpen) throw forbidden('El registro está cerrado por administración');
  if (await prisma.user.findUnique({ where: { email: body.email } })) throw conflict('Ya existe una cuenta con ese email');
  // El primer usuario de la instalación es administrador.
  const user = await prisma.user.create({
    data: { email: body.email, name: body.name, passwordHash: await bcrypt.hash(body.password, 12), role: count === 0 ? 'ADMIN' : 'USER', settings: { create: {} } },
  });
  await prisma.sessionConfig.create({ data: { userId: user.id, name: 'Sesión estándar', isDefault: true } });
  await log('SECURITY', 'auth', `Registro de usuario ${user.email}${count === 0 ? ' (administrador inicial)' : ''}`, { ip: req.ip }, user.id);
  setSessionCookie(res, signToken(user.id));
  res.status(201).json({ user: publicUser(user) });
}));

const loginSchema = z.object({ email: z.string().email().transform((s) => s.toLowerCase().trim()), password: z.string().min(1).max(128) });

authRouter.post('/login', limiter, ah(async (req, res) => {
  const body = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  const ok = user ? await bcrypt.compare(body.password, user.passwordHash) : await bcrypt.compare(body.password, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');
  if (!user || !ok) {
    await log('SECURITY', 'auth', `Inicio de sesión fallido para ${body.email}`, { ip: req.ip }, user?.id);
    throw unauthorized('Email o contraseña incorrectos');
  }
  if (user.status !== 'ACTIVE') throw forbidden('Cuenta suspendida');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await log('SECURITY', 'auth', 'Inicio de sesión', { ip: req.ip }, user.id);
  setSessionCookie(res, signToken(user.id));
  res.json({ user: publicUser(user) });
}));

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, ah(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: uid(req) } });
  res.json({ user: publicUser(user) });
}));

const pwSchema = z.object({ current: z.string().min(1), next: registerSchema.shape.password });
authRouter.post('/password', requireAuth, ah(async (req, res) => {
  const body = pwSchema.parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: uid(req) } });
  if (!(await bcrypt.compare(body.current, user.passwordHash))) throw unauthorized('Contraseña actual incorrecta');
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(body.next, 12) } });
  await log('SECURITY', 'auth', 'Contraseña cambiada', undefined, user.id);
  res.json({ ok: true });
}));
