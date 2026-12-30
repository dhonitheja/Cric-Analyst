/* The sounds of the lane, made here from tones and noise: nothing is fetched and nothing plays before the player has touched the page. */
let ctx = null, out = null, noise = null, hum = null, timer = 0, on = true;
const rand = (a, b) => a + Math.random() * (b - a);
/** Call this from a tap or a key: browsers allow sound only then. */
export function wake() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createDynamicsCompressor(); const all = ctx.createGain(); all.gain.value = .7; out.connect(all).connect(ctx.destination); out.level = all;
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      street();
    }
    if (ctx.state === 'suspended') ctx.resume(); setSound(on);
  } catch { ctx = null; }                                                       // a browser without sound plays a silent match
}
export function setSound(want) { on = want; if (ctx) out.level.gain.setTargetAtTime(want ? .7 : 0, ctx.currentTime, .05); }
/** Quiet while the match is paused or the page is hidden. */
export const hush = quiet => { if (ctx) try { quiet ? ctx.suspend() : ctx.resume(); } catch { /* it stays as it is */ } };
const env = (g, t, peak, attack, fall) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + fall); };
function tone(f, { to = f, type = 'sine', peak = .3, attack = .003, fall = .15, wait = 0 } = {}) { const t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + attack + fall); env(g, t, peak, attack, fall); o.connect(g).connect(out); o.start(t); o.stop(t + attack + fall + .05); }
function hiss(f, { q = 1, type = 'bandpass', peak = .3, attack = .002, fall = .12, wait = 0, to = f } = {}) { const t = ctx.currentTime + wait, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + attack + fall); env(g, t, peak, attack, fall); s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + attack + fall + .05); }
const voices = (n, { up = 1.12, peak = .05, wait = 0, long = .9 } = {}) => { for (let i = 0; i < n; i++) { const f = rand(190, 420); tone(f, { to: f * up, type: 'sawtooth', peak: peak * rand(.4, 1), attack: rand(.06, .2), fall: long * rand(.6, 1.1), wait: wait + rand(0, .18) }); } hiss(900, { q: .7, peak: peak * 2.6, attack: .1, fall: long, wait }); };
const SOUNDS = {
  bat: () => { tone(330, { to: 140, type: 'triangle', peak: .7, fall: .09 }); hiss(1500, { q: 1.2, peak: .5, fall: .05 }); }, edge: () => { tone(620, { to: 320, type: 'triangle', peak: .3, fall: .05 }); hiss(2600, { q: 2, peak: .25, fall: .03 }); },
  ground: () => { tone(170, { to: 80, peak: .32, fall: .08 }); hiss(700, { peak: .12, fall: .05 }); }, wall: () => { tone(120, { to: 60, peak: .5, fall: .1 }); hiss(420, { peak: .22, fall: .09 }); }, tree: () => { tone(210, { to: 90, type: 'triangle', peak: .4, fall: .1 }); hiss(5200, { q: .5, peak: .06, fall: .5 }); },
  gate: () => { for (const [f, p] of [[147, .4], [223, .28], [371, .2], [617, .13], [943, .08]]) tone(f * rand(.98, 1.02), { type: 'square', peak: p * .5, fall: rand(.35, .8) }); hiss(2300, { q: .8, peak: .5, fall: .16 }); for (let i = 1; i < 5; i++) hiss(1700, { q: 3, peak: .16 / i, fall: .06, wait: i * .07 }); },
  window: () => { hiss(5200, { q: .6, type: 'highpass', peak: .7, fall: .22 }); for (let i = 0; i < 16; i++) tone(rand(2200, 6800), { type: 'triangle', peak: rand(.05, .18), fall: rand(.05, .3), wait: rand(0, .55) }); },
  scooter: () => { hiss(900, { q: 2, peak: .4, fall: .12 }); tone(410, { type: 'square', peak: .14, fall: .3 }); tone(300, { to: 290, type: 'square', peak: .08, fall: .25, wait: .1 }); }, cycle: () => { for (const w of [0, .11]) tone(2350, { type: 'sine', peak: .25, fall: .5, wait: w }); hiss(1800, { q: 3, peak: .2, fall: .1 }); }, tank: () => { tone(82, { to: 68, peak: .8, fall: .5 }); tone(164, { peak: .2, fall: .3 }); }, steps: () => SOUNDS.ground(),
  bricks: () => { for (let i = 0; i < 5; i++) { tone(rand(180, 420), { to: 110, type: 'triangle', peak: .35, fall: .07, wait: i * .06 }); hiss(rand(900, 2200), { q: 1.5, peak: .3, fall: .05, wait: i * .06 }); } },
  hands: () => { hiss(850, { q: .8, peak: .5, fall: .06 }); tone(190, { to: 110, peak: .25, fall: .06 }); }, throw: () => hiss(700, { q: .8, peak: .1, attack: .08, fall: .16, to: 1700 }), step: () => hiss(rand(320, 520), { q: 1, peak: .045, fall: .05 }), swing: () => hiss(500, { q: 1, peak: .16, attack: .05, fall: .12, to: 1500 }),
  cheer: () => { voices(9, { up: 1.25, peak: .07, long: 1.3 }); for (let i = 0; i < 9; i++) hiss(1300, { q: 1.4, peak: .12, fall: .035, wait: .3 + i * .13 + rand(0, .04) }); }, groan: () => voices(7, { up: .72, peak: .055, long: 1 }), out: () => { voices(9, { up: 1.4, peak: .075, long: .9 }); }, tap: () => tone(620, { peak: .07, fall: .04 }), whistle: () => { for (const w of [0, .02]) tone(2600, { to: 2450, peak: .08, fall: .35, wait: w }); },
};
export function play(name) { if (ctx && on && ctx.state === 'running') try { SOUNDS[name]?.(); } catch { /* one sound less */ } }

/* the street behind it all: a far road, birds, a cycle bell, a pressure cooker somewhere */
const AIR = [
  () => { const f = rand(900, 1250); for (let i = 0; i < 4; i++) tone(f * (1 + i * .05), { to: f * (1.35 + i * .06), peak: .028, attack: .06, fall: .3, wait: i * .62 }); },   // a koel
  () => { for (let i = 0; i < Math.floor(rand(3, 8)); i++) tone(rand(3600, 5200), { to: rand(3000, 4200), peak: .014, attack: .01, fall: .06, wait: i * rand(.09, .16) }); }, () => { for (let i = 0; i < 3; i++) hiss(1100, { q: 5, peak: .03, attack: .03, fall: .2, wait: i * .36 }); },
  () => { for (const w of [0, .14, .5, .64]) tone(2150, { peak: .018, fall: .5, wait: w }); }, () => { tone(430, { type: 'square', peak: .011, attack: .02, fall: .32 }); tone(430, { type: 'square', peak: .011, attack: .02, fall: .5, wait: .48 }); }, () => hiss(3400, { q: 5, peak: .026, attack: .35, fall: .9 }),
];
function street() {
  hum = ctx.createBufferSource(); const f = ctx.createBiquadFilter(), g = ctx.createGain(); hum.buffer = noise; hum.loop = true; f.type = 'lowpass'; f.frequency.value = 230; g.gain.value = .045; hum.connect(f).connect(g).connect(out); hum.start();
  const again = () => { timer = setTimeout(() => { if (ctx.state === 'running' && on) try { AIR[Math.floor(Math.random() * AIR.length)](); } catch { /* quiet */ } again(); }, rand(2500, 8000)); }; again();
}
export function quit() { clearTimeout(timer); try { ctx?.close(); } catch { /* closed already */ } ctx = out = noise = hum = null; }
