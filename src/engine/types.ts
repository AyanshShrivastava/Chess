export const WHITE = 0;
export const BLACK = 1;

export type Color = typeof WHITE | typeof BLACK;

export const EMPTY = 0;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export type PieceType =
  | typeof PAWN
  | typeof KNIGHT
  | typeof BISHOP
  | typeof ROOK
  | typeof QUEEN
  | typeof KING;

export type PromotionPieceType =
  | typeof KNIGHT
  | typeof BISHOP
  | typeof ROOK
  | typeof QUEEN;

export const WP = 1;
export const WN = 2;
export const WB = 3;
export const WR = 4;
export const WQ = 5;
export const WK = 6;

export const BP = 9;
export const BN = 10;
export const BB = 11;
export const BR = 12;
export const BQ = 13;
export const BK = 14;

export const WK_CASTLE = 1;
export const WQ_CASTLE = 2;
export const BK_CASTLE = 4;
export const BQ_CASTLE = 8;

export const START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export type MatchMode = Color | 'both' | 'engine_vs_engine';

export type GameOutcome =
  | { status: 'ongoing' }
  | { status: 'checkmate'; winner: Color }
  | { status: 'stalemate' }
  | { status: 'draw_repetition' }
  | { status: 'draw_fifty_move' }
  | { status: 'draw_insufficient' }
  | { status: 'resigned'; winner: Color }
  | { status: 'timeout'; winner: Color };

export interface MoveRecord {
  move: number;
  uci: string;
  san: string;
  from: number;
  to: number;
  piece: number;
  captured: number;
  promotion: number;
  isCheck: boolean;
  isCheckmate: boolean;
  fenBefore: string;
  fenAfter: string;
  evalCp?: number;
  mateIn?: number | null;
}

export interface EvalTermBreakdown {
  material: number;
  pst: number;
  mobility: number;
  pawnStructure: number;
  kingSafety: number;
  tempo: number;
  mopUp: number;
  phase: number; // 0 (endgame) to 24 (opening/middlegame)
  totalWhiteCp: number;
}

export interface CandidateMoveInfo {
  move: number;
  uci: string;
  san: string;
  scoreCp: number;
  mateIn: number | null;
  pvSan: string[];
  pvUci: string[];
}

export interface DepthTraceEntry {
  depth: number;
  bestUci: string;
  bestSan: string;
  scoreCp: number;
  mateIn: number | null;
}

export interface SearchTelemetry {
  depth: number;
  seldepth: number;
  scoreCp: number; // Always from White's perspective for UI display
  sideScoreCp: number; // From side-to-move perspective
  mateIn: number | null; // Positive = White mates in N, Negative = Black mates in N
  nodes: number;
  qNodes: number;
  nps: number;
  timeMs: number;
  hashfull: number; // Per-mille (0..1000)
  ttHits: number;
  ttCutoffs: number;
  betaCutoffs: number;
  nullMoveCutoffs: number;
  lmrReductions: number;
  futilityPrunes: number;
  bestMoveUci: string;
  bestMoveSan: string;
  pvSan: string[];
  pvUci: string[];
  candidates: CandidateMoveInfo[];
  depthTrace: DepthTraceEntry[];
  wdl: { win: number; draw: number; loss: number }; // White win / draw / Black win percentages (0-100)
  fromBook: boolean;
  isNnue: boolean;
  engineName: string;
  evalBreakdown: EvalTermBreakdown;
}

export type DifficultyId = 'club' | 'master' | 'grandmaster' | 'stockfish2';

export interface DifficultyPreset {
  id: DifficultyId;
  label: string;
  eloLabel: string;
  uciElo: number | null; // null = full unconstrained NNUE 3500+
  skillLevel: number;
  maxDepth: number;
  timeBudgetMs: number;
  useBook: boolean;
  description: string;
}

export const DIFFICULTY_PRESETS: DifficultyPreset[] = [
  {
    id: 'club',
    label: 'Club',
    eloLabel: '~1350 Elo',
    uciElo: 1350,
    skillLevel: 4,
    maxDepth: 10,
    timeBudgetMs: 450,
    useBook: true,
    description: 'Calibrated Stockfish UCI_Elo 1350 mode for casual club play.',
  },
  {
    id: 'master',
    label: 'Master',
    eloLabel: '~2100 Elo',
    uciElo: 2100,
    skillLevel: 12,
    maxDepth: 14,
    timeBudgetMs: 900,
    useBook: true,
    description: 'FIDE Master tactical precision with UCI_Elo 2100 strength.',
  },
  {
    id: 'grandmaster',
    label: 'Grandmaster',
    eloLabel: '~2850 Elo',
    uciElo: 2850,
    skillLevel: 18,
    maxDepth: 18,
    timeBudgetMs: 1400,
    useBook: true,
    description: 'Super-GM NNUE play calibrated at 2850 Elo with deep calculation.',
  },
  {
    id: 'stockfish2',
    label: 'Stockfish NNUE',
    eloLabel: '3500+ Elo',
    uciElo: null,
    skillLevel: 20,
    maxDepth: 24,
    timeBudgetMs: 2200,
    useBook: false,
    description: 'Unconstrained Stockfish 19 NNUE WebAssembly at full 3500+ Elo strength.',
  },
];

export type TimeControlId = 'unlimited' | 'rapid10' | 'blitz3';

export interface TimeControlPreset {
  id: TimeControlId;
  label: string;
  baseMs: number;
  incrementMs: number;
}

export const TIME_CONTROLS: TimeControlPreset[] = [
  { id: 'unlimited', label: 'Untimed', baseMs: 0, incrementMs: 0 },
  { id: 'rapid10', label: '10+0 Rapid', baseMs: 10 * 60 * 1000, incrementMs: 0 },
  { id: 'blitz3', label: '3+2 Blitz', baseMs: 3 * 60 * 1000, incrementMs: 2000 },
];

export type BoardThemeId = 'tournament' | 'walnut' | 'obsidian';

export interface BoardTheme {
  id: BoardThemeId;
  label: string;
  light: string;
  dark: string;
  coordLight: string;
  coordDark: string;
}

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: 'tournament',
    label: 'Tournament Sage',
    light: '#EDEED1',
    dark: '#6D8C54',
    coordLight: '#536E3F',
    coordDark: '#E3E6C1',
  },
  {
    id: 'walnut',
    label: 'Classic Walnut',
    light: '#EAD9BE',
    dark: '#9E734F',
    coordLight: '#7D5739',
    coordDark: '#F2E5CF',
  },
  {
    id: 'obsidian',
    label: 'Slate Studio',
    light: '#CBD5E1',
    dark: '#475569',
    coordLight: '#334155',
    coordDark: '#E2E8F0',
  },
];
