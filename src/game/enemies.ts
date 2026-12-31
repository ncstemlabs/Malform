import { angleDiff, clamp, dist, rand, randInt, TAU, rgba, mixHex } from '../core/utils';
import { pointBlocked, resolveCircle } from '../core/collision';
import { ENEMY_DEFS } from '../data/enemies';
import type { EnemyDef } from '../data/enemies';
import type { BossId, EnemyKind } from '../core/types';
import type { Enemy, EnemyProjectile } from './entities';
import type { Game } from './Game';
import { spawnBoss, updateBoss, drawBoss } from './bosses';

export interface SpawnOpts {
  hpMult?: number;
  elite?: Enemy['eliteVariant'];
  noDropGrace?: boolean;
  summoned?: boolean;
  hatch?: number;
}

export const createEnemy = (game: Game, kind: EnemyKind, x: number, y: number, opts: SpawnOpts = {}): Enemy => {
  const def: EnemyDef = ENEMY_DEFS[kind];
  const diff = game.difficulty.current;
  const hpMult = (opts.hpMult ?? 1) * (opts.summoned ? 0.85 : 1);
  const hp = Math.round(def.hp * diff.hpMult * hpMult);
  const eliteVariants: NonNullable<Enemy['eliteVariant']>[] = ['blinker', 'aegis', 'charger'];
  const eliteVariant = kind === 'elite' ? (opts.elite ?? eliteVariants[randInt(0, 2)]) : null;
  let shieldMax = 0;
  if (eliteVariant === 'aegis') shieldMax = Math.round(70 + game.difficulty.current.tier * 14);
  const e: Enemy = {
    id: game.nextId(), kind, def, name: def.name, x, y, radius: def.radius, hp, maxHp: hp,
    speed: def.speed, damage: def.damage, facing: Math.atan2(game.player.y - y, game.player.x - x), vx: 0, vy: 0, knockVx: 0, knockVy: 0,
    attackTimer: rand(0.2, 0.6), attackCooldown: def.attackCooldown, hitFlash: 0, slowTimer: 0, slowFactor: 1, stunTimer: 0,
    burnTimer: 0, burnDps: 0, burnTick: 0, bleedTimer: 0, bleedDps: 0, bleedTick: 0, buffTimer: 0, anim: rand(0, 10), spawnGrace: 0.4, dead: false,
    charmType: def.charmType, charmDrops: def.charmDrops, coinMin: def.coinMin, coinMax: def.coinMax,
    spitTimer: rand(1.2, 2.4), spitWindup: 0, strafeDir: Math.random() > 0.5 ? 1 : -1,
    slamTimer: rand(1.5, 2.5), slamWindup: 0, slamX: x, slamY: y, slamRadius: 0,
    screamTimer: rand(2.4, 3.8), screamWindup: 0,
    eliteVariant, shield: shieldMax, shieldMax, shieldTimer: 0, abilityTimer: rand(2.5, 4.5),
    chargeWindup: 0, chargeTimer: 0, chargeVx: 0, chargeVy: 0, chargeHit: false, attackAnim: 0,
    hatchTimer: opts.hatch ?? 0,
    boss: null, losTimer: 0, hasLos: false, trailTimer: 0,
  };
  if (kind === 'egg') {
    e.hp = 48; e.maxHp = 48;
    e.charmDrops = 0; e.coinMin = 0; e.coinMax = 0;
  }
  return e;
};

export const spawnEnemy = (game: Game, kind: EnemyKind, x: number, y: number, opts: SpawnOpts = {}) => {
  const e = createEnemy(game, kind, x, y, opts);
  const res = resolveCircle(x, y, e.radius, game.world.colliders);
  e.x = clamp(res.x, 30, game.world.w - 30);
  e.y = clamp(res.y, 30, game.world.h - 30);
  game.enemies.push(e);
  return e;
};

export const spawnBossEnemy = (game: Game, bossId: BossId, x: number, y: number, cycle: number) => {
  const e = spawnBoss(game, bossId, x, y, cycle);
  return e;
};

/** Find a spawn point just outside the camera view, clear of solid objects. */
export const findSpawnPosition = (game: Game, near?: { x: number; y: number; min: number; max: number }): { x: number; y: number } => {
  const p = game.player;
  const cam = game.cam;
  const baseR = Math.max(cam.viewW, cam.viewH) * 0.56 + 60;
  for (let i = 0; i < 40; i++) {
    let x: number;
    let y: number;
    if (near) {
      const a = rand(0, TAU);
      const d = rand(near.min, near.max);
      x = near.x + Math.cos(a) * d;
      y = near.y + Math.sin(a) * d;
    } else {
      const a = rand(0, TAU);
      const d = baseR + rand(20, 190);
      x = p.x + Math.cos(a) * d;
      y = p.y + Math.sin(a) * d;
    }
    if (x < 50 || y < 50 || x > game.world.w - 50 || y > game.world.h - 50) continue;
    if (dist(x, y, p.x, p.y) < (near ? near.min * 0.6 : 360)) continue;
    if (pointBlocked(x, y, 24, game.world.colliders, false)) continue;
    if (game.flow.isBlocked(x, y)) continue;
    // Avoid spawning inside another enemy
    if (game.enemies.some((e) => !e.dead && dist(e.x, e.y, x, y) < 42)) continue;
    return { x, y };
  }
  // fallback: random free spot on the map away from the player
  for (let i = 0; i < 30; i++) {
    const x = rand(120, game.world.w - 120);
    const y = rand(120, game.world.h - 120);
    if (!pointBlocked(x, y, 24, game.world.colliders, false) && dist(x, y, p.x, p.y) > 340) return { x, y };
  }
  return { x: clamp(p.x + 500, 60, game.world.w - 60), y: clamp(p.y, 60, game.world.h - 60) };
};

const spawnAdd = (game: Game, kind: EnemyKind, x: number, y: number) => {
  if (game.enemies.length > game.difficulty.current.maxEnemies + 10) return;
  const pos = resolveCircle(x, y, 16, game.world.colliders);
  const e = spawnEnemy(game, kind, clamp(pos.x + rand(-18, 18), 50, game.world.w - 50), clamp(pos.y + rand(-18, 18), 50, game.world.h - 50), { summoned: true });
  game.spawnPortalFx(e.x, e.y, '#c77bff');
};

const enemyProjectile = (game: Game, x: number, y: number, tx: number, ty: number, speed: number, damage: number, kind: EnemyProjectile['kind'], color: string) => {
  const a = Math.atan2(ty - y, tx - x);
  const p: EnemyProjectile = {
    x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, radius: kind === 'acid' ? 8 : 6, damage,
    life: 5, maxLife: 5, color, kind, rot: a, spin: kind === 'bone' ? 10 : 0, trail: [],
  };
  game.enemyProjectiles.push(p);
};

export const alertEliteAbility = (game: Game, e: Enemy) => {
  if (e.eliteVariant === 'aegis' && e.shieldTimer <= 0 && e.shield <= 0) {
    e.shield = e.shieldMax;
    e.shieldTimer = 4.5;
    game.spawnShockwave(e.x, e.y, 20, 80, 0.35, '#ffcf5a', 3);
  }
};

