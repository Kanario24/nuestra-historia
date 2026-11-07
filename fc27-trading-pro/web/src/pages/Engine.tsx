import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Cpu, Play, Plus, Pencil, Trash2, Check, X, Zap, Ban, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { netProfit } from '@fc27/shared';
import { api } from '../lib/api';
import { useApi, useRealtimeReload } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useRealtime } from '../lib/realtime';
import { coins, pct, toneOf, ago } from '../lib/format';
import type { Opportunity, PlayerRow, Strategy } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, Notice, NumberInput, PageHeader, Select, Spinner, Tabs, Toggle } from '../components/ui';
import { PlayerCard } from '../components/PlayerCard';
import { ModeSelector } from '../components/ModeSelector';

const OPP_STATUS: Record<string, { label: string; color: 'green' | 'amber' | 'red' | 'gray' | 'blue' }> = {
  DETECTED: { label: 'Detectada', color: 'blue' }, AWAITING_CONFIRMATION: { label: 'Pendiente de confirmación', color: 'amber' }, BLOCKED: { label: 'Bloqueada', color: 'red' },
  CONFIRMED: { label: 'Confirmada', color: 'green' }, DISMISSED: { label: 'Descartada', color: 'gray' }, EXPIRED: { label: 'Caducada', color: 'gray' },
};

export default function Engine() {
  const [tab, setTab] = useState<'opps' | 'strategies'>('opps');
  return (
    <>
      <PageHeader icon={Cpu} title="Trading Engine" subtitle="Detecta oportunidades. Una oportunidad nunca es una compra: la ejecución ocurre en los canales oficiales de EA." />
      <ModeSelector />
      <div className="mt-6"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'opps', label: 'Oportunidades' }, { value: 'strategies', label: 'Estrategias' }]} /></div>
      {tab === 'opps' ? <Opportunities /> : <Strategies />}
    </>
  );
}

