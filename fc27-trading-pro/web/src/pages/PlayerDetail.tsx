import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, ShoppingCart, Star, Trash2, ClipboardList } from 'lucide-react';
import { MIN_OBSERVATIONS } from '@fc27/shared';
import { api } from '../lib/api';
import { useApi } from '../lib/hooks';
import { coins, dateTime, pct, toneOf } from '../lib/format';
import type { Player, PriceStats, Recommendation, Trade } from '../lib/types';
import { useRealtime } from '../lib/realtime';
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, NumberInput, Spinner } from '../components/ui';
import { PlayerCard } from '../components/PlayerCard';
import { PlayerForm } from '../components/PlayerForm';
import { PriceHistoryChart, ChartFrame } from '../components/charts';
import { BuyModal } from '../components/TradeModals';
import { PlanModal } from './Purchases';
import { TRADE_STATUS } from './Dashboard';

interface Detail {
  player: Player; platform: string; stats: PriceStats | null; recommendation: Recommendation | null;
  observations: { id: string; price: number; observedAt: string; source: string; platform: string }[];
  plan: { id: string } | null; trades: Trade[];
}

export default function PlayerDetail() {
  const { id } = useParams();
  const { data, error, reload } = useApi<Detail>(`/market/players/${id}`);
  const { toast } = useRealtime();
  const nav = useNavigate();
  const [price, setPrice] = useState(0);
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [buy, setBuy] = useState(false);
  const [plan, setPlan] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const { player: p, stats: s, recommendation: r } = data;

  const addObs = async () => {
    setBusy(true);
    try {
      await api.post(`/market/players/${p.id}/observations`, { price, ...(when ? { observedAt: new Date(when).toISOString() } : {}) });
      setPrice(0); setWhen(''); await reload();
      toast({ title: 'Precio registrado', severity: 'success' });
    } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); } finally { setBusy(false); }
  };
  const delObs = async (oid: string) => { await api.del(`/market/observations/${oid}`); reload(); };
  const delPlayer = async () => {
    try { await api.del(`/market/players/${p.id}`); nav('/market'); } catch (e) { toast({ title: 'No se puede eliminar', body: (e as Error).message, severity: 'error' }); setConfirmDel(false); }
  };

  const metrics = [
    ['Precio actual', s ? coins(s.current, { compact: false }) : '—'],
    ['Mínimo (30d)', s ? coins(s.min, { compact: false }) : '—'],
    ['Media (30d)', s ? coins(s.avg, { compact: false }) : '—'],
    ['Máximo (30d)', s ? coins(s.max, { compact: false }) : '—'],
    ['Variación', s && s.count > 1 ? pct(s.changePct) : '—'],
    ['Volatilidad', s && s.count > 1 ? pct(s.volatilityPct, 1, false) : '—'],
  ];

  return (
    <>
      <Link to="/market" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" />Player Market</Link>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:row-span-2">
          <div className="flex flex-col items-center text-center">
            <PlayerCard player={p} size="lg" />
            <h1 className="mt-4 text-xl font-bold text-white">{p.name}</h1>
            <p className="text-sm text-slate-400">{p.rating} · {p.position}{p.version ? ` · ${p.version}` : ''}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">{p.inClub && <Badge color="violet">En mi club ×{p.clubQty}</Badge>}{p.isFavorite && <Badge color="amber">Favorito</Badge>}<Badge>{data.platform}</Badge></div>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-slate-500">Nacionalidad</dt><dd className="text-right text-slate-200">{p.nation || '—'}</dd>
            <dt className="text-slate-500">Club</dt><dd className="text-right text-slate-200">{p.club || '—'}</dd>
            <dt className="text-slate-500">Liga</dt><dd className="text-right text-slate-200">{p.league || '—'}</dd>
          </dl>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button icon={Star} variant={p.isFavorite ? 'outline' : 'secondary'} onClick={async () => { await api.post(`/market/players/${p.id}/favorite`); reload(); }}>{p.isFavorite ? 'Favorito' : 'Seguir'}</Button>
            <Button icon={Pencil} onClick={() => setEdit(true)}>Editar</Button>
            <Button icon={ShoppingCart} variant="primary" onClick={() => setBuy(true)}>Registrar compra</Button>
            {data.plan ? <Link to="/purchases"><Button className="w-full" icon={ClipboardList}>Ver plan</Button></Link> : <Button icon={ClipboardList} onClick={() => setPlan(true)}>Crear plan</Button>}
            <Button icon={Trash2} variant="ghost" className="col-span-2 text-rose-300" onClick={() => setConfirmDel(true)}>Eliminar del catálogo</Button>
          </div>
        </Card>

        <Card className="xl:col-span-2" title="Evolución de precios" subtitle={s ? `${s.count} observaciones en 30 días` : 'Sin observaciones'}>
          <ChartFrame height={260} empty={data.observations.length < 2 && 'Registra al menos 2 precios para ver la evolución'}>
            <PriceHistoryChart data={[...data.observations].reverse()} buy={r?.buy} sell={r?.sell} />
          </ChartFrame>
          <div className="mt-4 grid grid-cols-3 gap-2 md:grid-cols-6">
            {metrics.map(([k, v]) => <div key={k} className="rounded-xl bg-white/[0.03] p-2.5"><p className="text-[10px] uppercase tracking-wider text-slate-500">{k}</p><p className="num mt-0.5 text-sm font-semibold text-slate-100">{v}</p></div>)}
          </div>
        </Card>

        <Card title="Recomendación" subtitle="Calculada con la mediana de tus observaciones">
          {r ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-emerald-500/5 p-3 ring-1 ring-emerald-500/15"><p className="text-xs text-slate-400">Compra recomendada</p><p className="num text-xl font-bold text-white">{coins(r.buy, { compact: false })}</p></div>
              <div className="rounded-xl bg-sky-500/5 p-3 ring-1 ring-sky-500/15"><p className="text-xs text-slate-400">Venta recomendada</p><p className="num text-xl font-bold text-white">{coins(r.sell, { compact: false })}</p></div>
              <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-slate-400">Beneficio neto est.</p><p className={`num text-lg font-bold ${toneOf(r.netProfit)}`}>{coins(r.netProfit, { compact: false, sign: true })}</p><p className="text-[10px] text-slate-500">tras comisión de {coins(r.tax, { compact: false })}</p></div>
              <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-slate-400">Rentabilidad</p><p className={`num text-lg font-bold ${toneOf(r.roiPct)}`}>{pct(r.roiPct)}</p></div>
            </div>
          ) : <p className="text-sm text-slate-500">Se necesitan al menos {MIN_OBSERVATIONS} observaciones de precio en los últimos 30 días ({s?.count ?? 0} registradas).</p>}
          <p className="mt-3 text-[11px] text-slate-500">Estimación basada en datos pasados. No garantiza el precio futuro.</p>
        </Card>

        <Card title="Registrar precio observado" subtitle="Precio de Compra Ya visto en el mercado oficial">
          <div className="space-y-3">
            <Field label="Precio"><NumberInput value={price} onChange={setPrice} step={50} /></Field>
            <Field label="Fecha y hora (opcional)" hint="Vacío = ahora"><Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
            <Button variant="primary" icon={Plus} className="w-full" onClick={addObs} loading={busy} disabled={price < 150}>Añadir observación</Button>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card title="Observaciones de precio">
          {data.observations.length === 0 ? <p className="text-sm text-slate-500">Sin observaciones.</p> : (
            <ul className="max-h-80 divide-y divide-white/5 overflow-y-auto">
              {data.observations.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="num font-semibold text-slate-100">{coins(o.price, { compact: false })}</span>
                  <span className="text-xs text-slate-500">{dateTime(o.observedAt)} · <Badge>{o.source}</Badge> · {o.platform}</span>
                  <button aria-label="Eliminar observación" className="rounded p-1 text-slate-600 hover:text-rose-300" onClick={() => delObs(o.id)}><Trash2 className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Operaciones con este jugador">
          {data.trades.length === 0 ? <p className="text-sm text-slate-500">Sin operaciones.</p> : (
            <ul className="divide-y divide-white/5">
              {data.trades.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="text-slate-300">{coins(t.buyPrice)} → {t.sellPrice ? coins(t.sellPrice) : '…'}</span>
                  <span className={`num ${toneOf(t.netProfit)}`}>{t.netProfit !== null ? coins(t.netProfit, { sign: true }) : ''}</span>
                  <span className="flex gap-1">{t.simulated && <Badge color="amber">SIM</Badge>}<Badge color={TRADE_STATUS[t.status].color}>{TRADE_STATUS[t.status].label}</Badge></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <PlayerForm open={edit} onClose={() => setEdit(false)} player={p} onSaved={() => reload()} />
      <BuyModal open={buy} onClose={() => setBuy(false)} player={p} defaultPrice={s?.current} defaultTarget={r?.sell} onDone={() => { reload(); toast({ title: 'Compra registrada', severity: 'success' }); }} />
      <PlanModal open={plan} onClose={() => setPlan(false)} presetPlayer={p} presetBuy={r?.buy} presetSell={r?.sell} onSaved={() => reload()} />
      <Modal open={confirmDel} onClose={() => setConfirmDel(false)} title="Eliminar jugador" footer={<><Button onClick={() => setConfirmDel(false)}>Cancelar</Button><Button variant="danger" onClick={delPlayer}>Eliminar</Button></>}>
        <p className="text-sm text-slate-300">Se eliminarán también sus observaciones de precio, planes y oportunidades. Las operaciones abiertas impiden el borrado.</p>
      </Modal>
    </>
  );
}
