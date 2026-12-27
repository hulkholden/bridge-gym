import { determineTrickWinner, getLegalCards } from './rules';
import {
  partnerOf,
  rankLabel,
  seatSide,
  strainName,
  type AuctionEntry,
  type Card,
  type Contract,
  type Difficulty,
  type Seat,
  type Suit,
  type Trick,
} from './types';
import type { BotProfile } from '../data/bots';

function cardStrengthInTrick(card: Card, ledSuit: Suit, trumpStrain: Contract['strain']): number {
  if (trumpStrain !== 'NT' && card.suit === trumpStrain) return 100 + card.rank;
  if (card.suit === ledSuit) return card.rank;
  return 0;
}

function getPlayedCardIds(completedTricks: readonly Trick[], currentTrick: Trick): Set<string> {
  const seen = new Set<string>();
  for (const t of completedTricks) {
    for (const p of t.cards) seen.add(p.card.id);
  }
  for (const p of currentTrick.cards) seen.add(p.card.id);
  return seen;
}

/** Returns true if `card` is currently the highest unplayed card in its suit. */
function isMasterCard(card: Card, seen: Set<string>): boolean {
  for (let r = 14; r > card.rank; r--) {
    const id = `${rankLabel(r as Card['rank'])}${card.suit}`;
    if (!seen.has(id)) return false;
  }
  return true;
}

function countRemainingOpponentsTrumps(
  trumpSuit: Suit,
  myHand: readonly Card[],
  dummyHand: readonly Card[] | null,
  seen: Set<string>,
): number {
  let unaccounted = 13;
  for (const c of myHand) {
    if (c.suit === trumpSuit) unaccounted--;
  }
  if (dummyHand) {
    for (const c of dummyHand) {
      if (c.suit === trumpSuit) unaccounted--;
    }
  }
  for (const id of seen) {
    if (id.endsWith(trumpSuit)) unaccounted--;
  }
  return Math.max(0, unaccounted);
}

function pickLowest(cards: readonly Card[]): Card {
  return [...cards].sort((a, b) => a.rank - b.rank)[0]!;
}

function pickHighest(cards: readonly Card[]): Card {
  return [...cards].sort((a, b) => b.rank - a.rank)[0]!;
}

function pickBestDiscard(
  legal: readonly Card[],
  trumpStrain: Contract['strain'],
  seen: Set<string>,
): Card {
  const nonTrumps =
    trumpStrain === 'NT' ? legal : legal.filter((c) => c.suit !== trumpStrain);
  const pool = nonTrumps.length > 0 ? nonTrumps : legal;

  // Prefer shedding low non-master cards from suits without lone honors
  const scored = pool.map((c) => {
    const suitCards = pool.filter((x) => x.suit === c.suit);
    let keepValue = c.rank;
    if (isMasterCard(c, seen)) keepValue += 30;
    if (c.rank >= 12 && suitCards.length <= 2) keepValue += 12;
    return { card: c, keepValue };
  });
  scored.sort((a, b) => a.keepValue - b.keepValue);
  return scored[0]!.card;
}

