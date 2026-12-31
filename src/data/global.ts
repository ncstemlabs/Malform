import { inflateCoins } from './economy';

export type GlobalId =
  | 'g_damage' | 'g_health' | 'g_firerate' | 'g_speed' | 'g_armor' | 'g_ultcharge'
  | 'g_coin' | 'g_pickup' | 'g_drops' | 'g_revive';

export interface GlobalDef {
  id: GlobalId;
  name: string;
  codename: string;
  icon: string;
  color: string;
  maxRank: number;
  baseCost: number;
  costMult: number;
  tagline: string;
  perRank: string;
}

/** Permanent account-wide upgrades. They apply to every run, every mode, forever. */
export const GLOBAL_LIST: GlobalDef[] = [
  { id: 'g_damage', name: 'Weapon Calibration', codename: 'ALWAYS ON', icon: 'bullet', color: '#ffbe6b', maxRank: 10, baseCost: 6000, costMult: 1.65, tagline: 'All weapons hit harder in every run.', perRank: '+4% damage' },
  { id: 'g_health', name: 'Reinforced Vitals', codename: 'ALWAYS ON', icon: 'heart', color: '#ff6b7a', maxRank: 10, baseCost: 5000, costMult: 1.6, tagline: 'Raises your starting maximum health in every run.', perRank: '+8 max health' },
  { id: 'g_firerate', name: 'Hair Trigger', codename: 'ALWAYS ON', icon: 'lightning', color: '#ffe38a', maxRank: 8, baseCost: 6000, costMult: 1.65, tagline: 'All weapons fire faster in every run.', perRank: '+3% fire rate' },
  { id: 'g_speed', name: 'Runner\'s Stride', codename: 'ALWAYS ON', icon: 'boot', color: '#8fe6ff', maxRank: 8, baseCost: 5000, costMult: 1.6, tagline: 'Move faster in every run.', perRank: '+2.5% move speed' },
  { id: 'g_armor', name: 'Plated Weave', codename: 'ALWAYS ON', icon: 'lock', color: '#9fb1c4', maxRank: 8, baseCost: 8000, costMult: 1.7, tagline: 'Flat damage reduction against every hit.', perRank: '-2% damage taken' },
  { id: 'g_ultcharge', name: 'Ultimate Capacitor', codename: 'ALWAYS ON', icon: 'research', color: '#c08bff', maxRank: 10, baseCost: 7000, costMult: 1.6, tagline: 'Charges your ultimate bar faster from every source.', perRank: '+8% ultimate charge' },
  { id: 'g_coin', name: 'Black Market Ledger', codename: 'ALWAYS ON', icon: 'coin', color: '#ffd15a', maxRank: 8, baseCost: 4500, costMult: 1.55, tagline: 'Every coin pickup is worth more.', perRank: '+8% coins' },
  { id: 'g_pickup', name: 'Loot Tractor', codename: 'ALWAYS ON', icon: 'magnet', color: '#6fdcff', maxRank: 8, baseCost: 3500, costMult: 1.55, tagline: 'Widens your coin, charm and supply pickup radius.', perRank: '+8% pickup radius' },
  { id: 'g_drops', name: 'Scavenger Instinct', codename: 'ALWAYS ON', icon: 'charm', color: '#72f0a6', maxRank: 8, baseCost: 6500, costMult: 1.6, tagline: 'Raises ammo, medkit and head drop rates.', perRank: '+6% drop rates' },
  { id: 'g_revive', name: 'Emergency Defibrillator', codename: 'ALWAYS ON', icon: 'medkit', color: '#7dffb5', maxRank: 6, baseCost: 15000, costMult: 1.8, tagline: 'Lowers the coin cost of every revive.', perRank: '-8% revive cost' },
];

export const GLOBAL_BY_ID: Record<string, GlobalDef> = Object.fromEntries(GLOBAL_LIST.map((g) => [g.id, g]));

// 1.3.2 price inflation applies to every global rank on top of the exponential rank curve.
export const globalCost = (def: GlobalDef, rank: number): number =>
  inflateCoins(Math.round((def.baseCost * Math.pow(def.costMult, Math.max(0, rank))) / 100) * 100);

export interface GlobalBonuses {
  damageMult: number;
  maxHealthBonus: number;
  fireRateMult: number;
  moveSpeedMult: number;
  damageReduction: number;
  ultChargeMult: number;
  coinMult: number;
  pickupRadiusMult: number;
  dropRateMult: number;
  reviveDiscount: number;
}

export const globalBonuses = (ranks: Record<string, number> | undefined): GlobalBonuses => {
  const r = (id: GlobalId) => Math.max(0, Math.floor(ranks?.[id] ?? 0));
  return {
    damageMult: 1 + 0.04 * r('g_damage'),
    maxHealthBonus: 8 * r('g_health'),
    fireRateMult: 1 + 0.03 * r('g_firerate'),
    moveSpeedMult: 1 + 0.025 * r('g_speed'),
    damageReduction: Math.min(0.5, 0.02 * r('g_armor')),
    ultChargeMult: 1 + 0.08 * r('g_ultcharge'),
    coinMult: 1 + 0.08 * r('g_coin'),
    pickupRadiusMult: 1 + 0.08 * r('g_pickup'),
    dropRateMult: 1 + 0.06 * r('g_drops'),
    reviveDiscount: Math.min(0.7, 0.08 * r('g_revive')),
  };
};
