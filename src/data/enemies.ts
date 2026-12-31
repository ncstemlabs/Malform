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

// 1.3.4: every infected drops twice as many coins as before, so the inflated shop prices stay in reach.
export const ENEMY_DEFS: Record<string, EnemyDef> = {
  walker: {
    kind: 'walker', name: 'Walker', hp: 42, speed: 62, radius: 16, damage: 8, attackCooldown: 0.85,
    coinMin: 2, coinMax: 6, charmType: 'green', charmDrops: 1, color: '#7fa66a', glow: '#b9d98d', xpLabel: 'COMMON',
  },
  runner: {
    kind: 'runner', name: 'Runner', hp: 28, speed: 152, radius: 14, damage: 7, attackCooldown: 0.75,
    coinMin: 4, coinMax: 8, charmType: 'green', charmDrops: 2, color: '#c7c9d4', glow: '#ff7a7a', xpLabel: 'FAST',
  },
  spitter: {
    kind: 'spitter', name: 'Spitter', hp: 64, speed: 58, radius: 20, damage: 11, attackCooldown: 1.2,
    coinMin: 10, coinMax: 16, charmType: 'red', charmDrops: 1, color: '#8bd45a', glow: '#ff7ae6', xpLabel: 'RANGED',
  },
  brute: {
    kind: 'brute', name: 'Brute', hp: 320, speed: 48, radius: 33, damage: 22, attackCooldown: 1.25,
    coinMin: 26, coinMax: 38, charmType: 'red', charmDrops: 3, color: '#5d7d75', glow: '#ff9d5c', xpLabel: 'TANK',
  },
  screamer: {
    kind: 'screamer', name: 'Screamer', hp: 85, speed: 72, radius: 17, damage: 9, attackCooldown: 1.0,
    coinMin: 16, coinMax: 24, charmType: 'red', charmDrops: 1, color: '#b7b9e6', glow: '#c06bff', xpLabel: 'SUPPORT',
  },
  elite: {
    kind: 'elite', name: 'Elite', hp: 270, speed: 92, radius: 25, damage: 16, attackCooldown: 1.0,
    coinMin: 48, coinMax: 68, charmType: 'gold', charmDrops: 1, color: '#2e3542', glow: '#ffc94a', xpLabel: 'ELITE',
  },
  hunter: {
    kind: 'hunter', name: 'Elite Hunter', hp: 520, speed: 128, radius: 24, damage: 22, attackCooldown: 1.0,
    coinMin: 80, coinMax: 120, charmType: 'gold', charmDrops: 1, color: '#3a2730', glow: '#ff5a5a', xpLabel: 'HUNTER',
  },
  turret: {
    kind: 'turret', name: 'Sentry Turret', hp: 260, speed: 0, radius: 22, damage: 16, attackCooldown: 0.9,
    coinMin: 36, coinMax: 52, charmType: 'red', charmDrops: 0, color: '#4a4f58', glow: '#ff8a3d', xpLabel: 'TURRET',
  },
  egg: {
    kind: 'egg', name: 'Brood Egg', hp: 48, speed: 0, radius: 20, damage: 0, attackCooldown: 99,
    coinMin: 0, coinMax: 0, charmType: 'green', charmDrops: 0, color: '#d4b85c', glow: '#ff6ec7', xpLabel: 'BROOD',
  },
};

/** Kills required to trigger a scheduled boss. Grows with every boss because the arena keeps getting more crowded. */
export const bossKillsFor = (index: number): number => 45 + Math.max(0, index) * 90 + Math.max(0, index) * Math.max(0, index) * 15;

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
    abilityDesc: 'Grows new weapons as its health falls. Phase 2 adds volleys. Phase 3 goes berserk.', rewardText: 'The experiment is over.', boon: 'ADAPTIVE MUTATION  ·  +6% DAMAGE · +8% FIRE RATE',
  },
  reaper: {
    id: 'reaper', name: 'THE REAPER', title: '05 // FIFTH BOSS', subtitle: 'BLINK AND BLEED',
    hp: 1500, speed: 150, radius: 38, damage: 21, accent: '#9d7bff', glow: '#d6c4ff', abilityName: 'BLINK REAP',
    abilityDesc: 'Blinks beside you, marks a lane, then dashes through with a scythe. Keep moving sideways.', rewardText: 'The Reaper is out of time.', boon: 'REAPER EDGE  ·  +10% FIRE RATE',
  },
  siren: {
    id: 'siren', name: 'THE SIREN', title: '06 // SIXTH BOSS', subtitle: 'THE SONG THAT DRAWS THEM IN',
    hp: 1650, speed: 62, radius: 48, damage: 19, accent: '#ff7ac8', glow: '#ffc0ea', abilityName: 'DEATH SONG',
    abilityDesc: 'Sings expanding rings of notes and calls infected to flank you. Find the gaps between notes.', rewardText: 'The song falls silent.', boon: 'SIREN LUNGS  ·  +25% PICKUP RADIUS',
  },
  warden: {
    id: 'warden', name: 'THE WARDEN', title: '07 // SEVENTH BOSS', subtitle: 'LOCKDOWN PROTOCOL',
    hp: 1900, speed: 58, radius: 56, damage: 22, accent: '#58c7ff', glow: '#a9e6ff', abilityName: 'SUPPRESSION GRID',
    abilityDesc: 'Marks rotating laser lanes and deploys sentry turrets. Step out of the lanes before they fire.', rewardText: 'Lockdown lifted.', boon: 'WARDEN AEGIS  ·  +8% DAMAGE REDUCTION',
  },
  origin: {
    id: 'origin', name: 'THE ORIGIN', title: '08 // ENDGAME BOSS', subtitle: 'WHERE IT ALL BEGAN',
    hp: 3400, speed: 62, radius: 66, damage: 26, accent: '#ffd36b', glow: '#fff1c2', abilityName: 'EVENT HORIZON',
    abilityDesc: 'Three phases. Bullet rings, spirals and a gravity well that drags you in. Stay mobile.', rewardText: 'The Origin is erased.', boon: 'SINGULARITY CORE  ·  +5% HEADSHOT · +1 REROLL',
  },
};

export const BOSS_ORDER: BossId[] = ['colossus', 'stalker', 'broodmother', 'abomination', 'reaper', 'siren', 'warden', 'origin'];

/** Boss schedule: every 330 seconds a new boss enters (BossScheduleEntry in systems/difficulty.ts builds it from BOSS_ORDER and bossKillsFor). */
export const BOSS_TIME_STEP = 330;
export const BOSS_FIRST_AT = 240;
