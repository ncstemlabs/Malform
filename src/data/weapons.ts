import type { SlotKey, UtilityKind } from '../core/types';
import { inflateCoins, inflateHeads } from './economy';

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
  /** Another weapon that must be owned at the given phase before this one can be bought. */
  requires?: { weaponId: string; phase: number };
  /** Training-only weapon: hidden from the loadout and the shop. */
  tutorialOnly?: boolean;
}

const W = (d: WeaponDef): WeaponDef => d;

export const WEAPON_LIST: WeaponDef[] = [
  // ───────────── PRIMARIES ─────────────
  W({
    id: 'noob_pistol', name: 'Noob Pistol', codename: 'MK-0 SCRAP', slot: 'primary', rarity: 'starter', price: 0, icon: 'pistol', tutorialOnly: true,
    tagline: 'A weak training pistol.', description: 'Worn, slow and inaccurate. Used only in training. Buy the Starter Pistol to retire it.',
    damage: 9, fireRate: 2.1, mag: 10, reserve: 60, reloadTime: 1.5, range: 430, projectileSpeed: 1100, spread: 3.4,
    projectiles: 1, knockback: 25, sound: 'pistol', color: '#c9bfae', projectileKind: 'bullet',
  }),
  W({
    id: 'starter_pistol', name: 'Starter Pistol', codename: 'M9 SERVICE', slot: 'primary', rarity: 'starter', price: 0, icon: 'pistol',
    tagline: 'Reliable starter pistol.', description: 'A balanced service pistol. Accurate, dependable, and always ready.',
    damage: 24, fireRate: 3.1, mag: 12, reserve: 72, reloadTime: 1.35, range: 540, projectileSpeed: 1250, spread: 1.6,
    projectiles: 1, knockback: 40, sound: 'pistol', color: '#ffe0a3', projectileKind: 'bullet',
  }),
  W({
    id: 'ak47', name: 'AK-47', codename: 'VESPER-47', slot: 'primary', rarity: 'uncommon', price: 2200, icon: 'rifle',
    tagline: 'Reliable automatic rifle.', description: 'Hard-hitting automatic fire with a deep magazine and long reach.',
    damage: 31, fireRate: 7.8, mag: 30, reserve: 120, reloadTime: 2.15, range: 660, projectileSpeed: 1500, spread: 3.2,
    projectiles: 1, knockback: 70, sound: 'rifle', color: '#ffd27a', projectileKind: 'bullet',
  }),
  W({
    id: 'smg', name: 'Vesper SMG', codename: 'KITE-9', slot: 'primary', rarity: 'uncommon', price: 1400, icon: 'smg',
    tagline: 'Fast firing, compact.', description: 'A blistering rate of fire that shreds close packs of infected.',
    damage: 15, fireRate: 12.5, mag: 28, reserve: 168, reloadTime: 1.65, range: 470, projectileSpeed: 1300, spread: 4.6,
    projectiles: 1, knockback: 35, sound: 'smg', color: '#ffdf94', projectileKind: 'bullet',
  }),
  W({
    id: 'shotgun', name: 'Breacher 12', codename: 'M12 BREACHER', slot: 'primary', rarity: 'rare', price: 3200, icon: 'shotgun',
    requires: { weaponId: 'smg', phase: 2 },
    tagline: 'Devastating at close range.', description: 'Eight pellets per shell. Clears a doorway in one pull of the trigger.',
    damage: 13, fireRate: 1.3, mag: 6, reserve: 36, reloadTime: 2.25, range: 370, projectileSpeed: 1200, spread: 13,
    projectiles: 8, knockback: 120, sound: 'shotgun', color: '#ffb86b', projectileKind: 'heavy',
  }),
  W({
    id: 'burst_rifle', name: 'VK-3 Burst Rifle', codename: 'VK-3', slot: 'primary', rarity: 'rare', price: 4000, icon: 'burst',
    requires: { weaponId: 'carbine', phase: 2 },
    tagline: 'Three-round precision bursts.', description: 'Controlled bursts with excellent range and accuracy.',
    damage: 27, fireRate: 1.45, mag: 24, reserve: 120, reloadTime: 1.9, range: 700, projectileSpeed: 1700, spread: 1.8,
    projectiles: 1, burst: 3, burstDelay: 0.055, knockback: 45, sound: 'burst', color: '#ffe8a8', projectileKind: 'bullet',
  }),
  W({
    id: 'crossbow', name: 'Warden Crossbow', codename: 'WARDEN-X', slot: 'primary', rarity: 'rare', price: 4800, icon: 'crossbow',
    requires: { weaponId: 'starter_pistol', phase: 2 },
    tagline: 'Heavy bolts that pierce ranks.', description: 'Slow to load, but each bolt punches through several infected.',
    damage: 155, fireRate: 1.05, mag: 1, reserve: 24, reloadTime: 1.45, range: 800, projectileSpeed: 1500, spread: 0.5,
    projectiles: 1, pierce: 3, knockback: 80, sound: 'crossbow', color: '#d8ffbd', projectileKind: 'bolt',
  }),
  W({
    id: 'sniper', name: 'Longwatch Sniper', codename: 'LONGWATCH .50', slot: 'primary', rarity: 'epic', price: 9500, icon: 'sniper',
    requires: { weaponId: 'crossbow', phase: 2 },
    tagline: 'One shot from across the block.', description: 'A bolt-action rifle with extreme range and damage. Rounds pierce two targets. Slow to fire and reload.',
    damage: 230, fireRate: 0.8, mag: 5, reserve: 30, reloadTime: 2.6, range: 1050, projectileSpeed: 2300, spread: 0.4,
    projectiles: 1, pierce: 2, knockback: 160, sound: 'crossbow', color: '#bfe9ff', projectileKind: 'bolt',
  }),
  W({
    id: 'minigun', name: 'Ironhail Minigun', codename: 'M7 IRONHAIL', slot: 'primary', rarity: 'epic', price: 12000, icon: 'minigun',
    requires: { weaponId: 'tmp', phase: 2 },
    tagline: 'A storm of lead. Slow to reload.', description: 'Enormous magazine and blistering fire rate. Slows you down while firing.',
    damage: 13, fireRate: 17, mag: 150, reserve: 300, reloadTime: 3.8, range: 560, projectileSpeed: 1600, spread: 6,
    projectiles: 1, knockback: 25, sound: 'minigun', color: '#ffd27a', projectileKind: 'bullet', movePenalty: 0.86,
  }),

  W({
    id: 'rail', name: 'Vesper Railgun', codename: 'ARC-RAIL', slot: 'primary', rarity: 'epic', price: 9000, icon: 'shock',
    requires: { weaponId: 'burst_rifle', phase: 2 },
    tagline: 'One hyper-velocity slug. Total penetration.', description: 'A magnetic rail slug that pierces four infected and hits like a truck. Very slow to cycle.',
    damage: 420, fireRate: 0.55, mag: 3, reserve: 18, reloadTime: 2.4, range: 1150, projectileSpeed: 3200, spread: 0.2,
    projectiles: 1, pierce: 4, knockback: 200, sound: 'crossbow', color: '#b9e6ff', projectileKind: 'bolt',
  }),
  W({
    id: 'flak', name: 'Breaker Auto-Shotgun', codename: 'M12A AUTO', slot: 'primary', rarity: 'epic', price: 6500, icon: 'shotgun',
    requires: { weaponId: 'shotgun', phase: 2 },
    tagline: 'Automatic shell hose for close crowds.', description: 'Six pellets per shell at automatic speed. Shreds packs but burns through reserves.',
    damage: 11, fireRate: 2.4, mag: 10, reserve: 60, reloadTime: 2.4, range: 400, projectileSpeed: 1250, spread: 15,
    projectiles: 6, knockback: 90, sound: 'shotgun', color: '#ffb86b', projectileKind: 'heavy', movePenalty: 0.94,
  }),
  W({
    id: 'carbine', name: 'Vesper Carbine', codename: 'VK-C', slot: 'primary', rarity: 'uncommon', price: 1900, icon: 'rifle',
    tagline: 'Accurate mid-range rifle.', description: 'High velocity rounds with a tight spread. Rewards steady aim and headshots.',
    damage: 38, fireRate: 6.2, mag: 20, reserve: 120, reloadTime: 1.85, range: 760, projectileSpeed: 1900, spread: 1.5,
    projectiles: 1, knockback: 60, sound: 'rifle', color: '#ffd88a', projectileKind: 'bullet',
  }),
  W({
    id: 'tmp', name: 'Tempest LMG', codename: 'TMP-60', slot: 'primary', rarity: 'rare', price: 4200, icon: 'minigun',
    requires: { weaponId: 'ak47', phase: 2 },
    tagline: 'Sixty rounds of sustained pressure.', description: 'A light machine gun with a deep magazine and a slow reload. Slows you slightly while firing.',
    damage: 22, fireRate: 11.5, mag: 60, reserve: 240, reloadTime: 3.0, range: 620, projectileSpeed: 1650, spread: 4.4,
    projectiles: 1, knockback: 35, sound: 'minigun', color: '#ffd27a', projectileKind: 'bullet', movePenalty: 0.93,
  }),

  // ───────────── SECONDARIES ─────────────
  W({
    id: 'backup_handgun', name: 'P17 Backup', codename: 'P17 SIDEARM', slot: 'secondary', rarity: 'starter', price: 0, icon: 'pistol',
    tagline: 'Backup handgun.', description: 'A heavy little sidearm. Backs you up when the primary runs dry or when threats get close. It cannot fire while a gun is reloading.',
    damage: 33, fireRate: 2.5, mag: 7, reserve: 42, reloadTime: 1.5, range: 450, projectileSpeed: 1150, spread: 2.2,
    projectiles: 1, knockback: 80, sound: 'pistol_heavy', color: '#ffc98a', projectileKind: 'bullet',
  }),
  W({
    id: 'revolver', name: '.44 Revolver', codename: 'JUDGE .44', slot: 'secondary', rarity: 'uncommon', price: 1600, icon: 'revolver',
    tagline: 'Six rounds. Massive stopping power.', description: 'Slow, heavy shots that punch through a target and stagger it hard.',
    damage: 66, fireRate: 1.75, mag: 6, reserve: 36, reloadTime: 2.0, range: 520, projectileSpeed: 1400, spread: 1.4,
    projectiles: 1, pierce: 1, knockback: 140, sound: 'revolver', color: '#ffcf73', projectileKind: 'heavy',
  }),
  W({
    id: 'compact_smg', name: 'Wasp Compact SMG', codename: 'WASP-C', slot: 'secondary', rarity: 'rare', price: 2200, icon: 'smg',
    requires: { weaponId: 'backup_handgun', phase: 2 },
    tagline: 'A pocket-sized bullet hose.', description: 'Tiny, fast, and surprisingly hungry. Excellent for swarms at close range.',
    damage: 12, fireRate: 11.5, mag: 18, reserve: 108, reloadTime: 1.35, range: 390, projectileSpeed: 1250, spread: 5.2,
    projectiles: 1, knockback: 25, sound: 'smg', color: '#ffe0a3', projectileKind: 'bullet',
  }),
  W({
    id: 'burst_pistol', name: 'Trident Burst Pistol', codename: 'TRIDENT-3', slot: 'secondary', rarity: 'rare', price: 2600, icon: 'burst',
    requires: { weaponId: 'revolver', phase: 2 },
    tagline: 'Three-round bursts in a sidearm.', description: 'Delivers precise bursts at mid range without emptying a reserve.',
    damage: 21, fireRate: 1.9, mag: 15, reserve: 75, reloadTime: 1.45, range: 480, projectileSpeed: 1350, spread: 2.2,
    projectiles: 1, burst: 3, burstDelay: 0.05, knockback: 35, sound: 'burst', color: '#ffd27a', projectileKind: 'bullet',
  }),
  W({
    id: 'shock_pistol', name: 'ARC-9 Shock Pistol', codename: 'ARC-9', slot: 'secondary', rarity: 'epic', price: 3600, icon: 'shock',
    requires: { weaponId: 'burst_pistol', phase: 2 },
    tagline: 'Arcs lightning between infected.', description: 'Every bolt jumps to two nearby targets. Shuts down packs and shields.',
    damage: 28, fireRate: 2.2, mag: 8, reserve: 48, reloadTime: 1.5, range: 460, projectileSpeed: 1450, spread: 1.2,
    projectiles: 1, chain: 2, knockback: 50, sound: 'shock', color: '#77e6ff', projectileKind: 'shock',
  }),

  W({
    id: 'twin', name: 'Gemini Machine Pistol', codename: 'GEMINI-2', slot: 'secondary', rarity: 'epic', price: 3800, icon: 'smg',
    requires: { weaponId: 'compact_smg', phase: 2 },
    tagline: 'A sidearm that never stops talking.', description: 'Huge fire rate and a 24-round magazine. Falls off at long range.',
    damage: 13, fireRate: 13, mag: 24, reserve: 144, reloadTime: 1.5, range: 400, projectileSpeed: 1300, spread: 5.0,
    projectiles: 1, knockback: 25, sound: 'smg', color: '#ffe0a3', projectileKind: 'bullet',
  }),
  W({
    id: 'magnum', name: 'Judge Magnum', codename: 'JUDGE-X', slot: 'secondary', rarity: 'rare', price: 2400, icon: 'revolver',
    requires: { weaponId: 'revolver', phase: 3 },
    tagline: 'Hand cannon that punches through ranks.', description: 'Five heavy rounds that pierce two targets and stagger hard.',
    damage: 95, fireRate: 1.5, mag: 5, reserve: 30, reloadTime: 1.9, range: 600, projectileSpeed: 1600, spread: 1.0,
    projectiles: 1, pierce: 2, knockback: 180, sound: 'revolver', color: '#ffcf73', projectileKind: 'heavy',
  }),

  // ───────────── MELEE ─────────────
  W({
    id: 'knife', name: 'Combat Knife', codename: 'K-BAR', slot: 'melee', rarity: 'starter', price: 0, icon: 'knife',
    tagline: 'Quick, efficient, always there.', description: 'A fast slash with a tight arc. Kills refund one melee charge.',
    damage: 58, fireRate: 1, range: 0, reach: 88, arc: 115, cooldown: 0.52, charges: 8, chargeRegen: 3.4,
    knockback: 90, sound: 'melee', color: '#d7e3ea', meleeEffect: 'none',
  }),
  W({
    id: 'machete', name: 'Rustwatch Machete', codename: 'RUSTWATCH', slot: 'melee', rarity: 'uncommon', price: 1200, icon: 'machete',
    requires: { weaponId: 'knife', phase: 2 },
    tagline: 'Wide cuts that cause bleeding.', description: 'A broad swing that leaves infected bleeding for several seconds.',
    damage: 74, fireRate: 1, range: 0, reach: 98, arc: 130, cooldown: 0.48, charges: 10, chargeRegen: 3.2,
    knockback: 100, sound: 'melee', color: '#e6d6bd', meleeEffect: 'bleed', bleedDps: 12, bleedTime: 3,
  }),
  W({
    id: 'katana', name: 'Kage Katana', codename: 'KAGE', slot: 'melee', rarity: 'rare', price: 2400, icon: 'katana',
    requires: { weaponId: 'machete', phase: 2 },
    tagline: 'Long reach, sweeping cuts.', description: 'A elegant blade with a huge cutting arc and excellent reach.',
    damage: 90, fireRate: 1, range: 0, reach: 118, arc: 160, cooldown: 0.46, charges: 10, chargeRegen: 3.0,
    knockback: 110, sound: 'melee', color: '#e8f4ff', meleeEffect: 'none',
  }),
  W({
    id: 'war_hammer', name: 'Titan War Hammer', codename: 'TITAN', slot: 'melee', rarity: 'epic', price: 3800, icon: 'hammer',
    requires: { weaponId: 'katana', phase: 2 },
    tagline: 'Crushing blows that stun.', description: 'Slow, massive hits that stun everything in front of you.',
    damage: 165, fireRate: 1, range: 0, reach: 108, arc: 100, cooldown: 0.95, charges: 6, chargeRegen: 4.2,
    knockback: 260, sound: 'melee_heavy', color: '#ffb86b', meleeEffect: 'stun', stunTime: 1.1,
  }),

  W({
    id: 'chainblade', name: 'Ripper Chainblade', codename: 'RIPPER', slot: 'melee', rarity: 'epic', price: 4200, icon: 'katana',
    requires: { weaponId: 'katana', phase: 3 },
    tagline: 'A screaming blade that never slows.', description: 'Fast wide swings that leave deep bleeding wounds.',
    damage: 105, fireRate: 1, range: 0, reach: 108, arc: 128, cooldown: 0.36, charges: 12, chargeRegen: 2.6,
    knockback: 110, sound: 'melee', color: '#ffd0a0', meleeEffect: 'bleed', bleedDps: 18, bleedTime: 3,
  }),

  // ───────────── UTILITY ─────────────
  W({
    id: 'grenade', name: 'Frag Grenade', codename: 'M67 FRAG', slot: 'utility', rarity: 'starter', price: 0, icon: 'grenade',
    tagline: 'Explosive area damage.', description: 'Throw toward the cursor. Detonates after a short fuse. 3 charges.',
    damage: 150, fireRate: 1, range: 420, knockback: 260, sound: 'throw', color: '#ffb45e',
    charges: 3, useCooldown: 0.9, utilityKind: 'grenade',
  }),
  W({
    id: 'molotov', name: 'Molotov', codename: 'ASH COCKTAIL', slot: 'utility', rarity: 'uncommon', price: 1600, icon: 'molotov',
    requires: { weaponId: 'grenade', phase: 2 },
    tagline: 'Leaves a burning zone.', description: 'Shatters into a burning pool that scorches infected for several seconds. 2 charges.',
    damage: 26, fireRate: 1, range: 400, knockback: 0, sound: 'throw', color: '#ff7a3c',
    charges: 2, useCooldown: 1.0, utilityKind: 'molotov',
  }),
  W({
    id: 'medkit', name: 'Field Medkit', codename: 'AID-2', slot: 'utility', rarity: 'uncommon', price: 900, icon: 'medkit',
    requires: { weaponId: 'grenade', phase: 2 },
    tagline: 'Instantly restores health.', description: 'Use to restore 45 health (improved by healing upgrades). 2 charges.',
    damage: 45, fireRate: 1, range: 0, knockback: 0, sound: 'heal', color: '#5ff0a8',
    charges: 2, useCooldown: 1.2, utilityKind: 'medkit',
  }),
  W({
    id: 'shock_mine', name: 'Tesla Mine', codename: 'TESLA-7', slot: 'utility', rarity: 'rare', price: 2200, icon: 'mine',
    requires: { weaponId: 'molotov', phase: 2 },
    tagline: 'Stuns and slows nearby infected.', description: 'Deploy at the cursor. The first infected to approach triggers a stunning arc burst. 3 charges.',
    damage: 60, fireRate: 1, range: 360, knockback: 80, sound: 'throw', color: '#77e6ff',
    charges: 3, useCooldown: 0.8, utilityKind: 'shock_mine',
  }),
  W({
    id: 'support_drone', name: 'Watcher Drone', codename: 'WATCHER', slot: 'utility', rarity: 'epic', price: 3400, icon: 'drone',
    requires: { weaponId: 'shock_mine', phase: 2 },
    tagline: 'Orbiting sentry that fires on threats.', description: 'Deploys a heavy combat drone for 16 seconds. It orbits you, locks laser sights and fires rapidly at nearby infected. 1 charge.',
    damage: 26, fireRate: 4.2, range: 520, knockback: 24, sound: 'deploy', color: '#8ef0ff',
    charges: 1, useCooldown: 1.5, utilityKind: 'drone',
  }),
];

