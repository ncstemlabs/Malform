/**
 * Coin prices and pricing curves.
 * All shop, weapon, ultimate, global, charm, relic, supply, training, phase and revive prices are built
 * from the base values and then passed through these helpers, so one multiplier moves them together.
 */
export const COIN_INFLATION = 2;
export const HEAD_INFLATION = 2;

/** Multiplies a coin price by COIN_INFLATION and rounds it to the nearest clean step. Zero stays zero. */
export const inflateCoins = (price: number, step = 100): number => {
  if (!(price > 0)) return 0;
  return Math.max(step, Math.round((price * COIN_INFLATION) / step) * step);
};

/** Flat coin bonus paid for the first kill of each normal run. */
export const FIRST_KILL_BONUS = 25;

/** Revives: first revive base (before COIN_INFLATION) and exponential growth per revive in the same run. */
export const REVIVE_BASE_COINS = 750;
export const REVIVE_GROWTH = 2.3;

/** Coin-bought upgrade rerolls: super cheap first reroll, exponential growth per purchase in the same run. */
export const REROLL_BASE_COINS = 50;
export const REROLL_GROWTH = 1.9;
export const rerollCostFor = (buys: number): number => Math.max(5, Math.round((REROLL_BASE_COINS * Math.pow(REROLL_GROWTH, Math.max(0, buys))) / 5) * 5);

/** Multiplies a zombie-head cost by HEAD_INFLATION. Zero stays zero. */
export const inflateHeads = (heads: number): number => (heads > 0 ? Math.max(1, Math.round(heads * HEAD_INFLATION)) : 0);
