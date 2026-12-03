export const TT_NONE = 0;
export const TT_EXACT = 1;
export const TT_LOWER = 2;
export const TT_UPPER = 3;

export const MATE_SCORE = 30000;
export const MATE_THRESHOLD = 29000;

export function scoreToTT(score: number, ply: number): number {
  if (score > MATE_THRESHOLD) return score + ply;
  if (score < -MATE_THRESHOLD) return score - ply;
  return score;
}

export function scoreFromTT(score: number, ply: number): number {
  if (score > MATE_THRESHOLD) return score - ply;
  if (score < -MATE_THRESHOLD) return score + ply;
  return score;
}

export class TranspositionTable {
  private readonly size: number;
  private readonly mask: number;
  private readonly keyHi: Uint32Array;
  private readonly keyLo: Uint32Array;
  private readonly move: Int32Array;
  private readonly score: Int32Array;
  private readonly meta: Uint16Array; // bits 0..7 depth, bits 8..9 flag, bits 10..15 gen
  private generation = 1;
  private filledCount = 0;

  // Power of 2 entries: 2^19 = 524,288 entries (~10.5 MB)
  constructor(bits = 19) {
    this.size = 1 << bits;
    this.mask = this.size - 1;
    this.keyHi = new Uint32Array(this.size);
    this.keyLo = new Uint32Array(this.size);
    this.move = new Int32Array(this.size);
    this.score = new Int32Array(this.size);
    this.meta = new Uint16Array(this.size);
  }

  public clear(): void {
    this.keyHi.fill(0);
    this.keyLo.fill(0);
    this.move.fill(0);
    this.score.fill(0);
    this.meta.fill(0);
    this.generation = 1;
    this.filledCount = 0;
  }

  public newSearch(): void {
    this.generation = (this.generation + 1) & 63;
  }

  public probe(
    hashHi: number,
    hashLo: number
  ): { hit: boolean; move: number; score: number; depth: number; flag: number } {
    const idx = (hashLo ^ (hashHi >>> 1)) & this.mask;
    if (this.keyHi[idx] === hashHi && this.keyLo[idx] === hashLo) {
      const m = this.meta[idx];
      const flag = (m >> 8) & 3;
      if (flag !== TT_NONE) {
        return {
          hit: true,
          move: this.move[idx],
          score: this.score[idx],
          depth: m & 0xff,
          flag,
        };
      }
    }
    return { hit: false, move: 0, score: 0, depth: 0, flag: TT_NONE };
  }

  public store(
    hashHi: number,
    hashLo: number,
    depth: number,
    score: number,
    flag: number,
    bestMove: number
  ): void {
    const idx = (hashLo ^ (hashHi >>> 1)) & this.mask;
    const oldMeta = this.meta[idx];
    const oldFlag = (oldMeta >> 8) & 3;
    const oldDepth = oldMeta & 0xff;
    const oldGen = (oldMeta >> 10) & 63;
    const sameKey = this.keyHi[idx] === hashHi && this.keyLo[idx] === hashLo;

    if (oldFlag === TT_NONE) {
      this.filledCount++;
    }

    // Replacement strategy: always replace stale generation, empty slot, or shallower depth
    if (
      oldFlag === TT_NONE ||
      oldGen !== this.generation ||
      !sameKey ||
      flag === TT_EXACT ||
      depth >= oldDepth
    ) {
      this.keyHi[idx] = hashHi;
      this.keyLo[idx] = hashLo;
      this.score[idx] = score;
      if (bestMove !== 0 || !sameKey) {
        this.move[idx] = bestMove;
      }
      const clampedDepth = Math.max(0, Math.min(255, depth));
      this.meta[idx] =
        (clampedDepth & 0xff) | ((flag & 3) << 8) | ((this.generation & 63) << 10);
    }
  }

  public getHashfullPerMille(): number {
    return Math.min(1000, Math.round((this.filledCount / this.size) * 1000));
  }
}
