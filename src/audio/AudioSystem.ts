/**
 * THREATIO — Audio System
 * Web Audio API sound effects for game actions. Procedurally generated.
 */

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private muted = false;
  private masterGain: GainNode | null = null;

  init(): void {
    try {
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
      this.masterGain.gain.value = 0.3;
    } catch {
      console.warn('[Audio] Web Audio API not available');
    }
  }

  private ensureContext(): void {
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume();
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : 0.3;
    }
    return this.muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Army send — short ascending blip */
  playSend(): void {
    this.playTone(440, 0.08, 'sine', 0.2);
    this.playTone(660, 0.06, 'sine', 0.15, 0.05);
  }

  /** Planet captured — satisfying two-note chime */
  playCapture(): void {
    this.playTone(523, 0.12, 'triangle', 0.3);
    this.playTone(784, 0.15, 'triangle', 0.25, 0.08);
  }

  /** Combat clash — noise burst */
  playCombat(): void {
    this.playNoise(0.08, 0.3);
  }

  /** BLITZ activation — ascending sweep */
  playBlitz(): void {
    this.playSweep(200, 800, 0.3, 0.3);
  }

  /** Order activation — clean chime */
  playOrder(): void {
    this.playTone(660, 0.1, 'sine', 0.25);
    this.playTone(880, 0.12, 'sine', 0.2, 0.06);
    this.playTone(1100, 0.08, 'sine', 0.15, 0.12);
  }

  /** Siege warning — low pulse */
  playSiegeWarn(): void {
    this.playTone(100, 0.2, 'sawtooth', 0.2);
    this.playTone(90, 0.2, 'sawtooth', 0.15, 0.2);
  }

  /** Elimination — dramatic descending crash */
  playElimination(): void {
    this.playSweep(600, 100, 0.4, 0.4);
    this.playNoise(0.3, 0.25, 0.1);
  }

  /** Victory — triumphant fanfare */
  playVictory(): void {
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => {
      this.playTone(freq, 0.2, 'triangle', 0.3, i * 0.12);
    });
  }

  /** Supply cut — sharp descending blip */
  playSupplyCut(): void {
    this.playSweep(500, 200, 0.1, 0.2);
  }

  private playTone(freq: number, duration: number, type: OscillatorType, volume: number, delay = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.ensureContext();

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, this.ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(this.ctx.currentTime + delay);
    osc.stop(this.ctx.currentTime + delay + duration + 0.05);
  }

  private playNoise(duration: number, volume: number, delay = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.ensureContext();

    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, this.ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + delay + duration);
    source.connect(gain);
    gain.connect(this.masterGain);
    source.start(this.ctx.currentTime + delay);
  }

  private playSweep(startFreq: number, endFreq: number, duration: number, volume: number, delay = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.ensureContext();

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(startFreq, this.ctx.currentTime + delay);
    osc.frequency.exponentialRampToValueAtTime(endFreq, this.ctx.currentTime + delay + duration);
    gain.gain.setValueAtTime(volume, this.ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(this.ctx.currentTime + delay);
    osc.stop(this.ctx.currentTime + delay + duration + 0.05);
  }

  destroy(): void {
    this.ctx?.close();
    this.ctx = null;
  }
}
