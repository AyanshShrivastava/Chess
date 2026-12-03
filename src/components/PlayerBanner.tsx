import React from 'react';
import { Color, WHITE } from '../engine/types';
import { ChessPieceSvg } from './ChessPieces';

interface PlayerBannerProps {
  name: string;
  subtitle: string;
  color: Color;
  isTurn: boolean;
  isEngine: boolean;
  isThinking: boolean;
  thinkingDepth?: number;
  capturedPieces: number[];
  materialAdvantage: number;
  clockMs: number | null;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const PlayerBanner: React.FC<PlayerBannerProps> = ({
  name,
  subtitle,
  color,
  isTurn,
  isEngine,
  isThinking,
  thinkingDepth,
  capturedPieces,
  materialAdvantage,
  clockMs,
}) => {
  return (
    <div
      className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg border transition-colors ${
        isTurn
          ? 'bg-[#161c24] border-emerald-500/45'
          : 'bg-[#12161d] border-slate-800/80'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 border ${
            color === WHITE
              ? 'bg-[#f4f1ea] text-slate-900 border-slate-300'
              : 'bg-[#1f2630] text-slate-100 border-slate-700'
          }`}
        >
          {isEngine ? (
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M5 19h14M7 16l1-7 4 3 4-3 1 7H7z" strokeLinejoin="round" />
              <circle cx="12" cy="5" r="1.5" fill="currentColor" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5.5 19.5c1.5-3.5 11.5-3.5 13 0" strokeLinecap="round" />
            </svg>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-100 truncate">
              {name}
            </span>
            <span className="text-xs text-slate-400 truncate hidden sm:inline">
              · {subtitle}
            </span>
          </div>

          <div className="flex items-center gap-2 min-h-[18px]">
            {isThinking ? (
              <span className="text-xs font-mono-num text-emerald-400">
                Calculating{thinkingDepth ? ` depth ${thinkingDepth}` : '...'}
              </span>
            ) : (
              <div className="flex items-center gap-0.5">
                {capturedPieces.map((p, idx) => (
                  <span key={`${p}-${idx}`} className="w-3.5 h-3.5 inline-block -ml-0.5 first:ml-0">
                    <ChessPieceSvg piece={p} />
                  </span>
                ))}
                {materialAdvantage > 0 && (
                  <span className="text-xs font-mono-num text-slate-300 ml-1">
                    +{materialAdvantage}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span
          className={`text-xs font-medium whitespace-nowrap ${
            isTurn ? 'text-emerald-400' : 'text-slate-500'
          }`}
        >
          {isTurn ? (color === WHITE ? 'White to move' : 'Black to move') : 'Waiting'}
        </span>

        {clockMs !== null && (
          <div
            className={`px-2.5 py-1 rounded font-mono-num text-sm font-semibold border ${
              isTurn
                ? clockMs < 20000
                  ? 'bg-rose-950/60 border-rose-500/50 text-rose-200'
                  : 'bg-[#0d1117] border-emerald-500/40 text-slate-100'
                : 'bg-[#0d1117] border-slate-800 text-slate-400'
            }`}
          >
            {formatClock(clockMs)}
          </div>
        )}
      </div>
    </div>
  );
};
