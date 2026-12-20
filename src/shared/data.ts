// What goes under the hammer: the items, and the facts that decide what an item is really worth.
// Every lot has six facts, each of another kind. A fact moves the value by a share of the
// catalogue estimate, the same share every time, so players learn what matters.
// The first six kinds are the classic ones (every lot of a classic auction has one of each);
// since 2.0 a lot draws six of all nine kinds.

export type FactKind = "age" | "state" | "past" | "maker" | "stuff" | "buzz" | "papers" | "inside" | "market";
/** The classic kinds: the only ones an older game knows. */
export const KINDS: FactKind[] = ["age", "state", "past", "maker", "stuff", "buzz"];
export const ALL_KINDS: FactKind[] = [...KINDS, "papers", "inside", "market"];
/** How many facts a lot has. */
export const FACTS_PER_LOT = 6;

export interface Fact {
  id: string;
  kind: FactKind;
  /** Percent of the estimate this adds to (or takes off) the value. */
  pct: number;
}

export const FACTS: Fact[] = [
  { id: "age-ancient", kind: "age", pct: 40 },
  { id: "age-300", kind: "age", pct: 25 },
  { id: "age-100", kind: "age", pct: 10 },
  { id: "age-1970", kind: "age", pct: -15 },
  { id: "age-new", kind: "age", pct: -35 },

  { id: "state-mint", kind: "state", pct: 25 },
  { id: "state-case", kind: "state", pct: 15 },
  { id: "state-missing", kind: "state", pct: -20 },
  { id: "state-crack", kind: "state", pct: -25 },
  { id: "state-glue", kind: "state", pct: -30 },

  { id: "past-queen", kind: "past", pct: 35 },
  { id: "past-pirate", kind: "past", pct: 20 },
  { id: "past-film", kind: "past", pct: 15 },
  { id: "past-skip", kind: "past", pct: -25 },
  { id: "past-stolen", kind: "past", pct: -40 },

  { id: "maker-master", kind: "maker", pct: 35 },
  { id: "maker-three", kind: "maker", pct: 30 },
  { id: "maker-shop", kind: "maker", pct: 10 },
  { id: "maker-factory", kind: "maker", pct: -25 },
  { id: "maker-fake", kind: "maker", pct: -50 },

  { id: "stuff-gold", kind: "stuff", pct: 45 },
  { id: "stuff-gems", kind: "stuff", pct: 25 },
  { id: "stuff-fine", kind: "stuff", pct: 10 },
  { id: "stuff-paint", kind: "stuff", pct: -20 },
  { id: "stuff-paper", kind: "stuff", pct: -30 },
  { id: "stuff-plastic", kind: "stuff", pct: -35 },

  { id: "buzz-collector", kind: "buzz", pct: 30 },
  { id: "buzz-museum", kind: "buzz", pct: 25 },
  { id: "buzz-luck", kind: "buzz", pct: 15 },
  { id: "buzz-smell", kind: "buzz", pct: -10 },
  { id: "buzz-curse", kind: "buzz", pct: -20 },
  { id: "buzz-vanish", kind: "buzz", pct: -30 },

  { id: "papers-museum", kind: "papers", pct: 30 },
  { id: "papers-cert", kind: "papers", pct: 20 },
  { id: "papers-letter", kind: "papers", pct: 15 },
  { id: "papers-none", kind: "papers", pct: -15 },
  { id: "papers-forged", kind: "papers", pct: -35 },

  { id: "inside-map", kind: "inside", pct: 35 },
  { id: "inside-coins", kind: "inside", pct: 20 },
  { id: "inside-drawer", kind: "inside", pct: 10 },
  { id: "inside-sand", kind: "inside", pct: -15 },
  { id: "inside-mice", kind: "inside", pct: -25 },

  { id: "market-twin", kind: "market", pct: 35 },
  { id: "market-rising", kind: "market", pct: 20 },
  { id: "market-film", kind: "market", pct: 15 },
  { id: "market-out", kind: "market", pct: -15 },
  { id: "market-flood", kind: "market", pct: -30 },
];

