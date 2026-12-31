export type SlotKey = 'primary' | 'secondary' | 'melee' | 'utility';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type WeatherKind = 'clear' | 'overcast' | 'rain' | 'storm' | 'fog';
export type EnemyKind = 'walker' | 'runner' | 'spitter' | 'brute' | 'screamer' | 'elite' | 'hunter' | 'turret' | 'egg' | 'boss';
export type BossId = 'colossus' | 'stalker' | 'broodmother' | 'abomination' | 'reaper' | 'siren' | 'warden' | 'origin';
export type UtilityKind = 'grenade' | 'molotov' | 'medkit' | 'shock_mine' | 'drone';
export type GameState =
  | 'title'
  | 'menu'
  | 'loadout'
  | 'shop'
  | 'stats'
  | 'settings'
  | 'codex'
  | 'playing'
  | 'paused'
  | 'upgrade'
  | 'briefing'
  | 'dead'
  | 'tutorialComplete';

export interface Vec2 {
  x: number;
  y: number;
}
