/** PC-speaker style sound: a queue of square-wave tones on Web Audio. */
import type { SoundHost } from '../basic';

export class WebSound implements SoundHost {
  private ctx: AudioContext | null = null;
  /** AudioContext time when the queue runs out. */
  private endsAt = 0;
  private readonly nodes: OscillatorNode[] = [];

  private audio(): AudioContext | null {
    if (!this.ctx && typeof AudioContext !== 'undefined') this.ctx = new AudioContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  tone(freqHz: number, seconds: number): void {
    const ctx = this.audio();
    if (!ctx) return;
    const start = Math.max(ctx.currentTime, this.endsAt);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = Math.min(freqHz, 20000);
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + seconds);
    this.nodes.push(osc);
    osc.onended = () => this.nodes.splice(this.nodes.indexOf(osc), 1);
    this.endsAt = start + seconds;
  }

  rest(seconds: number): void {
    const ctx = this.audio();
    if (ctx) this.endsAt = Math.max(ctx.currentTime, this.endsAt) + seconds;
  }

  queuedSeconds(): number {
    if (!this.ctx) return 0;
    return Math.max(0, this.endsAt - this.ctx.currentTime);
  }

  stop(): void {
    for (const n of [...this.nodes]) n.stop();
    this.endsAt = 0;
  }
}
