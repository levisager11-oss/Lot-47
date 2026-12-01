import { describe, expect, it } from "vitest";
import { BY_KIND, FACT, ITEMS, KINDS, START_CASH, effect, trueValue } from "../src/shared/data";
import {
  Game, OPEN_MS, PUBLIC, SECRET, advance, bid, claim, clueOf, lot, lotCount, minBid, newGame, openingBid, react,
  standings, stepSize,
} from "../src/shared/game";

/** A fresh auction with the bidding on the first lot open. */
function open(seats = 4, seed = 7): Game {
  const g = newGame(seats, seed, 0);
  advance(g, g.deadline);
  return g;
}

describe("data", () => {
  it("has unique items and facts, and every kind can go both ways", () => {
    expect(new Set(ITEMS.map((i) => i.id)).size).toBe(ITEMS.length);
    expect(ITEMS.length).toBeGreaterThanOrEqual(40);
    for (const k of KINDS) {
      expect(BY_KIND[k].some((f) => f.pct > 0)).toBe(true);
      expect(BY_KIND[k].some((f) => f.pct < 0)).toBe(true);
      // A liar needs at least two facts of each direction to choose from.
      expect(BY_KIND[k].filter((f) => f.pct > 0).length).toBeGreaterThanOrEqual(2);
      expect(BY_KIND[k].filter((f) => f.pct < 0).length).toBeGreaterThanOrEqual(2);
    }
  });
  it("counts in fives and never goes below 5", () => {
    expect(Math.abs(effect(130, "state-crack") % 5)).toBe(0);
    expect(trueValue(100, ["age-new", "state-glue", "past-stolen", "maker-fake", "stuff-plastic", "buzz-vanish"])).toBe(5);
    expect(trueValue(200, ["age-100"])).toBe(220);
  });
});

describe("a new auction", () => {
  it("deals every player one clue per lot, each of another kind", () => {
    for (const seats of [3, 4, 5, 6]) {
      const g = newGame(seats, seats * 11, 0);
      expect(g.lots.length).toBe(lotCount(seats));
      expect(g.lots[g.lots.length - 1].no).toBe(47);
      expect(g.lots.map((l) => l.no)).toEqual(g.lots.map((_, i) => 47 - g.lots.length + 1 + i));
      expect(new Set(g.lots.map((l) => l.item)).size).toBe(g.lots.length);
      for (const l of g.lots) {
        expect(l.facts.map((f) => FACT[f].kind)).toEqual(KINDS);
        for (let s = 0; s < seats; s++) expect(l.know.filter((k) => k === s).length).toBe(1);
        expect(l.know.filter((k) => k === SECRET).length).toBe(seats < 6 ? 1 : 0);
        expect(l.know.filter((k) => k === PUBLIC).length).toBe(Math.max(0, 5 - seats));
        expect(l.value).toBe(trueValue(l.est, l.facts));
      }
    }
  });
  it("puts the dearest item last", () => {
    const g = newGame(4, 3, 0);
    const last = g.lots[g.lots.length - 1];
    for (const l of g.lots) expect(last.est).toBeGreaterThanOrEqual(l.est);
  });
});

