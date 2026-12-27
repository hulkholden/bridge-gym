export const SUITS = ['C', 'D', 'H', 'S'] as const;
export type Suit = (typeof SUITS)[number];

export const STRAINS = ['C', 'D', 'H', 'S', 'NT'] as const;
export type Strain = (typeof STRAINS)[number];

export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  readonly suit: Suit;
  readonly rank: Rank;
  readonly id: string;
}

export const SEATS = ['N', 'E', 'S', 'W'] as const;
export type Seat = (typeof SEATS)[number];

export type Side = 'NS' | 'EW';

export type MatchFormat = 'single' | 'chicago' | 'rubber';
export type BiddingSystem = 'acol' | 'sayc';
export type Difficulty = 'easy' | 'club' | 'hard';

export interface Vulnerability {
  readonly NS: boolean;
  readonly EW: boolean;
}

export type BidLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type Call =
  | { readonly type: 'pass' }
  | { readonly type: 'double' }
  | { readonly type: 'redouble' }
  | { readonly type: 'bid'; readonly level: BidLevel; readonly strain: Strain };

export interface AuctionEntry {
  readonly seat: Seat;
  readonly call: Call;
  readonly meaning: string;
}

export interface Contract {
  readonly level: BidLevel;
  readonly strain: Strain;
  readonly declarer: Seat;
  readonly dummy: Seat;
  readonly doubled: 0 | 1 | 2;
  readonly side: Side;
}

export interface PlayedCard {
  readonly seat: Seat;
  readonly card: Card;
}

export interface Trick {
  readonly leadSeat: Seat;
  readonly cards: PlayedCard[];
  winner?: Seat;
}

export interface HandScoreBreakdown {
  readonly made: boolean;
  readonly tricksWon: number;
  readonly tricksNeeded: number;
  readonly delta: number;
  readonly trickPoints: number;
  readonly bonusPoints: number;
  readonly penaltyPoints: number;
  readonly totalNS: number;
  readonly totalEW: number;
  readonly summary: string;
  readonly isGame: boolean;
  readonly isSlam: boolean;
  readonly isGrandSlam: boolean;
  readonly doubled: 0 | 1 | 2;
}

export interface RubberState {
  gamesNS: number;
  gamesEW: number;
  belowNS: number;
  belowEW: number;
  aboveNS: number;
  aboveEW: number;
  complete: boolean;
  winner?: Side;
}

export interface HandEvaluation {
  readonly hcp: number;
  readonly lengthPoints: number;
  readonly totalPoints: number;
  readonly suitLengths: Readonly<Record<Suit, number>>;
  readonly suitHcp: Readonly<Record<Suit, number>>;
  readonly longestSuit: Suit;
  readonly balanced: boolean;
}

export function seatSide(seat: Seat): Side {
  return seat === 'N' || seat === 'S' ? 'NS' : 'EW';
}

export function partnerOf(seat: Seat): Seat {
  switch (seat) {
    case 'N':
      return 'S';
    case 'S':
      return 'N';
    case 'E':
      return 'W';
    case 'W':
      return 'E';
  }
}

export function nextSeat(seat: Seat): Seat {
  switch (seat) {
    case 'N':
      return 'E';
    case 'E':
      return 'S';
    case 'S':
      return 'W';
    case 'W':
      return 'N';
  }
}

export function strainSymbol(strain: Strain): string {
  switch (strain) {
    case 'C':
      return '♣';
    case 'D':
      return '♦';
    case 'H':
      return '♥';
    case 'S':
      return '♠';
    case 'NT':
      return 'NT';
  }
}

export function strainName(strain: Strain): string {
  switch (strain) {
    case 'C':
      return 'Clubs';
    case 'D':
      return 'Diamonds';
    case 'H':
      return 'Hearts';
    case 'S':
      return 'Spades';
    case 'NT':
      return 'No Trump';
  }
}

export function rankLabel(rank: Rank): string {
  switch (rank) {
    case 14:
      return 'A';
    case 13:
      return 'K';
    case 12:
      return 'Q';
    case 11:
      return 'J';
    default:
      return String(rank);
  }
}

export function formatCall(call: Call): string {
  switch (call.type) {
    case 'pass':
      return 'Pass';
    case 'double':
      return 'X';
    case 'redouble':
      return 'XX';
    case 'bid':
      return `${call.level}${strainSymbol(call.strain)}`;
  }
}

export function formatContract(contract: Contract): string {
  const dbl = contract.doubled === 2 ? ' XX' : contract.doubled === 1 ? ' X' : '';
  return `${contract.level}${strainSymbol(contract.strain)}${dbl}`;
}
