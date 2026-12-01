// The auction itself: lots, clues, live bidding against the clock, claims, and the reveal at the
// end. It only knows the time it is told, and its whole state is one plain object, so the same
// code runs in the online room and in the browser (solo).
import { BY_KIND, FACT, ITEMS, KINDS, LAST_LOT_NO, REACTIONS, Reaction, START_CASH, effect, round5, trueValue } from "./data";

/** Who knows a fact: a seat (0 and up), everyone, or nobody until the reveal. */
export const PUBLIC = -1, SECRET = -2;

export interface Lot {
  no: number;
  item: string;
  est: number;
  /** One fact of each kind, in the order of KINDS. */
  facts: string[];
  /** For each fact: the seat that knows it, PUBLIC or SECRET. */
  know: number[];
  value: number;
  claims: { seat: number; fact: string }[];
  reacts: { seat: number; r: Reaction }[];
  winner: number;
  price: number;
}

export type Step = "intro" | "bid" | "sold" | "reveal" | "over";

export interface Game {
  cash: number[];
  lots: Lot[];
  idx: number;
  step: Step;
  price: number;
  leader: number;
  bidCount: number;
  /** Seats that have bid on this lot. */
  bidders: number[];
  stepAt: number;
  deadline: number;
  /** How long the hammer waits after the latest bid. */
  window: number;
  lastReact: number[];
}

export type Ev =
  | { t: "lot"; i: number }
  | { t: "open" }
  | { t: "bid"; seat: number; amount: number; jump: boolean }
  | { t: "sold"; seat: number; price: number }
  | { t: "passed" }
  | { t: "claim"; seat: number; fact: string }
  | { t: "react"; seat: number; r: Reaction }
  | { t: "reveal"; i: number }
  | { t: "over" };

// The pace: unhurried. Time to read the clue, to think, and to watch the others.
export const INTRO_MS = 9000;
export const FIRST_INTRO_MS = 12000;
/** Without any bid, the lot is passed after this long. */
export const OPEN_MS = 15000;
export const WINDOW_MS = 11000;
export const WINDOW_MIN_MS = 8000;
export const SOLD_MS = 5000;
export const PASSED_MS = 3500;
export const REVEAL_MS = 11000;
const REACT_GAP_MS = 1200;
/** How many faces per seat are remembered for the reveal. */
const MAX_REACTS = 5;

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const lotCount = (seats: number) => (seats <= 4 ? 8 : seats === 5 ? 9 : 10);

export function newGame(seats: number, seed: number, now: number): Game {
  const rand = rng(seed);
  const n = lotCount(seats);
  const picked = shuffle(ITEMS, rand).slice(0, n);
  // The showpiece comes last: the dearest item, worth half as much again.
  let star = 0;
  picked.forEach((it, i) => { if (it.est > picked[star].est) star = i; });
  picked.push(picked.splice(star, 1)[0]);
  const lots: Lot[] = picked.map((it, i) => {
    const last = i === n - 1;
    const est = last ? Math.round((it.est * 1.5) / 10) * 10 : it.est;
    const facts = KINDS.map((k) => BY_KIND[k][Math.floor(rand() * BY_KIND[k].length)].id);
    // Every player gets one fact. Of the rest, one stays secret and the others are printed in
    // the catalogue for all to see.
    const order = shuffle(KINDS.map((_, k) => k), rand);
    const who = shuffle(Array.from({ length: seats }, (_, s) => s), rand);
    const know = facts.map(() => PUBLIC);
    order.forEach((k, j) => {
      if (j < seats) know[k] = who[j];
      else know[k] = j === order.length - 1 ? SECRET : PUBLIC;
    });
    return { no: LAST_LOT_NO - (n - 1 - i), item: it.id, est, facts, know, value: trueValue(est, facts), claims: [], reacts: [], winner: -1, price: 0 };
  });
  return {
    cash: Array.from({ length: seats }, () => START_CASH),
    lots, idx: 0, step: "intro", price: 0, leader: -1, bidCount: 0, bidders: [],
    stepAt: now, deadline: now + FIRST_INTRO_MS, window: WINDOW_MS,
    lastReact: Array.from({ length: seats }, () => 0),
  };
}

export const lot = (g: Game) => g.lots[g.idx];
/** The smallest raise on a lot. It grows with the price, so a bidding war can't crawl. */
export const stepSize = (est: number, price = 0) => Math.max(5, round5(Math.max(est, price) * 0.05));
export const openingBid = (est: number) => Math.max(10, round5(est * 0.2));
/** The lowest bid that counts right now. */
export function minBid(g: Game): number {
  const l = lot(g);
  return g.bidCount ? g.price + stepSize(l.est, g.price) : openingBid(l.est);
}
/** The fact this seat was told about the lot, or "" when it has none. */
export function clueOf(l: Lot, seat: number): string {
  const k = l.know.indexOf(seat);
  return k < 0 ? "" : l.facts[k];
}
export const publicFacts = (l: Lot) => l.facts.filter((_, k) => l.know[k] === PUBLIC);
/** What this seat can add up: the estimate, the public facts and its own clue. */
export function knownValue(l: Lot, seat: number): number {
  const mine = clueOf(l, seat);
  return l.est + publicFacts(l).reduce((n, f) => n + effect(l.est, f), 0) + (mine ? effect(l.est, mine) : 0);
}

type Result = { ok: true; ev: Ev[] } | { ok: false; err: string };
const fail = (err: string): Result => ({ ok: false, err });

