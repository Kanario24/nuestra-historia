import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Plus, Pencil, Trash2, Save, Wallet, Power, PowerOff } from 'lucide-react';
import { availableCapital, netProfit } from '@fc27/shared';
import { api } from '../lib/api';
import { useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useRealtime } from '../lib/realtime';
import { coins, toneOf } from '../lib/format';
import type { Player, PlayerRow, Strategy } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Modal, Notice, NumberInput, PageHeader, Select, Spinner, Toggle } from '../components/ui';
import { PlayerCard } from '../components/PlayerCard';

interface Plan {
  id: string; playerId: string; player: Player; strategyId: string | null; strategy: { id: string; name: string } | null;
  maxBuyPrice: number; targetSellPrice: number; maxUnits: number; budget: number; minProfit: number; tracking: boolean; active: boolean;
  currentPrice: number | null; expectedProfit: number; invested: number; units: number;
}
interface Budget {
  limits: { totalBudget: number; dailyPurchaseLimit: number; reservedCapital: number; maxPerOperation: number; maxConcurrentOps: number; maxPerPlayer: number };
  state: { coinBalance: number; investedOpen: number; openOps: number; purchasesToday: number };
  available: number; plansCommitted: number; simulationMode: boolean;
}

export default function Purchases() {
  const plans = useApi<{ plans: Plan[] }>('/purchases/plans');
  const [edit, setEdit] = useState<Plan | 'new' | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { toast } = useRealtime();

  const bulk = async (active: boolean) => {
    const r = await api.post<{ updated: number }>('/purchases/plans/bulk-toggle', { ids: [...selected], active });
    toast({ title: `${r.updated} planes ${active ? 'activados' : 'desactivados'}`, severity: 'success' });
    setSelected(new Set()); plans.reload();
  };
  const patch = async (p: Plan, body: Partial<Plan>) => {
    try { await api.put(`/purchases/plans/${p.id}`, body); plans.reload(); } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); }
  };
  const remove = async (p: Plan) => { await api.del(`/purchases/plans/${p.id}`); plans.reload(); };
  const list = plans.data?.plans ?? [];
  const allSel = list.length > 0 && selected.size === list.length;

  return (
    <>
      <PageHeader icon={ShoppingCart} title="Advanced Purchase Manager" subtitle="Configura individualmente las compras de cada jugador dentro de un presupuesto general estricto."
        actions={<Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>Añadir jugador</Button>} />
      <BudgetPanel />

      <Card className="mt-4 !p-0" >
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
          <div><h2 className="text-sm font-semibold text-white">Configuración por jugador</h2><p className="text-xs text-slate-500">{list.length} planes · {list.filter((p) => p.active).length} activos</p></div>
          {selected.size > 0 && <div className="flex gap-2"><Button size="sm" icon={Power} onClick={() => bulk(true)}>Activar ({selected.size})</Button><Button size="sm" icon={PowerOff} onClick={() => bulk(false)}>Desactivar ({selected.size})</Button></div>}
        </div>
        {plans.error && <div className="p-5"><ErrorBox error={plans.error} onRetry={plans.reload} /></div>}
        {!plans.data ? <Spinner /> : list.length === 0 ? (
          <EmptyState icon={ShoppingCart} title="Sin planes de compra" action={<Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>Añadir jugador</Button>}>Añade 20, 30 o más jugadores, cada uno con su precio máximo, objetivo, unidades y presupuesto.</EmptyState>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[1150px]">
              <thead><tr className="border-b border-white/5">
                <th className="th pl-5"><input type="checkbox" aria-label="Seleccionar todos" className="accent-emerald-500" checked={allSel} onChange={() => setSelected(allSel ? new Set() : new Set(list.map((p) => p.id)))} /></th>
                <th className="th">Jugador</th><th className="th text-right">Actual</th><th className="th text-right">Máx. compra</th><th className="th text-right">Objetivo</th><th className="th text-right">Benef. neto/u</th>
                <th className="th text-right">Unidades</th><th className="th text-right">Presupuesto</th><th className="th">Estrategia</th><th className="th">Seguimiento</th><th className="th">Activo</th><th className="th pr-5" />
              </tr></thead>
              <tbody>
                {list.map((p) => {
                  const inZone = p.currentPrice !== null && p.currentPrice <= p.maxBuyPrice;
                  return (
                    <tr key={p.id} className="tr">
                      <td className="td pl-5"><input type="checkbox" aria-label={`Seleccionar ${p.player.name}`} className="accent-emerald-500" checked={selected.has(p.id)} onChange={(e) => { const n = new Set(selected); if (e.target.checked) n.add(p.id); else n.delete(p.id); setSelected(n); }} /></td>
                      <td className="td"><Link to={`/market/${p.playerId}`} className="flex items-center gap-2.5"><PlayerCard player={p.player} size="sm" /><div><p className="font-semibold text-slate-100 hover:underline">{p.player.name}</p><p className="text-xs text-slate-500">{p.player.rating} · {p.player.position}</p></div></Link></td>
                      <td className="td num text-right">{p.currentPrice !== null ? <span className={inZone ? 'font-semibold text-emerald-400' : 'text-slate-300'}>{coins(p.currentPrice)}</span> : <span className="text-xs text-slate-600">Sin datos</span>}</td>
                      <td className="td num text-right text-slate-200">{coins(p.maxBuyPrice, { compact: false })}</td>
                      <td className="td num text-right text-slate-200">{coins(p.targetSellPrice, { compact: false })}</td>
                      <td className={`td num text-right font-semibold ${toneOf(p.expectedProfit)}`}>{coins(p.expectedProfit, { sign: true })}</td>
                      <td className="td num text-right text-slate-300">{p.units}/{p.maxUnits}</td>
                      <td className="td num text-right text-slate-300">{p.budget ? `${coins(p.invested)} / ${coins(p.budget)}` : 'General'}</td>
                      <td className="td text-xs text-slate-400">{p.strategy?.name ?? '—'}</td>
                      <td className="td"><Toggle checked={p.tracking} onChange={(v) => patch(p, { tracking: v })} /></td>
                      <td className="td"><Toggle checked={p.active} onChange={(v) => patch(p, { active: v })} /></td>
                      <td className="td pr-5 text-right"><button aria-label="Editar" className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white" onClick={() => setEdit(p)}><Pencil className="h-4 w-4" /></button><button aria-label="Eliminar" className="rounded p-1.5 text-slate-500 hover:bg-white/5 hover:text-rose-300" onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-white/5 px-5 py-3 text-xs text-slate-500">Activo = el motor lo evalúa y genera oportunidades. Seguimiento (con el plan inactivo) = te avisa cuando registras un precio en zona de compra. El sistema bloquea cualquier compra que supere los presupuestos.</p>
      </Card>
      {edit && <PlanModal open plan={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); plans.reload(); }} />}
    </>
  );
}

function BudgetPanel() {
  const { data, error, reload } = useApi<Budget>('/purchases/budget');
  const { toast } = useRealtime();
  const [l, setL] = useState<Budget['limits'] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setL(data.limits); }, [data]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data || !l) return <Spinner />;
  const dirty = JSON.stringify(l) !== JSON.stringify(data.limits);
  const preview = availableCapital({ ...l }, { ...data.state, investedInPlayer: 0, unitsInPlayer: 0 });
  const save = async () => {
    setBusy(true);
    try { await api.put('/purchases/budget', l); toast({ title: 'Presupuesto guardado', severity: 'success' }); reload(); } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); } finally { setBusy(false); }
  };
  const n = (k: keyof Budget['limits']) => (v: number) => setL({ ...l, [k]: Math.round(v) });
  return (
    <Card title={<span className="inline-flex items-center gap-2"><Wallet className="h-4 w-4 text-accent" />Presupuesto general {data.simulationMode && <Badge color="amber">Simulación</Badge>}</span>}
      subtitle="0 = sin límite" action={<Button variant="primary" icon={Save} onClick={save} loading={busy} disabled={!dirty}>Guardar</Button>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Field label="Presupuesto total"><NumberInput value={l.totalBudget} onChange={n('totalBudget')} step={1000} /></Field>
        <Field label="Límite compras/día"><NumberInput value={l.dailyPurchaseLimit} onChange={n('dailyPurchaseLimit')} step={1} /></Field>
        <Field label="Capital reservado"><NumberInput value={l.reservedCapital} onChange={n('reservedCapital')} step={1000} /></Field>
        <Field label="Máx. por operación"><NumberInput value={l.maxPerOperation} onChange={n('maxPerOperation')} step={1000} /></Field>
        <Field label="Op. simultáneas máx."><NumberInput value={l.maxConcurrentOps} onChange={n('maxConcurrentOps')} step={1} /></Field>
        <Field label="Inversión máx./jugador"><NumberInput value={l.maxPerPlayer} onChange={n('maxPerPlayer')} step={1000} /></Field>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ['Saldo', coins(data.state.coinBalance)], ['Invertido', coins(data.state.investedOpen)], ['Capital disponible', coins(preview)],
          ['Operaciones abiertas', `${data.state.openOps}${l.maxConcurrentOps ? ` / ${l.maxConcurrentOps}` : ''}`], ['Compras hoy', `${data.state.purchasesToday}${l.dailyPurchaseLimit ? ` / ${l.dailyPurchaseLimit}` : ''}`],
        ].map(([k, v]) => <div key={k} className="rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-slate-500">{k}</p><p className="num text-lg font-bold text-white">{v}</p></div>)}
      </div>
      {data.plansCommitted > preview && preview > 0 && <div className="mt-3"><Notice tone="warning">Los presupuestos de los planes activos ({coins(data.plansCommitted)}) superan el capital disponible. El sistema bloqueará las compras que excedan el límite.</Notice></div>}
    </Card>
  );
}

