export class GameAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private engine?: OscillatorNode;
  private engineGain?: GainNode;
  enabled = false;

  async enable() {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain(); this.master.gain.value = 0.17; this.master.connect(this.context.destination);
      this.engine = this.context.createOscillator(); this.engine.type = 'sawtooth';
      const filter = this.context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
      this.engineGain = this.context.createGain(); this.engineGain.gain.value = 0;
      this.engine.connect(filter); filter.connect(this.engineGain); this.engineGain.connect(this.master); this.engine.start();
    }
    await this.context.resume(); this.enabled = true;
  }

  async toggle() {
    if (this.enabled) { this.enabled = false; this.master?.gain.setTargetAtTime(0, this.context!.currentTime, 0.1); }
    else { await this.enable(); this.master?.gain.setTargetAtTime(0.17, this.context!.currentTime, 0.1); }
  }

  update(speed: number, boosting: boolean, racing: boolean) {
    if (!this.context || !this.engine || !this.engineGain) return;
    this.engine.frequency.setTargetAtTime(38 + Math.abs(speed) * 2.6 + (boosting ? 35 : 0), this.context.currentTime, 0.1);
    this.engineGain.gain.setTargetAtTime(racing && this.enabled ? 0.11 + Math.abs(speed) / 260 : 0, this.context.currentTime, 0.15);
  }

  beep(frequency = 550, duration = 0.1, delay = 0) {
    if (!this.context || !this.master || !this.enabled) return;
    const t = this.context.currentTime + delay;
    const osc = this.context.createOscillator(), gain = this.context.createGain();
    osc.type = 'square'; osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.24, t); gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain); gain.connect(this.master); osc.start(t); osc.stop(t + duration);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }

  finish() { [523, 659, 784, 1047].forEach((n, i) => this.beep(n, 0.25, i * 0.13)); }
}
