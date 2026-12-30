import type { SlotKey, UtilityKind } from '../core/types';

export type WeaponRarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'epic';
export type GunProjectileKind = 'bullet' | 'bolt' | 'shock' | 'heavy';

export interface WeaponDef {
  id: string;
  name: string;
  codename: string;
  slot: SlotKey;
  rarity: WeaponRarity;
  price: number;
  icon: string;
  tagline: string;
  description: string;
  /** Shared */
  damage: number;
  fireRate: number; // shots (or burst cycles) per second
  range: number;
  knockback: number;
  sound: string;
  color: string;
  /** Guns */
  mag?: number;
  reserve?: number;
  reloadTime?: number;
  projectileSpeed?: number;
  spread?: number; // degrees
  projectiles?: number;
  pierce?: number;
  burst?: number;
  burstDelay?: number;
  chain?: number;
  projectileKind?: GunProjectileKind;
  movePenalty?: number;
  /** Melee */
  reach?: number;
  arc?: number; // degrees
  cooldown?: number;
  charges?: number;
  chargeRegen?: number;
  meleeEffect?: 'none' | 'bleed' | 'stun';
  bleedDps?: number;
  bleedTime?: number;
  stunTime?: number;
  /** Utility */
  utilityKind?: UtilityKind;
  useCooldown?: number;
}

const W = (d: WeaponDef): WeaponDef => d;

