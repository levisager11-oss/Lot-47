// A room: who is in it, the lobby, the running auction, the computer bidders and the clock. It
// only knows the time it is told, so it runs the same inside a Cloudflare Durable Object
// (online) and in the browser (solo). The whole state is one plain object that can be stored
// as JSON.
import { LEVEL, MAX_PLAYERS, MIN_PLAYERS, Reaction, RoundKind } from "./data";
import { BOT_IDS, BotId, Mind, act, nextAt, plan, think } from "./bot";
import {
  Ev, Game, Lot, Standing, Step, advance, bid, claim, clueOf, fallPlan, isLie, kindOf, lot, minBid, newGame, nextReveal, openingBid,
  publicFacts, react, standings, stepSize,
} from "./game";

/** A room without any player online is closed after this long. */
export const IDLE_MS = 5 * 60000;

export interface Member {
  /** The player's secret id (never sent to others). Bots: "bot:<id>". */
  pid: string;
  name: string;
  bot: BotId | "";
  on: boolean;
  wins: number;
  /** A person who left during an auction: their seat stays (and stays silent) until it is over. */
  gone?: boolean;
  /** What this player's game knows (LEVEL in data.ts); missing: the first version. */
  v?: number;
}

export interface RoomState {
  code: string;
  members: Member[];
  host: string;
  phase: "lobby" | "play" | "over";
  game: Game | null;
  /** pid of each player of the running auction, in seat order. */
  seats: string[];
  /** What each computer bidder has in mind (null for people). */
  minds: (Mind | null)[];
  round: number;
  /** Seats with the biggest fortune, once the auction is over. */
  winners: number[];
  idleSince: number;
  /** Since when the clock stands still (nobody is watching), or 0. */
  pausedAt: number;
  /** A name for the running auction, so a browser counts its result only once. */
  gid: string;
  /** What the running auction may use: the lowest level among the people at the table. */
  level?: number;
  /** The next auction is someone's very first: open bidding only. */
  guided?: boolean;
}

export type ClientMsg =
  | { t: "bot" }
  | { t: "kick"; i: number }
  | { t: "start" }
  | { t: "lobby" }
  | { t: "bid"; lot: number; amount: number }
  | { t: "claim"; lot: number; fact: string }
  | { t: "react"; r: Reaction }
  | { t: "next" }
  | { t: "leave" };

/** A lot as everyone may see it once it is over. */
export interface PastLot {
  no: number; item: string; est: number; winner: number; price: number;
  /** How it was sold (missing from older rooms: open bidding). */
  kind?: RoundKind;
  /** A sealed lot: every bid, highest first. */
  bids?: { seat: number; amount: number }[];
}
/** A lot with everything laid open. */
export interface OpenLot extends PastLot {
  facts: { id: string; who: number }[];
  value: number;
  claims: { seat: number; fact: string; lie: boolean }[];
  reacts: { seat: number; r: Reaction }[];
}

export interface GameView {
  /** A name for this auction (not its secrets), so its result is counted only once. */
  id: string;
  /** Your seat, or -1 when you only watch. */
  me: number;
  seats: { m: number; cash: number; lots: number }[];
  step: Step;
  idx: number;
  count: number;
  /** The lot on the table (while the auction runs). */
  lot: {
    no: number; item: string; est: number;
    /** Facts printed in the catalogue for all. */
    pub: string[];
    /** The fact only you were told. */
    clue: string;
    claims: { seat: number; fact: string }[];
    open: number;
    raise: number;
    /** How it is sold (missing from older rooms: open bidding). */
    kind?: RoundKind;
    /** Sealed bids: how many envelopes are in, and yours (0: none yet). */
    sealed?: { n: number; mine: number };
    /** Falling price: where it starts, the lowest it goes, and how much it drops how often. */
    fall?: { top: number; floor: number; drop: number; every: number };
    /** A sealed lot once the envelopes are open: every bid, highest first. */
    bids?: { seat: number; amount: number }[];
  } | null;
  price: number;
  leader: number;
  bidCount: number;
  min: number;
  stepAt: number;
  deadline: number;
  /** Lots that are over, without their secrets. */
  past: PastLot[];
  /** Lots laid open in the reveal. */
  shown: OpenLot[];
  final: Standing[] | null;
  winners: number[];
  /** The set the evening's sale is built around (2.0 rooms). */
  theme?: string;
}

export interface View {
  code: string;
  phase: RoomState["phase"];
  you: number;
  host: number;
  members: { name: string; bot: BotId | ""; on: boolean; wins: number; playing: boolean; gone: boolean }[];
  round: number;
  game: GameView | null;
  ev: Ev[];
  now: number;
  paused: boolean;
}

