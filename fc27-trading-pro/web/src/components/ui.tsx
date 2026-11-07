import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Loader2, X, type LucideIcon } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-ink-950 hover:brightness-110 shadow-glow',
  secondary: 'bg-white/[0.06] text-slate-100 hover:bg-white/[0.1] border border-white/10',
  outline: 'border border-accent/40 text-accent hover:bg-accent/10',
  ghost: 'text-slate-300 hover:bg-white/[0.06]',
  danger: 'bg-rose-600 text-white hover:bg-rose-500',
};

export function Button({ variant = 'secondary', loading, icon: Icon, size = 'md', className = '', children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; icon?: LucideIcon; size?: 'sm' | 'md' }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 ${size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2 text-sm'} ${VARIANTS[variant]} ${className}`}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} /> : null}
      {children}
    </button>
  );
}

export function Card({ children, className = '', title, action, subtitle }: { children: ReactNode; className?: string; title?: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <section className={`card p-5 ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-100">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'text-slate-50', delay = 0 }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon; tone?: string; delay?: number }) {
  return (
    <div className="card group relative overflow-hidden p-4 transition hover:-translate-y-0.5 hover:border-accent/25 animate-page-in" style={{ animationDelay: `${delay}ms` }}>
      <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-accent/5 blur-2xl transition group-hover:bg-accent/15" />
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        {Icon && <Icon className="h-4 w-4 text-slate-600 transition group-hover:text-accent" />}
      </div>
      <p className={`num mt-2 text-2xl font-bold tracking-tight ${tone}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

const BADGE: Record<string, string> = {
  green: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/20',
  red: 'bg-rose-500/10 text-rose-300 ring-rose-500/20',
  amber: 'bg-amber-500/10 text-amber-300 ring-amber-500/20',
  blue: 'bg-sky-500/10 text-sky-300 ring-sky-500/20',
  violet: 'bg-violet-500/10 text-violet-300 ring-violet-500/20',
  gray: 'bg-white/5 text-slate-300 ring-white/10',
};
export function Badge({ children, color = 'gray', className = '' }: { children: ReactNode; color?: keyof typeof BADGE; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${BADGE[color]} ${className}`}>{children}</span>;
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`input ${props.className ?? ''}`} />;
}

/** Input numérico controlado que admite vacío mientras se escribe. */
export function NumberInput({ value, onChange, min = 0, step, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { if (Number(text) !== value) setText(String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      min={min}
      step={step ?? 'any'}
      value={text}
      onChange={(e) => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(n)) onChange(n); }}
      onBlur={() => { if (text === '' || !Number.isFinite(Number(text))) { setText(String(value)); } }}
      className={`input num ${rest.className ?? ''}`}
    />
  );
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`input appearance-none bg-[length:16px] pr-8 ${props.className ?? ''}`}>{children}</select>;
}

export function Toggle({ checked, onChange, label, disabled, description }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; description?: ReactNode }) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 rounded-full transition ${checked ? 'bg-accent' : 'bg-ink-600'}`}
      >
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
      {(label || description) && (
        <span>
          {label && <span className="block text-sm text-slate-200">{label}</span>}
          {description && <span className="block text-xs text-slate-500">{description}</span>}
        </span>
      )}
    </label>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={`card animate-page-in max-h-[92vh] w-full overflow-y-auto rounded-b-none border-white/10 bg-ink-850 sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/5 bg-ink-850/95 px-5 py-4 backdrop-blur">
          <h3 className="font-semibold text-slate-100">{title}</h3>
          <button aria-label="Cerrar" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-white/5 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-white/5 px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-accent/10 ring-1 ring-accent/20"><Icon className="h-6 w-6 text-accent" /></div>
      <p className="font-semibold text-slate-200">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-slate-500">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ label = 'Cargando…' }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{label}</div>;
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-4 text-sm text-rose-300">
      {error} {onRetry && <button className="ml-2 underline" onClick={onRetry}>Reintentar</button>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, icon: Icon }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-center gap-3">
        {Icon && <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent/10 ring-1 ring-accent/20"><Icon className="h-5 w-5 text-accent" /></div>}
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode }[] }) {
  return (
    <div className="mb-5 inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-white/5 bg-ink-800/80 p-1">
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${value === t.value ? 'bg-accent/15 text-accent' : 'text-slate-400 hover:text-slate-200'}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Notice({ tone = 'info', icon: Icon, children }: { tone?: 'info' | 'warning' | 'danger' | 'success'; icon?: LucideIcon; children: ReactNode }) {
  const c = { info: 'border-sky-500/20 bg-sky-500/5 text-sky-200', warning: 'border-amber-500/20 bg-amber-500/5 text-amber-200', danger: 'border-rose-500/25 bg-rose-500/5 text-rose-200', success: 'border-emerald-500/20 bg-emerald-500/5 text-emerald-200' }[tone];
  return <div className={`flex gap-3 rounded-xl border p-3.5 text-sm ${c}`}>{Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0" />}<div className="min-w-0">{children}</div></div>;
}

export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="-mx-5 overflow-x-auto"><table className="w-full min-w-[640px]">{children}</table></div>;
}
