import {
  ChessBoard,
  DIAG_DIRS,
  KNIGHT_ATTACKS,
  ORTHO_DIRS,
} from './chess';
import {
  BISHOP,
  BLACK,
  EMPTY,
  EvalTermBreakdown,
  KING,
  KNIGHT,
  PAWN,
  QUEEN,
  ROOK,
  WHITE,
} from './types';

// PeSTO-inspired Midgame & Endgame Piece Values (centipawns)
export const MG_VALUE = [0, 82, 337, 365, 477, 1025, 0];
export const EG_VALUE = [0, 94, 281, 297, 512, 936, 0];

// Game Phase weights (total = 24 at start: 4*1 + 4*1 + 4*2 + 2*4 = 24)
const PHASE_WEIGHT = [0, 0, 1, 1, 2, 4, 0];

// Top-down Piece-Square Tables (index 0 = a8, index 56 = a1, index 63 = h1)
// For White at LERF square `sq`, lookup `sq ^ 56`.
// For Black at LERF square `sq`, lookup `sq`.

const MG_PAWN_PST = [
   0,   0,   0,   0,   0,   0,  0,   0,
  98, 134,  61,  95,  68, 126, 34, -11,
  -6,   7,  26,  31,  65,  56, 25, -20,
 -14,  13,   6,  21,  23,  12, 17, -23,
 -27,  -2,  -5,  12,  17,   6, 10, -25,
 -26,  -4,  -4, -10,   3,   3, 33, -12,
 -35,  -1, -20, -23, -15,  24, 38, -22,
   0,   0,   0,   0,   0,   0,  0,   0,
];

const EG_PAWN_PST = [
   0,   0,   0,   0,   0,   0,   0,   0,
 178, 173, 158, 134, 147, 132, 165, 187,
  94, 100,  85,  67,  56,  53,  82,  84,
  32,  24,  13,   5,  -2,   4,  17,  17,
  13,   9,  -3,  -7,  -7,  -8,   3,  -1,
   4,   7,  -6,   1,   0,  -5,  -1,  -8,
  13,   8,   8,  10,  13,   0,   2,  -7,
   0,   0,   0,   0,   0,   0,   0,   0,
];

const MG_KNIGHT_PST = [
 -167, -89, -34, -49,  61, -97, -15, -107,
  -73, -41,  72,  36,  23,  62,   7,  -17,
  -47,  60,  37,  65,  84, 129,  73,   44,
   -9,  17,  19,  53,  37,  69,  18,   22,
  -13,   4,  16,  13,  28,  19,  21,   -8,
  -23,  -9,  12,  10,  19,  17,  25,  -16,
  -29, -53, -12,  -3,  -1,  18, -14,  -19,
 -105, -21, -58, -33, -17, -28, -19,  -23,
];

const EG_KNIGHT_PST = [
 -58, -38, -13, -28, -31, -27, -63, -99,
 -25,  -8, -25,  -2,  -9, -25, -24, -52,
 -24, -20,  10,   9,  -1,  -9, -19, -41,
 -17,   3,  22,  22,  22,  11,   8, -18,
 -18,  -6,  16,  25,  16,  17,   4, -18,
 -23,  -3,  -1,  15,  10,  -3, -20, -22,
 -42, -20, -10,  -5,  -2, -20, -23, -44,
 -29, -51, -23, -15, -22, -18, -50, -64,
];

const MG_BISHOP_PST = [
 -29,   4, -82, -37, -25, -42,   7,  -8,
 -26,  16, -18, -13,  30,  59,  18, -47,
 -16,  37,  43,  40,  35,  50,  37,  -2,
  -4,   5,  19,  50,  37,  37,   7,  -2,
  -6,  13,  13,  26,  34,  12,  10,   4,
   0,  15,  15,  15,  14,  27,  18,  10,
   4,  15,  16,   0,   7,  21,  33,   1,
 -33,  -3, -14, -21, -13, -12, -39, -21,
];

