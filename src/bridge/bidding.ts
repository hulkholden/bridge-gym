import { evaluateHand } from './cards';
import { getLastContractBid, isCallLegal } from './rules';
import {
  partnerOf,
  seatSide,
  strainName,
  type AuctionEntry,
  type BidLevel,
  type BiddingSystem,
  type Call,
  type Card,
  type Difficulty,
  type Seat,
  type Strain,
  type Suit,
} from './types';
import type { BotProfile } from '../data/bots';

const PASS: Call = { type: 'pass' };
const DOUBLE: Call = { type: 'double' };

function makeBid(level: BidLevel, strain: Strain): Call {
  return { type: 'bid', level, strain };
}

function getSystemParams(system: BiddingSystem) {
  if (system === 'acol') {
    return {
      ntMin: 12,
      ntMax: 14,
      majorMinLen: 4,
      openMinPts: 12,
      strong2C: 22,
      label: 'Acol',
    };
  }
  return {
    ntMin: 15,
    ntMax: 17,
    majorMinLen: 5,
    openMinPts: 12,
    strong2C: 22,
    label: 'Standard American (SAYC)',
  };
}

function findFirstBidBySeat(auction: readonly AuctionEntry[], seat: Seat): AuctionEntry | null {
  for (const e of auction) {
    if (e.seat === seat && e.call.type === 'bid') return e;
  }
  return null;
}

function findLastBidBySide(auction: readonly AuctionEntry[], seat: Seat): AuctionEntry | null {
  const side = seatSide(seat);
  for (let i = auction.length - 1; i >= 0; i--) {
    const e = auction[i]!;
    if (seatSide(e.seat) === side && e.call.type === 'bid') return e;
  }
  return null;
}

function findOpeningBid(auction: readonly AuctionEntry[]): AuctionEntry | null {
  for (const e of auction) {
    if (e.call.type === 'bid') return e;
  }
  return null;
}

function hasAnyContractBid(auction: readonly AuctionEntry[]): boolean {
  return auction.some((e) => e.call.type === 'bid');
}

function bestSuitForOpening(hand: readonly Card[], system: BiddingSystem): Suit {
  const ev = evaluateHand(hand);
  const { suitLengths, suitHcp } = ev;

  if (system === 'sayc') {
    // 5-card majors first
    const s = suitLengths.S;
    const h = suitLengths.H;
    if (s >= 5 || h >= 5) {
      if (s > h) return 'S';
      if (h > s) return 'H';
      return 'S';
    }
    // Better minor (longer minor; 3-3 -> C, 4-4 -> D)
    if (suitLengths.D > suitLengths.C) return 'D';
    if (suitLengths.C > suitLengths.D) return 'C';
    return suitLengths.D >= 4 ? 'D' : 'C';
  }

  // Acol: longest suit; with 4-4 majors open 1H, with 4-4 minors open 1D
  const suits: Suit[] = ['S', 'H', 'D', 'C'];
  let best: Suit = 'C';
  let bestLen = -1;
  for (const suit of suits) {
    const len = suitLengths[suit];
    if (len > bestLen) {
      bestLen = len;
      best = suit;
    } else if (len === bestLen) {
      // Acol 4-card tie-breakers: 4H+4S -> 1H; 4D+4C -> 1D; else higher HCP suit
      if (len === 4 && ((best === 'S' && suit === 'H') || (best === 'H' && suit === 'S'))) {
        best = 'H';
      } else if (len === 4 && ((best === 'D' && suit === 'C') || (best === 'C' && suit === 'D'))) {
        best = 'D';
      } else if (suitHcp[suit] > suitHcp[best]) {
        best = suit;
      }
    }
  }
  return best;
}

/**
 * Generates a warm, plain-English tooltip explaining what any Bridge call means
 * in the current auction context — both for completed bids and live bid-box hover.
 */