function chooseLeadCard(
  hand: readonly Card[],
  dummyHand: readonly Card[] | null,
  seat: Seat,
  contract: Contract,
  auction: readonly AuctionEntry[],
  completedTricks: readonly Trick[],
  seen: Set<string>,
  bot: BotProfile,
  difficulty: Difficulty,
): { card: Card; reason: string } {
  const isDeclarerSide = seatSide(seat) === contract.side;
  const trump = contract.strain === 'NT' ? null : (contract.strain as Suit);

  // DECLARER / DUMMY LEADING
  if (isDeclarerSide) {
    // 1. Draw trumps early if opponents still hold trumps
    if (trump) {
      const myTrumps = hand.filter((c) => c.suit === trump);
      const oppTrumps = countRemainingOpponentsTrumps(trump, hand, dummyHand, seen);
      if (myTrumps.length > 0 && oppTrumps > 0) {
        const masterTrump = myTrumps.find((c) => isMasterCard(c, seen));
        if (masterTrump) {
          return { card: masterTrump, reason: `Draw opponents’ trumps with the ${rankLabel(masterTrump.rank)} of ${strainName(trump)}.` };
        }
        // Lead low toward high trumps in Dummy if visible
        if (dummyHand && dummyHand.some((c) => c.suit === trump && c.rank >= 12)) {
          const low = pickLowest(myTrumps);
          return { card: low, reason: `Lead a low ${strainName(trump)} toward Dummy’s high trump honors.` };
        }
      }
    }

    // 2. Cash established non-trump masters
    const nonTrumpMasters = hand.filter(
      (c) => c.suit !== trump && isMasterCard(c, seen),
    );
    if (nonTrumpMasters.length > 0) {
      const c = pickHighest(nonTrumpMasters);
      return { card: c, reason: `Cash your winning ${rankLabel(c.rank)} of ${strainName(c.suit)}.` };
    }

    // 3. Hard/Club: Finesse / lead toward honors in Dummy
    if (difficulty !== 'easy' && dummyHand) {
      for (const suit of ['S', 'H', 'D', 'C'] as const) {
        if (suit === trump) continue;
        const mySuit = hand.filter((c) => c.suit === suit);
        const dumSuit = dummyHand.filter((c) => c.suit === suit);
        if (mySuit.length > 0 && dumSuit.some((c) => c.rank === 14) && dumSuit.some((c) => c.rank === 12)) {
          const low = pickLowest(mySuit);
          return { card: low, reason: `Lead low ${strainName(suit)} toward Dummy’s A–Q finesse.` };
        }
      }
    }

    // 4. Establish longest side suit
    const bySuit = new Map<Suit, Card[]>();
    for (const c of hand) {
      if (c.suit === trump) continue;
      const arr = bySuit.get(c.suit) ?? [];
      arr.push(c);
      bySuit.set(c.suit, arr);
    }
    let longest: Card[] = [];
    for (const arr of bySuit.values()) {
      if (arr.length > longest.length) longest = arr;
    }
    if (longest.length > 0) {
      const sorted = [...longest].sort((a, b) => b.rank - a.rank);
      // Top of touching honors (KQ, QJ, J10)
      if (sorted.length >= 2 && sorted[0]!.rank - sorted[1]!.rank === 1 && sorted[0]!.rank >= 11) {
        return {
          card: sorted[0]!,
          reason: `Lead top of touching honors to set up your long ${strainName(sorted[0]!.suit)}.`,
        };
      }
      const low = sorted[sorted.length - 1]!;
      return {
        card: low,
        reason: `Lead from your longest side suit (${strainName(low.suit)}) to build tricks.`,
      };
    }

    const fallback = pickLowest(hand);
    return { card: fallback, reason: `Lead ${rankLabel(fallback.rank)} of ${strainName(fallback.suit)}.` };
  }

  // DEFENSE LEADING
  const partner = partnerOf(seat);
  const partnerBidSuit = auction
    .find((e) => e.seat === partner && e.call.type === 'bid' && e.call.strain !== 'NT')
    ?.call;

  // 1. Opening lead / early lead: partner's suit if we hold cards in it
  if (
    completedTricks.length <= 2 &&
    partnerBidSuit &&
    partnerBidSuit.type === 'bid' &&
    partnerBidSuit.strain !== 'NT' &&
    partnerBidSuit.strain !== trump
  ) {
    const pCards = hand.filter((c) => c.suit === partnerBidSuit.strain);
    if (pCards.length > 0) {
      const lead = pCards.length <= 2 ? pickHighest(pCards) : pickLowest(pCards);
      return {
        card: lead,
        reason: `Lead partner’s bid suit (${strainName(lead.suit)}).`,
      };
    }
  }

  // 2. Top of a touching honor sequence (K-Q, Q-J, J-10)
  for (const suit of ['S', 'H', 'D', 'C'] as const) {
    if (suit === trump) continue;
    const sCards = hand.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank);
    if (
      sCards.length >= 2 &&
      sCards[0]!.rank >= 11 &&
      sCards[0]!.rank - sCards[1]!.rank === 1 &&
      sCards[0]!.rank !== 14 // avoid leading Ace-King unless both or aggressive
    ) {
      return {
        card: sCards[0]!,
        reason: `Lead top of touching honors (${rankLabel(sCards[0]!.rank)}–${rankLabel(sCards[1]!.rank)}).`,
      };
    }
    if (sCards.length >= 2 && sCards[0]!.rank === 14 && sCards[1]!.rank === 13) {
      return {
        card: sCards[0]!,
        reason: `Lead Ace from Ace–King of ${strainName(suit)} to take a look at Dummy.`,
      };
    }
  }

  // 3. Tricky/aggressive bots may lead a singleton in a suit contract to seek a ruff!
  if (
    trump &&
    (bot.traits.leadStyle === 'tricky' || bot.traits.leadStyle === 'aggressive') &&
    hand.some((c) => c.suit === trump)
  ) {
    for (const suit of ['S', 'H', 'D', 'C'] as const) {
      if (suit === trump) continue;
      const sCards = hand.filter((c) => c.suit === suit);
      if (sCards.length === 1 && sCards[0]!.rank <= 11) {
        return {
          card: sCards[0]!,
          reason: `Lead singleton ${strainName(suit)} hoping to ruff later.`,
        };
      }
    }
  }

  // 4. Hard/Club defense: avoid leading away from an Ace-Queen or unsupported Ace in a suit contract
  const candidateSuits = (['S', 'H', 'D', 'C'] as const)
    .map((suit) => ({
      suit,
      cards: hand.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank),
    }))
    .filter((g) => g.cards.length > 0 && g.suit !== trump);

  if (candidateSuits.length > 0) {
    // Score suits: passive prefers safe suits without honors; NT prefers longest suit (4th best)
    candidateSuits.sort((a, b) => {
      const score = (g: { suit: Suit; cards: Card[] }): number => {
        let s = g.cards.length * 4;
        const hasAce = g.cards.some((c) => c.rank === 14);
        const hasKing = g.cards.some((c) => c.rank === 13);
        const hasQueen = g.cards.some((c) => c.rank === 12);
        if (trump && hasAce && !hasKing) s -= 10; // don't underlead Ace in suit contracts
        if (difficulty === 'hard' && hasAce && hasQueen && !hasKing) s -= 8; // don't break tenace
        if (bot.traits.leadStyle === 'passive' && (hasKing || hasQueen)) s -= 3;
        return s;
      };
      return score(b) - score(a);
    });

    const chosen = candidateSuits[0]!.cards;
    // 4th highest from 4+ card suit, else lowest (or top of doubleton)
    const card =
      chosen.length >= 4
        ? chosen[3]!
        : chosen.length === 2
          ? chosen[0]!
          : chosen[chosen.length - 1]!;
    return {
      card,
      reason:
        chosen.length >= 4
          ? `Lead 4th-highest from your longest suit (${strainName(card.suit)}).`
          : `Lead safely in ${strainName(card.suit)}.`,
    };
  }

  const fallback = pickLowest(hand);
  return { card: fallback, reason: `Lead ${rankLabel(fallback.rank)} of ${strainName(fallback.suit)}.` };
}

