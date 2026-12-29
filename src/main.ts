import { SoundEffects } from './audio/soundEffects';
import { explainCall } from './bridge/bidding';
import { getNumberCardPips, isCourtRank } from './bridge/cardPips';
import { getAlternatingDummySuitOrder } from './bridge/cards';
import { getLegalCards, isCallLegal } from './bridge/rules';
import {
  formatCall,
  formatContract,
  rankLabel,
  STRAINS,
  strainSymbol,
  type BidLevel,
  type BiddingSystem,
  type Call,
  type Card,
  type Difficulty,
  type MatchFormat,
  type Seat,
} from './bridge/types';
import { BOT_CATALOG, type BotProfile } from './data/bots';
import { BridgeGameController, type GameStateSnapshot } from './game/controller';
import { TableScene } from './scene/tableScene';
import type { GameSpeed } from './storage/stats';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

// Progressive enhancement fallback for <dialog closedby="any"> on browsers without native support (Safari)
function installDialogLightDismissFallback(): void {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e: PointerEvent, dialog: HTMLDialogElement): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

const canvas = byId<HTMLCanvasElement>('scene-canvas');
const tableScene = new TableScene(canvas);
const sfx = new SoundEffects();
sfx.preload();

const controller = new BridgeGameController(tableScene, sfx);

// DOM elements
const menuScreen = byId<HTMLElement>('menu-screen');
const tableHud = byId<HTMLElement>('table-hud');
const feltWindow = byId<HTMLElement>('felt-window');
const sideColW = byId<HTMLElement>('side-col-W');
const sideColE = byId<HTMLElement>('side-col-E');
const summaryScreen = byId<HTMLElement>('summary-screen');

const selectPartner = byId<HTMLSelectElement>('select-partner');
const selectWest = byId<HTMLSelectElement>('select-west');
const selectEast = byId<HTMLSelectElement>('select-east');
const metaPartner = byId<HTMLElement>('meta-partner');
const metaWest = byId<HTMLElement>('meta-west');
const metaEast = byId<HTMLElement>('meta-east');
const segFormat = byId<HTMLElement>('seg-format');
const segDifficulty = byId<HTMLElement>('seg-difficulty');

const hudMatchInfo = byId<HTMLElement>('hud-match-info');
const hudVul = byId<HTMLElement>('hud-vul');
const hudContract = byId<HTMLElement>('hud-contract');
const hudScore = byId<HTMLElement>('hud-score');
const btnLastTrick = byId<HTMLButtonElement>('btn-last-trick');
const btnHint = byId<HTMLButtonElement>('btn-hint');
const btnUndo = byId<HTMLButtonElement>('btn-undo');
const btnClaim = byId<HTMLButtonElement>('btn-claim');
const btnFastForward = byId<HTMLButtonElement>('btn-fast-forward');
const btnMute = byId<HTMLButtonElement>('btn-mute');

const hintBanner = byId<HTMLElement>('hint-banner');
const toastBanner = byId<HTMLElement>('toast-banner');
const lastTrickPanel = byId<HTMLElement>('last-trick-panel');
const lastTrickTitle = byId<HTMLElement>('last-trick-title');
const lastTrickCards = byId<HTMLElement>('last-trick-cards');

const badgeN = byId<HTMLElement>('badge-N');
const badgeW = byId<HTMLElement>('badge-W');
const badgeE = byId<HTMLElement>('badge-E');

const dummyDockN = byId<HTMLElement>('dummy-dock-N');
const dummyLabelN = byId<HTMLElement>('dummy-label-N');
const dummyCardsN = byId<HTMLElement>('dummy-cards-N');
const dummyDockW = byId<HTMLElement>('dummy-dock-W');
const dummyCardsW = byId<HTMLElement>('dummy-cards-W');
const dummyDockE = byId<HTMLElement>('dummy-dock-E');
const dummyCardsE = byId<HTMLElement>('dummy-cards-E');

const auctionPanel = byId<HTMLElement>('auction-panel');
const auctionTitle = byId<HTMLElement>('auction-title');
const auctionSystemLabel = byId<HTMLElement>('auction-system-label');
const auctionHcp = byId<HTMLElement>('auction-hcp');
const auctionGrid = byId<HTMLElement>('auction-grid');
const auctionHistoryBody = byId<HTMLElement>('auction-history-body');
const btnToggleHistory = byId<HTMLButtonElement>('btn-toggle-history');
const bidTooltipBar = byId<HTMLElement>('bid-tooltip-bar');
const biddingBox = byId<HTMLElement>('bidding-box');
const bidLevelRow = byId<HTMLElement>('bid-level-row');
const bidStrainRow = byId<HTMLElement>('bid-strain-row');
const btnBidPass = byId<HTMLButtonElement>('btn-bid-pass');
const btnBidDouble = byId<HTMLButtonElement>('btn-bid-double');
const btnBidRedouble = byId<HTMLButtonElement>('btn-bid-redouble');

const southStatus = byId<HTMLElement>('south-status');
const southHcpPill = byId<HTMLElement>('south-hcp-pill');
const southHandEl = byId<HTMLElement>('south-hand');

const summaryKicker = byId<HTMLElement>('summary-kicker');
const summaryTitle = byId<HTMLElement>('summary-title');
const summarySub = byId<HTMLElement>('summary-sub');
const summaryStatsGrid = byId<HTMLElement>('summary-stats-grid');
const summaryBanter = byId<HTMLElement>('summary-banter');
const btnNextHand = byId<HTMLButtonElement>('btn-next-hand');
const btnReplayDeal = byId<HTMLButtonElement>('btn-replay-deal');

