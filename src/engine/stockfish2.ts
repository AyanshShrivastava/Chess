import { probeBookMove } from './book';
import {
  ChessBoard,
  DIAG_DIRS,
  isCaptureMove,
  isPromoMove,
  KING_ATTACKS,
  KNIGHT_ATTACKS,
  moveFrom,
  moveTo,
  moveToUci,
  ORTHO_DIRS,
  promoPieceType,
} from './chess';
import { evaluate, evaluateDetailed } from './eval';
import {
  MATE_SCORE,
  MATE_THRESHOLD,
  scoreFromTT,
  scoreToTT,
  TranspositionTable,
  TT_EXACT,
  TT_LOWER,
  TT_UPPER,
} from './tt';
import {
  BISHOP,
  CandidateMoveInfo,
  DepthTraceEntry,
  EMPTY,
  KING,
  KNIGHT,
  PAWN,
  QUEEN,
  ROOK,
  SearchTelemetry,
  WHITE,
} from './types';

const INF = 50000;
const MAX_PLY = 64;

// SEE piece values (simpler static material scale for exchange resolution)
const SEE_VALUES = [0, 100, 320, 330, 500, 900, 20000];

// Precomputed LMR table [depth][moveIndex]
const LMR_TABLE: number[][] = Array.from({ length: 64 }, (_, d) =>
  Array.from({ length: 64 }, (__, m) => {
    if (d === 0 || m === 0) return 0;
    return Math.max(0, Math.floor(0.75 + (Math.log(d) * Math.log(m)) / 2.25));
  })
);

export interface SearchOptions {
  maxDepth?: number;
  timeBudgetMs?: number;
  useBook?: boolean;
  multiPv?: number;
  onProgress?: (telemetry: SearchTelemetry) => void;
}

export function computeWdl(scoreCp: number, mateIn: number | null, phase: number): {
  win: number;
  draw: number;
  loss: number;
} {
  if (mateIn !== null) {
    if (mateIn > 0) return { win: 100, draw: 0, loss: 0 };
    if (mateIn < 0) return { win: 0, draw: 0, loss: 100 };
  }
  // Calibrated Stockfish-style WDL logistic model
  const materialFactor = 0.85 + (phase / 24) * 0.35;
  const a = 115 * materialFactor;
  const b = 110;
  const winProb = 1 / (1 + Math.exp(-(scoreCp - b) / a));
  const lossProb = 1 / (1 + Math.exp(-(-scoreCp - b) / a));
  const win = Math.round(winProb * 100);
  const loss = Math.round(lossProb * 100);
  const draw = Math.max(0, 100 - win - loss);
  // Normalize sum to 100
  const sum = win + draw + loss;
  if (sum !== 100) {
    return { win, draw: draw + (100 - sum), loss };
  }
  return { win, draw, loss };
}

export class Stockfish2Engine {
  public tt = new TranspositionTable(19);
  private killer1 = new Int32Array(MAX_PLY);
  private killer2 = new Int32Array(MAX_PLY);
  private history = new Int32Array(2 * 64 * 64);
  private counterMove = new Int32Array(64 * 64);

  // Per-ply move buffers to avoid heap allocation inside recursion
  private moveBuffers: Int32Array[] = Array.from(
    { length: MAX_PLY + 4 },
    () => new Int32Array(256)
  );
  private scoreBuffers: Int32Array[] = Array.from(
    { length: MAX_PLY + 4 },
    () => new Int32Array(256)
  );

  // Search stats & control
  private nodes = 0;
  private qNodes = 0;
  private seldepth = 0;
  private ttHits = 0;
  private ttCutoffs = 0;
  private betaCutoffs = 0;
  private nullMoveCutoffs = 0;
  private lmrReductions = 0;
  private futilityPrunes = 0;

  private startTime = 0;
  private deadline = 0;
  private stopped = false;
  private rootHistoryLen = 0;
  private lastMoveStack = new Int32Array(MAX_PLY + 4);
  private evalStack = new Int32Array(MAX_PLY + 4);

  public reset(): void {
    this.tt.clear();
    this.killer1.fill(0);
    this.killer2.fill(0);
    this.history.fill(0);
    this.counterMove.fill(0);
  }

  public stop(): void {
    this.stopped = true;
  }