const EG_BISHOP_PST = [
 -14, -21, -11,  -8, -7,  -9, -17, -24,
  -8,  -4,   7, -12, -3, -13,  -4, -14,
   2,  -8,   0,  -1, -2,   6,   0,   4,
  -3,   9,  12,   9, 14,  10,   3,   2,
  -6,   3,  13,  19,  7,  10,  -3,  -9,
 -12,  -3,   8,  10, 13,   3,  -7, -15,
 -14, -18,  -7,  -1,  4,  -9, -15, -27,
 -23,  -9, -23,  -5, -9, -16,  -5, -17,
];

const MG_ROOK_PST = [
  32,  42,  32,  51, 63,  9,  31,  43,
  27,  32,  58,  62, 80, 67,  26,  44,
  -5,  19,  26,  36, 17, 45,  61,  16,
 -24, -11,   7,  26, 24, 35,  -8, -20,
 -36, -26, -12,  -1,  9, -7,   6, -23,
 -45, -25, -16, -17,  3,  0,  -5, -33,
 -44, -16, -20,  -9, -1, 11,  -6, -71,
 -19, -13,   1,  17, 16,  7, -37, -26,
];

const EG_ROOK_PST = [
 13, 10, 18, 15, 12,  12,   8,   5,
 11, 13, 13, 11, -3,   3,   8,   3,
  7,  7,  7,  5,  4,  -3,  -5,  -3,
  4,  3, 13,  1,  2,   1,  -1,   2,
  3,  5,  8,  4, -5,  -6,  -8, -11,
 -4,  0, -5, -1, -7, -12,  -8, -16,
 -6, -6,  0,  2, -9,  -9, -11,  -3,
 -9,  2,  3, -1, -5, -13,   4, -20,
];

const MG_QUEEN_PST = [
 -28,   0,  29,  12,  59,  44,  43,  45,
 -24, -39,  -5,   1, -16,  57,  28,  54,
 -13, -17,   7,   8,  29,  56,  47,  57,
 -27, -27, -16, -16,  -1,  17,  -2,   1,
  -9, -26,  -9, -10,  -2,  -4,   3,  -3,
 -14,   2, -11,  -2,  -5,   2,  14,   5,
 -35,  -8,  11,   2,   8,  15,  -3,   1,
  -1, -18,  -9,  10, -15, -25, -31, -50,
];

const EG_QUEEN_PST = [
  -9,  22,  22,  27,  27,  19,  10,  20,
 -17,  20,  32,  41,  58,  25,  30,   0,
 -20,   6,   9,  49,  47,  35,  19,   9,
   3,  22,  24,  45,  57,  40,  57,  36,
 -18,  28,  19,  47,  31,  34,  39,  23,
 -16, -27,  15,   6,   9,  17,  10,   5,
 -22, -23, -30, -16, -16, -23, -36, -32,
 -33, -28, -22, -43,  -5, -32, -20, -41,
];

const MG_KING_PST = [
 -65,  23,  16, -15, -56, -34,   2,  13,
  29,  -1, -20,  -7,  -8,  -4, -38, -29,
  -9,  24,   2, -16, -20,   6,  22, -22,
 -17, -20, -12, -27, -30, -25, -14, -36,
 -49,  -1, -27, -39, -46, -44, -33, -51,
 -14, -14, -22, -46, -44, -30, -15, -27,
   1,   7,  -8, -64, -43, -16,   9,   8,
 -15,  36,  12, -54,   8, -28,  24,  14,
];

const EG_KING_PST = [
 -74, -35, -18, -18, -11,  15,   4, -17,
 -12,  17,  14,  17,  17,  38,  23,  11,
  10,  17,  23,  15,  20,  45,  44,  13,
  -8,  22,  24,  27,  26,  33,  26,   3,
 -18,  -4,  21,  24,  27,  23,   9, -11,
 -19,  -3,  11,  21,  23,  16,   7,  -9,
 -27, -11,   4,  13,  14,   4,  -5, -17,
 -53, -34, -21, -11, -28, -14, -24, -43,
];

const MG_PST = [null, MG_PAWN_PST, MG_KNIGHT_PST, MG_BISHOP_PST, MG_ROOK_PST, MG_QUEEN_PST, MG_KING_PST];
const EG_PST = [null, EG_PAWN_PST, EG_KNIGHT_PST, EG_BISHOP_PST, EG_ROOK_PST, EG_QUEEN_PST, EG_KING_PST];