const settingsDialog = byId<HTMLDialogElement>('settings-dialog');
const statsDialog = byId<HTMLDialogElement>('stats-dialog');
const statsBody = byId<HTMLElement>('stats-body');
const btnResetStats = byId<HTMLButtonElement>('btn-reset-stats');
const resetConfirmMsg = byId<HTMLElement>('reset-confirm-msg');

// Settings controls
const setBiddingSystem = byId<HTMLSelectElement>('set-bidding-system');
const setGameSpeed = byId<HTMLSelectElement>('set-game-speed');
const setHumanDeclares = byId<HTMLInputElement>('set-human-declares');
const setBidTooltips = byId<HTMLInputElement>('set-bid-tooltips');
const setHints = byId<HTMLInputElement>('set-hints');
const setUndo = byId<HTMLInputElement>('set-undo');
const setAutoSingleton = byId<HTMLInputElement>('set-auto-singleton');
const setTwoTap = byId<HTMLInputElement>('set-two-tap');
const setFourColor = byId<HTMLInputElement>('set-four-color');
const setJumbo = byId<HTMLInputElement>('set-jumbo');
const setFavourable = byId<HTMLInputElement>('set-favourable');
const setQuietBanter = byId<HTMLInputElement>('set-quiet-banter');
const setMuted = byId<HTMLInputElement>('set-muted');

let latestState: GameStateSnapshot | null = null;
let selectedTooltipIdx: number | null = null;
let selectedBidLevel: BidLevel | null = null;
let historyVisible = true;
let lastTrickOpen = false;
let toastTimer = 0;
let resetArmed = false;

function showToast(msg: string, ms = 3200): void {
  window.clearTimeout(toastTimer);
  toastBanner.textContent = msg;
  toastBanner.hidden = false;
  toastTimer = window.setTimeout(() => {
    toastBanner.hidden = true;
  }, ms);
}

function populateBotSelects(): void {
  for (const sel of [selectPartner, selectWest, selectEast]) {
    sel.innerHTML = '';
    for (const bot of BOT_CATALOG) {
      const opt = document.createElement('option');
      opt.value = bot.id;
      opt.textContent = bot.name;
      sel.appendChild(opt);
    }
  }
}

function renderBotMeta(el: HTMLElement, bot: BotProfile): void {
  const tagsHtml = bot.styleTags
    .map((tag) => `<span class="bot-style-tag">${tag}</span>`)
    .join('');
  el.innerHTML = `<span class="bot-style-tags">${tagsHtml}</span><span>${bot.title}. ${bot.tagline}</span>`;
}

function shuffleUniqueBots(): void {
  const pool = [...BOT_CATALOG].sort(() => Math.random() - 0.5);
  controller.updateSettings({
    partnerId: pool[0]!.id,
    westId: pool[1]!.id,
    eastId: pool[2]!.id,
  });
}

function createCardButton(
  card: Card,
  opts: {
    legal: boolean;
    interactive: boolean;
    selected: boolean;
    hinted: boolean;
    onTap: (isTouch: boolean) => void;
  },
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `card-btn suit-${card.suit}`;
  if (opts.interactive && opts.legal) btn.classList.add('is-playable');
  if (opts.interactive && !opts.legal) btn.classList.add('is-illegal');
  if (opts.selected) btn.classList.add('is-selected');
  if (opts.hinted) btn.classList.add('is-hinted');
  btn.disabled = !opts.interactive || !opts.legal;

  const sym = strainSymbol(card.suit);
  const rank = rankLabel(card.rank);
  btn.setAttribute('aria-label', `${rank} of ${card.suit}`);

  const corner = document.createElement('span');
  corner.className = 'card-corner';
  corner.innerHTML = `<span>${rank}</span><span>${sym}</span>`;

  const body = document.createElement('span');
  body.className = 'card-body';
  body.setAttribute('aria-hidden', 'true');

  const pips = getNumberCardPips(card.rank);
  if (pips) {
    const pipField = document.createElement('span');
    pipField.className = `card-pip-field${card.rank >= 8 ? ' is-dense-pips' : ''}`;
    for (const p of pips) {
      const pip = document.createElement('span');
      pip.className = `card-pip${p.flip ? ' is-flip' : ''}`;
      pip.style.left = `${p.x * 100}%`;
      pip.style.top = `${p.y * 100}%`;
      pip.textContent = sym;
      pipField.appendChild(pip);
    }
    body.appendChild(pipField);
  } else if (isCourtRank(card.rank)) {
    const court = document.createElement('span');
    court.className = 'card-court-badge';
    court.innerHTML = `<span class="card-court-rank">${rank}</span><span class="card-court-suit">${sym}</span>`;
    body.appendChild(court);
  } else {
    const ace = document.createElement('span');
    ace.className = 'card-center-suit';
    ace.textContent = sym;
    body.appendChild(ace);
  }

  btn.append(corner, body);
  btn.addEventListener('pointerup', (e) => {
    if (btn.disabled) return;
    opts.onTap(e.pointerType === 'touch');
  });
  return btn;
}

