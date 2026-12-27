import { describe, expect, test } from 'bun:test';
import { packSfxBundle, stripId3Tags, unpackSfxBundle } from '../src/audio/sfxBundle';
import { chooseBotCall, explainCall } from '../src/bridge/bidding';
import { getNumberCardPips, isCourtRank } from '../src/bridge/cardPips';
import { choosePlayCard } from '../src/bridge/cardPlayAi';
import { createDeck, dealHands, evaluateHand } from '../src/bridge/cards';
import {
  canClaimAllRemainingTricks,
  determineContract,
  determineTrickWinner,
  getLegalCards,
  isAuctionComplete,
  isAuctionPassedOut,
  isCallLegal,
} from '../src/bridge/rules';
import {
  createInitialRubberState,
  getChicagoVulnerability,
  scoreHand,
} from '../src/bridge/scoring';
import { nextSeat, type AuctionEntry, type Card, type Contract, type Seat, type Trick } from '../src/bridge/types';
import { BOT_CATALOG, getBotById } from '../src/data/bots';
import { createEmptyStats, recordHandResult } from '../src/storage/stats';

function c(rank: Card['rank'], suit: Card['suit']): Card {
  const lbl = rank === 14 ? 'A' : rank === 13 ? 'K' : rank === 12 ? 'Q' : rank === 11 ? 'J' : String(rank);
  return { rank, suit, id: `${lbl}${suit}` };
}

describe('Cards & Dealing', () => {
  test('creates a valid 52-card deck and deals 13 cards per seat', () => {
    const deck = createDeck();
    expect(deck.length).toBe(52);
    expect(new Set(deck.map((x) => x.id)).size).toBe(52);

    const deal = dealHands();
    const allIds = [...deal.N, ...deal.E, ...deal.S, ...deal.W].map((x) => x.id);
    expect(allIds.length).toBe(52);
    expect(new Set(allIds).size).toBe(52);
  });

  test('evaluates HCP and balanced shape accurately', () => {
    const hand: Card[] = [
      c(14, 'S'), c(13, 'S'), c(8, 'S'), c(3, 'S'),
      c(12, 'H'), c(9, 'H'), c(4, 'H'),
      c(11, 'D'), c(7, 'D'), c(2, 'D'),
      c(14, 'C'), c(6, 'C'), c(5, 'C'),
    ];
    const ev = evaluateHand(hand);
    expect(ev.hcp).toBe(14); // A(4)+K(3)+Q(2)+J(1)+A(4)
    expect(ev.balanced).toBe(true);
    expect(ev.suitLengths.S).toBe(4);
  });

  test('matches exact pip count to face value for ranks 2..10', () => {
    for (let r = 2; r <= 10; r++) {
      const pips = getNumberCardPips(r as Card['rank']);
      expect(pips).not.toBeNull();
      expect(pips!.length).toBe(r);
    }
    expect(isCourtRank(11)).toBe(true);
    expect(isCourtRank(12)).toBe(true);
    expect(isCourtRank(13)).toBe(true);
    expect(getNumberCardPips(14)).toBeNull();
  });
});

describe('Auction Rules & Contract Determination', () => {
  test('detects passed-out hand after 4 passes', () => {
    const auction: AuctionEntry[] = [
      { seat: 'N', call: { type: 'pass' }, meaning: '' },
      { seat: 'E', call: { type: 'pass' }, meaning: '' },
      { seat: 'S', call: { type: 'pass' }, meaning: '' },
      { seat: 'W', call: { type: 'pass' }, meaning: '' },
    ];
    expect(isAuctionComplete(auction)).toBe(true);
    expect(isAuctionPassedOut(auction)).toBe(true);
    expect(determineContract(auction)).toBeNull();
  });

  test('enforces strictly increasing bids and double/redouble legality', () => {
    const auction: AuctionEntry[] = [
      { seat: 'N', call: { type: 'bid', level: 1, strain: 'H' }, meaning: '' },
    ];
    expect(isCallLegal(auction, 'E', { type: 'bid', level: 1, strain: 'D' })).toBe(false);
    expect(isCallLegal(auction, 'E', { type: 'bid', level: 1, strain: 'H' })).toBe(false);
    expect(isCallLegal(auction, 'E', { type: 'bid', level: 1, strain: 'S' })).toBe(true);
    expect(isCallLegal(auction, 'E', { type: 'double' })).toBe(true);
    expect(isCallLegal(auction, 'E', { type: 'redouble' })).toBe(false);

    auction.push({ seat: 'E', call: { type: 'double' }, meaning: '' });
    expect(isCallLegal(auction, 'S', { type: 'double' })).toBe(false);
    expect(isCallLegal(auction, 'S', { type: 'redouble' })).toBe(true);
  });

  test('assigns declarer to the FIRST player on the winning side who named the strain', () => {
    const auction: AuctionEntry[] = [
      { seat: 'N', call: { type: 'bid', level: 1, strain: 'H' }, meaning: '' },
      { seat: 'E', call: { type: 'pass' }, meaning: '' },
      { seat: 'S', call: { type: 'bid', level: 4, strain: 'H' }, meaning: '' },
      { seat: 'W', call: { type: 'pass' }, meaning: '' },
      { seat: 'N', call: { type: 'pass' }, meaning: '' },
      { seat: 'E', call: { type: 'pass' }, meaning: '' },
    ];
    const contract = determineContract(auction);
    expect(contract).not.toBeNull();
    expect(contract!.declarer).toBe('N');
    expect(contract!.dummy).toBe('S');
    expect(contract!.level).toBe(4);
    expect(contract!.strain).toBe('H');
  });
});

