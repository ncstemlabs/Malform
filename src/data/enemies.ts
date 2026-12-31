import type { BossId, EnemyKind } from '../core/types';

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  attackCooldown: number;
  coinMin: number;
  coinMax: number;
  charmType: 'green' | 'red' | 'gold';
  charmDrops: number;
  color: string;
  glow: string;
  xpLabel: string;
}

export const ENEMY_DEFS: Record<string, EnemyDef> = {
  walker: {
    kind: 'walker', name: 'Walker', hp: 42, speed: 62, radius: 16, damage: 8, attackCooldown: 0.85,
    coinMin: 1, coinMax: 3, charmType: 'green', charmDrops: 1, color: '#7fa66a', glow: '#b9d98d', xpLabel: 'COMMON',
  },
  runner: {
    kind: 'runner', name: 'Runner', hp: 28, speed: 152, radius: 14, damage: 7, attackCooldown: 0.75,
    coinMin: 2, coinMax: 4, charmType: 'green', charmDrops: 2, color: '#c7c9d4', glow: '#ff7a7a', xpLabel: 'FAST',
  },
  spitter: {
    kind: 'spitter', name: 'Spitter', hp: 64, speed: 58, radius: 20, damage: 11, attackCooldown: 1.2,
    coinMin: 5, coinMax: 8, charmType: 'red', charmDrops: 1, color: '#8bd45a', glow: '#ff7ae6', xpLabel: 'RANGED',
  },
  brute: {
    kind: 'brute', name: 'Brute', hp: 320, speed: 48, radius: 33, damage: 22, attackCooldown: 1.25,
    coinMin: 13, coinMax: 19, charmType: 'red', charmDrops: 3, color: '#5d7d75', glow: '#ff9d5c', xpLabel: 'TANK',
  },
  screamer: {
    kind: 'screamer', name: 'Screamer', hp: 85, speed: 72, radius: 17, damage: 9, attackCooldown: 1.0,
    coinMin: 8, coinMax: 12, charmType: 'red', charmDrops: 1, color: '#b7b9e6', glow: '#c06bff', xpLabel: 'SUPPORT',
  },
  elite: {
    kind: 'elite', name: 'Elite', hp: 270, speed: 92, radius: 25, damage: 16, attackCooldown: 1.0,
    coinMin: 24, coinMax: 34, charmType: 'gold', charmDrops: 1, color: '#2e3542', glow: '#ffc94a', xpLabel: 'ELITE',
  },
  hunter: {
    kind: 'hunter', name: 'Elite Hunter', hp: 520, speed: 128, radius: 24, damage: 22, attackCooldown: 1.0,
    coinMin: 40, coinMax: 60, charmType: 'gold', charmDrops: 1, color: '#3a2730', glow: '#ff5a5a', xpLabel: 'HUNTER',
  },
  turret: {
    kind: 'turret', name: 'Sentry Turret', hp: 260, speed: 0, radius: 22, damage: 16, attackCooldown: 0.9,
    coinMin: 18, coinMax: 26, charmType: 'red', charmDrops: 0, color: '#4a4f58', glow: '#ff8a3d', xpLabel: 'TURRET',
  },
  egg: {
    kind: 'egg', name: 'Brood Egg', hp: 48, speed: 0, radius: 20, damage: 0, attackCooldown: 99,
    coinMin: 0, coinMax: 0, charmType: 'green', charmDrops: 0, color: '#d4b85c', glow: '#ff6ec7', xpLabel: 'BROOD',
  },
};

/** Kills required to trigger each scheduled boss (in addition to the clock). */
export const BOSS_KILLS = [45, 120, 210, 310, 420];

export interface BossDef {
  id: BossId;
  name: string;
  title: string;
  subtitle: string;
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  accent: string;
  glow: string;
  abilityName: string;
  abilityDesc: string;
  rewardText: string;
  /** Unique run boon granted the first time this boss is defeated in a run. */
  boon: string;
}

