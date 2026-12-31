import type { BossId, EnemyKind, Rarity, UtilityKind } from '../core/types';
import type { BossDef, EnemyDef } from '../data/enemies';
import type { GunProjectileKind } from '../data/weapons';

export interface BossRuntime {
  id: BossId;
  def: BossDef;
  phase: number;
  maxPhase: number;
  introTimer: number;
  abilityTimer: number;
  attackTimer: number;
  attack2Timer: number;
  patternIndex: number;
  vanishTimer: number;
  vanishCooldown: number;
  invulnerable: boolean;
  alpha: number;
  lungeVx: number;
  lungeVy: number;
  lungeTimer: number;
  lungeCooldown: number;
  summonCount: number;
  cycle: number;
  enraged: boolean;
  hitFlash: number;
  lastPhaseAnnounced: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  def: EnemyDef;
  name: string;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  facing: number;
  vx: number;
  vy: number;
  knockVx: number;
  knockVy: number;
  attackTimer: number;
  attackCooldown: number;
  hitFlash: number;
  slowTimer: number;
  slowFactor: number;
  stunTimer: number;
  burnTimer: number;
  burnDps: number;
  burnTick: number;
  bleedTimer: number;
  bleedDps: number;
  bleedTick: number;
  buffTimer: number;
  anim: number;
  spawnGrace: number;
  dead: boolean;
  // drop values
  charmType: 'green' | 'red' | 'gold';
  charmDrops: number;
  coinMin: number;
  coinMax: number;
  // ranged spitter
  spitTimer: number;
  spitWindup: number;
  strafeDir: number;
  // brute
  slamTimer: number;
  slamWindup: number;
  slamX: number;
  slamY: number;
  slamRadius: number;
  // screamer
  screamTimer: number;
  screamWindup: number;
  // elite
  eliteVariant: 'blinker' | 'aegis' | 'charger' | null;
  shield: number;
  shieldMax: number;
  shieldTimer: number;
  abilityTimer: number;
  chargeWindup: number;
  chargeTimer: number;
  chargeVx: number;
  chargeVy: number;
  chargeHit: boolean;
  attackAnim: number;
  // egg
  hatchTimer: number;
  // boss
  boss: BossRuntime | null;
  // ai cache
  losTimer: number;
  hasLos: boolean;
  trailTimer: number;
}

export interface PlayerProjectile {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  pierceLeft: number;
  chainLeft: number;
  explodeRadius: number;
  explodeFrac: number;
  life: number;
  maxLife: number;
  color: string;
  kind: GunProjectileKind | 'ring' | 'drone';
  knockback: number;
  hitIds: Set<number>;
  isRing: boolean;
  chainDepth: number;
  trail: { x: number; y: number; a: number }[];
  weaponName: string;
  fromDrone?: boolean;
  freeShot?: boolean;
}

export interface EnemyProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'acid' | 'orb' | 'shard' | 'bone' | 'spiral';
  rot: number;
  spin: number;
  trail: { x: number; y: number; a: number }[];
}

export type PickupKind = 'coin' | 'ammo' | 'health' | 'head' | 'charm_green' | 'charm_red' | 'charm_gold';

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  age: number;
  lifetime: number;
  magnet: boolean;
  seed: number;
  collected: boolean;
  textual: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'spark' | 'blood' | 'smoke' | 'ember' | 'ring' | 'glass' | 'flame' | 'acid' | 'heal' | 'shock' | 'muzzle' | 'casing' | 'dust' | 'petal' | 'portal';
  drag: number;
  grav: number;
  grow: number;
  rot: number;
  vr: number;
  color2?: string;
}

export interface FloatText {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  size: number;
  crit: boolean;
  weight?: number;
}

export interface Telegraph {
  id: number;
  kind: 'circle' | 'line';
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  radius: number;
  width?: number;
  timer: number;
  duration: number;
  color: string;
  damage: number; // 0 = visual only
  source: 'boss' | 'brute' | 'lightning';
  resolved: boolean;
  followX?: number;
  followY?: number;
  delay?: number;
}

export interface ShockwaveFx {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

export interface ArcFx {
  points: { x: number; y: number }[];
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

export interface ExplosionFx {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
  color2: string;
}

export interface FireZone {
  x: number;
  y: number;
  radius: number;
  timer: number;
  maxTimer: number;
  tickTimer: number;
  dps: number;
  tickDamage: number;
  flameTimer: number;
  seed: number;
}

export interface ShockField {
  x: number;
  y: number;
  radius: number;
  timer: number;
  maxTimer: number;
  tickTimer: number;
  tickDamage: number;
  slow: number;
  slowTimer: number;
  seed: number;
}

export interface Mine {
  x: number;
  y: number;
  armTimer: number;
  radius: number;
  triggerRadius: number;
  damage: number;
  life: number;
  seed: number;
  blink: number;
}

export interface ThrownUtility {
  kind: 'grenade' | 'molotov' | 'shock_mine';
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  x: number;
  y: number;
  t: number;
  duration: number;
  rot: number;
  arc: number;
  radius: number;
  finished: boolean;
}

export interface SlashFx {
  x: number;
  y: number;
  angle: number;
  arc: number;
  reach: number;
  timer: number;
  duration: number;
  color: string;
  side: number;
  weaponId: string;
}

export interface DroneState {
  active: boolean;
  timer: number;
  maxTimer: number;
  angle: number;
  x: number;
  y: number;
  cooldown: number;
  shotTimer: number;
  targetId: number | null;
  damage: number;
  range: number;
  fireRate: number;
}

export interface CorpseFx {
  x: number;
  y: number;
  angle: number;
  kind: EnemyKind;
  size: number;
  life: number;
  maxLife: number;
  seed: number;
  color: string;
}

export interface UpgradeFloat {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  text: string;
  rarity: Rarity;
}

export type { UtilityKind };