export const updateEnemies = (game: Game, dt: number) => {
  const p = game.player;
  const run = game.run;
  if (!run) return;
  const diff = game.difficulty.current;
  const enemies = game.enemies;
  const n = enemies.length;
  // separation accumulators
  const sepX = new Float32Array(n);
  const sepY = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = enemies[i];
    if (a.dead || a.boss || a.kind === 'egg') continue;
    for (let j = i + 1; j < n; j++) {
      const b = enemies[j];
      if (b.dead || b.boss || b.kind === 'egg') continue;
      if (Math.abs(a.x - b.x) > 64 || Math.abs(a.y - b.y) > 64) continue;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d2 = dx * dx + dy * dy;
      const minD = (a.radius + b.radius) * 0.92;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (minD - d) / minD;
        const ux = dx / d;
        const uy = dy / d;
        const wa = b.radius / (a.radius + b.radius);
        const wb = 1 - wa;
        sepX[i] += ux * push * wa * 70;
        sepY[i] += uy * push * wa * 70;
        sepX[j] -= ux * push * wb * 70;
        sepY[j] -= uy * push * wb * 70;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const e = enemies[i];
    if (e.dead) continue;
    if (e.boss) {
      updateBoss(game, e, dt);
      continue;
    }
    e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
    e.attackAnim = Math.max(0, e.attackAnim - dt * 3.2);
    e.spawnGrace = Math.max(0, e.spawnGrace - dt);
    e.slowTimer = Math.max(0, e.slowTimer - dt);
    e.buffTimer = Math.max(0, e.buffTimer - dt);
    e.attackTimer = Math.max(0, e.attackTimer - dt);
    e.abilityTimer = Math.max(0, e.abilityTimer - dt);
    if (e.slowTimer <= 0) e.slowFactor = 1;
    e.anim += dt;

    // Burning damage
    if (e.burnTimer > 0) {
      e.burnTimer -= dt;
      e.burnTick -= dt;
      if (e.burnTick <= 0) {
        e.burnTick = 0.3;
        game.damageEnemy(e, e.burnDps * 0.3, { source: 'burn', canHeadshot: false, quiet: true, noKnockback: true });
        if (Math.random() < 0.5) game.spawnEmber(e.x + rand(-e.radius, e.radius) * 0.6, e.y + rand(-8, 4), 1, '#ff8a3c');
        if (e.dead) continue;
      }
    }

    // Bleeding damage
    if (e.bleedTimer > 0) {
      e.bleedTimer -= dt;
      e.bleedTick -= dt;
      if (e.bleedTick <= 0) {
        e.bleedTick = 0.5;
        game.damageEnemy(e, e.bleedDps * 0.5, { source: 'bleed', canHeadshot: false, quiet: true, noKnockback: true });
        if (Math.random() < 0.6) game.spawnBurst(e.x + rand(-8, 8), e.y + rand(-8, 8), 2, '#b3252c', 60, 0.35, 'blood');
        if (e.dead) continue;
      }
    }

    // Eggs: hatch into runners
    if (e.kind === 'egg') {
      e.hatchTimer -= dt;
      if (e.hatchTimer <= 0) {
        const def = ENEMY_DEFS.runner;
        e.kind = 'runner'; e.def = def; e.name = def.name; e.radius = def.radius;
        e.maxHp = Math.round(def.hp * diff.hpMult * 0.9); e.hp = e.maxHp; e.speed = def.speed; e.damage = def.damage;
        e.charmType = def.charmType; e.charmDrops = def.charmDrops; e.coinMin = def.coinMin; e.coinMax = def.coinMax;
        e.attackCooldown = def.attackCooldown; e.attackTimer = 0.4; e.charmType = 'green';
        game.spawnBurst(e.x, e.y, 12, '#ff6ec7', 160, 0.5, 'blood');
        game.addFloat(e.x, e.y - 24, 'HATCHED', '#ff7ad9', 13);
      }
      continue;
    }

    const stunned = e.stunTimer > 0;
    if (stunned) {
      e.stunTimer -= dt;
    }

    const dxp = p.x - e.x;
    const dyp = p.y - e.y;
    const d = Math.hypot(dxp, dyp) || 1;
    const ux = dxp / d;
    const uy = dyp / d;
    // facing smoothly toward player
    e.facing += angleDiff(Math.atan2(dyp, dxp), e.facing) * Math.min(1, dt * 8);

    let speed = e.speed * diff.speedMult * (e.buffTimer > 0 ? 1.28 : 1) * (e.slowTimer > 0 ? e.slowFactor : 1);
    let dirX = 0;
    let dirY = 0;
    let allowMove = !stunned;

    // periodic line-of-sight check
    e.losTimer -= dt;
    if (e.losTimer <= 0) {
      e.losTimer = 0.22 + ((e.id * 37) % 10) * 0.012;
      e.hasLos = dist(e.x, e.y, p.x, p.y) < (e.kind === 'turret' || e.kind === 'hunter' ? 820 : 520) && game.flow.hasLOS(e.x, e.y, p.x, p.y, 12);
    }

    const flowDir = () => {
      if (e.hasLos) return { x: ux, y: uy };
      return game.flow.direction(e.x, e.y, ux, uy);
    };

    if (e.kind === 'spitter') {
      // Ranged behaviour: hold distance, strafe, lob acid
      if (d > 350) {
        const f = flowDir(); dirX = f.x; dirY = f.y;
      } else if (d < 240) {
        const f = flowDir(); dirX = -f.x; dirY = -f.y;
      } else {
        // strafe around player
        dirX = -uy * e.strafeDir;
        dirY = ux * e.strafeDir;
        if (game.flow.isBlocked(e.x + dirX * 40, e.y + dirY * 40)) {
          e.strafeDir *= -1;
          dirX *= -1; dirY *= -1;
        }
      }
      if (e.spitWindup > 0) {
        allowMove = false;
        e.spitWindup -= dt;
        if (e.spitWindup <= 0) {
          e.spitTimer = rand(2.3, 3.3) / (1 + diff.tier * 0.035);
          const lead = 0.18;
          const speed = 300 + diff.tier * 8;
          enemyProjectile(game, e.x + ux * e.radius, e.y + uy * e.radius, p.x + p.vx * lead, p.y + p.vy * lead, speed, e.damage * diff.dmgMult, 'acid', '#b4ff5a');
          game.audio.playAt('throw', e.x - p.x);
          game.spawnBurst(e.x + ux * 20, e.y + uy * 20, 5, '#b4ff5a', 90, 0.35, 'acid');
        }
      } else {
        e.spitTimer -= dt;
        if (e.spitTimer <= 0 && d < 450 && e.hasLos && dist(e.x, e.y, p.x, p.y) < 470) {
          e.spitWindup = 0.62;
        } else if (e.spitTimer <= -2.5) {
          // couldn't get LOS: approach
          const f = flowDir(); dirX = f.x; dirY = f.y; e.spitTimer = rand(0.6, 1.0);
        }
      }
      if (d < e.radius + p.radius + 4 && e.attackTimer <= 0) {
        e.attackTimer = 1.1; e.attackAnim = 1;
        game.damagePlayer(e.damage * 0.6 * diff.dmgMult, e.x, e.y, 'spitter');
      }
    } else if (e.kind === 'brute') {
      if (e.slamWindup > 0) {
        e.slamWindup -= dt;
        allowMove = false;
        if (e.slamWindup <= 0) {
          game.audio.play('boss_slam', 0.7);
          game.spawnShockwave(e.slamX, e.slamY, 30, 150, 0.5, '#ff9d5c', 4);
          game.spawnBurst(e.slamX, e.slamY, 18, '#8a7a6a', 260, 0.6, 'dust');
          game.addShake(7);
        }
      } else {
        e.slamTimer -= dt;
        if (e.slamTimer <= 0 && d < 185 && d > 45) {
          e.slamTimer = rand(3.6, 4.8);
          e.slamWindup = 0.8;
          e.slamX = p.x + p.vx * 0.2;
          e.slamY = p.y + p.vy * 0.2;
          e.slamRadius = 108;
          game.addTelegraph('circle', e.slamX, e.slamY, 108, 0.8, e.damage * 1.15 * diff.dmgMult, '#ff9447', 'brute');
        }
        const f = flowDir(); dirX = f.x; dirY = f.y;
      }
      if (!stunned && d < e.radius + p.radius + 10 && e.attackTimer <= 0 && e.slamWindup <= 0) {
        e.attackTimer = e.attackCooldown; e.attackAnim = 1;
        game.damagePlayer(e.damage * diff.dmgMult, e.x, e.y, 'brute');
        game.addShake(5);
      }
    } else if (e.kind === 'screamer') {
      if (e.screamWindup > 0) {
        allowMove = false;
        e.screamWindup -= dt;
        if (e.screamWindup <= 0) {
          e.screamTimer = rand(8.5, 11);
          game.audio.playAt('scream', e.x - p.x);
          game.spawnShockwave(e.x, e.y, 30, 420, 0.8, '#c77bff', 4);
          let buffed = 0;
          for (const o of game.enemies) {
            if (o.dead || o === e) continue;
            if (dist(o.x, o.y, e.x, e.y) < 390) { o.buffTimer = 5.5; buffed++; }
          }
          const count = 2 + (Math.random() < 0.5 + diff.tier * 0.05 ? 1 : 0);
          for (let k = 0; k < count; k++) {
            const a = rand(0, TAU);
            spawnAdd(game, Math.random() < 0.55 ? 'walker' : 'runner', e.x + Math.cos(a) * rand(55, 105), e.y + Math.sin(a) * rand(55, 105));
          }
          if (buffed > 0) game.addFloat(e.x, e.y - 36, 'FRENZY', '#d59bff', 13);
        }
      } else {
        const f = flowDir(); dirX = f.x; dirY = f.y;
        e.screamTimer -= dt;
        if (e.screamTimer <= 0 && d < 520) e.screamWindup = 0.9;
        else if (e.screamTimer <= -1) e.screamTimer = rand(1, 2);
      }
      if (!stunned && d < e.radius + p.radius + 4 && e.attackTimer <= 0) {
        e.attackTimer = e.attackCooldown; e.attackAnim = 1;
        game.damagePlayer(e.damage * diff.dmgMult, e.x, e.y, 'screamer');
      }
    } else if (e.kind === 'elite') {
      // Elite abilities
      if (e.shieldTimer > 0) {
        e.shieldTimer -= dt;
        if (e.shieldTimer <= 0) e.shield = 0;
      }
      if (e.eliteVariant === 'blinker') {
        if (e.abilityTimer <= 0 && !stunned) {
          e.abilityTimer = rand(4.6, 6.2);
          // teleport to a ring around the player, 170px away
          for (let tries = 0; tries < 10; tries++) {
            const a = rand(0, TAU);
            const nx = p.x + Math.cos(a) * 175;
            const ny = p.y + Math.sin(a) * 175;
            if (nx < 60 || ny < 60 || nx > game.world.w - 60 || ny > game.world.h - 60) continue;
            if (pointBlocked(nx, ny, e.radius + 8, game.world.colliders, false)) continue;
            game.spawnPortalFx(e.x, e.y, '#ffcf5a');
            e.x = nx; e.y = ny;
            game.spawnPortalFx(nx, ny, '#ffcf5a');
            game.audio.playAt('portal', e.x - p.x, 0.9);
            break;
          }
        }
      } else if (e.eliteVariant === 'aegis') {
        if (e.abilityTimer <= 0) {
          e.abilityTimer = 6.5;
          alertEliteAbility(game, e);
        }
      } else if (e.eliteVariant === 'charger') {
        if (e.chargeWindup > 0) {
          allowMove = false;
          e.chargeWindup -= dt;
          if (e.chargeWindup <= 0) {
            e.chargeTimer = 0.42; e.chargeHit = false;
            e.chargeVx = ux * 560; e.chargeVy = uy * 560;
            game.audio.playAt('scream', e.x - p.x, 0.5);
          }
        } else if (e.chargeTimer > 0) {
          allowMove = false;
          e.chargeTimer -= dt;
          const res = resolveCircle(e.x + e.chargeVx * dt, e.y + e.chargeVy * dt, e.radius, game.world.colliders);
          e.x = clamp(res.x, 40, game.world.w - 40); e.y = clamp(res.y, 40, game.world.h - 40);
          if (!e.chargeHit && dist(e.x, e.y, p.x, p.y) < e.radius + p.radius + 8) {
            e.chargeHit = true;
            game.damagePlayer(e.damage * 1.15 * diff.dmgMult, e.x, e.y, 'elite');
            e.knockVx -= e.chargeVx * 0.25; e.knockVy -= e.chargeVy * 0.25;
          }
          if (res.hit) e.chargeTimer = 0;
        } else {
          if (e.abilityTimer <= 0 && d < 360) {
            e.abilityTimer = rand(4.2, 5.4); e.chargeWindup = 0.62;
            game.addTelegraph('line', e.x, e.y, 0.62, 0.62, e.damage * 1.15 * diff.dmgMult, '#ffcf5a', 'boss', { x2: e.x + ux * 420, y2: e.y + uy * 420, width: 44 });
          } else {
            const f = flowDir(); dirX = f.x; dirY = f.y;
          }
        }
      }
      if (!stunned && e.chargeTimer <= 0 && d < e.radius + p.radius + 8 && e.attackTimer <= 0) {
        e.attackTimer = e.attackCooldown; e.attackAnim = 1;
        game.damagePlayer(e.damage * diff.dmgMult, e.x, e.y, 'elite');
      }
    } else if (e.kind === 'hunter') {
      // Elite Hunter: fast pursuit, suppressive orb shots and a brutal melee slash.
      const f = flowDir();
      dirX = f.x; dirY = f.y;
      e.spitTimer -= dt;
      if (d < 660 && d > 90 && e.hasLos && e.spitTimer <= 0) {
        e.spitTimer = rand(1.3, 1.9) / (1 + diff.tier * 0.03);
        e.attackAnim = 1;
        enemyProjectile(game, e.x + ux * e.radius, e.y + uy * e.radius, p.x + p.vx * 0.2, p.y + p.vy * 0.2, 560 + diff.tier * 12, e.damage * 0.8 * diff.dmgMult, 'orb', '#ff5a5a');
        game.audio.playAt('shock', e.x - p.x, 0.45);
        game.spawnBurst(e.x + ux * e.radius, e.y + uy * e.radius, 5, '#ff6a6a', 120, 0.3, 'spark');
      }
      if (!stunned && d < e.radius + p.radius + 10 && e.attackTimer <= 0) {
        e.attackTimer = e.attackCooldown; e.attackAnim = 1;
        game.damagePlayer(e.damage * diff.dmgMult, e.x, e.y, 'hunter');
      }
    } else if (e.kind === 'turret') {
      // Sentry Turret: rooted in place, fires long-range shells at the survivor.
      allowMove = false;
      dirX = 0; dirY = 0;
      e.spitTimer -= dt;
      if (d < 820 && e.hasLos && e.spitTimer <= 0) {
        e.spitTimer = Math.max(0.42, 1.1 - diff.tier * 0.05);
        e.attackAnim = 1;
        enemyProjectile(game, e.x + ux * e.radius, e.y + uy * e.radius, p.x + p.vx * 0.25, p.y + p.vy * 0.25, 620 + diff.tier * 16, e.damage * diff.dmgMult, 'shard', '#ff8a3d');
        game.audio.playAt('shock', e.x - p.x, 0.35);
        game.spawnBurst(e.x + ux * e.radius, e.y + uy * e.radius, 4, '#ffb15a', 120, 0.25, 'spark');
      }
    } else if (e.kind === 'runner') {
      const f = flowDir();
      // zig-zag burst to be harder to hit
      const zz = Math.sin(e.anim * 4.2 + e.id) * 0.32;
      dirX = f.x - f.y * zz * 0.6;
      dirY = f.y + f.x * zz * 0.6;
      if (!stunned && d < e.radius + p.radius + 8 && e.attackTimer <= 0) {
        e.attackTimer = e.attackCooldown; e.attackAnim = 1;
        game.damagePlayer(e.damage * diff.dmgMult, e.x, e.y, 'runner');
      }
    } else {
      // Walker
      const f = flowDir();
      dirX = f.x; dirY = f.y;
      if (!stunned && d < e.radius + p.radius + 6 && e.attackTimer <= 0) {
        e.attackTimer = e.attackCooldown; e.attackAnim = 1;
        game.damagePlayer(e.damage * diff.dmgMult, e.x, e.y, 'walker');
      }
    }

    if (allowMove) {
      const len = Math.hypot(dirX, dirY) || 1;
      const speedNow = speed * (e.slamWindup > 0 || e.screamWindup > 0 || e.spitWindup > 0 || e.chargeWindup > 0 ? 0 : 1);
      const sx = sepX[i];
      const sy = sepY[i];
      let mvx = (dirX / len) * speedNow + sx;
      let mvy = (dirY / len) * speedNow + sy;
      // knockback impulse
      mvx += e.knockVx;
      mvy += e.knockVy;
      const res = resolveCircle(e.x + mvx * dt, e.y + mvy * dt, e.radius, game.world.colliders);
      e.x = clamp(res.x, 30, game.world.w - 30);
      e.y = clamp(res.y, 30, game.world.h - 30);
      e.vx = mvx; e.vy = mvy;
    }
    // knockback decay even while stunned
    e.knockVx *= Math.exp(-7.5 * dt);
    e.knockVy *= Math.exp(-7.5 * dt);
    if (stunned) {
      const res = resolveCircle(e.x + e.knockVx * dt, e.y + e.knockVy * dt, e.radius, game.world.colliders);
      e.x = clamp(res.x, 30, game.world.w - 30);
      e.y = clamp(res.y, 30, game.world.h - 30);
    }

    // Keep bodies from overlapping the player's circle
    const ddx = e.x - p.x;
    const ddy = e.y - p.y;
    const dd = Math.hypot(ddx, ddy);
    const minD = e.radius + p.radius - 5;
    if (dd < minD && dd > 0.001) {
      const push = (minD - dd) * 0.55;
      const rx = resolveCircle(e.x + (ddx / dd) * push, e.y + (ddy / dd) * push, e.radius, game.world.colliders);
      e.x = clamp(rx.x, 30, game.world.w - 30);
      e.y = clamp(rx.y, 30, game.world.h - 30);
    }
  }

  // Remove dead enemies (bosses handle their own removal flags)
  if (game.enemies.some((e) => e.dead)) game.enemies = game.enemies.filter((e) => !e.dead);
};

