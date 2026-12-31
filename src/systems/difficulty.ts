import type { EnemyKind } from '../core/types';
import { clamp, pickColor } from '../core/utils';
import { BOSS_KILLS, BOSS_ORDER, BOSS_SCHEDULE } from '../data/enemies';
import type { BossId } from '../core/types';

export const DANGER_LABELS = ['BEGINNER', 'CAUTION', 'DANGEROUS', 'SEVERE', 'CRITICAL', 'NIGHTMARE', 'MAXIMUM'] as const;
export const DANGER_STARTS = [0, 180, 420, 720, 960, 1200];
/** The bar reaches 100% and deep red at 20:00, the same moment the meter enters NIGHTMARE. */
export const DANGER_FULL_AT = DANGER_STARTS[DANGER_STARTS.length - 1];
/** Nightmare caps at 99%. Enough kills after 20:00 breaks the cap to MAXIMUM (100%). */
export const NIGHTMARE_CAP = 0.99;
export const MAX_TIER_KILLS = 650;
export const HARDCORE_MULT = { hp: 1.5, dmg: 1.4, spawn: 0.86, maxEnemies: 1.2, elite: 1.45, coin: 1.4 };

const COLOR_STOPS: [number, string][] = [
  [0, '#38d47c'],
  [0.18, '#b6dc3c'],
  [0.34, '#ffd23f'],
  [0.5, '#ff9b35'],
  [0.68, '#ff5a2f'],
  [0.84, '#ef2c2c'],
  [0.99, '#7a0b17'],
  [1, '#ff0033'],
];

const keys = (pairs: [number, number][], t: number) => {
  if (t <= pairs[0][0]) return pairs[0][1];
  for (let i = 0; i < pairs.length - 1; i++) {
    const [t0, v0] = pairs[i];
    const [t1, v1] = pairs[i + 1];
    if (t >= t0 && t <= t1) return v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
  }
  return pairs[pairs.length - 1][1];
};

// New survivors get a gentle opening: slow spawns, weak infected and walkers only. The curve then climbs hard and never relents.
const spawnIntervalKeys: [number, number][] = [
  [0, 3.8], [30, 3.4], [60, 2.9], [100, 2.4], [150, 1.9], [210, 1.45], [270, 1.1], [330, 0.86], [420, 0.62], [600, 0.46], [720, 0.36],
  [900, 0.28], [1080, 0.23], [1200, 0.19], [1500, 0.15], [1800, 0.12], [2400, 0.09],
];
const maxEnemyKeys: [number, number][] = [
  [0, 4], [30, 5], [60, 7], [100, 10], [150, 14], [210, 19], [270, 24], [330, 30], [420, 40], [600, 56], [720, 66],
  [900, 78], [1080, 90], [1200, 102], [1500, 115], [1800, 126], [2400, 140],
];
const speedKeys: [number, number][] = [
  [0, 0.88], [120, 0.94], [240, 1.0], [300, 1.03], [420, 1.06], [600, 1.11], [720, 1.15], [900, 1.2], [1080, 1.25], [1200, 1.3], [1800, 1.4], [2400, 1.48],
];
const hpKeys: [number, number][] = [
  [0, 0.85], [90, 0.9], [180, 0.96], [240, 1.0], [300, 1.05], [600, 1.35], [900, 1.75], [1200, 2.25], [1500, 2.7], [1800, 3.2], [2400, 4.0],
];
const dmgKeys: [number, number][] = [
  [0, 0.72], [120, 0.82], [240, 0.95], [300, 1.06], [600, 1.2], [900, 1.38], [1200, 1.55], [1500, 1.75], [1800, 1.95], [2400, 2.2],
];
const eliteKeys: [number, number][] = [
  [0, 0], [330, 0], [420, 0.02], [720, 0.05], [960, 0.075], [1200, 0.11], [1500, 0.14], [1800, 0.17], [2400, 0.2],
];

const weightTable: { t: number; w: [EnemyKind, number][] }[] = [
  { t: 0, w: [['walker', 100]] },
  { t: 70, w: [['walker', 88], ['runner', 12]] },
  { t: 180, w: [['walker', 68], ['runner', 24], ['spitter', 8]] },
  { t: 330, w: [['walker', 56], ['runner', 26], ['spitter', 12], ['brute', 6]] },
  { t: 450, w: [['walker', 42], ['runner', 25], ['spitter', 15], ['brute', 12], ['screamer', 6]] },
  { t: 720, w: [['walker', 34], ['runner', 24], ['spitter', 16], ['brute', 16], ['screamer', 10]] },
  { t: 1200, w: [['walker', 27], ['runner', 22], ['spitter', 17], ['brute', 18], ['screamer', 12], ['hunter', 4]] },
];

export interface DifficultyOutput {
  progress: number;
  fill: number;
  label: string;
  tier: number;
  color: string;
  spawnInterval: number;
  maxEnemies: number;
  speedMult: number;
  hpMult: number;
  dmgMult: number;
  eliteChance: number;
  weights: [EnemyKind, number][];
  packBonus: number;
  maxTier: boolean;
}

const tierForProgress = (p: number) => {
  let tier = 0;
  for (let i = 1; i < DANGER_STARTS.length; i++) {
    if (p >= DANGER_STARTS[i] / DANGER_FULL_AT - 1e-9) tier = i;
  }
  return tier;
};

/**
 * Danger is driven by the spawn-intensity clock AND the live battlefield.
 * Nightmare is capped at 99%. At 20:00 or later, 650 kills breaks the cap and
 * switches the whole run to MAXIMUM: a massive jump in bosses, hunters and turrets.
 */
