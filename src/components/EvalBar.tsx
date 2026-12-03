import React from 'react';

interface EvalBarProps {
  scoreCp: number;
  mateIn: number | null;
  flipped: boolean;
}

export function formatEvalLabel(scoreCp: number, mateIn: number | null): string {
  if (mateIn !== null) {
    return mateIn > 0 ? `#${mateIn}` : `-#${Math.abs(mateIn)}`;
  }
  const pawns = scoreCp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export const EvalBar: React.FC<EvalBarProps> = ({ scoreCp, mateIn, flipped }) => {
  // Logistic conversion from centipawns to White bar percentage (5%..95%)
  let whitePct = 50;
  if (mateIn !== null) {
    whitePct = mateIn > 0 ? 100 : 0;
  } else {
    const winFactor = 2 / (1 + Math.exp(-0.0038 * scoreCp)) - 1;
    whitePct = Math.max(4, Math.min(96, 50 + 46 * winFactor));
  }

  const label = formatEvalLabel(scoreCp, mateIn);
  const whiteAdv = mateIn !== null ? mateIn > 0 : scoreCp >= 0;

  // When not flipped: White is at the bottom, Black at top.
  // When flipped: White is at the top, Black at bottom.
  const whiteFillStyle: React.CSSProperties = flipped
    ? { top: 0, height: `${whitePct}%` }
    : { bottom: 0, height: `${whitePct}%` };

  const labelOnTop = flipped ? whiteAdv : !whiteAdv;

  return (
    <div
      className="relative flex flex-col justify-between w-8 sm:w-9 h-full rounded-md overflow-hidden border border-slate-700/70 bg-[#1a2029] select-none shrink-0"
      aria-label={`Position evaluation: ${label}`}
      data-testid="eval-bar"
    >
      <div
        className="absolute left-0 right-0 bg-[#f0ede6] transition-all duration-300 ease-out"
        style={whiteFillStyle}
      />
      <div className="absolute inset-x-0 top-1/2 h-px bg-amber-500/45 pointer-events-none" />
      <span
        className={`relative z-10 text-[10px] font-mono-num font-semibold text-center leading-none py-1.5 ${
          labelOnTop
            ? flipped
              ? 'text-slate-900'
              : 'text-slate-200'
            : 'opacity-0'
        }`}
      >
        {label}
      </span>
      <span
        className={`relative z-10 text-[10px] font-mono-num font-semibold text-center leading-none py-1.5 ${
          !labelOnTop
            ? flipped
              ? 'text-slate-200'
              : 'text-slate-900'
            : 'opacity-0'
        }`}
      >
        {label}
      </span>
    </div>
  );
};