export function explainCall(
  auction: readonly AuctionEntry[],
  seat: Seat,
  call: Call,
  system: BiddingSystem,
): string {
  const params = getSystemParams(system);
  const partner = partnerOf(seat);
  const opening = findOpeningBid(auction);
  const lastContract = getLastContractBid(auction);

  if (call.type === 'pass') {
    if (!opening) return 'Less than opening strength (under ~12 points).';
    if (lastContract && seatSide(lastContract.seat) === seatSide(seat)) {
      return 'Happy to play right here — no need to bid higher.';
    }
    return 'Not enough strength or fit to enter the auction here.';
  }

  if (call.type === 'double') {
    const partnerBid = findFirstBidBySeat(auction, partner);
    if (lastContract && lastContract.level <= 2 && !partnerBid) {
      return 'Takeout Double: 12+ pts with support for the unbid suits — asking partner to bid.';
    }
    return 'Penalty Double: confident we can defeat their contract for extra points!';
  }

  if (call.type === 'redouble') {
    return 'Redouble: very strong hand — confident we will make this contract for huge points!';
  }

  const { level, strain } = call;
  const sName = strainName(strain);

  // Opening bid (first contract bid of the auction)
  if (!opening) {
    if (level === 1 && strain === 'NT') {
      return `Opening 1NT (${params.label}): ${params.ntMin}–${params.ntMax} HCP, balanced hand.`;
    }
    if (level === 2 && strain === 'NT') {
      return 'Strong balanced hand: 20–22 HCP.';
    }
    if (level === 2 && strain === 'C') {
      return 'Strong artificial opening: 22+ pts — game forcing!';
    }
    if (level === 2 && strain !== 'NT') {
      return `Weak Two in ${sName}: 6–10 pts with a good 6-card ${sName} suit (preemptive).`;
    }
    if (level === 3 && strain !== 'NT') {
      return `Preemptive 3 ${sName}: weak hand with a 7+ card ${sName} suit to crowd the opponents.`;
    }
    if (level === 1 && (strain === 'H' || strain === 'S')) {
      return `Opening 1 ${sName} (${params.label}): 12+ pts with ${params.majorMinLen}+ ${sName}.`;
    }
    if (level === 1) {
      return `Opening 1 ${sName}: 12+ pts, typically 3–4+ ${sName}.`;
    }
    return `High-level opening in ${sName}: long suit or powerful hand aiming straight for game.`;
  }

  // Partner opened, and this is our response
  const partnerOpen = opening.seat === partner;
  const myPriorBid = findFirstBidBySeat(auction, seat);

  if (partnerOpen && !myPriorBid && opening.call.type === 'bid') {
    const openStrain = opening.call.strain;
    if (openStrain === 'NT') {
      if (strain === 'C' && level === 2) {
        return 'Stayman inquiry: 8+ pts, asking partner if they hold a 4-card Heart or Spade suit.';
      }
      if (strain === 'NT' && level === 2) {
        return 'Invitational 2NT: balanced hand inviting partner to bid 3NT with a maximum.';
      }
      if (strain === 'NT' && level === 3) {
        return 'Game bid in 3NT: enough combined strength for 9 tricks in No Trump.';
      }
      if (level === 2) {
        return `Sign-off in 2 ${sName}: weaker hand with a 5+ card ${sName} suit.`;
      }
      if (level === 4 && (strain === 'H' || strain === 'S')) {
        return `Game bid in 4 ${sName}: 6+ card major suit and game-going points.`;
      }
    }

    if (strain === openStrain && strain !== 'NT') {
      if (level === 2) return `Simple Raise: 6–9 pts with 3–4+ ${sName} supporting partner.`;
      if (level === 3) return `Limit Raise: 10–12 pts with 4+ ${sName}, inviting partner to game.`;
      if (level === 4 && (strain === 'H' || strain === 'S')) {
        return `Game Raise in ${sName}: 13+ pts (or great shape) with ${sName} fit — 10 tricks!`;
      }
    }

    if (strain === 'NT') {
      if (level === 1) return '6–9 pts, no fit for partner’s suit and no 4-card suit to bid at the 1-level.';
      if (level === 2) return '10–12 pts, balanced hand with stoppers — inviting 3NT.';
      if (level === 3) return '13–15 pts, balanced hand — bidding 3NT game!';
    }

    if (level === 1) {
      return `New suit at the 1-level: 6+ pts and 4+ ${sName} (forcing for one round).`;
    }
    if (level === 2) {
      return `New suit at the 2-level: 10+ pts with a good 4–5+ card ${sName} suit.`;
    }
  }

  // Competitive overcall against opponents' opening
  if (seatSide(opening.seat) !== seatSide(seat) && !myPriorBid) {
    if (strain === 'NT' && level === 1) {
      return '1NT Overcall: 15–18 pts, balanced with a stopper in their suit.';
    }
    return `Overcall in ${sName}: 8–16 pts with a solid 5+ card ${sName} suit, competing for the contract.`;
  }

  // Slam & high-level bids
  if (level === 6) return `Small Slam in ${sName}! Promising 12 of 13 tricks (huge bonus!).`;
  if (level === 7) return `Grand Slam in ${sName}! Promising all 13 tricks!`;
  if (level === 4 && (strain === 'H' || strain === 'S')) {
    return `Major-suit game in 4 ${sName} (10 tricks needed for game bonus).`;
  }
  if (level === 3 && strain === 'NT') {
    return '3 No Trump game (9 tricks needed for game bonus).';
  }
  if (level === 5 && (strain === 'C' || strain === 'D')) {
    return `Minor-suit game in 5 ${sName} (11 tricks needed for game bonus).`;
  }

  return `Competitive/rebid ${level} ${sName}: showing extra length or strength in ${sName}.`;
}

