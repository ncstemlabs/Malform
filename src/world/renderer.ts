import { TAU, clamp, formatTime, mixHex, mulberry32, rgba, roundRect } from '../core/utils';
import type { District, LightDef, WorldData, BuildingDef, VehicleDef } from './world';
import { SIDEWALK_PAD } from './world';
import type { WeatherSystem } from '../systems/weather';
import type { GraphicsQuality } from '../core/storage';

export interface CameraView {
  x: number;
  y: number;
  zoom: number;
  shakeX: number;
  shakeY: number;
  viewW: number;
  viewH: number;
}

const makeNoisePattern = (ctx: CanvasRenderingContext2D, seed: number) => {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const g = c.getContext('2d')!;
  const rng = mulberry32(seed);
  for (let i = 0; i < 2600; i++) {
    const v = rng() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${0.025 + rng() * 0.05})`;
    g.fillRect(Math.floor(rng() * 160), Math.floor(rng() * 160), 1 + Math.floor(rng() * 2), 1 + Math.floor(rng() * 2));
  }
  return ctx.createPattern(c, 'repeat');
};

const areaGround = (a: District['area']) => {
  switch (a) {
    case 'residential': return '#1a1e25';
    case 'commercial': return '#1c1e24';
    case 'industrial': return '#1b1d20';
    case 'medical': return '#1e2227';
    case 'park': return '#14261f';
    case 'evac': return '#1b1f1b';
    default: return '#181c22';
  }
};

const drawGround = (ctx: CanvasRenderingContext2D, world: WorldData) => {
  ctx.fillStyle = '#0f1318';
  ctx.fillRect(0, 0, world.w, world.h);
  const rng = mulberry32(4411);

  // Asphalt tonal patches and cracks
  for (let i = 0; i < 70; i++) {
    const x = rng() * world.w;
    const y = rng() * world.h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(30,36,44,0.22)' : 'rgba(5,8,12,0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y, 40 + rng() * 120, 18 + rng() * 44, rng() * TAU, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(4,7,10,0.5)';
  for (let i = 0; i < 60; i++) {
    let x = rng() * world.w;
    let y = rng() * world.h;
    ctx.lineWidth = 1 + rng();
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 5; j++) {
      x += (rng() - 0.5) * 50;
      y += (rng() - 0.2) * 40;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Sidewalk pads and district interiors
  for (const d of world.districts) {
    const px = d.x - SIDEWALK_PAD;
    const py = d.y - SIDEWALK_PAD;
    const pw = d.w + SIDEWALK_PAD * 2;
    const ph = d.h + SIDEWALK_PAD * 2;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#252b32';
    ctx.fillRect(px, py, pw, ph);
    ctx.restore();
    // curb highlight
    ctx.strokeStyle = '#3d4651';
    ctx.lineWidth = 4;
    ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
    ctx.strokeStyle = 'rgba(8,10,14,0.8)';
    ctx.lineWidth = 3;
    ctx.strokeRect(px + 6, py + 6, pw - 12, ph - 12);
    // sidewalk paver joints
    ctx.save();
    ctx.beginPath();
    ctx.rect(px + 7, py + 7, pw - 14, ph - 14);
    ctx.clip();
    ctx.strokeStyle = 'rgba(8,11,15,0.24)';
    ctx.lineWidth = 1;
    for (let x = px; x < px + pw; x += 38) {
      ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x, py + ph); ctx.stroke();
    }
    for (let y = py; y < py + ph; y += 38) {
      ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px + pw, y); ctx.stroke();
    }
    ctx.restore();

    const ix = d.x + 14;
    const iy = d.y + 14;
    const iw = d.w - 28;
    const ih = d.h - 28;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ix, iy, iw, ih);
    ctx.clip();
    ctx.fillStyle = areaGround(d.area);
    ctx.fillRect(ix, iy, iw, ih);
    // interior patchwork
    for (let i = 0; i < 26; i++) {
      const x = ix + rng() * iw;
      const y = iy + rng() * ih;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.14)';
      ctx.beginPath();
      ctx.ellipse(x, y, 24 + rng() * 80, 12 + rng() * 36, rng() * TAU, 0, TAU);
      ctx.fill();
    }
    if (d.area === 'industrial' || d.area === 'medical' || d.area === 'evac' || d.area === 'commercial' || d.area === 'residential') {
      ctx.strokeStyle = 'rgba(8,10,14,0.30)';
      ctx.lineWidth = 1;
      const step = d.area === 'industrial' ? 64 : 52;
      for (let x = ix; x < ix + iw; x += step) { ctx.beginPath(); ctx.moveTo(x, iy); ctx.lineTo(x, iy + ih); ctx.stroke(); }
      for (let y = iy; y < iy + ih; y += step) { ctx.beginPath(); ctx.moveTo(ix, y); ctx.lineTo(ix + iw, y); ctx.stroke(); }
    }
    ctx.restore();
    // redraw curb border partly hidden
    ctx.strokeStyle = 'rgba(11,14,19,0.7)';
    ctx.lineWidth = 3;
    ctx.strokeRect(ix, iy, iw, ih);
  }

  // Grass details in park
  const park = world.districts.find((d) => d.area === 'park')!;
  ctx.save();
  ctx.beginPath();
  ctx.rect(park.x + 14, park.y + 14, park.w - 28, park.h - 28);
  ctx.clip();
  for (let i = 0; i < 420; i++) {
    const x = park.x + rng() * park.w;
    const y = park.y + rng() * park.h;
    ctx.strokeStyle = `rgba(${70 + rng() * 40},${120 + rng() * 50},${90 + rng() * 30},${0.08 + rng() * 0.1})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 6, y - 4 - rng() * 5);
    ctx.stroke();
  }
  // Cross paths and plaza
  ctx.fillStyle = '#34383a';
  ctx.fillRect(2772, park.y + 14, 56, park.h - 28);
  ctx.fillRect(park.x + 14, 492, park.w - 28, 56);
  ctx.strokeStyle = 'rgba(15,18,20,0.6)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2772, park.y + 14, 56, park.h - 28);
  ctx.strokeRect(park.x + 14, 492, park.w - 28, 56);
  ctx.fillStyle = '#3a3e3f';
  ctx.beginPath(); ctx.arc(2800, 520, 104, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(12,15,17,0.65)'; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = 'rgba(190,200,200,0.12)'; ctx.lineWidth = 1.5;
  for (let r = 58; r < 104; r += 15) { ctx.beginPath(); ctx.arc(2800, 520, r, 0, TAU); ctx.stroke(); }
  ctx.restore();
};

