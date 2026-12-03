import React, { useState } from 'react';
import { SearchTelemetry } from '../engine/types';

interface GameTheoryPanelProps {
  telemetry: SearchTelemetry | null;
  legalMoveCount: number;
  isWhiteTurn: boolean;
}

export const GameTheoryPanel: React.FC<GameTheoryPanelProps> = ({
  telemetry,
  legalMoveCount,
  isWhiteTurn,
}) => {
  const [abEnabled, setAbEnabled] = useState(true);
  const [activeConcept, setActiveConcept] = useState<'minimax' | 'pruning' | 'eval'>('minimax');

  const totalNodes = telemetry?.nodes ?? 0;
  const prunedEvents =
    (telemetry?.betaCutoffs ?? 0) +
    (telemetry?.nullMoveCutoffs ?? 0) +
    (telemetry?.futilityPrunes ?? 0) +
    (telemetry?.ttCutoffs ?? 0);

  return (
    <div className="flex flex-col gap-2.5 h-full overflow-y-auto custom-scrollbar pr-0.5 text-xs leading-relaxed">
      {/* Live Position Game Theory Summary */}
      <div className="p-2.5 rounded-lg bg-[#0d1117] border border-slate-800/80 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-100">
            Live Position as an Extensive-Form Game
          </span>
          <span className="font-mono-num text-emerald-400 whitespace-nowrap shrink-0">
            {legalMoveCount} actions
          </span>
        </div>
        <p className="text-slate-400 text-[11px] leading-snug">
          Chess is a deterministic zero-sum game with ~10^120 nodes (Shannon&apos;s number). Stockfish 19 NNUE estimates centipawn &amp; WDL payoffs for {isWhiteTurn ? 'White' : 'Black'} and selects the single highest-payoff pure strategy rather than randomizing as in a mixed Nash equilibrium.
        </p>
        <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-800/80">
          <div>
            <span className="text-slate-500 block text-[11px]">Branching Factor</span>
            <span className="font-mono-num text-slate-200 font-semibold">
              {legalMoveCount} legal moves
            </span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">
              {telemetry?.isNnue ? 'NNUE Search Horizon' : 'Search Pruning Events'}
            </span>
            <span className="font-mono-num text-slate-200 font-semibold">
              {telemetry?.isNnue
                ? `d${telemetry.depth}/${telemetry.seldepth} · ${totalNodes.toLocaleString()} nodes`
                : `${prunedEvents.toLocaleString()} / ${totalNodes.toLocaleString()} nodes`}
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Alpha-Beta Pruning Visualizer */}
      <div className="p-2.5 rounded-lg bg-[#0d1117] border border-slate-800/80 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-100">
            Interactive Alpha-Beta Cutoff Demo
          </span>
          <button
            type="button"
            onClick={() => setAbEnabled((v) => !v)}
            className={`px-2.5 py-1 rounded font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              abEnabled
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-300'
            }`}
          >
            {abEnabled ? 'α-β Pruning: ON' : 'α-β Pruning: OFF'}
          </button>
        </div>

        <p className="text-slate-400 text-[11px] leading-snug">
          White (MAX) secured <span className="font-mono-num text-emerald-400">α = +1.4</span> on Branch A. In Branch B, Black (MIN) finds <span className="font-mono-num text-amber-400">β = +0.3</span>, making remaining siblings futile.
        </p>

        {/* Mini Extensive-Form Tree Diagram */}
        <svg viewBox="0 0 360 128" className="w-full h-auto" aria-label="Alpha-Beta Pruning Tree Diagram">
          {/* Root MAX node */}
          <line x1="180" y1="20" x2="90" y2="56" stroke="#10b981" strokeWidth="2" />
          <line x1="180" y1="20" x2="270" y2="56" stroke="#94a3b8" strokeWidth="1.5" />

          {/* Branch A children */}
          <line x1="90" y1="56" x2="50" y2="104" stroke="#10b981" strokeWidth="1.5" />
          <line x1="90" y1="56" x2="130" y2="104" stroke="#64748b" strokeWidth="1.2" />

          {/* Branch B children */}
          <line x1="270" y1="56" x2="230" y2="104" stroke="#f59e0b" strokeWidth="1.8" />
          <line
            x1="270"
            y1="56"
            x2="310"
            y2="104"
            stroke={abEnabled ? '#ef4444' : '#64748b'}
            strokeWidth="1.5"
            strokeDasharray={abEnabled ? '4 3' : undefined}
          />

          {/* Nodes */}
          <rect x="142" y="4" width="76" height="22" rx="4" fill="#161b22" stroke="#10b981" strokeWidth="1.5" />
          <text x="180" y="19" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontFamily="monospace">
            MAX (α=+1.4)
          </text>

          <rect x="52" y="46" width="76" height="20" rx="4" fill="#161b22" stroke="#10b981" />
          <text x="90" y="60" textAnchor="middle" fill="#a7f3d0" fontSize="10" fontFamily="monospace">
            MIN A (+1.4)
          </text>

          <rect x="232" y="46" width="76" height="20" rx="4" fill="#161b22" stroke="#f59e0b" />
          <text x="270" y="60" textAnchor="middle" fill="#fde68a" fontSize="10" fontFamily="monospace">
            MIN B (β≤+0.3)
          </text>

          {/* Leaves */}
          <circle cx="50" cy="108" r="13" fill="#161b22" stroke="#10b981" />
          <text x="50" y="112" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontFamily="monospace">+1.4</text>

          <circle cx="130" cy="108" r="13" fill="#161b22" stroke="#64748b" />
          <text x="130" y="112" textAnchor="middle" fill="#cbd5e1" fontSize="9.5" fontFamily="monospace">+2.1</text>

          <circle cx="230" cy="108" r="13" fill="#161b22" stroke="#f59e0b" />
          <text x="230" y="112" textAnchor="middle" fill="#fde68a" fontSize="9.5" fontFamily="monospace">+0.3</text>

          <circle
            cx="310"
            cy="108"
            r="13"
            fill="#161b22"
            stroke={abEnabled ? '#ef4444' : '#64748b'}
            opacity={abEnabled ? 0.55 : 1}
          />
          <text
            x="310"
            y="112"
            textAnchor="middle"
            fill={abEnabled ? '#fca5a5' : '#cbd5e1'}
            fontSize="8.5"
            fontFamily="monospace"
          >
            {abEnabled ? 'PRUNED' : '+4.8'}
          </text>
        </svg>

        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="truncate">
            {abEnabled
              ? 'Branch B4 skipped via β ≤ α cutoff'
              : 'All 4 leaves evaluated without cutoff'}
          </span>
          <span className="font-mono-num text-slate-300 whitespace-nowrap shrink-0">
            Leaves: {abEnabled ? '3 / 4' : '4 / 4'}
          </span>
        </div>
      </div>

      {/* Stockfish Architecture Tabs */}
      <div className="space-y-2">
        <div className="flex items-center gap-1 p-1 rounded-md bg-[#0d1117] border border-slate-800">
          {[
            { id: 'minimax', label: 'Search & Ordering' },
            { id: 'pruning', label: 'Forward Pruning' },
            { id: 'eval', label: 'NNUE & Hash TT' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveConcept(tab.id as 'minimax' | 'pruning' | 'eval')}
              className={`flex-1 py-1 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeConcept === tab.id
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeConcept === 'minimax' && (
          <div className="p-3 rounded-lg bg-[#0d1117] border border-slate-800/80 space-y-2 text-slate-300">
            <div>
              <strong className="text-slate-100">PVS + Iterative Deepening + Aspiration:</strong> Searches depth 1, 2, 3... with narrowing Aspiration Windows so shallower Principal Variations order deeper searches and detect move switches.
            </div>
            <div>
              <strong className="text-slate-100">Move Ordering Hierarchy:</strong> TT Hash Move → Winning Captures (MVV-LVA + Static Exchange Evaluation) → Promotions → Killers → Countermove → Capture &amp; Quiet History.
            </div>
          </div>
        )}

        {activeConcept === 'pruning' && (
          <div className="p-3 rounded-lg bg-[#0d1117] border border-slate-800/80 space-y-2 text-slate-300">
            <div>
              <strong className="text-slate-100">Null-Move Pruning &amp; LMP:</strong> Passes the turn at depth ≥ 3 to prove an immediate β cutoff, while Late Move Pruning (LMP) skips hopeless quiet tail moves when static eval isn&apos;t improving.
            </div>
            <div>
              <strong className="text-slate-100">LMR &amp; Quiescence Search:</strong> Quiet late moves search at logarithmically reduced depth; leaf nodes resolve forcing captures &amp; checks in Quiescence Search to defeat the horizon effect.
            </div>
          </div>
        )}

        {activeConcept === 'eval' && (
          <div className="p-3 rounded-lg bg-[#0d1117] border border-slate-800/80 space-y-2 text-slate-300">
            <div>
              <strong className="text-slate-100">Stockfish 19 NNUE Network:</strong> HalfKAv2_hm incremental neural evaluation (3500+ Elo) updates accumulator weights on every move/unmake, paired with a Tapered PeSTO feature breakdown.
            </div>
            <div>
              <strong className="text-slate-100">Transposition Table &amp; WDL:</strong> 48 MB Zobrist hash table caches bounds and ply-normalized mate scores across depths, while UCI_ShowWDL calibrates exact Win/Draw/Loss odds.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
