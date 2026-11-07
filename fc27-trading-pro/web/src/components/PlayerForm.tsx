import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Player } from '../lib/types';
import { Button, Field, Input, Modal, NumberInput } from './ui';

const EMPTY = { name: '', rating: 80, position: 'ST', nation: '', club: '', league: '', version: '', imageUrl: '' };

export function PlayerForm({ open, onClose, onSaved, player }: { open: boolean; onClose: () => void; onSaved: (p: Player) => void; player?: Player | null }) {
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) { setF(player ? { ...EMPTY, ...player, imageUrl: player.imageUrl ?? '' } : EMPTY); setError(null); }
  }, [open, player]);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const body = { name: f.name, rating: f.rating, position: f.position, nation: f.nation, club: f.club, league: f.league, version: f.version, imageUrl: f.imageUrl || null };
      const r = player ? await api.put<{ player: Player }>(`/market/players/${player.id}`, body) : await api.post<{ player: Player }>('/market/players', body);
      onSaved(r.player); onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open={open} onClose={onClose} title={player ? 'Editar jugador' : 'Añadir jugador al catálogo'}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save} loading={busy} disabled={!f.name}>Guardar</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nombre" className="col-span-2"><Input value={f.name} onChange={set('name')} /></Field>
        <Field label="Valoración"><NumberInput value={f.rating} onChange={(n) => setF({ ...f, rating: Math.round(n) })} min={1} max={99} step={1} /></Field>
        <Field label="Posición"><Input value={f.position} onChange={set('position')} maxLength={5} placeholder="ST, CM, CB…" /></Field>
        <Field label="Nacionalidad"><Input value={f.nation} onChange={set('nation')} /></Field>
        <Field label="Club"><Input value={f.club} onChange={set('club')} /></Field>
        <Field label="Liga"><Input value={f.league} onChange={set('league')} /></Field>
        <Field label="Versión de carta" hint="Ej. Oro, TOTW… (distingue cartas del mismo jugador)"><Input value={f.version} onChange={set('version')} /></Field>
        <Field label="URL de imagen de la carta (https)" className="col-span-2" hint="Opcional. Usa una imagen que tengas derecho a mostrar."><Input value={f.imageUrl} onChange={set('imageUrl')} placeholder="https://…" /></Field>
      </div>
      {error && <p className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
    </Modal>
  );
}
