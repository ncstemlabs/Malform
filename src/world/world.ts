import { TAU, mulberry32 } from '../core/utils';

export const WORLD_W = 3360;
export const WORLD_H = 2280;

export type AreaKind = 'residential' | 'commercial' | 'industrial' | 'medical' | 'park' | 'evac' | 'street';

export interface District {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  y: number;
  w: number;
  h: number;
  area: AreaKind;
  color: string;
}

export const DISTRICTS: District[] = [
  { id: 'heights', name: 'FALLEN HEIGHTS', subtitle: 'RESIDENTIAL BLOCK', x: 150, y: 180, w: 790, h: 700, area: 'residential', color: '#7fb7c9' },
  { id: 'market', name: 'MARKET ROW', subtitle: 'COMMERCIAL STRIP', x: 1260, y: 180, w: 790, h: 700, area: 'commercial', color: '#ffb56b' },
  { id: 'ironworks', name: 'IRONWORKS', subtitle: 'INDUSTRIAL YARD', x: 150, y: 1260, w: 790, h: 840, area: 'industrial', color: '#d1a06a' },
  { id: 'mercy', name: 'ST. MERCY', subtitle: 'HOSPITAL CAMPUS', x: 1260, y: 1260, w: 790, h: 840, area: 'medical', color: '#6fdcff' },
  { id: 'memorial', name: 'MEMORIAL PARK', subtitle: 'OVERGROWN GREEN', x: 2360, y: 180, w: 850, h: 700, area: 'park', color: '#74d68f' },
  { id: 'evac', name: 'EVAC CHECKPOINT', subtitle: 'MILITARY PERIMETER', x: 2360, y: 1260, w: 850, h: 840, area: 'evac', color: '#c7d28c' },
];

export const SIDEWALK_PAD = 28;

export interface RectCollider {
  shape: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  type: 'building' | 'vehicle' | 'prop' | 'barrier' | 'tree';
  nav: boolean;
  bossSolid: boolean;
  label?: string;
}
export interface CircleCollider {
  shape: 'circle';
  x: number;
  y: number;
  r: number;
  type: 'tree' | 'prop' | 'fountain';
  nav: boolean;
  bossSolid: boolean;
  label?: string;
}
export type Collider = RectCollider | CircleCollider;

export interface BuildingDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
  style: 'apartment' | 'shop' | 'galleria' | 'warehouse' | 'garage' | 'hospital' | 'annex' | 'tent' | 'booth' | 'container';
  roof: string;
  accent: string;
  awning?: string;
  shopfront?: boolean;
  damaged?: boolean;
  cross?: boolean;
}

export interface VehicleDef {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  type: 'sedan' | 'taxi' | 'van' | 'pickup' | 'truck' | 'bus' | 'ambulance' | 'police' | 'military';
  color: string;
}

export interface LightDef {
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity: number;
  flicker: number; // 0 steady, >0 random flicker
  broken?: boolean;
  kind: 'street' | 'neon' | 'flood' | 'headlight';
  /** Street lamps: pole arm direction (-1/1). Headlights: beam angle in radians. */
  dir?: number;
}

export interface PuddleDef {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  seed: number;
}

export interface TreeDef {
  x: number;
  y: number;
  r: number;
  hue: number;
  seed: number;
}

export interface BarricadeDef {
  x: number;
  y: number;
  w: number;
  h: number;
  rot?: number;
}

export interface CrateDef {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  label?: string;
}

export interface WorldData {
  w: number;
  h: number;
  districts: District[];
  colliders: Collider[];
  buildings: BuildingDef[];
  vehicles: VehicleDef[];
  lights: LightDef[];
  puddles: PuddleDef[];
  trees: TreeDef[];
  barricades: BarricadeDef[];
  crates: CrateDef[];
  debris: { x: number; y: number; r: number; a: number; c: number; kind: number }[];
  start: { x: number; y: number };
}