// Economy inflation: the 1.3.0 multiplier plus the 1.3.2 inflation pass, rounded to clean hundreds.
export const PRICE_INFLATION = 2.4;
for (const w of WEAPON_LIST) {
  if (w.price > 0) w.price = inflateCoins(Math.round((w.price * PRICE_INFLATION) / 100) * 100);
}

// 1.3.3: beginner-tier weapons cost 25% less. Rare and epic weapons keep the 1.3.2 prices.
const BEGINNER_PRICE_MULT = 0.75;
for (const w of WEAPON_LIST) {
  if (w.price > 0 && (w.rarity === 'uncommon' || w.rarity === 'common')) w.price = Math.round((w.price * BEGINNER_PRICE_MULT) / 100) * 100;
}

export const WEAPONS: Record<string, WeaponDef> = Object.fromEntries(WEAPON_LIST.map((w) => [w.id, w]));
export const STARTER_WEAPONS = ['starter_pistol', 'backup_handgun', 'knife', 'grenade'];
export const SLOT_LABELS: Record<SlotKey, string> = { primary: 'PRIMARY', secondary: 'SECONDARY', melee: 'MELEE', utility: 'UTILITY' };
export const SLOT_KEYS: Record<SlotKey, string> = { primary: 'AUTO', secondary: 'AUTO', melee: 'Q', utility: 'E / RMB' };

