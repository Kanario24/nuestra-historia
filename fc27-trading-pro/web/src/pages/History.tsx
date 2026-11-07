import { useState } from 'react';
import { Link } from 'react-router-dom';
import { History as HistoryIcon, Download, Search } from 'lucide-react';
import { qs } from '../lib/api';
import { useApi } from '../lib/hooks';
import { coins, dateTime, pct, toneOf } from '../lib/format';
import type { Strategy, Trade } from '../lib/types';
import { Badge, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Select, Spinner, StatCard } from '../components/ui';
import { TRADE_STATUS } from './Dashboard';

interface Resp { trades: (Trade & { roiPct: number | null })[]; stats: { total: number; sold: number; netProfit: number; taxPaid: number; winRatePct: number; avgRoiPct: number; best: number; worst: number } }
const METHOD: Record<string, string> = { OFFICIAL_APP_MANUAL: 'App oficial', SIMULATION: 'Simulación', AUTHORIZED_API: 'API autorizada' };

export default function HistoryPage() {
  const [f, setF] = useState({ from: '', to: '', q: '', status: '', strategyId: '', simulated: 'false', sort: 'date', dir: 'desc' });
  const query = qs(f);
  const { data, error, loading, reload } = useApi<Resp>(`/trades/history${query}`);
  const strategies = useApi<{ strategies: Strategy[] }>('/engine/strategies');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const sortBy = (sort: string) => setF({ ...f, sort, dir: f.sort === sort && f.dir === 'desc' ? 'asc' : 'desc' });
  const arrow = (k: string) => (f.sort === k ? (f.dir === 'desc' ? ' ↓' : ' ↑') : '');

  return (
    <>
      <PageHeader icon={HistoryIcon} title="Historial de operaciones" subtitle="Todas tus operaciones con comisión, beneficio neto y método de ejecución."
        actions={<a href={`/api/trades/history/export.csv${query}`} download className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2 text-sm font-semibold text-slate-100 transition hover:bg-white/[0.1]"><Download className="h-4 w-4" />Exportar CSV</a>} />

      <Card className="mb-4 !p-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Field label="Buscar jugador"><div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><Input className="pl-9" value={f.q} onChange={set('q')} /></div></Field>
          <Field label="Desde"><Input type="date" value={f.from} onChange={set('from')} /></Field>
          <Field label="Hasta"><Input type="date" value={f.to} onChange={set('to')} /></Field>
          <Field label="Estado"><Select value={f.status} onChange={set('status')}><option value="">Todos</option>{Object.entries(TRADE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
          <Field label="Estrategia"><Select value={f.strategyId} onChange={set('strategyId')}><option value="">Todas</option>{strategies.data?.strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Tipo"><Select value={f.simulated} onChange={set('simulated')}><option value="false">Reales</option><option value="true">Simuladas</option><option value="">Todas</option></Select></Field>
        </div>
      </Card>

      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data ? <Spinner /> : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <StatCard label="Operaciones" value={data.stats.total} />
            <StatCard label="Vendidas" value={data.stats.sold} />
            <StatCard label="Beneficio neto" value={coins(data.stats.netProfit, { sign: true })} tone={toneOf(data.stats.netProfit)} />
            <StatCard label="Comisiones pagadas" value={coins(data.stats.taxPaid)} />
            <StatCard label="% rentables" value={data.stats.sold ? pct(data.stats.winRatePct, 0, false) : '—'} />
            <StatCard label="Rent. media" value={data.stats.sold ? pct(data.stats.avgRoiPct) : '—'} tone={toneOf(data.stats.avgRoiPct)} />
            <StatCard label="Mejor / peor" value={<span className="text-base">{coins(data.stats.best, { sign: true })} / {coins(data.stats.worst, { sign: true })}</span>} />
          </div>
          <Card className={`!p-0 ${loading ? 'opacity-70' : ''}`}>
            {data.trades.length === 0 ? <EmptyState icon={HistoryIcon} title="Sin operaciones para estos filtros" /> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[1200px]">
                <thead><tr className="border-b border-white/5">
                  <th className="th pl-5">Jugador</th><th className="th text-right">Compra</th><th className="th text-right">Venta</th><th className="th text-right">Comisión</th>
                  <th className="th cursor-pointer text-right hover:text-slate-300" onClick={() => sortBy('profit')}>Beneficio neto{arrow('profit')}</th>
                  <th className="th cursor-pointer text-right hover:text-slate-300" onClick={() => sortBy('roi')}>Rent.{arrow('roi')}</th>
                  <th className="th cursor-pointer hover:text-slate-300" onClick={() => sortBy('date')}>Fecha{arrow('date')}</th><th className="th">Estrategia</th><th className="th">Estado</th><th className="th pr-5">Ejecución</th>
                </tr></thead>
                <tbody>{data.trades.map((t) => (
                  <tr key={t.id} className="tr">
                    <td className="td pl-5"><Link to={`/market/${t.playerId}`} className="font-semibold text-slate-100 hover:underline">{t.player.name}</Link> <span className="text-xs text-slate-500">{t.player.rating}</span></td>
                    <td className="td num text-right">{coins(t.buyPrice, { compact: false })}</td>
                    <td className="td num text-right">{t.sellPrice ? coins(t.sellPrice, { compact: false }) : '—'}</td>
                    <td className="td num text-right text-slate-400">{t.tax !== null ? coins(t.tax, { compact: false }) : '—'}</td>
                    <td className={`td num text-right font-semibold ${toneOf(t.netProfit)}`}>{t.netProfit !== null ? coins(t.netProfit, { compact: false, sign: true }) : '—'}</td>
                    <td className={`td num text-right ${toneOf(t.roiPct)}`}>{t.roiPct !== null ? pct(t.roiPct) : '—'}</td>
                    <td className="td text-xs text-slate-400">{dateTime(t.boughtAt)}{t.soldAt && <><br />→ {dateTime(t.soldAt)}</>}</td>
                    <td className="td text-xs text-slate-400">{t.strategy?.name ?? 'Manual'}</td>
                    <td className="td"><Badge color={TRADE_STATUS[t.status].color}>{TRADE_STATUS[t.status].label}</Badge></td>
                    <td className="td pr-5 text-xs">{t.simulated ? <Badge color="amber">{METHOD[t.executionMethod]}</Badge> : METHOD[t.executionMethod] ?? t.executionMethod}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </Card>
        </>
      )}
    </>
  );
}
