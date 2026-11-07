import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Trash2, CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react';
import { api } from '../lib/api';
import { useApi, useRealtimeReload } from '../lib/hooks';
import { useRealtime } from '../lib/realtime';
import { ago, dateTime } from '../lib/format';
import type { Notification } from '../lib/types';
import { Button, Card, EmptyState, ErrorBox, PageHeader, Select, Spinner } from '../components/ui';

const TYPES: Record<string, string> = { OPPORTUNITY: 'Oportunidades', TARGET_REACHED: 'Precio objetivo', BUDGET_LIMIT: 'Presupuesto', CONFIRMATION_REQUIRED: 'Confirmaciones', ERROR: 'Errores', SALE_COMPLETED: 'Ventas', SESSION_ENDED: 'Sesiones', ANOMALY: 'Anomalías' };
const ICON = { success: CheckCircle2, warning: AlertTriangle, error: XCircle, info: Info };
const TONE = { success: 'text-emerald-400 bg-emerald-500/10', warning: 'text-amber-400 bg-amber-500/10', error: 'text-rose-400 bg-rose-500/10', info: 'text-sky-400 bg-sky-500/10' };

export default function Notifications() {
  const [type, setType] = useState('');
  const [unread, setUnread] = useState(false);
  const { data, error, reload } = useApi<{ notifications: Notification[]; unread: number }>(`/notifications?limit=200${type ? `&type=${type}` : ''}${unread ? '&unread=true' : ''}`);
  const { refreshUnread } = useRealtime();
  useRealtimeReload(['notification'], reload);
  const markAll = async () => { await api.post('/notifications/read', {}); reload(); refreshUnread(); };
  const markOne = async (n: Notification) => { if (!n.read) { await api.post('/notifications/read', { ids: [n.id] }); reload(); refreshUnread(); } };
  const remove = async (n: Notification) => { await api.del(`/notifications/${n.id}`); reload(); refreshUnread(); };

  return (
    <>
      <PageHeader icon={Bell} title="Centro de notificaciones" subtitle="Avisos en tiempo real. Configura canales (app / Discord) en Configuración."
        actions={<Button icon={CheckCheck} onClick={markAll} disabled={!data?.unread}>Marcar todo como leído</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Select className="!w-auto" value={type} onChange={(e) => setType(e.target.value)}><option value="">Todos los tipos</option>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Button variant={unread ? 'outline' : 'secondary'} onClick={() => setUnread(!unread)}>Sólo no leídas{data ? ` (${data.unread})` : ''}</Button>
      </div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data ? <Spinner /> : data.notifications.length === 0 ? <Card><EmptyState icon={Bell} title="Sin notificaciones" /></Card> : (
        <Card className="!p-0">
          <ul className="divide-y divide-white/5">
            {data.notifications.map((n) => {
              const Icon = ICON[n.severity];
              return (
                <li key={n.id} onClick={() => markOne(n)} className={`flex cursor-default gap-3 px-5 py-4 transition hover:bg-white/[0.02] ${n.read ? 'opacity-60' : ''}`}>
                  <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${TONE[n.severity]}`}><Icon className="h-4 w-4" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-slate-100">{n.title}</p>{!n.read && <span className="h-2 w-2 rounded-full bg-accent" />}<span className="text-xs text-slate-500">{TYPES[n.type] ?? n.type}</span></div>
                    <p className="mt-0.5 whitespace-pre-line text-sm text-slate-400">{n.body}</p>
                    <p className="mt-1 text-xs text-slate-600" title={dateTime(n.createdAt)}>{ago(n.createdAt)}{n.link && <> · <Link to={n.link} className="text-accent hover:underline">Ver</Link></>}</p>
                  </div>
                  <button aria-label="Eliminar" onClick={(e) => { e.stopPropagation(); void remove(n); }} className="self-start rounded p-1 text-slate-600 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
