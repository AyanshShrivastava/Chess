import test from 'node:test';
import assert from 'node:assert/strict';
import { ChessBoard, moveToUci } from './chess';
import { BLACK, WHITE } from './types';

test('Perft: initial position depths 1-4 match FIDE exact counts', () => {
  const board = new ChessBoard();
  assert.equal(board.perft(1), 20);
  assert.equal(board.perft(2), 400);
  assert.equal(board.perft(3), 8902);
  assert.equal(board.perft(4), 197281);
});

test('Perft: Kiwipete (castling, en passant, promotions, pins) depths 1-3', () => {
  const board = new ChessBoard(
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
  );
  assert.equal(board.perft(1), 48);
  assert.equal(board.perft(2), 2039);
  assert.equal(board.perft(3), 97862);
});

test('Perft: Position 3 (horizontal ep pin edge case) depths 1-4', () => {
  const board = new ChessBoard('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  assert.equal(board.perft(1), 14);
  assert.equal(board.perft(2), 191);
  assert.equal(board.perft(3), 2812);
  assert.equal(board.perft(4), 43238);
});

test('Perft: Position 4 (promotions and castling rights) depths 1-3', () => {
  const board = new ChessBoard(
    'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1'
  );
  assert.equal(board.perft(1), 6);
  assert.equal(board.perft(2), 264);
  assert.equal(board.perft(3), 9467);
});

test('Castling blocked when passing through check or in check', () => {
  // f1 attacked by Black bishop on c4
  const board = new ChessBoard('4k3/8/8/8/2b5/8/8/R3K2R w KQ - 0 1');
  const ucis = board.generateLegalMoves().map(moveToUci);
  assert.equal(ucis.includes('e1g1'), false);
  assert.equal(ucis.includes('e1c1'), true);
});

test('En passant capture removes enemy pawn and updates FEN cleanly', () => {
  const board = new ChessBoard('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2');
  const ep = board.parseUciMove('e5d6');
  assert.ok(ep !== null);
  assert.equal(board.moveToSan(ep), 'exd6');
  assert.equal(board.makeMove(ep, true), true);
  assert.equal(board.toFen(), 'rnbqkbnr/ppp1pppp/3P4/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2');
});

test('Checkmate, stalemate, 50-move, threefold repetition, and insufficient material', () => {
  // Scholar's mate
  const board = new ChessBoard();
  for (const uci of ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']) {
    const m = board.parseUciMove(uci);
    assert.ok(m !== null, `Expected legal move ${uci}`);
    board.makeMove(m, true);
  }
  assert.deepEqual(board.getGameOutcome(), { status: 'checkmate', winner: WHITE });

  // Stalemate
  const stale = new ChessBoard('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.deepEqual(stale.getGameOutcome(), { status: 'stalemate' });

  // 50-move rule
  const fifty = new ChessBoard('4k3/8/8/8/8/8/4P3/4K3 w - - 100 60');
  assert.deepEqual(fifty.getGameOutcome(), { status: 'draw_fifty_move' });

  // Insufficient material
  const insuff1 = new ChessBoard('4k3/8/8/8/8/8/4B3/4K3 w - - 0 1');
  assert.deepEqual(insuff1.getGameOutcome(), { status: 'draw_insufficient' });
  const insuff2 = new ChessBoard('4k3/3b4/8/8/8/8/4B3/4K3 w - - 0 1');
  assert.deepEqual(insuff2.getGameOutcome(), { status: 'draw_insufficient' }); // both light-squared bishops

  // Threefold repetition
  const rep = new ChessBoard();
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'];
  for (const uci of cycle) {
    const m = rep.parseUciMove(uci);
    assert.ok(m !== null);
    rep.makeMove(m, true);
  }
  assert.deepEqual(rep.getGameOutcome(), { status: 'draw_repetition' });
  assert.equal(BLACK, 1);
});

test('SAN disambiguation handles knight file/rank collisions', () => {
  const board = new ChessBoard('4k3/8/8/8/8/8/3N1N2/4K3 w - - 0 1');
  const m1 = board.parseUciMove('d2e4');
  const m2 = board.parseUciMove('f2e4');
  assert.ok(m1 !== null && m2 !== null);
  assert.equal(board.moveToSan(m1), 'Nde4');
  assert.equal(board.moveToSan(m2), 'Nfe4');
});
