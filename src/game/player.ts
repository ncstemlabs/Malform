import { clamp, lerpAngle, TAU } from '../core/utils';
import { resolveCircle } from '../core/collision';
import { CHARMS } from '../data/charms';
import { resolveAvatar } from '../data/avatars';
import type { CharmDef } from '../data/charms';
import type { Game } from './Game';
import { REGEN_RATE } from './run';

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  aimAngle: number;
  moveAngle: number;
  walkPhase: number;
  hurtFlash: number;
  invuln: number;
  alive: boolean;
  moving: boolean;
  lastTargetTime: number;
  firingPrimary: boolean;
  firingSecondary: boolean;
  stepTimer: number;
  castTimer: number;
  castDuration: number;
  castKind: 'melee' | 'utility' | null;
  castAngle: number;
}

export const createPlayer = (x: number, y: number): PlayerState => ({
  x, y, vx: 0, vy: 0, radius: 18, aimAngle: 0, moveAngle: 0, walkPhase: 0, hurtFlash: 0, invuln: 0,
  alive: true, moving: false, lastTargetTime: -10, firingPrimary: false, firingSecondary: false, stepTimer: 0,
  castTimer: 0, castDuration: 0.26, castKind: null, castAngle: 0,
});

export const updatePlayer = (game: Game, dt: number) => {
  const p = game.player;
  const run = game.run;
  if (!run || !p.alive) return;
  p.invuln = Math.max(0, p.invuln - dt);
  p.castTimer = Math.max(0, p.castTimer - dt);
  if (p.castTimer <= 0) p.castKind = null;
  const input = game.input;
  // Touch stick is analog; keyboard input is added on top and both are normalized.
  let ix = input.moveX;
  let iy = input.moveY;
  if (input.isBindDown('moveLeft') || input.isDown('ArrowLeft')) ix -= 1;
  if (input.isBindDown('moveRight') || input.isDown('ArrowRight')) ix += 1;
  if (input.isBindDown('moveUp') || input.isDown('ArrowUp')) iy -= 1;
  if (input.isBindDown('moveDown') || input.isDown('ArrowDown')) iy += 1;
  let len = Math.hypot(ix, iy);
  if (len < 0.14) {
    ix = 0;
    iy = 0;
    len = 0;
  } else if (len > 1) {
    ix /= len;
    iy /= len;
    len = 1;
  }
  const moving = len > 0;
  p.moving = moving;

  const s = run.stats;
  // Passive regeneration: 5 seconds after the last hit, heal 2% of max health per second (Field Medic and Rapid Recovery boost it).
  if (run.regenDelay > 0) run.regenDelay = Math.max(0, run.regenDelay - dt);
  else if (run.health > 0 && run.health < run.maxHealth) {
    run.health = Math.min(run.maxHealth, run.health + run.maxHealth * REGEN_RATE * s.healingMult * s.regenMult * dt);
  }
  const lowHealth = run.health / run.maxHealth < 0.35;
  // Rain: slick streets give 8% more top speed but much less grip, so starts and stops slide.
  const rain = clamp((game.weather.params.rain - 0.45) / (0.72 - 0.45), 0, 1);
  let speed = 250 * s.moveSpeedMult;
  if (rain > 0) speed *= 1 + 0.08 * rain;
  if (lowHealth && s.adrenalineMove > 0) speed *= 1 + s.adrenalineMove;
  // Minigun slows you while its barrels are spinning
  if (run.currentGun === 'primary' && run.primary.spinUp > 0.35) speed *= run.guns!.primary.movePenalty;
  if (run.currentGun === 'secondary' && run.secondary.spinUp > 0.35) speed *= run.guns!.secondary.movePenalty;

  const targetVx = ix * speed;
  const targetVy = iy * speed;
  const accel = (len > 0 ? 14 : 16) * (1 - 0.45 * rain);
  const blend = 1 - Math.exp(-accel * dt);
  p.vx += (targetVx - p.vx) * blend;
  p.vy += (targetVy - p.vy) * blend;
  if (Math.abs(p.vx) < 0.5) p.vx = 0;
  if (Math.abs(p.vy) < 0.5) p.vy = 0;

  let nx = p.x + p.vx * dt;
  let ny = p.y + p.vy * dt;
  const res = resolveCircle(nx, ny, p.radius, game.world.colliders);
  nx = clamp(res.x, 36, game.world.w - 36);
  ny = clamp(res.y, 36, game.world.h - 36);
  // If collision stopped us, bleed velocity so acceleration stays snappy
  if (res.hit) {
    p.vx = (nx - p.x) / Math.max(dt, 0.0001) * 0.6;
    p.vy = (ny - p.y) / Math.max(dt, 0.0001) * 0.6;
  }
  p.x = nx;
  p.y = ny;

  const sp = Math.hypot(p.vx, p.vy);
  if (sp > 20) {
    p.moveAngle = Math.atan2(p.vy, p.vx);
    p.walkPhase += dt * (5.5 + sp * 0.022);
    p.stepTimer -= dt;
    if (p.stepTimer <= 0 && sp > 120) {
      p.stepTimer = 0.26;
      const wet = game.weather.wetness;
      game.spawnDust(p.x, p.y + 8, 1, wet > 0.4 ? 'rgba(150,185,215,0.34)' : 'rgba(160,175,190,0.25)');
      if (wet > 0.35) {
        game.audio.play('step');
        game.spawnBurst(p.x - p.vx * 0.03, p.y + 6, 2, 'rgba(175,210,240,0.85)', 60, 0.22, 'spark');
      }
    }
  } else {
    p.walkPhase *= 0.9;
    p.stepTimer = 0;
  }

  p.hurtFlash = Math.max(0, p.hurtFlash - dt * 2.6);
  p.invuln = Math.max(0, p.invuln - dt);
  p.firingPrimary = false;
  p.firingSecondary = false;

  // When no target is nearby, aim where we are going.
  if (game.time - p.lastTargetTime > 0.5 && p.moving) {
    p.aimAngle = lerpAngle(p.aimAngle, p.moveAngle, 1 - Math.exp(-8 * dt));
  }
};

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number, points: number, rot: number) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i / (points * 2)) * TAU - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Small layered metallic stroke helper so held weapons read clearly against dark streets. */
const strokeMetal = (ctx: CanvasRenderingContext2D, fill: string | CanvasGradient, edge = 'rgba(5,8,12,0.9)', lw = 1.5) => {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = lw;
  ctx.stroke();
};

