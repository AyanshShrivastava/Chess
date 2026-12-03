import { ChessBoard, moveToUci } from './chess';
import { evaluateDetailed } from './eval';
import { computeWdl } from './stockfish2';
import {
  CandidateMoveInfo,
  DepthTraceEntry,
  SearchTelemetry,
  WHITE,
} from './types';

export interface UciSearchParams {
  rootFen: string;
  movesUci: string[];
  currentFen: string;
  timeBudgetMs: number;
  maxDepth: number;
  uciElo: number | null;
  skillLevel: number;
  multiPv?: number;
  onProgress?: (telemetry: SearchTelemetry) => void;
  onComplete: (telemetry: SearchTelemetry) => void;
  onError?: (err: Error) => void;
}

function pvUciToSan(fen: string, pvUci: string[]): string[] {
  const board = new ChessBoard(fen);
  const sans: string[] = [];
  for (const uci of pvUci) {
    const legal = board.generateLegalMoves();
    const m = board.parseUciMove(uci);
    if (m === null) break;
    sans.push(board.moveToSan(m, legal));
    if (!board.makeMove(m, false)) break;
  }
  return sans;
}

export function parseInfoLine(line: string) {
  const tokens = line.trim().split(/\s+/);
  let depth = 0;
  let seldepth = 0;
  let multipv = 1;
  let scoreCp: number | null = null;
  let mateIn: number | null = null;
  let bound: 'exact' | 'lower' | 'upper' = 'exact';
  let nodes = 0;
  let nps = 0;
  let hashfull = 0;
  let timeMs = 0;
  let wdlRaw: [number, number, number] | null = null;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'depth' && i + 1 < tokens.length) {
      depth = parseInt(tokens[++i], 10) || 0;
    } else if (t === 'seldepth' && i + 1 < tokens.length) {
      seldepth = parseInt(tokens[++i], 10) || 0;
    } else if (t === 'multipv' && i + 1 < tokens.length) {
      multipv = parseInt(tokens[++i], 10) || 1;
    } else if (t === 'score' && i + 2 < tokens.length) {
      const kind = tokens[++i];
      const val = parseInt(tokens[++i], 10) || 0;
      if (kind === 'cp') scoreCp = val;
      else if (kind === 'mate') mateIn = val;
      if (i + 1 < tokens.length && (tokens[i + 1] === 'lowerbound' || tokens[i + 1] === 'upperbound')) {
        bound = tokens[++i] === 'lowerbound' ? 'lower' : 'upper';
      }
    } else if (t === 'wdl' && i + 3 < tokens.length) {
      wdlRaw = [
        parseInt(tokens[++i], 10) || 0,
        parseInt(tokens[++i], 10) || 0,
        parseInt(tokens[++i], 10) || 0,
      ];
    } else if (t === 'nodes' && i + 1 < tokens.length) {
      nodes = parseInt(tokens[++i], 10) || 0;
    } else if (t === 'nps' && i + 1 < tokens.length) {
      nps = parseInt(tokens[++i], 10) || 0;
    } else if (t === 'hashfull' && i + 1 < tokens.length) {
      hashfull = parseInt(tokens[++i], 10) || 0;
    } else if (t === 'time' && i + 1 < tokens.length) {
      timeMs = parseInt(tokens[++i], 10) || 0;
    } else if (t === 'pv') {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  return { depth, seldepth, multipv, scoreCp, mateIn, bound, nodes, nps, hashfull, timeMs, wdlRaw, pv };
}

export function normalizeUciPerspective(
  turn: number,
  scoreCp: number | null,
  mateIn: number | null,
  wdlRaw: [number, number, number] | null,
  phase: number
) {
  const sideScoreCp =
    mateIn !== null
      ? mateIn > 0
        ? 30000 - mateIn
        : -30000 - mateIn
      : scoreCp ?? 0;

  const whiteScoreCp =
    mateIn !== null
      ? (() => {
          const whiteMates =
            (mateIn > 0 && turn === WHITE) ||
            (mateIn < 0 && turn !== WHITE);
          const n = Math.abs(mateIn);
          return whiteMates ? 10000 - n * 10 : -10000 + n * 10;
        })()
      : turn === WHITE
      ? scoreCp ?? 0
      : -(scoreCp ?? 0);

  const whiteMateIn =
    mateIn !== null ? (turn === WHITE ? mateIn : -mateIn) : null;

  let wdl = computeWdl(whiteScoreCp, whiteMateIn, phase);
  if (wdlRaw) {
    const [rawW, , rawL] = wdlRaw;
    const wPct = Math.round((turn === WHITE ? rawW : rawL) / 10);
    const lPct = Math.round((turn === WHITE ? rawL : rawW) / 10);
    const dPct = Math.max(0, 100 - wPct - lPct);
    wdl = { win: wPct, draw: dPct, loss: lPct };
  }

  return { sideScoreCp, whiteScoreCp, whiteMateIn, wdl };
}

