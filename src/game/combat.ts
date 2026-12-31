import { angleDiff, clamp, dist, rand, segmentCircleHit, TAU } from '../core/utils';
import { pointBlocked } from '../core/collision';
import { WEAPONS } from '../data/weapons';
import type { GunRuntime } from '../data/weapons';
import { OVERDRIVE } from '../data/ultimates';
import { REGEN_DELAY } from './run';
import type { SlotKey } from '../core/types';
import type { Enemy, PlayerProjectile, EnemyProjectile, ThrownUtility } from './entities';
import type { Game } from './Game';
import { spawnDrops, spawnBossRewards } from './pickups';

export type DamageSource = 'bullet' | 'shotgun' | 'melee' | 'grenade' | 'molotov' | 'explosion' | 'chain' | 'burn' | 'bleed' | 'shock' | 'nova' | 'drone' | 'ring' | 'phoenix' | 'mine' | 'throw';

export interface DamageOpts {
  source: DamageSource;
  canHeadshot?: boolean;
  chainDepth?: number;
  quiet?: boolean;
  noKnockback?: boolean;
  knockback?: number;
  angle?: number;
  hitX?: number;
  hitY?: number;
  weaponName?: string;
  forceHeadshot?: boolean;
}

export interface DamageResult {
  killed: boolean;
  damage: number;
  headshot: boolean;
}

export interface ExplodeOpts {
  source: DamageSource;
  excludeId?: number;
  color?: string;
  color2?: string;
  knockback?: number;
  shake?: number;
  intensity?: number;
  quietVisual?: boolean;
}

let floatCount = 0;

/** Fog shortens how far the survivor can target and shoot (up to 20%). */
const fogRangeMult = (game: Game) => 1 - 0.2 * clamp(game.weather.params.fog, 0, 1);
/** Storm wind widens the survivor's weapon spread (up to 35%). */
const stormSpreadMult = (game: Game) => 1 + 0.35 * clamp(game.weather.params.storm, 0, 1);
/** Overdrive adds a temporary fire-rate boost on top of every other fire-rate bonus. */
const overdriveFireRate = (game: Game, rt: GunRuntime) => rt.fireRate * (game.run!.overdriveTimer > 0 ? OVERDRIVE.fireRateMult : 1);

// ─────────────────────── targeting & weapon firing ───────────────────────

export const mouseWorld = (game: Game) => {
  const zoom = game.cam.zoom;
  return {
    x: game.cam.x + (game.input.mouseX - game.screenW / 2) / zoom,
    y: game.cam.y + (game.input.mouseY - game.screenH / 2) / zoom,
  };
};

/** True when no building, vehicle or prop sits between (x, y) and the target. Bullets pass through tree canopies, so trees do not block fire. */
export const hasDirectLineOfFire = (game: Game, x: number, y: number, e: Enemy): boolean => {
  const dx = e.x - x;
  const dy = e.y - y;
  const len = Math.hypot(dx, dy);
  if (len < 28) return true;
  const colliders = game.world.colliders;
  const steps = Math.ceil(len / 18);
  // Skip the last few pixels: the target hugs its own cover, and the shot only needs to reach the target.
  const endT = Math.max(0.2, (len - Math.max(10, e.radius * 0.45)) / len);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (t < 0.05 || t > endT) continue;
    if (pointBlocked(x + dx * t, y + dy * t, 2.5, colliders, true)) return false;
  }
  return true;
};

export const findCursorTarget = (game: Game, gun: GunRuntime, focus: boolean): Enemy | null => {
  const p = game.player;
  const m = mouseWorld(game);
  const cursorA = Math.atan2(m.y - p.y, m.x - p.x);
  const bias = focus ? 0.55 : 0.18;
  const focusFactor = focus ? 0.72 : 0.88;
  let best: Enemy | null = null;
  let bestScore = Infinity;
  for (const e of game.enemies) {
    if (e.dead) continue;
    if (e.boss?.invulnerable) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy) - e.radius * 0.45;
    if (d > gun.range * fogRangeMult(game) + e.radius * 0.55) continue;
    // Never aim through solid cover. Only targets with a direct line of fire can be auto-targeted.
    if (!hasDirectLineOfFire(game, p.x, p.y, e)) continue;
    // Nearby threats always win. The cursor only nudges the choice between similar distances.
    let score = Math.max(0, d);
    if (e.spawnGrace > 0.3) score *= 1.08;
    if (e.kind === 'egg') score *= 1.4;
    const da = Math.abs(angleDiff(Math.atan2(dy, dx), cursorA));
    if (da < 0.75) {
      const nearCursor = 1 - da / 0.75;
      score *= 1 - bias * nearCursor * focusFactor;
      if (focus && da < 0.28) score *= 0.82;
    }
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
};

export const findNearestTarget = (game: Game, range: number): Enemy | null => {
  const p = game.player;
  const maxRange = range * fogRangeMult(game);
  let best: Enemy | null = null;
  let bestD = Infinity;
  for (const e of game.enemies) {
    if (e.dead || e.boss?.invulnerable) continue;
    const d = dist(p.x, p.y, e.x, e.y) - e.radius * 0.45;
    if (d > maxRange + e.radius * 0.55) continue;
    if (!hasDirectLineOfFire(game, p.x, p.y, e)) continue;
    const score = d * (e.kind === 'egg' ? 1.35 : e.spawnGrace > 0.3 ? 1.06 : 1);
    if (score < bestD) { bestD = score; best = e; }
  }
  return best;
};

const startReload = (game: Game, key: 'primary' | 'secondary', silent = false): boolean => {
  const run = game.run!;
  const slot = run[key];
  const rt = run.guns![key];
  if (slot.reloading || slot.mag >= slot.maxMag || slot.reserve <= 0) return false;
  // Only one gun reloads at a time: starting a reload cancels the other gun's reload.
  const other = run[key === 'primary' ? 'secondary' : 'primary'];
  if (other.reloading) {
    other.reloading = false;
    other.reloadTimer = 0;
    other.reloadDuration = 1;
  }
  slot.reloading = true;
  slot.reloadDuration = Math.max(0.25, rt.reloadTime * (run.overdriveTimer > 0 ? OVERDRIVE.reloadMult : 1));
  slot.reloadTimer = slot.reloadDuration;
  slot.burstLeft = 0;
  if (!silent) game.audio.reload(rt.sound, 'start');
  return true;
};

const tickReload = (game: Game, key: 'primary' | 'secondary', dt: number) => {
  const run = game.run!;
  const slot = run[key];
  if (!slot.reloading) return;
  slot.reloadTimer -= dt;
  if (slot.reloadTimer <= 0) {
    slot.reloading = false;
    slot.reloadTimer = 0;
    const need = slot.maxMag - slot.mag;
    const take = Math.min(need, slot.reserve);
    slot.mag += take;
    slot.reserve -= take;
    const rt = run.guns![key];
    game.audio.reload(rt.sound, 'end');
    const p = game.player;
    game.spawnBurst(p.x, p.y, 5, '#ffd88a', 70, 0.35, 'spark');
    // R pressed with both guns empty: continue straight into the holstered gun.
    if (run.reloadQueue === key) {
      run.reloadQueue = null;
    } else if (run.reloadQueue) {
      const next = run.reloadQueue;
      run.reloadQueue = null;
      startReload(game, next);
    }
  }
};