export function cleanName(name: unknown): string {
  const s = String(name ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
  return s || "Player";
}

export function newRoom(code: string, now: number): RoomState {
  return {
    code, members: [], host: "", phase: "lobby", game: null, seats: [], minds: [], round: 0, winners: [],
    idleSince: now, pausedAt: 0, gid: "",
  };
}

/** A sealed lot's bids, highest first (only once the envelopes are open). */
function sealedBids(l: Lot) {
  return (l.seals ?? []).map((amount, seat) => ({ seat, amount })).filter((b) => b.amount > 0)
    .sort((a, b) => b.amount - a.amount || l.sealAt![a.seat] - l.sealAt![b.seat] || a.seat - b.seat);
}
const past = (l: Lot): PastLot => {
  const p: PastLot = { no: l.no, item: l.item, est: l.est, winner: l.winner, price: l.price };
  if (l.kind) p.kind = l.kind;
  if (l.kind === "sealed") p.bids = sealedBids(l);
  return p;
};
const open = (l: Lot): OpenLot => ({
  ...past(l),
  facts: l.facts.map((id, k) => ({ id, who: l.know[k] })),
  value: l.value,
  claims: l.claims.map((c) => ({ ...c, lie: isLie(l, c) })),
  reacts: l.reacts,
});

/** What a lot of the new kinds shows: the box of sealed bids, or how its price falls. */
function lotExtras(l: Lot, me: number, step: Step) {
  const kind = kindOf(l);
  if (kind === "sealed") {
    const seals = l.seals ?? [];
    return step === "sold"
      ? { kind, bids: sealedBids(l) }
      : { kind, sealed: { n: seals.filter((x) => x > 0).length, mine: me >= 0 ? seals[me] ?? 0 : 0 } };
  }
  if (kind === "falling") return { kind, fall: fallPlan(l.est) };
  return l.kind ? { kind } : {};
}

export class RoomCore {
  /** What happened since the last flush (sent along with the next views). */
  ev: Ev[] = [];
  /** People the host removed: their connections are to be closed. */
  kicked: string[] = [];
  constructor(public s: RoomState, private rand: () => number = Math.random) {}

  private member(pid: string) { return this.s.members.find((m) => m.pid === pid); }
  private humans() { return this.s.members.filter((m) => !m.bot && !m.gone); }
  private present() { return this.s.members.filter((m) => !m.gone); }
  /** Takes someone out. While an auction's seats are still on show, a seated member only goes quiet. */
  private drop(m: Member) {
    const s = this.s;
    if (s.phase !== "lobby" && s.seats.includes(m.pid)) { m.gone = true; m.on = false; }
    else s.members = s.members.filter((x) => x !== m);
  }
  private watched() { return this.humans().some((m) => m.on); }

  /** A player comes in (or comes back). `v`: what their game knows (LEVEL in data.ts). */
  join(pid: string, name: string, now: number, v = 1): string | null {
    const s = this.s;
    let m = this.member(pid);
    if (m && m.gone) m.gone = false;
    if (!m) {
      if (this.present().length >= MAX_PLAYERS) {
        // A person takes a computer bidder's place, but not in the middle of an auction.
        const bot = s.phase === "play" ? undefined : this.present().find((x) => x.bot);
        if (!bot) return "full";
        this.drop(bot);
      }
      m = { pid, name: cleanName(name), bot: "", on: true, wins: 0 };
      s.members.push(m);
    }
    m.on = true;
    m.name = cleanName(name);
    if (v > 1) m.v = Math.min(LEVEL, Math.floor(v)); else delete m.v;
    const h = this.member(s.host);
    if (!h || h.bot || h.gone) s.host = pid;
    this.resume(now);
    return null;
  }

  setOn(pid: string, on: boolean, now: number) {
    const m = this.member(pid);
    if (!m) return;
    m.on = on;
    if (!this.watched()) { this.s.idleSince = now; this.pause(now); } else this.resume(now);
    this.pickHost();
  }

  /** Stops the clock: nobody is watching. */
  pause(now: number) {
    if (!this.s.pausedAt && this.s.phase === "play") this.s.pausedAt = now;
  }

  /** Starts the clock again, as if no time had passed. */
  resume(now: number) {
    const s = this.s, g = s.game;
    if (!s.pausedAt) return;
    const d = Math.max(0, now - s.pausedAt);
    s.pausedAt = 0;
    if (!g) return;
    g.stepAt += d;
    if (g.deadline) g.deadline += d;
    for (const m of s.minds) {
      if (!m) continue;
      for (const k of ["claimAt", "tellAt", "bidAt", "sweatAt"] as const) if (m[k]) m[k] += d;
    }
  }

  private pickHost() {
    const s = this.s;
    const h = this.member(s.host);
    if (h && !h.bot && !h.gone && h.on) return;
    const next = this.humans().find((m) => m.on) ?? this.humans()[0];
    if (next) s.host = next.pid;
  }

  private remove(pid: string, now: number) {
    const s = this.s;
    const m = this.member(pid);
    if (!m) return;
    this.drop(m);
    if (!this.watched()) { s.idleSince = now; this.pause(now); }
    this.pickHost();
  }

  /** Nobody is here any more (or hasn't been for a while): the room can be deleted. */
  dead(now: number): boolean {
    const h = this.humans();
    return !h.length || (!h.some((m) => m.on) && now - this.s.idleSince >= IDLE_MS);
  }

  handle(pid: string, msg: ClientMsg, now: number): string | null {
    const s = this.s;
    const m = this.member(pid);
    if (!m || m.gone || !msg || typeof msg !== "object") return "bad";
    const host = s.host === pid;
    const seat = s.seats.indexOf(pid);
    const g = s.game;
    switch (msg.t) {
      case "bot": {
        if (!host || s.phase === "play") return "not_allowed";
        if (this.present().length >= MAX_PLAYERS) return "full";
        const free = BOT_IDS.filter((id) => !s.members.some((x) => x.bot === id));
        if (!free.length) return "full";
        const id = free[Math.floor(this.rand() * free.length)];
        s.members.push({ pid: `bot:${id}`, name: id, bot: id, on: true, wins: 0 });
        return null;
      }
      case "kick": {
        if (!host || s.phase === "play") return "not_allowed";
        const k = Number.isInteger(msg.i) ? s.members[msg.i] : undefined;
        if (!k || k.gone || k.pid === pid) return "bad";
        this.drop(k);
        if (!k.bot) this.kicked.push(k.pid);
        return null;
      }
      case "start":
        if (!host || s.phase === "play") return "not_allowed";
        if (this.seated().length < MIN_PLAYERS) return "need_players";
        this.start(now);
        return null;
      case "lobby":
        if (!host || s.phase !== "over") return "not_allowed";
        this.toLobby();
        return null;
      case "leave":
        this.remove(pid, now);
        return null;
      case "bid": case "claim": case "react": case "next": {
        if (s.phase !== "play" || !g) return "not_now";
        if (s.pausedAt) return "not_now";
        this.tick(now);
        if (msg.t === "next") {
          if (!host) return "not_allowed";
          if (g.step !== "reveal") return "not_now";
          this.ev.push(...nextReveal(g, now));
          this.settle(now);
          return null;
        }
        if (seat < 0) return "not_playing";
        if (g.step === "reveal" || g.step === "over") return "not_now";
        if (msg.t !== "react" && msg.lot !== g.idx) return "not_now";
        const r = msg.t === "bid" ? bid(g, seat, msg.amount, now) : msg.t === "claim" ? claim(g, seat, String(msg.fact)) : react(g, seat, msg.r, now);
        if (!r.ok) return r.err;
        this.ev.push(...r.ev);
        this.settle(now);
        return null;
      }
    }
    return "bad";
  }

  private toLobby() {
    const s = this.s;
    s.phase = "lobby"; s.game = null; s.seats = []; s.minds = []; s.winners = [];
    s.members = s.members.filter((x) => !x.gone);
  }

  /** Who gets a seat when an auction starts: everyone who is here (people who closed the game watch). */
  private seated() { return this.present().filter((m) => m.bot || m.on); }

  private start(now: number) {
    const s = this.s;
    s.members = s.members.filter((m) => !m.gone);
    s.seats = this.seated().slice(0, MAX_PLAYERS).map((m) => m.pid);
    s.gid = Math.floor(this.rand() * 2 ** 40).toString(36);
    // New lots and rounds only when everyone at the table has a game that knows them.
    const people = s.seats.map((pid) => this.member(pid)!).filter((m) => !m.bot);
    s.level = Math.min(LEVEL, ...people.map((m) => m.v ?? 1));
    const guided = !!s.guided;
    s.guided = false;
    s.game = newGame(s.seats.length, Math.floor(this.rand() * 2 ** 31), now, { level: s.level, guided });
    s.minds = s.seats.map(() => null);
    s.phase = "play";
    s.winners = [];
    s.pausedAt = 0;
    s.round++;
    this.ev = [{ t: "lot", i: 0 }];
    this.settle(now);
  }

  private botOf(seat: number): BotId | "" {
    return this.member(this.s.seats[seat])?.bot ?? "";
  }

  /** After anything changed: the computer bidders think, and the auction may be over. */
  private settle(now: number) {
    const s = this.s, g = s.game;
    if (!g) return;
    if (g.step === "over" && s.phase === "play") {
      s.phase = "over";
      const st = standings(g);
      s.winners = st.filter((x) => x.worth === st[0].worth).map((x) => x.seat);
      for (const w of s.winners) { const m = this.member(s.seats[w]); if (m) m.wins++; }
      this.pickHost();
    }
    const live = g.step === "intro" || g.step === "bid";
    s.seats.forEach((_, seat) => {
      const id = this.botOf(seat);
      if (!id) return;
      if (!live) { s.minds[seat] = null; return; }
      let m = s.minds[seat];
      if (!m || m.lot !== g.idx) m = s.minds[seat] = think(id, g, seat, now, this.rand);
      plan(id, g, seat, m, now, this.rand);
    });
  }

  /** The next thing a computer bidder wants to do: when, and who. */
  private nextBot(): { at: number; seat: number } | null {
    let best: { at: number; seat: number } | null = null;
    this.s.minds.forEach((m, seat) => {
      const at = m ? nextAt(m) : 0;
      if (at && (!best || at < best.at)) best = { at, seat };
    });
    return best;
  }

  /** When tick() has to be called next, or 0. */
  wake(now: number): number {
    const s = this.s, g = s.game;
    let t = 0;
    if (s.phase === "play" && g && !s.pausedAt) {
      t = g.deadline;
      const b = this.nextBot();
      if (b && (!t || b.at < t)) t = b.at;
    }
    if (!this.watched()) {
      const idle = s.idleSince + IDLE_MS;
      t = t ? Math.min(t, idle) : idle;
    }
    return t ? Math.max(t, now + 1) : 0;
  }

  /** Lets time pass, one thing after the other, each at its own moment. */
  tick(now: number) {
    const s = this.s, g = s.game;
    if (s.phase !== "play" || !g || s.pausedAt) return;
    for (let guard = 0; guard < 500; guard++) {
      const b = this.nextBot();
      const due = g.step !== "over" && g.deadline <= now ? g.deadline : 0;
      if (b && b.at <= now && (!due || b.at < due)) {
        const id = this.botOf(b.seat), m = s.minds[b.seat]!;
        if (!id) { s.minds[b.seat] = null; continue; }
        for (const a of act(id, g, b.seat, m, b.at, this.rand)) {
          const r = a.t === "bid" ? bid(g, b.seat, a.amount, b.at) : a.t === "claim" ? claim(g, b.seat, a.fact) : react(g, b.seat, a.r, b.at);
          if (r.ok) this.ev.push(...r.ev);
        }
        this.settle(b.at);
      } else if (due) {
        this.ev.push(...advance(g, now));
        this.settle(due);
      } else break;
      if (s.phase !== "play") break;
    }
  }

  /** Takes the events collected since the last call. */
  flush(): Ev[] {
    const ev = this.ev;
    this.ev = [];
    return ev;
  }

  view(pid: string, ev: Ev[], now: number): View {
    const s = this.s, g = s.game;
    let game: GameView | null = null;
    if (g) {
      const me = s.seats.indexOf(pid);
      const live = g.step === "intro" || g.step === "bid" || g.step === "sold";
      const l = lot(g);
      const done = live ? g.lots.slice(0, g.step === "sold" ? g.idx + 1 : g.idx) : g.lots;
      const shown = g.step === "over" ? g.lots : g.step === "reveal" ? g.lots.slice(0, g.idx + 1) : [];
      game = {
        id: s.gid,
        me,
        seats: g.cash.map((cash, i) => ({
          m: s.members.findIndex((m) => m.pid === s.seats[i]),
          cash,
          lots: g.lots.filter((x) => x.winner === i).length,
        })),
        step: g.step, idx: g.idx, count: g.lots.length,
        lot: live ? {
          no: l.no, item: l.item, est: l.est, pub: publicFacts(l), clue: me >= 0 ? clueOf(l, me) : "",
          claims: l.claims, open: openingBid(l.est), raise: stepSize(l.est, g.price),
          ...lotExtras(l, me, g.step),
        } : null,
        price: g.price, leader: g.leader, bidCount: g.bidCount, min: live ? minBid(g) : 0,
        stepAt: g.stepAt, deadline: g.deadline,
        past: done.map(past), shown: shown.map(open),
        final: g.step === "over" ? standings(g) : null,
        winners: s.winners,
      };
      if (g.theme) game.theme = g.theme;
    }
    return {
      code: s.code, phase: s.phase,
      you: s.members.findIndex((m) => m.pid === pid),
      host: s.members.findIndex((m) => m.pid === s.host),
      members: s.members.map((m) => ({ name: m.name, bot: m.bot, on: m.on, wins: m.wins, playing: s.seats.includes(m.pid), gone: !!m.gone })),
      round: s.round, game, ev, now, paused: !!s.pausedAt,
    };
  }
}
