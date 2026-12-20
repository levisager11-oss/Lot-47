// The computer bidders. Each has a way of bidding, a way of talking about a lot, and a tell:
// something they tend to do when their clue is good or bad. The tells are what a solo player
// learns to read.
import { BY_KIND, FACT, Reaction, effect, round5 } from "./data";
import { Game, clueOf, fallPlan, fallPrice, kindOf, knownValue, lot, minBid, openingBid, stepSize } from "./game";

export const BOT_IDS = ["finch", "vex", "dot", "moth", "brine", "zero"] as const;
export type BotId = (typeof BOT_IDS)[number];

interface Persona {
  /** The share of what they think a lot is worth that they pay at most. */
  margin: number;
  /** How much they believe what others say about a lot (0 to 1). */
  trust: number;
  /** How far a bidding war pulls them past their limit, as a share of the estimate. */
  chase: number;
  /** Keeps money back for later lots. */
  saver: boolean;
  /** Sealed bids: the share of their limit they write in the envelope. */
  shade: number;
  /** Falling price: they call when the price is down to this share of their limit. */
  nerve: number;
}

const PERSONA: Record<BotId, Persona> = {
  finch: { margin: 0.86, trust: 0.4, chase: 0, saver: false, shade: 0.8, nerve: 0.9 },
  vex: { margin: 0.87, trust: 0.1, chase: 0.04, saver: true, shade: 0.74, nerve: 0.82 },
  dot: { margin: 0.92, trust: 0.5, chase: 0.08, saver: false, shade: 0.88, nerve: 0.96 },
  moth: { margin: 0.83, trust: 0, chase: 0, saver: false, shade: 0.72, nerve: 0.84 },
  brine: { margin: 0.93, trust: 0.6, chase: 0.15, saver: false, shade: 0.9, nerve: 1 },
  zero: { margin: 0.88, trust: 0.2, chase: 0, saver: true, shade: 0.8, nerve: 0.88 },
};

/** What a bot has in mind for the lot on the table. */
export interface Mind {
  lot: number;
  /** A little luck in the estimate, fixed for the lot (coins). */
  noise: number;
  /** Bids up to here to push the price, whatever the lot is worth (0: not this time). */
  shill: number;
  chased: boolean;
  claimAt: number;
  claim: string;
  tellAt: number;
  tell: Reaction | "";
  /** When the bot looks at the price next (0: nothing planned). */
  bidAt: number;
  /** The number of bids it has seen. */
  seen: number;
  /** A nervous look while leading a lot it doesn't want. */
  sweatAt: number;
  sweated: boolean;
  laughed: boolean;
  /** Sealed bids and falling prices: the moment to act is already planned. */
  planned?: boolean;
}

export type BotAction =
  | { t: "bid"; amount: number }
  | { t: "claim"; fact: string }
  | { t: "react"; r: Reaction };

const share = (rand: () => number, a: number, b: number) => a + rand() * (b - a);
/** A time span in whole milliseconds. */
const between = (rand: () => number, a: number, b: number) => Math.round(a + rand() * (b - a));

/** A made-up fact of the same kind as the clue, good news (dir 1) or bad news (dir -1). */
function lie(clue: string, dir: 1 | -1, rand: () => number): string {
  const kind = BY_KIND[FACT[clue].kind].filter((f) => f.id !== clue && Math.sign(f.pct) === dir);
  return kind.length ? kind[Math.floor(rand() * kind.length)].id : clue;
}

/** A new lot comes up: what the bot plans to say and show. */
export function think(id: BotId, g: Game, seat: number, now: number, rand: () => number): Mind {
  const l = lot(g);
  const clue = clueOf(l, seat);
  const pct = clue ? FACT[clue].pct : 0;
  const good = pct > 0;
  const m: Mind = {
    lot: g.idx, noise: round5(share(rand, -0.05, 0.05) * l.est), shill: 0, chased: false,
    claimAt: 0, claim: "", tellAt: 0, tell: "", bidAt: 0, seen: -1, sweatAt: 0, sweated: false, laughed: false,
  };
  const say = (fact: string) => { m.claim = fact; m.claimAt = now + between(rand, 3000, 11000); };
  const show = (r: Reaction) => { m.tell = r; m.tellAt = now + between(rand, 2000, 7000); };
  if (!clue) return m;
  switch (id) {
    case "finch":
      // Honest to a fault, and frowns at bad news.
      if (rand() < 0.7) say(clue);
      if (!good && rand() < 0.8) show("hmm");
      else if (good && rand() < 0.08) show("hmm");
      break;
    case "vex":
      // Talks a good lot down, and can't quite hide her smirk when she does.
      if (good && rand() < 0.75) {
        say(lie(clue, -1, rand));
        if (rand() < 0.85) { m.tell = "smirk"; m.tellAt = m.claimAt + between(rand, 500, 1800); }
      } else if (!good && rand() < 0.5) say(clue);
      else if (rand() < 0.06) show("smirk");
      break;
    case "dot":
      // Can't hide her excitement, or her boredom.
      if (pct >= 25 && rand() < 0.9) show("wow");
      else if (pct <= -20 && rand() < 0.85) show("yawn");
      else if (rand() < 0.05) show(rand() < 0.5 ? "wow" : "yawn");
      break;
    case "moth":
      // Praises junk and bids it up, then leaves someone else holding it.
      if (!good && rand() < 0.8) {
        say(lie(clue, 1, rand));
        if (pct <= -20 && rand() < 0.75) m.shill = round5(l.est * share(rand, 0.4, 0.58));
      } else if (good && rand() < 0.2) say(lie(clue, -1, rand));
      break;
    case "brine":
      // Boasts about good lots and keeps quiet about bad ones.
      if (good && rand() < 0.7) say(clue);
      if (rand() < 0.08) show("laugh");
      break;
    case "zero":
      // Says nothing, shows nothing. Only her timing gives her away.
      break;
  }
  return m;
}

