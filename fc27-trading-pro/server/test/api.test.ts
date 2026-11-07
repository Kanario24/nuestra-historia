import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app, del, newUser, patch, playerWithPrices, post, put } from './helpers';
import { setTimeScale } from '../src/modules/sessions/runner';

describe('auth & permisos', () => {
  it('primer usuario es admin, siguientes no; endpoints protegidos', async () => {
    const first = await newUser('Admin');
    expect(first.user.role).toBe('ADMIN');
    const second = await newUser('User');
    expect(second.user.role).toBe('USER');
    expect((await request(app).get('/api/dashboard')).status).toBe(401);
    expect((await second.agent.get('/api/admin/stats')).status).toBe(403);
    expect((await first.agent.get('/api/admin/stats')).status).toBe(200);
  });
  it('rechaza contraseñas débiles y credenciales incorrectas', async () => {
    const r = await request(app).post('/api/auth/register').set('X-Requested-With', 't').send({ email: 'weak@test.dev', name: 'W', password: 'abc' });
    expect(r.status).toBe(400);
    const l = await request(app).post('/api/auth/login').set('X-Requested-With', 't').send({ email: 'nobody@test.dev', password: 'x' });
    expect(l.status).toBe(401);
  });
  it('exige cabecera anti-CSRF en mutaciones', async () => {
    const { agent } = await newUser();
    expect((await agent.post('/api/engine/run').send({})).status).toBe(403);
  });
});

describe('integración EA', () => {
  it('no simula conexiones: los proveedores no autorizados devuelven 503 y quedan registrados', async () => {
    const { agent } = await newUser();
    const st = await agent.get('/api/ea/status');
    expect(st.body.trading.allowed).toBe(false);
    expect(st.body.providers.every((p: { available: boolean }) => !p.available)).toBe(true);
    const c = await post(agent, '/api/ea/connect/ea-fc-community-api');
    expect(c.status).toBe(503);
    expect((await put(agent, '/api/ea/platform', { platform: 'XBOX' })).status).toBe(200);
    const imp = await post(agent, '/api/ea/club/import', { csv: 'name,rating,position,league\nJugador A,85,CB,Premier League\n,90,ST,\n' });
    expect(imp.body.imported).toBe(1);
    expect(imp.body.errors.length).toBe(1);
    const after = await agent.get('/api/ea/status');
    expect(after.body.club.players).toBe(1);
    expect(after.body.events.map((e: { action: string }) => e.action)).toEqual(expect.arrayContaining(['CONNECT_ATTEMPT', 'PLATFORM_SET', 'CLUB_IMPORT']));
  });
  it('modo automático bloqueado sin integración autorizada', async () => {
    const { agent } = await newUser();
    const r = await put(agent, '/api/safety/mode', { operationMode: 'AUTOMATIC' });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/no disponible/);
  });
});

describe('mercado', () => {
  it('sin datos no hay recomendaciones; con datos sí', async () => {
    const { agent } = await newUser();
    const id = await playerWithPrices(agent, [20_000, 20_500]);
    let list = await agent.get('/api/market/players');
    expect(list.body.players[0].recommendation).toBeNull();
    await post(agent, `/api/market/players/${id}/observations`, { price: 19_750 });
    list = await agent.get('/api/market/players?minProfit=0');
    expect(list.body.players[0].recommendation.buy).toBeLessThan(list.body.players[0].recommendation.sell);
    const fav = await post(agent, `/api/market/players/${id}/favorite`);
    expect(fav.body.player.isFavorite).toBe(true);
    expect((await agent.get('/api/market/players?favorites=true')).body.players.length).toBe(1);
  });
  it('detecta anomalías de precio', async () => {
    const { agent } = await newUser();
    const id = await playerWithPrices(agent, [10_000, 10_100, 10_000]);
    await post(agent, `/api/market/players/${id}/observations`, { price: 30_000 });
    const n = await agent.get('/api/notifications?type=ANOMALY');
    expect(n.body.notifications.length).toBe(1);
  });
  it('importa precios por CSV', async () => {
    const { agent } = await newUser();
    await post(agent, '/api/market/players', { name: 'CSV Player', rating: 84, position: 'CM' });
    const r = await post(agent, '/api/market/import/prices', { csv: 'name,rating,price,date\nCSV Player,84,5000,2026-11-01\nCSV Player,84,5100,2026-11-02\nOtro,80,1000,\n' });
    expect(r.body.imported).toBe(2);
    expect(r.body.errors.length).toBe(1);
  });
});