describe('Trick Play & Claim Rules', () => {
  test('must follow suit if possible and trumps beat led suit', () => {
    const hand = [c(14, 'S'), c(5, 'H'), c(2, 'H')];
    const trick: Trick = { leadSeat: 'W', cards: [{ seat: 'W', card: c(13, 'H') }] };
    const legal = getLegalCards(hand, trick);
    expect(legal.map((x) => x.id)).toEqual(['5H', '2H']);

    const fullTrick: Trick = {
      leadSeat: 'W',
      cards: [
        { seat: 'W', card: c(14, 'D') },
        { seat: 'N', card: c(2, 'S') }, // ruff!
        { seat: 'E', card: c(13, 'D') },
        { seat: 'S', card: c(12, 'D') },
      ],
    };
    expect(determineTrickWinner(fullTrick, 'S')).toBe('N');
    expect(determineTrickWinner(fullTrick, 'NT')).toBe('W');
  });

  test('accepts guaranteed claim and rejects risky claim', () => {
    const sureHands: Record<Seat, Card[]> = {
      N: [c(14, 'S'), c(13, 'S')],
      S: [c(14, 'H'), c(13, 'H')],
      E: [c(4, 'S'), c(3, 'H')],
      W: [c(5, 'S'), c(2, 'H')],
    };
    expect(canClaimAllRemainingTricks(sureHands, 'S', 'NT', 'NS').allowed).toBe(true);

    const riskyHands: Record<Seat, Card[]> = {
      N: [c(12, 'S'), c(9, 'S')],
      S: [c(11, 'H'), c(8, 'H')],
      E: [c(14, 'S'), c(14, 'H')],
      W: [c(13, 'S'), c(13, 'H')],
    };
    expect(canClaimAllRemainingTricks(riskyHands, 'S', 'NT', 'NS').allowed).toBe(false);
  });
});

describe('Contract Bridge Scoring', () => {
  test('scores non-vulnerable 4H made exactly in Chicago as 420 (120 + 300)', () => {
    const contract: Contract = {
      level: 4,
      strain: 'H',
      declarer: 'S',
      dummy: 'N',
      doubled: 0,
      side: 'NS',
    };
    const res = scoreHand(contract, 10, getChicagoVulnerability(1), 'chicago');
    expect(res.made).toBe(true);
    expect(res.trickPoints).toBe(120);
    expect(res.bonusPoints).toBe(300);
    expect(res.totalNS).toBe(420);
  });

  test('scores vulnerable small slam 6NT made as 1440 (190 + 500 + 750)', () => {
    const contract: Contract = {
      level: 6,
      strain: 'NT',
      declarer: 'S',
      dummy: 'N',
      doubled: 0,
      side: 'NS',
    };
    const res = scoreHand(contract, 12, { NS: true, EW: false }, 'chicago');
    expect(res.totalNS).toBe(1440);
    expect(res.isSlam).toBe(true);
  });

  test('tracks Rubber Bridge games and awards 700 rubber bonus on 2-0 sweep', () => {
    const rubber = createInitialRubberState();
    const contract: Contract = {
      level: 3,
      strain: 'NT',
      declarer: 'S',
      dummy: 'N',
      doubled: 0,
      side: 'NS',
    };
    scoreHand(contract, 9, { NS: false, EW: false }, 'rubber', rubber);
    expect(rubber.gamesNS).toBe(1);
    expect(rubber.complete).toBe(false);

    const second = scoreHand(contract, 9, { NS: true, EW: false }, 'rubber', rubber);
    expect(rubber.gamesNS).toBe(2);
    expect(rubber.complete).toBe(true);
    expect(rubber.winner).toBe('NS');
    expect(second.bonusPoints).toBe(700);
  });
});