/** The most this bot pays for the lot right now. */
export function limit(id: BotId, g: Game, seat: number, m: Mind): number {
  const p = PERSONA[id], l = lot(g);
  let v = knownValue(l, seat) + m.noise;
  for (const c of l.claims) if (c.seat !== seat) v += p.trust * effect(l.est, c.fact);
  let max = round5(v * p.margin);
  if (m.chased) max += round5(l.est * p.chase);
  let cash = g.cash[seat];
  // Savers keep some money for what is still to come, except near the end.
  const left = g.lots.length - 1 - g.idx;
  if (p.saver && left >= 2) cash = round5(cash * 0.6);
  return Math.max(0, Math.min(max, cash));
}

/** How long this bot waits before it answers a bid. */
function delay(id: BotId, g: Game, seat: number, m: Mind, rand: () => number): number {
  const clue = clueOf(lot(g), seat);
  const pct = clue ? FACT[clue].pct : 0;
  // Before the first bid the hammer waits longer; nobody plans around that.
  const w = Math.min(g.deadline - g.stepAt, g.window);
  const late = Math.max(600, w - between(rand, 1300, 2600));
  let d: number;
  switch (id) {
    case "finch": d = between(rand, 2600, 5200); break;
    case "vex": d = late; break;
    case "dot": d = between(rand, 1500, 3200); break;
    case "moth": d = m.shill ? between(rand, 1600, 3200) : pct > 0 ? Math.round(w * share(rand, 0.6, 0.8)) : between(rand, 3000, 5500); break;
    case "brine": d = between(rand, 2000, 4500); break;
    // Fast when she likes the lot, slow when she doesn't.
    case "zero": d = pct > 0 ? between(rand, 1200, 2200) : between(rand, 5000, 7000); break;
  }
  return Math.min(d, Math.max(400, w - 800));
}

/** Falling price: the price at which this bot calls, or 0 when it never would. */
function callAt(id: BotId, g: Game, seat: number, m: Mind): number {
  const l = lot(g);
  const want = round5(limit(id, g, seat, m) * PERSONA[id].nerve);
  return want >= fallPlan(l.est).floor ? want : 0;
}

/** Falling price: when the price comes down to `price` (and the bot has seen it). */
function fallWhen(id: BotId, g: Game, seat: number, price: number, now: number, rand: () => number): number {
  const l = lot(g), f = fallPlan(l.est);
  const ticks = Math.max(0, Math.ceil((f.top - price) / f.drop));
  const clue = clueOf(l, seat);
  // Zero pounces on a lot she likes and dithers over one she doesn't: her tell again.
  const react = id === "zero" ? (clue && FACT[clue].pct > 0 ? between(rand, 120, 350) : between(rand, 900, 1500)) : between(rand, 250, 1100);
  const at = Math.max(now, g.stepAt + ticks * f.every) + react;
  return at < g.deadline ? at : 0;
}

