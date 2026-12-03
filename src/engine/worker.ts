import { ChessBoard } from './chess';
import { Stockfish2Engine } from './stockfish2';
import { SearchTelemetry } from './types';

export interface WorkerSearchRequest {
  type: 'search';
  id: number;
  fen: string;
  historyFens?: string[];
  maxDepth: number;
  timeBudgetMs: number;
  useBook: boolean;
}

export interface WorkerResetRequest {
  type: 'reset';
}

export type WorkerRequest = WorkerSearchRequest | WorkerResetRequest;

export interface WorkerProgressResponse {
  type: 'progress';
  id: number;
  telemetry: SearchTelemetry;
}

export interface WorkerResultResponse {
  type: 'result';
  id: number;
  telemetry: SearchTelemetry;
}

export type WorkerResponse = WorkerProgressResponse | WorkerResultResponse;

const engine = new Stockfish2Engine();

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'reset') {
    engine.reset();
    return;
  }

  if (msg.type === 'search') {
    const board = new ChessBoard(msg.fen);
    // Reconstruct recent history hashes for accurate threefold repetition detection
    if (msg.historyFens && msg.historyFens.length > 0) {
      board.positionHistoryHi = [];
      board.positionHistoryLo = [];
      const temp = new ChessBoard();
      for (const hFen of msg.historyFens) {
        if (temp.loadFen(hFen)) {
          board.positionHistoryHi.push(temp.hashHi);
          board.positionHistoryLo.push(temp.hashLo);
        }
      }
      board.positionHistoryHi.push(board.hashHi);
      board.positionHistoryLo.push(board.hashLo);
    }

    const telemetry = engine.search(board, {
      maxDepth: msg.maxDepth,
      timeBudgetMs: msg.timeBudgetMs,
      useBook: msg.useBook,
      multiPv: 3,
      onProgress: (progress) => {
        const res: WorkerProgressResponse = {
          type: 'progress',
          id: msg.id,
          telemetry: progress,
        };
        self.postMessage(res);
      },
    });

    const finalRes: WorkerResultResponse = {
      type: 'result',
      id: msg.id,
      telemetry,
    };
    self.postMessage(finalRes);
  }
};
