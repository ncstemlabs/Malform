import type { Rarity } from '../core/types';
import { clamp } from '../core/utils';
import type { CombatStats } from './weapons';

export interface RarityConfig {
  label: string;
  color: string;
  glow: string;
  weight: number;
}

export const RARITIES: Record<Rarity, RarityConfig> = {
  common: { label: 'COMMON', color: '#aab2bd', glow: 'rgba(170,178,189,0.42)', weight: 52 },
  uncommon: { label: 'UNCOMMON', color: '#57d68b', glow: 'rgba(87,214,139,0.42)', weight: 27 },
  rare: { label: 'RARE', color: '#4aa8ff', glow: 'rgba(74,168,255,0.45)', weight: 13 },
  epic: { label: 'EPIC', color: '#b36bff', glow: 'rgba(179,107,255,0.5)', weight: 6.4 },
  legendary: { label: 'LEGENDARY', color: '#ffbe3b', glow: 'rgba(255,190,59,0.52)', weight: 1.45 },
  mythic: { label: 'MYTHIC', color: '#ff3d52', glow: 'rgba(255,61,82,0.55)', weight: 0.3 },
};

export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

export interface RarityModifiers {
  luckyCoin: number;
  fortuneEye: number;
  goldenTicket: number;
  /** Rarity luck from run upgrade cards (Rarity Radar): raises every rarer tier. */
  rarityLuck: number;
  /** Extra mythic luck from run upgrade cards (Mythic Spark): raises legendary and mythic most. */
  mythicLuck: number;
}

export const rarityWeights = (mods: RarityModifiers): Record<Rarity, number> => {
  const luck = mods.rarityLuck ?? 0;
  const myth = mods.mythicLuck ?? 0;
  const w: Record<Rarity, number> = {
    common: RARITIES.common.weight,
    uncommon: RARITIES.uncommon.weight,
    rare: RARITIES.rare.weight * (1 + 0.35 * mods.luckyCoin + 0.8 * luck + 0.2 * myth),
    epic: RARITIES.epic.weight * (1 + 0.55 * mods.fortuneEye + 1.0 * luck + 0.3 * myth),
    legendary: RARITIES.legendary.weight * (1 + 0.85 * mods.goldenTicket + 1.2 * luck + 0.5 * myth),
    mythic: RARITIES.mythic.weight * (1 + 0.15 * mods.goldenTicket + 1.4 * luck + 0.7 * myth),
  };
  const sum = RARITY_ORDER.reduce((a, r) => a + w[r], 0);
  for (const r of RARITY_ORDER) w[r] /= sum;
  return w;
};

export const rollRarity = (mods: RarityModifiers): Rarity => {
  const w = rarityWeights(mods);
  let r = Math.random();
  for (const rarity of RARITY_ORDER) {
    r -= w[rarity];
    if (r <= 0) return rarity;
  }
  return 'common';
};

export interface UpgradeTier {
  v: number;
  effect: string;
}

export interface PreviewCtx {
  primaryName: string;
  primaryMag: number;
  primaryReserveCap: number;
  primaryProjectiles: number;
  primaryReload: number;
  maxHealth: number;
}

export interface UpgradeDef {
  id: string;
  name: string;
  category: 'COMBAT' | 'AMMUNITION' | 'PLAYER' | 'SPECIAL';
  icon: string;
  description: string;
  tiers: Partial<Record<Rarity, UpgradeTier>>;
  maxStacks?: number;
  apply: (s: CombatStats, v: number) => void;
  preview: (s: CombatStats, v: number, c: PreviewCtx) => string;
  scanner: (s: CombatStats, v: number, c: PreviewCtx) => string;
}

