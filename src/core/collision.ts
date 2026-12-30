import type { Collider } from '../world/world';

export interface ResolveOpts {
  boss?: boolean;
  skipVehicles?: boolean;
}

export const resolveCircle = (x: number, y: number, r: number, colliders: Collider[], opts: ResolveOpts = {}) => {
  let hit = false;
  for (const c of colliders) {
    if (opts.boss && !c.bossSolid) continue;
    if (opts.skipVehicles && c.type === 'vehicle') continue;
    if (c.shape === 'rect') {
      const nx = Math.max(c.x, Math.min(x, c.x + c.w));
      const ny = Math.max(c.y, Math.min(y, c.y + c.h));
      let dx = x - nx;
      let dy = y - ny;
      let d2 = dx * dx + dy * dy;
      if (d2 < r * r) {
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const push = r - d;
          x += (dx / d) * push;
          y += (dy / d) * push;
        } else {
          // Center is inside the rect: push out through the nearest face
          const left = x - c.x;
          const right = c.x + c.w - x;
          const top = y - c.y;
          const bottom = c.y + c.h - y;
          const min = Math.min(left, right, top, bottom);
          if (min === left) x = c.x - r;
          else if (min === right) x = c.x + c.w + r;
          else if (min === top) y = c.y - r;
          else y = c.y + c.h + r;
        }
        hit = true;
      }
    } else {
      const dx = x - c.x;
      const dy = y - c.y;
      const rr = r + c.r;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 0.001;
        x = c.x + (dx / d) * rr;
        y = c.y + (dy / d) * rr;
        hit = true;
      }
    }
  }
  return { x, y, hit };
};

export const pointBlocked = (x: number, y: number, r: number, colliders: Collider[], ignoreTrees = true) => {
  for (const c of colliders) {
    if (ignoreTrees && c.type === 'tree') continue;
    if (c.shape === 'rect') {
      const nx = Math.max(c.x, Math.min(x, c.x + c.w));
      const ny = Math.max(c.y, Math.min(y, c.y + c.h));
      const dx = x - nx;
      const dy = y - ny;
      if (dx * dx + dy * dy < r * r) return c;
    } else {
      const dx = x - c.x;
      const dy = y - c.y;
      const rr = r + c.r;
      if (dx * dx + dy * dy < rr * rr) return c;
    }
  }
  return null;
};

export const circleCollides = (x: number, y: number, r: number, c: Collider) => {
  if (c.shape === 'rect') {
    const nx = Math.max(c.x, Math.min(x, c.x + c.w));
    const ny = Math.max(c.y, Math.min(y, c.y + c.h));
    const dx = x - nx;
    const dy = y - ny;
    return dx * dx + dy * dy < r * r;
  }
  const dx = x - c.x;
  const dy = y - c.y;
  const rr = r + c.r;
  return dx * dx + dy * dy < rr * rr;
};
