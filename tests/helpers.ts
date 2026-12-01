// Plays whole auctions without a screen: computer bidders plus one scripted "person".
import { BotId } from "../src/shared/bot";
import { effect } from "../src/shared/data";
import { Game, knownValue, lot, minBid, rng, standings } from "../src/shared/game";
import { RoomCore, newRoom } from "../src/shared/room";

/** How the scripted person bids: the most they pay for the lot on the table (0: never bids). */
export type Strategy = (g: Game, seat: number) => number;

export const never: Strategy = () => 0;
/** Bids up to a share of what the estimate, the catalogue and the own clue add up to. */
export const plain = (share: number): Strategy => (g, seat) => knownValue(lot(g), seat) * share;

/** Reads every tell perfectly: knows what the others were told (but not the secret fact). */
export const reader = (share: number): Strategy => (g, seat) => {
  const l = lot(g);
  let v = knownValue(l, seat);
  l.know.forEach((who, k) => { if (who >= 0 && who !== seat) v += effect(l.est, l.facts[k]); });
  return v * share;
};

export interface Outcome {
  worth: Record<string, number>;
  winner: string[];
  game: Game;
  ms: number;
}

export function play(bots: number, seed: number, strategy: Strategy = never): Outcome {
  const rand = rng(seed);
  const core = new RoomCore(newRoom("TEST", 0), rand);
  const me = "person-0000000000000000";
  let now = 1000;
  core.join(me, "Me", now);
  for (let i = 0; i < bots; i++) core.handle(me, { t: "bot" }, now);
  if (core.handle(me, { t: "start" }, now)) throw new Error("no start");
  const g = core.s.game!;
  const seat = core.s.seats.indexOf(me);
  let meAt = 0, seen = -1;
  for (let guard = 0; guard < 100000 && core.s.phase === "play"; guard++) {
    // The person answers a new price after about a second.
    if (g.step === "bid" && g.leader !== seat && seen !== g.bidCount * 100 + g.idx) {
      seen = g.bidCount * 100 + g.idx;
      meAt = now + 2000 + Math.floor(rand() * 2500);
    }
    const wake = core.wake(now);
    if (!wake) throw new Error("the auction stopped");
    if (meAt && meAt <= wake) {
      now = meAt; meAt = 0;
      core.tick(now);
      if (g.step === "bid" && g.leader !== seat) {
        const min = minBid(g);
        if (min <= strategy(g, seat) && min <= g.cash[seat]) core.handle(me, { t: "bid", lot: g.idx, amount: min }, now);
      }
    } else {
      now = wake;
      core.tick(now);
    }
    core.flush();
  }
  const name = (s: number) => core.s.members.find((m) => m.pid === core.s.seats[s])!.bot || "me";
  const worth: Record<string, number> = {};
  for (const st of standings(g)) worth[name(st.seat)] = st.worth;
  return { worth, winner: core.s.winners.map(name), game: g, ms: now - 1000 };
}

export type Who = BotId | "me";