  // Static Exchange Evaluation (SEE) for capture move `m`
  public see(pos: ChessBoard, m: number): number {
    const from = moveFrom(m);
    const to = moveTo(m);
    const board = pos.board;
    const victim = board[to];
    let gain0 = victim !== EMPTY ? SEE_VALUES[victim & 7] : SEE_VALUES[PAWN];
    if (isPromoMove(m)) {
      gain0 += SEE_VALUES[promoPieceType(m)] - SEE_VALUES[PAWN];
    }

    const attackerType = isPromoMove(m) ? promoPieceType(m) : (board[from] & 7);
    // Quick fast-path: if capturing equal or more valuable piece with a pawn, or clearly winning
    if (gain0 - SEE_VALUES[attackerType] >= 0) {
      return gain0 - SEE_VALUES[attackerType] >= 0 ? gain0 - SEE_VALUES[attackerType] + 1 : 0;
    }

    // Perform full swap simulation on `to` square
    const gain = new Int32Array(32);
    gain[0] = gain0;
    let d = 0;
    let side = (pos.turn ^ 1) as 0 | 1;
    let currentTargetVal = SEE_VALUES[attackerType];

    // Track occupied squares virtually removed using a 64-bit-like byte mask
    const removed = new Uint8Array(64);
    removed[from] = 1;

    while (d < 30) {
      d++;
      gain[d] = currentTargetVal - gain[d - 1];
      if (Math.max(-gain[d - 1], gain[d]) < 0) break;

      const nextSq = this.getLeastValuableAttacker(pos, to, side, removed);
      if (nextSq === -1) break;
      removed[nextSq] = 1;
      currentTargetVal = SEE_VALUES[board[nextSq] & 7];
      side = (side ^ 1) as 0 | 1;
    }

    while (--d > 0) {
      gain[d - 1] = -Math.max(-gain[d - 1], gain[d]);
    }
    return gain[0];
  }

  private getLeastValuableAttacker(
    pos: ChessBoard,
    sq: number,
    byColor: 0 | 1,
    removed: Uint8Array
  ): number {
    const board = pos.board;
    const r = sq >> 3;
    const f = sq & 7;

    // 1. Pawns
    const pawnPiece = (byColor << 3) | PAWN;
    if (byColor === WHITE) {
      if (r > 0) {
        if (f > 0 && !removed[sq - 9] && board[sq - 9] === pawnPiece) return sq - 9;
        if (f < 7 && !removed[sq - 7] && board[sq - 7] === pawnPiece) return sq - 7;
      }
    } else {
      if (r < 7) {
        if (f > 0 && !removed[sq + 7] && board[sq + 7] === pawnPiece) return sq + 7;
        if (f < 7 && !removed[sq + 9] && board[sq + 9] === pawnPiece) return sq + 9;
      }
    }

    // 2. Knights
    const knightPiece = (byColor << 3) | KNIGHT;
    const kList = KNIGHT_ATTACKS[sq];
    for (let i = 0; i < kList.length; i++) {
      const s = kList[i];
      if (!removed[s] && board[s] === knightPiece) return s;
    }

    // 3. Bishops
    const bishopPiece = (byColor << 3) | BISHOP;
    for (let d = 0; d < 4; d++) {
      const dr = DIAG_DIRS[d][0];
      const df = DIAG_DIRS[d][1];
      let nr = r + dr;
      let nf = f + df;
      while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        const s = (nr << 3) | nf;
        if (!removed[s] && board[s] !== EMPTY) {
          if (board[s] === bishopPiece) return s;
          break;
        }
        nr += dr;
        nf += df;
      }
    }

