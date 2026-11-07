/**
 * Registro de integraciones con EA SPORTS FC.
 *
 * Situación verificada (noviembre de 2026):
 *  - EA ofrece la "FC Community API": acceso de SÓLO LECTURA a datos de Ultimate Team
 *    (jugadores, formaciones, tácticas) mediante un flujo de autorización de EA, pero
 *    únicamente para sitios aprobados (FUT.GG, FUTWIZ, FUTBIN). EA indica que no acepta
 *    nuevas solicitudes de otros sitios.
 *  - No existe ninguna API autorizada para comprar o vender en el mercado de transferencias.
 *    Las reglas de EA prohíben bots, automatización y auto-buyers.
 *
 * Por ello todos los proveedores remotos aparecen como no disponibles y la ejecución
 * automática está bloqueada. Cuando EA autorice una integración, basta con implementar
 * `EaIntegrationProvider` y registrarla aquí: el resto de la plataforma consulta
 * `capabilities` y se adapta sin cambios.
 */

export interface ProviderCapabilities {
  oauth: boolean;
  readClub: boolean;
  readCoins: boolean;
  readMarketPrices: boolean;
  executeTrades: boolean;
}

export interface ClubItem {
  name: string;
  rating: number;
  position: string;
  nation?: string;
  club?: string;
  league?: string;
  eaItemId?: string;
}

export interface EaIntegrationProvider {
  id: string;
  name: string;
  description: string;
  available: boolean;
  unavailableReason?: string;
  capabilities: ProviderCapabilities;
  /** URL de autorización OAuth (sólo si available && capabilities.oauth). */
  authorizationUrl?(state: string): string;
  fetchClub?(accessToken: string): Promise<ClubItem[]>;
  fetchCoins?(accessToken: string): Promise<number>;
}

const NONE: ProviderCapabilities = { oauth: false, readClub: false, readCoins: false, readMarketPrices: false, executeTrades: false };

export const providers: EaIntegrationProvider[] = [
  {
    id: 'ea-fc-community-api',
    name: 'EA FC Community API',
    description: 'Autorización oficial de EA para que sitios aprobados lean datos de tu club de Ultimate Team (sólo lectura).',
    available: false,
    unavailableReason:
      'EA sólo concede acceso a sitios comunitarios aprobados (FUT.GG, FUTWIZ, FUTBIN) y actualmente no acepta nuevas solicitudes. Esta plataforma no está autorizada, así que no puede mostrarte un inicio de sesión de EA.',
    capabilities: { ...NONE, oauth: true, readClub: true },
  },
  {
    id: 'ea-transfer-market-trading',
    name: 'Ejecución de compras/ventas',
    description: 'Compra y venta automática en el mercado de transferencias.',
    available: false,
    unavailableReason:
      'EA no ofrece ninguna API autorizada para operar en el mercado de transferencias y sus normas prohíben bots, automatización y auto-buyers. Las operaciones deben realizarse en el juego o en la Web/Companion App oficiales.',
    capabilities: { ...NONE, executeTrades: true },
  },
];

export const manualSources = [
  { id: 'manual', name: 'Registro manual', description: 'Introduce precios observados en la app oficial y las operaciones que realizas allí.' },
  { id: 'csv', name: 'Importación CSV', description: 'Importa tu club o históricos de precios exportados desde fuentes que te lo permitan.' },
];

export function canExecuteTrades(): { allowed: boolean; reason: string } {
  const p = providers.find((x) => x.available && x.capabilities.executeTrades);
  if (p) return { allowed: true, reason: `Integración autorizada: ${p.name}` };
  return { allowed: false, reason: providers.find((x) => x.id === 'ea-transfer-market-trading')!.unavailableReason! };
}

export function getProvider(id: string) {
  return providers.find((p) => p.id === id);
}
