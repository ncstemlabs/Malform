import type { BossId, SlotKey } from './types';
import { WEAPONS, STARTER_WEAPONS, normalizePhase } from '../data/weapons';
import { inflateCoins } from '../data/economy';
import { CHARMS, DEFAULT_CHARM, STARTER_CHARMS } from '../data/charms';
import { STARTER_ULTIMATES } from '../data/ultimates';
import { DEFAULT_AVATAR, AVATARS } from '../data/avatars';
import { DEFAULT_KEYBINDS, sanitizeKeybinds } from './keybinds';
import type { BindAction } from './keybinds';

export type GraphicsQuality = 'low' | 'medium' | 'high';
export const GRAPHICS_PRESETS: GraphicsQuality[] = ['low', 'medium', 'high'];
export type TouchMode = 'auto' | 'on' | 'off';
export const TOUCH_MODES: TouchMode[] = ['auto', 'on', 'off'];

export interface Settings {
  masterVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  screenShake: boolean;
  damageNumbers: boolean;
  showMinimap: boolean;
  graphics: GraphicsQuality;
  touchControls: TouchMode;
  compactHud: boolean;
  autoFire: boolean;
  hardcore: boolean;
  /** Desktop key bindings, one key code per action. */
  keybinds: Record<BindAction, string>;
}

export interface Stats {
  runs: number;
  deaths: number;
  bestTime: number;
  totalKills: number;
  totalCoinsEarned: number;
  totalCharms: number;
  totalHeadsEarned: number;
  bossesDefeated: number;
  bossKills: Record<BossId, number>;
  headshots: number;
  upgradesPicked: number;
  ultimatesUsed: number;
  revives: number;
}

export interface Profile {
  version: number;
  coins: number;
  /** Zombie heads brought to the Research Scientist in the shop. */
  zombieHeads: number;
  unlockedWeapons: string[];
  /** Weapon phase (mastery) per weapon id, 1 to 3. Missing entries are phase 1. */
  weaponPhases: Record<string, number>;
  loadout: Record<SlotKey, string>;
  headshotTraining: number;
  tutorialComplete: boolean;
  unlockedCharms: string[];
  equippedCharm: string;
  /** Selected survivor avatar id. */
  avatar: string;
  /** Ultimates unlocked permanently. */
  unlockedUltimates: string[];
  equippedUltimate: string;
  /** Permanent account-wide upgrade ranks. */
  globalUpgrades: Record<string, number>;
  stats: Stats;
  settings: Settings;
}

export const STORAGE_KEY = 'malform.profile.v1';
/** Version 2 resets every older save (new ultimate, global progression and avatar systems). */
export const PROFILE_VERSION = 2;
export const MAX_HEADSHOT_CHANCE = 0.9;
export const BASE_HEADSHOT_CHANCE = 0.15;
export const TRAINING_STEP = 0.03;
export const TRAINING_MAX_RANK = 10;

const defaultSettings = (): Settings => ({
  masterVolume: 0.8,
  sfxVolume: 0.85,
  ambienceVolume: 0.55,
  screenShake: true,
  damageNumbers: true,
  showMinimap: true,
  graphics: 'high',
  touchControls: 'auto',
  compactHud: false,
  autoFire: true,
  hardcore: false,
  keybinds: { ...DEFAULT_KEYBINDS },
});

const defaultStats = (): Stats => ({
  runs: 0,
  deaths: 0,
  bestTime: 0,
  totalKills: 0,
  totalCoinsEarned: 0,
  totalCharms: 0,
  totalHeadsEarned: 0,
  bossesDefeated: 0,
  bossKills: { colossus: 0, stalker: 0, broodmother: 0, abomination: 0, origin: 0 },
  headshots: 0,
  upgradesPicked: 0,
  ultimatesUsed: 0,
  revives: 0,
});

export const createDefaultProfile = (): Profile => ({
  version: PROFILE_VERSION,
  coins: 0,
  zombieHeads: 0,
  unlockedWeapons: [...STARTER_WEAPONS],
  weaponPhases: {},
  loadout: { primary: 'starter_pistol', secondary: 'backup_handgun', melee: 'knife', utility: 'grenade' },
  headshotTraining: 0,
  tutorialComplete: false,
  unlockedCharms: [...STARTER_CHARMS],
  equippedCharm: DEFAULT_CHARM,
  avatar: DEFAULT_AVATAR,
  unlockedUltimates: [...STARTER_ULTIMATES],
  equippedUltimate: STARTER_ULTIMATES[0],
  globalUpgrades: {},
  stats: defaultStats(),
  settings: defaultSettings(),
});

