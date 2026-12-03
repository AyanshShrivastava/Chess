import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Flag,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BoardArrow, ChessBoard } from './components/ChessBoard';
import { EnginePanel } from './components/EnginePanel';
import { EvalBar } from './components/EvalBar';
import { GameModals } from './components/GameModals';
import { GameTheoryPanel } from './components/GameTheoryPanel';
import { MovesPanel } from './components/MovesPanel';
import { PlayerBanner } from './components/PlayerBanner';
import {
  algebraicToSquare,
  ChessBoard as ChessEngineBoard,
  isCaptureMove,
  isCastleMove,
  isPromoMove,
  moveFrom,
  moveTo,
  moveToUci,
  promoPieceType,
} from './engine/chess';
import { evaluateDetailed } from './engine/eval';
import {
  BB,
  BLACK,
  BN,
  BOARD_THEMES,
  BoardThemeId,
  BP,
  BQ,
  BR,
  Color,
  DIFFICULTY_PRESETS,
  DifficultyId,
  EMPTY,
  GameOutcome,
  GameState,
  MatchMode,
  MoveRecord,
  PAWN,
  PromotionPieceType,
  QUEEN,
  ROOK,
  SearchTelemetry,
  START_FEN,
  TIME_CONTROLS,
  TimeControlId,
  WB,
  WHITE,
  WN,
  WP,
  WQ,
  WR,
} from './engine/types';
import type { WorkerRequest, WorkerResponse } from './engine/worker';
import { StockfishUciClient } from './engine/uciClient';
import { soundFx } from './utils/sound';

const PIECE_MATERIAL = [0, 1, 3, 3, 5, 9, 0];

function computeCapturedAndAdvantage(boardArr: Uint8Array) {
  const startCounts: Record<number, number> = {
    [WP]: 8, [WN]: 2, [WB]: 2, [WR]: 2, [WQ]: 1,
    [BP]: 8, [BN]: 2, [BB]: 2, [BR]: 2, [BQ]: 1,
  };
  const currentCounts: Record<number, number> = {};
  let whiteMat = 0;
  let blackMat = 0;

  for (let sq = 0; sq < 64; sq++) {
    const p = boardArr[sq];
    if (p === EMPTY) continue;
    currentCounts[p] = (currentCounts[p] ?? 0) + 1;
    const val = PIECE_MATERIAL[p & 7];
    if ((p & 8) === 0) whiteMat += val;
    else blackMat += val;
  }

  // Pieces captured by White = missing Black pieces
  const capturedByWhite: number[] = [];
  for (const p of [BQ, BR, BB, BN, BP]) {
    const missing = Math.max(0, startCounts[p] - (currentCounts[p] ?? 0));
    for (let i = 0; i < missing; i++) capturedByWhite.push(p);
  }

  // Pieces captured by Black = missing White pieces
  const capturedByBlack: number[] = [];
  for (const p of [WQ, WR, WB, WN, WP]) {
    const missing = Math.max(0, startCounts[p] - (currentCounts[p] ?? 0));
    for (let i = 0; i < missing; i++) capturedByBlack.push(p);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdv: Math.max(0, whiteMat - blackMat),
    blackAdv: Math.max(0, blackMat - whiteMat),
  };
}