const drawRoadMarkings = (ctx: CanvasRenderingContext2D) => {
  const white = 'rgba(206,214,220,0.3)';
  const worn = 'rgba(206,214,220,0.16)';
  const yellow = 'rgba(214,184,86,0.42)';
  ctx.save();
  ctx.lineCap = 'butt';

  // ── Vesper Ave (horizontal, centre y=1070) ──
  const yC = 1070;
  const vesperSegments: [number, number][] = [[30, 950], [1250, 2060], [2350, 3330]];
  ctx.strokeStyle = yellow;
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 24]);
  for (const [x0, x1] of vesperSegments) {
    for (const off of [-5, 5]) {
      ctx.beginPath(); ctx.moveTo(x0, yC + off); ctx.lineTo(x1, yC + off); ctx.stroke();
    }
  }
  // lane dashes
  ctx.strokeStyle = white;
  ctx.lineWidth = 2;
  ctx.setLineDash([34, 40]);
  for (const y of [978, 1162]) {
    for (const [x0, x1] of vesperSegments) {
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    }
  }
  // parking lane edge
  ctx.setLineDash([]);
  ctx.strokeStyle = worn;
  ctx.lineWidth = 2;
  for (const [x0, x1] of vesperSegments) {
    for (const y of [934, 1206]) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
  }

  // ── Ash St (vertical, centre x=1100) and Mercer Ln (centre x=2205) ──
  for (const [cx, road] of [[1100, [968, 1232]], [2205, [2078, 2332]]] as [number, [number, number]][]) {
    ctx.strokeStyle = yellow;
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 24]);
    for (const [y0, y1] of [[40, 876], [1264, 2080]] as [number, number][]) {
      for (const off of [-5, 5]) {
        ctx.beginPath(); ctx.moveTo(cx + off, y0); ctx.lineTo(cx + off, y1); ctx.stroke();
      }
    }
    ctx.strokeStyle = white;
    ctx.lineWidth = 2;
    ctx.setLineDash([32, 40]);
    for (const lx of [cx - 66, cx + 66]) {
      for (const [y0, y1] of [[40, 876], [1264, 2080]] as [number, number][]) {
        ctx.beginPath(); ctx.moveTo(lx, y0); ctx.lineTo(lx, y1); ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = worn;
    ctx.beginPath(); ctx.moveTo(road[0] + 14, 30); ctx.lineTo(road[0] + 14, 900); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(road[1] - 14, 30); ctx.lineTo(road[1] - 14, 900); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(road[0] + 14, 1240); ctx.lineTo(road[0] + 14, 2250); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(road[1] - 14, 1240); ctx.lineTo(road[1] - 14, 2250); ctx.stroke();
  }

  // ── Ring road dashes (top/bottom/left/right) ──
  ctx.strokeStyle = white;
  ctx.lineWidth = 2;
  ctx.setLineDash([32, 44]);
  for (const y of [70, 2210]) { ctx.beginPath(); ctx.moveTo(30, y); ctx.lineTo(3330, y); ctx.stroke(); }
  for (const x of [55, 3305]) { ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, 2260); ctx.stroke(); }
  ctx.setLineDash([]);

  // ── Crosswalks ──
  const zebraV = (x1: number, x2: number, y: number, h: number) => {
    for (let x = x1 + 10; x < x2 - 12; x += 27) {
      ctx.fillStyle = worn;
      ctx.fillRect(x, y, 15, h);
    }
  };
  const zebraH = (x: number, w: number, y1: number, y2: number) => {
    for (let y = y1 + 10; y < y2 - 12; y += 27) {
      ctx.fillStyle = worn;
      ctx.fillRect(x, y, w, 15);
    }
  };
  // across Ash
  zebraV(968, 1232, 916, 42);
  zebraV(968, 1232, 1182, 42);
  // across Vesper
  zebraH(976, 42, 916, 310);
  zebraH(1182, 42, 916, 310);
  // across Mercer
  zebraV(2078, 2332, 916, 42);
  zebraV(2078, 2332, 1182, 42);
  zebraH(2086, 42, 916, 310);
  zebraH(2282, 42, 916, 310);
  // stop lines
  ctx.fillStyle = 'rgba(220,225,228,0.26)';
  ctx.fillRect(974, 962, 50, 7);
  ctx.fillRect(1176, 1172, 50, 7);
  ctx.fillRect(1030, 1172, 50, 7);
  ctx.fillRect(1122, 962, 50, 7);
  ctx.fillRect(2176, 962, 50, 7);
  ctx.fillRect(2084, 1172, 50, 7);
  ctx.fillRect(2286, 1172, 50, 7);
  ctx.fillRect(1034, 878, 55, 7);
  ctx.fillRect(1122, 1262, 55, 7);
  // directional arrows
  const arrow = (x: number, y: number, dir: number) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
    ctx.fillStyle = worn;
    ctx.beginPath(); ctx.moveTo(-26, -5); ctx.lineTo(4, -5); ctx.lineTo(4, -13); ctx.lineTo(26, 0); ctx.lineTo(4, 13); ctx.lineTo(4, 5); ctx.lineTo(-26, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
  };
  arrow(520, 1162, 1); arrow(1520, 978, -1); arrow(1880, 1162, 1); arrow(2740, 978, -1);
  // faded stencils on road
  ctx.save();
  ctx.font = '800 50px "Barlow Condensed", sans-serif';
  ctx.fillStyle = 'rgba(205,215,220,0.07)';
  ctx.textAlign = 'center';
  ctx.translate(1500, 1075); ctx.fillText('SLOW', 0, 0);
  ctx.restore();
  ctx.restore();
};

