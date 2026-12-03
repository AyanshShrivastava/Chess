import test from 'node:test';
import assert from 'node:assert/strict';
import { ChessBoard } from './chess';
import { Stockfish2Engine } from './stockfish2';
import { BLACK, WHITE } from './types';
import { normalizeUciPerspective, parseInfoLine } from './uciClient';

test('Stockfish 2.0 finds immediate Mate in 1', () => {
  const engine = new Stockfish2Engine();
  const board = new ChessBoard('6k1/5ppp/8/8/8/8/4Q3/4R1K1 w - - 0 1');
  const res = engine.search(board, { maxDepth: 6, timeBudgetMs: 800, useBook: false });
  assert.ok(res.bestMoveUci === 'e2e8' || res.bestMoveUci === 'e1e8');
  assert.equal(res.mateIn, 1);
  assert.equal(res.isNnue, false);
  assert.ok(res.depthTrace.length >= 1);
});

test('Stockfish 2.0 finds forced Mate in 2 (Back-Rank sacrifice)', () => {
  const engine = new Stockfish2Engine();
  // 1. Qxd8+ Rxd8 2. Rxd8#
  const board = new ChessBoard('r2r2k1/5ppp/8/8/8/8/3Q1PPP/3R2K1 w - - 0 1');
  const res = engine.search(board, { maxDepth: 6, timeBudgetMs: 1200, useBook: false });
  assert.equal(res.bestMoveUci, 'd2d8');
  assert.equal(res.mateIn, 2);
});

test('Stockfish 2.0 SEE distinguishes winning vs losing captures', () => {
  const engine = new Stockfish2Engine();
  // Black pawn on d5 defended by pawn on e6; White queen on d1 can play Qxd5 (losing!)
  const board = new ChessBoard('4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1');
  const badCap = board.parseUciMove('d1d5');
  assert.ok(badCap !== null);
  assert.ok(engine.see(board, badCap) < 0, 'Queen taking defended pawn must have negative SEE');

  // Undefended rook on d5 -> positive SEE
  board.loadFen('4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1');
  const goodCap = board.parseUciMove('d1d5');
  assert.ok(goodCap !== null);
  assert.ok(engine.see(board, goodCap) > 0, 'Queen taking undefended rook must have positive SEE');
});

test('Stockfish 2.0 captures hanging Queen and computes valid WDL sum', () => {
  const engine = new Stockfish2Engine();
  const board = new ChessBoard('4k3/8/8/3q4/8/4N3/4R3/4K3 w - - 0 1');
  const res = engine.search(board, { maxDepth: 5, timeBudgetMs: 700, useBook: false });
  assert.equal(res.bestMoveUci, 'e3d5');
  assert.ok(res.scoreCp > 700);
  assert.equal(res.wdl.win + res.wdl.draw + res.wdl.loss, 100);
  assert.ok(res.wdl.win > 85);
});

test('Stockfish 2.0 avoids stalemate when ahead a Queen', () => {
  const engine = new Stockfish2Engine();
  const board = new ChessBoard('7k/8/5K2/6Q1/8/8/8/8 w - - 0 1');
  const res = engine.search(board, { maxDepth: 4, timeBudgetMs: 600, useBook: false });
  assert.notEqual(res.bestMoveUci, 'f6f7');
  assert.equal(res.mateIn, 1);
});

test('UCI parser and perspective normalizer handle White and Black POV', () => {
  const line =
    'info depth 16 seldepth 24 multipv 2 score cp 145 wdl 620 310 70 nodes 420500 nps 841000 hashfull 120 time 500 pv g1f3 d7d5 d2d4';
  const parsed = parseInfoLine(line);
  assert.equal(parsed.depth, 16);
  assert.equal(parsed.seldepth, 24);
  assert.equal(parsed.multipv, 2);
  assert.equal(parsed.scoreCp, 145);
  assert.equal(parsed.mateIn, null);
  assert.equal(parsed.bound, 'exact');
  assert.equal(parsed.hashfull, 120);
  assert.deepEqual(parsed.wdlRaw, [620, 310, 70]);
  assert.deepEqual(parsed.pv, ['g1f3', 'd7d5', 'd2d4']);

  // White to move: positive cp stays positive, WDL win = 62%
  const wNorm = normalizeUciPerspective(WHITE, parsed.scoreCp, parsed.mateIn, parsed.wdlRaw, 18);
  assert.equal(wNorm.whiteScoreCp, 145);
  assert.equal(wNorm.wdl.win, 62);
  assert.equal(wNorm.wdl.draw, 31);
  assert.equal(wNorm.wdl.loss, 7);

  // Black to move: +145cp from Black POV means -145cp for White, and White win = 7%, Black win = 62%
  const bNorm = normalizeUciPerspective(BLACK, parsed.scoreCp, parsed.mateIn, parsed.wdlRaw, 18);
  assert.equal(bNorm.whiteScoreCp, -145);
  assert.equal(bNorm.wdl.win, 7);
  assert.equal(bNorm.wdl.draw, 31);
  assert.equal(bNorm.wdl.loss, 62);

  // Black to move with forced mate in 3 -> White mateIn = -3
  const mateNorm = normalizeUciPerspective(BLACK, null, 3, [1000, 0, 0], 10);
  assert.equal(mateNorm.whiteMateIn, -3);
  assert.ok(mateNorm.whiteScoreCp < -9000);
});

