// An auction that plays itself, for the recording mode (record.ts): the computer bidders plus a
// scripted player in the "You" seat. It has no screen and only knows the time it is told, and
// everything random comes from one seed, so the same seed always gives the same auction.
import { BY_KIND, FACT, Reaction, effect, round5 } from "../shared/data";
import { Ev, Game, clueOf, isLie, knownValue, lot, minBid, rng, stepSize } from "../shared/game";
import { ClientMsg, RoomCore, newRoom } from "../shared/room";

/** How much faster than a normal auction the recorded one runs: a short video has no time to read. */
export const PACE = 2;
const ME = "recorded-player-0000";
const T0 = 1000;

export interface SceneDef { id: number; name: string; about: string; rivals: number }
export const SCENES: SceneDef[] = [
  { id: 0, name: "auction", about: "The end of an auction against three computer bidders: the last two lots are bid up and hammered down, then every lot is laid open and the fortunes are counted.", rivals: 3 },
  { id: 1, name: "bidding-war", about: "A full table of six fights over one lot: bids and paddles fly, the price jumps, the hammer counts going once, going twice, sold.", rivals: 5 },
  { id: 2, name: "bluff", about: "Bidders say things about a lot, true or made up, and pull faces; the player picks what to tell the table, then the bidding starts.", rivals: 4 },
  { id: 3, name: "lot-47", about: "The showpiece, Lot 47, goes under the hammer as the last lot, then the reveal and the final ranking.", rivals: 4 },
  { id: 4, name: "reveal", about: "After the last hammer every lot is laid open: its real value, who knew what, who lied, profit or loss, then the winner.", rivals: 3 },
];

/** What the scripted player is about to do. `id` changes with every new plan. */
export type Plan =
  | { id: number; kind: "bid"; at: number; amount: number }
  | { id: number; kind: "claim"; at: number; fact: string }
  | { id: number; kind: "face"; at: number; r: Reaction }
  | { id: number; kind: "next"; at: number }
  | { id: number; kind: "again"; at: number };

export interface Step { at: number; ev: Ev[] }

interface LotLog { introAt: number; openAt: number; firstBidAt: number; bids: number; jumps: number; mine: number; lies: number; said: boolean; firstClaimAt: number; mineClaimFirst: boolean }

export class Selfplay {
  core: RoomCore;
  /** The time of the latest thing that happened. */
  now = T0;
  seat = 0;
  private rand: () => number;
  private plans: Plan[] = [];
  private planId = 0;
  private lotKey = "";
  private bidKey = "";
  private revealKey = "";

  constructor(seed: number, rivals: number) {
    this.core = new RoomCore(newRoom("SOLO", T0), rng(seed));
    this.rand = rng(seed ^ 0x5bd1e995);
    this.core.join(ME, "Mia", T0);
    for (let i = 0; i < rivals; i++) this.core.handle(ME, { t: "bot" }, T0);
    this.core.handle(ME, { t: "start" }, T0);
    this.seat = this.core.s.seats.indexOf(ME);
    this.think();
  }

  get game(): Game { return this.core.s.game!; }
  view(ev: Ev[]) { return this.core.view(ME, ev, this.now); }
  pending(): readonly Plan[] { return this.plans; }
  /** The computer bidder (or the player) in a seat. */
  who(seat: number): string {
    const m = this.core.s.members.find((x) => x.pid === this.core.s.seats[seat]);
    return m?.bot ? m.bot[0].toUpperCase() + m.bot.slice(1) : "the player";
  }

  private between(a: number, b: number) { return Math.round(a + this.rand() * (b - a)); }
  private drop(kind: Plan["kind"]) { this.plans = this.plans.filter((p) => p.kind !== kind); }
  private add(p: { kind: Plan["kind"]; at: number; amount?: number; fact?: string; r?: Reaction }) {
    this.drop(p.kind);
    this.plans.push({ id: ++this.planId, ...p } as Plan);
  }

