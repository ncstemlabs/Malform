/**
 * 1.3.2 economy pass: inflate every coin price and every research head cost.
 * All prices in the game are built from the existing values and then passed through these helpers,
 * so one multiplier raises weapons, ultimates, globals, charms, relics, supplies, training, phases and revives together.
 */
export const COIN_INFLATION = 3;
export const HEAD_INFLATION = 2;

/** Multiplies a coin price by COIN_INFLATION and rounds it to the nearest clean step. Zero stays zero. */
export const inflateCoins = (price: number, step = 100): number => {
  if (!(price > 0)) return 0;
  return Math.max(step, Math.round((price * COIN_INFLATION) / step) * step);
};

/** Multiplies a zombie-head cost by HEAD_INFLATION. Zero stays zero. */
export const inflateHeads = (heads: number): number => (heads > 0 ? Math.max(1, Math.round(heads * HEAD_INFLATION)) : 0);
