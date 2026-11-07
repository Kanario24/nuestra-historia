import { useEffect, useState } from 'react';
import { netProfit, marketTax, isValidPrice, roundDownToStep } from '@fc27/shared';
import { ShoppingCart, BadgeDollarSign } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { coins, toneOf } from '../lib/format';
import type { Player, Trade } from '../lib/types';
import { Button, Field, Modal, Notice, NumberInput, Toggle } from './ui';

function PriceHint({ price }: { price: number }) {
  if (!price || isValidPrice(price)) return null;
  return <span className="text-amber-300">Precio fuera de escalón. Válido más cercano: {coins(roundDownToStep(price), { compact: false })}</span>;
}

/** Registrar una compra realizada en la app oficial (o simulada). */
export function BuyModal({ open, onClose, player, defaultPrice, defaultTarget, onDone }: { open: boolean; onClose: () => void; player: Pick<Player, 'id' | 'name'>; defaultPrice?: number; defaultTarget?: number; onDone: () => void }) {
  const { settings } = useAuth();
  const [price, setPrice] = useState(defaultPrice ?? 0);
  const [target, setTarget] = useState(defaultTarget ?? 0);
  const [executed, setExecuted] = useState(false);
  const [dupConfirm, setDupConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setPrice(defaultPrice ?? 0); setTarget(defaultTarget ?? 0); setExecuted(false); setError(null); setDupConfirm(false); } }, [open, defaultPrice, defaultTarget]);
  const sim = settings?.simulationMode;
  const tax = settings?.taxRate ?? 0.05;

  const submit = async (allowDuplicate = false) => {
    setBusy(true); setError(null);
    try {
      await api.post('/trades/buy', { playerId: player.id, price, targetSellPrice: target || null, executedInOfficialApp: executed, allowDuplicate });
      onDone(); onClose();
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 409 && err.message.includes('duplicada')) setDupConfirm(true);
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Registrar compra · ${player.name}`}
      footer={<><Button onClick={onClose}>Cancelar</Button>
        {dupConfirm && <Button variant="danger" onClick={() => submit(true)} loading={busy}>Registrar igualmente</Button>}
        <Button variant="primary" icon={ShoppingCart} onClick={() => submit(false)} loading={busy} disabled={!price || (!sim && !executed)}>{sim ? 'Registrar (simulación)' : 'Registrar compra'}</Button></>}>
      <div className="space-y-4">
        {sim ? <Notice tone="warning">Modo simulación: la operación se marcará como simulada y no afectará a tu saldo real.</Notice>
          : <Notice tone="info">La plataforma no compra por ti. Registra aquí la compra que has realizado en el juego o en la app oficial de EA.</Notice>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Precio de compra" hint={<PriceHint price={price} />}><NumberInput value={price} onChange={setPrice} step={50} /></Field>
          <Field label="Precio objetivo de venta" hint={<PriceHint price={target} />}><NumberInput value={target} onChange={setTarget} step={50} /></Field>
        </div>
        {price > 0 && target > 0 && (
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/[0.03] p-3 text-center text-xs">
            <div><p className="text-slate-500">Comisión</p><p className="num font-semibold text-slate-200">{coins(marketTax(target, tax), { compact: false })}</p></div>
            <div><p className="text-slate-500">Beneficio neto</p><p className={`num font-semibold ${toneOf(netProfit(price, target, tax))}`}>{coins(netProfit(price, target, tax), { compact: false, sign: true })}</p></div>
            <div><p className="text-slate-500">Rentabilidad</p><p className="num font-semibold text-slate-200">{((netProfit(price, target, tax) / price) * 100).toFixed(1)}%</p></div>
          </div>
        )}
        {!sim && <Toggle checked={executed} onChange={setExecuted} label="He realizado esta compra en el juego / app oficial de EA" />}
        {error && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
      </div>
    </Modal>
  );
}

/** Registrar una venta o listar para venta. */
export function SellModal({ open, onClose, trade, onDone, mode }: { open: boolean; onClose: () => void; trade: Trade | null; onDone: () => void; mode: 'sell' | 'list' }) {
  const { settings } = useAuth();
  const [price, setPrice] = useState(0);
  const [executed, setExecuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && trade) { setPrice(trade.listPrice ?? trade.targetSellPrice ?? trade.currentPrice ?? trade.buyPrice); setExecuted(false); setError(null); } }, [open, trade]);
  if (!trade) return null;
  const tax = settings?.taxRate ?? 0.05;
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      if (mode === 'sell') await api.post(`/trades/${trade.id}/sell`, { price, executedInOfficialApp: executed });
      else await api.post(`/trades/${trade.id}/list`, { price });
      onDone(); onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={`${mode === 'sell' ? 'Registrar venta' : 'Marcar pendiente de venta'} · ${trade.player.name}`}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" icon={BadgeDollarSign} onClick={submit} loading={busy} disabled={!price || (mode === 'sell' && !trade.simulated && !executed)}>Guardar</Button></>}>
      <div className="space-y-4">
        <Field label={mode === 'sell' ? 'Precio de venta conseguido' : 'Precio al que lo has listado'} hint={<PriceHint price={price} />}><NumberInput value={price} onChange={setPrice} step={50} /></Field>
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/[0.03] p-3 text-center text-xs">
          <div><p className="text-slate-500">Compra</p><p className="num font-semibold text-slate-200">{coins(trade.buyPrice, { compact: false })}</p></div>
          <div><p className="text-slate-500">Comisión</p><p className="num font-semibold text-slate-200">{coins(marketTax(price, tax), { compact: false })}</p></div>
          <div><p className="text-slate-500">Beneficio neto</p><p className={`num font-semibold ${toneOf(netProfit(trade.buyPrice, price, tax))}`}>{coins(netProfit(trade.buyPrice, price, tax), { compact: false, sign: true })}</p></div>
        </div>
        {mode === 'sell' && !trade.simulated && <Toggle checked={executed} onChange={setExecuted} label="La venta se ha completado en la app oficial de EA" />}
        {error && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
      </div>
    </Modal>
  );
}