/** Draw a detailed top-down gun silhouette held by the player. */
export const drawHeldWeapon = (ctx: CanvasRenderingContext2D, icon: string, color: string, recoil: number) => {
  ctx.save();
  ctx.translate(-recoil * 8, 0);
  const dark = '#10151b';
  const steel = ctx.createLinearGradient(0, -6, 0, 8);
  steel.addColorStop(0, '#93a4b6');
  steel.addColorStop(0.3, '#586878');
  steel.addColorStop(0.68, '#2c3742');
  steel.addColorStop(1, '#151b22');
  const steelDark = ctx.createLinearGradient(0, -5, 0, 7);
  steelDark.addColorStop(0, '#4a5866');
  steelDark.addColorStop(0.5, '#28323d');
  steelDark.addColorStop(1, '#12171d');
  const wood = ctx.createLinearGradient(0, -5, 0, 6);
  wood.addColorStop(0, '#8a6242');
  wood.addColorStop(0.45, '#5c3f2a');
  wood.addColorStop(1, '#332216');
  const shine = 'rgba(220,238,255,0.55)';

  if (icon === 'rifle' || icon === 'burst') {
    // stock
    ctx.beginPath(); ctx.moveTo(-8, -3.5); ctx.lineTo(-28, -6); ctx.lineTo(-31, 4.5); ctx.lineTo(-8, 4.5); ctx.closePath();
    strokeMetal(ctx, wood);
    ctx.strokeStyle = 'rgba(30,18,10,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-13, -3); ctx.lineTo(-14, 4); ctx.moveTo(-20, -4); ctx.lineTo(-21, 4.5); ctx.stroke();
    // receiver
    roundRectPath(ctx, -11, -5, 38, 10, 2);
    strokeMetal(ctx, steel);
    // top rail
    ctx.fillStyle = '#1b232c'; ctx.fillRect(-4, -7.5, 26, 3);
    ctx.fillStyle = 'rgba(180,205,230,0.35)';
    for (let x = -2; x < 21; x += 4) ctx.fillRect(x, -7, 2, 2);
    ctx.strokeStyle = shine; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-9, -4.4); ctx.lineTo(24, -4.4); ctx.stroke();
    // barrel + shroud
    roundRectPath(ctx, 24, -3.5, 18, 7, 2);
    strokeMetal(ctx, steelDark);
    ctx.fillStyle = '#0c1015';
    for (let x = 27; x < 40; x += 4) ctx.fillRect(x, -1.6, 2, 3.2);
    // muzzle brake
    roundRectPath(ctx, 40, -4.5, 7, 9, 2);
    strokeMetal(ctx, '#222b34');
    ctx.fillStyle = dark; ctx.fillRect(44, -2.5, 3, 5);
    // magazine
    ctx.beginPath(); ctx.moveTo(1, 4.5); ctx.lineTo(9, 4.5); ctx.lineTo(7, 17); ctx.lineTo(-1, 17); ctx.closePath();
    strokeMetal(ctx, steelDark);
    ctx.strokeStyle = 'rgba(160,185,210,0.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(1, 8); ctx.lineTo(7.5, 8); ctx.moveTo(0, 12); ctx.lineTo(7, 12); ctx.stroke();
    // grip + trigger guard
    ctx.beginPath(); ctx.moveTo(-10, 4); ctx.lineTo(-5, 4); ctx.lineTo(-7, 13); ctx.lineTo(-13, 12); ctx.closePath();
    strokeMetal(ctx, '#1a2129');
    ctx.strokeStyle = '#3c4855'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(-1, 6, 3.2, -0.2, Math.PI * 0.95); ctx.stroke();
    if (icon === 'burst') {
      roundRectPath(ctx, 3, -12, 17, 5, 1.5);
      strokeMetal(ctx, steelDark);
      ctx.fillStyle = '#ffe39a'; ctx.fillRect(17, -11, 2.5, 3);
    }
    // accent pin
    ctx.fillStyle = color; ctx.fillRect(1, -5, 3, 3);
  } else if (icon === 'smg') {
    roundRectPath(ctx, -11, -5, 28, 10, 2); strokeMetal(ctx, steel);
    ctx.fillStyle = '#1a222b'; ctx.fillRect(-6, -7, 17, 2.5);
    roundRectPath(ctx, 17, -3.5, 12, 7, 2); strokeMetal(ctx, steelDark);
    ctx.fillStyle = '#080c10'; ctx.fillRect(27, -2, 3, 4);
    // folding stock
    ctx.strokeStyle = '#64748a'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-10, -3.5); ctx.lineTo(-23, -3.5); ctx.lineTo(-27, 0); ctx.lineTo(-23, 3.5); ctx.lineTo(-10, 3.5); ctx.stroke();
    ctx.lineCap = 'butt';
    // long magazine
    ctx.beginPath(); ctx.moveTo(5, 4.5); ctx.lineTo(12, 4.5); ctx.lineTo(10, 19); ctx.lineTo(3, 19); ctx.closePath();
    strokeMetal(ctx, steelDark);
    ctx.strokeStyle = 'rgba(170,195,220,0.3)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(4, 9); ctx.lineTo(10.5, 9); ctx.moveTo(3.6, 14); ctx.lineTo(10, 14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-11, 4); ctx.lineTo(-6, 4); ctx.lineTo(-8, 12); ctx.lineTo(-14, 11); ctx.closePath(); strokeMetal(ctx, '#1a2129');
    ctx.strokeStyle = shine; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-9, -4.3); ctx.lineTo(15, -4.3); ctx.stroke();
    ctx.fillStyle = color; ctx.fillRect(-3, -5, 3, 3);
  } else if (icon === 'shotgun') {
    // stock
    ctx.beginPath(); ctx.moveTo(-8, -3.5); ctx.lineTo(-27, -4.5); ctx.lineTo(-31, 5); ctx.lineTo(-8, 4.5); ctx.closePath(); strokeMetal(ctx, wood);
    // receiver
    roundRectPath(ctx, -11, -5, 35, 10, 2); strokeMetal(ctx, steelDark);
    // twin barrels
    roundRectPath(ctx, 22, -5, 29, 4, 1.6); strokeMetal(ctx, steel);
    roundRectPath(ctx, 22, 0.6, 29, 4, 1.6); strokeMetal(ctx, steelDark);
    ctx.fillStyle = '#070b0f'; ctx.fillRect(49, -3.6, 2.5, 2.4); ctx.fillRect(49, 1.4, 2.5, 2.4);
    // pump forend
    roundRectPath(ctx, 9, 3.2, 21, 5.6, 2); strokeMetal(ctx, wood);
    ctx.strokeStyle = 'rgba(30,18,10,0.55)'; ctx.lineWidth = 1;
    for (let x = 13; x < 28; x += 4) { ctx.beginPath(); ctx.moveTo(x, 3.6); ctx.lineTo(x, 8.4); ctx.stroke(); }
    ctx.strokeStyle = shine; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-9, -4.2); ctx.lineTo(21, -4.2); ctx.stroke();
    ctx.fillStyle = color; ctx.fillRect(-4, -5, 3, 3);
  } else if (icon === 'crossbow') {
    // wooden stock
    roundRectPath(ctx, -13, -3.2, 38, 6.4, 2); strokeMetal(ctx, wood);
    ctx.strokeStyle = 'rgba(220,235,245,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-10, -2); ctx.lineTo(22, -2); ctx.stroke();
    // limbs with metal gradient
    const limb = ctx.createLinearGradient(8, -18, 16, 18);
    limb.addColorStop(0, '#c7d6df'); limb.addColorStop(0.5, '#6f7f8c'); limb.addColorStop(1, '#39444d');
    ctx.strokeStyle = limb; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(8, -17); ctx.quadraticCurveTo(21, 0, 8, 17); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(235,245,250,0.8)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(9, -16); ctx.lineTo(-5, 0); ctx.lineTo(9, 16); ctx.stroke();
    // loaded bolt
    ctx.strokeStyle = '#dbe8ee'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(1, 0); ctx.lineTo(43, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(43, 0); ctx.lineTo(34, -4.6); ctx.lineTo(34, 4.6); ctx.closePath();
    strokeMetal(ctx, color);
    ctx.fillStyle = '#8b98a3'; ctx.fillRect(4, -2, 8, 4);
  } else if (icon === 'minigun') {
    // housing
    roundRectPath(ctx, -15, -9, 31, 18, 5); strokeMetal(ctx, steel);
    ctx.strokeStyle = 'rgba(200,225,245,0.3)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-11, -6); ctx.lineTo(11, -6); ctx.stroke();
    // barrel cluster
    const barrels = [-6.2, -2.1, 2.1, 6.2];
    for (const by of barrels) {
      const bg = ctx.createLinearGradient(0, by - 2, 0, by + 2);
      bg.addColorStop(0, '#8b9cae'); bg.addColorStop(0.5, '#44515f'); bg.addColorStop(1, '#1a2129');
      roundRectPath(ctx, 15, by - 1.9, 24, 3.8, 1.6); strokeMetal(ctx, bg, 'rgba(5,8,12,0.8)', 1);
    }
    roundRectPath(ctx, 33, -8.5, 5.5, 17, 2); strokeMetal(ctx, '#5a6877');
    ctx.fillStyle = '#0b0f14'; ctx.fillRect(36, -5, 2.2, 10);
    // ammo drum
    ctx.beginPath(); ctx.arc(-6, 8, 7.5, 0, TAU); strokeMetal(ctx, '#4b5560');
    ctx.fillStyle = '#c8552f'; ctx.beginPath(); ctx.arc(-6, 8, 3, 0, TAU); ctx.fill();
    // handle
    roundRectPath(ctx, -22, -3.5, 8, 12, 2); strokeMetal(ctx, wood);
    ctx.fillStyle = color; ctx.fillRect(6, -8, 6, 2.5);
  } else if (icon === 'revolver') {
    // barrel
    roundRectPath(ctx, 0, -3.4, 26, 6.4, 2); strokeMetal(ctx, steel);
    ctx.fillStyle = '#0b1015'; ctx.fillRect(24, -1.8, 2.6, 3.6);
    ctx.strokeStyle = shine; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(3, -2.4); ctx.lineTo(22, -2.4); ctx.stroke();
    // cylinder
    ctx.beginPath(); ctx.arc(4, 1.5, 7, 0, TAU); strokeMetal(ctx, steelDark);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.4;
      ctx.fillStyle = '#0c1117'; ctx.beginPath(); ctx.arc(4 + Math.cos(a) * 4.2, 1.5 + Math.sin(a) * 4.2, 1.2, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(210,230,245,0.4)'; ctx.beginPath(); ctx.arc(2, -0.5, 1.6, 0, TAU); ctx.fill();
    // wooden grip
    ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(-14, 6); ctx.lineTo(-8, 13); ctx.lineTo(1, 3); ctx.closePath(); strokeMetal(ctx, wood);
    // trigger guard
    ctx.strokeStyle = '#3c4855'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(1, 6, 3.4, -0.3, Math.PI * 0.95); ctx.stroke();
  } else if (icon === 'shock') {
    const body = ctx.createLinearGradient(0, -6, 0, 7);
    body.addColorStop(0, '#4d7d91'); body.addColorStop(0.5, '#25404d'); body.addColorStop(1, '#12222b');
    roundRectPath(ctx, -4, -5.5, 29, 11, 3); strokeMetal(ctx, body);
    ctx.fillStyle = '#0e1b22'; ctx.fillRect(3, 4, 8, 12);
    // glowing coils
    ctx.save();
    ctx.shadowColor = '#67dff5'; ctx.shadowBlur = 8;
    ctx.fillStyle = '#67dff5'; ctx.fillRect(23, -2.4, 14, 4.8);
    ctx.fillStyle = '#c8f6ff'; for (let x = 25; x < 35; x += 4) ctx.fillRect(x, -2.4, 2, 4.8);
    ctx.restore();
    ctx.fillStyle = '#8ceaff'; ctx.beginPath(); ctx.arc(8, -2, 2.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(140,234,255,0.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(8, -2, 4.4, 0, TAU); ctx.stroke();
    ctx.fillStyle = color; ctx.fillRect(-2, -5, 2.5, 3);
  } else {
    // pistol / backup
    const bodyGrad = icon === 'pistol' ? steel : wood;
    // slide / barrel
    roundRectPath(ctx, 0, -4.2, 24, 8, 2); strokeMetal(ctx, bodyGrad);
    ctx.strokeStyle = shine; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(3, -3); ctx.lineTo(20, -3); ctx.stroke();
    // slide serrations
    ctx.fillStyle = 'rgba(10,14,19,0.55)';
    for (let x = 1; x < 8; x += 2.4) ctx.fillRect(x, -3.7, 1.3, 7.4);
    // muzzle
    ctx.fillStyle = '#090d12'; ctx.fillRect(22, -2.2, 2.4, 4.4);
    // frame + grip
    ctx.beginPath(); ctx.moveTo(-2, 2); ctx.lineTo(9, 2); ctx.lineTo(8, 8); ctx.lineTo(2, 13); ctx.lineTo(-5, 12); ctx.lineTo(-3, 4); ctx.closePath();
    strokeMetal(ctx, steelDark);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(7, 5); ctx.lineTo(2, 12); ctx.lineTo(-4, 11); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3c4855'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(3, 5.4, 2.7, -0.2, Math.PI * 0.95); ctx.stroke();
    ctx.fillStyle = color; ctx.fillRect(4, -4.2, 3, 2);
  }
  ctx.restore();
};

/** Draw the equipped weapon charm hanging from the gun. Purely visual. */
const drawCharm = (ctx: CanvasRenderingContext2D, charm: CharmDef, time: number, walkPhase: number, recoil: number, moving: boolean) => {
  if (!charm || charm.shape === 'none') return;
  const swing = Math.sin(time * 3.1 + walkPhase * 2.3) * (moving ? 0.4 : 0.18) + recoil * 0.55;
  ctx.save();
  ctx.translate(1, 8);
  ctx.rotate(swing);
  ctx.scale(1.3, 1.3);
  // chain links
  ctx.strokeStyle = 'rgba(196,210,224,0.9)';
  ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 9); ctx.stroke();
  ctx.fillStyle = '#aab8c6'; ctx.beginPath(); ctx.arc(0, 9, 1.5, 0, TAU); ctx.fill();
  const cy = 15;
  const pulse = 0.72 + 0.28 * Math.sin(time * 5 + walkPhase);
  // soft glow
  const g = ctx.createRadialGradient(0, cy, 0, 0, cy, 15);
  g.addColorStop(0, charm.glow);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.55 * pulse;
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, cy, 15, 0, TAU); ctx.fill();
  ctx.restore();

  const grad = ctx.createLinearGradient(-6, cy - 7, 6, cy + 7);
  grad.addColorStop(0, charm.color);
  grad.addColorStop(1, charm.color2);
  const edge = 'rgba(6,9,13,0.85)';
  ctx.lineWidth = 1.2;
  switch (charm.shape) {
    case 'bullet': {
      roundRectPath(ctx, -3.2, cy - 7, 6.4, 13, 3);
      ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = edge; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(-1.8, cy - 5.6, 1.4, 7);
      ctx.fillStyle = charm.color2; ctx.fillRect(-3.2, cy + 3.4, 6.4, 1.8);
      break;
    }
    case 'ribbon': {
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(0, cy - 1); ctx.lineTo(-7, cy - 6); ctx.lineTo(-6, cy + 1); ctx.closePath(); ctx.fill(); ctx.strokeStyle = edge; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, cy - 1); ctx.lineTo(7, cy - 6); ctx.lineTo(6, cy + 1); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-1.5, cy); ctx.lineTo(-5, cy + 9); ctx.lineTo(-1, cy + 7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1.5, cy); ctx.lineTo(5, cy + 9); ctx.lineTo(1, cy + 7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = charm.color; ctx.beginPath(); ctx.arc(0, cy, 2.4, 0, TAU); ctx.fill(); ctx.strokeStyle = edge; ctx.stroke();
      break;
    }
    case 'skull': {
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, cy - 0.5, 6, 0, TAU); ctx.fill(); ctx.strokeStyle = edge; ctx.stroke();
      ctx.fillStyle = grad; roundRectPath(ctx, -3, cy + 2.5, 6, 4.5, 1.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#14181e';
      ctx.beginPath(); ctx.arc(-2.3, cy - 1, 1.6, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(2.3, cy - 1, 1.6, 0, TAU); ctx.fill();
      ctx.fillRect(-0.8, cy + 3.4, 1.6, 2.4);
      break;
    }
    case 'ember': {
      const wob = Math.sin(time * 6) * 0.5;
      ctx.beginPath();
      ctx.moveTo(0, cy - 7 + wob); ctx.lineTo(5.6, cy - 1); ctx.lineTo(4.4, cy + 5); ctx.lineTo(0, cy + 7); ctx.lineTo(-4.6, cy + 4.6); ctx.lineTo(-5.6, cy - 1.5); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill(); ctx.strokeStyle = edge; ctx.stroke();
      ctx.fillStyle = 'rgba(255,245,200,0.9)';
      ctx.beginPath(); ctx.arc(-0.6, cy + 1, 2.4 + Math.sin(time * 8) * 0.4, 0, TAU); ctx.fill();
      break;
    }
    case 'star': {
      starPath(ctx, 0, cy, 7.6, 3.3, 5, time * 0.6);
      ctx.fillStyle = grad; ctx.fill(); ctx.strokeStyle = edge; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.arc(-1.6, cy - 2, 1.4, 0, TAU); ctx.fill();
      break;
    }
    case 'halo': {
      ctx.save();
      ctx.shadowColor = charm.color; ctx.shadowBlur = 8;
      ctx.strokeStyle = charm.color; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(0, cy, 6.4, 4.2, 0.3, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(0, cy, 6.4, 4.2, 0.3, -0.6, 1.2); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = charm.color2; ctx.beginPath(); ctx.arc(0, cy, 2, 0, TAU); ctx.fill();
      break;
    }
    case 'heart': {
      ctx.fillStyle = grad;
      roundRectPath(ctx, -2.2, cy - 6.4, 4.4, 12.8, 1.5); ctx.fill(); ctx.strokeStyle = edge; ctx.stroke();
      roundRectPath(ctx, -6.4, cy - 2.2, 12.8, 4.4, 1.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(-1.2, cy - 5, 1.2, 4);
      break;
    }
    case 'bolt': {
      ctx.beginPath();
      ctx.moveTo(1.5, cy - 8); ctx.lineTo(-5, cy + 1); ctx.lineTo(-0.5, cy + 1); ctx.lineTo(-2, cy + 8); ctx.lineTo(5.4, cy - 2); ctx.lineTo(0.8, cy - 2); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill(); ctx.strokeStyle = edge; ctx.stroke();
      ctx.fillStyle = 'rgba(245,235,255,0.7)'; ctx.beginPath(); ctx.arc(-1, cy - 2, 1.2, 0, TAU); ctx.fill();
      break;
    }
    default:
      break;
  }
  ctx.restore();
};

export const drawPlayer = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  const p = game.player;
  const run = game.run;
  if (!run) return;
  const pAngle = p.aimAngle;
  const av = resolveAvatar(game.profile);
  ctx.save();
  ctx.translate(p.x, p.y);

  // avatar accent halo: shows the equipped avatar identity in the world
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `${av.glow}55`;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 8, 31, 15, 0, 0, TAU); ctx.stroke();
  ctx.restore();

  // Adrenaline / low-health pulse
  const low = run.health / run.maxHealth < 0.35;
  if (low && p.alive) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 7);
    ctx.strokeStyle = `rgba(255,70,70,${0.18 + pulse * 0.18})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 30 + pulse * 4, 0, TAU); ctx.stroke();
  }

  // layered ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  ctx.beginPath(); ctx.ellipse(7, 11, 28, 18, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath(); ctx.ellipse(4, 8, 22, 14, 0, 0, TAU); ctx.fill();

  // selection ring under feet (subtle)
  ctx.strokeStyle = 'rgba(120,200,230,0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(0, 7, 27, 12, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(120,200,230,0.1)';
  ctx.beginPath(); ctx.ellipse(0, 7, 33, 15, 0, 0, TAU); ctx.stroke();

  // legs/lower body — stride along the movement direction
  const stride = p.moving ? Math.sin(p.walkPhase) * 7.5 : 0;
  ctx.save();
  ctx.rotate(p.moveAngle);
  const pants = ctx.createLinearGradient(-14, -12, 4, 12);
  pants.addColorStop(0, av.suit);
  pants.addColorStop(1, '#111821');
  for (const side of [-1, 1]) {
    const off = side * stride;
    // thigh
    ctx.fillStyle = pants;
    ctx.beginPath(); ctx.ellipse(-3 + off * 0.5, side * 8.5, 9.5, 6, side * 0.12, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
    // boot
    ctx.fillStyle = '#0d1319';
    ctx.beginPath(); ctx.ellipse(1.5 + off * 0.9, side * 8.8, 6.6, 4.4, side * 0.1, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(150,185,215,0.2)';
    ctx.beginPath(); ctx.ellipse(0.4 + off * 0.9, side * 8.2, 3.4, 1.6, side * 0.1, 0, TAU); ctx.fill();
  }
  ctx.restore();

  // torso — faces aim direction
  ctx.save();
  ctx.rotate(pAngle);
  const bob = p.moving ? Math.sin(p.walkPhase * 2) * 0.8 : 0;
  const movingNow = p.moving;

  // scarf tail flutters opposite to aim
  const flutter = Math.sin(time * 4.2 + p.walkPhase) * 2.2;
  ctx.strokeStyle = av.scarf; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-9, 7); ctx.quadraticCurveTo(-20, 11 + flutter, -27 - Math.abs(flutter), 8 + flutter * 1.4); ctx.stroke();
  ctx.strokeStyle = av.scarf; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(-9, 6.4); ctx.quadraticCurveTo(-19, 9.4 + flutter, -25 - Math.abs(flutter), 7 + flutter * 1.3); ctx.stroke();
  ctx.lineCap = 'butt';

  // backpack
  roundRectPath(ctx, -25, -11, 15, 22, 4.5);
  const pack = ctx.createLinearGradient(-25, 0, -10, 0);
  pack.addColorStop(0, '#131a22'); pack.addColorStop(0.6, '#222d39'); pack.addColorStop(1, '#151d26');
  ctx.fillStyle = pack; ctx.fill();
  ctx.strokeStyle = '#425263'; ctx.lineWidth = 1.5; ctx.stroke();
  // pack details: bedroll on top, orange pouch, reflective strip
  ctx.fillStyle = '#3a4c5e'; roundRectPath(ctx, -23.5, -9.5, 4, 19, 2); ctx.fill();
  ctx.fillStyle = '#c7592e'; roundRectPath(ctx, -20.5, 3.4, 8, 5.4, 1.5); ctx.fill();
  ctx.fillStyle = 'rgba(230,240,250,0.5)'; ctx.fillRect(-20.5, -7.6, 8, 1.6);
  ctx.fillStyle = '#202b36'; ctx.beginPath(); ctx.arc(-15.5, -1.5, 2.2, 0, TAU); ctx.fill();

  // jacket / torso — layered gradient with inner vest
  const jacket = ctx.createLinearGradient(-10, -15, 12, 15);
  jacket.addColorStop(0, av.trim);
  jacket.addColorStop(0.45, av.suit);
  jacket.addColorStop(1, '#162230');
  ctx.fillStyle = jacket;
  ctx.beginPath();
  ctx.ellipse(0, bob, 14.5, 19.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = av.trim; ctx.lineWidth = 2; ctx.stroke();
  // inner armor vest
  const vest = ctx.createLinearGradient(-4, -12, 12, 12);
  vest.addColorStop(0, av.suit); vest.addColorStop(1, '#131c26');
  ctx.fillStyle = vest;
  ctx.beginPath();
  ctx.moveTo(1, -12.5 + bob); ctx.lineTo(10, -8 + bob); ctx.lineTo(12.5, 0 + bob); ctx.lineTo(10, 8 + bob); ctx.lineTo(1, 12.5 + bob); ctx.lineTo(-2.5, 0 + bob); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,195,225,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
  // vest plates
  ctx.strokeStyle = 'rgba(8,14,20,0.55)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(2, 0 + bob); ctx.lineTo(11.5, 0 + bob); ctx.moveTo(2, -5.5 + bob); ctx.lineTo(10, -4 + bob); ctx.moveTo(2, 5.5 + bob); ctx.lineTo(10, 4 + bob); ctx.stroke();
  // chest status light
  const led = 0.7 + 0.3 * Math.sin(time * 4);
  ctx.save();
  ctx.shadowColor = av.visor; ctx.shadowBlur = 7;
  ctx.fillStyle = av.visor;
  ctx.beginPath(); ctx.arc(6.5, -8 + bob, 2, 0, TAU); ctx.fill();
  ctx.restore();

  // shoulder pads with highlight
  for (const side of [-1, 1]) {
    const sy = side * 15;
    const pad = ctx.createLinearGradient(0, sy - 6, 0, sy + 6);
    pad.addColorStop(0, av.trim); pad.addColorStop(1, '#1d2835');
    ctx.fillStyle = pad;
    ctx.beginPath(); ctx.ellipse(2, sy, 8, 6, side * 0.2, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#1a2634'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(185,220,245,0.4)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(3, sy - 1.6 * side, 4.6, 2.2, side * 0.2, 0, TAU); ctx.stroke();
  }

  // collar / scarf wrap
  ctx.strokeStyle = av.scarf; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(4, 0, 9, -1.2, 1.2); ctx.stroke();
  ctx.strokeStyle = av.scarf; ctx.lineWidth = 4.4;
  ctx.beginPath(); ctx.arc(4, 0, 9, -1.18, 1.18); ctx.stroke();
  ctx.lineCap = 'butt';

  // gun arm & weapon
  const current = run.currentGun;
  const slot = run[current];
  const rt = run.guns![current];
  const recoil = Math.min(1, slot.recoil);
  // Weapon animation: recoil kick from drawHeldWeapon, idle/walk sway, and a reload dip with a spare magazine.
  const reloadT = slot.reloading ? 1 - clamp(slot.reloadTimer / Math.max(0.01, slot.reloadDuration), 0, 1) : 0;
  const reloadDip = slot.reloading ? Math.sin(reloadT * Math.PI) : 0;
  const idleSway = p.moving ? Math.sin(p.walkPhase) * 1.1 : Math.sin(time * 1.8) * 0.7;
  ctx.save();
  ctx.translate(10, 9 + idleSway * 0.6);
  ctx.rotate(reloadDip * 0.42);
  ctx.translate(-reloadDip * 5, reloadDip * 7);
  drawHeldWeapon(ctx, rt.def.icon, rt.color, recoil);
  // grip glove
  ctx.fillStyle = '#1d2a37';
  ctx.beginPath(); ctx.arc(1, 5, 5.2, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0c1218'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = 'rgba(130,170,200,0.35)';
  ctx.beginPath(); ctx.arc(0, 3.6, 2.2, 0, TAU); ctx.fill();
  // weapon charm hangs off the grip
  drawCharm(ctx, CHARMS[game.profile.equippedCharm], time, p.walkPhase, recoil, movingNow);
  if (slot.reloading && reloadDip > 0.12) {
    ctx.save();
    ctx.translate(-3, 12 + reloadDip * 10);
    ctx.rotate(0.35 * reloadDip);
    const mag = ctx.createLinearGradient(-3.5, 0, 3.5, 0);
    mag.addColorStop(0, '#3c4855'); mag.addColorStop(0.5, '#222b35'); mag.addColorStop(1, '#131920');
    ctx.fillStyle = mag;
    ctx.fillRect(-3.5, 0, 7, 14);
    ctx.strokeStyle = 'rgba(6,9,13,0.85)'; ctx.lineWidth = 1; ctx.strokeRect(-3.5, 0, 7, 14);
    ctx.fillStyle = '#e2b45c';
    ctx.fillRect(-3.5, 0, 7, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(-2.4, 4, 1.2, 8);
    ctx.restore();
  }
  ctx.restore();

  // support arm (reaching to the foregrip)
  ctx.strokeStyle = '#0f1720'; ctx.lineWidth = 8.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(3, -12); ctx.lineTo(17, -4); ctx.stroke();
  ctx.strokeStyle = '#31465a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(3, -12); ctx.lineTo(13, -6.5); ctx.lineTo(19, -3); ctx.stroke();
  ctx.fillStyle = '#1d2a37'; ctx.beginPath(); ctx.arc(20, -2.6, 4.2, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0c1218'; ctx.lineWidth = 1.3; ctx.stroke();
  // second arm supporting the grip
  ctx.strokeStyle = '#0f1720'; ctx.lineWidth = 7.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(4, 14); ctx.lineTo(18, 11); ctx.stroke();
  ctx.strokeStyle = '#2a3d50'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(4, 14); ctx.lineTo(15, 11.6); ctx.lineTo(20, 11); ctx.stroke();
  ctx.lineCap = 'butt';

  // head
  const headG = ctx.createRadialGradient(3, -4, 1.5, 1, 0, 13);
  headG.addColorStop(0, '#f6d6b8');
  headG.addColorStop(0.62, '#cf9f7c');
  headG.addColorStop(1, '#8f6a51');
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.arc(0.5, 1.4, 11.6, 0, TAU); ctx.fill();
  ctx.fillStyle = headG;
  ctx.beginPath(); ctx.arc(1, 0, 10.8, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#141b23'; ctx.lineWidth = 2; ctx.stroke();
  // hair / cap back
  const hair = ctx.createLinearGradient(-10, -10, 4, 10);
  hair.addColorStop(0, av.suit); hair.addColorStop(1, '#161c23');
  ctx.fillStyle = hair;
  ctx.beginPath(); ctx.arc(-1, 0, 10.6, Math.PI * 0.52, Math.PI * 1.48); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(140,175,205,0.3)'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.arc(-1, 0, 8.6, Math.PI * 0.7, Math.PI * 1.3); ctx.stroke();
  // ear
  ctx.fillStyle = '#b98a69';
  ctx.beginPath(); ctx.ellipse(-1.5, -9.6, 2.4, 3.2, 0.2, 0, TAU); ctx.fill();
  // headset band + earpiece
  ctx.strokeStyle = '#1c2530'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(0, 0, 11.2, Math.PI * 0.78, Math.PI * 1.22); ctx.stroke();
  ctx.fillStyle = '#2b3846'; roundRectPath(ctx, -5.5, -12.6, 6, 4.6, 1.6); ctx.fill();
  ctx.fillStyle = av.visor; ctx.fillRect(-4.2, -11.4, 2.6, 1.6);
  // tactical visor with cyan glint
  ctx.save();
  ctx.shadowColor = av.visor; ctx.shadowBlur = 6;
  ctx.strokeStyle = av.visor; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(5.6, -5.6); ctx.lineTo(10.6, -3.6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(5.6, 5.6); ctx.lineTo(10.6, 3.6); ctx.stroke();
  ctx.restore();
  ctx.lineCap = 'butt';
  // visor bridge
  ctx.strokeStyle = '#1b2632'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(9, -3.6); ctx.quadraticCurveTo(11.8, 0, 9, 3.6); ctx.stroke();

  // quick-use animation: melee swings a blade arc, utility cocks and throws / activates gear
  if (p.castTimer > 0 && p.castKind) {
    const ct = clamp(1 - p.castTimer / Math.max(0.01, p.castDuration), 0, 1);
    const sw = Math.sin(ct * Math.PI);
    ctx.save();
    if (p.castKind === 'melee') {
      ctx.rotate(-1.25 + sw * 2.5);
      ctx.translate(12, 6);
      // gloved arm + swinging blade
      ctx.strokeStyle = '#0f1720'; ctx.lineWidth = 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(12, 0); ctx.stroke();
      ctx.strokeStyle = av.trim; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(9, 0); ctx.stroke();
      ctx.strokeStyle = '#e8f4ff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(46, 0); ctx.stroke();
      ctx.strokeStyle = av.glow; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(44, 0); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath(); ctx.arc(14, 0, 34 * sw, -0.9, 0.9); ctx.lineTo(14, 0); ctx.closePath(); ctx.fill();
      ctx.lineCap = 'butt';
    } else {
      ctx.rotate(-0.9 + sw * 1.7);
      ctx.translate(14, 0);
      ctx.strokeStyle = '#0f1720'; ctx.lineWidth = 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-14, 4); ctx.lineTo(6, -6); ctx.stroke();
      ctx.strokeStyle = av.trim; ctx.lineWidth = 5.5;
      ctx.beginPath(); ctx.moveTo(-14, 4); ctx.lineTo(4, -5); ctx.stroke();
      const ucol = run.utilityRt?.color ?? '#ffcf7a';
      ctx.fillStyle = ucol; ctx.strokeStyle = '#0c1218'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(10, -8, 6 + sw * 2, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(8, -10, 2, 0, TAU); ctx.fill();
      ctx.lineCap = 'butt';
    }
    ctx.restore();
  }

  // muzzle flash (layered star + core + smoke ring)
  if (slot.muzzleFlash > 0.01) {
    const f = slot.muzzleFlash;
    const fx = 58;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fg = ctx.createRadialGradient(fx + 6, 9, 0, fx + 6, 9, 30 * f + 8);
    fg.addColorStop(0, `rgba(255,240,200,${f * 0.75})`);
    fg.addColorStop(0.5, `rgba(255,180,90,${f * 0.32})`);
    fg.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(fx + 6, 9, 30 * f + 8, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgba(255,214,130,${f * 0.92})`;
    ctx.beginPath();
    ctx.moveTo(fx, 9);
    ctx.lineTo(fx + 30 * f, 9 - 10 * f);
    ctx.lineTo(fx + 14 * f, 9);
    ctx.lineTo(fx + 32 * f, 9 + 10 * f);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(255,190,95,${f * 0.8})`;
    ctx.beginPath();
    ctx.moveTo(fx + 2, 9);
    ctx.lineTo(fx + 15 * f, 9 - 5.5 * f);
    ctx.lineTo(fx + 8 * f, 9);
    ctx.lineTo(fx + 15 * f, 9 + 5.5 * f);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(255,255,240,${f})`;
    ctx.beginPath(); ctx.arc(fx + 1, 9, 5.5 * f, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${f * 0.7})`; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(fx + 4, 9); ctx.lineTo(fx + 20 * f + 6, 9); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Reload indicator ring around the player
  if (slot.reloading) {
    const prog = 1 - clamp(slot.reloadTimer / Math.max(0.01, slot.reloadDuration), 0, 1);
    ctx.strokeStyle = 'rgba(10,14,20,0.78)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, 0, 39, 0, TAU); ctx.stroke();
    ctx.strokeStyle = run.currentGun === 'secondary' ? '#ffb35c' : '#73dcff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 39, -Math.PI / 2, -Math.PI / 2 + TAU * prog); ctx.stroke();
    ctx.fillStyle = '#dbe8f2'; ctx.font = '700 10px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('RELOAD', 0, -46);
  }

  // invulnerability / phoenix halo
  if (p.invuln > 0) {
    ctx.strokeStyle = `rgba(120,220,255,${0.35 + 0.3 * Math.sin(time * 18)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 31, 0, TAU); ctx.stroke();
  }

  // hurt flash
  if (p.hurtFlash > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 5, 0, 0, 44);
    g.addColorStop(0, `rgba(255,70,60,${p.hurtFlash * 0.55})`);
    g.addColorStop(1, 'rgba(255,70,60,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 44, 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
};
