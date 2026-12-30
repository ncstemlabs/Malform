import { clamp, rgba, smoothstep } from '../core/utils';
import type { WeatherSystem } from '../systems/weather';
import type { WorldData } from './world';
import type { CameraView } from './renderer';
import { lightStrength } from './renderer';
import type { GraphicsQuality } from '../core/storage';

export interface DynamicLight {
  x: number;
  y: number;
  radius: number;
  color: string;
  strength: number;
  type?: 'flare' | 'ambient';
}

export interface LightingOpts {
  world: WorldData;
  weather: WeatherSystem;
  playerX: number;
  playerY: number;
  aimAngle: number;
  flashlightRange: number;
  dynamicLights: DynamicLight[];
  cam: CameraView;
  screenW: number;
  screenH: number;
  time: number;
  quality?: GraphicsQuality;
}

let lightCanvas: HTMLCanvasElement | null = null;

const ensureLightCanvas = (w: number, h: number) => {
  if (!lightCanvas) lightCanvas = document.createElement('canvas');
  const cw = Math.max(1, Math.round(w));
  const ch = Math.max(1, Math.round(h));
  if (lightCanvas.width !== cw || lightCanvas.height !== ch) {
    lightCanvas.width = cw;
    lightCanvas.height = ch;
  }
  return lightCanvas;
};

const cutRadial = (
  lctx: CanvasRenderingContext2D, x: number, y: number, radius: number, strength: number,
) => {
  if (radius <= 0 || strength <= 0) return;
  const g = lctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, `rgba(0,0,0,${strength})`);
  g.addColorStop(0.45, `rgba(0,0,0,${strength * 0.62})`);
  g.addColorStop(0.78, `rgba(0,0,0,${strength * 0.22})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  lctx.fillStyle = g;
  lctx.beginPath();
  lctx.arc(x, y, radius, 0, Math.PI * 2);
  lctx.fill();
};

/** Cut a directional cone out of the darkness mask (vehicle headlights). */
const cutCone = (
  lctx: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, spread: number, strength: number,
) => {
  if (len <= 0 || strength <= 0) return;
  lctx.save();
  lctx.translate(x, y);
  lctx.rotate(angle);
  lctx.beginPath();
  lctx.moveTo(0, 0);
  lctx.arc(0, 0, len, -spread, spread);
  lctx.closePath();
  lctx.clip();
  const g = lctx.createRadialGradient(0, 0, 6, 0, 0, len);
  g.addColorStop(0, `rgba(0,0,0,${strength})`);
  g.addColorStop(0.4, `rgba(0,0,0,${strength * 0.74})`);
  g.addColorStop(0.76, `rgba(0,0,0,${strength * 0.32})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  lctx.fillStyle = g;
  lctx.fillRect(0, -len, len * 2, len * 2);
  lctx.restore();
};

/** Additive light cone used for bloom on headlight beams. */
const bloomCone = (
  ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, spread: number, color: string, alpha: number,
) => {
  if (len <= 0 || alpha <= 0.004) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, len, -spread, spread);
  ctx.closePath();
  ctx.clip();
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, len);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.35, rgba(color, alpha * 0.5));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, -len, len * 2, len * 2);
  ctx.restore();
};