export const computeDifficulty = (t: number, pressure = 0, bossActive = false, kills = 0, hardcore = false, forceMax = false): DifficultyOutput => {
  const eligibleMax = forceMax || (t >= DANGER_FULL_AT && kills >= MAX_TIER_KILLS);
  if (eligibleMax) {
    return {
      progress: 1,
      fill: 1,
      label: DANGER_LABELS[6],
      tier: 6,
      color: '#ff0033',
      spawnInterval: 0.2 * (hardcore ? HARDCORE_MULT.spawn : 1),
      maxEnemies: Math.round(125 * (hardcore ? HARDCORE_MULT.maxEnemies : 1)),
      speedMult: 1.58 * (hardcore ? 1.08 : 1),
      hpMult: 3.3 * (hardcore ? HARDCORE_MULT.hp : 1),
      dmgMult: 1.9 * (hardcore ? HARDCORE_MULT.dmg : 1),
      eliteChance: 0.34,
      weights: [['walker', 20], ['runner', 20], ['spitter', 16], ['brute', 18], ['screamer', 12], ['elite', 8], ['hunter', 12], ['turret', 6]],
      packBonus: 4,
      maxTier: true,
    };
  }
  const timeProgress = clamp(t / DANGER_FULL_AT, 0, 1);
  const live = clamp(pressure, 0, 1);
  const boost = Math.min(0.18, live * 0.12 + (bossActive ? 0.06 : 0));
  const raw = Math.min(NIGHTMARE_CAP, clamp(timeProgress + (1 - timeProgress) * boost, 0, 1));
  // Nightmare is the 99% cap: it starts at 20:00 (the old 100% mark) and only MAXIMUM breaks past it.
  const tier = Math.min(5, t >= DANGER_FULL_AT ? 5 : tierForProgress(raw));
  const fill = Math.max(0.022, raw);
  let weights = weightTable[0].w;
  for (const row of weightTable) if (t >= row.t) weights = row.w;
  const hc = hardcore ? HARDCORE_MULT : { hp: 1, dmg: 1, spawn: 1, maxEnemies: 1, elite: 1, coin: 1 };
  return {
    progress: raw,
    fill,
    label: DANGER_LABELS[tier],
    tier,
    color: pickColor(COLOR_STOPS, raw),
    spawnInterval: keys(spawnIntervalKeys, t) * hc.spawn,
    maxEnemies: Math.round(keys(maxEnemyKeys, t) * hc.maxEnemies),
    speedMult: keys(speedKeys, t),
    hpMult: keys(hpKeys, t) * hc.hp,
    dmgMult: keys(dmgKeys, t) * hc.dmg,
    eliteChance: Math.min(0.6, keys(eliteKeys, t) * hc.elite),
    weights,
    packBonus: t >= 900 ? 3 : t >= 720 ? 2 : t >= 420 ? 1 : 0,
    maxTier: false,
  };
};

export class DifficultySystem {
  elapsed = 0;
  current: DifficultyOutput = computeDifficulty(0);
  /** Smoothed bar value so live pressure changes glide instead of snapping. */
  private smooth = 0.022;
  /** Tutorial can override the visible danger progress without changing spawn logic. */
  overrideFill: number | null = null;
  overrideLabel: string | null = null;
  /** True once the run has broken the Nightmare cap into MAXIMUM. */
  maxReached = false;
  kills = 0;
  hardcore = false;

  reset() {
    this.elapsed = 0;
    this.current = computeDifficulty(0);
    this.smooth = this.current.fill;
    this.overrideFill = null;
    this.overrideLabel = null;
    this.maxReached = false;
    this.kills = 0;
    this.hardcore = false;
  }

  update(dt: number, time: number, pressure = 0, bossActive = false, kills = 0, hardcore = false) {
    this.elapsed += dt;
    this.kills = kills;
    this.hardcore = hardcore;
    if (time >= DANGER_FULL_AT && kills >= MAX_TIER_KILLS) this.maxReached = true;
    this.current = computeDifficulty(time, pressure, bossActive, kills, hardcore, this.maxReached);
    const target = this.current.fill;
    if (this.current.maxTier) {
      this.smooth = 1;
      return;
    }
    const k = 1 - Math.exp(-2.6 * Math.max(0, dt));
    this.smooth += (target - this.smooth) * k;
    if (Math.abs(target - this.smooth) < 0.0004) this.smooth = target;
  }

  displayLabel(): string {
    return this.overrideLabel ?? this.current.label;
  }

  displayFill(): number {
    return this.overrideFill ?? Math.max(0.022, clamp(this.smooth, 0, 1));
  }

  displayColor(): string {
    return pickColor(COLOR_STOPS, this.overrideFill ?? clamp(this.smooth, 0, 1));
  }
}

export interface BossScheduleEntry {
  time: number;
  kills: number;
  boss: BossId;
  cycle: number;
  index: number;
}

export const bossEntryAt = (index: number): BossScheduleEntry => {
  if (index < BOSS_SCHEDULE.length) return { ...BOSS_SCHEDULE[index], kills: BOSS_KILLS[index] ?? 45 + index * 80, index };
  const extra = index - BOSS_SCHEDULE.length;
  const last = BOSS_SCHEDULE[BOSS_SCHEDULE.length - 1];
  const cycle = 2 + Math.floor(extra / BOSS_ORDER.length);
  const pos = extra % BOSS_ORDER.length;
  const lastKills = BOSS_KILLS[BOSS_KILLS.length - 1] ?? 420;
  return {
    time: last.time + 300 * (extra + 1),
    kills: lastKills + 100 * (extra + 1),
    boss: BOSS_ORDER[pos],
    cycle,
    index,
  };
};
