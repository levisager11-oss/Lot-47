import { describe, expect, it } from "vitest";
import { rng } from "../src/shared/game";
import { IDLE_MS, RoomCore, newRoom } from "../src/shared/room";
import { play } from "./helpers";

const A = "aaaaaaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbbbbbb", C = "cccccccccccccccccccc", D = "dddddddddddddddddddd";

function room(seed = 1) {
  const core = new RoomCore(newRoom("ROOM", 0), rng(seed));
  core.join(A, "Ada", 0);
  return core;
}

describe("the lobby", () => {
  it("needs three at the table, and only the host starts", () => {
    const core = room();
    core.join(B, "Ben", 0);
    expect(core.handle(A, { t: "start" }, 0)).toBe("need_players");
    expect(core.handle(B, { t: "bot" }, 0)).toBe("not_allowed");
    expect(core.handle(A, { t: "bot" }, 0)).toBe(null);
    expect(core.handle(B, { t: "start" }, 0)).toBe("not_allowed");
    expect(core.handle(A, { t: "start" }, 0)).toBe(null);
    expect(core.s.phase).toBe("play");
    expect(core.s.game!.cash.length).toBe(3);
  });
  it("takes at most six, with every computer bidder only once", () => {
    const core = room();
    for (let i = 0; i < 5; i++) expect(core.handle(A, { t: "bot" }, 0)).toBe(null);
    expect(core.handle(A, { t: "bot" }, 0)).toBe("full");
    expect(new Set(core.s.members.map((m) => m.bot)).size).toBe(6);
    // A person takes a computer bidder's place.
    expect(core.join(B, "Ben", 0)).toBe(null);
    expect(core.s.members.length).toBe(6);
    expect(core.s.members.filter((m) => m.bot).length).toBe(4);
  });
  it("cleans names", () => {
    const core = room();
    core.join(B, "  <b>Ben</b>\n the   great and terrible ", 0);
    expect(core.s.members[1].name).toBe("bBen/b the great");
  });
});

describe("what a player may see", () => {
  it("shows each player only their own clue, and nothing secret before the reveal", () => {
    const core = room(4);
    core.join(B, "Ben", 0); core.join(C, "Cy", 0);
    core.handle(A, { t: "start" }, 0);
    const g = core.s.game!;
    const va = core.view(A, [], 0), vb = core.view(B, [], 0), vd = core.view(D, [], 0);
    expect(va.game!.lot!.clue).toBe(g.lots[0].facts[g.lots[0].know.indexOf(0)]);
    expect(vb.game!.lot!.clue).toBe(g.lots[0].facts[g.lots[0].know.indexOf(1)]);
    expect(va.game!.lot!.clue).not.toBe(vb.game!.lot!.clue);
    expect(vd.game!.me).toBe(-1);
    expect(vd.game!.lot!.clue).toBe("");
    const text = JSON.stringify(va);
    expect(text).not.toContain('"value"');
    expect(text).not.toContain('"know"');
    expect(text).not.toContain(B);
    expect(va.game!.shown).toEqual([]);
    expect(va.game!.final).toBe(null);
  });
  it("lays lots open one by one in the reveal, and everything at the end", () => {
    const core = room(9);
    core.handle(A, { t: "bot" }, 0); core.handle(A, { t: "bot" }, 0);
    core.handle(A, { t: "start" }, 0);
    let now = 0;
    while (core.s.game!.step !== "reveal") { now = core.wake(now); core.tick(now); }
    let v = core.view(A, core.flush(), now);
    expect(v.game!.shown.length).toBe(1);
    expect(v.game!.past.length).toBe(v.game!.count);
    expect(v.game!.final).toBe(null);
    expect(core.handle(A, { t: "next" }, now + 5)).toBe(null);
    v = core.view(A, core.flush(), now);
    expect(v.game!.shown.length).toBe(2);
    while (core.s.phase === "play") { now = core.wake(now); core.tick(now); }
    v = core.view(A, core.flush(), now);
    expect(v.phase).toBe("over");
    expect(v.game!.shown.length).toBe(v.game!.count);
    expect(v.game!.final!.length).toBe(3);
    expect(v.game!.winners.length).toBeGreaterThanOrEqual(1);
    // Again, with the same table.
    expect(core.handle(A, { t: "start" }, now)).toBe(null);
    expect(core.s.round).toBe(2);
  });
});

describe("bids over the wire", () => {
  it("only counts for the lot they were made for", () => {
    const core = room(2);
    core.join(B, "Ben", 0); core.join(C, "Cy", 0);
    core.handle(A, { t: "start" }, 0);
    const g = core.s.game!;
    expect(core.handle(A, { t: "bid", lot: 0, amount: 500 }, 10)).toBe("not_now");
    const t = g.deadline;
    core.tick(t);
    expect(core.handle(A, { t: "bid", lot: 1, amount: 500 }, t + 10)).toBe("not_now");
    expect(core.handle(A, { t: "bid", lot: 0, amount: 500 }, t + 10)).toBe(null);
    expect(core.handle(D, { t: "bid", lot: 0, amount: 600 }, t + 20)).toBe("bad");
    // Too late: the hammer has fallen, even if nobody has ticked the clock yet.
    expect(core.handle(B, { t: "bid", lot: 0, amount: 600 }, g.deadline + 1)).toBe("not_now");
    expect(g.lots[0].winner).toBe(0);
  });
});