describe('motor de trading, presupuesto y confirmación', () => {
  it('genera oportunidades (no compras), bloquea por presupuesto y confirma una sola vez', async () => {
    const { agent } = await newUser();
    await put(agent, '/api/settings', { initialCapital: 100_000 });
    const id = await playerWithPrices(agent, [20_000, 20_000, 21_000, 20_000, 17_000]);
    const s = await post(agent, '/api/engine/strategies', { name: 'BLSH', type: 'BUY_LOW_SELL_HIGH', maxBuyPrice: 18_000, targetSellPrice: 20_000, minProfit: 1_000, active: true });
    expect(s.status).toBe(201);
    const run = await post(agent, '/api/engine/run');
    expect(run.body.result.created).toBe(1);
    const opps = (await agent.get('/api/engine/opportunities')).body.opportunities;
    expect(opps[0].status).toBe('DETECTED');
    expect(opps[0].netProfit).toBe(2_000);
    // Ninguna operación creada por detectar
    expect((await agent.get('/api/trades/portfolio')).body.trades.length).toBe(0);

    // Presupuesto: máximo por operación inferior → bloqueada
    await put(agent, '/api/purchases/budget', { maxPerOperation: 10_000 });
    await post(agent, '/api/engine/run');
    const blocked = (await agent.get('/api/engine/opportunities')).body.opportunities[0];
    expect(blocked.status).toBe('BLOCKED');
    expect((await post(agent, `/api/engine/opportunities/${blocked.id}/confirm`)).status).toBe(409);

    await put(agent, '/api/purchases/budget', { maxPerOperation: 0 });
    await post(agent, '/api/engine/run');
    const ok = (await agent.get('/api/engine/opportunities')).body.opportunities[0];
    expect(ok.status).toBe('DETECTED');
    const c1 = await post(agent, `/api/engine/opportunities/${ok.id}/confirm`);
    expect(c1.status).toBe(200);
    expect(c1.body.trade.simulated).toBe(true);
    expect(c1.body.trade.executionMethod).toBe('SIMULATION');
    const c2 = await post(agent, `/api/engine/opportunities/${ok.id}/confirm`);
    expect(c2.status).toBe(409);
    expect(id).toBeTruthy();
  });

  it('modo semiautomático exige confirmación', async () => {
    const { agent } = await newUser();
    await put(agent, '/api/settings', { initialCapital: 100_000 });
    await put(agent, '/api/safety/mode', { operationMode: 'SEMI_AUTOMATIC' });
    await playerWithPrices(agent, [20_000, 20_000, 21_000, 20_000, 17_000]);
    await post(agent, '/api/engine/strategies', { name: 'MO', type: 'MARKET_OPPORTUNITY', params: { minRoiPct: 5 }, active: true });
    await post(agent, '/api/engine/run');
    const opp = (await agent.get('/api/engine/opportunities')).body.opportunities[0];
    expect(opp.status).toBe('AWAITING_CONFIRMATION');
    const n = await agent.get('/api/notifications?type=CONFIRMATION_REQUIRED');
    expect(n.body.notifications.length).toBe(1);
  });

  it('fuera de simulación exige declarar ejecución en la app oficial; protege duplicados y presupuesto', async () => {
    const { agent } = await newUser();
    await put(agent, '/api/settings', { initialCapital: 50_000, reservedCapital: 10_000 });
    await put(agent, '/api/safety/mode', { simulationMode: false });
    const id = await playerWithPrices(agent, [15_000, 15_250, 15_000]);
    expect((await post(agent, '/api/trades/buy', { playerId: id, price: 15_000 })).status).toBe(400);
    expect((await post(agent, '/api/trades/buy', { playerId: id, price: 15_100, executedInOfficialApp: true })).status).toBe(400); // precio fuera de escalón
    const b1 = await post(agent, '/api/trades/buy', { playerId: id, price: 15_000, targetSellPrice: 17_000, executedInOfficialApp: true });
    expect(b1.status).toBe(201);
    expect(b1.body.trade.executionMethod).toBe('OFFICIAL_APP_MANUAL');
    const dup = await post(agent, '/api/trades/buy', { playerId: id, price: 15_000, executedInOfficialApp: true });
    expect(dup.status).toBe(409);
    // saldo 35.000, reservado 10.000 → disponible 25.000
    const over = await post(agent, '/api/trades/buy', { playerId: id, price: 26_000, executedInOfficialApp: true });
    expect(over.status).toBe(422);
    expect(over.body.details.available).toBe(25_000);
    // Venta y beneficio neto con comisión
    const sell = await post(agent, `/api/trades/${b1.body.trade.id}/sell`, { price: 17_000, executedInOfficialApp: true });
    expect(sell.body.trade.tax).toBe(850);
    expect(sell.body.trade.netProfit).toBe(1_150);
    const dash = await agent.get('/api/dashboard');
    expect(dash.body.kpis.totalProfit).toBe(1_150);
    expect(dash.body.kpis.coins).toBe(51_150);
    expect(dash.body.kpis.winRatePct).toBe(100);
    const hist = await agent.get('/api/trades/history?sort=profit');
    expect(hist.body.stats.netProfit).toBe(1_150);
    const csv = await agent.get('/api/trades/history/export.csv');
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain('Beneficio neto');
    expect(csv.text).toContain('1150');
  });

  it('aviso de precio objetivo y señal de venta por objetivo', async () => {
    const { agent } = await newUser();
    await put(agent, '/api/settings', { initialCapital: 100_000 });
    const id = await playerWithPrices(agent, [10_000, 10_000, 10_000]);
    const b = await post(agent, '/api/trades/buy', { playerId: id, price: 10_000, targetSellPrice: 11_000 });
    expect(b.status).toBe(201);
    await post(agent, `/api/market/players/${id}/observations`, { price: 11_000 });
    expect((await agent.get('/api/notifications?type=TARGET_REACHED')).body.notifications.length).toBe(1);
    await post(agent, '/api/engine/strategies', { name: 'Objetivo', type: 'PROFIT_TARGET', active: true });
    await post(agent, '/api/engine/run');
    const opp = (await agent.get('/api/engine/opportunities')).body.opportunities.find((o: { side: string }) => o.side === 'SELL');
    expect(opp.price).toBe(11_000);
    const c = await post(agent, `/api/engine/opportunities/${opp.id}/confirm`);
    expect(c.body.trade.status).toBe('SOLD');
  });
});

