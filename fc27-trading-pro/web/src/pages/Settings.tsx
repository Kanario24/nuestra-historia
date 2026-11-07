import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Settings as SettingsIcon, Save, Send, Scale, KeyRound, Link2, Timer, Cpu } from 'lucide-react';
import { api } from '../lib/api';
import { useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useRealtime } from '../lib/realtime';
import { coins } from '../lib/format';
import type { Settings } from '../lib/types';
import { Button, Card, ErrorBox, Field, Input, NumberInput, PageHeader, Select, Spinner, Toggle } from '../components/ui';

const ACCENTS = [{ id: 'emerald', c: '#10b981' }, { id: 'cyan', c: '#06b6d4' }, { id: 'violet', c: '#8b5cf6' }, { id: 'amber', c: '#f59e0b' }];

export default function SettingsPage() {
  const { data, error, reload } = useApi<{ settings: Settings; notificationTypes: Record<string, string> }>('/settings');
  const { refreshSettings } = useAuth();
  const { toast } = useRealtime();
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState(0);
  const [pw, setPw] = useState({ current: '', next: '' });
  useEffect(() => { if (data) setS(data.settings); }, [data]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data || !s) return <Spinner />;

  const dirty = JSON.stringify(s) !== JSON.stringify(data.settings);
  const save = async () => {
    setBusy(true);
    try {
      const { operationMode, simulationMode, emergencyStop, coinAdjustment, ...rest } = s;
      void operationMode; void simulationMode; void emergencyStop; void coinAdjustment;
      const { updatedAt, userId, ...body } = rest as Settings & { updatedAt?: string; userId?: string };
      void updatedAt; void userId;
      await api.put('/settings', { ...body, discordWebhookUrl: body.discordWebhookUrl || null });
      await refreshSettings(); await reload();
      toast({ title: 'Configuración guardada', severity: 'success' });
    } catch (e) { toast({ title: 'No se pudo guardar', body: (e as Error).message, severity: 'error' }); } finally { setBusy(false); }
  };
  const syncBalance = async () => {
    try { await api.post('/settings/sync-balance', { actualBalance: balance }); toast({ title: 'Saldo conciliado', body: `Saldo establecido en ${coins(balance, { compact: false })}`, severity: 'success' }); reload(); }
    catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); }
  };
  const testDiscord = async () => {
    try { await api.post('/settings/discord/test'); toast({ title: 'Mensaje de prueba enviado a Discord', severity: 'success' }); } catch (e) { toast({ title: 'Discord', body: (e as Error).message, severity: 'error' }); }
  };
  const changePw = async () => {
    try { await api.post('/auth/password', pw); setPw({ current: '', next: '' }); toast({ title: 'Contraseña cambiada', severity: 'success' }); } catch (e) { toast({ title: 'Error', body: (e as Error).message, severity: 'error' }); }
  };
  const n = (k: keyof Settings, round = true) => (v: number) => setS({ ...s, [k]: round ? Math.round(v) : v });

  return (
    <>
      <PageHeader icon={SettingsIcon} title="Configuración" subtitle="Preferencias generales, límites y notificaciones."
        actions={<Button variant="primary" icon={Save} onClick={save} loading={busy} disabled={!dirty}>Guardar cambios</Button>} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="General">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Moneda de referencia"><Select value={s.currencyLabel} onChange={(e) => setS({ ...s, currencyLabel: e.target.value })}><option value="monedas">Monedas</option><option value="coins">Coins</option><option value="FC Coins">FC Coins</option></Select></Field>
            <Field label="Plataforma de precios"><Select value={s.platform} onChange={(e) => setS({ ...s, platform: e.target.value as Settings['platform'] })}><option value="PS">PlayStation</option><option value="XBOX">Xbox</option><option value="PC">PC</option></Select></Field>
            <Field label="Capital inicial"><NumberInput value={s.initialCapital} onChange={n('initialCapital')} step={1000} /></Field>
            <Field label="Comisión del mercado (%)" hint="EA retiene el 5% de cada venta"><NumberInput value={Number((s.taxRate * 100).toFixed(2))} onChange={(v) => setS({ ...s, taxRate: v / 100 })} step={0.5} /></Field>
          </div>
        </Card>

        <Card title={<span className="inline-flex items-center gap-2"><Scale className="h-4 w-4 text-accent" />Conciliar saldo real</span>} subtitle="Sin API autorizada no podemos leer tus monedas de EA. Introduce el saldo que ves en el juego.">
          <div className="flex gap-2"><NumberInput value={balance} onChange={(v) => setBalance(Math.round(v))} step={1000} /><Button onClick={syncBalance} disabled={balance <= 0}>Conciliar</Button></div>
          <p className="mt-2 text-xs text-slate-500">Ajuste actual aplicado: {coins(s.coinAdjustment, { compact: false, sign: true })}. Las compras y ventas registradas actualizan el saldo automáticamente.</p>
        </Card>

        <Card title={<span className="inline-flex items-center gap-2"><Cpu className="h-4 w-4 text-accent" />Estrategias predeterminadas</span>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Descuento de compra recomendado (%)" hint="Sobre la mediana de 30 días"><NumberInput value={Number((s.defaultBuyDiscount * 100).toFixed(2))} onChange={(v) => setS({ ...s, defaultBuyDiscount: v / 100 })} step={0.5} /></Field>
            <Field label="Beneficio mínimo por defecto"><NumberInput value={s.defaultMinProfit} onChange={n('defaultMinProfit')} step={50} /></Field>
          </div>
        </Card>

        <Card title="Preferencias visuales">
          <div className="space-y-4">
            <div><span className="label">Color de acento</span><div className="flex gap-2">{ACCENTS.map((a) => <button key={a.id} aria-label={a.id} onClick={() => setS({ ...s, accent: a.id })} className={`h-8 w-8 rounded-full ring-2 ring-offset-2 ring-offset-ink-850 transition ${s.accent === a.id ? 'ring-white' : 'ring-transparent'}`} style={{ background: a.c }} />)}</div></div>
            <Toggle checked={s.compactNumbers} onChange={(v) => setS({ ...s, compactNumbers: v })} label="Números compactos" description="Muestra 25,5K en lugar de 25.500" />
            <Toggle checked={s.reducedMotion} onChange={(v) => setS({ ...s, reducedMotion: v })} label="Reducir animaciones" />
          </div>
        </Card>

        <Card title="Límites de operación" subtitle="0 = sin límite. También editables en Purchase Manager.">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Presupuesto máximo"><NumberInput value={s.totalBudget} onChange={n('totalBudget')} step={1000} /></Field>
            <Field label="Capital reservado"><NumberInput value={s.reservedCapital} onChange={n('reservedCapital')} step={1000} /></Field>
            <Field label="Máx. por operación"><NumberInput value={s.maxPerOperation} onChange={n('maxPerOperation')} step={1000} /></Field>
            <Field label="Máx. por jugador"><NumberInput value={s.maxPerPlayer} onChange={n('maxPerPlayer')} step={1000} /></Field>
            <Field label="Operaciones simultáneas"><NumberInput value={s.maxConcurrentOps} onChange={n('maxConcurrentOps')} step={1} /></Field>
            <Field label="Compras por día"><NumberInput value={s.dailyPurchaseLimit} onChange={n('dailyPurchaseLimit')} step={1} /></Field>
          </div>
        </Card>

        <Card title="Seguridad">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Parar tras N errores seguidos"><NumberInput value={s.maxConsecutiveErrors} onChange={n('maxConsecutiveErrors')} min={1} step={1} /></Field>
            <Field label="Umbral de anomalía (%)"><NumberInput value={s.anomalyThresholdPct} onChange={n('anomalyThresholdPct', false)} min={5} /></Field>
            <Field label="Ventana anti-duplicados (s)"><NumberInput value={s.duplicateWindowSec} onChange={n('duplicateWindowSec')} step={10} /></Field>
            <div className="flex items-end"><Toggle checked={s.requireConfirmation} onChange={(v) => setS({ ...s, requireConfirmation: v })} label="Confirmación previa" description="Pedir confirmación antes de registrar operaciones simuladas" /></div>
          </div>
        </Card>

        <Card className="xl:col-span-2" title="Notificaciones">
          <div className="-mx-5 overflow-x-auto"><table className="w-full min-w-[420px]">
            <thead><tr><th className="th pl-5">Evento</th><th className="th text-center">En la app</th><th className="th pr-5 text-center">Discord</th></tr></thead>
            <tbody>{Object.entries(data.notificationTypes).map(([k, label]) => (
              <tr key={k} className="tr"><td className="td pl-5 text-slate-300">{label}</td>
                <td className="td"><div className="flex justify-center"><Toggle checked={s.notificationPrefs[k]?.inApp ?? true} onChange={(v) => setS({ ...s, notificationPrefs: { ...s.notificationPrefs, [k]: { ...s.notificationPrefs[k], inApp: v } } })} /></div></td>
                <td className="td pr-5"><div className="flex justify-center"><Toggle disabled={!s.discordWebhookUrl} checked={s.notificationPrefs[k]?.discord ?? false} onChange={(v) => setS({ ...s, notificationPrefs: { ...s.notificationPrefs, [k]: { ...s.notificationPrefs[k], discord: v } } })} /></div></td></tr>
            ))}</tbody>
          </table></div>
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <Field label="Webhook de Discord" className="min-w-[260px] flex-1" hint="Discord → Ajustes del canal → Integraciones → Webhooks"><Input value={s.discordWebhookUrl ?? ''} onChange={(e) => setS({ ...s, discordWebhookUrl: e.target.value })} placeholder="https://discord.com/api/webhooks/…" /></Field>
            <Button icon={Send} onClick={testDiscord} disabled={!data.settings.discordWebhookUrl || dirty} title={dirty ? 'Guarda antes de probar' : undefined}>Probar</Button>
          </div>
        </Card>

        <Card title="Accesos rápidos">
          <div className="grid gap-2">
            <Link to="/connect" className="flex items-center gap-3 rounded-xl bg-white/[0.03] p-3 text-sm text-slate-300 hover:bg-white/[0.06]"><Link2 className="h-4 w-4 text-accent" />Cuenta EA conectada y plataforma</Link>
            <Link to="/sessions" className="flex items-center gap-3 rounded-xl bg-white/[0.03] p-3 text-sm text-slate-300 hover:bg-white/[0.06]"><Timer className="h-4 w-4 text-accent" />Configuración de sesiones</Link>
          </div>
        </Card>
        <Card title={<span className="inline-flex items-center gap-2"><KeyRound className="h-4 w-4 text-accent" />Contraseña de FC27 Trading Pro</span>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Actual"><Input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
            <Field label="Nueva"><Input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
          </div>
          <Button className="mt-3" onClick={changePw} disabled={!pw.current || pw.next.length < 10}>Cambiar contraseña</Button>
        </Card>
      </div>
    </>
  );
}