describe("leaving and coming back", () => {
  it("stops the clock while nobody watches and closes after a while", () => {
    const core = room(3);
    core.handle(A, { t: "bot" }, 0); core.handle(A, { t: "bot" }, 0);
    core.handle(A, { t: "start" }, 0);
    const g = core.s.game!;
    const left = g.deadline - 1000;
    core.setOn(A, false, 1000);
    expect(core.dead(1000)).toBe(false);
    core.tick(60000);
    expect(g.step).toBe("intro");
    expect(core.wake(60000)).toBe(1000 + IDLE_MS);
    core.join(A, "Ada", 90000);
    expect(g.deadline - 90000).toBe(left);
    core.setOn(A, false, 100000);
    expect(core.dead(100000 + IDLE_MS)).toBe(true);
  });
  it("keeps the seat of someone who leaves mid-auction, and passes the host on", () => {
    const core = room(5);
    core.join(B, "Ben", 0); core.join(C, "Cy", 0);
    core.handle(A, { t: "start" }, 0);
    core.handle(A, { t: "leave" }, 10);
    expect(core.s.members.length).toBe(3);
    expect(core.s.host).toBe(B);
    expect(core.view(B, [], 10).game!.seats.length).toBe(3);
    expect(core.handle(A, { t: "bid", lot: 0, amount: 100 }, 20)).toBe("bad");
  });
});

describe("after the last hammer", () => {
  function finished(seed = 6) {
    const core = room(seed);
    core.join(B, "Ben", 0); core.join(C, "Cy", 0);
    core.handle(A, { t: "bot" }, 0);
    core.handle(A, { t: "start" }, 0);
    let now = 0;
    while (core.s.phase === "play") { now = core.wake(now); core.tick(now); }
    core.flush();
    return { core, now };
  }
  it("keeps everyone's name on the results when someone leaves or is removed", () => {
    const { core, now } = finished();
    core.handle(B, { t: "leave" }, now);
    expect(core.handle(A, { t: "kick", i: 3 }, now)).toBe(null);
    const v = core.view(A, [], now);
    expect(v.game!.seats.every((s) => s.m >= 0 && !!v.members[s.m])).toBe(true);
    expect(v.members.filter((m) => m.gone).length).toBe(2);
    // The next auction is for those who are still here.
    expect(core.handle(A, { t: "start" }, now)).toBe("need_players");
    core.handle(A, { t: "bot" }, now);
    expect(core.handle(A, { t: "start" }, now)).toBe(null);
    expect(core.s.members.length).toBe(3);
    expect(core.s.game!.cash.length).toBe(3);
  });
  it("gives every auction its own name, which says nothing about its lots", () => {
    const { core, now } = finished();
    const first = core.view(A, [], now).game!.id;
    expect(first).toMatch(/^[a-z0-9]+$/);
    core.handle(A, { t: "start" }, now);
    expect(core.view(A, [], now).game!.id).not.toBe(first);
  });
});

describe("the host's powers", () => {
  it("removes exactly the member meant, and says who has to go", () => {
    const core = room();
    core.join(B, "Ben", 0); core.join(C, "Cy", 0);
    for (const i of ["length", "map", -1, 1.5, 7, null] as never[]) expect(core.handle(A, { t: "kick", i }, 0)).toBe("bad");
    expect(core.handle(A, { t: "kick", i: 0 }, 0)).toBe("bad");
    expect(core.handle(B, { t: "kick", i: 2 }, 0)).toBe("not_allowed");
    expect(core.s.members.length).toBe(3);
    expect(core.handle(A, { t: "kick", i: 1 }, 0)).toBe(null);
    expect(core.kicked).toEqual([B]);
    expect(core.s.members.map((m) => m.name)).toEqual(["Ada", "Cy"]);
    expect(core.view(B, [], 0).you).toBe(-1);
  });
  it("seats only people who are here", () => {
    const core = room();
    core.join(B, "Ben", 0); core.join(C, "Cy", 0); core.join(D, "Di", 0);
    core.setOn(D, false, 0);
    expect(core.handle(A, { t: "start" }, 0)).toBe(null);
    expect(core.s.game!.cash.length).toBe(3);
    core.join(D, "Di", 10);
    expect(core.view(D, [], 10).game!.me).toBe(-1);
  });
  it("survives nonsense from a client", () => {
    const core = room(8);
    core.join(B, "Ben", 0); core.join(C, "Cy", 0);
    core.handle(A, { t: "start" }, 0);
    const t = core.s.game!.deadline;
    core.tick(t);
    const junk = [null, 5, "x", {}, { t: "bid" }, { t: "bid", lot: 0, amount: "100" }, { t: "bid", lot: 0, amount: -5 }, { t: "bid", lot: 0, amount: 1e9 },
      { t: "bid", lot: "0", amount: 100 }, { t: "claim", lot: 0 }, { t: "claim", lot: 0, fact: "__proto__" }, { t: "claim", lot: 0, fact: {} },
      { t: "react" }, { t: "react", r: "constructor" }, { t: "nope" }, { t: "kick" }];
    for (const m of junk) expect(typeof core.handle(B, m as never, t + 5)).toBe("string");
    expect(core.s.game!.cash).toEqual([800, 800, 800]);
    expect(core.s.game!.leader).toBe(-1);
  });
});

describe("whole auctions", () => {
  it("always come to an end, with the money adding up", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const bots = 2 + (seed % 4);
      const o = play(bots, seed);
      expect(o.game.step).toBe("over");
      expect(o.winner.length).toBeGreaterThanOrEqual(1);
      for (const c of o.game.cash) expect(c).toBeGreaterThanOrEqual(0);
      // About ten minutes: never much longer.
      expect(o.ms).toBeLessThan(16 * 60000);
      expect(o.ms).toBeGreaterThan(5 * 60000);
      expect(Number.isInteger(o.ms)).toBe(true);
    }
  });
});