function tryLegal(auction: readonly AuctionEntry[], seat: Seat, call: Call): Call | null {
  return isCallLegal(auction, seat, call) ? call : null;
}

/**
 * Estimates partner's minimum promised points from their bids so far.
 */
function estimatePartnerMinPoints(
  auction: readonly AuctionEntry[],
  partner: Seat,
  system: BiddingSystem,
): { minPts: number; promisedStrain: Strain | null } {
  const params = getSystemParams(system);
  let minPts = 0;
  let promisedStrain: Strain | null = null;

  const opening = findOpeningBid(auction);
  for (const e of auction) {
    if (e.seat !== partner || e.call.type !== 'bid') continue;
    promisedStrain = e.call.strain;
    const isOpening = opening === e;
    if (isOpening) {
      if (e.call.level === 1 && e.call.strain === 'NT') minPts = Math.max(minPts, params.ntMin);
      else if (e.call.level === 2 && e.call.strain === 'NT') minPts = Math.max(minPts, 20);
      else if (e.call.level === 2 && e.call.strain === 'C') minPts = Math.max(minPts, 22);
      else if (e.call.level === 2) minPts = Math.max(minPts, 6);
      else if (e.call.level === 3) minPts = Math.max(minPts, 6);
      else minPts = Math.max(minPts, 12);
    } else {
      if (e.call.level === 1) minPts = Math.max(minPts, 6);
      else if (e.call.level === 2) minPts = Math.max(minPts, 9);
      else if (e.call.level === 3) minPts = Math.max(minPts, 11);
      else minPts = Math.max(minPts, 13);
    }
  }
  return { minPts, promisedStrain };
}