const createProjectile = (
  game: Game, x: number, y: number, angle: number, speed: number, damage: number, rt: GunRuntime, opts: {
    isRing?: boolean; fromDrone?: boolean; colorOverride?: string; radiusOverride?: number; lifeMul?: number; freeShot?: boolean; pierceBonus?: number;
  } = {},
): PlayerProjectile => {
  const stats = game.run!.stats;
  const life = (((rt.range * fogRangeMult(game)) / Math.max(100, speed)) * 1.12 + 0.06) * (opts.lifeMul ?? 1);
  const kind = opts.fromDrone ? 'drone' : opts.isRing ? 'ring' : rt.projectileKind;
  const radius = opts.radiusOverride ?? (kind === 'heavy' ? 5 : kind === 'bolt' ? 3.6 : kind === 'shock' ? 4.6 : kind === 'drone' ? 3.6 : 3.2);
  return {
    id: game.nextId(), x, y, prevX: x, prevY: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, radius,
    damage, pierceLeft: rt.pierce + (opts.pierceBonus ?? 0), chainLeft: rt.chain, explodeRadius: rt.explodeRadius, explodeFrac: rt.explodeFrac,
    life, maxLife: life, color: opts.colorOverride ?? rt.color, kind, knockback: rt.knockback, hitIds: new Set(), isRing: !!opts.isRing,
    chainDepth: 0, trail: [], weaponName: opts.fromDrone ? 'Watcher Drone' : rt.def.name, fromDrone: opts.fromDrone, freeShot: opts.freeShot,
  };
};

const fireOneShot = (game: Game, key: 'primary' | 'secondary', rt: GunRuntime, target: Enemy | null, angle: number) => {
  const run = game.run!;
  const slot = run[key];
  const p = game.player;
  // Extra projectiles (Split Shot / Event Horizon) each consume 1 extra round per shot.
  const extraProjectiles = Math.max(0, rt.projectiles - (rt.def.projectiles ?? 1));
  const ammoCost = 1 + extraProjectiles;
  if (slot.mag < ammoCost) return false;
  const stats = run.stats;
  const overdrive = run.overdriveTimer > 0;
  const free = overdrive || Math.random() < stats.ammoFreeChance;
  if (!free) slot.mag -= ammoCost;
  const shotDamage = rt.damage * (overdrive ? OVERDRIVE.damageMult : 1);
  run.shotsFired++;
  slot.recoil = 1;
  slot.muzzleFlash = 1;
  run.lastFiredGun = key;
  run.lastFiredPrimary = key === 'primary' ? game.time : run.lastFiredPrimary;
  p.lastTargetTime = game.time;
  p.aimAngle = angle;

  // muzzle position (the weapon is held slightly to the player's right)
  const sideX = Math.cos(angle + Math.PI / 2) * 9;
  const sideY = Math.sin(angle + Math.PI / 2) * 9;
  const mx = p.x + Math.cos(angle) * 32 + sideX;
  const my = p.y + Math.sin(angle) * 32 + sideY;

  const totalProjectiles = rt.projectiles;
  const shotgunLike = (rt.def.projectiles ?? 1) > 1;
  const spreadRad = (rt.spread * stormSpreadMult(game) * Math.PI) / 180;
  for (let i = 0; i < totalProjectiles; i++) {
    let a: number;
    if (totalProjectiles === 1) {
      a = angle + rand(-spreadRad * 0.5, spreadRad * 0.5);
    } else if (shotgunLike && i < (rt.def.projectiles ?? 1)) {
      a = angle + ((i / (totalProjectiles - 1)) - 0.5) * spreadRad + rand(-0.018, 0.018);
    } else {
      // Extra projectiles from Split Shot / Event Horizon spread in a tight fan
      const extra = i - Math.floor(totalProjectiles / 2);
      a = angle + extra * 0.055 + rand(-0.014, 0.014);
    }
    const proj = createProjectile(game, mx, my, a, rt.projectileSpeed, shotDamage, rt, { freeShot: free });
    if (proj.kind !== 'bullet') proj.trail.push({ x: mx, y: my, a: 1 });
    game.projectiles.push(proj);
  }

  // Chronos Engine: every Nth shot emits a ring of spectral rounds
  if (stats.ringShotEvery > 0) {
    run.ringCounter++;
    if (run.ringCounter % stats.ringShotEvery === 0) {
      const count = 12;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU;
        const proj = createProjectile(game, p.x, p.y, a, rt.projectileSpeed * 0.85, shotDamage * stats.ringShotFrac, rt, {
          isRing: true, colorOverride: '#ff7a8c', radiusOverride: 4.4, lifeMul: 0.92,
        });
        proj.pierceLeft = Math.min(proj.pierceLeft, 1);
        game.projectiles.push(proj);
      }
      game.spawnShockwave(p.x, p.y, 16, 70, 0.32, '#ff7a8c', 3);
      game.addFloat(p.x, p.y - 44, 'CHRONOS', '#ff8f9d', 12);
      game.audio.play('shock', 0.7);
    }
  }

  if (free) {
    game.spawnBurst(mx, my, 2, '#ffe38a', 80, 0.25, 'spark');
  }
  // muzzle smoke & casing
  game.spawnBurst(mx, my, rt.projectileKind === 'heavy' ? 6 : 3, rt.color, 150, 0.18, 'muzzle');
  game.spawnParticle({
    x: p.x + Math.cos(angle) * 14, y: p.y + Math.sin(angle) * 14, vx: Math.cos(angle + 1.7) * rand(60, 110), vy: Math.sin(angle + 1.7) * rand(60, 110) - 30,
    life: 0.55, maxLife: 0.55, size: 2.1, color: '#e3b65a', kind: 'casing', drag: 2.2, grav: 170, grow: 0, rot: rand(0, TAU), vr: rand(-14, 14),
  });
  game.audio.shoot(rt.sound);
  if (rt.def.id === 'shotgun' || rt.def.id === 'revolver') game.addShake(rt.def.id === 'shotgun' ? 3.2 : 2);

  // Auto reload when the next shot no longer fits in the magazine.
  if (slot.mag < ammoCost && slot.burstLeft <= 0 && slot.reserve > 0) {
    startReload(game, key);
  }
  return true;
};