export const weaponRarityColor = (r: WeaponRarity) =>
  ({ starter: '#c8d0d8', common: '#aab2bd', uncommon: '#5bd68b', rare: '#4aa8ff', epic: '#b36bff' }[r] ?? '#c8d0d8');

// ───────────── Weapon phases (mastery) ─────────────

export const WEAPON_PHASE_MAX = 3;

export interface PhaseMult {
  damage: number;
  fireRate: number;
  mag: number;
  reserve: number;
  /** Multiplier on reload time and melee swing cooldown. Below 1 is faster. */
  reload: number;
  chargeBonus: number;
}

const PHASE_MULTS: PhaseMult[] = [
  { damage: 1, fireRate: 1, mag: 1, reserve: 1, reload: 1, chargeBonus: 0 },
  { damage: 1.2, fireRate: 1.06, mag: 1.15, reserve: 1.15, reload: 0.94, chargeBonus: 1 },
  { damage: 1.45, fireRate: 1.14, mag: 1.3, reserve: 1.3, reload: 0.86, chargeBonus: 2 },
];

export const normalizePhase = (phase: number) => Math.max(1, Math.min(WEAPON_PHASE_MAX, Math.round(Number(phase) || 1)));
export const phaseMult = (phase: number): PhaseMult => PHASE_MULTS[normalizePhase(phase) - 1];