const hpChanceStr = (v: number) => `${Math.round(v * 100)}%`;
const multStr = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;
const deltaMult = (s: CombatStats, apply: (s: CombatStats, v: number) => void, v: number, label: string) => {
  const before = s.damageMult;
  const clone = { ...s };
  apply(clone, v);
  return `${label} ${multStr(before)} → ${multStr(clone.damageMult)}`;
};

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'hollow_points', name: 'Hollow Points', category: 'COMBAT', icon: 'bullet',
    description: 'Every round hits harder.',
    tiers: {
      common: { v: 0.07, effect: '+7% weapon damage' },
      uncommon: { v: 0.11, effect: '+11% weapon damage' },
      rare: { v: 0.16, effect: '+16% weapon damage' },
      epic: { v: 0.23, effect: '+23% weapon damage' },
      legendary: { v: 0.32, effect: '+32% weapon damage' },
    },
    apply: (s, v) => { s.damageMult *= 1 + v; },
    preview: (s, v) => deltaMult(s, (x, val) => (x.damageMult *= 1 + val), v, 'Weapon damage'),
    scanner: (s, v, c) => `Primary hit: ${Math.round(24 * s.damageMult)} → ${Math.round(24 * s.damageMult * (1 + v))} base dmg (starter pistol) · DPS ×${(1 + v).toFixed(2)}`,
  },
  {
    id: 'trigger_discipline', name: 'Trigger Discipline', category: 'COMBAT', icon: 'lightning',
    description: 'Fire faster and swing melee faster.',
    tiers: {
      common: { v: 0.05, effect: '+5% fire rate' },
      uncommon: { v: 0.08, effect: '+8% fire rate' },
      rare: { v: 0.12, effect: '+12% fire rate' },
      epic: { v: 0.17, effect: '+17% fire rate' },
      legendary: { v: 0.24, effect: '+24% fire rate' },
    },
    apply: (s, v) => { s.fireRateMult *= 1 + v; },
    preview: (s, v) => `Fire rate ${multStr(s.fireRateMult)} → ${multStr(s.fireRateMult * (1 + v))} · melee cooldown -${Math.round((1 - 1 / Math.sqrt(1 + v)) * 100)}%`,
    scanner: (s, v) => `Shots per second ×${(1 + v).toFixed(2)} · less time exposed between shots`,
  },
  {
    id: 'extended_mags', name: 'Extended Mags', category: 'AMMUNITION', icon: 'mag',
    description: 'Every weapon carries more rounds before reloading.',
    tiers: {
      common: { v: 0.1, effect: '+10% magazine capacity' },
      uncommon: { v: 0.16, effect: '+16% magazine capacity' },
      rare: { v: 0.22, effect: '+22% magazine capacity' },
      epic: { v: 0.3, effect: '+30% magazine capacity' },
      legendary: { v: 0.4, effect: '+40% magazine capacity' },
    },
    apply: (s, v) => { s.magMult += v; },
    preview: (s, v, c) => `${c.primaryName} magazine ${c.primaryMag} → ${Math.max(1, Math.round(c.primaryMag * ((s.magMult + v) / s.magMult)))} rounds`,
    scanner: (s, v) => `Current magazine bonus ${Math.round((s.magMult - 1) * 100)}% → ${Math.round((s.magMult - 1 + v) * 100)}% · applies to guns in both hand slots`,
  },
  {
    id: 'bandolier', name: 'Bandolier', category: 'AMMUNITION', icon: 'bandolier',
    description: 'Carry more reserve ammunition for every gun.',
    tiers: {
      common: { v: 0.12, effect: '+12% reserve capacity' },
      uncommon: { v: 0.18, effect: '+18% reserve capacity' },
      rare: { v: 0.27, effect: '+27% reserve capacity' },
      epic: { v: 0.38, effect: '+38% reserve capacity' },
      legendary: { v: 0.52, effect: '+52% reserve capacity' },
    },
    apply: (s, v) => { s.reserveMult += v; },
    preview: (s, v, c) => `Reserve capacity ${c.primaryReserveCap} → ${Math.round(c.primaryReserveCap * ((s.reserveMult + v) / s.reserveMult))} (${c.primaryName})`,
    scanner: (s, v) => `Reserve bonus ${Math.round((s.reserveMult - 1) * 100)}% → ${Math.round((s.reserveMult - 1 + v) * 100)}% · extra ammo is added now`,
  },
  {
    id: 'fast_hands', name: 'Fast Hands', category: 'AMMUNITION', icon: 'reload',
    description: 'Reload faster with every weapon.',
    tiers: {
      common: { v: 0.07, effect: '+7% reload speed' },
      uncommon: { v: 0.12, effect: '+12% reload speed' },
      rare: { v: 0.18, effect: '+18% reload speed' },
      epic: { v: 0.25, effect: '+25% reload speed' },
      legendary: { v: 0.34, effect: '+34% reload speed' },
    },
    apply: (s, v) => { s.reloadSpeedMult *= 1 + v; },
    preview: (s, v, c) => `${c.primaryName} reload ${c.primaryReload.toFixed(2)}s → ${(c.primaryReload / (1 + v)).toFixed(2)}s`,
    scanner: (s, v) => `Reload speed ×${(1 + v).toFixed(2)} · downtime between magazines drops by ${Math.round((1 - 1 / (1 + v)) * 100)}%`,
  },
  {
    id: 'executioner', name: 'Executioner', category: 'COMBAT', icon: 'skull',
    description: 'Headshots deal much more damage.',
    tiers: {
      common: { v: 0.1, effect: '+10% headshot damage' },
      uncommon: { v: 0.17, effect: '+17% headshot damage' },
      rare: { v: 0.26, effect: '+26% headshot damage' },
      epic: { v: 0.38, effect: '+38% headshot damage' },
      legendary: { v: 0.52, effect: '+52% headshot damage' },
    },
    apply: (s, v) => { s.headshotDamageMult += v; },
    preview: (s, v) => `Headshot damage ${multStr(s.headshotDamageMult)} → ${multStr(s.headshotDamageMult + v)} of base damage`,
    scanner: (s, v) => `A 100-damage hit: ${Math.round(100 * s.headshotDamageMult)} → ${Math.round(100 * (s.headshotDamageMult + v))} damage on headshot`,
  },
  {
    id: 'steady_aim', name: 'Steady Aim', category: 'COMBAT', icon: 'crosshair',
    description: 'Increase the chance to land a headshot. Caps at 90%.',
    tiers: {
      common: { v: 0.025, effect: '+2.5% headshot chance' },
      uncommon: { v: 0.04, effect: '+4% headshot chance' },
      rare: { v: 0.06, effect: '+6% headshot chance' },
      epic: { v: 0.085, effect: '+8.5% headshot chance' },
      legendary: { v: 0.11, effect: '+11% headshot chance' },
    },
    apply: (s, v) => { s.headshotChance = Math.min(0.9, s.headshotChance + v); },
    preview: (s, v) => `Headshot chance ${hpChanceStr(s.headshotChance)} → ${hpChanceStr(Math.min(0.9, s.headshotChance + v))} (max 90%)`,
    scanner: (s, v) => `+${Math.round(v * 100)} percentage points · ${s.headshotChance + v >= 0.9 ? 'reaches the 90% cap' : `${Math.round((0.9 - Math.min(0.9, s.headshotChance + v)) * 100)} pp below cap`}`,
  },
  {
    id: 'high_velocity', name: 'High Velocity', category: 'COMBAT', icon: 'speed',
    description: 'Projectiles travel faster and reach targets sooner.',
    tiers: {
      common: { v: 0.12, effect: '+12% projectile speed' },
      uncommon: { v: 0.18, effect: '+18% projectile speed' },
      rare: { v: 0.27, effect: '+27% projectile speed' },
      epic: { v: 0.36, effect: '+36% projectile speed' },
      legendary: { v: 0.48, effect: '+48% projectile speed' },
    },
    apply: (s, v) => { s.projSpeedMult *= 1 + v; },
    preview: (s, v) => `Projectile speed ${multStr(s.projSpeedMult)} → ${multStr(s.projSpeedMult * (1 + v))}`,
    scanner: (s, v) => `Faster bullets mean fewer misses on moving Runners and Spitters · ×${(1 + v).toFixed(2)} speed`,
  },
  {
    id: 'scavenger', name: 'Scavenger', category: 'AMMUNITION', icon: 'magnet',
    description: 'Ammunition pickups restore more rounds.',
    tiers: {
      common: { v: 0.12, effect: '+12% ammo pickup value' },
      uncommon: { v: 0.2, effect: '+20% ammo pickup value' },
      rare: { v: 0.3, effect: '+30% ammo pickup value' },
      epic: { v: 0.42, effect: '+42% ammo pickup value' },
      legendary: { v: 0.55, effect: '+55% ammo pickup value' },
    },
    apply: (s, v) => { s.ammoPickupMult += v; },
    preview: (s, v) => `Ammo pickup strength ${Math.round(s.ammoPickupMult * 100)}% → ${Math.round((s.ammoPickupMult + v) * 100)}%`,
    scanner: (s, v) => `Ammo boxes refill +${Math.round(v * 100)}% more reserve rounds for both guns`,
  },
  {
    id: 'recycler', name: 'Recycler Rounds', category: 'AMMUNITION', icon: 'recycle',
    description: 'Shots sometimes do not consume ammunition.',
    tiers: {
      common: { v: 0.05, effect: '5% chance to save ammo' },
      uncommon: { v: 0.08, effect: '8% chance to save ammo' },
      rare: { v: 0.12, effect: '12% chance to save ammo' },
      epic: { v: 0.17, effect: '17% chance to save ammo' },
      legendary: { v: 0.22, effect: '22% chance to save ammo' },
    },
    apply: (s, v) => { s.ammoFreeChance = Math.min(0.75, s.ammoFreeChance + v); },
    preview: (s, v) => `Ammo saved chance ${hpChanceStr(s.ammoFreeChance)} → ${hpChanceStr(Math.min(0.75, s.ammoFreeChance + v))}`,
    scanner: (s, v) => `Effective magazine size ×${((1 - Math.min(0.75, s.ammoFreeChance)) / Math.max(0.05, 1 - s.ammoFreeChance - v)).toFixed(2)} · stacks up to 75%`,
  },
  {
    id: 'fleet_footed', name: 'Fleet Footed', category: 'PLAYER', icon: 'boot',
    description: 'Move faster. Distance is your best armor.',
    tiers: {
      common: { v: 0.04, effect: '+4% movement speed' },
      uncommon: { v: 0.06, effect: '+6% movement speed' },
      rare: { v: 0.085, effect: '+8.5% movement speed' },
      epic: { v: 0.12, effect: '+12% movement speed' },
      legendary: { v: 0.16, effect: '+16% movement speed' },
    },
    apply: (s, v) => { s.moveSpeedMult *= 1 + v; },
    preview: (s, v) => `Movement speed ${Math.round(250 * s.moveSpeedMult)} → ${Math.round(250 * s.moveSpeedMult * (1 + v))} units/s`,
    scanner: () => `Base speed 250 units/s · helps kite Brutes, bosses and Spitter acid`,
  },
  {
    id: 'vitality', name: 'Vitality', category: 'PLAYER', icon: 'heart',
    description: 'Increase maximum health. Your current health does NOT heal.',
    tiers: {
      common: { v: 15, effect: '+15 maximum health (no heal)' },
      uncommon: { v: 24, effect: '+24 maximum health (no heal)' },
      rare: { v: 36, effect: '+36 maximum health (no heal)' },
      epic: { v: 50, effect: '+50 maximum health (no heal)' },
      legendary: { v: 70, effect: '+70 maximum health (no heal)' },
    },
    apply: (s, v) => { s.maxHealthBonus += v; },
    preview: (_s, v, c) => `Maximum health ${c.maxHealth} → ${Math.max(40, Math.round(c.maxHealth + v))} · current health stays the same`,
    scanner: (_s, v, c) => `Current health does not change · max health rises to ${Math.max(40, Math.round(c.maxHealth + v))}`,
  },
  {
    id: 'field_medic', name: 'Field Medic', category: 'PLAYER', icon: 'medkit',
    description: 'All healing and out-of-combat regeneration restore more health.',
    tiers: {
      common: { v: 0.12, effect: '+12% healing received' },
      uncommon: { v: 0.2, effect: '+20% healing received' },
      rare: { v: 0.3, effect: '+30% healing received' },
      epic: { v: 0.42, effect: '+42% healing received' },
      legendary: { v: 0.58, effect: '+58% healing received' },
    },
    apply: (s, v) => { s.healingMult += v; },
    preview: (s, v) => `Healing effectiveness ${Math.round(s.healingMult * 100)}% → ${Math.round((s.healingMult + v) * 100)}%`,
    scanner: (s, v) => `A 45 HP Medkit charge heals ${Math.round(45 * s.healingMult)} → ${Math.round(45 * (s.healingMult + v))} HP · health pickups and passive regeneration scale too`,
  },
  {
    id: 'rapid_recovery', name: 'Rapid Recovery', category: 'PLAYER', icon: 'heart', maxStacks: 3,
    description: 'Your out-of-combat regeneration heals faster after 5 seconds without damage.',
    tiers: {
      common: { v: 0.3, effect: '+30% regeneration speed' },
      uncommon: { v: 0.45, effect: '+45% regeneration speed' },
      rare: { v: 0.65, effect: '+65% regeneration speed' },
      epic: { v: 0.9, effect: '+90% regeneration speed' },
    },
    apply: (s, v) => { s.regenMult += v; },
    preview: (s, v) => `Passive regeneration ${Math.round(s.regenMult * 100)}% → ${Math.round((s.regenMult + v) * 100)}% speed`,
    scanner: (s, v) => `Regeneration ${(2 * s.healingMult * s.regenMult).toFixed(1)}%/s → ${(2 * s.healingMult * (s.regenMult + v)).toFixed(1)}%/s after 5s without damage`,
  },
  {
    id: 'split_shot', name: 'Split Shot', category: 'COMBAT', icon: 'split', maxStacks: 3,
    description: 'Fire additional projectiles with every shot. Each extra projectile consumes 1 extra round from the magazine.',
    tiers: {
      rare: { v: 1, effect: '+1 projectile per shot · uses +1 ammo per shot' },
      epic: { v: 1, effect: '+1 projectile per shot · uses +1 ammo per shot' },
      legendary: { v: 2, effect: '+2 projectiles per shot · uses +2 ammo per shot' },
    },
    apply: (s, v) => { s.extraProjectiles += v; },
    preview: (s, v, c) => `${c.primaryName} projectiles per shot ${c.primaryProjectiles} → ${c.primaryProjectiles + v} · ammo per shot +${v}`,
    scanner: (s, v, c) => `Every extra projectile costs 1 additional round from the magazine · total extra now +${s.extraProjectiles + v}`,
  },
  {
    id: 'chain_reaction', name: 'Chain Reaction', category: 'SPECIAL', icon: 'chain', maxStacks: 3,
    description: 'Projectiles arc to extra nearby infected after a hit.',
    tiers: {
      rare: { v: 1, effect: '+1 chain jump per projectile' },
      epic: { v: 1, effect: '+1 chain jump per projectile' },
      legendary: { v: 2, effect: '+2 chain jumps per projectile' },
    },
    apply: (s, v) => { s.chainBonus += v; },
    preview: (s, v) => `Extra chain jumps per projectile +${s.chainBonus} → +${s.chainBonus + v}`,
    scanner: (s, v) => `Each jump deals 70% of the previous hit and seeks the next nearest infected within 190 units`,
  },
  {
    id: 'volatile_rounds', name: 'Volatile Rounds', category: 'COMBAT', icon: 'explosion', maxStacks: 3,
    description: 'Projectile impacts explode, damaging nearby infected.',
    tiers: {
      rare: { v: 0.15, effect: 'Impacts explode for 15% damage (50 radius)' },
      epic: { v: 0.2, effect: 'Impacts explode for 20% damage (62 radius)' },
      legendary: { v: 0.28, effect: 'Impacts explode for 28% damage (78 radius)' },
    },
    apply: (s, v) => {
      s.explodeRadius = Math.max(s.explodeRadius, v <= 0.15 ? 50 : v <= 0.2 ? 62 : 78);
      s.explodeFrac += v;
    },
    preview: (s, v) => {
      const radius = Math.max(s.explodeRadius, v <= 0.15 ? 50 : v <= 0.2 ? 62 : 78);
      return `Explosion ${s.explodeRadius > 0 ? `${Math.round(s.explodeFrac * 100)}% / ${s.explodeRadius}px` : 'none'} → ${Math.round((s.explodeFrac + v) * 100)}% / ${radius}px`;
    },
    scanner: (s, v) => `Splash${s.explodeRadius ? '' : ' triggers on every bullet impact'} · stacks add damage, radius takes the highest value`,
  },
  {
    id: 'adrenaline', name: 'Adrenaline', category: 'PLAYER', icon: 'lightning', maxStacks: 2,
    description: 'When health drops below 35%, move faster and take less damage.',
    tiers: {
      rare: { v: 0.14, effect: 'Low health: +14% speed, -10% damage taken' },
      epic: { v: 0.2, effect: 'Low health: +20% speed, -15% damage taken' },
      legendary: { v: 0.27, effect: 'Low health: +27% speed, -22% damage taken' },
    },
    apply: (s, v) => {
      s.adrenalineMove = Math.max(s.adrenalineMove, v);
      s.adrenalineDr = Math.max(s.adrenalineDr, v - 0.05);
    },
    preview: (s, v) => `Below 35% HP: move +${Math.round(s.adrenalineMove * 100)}% → +${Math.round(Math.max(s.adrenalineMove, v) * 100)}%, damage taken -${Math.round(s.adrenalineDr * 100)}% → -${Math.round(Math.max(s.adrenalineDr, v - 0.05) * 100)}%`,
    scanner: () => `Survival instinct · triggers while health is under 35% of maximum`,
  },
  {
    id: 'crit_nova', name: 'Critical Nova', category: 'SPECIAL', icon: 'nova', maxStacks: 2,
    description: 'Headshots trigger a small blast around the target.',
    tiers: {
      epic: { v: 0.22, effect: 'Headshots blast for 22% damage (50 radius)' },
      legendary: { v: 0.3, effect: 'Headshots blast for 30% damage (66 radius)' },
    },
    apply: (s, v) => {
      s.critNovaRadius = Math.max(s.critNovaRadius, v >= 0.3 ? 66 : 50);
      s.critNovaFrac += v;
    },
    preview: (s, v) => `Headshot blast ${s.critNovaRadius ? `${Math.round(s.critNovaFrac * 100)}% / ${s.critNovaRadius}px` : 'none'} → ${Math.round((s.critNovaFrac + v) * 100)}% / ${Math.max(s.critNovaRadius, v >= 0.3 ? 66 : 50)}px`,
    scanner: () => `Blast damage scales with the headshot's damage · also hits the primary target's neighbours`,
  },
  {
    id: 'static_discharge', name: 'Static Discharge', category: 'SPECIAL', icon: 'shock', maxStacks: 2,
    description: 'Headshots call down chain lightning on nearby infected.',
    tiers: {
      epic: { v: 0.24, effect: 'Headshots shock 2 targets for 24% damage' },
      legendary: { v: 0.34, effect: 'Headshots shock 3 targets for 34% damage' },
    },
    apply: (s, v) => {
      s.shockOnHeadshotJumps = Math.max(s.shockOnHeadshotJumps, v >= 0.34 ? 3 : 2);
      s.shockOnHeadshotFrac += v;
    },
    preview: (s, v) => `Headshot lightning: ${s.shockOnHeadshotJumps || 0} jumps → ${Math.max(s.shockOnHeadshotJumps, v >= 0.34 ? 3 : 2)} jumps at ${Math.round((s.shockOnHeadshotFrac + v) * 100)}% damage`,
    scanner: () => `Each jump seeks another infected within 220 units · chain damage falls off and jumps cannot roll headshots`,
  },
  {
    id: 'big_game_hunter', name: 'Big Game Hunter', category: 'COMBAT', icon: 'crown', maxStacks: 2,
    description: 'Deal more damage to Elites and Bosses.',
    tiers: {
      epic: { v: 0.15, effect: '+15% damage to elites and bosses' },
      legendary: { v: 0.25, effect: '+25% damage to elites and bosses' },
    },
    apply: (s, v) => { s.bossDamageMult += v; },
    preview: (s, v) => `Elite / boss damage bonus +${Math.round((s.bossDamageMult - 1) * 100)}% → +${Math.round((s.bossDamageMult - 1 + v) * 100)}%`,
    scanner: () => `Applies to Elites, all eight bosses and Broodmother eggs`,
  },
  {
    id: 'charm_hunter', name: 'Charm Resonance', category: 'SPECIAL', icon: 'charm', maxStacks: 3,
    description: 'Charms fill the progression bar faster.',
    tiers: {
      uncommon: { v: 0.07, effect: '+7% charm value' },
      rare: { v: 0.1, effect: '+10% charm value' },
      epic: { v: 0.15, effect: '+15% charm value' },
    },
    apply: (s, v) => { s.charmValueMult += v; },
    preview: (s, v) => `Charm value ${Math.round(s.charmValueMult * 100)}% → ${Math.round((s.charmValueMult + v) * 100)}%`,
    scanner: () => `Also multiplies with Collector's Lens from the shop`,
  },
  {
    id: 'glass_cannon', name: 'Glass Cannon', category: 'COMBAT', icon: 'glass', maxStacks: 1,
    description: 'Trade durability for overwhelming firepower.',
    tiers: {
      legendary: { v: 0.3, effect: '+30% damage · -20 maximum health' },
    },
    apply: (s, v) => { s.damageMult *= 1 + v; s.maxHealthBonus -= 20; },
    preview: (s, v, c) => `Damage ${multStr(s.damageMult)} → ${multStr(s.damageMult * (1 + v))} · max health ${c.maxHealth} → ${Math.max(40, c.maxHealth - 20)}`,
    scanner: () => `Minimum possible maximum health is 40 · cannot be offered twice`,
  },
  {
    id: 'apex_predator', name: 'Apex Predator', category: 'COMBAT', icon: 'apex', maxStacks: 1,
    description: 'Become the deadliest marksman in the city.',
    tiers: {
      legendary: { v: 0.06, effect: '+6% headshot chance · +30% headshot damage' },
    },
    apply: (s, v) => {
      s.headshotChance = Math.min(0.9, s.headshotChance + v);
      s.headshotDamageMult += 0.3;
    },
    preview: (s, v) => `Headshot chance ${hpChanceStr(s.headshotChance)} → ${hpChanceStr(Math.min(0.9, s.headshotChance + v))} · damage ${multStr(s.headshotDamageMult)} → ${multStr(s.headshotDamageMult + 0.3)}`,
    scanner: () => `Chance is capped at 90% · combined with Steady Aim you can reach the cap`,
  },

  // ───────────── MYTHIC ─────────────
  {
    id: 'event_horizon', name: 'Event Horizon', category: 'SPECIAL', icon: 'horizon', maxStacks: 1,
    description: 'Space folds around one extra round. All guns gain one extra projectile, one pierce and more damage. The extra projectile uses 1 extra round per shot.',
    tiers: { mythic: { v: 0.14, effect: '+1 projectile (uses +1 ammo) · +1 pierce · +14% damage' } },
    apply: (s, v) => { s.extraProjectiles += 1; s.pierceBonus += 1; s.damageMult *= 1 + v; },
    preview: (s, v) => `Projectiles per shot +1 (ammo per shot +1) · Pierce +1 · damage ${multStr(s.damageMult)} → ${multStr(s.damageMult * (1 + v))}`,
    scanner: () => `Every extra projectile consumes 1 additional round · one extra round, one pierce and +14% damage`,
  },
  {
    id: 'phoenix_protocol', name: 'Phoenix Protocol', category: 'SPECIAL', icon: 'phoenix', maxStacks: 1,
    description: 'Once every 60 seconds, fatal damage is refused. You reborn in fire and scorch everything nearby.',
    tiers: { mythic: { v: 1, effect: 'Survive a lethal hit · heal 30% HP · 200-damage nova (60s cooldown)' } },
    apply: (s) => { s.phoenix = true; },
    preview: () => `Fatal damage is refused once every 60s · heal to 30% max HP · 200-damage nova in 260 radius`,
    scanner: () => `Also grants 1.2s of invulnerability after the nova · absorbs one hit from any source`,
  },
  {
    id: 'ouroboros', name: 'Ouroboros', category: 'SPECIAL', icon: 'ouroboros', maxStacks: 1,
    description: 'Headshots coil outward to two nearby infected. Headshot kills feed one round back into the magazine.',
    tiers: { mythic: { v: 0.5, effect: 'Headshots ricochet to 2 targets for 50% damage · headshot kills refund 1 ammo' } },
    apply: (s) => { s.ouroborosJumps = 2; s.ouroborosFrac = 0.5; s.headshotRefund = Math.max(s.headshotRefund, 1); },
    preview: () => `Headshot ricochet: 2 targets at 50% damage · headshot kill refunds 1 round to the active magazine`,
    scanner: () => `Ricochets seek infected within 230 units · refunded rounds never exceed magazine capacity`,
  },
  {
    id: 'chronos_engine', name: 'Chronos Engine', category: 'SPECIAL', icon: 'chronos', maxStacks: 1,
    description: 'Time bends around your trigger. Every eighth shot releases a flawless ring of spectral rounds.',
    tiers: { mythic: { v: 0.5, effect: 'Every 10th shot fires a 12-round ring at 50% damage · +10% fire rate' } },
    apply: (s, v) => { s.ringShotEvery = 10; s.ringShotFrac = v; s.fireRateMult *= 1.1; },
    preview: (s, v) => `Every 10th shot: 12-round radial ring at ${Math.round(v * 100)}% damage · fire rate ${multStr(s.fireRateMult)} → ${multStr(s.fireRateMult * 1.1)}`,
    scanner: () => `Ring projectiles do not consume ammo · they benefit from damage, pierce, chain and explosive upgrades`,
  },

  // ───────────── NEW: PICKUP, DROP & ULTIMATE UPGRADES ─────────────
  {
    id: 'coin_magnet', name: 'Coin Magnet', category: 'SPECIAL', icon: 'coin', maxStacks: 4,
    description: 'Coins are pulled toward you from farther away.',
    tiers: {
      common: { v: 0.2, effect: '+20% coin pickup radius' },
      uncommon: { v: 0.35, effect: '+35% coin pickup radius' },
      rare: { v: 0.55, effect: '+55% coin pickup radius' },
      epic: { v: 0.8, effect: '+80% coin pickup radius' },
    },
    apply: (s, v) => { s.coinRadiusMult += v; },
    preview: (s, v) => `Coin pickup radius ${Math.round(s.coinRadiusMult * 100)}% → ${Math.round((s.coinRadiusMult + v) * 100)}%`,
    scanner: () => `Only coin magnetism grows. Walls still block the pull.`,
  },
  {
    id: 'charm_magnet', name: 'Charm Magnet', category: 'SPECIAL', icon: 'charm', maxStacks: 4,
    description: 'Charms are pulled toward you from farther away.',
    tiers: {
      common: { v: 0.2, effect: '+20% charm pickup radius' },
      uncommon: { v: 0.35, effect: '+35% charm pickup radius' },
      rare: { v: 0.55, effect: '+55% charm pickup radius' },
      epic: { v: 0.8, effect: '+80% charm pickup radius' },
    },
    apply: (s, v) => { s.charmRadiusMult += v; },
    preview: (s, v) => `Charm pickup radius ${Math.round(s.charmRadiusMult * 100)}% → ${Math.round((s.charmRadiusMult + v) * 100)}%`,
    scanner: () => `Only charm magnetism grows. Walls still block the pull.`,
  },
  {
    id: 'lucky_drops', name: 'Lucky Find', category: 'AMMUNITION', icon: 'ammo', maxStacks: 4,
    description: 'Infected drop ammo and medkits more often.',
    tiers: {
      common: { v: 0.15, effect: '+15% supply drop rate' },
      uncommon: { v: 0.25, effect: '+25% supply drop rate' },
      rare: { v: 0.4, effect: '+40% supply drop rate' },
      epic: { v: 0.6, effect: '+60% supply drop rate' },
    },
    apply: (s, v) => { s.dropRateMult += v; },
    preview: (s, v) => `Ammo and medkit drop rate ${Math.round(s.dropRateMult * 100)}% → ${Math.round((s.dropRateMult + v) * 100)}%`,
    scanner: () => `Multiplies with permanent Scavenger Instinct ranks from the shop.`,
  },
  {
    id: 'head_hunter', name: 'Head Hunter', category: 'SPECIAL', icon: 'head', maxStacks: 3,
    description: 'Infected drop zombie heads more often.',
    tiers: {
      uncommon: { v: 0.25, effect: '+25% zombie head drop rate' },
      rare: { v: 0.45, effect: '+45% zombie head drop rate' },
      epic: { v: 0.7, effect: '+70% zombie head drop rate' },
    },
    apply: (s, v) => { s.headDropMult += v; },
    preview: (s, v) => `Zombie head drop rate ${Math.round(s.headDropMult * 100)}% → ${Math.round((s.headDropMult + v) * 100)}%`,
    scanner: () => `Elites and bosses still carry heads far more often than walkers.`,
  },
  {
    id: 'ult_capacitor', name: 'Ultimate Capacitor', category: 'SPECIAL', icon: 'lightning', maxStacks: 4,
    description: 'All sources charge your ultimate bar faster.',
    tiers: {
      uncommon: { v: 0.12, effect: '+12% ultimate charge' },
      rare: { v: 0.2, effect: '+20% ultimate charge' },
      epic: { v: 0.3, effect: '+30% ultimate charge' },
    },
    apply: (s, v) => { s.ultChargeMult += v; },
    preview: (s, v) => `Ultimate charge rate ${Math.round(s.ultChargeMult * 100)}% → ${Math.round((s.ultChargeMult + v) * 100)}%`,
    scanner: () => `Applies to kills, killstreaks, charms, headshots and boss kills.`,
  },
  {
    id: 'momentum', name: 'Momentum', category: 'SPECIAL', icon: 'fire', maxStacks: 3,
    description: 'Fast killstreak chains charge your ultimate bar much faster.',
    tiers: {
      uncommon: { v: 0.25, effect: '+25% killstreak ultimate charge' },
      rare: { v: 0.45, effect: '+45% killstreak ultimate charge' },
      epic: { v: 0.7, effect: '+70% killstreak ultimate charge' },
    },
    apply: (s, v) => { s.streakChargeMult += v; },
    preview: (s, v) => `Killstreak charge bonus ${Math.round(s.streakChargeMult * 100)}% → ${Math.round((s.streakChargeMult + v) * 100)}%`,
    scanner: () => `Every kill adds 1 to the killstreak. Quick follow-up kills add extra ultimate charge, scaled by this bonus.`,
  },
  {
    id: 'plated_vest', name: 'Plated Vest', category: 'PLAYER', icon: 'lock', maxStacks: 3,
    description: 'Flat damage reduction against every hit.',
    tiers: {
      rare: { v: 0.06, effect: '-6% damage taken' },
      epic: { v: 0.1, effect: '-10% damage taken' },
      legendary: { v: 0.15, effect: '-15% damage taken' },
    },
    apply: (s, v) => { s.damageReduction = Math.min(0.6, s.damageReduction + v); },
    preview: (s, v) => `Damage taken ${Math.round(s.damageReduction * 100)}% → ${Math.round(Math.min(0.6, s.damageReduction + v) * 100)}% reduced`,
    scanner: () => `Stacks with permanent Plated Weave ranks from the shop.`,
  },
  {
    id: 'rarity_radar', name: 'Rarity Radar', category: 'SPECIAL', icon: 'sparkle', maxStacks: 3,
    description: 'Upgrade cards lean toward rarer tiers. Each stack adds more luck for the rest of the run.',
    tiers: {
      common: { v: 0.1, effect: '+10% rarer card luck' },
      uncommon: { v: 0.16, effect: '+16% rarer card luck' },
      rare: { v: 0.24, effect: '+24% rarer card luck' },
      epic: { v: 0.34, effect: '+34% rarer card luck' },
      legendary: { v: 0.48, effect: '+48% rarer card luck' },
    },
    apply: () => {},
    preview: (_s, v) => `Card odds: rare +${Math.round(v * 80)}% · epic +${Math.round(v * 100)}% · legendary +${Math.round(v * 120)}% · mythic +${Math.round(v * 140)}%`,
    scanner: () => `Rarity luck raises the chance that future level-up cards roll rare, epic, legendary or mythic. It stacks with shop relics and Mythic Spark.`,
  },
  {
    id: 'mythic_spark', name: 'Mythic Spark', category: 'SPECIAL', icon: 'crown', maxStacks: 2,
    description: 'A strong luck boost for legendary and mythic upgrade cards.',
    tiers: {
      uncommon: { v: 0.18, effect: '+18% mythic card luck' },
      rare: { v: 0.28, effect: '+28% mythic card luck' },
      epic: { v: 0.4, effect: '+40% mythic card luck' },
      legendary: { v: 0.55, effect: '+55% mythic card luck' },
    },
    apply: () => {},
    preview: (_s, v) => `Card odds: legendary +${Math.round(v * 50)}% · mythic +${Math.round(v * 70)}%`,
    scanner: () => `Adds mythic luck for future level-up cards. Legendary and mythic cards gain the most. Pairs with Rarity Radar.`,
  },
];

