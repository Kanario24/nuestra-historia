import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, BadgeDollarSign, Tag, XCircle, FlaskConical, Target } from 'lucide-react';
import { api } from '../lib/api';
import { useApi, useRealtimeReload } from '../lib/hooks';
import { useRealtime } from '../lib/realtime';
import { coins, date, pct, toneOf } from '../lib/format';
import type { Trade } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorBox, Modal, NumberInput, PageHeader, Select, Spinner, StatCard } from '../components/ui';
import { PlayerCard } from '../components/PlayerCard';
import { SellModal } from '../components/TradeModals';
import { TRADE_STATUS } from './Dashboard';

interface Summary { positions: number; costBasis: number; marketValue: number; netValue: number; unpriced: number }
interface Resp { trades: Trade[]; summary: Summary; simulatedSummary: Summary; balance: { balance: number } }

export default function Portfolio() {
  const [status, setStatus] = useState('open');
  const [sim, setSim] = useState('any');
  const { data, error, reload } = useApi<Resp>(`/trades/portfolio?status=${status}&simulated=${sim}`);
  useRealtimeReload(['notification'], reload);
  const { toast } = useRealtime();
  const [sell, setSell] = useState<{ t: Trade; mode: 'sell' | 'list' } | null>(null);
  const [cancel, setCancel] = useState<Trade | null>(null);
  const [target, setTarget] = useState<{ t: Trade; v: number } | null>(null);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const s = data.summary;
  const doCancel = async () => { if (!cancel) return; try { await api.post(`/trades/${cancel.id}/cancel`); reload(); } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); } setCancel(null); };
  const saveTarget = async () => { if (!target) return; await api.patch(`/trades/${target.t.id}/target`, { targetSellPrice: target.v || null }); setTarget(null); reload(); };

  return (
    <>
      <PageHeader icon={Briefcase} title="Portfolio" subtitle="Tu cartera de jugadores comprados, valorada con el último precio registrado." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Posiciones abiertas" value={s.positions} icon={Briefcase} />
        <StatCard label="Coste" value={coins(s.costBasis)} />
        <StatCard label="Valor de mercado" value={coins(s.marketValue)} hint={s.unpriced ? `${s.unpriced} sin precio (valorados a coste)` : undefined} />
        <StatCard label="Valor neto (tras comisión)" value={coins(s.netValue)} />
        <StatCard label="Resultado latente" value={coins(s.netValue - s.costBasis, { sign: true })} tone={toneOf(s.netValue - s.costBasis)} />
      </div>
      {data.simulatedSummary.positions > 0 && <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-300/80"><FlaskConical className="h-3.5 w-3.5" />Además tienes {data.simulatedSummary.positions} posiciones simuladas (valor neto {coins(data.simulatedSummary.netValue)}), excluidas de estos totales.</p>}

      <Card className="mt-4 !p-0">
        <div className="flex flex-wrap gap-2 p-4">
          <Select className="!w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">Abiertas</option><option value="BOUGHT">Comprado</option><option value="LISTED">Pendiente de venta</option><option value="SOLD">Vendido</option><option value="CANCELLED">Cancelada</option><option value="all">Todas</option></Select>
          <Select className="!w-auto" value={sim} onChange={(e) => setSim(e.target.value)}><option value="any">Reales y simuladas</option><option value="false">Sólo reales</option><option value="true">Sólo simuladas</option></Select>
        </div>
        {data.trades.length === 0 ? <EmptyState icon={Briefcase} title="Sin jugadores en cartera">Registra compras desde el Player Market o confirmando oportunidades del Trading Engine.</EmptyState> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[1050px]">
            <thead><tr className="border-y border-white/5"><th className="th pl-5">Jugador</th><th className="th text-right">Compra</th><th className="th text-right">Actual</th><th className="th text-right">Objetivo</th><th className="th text-right">Benef. potencial</th><th className="th text-right">Rent.</th><th className="th">Estado</th><th className="th">Adquirido</th><th className="th pr-5 text-right">Acciones</th></tr></thead>
            <tbody>{data.trades.map((t) => {
              const open = t.status === 'BOUGHT' || t.status === 'LISTED';
              const profit = t.status === 'SOLD' ? t.netProfit : t.potentialProfit;
              const roi = t.status === 'SOLD' && t.netProfit !== null ? (t.netProfit / t.buyPrice) * 100 : t.potentialRoiPct;
              return (
                <tr key={t.id} className="tr">
                  <td className="td pl-5"><Link to={`/market/${t.playerId}`} className="flex items-center gap-2.5"><PlayerCard player={t.player} size="sm" /><div><p className="font-semibold text-slate-100 hover:underline">{t.player.name}</p><p className="text-xs text-slate-500">{t.player.rating} · {t.strategy?.name ?? 'Manual'}</p></div></Link></td>
                  <td className="td num text-right">{coins(t.buyPrice, { compact: false })}</td>
                  <td className="td num text-right">{t.status === 'SOLD' ? <span className="text-slate-400">Vendido a {coins(t.sellPrice)}</span> : t.currentPrice !== null && t.currentPrice !== undefined ? coins(t.currentPrice, { compact: false }) : <span className="text-xs text-slate-600">Sin datos</span>}</td>
                  <td className="td num text-right">{open ? <button className="inline-flex items-center gap-1 rounded px-1 hover:bg-white/5" onClick={() => setTarget({ t, v: t.targetSellPrice ?? 0 })}><Target className="h-3 w-3 text-slate-500" />{t.targetSellPrice ? coins(t.targetSellPrice, { compact: false }) : 'Definir'}</button> : t.targetSellPrice ? coins(t.targetSellPrice) : '—'}</td>
                  <td className={`td num text-right font-semibold ${toneOf(profit)}`}>{profit !== null && profit !== undefined ? coins(profit, { sign: true }) : '—'}</td>
                  <td className={`td num text-right ${toneOf(roi)}`}>{roi !== null && roi !== undefined ? pct(roi) : '—'}</td>
                  <td className="td"><div className="flex gap-1">{t.simulated && <Badge color="amber">SIM</Badge>}<Badge color={TRADE_STATUS[t.status].color}>{TRADE_STATUS[t.status].label}</Badge></div></td>
                  <td className="td text-xs text-slate-400">{date(t.boughtAt)}</td>
                  <td className="td pr-5 text-right">{open && <div className="flex justify-end gap-1">
                    {t.status === 'BOUGHT' && <Button size="sm" variant="ghost" icon={Tag} onClick={() => setSell({ t, mode: 'list' })}>Listar</Button>}
                    <Button size="sm" variant="primary" icon={BadgeDollarSign} onClick={() => setSell({ t, mode: 'sell' })}>Vendido</Button>
                    <Button size="sm" variant="ghost" icon={XCircle} className="text-rose-300" onClick={() => setCancel(t)} aria-label="Cancelar operación" />
                  </div>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>

      <SellModal open={!!sell} trade={sell?.t ?? null} mode={sell?.mode ?? 'sell'} onClose={() => setSell(null)} onDone={reload} />
      <Modal open={!!cancel} onClose={() => setCancel(null)} title="Cancelar operación" footer={<><Button onClick={() => setCancel(null)}>Volver</Button><Button variant="danger" onClick={doCancel}>Cancelar operación</Button></>}>
        <p className="text-sm text-slate-300">Marca la compra de <b>{cancel?.player.name}</b> como cancelada (p. ej. registrada por error). Dejará de contar en tu cartera y saldo.</p>
        <p className="mt-2 text-xs text-slate-500">Esta acción queda registrada en el registro de actividad.</p>
      </Modal>
      <Modal open={!!target} onClose={() => setTarget(null)} title="Precio objetivo de venta" footer={<><Button onClick={() => setTarget(null)}>Cancelar</Button><Button variant="primary" onClick={saveTarget}>Guardar</Button></>}>
        {target && <NumberInput value={target.v} onChange={(v) => setTarget({ ...target, v: Math.round(v) })} step={50} />}
        <p className="mt-2 text-xs text-slate-500">Recibirás una notificación cuando registres un precio igual o superior.</p>
      </Modal>
    </>
  );
}
