import { clamp, dist, rand, randInt, TAU, rgba } from '../core/utils';
import type { Enemy, Pickup, PickupKind } from './entities';
import type { Game } from './Game';
import { CHARM_POINTS } from './run';
import { pointBlocked } from '../core/collision';
import { HARDCORE_MULT } from '../systems/difficulty';

// Cached glow / body gradients: creating fresh gradients for hundreds of pickups each frame is expensive.
const gradCache: WeakMap<CanvasRenderingContext2D, Map<string, CanvasGradient>> = new WeakMap();
const cachedGradient = (ctx: CanvasRenderingContext2D, key: string, make: () => CanvasGradient) => {
  let m = gradCache.get(ctx);
  if (!m) { m = new Map(); gradCache.set(ctx, m); }
  let g = m.get(key);
  if (!g) { g = make(); m.set(key, g); }
  return g;
};
const drawGlow = (ctx: CanvasRenderingContext2D, key: string, x: number, y: number, radius: number, make: () => CanvasGradient, alpha = 1) => {
  const g = cachedGradient(ctx, key, make);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.fillStyle = g;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  ctx.restore();
};

/**
 * Drop balance table. Tune these values freely:
 * - ammoChance / healthChance are per enemy kind (0..1)
 * - pickup fractions are relative to reserve capacity / max health
 */
export const DROP_CONFIG = {
  globalScale: 1,
  ammoPickupFraction: 0.16,
  secondaryAmmoFraction: 0.16,
  healthPickupFraction: 0.14,
  coinLife: 24,
  charmLife: 26,
  headLife: 32,
  supplyLife: 28,
  magnetRadius: 120,
  /** Coins and charms drift toward the survivor from farther away so ranged kills still reward the player. */
  lootDriftRadius: 320,
  supplyDriftRadius: 200,
  // Ammo boxes are generous: every common infected has a real chance to drop one.
  ammoChance: {
    walker: 0.14, runner: 0.12, spitter: 0.20, brute: 0.42, screamer: 0.20, elite: 0.60, hunter: 0.70, turret: 0.50, egg: 0, boss: 1,
  } as Record<string, number>,
  healthChance: {
    walker: 0.012, runner: 0.01, spitter: 0.02, brute: 0.05, screamer: 0.02, elite: 0.10, hunter: 0.12, turret: 0.05, egg: 0, boss: 1,
  } as Record<string, number>,
  /** Chance that a dead infected drops a zombie head. The Research Scientist trades them for weapon phases. */
  headChance: {
    walker: 0.035, runner: 0.035, spitter: 0.06, brute: 0.18, screamer: 0.06, elite: 0.40, hunter: 0.50, turret: 0.15, egg: 0, boss: 1,
  } as Record<string, number>,
};

const charmValueOf = (kind: PickupKind) => (kind === 'charm_green' ? CHARM_POINTS.green : kind === 'charm_red' ? CHARM_POINTS.red : CHARM_POINTS.gold);

/** Rolls a coin payout for an infected. Hardcore runs pay more, matching HARDCORE_MULT.coin. */
const rollCoinPayout = (game: Game, min: number, max: number) =>
  Math.round(randInt(min, max) * (game.run?.hardcore ? HARDCORE_MULT.coin : 1));

export const spawnPickupAt = (game: Game, kind: PickupKind, x: number, y: number, value: number, scatter = true, lifeOverride?: number) => {
  const lifetime = lifeOverride ?? (kind === 'coin' ? DROP_CONFIG.coinLife : kind === 'head' ? DROP_CONFIG.headLife : kind.startsWith('charm') ? DROP_CONFIG.charmLife : DROP_CONFIG.supplyLife);
  const a = rand(0, TAU);
  const sp = scatter ? rand(30, 110) : 0;
  const textual =
    kind === 'coin' ? `+${value} COIN${value > 1 ? 'S' : ''}` :
    kind === 'ammo' ? 'AMMO' : kind === 'health' ? 'MEDKIT' : kind === 'head' ? 'ZOMBIE HEAD' :
    kind === 'charm_green' ? 'GREEN CHARM' : kind === 'charm_red' ? 'RED CHARM' : 'GOLDEN CHARM';
  const pick: Pickup = {
    id: game.nextId(), kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, value, age: 0, lifetime, magnet: false,
    seed: rand(0, 1000), collected: false, textual,
  };
  game.pickups.push(pick);
  // Despawn clutter: cap the field and shed the oldest coin first.
  if (game.pickups.length > 260) {
    const idx = game.pickups.findIndex((q) => q.kind === 'coin');
    if (idx >= 0) game.pickups.splice(idx, 1);
    else game.pickups.shift();
  }
  return pick;
};

