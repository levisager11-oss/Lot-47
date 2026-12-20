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

/** A soft burst of noise through a band filter: paper sliding, paper torn. */
function rustle(at: number, len: number, freq: number, vol = 0.12) {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * len);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / n);
  const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  src.buffer = buf;
  f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 0.8;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(ctx.currentTime + at);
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
  // An envelope slides into the box; all of them torn open; a falling price ticks; someone calls.
  seal: () => { rustle(0, 0.22, 2400, 0.1); tone(520, 0.18, 0.06, "sine", 0.04); },
  envelopes: () => { rustle(0, 0.12, 3200, 0.14); rustle(0.14, 0.12, 2800, 0.12); rustle(0.28, 0.16, 3000, 0.12); },
  fall: () => tone(700, 0, 0.035, "sine", 0.025, 560),
  call: () => { tone(988, 0, 0.12, "triangle", 0.08); tone(1319, 0.08, 0.22, "triangle", 0.08); },
  page: () => { rustle(0, 0.18, 1800, 0.08); },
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

const clips = new Map<string, AudioBuffer | "loading">();
let speaking: AudioBufferSourceNode | null = null;
let wanted = "";

const clipUrl = (line: Line) => `./voice/${lang()}/${line}.mp3`;

async function fetchClip(url: string): Promise<AudioBuffer | null> {
  const have = clips.get(url);
  if (have && have !== "loading") return have;
  if (have === "loading" || !ctx) return null;
  clips.set(url, "loading");
  try {
    const data = await (await fetch(url)).arrayBuffer();
    const buf = await ctx.decodeAudioData(data);
    clips.set(url, buf);
    return buf;
  } catch {
    clips.delete(url);
    return null;
  }
}

/** Fetches the lines ahead of time, so the auctioneer isn't late. Call it from a tap or click. */
export function warmVoice() {
  if (!audio() || saved.mute || !saved.voice) return;
  for (const l of LINES) void fetchClip(clipUrl(l));
}

function play(buf: AudioBuffer) {
  if (!ctx) return;
  hush();
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf;
  g.gain.value = 0.9;
  src.connect(g).connect(ctx.destination);
  src.onended = () => { if (speaking === src) speaking = null; };
  src.start();
  speaking = src;
}

/** The auctioneer says a line. He never talks over himself: a new line cuts the old one off. */
export function say(line: Line) {
  if (saved.mute || !saved.voice || !audio()) return;
  const url = clipUrl(line);
  const have = clips.get(url);
  if (have && have !== "loading") { play(have); return; }
  // Not fetched yet: say it when it arrives, unless it is old news by then.
  wanted = url;
  const asked = Date.now();
  void fetchClip(url).then((buf) => { if (buf && wanted === url && Date.now() - asked < 1200 && !saved.mute && saved.voice) play(buf); });
}

export function hush() {
  wanted = "";
  try { speaking?.stop(); } catch { /* nothing playing */ }
  speaking = null;
}

// Phones keep sound off until the first tap: wake it then.
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => { if (!saved.mute) audio(); }, { capture: true, passive: true });
}