export const nearestEnemy = (
  enemies: Enemy[], x: number, y: number, range: number, options: { exclude?: Set<number>; preferNotEgg?: boolean } = {},
): Enemy | null => {
  let best: Enemy | null = null;
  let bestScore = Infinity;
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.boss?.invulnerable) continue;
    if (options.exclude?.has(e.id)) continue;
    const d = dist(x, y, e.x, e.y) - e.radius * 0.45;
    if (d > range + e.radius * 0.55) continue;
    let score = d;
    if (options.preferNotEgg && e.kind === 'egg') score *= 1.45;
    if (e.spawnGrace > 0.25) score *= 1.05;
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
};

// ─────────────────────────── DRAWING ───────────────────────────

const drawHealthBar = (ctx: CanvasRenderingContext2D, e: Enemy, time: number) => {
  if (e.kind === 'egg' || e.boss) return;
  const w = e.kind === 'brute' ? 54 : e.kind === 'elite' ? 46 : 28;
  const y = e.y - e.radius - 16;
  const pct = clamp(e.hp / e.maxHp, 0, 1);
  if (pct >= 0.999 && e.kind !== 'elite') return;
  ctx.fillStyle = 'rgba(6,9,13,0.8)';
  ctx.fillRect(e.x - w / 2 - 1, y - 1, w + 2, 6);
  ctx.fillStyle = e.kind === 'elite' ? '#ffc94a' : e.kind === 'brute' ? '#ff9d5c' : pct > 0.5 ? '#7ed37a' : '#ff6b5c';
  ctx.fillRect(e.x - w / 2, y, w * pct, 4);
  if (e.shield > 0) {
    ctx.fillStyle = 'rgba(255,214,90,0.9)';
    ctx.fillRect(e.x - w / 2, y - 5, w * clamp(e.shield / Math.max(1, e.shieldMax), 0, 1), 3);
  }
  if (e.kind === 'elite') {
    ctx.font = '700 9px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe1a1';
    ctx.fillText(`ELITE · ${e.eliteVariant?.toUpperCase() ?? ''}`, e.x, y - 8);
  }
};

