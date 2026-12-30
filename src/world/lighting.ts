import { clamp, rgba, smoothstep } from '../core/utils';
import type { WeatherSystem } from '../systems/weather';
import type { WorldData } from './world';
import type { CameraView } from './renderer';
import { lightStrength } from './renderer';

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

export const renderLighting = (ctx: CanvasRenderingContext2D, o: LightingOpts) => {
  const { world, weather, cam, screenW, screenH, time } = o;
  const lc = ensureLightCanvas(screenW, screenH);
  const lctx = lc.getContext('2d')!;
  lctx.setTransform(1, 0, 0, 1, 0, 0);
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

  // Player aura
  cutRadial(lctx, pScreen.x, pScreen.y, 300 * cam.zoom, 0.95);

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
    cutRadial(lctx, p.x, p.y, l.radius * cam.zoom, Math.min(0.96, 0.82 * l.intensity * strength));
  }

  // Dynamic lights (explosions, fire, muzzle flashes, boss glow, pickups)
  for (const d of o.dynamicLights) {
    if (d.x + d.radius < viewL || d.x - d.radius > viewR || d.y + d.radius < viewT || d.y - d.radius > viewB) continue;
    const p = project(d.x, d.y);
    cutRadial(lctx, p.x, p.y, d.radius * cam.zoom, clamp(d.strength, 0, 1));
  }

  // Composite darkness onto the scene
  lctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(lc, 0, 0, screenW, screenH);

  // Coloured bloom from dynamic lights
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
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
  // static lamp halos
  for (const l of world.lights) {
    if (l.x + 70 < viewL || l.x - 70 > viewR || l.y + 70 < viewT || l.y - 70 > viewB) continue;
    const strength = lightStrength(l, time);
    if (strength <= 0.01) continue;
    const p = project(l.x, l.y);
    const rad = (l.kind === 'street' ? 64 : 90) * cam.zoom;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
    g.addColorStop(0, rgba(l.color, 0.26 * strength * l.intensity));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
  }
  ctx.restore();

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
