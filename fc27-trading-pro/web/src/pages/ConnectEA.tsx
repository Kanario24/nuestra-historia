import { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Gamepad2, Link2, Lock, Monitor, Unplug, Upload, XCircle, FileSpreadsheet, ExternalLink } from 'lucide-react';
import { api } from '../lib/api';
import { useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useRealtime } from '../lib/realtime';
import { dateTime } from '../lib/format';
import { readTextFile } from '../lib/file';
import { Badge, Button, Card, ErrorBox, Modal, Notice, PageHeader, Spinner, Toggle } from '../components/ui';

interface Provider { id: string; name: string; description: string; available: boolean; unavailableReason?: string; capabilities: Record<string, boolean> }
interface Status {
  connection: { status: string; platform: string | null; provider: string | null; lastSyncAt?: string | null };
  providers: Provider[];
  manualSources: { id: string; name: string; description: string }[];
  trading: { allowed: boolean; reason: string };
  club: { players: number; items: number; byPosition: { position: string; count: number }[] };
  events: { id: string; action: string; detail: string; success: boolean; createdAt: string }[];
}

const PLATFORMS = [
  { id: 'PS', label: 'PlayStation', icon: Gamepad2 },
  { id: 'XBOX', label: 'Xbox', icon: Gamepad2 },
  { id: 'PC', label: 'PC', icon: Monitor },
] as const;
const CAP_LABEL: Record<string, string> = { oauth: 'Autorización OAuth de EA', readClub: 'Leer club', readCoins: 'Leer monedas', readMarketPrices: 'Leer precios', executeTrades: 'Comprar / vender' };

