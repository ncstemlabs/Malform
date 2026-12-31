import type { WeatherKind } from '../core/types';
import type { GraphicsQuality } from '../core/storage';
import { clamp, lerp, rand } from '../core/utils';

export interface WeatherParams {
  rain: number;
  wet: number;
  fog: number;
  cloud: number;
  storm: number;
  wind: number;
}

export interface WeatherDef {
  label: string;
  blurb: string;
  eventTag: string;
  effect: string;
  params: WeatherParams;
}

export const WEATHER_DEFS: Record<WeatherKind, WeatherDef> = {
  clear: { label: 'CLEAR', blurb: 'No effect on you', eventTag: 'CALM', effect: 'The skies open up. No effect on you: full visibility and steady footing.', params: { rain: 0, wet: 0.12, fog: 0, cloud: 0.05, storm: 0, wind: 0.18 } },
  overcast: { label: 'OVERCAST', blurb: 'Clouds only · no effect', eventTag: 'CLOUD COVER', effect: 'Heavy clouds roll in. No effect on you, but rain may follow.', params: { rain: 0.04, wet: 0.4, fog: 0.08, cloud: 0.68, storm: 0, wind: 0.34 } },
  rain: { label: 'RAIN', blurb: 'YOU: +8% speed · slippery', eventTag: 'RAIN', effect: 'Rain: you move 8% faster on wet streets, but you slide and stop slower. Storms can follow.', params: { rain: 0.72, wet: 1, fog: 0.14, cloud: 0.82, storm: 0, wind: 0.55 } },
  storm: { label: 'THUNDERSTORM', blurb: 'YOU: +35% spread · lightning', eventTag: 'SEVERE', effect: 'Thunderstorm: lightning hits infected and can strike you. Wind widens your weapon spread by up to 35%.', params: { rain: 1, wet: 1, fog: 0.18, cloud: 0.96, storm: 1, wind: 0.92 } },
  fog: { label: 'FOG', blurb: 'YOU: −20% target range', eventTag: 'LOW VISIBILITY', effect: 'Fog: dense fog cuts your targeting and shooting range by 20%. Threats appear late.', params: { rain: 0.06, wet: 0.7, fog: 1, cloud: 0.62, storm: 0, wind: 0.1 } },
};

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface Splash {
  x: number;
  y: number;
  r: number;
  life: number;
  max: number;
}

/** Seconds into a fresh run before the first weather event (rain) arrives. */
const OPENING_WEATHER_DELAY = 16;

export class WeatherSystem {
  current: WeatherKind = 'clear';
  target: WeatherKind = 'clear';
  time = 0;
  phaseTimer = 0;
  phaseDuration = OPENING_WEATHER_DELAY;
  transition = 1;
  transitionSpeed = 1 / 12;
  params: WeatherParams = { ...WEATHER_DEFS.clear.params };
  wetness = 0.12;
  lightningFlash = 0;
  lightningTimer = 4;
  lightningBolt: { pts: { x: number; y: number }[]; life: number } | null = null;
  /** Set when the weather changes so the game can announce the event once. */
  private event: WeatherKind | null = null;
  private drops: RainDrop[] = [];
  private splashes: Splash[] = [];
  private splashTimer = 0;
  private forced: boolean;
  private transitions = 0;

  constructor(initial: WeatherKind = 'clear', forced = false) {
    this.current = initial;
    this.target = initial;
    this.params = { ...WEATHER_DEFS[initial].params };
    this.wetness = this.params.wet;
    this.forced = forced;
    this.phaseDuration = OPENING_WEATHER_DELAY;
  }

  /** Resets to clear weather. firstEventDelay is the seconds until the first weather event (rain). */
  reset(firstEventDelay = OPENING_WEATHER_DELAY) {
    if (this.forced) return;
    this.current = 'clear';
    this.target = 'clear';
    this.params = { ...WEATHER_DEFS.clear.params };
    this.wetness = 0.12;
    this.phaseTimer = 0;
    this.phaseDuration = firstEventDelay;
    this.transition = 1;
    this.lightningFlash = 0;
    this.lightningTimer = 5;
    this.lightningBolt = null;
    this.transitions = 0;
    this.event = null;
  }

  setImmediate(kind: WeatherKind) {
    this.current = kind;
    this.target = kind;
    this.params = { ...WEATHER_DEFS[kind].params };
    this.wetness = this.params.wet;
    this.transition = 1;
    this.event = null;
  }

  /** Returns the weather kind that just started, once per change. */
  takeEvent(): WeatherKind | null {
    const ev = this.event;
    this.event = null;
    return ev;
  }

