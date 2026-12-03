import React, { useEffect } from 'react';
import {
  Color,
  DIFFICULTY_PRESETS,
  DifficultyId,
  GameOutcome,
  GameState,
  MatchMode,
  TIME_CONTROLS,
  TimeControlId,
  WHITE,
  BLACK,
} from '../engine/types';
import { formatEvalLabel } from './EvalBar';

interface GameModalsProps {
  gameState: GameState;
  playerSide: MatchMode;
  difficulty: DifficultyId;
  timeControl: TimeControlId;
  outcome: GameOutcome;
  totalPlies: number;
  finalScoreCp: number;
  finalMateIn: number | null;
  peakDepth: number;
  onChangeSide: (side: MatchMode) => void;
  onChangeDifficulty: (id: DifficultyId) => void;
  onChangeTimeControl: (id: TimeControlId) => void;
  onStartGame: () => void;
  onResume: () => void;
  onRestart: () => void;
  onBackToTitle: () => void;
  onReviewBoard: () => void;
}

function describeOutcome(outcome: GameOutcome): { title: string; detail: string } {
  switch (outcome.status) {
    case 'checkmate':
      return {
        title: outcome.winner === WHITE ? 'Checkmate · White Wins' : 'Checkmate · Black Wins',
        detail: 'King has no legal escape squares under check.',
      };
    case 'stalemate':
      return {
        title: 'Draw by Stalemate',
        detail: 'Side to move has zero legal moves and is not in check.',
      };
    case 'draw_repetition':
      return {
        title: 'Draw by Threefold Repetition',
        detail: 'The identical board position and move rights occurred three times.',
      };
    case 'draw_fifty_move':
      return {
        title: 'Draw by 50-Move Rule',
        detail: '100 half-moves elapsed without a pawn move or capture.',
      };
    case 'draw_insufficient':
      return {
        title: 'Draw by Insufficient Material',
        detail: 'Neither side has sufficient mating material under FIDE laws.',
      };
    case 'resigned':
      return {
        title: outcome.winner === WHITE ? 'White Wins by Resignation' : 'Black Wins by Resignation',
        detail: 'Opponent conceded the match.',
      };
    case 'timeout':
      return {
        title: outcome.winner === WHITE ? 'White Wins on Time' : 'Black Wins on Time',
        detail: 'Opponent flag fell before completing the move.',
      };
    default:
      return { title: 'Game Complete', detail: '' };
  }
}

