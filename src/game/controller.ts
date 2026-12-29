import { chooseBotCall, explainCall, suggestHumanCall } from '../bridge/bidding';
import { choosePlayCard, suggestHumanCard } from '../bridge/cardPlayAi';
import { cloneHands, dealHands, evaluateHand, sortHand } from '../bridge/cards';
import {
  canClaimAllRemainingTricks,
  determineContract,
  determineTrickWinner,
  getLegalCards,
  isAuctionComplete,
  isAuctionPassedOut,
  isCallLegal,
} from '../bridge/rules';
import {
  createInitialRubberState,
  getChicagoVulnerability,
  getRubberVulnerability,
  scoreHand,
} from '../bridge/scoring';
import {
  formatCall,
  formatContract,
  nextSeat,
  partnerOf,
  rankLabel,
  seatSide,
  strainName,
  type AuctionEntry,
  type Call,
  type Card,
  type Contract,
  type HandScoreBreakdown,
  type RubberState,
  type Seat,
  type Trick,
  type Vulnerability,
} from '../bridge/types';
import { getBotById, pickBanter, type BotBanter, type BotProfile } from '../data/bots';
import {
  loadSettings,
  loadStats,
  recordHandResult,
  recordMatchResult,
  recordPassedOut,
  resetStats,
  saveSettings,
  type BridgeStats,
  type GameSettings,
} from '../storage/stats';
import type { SoundEffects } from '../audio/soundEffects';
import type { TableScene } from '../scene/tableScene';

export type ScreenMode = 'menu' | 'auction' | 'play' | 'handSummary' | 'passedOut';

export interface BanterBubble {
  seat: Seat;
  text: string;
  expiresAt: number;
}

export interface HintBanner {
  text: string;
  suggestedCardId?: string;
  suggestedCall?: Call;
}

interface UndoSnapshot {
  phase: 'auction' | 'play';
  hands: Record<Seat, Card[]>;
  auction: AuctionEntry[];
  completedTricks: Trick[];
  currentTrick: Trick;
  turnSeat: Seat;
  tricksNS: number;
  tricksEW: number;
}

export interface GameStateSnapshot {
  screen: ScreenMode;
  settings: GameSettings;
  stats: BridgeStats;
  bots: Record<'N' | 'E' | 'W', BotProfile>;
  dealer: Seat;
  handNumber: number;
  vulnerability: Vulnerability;
  matchScoreNS: number;
  matchScoreEW: number;
  matchComplete: boolean;
  rubber: RubberState;
  hands: Record<Seat, Card[]>;
  auction: AuctionEntry[];
  contract: Contract | null;
  humanControlsDummy: boolean;
  dummyVisible: boolean;
  turnSeat: Seat;
  currentTrick: Trick;
  completedTricks: Trick[];
  tricksNS: number;
  tricksEW: number;
  lastScore: HandScoreBreakdown | null;
  selectedCardId: string | null;
  hint: HintBanner | null;
  banter: BanterBubble | null;
  canUndo: boolean;
  fastForward: boolean;
  southHcp: number;
}

const SEATS_ORDER: Seat[] = ['N', 'E', 'S', 'W'];

export class BridgeGameController {
  private settings: GameSettings;
  private stats: BridgeStats;

  private screen: ScreenMode = 'menu';
  private dealer: Seat = 'S';
  private handNumber = 1;
  private matchScoreNS = 0;
  private matchScoreEW = 0;
  private matchComplete = false;
  private rubber: RubberState = createInitialRubberState();

  private initialDeal: Record<Seat, Card[]> | null = null;
  private hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  private auction: AuctionEntry[] = [];
  private contract: Contract | null = null;
  private turnSeat: Seat = 'S';
  private currentTrick: Trick = { leadSeat: 'S', cards: [] };
  private completedTricks: Trick[] = [];
  private tricksNS = 0;
  private tricksEW = 0;
  private lastScore: HandScoreBreakdown | null = null;

  private selectedCardId: string | null = null;
  private hint: HintBanner | null = null;
  private banter: BanterBubble | null = null;
  private undoStack: UndoSnapshot[] = [];
  private fastForward = false;

  private pendingTimers: number[] = [];
  private listeners = new Set<(state: GameStateSnapshot) => void>();

