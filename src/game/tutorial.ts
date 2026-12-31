import { clamp, dist, rand } from '../core/utils';
import { spawnEnemy } from './enemies';
import { spawnPickupAt } from './pickups';
import { switchGun } from './combat';
import type { Enemy } from './entities';
import type { Game } from './Game';

export type TutorialStepId = 'controls' | 'bestiary' | 'powerups' | 'economy' | 'research' | 'tour' | 'move' | 'fire' | 'shop' | 'reload' | 'supplies' | 'charms' | 'danger';

/** New survivors visit the shop and buy the Starter Pistol. Returning survivors skip that step. */
const NEW_PLAN: TutorialStepId[] = ['controls', 'bestiary', 'powerups', 'economy', 'research', 'tour', 'move', 'fire', 'shop', 'reload', 'supplies', 'charms', 'danger'];
const RETURNING_PLAN: TutorialStepId[] = ['controls', 'bestiary', 'powerups', 'economy', 'research', 'tour', 'move', 'fire', 'reload', 'supplies', 'charms', 'danger'];

/** Training price of the Starter Pistol (1.3.2 inflated). The three training walkers drop exactly this many coins. */
export const TUTORIAL_STARTER_COST = 450;
const TUTORIAL_COIN_VALUES = [50, 50, 50];

export interface TutorialState {
  step: number;
  stepTime: number;
  transition: number;
  /** Ordered steps for this tutorial run. Depends on whether the survivor has played a normal run. */
  plan: TutorialStepId[];
  beacon: { x: number; y: number; active: boolean; label: string };
  flags: {
    sawReload: boolean;
    ammo: boolean;
    health: boolean;
    shop: boolean;
    upgrade: boolean;
  };
  spawnedIds: number[];
  coinsDropped: number;
  coinsCollected: number;
  /** Total coin value collected during the fire step. Unspent training coins are clawed back when training ends. */
  coinsValue: number;
  dangerOverride: number | null;
  finished: boolean;
}

export const createTutorialState = (returning = false): TutorialState => ({
  step: 0,
  stepTime: 0,
  transition: 0,
  plan: returning ? RETURNING_PLAN : NEW_PLAN,
  beacon: { x: 0, y: 0, active: false, label: '' },
  flags: { sawReload: false, ammo: false, health: false, shop: false, upgrade: false },
  spawnedIds: [],
  coinsDropped: 0,
  coinsCollected: 0,
  coinsValue: 0,
  dangerOverride: null,
  finished: false,
});

export const tutorialStepId = (game: Game): TutorialStepId | null => {
  const tut = game.tutorial;
  if (!tut) return null;
  return tut.plan[tut.step] ?? null;
};

/** True only during the mandatory training-shop step, before the Starter Pistol is bought. */
export const isTrainingShopStep = (game: Game): boolean => {
  const tut = game.tutorial;
  return !!tut && !!game.run && game.run.mode === 'tutorial' && tutorialStepId(game) === 'shop' && !tut.flags.shop;
};

/** Training coins are a loan for the Starter Pistol. Remove any that were not spent on it so training cannot farm coins. */
export const clawbackTutorialCoins = (game: Game): void => {
  const tut = game.tutorial;
  if (!tut || tut.coinsValue <= 0) return;
  const spent = tut.flags.shop ? TUTORIAL_STARTER_COST : 0;
  const owed = Math.max(0, tut.coinsValue - spent);
  if (owed > 0) {
    const before = game.profile.coins;
    game.profile.coins = Math.max(0, before - owed);
    if (game.profile.coins !== before) game.markDirty();
  }
  tut.coinsValue = 0;
};

