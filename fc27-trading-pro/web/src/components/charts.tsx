import type { ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CHART, coins } from '../lib/format';

const axis = { stroke: CHART.axis, tick: { fill: CHART.muted, fontSize: 11 }, tickLine: false, axisLine: { stroke: CHART.axis } } as const;
const shortDate = (d: string) => new Date(d + (d.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });

type Row = Record<string, unknown>;
function Tip({ active, payload, label, fmt }: { active?: boolean; payload?: { name: string; value: number; color: string; dataKey: string }[]; label?: string; fmt: (k: string, v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-white/10 bg-ink-800/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <p className="mb-1 font-semibold text-slate-200">{label && label.length >= 10 ? new Date(label.slice(0, 10) + 'T00:00:00').toLocaleDateString('es-ES', { dateStyle: 'medium' }) : label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-slate-300">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}: <span className="num font-semibold text-slate-100">{fmt(p.dataKey, p.value)}</span>
        </p>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return <div className="mb-2 flex flex-wrap gap-4 text-xs text-slate-400">{items.map((i) => <span key={i.label} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: i.color }} />{i.label}</span>)}</div>;
}

export function ChartFrame({ height = 240, children, empty }: { height?: number; children: ReactNode; empty?: ReactNode }) {
  if (empty) return <div className="grid place-items-center rounded-xl border border-dashed border-white/10 text-center text-sm text-slate-500" style={{ height }}>{empty}</div>;
  return <div style={{ height }}>{children}</div>;
}

export function CapitalChart({ data }: { data: Row[] }) {
  return (
    <ResponsiveContainer>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs><linearGradient id="cap" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={CHART.s1} stopOpacity={0.35} /><stop offset="100%" stopColor={CHART.s1} stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="date" {...axis} tickFormatter={shortDate} minTickGap={24} />
        <YAxis {...axis} width={56} tickFormatter={(v) => coins(v)} domain={['auto', 'auto']} />
        <Tooltip cursor={{ stroke: CHART.muted, strokeDasharray: '3 3' }} content={<Tip fmt={(_, v) => coins(v, { compact: false })} />} />
        <Area type="monotone" dataKey="capital" name="Capital" stroke={CHART.s1} strokeWidth={2} fill="url(#cap)" activeDot={{ r: 4, strokeWidth: 2, stroke: '#1a1a19' }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function ProfitBars({ data }: { data: Row[] }) {
  return (
    <ResponsiveContainer>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="date" {...axis} tickFormatter={shortDate} minTickGap={24} />
        <YAxis {...axis} width={56} tickFormatter={(v) => coins(v)} />
        <ReferenceLine y={0} stroke={CHART.axis} />
        <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} content={<Tip fmt={(_, v) => coins(v, { compact: false, sign: true })} />} />
        <Bar dataKey="profit" name="Beneficio neto" radius={[4, 4, 0, 0]} maxBarSize={22}>
          {data.map((d, i) => <Cell key={i} fill={(d.profit as number) < 0 ? CHART.neg : CHART.s1} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function BuySellBars({ data }: { data: Row[] }) {
  return (
    <ResponsiveContainer>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="date" {...axis} tickFormatter={shortDate} minTickGap={24} />
        <YAxis {...axis} width={32} allowDecimals={false} />
        <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} content={<Tip fmt={(_, v) => String(v)} />} />
        <Bar dataKey="buys" name="Compras" fill={CHART.s1} radius={[4, 4, 0, 0]} maxBarSize={12} />
        <Bar dataKey="sells" name="Ventas" fill={CHART.s2} radius={[4, 4, 0, 0]} maxBarSize={12} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function StrategyBars({ data }: { data: { name: string; profit: number; trades: number }[] }) {
  return (
    <ResponsiveContainer>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={CHART.grid} horizontal={false} />
        <XAxis type="number" {...axis} tickFormatter={(v) => coins(v)} />
        <YAxis type="category" dataKey="name" {...axis} width={110} />
        <ReferenceLine x={0} stroke={CHART.axis} />
        <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} content={<Tip fmt={(_, v) => coins(v, { compact: false, sign: true })} />} />
        <Bar dataKey="profit" name="Beneficio neto" radius={4} maxBarSize={18}>
          {data.map((d, i) => <Cell key={i} fill={d.profit < 0 ? CHART.neg : CHART.s1} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MarketIndexChart({ data }: { data: Row[] }) {
  return (
    <ResponsiveContainer>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="date" {...axis} tickFormatter={shortDate} minTickGap={24} />
        <YAxis {...axis} width={40} domain={['auto', 'auto']} />
        <ReferenceLine y={100} stroke={CHART.muted} strokeDasharray="4 4" />
        <Tooltip cursor={{ stroke: CHART.muted, strokeDasharray: '3 3' }} content={<Tip fmt={(_, v) => v.toFixed(2)} />} />
        <Line type="monotone" dataKey="index" name="Índice (base 100)" stroke={CHART.s1} strokeWidth={2} dot={false} connectNulls activeDot={{ r: 4 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function PriceHistoryChart({ data, buy, sell }: { data: { observedAt: string; price: number }[]; buy?: number; sell?: number }) {
  const rows = data.map((d) => ({ date: d.observedAt, price: d.price }));
  return (
    <ResponsiveContainer>
      <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="date" {...axis} tickFormatter={(d) => new Date(d).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} minTickGap={30} />
        <YAxis {...axis} width={56} tickFormatter={(v) => coins(v)} domain={['auto', 'auto']} />
        {buy && <ReferenceLine y={buy} stroke={CHART.s3} strokeDasharray="4 4" label={{ value: 'Compra rec.', fill: CHART.text, fontSize: 10, position: 'insideBottomLeft' }} />}
        {sell && <ReferenceLine y={sell} stroke={CHART.s2} strokeDasharray="4 4" label={{ value: 'Venta rec.', fill: CHART.text, fontSize: 10, position: 'insideTopLeft' }} />}
        <Tooltip cursor={{ stroke: CHART.muted, strokeDasharray: '3 3' }} content={<Tip fmt={(_, v) => coins(v, { compact: false })} />} />
        <Line type="monotone" dataKey="price" name="Precio" stroke={CHART.s1} strokeWidth={2} dot={rows.length < 40 ? { r: 3, fill: CHART.s1, stroke: '#1a1a19', strokeWidth: 2 } : false} activeDot={{ r: 5 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
