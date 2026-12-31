import { clamp, dist, mixHex, rand, randInt, TAU, rgba } from '../core/utils';
import { resolveCircle, pointBlocked } from '../core/collision';
import { BOSS_DEFS, ENEMY_DEFS } from '../data/enemies';
import type { BossId } from '../core/types';
import type { Enemy, BossRuntime } from './entities';
import type { Game } from './Game';

const bossDefShape = (id: BossId) => {
  const d = BOSS_DEFS[id];
  return {
    kind: 'boss' as const, name: d.name, hp: d.hp, speed: d.speed, radius: d.radius, damage: d.damage, attackCooldown: 1,
    coinMin: 400, coinMax: 600, charmType: 'gold' as const, charmDrops: 6, color: d.accent, glow: d.glow, xpLabel: 'BOSS',
  };
};

const maxPhaseFor = (id: BossId) => (id === 'abomination' || id === 'origin' ? 3 : 2);

export const spawnBoss = (game: Game, bossId: BossId, x: number, y: number, cycle: number): Enemy => {
  const d = BOSS_DEFS[bossId];
  const def = bossDefShape(bossId);
  const hp = Math.round(d.hp * (1 + cycle * 0.32));
  const b: BossRuntime = {
    id: bossId, def: d, phase: 1, maxPhase: maxPhaseFor(bossId), introTimer: 2.3, abilityTimer: bossId === 'broodmother' ? 3.2 : rand(3.5, 5),
    attackTimer: 2.6, attack2Timer: bossId === 'origin' ? 2.8 : 1.8, patternIndex: 0, vanishTimer: 0, vanishCooldown: bossId === 'stalker' ? 3.6 : 3.2,
    invulnerable: false, alpha: 0, lungeVx: 0, lungeVy: 0, lungeTimer: 0, lungeCooldown: 2.4, summonCount: 0, cycle, enraged: false, hitFlash: 0, lastPhaseAnnounced: 1,
  };
  const e: Enemy = {
    id: game.nextId(), kind: 'boss', def, name: d.name, x, y, radius: d.radius, hp, maxHp: hp, speed: d.speed, damage: d.damage,
    facing: Math.atan2(game.player.y - y, game.player.x - x), vx: 0, vy: 0, knockVx: 0, knockVy: 0, attackTimer: 0, attackCooldown: 1,
    hitFlash: 0, slowTimer: 0, slowFactor: 1, stunTimer: 0, burnTimer: 0, burnDps: 0, burnTick: 0, bleedTimer: 0, bleedDps: 0, bleedTick: 0, buffTimer: 0, anim: 0, spawnGrace: 0,
    dead: false, charmType: 'gold', charmDrops: randInt(5, 7), coinMin: 440 + cycle * 120, coinMax: 640 + cycle * 180,
    spitTimer: 0, spitWindup: 0, strafeDir: 1, slamTimer: 0, slamWindup: 0, slamX: 0, slamY: 0, slamRadius: 0, screamTimer: 0, screamWindup: 0,
    eliteVariant: null, shield: 0, shieldMax: 0, shieldTimer: 0, abilityTimer: 0, chargeWindup: 0, chargeTimer: 0, chargeVx: 0, chargeVy: 0, chargeHit: false, attackAnim: 0,
    hatchTimer: 0, boss: b, losTimer: 0, hasLos: false, trailTimer: 0,
  };
  game.enemies.push(e);
  return e;
};

export const currentBoss = (game: Game): Enemy | null => {
  for (const e of game.enemies) if (e.boss && !e.dead) return e;
  return null;
};

const bossMove = (game: Game, e: Enemy, tx: number, ty: number, speed: number, dt: number) => {
  const dx = tx - e.x;
  const dy = ty - e.y;
  const d = Math.hypot(dx, dy) || 1;
  let dirX = dx / d;
  let dirY = dy / d;
  if (!game.bossFlow.hasLOS(e.x, e.y, tx, ty, 34)) {
    const f = game.bossFlow.direction(e.x, e.y, dirX, dirY);
    dirX = f.x;
    dirY = f.y;
  }
  const mvx = dirX * speed + e.knockVx;
  const mvy = dirY * speed + e.knockVy;
  const res = resolveCircle(e.x + mvx * dt, e.y + mvy * dt, e.radius, game.world.colliders, { boss: true });
  e.x = clamp(res.x, 70, game.world.w - 70);
  e.y = clamp(res.y, 70, game.world.h - 70);
  e.vx = mvx;
  e.vy = mvy;
};

const moveBossRaw = (game: Game, e: Enemy, vx: number, vy: number, dt: number) => {
  const res = resolveCircle(e.x + vx * dt, e.y + vy * dt, e.radius, game.world.colliders, { boss: true });
  e.x = clamp(res.x, 70, game.world.w - 70);
  e.y = clamp(res.y, 70, game.world.h - 70);
  return res.hit;
};

const openSpotNear = (game: Game, tx: number, ty: number, minD: number, maxD: number, radius: number): { x: number; y: number } => {
  for (let i = 0; i < 24; i++) {
    const a = rand(0, TAU);
    const d = rand(minD, maxD);
    const x = tx + Math.cos(a) * d;
    const y = ty + Math.sin(a) * d;
    if (x < 90 || y < 90 || x > game.world.w - 90 || y > game.world.h - 90) continue;
    if (pointBlocked(x, y, radius + 12, game.world.colliders, true)) continue;
    return { x, y };
  }
  return { x: clamp(tx + 200, 120, game.world.w - 120), y: clamp(ty, 120, game.world.h - 120) };
};

const resolvePhaseTransition = (game: Game, e: Enemy) => {
  const b = e.boss!;
  const f = e.hp / e.maxHp;
  let newPhase = 1;
  if (b.id === 'origin') newPhase = f <= 0.33 ? 3 : f <= 0.66 ? 2 : 1;
  else if (b.id === 'abomination') newPhase = f <= 0.3 ? 3 : f <= 0.6 ? 2 : 1;
  else newPhase = f <= 0.5 ? 2 : 1;
  if (newPhase > b.phase) {
    b.phase = newPhase;
    b.enraged = true;
    b.attackTimer = Math.min(b.attackTimer, 1.4);
    b.abilityTimer = Math.min(b.abilityTimer, 1.8);
    if (b.id === 'origin' || b.id === 'abomination') { b.attack2Timer = 1.2; }
    if (b.id === 'broodmother') b.abilityTimer = 1.4;
    b.vanishCooldown = Math.min(b.vanishCooldown, 2.2);
    b.lungeCooldown = Math.min(b.lungeCooldown, 1.8);
    game.onBossPhase(e, newPhase);
  }
};