const PHASE_COSTS: Record<WeaponRarity, { coins: number; heads: number }> = {
  starter: { coins: 800, heads: 3 },
  common: { coins: 900, heads: 3 },
  uncommon: { coins: 1200, heads: 4 },
  rare: { coins: 1800, heads: 6 },
  epic: { coins: 2600, heads: 8 },
};

export interface PhaseUpgradeCost {
  coins: number;
  heads: number;
  target: number;
}

/** Cost to move a weapon to its next phase. Returns null when the weapon is already at phase 3. */
export const phaseUpgradeCost = (def: WeaponDef, currentPhase: number): PhaseUpgradeCost | null => {
  const cur = normalizePhase(currentPhase);
  if (cur >= WEAPON_PHASE_MAX) return null;
  const base = PHASE_COSTS[def.rarity] ?? PHASE_COSTS.common;
  const mul = cur === 1 ? 1 : 2.5;
  // 1.3.0 rarity scaling (x2.4 coins) plus the 1.3.2 inflation pass on coins and heads.
  const coins = inflateCoins(Math.round((base.coins * mul * 2.4) / 100) * 100);
  const heads = inflateHeads(Math.round(base.heads * mul * 1.8));
  return { coins, heads, target: cur + 1 };
};

export const phaseBonusText = (def: WeaponDef, targetPhase: number): string => {
  const pm = phaseMult(targetPhase);
  const up = Math.round((pm.damage - 1) * 100);
  const down = Math.round((1 - pm.reload) * 100);
  if (def.slot === 'melee') return `+${up}% damage · +${down}% swing speed · +${pm.chargeBonus} charge${pm.chargeBonus === 1 ? '' : 's'}`;
  if (def.slot === 'utility') return `+${up}% power · +${pm.chargeBonus} charge${pm.chargeBonus === 1 ? '' : 's'}`;
  return `+${up}% damage · +${Math.round((pm.fireRate - 1) * 100)}% fire rate · +${Math.round((pm.mag - 1) * 100)}% magazine and reserve · −${down}% reload time`;
};

