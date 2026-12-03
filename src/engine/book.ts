import { ChessBoard } from './chess';

interface BookEntry {
  uci: string;
  weight: number;
}

// Keyed by first 3 FEN fields: "<placement> <side> <castling>"
const OPENING_BOOK: Record<string, BookEntry[]> = {
  // Initial position
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq': [
    { uci: 'e2e4', weight: 45 },
    { uci: 'd2d4', weight: 38 },
    { uci: 'c2c4', weight: 10 },
    { uci: 'g1f3', weight: 7 },
  ],
  // After 1. e4
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq': [
    { uci: 'c7c5', weight: 40 }, // Sicilian
    { uci: 'e7e5', weight: 32 }, // Open Game
    { uci: 'e7e6', weight: 14 }, // French
    { uci: 'c7c6', weight: 14 }, // Caro-Kann
  ],
  // After 1. d4
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq': [
    { uci: 'g8f6', weight: 46 }, // Indian Defenses
    { uci: 'd7d5', weight: 40 }, // QGD / Slav
    { uci: 'e7e6', weight: 14 },
  ],
  // After 1. c4
  'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq': [
    { uci: 'e7e5', weight: 40 },
    { uci: 'g8f6', weight: 35 },
    { uci: 'c7c5', weight: 25 },
  ],
  // After 1. Nf3
  'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq': [
    { uci: 'd7d5', weight: 45 },
    { uci: 'g8f6', weight: 40 },
    { uci: 'c7c5', weight: 15 },
  ],
  // 1. e4 c5
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': [
    { uci: 'g1f3', weight: 80 },
    { uci: 'b1c3', weight: 12 },
    { uci: 'c2c3', weight: 8 },
  ],
  // 1. e4 c5 2. Nf3
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': [
    { uci: 'd7d6', weight: 45 },
    { uci: 'b8c6', weight: 35 },
    { uci: 'e7e6', weight: 20 },
  ],
  // 1. e4 c5 2. Nf3 d6
  'rnbqkbnr/pp2pppp/3p4/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': [
    { uci: 'd2d4', weight: 85 },
    { uci: 'f1b5', weight: 15 },
  ],
  // 1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4
  'rnbqkbnr/pp2pppp/3p4/8/3NP3/8/PPP2PPP/RNBQKB1R b KQkq': [
    { uci: 'g8f6', weight: 90 },
    { uci: 'a7a6', weight: 10 },
  ],
  // 1. e4 e5
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': [
    { uci: 'g1f3', weight: 85 },
    { uci: 'f1c4', weight: 15 },
  ],
  // 1. e4 e5 2. Nf3
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': [
    { uci: 'b8c6', weight: 80 },
    { uci: 'g8f6', weight: 20 },
  ],
  // 1. e4 e5 2. Nf3 Nc6
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': [
    { uci: 'f1b5', weight: 55 }, // Ruy Lopez
    { uci: 'f1c4', weight: 35 }, // Italian
    { uci: 'd2d4', weight: 10 }, // Scotch
  ],
  // Ruy Lopez 3. Bb5
  'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq': [
    { uci: 'a7a6', weight: 75 },
    { uci: 'g8f6', weight: 25 },
  ],
  // Italian 3. Bc4
  'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq': [
    { uci: 'f8c5', weight: 55 },
    { uci: 'g8f6', weight: 45 },
  ],
  // 1. e4 e6
  'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': [
    { uci: 'd2d4', weight: 90 },
    { uci: 'd2d3', weight: 10 },
  ],
  // 1. e4 e6 2. d4 d5
  'rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq': [
    { uci: 'b1c3', weight: 45 },
    { uci: 'b1d2', weight: 35 },
    { uci: 'e4e5', weight: 20 },
  ],
  // 1. e4 c6
  'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': [
    { uci: 'd2d4', weight: 85 },
    { uci: 'b1c3', weight: 15 },
  ],
  // 1. e4 c6 2. d4 d5
  'rnbqkbnr/pp2pppp/2p5/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq': [
    { uci: 'b1c3', weight: 45 },
    { uci: 'e4e5', weight: 35 },
    { uci: 'e4d5', weight: 20 },
  ],
  // 1. d4 d5
  'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': [
    { uci: 'c2c4', weight: 78 }, // Queen's Gambit
    { uci: 'g1f3', weight: 14 },
    { uci: 'c1f4', weight: 8 },  // London
  ],
  // 1. d4 d5 2. c4
  'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': [
    { uci: 'e7e6', weight: 50 }, // QGD
    { uci: 'c7c6', weight: 40 }, // Slav
    { uci: 'd5c4', weight: 10 }, // QGA
  ],
  // 1. d4 Nf6
  'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': [
    { uci: 'c2c4', weight: 80 },
    { uci: 'g1f3', weight: 15 },
    { uci: 'c1f4', weight: 5 },
  ],
  // 1. d4 Nf6 2. c4
  'rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': [
    { uci: 'e7e6', weight: 50 },
    { uci: 'g7g6', weight: 40 },
    { uci: 'c7c5', weight: 10 },
  ],
  // 1. d4 Nf6 2. c4 e6
  'rnbqkb1r/pppp1ppp/4pn2/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq': [
    { uci: 'b1c3', weight: 55 },
    { uci: 'g1f3', weight: 45 },
  ],
  // 1. d4 Nf6 2. c4 g6
  'rnbqkb1r/pppppp1p/5np1/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq': [
    { uci: 'b1c3', weight: 80 },
    { uci: 'g1f3', weight: 20 },
  ],
};

export function probeBookMove(pos: ChessBoard): string | null {
  const parts = pos.toFen().split(' ');
  const key = `${parts[0]} ${parts[1]} ${parts[2]}`;
  const entries = OPENING_BOOK[key];
  if (!entries || entries.length === 0) return null;

  const legal = pos.generateLegalMoves();
  const validEntries = entries.filter((entry) =>
    legal.some((m) => pos.parseUciMove(entry.uci) !== null)
  );
  if (validEntries.length === 0) return null;

  const totalWeight = validEntries.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.random() * totalWeight;
  for (const e of validEntries) {
    r -= e.weight;
    if (r <= 0) return e.uci;
  }
  return validEntries[0].uci;
}
