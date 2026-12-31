import { clamp, escapeHtml, formatTime } from '../core/utils';
import {
  SLOT_LABELS, WEAPON_LIST, WEAPONS, weaponRarityColor, createBaseStats, phaseMult, phaseLabel, requirementProgressText, WEAPON_PHASE_MAX,
  sortWeaponsByRarity, dependentWeapons, phaseUpgradeCost,
} from '../data/weapons';
import type { WeaponDef } from '../data/weapons';
import { RARITIES, UPGRADES, rarityWeights } from '../data/upgrades';
import type { UpgradeCard } from '../data/upgrades';
import { SHOP_CATEGORIES, SHOP_ITEMS, getShopView, getResearchView, RESEARCH_WEAPONS } from '../data/shop';
import type { ShopCategory, ShopItem } from '../data/shop';
import { REGEN_RATE } from '../game/run';
import type { RunState } from '../game/run';
import { KEYBIND_DEFS, RESERVED_KEYS, keyLabel } from '../core/keybinds';
import type { BindAction } from '../core/keybinds';
import { BOSS_DEFS, BOSS_ORDER, ENEMY_DEFS } from '../data/enemies';
import { COIN_INFLATION, FIRST_KILL_BONUS, REVIVE_BASE_COINS, REVIVE_GROWTH } from '../data/economy';
import { CHARMS, CHARM_LIST } from '../data/charms';
import { ULTIMATE_LIST, ULTIMATES } from '../data/ultimates';
import { GLOBAL_LIST, GLOBAL_BY_ID, globalCost } from '../data/global';
import { AVATAR_LIST, AVATAR_COLOR_RE, resolveAvatar } from '../data/avatars';
import type { AvatarColors } from '../data/avatars';
import type { CharmDef } from '../data/charms';
import { TRAINING_MAX_RANK, baseHeadshotChance, MAX_HEADSHOT_CHANCE, GRAPHICS_PRESETS, TOUCH_MODES, weaponPhase } from '../core/storage';
import type { GraphicsQuality, Profile, TouchMode } from '../core/storage';
import type { EnemyKind, Rarity, SlotKey, WeatherKind } from '../core/types';
import type { PickupKind } from '../game/entities';
import { drawEnemyPortrait } from '../game/enemies';
import { drawPickupPreview } from '../game/pickups';
import { WEATHER_DEFS } from '../systems/weather';
import { bossEntryAt, DANGER_FULL_AT, MAX_TIER_KILLS } from '../systems/difficulty';
import { districtAt } from '../world/world';
import type { Game, RunSummary } from '../game/Game';
import { savedRunInfo } from '../game/Game';
import { CONTRACT_META, dailyAvailable, dailyRewardFor, nextStreakDay } from '../data/retention';
import { TUTORIAL_STARTER_COST } from '../game/tutorial';
import { icon, hydrateIcons } from './icons';

interface TutorialInfo {
  step: number;
  total: number;
  title: string;
  text: string;
  hint: string;
  hintTouch?: string;
}

const WEATHER_ICON: Record<string, string> = {
  clear: 'weatherClear', overcast: 'weatherOvercast', rain: 'weatherRain', storm: 'weatherStorm', fog: 'weatherFog',
};

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const REVIVE_FIRST_COST = REVIVE_BASE_COINS * COIN_INFLATION;

type BriefKind = 'controls' | 'bestiary' | 'powerups' | 'economy' | 'research';
type CodexTab = 'enemies' | 'powerups' | 'weapons';
interface TourSpot {
  id: string;
  title: string;
  selector: string;
  text: string;
  /** Touch-specific wording for callouts that would otherwise name keyboard or mouse controls. */
  textTouch?: string;
  prefer: 'right' | 'left' | 'below' | 'above';
  touchOnly?: boolean;
  needsMinimap?: boolean;
}

/** Guided HUD tour: every callout highlights one area of the screen and explains what it does. */
const TOUR_SPOTS: TourSpot[] = [
  {
    id: 'vitals', title: 'VITALS', selector: '.hud-tl', prefer: 'right',
    text: 'This is your health. After 5 seconds without damage you regenerate 2% of maximum health each second. Medkits restore more, but never above your maximum. Low health pulses red with a warning. The weather pill shows the weather and how it affects you: rain +8% speed, thunderstorm +35% spread and lightning can hit you, fog −20% targeting range.',
  },
  {
    id: 'danger', title: 'DANGER LEVEL', selector: '#danger-root', prefer: 'below',
    text: 'Danger rises with time and battlefield pressure: BEGINNER, CAUTION, DANGEROUS, SEVERE, CRITICAL, then NIGHTMARE capped at 99%. After 20:00 and 650 kills the cap breaks into MAXIMUM 100%: boss packs, Elite Hunters and Sentry Turrets. That is the highest tier.',
  },
  {
    id: 'topright', title: 'TIME · LOOT · SHOP', selector: '.hud-tr', prefer: 'below',
    text: 'Survival time, coins, zombie heads, kills and the next boss. A boss arrives when its timer OR its kill count is reached. SHOP ({shop}) spends coins mid-run: supplies, relics, ultimates, global upgrades and training. {pause} pauses.',
    textTouch: 'Survival time, coins, zombie heads, kills and the next boss. A boss arrives when its timer OR its kill count is reached. Tap SHOP to spend coins mid-run: supplies, relics, ultimates, global upgrades and training. Tap PAUSE to pause.',
  },
  {
    id: 'killstreak', title: 'KILLSTREAK', selector: '#killstreak', prefer: 'right',
    text: 'Each infected kill adds 1 to your killstreak. Kill again within 6 seconds to keep the chain alive; the glowing line shows the time left. Every 20 kills in one chain pays a coin bonus. Fast kills add extra ultimate charge, headshots add more, and the chain resets after 6 seconds without a kill.',
  },
  {
    id: 'ult', title: 'ULTIMATE', selector: '#ult-panel', prefer: 'right',
    text: 'Kills (+0.32), fast chains, charms (+0.55 per point), headshots (+0.18), bosses (+10) and revives (+15) fill this bar. When it is full press {ultimate} (or tap ULT) to unleash your equipped ultimate. Buy and equip 8 ultimates in Shop → ULTIMATES. Overdrive is free.',
    textTouch: 'Kills (+0.32), fast chains, charms (+0.55 per point), headshots (+0.18), bosses (+10) and revives (+15) fill this bar. When it is full tap ULT to unleash your equipped ultimate. Buy and equip 8 ultimates in Shop → ULTIMATES. Overdrive is free.',
  },
  {
    id: 'charm', title: 'CHARM PROGRESSION', selector: '#charm-row', prefer: 'right',
    text: 'Green, red and golden charms fill this bar for 1, 2 and 4 points. When the bar is full the game pauses and you pick 1 of 3 upgrades. Charms also charge your ultimate. Each charm level needs more points than the last.',
  },
  {
    id: 'weapon', title: 'WEAPON DOCK', selector: '#weapon-dock', prefer: 'right',
    text: 'These four cards are your equipment slots: primary ({slotPrimary}), sidearm ({slotSecondary}), melee ({slotMelee}) and utility ({slotUtility}). Click or tap a card, scroll the mouse wheel, or press those keys to select one. The big card shows the selected gun: magazine, reserve and reload. {reload} reloads. Melee uses swings, not ammo. Utility uses charges. {swap} swaps guns, {melee} melee, {utility} utility, {autoFire} toggles auto-fire.',
    textTouch: 'These four cards are your equipment slots: primary, sidearm, melee and utility. Tap a card to select one. The big card shows the selected gun: magazine, reserve and reload. RELOAD reloads the selected gun. Melee uses swings, not ammo. Utility uses charges. SWAP switches between your two guns, and the MELEE and UTILITY buttons quick-use them.',
  },
  {
    id: 'minimap', title: 'MINIMAP', selector: '#hud-br', prefer: 'left', needsMinimap: true,
    text: 'The compact minimap shows streets, your view, infected, Elites, Hunters, Turrets, loot and bosses. District changes now show as a small toast instead of a banner. You can hide the minimap in Settings.',
  },
  {
    id: 'touch', title: 'TOUCH CONTROLS', selector: '.touch-buttons', prefer: 'left', touchOnly: true,
    text: 'Tap a slot card in the weapon dock to pick a weapon directly. RELOAD, MELEE, UTILITY, SWAP (primary ↔ sidearm), ULT and SLOT are here. The left stick moves. Drag on the right side to aim and focus fire.',
  },
];

/** Powerup cards shown in the tutorial briefing, with real pickup art. */
const POWERUPS: { kind: PickupKind; title: string; badge: string; text: string; ac: string; gl: string }[] = [
  { kind: 'coin', title: 'COIN', badge: 'BANK', ac: '#8a6420', gl: '#ffd15a', text: `Shop money. Each coin also gives +0.03 ultimate charge. The first kill of each run pays +${FIRST_KILL_BONUS} coins. Coins fly to you from far away and stay in your bank after the run.` },
  { kind: 'ammo', title: 'AMMO BOX', badge: 'SUPPLY', ac: '#6e6034', gl: '#ffd48a', text: 'Refills BOTH guns by 16% of their reserve. 35% chance to add +1 utility charge. Reserves can overflow to 150%. Always picked up, even at full reserve.' },
  { kind: 'health', title: 'MEDKIT', badge: 'HEAL', ac: '#2c6e58', gl: '#7af0b4', text: 'Heals 14% of your maximum health. Healing upgrades make it stronger. It never heals above your maximum. Always picked up, even at full health.' },
  { kind: 'charm_green', title: 'GREEN CHARM', badge: 'CHARM', ac: '#1d6b48', gl: '#69f09a', text: '+1 charm point and +0.55 ultimate charge. Common drop from basic infected.' },
  { kind: 'charm_red', title: 'RED CHARM', badge: 'CHARM', ac: '#7a2630', gl: '#ff6870', text: '+2 charm points and +1.1 ultimate charge. Drops from Spitters, Brutes and Screamers.' },
  { kind: 'charm_gold', title: 'GOLDEN CHARM', badge: 'CHARM', ac: '#7a5416', gl: '#ffd45a', text: '+4 charm points and +2.2 ultimate charge. Drops from Elites, Elite Hunters and every boss.' },
  { kind: 'head', title: 'ZOMBIE HEAD', badge: 'RESEARCH', ac: '#3c6e2c', gl: '#a8ff7a', text: 'Research currency. Spend heads in SHOP → RESEARCH to raise weapon phases. Elites, Hunters and bosses drop far more heads.' },
];

/** Compact stat cells shown on every weapon card in the shop and loadout (scaled by the weapon's phase). */
const weaponStatCells = (def: WeaponDef, phase = 1): { label: string; value: string }[] => {
  const pm = phaseMult(phase);
  if (def.slot === 'primary' || def.slot === 'secondary') {
    const projectiles = def.projectiles ?? 1;
    return [
      { label: 'DMG', value: `${Math.round(def.damage * pm.damage)}${projectiles > 1 ? `×${projectiles}` : ''}` },
      { label: 'RATE', value: `${(def.fireRate * pm.fireRate).toFixed(1)}/s${def.burst ? ` · ${def.burst}-RD` : ''}` },
      { label: 'MAG', value: `${Math.max(1, Math.round((def.mag ?? 0) * pm.mag))}` },
      { label: 'RESERVE', value: `${Math.max(0, Math.round((def.reserve ?? 0) * pm.reserve))}` },
      { label: 'RANGE', value: `${Math.round(def.range)}` },
      { label: 'RELOAD', value: `${((def.reloadTime ?? 0) * pm.reload).toFixed(2)}s` },
    ];
  }
  if (def.slot === 'melee') {
    return [
      { label: 'DMG', value: `${Math.round(def.damage * pm.damage)}` },
      { label: 'REACH', value: `${def.reach ?? 90}` },
      { label: 'ARC', value: `${def.arc ?? 110}°` },
      { label: 'SWING', value: `${((def.cooldown ?? 0.5) * pm.reload).toFixed(2)}s` },
      { label: 'SWINGS', value: `${(def.charges ?? 8) + pm.chargeBonus}` },
      { label: 'RECHARGE', value: `${def.chargeRegen ?? 3.4}s` },
    ];
  }
  const power = Math.round(def.damage * pm.damage);
  const charges = (def.charges ?? 2) + pm.chargeBonus;
  if (def.utilityKind === 'molotov') {
    return [
      { label: 'BURN DMG', value: `${power}/s` },
      { label: 'BURN TIME', value: '5s' },
      { label: 'POOL RADIUS', value: '112' },
      { label: 'CHARGES', value: `${charges}` },
      { label: 'RANGE', value: `${def.range ?? 400}` },
      { label: 'DELAY', value: `${(def.useCooldown ?? 1).toFixed(1)}s` },
    ];
  }
  if (def.utilityKind === 'shock_mine') {
    return [
      { label: 'BLAST DMG', value: `${power}` },
      { label: 'BLAST RADIUS', value: '196' },
      { label: 'STUN', value: '2.2s' },
      { label: 'CHARGES', value: `${charges}` },
      { label: 'RANGE', value: `${def.range ?? 360}` },
      { label: 'DELAY', value: `${(def.useCooldown ?? 1).toFixed(1)}s` },
    ];
  }
  if (def.utilityKind === 'grenade') {
    return [
      { label: 'BLAST DMG', value: `${power}` },
      { label: 'BLAST RADIUS', value: '150' },
      { label: 'CHARGES', value: `${charges}` },
      { label: 'RANGE', value: `${def.range ?? 420}` },
      { label: 'DELAY', value: `${(def.useCooldown ?? 1).toFixed(1)}s` },
    ];
  }
  if (def.utilityKind === 'drone') {
    return [
      { label: 'SHOT DMG', value: `${power}` },
      { label: 'FIRE RATE', value: `${def.fireRate}/s` },
      { label: 'DURATION', value: '16s' },
      { label: 'RANGE', value: `${def.range}` },
      { label: 'CHARGES', value: `${charges}` },
      { label: 'DELAY', value: `${(def.useCooldown ?? 1).toFixed(1)}s` },
    ];
  }
  return [
    { label: 'HEAL', value: `${power} HP` },
    { label: 'CHARGES', value: `${charges}` },
    { label: 'RANGE', value: 'SELF' },
    { label: 'DELAY', value: `${(def.useCooldown ?? 1).toFixed(1)}s` },
  ];
};

const weaponStatsHtml = (def: WeaponDef, phase = 1): string =>
  `<div class="w-stats">${weaponStatCells(def, phase).map((c) => `<span><small>${c.label}</small><b>${escapeHtml(c.value)}</b></span>`).join('')}</div>`;

const statBars = (def: WeaponDef, phase = 1): { label: string; pct: number; value: string }[] => {
  const pm = phaseMult(phase);
  if (def.slot === 'primary' || def.slot === 'secondary') {
    const damage = def.damage * pm.damage;
    const fireRate = def.fireRate * pm.fireRate;
    const mag = Math.max(1, Math.round((def.mag ?? 0) * pm.mag));
    const reserve = Math.max(0, Math.round((def.reserve ?? 0) * pm.reserve));
    const reload = (def.reloadTime ?? 0) * pm.reload;
    return [
      { label: 'DAMAGE', pct: clamp((damage * (def.projectiles ?? 1)) / 170, 0.06, 1), value: `${Math.round(damage)}${(def.projectiles ?? 1) > 1 ? ` × ${def.projectiles}` : ''}` },
      { label: 'FIRE RATE', pct: clamp(fireRate / (def.burst ? 4 : 18), 0.06, 1), value: `${fireRate.toFixed(1)}/s${def.burst ? ` · ${def.burst}-RD BURST` : ''}` },
      { label: 'MAGAZINE', pct: clamp(mag / 100, 0.05, 1), value: `${mag} rounds` },
      { label: 'RESERVE', pct: clamp(reserve / 300, 0.05, 1), value: `${reserve} rounds` },
      { label: 'RANGE', pct: clamp(def.range / 1100, 0.05, 1), value: `${Math.round(def.range)}` },
      { label: 'RELOAD SPEED', pct: clamp(1 - reload / 4, 0.05, 1), value: `${reload.toFixed(2)}s` },
      { label: 'CONTROL', pct: clamp(1 - (def.spread ?? 0) / 14, 0.08, 1), value: `${(def.spread ?? 0).toFixed(1)}° spread` },
    ];
  }
  if (def.slot === 'melee') {
    const damage = def.damage * pm.damage;
    const cooldown = (def.cooldown ?? 0.5) * pm.reload;
    const charges = (def.charges ?? 8) + pm.chargeBonus;
    return [
      { label: 'DAMAGE', pct: clamp(damage / 180, 0.05, 1), value: `${Math.round(damage)}` },
      { label: 'REACH', pct: clamp((def.reach ?? 90) / 130, 0.05, 1), value: `${def.reach}` },
      { label: 'ARC', pct: clamp((def.arc ?? 110) / 170, 0.05, 1), value: `${def.arc}°` },
      { label: 'SWING SPEED', pct: clamp(1 / Math.max(0.05, cooldown) / 2.2, 0.08, 1), value: `${cooldown.toFixed(2)}s` },
      { label: 'CHARGES', pct: clamp(charges / 12, 0.05, 1), value: `${charges} swings` },
      { label: 'RECHARGE', pct: clamp(1 - (def.chargeRegen ?? 3.4) / 6 + 0.25, 0.08, 1), value: `1 charge / ${def.chargeRegen}s` },
      { label: 'STAGGER', pct: clamp(def.knockback / 260, 0.05, 1), value: `${def.knockback}` },
    ];
  }
  const power = def.damage * pm.damage;
  const charges = (def.charges ?? 2) + pm.chargeBonus;
  const blast = def.utilityKind === 'grenade' ? 150 : def.utilityKind === 'shock_mine' ? 196 : 0;
  const powerLabel = blast ? 'BLAST DMG' : def.utilityKind === 'molotov' ? 'BURN DMG / TICK' : def.utilityKind === 'medkit' ? 'HEAL' : 'DRONE SHOT DMG';
  const powerValue = def.utilityKind === 'molotov' ? `${Math.round(power)}/s` : def.utilityKind === 'medkit' ? `${Math.round(power)} HP` : blast ? `${Math.round(power)} blast` : `${Math.round(power)}`;
  return [
    { label: powerLabel, pct: clamp(power / 150, 0.08, 1), value: powerValue },
    ...(blast ? [{ label: 'BLAST RADIUS', pct: clamp(blast / 240, 0.08, 1), value: `${blast} px` }] : []),
    { label: 'CHARGES', pct: clamp(charges / 5, 0.08, 1), value: `${charges} per run` },
    { label: 'THROW RANGE', pct: clamp((def.range || 60) / 440, 0.08, 1), value: def.range ? `${def.range}` : 'Self' },
    { label: 'USE DELAY', pct: clamp(1 - (def.useCooldown ?? 1) / 2, 0.08, 1), value: `${(def.useCooldown ?? 1).toFixed(1)}s` },
  ];
};

const mechanicsFor = (def: WeaponDef, key: (a: BindAction) => string): string[] => {
  const out: string[] = [];
  if (def.slot === 'primary' || def.slot === 'secondary') {
    out.push(def.slot === 'primary' ? `Slot 1. Press ${key('slotPrimary')}, scroll the mouse wheel or tap its slot card to select it (${key('swap')} swaps guns). Auto-fires at the nearest infected. LMB focuses the threat nearest the cursor.` : `Slot 2. Press ${key('slotSecondary')}, scroll the mouse wheel or tap its slot card to select it (${key('swap')} swaps guns). Fires at the nearest infected. Backs you up when the primary is out of ammo.`);
    out.push(`Reloading locks the trigger: you cannot shoot while reloading. Switching weapons mid-reload cancels the reload.`);
    out.push(`Projectile: ${def.projectileKind ?? 'bullet'} · Spread ${def.spread}° · Velocity ${def.projectileSpeed} · Range ${def.range}`);
    if (def.projectiles && def.projectiles > 1) out.push(`${def.projectiles} projectiles per shot`);
    if (def.pierce) out.push(`Pierces ${def.pierce} target${def.pierce > 1 ? 's' : ''}`);
    if (def.chain) out.push(`Chains to ${def.chain} nearby target${def.chain > 1 ? 's' : ''} on hit`);
    if (def.burst && def.burst > 1) out.push(`${def.burst}-round burst · ${def.burstDelay}s between rounds`);
    if (def.movePenalty && def.movePenalty < 1) out.push(`Movement slowed to ${Math.round(def.movePenalty * 100)}% while firing`);
  } else if (def.slot === 'melee') {
    out.push(`Slot 3. Press ${key('slotMelee')} to make melee your active trigger, or ${key('melee')} to swing once. Swings at the nearest infected in reach, or toward the cursor. Closest target-first.`);
    out.push(`${def.arc}° arc · ${def.reach} reach · ${def.charges} swings · regenerates 1 swing every ${def.chargeRegen}s`);
    out.push('Melee weapons use swings, not ammo. Melee kills refund 1 swing. When empty you must wait to recharge.');
    if (def.meleeEffect === 'bleed') out.push(`Applies bleed: ${def.bleedDps} damage/s for ${def.bleedTime}s`);
    if (def.meleeEffect === 'stun') out.push(`Stuns targets for ${def.stunTime}s (bosses resist)`);
  } else {
    if (def.utilityKind === 'grenade') out.push(`Press ${key('utility')} or RMB to throw at the cursor. BLAST: 150 damage in a 150 radius (60% at the edge) after a short fuse, plus heavy knockback.`);
    if (def.utilityKind === 'molotov') out.push(`Press ${key('utility')} or RMB. Burning pool for 5s in a 112 radius: 26 burn damage/s and sets infected alight.`);
    if (def.utilityKind === 'medkit') out.push(`Press ${key('utility')}. Instantly restores 45 health (scaled by healing and regeneration upgrades). Cannot be used at full health.`);
    if (def.utilityKind === 'shock_mine') out.push(`Press ${key('utility')} or RMB to place. BLAST: 60 damage in a 196 radius, 2.2s stun and a slowing field when infected approach.`);
    if (def.utilityKind === 'drone') out.push(`Press ${key('utility')}. Deploys a Watcher Drone for 16s that orbits you, paints targets with a lock-on beam and fires (26 damage at 4.2 shots/s, 520 range).`);
    out.push(`Slot 4. Charges: ${def.charges} · Use delay ${def.useCooldown}s · Refill with utility charges from ammo boxes or a Full Resupply in the shop`);
  }
  return out;
};

export class UI {
  game: Game;
  overlay: HTMLElement;
  hud: HTMLElement;
  toastLayer: HTMLElement;
  private $: Record<string, HTMLElement> = {};
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private minimapTimer = 0;
  private lastDistrict = '';
  private loadoutTab: SlotKey | 'charm' | 'avatar' = 'primary';
  private codexTab: CodexTab = 'enemies';
  private shopCategory: ShopCategory = 'primary';
  private shopInRun = false;
  private resetConfirm = false;
  /** Settings → Keybinds: the action waiting for a new key press, if any. */
  private capturingBind: BindAction | null = null;
  private bindNotice = '';
  private announceTimer: number | null = null;
  private weatherAlertTimer: number | null = null;
  private bannerUntil = 0;
  private bossSegKey = '';
  private cache: Record<string, string> = {};
  private iconCache: Record<string, string> = {};
  private tutorial: TutorialInfo | null = null;
  private minimapImage: HTMLCanvasElement | null = null;
  // Guided HUD tour state
  private tourActive = false;
  private tourSpots: TourSpot[] = [];
  private tourIndex = 0;
  private tourReadyAt = 0;
  private tourStep = 0;
  private tourTotal = 0;
  private tourLayoutTick = 0;
  private tourEl: HTMLElement | null = null;
  private tourSpotEl: HTMLElement | null = null;
  private tourCalloutEl: HTMLElement | null = null;

