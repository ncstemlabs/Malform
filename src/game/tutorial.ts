import { clamp, dist, rand } from '../core/utils';
import { spawnEnemy } from './enemies';
import { spawnPickupAt } from './pickups';
import { startReload, switchGun } from './combat';
import type { Game } from './Game';

export const TUTORIAL_TOTAL = 7;

export interface TutorialState {
  step: number;
  stepTime: number;
  transition: number;
  beacon: { x: number; y: number; active: boolean; label: string };
  flags: {
    sawReload: boolean;
    ammo: boolean;
    health: boolean;
    shop: boolean;
    upgrade: boolean;
  };
  spawnedIds: number[];
  dangerOverride: number | null;
  finished: boolean;
}

export const createTutorialState = (): TutorialState => ({
  step: 0,
  stepTime: 0,
  transition: 0,
  beacon: { x: 0, y: 0, active: false, label: '' },
  flags: { sawReload: false, ammo: false, health: false, shop: false, upgrade: false },
  spawnedIds: [],
  dangerOverride: null,
  finished: false,
});

const TXT: { title: string; text: string; hint: string; hintTouch?: string }[] = [
  {
    title: 'MOVE',
    text: 'Use WASD, the arrow keys or the left stick to move. Reach the glowing beacon.',
    hint: 'W A S D  /  ARROWS',
    hintTouch: 'LEFT STICK  =  MOVE',
  },
  {
    title: 'AUTO-FIRE',
    text: 'Your weapon aims and shoots the nearest infected automatically. Hold LEFT CLICK, or drag on the right side of the screen, to focus on the threat closest to you. Press X to swap to your sidearm.',
    hint: 'NEAREST THREAT FIRST  ·  LMB = FOCUS  ·  X = SWAP GUN',
    hintTouch: 'DRAG RIGHT SIDE = AIM  ·  TAP SWAP = CHANGE GUN',
  },
  {
    title: 'RELOAD',
    text: 'When a magazine runs dry you must reload. Watch the ring around you, then press R or tap RELOAD to top up early.',
    hint: 'R  =  RELOAD',
    hintTouch: 'TAP THE RELOAD BUTTON',
  },
  {
    title: 'SUPPLIES',
    text: 'Walk over supplies to pick them up. Ammo boxes refill both guns. Medkits restore health, but never above your maximum.',
    hint: 'WALK OVER AMMO  +  MEDKIT',
  },
  {
    title: 'CHARMS & UPGRADES',
    text: 'Charms fill the progression bar. When it is full the game pauses and you choose one of three upgrades. Collect the three charms.',
    hint: 'GREEN CHARM = 1  ·  RED = 2  ·  GOLD = 4',
  },
  {
    title: 'COINS & SHOP',
    text: 'Coins buy weapons, ammo and upgrades in the Shop. Press B or tap SHOP, then buy the Field Ammo Crate.',
    hint: 'B  =  SHOP  ·  BUY: FIELD AMMO CRATE (85)',
    hintTouch: 'TAP SHOP  ·  BUY: FIELD AMMO CRATE (85)',
  },
  {
    title: 'DANGER LEVEL',
    text: 'The city grows more dangerous the longer you survive. The meter at the top always shows the current threat. It rises from BEGINNER to NIGHTMARE.',
    hint: 'DANGER RISES WITH TIME  ·  STAY MOBILE',
  },
];

const safePos = (game: Game, x: number, y: number) => ({ x: clamp(x, 70, game.world.w - 70), y: clamp(y, 70, game.world.h - 70) });

const spawnTutorialWalker = (game: Game, x: number, y: number) => {
  const pos = safePos(game, x, y);
  const e = spawnEnemy(game, 'walker', pos.x, pos.y, {});
  e.hp = 26; e.maxHp = 26; e.speed = 52; e.damage = 3; e.spawnGrace = 0.25;
  game.tutorial!.spawnedIds.push(e.id);
  game.spawnPortalFx(e.x, e.y, '#7fa66a');
  return e;
};