function renderSeatBadge(
  el: HTMLElement,
  seat: 'N' | 'E' | 'W',
  state: GameStateSnapshot,
): void {
  const bot = state.bots[seat];
  const isTurn = (state.screen === 'auction' || state.screen === 'play') && state.turnSeat === seat;
  const roles: string[] = [];
  if (state.dealer === seat) roles.push('D');
  if (state.contract) {
    if (state.contract.declarer === seat) roles.push('Declarer');
    else if (state.contract.dummy === seat) roles.push('Dummy');
  }

  el.innerHTML = '';
  const pill = document.createElement('div');
  pill.className = `bot-pill${isTurn ? ' is-turn' : ''}`;

  const av = document.createElement('span');
  av.className = 'bot-avatar';
  av.style.background = bot.avatarColor;
  av.textContent = bot.initials;

  const label = document.createElement('span');
  label.textContent = `${seat} • ${bot.name}`;

  pill.append(av, label);
  if (roles.length > 0) {
    const tag = document.createElement('span');
    tag.className = 'bot-role-tag';
    tag.textContent = roles.join(' · ');
    pill.appendChild(tag);
  }
  el.appendChild(pill);

  if (state.banter && state.banter.seat === seat && !state.settings.quietBanter) {
    const bubble = document.createElement('div');
    bubble.className = 'banter-bubble';
    bubble.textContent = `“${state.banter.text}”`;
    el.appendChild(bubble);
  } else if (state.screen === 'auction') {
    // Show this bot's latest auction call as a crisp bubble (just like classic bridge apps)
    for (let i = state.auction.length - 1; i >= 0; i--) {
      const entry = state.auction[i]!;
      if (entry.seat === seat) {
        const bubble = document.createElement('div');
        bubble.className = 'banter-bubble is-bid-bubble';
        if (entry.call.type === 'bid') {
          bubble.classList.add(`suit-${entry.call.strain}`);
          bubble.textContent = `I bid ${formatCall(entry.call)}`;
        } else if (entry.call.type === 'double') {
          bubble.textContent = 'Double!';
        } else if (entry.call.type === 'redouble') {
          bubble.textContent = 'Redouble!';
        } else {
          bubble.textContent = 'Pass';
        }
        el.appendChild(bubble);
        break;
      }
    }
  }
}