export const spawnDrops = (game: Game, e: Enemy, headshot: boolean) => {
  const run = game.run;
  if (!run) return;
  if (e.kind === 'egg') return;
  if (run.mode === 'tutorial') return;
  const p = game.player;
  // make drops pop slightly toward the player so they are easy to notice
  const toward = Math.atan2(p.y - e.y, p.x - e.x);

  // Coins (always dropped)
  const totalCoins = rollCoinPayout(game, e.coinMin, e.coinMax);
  // Split the payout into small coins (about 2-3 coins each) so kills spray a visible coin shower.
  const parts = clamp(Math.round(totalCoins / 2.5), 1, 6);
  let remaining = totalCoins;
  for (let i = 0; i < parts; i++) {
    const val = i === parts - 1 ? remaining : Math.max(1, Math.round(totalCoins / parts));
    remaining -= val;
    const pk = spawnPickupAt(game, 'coin', e.x + rand(-10, 10), e.y + rand(-10, 10), Math.max(1, val));
    pk.vx += Math.cos(toward + rand(-0.5, 0.5)) * rand(40, 120);
    pk.vy += Math.sin(toward + rand(-0.5, 0.5)) * rand(40, 120);
  }

  // Charms
  for (let i = 0; i < e.charmDrops; i++) {
    const kind: PickupKind = e.charmType === 'green' ? 'charm_green' : e.charmType === 'red' ? 'charm_red' : 'charm_gold';
    const pk = spawnPickupAt(game, kind, e.x + rand(-14, 14), e.y + rand(-14, 14), charmValueOf(kind));
    pk.vx += Math.cos(toward + rand(-0.9, 0.9)) * rand(60, 150);
    pk.vy += Math.sin(toward + rand(-0.9, 0.9)) * rand(60, 150);
  }

  const scale = DROP_CONFIG.globalScale * (run.stats.dropRateMult ?? 1);
  const ammoChance = (DROP_CONFIG.ammoChance[e.kind] ?? 0.06) * scale;
  if (Math.random() < ammoChance) {
    const pk = spawnPickupAt(game, 'ammo', e.x + rand(-8, 8), e.y + rand(-8, 8), 1);
    pk.vx += Math.cos(toward) * 80; pk.vy += Math.sin(toward) * 80;
  }
  const healthChance = (DROP_CONFIG.healthChance[e.kind] ?? 0.02) * scale;
  if (Math.random() < healthChance) {
    const pk = spawnPickupAt(game, 'health', e.x + rand(-8, 8), e.y + rand(-8, 8), 1);
    pk.vx += Math.cos(toward) * 70; pk.vy += Math.sin(toward) * 70;
  }
  // Zombie heads: rare loot for the Research Scientist in the shop.
  const headChance = (DROP_CONFIG.headChance[e.kind] ?? 0) * scale * (run.stats.headDropMult ?? 1);
  if (Math.random() < headChance) {
    const pk = spawnPickupAt(game, 'head', e.x + rand(-10, 10), e.y + rand(-10, 10), 1);
    pk.vx += Math.cos(toward) * 90; pk.vy += Math.sin(toward) * 90;
  }
  void headshot;
};

