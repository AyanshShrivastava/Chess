import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
} from 'lucide-react';
import { squareToAlgebraic } from '../engine/chess';
import {
  BK_CASTLE,
  BQ_CASTLE,
  MoveRecord,
  START_FEN,
  WK_CASTLE,
  WQ_CASTLE,
} from '../engine/types';

interface MovesPanelProps {
  moves: MoveRecord[];
  viewIndex: number; // -1 = live board, 0..moves.length-1 = historical ply
  onSelectPly: (index: number) => void;
  currentFen: string;
  castling: number;
  epSquare: number;
  halfmove: number;
  repetitionCount: number;
  legalMoveCount: number;
  onLoadFen: (fen: string) => boolean;
}

const TACTICAL_PRESETS = [
  { label: 'Starting Position', fen: START_FEN },
  {
    label: 'Back-Rank Mate in 2',
    fen: 'r2r2k1/5ppp/8/8/8/8/3Q1PPP/3R2K1 w - - 0 1',
  },
  {
    label: 'En Passant & Promotion',
    fen: '4k3/3P4/8/4pP2/8/8/8/4K3 w - e6 0 1',
  },
  {
    label: 'Castling Under Fire',
    fen: 'r3k2r/8/8/8/2b5/8/8/R3K2R w KQkq - 0 1',
  },
  {
    label: 'Lucena Rook Endgame',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
  },
];