export default function ConnectEA() {
  const { data, error, reload } = useApi<Status>('/ea/status');
  const { refreshSettings } = useAuth();
  const { toast } = useRealtime();
  const [importOpen, setImportOpen] = useState(false);
  const [csv, setCsv] = useState('');
  const [replace, setReplace] = useState(false);
  const [result, setResult] = useState<{ imported: number; errors: string[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;

  const setPlatform = async (platform: string) => {
    setBusy(platform);
    try { await api.put('/ea/platform', { platform }); await refreshSettings(); await reload(); toast({ title: 'Plataforma actualizada', severity: 'success' }); }
    catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); }
    finally { setBusy(null); }
  };
  const connect = async (p: Provider) => {
    setBusy(p.id);
    try {
      const r = await api.post<{ redirectUrl: string }>(`/ea/connect/${p.id}`);
      window.location.href = r.redirectUrl;
    } catch (e) { toast({ title: 'Conexión no disponible', body: (e as Error).message, severity: 'warning' }); await reload(); }
    finally { setBusy(null); }
  };
  const disconnect = async () => {
    setBusy('disconnect');
    try { await api.post('/ea/disconnect'); await reload(); toast({ title: 'Cuenta desvinculada', severity: 'success' }); } finally { setBusy(null); }
  };
  const doImport = async () => {
    setBusy('import');
    try { const r = await api.post<{ imported: number; errors: string[] }>('/ea/club/import', { csv, replace }); setResult(r); await reload(); }
    catch (e) { toast({ title: 'Error al importar', body: (e as Error).message, severity: 'error' }); }
    finally { setBusy(null); }
  };

  const connected = data.connection.status === 'CONNECTED';
  return (
    <>
      <PageHeader icon={Link2} title="Connect EA Account" subtitle="Integración con EA SPORTS FC 27 Ultimate Team mediante mecanismos oficiales." />

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Estado de la conexión">
          <div className="flex flex-wrap items-center gap-4">
            <div className={`grid h-14 w-14 place-items-center rounded-2xl ring-1 ${connected ? 'bg-emerald-500/10 ring-emerald-500/30' : 'bg-white/5 ring-white/10'}`}>
              {connected ? <CheckCircle2 className="h-7 w-7 text-emerald-400" /> : <Unplug className="h-7 w-7 text-slate-500" />}
            </div>
            <div className="flex-1">
              <p className="text-lg font-semibold text-white">{connected ? 'Cuenta conectada' : 'Sin conexión directa con EA'}</p>
              <p className="text-sm text-slate-500">Plataforma: {data.connection.platform ? PLATFORMS.find((p) => p.id === data.connection.platform)?.label : 'no seleccionada'} · Última sincronización: {dateTime(data.connection.lastSyncAt)}</p>
            </div>
            <Button icon={Unplug} variant="secondary" onClick={disconnect} loading={busy === 'disconnect'} disabled={!connected && !data.connection.platform}>Desconectar cuenta</Button>
          </div>
          <div className="mt-5">
            <Notice tone="warning" icon={AlertTriangle}>
              <p className="font-semibold">Situación real de la integración con EA (verificada)</p>
              <p className="mt-1 text-amber-100/80">EA ofrece la <b>FC Community API</b>, que permite a sitios comunitarios <b>aprobados</b> leer datos de tu club tras una autorización oficial de EA. Sólo están aprobados FUT.GG, FUTWIZ y FUTBIN, y EA no acepta nuevas solicitudes. <b>No existe ninguna API autorizada para comprar o vender</b>, y las normas de EA prohíben bots, automatización y auto-buyers.</p>
              <p className="mt-2 text-amber-100/80">Por eso esta plataforma no te pedirá tu usuario ni contraseña de EA, no usa cookies ni sesiones de terceros y no simula ninguna conexión. El análisis funciona con los datos que registras o importas, y las operaciones se ejecutan siempre en el juego o en la Web/Companion App oficiales.</p>
            </Notice>
          </div>
        </Card>

        <Card title="Plataforma" subtitle="Los precios se registran y analizan por plataforma">
          <div className="grid gap-2">
            {PLATFORMS.map(({ id, label, icon: Icon }) => {
              const active = data.connection.platform === id;
              return (
                <button key={id} onClick={() => setPlatform(id)} disabled={busy !== null}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${active ? 'border-accent/50 bg-accent/10 text-white' : 'border-white/10 bg-white/[0.02] text-slate-300 hover:border-white/20'}`}>
                  <Icon className={`h-5 w-5 ${active ? 'text-accent' : 'text-slate-500'}`} /><span className="flex-1 font-medium">{label}</span>{active && <CheckCircle2 className="h-4 w-4 text-accent" />}
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wider text-slate-500">Integraciones oficiales</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {data.providers.map((p) => (
          <Card key={p.id}>
            <div className="flex items-start justify-between gap-3">
              <div><p className="font-semibold text-white">{p.name}</p><p className="mt-1 text-sm text-slate-500">{p.description}</p></div>
              <Badge color={p.available ? 'green' : 'red'}>{p.available ? 'Disponible' : 'No autorizado'}</Badge>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {Object.entries(p.capabilities).filter(([, v]) => v).map(([k]) => <Badge key={k} color="gray">{CAP_LABEL[k] ?? k}</Badge>)}
            </div>
            {!p.available && <p className="mt-4 flex gap-2 rounded-xl bg-white/[0.03] p-3 text-xs text-slate-400"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />{p.unavailableReason}</p>}
            <Button className="mt-4" variant={p.available ? 'primary' : 'secondary'} icon={p.available ? ExternalLink : XCircle} onClick={() => connect(p)} loading={busy === p.id}>
              {p.available ? 'Autorizar con EA' : 'Comprobar disponibilidad'}
            </Button>
          </Card>
        ))}
      </div>

      <div className="mt-8 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Mi club" subtitle="Importado desde un CSV que tú proporcionas"
          action={<Button icon={Upload} variant="primary" onClick={() => { setImportOpen(true); setResult(null); }}>Importar club (CSV)</Button>}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-slate-500">Jugadores</p><p className="num text-xl font-bold text-white">{data.club.players}</p></div>
            <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-slate-500">Unidades</p><p className="num text-xl font-bold text-white">{data.club.items}</p></div>
            <div className="col-span-2 rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-slate-500">Monedas</p><p className="text-sm text-slate-300">Sin API autorizada no es posible leerlas de EA. Concilia tu saldo real en <a className="text-accent" href="/settings">Configuración</a>.</p></div>
          </div>
          {data.club.byPosition.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">{data.club.byPosition.map((b) => <Badge key={b.position} color="blue">{b.position} · {b.count}</Badge>)}</div>
          )}
        </Card>
        <Card title="Historial de conexiones">
          {data.events.length === 0 ? <p className="text-sm text-slate-500">Sin eventos.</p> : (
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {data.events.map((e) => (
                <li key={e.id} className="flex gap-2 text-xs">
                  {e.success ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <XCircle className="h-4 w-4 shrink-0 text-rose-400" />}
                  <div><p className="text-slate-300">{e.detail}</p><p className="text-slate-600">{dateTime(e.createdAt)}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4"><Notice tone="info" icon={ExternalLink}>Operaciones de compra y venta: {data.trading.reason}</Notice></div>

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Importar club desde CSV" wide
        footer={<><Button onClick={() => setImportOpen(false)}>Cerrar</Button><Button variant="primary" icon={Upload} onClick={doImport} loading={busy === 'import'} disabled={!csv.trim()}>Importar</Button></>}>
        <p className="mb-3 text-sm text-slate-400">Columnas: <code className="text-accent">name, rating, position</code> (obligatorias) y opcionales <code>nation, club, league, version, quantity, image</code>. Admite separador coma o punto y coma.</p>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await readTextFile(f)); }} />
        <Button icon={FileSpreadsheet} onClick={() => fileRef.current?.click()}>Seleccionar archivo</Button>
        <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={8} className="input mt-3 font-mono text-xs" placeholder={'name,rating,position,nation,club,league\nNombre Jugador,86,CM,España,Club,Liga'} />
        <div className="mt-3"><Toggle checked={replace} onChange={setReplace} label="Reemplazar club actual" description="Marca como fuera del club a los jugadores que no estén en este archivo." /></div>
        {result && (
          <div className="mt-4"><Notice tone={result.errors.length ? 'warning' : 'success'}>{result.imported} jugadores importados.{result.errors.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}</Notice></div>
        )}
      </Modal>
    </>
  );
}
