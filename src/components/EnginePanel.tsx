import React from 'react';
import { EvalTermBreakdown, SearchTelemetry } from '../engine/types';
import { formatEvalLabel } from './EvalBar';

interface EnginePanelProps {
  telemetry: SearchTelemetry | null;
  staticBreakdown: EvalTermBreakdown;
  isThinking: boolean;
  showBestArrow: boolean;
  onToggleBestArrow: () => void;
  onAnalyzeNow: () => void;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toString();
}

function buildDecisionRationale(telemetry: SearchTelemetry): string {
  const c1 = telemetry.candidates[0];
  const c2 = telemetry.candidates[1];
  if (!c1) {
    return `${telemetry.bestMoveSan} is the highest-ranked legal move at depth ${telemetry.depth}.`;
  }

  if (c1.mateIn !== null) {
    const side = c1.mateIn > 0 ? 'White' : 'Black';
    return `${c1.san} forces checkmate in ${Math.abs(c1.mateIn)} for ${side}, strictly dominating all non-mating continuations.`;
  }

  if (c2) {
    if (c2.mateIn !== null) {
      return `${c1.san} holds ${formatEvalLabel(c1.scoreCp, c1.mateIn)} while runner-up ${c2.san} walks into forced mate (${formatEvalLabel(c2.scoreCp, c2.mateIn)}).`;
    }
    const gapCp = Math.abs(c1.scoreCp - c2.scoreCp);
    const gapPawns = (gapCp / 100).toFixed(2);
    if (gapCp >= 150) {
      return `${c1.san} (${formatEvalLabel(c1.scoreCp, c1.mateIn)}) leads runner-up ${c2.san} (${formatEvalLabel(c2.scoreCp, c2.mateIn)}) by ${gapPawns} pawns, triggering early α-β pruning on inferior branches.`;
    }
    if (gapCp >= 35) {
      return `${c1.san} (${formatEvalLabel(c1.scoreCp, c1.mateIn)}) edges out ${c2.san} (${formatEvalLabel(c2.scoreCp, c2.mateIn)}) by ${gapPawns} pawns under ${telemetry.isNnue ? 'NNUE' : 'minimax'} lookahead.`;
    }
    return `${c1.san} and ${c2.san} sit within ${gapPawns} pawns; Stockfish commits to ${c1.san} as the highest-payoff pure strategy.`;
  }

  return `${c1.san} evaluates at ${formatEvalLabel(c1.scoreCp, c1.mateIn)} across ${telemetry.depth} plies of search.`;
}