  constructor(
    private tableScene: TableScene,
    private sfx: SoundEffects,
  ) {
    this.settings = loadSettings();
    this.stats = loadStats();
    this.sfx.setMuted(this.settings.muted);
    this.tableScene.setFourColorDeck(this.settings.fourColorDeck);
    this.tableScene.setAnimationSpeed(this.settings.gameSpeed);
    this.tableScene.setDummyTapHandler((seat, cardId, isTouch) => {
      this.handleCardTap(seat, cardId, isTouch);
    });
  }

  private speedTiming() {
    if (this.fastForward) {
      return {
        bidMs: 280,
        leadStartMs: 260,
        playMs: 220,
        trickPauseMs: 360,
        nextTrickMs: 180,
        singletonMs: 220,
      };
    }
    switch (this.settings.gameSpeed) {
      case 'brisk':
        return {
          bidMs: 520,
          leadStartMs: 480,
          playMs: 460,
          trickPauseMs: 780,
          nextTrickMs: 300,
          singletonMs: 300,
        };
      case 'normal':
        return {
          bidMs: 850,
          leadStartMs: 780,
          playMs: 740,
          trickPauseMs: 1250,
          nextTrickMs: 450,
          singletonMs: 460,
        };
      case 'relaxed':
      default:
        return {
          bidMs: 1250,
          leadStartMs: 1150,
          playMs: 1080,
          trickPauseMs: 1900,
          nextTrickMs: 680,
          singletonMs: 680,
        };
    }
  }

  subscribe(fn: (state: GameStateSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.syncSideDummy3D();
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  private syncSideDummy3D(): void {
    const dummySeat = this.getVisibleDummySeat();
    if (
      this.screen === 'play' &&
      this.contract &&
      (dummySeat === 'N' || dummySeat === 'E' || dummySeat === 'W') &&
      this.hands[dummySeat].length > 0
    ) {
      const canPlayDummy =
        dummySeat === 'N' &&
        this.turnSeat === 'N' &&
        this.isHumanControlledSeat('N');
      const legalIds = canPlayDummy
        ? new Set(getLegalCards(this.hands.N, this.currentTrick).map((c) => c.id))
        : undefined;

      this.tableScene.setDummyHand({
        seat: dummySeat,
        cards: this.hands[dummySeat],
        trumpStrain: this.contract.strain,
        interactive: canPlayDummy,
        legalIds,
        selectedCardId: canPlayDummy ? this.selectedCardId : null,
        hintedCardId: canPlayDummy ? (this.hint?.suggestedCardId ?? null) : null,
      });
    } else {
      this.tableScene.setDummyHand(null);
    }
  }

  private clearTimers(): void {
    for (const id of this.pendingTimers) window.clearTimeout(id);
    this.pendingTimers = [];
  }

  private schedule(ms: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.pendingTimers = this.pendingTimers.filter((t) => t !== id);
      fn();
    }, ms);
    this.pendingTimers.push(id);
  }

  private getBots(): Record<'N' | 'E' | 'W', BotProfile> {
    return {
      N: getBotById(this.settings.partnerId),
      E: getBotById(this.settings.eastId),
      W: getBotById(this.settings.westId),
    };
  }

  private getVulnerability(): Vulnerability {
    if (this.settings.matchFormat === 'chicago') {
      return getChicagoVulnerability(this.handNumber);
    }
    if (this.settings.matchFormat === 'rubber') {
      return getRubberVulnerability(this.rubber);
    }
    return { NS: false, EW: false };
  }

  /** Whether the human player directly controls the given seat during card play. */
  isHumanControlledSeat(seat: Seat): boolean {
    if (this.screen === 'auction') return seat === 'S';
    if (this.screen !== 'play' || !this.contract) return false;

    if (this.contract.side === 'NS') {
      if (this.settings.humanAlwaysDeclares) {
        return seat === 'S' || seat === 'N';
      }
      // Authentic Bridge: if North declared, South is Dummy (North bot plays both hands)
      if (this.contract.declarer === 'S') {
        return seat === 'S' || seat === 'N';
      }
      return false;
    }

    // EW is declaring — human defends from South!
    return seat === 'S';
  }

  private isDummyVisible(): boolean {
    if (this.screen !== 'play' || !this.contract) return false;
    // Dummy faces up right after the opening lead is played!
    return this.completedTricks.length > 0 || this.currentTrick.cards.length >= 1;
  }

  /** Seat whose hand should be shown face-up as Dummy at the top/side. */
  getVisibleDummySeat(): Seat | null {
    if (!this.contract || !this.isDummyVisible()) return null;
    if (this.contract.side === 'NS' && this.settings.humanAlwaysDeclares) {
      return 'N';
    }
    return this.contract.dummy;
  }

