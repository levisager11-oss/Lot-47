// The sounds: small effects made in the browser, and the auctioneer's spoken lines (short
// recordings, one set per language).
import { lang } from "./i18n";
import { saved } from "./store";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
  } catch { /* no sound on this device */ }
  return ctx;
}

function tone(freq: number, at: number, len: number, type: OscillatorType = "triangle", vol = 0.08, to = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  const t = ctx.currentTime + at;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + len + 0.02);
}

/** A short burst of noise: wood on wood. */
function knock(at: number, vol = 0.25) {
  if (!ctx) return;
  const len = 0.09, n = Math.floor(ctx.sampleRate * len);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
  const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  src.buffer = buf;
  f.type = "lowpass"; f.frequency.value = 900;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(ctx.currentTime + at);
  tone(150, at, 0.16, "sine", vol * 0.9, 60);
}

const SOUNDS = {
  bid: () => { tone(620, 0, 0.07); tone(830, 0.05, 0.09); },
  mine: () => { tone(520, 0, 0.07); tone(780, 0.06, 0.07); tone(1040, 0.12, 0.12); },
  jump: () => { tone(440, 0, 0.06, "square", 0.04); tone(660, 0.05, 0.06, "square", 0.04); tone(990, 0.1, 0.14, "square", 0.04); },
  tick: () => tone(1100, 0, 0.04, "sine", 0.05),
  tock: () => tone(880, 0, 0.05, "sine", 0.07),
  gavel: () => { knock(0); knock(0.16, 0.18); },
  passed: () => { tone(300, 0, 0.16, "sine", 0.07, 180); },
  claim: () => { tone(700, 0, 0.05, "sine", 0.06); tone(560, 0.06, 0.08, "sine", 0.06); },
  face: () => tone(940, 0, 0.05, "sine", 0.04),
  lot: () => { tone(392, 0, 0.1); tone(523, 0.09, 0.1); tone(659, 0.18, 0.16); },
  flip: () => { tone(1400, 0, 0.03, "triangle", 0.04); },
  coins: () => [1320, 1568, 1760, 2093].forEach((f, i) => tone(f, i * 0.05, 0.08, "sine", 0.05)),
  oops: () => { tone(330, 0, 0.14, "sawtooth", 0.05, 200); tone(196, 0.14, 0.22, "sawtooth", 0.05, 120); },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.11, 0.24)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, i * 0.14, 0.25, "sine")),
} satisfies Record<string, () => void>;

export type Sound = keyof typeof SOUNDS;

export function sound(name: Sound) {
  if (saved.mute) return;
  if (!audio()) return;
  try { SOUNDS[name](); } catch { /* no sound on this device */ }
}

export const LINES = ["welcome", "next", "lot47", "open", "once", "twice", "sold", "sold2", "passed", "more", "bold", "reveal", "winner", "bargain", "ohdear"] as const;
export type Line = (typeof LINES)[number];

const clips = new Map<string, HTMLAudioElement>();
let speaking: HTMLAudioElement | null = null;

function clip(line: Line): HTMLAudioElement {
  const url = `./voice/${lang()}/${line}.mp3`;
  let a = clips.get(url);
  if (!a) { a = new Audio(url); a.preload = "auto"; clips.set(url, a); }
  return a;
}

/** Fetches the lines ahead of time, so the auctioneer isn't late. */
export function warmVoice() {
  if (saved.mute || !saved.voice) return;
  for (const l of LINES) clip(l).load();
}

/** The auctioneer says a line. He never talks over himself: a new line cuts the old one off. */
export function say(line: Line) {
  if (saved.mute || !saved.voice) return;
  try {
    if (speaking) { speaking.pause(); speaking.currentTime = 0; }
    const a = clip(line);
    a.volume = 0.9;
    speaking = a;
    void a.play().catch(() => { /* not allowed before the first tap */ });
  } catch { /* no sound on this device */ }
}

export function hush() {
  try { if (speaking) { speaking.pause(); speaking.currentTime = 0; } } catch { /* nothing playing */ }
  speaking = null;
}