export const updateBoss = (game: Game, e: Enemy, dt: number) => {
  const b = e.boss!;
  const p = game.player;
  const run = game.run!;
  const dmgMult = game.difficulty.current.dmgMult;
  e.anim += dt;
  e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
  e.knockVx *= Math.exp(-8 * dt);
  e.knockVy *= Math.exp(-8 * dt);
  e.slowTimer = Math.max(0, e.slowTimer - dt);
  e.buffTimer = Math.max(0, e.buffTimer - dt);
  e.stunTimer = Math.max(0, e.stunTimer - dt);
  if (e.slowTimer <= 0) e.slowFactor = 1;

  // Burning
  if (e.burnTimer > 0) {
    e.burnTimer -= dt;
    e.burnTick -= dt;
    if (e.burnTick <= 0) {
      e.burnTick = 0.3;
      game.damageEnemy(e, e.burnDps * 0.3, { source: 'burn', canHeadshot: false, quiet: true, noKnockback: true });
      if (e.dead) return;
    }
  }

  if (e.bleedTimer > 0) {
    e.bleedTimer -= dt;
    e.bleedTick -= dt;
    if (e.bleedTick <= 0) {
      e.bleedTick = 0.5;
      game.damageEnemy(e, e.bleedDps * 0.5, { source: 'bleed', canHeadshot: false, quiet: true, noKnockback: true });
      if (e.dead) return;
    }
  }

  if (b.introTimer > 0) {
    b.introTimer -= dt;
    b.alpha = clamp(1 - b.introTimer / 1.6, 0.05, 1);
    return;
  }
  b.alpha = b.id === 'stalker' && b.vanishTimer > 0 && !b.invulnerable ? 1 : Math.min(1, b.alpha + dt * 4);

  resolvePhaseTransition(game, e);
  const phase = b.phase;
  const dx = p.x - e.x;
  const dy = p.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  e.facing += Math.atan2(Math.sin(Math.atan2(dy, dx) - e.facing), Math.cos(Math.atan2(dy, dx) - e.facing)) * Math.min(1, dt * 6);
  b.attackTimer -= dt;
  b.attack2Timer -= dt;
  b.abilityTimer -= dt;
  b.vanishCooldown -= dt;
  b.lungeCooldown -= dt;
  const slowMul = e.slowTimer > 0 ? e.slowFactor : 1;
  const stunMul = e.stunTimer > 0 ? 0.25 : 1;
  const cycleMul = 1 + b.cycle * 0.05;

  if (b.id === 'colossus') {
    const speed = e.def.speed * cycleMul * slowMul * stunMul * (phase >= 2 ? 1.22 : 1);
    if (d > e.radius + 55) bossMove(game, e, p.x, p.y, speed, dt);
    // Stomp
    if (b.abilityTimer <= 0 && e.stunTimer <= 0) {
      b.abilityTimer = phase >= 2 ? 3.5 : 4.6;
      const r = phase >= 2 ? 172 : 148;
      game.addTelegraph('circle', e.x, e.y, r, 0.82, e.def.damage * dmgMult, '#ff8a3d', 'boss');
      game.spawnShockwave(e.x, e.y, e.radius, r, 0.82, '#ff8a3d', 3);
      game.addFloat(e.x, e.y - e.radius - 26, 'SEISMIC SLAM', '#ffb56b', 13);
    }
    // Quake line toward player
    if (b.attackTimer <= 0 && e.stunTimer <= 0 && d > 130) {
      b.attackTimer = phase >= 2 ? 3.8 : 5.4;
      const a = Math.atan2(dy, dx);
      const spots: [number, number][] = [];
      for (const dd of [130, 250, 370, phase >= 2 ? 490 : -1]) {
        if (dd < 0) continue;
        spots.push([e.x + Math.cos(a) * dd, e.y + Math.sin(a) * dd]);
      }
      if (phase >= 2) {
        for (const dd of [190, 315]) {
          for (const s of [-1, 1]) spots.push([e.x + Math.cos(a + s * 0.42) * dd, e.y + Math.sin(a + s * 0.42) * dd]);
        }
      }
      spots.forEach(([sx, sy], i) => {
        if (sx < 50 || sy < 50 || sx > game.world.w - 50 || sy > game.world.h - 50) return;
        game.addTelegraph('circle', sx, sy, 80, 0.95 + i * 0.09, 18 * dmgMult, '#ffb56b', 'boss');
      });
      game.audio.play('boss_slam', 0.5);
    }
    // Close-range crush
    if (b.lungeCooldown <= 0 && e.stunTimer <= 0 && d < e.radius + 110) {
      b.lungeCooldown = phase >= 2 ? 2.0 : 2.8;
      const tx = p.x + p.vx * 0.18;
      const ty = p.y + p.vy * 0.18;
      game.addTelegraph('circle', tx, ty, 112, 0.62, 23 * dmgMult, '#ff8a3d', 'boss');
    }
  } else if (b.id === 'stalker') {
    if (b.lungeTimer > 0) {
      // Pounce lunge
      b.lungeTimer -= dt;
      const hit = moveBossRaw(game, e, b.lungeVx, b.lungeVy, dt);
      if (Math.random() < 0.8) game.spawnTrail(e.x, e.y, '#ff445c', 10);
      if (b.summonCount === 0 && dist(e.x, e.y, p.x, p.y) < e.radius + p.radius + 12) {
        b.summonCount = 1;
        game.damagePlayer(e.def.damage * dmgMult, e.x, e.y, 'boss');
        game.addShake(7);
      }
      if (hit || b.lungeTimer <= 0) {
        b.lungeTimer = 0;
        e.knockVx = 0; e.knockVy = 0;
      }
      b.alpha = 1;
      return;
    }
    if (b.vanishTimer > 0) {
      b.vanishTimer -= dt;
      b.alpha = Math.max(0, Math.min(1, b.vanishTimer / 0.3 - 0.3));
      if (Math.random() < 0.5) game.spawnBurst(e.x + rand(-20, 20), e.y + rand(-20, 20), 1, '#3a1722', 50, 0.5, 'smoke');
      if (b.vanishTimer <= 0) {
        const spot = openSpotNear(game, p.x, p.y, 150, 200, e.radius);
        game.spawnPortalFx(e.x, e.y, '#ff445c');
        e.x = spot.x; e.y = spot.y;
        game.spawnPortalFx(e.x, e.y, '#ff445c');
        game.audio.play('portal');
        b.invulnerable = false; b.alpha = 1;
        const a = Math.atan2(p.y - e.y, p.x - e.x);
        b.lungeVx = Math.cos(a) * 560; b.lungeVy = Math.sin(a) * 560;
        b.lungeTimer = 0.32; b.summonCount = 0;
        e.facing = a;
        game.addTelegraph('line', e.x, e.y, 0.3, 0.3, 0, '#ff445c', 'boss', { x2: e.x + Math.cos(a) * 250, y2: e.y + Math.sin(a) * 250, width: 44 });
        if (phase >= 2) {
          for (let i = 0; i < 2; i++) {
            const rr = rand(0, TAU);
            game.summonAdd('runner', clamp(e.x + Math.cos(rr) * 70, 60, game.world.w - 60), clamp(e.y + Math.sin(rr) * 70, 60, game.world.h - 60));
          }
        }
      }
      return;
    }
    if (b.vanishCooldown <= 0 && e.stunTimer <= 0) {
      b.vanishCooldown = phase >= 2 ? 4.2 : 5.8;
      b.vanishTimer = 1.25;
      b.invulnerable = true;
      game.audio.play('portal');
      game.addFloat(e.x, e.y - 46, 'VANISH', '#ff7b8c', 13);
      return;
    }
    // fast, erratic pursuit
    const speed = e.def.speed * cycleMul * slowMul * stunMul * (phase >= 2 ? 1.14 : 1);
    const zig = Math.sin(game.time * 5.6 + e.id) * 0.7;
    let tx = p.x;
    let ty = p.y;
    const perpX = -uy;
    const perpY = ux;
    if (d > 120) {
      tx = p.x + perpX * zig * 90;
      ty = p.y + perpY * zig * 90;
    }
    if (d > e.radius + 34) bossMove(game, e, tx, ty, speed, dt);
    b.alpha = 1;
    // slash
    if (b.attackTimer <= 0 && e.stunTimer <= 0 && d < e.radius + p.radius + 34) {
      b.attackTimer = 0.95;
      game.damagePlayer(e.def.damage * 0.85 * dmgMult, e.x, e.y, 'boss');
      game.addSlashFx(e.x, e.y, e.facing, 1.5, 70, '#ff6b7b', 'stalker');
      game.audio.play('melee');
    }
  } else if (b.id === 'broodmother') {
    const speed = e.def.speed * cycleMul * slowMul * stunMul * (phase >= 2 ? 1.15 : 1);
    // Keep distance
    if (d < 230) bossMove(game, e, e.x - ux * 200, e.y - uy * 200, speed, dt);
    else if (d > 360) bossMove(game, e, p.x, p.y, speed, dt);
    else {
      // strafe sideways, switching direction every few seconds
      const strafeDir = Math.floor(game.time / 5 + e.id * 0.37) % 2 === 0 ? 1 : -1;
      bossMove(game, e, e.x - uy * 180 * strafeDir, e.y + ux * 180 * strafeDir, speed * 0.7, dt);
    }
    // Brood Call
    if (b.abilityTimer <= 0 && e.stunTimer <= 0) {
      b.abilityTimer = phase >= 2 ? 5.4 : 6.8;
      const count = phase >= 2 ? randInt(4, 5) : randInt(3, 4);
      const kinds: ('walker' | 'runner' | 'spitter')[] = phase >= 2 ? ['walker', 'runner', 'runner', 'spitter', 'walker', 'runner'] : ['walker', 'runner', 'walker', 'runner', 'spitter'];
      for (let i = 0; i < count; i++) {
        const spot = openSpotNear(game, e.x, e.y, 50, 120, 18);
        const kind = kinds[i % kinds.length];
        if (game.enemies.length < game.difficulty.current.maxEnemies + 24) game.summonAdd(kind, spot.x, spot.y);
      }
      game.audio.play('scream');
      game.spawnShockwave(e.x, e.y, 30, 220, 0.7, '#d86bff', 4);
      game.addFloat(e.x, e.y - e.radius - 26, 'BROOD CALL', '#ff8be8', 14);
    }
    // Acid volley
    if (b.attackTimer <= 0 && e.stunTimer <= 0) {
      b.attackTimer = phase >= 2 ? 2.5 : 3.3;
      const base = Math.atan2(dy, dx);
      const count = phase >= 2 ? 5 : 3;
      for (let i = 0; i < count; i++) {
        const a = base + (i - (count - 1) / 2) * 0.19;
        game.fireEnemyProjectile(e.x + Math.cos(a) * (e.radius * 0.5), e.y + Math.sin(a) * (e.radius * 0.5), a, 255 + b.cycle * 15, 12 * dmgMult, 'acid', '#d8ff6b', 9);
      }
      game.audio.play('throw');
    }
    // Phase 2: lay eggs
    if (phase >= 2) {
      if (b.attack2Timer <= 0 && e.stunTimer <= 0) {
        b.attack2Timer = 8.2;
        const eggCount = Math.min(3, Math.max(0, 26 - game.enemies.filter((x) => x.kind === 'egg').length));
        for (let i = 0; i < eggCount; i++) {
          const a = rand(0, TAU);
          const ex = clamp(e.x + Math.cos(a) * rand(75, 135), 60, game.world.w - 60);
          const ey = clamp(e.y + Math.sin(a) * rand(75, 135), 60, game.world.h - 60);
          if (pointBlocked(ex, ey, 22, game.world.colliders, true)) continue;
          game.summonEgg(ex, ey, 6.5);
          game.addTelegraph('circle', ex, ey, 34, 6.5, 0, '#ff6ec7', 'boss');
        }
        game.addFloat(e.x, e.y - e.radius - 26, 'BROOD EGGS', '#ff8be8', 13);
      }
    }
  } else if (b.id === 'abomination') {
    const enraged = phase >= 3;
    const speed = e.def.speed * cycleMul * slowMul * stunMul * (phase === 2 ? 1.1 : enraged ? 1.32 : 1);
    // Charge
    if (b.vanishTimer > 0) {
      // windup
      b.vanishTimer -= dt;
      if (b.vanishTimer <= 0) {
        b.lungeTimer = 0.5; b.summonCount = 0;
        game.audio.play('boss_roar');
      }
    } else if (b.lungeTimer > 0) {
      b.lungeTimer -= dt;
      const hit = moveBossRaw(game, e, b.lungeVx, b.lungeVy, dt);
      if (Math.random() < 0.6) game.spawnDust(e.x + rand(-20, 20), e.y + rand(-20, 20), 2, 'rgba(160,140,120,0.35)');
      if (b.summonCount === 0 && dist(e.x, e.y, p.x, p.y) < e.radius + p.radius + 14) {
        b.summonCount = 1;
        game.damagePlayer(26 * dmgMult, e.x, e.y, 'boss');
        game.addShake(8);
      }
      if (hit || b.lungeTimer <= 0) { b.lungeTimer = 0; e.knockVx = 0; e.knockVy = 0; }
      return;
    } else {
      // movement
      if (d > 165) bossMove(game, e, p.x, p.y, speed, dt);
      // initiate charge
      if (b.lungeCooldown <= 0 && e.stunTimer <= 0 && d > 150 && d < 640) {
        b.lungeCooldown = enraged ? 3.4 : phase === 2 ? 4.4 : 5.2;
        b.vanishTimer = enraged ? 0.55 : 0.72;
        b.lungeVx = ux * 520; b.lungeVy = uy * 520;
        game.addTelegraph('line', e.x, e.y, b.vanishTimer, b.vanishTimer, 0, '#ff5e4a', 'boss', { x2: e.x + ux * 430, y2: e.y + uy * 430, width: 66 });
        game.audio.play('boss_roar', 0.5);
      }
    }
    // Close-range cleave
    if (b.attackTimer <= 0 && e.stunTimer <= 0 && d < e.radius + 100) {
      b.attackTimer = enraged ? 1.7 : 2.3;
      const tx = p.x + p.vx * 0.15;
      const ty = p.y + p.vy * 0.15;
      game.addTelegraph('circle', tx, ty, 104, 0.55, 24 * dmgMult, '#ff5e4a', 'boss');
      game.audio.play('melee_heavy');
    }
    // Volleys (phase 2+)
    if (phase >= 2 && b.attack2Timer <= 0 && e.stunTimer <= 0) {
      b.attack2Timer = enraged ? 2.4 : 3.3;
      const base = Math.atan2(dy, dx);
      const count = enraged ? 7 : 5;
      for (let i = 0; i < count; i++) {
        const a = base + (i - (count - 1) / 2) * 0.16;
        game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 265 + b.cycle * 15, 13 * dmgMult, 'bone', '#ffd28a', 6);
      }
      game.addFloat(e.x, e.y - e.radius - 24, 'BONE VOLLEY', '#ffd28a', 11);
      game.audio.play('shotgun', 0.5);
    }
    // Nova ring (phase 2+)
    if (phase >= 2 && b.abilityTimer <= 0 && e.stunTimer <= 0) {
      b.abilityTimer = enraged ? 4.0 : 5.4;
      const count = enraged ? 16 : 12;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + game.time * 0.5;
        game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 205 + b.cycle * 12 + (enraged ? 25 : 0), 12 * dmgMult, 'orb', '#ff7a5c', 7);
      }
      game.spawnShockwave(e.x, e.y, e.radius, 170, 0.55, '#ff7a5c', 4);
      game.audio.play('boss_slam', 0.6);
    }
  } else if (b.id === 'reaper') {
    const speed = e.def.speed * cycleMul * slowMul * stunMul * (phase >= 2 ? 1.12 : 1);
    // Blink windup (vanishTimer) and scythe dash (lungeTimer)
    if (b.vanishTimer > 0) {
      b.vanishTimer -= dt;
      b.alpha = 0.55 + 0.35 * Math.sin(game.time * 26);
      if (b.vanishTimer <= 0) {
        const a = Math.atan2(p.y - e.y, p.x - e.x);
        b.lungeVx = Math.cos(a) * 760; b.lungeVy = Math.sin(a) * 760;
        b.lungeTimer = 0.3; b.summonCount = 0; e.facing = a;
        game.audio.play('melee_heavy', 0.7);
      }
      return;
    }
    if (b.lungeTimer > 0) {
      b.lungeTimer -= dt;
      const hit = moveBossRaw(game, e, b.lungeVx, b.lungeVy, dt);
      if (Math.random() < 0.9) game.spawnTrail(e.x, e.y, '#9d7bff', 10);
      if (b.summonCount === 0 && dist(e.x, e.y, p.x, p.y) < e.radius + p.radius + 16) {
        b.summonCount = 1;
        game.damagePlayer(e.def.damage * 1.15 * dmgMult, e.x, e.y, 'boss');
        game.addSlashFx(e.x, e.y, e.facing, 1.4, 86, '#d6c4ff', 'reaper');
        game.addShake(7);
      }
      b.alpha = 1;
      if (hit || b.lungeTimer <= 0) {
        e.knockVx = 0; e.knockVy = 0;
        if (phase >= 2) {
          const n = 7;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + rand(-0.1, 0.1);
            game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 190 + b.cycle * 12, 10 * dmgMult, 'shard', '#c7a8ff', 6);
          }
        }
      }
      return;
    }
    // Erratic pursuit
    const zig = Math.sin(game.time * 6.4 + e.id) * 0.85;
    const perpX = -uy; const perpY = ux;
    if (d > e.radius + 40) bossMove(game, e, p.x + perpX * zig * 85, p.y + perpY * zig * 85, speed, dt);
    b.alpha = 1;
    // Blink Reap: teleport near the survivor, mark the lane, then dash
    if (b.abilityTimer <= 0 && e.stunTimer <= 0) {
      b.abilityTimer = phase >= 2 ? 3.4 : 4.6;
      const spot = openSpotNear(game, p.x, p.y, 240, 310, e.radius);
      game.spawnPortalFx(e.x, e.y, '#9d7bff');
      e.x = spot.x; e.y = spot.y;
      game.spawnPortalFx(e.x, e.y, '#9d7bff');
      game.audio.play('portal');
      const a = Math.atan2(p.y - e.y, p.x - e.x);
      e.facing = a;
      game.addTelegraph('line', e.x, e.y, 0, 0.55, 0, '#9d7bff', 'boss', { x2: e.x + Math.cos(a) * 430, y2: e.y + Math.sin(a) * 430, width: 54 });
      game.addFloat(e.x, e.y - e.radius - 24, 'BLINK REAP', '#d6c4ff', 13);
      b.vanishTimer = 0.55;
      return;
    }
    // Scythe slash
    if (b.attackTimer <= 0 && e.stunTimer <= 0 && d < e.radius + p.radius + 44) {
      b.attackTimer = phase >= 2 ? 0.85 : 1.05;
      game.damagePlayer(e.def.damage * 0.9 * dmgMult, e.x, e.y, 'boss');
      game.addSlashFx(e.x, e.y, e.facing, 1.6, 76, '#c7a8ff', 'reaper');
      game.audio.play('melee');
    }
    // Shard fan
    if (b.attack2Timer <= 0 && e.stunTimer <= 0 && d > 110) {
      b.attack2Timer = phase >= 2 ? 2.3 : 3.1;
      const base = Math.atan2(dy, dx);
      const count = phase >= 2 ? 7 : 5;
      for (let i = 0; i < count; i++) {
        const a = base + (i - (count - 1) / 2) * 0.15;
        game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 290 + b.cycle * 14, 11 * dmgMult, 'shard', '#b18cff', 5);
      }
      game.audio.play('throw', 0.5);
    }
  } else if (b.id === 'siren') {
    const speed = e.def.speed * cycleMul * slowMul * stunMul * (phase >= 2 ? 1.12 : 1);
    // Kite at mid range and strafe
    if (d < 240) bossMove(game, e, e.x - ux * 220, e.y - uy * 220, speed, dt);
    else if (d > 380) bossMove(game, e, p.x, p.y, speed, dt);
    else {
      const strafeDir = Math.floor(game.time / 4 + e.id * 0.53) % 2 === 0 ? 1 : -1;
      bossMove(game, e, e.x - uy * 200 * strafeDir, e.y + ux * 200 * strafeDir, speed * 0.75, dt);
    }
    // Death Song: rings of notes with a rotating safe lane
    if (b.attackTimer <= 0 && e.stunTimer <= 0) {
      b.attackTimer = phase >= 2 ? 2.8 : 3.6;
      const count = phase >= 2 ? 16 : 12;
      const gap = (b.patternIndex % 2) * (Math.PI / count);
      b.patternIndex += 1;
      const spin = b.summonCount * 0.3;
      for (let i = 0; i < count; i++) {
        if (i === 0 || i === 1) continue;
        const a = (i / count) * TAU + gap + spin;
        game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 180 + phase * 18 + b.cycle * 10, 11 * dmgMult, 'orb', '#ff9ad8', 7);
      }
      b.summonCount += 1;
      game.spawnShockwave(e.x, e.y, e.radius, e.radius + 120, 0.5, '#ff7ac8', 4);
      game.addFloat(e.x, e.y - e.radius - 24, 'DEATH SONG', '#ffc0ea', 13);
      game.audio.play('scream', 0.65);
    }
    // Crescendo: marks the survivor's area and calls adds from the flanks
    if (b.abilityTimer <= 0 && e.stunTimer <= 0) {
      b.abilityTimer = phase >= 2 ? 6.2 : 7.6;
      game.addTelegraph('circle', p.x + p.vx * 0.45, p.y + p.vy * 0.45, 112, 0.95, 20 * dmgMult, '#ff7ac8', 'boss');
      const addCount = phase >= 2 ? 4 : 3;
      const kinds: ('runner' | 'spitter' | 'walker')[] = ['runner', 'spitter', 'runner', 'walker'];
      for (let i = 0; i < addCount; i++) {
        const a = rand(0, TAU);
        const sx = clamp(p.x + Math.cos(a) * rand(210, 300), 70, game.world.w - 70);
        const sy = clamp(p.y + Math.sin(a) * rand(210, 300), 70, game.world.h - 70);
        if (game.enemies.length < game.difficulty.current.maxEnemies + 20 && !pointBlocked(sx, sy, 20, game.world.colliders, true)) {
          game.summonAdd(kinds[i % kinds.length], sx, sy);
        }
      }
      game.addFloat(e.x, e.y - e.radius - 26, 'CALL OF THE DEEP', '#ffd0ee', 12);
      game.audio.play('scream', 0.85);
    }
    // Phase 2: sonic lances
    if (phase >= 2 && b.attack2Timer <= 0 && e.stunTimer <= 0) {
      b.attack2Timer = 2.9;
      const base = Math.atan2(dy, dx);
      for (let i = -1; i <= 1; i++) {
        const a = base + i * 0.16;
        game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 380 + b.cycle * 12, 13 * dmgMult, 'shard', '#ffc0ea', 5);
      }
      game.audio.play('throw', 0.45);
    }
  } else if (b.id === 'warden') {
    const speed = e.def.speed * cycleMul * slowMul * stunMul * (phase >= 2 ? 1.1 : 1);
    if (d < 210) bossMove(game, e, e.x - ux * 180, e.y - uy * 180, speed, dt);
    else if (d > 340) bossMove(game, e, p.x, p.y, speed, dt);
    // Suppression Grid: rotating laser lanes through the Warden
    if (b.abilityTimer <= 0 && e.stunTimer <= 0) {
      b.abilityTimer = phase >= 2 ? 4.6 : 5.8;
      const angle = b.patternIndex * (Math.PI / 8);
      b.patternIndex += 1;
      for (let i = 0; i < 2; i++) {
        const a = angle + i * (Math.PI / 2);
        game.addTelegraph('line', e.x - Math.cos(a) * 1000, e.y - Math.sin(a) * 1000, 0, 0.9, 22 * dmgMult, '#58c7ff', 'boss', { x2: e.x + Math.cos(a) * 1000, y2: e.y + Math.sin(a) * 1000, width: 44 });
      }
      game.spawnShockwave(e.x, e.y, 30, 220, 0.7, '#58c7ff', 4);
      game.addFloat(e.x, e.y - e.radius - 26, 'SUPPRESSION GRID', '#a9e6ff', 13);
      game.audio.play('shock', 0.6);
      // Phase 2: deploy a sentry turret on alternating casts
      if (phase >= 2 && b.summonCount % 2 === 0) {
        const aliveTurrets = game.enemies.filter((x) => !x.dead && x.kind === 'turret').length;
        if (aliveTurrets < 2) {
          const spot = openSpotNear(game, e.x, e.y, 110, 190, 24);
          game.summonAdd('turret', spot.x, spot.y);
        }
      }
      b.summonCount += 1;
    }
    // Aimed orb burst
    if (b.attackTimer <= 0 && e.stunTimer <= 0) {
      b.attackTimer = phase >= 2 ? 2.0 : 2.7;
      const base = Math.atan2(dy, dx);
      const count = phase >= 2 ? 5 : 3;
      for (let i = 0; i < count; i++) {
        const a = base + (i - (count - 1) / 2) * 0.13;
        game.fireEnemyProjectile(e.x + Math.cos(a) * (e.radius * 0.6), e.y + Math.sin(a) * (e.radius * 0.6), a, 265 + b.cycle * 12, 12 * dmgMult, 'orb', '#8fdcff', 6);
      }
      game.audio.play('shotgun', 0.45);
    }
    // Phase 2: pulse ring
    if (phase >= 2 && b.attack2Timer <= 0 && e.stunTimer <= 0) {
      b.attack2Timer = 4.4;
      const count = 10;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + game.time * 0.4;
        game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 210 + b.cycle * 10, 11 * dmgMult, 'spiral', '#a9e6ff', 6);
      }
      game.spawnShockwave(e.x, e.y, e.radius, 160, 0.5, '#a9e6ff', 4);
    }
  } else if (b.id === 'origin') {
    const enraged = phase >= 3;
    const speed = e.def.speed * cycleMul * slowMul * stunMul * (phase === 2 ? 1.12 : enraged ? 1.25 : 1);
    // Singularity pull active
    if (b.lungeTimer > 0) {
      b.lungeTimer -= dt;
      const pull = enraged ? 185 : phase === 2 ? 165 : 150;
      const pdx = e.x - p.x;
      const pdy = e.y - p.y;
      const pd = Math.hypot(pdx, pdy) || 1;
      if (pd > e.radius + p.radius + 30) {
        const res = resolveCircle(p.x + (pdx / pd) * pull * dt, p.y + (pdy / pd) * pull * dt, p.radius, game.world.colliders);
        p.x = clamp(res.x, 36, game.world.w - 36);
        p.y = clamp(res.y, 36, game.world.h - 36);
      }
      // drifting motes toward the Origin
      for (let i = 0; i < 2; i++) {
        const a = rand(0, TAU), r = rand(120, 320);
        game.spawnParticle({
          x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r, vx: -Math.cos(a) * r * 1.7, vy: -Math.sin(a) * r * 1.7,
          life: 0.6, maxLife: 0.6, size: rand(1.5, 3.5), color: b.def.accent, kind: 'spark', drag: 0, grav: 0, grow: 0, rot: 0, vr: 0,
        });
      }
      if (b.lungeTimer <= 0) {
        // detonation ring
        const count = enraged ? 18 : 14;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * TAU + rand(-0.08, 0.08);
          game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 255 + b.cycle * 15, 14 * dmgMult, 'orb', '#ffe39a', 7);
        }
        game.spawnShockwave(e.x, e.y, 40, 380, 0.6, '#ffd36b', 6);
        game.addShake(8);
        game.audio.play('explosion', 0.7);
      }
    } else {
      // Slow pursuit
      if (d > 260) bossMove(game, e, p.x, p.y, speed, dt);
      else if (d < 200) bossMove(game, e, e.x - ux * 150, e.y - uy * 150, speed * 0.8, dt);
    }
    // Ring volleys
    if (b.attackTimer <= 0 && e.stunTimer <= 0) {
      b.attackTimer = enraged ? 2.3 : phase === 2 ? 2.7 : 3.3;
      const count = 10 + phase * 2;
      const offset = (b.summonCount % 2) * (Math.PI / count);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + offset;
        game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 205 + phase * 16 + b.cycle * 8, 12 * dmgMult, 'spiral', '#ffe39a', 7);
      }
      game.audio.play('shock', 0.5);
    }
    // Rotating spiral (phase 2+)
    if (phase >= 2 && b.attack2Timer <= 0 && b.lungeTimer <= 0 && e.stunTimer <= 0) {
      b.attack2Timer = enraged ? 0.2 : 0.25;
      b.patternIndex += enraged ? 0.36 : 0.29;
      const arms = enraged ? 4 : 3;
      for (let i = 0; i < arms; i++) {
        const a = b.patternIndex + (i / arms) * TAU;
        game.fireEnemyProjectile(e.x + Math.cos(a) * e.radius, e.y + Math.sin(a) * e.radius, a, 225 + b.cycle * 10, 10 * dmgMult, 'spiral', '#ffb36b', 6);
      }
    }
    // Teleport / Singularity cycle
    if (b.abilityTimer <= 0 && e.stunTimer <= 0) {
      if (b.summonCount % 2 === 0) {
        // Teleport
        b.abilityTimer = phase >= 2 ? 5.2 : 6.4;
        b.summonCount++;
        const spot = openSpotNear(game, p.x, p.y, 200, 270, e.radius);
        game.spawnPortalFx(e.x, e.y, '#ffd36b');
        game.spawnShockwave(e.x, e.y, 30, 200, 0.5, '#ffd36b', 4);
        e.x = spot.x; e.y = spot.y;
        game.spawnPortalFx(e.x, e.y, '#ffd36b');
        game.audio.play('portal');
        b.attackTimer = Math.min(b.attackTimer, 0.8);
      } else {
        // Singularity
        b.abilityTimer = phase >= 2 ? 8.2 : 9.4;
        b.summonCount++;
        b.lungeTimer = 2.3;
        game.addTelegraph('circle', e.x, e.y, 330, 2.3, 0, '#ffd36b', 'boss');
        game.addFloat(e.x, e.y - e.radius - 28, 'EVENT HORIZON', '#fff1c2', 15);
        game.audio.play('portal');
        game.addShake(4);
      }
    }
  }
};