/** True when the profile has the prerequisite weapon unlocked at the required phase. */
export const requirementMet = (def: WeaponDef, unlocked: string[], phases: Record<string, number>): boolean => {
  if (!def.requires) return true;
  return unlocked.includes(def.requires.weaponId) && normalizePhase(phases[def.requires.weaponId] ?? 1) >= def.requires.phase;
};

/** Requirement line that also tells the survivor how close they are (not owned / current phase / ready). */
export const requirementProgressText = (def: WeaponDef, unlocked: string[], phases: Record<string, number>): string => {
  if (!def.requires) return '';
  const req = WEAPONS[def.requires.weaponId];
  const name = req?.name ?? def.requires.weaponId;
  if (!unlocked.includes(def.requires.weaponId)) return `Requires ${name} at Phase ${def.requires.phase} (not owned yet)`;
  const cur = normalizePhase(phases[def.requires.weaponId] ?? 1);
  return cur >= def.requires.phase
    ? `Requires ${name} at Phase ${def.requires.phase} (phase reached)`
    : `Requires ${name} at Phase ${def.requires.phase} (yours is Phase ${cur})`;
};

const WEAPON_RARITY_ORDER: Record<WeaponRarity, number> = { starter: 0, common: 1, uncommon: 2, rare: 3, epic: 4 };
const weaponRarityRank = (def: WeaponDef): number => WEAPON_RARITY_ORDER[def.rarity] ?? 9;

