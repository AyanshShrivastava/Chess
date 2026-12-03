class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    gainVal: number,
    type: OscillatorType = 'triangle'
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Ignore audio failures in restricted environments
    }
  }

  public playMove(): void {
    this.tone(240, 120, 0.065, 0.14, 'triangle');
  }

  public playCapture(): void {
    this.tone(185, 75, 0.095, 0.22, 'sawtooth');
  }

  public playCastle(): void {
    this.tone(220, 130, 0.06, 0.14, 'triangle');
    setTimeout(() => this.tone(260, 150, 0.06, 0.14, 'triangle'), 65);
  }

  public playCheck(): void {
    this.tone(520, 440, 0.11, 0.16, 'sine');
    setTimeout(() => this.tone(660, 580, 0.12, 0.14, 'sine'), 55);
  }

  public playPromote(): void {
    this.tone(440, 660, 0.14, 0.15, 'sine');
  }

  public playGameOver(): void {
    this.tone(330, 260, 0.18, 0.16, 'triangle');
    setTimeout(() => this.tone(260, 195, 0.28, 0.16, 'triangle'), 140);
  }
}

export const soundFx = new SoundEngine();