const handleGun = (game: Game, key: 'primary' | 'secondary', rt: GunRuntime, target: Enemy | null, angle: number, allowTrigger: boolean, dt: number) => {
  const run = game.run!;
  const slot = run[key];
  // Reloading locks the trigger: no gun fires while a gun is reloading. Switching slots cancels the reload.
  if (run.primary.reloading || run.secondary.reloading) return;
  const shotCost = 1 + Math.max(0, rt.projectiles - (rt.def.projectiles ?? 1));
  // Burst continuation
  if (slot.burstLeft > 0) {
    slot.burstTimer -= dt;
    if (!slot.reloading && slot.burstTimer <= 0) {
      if (slot.mag < shotCost) {
        slot.burstLeft = 0;
        if (slot.reserve > 0) startReload(game, key);
      } else {
        let tgt: Enemy | null = null;
        if (slot.burstTargetId != null) {
          const found = game.enemies.find((e) => e.id === slot.burstTargetId && !e.dead && !e.boss?.invulnerable);
          if (found && dist(found.x, found.y, game.player.x, game.player.y) < rt.range * fogRangeMult(game) + 60 && hasDirectLineOfFire(game, game.player.x, game.player.y, found)) tgt = found;
        }
        if (!tgt) tgt = key === 'primary' ? findCursorTarget(game, rt, false) : findNearestTarget(game, rt.range);
        if (!tgt) { slot.burstLeft = 0; slot.cooldown = 1 / Math.max(0.05, overdriveFireRate(game, rt)); return; }
        const a = Math.atan2(tgt.y - game.player.y, tgt.x - game.player.x);
        fireOneShot(game, key, rt, tgt, a);
        slot.burstLeft--;
        slot.burstTimer = rt.burstDelay;
        if (slot.burstLeft === 0) {
          slot.cooldown = 1 / Math.max(0.05, overdriveFireRate(game, rt));
          if (slot.mag <= 0 && slot.reserve > 0) startReload(game, key);
        }
      }
    }
    return;
  }
  if (!allowTrigger || slot.reloading || slot.cooldown > 0) return;
  if (slot.mag < shotCost) {
    if (slot.reserve > 0) startReload(game, key);
    return;
  }
  if (!target) return;
  const a = Math.atan2(target.y - game.player.y, target.x - game.player.x);
  // Initial shot of a single/burst trigger
  fireOneShot(game, key, rt, target, a);
  if (rt.burst > 1 && slot.burstLeft === 0) {
    slot.burstLeft = rt.burst - 1;
    slot.burstTimer = rt.burstDelay;
    slot.burstTargetId = target.id;
    if (slot.burstLeft === 0) slot.cooldown = 1 / Math.max(0.05, overdriveFireRate(game, rt));
  } else {
    slot.cooldown = 1 / Math.max(0.05, overdriveFireRate(game, rt));
  }
};

export const updateWeapons = (game: Game, dt: number) => {
  const run = game.run!;
  const p = game.player;
  const stats = run.stats;
  const input = game.input;

  for (const key of ['primary', 'secondary'] as const) {
    const slot = run[key];
    slot.cooldown = Math.max(0, slot.cooldown - dt);
    slot.recoil = Math.max(0, slot.recoil - dt * 9);
    slot.muzzleFlash = Math.max(0, slot.muzzleFlash - dt * 16);
    slot.spinUp = Math.max(0, slot.spinUp - dt * (key === 'primary' && slot.burstLeft > 0 ? 0.4 : 1.8));
    tickReload(game, key, dt);
    // Auto reload when the selected gun is empty. Stocks do not reload in the background.
    if (slot.mag <= 0 && slot.burstLeft === 0 && !slot.reloading && slot.reserve > 0 && key === run.currentGun) startReload(game, key);
  }
  // melee timers
  const m = run.melee;
  const mRt = run.meleeRt!;
  m.cooldown = Math.max(0, m.cooldown - dt);
  m.swingTimer = Math.max(0, m.swingTimer - dt);
  if (m.charges < m.maxCharges) {
    m.chargeTimer += dt;
    if (m.chargeTimer >= mRt.chargeRegen) {
      m.chargeTimer = 0;
      m.charges++;
    }
  } else m.chargeTimer = 0;
  // utility cooldown
  run.utility.cooldown = Math.max(0, run.utility.cooldown - dt);

  // Active slot: cycle main trigger between guns, melee and utility.
  if (input.consumeBind('cycleSlot')) {
    const next = run.cycleActiveSlot();
    game.audio.play('click');
    game.addFloat(p.x, p.y - 52, next === 'gun' ? 'ACTIVE SLOT · GUNS' : next === 'melee' ? 'ACTIVE SLOT · MELEE' : 'ACTIVE SLOT · UTILITY', next === 'gun' ? '#8fe6ff' : next === 'melee' ? '#ffd0a0' : '#ffcf8a', 13);
  }

  // Manual reload: reload the selected gun first, then queue the other one automatically.
  if (input.consumeBind('reload')) {
    const cur = run.currentGun;
    const other = cur === 'primary' ? 'secondary' : 'primary';
    const otherNeeds = !run[other].reloading && run[other].mag < run[other].maxMag && run[other].reserve > 0;
    if (startReload(game, cur)) {
      run.reloadQueue = otherNeeds ? other : null;
    } else if (otherNeeds && !run[cur].reloading) {
      run.reloadQueue = null;
      startReload(game, other);
    }
  }
  // Melee: bound key
  if (input.consumeBind('melee')) useMelee(game);
  // Utility: bound key or right click
  if (input.consumeBind('utility') || input.rightClicked) useUtility(game);

  // Weapon select: swap guns (bound key or Tab); bound slot keys pick primary, sidearm, melee and utility; the mouse wheel cycles all four.
  if (input.consumeBind('swap') || input.consume('Tab')) {
    const target = run.activeSlot !== 'gun' ? run.currentGun : run.currentGun === 'primary' ? 'secondary' : 'primary';
    selectSlot(game, target);
  }
  if (input.consumeBind('slotPrimary')) selectSlot(game, 'primary');
  if (input.consumeBind('slotSecondary')) selectSlot(game, 'secondary');
  if (input.consumeBind('slotMelee')) selectSlot(game, 'melee');
  if (input.consumeBind('slotUtility')) selectSlot(game, 'utility');
  const wheel = input.consumeWheel();
  if (wheel !== 0) selectSlot(game, run.cycleEquipSlot(wheel));

  const primaryRt = run.guns!.primary;
  const secondaryRt = run.guns!.secondary;
  const usingSecondary = run.currentGun === 'secondary';
  // AUTO-FIRE setting: when off, guns (and active melee/utility slot) only fire while LMB / touch aim is held.
  const autoFire = game.profile.settings.autoFire;
  const triggerHeld = autoFire || input.mouseDown;

  // Mouse steering: holding LMB focuses fire on the threat closest to the cursor
  const focus = input.mouseDown;
  const aimRt = usingSecondary ? secondaryRt : primaryRt;
  const aimTarget = findCursorTarget(game, aimRt, focus);
  if (focus && !aimTarget) {
    const m = mouseWorld(game);
    p.aimAngle += angleDiff(Math.atan2(m.y - p.y, m.x - p.x), p.aimAngle) * Math.min(1, dt * 14);
  }
  if (aimTarget) {
    p.lastTargetTime = game.time;
    const a = Math.atan2(aimTarget.y - p.y, aimTarget.x - p.x);
    p.aimAngle += angleDiff(a, p.aimAngle) * Math.min(1, dt * 22);
  }
  const aimAngle = aimTarget ? Math.atan2(aimTarget.y - p.y, aimTarget.x - p.x) : p.aimAngle;

  if (run.activeSlot === 'melee') {
    // Melee is the active slot: the main trigger swings automatically at the nearest infected in reach.
    if (triggerHeld) {
      let nearInReach = false;
      for (const e of game.enemies) {
        if (e.dead || e.boss?.invulnerable) continue;
        if (dist(p.x, p.y, e.x, e.y) - e.radius < run.meleeRt!.reach + 30) { nearInReach = true; break; }
      }
      if (nearInReach || input.mouseDown) useMelee(game);
    }
    if (run.secondary.burstLeft > 0) handleGun(game, 'secondary', secondaryRt, findNearestTarget(game, secondaryRt.range), p.aimAngle, false, dt);
    return;
  }
  if (run.activeSlot === 'utility') {
    // Utility is the active slot: the main trigger uses it (grenades at cursor, medkits when hurt, drone when deployed).
    const uKind = run.utilityRt!.kind;
    const hasTarget = game.enemies.some((e) => !e.dead && dist(p.x, p.y, e.x, e.y) < run.utilityRt!.range + 80);
    const wantUse = triggerHeld && (uKind === 'medkit' ? run.health < run.maxHealth - 20 : hasTarget || input.mouseDown || uKind === 'drone');
    if (wantUse) useUtility(game);
    if (run.secondary.burstLeft > 0) handleGun(game, 'secondary', secondaryRt, findNearestTarget(game, secondaryRt.range), p.aimAngle, false, dt);
    return;
  }

  if (!triggerHeld) {
    if (run.secondary.burstLeft > 0) handleGun(game, 'secondary', secondaryRt, null, p.aimAngle, false, dt);
    void stats;
    return;
  }

  if (!usingSecondary) {
    // Primary auto-fires continuously at the nearest target (cursor only nudges the choice)
    if (aimTarget) {
      handleGun(game, 'primary', primaryRt, aimTarget, aimAngle, true, dt);
      if (run.primary.recoil > 0.5) p.firingPrimary = true;
    }
    // Primary minigun-like spin-up visual feedback
    if (primaryRt.id === 'minigun' && run.primary.recoil > 0.15) run.primary.spinUp = Math.min(1, run.primary.spinUp + dt * 4);

    // Sidearm only covers when the primary is completely out of ammo. It never fires during a reload.
    const secTarget = findNearestTarget(game, secondaryRt.range);
    const primaryDry = run.primary.mag <= 0 && run.primary.reserve <= 0;
    if (secTarget && primaryDry) {
      handleGun(game, 'secondary', secondaryRt, secTarget, Math.atan2(secTarget.y - p.y, secTarget.x - p.x), true, dt);
      run.primary.spinUp = Math.max(0, run.primary.spinUp - dt * 3);
      if (run.secondary.recoil > 0.5) p.firingSecondary = true;
    } else if (run.secondary.burstLeft > 0) {
      handleGun(game, 'secondary', secondaryRt, secTarget, p.aimAngle, false, dt);
    }
  } else {
    // Sidearm is the selected weapon: it auto-fires at the nearest target in range.
    if (aimTarget) {
      handleGun(game, 'secondary', secondaryRt, aimTarget, aimAngle, true, dt);
      if (run.secondary.recoil > 0.5) p.firingSecondary = true;
    } else if (run.secondary.burstLeft > 0) {
      handleGun(game, 'secondary', secondaryRt, null, p.aimAngle, false, dt);
    }
  }

  // no-ammo feedback: periodic click
  const touch = !!game.touch?.enabled;
  if (usingSecondary) {
    if (aimTarget && run.secondary.mag <= 0 && run.secondary.reserve <= 0 && run.secondary.cooldown <= 0) {
      run.secondary.cooldown = 0.45;
      game.audio.play('empty');
      game.playerMessage(touch ? 'SIDEARM EMPTY — RELOAD OR TAP SWAP' : 'SIDEARM EMPTY — RELOAD OR PRESS X', '#ff8a7a');
    }
  } else if (aimTarget && run.primary.mag <= 0 && run.primary.reserve <= 0 && run.primary.cooldown <= 0) {
    run.primary.cooldown = 0.45;
    game.audio.play('empty');
    game.playerMessage(touch ? 'PRIMARY EMPTY — RELOAD OR TAP SWAP' : 'PRIMARY EMPTY — RELOAD OR PRESS X', '#ff8a7a');
  }
  void stats;
};