  constructor(game: Game) {
    this.game = game;
    this.overlay = document.getElementById('overlay')!;
    this.hud = document.getElementById('hud')!;
    this.toastLayer = document.getElementById('toast-layer')!;
    document.getElementById('app')!.appendChild(this.toastLayer);
    hydrateIcons(document);
    const ids = [
      'hud-hp-fill', 'hud-hp-text', 'hud-weather-icon', 'hud-weather-label', 'hud-weather-blurb', 'hud-adrenaline', 'hud-regen', 'danger-root', 'danger-label',
      'danger-fill', 'danger-pct', 'boss-wrap', 'boss-title-tag', 'boss-phase', 'boss-name', 'boss-fill', 'boss-segs', 'boss-ability', 'boss-intro-bars',
      'hud-timer', 'hud-coins', 'hud-heads', 'hud-kills', 'btn-shop', 'btn-pause', 'hud-next-boss', 'charm-row', 'charm-text', 'charm-level', 'charm-fill',
      'slot-chips', 'wc-icon', 'wc-slot', 'wc-name', 'wc-tags', 'wc-mag', 'wc-reserve', 'wc-reload', 'wc-reload-fill', 'wc-reload-text',
      'minimap', 'minimap-district', 'hud-br', 'tutorial-panel', 'tut-step', 'tut-title', 'tut-text', 'tut-hint', 'tut-dots', 'tut-skip',
      'announce', 'announce-kicker', 'announce-title', 'announce-sub',
      'weather-alert', 'wa-icon', 'wa-kicker', 'wa-title', 'wa-sub',
      'killstreak', 'ks-count', 'ks-fill', 'ks-timer', 'ult-panel', 'ult-fill', 'ult-pct', 'ult-name', 'ult-state', 'ult-btn', 'hud-hardcore', 'wc-mode',
    ];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) this.$[id] = el;
    }
    const mm = this.$['minimap'] as HTMLCanvasElement | undefined;
    if (mm) this.minimapCtx = mm.getContext('2d');
    this.buildMinimapBase();

    this.$['btn-shop']?.addEventListener('click', () => this.game.openShopInRun());
    this.$['btn-pause']?.addEventListener('click', () => this.game.pauseGame());
    this.$['tut-skip']?.addEventListener('click', () => this.game.skipTutorial());
    this.$['ult-btn']?.addEventListener('click', () => this.game.useUltimate());
    // Tapping / clicking a weapon slot card selects that slot directly (mobile-friendly weapon pick).
    this.$['slot-chips']?.addEventListener('click', (e) => {
      const chip = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-slot]');
      const slot = chip?.dataset.slot as SlotKey | undefined;
      if (!slot || this.game.state !== 'playing') return;
      this.game.audio.unlock();
      this.game.selectEquipSlot(slot);
    });

    // Keybind capture listens on the window in the capture phase so the game never sees the captured key.
    window.addEventListener('keydown', (e) => this.onBindCaptureKey(e), true);
    this.syncKeybindHints();
    this.overlay.addEventListener('click', (e) => this.onOverlayClick(e));
    this.overlay.addEventListener('input', (e) => this.onOverlayInput(e));
    this.overlay.addEventListener('change', (e) => this.onOverlayChange(e));
  }

  /** Keep the static HUD button key hints (SHOP, ULT) in sync with the current keybinds. */
  syncKeybindHints() {
    const shopK = this.$['btn-shop']?.querySelector('kbd');
    if (shopK) shopK.textContent = keyLabel(this.game.input.bind('shop'));
    const ultK = this.$['ult-btn']?.querySelector('kbd');
    if (ultK) ultK.textContent = keyLabel(this.game.input.bind('ultimate'));
    const hint = document.querySelector<HTMLElement>('.hud-hint.kb-only');
    if (hint) {
      const k = (a: BindAction) => `<span>${escapeHtml(keyLabel(this.game.input.bind(a)))}</span>`;
      hint.innerHTML = `${k('slotPrimary')}–${k('slotUtility')} SELECT <i></i> <span>WHEEL</span> CYCLE <i></i> ${k('melee')} MELEE <i></i> ${k('utility')} UTILITY <i></i> ${k('cycleSlot')} TRIGGER <i></i> ${k('reload')} RELOAD <i></i> ${k('ultimate')} ULT <i></i> ${k('autoFire')} AUTO-FIRE`;
    }
  }

  // ─────────────── overlay basics ───────────────

  private setOverlay(html: string, screen: string) {
    this.overlay.innerHTML = html;
    this.overlay.classList.add('active');
    this.overlay.dataset.screen = screen;
    hydrateIcons(this.overlay);
    this.cache = {};
  }

  hideOverlay() {
    this.overlay.innerHTML = '';
    this.overlay.classList.remove('active');
    this.overlay.dataset.screen = '';
  }

  applySettings() {
    this.hud.style.setProperty('--hud-minimap-display', this.game.profile.settings.showMinimap ? 'block' : 'none');
    if (this.$['hud-br']) this.$['hud-br'].style.display = this.game.profile.settings.showMinimap ? '' : 'none';
    // If settings is open, sync controls without rebuilding the DOM.
    const s = this.game.profile.settings;
    document.documentElement.dataset.graphics = s.graphics;
    document.documentElement.dataset.compact = s.compactHud ? 'true' : 'false';
    this.overlay.querySelectorAll<HTMLElement>('[data-setting-graphics]').forEach((el) => {
      const active = el.dataset.settingGraphics === s.graphics;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', String(active));
    });
    this.overlay.querySelectorAll<HTMLElement>('[data-setting-touch]').forEach((el) => {
      const active = el.dataset.settingTouch === s.touchControls;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', String(active));
    });
    this.overlay.querySelectorAll<HTMLInputElement>('[data-setting-range]').forEach((el) => {
      const key = el.dataset.settingRange as keyof typeof s;
      const v = Math.round(Number(s[key]) * 100);
      if (Number(el.value) !== v) el.value = String(v);
      const out = el.parentElement?.querySelector<HTMLElement>('.range-val');
      if (out) out.textContent = `${v}%`;
    });
    this.overlay.querySelectorAll<HTMLInputElement>('[data-setting-toggle]').forEach((el) => {
      const key = el.dataset.settingToggle as keyof typeof s;
      el.checked = Boolean(s[key]);
    });
  }

  // ─────────────── title screen ───────────────

  showTitle() {
    const p = this.game.profile;
    const st = p.stats;
    this.resetConfirm = false;
    this.setOverlay(
      `<div class="screen title-screen">
        <div class="title-top">
          <span class="title-topline"><span class="live-dot"></span> FALLEN CITY QUARANTINE</span>
          <button class="title-settings" type="button" data-action="title-settings">${icon('settings')} SETTINGS</button>
        </div>
        <div class="title-center">
          <span class="title-kicker">TOP-DOWN SURVIVAL SHOOTER</span>
          <h1 class="title-logo">MAL<span>FORM</span></h1>
          <div class="title-sub"><i></i><b>THE FALLEN CITY</b><i></i></div>
          <p class="title-tag">You are the last survivor. Kill as many infected as you can to save humanity.</p>
          <button class="title-start" type="button" data-action="title-start">
            <span class="ts-play">${icon('play')}</span>
            <span class="ts-copy"><b>TAP TO START</b><small>OR PRESS ENTER</small></span>
            <span class="ts-arrow">${icon('arrow')}</span>
          </button>
          <div class="title-feats">
            <span>8 INFECTED TYPES</span><i></i><span>8 BOSSES</span><i></i><span>8 ULTIMATES</span><i></i><span>HARDCORE MODE</span>
          </div>
        </div>
        <div class="title-foot">
          <div class="title-records">
            <div><span>BEST SURVIVAL</span><b>${st.bestTime > 0 ? formatTime(st.bestTime) : '--:--'}</b></div>
            <div><span>BANK</span><b class="gold">${icon('coin')} ${fmt(p.coins)}</b></div>
            <div><span>ELIMINATIONS</span><b>${fmt(st.totalKills)}</b></div>
            <div><span>BOSSES SLAIN</span><b>${fmt(st.bossesDefeated)}</b></div>
          </div>
          <div class="title-ver">BUILD 1.3.6 <i></i> KEYBOARD · MOUSE · TOUCH <i></i> ${this.game.touch?.isTouchDevice ? 'TOUCH CONTROLS READY' : 'LOCAL PROFILE SAVED'}</div>
        </div>
      </div>`,
      'title',
    );
  }

  // ─────────────── main menu ───────────────

  showMenu() {
    const p = this.game.profile;
    const st = p.stats;
    this.resetConfirm = false;
    const newSurvivor = !p.tutorialComplete;
    const saved = savedRunInfo();
    const dailyReady = dailyAvailable(p);
    const streakNext = nextStreakDay(p);
    const dailyReward = dailyRewardFor(streakNext);
    const contracts = p.contracts ?? [];
    const dailyHtml = `<div class="daily-panel">
      <div class="daily-head"><span class="eyebrow">DAILY OPS</span><b>STREAK ${p.dailyStreak} DAY${p.dailyStreak === 1 ? '' : 'S'}</b></div>
      <div class="daily-drop ${dailyReady ? 'ready' : 'done'}">
        <div class="dd-copy"><b>${dailyReady ? `DAY ${streakNext} DAILY DROP` : 'DAILY DROP CLAIMED'}</b><span>${dailyReady ? `+${fmt(dailyReward)} coins · claim it today to grow the streak` : 'Come back tomorrow for a bigger drop'}</span></div>
        ${dailyReady ? `<button class="btn sm primary" type="button" data-action="claim-daily">${icon('coin')} CLAIM</button>` : `<span class="daily-check">${icon('check')} TODAY</span>`}
      </div>
      <div class="daily-contracts">
        ${contracts.map((c, i) => {
          const meta = CONTRACT_META[c.id];
          const done = c.progress >= c.goal;
          const pct = Math.min(100, Math.round((c.progress / Math.max(1, c.goal)) * 100));
          return `<div class="daily-contract ${c.claimed ? 'claimed' : done ? 'done' : ''}">
            <div class="dc-ico">${icon(meta.icon)}</div>
            <div class="dc-copy"><b>${meta.title}</b><span>${meta.label} · ${fmt(c.progress)} / ${fmt(c.goal)}</span><div class="dc-bar"><i style="width:${pct}%"></i></div></div>
            ${c.claimed ? `<span class="daily-check">${icon('check')} PAID</span>` : done ? `<button class="btn sm primary" type="button" data-action="claim-contract" data-index="${i}">+${fmt(c.reward)} ${icon('coin')}</button>` : `<span class="dc-reward">+${fmt(c.reward)} ${icon('coin')}</span>`}
          </div>`;
        }).join('')}
      </div>
    </div>`;
    this.setOverlay(
      `<div class="screen menu-screen">
        <div class="menu-left${saved ? ' has-save' : ''}">
          <div class="menu-topline"><span class="live-dot"></span> <b>FALLEN CITY QUARANTINE</b> <i class="mt-extra"></i> <span class="mt-extra">SIGNAL WEAK</span> <i class="mt-extra"></i> <span class="mt-extra">LAST SURVIVOR: ${escapeHtml(resolveAvatar(p).codename)}</span></div>
          <div class="brand-block">
            <div class="brand-slash"></div>
            <div class="brand-kicker">TOP-DOWN SURVIVAL SHOOTER</div>
            <h1 class="brand">MAL<span>FORM</span></h1>
            <div class="brand-sub"><b>THE FALLEN CITY</b><i></i>WORLD 01</div>
            <p class="brand-tag">You are the last survivor. Kill as many infected as you can to save humanity.</p>
          </div>
          ${newSurvivor ? `<div class="menu-newbie"><i>${icon('info')}</i><span><b>NEW SURVIVOR</b> — THE TUTORIAL IS OPTIONAL. IT EXPLAINS CONTROLS, INFECTED, POWERUPS, THE SHOP, THE RESEARCH SCIENTIST, WEAPON PHASES, EVERY HUD PANEL, KILLSTREAKS AND ULTIMATES.</span></div>` : ''}
          <nav class="menu-nav">
            ${saved ? `<button class="menu-btn primary" type="button" data-action="continue-run">
              <span class="mb-ico">${icon('play')}</span>
              <span class="mb-copy"><b>CONTINUE RUN</b><small>${formatTime(saved.time)} · ${fmt(saved.kills)} KILLS · CHARM LV ${saved.level + 1} · ${Math.round((saved.health / saved.maxHealth) * 100)}% HEALTH</small></span>
              <span class="mb-arrow">${icon('arrow')}</span>
            </button>
            <button class="menu-btn menu-continue-new" type="button" data-action="play">
              <span class="mb-ico">${icon('reload')}</span>
              <span class="mb-copy"><b>NEW RUN</b><small>START FRESH — REPLACES THE SAVED RUN</small></span>
            </button>
            <div class="menu-save-note">${icon('info')} Runs autosave every few seconds and when you leave. CONTINUE RUN restores health, position, upgrades, enemies and drops.</div>` : `<button class="menu-btn primary" type="button" data-action="play">
              <span class="mb-ico">${icon('play')}</span>
              <span class="mb-copy"><b>PLAY</b><small>DEPLOY INTO THE FALLEN CITY</small></span>
              <span class="mb-arrow">${icon('arrow')}</span>
            </button>`}
            <div class="menu-grid">
              <button class="menu-btn menu-wide" type="button" data-action="tutorial"><span class="mb-ico">${icon('crosshair')}</span><span class="mb-copy"><b>TUTORIAL</b><small>${newSurvivor ? 'OPTIONAL BOOT CAMP — LEARN THE CONTROLS' : 'REPLAY THE TRAINING SIMULATION'}</small></span></button>
              <button class="menu-btn" type="button" data-action="loadout"><span class="mb-ico">${icon('loadout')}</span><span class="mb-copy"><b>LOADOUT</b><small>WEAPONS · CHARMS · AVATARS</small></span></button>
              <button class="menu-btn" type="button" data-action="shop"><span class="mb-ico">${icon('shop')}</span><span class="mb-copy"><b>SHOP</b><small>ARMORY · RESEARCH</small></span></button>
              <button class="menu-btn" type="button" data-action="codex"><span class="mb-ico">${icon('research')}</span><span class="mb-copy"><b>CODEX</b><small>ENEMIES · POWERUPS · WEAPONS</small></span></button>
              <button class="menu-btn" type="button" data-action="stats"><span class="mb-ico">${icon('stats')}</span><span class="mb-copy"><b>STATISTICS</b><small>SURVIVOR RECORD</small></span></button>
              <button class="menu-btn" type="button" data-action="settings"><span class="mb-ico">${icon('settings')}</span><span class="mb-copy"><b>SETTINGS</b><small>AUDIO · VIDEO · TUTORIAL</small></span></button>
            </div>
          </nav>
          <div class="menu-daily-mobile">${dailyHtml}</div>
          <div class="menu-foot">
            <div class="profile-strip">
              <div><span>BANK</span><b class="gold">${icon('coin')} ${fmt(p.coins)}</b></div>
              <div><span>BEST SURVIVAL</span><b>${st.bestTime > 0 ? formatTime(st.bestTime) : '--:--'}</b></div>
              <div><span>ELIMINATIONS</span><b>${fmt(st.totalKills)}</b></div>
              <div><span>BOSSES SLAIN</span><b>${fmt(st.bossesDefeated)}</b></div>
            </div>
            <div class="menu-note">AUTO-AIM COMBAT <i></i> LIMITED AMMUNITION <i></i> 8 ENEMY TYPES <i></i> 8 BOSSES <i></i> 8 ULTIMATES <i></i> HARDCORE MODE <i></i> KEYBOARD + TOUCH</div>
          </div>
        </div>
        <div class="menu-right">
          <div class="menu-daily-desktop">${dailyHtml}</div>
          <div class="menu-chips">
            <div class="menu-chip"><i>${icon('crosshair')}</i><div><b>NEAREST THREAT FIRST</b><span>Auto-aim &amp; auto-fire. Hold LMB to focus the target nearest your cursor. Press 1–4, use the mouse wheel, or tap a slot card to pick a weapon. X swaps guns.</span></div></div>
            <div class="menu-chip"><i>${icon('weatherStorm')}</i><div><b>LIVING WEATHER</b><span>Rain-slick streets, lightning storms, rolling fog and overcast nights.</span></div></div>
            <div class="menu-chip"><i>${icon('skull')}</i><div><b>EIGHT UNIQUE BOSSES</b><span>Colossus, Stalker, Broodmother, Abomination, Reaper, Siren, Warden and The Origin.</span></div></div>
          </div>
          <div class="menu-version">MALFORM <i></i> BUILD 1.3.6 <i></i> LOCAL PROFILE SAVED</div>
        </div>
      </div>`,
      'menu',
    );
  }

  // ─────────────── loadout ───────────────

  showLoadout() {
    const p = this.game.profile;
    const tab = this.loadoutTab;
    const equipped = p.loadout;
    const charm = CHARMS[p.equippedCharm] ?? CHARMS.none ?? CHARM_LIST[0];
    const tabsHtml = (['primary', 'secondary', 'melee', 'utility'] as SlotKey[]).map((slot) => {
      const cur = WEAPONS[equipped[slot]];
      const key = slot === 'primary' ? '1' : slot === 'secondary' ? '2' : slot === 'melee' ? '3' : '4';
      return `<button class="ld-tab ${slot === tab ? 'active' : ''}" type="button" data-action="loadout-tab" data-slot="${slot}">
        <span class="ld-tab-ico">${icon(cur.icon)}</span>
        <span class="ld-tab-copy"><small>${SLOT_LABELS[slot]}</small><b>${escapeHtml(cur.name)}</b></span>
        <kbd>${key}</kbd>
      </button>`;
    }).join('') + `<button class="ld-tab ld-tab-charm ${tab === 'charm' ? 'active' : ''}" type="button" data-action="loadout-tab" data-slot="charm">
        <span class="ld-tab-ico">${icon(charm.icon)}</span>
        <span class="ld-tab-copy"><small>GUN CHARM</small><b>${escapeHtml(charm.name)}</b></span>
      </button><button class="ld-tab ld-tab-avatar ${tab === 'avatar' ? 'active' : ''}" type="button" data-action="loadout-tab" data-slot="avatar">
        <span class="ld-tab-ico">${icon('loadout')}</span>
        <span class="ld-tab-copy"><small>SURVIVOR AVATAR</small><b>${escapeHtml(resolveAvatar(p).name)}${p.avatarColors ? ' · CUSTOM' : ''}</b></span>
      </button>`;
    if (tab === 'charm') {
      this.setOverlay(this.charmLoadoutHtml(p, tabsHtml, charm), 'loadout');
      return;
    }
    if (tab === 'avatar') {
      this.setOverlay(this.avatarLoadoutHtml(p, tabsHtml), 'loadout');
      return;
    }
    const list = sortWeaponsByRarity(WEAPON_LIST.filter((w) => w.slot === tab && !w.tutorialOnly));
    const selectedId = p.loadout[tab];
    const selected = WEAPONS[selectedId] ?? list[0];
    const selectedOwned = p.unlockedWeapons.includes(selected.id);
    const selectedPhase = weaponPhase(p, selected.id);
    const cardsHtml = list.map((w) => {
      const owned = p.unlockedWeapons.includes(w.id);
      const isEq = equipped[tab] === w.id;
      const rc = weaponRarityColor(w.rarity);
      const phase = weaponPhase(p, w.id);
      return `<article class="ld-card ${isEq ? 'equipped' : ''} ${owned ? '' : 'locked'}" style="--rc:${rc}">
        <div class="ld-card-top">
          <span class="ld-rarity" style="color:${rc}">${w.rarity.toUpperCase()}</span>
          ${isEq ? '<span class="ld-eq-tag">EQUIPPED</span>' : owned ? `<span class="ld-owned-tag">PHASE ${phase} / ${WEAPON_PHASE_MAX}</span>` : `<span class="ld-price">${icon('coin')} ${fmt(w.price)}</span>`}
        </div>
        <div class="ld-card-icon">${icon(w.icon)}</div>
        <div class="ld-card-name">${escapeHtml(w.name)}</div>
        <div class="ld-card-code">${escapeHtml(w.codename)}</div>
        <p class="ld-card-tag">${escapeHtml(w.tagline)}</p>
        ${weaponStatsHtml(w, phase)}
        ${!owned && w.requires ? `<div class="ld-card-req">${icon('lock')} ${escapeHtml(requirementProgressText(w, p.unlockedWeapons, p.weaponPhases ?? {}))}</div>` : ''}
        ${owned
          ? `<button class="btn sm ${isEq ? 'ghost' : 'primary'}" type="button" data-action="equip" data-slot="${tab}" data-id="${w.id}" ${isEq ? 'disabled' : ''}>${isEq ? 'EQUIPPED' : 'EQUIP'}</button>`
          : `<button class="btn sm ghost" type="button" data-action="goto-shop" data-cat="${tab}">${icon('shop')} UNLOCK IN SHOP</button>`}
      </article>`;
    }).join('');
    const bars = statBars(selected, selectedPhase).map((b) => `<div class="stat-bar"><div class="sb-head"><span>${b.label}</span><b>${b.value}</b></div><div class="sb-track"><i style="width:${Math.round(b.pct * 100)}%"></i></div></div>`).join('');
    const mechList = mechanicsFor(selected, (a) => keyLabel(this.game.input.bind(a)));
    if (selectedOwned) mechList.push(`${phaseLabel(selectedPhase)}. Raise weapon phases at the Research Scientist in the Shop with coins and zombie heads.`);
    const mech = mechList.map((m) => `<li>${escapeHtml(m)}</li>`).join('');
    const rc = weaponRarityColor(selected.rarity);
    this.setOverlay(
      `<div class="screen pane-screen">
        <header class="pane-head">
          <div><span class="eyebrow">ARMORY // PREPARE FOR DEPLOYMENT</span><h2>LOADOUT</h2></div>
          <div class="pane-meta"><span class="bank-chip">${icon('coin')} <b>${fmt(p.coins)}</b> BANK</span><button class="btn ghost" type="button" data-action="back">${icon('close')} BACK <kbd>ESC</kbd></button></div>
        </header>
        <div class="ld-tabs">${tabsHtml}</div>
        <div class="ld-body">
          <aside class="ld-detail" style="--rc:${rc}">
            <div class="ld-detail-art">
              <div class="ld-detail-rays"></div>
              <div class="ld-detail-ico">${icon(selected.icon)}</div>
              <span class="ld-detail-rarity" style="color:${rc}">${selected.rarity.toUpperCase()} · ${SLOT_LABELS[tab]}${selectedOwned ? ` · ${phaseLabel(selectedPhase)}` : ''}</span>
            </div>
            <div class="ld-detail-name">${escapeHtml(selected.name)}</div>
            <div class="ld-detail-code">${escapeHtml(selected.codename)}</div>
            <p class="ld-detail-desc">${escapeHtml(selected.description)}</p>
            <div class="ld-stats">${bars}</div>
            <div class="ld-mech"><h4>TACTICAL NOTES</h4><ul>${mech}</ul></div>
          </aside>
          <main class="ld-list-wrap">
            <div class="ld-list-head"><h3>${SLOT_LABELS[tab]} EQUIPMENT</h3><span>${p.unlockedWeapons.filter((id) => WEAPONS[id]?.slot === tab).length} / ${list.length} OWNED</span></div>
            <div class="ld-grid">${cardsHtml}</div>
            <div class="ld-tip"><i>${icon('info')}</i> Cards run from low to high rarity and show each weapon's stats. Locked cards list the weapon and phase they need. Loadout changes apply to your next deployment; weapons bought mid-run are equipped at once.</div>
          </main>
        </div>
      </div>`,
      'loadout',
    );
  }

  // ─────────────── loadout: weapon charms ───────────────

  private charmLoadoutHtml(p: Profile, tabsHtml: string, charm: CharmDef): string {
    const cardsHtml = CHARM_LIST.map((c) => {
      const owned = p.unlockedCharms.includes(c.id);
      const isEq = p.equippedCharm === c.id;
      return `<article class="ld-card charm-card ${isEq ? 'equipped' : ''} ${owned ? '' : 'locked'}" style="--rc:${c.color}">
        <div class="ld-card-top">
          <span class="ld-rarity" style="color:${c.color}">${c.price === 0 ? 'STARTER' : 'CHARM'}</span>
          ${isEq ? '<span class="ld-eq-tag">EQUIPPED</span>' : owned ? '<span class="ld-owned-tag">OWNED</span>' : `<span class="ld-price">${icon('coin')} ${fmt(c.price)}</span>`}
        </div>
        <div class="ld-card-icon charm-card-icon" style="--c1:${c.color};--c2:${c.color2};--cg:${c.glow}"><span class="charm-chain"></span><span class="charm-ico">${icon(c.icon)}</span></div>
        <div class="ld-card-name">${escapeHtml(c.name)}</div>
        <p class="ld-card-tag">${escapeHtml(c.tagline)}</p>
        ${owned
          ? `<button class="btn sm ${isEq ? 'ghost' : 'primary'}" type="button" data-action="equip-charm" data-id="${c.id}" ${isEq ? 'disabled' : ''}>${isEq ? 'EQUIPPED' : 'EQUIP'}</button>`
          : `<button class="btn sm ghost charm-buy" type="button" data-action="buy-charm" data-id="${c.id}">${icon('coin')} UNLOCK · ${fmt(c.price)}</button>`}
      </article>`;
    }).join('');
    return `<div class="screen pane-screen">
        <header class="pane-head">
          <div><span class="eyebrow">ARMORY // PERSONAL TOUCH</span><h2>LOADOUT</h2></div>
          <div class="pane-meta"><span class="bank-chip">${icon('coin')} <b>${fmt(p.coins)}</b> BANK</span><button class="btn ghost" type="button" data-action="back">${icon('close')} BACK <kbd>ESC</kbd></button></div>
        </header>
        <div class="ld-tabs">${tabsHtml}</div>
        <div class="ld-body">
          <aside class="ld-detail charm-detail" style="--rc:${charm.color}">
            <div class="ld-detail-art charm-detail-art" style="--c1:${charm.color};--c2:${charm.color2};--cg:${charm.glow}">
              <div class="ld-detail-rays"></div>
              <div class="charm-big" style="--c1:${charm.color};--c2:${charm.color2};--cg:${charm.glow}"><span class="charm-chain"></span><span class="charm-ico">${icon(charm.icon)}</span></div>
              <span class="ld-detail-rarity" style="color:${charm.color}">EQUIPPED CHARM</span>
            </div>
            <div class="ld-detail-name">${escapeHtml(charm.name)}</div>
            <div class="ld-detail-code">HANGS FROM YOUR WEAPON</div>
            <p class="ld-detail-desc">${escapeHtml(charm.tagline)}</p>
            <div class="ld-mech"><h4>HOW IT WORKS</h4><ul>
              <li>Purely cosmetic. It never changes damage, speed or luck.</li>
              <li>It swings from your gun as you move and kicks when you fire.</li>
              <li>Separate from the green, red and gold charm pickups that fill your upgrade bar.</li>
            </ul></div>
          </aside>
          <main class="ld-list-wrap">
            <div class="ld-list-head"><h3>GUN CHARMS</h3><span>${p.unlockedCharms.length} / ${CHARM_LIST.length} OWNED</span></div>
            <div class="ld-grid charm-grid">${cardsHtml}</div>
            <div class="ld-tip"><i>${icon('info')}</i> Gun charms are saved to your profile and appear on every weapon, in every run. Unlock new ones with coins.</div>
          </main>
        </div>
      </div>`;
  }

  private avatarLoadoutHtml(p: Profile, tabsHtml: string): string {
    const current = resolveAvatar(p);
    const cards = AVATAR_LIST.map((a) => {
      const isEq = p.avatar === a.id;
      const custom = isEq && !!p.avatarColors;
      const rc = custom ? current.glow : a.glow;
      const palette = custom ? current : a;
      return `<article class="ld-card avatar-card ${isEq ? 'equipped' : ''}" style="--rc:${rc}">
        <div class="ld-card-top"><span class="ld-rarity" style="color:${palette.glow}">${custom ? 'CUSTOM' : a.codename}</span>${isEq ? '<span class="ld-eq-tag">EQUIPPED</span>' : ''}</div>
        <div class="avatar-preview" style="--suit:${palette.suit};--trim:${palette.trim};--visor:${palette.visor};--scarf:${palette.scarf};--glow:${palette.glow}">
          <span class="av-body"></span><span class="av-head"></span><span class="av-visor"></span><span class="av-scarf"></span>
        </div>
        <div class="ld-card-name">${escapeHtml(a.name)}</div>
        <button class="btn sm ${isEq ? 'ghost' : 'primary'}" type="button" data-action="equip-avatar" data-id="${a.id}" ${isEq ? 'disabled' : ''}>${isEq ? 'EQUIPPED' : 'EQUIP AVATAR'}</button>
      </article>`;
    }).join('');
    const colorFields: { key: keyof AvatarColors; label: string }[] = [
      { key: 'suit', label: 'ARMOR' }, { key: 'trim', label: 'TRIM' }, { key: 'visor', label: 'VISOR' }, { key: 'scarf', label: 'SCARF' },
    ];
    const colorControls = colorFields.map((c) => `<label class="ava-color"><input type="color" data-avatar-color="${c.key}" value="${current[c.key]}" aria-label="${c.label} color"><span>${c.label}</span></label>`).join('');
    return `<div class="screen pane-screen">
        <header class="pane-head">
          <div><span class="eyebrow">ARMORY // SURVIVOR IDENTITY</span><h2>LOADOUT</h2></div>
          <div class="pane-meta"><span class="bank-chip">${icon('coin')} <b>${fmt(p.coins)}</b> BANK</span><button class="btn ghost" type="button" data-action="back">${icon('close')} BACK <kbd>ESC</kbd></button></div>
        </header>
        <div class="ld-tabs">${tabsHtml}</div>
        <div class="ld-body">
          <aside class="ld-detail" style="--rc:${current.glow}">
            <div class="ld-detail-art">
              <div class="ld-detail-rays"></div>
              <div class="avatar-preview avatar-preview-big" style="--suit:${current.suit};--trim:${current.trim};--visor:${current.visor};--scarf:${current.scarf};--glow:${current.glow}">
                <span class="av-body"></span><span class="av-head"></span><span class="av-visor"></span><span class="av-scarf"></span>
              </div>
              <span class="ld-detail-rarity" style="color:${current.glow}">${p.avatarColors ? 'CUSTOM AVATAR' : 'EQUIPPED AVATAR'}</span>
            </div>
            <div class="ld-detail-name">${escapeHtml(current.name)}</div>
            <div class="ld-detail-code">${escapeHtml(current.codename)}</div>
            <p class="ld-detail-desc">Customize the survivor. Pick a preset below, or recolor armor, trim, visor and scarf. Custom colors apply to your survivor in the city and to your marker on the minimap.</p>
            <div class="ava-colors">
              <span class="ava-colors-cap">CUSTOM COLORS ${p.avatarColors ? '· ACTIVE' : '· USING PRESET'}</span>
              <div class="ava-color-grid">${colorControls}</div>
              <button class="btn sm ghost" type="button" data-action="avatar-colors-reset" ${p.avatarColors ? '' : 'disabled'}>${icon('reload')} RESET TO PRESET</button>
            </div>
            <div class="ld-mech"><h4>HOW IT WORKS</h4><ul>
              <li>Pick any preset below and press EQUIP AVATAR.</li>
              <li>Change ARMOR, TRIM, VISOR and SCARF with the color pickers. Changes save at once.</li>
              <li>RESET TO PRESET returns to the selected avatar’s original colors.</li>
              <li>Avatars and colors are cosmetic and never change damage, health or speed.</li>
            </ul></div>
          </aside>
          <main class="ld-list-wrap">
            <div class="ld-list-head"><h3>SURVIVOR AVATARS</h3><span>${AVATAR_LIST.length} PRESETS · CUSTOM COLORS</span></div>
            <div class="ld-grid avatar-grid">${cards}</div>
            <div class="ld-tip"><i>${icon('info')}</i> Your avatar and custom colors are saved to your profile and stay selected between runs.</div>
          </main>
        </div>
      </div>`;
  }

  // ─────────────── shop ───────────────

  showShop(inRun: boolean) {
    this.shopInRun = inRun;
    const g = this.game;
    const p = g.profile;
    const run = inRun ? g.run : null;
    // Training shop: one item only, the Starter Pistol. The survivor must buy it to continue.
    if (run && run.mode === 'tutorial') {
      this.showTrainingShop(inRun);
      return;
    }
    const cats = SHOP_CATEGORIES.filter((c) => inRun || (c.id !== 'supply' && c.id !== 'relics'));
    if (!cats.some((c) => c.id === this.shopCategory)) this.shopCategory = 'primary';
    const activeCat = cats.find((c) => c.id === this.shopCategory) ?? cats[0];
    const catCount = (id: ShopCategory) =>
      id === 'research'
        ? RESEARCH_WEAPONS.filter((w) => p.unlockedWeapons.includes(w.id)).length
        : SHOP_ITEMS.filter((i) => i.category === id).length;
    const catsHtml = cats.map((c) => `<button class="shop-tab ${c.id === activeCat.id ? 'active' : ''}" type="button" data-action="shop-cat" data-cat="${c.id}">
        <span class="st-ico">${icon(c.icon)}</span><span class="st-copy"><b>${c.label}</b><small>${c.blurb}</small></span><em>${catCount(c.id)}</em>
      </button>`).join('');
    const oddsHtml = (() => {
      if (run && inRun && this.shopCategory !== 'research' && this.shopCategory !== 'training' && this.shopCategory !== 'ultimates' && this.shopCategory !== 'global') {
        const w = rarityWeights(run.modifiers);
        const rows = (Object.keys(RARITIES) as Rarity[]).map((r) => `<div class="odd-row" style="--rc:${RARITIES[r].color}"><span><i></i>${RARITIES[r].label}</span><b>${(w[r] * 100).toFixed(r === 'mythic' ? 2 : 1)}%</b></div>`).join('');
        return `<div class="side-card odds"><h4>RARITY ODDS</h4><p>Base weights tilted by your relics. Nothing is guaranteed.</p>${rows}
          <div class="odd-foot">Rerolls: <b>${run.modifiers.secondChances}</b> · Scanner: <b>${run.modifiers.scanner ? 'ON' : 'OFF'}</b></div></div>`;
      }
      if (this.shopCategory === 'training') {
        return `<div class="side-card odds"><h4>MARKSMAN TRAINING</h4><p>Permanent starting headshot chance. Applies to every future run instantly.</p>
          <div class="big-stat"><b>${Math.round(baseHeadshotChance(p) * 100)}%</b><span>STARTING HEADSHOT CHANCE</span></div>
          <div class="big-stat small"><b>Rank ${p.headshotTraining} / ${TRAINING_MAX_RANK}</b><span>+3% per rank · cap ${Math.round(MAX_HEADSHOT_CHANCE * 100)}%</span></div>
          <p class="fine">Headshot chance and headshot damage multiplier are separate stats. Headshots currently deal ×${(createBaseStats().headshotDamageMult).toFixed(2)} damage.</p></div>`;
      }
      if (this.shopCategory === 'ultimates') {
        const eq = ULTIMATES[p.equippedUltimate as keyof typeof ULTIMATES] ?? ULTIMATE_LIST[0];
        return `<div class="side-card odds"><h4>ULTIMATE SYSTEM</h4><p>Every kill adds 1 to your killstreak (a 6 second chain window). Kills, fast chains, charms, headshots, bosses and revives charge your ultimate bar. Press <b>F</b> (or tap ULT) when it is full.</p>
          <div class="big-stat"><b>${escapeHtml(eq.name)}</b><span>EQUIPPED ULTIMATE · CHARGE ${eq.cost}</span></div>
          <div class="big-stat small"><b>${p.unlockedUltimates.length} / ${ULTIMATE_LIST.length}</b><span>ULTIMATES UNLOCKED</span></div>
          <p class="fine">The Nuke is the rarest ultimate: it wipes every normal infected on the map, deals massive boss damage and needs 500 charge. The Helicopter Gunship makes you invulnerable while you fire from the sky.</p></div>`;
      }
      if (this.shopCategory === 'global') {
        return `<div class="side-card odds"><h4>GLOBAL PROGRESSION</h4><p>Permanent account-wide upgrades. They apply to every run in every mode and never reset. Run-specific relics and supplies still exist in their own tabs.</p>
          <div class="big-stat"><b>${Object.values(p.globalUpgrades ?? {}).reduce((a, b) => a + b, 0)}</b><span>TOTAL GLOBAL RANKS</span></div>
          <p class="fine">Run upgrades (charms) stay run-specific. Global ranks are the long-term power curve.</p></div>`;
      }
      if (this.shopCategory === 'research') {
        return `<div class="side-card odds"><h4>RESEARCH SCIENTIST</h4><p>Doctor Voss converts coins and zombie heads into weapon phases. Every weapon has three phases: Phase 1 is the base form and Phase 3 is the strongest. He only upgrades weapons you own, and higher phases unlock locked weapons in the shop.</p>
          <div class="enemy-legend">
            <div><span style="color:#a8ff7a">Zombie heads</span><b>RARE DROP</b><em>Any infected except Brood Eggs can drop one</em></div>
            <div><span style="color:#ffd15a">Elites / Hunters</span><b>40% / 50%</b><em>Chance to carry a head</em></div>
            <div><span style="color:#ffbe3b">Bosses</span><b>ALWAYS</b><em>One head plus 3–5 in the supply cache</em></div>
          </div>
          <div class="odd-foot">Your heads: <b>${fmt(p.zombieHeads)}</b> · Bank: <b>${fmt(p.coins)}</b> coins</div></div>`;
      }
      return `<div class="side-card odds"><h4>HOW TO EARN COINS &amp; HEADS</h4><p>Every infected drops coins. Elites and bosses drop far more. The first kill of each run pays a ${FIRST_KILL_BONUS} coin bonus. Coins go straight to your bank.</p>
        <div class="enemy-legend">${(['walker', 'runner', 'spitter', 'brute', 'screamer', 'elite'] as const).map((k) => `<div><span style="color:${ENEMY_DEFS[k].color}">${ENEMY_DEFS[k].name}</span><b>${ENEMY_DEFS[k].coinMin}–${ENEMY_DEFS[k].coinMax}</b><em>${ENEMY_DEFS[k].xpLabel}</em></div>`).join('')}</div>
        <p class="fine">Zombie heads drop rarely. Take them to the Research Scientist to raise weapon phases. Weapons unlocked here stay forever.</p></div>`;
    })();
    let mainHtml = '';
    if (activeCat.id === 'research') {
      mainHtml = this.researchHtml(p);
    } else {
      let items = SHOP_ITEMS.filter((i) => i.category === activeCat.id);
      // Ultimate and global tabs run cheapest first; weapon tabs are already sorted by rarity then price.
      if (activeCat.id === 'ultimates') {
        items = items.slice().sort((a, b) => (ULTIMATES[a.ultimateId as keyof typeof ULTIMATES]?.price ?? 0) - (ULTIMATES[b.ultimateId as keyof typeof ULTIMATES]?.price ?? 0));
      }
      if (activeCat.id === 'global') {
        items = items.slice().sort((a, b) => (GLOBAL_BY_ID[a.globalId ?? '']?.baseCost ?? 0) - (GLOBAL_BY_ID[b.globalId ?? '']?.baseCost ?? 0));
      }
      const showLoadout = activeCat.id === 'primary' || activeCat.id === 'secondary' || activeCat.id === 'melee' || activeCat.id === 'utility';
      const strip = showLoadout ? (() => {
        const slots: SlotKey[] = ['primary', 'secondary', 'melee', 'utility'];
        return `<div class="shop-loadout"><span class="sl-cap">CURRENT LOADOUT</span><div class="sl-slots">${slots.map((slot) => {
          const w = WEAPONS[p.loadout[slot]] ?? WEAPONS.starter_pistol;
          const rc = weaponRarityColor(w.rarity);
          const ph = weaponPhase(p, w.id);
          return `<button class="sl-slot ${slot === activeCat.id ? 'active' : ''}" type="button" data-action="shop-cat" data-cat="${slot}" style="--rc:${rc}" title="Open ${SLOT_LABELS[slot]}">
            <span class="sl-ico">${icon(w.icon)}</span>
            <span class="sl-copy"><small>${SLOT_LABELS[slot]} · ${w.rarity.toUpperCase()}${ph > 1 ? ` · PHASE ${ph}` : ''}</small><b>${escapeHtml(w.name)}</b></span>
            <em>${icon('check')} EQUIPPED</em>
          </button>`;
        }).join('')}</div></div>`;
      })() : '';
      mainHtml = `${strip}<div class="shop-grid">${items.map((item) => this.shopCardHtml(item, p, run, inRun)).join('')}</div>`;
    }
    this.setOverlay(
      `<div class="screen pane-screen shop-screen">
        <header class="pane-head">
          <div><span class="eyebrow">BLACK MARKET // ${inRun ? 'FIELD SUPPLY OPEN' : 'PERMANENT PROGRESS'}</span><h2>SHOP</h2></div>
          <div class="pane-meta">
            <span class="bank-chip">${icon('coin')} <b>${fmt(p.coins)}</b> COINS</span>
            <span class="bank-chip head">${icon('head')} <b>${fmt(p.zombieHeads)}</b> ${p.zombieHeads === 1 ? 'HEAD' : 'HEADS'}</span>
            <button class="btn ghost" type="button" data-action="close-shop">${icon('close')} ${inRun ? 'CLOSE' : 'BACK'} <kbd>${inRun ? escapeHtml(keyLabel(this.game.input.bind('shop'))) : 'ESC'}</kbd></button>
          </div>
        </header>
        <div class="shop-tabs">${catsHtml}</div>
        <div class="shop-layout">
          <aside class="shop-side">
            <div class="bank-card"><span class="cap">YOUR BANK</span><div class="bank-value">${icon('coin')} ${fmt(p.coins)}</div><div class="bank-heads">${icon('head')} <b>${fmt(p.zombieHeads)}</b> ZOMBIE HEADS</div><p>Coins and heads are shared across runs. Spend them on permanent unlocks, weapon phases or supplies for the current run.</p>${inRun ? `<div class="run-purse">THIS RUN EARNED <b>+${fmt(run?.coinsEarned ?? 0)}</b>${(run?.headsEarned ?? 0) > 0 ? ` · <b>+${fmt(run?.headsEarned ?? 0)}</b> HEADS` : ''}</div>` : ''}</div>
            ${oddsHtml}
          </aside>
          <main class="shop-main">
            <div class="shop-cat-head"><div><span class="eyebrow">${inRun ? 'FIELD SHOP' : 'MAIN SHOP'}</span><h3>${activeCat.label}</h3></div><p>${activeCat.blurb}</p></div>
            ${mainHtml}
          </main>
        </div>
      </div>      `,
      'shop',
    );
    // On narrow screens the tab strip scrolls sideways: keep the active tab in view after every re-render.
    const tabs = document.querySelector('.shop-tabs') as HTMLElement | null;
    const activeTab = tabs?.querySelector('.shop-tab.active') as HTMLElement | null;
    if (tabs && activeTab && tabs.scrollWidth > tabs.clientWidth + 2) {
      tabs.scrollLeft = Math.max(0, activeTab.offsetLeft - (tabs.clientWidth - activeTab.offsetWidth) / 2);
    }
  }

  private shopCardHtml(item: ShopItem, p: Profile, run: RunState | null, inRun: boolean): string {
    const view = getShopView(item, p, run, inRun);
    const isRelic = item.category === 'relics';
    const isSupply = item.category === 'supply';
    const isTraining = item.category === 'training';
    const accent = isRelic ? '#ffcf6b' : isSupply ? '#6fdcff' : isTraining ? '#ff9d6b' : item.weaponId ? weaponRarityColor(WEAPONS[item.weaponId].rarity) : item.ultimateId ? (ULTIMATES[item.ultimateId as keyof typeof ULTIMATES]?.color ?? '#ffd15a') : item.globalId ? '#8fe6ff' : '#c8d0d8';
    const shortOnCoins = view.disabled && !view.requirement && view.reason.startsWith('Need ');
    const owned = view.owned && (!!item.weaponId || !!item.ultimateId);
    const weaponDef = item.weaponId ? WEAPONS[item.weaponId] : null;
    const weaponPhaseNow = weaponDef ? (p.unlockedWeapons.includes(weaponDef.id) ? weaponPhase(p, weaponDef.id) : 1) : 1;
    const statsHtml = weaponDef ? weaponStatsHtml(weaponDef, weaponPhaseNow) : '';
    const button = view.canEquip && !view.disabled
      ? view.equipped
        ? `<span class="buy-btn disabled equipped-btn">${icon('check')} EQUIPPED</span>`
        : `<button class="buy-btn equip-btn" type="button" data-action="buy" data-id="${item.id}">${icon(item.weaponId ? 'loadout' : 'lightning')} <span>EQUIP</span></button>`
      : view.disabled
        ? view.requirement
          ? `<span class="buy-btn locked">${icon('lock')} LOCKED${item.weaponId && view.price > 0 ? ` · ${icon('coin')} ${fmt(view.price)}` : ''}</span>`
          : shortOnCoins
            ? `<span class="buy-btn disabled">${icon('coin')} ${fmt(view.price)} <span>SHORT</span></span>`
            : `<span class="buy-btn disabled">${view.maxed ? 'MAXED' : owned ? 'OWNED' : view.price > 0 ? `${icon('coin')} ${fmt(view.price)}` : 'LOCKED'}</span>`
        : `<button class="buy-btn" type="button" data-action="buy" data-id="${item.id}">${icon('coin')} ${fmt(view.price)} <span>${item.ultimateId ? 'UNLOCK' : item.globalId ? 'UPGRADE' : owned ? 'EQUIP' : 'BUY'}</span></button>`;
    const reason = view.disabled && view.reason && !view.requirement ? `<div class="shop-reason">${icon('info')} ${escapeHtml(view.reason)}</div>` : '';
    const effect = view.effectNow ? `<div class="shop-effect">${escapeHtml(view.effectNow)}</div>` : '';
    const req = view.requirement ? `<div class="shop-req">${icon('lock')} ${escapeHtml(view.requirement)}</div>` : '';
    return `<article class="shop-card ${view.disabled ? 'disabled' : ''} ${owned ? 'owned' : ''} ${view.equipped ? 'equipped' : ''}" style="--ac:${accent}">
      <div class="sc-head">
        <div class="sc-ico">${icon(item.icon)}</div>
        <div class="sc-title">
          <div class="sc-tags">${item.tags.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>
          <h3>${escapeHtml(item.name)}</h3>
          <div class="sc-sub">${escapeHtml(item.subtitle)}</div>
        </div>
      </div>
      <p class="sc-desc">${escapeHtml(item.description)}</p>
      ${statsHtml}
      ${req}${effect}${reason}
      <div class="sc-foot">
        <span class="sc-level">${escapeHtml(view.levelText)}</span>
        ${button}
      </div>
    </article>`;
  }

  private researchHtml(p: Profile): string {
    const owned = RESEARCH_WEAPONS.filter((w) => p.unlockedWeapons.includes(w.id));
    const cards = owned.map((w) => {
      const view = getResearchView(w, p);
      const phase = view.phase;
      const rc = weaponRarityColor(w.rarity);
      const pips = Array.from({ length: WEAPON_PHASE_MAX }, (_, i) => `<i class="${i < phase ? 'on' : ''}"></i>`).join('');
      const cost = view.cost ? `<div class="rc-cost"><span class="rc-coin">${icon('coin')} ${fmt(view.cost.coins)}</span><span class="rc-head">${icon('head')} ${fmt(view.cost.heads)}</span></div>` : '';
      const action = view.maxed
        ? `<span class="buy-btn disabled">MAX PHASE</span>`
        : view.disabled
          ? `<span class="buy-btn disabled">${icon('lock')} ${escapeHtml(view.reason)}</span>`
          : `<button class="buy-btn" type="button" data-action="upgrade-phase" data-id="${w.id}">${icon('lightning')} UPGRADE TO PHASE ${phase + 1}</button>`;
      const unlockHints = dependentWeapons(w.id)
        .filter((d) => !p.unlockedWeapons.includes(d.id))
        .map((d) => {
          const need = d.requires?.phase ?? 2;
          return phase >= need
            ? `<p class="rc-hint rc-ready">${icon('check')} ${escapeHtml(d.name)} is unlocked — buy it in ${SLOT_LABELS[d.slot]}.</p>`
            : `<p class="rc-hint">${icon(d.icon)} Phase ${need} unlocks ${escapeHtml(d.name)} in ${SLOT_LABELS[d.slot]}.</p>`;
        }).join('');
      return `<article class="research-card ${view.maxed ? 'maxed' : ''}" style="--ac:${rc}">
        <div class="rc-top">
          <div class="rc-ico">${icon(w.icon)}</div>
          <div class="rc-title"><small>${SLOT_LABELS[w.slot]} · ${escapeHtml(w.codename)}</small><h4>${escapeHtml(w.name)}</h4></div>
          <span class="rc-phase">${phaseLabel(phase)}</span>
        </div>
        <div class="phase-track">${pips}<span>${phase === 1 ? 'BASE FORM' : phase === 2 ? 'ENHANCED' : 'APEX FORM'}</span></div>
        <p class="rc-next">${view.maxed ? escapeHtml(view.bonus) : `<b>Next phase:</b> ${escapeHtml(view.bonus)}`}</p>
        ${unlockHints}
        <div class="rc-foot">${cost}${action}</div>
      </article>`;
    }).join('');
    return `<div class="research-intro">
        <div class="research-ava">${icon('research')}</div>
        <div class="research-copy">
          <span class="eyebrow">RESEARCH SCIENTIST // DOCTOR VOSS</span>
          <h3>WEAPON PHASE LAB</h3>
          <p>Bring me zombie heads and coins. Every weapon has three phases: Phase 1 is where you start, Phase 2 is ENHANCED and Phase 3 is APEX FORM. I only work on weapons you already own. Raising a weapon to the listed phase unlocks locked weapons in the shop; each card shows what it unlocks and what it needs next.</p>
        </div>
      </div>
      <div class="research-grid">${cards}</div>`;
  }

  private showTrainingShop(inRun: boolean) {
    const g = this.game;
    const p = g.profile;
    const tut = g.tutorial;
    const bought = !!tut?.flags.shop;
    const canAfford = p.coins >= TUTORIAL_STARTER_COST;
    const button = bought
      ? `<span class="buy-btn disabled">${icon('check')} OWNED</span>`
      : canAfford
        ? `<button class="buy-btn" type="button" data-action="buy" data-id="weapon:starter_pistol">${icon('coin')} ${fmt(TUTORIAL_STARTER_COST)} <span>BUY</span></button>`
        : `<span class="buy-btn disabled">${icon('coin')} ${fmt(TUTORIAL_STARTER_COST)} <span>SHORT</span></span>`;
    const banner = bought
      ? `<div class="tut-shop-banner done"><i>${icon('check')}</i><div><b>STARTER PISTOL EQUIPPED</b><span>The Noob Pistol is retired for good. Close the shop to continue training.</span></div></div>`
      : `<div class="tut-shop-banner"><i>${icon('info')}</i><div><b>TRAINING OBJECTIVE</b><span>Buy the Starter Pistol. It replaces the Noob Pistol for the rest of training and for every normal run. You cannot leave the shop until you buy it.</span></div></div>`;
    const foot = bought
      ? `<button class="btn primary" type="button" data-action="close-shop">${icon('check')} CLOSE SHOP &amp; CONTINUE <kbd>${escapeHtml(keyLabel(this.game.input.bind('shop')))}</kbd></button>`
      : `<div class="tut-shop-lock">${icon('lock')} ${canAfford ? 'Buy the Starter Pistol to leave the shop.' : `You need ${fmt(TUTORIAL_STARTER_COST - p.coins)} more coins. Kill the infected and walk over their coins.`}</div>`;
    this.setOverlay(
      `<div class="screen pane-screen shop-screen training-shop">
        <header class="pane-head">
          <div><span class="eyebrow">TRAINING // FIELD SHOP</span><h2>SHOP</h2></div>
          <div class="pane-meta">
            <span class="bank-chip">${icon('coin')} <b>${fmt(p.coins)}</b> COINS</span>
            <button class="btn ghost" type="button" data-action="close-shop">${icon('close')} ${inRun ? 'CLOSE' : 'BACK'} <kbd>${escapeHtml(keyLabel(this.game.input.bind('shop')))}</kbd></button>
          </div>
        </header>
        ${banner}
        <div class="training-shop-card" style="--ac:#c8d0d8">
          <div class="sc-head">
            <div class="sc-ico">${icon('pistol')}</div>
            <div class="sc-title">
              <div class="sc-tags"><span>PRIMARY</span><span>STARTER</span></div>
              <h3>Starter Pistol</h3>
              <div class="sc-sub">PRIMARY // M9 SERVICE</div>
            </div>
          </div>
          <p class="sc-desc">A balanced service pistol. Accurate, dependable and always ready. It hits harder, holds more rounds and fires faster than the Noob Pistol.</p>
          <div class="sc-foot"><span class="sc-level">${bought ? 'EQUIPPED IN YOUR PRIMARY SLOT' : 'TRAINING PRICE'}</span>${button}</div>
        </div>
        <div class="tut-shop-foot">${foot}</div>
      </div>`,
      'shop',
    );
  }

  // ─────────────── statistics ───────────────

  showStats() {
    const p = this.game.profile;
    const st = p.stats;
    const cards: { label: string; value: string; icon: string; accent?: string }[] = [
      { label: 'BEST SURVIVAL', value: st.bestTime > 0 ? formatTime(st.bestTime) : '--:--', icon: 'clock', accent: '#73dcff' },
      { label: 'TOTAL RUNS', value: fmt(st.runs), icon: 'play' },
      { label: 'DEATHS', value: fmt(st.deaths), icon: 'skull', accent: '#ff6b5c' },
      { label: 'ENEMIES ELIMINATED', value: fmt(st.totalKills), icon: 'crosshair' },
      { label: 'HEADSHOTS', value: fmt(st.headshots), icon: 'nova', accent: '#ffd76a' },
      { label: 'BOSSES DEFEATED', value: fmt(st.bossesDefeated), icon: 'crown', accent: '#ffbe3b' },
      { label: 'COINS EARNED', value: fmt(st.totalCoinsEarned), icon: 'coin', accent: '#ffd15a' },
      { label: 'ZOMBIE HEADS', value: fmt(st.totalHeadsEarned), icon: 'head', accent: '#a8ff7a' },
      { label: 'CHARMS COLLECTED', value: fmt(st.totalCharms), icon: 'charm', accent: '#72f0a6' },
      { label: 'UPGRADES INSTALLED', value: fmt(st.upgradesPicked), icon: 'lightning', accent: '#b98bff' },
    ];
    const bossRows = BOSS_ORDER.map((id) => {
      const d = BOSS_DEFS[id];
      const kills = st.bossKills[id] ?? 0;
      return `<div class="boss-record" style="--ac:${d.accent}"><span class="br-order">${d.title.split('//')[0].trim()}</span><div><b>${d.name}</b><small>${d.subtitle} · ${d.abilityName}</small></div><em>${kills} KILL${kills === 1 ? '' : 'S'}</em></div>`;
    }).join('');
    this.setOverlay(
      `<div class="screen pane-screen">
        <header class="pane-head">
          <div><span class="eyebrow">SURVIVOR RECORD // PERSISTENT STATISTICS</span><h2>STATISTICS</h2></div>
          <div class="pane-meta"><button class="btn ghost" type="button" data-action="back">${icon('close')} BACK <kbd>ESC</kbd></button></div>
        </header>
        <div class="stats-layout">
          <section class="stat-grid">
            ${cards.map((c) => `<div class="stat-card" style="--ac:${c.accent ?? '#c9d4df'}"><div class="stat-ico">${icon(c.icon)}</div><div class="stat-val">${c.value}</div><div class="stat-lab">${c.label}</div></div>`).join('')}
          </section>
          <section class="boss-record-wrap">
            <div class="section-title"><span class="eyebrow">BOSS CODEX</span><h3>KILL RECORD</h3></div>
            <div class="boss-records">${bossRows}</div>
            <div class="stats-note"><i>${icon('info')}</i> Statistics and unlocks are stored locally on this device. Run-only upgrades, charms and consumables reset every deployment.</div>
          </section>
        </div>
      </div>`,
      'stats',
    );
  }

  // ─────────────── settings ───────────────

  showSettings() {
    this.resetConfirm = false;
    this.renderSettings();
  }

  private renderSettings() {
    const p = this.game.profile;
    const s = p.settings;
    const range = (key: 'masterVolume' | 'sfxVolume' | 'ambienceVolume', label: string, desc: string) => `
      <div class="set-row">
        <div class="set-copy"><b>${label}</b><span>${desc}</span></div>
        <div class="set-control range-wrap"><input type="range" min="0" max="100" step="1" value="${Math.round(s[key] * 100)}" data-setting-range="${key}" aria-label="${label}" /><span class="range-val">${Math.round(s[key] * 100)}%</span></div>
      </div>`;
    const toggle = (key: 'screenShake' | 'damageNumbers' | 'showMinimap' | 'compactHud' | 'autoFire' | 'hardcore', label: string, desc: string) => `
      <div class="set-row">
        <div class="set-copy"><b>${label}</b><span>${desc}</span></div>
        <label class="switch"><input type="checkbox" data-setting-toggle="${key}" ${s[key] ? 'checked' : ''} aria-label="${label}" /><span class="switch-track"><i></i></span></label>
      </div>`;
    const kb = (a: BindAction) => escapeHtml(keyLabel(this.game.input.bind(a)));
    const bindsNow = this.game.input.binds;
    const kbRows = KEYBIND_DEFS.map((d) => {
      const capturing = this.capturingBind === d.action;
      return `<div class="kb-row ${capturing ? 'capturing' : ''}"><div class="kb-copy"><b>${escapeHtml(d.label)}</b><span>${escapeHtml(d.hint)}</span></div><button class="kb-btn ${capturing ? 'capturing' : ''}" type="button" data-action="rebind" data-bind="${d.action}">${capturing ? 'PRESS A KEY…' : escapeHtml(keyLabel(bindsNow[d.action]))}</button></div>`;
    }).join('');
    const kbStatus = this.capturingBind ? (this.bindNotice || 'PRESS A KEY · ESC CANCELS') : 'CLICK A KEY, THEN PRESS THE NEW KEY. A KEY USED BY ANOTHER ACTION IN THE SAME SCREEN SWAPS WITH IT.';
    this.setOverlay(
      `<div class="screen pane-screen settings-screen">
        <header class="pane-head">
          <div><span class="eyebrow">SYSTEM // CONFIGURATION</span><h2>SETTINGS</h2></div>
          <div class="pane-meta"><button class="btn ghost" type="button" data-action="back">${icon('close')} BACK <kbd>ESC</kbd></button></div>
        </header>
        <div class="settings-layout">
          <section class="settings-panel">
            <div class="section-title"><span class="eyebrow">AUDIO</span><h3>SOUND</h3></div>
            ${range('masterVolume', 'Master volume', 'Overall loudness of all game audio.')}
            ${range('sfxVolume', 'Combat & effects', 'Weapons, hits, pickups, upgrades and bosses.')}
            ${range('ambienceVolume', 'Ambience', 'City drone, rain, wind and storm atmosphere.')}
            <div class="section-title spaced"><span class="eyebrow">DISPLAY & FEEDBACK</span><h3>GAMEPLAY</h3></div>
            <div class="set-row">
              <div class="set-copy"><b>Graphics preset</b><span>${s.graphics === 'low' ? 'Fastest. No bloom, fewer particles, rain and reflections.' : s.graphics === 'medium' ? 'Balanced lighting, bloom, reflections and weather.' : 'Full lighting, bloom, mirrored puddles, dense weather and effects.'}</span></div>
              <div class="set-control seg">${GRAPHICS_PRESETS.map((q: GraphicsQuality) => `<button type="button" class="seg-btn ${s.graphics === q ? 'active' : ''}" data-setting-graphics="${q}" aria-pressed="${s.graphics === q}">${q.toUpperCase()}</button>`).join('')}</div>
            </div>
            <div class="set-row">
              <div class="set-copy"><b>Touch controls</b><span>On-screen stick and buttons. AUTO shows them on touch screens, ON forces them on, OFF hides them.</span></div>
              <div class="set-control seg">${TOUCH_MODES.map((q: TouchMode) => `<button type="button" class="seg-btn ${s.touchControls === q ? 'active' : ''}" data-setting-touch="${q}" aria-pressed="${s.touchControls === q}">${q.toUpperCase()}</button>`).join('')}</div>
            </div>
            ${toggle('autoFire', 'Auto-fire', `ON: guns fire automatically. OFF: hold LMB / touch aim / trigger to fire. Press ${keyLabel(this.game.input.bind('autoFire'))} in a run to toggle.`)}
            ${toggle('hardcore', 'Hardcore mode', 'Tougher and deadlier infected, faster spawns and bigger rewards. Applies to the next normal run; revives cost more.')}
            ${toggle('compactHud', 'Compact display', 'Shrinks the HUD, weapon dock, minimap and touch controls so more of the city stays visible.')}
            ${toggle('screenShake', 'Screen shake', 'Impact shake from explosions, bosses and heavy weapons.')}
            ${toggle('damageNumbers', 'Damage numbers', 'Floating damage values on hit. Headshot callouts stay visible.')}
            ${toggle('showMinimap', 'Minimap', 'Tactical city minimap in the bottom-right corner.')}
          </section>
          <section class="settings-side">
            <div class="settings-panel kb-only">
              <div class="section-title"><span class="eyebrow">DESKTOP CONTROLS</span><h3>KEYBINDS</h3></div>
              <p class="settings-p kb-status ${this.capturingBind ? 'capturing' : ''}">${escapeHtml(kbStatus)}</p>
              <div class="kb-grid">${kbRows}</div>
              <div class="kb-foot"><span>Mouse stays fixed: LMB focus fire · RMB utility · wheel slot cycle. Enter and Esc keep working in menus.</span><button class="btn sm ghost" type="button" data-action="reset-keybinds">${icon('reload')} RESET KEYS</button></div>
            </div>
            <div class="settings-panel">
              <div class="section-title"><span class="eyebrow">CONTROLS</span><h3>FIELD MANUAL</h3></div>
              <div class="controls-grid kb-only">
                <div><kbd>${kb('moveUp')}</kbd><kbd>${kb('moveLeft')}</kbd><kbd>${kb('moveDown')}</kbd><kbd>${kb('moveRight')}</kbd><span>Move (arrow keys always work)</span></div>
                <div><kbd>LMB</kbd><span>Focus fire on threat nearest cursor</span></div>
                <div><kbd>${kb('slotPrimary')}</kbd><kbd>${kb('slotSecondary')}</kbd><kbd>${kb('slotMelee')}</kbd><kbd>${kb('slotUtility')}</kbd><span>Select primary / sidearm / melee / utility</span></div>
                <div><kbd>WHEEL</kbd><span>Cycle equipment slots (or click a slot card)</span></div>
                <div><kbd>${kb('swap')}</kbd><kbd>Tab</kbd><span>Switch between primary and sidearm</span></div>
                <div><kbd>${kb('reload')}</kbd><span>Reload the selected gun. No shooting while reloading; switching weapons cancels it</span></div>
                <div><kbd>${kb('melee')}</kbd><span>Melee strike at nearest infected</span></div>
                <div><kbd>${kb('utility')}</kbd><span>Quick-use utility at cursor</span></div>
                <div><kbd>RMB</kbd><span>Alternate utility trigger</span></div>
                <div><kbd>${kb('cycleSlot')}</kbd><span>Cycle main trigger: guns → melee → utility</span></div>
                <div><kbd>${kb('ultimate')}</kbd><span>Use ultimate when the bar is full</span></div>
                <div><kbd>${kb('autoFire')}</kbd><span>Toggle auto-fire on / off</span></div>
                <div><kbd>${kb('shop')}</kbd><span>Open the Shop (run)</span></div>
                <div><kbd>${kb('pause')}</kbd><kbd>P</kbd><span>Pause / back (Esc always works)</span></div>
                <div><kbd>${kb('upgrade1')}</kbd><kbd>${kb('upgrade2')}</kbd><kbd>${kb('upgrade3')}</kbd><span>Select upgrade card</span></div>
                <div><kbd>${kb('reroll')}</kbd><span>Reroll upgrade cards (free Second Chance token first, then coins)</span></div>
              </div>
              <div class="controls-grid touch-only">
                <div><kbd>STICK</kbd><span>Left side: move (push far to run)</span></div>
                <div><kbd>DRAG</kbd><span>Right side: aim and focus fire</span></div>
                <div><kbd>AUTO</kbd><span>Weapons fire at the nearest infected</span></div>
                <div><kbd>RELOAD</kbd><span>Top up the magazine early</span></div>
                <div><kbd>MELEE</kbd><span>Swing at the nearest infected</span></div>
                <div><kbd>UTILITY</kbd><span>Use utility at your aim point</span></div>
                <div><kbd>CARDS</kbd><span>Tap a weapon slot card to pick it directly</span></div>
                <div><kbd>SWAP</kbd><span>Tap to switch between primary and sidearm</span></div>
                <div><kbd>SLOT</kbd><span>Tap to cycle trigger: guns → melee → utility</span></div>
                <div><kbd>ULT</kbd><span>Tap to unleash your ultimate when charged</span></div>
                <div><kbd>SHOP</kbd><span>Top-right button opens the shop</span></div>
                <div><kbd>PAUSE</kbd><span>Top-right button pauses the run</span></div>
              </div>
            </div>
            <div class="settings-panel">
              <div class="section-title"><span class="eyebrow">TRAINING</span><h3>TUTORIAL</h3></div>
              <p class="settings-p">Replay the interactive tutorial at any time. It starts a fresh training run with the weak Noob Pistol and teaches controls (change desktop keys in KEYBINDS above), the infected bestiary, powerups, a guided HUD tour (killstreak, ultimate, danger level, slots), movement, auto-fire, coins, reloading, supplies, charms, upgrades and the danger level. New survivors also buy the Starter Pistol in the training shop.</p>
              <button class="btn primary" type="button" data-action="replay-tutorial">${icon('play')} REPLAY TUTORIAL</button>
              <div class="danger-zone">
                <h4>DANGER ZONE</h4>
                <p>Reset all progress: coins, unlocks, loadout, statistics, tutorial completion and training ranks. Your settings are kept.</p>
                ${this.resetConfirm
                  ? `<div class="confirm-row"><button class="btn danger" type="button" data-action="reset-confirm">CONFIRM RESET</button><button class="btn ghost" type="button" data-action="reset-cancel">CANCEL</button></div>`
                  : `<button class="btn ghost danger-ghost" type="button" data-action="reset-progress">RESET PROGRESS</button>`}
              </div>
            </div>
          </section>
        </div>
      </div>`,
      'settings',
    );
    this.applySettings();
  }

  /** Re-render Settings without losing the scroll position (used while rebinding keys). */
  private renderSettingsKeepScroll() {
    const top = this.overlay.querySelector<HTMLElement>('.settings-screen')?.scrollTop ?? 0;
    this.renderSettings();
    const next = this.overlay.querySelector<HTMLElement>('.settings-screen');
    if (next) next.scrollTop = top;
  }

  /** Keybind capture: the next key press becomes the new key for the selected action. Esc cancels. */
  private onBindCaptureKey(e: KeyboardEvent) {
    if (!this.capturingBind) return;
    e.preventDefault();
    e.stopPropagation();
    const code = e.code;
    if (code === 'Escape') {
      this.capturingBind = null;
      this.bindNotice = '';
      this.game.input.captureMode = false;
      this.game.audio.play('click');
      this.renderSettingsKeepScroll();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
      this.bindNotice = 'PRESS A KEY ALONE (NO CTRL / ALT / CMD) · ESC CANCELS';
      this.renderSettingsKeepScroll();
      return;
    }
    if (RESERVED_KEYS.has(code) || ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock', 'ContextMenu'].includes(code)) {
      this.bindNotice = 'RESERVED KEY · CHOOSE ANOTHER · ESC CANCELS';
      this.renderSettingsKeepScroll();
      return;
    }
    const action = this.capturingBind;
    this.capturingBind = null;
    this.bindNotice = '';
    this.game.input.captureMode = false;
    this.game.setKeybind(action, code);
    this.renderSettingsKeepScroll();
  }

  // ─────────────── pause ───────────────

  showPause() {
    const g = this.game;
    const run = g.run;
    if (!run) return;
    const boss = g.enemies.find((e) => e.boss && !e.dead);
    const d = g.difficulty;
    this.setOverlay(
      `<div class="screen modal-screen pause-screen">
        <div class="modal-card pause-card">
          <div class="modal-head"><span class="eyebrow">SIMULATION PAUSED</span><h2>PAUSED</h2>${run.mode === 'tutorial' ? '<span class="tut-badge">TUTORIAL</span>' : ''}</div>
          <div class="pause-stats">
            <div><span>SURVIVAL TIME</span><b>${formatTime(run.elapsed)}</b></div>
            <div><span>DANGER</span><b style="color:${d.displayColor()}">${d.displayLabel()}</b></div>
            <div><span>ELIMINATIONS</span><b>${fmt(run.kills)}</b></div>
            <div><span>UPGRADES</span><b>${run.upgradeHistory.length}</b></div>
          </div>
          <div class="pause-buttons">
            <button class="btn primary wide" type="button" data-action="resume">${icon('play')} RESUME <kbd>ESC</kbd></button>
            ${run.mode === 'normal' ? `<button class="btn wide" type="button" data-action="pause-shop">${icon('shop')} SHOP <kbd>${escapeHtml(keyLabel(g.input.bind('shop')))}</kbd></button>` : ''}
            <button class="btn wide" type="button" data-action="pause-codex">${icon('research')} CODEX — ENEMIES · LOOT · WEAPONS</button>
            <button class="btn wide" type="button" data-action="pause-settings">${icon('settings')} SETTINGS</button>
            <button class="btn wide" type="button" data-action="toggle-compact">${icon('eye')} COMPACT DISPLAY <span class="pc-state ${g.profile.settings.compactHud ? 'on' : ''}">${g.profile.settings.compactHud ? 'ON' : 'OFF'}</span></button>
            <button class="btn wide" type="button" data-action="restart">${icon('reload')} RESTART RUN</button>
            ${run.mode === 'normal' ? `<button class="btn wide danger-ghost" type="button" data-action="pause-quit">${icon('close')} SAVE &amp; QUIT TO MENU</button>
            <div class="pause-save-note">${icon('info')} This run autosaves. CONTINUE RUN on the main menu restores health, position, upgrades, enemies and drops.</div>` : `<button class="btn wide danger-ghost" type="button" data-action="to-menu">${icon('close')} MAIN MENU</button>`}
          </div>
          <div class="pause-foot kb-only">
            <span><kbd>${escapeHtml(keyLabel(g.input.bind('moveUp')) + keyLabel(g.input.bind('moveLeft')) + keyLabel(g.input.bind('moveDown')) + keyLabel(g.input.bind('moveRight')))}</kbd> MOVE</span><span><kbd>LMB</kbd> FOCUS FIRE</span><span><kbd>${escapeHtml(keyLabel(g.input.bind('slotPrimary')))}-${escapeHtml(keyLabel(g.input.bind('slotUtility')))}</kbd> SLOTS</span><span><kbd>WHEEL</kbd> CYCLE</span><span><kbd>${escapeHtml(keyLabel(g.input.bind('swap')))}</kbd> SWAP GUN</span><span><kbd>${escapeHtml(keyLabel(g.input.bind('reload')))}</kbd> RELOAD</span><span><kbd>${escapeHtml(keyLabel(g.input.bind('melee')))}</kbd> MELEE</span><span><kbd>${escapeHtml(keyLabel(g.input.bind('utility')))}</kbd> UTILITY</span><span><kbd>${escapeHtml(keyLabel(g.input.bind('cycleSlot')))}</kbd> TRIGGER</span><span><kbd>${escapeHtml(keyLabel(g.input.bind('ultimate')))}</kbd> ULTIMATE</span><span><kbd>${escapeHtml(keyLabel(g.input.bind('autoFire')))}</kbd> AUTO-FIRE</span>
          </div>
          <div class="pause-foot touch-only">
            <span><kbd>STICK</kbd> MOVE</span><span><kbd>DRAG</kbd> AIM</span><span><kbd>CARD</kbd> PICK WEAPON</span><span><kbd>SWAP</kbd> SWITCH GUN</span><span><kbd>RELOAD</kbd> MAGAZINE</span><span><kbd>MELEE</kbd> STRIKE</span><span><kbd>UTILITY</kbd> USE</span><span><kbd>ULT</kbd> ULTIMATE</span>
          </div>
          ${boss ? `<div class="pause-boss">ACTIVE BOSS: <b style="color:${boss.boss!.def.accent}">${boss.boss!.def.name}</b></div>` : ''}
        </div>
      </div>`,
      'paused',
    );
  }

  // ─────────────── upgrades ───────────────

  showUpgrade(cards: UpgradeCard[], rerollCount: number, scanner: boolean, opts: { coins: number; rerollCost: number; stacks: Record<string, number> }) {
    const cardsHtml = cards.map((card, i) => {
      const r = RARITIES[card.rarity];
      const owned = opts.stacks[card.defId] ?? 0;
      return `<button class="up-card r-${card.rarity}" type="button" data-action="pick-upgrade" data-index="${i}" style="--rc:${r.color};--rg:${r.glow}">
        <span class="up-edge"></span>
        <span class="up-top"><span class="up-rarity"><i></i>${r.label}</span><span class="up-top-right">${owned > 0 ? `<span class="up-owned">OWNED ×${owned}</span>` : ''}<span class="up-cat">${card.category}</span></span></span>
        <span class="up-emblem"><span class="up-rays"></span><span class="up-disc">${icon(card.icon)}</span></span>
        <span class="up-name">${escapeHtml(card.name)}</span>
        <span class="up-desc">${escapeHtml(card.description)}</span>
        <span class="up-effect">${escapeHtml(card.effect)}</span>
        <span class="up-change"><small>ACTUAL CHANGE</small><b>${escapeHtml(card.change)}</b></span>
        ${scanner ? `<span class="up-scan"><small>${icon('scanner')} UPGRADE SCANNER</small>${escapeHtml(card.scan)}</span>` : ''}
        <span class="up-take"><span>TAKE UPGRADE</span><kbd>${escapeHtml(keyLabel(this.game.input.bind((['upgrade1', 'upgrade2', 'upgrade3'] as BindAction[])[i] ?? 'upgrade1')))}</kbd></span>
      </button>`;
    }).join('');
    const coinAllowed = opts.rerollCost > 0;
    const afford = coinAllowed && opts.coins >= opts.rerollCost;
    const rrKey = escapeHtml(keyLabel(this.game.input.bind('reroll')));
    const tokenBtn = rerollCount > 0
      ? `<button class="btn ghost" type="button" data-action="reroll-token">${icon('reroll')} FREE TOKEN <kbd>${rrKey}</kbd> <span class="rr-count">×${rerollCount} SECOND CHANCE${rerollCount === 1 ? '' : 'S'}</span></button>`
      : '';
    const coinBtn = coinAllowed
      ? `<button class="btn ghost" type="button" data-action="reroll-upgrade" ${afford ? '' : 'disabled'}>${icon('reroll')} REROLL — ${icon('coin')} ${fmt(opts.rerollCost)}${rerollCount <= 0 ? ` <kbd>${rrKey}</kbd>` : ''}</button>`
      : '';
    this.setOverlay(
      `<div class="screen upgrade-screen">
        <div class="up-head">
          <div><span class="eyebrow">CHARM OVERLOAD // GAMEPLAY PAUSED</span><h2>CHOOSE AN UPGRADE</h2></div>
          <p>Select exactly one card. Higher rarities are rarer and more powerful. Your choice applies immediately.</p>
        </div>
        <div class="up-cards">${cardsHtml}</div>
        <div class="up-foot">
          <div class="up-reroll-row">${tokenBtn}${coinBtn}</div>
          <div class="up-bank">${coinAllowed ? `${icon('coin')} <b>${fmt(opts.coins)}</b> COINS IN BANK · Reroll price starts at 50 coins and rises exponentially each time you buy one this run.${afford ? '' : ` · NEED ${fmt(opts.rerollCost - opts.coins)} MORE FOR A REROLL`}` : 'Coin rerolls are only available in normal runs.'}</div>
          <div class="up-legend">${(Object.keys(RARITIES) as Rarity[]).map((r) => `<span style="color:${RARITIES[r].color}"><i></i>${RARITIES[r].label}</span>`).join('')}</div>
        </div>
      </div>`,
      'upgrade',
    );
  }

  // ─────────────── death ───────────────

  showDeath(summary: RunSummary, profile: Profile, revive?: { canRevive: boolean; reviveCost: number; coins: number; reviveCount: number }) {
    this.hideBossCinematic();
    const isTut = summary.mode === 'tutorial';
    const statCards = [
      { label: 'SURVIVAL TIME', value: formatTime(summary.time), icon: 'clock', accent: '#73dcff', big: true },
      { label: 'ENEMIES ELIMINATED', value: fmt(summary.kills), icon: 'skull', accent: '#ff8a7a' },
      { label: 'COINS EARNED', value: fmt(summary.coinsEarned), icon: 'coin', accent: '#ffd15a' },
      { label: 'CHARMS COLLECTED', value: fmt(summary.charmsCollected), icon: 'charm', accent: '#72f0a6' },
      { label: 'BOSSES DEFEATED', value: fmt(summary.bossesDefeated.length), icon: 'crown', accent: '#ffbe3b' },
      { label: 'HEADSHOTS', value: fmt(summary.headshots), icon: 'crosshair', accent: '#ffdf9a' },
    ];
    const upgradesHtml = summary.upgrades.length
      ? summary.upgrades.map((u) => `<span class="sum-up" style="--rc:${RARITIES[u.rarity].color}"><i></i>${escapeHtml(u.name)}${u.count > 1 ? ` ×${u.count}` : ''}<em>${RARITIES[u.rarity].label}</em></span>`).join('')
      : '<span class="sum-empty">No upgrades installed.</span>';
    const bossesHtml = summary.bossNames.length
      ? summary.bossNames.map((n) => `<span class="sum-boss">${icon('crown')} ${escapeHtml(n)}</span>`).join('')
      : '<span class="sum-empty">None. The bosses are still out there.</span>';
    const nextW = WEAPON_LIST
      .filter((w) => !w.tutorialOnly && !profile.unlockedWeapons.includes(w.id))
      .sort((a, b) => a.price - b.price)[0];
    const nextUnlockHtml = nextW ? (() => {
      const req = nextW.requires ? WEAPONS[nextW.requires.weaponId] : null;
      const pct = Math.min(100, Math.round((profile.coins / Math.max(1, nextW.price)) * 100));
      const need = Math.max(0, nextW.price - profile.coins);
      const reqMet = !nextW.requires || (profile.weaponPhases[nextW.requires.weaponId] ?? 1) >= nextW.requires.phase;
      const reqNote = req && nextW.requires && !reqMet ? ` Advance ${escapeHtml(req.name)} to Phase ${nextW.requires.phase} to unlock it.` : '';
      const hint = need <= 0
        ? (reqMet ? 'You can afford it now in the shop. Buy it and deploy stronger.' : `Coins are ready.${reqNote}`)
        : `Only ${fmt(need)} more coins to unlock it.${reqNote || ' Every run brings it closer.'}`;
      return `<div class="next-unlock">
        <div class="nu-head"><span class="eyebrow">NEXT UNLOCK</span><b class="gold">${icon('coin')} ${fmt(profile.coins)} / ${fmt(nextW.price)}</b></div>
        <div class="nu-row"><span class="nu-ico">${icon(nextW.icon)}</span><div><b>${escapeHtml(nextW.name)}</b><small>${SLOT_LABELS[nextW.slot]} · ${nextW.rarity.toUpperCase()}${req && nextW.requires ? ` · Needs ${escapeHtml(req.name)} Phase ${nextW.requires.phase}` : ''}</small></div></div>
        <div class="nu-bar"><i style="width:${pct}%"></i></div>
        <p>${hint}</p>
      </div>`;
    })() : '';
    this.setOverlay(
      `<div class="screen death-screen">
        <div class="death-head">
          <span class="eyebrow red"><span class="live-dot"></span> SIGNAL LOST // SURVIVOR DOWN</span>
          <h1>${isTut ? 'TRAINING FAILED' : 'YOU DIED'}</h1>
          <p>${summary.newBest ? '<b class="newbest">NEW PERSONAL BEST</b> — ' : ''}${isTut ? 'The simulation got the better of you. Regroup and try again.' : 'The Fallen City claims another. Your bank keeps every coin you earned.'}</p>
        </div>
        <div class="death-stat-grid">
          ${statCards.map((c) => `<div class="death-stat ${c.big ? 'big' : ''}" style="--ac:${c.accent}"><div class="ds-ico">${icon(c.icon)}</div><b>${c.value}</b><span>${c.label}</span></div>`).join('')}
        </div>
        <div class="death-body">
          <section class="death-summary">
            <div class="section-title"><span class="eyebrow">RUN SUMMARY</span><h3>WHAT HAPPENED OUT THERE</h3></div>
            <div class="sum-rows">
              <div><span>Charm level reached</span><b>${summary.level + 1}</b></div>
              <div><span>Upgrades installed</span><b>${summary.upgrades.reduce((a, u) => a + u.count, 0)}</b></div>
              <div><span>Damage dealt</span><b>${fmt(summary.damageDealt)}</b></div>
              <div><span>Damage taken</span><b>${fmt(summary.damageTaken)}</b></div>
              <div><span>Personal best</span><b>${summary.bestTime > 0 ? formatTime(summary.bestTime) : '--:--'}</b></div>
              <div><span>Zombie heads found</span><b style="color:#a8ff7a">${fmt(summary.headsEarned)}</b></div>
              <div><span>Bank after run</span><b class="gold">${icon('coin')} ${fmt(profile.coins)} · ${icon('head')} ${fmt(profile.zombieHeads)}</b></div>
            </div>
            <div class="sum-block"><h4>BOSSES DEFEATED</h4><div class="sum-bosses">${bossesHtml}</div></div>
            <div class="sum-block"><h4>UPGRADE LOADOUT</h4><div class="sum-ups">${upgradesHtml}</div></div>
          </section>
          <section class="death-actions">
            ${revive?.canRevive ? (() => {
              const afford = revive.coins >= revive.reviveCost;
              const next = Math.round(revive.reviveCost * REVIVE_GROWTH / 100) * 100;
              return `<button class="btn revive-btn wide" type="button" data-action="revive" ${afford ? '' : 'disabled'}>${icon('heart')} REVIVE — ${icon('coin')} ${fmt(revive.reviveCost)}${afford ? '' : ' (SHORT)'}</button>
                <div class="revive-note">${revive.reviveCount > 0 ? `Revive ${revive.reviveCount + 1} · ` : ''}Costs coins from your bank. The first revive costs ${fmt(REVIVE_FIRST_COST)} coins; each revive costs ×${REVIVE_GROWTH} more. The next one costs ${fmt(next)}.${afford ? ' You keep this run, upgrades and streak.' : ` You need ${fmt(revive.reviveCost - revive.coins)} more coins.`}</div>`;
            })() : ''}
            ${nextUnlockHtml}
            <button class="btn ${revive?.canRevive ? '' : 'primary'} wide" type="button" data-action="restart">${icon('reload')} ${revive?.canRevive ? 'END RUN & REDEPLOY' : 'REDEPLOY'} <kbd>ENTER</kbd></button>
            <button class="btn wide" type="button" data-action="death-shop">${icon('shop')} SPEND COINS IN SHOP</button>
            <button class="btn wide ghost" type="button" data-action="to-menu">${icon('close')} MAIN MENU</button>
            <div class="death-note"><i>${icon('info')}</i>${isTut ? 'Skip or complete the tutorial to unlock the full deployment.' : 'Coins, unlocks and training are permanent. Upgrades, charms and field supplies belong to a single run.'}</div>
            <div class="death-quote">“The city does not remember your name. Only the bank remembers your coins.”</div>
          </section>
        </div>
      </div>`,
      'dead',
    );
  }

  showTutorialComplete() {
    this.hideBossCinematic();
    this.setOverlay(
      `<div class="screen modal-screen complete-screen">
        <div class="modal-card complete-card">
          <span class="eyebrow glow">TRAINING COMPLETE // CERTIFIED SURVIVOR</span>
          <h2>YOU ARE READY</h2>
          <p>You know how to move, pick a weapon slot, fire, reload, use melee and utility, collect powerups and charms, build killstreaks, charge your ultimate, choose upgrades, spend coins, read the danger level, order from the shop and upgrade weapon phases at the Research Scientist.</p>
          ${savedRunInfo() ? `<div class="complete-save-note">${icon('info')} A saved run is waiting. MAIN MENU keeps it. DEPLOY starts a new run and replaces the saved run.</div>` : ''}
          <div class="complete-keys kb-only">
            <div><kbd>${escapeHtml(keyLabel(this.game.input.bind('moveUp')) + keyLabel(this.game.input.bind('moveLeft')) + keyLabel(this.game.input.bind('moveDown')) + keyLabel(this.game.input.bind('moveRight')))}</kbd><span>MOVE</span></div><div><kbd>LMB</kbd><span>FOCUS FIRE</span></div><div><kbd>${escapeHtml(keyLabel(this.game.input.bind('slotPrimary')))}–${escapeHtml(keyLabel(this.game.input.bind('slotUtility')))}</kbd><span>SLOTS</span></div>
            <div><kbd>WHEEL</kbd><span>CYCLE SLOTS</span></div><div><kbd>${escapeHtml(keyLabel(this.game.input.bind('swap')))}</kbd><span>SWAP GUNS</span></div><div><kbd>${escapeHtml(keyLabel(this.game.input.bind('reload')))}</kbd><span>RELOAD</span></div>
            <div><kbd>${escapeHtml(keyLabel(this.game.input.bind('melee')))}</kbd><span>MELEE</span></div><div><kbd>${escapeHtml(keyLabel(this.game.input.bind('utility')))}</kbd><span>UTILITY</span></div><div><kbd>${escapeHtml(keyLabel(this.game.input.bind('cycleSlot')))}</kbd><span>TRIGGER SLOT</span></div>
            <div><kbd>${escapeHtml(keyLabel(this.game.input.bind('ultimate')))}</kbd><span>ULTIMATE</span></div><div><kbd>${escapeHtml(keyLabel(this.game.input.bind('autoFire')))}</kbd><span>AUTO-FIRE</span></div><div><kbd>${escapeHtml(keyLabel(this.game.input.bind('shop')))}</kbd><span>SHOP</span></div>
          </div>
          <div class="complete-keys touch-only">
            <div><kbd>STICK</kbd><span>MOVE</span></div><div><kbd>DRAG</kbd><span>AIM</span></div><div><kbd>CARD</kbd><span>PICK WEAPON</span></div>
            <div><kbd>SWAP</kbd><span>SWAP GUNS</span></div><div><kbd>RELOAD</kbd><span>RELOAD</span></div><div><kbd>MELEE</kbd><span>STRIKE</span></div>
            <div><kbd>UTILITY</kbd><span>USE</span></div><div><kbd>ULT</kbd><span>ULTIMATE</span></div><div><kbd>SHOP</kbd><span>SHOP</span></div>
          </div>
          <div class="complete-note"><i>${icon('info')}</i><span>The Fallen City starts gentle and gets harder fast. Stay mobile, manage your reserves, keep your killstreak alive and watch the danger meter climb toward <b>NIGHTMARE</b> and <b>MAXIMUM</b>.</span></div>
          <div class="complete-actions">
            <button class="btn primary wide" type="button" data-action="start-run">${icon('play')} DEPLOY TO THE FALLEN CITY <kbd>ENTER</kbd></button>
            <button class="btn ghost" type="button" data-action="to-menu">MAIN MENU</button>
          </div>
        </div>
      </div>`,
      'tutorialComplete',
    );
  }

  /** Infected bestiary cards with real in-game art. Shared by the tutorial briefing and the Codex. */
  private enemyCardsHtml(): string {
    const Behavior: Record<string, { behavior: string; ability: string }> = {
      walker: { behavior: 'Shambles straight at the survivor in packs.', ability: 'None. Relentless numbers; dangerous when they surround you.' },
      runner: { behavior: 'Sprints at high speed and zig-zags to dodge shots.', ability: 'Zig-zag burst: erratic movement up close.' },
      spitter: { behavior: 'Keeps its distance, strafes and lobs acid from range.', ability: 'Acid spit: ranged glob that can be shot down mid-air.' },
      brute: { behavior: 'Slow armored tank that closes distance and slams the ground.', ability: 'Seismic slam: telegraphed ground impact with knockback.' },
      screamer: { behavior: 'Stays behind the horde and screeches to empower nearby infected.', ability: 'War cry: speeds up and buffs nearby infected.' },
      elite: { behavior: 'Fast armored elite with one of three random variants.', ability: 'Blinker (short teleport), Aegis (regenerating shield) or Charger (telegraphed line charge).' },
      hunter: { behavior: 'MAXIMUM-tier Elite Hunter. Fast pursuit with suppressive fire.', ability: 'Orb volleys at range (orbs can be shot down) and a brutal melee slash up close.' },
      turret: { behavior: 'MAXIMUM-tier Sentry Turret. Rooted in place, fires from afar.', ability: 'Long-range shells at the survivor (shells can be shot down); destroy it to stop the fire.' },
      egg: { behavior: 'Stationary Brood Egg left by the Broodmother.', ability: 'Hatches into a Runner if you do not destroy it in time.' },
    };
    const kinds: EnemyKind[] = ['walker', 'runner', 'spitter', 'brute', 'screamer', 'elite', 'hunter', 'turret', 'egg'];
    return kinds.map((k) => {
      const d = ENEMY_DEFS[k];
      const b = Behavior[k];
      return `<article class="bestiary-card" style="--ac:${d.color};--gl:${d.glow}">
        <div class="bc-head"><span class="bc-badge" style="color:${d.glow}">${escapeHtml(d.xpLabel)}</span><h3>${escapeHtml(d.name)}</h3></div>
        <div class="bc-art" style="--ac:${d.color};--gl:${d.glow}"><canvas class="bc-canvas" data-enemy="${k}" aria-label="${escapeHtml(d.name)}"></canvas></div>
        <p class="bc-behavior"><b>BEHAVIOR</b>${escapeHtml(b.behavior)}</p>
        <p class="bc-ability"><b>SPECIAL</b>${escapeHtml(b.ability)}</p>
        <div class="bc-stats">
          <span><small>SPEED</small><b>${d.speed}</b></span>
          <span><small>CONTACT DMG</small><b>${d.damage}</b></span>
          <span><small>RADIUS</small><b>${d.radius}</b></span>
          <span><small>ATTACK CD</small><b>${d.attackCooldown}s</b></span>
          <span><small>COINS</small><b>${d.coinMin}–${d.coinMax}</b></span>
          <span><small>CHARMS</small><b>${d.charmDrops} ${d.charmType.toUpperCase()}</b></span>
        </div>
      </article>`;
    }).join('');
  }

  /** Powerup cards with real pickup art. Shared by the tutorial briefing and the Codex. */
  private powerupCardsHtml(): string {
    return POWERUPS.map((p) => `<article class="bestiary-card" style="--ac:${p.ac};--gl:${p.gl}">
        <div class="bc-head"><span class="bc-badge" style="color:${p.gl}">${escapeHtml(p.badge)}</span><h3>${escapeHtml(p.title)}</h3></div>
        <div class="bc-art" style="--ac:${p.ac};--gl:${p.gl}"><canvas class="bc-canvas" data-pickup="${p.kind}" aria-label="${escapeHtml(p.title)}"></canvas></div>
        <p class="bc-behavior">${escapeHtml(p.text)}</p>
      </article>`).join('');
  }

  // ─────────────── codex ───────────────

  /** Field Codex: enemies, powerups and every weapon. Opened from the main menu or the pause screen. */
  showCodex(tab?: CodexTab) {
    if (tab) this.codexTab = tab;
    const cur = this.codexTab;
    const tabs: { id: CodexTab; label: string; sub: string }[] = [
      { id: 'enemies', label: 'ENEMIES', sub: 'INFECTED · BOSSES' },
      { id: 'powerups', label: 'POWERUPS', sub: 'DROPS · UPGRADE CARDS' },
      { id: 'weapons', label: 'WEAPONS', sub: 'GUNS · MELEE · UTILITY' },
    ];
    const tabsHtml = tabs.map((t) => `<button class="codex-tab ${cur === t.id ? 'active' : ''}" type="button" data-action="codex-tab" data-tab="${t.id}">
        <b>${t.label}</b><small>${t.sub}</small></button>`).join('');
    let body = '';
    if (cur === 'enemies') {
      body = `<div class="brief-bestiary">${this.enemyCardsHtml()}</div>
        <section class="codex-group"><h3 class="codex-group-head">BOSSES <small>${BOSS_ORDER.length} BOSSES</small></h3><div class="brief-bestiary">${this.codexBossCardsHtml()}</div></section>
        <div class="brief-tips"><b>NOTE</b><span>Every card shows the real in-game infected, its behavior, special ability and base stats. Health is NOT listed for normal infected because it scales with danger and Hardcore mode. Player shots can shoot enemy projectiles out of the air.</span></div>`;
    } else if (cur === 'powerups') {
      body = `<section class="codex-group"><h3 class="codex-group-head">DROPS <small>${POWERUPS.length} PICKUPS</small></h3><div class="brief-bestiary brief-powerups">${this.powerupCardsHtml()}</div></section>
        <section class="codex-group"><h3 class="codex-group-head">UPGRADE CARDS <small>${UPGRADES.length} POWERUPS</small></h3><div class="brief-bestiary">${this.codexUpgradesHtml()}</div></section>
        <div class="brief-tips"><b>UPGRADE CARDS</b><span>Charm level-ups offer three upgrade cards. Coin Magnet and Charm Magnet pull coins and charms from farther away, and Rapid Recovery speeds up out-of-combat regeneration after 5 seconds without damage.</span></div>`;
    } else {
      body = this.codexWeaponsHtml();
    }
    this.setOverlay(
      `<div class="screen pane-screen codex-screen">
        <header class="pane-head">
          <div><span class="eyebrow">FIELD CODEX // FALLEN CITY ARCHIVE</span><h2>CODEX</h2></div>
          <div class="pane-meta"><button class="btn ghost" type="button" data-action="codex-back">${icon('close')} BACK <kbd>ESC</kbd></button></div>
        </header>
        <div class="codex-tabs">${tabsHtml}</div>
        <div class="codex-body">${body}</div>
      </div>`,
      'codex',
    );
    if (cur === 'enemies') this.paintArt('bestiary', 'codex');
    else if (cur === 'powerups') this.paintArt('powerups', 'codex');
  }

  /** Boss entries for the Codex ENEMIES tab. */
  private codexBossCardsHtml(): string {
    return BOSS_ORDER.map((id) => {
      const b = BOSS_DEFS[id];
      return `<article class="bestiary-card codex-boss-card" style="--ac:${b.accent};--gl:${b.glow}">
        <div class="bc-head"><span class="bc-badge" style="color:${b.glow}">${escapeHtml(b.title)}</span><h3>${escapeHtml(b.name)}</h3></div>
        <div class="bc-art cx-boss-art"><span class="cx-boss-ico">${icon('crown')}</span></div>
        <p class="bc-behavior"><b>ABILITY</b>${escapeHtml(b.abilityName)} — ${escapeHtml(b.abilityDesc)}</p>
        <p class="bc-ability"><b>BOON</b>${escapeHtml(b.boon)}</p>
        <div class="bc-stats">
          <span><small>BASE HEALTH</small><b>${b.hp}</b></span>
          <span><small>SPEED</small><b>${b.speed}</b></span>
          <span><small>CONTACT DMG</small><b>${b.damage}</b></span>
          <span><small>RADIUS</small><b>${b.radius}</b></span>
          <span><small>REWARD</small><b>Supply cache</b></span>
          <span><small>SUBTITLE</small><b>${escapeHtml(b.subtitle)}</b></span>
        </div>
      </article>`;
    }).join('');
  }

  /** Every in-run upgrade card (the "powerups" picked on charm level-ups) for the Codex POWERUPS tab. */
  private codexUpgradesHtml(): string {
    return UPGRADES.map((def) => {
      const tiers = (Object.entries(def.tiers) as [Rarity, { effect: string }][]).map(([r, t]) => `<span class="cx-tier" style="--tc:${RARITIES[r].color}"><i></i><b>${RARITIES[r].label}</b>${escapeHtml(t.effect)}</span>`).join('');
      return `<article class="bestiary-card codex-up-card">
        <div class="bc-head"><span class="bc-badge cx-badge">${escapeHtml(def.category)}</span><h3>${escapeHtml(def.name)}</h3></div>
        <div class="cx-weapon-top">
          <span class="cx-ico">${icon(def.icon)}</span>
          <div><p>${escapeHtml(def.description)}</p></div>
        </div>
        <div class="cx-tiers">${tiers}</div>
        ${def.maxStacks ? `<small class="cx-stack">MAX ${def.maxStacks} STACK${def.maxStacks === 1 ? '' : 'S'}</small>` : ''}
      </article>`;
    }).join('');
  }

  private codexWeaponsHtml(): string {
    const slots: SlotKey[] = ['primary', 'secondary', 'melee', 'utility'];
    const groups = slots.map((slot) => {
      const list = sortWeaponsByRarity(WEAPON_LIST.filter((w) => !w.tutorialOnly && w.slot === slot));
      const cards = list.map((w) => {
        const rc = weaponRarityColor(w.rarity);
        const price = w.price > 0 ? `${icon('coin')} ${fmt(w.price)}` : 'STARTER';
        const mech = mechanicsFor(w, (a) => keyLabel(this.game.input.bind(a)));
        const req = w.requires ? WEAPONS[w.requires.weaponId] : null;
        const reqHtml = req && w.requires ? `<div class="cx-req">${icon('lock')} Unlocks after ${escapeHtml(req.name)} reaches Phase ${w.requires.phase}</div>` : '';
        return `<article class="bestiary-card codex-weapon-card" style="--ac:${rc};--gl:${rc}">
          <div class="bc-head"><span class="bc-badge" style="color:${rc}">${w.rarity.toUpperCase()}</span><h3>${escapeHtml(w.name)}</h3></div>
          <div class="cx-weapon-top">
            <span class="cx-ico">${icon(w.icon)}</span>
            <div><small>${escapeHtml(w.codename)} · ${price}</small><p>${escapeHtml(w.description)}</p></div>
          </div>
          ${weaponStatsHtml(w)}
          ${reqHtml}
          <ul class="cx-mech">${mech.map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul>
        </article>`;
      }).join('');
      return `<section class="codex-group"><h3 class="codex-group-head">${SLOT_LABELS[slot]} <small>${list.length} WEAPONS</small></h3><div class="brief-bestiary">${cards}</div></section>`;
    }).join('');
    return `${groups}<div class="brief-tips"><b>BLAST DAMAGE</b><span>Grenades, Tesla Mines, Molotovs, Volatile Rounds and Critical Nova show their explosion or burn damage in the stat cells (BLAST DMG, BURN DMG, BLAST RADIUS, POOL RADIUS). Every explosion shows its damage numbers over each infected it hits.</span></div>`;
  }

  /** Tutorial briefing overlays: device-tailored controls, the real-art infected bestiary and the powerup cards. */
  showTutorialBriefing(kind: BriefKind, step: number, total: number) {
    const g = this.game;
    const p = g.profile;
    const touch = !!g.touch?.enabled;
    const titles: Record<BriefKind, string> = { controls: 'CONTROLS &amp; KEYBINDS', bestiary: 'INFECTED BESTIARY', powerups: 'POWERUPS &amp; DROPS', economy: 'SHOP, RARITY &amp; LOADOUT', research: 'RESEARCH SCIENTIST' };
    const intros: Record<BriefKind, string> = {
      controls: touch ? 'Detected device: TOUCH SCREEN. These are your on-screen controls.' : 'Detected device: KEYBOARD + MOUSE. These are your keybinds.',
      bestiary: 'Every card shows the real in-game infected, what it does, its special ability and its base stats. Health is not listed because it scales with danger.',
      powerups: 'Everything an infected can drop is listed here with its real in-game look. Walk near loot to pull it in; walls block pickups.',
      economy: 'Every system outside the fight: coins, heads, the shop and its tabs, rarity, locked weapons, loadout, ultimates, global upgrades, training, run supplies, relics, revives and charms.',
      research: 'Doctor Voss in the shop RESEARCH tab turns zombie heads and coins into weapon phases. Phases make owned weapons stronger and unlock locked weapons in the shop.',
    };
    const head = `<header class="brief-head"><span class="eyebrow">TRAINING // BRIEFING ${step + 1} / ${total}</span>
        <h2>${titles[kind]}</h2>
        <p>${intros[kind]}</p></header>`;
    const kb = (a: BindAction) => keyLabel(this.game.input.bind(a));
    let body = '';
    if (kind === 'controls') {
      const rows = touch
        ? [
            ['LEFT STICK', 'Move the survivor. Push far to run.'],
            ['DRAG RIGHT', 'Aim, focus fire and throw utility at that point.'],
            ['SLOT CARDS', 'Tap a card in the weapon dock to pick primary, sidearm, melee or utility.'],
            ['RELOAD', 'Reload the selected gun. No shooting while reloading; switching weapons cancels it.'],
            ['MELEE', 'Quick-use melee at the nearest infected.'],
            ['UTILITY', 'Quick-use utility at your aim point.'],
            ['SWAP', 'Switch between primary and sidearm.'],
            ['SLOT', 'Cycle main trigger: guns → melee → utility.'],
            ['ULT', 'Unleash your ultimate when the bar is full.'],
            ['SHOP / PAUSE', 'Top-right buttons open the field shop and pause the run.'],
            ['UPGRADES', 'Tap one of the three cards to choose it.'],
          ]
        : [
            [`${kb('moveUp')} ${kb('moveLeft')} ${kb('moveDown')} ${kb('moveRight')} / ARROWS`, 'Move the survivor.'],
            ['LMB', 'Focus fire on the threat nearest the cursor.'],
            [`${kb('slotPrimary')} ${kb('slotSecondary')} ${kb('slotMelee')} ${kb('slotUtility')}`, 'Select primary, sidearm, melee or utility directly.'],
            ['MOUSE WHEEL', 'Cycle equipment slots: primary → sidearm → melee → utility.'],
            [`${kb('swap')} / TAB`, 'Swap between primary and sidearm.'],
            [kb('reload'), 'Reload the selected gun. You cannot shoot while reloading; switching weapons cancels the reload.'],
            [kb('melee'), 'Quick-use melee at the nearest infected.'],
            [`${kb('utility')} / RMB`, 'Quick-use utility at the cursor.'],
            [kb('cycleSlot'), 'Cycle main trigger: guns → melee → utility.'],
            [kb('ultimate'), 'Unleash your ultimate when the bar is full.'],
            [kb('autoFire'), 'Toggle auto-fire on / off.'],
            [`${kb('shop')} / ${kb('pause')}`, 'Open the field shop / pause the run. Esc always works too.'],
            [`${kb('upgrade1')} ${kb('upgrade2')} ${kb('upgrade3')} / ${kb('reroll')}`, 'Pick an upgrade card / reroll it.'],
          ];
      body = `<div class="brief-controls">${rows.map(([k, v]) => `<div class="brief-row"><kbd>${escapeHtml(k)}</kbd><span>${escapeHtml(v)}</span></div>`).join('')}</div>
        <div class="brief-tips"><b>KILLSTREAK</b><span>Each infected kill adds 1 to your killstreak. Kill again within 6 seconds to keep the chain alive; the glowing line shows the time left. Every 20 chained kills pays a coin bonus. Fast kills add extra ultimate charge and headshots add more. The chain resets after 6 seconds without a kill.</span></div>
        <div class="brief-tips"><b>ULTIMATE &amp; MORE</b><span>Kills (+0.32), fast chains, charms (+0.55 per charm point), headshots (+0.18), bosses (+10) and revives (+15) charge the ultimate bar. Press ${escapeHtml(kb('ultimate'))} (or tap ULT) when it is full. Buy and equip 8 ultimates in Shop → ULTIMATES. Auto-fire is ON by default (${escapeHtml(kb('autoFire'))} toggles). Nightmare caps at 99% — break it after 20:00 with 650 kills for MAXIMUM 100%.</span></div>
        ${touch ? '' : `<div class="brief-tips kb-only"><b>KEYBINDS</b><span>Every desktop key can be changed in SETTINGS → KEYBINDS. Unbound mouse controls stay fixed: LMB focus fire, RMB utility, wheel slot cycle. Enter continues menus and Esc goes back.</span></div>`}`;
    } else if (kind === 'bestiary') {
      body = `<div class="brief-bestiary">${this.enemyCardsHtml()}</div>
        <div class="brief-tips"><b>NOTE</b><span>Artwork is the real in-game sprite. Damage shown is base damage before danger scaling. Health is NOT shown because it scales with danger and Hardcore mode. Elites, Hunters and bosses drop far more coins, charms and zombie heads. Your shots can shoot enemy projectiles (acid globs, hunter orbs, turret shells) out of the air.</span></div>`;
    } else if (kind === 'powerups') {
      body = `<div class="brief-bestiary brief-powerups">${this.powerupCardsHtml()}</div>
      <div class="brief-tips"><b>DROPS</b><span>Coins and charms are pulled to you from far away. Coin Magnet and Charm Magnet upgrade cards increase that range even more, and Rapid Recovery speeds up out-of-combat regeneration. Ammo boxes and medkits are always picked up, even at full reserve or full health. Every boss drops a supply cache: 5–7 golden charms, a coin burst, 3–5 zombie heads, an ammo box and a medkit.</span></div>`;
    } else if (kind === 'economy') {
      const rarityLegend = (['starter', 'uncommon', 'rare', 'epic'] as const).map((r) => `<span style="--rc:${weaponRarityColor(r)}"><i></i>${r.toUpperCase()}</span>`).join('');
      const loadoutStrip = (['primary', 'secondary', 'melee', 'utility'] as SlotKey[]).map((slot) => {
        const w = WEAPONS[p.loadout[slot]] ?? WEAPONS.starter_pistol;
        return `<span class="ec-load-slot" style="--rc:${weaponRarityColor(w.rarity)}">${icon(w.icon)}<b>${escapeHtml(w.name)}</b><small>${SLOT_LABELS[slot]} · ${w.rarity.toUpperCase()}</small></span>`;
      }).join('');
      const concepts: { ic: string; title: string; text: string }[] = [
        { ic: 'coin', title: 'COINS', text: `Bank currency shared by every run. Every infected drops coins; elites and bosses drop far more. The first kill of each run pays a ${FIRST_KILL_BONUS} coin bonus. Coins stay in your bank when a run ends.` },
        { ic: 'head', title: 'ZOMBIE HEADS', text: 'Rare research currency. Every infected except Brood Eggs can drop a head; Elites and Hunters have a 40–50% chance and every boss drops at least one plus 3–5 in its supply cache. Doctor Voss trades heads and coins for weapon phases.' },
        { ic: 'shop', title: 'MAIN SHOP & FIELD SHOP', text: `The MAIN SHOP opens from the menu and sells permanent unlocks. The FIELD SHOP opens during a run with ${kb('shop')} or the SHOP button, adds SUPPLY and RELICS tabs, and those two tabs only last for the current run.` },
        { ic: 'stats', title: 'SHOP TABS', text: 'PRIMARY, SECONDARY, MELEE, UTILITY and ULTIMATES sell gear. GLOBAL sells permanent account upgrades. RESEARCH upgrades weapon phases. TRAINING sells marksman ranks. SUPPLY and RELICS are run-only. Weapon tabs list owned and locked weapons and mark the equipped one EQUIPPED.' },
        { ic: 'loadout', title: 'WEAPON RARITY', text: 'Weapons go STARTER → UNCOMMON → RARE → EPIC. Uncommon weapons are the cheaper beginner tier. Rare and epic weapons cost much more and usually hit harder. The shop weapon tabs and the loadout list sort weapons from low to high rarity and show each weapon’s stats on the card.' },
        { ic: 'lock', title: 'LOCKED WEAPONS', text: 'Most weapons start LOCKED. Raise the weapon named on the card to the listed phase at the Research Scientist, then buy the unlocked weapon with coins. Every locked card shows what it needs and your current phase. Raise one weapon to unlock a whole branch.' },
        { ic: 'loadout', title: 'LOADOUT', text: 'Four slots: primary, sidearm, melee and utility. Equip owned weapons in LOADOUT; a weapon bought in the shop is equipped at once. Survivor avatars are free, and you can recolor armor, trim, visor and scarf in LOADOUT → SURVIVOR AVATAR. Gun charms are cosmetic and bought with coins in LOADOUT.' },
        { ic: 'lightning', title: 'ULTIMATES', text: `Eight ultimates. Overdrive is free; unlock the rest in ULTIMATES and equip one. Kills, fast killstreaks, charms, headshots, bosses and revives charge the bar. Press ${kb('ultimate')} or tap ULT when it is full.` },
        { ic: 'research', title: 'GLOBAL UPGRADES', text: 'Ten permanent account-wide tracks: damage, health, fire rate, speed, armor, ultimate charge, coins, pickup radius, drop rates and revive discount. They work in every run and never reset.' },
        { ic: 'crosshair', title: 'MARKSMAN TRAINING', text: 'Permanent starting headshot chance in the TRAINING tab: +3% per rank, 10 ranks, capped at 90%. Headshot chance and headshot damage are separate stats.' },
        { ic: 'ammo', title: 'SUPPLY & RELICS (RUN ONLY)', text: 'SUPPLY refills ammo or health, or adds damage, fire rate and headshot chance for this run. RELICS raise the odds of Rare, Epic or Legendary upgrades, add a free reroll token, raise charm value, or reveal extra upgrade analysis for this run. Both reset when the run ends. You can always buy rerolls with coins on the upgrade screen; the price starts at 50 coins and rises exponentially.' },
        { ic: 'medkit', title: 'REVIVES & HARDCORE', text: `When you fall in a normal run you can pay bank coins to revive with 55% health. The first revive costs ${fmt(REVIVE_FIRST_COST)} coins and each later revive costs ×${REVIVE_GROWTH} more (exponential). The Emergency Defibrillator global lowers the price. HARDCORE mode makes infected tougher (×1.5 health, ×1.4 damage), adds elites, pays ×1.4 coins and costs 50% more to revive.` },
        { ic: 'charm', title: 'TWO KINDS OF CHARMS', text: 'Green, red and gold charm pickups fill your upgrade bar and charge your ultimate. Gun charms in LOADOUT are cosmetic and change nothing.' },
      ];
      body = `<div class="brief-economy">
        <div class="brief-loadout"><span class="bl-cap">YOUR CURRENT LOADOUT</span><div class="bl-slots">${loadoutStrip}</div><span class="bl-bank">${icon('coin')} ${fmt(p.coins)} COINS · ${icon('head')} ${fmt(p.zombieHeads)} HEADS IN YOUR BANK</span></div>
        <div class="brief-concepts">${concepts.map((c) => `<article class="concept-card"><div class="cc-ico">${icon(c.ic)}</div><div><h4>${c.title}</h4><p>${c.text}</p></div></article>`).join('')}</div>
        <div class="brief-rarities"><span class="br-cap">WEAPON RARITY · LOW TO HIGH</span>${rarityLegend}</div>
        <div class="brief-tips"><b>ORDER</b><span>Shop weapon tabs and the loadout list run STARTER → UNCOMMON → RARE → EPIC. Every weapon card shows its stats: DMG, RATE, MAG, RESERVE, RANGE and RELOAD for guns; DMG, REACH, ARC, SWING, SWINGS and RECHARGE for melee; BLAST DMG and BLAST RADIUS (or BURN DMG, HEAL, SHOT DMG), CHARGES, RANGE and DELAY for utility. Owned cards show current-phase stats.</span></div>
      </div>`;
    } else {
      const phaseCard = (phase: number, name: string, desc: string) => {
        const pm = phaseMult(phase);
        const list = phase === 1
          ? '<li>Base damage, rate, magazine and reserve</li><li>No phase bonus yet</li>'
          : `<li>+${Math.round((pm.damage - 1) * 100)}% damage</li><li>+${Math.round((pm.fireRate - 1) * 100)}% fire rate · faster swings</li><li>+${Math.round((pm.mag - 1) * 100)}% magazine and reserve</li><li>−${Math.round((1 - pm.reload) * 100)}% reload time</li><li>+${pm.chargeBonus} melee swing / utility charge${pm.chargeBonus === 1 ? '' : 's'}</li>`;
        return `<div class="ph-card ph-${phase}"><span class="ph-tag">PHASE ${phase}</span><h4>${name}</h4><p>${desc}</p><ul>${list}</ul></div>`;
      };
      const sampleRarities = ['starter', 'uncommon', 'rare', 'epic'] as const;
      const costRows = sampleRarities.map((r) => {
        const w = sortWeaponsByRarity(WEAPON_LIST.filter((d) => !d.tutorialOnly && d.rarity === r))[0];
        const costText = (cost: ReturnType<typeof phaseUpgradeCost>) => (cost ? `${fmt(cost.coins)} + ${fmt(cost.heads)} heads` : '—');
        return `<div class="cost-row"><span style="color:${weaponRarityColor(r)}">${r.toUpperCase()}</span><b>${escapeHtml(w.name)}</b><em>${costText(phaseUpgradeCost(w, 1))}</em><em>${costText(phaseUpgradeCost(w, 2))}</em></div>`;
      }).join('');
      const slots: SlotKey[] = ['primary', 'secondary', 'melee', 'utility'];
      const tree = slots.map((slot) => {
        const deps = WEAPON_LIST.filter((w) => w.slot === slot && !w.tutorialOnly && w.requires);
        const rows = deps.map((w) => {
          const need = WEAPONS[w.requires!.weaponId];
          return `<span class="ut-row" style="--rc:${weaponRarityColor(w.rarity)}">${icon(w.icon)}<b>${escapeHtml(w.name)}</b><small>${escapeHtml(need.name)} → PHASE ${w.requires!.phase}</small></span>`;
        }).join('');
        return `<div class="ut-col"><h5>${SLOT_LABELS[slot]}</h5>${rows}</div>`;
      }).join('');
      body = `<div class="research-brief">
        <div class="rb-card"><div class="rb-ava">${icon('research')}</div><div><span class="eyebrow">RESEARCH SCIENTIST // DOCTOR VOSS</span><h4>WHO HE IS &amp; WHAT HE DOES</h4><p>Doctor Voss runs the <b>RESEARCH</b> tab in the SHOP. He only upgrades weapons you already own. Bring him coins and zombie heads and he raises one weapon by one phase, from Phase 1 to Phase 2, then to Phase 3.</p></div></div>
        <div class="rb-bank"><span>${icon('coin')} <b>${fmt(p.coins)}</b> COINS</span><span>${icon('head')} <b>${fmt(p.zombieHeads)}</b> ZOMBIE HEADS</span><small>Heads drop rarely from common infected, often from Elites (40%) and Hunters (50%), and every boss drops one plus 3–5 in its supply cache.</small></div>
        <div class="ph-cards">${phaseCard(1, 'BASE FORM', 'Every weapon starts here.')}${phaseCard(2, 'ENHANCED', 'First upgrade.')}${phaseCard(3, 'APEX FORM', 'Final upgrade.')}</div>
        <div class="rb-section"><h5>PHASE COSTS · COINS + ZOMBIE HEADS</h5>
          <div class="cost-table"><div class="cost-row cost-head"><span>RARITY</span><b>EXAMPLE</b><em>PHASE 1 → 2</em><em>PHASE 2 → 3</em></div>${costRows}</div>
          <p class="rb-fine">Rarer weapons cost more. Upgrading to Phase 3 costs about 2.5× the Phase 1 → 2 upgrade. The exact price is always on the card in RESEARCH.</p>
        </div>
        <div class="rb-section"><h5>WHAT EACH PHASE UNLOCKS · LOCKED WEAPONS BECOME BUYABLE AT THE LISTED PHASE</h5>
          <div class="unlock-tree">${tree}</div>
        </div>
        <div class="brief-tips"><b>HOW TO USE IT</b><span>Open SHOP → RESEARCH, find an owned weapon and press UPGRADE TO PHASE 2 or 3. Phase bonuses apply to that weapon in every run. When a phase unlocks a locked weapon, buy it with coins in its shop tab. Each locked weapon card shows the requirement, your current phase and its coin price, and each RESEARCH card shows what the next phase unlocks.</span></div>
      </div>`;
    }
    this.setOverlay(
      `<div class="screen pane-screen brief-screen">
        ${head}
        <div class="brief-body">${body}</div>
        <div class="brief-foot"><button class="btn primary wide" type="button" data-action="tutorial-next">${icon('check')} CONTINUE <kbd>ENTER</kbd></button></div>
      </div>`,
      'briefing',
    );
    if (kind === 'bestiary' || kind === 'powerups') this.paintArt(kind, 'briefing');
  }

  /** Paints the real in-game sprites into briefing or Codex canvases (bestiary infected and powerup pickups). */
  private paintArt(kind: 'bestiary' | 'powerups', screen: 'briefing' | 'codex') {
    const paint = () => {
      if (this.overlay.dataset.screen !== screen) return;
      if (kind === 'bestiary') {
        this.overlay.querySelectorAll<HTMLCanvasElement>('canvas[data-enemy]').forEach((c) => drawEnemyPortrait(c, c.dataset.enemy as EnemyKind));
      } else if (kind === 'powerups') {
        this.overlay.querySelectorAll<HTMLCanvasElement>('canvas[data-pickup]').forEach((c) => drawPickupPreview(c, c.dataset.pickup as PickupKind));
      }
    };
    paint();
    window.requestAnimationFrame(paint);
  }

  // ─────────────── tutorial panel, announce, toast ───────────────

  showTutorial(info: TutorialInfo) {
    this.tutorial = info;
    const panel = this.$['tutorial-panel'];
    if (!panel) return;
    panel.classList.remove('hidden');
    this.$['tut-step'].textContent = `STEP ${info.step + 1} / ${info.total}`;
    this.$['tut-title'].textContent = info.title;
    const moveKeys = (['moveUp', 'moveLeft', 'moveDown', 'moveRight'] as BindAction[]).map((a) => keyLabel(this.game.input.bind(a))).join(' ');
    const resolve = (s: string) => s.replace(/\{moveKeys\}/g, moveKeys).replace(/\{reload\}/g, keyLabel(this.game.input.bind('reload')));
    this.$['tut-text'].textContent = resolve(info.text);
    this.$['tut-hint'].textContent = resolve(this.game.touch?.enabled ? (info.hintTouch ?? info.hint) : info.hint);
    this.$['tut-dots'].innerHTML = Array.from({ length: info.total }, (_, i) => `<i class="${i < info.step ? 'done' : i === info.step ? 'active' : ''}"></i>`).join('');
  }

  hideTutorial() {
    this.tutorial = null;
    this.$['tutorial-panel']?.classList.add('hidden');
    this.hideTutorialTour();
  }

  // ─────────────── guided HUD tour ───────────────

  /** True when the tour's Continue button has spawned (1 second after each callout appears). */
  tourContinueReady(): boolean {
    return this.tourActive && !!this.tourCalloutEl && performance.now() >= this.tourReadyAt;
  }

  private tourTargetRect(selector: string): DOMRect | null {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return null;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return null;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4 ? r : null;
  }

  /** Starts the HUD tour on the current tutorial step. Returns false when no HUD area is available. */
  showTutorialTour(step: number, total: number): boolean {
    this.hideTutorialTour();
    const touch = !!this.game.touch?.enabled;
    const showMap = this.game.profile.settings.showMinimap && !touch;
    this.tourSpots = TOUR_SPOTS.filter((s) => {
      if (s.touchOnly && !touch) return false;
      if (s.needsMinimap && !showMap) return false;
      return this.tourTargetRect(s.selector) !== null;
    });
    if (!this.tourSpots.length) return false;
    this.tourStep = step;
    this.tourTotal = total;
    this.tourIndex = 0;
    this.tourActive = true;
    const wrap = document.createElement('div');
    wrap.className = 'tut-tour';
    wrap.id = 'tut-tour';
    wrap.innerHTML = `<div class="tt-spot" id="tt-spot"></div><div class="tt-callout" id="tt-callout" role="dialog" aria-live="polite"></div>`;
    this.hud.appendChild(wrap);
    this.tourEl = wrap;
    this.tourSpotEl = wrap.querySelector<HTMLElement>('#tt-spot');
    this.tourCalloutEl = wrap.querySelector<HTMLElement>('#tt-callout');
    this.renderTourSpot();
    return true;
  }

  /** Replace {action} tokens in tour text with the current key labels. */
  private tourSpotText(text: string): string {
    const actions: Record<string, BindAction> = {
      ultimate: 'ultimate', shop: 'shop', pause: 'pause', autoFire: 'autoFire', reload: 'reload', swap: 'swap', cycleSlot: 'cycleSlot',
      melee: 'melee', utility: 'utility', slotPrimary: 'slotPrimary', slotSecondary: 'slotSecondary', slotMelee: 'slotMelee', slotUtility: 'slotUtility',
    };
    return text.replace(/\{([a-zA-Z0-9]+)\}/g, (m, k: string) => (actions[k] ? keyLabel(this.game.input.bind(actions[k])) : m));
  }

  private renderTourSpot() {
    const spot = this.tourSpots[this.tourIndex];
    const callout = this.tourCalloutEl;
    if (!spot || !callout) return;
    callout.dataset.side = spot.prefer;
    callout.innerHTML = `
      <div class="tt-head">
        <span class="tt-step">STEP ${this.tourStep + 1} / ${this.tourTotal} · HUD TOUR ${this.tourIndex + 1} / ${this.tourSpots.length}</span>
        <button class="tt-skip" type="button">SKIP TUTORIAL</button>
      </div>
      <div class="tt-bounce"><span class="tt-bounce-ic">${icon('arrow')}</span><b>${escapeHtml(spot.title)}</b></div>
      <p class="tt-text">${escapeHtml(this.tourSpotText(this.game.touch?.enabled && spot.textTouch ? spot.textTouch : spot.text))}</p>
      <div class="tt-foot">
        <span class="tt-hint">READ THE TIP…</span>
        <button class="tt-next" type="button" disabled>${icon('check')} CONTINUE <kbd>ENTER</kbd></button>
      </div>`;
    callout.querySelector('.tt-next')?.addEventListener('click', () => this.game.continueTutorialTour());
    callout.querySelector('.tt-skip')?.addEventListener('click', () => this.game.skipTutorial());
    this.tourReadyAt = performance.now() + 1000;
    this.tourLayoutTick = 0;
    this.layoutTutorialTour(true);
  }

  /** Shows the next tour callout, or closes the tour and returns false after the last one. */
  advanceTutorialTour(): boolean {
    if (!this.tourActive) return false;
    this.tourIndex += 1;
    if (this.tourIndex >= this.tourSpots.length) {
      this.hideTutorialTour();
      return false;
    }
    this.renderTourSpot();
    return true;
  }

  hideTutorialTour() {
    this.tourActive = false;
    this.tourEl?.remove();
    this.tourEl = null;
    this.tourSpotEl = null;
    this.tourCalloutEl = null;
    this.tourSpots = [];
  }

  /** Places the spotlight over the target HUD element and the bouncing callout in the nearest free space. */
  layoutTutorialTour(force = false) {
    const spot = this.tourSpots[this.tourIndex];
    if (!spot || !this.tourSpotEl || !this.tourCalloutEl) return;
    const target = document.querySelector<HTMLElement>(spot.selector);
    if (!target) return;
    const r = target.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const hudRect = this.hud.getBoundingClientRect();
    const pad = 5;
    const s = { left: r.left - hudRect.left - pad, top: r.top - hudRect.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
    const sp = this.tourSpotEl;
    sp.style.left = `${Math.round(s.left)}px`;
    sp.style.top = `${Math.round(s.top)}px`;
    sp.style.width = `${Math.round(s.width)}px`;
    sp.style.height = `${Math.round(s.height)}px`;
    const callout = this.tourCalloutEl;
    const vw = hudRect.width || window.innerWidth;
    const vh = hudRect.height || window.innerHeight;
    const cw = callout.offsetWidth || 330;
    const ch = callout.offsetHeight || 190;
    const gap = 14;
    const edge = 8;
    const pos = {
      right: { x: s.left + s.width + gap, y: s.top },
      left: { x: s.left - cw - gap, y: s.top },
      below: { x: s.left + s.width / 2 - cw / 2, y: s.top + s.height + gap },
      above: { x: s.left + s.width / 2 - cw / 2, y: s.top - ch - gap },
    };
    const order: Record<TourSpot['prefer'], (keyof typeof pos)[]> = {
      right: ['right', 'below', 'above', 'left'],
      left: ['left', 'below', 'above', 'right'],
      below: ['below', 'right', 'left', 'above'],
      above: ['above', 'right', 'left', 'below'],
    };
    const fits = (p: { x: number; y: number }) => p.x >= edge && p.y >= edge && p.x + cw <= vw - edge && p.y + ch <= vh - edge;
    let side: keyof typeof pos | null = order[spot.prefer].find((k) => fits(pos[k])) ?? null;
    let picked = side ? pos[side] : null;
    if (!picked) {
      // No side fits cleanly: clamp every candidate into the viewport and pick the one that hides the least.
      let bestScore = Infinity;
      for (const key of Object.keys(pos) as (keyof typeof pos)[]) {
        const p = pos[key];
        const x = clamp(p.x, edge, Math.max(edge, vw - cw - edge));
        const y = clamp(p.y, edge, Math.max(edge, vh - ch - edge));
        const ox = Math.max(0, Math.min(x + cw, s.left + s.width) - Math.max(x, s.left));
        const oy = Math.max(0, Math.min(y + ch, s.top + s.height) - Math.max(y, s.top));
        const score = ox * oy + Math.abs(x - p.x) * 2 + Math.abs(y - p.y) * 2;
        if (score < bestScore) { bestScore = score; picked = { x, y }; side = key; }
      }
    }
    if (!picked || !side) return;
    const x = clamp(picked.x, edge, Math.max(edge, vw - cw - edge));
    const y = clamp(picked.y, edge, Math.max(edge, vh - ch - edge));
    const key = `${Math.round(x)},${Math.round(y)},${side}`;
    if (force || callout.dataset.pos !== key) {
      callout.dataset.pos = key;
      callout.dataset.side = side;
      callout.style.left = `${Math.round(x)}px`;
      callout.style.top = `${Math.round(y)}px`;
    }
  }

  /** Reveals the Continue button one second after a callout appears and keeps the callout anchored. */
  private tickTutorialTour(dt: number) {
    if (!this.tourActive || !this.tourCalloutEl) return;
    if (performance.now() >= this.tourReadyAt) {
      const btn = this.tourCalloutEl.querySelector<HTMLButtonElement>('.tt-next');
      if (btn && btn.disabled) {
        btn.disabled = false;
        btn.classList.add('show');
        const hint = this.tourCalloutEl.querySelector<HTMLElement>('.tt-hint');
        if (hint) hint.textContent = this.game.touch?.enabled ? 'TAP CONTINUE' : 'PRESS ENTER OR CLICK CONTINUE';
        this.layoutTutorialTour(true);
      }
    }
    this.tourLayoutTick -= dt;
    if (this.tourLayoutTick <= 0) {
      this.tourLayoutTick = 0.2;
      this.layoutTutorialTour(false);
    }
  }

  announce(kicker: string, title: string, subtitle: string, tone: 'area' | 'boss' | 'gold' | 'danger' | 'info' = 'area', duration = 2.6) {
    const el = this.$['announce'];
    if (!el) return;
    // Any new banner takes ownership of the screen: never leave old boss letterbox bars behind.
    this.hideBossCinematic();
    this.$['announce-kicker'].textContent = kicker;
    this.$['announce-title'].textContent = title;
    this.$['announce-sub'].textContent = subtitle;
    el.className = `announce tone-${tone}`;
    // restart CSS animation
    void el.offsetWidth;
    el.classList.add('show');
    if (this.announceTimer) window.clearTimeout(this.announceTimer);
    const ms = Math.max(0.5, duration) * 1000;
    this.bannerUntil = performance.now() + ms;
    if (tone === 'boss') {
      this.hud.classList.add('boss-cinematic');
      this.$['boss-intro-bars']?.classList.remove('hidden');
    }
    this.announceTimer = window.setTimeout(() => {
      el.classList.remove('show');
      this.hideBossCinematic();
    }, ms);
  }

  /** True while an announcement banner owns the screen (suppresses area callouts). */
  isBannerActive() {
    return performance.now() < this.bannerUntil;
  }

  hideBossCinematic() {
    this.hud.classList.remove('boss-cinematic');
    this.$['boss-intro-bars']?.classList.add('hidden');
  }

  /** Slim banner under the danger meter that names the weather event that just started. */
  showWeatherAlert(kind: WeatherKind) {
    const el = this.$['weather-alert'];
    if (!el) return;
    const def = WEATHER_DEFS[kind];
    const iconEl = this.$['wa-icon'];
    if (iconEl) iconEl.innerHTML = icon(WEATHER_ICON[kind] ?? 'weatherClear');
    this.setText('wa-kicker', `WEATHER EVENT // ${def.eventTag}`);
    this.setText('wa-title', def.label);
    this.setText('wa-sub', def.effect);
    el.className = `weather-alert tone-${kind}`;
    void el.offsetWidth;
    el.classList.add('show');
    el.classList.remove('hidden');
    if (this.weatherAlertTimer) window.clearTimeout(this.weatherAlertTimer);
    this.weatherAlertTimer = window.setTimeout(() => {
      el.classList.remove('show');
      this.weatherAlertTimer = window.setTimeout(() => el.classList.add('hidden'), 400);
    }, 5600);
  }

  hideWeatherAlert() {
    const el = this.$['weather-alert'];
    if (this.weatherAlertTimer) window.clearTimeout(this.weatherAlertTimer);
    this.weatherAlertTimer = null;
    if (el) {
      el.classList.remove('show');
      el.classList.add('hidden');
    }
  }

  toast(text: string, tone: 'info' | 'good' | 'warn' | 'danger' | 'gold' = 'info', iconName = 'info') {
    const el = document.createElement('div');
    el.className = `toast tone-${tone}`;
    el.innerHTML = `<span class="toast-ico">${icon(iconName)}</span><span class="toast-text">${escapeHtml(text)}</span>`;
    this.toastLayer.appendChild(el);
    while (this.toastLayer.children.length > 4) this.toastLayer.firstElementChild?.remove();
    window.setTimeout(() => {
      el.classList.add('out');
      window.setTimeout(() => el.remove(), 350);
    }, 3800);
  }

  showHud(show: boolean) {
    this.hud.classList.toggle('hidden', !show);
    if (show) {
      this.game.touch?.layout();
      window.requestAnimationFrame(() => this.game.touch?.layout());
    }
  }

  hideHud() {
    this.showHud(false);
  }

  // ─────────────── events ───────────────

  private onOverlayClick(e: MouseEvent) {
    const target = e.target as HTMLElement | null;
    const touchBtn = target?.closest<HTMLElement>('[data-setting-touch]');
    if (touchBtn && !target?.closest('[data-action]')) {
      const q = touchBtn.dataset.settingTouch as TouchMode;
      const g = this.game;
      if (q && g.profile.settings.touchControls !== q) {
        g.audio.unlock();
        g.audio.play('click');
        g.setSetting('touchControls', q);
        this.renderSettings();
      }
      return;
    }
    const gfxBtn = target?.closest<HTMLElement>('[data-setting-graphics]');
    if (gfxBtn && !target?.closest('[data-action]')) {
      const q = gfxBtn.dataset.settingGraphics as GraphicsQuality;
      const g = this.game;
      if (q && g.profile.settings.graphics !== q) {
        g.audio.unlock();
        g.audio.play('click');
        g.setSetting('graphics', q);
        this.renderSettings();
      }
      return;
    }
    const btn = target?.closest<HTMLElement>('[data-action]');
    if (!btn) {
      // Tapping or clicking anywhere on the title screen starts the game.
      if (this.overlay.dataset.screen === 'title') this.game.confirmTitle();
      return;
    }
    if (btn.hasAttribute('disabled')) return;
    const action = btn.dataset.action;
    const g = this.game;
    g.audio.unlock();
    if (action !== 'rebind' && this.capturingBind) {
      this.capturingBind = null;
      this.bindNotice = '';
      g.input.captureMode = false;
    }
    switch (action) {
      case 'title-start': g.confirmTitle(); break;
      case 'title-settings': g.openSettings('title'); break;
      case 'play': g.startRun(); break;
      case 'continue-run':
        if (!g.continueSavedRun()) {
          g.audio.play('error');
          g.ui.toast('Saved run could not be loaded.', 'warn');
          g.enterMenu();
        }
        break;
      case 'claim-daily': g.claimDailyReward(); break;
      case 'claim-contract': {
        const idx = Number(btn.dataset.index);
        if (Number.isFinite(idx)) g.claimContract(idx);
        break;
      }
      case 'tutorial': g.startTutorial(); break;
      case 'upgrade-phase': {
        const id = btn.dataset.id;
        if (id) g.upgradeWeaponPhase(id);
        break;
      }
      case 'loadout': g.showScreen('loadout'); break;
      case 'codex': g.openCodex('menu'); break;
      case 'pause-codex': g.openCodex('paused'); break;
      case 'codex-back': g.closeCodex(); break;
      case 'codex-tab': {
        const tab = btn.dataset.tab as CodexTab | undefined;
        if (tab) {
          g.audio.play('click');
          this.showCodex(tab);
        }
        break;
      }
      case 'shop': g.showScreen('shop'); break;
      case 'stats': g.showScreen('stats'); break;
      case 'settings': g.showScreen('settings'); break;
      case 'back':
        if (this.overlay.dataset.screen === 'settings') g.closeSettings();
        else g.enterMenu();
        break;
      case 'loadout-tab': {
        const slot = btn.dataset.slot as SlotKey | 'charm' | undefined;
        if (slot) {
          this.loadoutTab = slot;
          g.audio.play('click');
          this.showLoadout();
        }
        break;
      }
      case 'equip': {
        const slot = btn.dataset.slot as SlotKey;
        const id = btn.dataset.id;
        if (slot && id) g.equipFromLoadout(slot, id);
        break;
      }
      case 'equip-avatar': {
        const id = btn.dataset.id;
        if (id) g.equipAvatar(id);
        break;
      }
      case 'avatar-colors-reset':
        g.resetAvatarColors();
        break;
      case 'equip-charm': {
        const id = btn.dataset.id;
        if (id) g.equipCharm(id);
        break;
      }
      case 'buy-charm': {
        const id = btn.dataset.id;
        if (id) g.buyCharm(id);
        break;
      }
      case 'goto-shop':
        this.shopCategory = (btn.dataset.cat as ShopCategory) || 'primary';
        g.showScreen('shop');
        break;
      case 'shop-cat': {
        const cat = btn.dataset.cat as ShopCategory;
        if (cat) {
          this.shopCategory = cat;
          g.audio.play('click');
          this.showShop(this.shopInRun);
        }
        break;
      }
      case 'buy': {
        const id = btn.dataset.id;
        if (id) g.buyShopItem(id);
        break;
      }
      case 'close-shop':
        g.closeShop();
        break;
      case 'rebind': {
        const bind = btn.dataset.bind as BindAction | undefined;
        if (bind && bind in g.input.binds) {
          this.capturingBind = bind;
          this.bindNotice = '';
          g.input.captureMode = true;
          this.renderSettingsKeepScroll();
        }
        break;
      }
      case 'reset-keybinds':
        this.capturingBind = null;
        this.bindNotice = '';
        g.input.captureMode = false;
        g.resetKeybinds();
        this.renderSettingsKeepScroll();
        break;
      case 'resume': g.resumeGame(); break;
      case 'pause-shop': g.openShopInRun(); break;
      case 'pause-settings': g.openSettings('paused'); break;
      case 'toggle-compact':
        g.setSetting('compactHud', !g.profile.settings.compactHud);
        this.showPause();
        break;
      case 'restart': g.restartRun(); break;
      case 'pause-quit': g.saveAndQuitToMenu(); break;
      case 'to-menu': g.exitToMenu(); break;
      case 'pick-upgrade': {
        const idx = Number(btn.dataset.index);
        if (Number.isFinite(idx)) g.selectUpgrade(idx);
        break;
      }
      case 'reroll-upgrade':
        g.rerollUpgrade();
        break;
      case 'reroll-token':
        g.rerollUpgrade(true);
        break;
      case 'death-shop':
        g.openShopFromDeath();
        break;
      case 'revive':
        g.reviveRun();
        break;
      case 'tutorial-next':
        g.continueTutorialBrief();
        break;
      case 'start-run':
        g.startRun();
        break;
      case 'replay-tutorial':
        g.startTutorial();
        break;
      case 'reset-progress':
        this.resetConfirm = true;
        g.audio.play('click');
        this.renderSettings();
        break;
      case 'reset-cancel':
        this.resetConfirm = false;
        g.audio.play('click');
        this.renderSettings();
        break;
      case 'reset-confirm':
        g.resetProgress();
        break;
      default:
        break;
    }
  }

  private onOverlayInput(e: Event) {
    const target = e.target as HTMLInputElement | null;
    if (!target) return;
    if (target.matches('[data-setting-range]')) {
      const key = target.dataset.settingRange as 'masterVolume' | 'sfxVolume' | 'ambienceVolume';
      this.game.setSetting(key, Number(target.value) / 100);
      const out = target.parentElement?.querySelector<HTMLElement>('.range-val');
      if (out) out.textContent = `${target.value}%`;
    }
    if (target.matches('[data-avatar-color]')) {
      const key = target.dataset.avatarColor as keyof AvatarColors;
      if (!key || !AVATAR_COLOR_RE.test(target.value)) return;
      this.game.setAvatarColor(key, target.value);
      this.syncAvatarEditor();
    }
  }

  /** Updates the avatar preview, tab and badges in place while colors change (keeps scroll position). */
  private syncAvatarEditor() {
    const p = this.game.profile;
    const cur = resolveAvatar(p);
    const setVars = (el: HTMLElement | null) => {
      if (!el) return;
      el.style.setProperty('--suit', cur.suit);
      el.style.setProperty('--trim', cur.trim);
      el.style.setProperty('--visor', cur.visor);
      el.style.setProperty('--scarf', cur.scarf);
      el.style.setProperty('--glow', cur.glow);
    };
    this.overlay.querySelectorAll<HTMLElement>('.avatar-preview-big').forEach((el) => setVars(el));
    const detail = this.overlay.querySelector<HTMLElement>('.ld-detail');
    if (detail) detail.style.setProperty('--rc', cur.glow);
    const badge = detail?.querySelector<HTMLElement>('.ld-detail-rarity');
    if (badge) { badge.textContent = 'CUSTOM AVATAR'; badge.style.color = cur.glow; }
    const cap = this.overlay.querySelector<HTMLElement>('.ava-colors-cap');
    if (cap) cap.textContent = 'CUSTOM COLORS · ACTIVE';
    const tab = this.overlay.querySelector<HTMLElement>('.ld-tab-avatar b');
    if (tab) tab.textContent = `${cur.name} · CUSTOM`;
    const card = this.overlay.querySelector<HTMLElement>('.avatar-card.equipped');
    if (card) {
      card.style.setProperty('--rc', cur.glow);
      setVars(card.querySelector<HTMLElement>('.avatar-preview'));
      const label = card.querySelector<HTMLElement>('.ld-rarity');
      if (label) { label.textContent = 'CUSTOM'; label.style.color = cur.glow; }
    }
    const reset = this.overlay.querySelector<HTMLButtonElement>('[data-action="avatar-colors-reset"]');
    if (reset) reset.disabled = false;
  }

  private onOverlayChange(e: Event) {
    const target = e.target as HTMLInputElement | null;
    if (!target) return;
    if (target.matches('[data-setting-toggle]')) {
      const key = target.dataset.settingToggle as 'screenShake' | 'damageNumbers' | 'showMinimap' | 'compactHud' | 'autoFire' | 'hardcore';
      this.game.setSetting(key, target.checked);
      if (key === 'hardcore') {
        this.game.ui.toast(this.game.profile.settings.hardcore ? 'Hardcore mode ON for your next run.' : 'Hardcore mode OFF.', this.game.profile.settings.hardcore ? 'danger' : 'info', 'skull');
      }
    }
  }

  // ─────────────── HUD live updates ───────────────

  private setText(id: string, text: string) {
    if (this.cache[id] === text) return;
    this.cache[id] = text;
    const el = this.$[id];
    if (el) el.textContent = text;
  }

  private setHtml(id: string, html: string) {
    if (this.cache[id] === html) return;
    this.cache[id] = html;
    const el = this.$[id];
    if (el) el.innerHTML = html;
  }

  updateHud(game: Game) {
    const run = game.run;
    if (!run) return;
    const p = game.player;
    // Vitals
    const hpPct = clamp(run.health / run.maxHealth, 0, 1);
    const fill = this.$['hud-hp-fill'];
    if (fill) {
      fill.style.width = `${hpPct * 100}%`;
      fill.classList.toggle('low', hpPct < 0.35);
      fill.classList.toggle('mid', hpPct >= 0.35 && hpPct < 0.65);
    }
    this.setText('hud-hp-text', String(Math.ceil(run.health)));
    const vt = document.querySelector('.vitals-title');
    if (vt) vt.textContent = `SURVIVOR // ${resolveAvatar(game.profile).codename}`;
    const hpNum = this.$['hud-hp-text']?.parentElement;
    if (hpNum) {
      const small = hpNum.querySelector('small');
      const t = `/ ${Math.round(run.maxHealth)}`;
      if (small && small.textContent !== t) small.textContent = t;
    }
    const low = hpPct < 0.35;
    if (this.$['hud-adrenaline']) {
      const show = low && p.alive;
      this.$['hud-adrenaline'].classList.toggle('hidden', !show);
      this.setText('hud-adrenaline', run.stats.adrenalineMove > 0 ? `ADRENALINE +${Math.round(run.stats.adrenalineMove * 100)}%` : 'LOW HEALTH');
    }
    // Passive regeneration pill: shown while out of combat and not at full health.
    const regenOn = p.alive && run.health > 0 && run.health < run.maxHealth - 0.5 && run.regenDelay <= 0;
    this.$['hud-regen']?.classList.toggle('hidden', !regenOn);
    if (regenOn) this.setText('hud-regen', `REGEN +${(REGEN_RATE * 100 * run.stats.healingMult * run.stats.regenMult).toFixed(1)}%/s`);
    fill?.classList.toggle('regen', regenOn);

    // Weather
    const wIconKey = WEATHER_ICON[game.weather.target] ?? 'weatherClear';
    const iconEl = this.$['hud-weather-icon'];
    if (iconEl && this.iconCache['weather'] !== wIconKey) {
      this.iconCache['weather'] = wIconKey;
      iconEl.innerHTML = icon(wIconKey);
    }
    this.setText('hud-weather-label', game.weather.label);
    this.setText('hud-weather-blurb', game.weather.blurb);

    // Danger meter
    const d = game.difficulty;
    const dangerFill = clamp(d.displayFill(), 0.022, 1);
    const dColor = d.displayColor();
    const root = this.$['danger-root'];
    if (root) {
      root.style.setProperty('--dc', dColor);
      root.classList.toggle('hot', dangerFill > 0.66);
      root.classList.toggle('max-tier', d.current.maxTier);
      root.classList.toggle('hardcore', run.hardcore);
    }
    this.$['hud-hardcore']?.classList.toggle('hidden', !run.hardcore);
    this.setText('danger-label', d.displayLabel());
    const df = this.$['danger-fill'];
    if (df) {
      df.style.width = `${Math.max(2.2, dangerFill * 100)}%`;
      df.style.background = `linear-gradient(90deg, ${dColor}aa, ${dColor})`;
      df.style.boxShadow = `0 0 14px ${dColor}88`;
    }
    this.setText('danger-pct', `${Math.round(dangerFill * 100)}%`);

    // Boss bar
    const boss = game.enemies.find((e) => e.boss && !e.dead);
    const bossWrap = this.$['boss-wrap'];
    if (boss && boss.boss) {
      const b = boss.boss;
      bossWrap?.classList.remove('hidden');
      const pct = clamp(boss.hp / boss.maxHp, 0, 1);
      const bf = this.$['boss-fill'];
      if (bf) {
        bf.style.width = `${pct * 100}%`;
        bf.style.background = `linear-gradient(90deg, ${b.def.accent}cc, ${b.def.glow})`;
      }
      this.setText('boss-name', b.def.name);
      this.setText('boss-title-tag', b.def.title);
      this.setText('boss-phase', `PHASE ${b.phase} / ${b.maxPhase}`);
      this.setText('boss-ability', `${b.def.abilityName}  ·  ${b.def.subtitle}`);
      const segKey = `${b.id}:${b.maxPhase}`;
      if (this.bossSegKey !== segKey) {
        this.bossSegKey = segKey;
        const marks = b.maxPhase === 3 ? [33, 66] : [50];
        const segs = this.$['boss-segs'];
        if (segs) {
          segs.innerHTML = marks.map((m) => `<i style="left:${m}%"></i>`).join('');
        }
      }
      bossWrap?.classList.toggle('enraged', b.phase >= 2);
    } else {
      bossWrap?.classList.add('hidden');
      if (this.bossSegKey) this.bossSegKey = '';
    }

    // Timer / coins / kills / next boss
    this.setText('hud-timer', formatTime(run.elapsed));
    this.setText('hud-coins', fmt(game.profile.coins));
    this.setText('hud-heads', fmt(game.profile.zombieHeads));
    this.setText('hud-kills', fmt(run.kills));
    const nextEl = this.$['hud-next-boss'];
    if (nextEl) {
      const bossesAlive = game.enemies.filter((e) => e.boss && !e.dead).length;
      const maxGate = run.mode === 'normal' && run.elapsed >= DANGER_FULL_AT && run.kills < MAX_TIER_KILLS ? ` · MAX IN ${MAX_TIER_KILLS - run.kills} KILLS` : '';
      if (run.mode === 'tutorial') {
        this.setText('hud-next-boss', 'TRAINING SIMULATION');
      } else if (bossesAlive > 0) {
        this.setText('hud-next-boss', `BOSS ENCOUNTER ACTIVE${bossesAlive > 1 ? ` ×${bossesAlive}` : ''}${maxGate}`);
      } else {
        const entry = bossEntryAt(game.bossScheduleIndex);
        const remain = Math.max(0, entry.time - run.elapsed);
        const killsLeft = Math.max(0, entry.kills - run.kills);
        this.setText('hud-next-boss', `NEXT BOSS · ${BOSS_DEFS[entry.boss].name} · ${killsLeft} KILLS · ${formatTime(remain)}${entry.cycle > 0 ? ` · CYCLE ${entry.cycle + 1}` : ''}${maxGate}`);
      }
      nextEl.classList.toggle('soon', run.mode === 'normal' && bossesAlive === 0 && (run.kills >= bossEntryAt(game.bossScheduleIndex).kills - 5 || run.elapsed >= bossEntryAt(game.bossScheduleIndex).time - 15));
    }

    // Killstreak side panel: time-aware chain, 6 second window. The glowing line drains while the chain is alive.
    const ks = this.$['killstreak'];
    if (ks) {
      const active = game.streak > 0;
      ks.classList.toggle('active', active);
      ks.classList.toggle('hot', game.streak >= 20);
      ks.classList.toggle('blaze', game.streak >= 60);
      this.setText('ks-count', `×${game.streak}`);
      this.setText('ks-timer', active ? `${Math.max(0, game.streakTimer).toFixed(1)}s` : '6.0s');
      const ksFill = this.$['ks-fill'];
      if (ksFill) ksFill.style.width = `${active ? clamp(game.streakTimer / 6, 0, 1) * 100 : 0}%`;
    }

    // Ultimate bar: charged by kills, fast killstreaks, charms, headshots and bosses.
    const ultDef = run.ultimateDef;
    const ultPct = clamp(run.ultCharge / Math.max(1, ultDef.cost), 0, 1);
    const ultPanel = this.$['ult-panel'];
    if (ultPanel) {
      const ready = run.ultimateReady();
      ultPanel.classList.toggle('ready', ready);
      ultPanel.classList.toggle('active', run.ultActive > 0);
      ultPanel.style.setProperty('--uc', ultDef.color);
      const uf = this.$['ult-fill'];
      if (uf) uf.style.width = `${ultPct * 100}%`;
      this.setText('ult-pct', `${Math.floor(run.ultCharge)} / ${ultDef.cost}`);
      this.setText('ult-name', ultDef.name.toUpperCase());
      const boarding = run.gunshipTimer > 0 && (run.ultActiveMax - run.gunshipTimer) < 0.9;
      this.setText('ult-state', run.ultActive > 0 ? (boarding ? 'BOARDING HELI' : `ACTIVE · ${Math.ceil(run.ultActive)}s`) : ready ? (this.game.touch?.enabled ? 'READY · TAP ULT' : `READY · PRESS ${keyLabel(this.game.input.bind('ultimate'))}`) : run.mode === 'tutorial' ? 'TRAINING' : 'CHARGING');
    }

    // Charm bar
    const charmPct = clamp(run.charmProgress / Math.max(1, run.charmGoal), 0, 1);
    const cf = this.$['charm-fill'];
    if (cf) cf.style.width = `${charmPct * 100}%`;
    this.setText('charm-text', `${Math.floor(run.charmProgress)} / ${run.charmGoal}`);
    this.setText('charm-level', `LV ${run.charmLevel + 1}`);
    this.$['charm-row']?.classList.toggle('ready', run.pendingUpgrades > 0);

    // Slot chips + weapon card
    const cur = run.currentGun;
    const slot = run[cur];
    const rt = run.guns![cur];
    const chipKey = [
      run.primary.weaponId, run.primary.mag, run.primary.reserve, run.primary.reloading ? 1 : 0,
      run.secondary.weaponId, run.secondary.mag, run.secondary.reserve, run.secondary.reloading ? 1 : 0,
      run.melee.weaponId, run.utility.weaponId, run.utility.charges, cur, run.activeSlot,
      game.input.bind('slotPrimary'), game.input.bind('slotSecondary'), game.input.bind('slotMelee'), game.input.bind('slotUtility'),
    ].join('|');
    if (this.cache['chips'] !== chipKey) {
      this.cache['chips'] = chipKey;
      const chip = (key: 'primary' | 'secondary' | 'melee' | 'utility', label: string, hotkey: string, active: boolean) => {
        const cs = run[key];
        const cdef = WEAPONS[cs.weaponId];
        let ammo = '';
        if (key === 'primary' || key === 'secondary') {
          const gs = run[key];
          if (gs.reloading) ammo = `<em class="reloading">RELOAD</em>`;
          else ammo = `<b>${gs.mag}</b><span>/${gs.reserve}</span>`;
        } else if (key === 'utility') {
          ammo = `<b>${run.utility.charges}</b><span>/${run.utility.maxCharges}</span>`;
        }
        // Melee weapons use swings, not ammunition: the melee card never shows an ammo count.
        return `<button type="button" class="slot-chip ${active ? 'active' : ''} ${key}" data-slot="${key}" aria-pressed="${active}" title="${escapeHtml(label)} · ${escapeHtml(cdef.name)}">
          <span class="sc-key">${hotkey}</span>
          <span class="sc-ic">${icon(cdef.icon)}</span>
          <span class="sc-body"><small>${label}</small><b class="sc-name">${escapeHtml(cdef.name)}</b></span>
          ${ammo ? `<span class="sc-ammo">${ammo}</span>` : ''}
        </button>`;
      };
      this.$['slot-chips'].innerHTML =
        chip('primary', 'PRIMARY', keyLabel(game.input.bind('slotPrimary')), run.activeSlot === 'gun' && cur === 'primary') +
        chip('secondary', 'SIDEARM', keyLabel(game.input.bind('slotSecondary')), run.activeSlot === 'gun' && cur === 'secondary') +
        chip('melee', 'MELEE', keyLabel(game.input.bind('slotMelee')), run.activeSlot === 'melee') +
        chip('utility', 'UTILITY', keyLabel(game.input.bind('slotUtility')), run.activeSlot === 'utility');
    }
    // Weapon dock mode label: gun auto/manual fire or melee/utility active slot.
    const modeLabel = run.activeSlot === 'melee' ? `MELEE ACTIVE · ${keyLabel(game.input.bind('slotMelee'))}` : run.activeSlot === 'utility' ? `UTILITY ACTIVE · ${keyLabel(game.input.bind('slotUtility'))}` : game.profile.settings.autoFire ? `AUTO-FIRE · ${keyLabel(game.input.bind('autoFire'))}` : 'MANUAL FIRE · HOLD LMB';
    this.setText('wc-mode', modeLabel);
    this.$['wc-mode']?.classList.toggle('manual', run.activeSlot === 'gun' && !game.profile.settings.autoFire);
    this.$['wc-mode']?.classList.toggle('slot-alt', run.activeSlot !== 'gun');
    if (this.iconCache['wcicon'] !== rt.def.icon) {
      this.iconCache['wcicon'] = rt.def.icon;
      if (this.$['wc-icon']) this.$['wc-icon'].innerHTML = icon(rt.def.icon);
    }
    this.setText('wc-slot', `${SLOT_LABELS[cur]} // ${rt.def.codename}`);
    this.setText('wc-name', rt.def.name.toUpperCase());
    const tagKey = `${Math.round(run.stats.headshotChance * 100)}|${run.stats.headshotDamageMult.toFixed(2)}|${rt.projectiles}|${rt.pierce}|${rt.chain}|${rt.explodeRadius}|${rt.explodeFrac.toFixed(2)}|${rt.burst}`;
    if (this.cache['wctags'] !== tagKey) {
      this.cache['wctags'] = tagKey;
      const tags: string[] = [];
      tags.push(`HEADSHOT ${Math.round(run.stats.headshotChance * 100)}%`);
      tags.push(`HS ×${run.stats.headshotDamageMult.toFixed(2)}`);
      if (rt.projectiles > 1) tags.push(`${rt.projectiles} PROJ`);
      if (rt.pierce > 0) tags.push(`PIERCE ${rt.pierce}`);
      if (rt.chain > 0) tags.push(`CHAIN ${rt.chain}`);
      if (rt.explodeRadius > 0) tags.push(`EXPLOSION ${Math.round(rt.explodeFrac * 100)}% · ${rt.explodeRadius}px`);
      if (rt.burst > 1) tags.push(`${rt.burst}-ROUND BURST`);
      if (run.stats.ammoFreeChance > 0) tags.push(`SAVE ${Math.round(run.stats.ammoFreeChance * 100)}% AMMO`);
      this.$['wc-tags'].innerHTML = tags.map((t, i) => `<span class="${i < 2 ? 'hl' : ''}">${t}</span>`).join('');
    }
    const magEl = this.$['wc-mag'];
    if (magEl) {
      const t = String(slot.mag);
      if (this.cache['wcmag'] !== t) { this.cache['wcmag'] = t; magEl.textContent = t; }
      magEl.classList.toggle('low', slot.mag <= Math.max(1, Math.ceil(slot.maxMag * 0.2)));
      magEl.classList.toggle('empty', slot.mag === 0);
    }
    this.setText('wc-reserve', `/ ${slot.reserve}`);
    const rl = this.$['wc-reload'];
    const rfill = this.$['wc-reload-fill'];
    const rtext = this.$['wc-reload-text'];
    if (rl && rfill && rtext) {
      rl.classList.toggle('reloading', slot.reloading);
      rl.classList.toggle('empty', !slot.reloading && slot.mag === 0);
      const touch = !!this.game.touch?.enabled;
      const reloadKey = keyLabel(game.input.bind('reload'));
      if (slot.reloading) {
        const prog = 1 - clamp(slot.reloadTimer / Math.max(0.01, slot.reloadDuration), 0, 1);
        rfill.style.width = `${prog * 100}%`;
        this.setText('wc-reload-text', `RELOADING · ${Math.max(0, slot.reloadTimer).toFixed(1)}s`);
      } else {
        rfill.style.width = `${slot.mag === 0 ? 0 : 100}%`;
        if (slot.mag === 0 && slot.reserve === 0) this.setText('wc-reload-text', 'OUT OF AMMO — RELOAD OR SWITCH GEAR');
        else if (slot.mag === 0) this.setText('wc-reload-text', touch ? 'EMPTY — TAP RELOAD' : `EMPTY — PRESS ${reloadKey} TO RELOAD`);
        else if (slot.mag < slot.maxMag) this.setText('wc-reload-text', touch ? `TAP RELOAD  ·  ${slot.mag} / ${slot.maxMag}` : `${reloadKey} — RELOAD  ·  ${slot.mag} / ${slot.maxMag}`);
        else this.setText('wc-reload-text', touch ? 'MAGAZINE FULL  ·  TAP RELOAD' : `MAGAZINE FULL  ·  ${reloadKey} — RELOAD`);
      }
    }

    // Minimap
    const showMap = game.profile.settings.showMinimap;
    const br = this.$['hud-br'];
    if (br) br.style.display = showMap ? '' : 'none';
    this.minimapTimer -= game.lastDt;
    if (showMap && this.minimapCtx && this.minimapTimer <= 0 && this.overlay.dataset.screen !== 'settings') {
      this.minimapTimer = 0.08;
      this.drawMinimap(game);
    }
    const dist = districtAt(game.world, p.x, p.y);
    this.setText('minimap-district', dist.name);
    this.tickTutorialTour(game.lastDt);
  }

  private buildMinimapBase() {
    const c = document.createElement('canvas');
    c.width = 360;
    c.height = 246;
    const g = c.getContext('2d');
    if (!g) return;
    const sx = 360 / this.game.world.w;
    const sy = 246 / this.game.world.h;
    g.fillStyle = '#0a0f16';
    g.fillRect(0, 0, 360, 246);
    for (const d of this.game.world.districts) {
      g.fillStyle = d.area === 'park' ? 'rgba(57,121,88,0.36)' : d.area === 'evac' ? 'rgba(116,126,88,0.28)' : d.area === 'medical' ? 'rgba(62,130,158,0.25)' : d.area === 'commercial' ? 'rgba(150,108,62,0.26)' : d.area === 'industrial' ? 'rgba(124,98,68,0.24)' : 'rgba(92,112,132,0.25)';
      g.fillRect(d.x * sx, d.y * sy, d.w * sx, d.h * sy);
      g.strokeStyle = 'rgba(180,205,225,0.2)';
      g.lineWidth = 1;
      g.strokeRect(d.x * sx + 0.5, d.y * sy + 0.5, d.w * sx - 1, d.h * sy - 1);
    }
    for (const b of this.game.world.buildings) {
      g.fillStyle = 'rgba(9,13,18,0.92)';
      g.fillRect(b.x * sx, b.y * sy, Math.max(2, b.w * sx), Math.max(2, b.h * sy));
      g.strokeStyle = 'rgba(120,140,160,0.35)';
      g.strokeRect(b.x * sx + 0.5, b.y * sy + 0.5, Math.max(2, b.w * sx) - 1, Math.max(2, b.h * sy) - 1);
    }
    for (const v of this.game.world.vehicles) {
      g.fillStyle = 'rgba(110,130,150,0.4)';
      const swapped = Math.abs(Math.cos(v.rot)) < 0.5;
      const w = (swapped ? v.h : v.w) * sx;
      const h = (swapped ? v.w : v.h) * sy;
      g.fillRect(v.x * sx - w / 2, v.y * sy - h / 2, Math.max(1.5, w), Math.max(1.5, h));
    }
    // road center hint
    g.strokeStyle = 'rgba(220,195,110,0.18)';
    g.setLineDash([3, 4]);
    g.beginPath(); g.moveTo(0, 1070 * sy); g.lineTo(360, 1070 * sy); g.moveTo(1100 * sx, 0); g.lineTo(1100 * sx, 246); g.moveTo(2205 * sx, 0); g.lineTo(2205 * sx, 246); g.stroke();
    g.setLineDash([]);
    this.minimapImage = c;
  }

  private drawMinimap(game: Game) {
    const g = this.minimapCtx;
    if (!g || !this.minimapImage) return;
    const W = 360;
    const H = 246;
    const sx = W / game.world.w;
    const sy = H / game.world.h;
    g.clearRect(0, 0, W, H);
    g.drawImage(this.minimapImage, 0, 0);
    // No district text labels: the map is small and stays clean. The footer names your district.
    // Pickups
    for (const pk of game.pickups) {
      if (pk.kind === 'coin') continue;
      g.fillStyle = pk.kind === 'health' ? '#7af0b4' : pk.kind === 'ammo' ? '#ffd48a' : pk.kind === 'head' ? '#a8ff7a' : pk.kind === 'charm_gold' ? '#ffd24a' : pk.kind === 'charm_red' ? '#ff5e6a' : '#6cf09a';
      g.beginPath(); g.arc(pk.x * sx, pk.y * sy, 1.8, 0, Math.PI * 2); g.fill();
    }
    // Enemies
    for (const e of game.enemies) {
      if (e.dead) continue;
      if (e.boss) {
        g.fillStyle = e.boss.def.accent;
        g.beginPath(); g.arc(e.x * sx, e.y * sy, 5.5, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#ffffff'; g.lineWidth = 1.4; g.stroke();
      } else if (e.kind === 'elite' || e.kind === 'hunter') {
        g.fillStyle = e.kind === 'hunter' ? '#ff4d5a' : '#ffcf5a';
        g.beginPath(); g.arc(e.x * sx, e.y * sy, 3.4, 0, Math.PI * 2); g.fill();
      } else if (e.kind === 'turret') {
        g.fillStyle = '#ff8a3d';
        g.fillRect(e.x * sx - 2.5, e.y * sy - 2.5, 5, 5);
      } else if (e.kind === 'egg') {
        g.fillStyle = '#ff6ec7';
        g.fillRect(e.x * sx - 2, e.y * sy - 2, 4, 4);
      } else {
        g.fillStyle = '#ff5a52';
        g.beginPath(); g.arc(e.x * sx, e.y * sy, 2.2, 0, Math.PI * 2); g.fill();
      }
    }
    // Player
    const p = game.player;
    const px = p.x * sx;
    const py = p.y * sy;
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 5);
    // The player marker uses the equipped avatar's visor color (including custom colors).
    const av = resolveAvatar(game.profile);
    g.strokeStyle = `${av.visor}${Math.round(110 + pulse * 110).toString(16).padStart(2, '0')}`;
    g.lineWidth = 1.8;
    g.beginPath(); g.arc(px, py, 7 + pulse * 4, 0, Math.PI * 2); g.stroke();
    g.save();
    g.translate(px, py);
    g.rotate(p.aimAngle);
    g.fillStyle = av.visor;
    g.beginPath(); g.moveTo(7, 0); g.lineTo(-4, -4.5); g.lineTo(-1.5, 0); g.lineTo(-4, 4.5); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(6,12,18,0.9)'; g.lineWidth = 1.2; g.stroke();
    g.restore();
    // Viewport bounds
    const vw = game.cam.viewW * sx;
    const vh = game.cam.viewH * sy;
    g.strokeStyle = 'rgba(200,225,240,0.16)';
    g.lineWidth = 1;
    g.strokeRect(game.cam.x * sx - vw / 2, game.cam.y * sy - vh / 2, vw, vh);
    // frame corners
    g.strokeStyle = 'rgba(150,220,255,0.5)';
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(4, 14); g.lineTo(4, 4); g.lineTo(14, 4); g.moveTo(W - 14, 4); g.lineTo(W - 4, 4); g.lineTo(W - 4, 14); g.stroke();
  }
}
