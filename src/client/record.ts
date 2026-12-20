// Recording mode, for the promo videos made by toki-clips: with ?record=1&scene=<n>&seed=<number>
// the game shows one scene that plays itself. This file is only loaded then (see main.tsx), and
// normal players never get it.
//
// The recorder films frame by frame on a clock of its own: timers and animation frames only move
// when it takes a picture. CSS animations and transitions don't follow that clock by themselves,
// so they are held and moved by hand here (tame()).
import { BOT_IDS } from "../shared/bot";
import { BY_KIND, FACT, ITEMS, REACTIONS } from "../shared/data";
import type { Ev } from "../shared/game";
import type { View } from "../shared/room";
import type { Conn, Handlers } from "./net";
import { PACE, Plan, SCENES, Selfplay, choose, moment } from "./selfplay";
import { saved } from "./store";
import { toki } from "./toki";

interface Moment { t: number; kind: string; text: string }
interface Recording {
  ready: boolean;
  canvas: null;
  scene: { id: number; name: string; about: string };
  scenes: { id: number; name: string; about: string }[];
  moments: Moment[];
  stats: Record<string, number | string>;
}

const CSS = `
  * { cursor: none !important; }
  .bar .icon-btn, .results-acts .btn.ghost, .toast, .banner { display: none !important; }
  .rec-press { transform: translateY(2px) scale(0.96) !important; filter: brightness(1.25); }
  .rec-tap {
    position: fixed; z-index: 99; width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 50%;
    background: #ffffff59; border: 2px solid #ffffffd9; box-shadow: 0 0 0 1px #0004; pointer-events: none;
    animation: rec-tap 0.45s ease-out both;
  }
  @keyframes rec-tap { from { transform: scale(0.35); opacity: 0.95; } 60% { opacity: 0.8; } to { transform: scale(1.1); opacity: 0; } }
`;

/** Holds every CSS animation and transition and moves it with the page's clock. */
function tame() {
  const born = new WeakMap<Animation, number>();
  const sync = () => {
    const now = performance.now();
    for (const a of document.getAnimations()) {
      let t0 = born.get(a);
      if (t0 === undefined) { t0 = now; born.set(a, t0); }
      const at = now - t0;
      const end = Number(a.effect?.getComputedTiming().endTime ?? Infinity);
      try {
        if (at >= end) a.finish();
        else { if (a.playState !== "paused") a.pause(); a.currentTime = at; }
      } catch { /* an animation that can't be moved runs by itself */ }
    }
  };
  // New pictures are drawn right after a change: catch what they start before it is filmed.
  new MutationObserver(sync).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
  const loop = () => { sync(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

/** Every picture and letter the scene can show, loaded before the camera runs. */
async function preload() {
  const urls = [...ITEMS.map((i) => `./items/${i.id}.webp`), ...BOT_IDS.map((b) => `./faces/${b}.webp`)];
  // The pictures stay in the page (unseen), so the game's own pictures appear at once.
  const shelf = document.createElement("div");
  shelf.setAttribute("aria-hidden", "true");
  shelf.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
  document.body.appendChild(shelf);
  await Promise.all(urls.map((src) => new Promise<void>((done) => {
    const img = new Image();
    img.onload = img.onerror = () => done();
    img.src = src;
    shelf.appendChild(img);
    void img.decode?.().catch(() => {});
  })));
  const fonts = ["600 20px Fraunces", "900 20px Fraunces", "500 16px 'Schibsted Grotesk'", "700 16px 'Schibsted Grotesk'", "800 16px 'Schibsted Grotesk'"];
  await Promise.all(fonts.map((f) => document.fonts.load(f).catch(() => [])));
  await document.fonts.ready;
}

function tap(el: Element | null | undefined, press = true) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const dot = document.createElement("i");
  dot.className = "rec-tap";
  dot.style.left = `${r.left + r.width / 2}px`;
  dot.style.top = `${r.top + r.height / 2}px`;
  document.body.appendChild(dot);
  setTimeout(() => dot.remove(), 500);
  if (press) { el.classList.add("rec-press"); setTimeout(() => el.classList.remove("rec-press"), 200); }
}
const all = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel));