export function choosePlayCard(
  hand: readonly Card[],
  dummyHand: readonly Card[] | null,
  currentTrick: Trick,
  completedTricks: readonly Trick[],
  seat: Seat,
  contract: Contract,
  auction: readonly AuctionEntry[],
  bot: BotProfile,
  difficulty: Difficulty,
): { card: Card; reason: string } {
  const legal = getLegalCards(hand, currentTrick);
  if (legal.length === 1) {
    return { card: legal[0]!, reason: 'Only legal card in this suit.' };
  }

  const seen = getPlayedCardIds(completedTricks, currentTrick);

  // Leading a new trick
  if (currentTrick.cards.length === 0) {
    return chooseLeadCard(
      hand,
      dummyHand,
      seat,
      contract,
      auction,
      completedTricks,
      seen,
      bot,
      difficulty,
    );
  }

  const ledSuit = currentTrick.cards[0]!.card.suit;
  const trump = contract.strain === 'NT' ? null : (contract.strain as Suit);
  const partner = partnerOf(seat);
  const currentWinnerSeat = determineTrickWinner(currentTrick, contract.strain);
  const partnerWinning = currentWinnerSeat === partner;

  const bestSoFar = currentTrick.cards.reduce((best, p) => {
    const str = cardStrengthInTrick(p.card, ledSuit, contract.strain);
    return str > best ? str : best;
  }, 0);

  const followingSuit = legal[0]!.suit === ledSuit;

  // Easy difficulty: 20% chance to make a relaxed low-card play when not obvious
  if (difficulty === 'easy' && currentTrick.cards.length < 3 && Math.random() < 0.2) {
    const relaxed = pickLowest(legal);
    return { card: relaxed, reason: 'Play a low card.' };
  }

  // CASE 1: Following the led suit
  if (followingSuit) {
    const winningCards = legal
      .filter((c) => cardStrengthInTrick(c, ledSuit, contract.strain) > bestSoFar)
      .sort((a, b) => a.rank - b.rank);

    // 4th hand (last to play in the trick): win as cheaply as possible if opponents are winning
    if (currentTrick.cards.length === 3) {
      if (partnerWinning) {
        const low = pickLowest(legal);
        return { card: low, reason: 'Partner is already winning the trick — follow low.' };
      }
      if (winningCards.length > 0) {
        const cheapestWin = winningCards[0]!;
        return {
          card: cheapestWin,
          reason: `Win the trick cleanly with the ${rankLabel(cheapestWin.rank)} of ${strainName(ledSuit)}.`,
        };
      }
      const low = pickLowest(legal);
      return { card: low, reason: 'Cannot beat the current winner — play your lowest card.' };
    }

    // 2nd hand: classic "Second hand low" unless covering an honor on Hard/Club
    if (currentTrick.cards.length === 1) {
      const ledCard = currentTrick.cards[0]!.card;
      if (difficulty !== 'easy' && ledCard.rank >= 11 && ledCard.rank <= 13 && winningCards.length > 0) {
        // Cover an honor with the cheapest higher honor
        const cover = winningCards[0]!;
        return {
          card: cover,
          reason: `Cover the ${rankLabel(ledCard.rank)} with your ${rankLabel(cover.rank)}.`,
        };
      }
      // If we hold the master card and it's late in the hand, grab it
      if (completedTricks.length >= 9 && winningCards.length > 0) {
        return { card: winningCards[0]!, reason: 'Take the trick late in the hand.' };
      }
      const low = pickLowest(legal);
      return { card: low, reason: 'Second hand low — save your high cards.' };
    }

    // 3rd hand: "Third hand high" unless partner is already winning with a high honor/master
    if (partnerWinning) {
      const partnerCard = currentTrick.cards.find((p) => p.seat === partner)?.card;
      if (partnerCard && (partnerCard.rank >= 12 || isMasterCard(partnerCard, seen))) {
        const low = pickLowest(legal);
        return { card: low, reason: 'Partner’s high card is already winning — follow low.' };
      }
    }
    if (winningCards.length > 0) {
      // Play the lowest of touching high winners (e.g. Q from KQ) on Club/Hard
      const high = pickHighest(winningCards);
      let chosen = high;
      if (difficulty !== 'easy') {
        const desc = [...winningCards].sort((a, b) => b.rank - a.rank);
        for (let i = 1; i < desc.length; i++) {
          if (desc[i - 1]!.rank - desc[i]!.rank === 1) {
            chosen = desc[i]!;
          } else {
            break;
          }
        }
      }
      return {
        card: chosen,
        reason: `Third hand high — push with the ${rankLabel(chosen.rank)} of ${strainName(ledSuit)}.`,
      };
    }

    const low = pickLowest(legal);
    return { card: low, reason: 'Follow with your lowest card.' };
  }

  // CASE 2: Void in led suit — decide whether to ruff (trump) or discard!
  if (trump && !partnerWinning) {
    const winningTrumps = legal
      .filter((c) => c.suit === trump && cardStrengthInTrick(c, ledSuit, contract.strain) > bestSoFar)
      .sort((a, b) => a.rank - b.rank);
    if (winningTrumps.length > 0) {
      const cheapTrump = winningTrumps[0]!;
      return {
        card: cheapTrump,
        reason: `Void in ${strainName(ledSuit)} — ruff with the ${rankLabel(cheapTrump.rank)} of ${strainName(trump)}!`,
      };
    }
  }

  // Partner is winning or no winning trump — discard a weak loser
  const discard = pickBestDiscard(legal, contract.strain, seen);
  return {
    card: discard,
    reason: partnerWinning
      ? `Partner is winning — safely discard your ${rankLabel(discard.rank)} of ${strainName(discard.suit)}.`
      : `Void in ${strainName(ledSuit)} — discard a loser (${rankLabel(discard.rank)} of ${strainName(discard.suit)}).`,
  };
}

const NEUTRAL_PLAY_BOT: BotProfile = {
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

export function suggestHumanCard(
  hand: readonly Card[],
  dummyHand: readonly Card[] | null,
  currentTrick: Trick,
  completedTricks: readonly Trick[],
  seat: Seat,
  contract: Contract,
  auction: readonly AuctionEntry[],
): { card: Card; reason: string } {
  return choosePlayCard(
    hand,
    dummyHand,
    currentTrick,
    completedTricks,
    seat,
    contract,
    auction,
    NEUTRAL_PLAY_BOT,
    'hard',
  );
}