/** Select the active equipment slot: 1 primary, 2 sidearm, 3 melee, 4 utility, mouse wheel or a tapped slot chip. */
export const selectSlot = (game: Game, slot: SlotKey, announce = true) => {
  const run = game.run;
  if (!run) return;
  if (!run.selectSlot(slot)) return;
  // Switching weapons mid-reload cancels the reload (and the reload queue).
  const cancelled = run.cancelReloads();
  game.audio.play('click');
  if (cancelled) game.addFloat(game.player.x, game.player.y - 68, 'RELOAD CANCELLED', '#ffcf8a', 12);
  if (!announce) return;
  const def = WEAPONS[run[slot].weaponId];
  if (!def) return;
  const label = slot === 'primary' ? 'PRIMARY' : slot === 'secondary' ? 'SIDEARM' : slot === 'melee' ? 'MELEE' : 'UTILITY';
  const color = slot === 'primary' ? '#8fe6ff' : slot === 'secondary' ? '#ffcf8a' : slot === 'melee' ? '#ffd0a0' : '#ffcf8a';
  game.addFloat(game.player.x, game.player.y - 52, `${label} · ${def.name.toUpperCase()}`, color, 13);
  game.spawnBurst(game.player.x, game.player.y, 5, color, 90, 0.3, 'spark');
};

/** Select the active gun. X / Tab swaps, 1 picks the primary, 2 picks the sidearm. */
export const switchGun = (game: Game, key: 'primary' | 'secondary', announce = true) => selectSlot(game, key, announce);

export const useMelee = (game: Game) => {
  const run = game.run!;
  const p = game.player;
  const m = run.melee;
  const rt = run.meleeRt!;
  if (m.cooldown > 0) return;
  if (m.charges <= 0) {
    game.playerMessage('MELEE RECHARGING', '#9fb1c4');
    return;
  }
  // Quick-use swing animation on the survivor.
  p.castTimer = 0.26;
  p.castDuration = 0.26;
  p.castKind = 'melee';
  p.castAngle = 0;
  // Aim at nearest enemy in reach, otherwise the cursor.
  let best: Enemy | null = null;
  let bestD = rt.reach + 70;
  for (const e of game.enemies) {
    if (e.dead || e.boss?.invulnerable) continue;
    const d = dist(p.x, p.y, e.x, e.y) - e.radius;
    if (d < bestD && hasDirectLineOfFire(game, p.x, p.y, e)) { bestD = d; best = e; }
  }
  const mouse = mouseWorld(game);
  const angle = best ? Math.atan2(best.y - p.y, best.x - p.x) : Math.atan2(mouse.y - p.y, mouse.x - p.x);
  p.aimAngle = angle;
  p.lastTargetTime = game.time;
  m.charges--;
  m.cooldown = rt.cooldown;
  m.swingAngle = angle;
  m.swingDuration = 0.22;
  m.swingTimer = m.swingDuration;
  m.swingSide = (game.nextId() % 2 === 0) ? 1 : -1;
  game.addSlashFx(p.x, p.y, angle, rt.arc, rt.reach, rt.color, rt.id);
  game.audio.play(rt.sound);
  game.addShake(rt.id === 'war_hammer' ? 4 : 1.2);

  const hitList = game.enemies.slice();
  let hits = 0;
  for (const e of hitList) {
    if (e.dead || e.boss?.invulnerable) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > rt.reach + e.radius) continue;
    const da = Math.abs(angleDiff(Math.atan2(dy, dx), angle));
    const tolerance = rt.arc / 2 + Math.atan2(e.radius * 0.6, Math.max(24, d));
    if (da > tolerance) continue;
    if (!hasDirectLineOfFire(game, p.x, p.y, e)) continue;
    hits++;
    const res = game.damageEnemy(e, rt.damage, {
      source: 'melee', canHeadshot: true, knockback: rt.knockback, angle: Math.atan2(dy, dx), hitX: e.x, hitY: e.y, weaponName: rt.def.name,
    });
    if (!e.dead) {
      if (rt.effect === 'bleed' && !e.boss) { e.bleedTimer = rt.bleedTime; e.bleedDps = rt.bleedDps; e.bleedTick = 0.25; }
      if (rt.effect === 'stun') e.stunTimer = Math.max(e.stunTimer, rt.stunTime * (e.boss ? 0.35 : 1));
      if (rt.effect === 'bleed' && e.boss) { e.burnTimer = Math.max(e.burnTimer, rt.bleedTime); e.burnDps = rt.bleedDps; }
    }
    if (res.killed && m.charges < m.maxCharges) m.charges++;
    game.spawnBurst(e.x, e.y, 6, '#c9313a', 170, 0.36, 'blood');
  }
  void hits;
};

