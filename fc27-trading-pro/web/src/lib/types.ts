export interface User { id: string; email: string; name: string; role: 'USER' | 'ADMIN' }
export interface PriceStats { count: number; current: number; min: number; max: number; avg: number; median: number; stdDev: number; changePct: number; volatilityPct: number; firstObservedAt: string; lastObservedAt: string }
export interface Recommendation { buy: number; sell: number; netProfit: number; roiPct: number; tax: number }
export interface Player {
  id: string; name: string; rating: number; position: string; nation: string; club: string; league: string; version: string;
  imageUrl: string | null; isFavorite: boolean; inClub: boolean; clubQty: number; eaItemId: string | null;
}
export interface PlayerRow extends Player { stats: PriceStats | null; recommendation: Recommendation | null; hasPlan: boolean }
export interface Strategy {
  id: string; name: string; type: string; maxBuyPrice: number; targetSellPrice: number; minProfit: number; capital: number; maxUnits: number; priority: number; active: boolean;
  params: { playerIds?: string[]; discountPct?: number; minVolatilityPct?: number; bandK?: number; rangeMin?: number; rangeMax?: number; minRoiPct?: number };
  performance?: { sold: number; profit: number; openUnits: number; invested: number };
}
export interface Opportunity {
  id: string; side: 'BUY' | 'SELL'; price: number; targetSellPrice: number; netProfit: number; roiPct: number; reason: string; status: string; blockedReason: string | null; detectedAt: string;
  player: Player; strategy: { name: string; type: string } | null; purchasePlanId: string | null;
}
export interface Trade {
  id: string; playerId: string; player: Player; buyPrice: number; boughtAt: string; targetSellPrice: number | null; listPrice: number | null; sellPrice: number | null; soldAt: string | null;
  tax: number | null; netProfit: number | null; status: 'BOUGHT' | 'LISTED' | 'SOLD' | 'CANCELLED'; executionMethod: string; simulated: boolean; notes: string | null;
  strategy: { name: string } | null; currentPrice?: number | null; potentialProfit?: number | null; potentialRoiPct?: number | null; roiPct?: number | null;
}
export interface Notification { id: string; type: string; severity: 'info' | 'success' | 'warning' | 'error'; title: string; body: string; link: string | null; read: boolean; createdAt: string }
export interface SessionRun { id: string; status: string; phase: string; startedAt: string; endedAt: string | null; endReason: string | null; cycles: number; evaluations: number; opportunitiesFound: number; errors: number; currentBatch: number; config?: { name: string } | null; configSnapshot: string }
export interface SessionConfig {
  id: string; name: string; strategyId: string | null; strategy?: { name: string } | null; limitsEnabled: boolean; maxSessionMinutes: number; queryIntervalMinSec: number; queryIntervalMaxSec: number;
  pauseEveryCycles: number; pauseMinSec: number; pauseMaxSec: number; batchMinutes: number; batchCount: number; breakBetweenBatchesMin: number; cycleIntervalMinSec: number; cycleIntervalMaxSec: number; isDefault: boolean;
}
export interface Settings {
  currencyLabel: string; compactNumbers: boolean; reducedMotion: boolean; accent: string; initialCapital: number; coinAdjustment: number; taxRate: number; defaultBuyDiscount: number; defaultMinProfit: number;
  totalBudget: number; dailyPurchaseLimit: number; reservedCapital: number; maxPerOperation: number; maxConcurrentOps: number; maxPerPlayer: number;
  operationMode: 'MANUAL' | 'SEMI_AUTOMATIC' | 'AUTOMATIC'; simulationMode: boolean; emergencyStop: boolean; requireConfirmation: boolean; maxConsecutiveErrors: number; anomalyThresholdPct: number; duplicateWindowSec: number;
  notificationPrefs: Record<string, { inApp: boolean; discord: boolean }>; discordWebhookUrl: string | null; platform: 'PC' | 'PS' | 'XBOX';
}
