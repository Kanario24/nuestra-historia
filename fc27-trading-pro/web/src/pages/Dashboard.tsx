import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Briefcase, CheckCircle2, Clock, Coins, Gauge, LayoutDashboard, PiggyBank, ShoppingBag, Target, TrendingUp, Trophy, Wallet, BarChart3, FlaskConical } from 'lucide-react';
import { useApi, useRealtimeReload } from '../lib/hooks';
import { coins, pct, toneOf, ago, CHART } from '../lib/format';
import type { Trade } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader, Spinner, StatCard, Tabs } from '../components/ui';
import { BuySellBars, CapitalChart, ChartFrame, Legend, MarketIndexChart, ProfitBars, StrategyBars } from '../components/charts';
import { PlayerCard } from '../components/PlayerCard';

interface Dash {
  simulated: boolean; hasData: boolean;
  kpis: Record<string, number>;
  series: { date: string; profit: number; buys: number; sells: number; capital: number }[];
  strategies: { name: string; profit: number; trades: number; wins: number }[];
  market: { date: string; index: number | null; players: number }[];
  recent: Trade[];
}

const STATUS: Record<string, { label: string; color: 'green' | 'blue' | 'amber' | 'gray' }> = {
  BOUGHT: { label: 'Comprado', color: 'blue' }, LISTED: { label: 'Pendiente de venta', color: 'amber' }, SOLD: { label: 'Vendido', color: 'green' }, CANCELLED: { label: 'Cancelada', color: 'gray' },
};
export { STATUS as TRADE_STATUS };