export const GameModals: React.FC<GameModalsProps> = ({
  gameState,
  playerSide,
  difficulty,
  timeControl,
  outcome,
  totalPlies,
  finalScoreCp,
  finalMateIn,
  peakDepth,
  onChangeSide,
  onChangeDifficulty,
  onChangeTimeControl,
  onStartGame,
  onResume,
  onRestart,
  onBackToTitle,
  onReviewBoard,
}) => {
  // Enter / Space starts game from Title screen
  useEffect(() => {
    if (gameState !== 'title') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        e.preventDefault();
        onStartGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, onStartGame]);

  if (gameState === 'playing') return null;

  if (gameState === 'title') {
    const activePreset = DIFFICULTY_PRESETS.find((d) => d.id === difficulty)!;

    return (
      <div
        className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4 sm:p-6 bg-[#0a0e14]/92"
        role="dialog"
        aria-modal="true"
        aria-label="Stockfish 2.0 Match Setup"
      >
        <div className="w-full max-w-lg rounded-xl bg-[#141922] border border-slate-700/80 shadow-2xl p-6 sm:p-7 space-y-6">
          {/* Custom Inline SVG Crest & Display Title */}
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-lg bg-[#0d1117] border border-emerald-500/40 flex items-center justify-center shrink-0 text-emerald-400">
              <svg viewBox="0 0 32 32" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <path d="M8 26h16M10 22l1.5-10L16 15l4.5-3L22 22H10z" strokeLinejoin="round" />
                <circle cx="16" cy="7" r="2" fill="currentColor" />
              </svg>
            </div>
            <div>
              <h1 className="text-3xl font-display font-bold tracking-tight text-slate-50 leading-tight">
                Stockfish 19 NNUE
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                3500+ NNUE Alpha-Beta Search · Full FIDE Rules · Game Theory Lab
              </p>
            </div>
          </div>

          {/* Match Mode Selection */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">Match Mode</div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { val: WHITE as MatchMode, label: 'Play White' },
                { val: BLACK as MatchMode, label: 'Play Black' },
                { val: 'both' as MatchMode, label: '2P / Analysis' },
                { val: 'engine_vs_engine' as MatchMode, label: 'Engine vs Engine' },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  onClick={() => onChangeSide(opt.val)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    playerSide === opt.val
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : 'bg-[#0d1117] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Engine Strength */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Engine Strength</span>
              <span className="font-mono-num text-emerald-400">
                {playerSide === 'engine_vs_engine' ? '3500+ Elo vs 3500+ Elo' : activePreset.eloLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DIFFICULTY_PRESETS.map((preset) => {
                const lockedOut = playerSide === 'engine_vs_engine' && preset.id !== 'stockfish2';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={lockedOut}
                    onClick={() => onChangeDifficulty(preset.id)}
                    className={`py-2 px-2.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      difficulty === preset.id
                        ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-200'
                        : 'bg-[#0d1117] border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {preset.label === 'Stockfish NNUE' ? 'SF 19 NNUE' : preset.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-400">
              {playerSide === 'engine_vs_engine'
                ? 'Two independent Stockfish 19 NNUE (3500+ Elo) engines duel untimed move-by-move.'
                : activePreset.description}
            </p>
          </div>

          {/* Time Control */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">Clock</div>
            <div className="grid grid-cols-3 gap-2">
              {TIME_CONTROLS.map((tc) => {
                const lockedOut = playerSide === 'engine_vs_engine' && tc.id !== 'unlimited';
                return (
                  <button
                    key={tc.id}
                    type="button"
                    disabled={lockedOut}
                    onClick={() => onChangeTimeControl(tc.id)}
                    className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      timeControl === tc.id
                        ? 'bg-slate-800 border-slate-500 text-white'
                        : 'bg-[#0d1117] border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {tc.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            data-start="true"
            onClick={onStartGame}
            className="w-full py-3 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors shadow-lg cursor-pointer"
          >
            Play Now
          </button>
        </div>

        <p className="mt-5 text-xs text-slate-400 text-center">
          Click or Drag to Move · F Flip Board · H Hint · P Pause · R New Game
        </p>
      </div>
    );
  }

  if (gameState === 'paused') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0a0e14]/82"
        role="dialog"
        aria-modal="true"
        aria-label="Game Paused"
      >
        <div className="w-full max-w-sm rounded-xl bg-[#141922] border border-slate-700/80 shadow-2xl p-6 space-y-5">
          <div>
            <h2 className="text-2xl font-display font-bold text-slate-50">Match Paused</h2>
            <p className="text-xs text-slate-400 mt-1">
              Clocks and engine search are suspended.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-800 text-xs">
            <div>
              <span className="text-slate-400 block">Moves Played</span>
              <span className="text-base font-mono-num font-semibold text-slate-100">
                {Math.ceil(totalPlies / 2)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Current Eval</span>
              <span className="text-base font-mono-num font-semibold text-slate-100">
                {formatEvalLabel(finalScoreCp, finalMateIn)}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold cursor-pointer"
            >
              Resume Match
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onRestart}
                className="py-2 px-3 rounded-lg bg-[#0d1117] border border-slate-700 text-slate-200 hover:border-slate-500 text-xs font-medium cursor-pointer"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={onBackToTitle}
                className="py-2 px-3 rounded-lg bg-[#0d1117] border border-slate-700 text-slate-200 hover:border-slate-500 text-xs font-medium cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Game Over modal
  const info = describeOutcome(outcome);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0a0e14]/82"
      role="dialog"
      aria-modal="true"
      aria-label="Game Over"
    >
      <div className="w-full max-w-md rounded-xl bg-[#141922] border border-slate-700/80 shadow-2xl p-6 space-y-5">
        <div>
          <h2 className="text-2xl font-display font-bold text-slate-50">{info.title}</h2>
          <p className="text-xs text-slate-400 mt-1">{info.detail}</p>
        </div>

        <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-800 text-xs">
          <div>
            <span className="text-slate-400 block">Total Moves</span>
            <span className="text-base font-mono-num font-semibold text-slate-100">
              {Math.ceil(totalPlies / 2)}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Final Eval</span>
            <span className="text-base font-mono-num font-semibold text-slate-100">
              {formatEvalLabel(finalScoreCp, finalMateIn)}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Peak Depth</span>
            <span className="text-base font-mono-num font-semibold text-slate-100">
              {peakDepth > 0 ? `${peakDepth} ply` : 'Book'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold cursor-pointer"
          >
            Play Again
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onReviewBoard}
              className="py-2 px-3 rounded-lg bg-[#0d1117] border border-slate-700 text-slate-200 hover:border-slate-500 text-xs font-medium cursor-pointer"
            >
              Review Board
            </button>
            <button
              type="button"
              onClick={onBackToTitle}
              className="py-2 px-3 rounded-lg bg-[#0d1117] border border-slate-700 text-slate-200 hover:border-slate-500 text-xs font-medium cursor-pointer"
            >
              Main Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
