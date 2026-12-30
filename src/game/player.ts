import { clamp, lerpAngle, TAU } from '../core/utils';
import { resolveCircle } from '../core/collision';
import type { Game } from './Game';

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
}

export const createPlayer = (x: number, y: number): PlayerState => ({
  x, y, vx: 0, vy: 0, radius: 18, aimAngle: 0, moveAngle: 0, walkPhase: 0, hurtFlash: 0, invuln: 0,
  alive: true, moving: false, lastTargetTime: -10, firingPrimary: false, firingSecondary: false, stepTimer: 0,
});

export const updatePlayer = (game: Game, dt: number) => {
  const p = game.player;
  const run = game.run;
  if (!run || !p.alive) return;
  const input = game.input;
  // Touch stick is analog; keyboard input is added on top and both are normalized.
  let ix = input.moveX;
  let iy = input.moveY;
  if (input.isDown('KeyA', 'ArrowLeft')) ix -= 1;
  if (input.isDown('KeyD', 'ArrowRight')) ix += 1;
  if (input.isDown('KeyW', 'ArrowUp')) iy -= 1;
  if (input.isDown('KeyS', 'ArrowDown')) iy += 1;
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
  const lowHealth = run.health / run.maxHealth < 0.35;
  let speed = 250 * s.moveSpeedMult;
  if (lowHealth && s.adrenalineMove > 0) speed *= 1 + s.adrenalineMove;
  // Minigun slows you while its barrels are spinning
  if (run.currentGun === 'primary' && run.primary.spinUp > 0.35) speed *= run.guns!.primary.movePenalty;
  if (run.currentGun === 'secondary' && run.secondary.spinUp > 0.35) speed *= run.guns!.secondary.movePenalty;

  const targetVx = ix * speed;
  const targetVy = iy * speed;
  const accel = len > 0 ? 14 : 16;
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

/** Draw a small top-down gun silhouette held by the player. */
export const drawHeldWeapon = (ctx: CanvasRenderingContext2D, icon: string, color: string, recoil: number) => {
  ctx.save();
  ctx.translate(-recoil * 7, 0);
  const dark = '#141a21';
  const metal = '#46525f';
  const mid = '#2f3944';
  if (icon === 'rifle' || icon === 'burst') {
    ctx.fillStyle = '#3c2f27'; ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(-27, -5); ctx.lineTo(-30, 4); ctx.lineTo(-8, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = mid; ctx.fillRect(-10, -4, 36, 8);
    ctx.fillStyle = metal; ctx.fillRect(20, -2.5, 20, 4);
    ctx.fillStyle = dark; ctx.fillRect(22, 2, 6, 10);
    ctx.fillStyle = '#252d36'; ctx.fillRect(2, 4, 8, 13);
    if (icon === 'burst') { ctx.fillStyle = '#6d7c8b'; ctx.fillRect(2, -9, 16, 4); }
  } else if (icon === 'smg') {
    ctx.fillStyle = mid; ctx.fillRect(-10, -4, 26, 8);
    ctx.fillStyle = metal; ctx.fillRect(16, -2.5, 12, 4);
    ctx.fillStyle = dark; ctx.fillRect(8, 3, 6, 12);
    ctx.fillRect(-22, -3, 12, 3); ctx.fillRect(-22, 1, 12, 3);
  } else if (icon === 'shotgun') {
    ctx.fillStyle = '#4b3626'; ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(-27, -4); ctx.lineTo(-30, 5); ctx.lineTo(-8, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#232b33'; ctx.fillRect(-10, -4, 34, 8);
    ctx.fillStyle = metal; ctx.fillRect(22, -3.5, 24, 3.4); ctx.fillRect(22, 0.2, 24, 3.4);
    ctx.fillStyle = '#5d3c28'; ctx.fillRect(6, 3, 18, 5);
  } else if (icon === 'crossbow') {
    ctx.fillStyle = '#54402e'; ctx.fillRect(-12, -3, 36, 6);
    ctx.strokeStyle = '#7d6a52'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(10, -17); ctx.quadraticCurveTo(20, 0, 10, 17); ctx.stroke();
    ctx.strokeStyle = 'rgba(220,230,235,0.75)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(10, -16); ctx.lineTo(-4, 0); ctx.lineTo(10, 16); ctx.stroke();
    ctx.fillStyle = '#c9d8dd'; ctx.fillRect(14, -1.3, 30, 2.6);
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(44, 0); ctx.lineTo(36, -4); ctx.lineTo(36, 4); ctx.closePath(); ctx.fill();
  } else if (icon === 'minigun') {
    ctx.fillStyle = mid; roundRectPath(ctx, -14, -8, 30, 16, 4); ctx.fill();
    ctx.fillStyle = metal; ctx.fillRect(14, -7, 24, 3.4); ctx.fillRect(14, -2, 24, 3.4); ctx.fillRect(14, 3, 24, 3.4);
    ctx.fillStyle = '#596673'; ctx.fillRect(34, -8, 5, 16);
    ctx.fillStyle = '#6b4a2c'; ctx.fillRect(-20, -3, 8, 12);
  } else if (icon === 'revolver') {
    ctx.fillStyle = metal; ctx.fillRect(0, -3, 24, 5);
    ctx.fillStyle = '#3a4652'; ctx.beginPath(); ctx.arc(4, 1, 6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#49362a'; ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(-14, 6); ctx.lineTo(-8, 12); ctx.lineTo(1, 3); ctx.closePath(); ctx.fill();
  } else if (icon === 'shock') {
    ctx.fillStyle = '#25404d'; ctx.fillRect(-2, -5, 26, 10);
    ctx.fillStyle = '#67dff5'; ctx.fillRect(22, -2, 14, 4);
    ctx.fillStyle = '#1a2d37'; ctx.fillRect(2, 4, 8, 12);
    ctx.fillStyle = '#8ceaff'; ctx.beginPath(); ctx.arc(8, -1, 2.4, 0, TAU); ctx.fill();
  } else {
    // pistol / backup
    ctx.fillStyle = icon === 'pistol' ? metal : '#7a6248';
    ctx.fillRect(0, -4, 23, 7);
    ctx.fillStyle = mid; ctx.fillRect(2, -5.5, 16, 2);
    ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(-1, 2); ctx.lineTo(3, 12); ctx.lineTo(10, 12); ctx.lineTo(8, 2); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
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

export const drawPlayer = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  const p = game.player;
  const run = game.run;
  if (!run) return;
  const pAngle = p.aimAngle;
  ctx.save();
  ctx.translate(p.x, p.y);

  // Adrenaline / low-health pulse
  const low = run.health / run.maxHealth < 0.35;
  if (low && p.alive) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 7);
    ctx.strokeStyle = `rgba(255,70,70,${0.18 + pulse * 0.18})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 30 + pulse * 4, 0, TAU); ctx.stroke();
  }

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(5, 9, 24, 15, 0, 0, TAU); ctx.fill();

  // selection ring under feet (subtle)
  ctx.strokeStyle = 'rgba(120,200,230,0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(0, 7, 26, 11, 0, 0, TAU); ctx.stroke();

  // legs/lower body
  const stride = p.moving ? Math.sin(p.walkPhase) * 7 : 0;
  ctx.save();
  ctx.rotate(p.moveAngle);
  ctx.fillStyle = '#1a232d';
  ctx.beginPath(); ctx.ellipse(-2 + stride * 0.5, -8, 8, 5.5, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-2 - stride * 0.5, 8, 8, 5.5, 0, 0, TAU); ctx.fill();
  ctx.restore();

  // torso — faces aim direction
  ctx.save();
  ctx.rotate(pAngle);
  const bob = p.moving ? Math.sin(p.walkPhase * 2) * 0.8 : 0;
  // backpack
  ctx.fillStyle = '#1a2028';
  roundRectPath(ctx, -22, -10, 13, 20, 4); ctx.fill();
  ctx.strokeStyle = '#3d4a57'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#c7592e'; ctx.fillRect(-20, 4, 7, 3);
  // jacket / torso
  const jacket = ctx.createLinearGradient(-10, -14, 10, 14);
  jacket.addColorStop(0, '#3b4c5e');
  jacket.addColorStop(0.55, '#283645');
  jacket.addColorStop(1, '#18232f');
  ctx.fillStyle = jacket;
  ctx.beginPath();
  ctx.ellipse(0, bob, 14, 19, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#5d7388'; ctx.lineWidth = 2; ctx.stroke();
  // shoulder pads
  ctx.fillStyle = '#324354';
  ctx.beginPath(); ctx.ellipse(2, -15, 7.5, 5.5, 0.2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(2, 15, 7.5, 5.5, -0.2, 0, TAU); ctx.fill();
  // collar / scarf
  ctx.strokeStyle = '#b85b36'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(4, 0, 9, -1.15, 1.15); ctx.stroke();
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
  if (slot.reloading && reloadDip > 0.12) {
    ctx.save();
    ctx.translate(-3, 12 + reloadDip * 10);
    ctx.rotate(0.35 * reloadDip);
    ctx.fillStyle = '#232c35';
    ctx.fillRect(-3.5, 0, 7, 14);
    ctx.fillStyle = '#e2b45c';
    ctx.fillRect(-3.5, 0, 7, 3);
    ctx.restore();
  }
  ctx.restore();
  // support arm
  ctx.strokeStyle = '#2e3e4f'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(2, -12); ctx.lineTo(16, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, 14); ctx.lineTo(18, 11); ctx.stroke();
  ctx.lineCap = 'butt';
  // head
  const headG = ctx.createRadialGradient(1, -3, 2, 1, 0, 12);
  headG.addColorStop(0, '#f1cdb0');
  headG.addColorStop(0.7, '#c99a78');
  headG.addColorStop(1, '#8f6a51');
  ctx.fillStyle = headG;
  ctx.beginPath(); ctx.arc(1, 0, 10.5, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#1a2129'; ctx.lineWidth = 2; ctx.stroke();
  // hair / cap back
  ctx.fillStyle = '#20272f';
  ctx.beginPath(); ctx.arc(-1, 0, 10.3, Math.PI * 0.55, Math.PI * 1.45); ctx.closePath(); ctx.fill();
  // eye glint / visor
  ctx.strokeStyle = 'rgba(120,220,255,0.75)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(7, -4.5); ctx.lineTo(10.5, -3.5); ctx.stroke();

  // muzzle flash
  if (slot.muzzleFlash > 0.01) {
    const f = slot.muzzleFlash;
    const fx = 58;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,214,130,${f * 0.9})`;
    ctx.beginPath();
    ctx.moveTo(fx, 9);
    ctx.lineTo(fx + 24 * f, 9 - 9 * f);
    ctx.lineTo(fx + 12 * f, 9);
    ctx.lineTo(fx + 26 * f, 9 + 9 * f);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(255,255,235,${f})`;
    ctx.beginPath(); ctx.arc(fx, 9, 5.5 * f, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // Reload indicator ring around the player
  if (slot.reloading) {
    const prog = 1 - clamp(slot.reloadTimer / Math.max(0.01, slot.reloadDuration), 0, 1);
    ctx.strokeStyle = 'rgba(10,14,20,0.75)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, 0, 38, 0, TAU); ctx.stroke();
    ctx.strokeStyle = current === 'secondary' ? '#ffb35c' : '#73dcff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 38, -Math.PI / 2, -Math.PI / 2 + TAU * prog); ctx.stroke();
    ctx.fillStyle = '#dbe8f2'; ctx.font = '700 10px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('RELOAD', 0, -45);
  }
  ctx.restore();

  // invulnerability / phoenix halo
  if (p.invuln > 0) {
    ctx.strokeStyle = `rgba(120,220,255,${0.35 + 0.3 * Math.sin(time * 18)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.stroke();
  }

  // hurt flash
  if (p.hurtFlash > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 5, 0, 0, 42);
    g.addColorStop(0, `rgba(255,70,60,${p.hurtFlash * 0.55})`);
    g.addColorStop(1, 'rgba(255,70,60,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 42, 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
};