describe('Advanced Purchase Manager', () => {
  it('valida planes, aplica límites por plan y genera oportunidades', async () => {
    const { agent } = await newUser();
    await put(agent, '/api/settings', { initialCapital: 100_000 });
    const id = await playerWithPrices(agent, [5_000, 5_100, 4_800]);
    expect((await post(agent, '/api/purchases/plans', { playerId: id, maxBuyPrice: 5_000, targetSellPrice: 5_100, minProfit: 500 })).status).toBe(400);
    const p = await post(agent, '/api/purchases/plans', { playerId: id, maxBuyPrice: 4_900, targetSellPrice: 5_600, minProfit: 300, maxUnits: 1, budget: 10_000, active: true });
    expect(p.status).toBe(201);
    expect((await post(agent, '/api/purchases/plans', { playerId: id, maxBuyPrice: 4_900, targetSellPrice: 5_600 })).status).toBe(409);
    await post(agent, '/api/engine/run');
    const opp = (await agent.get('/api/engine/opportunities')).body.opportunities[0];
    expect(opp.purchasePlanId).toBe(p.body.plan.id);
    await post(agent, `/api/engine/opportunities/${opp.id}/confirm`);
    // maxUnits=1 alcanzado → siguiente compra del plan bloqueada
    const again = await post(agent, '/api/trades/buy', { playerId: id, price: 4_800, purchasePlanId: p.body.plan.id, allowDuplicate: true });
    expect(again.status).toBe(422);
    const plans = await agent.get('/api/purchases/plans');
    expect(plans.body.plans[0].units).toBe(1);
    const budget = await agent.get('/api/purchases/budget');
    expect(budget.body.state.openOps).toBe(1);
  });
});