export const renderLighting = (ctx: CanvasRenderingContext2D, o: LightingOpts) => {
  const { world, weather, cam, screenW, screenH, time } = o;
  const quality: GraphicsQuality = o.quality ?? 'high';
  // The darkness mask is soft and low-frequency, so render it at reduced resolution and upscale it once.
  // This cuts full-screen fill cost by ~44% on high and ~75% on medium/low with no visible loss.
  const ls = quality === 'high' ? 0.75 : 0.5;
  const lc = ensureLightCanvas(screenW * ls, screenH * ls);
  const lctx = lc.getContext('2d')!;
  lctx.setTransform(ls, 0, 0, ls, 0, 0);
  lctx.clearRect(0, 0, screenW, screenH);
  lctx.globalCompositeOperation = 'source-over';
  const darkness = clamp(weather.darknessModifier, 0.4, 0.86);
  lctx.fillStyle = `rgba(4,8,15,${darkness})`;
  lctx.fillRect(0, 0, screenW, screenH);

  const project = (wx: number, wy: number) => ({
    x: (wx - cam.x) * cam.zoom + screenW / 2 + cam.shakeX,
    y: (wy - cam.y) * cam.zoom + screenH / 2 + cam.shakeY,
  });
  const pScreen = project(o.playerX, o.playerY);
  const viewL = cam.x - cam.viewW / 2 - 100;
  const viewR = cam.x + cam.viewW / 2 + 100;
  const viewT = cam.y - cam.viewH / 2 - 100;
  const viewB = cam.y + cam.viewH / 2 + 100;

  lctx.globalCompositeOperation = 'destination-out';

  // Player aura (the survivor carries a faint pool of personal light)
  cutRadial(lctx, pScreen.x, pScreen.y, (quality === 'low' ? 270 : 300) * cam.zoom, 0.95);

  // Flashlight cone aimed at the current threat
  lctx.save();
  lctx.translate(pScreen.x, pScreen.y);
  lctx.rotate(o.aimAngle);
  const coneLen = clamp(o.flashlightRange * 0.8, 300, 520) * cam.zoom;
  lctx.beginPath();
  lctx.moveTo(0, 0);
  lctx.arc(0, 0, coneLen, -0.36, 0.36);
  lctx.closePath();
  lctx.clip();
  const cone = lctx.createRadialGradient(0, 0, 20 * cam.zoom, 0, 0, coneLen);
  cone.addColorStop(0, 'rgba(0,0,0,0.72)');
  cone.addColorStop(0.55, 'rgba(0,0,0,0.44)');
  cone.addColorStop(1, 'rgba(0,0,0,0)');
  lctx.fillStyle = cone;
  lctx.fillRect(0, -coneLen, coneLen, coneLen * 2);
  lctx.restore();

  // Static city lights
  for (const l of world.lights) {
    if (l.x + l.radius < viewL || l.x - l.radius > viewR || l.y + l.radius < viewT || l.y - l.radius > viewB) continue;
    const strength = lightStrength(l, time);
    if (strength <= 0.01) continue;
    const p = project(l.x, l.y);
    if (l.kind === 'headlight') {
      cutCone(lctx, p.x, p.y, l.dir ?? 0, l.radius * 1.05 * cam.zoom, 0.4, Math.min(0.95, 0.84 * l.intensity * strength));
    } else {
      cutRadial(lctx, p.x, p.y, l.radius * cam.zoom, Math.min(0.96, 0.82 * l.intensity * strength));
    }
  }

  // Dynamic lights (explosions, fire, muzzle flashes, boss glow, pickups)
  for (const d of o.dynamicLights) {
    if (d.x + d.radius < viewL || d.x - d.radius > viewR || d.y + d.radius < viewT || d.y - d.radius > viewB) continue;
    const p = project(d.x, d.y);
    cutRadial(lctx, p.x, p.y, d.radius * cam.zoom, clamp(d.strength, 0, 1));
  }

  // Composite darkness onto the scene
  lctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lc, 0, 0, screenW, screenH);

  // Coloured bloom from lights (skipped entirely on the low preset)
  if (quality !== 'low') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // Static lamps: coloured halos and headlight beams
    for (const l of world.lights) {
      if (l.x + l.radius < viewL || l.x - l.radius > viewR || l.y + l.radius < viewT || l.y - l.radius > viewB) continue;
      const strength = lightStrength(l, time);
      if (strength <= 0.01) continue;
      const p = project(l.x, l.y);
      if (l.kind === 'headlight') {
        bloomCone(ctx, p.x, p.y, l.dir ?? 0, l.radius * 1.08 * cam.zoom, 0.4, l.color, 0.16 * l.intensity * strength);
        const hg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 26 * cam.zoom);
        hg.addColorStop(0, rgba(l.color, 0.55 * strength));
        hg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = hg;
        ctx.fillRect(p.x - 30 * cam.zoom, p.y - 30 * cam.zoom, 60 * cam.zoom, 60 * cam.zoom);
        continue;
      }
      if (l.x + 90 < viewL || l.x - 90 > viewR || l.y + 90 < viewT || l.y - 90 > viewB) continue;
      const rad = (l.kind === 'street' ? 64 : l.kind === 'flood' ? 110 : 90) * cam.zoom;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
      g.addColorStop(0, rgba(l.color, 0.26 * strength * l.intensity));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
    }
    // Dynamic light bloom
    for (const d of o.dynamicLights) {
      if (d.x + d.radius < viewL || d.x - d.radius > viewR || d.y + d.radius < viewT || d.y - d.radius > viewB) continue;
      const p = project(d.x, d.y);
      const rad = d.radius * cam.zoom;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
      g.addColorStop(0, rgba(d.color, 0.2 * d.strength));
      g.addColorStop(0.5, rgba(d.color, 0.08 * d.strength));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
    }
    // High preset: soft warm pool around the survivor and slow drifting dust motes.
    if (quality === 'high') {
      const aura = ctx.createRadialGradient(pScreen.x, pScreen.y, 0, pScreen.x, pScreen.y, 190 * cam.zoom);
      aura.addColorStop(0, 'rgba(150,205,235,0.09)');
      aura.addColorStop(0.55, 'rgba(120,180,220,0.035)');
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.fillRect(pScreen.x - 190 * cam.zoom, pScreen.y - 190 * cam.zoom, 380 * cam.zoom, 380 * cam.zoom);
      const wet = weather.wetness;
      for (let i = 0; i < 22; i++) {
        const seed = i * 12.9898;
        const px = ((Math.sin(seed) * 0.5 + 0.5) * screenW + Math.sin(time * (0.12 + (i % 5) * 0.03) + i) * 46 + time * (6 + (i % 4) * 2)) % (screenW + 40) - 20;
        const py = ((Math.cos(seed * 1.7) * 0.5 + 0.5) * screenH + Math.cos(time * (0.1 + (i % 3) * 0.04) + i * 2.1) * 30 - (wet > 0.5 ? time * (10 + (i % 6) * 4) : 0)) % (screenH + 40);
        const yy = py < -20 ? py + screenH + 40 : py;
        const tw = 0.35 + 0.35 * Math.sin(time * (1.4 + (i % 3) * 0.5) + i * 1.9);
        ctx.fillStyle = `rgba(${180 + (i % 3) * 18},${205 + (i % 2) * 12},${225},${0.05 + tw * 0.07})`;
        ctx.beginPath();
        ctx.arc(px, yy, 1 + (i % 3) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Fog dims the outer field beyond the player's immediate sight
  const fog = weather.params.fog;
  if (fog > 0.05) {
    const cx = screenW / 2;
    const cy = screenH / 2;
    const g = ctx.createRadialGradient(cx, cy, Math.min(screenW, screenH) * 0.18, cx, cy, Math.max(screenW, screenH) * 0.62);
    g.addColorStop(0, 'rgba(8,14,18,0)');
    g.addColorStop(0.55, `rgba(8,14,18,${0.2 * fog})`);
    g.addColorStop(1, `rgba(6,11,16,${0.72 * smoothstep(0.05, 1, fog)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, screenW, screenH);
  }
};