export const WEAPON_LIST: WeaponDef[] = [
  // ───────────── PRIMARIES ─────────────
  W({
    id: 'starter_pistol', name: 'Starter Pistol', codename: 'M9 SERVICE', slot: 'primary', rarity: 'starter', price: 0, icon: 'pistol',
    tagline: 'Reliable starter pistol.', description: 'A balanced service pistol. Accurate, dependable, and always ready.',
    damage: 24, fireRate: 3.1, mag: 12, reserve: 72, reloadTime: 1.35, range: 540, projectileSpeed: 1250, spread: 1.6,
    projectiles: 1, knockback: 40, sound: 'pistol', color: '#ffe0a3', projectileKind: 'bullet',
  }),
  W({
    id: 'ak47', name: 'AK-47', codename: 'VESPER-47', slot: 'primary', rarity: 'uncommon', price: 450, icon: 'rifle',
    tagline: 'Reliable automatic rifle.', description: 'Hard-hitting automatic fire with a deep magazine and long reach.',
    damage: 31, fireRate: 7.8, mag: 30, reserve: 120, reloadTime: 2.15, range: 660, projectileSpeed: 1500, spread: 3.2,
    projectiles: 1, knockback: 70, sound: 'rifle', color: '#ffd27a', projectileKind: 'bullet',
  }),
  W({
    id: 'smg', name: 'Vesper SMG', codename: 'KITE-9', slot: 'primary', rarity: 'uncommon', price: 380, icon: 'smg',
    tagline: 'Fast firing, compact.', description: 'A blistering rate of fire that shreds close packs of infected.',
    damage: 15, fireRate: 12.5, mag: 28, reserve: 168, reloadTime: 1.65, range: 470, projectileSpeed: 1300, spread: 4.6,
    projectiles: 1, knockback: 35, sound: 'smg', color: '#ffdf94', projectileKind: 'bullet',
  }),
  W({
    id: 'shotgun', name: 'Breacher 12', codename: 'M12 BREACHER', slot: 'primary', rarity: 'rare', price: 520, icon: 'shotgun',
    tagline: 'Devastating at close range.', description: 'Eight pellets per shell. Clears a doorway in one pull of the trigger.',
    damage: 13, fireRate: 1.3, mag: 6, reserve: 36, reloadTime: 2.25, range: 370, projectileSpeed: 1200, spread: 13,
    projectiles: 8, knockback: 120, sound: 'shotgun', color: '#ffb86b', projectileKind: 'heavy',
  }),
  W({
    id: 'burst_rifle', name: 'VK-3 Burst Rifle', codename: 'VK-3', slot: 'primary', rarity: 'rare', price: 600, icon: 'burst',
    tagline: 'Three-round precision bursts.', description: 'Controlled bursts with excellent range and accuracy.',
    damage: 27, fireRate: 1.45, mag: 24, reserve: 120, reloadTime: 1.9, range: 700, projectileSpeed: 1700, spread: 1.8,
    projectiles: 1, burst: 3, burstDelay: 0.055, knockback: 45, sound: 'burst', color: '#ffe8a8', projectileKind: 'bullet',
  }),
  W({
    id: 'crossbow', name: 'Warden Crossbow', codename: 'WARDEN-X', slot: 'primary', rarity: 'rare', price: 550, icon: 'crossbow',
    tagline: 'Heavy bolts that pierce ranks.', description: 'Slow to load, but each bolt punches through several infected.',
    damage: 155, fireRate: 1.05, mag: 1, reserve: 24, reloadTime: 1.45, range: 800, projectileSpeed: 1500, spread: 0.5,
    projectiles: 1, pierce: 3, knockback: 80, sound: 'crossbow', color: '#d8ffbd', projectileKind: 'bolt',
  }),
  W({
    id: 'minigun', name: 'Ironhail Minigun', codename: 'M7 IRONHAIL', slot: 'primary', rarity: 'epic', price: 950, icon: 'minigun',
    tagline: 'A storm of lead. Slow to reload.', description: 'Enormous magazine and blistering fire rate. Slows you down while firing.',
    damage: 13, fireRate: 17, mag: 150, reserve: 300, reloadTime: 3.8, range: 560, projectileSpeed: 1600, spread: 6,
    projectiles: 1, knockback: 25, sound: 'minigun', color: '#ffd27a', projectileKind: 'bullet', movePenalty: 0.86,
  }),

  // ───────────── SECONDARIES ─────────────
  W({
    id: 'backup_handgun', name: 'P17 Backup', codename: 'P17 SIDEARM', slot: 'secondary', rarity: 'starter', price: 0, icon: 'pistol',
    tagline: 'Backup handgun.', description: 'A heavy little sidearm. Covers you while the primary reloads or when threats get close.',
    damage: 33, fireRate: 2.5, mag: 7, reserve: 42, reloadTime: 1.5, range: 450, projectileSpeed: 1150, spread: 2.2,
    projectiles: 1, knockback: 80, sound: 'pistol_heavy', color: '#ffc98a', projectileKind: 'bullet',
  }),
  W({
    id: 'revolver', name: '.44 Revolver', codename: 'JUDGE .44', slot: 'secondary', rarity: 'uncommon', price: 420, icon: 'revolver',
    tagline: 'Six rounds. Massive stopping power.', description: 'Slow, heavy shots that punch through a target and stagger it hard.',
    damage: 66, fireRate: 1.75, mag: 6, reserve: 36, reloadTime: 2.0, range: 520, projectileSpeed: 1400, spread: 1.4,
    projectiles: 1, pierce: 1, knockback: 140, sound: 'revolver', color: '#ffcf73', projectileKind: 'heavy',
  }),
  W({
    id: 'compact_smg', name: 'Wasp Compact SMG', codename: 'WASP-C', slot: 'secondary', rarity: 'rare', price: 480, icon: 'smg',
    tagline: 'A pocket-sized bullet hose.', description: 'Tiny, fast, and surprisingly hungry. Excellent for swarms at close range.',
    damage: 12, fireRate: 11.5, mag: 18, reserve: 108, reloadTime: 1.35, range: 390, projectileSpeed: 1250, spread: 5.2,
    projectiles: 1, knockback: 25, sound: 'smg', color: '#ffe0a3', projectileKind: 'bullet',
  }),
  W({
    id: 'burst_pistol', name: 'Trident Burst Pistol', codename: 'TRIDENT-3', slot: 'secondary', rarity: 'rare', price: 500, icon: 'burst',
    tagline: 'Three-round bursts in a sidearm.', description: 'Delivers precise bursts at mid range without emptying a reserve.',
    damage: 21, fireRate: 1.9, mag: 15, reserve: 75, reloadTime: 1.45, range: 480, projectileSpeed: 1350, spread: 2.2,
    projectiles: 1, burst: 3, burstDelay: 0.05, knockback: 35, sound: 'burst', color: '#ffd27a', projectileKind: 'bullet',
  }),
  W({
    id: 'shock_pistol', name: 'ARC-9 Shock Pistol', codename: 'ARC-9', slot: 'secondary', rarity: 'epic', price: 620, icon: 'shock',
    tagline: 'Arcs lightning between infected.', description: 'Every bolt jumps to two nearby targets. Shuts down packs and shields.',
    damage: 28, fireRate: 2.2, mag: 8, reserve: 48, reloadTime: 1.5, range: 460, projectileSpeed: 1450, spread: 1.2,
    projectiles: 1, chain: 2, knockback: 50, sound: 'shock', color: '#77e6ff', projectileKind: 'shock',
  }),

  // ───────────── MELEE ─────────────
  W({
    id: 'knife', name: 'Combat Knife', codename: 'K-BAR', slot: 'melee', rarity: 'starter', price: 0, icon: 'knife',
    tagline: 'Quick, efficient, always there.', description: 'A fast slash with a tight arc. Kills refund one melee charge.',
    damage: 58, fireRate: 1, range: 0, reach: 88, arc: 115, cooldown: 0.52, charges: 8, chargeRegen: 3.4,
    knockback: 90, sound: 'melee', color: '#d7e3ea', meleeEffect: 'none',
  }),
  W({
    id: 'machete', name: 'Rustwatch Machete', codename: 'RUSTWATCH', slot: 'melee', rarity: 'uncommon', price: 350, icon: 'machete',
    tagline: 'Wide cuts that cause bleeding.', description: 'A broad swing that leaves infected bleeding for several seconds.',
    damage: 74, fireRate: 1, range: 0, reach: 98, arc: 130, cooldown: 0.48, charges: 10, chargeRegen: 3.2,
    knockback: 100, sound: 'melee', color: '#e6d6bd', meleeEffect: 'bleed', bleedDps: 12, bleedTime: 3,
  }),
  W({
    id: 'katana', name: 'Kage Katana', codename: 'KAGE', slot: 'melee', rarity: 'rare', price: 500, icon: 'katana',
    tagline: 'Long reach, sweeping cuts.', description: 'A elegant blade with a huge cutting arc and excellent reach.',
    damage: 90, fireRate: 1, range: 0, reach: 118, arc: 160, cooldown: 0.46, charges: 10, chargeRegen: 3.0,
    knockback: 110, sound: 'melee', color: '#e8f4ff', meleeEffect: 'none',
  }),
  W({
    id: 'war_hammer', name: 'Titan War Hammer', codename: 'TITAN', slot: 'melee', rarity: 'epic', price: 650, icon: 'hammer',
    tagline: 'Crushing blows that stun.', description: 'Slow, massive hits that stun everything in front of you.',
    damage: 165, fireRate: 1, range: 0, reach: 108, arc: 100, cooldown: 0.95, charges: 6, chargeRegen: 4.2,
    knockback: 260, sound: 'melee_heavy', color: '#ffb86b', meleeEffect: 'stun', stunTime: 1.1,
  }),

  // ───────────── UTILITY ─────────────
  W({
    id: 'grenade', name: 'Frag Grenade', codename: 'M67 FRAG', slot: 'utility', rarity: 'starter', price: 0, icon: 'grenade',
    tagline: 'Explosive area damage.', description: 'Throw toward the cursor. Detonates after a short fuse. 3 charges.',
    damage: 150, fireRate: 1, range: 420, knockback: 260, sound: 'throw', color: '#ffb45e',
    charges: 3, useCooldown: 0.9, utilityKind: 'grenade',
  }),
  W({
    id: 'molotov', name: 'Molotov', codename: 'ASH COCKTAIL', slot: 'utility', rarity: 'uncommon', price: 420, icon: 'molotov',
    tagline: 'Leaves a burning zone.', description: 'Shatters into a burning pool that scorches infected for several seconds. 2 charges.',
    damage: 26, fireRate: 1, range: 400, knockback: 0, sound: 'throw', color: '#ff7a3c',
    charges: 2, useCooldown: 1.0, utilityKind: 'molotov',
  }),
  W({
    id: 'medkit', name: 'Field Medkit', codename: 'AID-2', slot: 'utility', rarity: 'uncommon', price: 300, icon: 'medkit',
    tagline: 'Instantly restores health.', description: 'Use to restore 45 health (improved by healing upgrades). 2 charges.',
    damage: 45, fireRate: 1, range: 0, knockback: 0, sound: 'heal', color: '#5ff0a8',
    charges: 2, useCooldown: 1.2, utilityKind: 'medkit',
  }),
  W({
    id: 'shock_mine', name: 'Tesla Mine', codename: 'TESLA-7', slot: 'utility', rarity: 'rare', price: 480, icon: 'mine',
    tagline: 'Stuns and slows nearby infected.', description: 'Deploy at the cursor. The first infected to approach triggers a stunning arc burst. 3 charges.',
    damage: 60, fireRate: 1, range: 360, knockback: 80, sound: 'throw', color: '#77e6ff',
    charges: 3, useCooldown: 0.8, utilityKind: 'shock_mine',
  }),
  W({
    id: 'support_drone', name: 'Watcher Drone', codename: 'WATCHER', slot: 'utility', rarity: 'epic', price: 700, icon: 'drone',
    tagline: 'Orbiting sentry that fires on threats.', description: 'Deploys a combat drone for 14 seconds. It orbits you and fires at nearby infected. 1 charge.',
    damage: 14, fireRate: 2.6, range: 430, knockback: 20, sound: 'deploy', color: '#8ef0ff',
    charges: 1, useCooldown: 1.5, utilityKind: 'drone',
  }),
];