export class StockfishUciClient {
  private worker: Worker | null = null;
  private ready = false;
  private engineName = 'Stockfish 19 NNUE';
  private activeSearch: {
    params: UciSearchParams;
    board: ChessBoard;
    candidatesMap: Map<number, CandidateMoveInfo>;
    depthTraceMap: Map<number, DepthTraceEntry>;
    latestTelemetry: SearchTelemetry | null;
    aborted: boolean;
  } | null = null;
  private queuedSearch: UciSearchParams | null = null;
  private lastStrengthKey = '';

  public init(): Promise<boolean> {
    if (this.worker && this.ready) return Promise.resolve(true);
    if (typeof Worker === 'undefined') return Promise.resolve(false);

    return new Promise((resolve) => {
      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }, 6000);

      try {
        const w = new Worker('/stockfish/stockfish-19-lite-single.js');
        this.worker = w;

        w.onerror = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve(false);
          }
          if (this.activeSearch && !this.activeSearch.aborted) {
            this.activeSearch.params.onError?.(new Error('Stockfish WASM worker error'));
            this.activeSearch = null;
          }
        };

        w.onmessage = (ev: MessageEvent<string>) => {
          const line = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
          if (line.startsWith('id name ')) {
            this.engineName = line.slice(8).trim();
          } else if (line === 'uciok') {
            w.postMessage('setoption name Hash value 48');
            w.postMessage('setoption name UCI_ShowWDL value true');
            w.postMessage('setoption name MultiPV value 3');
            w.postMessage('isready');
          } else if (line === 'readyok') {
            this.ready = true;
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              resolve(true);
            }
          } else {
            this.handleEngineLine(line);
          }
        };

        w.postMessage('uci');
      } catch {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          resolve(false);
        }
      }
    });
  }

  private handleEngineLine(line: string): void {
    const active = this.activeSearch;
    if (!active) return;

    if (line.startsWith('info ') && line.includes(' pv ')) {
      if (active.aborted) return;

      const parsed = parseInfoLine(line);
      if (parsed.pv.length === 0 || parsed.depth === 0) return;

      const evalBreakdown = evaluateDetailed(active.board);
      const turn = active.board.turn;
      const { sideScoreCp, whiteScoreCp, whiteMateIn, wdl } = normalizeUciPerspective(
        turn,
        parsed.scoreCp,
        parsed.mateIn,
        parsed.wdlRaw,
        evalBreakdown.phase
      );

      const pvSan = pvUciToSan(active.params.currentFen, parsed.pv);
      const firstUci = parsed.pv[0];
      const firstSan = pvSan[0] ?? firstUci;
      const moveInt = active.board.parseUciMove(firstUci) ?? 0;

      const prevCand = active.candidatesMap.get(parsed.multipv);
      const keepPrevPv =
        prevCand &&
        prevCand.uci === firstUci &&
        parsed.pv.length <= 2 &&
        prevCand.pvUci.length >= 4 &&
        parsed.mateIn === null;

      const cand: CandidateMoveInfo = {
        move: moveInt,
        uci: firstUci,
        san: firstSan,
        scoreCp: whiteScoreCp,
        mateIn: whiteMateIn,
        pvSan: keepPrevPv ? prevCand.pvSan : pvSan.length > 0 ? pvSan : [firstSan],
        pvUci: keepPrevPv ? prevCand.pvUci : parsed.pv,
      };
      active.candidatesMap.set(parsed.multipv, cand);

      // Update depth trace on primary line (multipv 1)
      if (parsed.multipv === 1 && parsed.bound === 'exact') {
        active.depthTraceMap.set(parsed.depth, {
          depth: parsed.depth,
          bestUci: firstUci,
          bestSan: firstSan,
          scoreCp: whiteScoreCp,
          mateIn: whiteMateIn,
        });
      }

      const primary = active.candidatesMap.get(1) ?? cand;
      const seenUcis = new Set<string>();
      const candidates = Array.from(active.candidatesMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, c]) => c)
        .filter((c) => {
          if (seenUcis.has(c.uci)) return false;
          seenUcis.add(c.uci);
          return true;
        });

      const depthTrace = Array.from(active.depthTraceMap.values()).sort(
        (a, b) => a.depth - b.depth
      );

      const telemetry: SearchTelemetry = {
        depth: parsed.depth,
        seldepth: Math.max(parsed.depth, parsed.seldepth),
        scoreCp: primary.scoreCp,
        sideScoreCp,
        mateIn: primary.mateIn,
        nodes: parsed.nodes,
        qNodes: 0,
        nps: parsed.nps,
        timeMs: Math.max(1, parsed.timeMs),
        hashfull: parsed.hashfull,
        ttHits: 0,
        ttCutoffs: 0,
        betaCutoffs: 0,
        nullMoveCutoffs: 0,
        lmrReductions: 0,
        futilityPrunes: 0,
        bestMoveUci: primary.uci,
        bestMoveSan: primary.san,
        pvSan: primary.pvSan,
        pvUci: primary.pvUci,
        candidates,
        depthTrace,
        wdl,
        fromBook: false,
        isNnue: true,
        engineName: this.engineName,
        evalBreakdown,
      };

      active.latestTelemetry = telemetry;
      if (parsed.multipv === 1) {
        active.params.onProgress?.(telemetry);
      }
    } else if (line.startsWith('bestmove ')) {
      const wasAborted = active.aborted;
      const bestToken = line.split(/\s+/)[1] ?? '';
      const params = active.params;
      const latest = active.latestTelemetry;
      const board = active.board;
      this.activeSearch = null;

      if (!wasAborted) {
        if (latest) {
          // Ensure final bestMove matches Stockfish's authoritative `bestmove` token
          if (bestToken && bestToken !== '(none)' && bestToken !== latest.bestMoveUci) {
            const m = board.parseUciMove(bestToken);
            const san = m !== null ? board.moveToSan(m) : bestToken;
            latest.bestMoveUci = bestToken;
            latest.bestMoveSan = san;
          }
          params.onComplete(latest);
        } else {
          // Fallback if bestmove returned without info lines (e.g., immediate forced move)
          const legal = board.generateLegalMoves();
          const chosen =
            bestToken && bestToken !== '(none)'
              ? bestToken
              : legal.length > 0
              ? moveToUci(legal[0])
              : '0000';
          const m = board.parseUciMove(chosen);
          const san = m !== null ? board.moveToSan(m, legal) : '-';
          const evalBreakdown = evaluateDetailed(board);
          params.onComplete({
            depth: 1,
            seldepth: 1,
            scoreCp: evalBreakdown.totalWhiteCp,
            sideScoreCp:
              board.turn === WHITE ? evalBreakdown.totalWhiteCp : -evalBreakdown.totalWhiteCp,
            mateIn: null,
            nodes: 1,
            qNodes: 0,
            nps: 1,
            timeMs: 1,
            hashfull: 0,
            ttHits: 0,
            ttCutoffs: 0,
            betaCutoffs: 0,
            nullMoveCutoffs: 0,
            lmrReductions: 0,
            futilityPrunes: 0,
            bestMoveUci: chosen,
            bestMoveSan: san,
            pvSan: [san],
            pvUci: [chosen],
            candidates: m !== null ? [{
              move: m,
              uci: chosen,
              san,
              scoreCp: evalBreakdown.totalWhiteCp,
              mateIn: null,
              pvSan: [san],
              pvUci: [chosen],
            }] : [],
            depthTrace: [],
            wdl: computeWdl(evalBreakdown.totalWhiteCp, null, evalBreakdown.phase),
            fromBook: false,
            isNnue: true,
            engineName: this.engineName,
            evalBreakdown,
          });
        }
      }

      if (this.queuedSearch) {
        const next = this.queuedSearch;
        this.queuedSearch = null;
        this.startSearchInternal(next);
      }
    }
  }

  public search(params: UciSearchParams): void {
    if (!this.worker || !this.ready) {
      params.onError?.(new Error('Stockfish UCI worker not ready'));
      return;
    }
    if (this.activeSearch) {
      this.activeSearch.aborted = true;
      this.queuedSearch = params;
      this.worker.postMessage('stop');
      return;
    }
    this.startSearchInternal(params);
  }

  private startSearchInternal(params: UciSearchParams): void {
    if (!this.worker) return;
    const board = new ChessBoard(params.currentFen);
    const legal = board.generateLegalMoves();
    if (legal.length === 0) {
      const evalBreakdown = evaluateDetailed(board);
      params.onComplete({
        depth: 0,
        seldepth: 0,
        scoreCp: board.isInCheck() ? (board.turn === WHITE ? -10000 : 10000) : 0,
        sideScoreCp: board.isInCheck() ? -30000 : 0,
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
        isNnue: true,
        engineName: this.engineName,
        evalBreakdown,
      });
      return;
    }

    const multiPv = Math.max(1, Math.min(4, params.multiPv ?? 3));
    const strengthKey = `${params.uciElo ?? 'max'}-${params.skillLevel}-${multiPv}`;
    if (strengthKey !== this.lastStrengthKey) {
      this.lastStrengthKey = strengthKey;
      this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);
      if (params.uciElo !== null) {
        this.worker.postMessage('setoption name UCI_LimitStrength value true');
        this.worker.postMessage(`setoption name UCI_Elo value ${params.uciElo}`);
      } else {
        this.worker.postMessage('setoption name UCI_LimitStrength value false');
        this.worker.postMessage(`setoption name Skill Level value ${params.skillLevel}`);
      }
    }

    this.activeSearch = {
      params,
      board,
      candidatesMap: new Map(),
      depthTraceMap: new Map(),
      latestTelemetry: null,
      aborted: false,
    };

    const posCmd =
      params.movesUci.length > 0
        ? `position fen ${params.rootFen} moves ${params.movesUci.join(' ')}`
        : `position fen ${params.currentFen}`;
    this.worker.postMessage(posCmd);
    this.worker.postMessage(
      `go movetime ${params.timeBudgetMs} depth ${params.maxDepth}`
    );
  }

  public stop(): void {
    this.queuedSearch = null;
    if (this.activeSearch && this.worker) {
      this.activeSearch.aborted = true;
      this.worker.postMessage('stop');
    }
  }

  public newGame(): void {
    this.stop();
    this.worker?.postMessage('ucinewgame');
  }

  public terminate(): void {
    this.stop();
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
  }
}
