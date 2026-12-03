import {
  BB,
  BISHOP,
  BK,
  BK_CASTLE,
  BLACK,
  BN,
  BP,
  BQ,
  BQ_CASTLE,
  BR,
  Color,
  EMPTY,
  GameOutcome,
  KING,
  KNIGHT,
  PAWN,
  PieceType,
  QUEEN,
  ROOK,
  START_FEN,
  WB,
  WHITE,
  WK,
  WK_CASTLE,
  WN,
  WP,
  WQ,
  WQ_CASTLE,
  WR,
} from './types';

// Move bit-packing (32-bit integer)
// bits 0..5: from (0..63)
// bits 6..11: to (0..63)
// bits 12..15: flags
//   0 = quiet
//   1 = double pawn push
//   2 = king castle
//   3 = queen castle
//   4 = capture
//   5 = en passant
//   8..11 = promo quiet (8 + (promoType - 2))
//   12..15 = promo capture (12 + (promoType - 2))

export const FLAG_QUIET = 0;
export const FLAG_DOUBLE_PAWN = 1;
export const FLAG_KING_CASTLE = 2;
export const FLAG_QUEEN_CASTLE = 3;
export const FLAG_CAPTURE = 4;
export const FLAG_EP = 5;

export function encodeMove(from: number, to: number, flags: number): number {
  return (from & 0x3f) | ((to & 0x3f) << 6) | ((flags & 0xf) << 12);
}

export function moveFrom(m: number): number {
  return m & 0x3f;
}

export function moveTo(m: number): number {
  return (m >> 6) & 0x3f;
}

export function moveFlags(m: number): number {
  return (m >> 12) & 0xf;
}

export function isCaptureMove(m: number): boolean {
  return ((m >> 12) & 4) !== 0;
}

export function isPromoMove(m: number): boolean {
  return ((m >> 12) & 8) !== 0;
}

export function promoPieceType(m: number): PieceType {
  return (((m >> 12) & 3) + 2) as PieceType;
}

export function isCastleMove(m: number): boolean {
  const f = (m >> 12) & 0xf;
  return f === FLAG_KING_CASTLE || f === FLAG_QUEEN_CASTLE;
}

export function isEnPassantMove(m: number): boolean {
  return ((m >> 12) & 0xf) === FLAG_EP;
}

export function pieceType(piece: number): number {
  return piece & 7;
}

export function pieceColor(piece: number): Color {
  return ((piece >> 3) & 1) as Color;
}

export function makePiece(color: Color, type: number): number {
  return (color << 3) | type;
}

export function squareRank(sq: number): number {
  return sq >> 3;
}

export function squareFile(sq: number): number {
  return sq & 7;
}

export function makeSquare(file: number, rank: number): number {
  return (rank << 3) | file;
}

const FILES = 'abcdefgh';
const RANKS = '12345678';

export function squareToAlgebraic(sq: number): string {
  return FILES[sq & 7] + RANKS[sq >> 3];
}

export function algebraicToSquare(alg: string): number {
  if (alg.length < 2) return -1;
  const f = FILES.indexOf(alg[0]);
  const r = RANKS.indexOf(alg[1]);
  if (f < 0 || r < 0) return -1;
  return (r << 3) | f;
}

export function moveToUci(m: number): string {
  if (m === 0) return '0000';
  let str = squareToAlgebraic(moveFrom(m)) + squareToAlgebraic(moveTo(m));
  if (isPromoMove(m)) {
    const pt = promoPieceType(m);
    str += pt === QUEEN ? 'q' : pt === ROOK ? 'r' : pt === BISHOP ? 'b' : 'n';
  }
  return str;
}

// Precomputed lookup tables
export const KNIGHT_ATTACKS: number[][] = Array.from({ length: 64 }, (_, sq) => {
  const r = sq >> 3;
  const f = sq & 7;
  const deltas = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  const list: number[] = [];
  for (const [dr, df] of deltas) {
    const nr = r + dr;
    const nf = f + df;
    if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      list.push((nr << 3) | nf);
    }
  }
  return list;
});

export const KING_ATTACKS: number[][] = Array.from({ length: 64 }, (_, sq) => {
  const r = sq >> 3;
  const f = sq & 7;
  const list: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let df = -1; df <= 1; df++) {
      if (dr === 0 && df === 0) continue;
      const nr = r + dr;
      const nf = f + df;
      if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        list.push((nr << 3) | nf);
      }
    }
  }
  return list;
});