  getSnapshot(): GameStateSnapshot {
    const bots = this.getBots();
    const humanControlsDummy =
      this.contract !== null &&
      this.contract.side === 'NS' &&
      (this.settings.humanAlwaysDeclares || this.contract.declarer === 'S');

    return {
      screen: this.screen,
      settings: { ...this.settings },
      stats: this.stats,
      bots,
      dealer: this.dealer,
      handNumber: this.handNumber,
      vulnerability: this.getVulnerability(),
      matchScoreNS: this.matchScoreNS,
      matchScoreEW: this.matchScoreEW,
      matchComplete: this.matchComplete,
      rubber: { ...this.rubber },
      hands: this.hands,
      auction: [...this.auction],
      contract: this.contract,
      humanControlsDummy,
      dummyVisible: this.isDummyVisible(),
      turnSeat: this.turnSeat,
      currentTrick: {
        leadSeat: this.currentTrick.leadSeat,
        cards: [...this.currentTrick.cards],
        winner: this.currentTrick.winner,
      },
      completedTricks: [...this.completedTricks],
      tricksNS: this.tricksNS,
      tricksEW: this.tricksEW,
      lastScore: this.lastScore,
      selectedCardId: this.selectedCardId,
      hint: this.hint,
      banter: this.banter && this.banter.expiresAt > Date.now() ? this.banter : null,
      canUndo: this.settings.allowUndo && this.undoStack.length > 0 && (this.screen === 'auction' || this.screen === 'play'),
      fastForward: this.fastForward,
      southHcp: evaluateHand(this.hands.S).hcp,
    };
  }

  updateSettings(patch: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.sfx.setMuted(this.settings.muted);
    this.tableScene.setFourColorDeck(this.settings.fourColorDeck);
    this.tableScene.setAnimationSpeed(this.settings.gameSpeed);
    if (this.settings.quietBanter) {
      this.banter = null;
    }
    this.emit();
  }

  resetAllStats(): void {
    this.stats = resetStats();
    this.emit();
  }

  returnToMenu(): void {
    this.clearTimers();
    this.tableScene.clearTableCards();
    this.tableScene.setContractWatermark(null);
    this.tableScene.setCameraMode('orbit');
    this.screen = 'menu';
    this.hint = null;
    this.banter = null;
    this.selectedCardId = null;
    this.fastForward = false;
    this.emit();
  }

  startNewMatch(): void {
    this.sfx.unlock();
    this.clearTimers();
    this.handNumber = 1;
    this.matchScoreNS = 0;
    this.matchScoreEW = 0;
    this.matchComplete = false;
    this.rubber = createInitialRubberState();
    this.dealer = SEATS_ORDER[Math.floor(Math.random() * 4)]!;
    this.beginHand(false);
    this.showBotBanter('N', 'greeting');
  }

  nextHand(): void {
    if (this.matchComplete || this.settings.matchFormat === 'single') {
      this.startNewMatch();
      return;
    }
    this.handNumber++;
    this.dealer = nextSeat(this.dealer);
    this.beginHand(false);
  }

  replaySameDeal(): void {
    if (!this.initialDeal) {
      this.beginHand(false);
      return;
    }
    this.beginHand(true);
  }

  redealPassedOut(): void {
    this.dealer = nextSeat(this.dealer);
    this.beginHand(false);
  }

  private beginHand(reuseDeal: boolean): void {
    this.clearTimers();
    this.tableScene.clearTableCards();
    this.tableScene.setContractWatermark(null);
    this.tableScene.setCameraMode('topdown');
    this.sfx.play('card-shuffle');

    if (reuseDeal && this.initialDeal) {
      this.hands = cloneHands(this.initialDeal);
    } else {
      const dealt = dealHands(Math.random, this.settings.favourableHands);
      this.initialDeal = cloneHands(dealt);
      this.hands = dealt;
    }

    this.auction = [];
    this.contract = null;
    this.completedTricks = [];
    this.tricksNS = 0;
    this.tricksEW = 0;
    this.lastScore = null;
    this.selectedCardId = null;
    this.hint = null;
    this.undoStack = [];
    this.fastForward = false;
    this.turnSeat = this.dealer;
    this.currentTrick = { leadSeat: this.dealer, cards: [] };
    this.screen = 'auction';

    this.emit();
    this.stepTurnIfBot();
  }

