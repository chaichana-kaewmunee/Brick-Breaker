export type SoundCue = 'brick' | 'paddle' | 'power-up' | 'level' | 'win' | 'lose';

interface Tone {
  frequency: number;
  endFrequency?: number;
  delay: number;
  duration: number;
  type: OscillatorType;
}

const CUES: Record<SoundCue, readonly Tone[]> = {
  brick: [{ frequency: 520, endFrequency: 350, delay: 0, duration: 0.065, type: 'sine' }],
  paddle: [{ frequency: 320, endFrequency: 420, delay: 0, duration: 0.055, type: 'triangle' }],
  'power-up': [{ frequency: 520, endFrequency: 960, delay: 0, duration: 0.18, type: 'triangle' }],
  level: [
    { frequency: 523, delay: 0, duration: 0.14, type: 'triangle' },
    { frequency: 659, delay: 0.12, duration: 0.14, type: 'triangle' },
    { frequency: 784, delay: 0.24, duration: 0.2, type: 'triangle' },
  ],
  win: [
    { frequency: 523, delay: 0, duration: 0.17, type: 'triangle' },
    { frequency: 659, delay: 0.12, duration: 0.17, type: 'triangle' },
    { frequency: 784, delay: 0.24, duration: 0.17, type: 'triangle' },
    { frequency: 1047, delay: 0.36, duration: 0.3, type: 'triangle' },
  ],
  lose: [
    { frequency: 392, delay: 0, duration: 0.2, type: 'sine' },
    { frequency: 294, delay: 0.17, duration: 0.2, type: 'sine' },
    { frequency: 196, delay: 0.34, duration: 0.3, type: 'sine' },
  ],
};

export class ArcadeAudio {
  private context: AudioContext | null = null;
  private muted = false;
  private lastBrickCueAt = 0;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  unlock() {
    if (this.muted) return;
    const context = this.getContext();
    if (context?.state === 'suspended') void context.resume();
  }

  play(cue: SoundCue) {
    if (this.muted) return;
    const context = this.getContext();
    if (!context) return;
    if (cue === 'brick') {
      const now = performance.now();
      if (now - this.lastBrickCueAt < 35) return;
      this.lastBrickCueAt = now;
    }
    if (context.state === 'suspended') void context.resume();

    for (const tone of CUES[cue]) this.playTone(context, tone);
  }

  dispose() {
    if (this.context && this.context.state !== 'closed') {
      void this.context.close();
    }
    this.context = null;
  }

  private getContext() {
    if (this.context || typeof window === 'undefined' || !window.AudioContext) {
      return this.context;
    }
    this.context = new window.AudioContext();
    return this.context;
  }

  private playTone(context: AudioContext, tone: Tone) {
    const startAt = context.currentTime + tone.delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = tone.type;
    oscillator.frequency.setValueAtTime(tone.frequency, startAt);
    if (tone.endFrequency) {
      oscillator.frequency.exponentialRampToValueAtTime(
        tone.endFrequency,
        startAt + tone.duration,
      );
    }
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(0.045, startAt + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + tone.duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + tone.duration);
  }
}
