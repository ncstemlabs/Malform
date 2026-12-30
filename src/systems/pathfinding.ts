import type { Collider, WorldData } from '../world/world';

const CELL = 32;

/** Grid flow field toward a moving target. Two fields exist: one for infected, one for bosses. */
export class FlowField {
  cols: number;
  rows: number;
  blocked: Uint8Array;
  dist: Int32Array;
  private queue: Int32Array;
  private targetCx = -1;
  private targetCy = -1;
  private navColliders: Collider[];

  constructor(world: WorldData, inflate: number, bossOnly: boolean) {
    this.cols = Math.ceil(world.w / CELL);
    this.rows = Math.ceil(world.h / CELL);
    this.blocked = new Uint8Array(this.cols * this.rows);
    this.dist = new Int32Array(this.cols * this.rows).fill(0x3fffffff);
    this.queue = new Int32Array(this.cols * this.rows);
    this.navColliders = world.colliders.filter((c) => (bossOnly ? c.bossSolid : c.nav));
    this.build(world, inflate, bossOnly);
  }

  private build(world: WorldData, inflate: number, bossOnly: boolean) {
    const { cols, rows, blocked } = this;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const x = cx * CELL + CELL / 2;
        const y = cy * CELL + CELL / 2;
        let b = x < 24 || y < 24 || x > world.w - 24 || y > world.h - 24 ? 1 : 0;
        if (!b) {
          for (const c of this.navColliders) {
            if (c.type === 'tree' && bossOnly) continue;
            if (c.shape === 'rect') {
              if (x > c.x - inflate && x < c.x + c.w + inflate && y > c.y - inflate && y < c.y + c.h + inflate) { b = 1; break; }
            } else {
              const dx = x - c.x;
              const dy = y - c.y;
              const rr = c.r + inflate * 0.75;
              if (dx * dx + dy * dy < rr * rr) { b = 1; break; }
            }
          }
        }
        blocked[cy * cols + cx] = b;
      }
    }
  }

  cellAt(x: number, y: number) {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(x / CELL)));
    const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(y / CELL)));
    return { cx, cy };
  }

  isBlocked(x: number, y: number) {
    const { cx, cy } = this.cellAt(x, y);
    return this.blocked[cy * this.cols + cx] === 1;
  }

  update(tx: number, ty: number) {
    const { cols, rows, blocked, dist, queue } = this;
    const { cx: scx, cy: scy } = this.cellAt(tx, ty);
    if (scx === this.targetCx && scy === this.targetCy) return;
    this.targetCx = scx;
    this.targetCy = scy;
    dist.fill(0x3fffffff);
    let seed = scy * cols + scx;
    if (blocked[seed]) {
      // find nearest open neighbor as a fallback seed
      let found = -1;
      for (let r = 1; r <= 3 && found < 0; r++) {
        for (let dy = -r; dy <= r && found < 0; dy++) for (let dx = -r; dx <= r && found < 0; dx++) {
          const nx = scx + dx;
          const ny = scy + dy;
          if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !blocked[ny * cols + nx]) found = ny * cols + nx;
        }
      }
      if (found < 0) return;
      seed = found;
    }
    let head = 0;
    let tail = 0;
    dist[seed] = 0;
    queue[tail++] = seed;
    while (head < tail) {
      const idx = queue[head++];
      const d = dist[idx] + 1;
      const x = idx % cols;
      const y = (idx / cols) | 0;
      if (x > 0) { const n = idx - 1; if (!blocked[n] && dist[n] > d) { dist[n] = d; queue[tail++] = n; } }
      if (x < cols - 1) { const n = idx + 1; if (!blocked[n] && dist[n] > d) { dist[n] = d; queue[tail++] = n; } }
      if (y > 0) { const n = idx - cols; if (!blocked[n] && dist[n] > d) { dist[n] = d; queue[tail++] = n; } }
      if (y < rows - 1) { const n = idx + cols; if (!blocked[n] && dist[n] > d) { dist[n] = d; queue[tail++] = n; } }
    }
  }

  /** Returns a normalized direction along the field from (x,y). Falls back to (fx,fy) if unreachable. */
  direction(x: number, y: number, fx: number, fy: number): { x: number; y: number } {
    const { cols, rows, blocked, dist } = this;
    const { cx, cy } = this.cellAt(x, y);
    const idx = cy * cols + cx;
    let best = dist[idx];
    let bx = 0;
    let by = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const ni = ny * cols + nx;
        if (blocked[ni]) continue;
        if (dx !== 0 && dy !== 0) {
          // avoid cutting blocked corners
          if (blocked[cy * cols + nx] || blocked[ny * cols + cx]) continue;
        }
        if (dist[ni] < best) {
          best = dist[ni];
          bx = dx;
          by = dy;
        }
      }
    }
    if (bx === 0 && by === 0) return { x: fx, y: fy };
    // Aim at the center of the chosen cell for smooth grid navigation
    const tx = (cx + bx) * CELL + CELL / 2;
    const ty = (cy + by) * CELL + CELL / 2;
    const ddx = tx - x;
    const ddy = ty - y;
    const len = Math.hypot(ddx, ddy) || 1;
    return { x: ddx / len, y: ddy / len };
  }

  /** Cheap line-of-sight test against the nav colliders. */
  hasLOS(x1: number, y1: number, x2: number, y2: number, inflate = 12): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const steps = Math.ceil(len / 24);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = x1 + dx * t;
      const py = y1 + dy * t;
      for (const c of this.navColliders) {
        if (c.shape === 'rect') {
          if (px > c.x - inflate && px < c.x + c.w + inflate && py > c.y - inflate && py < c.y + c.h + inflate) return false;
        } else {
          const ddx = px - c.x;
          const ddy = py - c.y;
          if (ddx * ddx + ddy * ddy < (c.r + inflate) ** 2) return false;
        }
      }
    }
    return true;
  }
}