  /** Something changed: what does the player want to do next, and when? */
  private think() {
    const s = this.core.s, g = s.game;
    if (!g) return;
    const now = this.now, seat = this.seat;
    if (s.phase === "over") {
      this.drop("bid"); this.drop("claim"); this.drop("face"); this.drop("next");
      if (!this.plans.some((p) => p.kind === "again")) this.add({ kind: "again", at: now + 8000 * PACE });
      return;
    }
    if (g.step === "reveal") {
      const key = `${s.round}:${g.idx}`;
      if (this.revealKey !== key) { this.revealKey = key; this.add({ kind: "next", at: now + 4800 * PACE }); }
      return;
    }
    const l = lot(g);
    const clue = clueOf(l, seat);
    const key = `${s.round}:${g.idx}`;
    if (this.lotKey !== key) {
      this.lotKey = key;
      this.bidKey = "";
      this.plans = [];
      const good = clue ? FACT[clue].pct > 0 : false;
      if (clue && this.rand() < 0.6) {
        // Mostly the truth; now and then a good lot is talked down, or junk talked up.
        let fact = clue;
        if (this.rand() < 0.4) {
          const lies = BY_KIND[FACT[clue].kind].filter((f) => f.id !== clue && f.pct > 0 !== good);
          if (lies.length) fact = lies[Math.floor(this.rand() * lies.length)].id;
        }
        this.add({ kind: "claim", at: now + this.between(3200, 8200), fact });
      }
      if (this.rand() < 0.4) {
        const faces: Reaction[] = good ? ["smirk", "wow", "laugh"] : ["hmm", "yawn", "sweat"];
        this.add({ kind: "face", at: now + this.between(4000, 13000), r: faces[Math.floor(this.rand() * faces.length)] });
      }
    }
    if (g.step === "sold") { this.drop("bid"); this.drop("claim"); return; }
    if (g.step !== "bid") return;
    if (g.leader === seat) { this.drop("bid"); this.bidKey = `${key}:${g.bidCount}`; return; }
    if (this.bidKey === `${key}:${g.bidCount}`) return;
    this.bidKey = `${key}:${g.bidCount}`;
    this.drop("bid");
    // Bids up to what the estimate, the catalogue and the own clue add up to, and believes a
    // little of what the others say.
    let v = knownValue(l, seat);
    for (const c of l.claims) if (c.seat !== seat) v += 0.3 * effect(l.est, c.fact);
    const max = Math.min(round5(v * 0.96), g.cash[seat]);
    const min = minBid(g);
    if (min > max) return;
    let amount = min;
    const jump = min + 2 * stepSize(l.est, g.price);
    if (jump <= max && this.rand() < 0.2) amount = jump;
    const w = Math.min(g.deadline - g.stepAt, g.window);
    const wait = Math.min(this.between(1500, 4200), Math.max(400, w - 900));
    this.add({ kind: "bid", at: now + wait, amount });
  }

  private act(p: Plan) {
    const g = this.game;
    let msg: ClientMsg;
    switch (p.kind) {
      case "bid": msg = { t: "bid", lot: g.idx, amount: p.amount }; break;
      case "claim": msg = { t: "claim", lot: g.idx, fact: p.fact }; break;
      case "face": msg = { t: "react", r: p.r }; break;
      case "next": msg = { t: "next" }; break;
      case "again": msg = { t: "start" }; break;
    }
    this.core.handle(ME, msg, this.now);
  }

  /** Lets time pass up to `to`: one thing after the other, each at its own moment. */
  advance(to: number, each?: (s: Step) => void) {
    for (let guard = 0; guard < 100000; guard++) {
      const wake = this.core.wake(this.now) || Infinity;
      const mine = this.plans.reduce<Plan | null>((a, p) => (!a || p.at < a.at ? p : a), null);
      const next = Math.min(wake, mine ? mine.at : Infinity);
      if (next > to) return;
      this.now = Math.max(this.now, next);
      if (mine && mine.at <= wake) {
        this.plans = this.plans.filter((p) => p !== mine);
        this.act(mine);
      } else this.core.tick(this.now);
      const ev = this.core.flush();
      this.think();
      each?.({ at: this.now, ev });
    }
  }
}

export interface Chosen { scene: SceneDef; seed: number; startAt: number; score: number }