const PASSED_PAWN_MG = [0, 6, 12, 20, 34, 58, 92, 0];
const PASSED_PAWN_EG = [0, 12, 22, 36, 62, 102, 156, 0];

// Distance from center (0..3) for mop-up evaluation
const CENTER_DIST = new Int8Array(64);
for (let sq = 0; sq < 64; sq++) {
  const r = sq >> 3;
  const f = sq & 7;
  const dr = Math.max(3 - r, r - 4);
  const df = Math.max(3 - f, f - 4);
  CENTER_DIST[sq] = dr + df;
}

// Reusable scratch buffers (zero GC during search)
const wPawnCountByFile = new Int8Array(8);
const bPawnCountByFile = new Int8Array(8);
const wMinPawnRank = new Int8Array(8); // lowest rank (closest to 1st rank)
const wMaxPawnRank = new Int8Array(8); // highest rank (most advanced)
const bMinPawnRank = new Int8Array(8); // lowest rank (most advanced for black)
const bMaxPawnRank = new Int8Array(8); // highest rank (closest to 8th rank)

export function evaluateDetailed(pos: ChessBoard): EvalTermBreakdown {
  const board = pos.board;
  wPawnCountByFile.fill(0);
  bPawnCountByFile.fill(0);
  wMinPawnRank.fill(8);
  wMaxPawnRank.fill(-1);
  bMinPawnRank.fill(8);
  bMaxPawnRank.fill(-1);

  let mgMat = 0;
  let egMat = 0;
  let mgPst = 0;
  let egPst = 0;
  let phase = 0;

  let wBishops = 0;
  let bBishops = 0;

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (p === EMPTY) continue;
    const pt = p & 7;
    const color = (p >> 3) & 1;
    const r = sq >> 3;
    const f = sq & 7;

    phase += PHASE_WEIGHT[pt];

    if (color === WHITE) {
      mgMat += MG_VALUE[pt];
      egMat += EG_VALUE[pt];
      const pstIdx = sq ^ 56;
      mgPst += MG_PST[pt]![pstIdx];
      egPst += EG_PST[pt]![pstIdx];
      if (pt === BISHOP) wBishops++;
      if (pt === PAWN) {
        wPawnCountByFile[f]++;
        if (r < wMinPawnRank[f]) wMinPawnRank[f] = r;
        if (r > wMaxPawnRank[f]) wMaxPawnRank[f] = r;
      }
    } else {
      mgMat -= MG_VALUE[pt];
      egMat -= EG_VALUE[pt];
      mgPst -= MG_PST[pt]![sq];
      egPst -= EG_PST[pt]![sq];
      if (pt === BISHOP) bBishops++;
      if (pt === PAWN) {
        bPawnCountByFile[f]++;
        if (r < bMinPawnRank[f]) bMinPawnRank[f] = r;
        if (r > bMaxPawnRank[f]) bMaxPawnRank[f] = r;
      }
    }
  }

  // Bishop pair
  if (wBishops >= 2) {
    mgMat += 34;
    egMat += 54;
  }
  if (bBishops >= 2) {
    mgMat -= 34;
    egMat -= 54;
  }

  // Pawn structure (doubled, isolated, passed, connected)
  let mgPawnStruct = 0;
  let egPawnStruct = 0;

  for (let f = 0; f < 8; f++) {
    const wc = wPawnCountByFile[f];
    if (wc > 1) {
      mgPawnStruct -= (wc - 1) * 12;
      egPawnStruct -= (wc - 1) * 22;
    }
    const bc = bPawnCountByFile[f];
    if (bc > 1) {
      mgPawnStruct += (bc - 1) * 12;
      egPawnStruct += (bc - 1) * 22;
    }
  }

  let mgMobility = 0;
  let egMobility = 0;
  let mgKingSafety = 0;
  let egKingSafety = 0;

  const wKingSq = pos.kingSq[WHITE];
  const bKingSq = pos.kingSq[BLACK];
  const wKingR = wKingSq >> 3;
  const wKingF = wKingSq & 7;
  const bKingR = bKingSq >> 3;
  const bKingF = bKingSq & 7;

  let wKingAttackers = 0;
  let bKingAttackers = 0;

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (p === EMPTY) continue;
    const pt = p & 7;
    const color = (p >> 3) & 1;
    const r = sq >> 3;
    const f = sq & 7;

    if (pt === PAWN) {
      if (color === WHITE) {
        const hasLeft = f > 0 && wPawnCountByFile[f - 1] > 0;
        const hasRight = f < 7 && wPawnCountByFile[f + 1] > 0;
        if (!hasLeft && !hasRight) {
          mgPawnStruct -= 14;
          egPawnStruct -= 18;
        }
        // Supported or phalanx
        if (
          (f > 0 && r > 0 && (board[sq - 9] === (WHITE << 3 | PAWN) || board[sq - 1] === (WHITE << 3 | PAWN))) ||
          (f < 7 && r > 0 && (board[sq - 7] === (WHITE << 3 | PAWN) || board[sq + 1] === (WHITE << 3 | PAWN)))
        ) {
          mgPawnStruct += 9;
          egPawnStruct += 13;
        }
        // Passed pawn check
        const blockedAhead =
          bMinPawnRank[f] > r ||
          (f > 0 && bMaxPawnRank[f - 1] > r) ||
          (f < 7 && bMaxPawnRank[f + 1] > r);
        if (!blockedAhead) {
          mgPawnStruct += PASSED_PAWN_MG[r];
          let egBonus = PASSED_PAWN_EG[r];
          if (board[sq + 8] === EMPTY) egBonus += 10;
          // King proximity bonus in endgame for advanced passed pawns
          if (r >= 4) {
            const distEnemy = Math.max(Math.abs(bKingR - (r + 1)), Math.abs(bKingF - f));
            const distFriendly = Math.max(Math.abs(wKingR - (r + 1)), Math.abs(wKingF - f));
            egBonus += (distEnemy - distFriendly) * 5;
          }
          egPawnStruct += egBonus;
        }
      } else {
        const hasLeft = f > 0 && bPawnCountByFile[f - 1] > 0;
        const hasRight = f < 7 && bPawnCountByFile[f + 1] > 0;
        if (!hasLeft && !hasRight) {
          mgPawnStruct += 14;
          egPawnStruct += 18;
        }
        if (
          (f > 0 && r < 7 && (board[sq + 7] === (BLACK << 3 | PAWN) || board[sq - 1] === (BLACK << 3 | PAWN))) ||
          (f < 7 && r < 7 && (board[sq + 9] === (BLACK << 3 | PAWN) || board[sq + 1] === (BLACK << 3 | PAWN)))
        ) {
          mgPawnStruct -= 9;
          egPawnStruct -= 13;
        }
        const relR = 7 - r;
        const blockedAhead =
          wMaxPawnRank[f] < r ||
          (f > 0 && wMinPawnRank[f - 1] < r) ||
          (f < 7 && wMinPawnRank[f + 1] < r);
        if (!blockedAhead) {
          mgPawnStruct -= PASSED_PAWN_MG[relR];
          let egBonus = PASSED_PAWN_EG[relR];
          if (board[sq - 8] === EMPTY) egBonus += 10;
          if (relR >= 4) {
            const distEnemy = Math.max(Math.abs(wKingR - (r - 1)), Math.abs(wKingF - f));
            const distFriendly = Math.max(Math.abs(bKingR - (r - 1)), Math.abs(bKingF - f));
            egBonus += (distEnemy - distFriendly) * 5;
          }
          egPawnStruct -= egBonus;
        }
      }
    } else if (pt === KNIGHT) {
      let mob = 0;
      const list = KNIGHT_ATTACKS[sq];
      for (let i = 0; i < list.length; i++) {
        const to = list[i];
        const target = board[to];
        if (target === EMPTY || ((target >> 3) & 1) !== color) {
          mob++;
          const tr = to >> 3;
          const tf = to & 7;
          if (color === WHITE) {
            if (Math.abs(tr - bKingR) <= 1 && Math.abs(tf - bKingF) <= 1) bKingAttackers += 2;
          } else {
            if (Math.abs(tr - wKingR) <= 1 && Math.abs(tf - wKingF) <= 1) wKingAttackers += 2;
          }
        }
      }
      const bonusMg = (mob - 4) * 4;
      const bonusEg = (mob - 4) * 4;
      if (color === WHITE) {
        mgMobility += bonusMg;
        egMobility += bonusEg;
      } else {
        mgMobility -= bonusMg;
        egMobility -= bonusEg;
      }
    } else if (pt === BISHOP) {
      let mob = 0;
      for (let d = 0; d < 4; d++) {
        const dr = DIAG_DIRS[d][0];
        const df = DIAG_DIRS[d][1];
        let nr = r + dr;
        let nf = f + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const target = board[(nr << 3) | nf];
          if (target === EMPTY) {
            mob++;
          } else {
            if (((target >> 3) & 1) !== color) mob++;
            break;
          }
          if (color === WHITE) {
            if (Math.abs(nr - bKingR) <= 1 && Math.abs(nf - bKingF) <= 1) bKingAttackers += 2;
          } else {
            if (Math.abs(nr - wKingR) <= 1 && Math.abs(nf - wKingF) <= 1) wKingAttackers += 2;
          }
          nr += dr;
          nf += df;
        }
      }
      const bonusMg = (mob - 6) * 5;
      const bonusEg = (mob - 6) * 5;
      if (color === WHITE) {
        mgMobility += bonusMg;
        egMobility += bonusEg;
      } else {
        mgMobility -= bonusMg;
        egMobility -= bonusEg;
      }
    } else if (pt === ROOK) {
      let mob = 0;
      for (let d = 0; d < 4; d++) {
        const dr = ORTHO_DIRS[d][0];
        const df = ORTHO_DIRS[d][1];
        let nr = r + dr;
        let nf = f + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const target = board[(nr << 3) | nf];
          if (target === EMPTY) {
            mob++;
          } else {
            if (((target >> 3) & 1) !== color) mob++;
            break;
          }
          if (color === WHITE) {
            if (Math.abs(nr - bKingR) <= 1 && Math.abs(nf - bKingF) <= 1) bKingAttackers += 3;
          } else {
            if (Math.abs(nr - wKingR) <= 1 && Math.abs(nf - wKingF) <= 1) wKingAttackers += 3;
          }
          nr += dr;
          nf += df;
        }
      }
      let fileBonusMg = 0;
      let fileBonusEg = 0;
      if (color === WHITE) {
        if (wPawnCountByFile[f] === 0) {
          if (bPawnCountByFile[f] === 0) {
            fileBonusMg += 24;
            fileBonusEg += 14;
          } else {
            fileBonusMg += 13;
            fileBonusEg += 8;
          }
        }
        if (r === 6) {
          fileBonusMg += 18;
          fileBonusEg += 26;
        }
        mgMobility += (mob - 7) * 3 + fileBonusMg;
        egMobility += (mob - 7) * 4 + fileBonusEg;
      } else {
        if (bPawnCountByFile[f] === 0) {
          if (wPawnCountByFile[f] === 0) {
            fileBonusMg += 24;
            fileBonusEg += 14;
          } else {
            fileBonusMg += 13;
            fileBonusEg += 8;
          }
        }
        if (r === 1) {
          fileBonusMg += 18;
          fileBonusEg += 26;
        }
        mgMobility -= (mob - 7) * 3 + fileBonusMg;
        egMobility -= (mob - 7) * 4 + fileBonusEg;
      }
    } else if (pt === QUEEN) {
      let mob = 0;
      for (let d = 0; d < 4; d++) {
        const dr = DIAG_DIRS[d][0];
        const df = DIAG_DIRS[d][1];
        let nr = r + dr;
        let nf = f + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const target = board[(nr << 3) | nf];
          if (target === EMPTY) mob++;
          else {
            if (((target >> 3) & 1) !== color) mob++;
            break;
          }
          if (color === WHITE) {
            if (Math.abs(nr - bKingR) <= 1 && Math.abs(nf - bKingF) <= 1) bKingAttackers += 5;
          } else {
            if (Math.abs(nr - wKingR) <= 1 && Math.abs(nf - wKingF) <= 1) wKingAttackers += 5;
          }
          nr += dr;
          nf += df;
        }
      }
      for (let d = 0; d < 4; d++) {
        const dr = ORTHO_DIRS[d][0];
        const df = ORTHO_DIRS[d][1];
        let nr = r + dr;
        let nf = f + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const target = board[(nr << 3) | nf];
          if (target === EMPTY) mob++;
          else {
            if (((target >> 3) & 1) !== color) mob++;
            break;
          }
          if (color === WHITE) {
            if (Math.abs(nr - bKingR) <= 1 && Math.abs(nf - bKingF) <= 1) bKingAttackers += 5;
          } else {
            if (Math.abs(nr - wKingR) <= 1 && Math.abs(nf - wKingF) <= 1) wKingAttackers += 5;
          }
          nr += dr;
          nf += df;
        }
      }
      const bonusMg = (mob - 14) * 2;
      const bonusEg = (mob - 14) * 3;
      if (color === WHITE) {
        mgMobility += bonusMg;
        egMobility += bonusEg;
      } else {
        mgMobility -= bonusMg;
        egMobility -= bonusEg;
      }
    }
  }

  // King safety: pawn shield + attacker danger
  if (wKingR <= 1) {
    for (let df = -1; df <= 1; df++) {
      const f = wKingF + df;
      if (f < 0 || f >= 8) continue;
      if (board[(1 << 3) | f] === (WHITE << 3 | PAWN)) mgKingSafety += 14;
      else if (board[(2 << 3) | f] === (WHITE << 3 | PAWN)) mgKingSafety += 7;
      else if (wPawnCountByFile[f] === 0) mgKingSafety -= 16;
    }
  }
  if (bKingR >= 6) {
    for (let df = -1; df <= 1; df++) {
      const f = bKingF + df;
      if (f < 0 || f >= 8) continue;
      if (board[(6 << 3) | f] === (BLACK << 3 | PAWN)) mgKingSafety -= 14;
      else if (board[(5 << 3) | f] === (BLACK << 3 | PAWN)) mgKingSafety -= 7;
      else if (bPawnCountByFile[f] === 0) mgKingSafety += 16;
    }
  }
  mgKingSafety -= wKingAttackers * wKingAttackers * 2;
  mgKingSafety += bKingAttackers * bKingAttackers * 2;

  const clampedPhase = Math.min(24, phase);
  const mgWeight = clampedPhase;
  const egWeight = 24 - clampedPhase;

  const taper = (mg: number, eg: number) =>
    Math.round((mg * mgWeight + eg * egWeight) / 24);

  const material = taper(mgMat, egMat);
  const pst = taper(mgPst, egPst);
  const mobility = taper(mgMobility, egMobility);
  const pawnStructure = taper(mgPawnStruct, egPawnStruct);
  const kingSafety = taper(mgKingSafety, egKingSafety);
  const tempo = pos.turn === WHITE ? 14 : -14;

  // Endgame mop-up evaluation (drives winning side to force checkmate in bare-king endgames)
  let mopUp = 0;
  if (clampedPhase <= 6) {
    const rawTotal = material + pst;
    if (rawTotal > 250) {
      const manhattan = Math.abs(wKingR - bKingR) + Math.abs(wKingF - bKingF);
      mopUp = Math.round(
        ((CENTER_DIST[bKingSq] * 14 + (14 - manhattan) * 7) * (6 - clampedPhase)) / 6
      );
    } else if (rawTotal < -250) {
      const manhattan = Math.abs(wKingR - bKingR) + Math.abs(wKingF - bKingF);
      mopUp = -Math.round(
        ((CENTER_DIST[wKingSq] * 14 + (14 - manhattan) * 7) * (6 - clampedPhase)) / 6
      );
    }
  }

  const totalWhiteCp =
    material + pst + mobility + pawnStructure + kingSafety + tempo + mopUp;

  return {
    material,
    pst,
    mobility,
    pawnStructure,
    kingSafety,
    tempo,
    mopUp,
    phase: clampedPhase,
    totalWhiteCp,
  };
}

// Fast scalar evaluation from side-to-move perspective for Negamax search
export function evaluate(pos: ChessBoard): number {
  const b = evaluateDetailed(pos);
  return pos.turn === WHITE ? b.totalWhiteCp : -b.totalWhiteCp;
}
