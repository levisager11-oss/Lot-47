// The collection book: every lot a player wins, kept across auctions. It holds one entry per
// item (how often it was won, and the best copy with its story), so it stays small however long
// someone plays. A complete set gives a title and is worth a quarter more.
import { ITEM, ITEMS, RoundKind, SETS, SET_ITEMS, SetId, round5 } from "../shared/data";

/** One item in the book: how often it was won, and the best copy (by real value). */
export interface Piece {
  n: number;
  /** Real value and the price paid. */
  v: number;
  p: number;
  /** Its facts, as laid open in the reveal. */
  f: string[];
  /** Its catalogue estimate (a Lot 47 is dearer than the same item elsewhere). */
  e?: number;
  /** The lot number it had, how it was sold, and the day (days since 1970, UTC). */
  no: number;
  k?: RoundKind;
  d: number;
}

export type Book = Record<string, Piece>;

/** A lot as the reveal shows it: what the book needs of it. */
export interface WonLot { item: string; est: number; value: number; price: number; no: number; kind?: RoundKind; facts: { id: string }[] }

export const SET_BONUS = 0.25;
/** At most this many points of the worth over time are kept. */
export const MAX_HISTORY = 60;

export const today = (now = Date.now()) => Math.floor(now / 86400000);

export function setDone(book: Book, set: SetId): boolean {
  return SET_ITEMS[set].every((id) => book[id]);
}
export const doneSets = (book: Book) => SETS.filter((s) => setDone(book, s));
export const pieceCount = (book: Book) => ITEMS.filter((i) => book[i.id]).length;

/** What a set's pieces are worth together (with the bonus when it is complete). */
export function setWorth(book: Book, set: SetId): { sum: number; bonus: number } {
  const sum = SET_ITEMS[set].reduce((n, id) => n + (book[id]?.v ?? 0), 0);
  return { sum, bonus: setDone(book, set) ? round5(sum * SET_BONUS) : 0 };
}

/** What the whole collection is worth: the best copy of every piece, plus the set bonuses. */
export function bookWorth(book: Book): number {
  return SETS.reduce((n, set) => { const w = setWorth(book, set); return n + w.sum + w.bonus; }, 0);
}

export interface Added {
  book: Book;
  /** Items that were not in the book before. */
  fresh: string[];
  /** Items won again with a higher real value than the copy kept. */
  better: string[];
  /** Sets this auction completed. */
  sets: SetId[];
}

/** Puts the lots a player won into their book (a new object; the old one is left alone). */
export function addLots(book: Book, lots: WonLot[], day: number): Added {
  const out: Book = { ...book };
  const before = doneSets(book);
  const fresh: string[] = [], better: string[] = [];
  for (const l of lots) {
    if (!ITEM[l.item]) continue;
    const had = out[l.item];
    const copy: Piece = { n: (had?.n ?? 0) + 1, v: l.value, p: l.price, e: l.est, f: l.facts.map((f) => f.id), no: l.no, d: day };
    if (l.kind && l.kind !== "live") copy.k = l.kind;
    if (!had) { out[l.item] = copy; fresh.push(l.item); }
    else if (l.value > had.v) { out[l.item] = copy; better.push(l.item); }
    else out[l.item] = { ...had, n: had.n + 1 };
  }
  return { book: out, fresh, better, sets: doneSets(out).filter((s) => !before.includes(s)) };
}

/** Adds today's worth to the history: one point per day, the latest wins. */
export function addHistory(hist: [number, number][], day: number, worth: number): [number, number][] {
  const out = hist.filter((h) => Array.isArray(h) && h.length === 2 && h[0] !== day);
  out.push([day, worth]);
  out.sort((a, b) => a[0] - b[0]);
  return out.slice(-MAX_HISTORY);
}

/** Drops anything a stored book shouldn't hold (an item that no longer exists, a broken entry). */
export function cleanBook(raw: unknown): Book {
  const out: Book = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, p] of Object.entries(raw as Record<string, Piece>)) {
    if (!ITEM[id] || !p || typeof p !== "object") continue;
    if (!Number.isFinite(p.v) || !Number.isFinite(p.p) || !Number.isFinite(p.n)) continue;
    out[id] = {
      n: Math.max(1, Math.floor(p.n)), v: p.v, p: p.p, e: Number(p.e) || ITEM[id].est,
      f: Array.isArray(p.f) ? p.f.filter((x) => typeof x === "string") : [], no: Number(p.no) || 0, d: Number(p.d) || 0,
      ...(p.k ? { k: p.k } : {}),
    };
  }
  return out;
}
