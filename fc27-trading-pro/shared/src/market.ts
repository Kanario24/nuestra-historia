/**
 * Reglas del mercado de transferencias de Ultimate Team.
 * Escalones de precio y comisión (EA retiene un porcentaje de cada venta).
 * Todos los importes son monedas enteras.
 */

export const MIN_PRICE = 150;
export const MAX_PRICE = 15_000_000;
export const DEFAULT_TAX_RATE = 0.05;

/** Incremento válido de puja/precio para un importe dado. */
export function priceStep(price: number): number {
  if (price < 1_000) return 50;
  if (price < 10_000) return 100;
  if (price < 50_000) return 250;
  if (price < 100_000) return 500;
  return 1_000;
}

function clamp(price: number): number {
  return Math.min(MAX_PRICE, Math.max(MIN_PRICE, price));
}

/** Redondea hacia abajo al escalón válido más cercano. */
export function roundDownToStep(price: number): number {
  const p = clamp(Math.floor(price));
  const step = priceStep(p);
  return clamp(Math.floor(p / step) * step);
}

/** Redondea hacia arriba al escalón válido más cercano. */
export function roundUpToStep(price: number): number {
  const p = clamp(Math.ceil(price));
  const step = priceStep(p);
  return clamp(Math.ceil(p / step) * step);
}

export function isValidPrice(price: number): boolean {
  return Number.isInteger(price) && price >= MIN_PRICE && price <= MAX_PRICE && price % priceStep(price) === 0;
}

/** Comisión del mercado sobre una venta (redondeada al alza: estimación conservadora). */
export function marketTax(salePrice: number, taxRate = DEFAULT_TAX_RATE): number {
  if (salePrice <= 0) return 0;
  return Math.ceil(salePrice * taxRate);
}

/** Lo que realmente se cobra tras la comisión. */
export function netSale(salePrice: number, taxRate = DEFAULT_TAX_RATE): number {
  return salePrice - marketTax(salePrice, taxRate);
}

/** Beneficio neto de comprar a `buy` y vender a `sell`. */
export function netProfit(buy: number, sell: number, taxRate = DEFAULT_TAX_RATE): number {
  return netSale(sell, taxRate) - buy;
}

/** Rentabilidad porcentual (beneficio neto / coste). */
export function roiPct(buy: number, sell: number, taxRate = DEFAULT_TAX_RATE): number {
  if (buy <= 0) return 0;
  return (netProfit(buy, sell, taxRate) / buy) * 100;
}

/** Precio de venta mínimo para no perder dinero tras la comisión. */
export function breakEvenSellPrice(buy: number, taxRate = DEFAULT_TAX_RATE): number {
  let price = roundUpToStep(buy / (1 - taxRate));
  while (netSale(price, taxRate) < buy && price < MAX_PRICE) price = roundUpToStep(price + priceStep(price));
  return price;
}