const TXT: Record<TutorialStepId, { title: string; text: string; hint: string; hintTouch?: string }> = {
  controls: {
    title: 'CONTROLS & KEYBINDS',
    text: 'Your device controls are listed on screen. Read them, then continue to the infected bestiary.',
    hint: 'PRESS ENTER OR CLICK CONTINUE',
    hintTouch: 'TAP CONTINUE',
  },
  bestiary: {
    title: 'INFECTED BESTIARY',
    text: 'Every infected type is listed on screen with its real in-game look, behavior, special ability and base stats.',
    hint: 'PRESS ENTER OR CLICK CONTINUE',
    hintTouch: 'TAP CONTINUE',
  },
  powerups: {
    title: 'POWERUPS & DROPS',
    text: 'Coins, ammo boxes, medkits, charms and zombie heads drop from infected. Read each one, then continue to the HUD tour.',
    hint: 'PRESS ENTER OR CLICK CONTINUE',
    hintTouch: 'TAP CONTINUE',
  },
  economy: {
    title: 'SHOP, RARITY & LOADOUT',
    text: 'Coins, zombie heads, the shop, weapon rarity, locked weapons, loadout, ultimates, global upgrades, training, supplies, relics, revives and charms are explained on screen.',
    hint: 'PRESS ENTER OR CLICK CONTINUE',
    hintTouch: 'TAP CONTINUE',
  },
  research: {
    title: 'RESEARCH SCIENTIST',
    text: 'Doctor Voss turns coins and zombie heads into weapon phases. Phases make owned weapons stronger and unlock locked weapons. Read the chart, then continue.',
    hint: 'PRESS ENTER OR CLICK CONTINUE',
    hintTouch: 'TAP CONTINUE',
  },
  tour: {
    title: 'HUD TOUR',
    text: 'Each part of your HUD is highlighted in turn. Read the callout, then press Continue.',
    hint: 'CLICK CONTINUE OR PRESS ENTER',
    hintTouch: 'TAP CONTINUE',
  },
  move: {
    title: 'MOVE',
    text: 'Use {moveKeys}, the arrow keys or the left stick to move. Reach the glowing beacon.',
    hint: '{moveKeys}  /  ARROWS',
    hintTouch: 'LEFT STICK  =  MOVE',
  },
  fire: {
    title: 'NOOB PISTOL',
    text: 'Your training Noob Pistol is weak. Kill the three infected, then walk over the coins they drop.',
    hint: 'AUTO-FIRE  ·  WALK OVER COINS',
    hintTouch: 'LEFT STICK  =  WALK OVER COINS',
  },
  shop: {
    title: 'THE SHOP',
    text: 'Coins buy weapons, ultimates, training and permanent global upgrades. Buy the Starter Pistol to retire the Noob Pistol. You cannot leave the shop until you buy it.',
    hint: `BUY: STARTER PISTOL (${TUTORIAL_STARTER_COST})`,
    hintTouch: 'TAP: BUY STARTER PISTOL',
  },
  reload: {
    title: 'RELOAD',
    text: 'When a magazine runs dry you must reload. Watch the ring around you, then press {reload} or tap RELOAD to top up early.',
    hint: '{reload}  =  RELOAD',
    hintTouch: 'TAP THE RELOAD BUTTON',
  },
  supplies: {
    title: 'SUPPLIES',
    text: 'Walk over supplies to pick them up. Ammo boxes refill both guns and can overflow the reserve. Medkits restore health, but never above your maximum. Melee weapons use swings, not ammo.',
    hint: 'WALK OVER AMMO  +  MEDKIT',
  },
  charms: {
    title: 'CHARMS & UPGRADES',
    text: 'Charms fill the progression bar. When it is full the game pauses and you choose one of three upgrades. Charms also charge your ultimate. Collect the three charms.',
    hint: 'GREEN CHARM = 1  ·  RED = 2  ·  GOLD = 4',
  },
  danger: {
    title: 'DANGER LEVEL',
    text: 'The city grows more dangerous the longer you survive. The meter rises from BEGINNER to NIGHTMARE, which caps at 99%. After 20:00 and 650 kills the cap breaks into MAXIMUM 100%: boss packs, Elite Hunters and Sentry Turrets spawn.',
    hint: 'NIGHTMARE CAPS AT 99%  ·  MAXIMUM AT 100%',
  },
};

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
  tut.step = clamp(step, 0, tut.plan.length - 1);
  tut.stepTime = 0;
  tut.transition = 0;
  tut.beacon.active = false;
  const p = game.player;
  const id = tut.plan[tut.step];
  const info = TXT[id];
  game.ui.showTutorial({ step: tut.step, total: tut.plan.length, title: info.title, text: info.text, hint: info.hint, hintTouch: info.hintTouch });

  if (id === 'controls' || id === 'bestiary' || id === 'powerups' || id === 'economy' || id === 'research') {
    // Device-tailored briefing screen: pause gameplay under the overlay until the survivor continues.
    game.state = 'briefing';
    game.ui.hideTutorial();
    game.ui.showTutorialBriefing(id, tut.step, tut.plan.length);
    return;
  }
  if (id === 'tour') {
    // Guided HUD tour: the tutorial panel is replaced by spotlight callouts, one per HUD area.
    game.state = 'playing';
    game.ui.hideTutorial();
    tut.dangerOverride = 0.03;
    game.difficulty.overrideFill = 0.03;
    game.difficulty.overrideLabel = 'BEGINNER';
    if (!game.ui.showTutorialTour(tut.step, tut.plan.length)) finishStep(game);
    return;
  }
  if (id === 'move') {
    const b = safePos(game, p.x + 220, p.y);
    tut.beacon = { x: b.x, y: b.y, active: true, label: 'MOVE HERE' };
    tut.dangerOverride = 0.03;
    game.difficulty.overrideFill = 0.03;
    game.difficulty.overrideLabel = 'BEGINNER';
  } else if (id === 'fire') {
    game.addFloat(p.x, p.y - 48, 'INFECTED INBOUND', '#ffb56b', 14);
    const baseX = p.x + 255;
    spawnTutorialWalker(game, baseX + 20, p.y + 30);
    spawnTutorialWalker(game, baseX + 70, p.y - 46);
    spawnTutorialWalker(game, baseX + 10, p.y + 108);
    tut.coinsDropped = 0;
    tut.coinsCollected = 0;
    tut.coinsValue = 0;
  } else if (id === 'shop') {
    tut.flags.shop = false;
    // Guarantee the price even if the survivor missed a coin, so the training shop never traps them.
    if (game.profile.coins < TUTORIAL_STARTER_COST) game.profile.coins = TUTORIAL_STARTER_COST;
    game.ui.toast('Training shop: buy the Starter Pistol to continue.', 'info', 'shop');
    game.openShopInRun();
  } else if (id === 'reload') {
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
  } else if (id === 'supplies') {
    run.health = Math.min(run.health, Math.round(run.maxHealth * 0.65));
    run.primary.reserve = Math.min(run.primary.reserve, 10);
    run.secondary.reserve = Math.min(run.secondary.reserve, Math.round(run.secondary.maxReserve * 0.3));
    const a = safePos(game, p.x - 64, p.y - 86);
    const h = safePos(game, p.x + 64, p.y - 86);
    spawnPickupAt(game, 'ammo', a.x, a.y, 1, false, 999);
    spawnPickupAt(game, 'health', h.x, h.y, 1, false, 999);
    tut.beacon = { x: p.x, y: p.y - 86, active: false, label: '' };
  } else if (id === 'charms') {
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
  } else if (id === 'danger') {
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
  if (tut.step >= tut.plan.length - 1) {
    tut.finished = true;
    game.finishTutorial();
    return;
  }
  tut.transition = 0.45;
};