export const bossRewardText = (e: Enemy) => e.boss?.def.rewardText ?? '';

// ─────────────────────────── DRAWING ───────────────────────────

const drawColossus = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const pulse = 0.7 + 0.3 * Math.sin(t * 4);
  const b = e.boss!;
  ctx.rotate(e.facing);
  // legs
  ctx.fillStyle = '#222a31';
  ctx.beginPath(); ctx.ellipse(-22, -36, 30, 22, 0.2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-22, 36, 30, 22, -0.2, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0c1014'; ctx.lineWidth = 4; ctx.stroke();
  // massive arms
  ctx.fillStyle = '#3c4a55';
  ctx.beginPath(); ctx.ellipse(42, -52 + Math.sin(t * 3) * 3, 27, 24, 0.3, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(42, 52 - Math.sin(t * 3) * 3, 27, 24, -0.3, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#52626e';
  ctx.beginPath(); ctx.ellipse(54, -54, 22, 20, 0, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(54, 54, 22, 20, 0, 0, TAU); ctx.fill(); ctx.stroke();
  // shoulder armor
  ctx.fillStyle = '#485763';
  ctx.beginPath(); ctx.ellipse(0, -48, 34, 27, 0, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, 48, 34, 27, 0, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#6f808c';
  ctx.beginPath(); ctx.ellipse(-4, -53, 20, 11, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-4, 53, 20, 11, 0, 0, TAU); ctx.fill();
  // pauldron spikes
  ctx.fillStyle = '#2d3841';
  for (const s of [-1, 1]) {
    for (const ox of [-14, 8]) {
      ctx.beginPath(); ctx.moveTo(ox - 9, 68 * s); ctx.lineTo(ox, 88 * s); ctx.lineTo(ox + 11, 66 * s); ctx.closePath(); ctx.fill();
    }
  }
  // torso armor
  const g = ctx.createRadialGradient(6, -8, 6, 0, 0, 58);
  g.addColorStop(0, '#667884'); g.addColorStop(0.55, '#3b4954'); g.addColorStop(1, '#1e272e');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, 50, 46, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0e1318'; ctx.lineWidth = 4; ctx.stroke();
  // chest plates
  ctx.fillStyle = '#2c3740';
  ctx.beginPath(); ctx.moveTo(14, -30); ctx.lineTo(42, -17); ctx.lineTo(46, 0); ctx.lineTo(42, 17); ctx.lineTo(14, 30); ctx.lineTo(2, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#6e818e'; ctx.lineWidth = 3; ctx.stroke();
  // molten core & cracks
  ctx.save(); ctx.shadowColor = '#ff8a3d'; ctx.shadowBlur = 20 + pulse * 12;
  ctx.fillStyle = mixHex('#ff8a3d', '#ffe3b0', 0.35 + pulse * 0.3);
  ctx.beginPath(); ctx.arc(18, 0, 12 + pulse * 2, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.save(); ctx.shadowColor = '#ff8a3d'; ctx.shadowBlur = 10;
  ctx.strokeStyle = `rgba(255,170,95,${0.65 + pulse * 0.3})`; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(-8, -28); ctx.lineTo(4, -14); ctx.lineTo(-8, -2); ctx.lineTo(2, 12); ctx.lineTo(-10, 28); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-28, -22); ctx.lineTo(-14, -12); ctx.moveTo(-26, 22); ctx.lineTo(-12, 12); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,200,140,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(32, -44); ctx.lineTo(44, -34); ctx.lineTo(38, -24); ctx.moveTo(32, 44); ctx.lineTo(44, 34); ctx.lineTo(38, 24); ctx.stroke();
  ctx.restore();
  // head
  ctx.fillStyle = '#44535f';
  ctx.beginPath(); ctx.ellipse(34, 0, 19, 18, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0c1116'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#1f2931';
  ctx.beginPath(); ctx.arc(34, 0, 17, Math.PI * 0.6, Math.PI * 1.4); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.shadowColor = '#ffb56b'; ctx.shadowBlur = 12; ctx.fillStyle = '#ffd8a6';
  ctx.beginPath(); ctx.arc(44, -6, 3, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(44, 6, 3, 0, TAU); ctx.fill();
  ctx.restore();
  // cracks on the ground around the Colossus during phase 2
  if (b.phase >= 2) {
    ctx.save(); ctx.rotate(-e.facing);
    ctx.strokeStyle = `rgba(255,140,70,${0.35 + pulse * 0.3})`; ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 72, Math.sin(a) * 72); ctx.lineTo(Math.cos(a + 0.1) * 96, Math.sin(a + 0.1) * 96); ctx.stroke();
    }
    ctx.restore();
  }
};

const drawStalker = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const b = e.boss!;
  const bob = Math.sin(t * 9 + e.id) * 2;
  ctx.rotate(e.facing);
  // six spindly limbs
  ctx.lineCap = 'round';
  const legs: [number, number, number][] = [
    [-16, -18, -34], [0, -22, -18], [16, -18, 4], [-16, 18, -34], [0, 22, -18], [16, 18, 4],
  ];
  for (let i = 0; i < legs.length; i++) {
    const [lx, ly, bx] = legs[i];
    const s = ly < 0 ? -1 : 1;
    const phase = Math.sin(t * 11 + i * 1.3) * 7;
    ctx.strokeStyle = i % 2 ? '#3a2028' : '#26161c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(lx, ly * 0.6);
    ctx.lineTo(bx + phase, s * (30 + (i % 3) * 6));
    ctx.lineTo(bx - 16 + phase * 0.5, s * (40 + (i % 3) * 4));
    ctx.stroke();
    ctx.strokeStyle = '#ff5468'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(bx - 16 + phase * 0.5, s * (40 + (i % 3) * 4)); ctx.lineTo(bx - 26 + phase * 0.4, s * (47 + (i % 3) * 4)); ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // lean torso
  const g = ctx.createLinearGradient(-26, -16, 26, 16);
  g.addColorStop(0, '#4b2b34'); g.addColorStop(0.5, '#2a171e'); g.addColorStop(1, '#160c11');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-30, 0); ctx.lineTo(-10, -17); ctx.lineTo(16, -13); ctx.lineTo(30, 0); ctx.lineTo(16, 13); ctx.lineTo(-10, 17); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0c0709'; ctx.lineWidth = 3; ctx.stroke();
  // ribs / spines
  ctx.strokeStyle = '#7d4552'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-18 + i * 8, -12); ctx.lineTo(-12 + i * 8, 0); ctx.lineTo(-18 + i * 8, 12); ctx.stroke(); }
  // red core
  const pulse = 0.6 + 0.4 * Math.sin(t * 8 + e.id);
  ctx.save(); ctx.shadowColor = '#ff2945'; ctx.shadowBlur = 18 + pulse * 10;
  ctx.fillStyle = mixHex('#ff2945', '#ffd0d6', 0.25 + pulse * 0.25);
  ctx.beginPath(); ctx.ellipse(-2, 0, 10 + pulse * 2, 7 + pulse, 0, 0, TAU); ctx.fill();
  ctx.restore();
  // head with four eyes
  ctx.fillStyle = '#351b24';
  ctx.beginPath(); ctx.ellipse(28, bob * 0.2, 15, 11, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0b0608'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save(); ctx.shadowColor = '#ff445c'; ctx.shadowBlur = 12; ctx.fillStyle = '#ff8c9b';
  for (const [ex, ey] of [[32, -5.5], [36, -2.5], [32, 5.5], [36, 2.5]] as [number, number][]) {
    ctx.beginPath(); ctx.arc(ex, ey, 2, 0, TAU); ctx.fill();
  }
  ctx.restore();
  // blade mandibles
  ctx.strokeStyle = '#e8d7da'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(38, -7); ctx.lineTo(50, -14); ctx.moveTo(38, 7); ctx.lineTo(50, 14); ctx.stroke();
  // smoke wisps behind
  for (let i = 0; i < 3; i++) {
    const a = t * 2 + i * 2.1;
    ctx.fillStyle = `rgba(70,25,38,${0.12 + 0.08 * Math.sin(t * 7 + i)})`;
    ctx.beginPath(); ctx.arc(-34 - i * 8 + Math.cos(a) * 4, Math.sin(a) * 8, 10 - i * 2, 0, TAU); ctx.fill();
  }
  if (b.phase >= 2) {
    ctx.save(); ctx.rotate(-e.facing);
    ctx.strokeStyle = `rgba(255,68,92,${0.3 + pulse * 0.3})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 44 + pulse * 3, 0, TAU); ctx.stroke();
    ctx.restore();
  }
};

const drawBroodmother = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const b = e.boss!;
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);
  ctx.rotate(e.facing);
  // eight spider-like legs
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      const lx = -26 + i * 13;
      const sw = Math.sin(t * 4.5 + i * 1.4 + (s > 0 ? 0 : 2)) * 6;
      ctx.strokeStyle = '#3d2b3a'; ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(lx, s * 24);
      ctx.lineTo(lx - 16 + sw, s * 55);
      ctx.lineTo(lx - 36 + sw, s * 64);
      ctx.stroke();
      ctx.strokeStyle = '#8a5a78'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(lx - 16 + sw, s * 55); ctx.lineTo(lx - 36 + sw, s * 64); ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';
  // giant egg sac abdomen
  const sg = ctx.createRadialGradient(-26, -8, 8, -22, 0, 52);
  sg.addColorStop(0, '#b9a070'); sg.addColorStop(0.5, '#6f6048'); sg.addColorStop(1, '#30291f');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.ellipse(-24, 0, 42, 38, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#1c1812'; ctx.lineWidth = 4; ctx.stroke();
  // glowing egg clusters
  const eggs: [number, number, number][] = [[-36, -14, 10], [-28, 10, 12], [-12, -20, 8], [-8, 16, 9], [-46, 4, 7]];
  for (const [ex, ey, er] of eggs) {
    const p = 0.7 + 0.3 * Math.sin(t * 4 + ex);
    ctx.save(); ctx.shadowColor = '#ff6ec7'; ctx.shadowBlur = 12 + p * 8;
    ctx.fillStyle = rgba(mixHex('#ff6ec7', '#ffe0a0', (p - 0.7) * 1.2), 0.82);
    ctx.beginPath(); ctx.arc(ex, ey, er * (0.9 + p * 0.12), 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,225,250,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }
  // thorax and head
  const tg = ctx.createRadialGradient(6, -10, 5, 12, 0, 36);
  tg.addColorStop(0, '#9a7a82'); tg.addColorStop(0.55, '#5e4352'); tg.addColorStop(1, '#2a1c26');
  ctx.fillStyle = tg;
  ctx.beginPath(); ctx.ellipse(12, 0, 32, 29, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#1b1118'; ctx.lineWidth = 4; ctx.stroke();
  // upper torso plate
  ctx.fillStyle = '#6d4a5e';
  ctx.beginPath(); ctx.ellipse(16, 0, 20, 19, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#2a1923'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = `rgba(255,130,220,${0.5 + pulse * 0.3})`; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(4, -10); ctx.lineTo(24, 0); ctx.lineTo(4, 10); ctx.stroke();
  // arms
  ctx.strokeStyle = '#593d4e'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(18, -22); ctx.lineTo(42, -34 + Math.sin(t * 4) * 4); ctx.lineTo(56, -24); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(18, 22); ctx.lineTo(42, 34 - Math.sin(t * 4) * 4); ctx.lineTo(56, 24); ctx.stroke();
  ctx.lineCap = 'butt';
  // head with mandibles
  ctx.fillStyle = '#3b2634';
  ctx.beginPath(); ctx.ellipse(44, 0, 17, 15, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#160d14'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save(); ctx.shadowColor = '#ff6ec7'; ctx.shadowBlur = 12; ctx.fillStyle = '#ffa6e4';
  for (const ey of [-8, -3, 3, 8]) { ctx.beginPath(); ctx.arc(50, ey, 2, 0, TAU); ctx.fill(); }
  ctx.restore();
  ctx.strokeStyle = '#c9a58e'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(55, -8); ctx.quadraticCurveTo(72, -18, 66, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(55, 8); ctx.quadraticCurveTo(72, 18, 66, 4); ctx.stroke();
  if (b.phase >= 2) {
    ctx.save(); ctx.rotate(-e.facing);
    ctx.strokeStyle = `rgba(255,110,199,${0.25 + pulse * 0.25})`; ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.arc(0, 0, 72 + pulse * 4, 0, TAU); ctx.stroke();
    ctx.restore();
  }
};

const drawAbomination = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const b = e.boss!;
  const phase = b.phase;
  const pulse = 0.6 + 0.4 * Math.sin(t * (4 + phase * 1.5));
  const coreCol = phase >= 3 ? '#ff5440' : phase === 2 ? '#ff7a4a' : '#ff9d5c';
  ctx.rotate(e.facing);
  // legs
  ctx.fillStyle = '#2b3538';
  ctx.beginPath(); ctx.ellipse(-18, -28, 23, 17, 0.2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-18, 28, 23, 17, -0.2, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0f1416'; ctx.lineWidth = 3; ctx.stroke();
  // giant claw arm (left/south side)
  ctx.save();
  ctx.translate(26, 44);
  ctx.rotate(-0.5 + Math.sin(t * 3) * 0.08);
  ctx.fillStyle = '#4e5f58';
  ctx.beginPath(); ctx.ellipse(0, 0, 30, 24, 0.3, 0, TAU); ctx.fill(); ctx.strokeStyle = '#141b1a'; ctx.lineWidth = 3.5; ctx.stroke();
  ctx.fillStyle = '#7a8c82';
  ctx.beginPath(); ctx.ellipse(6, 8, 20, 16, 0.4, 0, TAU); ctx.fill(); ctx.stroke();
  // claws
  ctx.fillStyle = '#d9ceb8';
  for (const a of [-0.4, 0.3, 0.8]) {
    ctx.save(); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(18, 12); ctx.quadraticCurveTo(48, 4, 54, -6); ctx.quadraticCurveTo(40, 16, 20, 24); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  // bio-cannon arm (right/north side)
  ctx.save();
  ctx.translate(20, -44);
  ctx.rotate(0.45);
  ctx.fillStyle = '#3f4c4e';
  ctx.beginPath(); ctx.ellipse(0, 0, 27, 20, -0.2, 0, TAU); ctx.fill(); ctx.strokeStyle = '#11181a'; ctx.lineWidth = 3.5; ctx.stroke();
  // cannon barrel
  ctx.fillStyle = '#273336';
  roundRectB(ctx, 14, -11, 42, 22, 7); ctx.fill(); ctx.strokeStyle = '#0f1517'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#5d6e6c'; roundRectB(ctx, 46, -14, 12, 28, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#0b1012'; ctx.beginPath(); ctx.ellipse(58, 0, 5, 10, 0, 0, TAU); ctx.fill();
  // charging glow
  ctx.save(); ctx.shadowColor = coreCol; ctx.shadowBlur = 16; ctx.fillStyle = rgba(coreCol, 0.7 + pulse * 0.3);
  ctx.beginPath(); ctx.ellipse(54, 0, 3.5, 7, 0, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.restore();
  // torso
  const g = ctx.createRadialGradient(0, -8, 6, 0, 0, 52);
  g.addColorStop(0, phase >= 3 ? '#8f7a6a' : '#7a8a74');
  g.addColorStop(0.5, phase >= 3 ? '#5c423a' : '#4c5e52');
  g.addColorStop(1, '#252f2b');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, 45, 42, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#111715'; ctx.lineWidth = 4; ctx.stroke();
  // exposed ribs / stitches
  ctx.strokeStyle = 'rgba(22,28,24,0.8)'; ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(-28 + i * 11, -22); ctx.quadraticCurveTo(-20 + i * 11, 0, -28 + i * 11, 22); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(225,205,170,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-34, 12); ctx.lineTo(-20, 8); ctx.moveTo(-30, 17); ctx.lineTo(-18, 13); ctx.stroke();
  // glowing mutated core
  ctx.save(); ctx.shadowColor = coreCol; ctx.shadowBlur = 18 + pulse * 14;
  ctx.fillStyle = mixHex(coreCol, '#ffe6c2', 0.2 + pulse * 0.3);
  ctx.beginPath(); ctx.arc(10, 0, 11 + pulse * 3, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = rgba(coreCol, 0.75); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(10, -12); ctx.lineTo(-4, -26); ctx.moveTo(10, 12); ctx.lineTo(-6, 28); ctx.moveTo(-2, -6); ctx.lineTo(-20, -8); ctx.stroke();
  // cluster of heads / eyes
  const heads: [number, number, number][] = [[28, 0, 16], [34, -18, 10], [30, 20, 9]];
  for (const [hx, hy, hr] of heads) {
    ctx.fillStyle = '#7b8c7d';
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#131a16'; ctx.lineWidth = 2.5; ctx.stroke();
  }
  // many eyes
  ctx.save(); ctx.shadowColor = coreCol; ctx.shadowBlur = 10; ctx.fillStyle = phase >= 3 ? '#fff0d0' : '#ffd36d';
  for (const [ex, ey] of [[35, -4], [39, 3], [41, -19], [38, 21], [30, -9], [28, 9]] as [number, number][]) {
    ctx.beginPath(); ctx.arc(ex, ey, 2.2, 0, TAU); ctx.fill();
  }
  ctx.restore();
  // jagged teeth on main head
  ctx.strokeStyle = '#f1e5cf'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(38, -7); ctx.lineTo(43, -2); ctx.lineTo(39, 0); ctx.lineTo(44, 4); ctx.lineTo(39, 7); ctx.stroke();
  // phase 3 spines
  if (phase >= 3) {
    ctx.fillStyle = '#2a1e1c';
    for (let i = 0; i < 5; i++) {
      const a = -1.1 + i * 0.55;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 38 - 6, Math.sin(a) * 38); ctx.lineTo(Math.cos(a) * 62, Math.sin(a) * 62); ctx.lineTo(Math.cos(a + 0.18) * 36, Math.sin(a + 0.18) * 36); ctx.closePath(); ctx.fill();
    }
  }
};

function roundRectB(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const drawOrigin = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const b = e.boss!;
  const phase = b.phase;
  const pulse = 0.5 + 0.5 * Math.sin(t * 3);
  const coreCol = phase >= 3 ? '#ff6b55' : phase === 2 ? '#ffbf5c' : '#ffe6a6';
  const dark = phase >= 3 ? '#1a0b10' : '#0f1118';
  // orbiting shards
  for (let i = 0; i < 5 + phase; i++) {
    const a = t * (0.9 + phase * 0.18) + (i / (5 + phase)) * TAU;
    const r = 86 + Math.sin(t * 2.3 + i) * 9;
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a + Math.PI / 2);
    ctx.shadowColor = coreCol; ctx.shadowBlur = 14;
    ctx.fillStyle = i % 2 ? mixHex(coreCol, '#ffffff', 0.3) : mixHex('#7a1f2a', coreCol, 0.45);
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(6, 0); ctx.lineTo(0, 15); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.rotate(Math.sin(t * 0.7) * 0.08);
  // tendrils radiating from the body
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + Math.sin(t * 1.4 + i) * 0.18;
    const reach = 72 + Math.sin(t * 2.6 + i * 1.7) * 16 + phase * 3;
    const midA = a + Math.sin(t * 2 + i) * 0.25;
    ctx.strokeStyle = dark; ctx.lineWidth = 13 - (i % 3) * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 28, Math.sin(a) * 28);
    ctx.quadraticCurveTo(Math.cos(midA) * reach * 0.72, Math.sin(midA) * reach * 0.72, Math.cos(a) * reach, Math.sin(a) * reach);
    ctx.stroke();
    ctx.strokeStyle = rgba(coreCol, 0.35 + pulse * 0.25); ctx.lineWidth = 2.5;
    ctx.stroke();
    // claw tip
    ctx.fillStyle = mixHex(dark, coreCol, 0.55);
    ctx.beginPath(); ctx.arc(Math.cos(a) * reach, Math.sin(a) * reach, 4.5, 0, TAU); ctx.fill();
  }
  ctx.lineCap = 'butt';
  // crown horns
  ctx.fillStyle = dark;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.85 + (i / 6) * Math.PI * 0.7;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 38, Math.sin(a) * 38);
    ctx.lineTo(Math.cos(a) * (64 - Math.abs(i - 3) * 4), Math.sin(a) * (64 - Math.abs(i - 3) * 4));
    ctx.lineTo(Math.cos(a + 0.2) * 40, Math.sin(a + 0.2) * 40);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgba(coreCol, 0.4); ctx.lineWidth = 1.5; ctx.stroke();
  }
  // central mass
  const g = ctx.createRadialGradient(0, 0, 8, 0, 0, 54);
  g.addColorStop(0, phase >= 3 ? '#5c1e25' : '#33323d');
  g.addColorStop(0.6, dark);
  g.addColorStop(1, '#05070b');
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const rr = 44 + Math.sin(i * 2.3 + t * 1.6) * 5 + phase * 2;
    const x = Math.cos(a) * rr;
    const y = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = rgba(coreCol, 0.35); ctx.lineWidth = 2.5; ctx.stroke();
  // vein lines
  ctx.strokeStyle = rgba(coreCol, 0.42); ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.4;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18); ctx.lineTo(Math.cos(a + 0.18) * 38, Math.sin(a + 0.18) * 38); ctx.stroke();
  }
  // the eye
  const eyeR = 24 + pulse * 3;
  ctx.save();
  ctx.shadowColor = coreCol; ctx.shadowBlur = 28 + pulse * 16;
  const eg = ctx.createRadialGradient(-4, -5, 2, 0, 0, eyeR + 5);
  eg.addColorStop(0, '#ffffff');
  eg.addColorStop(0.35, mixHex(coreCol, '#ffffff', 0.5));
  eg.addColorStop(0.8, coreCol);
  eg.addColorStop(1, phase >= 3 ? '#9a1f1f' : '#7a5b1e');
  ctx.fillStyle = eg;
  ctx.beginPath(); ctx.ellipse(0, 0, eyeR + 5, eyeR, 0, 0, TAU); ctx.fill();
  ctx.restore();
  // slit pupil tracks the player
  const pa = Math.atan2(gamePlayerY(e), gamePlayerX(e));
  const px = Math.cos(pa) * 7;
  const py = Math.sin(pa) * 7;
  ctx.fillStyle = '#0b0709';
  ctx.beginPath(); ctx.ellipse(px, py, 5.5, 15, pa + Math.PI / 2, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(-8, -8, 3.2, 0, TAU); ctx.fill();
  // outer rings
  ctx.strokeStyle = rgba(coreCol, 0.25 + pulse * 0.25);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 58 + pulse * 4, 0, TAU); ctx.stroke();
  ctx.setLineDash([4, 10]);
  ctx.beginPath(); ctx.arc(0, 0, 68, t * 0.5, t * 0.5 + TAU); ctx.stroke();
  ctx.setLineDash([]);
};

// The drawing helpers need the player's position for Origin's pupil; store it via a module variable set in drawBoss.
let gamePlayerXRef = 0;
let gamePlayerYRef = 0;
const gamePlayerX = (e: Enemy) => {
  // derive direction from enemy facing fallback; actual values are set in drawBoss
  return gamePlayerXRef - e.x;
};
const gamePlayerY = (e: Enemy) => gamePlayerYRef - e.y;

const drawReaper = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const b = e.boss!;
  const bob = Math.sin(t * 6 + e.id) * 2.5;
  ctx.rotate(e.facing);
  // trailing cloak shadows
  for (let i = 0; i < 3; i++) {
    const a = t * 2.2 + i * 2.1;
    ctx.fillStyle = `rgba(60,38,110,${0.16 + 0.08 * Math.sin(t * 6 + i)})`;
    ctx.beginPath(); ctx.ellipse(-30 - i * 9 + Math.cos(a) * 4, Math.sin(a) * 8, 15 - i * 3, 12 - i * 2, 0, 0, TAU); ctx.fill();
  }
  // hooded cloak
  const g = ctx.createLinearGradient(-34, -18, 26, 18);
  g.addColorStop(0, '#3a2a66'); g.addColorStop(0.55, '#21173e'); g.addColorStop(1, '#0f0a1e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-40, 4 + bob * 0.3); ctx.quadraticCurveTo(-22, -26, 10, -19); ctx.quadraticCurveTo(30, -14, 30, 0);
  ctx.quadraticCurveTo(30, 14, 10, 19); ctx.quadraticCurveTo(-22, 26, -40, 4 - bob * 0.3); ctx.closePath();
  ctx.fill(); ctx.strokeStyle = '#08050f'; ctx.lineWidth = 3; ctx.stroke();
  // ragged hem
  ctx.strokeStyle = '#5d4699'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-32 + i * 6, -13 + i * 2); ctx.lineTo(-38 + i * 6, -6 + i * 2); ctx.stroke(); }
  // hood face void
  ctx.fillStyle = '#0a0614';
  ctx.beginPath(); ctx.ellipse(16, 0, 13, 11, 0, 0, TAU); ctx.fill();
  // glowing eyes
  const pulse = 0.65 + 0.35 * Math.sin(t * 9 + e.id);
  ctx.save(); ctx.shadowColor = '#9d7bff'; ctx.shadowBlur = 14 + pulse * 10; ctx.fillStyle = mixHex('#9d7bff', '#ffffff', 0.25 + pulse * 0.3);
  ctx.beginPath(); ctx.ellipse(21, -4.5, 3.4, 2, 0.25, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(21, 4.5, 3.4, 2, -0.25, 0, TAU); ctx.fill();
  ctx.restore();
  // scythe
  ctx.strokeStyle = '#6a559f'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-6, -24); ctx.lineTo(-34, -46); ctx.stroke();
  ctx.strokeStyle = '#e3d5ff'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(-30, -40, 34, Math.PI * 1.08, Math.PI * 1.72); ctx.stroke();
  ctx.lineCap = 'butt';
  if (b.phase >= 2) {
    ctx.save(); ctx.rotate(-e.facing);
    ctx.strokeStyle = `rgba(157,123,255,${0.25 + pulse * 0.3})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 46 + pulse * 4, 0, TAU); ctx.stroke();
    ctx.restore();
  }
};

const drawSiren = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const b = e.boss!;
  const bob = Math.sin(t * 2.6 + e.id) * 4;
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
  ctx.rotate(e.facing);
  // trailing tendrils
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const side = (i - 2.5) * 9;
    const wave = Math.sin(t * 3.4 + i * 1.2) * 9;
    ctx.strokeStyle = i % 2 ? '#8f3f78' : '#5c2a5c';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-20, side * 0.55 + bob);
    ctx.bezierCurveTo(-40, side * 0.7 + wave, -52, side * 0.8 - wave, -66 - i * 3, side * 0.9 + wave * 0.6);
    ctx.stroke();
    ctx.fillStyle = '#ffd0ee';
    ctx.beginPath(); ctx.arc(-66 - i * 3, side * 0.9 + wave * 0.6, 2.4, 0, TAU); ctx.fill();
  }
  ctx.lineCap = 'butt';
  // bell dome
  const g = ctx.createRadialGradient(6, -8 + bob, 6, 0, bob, 48);
  g.addColorStop(0, '#ffb9e2'); g.addColorStop(0.5, '#b04e8c'); g.addColorStop(1, '#4a1f47');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, bob, 40, 36, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#2b0f2a'; ctx.lineWidth = 4; ctx.stroke();
  // sound rings
  ctx.strokeStyle = `rgba(255,154,216,${0.35 + pulse * 0.3})`; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(18, bob, 20 + pulse * 8, -0.9, 0.9); ctx.stroke();
  ctx.beginPath(); ctx.arc(18, bob, 34 + pulse * 10, -0.8, 0.8); ctx.stroke();
  // open singing mouth
  ctx.fillStyle = '#240b20';
  ctx.beginPath(); ctx.ellipse(24, bob, 10, 8 + pulse * 3, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffd0ee'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.save(); ctx.shadowColor = '#ff7ac8'; ctx.shadowBlur = 14; ctx.fillStyle = '#ffe6f6';
  ctx.beginPath(); ctx.arc(26, bob - 2, 2.6 + pulse * 1.2, 0, TAU); ctx.fill();
  ctx.restore();
  // eyes
  ctx.save(); ctx.shadowColor = '#ff7ac8'; ctx.shadowBlur = 10; ctx.fillStyle = '#fff0fa';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(10, s * 13 + bob, 5, 2.4, s * 0.4, 0, TAU); ctx.fill();
  }
  ctx.restore();
  if (b.phase >= 2) {
    ctx.save(); ctx.rotate(-e.facing);
    ctx.strokeStyle = `rgba(255,122,200,${0.28 + pulse * 0.28})`; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.arc(0, 0, 56 + pulse * 5, t * 0.8, t * 0.8 + TAU); ctx.stroke();
    ctx.setLineDash([]); ctx.restore();
  }
};