/** Shop, loadout and research order: low to high rarity, then low to high price. */
export const sortWeaponsByRarity = (list: WeaponDef[]): WeaponDef[] =>
  list.slice().sort((a, b) => weaponRarityRank(a) - weaponRarityRank(b) || a.price - b.price || a.name.localeCompare(b.name));

/** Weapons that become available once weaponId reaches (or passes) the given phase. */
export const weaponsUnlockedAtPhase = (weaponId: string, phase: number): WeaponDef[] =>
  WEAPON_LIST.filter((w) => !w.tutorialOnly && w.requires?.weaponId === weaponId && w.requires.phase <= phase);

/** Weapons still locked behind weaponId, with the phase each one needs. */
export const dependentWeapons = (weaponId: string): WeaponDef[] =>
  sortWeaponsByRarity(WEAPON_LIST.filter((w) => !w.tutorialOnly && w.requires?.weaponId === weaponId));

export const phaseLabel = (phase: number) => `PHASE ${normalizePhase(phase)} / ${WEAPON_PHASE_MAX}`;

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
  /** Multiplier on passive out-of-combat health regeneration speed. */
  regenMult: number;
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
  coinRadiusMult: number;
  charmRadiusMult: number;
  dropRateMult: number;
  headDropMult: number;
  ultChargeMult: number;
  streakChargeMult: number;
  damageReduction: number;
  coinMult: number;
  reviveDiscount: number;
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
  regenMult: 1,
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
  coinRadiusMult: 1,
  charmRadiusMult: 1,
  dropRateMult: 1,
  headDropMult: 1,
  ultChargeMult: 1,
  streakChargeMult: 1,
  damageReduction: 0,
  coinMult: 1,
  reviveDiscount: 0,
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

