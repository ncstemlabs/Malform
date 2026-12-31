import type { Profile } from '../core/storage';
import { MAX_HEADSHOT_CHANCE, baseHeadshotChance, trainingCost, TRAINING_MAX_RANK, TRAINING_STEP, weaponPhase } from '../core/storage';
import {
  WEAPON_LIST, WEAPONS, SLOT_LABELS, requirementMet, requirementProgressText, phaseUpgradeCost, phaseBonusText, WEAPON_PHASE_MAX, phaseLabel,
  sortWeaponsByRarity,
} from './weapons';
import { inflateCoins } from './economy';
import type { WeaponDef } from './weapons';
import { ULTIMATE_LIST, ULTIMATES } from './ultimates';
import { GLOBAL_LIST, GLOBAL_BY_ID, globalCost } from './global';
import type { RunState } from '../game/run';
import { rarityWeights } from './upgrades';

export type ShopCategory = 'primary' | 'secondary' | 'melee' | 'utility' | 'ultimates' | 'global' | 'research' | 'supply' | 'relics' | 'training';
export type ShopItemCategory = Exclude<ShopCategory, 'research'>;

export interface ShopItem {
  id: string;
  category: ShopItemCategory;
  name: string;
  subtitle: string;
  description: string;
  icon: string;
  weaponId?: string;
  ultimateId?: string;
  globalId?: string;
  tags: string[];
}

export const SHOP_CATEGORIES: { id: ShopCategory; label: string; blurb: string; icon: string }[] = [
  { id: 'primary', label: 'PRIMARY', blurb: 'Main guns, ordered from low to high rarity. Your equipped weapon is marked EQUIPPED.', icon: 'rifle' },
  { id: 'secondary', label: 'SECONDARY', blurb: 'Sidearms for backup fire and close threats. They do not fire while a gun is reloading.', icon: 'pistol' },
  { id: 'melee', label: 'MELEE', blurb: 'Blades and hammers for when they get too close.', icon: 'knife' },
  { id: 'utility', label: 'UTILITY', blurb: 'Throwables, medical gear and combat drones.', icon: 'utility' },
  { id: 'ultimates', label: 'ULTIMATES', blurb: 'Permanent ultimate unlocks, cheapest first. Charge the bar, then unleash it.', icon: 'lightning' },
  { id: 'global', label: 'GLOBAL', blurb: 'Permanent account-wide upgrades that work in every single run.', icon: 'research' },
  { id: 'research', label: 'RESEARCH', blurb: 'The Research Scientist trades weapon phases for coins and zombie heads. Phases make weapons stronger and unlock locked weapons.', icon: 'research' },
  { id: 'supply', label: 'SUPPLY', blurb: 'Run-only supplies that help the current run.', icon: 'ammo' },
  { id: 'relics', label: 'RELICS', blurb: 'Run-only luck and upgrade tools.', icon: 'charm' },
  { id: 'training', label: 'TRAINING', blurb: 'Permanent headshot training for every future run.', icon: 'crosshair' },
];