const drawLotsAndDetails = (ctx: CanvasRenderingContext2D, world: WorldData) => {
  const rng = mulberry32(9921);
  // Parking lots
  const lots: [number, number, number, number][] = [
    [540, 238, 360, 316], [1854, 238, 166, 320], [1304, 1716, 700, 356],
  ];
  for (const [x, y, w, h] of lots) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = '#13171d';
    ctx.fillRect(x, y, w, h);
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = 'rgba(40,48,56,0.22)';
      ctx.beginPath(); ctx.ellipse(x + rng() * w, y + rng() * h, 30 + rng() * 40, 10 + rng() * 14, rng() * 2, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(210,216,220,0.22)';
    ctx.lineWidth = 2;
    if (x === 540) {
      for (let sx = x + 4; sx <= x + w; sx += 58) { ctx.beginPath(); ctx.moveTo(sx, y + 10); ctx.lineTo(sx, y + h - 10); ctx.stroke(); }
    } else if (x === 1854) {
      for (let sy = y + 4; sy <= y + h; sy += 62) { ctx.beginPath(); ctx.moveTo(x + 10, sy); ctx.lineTo(x + w - 10, sy); ctx.stroke(); }
    } else {
      for (let sx = x + 20; sx < x + w - 10; sx += 64) {
        if (Math.hypot(sx - 1500, 120 + 1700 - 0) < 0) continue;
        ctx.beginPath(); ctx.moveTo(sx, y + 12); ctx.lineTo(sx, y + 96); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx, y + h - 98); ctx.lineTo(sx, y + h - 12); ctx.stroke();
      }
      // Helipad
      ctx.strokeStyle = 'rgba(225,205,110,0.45)';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(1500, 1888, 64, 0, TAU); ctx.stroke();
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(1500, 1888, 52, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(225,205,110,0.5)';
      ctx.font = '800 62px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('H', 1500, 1894);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(9,12,16,0.8)'; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
  }

  // Hospital emergency lane
  ctx.save();
  ctx.strokeStyle = 'rgba(220,70,70,0.28)';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(1330, 1712); ctx.lineTo(1740, 1712); ctx.stroke();
  ctx.strokeStyle = 'rgba(90,200,255,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1310, 1320, 430, 360);
  ctx.restore();

  // Industrial hazard apron
  const hz = (x: number, y: number, w: number, h: number, vertical: boolean) => {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = '#1a1c1e'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(224,177,64,0.5)';
    if (vertical) {
      for (let yy = y - w; yy < y + h + w; yy += 30) {
        ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy + w); ctx.lineTo(x + w, yy + w + 14); ctx.lineTo(x, yy + 14); ctx.closePath(); ctx.fill();
      }
    } else {
      for (let xx = x - h; xx < x + w + h; xx += 30) {
        ctx.beginPath(); ctx.moveTo(xx, y); ctx.lineTo(xx + 14, y); ctx.lineTo(xx + 14 + h, y + h); ctx.lineTo(xx + h, y + h); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  };
  hz(730, 1318, 16, 460, true);
  hz(730, 1318, 210, 12, false);

  // Evac checkpoint ground markings
  ctx.save();
  ctx.font = '900 96px "Barlow Condensed", sans-serif';
  ctx.fillStyle = 'rgba(205,212,160,0.075)';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('EVAC // 09', 2760, 1940);
  ctx.strokeStyle = 'rgba(222,196,96,0.35)';
  ctx.lineWidth = 6;
  ctx.setLineDash([28, 22]);
  ctx.strokeRect(2420, 1296, 740, 760);
  ctx.restore();
  ctx.fillStyle = 'rgba(20,24,18,0.55)';
  ctx.fillRect(2470, 1300, 280, 236);
  ctx.fillRect(2812, 1300, 246, 210);
  ctx.fillStyle = 'rgba(120,130,100,0.13)';
  ctx.beginPath(); ctx.arc(2420, 1680, 72, 0, TAU); ctx.fill();

  // Manholes / drains / grates
  const grates: [number, number][] = [[1320, 1110], [1020, 520], [2220, 690], [1200, 1780], [700, 1120], [2700, 1120]];
  for (const [gx, gy] of grates) {
    ctx.fillStyle = '#0b0e12'; ctx.beginPath(); ctx.ellipse(gx, gy, 19, 12, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(90,100,110,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(70,80,90,0.5)'; ctx.lineWidth = 1.5;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(gx + i * 6, gy - 8); ctx.lineTo(gx + i * 6, gy + 8); ctx.stroke(); }
  }
};

/** Procedural street dressing so the city reads as a lived-in, damaged place: potholes, skid marks,
 *  traffic cones, hydrants, dumpsters and rubbish bags. Drawn on the pre-rendered map (free at runtime). */
const drawStreetProps = (ctx: CanvasRenderingContext2D, world: WorldData) => {
  const rng = mulberry32(7319);
  const onRoad = (x: number, y: number) =>
    (y > 930 && y < 1210 && x > 100 && x < 3260) || (x > 964 && x < 1236 && y > 100 && y < 2180) ||
    (x > 2074 && x < 2336 && y > 100 && y < 2180) || y < 95 || y > 2185 || x < 80 || x > 3280;

  // ── potholes and patched asphalt ──
  for (let i = 0; i < 54; i++) {
    const x = 140 + rng() * 3080;
    const y = 140 + rng() * 2000;
    if (!onRoad(x, y)) continue;
    const r = 7 + rng() * 11;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    const pts = 9;
    for (let k = 0; k < pts; k++) {
      const a = (k / pts) * TAU;
      const rr = r * (0.72 + rng() * 0.45);
      const px = Math.cos(a) * rr * 1.5;
      const py = Math.sin(a) * rr;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(4,7,10,0.84)'; ctx.fill();
    ctx.strokeStyle = 'rgba(128,142,156,0.26)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(64,104,134,0.26)';
    ctx.beginPath(); ctx.ellipse(-r * 0.2, r * 0.12, r * 0.62, r * 0.26, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(8,12,16,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-r * 0.7, r * 0.2); ctx.lineTo(-r * 0.1, r * 0.42); ctx.lineTo(r * 0.8, r * 0.12); ctx.stroke();
    ctx.restore();
  }
  // tar patch repairs
  for (let i = 0; i < 14; i++) {
    const x = 180 + rng() * 3000;
    const y = 180 + rng() * 1900;
    if (!onRoad(x, y)) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rng() - 0.5) * 0.3);
    ctx.fillStyle = 'rgba(12,16,22,0.6)';
    roundRect(ctx, -30 - rng() * 22, -10 - rng() * 6, 60 + rng() * 44, 20 + rng() * 12, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,74,88,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }

  // ── tyre skid marks on the main roads ──
  const skid = (x: number, y: number, len: number, curve: number, vertical: boolean) => {
    ctx.save();
    ctx.translate(x, y);
    if (vertical) ctx.rotate(Math.PI / 2);
    ctx.lineCap = 'round';
    for (const off of [-5.5, 5.5]) {
      ctx.strokeStyle = 'rgba(5,7,10,0.5)';
      ctx.lineWidth = 4.4;
      ctx.beginPath(); ctx.moveTo(0, off); ctx.quadraticCurveTo(len * 0.5, off + curve, len, off + curve * 0.2); ctx.stroke();
      ctx.strokeStyle = 'rgba(170,185,200,0.07)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, off - 1.4); ctx.quadraticCurveTo(len * 0.5, off + curve - 1.4, len, off + curve * 0.2 - 1.4); ctx.stroke();
    }
    ctx.restore();
  };
  skid(430, 1108, 150, -26, false);
  skid(1630, 1012, 170, 30, false);
  skid(2520, 1118, 150, -22, false);
  skid(1040, 400, 160, 28, true);
  skid(1152, 1620, 140, -24, true);
  skid(2140, 330, 150, 22, true);
  skid(2282, 1660, 160, -26, true);

  // ── traffic cones around barricades and crossings ──
  const cone = (x: number, y: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.ellipse(5, 6, 12, 7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c9571f';
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(8, 5); ctx.lineTo(-8, 5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3c1c0c'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#f1ece0'; ctx.beginPath(); ctx.moveTo(-3.4, -6.6); ctx.lineTo(3.4, -6.6); ctx.lineTo(5, -1.6); ctx.lineTo(-5, -1.6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7a3413'; ctx.beginPath(); ctx.ellipse(0, 5, 11, 4.2, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d5732f'; ctx.beginPath(); ctx.ellipse(0, 3.4, 8.4, 3, 0, 0, TAU); ctx.fill();
    ctx.restore();
  };
  for (const b of world.barricades) {
    cone(b.x - 22, b.y - 16);
    cone(b.x + b.w + 18, b.y + b.h + 16);
  }
  for (const [cx, cy] of [[905, 1100], [1295, 1042], [2020, 1058], [2375, 1100], [1085, 880], [1122, 1280], [2190, 884], [2228, 1268]] as [number, number][]) cone(cx, cy);

  // ── fire hydrants on sidewalk corners ──
  const hydrant = (x: number, y: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.ellipse(4, 5, 9, 6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8f1f24'; ctx.beginPath(); ctx.arc(0, 0, 6.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2e0a0c'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#d23b3f'; ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffb4a6'; ctx.beginPath(); ctx.arc(-1.6, -1.8, 1.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6f1418'; ctx.fillRect(-9, -2, 4, 4); ctx.fillRect(5, -2, 4, 4);
    ctx.restore();
  };
  for (const [hx, hy] of [[938, 900], [1262, 1262], [2044, 902], [2362, 1262], [690, 926], [1660, 1220], [1300, 1222], [2420, 930], [930, 1700], [1270, 640], [2040, 1500], [2370, 720]] as [number, number][]) hydrant(hx, hy);

  // ── dumpsters tucked beside buildings ──
  const dumpster = (x: number, y: number, w: number, h: number) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 8; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#1f3a33'; ctx.fillRect(x, y, w, h);
    ctx.restore();
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#3d6a58'); g.addColorStop(0.5, '#27483d'); g.addColorStop(1, '#122520');
    ctx.fillStyle = g; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.strokeStyle = '#0c1815'; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.strokeStyle = 'rgba(8,16,13,0.65)'; ctx.lineWidth = 1.4;
    if (w >= h) { for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.moveTo(x + (w * k) / 5, y + 3); ctx.lineTo(x + (w * k) / 5, y + h - 3); ctx.stroke(); } }
    else { for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(x + 3, y + (h * k) / 4); ctx.lineTo(x + w - 3, y + (h * k) / 4); ctx.stroke(); } }
    ctx.fillStyle = 'rgba(205,225,210,0.25)'; ctx.fillRect(x + 4, y + 4, w - 8, 2);
    ctx.fillStyle = '#c99a3a'; ctx.fillRect(x + 5, y + h - 9, 10, 4);
  };
  // Pick eight buildings and hang a dumpster off a safe corner.
  const sortedB = world.buildings.filter((b) => b.style !== 'tent' && b.style !== 'container' && b.w > 90 && b.h > 90);
  let placed = 0;
  for (let i = 0; i < sortedB.length && placed < 9; i += 2) {
    const b = sortedB[i];
    const dx = b.x + 14 + rng() * Math.max(1, b.w - 80);
    const dy = b.y + b.h + 20;
    if (dy > world.h - 40) continue;
    if (world.buildings.some((o) => dx < o.x + o.w + 10 && dx + 54 > o.x - 10 && dy < o.y + o.h + 10 && dy + 26 > o.y - 10)) continue;
    dumpster(dx, dy, 54, 26);
    placed++;
  }

  // ── rubbish bags piled at building corners ──
  const bag = (x: number, y: number, r: number, hue: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath(); ctx.ellipse(3, 4, r * 1.05, r * 0.72, 0.2, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, 1, 0, 0, r * 1.2);
    if (hue < 0.5) { g.addColorStop(0, '#39434c'); g.addColorStop(0.6, '#1e262d'); g.addColorStop(1, '#0d1216'); }
    else { g.addColorStop(0, '#3b3930'); g.addColorStop(0.6, '#22211b'); g.addColorStop(1, '#0f0f0c'); }
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.86, (rng() - 0.5) * 0.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.3; ctx.stroke();
    // tied top
    ctx.fillStyle = '#151b20';
    ctx.beginPath(); ctx.moveTo(-r * 0.28, -r * 0.72); ctx.lineTo(0, -r * 1.12); ctx.lineTo(r * 0.3, -r * 0.7); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(170,200,220,0.22)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.62, Math.PI * 1.05, Math.PI * 1.5); ctx.stroke();
    ctx.restore();
  };
  let bagClusters = 0;
  for (let i = 1; i < sortedB.length && bagClusters < 14; i += 3) {
    const b = sortedB[i];
    const cx = b.x + b.w + 26 + rng() * 10;
    const cy = b.y + b.h - 6 + rng() * 16;
    if (cx > world.w - 50 || cy > world.h - 40) continue;
    if (world.buildings.some((o) => cx < o.x + o.w + 16 && cx > o.x - 16 && cy < o.y + o.h + 16 && cy > o.y - 16)) continue;
    const n = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < n; k++) bag(cx + k * 15 + rng() * 4, cy + (k % 2) * 11 + rng() * 4, 9 + rng() * 4, rng());
    bagClusters++;
  }
};

const drawRooftopExtras = (ctx: CanvasRenderingContext2D, b: BuildingDef, rng: () => number) => {
  // AC units, vents and roof seams
  ctx.save();
  ctx.beginPath(); ctx.rect(b.x + 10, b.y + 10, b.w - 20, b.h - 20); ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.5;
  const step = 46;
  for (let x = b.x + 24; x < b.x + b.w - 10; x += step) { ctx.beginPath(); ctx.moveTo(x, b.y + 10); ctx.lineTo(x, b.y + b.h - 10); ctx.stroke(); }
  for (let y = b.y + 24; y < b.y + b.h - 10; y += step) { ctx.beginPath(); ctx.moveTo(b.x + 10, y); ctx.lineTo(b.x + b.w - 10, y); ctx.stroke(); }
  // tar patches
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(b.x + 30 + rng() * (b.w - 60), b.y + 30 + rng() * (b.h - 60), 14 + rng() * 24, 8 + rng() * 12, rng() * TAU, 0, TAU);
    ctx.fill();
  }
  // small vents
  const count = Math.min(7, Math.floor((b.w * b.h) / 14000) + 1);
  for (let i = 0; i < count; i++) {
    const vx = b.x + 28 + rng() * (b.w - (b.w > 200 ? 110 : 56));
    const vy = b.y + 28 + rng() * (b.h - 70);
    ctx.fillStyle = '#0e1217'; roundRect(ctx, vx, vy, 22, 16, 3); ctx.fill();
    ctx.fillStyle = '#3e4753'; roundRect(ctx, vx + 2, vy + 2, 18, 12, 2); ctx.fill();
    ctx.fillStyle = '#0c1015'; ctx.beginPath(); ctx.arc(vx + 8, vy + 8, 4.2, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(vx + 16, vy + 8, 4.2, 0, TAU); ctx.fill();
  }
  ctx.restore();

  if (b.style === 'apartment') {
    // water tank
    const tx = b.x + b.w - 46, ty = b.y + 48;
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.arc(tx + 4, ty + 5, 20, 0, TAU); ctx.fill();
    ctx.fillStyle = '#343b44'; ctx.beginPath(); ctx.arc(tx, ty, 19, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#525d6b'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(15,18,22,0.7)'; ctx.beginPath(); ctx.arc(tx, ty, 11, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#4b5562'; ctx.beginPath(); ctx.arc(tx, ty, 4, 0, TAU); ctx.fill();
    // faded stencil
    ctx.save();
    ctx.font = '700 15px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(200,210,220,0.22)';
    ctx.translate(b.x + 28, b.y + b.h - 96);
    ctx.fillText(b.name, 0, 0);
    ctx.restore();
  } else if (b.style === 'warehouse') {
    // segmented skylights
    for (let i = 0; i < 4; i++) {
      const sx = b.x + 50 + i * 100;
      ctx.fillStyle = 'rgba(255,196,110,0.16)'; ctx.fillRect(sx, b.y + 44, 64, 16);
      ctx.strokeStyle = '#11151a'; ctx.lineWidth = 2; ctx.strokeRect(sx, b.y + 44, 64, 16);
      ctx.beginPath(); ctx.moveTo(sx + 21, b.y + 44); ctx.lineTo(sx + 21, b.y + 60); ctx.moveTo(sx + 43, b.y + 44); ctx.lineTo(sx + 43, b.y + 60); ctx.stroke();
    }
    ctx.save();
    ctx.font = '800 30px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(215,222,228,0.16)';
    ctx.fillText('IRONWORKS // 04', b.x + 46, b.y + b.h - 46);
    ctx.restore();
  } else if (b.style === 'garage') {
    ctx.save();
    ctx.fillStyle = 'rgba(255,174,66,0.35)';
    ctx.fillRect(b.x + 22, b.y + b.h - 54, b.w - 44, 6);
    ctx.font = '900 78px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(255,180,80,0.2)';
    ctx.fillText('09', b.x + 34, b.y + 120);
    ctx.restore();
  } else if (b.style === 'hospital') {
    const cx = b.x + b.w / 2, cy = b.y + 86;
    ctx.save();
    ctx.shadowColor = '#6fdcff'; ctx.shadowBlur = 22;
    ctx.fillStyle = '#7fe3ff';
    ctx.fillRect(cx - 11, cy - 38, 22, 76);
    ctx.fillRect(cx - 38, cy - 11, 76, 22);
    ctx.restore();
    ctx.strokeStyle = 'rgba(120,220,255,0.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, 52, 0, TAU); ctx.stroke();
    ctx.save();
    ctx.font = '800 20px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(205,235,248,0.35)';
    ctx.textAlign = 'center';
    ctx.fillText(b.name, cx, b.y + b.h - 48);
    ctx.restore();
  } else if (b.style === 'galleria') {
    // glass dome skylight
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2 + 8;
    ctx.save();
    const g = ctx.createRadialGradient(cx - 20, cy - 20, 10, cx, cy, 95);
    g.addColorStop(0, 'rgba(120,190,210,0.35)');
    g.addColorStop(0.6, 'rgba(50,100,120,0.22)');
    g.addColorStop(1, 'rgba(10,20,26,0.4)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, 112, 68, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(140,200,220,0.3)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.ellipse(cx, cy, 112 * (i / 4), 68 * (i / 4), 0, 0, TAU); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - 112, cy); ctx.lineTo(cx + 112, cy); ctx.stroke();
    ctx.restore();
  } else if (b.style === 'annex') {
    ctx.save();
    ctx.font = '700 15px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(200,215,225,0.24)';
    ctx.fillText('ST. MERCY ANNEX', b.x + 24, b.y + 40);
    ctx.restore();
  }
};

const drawBuilding = (ctx: CanvasRenderingContext2D, b: BuildingDef, seed: number) => {
  const rng = mulberry32(seed);
  if (b.style === 'tent') {
    // shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 16; ctx.shadowOffsetX = 8; ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#1a1e18'; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.restore();
    ctx.fillStyle = '#3d4538';
    ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
    ctx.fillStyle = b.roof;
    ctx.fillRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4);
    // canopy ridge
    ctx.fillStyle = mixHex(b.roof, '#ffffff', 0.12);
    ctx.beginPath(); ctx.moveTo(b.x + 2, b.y + 2); ctx.lineTo(b.x + b.w * 0.5, b.y + b.h * 0.44); ctx.lineTo(b.x + b.w - 2, b.y + 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = mixHex(b.roof, '#000000', 0.18);
    ctx.beginPath(); ctx.moveTo(b.x + 2, b.y + b.h - 2); ctx.lineTo(b.x + b.w * 0.5, b.y + b.h * 0.56); ctx.lineTo(b.x + b.w - 2, b.y + b.h - 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(17,21,16,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(b.x + 2, b.y + 6); ctx.lineTo(b.x + b.w * 0.5, b.y + b.h * 0.5); ctx.lineTo(b.x + b.w - 2, b.y + 6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x + 2, b.y + b.h - 6); ctx.lineTo(b.x + b.w * 0.5, b.y + b.h * 0.5); ctx.lineTo(b.x + b.w - 2, b.y + b.h - 6); ctx.stroke();
    // guy lines & pegs
    ctx.strokeStyle = 'rgba(185,175,140,0.45)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(b.x + 8, b.y + 8); ctx.lineTo(b.x - 18, b.y - 16); ctx.moveTo(b.x + b.w - 8, b.y + 8); ctx.lineTo(b.x + b.w + 18, b.y - 16); ctx.stroke();
    ctx.fillStyle = '#252b22'; ctx.beginPath(); ctx.arc(b.x - 18, b.y - 16, 3, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(b.x + b.w + 18, b.y - 16, 3, 0, TAU); ctx.fill();
    ctx.save();
    ctx.font = '800 22px "Barlow Condensed", sans-serif';
    ctx.fillStyle = b.cross ? 'rgba(240,246,240,0.82)' : 'rgba(215,210,170,0.7)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.cross ? '✚  TRIAGE' : 'COMMAND', b.x + b.w / 2, b.y + b.h / 2 + 2);
    ctx.restore();
    return;
  }
  if (b.style === 'container') {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 12; ctx.shadowOffsetX = 6; ctx.shadowOffsetY = 8;
    ctx.fillStyle = b.roof; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.restore();
    ctx.fillStyle = mixHex(b.roof, '#ffffff', 0.1); ctx.fillRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6);
    ctx.strokeStyle = 'rgba(0,0,0,0.32)'; ctx.lineWidth = 2;
    if (b.w >= b.h) { for (let x = b.x + 12; x < b.x + b.w - 6; x += 11) { ctx.beginPath(); ctx.moveTo(x, b.y + 5); ctx.lineTo(x, b.y + b.h - 5); ctx.stroke(); } }
    else { for (let y = b.y + 12; y < b.y + b.h - 6; y += 11) { ctx.beginPath(); ctx.moveTo(b.x + 5, y); ctx.lineTo(b.x + b.w - 5, y); ctx.stroke(); } }
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 3; ctx.strokeRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3);
    ctx.fillStyle = 'rgba(235,240,238,0.5)';
    ctx.font = '700 15px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('CARGO // 09', b.x + b.w / 2, b.y + b.h / 2);
    return;
  }
  if (b.style === 'booth') {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 14; ctx.shadowOffsetX = 6; ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#171c20'; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.restore();
    ctx.fillStyle = '#262d31'; ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
    ctx.fillStyle = b.roof; ctx.fillRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8);
    ctx.fillStyle = 'rgba(185,210,140,0.25)'; ctx.fillRect(b.x + 12, b.y + 12, b.w - 24, b.h - 24);
    ctx.strokeStyle = '#6d7c58'; ctx.lineWidth = 2; ctx.strokeRect(b.x + 12, b.y + 12, b.w - 24, b.h - 24);
    // antenna
    ctx.strokeStyle = '#8a96a0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(b.x + b.w - 18, b.y + 18); ctx.lineTo(b.x + b.w - 18, b.y - 28); ctx.moveTo(b.x + b.w - 27, b.y - 18); ctx.lineTo(b.x + b.w - 9, b.y - 18); ctx.stroke();
    ctx.fillStyle = '#ff5a4a'; ctx.beginPath(); ctx.arc(b.x + b.w - 18, b.y - 29, 3.5, 0, TAU); ctx.fill();
    ctx.save();
    ctx.font = '700 11px "Barlow Condensed", sans-serif'; ctx.fillStyle = 'rgba(205,220,170,0.7)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('CHECKPOINT', b.x + b.w / 2, b.y + b.h / 2);
    ctx.restore();
    return;
  }

  // Regular buildings
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.62)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetX = 14;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#0b0e13';
  ctx.fillRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10);
  ctx.restore();

  // outer walls
  ctx.fillStyle = '#2b323c';
  ctx.fillRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10);
  ctx.strokeStyle = '#4a5563';
  ctx.lineWidth = 2;
  ctx.strokeRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10);
  // roof
  const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  g.addColorStop(0, mixHex(b.roof, '#ffffff', 0.1));
  g.addColorStop(0.5, b.roof);
  g.addColorStop(1, mixHex(b.roof, '#000000', 0.28));
  ctx.fillStyle = g;
  ctx.fillRect(b.x + 7, b.y + 7, b.w - 14, b.h - 14);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(b.x + 13, b.y + 13, b.w - 26, b.h - 26);

  // inner wall shading: cool highlight on the left lip, ambient occlusion on the right
  ctx.fillStyle = 'rgba(190,220,245,0.09)';
  ctx.fillRect(b.x + 6, b.y + 8, 2.5, b.h - 16);
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  ctx.fillRect(b.x + b.w - 12, b.y + 8, 5, b.h - 16);
  // neon accent trim along the roofline
  ctx.save();
  ctx.shadowColor = b.accent; ctx.shadowBlur = 16;
  ctx.strokeStyle = rgba(b.accent, 0.55); ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(b.x + 11, b.y + 9.5); ctx.lineTo(b.x + b.w - 11, b.y + 9.5); ctx.stroke();
  ctx.strokeStyle = rgba(b.accent, 0.24); ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(b.x + 11, b.y + b.h - 9.5); ctx.lineTo(b.x + b.w - 11, b.y + b.h - 9.5); ctx.stroke();
  ctx.restore();

  drawRooftopExtras(ctx, b, rng);

  // Lit and broken windows along the south & east walls (top-down wall faces)
  const litColors = [b.accent, '#ffd08a', '#ffc477', b.accent, '#ffe2b0'];
  const rows = Math.max(2, Math.floor(b.w / 54));
  for (let i = 0; i < rows; i++) {
    if (rng() > 0.6) continue;
    const wx = b.x + 20 + i * 54;
    if (wx + 26 > b.x + b.w - 16) break;
    const col = litColors[Math.floor(rng() * litColors.length)];
    ctx.save();
    ctx.shadowColor = col; ctx.shadowBlur = 10;
    ctx.fillStyle = rgba(col, 0.8);
    ctx.fillRect(wx, b.y + b.h - 8, 24, 6);
    ctx.restore();
    ctx.strokeStyle = '#0b0e12'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(wx + 8, b.y + b.h - 8); ctx.lineTo(wx + 8, b.y + b.h - 2); ctx.moveTo(wx + 16, b.y + b.h - 8); ctx.lineTo(wx + 16, b.y + b.h - 2); ctx.stroke();
  }
  const ecols = Math.max(2, Math.floor(b.h / 58));
  for (let i = 0; i < ecols; i++) {
    if (rng() > 0.55) continue;
    const wy = b.y + 24 + i * 58;
    if (wy + 24 > b.y + b.h - 20) break;
    const col = litColors[Math.floor(rng() * litColors.length)];
    ctx.save();
    ctx.shadowColor = col; ctx.shadowBlur = 8;
    ctx.fillStyle = rgba(col, 0.72);
    ctx.fillRect(b.x + b.w - 8, wy, 5, 22);
    ctx.restore();
  }

  // Damage holes and exposed structure
  if (b.damaged) {
    const dx = b.x + b.w * (0.62 + rng() * 0.12);
    const dy = b.y + b.h * (0.16 + rng() * 0.1);
    const rad = Math.min(48, b.w * 0.13);
    ctx.save();
    ctx.beginPath();
    const pts: [number, number][] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      const rr = rad * (0.55 + rng() * 0.55);
      pts.push([dx + Math.cos(a) * rr, dy + Math.sin(a) * rr * 0.8]);
    }
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const [px, py] of pts.slice(1)) ctx.lineTo(px, py);
    ctx.closePath();
    ctx.fillStyle = '#090b0f'; ctx.fill();
    ctx.strokeStyle = '#4d3b31'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(140,105,80,0.5)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const a = rng() * TAU;
      ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx + Math.cos(a) * rad * 0.9, dy + Math.sin(a) * rad * 0.75); ctx.stroke();
    }
    ctx.restore();
  }

  // Shopfront awning + sign
  if (b.shopfront) {
    const ay = b.y + b.h - 4;
    const strip = 14;
    const ac = b.awning ?? '#5a3a2a';
    for (let x = b.x + 4, i = 0; x < b.x + b.w - 4; x += strip, i++) {
      ctx.fillStyle = i % 2 === 0 ? ac : mixHex(ac, '#f0e6d0', 0.28);
      ctx.fillRect(x, ay, Math.min(strip, b.x + b.w - 4 - x), 20);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(b.x + 4, ay + 18, b.w - 8, 4);
    const sw = Math.min(b.w - 18, 150);
    const sx = b.x + (b.w - sw) / 2;
    const sy = ay + 1;
    ctx.fillStyle = 'rgba(6,8,12,0.92)';
    roundRect(ctx, sx, sy, sw, 19, 3); ctx.fill();
    ctx.strokeStyle = rgba(b.accent, 0.75); ctx.lineWidth = 1.5;
    roundRect(ctx, sx, sy, sw, 19, 3); ctx.stroke();
    ctx.save();
    ctx.font = '700 14px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = b.accent; ctx.shadowBlur = 9;
    ctx.fillStyle = mixHex(b.accent, '#ffffff', 0.25);
    ctx.fillText(b.name, b.x + b.w / 2, sy + 10);
    ctx.restore();
  }

  // Subtle building code label for non-shop buildings
  if (!b.shopfront && b.style !== 'hospital') {
    ctx.save();
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(205,215,225,0.25)';
    ctx.translate(b.x + 14, b.y + b.h - 16);
    ctx.fillText(b.name, 0, 0);
    ctx.restore();
  }
};

