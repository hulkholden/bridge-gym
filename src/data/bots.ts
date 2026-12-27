export type BotLeadStyle = 'textbook' | 'aggressive' | 'passive' | 'tricky';

export interface BotTraits {
  /** -1 (very conservative) to +1 (very bold) — shifts HCP thresholds by ~1.5 pts */
  readonly bidAggression: number;
  /** 0..1 — likelihood to open weak 2s or preemptive 3-level bids */
  readonly preemptiveness: number;
  /** 0..1 — appetite for penalty & competitive doubles */
  readonly doubleAppetite: number;
  /** 0..1 — willingness to stretch toward game and slam contracts */
  readonly slamAmbition: number;
  readonly leadStyle: BotLeadStyle;
}

export interface BotBanter {
  readonly greeting: readonly string[];
  readonly bigBid: readonly string[];
  readonly contractMade: readonly string[];
  readonly contractSet: readonly string[];
  readonly partnerMade: readonly string[];
  readonly cheekyTrump: readonly string[];
  readonly passedOut: readonly string[];
}

export interface BotProfile {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly tagline: string;
  readonly initials: string;
  readonly avatarColor: string;
  readonly accentColor: string;
  readonly styleTags: readonly string[];
  readonly traits: BotTraits;
  readonly banter: BotBanter;
}

/**
 * Data-driven Bridge Club bot roster.
 * To add a new bot later, append a BotProfile object to this array —
 * menus, AI traits, banter, and per-bot localStorage stats wire up automatically.
 */
