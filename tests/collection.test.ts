// The collection book: what goes in, what it is worth, sets, history, and old or broken saves.
import { describe, expect, it } from "vitest";
import { ITEM, SETS, SET_ITEMS } from "../src/shared/data";
import { MAX_HISTORY, SET_BONUS, WonLot, addHistory, addLots, bookWorth, cleanBook, doneSets, pieceCount, setWorth } from "../src/client/collection";

const won = (item: string, value: number, price = 50): WonLot => ({ item, est: ITEM[item].est, value, price, no: 41, facts: [{ id: "age-100" }] });

describe("the collection book", () => {
  it("keeps one entry per item: the best copy, and how often it was won", () => {
    let r = addLots({}, [won("crown", 300, 200)], 100);
    expect(r.fresh).toEqual(["crown"]);
    r = addLots(r.book, [won("crown", 250)], 101);
    expect(r.fresh).toEqual([]);
    expect(r.book.crown).toMatchObject({ n: 2, v: 300, p: 200, d: 100 });
    r = addLots(r.book, [{ ...won("crown", 400, 90), kind: "sealed" }], 102);
    expect(r.better).toEqual(["crown"]);
    expect(r.book.crown).toMatchObject({ n: 3, v: 400, p: 90, d: 102, k: "sealed" });
  });
  it("adds a bonus for a complete set, and says when one is finished", () => {
    const set = SETS[0];
    const ids = SET_ITEMS[set];
    let r = addLots({}, ids.slice(1).map((id) => won(id, 100)), 5);
    expect(r.sets).toEqual([]);
    expect(setWorth(r.book, set)).toEqual({ sum: 100 * (ids.length - 1), bonus: 0 });
    r = addLots(r.book, [won(ids[0], 100)], 6);
    expect(r.sets).toEqual([set]);
    expect(doneSets(r.book)).toEqual([set]);
    const sum = 100 * ids.length;
    expect(bookWorth(r.book)).toBe(sum + Math.round((sum * SET_BONUS) / 5) * 5);
    expect(pieceCount(r.book)).toBe(ids.length);
    // Winning a piece of a finished set again doesn't finish it again.
    expect(addLots(r.book, [won(ids[0], 50)], 7).sets).toEqual([]);
  });
  it("keeps one point of worth per day, and only the latest ones", () => {
    let h: [number, number][] = [];
    h = addHistory(h, 10, 100);
    h = addHistory(h, 10, 150);
    h = addHistory(h, 12, 300);
    expect(h).toEqual([[10, 150], [12, 300]]);
    for (let d = 20; d < 200; d++) h = addHistory(h, d, d);
    expect(h.length).toBe(MAX_HISTORY);
    expect(h[h.length - 1]).toEqual([199, 199]);
  });
  it("loads old saves without a book, and drops broken or unknown entries", () => {
    expect(cleanBook(undefined)).toEqual({});
    expect(cleanBook("x")).toEqual({});
    const b = cleanBook({ crown: { n: 2, v: 300, p: 100, f: ["age-100", 5], no: 47, d: 3 }, nothing: { n: 1, v: 1, p: 1 }, dodo: { n: 1 } });
    expect(Object.keys(b)).toEqual(["crown"]);
    expect(b.crown).toEqual({ n: 2, v: 300, p: 100, e: ITEM.crown.est, f: ["age-100"], no: 47, d: 3 });
  });
});