const drawVehicle = (ctx: CanvasRenderingContext2D, v: VehicleDef, seed: number) => {
  const rng = mulberry32(seed);
  const len = v.w;
  const wid = v.h;
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.rotate(v.rot);
  // shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 12; ctx.shadowOffsetX = 5; ctx.shadowOffsetY = 7;
  ctx.fillStyle = 'rgba(8,10,14,0.8)';
  roundRect(ctx, -len / 2, -wid / 2, len, wid, 10); ctx.fill();
  ctx.restore();
  // wheels
  ctx.fillStyle = '#07090c';
  const wheelX = len > 130 ? [len * 0.34, len * 0.18, -len * 0.2, -len * 0.36] : [len * 0.3, -len * 0.3];
  for (const wx of wheelX) {
    ctx.fillRect(wx - 8, -wid / 2 - 2, 16, 6);
    ctx.fillRect(wx - 8, wid / 2 - 4, 16, 6);
  }
  // body
  const body = ctx.createLinearGradient(0, -wid / 2, 0, wid / 2);
  body.addColorStop(0, mixHex(v.color, '#ffffff', 0.16));
  body.addColorStop(0.45, v.color);
  body.addColorStop(1, mixHex(v.color, '#000000', 0.38));
  ctx.fillStyle = body;
  roundRect(ctx, -len / 2, -wid / 2, len, wid, v.type === 'bus' || v.type === 'truck' ? 8 : 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 2; ctx.stroke();

  // Type details (car points along +X: front at +len/2)
  if (v.type === 'bus') {
    ctx.fillStyle = '#1c2630'; roundRect(ctx, -len * 0.36, -wid / 2 + 6, len * 0.72, wid - 12, 4); ctx.fill();
    ctx.fillStyle = '#3a4a58';
    for (let i = 0; i < 6; i++) ctx.fillRect(-len * 0.34 + i * (len * 0.68 / 6) + 4, -wid / 2 + 8, len * 0.68 / 6 - 8, 7);
    ctx.fillStyle = '#202b35'; ctx.fillRect(len * 0.36, -wid / 2 + 7, 16, wid - 14);
    ctx.fillStyle = '#c7a34a'; ctx.fillRect(-len / 2 + 8, -3, len - 16, 5);
  } else if (v.type === 'truck' || v.type === 'military') {
    // cab + cargo
    ctx.fillStyle = mixHex(v.color, '#000000', 0.22);
    roundRect(ctx, -len * 0.46, -wid / 2 + 5, len * 0.68, wid - 10, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-len * 0.46 + i * (len * 0.68 / 4), -wid / 2 + 6); ctx.lineTo(-len * 0.46 + i * (len * 0.68 / 4), wid / 2 - 6); ctx.stroke(); }
    ctx.fillStyle = '#162029';
    roundRect(ctx, len * 0.25, -wid / 2 + 7, len * 0.11, wid - 14, 3); ctx.fill();
    ctx.fillStyle = v.type === 'military' ? '#8b9475' : '#777f88';
    ctx.beginPath(); ctx.arc(-len * 0.12, 0, Math.min(11, wid * 0.2), 0, TAU); ctx.fill();
    if (v.type === 'military') { ctx.fillStyle = '#2f3829'; ctx.fillRect(-len * 0.28, -wid / 2 + 5, 3, wid - 10); }
    ctx.fillStyle = '#c9a35a'; ctx.fillRect(len / 2 - 4, -wid / 2 + 8, 4, 8); ctx.fillRect(len / 2 - 4, wid / 2 - 16, 4, 8);
  } else if (v.type === 'ambulance') {
    ctx.fillStyle = '#c9ccd2'; roundRect(ctx, -len * 0.45, -wid / 2 + 6, len * 0.66, wid - 12, 4); ctx.fill();
    ctx.fillStyle = '#d23b3b'; ctx.fillRect(-len / 2 + 6, -4, len - 12, 8);
    // red cross
    ctx.fillStyle = '#e3e7ec'; ctx.fillRect(-len * 0.1 - 3, -12, 6, 24); ctx.fillRect(-len * 0.1 - 12, -3, 24, 6);
    ctx.fillStyle = '#1b2832'; roundRect(ctx, len * 0.24, -wid / 2 + 7, len * 0.12, wid - 14, 3); ctx.fill();
    ctx.fillStyle = '#ff6060'; ctx.fillRect(len * 0.18, -wid / 2 + 9, 5, 9); ctx.fillStyle = '#6fb8ff'; ctx.fillRect(len * 0.18, wid / 2 - 18, 5, 9);
  } else if (v.type === 'police') {
    ctx.fillStyle = '#151d26'; roundRect(ctx, -len * 0.28, -wid / 2 + 5, len * 0.5, wid - 10, 4); ctx.fill();
    ctx.fillStyle = '#d5dbe1'; ctx.fillRect(-len * 0.05, -wid / 2 + 3, len * 0.12, 5); ctx.fillRect(-len * 0.05, wid / 2 - 8, len * 0.12, 5);
    ctx.fillStyle = '#e04b4b'; ctx.fillRect(len * 0.02, -wid / 2 + 10, 7, 7); ctx.fillStyle = '#4b91e8'; ctx.fillRect(len * 0.02, wid / 2 - 17, 7, 7);
  } else if (v.type === 'taxi') {
    ctx.fillStyle = '#202a33'; roundRect(ctx, -len * 0.22, -wid / 2 + 6, len * 0.38, wid - 12, 4); ctx.fill();
    ctx.fillStyle = '#1b1f24';
    for (let i = 0; i < 5; i++) ctx.fillRect(-len * 0.3 + i * 7, -4, 4, 8);
    ctx.fillStyle = '#f1d37a'; roundRect(ctx, -len * 0.08, -6, 18, 12, 2); ctx.fill();
  } else {
    // sedan / van / pickup
    const cabinW = v.type === 'van' ? len * 0.52 : len * 0.42;
    const cabinOff = v.type === 'pickup' ? -len * 0.06 : -len * 0.03;
    ctx.fillStyle = '#1a2630';
    roundRect(ctx, cabinOff - cabinW / 2, -wid / 2 + 5, cabinW, wid - 10, 5); ctx.fill();
    // windshield / rear glass
    ctx.fillStyle = 'rgba(115,155,180,0.42)';
    roundRect(ctx, cabinOff + cabinW * 0.28, -wid / 2 + 7, cabinW * 0.2, wid - 14, 3); ctx.fill();
    roundRect(ctx, cabinOff - cabinW * 0.48, -wid / 2 + 7, cabinW * 0.17, wid - 14, 3); ctx.fill();
    if (v.type === 'pickup') {
      ctx.fillStyle = mixHex(v.color, '#000000', 0.35);
      roundRect(ctx, -len * 0.44, -wid / 2 + 6, len * 0.28, wid - 12, 4); ctx.fill();
    }
    if (v.type === 'van') {
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cabinOff - cabinW * 0.2, -wid / 2 + 6); ctx.lineTo(cabinOff - cabinW * 0.2, wid / 2 - 6); ctx.stroke();
    }
    // headlights
    ctx.fillStyle = 'rgba(255,225,165,0.75)';
    ctx.beginPath(); ctx.arc(len / 2 - 8, -wid / 2 + 9, 3.2, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(len / 2 - 8, wid / 2 - 9, 3.2, 0, TAU); ctx.fill();
    // tail lights
    ctx.fillStyle = 'rgba(230,70,70,0.55)';
    ctx.fillRect(-len / 2 + 2, -wid / 2 + 7, 4, 7); ctx.fillRect(-len / 2 + 2, wid / 2 - 14, 4, 7);
  }
  // rust & damage blotches
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = `rgba(70,42,28,${0.18 + rng() * 0.2})`;
    ctx.beginPath();
    ctx.ellipse((rng() - 0.5) * len * 0.7, (rng() - 0.5) * wid * 0.6, 4 + rng() * 8, 3 + rng() * 4, rng() * TAU, 0, TAU);
    ctx.fill();
  }
  // cracked windshield
  ctx.strokeStyle = 'rgba(220,235,245,0.4)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(len * 0.08, -4); ctx.lineTo(len * 0.13, 2); ctx.lineTo(len * 0.1, 6); ctx.stroke();
  ctx.restore();
};

