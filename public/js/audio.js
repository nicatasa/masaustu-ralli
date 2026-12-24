/** All sound is synthesised: nothing to download. Starts after the first click, as browsers require. */
let ctx = null;
let out = null;
let engine = null;
let volume = 0.5;

export function setVolume(v) {
  volume = v;
  if (out) out.gain.setTargetAtTime(v * 0.6, ctx.currentTime, 0.03);
}

function noiseBuffer() {
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

export function wakeAudio() {
  if (ctx) return void (ctx.state === 'suspended' && ctx.resume());
  if (!window.AudioContext) return;
  ctx = new AudioContext();
  out = ctx.createGain();
  out.gain.value = volume * 0.6;
  out.connect(ctx.destination);
  const noise = noiseBuffer();
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass';
  const hum = ctx.createGain();
  hum.gain.value = 0;
  low.connect(hum).connect(out);
  const osc = ['sawtooth', 'square'].map((type) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.connect(low);
    o.start();
    return o;
  });
  const hiss = ctx.createBufferSource();
  hiss.buffer = noise;
  hiss.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1500;
  band.Q.value = 1.4;
  const skid = ctx.createGain();
  skid.gain.value = 0;
  hiss.connect(band).connect(skid).connect(out);
  hiss.start();
  engine = { low, hum, osc, skid, noise };
}

/** speed 0-1, gas 0/1, slide 0-1; call with null to go quiet. */
export function engineSound(car) {
  if (!engine) return;
  const t = ctx.currentTime;
  const { low, hum, osc, skid } = engine;
  if (!car) {
    hum.gain.setTargetAtTime(0, t, 0.08);
    skid.gain.setTargetAtTime(0, t, 0.05);
    return;
  }
  const gear = (car.speed * 3.2) % 1;
  const f = 48 + car.speed * 62 + gear * 38 + car.gas * 8;
  osc[0].frequency.setTargetAtTime(f, t, 0.05);
  osc[1].frequency.setTargetAtTime(f * 0.503, t, 0.05);
  low.frequency.setTargetAtTime(260 + car.speed * 900 + car.gas * 260, t, 0.06);
  hum.gain.setTargetAtTime(0.045 + car.gas * 0.035, t, 0.06);
  skid.gain.setTargetAtTime(car.slide * 0.13, t, 0.04);
}

function tone(freq, len, { to = freq, type = 'square', gain = 0.14, at = 0 } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len);
}

function thud(freq, len, gain) {
  const t = ctx.currentTime;
  const s = ctx.createBufferSource();
  s.buffer = engine.noise;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(60, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.5, len);
}

const SOUNDS = {
  count: () => tone(440, 0.16),
  go: () => tone(880, 0.45),
  hit: (p) => thud(500 + p * 900, 0.18, 0.2 + p * 0.4),
  bump: (p) => { thud(900, 0.12, 0.2 + p * 0.3); tone(170, 0.09, { to: 90, type: 'triangle', gain: 0.25 }); },
  boost: () => { thud(3000, 0.5, 0.25); tone(220, 0.4, { to: 720, type: 'sawtooth', gain: 0.07 }); },
  land: () => thud(300, 0.14, 0.35),
  box: () => [660, 880, 1175].forEach((f, i) => tone(f, 0.09, { at: i * 0.06, gain: 0.09 })),
  shoot: () => tone(900, 0.18, { to: 260, type: 'triangle', gain: 0.25 }),
  splash: () => thud(1300, 0.3, 0.3),
  spin: () => tone(700, 0.7, { to: 130, type: 'sawtooth', gain: 0.1 }),
  block: () => tone(1300, 0.2, { to: 900, type: 'triangle', gain: 0.25 }),
  alarm: () => [0, 0.16, 0.32].forEach((at) => tone(980, 0.1, { at, gain: 0.12 })),
  meet: () => [988, 784, 1175].forEach((f, i) => tone(f, 0.26, { at: i * 0.13, type: 'sine', gain: 0.22 })),
  swap: () => { thud(5200, 0.35, 0.22); tone(260, 0.3, { to: 1040, type: 'triangle', gain: 0.16 }); tone(1040, 0.3, { to: 260, type: 'triangle', gain: 0.12, at: 0.05 }); },
  none: () => tone(190, 0.13, { gain: 0.08 }),
  kick: (p) => { thud(2600, 0.07, 0.12 + p * 0.25); thud(420 + p * 500, 0.13, 0.12 + p * 0.4); },
  whistle: () => { tone(2350, 0.32, { to: 2280, gain: 0.05 }); tone(2480, 0.32, { to: 2420, type: 'triangle', gain: 0.07 }); },
  goal: () => { thud(5200, 1.3, 0.3); [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.2, { at: i * 0.11, gain: 0.11 })); },
  tick: () => tone(1500, 0.04, { gain: 0.08 }),
  paw: () => { thud(520, 0.24, 0.6); tone(110, 0.2, { to: 45, type: 'sine', gain: 0.4 }); },
  meow: () => { tone(540, 0.17, { to: 900, type: 'sawtooth', gain: 0.07 }); tone(900, 0.45, { to: 430, type: 'sawtooth', gain: 0.07, at: 0.16 }); },
  wave: () => { for (const at of [0, 0.08, 0.16]) tone(150, 0.06, { type: 'sawtooth', gain: 0.1, at }); [1320, 1050].forEach((f, i) => tone(f, 0.11, { at: i * 0.12, type: 'triangle', gain: 0.1 })); },
  pass: () => tone(300, 0.2, { to: 620, gain: 0.12 }),
  boom: () => { thud(1600, 1, 0.9); tone(120, 0.7, { to: 30, type: 'sine', gain: 0.6 }); },
  fall: () => tone(640, 0.8, { to: 90, type: 'triangle', gain: 0.2 }),
  lap: () => [784, 1047].forEach((f, i) => tone(f, 0.14, { at: i * 0.1, gain: 0.1 })),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { at: i * 0.12, gain: 0.12 })),
};

export function play(name, p = 0.5) {
  if (engine && volume > 0 && ctx.state === 'running') SOUNDS[name](p);
}