const rect = (
  x: number, y: number, w: number, h: number, type: RectCollider['type'], nav: boolean, bossSolid: boolean, label?: string,
): RectCollider => ({ shape: 'rect', x, y, w, h, type, nav, bossSolid, label });

const buildingCollider = (b: BuildingDef) =>
  rect(b.x, b.y, b.w, b.h, 'building', true, true, b.id);

export const buildWorld = (): WorldData => {
  const rng = mulberry32(20261230);
  const colliders: Collider[] = [];
  const buildings: BuildingDef[] = [];
  const vehicles: VehicleDef[] = [];
  const lights: LightDef[] = [];
  const trees: TreeDef[] = [];
  const barricades: BarricadeDef[] = [];
  const crates: CrateDef[] = [];
  const puddles: PuddleDef[] = [];

  const addBuilding = (b: BuildingDef) => {
    buildings.push(b);
    colliders.push(buildingCollider(b));
  };

  const addVehicle = (v: VehicleDef) => {
    vehicles.push(v);
    const swapped = Math.abs(Math.cos(v.rot)) < 0.5;
    const cw = swapped ? v.h : v.w;
    const ch = swapped ? v.w : v.h;
    colliders.push(rect(v.x - cw / 2, v.y - ch / 2, cw, ch, 'vehicle', true, false, v.type));
  };

  const addTree = (x: number, y: number, r: number) => {
    const tree: TreeDef = { x, y, r, hue: Math.floor(rng() * 22), seed: rng() };
    trees.push(tree);
    colliders.push({ shape: 'circle', x, y, r: r * 0.45, type: 'tree', nav: true, bossSolid: false, label: 'tree' });
  };

  // ─────────────── BUILDINGS ───────────────
  // Fallen Heights (NW)
  addBuilding({ id: 'ashworth', x: 200, y: 240, w: 300, h: 420, name: 'ASHWORTH APARTMENTS', style: 'apartment', roof: '#252c36', accent: '#ffc477', damaged: true });
  addBuilding({ id: 'laundry', x: 560, y: 600, w: 330, h: 240, name: 'SPIN CITY LAUNDRY', style: 'shop', roof: '#27303a', accent: '#6fdcff', awning: '#1f6f7a', shopfront: true });
  // Market Row (NE)
  addBuilding({ id: 'galleria', x: 1310, y: 230, w: 520, h: 300, name: 'VESPER GALLERIA', style: 'galleria', roof: '#262a33', accent: '#ffd08a', damaged: true });
  addBuilding({ id: 'pharmacy', x: 1310, y: 620, w: 170, h: 220, name: 'GRACE PHARMACY', style: 'shop', roof: '#222c33', accent: '#4fe3b4', awning: '#1e6b5d', shopfront: true });
  addBuilding({ id: 'liquor', x: 1490, y: 620, w: 170, h: 220, name: 'OLD TOWN LIQUOR', style: 'shop', roof: '#2b2830', accent: '#ff5e63', awning: '#6d2229', shopfront: true });
  addBuilding({ id: 'mart', x: 1670, y: 620, w: 180, h: 220, name: 'NITE OWL MART', style: 'shop', roof: '#2c2c30', accent: '#ffb347', awning: '#775221', shopfront: true });
  addBuilding({ id: 'noodle', x: 1860, y: 620, w: 160, h: 220, name: 'LUCKY NOODLE', style: 'shop', roof: '#2c2833', accent: '#ff6ec7', awning: '#6d275f', shopfront: true });
  // Ironworks (SW)
  addBuilding({ id: 'foundry', x: 200, y: 1330, w: 500, h: 380, name: 'IRONWORKS FOUNDRY', style: 'warehouse', roof: '#26282d', accent: '#ffae42', damaged: true });
  addBuilding({ id: 'garage', x: 250, y: 1810, w: 360, h: 220, name: 'DOCK 9 GARAGE', style: 'garage', roof: '#292a2d', accent: '#ffb14f', shopfront: true });
  addBuilding({ id: 'container1', x: 752, y: 1330, w: 148, h: 62, name: 'CARGO', style: 'container', roof: '#3e5a63', accent: '#57c2d1' });
  addBuilding({ id: 'container2', x: 752, y: 1404, w: 148, h: 62, name: 'CARGO', style: 'container', roof: '#6b4a35', accent: '#d68f58' });
  addBuilding({ id: 'container3', x: 790, y: 1540, w: 62, h: 150, name: 'CARGO', style: 'container', roof: '#56443c', accent: '#c7a26b' });
  // St. Mercy (SE)
  addBuilding({ id: 'hospital', x: 1310, y: 1320, w: 430, h: 360, name: 'ST. MERCY HOSPITAL', style: 'hospital', roof: '#222b36', accent: '#66d9ff', cross: true, damaged: true });
  addBuilding({ id: 'annex', x: 1790, y: 1320, w: 210, h: 270, name: 'ST. MERCY ANNEX', style: 'annex', roof: '#272c34', accent: '#93c5d9' });
  // Evac checkpoint (ES)
  addBuilding({ id: 'triage', x: 2500, y: 1330, w: 220, h: 180, name: 'TRIAGE', style: 'tent', roof: '#5c6658', accent: '#e8efe2', cross: true });
  addBuilding({ id: 'command', x: 2840, y: 1330, w: 190, h: 150, name: 'COMMAND', style: 'tent', roof: '#4f5a4c', accent: '#d8d2a8' });
  addBuilding({ id: 'booth', x: 3090, y: 1300, w: 96, h: 110, name: 'CHECKPOINT', style: 'booth', roof: '#333c3a', accent: '#b9d28c' });

  // ─────────────── VEHICLES ───────────────
  addVehicle({ x: 1500, y: 982, w: 92, h: 44, rot: 0, type: 'sedan', color: '#3c4c5e' });
  addVehicle({ x: 1790, y: 1140, w: 92, h: 44, rot: 0, type: 'taxi', color: '#b38c2f' });
  addVehicle({ x: 2580, y: 1002, w: 100, h: 46, rot: 0, type: 'pickup', color: '#5c4a3a' });
  addVehicle({ x: 555, y: 985, w: 92, h: 44, rot: 0, type: 'sedan', color: '#4a3a3c' });
  addVehicle({ x: 690, y: 1142, w: 96, h: 46, rot: 0, type: 'police', color: '#293440' });
  addVehicle({ x: 1050, y: 620, w: 46, h: 98, rot: Math.PI / 2, type: 'van', color: '#444c55' });
  addVehicle({ x: 1065, y: 1660, w: 50, h: 104, rot: Math.PI / 2, type: 'ambulance', color: '#d7dadf' });
  addVehicle({ x: 2150, y: 1360, w: 46, h: 98, rot: Math.PI / 2, type: 'sedan', color: '#3b4b50' });
  addVehicle({ x: 2246, y: 420, w: 46, h: 98, rot: Math.PI / 2, type: 'taxi', color: '#b38c2f' });
  addVehicle({ x: 1730, y: 1028, w: 196, h: 56, rot: 0, type: 'bus', color: '#3d5a55' });
  // Parking lots
  addVehicle({ x: 600, y: 328, w: 82, h: 40, rot: 0, type: 'sedan', color: '#465163' });
  addVehicle({ x: 760, y: 328, w: 88, h: 42, rot: 0, type: 'van', color: '#55504a' });
  addVehicle({ x: 605, y: 462, w: 92, h: 42, rot: 0, type: 'taxi', color: '#a98330' });
  addVehicle({ x: 790, y: 462, w: 88, h: 42, rot: 0, type: 'pickup', color: '#5d4a3b' });
  addVehicle({ x: 1915, y: 330, w: 44, h: 92, rot: Math.PI / 2, type: 'sedan', color: '#48525a' });
  addVehicle({ x: 1972, y: 460, w: 44, h: 92, rot: Math.PI / 2, type: 'van', color: '#3c4650' });
  addVehicle({ x: 1900, y: 1800, w: 92, h: 44, rot: 0, type: 'ambulance', color: '#d7dadf' });
  addVehicle({ x: 1350, y: 1806, w: 44, h: 92, rot: Math.PI / 2, type: 'sedan', color: '#414c58' });
  addVehicle({ x: 1870, y: 1900, w: 88, h: 42, rot: 0, type: 'sedan', color: '#4a4148' });
  addVehicle({ x: 2900, y: 1780, w: 132, h: 56, rot: 0, type: 'military', color: '#4d5842' });
  addVehicle({ x: 2500, y: 1770, w: 94, h: 46, rot: 0, type: 'military', color: '#414d3c' });
  addVehicle({ x: 830, y: 1500, w: 52, h: 124, rot: Math.PI / 2, type: 'truck', color: '#63513f' });

  // ─────────────── TREES ───────────────
  const parkTrees: [number, number, number][] = [
    [2445, 250, 34], [2630, 285, 30], [3015, 265, 36], [3140, 345, 30], [2445, 480, 28],
    [2495, 660, 34], [2620, 770, 30], [2700, 735, 24], [2900, 775, 34], [3060, 650, 36],
    [3150, 800, 30], [3000, 420, 28], [2405, 810, 26], [3200, 520, 26],
  ];
  for (const [x, y, r] of parkTrees) addTree(x, y, r);
  // Sparse sidewalk trees
  addTree(905, 560, 22);
  addTree(1245, 760, 22);
  addTree(2335, 700, 24);
  addTree(1260, 2070, 22);
  addTree(270, 2080, 24);

  // ─────────────── PARK FOUNTAIN & STATUE ───────────────
  colliders.push({ shape: 'circle', x: 2800, y: 520, r: 52, type: 'fountain', nav: true, bossSolid: true, label: 'fountain' });
  colliders.push(rect(2505, 330, 44, 44, 'prop', true, false, 'statue'));
  colliders.push(rect(3050, 500, 70, 26, 'prop', true, false, 'bench'));
  colliders.push(rect(2570, 500, 70, 26, 'prop', true, false, 'bench'));

  // ─────────────── EVAC CRATES / SANDBAGS ───────────────
  const evacCrates: [number, number, number, number, string][] = [
    [2430, 1600, 46, 46, '#4e5846'], [2482, 1600, 46, 46, '#555f4a'], [2430, 1652, 46, 46, '#465040'],
    [3020, 1620, 54, 44, '#4b5543'], [3080, 1620, 44, 44, '#535c47'], [3020, 1670, 54, 44, '#4b5543'],
    [2760, 1900, 56, 46, '#4a5342'], [2740, 1956, 46, 46, '#555e48'],
  ];
  for (const [x, y, w, h, c] of evacCrates) {
    crates.push({ x, y, w, h, color: c });
    colliders.push(rect(x, y, w, h, 'prop', true, false, 'crate'));
  }
  // Barricades: striped barriers that funnel movement
  const bars: [number, number, number, number][] = [
    [2360, 1530, 22, 120], [2360, 1840, 22, 110], [3220, 1560, 22, 100], [3220, 1900, 22, 90],
    [1590, 1232, 100, 20], [1560, 900, 100, 20], [2180, 1232, 90, 20], [2090, 900, 90, 20],
    [60, 940, 22, 110], [60, 1500, 22, 100], [3300, 1600, 22, 110],
  ];
  for (const [x, y, w, h] of bars) {
    barricades.push({ x, y, w, h });
    colliders.push(rect(x, y, w, h, 'barrier', true, false, 'barricade'));
  }

  // ─────────────── LIGHTS ───────────────
  const street = (x: number, y: number, color = '#ffd08a', radius = 175, flicker = 0, broken = false, dir = 0) =>
    lights.push({ x, y, radius, color, intensity: 0.9, flicker, broken, kind: 'street', dir });
  street(938, 892, '#ffd08a', 185, 0, false, 1);
  street(1258, 892, '#ffd08a', 180, 0.4, false, -1);
  street(938, 1244, '#ffd08a', 185, 0, false, 1);
  street(1258, 1244, '#ffd08a', 190, 0, false, -1);
  street(340, 916, '#ffd08a', 170, 0, false, 1);
  street(712, 916, '#9fd8ff', 170, 0, true, 1);
  street(1560, 916, '#ffd08a', 185, 0.25, false, 1);
  street(1930, 916, '#ffd08a', 175, 0, false, 1);
  street(2500, 916, '#ffd08a', 180, 0, false, 1);
  street(2940, 916, '#9fd8ff', 180, 0.6, false, 1);
  street(440, 1226, '#ffd08a', 180, 0, false, -1);
  street(720, 1226, '#ffd08a', 170, 0.5, false, -1);
  street(1600, 1226, '#ffd08a', 185, 0, false, -1);
  street(1900, 1226, '#ffd08a', 170, 0, false, -1);
  street(2540, 1226, '#ffd08a', 180, 0, false, -1);
  street(3000, 1226, '#9fd8ff', 180, 0.3, false, -1);
  street(962, 360, '#ffd08a', 170, 0, false, 1);
  street(1226, 560, '#ffd08a', 175, 0.3, false, -1);
  street(962, 1520, '#ffd08a', 175, 0, false, 1);
  street(1228, 1840, '#9fd8ff', 170, 0, true, -1);
  street(2082, 390, '#ffd08a', 170, 0, false, 1);
  street(2324, 640, '#ffd08a', 170, 0.4, false, -1);
  street(2082, 1500, '#ffd08a', 175, 0, false, 1);
  street(2324, 1880, '#ffd08a', 170, 0, false, -1);
  // Neon sign glow lights
  const neon = (x: number, y: number, color: string, radius = 130, flicker = 0.2) =>
    lights.push({ x, y, radius, color, intensity: 0.75, flicker, kind: 'neon' });
  neon(650, 840, '#6fdcff', 135, 0.3);
  neon(1410, 840, '#4fe3b4', 120, 0.1);
  neon(1590, 840, '#ff5e63', 120, 0.3);
  neon(1770, 840, '#ffb347', 125, 0.15);
  neon(1945, 840, '#ff6ec7', 120, 0.5);
  neon(1525, 1560, '#66d9ff', 150, 0.1);
  neon(430, 2032, '#ffae42', 130, 0.2);
  neon(1330, 250, '#ffd08a', 130, 0.15);
  // Abandoned vehicles left with their headlights on: directional beams that cut the dark.
  const headlight = (x: number, y: number, dir: number, color = '#ffe2b0', radius = 250, flicker = 0.08) =>
    lights.push({ x, y, radius, color, intensity: 0.85, flicker, kind: 'headlight', dir });
  headlight(734, 1142, 0, '#d9ecff', 265, 0.06); // police cruiser across Vesper
  headlight(1065, 1706, Math.PI / 2, '#e9f4ff', 255, 0.1); // ambulance on Ash St
  headlight(2622, 1002, 0, '#ffe2b0', 245, 0.14); // pickup on Vesper
  headlight(2960, 1780, 0, '#ffe7bc', 285, 0.05); // military truck at evac
  headlight(1049, 667, Math.PI / 2, '#ffe2b0', 230, 0.2); // stalled van on Ash St
  // Evac floodlights
  lights.push({ x: 2420, y: 1300, radius: 250, color: '#e6f4ff', intensity: 0.85, flicker: 0.05, kind: 'flood' });
  lights.push({ x: 3050, y: 1510, radius: 240, color: '#e6f4ff', intensity: 0.85, flicker: 0.05, kind: 'flood' });
  lights.push({ x: 2760, y: 2020, radius: 225, color: '#e6f4ff', intensity: 0.8, flicker: 0.1, kind: 'flood' });

  // ─────────────── PUDDLES ───────────────
  const addPuddle = (x: number, y: number, rx: number, ry: number, rot = 0) =>
    puddles.push({ x, y, rx, ry, rot, seed: rng() * 1000 });
  addPuddle(1390, 1100, 86, 30, 0.1);
  addPuddle(850, 1090, 74, 26, -0.15);
  addPuddle(2620, 1120, 96, 32, 0.06);
  addPuddle(3160, 1040, 60, 22, -0.1);
  addPuddle(1060, 800, 34, 72, 0.05);
  addPuddle(1136, 1430, 30, 64, -0.05);
  addPuddle(2170, 760, 30, 66, 0.04);
  addPuddle(2232, 1820, 32, 68, -0.06);
  addPuddle(480, 1072, 56, 20, 0.1);
  addPuddle(2000, 1048, 44, 18, -0.08);
  addPuddle(1600, 1058, 40, 16, 0.04);
  addPuddle(760, 780, 62, 24, 0.2);
  addPuddle(1740, 560, 42, 18, -0.2);
  addPuddle(360, 1880, 46, 18, 0.1);
  addPuddle(1620, 1750, 52, 22, -0.1);
  addPuddle(2680, 400, 46, 24, 0.3);
  addPuddle(2960, 690, 54, 26, -0.2);
  addPuddle(2800, 520, 40, 20, 0.1);
  addPuddle(2620, 1540, 58, 22, 0.05);
  addPuddle(3060, 1900, 62, 26, -0.08);
  addPuddle(680, 350, 44, 18, 0.1);
  addPuddle(1510, 470, 48, 18, -0.12);
  addPuddle(118, 1600, 20, 52, 0.02);
  addPuddle(1700, 2160, 74, 24, 0.04);

  // ─────────────── DEBRIS (visual only) ───────────────
  const debris: WorldData['debris'] = [];
  // scatter around streets, lots, block edges
  for (let i = 0; i < 420; i++) {
    let x = 0;
    let y = 0;
    const mode = rng();
    if (mode < 0.45) {
      // main roads
      const road = rng();
      if (road < 0.5) { x = 80 + rng() * (WORLD_W - 160); y = 930 + rng() * 290; }
      else if (road < 0.75) { x = 955 + rng() * 270; y = 40 + rng() * (WORLD_H - 80); }
      else { x = 2080 + rng() * 250; y = 40 + rng() * (WORLD_H - 80); }
    } else {
      x = 100 + rng() * (WORLD_W - 200);
      y = 120 + rng() * (WORLD_H - 240);
    }
    // Skip building footprints
    if (buildings.some((b) => x > b.x - 8 && x < b.x + b.w + 8 && y > b.y - 8 && y < b.y + b.h + 8)) continue;
    debris.push({ x, y, r: 2 + rng() * 7, a: rng() * TAU, c: Math.floor(rng() * 5), kind: Math.floor(rng() * 4) });
  }

  return {
    w: WORLD_W, h: WORLD_H, districts: DISTRICTS, colliders, buildings, vehicles, lights, puddles, trees, barricades, crates, debris,
    start: { x: 1095, y: 1070 },
  };
};

export const districtAt = (world: WorldData, x: number, y: number): District | { id: string; name: string; subtitle: string; color: string } => {
  for (const d of world.districts) {
    if (x >= d.x - SIDEWALK_PAD && x <= d.x + d.w + SIDEWALK_PAD && y >= d.y - SIDEWALK_PAD && y <= d.y + d.h + SIDEWALK_PAD) return d;
  }
  return { id: 'crossing', name: 'VESPER CROSSING', subtitle: 'HEART OF THE FALLEN CITY', color: '#ff5e4a' };
};