export const DIAG_DIRS: [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export const ORTHO_DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// Castling rights mask per square
const CASTLE_MASK = new Uint8Array(64).fill(15);
CASTLE_MASK[0] &= ~WQ_CASTLE; // a1
CASTLE_MASK[4] &= ~(WK_CASTLE | WQ_CASTLE); // e1
CASTLE_MASK[7] &= ~WK_CASTLE; // h1
CASTLE_MASK[56] &= ~BQ_CASTLE; // a8
CASTLE_MASK[60] &= ~(BK_CASTLE | BQ_CASTLE); // e8
CASTLE_MASK[63] &= ~BK_CASTLE; // h8

// Deterministic SplitMix32 Zobrist Keys (dual 32-bit for fast 64-bit hashes without BigInt)
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

const rng = createRng(0x570c4f15);
export const ZOBRIST_PIECE_HI = new Uint32Array(16 * 64);
export const ZOBRIST_PIECE_LO = new Uint32Array(16 * 64);
for (let i = 0; i < 16 * 64; i++) {
  ZOBRIST_PIECE_HI[i] = rng();
  ZOBRIST_PIECE_LO[i] = rng();
}
export const ZOBRIST_SIDE_HI = rng();
export const ZOBRIST_SIDE_LO = rng();
export const ZOBRIST_CASTLE_HI = new Uint32Array(16);
export const ZOBRIST_CASTLE_LO = new Uint32Array(16);
for (let i = 0; i < 16; i++) {
  ZOBRIST_CASTLE_HI[i] = rng();
  ZOBRIST_CASTLE_LO[i] = rng();
}
export const ZOBRIST_EP_HI = new Uint32Array(8);
export const ZOBRIST_EP_LO = new Uint32Array(8);
for (let i = 0; i < 8; i++) {
  ZOBRIST_EP_HI[i] = rng();
  ZOBRIST_EP_LO[i] = rng();
}

const FEN_TO_PIECE: Record<string, number> = {
  P: WP,
  N: WN,
  B: WB,
  R: WR,
  Q: WQ,
  K: WK,
  p: BP,
  n: BN,
  b: BB,
  r: BR,
  q: BQ,
  k: BK,
};

const PIECE_TO_FEN = [
  '', 'P', 'N', 'B', 'R', 'Q', 'K', '',
  '', 'p', 'n', 'b', 'r', 'q', 'k', '',
];

const PIECE_SAN_CHAR = ['', '', 'N', 'B', 'R', 'Q', 'K'];

export interface UndoEntry {
  move: number;
  captured: number;
  castling: number;
  epSquare: number;
  halfmove: number;
  hashHi: number;
  hashLo: number;
}

const MAX_UNDO = 1024;

export class ChessBoard {
  public board = new Uint8Array(64);
  public turn: Color = WHITE;
  public castling = 0;
  public epSquare = -1;
  public halfmove = 0;
  public fullmove = 1;
  public kingSq = new Int8Array(2);
  public hashHi = 0;
  public hashLo = 0;

  // Undo stack (pre-allocated typed arrays for zero-GC search)
  public ply = 0;
  private undoMove = new Int32Array(MAX_UNDO);
  private undoCaptured = new Uint8Array(MAX_UNDO);
  private undoCastling = new Uint8Array(MAX_UNDO);
  private undoEp = new Int8Array(MAX_UNDO);
  private undoHalfmove = new Uint16Array(MAX_UNDO);
  private undoHashHi = new Uint32Array(MAX_UNDO);
  private undoHashLo = new Uint32Array(MAX_UNDO);

  // Full game history hashes for threefold repetition
  public positionHistoryHi: number[] = [];
  public positionHistoryLo: number[] = [];

  constructor(fen: string = START_FEN) {
    this.loadFen(fen);
  }

  public clone(): ChessBoard {
    const copy = new ChessBoard(this.toFen());
    copy.positionHistoryHi = [...this.positionHistoryHi];
    copy.positionHistoryLo = [...this.positionHistoryLo];
    return copy;
  }

  public loadFen(fen: string): boolean {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) return false;

    const [placement, sideStr, castleStr, epStr, halfStr, fullStr] = parts;
    const ranks = placement.split('/');
    if (ranks.length !== 8) return false;

    const newBoard = new Uint8Array(64);
    const newKingSq = new Int8Array([-1, -1]);

    for (let fenRank = 0; fenRank < 8; fenRank++) {
      const rank = 7 - fenRank;
      let file = 0;
      for (const ch of ranks[fenRank]) {
        if (ch >= '1' && ch <= '8') {
          file += parseInt(ch, 10);
        } else {
          const piece = FEN_TO_PIECE[ch];
          if (!piece || file >= 8) return false;
          const sq = (rank << 3) | file;
          newBoard[sq] = piece;
          if (piece === WK) newKingSq[WHITE] = sq;
          if (piece === BK) newKingSq[BLACK] = sq;
          file++;
        }
      }
      if (file !== 8) return false;
    }

    if (newKingSq[WHITE] === -1 || newKingSq[BLACK] === -1) return false;
    if (sideStr !== 'w' && sideStr !== 'b') return false;

    let castling = 0;
    if (castleStr !== '-') {
      for (const ch of castleStr) {
        if (ch === 'K') castling |= WK_CASTLE;
        else if (ch === 'Q') castling |= WQ_CASTLE;
        else if (ch === 'k') castling |= BK_CASTLE;
        else if (ch === 'q') castling |= BQ_CASTLE;
        else return false;
      }
    }

    let epSquare = -1;
    if (epStr !== '-') {
      epSquare = algebraicToSquare(epStr);
      if (epSquare === -1) return false;
    }

    const halfmove = halfStr ? Math.max(0, parseInt(halfStr, 10) || 0) : 0;
    const fullmove = fullStr ? Math.max(1, parseInt(fullStr, 10) || 1) : 1;

    this.board.set(newBoard);
    this.kingSq.set(newKingSq);
    this.turn = sideStr === 'w' ? WHITE : BLACK;
    this.castling = castling;
    this.epSquare = epSquare;
    this.halfmove = halfmove;
    this.fullmove = fullmove;
    this.ply = 0;
    this.recomputeHash();
    this.positionHistoryHi = [this.hashHi];
    this.positionHistoryLo = [this.hashLo];
    return true;
  }

  public toFen(): string {
    const rankStrs: string[] = [];
    for (let rank = 7; rank >= 0; rank--) {
      let row = '';
      let empty = 0;
      for (let file = 0; file < 8; file++) {
        const p = this.board[(rank << 3) | file];
        if (p === EMPTY) {
          empty++;
        } else {
          if (empty > 0) {
            row += empty.toString();
            empty = 0;
          }
          row += PIECE_TO_FEN[p];
        }
      }
      if (empty > 0) row += empty.toString();
      rankStrs.push(row);
    }

    let castleStr = '';
    if (this.castling & WK_CASTLE) castleStr += 'K';
    if (this.castling & WQ_CASTLE) castleStr += 'Q';
    if (this.castling & BK_CASTLE) castleStr += 'k';
    if (this.castling & BQ_CASTLE) castleStr += 'q';
    if (!castleStr) castleStr = '-';

    const epStr = this.epSquare === -1 ? '-' : squareToAlgebraic(this.epSquare);
    const sideStr = this.turn === WHITE ? 'w' : 'b';
    return `${rankStrs.join('/')} ${sideStr} ${castleStr} ${epStr} ${this.halfmove} ${this.fullmove}`;
  }

  public recomputeHash(): void {
    let hi = 0;
    let lo = 0;
    for (let sq = 0; sq < 64; sq++) {
      const p = this.board[sq];
      if (p !== EMPTY) {
        const idx = (p << 6) | sq;
        hi ^= ZOBRIST_PIECE_HI[idx];
        lo ^= ZOBRIST_PIECE_LO[idx];
      }
    }
    if (this.turn === BLACK) {
      hi ^= ZOBRIST_SIDE_HI;
      lo ^= ZOBRIST_SIDE_LO;
    }
    hi ^= ZOBRIST_CASTLE_HI[this.castling];
    lo ^= ZOBRIST_CASTLE_LO[this.castling];
    if (this.epSquare !== -1) {
      const epFile = this.epSquare & 7;
      hi ^= ZOBRIST_EP_HI[epFile];
      lo ^= ZOBRIST_EP_LO[epFile];
    }
    this.hashHi = hi >>> 0;
    this.hashLo = lo >>> 0;
  }

  public isSquareAttacked(sq: number, byColor: Color): boolean {
    const r = sq >> 3;
    const f = sq & 7;
    const board = this.board;

    // 1. Pawn attacks
    if (byColor === WHITE) {
      if (r > 0) {
        if (f > 0 && board[sq - 9] === WP) return true;
        if (f < 7 && board[sq - 7] === WP) return true;
      }
    } else {
      if (r < 7) {
        if (f > 0 && board[sq + 7] === BP) return true;
        if (f < 7 && board[sq + 9] === BP) return true;
      }
    }

    // 2. Knight attacks
    const enemyKnight = (byColor << 3) | KNIGHT;
    const kList = KNIGHT_ATTACKS[sq];
    for (let i = 0; i < kList.length; i++) {
      if (board[kList[i]] === enemyKnight) return true;
    }

    // 3. King attacks
    const enemyKing = (byColor << 3) | KING;
    const kingList = KING_ATTACKS[sq];
    for (let i = 0; i < kingList.length; i++) {
      if (board[kingList[i]] === enemyKing) return true;
    }

    // 4. Diagonal sliders (Bishop / Queen)
    const enemyBishop = (byColor << 3) | BISHOP;
    const enemyQueen = (byColor << 3) | QUEEN;
    for (let d = 0; d < 4; d++) {
      const dr = DIAG_DIRS[d][0];
      const df = DIAG_DIRS[d][1];
      let nr = r + dr;
      let nf = f + df;
      while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        const p = board[(nr << 3) | nf];
        if (p !== EMPTY) {
          if (p === enemyBishop || p === enemyQueen) return true;
          break;
        }
        nr += dr;
        nf += df;
      }
    }

    // 5. Orthogonal sliders (Rook / Queen)
    const enemyRook = (byColor << 3) | ROOK;
    for (let d = 0; d < 4; d++) {
      const dr = ORTHO_DIRS[d][0];
      const df = ORTHO_DIRS[d][1];
      let nr = r + dr;
      let nf = f + df;
      while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        const p = board[(nr << 3) | nf];
        if (p !== EMPTY) {
          if (p === enemyRook || p === enemyQueen) return true;
          break;
        }
        nr += dr;
        nf += df;
      }
    }

    return false;
  }

  public isInCheck(color: Color = this.turn): boolean {
    return this.isSquareAttacked(this.kingSq[color], (color ^ 1) as Color);
  }

  public makeMove(m: number, recordHistory = false): boolean {
    const from = m & 0x3f;
    const to = (m >> 6) & 0x3f;
    const flags = (m >> 12) & 0xf;

    const board = this.board;
    const us = this.turn;
    const them = (us ^ 1) as Color;
    const movedPiece = board[from];
    const movedType = movedPiece & 7;
    const captured = flags === FLAG_EP ? ((them << 3) | PAWN) : board[to];

    // Save undo state
    const p = this.ply;
    this.undoMove[p] = m;
    this.undoCaptured[p] = captured;
    this.undoCastling[p] = this.castling;
    this.undoEp[p] = this.epSquare;
    this.undoHalfmove[p] = this.halfmove;
    this.undoHashHi[p] = this.hashHi;
    this.undoHashLo[p] = this.hashLo;
    this.ply++;

    let hi = this.hashHi;
    let lo = this.hashLo;

    // Remove old EP hash
    if (this.epSquare !== -1) {
      const epFile = this.epSquare & 7;
      hi ^= ZOBRIST_EP_HI[epFile];
      lo ^= ZOBRIST_EP_LO[epFile];
    }

    // Remove old castling hash
    hi ^= ZOBRIST_CASTLE_HI[this.castling];
    lo ^= ZOBRIST_CASTLE_LO[this.castling];

    // Remove moved piece from `from`
    const fromIdx = (movedPiece << 6) | from;
    hi ^= ZOBRIST_PIECE_HI[fromIdx];
    lo ^= ZOBRIST_PIECE_LO[fromIdx];
    board[from] = EMPTY;

    // Handle capture
    if (flags === FLAG_EP) {
      const capSq = us === WHITE ? to - 8 : to + 8;
      const capPiece = board[capSq];
      const capIdx = (capPiece << 6) | capSq;
      hi ^= ZOBRIST_PIECE_HI[capIdx];
      lo ^= ZOBRIST_PIECE_LO[capIdx];
      board[capSq] = EMPTY;
    } else if (board[to] !== EMPTY) {
      const capPiece = board[to];
      const capIdx = (capPiece << 6) | to;
      hi ^= ZOBRIST_PIECE_HI[capIdx];
      lo ^= ZOBRIST_PIECE_LO[capIdx];
    }

    // Place moved (or promoted) piece on `to`
    const placedPiece =
      flags & 8 ? ((us << 3) | ((flags & 3) + 2)) : movedPiece;
    board[to] = placedPiece;
    const toIdx = (placedPiece << 6) | to;
    hi ^= ZOBRIST_PIECE_HI[toIdx];
    lo ^= ZOBRIST_PIECE_LO[toIdx];

    if (movedType === KING) {
      this.kingSq[us] = to;
      if (flags === FLAG_KING_CASTLE) {
        const rFrom = us === WHITE ? 7 : 63;
        const rTo = us === WHITE ? 5 : 61;
        const rook = board[rFrom];
        board[rFrom] = EMPTY;
        board[rTo] = rook;
        hi ^= ZOBRIST_PIECE_HI[(rook << 6) | rFrom] ^ ZOBRIST_PIECE_HI[(rook << 6) | rTo];
        lo ^= ZOBRIST_PIECE_LO[(rook << 6) | rFrom] ^ ZOBRIST_PIECE_LO[(rook << 6) | rTo];
      } else if (flags === FLAG_QUEEN_CASTLE) {
        const rFrom = us === WHITE ? 0 : 56;
        const rTo = us === WHITE ? 3 : 59;
        const rook = board[rFrom];
        board[rFrom] = EMPTY;
        board[rTo] = rook;
        hi ^= ZOBRIST_PIECE_HI[(rook << 6) | rFrom] ^ ZOBRIST_PIECE_HI[(rook << 6) | rTo];
        lo ^= ZOBRIST_PIECE_LO[(rook << 6) | rFrom] ^ ZOBRIST_PIECE_LO[(rook << 6) | rTo];
      }
    }

    // Update castling rights
    this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
    hi ^= ZOBRIST_CASTLE_HI[this.castling];
    lo ^= ZOBRIST_CASTLE_LO[this.castling];

    // Update EP square
    if (flags === FLAG_DOUBLE_PAWN) {
      this.epSquare = us === WHITE ? from + 8 : from - 8;
      const epFile = this.epSquare & 7;
      hi ^= ZOBRIST_EP_HI[epFile];
      lo ^= ZOBRIST_EP_LO[epFile];
    } else {
      this.epSquare = -1;
    }

    // Update clocks & turn
    if (movedType === PAWN || (flags & 4) !== 0) {
      this.halfmove = 0;
    } else {
      this.halfmove++;
    }
    if (us === BLACK) this.fullmove++;

    this.turn = them;
    hi ^= ZOBRIST_SIDE_HI;
    lo ^= ZOBRIST_SIDE_LO;

    this.hashHi = hi >>> 0;
    this.hashLo = lo >>> 0;

    // Verify king not left in check
    if (this.isSquareAttacked(this.kingSq[us], them)) {
      this.unmakeMove();
      return false;
    }

    if (recordHistory) {
      this.positionHistoryHi.push(this.hashHi);
      this.positionHistoryLo.push(this.hashLo);
    }

    return true;
  }

  public unmakeMove(popHistory = false): void {
    this.ply--;
    const p = this.ply;
    const m = this.undoMove[p];
    const captured = this.undoCaptured[p];
    const from = m & 0x3f;
    const to = (m >> 6) & 0x3f;
    const flags = (m >> 12) & 0xf;

    const them = this.turn;
    const us = (them ^ 1) as Color;
    this.turn = us;
    if (us === BLACK) this.fullmove--;

    this.castling = this.undoCastling[p];
    this.epSquare = this.undoEp[p];
    this.halfmove = this.undoHalfmove[p];
    this.hashHi = this.undoHashHi[p];
    this.hashLo = this.undoHashLo[p];

    const board = this.board;
    const pieceOnTo = board[to];
    const restoredPiece = flags & 8 ? ((us << 3) | PAWN) : pieceOnTo;

    board[from] = restoredPiece;

    if (flags === FLAG_EP) {
      board[to] = EMPTY;
      const capSq = us === WHITE ? to - 8 : to + 8;
      board[capSq] = captured;
    } else {
      board[to] = captured;
    }

    if ((restoredPiece & 7) === KING) {
      this.kingSq[us] = from;
      if (flags === FLAG_KING_CASTLE) {
        const rFrom = us === WHITE ? 7 : 63;
        const rTo = us === WHITE ? 5 : 61;
        board[rFrom] = board[rTo];
        board[rTo] = EMPTY;
      } else if (flags === FLAG_QUEEN_CASTLE) {
        const rFrom = us === WHITE ? 0 : 56;
        const rTo = us === WHITE ? 3 : 59;
        board[rFrom] = board[rTo];
        board[rTo] = EMPTY;
      }
    }

    if (popHistory && this.positionHistoryHi.length > 1) {
      this.positionHistoryHi.pop();
      this.positionHistoryLo.pop();
    }
  }

  // Null move for Null Move Pruning inside search
  public makeNullMove(): void {
    const p = this.ply;
    this.undoMove[p] = 0;
    this.undoCaptured[p] = 0;
    this.undoCastling[p] = this.castling;
    this.undoEp[p] = this.epSquare;
    this.undoHalfmove[p] = this.halfmove;
    this.undoHashHi[p] = this.hashHi;
    this.undoHashLo[p] = this.hashLo;
    this.ply++;

    let hi = this.hashHi ^ ZOBRIST_SIDE_HI;
    let lo = this.hashLo ^ ZOBRIST_SIDE_LO;
    if (this.epSquare !== -1) {
      const epFile = this.epSquare & 7;
      hi ^= ZOBRIST_EP_HI[epFile];
      lo ^= ZOBRIST_EP_LO[epFile];
      this.epSquare = -1;
    }
    this.turn = (this.turn ^ 1) as Color;
    this.halfmove++;
    this.hashHi = hi >>> 0;
    this.hashLo = lo >>> 0;
  }

  public unmakeNullMove(): void {
    this.ply--;
    const p = this.ply;
    this.turn = (this.turn ^ 1) as Color;
    this.castling = this.undoCastling[p];
    this.epSquare = this.undoEp[p];
    this.halfmove = this.undoHalfmove[p];
    this.hashHi = this.undoHashHi[p];
    this.hashLo = this.undoHashLo[p];
  }

  public generatePseudoLegalMoves(out: Int32Array, capturesOnly = false): number {
    let count = 0;
    const board = this.board;
    const us = this.turn;
    const them = (us ^ 1) as Color;

    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq];
      if (p === EMPTY || ((p >> 3) & 1) !== us) continue;

      const pt = p & 7;
      const r = sq >> 3;
      const f = sq & 7;

      if (pt === PAWN) {
        const dir = us === WHITE ? 8 : -8;
        const startRank = us === WHITE ? 1 : 6;
        const promoRank = us === WHITE ? 6 : 1;
        const oneStep = sq + dir;

        // Quiet pushes
        if (!capturesOnly && board[oneStep] === EMPTY) {
          if (r === promoRank) {
            out[count++] = encodeMove(sq, oneStep, 8); // N
            out[count++] = encodeMove(sq, oneStep, 9); // B
            out[count++] = encodeMove(sq, oneStep, 10); // R
            out[count++] = encodeMove(sq, oneStep, 11); // Q
          } else {
            out[count++] = encodeMove(sq, oneStep, FLAG_QUIET);
            if (r === startRank) {
              const twoStep = sq + dir * 2;
              if (board[twoStep] === EMPTY) {
                out[count++] = encodeMove(sq, twoStep, FLAG_DOUBLE_PAWN);
              }
            }
          }
        } else if (capturesOnly && r === promoRank && board[oneStep] === EMPTY) {
          // Include queen promotion in quiescence
          out[count++] = encodeMove(sq, oneStep, 11);
        }

        // Pawn captures
        for (const df of [-1, 1]) {
          const nf = f + df;
          if (nf < 0 || nf >= 8) continue;
          const capSq = oneStep + df;
          const target = board[capSq];
          if (target !== EMPTY && ((target >> 3) & 1) === them) {
            if (r === promoRank) {
              out[count++] = encodeMove(sq, capSq, 12); // N
              out[count++] = encodeMove(sq, capSq, 13); // B
              out[count++] = encodeMove(sq, capSq, 14); // R
              out[count++] = encodeMove(sq, capSq, 15); // Q
            } else {
              out[count++] = encodeMove(sq, capSq, FLAG_CAPTURE);
            }
          } else if (capSq === this.epSquare) {
            out[count++] = encodeMove(sq, capSq, FLAG_EP);
          }
        }
      } else if (pt === KNIGHT) {
        const list = KNIGHT_ATTACKS[sq];
        for (let i = 0; i < list.length; i++) {
          const to = list[i];
          const target = board[to];
          if (target === EMPTY) {
            if (!capturesOnly) out[count++] = encodeMove(sq, to, FLAG_QUIET);
          } else if (((target >> 3) & 1) === them) {
            out[count++] = encodeMove(sq, to, FLAG_CAPTURE);
          }
        }
      } else if (pt === KING) {
        const list = KING_ATTACKS[sq];
        for (let i = 0; i < list.length; i++) {
          const to = list[i];
          const target = board[to];
          if (target === EMPTY) {
            if (!capturesOnly) out[count++] = encodeMove(sq, to, FLAG_QUIET);
          } else if (((target >> 3) & 1) === them) {
            out[count++] = encodeMove(sq, to, FLAG_CAPTURE);
          }
        }

        // Castling
        if (!capturesOnly) {
          if (us === WHITE && sq === 4) {
            if (
              (this.castling & WK_CASTLE) &&
              board[5] === EMPTY &&
              board[6] === EMPTY &&
              board[7] === WR &&
              !this.isSquareAttacked(4, BLACK) &&
              !this.isSquareAttacked(5, BLACK) &&
              !this.isSquareAttacked(6, BLACK)
            ) {
              out[count++] = encodeMove(4, 6, FLAG_KING_CASTLE);
            }
            if (
              (this.castling & WQ_CASTLE) &&
              board[3] === EMPTY &&
              board[2] === EMPTY &&
              board[1] === EMPTY &&
              board[0] === WR &&
              !this.isSquareAttacked(4, BLACK) &&
              !this.isSquareAttacked(3, BLACK) &&
              !this.isSquareAttacked(2, BLACK)
            ) {
              out[count++] = encodeMove(4, 2, FLAG_QUEEN_CASTLE);
            }
          } else if (us === BLACK && sq === 60) {
            if (
              (this.castling & BK_CASTLE) &&
              board[61] === EMPTY &&
              board[62] === EMPTY &&
              board[63] === BR &&
              !this.isSquareAttacked(60, WHITE) &&
              !this.isSquareAttacked(61, WHITE) &&
              !this.isSquareAttacked(62, WHITE)
            ) {
              out[count++] = encodeMove(60, 62, FLAG_KING_CASTLE);
            }
            if (
              (this.castling & BQ_CASTLE) &&
              board[59] === EMPTY &&
              board[58] === EMPTY &&
              board[57] === EMPTY &&
              board[56] === BR &&
              !this.isSquareAttacked(60, WHITE) &&
              !this.isSquareAttacked(59, WHITE) &&
              !this.isSquareAttacked(58, WHITE)
            ) {
              out[count++] = encodeMove(60, 58, FLAG_QUEEN_CASTLE);
            }
          }
        }
      } else {
        // Sliders: Bishop (3), Rook (4), Queen (5)
        if (pt === BISHOP || pt === QUEEN) {
          for (let d = 0; d < 4; d++) {
            const dr = DIAG_DIRS[d][0];
            const df = DIAG_DIRS[d][1];
            let nr = r + dr;
            let nf = f + df;
            while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
              const to = (nr << 3) | nf;
              const target = board[to];
              if (target === EMPTY) {
                if (!capturesOnly) out[count++] = encodeMove(sq, to, FLAG_QUIET);
              } else {
                if (((target >> 3) & 1) === them) {
                  out[count++] = encodeMove(sq, to, FLAG_CAPTURE);
                }
                break;
              }
              nr += dr;
              nf += df;
            }
          }
        }
        if (pt === ROOK || pt === QUEEN) {
          for (let d = 0; d < 4; d++) {
            const dr = ORTHO_DIRS[d][0];
            const df = ORTHO_DIRS[d][1];
            let nr = r + dr;
            let nf = f + df;
            while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
              const to = (nr << 3) | nf;
              const target = board[to];
              if (target === EMPTY) {
                if (!capturesOnly) out[count++] = encodeMove(sq, to, FLAG_QUIET);
              } else {
                if (((target >> 3) & 1) === them) {
                  out[count++] = encodeMove(sq, to, FLAG_CAPTURE);
                }
                break;
              }
              nr += dr;
              nf += df;
            }
          }
        }
      }
    }

    return count;
  }

  public generateLegalMoves(): number[] {
    const buf = new Int32Array(256);
    const n = this.generatePseudoLegalMoves(buf, false);
    const legal: number[] = [];
    for (let i = 0; i < n; i++) {
      const m = buf[i];
      if (this.makeMove(m, false)) {
        legal.push(m);
        this.unmakeMove(false);
      }
    }
    return legal;
  }

  public parseUciMove(uci: string): number | null {
    const legal = this.generateLegalMoves();
    for (const m of legal) {
      if (moveToUci(m) === uci) return m;
    }
    return null;
  }

  public moveToSan(m: number, legalMovesCache?: number[]): string {
    const from = moveFrom(m);
    const to = moveTo(m);
    const flags = moveFlags(m);

    if (flags === FLAG_KING_CASTLE) {
      let san = 'O-O';
      if (this.makeMove(m, false)) {
        if (this.isInCheck()) {
          san += this.generateLegalMoves().length === 0 ? '#' : '+';
        }
        this.unmakeMove(false);
      }
      return san;
    }
    if (flags === FLAG_QUEEN_CASTLE) {
      let san = 'O-O-O';
      if (this.makeMove(m, false)) {
        if (this.isInCheck()) {
          san += this.generateLegalMoves().length === 0 ? '#' : '+';
        }
        this.unmakeMove(false);
      }
      return san;
    }

    const piece = this.board[from];
    const pt = piece & 7;
    const capture = isCaptureMove(m);
    let san = '';

    if (pt === PAWN) {
      if (capture) {
        san += FILES[from & 7] + 'x';
      }
      san += squareToAlgebraic(to);
      if (isPromoMove(m)) {
        san += '=' + PIECE_SAN_CHAR[promoPieceType(m)];
      }
    } else {
      san += PIECE_SAN_CHAR[pt];
      const legal = legalMovesCache ?? this.generateLegalMoves();
      let sameDest = false;
      let sameFile = false;
      let sameRank = false;
      for (const other of legal) {
        if (other === m) continue;
        const oFrom = moveFrom(other);
        const oTo = moveTo(other);
        if (oTo === to && (this.board[oFrom] & 7) === pt) {
          sameDest = true;
          if ((oFrom & 7) === (from & 7)) sameFile = true;
          if ((oFrom >> 3) === (from >> 3)) sameRank = true;
        }
      }
      if (sameDest) {
        if (!sameFile) {
          san += FILES[from & 7];
        } else if (!sameRank) {
          san += RANKS[from >> 3];
        } else {
          san += squareToAlgebraic(from);
        }
      }
      if (capture) san += 'x';
      san += squareToAlgebraic(to);
    }

    if (this.makeMove(m, false)) {
      if (this.isInCheck()) {
        san += this.generateLegalMoves().length === 0 ? '#' : '+';
      }
      this.unmakeMove(false);
    }

    return san;
  }

  public isInsufficientMaterial(): boolean {
    let wMinors = 0;
    let bMinors = 0;
    let wBishopColor = -1;
    let bBishopColor = -1;

    for (let sq = 0; sq < 64; sq++) {
      const p = this.board[sq];
      if (p === EMPTY) continue;
      const pt = p & 7;
      if (pt === PAWN || pt === ROOK || pt === QUEEN) return false;
      if (pt === KING) continue;

      const color = (p >> 3) & 1;
      const sqColor = ((sq >> 3) + (sq & 7)) & 1;

      if (color === WHITE) {
        wMinors++;
        if (pt === BISHOP) {
          if (wBishopColor !== -1 && wBishopColor !== sqColor) return false;
          wBishopColor = sqColor;
        }
      } else {
        bMinors++;
        if (pt === BISHOP) {
          if (bBishopColor !== -1 && bBishopColor !== sqColor) return false;
          bBishopColor = sqColor;
        }
      }
      if (wMinors > 1 || bMinors > 1) return false;
    }

    // K vs K, K+N vs K, K+B vs K
    if (wMinors + bMinors <= 1) return true;
    // K+B vs K+B on same square color
    if (wMinors === 1 && bMinors === 1 && wBishopColor !== -1 && wBishopColor === bBishopColor) {
      return true;
    }
    return false;
  }

  public getRepetitionCount(): number {
    const curHi = this.hashHi;
    const curLo = this.hashLo;
    let count = 0;
    // Also check current search stack hashes if inside search, or positionHistory outside search
    const len = this.positionHistoryHi.length;
    for (let i = len - 1; i >= 0; i -= 2) {
      if (this.positionHistoryHi[i] === curHi && this.positionHistoryLo[i] === curLo) {
        count++;
      }
    }
    return count;
  }

  public isSearchRepetition(rootHistoryLen: number): boolean {
    const curHi = this.hashHi;
    const curLo = this.hashLo;
    // Check undo stack hashes from current ply back to root
    const limit = Math.max(0, this.ply - this.halfmove);
    for (let i = this.ply - 2; i >= limit; i -= 2) {
      if (this.undoHashHi[i] === curHi && this.undoHashLo[i] === curLo) {
        return true;
      }
    }
    // Check game history before root
    const minHist = Math.max(0, rootHistoryLen - 1 - this.halfmove);
    for (let i = rootHistoryLen - 1 - ((this.ply & 1) === 0 ? 2 : 1); i >= minHist; i -= 2) {
      if (this.positionHistoryHi[i] === curHi && this.positionHistoryLo[i] === curLo) {
        return true;
      }
    }
    return false;
  }

  public getGameOutcome(): GameOutcome {
    const legal = this.generateLegalMoves();
    if (legal.length === 0) {
      if (this.isInCheck()) {
        return { status: 'checkmate', winner: (this.turn ^ 1) as Color };
      }
      return { status: 'stalemate' };
    }
    if (this.halfmove >= 100) {
      return { status: 'draw_fifty_move' };
    }
    if (this.getRepetitionCount() >= 3) {
      return { status: 'draw_repetition' };
    }
    if (this.isInsufficientMaterial()) {
      return { status: 'draw_insufficient' };
    }
    return { status: 'ongoing' };
  }

  public perft(depth: number): number {
    if (depth === 0) return 1;
    const buf = new Int32Array(256);
    const n = this.generatePseudoLegalMoves(buf, false);
    let nodes = 0;
    for (let i = 0; i < n; i++) {
      if (this.makeMove(buf[i], false)) {
        nodes += depth === 1 ? 1 : this.perft(depth - 1);
        this.unmakeMove(false);
      }
    }
    return nodes;
  }
}
