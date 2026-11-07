import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/** Carga datos de la API con estados de carga/error y recarga manual. */
export function useApi<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!url) return;
    const id = ++seq.current;
    setLoading(true);
    try {
      const d = await api.get<T>(url);
      if (id === seq.current) { setData(d); setError(null); }
    } catch (e) {
      if (id === seq.current) setError((e as Error).message);
    } finally {
      if (id === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

/** Recarga cuando llega un evento en tiempo real. */
export function useRealtimeReload(events: string[], reload: () => void) {
  useEffect(() => {
    const h = (e: Event) => { if (events.includes((e as CustomEvent).detail?.event)) reload(); };
    window.addEventListener('fc27:realtime', h);
    return () => window.removeEventListener('fc27:realtime', h);
  }, [events.join(','), reload]); // eslint-disable-line react-hooks/exhaustive-deps
}