export const UPGRADES_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export interface UpgradeCard {
  defId: string;
  name: string;
  category: string;
  icon: string;
  description: string;
  rarity: Rarity;
  value: number;
  effect: string;
  change: string;
  scan: string;
}

export interface RollContext {
  modifiers: RarityModifiers;
  stats: CombatStats;
  preview: PreviewCtx;
  stacks: Record<string, number>;
}

export const rollUpgradeCards = (ctx: RollContext): UpgradeCard[] => {
  const cards: UpgradeCard[] = [];
  const used = new Set<string>();
  let guard = 0;
  while (cards.length < 3 && guard++ < 120) {
    let rarity = rollRarity(ctx.modifiers);
    const pickFor = (r: Rarity) =>
      UPGRADES.filter((def) => {
        if (used.has(def.id)) return false;
        if (!def.tiers[r]) return false;
        if ((ctx.stacks[def.id] ?? 0) >= (def.maxStacks ?? 99)) return false;
        if (def.id === 'steady_aim' && ctx.stats.headshotChance >= 0.9) return false;
        if (def.id === 'recycler' && ctx.stats.ammoFreeChance >= 0.75) return false;
        if (def.id === 'split_shot' && ctx.stats.extraProjectiles >= 4) return false;
        if (def.id === 'glass_cannon' && (ctx.stats.maxHealthBonus <= -40)) return false;
        return true;
      });
    let pool = pickFor(rarity);
    if (!pool.length) {
      // fall back through lower rarities (mythic pool can be exhausted)
      const order: Rarity[] = ['legendary', 'epic', 'rare', 'uncommon', 'common'];
      for (const r of order) {
        if (r === rarity) continue;
        pool = pickFor(r);
        if (pool.length) {
          rarity = r;
          break;
        }
      }
    }
    if (!pool.length) break;
    const def = pool[Math.floor(Math.random() * pool.length)];
    const tier = def.tiers[rarity]!;
    // Simulate preview on current stats. Note: previews use live stats; a stack of the same upgrade is not possible in one hand.
    cards.push({
      defId: def.id,
      name: def.name,
      category: def.category,
      icon: def.icon,
      description: def.description,
      rarity,
      value: tier.v,
      effect: tier.effect,
      change: def.preview(ctx.stats, tier.v, ctx.preview),
      scan: def.scanner(ctx.stats, tier.v, ctx.preview),
    });
    used.add(def.id);
  }
  return cards;
};