export const spawnBossRewards = (game: Game, e: Enemy) => {
  const x = e.x;
  const y = e.y;
  // 5–7 golden charms (count rolled when the boss spawned)
  const charms = clamp(e.charmDrops, 5, 7);
  for (let i = 0; i < charms; i++) {
    const a = (i / charms) * TAU + rand(-0.3, 0.3);
    const pk = spawnPickupAt(game, 'charm_gold', x + Math.cos(a) * 36, y + Math.sin(a) * 36, charmValueOf('charm_gold'), false);
    pk.vx = Math.cos(a) * 130; pk.vy = Math.sin(a) * 130;
  }
  // Coin burst
  const totalCoins = rollCoinPayout(game, e.coinMin, e.coinMax);
  const coins = 10;
  let remaining = totalCoins;
  for (let i = 0; i < coins; i++) {
    const val = i === coins - 1 ? remaining : Math.round(totalCoins / coins) + randInt(-8, 8);
    remaining -= val;
    const a = (i / coins) * TAU + rand(-0.2, 0.2);
    const pk = spawnPickupAt(game, 'coin', x + Math.cos(a) * 26, y + Math.sin(a) * 26, Math.max(1, val), false);
    pk.vx = Math.cos(a) * 190; pk.vy = Math.sin(a) * 190;
  }
  // Guaranteed zombie heads: bosses always carry research material.
  const heads = 3 + Math.min(2, e.boss?.cycle ?? 0);
  for (let i = 0; i < heads; i++) {
    const a = (i / heads) * TAU + rand(-0.4, 0.4);
    const pk = spawnPickupAt(game, 'head', x + Math.cos(a) * 30, y + Math.sin(a) * 30, 1, false);
    pk.vx = Math.cos(a) * 160; pk.vy = Math.sin(a) * 160;
  }
  // Guaranteed supply cache: ammo + medkit
  const ammo = spawnPickupAt(game, 'ammo', x - 26, y + 18, 1, false);
  ammo.vx = -90; ammo.vy = 60;
  const heal = spawnPickupAt(game, 'health', x + 28, y + 16, 1, false);
  heal.vx = 90; heal.vy = 60;
  return { coins: totalCoins, charms, heads };
};

// Ammo boxes and medkits are ALWAYS pickable: ammo still grants rounds at full reserve (overflow) and medkits heal 0 at full health.
const canCollect = (_game: Game, _pk: Pickup): boolean => true;

// (tutorial coins are collected by walking over them; see updatePickups)

const collect = (game: Game, pk: Pickup) => {
  const run = game.run!;
  const p = game.player;
  switch (pk.kind) {
    case 'coin': {
      const value = Math.max(1, Math.round(pk.value * run.stats.coinMult));
      run.addCoins(value);
      run.addUltCharge(0.03, 'kill');
      game.markDirty();
      game.audio.playAt('coin', pk.x - p.x);
      game.addFloat(p.x + rand(-10, 10), p.y - 36, `+${value}`, '#ffd76a', 13, false);
      game.spawnBurst(p.x, p.y - 4, 3, '#ffd76a', 80, 0.3, 'spark');
      if (run.mode === 'tutorial') game.onTutorialPickup('coin', pk.value);
      break;
    }
    case 'head': {
      run.addHeads(pk.value);
      game.markDirty();
      game.audio.playAt('charm', pk.x - p.x);
      game.addFloat(p.x + rand(-10, 10), p.y - 46, `+${pk.value} ZOMBIE HEAD${pk.value > 1 ? 'S' : ''}`, '#a8ff7a', 14, true);
      game.spawnBurst(p.x, p.y - 6, 10, '#a8ff7a', 140, 0.45, 'spark');
      if (run.mode === 'tutorial') game.onTutorialPickup('head');
      break;
    }
    case 'charm_green':
    case 'charm_red':
    case 'charm_gold': {
      const points = pk.value;
      const before = run.charmProgress;
      const leveled = run.addCharmPoints(points);
      const color = pk.kind === 'charm_green' ? '#69f09a' : pk.kind === 'charm_red' ? '#ff6870' : '#ffd45a';
      const shownGain = Math.max(1, Math.round((run.charmProgress - before + (leveled > 0 ? 1 : 0)) * 10) / 10);
      void shownGain;
      game.audio.playAt('charm', pk.x - p.x);
      game.addFloat(p.x + rand(-10, 10), p.y - 42, pk.kind === 'charm_green' ? '+1 GREEN CHARM' : pk.kind === 'charm_red' ? '+1 RED CHARM' : '+1 GOLDEN CHARM', color, 13, false);
      game.spawnBurst(p.x, p.y - 6, 8, color, 130, 0.45, 'spark');
      if (run.mode === 'tutorial') game.onTutorialPickup(pk.kind);
      if (leveled > 0) {
        game.audio.play('upgrade_ready');
        game.addFloat(p.x, p.y - 64, 'UPGRADE READY', '#ffe38a', 17, true);
      }
      break;
    }
    case 'ammo': {
      const st = run.stats;
      const addP = Math.max(4, Math.round(run.primary.maxReserve * DROP_CONFIG.ammoPickupFraction * st.ammoPickupMult));
      const addS = Math.max(3, Math.round(run.secondary.maxReserve * DROP_CONFIG.secondaryAmmoFraction * st.ammoPickupMult));
      // Ammo boxes always provide ammo, even at full reserve: the reserve can overflow up to 150% capacity.
      const capP = Math.ceil(run.primary.maxReserve * 1.5);
      const capS = Math.ceil(run.secondary.maxReserve * 1.5);
      const beforeP = run.primary.reserve;
      const beforeS = run.secondary.reserve;
      run.primary.reserve = Math.min(capP, run.primary.reserve + addP);
      run.secondary.reserve = Math.min(capS, run.secondary.reserve + addS);
      const gotP = run.primary.reserve - beforeP;
      const gotS = run.secondary.reserve - beforeS;
      if (run.utility.charges < run.utility.maxCharges && Math.random() < 0.35) run.utility.charges++;
      game.audio.playAt('ammo', pk.x - p.x);
      game.addFloat(p.x, p.y - 40, gotP + gotS > 0 ? `+${gotP} PRIMARY  +${gotS} SECONDARY` : 'AMMO FULL — +0', '#ffe0a0', 13, false);
      game.spawnBurst(p.x, p.y - 6, 7, '#ffcf7a', 120, 0.4, 'spark');
      if (run.mode === 'tutorial') game.onTutorialPickup('ammo');
      break;
    }
    case 'health': {
      const heal = Math.max(0, Math.min(run.maxHealth - run.health, run.maxHealth * DROP_CONFIG.healthPickupFraction * run.stats.healingMult));
      run.health = clamp(run.health + heal, 0, run.maxHealth);
      game.audio.playAt('health', pk.x - p.x);
      game.addFloat(p.x, p.y - 40, heal > 0.5 ? `+${Math.round(heal)} HEALTH` : '+0 HEALTH — FULL', heal > 0.5 ? '#70f0b0' : '#8fa4b8', 14, false);
      game.spawnBurst(p.x, p.y - 6, 9, '#70f0b0', 110, 0.5, 'heal');
      if (run.mode === 'tutorial') game.onTutorialPickup('health');
      break;
    }
  }
};

