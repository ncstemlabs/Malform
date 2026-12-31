import type { Profile } from '../core/storage';

/** Daily login rewards and rotating daily contracts that give players a reason to come back. */
export type ContractId = 'kills' | 'time' | 'coins' | 'charms' | 'heads' | 'bosses';

export interface DailyContract {
  id: ContractId;
  goal: number;
  progress: number;
  claimed: boolean;
  reward: number;
}

export const CONTRACT_META: Record<ContractId, { label: string; unit: string; icon: string; title: string }> = {
  kills: { title: 'EXTERMINATOR', label: 'Eliminate infected', unit: 'kills', icon: 'skull' },
  time: { title: 'ENDURANCE', label: 'Survive time in runs', unit: 'seconds', icon: 'clock' },
  coins: { title: 'PAYDAY', label: 'Earn coins in runs', unit: 'coins', icon: 'coin' },
  charms: { title: 'CHARM RUN', label: 'Collect charm points', unit: 'charms', icon: 'charm' },
  heads: { title: 'HEAD COUNT', label: 'Find zombie heads', unit: 'heads', icon: 'head' },
  bosses: { title: 'GIANT SLAYER', label: 'Defeat bosses', unit: 'bosses', icon: 'crown' },
};

/** Seven-day streak table. Day 8 and later keep the top reward. */
export const DAILY_REWARDS = [150, 250, 350, 500, 700, 900, 1200];

export const localDateKey = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const previousDateKey = (): string => localDateKey(new Date(Date.now() - 86400000));
export const todayKey = (): string => localDateKey();

/** Reward for the Nth day of a login streak (1-based). */
export const dailyRewardFor = (streakDay: number): number =>
  DAILY_REWARDS[Math.min(DAILY_REWARDS.length - 1, Math.max(0, streakDay - 1))];

export const dailyAvailable = (profile: Profile): boolean => profile.dailyLastClaim !== todayKey();
/** Streak value the next claim will produce (resets to 1 if the last claim was not yesterday). */
export const nextStreakDay = (profile: Profile): number => {
  if (profile.dailyLastClaim === previousDateKey()) return Math.max(0, profile.dailyStreak) + 1;
  return 1;
};

const hashDay = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const mulberry = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Deterministic set of three contracts for a calendar day. */
export const generateContracts = (dateKey: string): DailyContract[] => {
  const h = hashDay(dateKey);
  const pool: { id: ContractId; goal: number; reward: number }[] = [
    { id: 'kills', goal: 80 + (h % 4) * 30, reward: 220 + (h % 3) * 40 },
    { id: 'time', goal: 120 + ((h >>> 3) % 4) * 45, reward: 180 + ((h >>> 5) % 3) * 30 },
    { id: 'coins', goal: 220 + ((h >>> 7) % 4) * 80, reward: 200 },
    { id: 'charms', goal: 24 + ((h >>> 9) % 4) * 8, reward: 180 },
    { id: 'heads', goal: 2 + ((h >>> 11) % 3), reward: 220 },
    { id: 'bosses', goal: 1 + ((h >>> 13) % 2), reward: 260 },
  ];
  const rng = mulberry(h || 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3).map((c) => ({ ...c, progress: 0, claimed: false }));
};

/** Regenerates the contract board when the calendar day changes. Returns true when the profile changed. */
export const ensureDaily = (profile: Profile): boolean => {
  const today = todayKey();
  if (profile.contractDay === today && Array.isArray(profile.contracts) && profile.contracts.length > 0) return false;
  profile.contractDay = today;
  profile.contracts = generateContracts(today);
  return true;
};

/** Adds run results to today's contracts. Returns the number of contracts that became ready to claim. */
export const advanceContracts = (profile: Profile, inc: Partial<Record<ContractId, number>>): number => {
  ensureDaily(profile);
  let newlyDone = 0;
  for (const c of profile.contracts) {
    if (c.claimed) continue;
    const wasDone = c.progress >= c.goal;
    const add = inc[c.id] ?? 0;
    if (add > 0) c.progress = Math.min(c.goal, c.progress + add);
    if (!wasDone && c.progress >= c.goal) newlyDone++;
  }
  return newlyDone;
};