const drawTree = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hue: number, seed: number) => {
  const rng = mulberry32(Math.floor(seed * 100000) + 7);
  ctx.save();
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath(); ctx.ellipse(x + 10, y + 13, r * 1.05, r * 0.86, 0.2, 0, TAU); ctx.fill();
  // canopy lobes
  const base = `hsl(${148 + hue}, 27%, 20%)`;
  const mid = `hsl(${145 + hue}, 30%, 27%)`;
  const hi = `hsl(${140 + hue}, 33%, 36%)`;
  const lobes: [number, number, number][] = [[0, 0, r * 0.92]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rng() * 0.5;
    lobes.push([Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, r * (0.5 + rng() * 0.22)]);
  }
  ctx.fillStyle = base;
  for (const [ox, oy, rr] of lobes) { ctx.beginPath(); ctx.arc(x + ox, y + oy, rr, 0, TAU); ctx.fill(); }
  ctx.fillStyle = mid;
  for (const [ox, oy, rr] of lobes.slice(1)) { ctx.beginPath(); ctx.arc(x + ox * 0.8 - 3, y + oy * 0.8 - 4, rr * 0.68, 0, TAU); ctx.fill(); }
  ctx.fillStyle = hi;
  for (let i = 0; i < 5; i++) {
    const a = rng() * TAU, d = rng() * r * 0.45;
    ctx.globalAlpha = 0.35 + rng() * 0.25;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * d - 3, y + Math.sin(a) * d - 4, r * (0.16 + rng() * 0.14), 0, TAU); ctx.fill();
  }
  // moonlit rim on the upper-left canopy edge
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = 'rgba(176,224,196,0.4)';
  ctx.lineWidth = Math.max(1.4, r * 0.07);
  ctx.beginPath(); ctx.arc(x - 2, y - 2, r * 0.72, Math.PI * 1.04, Math.PI * 1.62); ctx.stroke();
  ctx.restore();
};