export const startTutorialStep = (game: Game, step: number) => {
  const tut = game.tutorial;
  const run = game.run;
  if (!tut || !run) return;
  tut.step = clamp(step, 0, TUTORIAL_TOTAL - 1);
  tut.stepTime = 0;
  tut.transition = 0;
  tut.beacon.active = false;
  const p = game.player;
  const info = TXT[tut.step];
  game.ui.showTutorial({ step: tut.step, total: TUTORIAL_TOTAL, title: info.title, text: info.text, hint: info.hint, hintTouch: info.hintTouch });

  if (tut.step === 0) {
    const b = safePos(game, p.x + 220, p.y);
    tut.beacon = { x: b.x, y: b.y, active: true, label: 'MOVE HERE' };
    tut.dangerOverride = 0.03;
    game.difficulty.overrideFill = 0.03;
    game.difficulty.overrideLabel = 'BEGINNER';
  } else if (tut.step === 1) {
    game.addFloat(p.x, p.y - 48, 'INFECTED INBOUND', '#ffb56b', 14);
    const baseX = p.x + 255;
    spawnTutorialWalker(game, baseX + 20, p.y + 30);
    spawnTutorialWalker(game, baseX + 70, p.y - 46);
    spawnTutorialWalker(game, baseX + 10, p.y + 108);
  } else if (tut.step === 2) {
    // Leave a few rounds so a manual reload is clearly needed before firing.
    switchGun(game, 'primary', false);
    run.reloadQueue = null;
    run.primary.reloading = false;
    run.primary.reloadTimer = 0;
    run.primary.burstLeft = 0;
    run.primary.cooldown = 0;
    run.primary.mag = Math.max(1, Math.min(run.primary.mag, 3));
    run.primary.reserve = Math.max(run.primary.reserve, Math.min(24, run.primary.maxReserve));
    tut.flags.sawReload = false;
  } else if (tut.step === 3) {
    run.health = Math.min(run.health, Math.round(run.maxHealth * 0.65));
    run.primary.reserve = Math.min(run.primary.reserve, 10);
    run.secondary.reserve = Math.min(run.secondary.reserve, Math.round(run.secondary.maxReserve * 0.3));
    const a = safePos(game, p.x - 64, p.y - 86);
    const h = safePos(game, p.x + 64, p.y - 86);
    spawnPickupAt(game, 'ammo', a.x, a.y, 1, false, 999);
    spawnPickupAt(game, 'health', h.x, h.y, 1, false, 999);
    tut.beacon = { x: p.x, y: p.y - 86, active: false, label: '' };
  } else if (tut.step === 4) {
    run.charmProgress = 0;
    run.charmGoal = 3;
    run.charmLevel = 0;
    run.pendingUpgrades = 0;
    tut.flags.upgrade = false;
    for (let i = 0; i < 3; i++) {
      const pos = safePos(game, p.x - 60 + i * 60, p.y + 80 - (i === 1 ? 22 : 0));
      const pk = spawnPickupAt(game, 'charm_green', pos.x, pos.y, 1, false, 999);
      pk.vx = 0; pk.vy = 0;
    }
  } else if (tut.step === 5) {
    if (game.profile.coins < 90) game.profile.coins = 150;
    // Make sure the crate has something to restore.
    run.primary.reserve = Math.min(run.primary.reserve, 12);
    run.secondary.reserve = Math.min(run.secondary.reserve, 14);
    run.utility.charges = Math.min(run.utility.charges, Math.max(1, run.utility.maxCharges));
    tut.flags.shop = false;
    game.ui.toast('Open the Shop with B, then buy the Field Ammo Crate.', 'info', 'shop');
  } else if (tut.step === 6) {
    tut.dangerOverride = 0.05;
    game.difficulty.overrideFill = 0.05;
    game.difficulty.overrideLabel = 'BEGINNER';
    // A small live demonstration so the meter is clearly connected to real spawning.
    spawnTutorialWalker(game, p.x + 330, p.y + 10);
    spawnTutorialWalker(game, p.x + 360, p.y - 90);
  }
};

const finishStep = (game: Game) => {
  const tut = game.tutorial!;
  if (tut.finished) return;
  game.audio.play('upgrade_pick');
  if (tut.step >= TUTORIAL_TOTAL - 1) {
    tut.finished = true;
    game.finishTutorial();
    return;
  }
  tut.transition = 0.45;
};

export const onTutorialEnemyKilled = (game: Game, id: number) => {
  void game; void id;
};

export const onTutorialPickup = (game: Game, kind: string) => {
  const tut = game.tutorial;
  if (!tut) return;
  if (tut.step === 3) {
    if (kind === 'ammo') tut.flags.ammo = true;
    if (kind === 'health') tut.flags.health = true;
  }
  if (tut.step === 4 && kind.startsWith('charm')) tut.stepTime = Math.max(tut.stepTime, 0.2);
};

export const onTutorialUpgradeSelected = (game: Game) => {
  const tut = game.tutorial;
  if (!tut) return;
  tut.flags.upgrade = true;
  tut.transition = 0.35;
};

export const onTutorialPurchase = (game: Game, itemId: string) => {
  const tut = game.tutorial;
  if (!tut) return;
  if (tut.step === 5 && itemId === 'supply:ammo_crate') {
    tut.flags.shop = true;
    game.ui.toast('Objective complete. Close the shop to continue.', 'good', 'check');
  }
};

export const updateTutorial = (game: Game, dt: number) => {
  const tut = game.tutorial;
  const run = game.run;
  if (!tut || !run || tut.finished) return;
  const p = game.player;
  if (tut.transition > 0 && game.state === 'playing') {
    tut.transition -= dt;
    if (tut.transition <= 0) startTutorialStep(game, tut.step + 1);
    return;
  }
  tut.stepTime += dt;
  const step = tut.step;
  if (step === 0) {
    if (tut.stepTime > 0.2 && dist(p.x, p.y, tut.beacon.x, tut.beacon.y) < 46) finishStep(game);
  } else if (step === 1) {
    const alive = game.enemies.some((e) => tut.spawnedIds.includes(e.id) && !e.dead);
    if (!alive && tut.stepTime > 0.8) finishStep(game);
  } else if (step === 2) {
    if (run.primary.reloading || run.secondary.reloading) tut.flags.sawReload = true;
    if (tut.flags.sawReload && !run.primary.reloading && !run.secondary.reloading && tut.stepTime > 0.6) finishStep(game);
    // If the player bypasses the reload and empties the magazine, the auto-reload still teaches it.
    if (run.primary.reserve <= 0) run.primary.reserve = Math.min(20, run.primary.maxReserve);
  } else if (step === 3) {
    if (tut.flags.ammo && tut.flags.health) finishStep(game);
  } else if (step === 4) {
    // Upgrade selection pauses the game and is handled by the upgrade UI.
    if (tut.flags.upgrade) finishStep(game);
  } else if (step === 5) {
    if (tut.flags.shop && game.state === 'playing') finishStep(game);
  } else if (step === 6) {
    const t = tut.stepTime;
    const fill = clamp(0.05 + t * 0.04, 0.05, 0.42);
    game.difficulty.overrideFill = fill;
    game.difficulty.overrideLabel = t > 4.2 ? 'CAUTION' : 'BEGINNER';
    if (t > 6.2) finishStep(game);
  }
};

export const tutorialStepTitle = () => TXT.map((t) => t.title);
export const tutorialStepCount = () => TXT.length;
export const randomTutorialFlavor = () => rand(0, 1);
