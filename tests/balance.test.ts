// Thousands of auctions without a screen, to check the game is fair: no computer bidder wins
// far more than the others, a person who never bids doesn't win, and careful bidding pays.
// SIM=1 npx vitest run tests/balance.test.ts prints the numbers.
import { describe, expect, it } from "vitest";
import { START_CASH } from "../src/shared/data";
import { Strategy, never, plain, play, reader } from "./helpers";

interface Row { games: number; wins: number; worth: number }

function run(n: number, strategy: Strategy, bots: (seed: number) => number, from = 1, level = 1) {
  const rows: Record<string, Row> = {};
  let ms = 0, unsold = 0, lots = 0, paid = 0, got = 0;
  for (let seed = from; seed < from + n; seed++) {
    const o = play(bots(seed), seed, strategy, level);
    ms += o.ms;
    for (const [who, worth] of Object.entries(o.worth)) {
      const r = (rows[who] ??= { games: 0, wins: 0, worth: 0 });
      r.games++; r.worth += worth;
      if (o.winner.includes(who)) r.wins += 1 / o.winner.length;
    }
    for (const l of o.game.lots) {
      lots++;
      if (l.winner < 0) unsold++;
      else { paid += l.price; got += l.value; }
    }
  }
  const table = Object.fromEntries(Object.entries(rows).map(([who, r]) => [who, {
    games: r.games, win: +(r.wins / r.games * 100).toFixed(1), worth: Math.round(r.worth / r.games),
  }]));
  return { table, minutes: +(ms / n / 60000).toFixed(1), unsold: +(unsold / lots * 100).toFixed(1), priceToValue: +(paid / got).toFixed(2) };
}

const show = (label: string, r: ReturnType<typeof run>) => {
  if (process.env.SIM) console.log(label, JSON.stringify(r.table), `min=${r.minutes} unsold%=${r.unsold} price/value=${r.priceToValue}`);
};

describe("balance", () => {
  it("is fair between the computer bidders", () => {
    for (const bots of [2, 3, 5]) {
      const r = run(400, never, () => bots, 1000 * bots);
      show(`never bids, ${bots} bots:`, r);
      const fair = 100 / (bots + 1);
      for (const [who, row] of Object.entries(r.table)) {
        if (who === "me") {
          // Sitting on your money is safe, and doesn't win.
          expect(row.worth).toBe(START_CASH);
          expect(row.win).toBeLessThan(fair);
        } else {
          expect(row.win).toBeGreaterThan(fair * 0.45);
          expect(row.win).toBeLessThan(fair * 2.4);
          expect(row.worth).toBeGreaterThan(START_CASH - 60);
        }
      }
      expect(r.unsold).toBeLessThan(6);
      expect(r.minutes).toBeGreaterThan(7);
      expect(r.minutes).toBeLessThan(13);
    }
  });
  it("stays fair with the new lots and rounds", () => {
    for (const bots of [2, 3, 5]) {
      const r = run(400, never, () => bots, 1000 * bots, 2);
      show(`2.0, never bids, ${bots} bots:`, r);
      const fair = 100 / (bots + 1);
      for (const [who, row] of Object.entries(r.table)) {
        if (who === "me") { expect(row.worth).toBe(START_CASH); continue; }
        expect(row.win).toBeGreaterThan(fair * 0.45);
        expect(row.win).toBeLessThan(fair * 2.4);
        expect(row.worth).toBeGreaterThan(START_CASH - 60);
      }
      expect(r.unsold).toBeLessThan(8);
      expect(r.minutes).toBeGreaterThan(6);
      expect(r.minutes).toBeLessThan(13);
    }
    const careful = run(400, plain(0.85), () => 3, 5000, 2);
    const greedy = run(400, plain(1.25), () => 3, 5000, 2);
    show("2.0 careful (0.85):", careful);
    show("2.0 greedy (1.25):", greedy);
    if (process.env.SIM) show("2.0 reader 0.9:", run(400, reader(0.9), () => 3, 7000, 2));
    expect(careful.table.me.worth).toBeGreaterThan(START_CASH);
    expect(careful.table.me.win).toBeGreaterThan(12);
    expect(careful.table.me.win).toBeLessThan(45);
    expect(greedy.table.me.worth).toBeLessThan(careful.table.me.worth);
  });
  it("rewards careful bidding and punishes greed", () => {
    const careful = run(400, plain(0.85), () => 3, 5000);
    const greedy = run(400, plain(1.25), () => 3, 5000);
    show("careful (0.85):", careful);
    if (process.env.SIM) {
      for (const bots of [2, 3, 5]) {
        show(`careful 0.85, ${bots} bots:`, run(400, plain(0.85), () => bots, 7000));
        show(`reader 0.9, ${bots} bots:`, run(400, reader(0.9), () => bots, 7000));
      }
    }
    show("greedy (1.25):", greedy);
    expect(careful.table.me.worth).toBeGreaterThan(START_CASH);
    expect(careful.table.me.win).toBeGreaterThan(12);
    expect(careful.table.me.win).toBeLessThan(45);
    expect(greedy.table.me.worth).toBeLessThan(careful.table.me.worth);
  });
});