export function bid(g: Game, seat: number, amount: number, now: number): Result {
  if (g.step !== "bid") return fail("not_now");
  if (seat < 0 || seat >= g.cash.length) return fail("bad");
  if (!Number.isInteger(amount) || amount % 5 !== 0) return fail("bad");
  if (seat === g.leader) return fail("leading");
  const min = minBid(g);
  if (amount < min) return fail("outbid");
  if (amount > g.cash[seat]) return fail("too_poor");
  const jump = amount >= min + 2 * stepSize(lot(g).est, g.price);
  g.price = amount;
  g.leader = seat;
  g.bidCount++;
  if (!g.bidders.includes(seat)) g.bidders.push(seat);
  // The hammer waits a little less each time, so a lot can't drag on.
  g.window = Math.max(WINDOW_MIN_MS, WINDOW_MS - 300 * (g.bidCount - 1));
  g.stepAt = now;
  g.deadline = now + g.window;
  return { ok: true, ev: [{ t: "bid", seat, amount, jump }] };
}

/** Say something about the lot, true or made up: any fact of the kind you were told about. */
export function claim(g: Game, seat: number, fact: string): Result {
  if (g.step !== "intro" && g.step !== "bid") return fail("not_now");
  const l = lot(g);
  const mine = clueOf(l, seat);
  const f = FACT[fact];
  if (!mine || !f || f.kind !== FACT[mine].kind) return fail("bad");
  if (l.claims.some((c) => c.seat === seat)) return fail("claimed");
  l.claims.push({ seat, fact });
  return { ok: true, ev: [{ t: "claim", seat, fact }] };
}

export function react(g: Game, seat: number, r: Reaction, now: number): Result {
  if (g.step === "reveal" || g.step === "over") return fail("not_now");
  if (seat < 0 || seat >= g.cash.length || !REACTIONS.includes(r)) return fail("bad");
  if (now - g.lastReact[seat] < REACT_GAP_MS) return fail("slow_down");
  g.lastReact[seat] = now;
  const l = lot(g);
  if (l.reacts.filter((x) => x.seat === seat).length < MAX_REACTS) l.reacts.push({ seat, r });
  return { ok: true, ev: [{ t: "react", seat, r }] };
}

function startLot(g: Game, i: number, now: number): Ev[] {
  g.idx = i;
  g.step = "intro";
  g.price = 0; g.leader = -1; g.bidCount = 0; g.bidders = [];
  g.window = WINDOW_MS;
  g.stepAt = now;
  g.deadline = now + INTRO_MS;
  return [{ t: "lot", i }];
}

/** Lets time pass: moves on by one step when its time is up. */
export function advance(g: Game, now: number): Ev[] {
  if (g.step === "over" || now < g.deadline) return [];
  const at = g.deadline;
  switch (g.step) {
    case "intro":
      g.step = "bid"; g.stepAt = at; g.deadline = at + OPEN_MS;
      return [{ t: "open" }];
    case "bid": {
      const l = lot(g);
      g.step = "sold"; g.stepAt = at;
      if (g.leader < 0) { g.deadline = at + PASSED_MS; return [{ t: "passed" }]; }
      l.winner = g.leader; l.price = g.price;
      g.cash[g.leader] -= g.price;
      g.deadline = at + SOLD_MS;
      return [{ t: "sold", seat: l.winner, price: l.price }];
    }
    case "sold":
      if (g.idx + 1 < g.lots.length) return startLot(g, g.idx + 1, at);
      g.step = "reveal"; g.idx = 0; g.stepAt = at; g.deadline = at + REVEAL_MS;
      return [{ t: "reveal", i: 0 }];
    case "reveal":
      return nextReveal(g, at);
  }
  return [];
}

/** The reveal moves on to the next lot (or to the final ranking). */
export function nextReveal(g: Game, now: number): Ev[] {
  if (g.step !== "reveal") return [];
  if (g.idx + 1 < g.lots.length) {
    g.idx++; g.stepAt = now; g.deadline = now + REVEAL_MS;
    return [{ t: "reveal", i: g.idx }];
  }
  g.step = "over"; g.stepAt = now; g.deadline = 0;
  return [{ t: "over" }];
}

export interface Standing {
  seat: number;
  cash: number;
  /** What the lots this seat bought are really worth. */
  value: number;
  worth: number;
  lots: number;
  lies: number;
  truths: number;
  /** The best and the worst deal: value minus price. */
  best: number;
  worst: number;
}

export const isLie = (l: Lot, c: { seat: number; fact: string }) => clueOf(l, c.seat) !== c.fact;

/** Everybody's fortune, richest first. */
export function standings(g: Game): Standing[] {
  const out: Standing[] = g.cash.map((cash, seat) => ({ seat, cash, value: 0, worth: cash, lots: 0, lies: 0, truths: 0, best: 0, worst: 0 }));
  for (const l of g.lots) {
    for (const c of l.claims) { if (isLie(l, c)) out[c.seat].lies++; else out[c.seat].truths++; }
    if (l.winner < 0) continue;
    const s = out[l.winner];
    s.value += l.value; s.worth += l.value; s.lots++;
    s.best = Math.max(s.best, l.value - l.price);
    s.worst = Math.min(s.worst, l.value - l.price);
  }
  return out.sort((a, b) => b.worth - a.worth || b.cash - a.cash || a.seat - b.seat);
}
