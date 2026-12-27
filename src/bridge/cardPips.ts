import type { Rank } from './types';

export interface PipCoord {
  /** Normalized X in [0..1] inside the card's inner pip area */
  readonly x: number;
  /** Normalized Y in [0..1] inside the card's inner pip area */
  readonly y: number;
  /** True for bottom-half pips oriented upside down like real playing cards */
  readonly flip: boolean;
}

const PIP_LAYOUTS: Readonly<Partial<Record<Rank, readonly PipCoord[]>>> = {
  2: [
    { x: 0.5, y: 0.14, flip: false },
    { x: 0.5, y: 0.86, flip: true },
  ],
  3: [
    { x: 0.5, y: 0.14, flip: false },
    { x: 0.5, y: 0.5, flip: false },
    { x: 0.5, y: 0.86, flip: true },
  ],
  4: [
    { x: 0.27, y: 0.14, flip: false },
    { x: 0.73, y: 0.14, flip: false },
    { x: 0.27, y: 0.86, flip: true },
    { x: 0.73, y: 0.86, flip: true },
  ],
  5: [
    { x: 0.27, y: 0.14, flip: false },
    { x: 0.73, y: 0.14, flip: false },
    { x: 0.5, y: 0.5, flip: false },
    { x: 0.27, y: 0.86, flip: true },
    { x: 0.73, y: 0.86, flip: true },
  ],
  6: [
    { x: 0.27, y: 0.14, flip: false },
    { x: 0.73, y: 0.14, flip: false },
    { x: 0.27, y: 0.5, flip: false },
    { x: 0.73, y: 0.5, flip: false },
    { x: 0.27, y: 0.86, flip: true },
    { x: 0.73, y: 0.86, flip: true },
  ],
  7: [
    { x: 0.27, y: 0.14, flip: false },
    { x: 0.73, y: 0.14, flip: false },
    { x: 0.5, y: 0.32, flip: false },
    { x: 0.27, y: 0.5, flip: false },
    { x: 0.73, y: 0.5, flip: false },
    { x: 0.27, y: 0.86, flip: true },
    { x: 0.73, y: 0.86, flip: true },
  ],
  8: [
    { x: 0.27, y: 0.14, flip: false },
    { x: 0.73, y: 0.14, flip: false },
    { x: 0.5, y: 0.32, flip: false },
    { x: 0.27, y: 0.5, flip: false },
    { x: 0.73, y: 0.5, flip: false },
    { x: 0.5, y: 0.68, flip: true },
    { x: 0.27, y: 0.86, flip: true },
    { x: 0.73, y: 0.86, flip: true },
  ],
  9: [
    { x: 0.27, y: 0.13, flip: false },
    { x: 0.73, y: 0.13, flip: false },
    { x: 0.27, y: 0.37, flip: false },
    { x: 0.73, y: 0.37, flip: false },
    { x: 0.5, y: 0.5, flip: false },
    { x: 0.27, y: 0.63, flip: true },
    { x: 0.73, y: 0.63, flip: true },
    { x: 0.27, y: 0.87, flip: true },
    { x: 0.73, y: 0.87, flip: true },
  ],
  10: [
    { x: 0.27, y: 0.13, flip: false },
    { x: 0.73, y: 0.13, flip: false },
    { x: 0.5, y: 0.25, flip: false },
    { x: 0.27, y: 0.38, flip: false },
    { x: 0.73, y: 0.38, flip: false },
    { x: 0.27, y: 0.62, flip: true },
    { x: 0.73, y: 0.62, flip: true },
    { x: 0.5, y: 0.75, flip: true },
    { x: 0.27, y: 0.87, flip: true },
    { x: 0.73, y: 0.87, flip: true },
  ],
};

/** Returns standard playing-card pip positions for number cards (2..10), or null for Ace/Court cards. */
export function getNumberCardPips(rank: Rank): readonly PipCoord[] | null {
  return PIP_LAYOUTS[rank] ?? null;
}

export function isCourtRank(rank: Rank): boolean {
  return rank === 11 || rank === 12 || rank === 13;
}