export const BOT_CATALOG: readonly BotProfile[] = [
  {
    id: 'arthur',
    name: 'Arthur',
    title: 'The Steady Gent',
    tagline: 'Calm, textbook bidding and a cup of Earl Grey always within reach.',
    initials: 'AR',
    avatarColor: '#3a5f50',
    accentColor: '#d9b56c',
    styleTags: ['Steady', 'Textbook'],
    traits: {
      bidAggression: -0.1,
      preemptiveness: 0.25,
      doubleAppetite: 0.35,
      slamAmbition: 0.4,
      leadStyle: 'textbook',
    },
    banter: {
      greeting: ['Lovely afternoon for a rubber of bridge.', 'Kettle’s on — shall we deal?'],
      bigBid: ['Let’s keep this tidy and disciplined.', 'Sound values here — let’s give it a go.'],
      contractMade: ['Well played! Clean as a whistle.', 'Textbook declarer play, nicely done.'],
      contractSet: ['Tricky lie of the cards — we’ll get the next one.', 'Good defence there, fair play.'],
      partnerMade: ['Bravo, partner! Knew I could count on you.', 'Splendidly played, partner!'],
      cheekyTrump: ['A polite little ruff, if I may.', 'Tucked that trump away just in time.'],
      passedOut: ['Nothing doing on that deal — fresh cards!'],
    },
  },
  {
    id: 'dot',
    name: 'Dot',
    title: 'The Bold Bidder',
    tagline: 'Loves a cheeky preempt and never lets the opponents bid in peace.',
    initials: 'DT',
    avatarColor: '#9e3e38',
    accentColor: '#f2c97d',
    styleTags: ['Bold', 'Preemptive'],
    traits: {
      bidAggression: 0.8,
      preemptiveness: 0.9,
      doubleAppetite: 0.6,
      slamAmbition: 0.65,
      leadStyle: 'aggressive',
    },
    banter: {
      greeting: ['Fortune favours the bold — deal ’em!', 'Hope everyone brought their nerve today!'],
      bigBid: ['Ooh, let’s make things lively!', 'No point sitting on a hand like this!'],
      contractMade: ['Haha! Told you it was there!', 'Nothing beats a daring contract coming home.'],
      contractSet: ['Worth a punt! You don’t win ’em all.', 'Well, that kept everyone awake!'],
      partnerMade: ['Yes! That’s the spirit, partner!', 'Magnificent — knew you’d bring it home!'],
      cheekyTrump: ['Not so fast — I’ll take that one!', 'Snap! Little trump to the rescue.'],
      passedOut: ['All four passed?! Come on, someone live a little!'],
    },
  },
  {
    id: 'priya',
    name: 'Priya',
    title: 'The Sharp Strategist',
    tagline: 'Reads distributions like a book and spots clean lines of play.',
    initials: 'PR',
    avatarColor: '#3e4c7a',
    accentColor: '#88c9b8',
    styleTags: ['Analytical', 'Precise'],
    traits: {
      bidAggression: 0.25,
      preemptiveness: 0.5,
      doubleAppetite: 0.55,
      slamAmbition: 0.7,
      leadStyle: 'textbook',
    },
    banter: {
      greeting: ['Ready for some sharp bridge?', 'Let’s see what puzzles the deck gives us.'],
      bigBid: ['The shape fits nicely here.', 'Numbers look good — pushing up a level.'],
      contractMade: ['Clean line of play — well worked out.', 'Everything fell into place neatly.'],
      contractSet: ['Tough distribution — nice read by the defence.', 'Close one — just a trick shy.'],
      partnerMade: ['Superb timing, partner!', 'Love how you handled the entries there.'],
      cheekyTrump: ['Spotted that void coming.', 'Neatly ruffed!'],
      passedOut: ['Balanced all round — onward to the next board.'],
    },
  },
  {
    id: 'barnaby',
    name: 'Barnaby',
    title: 'The Cautious Regular',
    tagline: 'Prefers safe partscores, warm encouragement, and zero drama.',
    initials: 'BN',
    avatarColor: '#7a5c3e',
    accentColor: '#e7d3a7',
    styleTags: ['Cautious', 'Warm'],
    traits: {
      bidAggression: -0.7,
      preemptiveness: 0.15,
      doubleAppetite: 0.15,
      slamAmbition: 0.2,
      leadStyle: 'passive',
    },
    banter: {
      greeting: ['So glad to be at the table today!', 'No rush at all — let’s enjoy a nice hand.'],
      bigBid: ['Oh my, I actually have a rather nice hand!', 'Stepping out carefully here…'],
      contractMade: ['Oh, splendid! Nice and safe.', 'What a lovely result!'],
      contractSet: ['Not to worry at all, happens to the best of us.', 'Onwards and upwards!'],
      partnerMade: ['You made that look effortless, partner!', 'Wonderful play — couldn’t be happier!'],
      cheekyTrump: ['Oh! Lucky I still had a little trump left.', 'Excuse me, sneaking in with a trump!'],
      passedOut: ['A peaceful pass-out — saves our energy!'],
    },
  },
  {
    id: 'clara',
    name: 'Clara',
    title: 'The Slam Chaser',
    tagline: 'Eyes always sparkling at the sight of Aces and thin games.',
    initials: 'CL',
    avatarColor: '#6d3f6e',
    accentColor: '#f0b8cf',
    styleTags: ['Adventurous', 'Slam-Hungry'],
    traits: {
      bidAggression: 0.55,
      preemptiveness: 0.45,
      doubleAppetite: 0.4,
      slamAmbition: 0.95,
      leadStyle: 'aggressive',
    },
    banter: {
      greeting: ['I feel a slam in the air today!', 'Let’s aim high and have fun!'],
      bigBid: ['Could we have game… or even more?', 'Ooh, look at those controls!'],
      contractMade: ['What a thrill! Worth every bid.', 'Aim high, score high!'],
      contractSet: ['A tiny bit ambitious, perhaps — still fun!', 'Next time the finesse will sit right!'],
      partnerMade: ['Brilliant, partner! What a team!', 'We make the bold ones look easy!'],
      cheekyTrump: ['Just sweeping that right up!', 'Trumped with style!'],
      passedOut: ['Too quiet — let’s deal something juicier!'],
    },
  },
  {
    id: 'nigel',
    name: 'Nigel',
    title: 'The Sly Defender',
    tagline: 'Delights in deceptive leads and a well-timed penalty double.',
    initials: 'NG',
    avatarColor: '#2c4f59',
    accentColor: '#e29e5a',
    styleTags: ['Sly', 'Doubler'],
    traits: {
      bidAggression: 0.15,
      preemptiveness: 0.55,
      doubleAppetite: 0.92,
      slamAmbition: 0.35,
      leadStyle: 'tricky',
    },
    banter: {
      greeting: ['Watch your contracts — I’ve got my red card ready.', 'Always a pleasure, let’s play.'],
      bigBid: ['Hmm… I think we might have something to say about that.', 'Let’s test their nerve.'],
      contractMade: ['Well navigated — tip of the hat to you.', 'Slipped past my trap, nicely done.'],
      contractSet: ['Aha! Thought that looked a level too high.', 'Defence strikes again!'],
      partnerMade: ['Smoothly done, partner. Kept them guessing.', 'Nicely brought home!'],
      cheekyTrump: ['Surprise! Didn’t see that ruff coming, did you?', 'Mine, I believe.'],
      passedOut: ['Nobody fell for anything — redeal!'],
    },
  },
];

export const DEFAULT_TABLE_BOTS = {
  N: 'arthur',
  E: 'dot',
  W: 'priya',
} as const;

export function getBotById(id: string): BotProfile {
  return BOT_CATALOG.find((b) => b.id === id) ?? BOT_CATALOG[0]!;
}

export function pickBanter(bot: BotProfile, category: keyof BotBanter): string {
  const pool = bot.banter[category];
  if (!pool || pool.length === 0) return '';
  return pool[Math.floor(Math.random() * pool.length)]!;
}
