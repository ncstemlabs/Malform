import type { Game } from '../game/Game';

const JOY_RADIUS = 56;
const JOY_DEAD = 0.12;
const REST_RADIUS = 82;

const cssPx = (name: string) => {
  try {
    return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
  } catch {
    return 0;
  }
};

/**
 * On-screen controls for touch screens:
 * - left floating stick for movement,
 * - drag anywhere on the right side (or the open play area) to aim / focus fire,
 * - large buttons for reload, melee, utility and swapping the primary / sidearm.
 */
export class TouchControls {
  enabled = false;
  private game: Game;
  private root: HTMLElement | null = null;
  private moveZone: HTMLElement | null = null;
  private aimZone: HTMLElement | null = null;
  private base: HTMLElement | null = null;
  private knob: HTMLElement | null = null;
  private reticle: HTMLElement | null = null;
  private joyId: number | null = null;
  /** Neutral stick origin (where the thumb landed). */
  private joyOx = 0;
  private joyOy = 0;
  /** Centre of the drawn stick base (clamped to stay on screen). */
  private joyBx = 0;
  private joyBy = 0;
  private aimId: number | null = null;
  private heldKeys = new Set<string>();
  private coarse: boolean;
  private touchSeen = false;

  constructor(game: Game) {
    this.game = game;
    let coarse = false;
    try {
      coarse = window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && window.matchMedia('(hover: none)').matches);
    } catch {
      coarse = false;
    }
    this.coarse = coarse;
  }

  get isTouchDevice() {
    return this.coarse || this.touchSeen;
  }

  init() {
    this.root = document.getElementById('touch-ui');
    this.moveZone = document.getElementById('touch-move');
    this.aimZone = document.getElementById('touch-aim');
    this.base = document.getElementById('joy-base');
    this.knob = document.getElementById('joy-knob');
    this.reticle = document.getElementById('touch-reticle');
    this.bindZones();
    this.bindButtons();
    window.addEventListener('touchstart', () => this.noteTouch(), { passive: true, capture: true });
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.noteTouch(); }, { passive: true, capture: true });
    window.addEventListener('resize', () => this.layout());
    window.addEventListener('orientationchange', () => window.setTimeout(() => this.layout(), 150));
    const vv = window.visualViewport;
    vv?.addEventListener('resize', () => this.layout());
    this.syncMode();
  }

  private noteTouch() {
    if (this.touchSeen) return;
    this.touchSeen = true;
    this.syncMode();
  }

  /** Apply the Touch controls setting and the current device state. */
  syncMode() {
    const mode = this.game.profile.settings.touchControls;
    let on: boolean;
    if (mode === 'on') on = true;
    else if (mode === 'off') on = false;
    else on = this.coarse || this.touchSeen;
    const changed = on !== this.enabled;
    this.enabled = on;
    document.documentElement.dataset.touch = on ? 'true' : 'false';
    if (!on) this.reset();
    if (changed) {
      if (this.game.canvas) this.game.resize();
      window.requestAnimationFrame(() => this.layout());
    }
  }

  private vibrate(ms: number) {
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* vibration is optional */
    }
  }

  private bindZones() {
    const mz = this.moveZone;
    const az = this.aimZone;
    const root = this.root;
    if (!mz || !az || !root) return;

    mz.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.game.input.onAnyInput?.();
      if (this.joyId !== null) return;
      this.joyId = e.pointerId;
      try { mz.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      // The thumb's landing point is the neutral origin, so touching the stick never moves
      // the survivor until the thumb drags. Only the drawn base is clamped to stay on screen.
      const r = mz.getBoundingClientRect();
      const pad = REST_RADIUS - 14;
      const bx = Math.min(Math.max(e.clientX, r.left + pad), Math.max(r.left + pad, r.right - 28));
      const by = Math.min(Math.max(e.clientY, r.top + pad), Math.max(r.top + pad, r.bottom - REST_RADIUS));
      this.joyOx = e.clientX;
      this.joyOy = e.clientY;
      this.joyBx = bx;
      this.joyBy = by;
      if (this.base) {
        this.base.style.left = `${bx - r.left}px`;
        this.base.style.top = `${by - r.top}px`;
      }
      root.classList.add('joy-active');
      this.updateJoy(e.clientX, e.clientY);
    });
    mz.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyId || !this.moveZone) return;
      e.preventDefault();
      this.updateJoy(e.clientX, e.clientY);
    });
    const joyUp = (e: PointerEvent) => {
      if (e.pointerId === this.joyId) this.releaseJoy();
    };
    mz.addEventListener('pointerup', joyUp);
    mz.addEventListener('pointercancel', joyUp);
    mz.addEventListener('lostpointercapture', joyUp);
    mz.addEventListener('contextmenu', (e) => e.preventDefault());

    az.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.game.input.onAnyInput?.();
      if (this.aimId !== null) return;
      this.aimId = e.pointerId;
      try { az.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      this.setAim(e.clientX, e.clientY);
      root.classList.add('aim-active');
    });
    az.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.aimId) return;
      e.preventDefault();
      this.setAim(e.clientX, e.clientY);
    });
    const aimUp = (e: PointerEvent) => {
      if (e.pointerId === this.aimId) this.releaseAim();
    };
    az.addEventListener('pointerup', aimUp);
    az.addEventListener('pointercancel', aimUp);
    az.addEventListener('lostpointercapture', aimUp);
    az.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private bindButtons() {
    const root = this.root;
    if (!root) return;
    root.querySelectorAll<HTMLElement>('[data-touch-key]').forEach((btn) => {
      const key = btn.dataset.touchKey;
      if (!key) return;
      const hold = btn.dataset.touchHold === 'true';
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.game.input.onAnyInput?.();
        try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        btn.classList.add('pressed');
        this.vibrate(8);
        if (hold) {
          this.heldKeys.add(key);
          this.game.input.pressVirtual(key);
        } else {
          this.game.input.tapVirtual(key);
        }
      });
      const up = () => {
        btn.classList.remove('pressed');
        if (hold) {
          this.heldKeys.delete(key);
          this.game.input.releaseVirtual(key);
        }
      };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  private updateJoy(cx: number, cy: number) {
    // Movement comes from the thumb's travel away from the landing point.
    const dx = cx - this.joyOx;
    const dy = cy - this.joyOy;
    const d = Math.hypot(dx, dy);
    const clamped = Math.min(d, JOY_RADIUS);
    // The knob stays under the thumb, measured from the drawn base centre.
    const kdx = cx - this.joyBx;
    const kdy = cy - this.joyBy;
    const kd = Math.hypot(kdx, kdy);
    const kClamped = Math.min(kd, JOY_RADIUS);
    const kx = kd > 0 ? (kdx / kd) * kClamped : 0;
    const ky = kd > 0 ? (kdy / kd) * kClamped : 0;
    if (this.knob) this.knob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    const raw = clamped / JOY_RADIUS;
    const mag = raw <= JOY_DEAD ? 0 : Math.min(1, (raw - JOY_DEAD) / (1 - JOY_DEAD));
    if (d > 0 && mag > 0) {
      this.game.input.moveX = (dx / d) * mag;
      this.game.input.moveY = (dy / d) * mag;
    } else {
      this.game.input.moveX = 0;
      this.game.input.moveY = 0;
    }
  }

  private setAim(cx: number, cy: number) {
    const input = this.game.input;
    input.mouseX = cx;
    input.mouseY = cy;
    input.mouseDown = true;
    if (this.reticle) {
      this.reticle.style.left = `${cx}px`;
      this.reticle.style.top = `${cy}px`;
    }
  }

  releaseJoy() {
    this.joyId = null;
    this.game.input.moveX = 0;
    this.game.input.moveY = 0;
    if (this.knob) this.knob.style.transform = 'translate(-50%, -50%)';
    this.root?.classList.remove('joy-active');
    this.park();
  }

  releaseAim() {
    this.aimId = null;
    this.game.input.mouseDown = false;
    this.root?.classList.remove('aim-active');
  }

  /** Park the stick at its resting spot when no thumb is on it. */
  park() {
    const mz = this.moveZone;
    const root = this.root;
    if (!this.base || !root || !mz) return;
    const w = mz.clientWidth;
    const h = mz.clientHeight;
    if (!root.clientWidth || !w || !h || this.joyId !== null) return;
    const portrait = root.clientHeight > root.clientWidth * 1.1;
    const sal = cssPx('--sal');
    const sab = cssPx('--sab');
    const left = REST_RADIUS + sal + (portrait ? 0 : 2);
    const top = h - (portrait ? 94 : 86) - sab;
    this.base.style.left = `${left}px`;
    this.base.style.top = `${top}px`;
    const r = mz.getBoundingClientRect();
    this.joyBx = r.left + left;
    this.joyBy = r.top + top;
  }

  layout() {
    this.park();
  }

  reset() {
    this.releaseJoy();
    this.releaseAim();
    for (const key of this.heldKeys) this.game.input.releaseVirtual(key);
    this.heldKeys.clear();
    this.root?.querySelectorAll('.tbtn.pressed').forEach((el) => el.classList.remove('pressed'));
    this.game.input.moveX = 0;
    this.game.input.moveY = 0;
  }
}
