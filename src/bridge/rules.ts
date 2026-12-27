import {
  partnerOf,
  seatSide,
  STRAINS,
  type AuctionEntry,
  type BidLevel,
  type Call,
  type Card,
  type Contract,
  type Seat,
  type Side,
  type Strain,
  type Suit,
  type Trick,
} from './types';

export function bidOrder(level: BidLevel, strain: Strain): number {
  return (level - 1) * 5 + STRAINS.indexOf(strain);
}

export function getLastContractBid(
  auction: readonly AuctionEntry[],
): { seat: Seat; level: BidLevel; strain: Strain; doubled: 0 | 1 | 2; lastNonPassSeat: Seat } | null {
  let lastBid: { seat: Seat; level: BidLevel; strain: Strain } | null = null;
  let doubled: 0 | 1 | 2 = 0;
  let lastNonPassSeat: Seat | null = null;

  for (const entry of auction) {
    if (entry.call.type === 'bid') {
      lastBid = { seat: entry.seat, level: entry.call.level, strain: entry.call.strain };
      doubled = 0;
      lastNonPassSeat = entry.seat;
    } else if (entry.call.type === 'double') {
      doubled = 1;
      lastNonPassSeat = entry.seat;
    } else if (entry.call.type === 'redouble') {
      doubled = 2;
      lastNonPassSeat = entry.seat;
    }
  }

  if (!lastBid || !lastNonPassSeat) return null;
  return { ...lastBid, doubled, lastNonPassSeat };
}

export function isCallLegal(auction: readonly AuctionEntry[], seat: Seat, call: Call): boolean {
  if (isAuctionComplete(auction)) return false;
  if (call.type === 'pass') return true;

  const current = getLastContractBid(auction);

  if (call.type === 'bid') {
    if (!current) return true;
    return bidOrder(call.level, call.strain) > bidOrder(current.level, current.strain);
  }

  if (call.type === 'double') {
    if (!current) return false;
    return current.doubled === 0 && seatSide(current.seat) !== seatSide(seat);
  }

  // redouble
  if (!current) return false;
  return current.doubled === 1 && seatSide(current.seat) === seatSide(seat);
}

export function isAuctionPassedOut(auction: readonly AuctionEntry[]): boolean {
  return auction.length === 4 && auction.every((e) => e.call.type === 'pass');
}

export function isAuctionComplete(auction: readonly AuctionEntry[]): boolean {
  if (auction.length < 4) return false;
  if (isAuctionPassedOut(auction)) return true;
  const hasBid = auction.some((e) => e.call.type === 'bid');
  if (!hasBid) return false;
  const lastThree = auction.slice(-3);
  return lastThree.every((e) => e.call.type === 'pass');
}

export function determineContract(auction: readonly AuctionEntry[]): Contract | null {
  if (!isAuctionComplete(auction) || isAuctionPassedOut(auction)) return null;
  const last = getLastContractBid(auction);
  if (!last) return null;

  const winningSide = seatSide(last.seat);
  // Official Bridge rule: declarer is the FIRST player on the winning side to bid that strain
  let declarer: Seat = last.seat;
  for (const entry of auction) {
    if (
      seatSide(entry.seat) === winningSide &&
      entry.call.type === 'bid' &&
      entry.call.strain === last.strain
    ) {
      declarer = entry.seat;
      break;
    }
  }

  return {
    level: last.level,
    strain: last.strain,
    declarer,
    dummy: partnerOf(declarer),
    doubled: last.doubled,
    side: winningSide,
  };
}

export function getLegalCards(hand: readonly Card[], currentTrick: Trick | null): Card[] {
  if (!currentTrick || currentTrick.cards.length === 0) {
    return [...hand];
  }
  const ledSuit = currentTrick.cards[0]!.card.suit;
  const matching = hand.filter((c) => c.suit === ledSuit);
  return matching.length > 0 ? matching : [...hand];
}

export function determineTrickWinner(trick: Trick, trumpStrain: Strain): Seat {
  if (trick.cards.length === 0) return trick.leadSeat;
  const ledSuit = trick.cards[0]!.card.suit;
  let best = trick.cards[0]!;

  for (let i = 1; i < trick.cards.length; i++) {
    const contender = trick.cards[i]!;
    const bestIsTrump = trumpStrain !== 'NT' && best.card.suit === trumpStrain;
    const contenderIsTrump = trumpStrain !== 'NT' && contender.card.suit === trumpStrain;

    if (contenderIsTrump && !bestIsTrump) {
      best = contender;
    } else if (contenderIsTrump && bestIsTrump) {
      if (contender.card.rank > best.card.rank) best = contender;
    } else if (!bestIsTrump && contender.card.suit === ledSuit) {
      if (contender.card.rank > best.card.rank) best = contender;
    }
  }

  return best.seat;
}

