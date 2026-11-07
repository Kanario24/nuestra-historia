import { useEffect, useState } from 'react';
import { Timer, Play, Square, Plus, Pencil, Trash2, CalendarClock, Info, AlertTriangle, X } from 'lucide-react';
import { DEFAULT_SESSION_CONFIG } from '@fc27/shared';
import { api } from '../lib/api';
import { useApi, useRealtimeReload } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useRealtime } from '../lib/realtime';
import { coins, dateTime } from '../lib/format';
import type { SessionConfig, SessionRun, Strategy } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, Notice, NumberInput, PageHeader, Select, Spinner, Toggle } from '../components/ui';

const RUN_STATUS: Record<string, { label: string; color: 'green' | 'amber' | 'red' | 'gray' | 'blue' }> = { RUNNING: { label: 'En curso', color: 'green' }, COMPLETED: { label: 'Completada', color: 'blue' }, STOPPED: { label: 'Detenida', color: 'gray' }, ERROR: { label: 'Error', color: 'red' } };
const PHASE: Record<string, string> = { STARTING: 'Iniciando', ANALYZING: 'Analizando', WAITING: 'Esperando siguiente ciclo', PAUSED: 'Pausa', BATCH_BREAK: 'Descanso entre tandas', ENDED: 'Finalizada' };

interface Preview {
  config: SessionConfig; plan: { totalMinutes: number; activeMinutes: number; batches: number; estimatedCycles: number; endsBy: string };
  strategies: { name: string; type: string; priority: number }[]; activePlans: number; players: number; mode: string; simulationMode: boolean; availableCapital: number; warnings: string[]; disclaimer: string;
}

