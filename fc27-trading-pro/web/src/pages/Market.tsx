import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Plus, Star, Upload, SlidersHorizontal, FileSpreadsheet, TrendingDown, TrendingUp, Users, RotateCcw } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useApi } from '../lib/hooks';
import { coins, pct, toneOf, ago } from '../lib/format';
import { readTextFile } from '../lib/file';
import type { PlayerRow } from '../lib/types';
import { useRealtime } from '../lib/realtime';
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, Notice, PageHeader, Select, Spinner } from '../components/ui';
import { PlayerCard } from '../components/PlayerCard';
import { PlayerForm } from '../components/PlayerForm';

interface Resp { players: PlayerRow[]; facets: { positions: string[]; leagues: string[]; nations: string[] } }
const INITIAL = { q: '', minRating: '', maxRating: '', position: '', league: '', nation: '', minPrice: '', maxPrice: '', minProfit: '', favorites: '', inClub: '', sort: 'rating', dir: 'desc' };

export default function Market() {
  const [f, setF] = useState(INITIAL);
  const [showFilters, setShowFilters] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const { data, error, loading, reload } = useApi<Resp>(`/market/players${qs(f)}`);
  const { toast } = useRealtime();
  const nav = useNavigate();

  const set = (k: keyof typeof INITIAL) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const fav = async (p: PlayerRow) => { await api.post(`/market/players/${p.id}/favorite`); reload(); };
  const activeFilters = Object.entries(f).filter(([k, v]) => v && !['sort', 'dir', 'q'].includes(k)).length;

  return (
    <>
      <PageHeader icon={Search} title="Player Market" subtitle="Catálogo de jugadores con análisis calculado a partir de precios registrados por ti."
        actions={<><Button icon={Upload} onClick={() => setImportOpen(true)}>Importar precios</Button><Button variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>Añadir jugador</Button></>} />

      <Card className="mb-4 !p-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><Input className="pl-9" placeholder="Buscar por nombre…" value={f.q} onChange={set('q')} /></div>
          <Select value={`${f.sort}:${f.dir}`} onChange={(e) => { const [sort, dir] = e.target.value.split(':'); setF({ ...f, sort, dir }); }} className="!w-auto">
            <option value="rating:desc">Valoración ↓</option><option value="price:desc">Precio ↓</option><option value="price:asc">Precio ↑</option>
            <option value="profit:desc">Beneficio estimado ↓</option><option value="roi:desc">Rentabilidad ↓</option><option value="change:asc">Mayor caída</option><option value="change:desc">Mayor subida</option><option value="name:asc">Nombre A-Z</option>
          </Select>
          <Button icon={Star} variant={f.favorites ? 'outline' : 'secondary'} onClick={() => setF({ ...f, favorites: f.favorites ? '' : 'true' })}>Favoritos</Button>
          <Button icon={SlidersHorizontal} variant={showFilters ? 'outline' : 'secondary'} onClick={() => setShowFilters(!showFilters)}>Filtros{activeFilters ? ` (${activeFilters})` : ''}</Button>
          {activeFilters > 0 && <Button icon={RotateCcw} variant="ghost" onClick={() => setF({ ...INITIAL, q: f.q })}>Limpiar</Button>}
        </div>
        {showFilters && (
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/5 pt-4 md:grid-cols-4 xl:grid-cols-8">
            <Field label="Val. mín."><Input type="number" value={f.minRating} onChange={set('minRating')} min={1} max={99} /></Field>
            <Field label="Val. máx."><Input type="number" value={f.maxRating} onChange={set('maxRating')} min={1} max={99} /></Field>
            <Field label="Posición"><Select value={f.position} onChange={set('position')}><option value="">Todas</option>{data?.facets.positions.map((p) => <option key={p}>{p}</option>)}</Select></Field>
            <Field label="Liga"><Select value={f.league} onChange={set('league')}><option value="">Todas</option>{data?.facets.leagues.map((p) => <option key={p}>{p}</option>)}</Select></Field>
            <Field label="Nacionalidad"><Select value={f.nation} onChange={set('nation')}><option value="">Todas</option>{data?.facets.nations.map((p) => <option key={p}>{p}</option>)}</Select></Field>
            <Field label="Precio mín."><Input type="number" value={f.minPrice} onChange={set('minPrice')} /></Field>
            <Field label="Precio máx."><Input type="number" value={f.maxPrice} onChange={set('maxPrice')} /></Field>
            <Field label="Beneficio pot. mín."><Input type="number" value={f.minProfit} onChange={set('minProfit')} /></Field>
            <label className="col-span-2 flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={f.inClub === 'true'} onChange={(e) => setF({ ...f, inClub: e.target.checked ? 'true' : '' })} className="accent-emerald-500" />Sólo jugadores de mi club</label>
          </div>
        )}
      </Card>

      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data ? <Spinner /> : data.players.length === 0 ? (
        <Card><EmptyState icon={Users} title={Object.values(f).some((v, i) => v !== Object.values(INITIAL)[i]) ? 'Ningún jugador coincide con los filtros' : 'Tu catálogo está vacío'}
          action={<div className="flex gap-2"><Button variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>Añadir jugador</Button><Link to="/connect"><Button icon={Upload}>Importar club</Button></Link></div>}>
          Añade los jugadores que quieras seguir y registra los precios que observas en el mercado oficial. Las recomendaciones requieren al menos 3 observaciones.
        </EmptyState></Card>
      ) : (
        <Card className={`!p-0 ${loading ? 'opacity-70' : ''}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px]">
              <thead><tr className="border-b border-white/5">
                <th className="th pl-5">Jugador</th><th className="th">Liga / Club</th><th className="th text-right">Actual</th><th className="th text-right">Mín · Media · Máx</th><th className="th text-right">Tendencia</th>
                <th className="th text-right">Compra rec.</th><th className="th text-right">Venta rec.</th><th className="th text-right">Benef. neto</th><th className="th text-right">Rent.</th><th className="th pr-5" />
              </tr></thead>
              <tbody>
                {data.players.map((p) => (
                  <tr key={p.id} className="tr cursor-pointer" onClick={() => nav(`/market/${p.id}`)}>
                    <td className="td pl-5"><div className="flex items-center gap-3"><PlayerCard player={p} size="sm" /><div><p className="font-semibold text-slate-100">{p.name}</p><p className="text-xs text-slate-500">{p.position} · {p.nation || '—'}{p.version ? ` · ${p.version}` : ''}</p></div>{p.inClub && <Badge color="violet">Club</Badge>}{p.hasPlan && <Badge color="blue">Plan</Badge>}</div></td>
                    <td className="td text-xs text-slate-400">{p.league || '—'}<br />{p.club || '—'}</td>
                    <td className="td num text-right font-semibold text-white">{p.stats ? coins(p.stats.current) : <span className="text-xs font-normal text-slate-500">Sin datos</span>}{p.stats && <p className="text-[10px] font-normal text-slate-600">{ago(p.stats.lastObservedAt)}</p>}</td>
                    <td className="td num text-right text-xs text-slate-400">{p.stats ? `${coins(p.stats.min)} · ${coins(p.stats.avg)} · ${coins(p.stats.max)}` : '—'}</td>
                    <td className={`td num text-right text-sm ${toneOf(p.stats?.changePct)}`}>{p.stats && p.stats.count > 1 ? <span className="inline-flex items-center gap-1">{p.stats.changePct >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}{pct(p.stats.changePct)}</span> : '—'}</td>
                    <td className="td num text-right text-slate-200">{p.recommendation ? coins(p.recommendation.buy) : <span className="text-xs text-slate-600">{p.stats ? `${p.stats.count}/3 obs.` : '—'}</span>}</td>
                    <td className="td num text-right text-slate-200">{p.recommendation ? coins(p.recommendation.sell) : '—'}</td>
                    <td className={`td num text-right font-semibold ${toneOf(p.recommendation?.netProfit)}`}>{p.recommendation ? coins(p.recommendation.netProfit, { sign: true }) : '—'}</td>
                    <td className={`td num text-right ${toneOf(p.recommendation?.roiPct)}`}>{p.recommendation ? pct(p.recommendation.roiPct) : '—'}</td>
                    <td className="td pr-5 text-right"><button aria-label="Favorito" onClick={(e) => { e.stopPropagation(); void fav(p); }} className="rounded-lg p-1.5 hover:bg-white/5"><Star className={`h-4 w-4 ${p.isFavorite ? 'fill-amber-400 text-amber-400' : 'text-slate-600'}`} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-white/5 px-5 py-3 text-xs text-slate-500">{data.players.length} jugadores · Recomendaciones = mediana de los últimos 30 días con descuento configurable; beneficio neto ya descuenta la comisión del mercado.</p>
        </Card>
      )}

      <PlayerForm open={addOpen} onClose={() => setAddOpen(false)} onSaved={(p) => { toast({ title: 'Jugador añadido', body: p.name, severity: 'success' }); nav(`/market/${p.id}`); }} />
      <ImportPrices open={importOpen} onClose={() => setImportOpen(false)} onDone={reload} />
    </>
  );
}

function ImportPrices({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [csv, setCsv] = useState('');
  const [res, setRes] = useState<{ imported: number; errors: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const run = async () => {
    setBusy(true); setErr(null);
    try { const r = await api.post<{ imported: number; errors: string[] }>('/market/import/prices', { csv }); setRes(r); onDone(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Importar históricos de precios (CSV)" wide
      footer={<><Button onClick={onClose}>Cerrar</Button><Button variant="primary" onClick={run} loading={busy} disabled={!csv.trim()}>Importar</Button></>}>
      <Notice tone="info">Columnas: <code>name, rating, price</code> y opcionales <code>date</code> (ISO) y <code>version</code>. Los jugadores deben existir en tu catálogo. Usa sólo datos que tengas derecho a utilizar.</Notice>
      <input ref={ref} type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await readTextFile(f)); }} />
      <Button className="mt-3" icon={FileSpreadsheet} onClick={() => ref.current?.click()}>Seleccionar archivo</Button>
      <textarea rows={8} value={csv} onChange={(e) => setCsv(e.target.value)} className="input mt-3 font-mono text-xs" placeholder={'name,rating,price,date\nNombre Jugador,86,24500,2026-11-05T18:00:00Z'} />
      {err && <p className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{err}</p>}
      {res && <div className="mt-3"><Notice tone={res.errors.length ? 'warning' : 'success'}>{res.imported} precios importados.{res.errors.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs">{res.errors.map((e) => <li key={e}>{e}</li>)}</ul>}</Notice></div>}
    </Modal>
  );
}
