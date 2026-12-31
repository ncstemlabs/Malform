import { inflateCoins } from './economy';

export type UltimateId = 'overdrive' | 'gunship' | 'aegis' | 'timefreeze' | 'napalm' | 'orbital' | 'singularity' | 'nuke';

export interface UltimateDef {
  id: UltimateId;
  name: string;
  codename: string;
  /** Charge required to fill the ultimate bar. */
  cost: number;
  /** Permanent shop price. 0 marks the starter ultimate. */
  price: number;
  icon: string;
  color: string;
  tagline: string;
  description: string;
  duration: number;
  tags: string[];
}

/** Overdrive tuning shared by the shop card and the gun code. 1.3.3: longer, harder hitting, faster firing and faster reloads. */
export const OVERDRIVE = { duration: 10, fireRateMult: 1.8, damageMult: 1.3, reloadMult: 0.5 } as const;

export const ULTIMATE_LIST: UltimateDef[] = [
  {
    id: 'overdrive', name: 'Overdrive', codename: 'KILLSWITCH // MK-I', cost: 80, price: 0, icon: 'lightning', color: '#ffd15a',
    tagline: 'Short burst of endless ammo, brutal fire rate and fast reloads.', description: 'For 10 seconds every shot is free, fire rate rises by 80%, damage rises by 30% and reloads take half the time. Starter ultimate, owned from the first run.',
    duration: OVERDRIVE.duration, tags: ['STARTER ULTIMATE', 'FREE AMMO', '10 SECONDS'],
  },
  {
    id: 'gunship', name: 'Helicopter Gunship', codename: 'VULTURE-01', cost: 170, price: 260000, icon: 'drone', color: '#8ef0ff',
    tagline: 'Board the gunship and rain fire from the sky.', description: 'The survivor climbs into a gunship for 12 seconds. You are untouchable while airborne and a heavy rotary cannon shreds every infected below.',
    duration: 12, tags: ['INVULNERABLE', 'AIR SUPPORT', '12 SECONDS'],
  },
  {
    id: 'aegis', name: 'Aegis Shield', codename: 'BULWARK', cost: 90, price: 46000, icon: 'heart', color: '#7dffb5',
    tagline: 'An unbreakable shield and a purging nova.', description: 'For 7 seconds you take no damage. The shield pulses outward every second, burning infected around you, and restores 25% of your health.',
    duration: 7, tags: ['INVULNERABLE', 'PULSE DAMAGE', 'HEAL 25%'],
  },
  {
    id: 'timefreeze', name: 'Time Freeze', codename: 'STASIS FIELD', cost: 100, price: 68000, icon: 'clock', color: '#9fd8ff',
    tagline: 'Stop the city dead in its tracks.', description: 'Freezes every infected for 7 seconds. Bosses resist most of it. Frozen targets take full damage while they stand helpless.',
    duration: 7, tags: ['FREEZE ALL', 'BOSSES RESIST', '7 SECONDS'],
  },
  {
    id: 'napalm', name: 'Napalm Storm', codename: 'FIREWALL', cost: 115, price: 92000, icon: 'fire', color: '#ff7a3c',
    tagline: 'Burn the streets around you.', description: 'Drops twelve burning napalm pools in a wide ring around the survivor. Each pool scorches infected for 9 seconds.',
    duration: 9, tags: ['12 FIRE POOLS', 'AREA DENIAL', '9 SECONDS'],
  },
  {
    id: 'orbital', name: 'Orbital Lance', codename: 'LONGSIGHT', cost: 125, price: 128000, icon: 'sniper', color: '#ffe38a',
    tagline: 'A killing beam from orbit.', description: 'Calls a colossal orbital beam onto the cursor for 2.5 seconds. Everything caught in the column takes massive damage every tick.',
    duration: 2.5, tags: ['TARGETED BEAM', 'MASSIVE DAMAGE', '2.5 SECONDS'],
  },
  {
    id: 'singularity', name: 'Singularity', codename: 'EVENT ZERO', cost: 145, price: 190000, icon: 'horizon', color: '#c08bff',
    tagline: 'Collapse the horde into one crushing point.', description: 'Opens a gravity well at the cursor that drags infected inward for 3 seconds, then detonates for enormous damage in a huge radius.',
    duration: 3, tags: ['GRAVITY WELL', 'HUGE DETONATION', '3 SECONDS'],
  },
  {
    id: 'nuke', name: 'The Nuke', codename: 'LAST LIGHT', cost: 500, price: 850000, icon: 'skull', color: '#ff5e4a',
    tagline: 'The last word. Extremely expensive, extremely slow to charge.', description: 'A tactical nuke wipes every normal infected off the map and deals catastrophic damage to every boss. The ultimate bar takes a very long time to charge.',
    duration: 1, tags: ['WIPE ALL NORMAL ENEMIES', 'MASSIVE BOSS DAMAGE', 'CHARGE 500'],
  },
];

// 1.3.2 price inflation: ultimate unlock prices are multiplied and rounded to clean thousands.
for (const u of ULTIMATE_LIST) if (u.price > 0) u.price = inflateCoins(u.price, 1000);

export const ULTIMATES: Record<UltimateId, UltimateDef> = Object.fromEntries(ULTIMATE_LIST.map((u) => [u.id, u])) as Record<UltimateId, UltimateDef>;
export const STARTER_ULTIMATES: UltimateId[] = ['overdrive'];
