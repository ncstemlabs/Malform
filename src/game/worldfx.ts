import { clamp, dist, lerp, rand, segmentCircleHit, TAU, rgba, mixHex } from '../core/utils';
import type { Game } from './Game';
import type { Particle, Telegraph, EnemyProjectile } from './entities';
import { damageEnemy, damagePlayer, explodeAt } from './combat';

// ─────────────────────── spawn helpers ───────────────────────

export const spawnParticle = (game: Game, p: Particle) => {
  const cap = game.particleCap();
  if (game.particles.length > cap) game.particles.splice(0, Math.ceil(cap * 0.09));
  game.particles.push(p);
};

export const spawnBurst = (game: Game, x: number, y: number, count: number, color: string, speed: number, duration: number, kind: Particle['kind'], color2?: string) => {
  const scaled = Math.max(1, Math.round(count * game.fxScale()));
  for (let i = 0; i < scaled; i++) {
    const a = rand(0, TAU);
    const sp = speed * rand(0.25, 1);
    const life = duration * rand(0.55, 1.1);
    const size =
      kind === 'smoke' ? rand(8, 18) : kind === 'dust' ? rand(4, 9) : kind === 'blood' ? rand(1.6, 4) : kind === 'flame' ? rand(5, 13) :
      kind === 'heal' ? rand(2.5, 5) : kind === 'acid' ? rand(2, 5) : kind === 'muzzle' ? rand(2, 4.5) : rand(1.2, 3);
    spawnParticle(game, {
      x: x + rand(-4, 4), y: y + rand(-4, 4), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, maxLife: life, size, color, kind,
      drag: kind === 'smoke' || kind === 'flame' ? 2.6 : kind === 'blood' ? 3 : 2, grav: kind === 'blood' ? 240 : kind === 'flame' || kind === 'smoke' ? -30 : 0,
      grow: kind === 'smoke' ? 26 : kind === 'flame' ? -7 : kind === 'heal' ? -1 : 0, rot: rand(0, TAU), vr: rand(-5, 5), color2,
    });
  }
};

export const spawnEmber = (game: Game, x: number, y: number, count: number, color: string) => {
  for (let i = 0; i < count; i++) {
    const life = rand(0.35, 0.75);
    spawnParticle(game, {
      x: x + rand(-6, 6), y: y + rand(-6, 6), vx: rand(-28, 28), vy: rand(-90, -30), life, maxLife: life, size: rand(1.3, 3),
      color, kind: 'ember', drag: 1.2, grav: -40, grow: 0, rot: 0, vr: 0,
    });
  }
};

export const spawnDust = (game: Game, x: number, y: number, count: number, color: string) => {
  for (let i = 0; i < count; i++) {
    const life = rand(0.35, 0.65);
    spawnParticle(game, {
      x: x + rand(-5, 5), y: y + rand(-3, 3), vx: rand(-24, 24), vy: rand(-10, 10), life, maxLife: life, size: rand(3, 7),
      color, kind: 'dust', drag: 2.4, grav: -8, grow: 12, rot: 0, vr: 0,
    });
  }
};

export const spawnTrail = (game: Game, x: number, y: number, color: string, size: number) => {
  const life = 0.32;
  spawnParticle(game, {
    x, y, vx: rand(-12, 12), vy: rand(-12, 12), life, maxLife: life, size, color, kind: 'ember', drag: 2, grav: 0, grow: -8, rot: 0, vr: 0,
  });
};

export const spawnPortalFx = (game: Game, x: number, y: number, color: string) => {
  addShockwave(game, x, y, 10, 64, 0.4, color, 3);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    const life = rand(0.35, 0.6);
    spawnParticle(game, {
      x: x + Math.cos(a) * 22, y: y + Math.sin(a) * 22, vx: -Math.cos(a) * 70, vy: -Math.sin(a) * 70, life, maxLife: life,
      size: rand(2, 4), color, kind: 'spark', drag: 1.5, grav: 0, grow: 0, rot: 0, vr: 0,
    });
  }
  spawnBurst(game, x, y, 8, mixHex(color, '#000000', 0.5), 60, 0.5, 'smoke');
};

export const spawnCrosshairFx = (game: Game, x: number, y: number) => {
  for (let i = 0; i < 2; i++) {
    spawnParticle(game, {
      x, y, vx: 0, vy: 0, life: 0.26, maxLife: 0.26, size: 5 + i * 6, color: i === 0 ? '#ffe7a6' : '#ffb347', kind: 'ring',
      drag: 0, grav: 0, grow: 26 - i * 8, rot: 0, vr: 0,
    });
  }
};

export const spawnExplosionFx = (game: Game, x: number, y: number, radius: number, color: string, color2: string, duration: number) => {
  game.explosions.push({ x, y, radius, life: duration, maxLife: duration, color, color2 });
};

export const spawnShockwave = (game: Game, x: number, y: number, startR: number, endR: number, duration: number, color: string, width: number) => {
  game.shockwaves.push({ x, y, radius: startR, maxRadius: endR, life: duration, maxLife: duration, color, width });
};

export const addShockwave = spawnShockwave;

export const addArc = (game: Game, x1: number, y1: number, x2: number, y2: number, color: string, width: number, life: number, jitter = 12) => {
  const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
  const segs = 5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const off = rand(-jitter, jitter);
    pts.push({ x: x1 + dx * t + px * off, y: y1 + dy * t + py * off });
  }
  pts.push({ x: x2, y: y2 });
  game.arcs.push({ points: pts, life, maxLife: life, color, width });
};

