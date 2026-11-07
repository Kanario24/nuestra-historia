import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';
import { api } from './api';
import type { Notification } from './types';

type Toast = { id: string; title: string; body?: string; severity: Notification['severity'] };
interface RtCtx {
  unread: number;
  refreshUnread: () => void;
  toast: (t: Omit<Toast, 'id'>) => void;
}
const Ctx = createContext<RtCtx>(null as unknown as RtCtx);
export const useRealtime = () => useContext(Ctx);

const ICONS = { success: CheckCircle2, warning: AlertTriangle, error: XCircle, info: Info };
const TONES = { success: 'text-emerald-400', warning: 'text-amber-400', error: 'text-rose-400', info: 'text-sky-400' };

/** Conexión SSE con el backend: notificaciones y estado de sesiones en tiempo real. */
export function RealtimeProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const [unread, setUnread] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((x) => [...x.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 6000);
  }, []);

  const refreshUnread = useCallback(() => {
    api.get<{ unread: number }>('/notifications?limit=1').then((r) => setUnread(r.unread)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    refreshUnread();
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout>;
    const connect = () => {
      es = new EventSource('/api/notifications/stream', { withCredentials: true });
      es.addEventListener('notification', (e) => {
        const n = JSON.parse((e as MessageEvent).data) as Notification;
        setUnread((u) => u + 1);
        toast({ title: n.title, body: n.body, severity: n.severity });
        window.dispatchEvent(new CustomEvent('fc27:realtime', { detail: { event: 'notification', data: n } }));
      });
      es.addEventListener('session', (e) => {
        window.dispatchEvent(new CustomEvent('fc27:realtime', { detail: { event: 'session', data: JSON.parse((e as MessageEvent).data) } }));
      });
      es.onerror = () => { es?.close(); retry = setTimeout(connect, 5000); };
    };
    connect();
    return () => { es?.close(); clearTimeout(retry); };
  }, [enabled, refreshUnread, toast]);

  return (
    <Ctx.Provider value={{ unread, refreshUnread, toast }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICONS[t.severity];
          return (
            <div key={t.id} className="pointer-events-auto animate-toast-in card flex gap-3 border-white/10 bg-ink-800/95 p-3.5">
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${TONES[t.severity]}`} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-100">{t.title}</p>
                {t.body && <p className="mt-0.5 whitespace-pre-line text-xs text-slate-400 line-clamp-3">{t.body}</p>}
              </div>
              <button aria-label="Cerrar" className="text-slate-500 hover:text-slate-200" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}><X className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
