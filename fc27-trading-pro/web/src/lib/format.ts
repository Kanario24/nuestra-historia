let compact = true;
let unit = 'monedas';
export function setFormatPrefs(p: { compactNumbers: boolean; currencyLabel: string }) {
  compact = p.compactNumbers;
  unit = p.currencyLabel;
}
export const currencyUnit = () => unit;

const full = new Intl.NumberFormat('es-ES');
export function coins(n: number | null | undefined, opts: { sign?: boolean; compact?: boolean } = {}): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const useCompact = opts.compact ?? compact;
  const abs = Math.abs(n);
  let s: string;
  if (useCompact && abs >= 1_000_000) s = `${(abs / 1_000_000).toLocaleString('es-ES', { maximumFractionDigits: 2 })}M`;
  else if (useCompact && abs >= 10_000) s = `${(abs / 1_000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}K`;
  else s = full.format(abs);
  const sign = n < 0 ? '−' : opts.sign && n > 0 ? '+' : '';
  return sign + s;
}
export const fullCoins = (n: number | null | undefined) => coins(n, { compact: false });
export const pct = (n: number | null | undefined, digits = 1, sign = true) =>
  n === null || n === undefined || Number.isNaN(n) ? '—' : `${sign && n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('es-ES', { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;
export const dateTime = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const date = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('es-ES', { dateStyle: 'medium' }) : '—');
export function ago(d: string | Date) {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}
export const toneOf = (n: number | null | undefined) => (n === null || n === undefined || n === 0 ? 'text-slate-300' : n > 0 ? 'text-emerald-400' : 'text-rose-400');

/** Paleta de gráficos (modo oscuro validado). */
export const CHART = {
  s1: '#3987e5', s2: '#d95926', s3: '#199e70', neg: '#e66767',
  grid: '#2c2c2a', axis: '#383835', muted: '#898781', text: '#c3c2b7',
};