  private showBotBanter(seat: 'N' | 'E' | 'W', category: keyof BotBanter): void {
    if (this.settings.quietBanter) return;
    const bots = this.getBots();
    const text = pickBanter(bots[seat], category);
    if (!text) return;
    this.banter = {
      seat,
      text,
      expiresAt: Date.now() + 4500,
    };
    this.emit();
    this.schedule(4600, () => {
      if (this.banter && this.banter.expiresAt <= Date.now()) {
        this.banter = null;
        this.emit();
      }
    });
  }

  private pushUndoSnapshot(): void {
    if (this.screen !== 'auction' && this.screen !== 'play') return;
    this.undoStack.push({
      phase: this.screen,
      hands: cloneHands(this.hands),
      auction: [...this.auction],
      completedTricks: this.completedTricks.map((t) => ({
        leadSeat: t.leadSeat,
        cards: [...t.cards],
        winner: t.winner,
      })),
      currentTrick: {
        leadSeat: this.currentTrick.leadSeat,
        cards: [...this.currentTrick.cards],
        winner: this.currentTrick.winner,
      },
      turnSeat: this.turnSeat,
      tricksNS: this.tricksNS,
      tricksEW: this.tricksEW,
    });
    if (this.undoStack.length > 24) this.undoStack.shift();
  }

  undo(): void {
    if (!this.settings.allowUndo || this.undoStack.length === 0) return;
    this.clearTimers();
    const snap = this.undoStack.pop()!;
    this.screen = snap.phase;
    this.hands = cloneHands(snap.hands);
    this.auction = [...snap.auction];
    this.completedTricks = snap.completedTricks;
    this.currentTrick = snap.currentTrick;
    this.turnSeat = snap.turnSeat;
    this.tricksNS = snap.tricksNS;
    this.tricksEW = snap.tricksEW;
    this.selectedCardId = null;
    this.hint = null;

    // Rebuild 3D table cards to match restored currentTrick
    this.tableScene.clearTableCards();
    for (const p of this.currentTrick.cards) {
      this.tableScene.playCardToTable(p.seat, p.card);
    }

    this.sfx.play('card-deal', 0.8);
    this.emit();
  }

  submitHumanCall(call: Call): void {
    if (this.screen !== 'auction' || this.turnSeat !== 'S') return;
    if (!isCallLegal(this.auction, 'S', call)) return;
    this.sfx.unlock();
    this.pushUndoSnapshot();
    this.hint = null;
    this.applyCall('S', call);
  }

  private applyCall(seat: Seat, call: Call): void {
    const meaning = explainCall(this.auction, seat, call, this.settings.biddingSystem);
    this.auction.push({ seat, call, meaning });
    this.sfx.play('bid-click', call.type === 'pass' ? 0.65 : 1);

    // Occasional banter on bold bids or doubles
    if (seat !== 'S') {
      if (
        (call.type === 'double' || (call.type === 'bid' && call.level >= 4)) &&
        Math.random() < 0.55
      ) {
        this.showBotBanter(seat, 'bigBid');
      }
    }

    if (isAuctionComplete(this.auction)) {
      if (isAuctionPassedOut(this.auction)) {
        recordPassedOut(this.stats);
        this.screen = 'passedOut';
        this.tableScene.setCameraMode('orbit');
        this.showBotBanter('E', 'passedOut');
        this.emit();
        return;
      }

      const contract = determineContract(this.auction)!;
      this.contract = contract;
      this.tableScene.setContractWatermark(contract);
      this.screen = 'play';
      const openingLeader = nextSeat(contract.declarer);
      this.turnSeat = openingLeader;
      this.currentTrick = { leadSeat: openingLeader, cards: [] };
      this.undoStack = []; // Fresh undo stack for card play
      this.hint = null;
      this.emit();
      this.schedule(this.speedTiming().leadStartMs, () => this.stepTurnIfBot());
      return;
    }

    this.turnSeat = nextSeat(seat);
    this.emit();
    this.stepTurnIfBot();
  }