function renderAuction(state: GameStateSnapshot): void {
  auctionPanel.hidden = state.screen !== 'auction';
  if (state.screen !== 'auction') {
    selectedBidLevel = null;
    return;
  }

  const isHumanTurn = state.turnSeat === 'S';
  auctionTitle.textContent =
    state.turnSeat === 'S'
      ? 'What is your bid?'
      : `${state.bots[state.turnSeat].name} is bidding…`;
  auctionSystemLabel.textContent = state.settings.biddingSystem === 'acol' ? 'Acol' : 'SAYC';
  auctionHcp.textContent = `${state.southHcp} HCP`;

  // Collapsible Bid History (S | W | N | E order so South is always leftmost)
  auctionHistoryBody.hidden = !historyVisible;
  btnToggleHistory.textContent = historyVisible ? 'Hide Bid History' : 'Show Bid History';
  btnToggleHistory.setAttribute('aria-expanded', String(historyVisible));

  const colOrder: Seat[] = ['S', 'W', 'N', 'E'];
  const leadPad = colOrder.indexOf(state.dealer);
  auctionGrid.innerHTML = '';

  for (let i = 0; i < leadPad; i++) {
    const blank = document.createElement('span');
    blank.className = 'auction-cell is-empty';
    auctionGrid.appendChild(blank);
  }

  state.auction.forEach((entry, idx) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'auction-cell';
    if (entry.call.type === 'pass') cell.classList.add('is-pass');
    else if (entry.call.type === 'double' || entry.call.type === 'redouble') {
      cell.classList.add('is-double');
    } else {
      cell.classList.add(`suit-${entry.call.strain}`);
    }
    if (selectedTooltipIdx === idx) cell.classList.add('is-active-tip');
    cell.textContent = entry.call.type === 'pass' ? 'P' : formatCall(entry.call);
    cell.title = entry.meaning;
    cell.addEventListener('click', () => {
      selectedTooltipIdx = idx;
      const who = entry.seat === 'S' ? 'You' : state.bots[entry.seat].name;
      bidTooltipBar.textContent = `${who} (${formatCall(entry.call)}): ${entry.meaning}`;
      renderAuction(state);
    });
    auctionGrid.appendChild(cell);
  });

  // Active turn '?' cell in the grid
  const pendingCell = document.createElement('span');
  pendingCell.className = 'auction-cell is-pending';
  pendingCell.textContent = '?';
  auctionGrid.appendChild(pendingCell);

  // Auto-show latest bid meaning or prompt in tooltip bar when tooltips enabled
  bidTooltipBar.hidden = !state.settings.showBidTooltips;
  if (state.settings.showBidTooltips && selectedTooltipIdx === null) {
    if (isHumanTurn && selectedBidLevel !== null) {
      bidTooltipBar.textContent = `Level ${selectedBidLevel} selected — now tap a suit (♣ ♦ ♥ ♠ NT).`;
    } else {
      const last = state.auction[state.auction.length - 1];
      if (last) {
        const who = last.seat === 'S' ? 'You' : state.bots[last.seat].name;
        bidTooltipBar.textContent = `${who} (${formatCall(last.call)}): ${last.meaning}`;
      } else {
        bidTooltipBar.textContent = 'Pick a number (1–7), then a suit — or tap Pass.';
      }
    }
  }

  biddingBox.hidden = !isHumanTurn;
  if (!isHumanTurn) {
    selectedBidLevel = null;
    return;
  }

  const hintedCall = state.hint?.suggestedCall;
  // Clear selected level if no longer legal at any strain
  if (
    selectedBidLevel !== null &&
    !STRAINS.some((s) => isCallLegal(state.auction, 'S', { type: 'bid', level: selectedBidLevel!, strain: s }))
  ) {
    selectedBidLevel = null;
  }
  // If user pressed Hint and coach suggested a contract bid, pre-select its level so suit is 1 tap!
  if (selectedBidLevel === null && hintedCall?.type === 'bid') {
    selectedBidLevel = hintedCall.level;
  }

  // Row 1: Levels 1–7
  bidLevelRow.innerHTML = '';
  for (let lvl = 1; lvl <= 7; lvl++) {
    const level = lvl as BidLevel;
    const anyLegalAtLevel = STRAINS.some((strain) =>
      isCallLegal(state.auction, 'S', { type: 'bid', level, strain }),
    );
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bid-btn';
    btn.textContent = String(level);
    btn.disabled = !anyLegalAtLevel;
    if (selectedBidLevel === level) btn.classList.add('is-selected-level');
    if (hintedCall?.type === 'bid' && hintedCall.level === level) {
      btn.classList.add('is-hinted');
    }
    btn.addEventListener('click', () => {
      selectedTooltipIdx = null;
      selectedBidLevel = selectedBidLevel === level ? null : level;
      renderAuction(state);
    });
    bidLevelRow.appendChild(btn);
  }

  // Row 2: Suits ♣ ♦ ♥ ♠ NT (active once a level is selected)
  bidStrainRow.innerHTML = '';
  for (const strain of STRAINS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bid-btn bid-strain-btn suit-${strain}`;
    btn.textContent = strainSymbol(strain);

    const call: Call | null =
      selectedBidLevel !== null ? { type: 'bid', level: selectedBidLevel, strain } : null;
    const legal = call !== null && isCallLegal(state.auction, 'S', call);
    btn.disabled = !legal;

    if (
      hintedCall?.type === 'bid' &&
      selectedBidLevel === hintedCall.level &&
      hintedCall.strain === strain
    ) {
      btn.classList.add('is-hinted');
    }

    btn.addEventListener('pointerenter', () => {
      if (!legal || !call || !state.settings.showBidTooltips) return;
      bidTooltipBar.textContent = `${formatCall(call)}: ${explainCall(state.auction, 'S', call, state.settings.biddingSystem)}`;
    });

    btn.addEventListener('click', () => {
      if (!legal || !call) return;
      selectedTooltipIdx = null;
      selectedBidLevel = null;
      controller.submitHumanCall(call);
    });
    bidStrainRow.appendChild(btn);
  }

  btnBidPass.disabled = !isCallLegal(state.auction, 'S', { type: 'pass' });
  btnBidPass.classList.toggle('is-hinted', hintedCall?.type === 'pass');

  btnBidDouble.disabled = !isCallLegal(state.auction, 'S', { type: 'double' });
  btnBidDouble.classList.toggle('is-hinted', hintedCall?.type === 'double');

  btnBidRedouble.disabled = !isCallLegal(state.auction, 'S', { type: 'redouble' });
  btnBidRedouble.classList.toggle('is-hinted', hintedCall?.type === 'redouble');
}

function renderLastTrick(state: GameStateSnapshot): void {
  const prev = state.completedTricks[state.completedTricks.length - 1];
  btnLastTrick.hidden = state.screen !== 'play' || !prev;
  if (!prev || !lastTrickOpen || state.screen !== 'play') {
    lastTrickPanel.hidden = true;
    return;
  }
  lastTrickPanel.hidden = false;
  const winName = prev.winner === 'S' ? 'You' : prev.winner ? state.bots[prev.winner].name : '';
  lastTrickTitle.textContent = `Trick #${state.completedTricks.length} • Won by ${winName}`;
  lastTrickCards.innerHTML = '';
  for (const p of prev.cards) {
    const item = document.createElement('div');
    item.className = 'mini-trick-item';
    const cardEl = document.createElement('div');
    cardEl.className = `mini-card suit-${p.card.suit}${p.seat === prev.winner ? ' is-winner' : ''}`;
    cardEl.textContent = `${rankLabel(p.card.rank)}${strainSymbol(p.card.suit)}`;
    const seatEl = document.createElement('span');
    seatEl.textContent = p.seat === 'S' ? 'You' : p.seat;
    item.append(cardEl, seatEl);
    lastTrickCards.appendChild(item);
  }
}