/** Called when the last HUD tour callout is done; transitions to the next tutorial step. */
export const finishTourStep = (game: Game) => finishStep(game);

export const onTutorialEnemyKilled = (game: Game, e: Enemy) => {
  const tut = game.tutorial;
  if (!tut || tutorialStepId(game) !== 'fire') return;
  // Each training walker drops part of the Starter Pistol price as coin pickups to walk over.
  TUTORIAL_COIN_VALUES.forEach((val, i) => {
    const pk = spawnPickupAt(game, 'coin', e.x + (i - 1) * 14, e.y + 6, val, true, 999);
    pk.vx = (i - 1) * 45 + rand(-18, 18);
    pk.vy = rand(20, 70);
    tut.coinsDropped++;
  });
};

export const onTutorialPickup = (game: Game, kind: string, value = 0) => {
  const tut = game.tutorial;
  if (!tut) return;
  const id = tutorialStepId(game);
  if (id === 'fire' && kind === 'coin') {
    tut.coinsCollected++;
    tut.coinsValue += value;
  }
  if (id === 'supplies') {
    if (kind === 'ammo') tut.flags.ammo = true;
    if (kind === 'health') tut.flags.health = true;
  }
  if (id === 'charms' && kind.startsWith('charm')) tut.stepTime = Math.max(tut.stepTime, 0.2);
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
  if (tutorialStepId(game) === 'shop' && itemId === 'weapon:starter_pistol') {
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
  const id = tutorialStepId(game);
  if (id === 'move') {
    if (tut.stepTime > 0.2 && dist(p.x, p.y, tut.beacon.x, tut.beacon.y) < 46) finishStep(game);
  } else if (id === 'fire') {
    const alive = game.enemies.some((e) => tut.spawnedIds.includes(e.id) && !e.dead);
    const allCoins = tut.coinsDropped > 0 && tut.coinsCollected >= tut.coinsDropped;
    if (!alive && allCoins && tut.stepTime > 0.6) finishStep(game);
    // Safety net: never lock the tutorial if a coin is somehow missed.
    else if (!alive && tut.stepTime > 25) finishStep(game);
  } else if (id === 'shop') {
    if (tut.flags.shop && game.state === 'playing') finishStep(game);
  } else if (id === 'reload') {
    if (run.primary.reloading || run.secondary.reloading) tut.flags.sawReload = true;
    if (tut.flags.sawReload && !run.primary.reloading && !run.secondary.reloading && tut.stepTime > 0.6) finishStep(game);
    // If the player bypasses the reload and empties the magazine, the auto-reload still teaches it.
    if (run.primary.reserve <= 0) run.primary.reserve = Math.min(20, run.primary.maxReserve);
  } else if (id === 'supplies') {
    if (tut.flags.ammo && tut.flags.health) finishStep(game);
  } else if (id === 'charms') {
    // Upgrade selection pauses the game and is handled by the upgrade UI.
    if (tut.flags.upgrade) finishStep(game);
  } else if (id === 'danger') {
    const t = tut.stepTime;
    const fill = clamp(0.05 + t * 0.04, 0.05, 0.42);
    game.difficulty.overrideFill = fill;
    game.difficulty.overrideLabel = t > 4.2 ? 'CAUTION' : 'BEGINNER';
    if (t > 6.2) finishStep(game);
  }
};