    // 4. Rooks
    const rookPiece = (byColor << 3) | ROOK;
    for (let d = 0; d < 4; d++) {
      const dr = ORTHO_DIRS[d][0];
      const df = ORTHO_DIRS[d][1];
      let nr = r + dr;
      let nf = f + df;
      while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        const s = (nr << 3) | nf;
        if (!removed[s] && board[s] !== EMPTY) {
          if (board[s] === rookPiece) return s;
          break;
        }
        nr += dr;
        nf += df;
      }
    }

    // 5. Queens (diagonal + orthogonal)
    const queenPiece = (byColor << 3) | QUEEN;
    for (let d = 0; d < 4; d++) {
      const dr = DIAG_DIRS[d][0];
      const df = DIAG_DIRS[d][1];
      let nr = r + dr;
      let nf = f + df;
      while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        const s = (nr << 3) | nf;
        if (!removed[s] && board[s] !== EMPTY) {
          if (board[s] === queenPiece) return s;
          break;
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
        const s = (nr << 3) | nf;
        if (!removed[s] && board[s] !== EMPTY) {
          if (board[s] === queenPiece) return s;
          break;
        }
        nr += dr;
        nf += df;
      }
    }

    // 6. King
    const kingPiece = (byColor << 3) | KING;
    const kingList = KING_ATTACKS[sq];
    for (let i = 0; i < kingList.length; i++) {
      const s = kingList[i];
      if (!removed[s] && board[s] === kingPiece) return s;
    }

    return -1;
  }

  private scoreMoves(
    pos: ChessBoard,
    moves: Int32Array,
    scores: Int32Array,
    count: number,
    ttMove: number,
    ply: number
  ): void {
    const board = pos.board;
    const turn = pos.turn;
    const k1 = this.killer1[ply];
    const k2 = this.killer2[ply];
    const prevMove = ply > 0 ? this.lastMoveStack[ply - 1] : 0;
    const cm =
      prevMove !== 0
        ? this.counterMove[(moveFrom(prevMove) << 6) | moveTo(prevMove)]
        : 0;

    for (let i = 0; i < count; i++) {
      const m = moves[i];
      if (m === ttMove) {
        scores[i] = 10_000_000;
        continue;
      }

      if (isCaptureMove(m)) {
        const victim = board[moveTo(m)];
        const vVal = victim !== EMPTY ? SEE_VALUES[victim & 7] : SEE_VALUES[PAWN];
        const aVal = SEE_VALUES[board[moveFrom(m)] & 7];
        const seeVal = this.see(pos, m);
        if (seeVal >= 0) {
          scores[i] = 2_000_000 + vVal * 10 - aVal + seeVal;
        } else {
          scores[i] = -1_000_000 + seeVal;
        }
      } else if (isPromoMove(m)) {
        const pt = promoPieceType(m);
        scores[i] = pt === QUEEN ? 1_800_000 : 1_200_000 + SEE_VALUES[pt];
      } else if (m === k1) {
        scores[i] = 900_000;
      } else if (m === k2) {
        scores[i] = 850_000;
      } else if (m === cm) {
        scores[i] = 800_000;
      } else {
        const from = moveFrom(m);
        const to = moveTo(m);
        scores[i] = this.history[(turn << 12) | (from << 6) | to];
      }
    }
  }

  private pickNextMove(moves: Int32Array, scores: Int32Array, start: number, count: number): number {
    let bestIdx = start;
    let bestScore = scores[start];
    for (let i = start + 1; i < count; i++) {
      if (scores[i] > bestScore) {
        bestScore = scores[i];
        bestIdx = i;
      }
    }
    if (bestIdx !== start) {
      const tmpM = moves[start];
      moves[start] = moves[bestIdx];
      moves[bestIdx] = tmpM;

      const tmpS = scores[start];
      scores[start] = scores[bestIdx];
      scores[bestIdx] = tmpS;
    }
    return moves[start];
  }

  private checkTime(): void {
    if ((this.nodes & 2047) === 0) {
      if (performance.now() >= this.deadline) {
        this.stopped = true;
      }
    }
  }

  private quiescence(pos: ChessBoard, alpha: number, beta: number, ply: number): number {
    this.nodes++;
    this.qNodes++;
    if (ply > this.seldepth) this.seldepth = ply;
    this.checkTime();
    if (this.stopped) return 0;

    if (ply >= MAX_PLY) return evaluate(pos);

    const standPat = evaluate(pos);
    if (standPat >= beta) return beta;

    // Delta pruning: if even capturing a queen + margin cannot raise alpha, prune
    if (standPat + 1150 < alpha) return alpha;
    if (standPat > alpha) alpha = standPat;

    const moves = this.moveBuffers[ply];
    const scores = this.scoreBuffers[ply];
    const count = pos.generatePseudoLegalMoves(moves, true);
    this.scoreMoves(pos, moves, scores, count, 0, ply);

    for (let i = 0; i < count; i++) {
      const m = this.pickNextMove(moves, scores, i, count);

      // Prune losing captures in quiescence via SEE
      if (isCaptureMove(m) && scores[i] < 0) continue;

      // Delta pruning per capture
      if (!isPromoMove(m)) {
        const cap = pos.board[moveTo(m)];
        const capVal = cap !== EMPTY ? SEE_VALUES[cap & 7] : 100;
        if (standPat + capVal + 200 < alpha) continue;
      }

      if (!pos.makeMove(m, false)) continue;
      this.lastMoveStack[ply] = m;
      const score = -this.quiescence(pos, -beta, -alpha, ply + 1);
      pos.unmakeMove(false);

      if (this.stopped) return 0;
      if (score >= beta) {
        this.betaCutoffs++;
        return beta;
      }
      if (score > alpha) alpha = score;
    }

    return alpha;
  }

  private hasNonPawnMaterial(pos: ChessBoard): boolean {
    const board = pos.board;
    const us = pos.turn;
    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq];
      if (p !== EMPTY && ((p >> 3) & 1) === us) {
        const pt = p & 7;
        if (pt >= KNIGHT && pt <= QUEEN) return true;
      }
    }
    return false;
  }

  private negamax(
    pos: ChessBoard,
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
    allowNull: boolean
  ): number {
    if (ply > this.seldepth) this.seldepth = ply;
    this.checkTime();
    if (this.stopped) return 0;

    const isPV = beta - alpha > 1;
    const inCheck = pos.isInCheck();

    // Check extension
    if (inCheck && ply < MAX_PLY - 4) depth++;

    if (depth <= 0) {
      return this.quiescence(pos, alpha, beta, ply);
    }

    this.nodes++;

    if (ply >= MAX_PLY) return evaluate(pos);

    // Draw checks
    if (pos.halfmove >= 100 || pos.isSearchRepetition(this.rootHistoryLen) || pos.isInsufficientMaterial()) {
      return 0;
    }

    // Mate distance pruning
    const mateAlpha = Math.max(alpha, -MATE_SCORE + ply);
    const mateBeta = Math.min(beta, MATE_SCORE - ply - 1);
    if (mateAlpha >= mateBeta) return mateAlpha;

    // Transposition Table probe
    const ttEntry = this.tt.probe(pos.hashHi, pos.hashLo);
    let ttMove = 0;
    if (ttEntry.hit) {
      this.ttHits++;
      ttMove = ttEntry.move;
      if (!isPV && ttEntry.depth >= depth) {
        const ttScore = scoreFromTT(ttEntry.score, ply);
        if (ttEntry.flag === TT_EXACT) {
          this.ttCutoffs++;
          return ttScore;
        }
        if (ttEntry.flag === TT_LOWER && ttScore >= beta) {
          this.ttCutoffs++;
          return ttScore;
        }
        if (ttEntry.flag === TT_UPPER && ttScore <= alpha) {
          this.ttCutoffs++;
          return ttScore;
        }
      }
    }

    const staticEval = inCheck ? -INF : evaluate(pos);
    this.evalStack[ply] = staticEval;
    const improving = !inCheck && ply >= 2 && staticEval > this.evalStack[ply - 2];

    // Reverse Futility Pruning (Static Null Move Pruning)
    const rfpMargin = (improving ? 75 : 95) * depth;
    if (!isPV && !inCheck && depth <= 3 && staticEval - rfpMargin >= beta) {
      return staticEval;
    }

    // Razoring
    if (!isPV && !inCheck && depth <= 2 && staticEval + 240 * depth <= alpha) {
      const qScore = this.quiescence(pos, alpha, beta, ply);
      if (qScore <= alpha) return qScore;
    }

    // Null Move Pruning
    if (
      allowNull &&
      !isPV &&
      !inCheck &&
      depth >= 3 &&
      staticEval >= beta &&
      this.hasNonPawnMaterial(pos)
    ) {
      const R = 3 + Math.floor(depth / 6);
      pos.makeNullMove();
      this.lastMoveStack[ply] = 0;
      const nullScore = -this.negamax(pos, depth - 1 - R, -beta, -beta + 1, ply + 1, false);
      pos.unmakeNullMove();
      if (this.stopped) return 0;
      if (nullScore >= beta) {
        this.nullMoveCutoffs++;
        return nullScore >= MATE_THRESHOLD ? beta : nullScore;
      }
    }

    // Internal Iterative Reduction (IIR)
    if (depth >= 4 && ttMove === 0) {
      depth--;
    }

    const moves = this.moveBuffers[ply];
    const scores = this.scoreBuffers[ply];
    const count = pos.generatePseudoLegalMoves(moves, false);
    this.scoreMoves(pos, moves, scores, count, ttMove, ply);

    let bestMove = 0;
    let bestScore = -INF;
    let legalMoves = 0;
    let quietMoves = 0;
    const origAlpha = alpha;
    const canFutility = !isPV && !inCheck && depth <= 2 && staticEval + (improving ? 135 : 105) * depth <= alpha;
    const lmpCount = improving ? 4 + depth * depth : 3 + Math.floor((depth * depth) / 2);

    for (let i = 0; i < count; i++) {
      const m = this.pickNextMove(moves, scores, i, count);
      const capture = isCaptureMove(m);
      const promo = isPromoMove(m);

      if (!pos.makeMove(m, false)) continue;
      legalMoves++;
      if (!capture && !promo) quietMoves++;
      this.lastMoveStack[ply] = m;

      const givesCheck = pos.isInCheck();

      // Futility pruning & Late Move Pruning (LMP) on quiet non-checking late moves
      if (!isPV && !inCheck && !capture && !promo && !givesCheck && legalMoves > 1) {
        if (canFutility || (depth <= 3 && quietMoves > lmpCount && bestScore > -MATE_THRESHOLD)) {
          this.futilityPrunes++;
          pos.unmakeMove(false);
          continue;
        }
      }

      let score: number;
      if (legalMoves === 1) {
        score = -this.negamax(pos, depth - 1, -beta, -alpha, ply + 1, true);
      } else {
        // Late Move Reduction (LMR)
        let reduction = 0;
        if (depth >= 3 && legalMoves >= 3 && !capture && !promo && !inCheck && !givesCheck) {
          reduction = LMR_TABLE[Math.min(63, depth)][Math.min(63, legalMoves)];
          if (isPV) reduction = Math.max(0, reduction - 1);
          if (!improving) reduction++;
          reduction = Math.min(depth - 2, reduction);
          if (reduction > 0) this.lmrReductions++;
        }

        // Principal Variation Search (Zero-Window)
        score = -this.negamax(
          pos,
          depth - 1 - reduction,
          -alpha - 1,
          -alpha,
          ply + 1,
          true
        );

        // Re-search at full depth if LMR failed high
        if (reduction > 0 && score > alpha && !this.stopped) {
          score = -this.negamax(pos, depth - 1, -alpha - 1, -alpha, ply + 1, true);
        }

        // Re-search with full window if PVS failed high
        if (score > alpha && score < beta && !this.stopped) {
          score = -this.negamax(pos, depth - 1, -beta, -alpha, ply + 1, true);
        }
      }

      pos.unmakeMove(false);
      if (this.stopped) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = m;
        if (score > alpha) {
          alpha = score;
          if (score >= beta) {
            this.betaCutoffs++;
            // Update Killer, Countermove & History heuristics on quiet cutoffs
            if (!capture && !promo) {
              if (this.killer1[ply] !== m) {
                this.killer2[ply] = this.killer1[ply];
                this.killer1[ply] = m;
              }
              const prevMove = ply > 0 ? this.lastMoveStack[ply - 1] : 0;
              if (prevMove !== 0) {
                this.counterMove[(moveFrom(prevMove) << 6) | moveTo(prevMove)] = m;
              }
              const histIdx = (pos.turn << 12) | (moveFrom(m) << 6) | moveTo(m);
              const bonus = depth * depth;
              this.history[histIdx] = Math.min(500_000, this.history[histIdx] + bonus);
            }
            break;
          }
        }
      }
    }

    if (legalMoves === 0) {
      return inCheck ? -MATE_SCORE + ply : 0;
    }

    const flag =
      bestScore <= origAlpha ? TT_UPPER : bestScore >= beta ? TT_LOWER : TT_EXACT;
    this.tt.store(pos.hashHi, pos.hashLo, depth, scoreToTT(bestScore, ply), flag, bestMove);

    return bestScore;
  }

  private extractPv(pos: ChessBoard, firstMove: number, maxLen = 10): { uci: string[]; san: string[] } {
    const pvUci: string[] = [];
    const pvSan: string[] = [];
    const visited = new Set<string>();
    const copy = pos.clone();

    let move = firstMove;
    for (let i = 0; i < maxLen && move !== 0; i++) {
      const key = `${copy.hashHi}:${copy.hashLo}`;
      if (visited.has(key)) break;
      visited.add(key);

      const legal = copy.generateLegalMoves();
      if (!legal.includes(move)) break;
      pvSan.push(copy.moveToSan(move, legal));
      pvUci.push(moveToUci(move));
      copy.makeMove(move, false);

      const tt = this.tt.probe(copy.hashHi, copy.hashLo);
      move = tt.hit ? tt.move : 0;
    }
    return { uci: pvUci, san: pvSan };
  }

  private scoreToMateAndCp(sideScore: number, turn: number): {
    whiteScoreCp: number;
    mateIn: number | null;
  } {
    if (Math.abs(sideScore) >= MATE_THRESHOLD) {
      const pliesToMate = MATE_SCORE - Math.abs(sideScore);
      const movesToMate = Math.max(1, Math.ceil(pliesToMate / 2));
      const whiteMates =
        (sideScore > 0 && turn === WHITE) || (sideScore < 0 && turn !== WHITE);
      return {
        whiteScoreCp: whiteMates ? 10000 - movesToMate * 10 : -10000 + movesToMate * 10,
        mateIn: whiteMates ? movesToMate : -movesToMate,
      };
    }
    return {
      whiteScoreCp: turn === WHITE ? sideScore : -sideScore,
      mateIn: null,
    };
  }

  public search(board: ChessBoard, options: SearchOptions = {}): SearchTelemetry {
    const maxDepth = Math.min(20, Math.max(1, options.maxDepth ?? 12));
    const timeBudgetMs = Math.max(50, options.timeBudgetMs ?? 1500);
    const useBook = options.useBook ?? true;
    const multiPv = Math.max(1, Math.min(4, options.multiPv ?? 3));

    const pos = board.clone();
    this.rootHistoryLen = pos.positionHistoryHi.length;
    const evalBreakdown = evaluateDetailed(pos);

    const legalMoves = pos.generateLegalMoves();
    if (legalMoves.length === 0) {
      return {
        depth: 0,
        seldepth: 0,
        scoreCp: pos.isInCheck() ? (pos.turn === WHITE ? -10000 : 10000) : 0,
        sideScoreCp: pos.isInCheck() ? -MATE_SCORE : 0,
        mateIn: null,
        nodes: 0,
        qNodes: 0,
        nps: 0,
        timeMs: 0,
        hashfull: 0,
        ttHits: 0,
        ttCutoffs: 0,
        betaCutoffs: 0,
        nullMoveCutoffs: 0,
        lmrReductions: 0,
        futilityPrunes: 0,
        bestMoveUci: '0000',
        bestMoveSan: '-',
        pvSan: [],
        pvUci: [],
        candidates: [],
        depthTrace: [],
        wdl: computeWdl(0, null, evalBreakdown.phase),
        fromBook: false,
        isNnue: false,
        engineName: 'Stockfish 2.0 TS',
        evalBreakdown,
      };
    }

    // Check Opening Book
    if (useBook) {
      const bookUci = probeBookMove(pos);
      if (bookUci) {
        const bookMove = pos.parseUciMove(bookUci);
        if (bookMove !== null) {
          const san = pos.moveToSan(bookMove, legalMoves);
          const wdl = computeWdl(evalBreakdown.totalWhiteCp, null, evalBreakdown.phase);
          return {
            depth: 0,
            seldepth: 0,
            scoreCp: evalBreakdown.totalWhiteCp,
            sideScoreCp: pos.turn === WHITE ? evalBreakdown.totalWhiteCp : -evalBreakdown.totalWhiteCp,
            mateIn: null,
            nodes: 1,
            qNodes: 0,
            nps: 1,
            timeMs: 1,
            hashfull: this.tt.getHashfullPerMille(),
            ttHits: 0,
            ttCutoffs: 0,
            betaCutoffs: 0,
            nullMoveCutoffs: 0,
            lmrReductions: 0,
            futilityPrunes: 0,
            bestMoveUci: bookUci,
            bestMoveSan: san,
            pvSan: [san],
            pvUci: [bookUci],
            candidates: [
              {
                move: bookMove,
                uci: bookUci,
                san,
                scoreCp: evalBreakdown.totalWhiteCp,
                mateIn: null,
                pvSan: [san],
                pvUci: [bookUci],
              },
            ],
            depthTrace: [],
            wdl,
            fromBook: true,
            isNnue: false,
            engineName: 'Stockfish 2.0 TS',
            evalBreakdown,
          };
        }
      }
    }

    this.tt.newSearch();
    this.killer1.fill(0);
    this.killer2.fill(0);
    // Decay history table between searches
    for (let i = 0; i < this.history.length; i++) {
      this.history[i] >>= 2;
    }

    this.nodes = 0;
    this.qNodes = 0;
    this.seldepth = 0;
    this.ttHits = 0;
    this.ttCutoffs = 0;
    this.betaCutoffs = 0;
    this.nullMoveCutoffs = 0;
    this.lmrReductions = 0;
    this.futilityPrunes = 0;
    this.stopped = false;
    this.startTime = performance.now();
    this.deadline = this.startTime + timeBudgetMs;

    let bestMove = legalMoves[0];
    let bestSideScore = evaluate(pos);
    let lastCompletedTelemetry: SearchTelemetry | null = null;
    const depthTrace: DepthTraceEntry[] = [];

    // Order root moves with TT move first
    const rootMoves = [...legalMoves];
    const rootScores = new Map<number, number>();
    const rootTT = this.tt.probe(pos.hashHi, pos.hashLo);
    if (rootTT.hit && rootMoves.includes(rootTT.move)) {
      rootMoves.splice(rootMoves.indexOf(rootTT.move), 1);
      rootMoves.unshift(rootTT.move);
    }

    // Iterative Deepening with Aspiration Windows
    for (let depth = 1; depth <= maxDepth; depth++) {
      if (this.stopped) break;

      let alpha = -INF;
      let beta = INF;
      let delta = 35;

      if (depth >= 4 && Math.abs(bestSideScore) < MATE_THRESHOLD) {
        alpha = bestSideScore - delta;
        beta = bestSideScore + delta;
      }

      // Aspiration loop
      let completedDepth = false;
      while (!this.stopped) {
        let localAlpha = alpha;
        let localBestMove = rootMoves[0];
        let localBestScore = -INF;
        const candidateScores: { move: number; score: number }[] = [];

        for (let i = 0; i < rootMoves.length; i++) {
          const m = rootMoves[i];
          pos.makeMove(m, false);
          this.lastMoveStack[0] = m;

          let score: number;
          if (i === 0) {
            score = -this.negamax(pos, depth - 1, -beta, -localAlpha, 1, true);
          } else {
            // Search candidate moves with narrow window first, except top MultiPV slots at shallow depth
            score = -this.negamax(pos, depth - 1, -localAlpha - 1, -localAlpha, 1, true);
            if (score > localAlpha && score < beta && !this.stopped) {
              score = -this.negamax(pos, depth - 1, -beta, -localAlpha, 1, true);
            }
          }

          pos.unmakeMove(false);
          if (this.stopped) break;

          candidateScores.push({ move: m, score });
          if (score > localBestScore) {
            localBestScore = score;
            localBestMove = m;
            if (score > localAlpha) {
              localAlpha = score;
            }
          }
        }

        if (this.stopped) break;

        if (localBestScore <= alpha && alpha > -INF + 100) {
          alpha = Math.max(-INF, alpha - delta);
          delta *= 2;
          continue;
        }
        if (localBestScore >= beta && beta < INF - 100) {
          beta = Math.min(INF, beta + delta);
          delta *= 2;
          continue;
        }

        // Depth completed cleanly
        bestMove = localBestMove;
        bestSideScore = localBestScore;
        for (const cs of candidateScores) {
          rootScores.set(cs.move, cs.score);
        }
        // Sort root moves for next iteration
        rootMoves.sort((a, b) => {
          if (a === bestMove) return -1;
          if (b === bestMove) return 1;
          return (rootScores.get(b) ?? -INF) - (rootScores.get(a) ?? -INF);
        });

        this.tt.store(
          pos.hashHi,
          pos.hashLo,
          depth,
          scoreToTT(bestSideScore, 0),
          TT_EXACT,
          bestMove
        );
        completedDepth = true;
        break;
      }

      if (!completedDepth) break;

      const elapsedMs = Math.max(1, Math.round(performance.now() - this.startTime));
      const { whiteScoreCp, mateIn } = this.scoreToMateAndCp(bestSideScore, pos.turn);
      const pv = this.extractPv(pos, bestMove, 10);
      const bestUci = moveToUci(bestMove);
      const bestSan = pos.moveToSan(bestMove, legalMoves);

      depthTrace.push({
        depth,
        bestUci,
        bestSan,
        scoreCp: whiteScoreCp,
        mateIn,
      });

      // Build top candidate moves list
      const candidates: CandidateMoveInfo[] = rootMoves
        .slice(0, multiPv)
        .map((m, idx) => {
          const s = idx === 0 ? bestSideScore : rootScores.get(m) ?? bestSideScore;
          const conv = this.scoreToMateAndCp(s, pos.turn);
          const candPv = idx === 0 ? pv : this.extractPv(pos, m, 6);
          return {
            move: m,
            uci: moveToUci(m),
            san: pos.moveToSan(m, legalMoves),
            scoreCp: conv.whiteScoreCp,
            mateIn: conv.mateIn,
            pvSan: candPv.san,
            pvUci: candPv.uci,
          };
        });

      lastCompletedTelemetry = {
        depth,
        seldepth: Math.max(depth, this.seldepth),
        scoreCp: whiteScoreCp,
        sideScoreCp: bestSideScore,
        mateIn,
        nodes: this.nodes,
        qNodes: this.qNodes,
        nps: Math.round((this.nodes / elapsedMs) * 1000),
        timeMs: elapsedMs,
        hashfull: this.tt.getHashfullPerMille(),
        ttHits: this.ttHits,
        ttCutoffs: this.ttCutoffs,
        betaCutoffs: this.betaCutoffs,
        nullMoveCutoffs: this.nullMoveCutoffs,
        lmrReductions: this.lmrReductions,
        futilityPrunes: this.futilityPrunes,
        bestMoveUci: bestUci,
        bestMoveSan: bestSan,
        pvSan: pv.san.length > 0 ? pv.san : [bestSan],
        pvUci: pv.uci.length > 0 ? pv.uci : [bestUci],
        candidates,
        depthTrace: [...depthTrace],
        wdl: computeWdl(whiteScoreCp, mateIn, evalBreakdown.phase),
        fromBook: false,
        isNnue: false,
        engineName: 'Stockfish 2.0 TS',
        evalBreakdown,
      };

      options.onProgress?.(lastCompletedTelemetry);

      // Stop early if forced mate found and depth >= mate plies + 2
      if (
        mateIn !== null &&
        depth >= Math.abs(mateIn) * 2 + 1 &&
        depth >= 4
      ) {
        break;
      }
      // If single legal move and we searched at least depth 4, no need to burn clock
      if (legalMoves.length === 1 && depth >= 4) {
        break;
      }
      // Don't start next depth if > 65% of time budget already elapsed
      if (performance.now() - this.startTime > timeBudgetMs * 0.65 && depth >= 2) {
        break;
      }
    }

    if (lastCompletedTelemetry) {
      return lastCompletedTelemetry;
    }

    // Fallback if stopped before depth 1 completed
    const elapsedMs = Math.max(1, Math.round(performance.now() - this.startTime));
    const { whiteScoreCp, mateIn } = this.scoreToMateAndCp(bestSideScore, pos.turn);
    const bestSan = pos.moveToSan(bestMove, legalMoves);
    const bestUci = moveToUci(bestMove);
    return {
      depth: 1,
      seldepth: 1,
      scoreCp: whiteScoreCp,
      sideScoreCp: bestSideScore,
      mateIn,
      nodes: this.nodes,
      qNodes: this.qNodes,
      nps: Math.round((this.nodes / elapsedMs) * 1000),
      timeMs: elapsedMs,
      hashfull: this.tt.getHashfullPerMille(),
      ttHits: this.ttHits,
      ttCutoffs: this.ttCutoffs,
      betaCutoffs: this.betaCutoffs,
      nullMoveCutoffs: this.nullMoveCutoffs,
      lmrReductions: this.lmrReductions,
      futilityPrunes: this.futilityPrunes,
      bestMoveUci: bestUci,
      bestMoveSan: bestSan,
      pvSan: [bestSan],
      pvUci: [bestUci],
      candidates: [
        {
          move: bestMove,
          uci: bestUci,
          san: bestSan,
          scoreCp: whiteScoreCp,
          mateIn,
          pvSan: [bestSan],
          pvUci: [bestUci],
        },
      ],
      depthTrace: [{ depth: 1, bestUci, bestSan, scoreCp: whiteScoreCp, mateIn }],
      wdl: computeWdl(whiteScoreCp, mateIn, evalBreakdown.phase),
      fromBook: false,
      isNnue: false,
      engineName: 'Stockfish 2.0 TS',
      evalBreakdown,
    };
  }
}