describe("bidding", () => {
  it("opens at the opening bid and goes up in steps", () => {
    const g = open();
    const l = lot(g);
    expect(minBid(g)).toBe(openingBid(l.est));
    expect(bid(g, 0, minBid(g) - 5, 100).ok).toBe(false);
    expect(bid(g, 0, minBid(g), 100).ok).toBe(true);
    expect(g.leader).toBe(0);
    expect(minBid(g)).toBe(g.price + stepSize(l.est));
    // Far above the estimate, the raises grow with the price.
    expect(stepSize(100, 400)).toBe(20);
    expect(stepSize(100, 60)).toBe(5);
  });
  it("refuses the leader, stale prices, odd amounts and empty pockets", () => {
    const g = open();
    const first = minBid(g);
    bid(g, 0, first, 100);
    expect(bid(g, 0, minBid(g), 200)).toEqual({ ok: false, err: "leading" });
    expect(bid(g, 1, first, 200)).toEqual({ ok: false, err: "outbid" });
    expect(bid(g, 1, minBid(g) + 2, 200)).toEqual({ ok: false, err: "bad" });
    expect(bid(g, 1, START_CASH + 5, 200)).toEqual({ ok: false, err: "too_poor" });
    expect(bid(g, 1, START_CASH, 200).ok).toBe(true);
  });
  it("every bid restarts the clock, a little shorter each time", () => {
    const g = open();
    bid(g, 0, minBid(g), 1000);
    const w1 = g.deadline - 1000;
    bid(g, 1, minBid(g), 2000);
    const w2 = g.deadline - 2000;
    expect(w2).toBeLessThan(w1);
    for (let i = 0; i < 30 && minBid(g) <= START_CASH; i++) bid(g, i % 2, minBid(g), 3000 + i);
    expect(g.window).toBeGreaterThanOrEqual(4500);
  });
  it("sells to the leader, who pays", () => {
    const g = open();
    const price = minBid(g);
    bid(g, 2, price, 100);
    expect(advance(g, g.deadline - 1)).toEqual([]);
    expect(advance(g, g.deadline)).toEqual([{ t: "sold", seat: 2, price }]);
    expect(g.cash[2]).toBe(START_CASH - price);
    expect(g.lots[0].winner).toBe(2);
    expect(bid(g, 1, price + 50, g.stepAt + 1).ok).toBe(false);
  });
  it("passes a lot nobody wants", () => {
    const g = open();
    const at = g.stepAt;
    expect(g.deadline).toBe(at + OPEN_MS);
    expect(advance(g, g.deadline)).toEqual([{ t: "passed" }]);
    expect(g.lots[0].winner).toBe(-1);
    expect(advance(g, g.deadline)).toEqual([{ t: "lot", i: 1 }]);
  });
});

describe("claims and reactions", () => {
  it("lets a player claim any fact of their clue's kind, once per lot", () => {
    const g = open();
    const l = lot(g);
    const mine = clueOf(l, 1);
    const kind = FACT[mine].kind;
    const other = BY_KIND[kind].find((f) => f.id !== mine)!.id;
    const foreign = BY_KIND[KINDS.find((k) => k !== kind)!][0].id;
    expect(claim(g, 1, foreign).ok).toBe(false);
    expect(claim(g, 1, other).ok).toBe(true);
    expect(claim(g, 1, mine)).toEqual({ ok: false, err: "claimed" });
    expect(claim(g, 0, clueOf(l, 0)).ok).toBe(true);
    const st = standings(g);
    expect(st.find((s) => s.seat === 1)!.lies).toBe(1);
    expect(st.find((s) => s.seat === 0)!.truths).toBe(1);
  });
  it("slows down a flood of reactions", () => {
    const g = open();
    expect(react(g, 0, "smirk", 5000).ok).toBe(true);
    expect(react(g, 0, "wow", 5100).ok).toBe(false);
    expect(react(g, 0, "wow", 7000).ok).toBe(true);
    expect(react(g, 0, "nope" as never, 9000).ok).toBe(false);
    // One clown can't crowd the others' faces out of the record.
    for (let i = 0; i < 20; i++) react(g, 0, "laugh", 20000 + i * 2000);
    expect(react(g, 1, "hmm", 90000).ok).toBe(true);
    expect(lot(g).reacts.filter((r) => r.seat === 0).length).toBe(5);
    expect(lot(g).reacts.some((r) => r.seat === 1)).toBe(true);
  });
});

describe("the end", () => {
  it("reveals lot by lot and ranks by cash plus what the lots are really worth", () => {
    const g = newGame(3, 5, 0);
    let now = 0;
    for (let guard = 0; guard < 500 && g.step !== "reveal"; guard++) {
      now = g.deadline;
      advance(g, now);
      if (g.step === "bid" && g.bidCount === 0) bid(g, g.idx % 3, minBid(g), now + 10);
    }
    expect(g.step).toBe("reveal");
    expect(g.lots.every((l) => l.winner >= 0)).toBe(true);
    for (let guard = 0; guard < 50 && g.step !== "over"; guard++) advance(g, g.deadline);
    expect(g.step).toBe("over");
    const st = standings(g);
    expect(st.map((s) => s.worth)).toEqual(st.map((s) => s.worth).slice().sort((a, b) => b - a));
    for (const s of st) {
      const lots = g.lots.filter((l) => l.winner === s.seat);
      expect(s.worth).toBe(g.cash[s.seat] + lots.reduce((n, l) => n + l.value, 0));
      expect(s.cash).toBe(START_CASH - lots.reduce((n, l) => n + l.price, 0));
    }
  });
});
