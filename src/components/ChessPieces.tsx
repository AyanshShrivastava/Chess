import React from 'react';
import {
  BB,
  BK,
  BN,
  BP,
  BQ,
  BR,
  WB,
  WK,
  WN,
  WP,
  WQ,
  WR,
} from '../engine/types';

interface ChessPieceProps {
  piece: number;
  className?: string;
}

export const ChessPieceSvg: React.FC<ChessPieceProps> = ({ piece, className = 'w-full h-full' }) => {
  const isWhite = (piece & 8) === 0;
  const pt = piece & 7;

  const fill = isWhite ? '#FAF8F4' : '#1E242D';
  const stroke = isWhite ? '#1B212A' : '#11151B';
  const detailStroke = isWhite ? '#1B212A' : '#CBD5E1';
  const accentFill = isWhite ? '#E5E0D5' : '#333D4B';

  switch (pt) {
    case 1: // Pawn
      return (
        <svg viewBox="0 0 45 45" className={className} aria-hidden="true">
          <path
            d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 38.5h20"
            stroke={detailStroke}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.45"
          />
        </svg>
      );

    case 2: // Knight
      return (
        <svg viewBox="0 0 45 45" className={className} aria-hidden="true">
          <g fill="none" fillRule="evenodd" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path
              d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18"
              fill={fill}
            />
            <path
              d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10"
              fill={fill}
            />
            <circle cx="15.5" cy="15.5" r="1.1" fill={detailStroke} stroke={detailStroke} />
            <path d="M 10,25.5 C 10.5,25 11.5,24.5 12,24" stroke={detailStroke} />
            <path d="M 24,11.5 C 30.5,13 35.5,20 35,36" stroke={detailStroke} strokeWidth="1.1" opacity="0.55" />
          </g>
        </svg>
      );

    case 3: // Bishop
      return (
        <svg viewBox="0 0 45 45" className={className} aria-hidden="true">
          <g fill="none" fillRule="evenodd" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path
              d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"
              fill={fill}
            />
            <path
              d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"
              fill={fill}
            />
            <circle cx="22.5" cy="8" r="2.5" fill={fill} />
            <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" stroke={detailStroke} strokeWidth="1.4" />
          </g>
        </svg>
      );

    case 4: // Rook
      return (
        <svg viewBox="0 0 45 45" className={className} aria-hidden="true">
          <g fill={fill} fillRule="evenodd" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
            <path d="M34 14l-3 3H14l-3-3" />
            <path d="M31 17v12.5H14V17" />
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
            <path d="M14 17h17M14 29.5h17M12 35.5h21" fill="none" stroke={detailStroke} strokeWidth="1.2" opacity="0.7" />
          </g>
        </svg>
      );

    case 5: // Queen
      return (
        <svg viewBox="0 0 45 45" className={className} aria-hidden="true">
          <g fill={fill} fillRule="evenodd" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="6" cy="12" r="2.6" />
            <circle cx="14" cy="9" r="2.6" />
            <circle cx="22.5" cy="8" r="2.6" />
            <circle cx="31" cy="9" r="2.6" />
            <circle cx="39" cy="12" r="2.6" />
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-13.5V25L7 14l2 12z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
            <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke={detailStroke} strokeWidth="1.3" opacity="0.75" />
          </g>
        </svg>
      );

    case 6: // King
      return (
        <svg viewBox="0 0 45 45" className={className} aria-hidden="true">
          <g fill="none" fillRule="evenodd" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22.5 11.63V6M20 8h5" stroke={stroke} strokeWidth="2" />
            <path
              d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"
              fill={fill}
            />
            <path
              d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
              fill={fill}
            />
            <path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" stroke={detailStroke} strokeWidth="1.3" opacity="0.75" />
            <rect x="14" y="38.5" width="17" height="1.5" rx="0.75" fill={accentFill} stroke="none" opacity="0.5" />
          </g>
        </svg>
      );

    default:
      return null;
  }
};

export const PIECE_LABEL_MAP: Record<number, string> = {
  [WP]: 'White Pawn',
  [WN]: 'White Knight',
  [WB]: 'White Bishop',
  [WR]: 'White Rook',
  [WQ]: 'White Queen',
  [WK]: 'White King',
  [BP]: 'Black Pawn',
  [BN]: 'Black Knight',
  [BB]: 'Black Bishop',
  [BR]: 'Black Rook',
  [BQ]: 'Black Queen',
  [BK]: 'Black King',
};