export const WEAPONS: Record<string, WeaponDef> = Object.fromEntries(WEAPON_LIST.map((w) => [w.id, w]));
export const STARTER_WEAPONS = ['starter_pistol', 'backup_handgun', 'knife', 'grenade'];
export const SLOT_LABELS: Record<SlotKey, string> = { primary: 'PRIMARY', secondary: 'SECONDARY', melee: 'MELEE', utility: 'UTILITY' };
export const SLOT_KEYS: Record<SlotKey, string> = { primary: 'AUTO', secondary: 'AUTO', melee: 'Q', utility: 'E / RMB' };

export const weaponRarityColor = (r: WeaponRarity) =>
  ({ starter: '#c8d0d8', common: '#aab2bd', uncommon: '#5bd68b', rare: '#4aa8ff', epic: '#b36bff' }[r] ?? '#c8d0d8');

// ───────────── Runtime stat projection ─────────────

export interface CombatStats {
  damageMult: number;
  fireRateMult: number;
  reloadSpeedMult: number;
  headshotChance: number;
  headshotDamageMult: number;
  projSpeedMult: number;
  extraProjectiles: number;
  pierceBonus: number;
  chainBonus: number;
  explodeRadius: number;
  explodeFrac: number;
  ammoPickupMult: number;
  ammoFreeChance: number;
  moveSpeedMult: number;
  maxHealthBonus: number;
  healingMult: number;
  magMult: number;
  reserveMult: number;
  adrenalineMove: number;
  adrenalineDr: number;
  critNovaRadius: number;
  critNovaFrac: number;
  shockOnHeadshotJumps: number;
  shockOnHeadshotFrac: number;
  bossDamageMult: number;
  charmValueMult: number;
  ouroborosJumps: number;
  ouroborosFrac: number;
  headshotRefund: number;
  ringShotEvery: number;
  ringShotFrac: number;
  phoenix: boolean;
  critMultBonusFlat: number;
}