export const BOSS_DEFS: Record<BossId, BossDef> = {
  colossus: {
    id: 'colossus', name: 'THE COLOSSUS', title: '01 // FIRST BOSS', subtitle: 'UNSTOPPABLE FORCE',
    hp: 1650, speed: 52, radius: 64, damage: 24, accent: '#ff8a3d', glow: '#ffb56b', abilityName: 'SEISMIC SLAM',
    abilityDesc: 'Ground impacts telegraph, then erupt. Keep moving out of the rings.', rewardText: 'The Colossus has fallen.', boon: 'COLOSSUS PLATING  ·  +30 MAX HEALTH',
  },
  stalker: {
    id: 'stalker', name: 'THE STALKER', title: '02 // SECOND BOSS', subtitle: 'NOW YOU SEE ME',
    hp: 1200, speed: 168, radius: 34, damage: 20, accent: '#ff445c', glow: '#ff7b8c', abilityName: 'SHADOW POUNCE',
    abilityDesc: 'Vanishes into smoke, then lunges from an unseen angle. Listen for the hiss.', rewardText: 'The Stalker has been unmade.', boon: 'STALKER INSTINCT  ·  +6% MOVE SPEED',
  },
  broodmother: {
    id: 'broodmother', name: 'THE BROODMOTHER', title: '03 // THIRD BOSS', subtitle: 'THE HIVE MOTHER',
    hp: 1550, speed: 46, radius: 52, damage: 18, accent: '#d86bff', glow: '#ff8be8', abilityName: 'BROOD CALL',
    abilityDesc: 'Spawns infected and lays Brood Eggs. Destroy the eggs before they hatch.', rewardText: 'The hive is silent.', boon: 'HIVE LENS  ·  +15% CHARM VALUE',
  },
  abomination: {
    id: 'abomination', name: 'THE ABOMINATION', title: '04 // FOURTH BOSS', subtitle: 'EVERYTHING THEY BECAME',
    hp: 2300, speed: 74, radius: 58, damage: 24, accent: '#ff5e4a', glow: '#ffb14f', abilityName: 'ADAPTIVE MUTATION',
    abilityDesc: 'Grows new weapons as its health falls. Phase 2 adds volleys. Phase 3 goes berserk.', rewardText: 'The experiment is over.', boon: 'ADAPTIVE MUTATION  ·  +8% DAMAGE',
  },
  origin: {
    id: 'origin', name: 'THE ORIGIN', title: '05 // ENDGAME BOSS', subtitle: 'WHERE IT ALL BEGAN',
    hp: 3400, speed: 62, radius: 66, damage: 26, accent: '#ffd36b', glow: '#fff1c2', abilityName: 'EVENT HORIZON',
    abilityDesc: 'Three phases. Bullet rings, spirals and a gravity well that drags you in. Stay mobile.', rewardText: 'The Origin is erased.', boon: 'SINGULARITY CORE  ·  +5% HEADSHOT · +1 REROLL',
  },
};

export const BOSS_ORDER: BossId[] = ['colossus', 'stalker', 'broodmother', 'abomination', 'origin'];

/** Boss schedule in seconds from the start of a run. Later fights cycle through all five. */
export const BOSS_SCHEDULE: { time: number; boss: BossId; cycle: number }[] = [
  { time: 240, boss: 'colossus', cycle: 0 },
  { time: 570, boss: 'stalker', cycle: 0 },
  { time: 900, boss: 'broodmother', cycle: 0 },
  { time: 1230, boss: 'abomination', cycle: 0 },
  { time: 1560, boss: 'origin', cycle: 0 },
  { time: 1920, boss: 'colossus', cycle: 1 },
  { time: 2280, boss: 'stalker', cycle: 1 },
  { time: 2640, boss: 'broodmother', cycle: 1 },
  { time: 3000, boss: 'abomination', cycle: 1 },
  { time: 3360, boss: 'origin', cycle: 1 },
];
