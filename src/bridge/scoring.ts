import {
  formatContract,
  type Contract,
  type HandScoreBreakdown,
  type MatchFormat,
  type RubberState,
  type Vulnerability,
} from './types';

export function getChicagoVulnerability(handNumberInMatch: number): Vulnerability {
  // Hand 1: None, Hand 2: NS, Hand 3: EW, Hand 4: Both
  const mod = ((handNumberInMatch - 1) % 4) + 1;
  switch (mod) {
    case 1:
      return { NS: false, EW: false };
    case 2:
      return { NS: true, EW: false };
    case 3:
      return { NS: false, EW: true };
    default:
      return { NS: true, EW: true };
  }
}

export function createInitialRubberState(): RubberState {
  return {
    gamesNS: 0,
    gamesEW: 0,
    belowNS: 0,
    belowEW: 0,
    aboveNS: 0,
    aboveEW: 0,
    complete: false,
  };
}

export function getRubberVulnerability(rubber: RubberState): Vulnerability {
  return {
    NS: rubber.gamesNS >= 1,
    EW: rubber.gamesEW >= 1,
  };
}

function baseTrickValue(strain: Contract['strain']): { first: number; each: number } {
  if (strain === 'NT') return { first: 40, each: 30 };
  if (strain === 'H' || strain === 'S') return { first: 30, each: 30 };
  return { first: 20, each: 20 };
}

export function scoreHand(
  contract: Contract,
  tricksWon: number,
  vulnerability: Vulnerability,
  format: MatchFormat,
  rubber?: RubberState,
): HandScoreBreakdown {
  const tricksNeeded = 6 + contract.level;
  const delta = tricksWon - tricksNeeded;
  const isVul = contract.side === 'NS' ? vulnerability.NS : vulnerability.EW;
  const mult = contract.doubled === 2 ? 4 : contract.doubled === 1 ? 2 : 1;
  const contractText = formatContract(contract);

  if (delta >= 0) {
    const val = baseTrickValue(contract.strain);
    const rawTrickPts = val.first + (contract.level - 1) * val.each;
    const trickPoints = rawTrickPts * mult;

    // Overtricks
    let overtrickPts = 0;
    if (delta > 0) {
      if (contract.doubled === 0) {
        overtrickPts = delta * val.each;
      } else if (contract.doubled === 1) {
        overtrickPts = delta * (isVul ? 200 : 100);
      } else {
        overtrickPts = delta * (isVul ? 400 : 200);
      }
    }

    // Insult bonus for making doubled/redoubled
    const insultBonus = contract.doubled === 2 ? 100 : contract.doubled === 1 ? 50 : 0;

    // Slam bonuses
    const isSmallSlam = contract.level === 6;
    const isGrandSlam = contract.level === 7;
    const slamBonus = isGrandSlam
      ? isVul
        ? 1500
        : 1000
      : isSmallSlam
        ? isVul
          ? 750
          : 500
        : 0;

    // Game / Partscore bonus (in Rubber, below-the-line accumulates toward games & rubber bonus)
    let isGame = trickPoints >= 100;
    let gameOrPartBonus = 0;

    if (format === 'rubber' && rubber) {
      if (contract.side === 'NS') {
        rubber.belowNS += trickPoints;
        rubber.aboveNS += overtrickPts + insultBonus + slamBonus;
        if (rubber.belowNS >= 100) {
          isGame = true;
          rubber.gamesNS++;
          rubber.aboveNS += rubber.belowNS;
          rubber.aboveEW += rubber.belowEW;
          rubber.belowNS = 0;
          rubber.belowEW = 0;
          if (rubber.gamesNS >= 2) {
            const rubberBonus = rubber.gamesEW === 0 ? 700 : 500;
            rubber.aboveNS += rubberBonus;
            gameOrPartBonus = rubberBonus;
            rubber.complete = true;
            rubber.winner = 'NS';
          }
        }
      } else {
        rubber.belowEW += trickPoints;
        rubber.aboveEW += overtrickPts + insultBonus + slamBonus;
        if (rubber.belowEW >= 100) {
          isGame = true;
          rubber.gamesEW++;
          rubber.aboveNS += rubber.belowNS;
          rubber.aboveEW += rubber.belowEW;
          rubber.belowNS = 0;
          rubber.belowEW = 0;
          if (rubber.gamesEW >= 2) {
            const rubberBonus = rubber.gamesNS === 0 ? 700 : 500;
            rubber.aboveEW += rubberBonus;
            gameOrPartBonus = rubberBonus;
            rubber.complete = true;
            rubber.winner = 'EW';
          }
        }
      }
    } else {
      gameOrPartBonus = isGame ? (isVul ? 500 : 300) : 50;
    }

    const bonusPoints = overtrickPts + insultBonus + slamBonus + gameOrPartBonus;
    const total = trickPoints + bonusPoints;
    const totalNS = contract.side === 'NS' ? total : 0;
    const totalEW = contract.side === 'EW' ? total : 0;
    const overText = delta === 0 ? 'exactly' : `+${delta} overtrick${delta > 1 ? 's' : ''}`;

    return {
      made: true,
      tricksWon,
      tricksNeeded,
      delta,
      trickPoints,
      bonusPoints,
      penaltyPoints: 0,
      totalNS,
      totalEW,
      summary: `Made ${contractText} (${overText}) for +${total} pts`,
      isGame,
      isSlam: isSmallSlam || isGrandSlam,
      isGrandSlam,
      doubled: contract.doubled,
    };
  }

  // Undertricks (contract defeated)
  const down = -delta;
  let penalty = 0;
  if (contract.doubled === 0) {
    penalty = down * (isVul ? 100 : 50);
  } else {
    let dblPenalty = 0;
    if (isVul) {
      dblPenalty = 200 + Math.max(0, down - 1) * 300;
    } else {
      if (down === 1) dblPenalty = 100;
      else if (down === 2) dblPenalty = 300;
      else if (down === 3) dblPenalty = 500;
      else dblPenalty = 500 + (down - 3) * 300;
    }
    penalty = contract.doubled === 2 ? dblPenalty * 2 : dblPenalty;
  }

  if (format === 'rubber' && rubber) {
    if (contract.side === 'NS') {
      rubber.aboveEW += penalty;
    } else {
      rubber.aboveNS += penalty;
    }
  }

  const totalNS = contract.side === 'EW' ? penalty : 0;
  const totalEW = contract.side === 'NS' ? penalty : 0;

  return {
    made: false,
    tricksWon,
    tricksNeeded,
    delta,
    trickPoints: 0,
    bonusPoints: 0,
    penaltyPoints: penalty,
    totalNS,
    totalEW,
    summary: `${contractText} down ${down} — ${contract.side === 'NS' ? 'Opponents' : 'Your side'} score +${penalty} pts`,
    isGame: false,
    isSlam: false,
    isGrandSlam: false,
    doubled: contract.doubled,
  };
}
