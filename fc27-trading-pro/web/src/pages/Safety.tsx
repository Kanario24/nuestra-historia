import { useState } from 'react';
import { ShieldCheck, OctagonX, Play, FlaskConical, AlertTriangle, Activity, Copy, Ban, ListChecks, Unplug } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useApi, useRealtimeReload } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useRealtime } from '../lib/realtime';
import { dateTime } from '../lib/format';
import { Badge, Button, Card, ErrorBox, Notice, PageHeader, Select, Spinner, Toggle } from '../components/ui';
import { ModeSelector } from '../components/ModeSelector';

interface Status {
  emergencyStop: boolean; operationMode: string; simulationMode: boolean; requireConfirmation: boolean; maxConsecutiveErrors: number; duplicateWindowSec: number; anomalyThresholdPct: number;
  sessionRunning: boolean; automatic: { allowed: boolean; reason: string }; counters: { pending: number; blocked: number; openTrades: number; errors24h: number };
}
interface Log { id: string; level: string; category: string; message: string; createdAt: string }
const LEVEL = { INFO: 'gray', WARN: 'amber', ERROR: 'red', SECURITY: 'violet' } as const;

export default function Safety() {
  const st = useApi<Status>('/safety/status');
  const [level, setLevel] = useState('');
  const logs = useApi<{ logs: Log[] }>(`/safety/activity${level ? `?level=${level}` : ''}`);
  const { refreshSettings } = useAuth();
  const { toast } = useRealtime();
  const [busy, setBusy] = useState(false);
  useRealtimeReload(['notification', 'safety', 'session'], st.reload);

  if (st.error) return <ErrorBox error={st.error} onRetry={st.reload} />;
  if (!st.data) return <Spinner />;
  const s = st.data;
  const after = async () => { await refreshSettings(); st.reload(); logs.reload(); window.dispatchEvent(new CustomEvent('fc27:realtime', { detail: { event: 'safety' } })); };
  const stopAll = async () => { setBusy(true); try { await api.post('/safety/stop-all'); toast({ title: 'STOP ALL activado', severity: 'error' }); await after(); } finally { setBusy(false); } };
  const resume = async () => { setBusy(true); try { await api.post('/safety/resume'); toast({ title: 'Operativa reanudada', severity: 'success' }); await after(); } finally { setBusy(false); } };
  const setSim = async (v: boolean) => { await api.put('/safety/mode', { simulationMode: v }); toast({ title: v ? 'Modo simulación activado' : 'Modo simulación desactivado', body: v ? 'Las operaciones se registrarán como simuladas.' : 'Las confirmaciones registrarán operaciones reales que debes ejecutar en la app oficial.', severity: 'info' }); await after(); };

  const controls = [
    { icon: Ban, t: 'Límites de presupuesto', d: 'Toda compra se valida contra presupuesto total, reservado, máximo por operación, por jugador, simultáneas y diario.', link: '/purchases' },
    { icon: Copy, t: 'Protección contra duplicados', d: `Bloquea la misma compra repetida en ${s.duplicateWindowSec}s y la doble confirmación de una oportunidad.`, link: '/settings' },
    { icon: AlertTriangle, t: 'Parada ante errores', d: `Las sesiones se detienen tras ${s.maxConsecutiveErrors} errores consecutivos.`, link: '/settings' },
    { icon: Activity, t: 'Alertas de anomalías', d: `Aviso si un precio se desvía más de un ${s.anomalyThresholdPct}% de la mediana reciente.`, link: '/settings' },
    { icon: ListChecks, t: 'Confirmación de operaciones', d: 'Ninguna operación se registra como real sin que declares haberla ejecutado en la app oficial.', link: '/engine' },
    { icon: Unplug, t: 'Desconexión de cuenta', d: 'Desvincula la cuenta EA y revisa el historial de conexiones.', link: '/connect' },
  ];

  return (
    <>
      <PageHeader icon={ShieldCheck} title="Seguridad operativa" subtitle="Controles para operar con límites claros y trazabilidad completa." />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className={`xl:col-span-2 ${s.emergencyStop ? 'border-rose-500/40' : ''}`}>
          <div className="flex flex-wrap items-center gap-5">
            <div className={`grid h-16 w-16 place-items-center rounded-2xl ${s.emergencyStop ? 'bg-rose-500/15' : 'bg-emerald-500/10'}`}>{s.emergencyStop ? <OctagonX className="h-8 w-8 text-rose-400" /> : <ShieldCheck className="h-8 w-8 text-emerald-400" />}</div>
            <div className="flex-1"><p className="text-lg font-bold text-white">{s.emergencyStop ? 'STOP ALL activo' : 'Operativa normal'}</p><p className="text-sm text-slate-400">{s.emergencyStop ? 'Motor, sesiones y nuevas operaciones detenidos.' : `Sesión ${s.sessionRunning ? 'en curso' : 'inactiva'} · ${s.counters.pending} pendientes de confirmación · ${s.counters.blocked} bloqueadas · ${s.counters.openTrades} posiciones abiertas · ${s.counters.errors24h} errores en 24 h`}</p></div>
            {s.emergencyStop ? <Button variant="outline" icon={Play} onClick={resume} loading={busy}>Reanudar</Button> : <Button variant="danger" icon={OctagonX} onClick={stopAll} loading={busy}>STOP ALL</Button>}
          </div>
        </Card>
        <Card title={<span className="inline-flex items-center gap-2"><FlaskConical className="h-4 w-4 text-amber-400" />Modo simulación</span>}>
          <Toggle checked={s.simulationMode} onChange={setSim} label="Simular sin compras reales" description="Las operaciones se registran aparte, sin afectar a tu saldo ni estadísticas reales." />
        </Card>
      </div>

      <h2 className="mb-3 mt-6 text-sm font-semibold uppercase tracking-wider text-slate-500">Modo de funcionamiento</h2>
      <ModeSelector />

      <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {controls.map(({ icon: Icon, t, d, link }) => (
          <Link key={t} to={link} className="card flex gap-3 p-4 transition hover:-translate-y-0.5 hover:border-accent/25">
            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-accent" /><div><p className="font-semibold text-slate-100">{t}</p><p className="text-xs text-slate-400">{d}</p></div>
          </Link>
        ))}
      </div>

      <div className="mt-4"><Notice tone="warning" icon={AlertTriangle}>Esta plataforma no implementa evasión de CAPTCHA, ocultación de bots, suplantación de actividad humana, manipulación de sesiones ni técnicas para evitar baneos. Ninguna función garantiza que una cuenta no sea sancionada: respeta las normas de EA SPORTS FC.</Notice></div>

      <Card className="mt-4" title="Registro de actividad" action={<Select className="!w-auto" value={level} onChange={(e) => setLevel(e.target.value)}><option value="">Todos</option><option value="INFO">Info</option><option value="WARN">Avisos</option><option value="ERROR">Errores</option><option value="SECURITY">Seguridad</option></Select>}>
        {!logs.data ? <Spinner /> : logs.data.logs.length === 0 ? <p className="text-sm text-slate-500">Sin registros.</p> : (
          <ul className="max-h-[420px] divide-y divide-white/5 overflow-y-auto">
            {logs.data.logs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <Badge color={LEVEL[l.level as keyof typeof LEVEL] ?? 'gray'}>{l.level}</Badge><span className="text-xs text-slate-500">{l.category}</span>
                <span className="min-w-0 flex-1 text-slate-300">{l.message}</span><span className="text-xs text-slate-600">{dateTime(l.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