export default function Sessions() {
  const configs = useApi<{ configs: SessionConfig[] }>('/sessions/configs');
  const current = useApi<{ run: SessionRun | null }>('/sessions/current');
  const runs = useApi<{ runs: SessionRun[] }>('/sessions/runs');
  const scheduled = useApi<{ scheduled: { id: string; startAt: string; status: string; note: string | null; config: { name: string } }[] }>('/sessions/scheduled');
  const { settings } = useAuth();
  const { toast } = useRealtime();
  const [edit, setEdit] = useState<Partial<SessionConfig> | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [schedule, setSchedule] = useState<SessionConfig | null>(null);
  const [live, setLive] = useState<SessionRun | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { setLive(current.data?.run ?? null); }, [current.data]);
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.event === 'session') { const r = d.data as SessionRun; setLive(r.status === 'RUNNING' ? r : null); if (r.status !== 'RUNNING') { runs.reload(); scheduled.reload(); } }
    };
    window.addEventListener('fc27:realtime', h);
    return () => window.removeEventListener('fc27:realtime', h);
  }, [runs, scheduled]);
  useRealtimeReload(['safety'], current.reload);

  const openPreview = async (c: SessionConfig) => {
    try { setPreview(await api.get<Preview>(`/sessions/configs/${c.id}/preview`)); } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); }
  };
  const start = async () => {
    if (!preview) return;
    setBusy(true);
    try { const r = await api.post<{ run: SessionRun }>('/sessions/start', { configId: preview.config.id }); setLive(r.run); setPreview(null); toast({ title: 'Sesión iniciada', severity: 'success' }); runs.reload(); }
    catch (e) { toast({ title: 'No se pudo iniciar', body: (e as Error).message, severity: 'error' }); } finally { setBusy(false); }
  };
  const stop = async () => {
    setBusy(true);
    try { await api.post('/sessions/stop'); setLive(null); runs.reload(); } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); } finally { setBusy(false); }
  };
  const remove = async (c: SessionConfig) => { await api.del(`/sessions/configs/${c.id}`); configs.reload(); };
  const cancelScheduled = async (id: string) => { await api.del(`/sessions/scheduled/${id}`); scheduled.reload(); };

  return (
    <>
      <PageHeader icon={Timer} title="Session Manager" subtitle="Controla duración, ritmo y descansos de las sesiones de análisis del motor."
        actions={<Button variant="primary" icon={Plus} onClick={() => setEdit({ ...DEFAULT_SESSION_CONFIG, name: '' })}>Nueva configuración</Button>} />

      <Notice tone="info" icon={Info}>
        Estos parámetros limitan la carga de trabajo del motor de análisis de la plataforma (que trabaja sobre tus datos, sin conectarse a EA), evitan saturación y te ayudan a acotar el tiempo que dedicas. No sirven para ocultar automatización ni simular actividad humana, y <b>ninguna configuración garantiza evitar sanciones</b>: el único uso conforme con las normas de EA es operar tú mismo por los canales oficiales.
      </Notice>

      <Card className="mt-4" title="Sesión actual">
        {live ? (
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-3"><span className="relative flex h-3 w-3"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" /></span><div><p className="font-semibold text-white">{PHASE[live.phase] ?? live.phase}</p><p className="text-xs text-slate-500">Desde {dateTime(live.startedAt)} · Tanda {live.currentBatch}</p></div></div>
            {[['Ciclos', live.cycles], ['Evaluaciones', live.evaluations], ['Oportunidades', live.opportunitiesFound], ['Errores', live.errors]].map(([k, v]) => <div key={k}><p className="text-xs text-slate-500">{k}</p><p className="num text-lg font-bold text-white">{v}</p></div>)}
            <Button className="ml-auto" variant="danger" icon={Square} onClick={stop} loading={busy}>Detener sesión</Button>
          </div>
        ) : <p className="text-sm text-slate-500">No hay ninguna sesión en curso. Elige una configuración y pulsa «Iniciar» para ver el resumen previo.</p>}
      </Card>

      <h2 className="mb-3 mt-6 text-sm font-semibold uppercase tracking-wider text-slate-500">Configuraciones</h2>
      {configs.error && <ErrorBox error={configs.error} onRetry={configs.reload} />}
      {!configs.data ? <Spinner /> : configs.data.configs.length === 0 ? <Card><EmptyState icon={Timer} title="Sin configuraciones" /></Card> : (
        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {configs.data.configs.map((c) => (
            <Card key={c.id} className="!p-4">
              <div className="flex items-start justify-between gap-2"><div><p className="font-semibold text-white">{c.name}</p><p className="text-xs text-slate-500">{c.strategy?.name ? `Estrategia: ${c.strategy.name}` : 'Todas las estrategias y planes activos'}</p></div><Badge color={c.limitsEnabled ? 'green' : 'amber'}>{c.limitsEnabled ? 'Límites activos' : 'Sin límites'}</Badge></div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <dt className="text-slate-500">Duración máx.</dt><dd className="num text-right text-slate-300">{c.maxSessionMinutes} min</dd>
                <dt className="text-slate-500">Entre consultas</dt><dd className="num text-right text-slate-300">{c.queryIntervalMinSec}–{c.queryIntervalMaxSec} s</dd>
                <dt className="text-slate-500">Entre ciclos</dt><dd className="num text-right text-slate-300">{c.cycleIntervalMinSec}–{c.cycleIntervalMaxSec} s</dd>
                <dt className="text-slate-500">Pausa</dt><dd className="num text-right text-slate-300">{c.pauseEveryCycles ? `cada ${c.pauseEveryCycles} ciclos, ${c.pauseMinSec}–${c.pauseMaxSec} s` : 'No'}</dd>
                <dt className="text-slate-500">Tandas</dt><dd className="num text-right text-slate-300">{c.batchCount ? `${c.batchCount} × ${c.batchMinutes} min, descanso ${c.breakBetweenBatchesMin} min` : 'No'}</dd>
              </dl>
              <div className="mt-3 flex flex-wrap justify-end gap-1">
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(c)}>Editar</Button>
                <Button size="sm" variant="ghost" icon={Trash2} className="text-rose-300" onClick={() => remove(c)}>Eliminar</Button>
                <Button size="sm" icon={CalendarClock} onClick={() => setSchedule(c)}>Programar</Button>
                <Button size="sm" variant="primary" icon={Play} onClick={() => openPreview(c)} disabled={!!live || settings?.emergencyStop}>Iniciar</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Historial de sesiones">
          {!runs.data?.runs.length ? <p className="text-sm text-slate-500">Sin sesiones.</p> : (
            <div className="-mx-5 overflow-x-auto"><table className="w-full min-w-[640px]">
              <thead><tr><th className="th pl-5">Inicio</th><th className="th">Configuración</th><th className="th">Estado</th><th className="th text-right">Ciclos</th><th className="th text-right">Oport.</th><th className="th text-right">Errores</th><th className="th pr-5">Motivo de fin</th></tr></thead>
              <tbody>{runs.data.runs.map((r) => (
                <tr key={r.id} className="tr"><td className="td pl-5 text-xs text-slate-300">{dateTime(r.startedAt)}</td><td className="td text-xs">{r.config?.name ?? JSON.parse(r.configSnapshot).name}</td><td className="td"><Badge color={RUN_STATUS[r.status]?.color ?? 'gray'}>{RUN_STATUS[r.status]?.label ?? r.status}</Badge></td><td className="td num text-right">{r.cycles}</td><td className="td num text-right">{r.opportunitiesFound}</td><td className="td num text-right">{r.errors}</td><td className="td pr-5 text-xs text-slate-500">{r.endReason ?? '—'}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
        <Card title="Sesiones programadas">
          {!scheduled.data?.scheduled.length ? <p className="text-sm text-slate-500">Nada programado.</p> : (
            <ul className="space-y-2">{scheduled.data.scheduled.map((s) => (
              <li key={s.id} className="flex items-center gap-2 rounded-xl bg-white/[0.03] p-2.5 text-sm">
                <CalendarClock className="h-4 w-4 text-slate-500" /><div className="flex-1"><p className="text-slate-200">{s.config.name}</p><p className="text-xs text-slate-500">{dateTime(s.startAt)}{s.note ? ` · ${s.note}` : ''}</p></div>
                <Badge color={s.status === 'PENDING' ? 'amber' : s.status === 'STARTED' ? 'green' : 'gray'}>{s.status === 'PENDING' ? 'Pendiente' : s.status === 'STARTED' ? 'Iniciada' : s.status === 'SKIPPED' ? 'Omitida' : 'Cancelada'}</Badge>
                {s.status === 'PENDING' && <button aria-label="Cancelar" className="rounded p-1 text-slate-500 hover:text-rose-300" onClick={() => cancelScheduled(s.id)}><X className="h-4 w-4" /></button>}
              </li>
            ))}</ul>
          )}
        </Card>
      </div>

      {edit && <ConfigModal initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); configs.reload(); }} />}
      {schedule && <ScheduleModal config={schedule} onClose={() => setSchedule(null)} onSaved={() => { setSchedule(null); scheduled.reload(); }} />}
      <Modal open={!!preview} onClose={() => setPreview(null)} title="Resumen antes de iniciar" wide
        footer={<><Button onClick={() => setPreview(null)}>Cancelar</Button><Button variant="primary" icon={Play} onClick={start} loading={busy}>Iniciar sesión</Button></>}>
        {preview && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[['Duración total', `${preview.plan.totalMinutes} min`], ['Tiempo activo', `${preview.plan.activeMinutes} min`], ['Tandas', preview.plan.batches], ['Ciclos estimados', `≈ ${preview.plan.estimatedCycles}`], ['Fin estimado', dateTime(preview.plan.endsBy)], ['Modo', preview.mode === 'SEMI_AUTOMATIC' ? 'Semiautomático' : 'Manual'], ['Simulación', preview.simulationMode ? 'Sí' : 'No'], ['Capital disponible', coins(preview.availableCapital)]].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-slate-500">{k}</p><p className="num font-semibold text-white">{v}</p></div>
              ))}
            </div>
            <div><p className="label">Estrategias que se evaluarán</p>{preview.strategies.length ? <div className="flex flex-wrap gap-1.5">{preview.strategies.map((s) => <Badge key={s.name} color="blue">{s.name} · P{s.priority}</Badge>)}</div> : <p className="text-sm text-slate-500">Ninguna estrategia activa.</p>}<p className="mt-2 text-sm text-slate-400">{preview.activePlans} planes de compra activos · {preview.players} jugadores en catálogo</p></div>
            {preview.warnings.map((w) => <Notice key={w} tone="warning" icon={AlertTriangle}>{w}</Notice>)}
            <p className="text-xs text-slate-500">{preview.disclaimer}</p>
          </div>
        )}
      </Modal>
    </>
  );
}

function ConfigModal({ initial, onClose, onSaved }: { initial: Partial<SessionConfig>; onClose: () => void; onSaved: () => void }) {
  const strategies = useApi<{ strategies: Strategy[] }>('/engine/strategies');
  const [c, setC] = useState({ ...DEFAULT_SESSION_CONFIG, name: '', strategyId: null as string | null, ...initial });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = (k: keyof typeof DEFAULT_SESSION_CONFIG) => (v: number) => setC({ ...c, [k]: v });
  const save = async () => {
    setBusy(true); setErr(null);
    const { id, strategy, isDefault, ...rest } = c as SessionConfig;
    void strategy; void isDefault;
    const body = { name: rest.name, strategyId: rest.strategyId, limitsEnabled: rest.limitsEnabled, maxSessionMinutes: Math.round(rest.maxSessionMinutes), queryIntervalMinSec: rest.queryIntervalMinSec, queryIntervalMaxSec: rest.queryIntervalMaxSec, pauseEveryCycles: Math.round(rest.pauseEveryCycles), pauseMinSec: rest.pauseMinSec, pauseMaxSec: rest.pauseMaxSec, batchMinutes: Math.round(rest.batchMinutes), batchCount: Math.round(rest.batchCount), breakBetweenBatchesMin: Math.round(rest.breakBetweenBatchesMin), cycleIntervalMinSec: rest.cycleIntervalMinSec, cycleIntervalMaxSec: rest.cycleIntervalMaxSec };
    try { if (id) await api.put(`/sessions/configs/${id}`, body); else await api.post('/sessions/configs', body); onSaved(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const L = !c.limitsEnabled;
  return (
    <Modal open onClose={onClose} wide title={(initial as SessionConfig).id ? 'Editar configuración de sesión' : 'Nueva configuración de sesión'}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save} loading={busy} disabled={!c.name}>Guardar</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre"><Input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
        <Field label="Estrategia" hint="Configuración individual por estrategia"><Select value={c.strategyId ?? ''} onChange={(e) => setC({ ...c, strategyId: e.target.value || null })}><option value="">Todas las activas</option>{strategies.data?.strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <div className="sm:col-span-2"><Toggle checked={c.limitsEnabled} onChange={(v) => setC({ ...c, limitsEnabled: v })} label="Activar límites" description="Desactivado: se ignoran duración, pausas y tandas propias (siguen aplicándose los límites globales de administración y los intervalos)." /></div>
      </div>
      <div className="mt-4 grid gap-x-3 gap-y-3 sm:grid-cols-3">
        <Field label="Duración máxima de sesión (min)"><NumberInput value={c.maxSessionMinutes} onChange={n('maxSessionMinutes')} min={1} step={1} disabled={L} /></Field>
        <Field label="Intervalo mín. entre consultas (s)"><NumberInput value={c.queryIntervalMinSec} onChange={n('queryIntervalMinSec')} /></Field>
        <Field label="Intervalo máx. entre consultas (s)"><NumberInput value={c.queryIntervalMaxSec} onChange={n('queryIntervalMaxSec')} /></Field>
        <Field label="Pausa cada X ciclos" hint="0 = sin pausas"><NumberInput value={c.pauseEveryCycles} onChange={n('pauseEveryCycles')} step={1} disabled={L} /></Field>
        <Field label="Pausa mínima (s)"><NumberInput value={c.pauseMinSec} onChange={n('pauseMinSec')} disabled={L} /></Field>
        <Field label="Pausa máxima (s)"><NumberInput value={c.pauseMaxSec} onChange={n('pauseMaxSec')} disabled={L} /></Field>
        <Field label="Duración de cada tanda (min)"><NumberInput value={c.batchMinutes} onChange={n('batchMinutes')} step={1} disabled={L} /></Field>
        <Field label="Número de tandas" hint="0 = sin tandas"><NumberInput value={c.batchCount} onChange={n('batchCount')} step={1} disabled={L} /></Field>
        <Field label="Descanso entre tandas (min)"><NumberInput value={c.breakBetweenBatchesMin} onChange={n('breakBetweenBatchesMin')} step={1} disabled={L} /></Field>
        <Field label="Tiempo mín. entre ciclos (s)"><NumberInput value={c.cycleIntervalMinSec} onChange={n('cycleIntervalMinSec')} /></Field>
        <Field label="Tiempo máx. entre ciclos (s)"><NumberInput value={c.cycleIntervalMaxSec} onChange={n('cycleIntervalMaxSec')} /></Field>
      </div>
      <p className="mt-3 text-xs text-slate-500">«Consultas» = evaluación de cada jugador dentro de un ciclo. «Ciclo» = una pasada completa del motor por estrategias y planes.</p>
      {err && <p className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{err}</p>}
    </Modal>
  );
}

function ScheduleModal({ config, onClose, onSaved }: { config: SessionConfig; onClose: () => void; onSaved: () => void }) {
  const [when, setWhen] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    try { await api.post('/sessions/scheduled', { configId: config.id, startAt: new Date(when).toISOString(), note: note || undefined }); onSaved(); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Modal open onClose={onClose} title={`Programar · ${config.name}`} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save} disabled={!when}>Programar</Button></>}>
      <div className="space-y-3">
        <Field label="Fecha y hora de inicio"><Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
        <Field label="Nota (opcional)"><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></Field>
        <p className="text-xs text-slate-500">Se comprueba cada 30 s. Si a esa hora hay otra sesión o STOP ALL está activo, se omitirá y te avisaremos.</p>
        {err && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{err}</p>}
      </div>
    </Modal>
  );
}