function Opportunities() {
  const [status, setStatus] = useState('open');
  const { data, error, reload } = useApi<{ opportunities: Opportunity[] }>(`/engine/opportunities?status=${status}`);
  useRealtimeReload(['notification', 'safety'], reload);
  const { settings } = useAuth();
  const { toast } = useRealtime();
  const [running, setRunning] = useState(false);
  const [confirm, setConfirm] = useState<Opportunity | null>(null);

  const run = async () => {
    setRunning(true);
    try {
      const r = await api.post<{ result: { evaluations: number; created: number; expired: number; blocked: number; noData: number } }>('/engine/run');
      toast({ title: 'Análisis completado', body: `${r.result.evaluations} evaluaciones · ${r.result.created} nuevas · ${r.result.blocked} bloqueadas · ${r.result.expired} caducadas${r.result.noData ? ` · ${r.result.noData} sin datos` : ''}`, severity: 'info' });
      reload();
    } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); } finally { setRunning(false); }
  };
  const dismiss = async (o: Opportunity) => { await api.post(`/engine/opportunities/${o.id}/dismiss`); reload(); };
  // Sin «confirmación previa» y en simulación se registra con un clic; con operaciones reales siempre se pide declaración.
  const quickOrConfirm = async (o: Opportunity) => {
    if (settings?.simulationMode && !settings.requireConfirmation) {
      try { await api.post(`/engine/opportunities/${o.id}/confirm`, {}); toast({ title: 'Operación simulada registrada', severity: 'success' }); reload(); }
      catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); }
    } else setConfirm(o);
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={Play} onClick={run} loading={running} disabled={settings?.emergencyStop}>Ejecutar análisis ahora</Button>
        <Select className="!w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">Abiertas</option><option value="AWAITING_CONFIRMATION">Pendientes de confirmación</option><option value="BLOCKED">Bloqueadas</option><option value="CONFIRMED">Confirmadas</option><option value="DISMISSED">Descartadas</option><option value="EXPIRED">Caducadas</option><option value="all">Todas</option>
        </Select>
        <Link to="/sessions" className="text-sm text-accent hover:underline">o programa sesiones de análisis →</Link>
      </div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data ? <Spinner /> : data.opportunities.length === 0 ? (
        <Card><EmptyState icon={Zap} title="No hay oportunidades">Activa estrategias o planes de compra, registra precios y ejecuta el análisis.</EmptyState></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.opportunities.map((o) => {
            const st = OPP_STATUS[o.status];
            const open = o.status === 'DETECTED' || o.status === 'AWAITING_CONFIRMATION';
            return (
              <Card key={o.id} className="!p-4 transition hover:border-white/15">
                <div className="flex items-start gap-3">
                  <PlayerCard player={o.player} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/market/${o.player.id}`} className="font-semibold text-white hover:underline">{o.player.name}</Link>
                      <Badge color={o.side === 'BUY' ? 'green' : 'blue'}>{o.side === 'BUY' ? <><ArrowDownRight className="h-3 w-3" />COMPRA</> : <><ArrowUpRight className="h-3 w-3" />VENTA</>}</Badge>
                      <Badge color={st.color}>{st.label}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{o.strategy?.name ?? (o.purchasePlanId ? 'Plan de compra' : '—')} · {o.reason} · {ago(o.detectedAt)}</p>
                    <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
                      <div><p className="text-slate-500">{o.side === 'BUY' ? 'Comprar a' : 'Vender a'}</p><p className="num font-semibold text-slate-100">{coins(o.price, { compact: false })}</p></div>
                      <div><p className="text-slate-500">Objetivo</p><p className="num font-semibold text-slate-100">{coins(o.targetSellPrice, { compact: false })}</p></div>
                      <div><p className="text-slate-500">Neto est.</p><p className={`num font-semibold ${toneOf(o.netProfit)}`}>{coins(o.netProfit, { sign: true })}</p></div>
                      <div><p className="text-slate-500">Rent.</p><p className={`num font-semibold ${toneOf(o.roiPct)}`}>{pct(o.roiPct)}</p></div>
                    </div>
                    {o.blockedReason && <p className="mt-2 flex gap-1.5 rounded-lg bg-rose-500/5 p-2 text-xs text-rose-300"><Ban className="h-3.5 w-3.5 shrink-0" />{o.blockedReason}</p>}
                  </div>
                </div>
                {open && (
                  <div className="mt-3 flex justify-end gap-2 border-t border-white/5 pt-3">
                    <Button size="sm" variant="ghost" icon={X} onClick={() => dismiss(o)}>Descartar</Button>
                    <Button size="sm" variant="primary" icon={Check} onClick={() => quickOrConfirm(o)}>{o.side === 'BUY' ? 'Confirmar compra' : 'Confirmar venta'}</Button>
                  </div>
                )}
                {o.status === 'BLOCKED' && <div className="mt-3 flex justify-end border-t border-white/5 pt-3"><Button size="sm" variant="ghost" icon={X} onClick={() => dismiss(o)}>Descartar</Button></div>}
              </Card>
            );
          })}
        </div>
      )}
      <ConfirmOpportunity opp={confirm} onClose={() => setConfirm(null)} onDone={reload} />
    </>
  );
}

function ConfirmOpportunity({ opp, onClose, onDone }: { opp: Opportunity | null; onClose: () => void; onDone: () => void }) {
  const { settings } = useAuth();
  const { toast } = useRealtime();
  const [price, setPrice] = useState(0);
  const [executed, setExecuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  if (opp && opp.id !== lastId) { setLastId(opp.id); setPrice(opp.price); setExecuted(false); setErr(null); }
  if (!opp) return null;
  const sim = settings?.simulationMode;
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      await api.post(`/engine/opportunities/${opp.id}/confirm`, { price, executedInOfficialApp: executed });
      toast({ title: sim ? 'Operación simulada registrada' : 'Operación registrada', severity: 'success' });
      onDone(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const profit = opp.side === 'BUY' ? netProfit(price, opp.targetSellPrice, settings?.taxRate) : null;
  return (
    <Modal open onClose={onClose} title={`Confirmar ${opp.side === 'BUY' ? 'compra' : 'venta'} · ${opp.player.name}`}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" icon={Check} loading={busy} onClick={go} disabled={!sim && !executed}>{sim ? 'Registrar simulación' : 'Confirmar'}</Button></>}>
      <div className="space-y-4">
        {sim ? <Notice tone="warning">Modo simulación activo: se registrará como operación simulada (no afecta a tu saldo real).</Notice>
          : <Notice tone="info">Esta plataforma no ejecuta operaciones en EA. {opp.side === 'BUY' ? 'Compra' : 'Vende'} el jugador en el juego o en la Web/Companion App oficial y confirma aquí el precio real.</Notice>}
        <Field label={`Precio real de ${opp.side === 'BUY' ? 'compra' : 'venta'}`}><NumberInput value={price} onChange={setPrice} step={50} /></Field>
        {profit !== null && <p className="text-sm text-slate-400">Beneficio neto estimado al objetivo ({coins(opp.targetSellPrice, { compact: false })}): <span className={`num font-semibold ${toneOf(profit)}`}>{coins(profit, { compact: false, sign: true })}</span></p>}
        {!sim && <Toggle checked={executed} onChange={setExecuted} label={`He ${opp.side === 'BUY' ? 'comprado' : 'vendido'} este jugador en la app oficial de EA`} />}
        {err && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{err}</p>}
      </div>
    </Modal>
  );
}

const TYPE_PARAMS: Record<string, ('discountPct' | 'minVolatilityPct' | 'bandK' | 'rangeMin' | 'rangeMax' | 'minRoiPct')[]> = {
  BELOW_AVERAGE: ['discountPct'], FLUCTUATION: ['minVolatilityPct', 'bandK'], PRICE_RANGE: ['rangeMin', 'rangeMax'], MARKET_OPPORTUNITY: ['minRoiPct'],
};
const PARAM_LABEL = { discountPct: 'Descuento sobre media (%)', minVolatilityPct: 'Volatilidad mínima (%)', bandK: 'Desviaciones bajo la media (k)', rangeMin: 'Rango: precio mínimo', rangeMax: 'Rango: precio máximo', minRoiPct: 'Rentabilidad mínima (%)' };
const PARAM_DEFAULT = { discountPct: 10, minVolatilityPct: 5, bandK: 1, rangeMin: 0, rangeMax: 0, minRoiPct: 5 };

function Strategies() {
  const { data, error, reload } = useApi<{ strategies: Strategy[] }>('/engine/strategies');
  const types = useApi<{ types: { type: string; label: string; description: string }[] }>('/engine/strategy-types');
  const [edit, setEdit] = useState<Partial<Strategy> | null>(null);
  const { toast } = useRealtime();
  const label = (t: string) => types.data?.types.find((x) => x.type === t)?.label ?? t;
  const toggle = async (s: Strategy) => { await api.put(`/engine/strategies/${s.id}`, { active: !s.active }); reload(); };
  const remove = async (s: Strategy) => { await api.del(`/engine/strategies/${s.id}`); toast({ title: 'Estrategia eliminada', severity: 'info' }); reload(); };
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  return (
    <>
      <div className="mb-4"><Button variant="primary" icon={Plus} onClick={() => setEdit({ type: 'BUY_LOW_SELL_HIGH', priority: 5, params: {} })}>Nueva estrategia</Button></div>
      {data.strategies.length === 0 ? (
        <Card><EmptyState icon={Cpu} title="Sin estrategias">Crea estrategias para que el motor detecte oportunidades. Tipos disponibles: {types.data?.types.map((t) => t.label).join(', ')}.</EmptyState></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {data.strategies.map((s) => (
            <Card key={s.id} className="!p-4">
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-semibold text-white">{s.name}</p><p className="text-xs text-slate-500">{label(s.type)} · Prioridad {s.priority}</p></div>
                <Toggle checked={s.active} onChange={() => toggle(s)} />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div><p className="text-slate-500">Máx. compra</p><p className="num text-slate-200">{s.maxBuyPrice ? coins(s.maxBuyPrice) : 'Sin límite'}</p></div>
                <div><p className="text-slate-500">Objetivo</p><p className="num text-slate-200">{s.targetSellPrice ? coins(s.targetSellPrice) : 'Auto'}</p></div>
                <div><p className="text-slate-500">Benef. mín.</p><p className="num text-slate-200">{coins(s.minProfit)}</p></div>
                <div><p className="text-slate-500">Capital</p><p className="num text-slate-200">{s.capital ? coins(s.capital) : 'Sin límite'}</p></div>
                <div><p className="text-slate-500">Unidades máx.</p><p className="num text-slate-200">{s.maxUnits || 'Sin límite'}</p></div>
                <div><p className="text-slate-500">Jugadores</p><p className="num text-slate-200">{s.params.playerIds?.length || (s.type === 'WATCHLIST' ? 'Favoritos' : 'Todos')}</p></div>
              </div>
              {s.performance && <p className="mt-3 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-xs text-slate-400">Vendidas {s.performance.sold} · Beneficio <span className={toneOf(s.performance.profit)}>{coins(s.performance.profit, { sign: true })}</span> · Abiertas {s.performance.openUnits} ({coins(s.performance.invested)})</p>}
              <div className="mt-3 flex justify-end gap-1"><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(s)}>Editar</Button><Button size="sm" variant="ghost" icon={Trash2} className="text-rose-300" onClick={() => remove(s)}>Eliminar</Button></div>
            </Card>
          ))}
        </div>
      )}
      {edit && <StrategyModal initial={edit} types={types.data?.types ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </>
  );
}

function StrategyModal({ initial, types, onClose, onSaved }: { initial: Partial<Strategy>; types: { type: string; label: string; description: string }[]; onClose: () => void; onSaved: () => void }) {
  const { settings } = useAuth();
  const [s, setS] = useState({ name: '', type: 'BUY_LOW_SELL_HIGH', maxBuyPrice: 0, targetSellPrice: 0, minProfit: settings?.defaultMinProfit ?? 0, capital: 0, maxUnits: 0, priority: 5, active: false, ...initial, params: { ...(initial.params ?? {}) } } as Strategy);
  const players = useApi<{ players: PlayerRow[] }>('/market/players?sort=name&dir=asc');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const num = (k: keyof Strategy) => (n: number) => setS({ ...s, [k]: Math.round(n) });
  const save = async () => {
    setBusy(true); setErr(null);
    const params: Strategy['params'] = {};
    for (const k of TYPE_PARAMS[s.type] ?? []) params[k] = s.params[k] ?? PARAM_DEFAULT[k];
    if (s.params.playerIds?.length) params.playerIds = s.params.playerIds;
    const body = { name: s.name, type: s.type, maxBuyPrice: s.maxBuyPrice, targetSellPrice: s.targetSellPrice, minProfit: s.minProfit, capital: s.capital, maxUnits: s.maxUnits, priority: s.priority, active: s.active, params };
    try { if (s.id) await api.put(`/engine/strategies/${s.id}`, body); else await api.post('/engine/strategies', body); onSaved(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const info = types.find((t) => t.type === s.type);
  const selected = new Set(s.params.playerIds ?? []);
  return (
    <Modal open onClose={onClose} wide title={s.id ? 'Editar estrategia' : 'Nueva estrategia'}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save} loading={busy} disabled={!s.name}>Guardar</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre"><Input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} /></Field>
        <Field label="Tipo"><Select value={s.type} onChange={(e) => setS({ ...s, type: e.target.value })}>{types.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}</Select></Field>
        {info && <p className="text-xs text-slate-400 sm:col-span-2">{info.description}</p>}
        <Field label="Precio máximo de compra" hint="0 = sin límite"><NumberInput value={s.maxBuyPrice} onChange={num('maxBuyPrice')} step={50} /></Field>
        <Field label="Precio objetivo de venta" hint="0 = calculado automáticamente"><NumberInput value={s.targetSellPrice} onChange={num('targetSellPrice')} step={50} /></Field>
        <Field label="Beneficio mínimo (neto)"><NumberInput value={s.minProfit} onChange={num('minProfit')} step={50} /></Field>
        <Field label="Capital disponible para la estrategia" hint="0 = sin límite propio"><NumberInput value={s.capital} onChange={num('capital')} step={1000} /></Field>
        <Field label="Número máximo de unidades" hint="0 = sin límite"><NumberInput value={s.maxUnits} onChange={num('maxUnits')} step={1} /></Field>
        <Field label="Prioridad (1 = máxima)"><NumberInput value={s.priority} onChange={(n) => setS({ ...s, priority: Math.min(10, Math.max(1, Math.round(n))) })} min={1} max={10} step={1} /></Field>
        {(TYPE_PARAMS[s.type] ?? []).map((k) => (
          <Field key={k} label={PARAM_LABEL[k]}><NumberInput value={s.params[k] ?? PARAM_DEFAULT[k]} onChange={(n) => setS({ ...s, params: { ...s.params, [k]: n } })} /></Field>
        ))}
        {s.type !== 'PROFIT_TARGET' && (
          <div className="sm:col-span-2">
            <span className="label">Jugadores ({selected.size || (s.type === 'WATCHLIST' ? 'todos los favoritos' : 'todos')})</span>
            <div className="max-h-40 overflow-y-auto rounded-xl border border-white/10 bg-ink-800 p-2">
              {players.data?.players.length ? players.data.players.map((p) => (
                <label key={p.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm text-slate-300 hover:bg-white/5">
                  <input type="checkbox" className="accent-emerald-500" checked={selected.has(p.id)} onChange={(e) => {
                    const n = new Set(selected); if (e.target.checked) n.add(p.id); else n.delete(p.id);
                    setS({ ...s, params: { ...s.params, playerIds: [...n] } });
                  }} />{p.name} <span className="text-xs text-slate-500">{p.rating} {p.position}</span>
                </label>
              )) : <p className="p-2 text-xs text-slate-500">Sin jugadores en el catálogo.</p>}
            </div>
          </div>
        )}
        <div className="sm:col-span-2"><Toggle checked={s.active} onChange={(v) => setS({ ...s, active: v })} label="Estrategia activa" /></div>
      </div>
      <p className="mt-3 text-xs text-slate-500">El beneficio se calcula siempre neto de la comisión del mercado ({((settings?.taxRate ?? 0.05) * 100).toFixed(1)}%).</p>
      {err && <p className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{err}</p>}
    </Modal>
  );
}