  handleCardTap(seat: Seat, cardId: string, isTouch: boolean): void {
    if (this.screen !== 'play' || !this.contract) return;
    if (seat !== this.turnSeat || !this.isHumanControlledSeat(seat)) return;

    const hand = this.hands[seat];
    const legal = getLegalCards(hand, this.currentTrick);
    const chosen = legal.find((c) => c.id === cardId);
    if (!chosen) return;

    this.sfx.unlock();

    // Two-tap safeguard on touch devices when enabled
    if (isTouch && this.settings.twoTapMobile && this.selectedCardId !== cardId) {
      this.selectedCardId = cardId;
      this.sfx.play('card-deal', 0.5);
      this.emit();
      return;
    }

    this.selectedCardId = null;
    this.hint = null;
    this.pushUndoSnapshot();
    this.playCard(seat, chosen);
  }

  private playCard(seat: Seat, card: Card): void {
    if (!this.contract) return;
    const hand = this.hands[seat];
    const idx = hand.findIndex((c) => c.id === card.id);
    if (idx === -1) return;

    hand.splice(idx, 1);
    this.hands[seat] = sortHand(hand);
    this.currentTrick.cards.push({ seat, card });
    this.syncSideDummy3D();
    this.tableScene.playCardToTable(seat, card);
    this.sfx.play('card-play');

    // Cheeky ruff banter when a bot trumps a side suit!
    if (
      seat !== 'S' &&
      this.contract.strain !== 'NT' &&
      this.currentTrick.cards.length > 1 &&
      card.suit === this.contract.strain &&
      this.currentTrick.cards[0]!.card.suit !== this.contract.strain &&
      Math.random() < 0.45
    ) {
      this.showBotBanter(seat, 'cheekyTrump');
    }

    // Complete trick after 4 cards
    if (this.currentTrick.cards.length === 4) {
      const winner = determineTrickWinner(this.currentTrick, this.contract.strain);
      this.currentTrick.winner = winner;
      if (seatSide(winner) === 'NS') this.tricksNS++;
      else this.tricksEW++;

      this.emit();

      const timing = this.speedTiming();
      this.schedule(timing.trickPauseMs, () => {
        this.completedTricks.push({
          leadSeat: this.currentTrick.leadSeat,
          cards: [...this.currentTrick.cards],
          winner,
        });
        this.tableScene.sweepTrickToWinner(winner);
        this.sfx.play('trick-collect');

        if (this.completedTricks.length === 13) {
          this.schedule(580, () => this.finishHand());
          return;
        }

        this.currentTrick = { leadSeat: winner, cards: [] };
        this.turnSeat = winner;
        this.emit();
        this.schedule(timing.nextTrickMs, () => this.stepTurnIfBot());
      });
      return;
    }

    this.turnSeat = nextSeat(seat);
    this.emit();
    this.stepTurnIfBot();
  }

  private stepTurnIfBot(): void {
    const timing = this.speedTiming();

    if (this.screen === 'auction') {
      if (this.turnSeat === 'S') return;
      const seat = this.turnSeat;
      const bots = this.getBots();
      const bot = bots[seat];
      this.schedule(timing.bidMs, () => {
        if (this.screen !== 'auction' || this.turnSeat !== seat) return;
        const call = chooseBotCall(
          this.hands[seat],
          this.auction,
          seat,
          this.settings.biddingSystem,
          bot,
          this.settings.difficulty,
        );
        this.applyCall(seat, call);
      });
      return;
    }

    if (this.screen === 'play' && this.contract) {
      const seat = this.turnSeat;
      if (this.isHumanControlledSeat(seat)) {
        // Optional auto-play forced singleton when following suit
        if (this.settings.autoPlaySingleton && this.currentTrick.cards.length > 0) {
          const legal = getLegalCards(this.hands[seat], this.currentTrick);
          if (legal.length === 1) {
            this.schedule(timing.singletonMs, () => {
              if (this.screen !== 'play' || this.turnSeat !== seat) return;
              const checkLegal = getLegalCards(this.hands[seat], this.currentTrick);
              if (checkLegal.length === 1) {
                this.playCard(seat, checkLegal[0]!);
              }
            });
          }
        }
        return;
      }

      const bots = this.getBots();
      const bot = seat === 'S' ? bots.N : bots[seat];
      const dummySeat = this.contract.dummy;
      const dummyHand = this.isDummyVisible() ? this.hands[dummySeat] : null;

      this.schedule(timing.playMs, () => {
        if (this.screen !== 'play' || this.turnSeat !== seat || !this.contract) return;
        const { card } = choosePlayCard(
          this.hands[seat],
          dummyHand,
          this.currentTrick,
          this.completedTricks,
          seat,
          this.contract,
          this.auction,
          bot,
          this.settings.difficulty,
        );
        this.playCard(seat, card);
      });
    }
  }

