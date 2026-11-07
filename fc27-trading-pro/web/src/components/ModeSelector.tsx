import { Bot, Hand, Lock, Workflow } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { useRealtime } from '../lib/realtime';

const MODES = [
  { id: 'MANUAL', label: 'Manual', icon: Hand, desc: 'El sistema analiza y recomienda. Tú decides qué comprar y vender.' },
  { id: 'SEMI_AUTOMATIC', label: 'Semiautomático', icon: Workflow, desc: 'Detecta y prepara operaciones; cada una requiere tu confirmación tras ejecutarla en la app oficial.' },
  { id: 'AUTOMATIC', label: 'Automático', icon: Bot, desc: 'Ejecución automática sólo con una integración autorizada expresamente por EA.' },
] as const;

export function ModeSelector() {
  const { settings, refreshSettings } = useAuth();
  const { toast } = useRealtime();
  const { data } = useApi<{ automatic: { allowed: boolean; reason: string } }>('/safety/status');
  const [busy, setBusy] = useState<string | null>(null);
  const change = async (id: string) => {
    setBusy(id);
    try { await api.put('/safety/mode', { operationMode: id }); await refreshSettings(); toast({ title: 'Modo actualizado', severity: 'success' }); }
    catch (e) { toast({ title: 'No disponible', body: (e as Error).message, severity: 'warning' }); }
    finally { setBusy(null); }
  };
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {MODES.map(({ id, label, icon: Icon, desc }) => {
        const active = settings?.operationMode === id;
        const locked = id === 'AUTOMATIC' && !data?.automatic.allowed;
        return (
          <button key={id} disabled={locked || busy !== null} onClick={() => change(id)}
            className={`relative rounded-2xl border p-4 text-left transition ${active ? 'border-accent/50 bg-accent/10 shadow-glow' : 'border-white/10 bg-white/[0.02] hover:border-white/20'} ${locked ? 'cursor-not-allowed opacity-70' : ''}`}>
            <div className="flex items-center gap-2"><Icon className={`h-5 w-5 ${active ? 'text-accent' : 'text-slate-400'}`} /><span className="font-semibold text-white">{label}</span>{locked && <Lock className="ml-auto h-4 w-4 text-rose-300" />}{active && <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-accent">Activo</span>}</div>
            <p className="mt-2 text-xs text-slate-400">{desc}</p>
            {locked && <p className="mt-2 text-[11px] text-rose-300/90">Desactivado: {data?.automatic.reason}</p>}
          </button>
        );
      })}
    </div>
  );
}