export const updatePickups = (game: Game, dt: number) => {
  const run = game.run;
  const p = game.player;
  if (!run) return;
  const next: Pickup[] = [];
  for (const pk of game.pickups) {
    pk.age += dt;
    if (pk.age >= pk.lifetime) continue;
    // friction
    const fr = Math.exp(-3.8 * dt);
    pk.vx *= fr;
    pk.vy *= fr;
    // Coins and charms never pass through walls: test the next step and bounce back if blocked.
    const nx = clamp(pk.x + pk.vx * dt, 30, game.world.w - 30);
    const ny = clamp(pk.y + pk.vy * dt, 30, game.world.h - 30);
    if (!pointBlocked(nx, ny, 6, game.world.colliders, true)) {
      pk.x = nx; pk.y = ny;
    } else {
      pk.vx *= -0.25; pk.vy *= -0.25;
    }
    if (!p.alive) { next.push(pk); continue; }
    const useful = canCollect(game, pk);
    if (!useful) {
      // leave unwanted supplies on the ground; gently slide away from a full player
      if (dist(pk.x, pk.y, p.x, p.y) < 26) {
        const a = Math.atan2(pk.y - p.y, pk.x - p.x);
        pk.vx += Math.cos(a) * 80; pk.vy += Math.sin(a) * 80;
      }
      next.push(pk);
      continue;
    }
    const dx = p.x - pk.x;
    const dy = p.y - pk.y;
    const d = Math.hypot(dx, dy) || 1;
    const isCoin = pk.kind === 'coin';
    const isCharm = pk.kind.startsWith('charm');
    const isLoot = isCoin || pk.kind === 'head' || isCharm;
    const radiusMult = isCoin ? run.stats.coinRadiusMult : isCharm ? run.stats.charmRadiusMult : 1;
    const magnetR = (isLoot ? DROP_CONFIG.magnetRadius : DROP_CONFIG.magnetRadius * 0.82) * (isLoot ? radiusMult : 1);
    const driftR = (isLoot ? DROP_CONFIG.lootDriftRadius : DROP_CONFIG.supplyDriftRadius) * (isLoot ? radiusMult : 1);
    // Walls block magnetism and drift: only pull loot that can actually reach the survivor in a straight line.
    let wallBlocked = false;
    if (d < driftR) {
      const steps = Math.ceil(d / 22);
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (pointBlocked(pk.x + dx * t, pk.y + dy * t, 6, game.world.colliders, true)) { wallBlocked = true; break; }
      }
    }
    // Tutorial pickups stay put: the player learns by walking over them.
    if (run.mode !== 'tutorial' && !wallBlocked) {
      if (d < magnetR) {
        const pull = (1 - d / magnetR) * 520 + 120;
        pk.vx += (dx / d) * pull * dt * 8;
        pk.vy += (dy / d) * pull * dt * 8;
        const sp = Math.hypot(pk.vx, pk.vy);
        const maxSp = 620;
        if (sp > maxSp) { pk.vx = (pk.vx / sp) * maxSp; pk.vy = (pk.vy / sp) * maxSp; }
      } else if (d < driftR && pk.age > 0.3) {
        // Gentle long-range drift for loot so auto-fire kills at range still feed progression.
        const t = 1 - d / driftR;
        const accel = (28 + 430 * t * t) * 6;
        pk.vx += (dx / d) * accel * dt;
        pk.vy += (dy / d) * accel * dt;
        const sp = Math.hypot(pk.vx, pk.vy);
        const maxSp = 520;
        if (sp > maxSp) { pk.vx = (pk.vx / sp) * maxSp; pk.vy = (pk.vy / sp) * maxSp; }
      }
    }
    if (d < 30 && !wallBlocked) {
      collect(game, pk);
      pk.collected = true;
      continue;
    }
    next.push(pk);
  }
  game.pickups = next;
};