  get label() {
    return WEATHER_DEFS[this.target].label;
  }

  get blurb() {
    return WEATHER_DEFS[this.target].blurb;
  }

  private chooseNext() {
    const options: [WeatherKind, number][] = [
      ['clear', 1.1], ['overcast', 1.5], ['rain', 1.8], ['storm', 1.2], ['fog', 0.95],
    ].filter(([k]) => k !== this.target) as [WeatherKind, number][];
    if (this.transitions === 0) {
      // Rain is the opening weather event: it looks alive and speeds the survivor up 8%.
      this.startTransition('rain');
      this.transitions++;
      return;
    }
    let total = 0;
    for (const [, w] of options) total += w;
    let r = Math.random() * total;
    let pick: WeatherKind = options[0][0];
    for (const [k, w] of options) {
      r -= w;
      if (r <= 0) { pick = k; break; }
    }
    this.startTransition(pick);
    this.transitions++;
  }

  private startTransition(kind: WeatherKind) {
    this.current = this.target;
    this.target = kind;
    this.transition = 0;
    this.phaseTimer = 0;
    this.phaseDuration = rand(38, 58);
    this.event = kind;
  }

  /** Returns true when a lightning strike starts this frame (for thunder audio). */
  update(dt: number): boolean {
    this.time += dt;
    let struck = false;
    if (!this.forced) {
      this.phaseTimer += dt;
      if (this.phaseTimer >= this.phaseDuration && this.transition >= 1) this.chooseNext();
    }
    if (this.transition < 1) {
      this.transition = Math.min(1, this.transition + dt * this.transitionSpeed);
      const from = WEATHER_DEFS[this.current].params;
      const to = WEATHER_DEFS[this.target].params;
      const t = this.transition * this.transition * (3 - 2 * this.transition);
      this.params = {
        rain: lerp(from.rain, to.rain, t), wet: lerp(from.wet, to.wet, t), fog: lerp(from.fog, to.fog, t),
        cloud: lerp(from.cloud, to.cloud, t), storm: lerp(from.storm, to.storm, t), wind: lerp(from.wind, to.wind, t),
      };
    } else {
      this.params = { ...WEATHER_DEFS[this.target].params };
    }
    // Pavement stays wet for a while after rain stops.
    const wetTarget = this.params.wet;
    if (this.wetness < wetTarget) this.wetness = Math.min(wetTarget, this.wetness + dt * (0.045 + this.params.rain * 0.09));
    else this.wetness = Math.max(wetTarget, this.wetness - dt * 0.009);

    // Lightning
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
    if (this.lightningBolt) {
      this.lightningBolt.life -= dt;
      if (this.lightningBolt.life <= 0) this.lightningBolt = null;
    }
    if (this.params.storm > 0.55) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = rand(2.4, 5.6) / clamp(this.params.storm, 0.6, 1);
        this.lightningFlash = 1;
        struck = true;
        const startX = rand(0.15, 0.85);
        const pts: { x: number; y: number }[] = [];
        let x = startX;
        for (let i = 0; i <= 10; i++) {
          pts.push({ x: x * 1600, y: (i / 10) * 1000 });
          x += rand(-0.035, 0.035) + this.params.wind * 0.012;
        }
        this.lightningBolt = { pts, life: 0.22 };
      }
    } else {
      this.lightningTimer = Math.min(this.lightningTimer, 1.5);
    }
    return struck;
  }

  /** Subtract from world lighting darkness. */
  get darknessModifier() {
    return 0.62 + this.params.cloud * 0.08 + this.params.fog * 0.1 + this.params.rain * 0.04 - this.lightningFlash * 0.25;
  }

  renderOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number, time: number, camX = 0, camY = 0, quality: GraphicsQuality = 'high') {
    const p = this.params;
    const density = quality === 'low' ? 0.42 : quality === 'medium' ? 0.72 : 1;
    const fogBanks = quality === 'low' ? 2 : quality === 'medium' ? 4 : 6;
    // Low clouds / tint
    if (p.cloud > 0.02) {
      ctx.fillStyle = `rgba(24,38,52,${p.cloud * 0.14})`;
      ctx.fillRect(0, 0, w, h);
    }
    // Rain streaks
    if (p.rain > 0.03) {
      const target = Math.floor((60 + p.rain * 260) * density);
      while (this.drops.length < target) {
        this.drops.push({ x: rand(-100, w + 100), y: rand(-h, h), len: rand(12, 26), speed: rand(950, 1500), alpha: rand(0.12, 0.36) });
      }
      if (this.drops.length > target) this.drops.length = target;
      const windX = -p.wind * 240;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.1;
      // Batch streaks into three alpha lanes (3 strokes per frame instead of one per drop).
      const lanes = [new Path2D(), new Path2D(), new Path2D()];
      for (let i = 0; i < this.drops.length; i++) {
        const d = this.drops[i];
        d.y += (d.speed + p.rain * 300) * dt;
        d.x += windX * dt;
        if (d.y > h + 30) { d.y = rand(-80, -10); d.x = rand(-40, w + 160); }
        if (d.x < -60) d.x += w + 120;
        if (d.x > w + 60) d.x -= w + 120;
        const path = lanes[i % 3];
        path.moveTo(d.x, d.y);
        path.lineTo(d.x + (windX / 1100) * d.len, d.y + d.len);
      }
      for (let lane = 0; lane < 3; lane++) {
        ctx.strokeStyle = `rgba(185,215,240,${(0.17 + lane * 0.09) * (0.45 + p.rain * 0.55)})`;
        ctx.stroke(lanes[lane]);
      }
      ctx.restore();

      // small splashes in screen space (sparser on lower presets)
      if (quality !== 'low') {
        this.splashTimer -= dt;
        if (this.splashTimer <= 0) {
          this.splashTimer = 0.04 / Math.max(0.3, p.rain * density);
          this.splashes.push({ x: ((camX * 0.37 + time * 53) % w + w) % w * 0.97 + w * 0.015 + rand(-20, 20), y: ((camY * 0.29 + time * 31) % h + h) % h * 0.94 + h * 0.03 + rand(-20, 20), r: rand(2, 5), life: 0, max: rand(0.25, 0.45) });
          if (this.splashes.length > 60) this.splashes.shift();
        }
        ctx.strokeStyle = `rgba(200,225,245,${0.22 * p.rain})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const s of this.splashes) {
          s.life += dt;
          const t = s.life / s.max;
          ctx.moveTo(s.x + s.r * (0.6 + t * 1.8), s.y);
          ctx.ellipse(s.x, s.y, s.r * (0.6 + t * 1.8), s.r * (0.3 + t * 0.8), 0, 0, Math.PI * 2);
        }
        ctx.stroke();
        this.splashes = this.splashes.filter((s) => s.life < s.max);
      } else {
        this.splashes.length = 0;
      }
    } else {
      this.drops.length = 0;
    }

    // Fog: layered haze plus drifting banks; visibility falls with fog strength.
    if (p.fog > 0.03) {
      ctx.save();
      ctx.fillStyle = `rgba(148,168,172,${0.13 * p.fog})`;
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2 + Math.sin(time * 0.03) * 10;
      const cy = h / 2;
      const g = ctx.createRadialGradient(cx, cy, 120, cx, cy, Math.max(w, h) * 0.62);
      g.addColorStop(0, 'rgba(160,180,184,0)');
      g.addColorStop(0.45, `rgba(160,180,184,${0.16 * p.fog})`);
      g.addColorStop(1, `rgba(120,144,152,${0.58 * p.fog})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < fogBanks; i++) {
        const bx = ((i * 317 + time * (9 + i * 2.2) - camX * 0.15) % (w + 500) + (w + 500)) % (w + 500) - 250;
        const by = h * (0.16 + ((i * 0.173) % 0.7)) + Math.sin(time * 0.17 + i) * 22;
        const rad = 230 + (i % 3) * 90;
        const fg = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
        fg.addColorStop(0, `rgba(178,196,198,${0.12 * p.fog})`);
        fg.addColorStop(1, 'rgba(178,196,198,0)');
        ctx.fillStyle = fg;
        ctx.fillRect(bx - rad, by - rad, rad * 2, rad * 2);
      }
      ctx.restore();
    }

    // Lightning: flash + bolt
    if (this.lightningFlash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `rgba(180,210,255,${this.lightningFlash * (0.2 + p.storm * 0.22)})`;
      ctx.fillRect(0, 0, w, h);
      if (this.lightningBolt) {
        const pts = this.lightningBolt.pts;
        const sx = w / 1600;
        const sy = h / 1000;
        ctx.strokeStyle = `rgba(220,238,255,${Math.min(1, this.lightningBolt.life * 5)})`;
        ctx.lineWidth = 3.2;
        ctx.shadowColor = '#9cc8ff';
        ctx.shadowBlur = 22;
        ctx.beginPath();
        pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x * sx, pt.y * sy) : ctx.lineTo(pt.x * sx, pt.y * sy)));
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