/** What the viewer sees the player do just before something happens: [seconds before, what]. */
function cues(p: Plan): [number, () => void][] {
  switch (p.kind) {
    case "bid": return [[0.2, () => tap(all(".bids .btn.bid").find((b) => new RegExp(`\\b${p.amount}$`).test(b.textContent ?? "")) ?? all(".bids .btn.bid")[0])]];
    case "claim": {
      const opt = () => all(".say-opt")[BY_KIND[FACT[p.fact].kind].findIndex((f) => f.id === p.fact)];
      return [
        [1.7, () => { const b = document.querySelector<HTMLElement>(".btn.say"); tap(b); b?.click(); }],
        [0.3, () => tap(opt())],
        [0, () => { (opt() ?? document.querySelector<HTMLElement>(".veil"))?.click(); }],
      ];
    }
    case "face": return [[0.2, () => tap(all(".faces .face")[REACTIONS.indexOf(p.r)])]];
    case "next": return [[0.2, () => tap(document.querySelector(".so-far .btn.primary"))]];
    case "again": return [[0.25, () => tap(document.querySelector(".results-acts .btn.primary"))]];
  }
}

export async function record(params: URLSearchParams, mount: (start: (h: Handlers) => Conn) => void) {
  const sceneId = Math.abs(Math.floor(Number(params.get("scene")) || 0)) % SCENES.length;
  const seed = Math.floor(Number(params.get("seed")) || 1);
  const info = (s: (typeof SCENES)[number]) => ({ id: s.id, name: s.name, about: s.about });
  const rec: Recording = { ready: false, canvas: null, scene: info(SCENES[sceneId]), scenes: SCENES.map(info), moments: [], stats: {} };
  (window as unknown as { __record: Recording }).__record = rec;

  // Nothing of a recorded auction is kept or sent anywhere: no saved game, no high score.
  // games: 1 keeps the first-auction tips away; a recorded auction is classic, so no others come up.
  Storage.prototype.setItem = () => {};
  Object.assign(toki, { finished() {}, collection() {}, achievement() {}, event() {}, room() {}, onHost() {}, onName() {} });
  Object.assign(saved, { name: "Mia", lang: "en", mute: true, voice: false, seenHelp: true, games: 1, wins: 0, best: 0, book: {}, coll: {}, hist: [], tips: [], started: 9 });
  document.documentElement.lang = "en";
  document.head.appendChild(document.createElement("style")).textContent = CSS;
  tame();

  const pick = choose(sceneId, seed);
  const sp = new Selfplay(pick.seed, pick.scene.rivals);
  sp.advance(pick.startAt);
  await preload();

  mount((h) => {
    // From here on the auction runs with the clock, PACE times as fast as a normal one. What
    // the screen is told is put back into the clock's own time, so hammer and countdown fit.
    const sim0 = pick.startAt, wall0 = Date.now();
    const wall = (t: number) => wall0 + (t - sim0) / PACE;
    let closed = false, firstView = false;
    const round0 = sp.core.s.round;
    const fired = new Set<string>();
    const show = (ev: Ev[]) => {
      const v: View = sp.view(ev);
      v.now = Date.now();
      if (v.game) { v.game.stepAt = wall(v.game.stepAt); if (v.game.deadline) v.game.deadline = wall(v.game.deadline); }
      for (const e of ev) {
        const m = moment(sp, e);
        if (m) rec.moments.push({ t: +((Date.now() - wall0) / 1000).toFixed(2), ...m });
      }
      // The numbers of the auction the scene began in (a new one may follow it).
      if (sp.core.s.round === round0) {
        const g = sp.game;
        rec.stats = {
          lots: g.lots.length, sold: g.lots.filter((l) => l.winner >= 0).length,
          topPrice: Math.max(0, ...g.lots.map((l) => l.price)), bidders: g.cash.length,
        };
      }
      h.view(v);
    };
    const frame = () => {
      if (closed) return;
      const to = sim0 + (Date.now() - wall0) * PACE;
      for (const p of sp.pending()) {
        cues(p).forEach(([lead, fn], i) => {
          const key = `${p.id}:${i}`;
          if (lead > 0 && !fired.has(key) && to >= p.at - lead * 1000 * PACE) { fired.add(key); fn(); }
        });
      }
      const due = sp.pending().filter((p) => p.at <= to);
      sp.advance(to, ({ ev }) => show(ev));
      for (const p of due) cues(p).forEach(([lead, fn]) => { if (lead === 0) fn(); });
      if (!firstView) { firstView = true; show([]); requestAnimationFrame(() => requestAnimationFrame(() => { rec.ready = true; })); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    // The player on screen is scripted: what the buttons send is not needed.
    return { send() {}, close() { closed = true; } };
  });
}
