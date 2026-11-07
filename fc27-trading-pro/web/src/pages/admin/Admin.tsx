import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { Shield, Users, ScrollText, Plug, SlidersHorizontal, Gauge, ArrowLeft, Search, Save, Lock } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { useRealtime } from '../../lib/realtime';
import { coins, dateTime } from '../../lib/format';
import { Badge, Button, Card, ErrorBox, Field, Input, NumberInput, PageHeader, Select, Spinner, StatCard, Toggle } from '../../components/ui';

const NAV = [
  { to: '/admin', label: 'Resumen', icon: Gauge, end: true },
  { to: '/admin/users', label: 'Usuarios y permisos', icon: Users },
  { to: '/admin/activity', label: 'Actividad y errores', icon: ScrollText },
  { to: '/admin/integrations', label: 'Integraciones', icon: Plug },
  { to: '/admin/limits', label: 'Límites generales', icon: SlidersHorizontal },
];

export default function Admin() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-violet-500/20 bg-ink-900/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2"><div className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500/15 ring-1 ring-violet-500/30"><Shield className="h-5 w-5 text-violet-300" /></div><div><p className="text-sm font-bold text-white">FC27 Trading Pro</p><p className="text-[10px] font-bold uppercase tracking-[0.25em] text-violet-300">Administración</p></div></div>
          <nav className="order-3 flex w-full gap-1 overflow-x-auto sm:order-none sm:ml-6 sm:w-auto">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${isActive ? 'bg-violet-500/15 text-violet-200' : 'text-slate-400 hover:text-slate-100'}`}><Icon className="h-4 w-4" />{label}</NavLink>
            ))}
          </nav>
          <Link to="/" className="ml-auto inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" />Volver al dashboard</Link>
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] animate-page-in px-4 py-6 sm:px-6">
        <Routes>
          <Route index element={<Overview />} />
          <Route path="users" element={<UsersAdmin />} />
          <Route path="activity" element={<ActivityAdmin />} />
          <Route path="integrations" element={<IntegrationsAdmin />} />
          <Route path="limits" element={<LimitsAdmin />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function Overview() {
  const { data, error, reload } = useApi<Record<string, number>>('/admin/stats');
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  return (
    <>
      <PageHeader icon={Gauge} title="Estadísticas globales" subtitle="Sólo operaciones reales (excluye simulaciones)." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Usuarios" value={data.users} /><StatCard label="Activos 24 h" value={data.active24h} /><StatCard label="Sesiones en curso" value={data.runningSessions} /><StatCard label="Errores 24 h" value={data.errors24h} tone={data.errors24h ? 'text-rose-400' : 'text-slate-50'} />
        <StatCard label="Operaciones" value={data.trades} /><StatCard label="Vendidas" value={data.sold} /><StatCard label="Beneficio neto total" value={coins(data.netProfit, { sign: true })} /><StatCard label="Oportunidades detectadas" value={data.opportunities} />
      </div>
    </>
  );
}

interface AdminUser { id: string; email: string; name: string; role: string; status: string; createdAt: string; lastLoginAt: string | null; _count: { trades: number; players: number; strategies: number } }
function UsersAdmin() {
  const [q, setQ] = useState('');
  const { data, error, reload } = useApi<{ users: AdminUser[] }>(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  const { user } = useAuth();
  const { toast } = useRealtime();
  const update = async (u: AdminUser, body: Partial<AdminUser>) => {
    try { await api.patch(`/admin/users/${u.id}`, body); toast({ title: 'Usuario actualizado', severity: 'success' }); reload(); } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); }
  };
  return (
    <>
      <PageHeader icon={Users} title="Usuarios y permisos" />
      <div className="relative mb-4 max-w-sm"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><Input className="pl-9" placeholder="Buscar email o nombre" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data ? <Spinner /> : (
        <Card className="!p-0"><div className="overflow-x-auto"><table className="w-full min-w-[900px]">
          <thead><tr className="border-b border-white/5"><th className="th pl-5">Usuario</th><th className="th">Alta</th><th className="th">Último acceso</th><th className="th text-right">Jugadores</th><th className="th text-right">Estrategias</th><th className="th text-right">Operaciones</th><th className="th">Rol</th><th className="th pr-5">Estado</th></tr></thead>
          <tbody>{data.users.map((u) => (
            <tr key={u.id} className="tr">
              <td className="td pl-5"><p className="font-semibold text-slate-100">{u.name} {u.id === user?.id && <Badge color="violet">Tú</Badge>}</p><p className="text-xs text-slate-500">{u.email}</p></td>
              <td className="td text-xs text-slate-400">{dateTime(u.createdAt)}</td><td className="td text-xs text-slate-400">{dateTime(u.lastLoginAt)}</td>
              <td className="td num text-right">{u._count.players}</td><td className="td num text-right">{u._count.strategies}</td><td className="td num text-right">{u._count.trades}</td>
              <td className="td"><Select className="!w-auto !py-1 text-xs" value={u.role} disabled={u.id === user?.id} onChange={(e) => update(u, { role: e.target.value })}><option value="USER">Usuario</option><option value="ADMIN">Administrador</option></Select></td>
              <td className="td pr-5"><Select className="!w-auto !py-1 text-xs" value={u.status} disabled={u.id === user?.id} onChange={(e) => update(u, { status: e.target.value })}><option value="ACTIVE">Activo</option><option value="SUSPENDED">Suspendido</option></Select></td>
            </tr>
          ))}</tbody>
        </table></div></Card>
      )}
    </>
  );
}

function ActivityAdmin() {
  const [level, setLevel] = useState('ERROR');
  const { data, error, reload } = useApi<{ logs: { id: string; level: string; category: string; message: string; meta: string | null; createdAt: string; user: { email: string } | null }[] }>(`/admin/activity${level ? `?level=${level}` : ''}`);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader icon={ScrollText} title="Actividad y errores" actions={<Select className="!w-auto" value={level} onChange={(e) => setLevel(e.target.value)}><option value="">Todo</option><option value="ERROR">Errores</option><option value="WARN">Avisos</option><option value="SECURITY">Seguridad</option><option value="INFO">Info</option></Select>} />
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data ? <Spinner /> : data.logs.length === 0 ? <Card><p className="text-sm text-slate-500">Sin registros.</p></Card> : (
        <Card className="!p-0"><ul className="divide-y divide-white/5">{data.logs.map((l) => (
          <li key={l.id} className="cursor-pointer px-5 py-3 hover:bg-white/[0.02]" onClick={() => setOpen(open === l.id ? null : l.id)}>
            <div className="flex flex-wrap items-center gap-2 text-sm"><Badge color={l.level === 'ERROR' ? 'red' : l.level === 'WARN' ? 'amber' : l.level === 'SECURITY' ? 'violet' : 'gray'}>{l.level}</Badge><span className="text-xs text-slate-500">{l.category}</span><span className="flex-1 text-slate-300">{l.message}</span><span className="text-xs text-slate-500">{l.user?.email ?? 'sistema'}</span><span className="text-xs text-slate-600">{dateTime(l.createdAt)}</span></div>
            {open === l.id && l.meta && <pre className="mt-2 overflow-x-auto rounded-lg bg-black/40 p-3 text-xs text-slate-400">{JSON.stringify(JSON.parse(l.meta), null, 2)}</pre>}
          </li>
        ))}</ul></Card>
      )}
    </>
  );
}

function IntegrationsAdmin() {
  const { data, error, reload } = useApi<{ providers: { id: string; name: string; description: string; available: boolean; unavailableReason?: string; capabilities: Record<string, boolean> }[]; discord: { configuredUsers: number }; connections: { status: string; count: number }[] }>('/admin/integrations');
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  return (
    <>
      <PageHeader icon={Plug} title="Integraciones" subtitle="Los proveedores se registran en el código (server/src/modules/ea/providers.ts). Sólo pueden activarse con autorización expresa de EA." />
      <div className="grid gap-4 lg:grid-cols-2">
        {data.providers.map((p) => (
          <Card key={p.id}>
            <div className="flex items-start justify-between gap-2"><div><p className="font-semibold text-white">{p.name}</p><p className="text-xs text-slate-500">{p.id}</p></div><Badge color={p.available ? 'green' : 'red'}>{p.available ? 'Disponible' : 'No autorizado'}</Badge></div>
            <p className="mt-2 text-sm text-slate-400">{p.description}</p>
            {!p.available && <p className="mt-3 flex gap-2 text-xs text-slate-500"><Lock className="h-3.5 w-3.5 shrink-0" />{p.unavailableReason}</p>}
          </Card>
        ))}
        <Card title="Discord (webhooks)"><p className="text-sm text-slate-300">{data.discord.configuredUsers} usuarios con webhook configurado.</p></Card>
        <Card title="Conexiones EA por estado">{data.connections.length ? data.connections.map((c) => <p key={c.status} className="text-sm text-slate-300">{c.status}: {c.count}</p>) : <p className="text-sm text-slate-500">Sin datos.</p>}</Card>
      </div>
    </>
  );
}

type Limits = { registrationOpen: boolean; minCycleIntervalSec: number; maxSessionMinutesCap: number; maxPurchasePlansPerUser: number; maxStrategiesPerUser: number; maxPlayersPerUser: number };
function LimitsAdmin() {
  const { data, error, reload } = useApi<{ limits: Limits }>('/admin/limits');
  const { toast } = useRealtime();
  const [l, setL] = useState<Limits | null>(null);
  useEffect(() => { if (data) setL(data.limits); }, [data]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!l) return <Spinner />;
  const save = async () => { try { await api.put('/admin/limits', l); toast({ title: 'Límites guardados', severity: 'success' }); reload(); } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); } };
  const n = (k: keyof Limits) => (v: number) => setL({ ...l, [k]: Math.round(v) });
  return (
    <>
      <PageHeader icon={SlidersHorizontal} title="Límites generales" subtitle="Se aplican a todos los usuarios." actions={<Button variant="primary" icon={Save} onClick={save}>Guardar</Button>} />
      <Card>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Tiempo mínimo entre ciclos (s)"><NumberInput value={l.minCycleIntervalSec} onChange={n('minCycleIntervalSec')} min={5} step={1} /></Field>
          <Field label="Duración máxima de sesión (min)"><NumberInput value={l.maxSessionMinutesCap} onChange={n('maxSessionMinutesCap')} min={5} step={5} /></Field>
          <Field label="Planes de compra por usuario"><NumberInput value={l.maxPurchasePlansPerUser} onChange={n('maxPurchasePlansPerUser')} step={1} /></Field>
          <Field label="Estrategias por usuario"><NumberInput value={l.maxStrategiesPerUser} onChange={n('maxStrategiesPerUser')} step={1} /></Field>
          <Field label="Jugadores por usuario"><NumberInput value={l.maxPlayersPerUser} onChange={n('maxPlayersPerUser')} step={10} /></Field>
          <div className="flex items-end"><Toggle checked={l.registrationOpen} onChange={(v) => setL({ ...l, registrationOpen: v })} label="Registro abierto" /></div>
        </div>
      </Card>
    </>
  );
}
