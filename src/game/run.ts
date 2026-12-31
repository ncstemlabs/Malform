import type { Profile } from '../core/storage';
import { BASE_HEADSHOT_CHANCE, MAX_HEADSHOT_CHANCE, baseHeadshotChance } from '../core/storage';
import type { BossId, Rarity, SlotKey } from '../core/types';
import { clamp } from '../core/utils';
import {
  WEAPONS,
  buildGunRuntime,
  buildMeleeRuntime,
  buildUtilityRuntime,
  createBaseStats,
} from '../data/weapons';
import type { CombatStats, GunRuntime, MeleeRuntime, UtilityRuntime } from '../data/weapons';
import { UPGRADES_BY_ID } from '../data/upgrades';
import type { PreviewCtx, RarityModifiers, UpgradeCard } from '../data/upgrades';

export interface GunSlotState {
  weaponId: string;
  mag: number;
  reserve: number;
  maxMag: number;
  maxReserve: number;
  reloading: boolean;
  reloadTimer: number;
  reloadDuration: number;
  cooldown: number;
  burstLeft: number;
  burstTimer: number;
  burstTargetId: number | null;
  recoil: number;
  muzzleFlash: number;
  spinUp: number;
  reloadFlash: number;
}

export interface MeleeSlotState {
  weaponId: string;
  charges: number;
  maxCharges: number;
  chargeTimer: number;
  cooldown: number;
  swingTimer: number;
  swingDuration: number;
  swingAngle: number;
  swingSide: number;
}

export interface UtilitySlotState {
  weaponId: string;
  charges: number;
  maxCharges: number;
  cooldown: number;
}

export interface RunModifiers extends RarityModifiers {
  secondChances: number;
  collectorLens: number;
  scanner: boolean;
  marksman: number;
  weaponTuning: number;
  bossBoons: BossId[];
}

export interface UpgradeRecord {
  id: string;
  name: string;
  rarity: Rarity;
  category: string;
  icon: string;
  count: number;
}

export interface SummaryUpgrade {
  name: string;
  rarity: Rarity;
  effect: string;
  count: number;
}

export const CHARM_POINTS = { green: 1, red: 2, gold: 4 } as const;
/** Upgrade bar goal per charm level: 4, 7, 11, 16, 21, 27, 34 ... Easy first pick, then it climbs. */
export const charmGoalForLevel = (level: number) => 4 + level * 3 + Math.floor(level * level * 0.35);

export const createModifiers = (): RunModifiers => ({
  luckyCoin: 0,
  fortuneEye: 0,
  goldenTicket: 0,
  secondChances: 0,
  collectorLens: 0,
  scanner: false,
  marksman: 0,
  weaponTuning: 0,
  bossBoons: [],
});

export class RunState {
  profile: Profile;
  mode: 'normal' | 'tutorial';
  elapsed = 0;
  kills = 0;
  headshots = 0;
  bossKills: BossId[] = [];
  coinsEarned = 0;
  headsEarned = 0;
  charmsCollected = 0;
  charmProgress = 0;
  charmLevel = 0;
  charmGoal = charmGoalForLevel(0);
  pendingUpgrades = 0;
  damageDealt = 0;
  damageTaken = 0;
  upgradeHistory: { id: string; rarity: Rarity; value: number }[] = [];
  stacks: Record<string, number> = {};
  upgradeList: UpgradeRecord[] = [];
  modifiers: RunModifiers = createModifiers();
  stats: CombatStats = createBaseStats();
  maxHealth = 100;
  health = 100;
  phoenixCooldown = 0;
  shotsFired = 0;
  ringCounter = 0;
  lastFiredPrimary = 0;
  purchases: Record<string, number> = {};
  headshotChanceBase = BASE_HEADSHOT_CHANCE;

  primary!: GunSlotState;
  secondary!: GunSlotState;
  melee!: MeleeSlotState;
  utility!: UtilitySlotState;
  guns: { primary: GunRuntime; secondary: GunRuntime } | null = null;
  meleeRt: MeleeRuntime | null = null;
  utilityRt: UtilityRuntime | null = null;

  currentGun: 'primary' | 'secondary' = 'primary';
  /** Gun that actually fired the most recent shot (used for refunds while the other gun covers). */
  lastFiredGun: 'primary' | 'secondary' = 'primary';
  /** Holstered gun waiting for the current reload to finish (R reloads selected, then the other). */
  reloadQueue: 'primary' | 'secondary' | null = null;
  constructor(profile: Profile, mode: 'normal' | 'tutorial') {
    this.profile = profile;
    this.mode = mode;
    this.initSlots();
    this.recompute(true);
    this.health = this.maxHealth;
  }

  private makeGunSlot(id: string): GunSlotState {
    return {
      weaponId: id, mag: 0, reserve: 0, maxMag: 1, maxReserve: 0, reloading: false, reloadTimer: 0,
      reloadDuration: 1, cooldown: 0, burstLeft: 0, burstTimer: 0, burstTargetId: null, recoil: 0, muzzleFlash: 0, spinUp: 0, reloadFlash: 0,
    };
  }

