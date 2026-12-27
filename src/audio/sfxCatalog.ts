export const SFX_ASSET_IDS = [
  'card-play',
  'card-deal',
  'card-shuffle',
  'trick-collect',
  'bid-click',
  'hand-win',
  'hand-loss',
] as const;

export type SfxId = (typeof SFX_ASSET_IDS)[number];

export interface SfxCatalogEntry {
  readonly id: SfxId;
  readonly label: string;
  readonly variantCount: number;
  readonly defaultGain: number;
  readonly pitchJitter: number;
}

export const SFX_CATALOG: Readonly<Record<SfxId, SfxCatalogEntry>> = {
  'card-play': {
    id: 'card-play',
    label: 'Card Play',
    variantCount: 2,
    defaultGain: 0.32,
    pitchJitter: 0.05,
  },
  'card-deal': {
    id: 'card-deal',
    label: 'Card Deal',
    variantCount: 2,
    defaultGain: 0.24,
    pitchJitter: 0.06,
  },
  'card-shuffle': {
    id: 'card-shuffle',
    label: 'Card Shuffle',
    variantCount: 1,
    defaultGain: 0.26,
    pitchJitter: 0.02,
  },
  'trick-collect': {
    id: 'trick-collect',
    label: 'Trick Collect',
    variantCount: 1,
    defaultGain: 0.28,
    pitchJitter: 0.03,
  },
  'bid-click': {
    id: 'bid-click',
    label: 'Bid Card Tap',
    variantCount: 1,
    defaultGain: 0.26,
    pitchJitter: 0.04,
  },
  'hand-win': {
    id: 'hand-win',
    label: 'Contract Made Chime',
    variantCount: 1,
    defaultGain: 0.26,
    pitchJitter: 0,
  },
  'hand-loss': {
    id: 'hand-loss',
    label: 'Contract Set Cadence',
    variantCount: 1,
    defaultGain: 0.22,
    pitchJitter: 0,
  },
};

export function getSfxVariantFilenames(id: SfxId): string[] {
  const count = SFX_CATALOG[id].variantCount;
  const files: string[] = [`${id}.mp3`];
  for (let i = 2; i <= count; i++) {
    files.push(`${id}-${i}.mp3`);
  }
  return files;
}

export function pickNextVariantIndex(
  count: number,
  lastIndex: number | undefined,
  rand: () => number = Math.random,
): number {
  if (count <= 1) return 0;
  if (lastIndex !== undefined && lastIndex >= 0 && lastIndex < count) {
    const pick = Math.floor(rand() * (count - 1));
    return pick >= lastIndex ? pick + 1 : pick;
  }
  return Math.floor(rand() * count);
}
