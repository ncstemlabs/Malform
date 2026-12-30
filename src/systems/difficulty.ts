import type { EnemyKind } from '../core/types';
import { clamp, pickColor } from '../core/utils';
import { BOSS_ORDER, BOSS_SCHEDULE } from '../data/enemies';
import type { BossId } from '../core/types';

export const DANGER_LABELS = ['BEGINNER', 'CAUTION', 'DANGEROUS', 'SEVERE', 'CRITICAL', 'NIGHTMARE'] as const;
export const DANGER_STARTS = [0, 180, 420, 720, 960, 1200];
// The bar reaches 100% and deep red at 20:00, the same moment the meter enters NIGHTMARE.
export const DANGER_FULL_AT = DANGER_STARTS[DANGER_STARTS.length - 1];

const COLOR_STOPS: [number, string][] = [
  [0, '#38d47c'],
  [0.18, '#b6dc3c'],
  [0.34, '#ffd23f'],
  [0.5, '#ff9b35'],
  [0.68, '#ff5a2f'],
  [0.84, '#ef2c2c'],
  [1, '#7a0b17'],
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

const spawnIntervalKeys: [number, number][] = [
  [0, 2.6], [45, 2.25], [120, 1.8], [180, 1.5], [300, 1.18], [420, 0.94], [600, 0.75], [720, 0.6],
  [900, 0.48], [1080, 0.39], [1200, 0.31], [1500, 0.23], [1800, 0.18], [2400, 0.14],
];
const maxEnemyKeys: [number, number][] = [
  [0, 7], [45, 12], [180, 19], [420, 31], [720, 46], [960, 60], [1200, 76], [1500, 93], [1800, 108], [2400, 125],
];
const speedKeys: [number, number][] = [
  [0, 1], [180, 1.0], [300, 1.04], [420, 1.07], [720, 1.13], [960, 1.2], [1200, 1.27], [1800, 1.38], [2400, 1.45],
];
const hpKeys: [number, number][] = [[0, 1], [720, 1.12], [1200, 1.24], [1800, 1.38], [2400, 1.5]];
const dmgKeys: [number, number][] = [[0, 1], [420, 1.04], [720, 1.1], [1200, 1.16], [1800, 1.24], [2400, 1.3]];
const eliteKeys: [number, number][] = [[0, 0], [330, 0], [420, 0.012], [720, 0.035], [960, 0.06], [1200, 0.09], [1500, 0.12], [1800, 0.15], [2400, 0.18]];

const weightTable: { t: number; w: [EnemyKind, number][] }[] = [
  { t: 0, w: [['walker', 100]] },
  { t: 40, w: [['walker', 86], ['runner', 14]] },
  { t: 140, w: [['walker', 68], ['runner', 24], ['spitter', 8]] },
  { t: 330, w: [['walker', 58], ['runner', 26], ['spitter', 12], ['brute', 4]] },
  { t: 450, w: [['walker', 44], ['runner', 25], ['spitter', 15], ['brute', 11], ['screamer', 5]] },
  { t: 720, w: [['walker', 36], ['runner', 24], ['spitter', 17], ['brute', 15], ['screamer', 8]] },
  { t: 1200, w: [['walker', 30], ['runner', 23], ['spitter', 18], ['brute', 18], ['screamer', 11]] },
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
}

const tierForProgress = (p: number) => {
  let tier = 0;
  for (let i = 1; i < DANGER_STARTS.length; i++) {
    if (p >= DANGER_STARTS[i] / DANGER_FULL_AT - 1e-9) tier = i;
  }
  return tier;
};

/**
 * Danger is driven by the spawn-intensity clock AND the live battlefield:
 * heavy enemy pressure and active bosses push the meter ahead of the clock.
 * The clock stays the floor, so NIGHTMARE (100%) still arrives at 20:00 at the latest.
 */
export const computeDifficulty = (t: number, pressure = 0, bossActive = false): DifficultyOutput => {
  const timeProgress = clamp(t / DANGER_FULL_AT, 0, 1);
  const live = clamp(pressure, 0, 1);
  const boost = Math.min(0.22, live * 0.12 + (bossActive ? 0.08 : 0));
  const raw = clamp(timeProgress + (1 - timeProgress) * boost, 0, 1);
  const tier = tierForProgress(raw);
  const fill = Math.max(0.022, raw);
  let weights = weightTable[0].w;
  for (const row of weightTable) if (t >= row.t) weights = row.w;
  return {
    progress: raw,
    fill,
    label: DANGER_LABELS[tier],
    tier,
    color: pickColor(COLOR_STOPS, raw),
    spawnInterval: keys(spawnIntervalKeys, t),
    maxEnemies: Math.round(keys(maxEnemyKeys, t)),
    speedMult: keys(speedKeys, t),
    hpMult: keys(hpKeys, t),
    dmgMult: keys(dmgKeys, t),
    eliteChance: keys(eliteKeys, t),
    weights,
    packBonus: t >= 720 ? 2 : t >= 420 ? 1 : 0,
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

  reset() {
    this.elapsed = 0;
    this.current = computeDifficulty(0);
    this.smooth = this.current.fill;
    this.overrideFill = null;
    this.overrideLabel = null;
  }

  update(dt: number, time: number, pressure = 0, bossActive = false) {
    this.elapsed = dt;
    this.current = computeDifficulty(time, pressure, bossActive);
    const target = this.current.fill;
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
  boss: BossId;
  cycle: number;
  index: number;
}

export const bossEntryAt = (index: number): BossScheduleEntry => {
  if (index < BOSS_SCHEDULE.length) return { ...BOSS_SCHEDULE[index], index };
  const extra = index - BOSS_SCHEDULE.length;
  const last = BOSS_SCHEDULE[BOSS_SCHEDULE.length - 1];
  const cycle = 2 + Math.floor(extra / BOSS_ORDER.length);
  const pos = extra % BOSS_ORDER.length;
  return {
    time: last.time + 360 * (extra + 1),
    boss: BOSS_ORDER[pos],
    cycle,
    index,
  };
};