const drawWarden = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const b = e.boss!;
  const pulse = 0.6 + 0.4 * Math.sin(t * 5);
  ctx.rotate(e.facing);
  // treads
  ctx.fillStyle = '#1b2a38'; ctx.strokeStyle = '#0a141d'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.rect(-36, -42, 56, 16); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.rect(-36, 26, 56, 16); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#33536d';
  for (let i = 0; i < 4; i++) { ctx.fillRect(-32 + i * 13, -38, 7, 8); ctx.fillRect(-32 + i * 13, 30, 7, 8); }
  // side cannons
  ctx.fillStyle = '#2e4d66';
  ctx.beginPath(); ctx.rect(6, -54, 40, 18); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.rect(6, 36, 40, 18); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#7fc4ee';
  ctx.fillRect(38, -51, 8, 12); ctx.fillRect(38, 39, 8, 12);
  // armored body
  const g = ctx.createLinearGradient(-40, -30, 36, 30);
  g.addColorStop(0, '#3e6f96'); g.addColorStop(0.55, '#23435f'); g.addColorStop(1, '#102131');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(-30, -32); ctx.lineTo(22, -32); ctx.lineTo(36, -18); ctx.lineTo(36, 18); ctx.lineTo(22, 32); ctx.lineTo(-30, 32); ctx.lineTo(-40, 18); ctx.lineTo(-40, -18); ctx.closePath();
  ctx.fill(); ctx.strokeStyle = '#07131e'; ctx.lineWidth = 4; ctx.stroke();
  // armor seams
  ctx.strokeStyle = '#6fb5e6'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-22, -28); ctx.lineTo(-22, 28); ctx.moveTo(-2, -28); ctx.lineTo(-2, 28); ctx.stroke();
  // warning chevrons
  ctx.fillStyle = '#ffcf5a';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-34, s * 10); ctx.lineTo(-16, s * 20); ctx.lineTo(-16, s * 8); ctx.closePath(); ctx.fill(); }
  // scanner head
  ctx.fillStyle = '#12293b';
  ctx.beginPath(); ctx.rect(16, -17, 28, 34); ctx.fill(); ctx.strokeStyle = '#06121c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save(); ctx.shadowColor = '#58c7ff'; ctx.shadowBlur = 16 + pulse * 12; ctx.fillStyle = mixHex('#58c7ff', '#ffffff', 0.25 + pulse * 0.35);
  ctx.fillRect(27, -11, 8, 22);
  ctx.restore();
  // antenna
  ctx.strokeStyle = '#8fd4ff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-16, -32); ctx.lineTo(-16, -50); ctx.stroke();
  ctx.save(); ctx.shadowColor = '#58c7ff'; ctx.shadowBlur = 12; ctx.fillStyle = '#bdeeff';
  ctx.beginPath(); ctx.arc(-16, -52, 4 + pulse * 1.5, 0, TAU); ctx.fill();
  ctx.restore();
  if (b.phase >= 2) {
    ctx.save(); ctx.rotate(-e.facing);
    ctx.strokeStyle = `rgba(88,199,255,${0.28 + pulse * 0.3})`; ctx.lineWidth = 2.5; ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.arc(0, 0, 68 + pulse * 4, t * 0.5, t * 0.5 + TAU); ctx.stroke();
    ctx.setLineDash([]); ctx.restore();
  }
};

