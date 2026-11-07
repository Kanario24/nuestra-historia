import { useState } from 'react';
import type { Player } from '../lib/types';

/** Carta del jugador: usa la imagen que el usuario haya registrado; si no hay, una carta tipográfica. */
export function PlayerCard({ player, size = 'md' }: { player: Pick<Player, 'name' | 'rating' | 'position' | 'imageUrl' | 'nation'>; size?: 'sm' | 'md' | 'lg' }) {
  const [broken, setBroken] = useState(false);
  const dims = { sm: 'h-11 w-9 text-[10px]', md: 'h-16 w-12 text-xs', lg: 'h-40 w-28 text-base' }[size];
  if (player.imageUrl && !broken) {
    return <img src={player.imageUrl} alt={player.name} onError={() => setBroken(true)} loading="lazy" referrerPolicy="no-referrer" className={`${dims} shrink-0 rounded-lg object-contain`} />;
  }
  const tier = player.rating >= 85 ? 'from-amber-300 via-yellow-500 to-amber-700' : player.rating >= 75 ? 'from-amber-200 via-yellow-600 to-yellow-800' : player.rating >= 65 ? 'from-slate-200 via-slate-400 to-slate-600' : 'from-orange-300 via-orange-600 to-orange-900';
  return (
    <div className={`${dims} relative shrink-0 overflow-hidden rounded-lg bg-gradient-to-br ${tier} p-[1.5px] shadow-lg`}>
      <div className="flex h-full w-full flex-col items-center justify-between rounded-[7px] bg-gradient-to-b from-black/30 to-black/70 py-1 text-white">
        <span className="font-black leading-none">{player.rating}</span>
        {size === 'lg' && <span className="px-1 text-center text-sm font-bold leading-tight">{player.name}</span>}
        <span className="font-bold leading-none opacity-90">{player.position}</span>
      </div>
    </div>
  );
}