export const SHOP_ITEMS: ShopItem[] = [
  // Includes the starter loadout so owned and equipped gear is visible in the shop too. Ordered by rarity, then price.
  ...sortWeaponsByRarity(WEAPON_LIST.filter((w) => !w.tutorialOnly)).map((w) => ({
    id: `weapon:${w.id}`,
    category: w.slot as ShopItemCategory,
    name: w.name,
    subtitle: `${SLOT_LABELS[w.slot]} // ${w.codename}`,
    description: `${w.tagline} ${w.description}`,
    icon: w.icon,
    weaponId: w.id,
    tags: [SLOT_LABELS[w.slot], w.rarity.toUpperCase()],
  })),
  ...ULTIMATE_LIST.map((u) => ({
    id: `ultimate:${u.id}`, category: 'ultimates' as ShopItemCategory, name: u.name, subtitle: u.codename,
    description: u.description, icon: u.icon, ultimateId: u.id,
    tags: [...u.tags, u.price === 0 ? 'STARTER' : `CHARGE ${u.cost}`],
  })),
  ...GLOBAL_LIST.map((g) => ({
    id: `global:${g.id}`, category: 'global' as ShopItemCategory, name: g.name, subtitle: g.codename,
    description: g.tagline, icon: g.icon, globalId: g.id,
    tags: [g.perRank.toUpperCase(), `MAX ${g.maxRank}`, 'PERMANENT'],
  })),
  {
    id: 'relic:lucky_coin', category: 'relics', name: 'Lucky Coin', subtitle: 'RARITY RELIC',
    description: 'Slightly increases the probability of receiving Rare upgrades. Stacks diminish against higher rarities. Never guarantees a rarity.',
    icon: 'coin', tags: ['RARE WEIGHT +35%', 'MAX 5', 'RUN ONLY'],
  },
  {
    id: 'relic:fortune_eye', category: 'relics', name: "Fortune's Eye", subtitle: 'RARITY RELIC',
    description: 'Improves the probability of receiving Epic upgrades. Stacks additively on the Epic roll weight. Never guarantees a rarity.',
    icon: 'eye', tags: ['EPIC WEIGHT +55%', 'MAX 3', 'RUN ONLY'],
  },
  {
    id: 'relic:golden_ticket', category: 'relics', name: 'Golden Ticket', subtitle: 'RARITY RELIC',
    description: 'Improves the probability of receiving Legendary upgrades and slightly lifts Mythic odds. Never guarantees a rarity.',
    icon: 'ticket', tags: ['LEGENDARY +85%', 'MYTHIC +15%', 'MAX 2'],
  },
  {
    id: 'relic:second_chance', category: 'relics', name: 'Second Chance', subtitle: 'REROLL TOKEN',
    description: 'Grants one free upgrade reroll token. You can always buy more rerolls with coins on the upgrade screen; the coin price starts at 50 and rises fast each time.',
    icon: 'reroll', tags: ['+1 REROLL', 'MAX 5', 'RUN ONLY'],
  },
  {
    id: 'relic:collector_lens', category: 'relics', name: "Collector's Lens", subtitle: 'CHARM RELIC',
    description: 'Slightly increases the value of every charm you pick up, filling the progression bar faster.',
    icon: 'lens', tags: ['CHARM VALUE +15%', 'MAX 5', 'RUN ONLY'],
  },
  {
    id: 'relic:upgrade_scanner', category: 'relics', name: 'Upgrade Scanner', subtitle: 'ANALYSIS MODULE',
    description: 'Reveals additional analysis on every upgrade card: exact breakpoints, caps and interactions.',
    icon: 'scanner', tags: ['CARD ANALYSIS', 'ONCE PER RUN', 'RUN ONLY'],
  },
  {
    id: 'supply:primary_ammo', category: 'supply', name: 'Primary Rounds', subtitle: 'AMMUNITION',
    description: 'Restores 50% of your primary weapon reserve capacity.',
    icon: 'ammo', tags: ['PRIMARY RESERVE +50%', 'RUN ONLY'],
  },
  {
    id: 'supply:secondary_ammo', category: 'supply', name: 'Sidearm Rounds', subtitle: 'AMMUNITION',
    description: 'Restores 50% of your secondary weapon reserve capacity.',
    icon: 'ammo', tags: ['SECONDARY RESERVE +50%', 'RUN ONLY'],
  },
  {
    id: 'supply:ammo_crate', category: 'supply', name: 'Field Ammo Crate', subtitle: 'SUPPLY CACHE',
    description: 'Restores 50% of both reserves and adds 1 charge to your equipped utility.',
    icon: 'ammo', tags: ['BOTH RESERVES +50%', 'UTILITY +1', 'RUN ONLY'],
  },
  {
    id: 'supply:full_resupply', category: 'supply', name: 'Full Resupply', subtitle: 'SUPPLY CACHE',
    description: 'Tops up primary and secondary reserves to maximum and refills all utility charges.',
    icon: 'ammo', tags: ['FULL RESERVES', 'FULL UTILITY', 'RUN ONLY'],
  },
  {
    id: 'supply:med_gel', category: 'supply', name: 'Emergency Med Gel', subtitle: 'MEDICAL',
    description: 'Restores 35 health immediately. Cannot exceed maximum health.',
    icon: 'medkit', tags: ['HEAL 35 HP', 'RUN ONLY'],
  },
  {
    id: 'supply:weapon_tuning', category: 'supply', name: 'Weapon Tuning Kit', subtitle: 'WEAPON UPGRADE',
    description: 'Field-tunes every weapon for this run: +10% damage and +4% fire rate. Stacks up to 3 times; the price rises with each kit.',
    icon: 'wrench', tags: ['DAMAGE +10%', 'FIRE RATE +4%', 'RUN ONLY'],
  },
  {
    id: 'supply:marksman', category: 'supply', name: "Marksman's Eye", subtitle: 'FIELD TRAINING',
    description: 'Permanently for this run: +3% headshot chance. Price rises with each purchase; capped at 90%.',
    icon: 'crosshair', tags: ['HEADSHOT +3%', 'ESCALATING COST', 'RUN ONLY'],
  },
  {
    id: 'supply:utility_charge', category: 'supply', name: 'Utility Charge', subtitle: 'ORDNANCE',
    description: 'Adds 1 charge to your equipped utility. Can exceed the normal capacity by up to 3.',
    icon: 'utility', tags: ['UTILITY +1', 'RUN ONLY'],
  },
  {
    id: 'training:headshot', category: 'training', name: 'Marksman Training', subtitle: 'PERMANENT PROGRESSION',
    description: 'Permanent +3% starting headshot chance. Ten ranks available. Cost rises steeply with each rank.',
    icon: 'crosshair', tags: ['PERMANENT +3%', 'MAX 10 RANKS'],
  },
];

