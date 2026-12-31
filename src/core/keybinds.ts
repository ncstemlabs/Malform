/** Desktop key bindings: actions, defaults, short labels and save-data sanitizing. */

export type BindAction =
  | 'moveUp' | 'moveDown' | 'moveLeft' | 'moveRight'
  | 'reload' | 'swap' | 'melee' | 'utility' | 'cycleSlot'
  | 'slotPrimary' | 'slotSecondary' | 'slotMelee' | 'slotUtility'
  | 'ultimate' | 'autoFire' | 'shop' | 'pause'
  | 'upgrade1' | 'upgrade2' | 'upgrade3' | 'reroll';

export type BindGroup = 'MOVEMENT' | 'COMBAT' | 'SLOTS' | 'SYSTEM' | 'UPGRADES';

export interface KeybindDef {
  action: BindAction;
  label: string;
  group: BindGroup;
  /** Default KeyboardEvent.code value. */
  def: string;
  hint: string;
}

export const KEYBIND_DEFS: KeybindDef[] = [
  { action: 'moveUp', label: 'Move up', group: 'MOVEMENT', def: 'KeyW', hint: 'Arrow keys always work too' },
  { action: 'moveDown', label: 'Move down', group: 'MOVEMENT', def: 'KeyS', hint: 'Arrow keys always work too' },
  { action: 'moveLeft', label: 'Move left', group: 'MOVEMENT', def: 'KeyA', hint: 'Arrow keys always work too' },
  { action: 'moveRight', label: 'Move right', group: 'MOVEMENT', def: 'KeyD', hint: 'Arrow keys always work too' },
  { action: 'reload', label: 'Reload', group: 'COMBAT', def: 'KeyR', hint: 'Reloads the selected gun. No shooting while reloading; switching weapons cancels it' },
  { action: 'melee', label: 'Melee strike', group: 'COMBAT', def: 'KeyQ', hint: 'Quick-use melee at the nearest infected' },
  { action: 'utility', label: 'Use utility', group: 'COMBAT', def: 'KeyE', hint: 'Right mouse button always works too' },
  { action: 'ultimate', label: 'Ultimate', group: 'COMBAT', def: 'KeyF', hint: 'Unleash the equipped ultimate when the bar is full' },
  { action: 'autoFire', label: 'Toggle auto-fire', group: 'COMBAT', def: 'KeyT', hint: 'Switch auto-fire ON or OFF' },
  { action: 'swap', label: 'Swap guns', group: 'SLOTS', def: 'KeyX', hint: 'Tab always works too' },
  { action: 'cycleSlot', label: 'Cycle main trigger', group: 'SLOTS', def: 'KeyV', hint: 'Guns → melee → utility' },
  { action: 'slotPrimary', label: 'Select primary', group: 'SLOTS', def: 'Digit1', hint: 'Pick the primary gun' },
  { action: 'slotSecondary', label: 'Select sidearm', group: 'SLOTS', def: 'Digit2', hint: 'Pick the sidearm' },
  { action: 'slotMelee', label: 'Select melee', group: 'SLOTS', def: 'Digit3', hint: 'Pick melee' },
  { action: 'slotUtility', label: 'Select utility', group: 'SLOTS', def: 'Digit4', hint: 'Pick utility' },
  { action: 'shop', label: 'Field shop', group: 'SYSTEM', def: 'KeyB', hint: 'Open or close the shop during a run' },
  { action: 'pause', label: 'Pause', group: 'SYSTEM', def: 'Escape', hint: 'Escape always works too' },
  { action: 'upgrade1', label: 'Upgrade card 1', group: 'UPGRADES', def: 'Digit1', hint: 'Pick the first upgrade card' },
  { action: 'upgrade2', label: 'Upgrade card 2', group: 'UPGRADES', def: 'Digit2', hint: 'Pick the second upgrade card' },
  { action: 'upgrade3', label: 'Upgrade card 3', group: 'UPGRADES', def: 'Digit3', hint: 'Pick the third upgrade card' },
  { action: 'reroll', label: 'Reroll upgrades', group: 'UPGRADES', def: 'KeyR', hint: 'Reroll upgrades: free Second Chance first, then coins' },
];

export const DEFAULT_KEYBINDS = Object.fromEntries(KEYBIND_DEFS.map((d) => [d.action, d.def])) as Record<BindAction, string>;

/** Keys that stay fixed for menus and alternate controls and cannot be bound. */
export const RESERVED_KEYS = new Set(['Escape', 'Tab', 'Enter', 'NumpadEnter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

const CODE_RE = /^[A-Za-z0-9]{2,24}$/;
const KEYBIND_BY_ACTION = new Map(KEYBIND_DEFS.map((d) => [d.action, d] as const));

/** Two key namespaces that never overlap in time: gameplay controls and upgrade-screen choices. */
export type BindContext = 'gameplay' | 'upgrade';
export const contextOf = (action: BindAction): BindContext => (KEYBIND_BY_ACTION.get(action)?.group === 'UPGRADES' ? 'upgrade' : 'gameplay');

/** Never trust saved data: every action gets a valid key, and duplicate keys inside one context fall back to free defaults. */
export const sanitizeKeybinds = (raw: unknown): Record<BindAction, string> => {
  const out = { ...DEFAULT_KEYBINDS };
  if (!raw || typeof raw !== 'object') return out;
  const src = raw as Record<string, unknown>;
  for (const d of KEYBIND_DEFS) {
    const v = src[d.action];
    if (typeof v === 'string' && CODE_RE.test(v) && !RESERVED_KEYS.has(v)) out[d.action] = v;
  }
  // Keys must be unique inside one context. Gameplay and upgrade-screen keys never overlap in time,
  // so they may share a key (Digit1-3 and R do this by default).
  for (const ctx of ['gameplay', 'upgrade'] as const) {
    const defs = KEYBIND_DEFS.filter((d) => contextOf(d.action) === ctx);
    const used = new Set<string>();
    for (const d of defs) {
      let k = out[d.action];
      if (used.has(k)) k = d.def;
      if (used.has(k)) k = defs.find((x) => !used.has(x.def))?.def ?? k;
      out[d.action] = k;
      used.add(k);
    }
  }
  return out;
};

const NAMED: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Space: 'SPACE', Tab: 'TAB', Enter: 'ENTER', NumpadEnter: 'NUM ENTER', Escape: 'ESC',
  ShiftLeft: 'L SHIFT', ShiftRight: 'R SHIFT', ControlLeft: 'L CTRL', ControlRight: 'R CTRL', AltLeft: 'L ALT', AltRight: 'R ALT',
  CapsLock: 'CAPS', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\',
  NumpadAdd: 'NUM +', NumpadSubtract: 'NUM -', NumpadMultiply: 'NUM *', NumpadDivide: 'NUM /', NumpadDecimal: 'NUM .',
};

/** Short label shown on buttons and in the field manual. */
export const keyLabel = (code: string): string => {
  if (NAMED[code]) return NAMED[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `NUM ${code.slice(6)}`;
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  return code.replace(/^Key|^Digit/, '').toUpperCase();
};