export const useUtility = (game: Game) => {
  const run = game.run!;
  const p = game.player;
  const slot = run.utility;
  const rt = run.utilityRt!;
  if (slot.cooldown > 0) return;
  if (rt.kind === 'medkit') {
    if (run.health >= run.maxHealth - 0.5) {
      game.playerMessage('HEALTH IS FULL', '#8fa4b8');
      return;
    }
    if (slot.charges <= 0) { game.playerMessage('NO MEDKIT CHARGES', '#ff8a7a'); return; }
    p.castTimer = 0.34; p.castDuration = 0.34; p.castKind = 'utility'; p.castAngle = p.aimAngle;
    slot.charges--;
    slot.cooldown = rt.cooldown;
    const heal = rt.damage;
    run.health = Math.min(run.maxHealth, run.health + heal);
    game.addFloat(p.x, p.y - 34, `+${Math.round(heal)} HEALTH`, '#70f0b0', 16);
    game.spawnBurst(p.x, p.y - 6, 12, '#70f0b0', 110, 0.6, 'heal');
    game.audio.play('heal');
    return;
  }
  if (slot.charges <= 0) {
    game.playerMessage(`${rt.def.name.toUpperCase()} — NO CHARGES`, '#ff8a7a');
    game.audio.play('error');
    slot.cooldown = 0.25;
    return;
  }
  const mouse = mouseWorld(game);
  let dx = mouse.x - p.x;
  let dy = mouse.y - p.y;
  let d = Math.hypot(dx, dy);
  if (d < 24) { dx = Math.cos(p.aimAngle); dy = Math.sin(p.aimAngle); d = 1; }
  const reach = Math.min(rt.range, d);
  let tx = clamp(p.x + (dx / d) * reach, 40, game.world.w - 40);
  let ty = clamp(p.y + (dy / d) * reach, 40, game.world.h - 40);
  // Avoid landing inside walls: walk the landing point back toward the player
  for (let i = 0; i < 8; i++) {
    if (!pointBlocked(tx, ty, 14, game.world.colliders, true)) break;
    tx = p.x + (tx - p.x) * 0.8;
    ty = p.y + (ty - p.y) * 0.8;
  }
  slot.charges--;
  slot.cooldown = rt.cooldown;
  p.castTimer = 0.3; p.castDuration = 0.3; p.castKind = 'utility'; p.castAngle = Math.atan2(ty - p.y, tx - p.x);
  if (rt.kind === 'drone') {
    const dr = game.drone;
    dr.active = true; dr.timer = 16; dr.maxTimer = 16; dr.angle = p.aimAngle + Math.PI / 2; dr.cooldown = 0.1; dr.shotTimer = 0;
    dr.damage = rt.damage; dr.range = rt.range; dr.fireRate = rt.def.fireRate;
    dr.x = p.x + Math.cos(dr.angle) * 56; dr.y = p.y + Math.sin(dr.angle) * 56;
    game.spawnShockwave(p.x, p.y, 20, 110, 0.45, '#8ef0ff', 4);
    game.spawnBurst(dr.x, dr.y, 14, '#8ef0ff', 200, 0.5, 'spark');
    game.audio.play('deploy');
    game.addFloat(p.x, p.y - 38, 'WATCHER DRONE ONLINE', '#8ef0ff', 14, true);
    game.ui.toast('Watcher Drone deployed — it orbits you and opens fire for 16 seconds.', 'good', 'drone');
    return;
  }
  const kind: ThrownUtility['kind'] = rt.kind === 'molotov' ? 'molotov' : rt.kind === 'shock_mine' ? 'shock_mine' : 'grenade';
  const duration = clamp(Math.hypot(tx - p.x, ty - p.y) / 560, 0.28, 0.68);
  game.thrown.push({
    kind, sx: p.x, sy: p.y, tx, ty, x: p.x, y: p.y, t: 0, duration, rot: rand(0, TAU), arc: 44,
    radius: kind === 'grenade' ? 150 : kind === 'molotov' ? 112 : 196, finished: false,
  });
  game.audio.play('throw');
};

export const updateDrone = (game: Game, dt: number) => {
  const run = game.run;
  const dr = game.drone;
  if (!run || !dr.active) return;
  const p = game.player;
  dr.timer -= dt;
  dr.angle += dt * 1.25;
  const tx = p.x + Math.cos(dr.angle) * 58;
  const ty = p.y + Math.sin(dr.angle) * 58 * 0.82 - 8;
  dr.x += (tx - dr.x) * Math.min(1, dt * 6);
  dr.y += (ty - dr.y) * Math.min(1, dt * 6);
  dr.cooldown -= dt;
  if (dr.timer <= 0) {
    dr.active = false;
    game.addFloat(dr.x, dr.y - 12, 'DRONE OFFLINE', '#8ef0ff', 12);
    game.spawnBurst(dr.x, dr.y, 10, '#8ef0ff', 120, 0.5, 'spark');
    return;
  }
  if (dr.cooldown > 0) return;
  let target: Enemy | null = null;
  let best = dr.range;
  for (const e of game.enemies) {
    if (e.dead || e.boss?.invulnerable) continue;
    const d = dist(dr.x, dr.y, e.x, e.y) - e.radius;
    if (d < best && hasDirectLineOfFire(game, dr.x, dr.y, e)) { best = d; target = e; }
  }
  if (!target) return;
  const a = Math.atan2(target.y - dr.y, target.x - dr.x);
  const speed = 1350;
  const stats = run.stats;
  const proj: PlayerProjectile = {
    id: game.nextId(), x: dr.x, y: dr.y, prevX: dr.x, prevY: dr.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, radius: 3.2,
    damage: dr.damage, pierceLeft: stats.pierceBonus, chainLeft: stats.chainBonus, explodeRadius: stats.explodeRadius, explodeFrac: stats.explodeFrac,
    life: 0.75, maxLife: 0.75, color: '#8ef0ff', kind: 'drone', knockback: 24, hitIds: new Set(), isRing: false, chainDepth: 0, trail: [],
    weaponName: 'Watcher Drone', fromDrone: true,
  };
  // Visible lock-on laser from the drone to its target, plus a bright muzzle flare.
  game.addArc(dr.x, dr.y, target.x, target.y, 'rgba(142,240,255,0.55)', 1.6, 0.1, 1);
  game.addFloat(target.x + rand(-6, 6), target.y - target.radius - 6, 'DRONE', '#8ef0ff', 9);
  game.projectiles.push(proj);
  dr.cooldown = 1 / Math.max(0.3, dr.fireRate * stats.fireRateMult);
  game.spawnBurst(dr.x + Math.cos(a) * 12, dr.y + Math.sin(a) * 12, 4, '#8ef0ff', 120, 0.25, 'muzzle');
  game.spawnBurst(dr.x, dr.y, 2, '#d6fbff', 60, 0.2, 'spark');
  game.audio.play('drone_shot', 0.6);
};

