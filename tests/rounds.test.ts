// 2.0: the new lots, facts and kinds of rounds, and how rooms decide who gets them.
import { describe, expect, it } from "vitest";
import { ALL_KINDS, FACT, FACTS_PER_LOT, ITEM, ITEMS, LEVEL, SETS, SET_ITEMS, START_CASH } from "../src/shared/data";
import {
  Game, PUBLIC, SEAL_MS, advance, bid, fallMs, fallPlan, fallPrice, kindOf, lot, newGame, openingBid,
} from "../src/shared/game";
import { RoomCore, newRoom } from "../src/shared/room";
import { rng } from "../src/shared/game";
import { play } from "./helpers";

const A = "aaaaaaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbbbbbb", C = "cccccccccccccccccccc";

/** A level-2 auction moved on to the first lot of a kind, its bidding open. */
function at(kind: string, seats = 4): Game {
  for (let seed = 1; seed < 500; seed++) {
    const g = newGame(seats, seed, 0, { level: 2 });
    const i = g.lots.findIndex((l) => kindOf(l) === kind);
    if (i < 0) continue;
    g.idx = i; g.step = "intro"; g.deadline = 1000;
    advance(g, 1000);
    return g;
  }
  throw new Error(`no ${kind} lot`);
}

describe("the new lots", () => {
  it("puts every item in exactly one set, with a rarity, and has a picture's worth of names", () => {
    expect(ITEMS.length).toBe(66);
    expect(ITEMS.filter((i) => i.v2).length).toBe(24);
    for (const s of SETS) expect(SET_ITEMS[s].length).toBeGreaterThanOrEqual(4);
    expect(SETS.reduce((n, s) => n + SET_ITEMS[s].length, 0)).toBe(ITEMS.length);
    for (const k of ALL_KINDS) {
      const f = Object.values(FACT).filter((x) => x.kind === k);
      expect(f.filter((x) => x.pct > 0).length, k).toBeGreaterThanOrEqual(2);
      expect(f.filter((x) => x.pct < 0).length, k).toBeGreaterThanOrEqual(2);
    }
  });
  it("deals a classic auction exactly as before for older games", () => {
    for (let seed = 1; seed < 40; seed++) {
      const g = newGame(4, seed, 0);
      expect(g.theme).toBeUndefined();
      for (const l of g.lots) {
        expect(ITEM[l.item].v2).toBeUndefined();
        expect(l.kind).toBeUndefined();
        expect(l.facts.map((f) => FACT[f].kind)).toEqual(["age", "state", "past", "maker", "stuff", "buzz"]);
      }
    }
  });
  it("builds a 2.0 evening around a set, with special rounds in the middle", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed < 200; seed++) {
      const g = newGame(3 + (seed % 4), seed, 0, { level: 2 });
      expect(SETS).toContain(g.theme);
      expect(g.lots.filter((l) => ITEM[l.item].set === g.theme).length).toBe(3);
      expect(new Set(g.lots.map((l) => l.item)).size).toBe(g.lots.length);
      expect(kindOf(g.lots[0])).toBe("live");
      expect(kindOf(g.lots[g.lots.length - 1])).toBe("live");
      const special = g.lots.filter((l) => kindOf(l) !== "live");
      expect(special.length).toBeGreaterThanOrEqual(2);
      expect(special.length).toBeLessThanOrEqual(4);
      expect(new Set(special.map(kindOf)).size).toBeGreaterThanOrEqual(2);
      for (const l of g.lots) {
        kinds.add(kindOf(l));
        expect(l.facts.length).toBe(FACTS_PER_LOT);
        expect(new Set(l.facts.map((f) => FACT[f].kind)).size).toBe(FACTS_PER_LOT);
        if (kindOf(l) === "mystery") expect(l.know.includes(PUBLIC)).toBe(false);
      }
    }
    expect([...kinds].sort()).toEqual(["falling", "live", "mystery", "sealed"]);
  });
  it("keeps a first game to open bidding", () => {
    for (let seed = 1; seed < 30; seed++) expect(newGame(4, seed, 0, { level: 2, guided: true }).lots.every((l) => kindOf(l) === "live")).toBe(true);
  });
  it("brings rare items up less often than common ones", () => {
    const count: Record<string, number> = { common: 0, rare: 0, legend: 0 };
    for (let seed = 1; seed < 600; seed++) for (const l of newGame(4, seed, 0, { level: 2 }).lots) count[ITEM[l.item].rarity]++;
    const per = (r: string) => count[r] / ITEMS.filter((i) => i.rarity === r).length;
    expect(per("common")).toBeGreaterThan(per("rare"));
    expect(per("rare")).toBeGreaterThan(per("legend"));
    expect(count.legend).toBeGreaterThan(0);
  });
});

