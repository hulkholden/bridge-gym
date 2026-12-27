import type {
  BiddingSystem,
  Difficulty,
  MatchFormat,
} from '../bridge/types';
import { DEFAULT_TABLE_BOTS } from '../data/bots';

const SETTINGS_KEY = 'bridge-gym:settings:v1';
const STATS_KEY = 'bridge-gym:stats:v1';
const MAX_RECENT_HANDS = 20;

export type GameSpeed = 'relaxed' | 'normal' | 'brisk';

export interface GameSettings {
  partnerId: string;
  westId: string;
  eastId: string;
  matchFormat: MatchFormat;
  difficulty: Difficulty;
  biddingSystem: BiddingSystem;
  gameSpeed: GameSpeed;
  humanAlwaysDeclares: boolean;
  showBidTooltips: boolean;
  showHints: boolean;
  allowUndo: boolean;
  autoPlaySingleton: boolean;
  twoTapMobile: boolean;
  fourColorDeck: boolean;
  jumboCards: boolean;
  quietBanter: boolean;
  muted: boolean;
  favourableHands: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  partnerId: DEFAULT_TABLE_BOTS.N,
  westId: DEFAULT_TABLE_BOTS.W,
  eastId: DEFAULT_TABLE_BOTS.E,
  matchFormat: 'chicago',
  difficulty: 'club',
  biddingSystem: 'acol',
  gameSpeed: 'relaxed',
  humanAlwaysDeclares: true,
  showBidTooltips: true,
  showHints: true,
  allowUndo: true,
  autoPlaySingleton: true,
  twoTapMobile: true,
  fourColorDeck: false,
  jumboCards: false,
  quietBanter: false,
  muted: false,
  favourableHands: false,
};

export interface BotRecord {
  handsAsPartner: number;
  winsAsPartner: number;
  handsAgainst: number;
  winsAgainst: number;
}

export interface RecentHandRecord {
  readonly timestamp: number;
  readonly contract: string;
  readonly declarerSide: 'NS' | 'EW';
  readonly tricksWon: number;
  readonly tricksNeeded: number;
  readonly made: boolean;
  readonly pointsNS: number;
  readonly pointsEW: number;
  readonly partnerId: string;
  readonly format: MatchFormat;
}

export interface BridgeStats {
  handsPlayed: number;
  passedOutHands: number;
  matchesPlayed: number;
  matchesWon: number;
  declarerHands: number;
  declarerMade: number;
  defenseHands: number;
  defenseSets: number;
  currentWinStreak: number;
  bestWinStreak: number;
  bestHandScoreNS: number;
  bestMatchScoreNS: number;
  slamsMade: number;
  grandSlamsMade: number;
  doubledMade: number;
  byBot: Record<string, BotRecord>;
  recentHands: RecentHandRecord[];
}

export function createEmptyStats(): BridgeStats {
  return {
    handsPlayed: 0,
    passedOutHands: 0,
    matchesPlayed: 0,
    matchesWon: 0,
    declarerHands: 0,
    declarerMade: 0,
    defenseHands: 0,
    defenseSets: 0,
    currentWinStreak: 0,
    bestWinStreak: 0,
    bestHandScoreNS: 0,
    bestMatchScoreNS: 0,
    slamsMade: 0,
    grandSlamsMade: 0,
    doubledMade: 0,
    byBot: {},
    recentHands: [],
  };
}

function safeGetStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

export function loadSettings(): GameSettings {
  const storage = safeGetStorage();
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  const storage = safeGetStorage();
  if (!storage) return;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

export function loadStats(): BridgeStats {
  const storage = safeGetStorage();
  if (!storage) return createEmptyStats();
  try {
    const raw = storage.getItem(STATS_KEY);
    if (!raw) return createEmptyStats();
    const parsed = JSON.parse(raw) as Partial<BridgeStats>;
    return {
      ...createEmptyStats(),
      ...parsed,
      byBot: parsed.byBot ?? {},
      recentHands: Array.isArray(parsed.recentHands) ? parsed.recentHands : [],
    };
  } catch {
    return createEmptyStats();
  }
}

export function saveStats(stats: BridgeStats): void {
  const storage = safeGetStorage();
  if (!storage) return;
  try {
    storage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore quota errors
  }
}

export function resetStats(): BridgeStats {
  const empty = createEmptyStats();
  saveStats(empty);
  return empty;
}

function ensureBotRecord(stats: BridgeStats, botId: string): BotRecord {
  if (!stats.byBot[botId]) {
    stats.byBot[botId] = {
      handsAsPartner: 0,
      winsAsPartner: 0,
      handsAgainst: 0,
      winsAgainst: 0,
    };
  }
  return stats.byBot[botId]!;
}

export interface RecordHandInput {
  contract: string;
  declarerSide: 'NS' | 'EW';
  tricksWon: number;
  tricksNeeded: number;
  made: boolean;
  pointsNS: number;
  pointsEW: number;
  isSlam: boolean;
  isGrandSlam: boolean;
  doubled: 0 | 1 | 2;
  partnerId: string;
  westId: string;
  eastId: string;
  format: MatchFormat;
}

export function recordHandResult(stats: BridgeStats, input: RecordHandInput): BridgeStats {
  stats.handsPlayed++;
  const nsWonHand = input.pointsNS > input.pointsEW;

  if (input.declarerSide === 'NS') {
    stats.declarerHands++;
    if (input.made) {
      stats.declarerMade++;
      if (input.isSlam) stats.slamsMade++;
      if (input.isGrandSlam) stats.grandSlamsMade++;
      if (input.doubled > 0) stats.doubledMade++;
    }
  } else {
    stats.defenseHands++;
    if (!input.made) {
      stats.defenseSets++;
    }
  }

  if (nsWonHand) {
    stats.currentWinStreak++;
    if (stats.currentWinStreak > stats.bestWinStreak) {
      stats.bestWinStreak = stats.currentWinStreak;
    }
  } else {
    stats.currentWinStreak = 0;
  }

  if (input.pointsNS > stats.bestHandScoreNS) {
    stats.bestHandScoreNS = input.pointsNS;
  }

  const pRec = ensureBotRecord(stats, input.partnerId);
  pRec.handsAsPartner++;
  if (nsWonHand) pRec.winsAsPartner++;

  const oppIds = input.westId === input.eastId ? [input.westId] : [input.westId, input.eastId];
  for (const oid of oppIds) {
    const oRec = ensureBotRecord(stats, oid);
    oRec.handsAgainst++;
    if (nsWonHand) oRec.winsAgainst++;
  }

  stats.recentHands.unshift({
    timestamp: Date.now(),
    contract: input.contract,
    declarerSide: input.declarerSide,
    tricksWon: input.tricksWon,
    tricksNeeded: input.tricksNeeded,
    made: input.made,
    pointsNS: input.pointsNS,
    pointsEW: input.pointsEW,
    partnerId: input.partnerId,
    format: input.format,
  });
  if (stats.recentHands.length > MAX_RECENT_HANDS) {
    stats.recentHands.length = MAX_RECENT_HANDS;
  }

  saveStats(stats);
  return stats;
}

export function recordPassedOut(stats: BridgeStats): BridgeStats {
  stats.passedOutHands++;
  saveStats(stats);
  return stats;
}

export function recordMatchResult(
  stats: BridgeStats,
  scoreNS: number,
  scoreEW: number,
): BridgeStats {
  stats.matchesPlayed++;
  if (scoreNS > scoreEW) stats.matchesWon++;
  if (scoreNS > stats.bestMatchScoreNS) stats.bestMatchScoreNS = scoreNS;
  saveStats(stats);
  return stats;
}