export default function Dashboard() {
  const [view, setView] = useState<'real' | 'sim'>('real');
  const [days, setDays] = useState(30);
  const { data, error, loading, reload } = useApi<Dash>(`/dashboard?simulated=${view === 'sim'}&days=${days}`);
  useRealtimeReload(['notification', 'safety'], reload);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const k = data.kpis;
  const marketHas = data.market.filter((m) => m.index !== null).length >= 2;

  return (
    <>
      <PageHeader icon={LayoutDashboard} title="Dashboard" subtitle="Resumen calculado exclusivamente con tus operaciones registradas y precios observados."
        actions={<>
          <Tabs value={view} onChange={setView} tabs={[{ value: 'real', label: 'Operaciones reales' }, { value: 'sim', label: <span className="inline-flex items-center gap-1"><FlaskConical className="h-3.5 w-3.5" />Simulación</span> }]} />
          <Tabs value={String(days) as '7' | '30' | '90'} onChange={(v) => setDays(Number(v))} tabs={[{ value: '7', label: '7d' }, { value: '30', label: '30d' }, { value: '90', label: '90d' }]} />
        </>} />

      {!data.hasData && (
        <Card className="mb-6">
          <EmptyState icon={BarChart3} title={view === 'sim' ? 'Aún no hay operaciones simuladas' : 'Aún no hay operaciones registradas'}
            action={<div className="flex flex-wrap justify-center gap-2"><Link to="/settings"><Button>Configurar capital</Button></Link><Link to="/market"><Button variant="primary">Ir al mercado</Button></Link></div>}>
            Las métricas aparecerán cuando registres tus compras y ventas (o confirmes oportunidades). No mostramos cifras inventadas.
          </EmptyState>
        </Card>
      )}

      <div className={`grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7 ${loading ? 'opacity-60' : ''}`}>
        <StatCard delay={0} label="Monedas disponibles" value={coins(k.coins)} icon={Coins} hint="Saldo calculado" />
        <StatCard delay={30} label="Capital inicial" value={coins(k.initialCapital)} icon={PiggyBank} />
        <StatCard delay={60} label="Capital invertido" value={coins(k.invested)} icon={Wallet} hint={`${k.pending} posiciones abiertas`} />
        <StatCard delay={90} label="Beneficio total" value={coins(k.totalProfit, { sign: true })} tone={toneOf(k.totalProfit)} icon={TrendingUp} />
        <StatCard delay={120} label="Beneficio hoy" value={coins(k.todayProfit, { sign: true })} tone={toneOf(k.todayProfit)} icon={Activity} />
        <StatCard delay={150} label="Beneficio semana" value={coins(k.weekProfit, { sign: true })} tone={toneOf(k.weekProfit)} icon={Activity} />
        <StatCard delay={180} label="Beneficio mes" value={coins(k.monthProfit, { sign: true })} tone={toneOf(k.monthProfit)} icon={Activity} />
        <StatCard delay={210} label="Operaciones" value={k.operations} icon={BarChart3} />
        <StatCard delay={240} label="Jugadores comprados" value={k.bought} icon={ShoppingBag} />
        <StatCard delay={270} label="Jugadores vendidos" value={k.sold} icon={CheckCircle2} />
        <StatCard delay={300} label="Op. pendientes" value={k.pending} icon={Clock} hint={k.pendingConfirmations ? `${k.pendingConfirmations} por confirmar` : undefined} />
        <StatCard delay={330} label="Op. completadas" value={k.completed} icon={Briefcase} />
        <StatCard delay={360} label="Rentabilidad media" value={k.completed ? pct(k.avgRoiPct) : '—'} tone={toneOf(k.avgRoiPct)} icon={Gauge} />
        <StatCard delay={390} label="% rentables" value={k.completed ? pct(k.winRatePct, 0, false) : '—'} icon={Trophy} />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Evolución del capital" subtitle="Capital inicial + beneficio realizado acumulado">
          <ChartFrame height={260} empty={!data.hasData && 'Sin operaciones en el periodo'}><CapitalChart data={data.series} /></ChartFrame>
        </Card>
        <Card title="Rendimiento de estrategias" subtitle="Beneficio neto de operaciones vendidas">
          <ChartFrame height={260} empty={!data.strategies.length && 'Aún no hay ventas completadas'}><StrategyBars data={data.strategies} /></ChartFrame>
        </Card>
        <Card title="Beneficios diarios" subtitle="Neto tras comisión">
          <ChartFrame empty={!data.hasData && 'Sin datos'}><ProfitBars data={data.series} /></ChartFrame>
        </Card>
        <Card title="Compras y ventas">
          {data.hasData && <Legend items={[{ label: 'Compras', color: CHART.s1 }, { label: 'Ventas', color: CHART.s2 }]} />}
          <ChartFrame height={216} empty={!data.hasData && 'Sin datos'}><BuySellBars data={data.series} /></ChartFrame>
        </Card>
        <Card title="Evolución del mercado" subtitle="Índice medio de precios observados (base 100 = primer día con datos)">
          <ChartFrame empty={!marketHas && <span>Se necesitan precios registrados en al menos 2 días distintos (<Link to="/market" className="text-accent">Player Market</Link>)</span>}><MarketIndexChart data={data.market} /></ChartFrame>
        </Card>
      </div>

      <Card className="mt-4" title="Actividad reciente" action={<Link to="/history" className="text-xs font-semibold text-accent hover:underline">Ver historial</Link>}>
        {data.recent.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Sin operaciones.</p> : (
          <ul className="divide-y divide-white/5">
            {data.recent.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <PlayerCard player={t.player} size="sm" />
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-200">{t.player.name}</p><p className="text-xs text-slate-500">Compra {coins(t.buyPrice)}{t.sellPrice ? ` · Venta ${coins(t.sellPrice)}` : ''} · {ago(t.soldAt ?? t.boughtAt)}</p></div>
                {t.netProfit !== null && <span className={`num text-sm font-semibold ${toneOf(t.netProfit)}`}>{coins(t.netProfit, { sign: true })}</span>}
                <Badge color={STATUS[t.status].color}>{STATUS[t.status].label}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {k.openOpportunities > 0 && (
        <Link to="/engine" className="mt-4 flex items-center gap-3 rounded-2xl border border-accent/25 bg-accent/5 p-4 text-sm text-slate-200 transition hover:bg-accent/10">
          <Target className="h-5 w-5 text-accent" /> Tienes <b>{k.openOpportunities}</b> oportunidades abiertas en el Trading Engine.
        </Link>
      )}
    </>
  );
}