export const MovesPanel: React.FC<MovesPanelProps> = ({
  moves,
  viewIndex,
  onSelectPly,
  currentFen,
  castling,
  epSquare,
  halfmove,
  repetitionCount,
  legalMoveCount,
  onLoadFen,
}) => {
  const listRef = useRef<HTMLDivElement>(null);
  const [fenInput, setFenInput] = useState('');
  const [fenError, setFenError] = useState<string | null>(null);
  const [copiedFen, setCopiedFen] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);

  const activePly = viewIndex === -1 ? moves.length - 1 : viewIndex;

  useEffect(() => {
    if (viewIndex === -1 && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [moves.length, viewIndex]);

  // Group moves into pairs
  const pairs: { moveNum: number; white?: MoveRecord; black?: MoveRecord; wIdx: number; bIdx: number }[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    pairs.push({
      moveNum: Math.floor(i / 2) + 1,
      white: moves[i],
      black: moves[i + 1],
      wIdx: i,
      bIdx: i + 1,
    });
  }

  let castleStr = '';
  if (castling & WK_CASTLE) castleStr += 'K';
  if (castling & WQ_CASTLE) castleStr += 'Q';
  if (castling & BK_CASTLE) castleStr += 'k';
  if (castling & BQ_CASTLE) castleStr += 'q';
  if (!castleStr) castleStr = 'None';

  const handleCopyFen = () => {
    navigator.clipboard?.writeText(currentFen).catch(() => {});
    setCopiedFen(true);
    setTimeout(() => setCopiedFen(false), 1600);
  };

  const handleCopyPgn = () => {
    const pgnMoves = pairs
      .map((p) => `${p.moveNum}. ${p.white?.san ?? ''}${p.black ? ` ${p.black.san}` : ''}`)
      .join(' ');
    navigator.clipboard?.writeText(pgnMoves || '*').catch(() => {});
    setCopiedPgn(true);
    setTimeout(() => setCopiedPgn(false), 1600);
  };

  const handleApplyFen = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fenInput.trim()) {
      setFenError('Enter a FEN string to load.');
      return;
    }
    const ok = onLoadFen(fenInput.trim());
    if (!ok) {
      setFenError('Invalid FEN format. Check ranks, kings, and turn field.');
    } else {
      setFenError(null);
      setFenInput('');
    }
  };

  return (
    <div className="flex flex-col h-full gap-3 min-h-0">
      {/* Navigation & Export Toolbar */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onSelectPly(-2)}
            disabled={moves.length === 0 || activePly < 0}
            aria-label="First position"
            className="p-1.5 rounded bg-[#0d1117] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-600 disabled:opacity-35 cursor-pointer"
          >
            <ChevronFirst className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSelectPly(activePly <= 0 ? -2 : activePly - 1)}
            disabled={moves.length === 0 || activePly < 0}
            aria-label="Previous move"
            className="p-1.5 rounded bg-[#0d1117] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-600 disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              onSelectPly(
                activePly >= moves.length - 1 ? -1 : activePly + 1
              )
            }
            disabled={moves.length === 0 || viewIndex === -1}
            aria-label="Next move"
            className="p-1.5 rounded bg-[#0d1117] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-600 disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSelectPly(-1)}
            disabled={moves.length === 0 || viewIndex === -1}
            aria-label="Latest position"
            className="p-1.5 rounded bg-[#0d1117] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-600 disabled:opacity-35 cursor-pointer"
          >
            <ChevronLast className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyFen}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-[#0d1117] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-600 whitespace-nowrap cursor-pointer"
          >
            {copiedFen ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedFen ? 'Copied FEN' : 'Copy FEN'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyPgn}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-[#0d1117] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-600 whitespace-nowrap cursor-pointer"
          >
            {copiedPgn ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedPgn ? 'Copied PGN' : 'Copy PGN'}</span>
          </button>
        </div>
      </div>

      {/* Algebraic Move List */}
      <div
        ref={listRef}
        className="flex-1 min-h-[160px] max-h-[270px] overflow-y-auto custom-scrollbar rounded-md bg-[#0d1117] border border-slate-800/80 p-2"
        data-testid="move-list"
      >
        {pairs.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 py-8">
            No moves played yet. Make a move on the board to begin.
          </div>
        ) : (
          <div className="space-y-0.5 text-xs font-mono-num">
            {pairs.map((pair) => (
              <div
                key={pair.moveNum}
                className="grid grid-cols-[36px_1fr_1fr] items-center gap-1"
              >
                <span className="text-slate-500 pl-1.5 py-1">{pair.moveNum}.</span>
                {pair.white ? (
                  <button
                    type="button"
                    onClick={() =>
                      onSelectPly(pair.wIdx === moves.length - 1 ? -1 : pair.wIdx)
                    }
                    className={`text-left px-2 py-1 rounded transition-colors cursor-pointer ${
                      activePly === pair.wIdx
                        ? 'bg-emerald-500/20 text-emerald-200 font-semibold'
                        : 'text-slate-200 hover:bg-slate-800/70'
                    }`}
                  >
                    {pair.white.san}
                  </button>
                ) : (
                  <span />
                )}
                {pair.black ? (
                  <button
                    type="button"
                    onClick={() =>
                      onSelectPly(pair.bIdx === moves.length - 1 ? -1 : pair.bIdx)
                    }
                    className={`text-left px-2 py-1 rounded transition-colors cursor-pointer ${
                      activePly === pair.bIdx
                        ? 'bg-emerald-500/20 text-emerald-200 font-semibold'
                        : 'text-slate-200 hover:bg-slate-800/70'
                    }`}
                  >
                    {pair.black.san}
                  </button>
                ) : (
                  <span />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live FIDE Rule Telemetry (Clean Unboxed Metadata) */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs py-2 border-y border-slate-800/80">
        <div className="flex items-center justify-between">
          <span className="text-slate-400">Castling</span>
          <span className="font-mono-num text-slate-200">{castleStr}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400">En Passant</span>
          <span className="font-mono-num text-slate-200">
            {epSquare === -1 ? 'None' : squareToAlgebraic(epSquare)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400">50-Move Clock</span>
          <span className="font-mono-num text-slate-200">{halfmove} / 100</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400">Legal Moves</span>
          <span className="font-mono-num text-slate-200">
            {legalMoveCount} · Rep {repetitionCount}/3
          </span>
        </div>
      </div>

      {/* Tactical / Rule Test Positions & Custom FEN */}
      <div className="space-y-2">
        <div className="text-xs font-medium text-slate-300">
          Position Presets & FEN Loader
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TACTICAL_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setFenError(null);
                onLoadFen(preset.fen);
              }}
              className="px-2.5 py-1 text-[11px] font-medium rounded bg-[#0d1117] border border-slate-800 text-slate-300 hover:text-white hover:border-emerald-500/50 transition-colors whitespace-nowrap cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleApplyFen} className="flex items-center gap-1.5">
          <label htmlFor="fen-input" className="sr-only">
            Load FEN string
          </label>
          <input
            id="fen-input"
            type="text"
            value={fenInput}
            onChange={(e) => {
              setFenInput(e.target.value);
              if (fenError) setFenError(null);
            }}
            placeholder="Paste FEN position..."
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono-num rounded bg-[#0d1117] border border-slate-800 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium rounded bg-slate-800 hover:bg-slate-700 text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Load
          </button>
        </form>
        {fenError && (
          <p className="text-[11px] text-rose-400" role="alert">
            {fenError}
          </p>
        )}
      </div>
    </div>
  );
};
