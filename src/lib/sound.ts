// Procedural ambient audio (no asset files). Off by default; created only after an explicit user gesture.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let wind: GainNode | null = null;
let windFilter: BiquadFilterNode | null = null;
let padFilter: BiquadFilterNode | null = null;
const oscs: OscillatorNode[] = [];
let started = false;

const CHORDS = [
  [110.0, 164.81, 220.0, 277.18], // A: Origin
  [98.0, 146.83, 196.0, 246.94], // G: Sanctuary
  [87.31, 130.81, 174.61, 220.0], // F: Wilds
  [82.41, 123.47, 164.81, 196.0], // E-: Forgotten
  [73.42, 110.0, 146.83, 185.0], // D: Ascension
];

function build() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);

  // wind: looped filtered noise
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) { // pink-ish noise
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  windFilter = ctx.createBiquadFilter();
  windFilter.type = "bandpass"; windFilter.frequency.value = 420; windFilter.Q.value = 0.6;
  wind = ctx.createGain(); wind.gain.value = 0.35;
  src.connect(windFilter).connect(wind).connect(master);
  src.start();
  const lfo = ctx.createOscillator(), lfoG = ctx.createGain();
  lfo.frequency.value = 0.07; lfoG.gain.value = 180;
  lfo.connect(lfoG).connect(windFilter.frequency); lfo.start();

  // pad: soft detuned triangle chord through a slow lowpass
  padFilter = ctx.createBiquadFilter();
  padFilter.type = "lowpass"; padFilter.frequency.value = 700; padFilter.Q.value = 0.3;
  const pad = ctx.createGain(); pad.gain.value = 0.16;
  padFilter.connect(pad).connect(master);
  CHORDS[0].forEach((f, i) => {
    for (const det of [-6, 6]) {
      const o = ctx!.createOscillator();
      o.type = i % 2 ? "triangle" : "sine";
      o.frequency.value = f; o.detune.value = det;
      const g = ctx!.createGain(); g.gain.value = 0.25;
      o.connect(g).connect(padFilter!); o.start(); oscs.push(o);
    }
  });
  started = true;
}

/** short UI blip */
function beep(freq = 900, dur = 0.06) {
  if (!ctx || !master || ctx.state !== "running") return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = "sine"; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  o.connect(g).connect(master); o.start(); o.stop(ctx.currentTime + dur + 0.05);
}
/** low foghorn when the lamp catches */
function horn() {
  if (!ctx || !master || ctx.state !== "running") return;
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  o.type = "sawtooth"; o2.type = "square"; o.frequency.value = 87; o2.frequency.value = 87.6;
  f.type = "lowpass"; f.frequency.value = 420;
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.4);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2.6);
  o.connect(f); o2.connect(f); f.connect(g).connect(master);
  o.start(); o2.start(); o.stop(ctx.currentTime + 2.8); o2.stop(ctx.currentTime + 2.8);
}

export const sound = {
  beep,
  horn,
  async enable() {
    if (!started) build();
    await ctx!.resume();
    master!.gain.cancelScheduledValues(ctx!.currentTime);
    master!.gain.linearRampToValueAtTime(0.55, ctx!.currentTime + 2.2);
  },
  disable() {
    if (!ctx || !master) return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
    window.setTimeout(() => { void ctx?.suspend(); }, 900);
  },
  /** island index + scroll speed shape the soundscape */
  update(island: number, speed: number) {
    if (!ctx || !started || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const chord = CHORDS[Math.max(0, Math.min(4, island))];
    oscs.forEach((o, i) => o.frequency.setTargetAtTime(chord[Math.floor(i / 2)], t, 2.5));
    padFilter!.frequency.setTargetAtTime([1100, 800, 620, 240, 1500][Math.max(0, Math.min(4, island))], t, 1.2);
    wind!.gain.setTargetAtTime(0.3 + Math.min(0.5, speed * 30), t, 0.6);
    windFilter!.frequency.setTargetAtTime(380 + Math.min(900, speed * 9000), t, 0.5);
  },
};