export const loadProfile = (): Profile => {
  const base = createDefaultProfile();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<Profile>;
    // Hard reset: every save from before the overhaul starts fresh.
    if (!parsed || parsed.version !== PROFILE_VERSION) return base;
    const p: Profile = {
      ...base,
      ...parsed,
      stats: { ...base.stats, ...(parsed.stats ?? {}), bossKills: { ...base.stats.bossKills, ...(parsed.stats?.bossKills ?? {}) } },
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
      loadout: { ...base.loadout, ...(parsed.loadout ?? {}) },
      globalUpgrades: { ...(parsed.globalUpgrades && typeof parsed.globalUpgrades === 'object' ? parsed.globalUpgrades : {}) },
    };
    p.version = PROFILE_VERSION;
    p.coins = Math.max(0, Number.isFinite(p.coins) ? Math.floor(p.coins) : 0);
    p.zombieHeads = Math.max(0, Number.isFinite(p.zombieHeads) ? Math.floor(p.zombieHeads) : 0);
    p.headshotTraining = Math.max(0, Math.min(TRAINING_MAX_RANK, Math.floor(p.headshotTraining || 0)));
    if (!GRAPHICS_PRESETS.includes(p.settings.graphics)) p.settings.graphics = 'high';
    if (!TOUCH_MODES.includes(p.settings.touchControls)) p.settings.touchControls = 'auto';
    p.settings.compactHud = Boolean(p.settings.compactHud);
    p.settings.autoFire = p.settings.autoFire !== false;
    p.settings.hardcore = Boolean(p.settings.hardcore);
    p.settings.keybinds = sanitizeKeybinds((parsed.settings as Partial<Settings> | undefined)?.keybinds);
    if (!AVATARS[p.avatar]) p.avatar = DEFAULT_AVATAR;
    p.unlockedWeapons = Array.from(new Set([...STARTER_WEAPONS, ...(Array.isArray(parsed.unlockedWeapons) ? parsed.unlockedWeapons : [])])).filter(
      (id) => !!WEAPONS[id] && !WEAPONS[id].tutorialOnly,
    );
    const rawPhases = parsed.weaponPhases && typeof parsed.weaponPhases === 'object' ? parsed.weaponPhases : {};
    p.weaponPhases = {};
    for (const [id, value] of Object.entries(rawPhases)) {
      if (!WEAPONS[id] || WEAPONS[id].tutorialOnly) continue;
      const phase = Math.floor(Number(value));
      if (phase > 1) p.weaponPhases[id] = normalizePhase(phase);
    }
    p.unlockedCharms = Array.from(new Set([...STARTER_CHARMS, ...(Array.isArray(parsed.unlockedCharms) ? parsed.unlockedCharms : [])])).filter(
      (id) => !!CHARMS[id],
    );
    if (!p.unlockedCharms.includes(p.equippedCharm)) p.equippedCharm = DEFAULT_CHARM;
    p.unlockedUltimates = Array.from(new Set([...STARTER_ULTIMATES, ...(Array.isArray(parsed.unlockedUltimates) ? parsed.unlockedUltimates : [])]));
    if (!p.unlockedUltimates.includes(p.equippedUltimate)) p.equippedUltimate = STARTER_ULTIMATES[0];
    for (const slot of ['primary', 'secondary', 'melee', 'utility'] as SlotKey[]) {
      const id = p.loadout[slot];
      const def = WEAPONS[id];
      if (!def || def.slot !== slot || !p.unlockedWeapons.includes(id)) {
        p.loadout[slot] = base.loadout[slot];
      }
    }
    return p;
  } catch {
    return base;
  }
};

export const saveProfile = (p: Profile) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* storage may be unavailable: keep playing in memory */
  }
};

export const hasStoredProfile = () => {
  try {
    return !!localStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
};

export const clearProfile = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
};

// 1.3.2 price inflation: marksman training ranks rise with every other shop price.
export const trainingCost = (rank: number) => inflateCoins(Math.round(660 * Math.pow(1.6, Math.max(0, rank)) / 100) * 100);
export const weaponPhase = (p: Profile, id: string) => normalizePhase(p.weaponPhases?.[id] ?? 1);
export const baseHeadshotChance = (p: Profile) =>
  Math.min(MAX_HEADSHOT_CHANCE, BASE_HEADSHOT_CHANCE + p.headshotTraining * TRAINING_STEP);