export function chooseBotCall(
  hand: readonly Card[],
  auction: readonly AuctionEntry[],
  seat: Seat,
  system: BiddingSystem,
  bot: BotProfile,
  difficulty: Difficulty,
): Call {
  const ev = evaluateHand(hand);
  const params = getSystemParams(system);
  const partner = partnerOf(seat);
  const lastContract = getLastContractBid(auction);
  const opening = findOpeningBid(auction);

  // Bot personality adjusts effective points smoothly (-1.2 to +1.2 pts)
  const aggShift = bot.traits.bidAggression * 1.25;
  const effHcp = ev.hcp + aggShift;
  const effTotal = ev.totalPoints + aggShift;

  // Easy difficulty slightly softens competitive precision without making silly illegal bids
  const easyNoise = difficulty === 'easy' ? -0.5 : 0;

  // 1. OPENING THE AUCTION
  if (!hasAnyContractBid(auction)) {
    // Strong 2C
    if (ev.hcp >= params.strong2C) {
      return tryLegal(auction, seat, makeBid(2, 'C')) ?? PASS;
    }
    // Strong 2NT (20–22 balanced)
    if (ev.balanced && ev.hcp >= 20 && ev.hcp <= 22) {
      return tryLegal(auction, seat, makeBid(2, 'NT')) ?? PASS;
    }
    // 1NT opening
    if (ev.balanced && ev.hcp >= params.ntMin && ev.hcp <= params.ntMax) {
      const noFiveMajor =
        system === 'acol' || (ev.suitLengths.S < 5 && ev.suitLengths.H < 5);
      if (noFiveMajor) {
        return tryLegal(auction, seat, makeBid(1, 'NT')) ?? PASS;
      }
    }
    // Standard 1-level suit opening
    if (effTotal >= params.openMinPts + easyNoise && ev.hcp >= 10) {
      const suit = bestSuitForOpening(hand, system);
      return tryLegal(auction, seat, makeBid(1, suit)) ?? PASS;
    }
    // Preemptive 3-level or Weak Two (driven by bot preemptiveness!)
    const longSuit = ev.longestSuit;
    const longLen = ev.suitLengths[longSuit];
    if (
      longLen >= 7 &&
      ev.hcp >= 5 &&
      ev.hcp <= 10 &&
      ev.suitHcp[longSuit] >= 3 &&
      bot.traits.preemptiveness >= 0.4
    ) {
      return tryLegal(auction, seat, makeBid(3, longSuit)) ?? PASS;
    }
    if (
      longLen === 6 &&
      longSuit !== 'C' &&
      ev.hcp >= 6 &&
      ev.hcp <= 10 &&
      ev.suitHcp[longSuit] >= 4 &&
      bot.traits.preemptiveness >= 0.35
    ) {
      return tryLegal(auction, seat, makeBid(2, longSuit)) ?? PASS;
    }
    return PASS;
  }

  // 2. ALREADY HAVE A CONTRACT ON THE TABLE
  const myBids = auction.filter((e) => e.seat === seat && e.call.type === 'bid');
  const partnerInfo = estimatePartnerMinPoints(auction, partner, system);
  const combinedEst = effTotal + partnerInfo.minPts;

  // Never bid endlessly past 4-level unless genuine slam values
  if (lastContract && lastContract.level >= 5) {
    if (
      seatSide(lastContract.seat) === seatSide(seat) &&
      lastContract.level === 5 &&
      combinedEst >= 33 - bot.traits.slamAmbition * 1.5
    ) {
      return tryLegal(auction, seat, makeBid(6, lastContract.strain)) ?? PASS;
    }
    if (
      seatSide(lastContract.seat) !== seatSide(seat) &&
      ev.hcp >= 11 &&
      bot.traits.doubleAppetite >= 0.5 &&
      isCallLegal(auction, seat, DOUBLE)
    ) {
      return DOUBLE;
    }
    return PASS;
  }

  // 2A. RESPONDING TO PARTNER (our side already bid, and we haven't bid yet)
  if (opening && seatSide(opening.seat) === seatSide(seat) && myBids.length === 0) {
    const pStrain = partnerInfo.promisedStrain;

    // Partner opened 1NT
    if (opening.call.type === 'bid' && opening.call.level === 1 && opening.call.strain === 'NT') {
      const targetGame = 25 - (bot.traits.bidAggression > 0.4 ? 1 : 0);
      const estWithNT = ev.hcp + (params.ntMin + params.ntMax) / 2;

      // Check 6-card major for direct game/signoff
      for (const maj of ['S', 'H'] as const) {
        if (ev.suitLengths[maj] >= 6) {
          if (estWithNT >= targetGame) return tryLegal(auction, seat, makeBid(4, maj)) ?? PASS;
          return tryLegal(auction, seat, makeBid(2, maj)) ?? PASS;
        }
      }
      // Slam ambition over 1NT
      if (ev.balanced && estWithNT >= 33 - bot.traits.slamAmbition) {
        return tryLegal(auction, seat, makeBid(6, 'NT')) ?? PASS;
      }
      if (estWithNT >= targetGame) {
        return tryLegal(auction, seat, makeBid(3, 'NT')) ?? PASS;
      }
      if (estWithNT >= targetGame - 2) {
        return tryLegal(auction, seat, makeBid(2, 'NT')) ?? PASS;
      }
      // Weak escape into a 5+ card suit
      if (ev.hcp <= 7 && ev.suitLengths[ev.longestSuit] >= 5 && ev.longestSuit !== 'C') {
        return tryLegal(auction, seat, makeBid(2, ev.longestSuit)) ?? PASS;
      }
      return PASS;
    }

    // Partner opened a suit
    if (pStrain && pStrain !== 'NT') {
      const fitLen = ev.suitLengths[pStrain];
      const isMajor = pStrain === 'H' || pStrain === 'S';
      const hasFit = fitLen >= (isMajor && system === 'sayc' ? 3 : 4);

      if (hasFit) {
        if (combinedEst >= 33 - bot.traits.slamAmbition * 1.5 && ev.hcp >= 16) {
          return tryLegal(auction, seat, makeBid(6, pStrain)) ?? PASS;
        }
        if (isMajor && combinedEst >= 25) {
          return tryLegal(auction, seat, makeBid(4, pStrain)) ?? PASS;
        }
        if (combinedEst >= 22) {
          return tryLegal(auction, seat, makeBid(3, pStrain)) ?? PASS;
        }
        if (effTotal >= 6) {
          return tryLegal(auction, seat, makeBid(2, pStrain)) ?? PASS;
        }
      }

      // Show a 4+ card major at the 1-level if we have 6+ pts
      if (effTotal >= 6) {
        for (const maj of ['H', 'S'] as const) {
          if (maj !== pStrain && ev.suitLengths[maj] >= 4) {
            const bid = tryLegal(auction, seat, makeBid(1, maj));
            if (bid) return bid;
          }
        }
      }

      // Balanced NT response
      if (ev.balanced) {
        if (combinedEst >= 25) return tryLegal(auction, seat, makeBid(3, 'NT')) ?? PASS;
        if (combinedEst >= 23) return tryLegal(auction, seat, makeBid(2, 'NT')) ?? PASS;
        if (effHcp >= 6 && effHcp <= 10) {
          const nt1 = tryLegal(auction, seat, makeBid(1, 'NT'));
          if (nt1) return nt1;
        }
      }

      // New suit at 2-level with 10+ pts
      if (effTotal >= 10 && ev.suitLengths[ev.longestSuit] >= 5 && ev.longestSuit !== pStrain) {
        const b2 = tryLegal(auction, seat, makeBid(2, ev.longestSuit));
        if (b2) return b2;
      }

      // Fallback 1NT with 6-10 pts
      if (effHcp >= 6) {
        const nt1 = tryLegal(auction, seat, makeBid(1, 'NT'));
        if (nt1) return nt1;
      }
      return PASS;
    }
  }

  // 2B. COMPETITIVE OVERCALL OR DOUBLE (opponents currently hold the bid)
  if (lastContract && seatSide(lastContract.seat) !== seatSide(seat)) {
    // Penalty double of high/overstretched contract
    const oppStrain = lastContract.strain;
    const trumpPenaltyStack =
      oppStrain !== 'NT' && ev.suitLengths[oppStrain] >= 4 && ev.suitHcp[oppStrain] >= 5;
    if (
      isCallLegal(auction, seat, DOUBLE) &&
      ((lastContract.level >= 3 && trumpPenaltyStack && ev.hcp >= 9 && bot.traits.doubleAppetite >= 0.45) ||
        (lastContract.level >= 4 && ev.hcp >= 12 && bot.traits.doubleAppetite >= 0.5))
    ) {
      return DOUBLE;
    }

    // 1NT overcall (15-18 balanced with stopper in opponent suit)
    if (
      myBids.length === 0 &&
      lastContract.level === 1 &&
      ev.balanced &&
      ev.hcp >= 15 &&
      ev.hcp <= 18 &&
      (oppStrain === 'NT' || ev.suitHcp[oppStrain] >= 3)
    ) {
      const nt1 = tryLegal(auction, seat, makeBid(1, 'NT'));
      if (nt1) return nt1;
    }

    // Suit overcall with good 5+ card suit
    const best = ev.longestSuit;
    if (
      myBids.length === 0 &&
      best !== oppStrain &&
      ev.suitLengths[best] >= 5 &&
      ev.suitHcp[best] >= 4 &&
      effHcp >= (lastContract.level === 1 ? 9 : 11)
    ) {
      const candidate =
        tryLegal(auction, seat, makeBid(1, best)) ??
        (effHcp >= 11 ? tryLegal(auction, seat, makeBid(2, best)) : null);
      if (candidate) return candidate;
    }

    // Takeout double at 1- or 2-level with opening strength & shortness in opponent suit
    if (
      myBids.length === 0 &&
      lastContract.level <= 2 &&
      oppStrain !== 'NT' &&
      ev.hcp >= 13 &&
      ev.suitLengths[oppStrain] <= 2 &&
      bot.traits.doubleAppetite >= 0.3 &&
      isCallLegal(auction, seat, DOUBLE)
    ) {
      return DOUBLE;
    }

    // Support partner's competitive suit if we have a fit and points
    const sideLast = findLastBidBySide(auction, seat);
    if (sideLast && sideLast.call.type === 'bid' && sideLast.call.strain !== 'NT') {
      const fit = ev.suitLengths[sideLast.call.strain];
      if (fit >= 3 && combinedEst >= 22 && lastContract.level <= 3) {
        const nextLevel = Math.min(4, lastContract.level + 1) as BidLevel;
        const comp = tryLegal(auction, seat, makeBid(nextLevel, sideLast.call.strain));
        if (comp && (nextLevel <= 3 || combinedEst >= 25)) return comp;
      }
    }

    return PASS;
  }

  // 2C. OPENER / PARTNER REBID (our side holds the last bid, and we have already bid once)
  if (lastContract && seatSide(lastContract.seat) === seatSide(seat) && myBids.length === 1) {
    // Only rebid if partner just bid (so lastContract.seat === partner)
    if (lastContract.seat !== partner) return PASS;

    const pStrain = lastContract.strain;
    const isMajor = pStrain === 'H' || pStrain === 'S';

    // Slam try with monster combined strength
    if (combinedEst >= 33 - bot.traits.slamAmbition * 1.5 && ev.hcp >= 17) {
      const slam = tryLegal(auction, seat, makeBid(6, pStrain));
      if (slam) return slam;
    }

    // Accept game invitation in NT
    if (pStrain === 'NT' && lastContract.level === 2 && effHcp >= 14) {
      return tryLegal(auction, seat, makeBid(3, 'NT')) ?? PASS;
    }

    // Support partner's major suit!
    if (isMajor && ev.suitLengths[pStrain] >= 4) {
      if (combinedEst >= 25 && lastContract.level < 4) {
        return tryLegal(auction, seat, makeBid(4, pStrain)) ?? PASS;
      }
      if (combinedEst >= 22 && lastContract.level < 3) {
        return tryLegal(auction, seat, makeBid(3, pStrain)) ?? PASS;
      }
      if (lastContract.level === 1) {
        return tryLegal(auction, seat, makeBid(2, pStrain)) ?? PASS;
      }
    }

    // Rebid a strong 6-card suit
    const firstMine = myBids[0]!;
    if (
      firstMine.call.type === 'bid' &&
      firstMine.call.strain !== 'NT' &&
      ev.suitLengths[firstMine.call.strain] >= 6 &&
      lastContract.level <= 2
    ) {
      const targetLvl: BidLevel = combinedEst >= 25 && (firstMine.call.strain === 'H' || firstMine.call.strain === 'S') ? 4 : 2;
      const rebid =
        tryLegal(auction, seat, makeBid(targetLvl, firstMine.call.strain)) ??
        (combinedEst >= 23 ? tryLegal(auction, seat, makeBid(3, firstMine.call.strain)) : null);
      if (rebid) return rebid;
    }

    // Rebid NT with balanced extra strength
    if (ev.balanced && combinedEst >= 25 && lastContract.level < 3) {
      return tryLegal(auction, seat, makeBid(3, 'NT')) ?? PASS;
    }

    return PASS;
  }

  return PASS;
}

const NEUTRAL_COACH_BOT: BotProfile = {
  id: 'coach',
  name: 'Coach',
  title: 'Coach',
  tagline: '',
  initials: 'CH',
  avatarColor: '#3a5f50',
  accentColor: '#d9b56c',
  styleTags: ['Textbook'],
  traits: {
    bidAggression: 0,
    preemptiveness: 0.35,
    doubleAppetite: 0.35,
    slamAmbition: 0.5,
    leadStyle: 'textbook',
  },
  banter: {
    greeting: [],
    bigBid: [],
    contractMade: [],
    contractSet: [],
    partnerMade: [],
    cheekyTrump: [],
    passedOut: [],
  },
};

export function suggestHumanCall(
  hand: readonly Card[],
  auction: readonly AuctionEntry[],
  seat: Seat,
  system: BiddingSystem,
): { call: Call; reason: string } {
  const call = chooseBotCall(hand, auction, seat, system, NEUTRAL_COACH_BOT, 'club');
  const reason = explainCall(auction, seat, call, system);
  return { call, reason };
}