export const FACT: Record<string, Fact> = Object.fromEntries(FACTS.map((f) => [f.id, f]));
export const BY_KIND: Record<FactKind, Fact[]> = Object.fromEntries(
  ALL_KINDS.map((k) => [k, FACTS.filter((f) => f.kind === k)]),
) as Record<FactKind, Fact[]>;

/** How rare an item is: rarer items come up less often. */
export type Rarity = "common" | "rare" | "legend";
export const RARITIES: Rarity[] = ["common", "rare", "legend"];
/** How often an item of each rarity is picked for an auction, compared with a common one. */
export const RARITY_WEIGHT: Record<Rarity, number> = { common: 1, rare: 0.55, legend: 0.28 };

/** The sets of the collection book. Every item belongs to exactly one. */
export const SETS = ["clocks", "maps", "machines", "music", "sea", "magic", "beasts", "royal", "temple", "fair", "toys", "space"] as const;
export type SetId = (typeof SETS)[number];

export interface Item {
  id: string;
  /** The catalogue estimate, in coins. */
  est: number;
  set: SetId;
  rarity: Rarity;
  /** Soft things are moth-eaten instead of cracked. */
  soft?: boolean;
  /** New in 2.0: only auctions where everyone has 2.0 or later bring it up. */
  v2?: boolean;
}

const c = "common", r = "rare", L = "legend";
export const ITEMS: Item[] = [
  { id: "clockwork-owl", est: 260, set: "machines", rarity: r },
  { id: "moon-jar", est: 180, set: "magic", rarity: r },
  { id: "glass-eye", est: 90, set: "sea", rarity: c },
  { id: "dragon-tooth", est: 220, set: "beasts", rarity: r },
  { id: "music-box", est: 150, set: "music", rarity: c },
  { id: "crystal-skull", est: 300, set: "magic", rarity: L },
  { id: "golden-snail", est: 200, set: "beasts", rarity: c },
  { id: "meteorite", est: 240, set: "space", rarity: r },
  { id: "cat-statue", est: 280, set: "temple", rarity: r },
  { id: "storm-bottle", est: 130, set: "sea", rarity: c },
  { id: "top-hat", est: 80, set: "magic", rarity: c, soft: true },
  { id: "dummy", est: 110, set: "fair", rarity: c, soft: true },
  { id: "diving-helmet", est: 190, set: "sea", rarity: c },
  { id: "jewel-egg", est: 320, set: "royal", rarity: L },
  { id: "violin", est: 230, set: "music", rarity: r },
  { id: "unicorn-horn", est: 270, set: "beasts", rarity: L },
  { id: "chamber-pot", est: 70, set: "royal", rarity: c },
  { id: "samurai-helmet", est: 290, set: "temple", rarity: L },
  { id: "crystal-ball", est: 120, set: "magic", rarity: c },
  { id: "dodo", est: 250, set: "beasts", rarity: r, soft: true },
  { id: "octopus-teapot", est: 100, set: "sea", rarity: c },
  { id: "tin-robot", est: 140, set: "machines", rarity: c },
  { id: "clown-painting", est: 160, set: "fair", rarity: c, soft: true },
  { id: "dragon-vase", est: 310, set: "temple", rarity: r },
  { id: "backward-watch", est: 210, set: "clocks", rarity: r },
  { id: "gauntlet", est: 170, set: "royal", rarity: c },
  { id: "typewriter", est: 130, set: "machines", rarity: c },
  { id: "chess-set", est: 200, set: "toys", rarity: r },
  { id: "porcelain-doll", est: 110, set: "toys", rarity: c },
  { id: "dino-egg", est: 280, set: "beasts", rarity: L },
  { id: "golden-duck", est: 90, set: "royal", rarity: c },
  { id: "garden-gnome", est: 60, set: "toys", rarity: c },
  { id: "astrolabe", est: 250, set: "maps", rarity: r },
  { id: "carnival-mask", est: 150, set: "fair", rarity: c },
  { id: "witch-broom", est: 70, set: "magic", rarity: c, soft: true },
  { id: "jackalope", est: 120, set: "beasts", rarity: c, soft: true },
  { id: "brass-hand", est: 230, set: "machines", rarity: r },
  { id: "giant-pearl", est: 300, set: "sea", rarity: L },
  { id: "crown", est: 330, set: "royal", rarity: L },
  { id: "space-helmet", est: 240, set: "space", rarity: r },
  { id: "locked-book", est: 180, set: "magic", rarity: r, soft: true },
  { id: "carousel-horse", est: 220, set: "fair", rarity: r },

  // New in 2.0.
  { id: "hourglass", est: 140, set: "clocks", rarity: c, v2: true },
  { id: "cuckoo-clock", est: 170, set: "clocks", rarity: c, v2: true },
  { id: "sundial", est: 120, set: "clocks", rarity: c, v2: true },
  { id: "candle-clock", est: 60, set: "clocks", rarity: c, v2: true },
  { id: "alarm-clock", est: 80, set: "clocks", rarity: c, v2: true },
  { id: "calculator", est: 300, set: "machines", rarity: L, v2: true },
  { id: "treasure-map", est: 230, set: "maps", rarity: L, soft: true, v2: true },
  { id: "globe", est: 190, set: "maps", rarity: c, v2: true },
  { id: "compass", est: 110, set: "maps", rarity: c, v2: true },
  { id: "spyglass", est: 150, set: "maps", rarity: c, v2: true },
  { id: "figurehead", est: 250, set: "sea", rarity: r, v2: true },
  { id: "orrery", est: 290, set: "space", rarity: L, v2: true },
  { id: "gramophone", est: 210, set: "music", rarity: c, v2: true },
  { id: "harp", est: 260, set: "music", rarity: L, v2: true },
  { id: "sceptre", est: 320, set: "royal", rarity: L, v2: true },
  { id: "goblet", est: 200, set: "royal", rarity: r, v2: true },
  { id: "gong", est: 180, set: "temple", rarity: c, v2: true },
  { id: "jade-frog", est: 230, set: "temple", rarity: c, v2: true },
  { id: "fortune-teller", est: 270, set: "fair", rarity: L, v2: true },
  { id: "jack-in-box", est: 90, set: "fair", rarity: c, v2: true },
  { id: "teddy-bear", est: 100, set: "toys", rarity: c, soft: true, v2: true },
  { id: "toy-train", est: 160, set: "toys", rarity: L, v2: true },
  { id: "ray-gun", est: 130, set: "space", rarity: c, v2: true },
  { id: "rocket", est: 170, set: "space", rarity: c, v2: true },
];

