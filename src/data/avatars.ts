export interface AvatarDef {
  id: string;
  name: string;
  codename: string;
  /** Armor / jacket primary. */
  suit: string;
  /** Armor highlight. */
  trim: string;
  /** Visor / goggle glow. */
  visor: string;
  /** Scarf colour. */
  scarf: string;
  glow: string;
}

/** Player-picked colors that override the preset avatar colors. */
export interface AvatarColors {
  suit: string;
  trim: string;
  visor: string;
  scarf: string;
}

export const AVATAR_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const AVATAR_LIST: AvatarDef[] = [
  { id: 'raven', name: 'Raven-07', codename: 'DEFAULT SURVIVOR', suit: '#2c3a49', trim: '#56708a', visor: '#7de3ff', scarf: '#df7a47', glow: '#7de3ff' },
  { id: 'ember', name: 'Ember', codename: 'CRIMSON CELL', suit: '#4a2a2a', trim: '#8a4a42', visor: '#ffb15a', scarf: '#ff5e3a', glow: '#ff8a4c' },
  { id: 'jade', name: 'Jade', codename: 'TOXIC DIVISION', suit: '#243d33', trim: '#3f7a5e', visor: '#8dffb0', scarf: '#4fe08a', glow: '#6cf09a' },
  { id: 'azur', name: 'Azur', codename: 'DEEP WATCH', suit: '#20334f', trim: '#3d6aa8', visor: '#7fd4ff', scarf: '#3ba8ff', glow: '#5ec8ff' },
  { id: 'solar', name: 'Solar', codename: 'GOLD GUARD', suit: '#4b3d1e', trim: '#8f7430', visor: '#ffe27a', scarf: '#ffbe3b', glow: '#ffd45a' },
  { id: 'violet', name: 'Vesper', codename: 'NIGHT SIGNAL', suit: '#35264d', trim: '#64449a', visor: '#d7a6ff', scarf: '#b36bff', glow: '#c08bff' },
  { id: 'ghost', name: 'Ghost', codename: 'WHITE CELL', suit: '#4a5260', trim: '#a9b7c6', visor: '#e8f4ff', scarf: '#c9d4df', glow: '#dfefff' },
  { id: 'blaze', name: 'Blaze', codename: 'ASH UNIT', suit: '#3e2a1e', trim: '#8a5a34', visor: '#ff9d4a', scarf: '#ff7a2e', glow: '#ff9d4a' },
];

export const AVATARS: Record<string, AvatarDef> = Object.fromEntries(AVATAR_LIST.map((a) => [a.id, a]));
export const DEFAULT_AVATAR = 'raven';
export const avatarOf = (id: string | undefined): AvatarDef => AVATARS[id ?? ''] ?? AVATAR_LIST[0];

/** Returns the equipped avatar with any custom colors applied. Custom visor color also drives the glow. */
export const resolveAvatar = (profile: { avatar?: string; avatarColors?: Partial<AvatarColors> | null }): AvatarDef => {
  const base = avatarOf(profile.avatar);
  const custom = profile.avatarColors;
  if (!custom) return base;
  const pick = (value: unknown, fallback: string) => (typeof value === 'string' && AVATAR_COLOR_RE.test(value) ? value.toLowerCase() : fallback);
  const suit = pick(custom.suit, base.suit);
  const trim = pick(custom.trim, base.trim);
  const visor = pick(custom.visor, base.visor);
  const scarf = pick(custom.scarf, base.scarf);
  return { ...base, suit, trim, visor, scarf, glow: visor };
};
