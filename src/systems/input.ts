import { DEFAULT_KEYBINDS, sanitizeKeybinds } from '../core/keybinds';
import type { BindAction } from '../core/keybinds';

export class InputSystem {
  keys = new Set<string>();
  pressed = new Set<string>();
  /** Virtual keys come from on-screen touch buttons and behave like held keys. */
  private virtualKeys = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  mouseDown = false;
  rightClicked = false;
  /** Mouse wheel notches since the last consumeWheel(): +1 = scroll down (next slot), -1 = scroll up. */
  wheelDelta = 0;
  /** Analog movement from the touch stick, -1..1 on each axis. */
  moveX = 0;
  moveY = 0;
  private canvas: HTMLCanvasElement | null = null;
  onAnyInput?: () => void;
  /** Remappable desktop keys, one KeyboardEvent.code per action. */
  binds: Record<BindAction, string> = { ...DEFAULT_KEYBINDS };
  /** True while the Settings screen waits for a new key: gameplay input ignores keys. */
  captureMode = false;

  setBinds(raw: unknown) {
    this.binds = sanitizeKeybinds(raw);
  }

  bind(action: BindAction): string {
    return this.binds[action] ?? DEFAULT_KEYBINDS[action];
  }

  /** True once per press of the bound key. */
  consumeBind(...actions: BindAction[]): boolean {
    return actions.some((a) => this.consume(this.bind(a)));
  }

  /** True while any of the bound keys is held. */
  isBindDown(...actions: BindAction[]): boolean {
    return actions.some((a) => this.isDown(this.bind(a)));
  }

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      // Browser and OS shortcuts (Ctrl+R, Cmd+W, Alt+Tab...) are never gameplay input.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.captureMode) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      this.onAnyInput?.();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) || Object.values(this.binds).includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.virtualKeys.clear();
      this.mouseDown = false;
      this.wheelDelta = 0;
      this.moveX = 0;
      this.moveY = 0;
    });
    // Listen on the whole window so the wheel works over HUD panels and the minimap too.
    // Passive and never prevented: menus and shop lists keep their normal scrolling.
    window.addEventListener('wheel', (e) => {
      this.onAnyInput?.();
      const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!d) return;
      this.wheelDelta += d > 0 ? 1 : -1;
    }, { passive: true });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const rect = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.onAnyInput?.();
      if (e.pointerType === 'touch') return;
      const rect = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.rightClicked = true;
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 0 && e.pointerType !== 'touch') this.mouseDown = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(...codes: string[]) {
    return codes.some((c) => this.keys.has(c) || this.virtualKeys.has(c));
  }

  /** Press a virtual key and keep it held until releaseVirtual. */
  pressVirtual(code: string) {
    this.pressed.add(code);
    this.virtualKeys.add(code);
  }

  releaseVirtual(code: string) {
    this.virtualKeys.delete(code);
  }

  /** Fire a virtual key once on the next frame. */
  tapVirtual(code: string) {
    this.pressed.add(code);
  }

  consume(code: string) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  /** Returns the accumulated wheel notches and resets the accumulator. */
  consumeWheel() {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  endFrame() {
    this.pressed.clear();
    this.rightClicked = false;
    this.wheelDelta = 0;
  }

  /** Call when entering a modal/screen so stale key presses do not trigger actions. */
  clearTransient() {
    this.pressed.clear();
    this.keys.clear();
    this.virtualKeys.clear();
    this.mouseDown = false;
    this.rightClicked = false;
    this.wheelDelta = 0;
    this.moveX = 0;
    this.moveY = 0;
  }
}