/** Something on the table changed: plan when to look at the price again. */
export function plan(id: BotId, g: Game, seat: number, m: Mind, now: number, rand: () => number) {
  if (g.step !== "bid") { m.bidAt = 0; m.sweatAt = 0; return; }
  const kind = kindOf(lot(g));
  if (kind === "sealed") {
    // One envelope, written some time while the box is open.
    if (m.planned) return;
    m.planned = true;
    const clue = clueOf(lot(g), seat);
    const good = !!clue && FACT[clue].pct > 0;
    const w = g.deadline - now;
    m.bidAt = now + (id === "zero" ? (good ? between(rand, 1200, 2600) : between(rand, w - 5000, w - 2200)) : between(rand, 2500, Math.max(3000, w - 2500)));
    return;
  }
  if (kind === "falling") {
    if (g.leader >= 0) { m.bidAt = 0; return; }
    if (m.planned) return;
    m.planned = true;
    const at = callAt(id, g, seat, m);
    m.bidAt = at ? fallWhen(id, g, seat, at, now, rand) : 0;
    return;
  }
  if (m.seen === g.bidCount) return;
  m.seen = g.bidCount;
  m.sweatAt = 0;
  if (g.leader === seat) {
    m.bidAt = 0;
    // Moth gets nervous when nobody takes a bad lot off his hands.
    const clue = clueOf(lot(g), seat);
    if (id === "moth" && !m.sweated && clue && FACT[clue].pct < 0) m.sweatAt = now + between(rand, 3500, 5500);
    return;
  }
  m.bidAt = now + delay(id, g, seat, m, rand);
}

/** The next moment this bot wants to do something, or 0. */
export function nextAt(m: Mind): number {
  let t = 0;
  for (const x of [m.claimAt, m.tellAt, m.bidAt, m.sweatAt]) if (x && (!t || x < t)) t = x;
  return t;
}

/** What the bot does at this moment (its plans that are due), in order. */
export function act(id: BotId, g: Game, seat: number, m: Mind, now: number, rand: () => number): BotAction[] {
  const out: BotAction[] = [];
  const p = PERSONA[id], l = lot(g);
  if (m.claimAt && now >= m.claimAt) {
    m.claimAt = 0;
    if (m.claim) out.push({ t: "claim", fact: m.claim });
  }
  if (m.tellAt && now >= m.tellAt) {
    m.tellAt = 0;
    if (m.tell) out.push({ t: "react", r: m.tell });
  }
  if (m.sweatAt && now >= m.sweatAt) {
    m.sweatAt = 0;
    if (g.step === "bid" && g.leader === seat && rand() < 0.85) { m.sweated = true; out.push({ t: "react", r: "sweat" }); }
  }
  const kind = kindOf(l);
  if (m.bidAt && now >= m.bidAt && kind === "sealed") {
    m.bidAt = 0;
    if (g.step === "bid") {
      const amount = round5(limit(id, g, seat, m) * p.shade * share(rand, 0.94, 1.04));
      if (amount >= openingBid(l.est) && amount <= g.cash[seat]) out.push({ t: "bid", amount });
    }
  } else if (m.bidAt && now >= m.bidAt && kind === "falling") {
    m.bidAt = 0;
    if (g.step === "bid" && g.leader < 0) {
      // Look again: what was said since may have changed the bot's mind.
      const want = callAt(id, g, seat, m), price = fallPrice(l.est, g.stepAt, now);
      if (want && price <= want && price <= g.cash[seat]) out.push({ t: "bid", amount: price });
      else if (want) m.bidAt = fallWhen(id, g, seat, want, now + 1, rand);
    }
  } else if (m.bidAt && now >= m.bidAt) {
    m.bidAt = 0;
    if (g.step === "bid" && g.leader !== seat) {
      const min = minBid(g), st = stepSize(l.est, g.price);
      let max = limit(id, g, seat, m);
      // A bidding war: some can't let go.
      if (min > max && !m.chased && p.chase > 0 && g.bidders.filter((s) => s !== seat).length >= 2 && g.bidders.includes(seat) && rand() < 0.7) {
        m.chased = true;
        max = limit(id, g, seat, m);
        if (id === "brine" && !m.laughed && min <= max && rand() < 0.8) { m.laughed = true; out.push({ t: "react", r: "laugh" }); }
      }
      // Pushing the price of a lot he doesn't want: only early, and never with money he needs.
      const push = m.shill && g.bidCount < 5 ? Math.min(m.shill, round5(g.cash[seat] * 0.5)) : 0;
      const top = Math.max(max, push);
      if (min <= top && min <= g.cash[seat]) {
        let amount = min;
        const clue = clueOf(l, seat);
        const pct = clue ? FACT[clue].pct : 0;
        // Big raises: Dot when she is excited, Brine whenever he feels like it.
        const jump = id === "dot" ? (pct >= 25 ? 3 : 0) : id === "brine" ? (rand() < 0.4 ? 2 : 0) : id === "finch" ? 0 : rand() < 0.12 ? 1 : 0;
        if (jump) amount = Math.min(min + jump * st, top, g.cash[seat]);
        amount -= amount % 5;
        out.push({ t: "bid", amount: Math.max(min, amount) });
      }
    }
  }
  return out;
}
