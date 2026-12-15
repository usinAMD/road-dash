class SoundSynth {
  private ctx: AudioContext | null = null;
  private muted = false;
  private coinCombo = 0;
  private lastCoinTime = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playLane(): void {
    this.tone(240, 360, 0.07, 'triangle', 0.055);
  }

  public playJump(): void {
    this.tone(260, 560, 0.14, 'sine', 0.08);
  }

  public playRoll(): void {
    this.tone(280, 120, 0.12, 'triangle', 0.07);
  }

  public playCoin(): void {
    const nowMs = performance.now();
    this.coinCombo = nowMs - this.lastCoinTime < 450 ? Math.min(10, this.coinCombo + 1) : 0;
    this.lastCoinTime = nowMs;
    const base = 740 + this.coinCombo * 48;
    this.tone(base, base * 1.28, 0.09, 'sine', 0.06);
  }

  public playPowerUp(): void {
    this.tone(420, 840, 0.22, 'triangle', 0.09);
  }

  public playBoard(): void {
    this.tone(300, 620, 0.18, 'sawtooth', 0.06);
  }

  public playShield(): void {
    this.tone(520, 180, 0.2, 'sawtooth', 0.08);
  }

  public playCrash(): void {
    this.tone(170, 48, 0.3, 'sawtooth', 0.12);
  }
}

export const soundSynth = new SoundSynth();
