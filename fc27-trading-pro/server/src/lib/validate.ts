import { z } from 'zod';

export const coins = z.coerce.number().int().min(0).max(1_000_000_000);
export const optionalCoins = coins.optional();
export const id = z.string().min(1).max(64);

export function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