  initSlots() {
    const l = this.profile.loadout;
    // Training always starts with the weak Noob Pistol. The Starter Pistol is bought in the training shop.
    this.primary = this.makeGunSlot(this.mode === 'tutorial' ? 'noob_pistol' : l.primary);
    this.secondary = this.makeGunSlot(l.secondary);
    this.melee = {
      weaponId: l.melee, charges: 1, maxCharges: 1, chargeTimer: 0, cooldown: 0,
      swingTimer: 0, swingDuration: 0.2, swingAngle: 0, swingSide: 1,
    };
    this.utility = { weaponId: l.utility, charges: 1, maxCharges: 1, cooldown: 0 };
  }

  /** Rebuild all derived values from base profile + run upgrades. */
  recompute(fresh = false) {
    const s = createBaseStats();
    s.headshotChance = baseHeadshotChance(this.profile) + this.modifiers.marksman * 0.03;
    for (const up of this.upgradeHistory) {
      const def = UPGRADES_BY_ID[up.id];
      if (!def) continue;
      def.apply(s, up.value);
    }
    // Shop-purchased Weapon Tuning Kits improve every weapon for the rest of this run.
    if (this.modifiers.weaponTuning > 0) {
      s.damageMult *= 1 + 0.10 * this.modifiers.weaponTuning;
      s.fireRateMult *= 1 + 0.04 * this.modifiers.weaponTuning;
    }
    // Unique boss boons: each boss grants a different permanent (run-only) bonus.
    if (this.modifiers.bossBoons.includes('colossus')) s.maxHealthBonus += 30;
    if (this.modifiers.bossBoons.includes('stalker')) s.moveSpeedMult *= 1.06;
    if (this.modifiers.bossBoons.includes('broodmother')) s.charmValueMult *= 1.15;
    if (this.modifiers.bossBoons.includes('abomination')) s.damageMult *= 1.08;
    if (this.modifiers.bossBoons.includes('origin')) s.headshotChance += 0.05;
    s.headshotChance = clamp(s.headshotChance, 0, MAX_HEADSHOT_CHANCE);
    this.stats = s;
    this.headshotChanceBase = baseHeadshotChance(this.profile);
    const newMaxHealth = Math.max(40, Math.round(100 + s.maxHealthBonus));
    this.maxHealth = newMaxHealth;
    this.health = Math.min(this.health, this.maxHealth);

    const pDef = WEAPONS[this.primary.weaponId];
    const sDef = WEAPONS[this.secondary.weaponId];
    const mDef = WEAPONS[this.melee.weaponId];
    const uDef = WEAPONS[this.utility.weaponId];
    if (!pDef || !sDef || !mDef || !uDef) return;
    const phases = this.profile.weaponPhases ?? {};
    const phaseOf = (id: string) => phases[id] ?? 1;
    this.guns = {
      primary: buildGunRuntime(pDef, s, phaseOf(this.primary.weaponId)),
      secondary: buildGunRuntime(sDef, s, phaseOf(this.secondary.weaponId)),
    };
    this.meleeRt = buildMeleeRuntime(mDef, s, phaseOf(this.melee.weaponId));
    this.utilityRt = buildUtilityRuntime(uDef, s, phaseOf(this.utility.weaponId));

    for (const key of ['primary', 'secondary'] as const) {
      const slot = this[key];
      const rt = this.guns[key];
      if (fresh) {
        slot.maxMag = rt.mag;
        slot.maxReserve = rt.reserveCap;
        slot.mag = slot.maxMag;
        slot.reserve = slot.maxReserve;
      } else {
        const magDiff = rt.mag - slot.maxMag;
        if (magDiff > 0) slot.mag = Math.min(rt.mag, slot.mag + magDiff);
        const reserveDiff = rt.reserveCap - slot.maxReserve;
        if (reserveDiff > 0) slot.reserve = Math.min(rt.reserveCap, slot.reserve + reserveDiff);
        slot.maxMag = rt.mag;
        slot.maxReserve = rt.reserveCap;
        slot.mag = Math.min(slot.mag, slot.maxMag);
        slot.reserve = Math.min(slot.reserve, slot.maxReserve);
      }
    }
    const mRt = this.meleeRt;
    if (fresh) {
      this.melee.maxCharges = mRt.charges;
      this.melee.charges = mRt.charges;
    } else {
      const diff = mRt.charges - this.melee.maxCharges;
      if (diff > 0) this.melee.charges = Math.min(mRt.charges, this.melee.charges + diff);
      this.melee.maxCharges = mRt.charges;
      this.melee.charges = Math.min(this.melee.charges, this.melee.maxCharges);
    }
    const uRt = this.utilityRt;
    if (fresh) {
      this.utility.maxCharges = uRt.charges;
      this.utility.charges = uRt.charges;
    } else {
      const uDiff = uRt.charges - this.utility.maxCharges;
      if (uDiff > 0) this.utility.charges = Math.min(uRt.charges, this.utility.charges + uDiff);
      this.utility.maxCharges = uRt.charges;
      this.utility.charges = Math.min(this.utility.charges, this.utility.maxCharges);
    }
  }