export const ITEM: Record<string, Item> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
/** The items of each set, in catalogue order. */
export const SET_ITEMS: Record<SetId, string[]> = Object.fromEntries(
  SETS.map((st) => [st, ITEMS.filter((i) => i.set === st).map((i) => i.id)]),
) as Record<SetId, string[]>;

/** How a lot is sold. "live": open bidding against the hammer. "sealed": one hidden bid each,
 * the highest wins and pays it. "falling": the price drops until someone calls. "mystery": open
 * bidding, but the catalogue prints nothing. */
export type RoundKind = "live" | "sealed" | "falling" | "mystery";
export const ROUND_KINDS: RoundKind[] = ["live", "sealed", "falling", "mystery"];

/** What a room can offer: 1 for the first version of the game, 2 for new items, facts and rounds. */
export const LEVEL = 2;

/** Quick faces a bidder can pull. */
export const REACTIONS = ["smirk", "sweat", "yawn", "wow", "hmm", "laugh"] as const;
export type Reaction = (typeof REACTIONS)[number];

export const START_CASH = 800;
export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 3;
/** The last lot of every auction carries this number. */
export const LAST_LOT_NO = 47;

/** Coins are counted in fives. */
export const round5 = (n: number) => Math.round(n / 5) * 5;

/** What a fact adds to an item with this estimate, in coins. */
export function effect(est: number, factId: string): number {
  return round5((est * FACT[factId].pct) / 100);
}

/** What an item with these facts is really worth. Even junk fetches a few coins. */
export function trueValue(est: number, facts: string[]): number {
  return Math.max(5, est + facts.reduce((n, f) => n + effect(est, f), 0));
}