function renderStatsDialog(state: GameStateSnapshot): void {
  const st = state.stats;
  const pct = (n: number, d: number): string => (d === 0 ? '—' : `${Math.round((n / d) * 100)}%`);

  const botRows = BOT_CATALOG.map((bot) => {
    const rec = st.byBot[bot.id] ?? {
      handsAsPartner: 0,
      winsAsPartner: 0,
      handsAgainst: 0,
      winsAgainst: 0,
    };
    return `
      <tr>
        <td><strong>${bot.name}</strong> <span style="color:var(--text-muted);font-size:0.78rem">(${bot.styleTags[0]})</span></td>
        <td>${rec.handsAsPartner > 0 ? `${rec.winsAsPartner}/${rec.handsAsPartner} (${pct(rec.winsAsPartner, rec.handsAsPartner)})` : '—'}</td>
        <td>${rec.handsAgainst > 0 ? `${rec.winsAgainst}/${rec.handsAgainst} (${pct(rec.winsAgainst, rec.handsAgainst)})` : '—'}</td>
      </tr>
    `;
  }).join('');

  const recentRows =
    st.recentHands.length === 0
      ? '<p class="stats-empty">Play your first hand to start logging results!</p>'
      : `
        <div class="table-scroll" tabindex="0" role="region" aria-label="Recent Hands">
          <table class="stats-table">
            <thead>
              <tr><th>Contract</th><th>Side</th><th>Tricks</th><th>Result</th><th>Score</th></tr>
            </thead>
            <tbody>
              ${st.recentHands
                .map((h) => {
                  const resClass = h.made ? 'badge-made' : 'badge-down';
                  const delta = h.tricksWon - h.tricksNeeded;
                  const resText = h.made
                    ? delta === 0
                      ? 'Made'
                      : `Made +${delta}`
                    : `Down ${-delta}`;
                  const pts = h.pointsNS > 0 ? `+${h.pointsNS} NS` : `+${h.pointsEW} EW`;
                  return `<tr>
                    <td><strong>${h.contract}</strong></td>
                    <td>${h.declarerSide === 'NS' ? 'You / Partner' : 'Opponents'}</td>
                    <td>${h.tricksWon} / ${h.tricksNeeded}</td>
                    <td class="${resClass}">${resText}</td>
                    <td>${pts}</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;

  statsBody.innerHTML = `
    <section class="stats-section">
      <h2>Core Record</h2>
      <div class="kpi-grid">
        <div class="kpi-card"><span class="kpi-val">${st.handsPlayed}</span><span class="kpi-label">Hands Played</span></div>
        <div class="kpi-card"><span class="kpi-val">${st.matchesWon}/${st.matchesPlayed}</span><span class="kpi-label">Matches Won</span></div>
        <div class="kpi-card"><span class="kpi-val">${pct(st.declarerMade, st.declarerHands)}</span><span class="kpi-label">Declarer Made (${st.declarerMade}/${st.declarerHands})</span></div>
        <div class="kpi-card"><span class="kpi-val">${pct(st.defenseSets, st.defenseHands)}</span><span class="kpi-label">Defense Sets (${st.defenseSets}/${st.defenseHands})</span></div>
      </div>
    </section>

    <section class="stats-section">
      <h2>Streaks &amp; Milestones</h2>
      <div class="kpi-grid">
        <div class="kpi-card"><span class="kpi-val">${st.currentWinStreak}</span><span class="kpi-label">Current Hand Streak</span></div>
        <div class="kpi-card"><span class="kpi-val">${st.bestWinStreak}</span><span class="kpi-label">Best Hand Streak</span></div>
        <div class="kpi-card"><span class="kpi-val">${st.bestHandScoreNS}</span><span class="kpi-label">Best Hand Score</span></div>
        <div class="kpi-card"><span class="kpi-val">${st.slamsMade}</span><span class="kpi-label">Slams Made</span></div>
        <div class="kpi-card"><span class="kpi-val">${st.doubledMade}</span><span class="kpi-label">Doubled Made</span></div>
      </div>
    </section>

    <section class="stats-section">
      <h2>Club Regulars Breakdown</h2>
      <div class="table-scroll" tabindex="0" role="region" aria-label="Bot Records">
        <table class="stats-table">
          <thead>
            <tr><th>Bot</th><th>As Partner</th><th>Vs Opponent</th></tr>
          </thead>
          <tbody>${botRows}</tbody>
        </table>
      </div>
    </section>

    <section class="stats-section">
      <h2>Recent Hands (Last 20)</h2>
      ${recentRows}
    </section>
  `;
}