// ─────────────────────── damage & death ───────────────────────

export const damagePlayer = (game: Game, amount: number, sx: number, sy: number, source: string): boolean => {
  const run = game.run;
  const p = game.player;
  if (!run || !p.alive || game.state !== 'playing' || p.invuln > 0) return false;
  const stats = run.stats;
  // Aegis Shield and the Helicopter Gunship make the survivor untouchable.
  if (run.aegisTimer > 0 || run.gunshipTimer > 0) {
    if (run.gunshipTimer > 0) return false;
    game.spawnBurst(p.x, p.y, 4, '#7dffb5', 110, 0.25, 'spark');
    return false;
  }
  let dmg = amount;
  if (run.health / run.maxHealth < 0.35 && stats.adrenalineDr > 0) dmg *= 1 - stats.adrenalineDr;
  dmg *= 1 - clamp(stats.damageReduction, 0, 0.65);
  dmg = Math.max(1, dmg);

  // Phoenix Protocol: refuse a lethal hit
  if (dmg >= run.health && stats.phoenix && run.phoenixCooldown <= 0) {
    run.phoenixCooldown = 60;
    run.regenDelay = REGEN_DELAY;
    run.health = Math.max(run.health, Math.round(run.maxHealth * 0.3));
    p.invuln = 1.2;
    p.hurtFlash = 1;
    game.audio.play('phoenix');
    game.addFloat(p.x, p.y - 44, 'PHOENIX PROTOCOL', '#ffc76b', 18, true);
    game.spawnShockwave(p.x, p.y, 30, 300, 0.7, '#ffb347', 6);
    game.spawnBurst(p.x, p.y, 34, '#ffb347', 360, 0.8, 'flame');
    game.explodeAt(p.x, p.y, 260, 200, { source: 'phoenix', color: '#ffb347', color2: '#fff1c2', knockback: 300, shake: 12 });
    game.ui.announce('SECOND WIND', 'PHOENIX PROTOCOL', 'Fatal damage refused. Nova unleashed. 60s cooldown.', 'gold', 2.4);
    return true;
  }

  run.health -= dmg;
  run.damageTaken += dmg;
  // Any hit stops passive regeneration for a few seconds.
  run.regenDelay = REGEN_DELAY;
  p.hurtFlash = 1;
  p.invuln = 0.38;
  game.hurtVignette = Math.min(1, game.hurtVignette + 0.55 + Math.min(0.35, dmg / 60));
  game.addShake(4 + Math.min(9, dmg * 0.25));
  game.audio.play('hurt');
  const dx = p.x - sx;
  const dy = p.y - sy;
  const dl = Math.hypot(dx, dy) || 1;
  p.vx += (dx / dl) * 110;
  p.vy += (dy / dl) * 110;
  game.addFloat(p.x, p.y - 34, `-${Math.round(dmg)}`, '#ff6259', 17, false);
  game.spawnBurst(p.x, p.y, 7, '#c9313a', 160, 0.4, 'blood');
  if (run.health <= 0) {
    run.health = 0;
    p.alive = false;
    game.onPlayerDeath();
  }
  return true;
};

export const killEnemy = (game: Game, e: Enemy, opts: { headshot?: boolean; source?: DamageSource } = {}) => {
  if (e.dead) return;
  const run = game.run!;
  e.dead = true;
  if (e.boss) {
    const b = e.boss;
    run.bossKills.push(b.id);
    run.kills++;
    game.spawnCorpse(e);
    // Boss death spectacle
    game.spawnShockwave(e.x, e.y, e.radius, e.radius * 5, 1.0, b.def.accent, 8);
    game.spawnBurst(e.x, e.y, 60, b.def.accent, 480, 1.1, 'flame');
    game.spawnBurst(e.x, e.y, 36, '#1a1a1f', 260, 0.9, 'smoke');
    for (let i = 0; i < 4; i++) {
      game.spawnExplosionFx(e.x + rand(-e.radius, e.radius), e.y + rand(-e.radius, e.radius), rand(70, 140), b.def.accent, '#fff0c2', 0.6);
    }
    game.addShake(16);
    game.audio.play('boss_death');
    game.onBossDefeated(e, opts.headshot ?? false);
    return;
  }
  if (e.kind !== 'egg') run.kills++;
  game.spawnCorpse(e);
  game.spawnBurst(e.x, e.y, e.kind === 'brute' ? 22 : 10, '#8f1e25', e.kind === 'brute' ? 300 : 190, 0.55, 'blood');
  if (!opts.headshot) game.audio.playAt('kill', e.x - game.player.x);
  spawnDrops(game, e, !!opts.headshot);
  game.onEnemyKilled(e, !!opts.headshot);
};

