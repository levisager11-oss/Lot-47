// What the game remembers on this device. Inside Toki, localStorage follows the player to
// their other devices by itself.
import type { BotId } from "../shared/bot";
import type { Reaction } from "../shared/data";
import { Book, cleanBook } from "./collection";

/** What the player has seen of one computer bidder. */
export interface Notes {
  games: number;
  truths: number;
  lies: number;
  /** For each face: how often it came with a good clue, and with a bad one. */
  faces: Partial<Record<Reaction, [number, number]>>;
}

export interface Saved {
  pid: string;
  name: string;
  lang: "en" | "de" | "";
  mute: boolean;
  /** The auctioneer's voice. */
  voice: boolean;
  bots: number;
  games: number;
  wins: number;
  best: number;
  bargain: number;
  seenHelp: boolean;
  /** The last auction whose result was counted (so a reload doesn't count it twice). */
  counted: string;
  book: Partial<Record<BotId, Notes>>;
  /** The collection: every item won, with the best copy (collection.ts). */
  coll: Book;
  /** The collection's worth over time: [day, worth]. */
  hist: [number, number][];
  /** The set whose title the player wears ("" for none). */
  title: string;
  /** The tips already shown (first game, new kinds of rounds). */
  tips: string[];
  /** Auctions started (for the stats moments). */
  started: number;
}

const KEY = "lot47:v1";

function newPid(): string {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 28);
}

function load(): Saved {
  const base: Saved = {
    pid: "", name: "", lang: "", mute: false, voice: true, bots: 3, games: 0, wins: 0, best: 0, bargain: 0, seenHelp: false, counted: "", book: {},
    coll: {}, hist: [], title: "", tips: [], started: 0,
  };
  try { Object.assign(base, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { /* fresh start */ }
  // Saves from before 2.0 have none of the collection yet; anything odd is dropped.
  base.coll = cleanBook(base.coll);
  if (!Array.isArray(base.hist)) base.hist = [];
  if (!Array.isArray(base.tips)) base.tips = [];
  if (typeof base.title !== "string") base.title = "";
  base.started = Math.max(0, Number(base.started) || 0);
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(base.pid)) base.pid = newPid();
  if (!base.book || typeof base.book !== "object") base.book = {};
  base.bots = Math.min(5, Math.max(2, Math.round(Number(base.bots)) || 3));
  return base;
}

export const saved: Saved = load();

export function save(patch: Partial<Saved> = {}) {
  Object.assign(saved, patch);
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private mode */ }
}
save();