function render(state: GameStateSnapshot): void {
  latestState = state;

  // Body accessibility classes
  document.body.classList.toggle('four-color', state.settings.fourColorDeck);
  document.body.classList.toggle('jumbo-cards', state.settings.jumboCards);

  // Sync Settings dialog inputs
  setBiddingSystem.value = state.settings.biddingSystem;
  setGameSpeed.value = state.settings.gameSpeed;
  setHumanDeclares.checked = state.settings.humanAlwaysDeclares;
  setBidTooltips.checked = state.settings.showBidTooltips;
  setHints.checked = state.settings.showHints;
  setUndo.checked = state.settings.allowUndo;
  setAutoSingleton.checked = state.settings.autoPlaySingleton;
  setTwoTap.checked = state.settings.twoTapMobile;
  setFourColor.checked = state.settings.fourColorDeck;
  setJumbo.checked = state.settings.jumboCards;
  setFavourable.checked = state.settings.favourableHands;
  setQuietBanter.checked = state.settings.quietBanter;
  setMuted.checked = state.settings.muted;

  // Sync Main Menu selectors
  selectPartner.value = state.settings.partnerId;
  selectWest.value = state.settings.westId;
  selectEast.value = state.settings.eastId;
  renderBotMeta(metaPartner, state.bots.N);
  renderBotMeta(metaWest, state.bots.W);
  renderBotMeta(metaEast, state.bots.E);

  for (const btn of segFormat.querySelectorAll<HTMLButtonElement>('button')) {
    btn.classList.toggle('is-selected', btn.dataset.format === state.settings.matchFormat);
  }
  for (const btn of segDifficulty.querySelectorAll<HTMLButtonElement>('button')) {
    btn.classList.toggle('is-selected', btn.dataset.difficulty === state.settings.difficulty);
  }

  // Screen visibility
  menuScreen.hidden = state.screen !== 'menu';
  tableHud.hidden = state.screen !== 'auction' && state.screen !== 'play';
  summaryScreen.hidden = state.screen !== 'handSummary' && state.screen !== 'passedOut';

  if (state.screen === 'auction' || state.screen === 'play') {
    // Match & vulnerability chips (compact for phone screens)
    if (state.settings.matchFormat === 'chicago') {
      hudMatchInfo.textContent = `Chicago ${state.handNumber}/4`;
    } else if (state.settings.matchFormat === 'rubber') {
      hudMatchInfo.textContent = `Rubber ${state.rubber.gamesNS}–${state.rubber.gamesEW}`;
    } else {
      hudMatchInfo.textContent = `Hand #${state.handNumber}`;
    }

    const vulText =
      state.vulnerability.NS && state.vulnerability.EW
        ? 'Both'
        : state.vulnerability.NS
          ? 'NS'
          : state.vulnerability.EW
            ? 'EW'
            : 'None';
    hudVul.textContent = `Vul: ${vulText}`;
    hudVul.classList.toggle('is-vul', state.vulnerability.NS);

    if (state.contract) {
      const target = 6 + state.contract.level;
      const sideTricks = state.contract.side === 'NS' ? state.tricksNS : state.tricksEW;
      const declLabel =
        state.contract.declarer === 'S'
          ? 'South'
          : state.bots[state.contract.declarer].name;
      hudContract.hidden = false;
      hudContract.innerHTML = `<span class="suit-${state.contract.strain}" style="background:#fffdf8;padding:0.06rem 0.36rem;border-radius:6px;margin-right:0.3rem;">${formatContract(state.contract)}</span>by ${declLabel} • ${sideTricks}/${target}`;
    } else {
      hudContract.hidden = true;
    }

    hudScore.textContent =
      state.settings.matchFormat === 'rubber'
        ? `NS ${state.matchScoreNS} • EW ${state.matchScoreEW}`
        : `NS ${state.matchScoreNS} • EW ${state.matchScoreEW}`;

    btnHint.hidden = !state.settings.showHints;
    btnUndo.hidden = !state.settings.allowUndo;
    btnUndo.disabled = !state.canUndo;
    btnMute.textContent = state.settings.muted ? '🔇' : '🔊';

    const canShowClaim =
      state.screen === 'play' &&
      state.contract !== null &&
      state.contract.side === 'NS' &&
      state.currentTrick.cards.length === 0 &&
      state.completedTricks.length >= 1 &&
      controller.isHumanControlledSeat(state.turnSeat);
    btnClaim.hidden = !canShowClaim;

    const watchingBotDeclare =
      state.screen === 'play' &&
      state.contract !== null &&
      state.contract.side === 'NS' &&
      !state.humanControlsDummy;
    btnFastForward.hidden = !watchingBotDeclare;
    btnFastForward.classList.toggle('is-active', state.fastForward);

    // Hint banner
    if (state.hint) {
      hintBanner.hidden = false;
      hintBanner.textContent = state.hint.text;
    } else {
      hintBanner.hidden = true;
    }

    renderSeatBadge(badgeN, 'N', state);
    renderSeatBadge(badgeW, 'W', state);
    renderSeatBadge(badgeE, 'E', state);
    renderAuction(state);
    renderLastTrick(state);

    // All 3 opposite/side Dummy hands (N, E, W) now render directly on the 3D green baize playing surface!
    // Only authentic South Dummy (when humanAlwaysDeclares is off & North declares) uses the bottom dock.
    const dummySeat = controller.getVisibleDummySeat();
    dummyDockN.hidden = true;
    dummyDockW.hidden = true;
    dummyDockE.hidden = true;
    sideColW.classList.remove('has-dummy');
    sideColE.classList.remove('has-dummy');

    const renderGroupedSuitStacks = (
      container: HTMLElement,
      seat: Seat,
      cards: readonly Card[],
      canInteract: boolean,
    ): void => {
      container.innerHTML = '';
      const legalIds = new Set(
        canInteract ? getLegalCards(cards, state.currentTrick).map((c) => c.id) : [],
      );
      const suitOrder = getAlternatingDummySuitOrder(state.contract?.strain);

      for (const suit of suitOrder) {
        const suitCards = cards
          .filter((c) => c.suit === suit)
          .sort((a, b) => b.rank - a.rank);
        if (suitCards.length === 0) continue;

        const col = document.createElement('div');
        col.className = `dummy-suit-col${suitCards.length >= 6 ? ' is-tall-suit' : ''}`;

        for (const card of suitCards) {
          col.appendChild(
            createCardButton(card, {
              legal: !canInteract || legalIds.has(card.id),
              interactive: canInteract,
              selected: canInteract && state.selectedCardId === card.id,
              hinted: canInteract && state.hint?.suggestedCardId === card.id,
              onTap: (isTouch) => controller.handleCardTap(seat, card.id, isTouch),
            }),
          );
        }
        container.appendChild(col);
      }
    };

    // South hand dock
    const southPlayTurn = state.screen === 'play' && state.turnSeat === 'S' && controller.isHumanControlledSeat('S');
    const dummyPlayTurn =
      state.screen === 'play' &&
      state.turnSeat === 'N' &&
      controller.isHumanControlledSeat('N');

    if (state.screen === 'auction') {
      southStatus.textContent =
        state.turnSeat === 'S'
          ? 'Your turn to bid'
          : `${state.bots[state.turnSeat].name} is thinking…`;
    } else if (state.currentTrick.cards.length === 4 && state.currentTrick.winner) {
      const w = state.currentTrick.winner;
      southStatus.textContent = w === 'S' ? 'You win the trick!' : `${state.bots[w].name} wins the trick`;
    } else if (southPlayTurn) {
      southStatus.textContent = state.selectedCardId
        ? 'Tap card again to play'
        : 'Your turn — play from your hand';
    } else if (dummyPlayTurn) {
      southStatus.textContent = state.selectedCardId
        ? 'Tap card again to play from Dummy'
        : `Your turn — play a card from ${state.bots.N.name} (Dummy)`;
    } else if (watchingBotDeclare) {
      southStatus.textContent = `${state.bots.N.name} is declaring (you are Dummy)…`;
    } else {
      const who = state.turnSeat === 'S' ? 'You' : state.bots[state.turnSeat].name;
      southStatus.textContent = `${who} to play…`;
    }

    southHcpPill.textContent = `${state.southHcp} HCP`;
    const southIsDummy = state.screen === 'play' && dummySeat === 'S';
    southHandEl.classList.toggle('is-grouped-dummy', southIsDummy);
    southHandEl.classList.toggle('dummy-cards-grouped', southIsDummy);

    if (southIsDummy) {
      renderGroupedSuitStacks(southHandEl, 'S', state.hands.S, false);
    } else {
      southHandEl.innerHTML = '';
      southHandEl.style.setProperty('--hand-div', String(Math.max(1, state.hands.S.length - 1)));
      const legalSouthIds = new Set(
        southPlayTurn ? getLegalCards(state.hands.S, state.currentTrick).map((c) => c.id) : [],
      );

      for (const card of state.hands.S) {
        southHandEl.appendChild(
          createCardButton(card, {
            legal: !southPlayTurn || legalSouthIds.has(card.id),
            interactive: southPlayTurn,
            selected: southPlayTurn && state.selectedCardId === card.id,
            hinted: southPlayTurn && state.hint?.suggestedCardId === card.id,
            onTap: (isTouch) => controller.handleCardTap('S', card.id, isTouch),
          }),
        );
      }
    }
  }

  // Hand summary or Passed Out screen
  if (state.screen === 'passedOut') {
    summaryKicker.textContent = 'All Four Players Passed';
    summaryTitle.textContent = 'Passed Out — Fresh Deal!';
    summarySub.textContent = 'Nobody had opening strength this round. No points scored.';
    summaryStatsGrid.innerHTML = '';
    btnNextHand.textContent = 'Deal Fresh Hand';
    btnReplayDeal.hidden = true;
    if (state.banter && !state.settings.quietBanter) {
      summaryBanter.hidden = false;
      summaryBanter.textContent = `${state.bots[state.banter.seat as 'N' | 'E' | 'W'].name}: “${state.banter.text}”`;
    } else {
      summaryBanter.hidden = true;
    }
  } else if (state.screen === 'handSummary' && state.lastScore && state.contract) {
    const sc = state.lastScore;
    const nsWon = sc.totalNS > sc.totalEW;
    summaryKicker.textContent = state.matchComplete
      ? state.matchScoreNS >= state.matchScoreEW
        ? 'Match Complete — You Won!'
        : 'Match Complete'
      : `Hand #${state.handNumber} Complete`;

    summaryTitle.textContent = sc.made
      ? `${state.contract.side === 'NS' ? 'Contract Made!' : 'Opponents Made'} ${formatContract(state.contract)}`
      : `${state.contract.side === 'NS' ? 'Contract Set' : 'Great Defence!'} ${formatContract(state.contract)}`;

    summarySub.textContent = sc.summary;

    const matchLabel =
      state.settings.matchFormat === 'chicago'
        ? `Chicago Score (${state.handNumber}/4)`
        : state.settings.matchFormat === 'rubber'
          ? `Rubber (Games ${state.rubber.gamesNS}–${state.rubber.gamesEW})`
          : 'Hand Score';

    summaryStatsGrid.innerHTML = `
      <div class="summary-stat-box">
        <span class="summary-stat-label">Tricks Taken</span>
        <span class="summary-stat-val">${sc.tricksWon} / ${sc.tricksNeeded}</span>
      </div>
      <div class="summary-stat-box">
        <span class="summary-stat-label">${nsWon ? 'Your Points' : 'Opponents Scored'}</span>
        <span class="summary-stat-val">+${nsWon ? sc.totalNS : sc.totalEW}</span>
      </div>
      <div class="summary-stat-box">
        <span class="summary-stat-label">${matchLabel} — NS</span>
        <span class="summary-stat-val">${state.matchScoreNS}</span>
      </div>
      <div class="summary-stat-box">
        <span class="summary-stat-label">${matchLabel} — EW</span>
        <span class="summary-stat-val">${state.matchScoreEW}</span>
      </div>
    `;

    btnNextHand.textContent =
      state.matchComplete || state.settings.matchFormat === 'single' ? 'Deal New Match' : 'Next Hand';
    btnReplayDeal.hidden = false;

    if (state.banter && !state.settings.quietBanter) {
      summaryBanter.hidden = false;
      summaryBanter.textContent = `${state.bots[state.banter.seat as 'N' | 'E' | 'W'].name}: “${state.banter.text}”`;
    } else {
      summaryBanter.hidden = true;
    }
  }

  if (statsDialog.open) {
    renderStatsDialog(state);
  }

  // Frame the 3D top-down playing table strictly inside the open felt window
  if (state.screen === 'auction' || state.screen === 'play') {
    requestAnimationFrame(() => {
      const r = feltWindow.getBoundingClientRect();
      if (r.height > 80 && r.width > 80) {
        tableScene.setPlayViewport({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
      }
    });
  } else {
    tableScene.setPlayViewport(null);
  }
}

window.addEventListener('resize', () => {
  if (latestState && (latestState.screen === 'auction' || latestState.screen === 'play')) {
    const r = feltWindow.getBoundingClientRect();
    if (r.height > 80 && r.width > 80) {
      tableScene.setPlayViewport({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    }
  }
});

// Wire all UI events
populateBotSelects();
installDialogLightDismissFallback();

byId('btn-quick-play').addEventListener('click', () => {
  selectedTooltipIdx = null;
  lastTrickOpen = false;
  controller.startNewMatch();
});

byId('btn-shuffle-table').addEventListener('click', () => {
  sfx.unlock();
  sfx.play('bid-click', 0.7);
  shuffleUniqueBots();
});

selectPartner.addEventListener('change', () =>
  controller.updateSettings({ partnerId: selectPartner.value }),
);
selectWest.addEventListener('change', () =>
  controller.updateSettings({ westId: selectWest.value }),
);
selectEast.addEventListener('change', () =>
  controller.updateSettings({ eastId: selectEast.value }),
);

segFormat.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-format]');
  if (!btn) return;
  controller.updateSettings({ matchFormat: btn.dataset.format as MatchFormat });
});

segDifficulty.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-difficulty]');
  if (!btn) return;
  controller.updateSettings({ difficulty: btn.dataset.difficulty as Difficulty });
});