export const addTelegraph = (
  game: Game, kind: 'circle' | 'line', x: number, y: number, radius: number, duration: number, damage: number, color: string,
  source: 'boss' | 'brute' | 'lightning', opts: { x2?: number; y2?: number; width?: number } = {},
) => {
  const t: Telegraph = {
    id: game.nextId(), kind, x, y, radius, timer: duration, duration, color, damage, source, resolved: false,
    x2: opts.x2, y2: opts.y2, width: opts.width ?? 44,
  };
  game.telegraphs.push(t);
  return t;
};

export const addSlashFx = (game: Game, x: number, y: number, angle: number, arc: number, reach: number, color: string, weaponId: string) => {
  game.slashes.push({ x, y, angle, arc, reach, timer: 0.24, duration: 0.24, color, side: (game.nextId() % 2) * 2 - 1, weaponId });
};

export const addFloat = (game: Game, x: number, y: number, text: string, color = '#f1f5f8', size = 14, crit = false) => {
  if (!game.profile.settings.damageNumbers && !crit && /^[-+]?\d+$/.test(text)) return;
  if (game.floats.length > 140) game.floats.shift();
  game.floats.push({
    x: x + rand(-3, 3), y, vy: crit ? -66 : -52, life: crit ? 1.0 : 0.8, maxLife: crit ? 1.0 : 0.8, text, color, size, crit,
  });
};

// ─────────────────────── zone updates ───────────────────────

const finishThrown = (game: Game, kind: 'grenade' | 'molotov' | 'shock_mine', x: number, y: number) => {
  const run = game.run;
  if (!run) return;
  const rt = run.utilityRt!;
  if (kind === 'grenade') {
    explodeAt(game, x, y, 150, rt.damage, { source: 'grenade', color: '#ffb45e', color2: '#fff1c2', knockback: 260, shake: 10, intensity: 1.1 });
    game.spawnShockwave(x, y, 20, 190, 0.5, '#ffcf8a', 4);
  } else if (kind === 'molotov') {
    const radius = 112;
    const timer = 5.0;
    const dps = rt.damage;
    game.fireZones.push({ x, y, radius, timer, maxTimer: timer, tickTimer: 0.05, dps, tickDamage: dps * 0.25, flameTimer: 0, seed: rand(0, 100) });
    spawnExplosionFx(game, x, y, radius * 0.7, '#ff7a3c', '#ffe3a0', 0.35);
    spawnBurst(game, x, y, 20, '#ff8a3c', 260, 0.6, 'flame');
    game.spawnBurst(x, y, 8, '#3a2c26', 120, 0.7, 'smoke');
    game.addShake(5);
    game.audio.play('explosion', 0.45);
  } else {
    game.mines.push({
      x, y, armTimer: 0.45, radius: 196, triggerRadius: 62, damage: rt.damage, life: 24, seed: rand(0, 100), blink: 0,
    });
    addShockwave(game, x, y, 6, 34, 0.3, '#77e6ff', 2);
    game.audio.play('click');
  }
};

