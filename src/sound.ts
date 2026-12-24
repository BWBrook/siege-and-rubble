/** Small synthesised knocks and twangs, so the game needs no audio files. */
export class Sound {
  on = true;
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** Browsers only allow audio after a click or key press. */
  wake() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate / 2, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }

  twang() {
    this.tone(210, 90, 0.18, 0.25, "triangle");
    this.burst(1800, 0.06, 0.2);
  }
  swing() {
    this.tone(120, 60, 0.2, 0.35, "sine");
    this.burst(500, 0.15, 0.25);
  }
  /** Plastic hitting plastic; strength is the change in speed. */
  knock(strength: number) {
    const level = Math.min(1, strength / 18);
    this.burst(700 + Math.random() * 900, 0.07, 0.15 + level * 0.5);
    this.tone(170 + Math.random() * 60, 70, 0.1, 0.1 + level * 0.35, "sine");
  }
  fanfare() {
    [392, 523, 659, 784].forEach((f, i) => this.tone(f, f, 0.3, 0.15, "triangle", i * 0.13));
  }

  private tone(from: number, to: number, length: number, level: number, type: OscillatorType, delay = 0) {
    if (!this.on || !this.ctx) return;
    const at = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    osc.connect(this.fade(at, length, level));
    osc.start(at);
    osc.stop(at + length);
  }

  private burst(frequency: number, length: number, level: number) {
    if (!this.on || !this.ctx) return;
    const at = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    source.connect(filter).connect(this.fade(at, length, level));
    source.start(at, Math.random() * 0.3, length);
  }

  private fade(at: number, length: number, level: number) {
    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    gain.connect(this.ctx!.destination);
    return gain;
  }
}