// ─────────────────────────── DRAWING ───────────────────────────

const drawCharm = (ctx: CanvasRenderingContext2D, pk: Pickup, x: number, y: number, time: number) => {
  const col = pk.kind === 'charm_green' ? '#58f08e' : pk.kind === 'charm_red' ? '#ff4f5e' : '#ffd24a';
  const dark = pk.kind === 'charm_green' ? '#0e5e3c' : pk.kind === 'charm_red' ? '#6e1420' : '#7a4a0e';
  const light = pk.kind === 'charm_green' ? '#d6ffe6' : pk.kind === 'charm_red' ? '#ffd0d2' : '#fff4c2';
  const size = pk.kind === 'charm_green' ? 9 : pk.kind === 'charm_red' ? 11.5 : 13.5;
  const bob = Math.sin(time * 3 + pk.seed) * 3;
  // glow
  drawGlow(ctx, `charm-${pk.kind}-${size}`, x, y, size * 3.4, () => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 3.4);
    g.addColorStop(0, rgba(col, 0.38));
    g.addColorStop(0.5, rgba(col, 0.12));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    return g;
  });
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(x + 2, y + size * 0.7, size * 0.85, size * 0.32, 0, 0, TAU); ctx.fill();
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(Math.sin(time * 1.8 + pk.seed) * 0.22);
  // faceted crystal
  const pts: [number, number][] = [[0, -size * 1.35], [size * 0.82, -size * 0.3], [size * 0.5, size * 0.95], [0, size * 1.3], [-size * 0.5, size * 0.95], [-size * 0.82, -size * 0.3]];
  const grad = cachedGradient(ctx, `charm-body-${pk.kind}`, () => {
    const g = ctx.createLinearGradient(-size, -size, size, size);
    g.addColorStop(0, light); g.addColorStop(0.45, col); g.addColorStop(1, dark);
    return g;
  });
  ctx.fillStyle = grad;
  ctx.beginPath(); pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py))); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
  // facets
  ctx.strokeStyle = rgba(light, 0.7); ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, -size * 1.35); ctx.lineTo(-size * 0.22, -size * 0.2); ctx.lineTo(0, size * 1.3); ctx.moveTo(-size * 0.22, -size * 0.2); ctx.lineTo(-size * 0.82, -size * 0.3); ctx.moveTo(-size * 0.22, -size * 0.2); ctx.lineTo(size * 0.82, -size * 0.3); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.moveTo(-size * 0.15, -size * 1.1); ctx.lineTo(size * 0.3, -size * 0.42); ctx.lineTo(-size * 0.35, -size * 0.3); ctx.closePath(); ctx.fill();
  ctx.restore();
  // sparkle cross
  const sp = 0.5 + 0.5 * Math.sin(time * 5 + pk.seed);
  ctx.strokeStyle = rgba('#ffffff', 0.35 + sp * 0.35); ctx.lineWidth = 1.4;
  const sx = x + size * 0.75, sy = y + bob - size * 0.85;
  ctx.beginPath(); ctx.moveTo(sx - 4, sy); ctx.lineTo(sx + 4, sy); ctx.moveTo(sx, sy - 4); ctx.lineTo(sx, sy + 4); ctx.stroke();
  void dark;
};