export const createBaseStats = (): CombatStats => ({
  damageMult: 1,
  fireRateMult: 1,
  reloadSpeedMult: 1,
  headshotChance: 0.15,
  headshotDamageMult: 1.75,
  projSpeedMult: 1,
  extraProjectiles: 0,
  pierceBonus: 0,
  chainBonus: 0,
  explodeRadius: 0,
  explodeFrac: 0,
  ammoPickupMult: 1,
  ammoFreeChance: 0,
  moveSpeedMult: 1,
  maxHealthBonus: 0,
  healingMult: 1,
  magMult: 1, // 1 + bonuses
  reserveMult: 1, // 1 + bonuses
  adrenalineMove: 0,
  adrenalineDr: 0,
  critNovaRadius: 0,
  critNovaFrac: 0,
  shockOnHeadshotJumps: 0,
  shockOnHeadshotFrac: 0,
  bossDamageMult: 1,
  charmValueMult: 1,
  ouroborosJumps: 0,
  ouroborosFrac: 0,
  headshotRefund: 0,
  ringShotEvery: 0,
  ringShotFrac: 0,
  phoenix: false,
  critMultBonusFlat: 0,
});

export interface GunRuntime {
  id: string;
  def: WeaponDef;
  slot: 'primary' | 'secondary';
  damage: number;
  fireRate: number;
  mag: number;
  reserveCap: number;
  reloadTime: number;
  range: number;
  projectileSpeed: number;
  spread: number;
  projectiles: number;
  pierce: number;
  burst: number;
  burstDelay: number;
  chain: number;
  explodeRadius: number;
  explodeFrac: number;
  knockback: number;
  projectileKind: GunProjectileKind;
  color: string;
  movePenalty: number;
  sound: string;
}

