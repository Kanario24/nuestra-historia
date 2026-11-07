import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Link2, Search, Cpu, ShoppingCart, Timer, ShieldCheck, Briefcase, History, Bell, Settings as SettingsIcon,
  LogOut, Menu, X, OctagonX, Play, Shield, FlaskConical,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useRealtime } from '../lib/realtime';
import { api } from '../lib/api';
import { Button, Modal } from './ui';

export const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/connect', label: 'Connect EA Account', icon: Link2 },
  { to: '/market', label: 'Player Market', icon: Search },
  { to: '/engine', label: 'Trading Engine', icon: Cpu },
  { to: '/purchases', label: 'Purchase Manager', icon: ShoppingCart },
  { to: '/sessions', label: 'Session Manager', icon: Timer },
  { to: '/safety', label: 'Seguridad', icon: ShieldCheck },
  { to: '/portfolio', label: 'Portfolio', icon: Briefcase },
  { to: '/history', label: 'Historial', icon: History },
  { to: '/notifications', label: 'Notificaciones', icon: Bell },
  { to: '/settings', label: 'Configuración', icon: SettingsIcon },
];

const MODE_LABEL = { MANUAL: 'Manual', SEMI_AUTOMATIC: 'Semiautomático', AUTOMATIC: 'Automático' };

export function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-accent to-sky-500 shadow-glow">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink-950" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg>
      </div>
      <div className="leading-tight">
        <p className="text-sm font-extrabold tracking-tight text-white">FC27 TRADING</p>
        <p className="text-[10px] font-bold tracking-[0.3em] text-accent">PRO</p>
      </div>
    </div>
  );
}

export function Layout() {
  const { user, settings, logout, refreshSettings } = useAuth();
  const { unread, toast } = useRealtime();
  const [open, setOpen] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [busy, setBusy] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setOpen(false), [loc.pathname]);

  const stopAll = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ expired: number }>('/safety/stop-all');
      toast({ title: 'STOP ALL activado', body: `Motor y sesiones detenidos. ${r.expired} oportunidades anuladas.`, severity: 'error' });
      await refreshSettings();
      window.dispatchEvent(new CustomEvent('fc27:realtime', { detail: { event: 'safety' } }));
    } catch (e) {
      toast({ title: 'Error', body: (e as Error).message, severity: 'error' });
    } finally { setBusy(false); setConfirmStop(false); }
  };
  const resume = async () => {
    await api.post('/safety/resume');
    await refreshSettings();
    toast({ title: 'Operativa reanudada', severity: 'success' });
    window.dispatchEvent(new CustomEvent('fc27:realtime', { detail: { event: 'safety' } }));
  };

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 py-5"><Brand /><button className="lg:hidden text-slate-400" aria-label="Cerrar menú" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button></div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-accent/10 text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'}`}>
            {({ isActive }) => (<>
              {isActive && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-accent" />}
              <Icon className={`h-[18px] w-[18px] ${isActive ? 'text-accent' : 'text-slate-500 group-hover:text-slate-300'}`} />
              <span className="flex-1">{label}</span>
              {to === '/notifications' && unread > 0 && <span className="num rounded-full bg-accent px-1.5 text-[10px] font-bold text-ink-950">{unread > 99 ? '99+' : unread}</span>}
            </>)}
          </NavLink>
        ))}
        {user?.role === 'ADMIN' && (
          <NavLink to="/admin" className="mt-4 flex items-center gap-3 rounded-xl border border-violet-500/20 bg-violet-500/5 px-3 py-2.5 text-sm font-medium text-violet-300 hover:bg-violet-500/10">
            <Shield className="h-[18px] w-[18px]" /> Administración
          </NavLink>
        )}
      </div>
      <div className="border-t border-white/5 p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-ink-600 text-xs font-bold uppercase text-slate-200">{user?.name.slice(0, 2)}</div>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-200">{user?.name}</p><p className="truncate text-xs text-slate-500">{user?.email}</p></div>
          <button aria-label="Cerrar sesión" title="Cerrar sesión" onClick={async () => { await logout(); nav('/login'); }} className="rounded-lg p-1.5 text-slate-500 hover:bg-white/5 hover:text-rose-300"><LogOut className="h-4 w-4" /></button>
        </div>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-white/5 bg-ink-900/90 backdrop-blur-xl lg:block">{sidebar}</aside>
      {open && <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 w-72 border-r border-white/5 bg-ink-900 transition-transform lg:hidden ${open ? 'translate-x-0' : '-translate-x-full'}`}>{sidebar}</aside>

      <header className="sticky top-0 z-30 border-b border-white/5 bg-ink-900/75 backdrop-blur-xl">
        <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
          <button className="rounded-lg p-1.5 text-slate-300 hover:bg-white/5 lg:hidden" aria-label="Abrir menú" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button>
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {settings && (<>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />Modo {MODE_LABEL[settings.operationMode]}
              </span>
              {settings.simulationMode && <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300"><FlaskConical className="h-3.5 w-3.5" />Simulación</span>}
              <span className="hidden rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-slate-400 sm:inline">Precios: {settings.platform === 'PS' ? 'PlayStation' : settings.platform === 'XBOX' ? 'Xbox' : 'PC'}</span>
            </>)}
          </div>
          <NavLink to="/notifications" className="relative rounded-xl p-2 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="Notificaciones">
            <Bell className="h-5 w-5" />
            {unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent ring-2 ring-ink-900" />}
          </NavLink>
          {settings?.emergencyStop ? (
            <Button variant="outline" icon={Play} onClick={resume} size="sm">Reanudar</Button>
          ) : (
            <button onClick={() => setConfirmStop(true)} className="inline-flex animate-pulse-ring items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-extrabold tracking-wide text-white transition hover:bg-rose-500">
              <OctagonX className="h-4 w-4" />STOP ALL
            </button>
          )}
        </div>
        {settings?.emergencyStop && (
          <div className="flex items-center gap-2 border-t border-rose-500/20 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-200 sm:px-6">
            <OctagonX className="h-4 w-4" /> STOP ALL activo: el motor, las sesiones y el registro de nuevas operaciones están detenidos.
          </div>
        )}
      </header>

      <main key={loc.pathname} className="mx-auto max-w-[1500px] animate-page-in px-4 py-6 sm:px-6 lg:py-8">
        <Outlet />
      </main>

      <Modal open={confirmStop} onClose={() => setConfirmStop(false)} title="¿Activar STOP ALL?"
        footer={<><Button onClick={() => setConfirmStop(false)}>Cancelar</Button><Button variant="danger" icon={OctagonX} loading={busy} onClick={stopAll}>Detener todo</Button></>}>
        <p className="text-sm text-slate-300">Se detendrán inmediatamente el motor de análisis y la sesión en curso, se anularán las oportunidades pendientes y no se podrán registrar nuevas operaciones hasta que reanudes.</p>
        <p className="mt-3 text-xs text-slate-500">Las operaciones que ya tengas en curso dentro del juego no se ven afectadas: gestiónalas en la app oficial de EA.</p>
      </Modal>
    </div>
  );
}
