import { clamp, dist, formatTime, pickWeighted, rand, randInt, TAU } from '../core/utils';
import { baseHeadshotChance, clearProfile, clearRunSave, createDefaultProfile, hasStoredProfile, loadProfile, readRunSave, saveProfile, trainingCost, weaponPhase, writeRunSave } from '../core/storage';
import type { GraphicsQuality, Profile } from '../core/storage';
import { RESERVED_KEYS, contextOf, keyLabel, sanitizeKeybinds } from '../core/keybinds';
import type { BindAction } from '../core/keybinds';
import type { BossId, EnemyKind, GameState, SlotKey, WeatherKind } from '../core/types';
import { WEAPONS, SLOT_LABELS, buildGunRuntime, buildMeleeRuntime, buildUtilityRuntime, createBaseStats, normalizePhase, phaseUpgradeCost, phaseBonusText, weaponsUnlockedAtPhase } from '../data/weapons';
import { COIN_INFLATION, FIRST_KILL_BONUS, REVIVE_BASE_COINS, REVIVE_GROWTH, rerollCostFor } from '../data/economy';
import type { CombatStats, GunRuntime } from '../data/weapons';
import { CHARMS } from '../data/charms';
import { BOSS_DEFS, BOSS_ORDER, ENEMY_DEFS } from '../data/enemies';
import { UPGRADES_BY_ID, rarityWeights, rollUpgradeCards } from '../data/upgrades';
import type { UpgradeCard } from '../data/upgrades';
import { getShopItem, getShopView, getResearchView } from '../data/shop';
import { ULTIMATES } from '../data/ultimates';
import type { UltimateId } from '../data/ultimates';
import { GLOBAL_BY_ID, globalBonuses } from '../data/global';
import { AVATARS, AVATAR_COLOR_RE, resolveAvatar } from '../data/avatars';
import type { AvatarColors } from '../data/avatars';
import { WEATHER_DEFS } from '../systems/weather';
import { NIGHTMARE_CAP } from '../systems/difficulty';
import { buildWorld, districtAt, type WorldData } from '../world/world';
import { createWorldCanvas, drawWorldBase } from '../world/renderer';
import { renderLighting, type DynamicLight } from '../world/lighting';
import { AudioSystem } from '../systems/audio';
import { InputSystem } from '../systems/input';
import { TouchControls } from '../systems/touch';
import { WeatherSystem } from '../systems/weather';
import { DifficultySystem, bossEntryAt } from '../systems/difficulty';
import { FlowField } from '../systems/pathfinding';
import { UI } from '../ui/UI';
import { RunState, createModifiers } from './run';
import type { RunModifiers, SummaryUpgrade } from './run';
import { CONTRACT_META, advanceContracts, dailyAvailable, dailyRewardFor, ensureDaily, nextStreakDay, todayKey } from '../data/retention';
import { createPlayer, drawPlayer, updatePlayer } from './player';
import type { PlayerState } from './player';
import { spawnBossEnemy, spawnEnemy, findSpawnPosition, updateEnemies, drawEnemies } from './enemies';
import { currentBoss } from './bosses';
import {
  damageEnemy, damagePlayer, explodeAt, killEnemy, updateWeapons, updateProjectiles, updateDrone, useMelee, useUtility, selectSlot,
} from './combat';
import type { DamageOpts, DamageResult, ExplodeOpts } from './combat';
import { updatePickups, drawPickups, spawnPickupAt, spawnBossRewards } from './pickups';
import {
  updateWorldFx, drawGroundFx, drawTopFx, drawCorpses, addFloat, spawnBurst, spawnEmber, spawnDust, spawnTrail, spawnPortalFx,
  spawnCrosshairFx, spawnExplosionFx, spawnShockwave, addArc, addTelegraph, addSlashFx, collectDynamicLights, spawnParticle,
} from './worldfx';
import {
  createTutorialState, startTutorialStep, updateTutorial, onTutorialPickup, onTutorialUpgradeSelected, onTutorialPurchase, onTutorialEnemyKilled,
  tutorialStepId, finishTourStep, TUTORIAL_STARTER_COST, isTrainingShopStep, clawbackTutorialCoins,
} from './tutorial';
import type { TutorialState } from './tutorial';
import type {
  Enemy, PlayerProjectile, EnemyProjectile, Pickup, Particle, FloatText, Telegraph, ShockwaveFx, ArcFx, ExplosionFx, FireZone,
  ShockField, Mine, ThrownUtility, SlashFx, DroneState, CorpseFx,
} from './entities';

export interface RunSummary {
  mode: 'normal' | 'tutorial';
  time: number;
  kills: number;
  headshots: number;
  coinsEarned: number;
  headsEarned: number;
  charmsCollected: number;
  bossesDefeated: BossId[];
  bossNames: string[];
  upgrades: SummaryUpgrade[];
  newBest: boolean;
  bestTime: number;
  damageDealt: number;
  damageTaken: number;
  level: number;
  survivedTutorial: boolean;
}

export type ShopReturn = 'menu' | 'run' | 'dead';

export interface SavedRunInfo {
  time: number;
  kills: number;
  level: number;
  bosses: number;
  health: number;
  maxHealth: number;
  coinsEarned: number;
  savedAt: number;
}

interface RunSnapshotV1 {
  version: 1;
  savedAt: number;
  run: Record<string, unknown>;
  enemies: Enemy[];
  pickups: Pickup[];
  player: { x: number; y: number; aimAngle: number };
  idCounter: number;
  game: {
    bossScheduleIndex: number; directorTimer: number; bossDefeatedCount: number; maxBossIndex: number;
    maxTierAnnounced: boolean; maxTierTimer: number; streak: number; streakTimer: number; streakBest: number; lastKillAt: number;
    nextSupplyAt: number; nextSurgeAt: number; nextEliteAt: number; difficultyMaxReached: boolean;
  };
  drone?: DroneState;
  mines?: Mine[];
  fireZones?: FireZone[];
  shockFields?: ShockField[];
  weather?: WeatherKind;
}

/**
 * RunState fields that are rebuilt from the profile on restore. Every other own field of the live run is saved
 * automatically, so new run fields are never silently lost when a run is continued.
 */
const RUN_SNAPSHOT_EXCLUDE = new Set(['profile', 'globals', 'stats', 'guns', 'meleeRt', 'utilityRt', 'mode']);

/** Reads the saved mid-run snapshot summary shown on the main menu. Returns null when nothing valid is saved. */
export const savedRunInfo = (): SavedRunInfo | null => {
  const raw = readRunSave() as Partial<RunSnapshotV1> | null;
  if (!raw || !raw.run || typeof raw.run !== 'object') return null;
  const run = raw.run as Record<string, unknown>;
  const time = Number(run.elapsed);
  if (!Number.isFinite(time) || time <= 0) return null;
  const maxHealth = Math.max(1, Number(run.maxHealth) || 100);
  const health = Math.min(maxHealth, Math.max(0, Number(run.health) || 0));
  if (health <= 0) return null;
  return {
    time,
    kills: Math.max(0, Number(run.kills) || 0),
    level: Math.max(0, Number(run.charmLevel) || 0),
    bosses: Array.isArray(run.bossKills) ? run.bossKills.length : 0,
    health,
    maxHealth,
    coinsEarned: Math.max(0, Number(run.coinsEarned) || 0),
    savedAt: Number(raw.savedAt) || Date.now(),
  };
};

/** Seconds the survivor spends climbing into the Helicopter Gunship before it takes off and fires. */
export const GUNSHIP_BOARD_TIME = 0.9;
/** Seconds the run-start OUTBREAK banner stays up. The first upgrade screen waits for it to finish. */
const OPENING_BANNER_TIME = 2.8;

export class Game {
  world: WorldData;
  bgCanvas: HTMLCanvasElement;
  weather: WeatherSystem;
  menuWeather: WeatherSystem;
  difficulty = new DifficultySystem();
  audio = new AudioSystem();
  input = new InputSystem();
  touch!: TouchControls;
  ui!: UI;
  profile: Profile;

  state: GameState = 'title';
  settingsReturn: GameState = 'menu';
  shopReturn: ShopReturn = 'menu';
  codexReturn: 'menu' | 'paused' = 'menu';
  run: RunState | null = null;
  player: PlayerState;

  cam = { x: 1100, y: 1070, zoom: 1.1, shakeX: 0, shakeY: 0, viewW: 1280, viewH: 800 };
  screenW = 1280;
  screenH = 800;
  dpr = 1;
  canvas!: HTMLCanvasElement;
  ctx!: CanvasRenderingContext2D;
  time = 0;
  lastTs = 0;
  lastDt = 0;
  shakePower = 0;
  hurtVignette = 0;
  menuCamX = 1200;
  menuCamY = 1050;

  enemies: Enemy[] = [];
  enemyProjectiles: EnemyProjectile[] = [];
  projectiles: PlayerProjectile[] = [];
  pickups: Pickup[] = [];
  particles: Particle[] = [];
  floats: FloatText[] = [];
  corpses: CorpseFx[] = [];
  telegraphs: Telegraph[] = [];
  shockwaves: ShockwaveFx[] = [];
  arcs: ArcFx[] = [];
  explosions: ExplosionFx[] = [];
  fireZones: FireZone[] = [];
  shockFields: ShockField[] = [];
  mines: Mine[] = [];
  thrown: ThrownUtility[] = [];
  slashes: SlashFx[] = [];
  drone: DroneState = {
    active: false, timer: 0, maxTimer: 14, angle: 0, x: 0, y: 0, cooldown: 0, shotTimer: 0, targetId: null, damage: 14, range: 430, fireRate: 2.6,
  };

  flow: FlowField;
  bossFlow: FlowField;
  bossScheduleIndex = 0;
  directorTimer = 0;
  bossDefeatedCount = 0;
  /** Field event clocks: supply caches, horde surges and elite bounties. */
  nextSupplyAt = 22;
  nextSurgeAt = 40;
  nextEliteAt = 78;
  lastDistrictId = '';
  lastDistrictCheck = 0;
  private idCounter = 1;
  private runSaveTimer = 0;
  tutorial: TutorialState | null = null;
  currentCards: UpgradeCard[] = [];
  summary: RunSummary | null = null;
  private runFinalized = false;
  private dirty = false;
  private saveTimer = 0;
  private messageCooldown = 0;
  streak = 0;
  streakTimer = 0;
  lastKillAt = 0;
  streakBest = 0;
  streakLostAt = 0;
  ultFlash = 0;
  nukeFlash = 0;
  aegisPulse = 0;
  maxTierAnnounced = false;
  maxTierTimer = 0;
  maxBossIndex = 0;
  orbitalTick = 0;
  singTick = 0;

  constructor(profile?: Profile) {
    this.profile = profile ?? loadProfile();
    if (ensureDaily(this.profile)) saveProfile(this.profile);
    this.input.setBinds(this.profile.settings.keybinds);
    this.world = buildWorld();
    this.bgCanvas = createWorldCanvas(this.world);
    this.weather = new WeatherSystem('clear');
    this.menuWeather = new WeatherSystem('rain', true);
    this.player = createPlayer(this.world.start.x, this.world.start.y);
    this.flow = new FlowField(this.world, 14, false);
    this.bossFlow = new FlowField(this.world, 50, true);
  }