const byId = Object.fromEntries(SHOP_ITEMS.map((i) => [i.id, i]));
export const getShopItem = (id: string) => byId[id];

export interface ShopView {
  price: number;
  owned: boolean;
  maxed: boolean;
  disabled: boolean;
  reason: string;
  count: number;
  effectNow: string;
  levelText: string;
  requirement?: string;
  /** True when an owned item can be equipped right now (weapons, ultimates). */
  canEquip?: boolean;
  /** True when the item is already equipped. */
  equipped?: boolean;
}

const relicMax: Record<string, number> = {
  'relic:lucky_coin': 5, 'relic:fortune_eye': 3, 'relic:golden_ticket': 2, 'relic:second_chance': 5,
  'relic:collector_lens': 5, 'relic:upgrade_scanner': 1,
};

const runSupplyApplies = (run: RunState | null, inRunShop: boolean): run is RunState => !!run && (run.mode === 'normal' || (run.mode === 'tutorial' && inRunShop));

export const getShopView = (item: ShopItem, profile: Profile, run: RunState | null, inRunShop: boolean): ShopView => {
  const base: ShopView = { price: 0, owned: false, maxed: false, disabled: false, reason: '', count: 0, effectNow: '', levelText: '' };
  const canRun = runSupplyApplies(run, inRunShop);
  const runOnlyReason = !canRun ? 'Available during an active run' : !inRunShop ? 'Open the shop in a run to buy' : '';

  if (item.ultimateId) {
    const def = ULTIMATES[item.ultimateId as keyof typeof ULTIMATES];
    if (!def) return { ...base, disabled: true, reason: 'Unavailable' };
    const owned = profile.unlockedUltimates.includes(def.id);
    const equipped = profile.equippedUltimate === def.id;
    if (owned) {
      return {
        ...base, price: 0, owned: true, count: 1, disabled: false, canEquip: true, equipped,
        effectNow: `Charge ${def.cost} · duration ${def.duration}s${equipped ? ' · currently equipped' : ''}`,
        levelText: equipped ? 'EQUIPPED' : 'OWNED',
      };
    }
    const short = profile.coins < def.price;
    return {
      ...base, price: def.price, owned: false, disabled: short, count: 0,
      reason: short ? `Need ${(def.price - profile.coins).toLocaleString('en-US')} more coins` : '',
      effectNow: `Charge cost ${def.cost} · permanent unlock`, levelText: 'UNLOCK',
    };
  }

  if (item.globalId) {
    const def = GLOBAL_BY_ID[item.globalId];
    if (!def) return { ...base, disabled: true, reason: 'Unavailable' };
    const rank = Math.max(0, Math.floor(profile.globalUpgrades?.[def.id] ?? 0));
    const maxed = rank >= def.maxRank;
    const price = globalCost(def, rank);
    const short = profile.coins < price;
    return {
      ...base, price, owned: rank > 0, maxed, count: rank, disabled: maxed || short,
      reason: maxed ? 'Maximum rank' : short ? 'Not enough coins' : '',
      effectNow: `Current bonus: +${rank} rank${rank === 1 ? '' : 's'} (${def.perRank})${maxed ? '' : ` → next rank`}`,
      levelText: `RANK ${rank} / ${def.maxRank}`,
    };
  }

  if (item.weaponId) {
    const def = WEAPONS[item.weaponId];
    const owned = profile.unlockedWeapons.includes(item.weaponId);
    if (owned) {
      const phase = weaponPhase(profile, def.id);
      const equipped = profile.loadout[def.slot] === def.id;
      return {
        ...base, price: 0, owned: true, disabled: false, count: 1, canEquip: true, equipped,
        effectNow: `Owned · ${phaseLabel(phase)}${equipped ? ' · currently equipped' : ' — press EQUIP to use it'}`,
        levelText: `PHASE ${phase} / ${WEAPON_PHASE_MAX}`,
      };
    }
    const met = requirementMet(def, profile.unlockedWeapons, profile.weaponPhases ?? {});
    if (!met) {
      const req = requirementProgressText(def, profile.unlockedWeapons, profile.weaponPhases ?? {});
      return {
        ...base, price: def.price, disabled: true, reason: req, requirement: req, count: 0,
        effectNow: 'Locked until the required weapon reaches that phase. Upgrade it at the Research Scientist.',
        levelText: `PHASE 1 / ${WEAPON_PHASE_MAX}`,
      };
    }
    const short = profile.coins < def.price;
    return {
      ...base, price: def.price, owned: false, disabled: short, count: 0,
      reason: short ? `Need ${(def.price - profile.coins).toLocaleString('en-US')} more coins` : '',
      effectNow: 'Permanent unlock · starts at Phase 1', levelText: 'UNLOCK',
    };
  }
  if (item.id === 'training:headshot') {
    const rank = profile.headshotTraining;
    const maxed = rank >= TRAINING_MAX_RANK;
    const price = trainingCost(rank);
    return {
      ...base, price, owned: rank > 0, maxed, disabled: maxed || profile.coins < price, count: rank,
      reason: maxed ? 'Maximum rank' : profile.coins < price ? 'Not enough coins' : '',
      effectNow: `Starting headshot chance: ${Math.round(baseHeadshotChance(profile) * 100)}%${maxed ? '' : ` → ${Math.round(Math.min(MAX_HEADSHOT_CHANCE, baseHeadshotChance(profile) + TRAINING_STEP) * 100)}%`}`,
      levelText: `RANK ${rank} / ${TRAINING_MAX_RANK}`,
    };
  }

  // Run-only items (relics & supply)
  if (item.category === 'relics') {
    const cnt = run ? Number(run.modifiers[
      item.id === 'relic:lucky_coin' ? 'luckyCoin' : item.id === 'relic:fortune_eye' ? 'fortuneEye' : item.id === 'relic:golden_ticket' ? 'goldenTicket' : item.id === 'relic:second_chance' ? 'secondChances' : item.id === 'relic:collector_lens' ? 'collectorLens' : 'scanner'
    ] ?? 0) : 0;
    const max = relicMax[item.id] ?? 1;
    const basePrices: Record<string, number[]> = {
      'relic:lucky_coin': [190, 280, 370, 460, 550],
      'relic:fortune_eye': [320, 450, 580],
      'relic:golden_ticket': [560, 780],
      'relic:second_chance': [260, 350, 440, 530, 620],
      'relic:collector_lens': [280, 390, 500, 610, 720],
      'relic:upgrade_scanner': [220],
    };
    const prices: Record<string, number[]> = Object.fromEntries(
      Object.entries(basePrices).map(([id, list]) => [id, list.map((p) => inflateCoins(p))]),
    );
    const price = (prices[item.id] ?? [inflateCoins(200)])[Math.min(cnt, (prices[item.id] ?? [inflateCoins(200)]).length - 1)];
    const maxed = cnt >= max;
    let effectNow = '';
    if (run) {
      const w = rarityWeights(run.modifiers);
      effectNow = `Current odds — Rare ${(w.rare * 100).toFixed(1)}% · Epic ${(w.epic * 100).toFixed(1)}% · Legendary ${(w.legendary * 100).toFixed(1)}% · Mythic ${(w.mythic * 100).toFixed(2)}%`;
    }
    return {
      ...base, price, maxed, owned: cnt > 0, count: cnt, disabled: !!runOnlyReason || maxed || profile.coins < price,
      reason: runOnlyReason || (maxed ? 'Maximum stacks owned' : profile.coins < price ? 'Not enough coins' : ''),
      effectNow, levelText: `OWNED ${cnt} / ${max}`,
    };
  }

  // supplies
  const prices: Record<string, number> = Object.fromEntries(Object.entries({
    'supply:primary_ammo': 130, 'supply:secondary_ammo': 100, 'supply:ammo_crate': 210, 'supply:full_resupply': 420,
    'supply:med_gel': 130, 'supply:weapon_tuning': 340, 'supply:marksman': 260, 'supply:utility_charge': 90,
  }).map(([id, p]) => [id, inflateCoins(p, 10)]));
  let price = prices[item.id] ?? inflateCoins(120, 10);
  let maxed = false;
  let effectNow = '';
  let disabled = !!runOnlyReason;
  let reason = runOnlyReason;
  let levelText = 'SUPPLY';
  if (canRun) {
    const p = run.primary;
    const s = run.secondary;
    const u = run.utility;
    if (item.id === 'supply:primary_ammo') {
      effectNow = `Primary reserve ${p.reserve} / ${p.maxReserve}`;
      if (p.reserve >= p.maxReserve) { disabled = true; reason = 'Reserve is full'; }
    } else if (item.id === 'supply:secondary_ammo') {
      effectNow = `Secondary reserve ${s.reserve} / ${s.maxReserve}`;
      if (s.reserve >= s.maxReserve) { disabled = true; reason = 'Reserve is full'; }
    } else if (item.id === 'supply:ammo_crate') {
      effectNow = `Primary ${p.reserve}/${p.maxReserve} · Secondary ${s.reserve}/${s.maxReserve} · Utility ${u.charges}/${u.maxCharges}`;
      if (p.reserve >= p.maxReserve && s.reserve >= s.maxReserve && u.charges >= u.maxCharges) { disabled = true; reason = 'All supplies are full'; }
    } else if (item.id === 'supply:full_resupply') {
      effectNow = `Primary ${p.reserve}/${p.maxReserve} · Secondary ${s.reserve}/${s.maxReserve} · Utility ${u.charges}/${u.maxCharges}`;
      if (p.reserve >= p.maxReserve && s.reserve >= s.maxReserve && u.charges >= u.maxCharges) { disabled = true; reason = 'All supplies are full'; }
    } else if (item.id === 'supply:med_gel') {
      effectNow = `Health ${Math.ceil(run.health)} / ${run.maxHealth}`;
      if (run.health >= run.maxHealth) { disabled = true; reason = 'Health is full'; }
    } else if (item.id === 'supply:weapon_tuning') {
      const cnt = run.modifiers.weaponTuning;
      price = inflateCoins(340 + 150 * cnt, 10);
      maxed = cnt >= 3;
      const next = Math.min(3, cnt + (maxed ? 0 : 1));
      effectNow = `All weapons: damage ×${(1 + 0.10 * next).toFixed(2)} · fire rate ×${(1 + 0.04 * next).toFixed(2)}`;
      levelText = `KITS ${cnt} / 3`;
      if (maxed) { disabled = true; reason = 'Maximum tuning stacks owned'; }
    } else if (item.id === 'supply:marksman') {
      const cnt = run.modifiers.marksman;
      price = inflateCoins(260 + 140 * cnt, 10);
      maxed = cnt >= 12 || run.stats.headshotChance >= MAX_HEADSHOT_CHANCE;
      effectNow = `Headshot chance ${Math.round(run.stats.headshotChance * 100)}% → ${Math.round(Math.min(MAX_HEADSHOT_CHANCE, run.stats.headshotChance + 0.03) * 100)}%`;
      levelText = `BOUGHT ${cnt} THIS RUN`;
      if (maxed) { disabled = true; reason = 'Headshot chance is at maximum'; }
    } else if (item.id === 'supply:utility_charge') {
      price = inflateCoins(90 + 30 * Math.min(3, u.charges - u.maxCharges + 3), 10);
      effectNow = `Utility charges ${u.charges} / ${u.maxCharges} (+3 max)`;
      if (u.charges >= u.maxCharges + 3) { maxed = true; disabled = true; reason = 'Utility belt is full'; }
      levelText = `HELD ${u.charges} / ${u.maxCharges + 3}`;
    }
    if (!disabled && profile.coins < price) { disabled = true; reason = 'Not enough coins'; }
  }
  return { ...base, price, maxed, disabled, reason, effectNow, levelText, count: run?.purchases[item.id] ?? 0 };
};