export const buildGunRuntime = (def: WeaponDef, s: CombatStats, phase = 1): GunRuntime => {
  const pm = phaseMult(phase);
  return {
  id: def.id,
  def,
  slot: def.slot as 'primary' | 'secondary',
  damage: def.damage * s.damageMult * pm.damage,
  fireRate: def.fireRate * s.fireRateMult * pm.fireRate,
  mag: Math.max(1, Math.round((def.mag ?? 1) * s.magMult * pm.mag)),
  reserveCap: Math.max(0, Math.round((def.reserve ?? 0) * s.reserveMult * pm.reserve)),
  reloadTime: ((def.reloadTime ?? 1.5) * pm.reload) / s.reloadSpeedMult,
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
  };
};

export const buildMeleeRuntime = (def: WeaponDef, s: CombatStats, phase = 1): MeleeRuntime => {
  const pm = phaseMult(phase);
  return {
  id: def.id,
  def,
  damage: def.damage * s.damageMult * pm.damage,
  reach: def.reach ?? 90,
  arc: ((def.arc ?? 110) * Math.PI) / 180,
  cooldown: ((def.cooldown ?? 0.5) * pm.reload) / Math.sqrt(s.fireRateMult),
  charges: (def.charges ?? 8) + pm.chargeBonus,
  chargeRegen: def.chargeRegen ?? 3.4,
  knockback: def.knockback,
  effect: def.meleeEffect ?? 'none',
  bleedDps: (def.bleedDps ?? 0) * s.damageMult * pm.damage,
  bleedTime: def.bleedTime ?? 0,
  stunTime: def.stunTime ?? 0,
  color: def.color,
  sound: def.sound,
  };
};

export const buildUtilityRuntime = (def: WeaponDef, s: CombatStats, phase = 1): UtilityRuntime => {
  const pm = phaseMult(phase);
  return {
  id: def.id,
  def,
  kind: def.utilityKind ?? 'grenade',
  damage: def.damage * (def.utilityKind === 'medkit' || def.utilityKind === 'drone' ? (def.utilityKind === 'medkit' ? s.healingMult : s.damageMult) : s.damageMult) * pm.damage,
  range: def.range,
  cooldown: def.useCooldown ?? 1,
  charges: (def.charges ?? 2) + pm.chargeBonus,
  color: def.color,
  };
};
