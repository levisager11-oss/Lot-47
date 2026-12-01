// What goes under the hammer: the items, and the facts that decide what an item is really worth.
// Every lot has one fact from each of the six kinds. A fact moves the value by a share of the
// catalogue estimate, the same share every time, so players learn what matters.

export type FactKind = "age" | "state" | "past" | "maker" | "stuff" | "buzz";
export const KINDS: FactKind[] = ["age", "state", "past", "maker", "stuff", "buzz"];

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
];

export const FACT: Record<string, Fact> = Object.fromEntries(FACTS.map((f) => [f.id, f]));
export const BY_KIND: Record<FactKind, Fact[]> = Object.fromEntries(
  KINDS.map((k) => [k, FACTS.filter((f) => f.kind === k)]),
) as Record<FactKind, Fact[]>;

export interface Item {
  id: string;
  /** The catalogue estimate, in coins. */
  est: number;
  /** Soft things are moth-eaten instead of cracked. */
  soft?: boolean;
}

export const ITEMS: Item[] = [
  { id: "clockwork-owl", est: 260 },
  { id: "moon-jar", est: 180 },
  { id: "glass-eye", est: 90 },
  { id: "dragon-tooth", est: 220 },
  { id: "music-box", est: 150 },
  { id: "crystal-skull", est: 300 },
  { id: "golden-snail", est: 200 },
  { id: "meteorite", est: 240 },
  { id: "cat-statue", est: 280 },
  { id: "storm-bottle", est: 130 },
  { id: "top-hat", est: 80, soft: true },
  { id: "dummy", est: 110, soft: true },
  { id: "diving-helmet", est: 190 },
  { id: "jewel-egg", est: 320 },
  { id: "violin", est: 230 },
  { id: "unicorn-horn", est: 270 },
  { id: "chamber-pot", est: 70 },
  { id: "samurai-helmet", est: 290 },
  { id: "crystal-ball", est: 120 },
  { id: "dodo", est: 250, soft: true },
  { id: "octopus-teapot", est: 100 },
  { id: "tin-robot", est: 140 },
  { id: "clown-painting", est: 160, soft: true },
  { id: "dragon-vase", est: 310 },
  { id: "backward-watch", est: 210 },
  { id: "gauntlet", est: 170 },
  { id: "typewriter", est: 130 },
  { id: "chess-set", est: 200 },
  { id: "porcelain-doll", est: 110 },
  { id: "dino-egg", est: 280 },
  { id: "golden-duck", est: 90 },
  { id: "garden-gnome", est: 60 },
  { id: "astrolabe", est: 250 },
  { id: "carnival-mask", est: 150 },
  { id: "witch-broom", est: 70, soft: true },
  { id: "jackalope", est: 120, soft: true },
  { id: "brass-hand", est: 230 },
  { id: "giant-pearl", est: 300 },
  { id: "crown", est: 330 },
  { id: "space-helmet", est: 240 },
  { id: "locked-book", est: 180, soft: true },
  { id: "carousel-horse", est: 220 },
];

export const ITEM: Record<string, Item> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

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