export const damageEnemy = (game: Game, e: Enemy, amount: number, opts: DamageOpts): DamageResult => {
  const run = game.run;
  const res: DamageResult = { killed: false, damage: 0, headshot: false };
  if (!run || e.dead || e.boss?.invulnerable) return res;
  const stats = run.stats;
  const chainDepth = opts.chainDepth ?? 0;
  let dmg = amount;
  if (e.kind === 'elite' || e.kind === 'hunter' || e.boss || e.def.xpLabel === 'ELITE') dmg *= stats.bossDamageMult;
  const headshot = opts.forceHeadshot || (!!opts.canHeadshot && Math.random() < stats.headshotChance);
  res.headshot = headshot;
  if (headshot) dmg *= stats.headshotDamageMult;
  dmg = Math.max(0, dmg);

  // shields absorb first
  if (e.shield > 0) {
    const absorbed = Math.min(e.shield, dmg);
    e.shield -= absorbed;
    dmg -= absorbed;
    if (!opts.quiet) {
      game.addFloat(e.x + rand(-8, 8), e.y - e.radius - 10, `-${Math.round(absorbed)}`, '#ffe08a', 15);
    }
    game.spawnBurst(e.x, e.y, 5, '#ffe08a', 130, 0.3, 'spark');
    if (e.shield <= 0) {
      e.shieldTimer = 0;
      game.addFloat(e.x, e.y - e.radius - 26, 'SHIELD BROKEN', '#ffe08a', 12);
      game.audio.play('shock', 0.6);
    }
    if (dmg <= 0) {
      e.hitFlash = Math.max(e.hitFlash, 0.1);
      return res;
    }
  }

  const applied = Math.min(e.hp, dmg);
  run.damageDealt += applied;
  e.hp -= dmg;
  res.damage = dmg;
  e.hitFlash = 0.16;
  if (e.boss) e.boss.hitFlash = 0.2;

  const hx = opts.hitX ?? e.x + rand(-e.radius * 0.4, e.radius * 0.4);
  const hy = opts.hitY ?? e.y - e.radius * 0.4;
  const headOffset = e.kind === 'brute' || e.boss ? -e.radius * 0.85 : -e.radius - 8;
  const floatX = e.x + (opts.hitX !== undefined ? (opts.hitX - e.x) * 0.6 : rand(-10, 10));
  if (headshot) {
    run.headshots++;
    game.addFloat(floatX, e.y + headOffset - 8, `${Math.round(dmg)}`, '#ffd76a', e.boss ? 24 : 21, true);
    game.addFloat(floatX + rand(-6, 6), e.y + headOffset - 26, 'HEADSHOT', '#ffb347', 11, true);
    game.audio.play('headshot');
    game.spawnBurst(hx, hy, 7, '#ffd76a', 190, 0.35, 'spark');
    game.spawnCrosshairFx(hx, hy);
    if (!e.boss) game.addShake(1.3);
  } else if (!opts.quiet) {
    const dmgColor = opts.source === 'burn' || opts.source === 'bleed' ? '#ff9a5c'
      : opts.source === 'shock' || opts.source === 'chain' ? '#8fe9ff'
      : opts.source === 'explosion' || opts.source === 'grenade' || opts.source === 'mine' || opts.source === 'nova' || opts.source === 'phoenix' ? '#ffb45e'
      : '#f1f5f8';
    game.addFloat(floatX, e.y + headOffset, `${Math.round(dmg)}`, dmgColor, 14.5, false);
    game.audio.play('hit', clamp(dmg / 50, 0.5, 1.4));
  } else if (Math.random() < 0.3) {
    game.addFloat(floatX, e.y + headOffset, `${Math.round(dmg)}`, opts.source === 'burn' ? '#ff9a5c' : '#ff7a7a', 11, false);
  }

  // Blood / sparks
  const km = clamp(24 / Math.max(14, e.radius), 0.15, 1.3);
  if (!opts.noKnockback) {
    let kb = opts.knockback ?? 0;
    if (kb > 0) {
      const a = opts.angle ?? Math.atan2(e.y - game.player.y, e.x - game.player.x);
      if (e.boss) kb *= 0.05;
      e.knockVx += Math.cos(a) * kb * km;
      e.knockVy += Math.sin(a) * kb * km;
    }
  }
  if (!opts.quiet && opts.source !== 'explosion' && opts.source !== 'nova' && opts.source !== 'phoenix') {
    game.spawnBurst(hx, hy, headshot ? 5 : 3, headshot ? '#ffcf6a' : '#b52a31', 170, 0.32, headshot ? 'spark' : 'blood');
  }
  // knockback hit reaction stagger
  if (!e.boss && opts.knockback && opts.knockback > 90) e.attackTimer = Math.max(e.attackTimer, 0.15);

  if (e.hp <= 0) {
    res.killed = true;
    killEnemy(game, e, { headshot, source: opts.source });
  }

  // Headshot-triggered effects
  if (headshot && chainDepth === 0) {
    // Ouroboros refund on headshot kill
    if (res.killed && stats.headshotRefund > 0) {
      const cur = run.lastFiredGun;
      const slot = run[cur];
      const before = slot.mag;
      slot.mag = Math.min(slot.maxMag, slot.mag + stats.headshotRefund);
      const gained = slot.mag - before;
      if (gained > 0) {
        game.addFloat(game.player.x, game.player.y - 46, `+${gained} ROUNDS`, '#ffd76a', 13);
        game.spawnBurst(game.player.x, game.player.y, 5, '#ffd76a', 90, 0.35, 'spark');
      }
    }
    if (stats.critNovaRadius > 0 && stats.critNovaFrac > 0) {
      game.explodeAt(e.x, e.y, stats.critNovaRadius, dmg * stats.critNovaFrac, {
        source: 'nova', excludeId: e.id, color: '#ffb347', color2: '#fff1c2', knockback: 80, shake: 2.5, intensity: 0.55,
      });
    }
    if (stats.shockOnHeadshotJumps > 0 && stats.shockOnHeadshotFrac > 0) {
      chainLightning(game, e.x, e.y, dmg * stats.shockOnHeadshotFrac, stats.shockOnHeadshotJumps, chainDepth, new Set([e.id]), '#8fe9ff', 'Static Discharge', 40, 0.85);
    }
    if (stats.ouroborosJumps > 0 && stats.ouroborosFrac > 0) {
      chainLightning(game, e.x, e.y, dmg * stats.ouroborosFrac, stats.ouroborosJumps, chainDepth, new Set([e.id]), '#ff8a7c', 'Ouroboros', 50, 0.85);
    }
  }
  return res;
};

const chainLightning = (
  game: Game, fromX: number, fromY: number, damage: number, jumps: number, depth: number, hitSet: Set<number>, color: string, weaponName: string, knockback: number, falloff: number,
) => {
  let cx = fromX;
  let cy = fromY;
  let dmg = damage;
  for (let j = 0; j < jumps; j++) {
    let next: Enemy | null = null;
    let best = 215;
    for (const e of game.enemies) {
      if (e.dead || e.boss?.invulnerable || hitSet.has(e.id)) continue;
      if (e.kind === 'egg' && j > 0) continue;
      const d = dist(cx, cy, e.x, e.y) - e.radius * 0.5;
      if (d < best) { best = d; next = e; }
    }
    if (!next && j === 0) {
      for (const e of game.enemies) {
        if (e.dead || e.boss?.invulnerable || hitSet.has(e.id)) continue;
        const d = dist(cx, cy, e.x, e.y) - e.radius * 0.5;
        if (d < 300) { best = d; next = e; }
      }
    }
    if (!next) break;
    hitSet.add(next.id);
    game.addArc(cx, cy, next.x, next.y, color, 2.6, 0.24, 5);
    game.spawnBurst(next.x, next.y, 5, color, 140, 0.3, 'shock');
    damageEnemy(game, next, dmg, {
      source: 'chain', canHeadshot: false, chainDepth: depth + 1, knockback, angle: Math.atan2(next.y - cy, next.x - cx),
      hitX: next.x, hitY: next.y, weaponName, quiet: false,
    });
    game.audio.play('shock', 0.5);
    cx = next.x;
    cy = next.y;
    dmg *= falloff;
  }
};

export const explodeAt = (game: Game, x: number, y: number, radius: number, damage: number, opts: ExplodeOpts) => {
  const color = opts.color ?? '#ffb45e';
  const color2 = opts.color2 ?? '#fff1c2';
  game.spawnExplosionFx(x, y, radius, color, color2, 0.5);
  game.spawnShockwave(x, y, radius * 0.25, radius, 0.42, color, 5);
  game.spawnBurst(x, y, Math.min(34, Math.round(10 + radius * 0.12)), color, 320, 0.55, 'flame');
  game.spawnBurst(x, y, Math.min(18, Math.round(radius * 0.07)), '#2a2622', 180, 0.8, 'smoke');
  if (!opts.quietVisual) game.audio.play('explosion', opts.intensity ?? 1);
  if (opts.shake !== 0) game.addShake(opts.shake ?? 7);
  const list = game.enemies.slice();
  for (const e of list) {
    if (e.dead || e.boss?.invulnerable) continue;
    if (opts.excludeId !== undefined && e.id === opts.excludeId) continue;
    const d = dist(e.x, e.y, x, y) - e.radius * 0.45;
    if (d > radius) continue;
    const falloff = clamp(1 - 0.32 * Math.max(0, d) / Math.max(1, radius), 0.6, 1);
    damageEnemy(game, e, damage * falloff, {
      source: opts.source, canHeadshot: false, chainDepth: 2, noKnockback: false, knockback: opts.knockback ?? 180,
      angle: Math.atan2(e.y - y, e.x - x), hitX: e.x, hitY: e.y, quiet: false,
    });
  }
};

// ─────────────────────── projectile updates ───────────────────────