export const EnginePanel: React.FC<EnginePanelProps> = ({
  telemetry,
  staticBreakdown,
  isThinking,
  showBestArrow,
  onToggleBestArrow,
  onAnalyzeNow,
}) => {
  const evalLabel = telemetry
    ? formatEvalLabel(telemetry.scoreCp, telemetry.mateIn)
    : formatEvalLabel(staticBreakdown.totalWhiteCp, null);

  const wdl = telemetry?.wdl ?? { win: 34, draw: 32, loss: 34 };
  const breakdown = telemetry?.evalBreakdown ?? staticBreakdown;

  const evalTerms: { label: string; cp: number }[] = [
    { label: 'Material', cp: breakdown.material },
    { label: 'Piece-Square (PST)', cp: breakdown.pst },
    { label: 'Piece Mobility', cp: breakdown.mobility },
    { label: 'Pawn Structure', cp: breakdown.pawnStructure },
    { label: 'King Safety', cp: breakdown.kingSafety },
    { label: 'Endgame Mop-Up', cp: breakdown.mopUp },
  ];

  const phasePct = Math.round((breakdown.phase / 24) * 100);

  // Sample up to 6 milestone depths from iterative deepening trace
  const trace = telemetry?.depthTrace ?? [];
  const sampledTrace =
    trace.length <= 6
      ? trace
      : trace.filter(
          (entry, idx) =>
            idx === 0 ||
            idx === trace.length - 1 ||
            entry.bestUci !== trace[idx - 1]?.bestUci ||
            idx % Math.ceil(trace.length / 5) === 0
        ).slice(-6);

  const mindSwitchCount = trace.reduce(
    (acc, cur, idx) => (idx > 0 && cur.bestUci !== trace[idx - 1].bestUci ? acc + 1 : acc),
    0
  );

  return (
    <div className="flex flex-col gap-2.5 h-full overflow-y-auto custom-scrollbar pr-0.5">
      {/* Header Evaluation Readout */}
      <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-800/80">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5">
            <span
              className="text-2xl font-mono-num font-bold text-slate-100"
              data-testid="engine-eval-readout"
            >
              {evalLabel}
            </span>
            <span className="text-xs text-slate-400 truncate" data-testid="engine-mode-label">
              {telemetry?.fromBook
                ? 'Grandmaster Opening Book'
                : telemetry
                ? `${telemetry.isNnue ? 'NNUE' : 'Heuristic'} · Depth ${telemetry.depth}/${telemetry.seldepth}`
                : 'Static Heuristic'}
            </span>
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {telemetry?.mateIn !== null && telemetry?.mateIn !== undefined
              ? telemetry.mateIn > 0
                ? `White has forced mate in ${telemetry.mateIn}`
                : `Black has forced mate in ${Math.abs(telemetry.mateIn)}`
              : Math.abs((telemetry?.scoreCp ?? breakdown.totalWhiteCp) / 100) < 0.25
              ? 'Balanced position · Drawish equilibrium'
              : (telemetry?.scoreCp ?? breakdown.totalWhiteCp) > 0
              ? 'White holds positional advantage'
              : 'Black holds positional advantage'}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleBestArrow}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
              showBestArrow
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                : 'bg-[#0d1117] border-slate-800 text-slate-300 hover:border-slate-600'
            }`}
          >
            {showBestArrow ? 'Arrow On' : 'Arrow Off'}
          </button>
          <button
            type="button"
            onClick={onAnalyzeNow}
            disabled={isThinking}
            className="px-2.5 py-1 text-xs font-medium rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white whitespace-nowrap cursor-pointer"
          >
            {isThinking ? 'Searching...' : 'Deep Search'}
          </button>
        </div>
      </div>

      {/* Win / Draw / Loss Probability Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300 font-medium">
            {telemetry?.isNnue ? 'Stockfish NNUE WDL Model' : 'WDL Probability Model'}
          </span>
          <span className="font-mono-num text-slate-400">
            White {wdl.win}% · Draw {wdl.draw}% · Black {wdl.loss}%
          </span>
        </div>
        <div className="h-2 w-full rounded-sm overflow-hidden flex border border-slate-800">
          <div
            className="bg-[#f0ede6] transition-all duration-300"
            style={{ width: `${wdl.win}%` }}
          />
          <div
            className="bg-slate-500 transition-all duration-300"
            style={{ width: `${wdl.draw}%` }}
          />
          <div
            className="bg-[#1b222c] transition-all duration-300"
            style={{ width: `${wdl.loss}%` }}
          />
        </div>
      </div>

      {/* Search Telemetry Grid */}
      {telemetry && (
        <div className="grid grid-cols-3 gap-x-2 gap-y-1.5 py-1.5 border-y border-slate-800/80 text-xs">
          <div>
            <div className="text-slate-500 text-[11px]">Nodes</div>
            <div className="font-mono-num text-slate-200 font-semibold">
              {formatCompact(telemetry.nodes)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 text-[11px]">Speed</div>
            <div className="font-mono-num text-slate-200 font-semibold">
              {formatCompact(telemetry.nps)} nps
            </div>
          </div>
          <div>
            <div className="text-slate-500 text-[11px]">Time</div>
            <div className="font-mono-num text-slate-200 font-semibold">
              {telemetry.timeMs} ms
            </div>
          </div>
          {telemetry.isNnue ? (
            <>
              <div>
                <div className="text-slate-500 text-[11px]">Depth / Sel</div>
                <div className="font-mono-num text-slate-200">
                  {telemetry.depth} / {telemetry.seldepth} ply
                </div>
              </div>
              <div>
                <div className="text-slate-500 text-[11px]">TT Hashfull</div>
                <div className="font-mono-num text-slate-200">
                  {(telemetry.hashfull / 10).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-500 text-[11px]">Engine Core</div>
                <div className="font-mono-num text-emerald-400 truncate">
                  SF19 WASM
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="text-slate-500 text-[11px]">α-β Cutoffs</div>
                <div className="font-mono-num text-slate-200">
                  {formatCompact(telemetry.betaCutoffs)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 text-[11px]">Null / LMR</div>
                <div className="font-mono-num text-slate-200">
                  {formatCompact(telemetry.nullMoveCutoffs)} / {formatCompact(telemetry.lmrReductions)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 text-[11px]">TT Hits</div>
                <div className="font-mono-num text-slate-200">
                  {formatCompact(telemetry.ttHits)} ({formatCompact(telemetry.ttCutoffs)} cut)
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Move Decision Rationale & Iterative Deepening Trace */}
      {telemetry && telemetry.candidates.length > 0 && (
        <div
          className="p-2 rounded-lg bg-[#0d1117] border border-slate-800/90 space-y-1.5 text-xs"
          data-testid="move-decision-rationale"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-slate-200">Move Decision Reasoning</span>
            {trace.length > 1 && (
              <span className="font-mono-num text-[11px] text-slate-400 whitespace-nowrap">
                {mindSwitchCount > 0
                  ? `${mindSwitchCount} PV switch${mindSwitchCount > 1 ? 'es' : ''}`
                  : `Unanimous d${trace[0].depth}→d${trace[trace.length - 1].depth}`}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-300 leading-snug">
            {buildDecisionRationale(telemetry)}
          </p>

          {sampledTrace.length > 0 && (
            <div className="grid grid-cols-3 gap-1 pt-0.5">
              {sampledTrace.map((step, i) => {
                const switched = i > 0 && step.bestUci !== sampledTrace[i - 1].bestUci;
                return (
                  <div
                    key={step.depth}
                    className={`px-1.5 py-0.5 rounded border text-[11px] font-mono-num flex items-center justify-between gap-1 ${
                      switched
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                        : 'bg-[#141922] border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="text-slate-500">d{step.depth}</span>
                    <span className="font-semibold truncate">{step.bestSan}</span>
                    <span className="text-slate-400">
                      {formatEvalLabel(step.scoreCp, step.mateIn)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Top Candidate Variations (Multi-PV) */}
      <div className="space-y-1">
        <div className="text-xs font-medium text-slate-300">
          Principal Variation &amp; Top Candidate Lines
        </div>
        {telemetry && telemetry.candidates.length > 0 ? (
          <div className="space-y-1">
            {telemetry.candidates.map((cand, idx) => (
              <div
                key={`${cand.uci}-${idx}`}
                className={`px-2 py-1.5 rounded border text-xs ${
                  idx === 0
                    ? 'bg-[#0d1117] border-emerald-500/35'
                    : 'bg-[#0d1117]/70 border-slate-800/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num font-semibold text-slate-100">
                    {idx + 1}. {cand.san}
                  </span>
                  <span
                    className={`font-mono-num font-semibold ${
                      cand.scoreCp > 30
                        ? 'text-emerald-400'
                        : cand.scoreCp < -30
                        ? 'text-amber-400'
                        : 'text-slate-300'
                    }`}
                  >
                    {formatEvalLabel(cand.scoreCp, cand.mateIn)}
                  </span>
                </div>
                <div className="font-mono-num text-[11px] text-slate-400 truncate">
                  {cand.pvSan.join(' ')}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-2 rounded border border-slate-800/80 bg-[#0d1117] text-xs text-slate-500">
            Click Deep Search or play a move to inspect Stockfish Multi-PV continuations.
          </div>
        )}
      </div>

      {/* Tapered Static Evaluation Term Breakdown */}
      <div className="space-y-1.5 pt-0.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">
            Positional Feature Breakdown
          </span>
          <span className="font-mono-num text-[11px] text-slate-400">
            MG {phasePct}% · EG {100 - phasePct}%
          </span>
        </div>

        <div className="space-y-1">
          {evalTerms.map((term) => {
            const clamped = Math.max(-400, Math.min(400, term.cp));
            const pct = (Math.abs(clamped) / 400) * 50;
            const isPos = term.cp >= 0;
            return (
              <div key={term.label} className="grid grid-cols-[125px_1fr_54px] items-center gap-2 text-[11px]">
                <span className="text-slate-400 truncate">{term.label}</span>
                <div className="relative h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-600" />
                  <div
                    className={`absolute top-0 bottom-0 transition-all duration-200 ${
                      isPos ? 'bg-emerald-400 left-1/2' : 'bg-amber-400 right-1/2'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="font-mono-num text-right text-slate-300">
                  {term.cp > 0 ? `+${(term.cp / 100).toFixed(2)}` : (term.cp / 100).toFixed(2)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