// Bidding special buttons & collapsible history
btnToggleHistory.addEventListener('click', () => {
  historyVisible = !historyVisible;
  if (latestState) renderAuction(latestState);
});
btnBidPass.addEventListener('click', () => {
  selectedTooltipIdx = null;
  selectedBidLevel = null;
  controller.submitHumanCall({ type: 'pass' });
});
btnBidDouble.addEventListener('click', () => {
  selectedTooltipIdx = null;
  selectedBidLevel = null;
  controller.submitHumanCall({ type: 'double' });
});
btnBidRedouble.addEventListener('click', () => {
  selectedTooltipIdx = null;
  selectedBidLevel = null;
  controller.submitHumanCall({ type: 'redouble' });
});

// HUD controls
btnHint.addEventListener('click', () => controller.requestHint());
btnUndo.addEventListener('click', () => controller.undo());
btnFastForward.addEventListener('click', () => controller.toggleFastForward());
btnMute.addEventListener('click', () => {
  if (!latestState) return;
  controller.updateSettings({ muted: !latestState.settings.muted });
});
btnLastTrick.addEventListener('click', () => {
  lastTrickOpen = !lastTrickOpen;
  if (latestState) renderLastTrick(latestState);
});
byId('btn-close-last-trick').addEventListener('click', () => {
  lastTrickOpen = false;
  lastTrickPanel.hidden = true;
});
btnClaim.addEventListener('click', () => {
  const res = controller.attemptClaim();
  showToast(res.message);
});