export const updateWorldFx = (game: Game, dt: number) => {
  const run = game.run;
  const p = game.player;
  if (!run) return;
  run.phoenixCooldown = Math.max(0, run.phoenixCooldown - dt);

  // Particles
  let w = 0;
  for (let i = 0; i < game.particles.length; i++) {
    const q = game.particles[i];
    q.life -= dt;
    if (q.life <= 0) continue;
    const drag = Math.exp(-q.drag * dt);
    q.vx *= drag;
    q.vy = q.vy * drag + q.grav * dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.rot += q.vr * dt;
    q.size = Math.max(0.1, q.size + q.grow * dt);
    game.particles[w++] = q;
  }
  game.particles.length = w;

  // Floating text
  w = 0;
  for (const f of game.floats) {
    f.life -= dt;
    if (f.life <= 0) continue;
    f.y += f.vy * dt;
    f.vy *= Math.exp(-2.2 * dt);
    game.floats[w++] = f;
  }
  game.floats.length = w;

  // Corpses
  w = 0;
  for (const c of game.corpses) {
    c.life -= dt;
    if (c.life > 0) game.corpses[w++] = c;
  }
  game.corpses.length = w;

  // Telegraphs
  for (const t of game.telegraphs) {
    t.timer -= dt;
    if (t.timer <= 0 && !t.resolved) {
      t.resolved = true;
      let hitPlayer = false;
      if (t.damage > 0) {
        if (t.kind === 'circle') hitPlayer = dist(p.x, p.y, t.x, t.y) < t.radius + p.radius * 0.45;
        else hitPlayer = segmentCircleHit(t.x, t.y, t.x2 ?? t.x, t.y2 ?? t.y, p.x, p.y, (t.width ?? 44) * 0.55 + p.radius * 0.6);
        if (hitPlayer) damagePlayer(game, t.damage, t.x, t.y, t.source === 'lightning' ? 'lightning' : 'boss');
        // Impact FX
        if (t.kind === 'circle' && t.source === 'lightning') {
          addArc(game, t.x + rand(-76, 76), t.y - 340, t.x, t.y, '#e6f4ff', 5, 0.3, 30);
          addArc(game, t.x + rand(-96, 96), t.y - 300, t.x, t.y, '#9bd7ff', 2.5, 0.24, 38);
          spawnShockwave(game, t.x, t.y, 12, t.radius * 1.35, 0.42, '#cfeaff', 4);
          spawnBurst(game, t.x, t.y, 16, '#d6efff', 280, 0.5, 'spark');
          game.audio.play('shock', 0.8);
          game.addShake(3);
        } else {
          if (t.kind === 'circle') {
            spawnShockwave(game, t.x, t.y, t.radius * 0.25, t.radius * 1.12, 0.38, t.color, 5);
            spawnBurst(game, t.x, t.y, 12, t.color, 240, 0.45, 'flame');
            spawnBurst(game, t.x, t.y, 8, '#5a5048', 140, 0.6, 'dust');
          }
          game.audio.play('boss_slam', 0.55);
          game.addShake(4);
        }
      } else if (t.source === 'boss' && t.color === '#ff6ec7') {
        spawnBurst(game, t.x, t.y, 8, '#ff6ec7', 120, 0.4, 'spark');
      }
    }
  }
  game.telegraphs = game.telegraphs.filter((t) => t.timer > 0);

  // Shockwaves
  w = 0;
  for (const s of game.shockwaves) {
    s.life -= dt;
    if (s.life > 0) game.shockwaves[w++] = s;
  }
  game.shockwaves.length = w;

  // Arcs
  w = 0;
  for (const a of game.arcs) {
    a.life -= dt;
    if (a.life > 0) game.arcs[w++] = a;
  }
  game.arcs.length = w;

  // Explosions
  w = 0;
  for (const e of game.explosions) {
    e.life -= dt;
    if (e.life > 0) game.explosions[w++] = e;
  }
  game.explosions.length = w;

  // Slashes
  w = 0;
  for (const s of game.slashes) {
    s.timer -= dt;
    if (s.timer > 0) game.slashes[w++] = s;
  }
  game.slashes.length = w;

  // Thrown utilities
  w = 0;
  for (const th of game.thrown) {
    th.t += dt / th.duration;
    th.rot += dt * 12;
    const t = clamp(th.t, 0, 1);
    th.x = lerp(th.sx, th.tx, t);
    th.y = lerp(th.sy, th.ty, t);
    if (th.t >= 1) {
      finishThrown(game, th.kind, th.tx, th.ty);
      continue;
    }
    game.thrown[w++] = th;
  }
  game.thrown.length = w;

  // Fire zones
  w = 0;
  for (const z of game.fireZones) {
    z.timer -= dt;
    z.tickTimer -= dt;
    z.flameTimer -= dt;
    if (z.flameTimer <= 0) {
      z.flameTimer = 0.035;
      const a = rand(0, TAU);
      const rr = rand(0, z.radius * 0.9);
      spawnParticle(game, {
        x: z.x + Math.cos(a) * rr, y: z.y + Math.sin(a) * rr, vx: rand(-14, 14), vy: rand(-55, -24), life: rand(0.35, 0.7),
        maxLife: 0.7, size: rand(5, 11), color: Math.random() < 0.4 ? '#ffd36b' : '#ff7a2f', kind: 'flame', drag: 1.2, grav: -30, grow: -8, rot: 0, vr: 0,
      });
      if (Math.random() < 0.25) spawnEmber(game, z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr, 1, '#ffb45e');
    }
    if (z.tickTimer <= 0) {
      z.tickTimer = 0.25;
      for (const e of game.enemies.slice()) {
        if (e.dead || e.boss?.invulnerable) continue;
        if (dist(e.x, e.y, z.x, z.y) - e.radius * 0.4 > z.radius) continue;
        damageEnemy(game, e, z.tickDamage, { source: 'molotov', canHeadshot: false, chainDepth: 2, quiet: true, noKnockback: true, hitX: e.x, hitY: e.y });
        if (!e.dead) {
          if (e.boss) { e.burnTimer = Math.max(e.burnTimer, 0.7); e.burnDps = Math.max(e.burnDps, z.dps * 0.2); }
          else { e.burnTimer = Math.max(e.burnTimer, 1.6); e.burnDps = Math.max(e.burnDps, z.dps * 0.35); }
          e.slowTimer = 0; // fire does not slow
        }
      }
    }
    if (z.timer > 0) game.fireZones[w++] = z;
  }
  game.fireZones.length = w;

  // Shock fields
  w = 0;
  for (const z of game.shockFields) {
    z.timer -= dt;
    z.tickTimer -= dt;
    if (Math.random() < 0.35) {
      const a = rand(0, TAU), rr = rand(0, z.radius * 0.9);
      const x1 = z.x + Math.cos(a) * rr, y1 = z.y + Math.sin(a) * rr;
      const a2 = rand(0, TAU), rr2 = rr + rand(-32, 32);
      addArc(game, x1, y1, z.x + Math.cos(a2) * clamp(rr2, 0, z.radius), z.y + Math.sin(a2) * clamp(rr2, 0, z.radius), '#77e6ff', 1.8, 0.16, 7);
    }
    if (z.tickTimer <= 0) {
      z.tickTimer = 0.5;
      for (const e of game.enemies.slice()) {
        if (e.dead || e.boss?.invulnerable) continue;
        if (dist(e.x, e.y, z.x, z.y) - e.radius * 0.4 > z.radius) continue;
        e.slowTimer = Math.max(e.slowTimer, z.slowTimer);
        e.slowFactor = Math.min(e.slowFactor, z.slow);
        if (z.tickDamage > 0) damageEnemy(game, e, z.tickDamage, { source: 'shock', canHeadshot: false, chainDepth: 2, quiet: true, noKnockback: true, hitX: e.x, hitY: e.y });
        if (!e.boss) e.stunTimer = Math.max(e.stunTimer, 0.35);
      }
    }
    if (z.timer > 0) game.shockFields[w++] = z;
  }
  game.shockFields.length = w;

  // Mines
  w = 0;
  for (const m of game.mines) {
    m.armTimer -= dt;
    m.life -= dt;
    m.blink += dt;
    let triggered = false;
    if (m.armTimer <= 0) {
      for (const e of game.enemies) {
        if (e.dead || e.boss?.invulnerable) continue;
        if (dist(e.x, e.y, m.x, m.y) < m.triggerRadius + e.radius) { triggered = true; break; }
      }
      if (!triggered && m.life <= 0) triggered = true;
    }
    if (triggered) {
      const radius = m.radius;
      spawnShockwave(game, m.x, m.y, 20, radius * 1.08, 0.5, '#77e6ff', 6);
      spawnExplosionFx(game, m.x, m.y, radius * 0.75, '#77e6ff', '#e6fbff', 0.42);
      spawnBurst(game, m.x, m.y, 22, '#8feaff', 300, 0.5, 'shock');
      game.shockFields.push({ x: m.x, y: m.y, radius, timer: 2.6, maxTimer: 2.6, tickTimer: 0.12, tickDamage: 0, slow: 0.42, slowTimer: 0.8, seed: rand(0, 100) });
      for (const e of game.enemies.slice()) {
        if (e.dead || e.boss?.invulnerable) continue;
        if (dist(e.x, e.y, m.x, m.y) - e.radius * 0.4 > radius) continue;
        damageEnemy(game, e, m.damage, { source: 'mine', canHeadshot: false, chainDepth: 2, knockback: 100, angle: Math.atan2(e.y - m.y, e.x - m.x), hitX: e.x, hitY: e.y });
        if (!e.dead) {
          e.slowTimer = Math.max(e.slowTimer, 4.0);
          e.slowFactor = Math.min(e.slowFactor, 0.45);
          e.stunTimer = Math.max(e.stunTimer, e.boss ? 0.8 : 2.2);
        }
      }
      game.audio.play('explosion', 0.6);
      game.audio.play('shock', 0.8);
      game.addShake(6);
      continue;
    }
    if (m.life > 0) game.mines[w++] = m;
  }
  game.mines.length = w;
};