describe('Bidding Systems, Bots & Full Hand AI Simulation', () => {
  test('Acol opens 1NT with 13 HCP balanced, while SAYC opens a suit', () => {
    const hand: Card[] = [
      c(14, 'S'), c(12, 'S'), c(7, 'S'), c(3, 'S'),
      c(13, 'H'), c(8, 'H'), c(4, 'H'),
      c(14, 'D'), c(6, 'D'), c(2, 'D'),
      c(9, 'C'), c(5, 'C'), c(4, 'C'),
    ]; // 13 HCP, balanced 4-3-3-3
    const arthur = getBotById('arthur');
    const acolCall = chooseBotCall(hand, [], 'S', 'acol', arthur, 'club');
    const saycCall = chooseBotCall(hand, [], 'S', 'sayc', arthur, 'club');

    expect(acolCall).toEqual({ type: 'bid', level: 1, strain: 'NT' });
    expect(saycCall.type).toBe('bid');
    if (saycCall.type === 'bid') expect(saycCall.strain).not.toBe('NT');

    const tip = explainCall([], 'S', acolCall, 'acol');
    expect(tip).toContain('12–14');
  });

  test('plays a complete 13-trick hand across all 4 bot seats with 100% legal moves', () => {
    const hands = dealHands();
    const contract: Contract = {
      level: 3,
      strain: 'NT',
      declarer: 'S',
      dummy: 'N',
      doubled: 0,
      side: 'NS',
    };
    const bots = {
      N: BOT_CATALOG[0]!,
      E: BOT_CATALOG[1]!,
      S: BOT_CATALOG[2]!,
      W: BOT_CATALOG[3]!,
    };
    const completed: Trick[] = [];
    let lead: Seat = 'W';

    for (let t = 0; t < 13; t++) {
      const trick: Trick = { leadSeat: lead, cards: [] };
      let seat = lead;
      for (let i = 0; i < 4; i++) {
        const legal = getLegalCards(hands[seat], trick);
        const { card } = choosePlayCard(
          hands[seat],
          hands.N,
          trick,
          completed,
          seat,
          contract,
          [],
          bots[seat],
          'hard',
        );
        expect(legal.some((l) => l.id === card.id)).toBe(true);
        hands[seat] = hands[seat].filter((x) => x.id !== card.id);
        trick.cards.push({ seat, card });
        seat = nextSeat(seat);
      }
      lead = determineTrickWinner(trick, contract.strain);
      trick.winner = lead;
      completed.push(trick);
    }

    expect(completed.length).toBe(13);
    expect(hands.N.length + hands.E.length + hands.S.length + hands.W.length).toBe(0);
  });
});

describe('SFX Bundle & Stats Persistence', () => {
  test('packs and unpacks MSFX bundle and strips ID3 headers losslessly', () => {
    const fakeId3 = new Uint8Array([
      0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04,
      0x01, 0x02, 0x03, 0x04,
      0xff, 0xfb, 0x90, 0x00,
    ]);
    const stripped = stripId3Tags(fakeId3);
    expect(Array.from(stripped)).toEqual([0xff, 0xfb, 0x90, 0x00]);

    const packed = packSfxBundle([{ file: 'card-play.mp3', bytes: stripped }]);
    const unpacked = unpackSfxBundle(packed.buffer as ArrayBuffer);
    expect(Array.from(new Uint8Array(unpacked.get('card-play.mp3')!))).toEqual([0xff, 0xfb, 0x90, 0x00]);
  });

  test('records hand results, streaks, per-bot stats, and 20-hand history cap', () => {
    const st = createEmptyStats();
    for (let i = 0; i < 25; i++) {
      recordHandResult(st, {
        contract: '4♥',
        declarerSide: 'NS',
        tricksWon: 10,
        tricksNeeded: 10,
        made: true,
        pointsNS: 420,
        pointsEW: 0,
        isSlam: false,
        isGrandSlam: false,
        doubled: 0,
        partnerId: 'arthur',
        westId: 'dot',
        eastId: 'priya',
        format: 'chicago',
      });
    }
    expect(st.handsPlayed).toBe(25);
    expect(st.declarerMade).toBe(25);
    expect(st.bestWinStreak).toBe(25);
    expect(st.byBot.arthur?.winsAsPartner).toBe(25);
    expect(st.byBot.dot?.winsAgainst).toBe(25);
    expect(st.recentHands.length).toBe(20);
  });
});