const openSettings = (): void => {
  settingsDialog.showModal();
};
const openStats = (): void => {
  resetArmed = false;
  resetConfirmMsg.textContent = '';
  btnResetStats.textContent = 'Reset Stats';
  if (latestState) renderStatsDialog(latestState);
  statsDialog.showModal();
};

byId('btn-open-settings').addEventListener('click', openSettings);
byId('btn-hud-settings').addEventListener('click', openSettings);
byId('btn-open-stats').addEventListener('click', openStats);
byId('btn-summary-stats').addEventListener('click', openStats);

byId('btn-hud-menu').addEventListener('click', () => {
  lastTrickOpen = false;
  controller.returnToMenu();
});
byId('btn-summary-menu').addEventListener('click', () => {
  lastTrickOpen = false;
  controller.returnToMenu();
});

btnNextHand.addEventListener('click', () => {
  selectedTooltipIdx = null;
  lastTrickOpen = false;
  if (latestState?.screen === 'passedOut') {
    controller.redealPassedOut();
  } else {
    controller.nextHand();
  }
});

btnReplayDeal.addEventListener('click', () => {
  selectedTooltipIdx = null;
  lastTrickOpen = false;
  controller.replaySameDeal();
});

// Settings dialog listeners
setBiddingSystem.addEventListener('change', () =>
  controller.updateSettings({ biddingSystem: setBiddingSystem.value as BiddingSystem }),
);
setGameSpeed.addEventListener('change', () =>
  controller.updateSettings({ gameSpeed: setGameSpeed.value as GameSpeed }),
);
setHumanDeclares.addEventListener('change', () =>
  controller.updateSettings({ humanAlwaysDeclares: setHumanDeclares.checked }),
);
setBidTooltips.addEventListener('change', () =>
  controller.updateSettings({ showBidTooltips: setBidTooltips.checked }),
);
setHints.addEventListener('change', () =>
  controller.updateSettings({ showHints: setHints.checked }),
);
setUndo.addEventListener('change', () =>
  controller.updateSettings({ allowUndo: setUndo.checked }),
);
setAutoSingleton.addEventListener('change', () =>
  controller.updateSettings({ autoPlaySingleton: setAutoSingleton.checked }),
);
setTwoTap.addEventListener('change', () =>
  controller.updateSettings({ twoTapMobile: setTwoTap.checked }),
);
setFourColor.addEventListener('change', () =>
  controller.updateSettings({ fourColorDeck: setFourColor.checked }),
);
setJumbo.addEventListener('change', () =>
  controller.updateSettings({ jumboCards: setJumbo.checked }),
);
setFavourable.addEventListener('change', () =>
  controller.updateSettings({ favourableHands: setFavourable.checked }),
);
setQuietBanter.addEventListener('change', () =>
  controller.updateSettings({ quietBanter: setQuietBanter.checked }),
);
setMuted.addEventListener('change', () =>
  controller.updateSettings({ muted: setMuted.checked }),
);

// Two-step safe stats reset
btnResetStats.addEventListener('click', () => {
  if (!resetArmed) {
    resetArmed = true;
    resetConfirmMsg.textContent = 'Click Confirm Reset to clear all saved stats.';
    btnResetStats.textContent = 'Confirm Reset';
    return;
  }
  resetArmed = false;
  resetConfirmMsg.textContent = 'Stats cleared.';
  btnResetStats.textContent = 'Reset Stats';
  controller.resetAllStats();
});

// Clear returnValue on close per Modern Web Guidance
for (const dlg of [settingsDialog, statsDialog]) {
  dlg.addEventListener('close', () => {
    dlg.returnValue = '';
  });
}

// Subscribe & render initial state
controller.subscribe(render);