export const drawBoss = (ctx: CanvasRenderingContext2D, game: Game, e: Enemy, time: number) => {
  const b = e.boss!;
  gamePlayerXRef = game.player.x;
  gamePlayerYRef = game.player.y;
  const alpha = clamp(b.alpha, 0, 1);
  ctx.save();
  ctx.globalAlpha *= alpha;
  // floor aura
  const phaseCol = b.id === 'origin' ? (b.phase >= 3 ? '#ff6b55' : b.phase === 2 ? '#ffbf5c' : '#ffe6a6') : b.def.accent;
  const aura = ctx.createRadialGradient(0, 0, e.radius * 0.5, 0, 0, e.radius * 2.1);
  aura.addColorStop(0, rgba(phaseCol, 0.18));
  aura.addColorStop(0.55, rgba(phaseCol, 0.06));
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath(); ctx.arc(0, 0, e.radius * 2.1, 0, TAU); ctx.fill();
  // hard shadow
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.ellipse(10, 14, e.radius * 1.15, e.radius * 0.82, 0.15, 0, TAU); ctx.fill();
  // ground sigil
  ctx.strokeStyle = rgba(phaseCol, 0.3 + 0.15 * Math.sin(time * 3));
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 10]);
  ctx.beginPath(); ctx.arc(0, 0, e.radius + 18, time * 0.25, time * 0.25 + TAU); ctx.stroke();
  ctx.setLineDash([]);

  ctx.save();
  if (b.id === 'colossus') drawColossus(ctx, e, time);
  else if (b.id === 'stalker') drawStalker(ctx, e, time);
  else if (b.id === 'broodmother') drawBroodmother(ctx, e, time);
  else if (b.id === 'abomination') drawAbomination(ctx, e, time);
  else if (b.id === 'reaper') drawReaper(ctx, e, time);
  else if (b.id === 'siren') drawSiren(ctx, e, time);
  else if (b.id === 'warden') drawWarden(ctx, e, time);
  else drawOrigin(ctx, e, time);
  ctx.restore();

  // hit flash
  if (e.hitFlash > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,245,230,${clamp(e.hitFlash * 2.5, 0, 0.5)})`;
    ctx.beginPath(); ctx.arc(0, 0, e.radius + 10, 0, TAU); ctx.fill();
    ctx.restore();
  }
  // Origin singularity pull indicator
  if (b.id === 'origin' && b.lungeTimer > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(255,230,160,${0.3 + 0.25 * Math.sin(time * 16)})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 330 * (0.75 + 0.25 * Math.sin(time * 5)), 0, TAU); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
};

export const drawBossPortrait = (ctx: CanvasRenderingContext2D, e: Enemy, time: number) => {
  // reserved for future UI embellishments
};