/** Plays one auction to its end and says where the scene would start and how good it would look. */
function rate(scene: SceneDef, seed: number): Chosen | null {
  const sp = new Selfplay(seed, scene.rivals);
  const g = sp.game, me = sp.seat;
  const logs: LotLog[] = g.lots.map(() => ({ introAt: 0, openAt: 0, firstBidAt: 0, bids: 0, jumps: 0, mine: 0, lies: 0, said: false, firstClaimAt: 0, mineClaimFirst: false }));
  logs[0].introAt = T0;
  let revealAt = 0, overAt = 0, done = false;
  for (let guard = 0; guard < 200 && !done; guard++) {
    sp.advance(sp.now + 60000, ({ at, ev }) => {
      if (done) return;
      for (const e of ev) {
        const live = g.step === "intro" || g.step === "bid" || g.step === "sold";
        const L = live ? logs[g.idx] : undefined;
        if (e.t === "lot") logs[e.i].introAt = at;
        else if (e.t === "open" && L) L.openAt = at;
        else if (e.t === "bid" && L) { L.firstBidAt ||= at; L.bids++; if (e.jump) L.jumps++; if (e.seat === me) L.mine++; }
        else if (e.t === "claim" && L) {
          if (!L.firstClaimAt) { L.firstClaimAt = at; L.mineClaimFirst = e.seat === me; }
          if (e.seat === me) L.said = true;
          else if (isLie(g.lots[g.idx], e)) L.lies++;
        }
        else if (e.t === "reveal" && e.i === 0) revealAt = at;
        else if (e.t === "over") { overAt = at; done = true; }
      }
    });
  }
  if (!done || !revealAt) return null;
  const n = g.lots.length, last = n - 1;
  const won = sp.core.s.winners.includes(me);
  const sold = g.lots.filter((l) => l.winner >= 0).length;
  const lead = (ms: number) => ms * PACE;
  let startAt = 0, score = 0;
  // The first bid has to come within two seconds of video.
  const slow = (L: LotLog) => !L.firstBidAt || L.firstBidAt - startAt > lead(2000);
  switch (scene.id) {
    case 0: {
      const from = n - 2;
      startAt = logs[from].openAt - lead(900);
      // The whole way to the final ranking has to fit into a fast-forward video.
      if (overAt - startAt > lead(84000) || slow(logs[from])) return null;
      for (let i = from; i < n; i++) score += logs[i].bids + 2 * logs[i].jumps + (g.lots[i].winner === me ? 5 : 0) - (g.lots[i].winner < 0 ? 30 : 0);
      if (won) score += 6;
      break;
    }
    case 1: {
      let best = -1, top = -1;
      for (let i = 1; i < last; i++) {
        const L = logs[i];
        const sc = L.bids + 2 * L.jumps + (L.mine ? 4 : 0) + (g.lots[i].winner < 0 ? -20 : 0);
        if (sc > top) { top = sc; best = i; }
      }
      if (best < 0 || logs[best].bids < 6) return null;
      startAt = logs[best].openAt - lead(700);
      if (slow(logs[best])) return null;
      score = top;
      break;
    }
    case 2: {
      let best = -1, top = -1;
      for (let i = 1; i < last; i++) {
        const L = logs[i];
        if (!L.lies || !L.said || L.bids < 3) continue;
        const sc = 6 * L.lies + L.bids + g.lots[i].claims.length * 2;
        if (sc > top) { top = sc; best = i; }
      }
      if (best < 0) return null;
      const L = logs[best];
      // Early enough to see the player open "Say something" when theirs is the first claim.
      startAt = Math.max(L.introAt + 200, L.firstClaimAt - lead(L.mineClaimFirst ? 2200 : 1200));
      score = top;
      break;
    }
    case 3: {
      const L = logs[last];
      if (g.lots[last].winner < 0) return null;
      startAt = L.openAt - lead(1000);
      if (slow(L)) return null;
      score = L.bids + 2 * L.jumps + (L.mine ? 3 : 0) + (g.lots[last].winner === me ? 6 : 0) + (won ? 6 : 0);
      break;
    }
    default: {
      startAt = revealAt;
      const lies = g.lots.reduce((k, l) => k + l.claims.filter((c) => isLie(l, c)).length, 0);
      const swings = g.lots.filter((l) => l.winner >= 0 && Math.abs(l.value - l.price) >= 60).length;
      score = 2 * lies + 2 * swings + sold + (won ? 8 : 0);
    }
  }
  return { scene, seed, startAt, score };
}

/** The best of a few auctions that all come from the seed: the one where this scene shows most. */
export function choose(sceneId: number, seed: number): Chosen {
  const scene = SCENES[((sceneId % SCENES.length) + SCENES.length) % SCENES.length];
  const rand = rng((Math.imul(seed | 0, 2654435761) ^ (scene.id * 0x9e3779b1)) >>> 0);
  let best: Chosen | null = null;
  for (let k = 0; k < 400 && (k < 40 || !best); k++) {
    const c = rate(scene, Math.floor(rand() * 2 ** 31));
    if (c && (!best || c.score > best.score)) best = c;
  }
  if (!best) throw new Error(`no auction found for scene ${scene.id}`);
  return best;
}

/** A line for the video makers about something that just happened, or "". */
export function moment(sp: Selfplay, e: Ev): { kind: string; text: string } | null {
  const g = sp.game;
  const item = (id: string) => id.replace(/-/g, " ");
  switch (e.t) {
    case "bid": return e.jump ? { kind: "jump", text: `${sp.who(e.seat)} jumps to ${e.amount}` } : null;
    case "claim": {
      const l = lot(g);
      return { kind: isLie(l, e) ? "lie" : "claim", text: `${sp.who(e.seat)} says something about the ${item(l.item)}${isLie(l, e) ? " (a lie)" : ""}` };
    }
    case "sold": { const l = lot(g); return { kind: "sold", text: `Lot ${l.no}, ${item(l.item)}, sold to ${sp.who(e.seat)} for ${e.price}` }; }
    case "passed": return { kind: "passed", text: "no bids, the lot is passed" };
    case "reveal": {
      const l = g.lots[e.i];
      if (l.winner < 0) return { kind: "reveal", text: `Lot ${l.no} laid open: unsold, worth ${l.value}` };
      const gain = l.value - l.price;
      return { kind: gain >= 0 ? "profit" : "loss", text: `Lot ${l.no} laid open: worth ${l.value}, ${sp.who(l.winner)} paid ${l.price} (${gain >= 0 ? "+" : ""}${gain})` };
    }
    case "over": return { kind: "winner", text: `the auction is over: ${sp.core.s.winners.map((w) => sp.who(w)).join(" and ")} has the biggest fortune` };
    default: return null;
  }
}
