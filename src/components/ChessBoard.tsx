import React, { useEffect, useRef, useState } from 'react';
import {
  moveFrom,
  moveTo,
  promoPieceType,
  squareToAlgebraic,
} from '../engine/chess';
import {
  BISHOP,
  BoardTheme,
  Color,
  EMPTY,
  KING,
  KNIGHT,
  PromotionPieceType,
  QUEEN,
  ROOK,
  WHITE,
} from '../engine/types';
import { ChessPieceSvg, PIECE_LABEL_MAP } from './ChessPieces';

export interface BoardArrow {
  from: number;
  to: number;
  color: string;
}

interface ChessBoardProps {
  board: Uint8Array;
  turn: Color;
  inCheckKingSq: number;
  legalMoves: number[];
  lastMove: { from: number; to: number } | null;
  flipped: boolean;
  interactive: boolean;
  canMoveColor: Color | 'both' | 'none';
  theme: BoardTheme;
  arrows: BoardArrow[];
  onPlayMove: (from: number, to: number, promotion?: PromotionPieceType) => void;
}

function squareToBoardXY(sq: number, flipped: boolean): { col: number; row: number } {
  const rank = sq >> 3;
  const file = sq & 7;
  return {
    col: flipped ? 7 - file : file,
    row: flipped ? rank : 7 - rank,
  };
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  board,
  turn,
  inCheckKingSq,
  legalMoves,
  lastMove,
  flipped,
  interactive,
  canMoveColor,
  theme,
  arrows,
  onPlayMove,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const justSelectedOnDownRef = useRef(false);
  const [selectedSq, setSelectedSq] = useState<number | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: number;
    to: number;
    color: Color;
  } | null>(null);

  const [dragState, setDragState] = useState<{
    fromSq: number;
    piece: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
    active: boolean;
  } | null>(null);

  // Clear selection when board changes turn or becomes non-interactive
  useEffect(() => {
    setSelectedSq(null);
    setPendingPromotion(null);
    setDragState(null);
    justSelectedOnDownRef.current = false;
  }, [turn, interactive, board]);

  const canSelectPiece = (piece: number): boolean => {
    if (!interactive || piece === EMPTY) return false;
    const pColor = ((piece >> 3) & 1) as Color;
    if (pColor !== turn) return false;
    if (canMoveColor === 'none') return false;
    if (canMoveColor === 'both') return true;
    return pColor === canMoveColor;
  };

  const legalTargetsForSelected = new Map<number, number[]>();
  if (selectedSq !== null) {
    for (const m of legalMoves) {
      if (moveFrom(m) === selectedSq) {
        const to = moveTo(m);
        const list = legalTargetsForSelected.get(to) ?? [];
        list.push(m);
        legalTargetsForSelected.set(to, list);
      }
    }
  }

  const attemptMove = (from: number, to: number) => {
    const matching = legalMoves.filter(
      (m) => moveFrom(m) === from && moveTo(m) === to
    );
    if (matching.length === 0) return false;

    // Check if promotion choices exist (multiple moves to same square)
    if (matching.length > 1) {
      const pColor = ((board[from] >> 3) & 1) as Color;
      setPendingPromotion({ from, to, color: pColor });
      return true;
    }

    const m = matching[0];
    const promo = ((m >> 12) & 8) !== 0 ? (promoPieceType(m) as PromotionPieceType) : undefined;
    setSelectedSq(null);
    onPlayMove(from, to, promo);
    return true;
  };

  // Pointer drag-and-drop listeners
  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      const isNowActive = dragState.active || dx * dx + dy * dy > 36;
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              x: e.clientX,
              y: e.clientY,
              active: isNowActive,
            }
          : null
      );
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (dragState.active && boardRef.current) {
        const rect = boardRef.current.getBoundingClientRect();
        if (
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom
        ) {
          const col = Math.floor(((e.clientX - rect.left) / rect.width) * 8);
          const row = Math.floor(((e.clientY - rect.top) / rect.height) * 8);
          const file = flipped ? 7 - col : col;
          const rank = flipped ? row : 7 - row;
          const targetSq = (rank << 3) | file;
          if (targetSq !== dragState.fromSq) {
            attemptMove(dragState.fromSq, targetSq);
          }
        }
      }
      setDragState(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [dragState, flipped, legalMoves]);

  const handleSquareClick = (sq: number) => {
    if (!interactive || pendingPromotion) return;

    if (justSelectedOnDownRef.current) {
      justSelectedOnDownRef.current = false;
      return;
    }

    if (selectedSq !== null) {
      if (selectedSq === sq) {
        setSelectedSq(null);
        return;
      }
      if (legalTargetsForSelected.has(sq)) {
        attemptMove(selectedSq, sq);
        return;
      }
    }

    const piece = board[sq];
    if (canSelectPiece(piece)) {
      setSelectedSq(sq);
    } else {
      setSelectedSq(null);
    }
  };

  const handlePointerDown = (e: React.PointerEvent, sq: number) => {
    if (!interactive || pendingPromotion || e.button !== 0) return;
    const piece = board[sq];
    if (canSelectPiece(piece)) {
      if (selectedSq !== sq) {
        justSelectedOnDownRef.current = true;
        setSelectedSq(sq);
      } else {
        justSelectedOnDownRef.current = false;
      }
      setDragState({
        fromSq: sq,
        piece,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
      });
    } else {
      justSelectedOnDownRef.current = false;
    }
  };

  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const promoChoices: { type: PromotionPieceType; label: string }[] = [
    { type: QUEEN, label: 'Queen' },
    { type: ROOK, label: 'Rook' },
    { type: BISHOP, label: 'Bishop' },
    { type: KNIGHT, label: 'Knight' },
  ];

  return (
    <div className="relative select-none w-full aspect-square max-w-[min(640px,74vh)]">
      <div
        ref={boardRef}
        data-testid="chessboard"
        className="relative w-full h-full grid grid-cols-8 grid-rows-8 rounded-lg overflow-hidden border border-slate-700/80 shadow-2xl touch-none"
      >
        {Array.from({ length: 64 }, (_, idx) => {
          const row = Math.floor(idx / 8);
          const col = idx % 8;
          const rank = flipped ? row : 7 - row;
          const file = flipped ? 7 - col : col;
          const sq = (rank << 3) | file;
          const alg = squareToAlgebraic(sq);
          const isLight = (rank + file) % 2 === 1;
          const piece = board[sq];

          const isSelected = selectedSq === sq;
          const isLastMove =
            lastMove !== null && (lastMove.from === sq || lastMove.to === sq);
          const isLegalTarget = legalTargetsForSelected.has(sq);
          const isKingInCheck =
            inCheckKingSq === sq && (piece & 7) === KING;
          const isBeingDragged = dragState?.active && dragState.fromSq === sq;

          const showRankCoord = col === 0;
          const showFileCoord = row === 7;
          const coordColor = isLight ? theme.coordLight : theme.coordDark;

          let bgOverlay: string | undefined;
          if (isSelected) {
            bgOverlay = 'rgba(245, 158, 11, 0.48)';
          } else if (isLastMove) {
            bgOverlay = 'rgba(16, 185, 129, 0.30)';
          }

          const pieceName = piece !== EMPTY ? PIECE_LABEL_MAP[piece] : 'Empty';
          const ariaLabel = `Square ${alg}, ${pieceName}${
            isLegalTarget ? ', legal move' : ''
          }`;

          return (
            <button
              key={alg}
              type="button"
              data-square={alg}
              data-legal={isLegalTarget ? 'true' : undefined}
              aria-label={ariaLabel}
              onClick={() => handleSquareClick(sq)}
              onPointerDown={(e) => handlePointerDown(e, sq)}
              style={{
                backgroundColor: isLight ? theme.light : theme.dark,
              }}
              className="relative w-full h-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400 cursor-pointer"
            >
              {bgOverlay && (
                <span
                  className="absolute inset-0 pointer-events-none"
                  style={{ backgroundColor: bgOverlay }}
                />
              )}

              {isKingInCheck && (
                <span
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(239,68,68,0.88) 0%, rgba(220,38,38,0.45) 55%, transparent 78%)',
                  }}
                />
              )}

              {showRankCoord && (
                <span
                  style={{ color: coordColor }}
                  className="absolute top-0.5 left-1 text-[10px] sm:text-[11px] font-mono-num font-bold leading-none pointer-events-none"
                >
                  {rank + 1}
                </span>
              )}

              {showFileCoord && (
                <span
                  style={{ color: coordColor }}
                  className="absolute bottom-0.5 right-1 text-[10px] sm:text-[11px] font-mono-num font-bold leading-none pointer-events-none"
                >
                  {files[file]}
                </span>
              )}

              {piece !== EMPTY && !isBeingDragged && (
                <span className="relative z-10 w-[84%] h-[84%] transition-transform duration-100 pointer-events-none">
                  <ChessPieceSvg piece={piece} />
                </span>
              )}

              {isLegalTarget && piece === EMPTY && (
                <span className="relative z-20 w-[28%] h-[28%] rounded-full bg-slate-950/30 pointer-events-none" />
              )}

              {isLegalTarget && piece !== EMPTY && (
                <span className="absolute inset-[5%] z-20 rounded-full border-[4px] border-slate-950/35 pointer-events-none" />
              )}
            </button>
          );
        })}

        {/* SVG Best Move / Hint Arrows */}
        {arrows.length > 0 && (
          <svg
            viewBox="0 0 800 800"
            className="absolute inset-0 w-full h-full pointer-events-none z-30"
            aria-hidden="true"
          >
            <defs>
              {arrows.map((arrow, i) => (
                <marker
                  key={`head-${i}`}
                  id={`arrowhead-${i}`}
                  markerWidth="4"
                  markerHeight="4"
                  refX="2.4"
                  refY="2"
                  orient="auto"
                >
                  <polygon points="0 0, 3.6 2, 0 4" fill={arrow.color} />
                </marker>
              ))}
            </defs>
            {arrows.map((arrow, i) => {
              const p1 = squareToBoardXY(arrow.from, flipped);
              const p2 = squareToBoardXY(arrow.to, flipped);
              const x1 = p1.col * 100 + 50;
              const y1 = p1.row * 100 + 50;
              const x2 = p2.col * 100 + 50;
              const y2 = p2.row * 100 + 50;
              const dx = x2 - x1;
              const dy = y2 - y1;
              const len = Math.hypot(dx, dy) || 1;
              const shorten = 18;
              const tx = x2 - (dx / len) * shorten;
              const ty = y2 - (dy / len) * shorten;
              return (
                <line
                  key={`arrow-${i}`}
                  x1={x1}
                  y1={y1}
                  x2={tx}
                  y2={ty}
                  stroke={arrow.color}
                  strokeWidth="15"
                  strokeLinecap="round"
                  opacity="0.82"
                  markerEnd={`url(#arrowhead-${i})`}
                />
              );
            })}
          </svg>
        )}

        {/* Pawn Promotion Picker Overlay */}
        {pendingPromotion && (
          <div
            className="absolute inset-0 z-40 bg-slate-950/65 flex items-center justify-center p-4"
            role="dialog"
            aria-label="Choose promotion piece"
          >
            <div className="bg-[#161b22] border border-slate-700 rounded-xl p-4 shadow-2xl max-w-xs w-full">
              <div className="text-sm font-semibold text-slate-100 mb-3 text-center">
                Promote Pawn
              </div>
              <div className="grid grid-cols-4 gap-2">
                {promoChoices.map((choice) => {
                  const p =
                    ((pendingPromotion.color === WHITE ? 0 : 8) | choice.type);
                  return (
                    <button
                      key={choice.type}
                      type="button"
                      onClick={() => {
                        const { from, to } = pendingPromotion;
                        setPendingPromotion(null);
                        setSelectedSq(null);
                        onPlayMove(from, to, choice.type);
                      }}
                      className="flex flex-col items-center gap-1 p-2 rounded-lg bg-[#0d1117] hover:bg-emerald-950/50 border border-slate-700 hover:border-emerald-500/60 transition-colors cursor-pointer"
                      aria-label={`Promote to ${choice.label}`}
                    >
                      <span className="w-10 h-10">
                        <ChessPieceSvg piece={p} />
                      </span>
                      <span className="text-[11px] font-medium text-slate-300">
                        {choice.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setPendingPromotion(null)}
                className="mt-3 w-full py-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 border border-slate-800 rounded-md cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Floating Dragged Piece */}
      {dragState?.active && (
        <div
          className="fixed pointer-events-none z-50 w-16 h-16 -translate-x-1/2 -translate-y-1/2 drop-shadow-xl"
          style={{ left: dragState.x, top: dragState.y }}
        >
          <ChessPieceSvg piece={dragState.piece} />
        </div>
      )}
    </div>
  );
};