describe('seguridad', () => {
  it('STOP ALL detiene motor y bloquea operaciones', async () => {
    const { agent } = await newUser();
    await put(agent, '/api/settings', { initialCapital: 100_000 });
    const id = await playerWithPrices(agent, [5_000, 5_000, 5_000]);
    const r = await post(agent, '/api/safety/stop-all');
    expect(r.status).toBe(200);
    expect((await post(agent, '/api/engine/run')).status).toBe(409);
    expect((await post(agent, '/api/trades/buy', { playerId: id, price: 5_000 })).status).toBe(409);
    await post(agent, '/api/safety/resume');
    expect((await post(agent, '/api/engine/run')).status).toBe(200);
    const logs = await agent.get('/api/safety/activity?level=SECURITY');
    expect(logs.body.logs.some((l: { message: string }) => l.message.includes('STOP ALL'))).toBe(true);
  });
  it('aislamiento entre usuarios', async () => {
    const a = await newUser();
    const b = await newUser();
    const id = await playerWithPrices(a.agent, [5_000]);
    expect((await b.agent.get(`/api/market/players/${id}`)).status).toBe(404);
    expect((await del(b.agent, `/api/market/players/${id}`)).status).toBe(404);
  });
});

describe('Session Manager', () => {
  it('valida configuración, muestra resumen y ejecuta una sesión hasta completarla', async () => {
    const { agent } = await newUser();
    await put(agent, '/api/settings', { initialCapital: 100_000 });
    await playerWithPrices(agent, [20_000, 20_000, 21_000, 20_000, 17_000]);
    await post(agent, '/api/engine/strategies', { name: 'MO', type: 'MARKET_OPPORTUNITY', active: true });
    const bad = await post(agent, '/api/sessions/configs', { name: 'x', limitsEnabled: true, maxSessionMinutes: 10, queryIntervalMinSec: 5, queryIntervalMaxSec: 1, pauseEveryCycles: 2, pauseMinSec: 1, pauseMaxSec: 2, batchMinutes: 1, batchCount: 1, breakBetweenBatchesMin: 0, cycleIntervalMinSec: 10, cycleIntervalMaxSec: 20 });
    expect(bad.status).toBe(400);
    const cfg = await post(agent, '/api/sessions/configs', { name: 'Test', limitsEnabled: true, maxSessionMinutes: 5, queryIntervalMinSec: 1, queryIntervalMaxSec: 2, pauseEveryCycles: 2, pauseMinSec: 5, pauseMaxSec: 10, batchMinutes: 2, batchCount: 2, breakBetweenBatchesMin: 1, cycleIntervalMinSec: 10, cycleIntervalMaxSec: 20 });
    expect(cfg.status).toBe(201);
    const prev = await agent.get(`/api/sessions/configs/${cfg.body.config.id}/preview`);
    expect(prev.body.plan.batches).toBe(2);
    expect(prev.body.disclaimer).toMatch(/Ninguna configuración/);

    setTimeScale(0.0005); // 1 minuto simulado = 30 ms
    const start = await post(agent, '/api/sessions/start', { configId: cfg.body.config.id });
    expect(start.status).toBe(201);
    expect((await post(agent, '/api/sessions/start', { configId: cfg.body.config.id })).status).toBe(409);
    for (let i = 0; i < 100; i++) {
      const cur = await agent.get('/api/sessions/current');
      if (!cur.body.run) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    setTimeScale(1);
    const runs = await agent.get('/api/sessions/runs');
    expect(runs.body.runs[0].status).toBe('COMPLETED');
    expect(runs.body.runs[0].cycles).toBeGreaterThan(0);
    expect((await agent.get('/api/notifications?type=SESSION_ENDED')).body.notifications.length).toBe(1);
  });
  it('se detiene manualmente y por STOP ALL', async () => {
    const { agent } = await newUser();
    const cfgs = await agent.get('/api/sessions/configs');
    const id = cfgs.body.configs[0].id;
    expect((await post(agent, '/api/sessions/start', { configId: id })).status).toBe(201);
    expect((await post(agent, '/api/sessions/stop')).status).toBe(200);
    expect((await agent.get('/api/sessions/runs')).body.runs[0].status).toBe('STOPPED');
    expect((await post(agent, '/api/sessions/start', { configId: id })).status).toBe(201);
    await post(agent, '/api/safety/stop-all');
    const run = (await agent.get('/api/sessions/runs')).body.runs[0];
    expect(run.status).toBe('STOPPED');
    expect(run.endReason).toMatch(/STOP ALL/);
  });
  it('programa sesiones', async () => {
    const { agent } = await newUser();
    const id = (await agent.get('/api/sessions/configs')).body.configs[0].id;
    const s = await post(agent, '/api/sessions/scheduled', { configId: id, startAt: new Date(Date.now() + 3600_000).toISOString() });
    expect(s.status).toBe(201);
    expect((await del(agent, `/api/sessions/scheduled/${s.body.scheduled.id}`)).status).toBe(200);
  });
});

describe('admin', () => {
  it('gestiona usuarios y límites globales', async () => {
    const admin = await newUser('Admin2');
    // el primer usuario de la BD es el admin; promovemos a este vía el admin original no disponible aquí → usamos make-admin equivalente
    const { prisma } = await import('../src/db');
    await prisma.user.update({ where: { email: admin.email }, data: { role: 'ADMIN' } });
    const user = await newUser('Target');
    const r = await patch(admin.agent, `/api/admin/users/${user.user.id}`, { status: 'SUSPENDED' });
    expect(r.status).toBe(200);
    expect((await user.agent.get('/api/dashboard')).status).toBe(403);
    expect((await patch(admin.agent, `/api/admin/users/${admin.user.id}`, { role: 'USER' })).status).toBe(400);
    const lim = await put(admin.agent, '/api/admin/limits', { minCycleIntervalSec: 30 });
    expect(lim.body.limits.minCycleIntervalSec).toBe(30);
    const cfg = await post(admin.agent, '/api/sessions/configs', { name: 'Rápida', limitsEnabled: true, maxSessionMinutes: 10, queryIntervalMinSec: 1, queryIntervalMaxSec: 2, pauseEveryCycles: 0, pauseMinSec: 0, pauseMaxSec: 0, batchMinutes: 0, batchCount: 0, breakBetweenBatchesMin: 0, cycleIntervalMinSec: 10, cycleIntervalMaxSec: 20 });
    expect(cfg.status).toBe(400);
    await put(admin.agent, '/api/admin/limits', { minCycleIntervalSec: 10 });
    expect((await admin.agent.get('/api/admin/integrations')).body.providers.length).toBeGreaterThan(0);
  });
});