export default function App() {
  const initialAutostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [gameState, setGameState] = useState<GameState>(
    initialAutostart ? 'playing' : 'title'
  );
  const [playerSide, setPlayerSide] = useState<MatchMode>(WHITE);
  const [difficulty, setDifficulty] = useState<DifficultyId>('stockfish2');
  const [timeControl, setTimeControl] = useState<TimeControlId>('unlimited');
  const [boardThemeId, setBoardThemeId] = useState<BoardThemeId>('tournament');
  const [flipped, setFlipped] = useState(false);
  const [muted, setMuted] = useState(false);
  const [selfPlayPaused, setSelfPlayPaused] = useState(false);

  const [fen, setFen] = useState(START_FEN);
  const [historyFens, setHistoryFens] = useState<string[]>([START_FEN]);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [viewIndex, setViewIndex] = useState<number>(-1); // -1 = live, -2 = start position, >=0 = ply index
  const [outcome, setOutcome] = useState<GameOutcome>({ status: 'ongoing' });
  const [reviewingEndedGame, setReviewingEndedGame] = useState(false);

  const [activeTab, setActiveTab] = useState<'moves' | 'engine' | 'theory'>('moves');
  const [telemetry, setTelemetry] = useState<SearchTelemetry | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [showBestArrow, setShowBestArrow] = useState(true);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [peakDepth, setPeakDepth] = useState(0);

  // Clocks in milliseconds (null = untimed)
  const [clocks, setClocks] = useState<{ w: number; b: number } | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const uciClientRef = useRef<StockfishUciClient | null>(null);
  const uciInitPromiseRef = useRef<Promise<boolean> | null>(null);
  const uciReadyRef = useRef(false);
  const uciClientBlackRef = useRef<StockfishUciClient | null>(null);
  const uciBlackInitPromiseRef = useRef<Promise<boolean> | null>(null);
  const uciBlackReadyRef = useRef(false);
  const searchReqIdRef = useRef(0);
  const searchModeRef = useRef<'play' | 'hint'>('play');
  const fenRef = useRef(fen);
  fenRef.current = fen;
  const historyFensRef = useRef(historyFens);
  historyFensRef.current = historyFens;
  const movesRef = useRef(moves);
  movesRef.current = moves;
  const viewIndexRef = useRef(viewIndex);
  viewIndexRef.current = viewIndex;

  // Authoritative ChessBoard instance reconstructed from current FEN + history hashes
  const liveBoard = useMemo(() => {
    const b = new ChessEngineBoard(fen);
    if (historyFens.length > 0) {
      b.positionHistoryHi = [];
      b.positionHistoryLo = [];
      const tmp = new ChessEngineBoard();
      for (const hFen of historyFens) {
        if (tmp.loadFen(hFen)) {
          b.positionHistoryHi.push(tmp.hashHi);
          b.positionHistoryLo.push(tmp.hashLo);
        }
      }
    }
    return b;
  }, [fen, historyFens]);

  // Displayed board (when stepping back in history)
  const displayBoard = useMemo(() => {
    if (viewIndex === -1 || moves.length === 0) return liveBoard;
    if (viewIndex === -2) return new ChessEngineBoard(historyFens[0] ?? START_FEN);
    const rec = moves[viewIndex];
    return rec ? new ChessEngineBoard(rec.fenAfter) : liveBoard;
  }, [liveBoard, viewIndex, moves, historyFens]);

  const legalMoves = useMemo(() => liveBoard.generateLegalMoves(), [liveBoard]);
  const staticBreakdown = useMemo(() => evaluateDetailed(displayBoard), [displayBoard]);

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = gameState;
  }, [gameState]);

  // Sync muted state
  useEffect(() => {
    soundFx.muted = muted;
  }, [muted]);

  const applyMoveToGame = useCallback(
    (uci: string, evalMeta?: { scoreCp: number; mateIn: number | null }) => {
      const board = new ChessEngineBoard(fenRef.current);
      const prevHist = historyFensRef.current;
      if (prevHist.length > 0) {
        board.positionHistoryHi = [];
        board.positionHistoryLo = [];
        const tmp = new ChessEngineBoard();
        for (const hf of prevHist) {
          if (tmp.loadFen(hf)) {
            board.positionHistoryHi.push(tmp.hashHi);
            board.positionHistoryLo.push(tmp.hashLo);
          }
        }
      }

      const moveInt = board.parseUciMove(uci);
      if (moveInt === null) return false;

      const legal = board.generateLegalMoves();
      const san = board.moveToSan(moveInt, legal);
      const from = moveFrom(moveInt);
      const to = moveTo(moveInt);
      const piece = board.board[from];
      const captured = board.board[to];
      const promotion = isPromoMove(moveInt) ? promoPieceType(moveInt) : 0;
      const castle = isCastleMove(moveInt);
      const capture = isCaptureMove(moveInt);
      const fenBefore = board.toFen();
      const moverColor = board.turn;

      if (!board.makeMove(moveInt, true)) return false;

      const fenAfter = board.toFen();
      const isCheck = board.isInCheck();
      const nextOutcome = board.getGameOutcome();
      const isCheckmate = nextOutcome.status === 'checkmate';

      if (nextOutcome.status !== 'ongoing') {
        soundFx.playGameOver();
      } else if (isCheck) {
        soundFx.playCheck();
      } else if (promotion > 0) {
        soundFx.playPromote();
      } else if (castle) {
        soundFx.playCastle();
      } else if (capture) {
        soundFx.playCapture();
      } else {
        soundFx.playMove();
      }

      const record: MoveRecord = {
        move: moveInt,
        uci,
        san,
        from,
        to,
        piece,
        captured,
        promotion,
        isCheck,
        isCheckmate,
        fenBefore,
        fenAfter,
        evalCp: evalMeta?.scoreCp,
        mateIn: evalMeta?.mateIn,
      };

      setFen(fenAfter);
      setHistoryFens((prev) => [...prev, fenAfter]);
      setMoves((prev) => [...prev, record]);
      setViewIndex(-1);
      setHintArrow(null);

      // Clock increment
      const tc = TIME_CONTROLS.find((t) => t.id === timeControl);
      if (tc && tc.baseMs > 0) {
        setClocks((prev) => {
          if (!prev) return prev;
          return moverColor === WHITE
            ? { ...prev, w: prev.w + tc.incrementMs }
            : { ...prev, b: prev.b + tc.incrementMs };
        });
      }

      if (nextOutcome.status !== 'ongoing') {
        setOutcome(nextOutcome);
        setGameState('gameover');
        setReviewingEndedGame(false);
      }

      return true;
    },
    [timeControl]
  );

  const handleEngineResult = useCallback(
    (reqId: number, mode: 'play' | 'hint', tel: SearchTelemetry, isFinal: boolean) => {
      if (reqId !== searchReqIdRef.current) return;

      setTelemetry(tel);
      setPeakDepth((prev) => Math.max(prev, tel.depth));

      if (isFinal) {
        setIsThinking(false);
        if (mode === 'play') {
          if (tel.bestMoveUci && tel.bestMoveUci !== '0000') {
            applyMoveToGame(tel.bestMoveUci, {
              scoreCp: tel.scoreCp,
              mateIn: tel.mateIn,
            });
          }
        } else {
          const uci = tel.bestMoveUci;
          if (uci && uci.length >= 4) {
            const from = algebraicToSquare(uci.slice(0, 2));
            const to = algebraicToSquare(uci.slice(2, 4));
            if (from !== -1 && to !== -1) {
              setHintArrow({ from, to, color: '#10b981' });
            }
          }
        }
      }
    },
    [applyMoveToGame]
  );

  // Initialize Stockfish 19 NNUE WASM UCI client + TS fallback worker
  useEffect(() => {
    const uciClient = new StockfishUciClient();
    uciClientRef.current = uciClient;
    let disposed = false;

    const initPromise = uciClient.init().then((ok) => {
      if (!disposed) {
        uciReadyRef.current = ok;
      }
      return ok;
    });
    uciInitPromiseRef.current = initPromise;

    const worker = new Worker(new URL('./engine/worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      handleEngineResult(
        msg.id,
        searchModeRef.current,
        msg.telemetry,
        msg.type === 'result'
      );
    };

    return () => {
      disposed = true;
      uciClient.terminate();
      uciClientRef.current = null;
      uciReadyRef.current = false;
      uciClientBlackRef.current?.terminate();
      uciClientBlackRef.current = null;
      uciBlackReadyRef.current = false;
      uciBlackInitPromiseRef.current = null;
      worker.terminate();
      workerRef.current = null;
    };
  }, [handleEngineResult]);

  const ensureBlackUciClient = useCallback((): Promise<boolean> => {
    if (uciClientBlackRef.current && uciBlackReadyRef.current) {
      return Promise.resolve(true);
    }
    if (uciBlackInitPromiseRef.current) {
      return uciBlackInitPromiseRef.current;
    }
    const blackClient = new StockfishUciClient();
    uciClientBlackRef.current = blackClient;
    const promise = blackClient.init().then((ok) => {
      uciBlackReadyRef.current = ok;
      return ok;
    });
    uciBlackInitPromiseRef.current = promise;
    return promise;
  }, []);

  const cancelPendingSearch = useCallback(() => {
    searchReqIdRef.current++;
    uciClientRef.current?.stop();
    uciClientBlackRef.current?.stop();
    setIsThinking(false);
  }, []);

  const triggerEngineSearch = useCallback(
    (mode: 'play' | 'hint', targetFen: string, histFens: string[], forceNoBook = false) => {
      const preset = DIFFICULTY_PRESETS.find((d) => d.id === difficulty) ?? DIFFICULTY_PRESETS[3];
      const reqId = ++searchReqIdRef.current;
      searchModeRef.current = mode;
      setIsThinking(true);

      const boardForTurn = new ChessEngineBoard(targetFen);
      const isEngineMatch = playerSide === 'engine_vs_engine';
      const useBlackClient = isEngineMatch && mode === 'play' && boardForTurn.turn === BLACK;

      const effectiveMaxDepth = isEngineMatch
        ? 24
        : mode === 'hint'
        ? Math.max(22, preset.maxDepth)
        : preset.maxDepth;
      const effectiveTimeBudget = isEngineMatch
        ? 1800
        : mode === 'hint'
        ? Math.max(2200, preset.timeBudgetMs)
        : preset.timeBudgetMs;
      const effectiveUciElo = isEngineMatch || mode === 'hint' ? null : preset.uciElo;
      const effectiveSkill = isEngineMatch || mode === 'hint' ? 20 : preset.skillLevel;

      const runFallbackWorker = () => {
        if (reqId !== searchReqIdRef.current || !workerRef.current) return;
        const req: WorkerRequest = {
          type: 'search',
          id: reqId,
          fen: targetFen,
          historyFens: histFens,
          maxDepth: mode === 'hint' || isEngineMatch ? 9 : Math.min(8, preset.maxDepth),
          timeBudgetMs: mode === 'hint' || isEngineMatch ? 1400 : Math.min(1500, preset.timeBudgetMs),
          useBook: forceNoBook || isEngineMatch ? false : preset.useBook,
        };
        workerRef.current.postMessage(req);
      };

      const runUciSearchWith = (client: StockfishUciClient) => {
        if (reqId !== searchReqIdRef.current) return;
        const rootFen = histFens[0] ?? START_FEN;
        const curMoves = movesRef.current;
        const curView = viewIndexRef.current;
        const activeMoves =
          mode === 'play' || curView === -1
            ? curMoves
            : curView === -2
            ? []
            : curMoves.slice(0, curView + 1);
        const movesUci = activeMoves.map((m) => m.uci);

        client.search({
          rootFen,
          movesUci,
          currentFen: targetFen,
          timeBudgetMs: effectiveTimeBudget,
          maxDepth: effectiveMaxDepth,
          uciElo: effectiveUciElo,
          skillLevel: effectiveSkill,
          multiPv: 3,
          onProgress: (tel) => handleEngineResult(reqId, mode, tel, false),
          onComplete: (tel) => handleEngineResult(reqId, mode, tel, true),
          onError: () => runFallbackWorker(),
        });
      };

      if (useBlackClient) {
        if (uciBlackReadyRef.current && uciClientBlackRef.current) {
          runUciSearchWith(uciClientBlackRef.current);
        } else {
          ensureBlackUciClient().then((ok) => {
            if (reqId !== searchReqIdRef.current) return;
            if (ok && uciClientBlackRef.current) {
              runUciSearchWith(uciClientBlackRef.current);
            } else {
              runFallbackWorker();
            }
          });
        }
        return;
      }

      if (uciReadyRef.current && uciClientRef.current) {
        runUciSearchWith(uciClientRef.current);
      } else if (uciInitPromiseRef.current) {
        uciInitPromiseRef.current.then((ok) => {
          if (reqId !== searchReqIdRef.current) return;
          if (ok && uciClientRef.current) {
            runUciSearchWith(uciClientRef.current);
          } else {
            runFallbackWorker();
          }
        });
      } else {
        runFallbackWorker();
      }
    },
    [difficulty, playerSide, handleEngineResult, ensureBlackUciClient]
  );

  // Trigger Stockfish reply automatically when it's an engine's turn
  useEffect(() => {
    if (gameState !== 'playing' || outcome.status !== 'ongoing' || viewIndex !== -1) {
      return;
    }
    const shouldEngineMove =
      playerSide === 'engine_vs_engine'
        ? !selfPlayPaused
        : playerSide !== 'both' && liveBoard.turn !== playerSide;

    if (!shouldEngineMove) {
      return;
    }

    const delayMs = playerSide === 'engine_vs_engine' ? 220 : 140;
    const timer = setTimeout(() => {
      triggerEngineSearch('play', fen, historyFens, false);
    }, delayMs);

    return () => clearTimeout(timer);
  }, [
    gameState,
    outcome.status,
    playerSide,
    selfPlayPaused,
    liveBoard.turn,
    viewIndex,
    fen,
    historyFens,
    triggerEngineSearch,
  ]);

  // Clock countdown tick
  useEffect(() => {
    if (gameState !== 'playing' || outcome.status !== 'ongoing' || !clocks) return;

    const interval = setInterval(() => {
      setClocks((prev) => {
        if (!prev) return prev;
        if (liveBoard.turn === WHITE) {
          const nextW = prev.w - 100;
          if (nextW <= 0) {
            setOutcome({ status: 'timeout', winner: BLACK });
            setGameState('gameover');
            soundFx.playGameOver();
            return { ...prev, w: 0 };
          }
          return { ...prev, w: nextW };
        } else {
          const nextB = prev.b - 100;
          if (nextB <= 0) {
            setOutcome({ status: 'timeout', winner: WHITE });
            setGameState('gameover');
            soundFx.playGameOver();
            return { ...prev, b: 0 };
          }
          return { ...prev, b: nextB };
        }
      });
    }, 100);

    return () => clearInterval(interval);
  }, [gameState, outcome.status, clocks !== null, liveBoard.turn]);

  const handleChangeMatchMode = useCallback((mode: MatchMode) => {
    setPlayerSide(mode);
    if (mode === 'engine_vs_engine') {
      setDifficulty('stockfish2');
      setTimeControl('unlimited');
    }
  }, []);

  const startNewGame = useCallback(
    (customFen: string = START_FEN) => {
      cancelPendingSearch();
      uciClientRef.current?.newGame();
      uciClientBlackRef.current?.newGame();
      workerRef.current?.postMessage({ type: 'reset' } satisfies WorkerRequest);

      if (playerSide === 'engine_vs_engine') {
        ensureBlackUciClient();
      }

      setFen(customFen);
      setHistoryFens([customFen]);
      setMoves([]);
      setViewIndex(-1);
      setOutcome({ status: 'ongoing' });
      setReviewingEndedGame(false);
      setSelfPlayPaused(false);
      setTelemetry(null);
      setHintArrow(null);
      setPeakDepth(0);
      setFlipped(playerSide === BLACK);

      const tc = TIME_CONTROLS.find((t) => t.id === timeControl);
      if (playerSide !== 'engine_vs_engine' && tc && tc.baseMs > 0) {
        setClocks({ w: tc.baseMs, b: tc.baseMs });
      } else {
        setClocks(null);
      }

      setGameState('playing');
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [cancelPendingSearch, playerSide, timeControl, ensureBlackUciClient]
  );

  const handleLoadFen = useCallback(
    (newFen: string): boolean => {
      const testBoard = new ChessEngineBoard();
      if (!testBoard.loadFen(newFen)) return false;

      cancelPendingSearch();
      uciClientRef.current?.newGame();
      uciClientBlackRef.current?.newGame();
      workerRef.current?.postMessage({ type: 'reset' } satisfies WorkerRequest);
      const normalizedFen = testBoard.toFen();
      setFen(normalizedFen);
      setHistoryFens([normalizedFen]);
      setMoves([]);
      setViewIndex(-1);
      setTelemetry(null);
      setHintArrow(null);
      setPeakDepth(0);

      const nextOutcome = testBoard.getGameOutcome();
      setOutcome(nextOutcome);
      if (nextOutcome.status !== 'ongoing') {
        setGameState('gameover');
        setReviewingEndedGame(false);
      } else {
        setGameState('playing');
        setReviewingEndedGame(false);
      }
      return true;
    },
    [cancelPendingSearch]
  );

  const handlePlayerMove = useCallback(
    (from: number, to: number, promotion?: PromotionPieceType) => {
      if (gameState !== 'playing' || outcome.status !== 'ongoing' || viewIndex !== -1) return;
      if (playerSide === 'engine_vs_engine') return;
      if (playerSide !== 'both' && liveBoard.turn !== playerSide) return;

      const matching = legalMoves.filter(
        (m) =>
          moveFrom(m) === from &&
          moveTo(m) === to &&
          (!promotion || (isPromoMove(m) && promoPieceType(m) === promotion))
      );
      if (matching.length === 0) return;

      const uci = moveToUci(matching[0]);
      applyMoveToGame(uci);
    },
    [gameState, outcome.status, viewIndex, playerSide, liveBoard.turn, legalMoves, applyMoveToGame]
  );

  const handleUndo = useCallback(() => {
    if (moves.length === 0) return;
    cancelPendingSearch();

    if (playerSide === 'engine_vs_engine') {
      setSelfPlayPaused(true);
    }

    // If playing vs engine, undo 2 plies (engine + player) if possible so it's player's turn again
    const stepsBack =
      playerSide !== 'both' &&
      playerSide !== 'engine_vs_engine' &&
      liveBoard.turn === playerSide &&
      moves.length >= 2
        ? 2
        : 1;
    const newLength = Math.max(0, moves.length - stepsBack);
    const nextMoves = moves.slice(0, newLength);
    const nextHistory = historyFens.slice(0, newLength + 1);
    const targetFen = nextHistory[nextHistory.length - 1] ?? START_FEN;

    setMoves(nextMoves);
    setHistoryFens(nextHistory);
    setFen(targetFen);
    setViewIndex(-1);
    setOutcome({ status: 'ongoing' });
    setReviewingEndedGame(false);
    setHintArrow(null);
    setGameState('playing');
  }, [moves, historyFens, cancelPendingSearch, playerSide, liveBoard.turn]);

  const handleHint = useCallback(() => {
    if (gameState !== 'playing' || outcome.status !== 'ongoing' || isThinking) return;
    const targetFen = displayBoard.toFen();
    triggerEngineSearch('hint', targetFen, historyFens, true);
  }, [gameState, outcome.status, isThinking, displayBoard, historyFens, triggerEngineSearch]);

  const handleResign = useCallback(() => {
    if (gameState !== 'playing' || outcome.status !== 'ongoing') return;
    cancelPendingSearch();
    const loser: Color =
      playerSide === 'both' || playerSide === 'engine_vs_engine'
        ? liveBoard.turn
        : playerSide;
    const winner: Color = (loser ^ 1) as Color;
    setOutcome({ status: 'resigned', winner });
    setGameState('gameover');
    setReviewingEndedGame(false);
    soundFx.playGameOver();
  }, [gameState, outcome.status, cancelPendingSearch, playerSide, liveBoard.turn]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (gameState === 'playing') {
        if (e.key === 'f' || e.key === 'F') {
          e.preventDefault();
          setFlipped((v) => !v);
        } else if (e.key === 'h' || e.key === 'H') {
          e.preventDefault();
          handleHint();
        } else if (e.key === 'm' || e.key === 'M') {
          e.preventDefault();
          setMuted((v) => !v);
        } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
          if (outcome.status === 'ongoing') {
            e.preventDefault();
            cancelPendingSearch();
            setGameState('paused');
          }
        } else if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          startNewGame();
        } else if (e.key === 'ArrowLeft' && moves.length > 0) {
          e.preventDefault();
          setViewIndex((prev) => {
            const cur = prev === -1 ? moves.length - 1 : prev;
            return cur <= 0 ? -2 : cur - 1;
          });
        } else if (e.key === 'ArrowRight' && moves.length > 0) {
          e.preventDefault();
          setViewIndex((prev) => {
            if (prev === -1) return -1;
            if (prev === -2) return 0;
            return prev >= moves.length - 1 ? -1 : prev + 1;
          });
        }
      } else if (gameState === 'paused' && (e.key === 'p' || e.key === 'P' || e.key === 'Escape')) {
        e.preventDefault();
        setGameState('playing');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, outcome.status, moves.length, handleHint, cancelPendingSearch, startNewGame]);

  // Derived UI state
  const theme = BOARD_THEMES.find((t) => t.id === boardThemeId) ?? BOARD_THEMES[0];
  const preset = DIFFICULTY_PRESETS.find((d) => d.id === difficulty) ?? DIFFICULTY_PRESETS[3];
  const { capturedByWhite, capturedByBlack, whiteAdv, blackAdv } = computeCapturedAndAdvantage(
    displayBoard.board
  );

  const displayedLastMove = useMemo(() => {
    if (viewIndex === -2 || moves.length === 0) return null;
    const idx = viewIndex === -1 ? moves.length - 1 : viewIndex;
    const rec = moves[idx];
    return rec ? { from: rec.from, to: rec.to } : null;
  }, [viewIndex, moves]);

  const inCheckKingSq = displayBoard.isInCheck()
    ? displayBoard.kingSq[displayBoard.turn]
    : -1;

  // Build board arrows (Hint arrow or Best Move arrow when legal on liveBoard)
  const boardArrows: BoardArrow[] = [];
  if (hintArrow && viewIndex === -1) {
    boardArrows.push(hintArrow);
  } else if (
    showBestArrow &&
    viewIndex === -1 &&
    telemetry?.bestMoveUci &&
    telemetry.bestMoveUci.length >= 4 &&
    (playerSide === 'both' || playerSide === 'engine_vs_engine' || liveBoard.turn === playerSide) &&
    legalMoves.some((m) => moveToUci(m) === telemetry.bestMoveUci)
  ) {
    const f = algebraicToSquare(telemetry.bestMoveUci.slice(0, 2));
    const t = algebraicToSquare(telemetry.bestMoveUci.slice(2, 4));
    if (f !== -1 && t !== -1) {
      boardArrows.push({ from: f, to: t, color: '#f59e0b' });
    }
  }

  const topColor: Color = flipped ? WHITE : BLACK;
  const bottomColor: Color = flipped ? BLACK : WHITE;

  const isColorEngine = (c: Color) =>
    playerSide === 'engine_vs_engine' || (playerSide !== 'both' && playerSide !== c);

  const evalScoreCp = telemetry?.scoreCp ?? staticBreakdown.totalWhiteCp;
  const evalMateIn = telemetry?.mateIn ?? null;

  const canInteractBoard =
    gameState === 'playing' &&
    outcome.status === 'ongoing' &&
    viewIndex === -1;

  const canMoveSide: Color | 'both' | 'none' = !canInteractBoard
    ? 'none'
    : playerSide === 'engine_vs_engine'
    ? 'none'
    : playerSide === 'both'
    ? 'both'
    : liveBoard.turn === playerSide
    ? playerSide
    : 'none';

  return (
    <div className="min-h-screen lg:h-screen w-full bg-[#0d1117] text-[#e6edf3] flex flex-col lg:overflow-hidden">
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 py-3 sm:py-4 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_410px] gap-4 lg:gap-6 min-h-0">
        {/* Left / Center Primary Board Stage */}
        <section
          aria-label="Chessboard Arena"
          className="flex flex-col items-center justify-center gap-2.5 min-h-0"
        >
          {/* Board + EvalBar Container */}
          <div className="w-full max-w-[calc(min(640px,74vh)+44px)] flex flex-col gap-2">
            {/* Top Player Banner */}
            <PlayerBanner
              name={
                playerSide === 'engine_vs_engine'
                  ? `Stockfish 19 (${topColor === WHITE ? 'White' : 'Black'})`
                  : isColorEngine(topColor)
                  ? 'Stockfish 19'
                  : playerSide === 'both'
                  ? topColor === WHITE
                    ? 'White Player'
                    : 'Black Player'
                  : 'You'
              }
              subtitle={
                playerSide === 'engine_vs_engine'
                  ? '3500+ NNUE · Untimed'
                  : isColorEngine(topColor)
                  ? `${preset.label} · ${preset.eloLabel}`
                  : topColor === WHITE
                  ? 'White Pieces'
                  : 'Black Pieces'
              }
              color={topColor}
              isTurn={outcome.status === 'ongoing' && liveBoard.turn === topColor}
              isEngine={isColorEngine(topColor)}
              isThinking={isThinking && isColorEngine(topColor) && liveBoard.turn === topColor}
              thinkingDepth={telemetry?.depth}
              capturedPieces={topColor === WHITE ? capturedByWhite : capturedByBlack}
              materialAdvantage={topColor === WHITE ? whiteAdv : blackAdv}
              clockMs={clocks ? (topColor === WHITE ? clocks.w : clocks.b) : null}
            />

            {/* Eval Bar + 8x8 Chessboard */}
            <div className="flex items-stretch gap-2 sm:gap-2.5">
              <EvalBar
                scoreCp={evalScoreCp}
                mateIn={evalMateIn}
                flipped={flipped}
              />
              <ChessBoard
                board={displayBoard.board}
                turn={displayBoard.turn}
                inCheckKingSq={inCheckKingSq}
                legalMoves={viewIndex === -1 ? legalMoves : []}
                lastMove={displayedLastMove}
                flipped={flipped}
                interactive={canInteractBoard}
                canMoveColor={canMoveSide}
                theme={theme}
                arrows={boardArrows}
                onPlayMove={handlePlayerMove}
              />
            </div>

            {/* Bottom Player Banner */}
            <PlayerBanner
              name={
                playerSide === 'engine_vs_engine'
                  ? `Stockfish 19 (${bottomColor === WHITE ? 'White' : 'Black'})`
                  : isColorEngine(bottomColor)
                  ? 'Stockfish 19'
                  : playerSide === 'both'
                  ? bottomColor === WHITE
                    ? 'White Player'
                    : 'Black Player'
                  : 'You'
              }
              subtitle={
                playerSide === 'engine_vs_engine'
                  ? '3500+ NNUE · Untimed'
                  : isColorEngine(bottomColor)
                  ? `${preset.label} · ${preset.eloLabel}`
                  : bottomColor === WHITE
                  ? 'White Pieces'
                  : 'Black Pieces'
              }
              color={bottomColor}
              isTurn={outcome.status === 'ongoing' && liveBoard.turn === bottomColor}
              isEngine={isColorEngine(bottomColor)}
              isThinking={isThinking && isColorEngine(bottomColor) && liveBoard.turn === bottomColor}
              thinkingDepth={telemetry?.depth}
              capturedPieces={bottomColor === WHITE ? capturedByWhite : capturedByBlack}
              materialAdvantage={bottomColor === WHITE ? whiteAdv : blackAdv}
              clockMs={clocks ? (bottomColor === WHITE ? clocks.w : clocks.b) : null}
            />

            {/* Compact Unified Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFlipped((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161b22] border border-slate-800 text-slate-200 hover:border-slate-600 whitespace-nowrap cursor-pointer"
                  aria-label="Flip board"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>Flip</span>
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={moves.length === 0}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161b22] border border-slate-800 text-slate-200 hover:border-slate-600 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  aria-label="Undo move"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>
                {playerSide !== 'engine_vs_engine' && (
                  <button
                    type="button"
                    onClick={handleHint}
                    disabled={outcome.status !== 'ongoing' || isThinking}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161b22] border border-slate-800 text-slate-200 hover:border-emerald-500/60 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                    aria-label="Show best move hint"
                  >
                    <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                    <span>Hint</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMuted((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161b22] border border-slate-800 text-slate-200 hover:border-slate-600 whitespace-nowrap cursor-pointer"
                  aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {outcome.status === 'ongoing' ? (
                  playerSide === 'engine_vs_engine' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (!selfPlayPaused) {
                            cancelPendingSearch();
                            setSelfPlayPaused(true);
                          } else {
                            setViewIndex(-1);
                            setSelfPlayPaused(false);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap cursor-pointer ${
                          selfPlayPaused
                            ? 'bg-emerald-600 border-emerald-500 text-white hover:bg-emerald-500'
                            : 'bg-[#161b22] border-slate-800 text-slate-200 hover:border-slate-600'
                        }`}
                        aria-label={selfPlayPaused ? 'Resume engine match' : 'Pause engine match'}
                      >
                        {selfPlayPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                        <span>{selfPlayPaused ? 'Resume Auto' : 'Pause Auto'}</span>
                      </button>
                      {selfPlayPaused && (
                        <button
                          type="button"
                          disabled={isThinking || viewIndex !== -1}
                          onClick={() => triggerEngineSearch('play', fen, historyFens, false)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161b22] border border-slate-800 text-slate-200 hover:border-emerald-500/60 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                          aria-label="Step one engine move"
                        >
                          <StepForward className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Step</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          cancelPendingSearch();
                          setGameState('paused');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161b22] border border-slate-800 text-slate-200 hover:border-slate-600 whitespace-nowrap cursor-pointer"
                        aria-label="Open match menu"
                      >
                        <span>Menu</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          cancelPendingSearch();
                          setGameState('paused');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161b22] border border-slate-800 text-slate-200 hover:border-slate-600 whitespace-nowrap cursor-pointer"
                        aria-label="Pause match"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleResign}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161b22] border border-slate-800 text-slate-200 hover:border-rose-500/60 whitespace-nowrap cursor-pointer"
                        aria-label="Resign match"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Resign</span>
                      </button>
                    </>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => setGameState('gameover')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap cursor-pointer"
                  >
                    <span>Match Summary</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startNewGame()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#161b22] border border-slate-800 text-slate-200 hover:border-slate-600 whitespace-nowrap cursor-pointer"
                  aria-label="New game"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>New</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Right Unified Workbench Panel */}
        <aside
          aria-label="Analysis and Game Theory Workbench"
          className="flex flex-col rounded-xl bg-[#141922] border border-slate-800/90 p-3.5 sm:p-4 min-h-0"
        >
          {/* Compact Workbench Title & Board Theme Selector */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-display text-base font-bold text-slate-100 whitespace-nowrap">
                Stockfish 19
              </span>
              <span className="text-xs text-slate-400 truncate">
                · {preset.label}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Board theme">
              {BOARD_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setBoardThemeId(t.id)}
                  aria-label={`Board theme ${t.label}`}
                  title={t.label}
                  className={`w-5 h-5 rounded-sm border transition-transform cursor-pointer ${
                    boardThemeId === t.id
                      ? 'border-emerald-400 scale-110'
                      : 'border-slate-700 opacity-75 hover:opacity-100'
                  }`}
                  style={{
                    background: `linear-gradient(135deg, ${t.light} 50%, ${t.dark} 50%)`,
                  }}
                />
              ))}
            </div>
          </div>

          {/* 3-Tab Segmented Navigation */}
          <div className="flex items-center gap-1 p-1 my-3 rounded-lg bg-[#0d1117] border border-slate-800">
            {[
              { id: 'moves', label: 'Moves & Rules' },
              { id: 'engine', label: 'Engine Search' },
              { id: 'theory', label: 'Game Theory' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as 'moves' | 'engine' | 'theory')}
                className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#1c2330] text-slate-50 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Historical Review Notice Banner */}
          {viewIndex !== -1 && (
            <div className="mb-2.5 px-3 py-1.5 rounded bg-amber-950/50 border border-amber-500/40 flex items-center justify-between text-xs">
              <span className="text-amber-200">
                Inspecting move history
              </span>
              <button
                type="button"
                onClick={() => setViewIndex(-1)}
                className="font-medium text-amber-300 hover:text-amber-100 underline cursor-pointer"
              >
                Return to live
              </button>
            </div>
          )}

          {/* Active Tab Content */}
          <div className="flex-1 min-h-0 flex flex-col">
            {activeTab === 'moves' && (
              <MovesPanel
                moves={moves}
                viewIndex={viewIndex}
                onSelectPly={setViewIndex}
                currentFen={displayBoard.toFen()}
                castling={displayBoard.castling}
                epSquare={displayBoard.epSquare}
                halfmove={displayBoard.halfmove}
                repetitionCount={displayBoard.getRepetitionCount()}
                legalMoveCount={displayBoard.generateLegalMoves().length}
                onLoadFen={handleLoadFen}
              />
            )}

            {activeTab === 'engine' && (
              <EnginePanel
                telemetry={telemetry}
                staticBreakdown={staticBreakdown}
                isThinking={isThinking}
                showBestArrow={showBestArrow}
                onToggleBestArrow={() => setShowBestArrow((v) => !v)}
                onAnalyzeNow={() =>
                  triggerEngineSearch('hint', displayBoard.toFen(), historyFens, true)
                }
              />
            )}

            {activeTab === 'theory' && (
              <GameTheoryPanel
                telemetry={telemetry}
                legalMoveCount={displayBoard.generateLegalMoves().length}
                isWhiteTurn={displayBoard.turn === WHITE}
              />
            )}
          </div>
        </aside>
      </main>

      <GameModals
        gameState={reviewingEndedGame ? 'playing' : gameState}
        playerSide={playerSide}
        difficulty={difficulty}
        timeControl={timeControl}
        outcome={outcome}
        totalPlies={moves.length}
        finalScoreCp={evalScoreCp}
        finalMateIn={evalMateIn}
        peakDepth={peakDepth}
        onChangeSide={handleChangeMatchMode}
        onChangeDifficulty={setDifficulty}
        onChangeTimeControl={setTimeControl}
        onStartGame={() => startNewGame()}
        onResume={() => setGameState('playing')}
        onRestart={() => startNewGame()}
        onBackToTitle={() => {
          cancelPendingSearch();
          setReviewingEndedGame(false);
          setGameState('title');
        }}
        onReviewBoard={() => {
          setReviewingEndedGame(true);
          setGameState('playing');
        }}
      />
    </div>
  );
}