// ─────────────────────── drawing: under entities ───────────────────────

export const drawCorpses = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  const cam = game.cam;
  for (const c of game.corpses) {
    if (c.x < cam.x - cam.viewW / 2 - 80 || c.x > cam.x + cam.viewW / 2 + 80 || c.y < cam.y - cam.viewH / 2 - 80 || c.y > cam.y + cam.viewH / 2 + 80) continue;
    const a = clamp(c.life / 3, 0, 1) * 0.8;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(c.x, c.y);
    // dark pool
    ctx.fillStyle = c.kind === 'boss' ? 'rgba(30,18,16,0.55)' : 'rgba(38,10,14,0.5)';
    ctx.beginPath();
    ctx.ellipse(Math.sin(c.seed) * 8, Math.cos(c.seed * 2) * 8, c.size * (c.kind === 'boss' ? 2.6 : 1.5), c.size * (c.kind === 'boss' ? 1.9 : 1.0), c.seed, 0, TAU);
    ctx.fill();
    if (c.life > 1.4) {
      ctx.rotate(c.angle);
      ctx.fillStyle = mixHex(c.color, '#0c1014', 0.55);
      ctx.beginPath(); ctx.ellipse(0, 0, c.size * 1.1, c.size * 0.68, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = mixHex(c.color, '#0c1014', 0.68);
      ctx.beginPath(); ctx.arc(c.size * 0.7, c.size * 0.2, c.size * 0.42, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(70,14,18,0.6)';
      ctx.beginPath(); ctx.ellipse(-c.size * 0.1, 0, c.size * 0.5, c.size * 0.3, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  void time;
};

export const drawGroundFx = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  // Fire zones base
  for (const z of game.fireZones) {
    const fadeIn = clamp((z.maxTimer - z.timer) / 0.3, 0, 1);
    const fadeOut = clamp(z.timer / 0.8, 0, 1);
    ctx.save();
    ctx.globalAlpha = fadeIn * fadeOut;
    const g = ctx.createRadialGradient(z.x, z.y, z.radius * 0.1, z.x, z.y, z.radius);
    g.addColorStop(0, `rgba(255,120,36,${0.3 + 0.08 * Math.sin(time * 14 + z.seed)})`);
    g.addColorStop(0.6, 'rgba(200,62,18,0.2)');
    g.addColorStop(1, 'rgba(40,12,6,0.05)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(z.x, z.y, z.radius, z.radius * 0.86, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(255,150,70,${0.35 + 0.2 * Math.sin(time * 10 + z.seed)})`;
    ctx.lineWidth = 2.5; ctx.setLineDash([10, 6]);
    ctx.beginPath(); ctx.ellipse(z.x, z.y, z.radius, z.radius * 0.86, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  // Shock fields base
  for (const z of game.shockFields) {
    ctx.save();
    ctx.globalAlpha = clamp(z.timer / 0.9, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(time * 12 + z.seed);
    const g = ctx.createRadialGradient(z.x, z.y, z.radius * 0.15, z.x, z.y, z.radius);
    g.addColorStop(0, `rgba(100,220,255,${0.08 + pulse * 0.08})`);
    g.addColorStop(0.75, 'rgba(70,170,240,0.12)');
    g.addColorStop(1, 'rgba(90,200,255,0.02)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(z.x, z.y, z.radius, z.radius * 0.88, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(130,235,255,${0.4 + pulse * 0.3})`;
    ctx.lineWidth = 2.5; ctx.setLineDash([4, 8]);
    ctx.beginPath(); ctx.ellipse(z.x, z.y, z.radius, z.radius * 0.88, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  // Mines
  for (const m of game.mines) {
    ctx.save();
    ctx.translate(m.x, m.y);
    // armed ring
    const armed = m.armTimer <= 0;
    ctx.strokeStyle = armed ? 'rgba(120,230,255,0.25)' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5; ctx.setLineDash([6, 8]);
    ctx.beginPath(); ctx.ellipse(0, 0, m.triggerRadius, m.triggerRadius * 0.82, 0, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    // body
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(3, 6, 20, 12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#25343c';
    ctx.beginPath(); ctx.ellipse(0, 0, 18, 12, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#5b7480'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#3d5864';
    ctx.beginPath(); ctx.ellipse(0, -3, 11, 6, 0, 0, TAU); ctx.fill();
    // blink light
    const blink = armed ? (Math.sin(m.blink * (8 + Math.min(10, m.life * 0.2))) > 0 ? 1 : 0.2) : (Math.sin(time * 12) > 0 ? 0.8 : 0.25);
    ctx.save(); ctx.shadowColor = '#77e6ff'; ctx.shadowBlur = 12;
    ctx.fillStyle = `rgba(140,240,255,${blink})`;
    ctx.beginPath(); ctx.arc(0, -4, 3.4, 0, TAU); ctx.fill();
    ctx.restore();
    // prongs
    ctx.strokeStyle = '#86a4b2'; ctx.lineWidth = 2;
    for (const a of [0, 2.1, 4.2]) { ctx.beginPath(); ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 8); ctx.lineTo(Math.cos(a) * 19, Math.sin(a) * 13); ctx.stroke(); }
    ctx.restore();
  }
  // Thrown landing markers
  for (const th of game.thrown) {
    const t = clamp(th.t, 0, 1);
    ctx.save();
    ctx.globalAlpha = 0.35 + t * 0.35;
    ctx.strokeStyle = th.kind === 'molotov' ? '#ff8a3c' : th.kind === 'shock_mine' ? '#77e6ff' : '#ffb45e';
    ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.ellipse(th.tx, th.ty, 26 + (1 - t) * 10, 18 + (1 - t) * 7, 0, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.ellipse(th.tx, th.ty, 4, 3, 0, 0, TAU); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
    ctx.restore();
  }
};

// ─────────────────────── drawing: above entities ───────────────────────

const drawTelegraphs = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  for (const t of game.telegraphs) {
    const prog = clamp(1 - t.timer / Math.max(0.01, t.duration), 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(time * 20);
    ctx.save();
    if (t.kind === 'circle') {
      ctx.fillStyle = rgba(t.color, 0.045 + prog * 0.07);
      ctx.beginPath(); ctx.arc(t.x, t.y, t.radius, 0, TAU); ctx.fill();
      // filling centre
      ctx.fillStyle = rgba(t.color, 0.14 + pulse * 0.05);
      ctx.beginPath(); ctx.arc(t.x, t.y, t.radius * prog, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(t.color, 0.7);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(t.x, t.y, t.radius, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba(t.color, 0.32 + pulse * 0.2);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(t.x, t.y, t.radius - 5, 0, TAU); ctx.stroke();
      // cross ticks
      ctx.strokeStyle = rgba(t.color, 0.6); ctx.lineWidth = 2;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
        ctx.beginPath();
        ctx.moveTo(t.x + dx * (t.radius - 9), t.y + dy * (t.radius - 9));
        ctx.lineTo(t.x + dx * (t.radius + 7), t.y + dy * (t.radius + 7));
        ctx.stroke();
      }
    } else {
      const x2 = t.x2 ?? t.x;
      const y2 = t.y2 ?? t.y;
      const w = t.width ?? 44;
      const a = Math.atan2(y2 - t.y, x2 - t.x);
      ctx.translate(t.x, t.y);
      ctx.rotate(a);
      const len = Math.hypot(x2 - t.x, y2 - t.y);
      ctx.fillStyle = rgba(t.color, 0.08 + prog * 0.12);
      ctx.fillRect(0, -w / 2, len, w);
      ctx.fillStyle = rgba(t.color, 0.18 + pulse * 0.08);
      ctx.fillRect(0, -w / 2, len * prog, w);
      ctx.strokeStyle = rgba(t.color, 0.65); ctx.lineWidth = 2.5;
      ctx.strokeRect(0, -w / 2, len, w);
      ctx.fillStyle = rgba(t.color, 0.8);
      ctx.beginPath(); ctx.moveTo(len - 26, -w / 2 - 12); ctx.lineTo(len - 8, 0); ctx.lineTo(len - 26, w / 2 + 12); ctx.lineTo(len - 19, 0); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
};

const drawShockwaves = (ctx: CanvasRenderingContext2D, game: Game) => {
  for (const s of game.shockwaves) {
    const prog = 1 - s.life / s.maxLife;
    const ease = 1 - Math.pow(1 - prog, 3);
    const rad = lerp(s.radius, s.maxRadius, ease);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(s.color, (1 - prog) * 0.75);
    ctx.lineWidth = Math.max(0.5, s.width * (1 - prog * 0.6));
    ctx.beginPath(); ctx.ellipse(s.x, s.y, rad, rad * 0.86, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', (1 - prog) * 0.25);
    ctx.lineWidth = Math.max(0.5, s.width * 0.35);
    ctx.beginPath(); ctx.ellipse(s.x, s.y, rad * 0.97, rad * 0.83, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
};

const drawExplosions = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  for (const e of game.explosions) {
    const prog = 1 - e.life / e.maxLife;
    const ease = 1 - Math.pow(1 - prog, 2.4);
    const rad = e.radius * (0.35 + ease * 0.85);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(e.x, e.y, rad * 0.05, e.x, e.y, rad);
    g.addColorStop(0, rgba('#ffffff', (1 - prog) * 0.85));
    g.addColorStop(0.25, rgba(e.color2, (1 - prog) * 0.7));
    g.addColorStop(0.6, rgba(e.color, (1 - prog) * 0.45));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(e.x, e.y, rad, 0, TAU); ctx.fill();
    // spiky rays
    ctx.strokeStyle = rgba(e.color2, (1 - prog) * 0.55);
    ctx.lineWidth = 3 * (1 - prog) + 0.5;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + e.x * 0.01 + time * 0.2;
      const r1 = rad * (0.55 + ((i * 37) % 10) * 0.03);
      const r2 = rad * (0.95 + ((i * 13) % 7) * 0.02);
      ctx.beginPath(); ctx.moveTo(e.x + Math.cos(a) * r1, e.y + Math.sin(a) * r1); ctx.lineTo(e.x + Math.cos(a) * r2, e.y + Math.sin(a) * r2); ctx.stroke();
    }
    ctx.restore();
  }
};

const drawArcs = (ctx: CanvasRenderingContext2D, game: Game) => {
  for (const a of game.arcs) {
    const alpha = clamp(a.life / a.maxLife, 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = a.color; ctx.shadowBlur = 12;
    ctx.strokeStyle = rgba(a.color, alpha);
    ctx.lineWidth = a.width;
    ctx.beginPath();
    a.points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', alpha * 0.8);
    ctx.lineWidth = Math.max(0.8, a.width * 0.4);
    ctx.stroke();
    ctx.restore();
  }
};

const drawSlashes = (ctx: CanvasRenderingContext2D, game: Game) => {
  for (const s of game.slashes) {
    const prog = 1 - s.timer / s.duration;
    const alpha = clamp(1 - prog, 0, 1);
    const sweep = s.arc;
    const easeOut = 1 - Math.pow(1 - prog, 2);
    // For a sweeping crescent, draw an arc segment that rotates from start toward the end
    const start = s.angle - (sweep / 2);
    const end = start + sweep * easeOut;
    const startBack = Math.max(start, end - sweep * 0.72);
    const rad = s.reach * (0.76 + prog * 0.2);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.globalCompositeOperation = 'lighter';
    // wide faint sector
    const g = ctx.createRadialGradient(0, 0, rad * 0.3, 0, 0, rad + 14);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.72, rgba(s.color, alpha * 0.16));
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, rad + 12, startBack, end); ctx.closePath(); ctx.fill();
    // bright blade trail
    ctx.strokeStyle = rgba(s.color, alpha * 0.85);
    ctx.lineWidth = 8 * (1 - prog * 0.6);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, rad, startBack, end); ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', alpha * 0.9);
    ctx.lineWidth = 2.5 * (1 - prog * 0.4);
    ctx.beginPath(); ctx.arc(0, 0, rad + 3, startBack + 0.06, end); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.restore();
  }
};

const drawThrown = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  for (const th of game.thrown) {
    const t = clamp(th.t, 0, 1);
    const z = Math.sin(t * Math.PI) * th.arc;
    // shadow on ground
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(th.x, th.y + 4, 8 + z * 0.04, 4, 0, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(th.x, th.y - z);
    ctx.rotate(th.rot);
    if (th.kind === 'grenade') {
      ctx.fillStyle = '#4e5a44';
      ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 9, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#1c2218'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = '#8b7c4d'; ctx.fillRect(-3.5, -12, 7, 5);
      ctx.strokeStyle = '#c7b26e'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(4, -10, 4, -1.2, 1.4); ctx.stroke();
    } else if (th.kind === 'molotov') {
      ctx.fillStyle = '#5a6a48';
      ctx.beginPath(); ctx.roundRect(-5, -8, 10, 18, 3); ctx.fill();
      ctx.strokeStyle = '#1d2418'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = '#b85a2f'; ctx.fillRect(-2.5, -14, 5, 7);
      ctx.fillStyle = '#ffd36b';
      ctx.beginPath(); ctx.ellipse(0, -17, 3 + Math.sin(time * 20) * 0.8, 5, 0, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = '#2e4450';
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 7, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#7fbfd0'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#8feaff';
      ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
};

const drawParticles = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  for (const q of game.particles) {
    const k = clamp(q.life / q.maxLife, 0, 1);
    switch (q.kind) {
      case 'spark':
      case 'ember':
      case 'muzzle': {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const sz = q.kind === 'muzzle' ? q.size * (0.4 + k) : q.size * (0.5 + k * 0.8);
        ctx.fillStyle = rgba(q.color, k * (q.kind === 'muzzle' ? 0.85 : 0.95));
        ctx.beginPath(); ctx.arc(q.x, q.y, sz, 0, TAU); ctx.fill();
        if (q.kind === 'spark' && q.vx * q.vx + q.vy * q.vy > 2500) {
          ctx.strokeStyle = rgba(q.color, k * 0.8); ctx.lineWidth = Math.max(1, sz * 0.7);
          ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 0.022, q.y - q.vy * 0.022); ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'flame': {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, Math.max(1, q.size));
        g.addColorStop(0, rgba('#fff1c2', k * 0.75));
        g.addColorStop(0.4, rgba(q.color, k * 0.65));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(1, q.size), 0, TAU); ctx.fill();
        ctx.restore();
        break;
      }
      case 'smoke': {
        ctx.fillStyle = rgba(q.color, k * 0.4);
        ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(1, q.size), 0, TAU); ctx.fill();
        break;
      }
      case 'dust': {
        ctx.fillStyle = rgba(q.color, k * 0.55);
        ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(1, q.size), 0, TAU); ctx.fill();
        break;
      }
      case 'blood': {
        ctx.fillStyle = rgba(q.color, Math.min(1, k * 1.4) * 0.9);
        ctx.beginPath(); ctx.ellipse(q.x, q.y, q.size, q.size * 0.7, q.rot, 0, TAU); ctx.fill();
        break;
      }
      case 'acid': {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = rgba(q.color, k * 0.85);
        ctx.beginPath(); ctx.arc(q.x, q.y, q.size, 0, TAU); ctx.fill();
        ctx.restore();
        break;
      }
      case 'heal': {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(q.color, k); ctx.lineWidth = 2.2;
        const s = q.size;
        ctx.beginPath(); ctx.moveTo(q.x - s, q.y); ctx.lineTo(q.x + s, q.y); ctx.moveTo(q.x, q.y - s); ctx.lineTo(q.x, q.y + s); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'shock': {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(q.color, k); ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(q.x - 5, q.y + 4); ctx.lineTo(q.x, q.y - 4); ctx.lineTo(q.x + 4, q.y + 3); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'ring': {
        const rad = q.size + (1 - k) * q.grow;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(q.color, k * 0.9);
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(0.5, rad), 0, TAU); ctx.stroke();
        if (q.color === '#ffb347') {
          ctx.strokeStyle = rgba(q.color, k * 0.85); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(q.x - rad - 3, q.y); ctx.lineTo(q.x - rad * 0.4, q.y); ctx.moveTo(q.x + rad * 0.4, q.y); ctx.lineTo(q.x + rad + 3, q.y); ctx.moveTo(q.x, q.y - rad - 3); ctx.lineTo(q.x, q.y - rad * 0.4); ctx.moveTo(q.x, q.y + rad * 0.4); ctx.lineTo(q.x, q.y + rad + 3); ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'casing': {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.rot);
        ctx.fillStyle = rgba(q.color, Math.min(1, k * 2));
        ctx.fillRect(-2.5, -1, 5, 2);
        ctx.restore();
        break;
      }
      case 'glass': {
        ctx.fillStyle = rgba(q.color, k * 0.75);
        ctx.beginPath(); ctx.moveTo(q.x - q.size, q.y); ctx.lineTo(q.x, q.y - q.size); ctx.lineTo(q.x + q.size, q.y + q.size * 0.4); ctx.closePath(); ctx.fill();
        break;
      }
      case 'petal': {
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot);
        ctx.fillStyle = rgba(q.color, k * 0.65);
        ctx.beginPath(); ctx.ellipse(0, 0, q.size, q.size * 0.45, 0, 0, TAU); ctx.fill();
        ctx.restore();
        break;
      }
      case 'portal': {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(q.color, k * 0.8); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.size + (1 - k) * q.grow, 0, TAU); ctx.stroke();
        ctx.restore();
        break;
      }
    }
  }
  void time;
};

const drawFloats = (ctx: CanvasRenderingContext2D, game: Game) => {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const f of game.floats) {
    const k = clamp(f.life / f.maxLife, 0, 1);
    const inP = clamp((1 - k) * 7, 0, 1);
    const scale = f.crit ? 0.75 + inP * 0.35 : 1;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = clamp(k * 1.6, 0, 1);
    ctx.font = f.crit ? `900 ${f.size}px "Barlow Condensed", sans-serif` : `700 ${f.size}px "Barlow Condensed", sans-serif`;
    if (f.crit) { ctx.shadowColor = f.color; ctx.shadowBlur = 12; }
    ctx.lineWidth = f.crit ? 4 : 3;
    ctx.strokeStyle = 'rgba(6,9,13,0.85)';
    ctx.strokeText(f.text, 0, 0);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
};

const drawDrone = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  const dr = game.drone;
  if (!dr.active) return;
  // tether line to player
  ctx.save();
  const p = game.player;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(dr.x + 4, dr.y + 24, 16, 6, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(130,235,255,0.2)'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 6]);
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(dr.x, dr.y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.translate(dr.x, dr.y);
  const tilt = clamp(-p.vx * 0.0006, -0.2, 0.2);
  ctx.rotate(tilt);
  // rotors
  ctx.fillStyle = 'rgba(150,230,255,0.22)';
  for (const [rx, ry] of [[-16, -8], [16, -8], [-16, 9], [16, 9]] as [number, number][]) {
    ctx.beginPath(); ctx.ellipse(rx, ry, 10 + Math.sin(time * 40 + rx) * 1.5, 3.5, 0, 0, TAU); ctx.fill();
  }
  ctx.strokeStyle = '#4b6470'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-14, -7); ctx.lineTo(14, 7); ctx.moveTo(14, -7); ctx.lineTo(-14, 7); ctx.stroke();
  // body
  ctx.fillStyle = '#22333d';
  ctx.beginPath(); ctx.roundRect(-12, -8, 24, 16, 5); ctx.fill();
  ctx.strokeStyle = '#6f9aae'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#34505d';
  ctx.beginPath(); ctx.roundRect(-7, -5, 14, 10, 3); ctx.fill();
  // eye
  const pulse = 0.6 + 0.4 * Math.sin(time * 8);
  ctx.save(); ctx.shadowColor = '#8ef0ff'; ctx.shadowBlur = 12;
  ctx.fillStyle = `rgba(150,240,255,${pulse})`;
  ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, TAU); ctx.fill();
  ctx.restore();
  // gun barrel
  ctx.fillStyle = '#7b98a6'; ctx.fillRect(8, -2, 12, 4);
  // battery ring
  ctx.strokeStyle = 'rgba(8,12,16,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 23, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#8ef0ff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 23, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(dr.timer / dr.maxTimer, 0, 1)); ctx.stroke();
  ctx.restore();
};

export const drawTopFx = (ctx: CanvasRenderingContext2D, game: Game, time: number) => {
  drawTelegraphs(ctx, game, time);
  drawShockwaves(ctx, game);
  drawThrown(ctx, game, time);
  drawDrone(ctx, game, time);
  drawSlashes(ctx, game);
  drawExplosions(ctx, game, time);
  drawArcs(ctx, game);
  drawParticles(ctx, game, time);
  drawFloats(ctx, game);
};

// ─────────────────────── dynamic lights for the lighting pass ───────────────────────

export const collectDynamicLights = (game: Game) => {
  const lights: { x: number; y: number; radius: number; color: string; strength: number }[] = [];
  const p = game.player;
  const run = game.run;
  if (!run) return lights;
  for (const key of ['primary', 'secondary'] as const) {
    const slot = run[key];
    if (slot.muzzleFlash > 0.05) {
      const rt = run.guns![key];
      const ang = p.aimAngle;
      lights.push({ x: p.x + Math.cos(ang) * 48, y: p.y + Math.sin(ang) * 48, radius: 260, color: rt.color, strength: clamp(slot.muzzleFlash, 0, 1) * 1.05 });
    }
  }
  for (const q of game.projectiles) {
    if (q.kind === 'shock' || q.kind === 'ring' || q.kind === 'drone') {
      lights.push({ x: q.x, y: q.y, radius: 90, color: q.color, strength: 0.6 });
    }
  }
  for (const e of game.explosions) {
    const k = clamp(e.life / e.maxLife, 0, 1);
    lights.push({ x: e.x, y: e.y, radius: e.radius * (1.7 + (1 - k) * 1.1), color: e.color2, strength: k * 1.0 });
  }
  for (const z of game.fireZones) {
    lights.push({ x: z.x, y: z.y, radius: z.radius * 2.0, color: '#ff9a4a', strength: 0.72 + 0.08 * Math.sin(game.time * 12 + z.seed) });
  }
  for (const z of game.shockFields) {
    lights.push({ x: z.x, y: z.y, radius: z.radius * 1.3, color: '#77e6ff', strength: 0.55 });
  }
  for (const m of game.mines) lights.push({ x: m.x, y: m.y, radius: 80, color: '#77e6ff', strength: 0.5 });
  for (const t of game.telegraphs) {
    if (t.damage > 0 || t.color === '#ff6ec7') lights.push({ x: t.x, y: t.y, radius: t.kind === 'circle' ? t.radius * 1.2 : 100, color: t.color, strength: 0.35 });
  }
  const dr = game.drone;
  if (dr.active) lights.push({ x: dr.x, y: dr.y, radius: 110, color: '#8ef0ff', strength: 0.6 });
  for (const e of game.enemies) {
    if (e.dead) continue;
    if (e.boss) {
      const ph = e.boss.phase;
      const col = e.boss.id === 'origin' ? (ph >= 3 ? '#ff6b55' : '#ffe6a6') : e.boss.def.accent;
      lights.push({ x: e.x, y: e.y, radius: e.radius * 3.4, color: col, strength: 0.6 * clamp(e.boss.alpha, 0, 1) });
    } else if (e.kind === 'elite') {
      lights.push({ x: e.x, y: e.y, radius: 90, color: e.eliteVariant === 'aegis' ? '#ffd460' : '#ff8a4a', strength: 0.5 });
    } else if (e.kind === 'spitter' && e.spitWindup > 0) {
      lights.push({ x: e.x, y: e.y, radius: 80, color: '#ff6ee0', strength: 0.45 });
    }
  }
  for (const pk of game.pickups) {
    if (pk.kind === 'charm_gold') lights.push({ x: pk.x, y: pk.y, radius: 74, color: '#ffd24a', strength: 0.55 });
    else if (pk.kind === 'head') lights.push({ x: pk.x, y: pk.y, radius: 50, color: '#9dff7a', strength: 0.36 });
    else if (pk.kind === 'health') lights.push({ x: pk.x, y: pk.y, radius: 58, color: '#70f0b0', strength: 0.46 });
    else if (pk.kind === 'ammo') lights.push({ x: pk.x, y: pk.y, radius: 54, color: '#ffc46a', strength: 0.42 });
    else if (pk.kind === 'charm_green') lights.push({ x: pk.x, y: pk.y, radius: 46, color: '#69f09a', strength: 0.32 });
    else if (pk.kind === 'charm_red') lights.push({ x: pk.x, y: pk.y, radius: 52, color: '#ff4f5e', strength: 0.38 });
  }
  for (const q of game.enemyProjectiles) lights.push({ x: q.x, y: q.y, radius: 65, color: q.color, strength: 0.55 });
  for (const th of game.thrown) lights.push({ x: th.x, y: th.y, radius: 60, color: th.kind === 'molotov' ? '#ff8a3c' : th.kind === 'shock_mine' ? '#77e6ff' : '#ffb45e', strength: 0.4 });
  return lights;
};