describe("sealed bids", () => {
  it("keeps bids secret until the box opens, then sells to the highest (the earlier on a tie)", () => {
    const g = at("sealed");
    const l = lot(g);
    expect(g.deadline - g.stepAt).toBe(SEAL_MS);
    expect(bid(g, 0, openingBid(l.est) - 5, 1100)).toEqual({ ok: false, err: "outbid" });
    expect(bid(g, 0, START_CASH + 5, 1100)).toEqual({ ok: false, err: "too_poor" });
    expect(bid(g, 0, 100, 1100)).toEqual({ ok: true, ev: [{ t: "seal", seat: 0, again: false }] });
    expect(bid(g, 1, 140, 1200).ok).toBe(true);
    expect(bid(g, 2, 140, 1300).ok).toBe(true);
    expect(bid(g, 0, 150, 1400)).toEqual({ ok: true, ev: [{ t: "seal", seat: 0, again: true }] });
    expect(g.leader).toBe(-1);
    const ev = advance(g, g.deadline);
    expect(ev).toEqual([
      { t: "sealed", bids: [{ seat: 0, amount: 150 }, { seat: 1, amount: 140 }, { seat: 2, amount: 140 }] },
      { t: "sold", seat: 0, price: 150 },
    ]);
    expect(g.cash[0]).toBe(START_CASH - 150);
  });
  it("passes a lot nobody bid on", () => {
    const g = at("sealed");
    expect(advance(g, g.deadline)).toEqual([{ t: "sealed", bids: [] }, { t: "passed" }]);
  });
});

describe("falling prices", () => {
  it("drops step by step to the floor, and the first call takes it at the price of the moment", () => {
    const g = at("falling");
    const l = lot(g), f = fallPlan(l.est);
    expect(g.deadline - g.stepAt).toBe(fallMs(l.est));
    expect(fallPrice(l.est, g.stepAt, g.stepAt)).toBe(f.top);
    expect(fallPrice(l.est, g.stepAt, g.stepAt + f.every)).toBe(f.top - f.drop);
    expect(fallPrice(l.est, g.stepAt, g.deadline)).toBe(f.floor);
    const t = g.stepAt + 10 * f.every + 5, price = f.top - 10 * f.drop;
    expect(bid(g, 1, price - 2 * f.drop, t).ok).toBe(false);
    // A call made a moment ago (one step dearer) still counts, at today's price.
    expect(bid(g, 1, price + f.drop, t)).toEqual({ ok: true, ev: [{ t: "bid", seat: 1, amount: price, jump: false }] });
    expect(bid(g, 2, price, t + 1)).toEqual({ ok: false, err: "outbid" });
    expect(advance(g, t)).toEqual([{ t: "sold", seat: 1, price }]);
  });
  it("passes when nobody calls", () => {
    const g = at("falling");
    expect(advance(g, g.deadline)).toEqual([{ t: "passed" }]);
  });
});

describe("rooms and older games", () => {
  function room(levels: number[], seed = 3) {
    const core = new RoomCore(newRoom("ROOM", 0), rng(seed));
    [A, B, C].slice(0, levels.length).forEach((pid, i) => core.join(pid, `P${i}`, 0, levels[i]));
    while (core.s.members.length < 3) core.handle(A, { t: "bot" }, 0);
    core.handle(A, { t: "start" }, 0);
    return core;
  }
  it("only deals the new content when everyone at the table has a game that knows it", () => {
    expect(room([LEVEL, 1]).s.game!.theme).toBeUndefined();
    expect(room([LEVEL]).s.game!.theme).toBeDefined();
    expect(room([LEVEL, LEVEL]).s.game!.theme).toBeDefined();
    // A game from before 2.0 says nothing (the join without v): classic.
    expect(room([1]).s.game!.theme).toBeUndefined();
  });
  it("shows a sealed lot's bids only once the box is open", () => {
    for (let seed = 1; seed < 80; seed++) {
      const core = room([LEVEL, LEVEL], seed);
      const g = core.s.game!;
      const i = g.lots.findIndex((l) => kindOf(l) === "sealed");
      if (i < 0) continue;
      let now = 0;
      while (g.idx < i || g.step !== "bid") { now = core.wake(now); core.tick(now); }
      expect(core.handle(A, { t: "bid", lot: i, amount: 300 }, now)).toBe(null);
      const v = core.view(B, [], now);
      expect(v.game!.lot!.sealed!.n).toBeGreaterThanOrEqual(1);
      expect(v.game!.lot!.sealed!.mine).toBe(0);
      expect(JSON.stringify(v)).not.toContain("300");
      expect(core.view(A, [], now).game!.lot!.sealed!.mine).toBe(300);
      while (g.step === "bid") { now = core.wake(now); core.tick(now); }
      const after = core.view(B, [], now).game!;
      expect(after.lot!.bids![0].amount).toBeGreaterThanOrEqual(300);
      expect(after.past[i].bids!.length).toBeGreaterThanOrEqual(1);
      return;
    }
    throw new Error("no sealed lot");
  });
  it("plays whole 2.0 auctions to the end, the money adding up", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const o = play(2 + (seed % 4), seed, undefined, LEVEL);
      expect(o.game.step).toBe("over");
      expect(o.game.lots.some((l) => kindOf(l) !== "live")).toBe(true);
      for (const c of o.game.cash) expect(c).toBeGreaterThanOrEqual(0);
      for (let s = 0; s < o.game.cash.length; s++) {
        expect(o.game.cash[s]).toBe(START_CASH - o.game.lots.filter((l) => l.winner === s).reduce((n, l) => n + l.price, 0));
      }
      expect(o.ms).toBeLessThan(16 * 60000);
      // The computer bidders take part in every kind of round.
      for (const l of o.game.lots) if (kindOf(l) !== "live") expect(l.winner >= 0 || l.value < 60, `${seed} ${l.kind}`).toBe(true);
    }
  });
});