/**
 * Checks whether `claimingSide` can safely claim all remaining tricks right now
 * (called between tricks when it is claimingSide's turn to lead).
 * Conservative check so claims are never unfair:
 * - If trump suit exists and opponents still hold trumps, claimingSide must hold
 *   all top trumps strictly higher than opponents' highest trump (enough to draw them).
 * - In every suit where claimingSide holds cards and opponents hold cards, claimingSide
 *   must have top masters or trumps to cover losers.
 */
export function canClaimAllRemainingTricks(
  hands: Record<Seat, readonly Card[]>,
  leadSeat: Seat,
  trumpStrain: Strain,
  claimingSide: Side,
): { allowed: boolean; reason: string } {
  if (seatSide(leadSeat) !== claimingSide) {
    return { allowed: false, reason: 'You need to be on lead to claim the remaining tricks.' };
  }
  const mySeats: Seat[] = claimingSide === 'NS' ? ['N', 'S'] : ['E', 'W'];
  const oppSeats: Seat[] = claimingSide === 'NS' ? ['E', 'W'] : ['N', 'S'];

  const myCards = [...hands[mySeats[0]!], ...hands[mySeats[1]!]];
  const oppCards = [...hands[oppSeats[0]!], ...hands[oppSeats[1]!]];

  if (myCards.length === 0) {
    return { allowed: false, reason: 'No cards left to claim.' };
  }

  // If only 1 trick left, check direct winner
  const remainingTricks = hands[leadSeat].length;
  if (remainingTricks === 1) {
    const leadCard = hands[leadSeat][0]!;
    const partnerCard = hands[partnerOf(leadSeat)][0]!;
    const testTrick: Trick = {
      leadSeat,
      cards: [
        { seat: leadSeat, card: leadCard },
        { seat: oppSeats[0]!, card: hands[oppSeats[0]!][0]! },
        { seat: partnerOf(leadSeat), card: partnerCard },
        { seat: oppSeats[1]!, card: hands[oppSeats[1]!][0]! },
      ],
    };
    const w = determineTrickWinner(testTrick, trumpStrain);
    return seatSide(w) === claimingSide
      ? { allowed: true, reason: 'Last trick is a guaranteed winner!' }
      : { allowed: false, reason: 'Opponents win the last trick.' };
  }

  // Check trumps first
  if (trumpStrain !== 'NT') {
    const trump = trumpStrain as Suit;
    const oppTrumps = oppCards.filter((c) => c.suit === trump);
    if (oppTrumps.length > 0) {
      const oppMaxTrump = Math.max(...oppTrumps.map((c) => c.rank));
      const leadTrumps = hands[leadSeat].filter((c) => c.suit === trump && c.rank > oppMaxTrump);
      const maxOppInOneHand = Math.max(
        hands[oppSeats[0]!].filter((c) => c.suit === trump).length,
        hands[oppSeats[1]!].filter((c) => c.suit === trump).length,
      );
      if (leadTrumps.length < maxOppInOneHand) {
        return {
          allowed: false,
          reason: 'Opponents still hold trumps that cannot be drawn cleanly from this hand.',
        };
      }
    }
  }

  // Count sure high winners in every suit from the active side
  let sureWinners = 0;
  for (const suit of ['S', 'H', 'D', 'C'] as const) {
    const oppSuit = oppCards.filter((c) => c.suit === suit);
    const oppTop = oppSuit.length > 0 ? Math.max(...oppSuit.map((c) => c.rank)) : 0;
    const handA = hands[mySeats[0]!].filter((c) => c.suit === suit);
    const handB = hands[mySeats[1]!].filter((c) => c.suit === suit);
    const topA = handA.filter((c) => c.rank > oppTop).length;
    const topB = handB.filter((c) => c.rank > oppTop).length;
    // In a suit, you can cash at most max(handA.length, handB.length) tricks unless ruffing
    const maxCash = Math.min(Math.max(handA.length, handB.length), topA + topB);
    // If opponents have zero cards in this suit, every card in the longer hand is good!
    if (oppSuit.length === 0) {
      sureWinners += Math.max(handA.length, handB.length);
    } else {
      sureWinners += maxCash;
    }
  }

  if (sureWinners >= remainingTricks) {
    return { allowed: true, reason: `Claim accepted — all ${remainingTricks} remaining tricks are yours!` };
  }

  return {
    allowed: false,
    reason: 'Opponents still have potential stoppers — play a trick or two more first.',
  };
}