  /** Equip a weapon already in the player's loadout. Fills all ammo/charges. */
  equipWeapon(id: string, preserveAmmo = false) {
    const def = WEAPONS[id];
    if (!def) return;
    this.reloadQueue = null;
    if (def.slot === 'primary' || def.slot === 'secondary') {
      const old = this[def.slot];
      const next = this.makeGunSlot(id);
      if (preserveAmmo) {
        next.mag = old.mag;
        next.reserve = old.reserve;
      }
      this[def.slot] = next;
    } else if (def.slot === 'melee') {
      this.melee = {
        ...this.melee, weaponId: id, charges: 0, maxCharges: 0, cooldown: 0, swingTimer: 0, swingDuration: 0.2,
      };
    } else {
      this.utility = { weaponId: id, charges: 0, maxCharges: 0, cooldown: 0 };
    }
    this.recompute(false);
    if (!preserveAmmo) {
      // fill explicit values (recompute only adds deltas)
      if (def.slot === 'primary' || def.slot === 'secondary') {
        const slot = this[def.slot];
        slot.mag = slot.maxMag;
        slot.reserve = slot.maxReserve;
        slot.reloading = false;
        slot.reloadTimer = 0;
        slot.burstLeft = 0;
      } else if (def.slot === 'melee') {
        this.melee.charges = this.melee.maxCharges;
      } else {
        this.utility.charges = this.utility.maxCharges;
      }
    }
  }

  currentGunRt(): GunRuntime {
    return this.guns![this.currentGun];
  }

  previewCtx(): PreviewCtx {
    const g = this.guns!.primary;
    return {
      primaryName: g.def.name,
      primaryMag: g.mag,
      primaryReserveCap: g.reserveCap,
      primaryProjectiles: g.projectiles,
      primaryReload: g.reloadTime,
      maxHealth: this.maxHealth,
    };
  }

  takeUpgrade(card: UpgradeCard) {
    const def = UPGRADES_BY_ID[card.defId];
    if (!def) return;
    const oldMax = this.maxHealth;
    this.upgradeHistory.push({ id: card.defId, rarity: card.rarity, value: card.value });
    this.stacks[card.defId] = (this.stacks[card.defId] ?? 0) + 1;
    const existing = this.upgradeList.find((u) => u.id === card.defId);
    if (existing) existing.count += 1;
    else {
      this.upgradeList.push({
        id: card.defId, name: def.name, rarity: card.rarity, category: def.category, icon: def.icon, count: 1,
      });
    }
    // upgradeList keeps the rarity of the first acquisition for its badge; color comes from latest rarity
    if (existing) existing.rarity = card.rarity;
    this.recompute(false);
    if (this.maxHealth > oldMax) this.health = Math.min(this.maxHealth, this.health + (this.maxHealth - oldMax));
    else this.health = Math.min(this.health, this.maxHealth);
  }

  /** Returns the number of upgrades triggered. */
  addCharmPoints(points: number): number {
    const v = points * this.stats.charmValueMult * (1 + 0.15 * this.modifiers.collectorLens);
    this.charmProgress += v;
    this.charmsCollected += v;
    let leveled = 0;
    while (this.charmProgress >= this.charmGoal) {
      this.charmProgress -= this.charmGoal;
      this.charmLevel += 1;
      this.charmGoal = charmGoalForLevel(this.charmLevel);
      this.pendingUpgrades += 1;
      leveled += 1;
    }
    return leveled;
  }

  addCoins(n: number) {
    if (n <= 0) return;
    this.coinsEarned += n;
    this.profile.coins += n;
  }

  addHeads(n: number) {
    if (n <= 0) return;
    this.headsEarned += n;
    this.profile.zombieHeads += n;
  }

  summaryUpgrades(): SummaryUpgrade[] {
    // Build from history so each rarity/effect is represented accurately
    const map = new Map<string, SummaryUpgrade>();
    for (const h of this.upgradeHistory) {
      const def = UPGRADES_BY_ID[h.id];
      if (!def) continue;
      const tier = def.tiers[h.rarity];
      if (!tier) continue;
      const key = h.id + h.rarity;
      const ex = map.get(key);
      if (ex) ex.count += 1;
      else map.set(key, { name: def.name, rarity: h.rarity, effect: tier.effect, count: 1 });
    }
    return Array.from(map.values());
  }
}

export const starterHeadshotFor = (profile: Profile) => clamp(baseHeadshotChance(profile), 0, MAX_HEADSHOT_CHANCE);