export function PlanModal({ open, onClose, onSaved, plan, presetPlayer, presetBuy, presetSell }: { open: boolean; onClose: () => void; onSaved: () => void; plan?: Plan; presetPlayer?: Player; presetBuy?: number; presetSell?: number }) {
  const { settings } = useAuth();
  const players = useApi<{ players: PlayerRow[] }>(open && !plan && !presetPlayer ? '/market/players?sort=name&dir=asc' : null);
  const strategies = useApi<{ strategies: Strategy[] }>(open ? '/engine/strategies' : null);
  const init = useMemo(() => plan ?? { playerId: presetPlayer?.id ?? '', strategyId: null as string | null, maxBuyPrice: presetBuy ?? 0, targetSellPrice: presetSell ?? 0, maxUnits: 1, budget: 0, minProfit: settings?.defaultMinProfit ?? 0, tracking: true, active: false }, [plan, presetPlayer, presetBuy, presetSell, settings]);
  const [f, setF] = useState(init);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setF(init); setErr(null); } }, [open, init]);
  const profit = netProfit(f.maxBuyPrice || 0, f.targetSellPrice || 0, settings?.taxRate);
  const save = async () => {
    setBusy(true); setErr(null);
    const body = { playerId: f.playerId, strategyId: f.strategyId || null, maxBuyPrice: f.maxBuyPrice, targetSellPrice: f.targetSellPrice, maxUnits: f.maxUnits, budget: f.budget, minProfit: f.minProfit, tracking: f.tracking, active: f.active };
    try { if (plan) await api.put(`/purchases/plans/${plan.id}`, body); else await api.post('/purchases/plans', body); onSaved(); onClose(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const n = (k: 'maxBuyPrice' | 'targetSellPrice' | 'maxUnits' | 'budget' | 'minProfit') => (v: number) => setF({ ...f, [k]: Math.round(v) });
  return (
    <Modal open={open} onClose={onClose} title={plan ? `Editar plan · ${plan.player.name}` : 'Nuevo plan de compra'}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save} loading={busy} disabled={!f.playerId}>Guardar</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Jugador" className="col-span-2">
          {plan || presetPlayer ? <p className="input">{plan?.player.name ?? presetPlayer?.name}</p> : (
            <Select value={f.playerId} onChange={(e) => setF({ ...f, playerId: e.target.value })}>
              <option value="">Selecciona…</option>
              {players.data?.players.filter((p) => !p.hasPlan).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.rating} {p.position}){p.stats ? ` · ${coins(p.stats.current)}` : ''}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Precio máximo de compra"><NumberInput value={f.maxBuyPrice} onChange={n('maxBuyPrice')} step={50} /></Field>
        <Field label="Precio objetivo de venta"><NumberInput value={f.targetSellPrice} onChange={n('targetSellPrice')} step={50} /></Field>
        <Field label="Cantidad máxima de unidades"><NumberInput value={f.maxUnits} onChange={n('maxUnits')} min={1} step={1} /></Field>
        <Field label="Presupuesto individual" hint="0 = usa sólo el general"><NumberInput value={f.budget} onChange={n('budget')} step={1000} /></Field>
        <Field label="Beneficio mínimo esperado"><NumberInput value={f.minProfit} onChange={n('minProfit')} step={50} /></Field>
        <Field label="Estrategia asociada"><Select value={f.strategyId ?? ''} onChange={(e) => setF({ ...f, strategyId: e.target.value || null })}><option value="">Ninguna</option>{strategies.data?.strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <div className="col-span-2 rounded-xl bg-white/[0.03] p-3 text-sm text-slate-400">Beneficio neto por unidad tras comisión: <span className={`num font-semibold ${toneOf(profit)}`}>{coins(profit, { compact: false, sign: true })}</span>{f.minProfit > profit && <span className="ml-2 text-amber-300">(inferior al mínimo)</span>}</div>
        <Toggle checked={f.tracking} onChange={(v) => setF({ ...f, tracking: v })} label="Seguimiento" description="Avisos de precio" />
        <Toggle checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Estrategia activa" description="El motor lo evalúa" />
      </div>
      {err && <p className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{err}</p>}
    </Modal>
  );
}