export interface MeleeRuntime {
  id: string;
  def: WeaponDef;
  damage: number;
  reach: number;
  arc: number; // radians
  cooldown: number;
  charges: number;
  chargeRegen: number;
  knockback: number;
  effect: 'none' | 'bleed' | 'stun';
  bleedDps: number;
  bleedTime: number;
  stunTime: number;
  color: string;
  sound: string;
}

export interface UtilityRuntime {
  id: string;
  def: WeaponDef;
  kind: UtilityKind;
  damage: number;
  range: number;
  cooldown: number;
  charges: number;
  color: string;
}

export const buildGunRuntime = (def: WeaponDef, s: CombatStats): GunRuntime => ({
  id: def.id,
  def,
  slot: def.slot as 'primary' | 'secondary',
  damage: def.damage * s.damageMult,
  fireRate: def.fireRate * s.fireRateMult,
  mag: Math.max(1, Math.round((def.mag ?? 1) * s.magMult)),
  reserveCap: Math.max(0, Math.round((def.reserve ?? 0) * s.reserveMult)),
  reloadTime: (def.reloadTime ?? 1.5) / s.reloadSpeedMult,
  range: def.range,
  projectileSpeed: (def.projectileSpeed ?? 1200) * s.projSpeedMult,
  spread: def.spread ?? 2,
  projectiles: Math.max(1, (def.projectiles ?? 1) + s.extraProjectiles),
  pierce: (def.pierce ?? 0) + s.pierceBonus,
  burst: def.burst ?? 1,
  burstDelay: def.burstDelay ?? 0.05,
  chain: (def.chain ?? 0) + s.chainBonus,
  explodeRadius: Math.max(0, s.explodeRadius),
  explodeFrac: s.explodeFrac,
  knockback: def.knockback,
  projectileKind: def.projectileKind ?? 'bullet',
  color: def.color,
  movePenalty: def.movePenalty ?? 1,
  sound: def.sound,
});

export const buildMeleeRuntime = (def: WeaponDef, s: CombatStats): MeleeRuntime => ({
  id: def.id,
  def,
  damage: def.damage * s.damageMult,
  reach: def.reach ?? 90,
  arc: ((def.arc ?? 110) * Math.PI) / 180,
  cooldown: (def.cooldown ?? 0.5) / Math.sqrt(s.fireRateMult),
  charges: def.charges ?? 8,
  chargeRegen: def.chargeRegen ?? 3.4,
  knockback: def.knockback,
  effect: def.meleeEffect ?? 'none',
  bleedDps: (def.bleedDps ?? 0) * s.damageMult,
  bleedTime: def.bleedTime ?? 0,
  stunTime: def.stunTime ?? 0,
  color: def.color,
  sound: def.sound,
});

export const buildUtilityRuntime = (def: WeaponDef, s: CombatStats): UtilityRuntime => ({
  id: def.id,
  def,
  kind: def.utilityKind ?? 'grenade',
  damage: def.damage * (def.utilityKind === 'medkit' || def.utilityKind === 'drone' ? (def.utilityKind === 'medkit' ? s.healingMult : s.damageMult) : s.damageMult),
  range: def.range,
  cooldown: def.useCooldown ?? 1,
  charges: def.charges ?? 2,
  color: def.color,
});