// ───────────── Research Scientist: weapon phase upgrades ─────────────
export interface ResearchView {
  def: WeaponDef;
  phase: number;
  maxed: boolean;
  cost: { coins: number; heads: number } | null;
  disabled: boolean;
  reason: string;
  bonus: string;
  levelText: string;
}

// Research cards follow the same low-to-high rarity order as the shop and loadout.
export const RESEARCH_WEAPONS: WeaponDef[] = sortWeaponsByRarity(WEAPON_LIST.filter((w) => !w.tutorialOnly));

export const getResearchView = (def: WeaponDef, profile: Profile): ResearchView => {
  const phase = weaponPhase(profile, def.id);
  const cost = phaseUpgradeCost(def, phase);
  if (!cost) {
    return {
      def, phase, maxed: true, cost: null, disabled: true, reason: 'Maximum phase reached',
      bonus: `${def.name} is at Phase ${WEAPON_PHASE_MAX}. No further upgrades exist.`,
      levelText: `PHASE ${phase} / ${WEAPON_PHASE_MAX}`,
    };
  }
  const shortCoins = profile.coins < cost.coins;
  const shortHeads = profile.zombieHeads < cost.heads;
  let reason = '';
  if (shortCoins && shortHeads) reason = `Need ${(cost.coins - profile.coins).toLocaleString('en-US')} more coins and ${cost.heads - profile.zombieHeads} more heads`;
  else if (shortCoins) reason = `Need ${(cost.coins - profile.coins).toLocaleString('en-US')} more coins`;
  else if (shortHeads) reason = `Need ${cost.heads - profile.zombieHeads} more zombie head${cost.heads - profile.zombieHeads === 1 ? '' : 's'}`;
  return {
    def, phase, maxed: false, cost: { coins: cost.coins, heads: cost.heads }, disabled: !!reason, reason,
    bonus: phaseBonusText(def, cost.target),
    levelText: `PHASE ${phase} → ${cost.target}`,
  };
};