const drawBarricade = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#20242a'; ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = '#d4762f'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#e6e2d8';
  const diag = w > h;
  if (diag) {
    for (let xx = x - h; xx < x + w + h; xx += 30) {
      ctx.beginPath(); ctx.moveTo(xx, y + h); ctx.lineTo(xx + 15, y + h); ctx.lineTo(xx + 15 + h, y); ctx.lineTo(xx + h, y); ctx.closePath(); ctx.fill();
    }
  } else {
    for (let yy = y - w; yy < y + h + w; yy += 30) {
      ctx.beginPath(); ctx.moveTo(x + w, yy); ctx.lineTo(x + w, yy + 15); ctx.lineTo(x, yy + 15 + w); ctx.lineTo(x, yy + w); ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(15,18,22,0.55)'; ctx.fillRect(x + 2, y + 2, w - 4, 3);
  ctx.strokeStyle = 'rgba(8,10,13,0.85)'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
};

const drawCrate = (ctx: CanvasRenderingContext2D, c: { x: number; y: number; w: number; h: number; color: string }) => {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#171b18'; ctx.fillRect(c.x, c.y, c.w, c.h);
  ctx.restore();
  ctx.fillStyle = c.color; ctx.fillRect(c.x + 2, c.y + 2, c.w - 4, c.h - 4);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2; ctx.strokeRect(c.x + 2, c.y + 2, c.w - 4, c.h - 4);
  ctx.beginPath(); ctx.moveTo(c.x + 6, c.y + 6); ctx.lineTo(c.x + c.w - 6, c.y + c.h - 6); ctx.moveTo(c.x + c.w - 6, c.y + 6); ctx.lineTo(c.x + 6, c.y + c.h - 6); ctx.stroke();
  ctx.strokeStyle = 'rgba(230,225,190,0.35)'; ctx.lineWidth = 2;
  ctx.strokeRect(c.x + c.w * 0.32, c.y + c.h * 0.32, c.w * 0.36, c.h * 0.36);
};

const drawFixturesAndDebris = (ctx: CanvasRenderingContext2D, world: WorldData) => {
  const rng = mulberry32(5150);
  // debris
  for (const d of world.debris) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.a);
    if (d.kind === 0) {
      ctx.fillStyle = `rgba(205,210,210,${0.28 + (d.c % 3) * 0.08})`;
      ctx.fillRect(-d.r, -d.r * 0.5, d.r * 2, d.r);
    } else if (d.kind === 1) {
      ctx.fillStyle = `rgba(${95 + d.c * 12},${62 + d.c * 6},48,0.75)`;
      ctx.fillRect(-d.r, -d.r * 0.6, d.r * 1.8, d.r * 1.1);
      ctx.fillStyle = 'rgba(30,20,16,0.5)'; ctx.fillRect(-d.r, -d.r * 0.6, d.r * 1.8, 2);
    } else if (d.kind === 2) {
      ctx.fillStyle = `rgba(${60 + d.c * 10},${82 + d.c * 8},${92 + d.c * 6},0.5)`;
      ctx.beginPath(); ctx.moveTo(-d.r, 0); ctx.lineTo(0, -d.r * 0.6); ctx.lineTo(d.r, d.r * 0.3); ctx.lineTo(0, d.r * 0.5); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = `rgba(${74 + d.c * 12},${86 + d.c * 8},54,0.55)`;
      ctx.beginPath(); ctx.ellipse(0, 0, d.r, d.r * 0.45, 0.4, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  // Streetlight poles / lamp heads
  for (const l of world.lights) {
    if (l.kind === 'street') {
      ctx.fillStyle = '#13171c';
      ctx.beginPath(); ctx.arc(l.x, l.y, 6.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#3e4955'; ctx.lineWidth = 2; ctx.stroke();
      const dx = l.dir ?? 0;
      if (dx !== 0) {
        ctx.strokeStyle = '#343d48'; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(l.x + dx * 26, l.y); ctx.stroke();
        ctx.fillStyle = l.broken ? '#222930' : mixHex(l.color, '#ffffff', 0.3);
        ctx.save();
        if (!l.broken) { ctx.shadowColor = l.color; ctx.shadowBlur = 12; }
        roundRect(ctx, l.x + dx * 26 - 7, l.y - 4, 14, 8, 3); ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = l.broken ? '#222930' : mixHex(l.color, '#ffffff', 0.3);
        ctx.beginPath(); ctx.arc(l.x, l.y, 4, 0, TAU); ctx.fill();
      }
      if (l.broken) {
        // fallen pole
        ctx.strokeStyle = '#252d36'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(l.x + 34, l.y + 16); ctx.stroke();
      }
    } else if (l.kind === 'flood') {
      ctx.fillStyle = '#20262b'; ctx.beginPath(); ctx.arc(l.x, l.y, 9, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#5d6a70'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#e6f4ff'; ctx.fillRect(l.x - 10, l.y - 16, 20, 7);
      ctx.strokeStyle = '#3a444a'; ctx.lineWidth = 2; ctx.strokeRect(l.x - 10, l.y - 16, 20, 7);
    }
  }
  // Broken traffic signals at the main crossing
  const drawSignal = (x: number, y: number, lean: number, color: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(lean);
    ctx.strokeStyle = '#3d4751'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -58); ctx.lineTo(26, -58); ctx.stroke();
    ctx.fillStyle = '#12161b'; roundRect(ctx, 20, -70, 16, 34, 4); ctx.fill();
    ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(28, -51, 4.2, 0, TAU); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#242b33'; ctx.beginPath(); ctx.arc(28, -62, 4, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(28, -40, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1a1f25'; ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill();
    ctx.restore();
  };
  drawSignal(948, 910, -0.22, '#ff4d4d');
  drawSignal(1250, 1236, 0.15, '#ffb347');
  drawSignal(2080, 912, 0.1, '#ff4d4d');
  drawSignal(2330, 1238, -0.12, '#ffb347');
  // Fallen streetlight across a sidewalk corner
  ctx.save();
  ctx.strokeStyle = '#2d3640'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(2320, 1226); ctx.lineTo(2250, 1284); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(2332, 1234); ctx.lineTo(2262, 1292); ctx.stroke();
  ctx.restore();
  // Scorch marks and blood stains near storefronts
  for (let i = 0; i < 28; i++) {
    const x = 180 + rng() * 3000;
    const y = 180 + rng() * 1920;
    if (world.buildings.some((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h)) continue;
    ctx.fillStyle = rng() > 0.35 ? `rgba(70,14,18,${0.08 + rng() * 0.12})` : `rgba(8,8,10,${0.12 + rng() * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + rng() * 24, 5 + rng() * 12, rng() * TAU, 0, TAU);
    ctx.fill();
  }
};

export const createWorldCanvas = (world: WorldData): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = world.w;
  c.height = world.h;
  const ctx = c.getContext('2d')!;
  ctx.lineJoin = 'round';
  drawGround(ctx, world);
  drawRoadMarkings(ctx);
  drawLotsAndDetails(ctx, world);
  drawStreetProps(ctx, world);
  // noise overlay for grit
  const pat = makeNoisePattern(ctx, 123);
  if (pat) {
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, world.w, world.h);
    ctx.restore();
  }
  drawFixturesAndDebris(ctx, world);

  // Buildings sorted so shadows overlap cleanly from top to bottom
  const sorted = world.buildings.slice().sort((a, b) => a.y - b.y);
  sorted.forEach((b, i) => drawBuilding(ctx, b, 1000 + i * 37));

  // Park fountain + statue + benches (drawn after ground)
  // Fountain
  ctx.save();
  const fx = 2800, fy = 520;
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#3b4347'; ctx.beginPath(); ctx.arc(fx, fy, 56, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#252d31'; ctx.beginPath(); ctx.arc(fx, fy, 56, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#606c70'; ctx.lineWidth = 4; ctx.stroke();
  const water = ctx.createRadialGradient(fx - 10, fy - 12, 4, fx, fy, 48);
  water.addColorStop(0, '#3b6470'); water.addColorStop(0.6, '#1e3d49'); water.addColorStop(1, '#12252e');
  ctx.fillStyle = water; ctx.beginPath(); ctx.arc(fx, fy, 46, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(160,215,225,0.25)'; ctx.lineWidth = 1.5;
  for (const rr of [16, 28, 38]) { ctx.beginPath(); ctx.arc(fx, fy, rr, 0, TAU); ctx.stroke(); }
  ctx.fillStyle = '#4a555a'; ctx.beginPath(); ctx.arc(fx, fy, 11, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#77858a'; ctx.lineWidth = 2; ctx.stroke();
  // Statue
  ctx.fillStyle = '#343c42'; ctx.fillRect(2498, 323, 58, 58);
  ctx.fillStyle = '#4a555c'; ctx.fillRect(2506, 331, 42, 42);
  ctx.fillStyle = '#6a777e'; ctx.beginPath(); ctx.arc(2527 + 7, 352 + 8, 12, 0, TAU); ctx.fill();
  ctx.fillRect(2527 + 1, 345, 14, 30);
  ctx.strokeStyle = '#89969c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(2534, 352); ctx.lineTo(2552, 338); ctx.stroke();
  // benches
  for (const [bx, by, bw, bh] of [[3050, 500, 70, 26], [2570, 500, 70, 26]] as [number, number, number, number][]) {
    ctx.fillStyle = '#2b2119'; ctx.fillRect(bx + 2, by + 4, bw, bh);
    ctx.fillStyle = '#5a4533'; ctx.fillRect(bx, by, bw, bh - 4);
    ctx.strokeStyle = '#2a1f16'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, bh - 4);
    for (let sx = bx + 8; sx < bx + bw; sx += 12) { ctx.beginPath(); ctx.moveTo(sx, by); ctx.lineTo(sx, by + bh - 4); ctx.stroke(); }
  }

  // Crates & barricades
  for (const cr of world.crates) drawCrate(ctx, cr);
  for (const b of world.barricades) drawBarricade(ctx, b.x, b.y, b.w, b.h);

  // Vehicles
  world.vehicles.forEach((v, i) => drawVehicle(ctx, v, 500 + i * 13));

  // Tree canopies above everything ground-level
  for (const t of world.trees) drawTree(ctx, t.x, t.y, t.r, t.hue, t.seed);

  // final edge vignette on map borders to frame it
  const edge = ctx.createLinearGradient(0, 0, 0, 140);
  edge.addColorStop(0, 'rgba(4,7,11,0.85)'); edge.addColorStop(1, 'rgba(4,7,11,0)');
  ctx.fillStyle = edge; ctx.fillRect(0, 0, world.w, 140);
  ctx.save(); ctx.translate(0, world.h); ctx.scale(1, -1); ctx.fillStyle = edge; ctx.fillRect(0, 0, world.w, 140); ctx.restore();
  return c;
};

const lightFlicker = (l: LightDef, time: number) => {
  if (l.broken) return 0;
  if (l.flicker <= 0) return 1;
  const n = Math.sin(time * (9 + l.x * 0.011)) * Math.sin(time * (23.7 + l.y * 0.013)) + Math.sin(time * 3.1 + l.x) * 0.3;
  const flick = 0.82 + 0.18 * n;
  const drop = Math.sin(time * 1.3 + l.x * 0.07) > 0.965;
  return Math.max(0.25, flick * (drop ? 0.4 : 1) - l.flicker * 0.05);
};

export const lightStrength = (l: LightDef, time: number) => lightFlicker(l, time);

/** Draw world background, puddles, mirrored reflections, wet-road sheen and soft glows under entities. */
export const drawWorldBase = (
  ctx: CanvasRenderingContext2D, world: WorldData, bg: HTMLCanvasElement, weather: WeatherSystem, cam: CameraView, time: number,
  quality: GraphicsQuality = 'high',
) => {
  const left = cam.x - cam.viewW / 2 - 80;
  const right = cam.x + cam.viewW / 2 + 80;
  const top = cam.y - cam.viewH / 2 - 80;
  const bottom = cam.y + cam.viewH / 2 + 80;
  // Blit only the visible slice of the pre-rendered city instead of the whole 3360x2280 canvas.
  const bx0 = clamp(Math.floor(left), 0, world.w);
  const by0 = clamp(Math.floor(top), 0, world.h);
  const bx1 = clamp(Math.ceil(right), 0, world.w);
  const by1 = clamp(Math.ceil(bottom), 0, world.h);
  if (bx1 > bx0 && by1 > by0) ctx.drawImage(bg, bx0, by0, bx1 - bx0, by1 - by0, bx0, by0, bx1 - bx0, by1 - by0);
  const wet = weather.wetness;
  const rain = weather.params.rain;
  const ripple = weather.params.wind;

  // Wet pavement: damp asphalt darkens and cools as rain falls and stays slick afterwards.
  if (wet > 0.05) {
    ctx.fillStyle = `rgba(7,16,26,${0.2 * wet})`;
    ctx.fillRect(left, top, right - left, bottom - top);
  }

  // Puddles: the rendered city is mirrored into the water in rippling bands, then light streaks and rain rings are layered on top.
  for (const p of world.puddles) {
    if (p.x + p.rx < left || p.x - p.rx > right || p.y + p.ry < top || p.y - p.ry > bottom) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    // dark basin
    ctx.fillStyle = `rgba(6,12,20,${0.4 + wet * 0.26})`;
    ctx.beginPath(); ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, TAU); ctx.fill();

    // Mirrored world reflection, clipped to the water surface.
    if (quality !== 'low' && wet > 0.1) {
      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, 0, p.rx * 0.95, p.ry * 0.9, 0, 0, TAU); ctx.clip();
      const srcX = p.x - p.rx * 1.3;
      const srcW = p.rx * 2.6;
      const srcH = p.ry * 2.4;
      const srcTop = p.y - p.ry * 1.05;
      const bands = quality === 'high' ? 6 : 3;
      ctx.globalAlpha = clamp(0.1 + wet * 0.5, 0, 0.6);
      for (let i = 0; i < bands; i++) {
        const t0 = i / bands;
        const t1 = (i + 1) / bands;
        const dstY = -p.ry + p.ry * 2 * t0;
        const dstH = p.ry * 2 * (t1 - t0) + 0.8;
        const sy = srcTop + srcH * (1 - t1);
        const off = Math.sin(time * (1.8 + ripple) + p.seed + i * 1.37) * (1.4 + rain * 2.6) * (0.5 + t0);
        ctx.drawImage(bg, srcX, sy, srcW, srcH / bands, -p.rx * 1.3 + off, dstY, p.rx * 2.6, dstH);
      }
      ctx.restore();
    }

    // sky sheen
    const sheen = ctx.createLinearGradient(0, -p.ry, 0, p.ry);
    sheen.addColorStop(0, `rgba(130,170,200,${0.08 + wet * 0.12})`);
    sheen.addColorStop(1, 'rgba(20,35,50,0.02)');
    ctx.fillStyle = sheen; ctx.beginPath(); ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, TAU); ctx.fill();

    // clipped light streaks
    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, 0, p.rx * 0.94, p.ry * 0.9, 0, 0, TAU); ctx.clip();
    if (quality !== 'low') {
      for (const l of world.lights) {
        if (l.broken) continue;
        const dx = l.x - p.x;
        const dy = l.y - p.y;
        if (Math.abs(dx) > 240 || Math.abs(dy) > 240) continue;
        const flick = lightFlicker(l, time);
        const shimmer = 0.72 + 0.28 * Math.sin(time * 3 + l.x * 0.05 + p.seed);
        const falloff = 1 - Math.min(1, Math.hypot(dx, dy) / 250);
        const alpha = Math.min(0.6, (0.12 + wet * 0.75) * l.intensity * flick * shimmer * falloff);
        if (alpha < 0.02) continue;
        const gx = Math.max(-p.rx * 0.8, Math.min(p.rx * 0.8, dx * 0.35));
        const rg = ctx.createLinearGradient(gx, -p.ry, gx, p.ry);
        rg.addColorStop(0, rgba(l.color, alpha));
        rg.addColorStop(0.45, rgba(l.color, alpha * 0.5));
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(gx - 9 - (p.seed % 5), -p.ry, 20 + (p.seed % 9), p.ry * 2);
      }
    }
    ctx.restore();

    // wet rim + ripples
    ctx.strokeStyle = `rgba(185,215,235,${0.07 + wet * 0.2})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, TAU); ctx.stroke();
    if (rain > 0.05) {
      for (let i = 0; i < (quality === 'low' ? 1 : 3); i++) {
        const phase = (time * (0.8 + i * 0.13) + p.seed * 0.137 + i * 0.37) % 1;
        const ox = (Math.sin(p.seed * (i + 2) * 3.1) * 0.55) * p.rx;
        const oy = (Math.cos(p.seed * (i + 1) * 2.3) * 0.5) * p.ry;
        const rr = 3 + phase * 13;
        ctx.strokeStyle = `rgba(200,225,245,${(1 - phase) * 0.38 * rain})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(ox, oy, rr, rr * 0.55, 0, 0, TAU); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Soft additive light bloom and wet-road specular pools below every lamp (skipped on the low preset).
  if (quality !== 'low') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const l of world.lights) {
      if (l.x + l.radius < left || l.x - l.radius > right || l.y + l.radius < top || l.y - l.radius > bottom) continue;
      const strength = lightFlicker(l, time);
      if (strength <= 0.01) continue;
      if (l.kind === 'headlight') {
        // beam pool on the ground
        ctx.save();
        ctx.translate(l.x, l.y);
        ctx.rotate(l.dir ?? 0);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, l.radius * 1.12, -0.4, 0.4); ctx.closePath(); ctx.clip();
        const beam = (0.12 + wet * 0.16) * strength * l.intensity;
        const bg2 = ctx.createRadialGradient(0, 0, 4, 0, 0, l.radius * 1.12);
        bg2.addColorStop(0, rgba(l.color, beam));
        bg2.addColorStop(0.42, rgba(l.color, beam * 0.5));
        bg2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bg2;
        ctx.fillRect(0, -l.radius * 1.2, l.radius * 1.3, l.radius * 2.4);
        ctx.restore();
        continue;
      }
      const rad = l.radius * (l.kind === 'flood' ? 1.15 : 0.95);
      const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, rad);
      g.addColorStop(0, rgba(l.color, 0.16 * strength * l.intensity));
      g.addColorStop(0.5, rgba(l.color, 0.06 * strength * l.intensity));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(l.x - rad, l.y - rad, rad * 2, rad * 2);

      // Wet asphalt mirrors the lamp as a long vertical pool of light.
      if (wet > 0.16 && (l.kind === 'street' || l.kind === 'flood' || l.kind === 'neon')) {
        const poolLen = l.kind === 'flood' ? 150 : 118;
        const py = l.y + poolLen * 0.35;
        ctx.save();
        ctx.translate(l.x, py);
        ctx.scale(l.kind === 'flood' ? 0.42 : 0.3, 1);
        const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, poolLen);
        const pa = wet * strength * l.intensity * (quality === 'high' ? 0.2 : 0.14);
        pg.addColorStop(0, rgba(l.color, pa));
        pg.addColorStop(0.5, rgba(l.color, pa * 0.42));
        pg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(0, 0, poolLen, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }
};

export const weatherLabelForTime = (seconds: number) => formatTime(seconds);
