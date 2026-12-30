export class InputSystem {
  keys = new Set<string>();
  pressed = new Set<string>();
  /** Virtual keys come from on-screen touch buttons and behave like held keys. */
  private virtualKeys = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  mouseDown = false;
  rightClicked = false;
  /** Analog movement from the touch stick, -1..1 on each axis. */
  moveX = 0;
  moveY = 0;
  private canvas: HTMLCanvasElement | null = null;
  onAnyInput?: () => void;

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      this.onAnyInput?.();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.virtualKeys.clear();
      this.mouseDown = false;
      this.moveX = 0;
      this.moveY = 0;
    });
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

  endFrame() {
    this.pressed.clear();
    this.rightClicked = false;
  }

  /** Call when entering a modal/screen so stale key presses do not trigger actions. */
  clearTransient() {
    this.pressed.clear();
    this.keys.clear();
    this.virtualKeys.clear();
    this.mouseDown = false;
    this.rightClicked = false;
    this.moveX = 0;
    this.moveY = 0;
  }
}
