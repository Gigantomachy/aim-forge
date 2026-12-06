// Synthesized sound effects (no audio files needed).
export class Sfx {
  constructor() {
    this.ctx = null;
    this.volume = 0.6;
    this.hitVolume = 0.8;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  setVolume(v, hv) {
    this.volume = v;
    this.hitVolume = hv;
    if (this.master) this.master.gain.value = v;
  }

  env(node, t0, attack, peak, decay) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
    node.connect(g);
    g.connect(this.master);
  }

  tone(f1, f2, dur, type = 'sine', vol = 0.2, delay = 0) {
    if (!this.ctx || vol <= 0) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    this.env(o, t, 0.004, vol, dur);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise(dur, f1, f2, vol, q = 0.7, type = 'lowpass') {
    if (!this.ctx || vol <= 0) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f1, t);
    f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    f.Q.value = q;
    src.connect(f);
    this.env(f, t, 0.002, vol, dur);
    src.start(t, Math.random() * 0.1);
    src.stop(t + dur + 0.05);
  }

  shot(kind) {
    if (!this.ctx || kind === 'none') return;
    if (kind === 'laser') this.tone(1500, 380, 0.07, 'square', 0.05);
    else if (kind === 'sniper') { this.noise(0.45, 3200, 250, 0.5); this.tone(90, 35, 0.3, 'sine', 0.5); }
    else { this.noise(0.12, 4200, 500, 0.3); this.tone(150, 50, 0.08, 'sine', 0.28); }
  }
  hit(head) {
    const v = 0.18 * this.hitVolume;
    if (head) { this.tone(2100, 2000, 0.06, 'sine', v); this.tone(3200, 3100, 0.08, 'sine', v * 0.7, 0.03); }
    else this.tone(1700, 1500, 0.04, 'triangle', v);
  }
  kill() { this.tone(600, 1300, 0.12, 'triangle', 0.16 * this.hitVolume); }
  tick() { this.tone(2600, 2500, 0.02, 'sine', 0.045 * this.hitVolume); }
  empty() { this.tone(900, 800, 0.03, 'square', 0.05); }
  reload() { this.noise(0.05, 2500, 1500, 0.15, 2, 'bandpass'); }
  reloadDone() { this.noise(0.06, 3000, 2000, 0.2, 2, 'bandpass'); }
  beep(hi) { this.tone(hi ? 1200 : 700, null, 0.09, 'sine', 0.15); }
}