  requestHint(): void {
    if (!this.settings.showHints) return;
    this.sfx.unlock();

    if (this.screen === 'auction' && this.turnSeat === 'S') {
      const { call, reason } = suggestHumanCall(
        this.hands.S,
        this.auction,
        'S',
        this.settings.biddingSystem,
      );
      this.hint = {
        text: `Suggested bid: ${formatCall(call)} — ${reason}`,
        suggestedCall: call,
      };
      this.emit();
      return;
    }

    if (this.screen === 'play' && this.contract && this.isHumanControlledSeat(this.turnSeat)) {
      const seat = this.turnSeat;
      const partnerSeat = partnerOf(seat);
      const dummyHand = this.isDummyVisible() ? this.hands[partnerSeat] : null;
      const { card, reason } = suggestHumanCard(
        this.hands[seat],
        dummyHand,
        this.currentTrick,
        this.completedTricks,
        seat,
        this.contract,
        this.auction,
      );
      this.hint = {
        text: `Try ${rankLabel(card.rank)} of ${strainName(card.suit)} — ${reason}`,
        suggestedCardId: card.id,
      };
      this.emit();
    }
  }

  attemptClaim(): { accepted: boolean; message: string } {
    if (this.screen !== 'play' || !this.contract) {
      return { accepted: false, message: 'No active hand to claim.' };
    }
    if (this.currentTrick.cards.length !== 0) {
      return { accepted: false, message: 'Finish the current trick before claiming.' };
    }
    const result = canClaimAllRemainingTricks(
      this.hands,
      this.turnSeat,
      this.contract.strain,
      'NS',
    );
    if (!result.allowed) {
      return { accepted: false, message: result.reason };
    }

    this.clearTimers();
    const remaining = 13 - this.completedTricks.length;
    this.tricksNS += remaining;
    this.hands = { N: [], E: [], S: [], W: [] };
    this.tableScene.clearTableCards();
    this.finishHand();
    return { accepted: true, message: result.reason };
  }

  toggleFastForward(): void {
    this.fastForward = !this.fastForward;
    this.emit();
  }

  private finishHand(): void {
    if (!this.contract) return;
    const contract = this.contract;
    const vul = this.getVulnerability();
    const declarerTricks = contract.side === 'NS' ? this.tricksNS : this.tricksEW;

    const breakdown = scoreHand(
      contract,
      declarerTricks,
      vul,
      this.settings.matchFormat,
      this.settings.matchFormat === 'rubber' ? this.rubber : undefined,
    );

    this.lastScore = breakdown;
    this.matchScoreNS += breakdown.totalNS;
    this.matchScoreEW += breakdown.totalEW;

    recordHandResult(this.stats, {
      contract: formatContract(contract),
      declarerSide: contract.side,
      tricksWon: breakdown.tricksWon,
      tricksNeeded: breakdown.tricksNeeded,
      made: breakdown.made,
      pointsNS: breakdown.totalNS,
      pointsEW: breakdown.totalEW,
      isSlam: breakdown.isSlam,
      isGrandSlam: breakdown.isGrandSlam,
      doubled: breakdown.doubled,
      partnerId: this.settings.partnerId,
      westId: this.settings.westId,
      eastId: this.settings.eastId,
      format: this.settings.matchFormat,
    });

    // Check match completion
    const isMatchDone =
      this.settings.matchFormat === 'single' ||
      (this.settings.matchFormat === 'chicago' && this.handNumber >= 4) ||
      (this.settings.matchFormat === 'rubber' && this.rubber.complete);

    if (isMatchDone) {
      this.matchComplete = true;
      if (this.settings.matchFormat !== 'single') {
        recordMatchResult(this.stats, this.matchScoreNS, this.matchScoreEW);
      }
    }

    const nsWonHand = breakdown.totalNS > breakdown.totalEW;
    this.sfx.play(nsWonHand ? 'hand-win' : 'hand-loss');
    this.tableScene.setCameraMode('orbit');
    this.screen = 'handSummary';
    this.hint = null;
    this.selectedCardId = null;
    this.fastForward = false;

    if (nsWonHand) {
      this.showBotBanter('N', contract.side === 'NS' ? 'partnerMade' : 'contractMade');
    } else {
      this.showBotBanter('E', 'contractSet');
    }

    this.emit();
  }
}