const drawPickup = (ctx: CanvasRenderingContext2D, pk: Pickup, time: number) => {
  const x = pk.x;
  const y = pk.y;
  const fade = pk.age > pk.lifetime - 6 ? (Math.sin(pk.age * 14) > 0 ? 0.35 : 1) : 1;
  ctx.save();
  ctx.globalAlpha *= fade;
  if (pk.kind === 'coin') {
    const bob = Math.sin(time * 4 + pk.seed) * 1.6;
    const flip = Math.abs(Math.cos(time * 3.2 + pk.seed));
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(x + 2, y + 8, 9, 3.5, 0, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.globalCompositeOperation = 'source-over';
    ctx.scale(0.35 + flip * 0.65, 1);
    ctx.fillStyle = cachedGradient(ctx, 'coin-body', () => {
      const g = ctx.createRadialGradient(-3, -3, 1, 0, 0, 10);
      g.addColorStop(0, '#fff2b8'); g.addColorStop(0.55, '#ffd15a'); g.addColorStop(1, '#a56b17');
      return g;
    });
    ctx.beginPath(); ctx.arc(0, 0, 9.2, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#6f470e'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,245,200,0.75)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, 5.6, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#83540f';
    ctx.font = '800 10px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('M', 0, 0.5);
    ctx.restore();
  } else if (pk.kind === 'head') {
    // Zombie head: a small green head with dark eyes and a stitched jaw. Valuable to the Research Scientist.
    const bob = Math.sin(time * 3.1 + pk.seed) * 1.6;
    drawGlow(ctx, 'head-glow', x, y, 36, () => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 36);
      g.addColorStop(0, 'rgba(150,255,110,0.36)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      return g;
    }, 0.8 + 0.2 * Math.sin(time * 4 + pk.seed));
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(x + 2, y + 10, 11, 4, 0, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(Math.sin(time * 1.6 + pk.seed) * 0.16);
    // skull shape
    ctx.fillStyle = cachedGradient(ctx, 'head-body', () => {
      const g = ctx.createLinearGradient(-10, -12, 10, 12);
      g.addColorStop(0, '#d6f5b8'); g.addColorStop(0.5, '#8fce72'); g.addColorStop(1, '#4d7d3c');
      return g;
    });
    ctx.beginPath();
    ctx.moveTo(-10, -1);
    ctx.bezierCurveTo(-10, -12, 10, -12, 10, -1);
    ctx.bezierCurveTo(10, 4, 6, 5, 5.5, 9);
    ctx.lineTo(-5.5, 9);
    ctx.bezierCurveTo(-6, 5, -10, 4, -10, -1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#254a1f'; ctx.lineWidth = 1.6; ctx.stroke();
    // eyes and nose
    ctx.fillStyle = '#10240f';
    ctx.beginPath(); ctx.ellipse(-4.2, -2.4, 2.6, 3, 0.2, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(4.2, -2.4, 2.6, 3, -0.2, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 0.4); ctx.lineTo(-1.6, 2.8); ctx.lineTo(1.6, 2.8); ctx.closePath(); ctx.fill();
    // jaw stitches
    ctx.strokeStyle = '#2c5524'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-4.5, 5.6); ctx.lineTo(4.5, 5.6); ctx.moveTo(-2.6, 4.2); ctx.lineTo(-2.6, 7.4); ctx.moveTo(0, 4.2); ctx.lineTo(0, 7.4); ctx.moveTo(2.6, 4.2); ctx.lineTo(2.6, 7.4); ctx.stroke();
    // highlight
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-4.6, -7, 3.4, 1.7, -0.5, 0, TAU); ctx.fill();
    ctx.restore();
  } else if (pk.kind.startsWith('charm')) {
    drawCharm(ctx, pk, x, y, time);
  } else if (pk.kind === 'ammo') {
    const bob = Math.sin(time * 2.6 + pk.seed) * 1.2;
    drawGlow(ctx, 'ammo-glow', x, y, 38, () => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 38);
      g.addColorStop(0, 'rgba(255,205,120,0.26)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      return g;
    });
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(x + 3, y + 13, 17, 6, 0, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(Math.sin(pk.seed) * 0.2);
    // crate
    ctx.fillStyle = '#4e5a3a';
    ctx.beginPath(); ctx.roundRect(-15, -12, 30, 24, 4); ctx.fill();
    ctx.strokeStyle = '#20261a'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#68774c';
    ctx.beginPath(); ctx.roundRect(-13, -10, 26, 8, 2); ctx.fill();
    ctx.fillStyle = '#c9a23c'; ctx.fillRect(-15, -2, 30, 4);
    // bullets
    ctx.fillStyle = '#ffd98a';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.roundRect(-10 + i * 7, 4, 4.5, 7, 2); ctx.fill();
    }
    ctx.fillStyle = '#a8762c';
    for (let i = 0; i < 3; i++) ctx.fillRect(-10 + i * 7, 9, 4.5, 2);
    // latch
    ctx.fillStyle = '#d9c07a'; ctx.fillRect(-2.5, -1, 5, 6);
    ctx.restore();
  } else {
    // Medkit
    const pulse = 0.5 + 0.5 * Math.sin(time * 4 + pk.seed);
    const bob = Math.sin(time * 2.4 + pk.seed) * 1.4;
    drawGlow(ctx, 'med-glow', x, y, 40, () => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 40);
      g.addColorStop(0, 'rgba(110,240,170,0.26)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      return g;
    }, 0.7 + pulse * 0.35);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(x + 3, y + 14, 17, 6, 0, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.fillStyle = '#e8edf0';
    ctx.beginPath(); ctx.roundRect(-15, -13, 30, 26, 5); ctx.fill();
    ctx.strokeStyle = '#3c4a54'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#d7dde2'; ctx.beginPath(); ctx.roundRect(-15, -13, 30, 8, 4); ctx.fill();
    // handle
    ctx.strokeStyle = '#556570'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-6, -13); ctx.lineTo(-6, -18); ctx.lineTo(6, -18); ctx.lineTo(6, -13); ctx.stroke();
    // red cross
    ctx.fillStyle = '#e8484f';
    ctx.fillRect(-3.5, -6, 7, 17);
    ctx.fillRect(-8.5, -1, 17, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(-3.5, -6, 2.5, 17);
    ctx.restore();
  }
  ctx.restore();
};

/** Draws one pickup sprite into a canvas for the tutorial powerup cards. */
export const drawPickupPreview = (canvas: HTMLCanvasElement, kind: PickupKind) => {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(120, rect.width || 220);
  const cssH = Math.max(64, rect.height || 96);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const pk: Pickup = {
    id: 1, kind, x: 0, y: 0, vx: 0, vy: 0, value: 1, age: 0, lifetime: 999, magnet: false, seed: 1.4, collected: false, textual: '',
  };
  const scale = Math.min(
    kind === 'coin' ? 2.9 : kind === 'head' ? 1.9 : kind.startsWith('charm') ? 1.9 : 1.8,
    (cssH / 2 - 6) / (kind === 'coin' || kind.startsWith('charm') ? 18 : 22),
  );
  ctx.save();
  ctx.translate(cssW / 2, cssH / 2 + 2);
  ctx.scale(scale, scale);
  drawPickup(ctx, pk, 0.8);
  ctx.restore();
};

export const drawPickups = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  const cam = game.cam;
  const left = cam.x - cam.viewW / 2 - 60;
  const right = cam.x + cam.viewW / 2 + 60;
  const top = cam.y - cam.viewH / 2 - 60;
  const bottom = cam.y + cam.viewH / 2 + 60;
  // coins first (so charms/supplies sit visually above)
  for (const pk of game.pickups) {
    if (pk.kind !== 'coin') continue;
    if (pk.x < left || pk.x > right || pk.y < top || pk.y > bottom) continue;
    drawPickup(ctx, pk, time);
  }
  for (const pk of game.pickups) {
    if (pk.kind === 'coin') continue;
    if (pk.x < left || pk.x > right || pk.y < top || pk.y > bottom) continue;
    drawPickup(ctx, pk, time);
  }
};