const chainFromProjectile = (
  game: Game, proj: PlayerProjectile, fromEnemy: Enemy, firstDamage: number,
) => {
  const hitSet = new Set<number>(proj.hitIds);
  hitSet.add(fromEnemy.id);
  let cx = fromEnemy.x;
  let cy = fromEnemy.y;
  let dmg = firstDamage;
  for (let j = 0; j < proj.chainLeft; j++) {
    let next: Enemy | null = null;
    let best = 195;
    for (const e of game.enemies) {
      if (e.dead || e.boss?.invulnerable || hitSet.has(e.id)) continue;
      const d = dist(cx, cy, e.x, e.y) - e.radius * 0.5;
      if (d < best) { best = d; next = e; }
    }
    if (!next) break;
    hitSet.add(next.id);
    game.addArc(cx, cy, next.x, next.y, proj.color, 2.8, 0.24, 5);
    game.spawnBurst(next.x, next.y, 5, proj.color, 150, 0.3, 'shock');
    damageEnemy(game, next, dmg, {
      source: 'chain', canHeadshot: true, chainDepth: proj.chainDepth + 1, knockback: 30,
      angle: Math.atan2(next.y - cy, next.x - cx), hitX: next.x, hitY: next.y, weaponName: proj.weaponName, quiet: false,
    });
    game.audio.play('shock', 0.4);
    cx = next.x;
    cy = next.y;
    dmg *= 0.72;
  }
};

export const updateProjectiles = (game: Game, dt: number) => {
  const colliders = game.world.colliders;
  const p = game.player;
  const next: PlayerProjectile[] = [];
  // Enemy projectiles shot down by player fire this tick.
  const downed = new Set<EnemyProjectile>();
  for (const proj of game.projectiles) {
    proj.life -= dt;
    if (proj.life <= 0) continue;
    proj.prevX = proj.x;
    proj.prevY = proj.y;
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    // trail
    if (proj.kind !== 'bullet') {
      proj.trail.push({ x: proj.x, y: proj.y, a: 1 });
      if (proj.trail.length > 9) proj.trail.shift();
    }
    let removed = false;
    // world bounds
    if (proj.x < 20 || proj.y < 20 || proj.x > game.world.w - 20 || proj.y > game.world.h - 20) {
      if (proj.explodeFrac > 0) explodeAt(game, proj.x, proj.y, proj.explodeRadius, proj.damage * proj.explodeFrac, { source: 'explosion', color: proj.color, shake: 2, intensity: 0.5 });
      continue;
    }
    // solid cover
    if (pointBlocked(proj.x, proj.y, proj.radius, colliders, true)) {
      if (proj.explodeFrac > 0 && proj.explodeRadius > 0) {
        explodeAt(game, proj.prevX, proj.prevY, proj.explodeRadius, proj.damage * proj.explodeFrac, { source: 'explosion', color: proj.color, shake: 3, intensity: 0.6 });
      } else {
        game.spawnBurst(proj.prevX, proj.prevY, 4, proj.color, 160, 0.25, 'spark');
        game.spawnBurst(proj.prevX, proj.prevY, 2, '#8c98a5', 60, 0.35, 'dust');
      }
      game.audio.play('hit', 0.5);
      continue;
    }
    // Shoot down enemy projectiles in flight. A hit destroys the enemy shot; piercing rounds keep going.
    let intercepted = false;
    for (const q of game.enemyProjectiles) {
      if (downed.has(q)) continue;
      if (!segmentCircleHit(proj.prevX, proj.prevY, proj.x, proj.y, q.x, q.y, q.radius + proj.radius + 3)) continue;
      downed.add(q);
      game.spawnBurst(q.x, q.y, 8, q.color, 200, 0.35, 'spark');
      game.spawnBurst(q.x, q.y, 4, '#e9fbff', 140, 0.3, 'spark');
      game.addFloat(q.x, q.y - 14, 'SHOT DOWN', '#9feaff', 10);
      game.audio.play('hit', 0.55);
      if (proj.explodeFrac > 0 && proj.explodeRadius > 0) {
        explodeAt(game, q.x, q.y, proj.explodeRadius, proj.damage * proj.explodeFrac, { source: 'explosion', color: proj.color, shake: 1.5, intensity: 0.45 });
      }
      if (proj.pierceLeft > 0) proj.pierceLeft--;
      else intercepted = true;
      break;
    }
    if (intercepted) continue;
    // enemy collisions along the segment
    const enemies = game.enemies;
    for (let i = 0; i < enemies.length && !removed; i++) {
      const e = enemies[i];
      if (e.dead || proj.hitIds.has(e.id) || e.boss?.invulnerable) continue;
      if (!segmentCircleHit(proj.prevX, proj.prevY, proj.x, proj.y, e.x, e.y, e.radius + proj.radius)) continue;
      proj.hitIds.add(e.id);
      const hitX = proj.x;
      const hitY = proj.y;
      const source: DamageSource = proj.fromDrone ? 'drone' : proj.isRing ? 'ring' : proj.kind === 'shock' ? 'shock' : 'bullet';
      const result = damageEnemy(game, e, proj.damage, {
        source, canHeadshot: true, chainDepth: proj.chainDepth, knockback: proj.knockback,
        angle: Math.atan2(proj.vy, proj.vx), hitX, hitY, weaponName: proj.weaponName,
      });
      // explosion on impact
      if (proj.explodeFrac > 0 && proj.explodeRadius > 0) {
        explodeAt(game, hitX, hitY, proj.explodeRadius, proj.damage * proj.explodeFrac, {
          source: 'explosion', excludeId: e.id, color: proj.color, shake: 2.5, intensity: 0.55,
        });
      }
      // chain to nearby enemies
      if (proj.chainLeft > 0) {
        chainFromProjectile(game, proj, e, proj.damage * 0.72);
        proj.chainLeft = 0;
      }
      // pierce or stop
      if (proj.pierceLeft > 0) {
        proj.pierceLeft--;
        continue;
      }
      removed = true;
      void result;
      break;
    }
    if (!removed) next.push(proj);
  }
  game.projectiles = next;

  // Enemy projectiles
  const nextEnemy: EnemyProjectile[] = [];
  for (const q of game.enemyProjectiles) {
    if (downed.has(q)) continue;
    q.life -= dt;
    if (q.life <= 0) continue;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.rot += q.spin * dt;
    q.trail.push({ x: q.x, y: q.y, a: 1 });
    if (q.trail.length > 7) q.trail.shift();
    if (q.x < 20 || q.y < 20 || q.x > game.world.w - 20 || q.y > game.world.h - 20) {
      game.spawnBurst(q.x, q.y, 5, q.color, 110, 0.35, 'acid');
      continue;
    }
    if (pointBlocked(q.x, q.y, q.radius * 0.55, colliders, true)) {
      game.spawnBurst(q.x, q.y, 6, q.color, 120, 0.35, 'acid');
      continue;
    }
    if (p.alive && dist(q.x, q.y, p.x, p.y) < q.radius + p.radius - 2) {
      const hit = damagePlayer(game, q.damage, q.x, q.y, 'projectile');
      if (hit) {
        game.spawnBurst(q.x, q.y, 8, q.color, 150, 0.4, 'acid');
        continue;
      }
    }
    nextEnemy.push(q);
  }
  game.enemyProjectiles = nextEnemy;
};

export const resetFloatCounter = () => { floatCount = 0; };
export { startReload };
