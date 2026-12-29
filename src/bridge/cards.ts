import {
  rankLabel,
  SEATS,
  SUITS,
  type Card,
  type HandEvaluation,
  type Rank,
  type Seat,
  type Strain,
  type Suit,
} from './types';

export const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

/** Display order alternates black & red suits so adjacent suits never blur together. */
export const DISPLAY_SUIT_ORDER: readonly Suit[] = ['S', 'H', 'C', 'D'];

/** Official Bridge Dummy suit order: trump suit first, alternating black & red. */
export function getAlternatingDummySuitOrder(trumpStrain?: Strain): readonly Suit[] {
  switch (trumpStrain) {
    case 'H':
      return ['H', 'S', 'D', 'C'];
    case 'D':
      return ['D', 'C', 'H', 'S'];
    case 'C':
      return ['C', 'D', 'S', 'H'];
    case 'S':
    case 'NT':
    default:
      return ['S', 'H', 'C', 'D'];
  }
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank, id: `${rankLabel(rank)}${suit}` });
    }
  }
  return deck;
}

export function shuffleDeck(cards: readonly Card[], rand: () => number = Math.random): Card[] {
  const arr = [...cards];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export function sortHand(cards: readonly Card[]): Card[] {
  const suitIdx = (s: Suit): number => DISPLAY_SUIT_ORDER.indexOf(s);
  return [...cards].sort((a, b) => {
    const sd = suitIdx(a.suit) - suitIdx(b.suit);
    if (sd !== 0) return sd;
    return b.rank - a.rank;
  });
}

export function dealHands(
  rand: () => number = Math.random,
  favourSouth = false,
): Record<Seat, Card[]> {
  let bestDeal: Record<Seat, Card[]> | null = null;
  let bestScore = -1;
  const attempts = favourSouth ? 4 : 1;

  for (let a = 0; a < attempts; a++) {
    const deck = shuffleDeck(createDeck(), rand);
    const deal: Record<Seat, Card[]> = {
      N: sortHand(deck.slice(0, 13)),
      E: sortHand(deck.slice(13, 26)),
      S: sortHand(deck.slice(26, 39)),
      W: sortHand(deck.slice(39, 52)),
    };
    if (!favourSouth) return deal;
    const southPts = evaluateHand(deal.S).totalPoints;
    if (southPts > bestScore) {
      bestScore = southPts;
      bestDeal = deal;
    }
  }
  return bestDeal!;
}

export function cardHcp(card: Card): number {
  if (card.rank === 14) return 4;
  if (card.rank === 13) return 3;
  if (card.rank === 12) return 2;
  if (card.rank === 11) return 1;
  return 0;
}

export function evaluateHand(cards: readonly Card[]): HandEvaluation {
  const suitLengths: Record<Suit, number> = { C: 0, D: 0, H: 0, S: 0 };
  const suitHcp: Record<Suit, number> = { C: 0, D: 0, H: 0, S: 0 };
  let hcp = 0;

  for (const c of cards) {
    suitLengths[c.suit]++;
    const pts = cardHcp(c);
    suitHcp[c.suit] += pts;
    hcp += pts;
  }

  let lengthPoints = 0;
  let longestSuit: Suit = 'S';
  let maxLen = -1;
  for (const suit of ['S', 'H', 'D', 'C'] as const) {
    const len = suitLengths[suit];
    if (len >= 5) lengthPoints += len - 4;
    if (len > maxLen || (len === maxLen && suitHcp[suit] > suitHcp[longestSuit])) {
      maxLen = len;
      longestSuit = suit;
    }
  }

  const lengths = Object.values(suitLengths).sort((a, b) => b - a);
  const pattern = lengths.join('-');
  const balanced = pattern === '4-3-3-3' || pattern === '4-4-3-2' || pattern === '5-3-3-2';

  return {
    hcp,
    lengthPoints,
    totalPoints: hcp + lengthPoints,
    suitLengths,
    suitHcp,
    longestSuit,
    balanced,
  };
}

export function cloneHands(hands: Record<Seat, Card[]>): Record<Seat, Card[]> {
  const copy = {} as Record<Seat, Card[]>;
  for (const s of SEATS) {
    copy[s] = [...hands[s]];
  }
  return copy;
}