  async init() {
    this.canvas = document.getElementById('game') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.input.attach(this.canvas);
    this.input.onAnyInput = () => {
      this.audio.unlock();
      this.applyAudioSettings();
    };
    this.ui = new UI(this);
    this.touch = new TouchControls(this);
    this.touch.init();
    // A fresh profile on a touch screen starts on the balanced preset for smooth frame rates.
    // Apply it before the first resize so the canvas gets the matching pixel-ratio cap.
    if (!hasStoredProfile() && this.touch.isTouchDevice) {
      // Fresh touch profile: balanced preset and the compact HUD keep phones readable and smooth.
      if (this.profile.settings.graphics === 'high') this.profile.settings.graphics = 'medium';
      this.profile.settings.compactHud = true;
      this.saveNow();
    }
    window.addEventListener('resize', () => this.resize());
    this.resize();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pauseGame();
    });
    // Switching windows or apps pauses the run so the survivor is never lost while away.
    window.addEventListener('blur', () => {
      if (this.state === 'playing') this.pauseGame();
    });
    // Swiping the app away or closing the tab saves the current run so it can be continued later.
    const saveOnLeave = () => {
      this.saveNow();
      if (this.run && this.run.mode === 'normal' && !this.runFinalized && this.run.health > 0 && this.player.alive) this.writeRunSnapshot();
    };
    window.addEventListener('pagehide', saveOnLeave);
    window.addEventListener('beforeunload', saveOnLeave);
    this.applyAudioSettings();
    this.ui.applySettings();
    this.touch.syncMode();
    document.documentElement.dataset.graphics = this.profile.settings.graphics;
    this.enterTitle();
    this.lastTs = performance.now();
    requestAnimationFrame((ts) => this.loop(ts));
  }

  applyAudioSettings() {
    const s = this.profile.settings;
    this.audio.setVolumes(s.masterVolume, s.sfxVolume, s.ambienceVolume);
  }

  quality(): GraphicsQuality {
    return this.profile.settings.graphics;
  }

  /** Scales spawned effect counts with the graphics preset. */
  fxScale(): number {
    const q = this.profile.settings.graphics;
    return q === 'low' ? 0.5 : q === 'medium' ? 0.78 : 1;
  }

  particleCap(): number {
    const q = this.profile.settings.graphics;
    return q === 'low' ? 380 : q === 'medium' ? 650 : 900;
  }

  resize() {
    this.screenW = window.innerWidth;
    this.screenH = window.innerHeight;
    const touchOn = document.documentElement.dataset.touch === 'true';
    const q = this.profile.settings.graphics;
    // Touch screens render more pixels per CSS pixel, so the cap is lower there.
    const cap = q === 'low' ? 1 : q === 'medium' ? (touchOn ? 1.25 : 1.5) : touchOn ? 1.5 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, cap);
    this.canvas.width = Math.round(this.screenW * this.dpr);
    this.canvas.height = Math.round(this.screenH * this.dpr);
    this.cam.zoom = clamp(Math.min(this.screenW / 1280, this.screenH / 800), 0.72, 1.38);
    this.cam.viewW = this.screenW / this.cam.zoom;
    this.cam.viewH = this.screenH / this.cam.zoom;
    this.touch?.layout();
  }

  nextId() {
    return this.idCounter++;
  }

  // ─────────────── data helpers exposed to modules ───────────────

  addFloat(x: number, y: number, text: string, color = '#f1f5f8', size = 14, crit = false) {
    addFloat(this, x, y, text, color, size, crit);
  }

  spawnParticle(p: Particle) { spawnParticle(this, p); }
  spawnBurst(x: number, y: number, count: number, color: string, speed: number, duration: number, kind: Particle['kind'], color2?: string) {
    spawnBurst(this, x, y, count, color, speed, duration, kind, color2);
  }
  spawnEmber(x: number, y: number, count: number, color: string) { spawnEmber(this, x, y, count, color); }
  spawnDust(x: number, y: number, count: number, color: string) { spawnDust(this, x, y, count, color); }
  spawnTrail(x: number, y: number, color: string, size: number) { spawnTrail(this, x, y, color, size); }
  spawnPortalFx(x: number, y: number, color: string) { spawnPortalFx(this, x, y, color); }
  spawnCrosshairFx(x: number, y: number) { spawnCrosshairFx(this, x, y); }
  spawnExplosionFx(x: number, y: number, radius: number, color: string, color2: string, duration: number) { spawnExplosionFx(this, x, y, radius, color, color2, duration); }
  spawnShockwave(x: number, y: number, startR: number, endR: number, duration: number, color: string, width: number) { spawnShockwave(this, x, y, startR, endR, duration, color, width); }
  addArc(x1: number, y1: number, x2: number, y2: number, color: string, width: number, life: number, jitter = 12) { addArc(this, x1, y1, x2, y2, color, width, life, jitter); }
  addTelegraph(kind: 'circle' | 'line', x: number, y: number, radius: number, duration: number, damage: number, color: string, source: 'boss' | 'brute' | 'lightning', opts: { x2?: number; y2?: number; width?: number } = {}) {
    return addTelegraph(this, kind, x, y, radius, duration, damage, color, source, opts);
  }
  addSlashFx(x: number, y: number, angle: number, arc: number, reach: number, color: string, weaponId: string) { addSlashFx(this, x, y, angle, arc, reach, color, weaponId); }

  addShake(amount: number) {
    if (!this.profile.settings.screenShake) return;
    this.shakePower = Math.min(26, Math.max(this.shakePower, amount));
  }

  addShockwave(x: number, y: number, startR: number, endR: number, duration: number, color: string, width: number) {
    spawnShockwave(this, x, y, startR, endR, duration, color, width);
  }

  spawnCorpse(e: Enemy) {
    const size = e.boss ? e.radius * 1.15 : e.radius;
    this.corpses.push({
      x: e.x, y: e.y, angle: e.facing, kind: e.kind, size, life: e.boss ? 6 : 4.2, maxLife: e.boss ? 6 : 4.2,
      seed: rand(0, TAU), color: e.boss ? e.boss.def.accent : (ENEMY_DEFS[e.kind]?.color ?? '#8f9a8a'),
    });
    if (this.corpses.length > 40) this.corpses.shift();
  }

  spawnAddEnemy(kind: EnemyKind, x: number, y: number): Enemy {
    return spawnEnemy(this, kind, x, y, { summoned: true });
  }

  summonAdd(kind: EnemyKind, x: number, y: number) {
    const e = spawnEnemy(this, kind, x, y, { summoned: true });
    this.spawnPortalFx(e.x, e.y, '#c77bff');
    return e;
  }

  summonEgg(x: number, y: number, hatch: number) {
    const e = spawnEnemy(this, 'egg', x, y, { hatch });
    this.spawnPortalFx(e.x, e.y, '#ff6ec7');
    return e;
  }

  fireEnemyProjectile(x: number, y: number, angle: number, speed: number, damage: number, kind: EnemyProjectile['kind'], color: string, radius = 7) {
    const p: EnemyProjectile = {
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, radius, damage, life: 6.5, maxLife: 6.5, color, kind, rot: angle,
      spin: kind === 'bone' ? 11 : 0, trail: [],
    };
    this.enemyProjectiles.push(p);
  }

  damageEnemy(e: Enemy, amount: number, opts: DamageOpts): DamageResult {
    return damageEnemy(this, e, amount, opts);
  }

  damagePlayer(amount: number, sx: number, sy: number, source: string): boolean {
    return damagePlayer(this, amount, sx, sy, source);
  }

  explodeAt(x: number, y: number, radius: number, damage: number, opts: ExplodeOpts) {
    explodeAt(this, x, y, radius, damage, opts);
  }

  playerMessage(text: string, color = '#ffb56b') {
    if (this.messageCooldown > 0) return;
    this.messageCooldown = 1.1;
    this.addFloat(this.player.x, this.player.y - 54, text, color, 13);
  }

  markDirty() {
    this.dirty = true;
    if (this.saveTimer > 1.5) this.saveTimer = 1.5;
  }

  saveNow() {
    saveProfile(this.profile);
    this.dirty = false;
  }

  // ─────────────── state transitions ───────────────

  private clearRunEntities() {
    this.enemies = [];
    this.enemyProjectiles = [];
    this.projectiles = [];
    this.pickups = [];
    this.particles = [];
    this.floats = [];
    this.corpses = [];
    this.telegraphs = [];
    this.shockwaves = [];
    this.arcs = [];
    this.explosions = [];
    this.fireZones = [];
    this.shockFields = [];
    this.mines = [];
    this.thrown = [];
    this.slashes = [];
    this.drone.active = false;
    this.flow = new FlowField(this.world, 14, false);
    this.bossFlow = new FlowField(this.world, 50, true);
  }

  private resetGameplay() {
    this.clearRunEntities();
    this.player = createPlayer(this.world.start.x, this.world.start.y);
    this.cam.x = this.world.start.x;
    this.cam.y = this.world.start.y;
    this.shakePower = 0;
    this.cam.shakeX = 0;
    this.cam.shakeY = 0;
    this.hurtVignette = 0;
    this.directorTimer = 0.6;
    this.bossScheduleIndex = 0;
    this.bossDefeatedCount = 0;
    this.nextSupplyAt = 22;
    this.nextSurgeAt = 40;
    this.nextEliteAt = 78;
    this.runSaveTimer = 0;
    this.lastDistrictId = '';
    this.lastDistrictCheck = 0;
    this.currentCards = [];
    this.summary = null;
    this.runFinalized = false;
    this.streak = 0;
    this.streakTimer = 0;
    this.lastKillAt = 0;
    this.streakBest = 0;
    this.streakLostAt = 0;
    this.ultFlash = 0;
    this.nukeFlash = 0;
    this.aegisPulse = 0;
    this.maxTierAnnounced = false;
    this.maxTierTimer = 0;
    this.maxBossIndex = 0;
    this.orbitalTick = 0;
    this.singTick = 0;
    this.weather.reset();
    this.difficulty.reset();
    this.ui.hideWeatherAlert();
    this.dirty = true;
    this.saveTimer = 1.5;
  }

  /** Drop transient input from the keyboard, mouse and any held touch controls. */
  private resetInput() {
    this.input.clearTransient();
    this.touch?.reset();
  }

  /** Touch aim starts right of the survivor so utilities have a sane default direction. */
  private primeTouchInput() {
    if (document.documentElement.dataset.touch === 'true') {
      this.input.mouseX = this.screenW * 0.62;
      this.input.mouseY = this.screenH * 0.42;
      this.input.mouseDown = false;
    }
    this.touch?.layout();
  }

  startRun() {
    if (this.run && this.run.mode === 'normal') this.finalizeRun(false);
    // A new run replaces any saved run from before.
    clearRunSave();
    this.run = new RunState(this.profile, 'normal');
    this.tutorial = null;
    this.resetGameplay();
    this.state = 'playing';
    this.audio.unlock();
    this.audio.setAmbience(this.profile.settings.ambienceVolume, 0, 0);
    this.resetInput();
    this.primeTouchInput();
    this.ui.hideTutorial();
    this.ui.hideOverlay();
    this.ui.showHud(true);
    this.ui.hideBossCinematic();
    if (this.run.hardcore) {
      this.ui.toast('HARDCORE MODE ACTIVE — enemies hit harder, spawn faster and drop more coins.', 'danger', 'skull');
    }
    // Opening rush: a weak ring of walkers emerges near weapon range so the fight starts at once.
    for (let i = 0; i < 8; i++) {
      const pos = findSpawnPosition(this, { x: this.player.x, y: this.player.y, min: 250, max: 420 });
      const e = spawnEnemy(this, 'walker', pos.x, pos.y, {});
      this.spawnPortalFx(e.x, e.y, '#7fa66a');
    }
    this.audio.play('portal', 0.7);
    this.ui.announce('FALLEN CITY QUARANTINE', 'OUTBREAK', 'Kill the infected · Bank their coins · Upgrade fast', 'danger', OPENING_BANNER_TIME);
    this.ui.updateHud(this);
  }

  startTutorial() {
    if (this.run && this.run.mode === 'normal') this.finalizeRun(false);
    // Returning survivors already know the shop; they skip that step but still train with the Noob Pistol.
    const returning = this.profile.stats.runs > 0;
    this.run = new RunState(this.profile, 'tutorial');
    this.resetGameplay();
    // Training stays clear: no weather shifts mid-lesson.
    this.weather.reset(99999);
    this.tutorial = createTutorialState(returning);
    this.state = 'playing';
    this.audio.unlock();
    this.resetInput();
    this.primeTouchInput();
    this.ui.hideOverlay();
    this.ui.showHud(true);
    this.ui.updateHud(this);
    startTutorialStep(this, 0);
    this.saveNow();
  }

  skipTutorial() {
    clawbackTutorialCoins(this);
    this.profile.tutorialComplete = true;
    this.tutorial = null;
    this.run = null;
    this.saveNow();
    this.enterMenu();
  }

  finishTutorial() {
    if (this.run?.mode === 'tutorial') {
      clawbackTutorialCoins(this);
      this.profile.tutorialComplete = true;
      this.saveNow();
    }
    this.state = 'tutorialComplete';
    this.resetInput();
    this.ui.hideTutorial();
    this.audio.play('victory');
    this.ui.showTutorialComplete();
  }

  enterTitle() {
    this.resetInput();
    this.touch?.reset();
    this.run = null;
    this.tutorial = null;
    this.state = 'title';
    this.ui.hideHud();
    this.ui.hideTutorial();
    this.audio.setAmbience(this.profile.settings.ambienceVolume, 0.8, 0.1);
    this.ui.showTitle();
  }

  confirmTitle() {
    if (this.state !== 'title') return;
    this.audio.unlock();
    this.audio.play('click');
    this.enterMenu();
  }

  enterMenu() {
    this.resetInput();
    this.touch?.reset();
    if (ensureDaily(this.profile)) this.saveNow();
    this.runSaveTimer = 0;
    this.run = null;
    this.tutorial = null;
    this.state = 'menu';
    this.ui.hideHud();
    this.ui.hideTutorial();
    this.audio.setAmbience(this.profile.settings.ambienceVolume, 0.8, 0.1);
    this.ui.showMenu();
  }

  showScreen(screen: 'menu' | 'loadout' | 'shop' | 'stats' | 'settings') {
    this.resetInput();
    if (screen === 'menu') { this.enterMenu(); return; }
    if (screen === 'shop') {
      this.state = 'shop';
      this.shopReturn = 'menu';
      this.ui.hideHud();
      this.ui.showShop(false);
      return;
    }
    this.state = screen;
    this.ui.hideHud();
    if (screen === 'loadout') this.ui.showLoadout();
    else if (screen === 'stats') this.ui.showStats();
    else if (screen === 'settings') {
      this.settingsReturn = 'menu';
      this.ui.showSettings();
    }
  }

  openSettings(returnState: GameState = 'menu') {
    this.settingsReturn = returnState;
    this.state = 'settings';
    this.resetInput();
    this.ui.showSettings();
  }

  closeSettings() {
    this.resetInput();
    if (this.settingsReturn === 'paused') {
      this.state = 'paused';
      this.ui.showPause();
    } else if (this.settingsReturn === 'title') {
      this.enterTitle();
    } else {
      this.enterMenu();
    }
  }

  /** Opens the Codex from the main menu or from the pause screen. */
  openCodex(returnState: 'menu' | 'paused' = 'menu') {
    if (returnState === 'paused' && this.state !== 'paused') return;
    this.codexReturn = returnState;
    this.state = 'codex';
    this.resetInput();
    this.ui.showCodex();
  }

  closeCodex() {
    if (this.state !== 'codex') return;
    this.resetInput();
    if (this.codexReturn === 'paused' && this.run) {
      this.state = 'paused';
      this.ui.showPause();
    } else {
      this.codexReturn = 'menu';
      this.enterMenu();
    }
  }

  pauseGame() {
    if (this.state !== 'playing' || !this.run) return;
    this.state = 'paused';
    this.resetInput();
    this.writeRunSnapshot();
    this.saveNow();
    this.ui.showPause();
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.resetInput();
    this.ui.hideOverlay();
  }

  openShopInRun() {
    if (this.state !== 'playing' && this.state !== 'paused') return;
    if (!this.run) return;
    // In training, the shop only opens for the mandatory Starter Pistol step.
    if (this.run.mode === 'tutorial' && !isTrainingShopStep(this)) return;
    this.state = 'shop';
    this.shopReturn = 'run';
    this.resetInput();
    this.ui.showShop(true);
  }

  openShopFromDeath() {
    if (this.state !== 'dead') return;
    this.state = 'shop';
    this.shopReturn = 'dead';
    this.resetInput();
    this.ui.showShop(false);
  }

  closeShop() {
    if (this.state !== 'shop') return;
    // Training shop: the survivor must buy the Starter Pistol before leaving.
    if (isTrainingShopStep(this)) {
      this.audio.play('error');
      this.ui.toast('Buy the Starter Pistol to finish training.', 'warn', 'lock');
      return;
    }
    this.resetInput();
    this.saveNow();
    if (this.shopReturn === 'menu') {
      this.enterMenu();
    } else if (this.shopReturn === 'dead') {
      this.state = 'dead';
      const dyingRun = this.run;
      const canRevive = !!dyingRun && dyingRun.mode === 'normal' && dyingRun.health <= 0;
      if (canRevive && !this.summary) this.summary = this.peekSummary();
      this.ui.showDeath(this.summary!, this.profile, { canRevive, reviveCost: this.reviveCost(), coins: this.profile.coins, reviveCount: dyingRun?.reviveCount ?? 0 });
    } else {
      this.state = 'playing';
      this.ui.hideOverlay();
      this.ui.showHud(true);
    }
  }

  exitToMenu() {
    if (this.run && !this.runFinalized) this.finalizeRun(this.state === 'dead' || (this.run.mode === 'normal' && this.run.health <= 0));
    this.run = null;
    this.runFinalized = false;
    this.enterMenu();
  }

  /** Leaves a normal run from the pause menu without ending it: the run is saved and CONTINUE RUN brings it back. */
  saveAndQuitToMenu() {
    const run = this.run;
    if (run && run.mode === 'normal' && !this.runFinalized && run.health > 0 && this.player.alive) {
      this.writeRunSnapshot();
      this.run = null;
      this.tutorial = null;
      this.runFinalized = false;
      this.enterMenu();
      this.ui.toast('Run saved. Choose CONTINUE RUN to pick it up later, or PLAY to start fresh.', 'good', 'play');
      return;
    }
    this.exitToMenu();
  }

  // ─────────────── mid-run snapshot (continue later) ───────────────

  private buildRunSnapshot(): RunSnapshotV1 | null {
    const run = this.run;
    if (!run || run.mode !== 'normal' || this.runFinalized || run.health <= 0 || !this.player.alive) return null;
    const runData: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(run as unknown as Record<string, unknown>)) {
      if (!RUN_SNAPSHOT_EXCLUDE.has(key) && typeof value !== 'function') runData[key] = value;
    }
    return {
      version: 1,
      savedAt: Date.now(),
      run: runData,
      enemies: this.enemies.filter((e) => !e.dead),
      pickups: this.pickups.filter((pk) => !pk.collected),
      player: { x: this.player.x, y: this.player.y, aimAngle: this.player.aimAngle },
      idCounter: this.idCounter,
      drone: { ...this.drone },
      mines: this.mines.slice(),
      fireZones: this.fireZones.slice(),
      shockFields: this.shockFields.slice(),
      weather: this.weather.current,
      game: {
        bossScheduleIndex: this.bossScheduleIndex, directorTimer: this.directorTimer, bossDefeatedCount: this.bossDefeatedCount,
        maxBossIndex: this.maxBossIndex, maxTierAnnounced: this.maxTierAnnounced, maxTierTimer: this.maxTierTimer, streak: this.streak,
        streakTimer: this.streakTimer, streakBest: this.streakBest, lastKillAt: this.lastKillAt, nextSupplyAt: this.nextSupplyAt,
        nextSurgeAt: this.nextSurgeAt, nextEliteAt: this.nextEliteAt, difficultyMaxReached: this.difficulty.maxReached,
      },
    };
  }

  /** Writes the current normal run to storage so it can be continued after reload, app switch or quit. */
  writeRunSnapshot(): void {
    const snap = this.buildRunSnapshot();
    if (snap) writeRunSave(snap);
  }

  /** Restores the saved run from the main menu. Returns false when the save is missing or invalid. */
  continueSavedRun(): boolean {
    const raw = readRunSave() as RunSnapshotV1 | null;
    if (!raw || raw.version !== 1 || !raw.run || typeof raw.run !== 'object') {
      clearRunSave();
      return false;
    }
    try {
      const savedRun = raw.run;
      const savedMods = (savedRun.modifiers && typeof savedRun.modifiers === 'object' ? savedRun.modifiers : {}) as Partial<RunModifiers>;
      this.run = null;
      this.tutorial = null;
      this.resetGameplay();
      const run = new RunState(this.profile, 'normal');
      const dest = run as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(savedRun)) {
        if (!RUN_SNAPSHOT_EXCLUDE.has(key)) dest[key] = value;
      }
      run.mode = 'normal';
      run.modifiers = {
        ...createModifiers(),
        ...savedMods,
        bossBoons: Array.isArray(savedMods.bossBoons) ? savedMods.bossBoons.slice() : [],
      };
      if (!run.primary || !run.secondary || !run.melee || !run.utility) throw new Error('Missing weapon slots');
      if (!Number.isFinite(Number(run.elapsed)) || Number(run.elapsed) < 0) throw new Error('Bad elapsed time');
      run.profile = this.profile;
      run.globals = globalBonuses(this.profile.globalUpgrades);
      this.run = run;
      run.recompute(false);
      run.health = clamp(Number(savedRun.health) || run.maxHealth, 1, run.maxHealth);
      const px = clamp(Number(raw.player?.x) || this.world.start.x, 40, this.world.w - 40);
      const py = clamp(Number(raw.player?.y) || this.world.start.y, 40, this.world.h - 40);
      this.player = createPlayer(px, py);
      this.player.aimAngle = Number(raw.player?.aimAngle) || 0;
      this.player.invuln = 1.6;
      this.enemies = (Array.isArray(raw.enemies) ? raw.enemies : [])
        .filter((e) => e && typeof e === 'object' && typeof e.kind === 'string' && Number.isFinite(e.x) && Number.isFinite(e.y))
        .map((e) => ({ ...e, dead: false }));
      this.pickups = Array.isArray(raw.pickups)
        ? raw.pickups.filter((pk) => pk && typeof pk === 'object' && !pk.collected && typeof pk.kind === 'string' && Number.isFinite(pk.x) && Number.isFinite(pk.y))
        : [];
      this.enemyProjectiles = [];
      this.projectiles = [];
      if (raw.drone && typeof raw.drone === 'object') {
        const d = raw.drone;
        this.drone = {
          ...this.drone,
          active: Boolean(d.active),
          timer: Number(d.timer) || 0,
          maxTimer: Number(d.maxTimer) || this.drone.maxTimer,
          angle: Number(d.angle) || 0,
          x: Number(d.x) || this.player.x,
          y: Number(d.y) || this.player.y,
          cooldown: Number(d.cooldown) || 0,
          shotTimer: Number(d.shotTimer) || 0,
          targetId: typeof d.targetId === 'number' ? d.targetId : null,
          damage: Number(d.damage) || this.drone.damage,
          range: Number(d.range) || this.drone.range,
          fireRate: Number(d.fireRate) || this.drone.fireRate,
        };
      }
      this.mines = Array.isArray(raw.mines) ? raw.mines.filter((m) => m && Number.isFinite(m.x) && Number.isFinite(m.y)) : [];
      this.fireZones = Array.isArray(raw.fireZones) ? raw.fireZones.filter((f) => f && Number.isFinite(f.x) && Number.isFinite(f.y)) : [];
      this.shockFields = Array.isArray(raw.shockFields) ? raw.shockFields.filter((f) => f && Number.isFinite(f.x) && Number.isFinite(f.y)) : [];
      if (raw.weather && raw.weather in WEATHER_DEFS) this.weather.setImmediate(raw.weather);
      const maxId = Math.max(0, ...this.enemies.map((e) => Number(e.id) || 0), ...this.pickups.map((pk) => Number(pk.id) || 0));
      this.idCounter = Math.max(1, Number(raw.idCounter) || 1, maxId + 1);
      const gs = raw.game ?? ({} as RunSnapshotV1['game']);
      this.bossScheduleIndex = Math.max(0, Number(gs.bossScheduleIndex) || 0);
      this.directorTimer = 0.7;
      this.bossDefeatedCount = Math.max(0, Number(gs.bossDefeatedCount) || 0);
      this.maxBossIndex = Math.max(0, Number(gs.maxBossIndex) || 0);
      this.maxTierAnnounced = Boolean(gs.maxTierAnnounced);
      this.maxTierTimer = Number(gs.maxTierTimer) || 0;
      this.streak = Number(gs.streak) || 0;
      this.streakTimer = Number(gs.streakTimer) || 0;
      this.streakBest = Number(gs.streakBest) || 0;
      this.lastKillAt = Number(gs.lastKillAt) || 0;
      this.nextSupplyAt = Number.isFinite(gs.nextSupplyAt) ? gs.nextSupplyAt : run.elapsed + 15;
      this.nextSurgeAt = Number.isFinite(gs.nextSurgeAt) ? gs.nextSurgeAt : run.elapsed + 25;
      this.nextEliteAt = Number.isFinite(gs.nextEliteAt) ? gs.nextEliteAt : run.elapsed + 45;
      this.difficulty.reset();
      this.difficulty.maxReached = Boolean(gs.difficultyMaxReached);
      this.cam.x = this.player.x;
      this.cam.y = this.player.y;
      this.summary = null;
      this.runFinalized = false;
      this.state = 'playing';
      this.audio.unlock();
      this.audio.setAmbience(this.profile.settings.ambienceVolume, 0, 0);
      this.resetInput();
      this.primeTouchInput();
      this.ui.hideTutorial();
      this.ui.hideOverlay();
      this.ui.showHud(true);
      this.ui.hideBossCinematic();
      this.dirty = true;
      this.saveTimer = 1.5;
      this.runSaveTimer = 0;
      if (run.pendingUpgrades > 0) {
        this.currentCards = this.rollCards();
        this.audio.play('upgrade_ready');
        this.showUpgradeScreen();
      } else {
        this.ui.updateHud(this);
        this.ui.toast('RUN RESTORED · Health, position, upgrades and enemies are back.', 'good', 'play');
      }
      return true;
    } catch {
      this.run = null;
      clearRunSave();
      return false;
    }
  }

  // ─────────────── daily rewards and contracts ───────────────

  claimDailyReward(): boolean {
    if (!dailyAvailable(this.profile)) return false;
    const day = nextStreakDay(this.profile);
    this.profile.dailyStreak = day;
    this.profile.dailyLastClaim = todayKey();
    const reward = dailyRewardFor(day);
    this.profile.coins += reward;
    this.dirty = true;
    this.saveNow();
    this.audio.unlock();
    this.audio.play('upgrade_pick');
    this.ui.toast(`Daily drop claimed · Day ${day} streak · +${reward.toLocaleString('en-US')} coins.`, 'gold', 'coin');
    if (this.state === 'menu') this.ui.showMenu();
    return true;
  }

  claimContract(index: number): boolean {
    ensureDaily(this.profile);
    const c = this.profile.contracts[index];
    if (!c || c.claimed || c.progress < c.goal) {
      this.audio.play('error');
      return false;
    }
    c.claimed = true;
    this.profile.coins += c.reward;
    this.dirty = true;
    this.saveNow();
    this.audio.unlock();
    this.audio.play('upgrade_pick');
    this.ui.toast(`Contract complete: ${CONTRACT_META[c.id].title} · +${c.reward.toLocaleString('en-US')} coins.`, 'gold', 'check');
    if (this.state === 'menu') this.ui.showMenu();
    return true;
  }

  restartRun() {
    if (this.run && !this.runFinalized) this.finalizeRun(this.state === 'dead' || (this.run.mode === 'normal' && this.run.health <= 0));
    this.tutorial = null;
    this.startRun();
  }

  // ─────────────── loadout / settings / shop actions ───────────────

  equipFromLoadout(slot: SlotKey, weaponId: string) {
    const def = WEAPONS[weaponId];
    if (!def || def.tutorialOnly || def.slot !== slot) return;
    if (!this.profile.unlockedWeapons.includes(weaponId)) return;
    this.profile.loadout[slot] = weaponId;
    this.saveNow();
    this.audio.play('click');
    this.ui.showLoadout();
  }

  setSetting(key: keyof Profile['settings'], value: number | boolean | string) {
    const s = this.profile.settings;
    (s as unknown as Record<string, number | boolean | string>)[key] = value;
    this.applyAudioSettings();
    if (key === 'graphics') document.documentElement.dataset.graphics = String(value);
    if (key === 'compactHud') this.touch?.layout();
    if (key === 'touchControls') {
      this.touch?.syncMode();
      if (this.touch?.enabled && this.state === 'playing') this.primeTouchInput();
    }
    if (key === 'graphics') this.resize();
    this.saveNow();
    this.ui.applySettings();
  }

  /** Settings → Keybinds: bind an action to a key code. If another action already uses that key, the two swap keys. */
  setKeybind(action: BindAction, code: string) {
    if (!/^[A-Za-z0-9]{2,24}$/.test(code) || RESERVED_KEYS.has(code) || !(action in this.input.binds)) return;
    if (this.input.bind(action) === code) return;
    const ctx = contextOf(action);
    const binds = { ...this.input.binds };
    const prev = binds[action];
    // Swap only inside the same key context. Upgrade-screen keys and gameplay keys may share a key
    // because those states never overlap, so rebinding one never disturbs the other.
    for (const key of Object.keys(binds) as BindAction[]) {
      if (key !== action && binds[key] === code && contextOf(key) === ctx) binds[key] = prev;
    }
    binds[action] = code;
    const clean = sanitizeKeybinds(binds);
    this.profile.settings.keybinds = clean;
    this.input.setBinds(clean);
    this.ui?.syncKeybindHints();
    this.audio.play('click');
    this.saveNow();
  }

  resetKeybinds() {
    this.profile.settings.keybinds = sanitizeKeybinds(null);
    this.input.setBinds(this.profile.settings.keybinds);
    this.ui?.syncKeybindHints();
    this.audio.play('click');
    this.saveNow();
  }

  equipCharm(id: string) {
    if (!CHARMS[id] || !this.profile.unlockedCharms.includes(id)) return;
    if (this.profile.equippedCharm === id) return;
    this.profile.equippedCharm = id;
    this.saveNow();
    this.audio.play('click');
    this.ui.showLoadout();
  }

  equipAvatar(id: string) {
    if (!AVATARS[id]) return;
    if (this.profile.avatar === id && !this.profile.avatarColors) return;
    this.profile.avatar = id;
    // Picking a preset also clears custom colors so the preset looks as designed.
    this.profile.avatarColors = null;
    this.saveNow();
    this.audio.play('click');
    this.ui.showLoadout();
  }

  /** Applies one custom avatar color. Missing colors fall back to the equipped preset. */
  setAvatarColor(key: keyof AvatarColors, value: string) {
    if (!AVATAR_COLOR_RE.test(value)) return;
    const base = resolveAvatar(this.profile);
    this.profile.avatarColors = { suit: base.suit, trim: base.trim, visor: base.visor, scarf: base.scarf, [key]: value.toLowerCase() };
    this.saveNow();
  }

  resetAvatarColors() {
    if (!this.profile.avatarColors) return;
    this.profile.avatarColors = null;
    this.saveNow();
    this.audio.play('click');
    this.ui.showLoadout();
  }

  buyCharm(id: string): boolean {
    const def = CHARMS[id];
    if (!def || def.price <= 0 || this.profile.unlockedCharms.includes(id)) return false;
    if (this.profile.coins < def.price) {
      this.audio.play('error');
      this.ui.toast(`Not enough coins for ${def.name}.`, 'warn');
      return false;
    }
    this.profile.coins -= def.price;
    this.profile.unlockedCharms.push(id);
    this.profile.equippedCharm = id;
    this.dirty = true;
    this.saveNow();
    this.audio.unlock();
    this.audio.play('upgrade_pick');
    this.ui.toast(`Unlocked and equipped ${def.name}.`, 'good', 'charm');
    this.ui.showLoadout();
    return true;
  }

  resetProgress() {
    const keepSettings = { ...this.profile.settings };
    clearRunSave();
    this.profile = createDefaultProfile();
    this.profile.settings = keepSettings;
    this.saveNow();
    this.ui.applySettings();
    // A reset is a fresh first launch. The tutorial stays optional on the main menu.
    this.enterMenu();
  }

  /** Research Scientist: spend coins and zombie heads to raise one weapon to its next phase. */
  upgradeWeaponPhase(weaponId: string): boolean {
    const def = WEAPONS[weaponId];
    if (!def || def.tutorialOnly || !this.profile.unlockedWeapons.includes(weaponId)) return false;
    const phase = weaponPhase(this.profile, weaponId);
    const cost = phaseUpgradeCost(def, phase);
    if (!cost) {
      this.audio.play('error');
      return false;
    }
    if (this.profile.coins < cost.coins || this.profile.zombieHeads < cost.heads) {
      this.audio.play('error');
      this.ui.toast(getResearchView(def, this.profile).reason || 'Not enough research materials.', 'warn');
      return false;
    }
    this.profile.coins -= cost.coins;
    this.profile.zombieHeads -= cost.heads;
    this.profile.weaponPhases[weaponId] = normalizePhase(cost.target);
    if (this.run && (this.run.mode === 'normal' || this.run.mode === 'tutorial')) this.run.recompute(false);
    this.dirty = true;
    this.saveNow();
    this.audio.unlock();
    this.audio.play('upgrade_pick');
    this.ui.toast(`${def.name} advanced to Phase ${cost.target} — ${phaseBonusText(def, cost.target)}.`, 'good', 'research');
    // Announce every locked weapon that this phase just made available in the shop.
    const unlockedNow = weaponsUnlockedAtPhase(weaponId, cost.target)
      .filter((dep) => !this.profile.unlockedWeapons.includes(dep.id) && (dep.requires?.phase ?? 0) > phase);
    if (unlockedNow.length) {
      const names = unlockedNow.map((dep) => `${dep.name} in ${SLOT_LABELS[dep.slot]}`).join(' · ');
      this.ui.toast(`Research note: ${names} ${unlockedNow.length === 1 ? 'is' : 'are'} now available in the shop for coins.`, 'gold', unlockedNow.length === 1 ? unlockedNow[0].icon : 'crown');
    }
    this.ui.showShop(this.state === 'shop' && this.shopReturn === 'run');
    return true;
  }

  buyShopItem(id: string): boolean {
    const run = this.run;
    // Training shop: the only purchase is the Starter Pistol, and it cannot be skipped.
    // Checked before getShopItem() because the training price (TUTORIAL_STARTER_COST) differs from the normal catalog price.
    if (run && this.tutorial && isTrainingShopStep(this)) {
      if (id !== 'weapon:starter_pistol') {
        this.audio.play('error');
        this.ui.toast('Training objective: buy the Starter Pistol first.', 'warn');
        return false;
      }
      if (this.profile.coins < TUTORIAL_STARTER_COST) {
        this.audio.play('error');
        this.ui.toast(`Need ${TUTORIAL_STARTER_COST - this.profile.coins} more coins for the Starter Pistol.`, 'warn');
        return false;
      }
      this.profile.coins -= TUTORIAL_STARTER_COST;
      if (!this.profile.unlockedWeapons.includes('starter_pistol')) this.profile.unlockedWeapons.push('starter_pistol');
      this.profile.loadout.primary = 'starter_pistol';
      run.equipWeapon('starter_pistol');
      this.audio.unlock();
      this.audio.play('upgrade_pick');
      onTutorialPurchase(this, id);
      this.dirty = true;
      this.saveNow();
      this.ui.toast('Starter Pistol equipped. The Noob Pistol is retired for good.', 'good', 'check');
      this.ui.showShop(true);
      return true;
    }
    const item = getShopItem(id);
    if (!item) return false;
    const inRunShop = this.state === 'shop' && this.shopReturn === 'run';
    const view = getShopView(item, this.profile, this.run, inRunShop);
    if (view.disabled) {
      this.audio.play('error');
      this.ui.toast(view.reason || 'Not available', 'warn');
      return false;
    }
    this.profile.coins -= view.price;
    this.audio.unlock();
    const activeRun = !!run && !this.runFinalized && (run.mode === 'normal' || run.mode === 'tutorial');
    if (item.weaponId) {
      const def = WEAPONS[item.weaponId];
      const alreadyOwned = this.profile.unlockedWeapons.includes(item.weaponId);
      if (!alreadyOwned) this.profile.unlockedWeapons.push(item.weaponId);
      this.profile.loadout[def.slot] = item.weaponId;
      this.audio.play(alreadyOwned ? 'click' : 'upgrade_pick');
      if (activeRun && run) {
        run.equipWeapon(item.weaponId);
        this.ui.toast(alreadyOwned ? `${def.name} equipped in your ${def.slot} slot.` : `${def.name} delivered and equipped in your ${def.slot} slot.`, 'good', 'check');
      } else {
        this.ui.toast(alreadyOwned ? `${def.name} equipped in your ${def.slot} slot.` : `Unlocked ${def.name}. Equipped in your ${def.slot} slot.`, 'good', 'check');
      }
    } else if (item.ultimateId) {
      const u = ULTIMATES[item.ultimateId as UltimateId];
      if (!u) {
        this.profile.coins += view.price;
        return false;
      }
      const alreadyOwned = this.profile.unlockedUltimates.includes(u.id);
      if (!alreadyOwned) this.profile.unlockedUltimates.push(u.id);
      this.profile.equippedUltimate = u.id;
      if (activeRun && run) {
        run.ultimateId = u.id;
        run.ultCharge = Math.min(run.ultCharge, u.cost);
      }
      this.audio.play(alreadyOwned ? 'click' : 'upgrade_pick');
      this.ui.toast(alreadyOwned ? `${u.name} equipped as your ultimate.` : `Unlocked and equipped ultimate: ${u.name}. Press ${keyLabel(this.input.bind('ultimate'))} when the bar is full.`, 'good', 'lightning');
    } else if (item.globalId) {
      const gd = GLOBAL_BY_ID[item.globalId];
      const rank = gd ? Math.max(0, Math.floor(this.profile.globalUpgrades[gd.id] ?? 0)) : 0;
      if (!gd || rank >= gd.maxRank || this.profile.coins < view.price) {
        this.profile.coins += view.price;
        this.audio.play('error');
        return false;
      }
      this.profile.globalUpgrades[gd.id] = rank + 1;
      if (run) {
        run.globals = globalBonuses(this.profile.globalUpgrades);
        run.recompute(false);
      }
      this.audio.play('upgrade_pick');
      this.ui.toast(`${gd.name} rank ${rank + 1} / ${gd.maxRank} — permanent bonus applied to every run.`, 'good', 'check');
    } else if (item.id === 'training:headshot') {
      if (this.profile.headshotTraining < 10) {
        this.profile.headshotTraining++;
        if (run && run.mode === 'normal') run.recompute(false);
        this.audio.play('upgrade_pick');
        this.ui.toast(`Marksman Training rank ${this.profile.headshotTraining} — starting headshot chance ${Math.round(baseHeadshotChance(this.profile) * 100)}%.`, 'good', 'crosshair');
      }
    } else if (activeRun && run) {
      run.purchases[item.id] = (run.purchases[item.id] ?? 0) + 1;
      switch (item.id) {
        case 'relic:lucky_coin': run.modifiers.luckyCoin++; break;
        case 'relic:fortune_eye': run.modifiers.fortuneEye++; break;
        case 'relic:golden_ticket': run.modifiers.goldenTicket++; break;
        case 'relic:second_chance': run.modifiers.secondChances++; break;
        case 'relic:collector_lens': run.modifiers.collectorLens++; break;
        case 'relic:upgrade_scanner': run.modifiers.scanner = true; break;
        case 'supply:primary_ammo':
          run.primary.reserve = Math.min(run.primary.maxReserve, run.primary.reserve + Math.max(1, Math.ceil(run.primary.maxReserve * 0.5)));
          break;
        case 'supply:secondary_ammo':
          run.secondary.reserve = Math.min(run.secondary.maxReserve, run.secondary.reserve + Math.max(1, Math.ceil(run.secondary.maxReserve * 0.5)));
          break;
        case 'supply:ammo_crate':
          run.primary.reserve = Math.min(run.primary.maxReserve, run.primary.reserve + Math.max(1, Math.ceil(run.primary.maxReserve * 0.5)));
          run.secondary.reserve = Math.min(run.secondary.maxReserve, run.secondary.reserve + Math.max(1, Math.ceil(run.secondary.maxReserve * 0.5)));
          if (run.utility.charges < run.utility.maxCharges) run.utility.charges++;
          break;
        case 'supply:full_resupply':
          run.primary.reserve = run.primary.maxReserve;
          run.secondary.reserve = run.secondary.maxReserve;
          run.utility.charges = Math.max(run.utility.charges, run.utility.maxCharges);
          break;
        case 'supply:med_gel':
          run.health = Math.min(run.maxHealth, run.health + 35);
          break;
        case 'supply:marksman':
          run.modifiers.marksman++;
          run.recompute(false);
          break;
        case 'supply:weapon_tuning':
          run.modifiers.weaponTuning++;
          run.recompute(false);
          break;
        case 'supply:utility_charge':
          run.utility.charges++;
          break;
      }
      const w = rarityWeights(run.modifiers);
      if (item.id.startsWith('relic:')) {
        this.audio.play('upgrade_pick');
        if (item.id === 'relic:upgrade_scanner') this.ui.toast('Upgrade Scanner active. Cards now show deeper analysis.', 'good', 'scanner');
        else if (item.id === 'relic:second_chance') this.ui.toast('Second Chance token added. Reroll an upgrade pick with [R].', 'good', 'reroll');
        else this.ui.toast(`${item.name} acquired. Current odds — Rare ${Math.round(w.rare * 100)}% · Epic ${Math.round(w.epic * 100)}% · Legendary ${Math.round(w.legendary * 100)}% · Mythic ${Math.round(w.mythic * 100)}%.`, 'good', 'sparkle');
      } else {
        this.audio.play(item.id === 'supply:med_gel' ? 'health' : 'ammo');
        this.ui.toast(`${item.name} delivered to this run.`, 'good', 'check');
      }
      if (run.mode === 'tutorial') onTutorialPurchase(this, item.id);
    } else {
      // Should not happen (view disables non-run items without a run), but refund safely.
      this.profile.coins += view.price;
      this.audio.play('error');
      this.ui.toast('That item is only available during an active run.', 'warn');
      return false;
    }
    this.dirty = true;
    this.saveTimer = 0.2;
    this.saveNow();
    this.ui.showShop(inRunShop);
    return true;
  }

  /** Coin price of the next reroll in this run: 50, 95, 180, 345, 650 ... (exponential). */
  rerollCost(): number {
    return this.run ? rerollCostFor(this.run.rerollBuys) : 0;
  }

  /** Rerolls the current upgrade cards. useToken spends a free Second Chance token, otherwise coins are charged. */
  rerollUpgrade(useToken = false) {
    if (this.state !== 'upgrade' || !this.run) return;
    const run = this.run;
    if (useToken) {
      if (run.modifiers.secondChances <= 0) {
        this.audio.play('error');
        return;
      }
      run.modifiers.secondChances--;
    } else {
      if (run.mode === 'tutorial') {
        // Coin rerolls are disabled in training so real bank coins are never spent there.
        this.audio.play('error');
        this.ui.toast('Coin rerolls are only available in normal runs.', 'info', 'reroll');
        return;
      }
      const cost = this.rerollCost();
      if (this.profile.coins < cost) {
        this.audio.play('error');
        this.ui.toast(`Reroll costs ${cost.toLocaleString('en-US')} coins. You need ${(cost - this.profile.coins).toLocaleString('en-US')} more.`, 'warn', 'reroll');
        return;
      }
      this.profile.coins -= cost;
      run.rerollBuys++;
      this.saveNow();
    }
    this.currentCards = this.rollCards();
    this.audio.play('click');
    this.showUpgradeScreen();
  }

  private showUpgradeScreen() {
    const run = this.run;
    if (!run) return;
    this.ui.showUpgrade(this.currentCards, run.modifiers.secondChances, run.modifiers.scanner, {
      coins: this.profile.coins, rerollCost: run.mode === 'tutorial' ? 0 : this.rerollCost(), stacks: run.stacks,
    });
  }

  private rollCards(): UpgradeCard[] {
    const run = this.run!;
    return rollUpgradeCards({ modifiers: run.modifiers, stats: run.stats, preview: run.previewCtx(), stacks: run.stacks });
  }

  private openUpgradeSelection() {
    if (!this.run) return;
    this.state = 'upgrade';
    this.resetInput();
    this.currentCards = this.rollCards();
    this.audio.play('upgrade_ready');
    this.showUpgradeScreen();
  }

  selectUpgrade(index: number) {
    if (this.state !== 'upgrade' || !this.run) return;
    const card = this.currentCards[index];
    if (!card) return;
    const run = this.run;
    run.takeUpgrade(card);
    run.pendingUpgrades = Math.max(0, run.pendingUpgrades - 1);
    this.audio.play('upgrade_pick');
    this.addFloat(this.player.x, this.player.y - 50, card.name.toUpperCase(), '#ffe38a', 15, true);
    this.spawnBurst(this.player.x, this.player.y, 14, '#ffe38a', 160, 0.6, 'spark');
    if (run.mode === 'tutorial' && this.tutorial && tutorialStepId(this) === 'charms') {
      this.state = 'playing';
      this.resetInput();
      this.ui.hideOverlay();
      onTutorialUpgradeSelected(this);
      return;
    }
    if (run.pendingUpgrades > 0) {
      this.currentCards = this.rollCards();
      this.audio.play('upgrade_ready');
      this.resetInput();
      this.showUpgradeScreen();
      return;
    }
    this.state = 'playing';
    this.resetInput();
    this.ui.hideOverlay();
    this.ui.toast(`Installed: ${card.name} — ${card.effect}`, 'good', card.icon);
  }

  // ─────────────── run summary / death ───────────────

  finalizeRun(died: boolean): RunSummary {
    if (this.summary && this.runFinalized) return this.summary;
    const run = this.run;
    this.runFinalized = true;
    if (run && run.mode === 'normal') clearRunSave();
    if (!run) {
      const empty: RunSummary = {
        mode: 'normal', time: 0, kills: 0, headshots: 0, coinsEarned: 0, headsEarned: 0, charmsCollected: 0, bossesDefeated: [], bossNames: [],
        upgrades: [], newBest: false, bestTime: this.profile.stats.bestTime, damageDealt: 0, damageTaken: 0, level: 0, survivedTutorial: false,
      };
      this.summary = empty;
      return empty;
    }
    const bosses = run.bossKills.slice();
    const isTutorial = run.mode === 'tutorial';
    if (isTutorial) clawbackTutorialCoins(this);
    let newBest = false;
    if (!isTutorial) {
      const st = this.profile.stats;
      st.runs++;
      if (died) st.deaths++;
      if (run.elapsed > st.bestTime) { st.bestTime = run.elapsed; newBest = true; }
      st.totalKills += run.kills;
      st.totalCoinsEarned += run.coinsEarned;
      st.totalHeadsEarned += run.headsEarned;
      st.totalCharms += Math.floor(run.charmsCollected);
      st.bossesDefeated += bosses.length;
      for (const b of bosses) st.bossKills[b] = (st.bossKills[b] ?? 0) + 1;
      st.headshots += run.headshots;
      st.upgradesPicked += run.upgradeHistory.length;
      st.ultimatesUsed += run.ultimatesUsed;
      // Daily contracts progress from finished normal runs.
      const done = advanceContracts(this.profile, {
        kills: run.kills, time: run.elapsed, coins: run.coinsEarned, charms: Math.floor(run.charmsCollected), heads: run.headsEarned, bosses: bosses.length,
      });
      if (done > 0) this.ui.toast(`${done} daily contract${done === 1 ? ' is' : 's are'} ready to claim on the main menu.`, 'gold', 'check');
    }
    const summary: RunSummary = {
      mode: run.mode,
      time: run.elapsed,
      kills: run.kills,
      headshots: run.headshots,
      coinsEarned: run.coinsEarned,
      headsEarned: run.headsEarned,
      charmsCollected: Math.floor(run.charmsCollected),
      bossesDefeated: bosses,
      bossNames: bosses.map((b) => BOSS_DEFS[b].name),
      upgrades: run.summaryUpgrades(),
      newBest: newBest && run.elapsed > 15,
      bestTime: this.profile.stats.bestTime,
      damageDealt: Math.round(run.damageDealt),
      damageTaken: Math.round(run.damageTaken),
      level: run.charmLevel,
      survivedTutorial: run.mode === 'tutorial' && this.state === 'tutorialComplete',
    };
    this.summary = summary;
    this.saveNow();
    return summary;
  }

  // ─────────────── ultimates, revives, navigation helpers ───────────────

  /** Exponential coin price for the next revive in the current run. */
  reviveCost(): number {
    const run = this.run;
    if (!run || run.mode === 'tutorial') return 0;
    // First revive starts at REVIVE_BASE_COINS × COIN_INFLATION (1,500 coins); each later revive costs REVIVE_GROWTH× more.
    // Round to clean 100-coin steps at every step so the "next one costs" preview on the death screen matches exactly.
    let cost = REVIVE_BASE_COINS * COIN_INFLATION * (run.hardcore ? 1.5 : 1);
    for (let i = 0; i < run.reviveCount; i++) cost = Math.round((cost * REVIVE_GROWTH) / 100) * 100;
    const discounted = cost * (1 - clamp(run.stats.reviveDiscount, 0, 0.7));
    return Math.max(100, Math.round(discounted / 100) * 100);
  }

  reviveRun() {
    const run = this.run;
    if (!run || this.state !== 'dead' || run.mode === 'tutorial') return;
    const cost = this.reviveCost();
    if (this.profile.coins < cost) {
      this.audio.play('error');
      this.ui.toast(`Need ${(cost - this.profile.coins).toLocaleString('en-US')} more coins to revive.`, 'warn');
      return;
    }
    this.profile.coins -= cost;
    run.reviveCount++;
    run.addUltCharge(15, 'revive');
    this.profile.stats.revives = (this.profile.stats.revives ?? 0) + 1;
    run.health = Math.round(run.maxHealth * 0.55);
    this.player.alive = true;
    this.player.invuln = 2.8;
    this.player.hurtFlash = 0;
    this.enemyProjectiles = [];
    for (const e of this.enemies.slice()) {
      if (e.dead) continue;
      if (dist(this.player.x, this.player.y, e.x, e.y) > 380 + e.radius) continue;
      if (e.boss) {
        if (!e.boss.invulnerable) this.damageEnemy(e, 900, { source: 'explosion', canHeadshot: false, hitX: e.x, hitY: e.y, weaponName: 'Revive Pulse' });
      } else {
        this.damageEnemy(e, 1e9, { source: 'explosion', canHeadshot: false, hitX: e.x, hitY: e.y, weaponName: 'Revive Pulse' });
      }
    }
    this.spawnShockwave(this.player.x, this.player.y, 30, 420, 0.8, '#7dffb5', 8);
    this.spawnBurst(this.player.x, this.player.y, 40, '#7dffb5', 360, 0.9, 'heal');
    this.audio.play('revive');
    this.addFloat(this.player.x, this.player.y - 52, `REVIVED · ${run.reviveCount}`, '#7dffb5', 20, true);
    this.summary = null;
    this.state = 'playing';
    this.resetInput();
    this.ui.hideOverlay();
    this.ui.showHud(true);
    this.ui.announce('BACK IN THE FIGHT', 'REVIVED', `Revive ${run.reviveCount} paid · next revive costs more.`, 'gold', 2.8);
    this.markDirty();
    this.saveNow();
    this.writeRunSnapshot();
  }

  private ultimateTarget(): { x: number; y: number } {
    const zoom = this.cam.zoom;
    return {
      x: clamp(this.cam.x + (this.input.mouseX - this.screenW / 2) / zoom, 60, this.world.w - 60),
      y: clamp(this.cam.y + (this.input.mouseY - this.screenH / 2) / zoom, 60, this.world.h - 60),
    };
  }

  useUltimate() {
    const run = this.run;
    if (!run || this.state !== 'playing' || run.mode === 'tutorial') return;
    if (run.ultActive > 0) return;
    const def = run.ultimateDef;
    if (run.ultCharge < def.cost) {
      this.audio.play('error');
      this.playerMessage(`ULTIMATE CHARGING — ${Math.floor((run.ultCharge / def.cost) * 100)}%`, '#9fb1c4');
      return;
    }
    const p = this.player;
    run.ultCharge = 0;
    run.ultActive = def.duration;
    run.ultActiveMax = def.duration;
    run.ultimatesUsed++;
    this.ultFlash = 1;
    this.audio.unlock();
    this.audio.play(def.id === 'nuke' ? 'nuke' : 'ultimate');
    this.addShake(def.id === 'nuke' ? 24 : 10);
    this.ui.announce('ULTIMATE DEPLOYED', def.name.toUpperCase(), def.tagline, 'gold', 3);
    this.addFloat(p.x, p.y - 62, def.name.toUpperCase(), def.color, 22, true);
    this.spawnShockwave(p.x, p.y, 26, 260, 0.6, def.color, 6);
    this.spawnBurst(p.x, p.y, 30, def.color, 320, 0.7, 'flame');
    const target = this.ultimateTarget();

    switch (def.id) {
      case 'overdrive':
        run.overdriveTimer = def.duration;
        break;
      case 'gunship':
        run.gunshipTimer = def.duration;
        run.gunshipX = p.x;
        run.gunshipY = p.y - 46;
        run.gunshipAngle = 0;
        run.gunshipFire = 0.1;
        this.audio.play('gunship');
        break;
      case 'aegis':
        run.aegisTimer = def.duration;
        this.aegisPulse = 0.25;
        run.health = Math.min(run.maxHealth, run.health + Math.round(run.maxHealth * 0.25));
        break;
      case 'timefreeze':
        run.timeFreezeTimer = def.duration;
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (e.boss) e.stunTimer = Math.max(e.stunTimer, Math.min(2.4, def.duration * 0.3));
          else e.stunTimer = Math.max(e.stunTimer, def.duration);
          e.slowTimer = Math.max(e.slowTimer, def.duration);
          e.slowFactor = 0.2;
        }
        this.spawnShockwave(p.x, p.y, 30, 950, 1.1, '#9fd8ff', 8);
        break;
      case 'napalm': {
        const count = 12;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * TAU;
          const rr = 130 + (i % 2) * 150;
          const x = clamp(target.x + Math.cos(a) * rr, 60, this.world.w - 60);
          const y = clamp(target.y + Math.sin(a) * rr, 60, this.world.h - 60);
          const dps = 150 + run.stats.damageMult * 60;
          this.fireZones.push({
            x, y, radius: 96, timer: def.duration, maxTimer: def.duration, tickTimer: 0.05, dps, tickDamage: dps * 0.25, flameTimer: 0, seed: rand(0, 100),
          });
          this.spawnExplosionFx(x, y, 96, '#ff7a3c', '#ffe0a0', 0.5);
        }
        this.audio.play('explosion', 0.8);
        break;
      }
      case 'orbital':
        run.orbitalTimer = def.duration;
        run.orbitalX = target.x;
        run.orbitalY = target.y;
        this.orbitalTick = 0;
        this.spawnShockwave(target.x, target.y, 20, 260, 0.6, '#ffe38a', 6);
        break;
      case 'singularity':
        run.singularityTimer = def.duration;
        run.singularityX = target.x;
        run.singularityY = target.y;
        this.singTick = 0;
        this.spawnShockwave(target.x, target.y, 360, 40, 0.7, '#c08bff', 6);
        break;
      case 'nuke': {
        this.nukeFlash = 1;
        this.spawnShockwave(p.x, p.y, 40, 1700, 1.3, '#fff1c2', 12);
        this.spawnShockwave(p.x, p.y, 20, 1200, 1.0, '#ff5e4a', 8);
        for (let i = 0; i < 10; i++) {
          const a = rand(0, TAU);
          const rr = rand(120, 620);
          const x = clamp(p.x + Math.cos(a) * rr, 60, this.world.w - 60);
          const y = clamp(p.y + Math.sin(a) * rr, 60, this.world.h - 60);
          this.spawnExplosionFx(x, y, rand(140, 240), '#ffb347', '#fff6da', 0.9);
        }
        for (const e of this.enemies.slice()) {
          if (e.dead || e.boss?.invulnerable) continue;
          if (e.boss) {
            const dmg = Math.round(e.maxHp * 0.35 + 2600 + run.stats.damageMult * 400);
            this.damageEnemy(e, dmg, { source: 'explosion', canHeadshot: false, hitX: e.x, hitY: e.y, weaponName: 'The Nuke' });
          } else {
            this.addFloat(e.x, e.y - e.radius, 'VAPORIZED', '#fff1c2', 15, true);
            this.damageEnemy(e, 1e9, { source: 'explosion', canHeadshot: false, quiet: true, hitX: e.x, hitY: e.y, weaponName: 'The Nuke' });
          }
        }
        this.addShake(24);
        break;
      }
    }
    this.markDirty();
  }

  /** Runs active ultimate effects and decays every ultimate timer. */
  private updateUltimates(dt: number) {
    const run = this.run;
    if (!run) return;
    this.ultFlash = Math.max(0, this.ultFlash - dt * 1.6);
    this.nukeFlash = Math.max(0, this.nukeFlash - dt * 0.9);
    if (run.ultActive > 0) run.ultActive = Math.max(0, run.ultActive - dt);
    if (run.overdriveTimer > 0) run.overdriveTimer = Math.max(0, run.overdriveTimer - dt);
    if (run.aegisTimer > 0) {
      run.aegisTimer = Math.max(0, run.aegisTimer - dt);
      this.aegisPulse -= dt;
      if (this.aegisPulse <= 0) {
        this.aegisPulse = 1;
        const p = this.player;
        this.spawnShockwave(p.x, p.y, 30, 210, 0.5, '#7dffb5', 5);
        this.explodeAt(p.x, p.y, 200, 180 + run.stats.damageMult * 60, { source: 'shock', color: '#7dffb5', color2: '#eafff3', knockback: 160, shake: 3, intensity: 0.5 });
      }
    }
    if (run.timeFreezeTimer > 0) {
      run.timeFreezeTimer = Math.max(0, run.timeFreezeTimer - dt);
      for (const e of this.enemies) {
        if (e.dead || e.boss) continue;
        e.stunTimer = Math.max(e.stunTimer, 0.3);
      }
    }
    if (run.gunshipTimer > 0) {
      const p = this.player;
      run.gunshipTimer = Math.max(0, run.gunshipTimer - dt);
      const elapsed = run.ultActiveMax - run.gunshipTimer;
      if (elapsed < GUNSHIP_BOARD_TIME) {
        // Boarding: the gunship drops low, the winch rope lowers and the survivor climbs in before takeoff.
        run.gunshipX += (p.x - run.gunshipX) * Math.min(1, dt * 7);
        run.gunshipY += ((p.y - 62) - run.gunshipY) * Math.min(1, dt * 7);
        run.gunshipFire = 0.1;
      } else {
        run.gunshipAngle += dt * 1.6;
        const tx = p.x + Math.cos(run.gunshipAngle) * 64;
        const ty = p.y - 118 + Math.sin(run.gunshipAngle * 1.3) * 24;
        run.gunshipX += (tx - run.gunshipX) * Math.min(1, dt * 5);
        run.gunshipY += (ty - run.gunshipY) * Math.min(1, dt * 5);
        run.gunshipFire -= dt;
        if (run.gunshipFire <= 0) {
          let best: Enemy | null = null;
          let bestD = 720;
          for (const e of this.enemies) {
            if (e.dead || e.boss?.invulnerable) continue;
            const d = dist(run.gunshipX, run.gunshipY, e.x, e.y);
            if (d < bestD) { bestD = d; best = e; }
          }
          if (best) {
            run.gunshipFire = 0.07;
            const a = Math.atan2(best.y - run.gunshipY, best.x - run.gunshipX);
            this.addArc(run.gunshipX + Math.cos(a) * 26, run.gunshipY + Math.sin(a) * 26, best.x, best.y, '#8ef0ff', 3.4, 0.12, 4);
            this.spawnBurst(run.gunshipX + Math.cos(a) * 34, run.gunshipY + Math.sin(a) * 34, 5, '#ffe9a8', 160, 0.22, 'muzzle');
            this.explodeAt(best.x, best.y, 78, 150 + run.stats.damageMult * 110, { source: 'explosion', color: '#8ef0ff', color2: '#fff1c2', knockback: 90, shake: 1.5, intensity: 0.45 });
            this.audio.play('gunship', 0.7);
            this.audio.playAt('explosion', best.x - p.x, 0.5);
            run.addUltCharge(0.08, 'kill');
          } else {
            run.gunshipFire = 0.12;
          }
        }
        if (run.gunshipTimer <= 0) {
          this.player.invuln = Math.max(this.player.invuln, 1.2);
          this.addFloat(p.x, p.y - 52, 'GUNSHIP EXTRACTED', '#8ef0ff', 15, true);
          this.spawnShockwave(p.x, p.y, 20, 160, 0.4, '#8ef0ff', 4);
        }
      }
    }
    if (run.orbitalTimer > 0) {
      run.orbitalTimer = Math.max(0, run.orbitalTimer - dt);
      this.orbitalTick -= dt;
      if (this.orbitalTick <= 0) {
        this.orbitalTick = 0.12;
        const x = run.orbitalX;
        const y = run.orbitalY;
        this.spawnShockwave(x, y, 30, 190, 0.25, '#ffe38a', 5);
        this.spawnBurst(x, y, 6, '#fff1c2', 220, 0.3, 'flame');
        this.addShake(3);
        for (const e of this.enemies.slice()) {
          if (e.dead || e.boss?.invulnerable) continue;
          const d = dist(x, y, e.x, e.y) - e.radius * 0.5;
          if (d > 200) continue;
          const falloff = clamp(1 - 0.4 * Math.max(0, d) / 200, 0.6, 1);
          this.damageEnemy(e, (150 + run.stats.damageMult * 190) * falloff, { source: 'explosion', canHeadshot: false, hitX: e.x, hitY: e.y, quiet: false, weaponName: 'Orbital Lance' });
        }
      }
    }
    if (run.singularityTimer > 0) {
      run.singularityTimer = Math.max(0, run.singularityTimer - dt);
      const x = run.singularityX;
      const y = run.singularityY;
      for (const e of this.enemies) {
        if (e.dead || e.boss?.invulnerable) continue;
        const dx = x - e.x;
        const dy = y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > 560) continue;
        const pull = (e.boss ? 60 : 260) * dt * (1 - d / 720);
        e.knockVx += (dx / d) * pull * 6;
        e.knockVy += (dy / d) * pull * 6;
      }
      this.singTick -= dt;
      if (this.singTick <= 0) {
        this.singTick = 0.25;
        this.spawnShockwave(x, y, 70, 40, 0.25, '#c08bff', 3);
      }
      if (run.singularityTimer <= 0) {
        this.explodeAt(x, y, 430, 800 + run.stats.damageMult * 500, { source: 'explosion', color: '#c08bff', color2: '#f3e3ff', knockback: 300, shake: 16, intensity: 1.2 });
        this.spawnShockwave(x, y, 30, 520, 0.7, '#c08bff', 8);
        this.audio.play('explosion', 1.2);
      }
    }
  }

  onPlayerDeath() {
    if (this.state === 'dead') return;
    const run = this.run;
    if (run && run.mode === 'normal') clearRunSave();
    this.audio.play('death');
    this.state = 'dead';
    this.resetInput();
    this.ui.hideTutorial();
    this.audio.setAmbience(this.profile.settings.ambienceVolume, 0.15, 0.3);
    if (!run || run.mode === 'tutorial') {
      this.finalizeRun(true);
      this.ui.showDeath(this.summary!, this.profile, { canRevive: false, reviveCost: 0, coins: this.profile.coins, reviveCount: 0 });
      return;
    }
    // Normal runs can revive with coins: stats are finalized only if the survivor leaves the death screen.
    this.summary = this.peekSummary();
    this.ui.showDeath(this.summary, this.profile, { canRevive: true, reviveCost: this.reviveCost(), coins: this.profile.coins, reviveCount: run.reviveCount });
  }

  /** Builds a death-screen summary without touching permanent statistics. */
  private peekSummary(): RunSummary {
    const run = this.run!;
    return {
      mode: run.mode, time: run.elapsed, kills: run.kills, headshots: run.headshots, coinsEarned: run.coinsEarned,
      headsEarned: run.headsEarned, charmsCollected: Math.floor(run.charmsCollected), bossesDefeated: run.bossKills.slice(),
      bossNames: run.bossKills.map((b) => BOSS_DEFS[b].name), upgrades: run.summaryUpgrades(),
      newBest: run.elapsed > this.profile.stats.bestTime && run.elapsed > 15, bestTime: this.profile.stats.bestTime,
      damageDealt: Math.round(run.damageDealt), damageTaken: Math.round(run.damageTaken), level: run.charmLevel,
      survivedTutorial: false,
    };
  }

  // ─────────────── callbacks from combat / bosses ───────────────

  onEnemyKilled(e: Enemy, headshot: boolean) {
    void headshot;
    const run = this.run;
    if (!run) return;
    if (run.mode === 'tutorial') {
      // Tutorial kills drop the coins needed for the Starter Pistol; progress is tracked in tutorial.ts.
      this.spawnBurst(e.x, e.y, 4, '#ffe38a', 100, 0.3, 'spark');
      onTutorialEnemyKilled(this, e);
      return;
    }
    // Opening hook: the first kill of a run pays a small coin bonus.
    if (e.kind !== 'egg' && !run.firstKillRewarded) {
      run.firstKillRewarded = true;
      const bonus = FIRST_KILL_BONUS;
      this.profile.coins += bonus;
      run.coinsEarned += bonus;
      this.addFloat(this.player.x, this.player.y - 66, `FIRST KILL  +${bonus} COINS`, '#ffd76a', 16, true);
      this.audio.play('coin');
      this.markDirty();
    }
    // Brood Eggs do not count as kills, so hatching or destroying one does not extend the killstreak either.
    if (e.kind !== 'egg') this.registerStreakKill(headshot);
  }

  /**
   * Killstreak + ultimate charge shared by normal kills and boss kills.
   * Every infected kill adds exactly 1 to the killstreak; the chain resets after 6 seconds without a kill.
   * Kill speed never changes the counter — it only adds bonus ultimate charge.
   */
  private registerStreakKill(headshot: boolean) {
    const run = this.run;
    if (!run || run.mode === 'tutorial') return;
    const gap = Math.max(0, run.elapsed - this.lastKillAt);
    this.lastKillAt = run.elapsed;
    this.streakTimer = 6;
    const speedTier = gap <= 0.35 ? 3 : gap <= 1.2 ? 2 : gap <= 2.8 ? 1 : 0;
    this.streak += 1;
    if (this.streak > this.streakBest) this.streakBest = this.streak;
    // Ultimate charge: every kill, plus extra for fast chain kills and headshots.
    run.addUltCharge(0.32, 'kill');
    if (speedTier > 0) {
      const chainCharge = (0.14 + 0.05 * speedTier) * (1 + Math.min(2, this.streak / 100));
      run.addUltCharge(chainCharge, 'streak');
    }
    if (headshot) run.addUltCharge(0.18, 'headshot');
    // Every 20 kills in one chain pays a small, capped coin bonus.
    if (this.streak % 20 === 0) {
      const tier = this.streak / 20;
      const bonus = Math.min(180, 20 + tier * 12);
      this.profile.coins += bonus;
      run.coinsEarned += bonus;
      this.addFloat(this.player.x, this.player.y - 68, `KILLSTREAK ×${this.streak}   +${bonus} COINS`, '#ffd76a', 18, true);
      this.spawnShockwave(this.player.x, this.player.y, 22, 150, 0.5, '#ffd76a', 3);
      this.spawnBurst(this.player.x, this.player.y, 14, '#ffd76a', 200, 0.5, 'spark');
      this.audio.play('coin');
      this.markDirty();
    } else if (this.streak % 10 === 0) {
      this.addFloat(this.player.x, this.player.y - 56, `KILLSTREAK ×${this.streak}`, '#ffb347', 14, true);
    }
  }

  private onWeatherEvent(kind: WeatherKind) {
    // The training simulation stays quiet; weather events start once the real run begins.
    if (this.run?.mode === 'tutorial') return;
    this.ui.showWeatherAlert(kind);
    const def = WEATHER_DEFS[kind];
    this.ui.announce('WEATHER EVENT', def.label.toUpperCase(), def.effect, 'info', 2.8);
    if (this.state === 'playing' || this.state === 'paused') this.audio.play('weather_alert');
  }

  /** Thunderstorm strikes: lightning hits up to two infected near the survivor and can also target the survivor. */
  private strikeLightning() {
    const run = this.run;
    const p = this.player;
    if (!run || run.mode !== 'normal') return;
    // Storm can target the survivor: a pale warning circle shows for 0.85s so there is time to step out.
    const storm = clamp(this.weather.params.storm, 0, 1);
    if (Math.random() < 0.32 * storm) {
      const dmg = Math.round(26 + Math.min(24, run.elapsed * 0.05));
      this.addTelegraph('circle', p.x, p.y, 82, 0.85, dmg, '#bfe4ff', 'lightning');
      this.addFloat(p.x, p.y - 58, 'LIGHTNING INBOUND', '#cfeaff', 14, true);
      this.audio.play('click', 0.7);
    }
    const near = this.enemies
      .filter((e) => !e.dead && !e.boss?.invulnerable && dist(p.x, p.y, e.x, e.y) < 660)
      .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y))
      .slice(0, 6);
    if (!near.length) return;
    const picks: Enemy[] = [];
    while (picks.length < 2 && near.length) {
      picks.push(near.splice(randInt(0, near.length - 1), 1)[0]);
    }
    for (const e of picks) {
      const bossMul = e.boss ? 0.45 : 1;
      const dmg = (e.kind === 'egg' ? 30 : 78 + run.elapsed * 0.06) * bossMul;
      this.addArc(e.x + rand(-70, 70), e.y - 320, e.x, e.y, '#e6f4ff', 5, 0.3, 30);
      this.addArc(e.x + rand(-90, 90), e.y - 280, e.x, e.y, '#9bd7ff', 2.5, 0.24, 38);
      this.spawnShockwave(e.x, e.y, 10, 120, 0.42, '#cfeaff', 4);
      this.spawnBurst(e.x, e.y, 16, '#d6efff', 280, 0.5, 'spark');
      this.addFloat(e.x, e.y - e.radius - 30, 'LIGHTNING STRIKE', '#cfeaff', 15, true);
      this.audio.play('shock', 0.8);
      if (!e.dead) {
        this.damageEnemy(e, dmg, { source: 'shock', knockback: 150, angle: rand(0, TAU), hitX: e.x, hitY: e.y, weaponName: 'Lightning' });
      }
    }
    this.addShake(3);
  }

  onTutorialPickup(kind: string, value = 0) {
    onTutorialPickup(this, kind, value);
  }

  onBossPhase(e: Enemy, phase: number) {
    const b = e.boss!;
    this.audio.play('boss_roar');
    this.addShake(9);
    this.spawnShockwave(e.x, e.y, e.radius, e.radius * 3.0, 0.7, b.def.accent, 6);
    this.spawnBurst(e.x, e.y, 26, b.def.accent, 330, 0.8, 'flame');
    this.addFloat(e.x, e.y - e.radius - 34, `PHASE ${phase}`, b.def.glow, 20, true);
    // Clear nearby hostile bullets so the phase shift is a fair breather.
    const keep: EnemyProjectile[] = [];
    for (const q of this.enemyProjectiles) {
      if (dist(q.x, q.y, e.x, e.y) < e.radius + 150) {
        this.spawnBurst(q.x, q.y, 3, q.color, 90, 0.3, 'spark');
      } else keep.push(q);
    }
    this.enemyProjectiles = keep;
    this.ui.toast(`${b.def.name} enters PHASE ${phase} — ${b.def.abilityName}`, 'danger', 'skull');
  }

  onBossDefeated(e: Enemy, headshot: boolean) {
    void headshot;
    const b = e.boss!;
    this.bossDefeatedCount++;
    // Unique boss boon (once per run per boss)
    const run = this.run;
    this.registerStreakKill(false);
    if (run) run.addUltCharge(10, 'boss');
    let boonGained = '';
    if (run && !run.modifiers.bossBoons.includes(b.id)) {
      run.modifiers.bossBoons.push(b.id);
      if (b.id === 'origin') run.modifiers.secondChances += 1;
      run.recompute(false);
      boonGained = b.def.boon;
    }
    const rewards = spawnBossRewards(this, e);
    this.audio.play('victory');
    this.addFloat(e.x, e.y - e.radius - 48, 'BOSS DEFEATED', '#ffe38a', 26, true);
    const sub = `${rewards.charms} GOLDEN CHARMS  ·  ${rewards.coins} COINS  ·  ${boonGained || 'SUPPLY CACHE'}`;
    this.ui.announce('BOSS DEFEATED', b.def.name, sub, 'gold', 3.8);
    if (boonGained) this.ui.toast(`Unique boss boon acquired — ${boonGained}`, 'gold', 'crown');
    this.markDirty();
  }

  // ─────────────── spawning director ───────────────

  private spawnDraftEnemy() {
    const diff = this.difficulty.current;
    let kind = pickWeighted(diff.weights);
    if (Math.random() < diff.eliteChance) kind = 'elite';
    const pos = findSpawnPosition(this);
    const e = spawnEnemy(this, kind, pos.x, pos.y, {});
    if (kind === 'elite') e.spawnGrace = 0.6;
  }

  private spawnBossEncounter(bossId: BossId, cycle: number) {
    const d = BOSS_DEFS[bossId];
    const near = findSpawnPosition(this, { x: this.player.x, y: this.player.y, min: 390, max: 470 });
    const boss = spawnBossEnemy(this, bossId, near.x, near.y, cycle);
    // Bosses scale with run time, Hardcore mode, MAXIMUM tier and revive count so they never melt instantly.
    const hpScale = (1 + Math.min(2.6, (this.run?.elapsed ?? 0) / 1200 * 1.5))
      * (this.run?.hardcore ? 1.45 : 1)
      * (this.difficulty.current.maxTier ? 1.3 : 1)
      * (1 + (this.run?.reviveCount ?? 0) * 0.1);
    boss.maxHp = Math.round(boss.maxHp * hpScale);
    boss.hp = boss.maxHp;
    boss.damage *= (this.run?.hardcore ? 1.25 : 1) * (this.difficulty.current.maxTier ? 1.2 : 1);
    this.spawnPortalFx(boss.x, boss.y, d.accent);
    this.spawnShockwave(boss.x, boss.y, 30, boss.radius * 3.4, 0.9, d.accent, 6);
    this.spawnBurst(boss.x, boss.y, 36, d.accent, 360, 0.9, 'flame');
    this.spawnDust(boss.x, boss.y, 16, 'rgba(160,150,140,0.5)');
    this.addShake(10);
    this.audio.play('boss_arrive');
    window.setTimeout(() => { if (this.run && !boss.dead) this.audio.play('boss_roar'); }, 420);
    this.ui.announce(d.title, d.name, `${d.subtitle}  ·  ${d.abilityName}`, 'boss', 3.6);
    this.markDirty();
  }

  /** Field event: a nearby cache with ammo, a medkit, coins and a red charm. */
  private runSupplyDrop() {
    const p = this.player;
    const spot = findSpawnPosition(this, { x: p.x, y: p.y, min: 170, max: 270 });
    this.spawnPortalFx(spot.x, spot.y, '#ffd15a');
    this.spawnShockwave(spot.x, spot.y, 16, 90, 0.6, '#ffd15a', 3);
    spawnPickupAt(this, 'ammo', spot.x - 18, spot.y, 1, true, 45);
    spawnPickupAt(this, 'health', spot.x + 18, spot.y, 1, true, 45);
    for (let i = 0; i < 4; i++) spawnPickupAt(this, 'coin', spot.x + rand(-16, 16), spot.y + rand(-16, 16), randInt(8, 16), true, 45);
    spawnPickupAt(this, 'charm_red', spot.x, spot.y + 10, 2, true, 45);
    this.addFloat(spot.x, spot.y - 30, 'SUPPLY DROP', '#ffd15a', 15, true);
    this.audio.play('charm', 0.7);
    this.ui.toast('SUPPLY DROP · Cache with ammo, medkit, coins and a red charm marked near you.', 'gold', 'ammo');
  }

  /** Field event: a ring of quick infected closes in from several sides. */
  private runHordeSurge() {
    const run = this.run!;
    const count = 5 + Math.min(5, Math.floor(run.elapsed / 120));
    const kinds: EnemyKind[] = run.elapsed >= 150
      ? ['walker', 'runner', 'runner', 'spitter', 'walker', 'runner', 'spitter']
      : ['walker', 'runner', 'walker', 'runner', 'walker', 'runner'];
    for (let i = 0; i < count; i++) {
      const spot = findSpawnPosition(this, { x: this.player.x, y: this.player.y, min: 340, max: 470 });
      const e = spawnEnemy(this, kinds[i % kinds.length], spot.x, spot.y, { summoned: true });
      e.spawnGrace = 0.4;
      this.spawnPortalFx(e.x, e.y, '#7fa66a');
    }
    this.audio.play('portal', 0.8);
    this.ui.toast(`HORDE SURGE · ${count} infected closing in from all sides.`, 'danger', 'skull');
  }

  /** Field event: an early elite that always carries a golden charm. */
  private runEliteSighting() {
    const spot = findSpawnPosition(this, { x: this.player.x, y: this.player.y, min: 330, max: 450 });
    const e = spawnEnemy(this, 'elite', spot.x, spot.y, {});
    e.spawnGrace = 0.7;
    e.charmType = 'gold';
    this.spawnPortalFx(e.x, e.y, '#ffc94a');
    this.spawnShockwave(e.x, e.y, 20, 120, 0.7, '#ffc94a', 4);
    this.audio.play('boss_arrive', 0.5);
    this.ui.toast('BOUNTY · Elite spotted. It always drops a golden charm.', 'gold', 'crosshair');
  }

  private updateDirector(dt: number) {
    const run = this.run!;
    const diff = this.difficulty.current;
    this.directorTimer -= dt;
    if (this.directorTimer <= 0) {
      this.directorTimer = diff.spawnInterval * rand(0.82, 1.18);
      if (this.directorTimer < 0.05) this.directorTimer = diff.spawnInterval;
      const alive = this.enemies.reduce((a, e) => a + (e.dead ? 0 : 1), 0);
      if (alive < diff.maxEnemies) {
        let count = 1;
        if (Math.random() < (diff.packBonus >= 1 ? 0.4 : 0.1)) count++;
        if (diff.packBonus >= 2 && Math.random() < 0.32) count++;
        count = Math.min(count, diff.maxEnemies - alive);
        const firstPos = findSpawnPosition(this);
        for (let i = 0; i < count; i++) {
          if (i === 0) {
            this.spawnDraftEnemy();
          } else {
            const near = findSpawnPosition(this, { x: firstPos.x, y: firstPos.y, min: 30, max: 100 });
            const diff2 = this.difficulty.current;
            let kind = pickWeighted(diff2.weights);
            if (Math.random() < diff2.eliteChance) kind = 'elite';
            spawnEnemy(this, kind, near.x, near.y, { summoned: true });
          }
        }
      }
    }
    // Field events: supply caches, horde surges and elite bounties keep the run from going quiet.
    if (run.elapsed >= this.nextSupplyAt) {
      this.nextSupplyAt = run.elapsed + 105;
      this.runSupplyDrop();
    }
    if (run.elapsed >= this.nextSurgeAt) {
      this.nextSurgeAt = run.elapsed + (run.elapsed < 120 ? 62 : 88);
      this.runHordeSurge();
    }
    if (run.elapsed >= this.nextEliteAt) {
      this.nextEliteAt = run.elapsed + 118;
      this.runEliteSighting();
    }
    // Boss schedule: fires on time OR kill count. Normally waits while a boss is alive; MAXIMUM lets packs overlap.
    const entry = bossEntryAt(this.bossScheduleIndex);
    const aliveBosses = this.enemies.reduce((a, e) => a + (e.boss && !e.dead ? 1 : 0), 0);
    const bossCap = diff.maxTier ? 4 : 1;
    if ((run.elapsed >= entry.time || run.kills >= entry.kills) && aliveBosses < bossCap) {
      this.bossScheduleIndex++;
      this.spawnBossEncounter(entry.boss, entry.cycle);
    }
    // MAXIMUM: continuous boss packs, Elite Hunters and Sentry Turrets around the survivor.
    if (diff.maxTier) {
      this.maxTierTimer -= dt;
      if (this.maxTierTimer <= 0) {
        this.maxTierTimer = 34;
        const bossesAlive = this.enemies.reduce((a, e) => a + (e.boss && !e.dead ? 1 : 0), 0);
        if (bossesAlive < 4) {
          const bossId = BOSS_ORDER[this.maxBossIndex % BOSS_ORDER.length];
          const cycle = 2 + Math.floor(this.maxBossIndex / BOSS_ORDER.length);
          this.maxBossIndex++;
          this.spawnBossEncounter(bossId, cycle);
          if (bossesAlive < 2) {
            const second = BOSS_ORDER[(this.maxBossIndex + 1) % BOSS_ORDER.length];
            this.maxBossIndex++;
            this.spawnBossEncounter(second, cycle);
          }
        }
        for (let i = 0; i < 3; i++) {
          const pos = findSpawnPosition(this, { x: this.player.x, y: this.player.y, min: 380, max: 620 });
          const h = spawnEnemy(this, 'hunter', pos.x, pos.y, { summoned: true });
          h.spawnGrace = 0.5;
        }
        for (let i = 0; i < 2; i++) {
          const pos = findSpawnPosition(this, { x: this.player.x, y: this.player.y, min: 320, max: 560 });
          spawnEnemy(this, 'turret', pos.x, pos.y, { summoned: true });
        }
      }
    }
  }

  private updateCameraFollow(dt: number) {
    const p = this.player;
    const cam = this.cam;
    const follow = 1 - Math.exp(-6.5 * dt);
    cam.x += (p.x - cam.x) * follow;
    cam.y += (p.y - cam.y) * follow;
    const hw = cam.viewW / 2;
    const hh = cam.viewH / 2;
    cam.x = clamp(cam.x, Math.min(hw, this.world.w / 2), Math.max(this.world.w - hw, this.world.w / 2));
    cam.y = clamp(cam.y, Math.min(hh, this.world.h / 2), Math.max(this.world.h - hh, this.world.h / 2));
    if (this.shakePower > 0.05) {
      const ang = rand(0, TAU);
      cam.shakeX = Math.cos(ang) * this.shakePower;
      cam.shakeY = Math.sin(ang) * this.shakePower;
      this.shakePower *= Math.exp(-9 * dt);
    } else {
      this.shakePower = 0;
      cam.shakeX = 0;
      cam.shakeY = 0;
    }
  }

  private updateAreaCallout(dt: number) {
    this.lastDistrictCheck -= dt;
    if (this.lastDistrictCheck > 0) return;
    this.lastDistrictCheck = 0.35;
    if (!this.run || this.run.mode !== 'normal') return;
    // Do not overwrite a boss intro, defeat banner or any other announcement; retry after it ends.
    if (this.ui.isBannerActive()) return;
    if (this.enemies.some((e) => e.boss && !e.dead)) return;
    const d = districtAt(this.world, this.player.x, this.player.y);
    if (d.id !== this.lastDistrictId) {
      const first = this.lastDistrictId === '';
      this.lastDistrictId = d.id;
      if (!first && this.run.elapsed > 3) {
        this.ui.toast(`NOW ENTERING · ${d.name} — ${d.subtitle}`, 'info', 'info');
      }
    }
  }

  // ─────────────── main loop ───────────────

  private loop(ts: number) {
    const dt = Math.min(0.045, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.lastDt = dt;
    this.time += dt;

    if (this.state === 'playing') {
      this.updatePlaying(dt);
    } else if (!this.isGameplayVisible()) {
      this.updateBackdrop(dt);
    }
    this.handleGlobalKeys();

    if (this.dirty) {
      this.saveTimer -= dt;
      if (this.saveTimer <= 0) {
        this.saveNow();
        this.saveTimer = 2.5;
      }
    }
    // Autosave the live run every two seconds so a swipe-out, crash or reload can continue it.
    if (this.run && this.run.mode === 'normal' && !this.runFinalized && this.run.health > 0 && this.player.alive && this.state !== 'menu' && this.state !== 'title') {
      this.runSaveTimer -= dt;
      if (this.runSaveTimer <= 0) {
        this.runSaveTimer = 2;
        this.writeRunSnapshot();
      }
    }
    if (this.run) this.ui.updateHud(this);
    this.render(dt);
    this.input.endFrame();
    requestAnimationFrame((t) => this.loop(t));
  }

  private updatePlaying(dt: number) {
    const run = this.run;
    if (!run) return;
    this.messageCooldown = Math.max(0, this.messageCooldown - dt);
    run.elapsed += dt;
    // Live battlefield pressure feeds the danger meter alongside the spawn clock.
    const bossActive = this.enemies.some((e) => e.boss && !e.dead);
    let threat = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      threat += e.boss ? 4 : e.kind === 'elite' ? 2 : e.kind === 'screamer' ? 1.4 : 1;
    }
    const pressure = run.mode === 'normal' ? clamp(threat / Math.max(6, this.difficulty.current.maxEnemies * 0.9), 0, 1) : 0;
    this.difficulty.update(dt, run.elapsed, pressure, bossActive, run.kills, run.hardcore);
    if (this.difficulty.current.maxTier && !this.maxTierAnnounced) {
      this.maxTierAnnounced = true;
      this.maxTierTimer = 1.6;
      this.maxBossIndex = 0;
      this.audio.play('max_tier');
      this.addShake(18);
      this.ui.announce('MAXIMUM THREAT', 'DANGER 100% · MAXIMUM', 'Nightmare cap broken. Boss packs, elite hunters and sentry turrets inbound.', 'danger', 4.2);
      this.ui.toast('MAXIMUM DIFFICULTY reached — multiple bosses, Elite Hunters and Sentry Turrets are spawning.', 'danger', 'skull');
    }
    const struck = this.weather.update(dt);
    if (struck) this.audio.play('thunder');
    const weatherEvent = this.weather.takeEvent();
    if (weatherEvent) this.onWeatherEvent(weatherEvent);
    if (struck && run.mode === 'normal') this.strikeLightning();
    if (this.streakTimer > 0) {
      this.streakTimer -= dt;
      if (this.streakTimer <= 0) {
        this.streakTimer = 0;
        if (this.streak > 0) this.streakLostAt = this.time;
        this.streak = 0;
      }
    }
    this.updateUltimates(dt);
    if (this.state !== 'playing') return;
    this.audio.setAmbience(this.profile.settings.ambienceVolume, this.weather.params.rain, this.weather.params.fog);

    updatePlayer(this, dt);
    if (run.mode === 'normal') this.updateDirector(dt);
    updateWeapons(this, dt);
    updateDrone(this, dt);
    this.flow.update(this.player.x, this.player.y);
    const boss = currentBoss(this);
    if (boss) this.bossFlow.update(this.player.x, this.player.y);
    updateEnemies(this, dt);
    if (this.state !== 'playing') return;
    updateProjectiles(this, dt);
    if (this.state !== 'playing') return;
    updatePickups(this, dt);
    if (this.state !== 'playing') return;
    updateWorldFx(this, dt);
    if (run.mode === 'tutorial') updateTutorial(this, dt);
    if (this.state !== 'playing') return;
    this.updateAreaCallout(dt);
    this.updateCameraFollow(dt);
    this.hurtVignette = Math.max(0, this.hurtVignette - dt * 1.8);
    if (this.hurtVignette > 0.95) this.hurtVignette = 0.95;
    // Hold the first upgrade screen until the run-start banner ends so the opening beat is not cut off.
    if (run.pendingUpgrades > 0 && run.elapsed >= OPENING_BANNER_TIME + 0.2) {
      this.openUpgradeSelection();
    }
    if (this.profile.coins < 0) this.profile.coins = 0;
    void this.difficulty.displayLabel();
  }

  private updateBackdrop(dt: number) {
    const struck = this.menuWeather.update(dt);
    if (struck) {
      // Only play thunder when the audio context is already unlocked.
      if (this.audio.unlocked) this.audio.play('thunder');
    }
    this.menuCamX = 1120 + Math.sin(this.time * 0.045) * 110;
    this.menuCamY = 1050 + Math.cos(this.time * 0.037) * 44;
  }

  private handleGlobalKeys() {
    const inp = this.input;
    switch (this.state) {
      case 'title':
        if (inp.consume('Enter') || inp.consume('NumpadEnter') || inp.consume('Space')) this.confirmTitle();
        break;
      case 'playing':
        if (inp.consumeBind('pause') || inp.consume('Escape')) this.pauseGame();
        else if (inp.consumeBind('shop')) this.openShopInRun();
        else if (inp.consumeBind('ultimate')) this.useUltimate();
        else if ((inp.consume('Enter') || inp.consume('NumpadEnter')) && tutorialStepId(this) === 'tour' && this.ui.tourContinueReady()) this.continueTutorialTour();
        else if (inp.consumeBind('autoFire')) {
          this.setSetting('autoFire', !this.profile.settings.autoFire);
          this.ui.toast(this.profile.settings.autoFire ? 'AUTO-FIRE ON' : `AUTO-FIRE OFF — hold LMB / touch aim to fire, or press ${keyLabel(inp.bind('autoFire'))} again`, 'info', 'fire');
        }
        break;
      case 'paused':
        if (inp.consumeBind('pause') || inp.consume('Escape')) this.resumeGame();
        else if (inp.consumeBind('shop')) this.openShopInRun();
        break;
      case 'upgrade':
        if (inp.consumeBind('upgrade1')) this.selectUpgrade(0);
        else if (inp.consumeBind('upgrade2')) this.selectUpgrade(1);
        else if (inp.consumeBind('upgrade3')) this.selectUpgrade(2);
        else if (inp.consumeBind('reroll')) this.rerollUpgrade(!!this.run && this.run.modifiers.secondChances > 0);
        break;
      case 'menu':
        if (inp.consume('Enter')) {
          // Enter continues a saved run when one exists, otherwise it starts a new run.
          if (!this.continueSavedRun()) this.startRun();
        }
        break;
      case 'codex':
        if (inp.consume('Escape')) this.closeCodex();
        break;
      case 'shop':
        if (inp.consume('Escape') || inp.consumeBind('shop')) this.closeShop();
        break;
      case 'settings':
        if (inp.consume('Escape')) this.closeSettings();
        break;
      case 'loadout':
      case 'stats':
        if (inp.consume('Escape')) this.enterMenu();
        break;
      case 'tutorialComplete':
        if (inp.consume('Enter')) this.startRun();
        break;
      case 'briefing':
        if (inp.consume('Enter') || inp.consume('NumpadEnter')) this.continueTutorialBrief();
        break;
      case 'dead':
        if (inp.consume('Enter')) this.restartRun();
        break;
      default:
        break;
    }
  }

  isGameplayVisible(): boolean {
    if (!this.run) return false;
    if (this.state === 'settings') return this.settingsReturn !== 'menu';
    return this.state === 'playing' || this.state === 'paused' || this.state === 'upgrade' || this.state === 'briefing' || this.state === 'dead' || this.state === 'tutorialComplete' || (this.state === 'shop' && this.shopReturn !== 'menu') || (this.state === 'codex' && this.codexReturn !== 'menu');
  }

  /** Closes a tutorial briefing overlay (controls / bestiary / powerups) and advances to the next step. */
  continueTutorialBrief() {
    if (this.state !== 'briefing' || !this.tutorial) return;
    this.state = 'playing';
    this.resetInput();
    this.ui.hideOverlay();
    this.audio.play('click');
    startTutorialStep(this, this.tutorial.step + 1);
  }

  /** Advances the guided HUD tour. Ends the tour step after the last callout. */
  continueTutorialTour() {
    if (this.state !== 'playing' || !this.tutorial || tutorialStepId(this) !== 'tour') return;
    if (!this.ui.tourContinueReady()) return;
    this.audio.play('click');
    if (this.ui.advanceTutorialTour()) return;
    finishTourStep(this);
  }

  /** Selects an equipment slot from a tapped HUD slot chip. */
  selectEquipSlot(slot: SlotKey) {
    if (!this.run || this.state !== 'playing') return;
    selectSlot(this, slot);
  }

  // ─────────────── rendering ───────────────

  private render(dt: number) {
    const ctx = this.ctx;
    const w = this.screenW;
    const h = this.screenH;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (this.isGameplayVisible() && this.run) {
      this.renderGameplay(ctx, dt);
    } else {
      this.renderMenuBackdrop(ctx, dt);
    }
  }

  private renderGameplay(ctx: CanvasRenderingContext2D, dt: number) {
    const run = this.run!;
    const cam = this.cam;
    const w = this.screenW;
    const h = this.screenH;
    const time = this.time;

    ctx.save();
    ctx.translate(w / 2 + cam.shakeX, h / 2 + cam.shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    const quality = this.quality();
    drawWorldBase(ctx, this.world, this.bgCanvas, this.weather, cam, time, quality);
    drawGroundFx(ctx, this, time);
    drawCorpses(ctx, this, time);
    drawPickups(ctx, this, time);
    drawEnemies(ctx, this, time);
    const gunshipBoarded = run.gunshipTimer > 0 && (run.ultActiveMax - run.gunshipTimer) >= GUNSHIP_BOARD_TIME;
    if ((this.player.alive || this.state === 'dead') && !gunshipBoarded) drawPlayer(ctx, this, time);
    drawProjectilesAndEnemies(ctx, this, time);
    drawTopFx(ctx, this, time);
    this.drawUltimateFx(ctx, time);
    if (run.mode === 'tutorial' && this.tutorial) this.drawTutorialBeacon(ctx, time);
    ctx.restore();

    // Screen-space lighting
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const dynamicLights: DynamicLight[] = collectDynamicLights(this) as DynamicLight[];
    // Slight low-health pulsing light
    const lowHp = run.health / run.maxHealth < 0.35 && this.player.alive;
    const flash = this.weather.lightningFlash;
    renderLighting(ctx, {
      world: this.world, weather: this.weather, playerX: this.player.x, playerY: this.player.y, aimAngle: this.player.aimAngle,
      flashlightRange: run.currentGun === 'primary' ? run.guns!.primary.range : run.guns!.secondary.range,
      dynamicLights, cam, screenW: w, screenH: h, time, quality,
    });
    if (lowHp) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.68);
      g.addColorStop(0, 'rgba(160,20,24,0)');
      g.addColorStop(1, `rgba(160,20,24,${0.2 + 0.1 * Math.sin(time * 6)})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    // Weather particles, rain, fog, lightning (screen space)
    const overlayDt = this.state === 'playing' ? dt : 0;
    this.weather.renderOverlay(ctx, w, h, overlayDt, time, cam.x, cam.y, quality);
    // Flash brightening during lightning
    if (flash > 0.02) {
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `rgba(205,225,255,${flash * 0.1})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    this.drawFlashlightShaft(ctx, w, h);
    this.drawVignette(ctx, w, h);
    if (this.hurtVignette > 0.01) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.18, w / 2, h / 2, Math.max(w, h) * 0.7);
      g.addColorStop(0, 'rgba(200,20,24,0)');
      g.addColorStop(0.65, `rgba(200,20,24,${this.hurtVignette * 0.28})`);
      g.addColorStop(1, `rgba(230,30,30,${this.hurtVignette * 0.62})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    // Ultimate screen effects: time freeze tint, nuke whiteout, active ultimate pulse.
    if (run.timeFreezeTimer > 0) {
      ctx.fillStyle = `rgba(130,195,255,${0.08 + 0.04 * Math.sin(time * 5)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(170,220,255,0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(6, 6, w - 12, h - 12);
    }
    if (this.nukeFlash > 0.01) {
      ctx.fillStyle = `rgba(255,248,230,${Math.min(0.92, this.nukeFlash * 1.1)})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (run.ultActive > 0) {
      ctx.fillStyle = 'rgba(255,205,110,0.06)';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** World-space ultimate visuals: gunship, orbital beam, singularity, Aegis bubble. */
  private drawUltimateFx(ctx: CanvasRenderingContext2D, time: number) {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    if (run.aegisTimer > 0) {
      const alpha = 0.45 + 0.25 * Math.sin(time * 6);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(125,255,181,${alpha})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(p.x, p.y, 52, 0, TAU); ctx.stroke();
      ctx.fillStyle = `rgba(125,255,181,${0.06 + 0.04 * Math.sin(time * 5)})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 52, 0, TAU); ctx.fill();
      ctx.restore();
    }
    if (run.gunshipTimer > 0) {
      const gx = run.gunshipX;
      const gy = run.gunshipY;
      // searchlight cone + ladder rope down to the survivor
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createLinearGradient(gx, gy, p.x, p.y + 30);
      lg.addColorStop(0, 'rgba(160,235,255,0.35)');
      lg.addColorStop(1, 'rgba(160,235,255,0.02)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(gx - 30, gy);
      ctx.lineTo(gx + 30, gy);
      ctx.lineTo(p.x + 90, p.y + 60);
      ctx.lineTo(p.x - 90, p.y + 60);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      const boardElapsed = run.ultActiveMax - run.gunshipTimer;
      const boarding = boardElapsed < GUNSHIP_BOARD_TIME;
      const boardProg = clamp(boardElapsed / GUNSHIP_BOARD_TIME, 0, 1);
      if (boarding) {
        // Winch rope down to the survivor + landing ring while climbing in.
        ctx.strokeStyle = 'rgba(235,248,255,0.9)';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(gx, gy + 14); ctx.lineTo(p.x, p.y); ctx.stroke();
        ctx.strokeStyle = `rgba(142,240,255,${0.9 - boardProg * 0.45})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(p.x, p.y, 34 - boardProg * 10, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(210,230,240,0.65)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(gx, gy + 16); ctx.lineTo(p.x, p.y - 26); ctx.stroke();
        ctx.setLineDash([]);
      }
      // helicopter body
      ctx.save();
      ctx.translate(gx, gy);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(8, 48, 46, 14, 0, 0, TAU); ctx.fill();
      const body = ctx.createLinearGradient(-44, -20, 44, 24);
      body.addColorStop(0, '#3c5568'); body.addColorStop(0.5, '#22323f'); body.addColorStop(1, '#121b23');
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.ellipse(0, 0, 46, 22, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#8ef0ff'; ctx.lineWidth = 2; ctx.stroke();
      // cockpit glass, plus the survivor silhouette only once aboard
      ctx.fillStyle = 'rgba(140,230,255,0.55)';
      ctx.beginPath(); ctx.ellipse(22, -2, 16, 11, 0, 0, TAU); ctx.fill();
      if (!boarding) {
        ctx.fillStyle = '#0d1720';
        ctx.beginPath(); ctx.arc(16, 0, 7, 0, TAU); ctx.fill();
        ctx.fillRect(11, 5, 12, 9);
      }
      // tail + tail rotor
      ctx.fillStyle = '#243541';
      ctx.beginPath(); ctx.moveTo(-38, -6); ctx.lineTo(-74, -14); ctx.lineTo(-74, -4); ctx.lineTo(-38, 8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(180,235,255,0.8)'; ctx.lineWidth = 2.4;
      const tr = Math.sin(time * 42) * 14;
      ctx.beginPath(); ctx.moveTo(-74, -9 - tr * 0.4); ctx.lineTo(-74, -9 + tr * 0.4); ctx.stroke();
      // skids
      ctx.strokeStyle = '#1a2733'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-24, 22); ctx.lineTo(24, 22); ctx.moveTo(-12, 16); ctx.lineTo(-14, 22); ctx.moveTo(12, 16); ctx.lineTo(14, 22); ctx.stroke();
      // chin gun
      ctx.fillStyle = '#5e7686'; ctx.fillRect(24, 12, 30, 6);
      // main rotor
      ctx.strokeStyle = 'rgba(200,240,255,0.85)'; ctx.lineWidth = 4;
      const rot = Math.cos(time * 48) * 60;
      ctx.beginPath(); ctx.moveTo(-rot, -23); ctx.lineTo(rot, -23); ctx.stroke();
      ctx.strokeStyle = 'rgba(200,240,255,0.25)'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(0, -23); ctx.lineTo(0, -30); ctx.stroke();
      ctx.restore();
      // timer ring
      ctx.strokeStyle = '#8ef0ff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(gx, gy, 58, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(run.gunshipTimer / Math.max(1, run.ultActiveMax), 0, 1)); ctx.stroke();
      ctx.fillStyle = '#d9f8ff'; ctx.font = '700 12px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
      ctx.fillText(boarding ? 'BOARDING GUNSHIP' : 'GUNSHIP', gx, gy - 66);
      if (boarding) {
        // Survivor silhouette climbing the rope from the ground into the cockpit.
        const sx = p.x + (gx + 16 - p.x) * boardProg;
        const sy = p.y + (gy - p.y) * boardProg;
        const sc = 1 - boardProg * 0.3;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(142,240,255,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y + 8); ctx.lineTo(sx, sy + 12 * sc); ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.translate(sx, sy);
        ctx.scale(sc, sc);
        ctx.fillStyle = '#12202b';
        ctx.strokeStyle = '#8ef0ff';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(0, -8, 7.5, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.roundRect(-8, 0, 16, 18, 5); ctx.fill(); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#d9f8ff'; ctx.font = '700 11px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
        ctx.fillText('BOARDING', gx, gy + 78);
      }
    }
    if (run.orbitalTimer > 0) {
      const x = run.orbitalX;
      const y = run.orbitalY;
      const flick = 0.8 + 0.2 * Math.sin(time * 40);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createLinearGradient(x - 150, 0, x + 150, 0);
      grad.addColorStop(0, 'rgba(255,227,138,0)');
      grad.addColorStop(0.35, `rgba(255,227,138,${0.28 * flick})`);
      grad.addColorStop(0.5, `rgba(255,252,235,${0.9 * flick})`);
      grad.addColorStop(0.65, `rgba(255,227,138,${0.28 * flick})`);
      grad.addColorStop(1, 'rgba(255,227,138,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - 150, y - 1400, 300, 1400);
      const cg = ctx.createRadialGradient(x, y, 0, x, y, 210);
      cg.addColorStop(0, 'rgba(255,250,225,0.85)');
      cg.addColorStop(0.5, 'rgba(255,210,110,0.35)');
      cg.addColorStop(1, 'rgba(255,180,60,0)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(x, y, 210, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,240,190,${0.8 * flick})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 190, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (run.singularityTimer > 0) {
      const x = run.singularityX;
      const y = run.singularityY;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.5 + 0.5 * Math.sin(time * 12);
      const g = ctx.createRadialGradient(x, y, 0, x, y, 130 + pulse * 20);
      g.addColorStop(0, 'rgba(60,20,100,0.9)');
      g.addColorStop(0.35, 'rgba(192,139,255,0.55)');
      g.addColorStop(0.7, 'rgba(130,80,220,0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, 150 + pulse * 20, 0, TAU); ctx.fill();
      for (let i = 0; i < 3; i++) {
        const rr = 60 + i * 44 + ((time * 130 + i * 30) % 44);
        ctx.strokeStyle = `rgba(210,170,255,${0.5 - i * 0.12})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }
    if (this.ultFlash > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,215,130,${this.ultFlash * 0.12})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 180 + (1 - this.ultFlash) * 260, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  /** Soft volumetric beam from the survivor's flashlight so the aim direction reads clearly. */
  private drawFlashlightShaft(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const run = this.run;
    if (!run) return;
    const q = this.quality();
    if (q === 'low') return;
    const cam = this.cam;
    const range = run.currentGun === 'primary' ? run.guns!.primary.range : run.guns!.secondary.range;
    const len = clamp(range * 0.8, 300, 520);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.translate(w / 2 + cam.shakeX, h / 2 + cam.shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    ctx.translate(this.player.x, this.player.y);
    ctx.rotate(this.player.aimAngle);
    const flick = 0.86 + 0.14 * Math.sin(this.time * 23) * Math.sin(this.time * 7.3);
    const spread = 0.34 + 0.02 * Math.sin(this.time * 1.3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, len, -spread, spread);
    ctx.closePath();
    ctx.clip();
    const alpha = (q === 'high' ? 0.2 : 0.13) * flick;
    const grad = ctx.createRadialGradient(8, 0, 6, 8, 0, len);
    grad.addColorStop(0, `rgba(190,225,250,${alpha})`);
    grad.addColorStop(0.45, `rgba(150,200,235,${alpha * 0.42})`);
    grad.addColorStop(1, 'rgba(120,170,210,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, -len, len, len * 2);
    const core = ctx.createRadialGradient(8, 0, 2, 8, 0, len * 0.5);
    core.addColorStop(0, `rgba(255,236,205,${alpha * 0.4})`);
    core.addColorStop(1, 'rgba(255,220,180,0)');
    ctx.fillStyle = core;
    ctx.fillRect(0, -len, len, len * 2);
    ctx.restore();
  }

  private drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.7, 'rgba(2,4,8,0.28)');
    g.addColorStop(1, 'rgba(1,3,6,0.68)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  private drawTutorialBeacon(ctx: CanvasRenderingContext2D, time: number) {
    const tut = this.tutorial!;
    if (tut.beacon.active) {
      const b = tut.beacon;
      const pulse = 0.5 + 0.5 * Math.sin(time * 5);
      ctx.save();
      ctx.strokeStyle = `rgba(120,225,255,${0.5 + pulse * 0.4})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(b.x, b.y, 34 + pulse * 8, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,225,255,0.3)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x, b.y, 20 + pulse * 5, 0, TAU); ctx.stroke();
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 46);
      g.addColorStop(0, 'rgba(120,225,255,0.28)'); g.addColorStop(1, 'rgba(120,225,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, 46, 0, TAU); ctx.fill();
      // arrow from player
      const p = this.player;
      const a = Math.atan2(b.y - p.y, b.x - p.x);
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d > 70) {
        const ax = p.x + Math.cos(a) * 54, ay = p.y + Math.sin(a) * 54;
        ctx.translate(ax, ay); ctx.rotate(a);
        ctx.fillStyle = `rgba(120,225,255,${0.6 + pulse * 0.3})`;
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-6, -9); ctx.lineTo(-2, 0); ctx.lineTo(-6, 9); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderMenuBackdrop(ctx: CanvasRenderingContext2D, dt: number) {
    void dt;
    const w = this.screenW;
    const h = this.screenH;
    const zoom = clamp(Math.min(w / 1280, h / 800), 0.72, 1.38);
    const cam = { ...this.cam, x: this.menuCamX, y: this.menuCamY, zoom, shakeX: 0, shakeY: 0, viewW: w / zoom, viewH: h / zoom };
    const time = this.time;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-cam.x, -cam.y);
    const quality = this.quality();
    drawWorldBase(ctx, this.world, this.bgCanvas, this.menuWeather, cam, time, quality);
    // warm flare & drifting embers in the background scene
    ctx.globalCompositeOperation = 'lighter';
    const gl = ctx.createRadialGradient(cam.x + 150, cam.y + 50, 0, cam.x + 150, cam.y + 50, 380);
    gl.addColorStop(0, 'rgba(255,150,80,0.10)');
    gl.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(cam.x - 500, cam.y - 500, 1300, 1100);
    ctx.restore();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const dyn: DynamicLight[] = [
      { x: cam.x + 160, y: cam.y + 30, radius: 380, color: '#ff9d5c', strength: 0.65 },
      { x: cam.x - 120, y: cam.y + 150, radius: 250, color: '#ff5e4a', strength: 0.4 },
    ];
    renderLighting(ctx, {
      world: this.world, weather: this.menuWeather, playerX: cam.x + 150, playerY: cam.y + 40, aimAngle: 2.5, flashlightRange: 460,
      dynamicLights: dyn, cam, screenW: w, screenH: h, time, quality,
    });
    this.menuWeather.renderOverlay(ctx, w, h, this.lastDt, time, cam.x, cam.y, quality);
    this.drawVignette(ctx, w, h);
    // Left-side dark gradient so menu text stays readable
    const lg = ctx.createLinearGradient(0, 0, w, 0);
    lg.addColorStop(0, 'rgba(5,8,13,0.94)');
    lg.addColorStop(0.34, 'rgba(5,8,13,0.78)');
    lg.addColorStop(0.62, 'rgba(5,8,13,0.28)');
    lg.addColorStop(1, 'rgba(5,8,13,0.48)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}

/** Small drawing helper for projectiles, kept here so combat stays logic-only. */
function drawProjectilesAndEnemies(ctx: CanvasRenderingContext2D, game: Game, time: number) {
  // Player projectiles
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const q of game.projectiles) {
    // trail
    if (q.trail.length > 1) {
      ctx.strokeStyle = q.color;
      ctx.lineCap = 'round';
      for (let i = 1; i < q.trail.length; i++) {
        const a = (i / q.trail.length) * 0.5;
        ctx.globalAlpha = a;
        ctx.lineWidth = (q.kind === 'bolt' ? 3 : 2.5) * (i / q.trail.length);
        ctx.beginPath(); ctx.moveTo(q.trail[i - 1].x, q.trail[i - 1].y); ctx.lineTo(q.trail[i].x, q.trail[i].y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const ang = Math.atan2(q.vy, q.vx);
    const len = q.kind === 'bolt' ? 20 : q.kind === 'heavy' ? 13 : q.isRing ? 10 : 12;
    ctx.strokeStyle = q.color;
    ctx.lineWidth = q.kind === 'bolt' ? 3.2 : q.kind === 'heavy' ? 4.4 : q.isRing ? 3.6 : 2.8;
    ctx.shadowColor = q.color; ctx.shadowBlur = q.isRing ? 12 : 8;
    ctx.beginPath();
    ctx.moveTo(q.x - Math.cos(ang) * len, q.y - Math.sin(ang) * len);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(q.x, q.y, q.radius * 0.62, 0, TAU); ctx.fill();
    if (q.kind === 'shock' || q.kind === 'drone') {
      ctx.strokeStyle = 'rgba(180,245,255,0.8)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(q.x - 8, q.y - 5); ctx.lineTo(q.x - 2, q.y + 3); ctx.lineTo(q.x + 4, q.y - 3); ctx.lineTo(q.x + 9, q.y + 4); ctx.stroke();
    }
  }
  ctx.restore();

  // Enemy projectiles
  for (const q of game.enemyProjectiles) {
    // trail
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 1; i < q.trail.length; i++) {
      const a = (i / q.trail.length) * 0.35;
      ctx.strokeStyle = q.color; ctx.globalAlpha = a; ctx.lineWidth = q.radius * 1.15 * (i / q.trail.length);
      ctx.beginPath(); ctx.moveTo(q.trail[i - 1].x, q.trail[i - 1].y); ctx.lineTo(q.trail[i].x, q.trail[i].y); ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(q.rot);
    ctx.shadowColor = q.color; ctx.shadowBlur = 12;
    if (q.kind === 'acid') {
      ctx.fillStyle = '#c9ff6e';
      ctx.beginPath(); ctx.ellipse(0, 0, q.radius, q.radius * 0.82, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(-2.5, -2.5, q.radius * 0.3, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(180,255,90,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(-6, 0, q.radius + 2, 0, TAU); ctx.stroke();
    } else if (q.kind === 'bone') {
      ctx.fillStyle = '#f1d9a8';
      ctx.beginPath(); ctx.roundRect(-11, -2.5, 22, 5, 2.5); ctx.fill();
      ctx.beginPath(); ctx.arc(-10, -3, 3.4, 0, TAU); ctx.arc(-10, 3, 3.4, 0, TAU); ctx.arc(10, -3, 3.4, 0, TAU); ctx.arc(10, 3, 3.4, 0, TAU); ctx.fill();
    } else {
      const col = q.kind === 'orb' ? '#ff8a6b' : '#ffe39a';
      const g = ctx.createRadialGradient(0, 0, 1, 0, 0, q.radius + 3);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, q.color || col); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, q.radius + 3, 0, TAU); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, 0, q.radius, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
  void time;
}

