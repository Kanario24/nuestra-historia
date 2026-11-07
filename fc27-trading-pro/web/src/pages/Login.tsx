import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LineChart, ShieldCheck, Zap } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Brand } from '../components/Layout';
import { Button, Field, Input } from '../components/ui';

export function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await register(form.name, form.email, form.password);
      nav(loc.state?.from ?? '/', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden border-r border-white/5 lg:block">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:48px_48px]" />
        <div className="absolute -left-32 top-1/3 h-96 w-96 rounded-full bg-accent/20 blur-[120px]" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <Brand />
          <div className="max-w-lg">
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-white">Analiza el mercado de Ultimate Team con <span className="text-accent">disciplina de trader</span>.</h1>
            <p className="mt-4 text-slate-400">Estrategias configurables, presupuestos estrictos, comisiones siempre descontadas y control total de cada operación.</p>
            <div className="mt-10 grid gap-4">
              {[
                { icon: LineChart, t: 'Análisis con datos reales', d: 'Recomendaciones calculadas sólo con precios que registras o importas.' },
                { icon: Zap, t: 'Motor de 7 estrategias', d: 'Detecta oportunidades y calcula el beneficio neto tras el 5% de comisión.' },
                { icon: ShieldCheck, t: 'Respeta las normas de EA', d: 'Sin bots ni automatización no autorizada: tú ejecutas por los canales oficiales.' },
              ].map(({ icon: Icon, t, d }) => (
                <div key={t} className="flex gap-4"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/5 ring-1 ring-white/10"><Icon className="h-5 w-5 text-accent" /></div><div><p className="font-semibold text-slate-100">{t}</p><p className="text-sm text-slate-500">{d}</p></div></div>
              ))}
            </div>
          </div>
          <p className="text-xs text-slate-600">Software independiente. No afiliado a Electronic Arts. EA SPORTS FC es marca de Electronic Arts Inc.</p>
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="card w-full max-w-sm animate-page-in p-7">
          <div className="mb-6 lg:hidden"><Brand /></div>
          <h2 className="text-xl font-bold text-white">{mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</h2>
          <p className="mb-6 mt-1 text-sm text-slate-500">{mode === 'login' ? 'Accede a tu panel de trading.' : 'La primera cuenta creada es la de administrador.'}</p>
          <div className="space-y-4">
            {mode === 'register' && <Field label="Nombre"><Input required minLength={2} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>}
            <Field label="Email"><Input required type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Contraseña" hint={mode === 'register' ? 'Mínimo 10 caracteres, con letras y números.' : undefined}>
              <Input required type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 10 : 1} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            <p className="text-[11px] text-slate-500">Esta es la cuenta de FC27 Trading Pro. Nunca introduzcas aquí tu contraseña de EA.</p>
            {error && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
            <Button type="submit" variant="primary" className="w-full" loading={busy}>{mode === 'login' ? 'Entrar' : 'Crear cuenta'}</Button>
          </div>
          <p className="mt-6 text-center text-sm text-slate-500">
            {mode === 'login' ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
            <button type="button" className="font-semibold text-accent hover:underline" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>{mode === 'login' ? 'Regístrate' : 'Inicia sesión'}</button>
          </p>
        </form>
      </div>
    </div>
  );
}
