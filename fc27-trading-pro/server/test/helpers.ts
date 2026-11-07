import request from 'supertest';
import { createApp } from '../src/app';

export const app = createApp();

let n = 0;
/** Crea un usuario y devuelve un agente con la cookie de sesión. */
export async function newUser(name = 'Trader') {
  const agent = request.agent(app);
  const email = `u${Date.now()}${n++}@test.dev`;
  const r = await agent.post('/api/auth/register').set('X-Requested-With', 'test').send({ email, name, password: 'Password1234' });
  if (r.status !== 201) throw new Error(`register failed ${r.status} ${JSON.stringify(r.body)}`);
  return { agent, email, user: r.body.user };
}

type Agent = Awaited<ReturnType<typeof newUser>>['agent'];
export const post = (a: Agent, url: string, body: unknown = {}) => a.post(url).set('X-Requested-With', 'test').send(body as object);
export const put = (a: Agent, url: string, body: unknown = {}) => a.put(url).set('X-Requested-With', 'test').send(body as object);
export const patch = (a: Agent, url: string, body: unknown = {}) => a.patch(url).set('X-Requested-With', 'test').send(body as object);
export const del = (a: Agent, url: string) => a.delete(url).set('X-Requested-With', 'test');

export async function playerWithPrices(a: Agent, prices: number[], extra: Record<string, unknown> = {}) {
  const p = await post(a, '/api/market/players', { name: `Jugador ${Math.random().toString(36).slice(2, 7)}`, rating: 88, position: 'ST', nation: 'España', club: 'Club', league: 'LaLiga', ...extra });
  if (p.status !== 201) throw new Error(JSON.stringify(p.body));
  const id = p.body.player.id as string;
  const base = Date.now() - prices.length * 3600_000;
  for (const [i, price] of prices.entries()) {
    const r = await post(a, `/api/market/players/${id}/observations`, { price, observedAt: new Date(base + i * 3600_000).toISOString() });
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  }
  return id;
}
