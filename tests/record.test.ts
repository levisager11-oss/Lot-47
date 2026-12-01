import { describe, expect, it } from "vitest";
import { PACE, SCENES, Selfplay, choose } from "../src/client/selfplay";

/** Films a scene without a screen: what happens, in seconds of video. */
function film(scene: number, seed: number, seconds: number) {
  const c = choose(scene, seed);
  const sp = new Selfplay(c.seed, c.scene.rivals);
  sp.advance(c.startAt);
  const out: { t: number; e: string }[] = [];
  sp.advance(c.startAt + seconds * 1000 * PACE, ({ at, ev }) => { for (const e of ev) out.push({ t: (at - c.startAt) / 1000 / PACE, e: e.t }); });
  return { c, sp, out };
}

describe("recording mode", () => {
  it("gives the same scene for the same seed, and another for another", () => {
    for (const s of SCENES) {
      const a = film(s.id, 7, 40), b = film(s.id, 7, 40), other = film(s.id, 8, 40);
      expect(a.out).toEqual(b.out);
      expect(a.c.seed).not.toBe(other.c.seed);
    }
  });

  it("shows something at once and keeps going", () => {
    for (const s of SCENES) for (let seed = 1; seed <= 25; seed++) {
      const { out } = film(s.id, seed, 100);
      const name = `scene ${s.id} seed ${seed}`;
      if (s.id !== 4) expect(out.find((x) => x.e === "bid" || x.e === "claim" || x.e === "react")!.t, name).toBeLessThan(2.3);
      // Never more than a few seconds without anything happening, for as long as a video needs.
      let last = 0, gap = 0;
      for (const x of out) { gap = Math.max(gap, x.t - last); last = x.t; }
      expect(gap, name).toBeLessThan(8.5);
      expect(last, name).toBeGreaterThan(90);
    }
  });

  it("scene 0 gets from the bidding to the final ranking within a fast-forward video", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const { out } = film(0, seed, 96);
      expect(out.some((x) => x.e === "sold"), `seed ${seed}`).toBe(true);
      expect(out.find((x) => x.e === "over")?.t ?? 999, `seed ${seed}`).toBeLessThan(90);
    }
  });
});
