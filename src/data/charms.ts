import { inflateCoins } from './economy';

/** Cosmetic charms that hang from the survivor's weapon. Purely visual, saved on the profile. */
export type CharmShape = 'none' | 'bullet' | 'ribbon' | 'skull' | 'ember' | 'star' | 'halo' | 'heart' | 'bolt';

export interface CharmDef {
  id: string;
  name: string;
  tagline: string;
  /** UI icon name from src/ui/icons.ts. */
  icon: string;
  price: number;
  color: string;
  color2: string;
  glow: string;
  shape: CharmShape;
}

export const CHARM_LIST: CharmDef[] = [
  {
    id: 'none', name: 'No Charm', tagline: 'Keep the weapon clean.', icon: 'charm', price: 0,
    color: '#8fa2b5', color2: '#4b5b6b', glow: 'rgba(140,160,180,0.35)', shape: 'none',
  },
  {
    id: 'lucky_bullet', name: 'Lucky Bullet', tagline: 'A brass round on a short chain. It never runs out.', icon: 'bullet', price: 0,
    color: '#ffd15a', color2: '#b57c1f', glow: 'rgba(255,205,90,0.75)', shape: 'bullet',
  },
  {
    id: 'red_ribbon', name: 'Red Ribbon', tagline: 'A crimson knot cut from an old flare marker.', icon: 'ribbon', price: 0,
    color: '#ff4d5e', color2: '#9c1a2a', glow: 'rgba(255,80,95,0.7)', shape: 'ribbon',
  },
  {
    id: 'tiny_skull', name: 'Tiny Skull', tagline: 'One small skull for every big problem.', icon: 'skull', price: 900,
    color: '#e9e2d0', color2: '#8c8574', glow: 'rgba(235,225,200,0.5)', shape: 'skull',
  },
  {
    id: 'ember', name: 'Ember', tagline: 'A live coal that glows hotter with every shot.', icon: 'fire', price: 1400,
    color: '#ff8a3c', color2: '#ffd66b', glow: 'rgba(255,140,60,0.9)', shape: 'ember',
  },
  {
    id: 'gold_star', name: 'Gold Star', tagline: 'A polished star for survivors who keep moving.', icon: 'sparkle', price: 2200,
    color: '#ffe07a', color2: '#c98a1c', glow: 'rgba(255,215,100,0.85)', shape: 'star',
  },
  {
    id: 'neon_halo', name: 'Neon Halo', tagline: 'A cyan ring that leaves a faint light trail.', icon: 'horizon', price: 3200,
    color: '#77e9ff', color2: '#2a8cc4', glow: 'rgba(110,225,255,0.9)', shape: 'halo',
  },
  {
    id: 'medic_heart', name: 'Medic Heart', tagline: 'A green field cross kept close to the chest.', icon: 'heal', price: 4500,
    color: '#6df2a8', color2: '#209660', glow: 'rgba(90,240,160,0.85)', shape: 'heart',
  },
  {
    id: 'thunder_bolt', name: 'Thunder Bolt', tagline: 'A violet bolt caught from the last storm.', icon: 'lightning', price: 6500,
    color: '#c79bff', color2: '#6d3fd1', glow: 'rgba(190,140,255,0.9)', shape: 'bolt',
  },
];

// 1.3.0 + 1.3.2 price inflation: cosmetic gun charms rise with every other shop price.
const CHARM_PRICE_INFLATION = 2.4;
for (const c of CHARM_LIST) if (c.price > 0) c.price = inflateCoins(Math.round((c.price * CHARM_PRICE_INFLATION) / 100) * 100);

export const CHARMS: Record<string, CharmDef> = Object.fromEntries(CHARM_LIST.map((c) => [c.id, c]));

export const STARTER_CHARMS = ['none', 'lucky_bullet', 'red_ribbon'];
export const DEFAULT_CHARM = 'lucky_bullet';