const drawWalker = (ctx: CanvasRenderingContext2D, e: Enemy, t: number, glow = 1) => {
  const sway = Math.sin(e.anim * 3.4 + e.id) * 0.09;
  const lunge = e.attackAnim * 6;
  ctx.rotate(e.facing + sway);
  const armSwing = Math.sin(e.anim * 3.4 + e.id) * 5;
  // legs shuffle: shaded trousers with scuffed boots
  const legS = Math.sin(e.anim * 3.4 + e.id) * 4;
  const pant = ctx.createLinearGradient(-16, 0, 4, 0);
  pant.addColorStop(0, '#3a4046'); pant.addColorStop(1, '#1a1e23');
  for (const s of [-1, 1]) {
    ctx.fillStyle = pant;
    ctx.beginPath(); ctx.ellipse(-8 + legS * s, 8 * s, 8.6, 5.6, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = '#12161a';
    ctx.beginPath(); ctx.ellipse(-2 + legS * s, 8.4 * s, 5.2, 3.7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(150,170,190,0.18)';
    ctx.beginPath(); ctx.ellipse(-3 + legS * s, 7.4 * s, 2.4, 1.3, 0, 0, TAU); ctx.fill();
  }
  // reaching arms: dark outline pass then lit skin pass
  for (const s of [-1, 1]) {
    const swing = s === -1 ? armSwing : -armSwing;
    const ey = s === -1 ? -4 + armSwing * 0.4 : 5 - armSwing * 0.4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2f4229'; ctx.lineWidth = 7.6;
    ctx.beginPath(); ctx.moveTo(5, 12 * s); ctx.lineTo(22 + swing + lunge, 10 * s); ctx.lineTo(30 + lunge, ey); ctx.stroke();
    ctx.strokeStyle = s === -1 ? '#7c9a62' : '#96b47a'; ctx.lineWidth = 5.4;
    ctx.beginPath(); ctx.moveTo(5, 12 * s); ctx.lineTo(21 + swing + lunge, 10 * s); ctx.lineTo(29 + lunge, ey); ctx.stroke();
    ctx.strokeStyle = 'rgba(30,42,26,0.55)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(11, 11 * s); ctx.lineTo(13, 8.6 * s); ctx.stroke();
    // hand + dirty claws
    const hx = 30 + lunge, hy = ey;
    ctx.fillStyle = '#bccb9e';
    ctx.beginPath(); ctx.arc(hx, hy, 3.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#1c130d'; ctx.lineWidth = 1.2;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(hx + 2, hy + i * 1.9); ctx.lineTo(hx + 6.8, hy + i * 2.3); ctx.stroke(); }
  }
  ctx.lineCap = 'butt';
  // torso: torn shirt with gradient shading
  const shirt = ctx.createRadialGradient(-4, -3, 2, 0, 0, 18);
  shirt.addColorStop(0, '#90947a'); shirt.addColorStop(0.55, '#63664f'); shirt.addColorStop(1, '#30332a');
  ctx.fillStyle = shirt;
  ctx.beginPath(); ctx.ellipse(-1, 0, 15.5, 14.5, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#22251e'; ctx.lineWidth = 1.8; ctx.stroke();
  // torn open flank with dried blood
  ctx.fillStyle = '#966b4f';
  ctx.beginPath(); ctx.ellipse(-3, 4, 9.4, 7, 0.25, 0, TAU); ctx.fill();
  ctx.fillStyle = '#6f1f24';
  ctx.beginPath(); ctx.ellipse(0, 6, 4.6, 3, 0.3, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(185,75,75,0.6)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(2, 5); ctx.lineTo(7, 9); ctx.moveTo(-1, 8); ctx.lineTo(-4, 12); ctx.stroke();
  // torn cloth bites
  ctx.fillStyle = '#262a24';
  ctx.beginPath(); ctx.arc(-9, -6 + Math.sin(e.id) * 3, 3.4, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(-12, 5, 2.6, 0, TAU); ctx.fill();
  // cool rim highlight from the survivor's light
  ctx.strokeStyle = 'rgba(200,225,185,0.32)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(-1, 0, 12.5, Math.PI * 1.05, Math.PI * 1.5); ctx.stroke();
  // head with radial shading
  const hdx = 9 + lunge * 0.3;
  const head = ctx.createRadialGradient(hdx + 2.5, -3, 1.5, hdx, 0, 10.5);
  head.addColorStop(0, '#c8dfa6'); head.addColorStop(0.6, '#8eab72'); head.addColorStop(1, '#4f6840');
  ctx.fillStyle = head;
  ctx.beginPath(); ctx.arc(hdx, 0, 9.4, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#253420'; ctx.lineWidth = 2; ctx.stroke();
  // matted hair patch
  ctx.fillStyle = '#2c3528';
  ctx.beginPath(); ctx.arc(hdx - 3, -1.5, 6.6, Math.PI * 0.62, Math.PI * 1.6); ctx.fill();
  // sunken brows
  ctx.strokeStyle = 'rgba(20,28,18,0.6)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(hdx + 3, -6); ctx.lineTo(hdx + 7.4, -3.6); ctx.moveTo(hdx + 3, 6); ctx.lineTo(hdx + 7.4, 3.6); ctx.stroke();
  // fever-bright eyes
  ctx.save();
  if (glow > 0) { ctx.shadowColor = '#ffd27a'; ctx.shadowBlur = 6 * glow; }
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(hdx + 5, -3.4, 1.8, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(hdx + 5, 3.4, 1.8, 0, TAU); ctx.fill();
  ctx.restore();
  // torn jaw with teeth
  ctx.strokeStyle = '#3c1f1f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(hdx + 7, -2); ctx.lineTo(hdx + 8.6, 2); ctx.stroke();
  ctx.fillStyle = '#e8e2c8';
  ctx.fillRect(hdx + 6.6, -1.6, 1.6, 1.2); ctx.fillRect(hdx + 6.6, 1, 1.6, 1.2);
};

const drawRunner = (ctx: CanvasRenderingContext2D, e: Enemy, t: number, glow = 1) => {
  const runCyc = e.anim * 9 + e.id;
  const lunge = e.attackAnim * 8;
  ctx.rotate(e.facing);
  const stride = Math.sin(runCyc) * 10;
  const skin = ctx.createLinearGradient(-20, -14, 4, 14);
  skin.addColorStop(0, '#e2e4f0'); skin.addColorStop(0.55, '#b9bbc9'); skin.addColorStop(1, '#6f7288');
  // long sprinting legs: dark outline pass then lit skin pass
  for (const s of [-1, 1]) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#34364a'; ctx.lineWidth = 7.8;
    ctx.beginPath(); ctx.moveTo(-6, 6 * s); ctx.lineTo(-10 - stride * s, 12 * s); ctx.lineTo(-18 - stride * s, 8 * s); ctx.stroke();
    ctx.strokeStyle = skin; ctx.lineWidth = 5.4;
    ctx.beginPath(); ctx.moveTo(-6, 6 * s); ctx.lineTo(-10 - stride * s, 12 * s); ctx.lineTo(-17 - stride * s, 8 * s); ctx.stroke();
    ctx.fillStyle = '#21222d';
    ctx.beginPath(); ctx.ellipse(-19 - stride * s, 8 * s, 4, 2.6, 0, 0, TAU); ctx.fill();
  }
  // arms swept back then slashing forward
  for (const s of [-1, 1]) {
    ctx.strokeStyle = '#3d3f54'; ctx.lineWidth = 7.4;
    ctx.beginPath(); ctx.moveTo(2, 10 * s); ctx.lineTo(12, (19 + Math.sin(runCyc) * 4) * s); ctx.lineTo(25 + lunge, 13 * s); ctx.stroke();
    ctx.strokeStyle = skin; ctx.lineWidth = 5.2;
    ctx.beginPath(); ctx.moveTo(2, 10 * s); ctx.lineTo(12, (19 + Math.sin(runCyc) * 4) * s); ctx.lineTo(24 + lunge, 13 * s); ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // claws, slightly bloodied
  ctx.strokeStyle = '#f4e9df'; ctx.lineWidth = 2.2;
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(24 + lunge, 13 * s); ctx.lineTo(32 + lunge, 10.4 * s); ctx.moveTo(24 + lunge, 13 * s); ctx.lineTo(31 + lunge, 16 * s); ctx.moveTo(25 + lunge, 12.4 * s); ctx.lineTo(33 + lunge, 13.4 * s); ctx.stroke();
  }
  // torso: red tank top with radial shading
  const top = ctx.createRadialGradient(-2, -3, 2, 0, 0, 17);
  top.addColorStop(0, '#d4564c'); top.addColorStop(0.55, '#a63232'); top.addColorStop(1, '#5a1717');
  ctx.fillStyle = top;
  ctx.beginPath(); ctx.ellipse(0, 0, 15.5, 11, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#370d0d'; ctx.lineWidth = 2; ctx.stroke();
  // rib rip across the tank top + rim light
  ctx.strokeStyle = '#e08a86'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(3, -5); ctx.lineTo(8, 0); ctx.lineTo(3, 5); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,200,190,0.4)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(-8, -4.5); ctx.lineTo(6, -5.5); ctx.stroke();
  // exposed vertebrae along the spine
  ctx.fillStyle = '#c2b2b4';
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-11 + i * 3.6, 0, 2.1, 0, TAU); ctx.fill(); }
  ctx.strokeStyle = '#574850'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-13.5, 0); ctx.lineTo(-2, 0); ctx.stroke();
  // neck + head
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#4b4d63'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(17, 0); ctx.stroke();
  ctx.strokeStyle = '#c6c7d6'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(17, 0); ctx.stroke();
  ctx.lineCap = 'butt';
  const hdx = 20 + lunge * 0.4;
  const head = ctx.createRadialGradient(hdx + 2, -3, 1.5, hdx, 0, 11);
  head.addColorStop(0, '#f4f5fc'); head.addColorStop(0.6, '#cfd0dd'); head.addColorStop(1, '#797b93');
  ctx.fillStyle = head;
  ctx.beginPath(); ctx.ellipse(hdx, 0, 9.6, 8.2, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#36384c'; ctx.lineWidth = 2; ctx.stroke();
  // gaping bloodied mouth
  ctx.fillStyle = '#4a1620';
  ctx.beginPath(); ctx.ellipse(hdx + 5.6, 0, 3.8, 4.8, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(175,42,48,0.8)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(hdx + 3, 3); ctx.lineTo(hdx + 1, 7); ctx.moveTo(hdx + 2.4, -3.4); ctx.lineTo(hdx, -6.6); ctx.stroke();
  // eyes with angry glow
  ctx.save();
  if (glow > 0) { ctx.shadowColor = '#ff5a5a'; ctx.shadowBlur = 7 * glow; }
  ctx.fillStyle = '#ff9a9a';
  ctx.beginPath(); ctx.arc(hdx + 2, -4.2, 2.1, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(hdx + 2, 4.2, 2.1, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(28,28,44,0.6)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(hdx - 1, -7); ctx.lineTo(hdx + 4, -5.6); ctx.moveTo(hdx - 1, 7); ctx.lineTo(hdx + 4, 5.6); ctx.stroke();
};

const drawSpitter = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const puff = 1 + Math.sin(e.anim * 2.6 + e.id) * 0.035;
  const wind = e.spitWindup > 0 ? 1 - e.spitWindup / 0.62 : 0;
  ctx.rotate(e.facing);
  // short legs
  ctx.fillStyle = '#4f5a3a';
  ctx.beginPath(); ctx.ellipse(-9, -10, 8, 6, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-9, 10, 8, 6, 0, 0, TAU); ctx.fill();
  // bloated body
  ctx.save();
  ctx.scale(puff, puff);
  const g = ctx.createRadialGradient(-2, -4, 3, 0, 0, 26);
  g.addColorStop(0, '#b0d377'); g.addColorStop(0.6, '#7f9b52'); g.addColorStop(1, '#485a32');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(-1, 0, 24, 21, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#33421f'; ctx.lineWidth = 2.2; ctx.stroke();
  // glowing sacs
  const sacs: [number, number, number][] = [[-10, -11, 7.5], [-13, 8, 8.5], [-3, 14, 6], [4, -13, 5.5]];
  for (const [sx, sy, sr] of sacs) {
    const pulse = 0.7 + 0.3 * Math.sin(e.anim * 3 + sx);
    ctx.fillStyle = rgba(mixHex('#ff6ee0', '#d6ff75', wind * 0.5), 0.82);
    ctx.beginPath(); ctx.arc(sx, sy, sr * (0.9 + wind * 0.25), 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,255,0.4)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,${0.25 + pulse * 0.2})`;
    ctx.beginPath(); ctx.arc(sx - sr * 0.25, sy - sr * 0.25, sr * 0.25, 0, TAU); ctx.fill();
  }
  ctx.restore();
  // arms hanging
  ctx.strokeStyle = '#718a4b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(6, -16); ctx.lineTo(17, -20); ctx.lineTo(24, -15 + Math.sin(e.anim * 3) * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6, 16); ctx.lineTo(17, 20); ctx.lineTo(24, 15 - Math.sin(e.anim * 3) * 2); ctx.stroke();
  ctx.lineCap = 'butt';
  // oversized jaw / head
  ctx.fillStyle = '#8ba85d';
  ctx.beginPath(); ctx.ellipse(17, 0, 14, 12, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3e4c27'; ctx.lineWidth = 2; ctx.stroke();
  // gaping mouth
  ctx.fillStyle = '#281b24';
  const open = 5 + wind * 6;
  ctx.beginPath(); ctx.ellipse(25, 0, 5.5 + wind * 2.5, open, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(180,255,90,0.85)';
  ctx.beginPath(); ctx.ellipse(26 + wind * 2, 0, 2.5 + wind * 2, open * 0.55, 0, 0, TAU); ctx.fill();
  // tiny eyes
  ctx.fillStyle = '#fff0a2';
  ctx.beginPath(); ctx.arc(15, -7, 2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(15, 7, 2, 0, TAU); ctx.fill();
  // acid drip
  ctx.fillStyle = 'rgba(180,255,90,0.7)';
  ctx.beginPath(); ctx.arc(28, 7, 2.2, 0, TAU); ctx.fill();
};

const drawBrute = (ctx: CanvasRenderingContext2D, e: Enemy, t: number, glow = 1) => {
  const slam = e.slamWindup > 0 ? Math.sin((1 - e.slamWindup / 0.8) * Math.PI) : 0;
  const armRaise = slam * 10;
  ctx.rotate(e.facing);
  // legs
  ctx.fillStyle = '#2d3438';
  ctx.beginPath(); ctx.ellipse(-14, -18, 15, 11, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-14, 18, 15, 11, 0, 0, TAU); ctx.fill();
  // huge arms / fists
  ctx.fillStyle = '#4f6c65';
  ctx.strokeStyle = '#22302f'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(24 - armRaise, -28, 16, 13, 0.25, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(24 - armRaise, 28, 16, 13, -0.25, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#3d5651';
  ctx.beginPath(); ctx.ellipse(6, -26, 15, 12, 0.1, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(6, 26, 15, 12, -0.1, 0, TAU); ctx.fill();
  // shoulder armor plates
  ctx.fillStyle = '#35424c';
  ctx.beginPath(); ctx.ellipse(0, -24, 18, 13, 0, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, 24, 18, 13, 0, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#586a77';
  ctx.beginPath(); ctx.ellipse(-2, -27, 11, 5, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-2, 27, 11, 5, 0, 0, TAU); ctx.fill();
  // torso
  const g = ctx.createRadialGradient(0, -6, 4, 0, 0, 34);
  g.addColorStop(0, '#6f9088'); g.addColorStop(0.6, '#48625f'); g.addColorStop(1, '#293939');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, 28, 26, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#1d282a'; ctx.lineWidth = 3; ctx.stroke();
  // chest armor
  ctx.fillStyle = '#303c46';
  ctx.beginPath(); ctx.moveTo(10, -17); ctx.lineTo(25, -9); ctx.lineTo(25, 9); ctx.lineTo(10, 17); ctx.lineTo(4, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#667886'; ctx.lineWidth = 2; ctx.stroke();
  // glowing cracks
  ctx.save();
  if (glow > 0) { ctx.shadowColor = '#ff9d4f'; ctx.shadowBlur = 8 * glow; }
  ctx.strokeStyle = '#ffbe7a'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-4, -12); ctx.lineTo(2, -4); ctx.lineTo(-2, 3); ctx.lineTo(5, 11); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-16, 6); ctx.lineTo(-9, 1); ctx.stroke();
  ctx.restore();
  // head / helmet
  ctx.fillStyle = '#4e6d64';
  ctx.beginPath(); ctx.ellipse(20, 0, 11, 11, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#1d282a'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#28343a';
  ctx.beginPath(); ctx.arc(19, 0, 11, Math.PI * 0.55, Math.PI * 1.45); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffb066';
  ctx.beginPath(); ctx.arc(25, -4, 2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(25, 4, 2, 0, TAU); ctx.fill();
};

const drawScreamer = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const wind = e.screamWindup > 0 ? 1 - e.screamWindup / 0.9 : 0;
  const shake = wind > 0 ? Math.sin(t * 70) * 1.6 : 0;
  ctx.rotate(e.facing);
  ctx.translate(shake, 0);
  // thin legs
  ctx.strokeStyle = '#6f6d96'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  const sway = Math.sin(e.anim * 4) * 4;
  ctx.beginPath(); ctx.moveTo(-7, -6); ctx.lineTo(-13 + sway, -10); ctx.lineTo(-8, -17); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-7, 6); ctx.lineTo(-13 - sway, 10); ctx.lineTo(-8, 17); ctx.stroke();
  // torso gaunt
  ctx.fillStyle = '#8b88b8';
  ctx.beginPath(); ctx.ellipse(-2, 0, 11, 9, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#363453'; ctx.lineWidth = 2; ctx.stroke();
  // ribs
  ctx.strokeStyle = 'rgba(45,43,75,0.7)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-8 + i * 4, -5); ctx.quadraticCurveTo(-6 + i * 4, 0, -8 + i * 4, 5); ctx.stroke(); }
  // long arms to cheeks
  ctx.strokeStyle = '#a5a2d2'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(9, -20); ctx.lineTo(18, -12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2, 8); ctx.lineTo(9, 20); ctx.lineTo(18, 12); ctx.stroke();
  ctx.lineCap = 'butt';
  // oversized head
  if (wind > 0) {
    ctx.fillStyle = `rgba(199,123,255,${0.16 + wind * 0.2})`;
    ctx.beginPath(); ctx.arc(12, 0, 22 + wind * 8, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#c3c0e8';
  ctx.beginPath(); ctx.ellipse(12, 0, 14, 13, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3b3960'; ctx.lineWidth = 2.2; ctx.stroke();
  // gaping scream mouth
  const open = 5.5 + wind * 6;
  ctx.fillStyle = '#1a1126';
  ctx.beginPath(); ctx.ellipse(19, 0, 6 + wind * 2, open, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ece8ff'; ctx.lineWidth = 1.5;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(15 + wind, i * 2.2); ctx.lineTo(19 + wind, i * 2.4); ctx.stroke(); }
  // hollow eyes
  ctx.fillStyle = '#2a1b3e';
  ctx.beginPath(); ctx.ellipse(13, -7, 3.2, 2.2, 0.3, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(13, 7, 3.2, 2.2, -0.3, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e2b4ff';
  ctx.beginPath(); ctx.arc(13.5, -7, 1, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(13.5, 7, 1, 0, TAU); ctx.fill();
  if (wind > 0) {
    ctx.strokeStyle = `rgba(199,123,255,${0.3 + wind * 0.45})`; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(18, 0, 18 + i * 9 + wind * 12, -0.6, 0.6); ctx.stroke(); }
  }
};

const drawElite = (ctx: CanvasRenderingContext2D, e: Enemy, t: number, glow = 1) => {
  const v = e.eliteVariant;
  const aura = v === 'aegis' ? '#ffd460' : v === 'blinker' ? '#ffb35c' : '#ff8a4a';
  ctx.rotate(e.facing);
  // hazard aura floor ring
  ctx.save();
  ctx.rotate(-e.facing);
  ctx.strokeStyle = rgba(aura, 0.35 + 0.2 * Math.sin(t * 4 + e.id));
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 32 + Math.sin(t * 3 + e.id) * 2, 0, TAU); ctx.stroke();
  ctx.setLineDash([4, 8]);
  ctx.beginPath(); ctx.arc(0, 0, 38, t * 0.6, t * 0.6 + TAU); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // legs
  ctx.fillStyle = '#161c24';
  ctx.beginPath(); ctx.ellipse(-10, -9, 10, 6, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-10, 9, 10, 6, 0, 0, TAU); ctx.fill();
  // armored torso
  const g = ctx.createLinearGradient(-16, -16, 18, 16);
  g.addColorStop(0, '#455263'); g.addColorStop(0.45, '#28323e'); g.addColorStop(1, '#141a22');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-19, -14); ctx.lineTo(2, -20); ctx.lineTo(20, -11); ctx.lineTo(23, 0); ctx.lineTo(20, 11); ctx.lineTo(2, 20); ctx.lineTo(-19, 14); ctx.lineTo(-23, 0); ctx.closePath();
  ctx.fill(); ctx.strokeStyle = '#0c1117'; ctx.lineWidth = 2.5; ctx.stroke();
  // shoulder spikes
  ctx.fillStyle = '#3f4c5a';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(-2, 17 * s); ctx.lineTo(-12, 29 * s); ctx.lineTo(4, 23 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // armor plates & gold trim
  ctx.strokeStyle = rgba(aura, 0.85); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-12, -11); ctx.lineTo(5, -14); ctx.lineTo(15, -6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-12, 11); ctx.lineTo(5, 14); ctx.lineTo(15, 6); ctx.stroke();
  // chest core
  ctx.fillStyle = rgba(aura, 0.22 + 0.08 * Math.sin(t * 5));
  ctx.beginPath(); ctx.arc(7, 0, 11, 0, TAU); ctx.fill();
  ctx.save();
  if (glow > 0) { ctx.shadowColor = aura; ctx.shadowBlur = 10 * glow; }
  ctx.fillStyle = mixHex(aura, '#ffffff', 0.3);
  ctx.beginPath(); ctx.arc(7, 0, 5.2, 0, TAU); ctx.fill();
  ctx.restore();
  // arms and weapon-ish claws
  ctx.strokeStyle = '#313d4b'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  const sw = Math.sin(e.anim * 5 + e.id) * 3;
  ctx.beginPath(); ctx.moveTo(4, -17); ctx.lineTo(19 + sw, -18); ctx.lineTo(28 + sw, -9); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, 17); ctx.lineTo(19 - sw, 18); ctx.lineTo(28 - sw, 9); ctx.stroke();
  ctx.strokeStyle = '#cfd9e2'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(28 + sw, -9); ctx.lineTo(36 + sw, -6); ctx.moveTo(28 - sw, 9); ctx.lineTo(36 - sw, 6); ctx.stroke();
  ctx.lineCap = 'butt';
  // helmet
  ctx.fillStyle = '#2c3845';
  ctx.beginPath(); ctx.ellipse(14, 0, 11, 10.5, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0e141b'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = aura;
  ctx.fillRect(20, -6.5, 5, 4); ctx.fillRect(20, 2.5, 5, 4);
  // blinker glow mark
  if (v === 'blinker') {
    ctx.strokeStyle = 'rgba(255,200,120,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-6, 0, 12 + Math.sin(t * 6) * 2, 0, TAU); ctx.stroke();
  }
  // Aegis shield bubble
  if (e.shield > 0) {
    ctx.save();
    ctx.rotate(-e.facing);
    const sg = ctx.createRadialGradient(0, 0, 16, 0, 0, 38);
    sg.addColorStop(0, 'rgba(255,214,96,0.04)');
    sg.addColorStop(0.75, `rgba(255,214,96,${0.14 + 0.08 * Math.sin(t * 6)})`);
    sg.addColorStop(1, 'rgba(255,214,96,0.55)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(0, 0, 38, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,232,160,0.75)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }
};

const drawEgg = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const pulse = 1 + Math.sin(t * 6 + e.id) * 0.07;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(4, 7, 26, 18, 0, 0, TAU); ctx.fill();
  // sac
  ctx.save();
  ctx.rotate(Math.sin(t + e.id) * 0.08);
  ctx.scale(pulse, pulse);
  const g = ctx.createRadialGradient(-6, -7, 3, 0, 0, 27);
  g.addColorStop(0, '#e6d48f'); g.addColorStop(0.55, '#9c8a55'); g.addColorStop(1, '#4d4530');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, 22, 27, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#2e2a1e'; ctx.lineWidth = 2.5; ctx.stroke();
  // veins
  ctx.strokeStyle = 'rgba(255,110,199,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-6, -22); ctx.quadraticCurveTo(4, -8, -2, 4); ctx.quadraticCurveTo(-8, 12, 2, 21); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, -15); ctx.quadraticCurveTo(12, 0, 5, 10); ctx.stroke();
  // pustules
  for (const [px, py, pr] of [[-10, -8, 4], [8, 8, 5], [-4, 13, 3.2]] as [number, number, number][]) {
    ctx.fillStyle = 'rgba(255,125,214,0.85)';
    ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill();
  }
  ctx.restore();
  // hatch countdown ring
  const total = 6;
  const pct = clamp(e.hatchTimer / total, 0, 1);
  ctx.strokeStyle = 'rgba(8,10,14,0.7)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 0, 31, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#ff7ad9'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 31, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - pct)); ctx.stroke();
};

const drawHunter = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const pulse = 0.5 + 0.5 * Math.sin(t * 6 + e.id);
  // dark armored body with red chest core
  ctx.fillStyle = '#1f1720';
  ctx.beginPath(); ctx.ellipse(0, 0, e.radius * 0.95, e.radius * 0.82, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ff4d5a'; ctx.lineWidth = 2.4; ctx.stroke();
  // shoulder blades
  ctx.fillStyle = '#3a2730';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, side * 12);
    ctx.lineTo(-14, side * (e.radius + 10));
    ctx.lineTo(8, side * (e.radius - 4));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ff7b86'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  // head + visor facing the survivor
  ctx.save();
  ctx.rotate(e.facing);
  ctx.fillStyle = '#2b1d26';
  ctx.beginPath(); ctx.arc(6, 0, 10, 0, TAU); ctx.fill();
  ctx.fillStyle = `rgba(255,80,90,${0.7 + pulse * 0.3})`;
  ctx.beginPath(); ctx.roundRect(9, -6, 6, 12, 2); ctx.fill();
  // arm blade
  ctx.strokeStyle = '#ff9099'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(8, 12); ctx.lineTo(28, 16 + Math.sin(t * 9) * 2); ctx.stroke();
  ctx.restore();
  // targeting ring
  ctx.strokeStyle = `rgba(255,77,90,${0.25 + pulse * 0.3})`; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, e.radius + 9, 0, TAU); ctx.stroke();
};

const drawTurret = (ctx: CanvasRenderingContext2D, e: Enemy, t: number) => {
  const pulse = 0.5 + 0.5 * Math.sin(t * 8 + e.id);
  // tripod legs
  ctx.strokeStyle = '#2a2f36'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(side * 20, side * 8 + 12); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 22); ctx.stroke();
  ctx.lineCap = 'butt';
  // base
  ctx.fillStyle = '#343a44';
  ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#12161b'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#ff8a3d';
  ctx.beginPath(); ctx.arc(0, 0, 6 + pulse * 1.5, 0, TAU); ctx.fill();
  // rotating barrel
  ctx.save();
  ctx.rotate(e.facing);
  ctx.fillStyle = '#4a525e';
  ctx.beginPath(); ctx.roundRect(4, -5, 34, 10, 3); ctx.fill();
  ctx.strokeStyle = '#151a20'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffb15a';
  ctx.beginPath(); ctx.roundRect(34, -3, 8, 6, 2); ctx.fill();
  if (e.attackAnim > 0.4) {
    ctx.fillStyle = `rgba(255,170,80,${e.attackAnim})`;
    ctx.beginPath(); ctx.arc(44, 0, 8 * e.attackAnim, 0, TAU); ctx.fill();
  }
  ctx.restore();
};

/** Visual reach of each infected sprite in local units, used to fit the bestiary portraits. */
const PORTRAIT_EXTENTS: Record<string, { x: number; y: number; scale: number }> = {
  walker: { x: 38, y: 18, scale: 2.0 },
  runner: { x: 34, y: 22, scale: 1.9 },
  spitter: { x: 34, y: 27, scale: 1.7 },
  brute: { x: 42, y: 42, scale: 1.25 },
  screamer: { x: 30, y: 26, scale: 2.0 },
  elite: { x: 42, y: 42, scale: 1.5 },
  hunter: { x: 34, y: 34, scale: 1.7 },
  turret: { x: 44, y: 26, scale: 1.7 },
  egg: { x: 32, y: 32, scale: 1.7 },
};

/** Draws the real in-game infected sprite into a canvas for the tutorial bestiary. */
export const drawEnemyPortrait = (canvas: HTMLCanvasElement, kind: EnemyKind) => {
  const def = ENEMY_DEFS[kind];
  const ext = PORTRAIT_EXTENTS[kind];
  if (!def || !ext) return;
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(140, rect.width || 240);
  const cssH = Math.max(64, rect.height || 100);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const fit = Math.max(0.6, Math.min(ext.scale, (cssW / 2 - 8) / ext.x, (cssH / 2 - 4) / ext.y));
  const dummy = {
    id: 3, kind, def, name: def.name, x: 0, y: 0, radius: def.radius, hp: def.hp, maxHp: def.hp, speed: def.speed, damage: def.damage,
    facing: 0, vx: 0, vy: 0, knockVx: 0, knockVy: 0, attackTimer: 0, attackCooldown: def.attackCooldown, hitFlash: 0,
    slowTimer: 0, slowFactor: 1, stunTimer: 0, burnTimer: 0, burnDps: 0, burnTick: 0, bleedTimer: 0, bleedDps: 0, bleedTick: 0,
    buffTimer: 0, anim: 0.9, spawnGrace: 0, dead: false, charmType: def.charmType, charmDrops: def.charmDrops, coinMin: def.coinMin, coinMax: def.coinMax,
    spitTimer: 0, spitWindup: 0, strafeDir: 1, slamTimer: 0, slamWindup: 0, slamX: 0, slamY: 0, slamRadius: 0, screamTimer: 0, screamWindup: 0,
    eliteVariant: kind === 'elite' ? 'aegis' : null, shield: kind === 'elite' ? 40 : 0, shieldMax: kind === 'elite' ? 70 : 0, shieldTimer: 0,
    abilityTimer: 0, chargeWindup: 0, chargeTimer: 0, chargeVx: 0, chargeVy: 0, chargeHit: false, attackAnim: 0,
    hatchTimer: 2.4, boss: null, losTimer: 0, hasLos: true, trailTimer: 0,
  } as unknown as Enemy;
  ctx.save();
  ctx.translate(cssW / 2, cssH / 2 + 2);
  ctx.scale(fit, fit);
  // soft ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(2, kind === 'brute' ? 30 : def.radius * 0.82, def.radius * 0.95, def.radius * 0.38, 0, 0, TAU);
  ctx.fill();
  if (kind === 'walker') drawWalker(ctx, dummy, 0, 0.8);
  else if (kind === 'runner') drawRunner(ctx, dummy, 0, 0.8);
  else if (kind === 'spitter') drawSpitter(ctx, dummy, 0);
  else if (kind === 'brute') drawBrute(ctx, dummy, 0, 0.8);
  else if (kind === 'screamer') drawScreamer(ctx, dummy, 0);
  else if (kind === 'elite') drawElite(ctx, dummy, 0, 0.8);
  else if (kind === 'egg') drawEgg(ctx, dummy, 0);
  else if (kind === 'hunter') drawHunter(ctx, dummy, 0);
  else if (kind === 'turret') drawTurret(ctx, dummy, 0);
  ctx.restore();
};

export const drawEnemies = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  const cam = game.cam;
  const left = cam.x - cam.viewW / 2 - 120;
  const right = cam.x + cam.viewW / 2 + 120;
  const top = cam.y - cam.viewH / 2 - 120;
  const bottom = cam.y + cam.viewH / 2 + 120;
  const fog = game.weather.params.fog;
  const glow = game.quality() === 'low' ? 0 : 1;
  for (const e of game.enemies) {
    if (e.dead) continue;
    if (e.x < left || e.x > right || e.y < top || e.y > bottom) continue;
    if (e.boss && e.boss.alpha <= 0.02) continue;
    let alpha = 1;
    if (e.boss) alpha = e.boss.alpha;
    if (fog > 0.1) {
      const d = dist(e.x, e.y, game.player.x, game.player.y);
      alpha *= 1 - fog * 0.55 * clamp((d - 300) / 330, 0, 1);
    }
    if (alpha <= 0.03) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(e.x, e.y);
    if (e.boss) {
      drawBoss(ctx, game, e, time);
      ctx.restore();
      continue;
    }
    // status auras
    if (e.buffTimer > 0) {
      ctx.strokeStyle = 'rgba(205,120,255,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 7, 0, TAU); ctx.stroke();
    }
    if (e.slowTimer > 0) {
      ctx.strokeStyle = 'rgba(120,220,255,0.35)'; ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 5, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
    // spawn-in fade
    const spawnAlpha = e.spawnGrace > 0 ? 1 - e.spawnGrace / 0.4 : 1;
    ctx.globalAlpha = alpha * (0.35 + 0.65 * spawnAlpha);

    // dynamic shadow: cast directly away from the survivor's light so contact shadows shift as enemies circle the player
    const ldx = e.x - game.player.x;
    const ldy = e.y - game.player.y;
    const ld = Math.hypot(ldx, ldy) || 1;
    const so = Math.min(e.radius * 1.05, 4 + ld * 0.035);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath(); ctx.ellipse((ldx / ld) * so, (ldy / ld) * so + 2, e.radius * 1.26, e.radius * 0.84, Math.atan2(ldy, ldx), 0, TAU); ctx.fill();

    // brute slam telegraph ring under it
    if (e.kind === 'brute' && e.slamWindup > 0) {
      const rr = 44 + (1 - e.slamWindup / 0.8) * 18;
      ctx.strokeStyle = `rgba(255,150,80,${0.4 + 0.3 * Math.sin(time * 14)})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
    }
    if (e.kind === 'screamer' && e.screamWindup > 0) {
      const rr = 30 + (1 - e.screamWindup / 0.9) * 34;
      ctx.strokeStyle = `rgba(199,123,255,${0.5})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
    }
    if (e.kind === 'elite' && e.chargeWindup > 0) {
      ctx.strokeStyle = 'rgba(255,200,90,0.55)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 34 + Math.sin(time * 20) * 4, 0, TAU); ctx.stroke();
    }

    ctx.save();
    if (e.kind === 'walker') drawWalker(ctx, e, time, glow);
    else if (e.kind === 'runner') drawRunner(ctx, e, time, glow);
    else if (e.kind === 'spitter') drawSpitter(ctx, e, time);
    else if (e.kind === 'brute') drawBrute(ctx, e, time, glow);
    else if (e.kind === 'screamer') drawScreamer(ctx, e, time);
    else if (e.kind === 'elite') drawElite(ctx, e, time, glow);
    else if (e.kind === 'hunter') drawHunter(ctx, e, time);
    else if (e.kind === 'turret') drawTurret(ctx, e, time);
    else drawEgg(ctx, e, time);
    ctx.restore();

    // hit flash overlay
    if (e.hitFlash > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,245,230,${clamp(e.hitFlash * 2.6, 0, 0.75)})`;
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 3, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // stun indicator
    if (e.stunTimer > 0) {
      ctx.fillStyle = '#ffe38a';
      for (let i = 0; i < 3; i++) {
        const a = time * 5 + (i / 3) * TAU;
        ctx.beginPath(); ctx.arc(Math.cos(a) * 16, Math.sin(a) * 7 - e.radius - 10, 2.4, 0, TAU); ctx.fill();
      }
    }
    // shield rim flash for elites
    if (e.kind === 'elite' && e.shield > 0) {
      ctx.strokeStyle = 'rgba(255,225,150,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 10, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    drawHealthBar(ctx, e, time);
    // burn glow overlay bar
    if (e.burnTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,120,40,${0.15 + 0.1 * Math.sin(time * 22 + e.id)})`;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.radius + 5, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
};
